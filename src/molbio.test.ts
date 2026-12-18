// What MolBio's science has to get right, checked without the app: the
// sequence work, the enzymes, cloning, alignment, codons, guides, the
// lab's own tables, and the files it reads. `nsh test .` runs it, and so
// does the release workflow before it signs anything.
import { test, expect } from "nsh/test";

import { reverseComplement, translate, findOrfs, gcShare, meltingTemp, findOrfs as orfs } from "./seq";
import { parsePlasmid, gcContent, span, formatBp } from "./plasmid";
import { ENZYMES, COMMON, findEnzyme, registerEnzymes, allEnzymes } from "./enzymes";
import { findSites, digest, uniqueCutters, bands } from "./digest";
import { designPairs, pcr, tm, hairpin, longestRun } from "./primer";
import { joins, goldenGate, gibson, attSites, recombine } from "./cloning";
import { alignGlobal, mapRead, msa } from "./align";
import { optimize, cai, codonsFor, TABLES, USAGE } from "./codon";
import { profileOf, customProfile, crisprater, findGuides } from "./crispr";
import { parsePlate, wellAt, wellId } from "./plate";
import { entryPath, logLine, addToLog } from "./notebook";
import { primerRows, matches, projects } from "./inventory";
import { readSite, readEnzymeNote, readColourNote } from "./custom";
import { cell, toCsv, featuresCsv } from "./csv";
import { fill, BUILT_IN } from "./templates";
import { mapSvg, svgSize } from "./svg";
import { parseDna } from "./snapgene";
import { parsePdb, strands, summary, project } from "./pdb";
import { accessionTrouble, addgeneTrouble, blastBody, readSubmit, readStatus, readHits } from "./remote";
import { plasmidBlocks, blockSpans } from "./sequence-block";
import { molbioTools } from "./tools";

