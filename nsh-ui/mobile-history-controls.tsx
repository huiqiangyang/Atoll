// Mobile History toolbar and filter sheet, isolated from the desktop filter
// rows in GitHistoryPanel.
import { Scroll, Text, View, safeArea, signal } from "nsh";
import { Input, Menu, Sheet } from "nsh/base";
import { MenuItem } from "./ui-menu-item";
import { Button } from "./ui-button";
import { Icon, IconButton } from "./ui";
import { M, T, focusRing } from "./theme";
import { MOBILE, mobileInputStyle, mobileSheetGrabber, mobileSheetPopupStyle } from "./mobile-ui";
import {
  clearHistoryFilters,
  historyAuthor,
  historyBranch,
  historyPathInput,
  historySince,
  historyText,
  localBranches,
  setHistoryAuthor,
  setHistoryBranch,
  setHistoryPathInput,
  setHistorySince,
  setHistoryText,
  type BranchRow,
} from "./git";
import { mobileHistoryState } from "./mobile-model";

const filtersOpen = signal(false);

export function MobileHistoryControls() {
  const filters = () => mobileHistoryState();
  return (
    <View>
      <View
        style={{
          height: 40,
          flexShrink: 0,
          flexDirection: "row",
          alignItems: "center",
          gap: 8,
          paddingHorizontal: MOBILE.page,
          borderBottomWidth: 1,
          borderBottomColor: T.border,
        }}
      >
        <Text style={{ flex: 1, minWidth: 0, color: T.subtle, fontSize: MOBILE.label, fontFamily: T.ui, numberOfLines: 1 }}>
          {filters().summary || "Recent commits"}
        </Text>
        <Button
          onPress={() => filtersOpen.set(true)}
          style={{
            height: 30,
            paddingHorizontal: 10,
            borderRadius: 8,
            borderWidth: 1,
            borderColor: filters().hasFilters ? T.selectedStrong : T.borderStrong,
            backgroundColor: filters().hasFilters ? T.selected : T.elev,
            flexDirection: "row",
            alignItems: "center",
            gap: 6,
            cursor: "pointer",
          }}
          hoverStyle={{ backgroundColor: T.hover }}
          focusVisibleStyle={focusRing}
          accessibilityLabel={`Filters${filters().filterCount ? `, ${filters().filterCount} active` : ""}`}
        >
          <Icon name="tw-find" size={13} opacity={0.8} />
          <Text style={{ color: filters().hasFilters ? T.fgStrong : T.fg, fontSize: MOBILE.label, fontWeight: "500", fontFamily: T.ui }}>
            {`Filters${filters().filterCount ? ` (${filters().filterCount})` : ""}`}
          </Text>
        </Button>
      </View>
      <Sheet
        open={filtersOpen()}
        side="bottom"
        grabber
        closeOnSwipe
        accessibilityLabel="History filters"
        onOpenChange={(event) => filtersOpen.set(event.open)}
        backdropStyle={{ backgroundColor: T.scrim }}
        popupStyle={mobileSheetPopupStyle()}
        grabberStyle={mobileSheetGrabber()}
      >
        <Scroll style={{ maxHeight: 580 }} contentStyle={{ paddingHorizontal: 16, paddingTop: 4, paddingBottom: 16 + safeArea().bottom, gap: 12 }}>
          <View style={{ height: 40, flexDirection: "row", alignItems: "center", gap: 4 }}>
            <Text style={{ flex: 1, color: T.fgStrong, fontSize: MOBILE.title, fontWeight: "600", fontFamily: T.ui }}>History Filters</Text>
            <Button
              onPress={() => { clearHistoryFilters(); filtersOpen.set(false); }}
              disabled={!filters().hasFilters}
              style={{ height: 34, paddingHorizontal: 10, borderRadius: 8, cursor: "pointer" }}
              hoverStyle={{ backgroundColor: T.hover }}
              disabledStyle={{ opacity: 0.45 }}
              focusVisibleStyle={focusRing}
              accessibilityLabel="Clear history filters"
            >
              <Text style={{ color: T.muted, fontSize: MOBILE.body, fontFamily: T.ui }}>Clear</Text>
            </Button>
            <IconButton
              icon="close"
              label="Close history filters"
              size={16}
              style={{ width: 36, height: 36 }}
              onPress={() => filtersOpen.set(false)}
            />
          </View>
          <View style={{ gap: 8 }}>
            <Input
              autoCorrect={false}
              value={historyText()}
              onChange={({ value }) => setHistoryText(value)}
              placeholder="Message or hash"
              autoComplete="off"
              style={{ ...mobileInputStyle() }}
              focusStyle={{ borderColor: T.accent }}
              accessibilityLabel="Filter history by text"
            />
            <Input
              autoCorrect={false}
              value={historyAuthor()}
              onChange={({ value }) => setHistoryAuthor(value)}
              placeholder="Author"
              autoComplete="off"
              style={{ ...mobileInputStyle() }}
              focusStyle={{ borderColor: T.accent }}
              accessibilityLabel="Filter history by author"
            />
            <Input
              autoCorrect={false}
              value={historyPathInput()}
              onChange={({ value }) => setHistoryPathInput(value)}
              placeholder="Path"
              autoComplete="off"
              style={{ ...mobileInputStyle() }}
              focusStyle={{ borderColor: T.accent }}
              accessibilityLabel="Filter history by path"
            />
          </View>
          <View style={{ gap: 6 }}>
            <Text style={{ color: T.muted, fontSize: MOBILE.label, fontWeight: "600", fontFamily: T.ui }}>Branch</Text>
            <Menu
              offset={4}
              placement="bottom"
              align="start"
              popupStyle={{ minWidth: 220, padding: 4, borderRadius: M.islandRadius, borderWidth: 1, borderColor: T.borderStrong, backgroundColor: T.popup, boxShadow: T.shadowMenu }}
              trigger={
                <Button
                  style={{
                    height: MOBILE.input,
                    paddingHorizontal: 11,
                    borderRadius: MOBILE.radius,
                    borderWidth: 1,
                    borderColor: T.borderStrong,
                    backgroundColor: T.elev,
                    flexDirection: "row",
                    alignItems: "center",
                    gap: 6,
                    cursor: "pointer",
                  }}
                  hoverStyle={{ backgroundColor: T.hover }}
                  focusVisibleStyle={focusRing}
                  accessibilityLabel={`Branch filter, ${historyBranch() ?? "all branches"}`}
                >
                  <Text style={{ flex: 1, color: T.fg, fontSize: MOBILE.body, fontFamily: T.ui, numberOfLines: 1 }}>
                    {historyBranch() ?? "All branches"}
                  </Text>
                  <Icon name="chevron-down" size={12} opacity={0.7} />
                </Button>
              }
            >
              <MenuItem onSelect={() => setHistoryBranch(null)} checked={historyBranch() === null} style={{ height: 40, paddingHorizontal: 10, borderRadius: M.controlRadius, cursor: "pointer" }} hoverStyle={{ backgroundColor: T.hover }}>
                <Text style={{ color: T.fg, fontSize: MOBILE.body, fontFamily: T.ui }}>All branches</Text>
              </MenuItem>
              <Each of={localBranches()} key={(item: BranchRow) => item.name}>
                {(item) => (
                  <MenuItem onSelect={() => setHistoryBranch(item().name)} checked={historyBranch() === item().name} style={{ height: 40, paddingHorizontal: 10, borderRadius: M.controlRadius, cursor: "pointer" }} hoverStyle={{ backgroundColor: T.hover }}>
                    <Text style={{ color: T.fg, fontSize: MOBILE.body, fontFamily: T.ui, numberOfLines: 1 }}>{item().name}</Text>
                  </MenuItem>
                )}
              </Each>
            </Menu>
          </View>
          <View style={{ gap: 6 }}>
            <Text style={{ color: T.muted, fontSize: MOBILE.label, fontWeight: "600", fontFamily: T.ui }}>Date</Text>
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
              {[
                { label: "All time", value: null as number | null },
                { label: "7 days", value: 7 },
                { label: "30 days", value: 30 },
                { label: "90 days", value: 90 },
                { label: "1 year", value: 365 },
              ].map((item) => {
                const active = () =>
                  item.value === null
                    ? historySince() === null
                    : historySince() !== null && Math.round((Date.now() - (historySince() ?? 0)) / 86_400_000) === item.value;
                return (
                  <Button
                    onPress={() => setHistorySince(item.value === null ? null : Date.now() - item.value * 86_400_000)}
                    selected={active()}
                    style={[
                      {
                        height: 34,
                        paddingHorizontal: 12,
                        borderRadius: 17,
                        borderWidth: 1,
                        borderColor: T.borderStrong,
                        backgroundColor: T.elev,
                        cursor: "pointer",
                      },
                      active() && { backgroundColor: T.selected, borderColor: T.selectedStrong },
                    ]}
                    hoverStyle={{ backgroundColor: T.hover }}
                    focusVisibleStyle={focusRing}
                    accessibilityLabel={item.label}
                  >
                    <Text style={{ color: active() ? T.fgStrong : T.muted, fontSize: MOBILE.label, fontWeight: active() ? "600" : "500", fontFamily: T.ui }}>
                      {item.label}
                    </Text>
                  </Button>
                );
              })}
            </View>
          </View>
        </Scroll>
      </Sheet>
    </View>
  );
}
