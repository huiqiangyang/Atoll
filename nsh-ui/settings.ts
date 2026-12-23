// Workbench settings: a focused subset of the host's settings model that the
// nsh workbench can actually apply (editor/terminal typography and layout).
// The host keeps the values; this module mirrors the supported ones into
// signals that the Editor and Terminal render from.
import { signal, windowSize } from "nsh";
import { type FontSettings, DEFAULT_FONT_SETTINGS, fontFamilyName, setFontSettings } from "./fonts";
import { applyDocumentTheme } from "./theme";
import { rpc } from "./rpc";

export type WorkbenchPrefs = {
  /** Appearance › Use custom font: the interface font the whole workbench uses. */
  useCustomFont: boolean;
  uiFontFamily: string;
  uiFontFallback: string;
  uiFontSize: number;
  editorFontFamily: string;
  editorFontSize: number;
  editorLineHeight: number;
  editorTabSize: number;
  editorSoftWrap: boolean;
  editorShowWhitespace: boolean;
  editorShowLineNumbers: boolean;
  editorShowBlame: boolean;
  editorInsertSpaces: boolean;
  editorFontFallback: string;
  /** Agents › Chat font: the conversation's prose family, size and fallback. */
  chatUseUiFont: boolean;
  chatFontFamily: string;
  chatFontFallback: string;
  chatFontSize: number;
  /** Agents › Code font: code inside the conversation. */
  codeUseDefaultFont: boolean;
  chatCodeFontFamily: string;
  chatCodeFontFallback: string;
  chatCodeFontSize: number;
  terminalUseEditorFont: boolean;
  terminalFontFamily: string;
  terminalFontSize: number;
  terminalLineHeight: number;
  terminalFontFallback: string;
  theme: string;
};

export const DEFAULT_PREFS: WorkbenchPrefs = {
  useCustomFont: DEFAULT_FONT_SETTINGS.useCustomFont,
  uiFontFamily: DEFAULT_FONT_SETTINGS.uiFontFamily,
  uiFontFallback: DEFAULT_FONT_SETTINGS.uiFontFallback,
  uiFontSize: DEFAULT_FONT_SETTINGS.uiFontSize,
  editorFontFamily: DEFAULT_FONT_SETTINGS.codeFontFamily,
  editorFontSize: 13,
  editorLineHeight: 20,
  editorTabSize: 4,
  editorSoftWrap: false,
  editorShowWhitespace: false,
  editorShowLineNumbers: true,
  editorShowBlame: false,
  editorInsertSpaces: true,
  editorFontFallback: DEFAULT_FONT_SETTINGS.codeFontFallback,
  chatUseUiFont: DEFAULT_FONT_SETTINGS.chatUseUiFont,
  chatFontFamily: DEFAULT_FONT_SETTINGS.chatFontFamily,
  chatFontFallback: DEFAULT_FONT_SETTINGS.chatFontFallback,
  chatFontSize: DEFAULT_FONT_SETTINGS.chatFontSize,
  codeUseDefaultFont: DEFAULT_FONT_SETTINGS.codeUseDefaultFont,
  chatCodeFontFamily: DEFAULT_FONT_SETTINGS.chatCodeFontFamily,
  chatCodeFontFallback: DEFAULT_FONT_SETTINGS.chatCodeFontFallback,
  chatCodeFontSize: DEFAULT_FONT_SETTINGS.chatCodeFontSize,
  terminalUseEditorFont: DEFAULT_FONT_SETTINGS.terminalUseEditorFont,
  terminalFontFamily: DEFAULT_FONT_SETTINGS.terminalFontFamily,
  terminalFontSize: 12,
  terminalLineHeight: 17,
  terminalFontFallback: DEFAULT_FONT_SETTINGS.terminalFontFallback,
  theme: "dark",
};

export type SettingsScope = "global" | "project";
export type SettingsCategory = "appearance" | "editor" | "agents" | "languages" | "plugins" | "terminal" | "keymap" | "server" | "about";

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
  appearance?: {
    theme?: string;
    uiFontSize?: number | null;
    useCustomFont?: boolean;
    uiFontFamily?: string;
    uiFontFallback?: string;
  };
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
    fallbackFont?: string;
  };
  terminal?: {
    useEditorFont?: boolean;
    fontFamily?: string;
    fontSize?: number | null;
    lineHeight?: number | null;
    fallbackFontFamily?: string;
  };
  agents?: {
    chatUseUiFont?: boolean;
    chatFontFamily?: string;
    chatFontFallback?: string;
    chatFontSize?: number | null;
    codeUseDefaultFont?: boolean;
    codeFontFamily?: string;
    codeFontFallback?: string;
    codeFontSize?: number | null;
  };
};

function numberOr(value: unknown, fallback: number): number {
  return typeof value === "number" && Number.isFinite(value) ? value : fallback;
}

function textOr(value: unknown, fallback: string): string {
  return typeof value === "string" && value.trim() ? value : fallback;
}

/** The font settings every surface reads: the interface font, the code font, the
 *  chat fonts and the terminal font, each with its fallback. */