export const PUC19_BLOCK = `enzymes: [EcoRI, HindIII, BamHI, SalI, PstI, ScaI, AatII, NdeI, AflIII]
name: "pUC19"
length: 2686
topology: circular
sequence: |
  GCGCCCAATACGCAAACCGCCTCTCCCCGCGCGTTGGCCGATTCATTAATGCAGCTGGCACGACAGGTTT
  CCCGACTGGAAAGCGGGCAGTGAGCGCAACGCAATTAATGTGAGTTAGCTCACTCATTAGGCACCCCAGG
  CTTTACACTTTATGCTTCCGGCTCGTATGTTGTGTGGAATTGTGAGCGGATAACAATTTCACACAGGAAA
  CAGCTATGACCATGATTACGCCAAGCTTGCATGCCTGCAGGTCGACTCTAGAGGATCCCCGGGTACCGAG
  CTCGAATTCACTGGCCGTCGTTTTACAACGTCGTGACTGGGAAAACCCTGGCGTTACCCAACTTAATCGC
  CTTGCAGCACATCCCCCTTTCGCCAGCTGGCGTAATAGCGAAGAGGCCCGCACCGATCGCCCTTCCCAAC
  AGTTGCGCAGCCTGAATGGCGAATGGCGCCTGATGCGGTATTTTCTCCTTACGCATCTGTGCGGTATTTC
  ACACCGCATATGGTGCACTCTCAGTACAATCTGCTCTGATGCCGCATAGTTAAGCCAGCCCCGACACCCG
  CCAACACCCGCTGACGCGCCCTGACGGGCTTGTCTGCTCCCGGCATCCGCTTACAGACAAGCTGTGACCG
  TCTCCGGGAGCTGCATGTGTCAGAGGTTTTCACCGTCATCACCGAAACGCGCGAGACGAAAGGGCCTCGT
  GATACGCCTATTTTTATAGGTTAATGTCATGATAATAATGGTTTCTTAGACGTCAGGTGGCACTTTTCGG
  GGAAATGTGCGCGGAACCCCTATTTGTTTATTTTTCTAAATACATTCAAATATGTATCCGCTCATGAGAC
  AATAACCCTGATAAATGCTTCAATAATATTGAAAAAGGAAGAGTATGAGTATTCAACATTTCCGTGTCGC
  CCTTATTCCCTTTTTTGCGGCATTTTGCCTTCCTGTTTTTGCTCACCCAGAAACGCTGGTGAAAGTAAAA
  GATGCTGAAGATCAGTTGGGTGCACGAGTGGGTTACATCGAACTGGATCTCAACAGCGGTAAGATCCTTG
  AGAGTTTTCGCCCCGAAGAACGTTTTCCAATGATGAGCACTTTTAAAGTTCTGCTATGTGGCGCGGTATT
  ATCCCGTATTGACGCCGGGCAAGAGCAACTCGGTCGCCGCATACACTATTCTCAGAATGACTTGGTTGAG
  TACTCACCAGTCACAGAAAAGCATCTTACGGATGGCATGACAGTAAGAGAATTATGCAGTGCTGCCATAA
  CCATGAGTGATAACACTGCGGCCAACTTACTTCTGACAACGATCGGAGGACCGAAGGAGCTAACCGCTTT
  TTTGCACAACATGGGGGATCATGTAACTCGCCTTGATCGTTGGGAACCGGAGCTGAATGAAGCCATACCA
  AACGACGAGCGTGACACCACGATGCCTGTAGCAATGGCAACAACGTTGCGCAAACTATTAACTGGCGAAC
  TACTTACTCTAGCTTCCCGGCAACAATTAATAGACTGGATGGAGGCGGATAAAGTTGCAGGACCACTTCT
  GCGCTCGGCCCTTCCGGCTGGCTGGTTTATTGCTGATAAATCTGGAGCCGGTGAGCGTGGGTCTCGCGGT
  ATCATTGCAGCACTGGGGCCAGATGGTAAGCCCTCCCGTATCGTAGTTATCTACACGACGGGGAGTCAGG
  CAACTATGGATGAACGAAATAGACAGATCGCTGAGATAGGTGCCTCACTGATTAAGCATTGGTAACTGTC
  AGACCAAGTTTACTCATATATACTTTAGATTGATTTAAAACTTCATTTTTAATTTAAAAGGATCTAGGTG
  AAGATCCTTTTTGATAATCTCATGACCAAAATCCCTTAACGTGAGTTTTCGTTCCACTGAGCGTCAGACC
  CCGTAGAAAAGATCAAAGGATCTTCTTGAGATCCTTTTTTTCTGCGCGTAATCTGCTGCTTGCAAACAAA
  AAAACCACCGCTACCAGCGGTGGTTTGTTTGCCGGATCAAGAGCTACCAACTCTTTTTCCGAAGGTAACT
  GGCTTCAGCAGAGCGCAGATACCAAATACTGTTCTTCTAGTGTAGCCGTAGTTAGGCCACCACTTCAAGA
  ACTCTGTAGCACCGCCTACATACCTCGCTCTGCTAATCCTGTTACCAGTGGCTGCTGCCAGTGGCGATAA
  GTCGTGTCTTACCGGGTTGGACTCAAGACGATAGTTACCGGATAAGGCGCAGCGGTCGGGCTGAACGGGG
  GGTTCGTGCACACAGCCCAGCTTGGAGCGAACGACCTACACCGAACTGAGATACCTACAGCGTGAGCTAT
  GAGAAAGCGCCACGCTTCCCGAAGGGAGAAAGGCGGACAGGTATCCGGTAAGCGGCAGGGTCGGAACAGG
  AGAGCGCACGAGGGAGCTTCCAGGGGGAAACGCCTGGTATCTTTATAGTCCTGTCGGGTTTCGCCACCTC
  TGACTTGAGCGTCGATTTTTGTGATGCTCGTCAGGGGGGCGGAGCCTATGGAAAAACGCCAGCAACGCGG
  CCTTTTTACGGTTCCTGGCCTTTTGCTGGCCTTTTGCTCACATGTTCTTTCCTGCGTTATCCCCTGATTC
  TGTGGATAACCGTATTACCGCCTTTGAGTGAGCTGATACCGCTCGCCGCAGCCGAACGACCGAGCGCAGC
  GAGTCAGTGAGCGAGGAAGCGGAAGA
features:
  - { id: "mbf_sample_puc19_lacz", name: lacZ-α, start: 216, end: 539, strand: "+", type: "CDS" }
  - { id: "mbf_sample_puc19_lac_prom", name: lac promoter, start: 142, end: 177, strand: "+", type: "promoter" }
  - { id: "mbf_sample_puc19_m13_fwd", name: M13 fwd, start: 290, end: 306, strand: "-", type: "primer_bind" }
  - { id: "mbf_sample_puc19_mcs", name: MCS, start: 233, end: 289, strand: "+", type: "misc_feature" }
  - { id: "mbf_sample_puc19_m13_rev", name: M13 rev, start: 204, end: 220, strand: "+", type: "primer_bind" }
  - { id: "mbf_sample_puc19_ampr", name: AmpR, start: 885, end: 1745, strand: "+", type: "CDS" }
  - { id: "mbf_sample_puc19_amp_prom", name: AmpR promoter, start: 780, end: 884, strand: "+", type: "promoter" }
  - { id: "mbf_sample_puc19_pmb1", name: pMB1 ori, start: 1916, end: 2504, strand: "+", type: "rep_origin" }
  - { name: "lac operator", start: 178, end: 198, strand: "+", type: protein_bind, notes: "lac repressor binding site (lacO); GenBank M77789.2 178..198." }`;

