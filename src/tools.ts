// The tools atomd's agent may call. Each one answers in plain words, short
// enough for a model to read, and every number it gives is worked out by
// the same code the panels use.
//
// Nothing here touches the vault: the caller hands in `find`, `list` and
// `annotate`, so the tools can be tried on their own.
import { gcContent, span, type Plasmid } from "./plasmid";
import { findOrfs, gcShare, meltingTemp, reverseComplement, translate } from "./seq";
import { chooseEnzymes, findEnzyme, readEnzymeList, type Enzyme } from "./enzymes";
import { cutCounts, digest, findSites, type Site } from "./digest";
import { designPairs, slice, type Pair } from "./primer";
import { findGuides, PROFILES } from "./crispr";
import { optimize, TABLES, type TableId } from "./codon";
import { alignGlobal, mapRead } from "./align";

export type Helpers = {
  /** Every plasmid note the vault holds. */
  list: () => Promise<{ path: string; name: string; length: number | null }[]>;
  /** A plasmid by name or by the path of its note. */
  find: (nameOrPath: string) => Promise<{ plasmid: Plasmid; path: string } | { error: string }>;
  /** Writes what the feature library finds into a note; how many it wrote. */
  annotate: (path: string) => Promise<number>;
};

const n = (x: number) => x.toLocaleString("en-US");
const pct = (x: number) => `${(x * 100).toFixed(1)}%`;

/** A stretch of bases a tool was asked about: written out, or a plasmid's. */
async function basesOf(
  args: { sequence?: string; plasmid?: string; start?: number; end?: number },
  h: Helpers,
): Promise<{ bases: string; what: string } | { error: string }> {
  if (args.sequence) {
    const bases = args.sequence.toUpperCase().replace(/\s/g, "");
    if (!/^[ACGTURYSWKMBDHVN]+$/.test(bases)) return { error: "those aren't bases" };
    return { bases, what: "the bases given" };
  }
  if (!args.plasmid) return { error: "name a plasmid, or give the bases" };
  const got = await h.find(args.plasmid);
  if ("error" in got) return got;
  const p = got.plasmid;
  if (!p.sequence) return { error: `${p.name} has no bases in its block` };
  if (args.start == null && args.end == null) return { bases: p.sequence, what: p.name };
  const from = Math.max(1, args.start ?? 1);
  const to = Math.min(p.length, args.end ?? p.length);
  return { bases: slice(p.sequence, from, to), what: `${p.name} ${n(from)}\u2013${n(to)}` };
}

function featureLines(p: Plasmid): string[] {
  return p.features.map((f, i) =>
    `${String(i + 1).padStart(2)}  ${f.name} \u00b7 ${f.type} \u00b7 ${n(f.start)}..${n(f.end)}`
    + ` (${f.strand === -1 ? "-" : "+"}, ${n(span(f, p.length))} bp)`);
}

function siteLines(sites: readonly Site[]): string[] {
  const seen = new Map<string, number[]>();
  for (const s of sites) {
    const at = seen.get(s.enzyme.name) ?? [];
    if (!at.includes(s.topCut)) at.push(s.topCut);
    seen.set(s.enzyme.name, at);
  }
  return [...seen].map(([name, at]) => `${name}: ${at.sort((a, b) => a - b).map(n).join(", ")}`);
}

function pairLines(pairs: readonly Pair[]): string[] {
  return pairs.flatMap((pair, i) => [
    `${i + 1}. product ${n(pair.product)} bp, Tm gap ${pair.tmGap.toFixed(1)} \u00b0C`,
    `   F ${pair.forward.sequence} (Tm ${pair.forward.tm.toFixed(1)} \u00b0C, GC ${(pair.forward.gc * 100).toFixed(0)}%, ${n(pair.forward.start)}..${n(pair.forward.end)})`,
    `   R ${pair.reverse.sequence} (Tm ${pair.reverse.tm.toFixed(1)} \u00b0C, GC ${(pair.reverse.gc * 100).toFixed(0)}%, ${n(pair.reverse.start)}..${n(pair.reverse.end)})`,
  ]);
}

