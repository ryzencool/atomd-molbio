// A plasmid map as SVG: the same geometry the canvas draws, written out as
// a file that opens and prints anywhere. atomd gives a plugin no way to
// rasterize a canvas, so SVG is what MolBio can write itself.
import { featureColor, span, type Feature, type Plasmid } from "./plasmid";
import { angleOf, circleLayout, heightFor, LANE, laneRadius, linearLayout, strandArrow } from "./map";
import type { Site } from "./digest";

/** The colours the file carries; a map must read on paper, so these are the
 * light theme's, not the app's tokens. */
const INK = {
  fg: "#1f2328", muted: "#57606a", faint: "#8b949e", line: "#d0d7de", bg: "#ffffff", // atomd-allow-color
}; // atomd-allow-color

const esc = (text: string) =>
  text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

const n = (x: number) => (Math.round(x * 100) / 100).toString();

/** An arc from angle `a0` to `a1` at radius `r`, as a path's d. */
function ring(cx: number, cy: number, r: number, width: number, a0: number, a1: number): string {
  const inner = r - width / 2;
  const outer = r + width / 2;
  const sweep = a1 - a0;
  const big = sweep > Math.PI ? 1 : 0;
  const p = (radius: number, a: number) => `${n(cx + radius * Math.cos(a))} ${n(cy + radius * Math.sin(a))}`;
  return [
    `M ${p(outer, a0)}`,
    `A ${n(outer)} ${n(outer)} 0 ${big} 1 ${p(outer, a1)}`,
    `L ${p(inner, a1)}`,
    `A ${n(inner)} ${n(inner)} 0 ${big} 0 ${p(inner, a0)}`,
    "Z",
  ].join(" ");
}

function arrowName(f: Feature): string {
  const arrow = strandArrow(f);
  return arrow ? `${f.name} ${arrow}` : f.name;
}

export type SvgOptions = {
  /** Draw it as a circle or a line; a plasmid's own topology by default. */
  kind?: "circular" | "linear";
  width?: number;
  /** Cut sites to mark, as the Digest tab has them. */
  sites?: readonly Site[];
  dark?: boolean;
};

/** A plasmid map as a whole SVG document. */
export function mapSvg(p: Plasmid, options: SvgOptions = {}): string {
  const kind = options.kind ?? (p.topology === "circular" ? "circular" : "linear");
  const width = Math.max(320, Math.min(1600, options.width ?? 760));
  const asCircle = { ...p, topology: "circular" as const };
  const asLine = { ...p, topology: "linear" as const };
  const height = kind === "circular" ? heightFor(asCircle, width) : heightFor(asLine, width) + 30;
  const body = kind === "circular"
    ? circleBody(p, width, height, options.sites ?? [])
    : lineBody(p, width, options.sites ?? []);
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img" aria-label="${esc(p.name)}">`,
    `<title>${esc(p.name)}</title>`,
    `<rect width="${width}" height="${height}" fill="${INK.bg}"/>`,
    `<g font-family="system-ui, -apple-system, Helvetica, Arial, sans-serif" font-size="11">`,
    body,
    "</g>",
    "</svg>",
    "",
  ].join("\n");
}

