/** @jsxImportSource nsh */
// A ```sequence block: a plasmid's bases in rows, with the complement,
// reading frames, features, ORFs and a GC track. A drag selects bases, a
// press on a feature selects it; the line under the rows says what is
// selected or under the pointer.
import { Canvas, computed, effect, signal, untracked, View, type Accessor, type CanvasRenderingContext2D, type Signal } from "nsh";
import { readFile, resource, queryFiles, t } from "atomd";
import { Button, Column, Row } from "atomd/panel";
import type { BlockProps } from "../atomd/components";
import { featureColor, lanes, type Feature, type Plasmid } from "./plasmid";
import { complement, findOrfs, frameResidues, gcProfile, gcShare, meltingTemp, translate, type Frame } from "./seq";
import { chooseEnzymes } from "./enzymes";
import { findSites, type Site } from "./digest";
import { frames, parseSequenceOptions, plasmidIn, type SequenceOptions } from "./sequence-block";
import { alpha, FONT_MONO, ink, Text, type Ink } from "./ui";
import { customRev } from "./custom-load";

const BASE_SIZE = 12;
const CHAR_W = BASE_SIZE * 0.602; // Menlo's advance
const GROUP_GAP = CHAR_W * 0.7;
const SEQ_H = 17;
const FRAME_H = 15;
const LANE_H = 14;
const GC_H = 16;
const SITE_H = 15;
const PAD = 5;
const PAGE_ROWS = 100;

type Piece = { feature: number; a: number; b: number; lane: number; last: boolean; orf: boolean };

type Model = {
  p: Plasmid;
  seq: string;
  comp: string;
  from: number; // 1-based, inclusive
  to: number;
  options: SequenceOptions;
  fwd: Frame[];
  rev: Frame[];
  residues: Map<Frame, Map<number, string>>;
  features: Feature[]; // the plasmid's, then the ORFs
  orfFrom: number; // index in `features` where ORFs start
  lane: number[];
  gc: Float32Array | null;
  /** Restriction sites to mark, when the block asks for them. */
  sites: Site[];
};

export function buildModel(p: Plasmid, options: SequenceOptions): Model {
  const seq = p.sequence!;
  const [from, to] = options.range
    ? [Math.max(1, Math.min(options.range[0], p.length)), Math.max(1, Math.min(options.range[1], p.length))]
    : [1, p.length];
  const fr = frames(options.translation);
  const residues = new Map<Frame, Map<number, string>>();
  for (const f of fr) residues.set(f, new Map(frameResidues(seq, f).map((r) => [r.at, r.aa])));
  const orfs = options.orfs
    ? findOrfs(seq).map((o): Feature => ({ name: `ORF ${o.aa} aa`, start: o.start, end: o.end, strand: o.strand, type: "ORF" }))
    : [];
  const shown = options.features ? p.features : [];
  const features = [...shown, ...orfs];
  return {
    p, seq, comp: complement(seq), from: Math.min(from, to), to: Math.max(from, to), options,
    fwd: fr.filter((f) => f > 0), rev: fr.filter((f) => f < 0), residues,
    features, orfFrom: shown.length,
    lane: [...lanes(shown, p.length, p.topology === "circular"), ...lanes(orfs, p.length, false).map((l) => l + 1000)],
    gc: options.gc ? gcProfile(seq, options.gcWindow) : null,
    sites: options.restriction
      ? findSites(seq, chooseEnzymes(options.restriction), p.topology === "circular" ? "circular" : "linear")
      : [],
  };
}

