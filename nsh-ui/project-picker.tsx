// Folder browser for the Open Project flow. Typing an absolute path is the
// exception; most people want to walk the host's directories and pick one.
import { Scroll, Text, View, signal } from "nsh";
import { Dialog } from "nsh/base";
import { Button } from "./ui-button";
import { Icon, IconButton } from "./ui";
import { M, T, disabled, focusRing, fs } from "./theme";
import { errorText, rpc } from "./rpc";
import { compareEntries, isDir, pathInput, recentProjects } from "./workbench";
import type { FileEntry } from "./types";

export const folderPickerOpen = signal(false);
const browsePath = signal("");
const browseEntries = signal<FileEntry[]>([]);
const browseLoading = signal(false);
const browseError = signal("");

function startPath(): string {
  const typed = pathInput().trim();
  if (typed) return typed;
  const recent = recentProjects()[0]?.path;
  return recent || rpc.serverHome || "/";
}

export async function browseTo(path: string): Promise<void> {
  browsePath.set(path);
  browseLoading.set(true);
  browseError.set("");
  try {
    const entries = await rpc.invoke<FileEntry[]>("fs_read_dir", { path });
    browseEntries.set(
      entries.filter(isDir).sort((a, b) => compareEntries(a, b)),
    );
  } catch (error) {
    browseEntries.set([]);
    browseError.set(errorText(error));
  } finally {
    browseLoading.set(false);
  }
}

export async function openFolderPicker(): Promise<void> {
  folderPickerOpen.set(true);
  await browseTo(startPath());
  if (browseError()) {
    const fallback = recentProjects()[0]?.path || rpc.serverHome || "/";
    if (fallback !== browsePath()) await browseTo(fallback);
  }
}

export function pickProjectFolder(path: string): void {
  pathInput.set(path);
  folderPickerOpen.set(false);
}

function ShortcutButton(props: { label: string; onPress: () => void }) {
  return (
    <Button
      onPress={props.onPress}
      style={{
        height: 24,
        paddingHorizontal: 8,
        borderRadius: M.controlRadius,
        cursor: "pointer",
      }}
      hoverStyle={{ backgroundColor: T.hover }}
      focusVisibleStyle={focusRing}
      accessibilityLabel={props.label}
    >
      <Text style={{ color: T.link, fontSize: M.tiny, fontFamily: T.ui }}>{props.label}</Text>
    </Button>
  );
}

function parentOf(path: string): string {
  const clean = path.replace(/[\\/]+$/, "");
  if (/^[A-Za-z]:$/.test(clean)) return `${clean}\\`;
  const index = Math.max(clean.lastIndexOf("/"), clean.lastIndexOf("\\"));
  if (index < 0) return clean;
  return index === 0 ? clean.slice(0, 1) : clean.slice(0, index);
}

