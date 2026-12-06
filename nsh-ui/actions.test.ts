import { signal } from "nsh";
import { test, expect } from "nsh/test";
import {
  actionById,
  actionGroups,
  actionPaletteItems,
  actionShortcutLabel,
  registerBuiltinActions,
  registerPluginActions,
  runAction,
  setPluginKeybindings,
} from "./actions";
import { keymapPreset } from "./keymap-preset";
import "./plugin-contributions";
import { clearPluginContributions, syncPluginContributions } from "./plugin-points";

test("built-in actions expose group, Find Action rows and preset labels", () => {
  const dispose = registerBuiltinActions([
    {
      id: "test.save",
      title: "Test Save",
      group: "File",
      source: "builtin",
      bindings: [{ key: "mod+s", macKey: "mod+shift+s" }],
      keywords: ["write"],
      run: () => {},
    },
    {
      id: "test.everywhere",
      title: "Test Search Everywhere",
      group: "Navigate",
      source: "builtin",
      hint: "Double Shift",
      run: () => {},
    },
  ]);
  try {
    expect(actionById("test.save")?.title).toBe("Test Save");
    expect(actionGroups().filter((group) => group.title === "File")[0]?.rows.some((row) => row.id === "test.save")).toBe(true);

    const rows = actionPaletteItems("write");
    expect(rows.length).toBe(1);
    expect(rows[0]?.id).toBe("command:test.save");
    expect(rows[0]?.label).toBe("Test Save");
    expect(rows[0]?.shortcut).toBe("mod+s");

    keymapPreset.set("windows");
    expect(actionShortcutLabel(actionById("test.save")!)).toBe("Ctrl+S");
    keymapPreset.set("mac");
    expect(actionShortcutLabel(actionById("test.save")!)).toBe("⌘⇧S");
    expect(actionShortcutLabel(actionById("test.everywhere")!)).toBe("Double Shift");
  } finally {
    dispose();
    keymapPreset.set("auto");
  }
});

test("plugin actions replace as one snapshot, honor when and merge keymaps", () => {
  const available = signal(false);
  let runs = 0;
  registerPluginActions([
    {
      id: "plugin:acme:count",
      title: "Count Words",
      group: "Word Tools",
      source: "plugin",
      pluginId: "acme",
      keywords: ["acme"],
      when: () => available(),
      run: () => {
        runs++;
      },
    },
  ]);
  try {
    expect(actionById("plugin:acme:count")?.source).toBe("plugin");
    expect(runAction("plugin:acme:count")).toBe(false);
    expect(runs).toBe(0);

    available.set(true);
    expect(runAction("plugin:acme:count")).toBe(true);
    expect(runs).toBe(1);

    setPluginKeybindings([
      {
        actionId: "plugin:acme:count",
        binding: { key: "ctrl+alt+c", macKey: "mod+alt+c", overFocused: true },
      },
    ]);
    const action = actionById("plugin:acme:count")!;
    expect(action.bindings?.length).toBe(1);
    keymapPreset.set("windows");
    expect(actionShortcutLabel(action)).toBe("Ctrl+Alt+C");
    keymapPreset.set("mac");
    expect(actionShortcutLabel(action)).toBe("⌘⌥C");

    registerPluginActions([
      {
        id: "plugin:acme:other",
        title: "Other",
        group: "Word Tools",
        source: "plugin",
        pluginId: "acme",
        run: () => {},
      },
    ]);
    expect(actionById("plugin:acme:count")).toBeUndefined();
    expect(actionById("plugin:acme:other")?.title).toBe("Other");
  } finally {
    registerPluginActions([]);
    setPluginKeybindings([]);
    keymapPreset.set("auto");
  }
});

test("plugin command and keymap contributions land in the same registry", () => {
  syncPluginContributions(
    [
      {
        pluginId: "acme",
        point: "commands",
        key: "count",
        decl: { id: "count", title: "Count Words", category: "Word Tools", when: "editorFocus" },
      },
      {
        pluginId: "acme",
        point: "keymaps",
        key: "Escape",
        decl: { command: "count", key: "Escape", when: "editorFocus" },
      },
    ],
    [{ id: "acme", name: "Acme" }],
  );
  try {
    const action = actionById("plugin:acme:count");
    expect(action?.title).toBe("Count Words");
    expect(action?.group).toBe("Word Tools");
    expect(action?.source).toBe("plugin");
    expect(action?.pluginId).toBe("acme");
    expect(action?.bindings?.length).toBe(1);
    expect(action?.bindings?.[0]?.key).toBe("escape");
    expect(runAction("plugin:acme:count")).toBe(false);
  } finally {
    clearPluginContributions();
  }
});
