// CRISPR guides: the protospacers a nuclease can cut in a molecule, with
// what makes a guide good or poor — GC, runs, a hairpin stem, and how often
// its seed turns up elsewhere in the same molecule.
//
// Ported from obsidian-molbio (MIT). The cut site follows SpCas9: the blunt
// break falls three protospacer bases from the PAM.
import { IUPAC, reverseComplement } from "./seq";
import type { Topology } from "./plasmid";

export type Profile = {
  id: string;
  name: string;
  /** How many bases the spacer is. */
  spacer: number;
  /** The PAM, in IUPAC codes. */
  pam: string;
  /** Which side of the spacer the PAM sits on. */
  side: "3prime" | "5prime";
  /** The GC share a guide should keep within. */
  gc: [number, number];
  /** The 3′ bases that matter most for where else a guide may cut. */
  seed: number;
};

export const PROFILES: Profile[] = [
  { id: "spcas9", name: "SpCas9 (NGG)", spacer: 20, pam: "NGG", side: "3prime", gc: [0.4, 0.7], seed: 12 },
  { id: "spcas9-nag", name: "SpCas9 (NAG)", spacer: 20, pam: "NAG", side: "3prime", gc: [0.4, 0.7], seed: 12 },
  { id: "sacas9", name: "SaCas9 (NNGRRT)", spacer: 21, pam: "NNGRRT", side: "3prime", gc: [0.4, 0.7], seed: 12 },
  { id: "cas12a", name: "Cas12a (TTTV)", spacer: 23, pam: "TTTV", side: "5prime", gc: [0.3, 0.65], seed: 12 },
];

export function profileOf(id: string): Profile | null {
  return PROFILES.find((p) => p.id === id) ?? null;
}

/** A profile with a PAM of one's own. */
export function customProfile(pam: string, spacer = 20): Profile | { error: string } {
  const motif = pam.trim().toUpperCase().replace(/U/g, "T");
  if (!motif) return { error: "write a PAM, like NGG" };
  if (![...motif].every((c) => IUPAC[c])) return { error: `"${pam}" holds something that isn't an IUPAC code` };
  if (spacer < 14 || spacer > 30) return { error: "a spacer is between 14 and 30 bases" };
  return { id: "custom", name: `Cas9 (${motif})`, spacer, pam: motif, side: "3prime", gc: [0.4, 0.7], seed: 12 };
}

export type Guide = {
  /** The spacer as it reads on the strand it is taken from. */
  spacer: string;
  pam: string;
  strand: 1 | -1;
  /** Where the spacer lies on the top strand, 1-based and inclusive. */
  start: number;
  end: number;
  /** The base the blunt break falls after, 1-based on the top strand. */
  cut: number;
  gc: number;
  /** The longest run of one base in the spacer. */
  run: number;
  /** The longest stem the spacer can fold back on itself. */
  stem: number;
  /** How often this guide's seed turns up in the molecule, itself
   * included; anything above 1 is somewhere else it could cut. */
  seedHits: number;
  /** 0 to 1, higher is better. */
  score: number;
  /** What is wrong with it, if anything. */
  warnings: string[];
};

/*!
 * CRISPRater, after crisprScore 1.14.0's scalar form.
 * Source: https://github.com/bioc/crisprScore (R/getCrispraterScores.R)
 * Copyright (c) 2022, Genentech, Inc. MIT licence; see this plugin's LICENSE.
 * It returns the model's raw score, without clamp or rescaling.
 */
