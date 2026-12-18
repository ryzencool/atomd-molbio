// MolBio's background half: the commands that bring sequences into the
// vault and write them back out. The blocks in notes are drawn by the
// components part (`components.tsx`).
import "./atomd/assets";
import {
  confirm, createFile, eachFile, notify, onCommand, onVaultChanged, openFile, pick, prompt,
  readFile, serve, t, writeFile,
} from "atomd";
import { looksLikeFasta, parseFasta, writeFasta } from "./src/fasta";
import { parseGenBank, writeGenBank } from "./src/genbank";
import { goodRange, parseAb1 } from "./src/ab1";
import { annotate, newFeatures } from "./src/library";
import { addFeatures, freeName, plasmidNote } from "./src/note";
import { parsePlasmid, type Plasmid } from "./src/plasmid";
import type { Pair } from "./src/primer";
import { plasmidBlocks, plasmidBlockSpans, replaceBlock } from "./src/sequence-block";

const SEQUENCE_EXTS = ["gb", "gbk", "genbank", "ape", "fa", "fasta", "fna", "fsa", "seq", "txt"];
const FOLDER = "Plasmids";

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
  for await (const row of eachFile({ where: { field: "folder", value: folder }, select: ["basename"], limit: 2000 })) {
    if (row.basename) taken.add(row.basename.toLowerCase());
  }
  return taken;
}

/** Writes a note for each plasmid and opens the first. */
async function saveImported(records: Imported[], from?: string): Promise<void> {
  const taken = await namesIn(FOLDER);
  const made: string[] = [];
  for (const r of records) {
    const name = freeName(r.plasmid.name, taken);
    taken.add(name.toLowerCase());
    const path = `${FOLDER}/${name}.md`;
    await createFile(path, { text: plasmidNote({ ...r.plasmid, name }, { ...r, from }) });
    made.push(path);
  }
  if (!made.length) return;
  await openFile(made[0]);
  notify(made.length === 1 ? t("import.made", { name: made[0] }) : t("import.madeMany", { count: made.length }));
}

async function importFromVault(): Promise<void> {
  const items: { id: string; label: string; detail?: string }[] = [];
  for await (const row of eachFile({ select: ["path", "name", "ext", "folder"], limit: 5000 })) {
    if (row.ext && SEQUENCE_EXTS.includes(row.ext)) items.push({ id: row.path, label: row.name ?? row.path, detail: row.folder || undefined });
  }
  if (!items.length) { notify(t("import.noFiles")); return; }
  const path = await pick(items, { title: t("import.pickTitle"), placeholder: t("import.pickPlaceholder") });
  if (!path) return;
  const file = await readFile(path) as { text?: string };
  const text = file.text ?? "";
  const base = (path.split("/").pop() ?? path).replace(/\.[^.]+$/, "");
  const read = readSequenceText(text, base);
  if ("error" in read) { notify(t("import.failed", { message: read.error })); return; }
  await saveImported(read, path);
}

async function importFromText(): Promise<void> {
  const text = await prompt(t("import.pasteTitle"), {
    placeholder: t("import.pastePlaceholder"),
    multiline: true,
    confirmLabel: t("import.pasteConfirm"),
  }) as string | null;
  if (!text || !text.trim()) return;
  const read = readSequenceText(text, t("import.pastedName"));
  if ("error" in read) { notify(t("import.failed", { message: read.error })); return; }
  await saveImported(read);
}

/** Looks the note's plasmid up in the feature library and writes what it
 * finds into the block, once the user has seen the list. */
async function annotateNote(path: string | null): Promise<number> {
  if (!path || !path.endsWith(".md")) { notify(t("export.noNote")); return 0; }
  const file = await readFile(path) as { text?: string };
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
    const fresh = newFeatures(annotate(p.sequence!, p.topology), p.features, p.length);
    if (!fresh.length) continue;
    const list = fresh.slice(0, 12).map((f) => `${f.name} ${f.start.toLocaleString("en-US")}\u2013${f.end.toLocaleString("en-US")}`);
    if (fresh.length > list.length) list.push(t("annotate.more", { count: fresh.length - list.length }));
    const ok = await confirm(t("annotate.title", { name: p.name, count: fresh.length }), {
      message: list.join("\n"),
      confirmLabel: t("annotate.confirm"),
    });
    if (!ok) continue;
    out = replaceBlock(out, span, addFeatures(span.body, fresh.map(({ partial: _partial, ...f }) => f)));
    added += fresh.length;
  }
  if (!added) { notify(t("annotate.nothing")); return 0; }
  await writeFile(path, { text: out });
  notify(t("annotate.added", { count: added }));
  return added;
}

/** Writes a primer pair into the note as a table under `## Primers`,
 * after any table already there. */
async function savePrimers(path: string, target: string, pair: Pair): Promise<void> {
  const file = await readFile(path) as { text?: string };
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
  await writeFile(path, { text: out.join("\n") });
  notify(t("primers.saved", { name: target }));
}

/** Reads an .ab1 trace in the vault into a note: the read it called, and a
 * block that draws its chromatogram. */
