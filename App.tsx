// MolBio's background half: the commands that bring sequences into the
// vault and write them back out. The blocks in notes are drawn by the
// components part (`components.tsx`).
import "./atomd/assets";
import { gunzipSync } from "zlib";
import {
  serve, t, dialog, vault, toast, commands, workspace, agent, statusBar,
} from "atomd";
import { looksLikeFasta, parseFasta, writeFasta } from "./src/fasta";
import { parseGenBank, writeGenBank } from "./src/genbank";
import { goodRange, parseAb1 } from "./src/ab1";
import { parseDna } from "./src/snapgene";
import { annotate, newFeatures, LIBRARY, type LibraryFeature } from "./src/library";
import { addFeatures, freeName, plasmidNote } from "./src/note";
import { parsePlasmid, type Plasmid } from "./src/plasmid";
import type { Pair } from "./src/primer";
import { plasmidBlocks, plasmidBlockSpans, replaceBlock } from "./src/sequence-block";
import { addToLog, entryPath, freshEntry, logLine } from "./src/notebook";
import { platesIn, primerRows, type Entry, type PrimerRow } from "./src/inventory";
import type { Plate } from "./src/plate";
import { blast, fetchAccession, fetchAddgene, type Hit } from "./src/remote";
import type { Guide } from "./src/crispr";
import { loadCustomTables, type Custom } from "./src/custom-load";
import { molbioTools } from "./src/tools";
import { featuresCsv, primersCsv } from "./src/csv";
import { mapSvg, svgSize } from "./src/svg";
import { BUILT_IN, fill, type Template } from "./src/templates";


const TEMPLATES = "Templates";
const SEQUENCE_EXTS = ["gb", "gbk", "genbank", "ape", "fa", "fasta", "fna", "fsa", "seq", "txt", "dna"];
const FOLDER = "Plasmids";
const BOXES = "Boxes";

type Imported = { plasmid: Plasmid; definition?: string; accession?: string };

/** What `text` holds: a GenBank record, FASTA records, or bare bases. */
function readSequenceText(text: string, fallbackName: string): Imported[] | { error: string } {
  if (/^LOCUS\s/m.test(text)) {
    const r = parseGenBank(text);
    return "error" in r ? r : [r];
  }
  if (looksLikeFasta(text)) {
    const records = parseFasta(text);
    if (!records.length) return { error: t("import.empty") };
    return records.map((r) => ({
      plasmid: {
        name: r.name || fallbackName,
        length: r.sequence.length,
        topology: "linear" as const,
        features: [],
        sequence: r.sequence,
      },
      definition: r.description || undefined,
    }));
  }
  return { error: t("import.unknown") };
}

/** The names already taken in `folder`, lower case. */
async function namesIn(folder: string): Promise<Set<string>> {
  const taken = new Set<string>();
  for await (const row of vault.eachFile({ where: { field: "folder", value: folder }, select: ["basename"], limit: 2000 })) {
    if (row.basename) taken.add(row.basename.toLowerCase());
  }
  return taken;
}

/** Today's notebook entry, made if this is the first thing written today. */
async function todaysEntry(when: Date): Promise<{ path: string; text: string; fresh: boolean }> {
  const path = entryPath(when);
  try {
    const file = await vault.read(path) as { text?: string };
    if (typeof file.text === "string") return { path, text: file.text, fresh: false };
  } catch {
    // Not there yet.
  }
  return { path, text: freshEntry(when, { log: t("notebook.log"), notes: t("notebook.notes") }), fresh: true };
}

/** Writes a line into today's notebook: what was done, and what it touched. */
async function log(what: string, links: string[] = []): Promise<void> {
  try {
    const when = new Date();
    const entry = await todaysEntry(when);
    const text = addToLog(entry.text, logLine(when, what, links), t("notebook.log"));
    if (entry.fresh) await vault.create(entry.path, { text });
    else await vault.write(entry.path, { text });
  } catch {
    // The notebook is a courtesy; never let it undo the work itself.
  }
}

/** Opens today's entry, making it when it isn't there. */
async function openNotebook(): Promise<void> {
  const entry = await todaysEntry(new Date());
  if (entry.fresh) await vault.create(entry.path, { text: entry.text });
  await workspace.openFile(entry.path);
}

/** A plain GET through NSH's fetch, for the modules that ask the network. */
async function httpGet(url: string): Promise<string> {
  const res = await fetch(url, { headers: { Accept: "text/plain, */*" } });
  if (!res.ok) throw new Error(t("remote.http", { status: String(res.status) }));
  return res.text();
}

async function httpPost(url: string, body: string): Promise<string> {
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body,
  });
  if (!res.ok) throw new Error(t("remote.http", { status: String(res.status) }));
  return res.text();
}

const sleep = (ms: number) => new Promise<void>((done) => setTimeout(done, ms));

