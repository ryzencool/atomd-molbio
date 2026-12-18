/** @jsxImportSource nsh */
// Shared bits of the blocks' look: text in the UI's face, theme colors for
// canvases.
import { Text as NshText, token } from "nsh";

export const FONT_UI = "system-ui";
export const FONT_MONO = "Menlo";

/** Text in the UI's face: a code block around it would otherwise lend its
 * monospace one. */
const TONES = { default: "text-foreground", muted: "text-muted-foreground", danger: "text-destructive" } as const;
export function Text(props: { text: string; tone?: keyof typeof TONES; size?: "sm"; weight?: "semibold"; mono?: boolean }) {
  const size = props.size === "sm" ? 12 : 13;
  return (
    <NshText
      class={`${TONES[props.tone ?? "default"]} ${props.weight === "semibold" ? "font-semibold" : ""}`}
      style={{ fontFamily: props.mono ? FONT_MONO : FONT_UI, fontSize: size, lineHeight: size * 1.45 }} // atomd-allow-font
    >
      {props.text}
    </NshText>
  );
}

export function isDark(): boolean {
  const bg = String(token("background"));
  const m = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})/i.exec(bg);
  if (!m) return false;
  const [r, g, b] = [m[1], m[2], m[3]].map((h) => parseInt(h, 16));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b < 128;
}

export function alpha(color: string, a: number): string {
  const m = /^#([0-9a-f]{6})/i.exec(color);
  if (!m) return color;
  return `#${m[1]}${Math.round(a * 255).toString(16).padStart(2, "0")}`;
}

export type Ink = { fg: string; muted: string; faint: string; line: string; bg: string; accent: string; danger: string; ok: string; dark: boolean };

export function ink(): Ink {
  return {
    fg: String(token("foreground")),
    muted: String(token("muted-foreground")),
    faint: String(token("faint-foreground")),
    line: String(token("border")),
    bg: String(token("background")),
    accent: String(token("primary")),
    danger: String(token("destructive")),
    ok: String(token("success")),
    dark: isDark(),
  };
}