/** A feature's stretches inside `a`..`b` (1-based), wrapping ones split. */
function piecesIn(m: Model, a: number, b: number): Piece[] {
  const out: Piece[] = [];
  m.features.forEach((f, i) => {
    const parts: [number, number][] = f.end >= f.start ? [[f.start, f.end]] : [[f.start, m.p.length], [1, f.end]];
    for (const [s, e] of parts) {
      const x = Math.max(s, a), y = Math.min(e, b);
      if (x > y) continue;
      const tip = f.strand === 1 ? f.end : f.strand === -1 ? f.start : -1;
      out.push({ feature: i, a: x, b: y, lane: m.lane[i], last: tip >= x && tip <= y, orf: i >= m.orfFrom });
    }
  });
  // Lanes packed per row: the lanes used here, in order.
  const used = [...new Set(out.map((p) => p.lane))].sort((x, y) => x - y);
  for (const p of out) p.lane = used.indexOf(p.lane);
  return out;
}

const gutterW = (m: Model) => String(m.to).length * CHAR_W + 10;
const baseX = (m: Model, i: number) => gutterW(m) + i * CHAR_W + Math.floor(i / 10) * GROUP_GAP;

function basesPerRow(m: Model, width: number): number {
  if (m.options.wrap) return m.options.wrap;
  const room = width - gutterW(m) - 6;
  const per10 = 10 * CHAR_W + GROUP_GAP;
  return Math.max(10, Math.floor((room + GROUP_GAP) / per10) * 10);
}

type RowGeom = { a: number; b: number; pieces: Piece[]; sites: Site[]; lanes: number; siteY: number; fwdY: number; seqY: number; compY: number; revY: number; laneY: number; gcY: number; h: number };

/** The cuts that fall inside a row, left to right. A cut sits between two bases. */
function sitesIn(m: Model, a: number, b: number): Site[] {
  return m.sites
    .filter((s) => s.topCut >= a - 1 && s.topCut <= b)
    .sort((x, y) => x.topCut - y.topCut || x.enzyme.name.localeCompare(y.enzyme.name));
}

function rowGeom(m: Model, a: number, b: number): RowGeom {
  const pieces = piecesIn(m, a, b);
  const sites = sitesIn(m, a, b);
  const laneCount = pieces.reduce((n, p) => Math.max(n, p.lane + 1), 0);
  let y = PAD;
  const siteY = y; if (sites.length) y += SITE_H;
  const fwdY = y; y += m.fwd.length * FRAME_H;
  const seqY = y; y += SEQ_H;
  const compY = y; if (m.options.complement) y += SEQ_H;
  const revY = y; y += m.rev.length * FRAME_H;
  const laneY = y + (laneCount ? 3 : 0); y = laneY + laneCount * LANE_H;
  const gcY = y; if (m.gc) y += GC_H;
  return { a, b, pieces, sites, lanes: laneCount, siteY, fwdY, seqY, compY, revY, laneY, gcY, h: y + PAD };
}

/** The base (1-based) under `x` in a row starting at `a`, clamped to it. */
function baseAt(m: Model, g: RowGeom, x: number): number {
  const local = x - gutterW(m);
  const per10 = 10 * CHAR_W + GROUP_GAP;
  const chunk = Math.floor(local / per10);
  const within = Math.min(9, Math.max(0, Math.floor((local - chunk * per10) / CHAR_W)));
  return Math.min(g.b, Math.max(g.a, g.a + chunk * 10 + within));
}

function pieceAt(g: RowGeom, m: Model, x: number, y: number): number {
  if (y < g.laneY || y >= g.laneY + g.lanes * LANE_H) return -1;
  const lane = Math.floor((y - g.laneY) / LANE_H);
  const base = baseAt(m, g, x);
  const hit = g.pieces.find((p) => p.lane === lane && base >= p.a && base <= p.b);
  return hit ? hit.feature : -1;
}

