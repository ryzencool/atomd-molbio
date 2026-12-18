// DNA sequence basics: IUPAC complements, translation, reading frames,
// open reading frames and GC content. Bases are upper case; positions are
// 0-based here, 1-based where a user sees them.

const COMPLEMENT: Record<string, string> = {
  A: "T", T: "A", U: "A", G: "C", C: "G",
  R: "Y", Y: "R", S: "S", W: "W", K: "M", M: "K",
  B: "V", V: "B", D: "H", H: "D", N: "N",
};

export function complement(seq: string): string {
  let out = "";
  for (const c of seq) out += COMPLEMENT[c] ?? "N";
  return out;
}

export function reverseComplement(seq: string): string {
  let out = "";
  for (let i = seq.length - 1; i >= 0; i--) out += COMPLEMENT[seq[i]] ?? "N";
  return out;
}

/** The bases each IUPAC code stands for. */
export const IUPAC: Record<string, string> = {
  A: "A", C: "C", G: "G", T: "T", U: "T",
  R: "AG", Y: "CT", S: "CG", W: "AT", K: "GT", M: "AC",
  B: "CGT", D: "AGT", H: "ACT", V: "ACG", N: "ACGT",
};

// The standard genetic code (NCBI table 1), codons in TCAG order.
const BASES = "TCAG";
const AMINO = "FFLLSSSSYY**CC*WLLLLPPPPHHQQRRRRIIIMTTTTNNKKSSRRVVVVAAAADDEEGGGG";
const START = new Set(["ATG"]);

function codonIndex(a: string, b: string, c: string): number {
  const i = BASES.indexOf(a), j = BASES.indexOf(b), k = BASES.indexOf(c);
  return i < 0 || j < 0 || k < 0 ? -1 : i * 16 + j * 4 + k;
}

/** The amino acid a codon codes for ("*" a stop); "X" when an ambiguous
 * base leaves it open. */
export function translateCodon(codon: string): string {
  const c = codon.replace(/U/g, "T");
  const i = codonIndex(c[0], c[1], c[2]);
  if (i >= 0) return AMINO[i];
  // Ambiguous: the same amino acid for every base it may stand for?
  let seen = "";
  for (const a of IUPAC[c[0]] ?? "") for (const b of IUPAC[c[1]] ?? "") for (const d of IUPAC[c[2]] ?? "") {
    const aa = AMINO[codonIndex(a, b, d)];
    if (!seen) seen = aa;
    else if (seen !== aa) return "X";
  }
  return seen || "X";
}

export function translate(seq: string, offset = 0): string {
  let out = "";
  for (let i = offset; i + 3 <= seq.length; i += 3) out += translateCodon(seq.slice(i, i + 3));
  return out;
}

export type Frame = 1 | 2 | 3 | -1 | -2 | -3;
export const FRAMES: Frame[] = [1, 2, 3, -1, -2, -3];

/** A frame's amino acids, each at the forward index of its codon's middle
 * base, so a view can draw it over the bases it comes from. */
export function frameResidues(seq: string, frame: Frame): { at: number; aa: string }[] {
  const out: { at: number; aa: string }[] = [];
  const n = seq.length;
  if (frame > 0) {
    for (let i = frame - 1; i + 3 <= n; i += 3) out.push({ at: i + 1, aa: translateCodon(seq.slice(i, i + 3)) });
  } else {
    const rc = reverseComplement(seq);
    for (let j = -frame - 1; j + 3 <= n; j += 3) out.push({ at: n - 2 - j, aa: translateCodon(rc.slice(j, j + 3)) });
  }
  return out;
}

export type Orf = { start: number; end: number; strand: 1 | -1; frame: Frame; aa: number };

/** Open reading frames from a start codon to a stop, at least `minAa`
 * amino acids long; 1-based inclusive positions on the forward strand. */
export function findOrfs(seq: string, minAa = 75): Orf[] {
  const out: Orf[] = [];
  const n = seq.length;
  const scan = (s: string, strand: 1 | -1) => {
    for (let f = 0; f < 3; f++) {
      let start = -1;
      for (let i = f; i + 3 <= n; i += 3) {
        const codon = s.slice(i, i + 3);
        if (start < 0 && START.has(codon)) start = i;
        else if (start >= 0 && translateCodon(codon) === "*") {
          const aa = (i - start) / 3;
          if (aa >= minAa) {
            const a = start, b = i + 2;
            out.push(strand === 1
              ? { start: a + 1, end: b + 1, strand, frame: (f + 1) as Frame, aa }
              : { start: n - b, end: n - a, strand, frame: -(f + 1) as Frame, aa });
          }
          start = -1;
        }
      }
    }
  };
  scan(seq, 1);
  scan(reverseComplement(seq), -1);
  return out.sort((a, b) => a.start - b.start);
}

/** GC share in a window centered on each base, 0..1 (one value per base). */
export function gcProfile(seq: string, window = 10): Float32Array {
  const n = seq.length;
  const out = new Float32Array(n);
  const w = Math.max(3, Math.min(window, n || 1));
  const half = Math.floor(w / 2);
  const isGc = (c: string) => c === "G" || c === "C" || c === "S";
  const prefix = new Int32Array(n + 1);
  for (let i = 0; i < n; i++) prefix[i + 1] = prefix[i] + (isGc(seq[i]) ? 1 : 0);
  for (let i = 0; i < n; i++) {
    const a = Math.max(0, i - half), b = Math.min(n, a + w);
    const a2 = Math.max(0, b - w);
    out[i] = (prefix[b] - prefix[a2]) / (b - a2);
  }
  return out;
}

export function gcShare(seq: string): number {
  let gc = 0, n = 0;
  for (const c of seq) {
    if (c === "G" || c === "C" || c === "S") gc++;
    if (c !== "N") n++;
  }
  return n ? gc / n : 0;
}

/** Melting temperature of a short oligo in °C: the Wallace rule under 14
 * bases, the salt-adjusted GC formula above (50 mM Na+). */
export function meltingTemp(seq: string): number {
  const n = seq.length;
  if (!n) return 0;
  let gc = 0, at = 0;
  for (const c of seq) {
    if (c === "G" || c === "C") gc++;
    else if (c === "A" || c === "T") at++;
  }
  if (n < 14) return 2 * at + 4 * gc;
  return 81.5 + 16.6 * Math.log10(0.05) + 41 * (gc / n) - 600 / n;
}
