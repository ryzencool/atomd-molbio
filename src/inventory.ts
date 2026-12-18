// What the vault holds, read out of the notes themselves: primers written
// in a `## Primers` table, boxes and plates written in ```plate blocks.
import { blockSpans } from "./sequence-block";
import { parsePlate, type Plate } from "./plate";

export type PrimerRow = {
  name: string;
  sequence: string;
  /** Whatever else the row said, in the table's own order. */
  rest: string[];
};

function cells(line: string): string[] {
  const inner = line.trim().replace(/^\|/, "").replace(/\|$/, "");
  return inner.split("|").map((c) => c.trim());
}

const BASES = /^[ACGTUMRWSYKVHDBNacgtumrwsykvhdbn]{8,}$/;

/** The primer rows of a note: the rows of any markdown table whose cells
 * hold a name and a run of bases. A table's header is skipped. */
export function primerRows(text: string): PrimerRow[] {
  const out: PrimerRow[] = [];
  for (const line of text.split(/\r?\n/)) {
    if (!line.trim().startsWith("|")) continue;
    const row = cells(line);
    if (row.length < 2) continue;
    if (row.every((c) => /^:?-{2,}:?$/.test(c) || !c)) continue;
    const at = row.findIndex((c) => BASES.test(c.replace(/`/g, "").trim()));
    if (at < 1) continue;
    const sequence = row[at].replace(/`/g, "").trim().toUpperCase();
    out.push({
      name: row[0].replace(/[[\]]/g, "").trim(),
      sequence,
      rest: row.filter((_, i) => i !== 0 && i !== at),
    });
  }
  return out;
}

/** The plates and boxes a note draws, with whatever reads cleanly. */
export function platesIn(text: string): Plate[] {
  const out: Plate[] = [];
  for (const span of blockSpans(text, "plate")) {
    const parsed = parsePlate(span.body);
    if (parsed.ok) out.push(parsed.plate);
  }
  return out;
}

/** Everything the library shows for one note. */
export type Entry = {
  path: string;
  name: string;
  folder: string;
  kind: "plasmid" | "trace" | "notebook" | "box" | "note";
  /** The length of a plasmid, the number of calls of a trace. */
  size: number | null;
  tags: string[];
};

/** `query` against a name, folder and tags: every word must be somewhere. */
export function matches(entry: { name: string; folder: string; tags: readonly string[] }, query: string): boolean {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return true;
  const hay = `${entry.name} ${entry.folder} ${entry.tags.join(" ")}`.toLowerCase();
  return words.every((w) => hay.includes(w));
}

/** The folders of a set of notes, each with how many are in it, deepest
 * folder first in the path's own order. */
export function projects(entries: readonly Entry[]): { folder: string; count: number }[] {
  const counts = new Map<string, number>();
  for (const e of entries) counts.set(e.folder, (counts.get(e.folder) ?? 0) + 1);
  return [...counts]
    .map(([folder, count]) => ({ folder, count }))
    .sort((a, b) => a.folder.localeCompare(b.folder));
}
