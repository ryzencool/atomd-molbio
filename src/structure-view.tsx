/** @jsxImportSource nsh */
// A ```structure block: a protein's backbone from a PDB file in the vault,
// drawn as a depth-shaded trace you can turn by dragging. atomd has no 3D
// to draw into, so this is a flat projection — near parts drawn heavier and
// lighter than far ones, and the whole thing turns under the pointer.
import { Canvas, computed, signal, View, type CanvasRenderingContext2D } from "nsh";
import { readFile, resource, t } from "atomd";
import { Column, Row } from "atomd/panel";
import type { BlockProps } from "../atomd/components";
import { parsePdb, project, strands, summary, type Structure } from "./pdb";
import { parseYaml, type Yaml } from "./yaml";
import { alpha, ink, Text, type Ink } from "./ui";

// atomd-allow-color: a structure's own conventions, which no theme should
// repaint — helices warm, sheets cool, coil quiet.
const FOLD = { helix: "#e5484d", sheet: "#f5a524", coil: "#8b8d98" }; // atomd-allow-color
const CHAIN_COLORS = ["#0091ff", "#30a46c", "#8e4ec6", "#f76b15", "#12a594", "#e93d82"]; // atomd-allow-color

type Options = {
  file: string;
  /** Which chains to draw; all of them when empty. */
  chains: string[];
  /** What the colour says: the fold, the chain, or where along the chain. */
  color: "fold" | "chain" | "rainbow";
  height: number;
  zoom: number;
};

function readOptions(source: string): { ok: true; options: Options } | { ok: false; error: string } {
  let raw: Yaml;
  try {
    raw = parseYaml(source);
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : String(e) };
  }
  if (raw == null || typeof raw !== "object" || Array.isArray(raw)) {
    return { ok: false, error: "write it as YAML, with a file: line" };
  }
  const file = raw.file ?? raw.path ?? raw.structure;
  if (file == null || !String(file).trim()) return { ok: false, error: `name the PDB file with "file:"` };
  const colorRaw = String(raw.color ?? raw.colour ?? "fold").trim().toLowerCase();
  if (!["fold", "chain", "rainbow"].includes(colorRaw)) {
    return { ok: false, error: `"color" is fold, chain or rainbow` };
  }
  const chains = raw.chains == null
    ? (raw.chain == null ? [] : [String(raw.chain).trim()])
    : Array.isArray(raw.chains) ? raw.chains.map((c) => String(c).trim()) : String(raw.chains).split(/[,\s]+/).filter(Boolean);
  return {
    ok: true,
    options: {
      file: String(file).trim(),
      chains: chains.filter(Boolean),
      color: colorRaw as Options["color"],
      height: Math.max(160, Math.min(900, Number(raw.height ?? 360) || 360)),
      zoom: Math.max(0.3, Math.min(3, Number(raw.zoom ?? 1) || 1)),
    },
  };
}

function colorOf(s: Structure, i: number, o: Options, c: Ink): string {
  const r = s.residues[i];
  if (o.color === "chain") return CHAIN_COLORS[Math.max(0, s.chains.indexOf(r.chain)) % CHAIN_COLORS.length];
  if (o.color === "rainbow") {
    const share = i / Math.max(1, s.residues.length - 1);
    const hue = Math.round(250 - share * 250);
    return `hsl(${hue} 70% ${c.dark ? 62 : 45}%)`; // atomd-allow-color
  }
  return FOLD[r.fold];
}

