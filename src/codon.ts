// Codon optimization: rewriting a coding sequence in the codons an
// organism uses most, while keeping the protein the same.
//
// The usage tables are relative synonymous fractions within each amino-acid
// family, ported from obsidian-molbio (MIT): E. coli K-12 from the
// annotated CDSs of RefSeq NC_000913.3, the rest from the Kazusa codon
// usage database.
import { IUPAC, translate } from "./seq";
import { findEnzyme } from "./enzymes";

export type TableId = "ecoli" | "human" | "yeast" | "mouse" | "fly";

export const USAGE: Record<TableId, Record<string, number>> = {
  ecoli: { TTT:0.58, TTC:0.42, TTA:0.13, TTG:0.13, CTT:0.1, CTC:0.1, CTA:0.04, CTG:0.5, ATT:0.49, ATC:0.42, ATA:0.08, ATG:1, GTT:0.26, GTC:0.22, GTA:0.15, GTG:0.37, TAT:0.57, TAC:0.43, TAA:0.61, TAG:0.09, TGA:0.3, CAT:0.57, CAC:0.43, CAA:0.34, CAG:0.66, AAT:0.45, AAC:0.55, AAA:0.74, AAG:0.26, GAT:0.63, GAC:0.37, GAA:0.68, GAG:0.32, TCT:0.15, TCC:0.15, TCA:0.12, TCG:0.15, AGT:0.15, AGC:0.28, CCT:0.16, CCC:0.12, CCA:0.19, CCG:0.53, ACT:0.17, ACC:0.44, ACA:0.13, ACG:0.27, GCT:0.16, GCC:0.27, GCA:0.21, GCG:0.36, TGT:0.44, TGC:0.56, TGG:1, CGT:0.36, CGC:0.4, CGA:0.06, CGG:0.1, AGA:0.04, AGG:0.02, GGT:0.34, GGC:0.4, GGA:0.11, GGG:0.15, },
  human: { TTT:0.45, TTC:0.55, TTA:0.07, TTG:0.13, CTT:0.13, CTC:0.2, CTA:0.07, CTG:0.41, ATT:0.36, ATC:0.48, ATA:0.16, ATG:1, GTT:0.18, GTC:0.24, GTA:0.11, GTG:0.47, TAT:0.43, TAC:0.57, TAA:0.28, TAG:0.2, TGA:0.52, CAT:0.41, CAC:0.59, CAA:0.25, CAG:0.75, AAT:0.46, AAC:0.54, AAA:0.42, AAG:0.58, GAT:0.46, GAC:0.54, GAA:0.42, GAG:0.58, TCT:0.15, TCC:0.22, TCA:0.15, TCG:0.06, AGT:0.15, AGC:0.27, CCT:0.28, CCC:0.33, CCA:0.27, CCG:0.12, ACT:0.24, ACC:0.36, ACA:0.28, ACG:0.12, GCT:0.26, GCC:0.4, GCA:0.23, GCG:0.11, TGT:0.45, TGC:0.55, TGG:1, CGT:0.08, CGC:0.19, CGA:0.11, CGG:0.21, AGA:0.2, AGG:0.2, GGT:0.16, GGC:0.34, GGA:0.25, GGG:0.25, },
  yeast: { TTT:0.59, TTC:0.41, TTA:0.28, TTG:0.29, CTT:0.13, CTC:0.06, CTA:0.14, CTG:0.11, ATT:0.46, ATC:0.26, ATA:0.27, ATG:1, GTT:0.39, GTC:0.21, GTA:0.21, GTG:0.19, TAT:0.56, TAC:0.44, TAA:0.47, TAG:0.23, TGA:0.3, CAT:0.64, CAC:0.36, CAA:0.69, CAG:0.31, AAT:0.59, AAC:0.41, AAA:0.58, AAG:0.42, GAT:0.65, GAC:0.35, GAA:0.7, GAG:0.3, TCT:0.26, TCC:0.16, TCA:0.18, TCG:0.1, AGT:0.16, AGC:0.11, CCT:0.31, CCC:0.15, CCA:0.42, CCG:0.12, ACT:0.35, ACC:0.22, ACA:0.3, ACG:0.14, GCT:0.38, GCC:0.22, GCA:0.29, GCG:0.11, TGT:0.63, TGC:0.37, TGG:1, CGT:0.14, CGC:0.06, CGA:0.07, CGG:0.04, AGA:0.48, AGG:0.21, GGT:0.47, GGC:0.19, GGA:0.22, GGG:0.12, },
  mouse: { TTT:0.44, TTC:0.56, TTA:0.07, TTG:0.13, CTT:0.13, CTC:0.2, CTA:0.08, CTG:0.39, ATT:0.34, ATC:0.5, ATA:0.16, ATG:1, GTT:0.17, GTC:0.25, GTA:0.12, GTG:0.46, TAT:0.43, TAC:0.57, TAA:0.29, TAG:0.24, TGA:0.47, CAT:0.41, CAC:0.59, CAA:0.26, CAG:0.74, AAT:0.43, AAC:0.57, AAA:0.39, AAG:0.61, GAT:0.45, GAC:0.55, GAA:0.41, GAG:0.59, TCT:0.2, TCC:0.22, TCA:0.14, TCG:0.05, AGT:0.15, AGC:0.24, CCT:0.31, CCC:0.3, CCA:0.29, CCG:0.1, ACT:0.25, ACC:0.35, ACA:0.29, ACG:0.1, GCT:0.29, GCC:0.38, GCA:0.23, GCG:0.09, TGT:0.48, TGC:0.52, TGG:1, CGT:0.09, CGC:0.17, CGA:0.12, CGG:0.18, AGA:0.22, AGG:0.22, GGT:0.18, GGC:0.33, GGA:0.26, GGG:0.24, },
  fly: { TTT:0.38, TTC:0.62, TTA:0.05, TTG:0.18, CTT:0.1, CTC:0.15, CTA:0.09, CTG:0.43, ATT:0.34, ATC:0.47, ATA:0.19, ATG:1, GTT:0.19, GTC:0.24, GTA:0.11, GTG:0.47, TAT:0.37, TAC:0.63, TAA:0.4, TAG:0.35, TGA:0.25, CAT:0.4, CAC:0.6, CAA:0.3, CAG:0.7, AAT:0.44, AAC:0.56, AAA:0.3, AAG:0.7, GAT:0.53, GAC:0.47, GAA:0.33, GAG:0.67, TCT:0.08, TCC:0.24, TCA:0.09, TCG:0.2, AGT:0.14, AGC:0.25, CCT:0.13, CCC:0.33, CCA:0.25, CCG:0.29, ACT:0.17, ACC:0.38, ACA:0.2, ACG:0.26, GCT:0.19, GCC:0.45, GCA:0.17, GCG:0.19, TGT:0.29, TGC:0.71, TGG:1, CGT:0.16, CGC:0.33, CGA:0.15, CGG:0.15, AGA:0.09, AGG:0.11, GGT:0.21, GGC:0.43, GGA:0.29, GGG:0.07, },
};

