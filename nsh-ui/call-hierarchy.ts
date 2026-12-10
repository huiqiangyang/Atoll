// The Hierarchy tool window's state: call hierarchies (callers and callees)
// and type hierarchies (supertypes and subtypes), as a tree. IDEA expands a
// node in place to its own callers or callees; here each expansion is one
// language-server request whose result hangs under the node, so the tree
// grows lazily and collapses back without losing what was fetched.
import { signal } from "nsh";
import { errorText, rpc, RpcError } from "./rpc";
import { activeTab, editorRuntime, openPath, relativePath, revealLine, requestSync, showNotice, tabs } from "./workbench";
import { showTool, toolSlots } from "./tools";
import { startProgress, type ProgressHandle } from "./progress";
import { activeCaret, type LspPos } from "./lsp-nav";

export type HierarchyDirection = "incoming" | "outgoing";
export type HierarchyKind = "calls" | "types";

type LspRange = { start: { line: number; col: number }; end: { line: number; col: number } };

export type HierarchyItem = {
  name: string;
  kind: number | string;
  detail?: string | null;
  path?: string | null;
  uri?: string | null;
  range: LspRange;
  selectionRange: LspRange;
  fromRanges?: LspRange[] | null;
};

/** One tree node: the entry, whether it is open, and what expanding fetched. */
export type HierarchyNode = {
  id: string;
  item: HierarchyItem;
  expanded: boolean;
  loading: boolean;
  error: string | null;
  children: HierarchyNode[];
};

export type HierarchyState = {
  kind: HierarchyKind;
  loading: boolean;
  error: string;
  incomplete: string | null;
  direction: HierarchyDirection;
  /** The symbol the tree is for. */
  root: HierarchyItem | null;
  nodes: HierarchyNode[];
};

const REQUEST_BASE = 3_300_000_000;
let sequence = 0;
let activeRequest = 0;
let hierarchyProgress: ProgressHandle | null = null;

export const hierarchyState = signal<HierarchyState | null>(null);

export function closeHierarchy(): void {
  sequence++;
  hierarchyProgress?.finish("Hierarchy search cancelled");
  hierarchyProgress = null;
  if (activeRequest) {
    void rpc.invoke("cancel_request", { id: activeRequest }).catch(() => undefined);
    activeRequest = 0;
  }
  hierarchyState.set(null);
}

export function hierarchyKind(): HierarchyKind {
  return hierarchyState()?.kind ?? "calls";
}

export function hierarchyDirection(): HierarchyDirection {
  return hierarchyState()?.direction ?? "incoming";
}

export function hierarchyRoot(): HierarchyItem | null {
  return hierarchyState()?.root ?? null;
}

/** The window's title and its direction labels, as IDEA words them. */
export function hierarchyLabels(): { title: string; incoming: string; outgoing: string; empty: string } {
  if (hierarchyKind() === "types") {
    return { title: "Type Hierarchy", incoming: "Supers", outgoing: "Subs", empty: "supertypes or subtypes" };
  }
  return { title: "Call Hierarchy", incoming: "Callers", outgoing: "Callees", empty: "callers or callees" };
}

function nodeId(item: HierarchyItem): string {
  const start = item.selectionRange?.start ?? item.range?.start;
  return `${item.path || item.uri || ""}:${start?.line ?? 0}:${start?.col ?? 0}:${item.name}`;
}

function toNode(item: HierarchyItem): HierarchyNode {
  return { id: nodeId(item), item, expanded: false, loading: false, error: null, children: [] };
}

/** The entries related to `pos` in `doc`, for the kind and direction. */
async function fetchRelated(
  request: number,
  doc: number,
  pos: LspPos,
  kind: HierarchyKind,
  direction: HierarchyDirection,
): Promise<{ root: HierarchyItem | null; items: HierarchyItem[]; incomplete: string | null }> {
  if (kind === "types") {
    const root = await rpc.invoke<HierarchyItem | null>("lsp_prepare_type_hierarchy", { doc, pos });
    const items = await rpc.invoke<HierarchyItem[]>("lsp_type_hierarchy", { doc, pos, direction });
    return { root: root ?? null, items: Array.isArray(items) ? items : [], incomplete: null };
  }
  const result = await rpc.invoke<{
    root?: HierarchyItem | null;
    items: HierarchyItem[];
    incomplete?: string | null;
  }>("lsp_call_hierarchy", { request, doc, pos, direction });
  return {
    root: result?.root ?? null,
    items: Array.isArray(result?.items) ? result.items : [],
    incomplete: result?.incomplete ?? null,
  };
}

/** The document a hierarchy entry lives in, opening it when it is not open. */
async function documentOf(path: string): Promise<number | null> {
  const existing = tabs().find((tab) => tab.kind === "doc" && tab.path === path);
  if (existing && existing.kind === "doc") return existing.doc;
  try {
    await openPath(path);
  } catch {
    return null;
  }
  const opened = tabs().find((tab) => tab.kind === "doc" && tab.path === path);
  if (!opened || opened.kind !== "doc") return null;
  await requestSync(opened.doc);
  return opened.doc;
}

