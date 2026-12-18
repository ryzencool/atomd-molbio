// The lab notebook: a note a day, and a line in it for every piece of work
// MolBio did. Pure text here; the writing itself is in `App.tsx`.

export const NOTEBOOK_FOLDER = "Notebook";

/** Two digits, as a date wants them. */
const two = (n: number) => String(n).padStart(2, "0");

export function dayOf(when: Date): string {
  return `${when.getFullYear()}-${two(when.getMonth() + 1)}-${two(when.getDate())}`;
}

export function timeOf(when: Date): string {
  return `${two(when.getHours())}:${two(when.getMinutes())}`;
}

export function entryPath(when: Date, folder = NOTEBOOK_FOLDER): string {
  return `${folder}/${dayOf(when)}.md`;
}

/** A fresh day's entry, empty but for its headings. */
export function freshEntry(when: Date, headings: { log: string; notes: string }): string {
  const day = dayOf(when);
  return [
    "---",
    "molbio-kind: notebook",
    `date: ${day}`,
    "tags:",
    "  - notebook",
    "---",
    "",
    `# ${day}`,
    "",
    `## ${headings.log}`,
    "",
    `## ${headings.notes}`,
    "",
  ].join("\n");
}

/** One line of the log: the time, what was done, and the notes it touched. */
export function logLine(when: Date, what: string, links: readonly string[] = []): string {
  const to = links
    .map((path) => `[[${path.replace(/\.md$/, "")}]]`)
    .join(", ");
  return `- ${timeOf(when)} \u00b7 ${what}${to ? ` \u2014 ${to}` : ""}`;
}

/** The entry's text with `line` written at the end of the log section. A
 * log section that isn't there is added before anything else. */
export function addToLog(text: string, line: string, heading: string): string {
  const lines = text.split(/\r?\n/);
  const at = lines.findIndex((l) => new RegExp(`^#{1,6}\\s+${heading}\\s*$`, "i").test(l));
  if (at < 0) {
    const first = lines.findIndex((l) => /^#{1,6}\s/.test(l) && !/^#\s/.test(l));
    const where = first < 0 ? lines.length : first;
    const block = [`## ${heading}`, "", line, ""];
    return [...lines.slice(0, where), ...block, ...lines.slice(where)].join("\n");
  }
  let end = at + 1;
  while (end < lines.length && !/^#{1,6}\s/.test(lines[end])) end++;
  while (end > at + 1 && !lines[end - 1].trim()) end--;
  return [...lines.slice(0, end), line, ...lines.slice(end)].join("\n");
}
