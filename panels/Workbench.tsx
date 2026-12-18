/** @jsxImportSource nsh */
// The molecular workbench: a plasmid picked on the left, its map or its
// sequence in the middle, and what is selected on the right. The map, the
// list and the sequence share one selection, so picking a feature anywhere
// shows it everywhere.
import { computed, mount, signal, View } from "nsh";
import { connect, resource, t } from "atomd";
import { Button, Column, Empty, Row, Text as PanelText } from "atomd/panel";
import { Text as NshText } from "nsh";
import { featureLine, MapCanvas, plasmidSummary } from "../src/plasmid-map";
import { buildModel, SequenceBody } from "../src/sequence-view";
import { featureColor, gcContent, span, type Plasmid } from "../src/plasmid";
import { gcShare, meltingTemp, translate } from "../src/seq";
import type { SequenceOptions } from "../src/sequence-block";
import { ink, Text } from "../src/ui";
import { COMMON, findEnzyme, type Enzyme } from "../src/enzymes";
import { bands, cutCounts, digest, findSites, LADDER_1KB, type End, type Site } from "../src/digest";
import { Gel, type Lane } from "../src/gel";
import { designPairs, type Pair, type Primer } from "../src/primer";

const bg = connect<typeof import("../App").api>();

const notes = resource(() => bg.plasmids(), { reloadOn: [bg.changed] });
const path = signal<string | null>(null);
const tab = signal<"map" | "sequence" | "digest" | "primers">("map");
const selected = signal(-1);
/** The enzymes the digest tab has on; their cuts show on the map too. */
const picked = signal<readonly string[]>([]);

// The note picked, else the first the vault has.
const current = computed(() => path() ?? notes()?.[0]?.path ?? null);
const loaded = resource(() => {
  const p = current();
  return p ? bg.read(p) : null;
}, { reloadOn: [bg.changed] });
const plasmid = computed<Plasmid | null>(() => loaded()?.plasmids[0] ?? null);

/** A row of a list that shows whether it is picked. `atomd/panel`'s Button
 * reads its variant once, so the highlight wouldn't follow the signal. */
function PickRow(props: { label: string; on: () => boolean; onPress: () => void; color?: string; testID?: string }) {
  return (
    <View
      role="button"
      class="flex-row items-center gap-2 rounded-md px-2 py-1.5 hover:bg-muted"
      classList={{ "bg-muted": props.on() }}
      onPress={props.onPress}
      testID={props.testID}
    >
      {props.color ? <View style={{ width: 9, height: 9, borderRadius: 2.5, backgroundColor: props.color }} /> : null}
      <NshText
        class={props.on() ? "font-semibold text-foreground" : "text-foreground"}
        style={{ fontFamily: "system-ui", fontSize: 13, lineHeight: 19 }}
      >
        {props.label}
      </NshText>
    </View>
  );
}

/** One of a row of tabs; `atomd/panel`'s Button would keep the look it
 * had when it was made. */
function Tab(props: { label: string; on: () => boolean; disabled?: boolean; onPress: () => void; testID?: string }) {
  return (
    <View
      role="button"
      class="rounded-md px-3 py-1.5 border border-border"
      classList={{ "bg-primary border-primary": props.on(), "opacity-50": !!props.disabled }}
      onPress={() => { if (!props.disabled) props.onPress(); }}
      testID={props.testID}
    >
      <NshText
        class={props.on() ? "font-semibold text-primary-foreground" : "text-foreground"}
        style={{ fontFamily: "system-ui", fontSize: 13, lineHeight: 19 }}
      >
        {props.label}
      </NshText>
    </View>
  );
}

/** A small on/off chip, named for an enzyme and how often it cuts. */
function Chip(props: { label: string; on: () => boolean; onPress: () => void; testID?: string }) {
  return (
    <View
      role="button"
      class="rounded-full border border-border px-2 py-1"
      classList={{ "bg-primary border-primary": props.on() }}
      onPress={props.onPress}
      testID={props.testID}
    >
      <NshText
        class={props.on() ? "font-semibold text-primary-foreground" : "text-foreground"}
        style={{ fontFamily: "system-ui", fontSize: 12, lineHeight: 16 }}
      >
        {props.label}
      </NshText>
    </View>
  );
}

const SEQUENCE_OPTIONS: SequenceOptions = {
  plasmid: "", bases: null, source: null, range: null, wrap: null, features: true,
  translation: null, complement: true, gc: false, gcWindow: 10, orfs: false, restriction: null,
};

