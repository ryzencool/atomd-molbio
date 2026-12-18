// An ```alignment block: which sequences to line up, and how to show them.
// The block is either YAML with a `sequences:` list, or FASTA pasted in.
import { parseFasta, looksLikeFasta } from "./fasta";
import { parseYaml, type Yaml } from "./yaml";

export type Source = {
  name: string;
  /** Bases written in the block itself. */
  bases?: string;
  /** A plasmid in the vault, by name. */
  plasmid?: string;
  /** The note that holds it, `.` for the note the block is in. */
  source?: string;
  /** A stretch of it, 1-based and inclusive. */
  range?: [number, number];
};

export type AlignmentOptions = {
  sequences: Source[];
  /** Bases a row, 0 to fit the block's width. */
  wrap: number;
  /** Show the line of what the rows agree on. */
  consensus: boolean;
  /** Mark the bases that differ from the first row instead of the consensus. */
  against: "consensus" | "first";
};

const DEFAULTS = { wrap: 0, consensus: true, against: "consensus" as const };

function readRange(value: Yaml): [number, number] | null {
  const m = /^(\d+)\s*(?:\.\.|[-–—])\s*(\d+)$/.exec(String(value).trim());
  return m ? [Number(m[1]), Number(m[2])] : null;
}

export function parseAlignmentOptions(source: string): { ok: true; options: AlignmentOptions } | { ok: false; error: string } {
  // FASTA pasted straight in: each record is a row.
  if (looksLikeFasta(source)) {
    const records = parseFasta(source);
    if (records.length < 2) return { ok: false, error: "line up two sequences or more" };
    return {
      ok: true,
      options: { ...DEFAULTS, sequences: records.map((r, i) => ({ name: r.name || `seq ${i + 1}`, bases: r.sequence })) },
    };
  }

  let raw: Yaml;
  try {
    raw = parseYaml(source);
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : String(e) };
  }
  if (raw == null || typeof raw !== "object" || Array.isArray(raw)) {
    return { ok: false, error: "write it as YAML, with a sequences: list, or paste FASTA" };
  }
  const list = raw.sequences;
  if (!Array.isArray(list) || list.length < 2) {
    return { ok: false, error: `"sequences" is a list of two or more` };
  }
  const sequences: Source[] = [];
  for (const [i, item] of list.entries()) {
    if (typeof item === "string") {
      sequences.push({ name: item.trim(), plasmid: item.trim() });
      continue;
    }
    if (item == null || typeof item !== "object" || Array.isArray(item)) {
      return { ok: false, error: `sequence ${i + 1} must be a name or a map` };
    }
    const entry = item as Record<string, Yaml>;
    const name = entry.name == null ? "" : String(entry.name).trim();
    const bases = entry.bases == null ? undefined : String(entry.bases).replace(/[\s\d]/g, "").toUpperCase();
    const plasmid = entry.plasmid == null ? undefined : String(entry.plasmid).trim();
    if (!bases && !plasmid) return { ok: false, error: `sequence ${i + 1} needs bases: or plasmid:` };
    if (bases && /[^ACGTURYSWKMBDHVN-]/.test(bases)) return { ok: false, error: `sequence ${i + 1} holds a letter that isn't a base` };
    let range: [number, number] | undefined;
    if (entry.range != null) {
      const r = readRange(entry.range);
      if (!r) return { ok: false, error: `sequence ${i + 1}: "range" is start..end` };
      range = r;
    }
    sequences.push({
      name: name || plasmid || `seq ${i + 1}`,
      bases,
      plasmid,
      source: entry.source == null ? undefined : String(entry.source).trim().replace(/^\[\[|\]\]$/g, "").split("|")[0],
      range,
    });
  }

  const wrap = raw.wrap == null ? 0 : Number(raw.wrap);
  if (!Number.isFinite(wrap) || wrap < 0) return { ok: false, error: `"wrap" is a number of bases a row` };
  const against = String(raw.against ?? "consensus").trim();
  if (against !== "consensus" && against !== "first") return { ok: false, error: `"against" is consensus or first` };

  return {
    ok: true,
    options: {
      sequences,
      wrap: Math.floor(wrap),
      consensus: raw.consensus == null ? true : raw.consensus === true || raw.consensus === "true",
      against,
    },
  };
}