/** Replaces the node `id` anywhere in the tree with `update`. */
function updateNode(nodes: HierarchyNode[], id: string, update: (node: HierarchyNode) => HierarchyNode): HierarchyNode[] {
  return nodes.map((node) =>
    node.id === id
      ? update(node)
      : node.children.length > 0
        ? { ...node, children: updateNode(node.children, id, update) }
        : node,
  );
}

/** Builds the tree rooted at `pos` in the file `path`. */
async function buildAt(
  kind: HierarchyKind,
  direction: HierarchyDirection,
  pos: LspPos,
  path: string,
  query: string,
): Promise<void> {
  const doc = await documentOf(path);
  if (doc === null) {
    showNotice(`Cannot open ${relativePath(path)}`);
    return;
  }
  sequence++;
  const request = REQUEST_BASE + sequence;
  activeRequest = request;
  const progress = startProgress("Building the hierarchy…", { detail: query, cancel: closeHierarchy });
  hierarchyProgress = progress;
  hierarchyState.set({ kind, loading: true, error: "", incomplete: null, direction, root: null, nodes: [] });
  showTool("callHierarchy");
  try {
    const fetched = await fetchRelated(request, doc, pos, kind, direction);
    if (activeRequest !== request) return;
    hierarchyState.set({
      kind,
      loading: false,
      error: "",
      incomplete: fetched.incomplete,
      direction,
      root: fetched.root,
      nodes: fetched.items.map(toNode),
    });
    const relation = relationWord(kind, direction);
    progress.finish(`${fetched.items.length} ${relation} of ${query}`);
  } catch (error) {
    if (activeRequest !== request) return;
    if (error instanceof RpcError && error.kind === "cancelled") return;
    const message = errorText(error);
    hierarchyState.set({ kind, loading: false, error: message, incomplete: null, direction, root: null, nodes: [] });
    progress.fail(`Hierarchy failed: ${message}`);
  } finally {
    if (activeRequest === request) {
      activeRequest = 0;
      hierarchyProgress = null;
    }
  }
}

function relationWord(kind: HierarchyKind, direction: HierarchyDirection): string {
  if (kind === "types") return direction === "incoming" ? "supertypes" : "subtypes";
  return direction === "incoming" ? "callers" : "callees";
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

/** Call hierarchy of the symbol under the caret. */
export async function findCallHierarchy(direction: HierarchyDirection = "incoming"): Promise<void> {
  await buildFromCaret("calls", direction, "method");
}

/** Type hierarchy of the type under the caret. */
export async function findTypeHierarchy(direction: HierarchyDirection = "incoming"): Promise<void> {
  await buildFromCaret("types", direction, "type");
}

async function buildFromCaret(kind: HierarchyKind, direction: HierarchyDirection, hint: string): Promise<void> {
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
  await buildAt(kind, direction, caret.pos, synced.path, query);
}

/** Switches the direction of the whole tree, refetching its root level. */
export function setHierarchyDirection(direction: HierarchyDirection): Promise<void> {
  const state = hierarchyState();
  const root = state?.root;
  if (!state || !root || state.direction === direction) return Promise.resolve();
  const start = root.selectionRange?.start ?? root.range?.start;
  const path = root.path || root.uri;
  if (!start || !path) return Promise.resolve();
  return buildAt(state.kind, direction, { line: start.line, col: start.col }, path, root.name);
}

/** Opens or closes a node, fetching its related entries the first time. */
export async function toggleHierarchyNode(node: HierarchyNode): Promise<void> {
  const state = hierarchyState();
  if (!state) return;
  if (node.expanded) {
    hierarchyState.set({ ...state, nodes: updateNode(state.nodes, node.id, (current) => ({ ...current, expanded: false })) });
    return;
  }
  hierarchyState.set({
    ...state,
    nodes: updateNode(state.nodes, node.id, (current) => ({ ...current, expanded: true, loading: true, error: null })),
  });
  const path = node.item.path || node.item.uri;
  const start = node.item.selectionRange?.start ?? node.item.range?.start;
  if (!path || !start) {
    hierarchyState.set({
      ...state,
      nodes: updateNode(state.nodes, node.id, (current) => ({
        ...current,
        loading: false,
        error: "that entry has no file to expand",
      })),
    });
    return;
  }
  const doc = await documentOf(path);
  const current = hierarchyState();
  if (!current) return;
  if (doc === null) {
    hierarchyState.set({
      ...current,
      nodes: updateNode(current.nodes, node.id, (now) => ({ ...now, loading: false, error: `cannot open ${relativePath(path)}` })),
    });
    return;
  }
  sequence++;
  const request = REQUEST_BASE + sequence;
  activeRequest = request;
  try {
    const fetched = await fetchRelated(request, doc, { line: start.line, col: start.col }, state.kind, state.direction);
    const latest = hierarchyState();
    if (!latest) return;
    hierarchyState.set({
      ...latest,
      nodes: updateNode(latest.nodes, node.id, (now) => ({
        ...now,
        loading: false,
        error: null,
        children: fetched.items.map(toNode),
      })),
    });
  } catch (error) {
    const latest = hierarchyState();
    if (!latest) return;
    const message = error instanceof RpcError && error.kind === "cancelled" ? "" : errorText(error);
    hierarchyState.set({
      ...latest,
      nodes: updateNode(latest.nodes, node.id, (now) => ({ ...now, loading: false, error: message || null })),
    });
  } finally {
    if (activeRequest === request) activeRequest = 0;
  }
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
