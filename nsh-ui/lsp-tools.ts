// Language server inventory: install/uninstall through the host's managed
// tools directory, with streamed installer output. The server itself runs on
// the atoll-server host, so these actions affect that host, not the client.
import { signal } from "nsh";
import { errorText, rpc, RpcError } from "./rpc";
import { activeTab } from "./workbench";
import { T } from "./theme";
import { startProgress } from "./progress";

export type ToolKind = "languageServer" | "debugger" | "plugin" | "formatter" | "cli";
export type ToolStatus = "installed" | "onPath" | "custom" | "missing";

export type ToolInfo = {
  name: string;
  displayName: string;
  kind: ToolKind;
  command: string;
  languages: string[];
  status: ToolStatus;
  path: string | null;
  version: string | null;
  installMethod: string | null;
  canInstall: boolean;
  unavailableReason: string | null;
  canUninstall: boolean;
  installHint: string | null;
  homepage: string | null;
  customError: string | null;
  defaultArgs: string[];
  defaultInitializationOptions: string | null;
  alternatives: string[];
  companion: boolean;
};

export type LanguageInfo = {
  id: string;
  name: string;
  extensions: string[];
  filenames?: string[];
  languageServers?: string[];
};

export type InstallJob = {
  request: number;
  lines: string[];
  fraction: number | null;
  message: string;
  error: string;
  busy: boolean;
  done: boolean;
};

export const tools = signal<ToolInfo[]>([]);
export const toolsLoading = signal(false);
export const toolsLoaded = signal(false);
export const toolsError = signal("");
export const languages = signal<LanguageInfo[]>([]);
export const languagesLoaded = signal(false);
export const installJobs = signal<Record<string, InstallJob>>({});
export const missingServerPrompt = signal<{ language: string; tool: ToolInfo } | null>(null);

const REQUEST_BASE = 3_400_000_000;
let requestSeq = 0;
let refreshing: Promise<void> | null = null;
let languagesLoading: Promise<void> | null = null;
const cancelled = new Set<number>();
const dismissedLanguages = new Set<string>();

export function statusLabel(status: ToolStatus): string {
  if (status === "installed") return "Installed";
  if (status === "onPath") return "On PATH";
  if (status === "custom") return "Custom";
  return "Missing";
}

export function statusColor(status: ToolStatus): string {
  if (status === "missing") return T.warning;
  if (status === "installed") return T.success;
  return T.link;
}

export function toolKindLabel(kind: ToolKind): string {
  if (kind === "languageServer") return "Language Servers";
  if (kind === "formatter") return "Formatters";
  if (kind === "debugger") return "Debuggers";
  if (kind === "plugin") return "Plugins";
  return "Command-Line Tools";
}

export async function refreshTools(): Promise<void> {
  if (rpc.status !== "ready") return;
  if (refreshing) return refreshing;
  refreshing = (async () => {
    toolsLoading.set(true);
    try {
      const list = await rpc.invoke<ToolInfo[]>("tools_list");
      tools.set(Array.isArray(list) ? list : []);
      toolsLoaded.set(true);
      toolsError.set("");
    } catch (error) {
      toolsError.set(errorText(error));
      toolsLoaded.set(true);
    } finally {
      toolsLoading.set(false);
      refreshing = null;
    }
  })();
  return refreshing;
}

export async function refreshLanguages(): Promise<void> {
  if (rpc.status !== "ready" || languagesLoaded()) return;
  if (languagesLoading) return languagesLoading;
  languagesLoading = (async () => {
    try {
      const list = await rpc.invoke<LanguageInfo[]>("languages");
      languages.set(Array.isArray(list) ? list : []);
      languagesLoaded.set(true);
    } catch {
      // Language metadata is optional: the prompt stays quiet without it.
    } finally {
      languagesLoading = null;
    }
  })();
  return languagesLoading;
}

function patchJob(name: string, patch: Partial<InstallJob> | ((job: InstallJob) => InstallJob)): void {
  const current = installJobs()[name];
  if (!current) return;
  const next = typeof patch === "function" ? patch(current) : { ...current, ...patch };
  installJobs.set({ ...installJobs(), [name]: next });
}

