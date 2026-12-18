# MolBio for atomd

A molecular biology workbench for atomd, ported from
[obsidian-molbio](https://github.com/jvogan/obsidian-molbio) (MIT). Plasmids,
sequences and experiments stay plain Markdown in your vault.

Now:

- `plasmid` blocks draw an interactive circular or linear map (hover names
  a feature, a press selects it, a drag turns a circular map).
- `sequence` blocks show a plasmid's bases with the complement, reading
  frames (`translation: +1` … `6frame`), features, ORFs (`orfs: true`) and
  GC (`gc: true`); `plasmid:` names it, `source:` gives its note (`.` for
  this one), `range: 396..454` shows part of it. A block of bases alone
  shows them as they are. Drag to select bases: length, GC, Tm and the
  translation of what is selected.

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

Commands: **Import a sequence file…** reads a GenBank or FASTA file in
the vault into a plasmid note; **Import pasted sequence…** takes the same
formats, or bases alone, pasted. **Export as GenBank** and **Export as
FASTA** write the open note's plasmid out beside it.

The blocks run in atomd's own engine (a components part), on the desktop;
the commands run in the plugin's sandbox.
What comes next, and how to develop it: [PLAN.md](PLAN.md).
