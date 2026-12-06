// Built-in client projections for plugin contribution points.
//
// Each point is one `definePluginPoint`: a typed parser for the host's
// declaration plus, when it has side effects, a projection/disposer. The
// generic reconciliation lives in `plugin-points.ts`; `plugins.ts` only owns
// the inventory, install/consent flow and runtime events.
import { signal } from "nsh";
import { errorText, rpc } from "./rpc";
import {
  activeIndex,
  activePane,
  activeTab,
  baseName,
  busy,
  editorGroups,
  editorRuntime,
  languageFor,
  project,
  showNotice,
  splitMode,
  tabKey,
  tabs,
  type Tab,
} from "./workbench";
import { closeCommitView } from "./commit-view-state";
import { closeDiffState } from "./diff-state";
import { postFileOpened } from "./plugin-events";
import type { DocumentInfo } from "./types";
import { refreshActionKeymaps, registerPluginActions, setPluginKeybindings } from "./actions";
import {
  definePluginPoint,
  evaluateWhen,
  pluginPointItems,
  pluginPointValues,
  pluginPointRevision,
  type PluginContextValues,
} from "./plugin-points";

// --- commands ---------------------------------------------------------------

type CommandDecl = {
  id: string;
  title: string;
  icon?: string | null;
  category?: string | null;
  when?: string | null;
};

export async function runPluginCommand(
  pluginId: string,
  commandId: string,
  arg: string | null = null,
): Promise<void> {
  const tab = activeTab();
  let editor;
  if (tab?.kind === "doc" && editorRuntime.ref) {
    const selections = await editorRuntime.ref.selections();
    editor = {
      path: tab.path,
      language: tab.language,
      selections: selections.map((selection) => ({
        start: { line: selection.anchor.line, col: selection.anchor.column },
        end: { line: selection.head.line, col: selection.head.column },
      })),
    };
  }
  try {
    await rpc.invoke("plugin_run_command", {
      pluginId,
      commandId,
      arg,
      editor,
    });
  } catch (error) {
    showNotice(`Plugin command failed: ${errorText(error)}`);
  }
}

definePluginPoint<CommandDecl>({
  point: "commands",
  // Palette order follows the host snapshot, so a move must republish.
  orderSensitive: true,
  parse: (raw) => {
    const decl = raw as Partial<CommandDecl> | null;
    if (!decl?.id || !decl.title) return null;
    return {
      id: decl.id,
      title: decl.title,
      icon: decl.icon ?? null,
      category: decl.category ?? null,
      when: decl.when ?? null,
    };
  },
  onChange: (items) => {
    registerPluginActions(
      items.map((item) => ({
        id: `plugin:${item.pluginId}:${item.decl.id}`,
        title: item.decl.title,
        group: item.decl.category || "Plugins",
        source: "plugin",
        pluginId: item.pluginId,
        keywords: [item.plugin.name, item.pluginId],
        when: item.decl.when ? () => whenMatches(item.decl.when) : undefined,
        run: () => void runPluginCommand(item.pluginId, item.decl.id),
      })),
    );
  },
});

// --- menus ------------------------------------------------------------------

export type PluginContext = {
  editorFocus: boolean;
  language: string | null;
  project: boolean;
  view?: string;
  /** Extra context keys are passed through to `when` clauses. */
  [key: string]: string | number | boolean | null | undefined;
};

export type PluginMenuEntry = {
  pluginId: string;
  command: string;
  label: string;
  submenu: string | null;
  arg: string | null;
};

type MenuDecl = {
  menu: string;
  command: string;
  when?: string | null;
  view?: string | null;
  submenu?: string | null;
};

definePluginPoint<MenuDecl>({
  point: "menus",
  parse: (raw) => {
    const decl = raw as Partial<MenuDecl> | null;
    if (!decl?.menu || !decl.command) return null;
    return {
      menu: decl.menu,
      command: decl.command,
      when: decl.when ?? null,
      view: decl.view ?? null,
      submenu: decl.submenu ?? null,
    };
  },
});

