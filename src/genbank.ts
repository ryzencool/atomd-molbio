// GenBank flat files: read one into a plasmid, and write a plasmid as one.
// The fields a map needs (LOCUS, DEFINITION, ACCESSION, FEATURES, ORIGIN);
// the rest of a record is kept only as far as those fields reach.
import { canonicalType, type Feature, type Plasmid, type Strand } from "./plasmid";

export type GenBankRecord = { plasmid: Plasmid; definition?: string; accession?: string };

/** The qualifiers a feature's name comes from, best first. */
const NAME_KEYS = ["label", "gene", "product", "standard_name", "note", "locus_tag", "bound_moiety"];

type Loc = { start: number; end: number; strand: Strand; wraps: boolean };

/** A feature's location: `1..9`, `complement(1..9)`, `join(900..1000,1..5)`,
 * `<1..9`, `9`. The span it covers; `join` over the origin stays one span. */
export function parseLocation(text: string, length: number): Loc | null {
  let s = text.replace(/\s+/g, "");
  let strand: Strand = 1;
  for (;;) {
    const m = /^(complement|join|order)\((.*)\)$/.exec(s);
    if (!m) break;
    if (m[1] === "complement") strand = strand === 1 ? -1 : 1;
    s = m[2];
  }
  const parts = splitTop(s);
  const ranges: [number, number][] = [];
  for (const part of parts) {
    const inner = /^(complement)\((.*)\)$/.exec(part);
    const body = inner ? inner[2] : part;
    const m = /^[<>]?(\d+)(?:\.\.[<>]?(\d+)|\^(\d+))?$/.exec(body);
    if (!m) return null;
    const a = Number(m[1]);
    const b = Number(m[2] ?? m[3] ?? m[1]);
    if (!a || !b) return null;
    ranges.push([Math.min(a, b), Math.max(a, b)]);
  }
  if (!ranges.length) return null;
  if (ranges.length === 1) return { start: ranges[0][0], end: ranges[0][1], strand, wraps: false };
  // Pieces that meet at the origin are one feature wrapping it, written
  // either way round: join(2600..2686,1..100) or join(1..100,2600..2686).
  const first = ranges[0], last = ranges[ranges.length - 1];
  if (length && first[1] === length && last[0] === 1) {
    return { start: first[0], end: last[1], strand, wraps: true };
  }
  if (length && first[0] === 1 && last[1] === length) {
    return { start: last[0], end: first[1], strand, wraps: true };
  }
  return { start: Math.min(...ranges.map((r) => r[0])), end: Math.max(...ranges.map((r) => r[1])), strand, wraps: false };
}

/** Commas outside parentheses. */
function splitTop(s: string): string[] {
  const out: string[] = [];
  let depth = 0, start = 0;
  for (let i = 0; i < s.length; i++) {
    if (s[i] === "(") depth++;
    else if (s[i] === ")") depth--;
    else if (s[i] === "," && depth === 0) { out.push(s.slice(start, i)); start = i + 1; }
  }
  out.push(s.slice(start));
  return out.filter(Boolean);
}

export function parseGenBank(text: string): GenBankRecord | { error: string } {
  const lines = text.replace(/\r\n?/g, "\n").split("\n");
  const locus = lines.find((l) => l.startsWith("LOCUS"));
  if (!locus) return { error: "no LOCUS line: this isn't a GenBank file" };
  const words = locus.slice(5).trim().split(/\s+/);
  let name = words[0] ?? "";
  let length = 0;
  const bp = /(\d+)\s*bp/i.exec(locus);
  if (bp) length = Number(bp[1]);
  const topology: Plasmid["topology"] = /\bcircular\b/i.test(locus) ? "circular" : "linear";

  let definition: string | undefined;
  let accession: string | undefined;
  const features: Feature[] = [];
  let sequence = "";

  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    if (line.startsWith("DEFINITION")) {
      const parts = [line.slice(12).trim()];
      while (++i < lines.length && /^\s{6,}\S/.test(lines[i]) && !/^\s{5}\S/.test(lines[i])) parts.push(lines[i].trim());
      definition = parts.join(" ").replace(/\.$/, "");
      continue;
    }
    if (line.startsWith("ACCESSION")) { accession = line.slice(12).trim().split(/\s+/)[0]; i++; continue; }
    if (line.startsWith("FEATURES")) { i = readFeatures(lines, i + 1, features, () => length); continue; }
    if (line.startsWith("ORIGIN")) {
      i++;
      for (; i < lines.length && !lines[i].startsWith("//"); i++) {
        sequence += lines[i].replace(/[\s\d]/g, "");
      }
      break;
    }
    i++;
  }

  sequence = sequence.toUpperCase().replace(/U/g, "T");
  if (!length) length = sequence.length;
  if (!length) return { error: "no sequence and no length in the LOCUS line" };
  if (sequence && sequence.length !== length) length = sequence.length;
  if (!name || name === "." ) name = definition?.split(/[,;]/)[0] ?? "Untitled";

  const kept = features.filter((f) => {
    if (f.start > length || f.end > length) return false;
    // `source` covers the whole record; it says nothing a map can show.
    return !(f.type === "source" && f.start === 1 && f.end === length);
  });
  return {
    plasmid: { name, length, topology, features: kept, sequence: sequence || undefined },
    definition, accession,
  };
}

