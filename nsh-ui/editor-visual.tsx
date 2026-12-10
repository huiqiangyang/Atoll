// Plugin/language-server visuals that the nsh Editor cannot draw by itself:
// code lenses and plugin line markers.
//
// nsh gives an app `EditorDecoration.gutter` marks, but they are not
// interactive and there is no gutter-button or hover-action API. Line markers
// are therefore rendered as the closest usable clickable inline marker: one
// block under the marker's target line (see `editorVisualBlocks`). The same
// bridge carries code lenses, which nsh also has no native row for.
//
// Gutter actions from `plugin_language_visuals` are intentionally not wired:
// nsh has nowhere to put a clickable gutter button, and the only official
// gutter action (the test runner) belongs to the run/debug feature set. A
// fallback made of clickable blocks would execute run commands, not visuals.
// When nsh exposes clickable gutter/hover actions, call
// `plugin_language_visuals` here and render `gutter_actions` / `hover_actions`
// at their lines instead of approximating them with blocks.
import { Text, View, signal } from "nsh";
import type { EditorBlock } from "nsh/base";
import { Button } from "./ui-button";
import { Icon } from "./ui";
import { M, T, focusRing } from "./theme";
import { errorText, rpc } from "./rpc";
import { openPath, revealLine, showNotice, tabs } from "./workbench";
import { gotoImplementationAt } from "./lsp-nav";

type LspPos = { line: number; col: number };
type LspRange = { start: LspPos; end: LspPos };

type LspCommand = {
  title?: string | null;
  command?: string | null;
  arguments?: unknown[] | null;
};

type LspCodeLens = {
  range?: LspRange | null;
  command?: LspCommand | null;
};

type LspLocation = {
  path?: string | null;
  uri?: string | null;
  range?: LspRange | null;
};

type LineMarker = {
  pluginId?: string | null;
  line?: number | null;
  icon?: string | null;
  tooltip?: string | null;
  target?: LspLocation | null;
};

type VisualItem =
  | {
      id: string;
      kind: "codeLens";
      doc: number;
      line: number;
      title: string;
      command: string;
      args: unknown[];
    }
  | {
      id: string;
      kind: "lineMarker";
      doc: number;
      line: number;
      title: string;
      icon: string;
      target: LspLocation | null;
    }
  | {
      id: string;
      kind: "impl";
      doc: number;
      line: number;
      pos: LspPos;
      name: string;
      count: number;
    };

type DocVisuals = {
  doc: number;
  version: number;
  items: VisualItem[];
};

const ROW_HEIGHT = 22;
const ROW_GAP = 2;
const BLOCK_PREFIX = "editor-visual:";
const PLUGIN_COMMAND_PREFIX = "atoll.plugin-language:";

const visualsByDoc = signal<Record<number, DocVisuals>>({});

type RequestedVisuals = { path: string; version: number; seq: number };
const requested = new Map<number, RequestedVisuals>();
let requestSeq = 0;

function lineOf(range: LspRange | null | undefined): number | null {
  const line = range?.start?.line;
  return typeof line === "number" && Number.isFinite(line) && line >= 0 ? Math.trunc(line) : null;
}

function mapCodeLens(doc: number, raw: LspCodeLens, index: number): VisualItem | null {
  const line = lineOf(raw.range);
  const command = raw.command;
  const id = typeof command?.command === "string" ? command.command : "";
  if (line === null || !command || !id) return null;
  const title = typeof command.title === "string" && command.title.trim() ? command.title : id;
  const args = Array.isArray(command.arguments) ? command.arguments : [];
  return {
    id: `lens:${doc}:${line}:${index}`,
    kind: "codeLens",
    doc,
    line,
    title,
    command: id,
    args,
  };
}

type OutlineItem = {
  name: string;
  kind: string;
  selection_range: LspRange;
  children: OutlineItem[];
};

/** The IDEA-style gutter markers: the methods and functions that have implementations. */
async function implMarkers(doc: number): Promise<VisualItem[]> {
  const outline = await rpc.invoke<OutlineItem[] | null>("doc_outline", { doc }).catch(() => null);
  if (!Array.isArray(outline) || outline.length === 0) return [];
  const targets: { pos: LspPos; name: string; line: number }[] = [];
  const walk = (items: OutlineItem[]): void => {
    for (const item of items) {
      if (item.kind === "function" || item.kind === "method" || item.kind === "constructor") {
        const start = item.selection_range?.start;
        if (start && typeof start.line === "number") {
          targets.push({ pos: { line: start.line, col: start.col ?? 0 }, name: item.name, line: start.line });
        }
      }
      if (Array.isArray(item.children)) walk(item.children);
    }
  };
  walk(outline);
  if (targets.length === 0) return [];
  const capped = targets.slice(0, 400);
  const results = await rpc
    .invoke<(LspLocation[])[]>("lsp_gotos", {
      doc,
      kind: "implementation",
      positions: capped.map((target) => target.pos),
    })
    .catch(() => [] as (LspLocation[])[]);
  const out: VisualItem[] = [];
  capped.forEach((target, index) => {
    const found = Array.isArray(results?.[index]) ? results[index]! : [];
    if (found.length > 0) {
      out.push({
        id: `impl:${doc}:${target.line}:${target.name}`,
        kind: "impl",
        doc,
        line: target.line,
        pos: target.pos,
        name: target.name,
        count: found.length,
      });
    }
  });
  return out;
}

