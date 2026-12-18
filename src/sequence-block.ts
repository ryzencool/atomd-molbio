// A ```sequence block: which plasmid it shows and how. The plasmid is
// another block's: `plasmid` names it (a note's name or the plasmid's own),
// `source` gives its note's path when the name isn't enough.
import { parsePlasmid, type Plasmid } from "./plasmid";
import { parseYaml, type Yaml } from "./yaml";
import { readChoice } from "./enzymes";
import type { Frame } from "./seq";

export type Translation = Frame | "3forward" | "6frame" | null;

export type SequenceOptions = {
  plasmid: string;
  /** Bases written in the block itself, in place of a plasmid's. */
  bases: string | null;
  source: string | null;
  range: [number, number] | null;
  wrap: number | null;
  features: boolean;
  translation: Translation;
  complement: boolean;
  gc: boolean;
  gcWindow: number;
  orfs: boolean;
  /** "MCS", "all" or enzyme names: drawn once enzymes are in. */
  restriction: "MCS" | "all" | string[] | null;
};

export function frames(t: Translation): Frame[] {
  if (t === "3forward") return [1, 2, 3];
  if (t === "6frame") return [1, 2, 3, -1, -2, -3];
  return t == null ? [] : [t];
}

const yes = (v: Yaml | undefined, fallback: boolean) =>
  v == null ? fallback : v === true || v === "true" || v === "yes";

const DEFAULTS = {
  source: null, range: null, wrap: null, features: true, translation: null,
  complement: true, gc: false, gcWindow: 10, orfs: false, restriction: null,
} as const;

export function parseSequenceOptions(source: string): { ok: true; options: SequenceOptions } | { ok: false; error: string } {
  // Bases alone (a FASTA body, with or without its > line): shown as they are.
  const body = source.replace(/^>.*$/m, "");
  if (/^[\sACGTURYSWKMBDHVN\d]+$/i.test(body) && /[ACGTU]{8}/i.test(body.replace(/[\s\d]/g, ""))) {
    const header = /^>\s*(.*)$/m.exec(source)?.[1].trim();
    return { ok: true, options: { ...DEFAULTS, plasmid: header || "", bases: body.replace(/[\s\d]/g, "").toUpperCase().replace(/U/g, "T") } };
  }
  let raw: Yaml;
  try {
    raw = parseYaml(source);
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : String(e) };
  }
  if (raw == null || typeof raw !== "object" || Array.isArray(raw)) {
    return { ok: false, error: "write it as YAML key: value pairs, with plasmid: <name>" };
  }
  const plasmid = raw.plasmid == null ? "" : String(raw.plasmid).trim();
  if (!plasmid) return { ok: false, error: `"plasmid" names the plasmid to show` };
  const link = raw.source == null ? null : String(raw.source).trim().replace(/^\[\[|\]\]$/g, "").split("|")[0];

  let range: [number, number] | null = null;
  if (raw.range != null) {
    const m = /^(\d+)\s*(?:\.\.|[-–—])\s*(\d+)$/.exec(String(raw.range).trim());
    if (!m) return { ok: false, error: `"range" is start..end, as 396..454` };
    range = [Number(m[1]), Number(m[2])];
  }
  const wrapN = raw.wrap == null ? NaN : Number(raw.wrap);
  const gcW = raw.gcWindow == null ? 10 : Number(raw.gcWindow);

  let translation: Translation = null;
  if (raw.translation != null && raw.translation !== false) {
    const s = String(raw.translation).trim();
    if (s === "3forward" || s === "6frame") translation = s;
    else {
      const n = Number(s.replace(/^\+/, ""));
      if ([1, 2, 3, -1, -2, -3].includes(n)) translation = n as Frame;
      else if (raw.translation === true) translation = 1;
      else return { ok: false, error: `"translation" is +1, +2, +3, -1, -2, -3, 3forward or 6frame` };
    }
  }

  const restriction = readChoice(raw.restriction);

  return {
    ok: true,
    options: {
      plasmid,
      bases: null,
      source: link || null,
      range,
      wrap: Number.isInteger(wrapN) && wrapN >= 10 ? wrapN : null,
      features: yes(raw.features, true),
      translation,
      complement: yes(raw.complement, true),
      gc: yes(raw.gc, false),
      gcWindow: Number.isFinite(gcW) ? Math.max(3, Math.min(50, Math.round(gcW))) : 10,
      orfs: yes(raw.orfs, false),
      restriction,
    },
  };
}

/** The ```plasmid blocks' bodies in a note's text. */
export function plasmidBlocks(text: string): string[] {
  return plasmidBlockSpans(text).map((b) => b.body);
}

/** A ```plasmid block: its body, and the lines the body spans, so a block
 * can be written back where it was. `to` is the line after the body. */
export type BlockSpan = { body: string; indent: string; from: number; to: number };

export function plasmidBlockSpans(text: string): BlockSpan[] {
  return blockSpans(text, "plasmid");
}

/** The fenced blocks of one language in a note's text. */
export function blockSpans(text: string, language: string): BlockSpan[] {
  const out: BlockSpan[] = [];
  const lines = text.split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    const m = new RegExp(`^(\\s*)(\`{3,}|~{3,})\\s*${language}\\s*$`).exec(lines[i]);
    if (!m) continue;
    const fence = m[2];
    const body: string[] = [];
    let j = i + 1;
    for (; j < lines.length; j++) {
      const t = lines[j].trim();
      if (t.startsWith(fence[0].repeat(fence.length)) && t.replace(new RegExp(`^\\${fence[0]}+`), "") === "") break;
      body.push(lines[j].slice(Math.min(m[1].length, lines[j].length - lines[j].trimStart().length)));
    }
    out.push({ body: body.join("\n"), indent: m[1], from: i + 1, to: j });
    i = j;
  }
  return out;
}

/** The note's text with the block starting at `from` replaced by `body`. */
export function replaceBlock(text: string, span: BlockSpan, body: string): string {
  const lines = text.split(/\r?\n/);
  const written = body.split("\n").map((l) => (l ? span.indent + l : l));
  lines.splice(span.from, span.to - span.from, ...written);
  return lines.join("\n");
}

/** The plasmid in `text` called `name`, else its only one; why not, when none fits. */
export function plasmidIn(text: string, name: string, byNote: boolean): { plasmid: Plasmid } | { error: string } | null {
  const parsed = plasmidBlocks(text).map(parsePlasmid);
  const ok = parsed.flatMap((p) => (p.ok ? [p.plasmid] : []));
  const named = ok.find((p) => p.name.toLowerCase() === name.toLowerCase());
  if (named) return { plasmid: named };
  if (byNote && ok.length === 1) return { plasmid: ok[0] };
  if (byNote && !parsed.length) return { error: `the note has no plasmid block` };
  if (byNote) {
    const bad = parsed.find((p) => !p.ok);
    if (bad && !bad.ok) return { error: bad.errors[0] };
  }
  return null;
}
