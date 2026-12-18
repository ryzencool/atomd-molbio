// SnapGene's .dna files. The container is a five-byte preamble, the ASCII
// word "SnapGene", then records: one byte of kind, four big-endian bytes of
// length, then that many bytes.
//
//   0x00  the bases: a flags byte (bit 0 set means circular) then ASCII
//   0x05  primers, as XML
//   0x06  notes, as XML
//   0x0a  the features, as XML, gzipped in newer files
//
// Ported from obsidian-molbio (MIT). Nothing here reaches outside: gunzip is
// handed in, so the sandbox passes the runtime's and a test passes Node's.
import { fromBase64 } from "./ab1";
import type { Feature, Plasmid, Strand } from "./plasmid";

/** What a file may hold before MolBio says no, so a broken or hostile file
 * can't eat the heap. */
export const LIMITS = {
  bytes: 32 * 1024 * 1024,
  records: 2000,
  bases: 8 * 1024 * 1024,
  featureXml: 8 * 1024 * 1024,
  features: 5000,
};

export type DnaOptions = {
  /** The name to give a file that doesn't carry one. */
  name?: string;
  /** Unpacks a gzip stream; without it, a gzipped file says so. */
  gunzip?: (data: Uint8Array) => Uint8Array;
};

const text = (bytes: Uint8Array) => new TextDecoder().decode(bytes);

function unescapeXml(value: string): string {
  return value
    .replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'").replace(/&#(\d+);/g, (_, d: string) => String.fromCodePoint(Number(d)))
    .replace(/&amp;/g, "&");
}

const attr = (tag: string, name: string): string | null => {
  const m = new RegExp(`${name}\\s*=\\s*"([^"]*)"`).exec(tag);
  return m ? unescapeXml(m[1]) : null;
};

/** The features of SnapGene's XML blob. A feature is a run of segments;
 * a segment of kind `gap` is a stretch a join leaves out. */
function readFeatures(xml: string, length: number): { features: Feature[]; warnings: string[] } {
  const features: Feature[] = [];
  const warnings: string[] = [];
  const blocks = [...xml.matchAll(/<Feature\b([^>]*)>([\s\S]*?)<\/Feature>|<Feature\b([^>]*)\/>/g)];
  for (const block of blocks) {
    if (features.length >= LIMITS.features) {
      warnings.push(`the file holds more than ${LIMITS.features} features; the rest were left out`);
      break;
    }
    const head = block[1] ?? block[3] ?? "";
    const body = block[2] ?? "";
    const name = attr(head, "name") ?? attr(head, "type") ?? "feature";
    const type = attr(head, "type") ?? "misc_feature";
    const direction = attr(head, "directionality");
    const strand: Strand = direction === "2" ? -1 : direction === "1" ? 1 : 0;

    const ranges: [number, number][] = [];
    let color: string | undefined;
    for (const segment of body.matchAll(/<Segment\b([^>]*)\/?>/g)) {
      const kind = attr(segment[1], "type");
      if (kind === "gap") continue;
      const range = attr(segment[1], "range");
      const m = range ? /^(\d+)\s*-\s*(\d+)$/.exec(range.trim()) : null;
      if (!m) continue;
      ranges.push([Number(m[1]), Number(m[2])]);
      color = color ?? attr(segment[1], "color") ?? undefined;
    }
    if (!ranges.length) {
      warnings.push(`${name} has no position and was left out`);
      continue;
    }
    ranges.sort((a, b) => a[0] - b[0]);
    const start = ranges[0][0];
    const end = ranges[ranges.length - 1][1];
    if (ranges.length > 1) {
      warnings.push(`${name} is written in ${ranges.length} pieces; it is drawn as one from ${start} to ${end}`);
    }
    if (start < 1 || end > length) {
      warnings.push(`${name} falls outside the ${length} bases and was left out`);
      continue;
    }
    features.push({
      name,
      type,
      start,
      end,
      strand,
      color: color && /^#[0-9a-f]{6}$/i.test(color) ? color : undefined,
    });
  }
  return { features, warnings };
}

export type DnaResult = { plasmid: Plasmid; warnings: string[]; description?: string };

/** Reads a .dna file, as bytes or as the base64 `readFile` gives. */
export function parseDna(input: Uint8Array | string, options: DnaOptions = {}): DnaResult | { error: string } {
  const bytes = typeof input === "string" ? fromBase64(input) : input;
  if (bytes.length > LIMITS.bytes) return { error: "that file is larger than MolBio will read" };
  if (bytes.length < 14) return { error: "this is not a SnapGene file" };
  if (text(bytes.subarray(5, 13)) !== "SnapGene") return { error: "this is not a SnapGene file" };

  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  // The first record (kind 0x09) is the magic word and the version behind it.
  let at = 0;
  let bases = "";
  let circular = false;
  let featureXml = "";
  const name: string | undefined = undefined;
  let description: string | undefined;
  const warnings: string[] = [];
  let records = 0;

  while (at + 5 <= bytes.length) {
    if (++records > LIMITS.records) { warnings.push("the file holds more records than MolBio will read"); break; }
    const kind = bytes[at];
    const size = view.getUint32(at + 1);
    const from = at + 5;
    if (size < 0 || from + size > bytes.length) {
      warnings.push("the file stops in the middle of a record");
      break;
    }
    const data = bytes.subarray(from, from + size);
    at = from + size;

    if (kind === 0x00) {
      if (bases) { warnings.push("the file holds the bases twice; the first were kept"); continue; }
      if (size - 1 > LIMITS.bases) return { error: "that sequence is longer than MolBio will read" };
      circular = (data[0] & 0x01) === 1;
      bases = text(data.subarray(1)).toUpperCase().replace(/[^A-Z]/g, "");
    } else if (kind === 0x0a) {
      let xml = data;
      if (data[0] === 0x1f && data[1] === 0x8b) {
        if (!options.gunzip) { warnings.push("the features are packed and this build can't unpack them"); continue; }
        try {
          xml = options.gunzip(data);
        } catch (e) {
          warnings.push(`the features wouldn't unpack: ${e instanceof Error ? e.message : String(e)}`);
          continue;
        }
      }
      if (xml.length > LIMITS.featureXml) return { error: "that file's features are larger than MolBio will read" };
      featureXml = text(xml);
    } else if (kind === 0x06) {
      const notes = text(data);
      const title = /<CustomMapLabel>([\s\S]*?)<\/CustomMapLabel>/.exec(notes)
        ?? /<Description>([\s\S]*?)<\/Description>/.exec(notes);
      if (title) description = unescapeXml(title[1]).trim() || undefined;
    } else if (kind === 0x05) {
      const count = [...text(data).matchAll(/<Primer\b/g)].length;
      if (count) warnings.push(`the file's ${count} primers were left out`);
    }
  }

  if (!bases) return { error: "that SnapGene file holds no bases" };
  const read = featureXml ? readFeatures(featureXml, bases.length) : { features: [], warnings: [] };
  warnings.push(...read.warnings);
  return {
    plasmid: {
      name: name ?? options.name ?? "SnapGene plasmid",
      length: bases.length,
      topology: circular ? "circular" : "linear",
      features: read.features,
      sequence: bases,
    },
    warnings,
    description,
  };
}