function puc19() {
  const read = parsePlasmid(PUC19_BLOCK);
  if (!read.ok) throw new Error(`the fixture doesn't read: ${read.errors.join(", ")}`);
  return read.plasmid;
}
const P = puc19();
const SEQ = P.sequence!;

// --- Sequences ----------------------------------------------------------------

test("the fixture is pUC19", () => {
  expect(P.name).toBe("pUC19");
  expect(P.length).toBe(2686);
  expect(P.topology).toBe("circular");
  expect(SEQ.length).toBe(2686);
  expect(P.features.length).toBeGreaterThan(5);
});

test("a strand reverses and complements", () => {
  expect(reverseComplement("GAATTC")).toBe("GAATTC");
  expect(reverseComplement("ACGTN")).toBe("NACGT");
  expect(reverseComplement(reverseComplement(SEQ))).toBe(SEQ);
});

test("bases translate by table 1", () => {
  expect(translate("ATGGCCTAA")).toBe("MA*");
  expect(translate("ATGUUUTAA")).toBe("MF*");
  expect(translate("ATGNNNTAA")).toBe("MX*");
  expect(translate("ATGCTNTAA")).toBe("ML*"); // every CTN is leucine
});

test("GC is measured the way a catalogue gives it", () => {
  expect(Math.round(gcShare(SEQ) * 1000) / 10).toBe(50.6);
  expect(Math.round((gcContent(SEQ) ?? 0) * 1000) / 10).toBe(50.6);
  expect(formatBp(2686)).toBe("2,686");
});

test("pUC19's long reading frames are found", () => {
  const found = findOrfs(SEQ, 75);
  expect(found.length).toBeGreaterThan(0);
  expect(found.some((o) => o.aa > 250)).toBe(true); // bla, 286 aa
  for (const o of found) {
    expect(o.start).toBeGreaterThan(0);
    expect(o.end).toBeLessThan(SEQ.length + 1);
  }
});

test("a short oligo melts by the Wallace rule", () => {
  expect(meltingTemp("ACGTACGTAC")).toBe(30);
  expect(Math.round(meltingTemp("GTAAAACGACGGCCAGT"))).toBe(46);
});

// --- Enzymes and digests -------------------------------------------------------

