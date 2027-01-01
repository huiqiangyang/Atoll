// Commit file diff in the main commit workspace. Rendering (paired lines,
// line numbers, add/delete and intra-line highlights, draggable divider) is
// shared with the working-tree diff via DiffRows.
import { Text, View } from "nsh";
import { Button } from "./ui-button";
import { M, T, focusRing } from "./theme";
import { MOBILE, MobileTopBar } from "./mobile-ui";
import { Icon, IconButton } from "./ui";
import { baseName, openPath, relativePath } from "./workbench";
import { closeCommitDiff, commitDetails, commitFileDiff, openCommitDiff, type CommitFile } from "./git";
import { DiffRows } from "./diff-rows";
import { DiffModeToggle } from "./diff-controls";
import { diffMode } from "./diff";

function isBinary(text: string): boolean {
  return text.includes("\0");
}

export function CommitDiffPane(props: { mobile?: boolean } = {}) {
  const view = () => commitFileDiff();
  const parent = () => {
    const id = view()?.parent;
    return id ? `Parent ${id.slice(0, 8)}` : "Empty (root)";
  };
  const commit = () => `Commit ${view()?.commit.shortId ?? ""}`;
  const files = (): CommitFile[] => commitDetails()?.files ?? [];
  const index = () => files().findIndex((file) => file.path === view()?.file.path);
  const goFile = (delta: number) => {
    const list = files();
    const next = index() + delta;
    const current = view();
    if (!current || next < 0 || next >= list.length) return;
    void openCommitDiff(current.commit, list[next]);
  };
  const binary = () => isBinary(view()?.oldText ?? "") || isBinary(view()?.newText ?? "");
  return (
    <View style={{ flex: 1, minHeight: 0, flexDirection: "column" }}>
      <If
        when={props.mobile}
        else={
          <View
            style={{
              height: 30,
              flexShrink: 0,
              flexDirection: "row",
              alignItems: "center",
              gap: 6,
              paddingHorizontal: 8,
              borderBottomWidth: 1,
              borderBottomColor: T.border,
              backgroundColor: T.elev,
            }}
          >
            <Button
              onPress={closeCommitDiff}
              style={{ height: 22, paddingHorizontal: 7, borderRadius: M.controlRadius, cursor: "pointer" }}
              hoverStyle={{ backgroundColor: T.hover }}
              focusVisibleStyle={focusRing}
              accessibilityLabel="Back to commit details"
            >
              <Text style={{ color: T.link, fontSize: M.tiny, fontFamily: T.ui }}>‹ Commit</Text>
            </Button>
            <Icon name="tw-vcs" size={13} />
            <Text style={{ flex: 1, minWidth: 0, color: T.fgStrong, fontSize: M.tiny, fontWeight: "600", fontFamily: T.ui, numberOfLines: 1 }}>
              {relativePath(view()?.file.path ?? "")}
            </Text>
            <Text style={{ color: T.faint, fontSize: M.tiny, fontFamily: T.ui }}>{view()?.file.kind ?? ""}</Text>
            <Button
              onPress={() => goFile(-1)}
              disabled={index() <= 0}
              style={{ height: 22, paddingHorizontal: 6, borderRadius: M.controlRadius, cursor: "pointer" }}
              hoverStyle={{ backgroundColor: T.hover }}
              focusVisibleStyle={focusRing}
              accessibilityLabel="Previous changed file"
            >
              <Text style={{ color: index() <= 0 ? T.faint : T.fg, fontSize: M.tiny, fontFamily: T.ui }}>‹ File</Text>
            </Button>
            <Button
              onPress={() => goFile(1)}
              disabled={index() < 0 || index() >= files().length - 1}
              style={{ height: 22, paddingHorizontal: 6, borderRadius: M.controlRadius, cursor: "pointer" }}
              hoverStyle={{ backgroundColor: T.hover }}
              focusVisibleStyle={focusRing}
              accessibilityLabel="Next changed file"
            >
              <Text style={{ color: index() >= files().length - 1 ? T.faint : T.fg, fontSize: M.tiny, fontFamily: T.ui }}>
                File ›
              </Text>
            </Button>
            <Text style={{ color: T.faint, fontSize: M.tiny, fontFamily: T.mono }}>
              {`${index() + 1}/${files().length}`}
            </Text>
            <IconButton
              icon="code"
              label="Open file in editor"
              size={13}
              disabled={!view()?.file.path || view()?.file.kind === "D"}
              style={{ width: 22, height: 22 }}
              onPress={() => {
                const path = view()?.file.path;
                if (path) void openPath(path);
              }}
            />
            <DiffModeToggle />
          </View>
        }
      >
        <View style={{ flexShrink: 0, backgroundColor: T.island }}>
          <MobileTopBar
            title={baseName(view()?.file.path ?? "File")}
            subtitle={relativePath(view()?.file.path ?? "")}
            onBack={closeCommitDiff}
          >
            <Text style={{ color: T.subtle, fontSize: MOBILE.micro, fontFamily: T.mono, paddingHorizontal: 4 }}>
              {`${index() + 1}/${files().length}`}
            </Text>
            <IconButton
              icon="chevron-left"
              label="Previous changed file"
              size={17}
              disabled={index() <= 0}
              style={{ width: 34, height: 34 }}
              onPress={() => goFile(-1)}
            />
            <IconButton
              icon="chevron-right"
              label="Next changed file"
              size={17}
              disabled={index() < 0 || index() >= files().length - 1}
              style={{ width: 34, height: 34 }}
              onPress={() => goFile(1)}
            />
          </MobileTopBar>
        </View>
      </If>
      <If when={view()?.loading}>
        <View style={{ flex: 1, alignItems: "center", justifyContent: "center" }}>
          <Text style={{ color: T.muted, fontSize: M.small, fontFamily: T.ui }}>Loading file versions…</Text>
        </View>
      </If>
      <If when={view()?.error}>
        <View style={{ padding: 12 }}>
          <Text style={{ color: T.danger, fontSize: M.small, fontFamily: T.ui }}>{view()?.error}</Text>
        </View>
      </If>
      <If when={!view()?.loading && !view()?.error && binary()}>
        <View style={{ flex: 1, alignItems: "center", justifyContent: "center", gap: 4 }}>
          <Icon name="file-unknown" size={20} opacity={0.55} />
          <Text style={{ color: T.muted, fontSize: M.small, fontFamily: T.ui }}>Binary file</Text>
        </View>
      </If>
      <If when={!view()?.loading && !view()?.error && !binary() && view()}>
        <DiffRows
          oldText={view()?.oldText ?? ""}
          newText={view()?.newText ?? ""}
          mode={props.mobile ? "unified" : diffMode() === "side" ? "split" : "unified"}
          oldLabel={parent()}
          newLabel={commit()}
        />
      </If>
    </View>
  );
}