function currentPluginContext(view?: string): PluginContext {
  const tab = activeTab();
  return {
    editorFocus: !!tab && (tab.kind === "doc" || tab.kind === "pluginCustom"),
    language: tab?.language ?? null,
    project: !!project(),
    view,
  };
}

// --- plugin context keys -----------------------------------------------------

/** The `plugin.<id>.<key>` facts plugin code set with `ui.set_context`
 *  (`plugin_context_keys` and `contextChanged`). */
const pluginContext = signal<Record<string, string | number | boolean | null>>({});

/** Replaces the window's effective plugin context keys from the host snapshot. */
export function setPluginContextKeys(
  keys: ReadonlyArray<{ pluginId: string; key: string; value: string }>,
): void {
  const next: Record<string, string | number | boolean | null> = {};
  for (const item of keys) {
    let value: string | number | boolean | null;
    try {
      const parsed = JSON.parse(item.value) as unknown;
      value =
        typeof parsed === "string" || typeof parsed === "number" || typeof parsed === "boolean"
          ? parsed
          : null;
    } catch {
      value = item.value;
    }
    if (value !== null) next[`plugin.${item.pluginId}.${item.key}`] = value;
  }
  if (JSON.stringify(next) !== JSON.stringify(pluginContext())) pluginContext.set(next);
}

/** A context key plugin code set, for diagnostics and point definitions. */
export function pluginContextKeys(): Record<string, string | number | boolean | null> {
  return pluginContext();
}

function contextValues(context: PluginContext): PluginContextValues {
  return {
    ...pluginContext(),
    ...context,
    editorFocus: context.editorFocus,
    editorLang: context.language,
    language: context.language,
    project: context.project,
    hasProject: context.project,
    view: context.view,
    projectView: context.view === "projectView",
  };
}

/** The shared `when` grammar over the workbench context keys. */
export function whenMatches(
  when: string | null | undefined,
  context: PluginContext = currentPluginContext(),
): boolean {
  return evaluateWhen(when, contextValues(context));
}

export function pluginMenus(menu: string, context: PluginContext): PluginMenuEntry[] {
  pluginPointRevision();
  pluginContext();
  const titles = new Map(
    pluginPointItems<CommandDecl>("commands").map((item) => [
      `${item.pluginId}:${item.decl.id}`,
      item.decl.title,
    ]),
  );
  const out: PluginMenuEntry[] = [];
  for (const item of pluginPointItems<MenuDecl>("menus")) {
    const decl = item.decl;
    if (decl.menu !== menu || !whenMatches(decl.when, context)) continue;
    out.push({
      pluginId: item.pluginId,
      command: decl.command,
      label: titles.get(`${item.pluginId}:${decl.command}`) ?? decl.command,
      submenu: decl.submenu ?? null,
      arg: null,
    });
  }
  return out;
}

/** The plugin's own `viewItem.context` entries for one item of one of its views. */
export function pluginViewItemMenus(pluginId: string, view: string, key: string): PluginMenuEntry[] {
  return pluginMenus("viewItem.context", {
    ...currentPluginContext(view),
    view,
    viewItem: key,
    viewItemKind: key.split(":")[0],
  }).filter((entry) => entry.pluginId === pluginId);
}

/** `openIn` entries with the file (and optional caret) as the command argument. */
export function pluginOpenInMenus(path: string, line?: number, column?: number): PluginMenuEntry[] {
  return pluginMenus("openIn", currentPluginContext("openIn")).map((entry) => ({
    ...entry,
    arg: JSON.stringify({ path, paths: [path], ...(line === undefined ? {} : { line, column: column ?? 0 }) }),
  }));
}

/** `commit.message` entries for the commit toolbar. */
export function pluginCommitMenus(): PluginMenuEntry[] {
  return pluginMenus("commit.message", currentPluginContext("commit"));
}