/** Asks NCBI for an accession and writes what comes back as a note. */
async function fetchFromNcbi(): Promise<void> {
  const accession = await dialog.prompt(t("remote.ncbiTitle"), {
    placeholder: t("remote.ncbiPlaceholder"),
    confirmLabel: t("remote.fetch"),
  }) as string | null;
  if (!accession || !accession.trim()) return;
  toast.show(t("remote.asking", { name: accession.trim() }));
  const got = await fetchAccession(accession, httpGet);
  if ("error" in got) { toast.show(t("import.failed", { message: got.error })); return; }
  const read = readSequenceText(got.text, accession.trim());
  if ("error" in read) { toast.show(t("import.failed", { message: read.error })); return; }
  await saveImported(read, `NCBI ${accession.trim()}`);
}

/** Follows a link from Addgene's Sequences tab and writes the plasmid. */
async function fetchFromAddgene(): Promise<void> {
  const url = await dialog.prompt(t("remote.addgeneTitle"), {
    placeholder: t("remote.addgenePlaceholder"),
    confirmLabel: t("remote.fetch"),
  }) as string | null;
  if (!url || !url.trim()) return;
  toast.show(t("remote.askingAddgene"));
  const got = await fetchAddgene(url, httpGet);
  if ("error" in got) { toast.show(t("import.failed", { message: got.error })); return; }
  const read = readSequenceText(got.text, t("remote.addgeneName"));
  if ("error" in read) { toast.show(t("import.failed", { message: read.error })); return; }
  await saveImported(read, url.trim());
}

/** The rows a BLAST result writes into the note. */
function hitTable(hits: readonly Hit[]): string[] {
  const head = [
    `| ${t("blast.colHit")} | ${t("blast.colTitle")} | ${t("blast.colIdentity")} | ${t("blast.colLength")} | E | ${t("blast.colBits")} |`,
    "| --- | --- | --- | --- | --- | --- |",
  ];
  const rows = hits.slice(0, 25).map((h) => {
    const title = h.title.length > 70 ? `${h.title.slice(0, 69)}\u2026` : h.title;
    return `| ${h.accession} | ${title.replace(/\|/g, "\\|")} | ${(h.identity * 100).toFixed(1)}% | ${h.length.toLocaleString("en-US")} | ${h.evalue.toExponential(1)} | ${h.bits.toFixed(0)} |`;
  });
  return [...head, ...rows];
}

/** Sends a plasmid's bases to NCBI BLAST, once the user has said yes, and
 * writes the hits back into the note. */
async function blastNote(path: string | null): Promise<void> {
  const p = await plasmidOf(path);
  if (!p || !path) return;
  if (!p.sequence) { toast.show(t("export.noSequence", { name: p.name })); return; }
  const ok = await dialog.confirm(t("blast.confirmTitle", { name: p.name }), {
    message: t("blast.confirmBody", { length: p.length }),
    confirmLabel: t("blast.confirmButton"),
  });
  if (!ok) return;
  toast.show(t("blast.sent"));
  const result = await blast(p.sequence, { get: httpGet, post: httpPost, sleep }, {
    program: "megablast",
    onWait: (seconds) => statusBar.set(t("blast.waiting", { seconds }), { icon: "search" }),
  });
  statusBar.set(null);
  if ("error" in result) { toast.show(t("import.failed", { message: result.error })); return; }
  if (!result.hits.length) { toast.show(t("blast.none", { name: p.name })); return; }
  const file = await vault.read(path) as { text?: string };
  const lines = (file.text ?? "").split(/\r?\n/);
  while (lines.length && !lines[lines.length - 1].trim()) lines.pop();
  const text = [
    ...lines,
    "",
    `## ${t("blast.heading")}`,
    "",
    t("blast.said", { rid: result.rid, when: new Date().toISOString().slice(0, 10) }),
    "",
    ...hitTable(result.hits),
    "",
  ].join("\n");
  await vault.write(path, { text });
  await log(t("blast.logged", { name: p.name, count: result.hits.length }), [path]);
  toast.show(t("blast.wrote", { count: result.hits.length }));
}


// ── What the lab added for itself ────────────────────────────────────────

/** The parts the lab wrote into `Features.md`, kept beside the built-in
 * library so annotating sees both. */
let ownFeatures: readonly LibraryFeature[] = [];

const library = (): readonly LibraryFeature[] => [...ownFeatures, ...LIBRARY];

/** Reads the lab's own enzymes, parts and colours out of the vault. Called
 * when MolBio starts and whenever one of those notes changes. */
async function loadCustom(): Promise<Custom> {
  const got = await loadCustomTables();
  ownFeatures = got.features;
  return got;
}

/** The lab's own tables, read again and said out loud. */
async function reloadCustom(): Promise<void> {
  const got = await loadCustom();
  api.changed();
  if (got.errors.length) {
    toast.show(t("custom.trouble", { message: got.errors[0] }));
    return;
  }
  toast.show(t("custom.loaded", {
    enzymes: got.enzymes.length,
    features: got.features.length,
    colors: Object.keys(got.colors).length,
  }));
}

