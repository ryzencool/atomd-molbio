# MolBio for atomd

[简体中文](README.zh-CN.md)

A molecular biology workbench for atomd, ported from
[obsidian-molbio](https://github.com/jvogan/obsidian-molbio) (MIT). Plasmids,
sequences and experiments stay plain Markdown in your vault.

Needs atomd 1.12 or later, on macOS, Windows or Linux: the maps, sequences,
alignments, traces, plates and structures are drawn by a part that runs in
atomd's own engine, which the desktop loads at startup — so restart atomd
once after installing. The workbench, the library, the commands and the
twelve tools atomd's AI can call work on the phone as well.

Now:

- `plasmid` blocks draw an interactive circular or linear map (hover names
  a feature, a press selects it, a drag turns a circular map).
- `sequence` blocks show a plasmid's bases with the complement, reading
  frames (`translation: +1` … `6frame`), features, ORFs (`orfs: true`) and
  GC (`gc: true`); `plasmid:` names it, `source:` gives its note (`.` for
  this one), `range: 396..454` shows part of it. A block of bases alone
  shows them as they are. Drag to select bases: length, GC, Tm and the
  translation of what is selected.
- Restriction enzymes: 207 of them. `restriction: MCS` (the common
  cloning set), `restriction: all`, or a list of names marks the cuts
  through the bases of a `sequence` block; `enzymes:` does the same on a
  `plasmid` map, which also lists where each one cuts.
- The workbench's **Digest** tab cuts with the enzymes you pick and shows
  the fragments and a gel beside a 1 kb ladder; what you pick also shows
  on the map and the sequence.

````markdown
```plasmid
name: my-plasmid
length: 4000
topology: circular
features:
  - { name: GFP, start: 100, end: 820, strand: 1, type: CDS }
  - { name: AmpR, start: 1500, end: 2360, strand: -1, type: CDS }
  - { name: ori, start: 3000, end: 3600, strand: 1, type: rep_origin }
```
````

- **Auto-annotate** looks a plasmid's bases up in a library of 69 common
  parts (promoters, resistance genes, origins, tags, primers) and writes
  what it finds into the block — exact matches only, on either strand,
  and never twice. The workbench has it on a button.

- The workbench's **Primers** tab designs primer pairs for the selected
  feature (or the whole plasmid): melting temperatures by nearest
  neighbour, GC, 3′ clamp, hairpins and dimers, with the product size each
  pair gives. Each pair can be written into the note as a table.

- The **Clone** tab joins plasmids: sticky-end **ligation** (with the
  enzymes picked in Digest, both orientations of an insert), **Golden
  Gate** with a Type IIS enzyme, **Gibson** with the homology primers it
  would take, and **Gateway** LR/BP by the att cores. What comes out can
  be written as a plasmid note of its own.

- `alignment` blocks line sequences up — plasmids in the vault, bases
  written in the block, or FASTA pasted straight in — and mark the
  columns they disagree on under a consensus line.
- `trace` blocks draw a Sanger chromatogram from an `.ab1` file in the
  vault, with the poor calls shaded; name a plasmid and the read is lined
  up against it and the bases that differ are marked. **Import a Sanger
  trace…** makes a note for one.

- `plate` blocks draw a plate, a rack or a freezer box — 6 to 384 wells,
  or a square box like 9 × 9 — and what is in each well. Point at a well
  to read it, press to keep it shown, and a well with a `link:` opens the
  note it stands for.

````markdown
```plate
name: Freezer box 3
format: 96
wells:
  A1: pUC19 clone 1
  A2:
    label: pET28a-GFP
    note: glycerol stock
    colour: green
    link: "[[Plasmids/pET28a]]"
```
````

- The **library** (the second ribbon button) is everything MolBio knows the
  vault holds: plasmids, the primers written in note tables, traces, boxes
  and the notebook, with the folders they are filed under as projects on
  the left and one search across the lot. Its home counts them and keeps
  the import buttons to hand.
- A **lab notebook**: one note a day under `Notebook/`, and a line written
  into it for everything MolBio does — what was imported, what was
  annotated, the primers designed, the molecules made, the traces read.
  **Today's notebook entry** opens it; the library writes a line of your
  own into it.
- **New plate or freezer box** makes a box note with a `plate` block ready
  to fill in.

- The **Codon** tab rewrites a coding sequence in the codons an organism
  favours — E. coli, yeast, human, mouse or fly — keeping the protein the
  same, clearing the enzyme sites picked in Digest, breaking up long runs
  of one base and, if asked, steering GC towards half. It says what the
  CAI and the GC were before and after.
- The **CRISPR** tab finds the guides a nuclease can cut: SpCas9 (NGG or
  NAG), SaCas9, Cas12a, each scored — CRISPRater where it applies — with
  GC, runs, hairpins and how often the guide's seed turns up elsewhere in
  the same molecule. The best ten can be written into the note.
- **Fetch from NCBI…** takes an accession and writes the GenBank record as
  a plasmid note; **Fetch from Addgene…** takes a link from Addgene's own
  Sequences tab (Addgene has no free API, so the link comes from there).
- **BLAST this plasmid at NCBI…** asks NCBI to search, after saying plainly
  that the plasmid's bases leave the vault, and writes the hits into the
  note as a table.

- **Export the map as SVG** writes the map beside the note as a file that
  opens and prints anywhere (atomd gives a plugin no way to rasterize a
  canvas, so there is no PNG); **Export a table as CSV…** writes the
  features or the primers, and the Digest and CRISPR tabs write their
  fragments, cut sites and guides the same way.
- A lab's **own enzymes, parts and colours** live in plain tables: a note
  called `Enzymes.md` (`| LabI | G^GATC_C |`, or `GGTCTC(1/5)` for a Type
  IIS enzyme), `Features.md` (a name, a kind and the bases, which
  auto-annotate then looks for) and `Colours.md` (a feature kind and a
  colour). MolBio reads them when it starts and whenever one changes.
- **New note from a template…** starts a note from one of your own, under
  `Templates/`, or from MolBio's four — a plasmid, a cloning experiment, a
  sequencing run, a freezer box — filling in `{{name}}`, `{{date}}` and
  `{{time}}`.

- **atomd's agent** gets twelve MolBio tools: the vault's plasmids, one
  plasmid's features, a digest, cut sites (`unique: true` for the enzymes
  worth cloning into), translation and ORFs, a primer's melting
  temperature, primer design, CRISPR guides, codon optimization, lining two
  sequences up or placing a read, what an enzyme does, and annotating a
  plasmid — the last asks before it writes, as atomd's own changes do.

- `structure` blocks draw a protein's backbone from a PDB file in the
  vault: helices, sheets and coil, shaded by depth and turned by dragging
  (double-click faces it front again). It is a flat projection, not true 3D
  — atomd gives a plugin no 3D surface to draw into.

````markdown
```structure
file: Structures/1ABC.pdb
color: fold
height: 360
```
````

Commands: **Import a sequence file…** reads a GenBank, FASTA or
SnapGene `.dna` file in the vault into a plasmid note; **Import pasted sequence…** takes the same
formats, or bases alone, pasted. **Export as GenBank** and **Export as
FASTA** write the open note's plasmid out beside it.

The blocks run in atomd's own engine (a components part), on the desktop;
the commands run in the plugin's sandbox.
What comes next, and how to develop it: [PLAN.md](PLAN.md).
