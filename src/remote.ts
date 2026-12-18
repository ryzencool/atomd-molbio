// What MolBio asks the outside world: a GenBank record from NCBI by
// accession, a GenBank file from an Addgene link, and a BLAST search at
// NCBI. Nothing here reaches the network itself — every call takes the
// transport, so the commands pass NSH's `fetch` and the tests pass their
// own.
//
// Ported from obsidian-molbio (MIT). NCBI asks that searches be spaced ten
// seconds apart and a search's status checked at most once a minute, and
// that a tool name travel with the request; `TOOL` is ours.

export const TOOL = "atomd-molbio";

export type HttpGet = (url: string) => Promise<string>;
export type HttpPost = (url: string, body: string) => Promise<string>;

const ACCESSION = /^[A-Za-z0-9_.-]+$/;
const UNIPROT = /^[OPQ][0-9][A-Z0-9]{3}[0-9]$|^[A-NR-Z][0-9]([A-Z][A-Z0-9]{2}[0-9]){1,2}$/;
const ENSEMBL = /^ENS[A-Z]*[GTPER]\d+(\.\d+)?$/;

/** Why an accession can't be asked for, as plainly as it can be put. */
export function accessionTrouble(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return "write an accession, like M77789.2";
  if (raw !== trimmed) return "there is a space at one end of that accession";
  const upper = trimmed.toUpperCase();
  if (UNIPROT.test(upper)) {
    return "that looks like a UniProt accession; NCBI's nucleotide database wants one like M77789.2";
  }
  if (ENSEMBL.test(upper)) {
    return "that looks like an Ensembl id; NCBI's nucleotide database wants an accession like M77789.2";
  }
  if (!ACCESSION.test(trimmed)) {
    return "an accession holds letters, digits, underscore, period and hyphen only";
  }
  return null;
}

/** Whether a body looks like the GenBank record it should be. */
export function looksLikeGenBank(text: string): boolean {
  return text.length >= 10 && text.slice(0, 200).includes("LOCUS ");
}

export function ncbiUrl(accession: string): string {
  return "https://eutils.ncbi.nlm.nih.gov/entrez/eutils/efetch.fcgi"
    + `?db=nuccore&id=${encodeURIComponent(accession)}&rettype=gb&retmode=text&tool=${TOOL}`;
}

/** The GenBank record of an NCBI accession. */
export async function fetchAccession(accession: string, get: HttpGet): Promise<{ text: string } | { error: string }> {
  const trouble = accessionTrouble(accession);
  if (trouble) return { error: trouble };
  let body: string;
  try {
    body = await get(ncbiUrl(accession.trim()));
  } catch (e) {
    return { error: e instanceof Error ? e.message : String(e) };
  }
  if (!looksLikeGenBank(body)) return { error: `NCBI sent back no record for ${accession.trim()}` };
  return { text: body };
}

/** Why an Addgene link can't be followed. Addgene has no free API for
 * sequences, so the link comes from its own Sequences tab. */
export function addgeneTrouble(raw: string): string | null {
  const url = raw.trim();
  if (!url) return "paste the link to a GenBank file from Addgene's Sequences tab";
  if (!url.startsWith("https://")) return "an Addgene link starts with https://";
  let host: string;
  try {
    host = new URL(url).hostname.toLowerCase();
  } catch {
    return "that isn't a link";
  }
  if (host !== "addgene.org" && host !== "www.addgene.org" && !host.endsWith(".addgene.org")) {
    return "that link doesn't point at addgene.org";
  }
  return null;
}

/** The GenBank record behind an Addgene link. */
export async function fetchAddgene(url: string, get: HttpGet): Promise<{ text: string } | { error: string }> {
  const trouble = addgeneTrouble(url);
  if (trouble) return { error: trouble };
  let body: string;
  try {
    body = await get(url.trim());
  } catch (e) {
    return { error: e instanceof Error ? e.message : String(e) };
  }
  if (!looksLikeGenBank(body)) {
    return { error: "that link gave a web page, not a GenBank file; use the Download link itself" };
  }
  return { text: body };
}

// ── BLAST ────────────────────────────────────────────────────────────────

export const BLAST_CGI = "https://blast.ncbi.nlm.nih.gov/Blast.cgi";

export type BlastProgram = "blastn" | "megablast" | "blastp" | "blastx" | "tblastn";

const DEFAULT_DB: Record<BlastProgram, string> = {
  blastn: "nt", megablast: "nt", blastp: "nr", blastx: "nr", tblastn: "nt",
};

export type Hit = {
  accession: string;
  title: string;
  identity: number;
  length: number;
  queryFrom: number;
  queryTo: number;
  hitFrom: number;
  hitTo: number;
  evalue: number;
  bits: number;
};

