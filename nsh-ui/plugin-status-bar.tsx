import { Text, View, effect } from "nsh";
import { Menu } from "nsh/base";
import { Button } from "./ui-button";
import { MenuItem } from "./ui-menu-item";
import { M, T, focusRing, fs } from "./theme";
import { pluginStatusItems, refreshPluginStatus, runPluginCommand, type PluginStatusItem, type PluginStatusMenuEntry } from "./plugins";

const menuStyle = {
  height: 26,
  flexDirection: "row" as const,
  alignItems: "center" as const,
  gap: 6,
  paddingHorizontal: 7,
  borderRadius: M.controlRadius,
  cursor: "pointer" as const,
};


function menuLabel(item: PluginStatusMenuEntry): string {
  return item.kind === "action" || item.kind === "header" ? item.label : "";
}
function menuDescription(item: PluginStatusMenuEntry): string | null {
  return item.kind === "action" ? item.description ?? null : null;
}
function runMenuEntry(item: PluginStatusMenuEntry, pluginId: string): void {
  if (item.kind !== "action") return;
  void runPluginCommand(pluginId, item.command, item.argument ?? null);
}

function ItemButton(props: { entry: PluginStatusItem }) {
  const entry = () => props.entry;
  const menu = () => entry().item.menu ?? [];
  const label = () => entry().item.text || entry().pluginId;
  if (menu().length === 0) {
    return (
      <Button
        onPress={() => {
          if (entry().item.command) void runPluginCommand(entry().pluginId, entry().item.command!);
        }}
        style={{
          height: 22,
          paddingHorizontal: 6,
          borderRadius: M.controlRadius,
          cursor: "pointer",
        }}
        hoverStyle={{ backgroundColor: T.hover }}
        focusVisibleStyle={focusRing}
        accessibilityLabel={entry().item.tooltip || label()}
      >
        <Text style={{ color: T.subtle, fontSize: fs(12), fontFamily: T.ui, numberOfLines: 1 }}>{label()}</Text>
      </Button>
    );
  }
  return (
    <Menu
      offset={4}
      placement="top"
      align="end"
      popupStyle={{
        minWidth: 220,
        padding: 4,
        borderRadius: M.islandRadius,
        borderWidth: 1,
        borderColor: T.borderStrong,
        backgroundColor: T.popup,
        boxShadow: T.shadowMenu,
      }}
      trigger={
        <Button
          style={{ height: fs(22), paddingHorizontal: 6, borderRadius: M.controlRadius, cursor: "pointer" }}
          hoverStyle={{ backgroundColor: T.hover }}
          focusVisibleStyle={focusRing}
          accessibilityLabel={entry().item.tooltip || label()}
        >
          <Text style={{ color: T.subtle, fontSize: fs(12), fontFamily: T.ui, numberOfLines: 1 }}>{label()}</Text>
        </Button>
      }
    >
      <Each of={menu()} key="index">
        {(item) => (
          <If when={item().kind === "separator"} else={
            <If when={item().kind === "header"} else={
              <MenuItem
                onSelect={() => runMenuEntry(item(), entry().pluginId)}
                style={menuStyle}
                hoverStyle={{ backgroundColor: T.hover }}
                focusStyle={{ backgroundColor: T.hover }}
              >
                <View style={{ flex: 1, minWidth: 0, gap: 1 }}>
                  <Text style={{ color: T.fg, fontSize: M.tiny, fontFamily: T.ui, numberOfLines: 1 }}>
                    {menuLabel(item())}
                  </Text>
                  <If when={!!menuDescription(item())}>
                    <Text style={{ color: T.faint, fontSize: M.tiny, fontFamily: T.ui, numberOfLines: 1 }}>
                      {menuDescription(item())}
                    </Text>
                  </If>
                </View>
              </MenuItem>
            }>
              <Text style={{ color: T.faint, fontSize: M.tiny, fontFamily: T.ui, padding: 6 }}>
                {menuLabel(item())}
              </Text>
            </If>
          }>
            <View style={{ height: 1, backgroundColor: T.border, marginVertical: 4 }} />
          </If>
        )}
      </Each>
    </Menu>
  );
}

export function PluginStatusBar() {
  effect(() => {
    void refreshPluginStatus();
    const timer = setInterval(() => void refreshPluginStatus(), 1500);
    return () => clearInterval(timer);
  });
  const items = () => pluginStatusItems();
  return (
    <If when={items().length > 0}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 1, maxWidth: 360, overflow: "hidden" }}>
        <Each of={items()} key={(entry) => `${entry.pluginId}:${entry.id}`}>
          {(entry) => <ItemButton entry={entry()} />}
        </Each>
      </View>
    </If>
  );
}
