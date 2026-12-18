// Templates: the notes a lab starts from. A template is an ordinary note
// under `Templates/`, with `{{name}}`, `{{date}}` and `{{time}}` where the
// new note's own wording goes. MolBio brings a few to begin with.

export type Template = { id: string; title: string; body: string };

/** What a template may ask for. */
export type Vars = { name: string; date: string; time: string };

/** Fills a template in. An unknown `{{thing}}` is left as it stands, so a
 * template can hold braces of its own. */
export function fill(body: string, vars: Vars): string {
  return body.replace(/\{\{\s*([a-z_]+)\s*\}\}/gi, (whole, key: string) => {
    const lower = key.toLowerCase();
    if (lower === "name" || lower === "title") return vars.name;
    if (lower === "date") return vars.date;
    if (lower === "time") return vars.time;
    return whole;
  });
}

export const BUILT_IN: readonly Template[] = [
  {
    id: "plasmid",
    title: "A plasmid",
    body: [
      "---",
      "molbio-kind: plasmid",
      'name: "{{name}}"',
      "created: {{date}}",
      "tags:",
      "  - plasmid",
      "---",
      "",
      "# {{name}}",
      "",
      "```plasmid",
      'name: "{{name}}"',
      "length: 1000",
      "topology: circular",
      "features: []",
      "```",
      "",
      "Put the real length in, and paste the bases under a `sequence: |` line",
      "when you have them.",
      "",
      "## Where it came from",
      "",
      "## Notes",
      "",
    ].join("\n"),
  },
  {
    id: "cloning",
    title: "A cloning experiment",
    body: [
      "---",
      "molbio-kind: experiment",
      'name: "{{name}}"',
      "date: {{date}}",
      "tags:",
      "  - cloning",
      "---",
      "",
      "# {{name}}",
      "",
      "## Plan",
      "",
      "- Backbone: ",
      "- Insert: ",
      "- Enzymes: ",
      "- Method: ligation / Golden Gate / Gibson / Gateway",
      "",
      "## Primers",
      "",
      "## What happened",
      "",
      "- {{date}} {{time}} \u00b7 set up",
      "",
      "## Result",
      "",
    ].join("\n"),
  },
  {
    id: "sequencing",
    title: "A sequencing run",
    body: [
      "---",
      "molbio-kind: experiment",
      'name: "{{name}}"',
      "date: {{date}}",
      "tags:",
      "  - sequencing",
      "---",
      "",
      "# {{name}}",
      "",
      "## Samples sent",
      "",
      "| Sample | Plasmid | Primer | Sent |",
      "| --- | --- | --- | --- |",
      "|  |  |  | {{date}} |",
      "",
      "## Traces",
      "",
      "## What they say",
      "",
    ].join("\n"),
  },
  {
    id: "box",
    title: "A freezer box",
    body: [
      "---",
      "molbio-kind: box",
      'name: "{{name}}"',
      "tags:",
      "  - box",
      "---",
      "",
      "# {{name}}",
      "",
      "```plate",
      'name: "{{name}}"',
      "format: 81",
      "wells:",
      "  A1:",
      "    label: ",
      "    note: -80 \u00b0C",
      "```",
      "",
    ].join("\n"),
  },
];