/** The enzymes a tool was asked for: named, the common set, or all. */
function enzymesFor(asked: string | undefined): { enzymes: Enzyme[] } | { error: string } {
  if (!asked || !asked.trim()) return { enzymes: [...chooseEnzymes("MCS")] };
  const word = asked.trim().toLowerCase();
  if (word === "all" || word === "mcs" || word === "common") return { enzymes: [...chooseEnzymes(word === "all" ? "all" : "MCS")] };
  const read = readEnzymeList(asked);
  if (!read.enzymes.length) return { error: `no enzyme of those names: ${read.unknown.join(", ")}` };
  return { enzymes: read.enzymes };
}

/** The tools themselves, by the name the model calls them. */
export function molbioTools(h: Helpers): Record<string, (args: any) => Promise<string>> {
  return {
    molbio_plasmids: async () => {
      const list = await h.list();
      if (!list.length) return "This vault holds no plasmid notes yet.";
      return [
        `${list.length} plasmid${list.length === 1 ? "" : "s"}:`,
        ...list.map((x) => `- ${x.name}${x.length ? ` \u00b7 ${n(x.length)} bp` : ""} \u00b7 ${x.path}`),
      ].join("\n");
    },

    molbio_plasmid: async (args: { plasmid: string; sequence?: boolean }) => {
      const got = await h.find(args.plasmid);
      if ("error" in got) return got.error;
      const p = got.plasmid;
      const out = [
        `${p.name} \u00b7 ${n(p.length)} bp \u00b7 ${p.topology} \u00b7 ${p.features.length} features \u00b7 ${got.path}`,
        p.sequence ? `GC ${pct(gcContent(p.sequence) ?? 0)}` : "no bases in the block",
        ...featureLines(p),
      ];
      if (args.sequence && p.sequence) {
        out.push("", p.sequence.length > 20000 ? `${p.sequence.slice(0, 20000)}\u2026 (${n(p.sequence.length)} bases in all)` : p.sequence);
      }
      return out.join("\n");
    },

    molbio_digest: async (args: { plasmid: string; enzymes?: string }) => {
      const got = await h.find(args.plasmid);
      if ("error" in got) return got.error;
      const p = got.plasmid;
      if (!p.sequence) return `${p.name} has no bases to cut.`;
      const pool = enzymesFor(args.enzymes);
      if ("error" in pool) return pool.error;
      const topology = p.topology === "circular" ? "circular" : "linear";
      const sites = findSites(p.sequence, pool.enzymes, topology);
      if (!sites.length) return `None of those enzymes cut ${p.name}.`;
      const counts = cutCounts(sites, pool.enzymes);
      const fragments = digest(p.sequence, sites, topology);
      const once = [...counts].filter(([, c]) => c === 1).map(([name]) => name);
      return [
        `${p.name} cut with ${pool.enzymes.length} enzyme${pool.enzymes.length === 1 ? "" : "s"}: ${fragments.length} fragments`,
        `Fragments: ${fragments.map((f) => `${n(f.length)} bp`).join(", ")}`,
        once.length ? `Cuts once: ${once.join(", ")}` : "",
        ...siteLines(sites),
      ].filter(Boolean).join("\n");
    },

    molbio_sites: async (args: { plasmid: string; enzymes?: string; unique?: boolean }) => {
      const got = await h.find(args.plasmid);
      if ("error" in got) return got.error;
      const p = got.plasmid;
      if (!p.sequence) return `${p.name} has no bases.`;
      const pool = enzymesFor(args.enzymes);
      if ("error" in pool) return pool.error;
      const topology = p.topology === "circular" ? "circular" : "linear";
      const sites = findSites(p.sequence, pool.enzymes, topology);
      const counts = cutCounts(sites, pool.enzymes);
      const kept = sites.filter((s) => !args.unique || counts.get(s.enzyme.name) === 1);
      if (!kept.length) return args.unique ? `Nothing cuts ${p.name} just once.` : `Nothing of those cuts ${p.name}.`;
      return [`${p.name}:`, ...siteLines(kept)].join("\n");
    },

    molbio_translate: async (args: { sequence?: string; plasmid?: string; start?: number; end?: number; frame?: number; orfs?: boolean }) => {
      const got = await basesOf(args, h);
      if ("error" in got) return got.error;
      const { bases, what } = got;
      const frame = args.frame ?? 1;
      const strand = frame < 0 ? reverseComplement(bases) : bases;
      const offset = Math.abs(frame) - 1;
      const protein = translate(strand.slice(offset));
      const out = [
        `${what}: ${n(bases.length)} bases, GC ${pct(gcShare(bases))}`,
        `Frame ${frame > 0 ? `+${frame}` : frame}: ${protein}`,
      ];
      if (args.orfs) {
        const orfs = findOrfs(bases, 100).slice(0, 10);
        out.push(orfs.length
          ? `ORFs of 100 codons or more: ${orfs.map((o) => `${n(o.start)}..${n(o.end)} (${o.frame > 0 ? "+" : ""}${o.frame}, ${n(o.aa)} aa)`).join("; ")}`
          : "No ORF of 100 codons or more.");
      }
      return out.join("\n");
    },

    molbio_tm: async (args: { sequence: string }) => {
      const bases = (args.sequence ?? "").toUpperCase().replace(/\s/g, "");
      if (!/^[ACGT]{6,}$/.test(bases)) return "give at least six unambiguous bases";
      return `${bases}: ${n(bases.length)} nt, Tm ${meltingTemp(bases).toFixed(1)} \u00b0C, GC ${pct(gcShare(bases))}`;
    },

    molbio_primers: async (args: { plasmid: string; start?: number; end?: number; feature?: string; count?: number }) => {
      const got = await h.find(args.plasmid);
      if ("error" in got) return got.error;
      const p = got.plasmid;
      if (!p.sequence) return `${p.name} has no bases to amplify.`;
      let from = args.start ?? 1;
      let to = args.end ?? p.length;
      let what = `${p.name} ${n(from)}\u2013${n(to)}`;
      if (args.feature) {
        const f = p.features.find((x) => x.name.toLowerCase() === args.feature!.toLowerCase());
        if (!f) return `${p.name} has no feature called ${args.feature}.`;
        from = f.start;
        to = f.end;
        what = `${f.name} in ${p.name}`;
      }
      const pairs = designPairs(p.sequence, from, to, { topology: p.topology === "circular" ? "circular" : "linear" }, Math.min(5, Math.max(1, args.count ?? 3)));
      if (!pairs.length) return `No primer pair fits ${what}.`;
      return [`Primers for ${what}:`, ...pairLines(pairs)].join("\n");
    },

    molbio_guides: async (args: { plasmid: string; start?: number; end?: number; profile?: string; count?: number }) => {
      const got = await h.find(args.plasmid);
      if ("error" in got) return got.error;
      const p = got.plasmid;
      if (!p.sequence) return `${p.name} has no bases.`;
      const profile = PROFILES.find((x) => x.id === (args.profile ?? "spcas9")) ?? PROFILES[0];
      const guides = findGuides(p.sequence, {
        profile,
        topology: p.topology === "circular" ? "circular" : "linear",
        range: args.start != null && args.end != null ? [args.start, args.end] : null,
        limit: Math.min(20, Math.max(1, args.count ?? 5)),
      });
      if ("error" in guides) return guides.error;
      if (!guides.length) return `No ${profile.name} guide in that stretch of ${p.name}.`;
      return [
        `${profile.name} guides in ${p.name}:`,
        ...guides.map((g, i) =>
          `${i + 1}. ${g.spacer} ${g.pam} \u00b7 ${g.strand > 0 ? "+" : "-"} ${n(g.start)}..${n(g.end)}`
          + ` \u00b7 cut after ${n(g.cut)} \u00b7 GC ${(g.gc * 100).toFixed(0)}% \u00b7 score ${g.score.toFixed(2)}`
          + (g.warnings.length ? ` \u00b7 ${g.warnings.join(", ")}` : "")),
      ].join("\n");
    },

    molbio_optimize: async (args: { sequence?: string; plasmid?: string; start?: number; end?: number; organism?: string; avoid?: string }) => {
      const got = await basesOf(args, h);
      if ("error" in got) return got.error;
      const table = (TABLES.find((x) => x.id === (args.organism ?? "ecoli"))?.id ?? "ecoli") as TableId;
      const avoid = args.avoid ? readEnzymeList(args.avoid).enzymes.map((e) => e.name) : [];
      const result = optimize(got.bases, { table, avoid });
      if ("error" in result) return result.error;
      return [
        `${got.what} optimized for ${TABLES.find((x) => x.id === table)!.name}:`,
        `${result.changed} codons changed \u00b7 CAI ${result.cai.before.toFixed(2)} \u2192 ${result.cai.after.toFixed(2)}`
        + ` \u00b7 GC ${pct(result.gc.before)} \u2192 ${pct(result.gc.after)}`
        + (avoid.length ? ` \u00b7 ${result.left.length ? `still holds ${result.left.join(", ")}` : `clear of ${avoid.join(", ")}`}` : ""),
        result.sequence,
      ].join("\n");
    },

    molbio_align: async (args: { a: string; b: string; read?: boolean }) => {
      const first = await basesOf({ plasmid: args.a, sequence: /^[ACGTacgt\s]+$/.test(args.a) ? args.a : undefined }, h);
      if ("error" in first) return first.error;
      const second = await basesOf({ plasmid: args.b, sequence: /^[ACGTacgt\s]+$/.test(args.b) ? args.b : undefined }, h);
      if ("error" in second) return second.error;
      if (args.read) {
        const mapped = mapRead(second.bases, first.bases);
        if ("trouble" in mapped) return mapped.trouble;
        const where = mapped.alignment;
        return `${second.what} sits in ${first.what} at ${n(where.aStart)}..${n(where.aEnd)}`
          + ` on the ${mapped.strand > 0 ? "plus" : "minus"} strand, ${pct(where.identity)} the same.`;
      }
      const lined = alignGlobal(first.bases, second.bases);
      if ("trouble" in lined) return lined.trouble;
      return `${first.what} and ${second.what}: ${pct(lined.identity)} the same over ${n(lined.a.length)} columns, score ${n(lined.score)}.`;
    },

    molbio_annotate: async (args: { plasmid: string }) => {
      const got = await h.find(args.plasmid);
      if ("error" in got) return got.error;
      const added = await h.annotate(got.path);
      return added
        ? `Wrote ${added} feature${added === 1 ? "" : "s"} into ${got.plasmid.name}.`
        : `The library found nothing new in ${got.plasmid.name}.`;
    },

    molbio_enzyme: async (args: { name: string }) => {
      const enzyme = findEnzyme(args.name ?? "");
      if (!enzyme) return `No enzyme called ${args.name}.`;
      const cut = enzyme.overhang > 0 ? `${enzyme.overhang} base 5' overhang`
        : enzyme.overhang < 0 ? `${-enzyme.overhang} base 3' overhang` : "blunt";
      return `${enzyme.name}: ${enzyme.site}, cuts after ${enzyme.top} on the top strand and ${enzyme.bottom} on the bottom, ${cut}`
        + `${enzyme.typeIIs ? ", cuts outside its site" : ""}${enzyme.palindromic ? ", palindromic" : ""}`
        + `${enzyme.needs ? `, only ${enzyme.needs} DNA` : ""}.`;
    },
  };
}