function drawRow(cx: CanvasRenderingContext2D, m: Model, g: RowGeom, sel: [number, number] | null, hoverBase: number, hoverFeature: number, c: Ink) {
  const x = (pos: number) => baseX(m, pos - g.a);
  const mono = `${BASE_SIZE}px ${FONT_MONO}`;
  cx.textBaseline = "middle";

  // Selection behind the bases.
  if (sel) {
    const a = Math.max(sel[0], g.a), b = Math.min(sel[1], g.b);
    if (a <= b) {
      cx.fillStyle = alpha(c.accent, 0.22);
      const bottom = m.options.complement ? g.compY + SEQ_H : g.seqY + SEQ_H;
      cx.fillRect(x(a) - 1, g.seqY, x(b) + CHAR_W - x(a) + 2, bottom - g.seqY);
    }
  }
  if (hoverBase >= g.a && hoverBase <= g.b) {
    cx.fillStyle = alpha(c.fg, 0.08);
    cx.fillRect(x(hoverBase) - 1, PAD, CHAR_W + 2, g.h - 2 * PAD);
  }

  // Position of the row's first base.
  cx.font = `${BASE_SIZE - 1}px ${FONT_MONO}`;
  cx.fillStyle = c.faint;
  cx.textAlign = "right";
  cx.fillText(String(g.a), gutterW(m) - 8, g.seqY + SEQ_H / 2);

  // Bases, ten at a time.
  cx.textAlign = "left";
  cx.font = mono;
  for (let s = g.a; s <= g.b; s += 10) {
    const e = Math.min(g.b, s + 9);
    cx.fillStyle = c.fg;
    cx.fillText(m.seq.slice(s - 1, e), x(s), g.seqY + SEQ_H / 2);
    if (m.options.complement) {
      cx.fillStyle = c.muted;
      cx.fillText(m.comp.slice(s - 1, e), x(s), g.compY + SEQ_H / 2);
    }
  }

  // Reading frames: each amino acid over its codon's middle base.
  const frame = (f: Frame, y: number) => {
    const res = m.residues.get(f)!;
    cx.font = `${BASE_SIZE - 1}px ${FONT_MONO}`;
    cx.textAlign = "center";
    for (let pos = g.a; pos <= g.b; pos++) {
      const aa = res.get(pos - 1);
      if (!aa) continue;
      const mid = x(pos) + CHAR_W / 2;
      if (aa === "*") cx.fillStyle = c.danger;
      else if (aa === "M") cx.fillStyle = c.ok;
      else cx.fillStyle = c.muted;
      cx.fillText(aa, mid, y + FRAME_H / 2);
    }
    cx.textAlign = "left";
    cx.fillStyle = c.faint;
    cx.fillText(f > 0 ? `+${f}` : `${f}`, 2, y + FRAME_H / 2);
  };
  m.fwd.forEach((f, k) => frame(f, g.fwdY + k * FRAME_H));
  m.rev.forEach((f, k) => frame(f, g.revY + k * FRAME_H));

  // Features.
  for (const piece of g.pieces) {
    const f = m.features[piece.feature];
    const on = piece.feature === hoverFeature;
    const y0 = g.laneY + piece.lane * LANE_H + 1, h = LANE_H - 3;
    const x0 = x(piece.a), x1 = x(piece.b) + CHAR_W;
    const head = piece.last ? Math.min(6, (x1 - x0) * 0.5) : 0;
    const color = piece.orf ? c.muted : featureColor(f, c.dark);
    cx.beginPath();
    if (f.strand === 1 && head) {
      cx.moveTo(x0, y0); cx.lineTo(x1 - head, y0); cx.lineTo(x1, y0 + h / 2); cx.lineTo(x1 - head, y0 + h); cx.lineTo(x0, y0 + h);
    } else if (f.strand === -1 && head) {
      cx.moveTo(x1, y0); cx.lineTo(x0 + head, y0); cx.lineTo(x0, y0 + h / 2); cx.lineTo(x0 + head, y0 + h); cx.lineTo(x1, y0 + h);
    } else {
      cx.rect(x0, y0, x1 - x0, h);
    }
    cx.closePath();
    if (piece.orf) {
      cx.strokeStyle = on ? c.fg : color;
      cx.lineWidth = 1;
      cx.stroke();
    } else {
      cx.fillStyle = hoverFeature >= 0 && !on ? alpha(color, 0.5) : color;
      cx.fill();
      if (on) { cx.strokeStyle = c.fg; cx.lineWidth = 1; cx.stroke(); }
    }
    cx.font = `${on ? "600 " : ""}10px system-ui`;
    const w = cx.measureText(f.name).width;
    if (w + 8 <= x1 - x0 - head) {
      cx.fillStyle = piece.orf ? c.muted : "#ffffff"; // atomd-allow-color: label on a colored bar
      cx.textAlign = "left";
      cx.fillText(f.name, x0 + 4, y0 + h / 2 + 0.5);
    }
  }

  // Restriction sites: a line down through the bases where the top strand is
  // nicked, the enzyme named above it. Names that would collide are dropped.
  if (g.sites.length) {
    const bottom = m.options.complement ? g.compY + SEQ_H : g.seqY + SEQ_H;
    cx.font = `10px system-ui`;
    cx.textBaseline = "middle";
    let taken = -Infinity;
    for (const site of g.sites) {
      const cut = site.topCut;
      const at = cut + 1 <= g.b ? x(cut + 1) : x(g.b) + CHAR_W;
      cx.strokeStyle = alpha(c.danger, 0.55);
      cx.lineWidth = 1;
      cx.beginPath();
      cx.moveTo(at, g.siteY + SITE_H - 3);
      cx.lineTo(at, bottom);
      cx.stroke();
      const label = `${site.enzyme.name} ${site.start.toLocaleString("en-US")}`;
      const w = cx.measureText(label).width;
      if (at - w / 2 < taken + 4) continue;
      taken = at + w / 2;
      cx.fillStyle = c.muted;
      cx.textAlign = "center";
      cx.fillText(label, at, g.siteY + SITE_H / 2 - 2);
    }
    cx.textAlign = "left";
  }

  // GC: a bar per base, the 50% line through them.
  if (m.gc) {
    const top = g.gcY + 2, h = GC_H - 4;
    cx.fillStyle = alpha(c.accent, 0.55);
    for (let pos = g.a; pos <= g.b; pos++) {
      const v = m.gc[pos - 1];
      cx.fillRect(x(pos), top + h * (1 - v), CHAR_W - 0.5, h * v);
    }
    cx.strokeStyle = c.faint;
    cx.lineWidth = 0.5;
    cx.beginPath();
    cx.moveTo(x(g.a), top + h / 2);
    cx.lineTo(x(g.b) + CHAR_W, top + h / 2);
    cx.stroke();
  }
}

