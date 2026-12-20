import { Text, View } from "nsh";
import { M, T } from "./theme";
import { IconButton, panelHeaderStyle, panelTitleStyle, smallIconButtonStyle } from "./ui";
import { ProjectTree, collapseAll } from "./project-tree";
import { TerminalPanel, TerminalStartPanel } from "./terminal-panel";
import { GitPanel } from "./panels/GitPanel";
import { ProblemsPanel } from "./panels/ProblemsPanel";
import { GitHistoryPanel } from "./panels/GitHistoryPanel";
import { AgentsPanel } from "./panels/AgentsPanel";
import { UsagesPanel } from "./panels/UsagesPanel";
import { CallHierarchyPanel } from "./panels/CallHierarchyPanel";
import { PluginViewPanel } from "./panels/PluginViewPanel";
import { toolRenderer } from "./tool-renderers";
import { newEntryKind, newEntryName, newEntryOpen, openAgentHomeTab, project, resetTerminal, selectedDir, terminalStarted } from "./workbench";
import { leftSize, rightSize } from "./layout";
import {
  toolMeta,
  activeFor,
  beginDockDrag,
  hideSlot,
  type Slot,
  type ToolId,
} from "./tools";
import { CrashBoundary } from "./crash-boundary";

function ToolContent(props: { tool: () => ToolId }) {
  const render = () => toolRenderer(props.tool());
  return (
    <View style={{ flex: 1, minHeight: 0 }}>
      <CrashBoundary label={toolMeta(props.tool()).label} compact>
        <If when={render()}>
          {(view) => view()()}
        </If>
      </CrashBoundary>
    </View>
  );
}


function ProjectActions() {
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 2 }}>
      <IconButton
        icon="add"
        label="New file or folder"
        size={16}
        style={smallIconButtonStyle}
        onPress={() => {
          if (!selectedDir()) selectedDir.set(project()?.root ?? null);
          newEntryKind.set("file");
          newEntryName.set("");
          newEntryOpen.set(true);
        }}
      />
      <IconButton
        icon="collapse-all"
        label="Collapse All"
        size={16}
        style={smallIconButtonStyle}
        onPress={collapseAll}
      />
    </View>
  );
}

function ToolHeader(props: { slot: Slot; tool: () => ToolId }) {
  const meta = () => toolMeta(props.tool());
  return (
    <View style={panelHeaderStyle}>
      <View
        onPressDown={(event) => beginDockDrag(props.tool(), event.pagePosition)}
        style={{
          flex: 1,
          minWidth: 0,
          height: "100%",
          flexDirection: "row",
          alignItems: "center",
          gap: 5,
          cursor: "grab",
        }}
        accessibilityLabel={`${meta().label} tool window`}
        accessibilityHint="Drag to dock it left, right or bottom"
      >
        <Text style={{ ...panelTitleStyle() }}>{meta().label}</Text>
      </View>
      <If when={props.tool() === "project"}>
        <ProjectActions />
      </If>
      <If when={props.tool() === "agents"}>
        <IconButton
          icon="add"
          label="New Agent Task"
          size={16}
          style={smallIconButtonStyle}
          onPress={() => openAgentHomeTab()}
        />
      </If>
      <If when={props.tool() === "terminal" && terminalStarted()}>
        <IconButton
          icon="delete"
          label="Kill Terminal"
          size={14}
          style={smallIconButtonStyle}
          onPress={resetTerminal}
        />
      </If>
      <IconButton
        icon="close"
        label="Hide tool window"
        size={14}
        style={smallIconButtonStyle}
        onPress={() => hideSlot(props.slot)}
      />
    </View>
  );
}

function ToolPanel(props: { slot: Slot }) {
  const tool = () => activeFor(props.slot);
  const frame = () =>
    props.slot === "bottom"
      ? ({ width: "100%", height: "100%" } as const)
      : { width: props.slot === "left" ? leftSize() : rightSize() };
  return (
    <View
      onMouseUp={() => focusTool(props.slot)}
      style={[
        {
          flexShrink: 0,
          backgroundColor: T.island,
          borderRadius: M.islandRadius,
          overflow: "hidden",
          flexDirection: "column",
        },
        frame(),
      ]}
    >
      <If when={!tool()}>
        <View style={{ flex: 1, padding: 12 }}>
          <Text style={{ color: T.faint, fontSize: M.small, fontFamily: T.ui }}>
            No tool window in this slot.
          </Text>
        </View>
      </If>
      <Each of={tool() ? [tool()!] : []} key={(id) => id}>
        {(current) => (
          <View style={{ flex: 1, minHeight: 0, flexDirection: "column" }}>
            <ToolHeader slot={props.slot} tool={current} />
            <View style={{ flex: 1, minHeight: 0 }}>
              <ToolContent tool={current} />
            </View>
          </View>
        )}
      </Each>
    </View>
  );
}

export function LeftPanel() {
  return <ToolPanel slot="left" />;
}

export function BottomPanel() {
  return <ToolPanel slot="bottom" />;
}

export function RightPanel() {
  return <ToolPanel slot="right" />;
}


// Built-in tool renderers. Plugin tools register through the same map.
import { registerToolRenderer as registerBuiltInTool } from "./tool-renderers";
import { focusTool } from "./focus-region";
registerBuiltInTool("project", () => <ProjectTree />);
registerBuiltInTool("git", () => <GitPanel />);
registerBuiltInTool("terminal", () => <TerminalPanel />);
registerBuiltInTool("problems", () => <ProblemsPanel />);
registerBuiltInTool("history", () => <GitHistoryPanel />);
registerBuiltInTool("agents", () => <AgentsPanel />);
registerBuiltInTool("usages", () => <UsagesPanel />);
registerBuiltInTool("callHierarchy", () => <CallHierarchyPanel />);
registerBuiltInTool("pluginView", () => <PluginViewPanel />);
