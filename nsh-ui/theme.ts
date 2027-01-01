// Islands Dark and Islands Light tokens preserved from the original UI.
// `T` is a proxy over the active theme, so a component that reads a token
// during render follows the theme switch.
import { Storage, setColorScheme, signal } from "nsh";
import { codeFontStack, fs, MONO_FONT, MONO_GENERIC, uiFontStack, UI_FONT, UI_GENERIC } from "./fonts";

// The text-size scaler, re-exported so a surface can import it with the tokens.
export { fs };

export type ThemeMode = "dark" | "light";
export type Theme = {
  frame: string;
  island: string;
  elev: string;
  popup: string;
  hover: string;
  selected: string;
  selectedStrong: string;
  selectedMuted: string;
  userBubbleBg: string;
  userBubbleBorder: string;
  stripeHover: string;
  stripeSelected: string;
  tabSelected: string;
  tabSelectedInactive: string;
  tabHover: string;
  editor: string;
  editorActive: string;
  editorSelection: string;
  editorSelectionInactive: string;
  border: string;
  borderStrong: string;
  fg: string;
  fgStrong: string;
  muted: string;
  subtle: string;
  faint: string;
  gutter: string;
  controlOff: string;
  accent: string;
  link: string;
  success: string;
  danger: string;
  warning: string;
  info: string;
  onAccent: string;
  onDanger: string;
  dangerSurface: string;
  dangerBorder: string;
  scrim: string;
  chipBg: string;
  iconFilter: string;
  indentGuide: string;
  indentGuideActive: string;
  caret: string;
  ruler: string;
  vcsModified: string;
  vcsAdded: string;
  vcsDeleted: string;
  vcsUntracked: string;
  vcsIgnored: string;
  vcsConflict: string;
  gutterModified: string;
  gutterAdded: string;
  gutterDeleted: string;
  editorFg: string;
  lineNumber: string;
  lineNumberActive: string;
  searchMatchBg: string;
  searchMatchCurrentBg: string;
  matchedBraceBg: string;
  foldPlaceholderFg: string;
  whitespaceFg: string;
  unusedFg: string;
  deprecatedFg: string;
  diagnosticError: string;
  diagnosticWarning: string;
  inlayFg: string;
  inlayBg: string;
  // Syntax (the editor scheme's --syn-* tokens).
  syntaxKeyword: string;
  syntaxString: string;
  syntaxComment: string;
  syntaxCommentStyle: string;
  syntaxDocComment: string;
  syntaxDocCommentTag: string;
  syntaxDocCommentTagEffect: string;
  syntaxDocCommentTagValue: string;
  syntaxDocMarkup: string;
  syntaxDocMarkupBg: string;
  syntaxDocstring: string;
  syntaxAnnotation: string;
  syntaxDecorator: string;
  syntaxNumber: string;
  syntaxType: string;
  syntaxOperator: string;
  syntaxVariable: string;
  syntaxGlobal: string;
  syntaxNamespace: string;
  syntaxParameter: string;
  syntaxProperty: string;
  syntaxConstant: string;
  syntaxFunction: string;
  syntaxFunctionCall: string;
  syntaxBuiltin: string;
  syntaxSelf: string;
  syntaxKeywordArgument: string;
  syntaxPredefined: string;
  syntaxEscape: string;
  syntaxRegexp: string;
  syntaxTag: string;
  syntaxAttribute: string;
  syntaxTodo: string;
  syntaxLink: string;
  syntaxMarkupHeading: string;
  syntaxMarkupCode: string;
  syntaxInvalid: string;
  syntaxInlineValue: string;
  syntaxShellCommand: string;
  syntaxRainbow1: string;
  syntaxRainbow2: string;
  syntaxRainbow3: string;
  syntaxRainbow4: string;
  syntaxRainbow5: string;
  syntaxBracket1: string;
  syntaxBracket2: string;
  syntaxBracket3: string;
  syntaxBracket4: string;
  syntaxBracket5: string;
  // Editor surfaces and decorations beyond the basic palette.
  editorGutter: string;
  editorGutterBorder: string;
  editorSelectionFg: string;
  searchResultBg: string;
  searchMatchFg: string;
  matchedTagBg: string;
  matchedBraceWeight: string;
  foldPlaceholderBg: string;
  foldMarkerFg: string;
  breakpointLineBg: string;
  identifierUnderCaretBg: string;
  identifierUnderCaretWriteBg: string;
  identifierUnderCaretFg: string;
  identifierUnderCaretWriteFg: string;
  completionMatchFg: string;
  weakWarningFg: string;
  bulbFg: string;
  typoWave: string;
  errorDecoration: string;
  warningDecoration: string;
  warningBackground: string;
  // Window controls, tooltips, scrollbars, links and diff extras.
  trafficCloseBorder: string;
  trafficClosePressed: string;
  trafficGlyph: string;
  trafficOff: string;
  trafficOffBorder: string;
  tooltipBg: string;
  tooltipFg: string;
  tooltipBorder: string;
  tooltipShadow: string;
  stripeTooltipBg: string;
  stripeTooltipFg: string;
  stripeTooltipBorder: string;
  stripeTooltipShadow: string;
  scrollbarThumb: string;
  scrollbarThumbHover: string;
  linkHover: string;
  diffConflictStripe: string;
  diffBlankBg: string;
  diffModifiedBg: string;
  diffModifiedStrong: string;
  diffAddBg: string;
  diffAddStrong: string;
  diffAddText: string;
  diffAddSign: string;
  diffDelBg: string;
  diffDelStrong: string;
  diffDelText: string;
  diffDelSign: string;
  diffHunkBg: string;
  diffHunkBorder: string;
  diffSeparator: string;
  shadowPopup: string;
  shadowMenu: string;
  shadowDialog: string;
  shadowTooltip: string;
  trafficClose: string;
  terminalAnsiBlack: string;
  terminalAnsiRed: string;
  terminalAnsiGreen: string;
  terminalAnsiYellow: string;
  terminalAnsiBlue: string;
  terminalAnsiMagenta: string;
  terminalAnsiCyan: string;
  terminalAnsiWhite: string;
  terminalAnsiBrightBlack: string;
  terminalAnsiBrightRed: string;
  terminalAnsiBrightGreen: string;
  terminalAnsiBrightYellow: string;
  terminalAnsiBrightBlue: string;
  terminalAnsiBrightMagenta: string;
  terminalAnsiBrightCyan: string;
  terminalAnsiBrightWhite: string;
  ui: string;
  mono: string;
};

