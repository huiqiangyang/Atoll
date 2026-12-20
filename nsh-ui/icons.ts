import add from "./assets/icons/add.svg";
import appearance from "./assets/icons/appearance.svg";
import editor from "./assets/icons/editor.svg";
import info from "./assets/icons/info.svg";
import keyboard from "./assets/icons/keyboard.svg";
import plugin from "./assets/icons/plugin.svg";
import chevronDown from "./assets/icons/chevron-down.svg";
import chevronLeft from "./assets/icons/chevron-left.svg";
import chevronRight from "./assets/icons/chevron-right.svg";
import close from "./assets/icons/close.svg";
import code from "./assets/icons/code.svg";
import collapseAll from "./assets/icons/collapse-all.svg";
import deleteIcon from "./assets/icons/delete.svg";
import branch from "./assets/icons/branch.svg";
import check from "./assets/icons/check.svg";
import commit from "./assets/icons/commit.svg";
import splitDown from "./assets/icons/split-down.svg";
import splitRight from "./assets/icons/split-right.svg";
import discard from "./assets/icons/discard.svg";
import fetch from "./assets/icons/fetch.svg";
import pull from "./assets/icons/pull.svg";
import push from "./assets/icons/push.svg";
import remove from "./assets/icons/remove.svg";
import stash from "./assets/icons/stash.svg";
import fileCss from "./assets/icons/file-css.svg";
import fileGo from "./assets/icons/file-go.svg";
import fileHtml from "./assets/icons/file-html.svg";
import fileImage from "./assets/icons/file-image.svg";
import fileJs from "./assets/icons/file-js.svg";
import fileJson from "./assets/icons/file-json.svg";
import fileJava from "./assets/icons/file-java.svg";
import fileLock from "./assets/icons/file-lock.svg";
import fileMd from "./assets/icons/file-md.svg";
import fileRust from "./assets/icons/file-rust.svg";
import fileShell from "./assets/icons/file-shell.svg";
import fileText from "./assets/icons/file-text.svg";
import fileToml from "./assets/icons/file-toml.svg";
import fileTs from "./assets/icons/file-ts.svg";
import fileTsx from "./assets/icons/file-tsx.svg";
import fileUnknown from "./assets/icons/file-unknown.svg";
import fileYaml from "./assets/icons/file-yaml.svg";
import folder from "./assets/icons/folder.svg";
import folderOpen from "./assets/icons/folder-open.svg";
import history from "./assets/icons/history.svg";
import intentionBulb from "./assets/icons/intention-bulb.svg";
import more from "./assets/icons/more.svg";
import atollMark from "./assets/icons/atoll-mark.svg";
import refresh from "./assets/icons/refresh.svg";
import send from "./assets/icons/send.svg";
import copyIcon from "./assets/icons/copy.svg";
import stop from "./assets/icons/stop.svg";
import queue from "./assets/icons/queue.svg";
import steer from "./assets/icons/steer.svg";
import settings from "./assets/icons/settings.svg";
import server from "./assets/icons/server.svg";
import windowMinimize from "./assets/icons/window-minimize.svg";
import windowMaximize from "./assets/icons/window-maximize.svg";
import windowRestore from "./assets/icons/window-restore.svg";
import twAgents from "./assets/icons/tw-agents.svg";
import twFind from "./assets/icons/tw-find.svg";
import impl from "./assets/icons/impl.svg";
import twProblems from "./assets/icons/tw-problems.svg";
import twProject from "./assets/icons/tw-project.svg";
import twStructure from "./assets/icons/tw-structure.svg";
import twTerminal from "./assets/icons/tw-terminal.svg";
import twVcs from "./assets/icons/tw-vcs.svg";

/** The JetBrains expui icons and the Atoll mark used by this slice, bundled as nsh image assets so they work on web and native. */
export const ICONS: Record<string, unknown> = {
  "add": add,
  "appearance": appearance,
  "editor": editor,
  "info": info,
  "keyboard": keyboard,
  "plugin": plugin,
  "branch": branch,
  "check": check,
  "commit": commit,
  "split-down": splitDown,
  "split-right": splitRight,
  "discard": discard,
  "fetch": fetch,
  "pull": pull,
  "push": push,
  "remove": remove,
  "stash": stash,
  "chevron-down": chevronDown,
  "chevron-left": chevronLeft,
  "chevron-right": chevronRight,
  "close": close,
  "code": code,
  "collapse-all": collapseAll,
  "delete": deleteIcon,
  "file-css": fileCss,
  "file-go": fileGo,
  "file-html": fileHtml,
  "file-image": fileImage,
  "file-js": fileJs,
  "file-json": fileJson,
  "file-java": fileJava,
  "file-lock": fileLock,
  "file-md": fileMd,
  "file-rust": fileRust,
  "file-shell": fileShell,
  "file-text": fileText,
  "file-toml": fileToml,
  "file-ts": fileTs,
  "file-tsx": fileTsx,
  "file-unknown": fileUnknown,
  "file-yaml": fileYaml,
  "folder": folder,
  "folder-open": folderOpen,
  "history": history,
  "intention-bulb": intentionBulb,
  "more": more,
  "atoll-mark": atollMark,
  "refresh": refresh,
  "send": send,
  "copy": copyIcon,
  "stop": stop,
  "queue": queue,
  "steer": steer,
  "settings": settings,
  "server": server,
  "window-minimize": windowMinimize,
  "window-maximize": windowMaximize,
  "window-restore": windowRestore,
  "impl": impl,
  "tw-agents": twAgents,
  "tw-find": twFind,
  "tw-problems": twProblems,
  "tw-project": twProject,
  "tw-structure": twStructure,
  "tw-terminal": twTerminal,
  "tw-vcs": twVcs,
};

const dynamicIcons: Record<string, unknown> = {};

export function registerIconAsset(name: string, src: unknown): void {
  dynamicIcons[name] = src;
}

export function clearDynamicIcons(): void {
  for (const key of Object.keys(dynamicIcons)) delete dynamicIcons[key];
}

export function iconAsset(name: string): any {
  return dynamicIcons[name] ?? ICONS[name] ?? ICONS["file-unknown"];
}
