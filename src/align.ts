// Lining sequences up: two at a time, or a handful at once.
//
// A full dynamic-programming table over two plasmids would be millions of
// cells, which is more than a note's block should ever work through. So the
// sequences are first matched on shared words to find the diagonal they sit
// on, and only a band around that diagonal is filled in. Sequences with
// nothing in common fall back to the whole table, which is why they are
// capped at a length a block can still do in a moment.
import { reverseComplement } from "./seq";

export type Scores = { match: number; mismatch: number; open: number; extend: number };

export const DEFAULT_SCORES: Scores = { match: 2, mismatch: -3, open: -5, extend: -2 };

/** How far from the seed diagonal the band reaches. */
const BAND = 48;
/** The word length used to find the diagonal. */
const WORD = 11;
/** Without a seed, the whole table is filled: only up to this many cells. */
const FULL_CELLS = 400_000;

export type Alignment = {
  /** The two rows, gaps written as `-`. */
  a: string;
  b: string;
  score: number;
  /** Matching columns over aligned columns. */
  identity: number;
  /** Where the alignment sits in each sequence, 1-based and inclusive. */
  aStart: number;
  aEnd: number;
  bStart: number;
  bEnd: number;
};

function clean(seq: string): string {
  return seq.toUpperCase().replace(/[^A-Z]/g, "");
}

/** The offset `b` sits at against `a`, judged by the words they share.
 * Null when they share none. */
export function seedDiagonal(a: string, b: string, word = WORD): number | null {
  if (a.length < word || b.length < word) return null;
  const where = new Map<string, number[]>();
  const step = a.length > 20000 ? 2 : 1;
  for (let i = 0; i + word <= a.length; i += step) {
    const key = a.slice(i, i + word);
    const list = where.get(key);
    if (list) { if (list.length < 8) list.push(i); } else where.set(key, [i]);
  }
  const votes = new Map<number, number>();
  for (let j = 0; j + word <= b.length; j++) {
    const list = where.get(b.slice(j, j + word));
    if (!list) continue;
    for (const i of list) {
      const d = i - j;
      votes.set(d, (votes.get(d) ?? 0) + 1);
    }
  }
  let best: number | null = null;
  let most = 0;
  for (const [d, n] of votes) {
    // Nearby diagonals belong to the same alignment; a run of indels moves it.
    if (n > most) { most = n; best = d; }
  }
  return most >= 2 ? best : null;
}

type Cell = { score: number; from: 0 | 1 | 2 }; // 0 diagonal, 1 up (gap in a), 2 left (gap in b)

/** Needleman–Wunsch inside a band, with gaps that cost less the longer they
 * run. `diagonal` is where the band is centred; everything outside it is
 * left out, so this is only right for sequences that line up near it. */
