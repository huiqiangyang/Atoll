// One action registry for everything the user can invoke: built-in workbench
// commands and plugin commands. Find Action, the keymap bindings, Settings ›
// Keymap and plugin command metadata all read this registry.
import { computed, effect, keymap, signal } from "nsh";
import type { CommandItem } from "nsh/base";
import { isMacKeymap, keymapPreset, shortcutKeys, shortcutLabel } from "./keymap-preset";
import { postActionPerformed, type PluginActionSource } from "./plugin-events";

export type ActionSource = "builtin" | "plugin";

/** One keymap entry of an action. `key` is in nsh notation before the active
 *  preset maps `mod` to Command or Control. */
export type ActionKeyBinding = {
  key: string;
  /** The macOS preset uses this instead of `key`, when given. */
  macKey?: string;
  /** Take the shortcut from the focused component too. */
  overFocused?: boolean;
  /** Extra condition for this binding, such as a plugin's Escape clause. */
  when?: () => boolean;
};

export type ActionDefinition = {
  id: string;
  title: string;
  /** Group in Find Action and Settings › Keymap (a plugin command's category). */
  group: string;
  source: ActionSource;
  /** The plugin that contributed the command, for plugin actions. */
  pluginId?: string;
  bindings?: ActionKeyBinding[];
  /** Focus-bound commands (editing) are not installed globally. */
  bind?: boolean;
  /** A non-keymap gesture, such as Double Shift. */
  hint?: string;
  keywords?: string[];
  /** The shared action `when` predicate: a false result keeps it from running. */
  when?: () => boolean;
  run: () => void;
};

export type PluginActionBinding = {
  actionId: string;
  binding: ActionKeyBinding;
};

const builtins = new Map<string, ActionDefinition>();
const pluginActions = new Map<string, ActionDefinition>();
const pluginBindings = new Map<string, ActionKeyBinding[]>();
const registry = signal<ActionDefinition[]>([]);

function compose(action: ActionDefinition): ActionDefinition {
  const extra = pluginBindings.get(action.id);
  if (!extra?.length) return action;
  return { ...action, bindings: [...(action.bindings ?? []), ...extra] };
}

function publish(): void {
  registry.set([...builtins.values(), ...pluginActions.values()].map(compose));
}

/** Registers the workbench's own actions; returns a disposer for tests and hot reloads. */
export function registerBuiltinActions(definitions: readonly ActionDefinition[]): () => void {
  const added: ActionDefinition[] = [];
  for (const definition of definitions) {
    const action = { ...definition, source: "builtin" as const };
    builtins.set(action.id, action);
    added.push(action);
  }
  publish();
  return () => {
    for (const action of added) {
      if (builtins.get(action.id) !== action) continue;
      builtins.delete(action.id);
    }
    publish();
  };
}

/** Replaces every plugin-contributed action, preserving the host snapshot order. */
export function registerPluginActions(definitions: readonly ActionDefinition[]): void {
  pluginActions.clear();
  for (const definition of definitions) {
    const action = { ...definition, source: "plugin" as const };
    pluginActions.set(action.id, action);
  }
  publish();
}

/** Replaces the keymaps that plugin declarations add to their commands. */
export function setPluginKeybindings(bindings: readonly PluginActionBinding[]): void {
  pluginBindings.clear();
  for (const { actionId, binding } of bindings) {
    const entries = pluginBindings.get(actionId);
    if (entries) entries.push(binding);
    else pluginBindings.set(actionId, [binding]);
  }
  publish();
}

/** Every registered action, in Find Action order (built-ins, then plugins). */
export function allActions(): readonly ActionDefinition[] {
  return registry();
}

export function actionById(id: string): ActionDefinition | undefined {
  return registry().find((action) => action.id === id);
}

function allows(action: ActionDefinition, binding?: ActionKeyBinding): boolean {
  try {
    return (!action.when || action.when()) && (!binding?.when || binding.when());
  } catch {
    // A broken context predicate keeps the action from running rather than
    // letting a stale keymap or palette row throw.
    return false;
  }
}

