// A small YAML reader for plasmid blocks: block maps and lists, flow maps
// and lists (`{ name: GFP, start: 100 }`, `[a, b]`), quoted and plain
// scalars, `|` / `>` block scalars and comments. Anchors, tags and
// multi-document streams are not YAML a plasmid block uses.

export type Yaml = null | boolean | number | string | Yaml[] | { [key: string]: Yaml };

export class YamlError extends Error {
  readonly line: number;
  constructor(message: string, line: number) {
    super(`line ${line}: ${message}`);
    this.line = line;
  }
}

type Line = { indent: number; text: string; no: number };

export function parseYaml(source: string): Yaml {
  const raw = source.replace(/\r\n?/g, "\n").split("\n");
  const lines: Line[] = [];
  raw.forEach((text, i) => {
    if (/^\s*(#.*)?$/.test(text)) {
      lines.push({ indent: -1, text: "", no: i + 1 });
      return;
    }
    if (/^\t/.test(text)) throw new YamlError("tabs can't indent YAML", i + 1);
    const indent = text.length - text.trimStart().length;
    lines.push({ indent, text: text.slice(indent), no: i + 1 });
  });
  const r = new Reader(lines);
  r.skipBlank();
  if (r.done()) return null;
  const value = r.block(r.peek().indent);
  r.skipBlank();
  if (!r.done()) throw new YamlError("unexpected indentation", r.peek().no);
  return value;
}

class Reader {
  i = 0;
  readonly lines: Line[];
  constructor(lines: Line[]) { this.lines = lines; }
  done() { return this.i >= this.lines.length; }
  peek() { return this.lines[this.i]; }
  skipBlank() { while (!this.done() && this.peek().indent < 0) this.i++; }

  block(indent: number): Yaml {
    this.skipBlank();
    const first = this.peek();
    if (first.text === "-" || first.text.startsWith("- ")) return this.list(indent);
    if (keyOf(first.text)) return this.map(indent);
    this.i++;
    return scalarOrFlow(first.text, first.no);
  }

  list(indent: number): Yaml[] {
    const out: Yaml[] = [];
    for (;;) {
      this.skipBlank();
      if (this.done()) break;
      const line = this.peek();
      if (line.indent < indent) break;
      if (line.indent > indent) throw new YamlError("unexpected indentation", line.no);
      if (!(line.text === "-" || line.text.startsWith("- "))) break;
      const rest = line.text.slice(1).trimStart();
      if (!rest) {
        this.i++;
        this.skipBlank();
        out.push(!this.done() && this.peek().indent > indent ? this.block(this.peek().indent) : null);
        continue;
      }
      // `- key: value` opens a map whose keys sit where `key` does.
      const inner = indent + (line.text.length - rest.length);
      if (keyOf(rest) && !/^[[{"']/.test(rest)) {
        this.lines[this.i] = { indent: inner, text: rest, no: line.no };
        out.push(this.map(inner));
      } else {
        this.i++;
        out.push(scalarOrFlow(rest, line.no));
      }
    }
    return out;
  }

  map(indent: number): { [key: string]: Yaml } {
    const out: { [key: string]: Yaml } = {};
    for (;;) {
      this.skipBlank();
      if (this.done()) break;
      const line = this.peek();
      if (line.indent < indent) break;
      if (line.indent > indent) throw new YamlError("unexpected indentation", line.no);
      const kv = keyOf(line.text);
      if (!kv) break;
      const [key, rest] = kv;
      if (key in out) throw new YamlError(`"${key}" appears twice`, line.no);
      this.i++;
      const value = stripComment(rest).trim();
      if (value === "|" || value === ">" || /^[|>][+-]?$/.test(value)) {
        out[key] = this.blockScalar(indent, value[0] === ">");
      } else if (value) {
        out[key] = scalarOrFlow(value, line.no);
      } else {
        this.skipBlank();
        const next = this.done() ? null : this.peek();
        if (next && (next.indent > indent || (next.indent === indent && (next.text === "-" || next.text.startsWith("- "))))) {
          out[key] = this.block(next.indent);
        } else {
          out[key] = null;
        }
      }
    }
    return out;
  }

  blockScalar(parent: number, folded: boolean): string {
    const parts: string[] = [];
    let indent = -1;
    while (!this.done()) {
      const line = this.peek();
      if (line.indent >= 0 && line.indent <= parent) break;
      this.i++;
      if (line.indent < 0) { parts.push(""); continue; }
      if (indent < 0) indent = line.indent;
      parts.push(" ".repeat(Math.max(0, line.indent - indent)) + line.text);
    }
    while (parts.length && !parts[parts.length - 1]) parts.pop();
    return folded ? parts.join(" ") + "\n" : parts.join("\n") + "\n";
  }
}

/** `key: rest` when the line is a map entry. */
function keyOf(text: string): [string, string] | null {
  if (text[0] === '"' || text[0] === "'") {
    const q = text[0];
    const end = text.indexOf(q, 1);
    if (end > 0 && text[end + 1] === ":" && (text.length === end + 2 || /\s/.test(text[end + 2]))) {
      return [text.slice(1, end), text.slice(end + 2)];
    }
    return null;
  }
  const m = /^([^\s#{}[\],][^:#]*?)\s*:(?:\s+|$)(.*)$/.exec(text);
  return m ? [m[1], m[2]] : null;
}

function stripComment(text: string): string {
  let q = "";
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c === q) q = ""; continue; }
    if (c === '"' || c === "'") q = c;
    else if (c === "#" && (i === 0 || /\s/.test(text[i - 1]))) return text.slice(0, i);
  }
  return text;
}

function scalarOrFlow(text: string, no: number): Yaml {
  const t = stripComment(text).trim();
  if (t[0] === "{" || t[0] === "[") {
    const p = new Flow(t, no);
    const v = p.value();
    p.ws();
    if (p.i < t.length) throw new YamlError(`unexpected "${t.slice(p.i, p.i + 8)}"`, no);
    return v;
  }
  return scalar(t, no);
}

function scalar(t: string, no: number): Yaml {
  if (t[0] === '"') {
    try { return JSON.parse(t) as string; } catch { throw new YamlError(`bad quoted string ${t}`, no); }
  }
  if (t[0] === "'") {
    if (!t.endsWith("'") || t.length < 2) throw new YamlError(`bad quoted string ${t}`, no);
    return t.slice(1, -1).replace(/''/g, "'");
  }
  if (t === "" || t === "~" || t === "null") return null;
  if (t === "true") return true;
  if (t === "false") return false;
  if (/^[-+]?\d+$/.test(t)) return Number(t);
  if (/^[-+]?(\d+\.\d*|\.\d+|\d+)([eE][-+]?\d+)?$/.test(t)) return Number(t);
  return t;
}

class Flow {
  i = 0;
  readonly s: string;
  readonly no: number;
  constructor(s: string, no: number) { this.s = s; this.no = no; }
  ws() { while (this.i < this.s.length && /\s/.test(this.s[this.i])) this.i++; }
  fail(what: string): never { throw new YamlError(what, this.no); }

  value(): Yaml {
    this.ws();
    const c = this.s[this.i];
    if (c === "{") return this.map();
    if (c === "[") return this.list();
    if (c === '"' || c === "'") return this.quoted();
    return this.plain();
  }

  quoted(): string {
    const q = this.s[this.i];
    let j = this.i + 1;
    for (; j < this.s.length; j++) {
      if (this.s[j] === "\\" && q === '"') { j++; continue; }
      if (this.s[j] === q) {
        if (q === "'" && this.s[j + 1] === "'") { j++; continue; }
        break;
      }
    }
    if (j >= this.s.length) this.fail("a quoted string isn't closed");
    const text = this.s.slice(this.i, j + 1);
    this.i = j + 1;
    return scalar(text, this.no) as string;
  }

  plain(): Yaml {
    const start = this.i;
    while (this.i < this.s.length && !",]}".includes(this.s[this.i])) {
      if (this.s[this.i] === ":" && /[\s,\]}]/.test(this.s[this.i + 1] ?? " ")) break;
      this.i++;
    }
    return scalar(this.s.slice(start, this.i).trim(), this.no);
  }

  list(): Yaml[] {
    this.i++;
    const out: Yaml[] = [];
    for (;;) {
      this.ws();
      if (this.s[this.i] === "]") { this.i++; return out; }
      out.push(this.value());
      this.ws();
      if (this.s[this.i] === ",") { this.i++; continue; }
      if (this.s[this.i] === "]") { this.i++; return out; }
      this.fail("missing , or ] in a list");
    }
  }

  map(): { [key: string]: Yaml } {
    this.i++;
    const out: { [key: string]: Yaml } = {};
    for (;;) {
      this.ws();
      if (this.s[this.i] === "}") { this.i++; return out; }
      const key = this.s[this.i] === '"' || this.s[this.i] === "'" ? this.quoted() : this.key();
      this.ws();
      if (this.s[this.i] !== ":") this.fail(`missing : after "${key}"`);
      this.i++;
      this.ws();
      out[key] = this.s[this.i] === "," || this.s[this.i] === "}" ? null : this.value();
      this.ws();
      if (this.s[this.i] === ",") { this.i++; continue; }
      if (this.s[this.i] === "}") { this.i++; return out; }
      this.fail("missing , or } in a map");
    }
  }

  key(): string {
    const start = this.i;
    while (this.i < this.s.length && this.s[this.i] !== ":" && this.s[this.i] !== "," && this.s[this.i] !== "}") this.i++;
    return this.s.slice(start, this.i).trim();
  }
}