/** What the block shows: the plasmid found and read, or why not. */
async function findPlasmid(o: SequenceOptions, notePath: string): Promise<{ plasmid: Plasmid } | { error: string }> {
  const read = async (path: string) => {
    const file = await readFile(path) as { text?: string };
    return file.text ?? "";
  };
  if (o.bases) {
    return { plasmid: { name: o.plasmid || t("seq.untitled"), length: o.bases.length, topology: "linear", features: [], sequence: o.bases } };
  }
  if (o.source === ".") {
    try {
      return plasmidIn(await read(notePath), o.plasmid, true) ?? { error: t("seq.notIn", { name: o.plasmid, path: notePath }) };
    } catch {
      return { error: t("seq.noSource", { path: notePath }) };
    }
  }
  if (o.source) {
    const path = /\.[a-z]+$/i.test(o.source) ? o.source : `${o.source}.md`;
    let text: string;
    try { text = await read(path); } catch { return { error: t("seq.noSource", { path }) }; }
    return plasmidIn(text, o.plasmid, true) ?? { error: t("seq.notIn", { name: o.plasmid, path }) };
  }
  try {
    const here = plasmidIn(await read(notePath), o.plasmid, false);
    if (here) return here;
  } catch { /* the note is new: look elsewhere */ }
  const res = await queryFiles({ where: { field: "basename", value: o.plasmid }, select: ["path"], limit: 2 }) as { rows: { path: string }[] };
  if (res.rows.length > 1) return { error: t("seq.ambiguous", { name: o.plasmid }) };
  if (res.rows.length === 1) {
    return plasmidIn(await read(res.rows[0].path), o.plasmid, true) ?? { error: t("seq.notIn", { name: o.plasmid, path: res.rows[0].path }) };
  }
  return { error: t("seq.notFound", { name: o.plasmid }) };
}

