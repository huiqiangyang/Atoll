// Plugin inventory, install/consent flow and runtime events over the host's
// plugin manager. Declarative contribution projection lives in
// `plugin-points.ts` (kernel) and `plugin-contributions.ts` (built-in points).
import { signal } from "nsh";
import { errorText, rpc } from "./rpc";
import { startProgress } from "./progress";
import { applyPluginTheme } from "./theme";
import { showNotice } from "./workbench";
import { showTool } from "./tools";
import { pluginDialogs, runPluginCommand, setPluginContextKeys } from "./plugin-contributions";
import { syncPluginContributions } from "./plugin-points";
import { loadPluginEventKinds } from "./plugin-events";

export {
  bindPluginKeymaps,
  customEditorFor,
  pluginCustomEditor,
  pluginCustomEditors,
  pluginCustomEditorsFor,
  pluginCommitMenus,
  pluginEditorPanels,
  pluginMenus,
  pluginOpenInMenus,
  pluginOverlays,
  pluginDialogs,
  pluginThemes,
  pluginViewItemMenus,
  pluginViews,
  openWithCustomEditor,
  runPluginCommand,
  whenMatches,
} from "./plugin-contributions";
export type {
  PluginContext,
  PluginCustomEditorDecl,
  PluginDialogDecl,
  PluginEditorPanelDecl,
  PluginMenuEntry,
  PluginOverlayDecl,
  PluginTheme,
  PluginViewDecl,
} from "./plugin-contributions";

export type PluginStatus = "active" | "inactive" | "static" | "disabled" | "needsConsent" | "failed" | "blocked";
export type PluginSource = "installed" | "dev" | "linked";

export type CapabilityInfo = {
  id: string;
  risk: "low" | "medium" | "high" | string;
  description: string;
  optional: boolean;
  granted: boolean;
  reason?: string | null;
};

export type ContributionInfo = { point: string; label: string };

export type PluginIcon = { light?: string | null; dark?: string | null } | null;

export type PluginStatusMenuEntry =
  | { kind: "action"; label: string; description?: string | null; command: string; argument?: string | null }
  | { kind: "separator" }
  | { kind: "header"; label: string };

export type PluginStatusItem = {
  window: boolean;
  pluginId: string;
  id: string;
  item: {
    text: string;
    tooltip?: string | null;
    command?: string | null;
    menu?: PluginStatusMenuEntry[];
  };
};

export type PluginInfo = {
  id: string;
  name: string;
  version: string;
  description: string;
  authors: string[];
  homepage: string | null;
  changeNotes?: string | null;
  icon?: PluginIcon;
  source: PluginSource;
  path: string;
  enabled: boolean;
  status: PluginStatus;
  error?: string | null;
  hasCode: boolean;
  capabilities: CapabilityInfo[];
  contributions: ContributionInfo[];
  warnings?: string[];
  publisher?: string | null;
  previousVersion?: string | null;
};

export type PluginsSnapshot = {
  plugins: PluginInfo[];
  activeTheme: {
    pluginId: string;
    theme: { id: string; name: string; kind?: string; tokens?: Record<string, string> };
  } | null;
  ui: Array<{ pluginId?: string; plugin_id?: string; point: string; key: string; decl: unknown }>;
};

export type CatalogPlugin = {
  id: string;
  name: string;
  version: string;
  description: string;
  authors: string[];
  homepage: string | null;
  path: string;
  hasCode: boolean;
  contributions: Array<{ point: string; count: number }>;
  problem: string | null;
};

export type MarketPlugin = {
  id: string;
  name: string;
  version: string;
  description: string;
  authors: string[];
  publisher: string;
  publisherName?: string | null;
  homepage: string | null;
  installed: string | null;
  compatible: boolean;
  downloads?: number | null;
  featured?: boolean;
  categories?: string[];
  engine: string;
};

export type InstallPreview = {
  id: string;
  name: string;
  version: string;
  description: string;
  authors: string[];
  hasCode: boolean;
  capabilities: CapabilityInfo[];
  contributions: Array<{ point: string; count: number }>;
  warnings: string[];
  replaces: string | null;
  unsigned: boolean;
  publisher: string | null;
  signerChanged: boolean;
  needsConsent: boolean;
};

