/** @jsxImportSource nsh */
// The library: everything MolBio knows the vault holds — plasmids, primers,
// traces, boxes and the notebook — with the projects it is filed under on
// the left and a search over the lot at the top.
import { computed, mount, signal, View, Text as NshText } from "nsh";
import { connect, resource, t } from "atomd";
import { Button, Column, Empty, Input, Row, Text as PanelText } from "atomd/panel";
import { matches, projects, type Entry } from "../src/inventory";

const bg = connect<typeof import("../App").api>();

const data = resource(() => bg.inventory(), { reloadOn: [bg.changed] });

type TabId = "home" | "plasmids" | "primers" | "traces" | "boxes" | "notebook";
const tab = signal<TabId>("home");
const query = signal("");
/** The folder the list is narrowed to, "" for the whole vault. */
const project = signal("");

const entries = computed<Entry[]>(() => data()?.entries ?? []);
const kept = computed(() =>
  entries().filter((e) => (!project() || e.folder === project()) && matches(e, query())),
);
const of = (kind: Entry["kind"]) => kept().filter((e) => e.kind === kind);

function Tab(props: { label: string; on: () => boolean; onPress: () => void; testID?: string }) {
  return (
    <View
      role="button"
      class="rounded-md px-3 py-1.5 border border-border"
      classList={{ "bg-primary border-primary": props.on() }}
      onPress={props.onPress}
      testID={props.testID}
    >
      <NshText
        class={props.on() ? "font-semibold text-primary-foreground" : "text-foreground"}
        style={{ fontFamily: "system-ui", fontSize: 13, lineHeight: 19 }} // atomd-allow-font
      >
        {props.label}
      </NshText>
    </View>
  );
}

/** A row that opens a note when pressed. */
function NoteRow(props: { label: string; detail?: string; path: string; mono?: boolean; testID?: string }) {
  return (
    <View
      role="button"
      class="flex-row items-baseline gap-3 rounded-md px-2 py-1.5 hover:bg-muted"
      onPress={() => void bg.open(props.path)}
      testID={props.testID}
    >
      <NshText
        class="text-foreground"
        style={{ fontFamily: props.mono ? "Menlo" : "system-ui", fontSize: 13, lineHeight: 19 }} // atomd-allow-font
      >
        {props.label}
      </NshText>
      {props.detail
        ? <NshText class="text-muted-foreground" style={{ fontFamily: "system-ui", fontSize: 12, lineHeight: 18 }}> // atomd-allow-font
            {props.detail}
          </NshText>
        : null}
    </View>
  );
}

function Count(props: { label: string; count: number; onPress: () => void; testID?: string }) {
  return (
    <View
      role="button"
      class="rounded-lg border border-border px-3 py-2 gap-0.5 hover:bg-muted"
      style={{ minWidth: 104 }}
      onPress={props.onPress}
      testID={props.testID}
    >
      <NshText class="text-foreground font-semibold" style={{ fontFamily: "system-ui", fontSize: 20, lineHeight: 26 }}> // atomd-allow-font
        {String(props.count)}
      </NshText>
      <NshText class="text-muted-foreground" style={{ fontFamily: "system-ui", fontSize: 12, lineHeight: 16 }}> // atomd-allow-font
        {props.label}
      </NshText>
    </View>
  );
}

function Sidebar() {
  return (
    <Column gap={2}>
      <PanelText size="sm" tone="muted" text={t("library.projects")} />
      <View
        role="button"
        class="rounded-md px-2 py-1.5 hover:bg-muted"
        classList={{ "bg-muted": !project() }}
        onPress={() => project.set("")}
        testID="project-all"
      >
        <NshText class="text-foreground" style={{ fontFamily: "system-ui", fontSize: 13, lineHeight: 19 }}> // atomd-allow-font
          {`${t("library.everything")}  ${entries().length}`}
        </NshText>
      </View>
      {() =>
        projects(entries()).map((p) => (
          <View
            role="button"
            class="rounded-md px-2 py-1.5 hover:bg-muted"
            classList={{ "bg-muted": project() === p.folder }}
            onPress={() => project.set(p.folder)}
            testID={`project-${p.folder}`}
          >
            <NshText class="text-foreground" style={{ fontFamily: "system-ui", fontSize: 13, lineHeight: 19 }}> // atomd-allow-font
              {`${p.folder || t("library.root")}  ${p.count}`}
            </NshText>
          </View>
        ))
      }
    </Column>
  );
}