function readFeatures(lines: string[], from: number, out: Feature[], length: () => number): number {
  let i = from;
  let key = "", loc = "";
  // Values as written, joined over their continuation lines; the quotes
  // around one close on the last line, so they come off at the end.
  let raw: [string, string][] = [];
  const flush = () => {
    if (!key) return;
    const at = parseLocation(loc, length());
    if (at) {
      const quals: [string, string][] = raw.map(([k, v]) => [k, unquote(v)]);
      const name = NAME_KEYS.map((k) => quals.find(([q]) => q === k)?.[1]).find((v) => v && v.trim())
        ?? key;
      out.push({
        name: name.replace(/\s+/g, " ").trim().slice(0, 80),
        start: at.wraps ? at.start : at.start,
        end: at.wraps ? at.end : at.end,
        strand: at.strand,
        type: canonicalType(key),
        notes: quals.find(([q]) => q === "note")?.[1]?.replace(/\s+/g, " ").trim().slice(0, 200),
      });
    }
    key = ""; loc = ""; raw = [];
  };
  for (; i < lines.length; i++) {
    const line = lines[i];
    if (/^(ORIGIN|CONTIG|BASE COUNT|\/\/)/.test(line)) break;
    if (/^\S/.test(line)) break; // another top-level field
    const start = /^ {5}(\S+)\s+(.*)$/.exec(line);
    if (start) { flush(); key = start[1]; loc = start[2]; continue; }
    const body = line.trim();
    if (!key) continue;
    if (body.startsWith("/")) {
      const m = /^\/([^=]+)(?:=(.*))?$/.exec(body);
      if (m) raw.push([m[1], m[2] ?? ""]);
      continue;
    }
    // A continuation: of the last qualifier, else of the location.
    if (raw.length) {
      const last = raw[raw.length - 1];
      // A wrapped /translation is one word; the rest are words apart.
      const glue = last[0] === "translation" || last[1].endsWith("-") ? "" : " ";
      last[1] = last[1] + glue + body;
    } else {
      loc += body;
    }
  }
  flush();
  return i;
}

function unquote(s: string): string {
  const t = s.trim();
  return t.startsWith('"') ? t.replace(/^"|"$/g, "").replace(/""/g, '"') : t;
}

/** A GenBank record for `p`, as NCBI lays one out. */
export function writeGenBank(p: Plasmid, meta: { definition?: string; accession?: string } = {}): string {
  const date = new Date().toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" })
    .replace(/ /g, "-").toUpperCase();
  const lines: string[] = [];
  lines.push(`LOCUS       ${pad(p.name.replace(/\s+/g, "_"), 16)} ${String(p.length).padStart(11)} bp    DNA     ${p.topology === "circular" ? "circular" : "linear  "} SYN ${date}`);
  lines.push(`DEFINITION  ${meta.definition ?? p.name}.`);
  lines.push(`ACCESSION   ${meta.accession ?? "."}`);
  lines.push(`VERSION     ${meta.accession ?? "."}`);
  lines.push(`KEYWORDS    .`);
  lines.push(`SOURCE      synthetic DNA construct`);
  lines.push(`  ORGANISM  synthetic DNA construct`);
  lines.push(`FEATURES             Location/Qualifiers`);
  lines.push(`     source          1..${p.length}`);
  lines.push(`                     /mol_type="other DNA"`);
  lines.push(`                     /organism="synthetic DNA construct"`);
  for (const f of p.features) {
    const span = f.end >= f.start
      ? `${f.start}..${f.end}`
      : `join(${f.start}..${p.length},1..${f.end})`;
    const loc = f.strand === -1 ? `complement(${span})` : span;
    lines.push(`     ${pad(f.type.slice(0, 15), 16)}${loc}`);
    lines.push(...qualifier("label", f.name));
    if (f.notes) lines.push(...qualifier("note", f.notes));
  }
  if (p.sequence) {
    lines.push("ORIGIN      ");
    for (let i = 0; i < p.sequence.length; i += 60) {
      const row = p.sequence.slice(i, i + 60).toLowerCase();
      const groups = row.match(/.{1,10}/g) ?? [];
      lines.push(`${String(i + 1).padStart(9)} ${groups.join(" ")}`);
    }
  }
  lines.push("//");
  return lines.join("\n") + "\n";
}

function pad(s: string, n: number): string {
  return s.length >= n ? s : s + " ".repeat(n - s.length);
}

/** A qualifier, wrapped at 79 columns as GenBank does. */
function qualifier(key: string, value: string): string[] {
  const text = `/${key}="${value.replace(/"/g, '""')}"`;
  const indent = " ".repeat(21);
  const out: string[] = [];
  let line = "";
  for (const word of text.split(" ")) {
    if (line && (indent + line + " " + word).length > 79) { out.push(indent + line); line = word; }
    else line = line ? `${line} ${word}` : word;
  }
  if (line) out.push(indent + line);
  return out;
}