async function importTrace(): Promise<void> {
  const items: { id: string; label: string; detail?: string }[] = [];
  for await (const row of eachFile({ select: ["path", "name", "ext", "folder"], limit: 5000 })) {
    if (row.ext && ["ab1", "abi", "fsa"].includes(row.ext)) {
      items.push({ id: row.path, label: row.name ?? row.path, detail: row.folder || undefined });
    }
  }
  if (!items.length) { notify(t("trace.noTraces")); return; }
  const path = await pick(items, { title: t("trace.pickTitle"), placeholder: t("import.pickPlaceholder") });
  if (!path) return;
  let data = "";
  try {
    data = ((await readFile(path, "base64")) as { data?: string }).data ?? "";
  } catch {
    notify(t("trace.noFile", { path }));
    return;
  }
  const trace = parseAb1(data);
  if ("error" in trace) { notify(t("import.failed", { message: trace.error })); return; }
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
  await createFile(out, { text });
  await openFile(out);
  notify(t("import.made", { name: out }));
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
  await createFile(path, { text: plasmidNote(plasmid, { definition: t("clone.madeBy", { name }) }) });
  await openFile(path);
  notify(t("clone.saved", { name: free }));
  return path;
}

/** The plasmid of the note at `path`: its only one, or the one picked. */
async function plasmidOf(path: string | null): Promise<Plasmid | null> {
  if (!path || !path.endsWith(".md")) { notify(t("export.noNote")); return null; }
  const file = await readFile(path) as { text?: string };
  const parsed = plasmidBlocks(file.text ?? "").map(parsePlasmid);
  const ok = parsed.flatMap((p) => (p.ok ? [p.plasmid] : []));
  if (!ok.length) {
    const bad = parsed.find((p) => !p.ok);
    notify(bad && !bad.ok ? t("export.badBlock", { message: bad.errors[0] }) : t("export.noPlasmid"));
    return null;
  }
  if (ok.length === 1) return ok[0];
  const id = await pick(ok.map((p, i) => ({ id: String(i), label: p.name, detail: `${p.length} bp` })), { title: t("export.pickTitle") });
  return id == null ? null : ok[Number(id)];
}

async function exportAs(kind: "genbank" | "fasta", path: string | null): Promise<void> {
  const p = await plasmidOf(path);
  if (!p) return;
  if (kind === "fasta" && !p.sequence) { notify(t("export.noSequence", { name: p.name })); return; }
  const folder = (path ?? "").split("/").slice(0, -1).join("/");
  const ext = kind === "genbank" ? "gb" : "fasta";
  const taken = await namesIn(folder);
  const name = freeName(p.name, new Set([...taken].filter((n) => n.endsWith(`.${ext}`))));
  const out = `${folder ? `${folder}/` : ""}${name}.${ext}`;
  const text = kind === "genbank" ? writeGenBank(p) : writeFasta(p);
  try {
    await createFile(out, { text });
  } catch {
    await writeFile(out, { text });
  }
  notify(t("export.wrote", { name: out }));
}

/** What the workbench asks for: the plasmids in the vault, and one of them
 * read and parsed (its note's path and the name identify it). */
export const api = serve({
  /** Every note holding a plasmid block, by name; the index's rows alone,
   * so a vault of many notes doesn't read them all. */
  plasmids: async (): Promise<{ path: string; name: string; length: number | null }[]> => {
    const out: { path: string; name: string; length: number | null }[] = [];
    for await (const row of eachFile({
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
  },
  /** The plasmids in a note, parsed; `error` when one doesn't read. */
  read: async (path: string): Promise<{ plasmids: Plasmid[]; error?: string }> => {
    const file = await readFile(path) as { text?: string };
    const parsed = plasmidBlocks(file.text ?? "").map(parsePlasmid);
    const ok = parsed.flatMap((r) => (r.ok ? [r.plasmid] : []));
    const bad = parsed.find((r) => !r.ok);
    return { plasmids: ok, error: !ok.length && bad && !bad.ok ? bad.errors[0] : undefined };
  },
  open: (path: string) => openFile(path),
  /** The workbench's Annotate button; how many features were written. */
  annotate: (path: string) => annotateNote(path),
  /** The workbench's Save button on a primer pair. */
  savePrimers: (args: { path: string; target: string; pair: Pair }) => savePrimers(args.path, args.target, args.pair),
  /** The workbench's Clone tab, writing what a reaction made. */
  saveProduct: (args: { name: string; sequence: string; circular: boolean }) =>
    saveProduct(args.name, args.sequence, args.circular),
});

// The workbench reads again when a note changes.
onVaultChanged(() => api.changed());

onCommand((id, context) => {
  const run = async () => {
    switch (id) {
      case "import-file": return importFromVault();
      case "import-text": return importFromText();
      case "export-genbank": return exportAs("genbank", context.path);
      case "export-fasta": return exportAs("fasta", context.path);
      case "annotate": { await annotateNote(context.path); return; }
      case "import-trace": return importTrace();
      case "workbench": return;
    }
  };
  run().catch((e: unknown) => notify(t("failed", { message: e instanceof Error ? e.message : String(e) })));
});
