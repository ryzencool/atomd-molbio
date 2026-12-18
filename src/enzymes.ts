// Restriction enzymes: the table, and where each one nicks the two strands.
//
// Each row is "name|recognition|overhang" with an optional suffix:
//   |C<top>,<bottom>  cut boundaries inside the motif, when they are not symmetric
//   |S<top>,<bottom>,<overhang length>,<5 or 3>  a Type IIS enzyme, cutting outside
//   |M<state>         the enzyme needs that methylation state to cut
// Overhang is positive for a 5' overhang, negative for a 3' one, 0 for blunt.
// The table is ported from obsidian-molbio (MIT), which curated it from NEB/REBASE.

import { reverseComplement } from "./seq";

export type Methylation = "dam-methylated" | "dam-unmethylated" | "dcm-methylated" | "dcm-unmethylated";

export type Enzyme = {
  name: string;
  /** Recognition sequence 5'→3', uppercase, may hold IUPAC codes. */
  site: string;
  /** 5' overhang (positive), 3' overhang (negative) or blunt (0). */
  overhang: number;
  /** Top-strand nick, counted in bases from the start of the recognition sequence. */
  top: number;
  /** Bottom-strand nick, counted the same way. */
  bottom: number;
  /** True when the enzyme cuts outside its recognition sequence. */
  typeIIs: boolean;
  /** True when the recognition sequence is its own reverse complement. */
  palindromic: boolean;
  /** Set when the enzyme only cuts DNA in this methylation state. */
  needs?: Methylation;
};

