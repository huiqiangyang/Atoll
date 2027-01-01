// The workbench's built-in actions. They live in the same registry as plugin
// commands, so Find Action, the keymap and Settings › Keymap stay in step.
import {
  installActionKeymaps,
  registerBuiltinActions,
  type ActionDefinition,
  type ActionKeyBinding,
} from "./actions";
import {
  activeIndex,
  activePane,
  activeTab,
  editorRuntime,
  newEntryKind,
  newEntryName,
  newEntryOpen,
  openAgentHomeTab,
  openPalette,
  project,
  saveActive,
  saveAll,
  selectedDir,
  focusPane,
  moveTabToPane,
  openInOppositePane,
  splitEditor,
  splitMode,
  unsplitEditor,
  showNotice,
  welcome,
} from "./workbench";
import { saveToolLayout, showTool, slotVisible } from "./tools";
import { openSettings } from "./settings";
import { openTaskCenter } from "./task-center";
import { push } from "./git";
import { findUsagesCommand, formatDocument, optimizeImports, requestCodeActions, requestRename } from "./lsp-refactor";
import { gotoImplementations } from "./lsp-nav";
import { findCallHierarchy, findTypeHierarchy } from "./call-hierarchy";
import { openReplaceInFiles } from "./replace";
import { closeSurface } from "./close-surface";
import { EDITING_BINDINGS, runEditing } from "./editing";
import { checkForUpdates } from "./updates";
import { reconnectNow } from "./reconnect";

type BuiltinOptions = {
  keys?: string;
  macKeys?: string;
  alternate?: string;
  macAlternate?: string;
  extras?: string[];
  /** Focus-bound commands (editing) are not installed globally. */
  bind?: boolean;
  /** Take the shortcut (or its alternate) from the focused component too. */
  overFocused?: boolean;
  alternateOverFocused?: boolean;
  /** A non-keymap gesture, such as Double Shift. */
  hint?: string;
  keywords?: string[];
};

function bindings(options: BuiltinOptions): ActionKeyBinding[] | undefined {
  const rows: ActionKeyBinding[] = [];
  if (options.keys) {
    rows.push({ key: options.keys, macKey: options.macKeys, overFocused: options.overFocused ?? true });
  }
  if (options.alternate) {
    rows.push({
      key: options.alternate,
      macKey: options.macAlternate,
      overFocused: options.alternateOverFocused ?? true,
    });
  }
  for (const extra of options.extras ?? []) rows.push({ key: extra, overFocused: true });
  return rows.length > 0 ? rows : undefined;
}

function builtin(
  id: string,
  title: string,
  group: string,
  run: () => void,
  options: BuiltinOptions = {},
): ActionDefinition {
  return {
    id,
    title,
    group,
    source: "builtin",
    run,
    bindings: bindings(options),
    bind: options.bind,
    hint: options.hint,
    keywords: options.keywords,
  };
}

function startNewFile(): void {
  if (!project()) {
    showNotice("Open a project first");
    return;
  }
  selectedDir.set(selectedDir() ?? project()!.root);
  newEntryKind.set("file");
  newEntryName.set("");
  newEntryOpen.set(true);
}

function hideAllToolWindows(): void {
  slotVisible.set({ ...slotVisible(), left: false, right: false, bottom: false });
  void saveToolLayout();
}