// ── Writing files out ────────────────────────────────────────────────────

/** Writes `text` beside the note, under a free name, and says where. */
async function writeBeside(path: string, base: string, ext: string, text: string): Promise<string> {
  const folder = path.split("/").slice(0, -1).join("/");
  const taken = new Set<string>();
  for await (const row of vault.eachFile({ where: { field: "folder", value: folder }, select: ["name"], limit: 2000 })) {
    if (row.name) taken.add(row.name.replace(new RegExp(`\\.${ext}$`), "").toLowerCase());
  }
  const name = freeName(base, taken);
  const out = `${folder ? `${folder}/` : ""}${name}.${ext}`;
  try {
    await vault.create(out, { text });
  } catch {
    await vault.write(out, { text });
  }
  return out;
}

/** The open note's plasmid as an SVG map beside it. */
async function exportSvg(path: string | null): Promise<void> {
  const p = await plasmidOf(path);
  if (!p || !path) return;
  const kind = await dialog.pick(
    [
      { id: "own", label: p.topology === "circular" ? t("svg.circular") : t("svg.linear") },
      { id: "other", label: p.topology === "circular" ? t("svg.linear") : t("svg.circular") },
    ],
    { title: t("svg.pickTitle") },
  );
  if (!kind) return;
  const asked: "circular" | "linear" = kind === "own"
    ? (p.topology === "circular" ? "circular" : "linear")
    : (p.topology === "circular" ? "linear" : "circular");
  const text = mapSvg(p, { kind: asked });
  const size = svgSize(p, { kind: asked });
  const out = await writeBeside(path, `${p.name} map`, "svg", text);
  await log(t("svg.logged", { name: p.name }), [path, out]);
  toast.show(t("svg.wrote", { name: out, width: size.width, height: size.height }));
}

/** The open note's features, cut sites, fragments, primers or guides as a
 * CSV file beside it. */
async function exportCsv(path: string | null): Promise<void> {
  if (!path || !path.endsWith(".md")) { toast.show(t("export.noNote")); return; }
  const file = await vault.read(path) as { text?: string };
  const text = file.text ?? "";
  const parsed = plasmidBlocks(text).map(parsePlasmid);
  const plasmids = parsed.flatMap((r) => (r.ok ? [r.plasmid] : []));
  const primers = primerRows(text);
  const choices: { id: string; label: string; detail?: string }[] = [];
  if (plasmids.length) choices.push({ id: "features", label: t("csv.features"), detail: t("csv.featuresDetail", { count: plasmids[0].features.length }) });
  if (primers.length) choices.push({ id: "primers", label: t("csv.primers"), detail: t("csv.primersDetail", { count: primers.length }) });
  if (!choices.length) { toast.show(t("csv.nothing")); return; }
  const what = await dialog.pick(choices, { title: t("csv.pickTitle") });
  if (!what) return;
  const p = plasmids[0];
  const body = what === "features" ? featuresCsv(p) : primersCsv(primers.map((row) => ({ note: p?.name ?? "", row })));
  const out = await writeBeside(path, `${p?.name ?? "molbio"} ${what}`, "csv", body);
  toast.show(t("csv.wrote", { name: out }));
}

/** Starts a note from a template, the lab's own or one of MolBio's. */
async function fromTemplate(): Promise<void> {
  const own: Template[] = [];
  for await (const row of vault.eachFile({ where: { field: "folder", value: TEMPLATES }, select: ["path", "basename"], limit: 200 })) {
    if (row.basename) own.push({ id: row.path, title: row.basename, body: "" });
  }
  const items = [
    ...own.map((x) => ({ id: x.id, label: x.title, detail: TEMPLATES })),
    ...BUILT_IN.map((x) => ({ id: `builtin:${x.id}`, label: t(`template.${x.id}`), detail: t("template.builtIn") })),
  ];
  const chosen = await dialog.pick(items, { title: t("template.pickTitle") });
  if (!chosen) return;
  const name = await dialog.prompt(t("template.nameTitle"), {
    placeholder: t("template.namePlaceholder"),
    confirmLabel: t("template.create"),
  }) as string | null;
  if (!name || !name.trim()) return;

  let body: string;
  if (chosen.startsWith("builtin:")) {
    body = BUILT_IN.find((x) => x.id === chosen.slice(8))?.body ?? "";
  } else {
    body = ((await vault.read(chosen)) as { text?: string }).text ?? "";
  }
  const when = new Date();
  const two = (x: number) => String(x).padStart(2, "0");
  const text = fill(body, {
    name: name.trim(),
    date: `${when.getFullYear()}-${two(when.getMonth() + 1)}-${two(when.getDate())}`,
    time: `${two(when.getHours())}:${two(when.getMinutes())}`,
  });
  const folder = /molbio-kind:\s*plasmid/.test(text) ? FOLDER : /molbio-kind:\s*box/.test(text) ? BOXES : "";
  const taken = await namesIn(folder);
  const free = freeName(name.trim(), taken);
  const out = `${folder ? `${folder}/` : ""}${free}.md`;
  await vault.create(out, { text });
  await workspace.openFile(out);
  await log(t("template.logged", { name: free }), [out]);
  toast.show(t("import.made", { name: out }));
}

