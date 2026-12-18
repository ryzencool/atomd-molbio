// Primers: what a stretch of DNA melts at, whether it folds on itself,
// where it sits on a template, and which pairs make a clean PCR product.
//
// Melting temperatures use SantaLucia's 1998 nearest-neighbour parameters
// with Owczarzy's mixed-salt correction, at the concentrations a standard
// PCR uses. Folding scores are ΔG at 37 °C from the same table, so a more
// negative number means a primer that sticks to itself harder.
import { reverseComplement } from "./seq";

export type TmOptions = {
  /** Monovalent salt, mol/L. */
  na?: number;
  /** Magnesium, mol/L. */
  mg?: number;
  /** dNTPs, mol/L: they take magnesium out of play. */
  dntp?: number;
  /** Primer strand, mol/L. */
  primer?: number;
};

const R = 1.9872; // cal/(K·mol)

// ΔH (kcal/mol), ΔS (cal/K/mol) and ΔG at 37 °C (kcal/mol) for each
// neighbouring pair, SantaLucia 1998 table 2.
const NN: Record<string, [number, number, number]> = {
  AA: [-7.9, -22.2, -1.00], TT: [-7.9, -22.2, -1.00],
  AT: [-7.2, -20.4, -0.88],
  TA: [-7.2, -21.3, -0.58],
  CA: [-8.5, -22.7, -1.45], TG: [-8.5, -22.7, -1.45],
  GT: [-8.4, -22.4, -1.44], AC: [-8.4, -22.4, -1.44],
  CT: [-7.8, -21.0, -1.28], AG: [-7.8, -21.0, -1.28],
  GA: [-8.2, -22.2, -1.30], TC: [-8.2, -22.2, -1.30],
  CG: [-10.6, -27.2, -2.17],
  GC: [-9.8, -24.4, -2.24],
  GG: [-8.0, -19.9, -1.84], CC: [-8.0, -19.9, -1.84],
};

const CLEAN = /^[ACGT]+$/;

/** Only A, C, G and T, upper case; empty when something else is in there. */
export function clean(seq: string): string {
  const s = seq.toUpperCase().replace(/[\s\d]/g, "").replace(/U/g, "T");
  return CLEAN.test(s) ? s : "";
}

export function gcShare(seq: string): number {
  if (!seq.length) return 0;
  let gc = 0;
  for (const c of seq) if (c === "G" || c === "C") gc++;
  return gc / seq.length;
}

/** How many of the last five bases are G or C: a primer's 3′ anchor. */
export function gcClamp(seq: string): number {
  let count = 0;
  for (let i = Math.max(0, seq.length - 5); i < seq.length; i++) {
    if (seq[i] === "G" || seq[i] === "C") count++;
  }
  return count;
}

/** The longest run of one base. */
export function longestRun(seq: string): number {
  let best = 0, run = 0;
  for (let i = 0; i < seq.length; i++) {
    run = i && seq[i] === seq[i - 1] ? run + 1 : 1;
    if (run > best) best = run;
  }
  return best;
}

/** True when the sequence is its own reverse complement. */
function selfComplementary(seq: string): boolean {
  return seq.length % 2 === 0 && reverseComplement(seq) === seq;
}

/** Melting temperature in °C, or NaN for anything shorter than two bases
 * or holding a base that isn't A, C, G or T. */
export function tm(sequence: string, options: TmOptions = {}): number {
  const seq = clean(sequence);
  if (seq.length < 2) return NaN;
  const na = options.na ?? 0.05;
  const mg = options.mg ?? 0.0015;
  const dntp = options.dntp ?? 0.0006;
  const conc = options.primer ?? 50e-9;

  let dh = 0, ds = 0;
  for (let i = 1; i < seq.length; i++) {
    const p = NN[seq.slice(i - 1, i + 1)];
    dh += p[0];
    ds += p[1];
  }
  // Each end costs something to open; a G or C end costs less.
  for (const end of [seq[0], seq[seq.length - 1]]) {
    if (end === "G" || end === "C") { dh += 0.1; ds += -2.8; } else { dh += 2.3; ds += 4.1; }
  }
  const sym = selfComplementary(seq);
  if (sym) ds += -1.4;

  const kelvin = (dh * 1000) / (ds + R * Math.log(conc / (sym ? 1 : 4)));

  // Salt: Owczarzy 2004 below a ratio of 0.22, Owczarzy 2008 above it.
  const freeMg = Math.max(1e-11, mg - dntp);
  const ratio = na === 0 ? 6 : Math.sqrt(freeMg) / na;
  const gc = gcShare(seq);
  let correction: number;
  if (ratio < 0.22) {
    const lnNa = Math.log(na);
    correction = (4.29 * gc - 3.95) * 1e-5 * lnNa + 9.40e-6 * lnNa ** 2;
  } else {
    const lnNa = na === 0 ? 0 : Math.log(na);
    let a = 3.92e-5, d = 1.42e-5;
    if (ratio < 6 && na > 0) {
      a *= 0.843 - 0.352 * Math.sqrt(na) * lnNa;
      d *= 1.279 - 4.03e-3 * lnNa - 8.03e-3 * lnNa ** 2;
    }
    const lnMg = Math.log(freeMg);
    correction = a - 9.11e-6 * lnMg + gc * (6.26e-5 + d * lnMg);
  }
  return 1 / (1 / kelvin + correction) - 273.15;
}