export async function installTool(name: string): Promise<ToolInfo | null> {
  if (installJobs()[name]?.busy) return null;
  const request = REQUEST_BASE + ++requestSeq;
  const display = tools().find((tool) => tool.name === name)?.displayName ?? name;
  const progress = startProgress(`Installing ${display}…`, { cancel: () => cancelInstall(name) });
  const channel = rpc.channel((data) => {
    if (installJobs()[name]?.request !== request) return;
    const event = data as { type?: string; text?: string; fraction?: number | null; message?: string } | null;
    if (!event || typeof event.type !== "string") return;
    if (event.type === "line") {
      const line = String(event.text ?? "");
      patchJob(name, (job) => ({
        ...job,
        lines: [...job.lines.slice(-399), line],
      }));
      progress.log(line);
    } else if (event.type === "progress") {
      const fraction = typeof event.fraction === "number" ? event.fraction : null;
      const message = typeof event.message === "string" ? event.message : "";
      patchJob(name, { fraction, message });
      progress.set(fraction, message);
    }
  });
  installJobs.set({
    ...installJobs(),
    [name]: { request, lines: [], fraction: null, message: "Starting…", error: "", busy: true, done: false },
  });
  try {
    const info = await rpc.invoke<ToolInfo>("tools_install", {
      name,
      request,
      onEvent: channel.arg,
    });
    patchJob(name, { busy: false, done: true, message: "Installed", error: "" });
    await refreshTools();
    void rpc.invoke("lsp_restart_named", { name }).catch(() => undefined);
    progress.finish(`${info?.displayName ?? name} installed`);
    return info;
  } catch (error) {
    if (cancelled.delete(request)) {
      patchJob(name, { busy: false, done: false, message: "Cancelled", error: "Install cancelled" });
      progress.finish("Install cancelled");
      return null;
    }
    if (error instanceof RpcError && error.kind === "cancelled") {
      patchJob(name, { busy: false, done: false, message: "Cancelled", error: "Install cancelled" });
      progress.finish("Install cancelled");
      return null;
    }
    const message = errorText(error);
    patchJob(name, { busy: false, done: false, message: "Install failed", error: message });
    progress.fail(`Cannot install ${name}: ${message}`);
    return null;
  } finally {
    rpc.closeChannel(channel.id);
  }
}

export function cancelInstall(name: string): void {
  const job = installJobs()[name];
  if (!job?.busy) return;
  cancelled.add(job.request);
  void rpc.invoke("cancel_request", { id: job.request }).catch(() => undefined);
  patchJob(name, { busy: true, message: "Cancelling…" });
}

export async function uninstallTool(name: string): Promise<void> {
  const progress = startProgress(`Uninstalling ${name}…`);
  try {
    await rpc.invoke("tools_uninstall", { name });
    await refreshTools();
    void rpc.invoke("lsp_restart_named", { name }).catch(() => undefined);
    progress.finish(`${name} uninstalled`);
  } catch (error) {
    progress.fail(`Cannot uninstall ${name}: ${errorText(error)}`);
  }
}

export async function restartTool(name: string): Promise<void> {
  const progress = startProgress(`Restarting ${name}…`);
  try {
    await rpc.invoke("lsp_restart_named", { name });
    progress.finish(`${name} restarted`);
  } catch (error) {
    progress.fail(`Cannot restart ${name}: ${errorText(error)}`);
  }
}

export function clearInstallJob(name: string): void {
  const next = { ...installJobs() };
  delete next[name];
  installJobs.set(next);
}

function extension(path: string): string {
  const name = path.slice(path.lastIndexOf("/") + 1);
  const dot = name.lastIndexOf(".");
  return dot >= 0 ? name.slice(dot + 1).toLowerCase() : "";
}

function languageForPath(path: string): LanguageInfo | undefined {
  const ext = extension(path);
  const name = path.slice(path.lastIndexOf("/") + 1);
  return languages().find((language) =>
    (language.filenames ?? []).includes(name) ||
    language.extensions.some((candidate) => candidate.replace(/^\./, "").toLowerCase() === ext),
  );
}

function missingToolForLanguage(language: LanguageInfo): ToolInfo | undefined {
  const named = new Set(language.languageServers ?? []);
  const candidates = tools().filter(
    (tool) => tool.kind === "languageServer" && !tool.companion &&
      (named.size > 0 ? named.has(tool.name) : tool.languages.includes(language.name)),
  );
  if (candidates.some((tool) => tool.status !== "missing")) return undefined;
  return candidates.find((tool) => tool.canInstall) ?? candidates[0];
}

/** Called by the prompt's effect and after a project loads. */
export async function checkMissingServer(): Promise<void> {
  if (!toolsLoaded() || !languagesLoaded() || rpc.status !== "ready") return;
  if (missingServerPrompt()) return;
  const tab = activeTab();
  if (!tab || tab.kind !== "doc" || tab.readOnly) return;
  const language = languageForPath(tab.path);
  if (!language || dismissedLanguages.has(language.name)) return;
  const toolToInstall = missingToolForLanguage(language);
  if (!toolToInstall) return;
  const current = missingServerPrompt();
  if (current?.language === language.name) return;
  missingServerPrompt.set({ language: language.name, tool: toolToInstall });
}

export function dismissMissingServer(): void {
  const prompt = missingServerPrompt();
  if (prompt) dismissedLanguages.add(prompt.language);
  missingServerPrompt.set(null);
}

export async function ensureLspToolsLoaded(): Promise<void> {
  if (rpc.status !== "ready") return;
  await Promise.all([refreshTools(), refreshLanguages()]);
}