test("the catalogue is REBASE's", () => {
  expect(ENZYMES.length).toBeGreaterThan(200);
  expect(COMMON.length).toBe(30);
  const e = findEnzyme("ecori")!;
  expect(e.site).toBe("GAATTC");
  expect(e.top).toBe(1);
  expect(e.bottom).toBe(5);
  expect(e.palindromic).toBe(true);
  expect(findEnzyme("Frobnicase")).toBe(null);
});

test("EcoRI cuts pUC19 once, in the polylinker", () => {
  const sites = findSites(SEQ, [findEnzyme("EcoRI")!], "circular");
  expect(sites.length).toBe(1);
  expect(SEQ.slice(sites[0].start - 1, sites[0].start + 5)).toBe("GAATTC");
});

test("EcoRI and PvuII cut pUC19 into three", () => {
  const picks = [findEnzyme("EcoRI")!, findEnzyme("PvuII")!];
  const sites = findSites(SEQ, picks, "circular");
  const pieces = digest(SEQ, sites, "circular");
  expect(pieces.map((f) => f.length).sort((a, b) => b - a)).toEqual([2364, 230, 92]);
  expect(pieces.reduce((a, f) => a + f.length, 0)).toBe(2686);
  expect(bands(pieces).length).toBe(3);
});

test("a single cut opens the circle, it doesn't halve it", () => {
  const sites = findSites(SEQ, [findEnzyme("EcoRI")!], "circular");
  const pieces = digest(SEQ, sites, "circular");
  expect(pieces.length).toBe(1);
  expect(pieces[0].length).toBe(2686);
  expect(pieces[0].left.overhang).toBe("AATT");
});

test("pUC19's unique cutters are the ones the map shows", () => {
  const names = new Set(uniqueCutters(findSites(SEQ, ENZYMES, "circular")).map((s) => s.enzyme.name));
  expect(names.has("ScaI")).toBe(true);
  expect(names.has("NdeI")).toBe(true);
  expect(names.has("PvuII")).toBe(false); // it cuts twice
});

test("a Type IIS enzyme cuts outside its site", () => {
  const sites = findSites("GGTCTCAAAAAAA", [findEnzyme("BsaI")!], "linear");
  expect(sites.length).toBe(1);
  expect(sites[0].topCut).toBe(7);
  expect(findSites("GGTCTCAA", [findEnzyme("BsaI")!], "linear").length).toBe(0);
});

// --- Primers and PCR -----------------------------------------------------------

test("a pair is designed for a stretch of pUC19", () => {
  const pairs = designPairs(SEQ, 469, 813, { topology: "circular" }, 5);
  expect(pairs.length).toBeGreaterThan(0);
  const best = pairs[0];
  expect(best.product).toBeGreaterThanOrEqual(345); // the primers sit outside the target
  expect(best.forward.tm).toBeGreaterThan(50);
  expect(Math.abs(best.forward.tm - best.reverse.tm)).toBeLessThan(5);
});

test("a PCR gives back the piece between the primers", () => {
  const pairs = designPairs(SEQ, 469, 813, { topology: "circular" }, 1);
  const made = pcr(SEQ, pairs[0].forward.sequence, pairs[0].reverse.sequence, "circular");
  expect(made.length).toBe(1);
  expect(made[0].length).toBe(pairs[0].product);
});

test("a primer's trouble is named", () => {
  expect(longestRun("AAGGGGGGTT")).toBe(6);
  expect(tm("GTAAAACGACGGCCAGT")).toBeGreaterThan(50);
  expect(hairpin("GGGGCCCCTTTTGGGGCCCC")).toBeLessThan(0); // a hairpin costs free energy
});

// --- Alignment ------------------------------------------------------------------

test("a sequence lines up against itself", () => {
  const lined = alignGlobal(SEQ.slice(0, 400), SEQ.slice(0, 400));
  if ("trouble" in lined) throw new Error(lined.trouble);
  expect(lined.identity).toBe(1);
});

