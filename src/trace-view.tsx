/** @jsxImportSource nsh */
// A ```trace block: a Sanger chromatogram from an .ab1 file in the vault,
// the called bases over the peaks they came from. With `plasmid:` the read
// is lined up against it and the bases that disagree are marked.
import { Canvas, computed, signal, View, type CanvasRenderingContext2D } from "nsh";
import { readFile, resource, queryFiles, t } from "atomd";
import { Column, Row } from "atomd/panel";
import type { BlockProps } from "../atomd/components";
import { goodRange, parseAb1, type Trace } from "./ab1";
import { mapRead } from "./align";
import { parseYaml, type Yaml } from "./yaml";
import { plasmidIn } from "./sequence-block";
import { alpha, FONT_MONO, ink, Text, type Ink } from "./ui";

const ROW_H = 92;
const CALL_H = 16;
const PAD = 6;
const BASES_PER_ROW = 40;

const COLOURS = { A: "#1a9850", C: "#2b6cb0", G: "#1a202c", T: "#c53030" }; // atomd-allow-color: the four bases as a sequencer draws them
const DARK = { A: "#4ade80", C: "#63b3ed", G: "#e2e8f0", T: "#fc8181" }; // atomd-allow-color

type Options = {
  file: string;
  range: [number, number] | null;
  plasmid: string | null;
  source: string | null;
  /** Cut the read back to the stretch worth reading. */
  trim: boolean;
};

export function parseTraceOptions(source: string): { ok: true; options: Options } | { ok: false; error: string } {
  let raw: Yaml;
  try {
    raw = parseYaml(source);
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : String(e) };
  }
  if (raw == null || typeof raw !== "object" || Array.isArray(raw)) {
    return { ok: false, error: "write it as YAML, with file: the trace's path" };
  }
  const file = raw.file == null ? "" : String(raw.file).trim().replace(/^\[\[|\]\]$/g, "").split("|")[0];
  if (!file) return { ok: false, error: `"file" is the path of an .ab1 trace` };
  let range: [number, number] | null = null;
  if (raw.range != null) {
    const m = /^(\d+)\s*(?:\.\.|[-–—])\s*(\d+)$/.exec(String(raw.range).trim());
    if (!m) return { ok: false, error: `"range" is start..end, in called bases` };
    range = [Number(m[1]), Number(m[2])];
  }
  return {
    ok: true,
    options: {
      file,
      range,
      plasmid: raw.plasmid == null ? null : String(raw.plasmid).trim(),
      source: raw.source == null ? null : String(raw.source).trim().replace(/^\[\[|\]\]$/g, "").split("|")[0],
      trim: raw.trim === true || raw.trim === "true",
    },
  };
}

type Model = {
  trace: Trace;
  /** Which calls are shown, 1-based and inclusive. */
  from: number;
  to: number;
  /** The template base each call sits against, `` when there is none. */
  against: string;
};

function sampleRange(m: Model, a: number, b: number): [number, number] {
  const peaks = m.trace.peaks;
  const before = peaks[a - 2] ?? peaks[a - 1] ?? 0;
  const after = peaks[b] ?? peaks[b - 1] ?? (peaks[peaks.length - 1] ?? 0);
  return [Math.max(0, before), Math.max(before + 1, after)];
}

function draw(cx: CanvasRenderingContext2D, m: Model, rows: { a: number; b: number; y: number }[], width: number, c: Ink) {
  const colours = c.dark ? DARK : COLOURS;
  const left = 34;
  const right = width - 8;
  const span = Math.max(1, right - left);
  cx.textBaseline = "middle";

  for (const row of rows) {
    const [s0, s1] = sampleRange(m, row.a, row.b);
    const x = (sample: number) => left + ((sample - s0) / Math.max(1, s1 - s0)) * span;
    const floor = row.y + ROW_H - 10;
    const height = ROW_H - CALL_H - 16;

    // The strongest sample in this stretch sets the height of the curves.
    let peak = 1;
    for (const base of ["A", "C", "G", "T"] as const) {
      const channel = m.trace.channels[base];
      for (let i = s0; i <= s1 && i < channel.length; i++) if (channel[i] > peak) peak = channel[i];
    }

    for (const base of ["A", "C", "G", "T"] as const) {
      const channel = m.trace.channels[base];
      if (!channel.length) continue;
      cx.strokeStyle = colours[base];
      cx.lineWidth = 1;
      cx.beginPath();
      let started = false;
      for (let i = s0; i <= s1 && i < channel.length; i++) {
        const y = floor - (channel[i] / peak) * height;
        if (started) cx.lineTo(x(i), y);
        else { cx.moveTo(x(i), y); started = true; }
      }
      cx.stroke();
    }

    // The calls, over the peak each came from.
    cx.font = `${CALL_H - 4}px ${FONT_MONO}`;
    cx.textAlign = "center";
    for (let i = row.a; i <= row.b; i++) {
      const base = m.trace.bases[i - 1];
      if (!base) break;
      const at = x(m.trace.peaks[i - 1] ?? s0);
      const quality = m.trace.quality[i - 1] ?? 0;
      if (quality && quality < 20) {
        cx.fillStyle = alpha(c.danger, 0.12);
        cx.fillRect(at - 4, row.y + 2, 8, ROW_H - 12);
      }
      const other = m.against[i - 1];
      const differs = other && other !== "-" && other !== base;
      if (differs) {
        cx.fillStyle = alpha(c.danger, 0.3);
        cx.fillRect(at - 5, row.y + 1, 10, CALL_H);
      }
      cx.fillStyle = colours[base as "A"] ?? c.muted;
      cx.fillText(base, at, row.y + CALL_H / 2 + 1);
    }

    // The number of the first call of the row.
    cx.font = `10px system-ui`;
    cx.textAlign = "right";
    cx.fillStyle = c.faint;
    cx.fillText(String(row.a), left - 6, row.y + CALL_H / 2 + 1);
  }
}