const DARK: Theme = {
  frame: "#26282c",
  island: "#191a1c",
  elev: "#212326",
  popup: "#26282c",
  hover: "#2e2f30",
  selected: "#2a4371",
  selectedStrong: "#2e4d89",
  selectedMuted: "#b4c5e2",
  userBubbleBg: "#1e2736",
  userBubbleBorder: "#2d3c54",
  stripeHover: "rgba(255, 255, 255, 0.09)",
  stripeSelected: "rgba(255, 255, 255, 0.16)",
  tabSelected: "#233558",
  tabSelectedInactive: "#26282c",
  tabHover: "rgba(255, 255, 255, 0.09)",
  editor: "#191a1c",
  editorActive: "#1f2024",
  editorSelection: "#214283",
  editorSelectionInactive: "#1d3460",
  border: "#26282c",
  borderStrong: "#40434a",
  fg: "#d1d3d9",
  fgStrong: "#dfe1e5",
  muted: "#9fa2a8",
  subtle: "#8c8f95",
  faint: "#5f6269",
  gutter: "#4b5059",
  controlOff: "#5f6269",
  accent: "#3871e1",
  link: "#71a1fe",
  success: "#6db083",
  danger: "#f57e84",
  warning: "#d59637",
  info: "#548af7",
  onAccent: "#ffffff",
  onDanger: "#241012",
  dangerSurface: "#332225",
  dangerBorder: "#5a3438",
  scrim: "rgba(10, 11, 13, 0.56)",
  chipBg: "rgba(255, 255, 255, 0.06)",
  iconFilter: "none",
  indentGuide: "#2a2c31",
  indentGuideActive: "#4e5157",
  caret: "#a8c7fa",
  ruler: "#2a2c31",
  vcsModified: "#70aeff",
  vcsAdded: "#73bd79",
  vcsDeleted: "#6f737a",
  vcsUntracked: "#e88f89",
  vcsIgnored: "#d69a6b",
  vcsConflict: "#de6a66",
  gutterModified: "#375fad",
  gutterAdded: "#549159",
  gutterDeleted: "#868a91",
  editorFg: "#bcbec4",
  lineNumber: "#4b5059",
  lineNumberActive: "#a1a3ab",
  searchMatchBg: "#114957",
  searchMatchCurrentBg: "#165e70",
  matchedBraceBg: "#43454a",
  foldPlaceholderFg: "#868991",
  whitespaceFg: "#6f737a",
  unusedFg: "#6f737a",
  deprecatedFg: "#8c8f95",
  diagnosticError: "#fa6675",
  diagnosticWarning: "#f2c55c",
  inlayFg: "#868a91",
  inlayBg: "#393b40",
  diffBlankBg: "rgba(255, 255, 255, 0.012)",
  diffModifiedBg: "#385570",
  diffModifiedStrong: "#43698d",
  diffAddBg: "rgba(63, 185, 80, 0.16)",
  diffAddStrong: "rgba(63, 185, 80, 0.38)",
  diffAddText: "#b7f0b1",
  diffAddSign: "#7ee787",
  diffDelBg: "rgba(248, 81, 73, 0.16)",
  diffDelStrong: "rgba(248, 81, 73, 0.38)",
  diffDelText: "#ffc4c0",
  diffDelSign: "#f28b82",
  diffHunkBg: "rgba(56, 113, 225, 0.10)",
  diffHunkBorder: "rgba(56, 113, 225, 0.22)",
  diffSeparator: "#73767c",
  shadowPopup: "0 6px 20px rgba(0,0,0,0.45)",
  shadowMenu: "0 14px 44px rgba(0,0,0,0.5)",
  shadowDialog: "0 24px 70px rgba(0,0,0,0.55)",
  shadowTooltip: "0 12px 32px rgba(0,0,0,0.45)",
  trafficClose: "#c42b1c",
  terminalAnsiBlack: "#000000",
  terminalAnsiRed: "#f27481",
  terminalAnsiGreen: "#6bcc62",
  terminalAnsiYellow: "#e0ce70",
  terminalAnsiBlue: "#5594fa",
  terminalAnsiMagenta: "#c092fa",
  terminalAnsiCyan: "#47ccbd",
  terminalAnsiWhite: "#ced0d6",
  terminalAnsiBrightBlack: "#4e5157",
  terminalAnsiBrightRed: "#ff6b7a",
  terminalAnsiBrightGreen: "#67ff59",
  terminalAnsiBrightYellow: "#ffec1a",
  terminalAnsiBrightBlue: "#3399ff",
  terminalAnsiBrightMagenta: "#d970ff",
  terminalAnsiBrightCyan: "#40ffe9",
  terminalAnsiBrightWhite: "#ffffff",
  syntaxKeyword: "#cf8e6d",
  syntaxString: "#6aab73",
  syntaxComment: "#7a7e85",
  syntaxCommentStyle: "normal",
  syntaxDocComment: "#5f826b",
  syntaxDocCommentTag: "#67a37c",
  syntaxDocCommentTagEffect: "none",
  syntaxDocCommentTagValue: "#abadb3",
  syntaxDocMarkup: "#68a67e",
  syntaxDocMarkupBg: "transparent",
  syntaxDocstring: "#5f826b",
  syntaxAnnotation: "#b3ae60",
  syntaxDecorator: "#b3ae60",
  syntaxNumber: "#2aacb8",
  syntaxType: "#bcbec4",
  syntaxOperator: "#bcbec4",
  syntaxVariable: "#bcbec4",
  syntaxGlobal: "#bcbec4",
  syntaxNamespace: "#bcbec4",
  syntaxParameter: "#bcbec4",
  syntaxProperty: "#c77dbb",
  syntaxConstant: "#c77dbb",
  syntaxFunction: "#56a8f5",
  syntaxFunctionCall: "#bcbec4",
  syntaxBuiltin: "#8888c6",
  syntaxSelf: "#94558d",
  syntaxKeywordArgument: "#aa4926",
  syntaxPredefined: "#b200b2",
  syntaxEscape: "#cf8e6d",
  syntaxRegexp: "#42c3d4",
  syntaxTag: "#d5b778",
  syntaxAttribute: "#bcbec4",
  syntaxTodo: "#8bb33d",
  syntaxLink: "#548af7",
  syntaxMarkupHeading: "#cf8e6d",
  syntaxMarkupCode: "#6aab73",
  syntaxInvalid: "#f75464",
  syntaxInlineValue: "#868a91",
  syntaxShellCommand: "#c57633",
  syntaxRainbow1: "#6fafbd",
  syntaxRainbow2: "#d79b6e",
  syntaxRainbow3: "#9fbf6b",
  syntaxRainbow4: "#c98bc6",
  syntaxRainbow5: "#8e9cf0",
  syntaxBracket1: "#e8c25b",
  syntaxBracket2: "#d78bd6",
  syntaxBracket3: "#4ea7f0",
  syntaxBracket4: "#6fc28b",
  syntaxBracket5: "#e5906f",
  editorGutter: "#191a1c",
  editorGutterBorder: "#26282c",
  editorSelectionFg: "inherit",
  searchResultBg: "#2d543f",
  searchMatchFg: "#191a1c",
  matchedTagBg: "#3f4045",
  matchedBraceWeight: "700",
  foldPlaceholderBg: "#393b40",
  foldMarkerFg: "#6f737a",
  breakpointLineBg: "#3b2425",
  identifierUnderCaretBg: "#373b39",
  identifierUnderCaretWriteBg: "#402f33",
  identifierUnderCaretFg: "inherit",
  identifierUnderCaretWriteFg: "inherit",
  completionMatchFg: "#538af9",
  weakWarningFg: "#6f737a",
  bulbFg: "#f2c55c",
  typoWave: "#59a869",
  errorDecoration: "underline wavy #fa6675",
  warningDecoration: "underline wavy #f2c55c",
  warningBackground: "transparent",
  trafficCloseBorder: "#e0443e",
  trafficClosePressed: "#bf4942",
  trafficGlyph: "#4d0000",
  trafficOff: "#4b4c4f",
  trafficOffBorder: "#404144",
  tooltipBg: "#33353b",
  tooltipFg: "#d1d3d9",
  tooltipBorder: "#33353b",
  tooltipShadow: "0 12px 32px rgba(0,0,0,0.45)",
  stripeTooltipBg: "#33353b",
  stripeTooltipFg: "#d1d3d9",
  stripeTooltipBorder: "#33353b",
  stripeTooltipShadow: "0 12px 32px rgba(0,0,0,0.45)",
  scrollbarThumb: "#ffffff33",
  scrollbarThumbHover: "#ffffff59",
  linkHover: "#92b7ff",
  diffConflictStripe: "#8f5247",
  // The bundled defaults. `T` answers `ui` and `mono` from the font settings,
  // so these are only what a surface sees before the settings arrive.
  ui: `${UI_FONT}, ${UI_GENERIC}`,
  mono: `${MONO_FONT}, ${MONO_GENERIC}`,
};

