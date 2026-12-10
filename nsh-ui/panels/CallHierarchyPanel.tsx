// The Hierarchy tool window: callers/callees or supertypes/subtypes of one
// symbol as a tree. Nodes expand in place to their own related entries (one
// language-server request per expansion, fetched lazily and kept while the
// node stays open), exactly like IDEA's hierarchy view.
import { Scroll, Text, View } from "nsh";
import { Button } from "../ui-button";
import { M, T, focusRing } from "../theme";
import { Choice, Icon, IconButton, smallIconButtonStyle, panelHeaderStyle, panelTitleStyle } from "../ui";
import { fileIcon } from "../file-icons";
import { relativePath } from "../workbench";
import {
  closeHierarchy,
  findCallHierarchy,
  findTypeHierarchy,
  hierarchyDirection,
  hierarchyKind,
  hierarchyLabels,
  hierarchyRoot,
  hierarchyState,
  openHierarchyItem,
  setHierarchyDirection,
  toggleHierarchyNode,
  type HierarchyDirection,
  type HierarchyNode,
  type HierarchyState,
} from "../call-hierarchy";
import { hideSlot, toolSlots } from "../tools";

const INDENT = 14;

function itemPath(node: HierarchyNode): string {
  return node.item.path || node.item.uri || "";
}

function itemLine(node: HierarchyNode): number {
  return node.item.selectionRange?.start?.line ?? node.item.range?.start?.line ?? 0;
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

function HierarchyRow(props: { node: () => HierarchyNode; depth: number }) {
  const node = () => props.node();
  const depth = () => props.depth;
  const path = itemPath(node());
  const callSites = node().item.fromRanges?.length ?? 0;
  return (
    <View style={{ gap: 1 }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 4, paddingLeft: depth() * INDENT }}>
        <IconButton
          icon={node().expanded ? "chevron-down" : "chevron-right"}
          label={`${node().expanded ? "Collapse" : "Expand"} ${node().item.name}`}
          size={12}
          style={{ width: 20, height: 24 }}
          disabled={node().loading}
          onPress={() => void toggleHierarchyNode(node())}
        />
        <Button
          onPress={() => void openHierarchyItem(node().item)}
          style={{
            flex: 1,
            minWidth: 0,
            height: 30,
            flexDirection: "row",
            alignItems: "center",
            gap: 7,
            paddingHorizontal: 5,
            borderRadius: M.rowRadius,
            cursor: "pointer",
          }}
          hoverStyle={{ backgroundColor: T.hover }}
          focusVisibleStyle={focusRing}
          accessibilityLabel={`Open ${node().item.name} in ${path ? relativePath(path) : "its file"}`}
        >
          <Icon name={path ? fileIcon(path) : "code"} size={13} />
          <View style={{ flex: 1, minWidth: 0, gap: 0 }}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 6, minWidth: 0 }}>
              <Text style={{ color: T.fg, fontSize: M.small, fontFamily: T.ui, numberOfLines: 1, flexShrink: 1 }}>
                {node().item.name}
              </Text>
              <If when={!!node().item.detail}>
                <Text style={{ color: T.faint, fontSize: M.tiny, fontFamily: T.ui, numberOfLines: 1 }}>
                  {node().item.detail}
                </Text>
              </If>
            </View>
            <Text style={{ color: T.muted, fontSize: M.tiny, fontFamily: T.mono, numberOfLines: 1 }}>
              {path ? `${relativePath(path)}:${itemLine(node()) + 1}` : ""}
              {callSites > 0 ? `  ·  ${callSites} call site${callSites === 1 ? "" : "s"}` : ""}
            </Text>
          </View>
        </Button>
      </View>
      <If when={node().expanded}>
        <If when={node().loading}>
          <Text
            style={{
              color: T.muted,
              fontSize: M.tiny,
              fontFamily: T.ui,
              paddingLeft: (depth() + 1) * INDENT + 24,
              paddingBottom: 2,
            }}
          >
            Loading…
          </Text>
        </If>
        <If when={!!node().error}>
          <Text
            style={{
              color: T.danger,
              fontSize: M.tiny,
              fontFamily: T.ui,
              paddingLeft: (depth() + 1) * INDENT + 24,
              paddingBottom: 2,
            }}
          >
            {node().error}
          </Text>
        </If>
        <HierarchyRows nodes={node().children} depth={depth() + 1} />
      </If>
    </View>
  );
}

function HierarchyRows(props: { nodes: HierarchyNode[]; depth: number }) {
  return (
    <View style={{ gap: 1 }}>
      <Each of={props.nodes} key={(node: HierarchyNode) => node.id}>
        {(node) => <HierarchyRow node={node} depth={props.depth} />}
      </Each>
    </View>
  );
}

export function CallHierarchyPanel() {
  const state = () => hierarchyState();
  const nodes = () => state()?.nodes ?? [];
  const labels = () => hierarchyLabels();
  return (
    <View style={{ flex: 1, minHeight: 0, flexDirection: "column" }}>
      <HierarchyHeader />
      <Scroll style={{ flex: 1, minHeight: 0 }}>
        <View style={{ padding: 8 }}>
          <If when={state()?.error}>
            <Text style={{ color: T.danger, fontSize: M.small, fontFamily: T.ui, padding: 6 }}>
              {state()?.error}
            </Text>
          </If>
          <If when={state()?.loading && nodes().length === 0}>
            <Text style={{ color: T.muted, fontSize: M.small, fontFamily: T.ui, padding: 6 }}>
              Building the hierarchy…
            </Text>
          </If>
          <If when={!state()?.loading && !state()?.error && nodes().length === 0}>
            <Text style={{ color: T.muted, fontSize: M.small, fontFamily: T.ui, padding: 6 }}>
              {`No ${labels().empty} found.`}
            </Text>
          </If>
          <If when={state()?.incomplete}>
            <Text style={{ color: T.warning, fontSize: M.tiny, fontFamily: T.ui, paddingHorizontal: 6, paddingBottom: 4 }}>
              Results may be incomplete: {state()?.incomplete}
            </Text>
          </If>
          <HierarchyRows nodes={nodes()} depth={0} />
        </View>
      </Scroll>
    </View>
  );
}