test("a read lands where it was taken from", () => {
  const hit = mapRead(SEQ.slice(600, 900), SEQ);
  if ("trouble" in hit) throw new Error(hit.trouble);
  expect(hit.strand).toBe(1);
  expect(hit.alignment.aStart).toBe(601);
  expect(hit.alignment.aEnd).toBe(900);
  expect(hit.alignment.identity).toBe(1);
});

test("a read off the other strand says so", () => {
  const hit = mapRead(reverseComplement(SEQ.slice(700, 1300)), SEQ);
  if ("trouble" in hit) throw new Error(hit.trouble);
  expect(hit.strand).toBe(-1);
  expect(hit.alignment.aStart).toBe(701);
  expect(hit.alignment.aEnd).toBe(1300);
});

test("several sequences make one block", () => {
  const block = msa([
    { name: "a", sequence: SEQ.slice(0, 200) },
    { name: "b", sequence: SEQ.slice(0, 100) + SEQ.slice(110, 200) },
    { name: "c", sequence: SEQ.slice(0, 200) },
  ]);
  if ("trouble" in block) throw new Error(block.trouble);
  expect(block.rows.length).toBe(3);
  expect(new Set(block.rows.map((r) => r.length)).size).toBe(1);
  expect(block.consensus.length).toBe(block.rows[0].length);
});

// --- Codons ---------------------------------------------------------------------

test("five usage tables, 64 codons each, and every family whole", () => {
  expect(TABLES.length).toBe(5);
  for (const t of TABLES) expect(Object.keys(USAGE[t.id]).length).toBe(64);
  expect(codonsFor("L").length).toBe(6);
  expect(codonsFor("M").length).toBe(1);
  expect(cai("ATGAAA", "ecoli")).toBeGreaterThan(0);
});

test("optimizing keeps the protein and raises the CAI", () => {
  const cds = SEQ.slice(1626, 1626 + 300);
  const made = optimize(cds, { table: "ecoli", avoid: ["EcoRI", "BamHI", "XhoI", "NdeI"], maxRun: 6, gcTarget: 0.55 });
  if ("error" in made) throw new Error(made.error);
  expect(translate(made.sequence)).toBe(translate(cds));
  expect(made.cai.after).toBeGreaterThan(made.cai.before);
  expect(made.left).toEqual([]);
  for (const name of ["EcoRI", "BamHI", "XhoI", "NdeI"]) {
    expect(findSites(made.sequence, [findEnzyme(name)!], "linear").length).toBe(0);
  }
});

test("optimizing refuses what isn't a coding sequence", () => {
  expect("error" in optimize("ATGGC")).toBe(true);
  expect("error" in optimize("ATGNNNTAA")).toBe(true);
});

// --- CRISPR ----------------------------------------------------------------------

test("CRISPRater scores a known guide", () => {
  expect(Math.round(crisprater("GGCCGAGATGTCTCGCTCCG")! * 10000) / 10000).toBe(0.8052);
  expect(crisprater("GGCC")).toBe(null);
});

test("guides sit where their PAM is", () => {
  const profile = profileOf("spcas9")!;
  const found = findGuides(SEQ, { profile, topology: "circular", limit: 500 });
  if ("error" in found) throw new Error(found.error);
  expect(found.length).toBeGreaterThan(100);
  for (const g of found.slice(0, 30)) {
    expect(g.spacer.length).toBe(20);
    expect(g.pam.length).toBe(3);
    expect(g.pam.slice(1)).toBe("GG");
  }
  for (let i = 1; i < found.length; i++) {
    expect(found[i - 1].score).toBeGreaterThanOrEqual(found[i].score);
  }
});

test("a PAM of one's own is taken", () => {
  const own = customProfile("TTTV", 23);
  if ("error" in own) throw new Error(own.error);
  const found = findGuides(SEQ, { profile: own, topology: "circular", limit: 10 });
  if ("error" in found) throw new Error(found.error);
  for (const g of found) expect(g.spacer.length).toBe(23);
});

// --- Plates and the notebook ------------------------------------------------------

