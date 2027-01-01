// Git Log detail workspace. On desktop, selecting a commit uses the main area
// for the diff and reserves a bottom strip for changed files and commit info.
// On mobile, it switches to a full-screen phone layout: Files / Details tabs
// with a pushed full-screen diff when a file is tapped.
import { Scroll, Text, View, signal } from "nsh";
import { Button } from "./ui-button";
import { M, T, focusRing, fs } from "./theme";
import { Icon, IconButton } from "./ui";
import { Splitter } from "./splitter";
import { formatDateTime } from "./format";
import { DEFAULT_COMMIT_DETAILS, DEFAULT_COMMIT_FILES, commitDetailsHeight, commitFilesRatio, saveLayout } from "./layout";
import { CommitDiffPane } from "./commit-diff-pane";
import { closeCommitDetails, commitDetails, commitFileDiff, openCommitDiff, type CommitFile } from "./git";
import { baseName } from "./workbench";
import {
  MOBILE,
  MobileHairline,
  MobileSegment,
  MobileSurface,
  MobileTopBar,
  mobileDirName,
  mobileToneWash,
} from "./mobile-ui";

const dragging = signal<"details" | "files" | null>(null);
const workspaceWidth = signal(0);
const workspaceHeight = signal(0);
const mobileSection = signal<"files" | "details">("files");

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, Math.round(value)));
}

function maxDetailsHeight(): number {
  return Math.max(140, workspaceHeight() - 170);
}

type Drag =
  | { kind: "details"; startX: number; startY: number; active: boolean; startHeight: number }
  | { kind: "files"; startX: number; startY: number; active: boolean; startRatio: number };

let drag: Drag | null = null;

function begin(kind: "details" | "files", page: { x: number; y: number }): void {
  if (kind === "details") drag = { kind, startX: page.x, startY: page.y, active: false, startHeight: commitDetailsHeight() };
  else drag = { kind, startX: page.x, startY: page.y, active: false, startRatio: commitFilesRatio() };
}

function move(page: { x: number; y: number }): void {
  if (!drag) return;
  if (!drag.active) {
    if (Math.hypot(page.x - drag.startX, page.y - drag.startY) <= 4) return;
    drag = { ...drag, active: true };
    dragging.set(drag.kind);
  }
  if (drag.kind === "details") {
    commitDetailsHeight.set(clamp(drag.startHeight - (page.y - drag.startY), 140, maxDetailsHeight()));
    return;
  }
  if (workspaceWidth() <= 0) return;
  commitFilesRatio.set(Math.max(0.24, Math.min(0.68, drag.startRatio + (page.x - drag.startX) / workspaceWidth())));
}

function resetDrag(): void {
  drag = null;
  dragging.set(null);
}

function end(): void {
  if (!drag) return;
  const active = drag.active;
  resetDrag();
  if (active) void saveLayout();
}

function SectionHeader(props: { title: string; detail?: string }) {
  return (
    <View style={{ height: 26, flexShrink: 0, flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 10, backgroundColor: T.elev, borderBottomWidth: 1, borderBottomColor: T.border }}>
      <Text style={{ flex: 1, minWidth: 0, color: T.subtle, fontSize: M.tiny, fontWeight: "700", fontFamily: T.ui, numberOfLines: 1 }}>
        {props.title}
      </Text>
      <If when={props.detail}>
        <Text style={{ color: T.faint, fontSize: M.tiny, fontFamily: T.mono, numberOfLines: 1 }}>
          {props.detail ?? ""}
        </Text>
      </If>
    </View>
  );
}

function commitKindBadge(kind: string): { letter: string; tone: "accent" | "success" | "danger" | "neutral" } {
  const k = kind.toLowerCase();
  if (k.startsWith("a")) return { letter: "A", tone: "success" };
  if (k.startsWith("d")) return { letter: "D", tone: "danger" };
  if (k.startsWith("r")) return { letter: "R", tone: "accent" };
  return { letter: (kind[0] ?? "M").toUpperCase(), tone: "accent" };
}

