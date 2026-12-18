// A plasmid block's data: the same YAML MolBio for Obsidian writes
// (name, length, topology, features, sequence), checked.
import { parseYaml, type Yaml } from "./yaml";

export type Strand = 1 | -1 | 0;
export type Topology = "circular" | "linear";

export type Feature = {
  name: string;
  start: number;
  end: number;
  strand: Strand;
  type: string;
  color?: string;
  notes?: string;
};

export type Plasmid = {
  name: string;
  length: number;
  topology: Topology;
  features: Feature[];
  sequence?: string;
};

export type Parsed = { ok: true; plasmid: Plasmid } | { ok: false, errors: string[] };

const TYPE_ALIASES: Record<string, string> = {
  origin: "rep_origin", ori: "rep_origin", rep: "rep_origin",
  prom: "promoter", term: "terminator", cds: "CDS", gene: "gene", rbs: "RBS",
  primer: "primer_bind", protein: "protein_bind", misc: "misc_feature",
  feature: "misc_feature", polya: "polyA_signal", poly_a: "polyA_signal",
};

/** Its INSDC feature key, as GenBank writes it. */
export function canonicalType(raw: string): string {
  const t = raw.trim();
  return TYPE_ALIASES[t.toLowerCase()] ?? t;
}

export function parseStrand(v: Yaml | undefined): Strand | null {
  if (v == null) return 1;
  if (typeof v === "number") return v === 1 ? 1 : v === -1 ? -1 : v === 0 ? 0 : null;
  if (typeof v !== "string") return null;
  const s = v.trim().toLowerCase();
  if (["+", "+1", "1", "forward", "fwd", "f"].includes(s)) return 1;
  if (["-", "−", "-1", "reverse", "rev", "r"].includes(s)) return -1;
  if (["0", ".", "none", "unknown", "unstranded", "u"].includes(s)) return 0;
  return null;
}

function int(v: Yaml | undefined): number | null {
  const n = typeof v === "number" ? v : typeof v === "string" && /^\s*\d+\s*$/.test(v) ? Number(v) : NaN;
  return Number.isSafeInteger(n) && n > 0 ? n : null;
}