test("a well's address reads both ways", () => {
  expect(wellAt("A1")).toEqual({ row: 0, column: 0 });
  expect(wellAt("H12")).toEqual({ row: 7, column: 11 });
  expect(wellAt("AA3")).toEqual({ row: 26, column: 2 });
  expect(wellAt("1A")).toBe(null);
  expect(wellId(0, 0)).toBe("A1");
  expect(wellId(26, 2)).toBe("AA3");
});

test("a plate reads, and a well outside it doesn't", () => {
  const read = parsePlate("format: 96\nwells:\n  A1: pUC19\n  H12: empty\n");
  if (!read.ok) throw new Error(read.errors.join(", "));
  expect(read.plate.rows).toBe(8);
  expect(read.plate.columns).toBe(12);
  expect(read.plate.wells.length).toBe(2);
  expect(parsePlate("format: 96\nwells:\n  J1: x\n").ok).toBe(false);
  expect(parsePlate("format: 97\n").ok).toBe(false);
});

test("the notebook writes one line a time, in order", () => {
  const when = new Date(2026, 3, 30, 9, 5);
  expect(entryPath(when)).toBe("Notebook/2026-04-30.md");
  const line = logLine(when, "digested pUC19", ["Plasmids/pUC19.md"]);
  expect(line).toContain("digested pUC19");
  expect(line).toContain("[[Plasmids/pUC19]]");
  const first = addToLog("# Tuesday\n", line, "Log");
  expect(first).toContain("## Log");
  const second = addToLog(first, logLine(when, "ran a gel"), "Log");
  expect(second.indexOf("digested pUC19")).toBeLessThan(second.indexOf("ran a gel"));
});

test("the library finds a primer table and searches by words", () => {
  const rows = primerRows("| Name | Sequence |\n| --- | --- |\n| M13-F | GTAAAACGACGGCCAGT |\n| note | hello |\n");
  expect(rows.length).toBe(1);
  expect(rows[0].name).toBe("M13-F");
  const entry = { path: "Plasmids/pET-28a.md", name: "pET-28a(+)", kind: "plasmid" as const, folder: "Plasmids", size: 5369, tags: ["plasmid"] };
  expect(matches(entry, "pet 28")).toBe(true);
  expect(matches(entry, "puc")).toBe(false);
  expect(projects([entry]).length).toBe(1);
});

// --- The lab's own tables ----------------------------------------------------------

test("a catalogue's site spellings read", () => {
  const ecoRI = readSite("LabI", "G^AATT_C");
  if ("error" in ecoRI) throw new Error(ecoRI.error);
  expect(ecoRI.site).toBe("GAATTC");
  expect(ecoRI.top).toBe(1);
  expect(ecoRI.bottom).toBe(5);
  const pstI = readSite("LabII", "C_TGCA^G");
  if ("error" in pstI) throw new Error(pstI.error);
  expect(pstI.top).toBe(5);
  expect(pstI.bottom).toBe(1);
  const bsaI = readSite("LabIII", "GGTCTC(1/5)");
  if ("error" in bsaI) throw new Error(bsaI.error);
  expect(bsaI.top).toBe(7);
  expect(bsaI.bottom).toBe(11);
  expect("error" in readSite("LabIV", "GAXTTC")).toBe(true);
});

test("a lab's enzyme cuts like the one it copies, and gives the name back", () => {
  const read = readEnzymeNote("| Name | Site |\n| --- | --- |\n| LabI | `G^AATT_C` |\n");
  expect(read.errors).toEqual([]);
  expect(read.enzymes.length).toBe(1);
  const mine = findSites(SEQ, read.enzymes, "circular").map((s) => s.topCut);
  const theirs = findSites(SEQ, [findEnzyme("EcoRI")!], "circular").map((s) => s.topCut);
  expect(mine).toEqual(theirs);
  registerEnzymes(read.enzymes);
  expect(allEnzymes().some((e) => e.name === "LabI")).toBe(true);
  registerEnzymes([]);
  expect(allEnzymes().some((e) => e.name === "LabI")).toBe(false);
  expect(findEnzyme("EcoRI")!.site).toBe("GAATTC");
});