export function ProjectFolderPicker() {
  const home = () => rpc.serverHome || "/";
  const root = "/";
  const up = () => parentOf(browsePath());
  const canUp = () => !!browsePath() && up() !== browsePath();
  return (
    <Dialog
      open={folderPickerOpen()}
      animation="fade"
      accessibilityLabel="Choose project folder"
      onOpenChange={(event) => {
        if (!event.open) folderPickerOpen.set(false);
      }}
      backdropStyle={{ backgroundColor: T.scrim }}
      style={{
        width: 600,
        maxWidth: "92%",
        maxHeight: "76%",
        margin: "auto",
        borderRadius: M.islandRadius,
        borderWidth: 1,
        borderColor: T.borderStrong,
        backgroundColor: T.popup,
        overflow: "hidden",
        boxShadow: T.shadowDialog,
      }}
    >
      <View style={{ padding: 18, gap: 10 }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
          <Icon name="folder" size={18} />
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={{ color: T.fgStrong, fontSize: fs(15), fontWeight: "600", fontFamily: T.ui }}>
              Open Project
            </Text>
            <Text style={{ color: T.muted, fontSize: M.tiny, fontFamily: T.ui, numberOfLines: 1 }}>
              Choose a folder on the atoll-server host
            </Text>
          </View>
          <ShortcutButton label="Home" onPress={() => void browseTo(home())} />
          <ShortcutButton label="Root" onPress={() => void browseTo(root)} />
        </View>
        <View
          style={{
            height: 30,
            flexDirection: "row",
            alignItems: "center",
            gap: 6,
            paddingHorizontal: 7,
            borderRadius: M.controlRadius,
            borderWidth: 1,
            borderColor: T.borderStrong,
            backgroundColor: T.island,
          }}
        >
          <IconButton
            icon="chevron-left"
            label="Parent folder"
            size={12}
            disabled={!canUp()}
            style={{ width: 20, height: 20 }}
            onPress={() => {
              if (canUp()) void browseTo(up());
            }}
          />
          <Icon name="folder" size={13} opacity={0.75} />
          <Text
            style={{ flex: 1, minWidth: 0, color: T.fg, fontSize: M.tiny, fontFamily: T.mono, numberOfLines: 1 }}
          >
            {browsePath() || "…"}
          </Text>
        </View>
        <If when={!!browseError()}>
          <Text style={{ color: T.danger, fontSize: M.tiny, fontFamily: T.ui }}>{browseError()}</Text>
        </If>
        <View
          style={{
            flex: 1,
            minHeight: 220,
            maxHeight: 330,
            borderWidth: 1,
            borderColor: T.border,
            borderRadius: M.controlRadius,
            backgroundColor: T.island,
            overflow: "hidden",
          }}
        >
          <If
            when={!browseLoading()}
            else={
              <View style={{ flex: 1, alignItems: "center", justifyContent: "center", padding: 20 }}>
                <Text style={{ color: T.muted, fontSize: M.small, fontFamily: T.ui }}>Reading folders…</Text>
              </View>
            }
          >
            <If
              when={browseEntries().length > 0}
              else={
                <View style={{ flex: 1, alignItems: "center", justifyContent: "center", padding: 20 }}>
                  <Text style={{ color: T.faint, fontSize: M.small, fontFamily: T.ui }}>
                    No subfolders here. You can still select this folder.
                  </Text>
                </View>
              }
            >
              <Scroll style={{ flex: 1 }} scrollbar={true}>
                <Each of={browseEntries()} key={(entry) => entry.path}>
                  {(entry) => (
                    <Button
                      onPress={() => void browseTo(entry().path)}
                      accessibilityLabel={`Open folder ${entry().name}`}
                      style={{
                        height: 28,
                        flexDirection: "row",
                        alignItems: "center",
                        gap: 7,
                        paddingHorizontal: 9,
                        cursor: "pointer",
                      }}
                      hoverStyle={{ backgroundColor: T.hover }}
                      focusVisibleStyle={focusRing}
                    >
                      <Icon name="folder" size={14} opacity={0.8} />
                      <Text
                        style={{ flex: 1, minWidth: 0, color: T.fg, fontSize: M.small, fontFamily: T.ui, numberOfLines: 1 }}
                      >
                        {entry().name}
                      </Text>
                      <Icon name="chevron-right" size={11} opacity={0.4} />
                    </Button>
                  )}
                </Each>
              </Scroll>
            </If>
          </If>
        </View>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
          <Text style={{ flex: 1, minWidth: 0, color: T.faint, fontSize: M.tiny, fontFamily: T.ui, numberOfLines: 1 }}>
            {browsePath()}
          </Text>
          <Button
            onPress={() => folderPickerOpen.set(false)}
            style={{ height: 28, paddingHorizontal: 12, borderRadius: M.controlRadius, cursor: "pointer" }}
            hoverStyle={{ backgroundColor: T.hover }}
            focusVisibleStyle={focusRing}
            accessibilityLabel="Cancel folder picker"
          >
            <Text style={{ color: T.muted, fontSize: M.small, fontFamily: T.ui }}>Cancel</Text>
          </Button>
          <Button
            onPress={() => pickProjectFolder(browsePath())}
            disabled={!browsePath() || browseLoading() || !!browseError()}
            style={{
              height: 28,
              paddingHorizontal: 14,
              borderRadius: M.controlRadius,
              cursor: "pointer",
              backgroundColor: T.accent,
            }}
            hoverStyle={{ filter: "brightness(1.08)" }}
            disabledStyle={disabled}
            focusVisibleStyle={focusRing}
            accessibilityLabel="Select this folder"
          >
            <Text style={{ color: T.onAccent, fontSize: M.small, fontWeight: "600", fontFamily: T.ui }}>
              Select Folder
            </Text>
          </Button>
        </View>
      </View>
    </Dialog>
  );
}