const COLOR = /^(#[0-9a-f]{3}|#[0-9a-f]{6}|#[0-9a-f]{8})$/i;

export function parsePlasmid(source: string): Parsed {
  let raw: Yaml;
  try {
    raw = parseYaml(source);
  } catch (e) {
    return { ok: false, errors: [e instanceof Error ? e.message : String(e)] };
  }
  if (raw == null || typeof raw !== "object" || Array.isArray(raw)) {
    return { ok: false, errors: ["write it as YAML key: value pairs (name, length, features)"] };
  }
  const errors: string[] = [];
  const name = raw.name == null || raw.name === "" ? null : String(raw.name).trim();
  if (!name) errors.push(`"name" is missing`);

  let sequence: string | undefined;
  if (raw.sequence != null && raw.sequence !== "") {
    if (typeof raw.sequence !== "string") errors.push(`"sequence" must be DNA bases`);
    else {
      sequence = raw.sequence.replace(/[\s\d]/g, "").toUpperCase();
      if (/[^ACGTURYSWKMBDHVN]/.test(sequence)) errors.push(`"sequence" holds a letter that isn't a base`);
    }
  }
  let length = int(raw.length);
  if (raw.length == null && sequence) length = sequence.length;
  if (length == null) errors.push(`"length" must be a whole number of bases`);
  else if (sequence && sequence.length !== length) errors.push(`"sequence" has ${sequence.length} bases, "length" says ${length}`);

  const topo = raw.topology == null ? "circular" : String(raw.topology).trim().toLowerCase();
  if (topo !== "circular" && topo !== "linear") errors.push(`"topology" is circular or linear`);
  const topology = topo as Topology;

  const features: Feature[] = [];
  if (raw.features != null) {
    if (!Array.isArray(raw.features)) errors.push(`"features" must be a list`);
    else raw.features.forEach((f, i) => {
      if (f == null || typeof f !== "object" || Array.isArray(f)) { errors.push(`features[${i + 1}] must be a mapping`); return; }
      const fname = f.name == null ? "" : String(f.name).trim();
      const label = fname || `features[${i + 1}]`;
      if (!fname) { errors.push(`${label}: "name" is missing`); return; }
      const start = int(f.start), end = int(f.end);
      if (start == null || end == null) { errors.push(`${label}: "start" and "end" must be whole numbers from 1`); return; }
      if (length != null && (start > length || end > length)) { errors.push(`${label}: ${start}..${end} is past the end (${length} bp)`); return; }
      if (end < start && topology === "linear") { errors.push(`${label}: end before start only wraps on a circular plasmid`); return; }
      const strand = parseStrand(f.strand);
      if (strand == null) { errors.push(`${label}: "strand" is +, - or 0`); return; }
      const color = typeof f.color === "string" && COLOR.test(f.color.trim()) ? f.color.trim() : undefined;
      const notes = typeof f.notes === "string" && f.notes.trim() ? f.notes.trim() : undefined;
      features.push({ name: fname, start, end, strand, type: canonicalType(f.type == null ? "misc_feature" : String(f.type)), color, notes });
    });
  }
  if (errors.length || !name || length == null) return { ok: false, errors };
  return { ok: true, plasmid: { name, length, topology, features, sequence } };
}

/** How many bases the feature covers (one wrapping the origin included). */
export function span(f: Feature, length: number): number {
  return f.end >= f.start ? f.end - f.start + 1 : length - f.start + 1 + f.end;
}

/** Feature colors by kind, one pair per theme (light, dark): the
 * conventions plasmid maps share, not the app's theme. */
const PALETTE: Record<string, [string, string]> = {
  CDS: ["#4f7fd9", "#6f9bf0"], // atomd-allow-color
  gene: ["#6a8fd0", "#88a9e6"], // atomd-allow-color
  promoter: ["#2f9e62", "#4cc283"], // atomd-allow-color
  terminator: ["#d0504a", "#ef7069"], // atomd-allow-color
  rep_origin: ["#d6962a", "#f0b44c"], // atomd-allow-color
  RBS: ["#8a63d2", "#a988ec"], // atomd-allow-color
  primer_bind: ["#2a9fb0", "#4cc3d4"], // atomd-allow-color
  protein_bind: ["#c25a9a", "#e07cba"], // atomd-allow-color
  polyA_signal: ["#9c7a3c", "#c29d5a"], // atomd-allow-color
  misc_recomb: ["#7d8794", "#9aa4b1"], // atomd-allow-color
  misc_feature: ["#7d8794", "#9aa4b1"], // atomd-allow-color
};

/** Colours a lab set for itself, by feature type. */
let ownColors: Record<string, string> = {};

/** Takes the lab's own colours, replacing whatever was registered before. */
export function registerColors(colors: Record<string, string>): void {
  ownColors = { ...colors };
}

export function customColors(): Record<string, string> {
  return ownColors;
}

export function featureColor(f: Feature, dark: boolean): string {
  if (f.color) return f.color;
  const own = ownColors[f.type];
  if (own) return own;
  const pair = PALETTE[f.type] ?? PALETTE.misc_feature;
  return pair[dark ? 1 : 0];
}

/** Lanes so overlapping features don't draw over each other: longest first,
 * each in the first lane where it fits. */
export function lanes(features: Feature[], length: number, circular: boolean): number[] {
  const order = features.map((_, i) => i).sort((a, b) => span(features[b], length) - span(features[a], length));
  const taken: [number, number][][] = [];
  const out = new Array<number>(features.length).fill(0);
  const pieces = (f: Feature): [number, number][] =>
    f.end >= f.start ? [[f.start, f.end]] : circular ? [[f.start, length], [1, f.end]] : [[f.end, f.start]];
  for (const i of order) {
    const mine = pieces(features[i]);
    let lane = 0;
    while (taken[lane]?.some(([a, b]) => mine.some(([c, d]) => c <= b && a <= d))) lane++;
    (taken[lane] ??= []).push(...mine);
    out[i] = lane;
  }
  return out;
}

/** A round step for ticks: about `count` of them over `length`. */
export function tickStep(length: number, count: number): number {
  const raw = length / count;
  const p = Math.pow(10, Math.floor(Math.log10(raw)));
  for (const m of [1, 2, 2.5, 5, 10]) if (m * p >= raw) return m * p;
  return 10 * p;
}

export function formatBp(n: number): string {
  if (n >= 1_000_000) return `${+(n / 1_000_000).toFixed(2)} Mb`;
  if (n >= 10_000) return `${+(n / 1000).toFixed(1)} kb`;
  return `${n.toLocaleString("en-US")}`;
}

/** GC share of the bases, 0..1; null without a sequence. */
export function gcContent(sequence: string | undefined): number | null {
  if (!sequence) return null;
  let gc = 0, n = 0;
  for (const c of sequence) {
    if (c === "G" || c === "C" || c === "S") gc++;
    if (c !== "N") n++;
  }
  return n ? gc / n : null;
}
