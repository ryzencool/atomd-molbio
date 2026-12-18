// Where a plasmid map's parts go: pure geometry, so drawing and hit
// testing share it. Angles are radians, clockwise from 12 o'clock's
// x axis as the canvas has them (0 at 3 o'clock).
import { lanes, span, tickStep, type Feature, type Plasmid } from "./plasmid";

export const LANE = 12;
export const LANE_GAP = 4;
export const LABEL_LINE = 15;
export const FONT_SIZE = 11;

/** About how wide `text` is at the label size, before a canvas measures it. */
export function textWidth(text: string): number {
  let w = 0;
  for (const ch of text) w += ch.codePointAt(0)! > 0x2e80 ? FONT_SIZE : FONT_SIZE * 0.58;
  return w;
}

export type CircleLabel = { feature: number; x: number; y: number; ax: number; ay: number; ex: number; ey: number; right: boolean; w: number };

export type CircleLayout = {
  kind: "circular";
  cx: number; cy: number; r: number;
  lanes: number[];
  laneCount: number;
  ticks: { at: number; major: boolean }[];
  tickR: number;
  labels: CircleLabel[];
};

export type LinearBox = { feature: number; x0: number; x1: number; y: number; lane: number; labelInside: boolean; labelX: number };

export type LinearLayout = {
  kind: "linear";
  x0: number; x1: number; axisY: number;
  boxes: LinearBox[];
  ticks: { at: number; major: boolean }[];
};

export type Layout = CircleLayout | LinearLayout;

/** The angle of base `p` (1-based) turned by `rotation`. */
export function angleOf(p: number, length: number, rotation: number): number {
  return ((p - 1) / length) * Math.PI * 2 - Math.PI / 2 + rotation;
}

export function laneRadius(layout: CircleLayout, lane: number): number {
  return layout.r - lane * (LANE + LANE_GAP);
}

/** The map's height at `width`. */
export function heightFor(p: Plasmid, width: number): number {
  if (p.topology === "circular") return Math.round(Math.max(280, Math.min(width * 0.78, 520)));
  return linearLayout(p, width).boxes.reduce((h, b) => Math.max(h, b.y + LANE + 14), 76);
}

export function circleLayout(p: Plasmid, width: number, height: number, rotation: number): CircleLayout {
  const cx = width / 2, cy = height / 2;
  const longest = p.features.reduce((m, f) => Math.max(m, textWidth(f.name)), 0);
  const r = Math.max(64, Math.min(height / 2 - 34, width / 2 - Math.min(longest, 110) - 40));
  const fl = lanes(p.features, p.length, true);
  // Lanes run inward; past ~45% of the radius they'd crowd the center.
  const maxLanes = Math.max(1, Math.floor((r * 0.55) / (LANE + LANE_GAP)));
  const laneOf = fl.map((l) => Math.min(l, maxLanes - 1));
  const laneCount = laneOf.reduce((m, l) => Math.max(m, l + 1), 1);
  const step = tickStep(p.length, 12);
  const ticks: { at: number; major: boolean }[] = [];
  for (let at = step; at < p.length; at += step) ticks.push({ at, major: true });
  const tickR = r - laneCount * (LANE + LANE_GAP) - 2;

  // Labels: each beside its feature's middle, pushed apart up and down on
  // its side of the circle.
  const labelR = r + LANE / 2 + 18;
  const want = p.features.map((f, i) => {
    const mid = f.start + (span(f, p.length) - 1) / 2;
    const a = angleOf(((mid - 1) % p.length) + 1, p.length, rotation);
    return { i, a, y: cy + labelR * Math.sin(a), right: Math.cos(a) >= 0 };
  });
  const labels: CircleLabel[] = [];
  const top = 8 + LABEL_LINE / 2, bottom = height - 8 - LABEL_LINE / 2;
  const capacity = Math.floor((bottom - top) / LABEL_LINE) + 1;
  for (const right of [true, false]) {
    let side = want.filter((w) => w.right === right);
    // Too many for the side: the shortest go unlabeled (hover still names them).
    if (side.length > capacity) {
      side = [...side].sort((a, b) => span(p.features[b.i], p.length) - span(p.features[a.i], p.length)).slice(0, capacity);
    }
    side.sort((a, b) => a.y - b.y);
    const ys = side.map((w) => Math.min(Math.max(w.y, top), bottom));
    for (let k = 1; k < ys.length; k++) ys[k] = Math.max(ys[k], ys[k - 1] + LABEL_LINE);
    if (ys.length && ys[ys.length - 1] > bottom) {
      ys[ys.length - 1] = bottom;
      for (let k = ys.length - 2; k >= 0; k--) ys[k] = Math.min(ys[k], ys[k + 1] - LABEL_LINE);
    }
    side.forEach((w, k) => {
      const y = ys[k];
      const dy = y - cy;
      const reach = labelR + 6;
      const dx = Math.sqrt(Math.max(0, reach * reach - dy * dy));
      const x = right ? cx + Math.max(dx, 14) : cx - Math.max(dx, 14);
      const ar = r + LANE / 2 + 2;
      const lane = laneOf[w.i];
      const er = laneRadius({ r } as CircleLayout, lane) + LANE / 2;
      labels.push({
        feature: w.i, x, y,
        ax: cx + ar * Math.cos(w.a), ay: cy + ar * Math.sin(w.a),
        ex: cx + er * Math.cos(w.a), ey: cy + er * Math.sin(w.a),
        right, w: textWidth(p.features[w.i].name),
      });
    });
  }
  return { kind: "circular", cx, cy, r, lanes: laneOf, laneCount, ticks, tickR, labels };
}

