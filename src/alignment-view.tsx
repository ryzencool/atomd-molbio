/** @jsxImportSource nsh */
// An ```alignment block: several sequences lined up, a row each, with the
// bases that differ marked and the line they agree on underneath.
import { Canvas, computed, signal, View, type CanvasRenderingContext2D } from "nsh";
import { readFile, resource, queryFiles, t } from "atomd";
import { Column, Row } from "atomd/panel";
import type { BlockProps } from "../atomd/components";
import { msa, type Msa } from "./align";
import { parseAlignmentOptions, type AlignmentOptions, type Source } from "./alignment-block";
import { plasmidIn } from "./sequence-block";
import { alpha, FONT_MONO, ink, Text, type Ink } from "./ui";

const BASE_SIZE = 12;
const CHAR_W = BASE_SIZE * 0.602;
const GROUP_GAP = CHAR_W * 0.7;
const LINE_H = 16;
const PAD = 6;
const NAME_W = 92;

type Block = { from: number; to: number; y: number; h: number };

function gutter(m: Msa): number {
  return NAME_W + String(m.rows[0].length).length * CHAR_W + 10;
}

function basesPerRow(m: Msa, width: number, wrap: number): number {
  if (wrap) return wrap;
  const room = width - gutter(m) - 8;
  const per10 = 10 * CHAR_W + GROUP_GAP;
  return Math.max(10, Math.floor((room + GROUP_GAP) / per10) * 10);
}

const baseX = (m: Msa, i: number) => gutter(m) + i * CHAR_W + Math.floor(i / 10) * GROUP_GAP;

function draw(cx: CanvasRenderingContext2D, m: Msa, o: AlignmentOptions, blocks: Block[], c: Ink) {
  cx.textBaseline = "middle";
  const reference = o.against === "first" ? m.rows[0] : m.consensus.toUpperCase();
  for (const block of blocks) {
    const rows = m.rows.length + (o.consensus ? 1 : 0);
    // Columns where not everything agrees get a wash behind them.
    for (let col = block.from; col < block.to; col++) {
      if (m.agreement[col] >= 1) continue;
      const x = baseX(m, col - block.from);
      cx.fillStyle = alpha(c.danger, 0.1 + 0.12 * (1 - m.agreement[col]));
      cx.fillRect(x - 0.5, block.y, CHAR_W + 1, rows * LINE_H);
    }
    m.rows.forEach((row, r) => {
      const y = block.y + r * LINE_H + LINE_H / 2;
      cx.font = `11px system-ui`;
      cx.textAlign = "left";
      cx.fillStyle = c.muted;
      const name = m.names[r];
      cx.fillText(name.length > 14 ? `${name.slice(0, 13)}\u2026` : name, 2, y);
      // The number of the last base of this row that isn't a gap.
      let counted = 0;
      for (let col = 0; col < block.to; col++) if (row[col] !== "-") counted++;
      cx.font = `${BASE_SIZE - 1}px ${FONT_MONO}`;
      cx.textAlign = "right";
      cx.fillStyle = c.faint;
      cx.fillText(String(counted), gutter(m) - 8, y);

      cx.font = `${BASE_SIZE}px ${FONT_MONO}`;
      cx.textAlign = "left";
      for (let col = block.from; col < block.to; col++) {
        const base = row[col];
        if (!base) break;
        const same = base === reference[col];
        cx.fillStyle = base === "-" ? c.faint : same ? c.muted : c.fg;
        cx.fillText(base, baseX(m, col - block.from), y);
      }
    });
    if (o.consensus) {
      const y = block.y + m.rows.length * LINE_H + LINE_H / 2;
      cx.font = `11px system-ui`;
      cx.textAlign = "left";
      cx.fillStyle = c.faint;
      cx.fillText(t("align.consensus"), 2, y);
      cx.font = `${BASE_SIZE}px ${FONT_MONO}`;
      for (let col = block.from; col < block.to; col++) {
        const base = m.consensus[col];
        if (!base) break;
        cx.fillStyle = base === base.toUpperCase() && base !== "-" ? c.ok : c.faint;
        cx.fillText(base.toUpperCase(), baseX(m, col - block.from), y);
      }
    }
  }
}

