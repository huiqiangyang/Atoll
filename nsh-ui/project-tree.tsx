import { Scroll, Text, View, platform } from "nsh";
import { ContextMenu, Dialog, Input, Submenu } from "nsh/base";
import { isAvailable as desktopAvailable, openPath as openSystemPath, revealPath as revealSystemPath } from "nsh/desktop";
import { MenuItem } from "./ui-menu-item";
import { Button } from "./ui-button";
import { M, S, T, disabled, focusRing, fs } from "./theme";
import { Icon } from "./ui";
import { fileIcon } from "./file-icons";
import { pluginFolderIcon } from "./plugin-icons";
import {
  openWithCustomEditor,
  pluginCustomEditorsFor,
  pluginMenus,
  pluginOpenInMenus,
  runPluginCommand,
} from "./plugins";
import type { FileEntry } from "./types";
import { errorText, rpc } from "./rpc";
import {
  activeIndex,
  activeTab,
  expanded,
  isDir,
  moveTabToPane,
  newEntryKind,
  newEntryName,
  newEntryOpen,
  openFile,
  parentPath,
  project,
  relativePath,
  selectedDir,
  showNotice,
  toggleDir,
  tree,
  vcsColor,
} from "./workbench";
import {
  beginDelete,
  beginRename,
  closeFileDialog,
  confirmDelete,
  fileDialog,
  fileOpBusy,
  fileOpError,
  renameDraft,
  submitRename,
} from "./file-ops";
import { openBlame, showFileHistory } from "./git";
import { showTool } from "./tools";

// The project tree keeps IDEA's compact rows on the desktop and grows to a
// thumb-sized row on mobile. The data and actions are shared.
const ROW_HEIGHT = 26;
const MOBILE_ROW_HEIGHT = 44;

export function ProjectTree(props: { mobile?: boolean; onOpen?: (entry: FileEntry) => void } = {}) {
  const roots = () => {
    const current = project();
    return current ? tree()[current.root] ?? [] : [];
  };
  return (
    <View style={{ flex: 1, minHeight: 0 }}>
      <Scroll
        style={{ flex: 1 }}
        contentStyle={{ paddingHorizontal: props.mobile ? 10 : 6, paddingBottom: props.mobile ? 16 : 6 }}
        scrollbar={!props.mobile}
      >
        <If
          when={project()}
          else={
            <View style={{ padding: 12, gap: 5 }}>
              <Text style={{ color: T.muted, fontSize: M.small, fontFamily: T.ui }}>No project open</Text>
              <Text style={{ color: T.faint, fontSize: M.tiny, fontFamily: T.ui }}>
                Use the project menu to open a folder.
              </Text>
            </View>
          }
        >
          <Each of={roots()} key={(entry: FileEntry) => entry.path}>
            {(entry) => (
              <TreeNode
                entry={entry}
                depth={() => 0}
                mobile={!!props.mobile}
                onOpen={props.onOpen}
              />
            )}
          </Each>
        </If>
      </Scroll>
      <FileOperationDialogs />
    </View>
  );
}

function serverIsLocal(): boolean {
  if (!desktopAvailable) return false;
  try {
    const host = new URL(rpc.serverHttpBase).hostname;
    return host === "127.0.0.1" || host === "localhost" || host === "::1" || host === "[::1]";
  } catch {
    return false;
  }
}

function systemRevealLabel(): string {
  if (platform.os === "macos") return "Reveal in Finder";
  if (platform.os === "windows") return "Reveal in File Explorer";
  return "Reveal in File Manager";
}

function startNewEntry(entry: FileEntry, kind: "file" | "dir"): void {
  selectedDir.set(isDir(entry) ? entry.path : parentPath(entry.path));
  newEntryKind.set(kind);
  newEntryName.set("");
  newEntryOpen.set(true);
}

function pluginTreeMenuItems(path: string): ReturnType<typeof pluginMenus> {
  return pluginMenus("projectView.context", {
    editorFocus: false,
    language: null,
    project: !!project(),
    view: "projectView",
  }).map((entry) => ({ ...entry, arg: JSON.stringify({ path, paths: [path] }) }));
}