const LIGHT: Theme = {
  frame: "#e9eaee",
  island: "#ffffff",
  elev: "#f7f8f9",
  popup: "#ffffff",
  hover: "#ededed",
  selected: "#d0dffe",
  selectedStrong: "#bdd3ff",
  selectedMuted: "#364d73",
  userBubbleBg: "#edf3fe",
  userBubbleBorder: "#cbdcfc",
  stripeHover: "#00000012",
  stripeSelected: "#00000020",
  tabSelected: "#e3ebfe",
  tabSelectedInactive: "#e9eaee",
  tabHover: "#00000012",
  editor: "#ffffff",
  editorActive: "#f5f8fe",
  editorSelection: "#a6d2ff",
  editorSelectionInactive: "#c9e3ff",
  border: "#e9eaee",
  borderStrong: "#d1d3d9",
  fg: "#000000",
  fgStrong: "#000000",
  muted: "#6c707e",
  subtle: "#73767c",
  faint: "#9fa2a8",
  gutter: "#aeb3c2",
  controlOff: "#c3c5cb",
  accent: "#3871e1",
  link: "#2f5eb9",
  success: "#338555",
  danger: "#c54e58",
  warning: "#a56906",
  info: "#3871e1",
  onAccent: "#ffffff",
  onDanger: "#241012",
  dangerSurface: "#fff6f5",
  dangerBorder: "#ffc4c5",
  scrim: "rgba(0, 0, 0, 0.18)",
  chipBg: "rgba(0, 0, 0, 0.06)",
  iconFilter: "brightness(0.55)",
  indentGuide: "#e2e3e7",
  indentGuideActive: "#aeb3c2",
  caret: "#3871e1",
  ruler: "#e2e3e7",
  vcsModified: "#0033b3",
  vcsAdded: "#067d17",
  vcsDeleted: "#6c707e",
  vcsUntracked: "#b23247",
  vcsIgnored: "#8c4f00",
  vcsConflict: "#de1b2e",
  gutterModified: "#88adf7",
  gutterAdded: "#7fc784",
  gutterDeleted: "#767a8a",
  editorFg: "#080808",
  lineNumber: "#aeb3c2",
  lineNumberActive: "#767a8a",
  searchMatchBg: "#fcd47e",
  searchMatchCurrentBg: "#f2bf57",
  matchedBraceBg: "#93d9d9",
  foldPlaceholderFg: "#414d41",
  whitespaceFg: "#b5b7bd",
  unusedFg: "#8c8c8c",
  deprecatedFg: "#6c707e",
  diagnosticError: "#f50000",
  diagnosticWarning: "#f2bf57",
  inlayFg: "#73767c",
  inlayBg: "#00000012",
  diffBlankBg: "rgba(0, 0, 0, 0.012)",
  diffModifiedBg: "#c2d8f2",
  diffModifiedStrong: "#b6d2f2",
  diffAddBg: "rgba(51, 133, 85, 0.12)",
  diffAddStrong: "rgba(51, 133, 85, 0.26)",
  diffAddText: "#0a5b2d",
  diffAddSign: "#338555",
  diffDelBg: "rgba(197, 78, 88, 0.12)",
  diffDelStrong: "rgba(197, 78, 88, 0.26)",
  diffDelText: "#8a1f26",
  diffDelSign: "#c54e58",
  diffHunkBg: "rgba(56, 113, 225, 0.07)",
  diffHunkBorder: "rgba(56, 113, 225, 0.18)",
  diffSeparator: "#73767c",
  shadowPopup: "0 6px 20px rgba(0,0,0,0.12)",
  shadowMenu: "0 14px 44px rgba(0,0,0,0.16)",
  shadowDialog: "0 24px 70px rgba(0,0,0,0.22)",
  shadowTooltip: "0 12px 32px rgba(0,0,0,0.16)",
  trafficClose: "#c42b1c",
  terminalAnsiBlack: "#000000",
  terminalAnsiRed: "#c93645",
  terminalAnsiGreen: "#357d1f",
  terminalAnsiYellow: "#b2a400",
  terminalAnsiBlue: "#225cd6",
  terminalAnsiMagenta: "#6e32e5",
  terminalAnsiCyan: "#007a80",
  terminalAnsiWhite: "#bec0c5",
  terminalAnsiBrightBlack: "#6c707e",
  terminalAnsiBrightRed: "#ff5462",
  terminalAnsiBrightGreen: "#3dcc3d",
  terminalAnsiBrightYellow: "#d4bb00",
  terminalAnsiBrightBlue: "#009dff",
  terminalAnsiBrightMagenta: "#d659ff",
  terminalAnsiBrightCyan: "#31c4b3",
  terminalAnsiBrightWhite: "#d2d4d9",
  syntaxKeyword: "#0033b3",
  syntaxString: "#067d17",
  syntaxComment: "#8c8c8c",
  syntaxCommentStyle: "italic",
  syntaxDocComment: "#8c8c8c",
  syntaxDocCommentTag: "#8c8c8c",
  syntaxDocCommentTagEffect: "underline #999999",
  syntaxDocCommentTagValue: "#3d3d3d",
  syntaxDocMarkup: "#8c8c8c",
  syntaxDocMarkupBg: "#e2ffe2",
  syntaxDocstring: "#067d17",
  syntaxAnnotation: "#9e880d",
  syntaxDecorator: "#9e880d",
  syntaxNumber: "#1750eb",
  syntaxType: "#000000",
  syntaxOperator: "#080808",
  syntaxVariable: "#080808",
  syntaxGlobal: "#080808",
  syntaxNamespace: "#080808",
  syntaxParameter: "#080808",
  syntaxProperty: "#871094",
  syntaxConstant: "#871094",
  syntaxFunction: "#00627a",
  syntaxFunctionCall: "#080808",
  syntaxBuiltin: "#000080",
  syntaxSelf: "#94558d",
  syntaxKeywordArgument: "#660099",
  syntaxPredefined: "#b200b2",
  syntaxEscape: "#0037a6",
  syntaxRegexp: "#264eff",
  syntaxTag: "#0033b3",
  syntaxAttribute: "#174ad4",
  syntaxTodo: "#008dde",
  syntaxLink: "#006dcc",
  syntaxMarkupHeading: "#871094",
  syntaxMarkupCode: "#067d17",
  syntaxInvalid: "#f50000",
  syntaxInlineValue: "#8c8c8c",
  syntaxShellCommand: "#0073bf",
  syntaxRainbow1: "#9b3b6a",
  syntaxRainbow2: "#114d77",
  syntaxRainbow3: "#9c6a2c",
  syntaxRainbow4: "#005910",
  syntaxRainbow5: "#bc5150",
  syntaxBracket1: "#0431fa",
  syntaxBracket2: "#319331",
  syntaxBracket3: "#7b3814",
  syntaxBracket4: "#a3157f",
  syntaxBracket5: "#00737d",
  editorGutter: "#ffffff",
  editorGutterBorder: "#ebecf0",
  editorSelectionFg: "inherit",
  searchResultBg: "#ccccff",
  searchMatchFg: "#000000",
  matchedTagBg: "#c9ecec",
  matchedBraceWeight: "inherit",
  foldPlaceholderBg: "#e9f5e6",
  foldMarkerFg: "#8b8e94",
  breakpointLineBg: "#faeae6",
  identifierUnderCaretBg: "#edebfc",
  identifierUnderCaretWriteBg: "#fce8f4",
  identifierUnderCaretFg: "inherit",
  identifierUnderCaretWriteFg: "inherit",
  completionMatchFg: "#2f5eb9",
  weakWarningFg: "#a8adbd",
  bulbFg: "#ffaf0f",
  typoWave: "#3d9950",
  errorDecoration: "underline wavy #f50000",
  warningDecoration: "none",
  warningBackground: "#fcf4d4",
  trafficCloseBorder: "#e0443e",
  trafficClosePressed: "#bf4942",
  trafficGlyph: "#4d0000",
  trafficOff: "#dddddd",
  trafficOffBorder: "#c8c8c8",
  tooltipBg: "#ffffff",
  tooltipFg: "#000000",
  tooltipBorder: "#d1d3d9",
  tooltipShadow: "0 12px 32px rgba(0,0,0,0.16)",
  stripeTooltipBg: "#ffffff",
  stripeTooltipFg: "#000000",
  stripeTooltipBorder: "#d1d3d9",
  stripeTooltipShadow: "0 12px 32px rgba(0,0,0,0.16)",
  scrollbarThumb: "#00000033",
  scrollbarThumbHover: "#00000080",
  linkHover: "#2e4d89",
  diffConflictStripe: "#ffc8bd",
  ui: `${UI_FONT}, ${UI_GENERIC}`,
  mono: `${MONO_FONT}, ${MONO_GENERIC}`,
};