function MobileCommitWorkspace() {
  const details = () => commitDetails();
  const commit = () => details()?.commit;
  const files = () => details()?.files ?? [];
  const parents = () => commit()?.parents ?? [];
  return (
    <View style={{ flex: 1, minHeight: 0, flexDirection: "column", backgroundColor: T.island }}>
      <If
        when={commitFileDiff()}
        else={
          <View style={{ flex: 1, minHeight: 0, flexDirection: "column" }}>
            <MobileTopBar
              title={commit()?.shortId ?? "Commit"}
              subtitle={commit()?.summary ?? ""}
              onBack={closeCommitDetails}
            />
            <View style={{ paddingHorizontal: MOBILE.page, paddingTop: 10, paddingBottom: 8 }}>
              <MobileSegment
                value={() => mobileSection()}
                onChange={(value) => mobileSection.set(value)}
                options={[
                  { value: "files", label: `Files (${files().length})` },
                  { value: "details", label: "Details" },
                ]}
              />
            </View>
            <Scroll style={{ flex: 1, minHeight: 0 }} contentStyle={{ paddingTop: 4, paddingBottom: 20 }} scrollbar={false}>
              <If when={mobileSection() === "files"}>
                <If
                  when={files().length > 0}
                  else={
                    <Text style={{ padding: MOBILE.page, color: T.subtle, fontSize: MOBILE.body, fontFamily: T.ui }}>
                      No changed files in this commit.
                    </Text>
                  }
                >
                  <MobileSurface>
                    <Each of={files()} key={(file: CommitFile) => file.path}>
                      {(file) => {
                        const badge = () => commitKindBadge(file().kind);
                        const wash = () => mobileToneWash(badge().tone);
                        const dir = () => mobileDirName(file().relPath);
                        return (
                          <View>
                            <If when={files()[0]?.path !== file().path}>
                              <MobileHairline inset={50} />
                            </If>
                            <Button
                              onPress={() => {
                                const current = details();
                                if (current) void openCommitDiff(current.commit, file());
                              }}
                              accessibilityLabel={`Open changes in ${file().relPath}`}
                              style={{
                                minHeight: 54,
                                flexDirection: "row",
                                alignItems: "center",
                                gap: 11,
                                paddingHorizontal: 13,
                                paddingVertical: 8,
                                cursor: "pointer",
                              }}
                              hoverStyle={{ backgroundColor: T.hover }}
                              focusVisibleStyle={focusRing}
                            >
                              <View
                                style={{
                                  width: 26,
                                  height: 26,
                                  borderRadius: 8,
                                  borderWidth: 1,
                                  borderColor: wash().border,
                                  alignItems: "center",
                                  justifyContent: "center",
                                  backgroundColor: wash().bg,
                                  flexShrink: 0,
                                }}
                              >
                                <Text style={{ color: wash().fg, fontSize: MOBILE.micro, fontWeight: "700", fontFamily: T.mono }}>
                                  {badge().letter}
                                </Text>
                              </View>
                              <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                                <Text style={{ color: T.fg, fontSize: MOBILE.row, fontWeight: "500", fontFamily: T.ui, numberOfLines: 1 }}>
                                  {baseName(file().path)}
                                </Text>
                                <If when={!!dir()}>
                                  <Text style={{ color: T.subtle, fontSize: MOBILE.micro, fontFamily: T.mono, numberOfLines: 1 }}>
                                    {dir()}
                                  </Text>
                                </If>
                              </View>
                              <Icon name="chevron-right" size={14} opacity={0.45} />
                            </Button>
                          </View>
                        );
                      }}
                    </Each>
                  </MobileSurface>
                </If>
              </If>
              <If when={mobileSection() === "details"}>
                <MobileSurface style={{ padding: 14, gap: 10 }}>
                  <Text style={{ color: T.fgStrong, fontSize: MOBILE.title, lineHeight: fs(22), fontWeight: "600", fontFamily: T.ui }}>
                    {commit()?.summary ?? ""}
                  </Text>
                  <Text style={{ color: T.muted, fontSize: MOBILE.body, fontFamily: T.ui }}>
                    {`${commit()?.author ?? ""} · ${formatDateTime(commit()?.timeMs ?? null)}`}
                  </Text>
                  <View style={{ height: 1, backgroundColor: T.border }} />
                  <View style={{ gap: 6 }}>
                    <Text style={{ color: T.subtle, fontSize: MOBILE.micro, fontFamily: T.mono }}>
                      {commit()?.id ?? ""}
                    </Text>
                    <If when={details()?.branches?.length}>
                      <Text style={{ color: T.link, fontSize: MOBILE.label, lineHeight: fs(18), fontFamily: T.ui }}>
                        {`Branches: ${details()?.branches.join(", ")}`}
                      </Text>
                    </If>
                    <If when={parents().length > 0}>
                      <Text style={{ color: T.subtle, fontSize: MOBILE.micro, fontFamily: T.mono }}>
                        {`Parent: ${parents()[0].slice(0, 8)}${parents().length > 1 ? ` +${parents().length - 1}` : ""}`}
                      </Text>
                    </If>
                  </View>
                  <If when={!!details()?.message && details()?.message.trim() !== commit()?.summary?.trim()}>
                    <View style={{ height: 1, backgroundColor: T.border }} />
                    <Text style={{ color: T.fg, fontSize: MOBILE.body, lineHeight: fs(20), fontFamily: T.mono }}>
                      {details()?.message ?? ""}
                    </Text>
                  </If>
                </MobileSurface>
              </If>
            </Scroll>
          </View>
        }
      >
        <CommitDiffPane mobile />
      </If>
    </View>
  );
}