export type InstallReview = {
  path: string;
  source: "catalog" | "market";
  sourceName: string;
  preview: InstallPreview;
};

export const pluginSnapshot = signal<PluginsSnapshot | null>(null);
export const pluginCatalog = signal<CatalogPlugin[]>([]);
export const pluginMarket = signal<MarketPlugin[]>([]);
export const pluginStatusItems = signal<PluginStatusItem[]>([]);
export const pluginsLoading = signal(false);
export const pluginsError = signal("");
export const marketError = signal("");
export const pluginTab = signal<"installed" | "marketplace">("installed");
export const pluginQuery = signal("");
export const installReview = signal<InstallReview | null>(null);
export const installBusy = signal(false);
export const installError = signal("");
export const pluginConsent = signal<{ pluginId: string; capabilities: CapabilityInfo[] } | null>(null);

export type PickItem = { key: string; label: string; description?: string | null };
export type PluginPrompt =
  | { kind: "quickPick"; title: string; items: PickItem[]; multiple: boolean }
  | { kind: "input"; prompt: string; value?: string | null; multiline: boolean }
  | { kind: "confirm"; title: string; message: string }
  | { kind: "pickDirectory"; title: string; initial?: string | null }
  | { kind: "pickFile"; title: string; save: boolean; name?: string | null; filters: Array<{ name: string; extensions: string[] }> }
  | { kind: "netPermission"; host: string; session_only: boolean };

export const pluginPrompt = signal<{ pluginId: string; promptId: string; prompt: PluginPrompt } | null>(null);
export const installDetail = signal("");
export const downloadBusy = signal("");
export const selectedPlugin = signal("");

export const STATUS_LABEL: Record<PluginStatus, string> = {
  active: "Running",
  inactive: "Enabled",
  static: "Enabled",
  disabled: "Disabled",
  needsConsent: "Needs permission",
  failed: "Failed",
  blocked: "Blocked",
};


export async function refreshPlugins(): Promise<void> {
  pluginsLoading.set(true);
  pluginsError.set("");
  try {
    const snapshot = await rpc.invoke<PluginsSnapshot>("plugin_list");
    pluginSnapshot.set(snapshot);
    applyPluginTheme(
      snapshot.activeTheme?.theme.tokens ?? null,
      snapshot.activeTheme?.theme.kind ?? null,
    );
    syncPluginContributions(snapshot.ui ?? [], snapshot.plugins);
    prunePluginDialogs();
    void refreshPluginContextKeys();
    void refreshPluginStatus();
    const selected = selectedPlugin();
    if (!selected && snapshot.plugins[0]) selectedPlugin.set(snapshot.plugins[0].id);
  } catch (error) {
    pluginsError.set(errorText(error));
  } finally {
    pluginsLoading.set(false);
  }
}


export async function applyTheme(pluginId: string, themeId: string | null): Promise<void> {
  const progress = startProgress(themeId ? "Applying plugin theme…" : "Restoring theme…");
  try {
    const active = await rpc.invoke<{ theme?: { tokens?: Record<string, string>; kind?: string } } | null>("plugin_set_theme", {
      pluginId,
      themeId,
    });
    applyPluginTheme(active?.theme?.tokens ?? null, active?.theme?.kind ?? null);
    await refreshPlugins();
    progress.finish(themeId ? "Theme applied" : "Theme cleared");
  } catch (error) {
    progress.fail(`Cannot apply theme: ${errorText(error)}`);
  }
}


type PluginEvent = {
  type?: string;
  pluginId?: string;
  view?: string;
  message?: string;
  item?: unknown;
  theme?: { pluginId?: string; theme?: { tokens?: Record<string, string>; kind?: string } } | null;
  title?: string;
  body?: string;
  level?: string;
  taskId?: string;
  cancellable?: boolean;
  done?: number;
  total?: number | null;
  updates?: Array<{ id: string }>;
  capabilities?: CapabilityInfo[];
  command?: string;
  argument?: string | null;
  requestId?: string;
  path?: string;
  line?: number;
  promptId?: string;
  prompt?: PluginPrompt;
};

