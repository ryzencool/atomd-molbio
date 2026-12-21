/** @jsxImportSource nsh */
// A ```plate block: a plate, a rack or a freezer box drawn as a grid, with
// what is in each well. Press a well to read it; press again to let go.
import { Canvas, computed, signal, View, type CanvasRenderingContext2D } from "nsh";
import { t, workspace } from "atomd";
import { Column, Row } from "atomd/panel";
import type { BlockProps } from "../atomd/components";
import { parsePlate, wellId, type Plate, type Well } from "./plate";
import { alpha, ink, Text, type Ink } from "./ui";

const PAD = 4;
const GUTTER = 18; // room for the row letters and the column numbers
const MAX_CELL = 34;
const MIN_CELL = 11;

// atomd-allow-color: the names a block may give a well, so a bench's own
// colour code carries over.
const NAMED: Record<string, string> = {
  red: "#e5484d", orange: "#f76b15", yellow: "#ffb224", green: "#30a46c", // atomd-allow-color
  teal: "#12a594", blue: "#0091ff", indigo: "#3e63dd", purple: "#8e4ec6", // atomd-allow-color
  pink: "#e93d82", brown: "#ad7f58", grey: "#8b8d98", gray: "#8b8d98", // atomd-allow-color
};

function wellColour(well: Well, c: Ink): string {
  if (!well.colour) return c.accent;
  const name = well.colour.trim().toLowerCase();
  if (NAMED[name]) return NAMED[name];
  if (/^#[0-9a-f]{3}([0-9a-f]{3})?$/i.test(name)) return name;
  return c.accent;
}

type Grid = { cell: number; width: number; height: number };

function grid(p: Plate, width: number): Grid {
  const room = Math.max(60, width - PAD * 2 - GUTTER);
  const cell = Math.max(MIN_CELL, Math.min(MAX_CELL, Math.floor(room / p.columns)));
  return {
    cell,
    width: PAD * 2 + GUTTER + cell * p.columns,
    height: PAD * 2 + GUTTER + cell * p.rows,
  };
}

const cellX = (g: Grid, column: number) => PAD + GUTTER + column * g.cell;
const cellY = (g: Grid, row: number) => PAD + GUTTER + row * g.cell;

/** The well under a point, or null. */
function wellUnder(p: Plate, g: Grid, x: number, y: number): string | null {
  const column = Math.floor((x - PAD - GUTTER) / g.cell);
  const row = Math.floor((y - PAD - GUTTER) / g.cell);
  if (column < 0 || row < 0 || column >= p.columns || row >= p.rows) return null;
  return wellId(row, column);
}

function draw(cx: CanvasRenderingContext2D, p: Plate, g: Grid, filled: Map<string, Well>, hover: string, chosen: string, c: Ink) {
  const r = g.cell / 2 - 1.5;
  cx.textBaseline = "middle";
  cx.font = `${Math.min(11, Math.max(8, g.cell * 0.4))}px system-ui`;

  // The column numbers along the top and the row letters down the left.
  cx.fillStyle = c.faint;
  cx.textAlign = "center";
  for (let column = 0; column < p.columns; column++) {
    cx.fillText(String(column + 1), cellX(g, column) + g.cell / 2, PAD + GUTTER / 2);
  }
  for (let row = 0; row < p.rows; row++) {
    cx.fillText(wellId(row, 0).replace(/\d+$/, ""), PAD + GUTTER / 2, cellY(g, row) + g.cell / 2);
  }

  for (let row = 0; row < p.rows; row++) {
    for (let column = 0; column < p.columns; column++) {
      const id = wellId(row, column);
      const well = filled.get(id);
      const cxp = cellX(g, column) + g.cell / 2;
      const cyp = cellY(g, row) + g.cell / 2;
      cx.beginPath();
      cx.arc(cxp, cyp, r, 0, Math.PI * 2);
      if (well) {
        const colour = wellColour(well, c);
        cx.fillStyle = alpha(colour, c.dark ? 0.5 : 0.28);
        cx.fill();
        cx.strokeStyle = colour;
        cx.lineWidth = 1.5;
      } else {
        cx.fillStyle = alpha(c.fg, 0.03);
        cx.fill();
        cx.strokeStyle = c.line;
        cx.lineWidth = 1;
      }
      cx.stroke();
      if (id === chosen || id === hover) {
        cx.beginPath();
        cx.arc(cxp, cyp, r + 2, 0, Math.PI * 2);
        cx.strokeStyle = id === chosen ? c.fg : alpha(c.fg, 0.4);
        cx.lineWidth = id === chosen ? 2 : 1;
        cx.stroke();
      }
      // A short label fits inside a roomy well.
      if (well && well.label && g.cell >= 26) {
        const short = well.label.length > 4 ? `${well.label.slice(0, 3)}\u2026` : well.label;
        cx.fillStyle = c.fg;
        cx.textAlign = "center";
        cx.font = `${Math.round(g.cell * 0.3)}px system-ui`;
        cx.fillText(short, cxp, cyp);
        cx.font = `${Math.min(11, Math.max(8, g.cell * 0.4))}px system-ui`;
      }
    }
  }
}

export function PlateView(props: BlockProps) {
  const parsed = parsePlate(props.source ?? "");
  if (!parsed.ok) {
    return (
      <Column gap={2}>
        {parsed.errors.slice(0, 4).map((e) => <Text tone="danger" size="sm" text={t("error", { message: e })} />)}
      </Column>
    );
  }
  const p = parsed.plate;
  const filled = new Map(p.wells.map((w) => [w.id, w]));

  const width = signal(0);
  const hover = signal("");
  const chosen = signal("");
  const shape = computed(() => grid(p, width() || 320));

  const shown = computed(() => filled.get(chosen()) ?? filled.get(hover()) ?? null);

  return (
    <Column gap={6}>
      <Row gap={8}>
        <Text size="sm" weight="semibold" text={p.name || t("plate.untitled")} />
        <Text
          size="sm"
          tone="muted"
          text={`${p.rows} \u00d7 ${p.columns}${p.kind ? ` ${p.kind}` : ""} \u00b7 ${t("plate.filled", { count: p.wells.length })}`}
        />
      </Row>
      <View style={{ width: "100%" }} onLayout={(e) => width.set(Math.round(e.bounds.size.width))}>
        {() => {
          const g = shape();
          if (!width()) return null;
          return (
            <Canvas
              focusable={false}
              testID="molbio-plate"
              style={{ width: g.width, height: g.height }}
              onMouseMove={(e) => {
                const id = wellUnder(p, g, e.position.x, e.position.y) ?? "";
                if (id !== hover()) hover.set(id);
              }}
              onMouseLeave={() => hover.set("")}
              onPress={(e) => {
                const id = wellUnder(p, g, e.position.x, e.position.y) ?? "";
                chosen.set(id === chosen() ? "" : id);
              }}
              draw={(cx) => draw(cx, p, g, filled, hover(), chosen(), ink())}
            />
          );
        }}
      </View>
      {() => {
        const well = shown();
        if (!well) return <Text size="sm" tone="muted" text={t("plate.hint")} />;
        return (
          <Row gap={8}>
            <Text size="sm" weight="semibold" text={well.id} />
            <Text size="sm" text={well.label || t("plate.empty")} />
            {well.note ? <Text size="sm" tone="muted" text={well.note} /> : null}
            {well.link
              ? <View
                  class="px-1.5 rounded hover:bg-accent"
                  onPress={() => void workspace.openFile(/\.[a-z]+$/i.test(well.link!) ? well.link! : `${well.link}.md`)}
                >
                  <Text size="sm" tone="muted" text={t("plate.open")} />
                </View>
              : null}
          </Row>
        );
      }}
    </Column>
  );
}
