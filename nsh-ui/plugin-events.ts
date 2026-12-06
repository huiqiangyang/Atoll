// Workbench events the plugin host subscribes to. The host tells us which
// kinds have a subscriber; events are cheap to post but useless without one.
import { rpc } from "./rpc";

export type PluginEditorContext = {
  path: string;
  language: string;
  selections: Array<{
    start: { line: number; col: number };
    end: { line: number; col: number };
  }>;
};

/** Event kinds in the host's kebab-case form. */
let wanted = new Set<string>();
let loading: Promise<void> | null = null;

const WIRE_KIND: Record<string, string> = {
  "document-changed": "documentChanged",
  "file-closed": "fileClosed",
  "file-opened": "fileOpened",
  "file-saved": "fileSaved",
  "editor-focused": "editorFocused",
  "action-performed": "actionPerformed",
  "vcs-changed": "vcsChanged",
};

export async function loadPluginEventKinds(): Promise<void> {
  if (loading) return loading;
  loading = (async () => {
    try {
      const kinds = await rpc.invoke<string[]>("plugin_event_kinds");
      wanted = new Set(Array.isArray(kinds) ? kinds : []);
    } catch {
      wanted = new Set();
    } finally {
      loading = null;
    }
  })();
  return loading;
}

export function pluginWantsEvent(kind: string): boolean {
  return wanted.has(kind);
}

function post(kind: string, value: unknown, editor?: PluginEditorContext | null): void {
  const wire = WIRE_KIND[kind];
  if (!wire || !wanted.has(kind)) return;
  void rpc
    .invoke("plugin_post_events", {
      events: [{ kind: wire, value }],
      editor: editor ?? null,
    })
    .catch(() => undefined);
}

export function postFileOpened(path: string): void {
  post("file-opened", path);
}

export function postFileSaved(path: string): void {
  post("file-saved", path);
}

export function postFileClosed(path: string): void {
  post("file-closed", path);
}

export function postVcsChanged(root: string): void {
  post("vcs-changed", root);
}

export type PluginActionSource = "keyboard" | "menu" | "toolbar" | "contextMenu" | "search" | "other";

export function postActionPerformed(
  action: string,
  title: string,
  source: PluginActionSource,
  shortcut?: string | null,
): void {
  post("action-performed", {
    action,
    title,
    source,
    shortcut: shortcut || null,
  });
}

/** Report the focused editor; the host emits `editor-focused` for subscribers. */
export function setPluginActiveEditor(path: string | null, editor?: PluginEditorContext | null): void {
  void rpc
    .invoke("plugin_set_active_file", { path, editor: editor ?? null })
    .catch(() => undefined);
}
