// Mobile History toolbar and filter sheet, isolated from the desktop filter
// rows in GitHistoryPanel.
import { Scroll, Text, View, safeArea, signal } from "nsh";
import { Input, Menu, Sheet } from "nsh/base";
import { MenuItem } from "./ui-menu-item";
import { Button } from "./ui-button";
import { Icon, IconButton } from "./ui";
import { M, T, focusRing } from "./theme";
import { MOBILE } from "./mobile-ui";
import {
  clearHistoryFilters,
  historyAuthor,
  historyBranch,
  historyLoading,
  historyPath,
  historySince,
  historyText,
  loadBranches,
  loadHistory,
  localBranches,
  setHistoryAuthor,
  setHistoryBranch,
  setHistoryPathInput,
  setHistorySince,
  setHistoryText,
  type BranchRow,
} from "./git";
import { relativePath } from "./workbench";
import { mobileHistoryState } from "./mobile-model";

const filtersOpen = signal(false);

function filterInput() {
  return {
  height: 36,
  paddingHorizontal: 9,
  borderRadius: 10,
  borderWidth: 1,
  get borderColor() { return T.border; },
  get backgroundColor() { return T.elev; },
  get color() { return T.fg; },
  fontSize: MOBILE.body,
  fontFamily: T.ui,
  get placeholderColor() { return T.faint; },
  };
}

