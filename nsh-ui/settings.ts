// Workbench settings: a focused subset of the host's settings model that the
// nsh workbench can actually apply (editor/terminal typography and layout).
// The host keeps the values; this module mirrors the supported ones into
// signals that the Editor and Terminal render from.
import { signal, windowSize } from "nsh";
import { rpc } from "./rpc";

export type WorkbenchPrefs = {
  editorFontFamily: string;
  editorFontSize: number;
  editorLineHeight: number;
  editorTabSize: number;
  editorSoftWrap: boolean;
  editorShowWhitespace: boolean;
  editorShowLineNumbers: boolean;
  editorShowBlame: boolean;
  editorInsertSpaces: boolean;
  terminalUseEditorFont: boolean;
  terminalFontFamily: string;
  terminalFontSize: number;
  terminalLineHeight: number;
  theme: string;
};

export const DEFAULT_PREFS: WorkbenchPrefs = {
  editorFontFamily: "JetBrains Mono",
  editorFontSize: 13,
  editorLineHeight: 20,
  editorTabSize: 4,
  editorSoftWrap: false,
  editorShowWhitespace: false,
  editorShowLineNumbers: true,
  editorShowBlame: false,
  editorInsertSpaces: true,
  terminalUseEditorFont: false,
  terminalFontFamily: "JetBrains Mono",
  terminalFontSize: 12,
  terminalLineHeight: 17,
  theme: "dark",
};

export type SettingsScope = "global" | "project";
export type SettingsCategory = "appearance" | "editor" | "languages" | "plugins" | "terminal" | "keymap" | "server" | "about";

export const prefs = signal<WorkbenchPrefs>({ ...DEFAULT_PREFS });
export const settingsOpen = signal(false);
export const settingsCategory = signal<SettingsCategory>("editor");
export const settingsScope = signal<SettingsScope>("global");
export const settingsDraft = signal<WorkbenchPrefs>({ ...DEFAULT_PREFS });
export const settingsOriginal = signal<WorkbenchPrefs>({ ...DEFAULT_PREFS });
export const settingsLoading = signal(false);
export const settingsSaving = signal(false);
export const settingsError = signal("");
export const settingsStatus = signal("");
export type SettingsConfirm =
  | { kind: "close" }
  | { kind: "scope"; scope: SettingsScope };
export const settingsConfirm = signal<SettingsConfirm | null>(null);

type BackendSettings = {
  appearance?: { theme?: string; uiFontSize?: number | null };
  editor?: {
    fontFamily?: string;
    fontSize?: number | null;
    lineHeight?: number | null;
    tabSize?: number;
    softWrap?: boolean;
    showWhitespace?: boolean;
    showLineNumbers?: boolean;
    showBlame?: boolean;
    insertSpaces?: boolean;
  };
  terminal?: {
    useEditorFont?: boolean;
    fontFamily?: string;
    fontSize?: number | null;
    lineHeight?: number | null;
  };
};

function numberOr(value: unknown, fallback: number): number {
  return typeof value === "number" && Number.isFinite(value) ? value : fallback;
}

function textOr(value: unknown, fallback: string): string {
  return typeof value === "string" && value.trim() ? value : fallback;
}