/** ΔG at 37 °C of a run of paired bases, the ends counted. */
function duplexEnergy(seq: string): number {
  if (seq.length < 2) return 0;
  let dg = 0;
  for (let i = 1; i < seq.length; i++) dg += NN[seq.slice(i - 1, i + 1)][2];
  for (const end of [seq[0], seq[seq.length - 1]]) dg += end === "G" || end === "C" ? 0.98 : 1.03;
  return dg;
}

/** How hard two sequences stick to each other: the best ΔG of any offset,
 * 0 when nothing holds. Lower is worse for a primer. */
function pairEnergy(a: string, b: string): number {
  const back = [...b].reverse().join(""); // b read 3′→5′, to line up against a
  let best = 0;
  for (let shift = -(back.length - 2); shift <= a.length - 2; shift++) {
    let run = "";
    let energy = 0;
    for (let i = 0; i < a.length; i++) {
      const j = i - shift;
      const paired = j >= 0 && j < back.length && isPair(a[i], back[j]);
      if (paired) {
        run += a[i];
      } else {
        if (run.length >= 2) energy += duplexEnergy(run);
        run = "";
      }
    }
    if (run.length >= 2) energy += duplexEnergy(run);
    if (energy < best) best = energy;
  }
  return best;
}

function isPair(x: string, y: string): boolean {
  return (x === "A" && y === "T") || (x === "T" && y === "A")
    || (x === "G" && y === "C") || (x === "C" && y === "G");
}

/** ΔG of the primer folded back on itself (a hairpin), 0 when it doesn't. */
export function hairpin(sequence: string, loop = 3): number {
  const seq = clean(sequence);
  let best = 0;
  for (let i = 0; i + loop + 4 <= seq.length; i++) {
    for (let j = i + loop + 4; j <= seq.length; j++) {
      const left = seq.slice(i, Math.floor((i + j - loop) / 2));
      const right = seq.slice(j - left.length, j);
      if (right.length < 2 || j - left.length - (i + left.length) < loop) continue;
      let run = "";
      let energy = 0;
      for (let k = 0; k < left.length; k++) {
        if (isPair(left[left.length - 1 - k], right[k])) run += left[left.length - 1 - k];
        else { if (run.length >= 2) energy += duplexEnergy(run); run = ""; }
      }
      if (run.length >= 2) energy += duplexEnergy(run);
      if (energy < best) best = energy;
    }
  }
  return best;
}

/** ΔG of the primer sticking to another copy of itself. */
export function selfDimer(sequence: string): number {
  const seq = clean(sequence);
  return pairEnergy(seq, seq);
}

/** ΔG of two primers sticking to each other. */
export function pairDimer(a: string, b: string): number {
  return pairEnergy(clean(a), clean(b));
}

export type Primer = {
  name?: string;
  /** The primer itself, 5′→3′. */
  sequence: string;
  /** Where it sits on the plus strand, 1-based, the 5′ end first. */
  start: number;
  end: number;
  /** 1 when it reads along the plus strand, -1 when it reads the other way. */
  strand: 1 | -1;
  tm: number;
  gc: number;
  clamp: number;
  hairpin: number;
  selfDimer: number;
};

export type Pair = {
  forward: Primer;
  reverse: Primer;
  /** The product's size in bp, both primers counted. */
  product: number;
  /** How far apart the two melting temperatures are. */
  tmGap: number;
  dimer: number;
  /** Lower is better. */
  score: number;
};

export type DesignOptions = {
  targetTm?: number;
  minLength?: number;
  maxLength?: number;
  minGc?: number;
  maxGc?: number;
  maxRun?: number;
  /** How far outside the target a primer may start. */
  margin?: number;
  topology?: "circular" | "linear";
};

