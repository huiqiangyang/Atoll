// Go to Implementation(s): IDEA jumps straight to a single implementation and
// offers the chooser when a symbol has several. The backend streams the
// implementations it finds first (project sources before library classes),
// so the progress line counts up while the search runs.
import { signal } from "nsh";
import { errorText, rpc, RpcError } from "./rpc";
import { activeTab, editorRuntime, openPath, relativePath, revealLine, requestSync, showNotice } from "./workbench";
import { chooseLocation, type NavLocation } from "./location-chooser";
import { startProgress, type ProgressHandle } from "./progress";

export type LspPos = { line: number; col: number };
export type LspRange = { start: LspPos; end: LspPos };
export type LspLocation = { path?: string | null; range?: LspRange | null; uri?: string | null };

const REQUEST_BASE = 3_200_000_000;
let sequence = 0;
let activeProgress: ProgressHandle | null = null;

/** The caret of the focused editor, with its document id; null when there is none. */
export async function activeCaret(): Promise<{ doc: number; pos: LspPos } | null> {
  const tab = activeTab();
  const ref = editorRuntime.ref;
  if (!tab || tab.kind !== "doc" || !ref) return null;
  let selections;
  try {
    selections = await ref.selections();
  } catch {
    return null;
  }
  const caret = selections[selections.length - 1]?.head;
  if (!caret) return null;
  return { doc: tab.doc, pos: { line: caret.line, col: caret.column } };
}

export function toLspPosition(position: { line: number; column: number }): LspPos {
  return { line: position.line, col: position.column };
}

/** Navigation results as chooser rows; entries without a file are dropped. */
export function toNavLocations(locations: LspLocation[]): NavLocation[] {
  const out: NavLocation[] = [];
  for (const location of locations) {
    const path = location.path || location.uri;
    const start = location.range?.start;
    const end = location.range?.end;
    if (!path || !start) continue;
    out.push({
      path,
      line: start.line,
      column: start.col,
      endLine: typeof end?.line === "number" ? end.line : start.line,
      endColumn: typeof end?.col === "number" ? end.col : start.col,
    });
  }
  return out;
}

export async function jumpToLocation(location: NavLocation): Promise<void> {
  try {
    await openPath(location.path);
    revealLine(location.line);
  } catch (error) {
    showNotice(`Cannot open ${relativePath(location.path)}: ${errorText(error)}`);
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

export const implementationsWorking = signal(false);

/** Implementation(s) of the symbol at `pos`: jump when there is one, the chooser when several. */
export async function gotoImplementationAt(doc: number, pos: LspPos, symbol: string): Promise<void> {
  const request = REQUEST_BASE + ++sequence;
  implementationsWorking.set(true);
  const progress = startProgress("Finding implementations…", {
    detail: symbol,
    cancel: () => {
      void rpc.invoke("cancel_request", { id: request }).catch(() => undefined);
    },
  });
  activeProgress = progress;
  const channel = rpc.channel((data) => {
    const found = Array.isArray(data) ? data.length : 0;
    if (found > 0) progress.detail(`${found} implementation${found === 1 ? "" : "s"} so far…`);
  });

  try {
    const raw = await rpc.invoke<LspLocation[]>("lsp_goto_implementation", {
      request,
      doc,
      pos,
      onPartial: channel.arg,
    });
    const locations = toNavLocations(Array.isArray(raw) ? raw : []);
    if (locations.length === 0) {
      showNotice(`No implementation found for ${symbol}`);
      progress.finish("No implementations found");
    } else if (locations.length === 1) {
      await jumpToLocation(locations[0]!);
      progress.finish(`1 implementation of ${symbol}`);
    } else {
      chooseLocation(`Implementations of ${symbol}`, locations);
      progress.finish(`${locations.length} implementations of ${symbol}`);
    }
  } catch (error) {
    if (error instanceof RpcError && error.kind === "cancelled") {
      progress.finish("Implementations search cancelled");
    } else {
      const message = errorText(error);
      showNotice(`Go to implementation failed: ${message}`);
      progress.fail(`Go to implementation failed: ${message}`);
    }
  } finally {
    rpc.closeChannel(channel.id);
    implementationsWorking.set(false);
    activeProgress = null;
  }
}

/** Go to Implementation(s) of the symbol under the caret. */
export async function gotoImplementations(): Promise<void> {
  const tab = activeTab();
  if (!tab || tab.kind !== "doc") {
    showNotice("Open a file and place the caret on a symbol first");
    return;
  }
  await requestSync(tab.doc);
  const caret = await activeCaret();
  const synced = activeTab();
  if (!caret || !synced || synced.doc !== tab.doc || synced.kind !== "doc") return;
  const symbol = wordAt(synced.text, caret.pos.line, caret.pos.col) || synced.name;
  await gotoImplementationAt(tab.doc, caret.pos, symbol);
}