export const TABLES: { id: TableId; name: string; source: string }[] = [
  { id: "ecoli", name: "E. coli K-12", source: "RefSeq NC_000913.3" },
  { id: "human", name: "Human", source: "Kazusa" },
  { id: "yeast", name: "S. cerevisiae", source: "Kazusa" },
  { id: "mouse", name: "Mouse", source: "Kazusa" },
  { id: "fly", name: "D. melanogaster", source: "Kazusa" },
];

/** The codons of each amino acid, by the standard code. */
const FAMILIES: Map<string, string[]> = (() => {
  const bases = "TCAG";
  const out = new Map<string, string[]>();
  for (const a of bases) for (const b of bases) for (const c of bases) {
    const codon = a + b + c;
    const aa = translate(codon);
    const list = out.get(aa) ?? [];
    list.push(codon);
    out.set(aa, list);
  }
  return out;
})();

export function codonsFor(aa: string): readonly string[] {
  return FAMILIES.get(aa.toUpperCase()) ?? [];
}

/** How well a sequence's codons suit an organism: the geometric mean of
 * each codon's share of its family's most-used codon (CAI). */
export function cai(seq: string, table: TableId): number {
  const usage = USAGE[table];
  let sum = 0;
  let n = 0;
  for (let i = 0; i + 3 <= seq.length; i += 3) {
    const codon = seq.slice(i, i + 3).toUpperCase();
    const aa = translate(codon);
    if (aa === "*" || aa === "X") continue;
    const family = codonsFor(aa);
    if (family.length < 2) continue;
    const best = Math.max(...family.map((c) => usage[c] ?? 0));
    const w = (usage[codon] ?? 0) / (best || 1);
    if (w <= 0) continue;
    sum += Math.log(w);
    n++;
  }
  return n ? Math.exp(sum / n) : 1;
}