const ROWS: readonly string[] = [
  "EcoRI|GAATTC|4",
  "BamHI|GGATCC|4",
  "HindIII|AAGCTT|4",
  "NotI|GCGGCCGC|4",
  "XhoI|CTCGAG|4",
  "SalI|GTCGAC|4",
  "PstI|CTGCAG|-4",
  "KpnI|GGTACC|-4",
  "SmaI|CCCGGG|0",
  "XbaI|TCTAGA|4",
  "NcoI|CCATGG|4",
  "NdeI|CATATG|2",
  "SpeI|ACTAGT|4",
  "NheI|GCTAGC|4",
  "SacI|GAGCTC|-4",
  "SphI|GCATGC|-4",
  "BglII|AGATCT|4",
  "ApaI|GGGCCC|-4",
  "ClaI|ATCGAT|2",
  "MluI|ACGCGT|4",
  "AgeI|ACCGGT|4",
  "AflII|CTTAAG|4",
  "BssHII|GCGCGC|4",
  "EagI|CGGCCG|4",
  "FseI|GGCCGGCC|-4",
  "PacI|TTAATTAA|-2",
  "PmeI|GTTTAAAC|0",
  "AscI|GGCGCGCC|4",
  "SbfI|CCTGCAGG|-4",
  "SwaI|ATTTAAAT|0",
  "AatII|GACGTC|-4",
  "AccI|GTMKAC|2",
  "Acc65I|GGTACC|4",
  "AciI|CCGC|2|C1,3",
  "AclI|AACGTT|2",
  "AfeI|AGCGCT|0",
  "AflIII|ACRYGT|4",
  "AluI|AGCT|0",
  "AlwNI|CAGNNNCTG|-3",
  "ApaLI|GTGCAC|4",
  "ApoI|RAATTY|4",
  "AseI|ATTAAT|2",
  "AvaI|CYCGRG|4",
  "AvaII|GGWCC|3",
  "AvrII|CCTAGG|4",
  "BanI|GGYRCC|4",
  "BanII|GRGCYC|-4",
  "BclI|TGATCA|4",
  "BglI|GCCNNNNNGGC|-3",
  "BmtI|GCTAGC|-4",
  "BsiEI|CGRYCG|-2",
  "BsiHKAI|GWGCWC|-4",
  "BsiWI|CGTACG|4",
  "BspDI|ATCGAT|2",
  "BspEI|TCCGGA|4",
  "BspHI|TCATGA|4",
  "BsrBI|CCGCTC|0",
  "BsrGI|TGTACA|4",
  "BstBI|TTCGAA|2",
  "BstEII|GGTNACC|5",
  "BstXI|CCANNNNNNTGG|-4",
  "BstYI|RGATCY|4",
  "BstZ17I|GTATAC|0",
  "Cac8I|GCNNGC|0",
  "CviAII|CATG|2",
  "Cfr9I|CCCGGG|4",
  "DdeI|CTNAG|3",
  "DpnI|GATC|0|Mdam-methylated",
  "DraI|TTTAAA|0",
  "DraIII|CACNNNGTG|-3",
  "DrdI|GACNNNNNNGTC|-2",
  "EaeI|YGGCCR|4",
  "EcoNI|CCTNNNNNAGG|1",
  "EcoO109I|RGGNCCY|3",
  "EcoRV|GATATC|0",
  "FspI|TGCGCA|0",
  "FspAI|RTGCGCAY|0",
  "HaeII|RGCGCY|-4",
  "HaeIII|GGCC|0",
  "HhaI|GCGC|-2",
  "HincII|GTYRAC|0",
  "HinfI|GANTC|3",
  "HpaI|GTTAAC|0",
  "HpaII|CCGG|2",
  "Hpy99I|CGWCG|-5",
  "Hpy188I|TCNGA|-1",
  "KasI|GGCGCC|4",
  "KflI|GGGWCCC|3",
  "MboI|GATC|4|Mdam-unmethylated",
  "MfeI|CAATTG|4",
  "MscI|TGGCCA|0",
  "MseI|TTAA|2",
  "MspA1I|CMGCKG|0",
  "MspI|CCGG|2",
  "NaeI|GCCGGC|0",
  "NarI|GGCGCC|2",
  "NciI|CCSGG|1",
  "NgoMIV|GCCGGC|4",
  "NlaIII|CATG|-4",
  "NlaIV|GGNNCC|0",
  "NruI|TCGCGA|0",
  "NsiI|ATGCAT|-4",
  "NspI|RCATGY|-4",
  "PciI|ACATGT|4",
  "PflMI|CCANNNNNTGG|-3",
  "PmlI|CACGTG|0",
  "PpuMI|RGGWCCY|3",
  "PsiI|TTATAA|0",
  "PspOMI|GGGCCC|4",
  "PvuI|CGATCG|-2",
  "PvuII|CAGCTG|0",
  "RsaI|GTAC|0",
  "RsrII|CGGWCCG|3",
  "SacII|CCGCGG|-2",
  "Sau96I|GGNCC|3",
  "ScaI|AGTACT|0",
  "ScrFI|CCNGG|1",
  "SexAI|ACCWGGT|5",
  "SfcI|CTRYAG|4",
  "SgrAI|CRCCGGYG|4",
  "SmlI|CTYRAG|4",
  "SnaBI|TACGTA|0",
  "SspI|AATATT|0",
  "StuI|AGGCCT|0",
  "StyI|CCWWGG|4",
  "TaqI|TCGA|2",
  "Tsp509I|AATT|4",
  "TspMI|CCCGGG|4",
  "XcmI|CCANNNNNNNNNTGG|-1",
  "XmaI|CCCGGG|4",
  "XmnI|GAANNNNTTC|0",
  "ZraI|GACGTC|0",
  "AhdI|GACNNNNNGTC|-1",
  "ApaBI|GCANNNNNTGC|-5",
  "AsiSI|GCGATCGC|-2",
  "BfaI|CTAG|2",
  "BfuCI|GATC|4",
  "BmgBI|CACGTC|0",
  "BsaBI|GATNNNNATC|0",
  "BsaHI|GRCGYC|2",
  "BsaJI|CCNNGG|4",
  "BsaWI|WCCGGW|4",
  "BsbI|CAACAC|-2|S21,19,2,3",
  "BslI|CCNNNNNNNGG|-3",
  "Bsp1286I|GDGCHC|-4",
  "BsrDI|GCAATG|-2|S2,0,2,3",
  "BsrFI|RCCGGY|4",
  "BssKI|CCNGG|5",
  "BstAPI|GCANNNNNTGC|-3",
  "BstNI|CCWGG|1",
  "BstUI|CGCG|0",
  "Csp6I|GTAC|2",
  "CviKI-1|RGCY|0",
  "DpnII|GATC|4|Mdam-unmethylated",
  "Eam1105I|GACNNNNNGTC|-1",
  "EcoT22I|ATGCAT|-4",
  "Fnu4HI|GCNGC|1",
  "FriOI|GRGCYC|-4",
  "HpyCH4III|ACNGT|-1",
  "HpyCH4IV|ACGT|2",
  "HpyCH4V|TGCA|0",
  "Hpy166II|GTNNAC|0",
  "Hpy188III|TCNNGA|2",
  "MaeII|ACGT|2",
  "MaeIII|GTNAC|5",
  "MluCI|AATT|4",
  "Mph1103I|ATGCAT|-4",
  "MreI|CGCCGGCG|4",
  "MroI|TCCGGA|4",
  "MslI|CAYNNNNRTG|0",
  "MvaI|CCWGG|1",
  "Mva1269I|GAATGC|-2|S1,-1,2,3",
  "OliI|CACNNNNGTG|0",
  "PciSI|GCTCTTC|3|S1,4,3,5",
  "PflFI|GACNNNGTC|1",
  "PluTI|GGCGCC|-4",
  "PshAI|GACNNNNGTC|0",
  "PspGI|CCWGG|5",
  "PspXI|VCTCGAGB|4",
  "SfiI|GGCCNNNNNGGCC|-3",
  "SgfI|GCGATCGC|-2",
  "SgrDI|CGTCGACG|4",
  "SrfI|GCCCGGGC|0",
  "Sse8647I|AGGWCCT|3",
  "TfiI|GAWTC|3",
  "TseI|GCWGC|3",
  "VspI|ATTAAT|2",
  "XhoII|RGATCY|4",
  "XspI|CTAG|2",
  "CfrI|YGGCCR|4",
  "EcoRII|CCWGG|5",
  "HindII|GTYRAC|0",
  "Tth111I|GACNNNGTC|1",
  "BetI|WCCGGW|4",
  "PaeR7I|CTCGAG|4",
  "BsaI|GGTCTC|4|S1,5,4,5",
  "BsmBI|CGTCTC|4|S1,5,4,5",
  "Esp3I|CGTCTC|4|S1,5,4,5",
  "SapI|GCTCTTC|3|S1,4,3,5",
  "BbsI|GAAGAC|4|S2,6,4,5",
  "AarI|CACCTGC|4|S4,8,4,5",
  "PaqCI|CACCTGC|4|S4,8,4,5",
  "BsmI|GAATGC|-2|S1,-1,2,3",
  "BseYI|CCCAGC|4|S-5,-1,4,5",
  "BsgI|GTGCAG|-2|S16,14,2,3",
  "GsuI|CTGGAG|-2|S16,14,2,3",
  "MnlI|CCTC|-1|S7,6,1,3",];

