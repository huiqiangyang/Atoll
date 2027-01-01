// Working-tree / index diff. The actual rows (line numbers, highlighted
// additions/deletions, intra-line changes, draggable center divider) live in
// the shared DiffRows component, so commit diffs and worktree diffs behave the
// same way.
import { Text, View } from "nsh";
import { M, T } from "./theme";
import { Icon, IconButton } from "./ui";
import { MOBILE, MobileSegment, MobileTopBar } from "./mobile-ui";
import { activeSide, bothSections, closeDiff, diffMode, diffSection } from "./diff";
import { diffView } from "./diff-state";
import { DiffRows } from "./diff-rows";
import { DiffModeToggle, Segmented } from "./diff-controls";
import { baseName, openPath } from "./workbench";

function BinaryNotice() {
  const side = () => activeSide();
  return (
    <View style={{ flex: 1, alignItems: "center", justifyContent: "center", padding: 24, gap: 6 }}>
      <Icon name="file" size={22} opacity={0.55} />
      <Text style={{ color: T.muted, fontSize: M.small, fontFamily: T.ui }}>
        Binary file — no textual diff available.
      </Text>
      <Text style={{ color: T.subtle, fontSize: M.tiny, fontFamily: T.ui, textAlign: "center" }}>
        {side() ? `${side()!.oldLabel} vs ${side()!.newLabel}` : ""}
      </Text>
    </View>
  );
}

export function DiffView(props: { mobile?: boolean } = {}) {
  const view = () => diffView();
  const side = () => activeSide();
  const binary = () => !!side()?.binary;
  const mobileTitle = () => (view()?.path ? baseName(view()!.path) : view()?.title ?? "Diff");
  const mobileSubtitle = () => {
    if (view()?.loading) return "Loading…";
    if (!side()) return view()?.title ?? "";
    return `${side()!.oldLabel} ↔ ${side()!.newLabel}`;
  };
  return (
    <View style={{ flex: 1, minHeight: 0, flexDirection: "column", backgroundColor: T.island }}>
      <If
        when={props.mobile}
        else={
          <View
            style={{
              height: 36,
              flexShrink: 0,
              flexDirection: "row",
              alignItems: "center",
              gap: 8,
              paddingHorizontal: 10,
              borderBottomWidth: 1,
              borderBottomColor: T.border,
              backgroundColor: T.island,
            }}
          >
            <Icon name="tw-vcs" size={14} opacity={0.8} />
            <Text
              style={{
                flex: 1,
                minWidth: 0,
                color: T.fgStrong,
                fontSize: M.small,
                fontWeight: "600",
                fontFamily: T.ui,
                numberOfLines: 1,
              }}
            >
              {view()?.title ?? "Diff"}
            </Text>
            <If when={bothSections()}>
              <Segmented
                testID="diff-section-toggle"
                value={() => diffSection()}
                onChange={(value) => diffSection.set(value)}
                options={[
                  { label: "Unstaged", value: "unstaged", accessibilityLabel: "Show unstaged diff" },
                  { label: "Staged", value: "staged", accessibilityLabel: "Show staged diff" },
                ]}
              />
            </If>
            <If when={!!side() && !view()?.loading}>
              <Text style={{ color: T.faint, fontSize: M.tiny, fontFamily: T.ui, numberOfLines: 1 }}>
                {`${side()!.oldLabel} ↔ ${side()!.newLabel}`}
              </Text>
            </If>
            <If when={view()?.loading}>
              <Text style={{ color: T.faint, fontSize: M.tiny, fontFamily: T.ui, numberOfLines: 1 }}>
                Loading…
              </Text>
            </If>
            <IconButton
              icon="code"
              label="Open file in editor"
              size={14}
              disabled={!view()?.path || !!view()?.loading}
              style={{ width: 22, height: 22 }}
              onPress={() => {
                const path = view()?.path;
                if (path) void openPath(path);
              }}
            />
            <DiffModeToggle />
            <IconButton icon="close" label="Close diff" size={14} style={{ width: 22, height: 22 }} onPress={closeDiff} />
          </View>
        }
      >
        <MobileTopBar title={mobileTitle()} subtitle={mobileSubtitle()} onBack={closeDiff}>
          <IconButton
            icon="code"
            label="Open file in editor"
            size={18}
            disabled={!view()?.path || !!view()?.loading}
            style={{ width: MOBILE.iconButton, height: MOBILE.iconButton }}
            onPress={() => {
              const path = view()?.path;
              if (path) void openPath(path);
            }}
          />
        </MobileTopBar>
      </If>
      <If when={view()?.error}>
        <View style={{ padding: 14 }}>
          <Text style={{ color: T.danger, fontSize: M.small, fontFamily: T.ui }}>{view()?.error}</Text>
        </View>
      </If>
      <If when={!view()?.error}>
        <If when={props.mobile && bothSections()}>
          <View
            style={{
              flexShrink: 0,
              paddingHorizontal: MOBILE.page,
              paddingVertical: 8,
              borderBottomWidth: 1,
              borderBottomColor: T.border,
              backgroundColor: T.island,
            }}
          >
            <MobileSegment
              value={() => diffSection()}
              onChange={(value) => diffSection.set(value)}
              options={[
                { label: "Unstaged", value: "unstaged", accessibilityLabel: "Show unstaged diff" },
                { label: "Staged", value: "staged", accessibilityLabel: "Show staged diff" },
              ]}
            />
          </View>
        </If>
        <If when={binary() || !side()}>
          <BinaryNotice />
        </If>
        <If when={!binary() && side()}>
          <DiffRows
            oldText={side()?.oldText ?? ""}
            newText={side()?.newText ?? ""}
            mode={props.mobile ? "unified" : diffMode() === "side" ? "split" : "unified"}
            oldLabel={side()?.oldLabel ?? ""}
            newLabel={side()?.newLabel ?? ""}
          />
        </If>
      </If>
    </View>
  );
}