function circleBody(p: Plasmid, width: number, height: number, sites: readonly Site[]): string {
  const l = circleLayout({ ...p, topology: "circular" }, width, height, 0);
  const out: string[] = [];
  // The backbone.
  out.push(`<circle cx="${n(l.cx)}" cy="${n(l.cy)}" r="${n(l.r)}" fill="none" stroke="${INK.line}" stroke-width="${LANE}"/>`);
  // The ticks.
  for (const tick of l.ticks) {
    const a = angleOf(tick.at, p.length, 0);
    const r0 = l.tickR, r1 = l.tickR - 5;
    out.push(`<line x1="${n(l.cx + r0 * Math.cos(a))}" y1="${n(l.cy + r0 * Math.sin(a))}" x2="${n(l.cx + r1 * Math.cos(a))}" y2="${n(l.cy + r1 * Math.sin(a))}" stroke="${INK.faint}"/>`);
    const tr = l.tickR - 14;
    out.push(`<text x="${n(l.cx + tr * Math.cos(a))}" y="${n(l.cy + tr * Math.sin(a))}" fill="${INK.faint}" font-size="9" text-anchor="middle" dominant-baseline="middle">${tick.at.toLocaleString("en-US")}</text>`);
  }
  // The features, lane by lane.
  p.features.forEach((f, i) => {
    const lane = l.lanes[i];
    const r = laneRadius(l, lane);
    const a0 = angleOf(f.start, p.length, 0);
    const a1 = a0 + (span(f, p.length) / p.length) * Math.PI * 2;
    out.push(`<path d="${ring(l.cx, l.cy, r, LANE, a0, a1)}" fill="${featureColor(f, false)}" />`);
  });
  // The labels, each on a line out to its feature.
  for (const label of l.labels) {
    const f = p.features[label.feature];
    out.push(`<polyline points="${n(label.ax)},${n(label.ay)} ${n(label.ex)},${n(label.ey)} ${n(label.x)},${n(label.y)}" fill="none" stroke="${INK.line}"/>`);
    out.push(`<text x="${n(label.x + (label.right ? 4 : -4))}" y="${n(label.y)}" fill="${INK.fg}" text-anchor="${label.right ? "start" : "end"}" dominant-baseline="middle">${esc(arrowName(f))}</text>`);
  }
  // The cut sites, as marks outside the backbone.
  for (const site of sites) {
    const a = angleOf(site.topCut, p.length, 0);
    const r0 = l.r + LANE / 2 + 2, r1 = r0 + 7;
    out.push(`<line x1="${n(l.cx + r0 * Math.cos(a))}" y1="${n(l.cy + r0 * Math.sin(a))}" x2="${n(l.cx + r1 * Math.cos(a))}" y2="${n(l.cy + r1 * Math.sin(a))}" stroke="${INK.muted}"/>`);
  }
  // The name and size in the middle.
  out.push(`<text x="${n(l.cx)}" y="${n(l.cy - 7)}" fill="${INK.fg}" font-size="14" font-weight="600" text-anchor="middle">${esc(p.name)}</text>`);
  out.push(`<text x="${n(l.cx)}" y="${n(l.cy + 11)}" fill="${INK.muted}" text-anchor="middle">${p.length.toLocaleString("en-US")} bp</text>`);
  return out.join("\n");
}

function lineBody(p: Plasmid, width: number, sites: readonly Site[]): string {
  const l = linearLayout({ ...p, topology: "linear" }, width);
  const out: string[] = [];
  const y = l.axisY + 22;
  out.push(`<text x="${n(l.x0)}" y="16" fill="${INK.fg}" font-size="14" font-weight="600">${esc(p.name)}</text>`);
  out.push(`<text x="${n(l.x1)}" y="16" fill="${INK.muted}" text-anchor="end">${p.length.toLocaleString("en-US")} bp</text>`);
  out.push(`<line x1="${n(l.x0)}" y1="${n(y)}" x2="${n(l.x1)}" y2="${n(y)}" stroke="${INK.line}" stroke-width="2"/>`);
  for (const tick of l.ticks) {
    const x = l.x0 + ((tick.at - 1) / Math.max(1, p.length - 1)) * (l.x1 - l.x0);
    out.push(`<line x1="${n(x)}" y1="${n(y)}" x2="${n(x)}" y2="${n(y + 5)}" stroke="${INK.faint}"/>`);
    out.push(`<text x="${n(x)}" y="${n(y + 16)}" fill="${INK.faint}" font-size="9" text-anchor="middle">${tick.at.toLocaleString("en-US")}</text>`);
  }
  for (const box of l.boxes) {
    const f = p.features[box.feature];
    out.push(`<rect x="${n(box.x0)}" y="${n(box.y + 22)}" width="${n(Math.max(2, box.x1 - box.x0))}" height="${LANE}" rx="2" fill="${featureColor(f, false)}"/>`);
    out.push(`<text x="${n(box.labelX)}" y="${n(box.y + 22 + LANE / 2)}" fill="${box.labelInside ? "#ffffff" : INK.fg}" text-anchor="${box.labelInside ? "middle" : "start"}" dominant-baseline="middle">${esc(arrowName(f))}</text>`); // atomd-allow-color
  }
  for (const site of sites) {
    const x = l.x0 + ((site.topCut - 1) / Math.max(1, p.length - 1)) * (l.x1 - l.x0);
    out.push(`<line x1="${n(x)}" y1="${n(y - 9)}" x2="${n(x)}" y2="${n(y + 2)}" stroke="${INK.muted}"/>`);
    out.push(`<text x="${n(x)}" y="${n(y - 12)}" fill="${INK.muted}" font-size="9" text-anchor="middle">${esc(site.enzyme.name)}</text>`);
  }
  return out.join("\n");
}

/** How tall a map of `p` comes out, so a caller can say so. */
export function svgSize(p: Plasmid, options: SvgOptions = {}): { width: number; height: number } {
  const kind = options.kind ?? (p.topology === "circular" ? "circular" : "linear");
  const width = Math.max(320, Math.min(1600, options.width ?? 760));
  const height = kind === "circular"
    ? heightFor({ ...p, topology: "circular" }, width)
    : heightFor({ ...p, topology: "linear" }, width) + 30;
  return { width, height };
}
