// A ```plate block: a rack, a plate or a freezer box, and what is in it.
//
// Wells are addressed the way a bench does it, A1 down to H12, and a block
// may give them as a map or as a list of rows. Anything the block doesn't
// know about a well is simply not drawn.
import { parseYaml, type Yaml } from "./yaml";

export type Well = {
  /** The well's address as written, upper case: A1, H12, P24. */
  id: string;
  row: number; // 0-based
  column: number; // 0-based
  label: string;
  note?: string;
  colour?: string;
  /** A note in the vault this well stands for. */
  link?: string;
};

export type Plate = {
  name: string;
  rows: number;
  columns: number;
  wells: Well[];
  /** What the block calls this kind of thing: a plate, a box, a rack. */
  kind: string;
};

const FORMATS: Record<string, [number, number]> = {
  "6": [2, 3], "12": [3, 4], "24": [4, 6], "48": [6, 8], "96": [8, 12], "384": [16, 24],
  "81": [9, 9], "100": [10, 10], "25": [5, 5], "49": [7, 7],
};

const ROW_LETTERS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";

/** The row and column a well address stands for, counting from zero. */
export function wellAt(id: string): { row: number; column: number } | null {
  const m = /^([A-Za-z]{1,2})\s*(\d{1,2})$/.exec(id.trim());
  if (!m) return null;
  const letters = m[1].toUpperCase();
  let row = 0;
  for (const c of letters) row = row * 26 + (ROW_LETTERS.indexOf(c) + 1);
  const column = Number(m[2]);
  if (!row || !column) return null;
  return { row: row - 1, column: column - 1 };
}

/** The address of a row and column, counting from zero. */
export function wellId(row: number, column: number): string {
  const letter = row < 26 ? ROW_LETTERS[row] : ROW_LETTERS[Math.floor(row / 26) - 1] + ROW_LETTERS[row % 26];
  return `${letter}${column + 1}`;
}

function readWell(id: string, value: Yaml): Well | string {
  const at = wellAt(id);
  if (!at) return `"${id}" is not a well, like A1 or H12`;
  if (value == null) return { id: id.toUpperCase(), ...at, label: "" };
  if (typeof value === "string" || typeof value === "number" || typeof value === "boolean") {
    return { id: id.toUpperCase(), ...at, label: String(value) };
  }
  if (Array.isArray(value)) return `well ${id} must be a name or a map`;
  const entry = value as Record<string, Yaml>;
  const label = entry.label ?? entry.name ?? entry.plasmid ?? "";
  return {
    id: id.toUpperCase(),
    ...at,
    label: label == null ? "" : String(label),
    note: entry.note == null ? undefined : String(entry.note),
    colour: entry.colour == null && entry.color == null ? undefined : String(entry.colour ?? entry.color),
    link: entry.link == null ? undefined : String(entry.link).replace(/^\[\[|\]\]$/g, "").split("|")[0],
  };
}

export function parsePlate(source: string): { ok: true; plate: Plate } | { ok: false; errors: string[] } {
  let raw: Yaml;
  try {
    raw = parseYaml(source);
  } catch (e) {
    return { ok: false, errors: [e instanceof Error ? e.message : String(e)] };
  }
  if (raw == null || typeof raw !== "object" || Array.isArray(raw)) {
    return { ok: false, errors: ["write it as YAML key: value pairs, with wells:"] };
  }
  const errors: string[] = [];
  const name = raw.name == null ? "" : String(raw.name).trim();

  let rows = 0;
  let columns = 0;
  if (raw.format != null) {
    const key = String(raw.format).trim().replace(/[^0-9]/g, "");
    const shape = FORMATS[key];
    if (!shape) errors.push(`"format" is 6, 12, 24, 48, 96, 384 or a square box like 81`);
    else [rows, columns] = shape;
  }
  if (raw.rows != null) rows = Number(raw.rows) || rows;
  if (raw.columns != null) columns = Number(raw.columns) || columns;
  if (!rows || !columns) {
    if (raw.format == null && raw.rows == null) [rows, columns] = FORMATS["96"];
    else if (!rows || !columns) errors.push(`"rows" and "columns" must both be whole numbers`);
  }
  if (rows > 32 || columns > 48) errors.push("that is larger than any plate this draws");

  const wells: Well[] = [];
  const seen = new Set<string>();
  const list = raw.wells;
  if (list != null) {
    if (Array.isArray(list)) {
      for (const item of list) {
        if (item == null || typeof item !== "object" || Array.isArray(item)) {
          errors.push("each well of the list is a map with a well: address");
          continue;
        }
        const entry = item as Record<string, Yaml>;
        const id = entry.well ?? entry.id ?? entry.at;
        if (id == null) { errors.push("a well of the list has no address"); continue; }
        const read = readWell(String(id), entry);
        if (typeof read === "string") errors.push(read);
        else if (seen.has(read.id)) errors.push(`well ${read.id} is given twice`);
        else { seen.add(read.id); wells.push(read); }
      }
    } else if (typeof list === "object") {
      for (const [id, value] of Object.entries(list as Record<string, Yaml>)) {
        const read = readWell(id, value);
        if (typeof read === "string") errors.push(read);
        else if (seen.has(read.id)) errors.push(`well ${read.id} is given twice`);
        else { seen.add(read.id); wells.push(read); }
      }
    } else {
      errors.push(`"wells" is a map of addresses, or a list of maps`);
    }
  }
  for (const well of wells) {
    if (well.row >= rows || well.column >= columns) {
      errors.push(`well ${well.id} is outside a ${rows} by ${columns} plate`);
    }
  }
  if (errors.length) return { ok: false, errors };
  return {
    ok: true,
    plate: {
      name,
      rows,
      columns,
      wells,
      kind: raw.kind == null ? "" : String(raw.kind).trim(),
    },
  };
}