export function CommitWorkspace(props: { mobile?: boolean } = {}) {
  if (props.mobile) return <MobileCommitWorkspace />;
  const details = () => commitDetails();
  const commit = () => details()?.commit;
  const selected = (file: CommitFile) => commitFileDiff()?.file.path === file.path;
  const parents = () => commit()?.parents ?? [];
  return (
    <View
      style={{ flex: 1, minHeight: 0, flexDirection: "column", position: "relative", backgroundColor: T.island }}
      onLayout={({ bounds }) => {
        workspaceWidth.set(bounds.size.width);
        workspaceHeight.set(bounds.size.height);
        if (commitDetailsHeight() > maxDetailsHeight()) commitDetailsHeight.set(maxDetailsHeight());
      }}
      onMouseMove={(event) => move(event.pagePosition)}
      onMouseUp={end}
      onMouseLeave={end}
    >
      <View style={{ flex: 1, minHeight: 0, flexDirection: "column" }}>
        <If
          when={commitFileDiff()}
          else={
            <View style={{ flex: 1, alignItems: "center", justifyContent: "center", gap: 6, padding: 24 }}>
              <Icon name="tw-vcs" size={24} opacity={0.4} />
              <Text style={{ color: T.muted, fontSize: M.small, fontFamily: T.ui }}>
                Select a changed file below to view its diff
              </Text>
              <Text style={{ color: T.faint, fontSize: M.tiny, fontFamily: T.ui }}>
                Changed files are at the bottom left, commit information at the bottom right
              </Text>
            </View>
          }
        >
          <CommitDiffPane />
        </If>
      </View>

      <Splitter
        orientation="horizontal"
        active={dragging() === "details"}
        label="Resize commit details"
        onPressDown={(event) => begin("details", event.pagePosition)}
        onPress={(event) => {
          if (event.clickCount === 2) {
            resetDrag();
            commitDetailsHeight.set(DEFAULT_COMMIT_DETAILS);
            void saveLayout();
          }
        }}
      />

      <View style={{ height: commitDetailsHeight(), flexShrink: 0, minHeight: 0, flexDirection: "column", borderTopWidth: 1, borderTopColor: T.border, backgroundColor: T.island }}>
        <View
          style={{
            height: 28,
            flexShrink: 0,
            flexDirection: "row",
            alignItems: "center",
            gap: 7,
            paddingHorizontal: 10,
            borderBottomWidth: 1,
            borderBottomColor: T.border,
            backgroundColor: T.elev,
          }}
        >
          <Icon name="tw-vcs" size={13} />
          <Text style={{ color: T.link, fontSize: M.tiny, fontWeight: "600", fontFamily: T.mono, numberOfLines: 1 }}>
            {commit()?.shortId ?? ""}
          </Text>
          <Text style={{ flex: 1, minWidth: 0, color: T.faint, fontSize: M.tiny, fontFamily: T.ui, numberOfLines: 1 }}>
            {commit()?.summary ?? ""}
          </Text>
          <IconButton icon="close" label="Close commit view" size={13} style={{ width: 22, height: 22 }} onPress={closeCommitDetails} />
        </View>

        <View style={{ flex: 1, minHeight: 0, flexDirection: "row" }}>
          <View style={{ flexGrow: commitFilesRatio(), flexBasis: 0, minWidth: 0, minHeight: 0, flexDirection: "column" }}>
            <SectionHeader title="Changed files" detail={String(details()?.files.length ?? 0)} />
            <Scroll style={{ flex: 1, minHeight: 0 }} contentStyle={{ paddingHorizontal: 6, paddingVertical: 4 }} scrollbar={true}>
              <Each of={details()?.files ?? []} key={(file: CommitFile) => file.path}>
                {(file) => (
                  <Button
                    onPress={() => {
                      const current = details();
                      if (current) void openCommitDiff(current.commit, file());
                    }}
                    accessibilityLabel={`Open changes in ${file().relPath}`}
                    style={{
                      height: 24,
                      flexDirection: "row",
                      alignItems: "center",
                      gap: 7,
                      paddingHorizontal: 6,
                      borderRadius: M.rowRadius,
                      backgroundColor: selected(file()) ? T.selected : "transparent",
                      cursor: "pointer",
                    }}
                    hoverStyle={{ backgroundColor: selected(file()) ? T.selectedStrong : T.hover }}
                    focusVisibleStyle={focusRing}
                  >
                    <Text style={{ width: 36, color: T.faint, fontSize: M.tiny, fontFamily: T.mono }}>
                      {file().kind.slice(0, 4)}
                    </Text>
                    <Text style={{ flex: 1, minWidth: 0, color: T.fg, fontSize: M.small, fontFamily: T.ui, numberOfLines: 1 }}>
                      {file().relPath}
                    </Text>
                  </Button>
                )}
              </Each>
            </Scroll>
          </View>

          <Splitter
            orientation="vertical"
            active={dragging() === "files"}
            label="Resize changed files"
            onPressDown={(event) => begin("files", event.pagePosition)}
            onPress={(event) => {
              if (event.clickCount === 2) {
                resetDrag();
                commitFilesRatio.set(DEFAULT_COMMIT_FILES);
                void saveLayout();
              }
            }}
          />

          <View style={{ flexGrow: 1 - commitFilesRatio(), flexBasis: 0, minWidth: 0, minHeight: 0, flexDirection: "column" }}>
            <SectionHeader title="Commit info" />
            <Scroll style={{ flex: 1, minHeight: 0 }} contentStyle={{ padding: 10, gap: 6 }} scrollbar={true}>
              <Text style={{ color: T.faint, fontSize: fs(10), fontFamily: T.mono, numberOfLines: 1 }}>
                {commit()?.id ?? ""}
              </Text>
              <Text style={{ color: T.fgStrong, fontSize: fs(13), lineHeight: fs(18), fontWeight: "600", fontFamily: T.ui }}>
                {commit()?.summary ?? ""}
              </Text>
              <Text style={{ color: T.muted, fontSize: M.tiny, fontFamily: T.ui }}>
                {`${commit()?.author ?? ""} · ${formatDateTime(commit()?.timeMs ?? null)}`}
              </Text>
              <If when={details()?.branches?.length}>
                <Text style={{ color: T.accent, fontSize: M.tiny, lineHeight: fs(16), fontFamily: T.ui }}>
                  {`Branches: ${details()?.branches.join(", ")}`}
                </Text>
              </If>
              <If when={parents().length > 0}>
                <Text style={{ color: T.faint, fontSize: M.tiny, fontFamily: T.ui, numberOfLines: 1 }}>
                  {`Parent: ${parents()[0].slice(0, 8)}${parents().length > 1 ? ` +${parents().length - 1}` : ""}`}
                </Text>
              </If>
              <View style={{ height: 1, backgroundColor: T.border, marginVertical: 2 }} />
              <Text style={{ color: T.fg, fontSize: M.small, lineHeight: fs(18), fontFamily: T.mono }}>
                {details()?.message ?? ""}
              </Text>
            </Scroll>
          </View>
        </View>
      </View>

      <If when={dragging()}>
        <View
          style={{
            position: "absolute",
            left: 0,
            top: 0,
            width: "100%",
            height: "100%",
            zIndex: 60,
            cursor: dragging() === "details" ? "row-resize" : "col-resize",
          }}
        />
      </If>
    </View>
  );
}
