// A library of common features, and finding them in a sequence.
//
// Each entry is a canonical stretch of DNA that marks a part: a promoter,
// a resistance gene, a tag. Auto-annotation looks for these on both
// strands, exactly, so what it writes into a note is a fact about the
// bases rather than a guess. The library is ported from obsidian-molbio
// (MIT), which cites a GenBank record for each entry.
import { reverseComplement } from "./seq";
import type { Feature, Strand } from "./plasmid";

export type LibraryFeature = {
  name: string;
  /** Its INSDC feature key, as GenBank writes it. */
  type: string;
  /** The canonical bases, 5′→3′. */
  sequence: string;
  /** Set when the bases are a signature, not the whole part. */
  partial?: boolean;
  /** Where the canonical bases come from. */
  note?: string;
};

export const LIBRARY: readonly LibraryFeature[] = [
  { name: "T7 promoter", type: "promoter", sequence: "TAATACGACTCACTATAGGG", note: "T7 RNA polymerase promoter (phage T7 phi10 promoter); GenBank NC_001604.1 22887..22906." },
  { name: "T3 promoter", type: "promoter", sequence: "AATTAACCCTCACTAAAGGG", note: "T3 RNA polymerase promoter; GenBank X52328.1 complement(772..791)." },
  { name: "SP6 promoter", type: "promoter", sequence: "ATTTAGGTGACACTATAGAA", note: "SP6 RNA polymerase promoter; GenBank X65304.3 complement(67..86)." },
  { name: "lac promoter", type: "promoter", sequence: "TTTACACTTTATGCTTCCGGCTCGTATGTTGTGTGG", note: "E. coli lac operon promoter (-35 to +1); GenBank M77789.2 142..177." },
  { name: "AmpR promoter", type: "promoter", sequence: "CGCGGAACCCCTATTTGTTTATTTTTCTAAATACATTCAAATATGTATCCGCTCATGAGACAATAACCCTGATAAATGCTTCAATAATATTGAAAAAGGAAGAGT", note: "Beta-lactamase (bla) promoter region of pBR322, including the annotated natural promoter P3; identical to pUC19 780..884; GenBank J01749.1 complement(4154..4258)." },
  { name: "tac promoter", type: "promoter", sequence: "TTGACAATTAATCATCGGCTCGTATAATGTGTGG", note: "Hybrid trp-lac (tac) promoter; GenBank U13853.1 183..216." },
  { name: "CMV promoter (core)", type: "promoter", sequence: "GTTGACATTGATTATTGACTAGTTATTAATAGTAATCAATTACGGGGTCATTAGTTCATAGCC", note: "Human cytomegalovirus immediate-early enhancer/promoter core region; GenBank X17403.1 complement(174269..174331)." },
  { name: "T7 terminator", type: "terminator", sequence: "CTAGCATAACCCCTTGGGGCCTCTAAACGGGTCTTGAGGGGTTTTTTG", note: "T7 phage transcription terminator; GenBank EF442785.1 7256..7303." },
  { name: "lambda t0 terminator", type: "terminator", sequence: "ATAAAAAACGCCCGGCGGCAACCGAGCGTTCTGAACAAATCCAGATGGAGTTCTGAGGTCATTACTG", note: "Phage lambda t0 transcription terminator (cII-O region); GenBank NC_001416.1 38598..38664." },
  { name: "rrnB T1 terminator", type: "terminator", sequence: "CAAATAAAACGAAAGGCTCAGTCGAAAGACTGGGCCTTTCGTTTTATCTGTTGTTTGTCGGTGAACGCTCTC", note: "E. coli rrnB T1 transcription terminator (72 nt); GenBank NC_000913.3 4171757..4171828." },
  { name: "AmpR (bla)", type: "CDS", sequence: "ATGAGTATTCAACATTTCCGTGTCGCCCTTATTCCCTTTTTTGCGGCATTTTGCCTTCCTGTTTTTGCTCACCCAGAAACGCTGGTGAAAGTAAAAGATGCTGAAGATCAGTTGGGTGCACGAGTGGGTTACATCGAACTGGATCTCAACAGCGGTAAGATCCTTGAGAGTTTTCGCCCCGAAGAACGTTTTCCAATGATGAGCACTTTTAAAGTTCTGCTATGTGGCGCGGTATTATCCCGTATTGACGCCGGGCAAGAGCAACTCGGTCGCCGCATACACTATTCTCAGAATGACTTGGTTGAGTACTCACCAGTCACAGAAAAGCATCTTACGGATGGCATGACAGTAAGAGAATTATGCAGTGCTGCCATAACCATGAGTGATAACACTGCGGCCAACTTACTTCTGACAACGATCGGAGGACCGAAGGAGCTAACCGCTTTTTTGCACAACATGGGGGATCATGTAACTCGCCTTGATCGTTGGGAACCGGAGCTGAATGAAGCCATACCAAACGACGAGCGTGACACCACGATGCCTGTAGCAATGGCAACAACGTTGCGCAAACTATTAACTGGCGAACTACTTACTCTAGCTTCCCGGCAACAATTAATAGACTGGATGGAGGCGGATAAAGTTGCAGGACCACTTCTGCGCTCGGCCCTTCCGGCTGGCTGGTTTATTGCTGATAAATCTGGAGCCGGTGAGCGTGGGTCTCGCGGTATCATTGCAGCACTGGGGCCAGATGGTAAGCCCTCCCGTATCGTAGTTATCTACACGACGGGGAGTCAGGCAACTATGGATGAACGAAATAGACAGATCGCTGAGATAGGTGCCTCACTGATTAAGCATTGGTAA", note: "Beta-lactamase (ampicillin resistance), complete CDS; GenBank M77789.2 885..1745." },
  { name: "KanR (aph(3')-Ia)", type: "CDS", sequence: "ATGAGCCATATTCAACGGGAAACGTCTTGCTCTAGGCCGCGATTAAATTCCAACATGGATGCTGATTTATATGGGTATAAATGGGCTCGCGATAATGTCGGGCAATCAGGTGCGACAATCTATCGATTGTATGGGAAGCCCGATGCGCCAGAGTTGTTTCTGAAACATGGCAAAGGTAGCGTTGCCAATGATGTTACAGATGAGATGGTCAGACTAAACTGGCTGACGGAATTTATGCCTCTTCCGACCATCAAGCATTTTATCCGTACTCCTGATGATGCATGGTTACTCACCACTGCGATCCCCGGGAAAACAGCATTCCAGGTATTAGAAGAATATCCTGATTCAGGTGAAAATATTGTTGATGCGCTGGCAGTGTTCCTGCGCCGGTTGCATTCGATTCCTGTTTGTAATTGTCCTTTTAACAGCGATCGCGTATTTCGTCTCGCTCAGGCGCAATCACGAATGAATAACGGTTTGGTTGATGCGAGTGATTTTGATGACGAGCGTAATGGCTGGCCTGTTGAACAAGTCTGGAAAGAAATGCATAAACTTTTGCCATTCTCACCGGATTCAGTCGTCACTCATGGTGATTTCTCACTTGATAACCTTATTTTTGACGAGGGGAAATTAATAGGTTGTATTGATGTTGGACGAGTCGGAATCGCAGACCGATACCAGGATCTTGCCATCCTATGGAACTGCCTCGGTGAGTTTTCTCCTTCATTACAGAAACGGCTTTTTCAAAAATATGGTATTGATAATCCTGATATGAATAAATTGCAGTTTCATTTGATGCTCGATGAGTTTTTCTAA", note: "Aminoglycoside 3'-phosphotransferase aph(3')-Ia (kanamycin resistance), complete 816 bp CDS; GenBank EF442785.1 complement(560..1375)." },
  { name: "CmR (cat)", type: "CDS", sequence: "ATGGAGAAAAAAATCACTGGATATACCACCGTTGATATATCCCAATGGCATCGTAAAGAACATTTTGAGGCATTTCAGTCAGTTGCTCAATGTACCTATAACCAGACCGTTCAGCTGGATATTACGGCCTTTTTAAAGACCGTAAAGAAAAATAAGCACAAGTTTTATCCGGCCTTTATTCACATTCTTGCCCGCCTGATGAATGCTCATCCGGAATTCCGTATGGCAATGAAAGACGGTGAGCTGGTGATATGGGATAGTGTTCACCCTTGTTACACCGTTTTCCATGAGCAAACTGAAACGTTTTCATCGCTCTGGAGTGAATACCACGACGATTTCCGGCAGTTTCTACACATATATTCGCAAGATGTGGCGTGTTACGGTGAAAACCTGGCCTATTTCCCTAAAGGGTTTATTGAGAATATGTTTTTCGTCTCAGCCAATCCCTGGGTGAGTTTCACCAGTTTTGATTTAAACGTGGCCAATATGGACAACTTCTTCGCCCCCGTTTTCACCATGGGCAAATATTATACGCAAGGCGACAAGGTGCTGATGCCGCTGGCGATTCAGGTTCATCATGCCGTCTGTGATGGCTTCCATGTCGGCAGAATGCTTAATGAATTACAACAGTACTGCGATGAGTGGCAGGGCGGGGCGTAA", note: "Chloramphenicol acetyltransferase (chloramphenicol resistance), complete 660 bp CDS; GenBank X06403.1 complement(join(3805..4245,1..219))." },
  { name: "pMB1 ori", type: "rep_origin", sequence: "TTGAGATCCTTTTTTTCTGCGCGTAATCTGCTGCTTGCAAACAAAAAAACCACCGCTACCAGCGGTGGTTTGTTTGCCGGATCAAGAGCTACCAACTCTTTTTCCGAAGGTAACTGGCTTCAGCAGAGCGCAGATACCAAATACTGTTCTTCTAGTGTAGCCGTAGTTAGGCCACCACTTCAAGAACTCTGTAGCACCGCCTACATACCTCGCTCTGCTAATCCTGTTACCAGTGGCTGCTGCCAGTGGCGATAAGTCGTGTCTTACCGGGTTGGACTCAAGACGATAGTTACCGGATAAGGCGCAGCGGTCGGGCTGAACGGGGGGTTCGTGCACACAGCCCAGCTTGGAGCGAACGACCTACACCGAACTGAGATACCTACAGCGTGAGCTATGAGAAAGCGCCACGCTTCCCGAAGGGAGAAAGGCGGACAGGTATCCGGTAAGCGGCAGGGTCGGAACAGGAGAGCGCACGAGGGAGCTTCCAGGGGGAAACGCCTGGTATCTTTATAGTCCTGTCGGGTTTCGCCACCTCTGACTTGAGCGTCGATTTTTGTGATGCTCGTCAGGGGGGCGGAGCCTATGGAAA", note: "High-copy pMB1/ColE1 replication-origin region; GenBank M77789.2 1916..2504." },
  { name: "f1 ori", type: "rep_origin", sequence: "ACGCGCCCTGTAGCGGCGCATTAAGCGCGGCGGGTGTGGTGGTTACGCGCAGCGTGACCGCTACACTTGCCAGCGCCCTAGCGCCCGCTCCTTTCGCTTTCTTCCCTTCCTTTCTCGCCACGTTCGCCGGCTTTCCCCGTCAAGCTCTAAATCGGGGGCTCCCTTTAGGGTTCCGATTTAGTGCTTTACGGCACCTCGACCCCAAAAAACTTGATTAGGGTGATGGTTCACGTAGTGGGCCATCGCCCTGATAGACGGTTTTTCGCCCTTTGACGTTGGAGTCCACGTTCTTTAATAGTGGACTCTTGTTCCAAACTGGAACAACACTCAACCCTATCTCGGTCTATTCTTTTGATTTATAAGGGATTTTGCCGATTTCGGCCTATTGGTTAAAAAATGAGCTGATTTAACAAAAATTTAACGCGAATTTTAACAAAATATTAACGTTTACAATTTC", note: "Filamentous phage f1 origin of replication; GenBank EF442785.1 12..468." },
  { name: "M13 fwd (-20)", type: "primer_bind", sequence: "GTAAAACGACGGCCAGT", note: "M13/pUC forward sequencing primer (-20, 17 nt); GenBank M77789.2 complement(290..306)." },
  { name: "M13 rev", type: "primer_bind", sequence: "CAGGAAACAGCTATGACC", note: "M13/pUC reverse sequencing primer (18 nt); GenBank M77789.2 204..221." },
  { name: "T7 primer", type: "primer_bind", sequence: "TAATACGACTCACTATAGGG", note: "T7 promoter sequencing primer (20 nt); GenBank EF442785.1 4984..5003." },
  { name: "lac operator", type: "protein_bind", sequence: "AATTGTGAGCGGATAACAATT", note: "lac repressor binding site (lacO); GenBank M77789.2 178..198." },
  { name: "RBS (Shine-Dalgarno)", type: "RBS", sequence: "AAGGAGATATACATATGG", note: "Shine-Dalgarno sequence, spacer and ATG start of the phage T7 gene 10 leader (18 nt); GenBank NC_001604.1 22953..22970." },
  { name: "6xHis tag", type: "misc_feature", sequence: "CATCATCATCATCATCAC", note: "Peptide tag signature (not a complete CDS), 18 nt, encoding HHHHHH; GenBank EF442785.1 5083..5100." },
  { name: "thrombin site", type: "misc_feature", sequence: "CTGGTGCCGCGCGGCAGC", note: "Thrombin cleavage site signature (not a complete CDS), 18 nt, encoding LVPRGS; GenBank MK847901.1 5110..5127." },
  { name: "MCS (BamHI–XhoI)", type: "misc_feature", sequence: "GGATCCGAATTCGAGCTCCGTCGACAAGCTTGCGGCCGCACTCGAG", note: "Multiple cloning site, BamHI to XhoI, 46 nt; GenBank PZ730019.1 complement(265..310)." },
  { name: "FLAG tag", type: "misc_feature", sequence: "GATTACAAGGATGACGACGATAAG", note: "Peptide tag signature (not a complete CDS), 24 nt, encoding DYKDDDDK; GenBank MH445409.1 2291..2314." },
  { name: "HA tag", type: "misc_feature", sequence: "TACCCATACGATGTTCCAGATTACGCT", note: "Peptide tag signature (not a complete CDS), 27 nt, encoding YPYDVPDYA; GenBank PQ655405.1 1401..1427." },
  { name: "EGFP", type: "CDS", sequence: "ATGGTGAGCAAGGGCGAGGAGCTGTTCACCGGGGTGGTGCCCATCCTGGTCGAGCTGGACGGCGACGTAAACGGCCACAAGTTCAGCGTGTCCGGCGAGGGCGAGGGCGATGCCACCTACGGCAAGCTGACCCTGAAGTTCATCTGCACCACCGGCAAGCTGCCCGTGCCCTGGCCCACCCTCGTGACCACCCTGACCTACGGCGTGCAGTGCTTCAGCCGCTACCCCGACCACATGAAGCAGCACGACTTCTTCAAGTCCGCCATGCCCGAAGGCTACGTCCAGGAGCGCACCATCTTCTTCAAGGACGACGGCAACTACAAGACCCGCGCCGAGGTGAAGTTCGAGGGCGACACCCTGGTGAACCGCATCGAGCTGAAGGGCATCGACTTCAAGGAGGACGGCAACATCCTGGGGCACAAGCTGGAGTACAACTACAACAGCCACAACGTCTATATCATGGCCGACAAGCAGAAGAACGGCATCAAGGTGAACTTCAAGATCCGCCACAACATCGAGGACGGCAGCGTGCAGCTCGCCGACCACTACCAGCAGAACACCCCCATCGGCGACGGCCCCGTGCTGCTGCCCGACAACCACTACCTGAGCACCCAGTCCGCCCTGAGCAAAGACCCCAACGAGAAGCGCGATCACATGGTCCTGCTGGAGTTCGTGACCGCCGCCGGGATCACTCTCGGCATGGACGAGCTGTACAAGTAA", note: "Enhanced GFP (F64L/S65T), complete 720 bp CDS; GenBank U55762.1 679..1398." },
  { name: "GFP (wild-type)", type: "misc_feature", sequence: "ATGAGTAAAGGAGAAGAACTTTTCACTGGAGTTGTCCCAATTCTTGTTGAATTAGATGGTGATGTTAATGGGCACAAATTTTCTGTC", partial: true, note: "Partial coding-region signature, 87 nt, 5' end of the Aequorea victoria GFP CDS. Shared with GFP variants; does not distinguish wild-type GFP; GenBank M62653.1 26..112." },
  { name: "mCherry", type: "misc_feature", sequence: "ATGGTGAGCAAGGGCGAGGAGGATAACATGGCCATCATCAAGGAGTTCATGCGCTTCAAGGTGCACATGGAGGGCTCCGTGAAC", partial: true, note: "Partial coding-region signature, 84 nt, 5' end of the mCherry CDS; GenBank AY678264.1 1..84." },
  { name: "EYFP", type: "misc_feature", sequence: "CACTACCTGAGCTACCAGTCCGCCCTGAGC", partial: true, note: "Partial coding-region signature, 30 nt, EYFP chromophore region; GenBank EU530630.1 1407..1436." },
  { name: "ECFP", type: "misc_feature", sequence: "CTGCCCGTGCCCTGGCCCACCCTCGTGACCACCCTGACCTGGGGCGTGCAGTGCTTCAGCCGCTACCCCGACCACATGAAGCAGCAC", partial: true, note: "Partial coding-region signature, 87 nt, internal ECFP chromophore region; GenBank EU530627.1 969..1055." },
  { name: "mTagBFP2", type: "misc_feature", sequence: "GTTAGCAAGGGAGAAGAACTTATCAAAGAAAACATGCACATGAAGCTTTACATGGAGGGAACAGTAGACAACCACCATTTCAAATGT", partial: true, note: "Partial coding-region signature, 87 nt, 5' end of the mTagBFP2 CDS; GenBank PZ794249.1 227..313." },
  { name: "mScarlet", type: "misc_feature", sequence: "ATGGTGAGCAAGGGCGAGGCAGTGATCAAGGAGTTCATGCGGTTCAAGGTGCACATGGAGGGCTCCATGAACGGCCACGAGTTCGAG", partial: true, note: "Partial coding-region signature, 87 nt, 5' end of the mScarlet CDS; GenBank KY021423.1 1..87." },
  { name: "mRuby2", type: "misc_feature", sequence: "GTGTCTAAGGGCGAAGAGCTGATCAAGGAAAATATGCGTATGAAGGTGGTCATGGAAGGTTCGGTCAACGGCCACCAATTCAAATGC", partial: true, note: "Partial coding-region signature, 87 nt, 5' end of the mRuby2 CDS; GenBank KP236589.1 4..90." },
  { name: "dTomato", type: "misc_feature", sequence: "ATGGTGAGCAAGGGCGAGGAGGTCATCAAAGAGTTCATGCGCTTCAAGGTGCGCATGGAGGGCTCCATGAACGGCCACGAGTTCGAG", partial: true, note: "Partial coding-region signature, 87 nt, 5' end of the dTomato CDS; GenBank AY678268.1 1..87." },
  { name: "mVenus", type: "misc_feature", sequence: "CTGCTGCCCGACAACCACTACCTGAGCTACCAGTCCAAGCTGAGCAAAGACCCCAACGAGAAGCGCGATCACATGGTCCTGCTGGAG", partial: true, note: "Partial coding-region signature, 87 nt, mVenus chromophore region; GenBank DQ092360.1 583..669." },
  { name: "mCerulean3", type: "misc_feature", sequence: "CTGGTCACCACGCTGTCGTGGGGTGTTCAGTGTTTTGCCCGCTACCCGGATCACATGAAACAACACGACTTTTTCAAAAGCGCAATG", partial: true, note: "Partial coding-region signature, 87 nt, internal mCerulean3 chromophore region; GenBank KM504958.1 5291..5377." },
  { name: "BFP", type: "misc_feature", sequence: "CTCGTGACCACCCTGAGCCACGGCGTGCAGTGCTTCGCCCGCTACCCCGACCACATGAAGCAGCACGACTTCTTCAAGTCCGCCATG", partial: true, note: "Partial coding-region signature, 87 nt, EBFP2 chromophore region; GenBank EF517318.1 181..267." },
  { name: "attB1", type: "recombination", sequence: "ACAAGTTTGTACAAAAAAGCAGGCT", note: "Gateway attB1 recombination site (25 nt core); GenBank PV932847.1 2725..2749." },
  { name: "attB2", type: "recombination", sequence: "ACCACTTTGTACAAGAAAGCTGGGT", note: "Gateway attB2 recombination site (25 nt core); GenBank PV932847.1 complement(3627..3651)." },
  { name: "loxP", type: "recombination", sequence: "ATAACTTCGTATAATGTATGCTATACGAAGTTAT", note: "Cre recombinase loxP site (34 nt); GenBank EF442785.1 complement(5155..5188)." },
  { name: "FRT", type: "recombination", sequence: "GAAGTTCCTATTCTCTAGAAAGTATAGGAACTTC", note: "Flp recombinase FRT site (34 nt) of the yeast 2-micron plasmid; GenBank NC_001398.1 690..723." },
  { name: "MBP tag (N-term)", type: "misc_feature", sequence: "ATGAAAATCGAAGAAGGTAAACTGGTAATCTGGATTAACGGCGATAAAGGCTATAACGGTCTCGCTGAA", note: "Peptide tag signature (not a complete CDS), 69 nt, N-terminus of E. coli maltose-binding protein, encoding MKIEEGKLVIWINGDKGYNGLAE; GenBank JF795283.1 1528..1596." },
  { name: "GST tag (N-term)", type: "misc_feature", sequence: "ATGTCCCCTATACTAGGTTATTGGAAAATTAAGGGCCTTGTGCAACCCACTCGACTTCTTTTGGAATAT", note: "Peptide tag signature (not a complete CDS), 69 nt, N-terminus of Schistosoma japonicum glutathione S-transferase, encoding MSPILGYWKIKGLVQPTRLLLEY; GenBank U13853.1 258..326." },
  { name: "SUMO tag (N-term)", type: "misc_feature", sequence: "ATGTCGGACTCAGAAGTCAATCAAGAAGCTAAGCCAGAGGTCAAGCCAGAAGTCAAGCCTGAGACTCACATC", note: "Peptide tag signature (not a complete CDS), 72 nt, N-terminus of S. cerevisiae SUMO (Smt3), encoding MSDSEVNQEAKPEVKPEVKPETHI; GenBank NC_001136.10 1469400..1469471." },
  { name: "V5 tag", type: "misc_feature", sequence: "GGTAAGCCTATCCCTAACCCTCTCCTCGGTCTCGATTCTACG", note: "Peptide tag signature (not a complete CDS), 42 nt, V5 epitope, encoding GKPIPNPLLGLDST; GenBank PZ267686.1 6829..6870." },
  { name: "c-Myc tag", type: "misc_feature", sequence: "GAACAAAAACTCATCTCAGAAGAGGATCTG", note: "Peptide tag signature (not a complete CDS), 30 nt, c-Myc epitope, encoding EQKLISEEDL; GenBank EU422995.1 2344..2373." },
  { name: "AviTag", type: "misc_feature", sequence: "GGTCTGAACGATATCTTCGAAGCTCAGAAAATCGAATGGCACGAA", note: "Peptide tag signature (not a complete CDS), 45 nt, biotin acceptor peptide, encoding GLNDIFEAQKIEWHE; GenBank AY327139.1 121..165." },
  { name: "Strep-tag II", type: "misc_feature", sequence: "TGGTCCCATCCGCAATTCGAAAAA", note: "Peptide tag signature (not a complete CDS), 24 nt, encoding WSHPQFEK; GenBank KM504958.1 5852..5875." },
  { name: "HaloTag (N-term)", type: "misc_feature", sequence: "ATGGCCGAGATCGGCACCGGCTTCCCCTTCGACCCCCACTACGTGGAGGTGCTGGGCGAGCGCATGCAC", note: "Peptide tag signature (not a complete CDS), 69 nt, N-terminus of HaloTag, encoding MAEIGTGFPFDPHYVEVLGERMH; GenBank QB044437.1 5526..5594." },
  { name: "SV40 polyA signal", type: "terminator", sequence: "AACTTGTTTATTGCAGCTTATAATGGTTACAAATAAAGCAATAGCATCACAAATTTCACAAATAAAGCATTTTTTTCACTGCATTCT", note: "SV40 late polyadenylation signal; GenBank U55762.1 1521..1607." },
  { name: "BGH polyA signal", type: "terminator", sequence: "CTGTGCCTTCTAGTTGCCAGCCATCTGTTGTTTGCCCCTCCCCCGTGCCTTCCTTGACCCTGGAAGGTGCCACTCCCACTGTCCTT", note: "Bovine growth hormone polyadenylation signal; GenBank EF550208.1 2663..2748." },
  { name: "HygR (hph)", type: "misc_feature", sequence: "ATGGGTAAAAAGCCTGAACTCACCGCGACGTCTGTCGAGAAGTTTCTGATCGAAAAGTTCGACAGCGTCTCCGACCTGATGCAG", partial: true, note: "Partial coding-region signature, 84 nt, 5' end of the hygromycin B phosphotransferase (hph) CDS; GenBank EF101286.1 459..542." },
  { name: "PuroR (pac)", type: "misc_feature", sequence: "ACCGAGTACAAGCCCACGGTGCGCCTCGCCACCCGCGACGACGTCCCCAGGGCCGTACGCACCCTCGCCGCCGCGTTCGCCGACTAC", partial: true, note: "Partial coding-region signature, 87 nt, 5' end of the puromycin N-acetyltransferase (pac) CDS; GenBank GU253314.1 4677..4763." },
  { name: "BlastR (bsd)", type: "misc_feature", sequence: "ATGGCCAAGCCTTTGTCTCAAGAAGAATCCACCCTCATTGAAAGAGCAACGGCTACAATCAACAGCATCCCCATCTCTGAAGACTAC", partial: true, note: "Partial coding-region signature, 87 nt, blasticidin S deaminase (bsd, Aspergillus terreus); GenBank MZ332518.1 3087..3173." },
  { name: "ZeoR (Sh ble)", type: "misc_feature", sequence: "ATGGCCAAGTTGACCAGTGCCGTTCCGGTGCTCACCGCGCGCGACGTCGCCGGAGCGGTCGAGTTCTGGACCGACCGGCTCGGGTTC", partial: true, note: "Partial coding-region signature, 87 nt, Sh ble zeocin resistance; GenBank LC217877.1 complement(3107..3193)." },
  { name: "NeoR (neo/aph)", type: "misc_feature", sequence: "ATGATTGAACAAGATGGATTGCACGCAGGTTCTCCGGCCGCTTGGGTGGAGAGGCTATTCGGCTATGACTGGGCACAACAGACAATC", partial: true, note: "Partial coding-region signature, 87 nt, 5' end of the neomycin phosphotransferase (neo) CDS; GenBank U55762.1 2629..2715." },
  { name: "URA3 (yeast)", type: "misc_feature", sequence: "ATGTCGAAAGCTACATATAAGGAACGTGCTGCTACTCATCCTAGTCCTGTTGCTGCCAAGCTATTTAATATCATGCACGAAAAGCAA", partial: true, note: "Partial coding-region signature, 87 nt, 5' end of the S. cerevisiae URA3 CDS; GenBank NC_001137.3 116167..116253." },
  { name: "T2A peptide", type: "misc_feature", sequence: "GAGGGCAGAGGAAGTCTGCTAACATGCGGTGACGTCGAGGAGAATCCGGGGCCC", note: "Thosea asigna virus 2A self-cleaving peptide (T2A), 54 nt, encoding EGRGSLLTCGDVEENPGP; GenBank OR453403.1 1803..1856." },
  { name: "P2A peptide", type: "misc_feature", sequence: "GGAAGCGGAGCTACTAACTTCAGCCTGCTGAAGCAGGCTGGAGACGTGGAGGAGAACCCTGGACCT", note: "Porcine teschovirus-1 2A self-cleaving peptide (P2A), 66 nt, encoding GSGATNFSLLKQAGDVEENPGP; GenBank MN019119.1 6112..6177." },
  { name: "WPRE", type: "misc_feature", sequence: "AATCAACCTCTGGATTACAAAATTTGTGAAAGATTGACTGGTATTCTTAACTATGTTGCTCCTTTTACGCTATGTGGAT", note: "Woodchuck hepatitis virus post-transcriptional regulatory element (WPRE), 79 nt 5' region; GenBank MZ648044.1 4799..4877." },
  { name: "lacZ-α", type: "CDS", sequence: "ATGACCATGATTACGCCAAGCTTGCATGCCTGCAGGTCGACTCTAGAGGATCCCCGGGTACCGAGCTCGAATTCACTGGCCGTCGTTTTACAACGTCGTGACTGGGAAAACCCTGGCGTTACCCAACTTAATCGCCTTGCAGCACATCCCCCTTTCGCCAGCTGGCGTAATAGCGAAGAGGCCCGCACCGATCGCCCTTCCCAACAGTTGCGCAGCCTGAATGGCGAATGGCGCCTGATGCGGTATTTTCTCCTTACGCATCTGTGCGGTATTTCACACCGCATATGGTGCACTCTCAGTACAATCTGCTCTGATGCCGCATAG", note: "lacZ-alpha alpha-peptide with the pUC18/19 polylinker; enables blue/white screening by alpha-complementation; GenBank M77789.2 216..539." },
  { name: "lacI", type: "CDS", sequence: "GTGAAACCAGTAACGTTATACGATGTCGCAGAGTATGCCGGTGTCTCTTATCAGACCGTTTCCCGCGTGGTGAACCAGGCCAGCCACGTTTCTGCGAAAACGCGGGAAAAAGTGGAAGCGGCGATGGCGGAGCTGAATTACATTCCCAACCGCGTGGCACAACAACTGGCGGGCAAACAGTCGTTGCTGATTGGCGTTGCCACCTCCAGTCTGGCCCTGCACGCGCCGTCGCAAATTGTCGCGGCGATTAAATCTCGCGCCGATCAACTGGGTGCCAGCGTGGTGGTGTCGATGGTAGAACGAAGCGGCGTCGAAGCCTGTAAAGCGGCGGTGCACAATCTTCTCGCGCAACGCGTCAGTGGGCTGATCATTAACTATCCGCTGGATGACCAGGATGCCATTGCTGTGGAAGCTGCCTGCACTAATGTTCCGGCGTTATTTCTTGATGTCTCTGACCAGACACCCATCAACAGTATTATTTTCTCCCATGAAGACGGTACGCGACTGGGCGTGGAGCATCTGGTCGCATTGGGTCACCAGCAAATCGCGCTGTTAGCGGGCCCATTAAGTTCTGTCTCGGCGCGTCTGCGTCTGGCTGGCTGGCATAAATATCTCACTCGCAATCAAATTCAGCCGATAGCGGAACGGGAAGGCGACTGGAGTGCCATGTCCGGTTTTCAACAAACCATGCAAATGCTGAATGAGGGCATCGTTCCCACTGCGATGCTGGTTGCCAACGATCAGATGGCGCTGGGCGCAATGCGCGCCATTACCGAGTCCGGGCTGCGCGTTGGTGCGGATATCTCGGTAGTGGGATACGACGATACCGAAGACAGCTCATGTTATATCCCGCCGTCAACCACCATCAAACAGGATTTTCGCCTGCTGGGGCAAACCAGCGTGGACCGCTTGCTGCAACTCTCTCAGGGCCAGGCGGTGAAGGGCAATCAGCTGTTGCCCGTCTCACTGGTGAAAAGAAAAACCACCCTGGCGCCCAATACGCAAACCGCCTCTCCCCGCGCGTTGGCCGATTCATTAATGCAGCTGGCACGACAGGTTTCCCGACTGGAAAGCGGGCAGTGA", note: "lac repressor (LacI), GTG start codon; represses lac and T7lac promoters until IPTG induction; GenBank J01636.1 95..1177." },
  { name: "rop (rom)", type: "CDS", sequence: "GTGACCAAACAGGAAAAAACCGCCCTTAACATGGCCCGCTTTATCAGAAGCCAGACATTAACGCTTCTGGAGAAACTCAACGAGCTGGACGCGGATGAACAGGCAGACATCTGTGAATCGCTTCACGACCACGCTGATGAGCTTTACCGCAGCTGCCTCGCGCGTTTCGGTGATGACGGTGAAAACCTCTGA", note: "Rop/Rom protein, GTG start codon; restricts ColE1-type plasmid copy number; GenBank J01749.1 1915..2106." },
  { name: "AraC", type: "CDS", sequence: "ATGGCTGAAGCGCAAAATGATCCCCTGCTGCCGGGATACTCGTTTAATGCCCATCTGGTGGCGGGTTTAACGCCGATTGAGGCCAACGGTTATCTCGATTTTTTTATCGACCGACCGCTGGGAATGAAAGGTTATATTCTCAATCTCACCATTCGCGGTCAGGGGGTGGTGAAAAATCAGGGACGAGAATTTGTTTGCCGACCGGGTGATATTTTGCTGTTCCCGCCAGGAGAGATTCATCACTACGGTCGTCATCCGGAGGCTCGCGAATGGTATCACCAGTGGGTTTACTTTCGTCCGCGCGCCTACTGGCATGAATGGCTTAACTGGCCGTCAATATTTGCCAATACGGGGTTCTTTCGCCCGGATGAAGCGCACCAGCCGCATTTCAGCGACCTGTTTGGGCAAATCATTAACGCCGGGCAAGGGGAAGGGCGCTATTCGGAGCTGCTGGCGATAAATCTGCTTGAGCAATTGTTACTGCGGCGCATGGAAGCGATTAACGAGTCGCTCCATCCACCGATGGATAATCGGGTACGCGAGGCTTGTCAGTACATCAGCGATCACCTGGCAGACAGCAATTTTGATATCGCCAGCGTCGCACAGCATGTTTGCTTGTCGCCGTCGCGTCTGTCACATCTTTTCCGCCAGCAGTTAGGGATTAGCGTCTTAAGCTGGCGCGAGGACCAACGTATCAGCCAGGCGAAGCTGCTTTTGAGCACCACCCGGATGCCTATCGCCACCGTCGGTCGCAATGTTGGTTTTGACGATCAACTCTATTTCTCGCGGGTATTTAAAAAATGCACCGGGGCCAGCCCGAGCGAGTTCCGTGCCGGTTGTGAAGAAAAAGTGAATGATGTAGCCGTCAAGTTGTCATAA", note: "Arabinose operon regulatory protein AraC; activator/repressor of the araBAD (pBAD) promoter; GenBank AY048746.1 complement(11..889)." },
  { name: "ccdB", type: "CDS", sequence: "ATGCAGTTTAAGGTTTACACCTATAAAAGAGAGAGCCGTTATCGTCTGTTTGTGGATGTACAGAGTGATATTATTGACACGCCCGGGCGACGGATGGTGATCCCCCTGGCCAGTGCACGTCTGCTGTCAGATAAAGTCTCCCGTGAACTTTACCCGGTGGTGCATATCGGGGATGAAAGCTGGCGCATGATGACCACCGATATGGCCAGTGTGCCGGTCTCCGTTATCGGGGAAGAAGTGGCTGATCTCAGCCACCGCGAAAATGACATCAAAAACGCCATTAACCTGATGTTCTGGGGAATATAA", note: "CcdB DNA gyrase poison (toxin); negative-selection marker in cloning vectors. F plasmid ccd operon; GenBank AP001918.1 46560..46865." },
  { name: "TetR (Tn10)", type: "CDS", sequence: "ATGTCTAGATTAGATAAAAGTAAAGTGATTAACAGCGCATTAGAGCTGCTTAATGAGGTCGGAATCGAAGGTTTAACAACCCGTAAACTCGCCCAGAAGCTAGGTGTAGAGCAGCCTACATTGTATTGGCATGTAAAAAATAAGCGGGCTTTGCTCGACGCCTTAGCCATTGAGATGTTAGATAGGCACCATACTCACTTTTGCCCTTTAGAAGGGGAAAGCTGGCAAGATTTTTTACGTAATAACGCTAAAAGTTTTAGATGTGCTTTACTAAGTCATCGCGATGGAGCAAAAGTACATTTAGGTACACGGCCTACAGAAAAACAGTATGAAACTCTCGAAAATCAATTAGCCTTTTTATGCCAACAAGGTTTTTCACTAGAGAATGCATTATATGCACTCAGCGCTGTGGGGCATTTTACTTTAGGTTGCGTATTGGAAGATCAAGAGCATCAAGTCGCTAAAGAAGAAAGGGAAACACCTACTACTGATAGTATGCCGCCATTATTACGACAAGCTATCGAATTATTTGATCACCAAGGTGCAGAGCCAGCCTTCTTATTCGGCCTTGAATTGATCATATGCGGATTAGAAAAACAACTTAAATGTGAAAGTGGGTCTTAA", note: "Tetracycline repressor TetR, Tn10 class B, complete CDS; GenBank J01830.1 complement(903..1526)." },
  { name: "TetA (Tn10)", type: "CDS", sequence: "ATGAATAGTTCGACAAAGATCGCATTGGTAATTACGTTACTCGATGCCATGGGGATTGGCCTTATCATGCCAGTCTTGCCAACGTTATTACGTGAATTTATTGCTTCGGAAGATATCGCTAACCACTTTGGCGTATTGCTTGCACTTTATGCGTTAATGCAGGTTATCTTTGCTCCTTGGCTTGGAAAAATGTCTGACCGATTTGGTCGGCGCCCAGTGCTGTTGTTGTCATTAATAGGCGCATCGCTGGATTACTTATTGCTGGCTTTTTCAAGTGCGCTTTGGATGCTGTATTTAGGCCGTTTGCTTTCAGGGATCACAGGAGCTACTGGGGCTGTCGCGGCATCGGTCATTGCCGATACCACCTCAGCTTCTCAACGCGTGAAGTGGTTCGGTTGGTTAGGGGCAAGTTTTGGGCTTGGTTTAATAGCGGGGCCTATTATTGGTGGTTTTGCAGGAGAGATTTCACCGCATAGTCCCTTTTTTATCGCTGCGTTGCTAAATATTGTCACTTTCCTTGTGGTTATGTTTTGGTTCCGTGAAACCAAAAATACACGTGATAATACAGATACCGAAGTAGGGGTTGAGACGCAATCGAATTCGGTATACATCACTTTATTTAAAACGATGCCCATTTTGTTGATTATTTATTTTTCAGCGCAATTGATAGGCCAAATTCCCGCAACGGTGTGGGTGCTATTTACCGAAAATCGTTTTGGATGGAATAGCATGATGGTTGGCTTTTCATTAGCGGGTCTTGGTCTTTTACACTCAGTATTCCAAGCCTTTGTGGCAGGAAGAATAGCCACTAAATGGGGCGAAAAAACGGCAGTACTGCTCGGATTTATTGCAGATAGTAGTGCATTTGCCTTTTTAGCGTTTATATCTGAAGGTTGGTTAGTTTTCCCTGTTTTAATTTTATTGGCTGGTGGTGGGATCGCTTTACCTGCATTACAGGGAGTGATGTCTATCCAAACAAAGAGTCATCAGCAAGGTGCTTTACAGGGATTATTGGTGAGCCTTACCAATGCAACCGGTGTTATTGGCCCATTACTGTTTGCTGTTATTTATAATCATTCACTACCAATTTGGGATGGCTGGATTTGGATTATTGGTTTAGCGTTTTACTGTATTATTATCCTGCTATCGATGACCTTCATGTTAACCCCTCAAGCTCAGGGGAGTAAACAGGAGACAAGTGCTTAG", note: "Tetracycline efflux pump TetA, Tn10 class B, complete CDS; GenBank AP000342.1 41538..42743." },
  { name: "T7 tag", type: "misc_feature", sequence: "ATGGCTAGCATGACTGGTGGACAGCAAATGGGT", note: "Peptide tag signature (not a complete CDS), 33 nt, T7 gene 10 leader (T7 tag), encoding MASMTGGQQMG; GenBank NC_001604.1 22967..22999." },
  { name: "S tag", type: "misc_feature", sequence: "AAAGAAACCGCTGCTGCTAAATTCGAACGCCAGCACATGGACAGC", note: "Peptide tag signature (not a complete CDS), 45 nt, RNase A S-peptide (S tag), encoding KETAAAKFERQHMDS; GenBank PZ730019.1 complement(356..400)." },
];

