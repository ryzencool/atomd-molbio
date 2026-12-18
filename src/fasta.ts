// FASTA: read records, write one. A record's name is its header's first
// word, its description the rest.
import type { Plasmid } from "./plasmid";

export type FastaRecord = { name: string; description: string; sequence: string };

export function parseFasta(text: string): FastaRecord[] {
  const out: FastaRecord[] = [];
  let current: FastaRecord | null = null;
  for (const line of text.replace(/\r\n?/g, "\n").split("\n")) {
    if (line.startsWith(">")) {
      const header = line.slice(1).trim();
      const space = header.search(/\s/);
      current = {
        name: space < 0 ? header : header.slice(0, space),
        description: space < 0 ? "" : header.slice(space + 1).trim(),
        sequence: "",
      };
      out.push(current);
    } else if (line.startsWith(";")) {
      continue; // an old-style comment
    } else if (current) {
      current.sequence += line.replace(/[\s\d*-]/g, "");
    } else if (line.trim()) {
      // Bases before any header: one unnamed record.
      current = { name: "", description: "", sequence: line.replace(/[\s\d*-]/g, "") };
      out.push(current);
    }
  }
  for (const r of out) r.sequence = r.sequence.toUpperCase().replace(/U/g, "T");
  return out.filter((r) => r.sequence);
}

export function writeFasta(p: Plasmid, wrap = 60): string {
  if (!p.sequence) return "";
  const header = `>${p.name.replace(/\s+/g, "_")} ${p.length} bp ${p.topology}`;
  const rows: string[] = [];
  for (let i = 0; i < p.sequence.length; i += wrap) rows.push(p.sequence.slice(i, i + wrap));
  return [header, ...rows].join("\n") + "\n";
}

/** Whether `text` reads as DNA in FASTA or as bare bases. */
export function looksLikeFasta(text: string): boolean {
  const body = text.replace(/^>.*$/gm, "").replace(/[\s\d*-]/g, "");
  return body.length >= 10 && /^[ACGTURYSWKMBDHVN]+$/i.test(body);
}