const viewMessageHandlers = new Map<string, Set<(text: string) => void>>();

export function onPluginViewMessage(pluginId: string, view: string, handler: (text: string) => void): () => void {
  const key = `${pluginId}::${view}`;
  let handlers = viewMessageHandlers.get(key);
  if (!handlers) viewMessageHandlers.set(key, (handlers = new Set()));
  handlers.add(handler);
  return () => handlers!.delete(handler);
}

const taskProgress = new Map<string, ReturnType<typeof startProgress>>();

function onPluginEvent(raw: unknown): void {
  const event = raw as PluginEvent | null;
  if (!event || typeof event.type !== "string") return;
  switch (event.type) {
    case "commandsChanged":
      void refreshPlugins();
      break;
    case "consentRequested":
      if (event.pluginId && Array.isArray(event.capabilities)) {
        pluginConsent.set({ pluginId: event.pluginId, capabilities: event.capabilities });
      }
      void refreshPlugins();
      break;
    case "promptRequested":
      if (event.pluginId && event.promptId && event.prompt) {
        pluginPrompt.set({ pluginId: event.pluginId, promptId: event.promptId, prompt: event.prompt as PluginPrompt });
      }
      break;
    case "promptClosed":
      if (pluginPrompt()?.promptId === event.promptId) pluginPrompt.set(null);
      break;
    case "themeChanged":
      applyPluginTheme(event.theme?.theme?.tokens ?? null, event.theme?.theme?.kind ?? null);
      void refreshPlugins();
      break;
    case "statusItemChanged":
    case "windowStatusItemChanged":
      void refreshPluginStatus();
      break;
    case "notification":
      showNotice(`${event.title ?? "Plugin"}: ${event.body ?? ""}`);
      break;
    case "taskStarted":
      if (event.taskId) {
        taskProgress.set(
          event.taskId,
          startProgress(event.title || "Plugin task", {
            cancel: event.cancellable
              ? () => void rpc.invoke("plugin_cancel_task", { taskId: event.taskId }).catch(() => undefined)
              : undefined,
          }),
        );
      }
      break;
    case "taskProgress":
      if (event.taskId && taskProgress.has(event.taskId)) {
        const progress = taskProgress.get(event.taskId)!;
        const fraction = event.total ? (event.done ?? 0) / event.total : null;
        const message = event.message ?? "";
        progress.set(fraction, message);
        if (message) progress.log(message);
      }
      break;
    case "taskEnded":
      if (event.taskId) {
        taskProgress.get(event.taskId)?.finish("Task finished");
        taskProgress.delete(event.taskId);
      }
      break;
    case "revealView":
      if (event.pluginId && event.view && !revealPluginDialog(event.pluginId, event.view)) {
        activePluginView.set({ pluginId: event.pluginId, view: event.view });
        showTool("pluginView");
      }
      break;
    case "contextChanged":
      void refreshPluginContextKeys();
      break;
    case "viewMessage":
      if (event.pluginId && event.view) {
        const handlers = viewMessageHandlers.get(`${event.pluginId}::${event.view}`);
        for (const handler of handlers ?? []) handler(event.message ?? "");
      }
      break;
    case "executeCommand":
      if (event.pluginId && event.command) {
        void runPluginCommand(event.pluginId, event.command, event.argument ?? null);
      }
      break;
    case "updatesAvailable":
      void refreshPlugins();
      break;
    case "subscriptionsChanged":
      void loadPluginEventKinds();
      break;
    default:
      break;
  }
}

let eventsInitialized = false;

export function initPluginEvents(): void {
  if (eventsInitialized) return;
  eventsInitialized = true;
  const channel = rpc.channel((data) => onPluginEvent(data));
  void rpc
    .invoke("plugin_subscribe", { onEvent: channel.arg })
    .then(() => loadPluginEventKinds())
    .catch(() => {
      eventsInitialized = false;
      rpc.closeChannel(channel.id);
    });
}

