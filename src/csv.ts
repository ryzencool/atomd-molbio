// Tables out of the vault: features, fragments, primers and guides as CSV,
// the way a spreadsheet or an ordering form wants them.
import { span, type Plasmid } from "./plasmid";
import { gcShare, meltingTemp } from "./seq";
import type { Fragment, Site } from "./digest";
import type { Guide } from "./crispr";
import type { PrimerRow } from "./inventory";

/** One cell, quoted when it has to be. A leading =, +, - or @ is held back
 * with a quote mark, so a spreadsheet reads it as text and not a formula. */
export function cell(value: string | number | null | undefined): string {
  if (value == null) return "";
  let text = String(value);
  if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return /[",\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

export function toCsv(headers: readonly string[], rows: readonly (readonly (string | number | null | undefined)[])[]): string {
  return [headers, ...rows].map((row) => row.map(cell).join(",")).join("\r\n") + "\r\n";
}

export function featuresCsv(p: Plasmid): string {
  return toCsv(
    ["name", "type", "start", "end", "length", "strand", "note"],
    p.features.map((f) => [
      f.name, f.type, f.start, f.end, span(f, p.length),
      f.strand === -1 ? "-" : f.strand === 1 ? "+" : "", f.notes ?? "",
    ]),
  );
}

export function fragmentsCsv(fragments: readonly Fragment[]): string {
  return toCsv(
    ["length", "start", "end", "left end", "left enzyme", "right end", "right enzyme"],
    fragments.map((f) => [
      f.length, f.start, f.end,
      f.left.overhang ? `${f.left.side}' ${f.left.overhang}` : "blunt", f.left.enzyme ?? "",
      f.right.overhang ? `${f.right.side}' ${f.right.overhang}` : "blunt", f.right.enzyme ?? "",
    ]),
  );
}

export function sitesCsv(sites: readonly Site[]): string {
  return toCsv(
    ["enzyme", "site", "position", "strand", "top cut", "bottom cut"],
    sites.map((s) => [s.enzyme.name, s.enzyme.site, s.start, s.strand === -1 ? "-" : "+", s.topCut, s.bottomCut]),
  );
}

export function primersCsv(rows: readonly { note: string; row: PrimerRow }[]): string {
  return toCsv(
    ["name", "sequence", "length", "tm", "gc", "note"],
    rows.map(({ note, row }) => [
      row.name, row.sequence, row.sequence.length,
      meltingTemp(row.sequence).toFixed(1), (gcShare(row.sequence) * 100).toFixed(0), note,
    ]),
  );
}

export function guidesCsv(guides: readonly Guide[]): string {
  return toCsv(
    ["spacer", "pam", "strand", "start", "end", "cut", "gc", "score", "other sites", "notes"],
    guides.map((g) => [
      g.spacer, g.pam, g.strand === -1 ? "-" : "+", g.start, g.end, g.cut,
      (g.gc * 100).toFixed(0), g.score.toFixed(3), Math.max(0, g.seedHits - 1), g.warnings.join(" "),
    ]),
  );
}