// --- keymaps ----------------------------------------------------------------

type KeymapDecl = {
  command: string;
  key: string;
  mac?: string | null;
  when?: string | null;
};

function pluginShortcut(key: string): string {
  const pieces = key.split("+").map((part) => part.trim()).filter(Boolean);
  return pieces
    .map((part) => {
      if (part === "Meta") return "mod";
      if (part === "Ctrl" || part === "Control") return "ctrl";
      return part.toLowerCase();
    })
    .join("+");
}

definePluginPoint<KeymapDecl>({
  point: "keymaps",
  parse: (raw) => {
    const decl = raw as Partial<KeymapDecl> | null;
    if (!decl?.command || !decl.key) return null;
    return {
      command: decl.command,
      key: decl.key,
      mac: decl.mac ?? null,
      when: decl.when ?? null,
    };
  },
  onChange: (items) => {
    setPluginKeybindings(
      items.map((item) => ({
        actionId: `plugin:${item.pluginId}:${item.decl.command}`,
        binding: {
          key: pluginShortcut(item.decl.key),
          macKey: item.decl.mac ? pluginShortcut(item.decl.mac) : undefined,
          // Plugin shortcuts keep the same precedence as the workbench's own.
          overFocused: true,
          when: item.decl.when ? () => whenMatches(item.decl.when) : undefined,
        },
      })),
    );
  },
});

/** Rebinds every action, including plugin shortcuts, for the active preset. */
export function bindPluginKeymaps(): void {
  refreshActionKeymaps();
}

// --- views ------------------------------------------------------------------

export type PluginViewDecl = {
  pluginId: string;
  id: string;
  title: string;
  icon?: string | null;
  location?: string | null;
  web?: string | null;
};

type ViewDecl = Partial<{
  id: string;
  title: string;
  icon: string;
  location: string;
  web: string;
}>;

definePluginPoint<PluginViewDecl>({
  point: "views",
  parse: (raw, item) => {
    const decl = raw as ViewDecl | null;
    if (!decl?.id || !decl.title) return null;
    return {
      pluginId: item.pluginId,
      id: decl.id,
      title: decl.title,
      icon: decl.icon ?? null,
      location: decl.location ?? null,
      web: decl.web ?? null,
    };
  },
});

export function pluginViews(): PluginViewDecl[] {
  pluginPointRevision();
  return pluginPointValues<PluginViewDecl>("views");
}

// --- custom editors ---------------------------------------------------------

export type PluginCustomEditorDecl = {
  pluginId: string;
  id: string;
  title: string;
  patterns: string[];
  priority?: string | null;
  layout?: string | null;
  web?: string | null;
};

type CustomEditorDecl = Partial<{
  id: string;
  title: string;
  patterns: string[];
  priority: string;
  layout: string;
  web: string;
}>;

definePluginPoint<PluginCustomEditorDecl>({
  point: "customEditors",
  parse: (raw, item) => {
    const decl = raw as CustomEditorDecl | null;
    if (!decl?.id || !decl.title || !Array.isArray(decl.patterns)) return null;
    return {
      pluginId: item.pluginId,
      id: decl.id,
      title: decl.title,
      patterns: decl.patterns,
      priority: decl.priority ?? null,
      layout: decl.layout ?? "tab",
      web: decl.web ?? null,
    };
  },
});

export function pluginCustomEditors(): PluginCustomEditorDecl[] {
  pluginPointRevision();
  return pluginPointValues<PluginCustomEditorDecl>("customEditors");
}