export async function answerPluginPrompt(answer: string[] | null): Promise<void> {
  const current = pluginPrompt();
  if (!current) return;
  pluginPrompt.set(null);
  try {
    await rpc.invoke("plugin_answer_prompt", { promptId: current.promptId, answer });
  } catch (error) {
    showNotice(`Cannot answer plugin: ${errorText(error)}`);
  }
}

export async function grantPluginConsent(optional: string[]): Promise<void> {
  const request = pluginConsent();
  if (!request) return;
  try {
    await rpc.invoke("plugin_grant", {
      id: request.pluginId,
      consent: { optional, signerChange: true },
    });
    pluginConsent.set(null);
    await refreshPlugins();
  } catch (error) {
    showNotice(`Cannot grant plugin permissions: ${errorText(error)}`);
  }
}

export function dismissPluginConsent(): void {
  pluginConsent.set(null);
}

export async function refreshPluginStatus(): Promise<void> {
  try {
    const items = await rpc.invoke<PluginStatusItem[]>("plugin_status_items");
    pluginStatusItems.set(Array.isArray(items) ? items : []);
  } catch {
    pluginStatusItems.set([]);
  }
}


export type PluginViewButton = { id: string; label: string; icon?: string | null; enabled: boolean };
export type PluginViewTreeItem = {
  key: string;
  parent?: string | null;
  label: string;
  icon?: string | null;
  detail?: string | null;
  expandable: boolean;
  expanded: boolean;
};
export type PluginViewListItem = { key: string; label: string; icon?: string | null; detail?: string | null };
export type PluginViewField = {
  key: string;
  label: string;
  value:
    | { kind: "label"; value: string }
    | { kind: "readonlyText"; value: { text: string; multiline: boolean } }
    | { kind: "text"; value: string }
    | { kind: "multiline"; value: string }
    | { kind: "checkbox"; value: boolean }
    | { kind: "choice"; value: { options: string[]; selected: string } };
};
export type PluginViewTable = {
  columns: string[];
  totalRows: number;
  firstRow: number;
  rows: string[][];
  editable: boolean;
  sortable: boolean;
  sort?: { column: number; descending: boolean } | null;
};
export type PluginViewBody =
  | { kind: "message"; value: string }
  | { kind: "tree"; value: PluginViewTreeItem[] }
  | { kind: "list"; value: PluginViewListItem[] }
  | { kind: "form"; value: PluginViewField[] }
  | { kind: "table"; value: PluginViewTable }
  | { kind: "html"; value: string };
export type PluginView = { toolbar: PluginViewButton[]; body: PluginViewBody; status?: string | null };
export type PluginViewEvent =
  | { kind: "button"; id: string }
  | { kind: "activate"; key: string }
  | { kind: "select"; key: string }
  | { kind: "expand"; key: string }
  | { kind: "collapse"; key: string }
  | { kind: "field"; key: string; value: string }
  | { kind: "cell"; row: number; column: number; value: string }
  | { kind: "insertRow"; before: number }
  | { kind: "deleteRows"; rows: number[] }
  | { kind: "message"; text: string }
  | { kind: "sort"; column: number; descending: boolean }
  | { kind: "tableSelect"; row: number }
  | { kind: "tableActivate"; row: number }
  | { kind: "closed" };

export const activePluginView = signal<{ pluginId: string; view: string } | null>(null);

// --- plugin context keys -----------------------------------------------------

type PluginContextKey = { pluginId: string; key: string; value: string };
let contextFetching = false;
let contextDirty = false;

/** Re-reads the effective context keys of this window (later changes arrive
 *  as `contextChanged`). The event does not say whether a key was window- or
 *  globally scoped, so one snapshot replaces them all. */
export async function refreshPluginContextKeys(): Promise<void> {
  if (contextFetching) {
    contextDirty = true;
    return;
  }
  contextFetching = true;
  contextDirty = false;
  try {
    const keys = await rpc.invoke<PluginContextKey[]>("plugin_context_keys");
    setPluginContextKeys(Array.isArray(keys) ? keys : []);
  } catch {
    // A host without the command still gets user context from the workbench.
  } finally {
    contextFetching = false;
    if (contextDirty) void refreshPluginContextKeys();
  }
}