function bandedGlobal(a: string, b: string, diagonal: number, band: number, s: Scores, freeA = false): Alignment | null {
  const n = a.length, m = b.length;
  // The far corner has to lie in the band, or the band is in the wrong place
  // and whatever came out of it would be a line-up of nothing. With `freeA`
  // the line-up may end anywhere along `a`, so it is enough that some row
  // reaches the last base of `b`.
  if (freeA) {
    if (m - diagonal - band > n || m - diagonal + band < 0) return null;
  } else if (Math.abs(m - n - diagonal) > band) return null;
  const width = 2 * band + 1;
  const NEG = -1e9;
  // Rows hold the three states of the affine-gap model, by band offset.
  const main = new Float64Array(width).fill(NEG);
  const gapA = new Float64Array(width).fill(NEG); // a gap in `a` (we came down)
  const gapB = new Float64Array(width).fill(NEG);
  const back = new Uint8Array((n + 1) * width);
  const offset = (j: number, i: number) => j - (i + diagonal) + band;

  let bestEnd: { i: number; score: number } | null = null;

  const prevMain = new Float64Array(width);
  const prevGapA = new Float64Array(width);
  const prevGapB = new Float64Array(width);

  for (let i = 0; i <= n; i++) {
    prevMain.set(main); prevGapA.set(gapA); prevGapB.set(gapB);
    main.fill(NEG); gapA.fill(NEG); gapB.fill(NEG);
    for (let k = 0; k < width; k++) {
      const j = i + diagonal - band + k;
      if (j < 0 || j > m) continue;
      if (i === 0 && j === 0) { main[k] = 0; back[k] = 0; continue; }
      // With free ends on `a`, starting anywhere along it costs nothing.
      if (freeA && j === 0) { main[k] = 0; back[i * width + k] = 0; continue; }
      let bestScore = NEG;
      let from: 0 | 1 | 2 = 0;
      // Diagonal: both sequences give a base.
      if (i > 0 && j > 0) {
        const kPrev = offset(j - 1, i - 1);
        if (kPrev >= 0 && kPrev < width) {
          const prior = Math.max(prevMain[kPrev], prevGapA[kPrev], prevGapB[kPrev]);
          if (prior > NEG / 2) {
            const step = a[i - 1] === b[j - 1] ? s.match : s.mismatch;
            bestScore = prior + step;
            from = 0;
          }
        }
      }
      // Down: a base of `a` against a gap.
      if (i > 0) {
        const kPrev = offset(j, i - 1);
        if (kPrev >= 0 && kPrev < width) {
          const open = Math.max(prevMain[kPrev], prevGapB[kPrev]) + s.open + s.extend;
          const run = prevGapA[kPrev] + s.extend;
          gapA[k] = Math.max(open, run);
          if (gapA[k] > bestScore) { bestScore = gapA[k]; from = 1; }
        }
      }
      // Right: a base of `b` against a gap.
      if (j > 0) {
        const kPrev = k - 1;
        if (kPrev >= 0) {
          const open = Math.max(main[kPrev], gapA[kPrev]) + s.open + s.extend;
          const run = gapB[kPrev] + s.extend;
          gapB[k] = Math.max(open, run);
          if (gapB[k] > bestScore) { bestScore = gapB[k]; from = 2; }
        }
      }
      if (bestScore <= NEG / 2) continue;
      main[k] = bestScore;
      back[i * width + k] = from;
    }
    // Where the whole of `b` has been used up, for a line-up free at a's ends.
    if (freeA) {
      const kEnd = offset(m, i);
      if (kEnd >= 0 && kEnd < width) {
        const here = Math.max(main[kEnd], gapA[kEnd], gapB[kEnd]);
        if (here > NEG / 2 && (bestEnd == null || here > bestEnd.score)) bestEnd = { i, score: here };
      }
    }
  }

  // Walk back from the far corner, or from the best end along `a`.
  let i = freeA ? (bestEnd?.i ?? n) : n;
  let j = m;
  const stopAtB = freeA;
  const aEndAt = i;
  let rowA = "", rowB = "";
  while (stopAtB ? j > 0 : (i > 0 || j > 0)) {
    const k = offset(j, i);
    const from = k >= 0 && k < width ? back[i * width + k] : (i > 0 ? 1 : 2);
    if (from === 0 && i > 0 && j > 0) { rowA = a[i - 1] + rowA; rowB = b[j - 1] + rowB; i--; j--; }
    else if (from === 1 && i > 0) { rowA = a[i - 1] + rowA; rowB = "-" + rowB; i--; }
    else if (j > 0) { rowA = "-" + rowA; rowB = b[j - 1] + rowB; j--; }
    else if (i > 0) { rowA = a[i - 1] + rowA; rowB = "-" + rowB; i--; }
    else break;
  }
  if (freeA) {
    return finish(rowA, rowB, bestEnd?.score ?? 0, i + 1, aEndAt, 1, m);
  }
  const endK = offset(m, n);
  const score = endK >= 0 && endK < width ? Math.max(main[endK], gapA[endK], gapB[endK]) : 0;
  return finish(rowA, rowB, score, 1, n, 1, m);
}

