// Mobile Files: project identity header, recessed search, grouped recent files
// and the shared project tree.
import { Text, View, effect } from "nsh";
import { Button } from "./ui-button";
import { Icon, IconButton, ProjectAvatar, projectLabel } from "./ui";
import { T, focusRing } from "./theme";
import {
  MOBILE,
  MobileHairline,
  MobileRootHeader,
  MobileSearchButton,
  MobileSectionHeader,
  MobileSurface,
  mobileCardBorder,
  mobileDirName,
} from "./mobile-ui";
import { ProjectTree } from "./project-tree";
import { fileIcon } from "./file-icons";
import {
  baseName,
  newEntryKind,
  newEntryName,
  newEntryOpen,
  openPalette,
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
      <MobileRootHeader
        title={projectLabel()}
        subtitle={mobileFilesSubtitle() || "Files"}
        leading={<ProjectAvatar name={projectLabel()} size={28} />}
        onTitlePress={() => welcome.set(true)}
      >
        <IconButton
          icon="refresh"
          label="Refresh files"
          size={17}
          style={{
            width: 36,
            height: 36,
            borderRadius: 10,
            borderWidth: 1,
            borderColor: mobileCardBorder(),
            backgroundColor: T.elev,
          }}
          onPress={() => refreshLoadedDirs()}
        />
        <IconButton
          icon="add"
          label="New file or folder"
          size={18}
          onAccent
          style={{
            width: 36,
            height: 36,
            borderRadius: 11,
            backgroundColor: T.accent,
          }}
          onPress={newFile}
        />
      </MobileRootHeader>
      <MobileSearchButton placeholder="Search files, symbols and actions…" onPress={() => openPalette("everywhere")} />
      <If when={mobileRecentFiles().length > 0}>
        <Button
          onPress={() => mobileRecentOpen.update((value) => !value)}
          style={{
            height: MOBILE.sectionBar,
            marginTop: 8,
            flexDirection: "row",
            alignItems: "center",
            gap: 6,
            paddingHorizontal: MOBILE.page + 2,
            cursor: "pointer",
          }}
          hoverStyle={{ backgroundColor: T.hover }}
          focusVisibleStyle={focusRing}
          accessibilityLabel={mobileRecentOpen() ? "Collapse recent files" : "Expand recent files"}
        >
          <Icon name={mobileRecentOpen() ? "chevron-down" : "chevron-right"} size={12} opacity={0.6} />
          <Text style={{ flex: 1, color: T.muted, fontSize: MOBILE.label, fontWeight: "600", fontFamily: T.ui }}>
            Recent
          </Text>
          <Text style={{ color: T.subtle, fontSize: MOBILE.micro, fontFamily: T.mono }}>
            {String(mobileRecentFiles().length)}
          </Text>
        </Button>
        <If when={mobileRecentOpen()}>
          <MobileSurface style={{ marginBottom: 4 }}>
            <Each of={mobileRecentFiles()} key={(path) => path}>
              {(path) => {
                const rel = () => relativePath(path());
                const dir = () => mobileDirName(rel());
                return (
                  <View>
                    <If when={mobileRecentFiles()[0] !== path()}>
                      <MobileHairline inset={44} />
                    </If>
                    <Button
                      onPress={() => props.onOpenPath(path())}
                      style={{
                        minHeight: 48,
                        paddingHorizontal: 14,
                        paddingVertical: 8,
                        flexDirection: "row",
                        alignItems: "center",
                        gap: 11,
                        cursor: "pointer",
                      }}
                      hoverStyle={{ backgroundColor: T.hover }}
                      focusVisibleStyle={focusRing}
                      accessibilityLabel={`Open recent ${rel()}`}
                    >
                      <Icon name={fileIcon(path())} size={18} />
                      <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                        <Text
                          style={{
                            color: T.fg,
                            fontSize: MOBILE.row,
                            fontWeight: "500",
                            fontFamily: T.ui,
                            numberOfLines: 1,
                          }}
                        >
                          {baseName(path())}
                        </Text>
                        <If when={!!dir()}>
                          <Text
                            style={{
                              color: T.subtle,
                              fontSize: MOBILE.micro,
                              fontFamily: T.mono,
                              numberOfLines: 1,
                            }}
                          >
                            {dir()}
                          </Text>
                        </If>
                      </View>
                    </Button>
                  </View>
                );
              }}
            </Each>
          </MobileSurface>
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
