// The CSS variables a plugin's web view is themed with, in one place.
//
// A plugin page runs in its own frame and reads the workbench through the
// `--atoll-*` variables documented in `plugins/README.md`. Two frames exist:
// one we build the document for (`PluginViewPanel`'s `html` views) and one that
// loads the plugin's own page by URL (`PluginWebFrame`), which can only be
// themed by script. Both read the values from here so a colour or a font change
// reaches every frame instead of only the one we happen to build.
import { T, isDark } from "./theme";
import { codeFontStack, uiFontStack, uiFontSize } from "./fonts";

/** The `--atoll-*` variables a frame's root carries, as CSS declarations. */
export function frameThemeVars(): Record<string, string> {
  return {
    "--atoll-fg": T.fg,
    "--atoll-fg-strong": T.fgStrong,
    "--atoll-fg-muted": T.muted,
    "--atoll-fg-on-accent": T.onAccent,
    "--atoll-bg": T.island,
    "--atoll-bg-elevated": T.elev,
    "--atoll-bg-input": T.island,
    "--atoll-bg-hover": T.hover,
    "--atoll-bg-selected": T.selected,
    "--atoll-border": T.borderStrong,
    "--atoll-accent": T.accent,
    "--atoll-link": T.link,
    "--atoll-danger": T.danger,
    "--atoll-info": T.link,
    // The fonts come from the settings, not from a frame-local default: the
    // bundled webfonts do not exist in the frame, so a family the person chose
    // is passed through as a stack the page can resolve.
    "--atoll-font-ui": uiFontStack(),
    "--atoll-font-mono": codeFontStack(),
    "--atoll-font-size": `${uiFontSize()}px`,
  };
}

/** A `<style>` block for a document we build, carrying the variables and the
 *  frame's own colours and font. */
export function frameStyleTag(): string {
  const vars = frameThemeVars();
  const declarations = Object.entries(vars)
    .map(([name, value]) => `${name}:${value}`)
    .join(";");
  const base = `font-family:${T.ui};color:${T.fg};background:${T.island}`;
  return `<style>html,body{margin:0;padding:0;${declarations};${base}}*{box-sizing:border-box}</style>`;
}

/** The same variables for a frame that loads a page by URL: set them before the
 *  page's own scripts run, and again whenever the theme or a font changes.
 *
 *  `window.atoll` is created here rather than overwritten, so a bridge script
 *  that runs first keeps its own `postMessage`/`onMessage`, and one that runs
 *  after keeps this `theme`. */
export function frameThemeScript(): string {
  const vars = frameThemeVars();
  return `(() => {
  const vars = ${JSON.stringify(vars)};
  const root = document.documentElement;
  if (root) for (const name of Object.keys(vars)) root.style.setProperty(name, vars[name]);
  window.atoll = window.atoll || {};
  window.atoll.theme = { dark: ${isDark()}, vars };
})();`;
}
