// What a component reads of the window it is drawn in, as it changes:
// read one in a component's body or a binding and it draws again when the
// value changes, as with any signal. A components part's only (`./parts`);
// the plugin's own engines can't import it. Each value is null until atomd
// has handed it, and wherever the plugin may not read it.
// `atomd plugin sync` rewrites this file.
import { Place } from "./parts";

/** Where the selection is in the open note: positions as
 * `atomd.editor.getSelection` gives them. */
export type LiveSelection = { path: string; from: number; to: number; empty: boolean };
/** The text block the cursor is in: `from` as `atomd.editor.readTextBlocks`
 * gives it, `type` its kind (`paragraph`, `heading`…). */
export type LiveBlock = { path: string; from: number; to: number; type: string };
/** How far the open note is scrolled: `top` of `height`, `viewport` shown
 * (points). */
export type LiveScroll = { path: string; top: number; height: number; viewport: number };
/** The look: light or dark, and the theme chosen (`""`: atomd's). */
export type LiveTheme = { mode: "light" | "dark"; id: string };

/** Value `name`, as its place's window has it. `needs` names the host API
 * the plugin must be allowed to read it, as `atomd plugin check` reads
 * from here into nsh.json. */
function read<T>(name: string, needs?: string): T | null {
  void needs;
  const place = Place();
  return place ? (place.live(name)() as T | null) : null;
}

/** The open note's path in the vault. Needs `atomd.editor.read`. */
export function activeFile(): string | null {
  return read<string>("activeFile", "atomd.editor.read");
}

/** The open note's selection (no text). Needs `atomd.editor.getSelection`. */
export function selection(): LiveSelection | null {
  return read<LiveSelection>("selection", "atomd.editor.getSelection");
}

/** The text block the cursor is in. Needs `atomd.editor.getSelection`. */
export function cursorBlock(): LiveBlock | null {
  return read<LiveBlock>("cursorBlock", "atomd.editor.getSelection");
}

/** How far the open note is scrolled. It changes with every frame of a
 * scroll: keep what reads it small. Needs `atomd.editor.getVisibleRange`. */
export function scroll(): LiveScroll | null {
  return read<LiveScroll>("scroll", "atomd.editor.getVisibleRange");
}

/** Whether the open note changed within the last second. Needs
 * `atomd.editor.getSelection`. */
export function typing(): boolean {
  return read<boolean>("typing", "atomd.editor.getSelection") ?? false;
}

/** The look, as `host.params.theme`. */
export function theme(): LiveTheme | null {
  return read<LiveTheme>("theme");
}

/** The app's language, as `host.params.locale`. */
export function locale(): string | null {
  return read<string>("locale");
}
