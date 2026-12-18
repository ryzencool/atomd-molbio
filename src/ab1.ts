// Sanger traces: reading an ABIF (.ab1) file.
//
// An ABIF file is a header, a directory of entries, and the data each entry
// points at. An entry's data sits at its offset, unless it is four bytes or
// fewer, in which case the offset field holds the data itself. Everything is
// big-endian. What a chromatogram needs is the base calls (PBAS), where each
// one peaks (PLOC), the four traces (DATA 9 to 12), which trace belongs to
// which base (FWO_), and the quality of each call (PCON).

export type Trace = {
  /** The read, as the machine called it. */
  bases: string;
  /** Where each call peaks, as a sample number. */
  peaks: number[];
  /** Phred-like quality of each call, 0 when the file has none. */
  quality: number[];
  /** One run of samples per base, in A, C, G, T order. */
  channels: { A: number[]; C: number[]; G: number[]; T: number[] };
  /** What the machine called the sample. */
  sample?: string;
  /** The instrument's name for the run. */
  machine?: string;
};

const B64 = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";

/** Base64 to bytes, without leaning on the host having `atob`. */
export function fromBase64(text: string): Uint8Array {
  const clean = text.replace(/[^A-Za-z0-9+/]/g, "");
  const out = new Uint8Array(Math.floor((clean.length * 3) / 4));
  let byte = 0;
  let bits = 0;
  let at = 0;
  for (const c of clean) {
    const v = B64.indexOf(c);
    if (v < 0) continue;
    byte = (byte << 6) | v;
    bits += 6;
    if (bits >= 8) {
      bits -= 8;
      out[at++] = (byte >> bits) & 0xff;
    }
  }
  return out.subarray(0, at);
}

type Entry = { name: string; number: number; type: number; size: number; count: number; bytes: number; offset: number };

function readEntries(data: Uint8Array, view: DataView): Entry[] {
  const entries: Entry[] = [];
  const count = view.getInt32(18, false);
  const start = view.getInt32(26, false);
  for (let i = 0; i < count; i++) {
    const at = start + i * 28;
    if (at + 28 > data.length) break;
    entries.push({
      name: String.fromCharCode(data[at], data[at + 1], data[at + 2], data[at + 3]),
      number: view.getInt32(at + 4, false),
      type: view.getInt16(at + 8, false),
      size: view.getInt16(at + 10, false),
      count: view.getInt32(at + 12, false),
      bytes: view.getInt32(at + 16, false),
      offset: at + 20, // where the offset field itself is
    });
  }
  return entries;
}

function dataStart(view: DataView, e: Entry): number {
  // Four bytes or fewer live in the offset field.
  return e.bytes <= 4 ? e.offset : view.getInt32(e.offset, false);
}

function readText(data: Uint8Array, view: DataView, e: Entry): string {
  const at = dataStart(view, e);
  // A pString keeps its length in the first byte; a cString runs to a zero.
  if (e.type === 18) {
    const len = data[at];
    return String.fromCharCode(...data.subarray(at + 1, at + 1 + len));
  }
  let end = at + e.bytes;
  if (e.type === 19) end = at + Math.max(0, e.bytes - 1);
  return String.fromCharCode(...data.subarray(at, end));
}

function readShorts(data: Uint8Array, view: DataView, e: Entry): number[] {
  const at = dataStart(view, e);
  const out: number[] = [];
  for (let i = 0; i < e.count; i++) {
    const p = at + i * 2;
    if (p + 2 > data.length) break;
    out.push(view.getInt16(p, false));
  }
  return out;
}

function readBytes(data: Uint8Array, view: DataView, e: Entry): number[] {
  const at = dataStart(view, e);
  return [...data.subarray(at, at + e.count)];
}

/** Read an .ab1 file. `input` is the file's bytes, or its base64. */
export function parseAb1(input: Uint8Array | string): Trace | { error: string } {
  const data = typeof input === "string" ? fromBase64(input) : input;
  if (data.length < 30) return { error: "the file is too short to be a trace" };
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
  const magic = String.fromCharCode(data[0], data[1], data[2], data[3]);
  if (magic !== "ABIF") return { error: "this is not an ABIF trace file" };

  const entries = readEntries(data, view);
  const find = (name: string, number?: number) =>
    entries.find((e) => e.name === name && (number == null || e.number === number));

  const basesEntry = find("PBAS", 2) ?? find("PBAS", 1) ?? find("PBAS");
  if (!basesEntry) return { error: "the trace holds no base calls" };
  const bases = readText(data, view, basesEntry).replace(/[^A-Za-z]/g, "").toUpperCase();

  const peaksEntry = find("PLOC", 2) ?? find("PLOC", 1) ?? find("PLOC");
  const peaks = peaksEntry ? readShorts(data, view, peaksEntry) : [];

  const qualityEntry = find("PCON", 2) ?? find("PCON", 1) ?? find("PCON");
  const quality = qualityEntry ? readBytes(data, view, qualityEntry) : [];

  // FWO_ says which base each of the four traces belongs to.
  const orderEntry = find("FWO_", 1) ?? find("FWO_");
  const order = (orderEntry ? readText(data, view, orderEntry) : "GATC").toUpperCase();
  const channels: Trace["channels"] = { A: [], C: [], G: [], T: [] };
  for (let i = 0; i < 4; i++) {
    const entry = find("DATA", 9 + i);
    if (!entry) continue;
    const base = order[i] as "A" | "C" | "G" | "T";
    if (base in channels) channels[base] = readShorts(data, view, entry);
  }

  const sampleEntry = find("SMPL", 1);
  const machineEntry = find("MCHN", 1);
  return {
    bases,
    peaks,
    quality,
    channels,
    sample: sampleEntry ? readText(data, view, sampleEntry).trim() || undefined : undefined,
    machine: machineEntry ? readText(data, view, machineEntry).trim() || undefined : undefined,
  };
}

/** The stretch of a read worth keeping: from where quality first holds up
 * to where it falls away. Mott's trimming, as Phred does it. */
export function goodRange(quality: readonly number[], limit = 20, window = 10): [number, number] {
  if (!quality.length) return [1, 0];
  const cut = 10 ** (-limit / 10);
  let best = 0, bestFrom = 0, bestTo = 0;
  let run = 0, from = 0;
  for (let i = 0; i < quality.length; i++) {
    const score = cut - 10 ** (-quality[i] / 10);
    run += score;
    if (run < 0) { run = 0; from = i + 1; continue; }
    if (run > best) { best = run; bestFrom = from; bestTo = i; }
  }
  if (best <= 0) return [1, 0];
  void window;
  return [bestFrom + 1, bestTo + 1];
}