export type Found = Feature & {
  /** How the entry was matched: always exact here, on one strand or the other. */
  partial: boolean;
};

/** Every place a library entry reads, both strands, origin crossings included. */
export function annotate(
  sequence: string,
  topology: "circular" | "linear" = "circular",
  library: readonly LibraryFeature[] = LIBRARY,
): Found[] {
  const seq = sequence.toUpperCase().replace(/[^A-Z]/g, "");
  const length = seq.length;
  if (!length) return [];
  const found: Found[] = [];
  for (const entry of library) {
    const site = entry.sequence.toUpperCase();
    if (!site || site.length > length) continue;
    const reach = site.length - 1;
    const text = topology === "circular" ? seq + seq.slice(0, reach) : seq;
    for (const [pattern, strand] of [[site, 1], [reverseComplement(site), -1]] as [string, Strand][]) {
      if (strand === -1 && pattern === site) continue; // its own reverse complement
      let at = text.indexOf(pattern);
      while (at >= 0 && at < length) {
        const start = at + 1;
        const end = ((at + site.length - 1) % length) + 1;
        found.push({
          name: entry.name,
          start,
          end,
          strand,
          type: entry.type,
          partial: entry.partial === true,
          ...(entry.note ? { notes: entry.note } : {}),
        });
        at = text.indexOf(pattern, at + 1);
      }
    }
  }
  found.sort((a, b) => a.start - b.start || a.name.localeCompare(b.name));
  return found;
}