function perform(action: ActionDefinition, source: PluginActionSource, binding?: ActionKeyBinding): void {
  action.run();
  const shortcut = binding ? shortcutLabel(actionBindingKey(binding)) : action.bindings?.[0]
    ? shortcutLabel(actionBindingKey(action.bindings[0]))
    : null;
  postActionPerformed(action.id, action.title, source, shortcut);
}

/** Runs an action if its `when` context (and keymap clause) allows it. */
export function runAction(id: string, source: PluginActionSource = "menu"): boolean {
  const action = actionById(id);
  if (!action || !allows(action)) return false;
  perform(action, source);
  return true;
}

/** The `key` for the active macOS / Windows preset. */
export function actionBindingKey(binding: ActionKeyBinding): string {
  return isMacKeymap() && binding.macKey ? binding.macKey : binding.key;
}

/** The primary shortcut as Find Action stores it (the preset-independent key). */
export function actionShortcut(action: ActionDefinition): string | undefined {
  return action.bindings?.[0]?.key;
}

/** The shortcut and alternates for the active macOS / Windows preset. */
export function actionShortcutLabel(action: ActionDefinition): string {
  const labels = (action.bindings ?? []).map((binding) => shortcutLabel(actionBindingKey(binding)));
  return labels.length > 0 ? labels.join(" / ") : action.hint ?? "";
}

export const actionGroups = computed(() => {
  const order: string[] = [];
  const groups = new Map<string, ActionDefinition[]>();
  for (const action of registry()) {
    let rows = groups.get(action.group);
    if (!rows) {
      rows = [];
      groups.set(action.group, rows);
      order.push(action.group);
    }
    rows.push(action);
  }
  const known = ["File", "Navigate", "Editing", "View", "Tool Windows", "Git", "Agents"].filter((group) =>
    groups.has(group),
  );
  const extra = order.filter((group) => !known.includes(group));
  return [...known, ...extra].map((title) => ({ title, rows: groups.get(title)! }));
});

/** Find Action rows, from the same registry as the keymap and Settings. */
export function actionPaletteItems(query: string, group?: string): CommandItem[] {
  const needle = query.trim().toLowerCase();
  return registry()
    .filter((action) => {
      if (!needle) return true;
      const haystack = `${action.title} ${action.group} ${(action.keywords ?? []).join(" ")}`.toLowerCase();
      return haystack.includes(needle);
    })
    .map((action) => ({
      id: `command:${action.id}`,
      label: action.title,
      group: group ?? action.group,
      shortcut: actionShortcut(action) ?? null,
    }));
}

let keymapsInstalled = false;
let keymapDisposers: Array<() => void> = [];

/**
 * Binds every action through one installer, so built-in and plugin shortcuts
 * share precedence (`overFocused`) and context (`when`) handling. Invalid or
 * platform-reserved keys are skipped instead of failing the whole keymap.
 */
function bindActionKeymaps(): void {
  for (const dispose of keymapDisposers) dispose();
  keymapDisposers = [];
  for (const action of registry()) {
    if (action.bind === false) continue;
    for (const binding of action.bindings ?? []) {
      const run = () => {
        if (allows(action, binding)) perform(action, "keyboard", binding);
      };
      try {
        keymapDisposers.push(
          keymap.bind(shortcutKeys(actionBindingKey(binding)), run, {
            when: "always",
            overFocused: binding.overFocused,
          }),
        );
      } catch {
        // A platform-reserved or malformed shortcut is skipped.
      }
    }
  }
}

/** Installs the reactive keymap: rebinds when actions or the preset change. */
export function installActionKeymaps(): void {
  if (keymapsInstalled) return;
  keymapsInstalled = true;
  effect(() => {
    keymapPreset();
    registry();
    bindActionKeymaps();
  });
}

/** Rebinds the current actions, e.g. after a plugin keymap refresh. */
export function refreshActionKeymaps(): void {
  if (keymapsInstalled) bindActionKeymaps();
}