export function extractFontSettings(settings: BackendSettings | null | undefined): FontSettings {
  const appearance = settings?.appearance ?? {};
  const editor = settings?.editor ?? {};
  const terminal = settings?.terminal ?? {};
  const agents = settings?.agents ?? {};
  const size = appearance.uiFontSize;
  return {
    useCustomFont: appearance.useCustomFont ?? DEFAULT_FONT_SETTINGS.useCustomFont,
    uiFontFamily: fontFamilyName(textOr(appearance.uiFontFamily, DEFAULT_FONT_SETTINGS.uiFontFamily)),
    uiFontFallback: fontFamilyName(textOr(appearance.uiFontFallback, "")),
    uiFontSize: typeof size === "number" && Number.isFinite(size) && size > 0 ? size : DEFAULT_FONT_SETTINGS.uiFontSize,
    codeFontFamily: fontFamilyName(textOr(editor.fontFamily, DEFAULT_FONT_SETTINGS.codeFontFamily)),
    codeFontFallback: fontFamilyName(textOr(editor.fallbackFont, "")),
    chatUseUiFont: agents.chatUseUiFont ?? DEFAULT_FONT_SETTINGS.chatUseUiFont,
    chatFontFamily: fontFamilyName(textOr(agents.chatFontFamily, DEFAULT_FONT_SETTINGS.chatFontFamily)),
    chatFontFallback: fontFamilyName(textOr(agents.chatFontFallback, "")),
    chatFontSize: numberOr(agents.chatFontSize, DEFAULT_FONT_SETTINGS.chatFontSize),
    codeUseDefaultFont: agents.codeUseDefaultFont ?? DEFAULT_FONT_SETTINGS.codeUseDefaultFont,
    chatCodeFontFamily: fontFamilyName(textOr(agents.codeFontFamily, DEFAULT_FONT_SETTINGS.chatCodeFontFamily)),
    chatCodeFontFallback: fontFamilyName(textOr(agents.codeFontFallback, "")),
    chatCodeFontSize: numberOr(agents.codeFontSize, DEFAULT_FONT_SETTINGS.chatCodeFontSize),
    terminalUseEditorFont: terminal.useEditorFont ?? DEFAULT_FONT_SETTINGS.terminalUseEditorFont,
    terminalFontFamily: fontFamilyName(textOr(terminal.fontFamily, DEFAULT_FONT_SETTINGS.terminalFontFamily)),
    terminalFontFallback: fontFamilyName(textOr(terminal.fallbackFontFamily, "")),
  };
}

export function extractPrefs(settings: BackendSettings | null | undefined): WorkbenchPrefs {
  const editor = settings?.editor ?? {};
  const terminal = settings?.terminal ?? {};
  // The families and sizes come from one place so the prefs the editor and the
  // terminal render from can never drift from the stacks every other surface
  // reads.
  const fonts = extractFontSettings(settings);
  const terminalFontSize = numberOr(terminal.fontSize, DEFAULT_PREFS.terminalFontSize);
  // The host stores the terminal row height as a multiple of the cell height;
  // nsh wants points. A missing or unusable multiple keeps the old default.
  const lineHeight = numberOr(terminal.lineHeight, 0);
  return {
    useCustomFont: fonts.useCustomFont,
    uiFontFamily: fonts.uiFontFamily,
    uiFontFallback: fonts.uiFontFallback,
    uiFontSize: fonts.uiFontSize,
    editorFontFamily: fonts.codeFontFamily,
    editorFontSize: numberOr(editor.fontSize, DEFAULT_PREFS.editorFontSize),
    editorLineHeight: numberOr(editor.lineHeight, DEFAULT_PREFS.editorLineHeight),
    editorTabSize: numberOr(editor.tabSize, DEFAULT_PREFS.editorTabSize),
    editorSoftWrap: editor.softWrap ?? DEFAULT_PREFS.editorSoftWrap,
    editorShowWhitespace: editor.showWhitespace ?? DEFAULT_PREFS.editorShowWhitespace,
    editorShowLineNumbers: editor.showLineNumbers ?? DEFAULT_PREFS.editorShowLineNumbers,
    editorShowBlame: editor.showBlame ?? DEFAULT_PREFS.editorShowBlame,
    editorInsertSpaces: editor.insertSpaces ?? DEFAULT_PREFS.editorInsertSpaces,
    editorFontFallback: fonts.codeFontFallback,
    chatUseUiFont: fonts.chatUseUiFont,
    chatFontFamily: fonts.chatFontFamily,
    chatFontFallback: fonts.chatFontFallback,
    chatFontSize: fonts.chatFontSize,
    codeUseDefaultFont: fonts.codeUseDefaultFont,
    chatCodeFontFamily: fonts.chatCodeFontFamily,
    chatCodeFontFallback: fonts.chatCodeFontFallback,
    chatCodeFontSize: fonts.chatCodeFontSize,
    terminalUseEditorFont: fonts.terminalUseEditorFont,
    terminalFontFamily: fonts.terminalFontFamily,
    terminalFontSize,
    terminalLineHeight: Math.round(terminalFontSize * (lineHeight > 0 ? lineHeight : 1.3)),
    terminalFontFallback: fonts.terminalFontFallback,
    theme: textOr(settings?.appearance?.theme, "dark"),
  };
}