/** File name glob (`*`, `?`, `[abc]`, `{a,b}`), case-insensitive. */
export function customEditorPatternMatch(pattern: string, path: string): boolean {
  let expression = "";
  for (let index = 0; index < pattern.length; index++) {
    const char = pattern[index]!;
    if (char === "*") expression += "[^/]*";
    else if (char === "?") expression += "[^/]";
    else if (char === "{") {
      const end = pattern.indexOf("}", index);
      if (end < 0) expression += "\\{";
      else {
        expression += `(?:${pattern
          .slice(index + 1, end)
          .split(",")
          .map((part) => part.replace(/[.+^$()|[\]\\]/g, "\\$&").replace(/\*/g, "[^/]*"))
          .join("|")})`;
        index = end;
      }
    } else if (char === "[") {
      const end = pattern.indexOf("]", index);
      if (end < 0) expression += "\\[";
      else {
        expression += pattern.slice(index, end + 1);
        index = end;
      }
    } else expression += char.replace(/[.+^$()|\\]/g, "\\$&");
  }
  const name = path.slice(path.lastIndexOf("/") + 1);
  const regex = new RegExp(`^${expression}$`, "i");
  return regex.test(name) || regex.test(path);
}

/** Every installed editor whose patterns match `path`, default priority first. */
export function pluginCustomEditorsFor(path: string): PluginCustomEditorDecl[] {
  return pluginCustomEditors()
    .filter((editor) => editor.patterns.some((pattern) => customEditorPatternMatch(pattern, path)))
    .sort((a, b) => Number(a.priority === "option") - Number(b.priority === "option"));
}

export function pluginCustomEditor(pluginId: string, id: string): PluginCustomEditorDecl | null {
  return pluginCustomEditors().find((editor) => editor.pluginId === pluginId && editor.id === id) ?? null;
}

export function customEditorFor(path: string): PluginCustomEditorDecl | null {
  const matching = pluginCustomEditorsFor(path);
  return matching.find((editor) => editor.priority !== "option") ?? matching[0] ?? null;
}

/** Opens `path` in `editor`, or as text when `editor` is null. Reuses the
 *  file's tab, so Open With never duplicates a document. */
export async function openWithCustomEditor(
  path: string,
  editor: Pick<PluginCustomEditorDecl, "pluginId" | "id" | "layout"> | null,
): Promise<void> {
  closeCommitView();
  closeDiffState();
  const existing = tabs().findIndex((tab) => tab.path === path);
  if (existing >= 0) {
    const pluginId = editor?.pluginId ?? null;
    const pluginView = editor?.id ?? null;
    const pluginLayout = editor?.layout ?? null;
    tabs.set(
      tabs().map((tab, index) =>
        index === existing
          ? {
              ...tab,
              kind: editor ? "pluginCustom" : "doc",
              pluginId,
              pluginView,
              pluginLayout,
            }
          : tab,
      ),
    );
    activeIndex.set(existing);
    postFileOpened(path);
    return;
  }
  busy.set(`Opening ${baseName(path)}…`);
  try {
    const info = await rpc.invoke<DocumentInfo>("doc_open", { path });
    const tab: Tab = {
      kind: editor ? "pluginCustom" : "doc",
      doc: info.id,
      path: info.path,
      name: baseName(info.path),
      text: info.text,
      sentText: info.text,
      savedText: info.text,
      version: info.version,
      language: languageFor(info.path) === "text" ? info.language || "text" : languageFor(info.path),
      encoding: info.encoding || "UTF-8",
      lineEnding: info.lineEnding || "LF",
      readOnly: info.readOnly,
      dirty: false,
      task: null,
      pluginId: editor?.pluginId ?? null,
      pluginView: editor?.id ?? null,
      pluginLayout: editor?.layout ?? null,
    };
    tabs.set([...tabs(), tab]);
    if (splitMode() !== "none") {
      const pane = activePane();
      const group = editorGroups()[pane];
      const key = tabKey(tab);
      editorGroups.set({
        ...editorGroups(),
        [pane]: {
          ...group,
          keys: group.keys.includes(key) ? group.keys : [...group.keys, key],
          activeKey: key,
        },
      });
    }
    activeIndex.set(tabs().length - 1);
    postFileOpened(tab.path);
  } catch (error) {
    showNotice(`Cannot open ${baseName(path)}: ${errorText(error)}`);
  } finally {
    busy.set("");
  }
}

