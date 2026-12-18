// Protein structures from a PDB file: the backbone trace, the chains it
// runs through, and which stretches are helix or sheet.
//
// Only what a drawing needs is read — the alpha carbon of each residue —
// so a large structure stays small in memory.

export type Residue = {
  /** The chain it belongs to, as the file writes it. */
  chain: string;
  /** Its number in the chain, as the file writes it. */
  number: number;
  /** Three letters, as the file writes them. */
  kind: string;
  x: number;
  y: number;
  z: number;
  /** What it is part of, once the HELIX and SHEET records are read. */
  fold: "helix" | "sheet" | "coil";
};

export type Structure = {
  /** The file's own title, if it carries one. */
  title: string;
  /** The PDB id, if it carries one. */
  id: string;
  residues: Residue[];
  chains: string[];
  /** The middle of the structure and how far it reaches, for a first view. */
  center: [number, number, number];
  radius: number;
};

const LIMIT = 200_000; // residues; a ribosome is far less

type Range = { chain: string; from: number; to: number; fold: "helix" | "sheet" };

/** Reads a PDB file. mmCIF is not read; its own loop format is another job. */
export function parsePdb(text: string): Structure | { error: string } {
  if (/^data_/m.test(text) && !/^ATOM /m.test(text)) {
    return { error: "this is mmCIF; MolBio reads PDB files" };
  }
  const residues: Residue[] = [];
  const ranges: Range[] = [];
  const chains: string[] = [];
  let title = "";
  let id = "";
  let models = 0;

  for (const line of text.split(/\r?\n/)) {
    const tag = line.slice(0, 6);
    if (tag === "HEADER") {
      id = line.slice(62, 66).trim();
    } else if (tag === "TITLE ") {
      title = `${title} ${line.slice(10).trim()}`.trim();
    } else if (tag === "MODEL ") {
      models++;
      if (models > 1) break; // the first model is the one drawn
    } else if (tag === "ENDMDL") {
      break;
    } else if (tag === "HELIX " || tag === "SHEET ") {
      const fold = tag === "HELIX " ? "helix" : "sheet";
      const chain = (fold === "helix" ? line[19] : line[21]) ?? " ";
      const from = Number((fold === "helix" ? line.slice(21, 25) : line.slice(22, 26)).trim());
      const to = Number((fold === "helix" ? line.slice(33, 37) : line.slice(33, 37)).trim());
      if (Number.isFinite(from) && Number.isFinite(to)) ranges.push({ chain: chain.trim(), from, to, fold });
    } else if (tag === "ATOM  ") {
      const atom = line.slice(12, 16).trim();
      if (atom !== "CA") continue;
      // An alternate position: only the first is drawn.
      const alt = line[16];
      if (alt !== " " && alt !== "A") continue;
      const x = Number(line.slice(30, 38));
      const y = Number(line.slice(38, 46));
      const z = Number(line.slice(46, 54));
      if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) continue;
      const chain = (line[21] ?? " ").trim() || "A";
      if (!chains.includes(chain)) chains.push(chain);
      residues.push({
        chain,
        number: Number(line.slice(22, 26).trim()) || residues.length + 1,
        kind: line.slice(17, 20).trim(),
        x, y, z,
        fold: "coil",
      });
      if (residues.length >= LIMIT) break;
    }
  }

  if (!residues.length) return { error: "that file holds no protein backbone" };

  for (const range of ranges) {
    for (const residue of residues) {
      if (residue.chain !== (range.chain || residue.chain)) continue;
      if (residue.number >= Math.min(range.from, range.to) && residue.number <= Math.max(range.from, range.to)) {
        residue.fold = range.fold;
      }
    }
  }

  let [sx, sy, sz] = [0, 0, 0];
  for (const r of residues) { sx += r.x; sy += r.y; sz += r.z; }
  const center: [number, number, number] = [sx / residues.length, sy / residues.length, sz / residues.length];
  let radius = 0;
  for (const r of residues) {
    const d = Math.hypot(r.x - center[0], r.y - center[1], r.z - center[2]);
    if (d > radius) radius = d;
  }

  return { title, id, residues, chains, center, radius: radius || 1 };
}

/** Where each residue falls on screen once the structure is turned. The
 * rotation is about the y axis and then the x axis, as a drag gives it. */
export function project(
  s: Structure,
  turn: { y: number; x: number },
  size: { width: number; height: number },
  zoom = 1,
): { x: number; y: number; depth: number }[] {
  const scale = (Math.min(size.width, size.height) / 2 - 16) / s.radius * zoom;
  const cy = Math.cos(turn.y), sy = Math.sin(turn.y);
  const cx = Math.cos(turn.x), sx = Math.sin(turn.x);
  const out: { x: number; y: number; depth: number }[] = [];
  for (const r of s.residues) {
    const px = r.x - s.center[0];
    const py = r.y - s.center[1];
    const pz = r.z - s.center[2];
    // About y, then about x.
    const x1 = px * cy + pz * sy;
    const z1 = -px * sy + pz * cy;
    const y2 = py * cx - z1 * sx;
    const z2 = py * sx + z1 * cx;
    out.push({
      x: size.width / 2 + x1 * scale,
      y: size.height / 2 + y2 * scale,
      depth: z2 / (s.radius || 1),
    });
  }
  return out;
}

/** The runs of residues a drawing can join up: one per chain, broken where
 * two residues are too far apart to be bonded. */
export function strands(s: Structure): { from: number; to: number }[] {
  const out: { from: number; to: number }[] = [];
  let start = 0;
  for (let i = 1; i <= s.residues.length; i++) {
    const a = s.residues[i - 1];
    const b = s.residues[i];
    const broken = !b
      || b.chain !== a.chain
      || Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z) > 5;
    if (broken) {
      if (i - start > 1) out.push({ from: start, to: i - 1 });
      start = i;
    }
  }
  return out;
}

/** What the structure holds, in a line. */
export function summary(s: Structure): string {
  const helix = s.residues.filter((r) => r.fold === "helix").length;
  const sheet = s.residues.filter((r) => r.fold === "sheet").length;
  const parts = [`${s.residues.length.toLocaleString("en-US")} residues`];
  if (s.chains.length > 1) parts.push(`${s.chains.length} chains`);
  if (helix || sheet) {
    parts.push(`${Math.round((helix / s.residues.length) * 100)}% helix, ${Math.round((sheet / s.residues.length) * 100)}% sheet`);
  }
  return parts.join(" \u00b7 ");
}