/** The host may store a CSS stack; the nsh editor measures one family. */
export function fontFamilyName(value: string): string {
  const first = value.split(",")[0]?.trim().replace(/^["']|["']$/g, "") ?? "";
  return first || "JetBrains Mono";
}

export function extractPrefs(settings: BackendSettings | null | undefined): WorkbenchPrefs {
  const editor = settings?.editor ?? {};
  const terminal = settings?.terminal ?? {};
  const terminalFontSize = numberOr(terminal.fontSize, DEFAULT_PREFS.terminalFontSize);
  return {
    editorFontFamily: fontFamilyName(textOr(editor.fontFamily, DEFAULT_PREFS.editorFontFamily)),
    editorFontSize: numberOr(editor.fontSize, DEFAULT_PREFS.editorFontSize),
    editorLineHeight: numberOr(editor.lineHeight, DEFAULT_PREFS.editorLineHeight),
    editorTabSize: numberOr(editor.tabSize, DEFAULT_PREFS.editorTabSize),
    editorSoftWrap: editor.softWrap ?? DEFAULT_PREFS.editorSoftWrap,
    editorShowWhitespace: editor.showWhitespace ?? DEFAULT_PREFS.editorShowWhitespace,
    editorShowLineNumbers: editor.showLineNumbers ?? DEFAULT_PREFS.editorShowLineNumbers,
    editorShowBlame: editor.showBlame ?? DEFAULT_PREFS.editorShowBlame,
    editorInsertSpaces: editor.insertSpaces ?? DEFAULT_PREFS.editorInsertSpaces,
    terminalUseEditorFont: terminal.useEditorFont ?? DEFAULT_PREFS.terminalUseEditorFont,
    terminalFontFamily: fontFamilyName(textOr(terminal.fontFamily, DEFAULT_PREFS.terminalFontFamily)),
    terminalFontSize,
    // The host stores a multiple of the cell height; nsh wants points.
    terminalLineHeight: Math.round(terminalFontSize * 1.3),
    theme: textOr(settings?.appearance?.theme, "dark"),
  };
}

function applyPrefs(next: WorkbenchPrefs): void {
  prefs.set(next);
}

/** Immediate Editor › Soft wrap toggle, persisted in the host settings. */
export async function setEditorSoftWrap(value: boolean): Promise<void> {
  applyPrefs({ ...prefs(), editorSoftWrap: value });
  try {
    const latest = await rpc.invoke<BackendSettings>("settings_set", {
      scope: "global",
      key: "editor.softWrap",
      value: JSON.stringify(value),
    });
    applyPrefs(extractPrefs(latest));
  } catch {
    // The editor still follows the in-memory choice.
  }
}

/** Immediate Editor › Git blame toggle, persisted in the host settings. */
export async function setEditorShowBlame(value: boolean): Promise<void> {
  applyPrefs({ ...prefs(), editorShowBlame: value });
  try {
    await rpc.invoke("settings_set", {
      scope: "global",
      key: "editor.showBlame",
      value: JSON.stringify(value),
    });
  } catch {
    // The editor still follows the in-memory choice.
  }
}

function readScope(scope: SettingsScope): Promise<BackendSettings> {
  return rpc.invoke<BackendSettings>(scope === "global" ? "settings_get_global" : "settings_get");
}

export async function loadWorkbenchSettings(): Promise<void> {
  try {
    applyPrefs(extractPrefs(await rpc.invoke<BackendSettings>("settings_get")));
  } catch {
    // Settings are optional for the workbench to start.
  }
}

export async function openSettings(category?: SettingsCategory): Promise<void> {
  // Phone layout keeps the editor/Git/Agents surface; the settings tree is a
  // desktop dialog and is not exposed on mobile.
  if (windowSize().width < 760) return;
  const wasOpen = settingsOpen();
  settingsOpen.set(true);
  settingsCategory.set(category ?? (wasOpen ? settingsCategory() : "editor"));
  settingsConfirm.set(null);
  settingsError.set("");
  settingsStatus.set("");
  await loadSettings(settingsScope());
}

export function closeSettings(): void {
  if (settingsSaving()) return;
  settingsConfirm.set(null);
  settingsOpen.set(false);
}

/** The X, Cancel, Escape and the backdrop go through this: an edited draft
 *  asks before it is thrown away. */
export function requestCloseSettings(): void {
  if (!settingsOpen() || settingsSaving()) return;
  if (settingsDirty()) {
    settingsConfirm.set({ kind: "close" });
    return;
  }
  closeSettings();
}

export function requestScope(scope: SettingsScope): void {
  if (scope === settingsScope() || settingsSaving() || settingsLoading()) return;
  if (settingsDirty()) {
    settingsConfirm.set({ kind: "scope", scope });
    return;
  }
  void switchScope(scope);
}

export function confirmSettingsDiscard(): void {
  const pending = settingsConfirm();
  settingsConfirm.set(null);
  if (!pending) return;
  if (pending.kind === "close") {
    closeSettings();
    return;
  }
  void loadSettings(pending.scope);
}

export function cancelSettingsDiscard(): void {
  settingsConfirm.set(null);
}

export async function loadSettings(scope: SettingsScope = settingsScope()): Promise<void> {
  settingsScope.set(scope);
  settingsLoading.set(true);
  settingsError.set("");
  settingsStatus.set("");
  try {
    const next = extractPrefs(await readScope(scope));
    settingsOriginal.set(next);
    settingsDraft.set({ ...next });
  } catch (error) {
    settingsError.set(error instanceof Error ? error.message : String(error));
  } finally {
    settingsLoading.set(false);
  }
}

export async function switchScope(scope: SettingsScope): Promise<void> {
  if (scope === settingsScope() || settingsSaving()) return;
  await loadSettings(scope);
}

export function settingsDirty(): boolean {
  return JSON.stringify(settingsDraft()) !== JSON.stringify(settingsOriginal());
}

export function updateDraft(patch: Partial<WorkbenchPrefs>): void {
  settingsDraft.set({ ...settingsDraft(), ...patch });
  settingsStatus.set("");
  settingsError.set("");
}

export function resetDraft(): void {
  const theme = settingsDraft().theme;
  settingsDraft.set({ ...DEFAULT_PREFS, theme });
  settingsStatus.set("");
  settingsError.set("");
}

function changesFromDraft(): { key: string; value: string }[] {
  const next = settingsDraft();
  const old = settingsOriginal();
  const changes: { key: string; value: string }[] = [];
  const add = (key: string, nextValue: unknown, oldValue: unknown) => {
    if (nextValue === oldValue) return;
    changes.push({ key, value: JSON.stringify(nextValue) });
  };
  add("editor.fontFamily", next.editorFontFamily, old.editorFontFamily);
  add("editor.fontSize", next.editorFontSize, old.editorFontSize);
  add("editor.lineHeight", next.editorLineHeight, old.editorLineHeight);
  add("editor.tabSize", next.editorTabSize, old.editorTabSize);
  add("editor.softWrap", next.editorSoftWrap, old.editorSoftWrap);
  add("editor.showWhitespace", next.editorShowWhitespace, old.editorShowWhitespace);
  add("editor.showLineNumbers", next.editorShowLineNumbers, old.editorShowLineNumbers);
  add("editor.showBlame", next.editorShowBlame, old.editorShowBlame);
  add("editor.insertSpaces", next.editorInsertSpaces, old.editorInsertSpaces);
  add("terminal.useEditorFont", next.terminalUseEditorFont, old.terminalUseEditorFont);
  add("terminal.fontFamily", next.terminalFontFamily, old.terminalFontFamily);
  add("terminal.fontSize", next.terminalFontSize, old.terminalFontSize);
  return changes;
}

/** Writes the supported keys one by one; the host returns the effective
 *  settings after each write, so the final response is the new truth. */
export async function applySettings(): Promise<boolean> {
  if (settingsSaving()) return false;
  const changes = changesFromDraft();
  if (changes.length === 0) return true;
  settingsSaving.set(true);
  settingsError.set("");
  settingsStatus.set("");
  try {
    let latest: BackendSettings | null = null;
    for (const change of changes) {
      latest = await rpc.invoke<BackendSettings>("settings_set", {
        scope: settingsScope(),
        key: change.key,
        value: change.value,
      });
    }
    const next = extractPrefs(latest);
    settingsOriginal.set(next);
    settingsDraft.set({ ...next });
    applyPrefs(next);
    settingsStatus.set("Settings applied");
    return true;
  } catch (error) {
    settingsError.set(error instanceof Error ? error.message : String(error));
    return false;
  } finally {
    settingsSaving.set(false);
  }
}
