/** @jsxImportSource nsh */
// A ```plasmid block: a circular or linear map on a canvas. Hover names a
// feature, a press keeps it selected, a drag turns a circular map, a
// double press turns it back.
import { Canvas, computed, signal, View, type Accessor, type CanvasRenderingContext2D, type Signal } from "nsh";
import { t } from "atomd";
import { Column, Row } from "atomd/panel";
import type { BlockProps } from "../atomd/components";
import { featureColor, formatBp, gcContent, parsePlasmid, span, type Feature, type Plasmid } from "./plasmid";
import {
  angleOf, FONT_SIZE, heightFor, hit, LABEL_LINE, LANE, laneRadius, linearLayout, circleLayout, pointerAngle, strandArrow,
  type CircleLayout, type Layout, type LinearLayout,
} from "./map";
import { alpha, ink, Text, type Ink } from "./ui";
import { customRev } from "./custom-load";
import { chooseEnzymes, readChoice } from "./enzymes";
import { findSites, type Site } from "./digest";
import { parseYaml, type Yaml } from "./yaml";

const FONT = `${FONT_SIZE}px system-ui`;
const FONT_BOLD = `600 ${FONT_SIZE}px system-ui`;

/** One feature's arc, an arrowhead at its 3′ end when it has a strand. */
function arcArrow(cx: CanvasRenderingContext2D, l: CircleLayout, p: Plasmid, i: number, rotation: number, grow: number) {
  const f = p.features[i];
  const r = laneRadius(l, l.lanes[i]);
  const half = LANE / 2 + grow;
  const a0 = angleOf(f.start, p.length, rotation);
  const sweep = (span(f, p.length) / p.length) * Math.PI * 2;
  const a1 = a0 + sweep;
  const head = Math.min(9 / r, sweep * 0.45);
  cx.beginPath();
  if (f.strand === 1) {
    cx.arc(l.cx, l.cy, r + half, a0, a1 - head);
    cx.lineTo(l.cx + r * Math.cos(a1), l.cy + r * Math.sin(a1));
    cx.lineTo(l.cx + (r - half) * Math.cos(a1 - head), l.cy + (r - half) * Math.sin(a1 - head));
    cx.arc(l.cx, l.cy, r - half, a1 - head, a0, true);
  } else if (f.strand === -1) {
    cx.moveTo(l.cx + r * Math.cos(a0), l.cy + r * Math.sin(a0));
    cx.lineTo(l.cx + (r + half) * Math.cos(a0 + head), l.cy + (r + half) * Math.sin(a0 + head));
    cx.arc(l.cx, l.cy, r + half, a0 + head, a1);
    cx.arc(l.cx, l.cy, r - half, a1, a0 + head, true);
  } else {
    cx.arc(l.cx, l.cy, r + half, a0, a1);
    cx.arc(l.cx, l.cy, r - half, a1, a0, true);
  }
  cx.closePath();
}

/** A cut mark across the backbone, the enzyme named outside it. */
function drawCircularSites(cx: CanvasRenderingContext2D, p: Plasmid, l: CircleLayout, rotation: number, sites: readonly Site[], c: Ink) {
  cx.font = `${FONT_SIZE - 1}px system-ui`;
  cx.textBaseline = "middle";
  // The feature names are already out there: an enzyme name gives way to them.
  const placed: { x: number; y: number; w: number }[] = l.labels.map((lb) => ({
    x: lb.right ? lb.x + 4 : lb.x - 4 - lb.w,
    y: lb.y,
    w: lb.w,
  }));
  for (const s of sites) {
    const a = angleOf(s.start, p.length, rotation);
    const cos = Math.cos(a), sin = Math.sin(a);
    cx.strokeStyle = c.danger;
    cx.lineWidth = 1;
    cx.beginPath();
    cx.moveTo(l.cx + (l.r - LANE / 2 - 2) * cos, l.cy + (l.r - LANE / 2 - 2) * sin);
    cx.lineTo(l.cx + (l.r + LANE / 2 + 4) * cos, l.cy + (l.r + LANE / 2 + 4) * sin);
    cx.stroke();
    // The name sits just beyond the mark, and is dropped where one already is.
    const label = s.enzyme.name;
    const w = cx.measureText(label).width;
    const right = cos >= 0;
    const x = l.cx + (l.r + LANE / 2 + 7) * cos + (right ? 0 : -w);
    const y = l.cy + (l.r + LANE / 2 + 7) * sin;
    if (placed.some((q) => Math.abs(q.y - y) < LABEL_LINE - 3 && x < q.x + q.w + 4 && q.x < x + w + 4)) continue;
    placed.push({ x, y, w });
    cx.fillStyle = c.danger;
    cx.textAlign = "left";
    cx.fillText(label, x, y);
  }
}

