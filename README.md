# MolBio for atomd

A molecular biology workbench for atomd, ported from
[obsidian-molbio](https://github.com/jvogan/obsidian-molbio) (MIT). Plasmids,
sequences and experiments stay plain Markdown in your vault.

Now: a `plasmid` code block draws an interactive circular or linear map
(hover names a feature, a press selects it, a drag turns a circular map).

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

The map runs in atomd's own engine (a components part), on the desktop.
What comes next, and how to develop it: [PLAN.md](PLAN.md).