/** How long a feature is, origin crossings counted. */
function spanOf(f: { start: number; end: number }, length: number): number {
  return f.end >= f.start ? f.end - f.start + 1 : length - f.start + 1 + f.end;
}

/** True when `a` covers the same stretch as `b`, give or take a few bases. */
function sameStretch(a: Feature, b: Feature, length: number, slack = 10): boolean {
  const near = (x: number, y: number) => {
    const d = Math.abs(x - y);
    return Math.min(d, length - d) <= slack;
  };
  return near(a.start, b.start) && near(a.end, b.end);
}

/** The finds worth adding: ones the plasmid doesn't already carry, and
 * ones not sitting inside a longer find of the same name. */
export function newFeatures(found: readonly Found[], have: readonly Feature[], length: number): Found[] {
  const keep: Found[] = [];
  for (const f of found) {
    const already = have.some((h) => {
      const slack = h.name.toLowerCase() === f.name.toLowerCase() ? 30 : 10;
      return sameStretch(h, f, length, slack);
    });
    if (already) continue;
    if (keep.some((k) => k.name === f.name && sameStretch(k, f, length, 30))) continue;
    keep.push(f);
  }
  // A signature of a part, found inside the same part's full stretch, adds nothing.
  return keep.filter((f) => !keep.some((o) =>
    o !== f && o.name === f.name && spanOf(o, length) > spanOf(f, length) && covers(o, f, length)));
}

/** True when `outer` holds all of `inner`, the origin counted. */
function covers(outer: Feature, inner: Feature, length: number): boolean {
  const within = (pos: number) => {
    if (outer.end >= outer.start) return pos >= outer.start && pos <= outer.end;
    return pos >= outer.start || pos <= outer.end;
  };
  return within(inner.start) && within(inner.end);
}
