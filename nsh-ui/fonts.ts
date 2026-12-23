// The workbench's fonts: one source of truth for every family and size it
// renders. Settings write here; the editor, the terminal, the agent chat, the
// plugin frames and all the chrome read from here, so one setting reaches
// every surface instead of only the ones that happen to read `prefs()`.
//
// Importing a bundled font registers it before the first frame on every target
// (web and native); its default export is the family name to use.
import { signal } from "nsh";
import inter from "./assets/fonts/inter.woff2";
import jetbrainsMono from "./assets/fonts/jetbrains-mono.woff2";

/** The bundled families: what a surface uses until a setting names another. */
export const UI_FONT = inter;
export const MONO_FONT = jetbrainsMono;

/** The size every interface metric in `theme.ts` is designed at. */
export const UI_FONT_SIZE = 13;

/** The generic tails every stack ends with, so a family that is missing on this
 *  machine still resolves to something readable. */
export const UI_GENERIC = "system-ui, -apple-system, \"Segoe UI\", \"PingFang SC\", sans-serif";
export const MONO_GENERIC = "ui-monospace, Menlo, Consolas, monospace";

export type FontSettings = {
  /** Appearance › Use custom font: `false` keeps the bundled interface font. */
  useCustomFont: boolean;
  uiFontFamily: string;
  /** Characters the interface font lacks. */
  uiFontFallback: string;
  /** Appearance › Font size: scales every interface text size. */
  uiFontSize: number;
  /** Editor › Font family: the code font of the editor and of every monospaced value. */
  codeFontFamily: string;
  /** Editor › Fallback font. */
  codeFontFallback: string;
  /** Agents › Chat font: `chatUseUiFont` keeps the chat on the interface font. */
  chatUseUiFont: boolean;
  chatFontFamily: string;
  chatFontFallback: string;
  chatFontSize: number;
  /** Agents › Code font: `codeUseDefaultFont` keeps chat code on the code font. */
  codeUseDefaultFont: boolean;
  chatCodeFontFamily: string;
  chatCodeFontFallback: string;
  chatCodeFontSize: number;
  /** Tools › Terminal: `terminalUseEditorFont` keeps cells on the code font. */
  terminalUseEditorFont: boolean;
  terminalFontFamily: string;
  terminalFontFallback: string;
};

export const DEFAULT_FONT_SETTINGS: FontSettings = {
  useCustomFont: false,
  uiFontFamily: UI_FONT,
  uiFontFallback: "",
  uiFontSize: UI_FONT_SIZE,
  codeFontFamily: MONO_FONT,
  codeFontFallback: "",
  chatUseUiFont: true,
  chatFontFamily: UI_FONT,
  chatFontFallback: "",
  chatFontSize: UI_FONT_SIZE,
  codeUseDefaultFont: true,
  chatCodeFontFamily: MONO_FONT,
  chatCodeFontFallback: "",
  chatCodeFontSize: UI_FONT_SIZE,
  terminalUseEditorFont: true,
  terminalFontFamily: MONO_FONT,
  terminalFontFallback: "",
};

export const fontSettings = signal<FontSettings>({ ...DEFAULT_FONT_SETTINGS });

/** Applies the host's font settings; every reader follows on the next frame. */
export function setFontSettings(next: FontSettings): void {
  fontSettings.set({ ...next });
}