/** Writes a fresh plate or freezer box as a note of its own. */
async function newBox(): Promise<void> {
  const name = await dialog.prompt(t("box.newTitle"), { placeholder: t("box.newPlaceholder"), confirmLabel: t("box.newConfirm") }) as string | null;
  if (!name || !name.trim()) return;
  const format = await dialog.pick(
    [
      { id: "96", label: t("box.f96") },
      { id: "384", label: t("box.f384") },
      { id: "81", label: t("box.f81") },
      { id: "100", label: t("box.f100") },
      { id: "24", label: t("box.f24") },
    ],
    { title: t("box.pickFormat") },
  );
  if (!format) return;
  const taken = await namesIn(BOXES);
  const free = freeName(name.trim(), taken);
  const path = `${BOXES}/${free}.md`;
  const text = [
    "---",
    "molbio-kind: box",
    `name: ${JSON.stringify(free)}`,
    "tags:",
    "  - box",
    "---",
    "",
    `# ${free}`,
    "",
    "```plate",
    `name: ${JSON.stringify(free)}`,
    `format: ${format}`,
    "wells:",
    "  A1:",
    `    label: ${t("box.sampleLabel")}`,
    "    note: -80 \u00b0C",
    "```",
    "",
  ].join("\n");
  await vault.create(path, { text });
  await workspace.openFile(path);
  await log(t("box.logged", { name: free }), [path]);
}

/** What the library shows: the notes MolBio knows, and the primers and
 * boxes written inside them. Reading is capped, so a large vault stays
 * quick; the index alone carries the list. */
async function inventory(): Promise<{
  entries: Entry[];
  primers: { path: string; name: string; rows: PrimerRow[] }[];
  boxes: { path: string; name: string; plates: Plate[] }[];
}> {
  const entries: Entry[] = [];
  for await (const row of vault.eachFile({
    where: { field: "markdown", value: true },
    select: ["path", "basename", "folder", "tags", "frontmatter"],
    limit: 4000,
  })) {
    const front = (row.frontmatter ?? {}) as Record<string, unknown>;
    const tags = row.tags ?? [];
    const said = String(front["molbio-kind"] ?? front.type ?? "");
    let kind: Entry["kind"] | null = null;
    if (said === "plasmid" || said === "trace" || said === "notebook" || said === "box") kind = said;
    else if (tags.includes("plasmid")) kind = "plasmid";
    else if (tags.includes("trace")) kind = "trace";
    else if (tags.includes("notebook")) kind = "notebook";
    else if (tags.includes("box") || tags.includes("plate")) kind = "box";
    else if (tags.includes("primer")) kind = "note";
    if (!kind) continue;
    const length = front.length ?? front.calls;
    entries.push({
      path: row.path,
      name: typeof front.name === "string" && front.name ? front.name : row.basename ?? row.path,
      folder: row.folder ?? "",
      kind,
      size: typeof length === "number" ? length : null,
      tags,
    });
  }
  entries.sort((a, b) => a.name.localeCompare(b.name));

  const primers: { path: string; name: string; rows: PrimerRow[] }[] = [];
  const boxes: { path: string; name: string; plates: Plate[] }[] = [];
  const toRead = entries.filter((e) => e.kind !== "notebook").slice(0, 150);
  for (const entry of toRead) {
    let text: string;
    try {
      text = ((await vault.read(entry.path)) as { text?: string }).text ?? "";
    } catch {
      continue;
    }
    const rows = primerRows(text);
    if (rows.length) primers.push({ path: entry.path, name: entry.name, rows });
    const plates = platesIn(text);
    if (plates.length) boxes.push({ path: entry.path, name: entry.name, plates });
  }
  return { entries, primers, boxes };
}

/** Writes a note for each plasmid and opens the first. */
async function saveImported(records: Imported[], from?: string): Promise<void> {
  const taken = await namesIn(FOLDER);
  const made: string[] = [];
  for (const r of records) {
    const name = freeName(r.plasmid.name, taken);
    taken.add(name.toLowerCase());
    const path = `${FOLDER}/${name}.md`;
    await vault.create(path, { text: plasmidNote({ ...r.plasmid, name }, { ...r, from }) });
    made.push(path);
  }
  if (!made.length) return;
  await workspace.openFile(made[0]);
  await log(t("notebook.imported", { count: made.length, from: from ?? t("notebook.fromText") }), made);
  toast.show(made.length === 1 ? t("import.made", { name: made[0] }) : t("import.madeMany", { count: made.length }));
}