function SequenceRow(props: { m: Model; g: RowGeom; sel: Accessor<[number, number] | null>; hoverBase: Accessor<number>; hoverFeature: Accessor<number>; ui: Ui }) {
  const { m, g, ui } = props;
  // Only what touches this row: a change elsewhere doesn't redraw it.
  const sel = computed(() => {
    const s = props.sel();
    return s && s[1] >= g.a && s[0] <= g.b ? s : null;
  }, { equals: (x, y) => x === y || (!!x && !!y && Math.max(x[0], g.a) === Math.max(y[0], g.a) && Math.min(x[1], g.b) === Math.min(y[1], g.b)) });
  const hb = computed(() => { const h = props.hoverBase(); return h >= g.a && h <= g.b ? h : -1; });
  const hf = computed(() => { const f = props.hoverFeature(); return g.pieces.some((p) => p.feature === f) ? f : -1; });
  return (
    <Canvas
      focusable={false}
      style={{ width: "100%", height: g.h }}
      onMouseMove={(e) => ui.move(g, e.position.x, e.position.y, e.pressedButton != null)}
      onMouseLeave={() => ui.leave()}
      onPressDown={(e) => ui.down(g, e.position.x, e.position.y)}
      onPress={(e) => ui.press(g, e.position.x, e.position.y, e.clickCount)}
      draw={(cx) => { customRev(); drawRow(cx, m, g, sel(), hb(), hf(), ink()); }}
    />
  );
}

type Ui = {
  move(g: RowGeom, x: number, y: number, dragging: boolean): void;
  leave(): void;
  down(g: RowGeom, x: number, y: number): void;
  press(g: RowGeom, x: number, y: number, clicks: number): void;
};