function drawCircular(cx: CanvasRenderingContext2D, p: Plasmid, l: CircleLayout, rotation: number, hover: number, selected: number, c: Ink) {
  // Backbone: two thin rings.
  cx.lineWidth = 1;
  cx.strokeStyle = c.muted;
  for (const d of [-1.5, 1.5]) {
    cx.beginPath();
    cx.arc(l.cx, l.cy, l.r + d, 0, Math.PI * 2);
    cx.stroke();
  }
  // Ticks inside the innermost lane, with their positions.
  cx.font = `${FONT_SIZE - 1}px system-ui`;
  cx.fillStyle = c.faint;
  cx.strokeStyle = c.faint;
  cx.textAlign = "center";
  cx.textBaseline = "middle";
  const inner = l.tickR;
  if (inner > 40) {
    cx.beginPath();
    cx.arc(l.cx, l.cy, inner, 0, Math.PI * 2);
    cx.lineWidth = 0.5;
    cx.stroke();
    for (const tk of l.ticks) {
      const a = angleOf(tk.at, p.length, rotation);
      cx.beginPath();
      cx.moveTo(l.cx + inner * Math.cos(a), l.cy + inner * Math.sin(a));
      cx.lineTo(l.cx + (inner - 5) * Math.cos(a), l.cy + (inner - 5) * Math.sin(a));
      cx.lineWidth = 1;
      cx.stroke();
      if (inner > 70) cx.fillText(formatBp(tk.at), l.cx + (inner - 16) * Math.cos(a), l.cy + (inner - 16) * Math.sin(a));
    }
  }
  // Features, the hovered and selected on top.
  const order = p.features.map((_, i) => i).filter((i) => i !== hover && i !== selected);
  for (const i of [...order, selected, hover]) {
    if (i < 0) continue;
    const on = i === hover || i === selected;
    const color = featureColor(p.features[i], c.dark);
    arcArrow(cx, l, p, i, rotation, on ? 1.5 : 0);
    cx.fillStyle = hover >= 0 && !on ? alpha(color, 0.45) : color;
    cx.fill();
    if (i === selected) {
      cx.strokeStyle = c.fg;
      cx.lineWidth = 1.5;
      cx.stroke();
    }
  }
  // Labels with leaders.
  for (const lb of l.labels) {
    const on = lb.feature === hover || lb.feature === selected;
    const f = p.features[lb.feature];
    cx.strokeStyle = on ? c.fg : alpha(c.muted, 0.7);
    cx.lineWidth = on ? 1 : 0.6;
    cx.beginPath();
    cx.moveTo(lb.ax, lb.ay);
    cx.lineTo(lb.right ? lb.x : lb.x, lb.y);
    cx.stroke();
    cx.font = on ? FONT_BOLD : FONT;
    cx.fillStyle = on ? c.fg : hover >= 0 ? c.muted : c.fg;
    cx.textAlign = lb.right ? "left" : "right";
    cx.textBaseline = "middle";
    cx.fillText(f.name, lb.right ? lb.x + 4 : lb.x - 4, lb.y);
  }
  // The name and size in the middle.
  if (l.tickR > 56) {
    cx.textAlign = "center";
    cx.fillStyle = c.fg;
    cx.font = `600 ${Math.min(16, Math.max(12, l.r / 9))}px system-ui`;
    cx.textBaseline = "bottom";
    cx.fillText(p.name, l.cx, l.cy - 1, l.tickR * 1.5);
    cx.font = FONT;
    cx.fillStyle = c.muted;
    cx.textBaseline = "top";
    cx.fillText(`${p.length.toLocaleString("en-US")} bp`, l.cx, l.cy + 3);
  }
}

function drawLinearSites(cx: CanvasRenderingContext2D, p: Plasmid, l: LinearLayout, sites: readonly Site[], c: Ink) {
  const px = (b: number) => l.x0 + ((b - 1) / Math.max(1, p.length - 1)) * (l.x1 - l.x0);
  cx.font = `${FONT_SIZE - 1}px system-ui`;
  cx.textBaseline = "bottom";
  cx.textAlign = "center";
  let taken = -Infinity;
  for (const s of [...sites].sort((a, b) => a.start - b.start)) {
    const x = px(s.start);
    cx.strokeStyle = c.danger;
    cx.lineWidth = 1;
    cx.beginPath();
    cx.moveTo(x, l.axisY - 4);
    cx.lineTo(x, l.axisY + 6);
    cx.stroke();
    const w = cx.measureText(s.enzyme.name).width;
    if (x - w / 2 < taken + 4) continue;
    taken = x + w / 2;
    cx.fillStyle = c.danger;
    cx.fillText(s.enzyme.name, x, l.axisY - 20);
  }
}

