import { Text, View, effect } from "nsh";
import { activePluginView, pluginCustomEditor, pluginViewDoc, pluginViewVersion } from "./plugins";
import { PluginViewPanel } from "./panels/PluginViewPanel";
import { PluginWebFrame } from "./plugin-web-frame";
import { openWithCustomEditor } from "./plugin-contributions";
import { Button } from "./ui-button";
import { M, T, focusRing } from "./theme";
import type { Tab } from "./workbench";

export function PluginCustomEditor(props: { tab: () => Tab }) {
  const tab = () => props.tab();
  const editor = () => {
    const current = tab();
    return current.pluginId && current.pluginView ? pluginCustomEditor(current.pluginId, current.pluginView) : null;
  };
  const web = () => !!editor()?.web;
  effect(() => {
    const current = tab();
    if (!current.pluginId || !current.pluginView || web()) return;
    activePluginView.set({ pluginId: current.pluginId, view: current.pluginView });
    pluginViewDoc.set(current.doc);
    pluginViewVersion.set(current.version);
    return () => pluginViewDoc.set(null);
  });
  return (
    <View style={{ flex: 1, minHeight: 0, flexDirection: "column" }}>
      <If when={web()}>
        <View style={{ height: 28, flexShrink: 0, flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 8, borderBottomWidth: 1, borderBottomColor: T.border }}>
          <Text style={{ flex: 1, minWidth: 0, color: T.fgStrong, fontSize: M.small, fontFamily: T.ui, numberOfLines: 1 }}>
            {editor()?.title ?? "Plugin Editor"}
          </Text>
          <Button
            onPress={() => void openWithCustomEditor(tab().path, null)}
            style={{ height: 22, paddingHorizontal: 7, borderRadius: M.controlRadius, cursor: "pointer" }}
            hoverStyle={{ backgroundColor: T.hover }}
            focusVisibleStyle={focusRing}
            accessibilityLabel="Open as Text"
          >
            <Text style={{ color: T.link, fontSize: M.tiny, fontFamily: T.ui }}>Open as Text</Text>
          </Button>
        </View>
        <View style={{ flex: 1, minHeight: 0 }}>
          <PluginWebFrame pluginId={tab().pluginId ?? ""} view={tab().pluginView ?? ""} label={tab().name} doc={tab().doc} />
        </View>
      </If>
      <If when={!web()}>
        <PluginViewPanel />
      </If>
    </View>
  );
}