const THEME_KEY = "atoll.nsh.theme.v1";
export const themeMode = signal<ThemeMode>("dark");
/** Tokens from an installed plugin theme, mapped onto the workbench's palette. */
export const pluginThemeTokens = signal<Record<string, string> | null>(null);

const PLUGIN_TOKEN_MAP: Record<string, keyof Theme | readonly (keyof Theme)[]> = {
  // Surfaces and workbench chrome.
  "--bg-app": "island",
  "--bg-frame": "frame",
  "--bg-island": "island",
  "--bg-editor": "editor",
  "--bg-popup": "popup",
  "--bg-elev": "elev",
  "--bg-control": "elev",
  "--bg-control-hover": "hover",
  "--bg-floating-toolbar": "elev",
  "--bg-hover": "hover",
  "--bg-selected": "selected",
  "--bg-selected-strong": "selectedStrong",
  "--bg-active": "selectedStrong",
  "--bg-backdrop": "frame",
  "--bg-input": "editor",
  "--bg-field": "editor",
  "--bg-checkbox": "editor",
  "--bg-dialog": "island",
  "--bg-popup-inline": "popup",
  "--bg-popup-advertiser": "popup",
  "--bg-tab-selected": "tabSelected",
  "--bg-tab-selected-inactive": "tabSelectedInactive",
  "--bg-tab-hover": "tabHover",
  "--bg-stripe-hover": "stripeHover",
  "--bg-stripe-selected": "stripeSelected",
  "--bg-tree-selected": "selected",
  "--bg-tree-selected-inactive": "selected",
  "--bg-tree-hover": "stripeHover",
  "--bg-toolbar-hover": "stripeHover",
  "--bg-toolbar-pressed": "stripeSelected",
  "--bg-toolbar-selected": "selectedStrong",
  "--bg-toolbar-selected-hover": "selectedStrong",
  "--bg-debug-line": "editorSelection",
  "--bg-editor-inline": "elev",
  "--bg-editor-banner": "selected",
  "--bg-panel": "island",
  "--bg-tool-window": "island",
  "--bg-side-panel": "frame",
  "--bg-panel-header": "elev",
  "--border-panel": "border",
  "--fg-panel": "fg",
  "--bg-stripe": "frame",
  "--bg-list-selected": "selected",
  "--bg-button-primary": "accent",
  "--focus-ring": "accent",
  "--bg-statusbar": "frame",
  "--bg-status-bar": "frame",
  "--fg-statusbar": "subtle",
  "--fg-status-bar": "subtle",
  "--border-statusbar": "border",
  "--border-status-bar": "border",

  // Lines and text.
  "--border": "border",
  "--border-strong": "borderStrong",
  "--border-window": "borderStrong",
  "--border-popup": "borderStrong",
  "--border-tooltip": ["tooltipBorder", "borderStrong"],
  "--border-button": "borderStrong",
  "--border-toggle": "borderStrong",
  "--border-checkbox": "controlOff",
  "--control-off": "controlOff",
  "--fg": "fg",
  "--fg-strong": "fgStrong",
  "--fg-emphasis": "fg",
  "--fg-secondary": "muted",
  "--fg-muted": "muted",
  "--fg-subtle": "subtle",
  "--fg-faint": "faint",
  "--fg-gutter": "gutter",
  "--fg-tooltip": ["tooltipFg", "fg"],
  "--fg-on-accent": "onAccent",
  "--fg-button-primary": "onAccent",
  "--fg-toggle-on": "onAccent",
  "--fg-counter": "onAccent",

  // Accent and status.
  "--accent": "accent",
  "--link": "link",
  "--link-hover": "linkHover",
  "--success": "success",
  "--danger": "danger",
  "--warning": "warning",
  "--info": "info",
  "--bg-toggle-on": "success",
  "--bg-toggle-off": "editor",
  "--bg-toggle-knob": "controlOff",
  "--bg-counter": "subtle",
  "--bg-progress-track": "borderStrong",
  "--bg-button": "elev",
  "--bg-tooltip": ["tooltipBg", "popup"],
  "--bg-search-match": "searchMatchBg",
  "--bg-search-match-current": "searchMatchCurrentBg",
  "--bg-list-match": "searchMatchBg",
  "--bg-feedback-error": "dangerSurface",
  "--border-feedback-error": "dangerBorder",

  // VCS, editor and diff.
  "--scrim": "scrim",
  "--bg-scrim": "scrim",
  "--caret": "caret",
  "--indent-guide": "indentGuide",
  "--border-indent-guide": "indentGuide",
  "--border-indent-guide-active": "indentGuideActive",
  "--border-right-margin": "ruler",
  "--fg-editor": "editorFg",
  "--fg-line-number": "lineNumber",
  "--fg-line-number-current": "lineNumberActive",
  "--bg-editor-gutter": "editorGutter",
  "--border-gutter": "editorGutterBorder",
  "--bg-editor-selection": "editorSelection",
  "--bg-editor-selection-inactive": "editorSelectionInactive",
  "--fg-editor-selection": "editorSelectionFg",
  "--bg-text-search-result": "searchMatchBg",
  "--bg-text-search-result-current": "searchMatchCurrentBg",
  "--bg-search-result": "searchResultBg",
  "--bg-matched-brace": "matchedBraceBg",
  "--matched-brace-weight": "matchedBraceWeight",
  "--bg-matched-tag": "matchedTagBg",
  "--bg-fold-placeholder": "foldPlaceholderBg",
  "--fg-fold-placeholder": "foldPlaceholderFg",
  "--fg-fold-marker": "foldMarkerFg",
  "--fg-whitespace": "whitespaceFg",
  "--fg-unused": "unusedFg",
  "--fg-deprecated": "deprecatedFg",
  "--wave-error": "diagnosticError",
  "--wave-warning": "diagnosticWarning",
  "--wave-typo": "typoWave",
  "--fg-search-match": "searchMatchFg",
  "--fg-list-match": "searchMatchFg",
  "--fg-completion-match": "completionMatchFg",
  "--fg-weak-warning": "weakWarningFg",
  "--fg-bulb": "bulbFg",
  "--bg-breakpoint-line": "breakpointLineBg",
  "--bg-identifier-under-caret": "identifierUnderCaretBg",
  "--bg-identifier-under-caret-write": "identifierUnderCaretWriteBg",
  "--fg-identifier-under-caret": "identifierUnderCaretFg",
  "--fg-identifier-under-caret-write": "identifierUnderCaretWriteFg",
  "--editor-error-decoration": "errorDecoration",
  "--editor-warning-decoration": "warningDecoration",
  "--editor-warning-background": "warningBackground",
  "--fg-inlay": "inlayFg",
  "--bg-inlay": "inlayBg",
  "--bg-current-line": "editorActive",
  "--bg-console": "island",
  "--vcs-modified": "vcsModified",
  "--vcs-added": "vcsAdded",
  "--vcs-deleted": "vcsDeleted",
  "--vcs-untracked": "vcsUntracked",
  "--vcs-ignored": "vcsIgnored",
  "--vcs-conflict": "vcsConflict",
  "--gutter-modified": "gutterModified",
  "--gutter-added": "gutterAdded",
  "--gutter-deleted": "gutterDeleted",
  "--diff-modified": "diffModifiedBg",
  "--diff-modified-stripe": "diffModifiedStrong",
  "--diff-inserted": "diffAddBg",
  "--diff-inserted-stripe": "diffAddStrong",
  "--diff-deleted": "diffDelBg",
  "--diff-deleted-stripe": "diffDelStrong",
  "--diff-separator-wave": "diffSeparator",
  "--diff-conflict-stripe": "diffConflictStripe",

  // Syntax (the editor scheme's --syn-* tokens).
  "--syn-keyword": "syntaxKeyword",
  "--syn-string": "syntaxString",
  "--syn-comment": "syntaxComment",
  "--syn-comment-style": "syntaxCommentStyle",
  "--syn-doc-comment": "syntaxDocComment",
  "--syn-doc-comment-tag": "syntaxDocCommentTag",
  "--syn-doc-comment-tag-effect": "syntaxDocCommentTagEffect",
  "--syn-doc-comment-tag-value": "syntaxDocCommentTagValue",
  "--syn-doc-markup": "syntaxDocMarkup",
  "--syn-doc-markup-bg": "syntaxDocMarkupBg",
  "--syn-docstring": "syntaxDocstring",
  "--syn-annotation": "syntaxAnnotation",
  "--syn-decorator": "syntaxDecorator",
  "--syn-number": "syntaxNumber",
  "--syn-type": "syntaxType",
  "--syn-punct": "syntaxOperator",
  "--syn-operator": "syntaxOperator",
  "--syn-punctuation": "syntaxOperator",
  "--syn-variable": "syntaxVariable",
  "--syn-global": "syntaxGlobal",
  "--syn-namespace": "syntaxNamespace",
  "--syn-param": "syntaxParameter",
  "--syn-property": "syntaxProperty",
  "--syn-constant": "syntaxConstant",
  "--syn-function": "syntaxFunction",
  "--syn-function-call": "syntaxFunctionCall",
  "--syn-builtin": "syntaxBuiltin",
  "--syn-self": "syntaxSelf",
  "--syn-keyword-arg": "syntaxKeywordArgument",
  "--syn-predefined": "syntaxPredefined",
  "--syn-escape": "syntaxEscape",
  "--syn-regexp": "syntaxRegexp",
  "--syn-tag": "syntaxTag",
  "--syn-custom-tag": "syntaxTag",
  "--syn-attribute": "syntaxAttribute",
  "--syn-todo": "syntaxTodo",
  "--syn-link": "syntaxLink",
  "--syn-markup-heading": "syntaxMarkupHeading",
  "--syn-markup-code": "syntaxMarkupCode",
  "--syn-invalid": "syntaxInvalid",
  "--syn-inline-value": "syntaxInlineValue",
  "--syn-shell-command": "syntaxShellCommand",
  "--syn-rainbow-1": "syntaxRainbow1",
  "--syn-rainbow-2": "syntaxRainbow2",
  "--syn-rainbow-3": "syntaxRainbow3",
  "--syn-rainbow-4": "syntaxRainbow4",
  "--syn-rainbow-5": "syntaxRainbow5",
  "--syn-bracket-1": "syntaxBracket1",
  "--syn-bracket-2": "syntaxBracket2",
  "--syn-bracket-3": "syntaxBracket3",
  "--syn-bracket-4": "syntaxBracket4",
  "--syn-bracket-5": "syntaxBracket5",
  "--syn-go-package": "syntaxNamespace",
  "--syn-go-type": "syntaxType",
  "--syn-go-call": "syntaxFunctionCall",
  "--syn-python-local-variable": "syntaxVariable",
  "--syn-python-global-variable": "syntaxGlobal",
  "--syn-python-instance-attribute": "syntaxVariable",
  "--syn-python-class-attribute": "syntaxProperty",
  "--syn-python-constant": "syntaxConstant",
  "--syn-python-property": "syntaxProperty",
  "--syn-python-type-parameter": "syntaxType",
  "--syn-python-parentheses": "syntaxOperator",
  "--syn-python-brackets": "syntaxOperator",
  "--syn-python-braces": "syntaxOperator",
  "--syn-python-nested-function": "syntaxFunction",
  "--syn-python-method-call": "syntaxFunctionCall",
  "--syn-python-annotation": "syntaxType",
  "--syn-python-format": "syntaxEscape",
  "--syn-python-builtin": "syntaxBuiltin",
  "--syn-python-predefined-definition": "syntaxPredefined",
  "--syn-python-predefined-usage": "syntaxPredefined",
  "--syn-python-fstring": "syntaxString",
  "--syn-python-bytes": "syntaxString",
  "--syn-python-docstring-tag": "syntaxDocCommentTag",
  "--syn-python-docstring-tag-effect": "syntaxDocCommentTagEffect",
  "--syn-python-docstring-keyword": "syntaxDocCommentTagValue",
  "--syn-php-variable": "syntaxProperty",
  "--syn-php-function-call": "syntaxFunction",

  // Shadows, tooltips, scrollbars, window controls and terminal ANSI colours.
  "--shadow-popup": "shadowPopup",
  "--shadow-balloon": "shadowTooltip",
  "--shadow-tooltip": ["tooltipShadow", "shadowTooltip"],
  "--shadow-dialog": "shadowDialog",
  "--shadow-stripe-tooltip": "stripeTooltipShadow",
  "--bg-stripe-tooltip": "stripeTooltipBg",
  "--fg-stripe-tooltip": "stripeTooltipFg",
  "--border-stripe-tooltip": "stripeTooltipBorder",
  "--scrollbar-thumb": "scrollbarThumb",
  "--scrollbar-thumb-hover": "scrollbarThumbHover",
  "--traffic-close": "trafficClose",
  "--traffic-close-border": "trafficCloseBorder",
  "--traffic-close-pressed": "trafficClosePressed",
  "--traffic-glyph": "trafficGlyph",
  "--traffic-off": "trafficOff",
  "--traffic-off-border": "trafficOffBorder",
  "--caption-close-hover": "trafficClose",
  "--caption-close-pressed": "trafficClosePressed",
  "--fg-caption-close-hover": "onAccent",
  "--ansi-black": "terminalAnsiBlack",
  "--ansi-red": "terminalAnsiRed",
  "--ansi-green": "terminalAnsiGreen",
  "--ansi-yellow": "terminalAnsiYellow",
  "--ansi-blue": "terminalAnsiBlue",
  "--ansi-magenta": "terminalAnsiMagenta",
  "--ansi-cyan": "terminalAnsiCyan",
  "--ansi-white": "terminalAnsiWhite",
  "--ansi-bright-black": "terminalAnsiBrightBlack",
  "--ansi-bright-red": "terminalAnsiBrightRed",
  "--ansi-bright-green": "terminalAnsiBrightGreen",
  "--ansi-bright-yellow": "terminalAnsiBrightYellow",
  "--ansi-bright-blue": "terminalAnsiBrightBlue",
  "--ansi-bright-magenta": "terminalAnsiBrightMagenta",
  "--ansi-bright-cyan": "terminalAnsiBrightCyan",
  "--ansi-bright-white": "terminalAnsiBrightWhite",
  "--terminal-ansi-black": "terminalAnsiBlack",
  "--terminal-ansi-red": "terminalAnsiRed",
  "--terminal-ansi-green": "terminalAnsiGreen",
  "--terminal-ansi-yellow": "terminalAnsiYellow",
  "--terminal-ansi-blue": "terminalAnsiBlue",
  "--terminal-ansi-magenta": "terminalAnsiMagenta",
  "--terminal-ansi-cyan": "terminalAnsiCyan",
  "--terminal-ansi-white": "terminalAnsiWhite",
  "--terminal-ansi-bright-black": "terminalAnsiBrightBlack",
  "--terminal-ansi-bright-red": "terminalAnsiBrightRed",
  "--terminal-ansi-bright-green": "terminalAnsiBrightGreen",
  "--terminal-ansi-bright-yellow": "terminalAnsiBrightYellow",
  "--terminal-ansi-bright-blue": "terminalAnsiBrightBlue",
  "--terminal-ansi-bright-magenta": "terminalAnsiBrightMagenta",
  "--terminal-ansi-bright-cyan": "terminalAnsiBrightCyan",
  "--terminal-ansi-bright-white": "terminalAnsiBrightWhite",
};