function Home() {
  return (
    <Column gap={12}>
      <Row gap={8}>
        <Count label={t("library.plasmids")} count={of("plasmid").length} onPress={() => tab.set("plasmids")} testID="count-plasmids" />
        <Count
          label={t("library.primers")}
          count={(data()?.primers ?? []).reduce((n, p) => n + p.rows.length, 0)}
          onPress={() => tab.set("primers")}
          testID="count-primers"
        />
        <Count label={t("library.traces")} count={of("trace").length} onPress={() => tab.set("traces")} testID="count-traces" />
        <Count
          label={t("library.boxes")}
          count={(data()?.boxes ?? []).reduce((n, b) => n + b.plates.length, 0)}
          onPress={() => tab.set("boxes")}
          testID="count-boxes"
        />
        <Count label={t("library.entries")} count={of("notebook").length} onPress={() => tab.set("notebook")} testID="count-notebook" />
      </Row>
      <Column gap={4}>
        <PanelText size="sm" tone="muted" text={t("library.quick")} />
        <Row gap={6}>
          <Button variant="ghost" label={t("cmd.importFile")} onPress={() => void bg.importFile()} testID="do-import-file" />
          <Button variant="ghost" label={t("cmd.importText")} onPress={() => void bg.importText()} testID="do-import-text" />
          <Button variant="ghost" label={t("cmd.importTrace")} onPress={() => void bg.importTrace()} testID="do-import-trace" />
          <Button variant="ghost" label={t("cmd.newBox")} onPress={() => void bg.newBox()} testID="do-new-box" />
          <Button variant="ghost" label={t("cmd.notebook")} onPress={() => void bg.notebook()} testID="do-notebook" />
        </Row>
      </Column>
      <Column gap={4}>
        <PanelText size="sm" tone="muted" text={t("library.recent")} />
        {() => {
          const list = of("notebook").slice(-5).reverse();
          if (!list.length) return <PanelText size="sm" tone="muted" text={t("library.noEntries")} />;
          return list.map((e) => <NoteRow label={e.name} detail={e.folder} path={e.path} />);
        }}
      </Column>
    </Column>
  );
}

function Plasmids() {
  return (
    <Column gap={2}>
      {() => {
        const list = of("plasmid");
        if (!list.length) return <PanelText size="sm" tone="muted" text={t("library.nothing")} />;
        return list.map((e) => (
          <NoteRow
            label={e.name}
            detail={[e.size ? `${e.size.toLocaleString("en-US")} bp` : "", e.folder].filter(Boolean).join(" \u00b7 ")}
            path={e.path}
            testID={`row-${e.path}`}
          />
        ));
      }}
    </Column>
  );
}

function Traces() {
  return (
    <Column gap={2}>
      {() => {
        const list = of("trace");
        if (!list.length) return <PanelText size="sm" tone="muted" text={t("library.nothing")} />;
        return list.map((e) => (
          <NoteRow
            label={e.name}
            detail={[e.size ? t("trace.calls", { count: e.size }) : "", e.folder].filter(Boolean).join(" \u00b7 ")}
            path={e.path}
          />
        ));
      }}
    </Column>
  );
}

function Primers() {
  return (
    <Column gap={10}>
      {() => {
        const notes = (data()?.primers ?? []).filter((n) => {
          const entry = entries().find((e) => e.path === n.path);
          return entry ? (!project() || entry.folder === project()) : true;
        });
        const words = query().toLowerCase().split(/\s+/).filter(Boolean);
        const shown = notes
          .map((n) => ({
            ...n,
            rows: n.rows.filter((r) =>
              !words.length || words.every((w) => `${n.name} ${r.name} ${r.sequence}`.toLowerCase().includes(w)),
            ),
          }))
          .filter((n) => n.rows.length);
        if (!shown.length) return <PanelText size="sm" tone="muted" text={t("library.noPrimers")} />;
        return shown.map((n) => (
          <Column gap={2}>
            <PanelText size="sm" tone="muted" text={n.name} />
            {n.rows.map((r) => (
              <NoteRow
                label={r.sequence}
                detail={[r.name, ...r.rest].filter(Boolean).join(" \u00b7 ")}
                path={n.path}
                mono
              />
            ))}
          </Column>
        ));
      }}
    </Column>
  );
}