function Sidebar() {
  return (
    <Column gap={2}>
      <PanelText size="sm" tone="muted" text={t("workbench.plasmids")} />
      {() => {
        const list = notes();
        if (!list) return <PanelText size="sm" tone="muted" text={t("workbench.loading")} />;
        if (!list.length) return <PanelText size="sm" tone="muted" text={t("workbench.noPlasmids")} />;
        return list.map((n) => (
          <PickRow
            label={n.name}
            on={() => current() === n.path}
            testID={`plasmid-${n.path}`}
            onPress={() => { path.set(n.path); selected.set(-1); }}
          />
        ));
      }}
    </Column>
  );
}

/** The selected feature, or the plasmid itself when none is. */
function Properties(props: { plasmid: Plasmid }) {
  const p = props.plasmid;
  return (
    <Column gap={8}>
      {() => {
        const i = selected();
        if (i < 0 || i >= p.features.length) {
          const gc = gcContent(p.sequence);
          return (
            <Column gap={3}>
              <Text weight="semibold" text={p.name} />
              <Text size="sm" tone="muted" text={`${p.length.toLocaleString("en-US")} bp \u00b7 ${t(p.topology)}`} />
              {gc == null
                ? <Text size="sm" tone="muted" text={t("workbench.noSequence")} />
                : <Text size="sm" tone="muted" text={`GC ${(gc * 100).toFixed(1)}%`} />}
              <Text size="sm" tone="muted" text={t("features", { count: p.features.length })} />
            </Column>
          );
        }
        const f = p.features[i];
        const bases = p.sequence
          ? (f.end >= f.start ? p.sequence.slice(f.start - 1, f.end) : p.sequence.slice(f.start - 1) + p.sequence.slice(0, f.end))
          : "";
        const aa = bases && bases.length % 3 === 0 ? translate(bases) : "";
        return (
          <Column gap={3}>
            <Row gap={6}>
              <View style={{ width: 10, height: 10, borderRadius: 3, backgroundColor: featureColor(f, ink().dark) }} />
              <Text weight="semibold" text={f.name} />
            </Row>
            <Text size="sm" tone="muted" text={featureLine(f, p.length)} />
            {bases ? <Text size="sm" tone="muted" text={`GC ${(gcShare(bases) * 100).toFixed(1)}%${bases.length <= 60 ? ` \u00b7 Tm ${meltingTemp(bases).toFixed(1)} \u00b0C` : ""}`} /> : null}
            {aa ? <Text size="sm" mono text={aa.length > 120 ? `${aa.slice(0, 120)}\u2026` : aa} /> : null}
            {bases && bases.length <= 90 ? <Text size="sm" mono tone="muted" text={bases} /> : null}
          </Column>
        );
      }}
    </Column>
  );
}

function Features(props: { plasmid: Plasmid }) {
  const p = props.plasmid;
  return (
    <Column gap={2}>
      <PanelText size="sm" tone="muted" text={t("workbench.features")} />
      {p.features.map((f, i) => (
        <PickRow
          label={f.name}
          color={featureColor(f, ink().dark)}
          on={() => selected() === i}
          testID={`feature-${i}`}
          onPress={() => selected.set(selected() === i ? -1 : i)}
        />
      ))}
      {p.features.length ? null : <PanelText size="sm" tone="muted" text={t("workbench.noFeatures")} />}
    </Column>
  );
}

/** Which enzymes to offer: the common ones that cut this plasmid, fewest first. */
function offered(p: Plasmid): { enzyme: Enzyme; count: number }[] {
  if (!p.sequence) return [];
  const topology = p.topology === "circular" ? "circular" : "linear";
  const sites = findSites(p.sequence, COMMON, topology);
  const counts = cutCounts(sites, COMMON);
  return COMMON
    .map((enzyme) => ({ enzyme, count: counts.get(enzyme.name) ?? 0 }))
    .filter((e) => e.count > 0 && e.count <= 8)
    .sort((a, b) => a.count - b.count || a.enzyme.name.localeCompare(b.enzyme.name));
}

/** The sites of the enzymes the digest tab has on. */
function pickedSites(p: Plasmid): Site[] {
  const names = picked();
  if (!p.sequence || !names.length) return [];
  const enzymes = names.map(findEnzyme).filter((e): e is Enzyme => !!e);
  return findSites(p.sequence, enzymes, p.topology === "circular" ? "circular" : "linear");
}