/** The whole table, for sequences short enough to afford it. */
function fullGlobal(a: string, b: string, s: Scores): Alignment {
  const n = a.length, m = b.length;
  const width = m + 1;
  const score = new Float64Array(width);
  const back = new Uint8Array((n + 1) * width);
  for (let j = 1; j <= m; j++) {
    score[j] = s.open + s.extend * j;
    back[j] = 2;
  }
  for (let i = 1; i <= n; i++) {
    let diag = score[0];
    score[0] = s.open + s.extend * i;
    back[i * width] = 1;
    for (let j = 1; j <= m; j++) {
      const up = score[j] + (back[(i - 1) * width + j] === 1 ? s.extend : s.open + s.extend);
      const left = score[j - 1] + (back[i * width + j - 1] === 2 ? s.extend : s.open + s.extend);
      const hit = diag + (a[i - 1] === b[j - 1] ? s.match : s.mismatch);
      diag = score[j];
      let best = hit, from: 0 | 1 | 2 = 0;
      if (up > best) { best = up; from = 1; }
      if (left > best) { best = left; from = 2; }
      score[j] = best;
      back[i * width + j] = from;
    }
  }
  let i = n, j = m, rowA = "", rowB = "";
  while (i > 0 || j > 0) {
    const from = i === 0 ? 2 : j === 0 ? 1 : back[i * width + j];
    if (from === 0) { rowA = a[i - 1] + rowA; rowB = b[j - 1] + rowB; i--; j--; }
    else if (from === 1) { rowA = a[i - 1] + rowA; rowB = "-" + rowB; i--; }
    else { rowA = "-" + rowA; rowB = b[j - 1] + rowB; j--; }
  }
  return finish(rowA, rowB, score[m], 1, n, 1, m);
}

function finish(a: string, b: string, score: number, aStart: number, aEnd: number, bStart: number, bEnd: number): Alignment {
  let same = 0, columns = 0;
  for (let i = 0; i < a.length; i++) {
    if (a[i] === "-" || b[i] === "-") continue;
    columns++;
    if (a[i] === b[i]) same++;
  }
  return { a, b, score, identity: columns ? same / columns : 0, aStart, aEnd, bStart, bEnd };
}

/** Line two sequences up end to end. */
export function alignGlobal(first: string, second: string, scores: Scores = DEFAULT_SCORES): Alignment | { trouble: string } {
  const a = clean(first), b = clean(second);
  if (!a || !b) return { trouble: "one of the sequences is empty" };
  const diagonal = seedDiagonal(a, b);
  if (diagonal != null) {
    const spread = Math.abs(a.length - b.length);
    const banded = bandedGlobal(a, b, diagonal, Math.min(512, BAND + spread), scores);
    if (banded) return banded;
  }
  if ((a.length + 1) * (b.length + 1) > FULL_CELLS) {
    return { trouble: `these two are too unlike to line up whole (${a.length} and ${b.length} bases)` };
  }
  return fullGlobal(a, b, scores);
}

export type Hit = {
  strand: 1 | -1;
  alignment: Alignment;
};

/** Where a read sits on a template, the strand it reads on included. Only
 * the stretch of the template the read covers is lined up. */
export function mapRead(read: string, template: string, scores: Scores = DEFAULT_SCORES): Hit | { trouble: string } {
  const r = clean(read);
  const t = clean(template);
  if (!r || !t) return { trouble: "one of the sequences is empty" };
  let best: Hit | null = null;
  for (const strand of [1, -1] as const) {
    const query = strand === 1 ? r : reverseComplement(r);
    const diagonal = seedDiagonal(t, query);
    if (diagonal == null) continue;
    // Cut the template down to what the read covers, with room for indels.
    const from = Math.max(0, diagonal - BAND);
    const to = Math.min(t.length, diagonal + query.length + BAND);
    const piece = t.slice(from, to);
    const aligned = bandedGlobal(piece, query, 0, Math.min(512, BAND * 2 + Math.abs(piece.length - query.length)), scores, true);
    if (!aligned) continue;
    // `bandedGlobal` with free ends gives where along the window the read
    // sits; the window itself starts at `from`.
    const hit: Hit = {
      strand,
      alignment: { ...aligned, aStart: from + aligned.aStart, aEnd: from + aligned.aEnd, bStart: 1, bEnd: query.length },
    };
    if (!best || hit.alignment.score > best.alignment.score) best = hit;
  }
  return best ?? { trouble: "the read and the template share nothing" };
}