function Boxes() {
  return (
    <Column gap={2}>
      {() => {
        const list = (data()?.boxes ?? []).filter((b) => {
          const entry = entries().find((e) => e.path === b.path);
          if (entry && project() && entry.folder !== project()) return false;
          return !query() || matches({ name: `${b.name} ${b.plates.map((p) => p.name).join(" ")}`, folder: entry?.folder ?? "", tags: [] }, query());
        });
        if (!list.length) return <PanelText size="sm" tone="muted" text={t("library.noBoxes")} />;
        return list.flatMap((b) =>
          b.plates.map((p) => (
            <NoteRow
              label={p.name || b.name}
              detail={`${p.rows} \u00d7 ${p.columns} \u00b7 ${t("plate.filled", { count: p.wells.length })}`}
              path={b.path}
            />
          )),
        );
      }}
    </Column>
  );
}

function Notebook() {
  const line = signal("");
  return (
    <Column gap={10}>
      <Row gap={6}>
        <Input
          placeholder={t("library.addLine")}
          value={line()}
          onChange={(text) => line.set(text)}
          onSubmit={(text) => { if (text.trim()) { void bg.note({ what: text.trim() }); line.set(""); } }}
        />
        <Button
          label={t("library.write")}
          onPress={() => { const what = line().trim(); if (what) { void bg.note({ what }); line.set(""); } }}
          testID="write-line"
        />
        <Button variant="ghost" label={t("library.today")} onPress={() => void bg.notebook()} testID="open-today" />
      </Row>
      <Column gap={2}>
        {() => {
          const list = [...of("notebook")].sort((a, b) => b.name.localeCompare(a.name));
          if (!list.length) return <PanelText size="sm" tone="muted" text={t("library.noEntries")} />;
          return list.map((e) => <NoteRow label={e.name} detail={e.folder} path={e.path} />);
        }}
      </Column>
    </Column>
  );
}

function Library() {
  return (
    <View class="flex-1 flex-row bg-background">
      <View class="shrink-0 gap-2 p-3 border-r border-border" style={{ width: 190 }}>
        <Sidebar />
      </View>
      <View class="flex-1 p-4 gap-3" style={{ minWidth: 0 }}>
        <Row gap={6}>
          <Tab label={t("library.home")} on={() => tab() === "home"} onPress={() => tab.set("home")} testID="tab-home" />
          <Tab label={t("library.plasmids")} on={() => tab() === "plasmids"} onPress={() => tab.set("plasmids")} testID="tab-plasmids" />
          <Tab label={t("library.primers")} on={() => tab() === "primers"} onPress={() => tab.set("primers")} testID="tab-primers" />
          <Tab label={t("library.traces")} on={() => tab() === "traces"} onPress={() => tab.set("traces")} testID="tab-traces" />
          <Tab label={t("library.boxes")} on={() => tab() === "boxes"} onPress={() => tab.set("boxes")} testID="tab-boxes" />
          <Tab label={t("library.notebook")} on={() => tab() === "notebook"} onPress={() => tab.set("notebook")} testID="tab-notebook" />
        </Row>
        <Input placeholder={t("library.search")} value={query()} onChange={(text) => query.set(text)} />
        {() => {
          if (!data()) return <PanelText tone="muted" text={t("workbench.loading")} />;
          if (!entries().length) return <Empty title={t("library.empty")} text={t("library.emptyHelp")} />;
          switch (tab()) {
            case "plasmids": return <Plasmids />;
            case "primers": return <Primers />;
            case "traces": return <Traces />;
            case "boxes": return <Boxes />;
            case "notebook": return <Notebook />;
            default: return <Home />;
          }
        }}
      </View>
    </View>
  );
}

mount(Library);