function menuItem(label: string, icon: string, onSelect: () => void, destructive = false) {
  return (
    <MenuItem
      onSelect={onSelect}
      destructive={destructive}
      style={{
        height: 28,
        flexDirection: "row",
        alignItems: "center",
        gap: 8,
        paddingHorizontal: 9,
        borderRadius: M.controlRadius,
        cursor: "pointer",
      }}
      hoverStyle={{ backgroundColor: T.hover }}
      focusStyle={{ backgroundColor: T.hover }}
      accessibilityLabel={label}
    >
      <Icon name={icon} size={14} />
      <Text
        style={{
          color: destructive ? T.danger : T.fg,
          fontSize: M.small,
          fontFamily: T.ui,
          numberOfLines: 1,
        }}
      >
        {label}
      </Text>
    </MenuItem>
  );
}

export function TreeNode(props: {
  entry: () => FileEntry;
  depth: () => number;
  mobile?: boolean;
  onOpen?: (entry: FileEntry) => void;
}) {
  const entry = () => props.entry();
  const directory = () => isDir(entry());
  const open = () => !!expanded()[entry().path];
  const selected = () => activeTab()?.path === entry().path;
  const rowHeight = () => (props.mobile ? MOBILE_ROW_HEIGHT : ROW_HEIGHT);
  const openIn = () => (directory() ? [] : pluginOpenInMenus(entry().path));
  const openWith = () => (directory() ? [] : pluginCustomEditorsFor(entry().path));
  return (
    <View>
      <ContextMenu
        popupStyle={{
          minWidth: 180,
          padding: 4,
          borderRadius: M.islandRadius,
          borderWidth: 1,
          borderColor: T.borderStrong,
          backgroundColor: T.popup,
          boxShadow: T.shadowMenu,
        }}
        trigger={
          <View
            style={{
              height: rowHeight(),
              flexDirection: "row",
              alignItems: "center",
              borderRadius: props.mobile ? 8 : M.rowRadius,
              backgroundColor: selected() ? T.selected : "transparent",
            }}
          >
            <Button
              onPress={() => {
                if (directory()) {
                  selectedDir.set(entry().path);
                  toggleDir(entry());
                } else {
                  selectedDir.set(parentPath(entry().path));
                  if (props.onOpen) props.onOpen(entry());
                  else void openFile(entry());
                }
              }}
              style={{
                height: rowHeight(),
                flex: 1,
                minWidth: 0,
                flexDirection: "row",
                alignItems: "center",
                gap: props.mobile ? 8 : 4,
                paddingLeft: (props.mobile ? 8 : 4) + props.depth() * (props.mobile ? 14 : 12),
                paddingRight: props.mobile ? 10 : 6,
                borderRadius: props.mobile ? 8 : M.rowRadius,
                cursor: "pointer",
              }}
              hoverStyle={{ backgroundColor: selected() ? T.selectedStrong : T.hover }}
              focusVisibleStyle={focusRing}
              accessibilityLabel={`${directory() ? "Folder" : "File"} ${entry().name}`}
              accessibilityHint="Right-click or long-press for file actions"
            >
              <View style={{ width: props.mobile ? 16 : 12, height: props.mobile ? 16 : 12, alignItems: "center", justifyContent: "center" }}>
                <If when={directory()}>
                  <Icon name={open() ? "chevron-down" : "chevron-right"} size={12} />
                </If>
              </View>
              <Icon name={directory() ? pluginFolderIcon(entry().name, !!expanded()[entry().path]) ?? (open() ? "folder-open" : "folder") : fileIcon(entry().name)} size={props.mobile ? 19 : 16} />
              <Text
                style={{
                  flex: 1,
                  minWidth: 0,
                  color: selected() ? T.fgStrong : vcsColor(entry().path) ?? T.fg,
                  fontSize: props.mobile ? fs(14) : M.ui,
                  fontFamily: T.ui,
                  numberOfLines: 1,
                }}
              >
                {entry().name}
              </Text>
            </Button>
          </View>
        }
      >
        <If when={!directory()}>
          <If when={!props.mobile}>
            {menuItem("Open in Right Split", "split-right", () => {
              void (async () => {
                if (props.onOpen) props.onOpen(entry());
                else await openFile(entry());
                moveTabToPane(activeIndex(), "secondary");
              })();
            })}
          </If>
          {menuItem("Show History", "history", () => {
            showFileHistory(entry().path);
            showTool("history");
          })}
          {menuItem("Annotate with Git Blame", "tw-vcs", () => void openBlame(entry().path))}
          <If when={openWith().length > 0}>
            <Submenu trigger={menuItem("Open With", "file-text", () => {})}>
              {menuItem("Text Editor", "file-text", () => void openWithCustomEditor(entry().path, null))}
              <Each of={openWith()} key={(editor) => `${editor.pluginId}:${editor.id}`}>
                {(editor) => menuItem(editor().title, "file-text", () => void openWithCustomEditor(entry().path, editor()))}
              </Each>
            </Submenu>
          </If>
          <If when={openIn().length > 0}>
            <Submenu trigger={menuItem("Open In", "chevron-right", () => {})}>
              <Each of={openIn()} key={(item) => `${item.pluginId}:${item.command}`}>
                {(item) => menuItem(item().label, "file-text", () => void runPluginCommand(item().pluginId, item().command, item().arg))}
              </Each>
            </Submenu>
          </If>
        </If>
        <If when={serverIsLocal()}>
          {menuItem("Open in Default App", "file-text", () => {
            void openSystemPath(entry().path).catch((error) =>
              showNotice(`Cannot open ${entry().name}: ${errorText(error)}`),
            );
          })}
          {menuItem(systemRevealLabel(), "folder-open", () => {
            void revealSystemPath(entry().path).catch((error) =>
              showNotice(`Cannot reveal ${entry().name}: ${errorText(error)}`),
            );
          })}
        </If>
        {menuItem("Rename", "file-text", () => beginRename(entry().path))}
        {menuItem("Delete", "delete", () => beginDelete(entry().path), true)}
        {menuItem("New File", "add", () => startNewEntry(entry(), "file"))}
        {menuItem("New Folder", "folder", () => startNewEntry(entry(), "dir"))}
        <If when={pluginTreeMenuItems(entry().path).length > 0}>
          <View style={{ height: 1, backgroundColor: T.border, marginVertical: 3 }} />
          <Each of={pluginTreeMenuItems(entry().path)} key={(item) => `${item.pluginId}:${item.command}`}>
            {(item) => menuItem(item().label, "file-text", () => void runPluginCommand(item().pluginId, item().command, item().arg))}
          </Each>
        </If>
      </ContextMenu>
      <If when={directory() && open()}>
        <Each of={tree()[entry().path] ?? []} key={(child: FileEntry) => child.path}>
          {(child) => (
            <TreeNode
              entry={child}
              depth={() => props.depth() + 1}
              mobile={props.mobile}
              onOpen={props.onOpen}
            />
          )}
        </Each>
      </If>
    </View>
  );
}