/** The host may store a CSS stack; the editor measures one family. */
export function fontFamilyName(value: string): string {
  const first = value.split(",")[0]?.trim().replace(/^["']|["']$/g, "") ?? "";
  return first.trim();
}

/** Quotes a family the CSS way when it holds spaces or punctuation. */
function cssFamily(name: string): string {
  const trimmed = name.trim();
  if (!trimmed) return "";
  return /^[-A-Za-z_][-A-Za-z0-9_]*$/.test(trimmed) ? trimmed : `"${trimmed.replace(/"/g, "")}"`;
}

/** One font-family stack: the family, its fallback, then the generic tail. */
function stack(family: string, fallback: string, generic: string): string {
  const names = [...new Set([cssFamily(family), cssFamily(fallback)])].filter((name) => name !== "");
  return [...names, generic].join(", ");
}

/** The interface font: the custom family when Appearance asks for one. */
export function uiFontStack(): string {
  const settings = fontSettings();
  if (!settings.useCustomFont) return stack(UI_FONT, settings.uiFontFallback, UI_GENERIC);
  return stack(settings.uiFontFamily || UI_FONT, settings.uiFontFallback, UI_GENERIC);
}

/** The code font: diffs, blame, hashes, paths and every other monospaced value. */
export function codeFontStack(): string {
  const settings = fontSettings();
  return stack(settings.codeFontFamily || MONO_FONT, settings.codeFontFallback, MONO_GENERIC);
}

/** Agent chat text: the interface font unless Agents names another. */
export function chatFontStack(): string {
  const settings = fontSettings();
  if (settings.chatUseUiFont) return uiFontStack();
  return stack(settings.chatFontFamily || UI_FONT, settings.chatFontFallback, UI_GENERIC);
}

/** Code inside the agent chat: the code font unless Agents names another. */
export function chatCodeFontStack(): string {
  const settings = fontSettings();
  if (settings.codeUseDefaultFont) return codeFontStack();
  return stack(settings.chatCodeFontFamily || MONO_FONT, settings.chatCodeFontFallback, MONO_GENERIC);
}

/** Terminal cells: the code font when Tools › Terminal inherits it. */
export function terminalFontStack(): string {
  const settings = fontSettings();
  if (settings.terminalUseEditorFont) return codeFontStack();
  return stack(settings.terminalFontFamily || MONO_FONT, settings.terminalFontFallback, MONO_GENERIC);
}

/** The interface font size a reader may trust; never zero or negative. */
export function uiFontSize(): number {
  const size = fontSettings().uiFontSize;
  return Number.isFinite(size) && size > 0 ? size : UI_FONT_SIZE;
}

/**
 * A size for text a person *reads*, scaled by the interface font size.
 *
 * Not every number in a style is reading text. Leave these alone and keep the
 * literal, because scaling them would break something other than legibility:
 *
 * - a size that already has its own setting — the editor (`editor.fontSize`),
 *   the terminal (`terminal.fontSize`), the conversation (`chatFs`,
 *   `chatCodeFs`). Scaling those by the interface size as well double-scales.
 * - text bound to another surface's geometry — the native Git blame gutter is
 *   positioned by the editor's measured row boxes, so its annotations follow the
 *   editor's rows, not the interface's font.
 * - a glyph standing in for an icon (`⑂`, `●`, `×`, `+`, `−`). It sits beside
 *   SVG icons at a fixed size; growing only the glyph desynchronises them.
 * - a size derived from another measurement, such as the initials inside an
 *   avatar whose box is `size` pixels.
 *
 * When a scaled size lives in a box with a fixed height or width, scale the box
 * too (`fs(19)` next to `fontSize: fs(9)`), or the larger text clips.
 */
export function fs(points: number): number {
  return scaled(points, uiFontSize());
}

/** Scales a design size to a font size of its own. */
function scaled(points: number, size: number): number {
  const trusted = Number.isFinite(size) && size > 0 ? size : UI_FONT_SIZE;
  return Math.max(1, Math.round((points * trusted) / UI_FONT_SIZE));
}

/** The conversation's text size: its own setting, or the interface font's when
 *  Agents › Chat follows the interface font. */
export function chatFontSize(): number {
  const settings = fontSettings();
  return settings.chatUseUiFont ? uiFontSize() : settings.chatFontSize;
}

/** A text size in the conversation's prose font. */
export function chatFs(points: number): number {
  return scaled(points, chatFontSize());
}

/**
 * The size code in a conversation is drawn at. Unlike the prose, this is always
 * its own setting: `codeUseDefaultFont` only decides the family.
 */
export function chatCodeFontSize(): number {
  return fontSettings().chatCodeFontSize;
}

/** A text size in the conversation's code font. */
export function chatCodeFs(points: number): number {
  return scaled(points, chatCodeFontSize());
}
