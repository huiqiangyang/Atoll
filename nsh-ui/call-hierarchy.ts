// The Hierarchy tool window's state: call hierarchies (callers and callees)
// and type hierarchies (supertypes and subtypes), from the language server's
// hierarchy requests. IDEA shows expandable trees; here each level is one
// request, so drilling into an entry re-roots the hierarchy at it and the
// toolbar keeps a way back.
import { signal } from "nsh";
import { errorText, rpc, RpcError } from "./rpc";
import { activeTab, editorRuntime, openPath, relativePath, revealLine, requestSync, showNotice, tabs } from "./workbench";
import { hideSlot, showTool, toolSlots } from "./tools";
import { startProgress, type ProgressHandle } from "./progress";
import { activeCaret, type LspPos } from "./lsp-nav";

export type HierarchyDirection = "incoming" | "outgoing";
export type HierarchyKind = "calls" | "types";

export type HierarchyItem = {
  name: string;
  kind: number | string;
  detail?: string | null;
  path?: string | null;
  uri?: string | null;
  range: { start: { line: number; col: number }; end: { line: number; col: number } };
  selectionRange: { start: { line: number; col: number }; end: { line: number; col: number } };
  fromRanges?: { start: { line: number; col: number }; end: { line: number; col: number } }[] | null;
};

type HierarchyLevel = {
  /** The position the level was requested at. */
  pos: LspPos;
  /** The file the position belongs to, to find its document again. */
  path: string;
  /** The symbol the level belongs to, shown as its root. */
  root: HierarchyItem | null;
  query: string;
};

export type HierarchyState = {
  kind: HierarchyKind;
  loading: boolean;
  error: string;
  incomplete: string | null;
  direction: HierarchyDirection;
  /** The levels walked so far; the last one is the current one. */
  history: HierarchyLevel[];
  items: HierarchyItem[];
};

const REQUEST_BASE = 3_300_000_000;
let sequence = 0;
let activeRequest = 0;
let hierarchyProgress: ProgressHandle | null = null;

export const hierarchyState = signal<HierarchyState | null>(null);

function currentLevel(): HierarchyLevel | null {
  const history = hierarchyState()?.history ?? [];
  return history[history.length - 1] ?? null;
}

function cancelActive(): void {
  sequence++;
  hierarchyProgress?.finish("Hierarchy search cancelled");
  hierarchyProgress = null;
  if (activeRequest) {
    void rpc.invoke("cancel_request", { id: activeRequest }).catch(() => undefined);
    activeRequest = 0;
  }
}

export function closeHierarchy(): void {
  cancelActive();
  hierarchyState.set(null);
}

export function hierarchyKind(): HierarchyKind {
  return hierarchyState()?.kind ?? "calls";
}

export function hierarchyDirection(): HierarchyDirection {
  return hierarchyState()?.direction ?? "incoming";
}

export function hierarchyRoot(): HierarchyItem | null {
  return currentLevel()?.root ?? null;
}

export function hierarchyCanGoBack(): boolean {
  return (hierarchyState()?.history.length ?? 0) > 1;
}

/** The window's title and its direction labels, as IDEA words them. */
export function hierarchyLabels(): { title: string; incoming: string; outgoing: string; empty: string } {
  if (hierarchyKind() === "types") {
    return { title: "Type Hierarchy", incoming: "Supers", outgoing: "Subs", empty: "supertypes or subtypes" };
  }
  return { title: "Call Hierarchy", incoming: "Callers", outgoing: "Callees", empty: "callers or callees" };
}

/** One hierarchy level from the language server, for the kind in `level`. */
async function fetchLevel(
  request: number,
  doc: number,
  level: HierarchyLevel,
  kind: HierarchyKind,
  direction: HierarchyDirection,
): Promise<{ root: HierarchyItem | null; items: HierarchyItem[]; incomplete: string | null }> {
  if (kind === "types") {
    const root = await rpc.invoke<HierarchyItem | null>("lsp_prepare_type_hierarchy", { doc, pos: level.pos });
    const items = await rpc.invoke<HierarchyItem[]>("lsp_type_hierarchy", {
      doc,
      pos: level.pos,
      direction,
    });
    return { root: root ?? level.root, items: Array.isArray(items) ? items : [], incomplete: null };
  }
  const result = await rpc.invoke<{
    root?: HierarchyItem | null;
    items: HierarchyItem[];
    incomplete?: string | null;
  }>("lsp_call_hierarchy", { request, doc, pos: level.pos, direction });
  return {
    root: result?.root ?? level.root,
    items: Array.isArray(result?.items) ? result.items : [],
    incomplete: result?.incomplete ?? null,
  };
}

