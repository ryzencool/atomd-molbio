# MolBio for atomd: port plan

Port of [obsidian-molbio](https://github.com/jvogan/obsidian-molbio) (MIT).
Everything, one piece at a time, in this order. Desktop first; phones later.

Two parts:

- **Components** (`components.tsx`, in atomd's engine, NSH Canvas): blocks in notes.
- **Background** (`App.tsx`, the sandbox): commands, pages, network, files,
  compute. Limits there: 500 ms a call, 64 MB, so long jobs go in slices.

| # | Piece | Part | State |
|---|---|---|---|
| 1 | `plasmid` block: circular and linear maps, hover, select, drag to turn | components | done |
| 2 | Sequence core (IUPAC, reverse complement, translation, ORFs, GC) and the `sequence` block (bases, complement, six frames, feature tracks) | components | done |
| 3 | Restriction enzymes (207), cut sites on maps and sequences, digest, gel | both | done |
| 4 | Import and export: GenBank, FASTA and SnapGene `.dna` | background | done |
| 5 | Molecular workbench page: Map, Sequence, Properties side by side | background | done |
| 6 | Auto-annotate from the feature library | background | done |
| 7 | Primer design, PCR | both | done |
| 8 | Cloning: Golden Gate, Gibson (overlap primers), ligation, Gateway | both | done |
| 9 | Alignment: pairwise, MSA, `alignment` block, Sanger AB1 traces | both | done |
| 10 | Notebook, plasmid and primer libraries, inventory, freezer and plate maps, home, project sidebar | both | done |
| 11 | NCBI and Addgene fetch, codon optimization, CRISPR guides, BLAST | both | done |
| 12 | SVG and CSV export; custom enzymes, features, templates, themes | both | done (no PNG: atomd gives a plugin no way to rasterize a canvas, so a map is written as SVG) |
| 13 | Agents: the MolBio MCP server's tools through atomd's agent | background | done (12 tools) |
| 14 | Protein structures | components | done as far as a canvas goes: a PDB backbone drawn as a depth-shaded trace that turns under the pointer. True 3D would need WebGL, which atomd doesn't give a plugin |

## Developing

```sh
export ATOMD_BUILD=../../atomd/target/debug/atomd-build   # has --extension
atomd plugin build . --out /tmp/molbio-built
cp /tmp/molbio-built/components/components.js /tmp/molbio-ext/components.js
# once: /tmp/molbio-ext/nsh.json {"id": "molbio.components", "entry": "components.js", ...}
cd ../../atomd && ATOMD_CONFIG=/tmp/molbio-config ATOMD_VAULT=/tmp/molbio-vault \
  nsh run desktop --extension /tmp/molbio-ext
```

Cmd+R in the app picks up a rebuilt part.