// --- plugin dialogs ----------------------------------------------------------

/** Open plugin dialogs by `<plugin id>\u0000<dialog id>`. */
export const openPluginDialogs = signal<Record<string, true>>({});

const dialogKey = (pluginId: string, id: string) => `${pluginId}\u0000${id}`;

/** Opens the dialog `id` when the plugin declares it (`views.reveal`). */
export function revealPluginDialog(pluginId: string, id: string): boolean {
  if (!pluginDialogs().some((dialog) => dialog.pluginId === pluginId && dialog.id === id)) return false;
  openPluginDialogs.set({ ...openPluginDialogs(), [dialogKey(pluginId, id)]: true });
  return true;
}

export function closePluginDialog(pluginId: string, id: string): void {
  const current = openPluginDialogs();
  const key = dialogKey(pluginId, id);
  if (!current[key]) return;
  const next = { ...current };
  delete next[key];
  openPluginDialogs.set(next);
}

export function prunePluginDialogs(): void {
  const current = openPluginDialogs();
  const declared = new Set(pluginDialogs().map((dialog) => dialogKey(dialog.pluginId, dialog.id)));
  const next = Object.fromEntries(Object.keys(current).filter((key) => declared.has(key)).map((key) => [key, true as const]));
  if (Object.keys(next).length !== Object.keys(current).length) openPluginDialogs.set(next);
}

// --- plugin web pages --------------------------------------------------------

/** The URL of a plugin's web page: an HTTP path under the server on the web,
 *  the `openidea-plugin` scheme in a packaged client. */
function pluginWebUrl(path: string): string {
  const encoded = path.split("/").map(encodeURIComponent).join("/");
  const base = import.meta.url;
  if (base.startsWith("http:") || base.startsWith("https:")) {
    return new URL(`api/plugin-web/${encoded}`, base).toString();
  }
  // A packaged native client has no page origin; its RPC socket names the
  // loopback/LAN server that serves the same pages over HTTP.
  if (rpc.serverHttpBase) return new URL(`api/plugin-web/${encoded}`, rpc.serverHttpBase).toString();
  const navigator = (globalThis as unknown as { navigator?: { userAgent?: string } }).navigator;
  const windows = /windows/i.test(navigator?.userAgent ?? "");
  return windows ? `http://atoll-plugin.localhost/${encoded}` : `atoll-plugin://localhost/${encoded}`;
}

/** Asks the host for a web page's URL. */
export async function pluginWebPageUrl(pluginId: string, view: string): Promise<string> {
  const page = await rpc.invoke<{ path: string }>("plugin_web_page", { pluginId, view });
  if (!page?.path) throw new Error("the host returned no plugin page");
  return pluginWebUrl(page.path);
}
export const pluginViewDoc = signal<number | null>(null);
export const pluginViewVersion = signal(0);

export async function renderPluginView(
  pluginId: string,
  view: string,
  doc: number | null = null,
  viewport: { firstRow: number; rows: number } | null = null,
): Promise<PluginView | null> {
  try {
    return await rpc.invoke<PluginView>("plugin_view_render", {
      pluginId,
      view,
      viewport,
      doc,
    });
  } catch (error) {
    showNotice(`Cannot render plugin view: ${errorText(error)}`);
    return null;
  }
}

export async function sendPluginViewEvent(
  pluginId: string,
  view: string,
  event: PluginViewEvent,
  doc: number | null = null,
): Promise<void> {
  try {
    await rpc.invoke("plugin_view_event", { pluginId, view, event, doc });
  } catch (error) {
    showNotice(`Plugin view action failed: ${errorText(error)}`);
  }
}

export async function refreshCatalog(): Promise<void> {
  try {
    pluginCatalog.set(await rpc.invoke<CatalogPlugin[]>("plugin_catalog"));
  } catch {
    pluginCatalog.set([]);
  }
}