/** Requests one level and shows it; `history` is the full stack to keep. */
async function requestLevel(
  level: HierarchyLevel,
  kind: HierarchyKind,
  direction: HierarchyDirection,
  history: HierarchyLevel[],
): Promise<void> {
  // The level's document: the file it was requested in, not whatever tab is
  // focused now (going back can land on another file).
  const doc = tabs().find((tab) => tab.kind === "doc" && tab.path === level.path);
  if (!doc || doc.kind !== "doc") {
    showNotice("The file of that hierarchy level is no longer open");
    return;
  }
  await requestSync(doc.doc);
  cancelActive();
  const request = REQUEST_BASE + ++sequence;
  const mine = sequence;
  activeRequest = request;
  const progress = startProgress("Building the hierarchy…", {
    detail: level.query,
    cancel: cancelActive,
  });
  hierarchyProgress = progress;
  hierarchyState.set({ kind, loading: true, error: "", incomplete: null, direction, history, items: [] });
  showTool("callHierarchy");
  try {
    const fetched = await fetchLevel(request, doc.doc, level, kind, direction);
    if (mine !== sequence) return;
    const resolved = history.map((entry, index) =>
      index === history.length - 1 ? { ...entry, root: fetched.root } : entry,
    );
    hierarchyState.set({
      kind,
      loading: false,
      error: "",
      incomplete: fetched.incomplete,
      direction,
      history: resolved,
      items: fetched.items,
    });
    const relation = kind === "types" ? (direction === "incoming" ? "supertypes" : "subtypes")
      : direction === "incoming" ? "callers" : "callees";
    progress.finish(`${fetched.items.length} ${relation} of ${level.query}`);
  } catch (error) {
    if (mine !== sequence) return;
    if (error instanceof RpcError && error.kind === "cancelled") return;
    const message = errorText(error);
    hierarchyState.set({ kind, loading: false, error: message, incomplete: null, direction, history, items: [] });
    progress.fail(`Hierarchy failed: ${message}`);
  } finally {
    if (mine === sequence) {
      activeRequest = 0;
      hierarchyProgress = null;
    }
  }
}

function wordAt(text: string, line: number, column: number): string {
  const source = text.split("\n")[line] ?? "";
  let start = Math.min(source.length, Math.max(0, column));
  let end = start;
  const isWord = (ch: string) => /[A-Za-z0-9_$]/.test(ch);
  while (start > 0 && isWord(source[start - 1]!)) start--;
  while (end < source.length && isWord(source[end]!)) end++;
  return source.slice(start, end);
}

/** Builds the hierarchy of the symbol under the caret. */
async function build(kind: HierarchyKind, direction: HierarchyDirection, hint: string): Promise<void> {
  const tab = activeTab();
  if (!tab || tab.kind !== "doc" || !editorRuntime.ref) {
    showNotice(`Open a file and place the caret on a ${hint} first`);
    return;
  }
  await requestSync(tab.doc);
  const caret = await activeCaret();
  const synced = activeTab();
  if (!caret || !synced || synced.doc !== tab.doc || synced.kind !== "doc") return;
  const query = wordAt(synced.text, caret.pos.line, caret.pos.col) || synced.name;
  const level: HierarchyLevel = { pos: caret.pos, path: synced.path, root: null, query };
  await requestLevel(level, kind, direction, [level]);
}

/** Call hierarchy of the symbol under the caret. */
export function findCallHierarchy(direction: HierarchyDirection = "incoming"): Promise<void> {
  return build("calls", direction, "method");
}

/** Type hierarchy of the type under the caret. */
export function findTypeHierarchy(direction: HierarchyDirection = "incoming"): Promise<void> {
  return build("types", direction, "type");
}

/** Switches between the two directions at the current level. */
export function setHierarchyDirection(direction: HierarchyDirection): Promise<void> {
  const level = currentLevel();
  const state = hierarchyState();
  if (!level || !state || state.direction === direction) return Promise.resolve();
  return requestLevel(level, state.kind, direction, state.history);
}

/** Re-roots the hierarchy at `item`: its own related entries. */
export async function drillIntoHierarchyItem(item: HierarchyItem): Promise<void> {
  const path = item.path || item.uri;
  const start = item.selectionRange?.start ?? item.range?.start;
  if (!path || !start) return;
  try {
    await openPath(path);
  } catch (error) {
    showNotice(`Cannot open ${relativePath(path)}: ${errorText(error)}`);
    return;
  }
  const state = hierarchyState();
  if (!state) return;
  const level: HierarchyLevel = {
    pos: { line: start.line, col: start.col },
    path,
    root: item,
    query: item.name || state.history[state.history.length - 1]?.query || "",
  };
  await requestLevel(level, state.kind, state.direction, [...state.history, level]);
}

/** Goes back one level of the hierarchy. */
export function hierarchyBack(): Promise<void> {
  const state = hierarchyState();
  if (!state || state.history.length < 2) return Promise.resolve();
  const history = state.history.slice(0, -1);
  const level = history[history.length - 1]!;
  return requestLevel(level, state.kind, state.direction, history);
}

export async function openHierarchyItem(item: HierarchyItem): Promise<void> {
  const path = item.path || item.uri;
  const start = item.selectionRange?.start ?? item.range?.start;
  if (!path || !start) return;
  try {
    await openPath(path);
    revealLine(start.line);
  } catch (error) {
    showNotice(`Cannot open ${relativePath(path)}: ${errorText(error)}`);
  }
}