/** The host's settings as of the last read or write: the fonts are re-derived
 *  from these whenever a pref changes on its own. */
let lastSettings: BackendSettings | null = null;

/** Publishes the host's settings: the workbench prefs and the font signal that
 *  every surface — including the ones that never read `prefs()` — renders from. */
function applyPrefs(next: WorkbenchPrefs, settings?: BackendSettings | null): void {
  if (settings !== undefined) lastSettings = settings;
  prefs.set(next);
  setFontSettings(extractFontSettings(lastSettings));
  // The document's own font follows the interface font setting.
  applyDocumentTheme();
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
    applyPrefs(extractPrefs(latest), latest);
  } catch {
    // The editor still follows the in-memory choice.
  }
}

/** The interface font size the steppers may choose: the range the desktop
 *  Settings dialog offers, so a phone and a desktop agree on the bounds. */
export const UI_FONT_SIZE_MIN = 10;
export const UI_FONT_SIZE_MAX = 24;

/** Clamps a font size into that range. */
export function clampUiFontSize(value: number): number {
  if (!Number.isFinite(value)) return DEFAULT_PREFS.uiFontSize;
  return Math.min(UI_FONT_SIZE_MAX, Math.max(UI_FONT_SIZE_MIN, Math.round(value)));
}

/** Immediate Appearance › Interface font size, persisted in the host settings.
 *  The phone settings screen has no Apply button, so this writes at once. */
export async function setUiFontSize(value: number): Promise<void> {
  const size = clampUiFontSize(value);
  if (size === prefs().uiFontSize) return;
  applyPrefs({ ...prefs(), uiFontSize: size });
  try {
    const latest = await rpc.invoke<BackendSettings>("settings_set", {
      scope: "global",
      key: "appearance.uiFontSize",
      value: JSON.stringify(size),
    });
    applyPrefs(extractPrefs(latest), latest);
  } catch {
    // The window still follows the in-memory choice.
  }
}

/** Immediate Editor › Git blame toggle, persisted in the host settings. */
export async function setEditorShowBlame(value: boolean): Promise<void> {
  applyPrefs({ ...prefs(), editorShowBlame: value });
  try {
    const latest = await rpc.invoke<BackendSettings>("settings_set", {
      scope: "global",
      key: "editor.showBlame",
      value: JSON.stringify(value),
    });
    applyPrefs(extractPrefs(latest), latest);
  } catch {
    // The editor still follows the in-memory choice.
  }
}

function readScope(scope: SettingsScope): Promise<BackendSettings> {
  return rpc.invoke<BackendSettings>(scope === "global" ? "settings_get_global" : "settings_get");
}

export async function loadWorkbenchSettings(): Promise<void> {
  try {
    const settings = await rpc.invoke<BackendSettings>("settings_get");
    applyPrefs(extractPrefs(settings), settings);
  } catch {
    // Settings are optional for the workbench to start; the bundled fonts stand in.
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
  add("editor.fallbackFont", next.editorFontFallback, old.editorFontFallback);
  add("agents.chatUseUiFont", next.chatUseUiFont, old.chatUseUiFont);
  add("agents.chatFontFamily", next.chatFontFamily, old.chatFontFamily);
  add("agents.chatFontFallback", next.chatFontFallback, old.chatFontFallback);
  add("agents.chatFontSize", next.chatFontSize, old.chatFontSize);
  add("agents.codeUseDefaultFont", next.codeUseDefaultFont, old.codeUseDefaultFont);
  add("agents.codeFontFamily", next.chatCodeFontFamily, old.chatCodeFontFamily);
  add("agents.codeFontFallback", next.chatCodeFontFallback, old.chatCodeFontFallback);
  add("agents.codeFontSize", next.chatCodeFontSize, old.chatCodeFontSize);
  add("appearance.useCustomFont", next.useCustomFont, old.useCustomFont);
  add("appearance.uiFontFamily", next.uiFontFamily, old.uiFontFamily);
  add("appearance.uiFontFallback", next.uiFontFallback, old.uiFontFallback);
  add("appearance.uiFontSize", next.uiFontSize, old.uiFontSize);
  add("terminal.useEditorFont", next.terminalUseEditorFont, old.terminalUseEditorFont);
  add("terminal.fontFamily", next.terminalFontFamily, old.terminalFontFamily);
  add("terminal.fontSize", next.terminalFontSize, old.terminalFontSize);
  add("terminal.fallbackFontFamily", next.terminalFontFallback, old.terminalFontFallback);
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
    // Pass the settings the host returned: the fonts are derived from them, and
    // without this the interface would keep the family it had before the write.
    applyPrefs(next, latest);
    settingsStatus.set("Settings applied");
    return true;
  } catch (error) {
    settingsError.set(error instanceof Error ? error.message : String(error));
    return false;
  } finally {
    settingsSaving.set(false);
  }
}
