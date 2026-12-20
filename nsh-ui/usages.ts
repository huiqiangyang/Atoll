// Find Usages: the backend streams references while it searches, so the panel
// shows indexed hits immediately and replaces them as the language server
// answers. Cancelling a search cancels the backend request, not just the UI.
import { signal } from "nsh";
import { errorText, rpc, RpcError } from "./rpc";
import { activeTab, editorRuntime, openPath, revealLine, showNotice, requestSync } from "./workbench";
import { showTool } from "./tools";
import { startProgress, type ProgressHandle } from "./progress";

export type UsageLocation = {
  path: string;
  uri?: string | null;
  line: number;
  column: number;
  endLine: number;
  endColumn: number;
};

export type UsagesState = {
  query: string;
  loading: boolean;
  locations: UsageLocation[];
  incomplete: string | null;
  error: string;
};

export const usagesState = signal<UsagesState | null>(null);

const REQUEST_BASE = 3_100_000_000;
let sequence = 0;
let activeRequest = 0;
let activeChannel = 0;
let usageProgress: ProgressHandle | null = null;

type LspReferences = {
  locations?: Array<{
    path?: string | null;
    uri?: string | null;
    range?: { start?: { line?: number; col?: number; column?: number }; end?: { line?: number; col?: number; column?: number } } | null;
  }>;
  incomplete?: string | null;
};

function asColumn(pos: { col?: number; column?: number } | undefined): number {
  return typeof pos?.column === "number" ? pos.column : typeof pos?.col === "number" ? pos.col : 0;
}

function mapLocations(raw: LspReferences | null | undefined): UsageLocation[] {
  const out: UsageLocation[] = [];
  for (const location of raw?.locations ?? []) {
    const path = location.path ?? location.uri;
    if (!path) continue;
    const start = location.range?.start;
    const end = location.range?.end;
    out.push({
      path,
      uri: location.uri ?? null,
      line: typeof start?.line === "number" ? start.line : 0,
      column: asColumn(start),
      endLine: typeof end?.line === "number" ? end.line : typeof start?.line === "number" ? start.line : 0,
      endColumn: asColumn(end),
    });
  }
  return out;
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

function cancelActive(): void {
  sequence++;
  usageProgress?.finish("Usages search cancelled");
  usageProgress = null;
  if (activeRequest) {
    void rpc.invoke("cancel_request", { id: activeRequest }).catch(() => undefined);
    activeRequest = 0;
  }
  if (activeChannel) {
    rpc.closeChannel(activeChannel);
    activeChannel = 0;
  }
}

export function closeUsages(): void {
  cancelActive();
  usagesState.set(null);
}

export async function findUsages(): Promise<void> {
  const tab = activeTab();
  const ref = editorRuntime.ref;
  if (!tab || tab.kind !== "doc" || !ref) {
    showNotice("Open a file and place the caret on a symbol first");
    return;
  }
  await requestSync(tab.doc);
  const synced = activeTab();
  if (!synced || synced.doc !== tab.doc || synced.kind !== "doc") return;
  let selections;
  try {
    selections = await ref.selections();
  } catch {
    showNotice("Cannot read the caret");
    return;
  }
  const caret = selections[selections.length - 1]?.head;
  if (!caret) return;

  cancelActive();
  const request = REQUEST_BASE + sequence;
  const mine = ++sequence;
  const query = wordAt(synced.text, caret.line, caret.column) || synced.name;
  const progress = startProgress("Finding usages…", {
    detail: query,
    cancel: () => cancelActive(),
  });
  usageProgress = progress;
  const channel = rpc.channel((data) => {
    if (mine !== sequence) return;
    const current = usagesState();
    if (!current) return;
    const references = data as LspReferences | null;
    const locations = mapLocations(references);
    usagesState.set({
      ...current,
      locations,
      incomplete: references?.incomplete ?? null,
      loading: true,
    });
    progress.detail(`${locations.length} usage${locations.length === 1 ? "" : "s"}…`);
  });
  activeRequest = request;
  activeChannel = channel.id;
  usagesState.set({ query, loading: true, locations: [], incomplete: null, error: "" });
  showTool("usages");

  try {
    const references = await rpc.invoke<LspReferences>("lsp_references", {
      request,
      doc: tab.doc,
      pos: { line: caret.line, col: caret.column },
      includeDeclaration: true,
      projectWide: true,
      libraries: false,
      onPartial: channel.arg,
    });
    if (mine !== sequence) return;
    const locations = mapLocations(references);
    usagesState.set({
      query,
      loading: false,
      locations,
      incomplete: references?.incomplete ?? null,
      error: "",
    });
    progress.finish(`${locations.length} usage${locations.length === 1 ? "" : "s"}`);
    usageProgress = null;
  } catch (error) {
    if (mine !== sequence) return;
    if (error instanceof RpcError && error.kind === "cancelled") return;
    const message = errorText(error);
    usagesState.set({ query, loading: false, locations: [], incomplete: null, error: message });
    progress.fail(`Find Usages failed: ${message}`);
    usageProgress = null;
  } finally {
    if (mine === sequence) {
      activeRequest = 0;
      if (activeChannel) {
        rpc.closeChannel(activeChannel);
        activeChannel = 0;
      }
    }
  }
}

export type UsageGroup = { path: string; locations: UsageLocation[] };

export function usageGroups(): UsageGroup[] {
  const locations = usagesState()?.locations ?? [];
  const byPath = new Map<string, UsageLocation[]>();
  for (const location of locations) {
    const list = byPath.get(location.path);
    if (list) list.push(location);
    else byPath.set(location.path, [location]);
  }
  return [...byPath.entries()]
    .map(([path, items]) => ({
      path,
      locations: items.sort((a, b) => a.line - b.line || a.column - b.column),
    }))
    .sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));
}

export function usageCount(): number {
  return usagesState()?.locations.length ?? 0;
}

export async function openUsage(location: UsageLocation): Promise<void> {
  if (!location.path) return;
  try {
    await openPath(location.path);
    revealLine(location.line);
  } catch (error) {
    showNotice(`Cannot open usage: ${errorText(error)}`);
  }
}