function draw(cx: CanvasRenderingContext2D, s: Structure, o: Options, turn: { y: number; x: number }, size: { width: number; height: number }, c: Ink) {
  const points = project(s, turn, size, o.zoom);
  const runs = strands(s);
  // Segments, sorted back to front, so near parts cover far ones.
  const segments: { i: number; depth: number }[] = [];
  for (const run of runs) {
    for (let i = run.from; i < run.to; i++) {
      if (o.chains.length && !o.chains.includes(s.residues[i].chain)) continue;
      segments.push({ i, depth: (points[i].depth + points[i + 1].depth) / 2 });
    }
  }
  segments.sort((a, b) => a.depth - b.depth);
  cx.lineCap = "round";
  cx.lineJoin = "round";
  for (const segment of segments) {
    const a = points[segment.i];
    const b = points[segment.i + 1];
    const near = (segment.depth + 1) / 2; // 0 far, 1 near
    const fold = s.residues[segment.i].fold;
    cx.strokeStyle = alpha(colorOf(s, segment.i, o, c), 0.35 + 0.65 * near);
    cx.lineWidth = (fold === "helix" ? 4.5 : fold === "sheet" ? 3.6 : 2.2) * (0.6 + 0.6 * near);
    cx.beginPath();
    cx.moveTo(a.x, a.y);
    cx.lineTo(b.x, b.y);
    cx.stroke();
  }
  // A quiet floor line, so a turned structure doesn't float in nothing.
  cx.strokeStyle = alpha(c.line, 0.6);
  cx.lineWidth = 1;
  cx.beginPath();
  cx.moveTo(8, size.height - 6);
  cx.lineTo(size.width - 8, size.height - 6);
  cx.stroke();
}

export function StructureView(props: BlockProps) {
  const parsed = readOptions(props.source ?? "");
  if (!parsed.ok) return <Text tone="danger" size="sm" text={t("error", { message: parsed.error })} />;
  const o = parsed.options;

  const loaded = resource(async (): Promise<{ structure?: Structure; error?: string }> => {
    try {
      const file = await readFile(o.file) as { text?: string };
      const read = parsePdb(file.text ?? "");
      return "error" in read ? { error: read.error } : { structure: read };
    } catch {
      return { error: t("structure.noFile", { path: o.file }) };
    }
  });

  const width = signal(0);
  const turn = signal({ y: 0.6, x: 0.2 });
  let drag: { x: number; y: number; turn: { y: number; x: number } } | null = null;

  const shown = computed<{ structure: Structure } | { trouble: string } | null>(() => {
    const r = loaded();
    if (!r) return null;
    if (r.error || !r.structure) return { trouble: r.error ?? t("structure.nothing") };
    return { structure: r.structure };
  });

  return (
    <Column gap={6}>
      {() => {
        const got = shown();
        if (!got) return <Text size="sm" tone="muted" text={t("structure.reading")} />;
        if ("trouble" in got) return <Text size="sm" tone="danger" text={t("error", { message: got.trouble })} />;
        const s = got.structure;
        return (
          <Row gap={8}>
            <Text size="sm" weight="semibold" text={s.id || s.title.slice(0, 40) || (o.file.split("/").pop() ?? o.file)} />
            <Text size="sm" tone="muted" text={summary(s)} />
          </Row>
        );
      }}
      <View style={{ width: "100%" }} onLayout={(e) => width.set(Math.round(e.bounds.size.width))}>
        {() => {
          const got = shown();
          const w = width();
          if (!got || "trouble" in got || !w) return null;
          const size = { width: w, height: o.height };
          return (
            <Canvas
              focusable={false}
              testID="molbio-structure"
              style={{ width: "100%", height: o.height }}
              onPressDown={(e) => { drag = { x: e.position.x, y: e.position.y, turn: turn() }; }}
              onMouseMove={(e) => {
                if (!drag || e.pressedButton == null) return;
                turn.set({
                  y: drag.turn.y + (e.position.x - drag.x) / 120,
                  x: drag.turn.x + (e.position.y - drag.y) / 120,
                });
              }}
              onMouseLeave={() => { drag = null; }}
              onPress={(e) => {
                const moved = drag && (Math.abs(e.position.x - drag.x) > 2 || Math.abs(e.position.y - drag.y) > 2);
                drag = null;
                if (!moved && e.clickCount === 2) turn.set({ y: 0.6, x: 0.2 });
              }}
              draw={(cx) => draw(cx, got.structure, o, turn(), size, ink())}
            />
          );
        }}
      </View>
      {() => {
        const got = shown();
        if (!got || "trouble" in got) return null;
        return <Text size="sm" tone="muted" text={t("structure.hint")} />;
      }}
    </Column>
  );
}