function Digest(props: { plasmid: Plasmid }) {
  const p = props.plasmid;
  const choices = offered(p);
  const topology = p.topology === "circular" ? "circular" : "linear";
  const fragments = computed(() => {
    const sites = pickedSites(p);
    return sites.length ? digest(p.sequence!, sites, topology) : [];
  });
  const lanes = computed<Lane[]>(() => {
    const f = fragments();
    return [
      { label: t("digest.ladder"), bands: LADDER_1KB.map((bp) => ({ bp, count: 1 })) },
      { label: f.length ? t("digest.cut", { count: f.length }) : t("digest.uncut"), bands: f.length ? bands(f) : [{ bp: p.length, count: 1 }] },
    ];
  });
  return (
    <Column gap={10}>
      {choices.length
        ? <View class="flex-row flex-wrap gap-1.5">
          {choices.map(({ enzyme, count }) => (
            <Chip
              label={count > 1 ? `${enzyme.name} \u00d7${count}` : enzyme.name}
              on={() => picked().includes(enzyme.name)}
              testID={`enzyme-${enzyme.name}`}
              onPress={() => picked.set(
                picked().includes(enzyme.name)
                  ? picked().filter((n) => n !== enzyme.name)
                  : [...picked(), enzyme.name],
              )}
            />
          ))}
        </View>
        : <PanelText size="sm" tone="muted" text={t("digest.noCutters")} />}
      <Gel lanes={() => lanes()} />
      {() => {
        const f = fragments();
        if (!f.length) return <PanelText size="sm" tone="muted" text={t("digest.pick")} />;
        return (
          <Column gap={2}>
            {f.map((frag) => (
              <Row gap={8}>
                <Text size="sm" weight="semibold" text={`${frag.length.toLocaleString("en-US")} bp`} />
                <Text
                  size="sm"
                  tone="muted"
                  text={[
                    `${frag.start.toLocaleString("en-US")}\u2013${frag.end.toLocaleString("en-US")}`,
                    endLabel(frag.left),
                    endLabel(frag.right),
                  ].join(" \u00b7 ")}
                />
              </Row>
            ))}
          </Column>
        );
      }}
    </Column>
  );
}

/** One end of a fragment: the enzyme, and what it left hanging. */
function endLabel(end: End): string {
  if (!end.enzyme) return t("digest.end");
  if (!end.overhang) return `${end.enzyme} ${t("digest.blunt")}`;
  return `${end.enzyme} ${end.side}' ${end.overhang}`;
}

/** The stretch primers are designed for: the selected feature, else all of it. */
function targetOf(p: Plasmid): { start: number; end: number; name: string } {
  const i = selected();
  const f = i >= 0 && i < p.features.length ? p.features[i] : null;
  return f ? { start: f.start, end: f.end, name: f.name } : { start: 1, end: p.length, name: p.name };
}

function primerLine(p: Primer): string {
  return [
    `${p.sequence.length} nt`,
    `Tm ${p.tm.toFixed(1)} \u00b0C`,
    `GC ${(p.gc * 100).toFixed(0)}%`,
    `${p.start.toLocaleString("en-US")}\u2013${p.end.toLocaleString("en-US")}`,
  ].join(" \u00b7 ");
}