export function linearLayout(p: Plasmid, width: number): LinearLayout {
  const x0 = 12, x1 = Math.max(x0 + 40, width - 12);
  const px = (b: number) => x0 + ((b - 1) / Math.max(1, p.length - 1)) * (x1 - x0);
  const axisY = 30;
  // Pack in pixels, the label's width counted when it sits after the arrow.
  const order = p.features.map((_, i) => i).sort((a, b) => p.features[a].start - p.features[b].start);
  const laneEnds: number[] = [];
  const boxes: LinearBox[] = [];
  for (const i of order) {
    const f = p.features[i];
    const a = px(Math.min(f.start, f.end)), b = Math.max(px(Math.max(f.start, f.end)), a + 3);
    const tw = textWidth(f.name);
    const inside = tw + 10 <= b - a;
    const end = inside ? b : Math.min(b + 4 + tw, x1 + 200);
    let lane = 0;
    while (laneEnds[lane] !== undefined && laneEnds[lane] + 6 > a) lane++;
    laneEnds[lane] = end;
    boxes.push({ feature: i, x0: a, x1: b, y: axisY + 18 + lane * (LANE + 10), lane, labelInside: inside, labelX: inside ? (a + b) / 2 : b + 4 });
  }
  const step = tickStep(p.length, Math.max(3, Math.floor((x1 - x0) / 80)));
  const ticks: { at: number; major: boolean }[] = [];
  for (let at = step; at < p.length; at += step) ticks.push({ at, major: true });
  return { kind: "linear", x0, x1, axisY, boxes, ticks };
}

/** The feature under (`x`, `y`), or -1. */
export function hit(p: Plasmid, layout: Layout, x: number, y: number, rotation: number): number {
  if (layout.kind === "linear") {
    for (const b of layout.boxes) {
      const right = b.labelInside ? b.x1 : b.labelX + textWidth(p.features[b.feature].name);
      if (x >= b.x0 - 2 && x <= right + 2 && y >= b.y - 3 && y <= b.y + LANE + 3) return b.feature;
    }
    return -1;
  }
  for (const l of layout.labels) {
    const left = l.right ? l.x + 4 : l.x - 4 - l.w;
    if (x >= left - 2 && x <= left + l.w + 2 && Math.abs(y - l.y) <= LABEL_LINE / 2) return l.feature;
  }
  const dx = x - layout.cx, dy = y - layout.cy;
  const d = Math.hypot(dx, dy);
  // Turned back to the unrotated map, 0 at 12 o'clock, 0..2π.
  let a = Math.atan2(dy, dx) + Math.PI / 2 - rotation;
  a = ((a % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
  const base = (a / (Math.PI * 2)) * p.length + 1;
  let best = -1, bestSpan = Infinity;
  p.features.forEach((f, i) => {
    const lr = laneRadius(layout, layout.lanes[i]);
    if (Math.abs(d - lr) > LANE / 2 + 2) return;
    const inside = f.end >= f.start ? base >= f.start && base <= f.end + 1 : base >= f.start || base <= f.end + 1;
    const s = span(f, p.length);
    if (inside && s < bestSpan) { best = i; bestSpan = s; }
  });
  return best;
}

/** The angle at (`x`, `y`) around the circle's center. */
export function pointerAngle(layout: CircleLayout, x: number, y: number): number {
  return Math.atan2(y - layout.cy, x - layout.cx);
}

export function strandArrow(f: Feature): string {
  return f.strand === 1 ? "→" : f.strand === -1 ? "←" : "–";
}