function drawLinear(cx: CanvasRenderingContext2D, p: Plasmid, l: LinearLayout, hover: number, selected: number, c: Ink) {
  cx.strokeStyle = c.muted;
  cx.lineWidth = 1;
  for (const d of [-1.5, 1.5]) {
    cx.beginPath();
    cx.moveTo(l.x0, l.axisY + d);
    cx.lineTo(l.x1, l.axisY + d);
    cx.stroke();
  }
  const px = (b: number) => l.x0 + ((b - 1) / Math.max(1, p.length - 1)) * (l.x1 - l.x0);
  cx.font = `${FONT_SIZE - 1}px system-ui`;
  cx.fillStyle = c.faint;
  cx.strokeStyle = c.faint;
  cx.textAlign = "center";
  cx.textBaseline = "bottom";
  // The ends are labeled too, unless a tick's label sits too close.
  const marks = [1, ...l.ticks.map((tk) => tk.at)].filter((at) => at === 1 || px(p.length) - px(at) > 64);
  for (const at of [...marks, p.length]) {
    const tk = { at };
    const x = px(tk.at);
    cx.beginPath();
    cx.moveTo(x, l.axisY - 3);
    cx.lineTo(x, l.axisY - 8);
    cx.stroke();
    cx.textAlign = tk.at === 1 ? "left" : tk.at === p.length ? "right" : "center";
    cx.fillText(formatBp(tk.at), x, l.axisY - 10);
  }
  for (const b of l.boxes) {
    const f = p.features[b.feature];
    const on = b.feature === hover || b.feature === selected;
    const color = featureColor(f, c.dark);
    const head = Math.min(8, (b.x1 - b.x0) * 0.45);
    const y0 = b.y, y1 = b.y + LANE, ym = b.y + LANE / 2;
    cx.beginPath();
    if (f.strand === 1) {
      cx.moveTo(b.x0, y0); cx.lineTo(b.x1 - head, y0); cx.lineTo(b.x1, ym); cx.lineTo(b.x1 - head, y1); cx.lineTo(b.x0, y1);
    } else if (f.strand === -1) {
      cx.moveTo(b.x1, y0); cx.lineTo(b.x0 + head, y0); cx.lineTo(b.x0, ym); cx.lineTo(b.x0 + head, y1); cx.lineTo(b.x1, y1);
    } else {
      cx.rect(b.x0, y0, b.x1 - b.x0, LANE);
    }
    cx.closePath();
    cx.fillStyle = hover >= 0 && !on ? alpha(color, 0.45) : color;
    cx.fill();
    if (b.feature === selected) {
      cx.strokeStyle = c.fg;
      cx.lineWidth = 1.5;
      cx.stroke();
    }
    cx.font = on ? FONT_BOLD : FONT;
    cx.textBaseline = "middle";
    if (b.labelInside) {
      cx.textAlign = "center";
      cx.fillStyle = "#ffffff"; // atomd-allow-color: label on a colored arrow
    } else {
      cx.textAlign = "left";
      cx.fillStyle = on ? c.fg : hover >= 0 ? c.muted : c.fg;
    }
    cx.fillText(f.name, b.labelX, ym);
  }
}

/** The map itself: a canvas that draws `plasmid` and takes the pointer.
 * `selected` is shared, so a workbench's list and its map agree on it. */