export function MobileHistoryControls() {
  const filters = () => mobileHistoryState();
  return (
    <View>
      <View style={{ height: 40, flexShrink: 0, flexDirection: "row", alignItems: "center", gap: 4, paddingHorizontal: 8, borderBottomWidth: 1, borderBottomColor: T.border }}>
        <Text style={{ color: T.fgStrong, fontSize: MOBILE.row, fontWeight: "600", fontFamily: T.ui }}>History</Text>
        <Text style={{ color: T.faint, fontSize: MOBILE.meta, fontFamily: T.ui, numberOfLines: 1 }}>
          {filters().summary}
        </Text>
        <View style={{ flex: 1 }} />
        <Button
          onPress={() => filtersOpen.set(true)}
          style={{ height: 32, paddingHorizontal: 8, borderRadius: M.controlRadius, borderWidth: 1, borderColor: filters().hasFilters ? T.selectedStrong : T.borderStrong, backgroundColor: filters().hasFilters ? T.selected : T.elev, flexDirection: "row", alignItems: "center", gap: 5, cursor: "pointer" }}
          hoverStyle={{ backgroundColor: T.hover }}
          focusVisibleStyle={focusRing}
          accessibilityLabel={`Filters${filters().filterCount ? `, ${filters().filterCount} active` : ""}`}
        >
          <Icon name="tw-find" size={13} />
          <Text style={{ color: filters().hasFilters ? T.fgStrong : T.fg, fontSize: MOBILE.meta, fontFamily: T.ui }}>
            {`Filters${filters().filterCount ? ` (${filters().filterCount})` : ""}`}
          </Text>
        </Button>
        <IconButton icon="refresh" label="Refresh history" size={15} disabled={historyLoading()} style={{ width: 32, height: 32 }} onPress={() => { void loadBranches(); void loadHistory(); }} />
      </View>
      <Sheet
        open={filtersOpen()}
        side="bottom"
        grabber
        closeOnSwipe
        accessibilityLabel="History filters"
        onOpenChange={(event) => filtersOpen.set(event.open)}
        backdropStyle={{ backgroundColor: T.scrim }}
        popupStyle={{ backgroundColor: T.island, borderTopLeftRadius: 16, borderTopRightRadius: 16, borderWidth: 1, borderColor: T.borderStrong }}
        grabberStyle={{ width: 34, height: 4, borderRadius: 2, backgroundColor: T.borderStrong, marginTop: 8, marginBottom: 4 }}
      >
        <Scroll style={{ maxHeight: 560 }} contentStyle={{ padding: 12, paddingBottom: 12 + safeArea().bottom, gap: 9 }}>
          <View style={{ flexDirection: "row", alignItems: "center" }}>
            <Text style={{ flex: 1, color: T.fgStrong, fontSize: MOBILE.title, fontWeight: "600", fontFamily: T.ui }}>History Filters</Text>
            <Button
              onPress={() => { clearHistoryFilters(); filtersOpen.set(false); }}
              disabled={!filters().hasFilters}
              style={{ height: 32, paddingHorizontal: 8, borderRadius: M.controlRadius, cursor: "pointer" }}
              hoverStyle={{ backgroundColor: T.hover }}
              disabledStyle={{ opacity: 0.45 }}
              focusVisibleStyle={focusRing}
              accessibilityLabel="Clear history filters"
            >
              <Text style={{ color: T.muted, fontSize: MOBILE.meta, fontFamily: T.ui }}>Clear</Text>
            </Button>
          </View>
          <Input autoCorrect={false} value={historyText()} onChange={({ value }) => setHistoryText(value)} placeholder="Message or hash" autoComplete="off" style={{ ...filterInput() }} focusStyle={{ borderColor: T.accent }} accessibilityLabel="Filter history by text" />
          <Input autoCorrect={false} value={historyAuthor()} onChange={({ value }) => setHistoryAuthor(value)} placeholder="Author" autoComplete="off" style={{ ...filterInput() }} focusStyle={{ borderColor: T.accent }} accessibilityLabel="Filter history by author" />
          <Input autoCorrect={false} value={historyPath() ? relativePath(historyPath()!) : ""} onChange={({ value }) => setHistoryPathInput(value)} placeholder="Path" autoComplete="off" style={{ ...filterInput() }} focusStyle={{ borderColor: T.accent }} accessibilityLabel="Filter history by path" />
          <Text style={{ color: T.subtle, fontSize: MOBILE.section, fontWeight: "700", fontFamily: T.ui }}>BRANCH</Text>
          <Menu
            offset={4}
            placement="bottom"
            align="start"
            popupStyle={{ minWidth: 220, padding: 4, borderRadius: M.islandRadius, borderWidth: 1, borderColor: T.borderStrong, backgroundColor: T.popup, boxShadow: T.shadowMenu }}
            trigger={
              <Button style={{ height: 36, paddingHorizontal: 9, borderRadius: M.controlRadius, borderWidth: 1, borderColor: T.borderStrong, backgroundColor: T.elev, flexDirection: "row", alignItems: "center", gap: 5, cursor: "pointer" }} hoverStyle={{ backgroundColor: T.hover }} focusVisibleStyle={focusRing} accessibilityLabel={`Branch filter, ${historyBranch() ?? "all branches"}`}>
                <Text style={{ flex: 1, color: T.fg, fontSize: MOBILE.body, fontFamily: T.ui, numberOfLines: 1 }}>{historyBranch() ?? "All branches"}</Text>
                <Icon name="chevron-down" size={12} opacity={0.7} />
              </Button>
            }
          >
            <MenuItem onSelect={() => setHistoryBranch(null)} checked={historyBranch() === null} style={{ height: 38, paddingHorizontal: 9, borderRadius: M.controlRadius, cursor: "pointer" }} hoverStyle={{ backgroundColor: T.hover }}>
              <Text style={{ color: T.fg, fontSize: MOBILE.body, fontFamily: T.ui }}>All branches</Text>
            </MenuItem>
            <Each of={localBranches()} key={(item: BranchRow) => item.name}>
              {(item) => (
                <MenuItem onSelect={() => setHistoryBranch(item().name)} checked={historyBranch() === item().name} style={{ height: 38, paddingHorizontal: 9, borderRadius: M.controlRadius, cursor: "pointer" }} hoverStyle={{ backgroundColor: T.hover }}>
                  <Text style={{ color: T.fg, fontSize: MOBILE.body, fontFamily: T.ui, numberOfLines: 1 }}>{item().name}</Text>
                </MenuItem>
              )}
            </Each>
          </Menu>
          <Text style={{ color: T.subtle, fontSize: MOBILE.section, fontWeight: "700", fontFamily: T.ui }}>DATE</Text>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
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
                <Button onPress={() => setHistorySince(item.value === null ? null : Date.now() - item.value * 86_400_000)} selected={active()} style={[{ height: 32, paddingHorizontal: 9, borderRadius: 16, borderWidth: 1, borderColor: T.borderStrong, cursor: "pointer" }, active() && { backgroundColor: T.selected, borderColor: T.selectedStrong }]} hoverStyle={{ backgroundColor: T.hover }} focusVisibleStyle={focusRing} accessibilityLabel={item.label}>
                  <Text style={{ color: active() ? T.fgStrong : T.muted, fontSize: MOBILE.meta, fontFamily: T.ui }}>{item.label}</Text>
                </Button>
              );
            })}
          </View>
        </Scroll>
      </Sheet>
    </View>
  );
}