test("colours are checked", () => {
  const read = readColourNote("| Type | Colour |\n| --- | --- |\n| CDS | `#4f7fd9` |\n| promoter | blue |\n");
  expect(read.colors["CDS"]).toBe("#4f7fd9");
  expect(read.errors.length).toBe(1);
});

// --- Export ---------------------------------------------------------------------

test("CSV quotes what it must and never hands over a formula", () => {
  expect(cell("plain")).toBe("plain");
  expect(cell('say "hi", twice')).toBe('"say ""hi"", twice"');
  expect(cell("=SUM(A1)")).toContain("'=SUM(A1)");
  expect(toCsv(["a", "b"], [["1", "2"]])).toBe("a,b\r\n1,2\r\n");
  expect(featuresCsv(P)).toContain("AmpR");
});

test("a map is written as SVG", () => {
  const drawn = mapSvg(P, { kind: "circular", width: 480 });
  expect(drawn.startsWith("<svg")).toBe(true);
  expect(drawn).toContain("</svg>");
  expect(drawn).toContain("AmpR");
  expect(svgSize(P, { kind: "circular", width: 480 }).width).toBe(480);
});

test("a template fills in, and the plasmid one reads back", () => {
  expect(fill("# {{name}} on {{date}} {{unknown}}", { name: "p1", date: "2026-04-30", time: "09:05" }))
    .toBe("# p1 on 2026-04-30 {{unknown}}");
  expect(BUILT_IN.length).toBe(4);
  const plasmid = BUILT_IN.find((t) => t.id === "plasmid")!;
  const body = fill(plasmid.body, { name: "p1", date: "2026-04-30", time: "09:05" });
  const blocks = plasmidBlocks(body);
  expect(blocks.length).toBe(1);
  expect(parsePlasmid(blocks[0]).ok).toBe(true);
  expect(blockSpans(body, "plasmid").length).toBe(1);
});

// --- Files it reads ----------------------------------------------------------------

test("a file that is no SnapGene file is refused", () => {
  expect("error" in parseDna(new Uint8Array(4))).toBe(true);
  const fake = new Uint8Array(20);
  fake.set([0x4e, 0x6f, 0x74, 0x53, 0x6e, 0x61, 0x70, 0x47], 5);
  expect("error" in parseDna(fake)).toBe(true);
});

test("a PDB file gives a backbone", () => {
  const pdb = [
    "HEADER    HYDROLASE                               01-JAN-00   1ABC",
    "TITLE     A SMALL THING",
    "HELIX    1   1 ALA A    1  ALA A    3  1",
    "ATOM      1  N   ALA A   1       0.000   0.000   0.000  1.00  0.00           N",
    "ATOM      2  CA  ALA A   1       1.000   0.000   0.000  1.00  0.00           C",
    "ATOM      3  CA  ALA A   2       4.800   0.000   0.000  1.00  0.00           C",
    "ATOM      4  CA  ALA A   3       8.600   0.000   0.000  1.00  0.00           C",
    "ATOM      5  CA  ALA B   1      40.000   0.000   0.000  1.00  0.00           C",
    "END",
  ].join("\n");
  const read = parsePdb(pdb);
  if ("error" in read) throw new Error(read.error);
  expect(read.id).toBe("1ABC");
  expect(read.residues.length).toBe(4);
  expect(read.chains).toEqual(["A", "B"]);
  expect(read.residues[0].fold).toBe("helix");
  const runs = strands(read);
  expect(runs.length).toBe(1); // chain B's lone residue is no line
  expect(runs[0]).toEqual({ from: 0, to: 2 });
  expect(summary(read)).toContain("4 residues");
  const points = project(read, { y: 0, x: 0 }, { width: 200, height: 200 }, 1);
  expect(points.length).toBe(4);
  for (const p of points) {
    expect(p.x).toBeGreaterThanOrEqual(0);
    expect(p.x).toBeLessThanOrEqual(200);
  }
  expect("error" in parsePdb("data_1abc\n_cell.length_a 1\n")).toBe(true);
});

