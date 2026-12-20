// `[[contributes.editorPanels]]`: a plugin web page at the right edge of an
// editor group, following the group's text editor (a minimap, an outline).
//
// Integration (one line) in `EditorPane` of `editor.tsx`, where its content is
// rendered:
//   <PluginEditorPanels pane={props.pane}><TabContent tab={tab} pane={props.pane} autoFocus={props.pane === "secondary"} onFocus={() => focusPane(props.pane)} /></PluginEditorPanels>
// (and `import { PluginEditorPanels } from "./plugin-editor-panels";`)
import { View } from "nsh";
import { T } from "./theme";
import { pluginEditorPanels, pluginSnapshot, type PluginEditorPanelDecl } from "./plugins";
import type { PaneId } from "./workbench";
import { PluginWebFrame } from "./plugin-web-frame";
import { CrashBoundary } from "./crash-boundary";

function editorReadGranted(pluginId: string): boolean {
  const plugin = pluginSnapshot()?.plugins.find((candidate) => candidate.id === pluginId);
  return !!plugin?.capabilities.some((capability) => capability.id === "editor.read" && capability.granted);
}

function panels(): PluginEditorPanelDecl[] {
  pluginSnapshot();
  return pluginEditorPanels().filter((panel) => editorReadGranted(panel.pluginId));
}

/** The group's content plus every editor panel whose `when` holds. */
export function PluginEditorPanels(props: { pane?: PaneId; children?: any }) {
  return (
    <View style={{ flex: 1, minWidth: 0, minHeight: 0, flexDirection: "row" }}>
      <View style={{ flex: 1, minWidth: 0, minHeight: 0 }}>{props.children}</View>
      <Each of={panels()} key={(panel) => `${panel.pluginId}:${panel.id}`}>
        {(panel) => (
          <View
            style={{
              width: panel().width,
              flexShrink: 0,
              minHeight: 0,
              borderLeftWidth: 1,
              borderLeftColor: T.border,
              backgroundColor: T.island,
            }}
          >
            <CrashBoundary label={panel().id} compact>
              <PluginWebFrame pluginId={panel().pluginId} view={panel().id} label={panel().id} />
            </CrashBoundary>
          </View>
        )}
      </Each>
    </View>
  );
}