// --- overlays, dialogs and editor panels ------------------------------------

export type PluginOverlayDecl = {
  pluginId: string;
  id: string;
  web: string;
  width: number;
  height: number;
  anchor: string;
  when?: string | null;
  interactive: boolean;
};

type OverlayDecl = Partial<{
  id: string;
  web: string;
  width: number;
  height: number;
  anchor: string;
  when: string;
  interactive: boolean;
}>;

definePluginPoint<PluginOverlayDecl>({
  point: "overlays",
  parse: (raw, item) => {
    const decl = raw as OverlayDecl | null;
    if (!decl?.id || !decl.web || typeof decl.width !== "number" || typeof decl.height !== "number") return null;
    return {
      pluginId: item.pluginId,
      id: decl.id,
      web: decl.web,
      width: decl.width,
      height: decl.height,
      anchor: decl.anchor ?? "bottom-right",
      when: decl.when ?? null,
      interactive: decl.interactive ?? true,
    };
  },
});

export type PluginDialogDecl = {
  pluginId: string;
  id: string;
  title: string;
  web: string;
  width: number;
  height: number;
};

type DialogDecl = Partial<{
  id: string;
  title: string;
  web: string;
  width: number;
  height: number;
}>;

definePluginPoint<PluginDialogDecl>({
  point: "dialogs",
  parse: (raw, item) => {
    const decl = raw as DialogDecl | null;
    if (!decl?.id || !decl.title || !decl.web || typeof decl.width !== "number" || typeof decl.height !== "number") {
      return null;
    }
    return {
      pluginId: item.pluginId,
      id: decl.id,
      title: decl.title,
      web: decl.web,
      width: decl.width,
      height: decl.height,
    };
  },
});

export type PluginEditorPanelDecl = {
  pluginId: string;
  id: string;
  web: string;
  width: number;
  when?: string | null;
};

type EditorPanelDecl = Partial<{
  id: string;
  web: string;
  width: number;
  when: string;
}>;

definePluginPoint<PluginEditorPanelDecl>({
  point: "editorPanels",
  parse: (raw, item) => {
    const decl = raw as EditorPanelDecl | null;
    if (!decl?.id || !decl.web || typeof decl.width !== "number") return null;
    return {
      pluginId: item.pluginId,
      id: decl.id,
      web: decl.web,
      width: decl.width,
      when: decl.when ?? null,
    };
  },
});

/** Overlays whose `when` holds, in declaration order. */
export function pluginOverlays(): PluginOverlayDecl[] {
  pluginPointRevision();
  return pluginPointValues<PluginOverlayDecl>("overlays").filter((decl) => whenMatches(decl.when));
}

export function pluginDialogs(): PluginDialogDecl[] {
  pluginPointRevision();
  return pluginPointValues<PluginDialogDecl>("dialogs");
}

/** Editor panels whose `when` holds; the caller checks `editor.read`. */
export function pluginEditorPanels(): PluginEditorPanelDecl[] {
  pluginPointRevision();
  return pluginPointValues<PluginEditorPanelDecl>("editorPanels").filter((decl) => whenMatches(decl.when));
}

// --- themes -----------------------------------------------------------------

export type PluginTheme = { pluginId: string; id: string; name: string };

type ThemeDecl = Partial<{ id: string; name: string }>;

definePluginPoint<PluginTheme>({
  point: "themes",
  parse: (raw, item) => {
    const decl = raw as ThemeDecl | null;
    if (!decl?.id || !decl.name) return null;
    return { pluginId: item.pluginId, id: decl.id, name: decl.name };
  },
});

export function pluginThemes(pluginId: string): PluginTheme[] {
  return pluginPointValues<PluginTheme>("themes").filter((theme) => theme.pluginId === pluginId);
}