/** Where the two nicks fall when the table does not say. */
function defaultCuts(len: number, overhang: number): [number, number] {
  let top: number;
  if (overhang > 0) top = Math.round((len - overhang) / 2);
  else if (overhang < 0) top = Math.round(len - (len + overhang) / 2);
  else top = Math.round(len / 2);
  return [top, top + overhang];
}

function readRow(row: string): Enzyme {
  const parts = row.split("|");
  const name = parts[0];
  const site = parts[1];
  const overhang = Number(parts[2]);
  let top: number;
  let bottom: number;
  let typeIIs = false;
  let needs: Methylation | undefined;
  [top, bottom] = defaultCuts(site.length, overhang);
  for (const extra of parts.slice(3)) {
    const kind = extra[0];
    const rest = extra.slice(1);
    if (kind === "C") {
      const [a, b] = rest.split(",").map(Number);
      top = a;
      bottom = b;
    } else if (kind === "S") {
      const [a, b] = rest.split(",").map(Number);
      // Type IIS offsets are counted from the 3' end of the recognition sequence.
      top = site.length + a;
      bottom = site.length + b;
      typeIIs = true;
    } else if (kind === "M") {
      needs = rest as Methylation;
    }
  }
  return { name, site, overhang, top, bottom, typeIIs, palindromic: reverseComplement(site) === site, needs };
}