export const pluginThemeKind = signal<ThemeMode | null>(null);

function effectiveMode(): ThemeMode {
  return pluginThemeKind() ?? themeMode();
}

/** Whether the workbench is showing a dark surface right now. */
export function isDark(): boolean {
  return effectiveMode() === "dark";
}

function baseTheme(): Theme {
  return effectiveMode() === "light" ? LIGHT : DARK;
}

export function applyDocumentTheme(): void {
  const mode = effectiveMode();
  setColorScheme(mode);
  const doc = (globalThis as { document?: { documentElement?: { style: Record<string, string> }; body?: { style: Record<string, string> } } }).document;
  if (!doc?.documentElement) return;
  const color = currentTheme().frame;
  doc.documentElement.style.backgroundColor = color;
  doc.documentElement.style.colorScheme = mode;
  // Anything the workbench does not style itself — a browser's own scrollbars,
  // a dialog the platform draws — still gets the interface font.
  const font = uiFontStack();
  doc.documentElement.style.fontFamily = font;
  if (doc.body) {
    doc.body.style.backgroundColor = color;
    doc.body.style.fontFamily = font;
  }
}

function themeFields(field: keyof Theme | readonly (keyof Theme)[]): readonly (keyof Theme)[] {
  return typeof field === "string" ? [field] : field;
}