function dialogStyle() {
  return {
  width: 440,
  maxWidth: "92%" as const,
  margin: "auto" as const,
  borderRadius: M.islandRadius,
  borderWidth: 1,
  get borderColor() {
    return T.borderStrong;
  },
  get backgroundColor() {
    return T.popup;
  },
  overflow: "hidden" as const,
  boxShadow: T.shadowDialog,
  };
}

function inputStyle() {
  return {
  height: 30,
  paddingHorizontal: 9,
  borderRadius: M.controlRadius,
  borderWidth: 1,
  get borderColor() {
    return T.borderStrong;
  },
  get backgroundColor() {
    return T.island;
  },
  get color() {
    return T.fg;
  },
  fontSize: M.ui,
  fontFamily: T.ui,
  get placeholderColor() {
    return T.faint;
  },
  };
}

export function FileOperationDialogs() {
  const dialog = () => fileDialog();
  const rename = () => dialog()?.kind === "rename";
  const remove = () => dialog()?.kind === "delete";
  return (
    <View>
      <Dialog
        open={rename()}
        animation="fade"
        role="dialog"
        accessibilityLabel="Rename"
        onOpenChange={(event) => {
          if (!event.open) closeFileDialog();
        }}
        backdropStyle={{ backgroundColor: T.scrim }}
        style={{ ...dialogStyle() }}
      >
        <View style={{ padding: 20, gap: 11 }}>
          <Text style={{ color: T.fgStrong, fontSize: fs(15), fontWeight: "600", fontFamily: T.ui }}>
            Rename {dialog()?.name ?? ""}
          </Text>
          <Text style={{ color: T.muted, fontSize: M.small, fontFamily: T.ui, numberOfLines: 1 }}>
            In {relativePath(parentPath(dialog()?.path ?? "")) || "project"}
          </Text>
          <Input autoCorrect={false}
            value={renameDraft()}
            onChange={({ value }) => renameDraft.set(value)}
            onSubmit={() => void submitRename()}
            accessibilityLabel="New name"
            placeholder="new-name"
            autoFocus
            selectTextOnFocus
            autoComplete="off"
            autoCapitalize="none"
            style={{ ...inputStyle() }}
            focusStyle={{ borderColor: T.accent }}
          />
          <If when={fileOpError()}>
            <Text style={{ color: T.danger, fontSize: M.small, fontFamily: T.ui }}>
              {fileOpError()}
            </Text>
          </If>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8, marginTop: 2 }}>
            <Text style={{ flex: 1, minWidth: 0, color: T.faint, fontSize: M.tiny, fontFamily: T.ui }}>
              {fileOpBusy() ? "Renaming…" : ""}
            </Text>
            <Button
              onPress={closeFileDialog}
              disabled={fileOpBusy()}
              style={[S.button, { height: 28 }]}
              hoverStyle={S.buttonHover}
              disabledStyle={disabled}
              focusVisibleStyle={focusRing}
              accessibilityLabel="Cancel"
            >
              <Text style={S.ghostLabel}>Cancel</Text>
            </Button>
            <Button
              onPress={() => void submitRename()}
              disabled={!renameDraft().trim() || fileOpBusy()}
              style={{
                height: 28,
                paddingHorizontal: 14,
                borderRadius: M.controlRadius,
                backgroundColor: T.accent,
                cursor: "pointer",
              }}
              hoverStyle={{ filter: "brightness(1.08)" }}
              disabledStyle={disabled}
              focusVisibleStyle={focusRing}
              accessibilityLabel="Rename"
            >
              <Text style={{ color: T.onAccent, fontSize: M.small, fontWeight: "600", fontFamily: T.ui }}>
                Rename
              </Text>
            </Button>
          </View>
        </View>
      </Dialog>

      <Dialog
        open={remove()}
        animation="fade"
        role="dialog"
        accessibilityLabel="Delete"
        onOpenChange={(event) => {
          if (!event.open) closeFileDialog();
        }}
        backdropStyle={{ backgroundColor: T.scrim }}
        style={{ ...dialogStyle() }}
      >
        <View style={{ padding: 20, gap: 12 }}>
          <Text style={{ color: T.fgStrong, fontSize: fs(15), fontWeight: "600", fontFamily: T.ui }}>
            Delete {dialog()?.name ?? ""}?
          </Text>
          <Text style={{ color: T.muted, fontSize: M.ui, lineHeight: fs(19), fontFamily: T.ui }}>
            {(() => {
              const path = dialog()?.path ?? "";
              const folder = Object.values(tree()).some((entries) => entries.some((entry) => entry.path === path && isDir(entry)));
              return folder
                ? `${relativePath(path)} and everything inside it will be deleted. This cannot be undone.`
                : `${relativePath(path)} will be deleted from disk. This cannot be undone.`;
            })()}
          </Text>
          <If when={fileOpError()}>
            <Text style={{ color: T.danger, fontSize: M.small, fontFamily: T.ui }}>
              {fileOpError()}
            </Text>
          </If>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8, marginTop: 2 }}>
            <Text style={{ flex: 1, minWidth: 0, color: T.faint, fontSize: M.tiny, fontFamily: T.ui }}>
              {fileOpBusy() ? "Deleting…" : ""}
            </Text>
            <Button
              onPress={closeFileDialog}
              disabled={fileOpBusy()}
              style={[S.button, { height: 28 }]}
              hoverStyle={S.buttonHover}
              disabledStyle={disabled}
              focusVisibleStyle={focusRing}
              accessibilityLabel="Cancel"
            >
              <Text style={S.ghostLabel}>Cancel</Text>
            </Button>
            <Button
              onPress={() => void confirmDelete()}
              disabled={fileOpBusy()}
              style={{
                height: 28,
                paddingHorizontal: 14,
                borderRadius: M.controlRadius,
                backgroundColor: T.danger,
                cursor: "pointer",
              }}
              hoverStyle={{ filter: "brightness(1.08)" }}
              disabledStyle={disabled}
              focusVisibleStyle={focusRing}
              accessibilityLabel="Delete"
            >
              <Text style={{ color: T.onDanger, fontSize: M.small, fontWeight: "600", fontFamily: T.ui }}>
                Delete
              </Text>
            </Button>
          </View>
        </View>
      </Dialog>
    </View>
  );
}

export function collapseAll(): void {
  const current = project();
  expanded.set(current ? { [current.root]: true } : {});
}
