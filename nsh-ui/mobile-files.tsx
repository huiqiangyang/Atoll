// Mobile Files: a search entry, recent files and the shared project tree.
import { Text, View, effect } from "nsh";
import { Button } from "./ui-button";
import { Icon, projectLabel } from "./ui";
import { M, T, focusRing } from "./theme";
import { MOBILE, MobileSectionHeader, MobileSearchButton, MobileTopBar } from "./mobile-ui";
import { ProjectTree } from "./project-tree";
import { fileIcon } from "./file-icons";
import {
  baseName,
  newEntryKind,
  newEntryName,
  newEntryOpen,
  openFile,
  openPalette,
  openPath,
  project,
  refreshLoadedDirs,
  relativePath,
  selectedDir,
  welcome,
} from "./workbench";
import { loadMobileRecentFiles, mobileChangeCount, mobileFilesSubtitle, mobileRecentFiles, mobileRecentOpen } from "./mobile-model";
import type { FileEntry } from "./types";

function newFile(): void {
  if (!project()) {
    welcome.set(true);
    return;
  }
  selectedDir.set(project()!.root);
  newEntryKind.set("file");
  newEntryName.set("");
  newEntryOpen.set(true);
}

export function MobileFiles(props: { onOpen: (entry: FileEntry) => void; onOpenPath: (path: string) => void }) {
  effect(() => {
    void loadMobileRecentFiles();
  });
  return (
    <View style={{ flex: 1, minHeight: 0, backgroundColor: T.island }}>
      <MobileTopBar
        title="Files"
        subtitle={mobileFilesSubtitle() || projectLabel()}
        onTitlePress={() => welcome.set(true)}
      >
        <IconButtonLike icon="refresh" label="Refresh files" onPress={() => refreshLoadedDirs()} />
        <IconButtonLike icon="add" label="New file or folder" onPress={newFile} />
      </MobileTopBar>
      <MobileSearchButton placeholder="Search files, symbols and actions…" onPress={() => openPalette("everywhere")} />
      <If when={mobileRecentFiles().length > 0}>
        <Button
          onPress={() => mobileRecentOpen.update((value) => !value)}
          style={{
            height: 40,
            flexDirection: "row",
            alignItems: "center",
            gap: 6,
            paddingHorizontal: MOBILE.page,
            cursor: "pointer",
          }}
          hoverStyle={{ backgroundColor: T.hover }}
          focusVisibleStyle={focusRing}
          accessibilityLabel={mobileRecentOpen() ? "Collapse recent files" : "Expand recent files"}
        >
          <Text style={{ flex: 1, color: T.subtle, fontSize: MOBILE.section, fontWeight: "700", fontFamily: T.ui }}>
            RECENT
          </Text>
          <Text style={{ color: T.faint, fontSize: MOBILE.meta, fontFamily: T.mono }}>
            {String(mobileRecentFiles().length)}
          </Text>
          <Icon name={mobileRecentOpen() ? "chevron-down" : "chevron-right"} size={13} opacity={0.65} />
        </Button>
        <If when={mobileRecentOpen()}>
        <Each of={mobileRecentFiles()} key={(path) => path}>
          {(path) => (
            <Button
              onPress={() => props.onOpenPath(path())}
              style={{
                height: 48,
                marginHorizontal: 8,
                paddingHorizontal: 8,
                flexDirection: "row",
                alignItems: "center",
                gap: 9,
                borderRadius: 8,
                cursor: "pointer",
              }}
              hoverStyle={{ backgroundColor: T.hover }}
              focusVisibleStyle={focusRing}
              accessibilityLabel={`Open recent ${relativePath(path())}`}
            >
              <Icon name={fileIcon(path())} size={18} />
              <View style={{ flex: 1, minWidth: 0, gap: 1 }}>
                <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <TextLine text={baseName(path())} strong />
                  </View>
                  <Icon name="chevron-right" size={13} opacity={0.45} />
                </View>
                <TextLine text={relativePath(path())} muted />
              </View>
            </Button>
          )}
        </Each>
        </If>
      </If>
      <MobileSectionHeader
        title="Project"
        detail={mobileChangeCount() ? `${mobileChangeCount()} change${mobileChangeCount() === 1 ? "" : "s"}` : ""}
      />
      <View style={{ flex: 1, minHeight: 0 }}>
        <ProjectTree mobile onOpen={props.onOpen} />
      </View>
    </View>
  );
}

function TextLine(props: { text: string; strong?: boolean; muted?: boolean }) {
  return (
    <View style={{ flexDirection: "row" }}>
      <Text
        style={{
          color: props.strong ? T.fg : props.muted ? T.faint : T.muted,
          fontSize: props.strong ? MOBILE.row : MOBILE.meta,
          fontFamily: props.strong ? T.ui : T.mono,
          numberOfLines: 1,
        }}
      >
        {props.text}
      </Text>
    </View>
  );
}

function IconButtonLike(props: { icon: string; label: string; onPress: () => void }) {
  return (
    <Button
      onPress={props.onPress}
      style={{ width: MOBILE.iconButton, height: MOBILE.iconButton, borderRadius: M.controlRadius, alignItems: "center", justifyContent: "center", cursor: "pointer" }}
      hoverStyle={{ backgroundColor: T.hover }}
      focusVisibleStyle={focusRing}
      accessibilityLabel={props.label}
    >
      <Icon name={props.icon} size={18} />
    </Button>
  );
}