export type Msa = {
  names: string[];
  /** One row per sequence, all the same length. */
  rows: string[];
  /** The base most rows agree on, `N` where they don't. */
  consensus: string;
  /** How much of each column agrees, 0 to 1. */
  agreement: number[];
};

/** Line several sequences up against the one most like the others, then
 * merge the pairs into one block of rows. */
export function msa(
  input: readonly { name: string; sequence: string }[],
  scores: Scores = DEFAULT_SCORES,
): Msa | { trouble: string } {
  const items = input.map((s) => ({ name: s.name, sequence: clean(s.sequence) })).filter((s) => s.sequence);
  if (items.length < 2) return { trouble: "line up two sequences or more" };
  if (items.length > 12) return { trouble: "twelve sequences at a time at most" };

  // The centre is the one with the best total score against the rest.
  let centre = 0;
  if (items.length > 2) {
    let bestTotal = -Infinity;
    for (let i = 0; i < items.length; i++) {
      let total = 0;
      for (let j = 0; j < items.length; j++) {
        if (i === j) continue;
        const pair = alignGlobal(items[i].sequence, items[j].sequence, scores);
        if ("trouble" in pair) return pair;
        total += pair.score;
      }
      if (total > bestTotal) { bestTotal = total; centre = i; }
    }
  }

  // Each other sequence is lined up against the centre; the centre's row
  // grows as gaps are added, and the rows already made grow with it.
  let centreRow = items[centre].sequence;
  const rows = new Map<number, string>();
  for (let i = 0; i < items.length; i++) {
    if (i === centre) continue;
    const pair = alignGlobal(items[centre].sequence, items[i].sequence, scores);
    if ("trouble" in pair) return pair;
    const merged = merge(centreRow, pair.a, pair.b, rows);
    centreRow = merged.centre;
    rows.set(i, merged.row);
  }
  const out: string[] = [];
  for (let i = 0; i < items.length; i++) out.push(i === centre ? centreRow : pad(rows.get(i) ?? "", centreRow.length));

  const consensus: string[] = [];
  const agreement: number[] = [];
  for (let col = 0; col < centreRow.length; col++) {
    const counts = new Map<string, number>();
    let total = 0;
    for (const row of out) {
      const c = row[col];
      if (!c || c === "-") continue;
      counts.set(c, (counts.get(c) ?? 0) + 1);
      total++;
    }
    let bestBase = "N", most = 0;
    for (const [base, n] of counts) if (n > most) { most = n; bestBase = base; }
    consensus.push(total && most === total ? bestBase : total ? bestBase.toLowerCase() : "-");
    agreement.push(total ? most / out.length : 0);
  }
  return { names: items.map((s) => s.name), rows: out, consensus: consensus.join(""), agreement };
}

/** Grow the centre's row so a new pairwise alignment fits into it, moving
 * the rows already made along with it. */
function merge(centreRow: string, centreAligned: string, other: string, rows: Map<number, string>): { centre: string; row: string } {
  let out = "";
  let row = "";
  let i = 0; // through centreRow
  let j = 0; // through centreAligned
  const shift = new Map<number, string>();
  for (const [k] of rows) shift.set(k, "");

  while (i < centreRow.length || j < centreAligned.length) {
    const inCentre = centreRow[i];
    const inPair = centreAligned[j];
    if (inCentre === "-") {
      // A gap the earlier rounds put in: every new row takes a gap too.
      out += "-";
      row += "-";
      for (const [k, text] of shift) shift.set(k, text + rows.get(k)![i]);
      i++;
      continue;
    }
    if (inPair === "-") {
      // A gap this round puts in: the rows already made take one as well.
      out += "-";
      row += other[j];
      for (const [k, text] of shift) shift.set(k, text + "-");
      j++;
      continue;
    }
    if (inCentre === undefined) break;
    out += inCentre;
    row += other[j] ?? "-";
    for (const [k, text] of shift) shift.set(k, text + rows.get(k)![i]);
    i++;
    j++;
  }
  for (const [k, text] of shift) rows.set(k, text);
  return { centre: out, row };
}

function pad(row: string, width: number): string {
  return row.length >= width ? row.slice(0, width) : row + "-".repeat(width - row.length);
}
