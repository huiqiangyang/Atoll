import { pluginFileIcon } from "./plugin-icons";

export function fileIcon(name: string): string {
  const plugin = pluginFileIcon(name);
  if (plugin) return plugin;
  const lower = name.toLowerCase();
  if (lower === "dockerfile") return "file-text";
  if (lower === "makefile") return "file-text";
  const dot = lower.lastIndexOf(".");
  const ext = dot > 0 ? lower.slice(dot + 1) : "";
  switch (ext) {
    case "ts":
    case "mts":
    case "cts":
      return "file-ts";
    case "tsx":
      return "file-tsx";
    case "js":
    case "mjs":
    case "cjs":
    case "jsx":
      return "file-js";
    case "json":
    case "jsonc":
    case "json5":
      return "file-json";
    case "md":
    case "mdx":
      return "file-md";
    case "rs":
      return "file-rust";
    case "go":
      return "file-go";
    case "sh":
    case "bash":
    case "zsh":
    case "fish":
      return "file-shell";
    case "lock":
      return "file-lock";
    case "css":
    case "scss":
    case "less":
      return "file-css";
    case "html":
    case "htm":
      return "file-html";
    case "yaml":
    case "yml":
      return "file-yaml";
    case "toml":
      return "file-toml";
    case "png":
    case "jpg":
    case "jpeg":
    case "gif":
    case "svg":
    case "webp":
    case "ico":
      return "file-image";
    case "":
      return "file-text";
    default:
      return "file-unknown";
  }
}
