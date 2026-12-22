// Git Log detail workspace. The commit list stays in the bottom Git tool
// window; selecting a commit uses the main area for the diff and reserves a
// bottom strip for details: changed files on the left, commit information on
// the right. Both the strip height and the left/right split are draggable.
import { Scroll, Text, View, signal } from "nsh";
import { Button } from "./ui-button";
import { M, T, focusRing, fs } from "./theme";
import { Icon, IconButton } from "./ui";
import { Splitter } from "./splitter";
import { formatDateTime } from "./format";
import { DEFAULT_COMMIT_DETAILS, DEFAULT_COMMIT_FILES, commitDetailsHeight, commitFilesRatio, saveLayout } from "./layout";
import { CommitDiffPane } from "./commit-diff-pane";
import { closeCommitDetails, commitDetails, commitFileDiff, openCommitDiff, type CommitFile } from "./git";

const dragging = signal<"details" | "files" | null>(null);
const workspaceWidth = signal(0);
const workspaceHeight = signal(0);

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
  // Only become a drag after the pointer moves: a click (or the first click of
  // a double-click) must not cover the Splitter with the drag overlay, or the
  // release never reaches its onPress.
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

export function CommitWorkspace(props: { mobile?: boolean } = {}) {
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
          <CommitDiffPane mobile={props.mobile} />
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