// --- What it asks the net -------------------------------------------------------------

test("an accession is checked before anything is sent", () => {
  expect(accessionTrouble("M77789.2")).toBe(null);
  expect(accessionTrouble("P12345")).not.toBe(null); // UniProt
  expect(accessionTrouble("a b")).not.toBe(null);
  expect(addgeneTrouble("https://www.addgene.org/12345/")).toBe(null);
  expect(addgeneTrouble("http://www.addgene.org/12345/")).not.toBe(null);
  expect(addgeneTrouble("https://example.com/12345/")).not.toBe(null);
});

test("BLAST's answers are read", () => {
  expect(blastBody("ACGT", "megablast")).toContain("CMD=Put");
  expect(readSubmit("    RID = ABC123\n    RTOE = 20\n")).toEqual({ rid: "ABC123", wait: 20 });
  expect(readStatus("Status=WAITING")).toBe("waiting");
  expect(readStatus("Status=READY")).toBe("ready");
  const xml = "<BlastOutput><Hit><Hit_accession>L09137</Hit_accession>"
    + "<Hit_def>pUC19 &amp; friends</Hit_def><Hit_hsps><Hsp><Hsp_bit-score>500</Hsp_bit-score>"
    + "<Hsp_evalue>0</Hsp_evalue><Hsp_identity>280</Hsp_identity><Hsp_align-len>280</Hsp_align-len>"
    + "</Hsp></Hit_hsps></Hit></BlastOutput>";
  const hits = readHits(xml);
  expect(hits.length).toBe(1);
  expect(hits[0].title).toBe("pUC19 & friends");
  expect(hits[0].accession).toBe("L09137");
  expect(hits[0].identity).toBe(1);
});

// --- The agent's tools -----------------------------------------------------------------

test("the twelve tools answer about the vault's plasmids", async () => {
  const notes = [{ path: "Plasmids/pUC19.md", plasmid: P }];
  const annotated: string[] = [];
  const tools = molbioTools({
    list: async () => notes.map((n) => ({ path: n.path, name: n.plasmid.name, length: n.plasmid.length })),
    find: async (wanted: string) => {
      const hit = notes.find((n) => n.plasmid.name.toLowerCase().includes(wanted.toLowerCase()) || n.path === wanted);
      return hit ? { plasmid: hit.plasmid, path: hit.path } : { error: `no plasmid called ${wanted} in this vault` };
    },
    annotate: async (path: string) => { annotated.push(path); return 1; },
  });
  expect(Object.keys(tools).length).toBe(12);

  expect(await tools.molbio_plasmids({})).toContain("pUC19");
  const one = await tools.molbio_plasmid({ plasmid: "puc19" });
  expect(one).toContain("2,686 bp");
  expect(one).toContain("AmpR");
  expect(one.includes(SEQ.slice(0, 40))).toBe(false);
  expect(await tools.molbio_plasmid({ plasmid: "pBR322" })).toContain("no plasmid called pBR322");

  expect(await tools.molbio_digest({ plasmid: "pUC19", enzymes: "EcoRI, PvuII" })).toContain("3 fragments");
  expect(await tools.molbio_digest({ plasmid: "pUC19", enzymes: "NotI" })).toContain("None of those enzymes cut");
  expect(await tools.molbio_sites({ plasmid: "pUC19", enzymes: "all", unique: true })).toContain("ScaI");
  expect(await tools.molbio_tm({ sequence: "GTAAAACGACGGCCAGT" })).toContain("\u00b0C");
  expect(await tools.molbio_enzyme({ name: "EcoRI" })).toContain("GAATTC");
  expect(await tools.molbio_annotate({ plasmid: "pUC19" })).toBeTruthy();
  expect(annotated).toEqual(["Plasmids/pUC19.md"]);
});
