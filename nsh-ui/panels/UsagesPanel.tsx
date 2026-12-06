import { Scroll, Text, View } from "nsh";
import { Button } from "../ui-button";
import { M, T, focusRing } from "../theme";
import { Icon, IconButton, smallIconButtonStyle, panelHeaderStyle, panelTitleStyle } from "../ui";
import { fileIcon } from "../file-icons";
import { relativePath } from "../workbench";
import { closeUsages, findUsages, openUsage, usageCount, usageGroups, usagesState, type UsageLocation } from "../usages";
import { hideSlot, toolSlots } from "../tools";

function locationLabel(location: UsageLocation): string {
  return `${location.line + 1}:${location.column + 1}`;
}

function UsagesHeader() {
  const state = () => usagesState();
  const count = () => usageCount();
  return (
    <View style={{ ...panelHeaderStyle, borderBottomWidth: 1, borderBottomColor: T.border }}>
      <View style={{ flex: 1, minWidth: 0, flexDirection: "row", alignItems: "center", gap: 6 }}>
        <Text style={{ ...panelTitleStyle(), numberOfLines: 1 }}>
          {state()?.query ? `Usages of ${state()!.query}` : "Usages"}
        </Text>
        <If when={count() > 0}>
          <Text style={{ color: T.faint, fontSize: M.tiny, fontFamily: T.ui }}>{count()}</Text>
        </If>
      </View>
      <IconButton
        icon="refresh"
        label="Search again"
        size={14}
        style={smallIconButtonStyle}
        disabled={state()?.loading}
        onPress={() => void findUsages()}
      />
      <IconButton
        icon="close"
        label="Close Usages"
        size={14}
        style={smallIconButtonStyle}
        onPress={() => {
          closeUsages();
          hideSlot(toolSlots().usages);
        }}
      />
    </View>
  );
}

export function UsagesPanel() {
  const state = () => usagesState();
  const groups = () => usageGroups();
  return (
    <View style={{ flex: 1, minHeight: 0, flexDirection: "column" }}>
      <UsagesHeader />
      <Scroll style={{ flex: 1, minHeight: 0 }}>
        <View style={{ padding: 8, gap: 4 }}>
          <If when={state()?.error}>
            <Text style={{ color: T.danger, fontSize: M.small, fontFamily: T.ui, padding: 6 }}>
              {state()?.error}
            </Text>
          </If>
          <If when={state()?.loading && (state()?.locations.length ?? 0) === 0}>
            <Text style={{ color: T.muted, fontSize: M.small, fontFamily: T.ui, padding: 6 }}>
              Searching for usages…
            </Text>
          </If>
          <If when={!state()?.loading && !state()?.error && (state()?.locations.length ?? 0) === 0}>
            <Text style={{ color: T.muted, fontSize: M.small, fontFamily: T.ui, padding: 6 }}>
              No usages found.
            </Text>
          </If>
          <If when={state()?.incomplete}>
            <Text style={{ color: T.warning, fontSize: M.tiny, fontFamily: T.ui, paddingHorizontal: 6, paddingBottom: 4 }}>
              Results may be incomplete: {state()?.incomplete}
            </Text>
          </If>
          <Each of={groups()} key={(group) => group.path}>
            {(group) => (
              <View style={{ gap: 1 }}>
                <Button
                  onPress={() => void openUsagesAt(group().path, group().locations[0]!)}
                  style={{
                    height: 24,
                    flexDirection: "row",
                    alignItems: "center",
                    gap: 6,
                    paddingHorizontal: 5,
                    borderRadius: M.rowRadius,
                    cursor: "pointer",
                  }}
                  hoverStyle={{ backgroundColor: T.hover }}
                  focusVisibleStyle={focusRing}
                  accessibilityLabel={`Open ${relativePath(group().path)}`}
                >
                  <Icon name={fileIcon(group().path)} size={14} />
                  <Text style={{ flex: 1, minWidth: 0, color: T.fg, fontSize: M.small, fontFamily: T.ui, numberOfLines: 1 }}>
                    {relativePath(group().path)}
                  </Text>
                  <Text style={{ color: T.faint, fontSize: M.tiny, fontFamily: T.ui }}>{group().locations.length}</Text>
                </Button>
                <Each of={group().locations} key={(location) => `${location.line}:${location.column}`}>
                  {(location) => (
                    <Button
                      onPress={() => void openUsage(location())}
                      style={{
                        height: 22,
                        flexDirection: "row",
                        alignItems: "center",
                        gap: 8,
                        paddingLeft: 29,
                        paddingRight: 6,
                        borderRadius: M.rowRadius,
                        cursor: "pointer",
                      }}
                      hoverStyle={{ backgroundColor: T.hover }}
                      focusVisibleStyle={focusRing}
                      accessibilityLabel={`Usage at line ${location().line + 1}, column ${location().column + 1}`}
                    >
                      <Text style={{ width: 54, color: T.link, fontSize: M.tiny, fontFamily: T.mono }}>
                        {locationLabel(location())}
                      </Text>
                      <Text style={{ color: T.muted, fontSize: M.tiny, fontFamily: T.ui, numberOfLines: 1 }}>
                        {relativePath(location().path)}
                      </Text>
                    </Button>
                  )}
                </Each>
              </View>
            )}
          </Each>
        </View>
      </Scroll>
    </View>
  );
}

async function openUsagesAt(path: string, location: UsageLocation): Promise<void> {
  await openUsage({ ...location, path });
}