function markerIcon(icon: string | null | undefined): string {
  if (icon === "implemented") return "chevron-left";
  if (icon === "implementing") return "chevron-right";
  return "chevron-right";
}

function mapLineMarker(doc: number, raw: LineMarker, index: number): VisualItem | null {
  const line = typeof raw.line === "number" && Number.isFinite(raw.line) && raw.line >= 0
    ? Math.trunc(raw.line)
    : null;
  if (line === null) return null;
  const title = typeof raw.tooltip === "string" && raw.tooltip.trim() ? raw.tooltip : "Open";
  return {
    id: `marker:${doc}:${line}:${index}`,
    kind: "lineMarker",
    doc,
    line,
    title,
    icon: markerIcon(raw.icon),
    target: raw.target ?? null,
  };
}

/** Fetches code lenses and line markers for a document, once per version. */
export function syncEditorVisuals(tab: { doc: number; path: string; version: number }): void {
  if (tab.doc < 0) return;
  const current = requested.get(tab.doc);
  if (current && current.path === tab.path && current.version === tab.version) return;

  const seq = ++requestSeq;
  requested.set(tab.doc, { path: tab.path, version: tab.version, seq });
  const doc = tab.doc;
  void Promise.all([
    rpc.invoke<LspCodeLens[]>("lsp_code_lens", { doc }).catch(() => []),
    rpc.invoke<LineMarker[]>("plugin_line_markers", { doc }).catch(() => []),
    implMarkers(doc),
  ]).then(([lenses, markers, impls]) => {
    const latest = requested.get(doc);
    if (!latest || latest.seq !== seq) return;
    if (!tabs().some((item) => item.doc === doc)) return;

    const items: VisualItem[] = [];
    for (let index = 0; index < lenses.length; index++) {
      const item = mapCodeLens(doc, lenses[index], index);
      if (item) items.push(item);
    }
    for (let index = 0; index < markers.length; index++) {
      const item = mapLineMarker(doc, markers[index], index);
      if (item) items.push(item);
    }
    for (const item of impls) items.push(item);
    items.sort((a, b) => (a.line === b.line ? (a.kind === b.kind ? 0 : a.kind === "codeLens" ? -1 : 1) : a.line - b.line));
    visualsByDoc.set({ ...visualsByDoc(), [doc]: { doc, version: latest.version, items } });
  });
}

function itemsAt(doc: number, line: number): VisualItem[] {
  const state = visualsByDoc()[doc];
  if (!state) return [];
  return state.items.filter((item) => item.line === line);
}

/** Blocks for the editor: one row per code lens/line marker, grouped by line. */
export function editorVisualBlocks(doc: number): EditorBlock[] {
  const state = visualsByDoc()[doc];
  if (!state || state.items.length === 0) return [];
  const lines: number[] = [];
  const counts = new Map<number, number>();
  for (const item of state.items) {
    if (!counts.has(item.line)) {
      counts.set(item.line, 0);
      lines.push(item.line);
    }
    counts.set(item.line, (counts.get(item.line) ?? 0) + 1);
  }
  lines.sort((a, b) => a - b);
  return lines.map((line) => {
    const count = counts.get(line) ?? 0;
    return {
      id: `${BLOCK_PREFIX}${doc}:${line}`,
      line,
      placement: "below",
      height: count * ROW_HEIGHT + Math.max(0, count - 1) * ROW_GAP,
    };
  });
}

function parseBlockId(id: string): { doc: number; line: number } | null {
  if (!id.startsWith(BLOCK_PREFIX)) return null;
  const rest = id.slice(BLOCK_PREFIX.length);
  const separator = rest.indexOf(":");
  if (separator < 0) return null;
  const doc = Number(rest.slice(0, separator));
  const line = Number(rest.slice(separator + 1));
  if (!Number.isFinite(doc) || !Number.isFinite(line)) return null;
  return { doc, line };
}

function pluginCommand(command: string): { pluginId: string; commandId: string } | null {
  if (!command.startsWith(PLUGIN_COMMAND_PREFIX)) return null;
  const rest = command.slice(PLUGIN_COMMAND_PREFIX.length);
  const separator = rest.indexOf(":");
  if (separator <= 0 || separator === rest.length - 1) return null;
  return { pluginId: rest.slice(0, separator), commandId: rest.slice(separator + 1) };
}