export function SequenceBody(props: { m: Model; feature?: Signal<number> }) {
  const { m } = props;
  const width = signal(0);
  const pages = signal(1);
  const sel = signal<[number, number] | null>(null);
  const hoverBase = signal(-1);
  const hoverFeature = signal(-1);
  let anchor = -1, moved = false;

  const ui: Ui = {
    move(g, x, y, dragging) {
      const base = baseAt(m, g, x);
      if (dragging && anchor > 0) {
        if (base !== anchor) moved = true;
        if (moved) sel.set([Math.min(anchor, base), Math.max(anchor, base)]);
      }
      hoverBase.set(base);
      hoverFeature.set(pieceAt(g, m, x, y));
    },
    leave() { hoverBase.set(-1); hoverFeature.set(-1); },
    down(g, x) { anchor = baseAt(m, g, x); moved = false; },
    press(g, x, y, clicks) {
      const wasDrag = moved;
      anchor = -1; moved = false;
      if (wasDrag) return;
      const f = pieceAt(g, m, x, y);
      if (f >= 0) {
        const feat = m.features[f];
        sel.set(feat.end >= feat.start ? [feat.start, feat.end] : [feat.start, m.p.length]);
        props.feature?.set(f < m.orfFrom ? f : -1);
      } else if (clicks === 2) {
        sel.set([m.from, m.to]);
        props.feature?.set(-1);
      } else {
        sel.set(null);
        props.feature?.set(-1);
      }
    },
  };

  // A feature picked elsewhere (a workbench's list, its map) selects its
  // bases here.
  if (props.feature) {
    const outside = props.feature;
    effect(() => {
      const i = outside();
      if (i < 0 || i >= m.orfFrom) return;
      const f = m.features[i];
      untracked(() => sel.set(f.end >= f.start ? [f.start, f.end] : [f.start, m.p.length]));
    });
  }

  const rows = computed(() => {
    const w = width();
    if (!w) return [] as RowGeom[];
    const per = basesPerRow(m, w);
    const out: RowGeom[] = [];
    for (let a = m.from; a <= m.to; a += per) out.push(rowGeom(m, a, Math.min(m.to, a + per - 1)));
    return out;
  });

  const info = computed(() => {
    const s = sel();
    if (s) {
      const bases = m.seq.slice(s[0] - 1, s[1]);
      const bits = [
        `${s[0].toLocaleString("en-US")}–${s[1].toLocaleString("en-US")}`,
        `${bases.length.toLocaleString("en-US")} bp`,
        `GC ${(gcShare(bases) * 100).toFixed(1)}%`,
      ];
      if (bases.length <= 60) bits.push(`Tm ${meltingTemp(bases).toFixed(1)} °C`);
      if (bases.length % 3 === 0 && bases.length <= 90) bits.push(translate(bases));
      return { title: t("seq.selected"), text: bits.join(" · ") };
    }
    const f = hoverFeature();
    if (f >= 0) {
      const feat = m.features[f];
      return { title: feat.name, text: `${feat.type} · ${feat.start.toLocaleString("en-US")}–${feat.end.toLocaleString("en-US")}` };
    }
    const b = hoverBase();
    if (b > 0) return { title: t("seq.position", { n: b.toLocaleString("en-US") }), text: `${m.seq[b - 1]} · GC ${m.gc ? (m.gc[b - 1] * 100).toFixed(0) + "%" : ""}`.replace(/ · GC $/, "") };
    return null;
  });

  return (
    <Column gap={4}>
      {() => {
        const i = info();
        return i
          ? <Row gap={8}><Text size="sm" weight="semibold" text={i.title} /><Text size="sm" tone="muted" text={i.text} /></Row>
          : <Text size="sm" tone="muted" text={t("seq.hint")} />;
      }}
      <View style={{ width: "100%" }} onLayout={(e) => width.set(Math.round(e.bounds.size.width))}>
        {() => {
          const all = rows();
          const shown = all.slice(0, pages() * PAGE_ROWS);
          return [
            ...shown.map((g) => <SequenceRow m={m} g={g} sel={sel} hoverBase={hoverBase} hoverFeature={hoverFeature} ui={ui} />),
            all.length > shown.length
              ? <Button variant="ghost" label={t("seq.more", { count: all.length - shown.length })} onPress={() => pages.update((n) => n + 1)} />
              : null,
          ];
        }}
      </View>
    </Column>
  );
}

export function SequenceView(props: BlockProps) {
  const parsed = parseSequenceOptions(props.source ?? "");
  if (!parsed.ok) return <Text tone="danger" size="sm" text={t("seq.error", { message: parsed.error })} />;
  const o = parsed.options;
  const found = resource(() => findPlasmid(o, props.path), { reloadOn: ["vault"] });
  return (
    <Column gap={6}>
      {() => {
        const r = found();
        if (!r) return <Text size="sm" tone="muted" text={found.error() ? t("seq.error", { message: String(found.error()) }) : t("seq.loading")} />;
        if ("error" in r) return <Text tone="danger" size="sm" text={t("seq.error", { message: r.error })} />;
        const p = r.plasmid;
        if (!p.sequence) return <Text tone="danger" size="sm" text={t("seq.error", { message: t("seq.noBases", { name: p.name }) })} />;
        const m = buildModel(p, o);
        const head = [
          `${(m.to - m.from + 1).toLocaleString("en-US")} bp`,
          o.range ? `${m.from.toLocaleString("en-US")}–${m.to.toLocaleString("en-US")}` : null,
          `GC ${(gcShare(m.seq.slice(m.from - 1, m.to)) * 100).toFixed(1)}%`,
        ].filter(Boolean).join(" · ");
        return (
          <Column gap={6}>
            <Row gap={8}>
              <Text weight="semibold" text={p.name} />
              <Text size="sm" tone="muted" text={head} />
            </Row>
            <SequenceBody m={m} />
          </Column>
        );
      }}
    </Column>
  );
}