export const BUILTIN_ACTIONS: ActionDefinition[] = [
  builtin("file.save", "Save", "File", () => void saveActive(), { keys: "mod+s" }),
  builtin("file.saveAll", "Save All", "File", () => void saveAll(), { keys: "mod+shift+s" }),
  builtin("file.openProject", "Open Project…", "File", () => welcome.set(true), {
    keys: "mod+o",
    macKeys: "alt+shift+o",
  }),
  builtin("file.newFile", "New File…", "File", startNewFile, { keys: "alt+insert", macKeys: "mod+n" }),
  builtin("file.settings", "Settings…", "File", () => void openSettings(), {
    keys: "mod+alt+s",
    alternate: "mod+,",
    macKeys: "mod+,",
    macAlternate: "mod+alt+s",
  }),
  builtin("file.languageServers", "Language Servers…", "File", () => void openSettings("languages")),
  builtin("file.plugins", "Plugins…", "File", () => void openSettings("plugins")),
  builtin("file.closeTab", "Close", "File", closeSurface, {
    keys: "mod+w",
    alternate: "mod+f4",
    alternateOverFocused: true,
    extras: ["alt+w"],
    overFocused: true,
  }),
  builtin("nav.searchEverywhere", "Search Everywhere", "Navigate", () => openPalette("everywhere"), {
    hint: "Double Shift",
  }),
  builtin("nav.goToFile", "Go to File…", "Navigate", () => openPalette("files"), {
    keys: "mod+shift+n",
    macKeys: "mod+shift+o",
  }),
  builtin("nav.classes", "Go to Class…", "Navigate", () => openPalette("classes"), {
    keys: "ctrl+n",
    macKeys: "mod+o",
  }),
  builtin("nav.symbols", "Go to Symbol…", "Navigate", () => openPalette("symbols"), {
    keys: "ctrl+alt+shift+n",
    macKeys: "mod+alt+o",
  }),
  builtin("nav.line", "Go to Line…", "Navigate", () => openPalette("line"), { keys: "ctrl+g", macKeys: "mod+l" }),
  builtin("nav.replaceInFiles", "Replace in Files…", "Editing", () => openReplaceInFiles(), {
    keys: "mod+shift+r",
  }),
  builtin("nav.recent", "Recent Files", "Navigate", () => openPalette("recent"), { keys: "mod+e" }),
  builtin("nav.findInFiles", "Find in Files…", "Navigate", () => openPalette("text"), { keys: "mod+shift+f" }),
  builtin("nav.findAction", "Find Action…", "Navigate", () => openPalette("actions"), { keys: "mod+shift+a" }),
  builtin("nav.declaration", "Go to Declaration", "Navigate", () => {
    if (activeTab()?.kind === "doc") editorRuntime.ref?.run("goToDefinition");
  }, { keys: "mod+b" }),
  builtin("edit.codeActions", "Show Context Actions", "Editing", () => void requestCodeActions(), {
    keys: "alt+enter",
    overFocused: true,
  }),
  builtin("edit.rename", "Rename Symbol…", "Editing", () => void requestRename(), {
    keys: "shift+f6",
    overFocused: true,
  }),
  builtin("edit.reformat", "Reformat Code", "Editing", () => void formatDocument(), {
    keys: "mod+alt+l",
    overFocused: true,
  }),
  builtin("edit.optimizeImports", "Optimize Imports", "Editing", () => void optimizeImports(), {
    keys: "mod+alt+o",
    overFocused: true,
  }),
  builtin("edit.findUsages", "Find Usages", "Editing", findUsagesCommand, {
    keys: "alt+f7",
    overFocused: true,
  }),
  builtin("edit.gotoImplementation", "Go to Implementation(s)", "Editing", () => void gotoImplementations(), {
    keys: "mod+alt+b",
    overFocused: true,
  }),
  builtin("edit.callHierarchy", "Show Call Hierarchy", "Editing", () => void findCallHierarchy(), {
    keys: "ctrl+alt+h",
    overFocused: true,
  }),
  builtin("edit.typeHierarchy", "Show Type Hierarchy", "Editing", () => void findTypeHierarchy(), {
    keys: "ctrl+h",
    overFocused: true,
  }),
  ...EDITING_BINDINGS.map((binding) =>
    builtin(`edit.${binding.command}`, binding.label, "Editing", () => runEditing(binding.command), {
      keys: binding.key,
      alternate: binding.alternate,
      macKeys: binding.macKey,
      macAlternate: binding.macAlternate,
      bind: false,
    }),
  ),
  builtin("view.splitRight", "Split Right", "View", () => splitEditor("right")),
  builtin("view.splitDown", "Split Down", "View", () => splitEditor("down")),
  builtin("view.splitMoveRight", "Split and Move Right", "View", () => moveTabToPane(activeIndex(), "secondary")),
  builtin("view.splitMoveDown", "Split and Move Down", "View", () =>
    moveTabToPane(activeIndex(), "secondary", "down"),
  ),
  builtin("view.moveOpposite", "Move to Opposite Group", "View", () =>
    moveTabToPane(activeIndex(), activePane() === "primary" ? "secondary" : "primary"),
  ),
  builtin("view.openOpposite", "Open in Opposite Group", "View", () =>
    openInOppositePane(activeIndex(), activePane()),
  ),
  builtin("view.nextSplitter", "Goto Next Splitter", "View", () => {
    if (splitMode() !== "none") focusPane(activePane() === "primary" ? "secondary" : "primary");
  }),
  builtin("view.previousSplitter", "Goto Previous Splitter", "View", () => {
    if (splitMode() !== "none") focusPane(activePane() === "primary" ? "secondary" : "primary");
  }),
  builtin("view.unsplit", "Unsplit", "View", unsplitEditor),
  builtin("view.project", "Project Tool Window", "Tool Windows", () => showTool("project"), {
    keys: "alt+1",
    macKeys: "mod+1",
  }),
  builtin("view.git", "Git Tool Window", "Tool Windows", () => showTool("git"), { keys: "alt+9", macKeys: "mod+9" }),
  builtin("view.terminal", "Terminal Tool Window", "Tool Windows", () => showTool("terminal"), {
    keys: "alt+f12",
  }),
  builtin("view.problems", "Problems Tool Window", "Tool Windows", () => showTool("problems"), {
    keys: "alt+6",
    macKeys: "mod+6",
  }),
  builtin("view.pluginViews", "Plugin Views", "Tool Windows", () => showTool("pluginView")),
  builtin("view.taskCenter", "Task Center", "View", openTaskCenter, {
    keywords: ["tasks", "progress", "background"],
  }),
  builtin("view.hideAll", "Hide All Tool Windows", "Tool Windows", hideAllToolWindows, {
    keys: "mod+shift+f12",
    macKeys: "mod+shift+f12",
  }),
  builtin("git.commit", "Commit…", "Git", () => showTool("git"), { keys: "mod+k" }),
  builtin("git.push", "Push", "Git", () => void push(), { keys: "mod+shift+k" }),
  builtin("git.history", "Git History", "Git", () => showTool("history")),
  builtin("agents.new", "New Agent Task", "Agents", openAgentHomeTab, { keys: "mod+alt+a" }),
  builtin("agents.show", "Agents Tool Window", "Agents", () => showTool("agents")),
  builtin("connection.reconnect", "Reconnect to Server", "Server", () => void reconnectNow({ force: true }), {
    keywords: ["server", "socket", "disconnect", "offline", "retry"],
  }),
  builtin("updates.check", "Check for Updates…", "Updates", checkForUpdates),
];

let installed = false;

/** Registers Find Action / Settings / keymaps from the one action registry. */
export function installCommands(): void {
  if (installed) return;
  installed = true;
  registerBuiltinActions(BUILTIN_ACTIONS);
  installActionKeymaps();
}