function resolvePluginValue(token: string, tokens: Record<string, string>, base: Theme, seen: Set<string>): string | undefined {
  if (seen.has(token)) return undefined;
  seen.add(token);
  const value = tokens[token];
  if (typeof value !== "string" || !value) return undefined;
  if (!value.includes("var(")) return value;
  let unresolved = false;
  const resolvedValue = value.replace(
    /var\(\s*(--[a-z0-9-]+)(?:\s*,\s*([^)]*))?\s*\)/g,
    (match, target: string, fallback?: string) => {
      const resolved = resolvePluginValue(target, tokens, base, new Set(seen));
      if (resolved !== undefined) return resolved;
      const field = PLUGIN_TOKEN_MAP[target];
      const baseValue = field ? base[themeFields(field)[0]] : undefined;
      if (baseValue !== undefined) return baseValue;
      if (fallback !== undefined) return fallback.trim();
      unresolved = true;
      return match;
    },
  );
  return unresolved || resolvedValue.includes("var(") ? undefined : resolvedValue;
}

function mappedPluginTokens(): Partial<Theme> | null {
  const tokens = pluginThemeTokens();
  if (!tokens) return null;
  const base = baseTheme();
  const mapped: Partial<Theme> = {};
  for (const token of Object.keys(tokens)) {
    const field = PLUGIN_TOKEN_MAP[token];
    if (!field) continue;
    const value = resolvePluginValue(token, tokens, base, new Set());
    if (value === undefined) continue;
    for (const name of themeFields(field)) (mapped as Record<string, string>)[name] = value;
  }
  return mapped;
}