const DEFAULTS = {
  targetTm: 60, minLength: 18, maxLength: 27, minGc: 0.35, maxGc: 0.65, maxRun: 4, margin: 60,
} as const;

/** What a candidate costs to work out from its bases alone. Folding is left
 * out here: it is the dear part, and only the shortlist is worth it. */
function describe(sequence: string, start: number, end: number, strand: 1 | -1): Primer {
  return {
    sequence,
    start,
    end,
    strand,
    tm: tm(sequence),
    gc: gcShare(sequence),
    clamp: gcClamp(sequence),
    hairpin: 0,
    selfDimer: 0,
  };
}

function fold(p: Primer): Primer {
  p.hairpin = hairpin(p.sequence);
  p.selfDimer = selfDimer(p.sequence);
  return p;
}

/** How far a primer is from a good one; lower is better. */
function cost(p: Primer, targetTm: number): number {
  return Math.abs(p.tm - targetTm) * 2
    + Math.abs(p.gc - 0.5) * 10
    + (p.clamp === 0 ? 3 : p.clamp > 3 ? 1 : 0)
    + Math.max(0, -p.hairpin - 2)
    + Math.max(0, -p.selfDimer - 6);
}

const at = (seq: string, pos: number) => seq[((pos - 1) % seq.length + seq.length) % seq.length];

/** `from`..`to` of a template, 1-based, the origin crossed when it must. */
export function slice(template: string, from: number, to: number): string {
  let out = "";
  for (let i = from; ; i++) {
    out += at(template, i);
    if (((i - 1) % template.length + template.length) % template.length === ((to - 1) % template.length + template.length) % template.length) break;
    if (out.length > template.length) break;
  }
  return out;
}

/** Primer pairs that amplify `start`..`end` of the template, best first. */
export function designPairs(
  template: string,
  start: number,
  end: number,
  options: DesignOptions = {},
  want = 5,
): Pair[] {
  const seq = clean(template);
  if (!seq) return [];
  const o = { ...DEFAULTS, ...options };
  const circular = (options.topology ?? "circular") === "circular";
  const length = seq.length;

  const ok = (p: string) => {
    const gc = gcShare(p);
    return gc >= o.minGc && gc <= o.maxGc && longestRun(p) <= o.maxRun;
  };

  // The product runs from the forward primer's 5′ base to the reverse
  // primer's, so the target is kept whole by starting a forward primer at
  // or before it and a reverse one at or after it, up to `margin` away.
  // On a circle the two must not meet behind the target: that would amplify
  // the short way round and leave the target out.
  const targetSpan = circular ? ((end - start + length) % length) + 1 : end - start + 1;
  const room = circular ? Math.floor((length - targetSpan) / 2) : o.margin;
  const margin = Math.max(0, Math.min(o.margin, room));

  const forwards: Primer[] = [];
  for (let offset = 0; offset <= margin; offset++) {
    const from = start - offset; // the primer's 5′ base sits here
    if (!circular && from < 1) break;
    for (let len = o.minLength; len <= o.maxLength; len++) {
      const anchor = from + len - 1; // its 3′ end
      if (!circular && anchor > length) continue;
      const p = slice(seq, from, anchor);
      if (p.length !== len || !ok(p)) continue;
      forwards.push(describe(p, ((from - 1 + length) % length) + 1, ((anchor - 1 + length) % length) + 1, 1));
    }
  }
  const reverses: Primer[] = [];
  for (let offset = 0; offset <= margin; offset++) {
    const to = end + offset; // the reverse primer's 5′ base, on the plus strand
    if (!circular && to > length) break;
    for (let len = o.minLength; len <= o.maxLength; len++) {
      const anchor = to - len + 1; // its 3′ end
      if (!circular && anchor < 1) continue;
      const onPlus = slice(seq, anchor, to);
      if (onPlus.length !== len) continue;
      const p = reverseComplement(onPlus);
      if (!ok(p)) continue;
      reverses.push(describe(p, ((to - 1 + length) % length) + 1, ((anchor - 1 + length) % length) + 1, -1));
    }
  }
  if (!forwards.length || !reverses.length) return [];

  // Rank on what is cheap to know, fold only the shortlist, and work out
  // how two primers stick together only for the pairs still in the running.
  const shortlist = (list: Primer[]) => {
    list.sort((a, b) => cost(a, o.targetTm) - cost(b, o.targetTm));
    const top = list.slice(0, 16).map(fold);
    top.sort((a, b) => cost(a, o.targetTm) - cost(b, o.targetTm));
    return top;
  };
  const bestForward = shortlist(forwards);
  const bestReverse = shortlist(reverses);

  const pairs: Pair[] = [];
  for (const f of bestForward) {
    for (const r of bestReverse) {
      const tmGap = Math.abs(f.tm - r.tm);
      if (tmGap > 5) continue;
      const span = ((r.start - f.start + length) % length) + 1;
      pairs.push({
        forward: f,
        reverse: r,
        product: span,
        tmGap,
        dimer: 0,
        score: cost(f, o.targetTm) + cost(r, o.targetTm) + tmGap * 2,
      });
    }
  }
  pairs.sort((a, b) => a.score - b.score);

  // One pair per pair of 3′ ends is plenty; near-identical ones add nothing.
  const kept: Pair[] = [];
  for (const p of pairs) {
    if (kept.some((k) =>
      Math.abs(k.forward.end - p.forward.end) < 3 && Math.abs(k.reverse.end - p.reverse.end) < 3)) continue;
    p.dimer = pairDimer(p.forward.sequence, p.reverse.sequence);
    p.score += Math.max(0, -p.dimer - 6);
    kept.push(p);
    if (kept.length >= want * 3) break;
  }
  kept.sort((a, b) => a.score - b.score);
  return kept.slice(0, want);
}

