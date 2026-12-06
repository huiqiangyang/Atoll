// Replace in Files: the dialog state and the replace_in_files request.
import { signal } from "nsh";
import { errorText, rpc } from "./rpc";
import { refreshLoadedDirs, refreshVcs, scheduleTreeRefresh } from "./workbench";
import type { ReplaceEvent, SearchQuery } from "./types";

export const replaceOpen = signal(false);
export const replaceSearch = signal("");
export const replaceWith = signal("");
export const replaceInclude = signal("");
export const replaceExclude = signal("");
export const replaceCase = signal(false);
export const replaceWholeWord = signal(false);
export const replaceRegex = signal(false);
export const replacePreserveCase = signal(false);
export const replaceBusy = signal(false);
export const replaceStatus = signal("");
export const replaceSummary = signal("");
export const replaceError = signal("");

let replaceRequest = 0;
let replaceSeq = 0;

function masks(value: string): string[] {
  return value
    .split(/[,\s]+/)
    .map((part) => part.trim())
    .filter(Boolean);
}

export function openReplaceInFiles(initialSearch = ""): void {
  if (initialSearch) replaceSearch.set(initialSearch);
  replaceOpen.set(true);
  replaceStatus.set("");
  replaceSummary.set("");
  replaceError.set("");
}

export function closeReplaceInFiles(): void {
  if (replaceBusy()) {
    cancelReplaceInFiles();
    return;
  }
  replaceOpen.set(false);
}

export function cancelReplaceInFiles(): void {
  if (!replaceBusy() || replaceRequest <= 0) return;
  void rpc.invoke("cancel_request", { id: replaceRequest }).catch(() => undefined);
  replaceStatus.set("Cancelling…");
}

function summaryText(event: Extract<ReplaceEvent, { type: "done" }>): string {
  const summary = event.summary;
  const parts = [
    `${summary.replacements} replacement${summary.replacements === 1 ? "" : "s"}`,
    `${summary.files} file${summary.files === 1 ? "" : "s"}`,
  ];
  if (summary.unsaved > 0) parts.push(`${summary.unsaved} unsaved`);
  if (summary.failed > 0) parts.push(`${summary.failed} failed`);
  if (summary.cancelled) parts.push("cancelled");
  return parts.join(" · ");
}

export async function replaceAllInFiles(): Promise<void> {
  const pattern = replaceSearch().trim();
  if (!pattern) {
    replaceError.set("Enter the text to find");
    return;
  }
  if (replaceBusy()) return;
  const request = ++replaceSeq;
  replaceRequest = request;
  replaceBusy.set(true);
  replaceError.set("");
  replaceSummary.set("");
  replaceStatus.set("Searching and replacing…");
  const channel = rpc.channel((data) => {
    const event = data as ReplaceEvent;
    if (!event || typeof event !== "object") return;
    if (event.type === "file") {
      replaceStatus.set(
        `Replacing ${event.done}/${event.total} · ${event.path.slice(event.path.lastIndexOf("/") + 1)}`,
      );
    } else if (event.type === "failed") {
      replaceStatus.set(`Failed: ${event.message}`);
    } else if (event.type === "done") {
      replaceSummary.set(summaryText(event));
      replaceStatus.set(event.summary.cancelled ? "Replace cancelled" : "Replace finished");
    }
  });
  const query: SearchQuery = {
    pattern,
    isRegex: replaceRegex(),
    caseSensitive: replaceCase(),
    wholeWord: replaceWholeWord(),
    include: masks(replaceInclude()),
    exclude: masks(replaceExclude()),
    scope: { kind: "project" },
    maxMatches: 10_000,
  };
  try {
    await rpc.invoke("replace_in_files", {
      request,
      query,
      replacement: replaceWith(),
      preserveCase: replacePreserveCase(),
      targets: [],
      allInScope: true,
      onEvent: channel.arg,
    });
    await refreshVcs();
    refreshLoadedDirs();
    scheduleTreeRefresh();
  } catch (error) {
    replaceError.set(errorText(error));
    replaceStatus.set("");
  } finally {
    rpc.closeChannel(channel.id);
    if (replaceRequest === request) replaceRequest = 0;
    replaceBusy.set(false);
  }
}