/** Every enzyme the plugin knows, in table order. */
export const ENZYMES: readonly Enzyme[] = ROWS.map(readRow);

/** The enzymes that turn up in ordinary cloning vectors, first in the table. */
export const COMMON: readonly Enzyme[] = ENZYMES.slice(0, 30);

const BY_NAME = new Map(ENZYMES.map((e) => [e.name.toLowerCase(), e]));

/** The enzymes a lab added for itself, in the order they were read. */
let custom: readonly Enzyme[] = [];

/** Takes the lab's own enzymes, replacing whatever was registered before.
 * One named like a built-in stands in its place. */
export function registerEnzymes(list: readonly Enzyme[]): void {
  for (const e of custom) {
    const key = e.name.toLowerCase();
    // One that stood in for a built-in gives the name back.
    const built = ENZYMES.find((b) => b.name.toLowerCase() === key);
    if (built) BY_NAME.set(key, built);
    else BY_NAME.delete(key);
  }
  custom = list;
  for (const e of list) BY_NAME.set(e.name.toLowerCase(), e);
}

export function customEnzymes(): readonly Enzyme[] {
  return custom;
}

/** Every enzyme to choose from: the table's, and the lab's own first. */
export function allEnzymes(): readonly Enzyme[] {
  const mine = new Set(custom.map((e) => e.name.toLowerCase()));
  return [...custom, ...ENZYMES.filter((e) => !mine.has(e.name.toLowerCase()))];
}

export function findEnzyme(name: string): Enzyme | null {
  return BY_NAME.get(name.trim().toLowerCase()) ?? null;
}

/** Read a comma- or space-separated list of names; unknown names come back separately. */
export function readEnzymeList(text: string): { enzymes: Enzyme[]; unknown: string[] } {
  const enzymes: Enzyme[] = [];
  const unknown: string[] = [];
  const seen = new Set<string>();
  for (const raw of text.split(/[,;\s]+/)) {
    const name = raw.trim();
    if (!name) continue;
    const key = name.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    const found = findEnzyme(name);
    if (found) enzymes.push(found);
    else unknown.push(name);
  }
  return { enzymes, unknown };
}

/** The enzymes a block asks for: "MCS" for the common set, "all", or names. */
export function chooseEnzymes(choice: "MCS" | "all" | readonly string[] | null | undefined): Enzyme[] {
  if (!choice) return [];
  if (choice === "MCS") return [...COMMON];
  if (choice === "all") return [...ENZYMES];
  return readEnzymeList(choice.join(",")).enzymes;
}

/** How a block writes which enzymes it wants: `MCS`, `all`, a name or a list. */
export function readChoice(raw: unknown): "MCS" | "all" | string[] | null {
  if (raw == null || raw === false) return null;
  if (Array.isArray(raw)) {
    const names = raw.map((x) => String(x).trim()).filter(Boolean);
    return names.length ? names : null;
  }
  const s = String(raw).trim();
  if (!s) return null;
  if (s.toLowerCase() === "mcs" || raw === true) return "MCS";
  if (s.toLowerCase() === "all") return "all";
  const names = s.split(/[,;\s]+/).filter(Boolean);
  return names.length ? names : null;
}