export function crisprater(spacer: string): number | null {
  if (!/^[ACGT]{20}$/i.test(spacer)) return null;
  const s = spacer.toUpperCase();
  const gc = [...s.slice(3, 14)].filter((b) => b === "G" || b === "C").length / 10;
  const is = (index: number, bases: string) => (bases.includes(s[index - 1]) ? 1 : 0);
  return 0.6505037 + 0.14177385 * gc
    + 0.06966514 * is(20, "G") + 0.04216254 * is(3, "TA")
    + 0.03303432 * is(12, "GA") + 0.02355430 * is(6, "G")
    - 0.04746424 * is(4, "TA") - 0.04878001 * is(18, "GA")
    - 0.06981921 * is(5, "CA") - 0.07087756 * is(14, "G")
    - 0.08160700 * is(15, "A");
}

function longestRun(seq: string): number {
  let best = 0;
  let run = 0;
  let last = "";
  for (const base of seq) {
    run = base === last ? run + 1 : 1;
    last = base;
    if (run > best) best = run;
  }
  return best;
}

/** The longest stretch the spacer can pair with itself, 4 bases or more. */
function longestStem(seq: string): number {
  for (let len = Math.min(8, seq.length >> 1); len >= 4; len--) {
    for (let i = 0; i + len * 2 <= seq.length; i++) {
      const stem = seq.slice(i, i + len);
      const want = reverseComplement(stem);
      if (seq.indexOf(want, i + len) >= 0) return len;
    }
  }
  return 0;
}

function gcOf(seq: string): number {
  let gc = 0;
  for (const b of seq) if (b === "G" || b === "C") gc++;
  return seq.length ? gc / seq.length : 0;
}

/** Whether `text` fits a motif of IUPAC codes. */
function fits(text: string, motif: string): boolean {
  if (text.length !== motif.length) return false;
  for (let i = 0; i < motif.length; i++) {
    const bases = IUPAC[motif[i]];
    if (!bases || !bases.includes(text[i])) return false;
  }
  return true;
}

/** How often each seed of the molecule's two strands turns up. */
function seedCounts(seq: string, seed: number, topology: Topology): Map<string, number> {
  const counts = new Map<string, number>();
  if (seq.length < seed) return counts;
  const over = topology === "circular" ? seq + seq.slice(0, seed - 1) : seq;
  const starts = topology === "circular" ? seq.length : seq.length - seed + 1;
  for (let i = 0; i < starts; i++) {
    const s = over.slice(i, i + seed);
    counts.set(s, (counts.get(s) ?? 0) + 1);
  }
  return counts;
}

export type GuideOptions = {
  profile: Profile;
  topology: Topology;
  /** Only this stretch of the molecule, 1-based and inclusive. */
  range: [number, number] | null;
  /** Leave out guides outside the profile's GC range. */
  strictGc: boolean;
  /** At most this many, the best first. */
  limit: number;
};

export const GUIDE_DEFAULTS: Omit<GuideOptions, "profile"> = {
  topology: "circular", range: null, strictGc: false, limit: 50,
};