export type Binding = {
  /** Where the primer's 3′ end sits, 1-based on the plus strand. */
  at: number;
  /** Where its 5′ end sits. */
  from: number;
  strand: 1 | -1;
  /** How many bases differ from the template, all outside the 3′ anchor. */
  mismatches: number;
};

/** Where a primer sits on a template. The last `anchor` bases must match
 * exactly — a primer that doesn't end on the template doesn't prime. */
export function bindingSites(
  primer: string,
  template: string,
  topology: "circular" | "linear" = "circular",
  opts: { anchor?: number; maxMismatches?: number } = {},
): Binding[] {
  const p = clean(primer);
  const seq = clean(template);
  if (!p || !seq || p.length > seq.length) return [];
  const anchor = opts.anchor ?? 8;
  const allow = opts.maxMismatches ?? 2;
  const circular = topology === "circular";
  const out: Binding[] = [];

  for (const strand of [1, -1] as const) {
    // On the minus strand the primer reads along the reverse complement, so
    // match its reverse complement on the plus strand instead.
    const needle = strand === 1 ? p : reverseComplement(p);
    for (let startPos = 1; startPos <= seq.length; startPos++) {
      if (!circular && startPos + needle.length - 1 > seq.length) break;
      let bad = 0;
      let fits = true;
      for (let i = needle.length - 1; i >= 0; i--) {
        const base = at(seq, startPos + i);
        if (base === needle[i]) continue;
        // The 3′ end of the primer is at the right on the plus strand, at
        // the left when the primer reads the other way.
        const fromThreePrime = strand === 1 ? needle.length - 1 - i : i;
        if (fromThreePrime < anchor) { fits = false; break; }
        bad++;
        if (bad > allow) { fits = false; break; }
      }
      if (!fits) continue;
      const first = startPos;
      const last = ((startPos + needle.length - 2) % seq.length) + 1;
      out.push(strand === 1
        ? { at: last, from: first, strand, mismatches: bad }
        : { at: first, from: last, strand, mismatches: bad });
    }
  }
  return out.sort((a, b) => a.at - b.at);
}

export type Product = {
  /** 1-based on the template; `start` is the forward primer's 5′ base. */
  start: number;
  end: number;
  length: number;
  sequence: string;
  forward: Binding;
  reverse: Binding;
};

/** What a PCR with these two primers makes on this template. */
export function pcr(
  template: string,
  forward: string,
  reverse: string,
  topology: "circular" | "linear" = "circular",
  maxLength = 20000,
): Product[] {
  const seq = clean(template);
  if (!seq) return [];
  const fwd = bindingSites(forward, seq, topology).filter((b) => b.strand === 1);
  const rev = bindingSites(reverse, seq, topology).filter((b) => b.strand === -1);
  const out: Product[] = [];
  for (const f of fwd) {
    for (const r of rev) {
      if (r.at < f.at && topology === "linear") continue;
      const span = ((r.from - f.from + seq.length) % seq.length) + 1;
      if (span > maxLength || span < clean(forward).length) continue;
      out.push({
        start: f.from,
        end: r.from,
        length: span,
        sequence: slice(seq, f.from, r.from),
        forward: f,
        reverse: r,
      });
    }
  }
  return out.sort((a, b) => a.length - b.length);
}