/** The host wraps a plugin code lens argument as a JSON string inside the command's arguments. */
function pluginArgument(args: unknown[]): string | null {
  const first = args[0];
  if (first === null || first === undefined) return null;
  if (typeof first !== "string") {
    if (typeof first === "object") return JSON.stringify(first);
    return String(first);
  }
  try {
    const decoded = JSON.parse(first);
    if (decoded === null) return null;
    if (typeof decoded === "string") return decoded;
  } catch {
    // An ordinary string argument: pass it as it came.
  }
  return first;
}

async function openTarget(target: LspLocation | null): Promise<void> {
  const path = target?.path || target?.uri;
  if (!path) return;
  await openPath(path);
  const line = lineOf(target?.range);
  if (line !== null) revealLine(line);
}

async function runPluginLens(
  item: Extract<VisualItem, { kind: "codeLens" }>,
  plugin: { pluginId: string; commandId: string },
): Promise<void> {
  const tab = tabs().find((entry) => entry.doc === item.doc);
  const editor = tab
    ? { path: tab.path, language: tab.language, selections: [] }
    : null;
  try {
    await rpc.invoke("plugin_run_command", {
      pluginId: plugin.pluginId,
      commandId: plugin.commandId,
      arg: pluginArgument(item.args),
      editor,
    });
  } catch (error) {
    showNotice(`Plugin command failed: ${errorText(error)}`);
  }
}

async function runLens(item: Extract<VisualItem, { kind: "codeLens" }>): Promise<void> {
  const plugin = pluginCommand(item.command);
  if (plugin) {
    await runPluginLens(item, plugin);
    return;
  }
  try {
    await rpc.invoke("lsp_execute_command", {
      doc: item.doc,
      command: {
        title: item.title,
        command: item.command,
        arguments: item.args,
      },
    });
  } catch (error) {
    showNotice(`Command failed: ${errorText(error)}`);
  }
}

async function activate(item: VisualItem): Promise<void> {
  if (item.kind === "lineMarker") {
    await openTarget(item.target);
    return;
  }
  if (item.kind === "impl") {
    await gotoImplementationAt(item.doc, item.pos, item.name);
    return;
  }
  await runLens(item);
}

function VisualRow(props: { item: VisualItem }) {
  const item = () => props.item;
  const disabled = () => {
    const current = item();
    return current.kind === "lineMarker" && !current.target;
  };
  const label = () => {
    const current = item();
    if (current.kind === "impl") {
      return `${current.count} implementation${current.count === 1 ? "" : "s"} of ${current.name} — go to implementation(s)`;
    }
    return current.title;
  };
  return (
    <Button
      disabled={disabled()}
      onPress={() => void activate(item())}
      accessibilityLabel={label()}
      style={{
        height: ROW_HEIGHT,
        maxWidth: "100%",
        alignSelf: "flex-start",
        flexDirection: "row",
        alignItems: "center",
        gap: 5,
        paddingHorizontal: 6,
        borderRadius: M.controlRadius,
        backgroundColor: item().kind === "lineMarker" ? T.chipBg : "transparent",
      }}
      disabledStyle={{ opacity: 0.5 }}
      hoverStyle={{ backgroundColor: T.hover }}
      focusVisibleStyle={focusRing}
    >
      <Icon
        name={
          item().kind === "lineMarker"
            ? (item() as Extract<VisualItem, { kind: "lineMarker" }>).icon
            : item().kind === "impl"
              ? "impl"
              : "code"
        }
        size={13}
      />
      <If when={item().kind !== "impl"}>
        <Text
          style={{
            minWidth: 0,
            color: item().kind === "lineMarker" ? T.link : T.muted,
            fontSize: M.small,
            fontFamily: T.ui,
            numberOfLines: 1,
          }}
        >
          {(item() as Extract<VisualItem, { kind: "codeLens" | "lineMarker" }>).title}
        </Text>
      </If>
    </Button>
  );
}

function VisualBlock(props: { block: EditorBlock }) {
  const rows = () => {
    const parsed = parseBlockId(props.block.id);
    return parsed ? itemsAt(parsed.doc, parsed.line) : [];
  };
  return (
    <View style={{ height: "100%", flexDirection: "column", gap: ROW_GAP, paddingHorizontal: 4 }}>
      <Each of={rows()} key={(item: VisualItem) => item.id}>
        {(item) => <VisualRow item={item()} />}
      </Each>
    </View>
  );
}

/** `Editor.renderBlock`: resolves a visual block by its id. */
export function renderEditorVisualBlock(block: EditorBlock) {
  return <VisualBlock block={block} />;
}
