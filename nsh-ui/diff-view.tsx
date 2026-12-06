// Working-tree / index diff. The actual rows (line numbers, highlighted
// additions/deletions, intra-line changes, draggable center divider) live in
// the shared DiffRows component, so commit diffs and worktree diffs behave the
// same way.
import { Text, View } from "nsh";
import { M, T, focusRing } from "./theme";
import { Icon, IconButton } from "./ui";
import { activeSide, bothSections, closeDiff, diffMode, diffSection } from "./diff";
import { diffView } from "./diff-state";
import { DiffRows } from "./diff-rows";
import { DiffModeToggle, Segmented } from "./diff-controls";
import { openPath } from "./workbench";

function BinaryNotice() {
  const side = () => activeSide();
  return (
    <View style={{ flex: 1, alignItems: "center", justifyContent: "center", padding: 24, gap: 5 }}>
      <Icon name="file" size={22} opacity={0.55} />
      <Text style={{ color: T.muted, fontSize: M.small, fontFamily: T.ui }}>
        Binary file — no textual diff available.
      </Text>
      <Text style={{ color: T.faint, fontSize: M.tiny, fontFamily: T.ui, textAlign: "center" }}>
        {side() ? `${side()!.oldLabel} vs ${side()!.newLabel}` : ""}
      </Text>
    </View>
  );
}

export function DiffView(props: { mobile?: boolean } = {}) {
  const view = () => diffView();
  const side = () => activeSide();
  const binary = () => !!side()?.binary;
  return (
    <View style={{ flex: 1, minHeight: 0, flexDirection: "column", backgroundColor: T.island }}>
      <View
        style={{
          height: 32,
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
        <Icon name="tw-vcs" size={14} />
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
          Diff · {view()?.title ?? ""}
        </Text>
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
          style={{ width: props.mobile ? 40 : 22, height: props.mobile ? 40 : 22 }}
          onPress={() => {
            const path = view()?.path;
            if (path) void openPath(path);
          }}
        />
        <DiffModeToggle />
        <IconButton icon="close" label="Close diff" size={14} style={{ width: props.mobile ? 40 : 22, height: props.mobile ? 40 : 22 }} onPress={closeDiff} />
      </View>
      <If when={view()?.error}>
        <View style={{ padding: 12 }}>
          <Text style={{ color: T.danger, fontSize: M.small, fontFamily: T.ui }}>{view()?.error}</Text>
        </View>
      </If>
      <If when={!view()?.error}>
        <View
          style={{
            height: 30,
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
          <View style={{ flex: 1, minWidth: 0 }} />
          <Text style={{ color: T.faint, fontSize: M.tiny, fontFamily: T.ui, numberOfLines: 1 }}>
            {side() ? `${side()!.oldLabel} ↔ ${side()!.newLabel}` : ""}
          </Text>
        </View>
        <If when={binary() || !side()}>
          <BinaryNotice />
        </If>
        <If when={!binary() && side()}>
          <DiffRows
            oldText={side()?.oldText ?? ""}
            newText={side()?.newText ?? ""}
            mode={diffMode() === "side" ? "split" : "unified"}
            oldLabel={side()?.oldLabel ?? ""}
            newLabel={side()?.newLabel ?? ""}
          />
        </If>
      </If>
    </View>
  );
}