async function importFromVault(): Promise<void> {
  const items: { id: string; label: string; detail?: string }[] = [];
  for await (const row of vault.eachFile({ select: ["path", "name", "ext", "folder"], limit: 5000 })) {
    if (row.ext && SEQUENCE_EXTS.includes(row.ext)) items.push({ id: row.path, label: row.name ?? row.path, detail: row.folder || undefined });
  }
  if (!items.length) { toast.show(t("import.noFiles")); return; }
  const path = await dialog.pick(items, { title: t("import.pickTitle"), placeholder: t("import.pickPlaceholder") });
  if (!path) return;
  const base = (path.split("/").pop() ?? path).replace(/\.[^.]+$/, "");
  // A SnapGene file is binary; everything else MolBio reads is text.
  if (/\.dna$/i.test(path)) {
    const data = ((await vault.read(path, "base64")) as { data?: string }).data ?? "";
    const dna = parseDna(data, { name: base, gunzip: (bytes) => gunzipSync(bytes) as unknown as Uint8Array });
    if ("error" in dna) { toast.show(t("import.failed", { message: dna.error })); return; }
    if (dna.warnings.length) toast.show(t("import.warned", { message: dna.warnings[0] }));
    await saveImported([{ plasmid: dna.plasmid, definition: dna.description }], path);
    return;
  }
  const file = await vault.read(path) as { text?: string };
  const read = readSequenceText(file.text ?? "", base);
  if ("error" in read) { toast.show(t("import.failed", { message: read.error })); return; }
  await saveImported(read, path);
}

async function importFromText(): Promise<void> {
  const text = await dialog.prompt(t("import.pasteTitle"), {
    placeholder: t("import.pastePlaceholder"),
    multiline: true,
    confirmLabel: t("import.pasteConfirm"),
  }) as string | null;
  if (!text || !text.trim()) return;
  const read = readSequenceText(text, t("import.pastedName"));
  if ("error" in read) { toast.show(t("import.failed", { message: read.error })); return; }
  await saveImported(read);
}

/** Looks the note's plasmid up in the feature library and writes what it
 * finds into the block, once the user has seen the list. */
async function annotateNote(path: string | null): Promise<number> {
  if (!path || !path.endsWith(".md")) { toast.show(t("export.noNote")); return 0; }
  const file = await vault.read(path) as { text?: string };
  const text = file.text ?? "";
  const spans = plasmidBlockSpans(text);
  let added = 0;
  let out = text;
  // Later blocks first, so writing one doesn't move the next one's lines.
  for (let i = spans.length - 1; i >= 0; i--) {
    const span = plasmidBlockSpans(out)[i];
    const parsed = parsePlasmid(span.body);
    if (!parsed.ok || !parsed.plasmid.sequence) continue;
    const p = parsed.plasmid;
    const fresh = newFeatures(annotate(p.sequence!, p.topology, library()), p.features, p.length);
    if (!fresh.length) continue;
    const list = fresh.slice(0, 12).map((f) => `${f.name} ${f.start.toLocaleString("en-US")}\u2013${f.end.toLocaleString("en-US")}`);
    if (fresh.length > list.length) list.push(t("annotate.more", { count: fresh.length - list.length }));
    const ok = await dialog.confirm(t("annotate.title", { name: p.name, count: fresh.length }), {
      message: list.join("\n"),
      confirmLabel: t("annotate.confirm"),
    });
    if (!ok) continue;
    out = replaceBlock(out, span, addFeatures(span.body, fresh.map(({ partial: _partial, ...f }) => f)));
    added += fresh.length;
  }
  if (!added) { toast.show(t("annotate.nothing")); return 0; }
  await vault.write(path, { text: out });
  await log(t("notebook.annotated", { count: added }), [path]);
  toast.show(t("annotate.added", { count: added }));
  return added;
}

/** Writes a primer pair into the note as a table under `## Primers`,
 * after any table already there. */
