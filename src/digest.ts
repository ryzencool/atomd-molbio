// Restriction sites, and what a digest leaves behind.
//
// Positions a user sees are 1-based. Inside this file a cut is a 0-based
// boundary: cut n sits between base n and base n+1, so a cut of 0 is the
// very start of the sequence.

import { ENZYMES, type Enzyme } from "./enzymes";
import { IUPAC, reverseComplement } from "./seq";

export type Site = {
  enzyme: Enzyme;
  /** 1-based start of the recognition sequence on the plus strand. */
  start: number;
  /** 1 when the recognition sequence reads on the plus strand, -1 on the minus. */
  strand: 1 | -1;
  /** 0-based boundary where the top strand is nicked. */
  topCut: number;
  /** 0-based boundary where the bottom strand is nicked. */
  bottomCut: number;
};

export type Topology = "circular" | "linear";

function matcher(site: string): RegExp {
  let body = "";
  for (const c of site) {
    const bases = IUPAC[c] ?? "ACGT";
    body += bases.length === 1 ? bases : `[${bases}]`;
  }
  return new RegExp(body, "g");
}

const CACHE = new Map<string, RegExp>();

function matcherFor(site: string): RegExp {
  let re = CACHE.get(site);
  if (!re) {
    re = matcher(site);
    CACHE.set(site, re);
  }
  re.lastIndex = 0;
  return re;
}

function wrap(value: number, length: number): number {
  const n = value % length;
  return n < 0 ? n + length : n;
}

/** Every place the given enzymes recognise, origin-crossing sites included. */
export function findSites(
  sequence: string,
  enzymes: readonly Enzyme[],
  topology: Topology = "circular",
): Site[] {
  const seq = sequence.toUpperCase().replace(/[^A-Z]/g, "");
  const length = seq.length;
  if (!length) return [];
  const sites: Site[] = [];
  for (const enzyme of enzymes) {
    const reach = Math.max(enzyme.site.length, enzyme.top, enzyme.bottom, 0);
    const text = topology === "circular" && length > reach ? seq + seq.slice(0, reach) : seq;
    const strands: { pattern: string; strand: 1 | -1 }[] = enzyme.palindromic
      ? [{ pattern: enzyme.site, strand: 1 }]
      : [
        { pattern: enzyme.site, strand: 1 },
        { pattern: reverseComplement(enzyme.site), strand: -1 },
      ];
    for (const { pattern, strand } of strands) {
      const re = matcherFor(pattern);
      let m: RegExpExecArray | null;
      while ((m = re.exec(text))) {
        const at = m.index;
        re.lastIndex = at + 1;
        if (at >= length) break;
        const L = enzyme.site.length;
        let topCut: number;
        let bottomCut: number;
        if (strand === 1) {
          topCut = at + enzyme.top;
          bottomCut = at + enzyme.bottom;
        } else {
          // Mirror the offsets: what was measured from the motif's 5' end on
          // the plus strand is measured from its 3' end here.
          topCut = at + L - enzyme.bottom;
          bottomCut = at + L - enzyme.top;
        }
        if (topology === "circular") {
          topCut = wrap(topCut, length);
          bottomCut = wrap(bottomCut, length);
        } else if (topCut < 0 || topCut > length || bottomCut < 0 || bottomCut > length) {
          continue; // the enzyme would cut past the end of a linear piece
        }
        sites.push({ enzyme, start: at + 1, strand, topCut, bottomCut });
      }
    }
  }
  sites.sort((a, b) => a.start - b.start || a.enzyme.name.localeCompare(b.enzyme.name));
  return sites;
}

/** The sites of enzymes that cut exactly once. */
export function uniqueCutters(sites: readonly Site[]): Site[] {
  const count = new Map<string, number>();
  for (const s of sites) count.set(s.enzyme.name, (count.get(s.enzyme.name) ?? 0) + 1);
  return sites.filter((s) => count.get(s.enzyme.name) === 1);
}

/** How many times each enzyme cuts, enzymes with no site included. */
export function cutCounts(sites: readonly Site[], enzymes: readonly Enzyme[]): Map<string, number> {
  const counts = new Map<string, number>();
  for (const e of enzymes) counts.set(e.name, 0);
  for (const s of sites) counts.set(s.enzyme.name, (counts.get(s.enzyme.name) ?? 0) + 1);
  return counts;
}

export type End = {
  /** The single-stranded bases left hanging, empty for a blunt end. */
  overhang: string;
  /** 5, 3, or 0 for blunt. */
  side: 5 | 3 | 0;
  /** The enzyme that made this end, empty at the ends of a linear piece. */
  enzyme: string;
};

