// Putting pieces of DNA together: sticky-end ligation, Golden Gate, Gibson
// and Gateway.
//
// A piece is a stretch of double-stranded DNA with an end on each side. An
// end's `overhang` is written as the top strand reads it, so two ends fit
// when they carry the same bases on the same side — that is what the
// enzyme left hanging, and what the ligase closes.
import { digest, findSites, type End, type Fragment, type Topology } from "./digest";
import { ENZYMES, findEnzyme, type Enzyme } from "./enzymes";
import { IUPAC, reverseComplement } from "./seq";

export type Piece = {
  name: string;
  /** The top strand, 5′→3′, overhangs included. */
  sequence: string;
  left: End;
  right: End;
  /** Where the piece came from, for a report. */
  from?: string;
};

const BLUNT: End = { overhang: "", side: 0, enzyme: "" };

/** The same piece read from the other strand. */
export function flip(p: Piece): Piece {
  const turn = (e: End): End => ({ ...e, overhang: reverseComplement(e.overhang) });
  return { ...p, sequence: reverseComplement(p.sequence), left: turn(p.right), right: turn(p.left) };
}

/** True when the right end of one piece closes onto the left end of the next. */
export function joins(right: End, left: End): boolean {
  if (right.side === 0 && left.side === 0) return true; // blunt to blunt, in any direction
  return right.side === left.side && !!right.overhang && right.overhang === left.overhang;
}

export type Assembly = {
  /** The pieces in the order they were joined, flipped ones included. */
  order: Piece[];
  sequence: string;
  circular: boolean;
  /** The overhang at each join, in order. */
  joints: string[];
};

/** What the sequence of a run of joined pieces comes to.
 *
 * A piece's top strand runs from where the enzyme nicked the top strand to
 * where it nicked it next, so an overhang's bases sit in exactly one of the
 * two pieces that share it — the one on the right for a 5′ overhang, the one
 * on the left for a 3′ one. Joined pieces therefore read end to end. */
function stitch(order: readonly Piece[]): string {
  return order.map((p) => p.sequence).join("");
}

/** Every way the pieces close into one circle, each piece used once and
 * turned round where that is what fits. The first piece is kept as given,
 * so a vector stays the vector. */
export function assemble(pieces: readonly Piece[], circular = true, limit = 8): Assembly[] {
  if (!pieces.length || pieces.length > limit) return [];
  const out: Assembly[] = [];
  const rest = pieces.slice(1);
  const used = new Array(rest.length).fill(false);
  const order: Piece[] = [pieces[0]];
  const joints: string[] = [];

  const walk = () => {
    if (order.length === pieces.length) {
      const last = order[order.length - 1];
      if (circular && !joins(last.right, order[0].left)) return;
      out.push({
        order: [...order],
        sequence: stitch(order),
        circular,
        joints: circular ? [...joints, order[0].left.overhang] : [...joints],
      });
      return;
    }
    const tail = order[order.length - 1];
    for (let i = 0; i < rest.length; i++) {
      if (used[i]) continue;
      for (const candidate of [rest[i], flip(rest[i])]) {
        if (!joins(tail.right, candidate.left)) continue;
        used[i] = true;
        order.push(candidate);
        joints.push(candidate.left.overhang);
        walk();
        joints.pop();
        order.pop();
        used[i] = false;
      }
    }
  };
  walk();
  return out;
}

/** Every piece a digest leaves, ready to be joined. */
export function piecesOf(name: string, fragments: readonly Fragment[]): Piece[] {
  return fragments.map((f, i) => ({
    name: fragments.length === 1 ? name : `${name} ${f.length.toLocaleString("en-US")} bp`,
    sequence: f.sequence,
    left: f.left,
    right: f.right,
    from: `${name} ${f.start}\u2013${f.end}`,
  }));
}

/** Cut a molecule with the named enzymes and hand back its pieces. */
export function cut(
  name: string,
  sequence: string,
  enzymes: readonly Enzyme[],
  topology: Topology = "circular",
): Piece[] {
  const sites = findSites(sequence, enzymes, topology);
  if (!sites.length) {
    return [{ name, sequence, left: BLUNT, right: BLUNT, from: name }];
  }
  return piecesOf(name, digest(sequence, sites, topology));
}

/** True when the sequence reads an enzyme's recognition site, on either
 * strand. Where the enzyme would cut doesn't come into it. */