async function savePrimers(path: string, target: string, pair: Pair): Promise<void> {
  const file = await vault.read(path) as { text?: string };
  const text = file.text ?? "";
  const row = (kind: "F" | "R", p: Pair["forward"]) => [
    `${target} ${kind}`,
    `\`${p.sequence}\``,
    `${p.sequence.length} nt`,
    `${p.tm.toFixed(1)} \u00b0C`,
    `${(p.gc * 100).toFixed(0)}%`,
    `${p.start.toLocaleString("en-US")}\u2013${p.end.toLocaleString("en-US")}`,
  ].join(" | ");
  const rows = [`| ${row("F", pair.forward)} |`, `| ${row("R", pair.reverse)} |`];
  const heading = /^##\s+Primers\s*$/m.exec(text);
  const lines = text.split(/\r?\n/);
  let out: string[];
  if (heading) {
    const at = text.slice(0, heading.index).split(/\r?\n/).length - 1;
    let end = at + 1;
    while (end < lines.length && !/^#{1,6}\s/.test(lines[end])) end++;
    while (end > at + 1 && !lines[end - 1].trim()) end--;
    const fresh = lines.slice(at + 1, end).some((l) => l.startsWith("|"))
      ? rows
      : ["", `| ${t("primers.colName")} | ${t("primers.colSequence")} | ${t("primers.colLength")} | Tm | GC | ${t("primers.colAt")} |`, "| --- | --- | --- | --- | --- | --- |", ...rows];
    out = [...lines.slice(0, end), ...fresh, ...lines.slice(end)];
  } else {
    while (lines.length && !lines[lines.length - 1].trim()) lines.pop();
    out = [
      ...lines,
      "",
      "## Primers",
      "",
      `| ${t("primers.colName")} | ${t("primers.colSequence")} | ${t("primers.colLength")} | Tm | GC | ${t("primers.colAt")} |`,
      "| --- | --- | --- | --- | --- | --- |",
      ...rows,
      "",
    ];
  }
  await vault.write(path, { text: out.join("\n") });
  await log(t("notebook.primers", { name: target, forward: pair.forward.sequence, reverse: pair.reverse.sequence }), [path]);
  toast.show(t("primers.saved", { name: target }));
}

/** Writes the guides found for a target into the note, as a table under
 * `## Guides`. */
async function saveGuides(path: string, target: string, guides: readonly Guide[]): Promise<void> {
  const file = await vault.read(path) as { text?: string };
  const lines = (file.text ?? "").split(/\r?\n/);
  while (lines.length && !lines[lines.length - 1].trim()) lines.pop();
  const rows = guides.map((g) => [
    `\`${g.spacer}\``,
    g.pam,
    g.strand > 0 ? "+" : "\u2212",
    `${g.start.toLocaleString("en-US")}\u2013${g.end.toLocaleString("en-US")}`,
    `${(g.gc * 100).toFixed(0)}%`,
    g.score.toFixed(2),
    g.seedHits > 1 ? t("crispr.elsewhere", { count: g.seedHits - 1 }) : "",
  ].join(" | "));
  const text = [
    ...lines,
    "",
    `## ${t("crispr.heading", { name: target })}`,
    "",
    `| ${t("crispr.colSpacer")} | PAM | ${t("crispr.colStrand")} | ${t("primers.colAt")} | GC | ${t("crispr.colScore")} | ${t("crispr.colNotes")} |`,
    "| --- | --- | --- | --- | --- | --- | --- |",
    ...rows.map((r) => `| ${r} |`),
    "",
  ].join("\n");
  await vault.write(path, { text });
  await log(t("crispr.logged", { name: target, count: guides.length }), [path]);
  toast.show(t("crispr.saved", { count: guides.length }));
}

/** Reads an .ab1 trace in the vault into a note: the read it called, and a
 * block that draws its chromatogram. */
async function importTrace(): Promise<void> {
  const items: { id: string; label: string; detail?: string }[] = [];
  for await (const row of vault.eachFile({ select: ["path", "name", "ext", "folder"], limit: 5000 })) {
    if (row.ext && ["ab1", "abi", "fsa"].includes(row.ext)) {
      items.push({ id: row.path, label: row.name ?? row.path, detail: row.folder || undefined });
    }
  }
  if (!items.length) { toast.show(t("trace.noTraces")); return; }
  const path = await dialog.pick(items, { title: t("trace.pickTitle"), placeholder: t("import.pickPlaceholder") });
  if (!path) return;
  let data = "";
  try {
    data = ((await vault.read(path, "base64")) as { data?: string }).data ?? "";
  } catch {
    toast.show(t("trace.noFile", { path }));
    return;
  }
  const trace = parseAb1(data);
  if ("error" in trace) { toast.show(t("import.failed", { message: trace.error })); return; }
  const [from, to] = trace.quality.length ? goodRange(trace.quality) : [1, trace.bases.length];
  const base = (path.split("/").pop() ?? path).replace(/\.[^.]+$/, "");
  const taken = await namesIn(FOLDER);
  const name = freeName(trace.sample || base, taken);
  const out = `${FOLDER}/${name}.md`;
  const read = trace.bases.slice(Math.max(0, from - 1), to);
  const text = [
    "---",
    "molbio-kind: trace",
    `name: ${JSON.stringify(name)}`,
    `trace: ${JSON.stringify(path)}`,
    `calls: ${trace.bases.length}`,
    "tags:",
    "  - trace",
    "---",
    "",
    `# ${name}`,
    "",
    trace.machine ? `Read on ${trace.machine}.` : "",
    "",
    "```trace",
    `file: ${JSON.stringify(path)}`,
    "trim: true",
    "```",
    "",
    "## Read",
    "",
    "```sequence",
    `plasmid: ${JSON.stringify(name)}`,
    "wrap: 60",
    "```",
    "",
    "```plasmid",
    `name: ${JSON.stringify(name)}`,
    `length: ${read.length}`,
    "topology: linear",
    "sequence: |",
    ...Array.from({ length: Math.ceil(read.length / 70) }, (_, i) => `  ${read.slice(i * 70, i * 70 + 70)}`),
    "```",
    "",
  ].filter((line, i, all) => !(line === "" && all[i - 1] === "")).join("\n");
  await vault.create(out, { text });
  await workspace.openFile(out);
  await log(t("notebook.trace", { name, calls: trace.bases.length }), [out, path]);
  toast.show(t("import.made", { name: out }));
}

/** Writes a molecule a cloning reaction made as a plasmid note of its own. */
async function saveProduct(name: string, sequence: string, circular: boolean): Promise<string> {
  const taken = await namesIn(FOLDER);
  const free = freeName(name, taken);
  const path = `${FOLDER}/${free}.md`;
  const plasmid: Plasmid = {
    name: free,
    length: sequence.length,
    topology: circular ? "circular" : "linear",
    features: [],
    sequence,
  };
  await vault.create(path, { text: plasmidNote(plasmid, { definition: t("clone.madeBy", { name }) }) });
  await workspace.openFile(path);
  await log(t("notebook.cloned", { name: free, length: sequence.length }), [path]);
  toast.show(t("clone.saved", { name: free }));
  return path;
}

/** The plasmid of the note at `path`: its only one, or the one picked. */
async function plasmidOf(path: string | null): Promise<Plasmid | null> {
  if (!path || !path.endsWith(".md")) { toast.show(t("export.noNote")); return null; }
  const file = await vault.read(path) as { text?: string };
  const parsed = plasmidBlocks(file.text ?? "").map(parsePlasmid);
  const ok = parsed.flatMap((p) => (p.ok ? [p.plasmid] : []));
  if (!ok.length) {
    const bad = parsed.find((p) => !p.ok);
    toast.show(bad && !bad.ok ? t("export.badBlock", { message: bad.errors[0] }) : t("export.noPlasmid"));
    return null;
  }
  if (ok.length === 1) return ok[0];
  const id = await dialog.pick(ok.map((p, i) => ({ id: String(i), label: p.name, detail: `${p.length} bp` })), { title: t("export.pickTitle") });
  return id == null ? null : ok[Number(id)];
}

async function exportAs(kind: "genbank" | "fasta", path: string | null): Promise<void> {
  const p = await plasmidOf(path);
  if (!p) return;
  if (kind === "fasta" && !p.sequence) { toast.show(t("export.noSequence", { name: p.name })); return; }
  const folder = (path ?? "").split("/").slice(0, -1).join("/");
  const ext = kind === "genbank" ? "gb" : "fasta";
  const taken = await namesIn(folder);
  const name = freeName(p.name, new Set([...taken].filter((n) => n.endsWith(`.${ext}`))));
  const out = `${folder ? `${folder}/` : ""}${name}.${ext}`;
  const text = kind === "genbank" ? writeGenBank(p) : writeFasta(p);
  try {
    await vault.create(out, { text });
  } catch {
    await vault.write(out, { text });
  }
  toast.show(t("export.wrote", { name: out }));
}

/** What the workbench asks for: the plasmids in the vault, and one of them
 * read and parsed (its note's path and the name identify it). */
/** Every note holding a plasmid block, by name; the index's rows alone, so
 * a vault of many notes doesn't read them all. */
async function listPlasmids(): Promise<{ path: string; name: string; length: number | null }[]> {
  const out: { path: string; name: string; length: number | null }[] = [];
  for await (const row of vault.eachFile({
    where: { field: "markdown", value: true },
    select: ["path", "basename", "frontmatter"],
    limit: 4000,
  })) {
    const front = (row.frontmatter ?? {}) as Record<string, unknown>;
    if (front["molbio-kind"] !== "plasmid" && front.type !== "plasmid") continue;
    out.push({
      path: row.path,
      name: typeof front.name === "string" && front.name ? front.name : row.basename ?? row.path,
      length: typeof front.length === "number" ? front.length : null,
    });
  }
  out.sort((a, b) => a.name.localeCompare(b.name));
  return out;
}

/** The plasmids in a note, parsed; `error` when one doesn't read. */
async function readPlasmids(path: string): Promise<{ plasmids: Plasmid[]; error?: string }> {
  const file = await vault.read(path) as { text?: string };
  const parsed = plasmidBlocks(file.text ?? "").map(parsePlasmid);
  const ok = parsed.flatMap((r) => (r.ok ? [r.plasmid] : []));
  const bad = parsed.find((r) => !r.ok);
  return { plasmids: ok, error: !ok.length && bad && !bad.ok ? bad.errors[0] : undefined };
}

/** The plasmid a tool asked for: by the path of its note, by name, or by
 * the nearest name that holds what was asked. */
async function findPlasmid(nameOrPath: string): Promise<{ plasmid: Plasmid; path: string } | { error: string }> {
  const wanted = nameOrPath.trim();
  const paths: string[] = wanted.endsWith(".md") ? [wanted] : [];
  if (!paths.length) {
    const all = await listPlasmids();
    for (const row of all) {
      if (row.name.toLowerCase() === wanted.toLowerCase() || row.path === wanted) paths.push(row.path);
    }
    if (!paths.length) {
      for (const row of all) if (row.name.toLowerCase().includes(wanted.toLowerCase())) paths.push(row.path);
    }
  }
  if (!paths.length) return { error: `no plasmid called ${wanted} in this vault` };
  const read = await readPlasmids(paths[0]);
  const found = read.plasmids.find((x) => x.name.toLowerCase() === wanted.toLowerCase()) ?? read.plasmids[0];
  if (!found) return { error: read.error ?? `${paths[0]} holds no plasmid block` };
  return { plasmid: found, path: paths[0] };
}

/** What the workbench and the library ask for. */
export const api = serve({
  plasmids: () => listPlasmids(),
  read: (path: string) => readPlasmids(path),
  open: (path: string) => workspace.openFile(path),
  /** The workbench's Annotate button; how many features were written. */
  annotate: (path: string) => annotateNote(path),
  /** The workbench's Save button on a primer pair. */
  savePrimers: (args: { path: string; target: string; pair: Pair }) => savePrimers(args.path, args.target, args.pair),
  /** The workbench's CRISPR tab, writing the guides it found. */
  saveGuides: (args: { path: string; target: string; guides: Guide[] }) =>
    saveGuides(args.path, args.target, args.guides),
  /** The workbench's Clone tab, writing what a reaction made. */
  saveProduct: (args: { name: string; sequence: string; circular: boolean }) =>
    saveProduct(args.name, args.sequence, args.circular),
  /** The library's list of what the vault holds. */
  inventory: () => inventory(),
  /** The library's Notebook tab, opening today's entry. */
  notebook: () => openNotebook(),
  /** A line the library writes into today's entry. */
  note: (args: { what: string; links?: string[] }) => log(args.what, args.links ?? []),
  /** What the lab added for itself; a panel registers it in its own
   * runtime, which has read nothing of the vault itself. */
  custom: (): Promise<Custom> => loadCustom(),
  /** The workbench's CSV buttons for what it has worked out itself. */
  saveCsv: (args: { path: string; what: "sites" | "fragments" | "guides"; csv: string; name: string }) =>
    writeBeside(args.path, args.name, "csv", args.csv).then((out) => {
      toast.show(t("csv.wrote", { name: out }));
      return out;
    }),
  /** The library's New box button. */
  newBox: () => newBox(),
  /** The library's buttons for bringing sequences in. */
  importFile: () => importFromVault(),
  importText: () => importFromText(),
  importTrace: () => importTrace(),
});

// The tools atomd's agent may call. They read the vault the way the panels
// do, and the one that writes says so in the manifest, so the user is asked.
agent.provideTools(molbioTools({
  list: () => listPlasmids(),
  find: (nameOrPath: string) => findPlasmid(nameOrPath),
  annotate: (path: string) => annotateNote(path),
}));

// The workbench reads again when a note changes, and the lab's own tables
// are read again when one of them is what changed.
const OWN_NOTES = /(^|\/)(Enzymes|Features|Colours|Colors)\.md$/;
vault.onChanged((batch) => {
  api.changed();
  if (batch.all || batch.changes.some((c) => OWN_NOTES.test(c.path))) void loadCustom();
});

void loadCustom();

commands.onInvoked((id, context) => {
  const run = async () => {
    switch (id) {
      case "import-file": return importFromVault();
      case "import-text": return importFromText();
      case "export-genbank": return exportAs("genbank", context.path);
      case "export-fasta": return exportAs("fasta", context.path);
      case "annotate": { await annotateNote(context.path); return; }
      case "import-trace": return importTrace();
      case "notebook": return openNotebook();
      case "new-box": return newBox();
      case "fetch-ncbi": return fetchFromNcbi();
      case "fetch-addgene": return fetchFromAddgene();
      case "blast": return blastNote(context.path);
      case "export-svg": return exportSvg(context.path);
      case "export-csv": return exportCsv(context.path);
      case "new-from-template": return fromTemplate();
      case "reload-custom": return reloadCustom();
      case "workbench": return;
      case "library": return;
    }
  };
  run().catch((e: unknown) => toast.show(t("failed", { message: e instanceof Error ? e.message : String(e) })));
});