/** The plasmid a block names, when it names one. */
async function templateOf(o: Options, notePath: string): Promise<string> {
  if (!o.plasmid) return "";
  const read = async (path: string) => ((await readFile(path)) as { text?: string }).text ?? "";
  const paths = o.source === "." ? [notePath] : o.source ? [/\.[a-z]+$/i.test(o.source) ? o.source : `${o.source}.md`] : [notePath];
  if (!o.source) {
    const found = await queryFiles({ where: { field: "basename", value: o.plasmid }, select: ["path"], limit: 2 }) as { rows: { path: string }[] };
    for (const row of found.rows) paths.push(row.path);
  }
  for (const path of paths) {
    let text: string;
    try { text = await read(path); } catch { continue; }
    const found = plasmidIn(text, o.plasmid, path !== notePath);
    if (found && "plasmid" in found && found.plasmid.sequence) return found.plasmid.sequence;
  }
  return "";
}

export function TraceView(props: BlockProps) {
  const parsed = parseTraceOptions(props.source ?? "");
  if (!parsed.ok) return <Text tone="danger" size="sm" text={t("error", { message: parsed.error })} />;
  const o = parsed.options;

  const loaded = resource(async (): Promise<{ model?: Model; error?: string }> => {
    let data: string;
    try {
      const file = await readFile(o.file, "base64") as { data?: string };
      data = file.data ?? "";
    } catch {
      return { error: t("trace.noFile", { path: o.file }) };
    }
    const trace = parseAb1(data);
    if ("error" in trace) return { error: trace.error };

    let from = 1;
    let to = trace.bases.length;
    if (o.trim && trace.quality.length) {
      const [a, b] = goodRange(trace.quality);
      if (b >= a) { from = a; to = b; }
    }
    if (o.range) {
      from = Math.max(from, Math.min(o.range[0], o.range[1]));
      to = Math.min(to, Math.max(o.range[0], o.range[1]));
    }
    if (to < from) return { error: t("trace.nothingToShow") };

    let against = "";
    const template = await templateOf(o, props.path ?? "");
    if (template) {
      const hit = mapRead(trace.bases.slice(from - 1, to), template);
      if (!("trouble" in hit)) {
        // Walk the two rows of the alignment and note what each call met.
        let at = from;
        let out = " ".repeat(from - 1);
        for (let i = 0; i < hit.alignment.b.length; i++) {
          const call = hit.alignment.b[i];
          if (call === "-") continue;
          out += hit.alignment.a[i];
          at++;
        }
        void at;
        against = out;
      }
    }
    return { model: { trace, from, to, against } };
  });

  const width = signal(0);
  return (
    <Column gap={6}>
      {() => {
        const r = loaded();
        if (!r) return <Text size="sm" tone="muted" text={t("trace.reading")} />;
        if (r.error || !r.model) return <Text size="sm" tone="danger" text={t("error", { message: r.error ?? "" })} />;
        const m = r.model;
        const shown = m.to - m.from + 1;
        let same = 0, compared = 0;
        for (let i = m.from; i <= m.to; i++) {
          const other = m.against[i - 1];
          if (!other || other === " " || other === "-") continue;
          compared++;
          if (other === m.trace.bases[i - 1]) same++;
        }
        return (
          <Row gap={8}>
            <Text size="sm" weight="semibold" text={m.trace.sample ?? o.file.split("/").pop() ?? o.file} />
            <Text
              size="sm"
              tone="muted"
              text={[
                t("trace.calls", { count: shown }),
                m.from > 1 || m.to < m.trace.bases.length ? `${m.from}\u2013${m.to}` : null,
                compared ? `${((same / compared) * 100).toFixed(1)}% ${t("trace.match")}` : null,
              ].filter(Boolean).join(" \u00b7 ")}
            />
          </Row>
        );
      }}
      <View style={{ width: "100%" }} onLayout={(e) => width.set(Math.round(e.bounds.size.width))}>
        {() => {
          const r = loaded();
          const w = width();
          if (!r?.model || !w) return null;
          const m = r.model;
          const rows: { a: number; b: number; y: number }[] = [];
          let y = PAD;
          for (let a = m.from; a <= m.to; a += BASES_PER_ROW) {
            rows.push({ a, b: Math.min(m.to, a + BASES_PER_ROW - 1), y });
            y += ROW_H;
          }
          return (
            <Canvas
              focusable={false}
              testID="molbio-trace"
              style={{ width: "100%", height: y + PAD }}
              draw={(cx) => draw(cx, m, rows, w, ink())}
            />
          );
        }}
      </View>
    </Column>
  );
}