export function carries(sequence: string, enzyme: Enzyme): boolean {
  const body = (site: string) => site.split("").map((c) => {
    const bases = IUPAC[c] ?? "ACGT";
    return bases.length === 1 ? bases : `[${bases}]`;
  }).join("");
  const seq = sequence.toUpperCase();
  if (new RegExp(body(enzyme.site)).test(seq)) return true;
  return !enzyme.palindromic && new RegExp(body(reverseComplement(enzyme.site))).test(seq);
}

// ── Golden Gate ────────────────────────────────────────────────────────────

export type GoldenGate = {
  /** The piece each part gave up, in the order they were handed in. */
  parts: Piece[];
  /** The assemblies that close; usually one. */
  products: Assembly[];
  /** What went wrong, when nothing closes. */
  trouble?: string;
};

/** Cut every part with a Type IIS enzyme, keep what it releases, and close
 * the pieces into a circle. The released piece is the one left over once
 * the pieces still carrying a recognition site are dropped — those are the
 * backbones the enzyme cuts out of. */
export function goldenGate(
  parts: readonly { name: string; sequence: string; topology?: Topology }[],
  enzymeName = "BsaI",
): GoldenGate {
  const enzyme = findEnzyme(enzymeName);
  if (!enzyme) return { parts: [], products: [], trouble: `no enzyme called ${enzymeName}` };
  if (!enzyme.typeIIs) return { parts: [], products: [], trouble: `${enzyme.name} does not cut outside its site` };

  const kept: Piece[] = [];
  for (const part of parts) {
    const topology = part.topology ?? "circular";
    const sites = findSites(part.sequence, [enzyme], topology);
    if (sites.length < 2) {
      return { parts: kept, products: [], trouble: `${part.name} has ${sites.length} ${enzyme.name} site${sites.length === 1 ? "" : "s"}, it needs two` };
    }
    const pieces = cut(part.name, part.sequence, [enzyme], topology);
    // What the enzyme releases is cut at both ends and keeps no site of its
    // own — the flanks it came out of still carry theirs.
    const free = pieces.filter((p) =>
      p.left.enzyme === enzyme.name && p.right.enzyme === enzyme.name && !carries(p.sequence, enzyme));
    if (!free.length) {
      return { parts: kept, products: [], trouble: `${part.name} releases nothing ${enzyme.name} would let go of` };
    }
    // When more than one piece is free, the longest is the part.
    free.sort((a, b) => b.sequence.length - a.sequence.length);
    kept.push({ ...free[0], name: part.name, from: part.name });
  }
  const products = assemble(kept, true);
  return {
    parts: kept,
    products,
    trouble: products.length ? undefined : "the overhangs do not close into a circle",
  };
}

// ── Gibson ─────────────────────────────────────────────────────────────────

export type GibsonPrimer = {
  name: string;
  /** The homology tail, then the part it sits on. */
  sequence: string;
  tail: number;
};

export type Gibson = {
  /** The assembled molecule, the parts joined in the order they were given. */
  sequence: string;
  circular: boolean;
  primers: GibsonPrimer[];
  joints: { after: string; before: string; overlap: string }[];
};

/** Join parts end to end with overlapping ends, and work out the primers
 * that put the overlaps there. The parts are joined in the order given. */
export function gibson(
  parts: readonly { name: string; sequence: string }[],
  overlap = 20,
  anneal = 20,
  circular = true,
): Gibson | { trouble: string } {
  if (parts.length < 2) return { trouble: "Gibson needs two parts or more" };
  if (parts.some((p) => p.sequence.length < overlap + anneal)) {
    return { trouble: `every part must be longer than ${overlap + anneal} bp` };
  }
  const sequence = parts.map((p) => p.sequence).join("");
  const primers: GibsonPrimer[] = [];
  const joints: Gibson["joints"] = [];
  for (let i = 0; i < parts.length; i++) {
    const part = parts[i];
    const before = parts[(i - 1 + parts.length) % parts.length];
    const after = parts[(i + 1) % parts.length];
    const firstPart = i === 0;
    const lastPart = i === parts.length - 1;

    // Forward primer: the tail is the end of the part before it.
    if (!firstPart || circular) {
      const tail = before.sequence.slice(-overlap);
      primers.push({ name: `${part.name} F`, sequence: tail + part.sequence.slice(0, anneal), tail: tail.length });
      joints.push({ after: before.name, before: part.name, overlap: tail });
    } else {
      primers.push({ name: `${part.name} F`, sequence: part.sequence.slice(0, anneal), tail: 0 });
    }
    // Reverse primer: the tail is the start of the part after it, read back.
    if (!lastPart || circular) {
      const tail = reverseComplement(after.sequence.slice(0, overlap));
      primers.push({
        name: `${part.name} R`,
        sequence: tail + reverseComplement(part.sequence.slice(-anneal)),
        tail: tail.length,
      });
    } else {
      primers.push({ name: `${part.name} R`, sequence: reverseComplement(part.sequence.slice(-anneal)), tail: 0 });
    }
  }
  return { sequence, circular, primers, joints };
}

