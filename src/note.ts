// A plasmid as a note: the ```plasmid block MolBio writes, and the note
// around it.
import type { Feature, Plasmid } from "./plasmid";

const BARE = /^[A-Za-z_][\w-]*$/;

function scalar(v: string): string {
  return BARE.test(v) && !/^(true|false|null|yes|no|on|off)$/i.test(v) ? v : JSON.stringify(v);
}

function featureLine(f: Feature): string {
  const bits = [
    `name: ${scalar(f.name)}`,
    `start: ${f.start}`,
    `end: ${f.end}`,
    `strand: ${f.strand === 1 ? '"+"' : f.strand === -1 ? '"-"' : "0"}`,
    `type: ${scalar(f.type)}`,
  ];
  if (f.color) bits.push(`color: ${JSON.stringify(f.color)}`);
  if (f.notes) bits.push(`notes: ${JSON.stringify(f.notes)}`);
  return `  - { ${bits.join(", ")} }`;
}

/** The body of a ```plasmid block for `p`. */
export function plasmidBlockBody(p: Plasmid): string {
  const lines = [
    `name: ${scalar(p.name)}`,
    `length: ${p.length}`,
    `topology: ${p.topology}`,
  ];
  if (p.sequence) {
    lines.push("sequence: |");
    for (let i = 0; i < p.sequence.length; i += 70) lines.push(`  ${p.sequence.slice(i, i + 70)}`);
  }
  if (p.features.length) {
    lines.push("features:");
    for (const f of p.features) lines.push(featureLine(f));
  }
  return lines.join("\n");
}

/** A block's text with `extra` features written at the end of its
 * `features:` list. The lines already there are left exactly as they were,
 * so anything the block carries that MolBio doesn't read survives. */
export function addFeatures(body: string, extra: readonly Feature[]): string {
  if (!extra.length) return body;
  const lines = body.split("\n");
  const written = extra.map(featureLine);
  for (let i = 0; i < lines.length; i++) {
    if (!/^features\s*:/.test(lines[i])) continue;
    // Past the key, past the list: that is where the new ones go.
    let end = i + 1;
    while (end < lines.length && /^\s+(-|\S)/.test(lines[end]) && !/^\S/.test(lines[end])) end++;
    lines.splice(end, 0, ...written);
    return lines.join("\n");
  }
  while (lines.length && !lines[lines.length - 1].trim()) lines.pop();
  return [...lines, "features:", ...written].join("\n");
}

/** A note for `p`: its front matter, a map, and the sequence under it. */
export function plasmidNote(p: Plasmid, meta: { definition?: string; accession?: string; from?: string } = {}): string {
  const front = [
    "---",
    "molbio-kind: plasmid",
    `name: ${scalar(p.name)}`,
    `length: ${p.length}`,
    `topology: ${p.topology}`,
    `has-sequence: ${p.sequence ? "true" : "false"}`,
    ...(meta.accession ? [`accession: ${scalar(meta.accession)}`] : []),
    "tags:",
    "  - plasmid",
    "---",
    "",
  ];
  const body = [
    `# ${p.name}`,
    "",
    ...(meta.definition ? [meta.definition, ""] : []),
    ...(meta.from ? [`Imported from \`${meta.from}\`.`, ""] : []),
    "```plasmid",
    plasmidBlockBody(p),
    "```",
    "",
  ];
  if (p.sequence) {
    body.push("## Sequence", "", "```sequence", `plasmid: ${scalar(p.name)}`, 'source: "."', "wrap: 60", "```", "");
  }
  return front.concat(body).join("\n");
}

/** A name no file in `taken` has, `base` with a number when it must. */
export function freeName(base: string, taken: Set<string>): string {
  const clean = base.replace(/[\\/:*?"<>|#^[\]]/g, "-").replace(/\s+/g, " ").trim() || "Plasmid";
  if (!taken.has(clean.toLowerCase())) return clean;
  for (let n = 2; n < 1000; n++) {
    const next = `${clean} ${n}`;
    if (!taken.has(next.toLowerCase())) return next;
  }
  return `${clean} ${Date.now()}`;
}