export function currentTheme(): Theme {
  const base = baseTheme();
  const mapped = mappedPluginTokens();
  return mapped ? { ...base, ...mapped } : base;
}

/** Applies a plugin theme. `kind` selects the built-in dark/light base while
 *  the theme is active; omitted, the user's Islands mode remains the base. */
export function applyPluginTheme(tokens: Record<string, string> | null, kind?: string | null): void {
  pluginThemeTokens.set(tokens);
  pluginThemeKind.set(tokens ? (kind === "dark" || kind === "light" ? kind : null) : null);
  applyDocumentTheme();
}

applyDocumentTheme();

/** Token reads subscribe to `themeMode` and to the font settings; every styled
 *  surface follows.
 *
 *  The two fonts are answered here rather than merged into the theme: a plugin
 *  theme carries colours only, and merging on every read would allocate a fresh
 *  palette for each of the hundreds of token reads a render makes. */
export const T = new Proxy(DARK, {
  get(_target, key: string | symbol) {
    if (key === "ui") return uiFontStack();
    if (key === "mono") return codeFontStack();
    return currentTheme()[key as keyof Theme];
  },
}) as Theme;

export async function setThemeMode(mode: ThemeMode): Promise<void> {
  themeMode.set(mode);
  applyDocumentTheme();
  try {
    await Storage.setItem(THEME_KEY, mode);
  } catch {
    // Keep the in-memory theme when the device cannot persist it.
  }
}

