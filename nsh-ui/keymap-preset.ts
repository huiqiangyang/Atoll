// The keymap can follow the running OS or be pinned to the macOS / Windows
// defaults. Labels and actual bindings both read this, so switching is real,
// not just a different caption.
import { Storage, platform, signal } from "nsh";

export type KeymapPreset = "auto" | "mac" | "windows";

const STORAGE_KEY = "atoll.nsh.keymap.v1";
export const keymapPreset = signal<KeymapPreset>("auto");

/** A browser on a Mac reports `os: "web"`; its `mod` still means Command. */
function isMacHost(): boolean {
  if (platform.os === "macos") return true;
  if (platform.os !== "web") return false;
  const navigator = (globalThis as { navigator?: { platform?: string; userAgent?: string } }).navigator;
  return /Mac|iPhone|iPad|iPod/.test(navigator?.platform || navigator?.userAgent || "");
}

export function isMacKeymap(): boolean {
  const preset = keymapPreset();
  return preset === "mac" || (preset === "auto" && isMacHost());
}

export function keymapPresetLabel(): string {
  if (keymapPreset() === "mac") return "macOS";
  if (keymapPreset() === "windows") return "Windows / Linux";
  return isMacHost() ? "Auto (macOS)" : "Auto (Windows / Linux)";
}

/** `mod` means Command on a Mac keymap and Control elsewhere. An explicit
 *  `ctrl` stays Control, for IDEA's Mac keys such as Ctrl+G. */
export function shortcutKeys(shortcut: string): string {
  const mac = isMacKeymap();
  return shortcut
    .split("+")
    .map((part) => {
      if (part === "mod") return mac ? "cmd" : "ctrl";
      if (part === "cmd") return mac ? "cmd" : "ctrl";
      return part;
    })
    .join("+");
}

function keyName(key: string): string {
  if (/^f\d{1,2}$/.test(key)) return key.toUpperCase();
  const names: Record<string, string> = {
    insert: "Insert",
    delete: "Delete",
    backspace: "Backspace",
    escape: "Esc",
    space: "Space",
    enter: "Enter",
    tab: "Tab",
    up: "Up",
    down: "Down",
    left: "Left",
    right: "Right",
    home: "Home",
    end: "End",
    pageup: "PageUp",
    pagedown: "PageDown",
    plus: "+",
    minus: "-",
  };
  return names[key] ?? (key.length === 1 ? key.toUpperCase() : key);
}

export function shortcutLabel(shortcut: string): string {
  const parts = shortcutKeys(shortcut).split("+");
  if (isMacKeymap()) {
    return parts
      .map((part) => {
        if (part === "cmd") return "⌘";
        if (part === "ctrl") return "⌃";
        if (part === "alt") return "⌥";
        if (part === "shift") return "⇧";
        return keyName(part);
      })
      .join("");
  }
  return parts
    .map((part) => {
      if (part === "ctrl") return "Ctrl";
      if (part === "alt") return "Alt";
      if (part === "shift") return "Shift";
      if (part === "cmd") return "Win";
      return keyName(part);
    })
    .join("+");
}

let loaded = false;

export async function loadKeymapPreset(): Promise<void> {
  if (loaded) return;
  loaded = true;
  try {
    const raw = await Storage.getItem(STORAGE_KEY);
    if (raw === "mac" || raw === "windows" || raw === "auto") keymapPreset.set(raw);
  } catch {
    // Auto is a safe default when storage is unavailable.
  }
}

export async function setKeymapPreset(preset: KeymapPreset): Promise<void> {
  keymapPreset.set(preset);
  try {
    await Storage.setItem(STORAGE_KEY, preset);
  } catch {
    // Keep the in-memory choice even if it cannot be persisted.
  }
}
