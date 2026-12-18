// What a lab adds for itself: enzymes, parts for the feature library and
// colours for a map, each written as a plain table in a note of the vault.
//
// Enzymes live in `Enzymes.md`, parts in `Features.md`, colours in
// `Colours.md` (or `Colors.md`), each a markdown table MolBio reads. Nothing
// here touches the vault; the caller passes the text.
import type { Enzyme, Methylation } from "./enzymes";
import { reverseComplement } from "./seq";
import type { LibraryFeature } from "./library";

export const ENZYMES_NOTE = "Enzymes";
export const FEATURES_NOTE = "Features";

/** The rows of the first markdown table in `text`, header dropped. */
export function tableRows(text: string): string[][] {
  const rows: string[][] = [];
  for (const line of text.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed.startsWith("|")) continue;
    const cells = trimmed.replace(/^\|/, "").replace(/\|$/, "").split("|").map((c) => c.trim());
    if (cells.every((c) => /^:?-{2,}:?$/.test(c) || !c)) continue;
    rows.push(cells);
  }
  // A header row names columns rather than holding bases or sites.
  if (rows.length && /^(name|enzyme|part|feature|type|kind)$/i.test(rows[0][0])) rows.shift();
  return rows;
}

/** An enzyme from the way a catalogue writes its site: `G^AATT_C` marks the
 * two nicks, `GGTCTC(1/5)` gives a Type IIS enzyme's offsets, and a site
 * with no marks at all is taken to cut in the middle. */
export function readSite(name: string, spelling: string, methylation?: string): Enzyme | { error: string } {
  const raw = spelling.trim().toUpperCase().replace(/\s+/g, "");
  if (!raw) return { error: `${name} has no site` };

  const typeIIs = /^([ACGTURYSWKMBDHVN]+)\((-?\d+)\/(-?\d+)\)$/.exec(raw);
  if (typeIIs) {
    const site = typeIIs[1];
    const top = site.length + Number(typeIIs[2]);
    const bottom = site.length + Number(typeIIs[3]);
    return enzyme(name, site, top, bottom, true, methylation);
  }

  // Walk it, so that marks before a nick don't shift where it falls.
  let site = "";
  let topAt = -1;
  let bottomAt = -1;
  for (const c of raw) {
    if (c === "^") { topAt = site.length; continue; }
    if (c === "_") { bottomAt = site.length; continue; }
    site += c;
  }
  if (!/^[ACGTURYSWKMBDHVN]+$/.test(site)) {
    return { error: `${name}'s site holds something that isn't an IUPAC code` };
  }
  if (topAt < 0 && bottomAt < 0) {
    const middle = Math.round(site.length / 2);
    return enzyme(name, site, middle, middle, false, methylation);
  }
  if (topAt < 0) return { error: `${name} marks a bottom nick but no top one; write it like G^AATT_C` };
  // A site with only a top mark is taken to be cut as a palindrome is.
  if (bottomAt < 0) bottomAt = site.length - topAt;
  return enzyme(name, site, topAt, bottomAt, false, methylation);
}

function enzyme(name: string, site: string, top: number, bottom: number, typeIIs: boolean, methylation?: string): Enzyme | { error: string } {
  const needs = (methylation ?? "").trim().toLowerCase().replace(/\s+/g, "-");
  const known: readonly Methylation[] = ["dam-methylated", "dam-unmethylated", "dcm-methylated", "dcm-unmethylated"];
  const state = known.find((m) => m === needs);
  if (needs && !state && needs !== "-") {
    return { error: `${name} asks for a methylation state MolBio doesn't know: ${needs}` };
  }
  return {
    name: name.trim(),
    site,
    overhang: bottom - top,
    top,
    bottom,
    typeIIs,
    palindromic: reverseComplement(site) === site,
    needs: state,
  };
}

/** The enzymes a note's table adds, and what didn't read. */
export function readEnzymeNote(text: string): { enzymes: Enzyme[]; errors: string[] } {
  const enzymes: Enzyme[] = [];
  const errors: string[] = [];
  for (const row of tableRows(text)) {
    if (row.length < 2 || !row[0]) continue;
    const read = readSite(row[0], row[1].replace(/`/g, ""), row[2]);
    if ("error" in read) errors.push(read.error);
    else enzymes.push(read);
  }
  return { enzymes, errors };
}

const BASES = /^[ACGTURYSWKMBDHVNacgturyswkmbdhvn]{6,}$/;

/** The parts a note's table adds to the feature library. */
export function readFeatureNote(text: string): { features: LibraryFeature[]; errors: string[] } {
  const features: LibraryFeature[] = [];
  const errors: string[] = [];
  for (const row of tableRows(text)) {
    if (row.length < 2 || !row[0]) continue;
    const at = row.findIndex((c, i) => i > 0 && BASES.test(c.replace(/`/g, "").trim()));
    if (at < 0) { errors.push(`${row[0]} has no bases`); continue; }
    const sequence = row[at].replace(/`/g, "").trim().toUpperCase().replace(/U/g, "T");
    const type = at > 1 ? row[1] : "misc_feature";
    features.push({
      name: row[0],
      type: type || "misc_feature",
      sequence,
      note: row.slice(at + 1).find(Boolean) || undefined,
    });
  }
  return { features, errors };
}

/** Colours by feature type, as `| CDS | #4f7fd9 |` rows. */
export function readColourNote(text: string): { colors: Record<string, string>; errors: string[] } {
  const colors: Record<string, string> = {};
  const errors: string[] = [];
  for (const row of tableRows(text)) {
    if (row.length < 2 || !row[0]) continue;
    const value = row[1].replace(/`/g, "").trim();
    if (!/^#[0-9a-f]{3}([0-9a-f]{3})?$/i.test(value)) {
      errors.push(`${row[0]}: "${value}" is not a colour like #4f7fd9`);
      continue;
    }
    colors[row[0]] = value;
  }
  return { colors, errors };
}