// ── Gateway ────────────────────────────────────────────────────────────────

/** The bases recombination happens in. Every att site of a number — B, P, L
 * or R — carries the same core, which is why a clone of one kind can be
 * found and swapped for another. */
export const ATT_CORES = {
  1: "TTTGTACAAAAAAGCAGGCT",
  2: "TTTGTACAAGAAAGCTGGGT",
} as const;

export type AttSite = { number: 1 | 2; start: number; end: number; strand: 1 | -1 };

/** The att sites in a molecule, by their cores. */
export function attSites(sequence: string, topology: Topology = "circular"): AttSite[] {
  const seq = sequence.toUpperCase().replace(/[^A-Z]/g, "");
  const out: AttSite[] = [];
  for (const [n, core] of Object.entries(ATT_CORES)) {
    const number = Number(n) as 1 | 2;
    for (const [needle, strand] of [[core, 1], [reverseComplement(core), -1]] as [string, 1 | -1][]) {
      const text = topology === "circular" ? seq + seq.slice(0, needle.length - 1) : seq;
      let at = text.indexOf(needle);
      while (at >= 0 && at < seq.length) {
        out.push({ number, start: at + 1, end: ((at + needle.length - 1) % seq.length) + 1, strand });
        at = text.indexOf(needle, at + 1);
      }
    }
  }
  return out.sort((a, b) => a.start - b.start);
}

export type Recombination = {
  /** The molecule the reaction makes. */
  sequence: string;
  /** The cassette that moved across. */
  cassette: string;
  /** What came out of the destination in its place. */
  replaced: string;
};

/** The stretch from the att1 core to the att2 core, read in the direction
 * the cassette runs. Null when the two sites aren't both there. */
function cassetteOf(sequence: string, topology: Topology): { text: string; before: string; after: string } | null {
  const seq = sequence.toUpperCase().replace(/[^A-Z]/g, "");
  const sites = attSites(seq, topology);
  const one = sites.find((s) => s.number === 1);
  const two = sites.find((s) => s.number === 2);
  if (!one || !two) return null;
  // Read in the direction att1 points; on the minus strand, read the other strand.
  const text = one.strand === 1 ? seq : reverseComplement(seq);
  const from = one.strand === 1 ? one.start : seq.length - one.end + 1;
  const toSite = one.strand === 1 ? two.end : seq.length - two.start + 1;
  if (toSite < from) {
    // The cassette crosses the origin: read it the long way round.
    const wrapped = text.slice(from - 1) + text.slice(0, toSite);
    return { text: wrapped, before: "", after: text.slice(toSite, from - 1) };
  }
  return { text: text.slice(from - 1, toSite), before: text.slice(0, from - 1), after: text.slice(toSite) };
}

/** An LR or BP reaction: the cassette between the donor's att sites takes
 * the place of the one between the destination's. */
export function recombine(
  donor: { sequence: string; topology?: Topology },
  destination: { sequence: string; topology?: Topology },
): Recombination | { trouble: string } {
  const from = cassetteOf(donor.sequence, donor.topology ?? "circular");
  if (!from) return { trouble: "the donor has no att1 and att2 pair" };
  const into = cassetteOf(destination.sequence, destination.topology ?? "circular");
  if (!into) return { trouble: "the destination has no att1 and att2 pair" };
  return {
    sequence: into.before + from.text + into.after,
    cassette: from.text,
    replaced: into.text,
  };
}

/** The enzymes a Golden Gate assembly is usually run with. */
export const TYPE_IIS = ENZYMES.filter((e) => e.typeIIs && e.overhang > 0).map((e) => e.name);