export function blastBody(sequence: string, program: BlastProgram = "megablast", database?: string): string {
  const params: Record<string, string> = {
    tool: TOOL,
    CMD: "Put",
    PROGRAM: program === "megablast" ? "blastn" : program,
    DATABASE: database ?? DEFAULT_DB[program],
    QUERY: sequence,
    HITLIST_SIZE: "50",
  };
  if (program === "megablast") params.MEGABLAST = "on";
  return Object.entries(params)
    .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`)
    .join("&");
}

/** The search's id, and how many seconds NCBI thinks it will take. */
export function readSubmit(body: string): { rid: string; wait: number } | { error: string } {
  const rid = /RID\s*=\s*([A-Z0-9]+)/i.exec(body);
  if (!rid) return { error: "NCBI didn't give the search an id; it may be busy" };
  const wait = /RTOE\s*=\s*(\d+)/i.exec(body);
  return { rid: rid[1], wait: wait ? Number(wait[1]) : 30 };
}

export function statusUrl(rid: string): string {
  return `${BLAST_CGI}?CMD=Get&FORMAT_OBJECT=SearchInfo&RID=${encodeURIComponent(rid)}&tool=${TOOL}`;
}

export function readStatus(body: string): "ready" | "waiting" | "failed" | "unknown" {
  const m = /Status=([A-Z_]+)/.exec(body);
  if (!m) return "unknown";
  if (m[1] === "READY") return "ready";
  if (m[1] === "WAITING") return "waiting";
  if (m[1] === "FAILED") return "failed";
  return "unknown";
}

export function resultUrl(rid: string): string {
  return `${BLAST_CGI}?CMD=Get&RID=${encodeURIComponent(rid)}&FORMAT_TYPE=XML&ALIGNMENTS=50&DESCRIPTIONS=50&tool=${TOOL}`;
}

const tags = new Map<string, RegExp>();
function tag(xml: string, name: string): string | null {
  let re = tags.get(name);
  if (!re) {
    re = new RegExp(`<${name}[^>]*>([\\s\\S]*?)<\\/${name}>`);
    tags.set(name, re);
  }
  const m = re.exec(xml);
  return m ? m[1] : null;
}

/** The hits of a BLAST result, best first as NCBI sends them. */
export function readHits(xml: string): Hit[] {
  const out: Hit[] = [];
  if (!xml || !xml.trim()) return out;
  for (const match of xml.matchAll(/<Hit[^>]*>([\s\S]*?)<\/Hit>/g)) {
    const block = match[1];
    const hsp = /<Hsp>([\s\S]*?)<\/Hsp>/.exec(block)?.[1];
    if (!hsp) continue;
    const identities = Number(tag(hsp, "Hsp_identity") ?? 0);
    const length = Number(tag(hsp, "Hsp_align-len") ?? 0);
    out.push({
      accession: tag(block, "Hit_accession") ?? "",
      title: (tag(block, "Hit_def") ?? "").replace(/&gt;/g, ">").replace(/&amp;/g, "&"),
      identity: length > 0 ? identities / length : 0,
      length,
      queryFrom: Number(tag(hsp, "Hsp_query-from") ?? 0),
      queryTo: Number(tag(hsp, "Hsp_query-to") ?? 0),
      hitFrom: Number(tag(hsp, "Hsp_hit-from") ?? 0),
      hitTo: Number(tag(hsp, "Hsp_hit-to") ?? 0),
      evalue: Number(tag(hsp, "Hsp_evalue") ?? 0),
      bits: Number(tag(hsp, "Hsp_bit-score") ?? 0),
    });
  }
  return out;
}

/** Submits a search and waits for it, checking no more often than NCBI
 * asks. `onWait` hears every check, so a command can say what is going on. */
export async function blast(
  sequence: string,
  http: { get: HttpGet; post: HttpPost; sleep: (ms: number) => Promise<void> },
  options: { program?: BlastProgram; database?: string; tries?: number; onWait?: (seconds: number, tries: number) => void } = {},
): Promise<{ hits: Hit[]; rid: string } | { error: string }> {
  const seq = sequence.replace(/\s/g, "");
  if (seq.length < 20) return { error: "BLAST wants at least 20 bases" };
  let body: string;
  try {
    body = await http.post(BLAST_CGI, blastBody(seq, options.program ?? "megablast", options.database));
  } catch (e) {
    return { error: e instanceof Error ? e.message : String(e) };
  }
  const submitted = readSubmit(body);
  if ("error" in submitted) return submitted;
  const tries = options.tries ?? 20;
  let waited = 0;
  for (let i = 0; i < tries; i++) {
    const seconds = i === 0 ? Math.min(60, Math.max(10, submitted.wait)) : 60;
    options.onWait?.(waited += seconds, i + 1);
    await http.sleep(seconds * 1000);
    let status: string;
    try {
      status = readStatus(await http.get(statusUrl(submitted.rid)));
    } catch (e) {
      return { error: e instanceof Error ? e.message : String(e) };
    }
    if (status === "failed") return { error: "NCBI says the search failed" };
    if (status === "unknown") return { error: `NCBI no longer knows the search ${submitted.rid}` };
    if (status === "ready") {
      try {
        return { hits: readHits(await http.get(resultUrl(submitted.rid))), rid: submitted.rid };
      } catch (e) {
        return { error: e instanceof Error ? e.message : String(e) };
      }
    }
  }
  return { error: `the search ${submitted.rid} is still running; look it up at NCBI with that id` };
}