/** A pattern that matches an enzyme's site on either strand. */
function sitePattern(site: string): RegExp {
  const spell = (s: string) => [...s].map((c) => {
    const bases = IUPAC[c] ?? "N";
    return bases.length === 1 ? bases : `[${bases}]`;
  }).join("");
  const both = [spell(site), spell(reverseComplementSite(site))];
  return new RegExp(both[0] === both[1] ? both[0] : `${both[0]}|${both[1]}`);
}

/** The reverse complement of a site, ambiguity codes and all. */
function reverseComplementSite(site: string): string {
  const pair: Record<string, string> = {
    A: "T", C: "G", G: "C", T: "A", R: "Y", Y: "R", S: "S", W: "W",
    K: "M", M: "K", B: "V", V: "B", D: "H", H: "D", N: "N",
  };
  return [...site].reverse().map((c) => pair[c] ?? "N").join("");
}

export type CodonOptions = {
  table: TableId;
  /** Enzymes whose sites the new sequence must not hold. */
  avoid: readonly string[];
  /** Codons the organism uses less often than this are passed over. */
  floor: number;
  /** A GC share to steer towards, or null to let the usage decide. */
  gcTarget: number | null;
  /** The longest run of one base the result may hold. */
  maxRun: number;
};

export const CODON_DEFAULTS: CodonOptions = {
  table: "ecoli", avoid: [], floor: 0.1, gcTarget: null, maxRun: 6,
};

export type Optimized = {
  sequence: string;
  /** How many codons were written differently. */
  changed: number;
  cai: { before: number; after: number };
  gc: { before: number; after: number };
  /** Sites that are still there, when no synonymous codon could clear them. */
  left: string[];
  /** Why a codon couldn't be bettered, at most a handful. */
  notes: string[];
};

/** Writes `cds` in the codons `options.table` favours, keeping the protein
 * the same. The codon is chosen left to right, each one weighed against the
 * sites and runs it would make with what came before. */