export type Fragment = {
  /** 1-based start on the plus strand of the molecule that was cut. */
  start: number;
  /** 1-based end; smaller than start when the fragment crosses the origin. */
  end: number;
  /** Double-stranded length in bp. */
  length: number;
  left: End;
  right: End;
  sequence: string;
};

const BLUNT: End = { overhang: "", side: 0, enzyme: "" };

function endsAt(seq: string, site: Site, topology: Topology): { overhang: string; side: 5 | 3 | 0 } {
  const length = seq.length;
  const from = Math.min(site.topCut, site.bottomCut);
  const to = Math.max(site.topCut, site.bottomCut);
  if (to === from) return { overhang: "", side: 0 };
  const side: 5 | 3 = site.topCut < site.bottomCut ? 5 : 3;
  const overhang = topology === "circular"
    ? Array.from({ length: to - from }, (_, i) => seq[wrap(from + i, length)]).join("")
    : seq.slice(from, to);
  return { overhang, side };
}

/** Cut the sequence at every site and return the pieces, left to right. */
export function digest(
  sequence: string,
  sites: readonly Site[],
  topology: Topology = "circular",
): Fragment[] {
  const seq = sequence.toUpperCase().replace(/[^A-Z]/g, "");
  const length = seq.length;
  if (!length) return [];

  // One cut per boundary: two enzymes nicking the same place make one break.
  const cuts = new Map<number, Site>();
  for (const site of sites) {
    const at = topology === "circular" ? wrap(site.topCut, length) : site.topCut;
    if (!cuts.has(at)) cuts.set(at, site);
  }
  const boundaries = [...cuts.keys()].sort((a, b) => a - b);

  if (!boundaries.length) {
    return [{
      start: 1,
      end: length,
      length,
      left: BLUNT,
      right: BLUNT,
      sequence: seq,
    }];
  }

  const pieces: Fragment[] = [];
  const starts = topology === "circular" ? boundaries : [0, ...boundaries];
  const ends = topology === "circular"
    ? boundaries.map((_, i) => boundaries[(i + 1) % boundaries.length])
    : [...boundaries, length];

  for (let i = 0; i < starts.length; i++) {
    const from = starts[i];
    const to = ends[i];
    const span = topology === "circular"
      ? (to - from + length - 1) % length + 1
      : to - from;
    if (span <= 0) continue;
    const body = topology === "circular" && to <= from
      ? seq.slice(from) + seq.slice(0, to)
      : seq.slice(from, to);
    const leftSite = cuts.get(from);
    const rightSite = cuts.get(to);
    const left: End = leftSite
      ? { ...endsAt(seq, leftSite, topology), enzyme: leftSite.enzyme.name }
      : BLUNT;
    const right: End = rightSite
      ? { ...endsAt(seq, rightSite, topology), enzyme: rightSite.enzyme.name }
      : BLUNT;
    pieces.push({
      start: from + 1,
      end: to === 0 ? length : to,
      length: span,
      left,
      right,
      sequence: body,
    });
  }
  pieces.sort((a, b) => b.length - a.length);
  return pieces;
}

/** A 1 kb ladder, in bp, largest first. */
export const LADDER_1KB = [
  10000, 8000, 6000, 5000, 4000, 3000, 2000, 1500, 1000, 500, 250,
];

/** Where a band of this size sits on a gel, 0 at the well and 1 at the far end. */
export function gelPosition(bp: number, top = 10000, bottom = 100): number {
  const hi = Math.log10(top);
  const lo = Math.log10(bottom);
  const v = Math.log10(Math.min(Math.max(bp, bottom), top));
  return (hi - v) / (hi - lo);
}

/** Bands for one lane: equal-size fragments share a band and count up. */
export function bands(fragments: readonly Fragment[]): { bp: number; count: number }[] {
  const by = new Map<number, number>();
  for (const f of fragments) by.set(f.length, (by.get(f.length) ?? 0) + 1);
  return [...by.entries()]
    .map(([bp, count]) => ({ bp, count }))
    .sort((a, b) => b.bp - a.bp);
}

/** Enzymes that cut the sequence a given number of times or fewer. */
export function cuttersUpTo(sequence: string, max: number, topology: Topology = "circular"): {
  enzyme: Enzyme;
  sites: Site[];
}[] {
  const sites = findSites(sequence, ENZYMES, topology);
  const by = new Map<string, Site[]>();
  for (const s of sites) {
    const list = by.get(s.enzyme.name);
    if (list) list.push(s);
    else by.set(s.enzyme.name, [s]);
  }
  return [...by.values()]
    .filter((list) => list.length <= max)
    .map((list) => ({ enzyme: list[0].enzyme, sites: list }))
    .sort((a, b) => a.sites.length - b.sites.length || a.enzyme.name.localeCompare(b.enzyme.name));
}
