// Reading the lab's own tables out of the vault. Each of MolBio's three
// runtimes — the background, a panel and the blocks in notes — keeps its
// own copy of what was read, so each calls this for itself.
import { readFile } from "atomd";
import { signal } from "nsh";
import { ENZYMES_NOTE, FEATURES_NOTE, readColourNote, readEnzymeNote, readFeatureNote } from "./custom";
import { registerEnzymes, type Enzyme } from "./enzymes";
import { registerColors } from "./plasmid";
import type { LibraryFeature } from "./library";

/** Goes up by one every time the tables are read, so a canvas that reads it
 * draws again with the colours that just arrived. */
export const customRev = signal(0);

export type Custom = {
  enzymes: Enzyme[];
  features: LibraryFeature[];
  colors: Record<string, string>;
  errors: string[];
};

/** The note's text, at the vault's root or under `MolBio/`. */
async function noteText(name: string): Promise<string | null> {
  for (const path of [`${name}.md`, `MolBio/${name}.md`]) {
    try {
      const file = await readFile(path) as { text?: string };
      if (typeof file.text === "string") return file.text;
    } catch {
      // Not there; try the next place.
    }
  }
  return null;
}

/** Reads `Enzymes.md`, `Features.md` and `Colours.md`, and registers what
 * they hold in this runtime. */
export async function loadCustomTables(): Promise<Custom> {
  const errors: string[] = [];

  const enzymeText = await noteText(ENZYMES_NOTE);
  const read = enzymeText ? readEnzymeNote(enzymeText) : { enzymes: [], errors: [] };
  registerEnzymes(read.enzymes);
  errors.push(...read.errors);

  const featureText = await noteText(FEATURES_NOTE);
  const parts = featureText ? readFeatureNote(featureText) : { features: [], errors: [] };
  errors.push(...parts.errors);

  let colors: Record<string, string> = {};
  for (const name of ["Colours", "Colors"]) {
    const text = await noteText(name);
    if (!text) continue;
    const got = readColourNote(text);
    colors = { ...colors, ...got.colors };
    errors.push(...got.errors);
  }
  registerColors(colors);

  customRev.update((n) => n + 1);
  return { enzymes: read.enzymes, features: parts.features, colors, errors };
}

/** Takes what another runtime read, without reading the vault again. */
export function takeCustom(custom: Custom): void {
  registerEnzymes(custom.enzymes);
  registerColors(custom.colors);
  customRev.update((n) => n + 1);
}