export function MapCanvas(props: { plasmid: Plasmid; selected: Signal<number>; hovered?: Signal<number>; height?: Accessor<number>; sites?: Accessor<readonly Site[]> }) {
  const p = props.plasmid;
  const width = signal(0);
  const rotation = signal(0);
  const hover = props.hovered ?? signal(-1);
  const height = computed(() => (props.height ? props.height() : width() ? heightFor(p, width()) : 0));
  const layout = computed<Layout | null>(() => {
    const w = width(), h = height();
    if (!w || !h) return null;
    return p.topology === "circular" ? circleLayout(p, w, h, rotation()) : linearLayout(p, w);
  });
  let drag: { from: number; rotation: number; moved: boolean } | null = null;
  const at = (x: number, y: number) => {
    const l = layout();
    return l ? hit(p, l, x, y, rotation()) : -1;
  };
  return (
    <View
      testID="molbio-plasmid"
      style={{ width: "100%" }}
      onLayout={(e) => width.set(Math.round(e.bounds.size.width))}
    >
      {() => (height() ? (
        <Canvas
          focusable={false}
          style={{ width: "100%", height: height() }}
          onMouseMove={(e) => {
            const l = layout();
            if (drag && e.pressedButton != null && l && l.kind === "circular") {
              const delta = pointerAngle(l, e.position.x, e.position.y) - drag.from;
              if (Math.abs(delta) > 0.02) drag.moved = true;
              rotation.set(drag.rotation + delta);
              return;
            }
            const i = at(e.position.x, e.position.y);
            if (i !== hover()) hover.set(i);
          }}
          onMouseLeave={() => { drag = null; hover.set(-1); }}
          onPressDown={(e) => {
            const l = layout();
            if (l && l.kind === "circular") drag = { from: pointerAngle(l, e.position.x, e.position.y), rotation: rotation(), moved: false };
          }}
          onPress={(e) => {
            const moved = drag?.moved ?? false;
            drag = null;
            if (moved) return;
            if (e.clickCount === 2) { rotation.set(0); return; }
            const i = at(e.position.x, e.position.y);
            props.selected.set(i === props.selected() ? -1 : i);
          }}
          draw={(cx) => {
            customRev(); // the lab's own colours, once they have been read
            const l = layout();
            if (!l) return;
            const c = ink();
            const sites = props.sites?.() ?? [];
            if (l.kind === "circular") {
              drawCircular(cx, p, l, rotation(), hover(), props.selected(), c);
              if (sites.length) drawCircularSites(cx, p, l, rotation(), sites, c);
            } else {
              drawLinear(cx, p, l, hover(), props.selected(), c);
              if (sites.length) drawLinearSites(cx, p, l, sites, c);
            }
          }}
        />
      ) : null)}
    </View>
  );
}

/** What a plasmid's size, shape and feature count come to, in one line. */
export function plasmidSummary(p: Plasmid): string {
  const gc = gcContent(p.sequence);
  return [
    `${p.length.toLocaleString("en-US")} bp`,
    t(p.topology),
    t("features", { count: p.features.length }),
    gc == null ? null : `GC ${(gc * 100).toFixed(1)}%`,
  ].filter(Boolean).join(" \u00b7 ");
}

/** One feature in a line: its kind, where it is, how long, which strand. */
export function featureLine(f: Feature, length: number): string {
  const range = `${f.start.toLocaleString("en-US")}\u2013${f.end.toLocaleString("en-US")}`;
  return [f.type, range, `${span(f, length).toLocaleString("en-US")} bp`, strandArrow(f), f.notes].filter(Boolean).join(" \u00b7 ");
}

/** The cuts a `plasmid` block asks for with `enzymes:`; none without a sequence. */
function mapSites(source: string, p: Plasmid): Site[] {
  if (!p.sequence) return [];
  let raw: Yaml;
  try { raw = parseYaml(source); } catch { return []; }
  if (raw == null || typeof raw !== "object" || Array.isArray(raw)) return [];
  const choice = readChoice(raw.enzymes ?? raw.restriction);
  if (!choice) return [];
  return findSites(p.sequence, chooseEnzymes(choice), p.topology === "circular" ? "circular" : "linear");
}

/** Where each enzyme cuts, in one line: `EcoRI 284 · PvuII 52, 374`. */
export function siteLine(sites: readonly Site[]): string {
  const by = new Map<string, number[]>();
  for (const s of sites) {
    const list = by.get(s.enzyme.name);
    if (list) list.push(s.start);
    else by.set(s.enzyme.name, [s.start]);
  }
  return [...by.entries()]
    .map(([name, at]) => `${name} ${at.sort((a, b) => a - b).map((n) => n.toLocaleString("en-US")).join(", ")}`)
    .join(" \u00b7 ");
}

export function PlasmidMap(props: BlockProps) {
  const parsed = parsePlasmid(props.source ?? "");
  if (!parsed.ok) {
    return (
      <Column gap={2}>
        {parsed.errors.slice(0, 6).map((e) => <Text tone="danger" size="sm" text={t("error", { message: e })} />)}
      </Column>
    );
  }
  const p = parsed.plasmid;
  const hover = signal(-1);
  const selected = signal(-1);
  const shown = computed(() => (hover() >= 0 ? hover() : selected()));
  const sites = mapSites(props.source ?? "", p);
  return (
    <Column gap={6}>
      <Row gap={8}>
        <Text weight="semibold" text={p.name} />
        <Text size="sm" tone="muted" text={plasmidSummary(p)} />
      </Row>
      <MapCanvas plasmid={p} selected={selected} hovered={hover} sites={() => sites} />
      {sites.length ? <Text size="sm" tone="muted" text={siteLine(sites)} /> : null}
      {() => {
        const i = shown();
        if (i < 0) return <Text size="sm" tone="muted" text=" " />;
        return (
          <Row gap={8}>
            <Text size="sm" weight="semibold" text={p.features[i].name} />
            <Text size="sm" tone="muted" text={featureLine(p.features[i], p.length)} />
          </Row>
        );
      }}
    </Column>
  );
}