/** Every guide the profile can see in `sequence`, best first. */
export function findGuides(sequence: string, options: Partial<GuideOptions> & { profile: Profile }): Guide[] | { error: string } {
  const o = { ...GUIDE_DEFAULTS, ...options };
  const seq = sequence.toUpperCase().replace(/U/g, "T").replace(/\s/g, "");
  if (!/^[ACGTN]+$/.test(seq)) return { error: "finding guides takes plain bases" };
  const p = o.profile;
  const unit = p.spacer + p.pam.length;
  if (seq.length < unit) return { error: `that is shorter than one guide and its PAM (${unit} bases)` };

  const counts = seedCounts(seq, p.seed, o.topology);
  const over = o.topology === "circular" ? seq + seq.slice(0, unit - 1) : seq;
  const last = o.topology === "circular" ? seq.length : seq.length - unit + 1;
  const [from, to] = o.range ?? [1, seq.length];

  const out: Guide[] = [];
  for (let i = 0; i < last; i++) {
    const window = over.slice(i, i + unit);
    if (window.length < unit) break;
    for (const strand of [1, -1] as const) {
      // A minus-strand guide reads the window's reverse complement.
      const read = strand === 1 ? window : reverseComplement(window);
      const spacer = p.side === "3prime" ? read.slice(0, p.spacer) : read.slice(p.pam.length);
      const pam = p.side === "3prime" ? read.slice(p.spacer) : read.slice(0, p.pam.length);
      if (!fits(pam, p.pam)) continue;
      if (spacer.includes("N")) continue;

      // Where the spacer lies on the top strand.
      const offset = p.side === "3prime"
        ? (strand === 1 ? 0 : p.pam.length)
        : (strand === 1 ? p.pam.length : 0);
      const start = ((i + offset) % seq.length) + 1;
      const end = ((i + offset + p.spacer - 1) % seq.length) + 1;
      if (o.range && !inRange(start, end, from, to, seq.length)) continue;

      const gc = gcOf(spacer);
      if (o.strictGc && (gc < p.gc[0] || gc > p.gc[1])) continue;
      const run = longestRun(spacer);
      const stem = longestStem(spacer);
      const seedSeq = spacer.slice(-Math.min(p.seed, spacer.length));
      const rc = reverseComplement(seedSeq);
      const seedHits = (counts.get(seedSeq) ?? 0) + (rc === seedSeq ? 0 : counts.get(rc) ?? 0);

      // SpCas9 breaks three protospacer bases from the PAM; Cas12a leaves a
      // staggered cut well past the spacer, so the seam is only roughly here.
      const pamStart = p.side === "3prime"
        ? (strand === 1 ? i + p.spacer : i)
        : (strand === 1 ? i : i + p.spacer);
      const cut = p.side === "3prime"
        ? (strand === 1 ? wrap(pamStart - 3, seq.length) : wrap(pamStart + p.pam.length + 3, seq.length))
        : (strand === 1 ? wrap(pamStart + p.pam.length + p.spacer - 4, seq.length) : wrap(pamStart - p.spacer + 4, seq.length));

      const warnings: string[] = [];
      if (gc < p.gc[0]) warnings.push("gc-low");
      if (gc > p.gc[1]) warnings.push("gc-high");
      if (run >= 4) warnings.push("run");
      if (/^TTTT/.test(spacer) || spacer.includes("TTTT")) warnings.push("terminator");
      if (stem >= 5) warnings.push("hairpin");
      if (seedHits > 1) warnings.push("off-target");

      out.push({
        spacer, pam, strand, start, end, cut, gc, run, stem, seedHits,
        score: scoreOf(spacer, gc, run, stem, seedHits, p),
        warnings,
      });
    }
  }
  out.sort((a, b) => b.score - a.score || a.start - b.start);
  return out.slice(0, Math.max(1, o.limit));
}

function wrap(index: number, length: number): number {
  return ((index % length) + length) % length + 1;
}

/** Whether a spacer that runs start..end lies within from..to, a range that
 * may itself cross the origin. */
function inRange(start: number, end: number, from: number, to: number, _length: number): boolean {
  const within = (n: number) => (from <= to ? n >= from && n <= to : n >= from || n <= to);
  return within(start) && within(end);
}

/** 0 to 1: CRISPRater where it applies, and what the sequence itself says. */
function scoreOf(spacer: string, gc: number, run: number, stem: number, seedHits: number, p: Profile): number {
  const rated = p.spacer === 20 && p.side === "3prime" ? crisprater(spacer) : null;
  const middle = (p.gc[0] + p.gc[1]) / 2;
  let score = rated ?? 0.65 - Math.abs(gc - middle);
  if (gc < p.gc[0] || gc > p.gc[1]) score -= 0.12;
  if (run >= 4) score -= 0.08;
  if (run >= 5) score -= 0.1;
  if (spacer.includes("TTTT")) score -= 0.15;
  if (stem >= 5) score -= 0.08;
  if (seedHits > 1) score -= 0.25 * Math.min(3, seedHits - 1);
  return Math.max(0, Math.min(1, score));
}