export async function refreshMarket(force = false): Promise<void> {
  marketError.set("");
  try {
    pluginMarket.set(await rpc.invoke<MarketPlugin[]>("plugin_market", { refresh: force }));
  } catch (error) {
    marketError.set(errorText(error));
  }
}

export async function refreshPluginData(): Promise<void> {
  await Promise.all([refreshPlugins(), refreshCatalog(), refreshMarket(false)]);
}

export async function setPluginEnabled(id: string, enabled: boolean): Promise<void> {
  try {
    await rpc.invoke("plugin_set_enabled", { id, enabled });
    await refreshPlugins();
  } catch (error) {
    pluginsError.set(errorText(error));
  }
}

export async function reloadPlugin(id: string): Promise<void> {
  try {
    await rpc.invoke("plugin_reload", { id });
    await refreshPlugins();
  } catch (error) {
    pluginsError.set(errorText(error));
  }
}

export async function rollBackPlugin(id: string): Promise<void> {
  try {
    await rpc.invoke("plugin_roll_back", { id });
    await refreshPlugins();
  } catch (error) {
    pluginsError.set(errorText(error));
  }
}

export async function uninstallPlugin(id: string): Promise<void> {
  const progress = startProgress("Uninstalling plugin…");
  try {
    await rpc.invoke("plugin_uninstall", { id });
    if (selectedPlugin() === id) selectedPlugin.set("");
    await refreshPlugins();
    progress.finish("Plugin uninstalled");
  } catch (error) {
    pluginsError.set(errorText(error));
    progress.fail(`Cannot uninstall plugin: ${errorText(error)}`);
  }
}

export async function beginCatalogInstall(plugin: CatalogPlugin): Promise<void> {
  installError.set("");
  try {
    const preview = await rpc.invoke<InstallPreview>("plugin_preview_install", { path: plugin.path });
    installReview.set({ path: plugin.path, source: "catalog", sourceName: plugin.name, preview });
  } catch (error) {
    pluginsError.set(errorText(error));
  }
}

export async function beginMarketInstall(plugin: MarketPlugin): Promise<void> {
  installError.set("");
  downloadBusy.set(plugin.name);
  const progress = startProgress(`Downloading ${plugin.name}…`);
  try {
    const path = await rpc.invoke<string>("plugin_market_download", { id: plugin.id });
    const preview = await rpc.invoke<InstallPreview>("plugin_preview_install", { path });
    installReview.set({ path, source: "market", sourceName: plugin.name, preview });
    progress.finish("Download ready");
  } catch (error) {
    installError.set(errorText(error));
    progress.fail(`Cannot download ${plugin.name}: ${errorText(error)}`);
  } finally {
    downloadBusy.set("");
  }
}

export async function confirmInstall(optional: string[]): Promise<void> {
  const review = installReview();
  if (!review || installBusy()) return;
  installBusy.set(true);
  installError.set("");
  installDetail.set("Installing package…");
  const progress = startProgress(`Installing ${review.preview.name}…`);
  try {
    installDetail.set("Installing package…");
    progress.detail("Installing package…");
    await rpc.invoke("plugin_install_dir", {
      path: review.path,
      consent: { optional, signerChange: review.preview.signerChanged },
    });
    installDetail.set("Refreshing plugin list…");
    progress.detail("Refreshing plugin list…");
    await refreshPlugins();
    void refreshMarket(false);
    pluginQuery.set("");
    pluginTab.set("installed");
    selectedPlugin.set(review.preview.id);
    installReview.set(null);
    progress.finish(`${review.preview.name} installed`);
    installDetail.set("");
  } catch (error) {
    installError.set(errorText(error));
    installDetail.set("Install failed");
    progress.fail(`Cannot install plugin: ${errorText(error)}`);
  } finally {
    installBusy.set(false);
  }
}

export function cancelInstallReview(): void {
  if (!installBusy()) installReview.set(null);
}

export function activeThemeName(): string | null {
  return pluginSnapshot()?.activeTheme?.theme.name ?? null;
}
