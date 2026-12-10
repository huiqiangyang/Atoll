// The Hierarchy tool window: callers/callees or supertypes/subtypes of one
// symbol, with the direction toggle, a way back through drilled levels and
// rows that jump to the entry or re-root the hierarchy at it.
import { Scroll, Text, View } from "nsh";
import { Button } from "../ui-button";
import { M, T, focusRing } from "../theme";
import { Choice, Icon, IconButton, smallIconButtonStyle, panelHeaderStyle, panelTitleStyle } from "../ui";
import { fileIcon } from "../file-icons";
import { relativePath } from "../workbench";
import {
  drillIntoHierarchyItem,
  findCallHierarchy,
  findTypeHierarchy,
  hierarchyBack,
  hierarchyCanGoBack,
  hierarchyDirection,
  hierarchyKind,
  hierarchyLabels,
  hierarchyRoot,
  hierarchyState,
  closeHierarchy,
  openHierarchyItem,
  setHierarchyDirection,
  type HierarchyDirection,
  type HierarchyItem,
  type HierarchyState,
} from "../call-hierarchy";
import { hideSlot, toolSlots } from "../tools";

function itemPath(item: HierarchyItem): string {
  return item.path || item.uri || "";
}

function itemLine(item: HierarchyItem): number {
  return item.selectionRange?.start?.line ?? item.range?.start?.line ?? 0;
}

function DirectionToggle() {
  const direction = () => hierarchyDirection();
  const labels = () => hierarchyLabels();
  const toggle = (value: HierarchyDirection) => (
    <Choice
      label={labels()[value]}
      active={direction() === value}
      onPress={() => void setHierarchyDirection(value)}
    />
  );
  return (
    <View style={{ flexDirection: "row", gap: 4 }}>
      {toggle("incoming")}
      {toggle("outgoing")}
    </View>
  );
}

function HierarchyHeader() {
  const state = (): HierarchyState | null => hierarchyState();
  const root = () => hierarchyRoot();
  return (
    <View style={{ ...panelHeaderStyle, borderBottomWidth: 1, borderBottomColor: T.border }}>
      <View style={{ flex: 1, minWidth: 0, flexDirection: "row", alignItems: "center", gap: 6 }}>
        <Text style={{ ...panelTitleStyle(), numberOfLines: 1 }}>{hierarchyLabels().title}</Text>
        <If when={root()}>
          <Text style={{ color: T.faint, fontSize: M.tiny, fontFamily: T.mono, numberOfLines: 1 }}>
            {root()!.name}
          </Text>
        </If>
      </View>
      <DirectionToggle />
      <If when={hierarchyCanGoBack()}>
        <IconButton
          icon="chevron-left"
          label="Back to the previous level"
          size={14}
          style={smallIconButtonStyle}
          onPress={() => void hierarchyBack()}
        />
      </If>
      <IconButton
        icon="refresh"
        label="Search again"
        size={14}
        style={smallIconButtonStyle}
        disabled={state()?.loading}
        onPress={() => void (hierarchyKind() === "types"
          ? findTypeHierarchy(hierarchyDirection())
          : findCallHierarchy(hierarchyDirection()))}
      />
      <IconButton
        icon="close"
        label="Close Hierarchy"
        size={14}
        style={smallIconButtonStyle}
        onPress={() => {
          closeHierarchy();
          hideSlot(toolSlots().callHierarchy);
        }}
      />
    </View>
  );
}

function HierarchyItemRow(props: { item: () => HierarchyItem }) {
  const item = () => props.item();
  const path = itemPath(item());
  const callSites = item().fromRanges?.length ?? 0;
  const labels = () => hierarchyLabels();
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
      <Button
        onPress={() => void openHierarchyItem(item())}
        style={{
          flex: 1,
          minWidth: 0,
          height: 34,
          flexDirection: "row",
          alignItems: "center",
          gap: 8,
          paddingHorizontal: 6,
          borderRadius: M.rowRadius,
          cursor: "pointer",
        }}
        hoverStyle={{ backgroundColor: T.hover }}
        focusVisibleStyle={focusRing}
        accessibilityLabel={`Open ${item().name} in ${path ? relativePath(path) : "its file"}`}
      >
        <Icon name={path ? fileIcon(path) : "code"} size={14} />
        <View style={{ flex: 1, minWidth: 0, gap: 1 }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 6, minWidth: 0 }}>
            <Text style={{ color: T.fg, fontSize: M.small, fontFamily: T.ui, numberOfLines: 1, flexShrink: 1 }}>
              {item().name}
            </Text>
            <If when={!!item().detail}>
              <Text style={{ color: T.faint, fontSize: M.tiny, fontFamily: T.ui, numberOfLines: 1 }}>
                {item().detail}
              </Text>
            </If>
          </View>
          <Text style={{ color: T.muted, fontSize: M.tiny, fontFamily: T.mono, numberOfLines: 1 }}>
            {path ? `${relativePath(path)}:${itemLine(item()) + 1}` : ""}
            {callSites > 0 ? `  ·  ${callSites} call site${callSites === 1 ? "" : "s"}` : ""}
          </Text>
        </View>
      </Button>
      <IconButton
        icon="chevron-right"
        label={`Show ${hierarchyDirection() === "incoming" ? labels().incoming.toLowerCase() : labels().outgoing.toLowerCase()} of ${item().name}`}
        size={13}
        style={{ width: 26, height: 26 }}
        onPress={() => void drillIntoHierarchyItem(item())}
      />
    </View>
  );
}

export function CallHierarchyPanel() {
  const state = () => hierarchyState();
  const items = () => state()?.items ?? [];
  const labels = () => hierarchyLabels();
  return (
    <View style={{ flex: 1, minHeight: 0, flexDirection: "column" }}>
      <HierarchyHeader />
      <Scroll style={{ flex: 1, minHeight: 0 }}>
        <View style={{ padding: 8, gap: 2 }}>
          <If when={state()?.error}>
            <Text style={{ color: T.danger, fontSize: M.small, fontFamily: T.ui, padding: 6 }}>
              {state()?.error}
            </Text>
          </If>
          <If when={state()?.loading && items().length === 0}>
            <Text style={{ color: T.muted, fontSize: M.small, fontFamily: T.ui, padding: 6 }}>
              Building the hierarchy…
            </Text>
          </If>
          <If when={!state()?.loading && !state()?.error && items().length === 0}>
            <Text style={{ color: T.muted, fontSize: M.small, fontFamily: T.ui, padding: 6 }}>
              {`No ${labels().empty} found.`}
            </Text>
          </If>
          <If when={state()?.incomplete}>
            <Text style={{ color: T.warning, fontSize: M.tiny, fontFamily: T.ui, paddingHorizontal: 6, paddingBottom: 4 }}>
              Results may be incomplete: {state()?.incomplete}
            </Text>
          </If>
          <Each of={items()} key={(item: HierarchyItem) => `${itemPath(item)}:${itemLine(item)}:${item.name}`}>
            {(item) => <HierarchyItemRow item={item} />}
          </Each>
        </View>
      </Scroll>
    </View>
  );
}
