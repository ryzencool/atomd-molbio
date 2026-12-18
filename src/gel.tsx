/** @jsxImportSource nsh */
// An agarose gel: one lane per digest, bands placed by the log of their
// size, as they would run. Nothing here talks to the vault, so a panel and
// a note block can both draw one.
import { Canvas, computed, signal, View, type CanvasRenderingContext2D } from "nsh";
import { gelPosition } from "./digest";
import { alpha, ink, type Ink } from "./ui";

export type Lane = { label: string; bands: { bp: number; count: number }[] };

const LANE_GAP = 10;
const TOP = 22;
const FOOT = 6;

function draw(cx: CanvasRenderingContext2D, lanes: readonly Lane[], w: number, h: number, c: Ink) {
  const sizes = lanes.flatMap((l) => l.bands.map((b) => b.bp));
  const top = Math.max(10000, ...sizes);
  const bottom = Math.min(100, ...sizes.filter((n) => n > 0));
  const laneW = (w - LANE_GAP * (lanes.length + 1)) / Math.max(1, lanes.length);
  const run = h - TOP - FOOT;

  cx.fillStyle = alpha(c.fg, c.dark ? 0.06 : 0.04);
  cx.fillRect(0, 0, w, h);

  cx.textBaseline = "middle";
  cx.font = "10px system-ui";
  lanes.forEach((lane, i) => {
    const x = LANE_GAP + i * (laneW + LANE_GAP);
    // The well, and the lane's name over it.
    cx.fillStyle = alpha(c.fg, 0.18);
    cx.fillRect(x, TOP - 5, laneW, 3);
    cx.fillStyle = c.muted;
    cx.textAlign = "center";
    cx.fillText(lane.label, x + laneW / 2, 10);

    for (const band of lane.bands) {
      const y = TOP + gelPosition(band.bp, top, bottom) * run;
      const thickness = Math.min(5, 2 + Math.log10(Math.max(band.bp, 1)) * 0.6);
      cx.fillStyle = alpha(c.fg, Math.min(0.85, 0.35 + 0.18 * band.count));
      cx.fillRect(x, y - thickness / 2, laneW, thickness);
      cx.fillStyle = c.muted;
      const label = band.count > 1 ? `${band.bp.toLocaleString("en-US")} \u00d7${band.count}` : band.bp.toLocaleString("en-US");
      const at = x + laneW + 3;
      if (at + cx.measureText(label).width < w) {
        cx.textAlign = "left";
        cx.fillText(label, at, y);
      } else {
        // No room beside the lane: the size goes just above the band.
        cx.textAlign = "right";
        cx.fillText(label, x + laneW - 3, y - thickness / 2 - 6);
      }
    }
  });
}

export function Gel(props: { lanes: () => readonly Lane[]; height?: number }) {
  const width = signal(0);
  const height = props.height ?? 260;
  const lanes = computed(() => props.lanes());
  return (
    <View style={{ width: "100%" }} onLayout={(e) => width.set(Math.round(e.bounds.size.width))}>
      {() => (width() ? (
        <Canvas
          focusable={false}
          testID="molbio-gel"
          style={{ width: "100%", height }}
          draw={(cx) => draw(cx, lanes(), width(), height, ink())}
        />
      ) : null)}
    </View>
  );
}