function Primers(props: { plasmid: Plasmid }) {
  const p = props.plasmid;
  const topology = p.topology === "circular" ? "circular" : "linear";
  const target = computed(() => targetOf(p));
  const pairs = computed(() => {
    const tg = target();
    return designPairs(p.sequence!, tg.start, tg.end, { topology }, 5);
  });
  const chosen = signal(0);
  return (
    <Column gap={10}>
      {() => {
        const tg = target();
        return (
          <Row gap={8}>
            <Text size="sm" tone="muted" text={t("primers.target")} />
            <Text size="sm" weight="semibold" text={tg.name} />
            <Text
              size="sm"
              tone="muted"
              text={`${tg.start.toLocaleString("en-US")}\u2013${tg.end.toLocaleString("en-US")} \u00b7 ${t("primers.pickFeature")}`}
            />
          </Row>
        );
      }}
      {() => {
        const list = pairs();
        if (!list.length) return <PanelText size="sm" tone="muted" text={t("primers.none")} />;
        return (
          <Column gap={6}>
            {list.map((pair, i) => (
              <View
                role="button"
                class="rounded-md border border-border p-2 gap-1"
                classList={{ "bg-muted": chosen() === i }}
                onPress={() => chosen.set(i)}
                testID={`pair-${i}`}
              >
                <Row gap={8}>
                  <Text size="sm" weight="semibold" text={`${pair.product.toLocaleString("en-US")} bp`} />
                  <Text size="sm" tone="muted" text={t("primers.gap", { n: pair.tmGap.toFixed(1) })} />
                  <Button
                    variant="ghost"
                    label={t("primers.save")}
                    testID={`save-${i}`}
                    onPress={() => {
                      const c = current();
                      if (c) void bg.savePrimers({ path: c, target: target().name, pair });
                    }}
                  />
                </Row>
                <Text size="sm" mono text={`F  ${pair.forward.sequence}`} />
                <Text size="sm" tone="muted" text={`   ${primerLine(pair.forward)}`} />
                <Text size="sm" mono text={`R  ${pair.reverse.sequence}`} />
                <Text size="sm" tone="muted" text={`   ${primerLine(pair.reverse)}`} />
              </View>
            ))}
          </Column>
        );
      }}
    </Column>
  );
}

function Middle(props: { plasmid: Plasmid }) {
  const p = props.plasmid;
  return (
    <Column gap={8}>
      <Row gap={8}>
        <Text weight="semibold" text={p.name} />
        <Text size="sm" tone="muted" text={plasmidSummary(p)} />
      </Row>
      <Row gap={6}>
        <Tab label={t("workbench.map")} on={() => tab() === "map"} onPress={() => tab.set("map")} testID="tab-map" />
        <Tab
          label={t("workbench.sequence")}
          on={() => tab() === "sequence" && !!p.sequence}
          disabled={!p.sequence}
          onPress={() => tab.set("sequence")}
          testID="tab-sequence"
        />
        <Tab
          label={t("workbench.digest")}
          on={() => tab() === "digest" && !!p.sequence}
          disabled={!p.sequence}
          onPress={() => tab.set("digest")}
          testID="tab-digest"
        />
        <Tab
          label={t("workbench.primers")}
          on={() => tab() === "primers" && !!p.sequence}
          disabled={!p.sequence}
          onPress={() => tab.set("primers")}
          testID="tab-primers"
        />
        <Button
          variant="ghost"
          label={t("workbench.annotate")}
          onPress={() => { const c = current(); if (c) void bg.annotate(c); }}
          testID="annotate"
        />
        <Button variant="ghost" label={t("workbench.openNote")} onPress={() => { const c = current(); if (c) void bg.open(c); }} testID="open-note" />
      </Row>
      {() => {
        if (tab() === "digest" && p.sequence) return <Digest plasmid={p} />;
        if (tab() === "primers" && p.sequence) return <Primers plasmid={p} />;
        if (tab() === "map" || !p.sequence) return <MapCanvas plasmid={p} selected={selected} sites={() => pickedSites(p)} />;
        return (
          <SequenceBody
            m={buildModel(p, { ...SEQUENCE_OPTIONS, plasmid: p.name, restriction: picked().length ? [...picked()] : null })}
            feature={selected}
          />
        );
      }}
    </Column>
  );
}

function Workbench() {
  return (
    <View class="flex-1 flex-row bg-background">
      <View class="shrink-0 gap-2 p-3 border-r border-border" style={{ width: 190 }}>
        <Sidebar />
      </View>
      <View class="flex-1 p-4" style={{ minWidth: 0 }}>
        {() => {
          const r = loaded();
          const p = plasmid();
          if (!notes()) return <PanelText tone="muted" text={t("workbench.loading")} />;
          if (!notes()!.length) return <Empty title={t("workbench.noPlasmids")} text={t("workbench.noPlasmidsHelp")} />;
          if (!r) return <PanelText tone="muted" text={t("workbench.loading")} />;
          if (!p) return <Empty title={t("workbench.unreadable")} text={r.error ?? t("workbench.noPlasmidBlock")} />;
          return <Middle plasmid={p} />;
        }}
      </View>
      <View class="shrink-0 gap-4 p-3 border-l border-border" style={{ width: 240 }}>
        {() => {
          const p = plasmid();
          return p ? [<Properties plasmid={p} />, <Features plasmid={p} />] : null;
        }}
      </View>
    </View>
  );
}

mount(Workbench);