let themeLoaded = false;

export async function loadThemeMode(): Promise<void> {
  if (themeLoaded) return;
  themeLoaded = true;
  try {
    const raw = await Storage.getItem(THEME_KEY);
    if (raw === "dark" || raw === "light") {
      themeMode.set(raw);
      applyDocumentTheme();
    }
  } catch {
    // Dark is the initial default.
  }
}

// Metrics from tokens.css (Islands, 100% zoom). The three text sizes follow the
// interface font size setting; the layout metrics stay put so a larger font does
// not resize the frame.
export const M = {
  titlebar: 40,
  toolbarWidget: 30,
  tabbar: 40,
  tab: 28,
  row: 24,
  statusbar: 30,
  navigationbar: 26,
  header: 40,
  stripe: 40,
  sidePanel: 240,
  rightPanel: 300,
  bottomPanel: 280,
  islandGap: 6,
  islandRadius: 10,
  tabRadius: 6,
  rowRadius: 5,
  controlRadius: 4,
  widgetRadius: 6,
  get ui() {
    return fs(13);
  },
  get small() {
    return fs(12);
  },
  get tiny() {
    return fs(11);
  },
};

export const S = {
  get fill() {
    return { flex: 1, minWidth: 0, minHeight: 0 } as const;
  },
  get row() {
    return { flexDirection: "row", alignItems: "center" } as const;
  },
  get center() {
    return { alignItems: "center", justifyContent: "center" } as const;
  },
  get button() {
    return {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      height: 26,
      paddingHorizontal: 9,
      borderRadius: M.controlRadius,
      borderWidth: 1,
      borderColor: "transparent",
      backgroundColor: "transparent",
      cursor: "pointer",
    } as const;
  },
  get buttonHover() {
    return { backgroundColor: T.hover, borderColor: T.borderStrong } as const;
  },
  get buttonLabel() {
    return { color: T.fg, fontSize: M.small, fontWeight: "500", fontFamily: T.ui } as const;
  },
  get ghostLabel() {
    return { color: T.muted, fontSize: M.small, fontWeight: "500", fontFamily: T.ui } as const;
  },
  get chip() {
    return {
      flexDirection: "row",
      alignItems: "center",
      gap: 5,
      height: 22,
      paddingHorizontal: 7,
      borderRadius: 999,
      backgroundColor: T.chipBg,
    } as const;
  },
  get chipText() {
    return { color: T.subtle, fontSize: M.tiny, fontWeight: "500", fontFamily: T.ui } as const;
  },
  get dot() {
    return { width: 6, height: 6, borderRadius: 3 } as const;
  },
};

export const focusRing = {
  get outlineWidth() {
    return 2;
  },
  get outlineColor() {
    return T.accent;
  },
  get outlineStyle(): "solid" {
    return "solid";
  },
  get outlineOffset() {
    return -2;
  },
};

export const disabled = { opacity: 0.45 } as const;