export function optimize(cds: string, options: Partial<CodonOptions> = {}): Optimized | { error: string } {
  const o = { ...CODON_DEFAULTS, ...options };
  const seq = cds.toUpperCase().replace(/U/g, "T").replace(/\s/g, "");
  if (!seq) return { error: "there is nothing to optimize" };
  if (!/^[ACGT]+$/.test(seq)) return { error: "optimizing takes unambiguous bases (A, C, G, T)" };
  if (seq.length % 3) return { error: `a coding sequence comes in threes; this one is ${seq.length} bases` };

  const usage = USAGE[o.table];
  const patterns = o.avoid.flatMap((name) => {
    const enzyme = findEnzyme(name);
    return enzyme ? [{ name: enzyme.name, site: enzyme.site, re: sitePattern(enzyme.site) }] : [];
  });
  const longest = patterns.reduce((n, p) => Math.max(n, p.site.length), 0);

  let out = "";
  let changed = 0;
  const notes: string[] = [];
  for (let i = 0; i + 3 <= seq.length; i += 3) {
    const codon = seq.slice(i, i + 3);
    const aa = translate(codon);
    const family = codonsFor(aa);
    const choices = family.length ? [...family] : [codon];
    const allowed = choices.filter((c) => (usage[c] ?? 0) >= o.floor);
    const pool = allowed.length ? allowed : choices;

    let best = pool[0];
    let bestScore = -Infinity;
    for (const candidate of pool) {
      const tail = (out + candidate).slice(-(Math.max(longest, o.maxRun + 2) + 3));
      let score = usage[candidate] ?? 0;
      // A site the candidate would make costs more than any usage gain.
      if (patterns.some((p) => p.re.test(tail))) score -= 10;
      // Each base a run goes over the limit costs again, so that where a run
      // can't be broken the shortest one still wins; a run on its way there
      // costs a little, which is what keeps it from getting there at all.
      const run = longestRun(tail);
      const room = Math.max(1, o.maxRun - 3);
      score -= 2 * Math.max(0, run - o.maxRun)
        + 0.6 * Math.min(1, (Math.max(0, Math.min(run, o.maxRun) - 3) / room) ** 2);
      if (o.gcTarget != null) {
        // The GC of the stretch just written, and of the whole so far.
        const whole = out + candidate;
        score -= Math.abs(gcOf(whole.slice(-30)) - o.gcTarget) * 1.5;
        score -= Math.abs(gcOf(whole) - o.gcTarget) * 4;
      }
      if (score > bestScore) { bestScore = score; best = candidate; }
    }
    if (bestScore < -1 && notes.length < 6) {
      notes.push(`codon ${i / 3 + 1} (${aa}) had no clean choice`);
    }
    if (best !== codon) changed++;
    out += best;
  }

  // A codon with no synonym of its own — ATG, TGG — can still make a site
  // with what came before it, which the walk above couldn't see. Go back
  // over what is left and try the codons the site spans.
  for (const p of patterns) {
    for (let guard = 0; guard < 20; guard++) {
      const at = p.re.exec(out)?.index;
      if (at == null) break;
      const fixed = clearSite(out, at, p.site.length, patterns, usage, o);
      if (!fixed) break;
      if (fixed !== out) changed += 1;
      out = fixed;
    }
  }

  const left = patterns.filter((p) => p.re.test(out)).map((p) => p.name);
  return {
    sequence: out,
    changed,
    cai: { before: cai(seq, o.table), after: cai(out, o.table) },
    gc: { before: gcOf(seq), after: gcOf(out) },
    left,
    notes,
  };
}

/** The longest run of one base. */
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

/** `seq` with one of the codons the site at `at` spans written another way,
 * so that the site is gone and no other appears. The protein stays as it
 * is; null when no synonym clears it. */
function clearSite(
  seq: string,
  at: number,
  length: number,
  patterns: readonly { re: RegExp }[],
  usage: Record<string, number>,
  o: CodonOptions,
): string | null {
  const first = Math.floor(at / 3);
  const last = Math.floor((at + length - 1) / 3);
  // The most-used synonym first, so clearing a site costs as little as it can.
  const tries: { seq: string; usage: number }[] = [];
  for (let c = first; c <= last; c++) {
    const i = c * 3;
    const codon = seq.slice(i, i + 3);
    if (codon.length < 3) continue;
    for (const candidate of codonsFor(translate(codon))) {
      if (candidate === codon) continue;
      if ((usage[candidate] ?? 0) < o.floor) continue;
      const tried = seq.slice(0, i) + candidate + seq.slice(i + 3);
      const window = tried.slice(Math.max(0, at - 8), at + length + 8);
      if (patterns.some((p) => p.re.test(window))) continue;
      if (longestRun(window) > o.maxRun) continue;
      tries.push({ seq: tried, usage: usage[candidate] ?? 0 });
    }
  }
  tries.sort((a, b) => b.usage - a.usage);
  return tries[0]?.seq ?? null;
}

function gcOf(seq: string): number {
  if (!seq) return 0;
  let gc = 0;
  for (const c of seq) if (c === "G" || c === "C") gc++;
  return gc / seq.length;
}
