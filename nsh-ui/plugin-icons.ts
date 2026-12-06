// File icons declared by plugins: standalone `[[contributes.fileIcons]]`
// patterns and whole `[[contributes.iconThemes]]` mappings. Assets arrive as
// sanitized SVG text, then become data URLs the same Icon component can draw.
import { signal } from "nsh";
import { rpc } from "./rpc";
import { clearDynamicIcons, registerIconAsset } from "./icons";
import { pluginSnapshot } from "./plugins";

type IconThemeDecl = { id: string; label: string; icons: number };
type FileIconDecl = { id: string; patterns: string[]; dark: boolean };
type IconThemeMap = {
  file?: string | null;
  folder?: string | null;
  folderExpanded?: string | null;
  folderOpen?: string | null;
  fileExtensions?: Record<string, string>;
  fileNames?: Record<string, string>;
  folderNames?: Record<string, string>;
};

let activeTheme: { pluginId: string; themeId: string; map: IconThemeMap } | null = null;
let fileIcons: Array<{ key: string; patterns: string[] }> = [];
let iconRevision = signal(0);
let loading: Promise<void> | null = null;

export function pluginIconRevision() {
  return iconRevision();
}

function dataUrl(svg: string): string {
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

function patternMatch(pattern: string, path: string): boolean {
  const name = path.slice(path.lastIndexOf("/") + 1);
  const escaped = pattern.replace(/[.+^${}()|[\]\\]/g, "\\$&").replace(/\*/g, "[^/]*").replace(/\?/g, ".");
  return new RegExp(`^${escaped}$`, "i").test(name) || new RegExp(`^${escaped}$`, "i").test(path);
}

function iconKey(theme: string, id?: string | null): string | null {
  return id ? `iconTheme/${theme}/svg/${id}` : null;
}

export function pluginFileIcon(path: string): string | null {
  pluginIconRevision();
  if (activeTheme) {
    const name = path.slice(path.lastIndexOf("/") + 1).toLowerCase();
    const dot = name.lastIndexOf(".");
    const extension = dot > 0 ? name.slice(dot + 1) : "";
    const mapped =
      activeTheme.map.fileNames?.[name] ??
      (extension ? activeTheme.map.fileExtensions?.[extension] : undefined) ??
      activeTheme.map.file;
    if (mapped) return iconKey(activeTheme.themeId, mapped);
  }
  for (const entry of fileIcons) {
    if (entry.patterns.some((pattern) => patternMatch(pattern, path))) {
      return `fileIcon/${entry.key}/light`;
    }
  }
  return null;
}

export function pluginFolderIcon(name: string, expanded: boolean): string | null {
  pluginIconRevision();
  if (!activeTheme) return null;
  const mapped =
    activeTheme.map.folderNames?.[name.toLowerCase()] ??
    (expanded ? activeTheme.map.folderExpanded ?? activeTheme.map.folderOpen : null) ??
    activeTheme.map.folder;
  if (mapped) return iconKey(activeTheme.themeId, mapped);
  return null;
}

/** Load the active icon theme, then every plugin's standalone file icons. */
export async function refreshPluginIcons(): Promise<void> {
  if (loading) return loading;
  loading = (async () => {
    const snapshot = pluginSnapshot();
    if (!snapshot) return;
    let selected = "";
    try {
      const settings = await rpc.invoke<{ appearance?: { fileIconTheme?: string } }>("settings_get");
      selected = settings.appearance?.fileIconTheme ?? "";
    } catch {
      selected = "";
    }
    clearDynamicIcons();
    activeTheme = null;
    fileIcons = [];
    const slash = selected.lastIndexOf("/");
    if (slash > 0) {
      const pluginId = selected.slice(0, slash);
      const themeId = selected.slice(slash + 1);
      const decl = snapshot.ui.find(
        (entry) => entry.point === "iconThemes" && (entry.pluginId ?? entry.plugin_id) === pluginId && (entry.decl as IconThemeDecl)?.id === themeId,
      )?.decl as IconThemeDecl | undefined;
      if (decl) {
        const prefix = `iconTheme/${themeId}/`;
        const assets = await rpc.invoke<Array<[string, string]>>("plugin_assets", { id: pluginId, prefix }).catch(() => []);
        const mapRow = assets.find(([key]) => key === `iconTheme/${themeId}/map`);
        if (mapRow) {
          try {
            activeTheme = { pluginId, themeId, map: JSON.parse(mapRow[1]) as IconThemeMap };
            for (const [key, svg] of assets) {
              if (key.startsWith(`iconTheme/${themeId}/svg/`)) registerIconAsset(key, dataUrl(svg));
            }
          } catch {
            activeTheme = null;
          }
        }
      }
    }
    for (const entry of snapshot.ui) {
      if (entry.point !== "fileIcons") continue;
      const pluginId = entry.pluginId ?? entry.plugin_id ?? "";
      const decl = entry.decl as FileIconDecl;
      const assets = await rpc.invoke<Array<[string, string]>>("plugin_assets", { id: pluginId, prefix: "fileIcon/" }).catch(() => []);
      for (const [key, svg] of assets) {
        if (key.endsWith("/light")) registerIconAsset(key, dataUrl(svg));
      }
      for (const pattern of decl.patterns ?? []) fileIcons.push({ key: decl.id, patterns: [pattern] });
    }
    iconRevision.set(iconRevision() + 1);
  })().finally(() => {
    loading = null;
  });
  return loading;
}