/** The bases of one entry of the list: written in the block, or a plasmid's. */
async function basesOf(s: Source, notePath: string): Promise<{ name: string; sequence: string } | { error: string }> {
  const cutTo = (seq: string) => {
    if (!s.range) return seq;
    const [a, b] = s.range;
    const from = Math.max(1, Math.min(a, b));
    const to = Math.min(seq.length, Math.max(a, b));
    return seq.slice(from - 1, to);
  };
  if (s.bases) return { name: s.name, sequence: cutTo(s.bases) };
  const read = async (path: string) => ((await readFile(path)) as { text?: string }).text ?? "";
  const name = s.plasmid ?? s.name;
  const paths: string[] = [];
  if (s.source === ".") paths.push(notePath);
  else if (s.source) paths.push(/\.[a-z]+$/i.test(s.source) ? s.source : `${s.source}.md`);
  else {
    paths.push(notePath);
    const found = await queryFiles({ where: { field: "basename", value: name }, select: ["path"], limit: 2 }) as { rows: { path: string }[] };
    for (const row of found.rows) paths.push(row.path);
  }
  for (const path of paths) {
    let text: string;
    try { text = await read(path); } catch { continue; }
    const found = plasmidIn(text, name, path !== notePath);
    if (found && "plasmid" in found && found.plasmid.sequence) {
      return { name: s.name, sequence: cutTo(found.plasmid.sequence) };
    }
  }
  return { error: t("align.notFound", { name }) };
}

export function AlignmentView(props: BlockProps) {
  const parsed = parseAlignmentOptions(props.source ?? "");
  if (!parsed.ok) return <Text tone="danger" size="sm" text={t("error", { message: parsed.error })} />;
  const o = parsed.options;

  const loaded = resource(async (): Promise<{ sequences: { name: string; sequence: string }[]; error?: string }> => {
    const out: { name: string; sequence: string }[] = [];
    for (const s of o.sequences) {
      const one = await basesOf(s, props.path ?? "");
      if ("error" in one) return { sequences: [], error: one.error };
      out.push(one);
    }
    return { sequences: out };
  });

  const lined = computed<Msa | { trouble: string } | null>(() => {
    const r = loaded();
    if (!r) return null;
    if (r.error) return { trouble: r.error };
    return msa(r.sequences);
  });

  const width = signal(0);
  return (
    <Column gap={6}>
      {() => {
        const m = lined();
        if (!m) return <Text size="sm" tone="muted" text={t("align.working")} />;
        if ("trouble" in m) return <Text size="sm" tone="danger" text={t("error", { message: m.trouble })} />;
        const same = m.agreement.filter((a) => a >= 1).length;
        return (
          <Row gap={8}>
            <Text size="sm" weight="semibold" text={t("align.rows", { count: m.rows.length })} />
            <Text
              size="sm"
              tone="muted"
              text={`${m.rows[0].length.toLocaleString("en-US")} ${t("align.columns")} \u00b7 ${((same / Math.max(1, m.rows[0].length)) * 100).toFixed(1)}% ${t("align.agree")}`}
            />
          </Row>
        );
      }}
      <View style={{ width: "100%" }} onLayout={(e) => width.set(Math.round(e.bounds.size.width))}>
        {() => {
          const m = lined();
          const w = width();
          if (!m || "trouble" in m || !w) return null;
          const per = basesPerRow(m, w, o.wrap);
          const rows = m.rows.length + (o.consensus ? 1 : 0);
          const blocks: Block[] = [];
          let y = PAD;
          for (let from = 0; from < m.rows[0].length; from += per) {
            const h = rows * LINE_H + 8;
            blocks.push({ from, to: Math.min(m.rows[0].length, from + per), y, h });
            y += h;
          }
          const height = y + PAD;
          return (
            <Canvas
              focusable={false}
              testID="molbio-alignment"
              style={{ width: "100%", height }}
              draw={(cx) => draw(cx, m, o, blocks, ink())}
            />
          );
        }}
      </View>
    </Column>
  );
}
