import { Scroll, Text, View, effect, signal } from "nsh";
import { Dialog, Input } from "nsh/base";
import { Button } from "./ui-button";
import { CheckBoxMark, ToggleSwitch as Toggle } from "./ui-toggle";
import { M, T, focusRing, fs } from "./theme";
import { PluginConfiguration, activeIconTheme, applyPluginIconTheme, pluginIconThemes } from "./plugin-config";
import { Icon, IconButton } from "./ui";
import {
  STATUS_LABEL,
  activeThemeName,
  applyTheme,
  beginCatalogInstall,
  beginMarketInstall,
  cancelInstallReview,
  confirmInstall,
  downloadBusy,
  installBusy,
  installDetail,
  installError,
  installReview,
  marketError,
  pluginCatalog,
  pluginMarket,
  pluginQuery,
  pluginSnapshot,
  pluginThemes,
  pluginTab,
  pluginsError,
  pluginsLoading,
  refreshPluginData,
  refreshMarket,
  refreshPlugins,
  reloadPlugin,
  rollBackPlugin,
  selectedPlugin,
  setPluginEnabled,
  uninstallPlugin,
  type CatalogPlugin,
  type MarketPlugin,
  type PluginInfo,
  type InstallReview,
} from "./plugins";

const optional = signal<string[]>([]);
const showLocal = signal(false);

type PluginDetail =
  | { kind: "market"; plugin: MarketPlugin }
  | { kind: "catalog"; plugin: CatalogPlugin };
const pluginDetail = signal<PluginDetail | null>(null);

function statusColor(status: PluginInfo["status"]): string {
  if (status === "failed") return T.danger;
  if (status === "needsConsent" || status === "blocked") return T.warning;
  if (status === "disabled") return T.faint;
  return T.success;
}

function matches(text: string[], value: string): boolean {
  const q = value.trim().toLowerCase();
  return !q || text.some((item) => item.toLowerCase().includes(q));
}

function PluginListItem(props: { plugin: PluginInfo; selected: boolean; onSelect: () => void }) {
  const plugin = () => props.plugin;
  return (
    <Button
      onPress={props.onSelect}
      style={{
        minHeight: 52,
        flexDirection: "row",
        alignItems: "center",
        gap: 8,
        paddingHorizontal: 8,
        paddingVertical: 6,
        borderRadius: M.controlRadius,
        backgroundColor: props.selected ? T.selected : "transparent",
        cursor: "pointer",
      }}
      hoverStyle={{ backgroundColor: props.selected ? T.selected : T.hover }}
      focusVisibleStyle={focusRing}
      accessibilityLabel={`Select plugin ${plugin().name}`}
    >
      <View
        style={{
          width: 28,
          height: 28,
          borderRadius: 7,
          alignItems: "center",
          justifyContent: "center",
          backgroundColor: T.elev,
          borderWidth: 1,
          borderColor: T.border,
        }}
      >
        <Text style={{ color: T.fgStrong, fontSize: fs(12), fontWeight: "700", fontFamily: T.ui }}>
          {plugin().name.slice(0, 1).toUpperCase()}
        </Text>
      </View>
      <View style={{ flex: 1, minWidth: 0, gap: 1 }}>
        <Text style={{ color: T.fgStrong, fontSize: M.small, fontFamily: T.ui, numberOfLines: 1 }}>
          {plugin().name}
        </Text>
        <Text style={{ color: T.faint, fontSize: M.tiny, fontFamily: T.ui, numberOfLines: 1 }}>
          {plugin().version} · {STATUS_LABEL[plugin().status]}
        </Text>
      </View>
      <View style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: statusColor(plugin().status) }} />
    </Button>
  );
}

function PluginDetails(props: { plugin: PluginInfo }) {
  const plugin = () => props.plugin;
  const caps = () => plugin().capabilities ?? [];
  return (
    <View style={{ flex: 1, minWidth: 0, gap: 10 }}>
      <View style={{ flexDirection: "row", alignItems: "flex-start", gap: 8 }}>
        <View style={{ flex: 1, minWidth: 0, gap: 3 }}>
          <Text style={{ color: T.fgStrong, fontSize: fs(17), fontWeight: "600", fontFamily: T.ui }}>
            {plugin().name}
          </Text>
          <Text style={{ color: T.muted, fontSize: M.tiny, fontFamily: T.mono, numberOfLines: 2 }}>
            {plugin().id} · {plugin().version}
            {plugin().publisher ? ` · ${plugin().publisher}` : ""}
          </Text>
        </View>
        <Toggle
          value={() => plugin().enabled}
          small
          label={`Enable ${plugin().name}`}
          onChange={(enabled) => void setPluginEnabled(plugin().id, enabled)}
        />
      </View>
      <Text style={{ color: T.muted, fontSize: M.small, lineHeight: fs(18), fontFamily: T.ui }}>
        {plugin().description || "No description."}
      </Text>
      <If when={plugin().error}>
        <Text style={{ color: T.danger, fontSize: M.tiny, fontFamily: T.ui }}>{plugin().error}</Text>
      </If>
      <If when={plugin().warnings?.length}>
        <Text style={{ color: T.warning, fontSize: M.tiny, fontFamily: T.ui }}>
          {plugin().warnings?.join(" · ")}
        </Text>
      </If>
      <View style={{ gap: 3 }}>
        <Text style={{ color: T.subtle, fontSize: M.tiny, fontWeight: "700", fontFamily: T.ui }}>
          CONTRIBUTIONS
        </Text>
        <If when={plugin().contributions.length === 0}>
          <Text style={{ color: T.faint, fontSize: M.tiny, fontFamily: T.ui }}>No UI contributions.</Text>
        </If>
        <Each of={plugin().contributions} key={(item) => `${item.point}:${item.label}`}>
          {(item) => (
            <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
              <Text style={{ width: 110, color: T.faint, fontSize: M.tiny, fontFamily: T.mono, numberOfLines: 1 }}>
                {item().point}
              </Text>
              <Text style={{ flex: 1, color: T.fg, fontSize: M.tiny, fontFamily: T.ui, numberOfLines: 1 }}>
                {item().label}
              </Text>
            </View>
          )}
        </Each>
      </View>
      <If when={pluginIconThemes(plugin().id).length > 0}>
        <View style={{ gap: 3 }}>
          <Text style={{ color: T.subtle, fontSize: M.tiny, fontWeight: "700", fontFamily: T.ui }}>
            FILE ICON THEME
          </Text>
          <Each of={pluginIconThemes(plugin().id)} key={(theme: { id: string; label: string }) => theme.id}>
            {(theme) => {
              const active = () => activeIconTheme() === `${plugin().id}/${theme().id}`;
              return (
                <View style={{ flexDirection: "row", alignItems: "center", gap: 7 }}>
                  <Text style={{ flex: 1, color: T.fg, fontSize: M.tiny, fontFamily: T.ui }}>{theme().label}</Text>
                  <Button
                    onPress={() => void applyPluginIconTheme(plugin().id, active() ? null : theme().id)}
                    style={{
                      height: 22,
                      paddingHorizontal: 7,
                      borderRadius: M.controlRadius,
                      borderWidth: 1,
                      borderColor: active() ? T.accent : T.borderStrong,
                      cursor: "pointer",
                    }}
                    hoverStyle={{ backgroundColor: T.hover }}
                    focusVisibleStyle={focusRing}
                    accessibilityLabel={active() ? `Restore built-in icons from ${theme().label}` : `Apply icon theme ${theme().label}`}
                  >
                    <Text style={{ color: active() ? T.accent : T.fg, fontSize: M.tiny, fontFamily: T.ui }}>
                      {active() ? "Active" : "Apply"}
                    </Text>
                  </Button>
                </View>
              );
            }}
          </Each>
        </View>
      </If>
      <PluginConfiguration pluginId={plugin().id} />
      <If when={pluginThemes(plugin().id).length > 0}>
        <View style={{ gap: 3 }}>
          <Text style={{ color: T.subtle, fontSize: M.tiny, fontWeight: "700", fontFamily: T.ui }}>
            THEMES
          </Text>
          <Each of={pluginThemes(plugin().id)} key={(theme) => `${theme.pluginId}:${theme.id}`}>
            {(theme) => {
              const active = () =>
                pluginSnapshot()?.activeTheme?.pluginId === theme().pluginId &&
                pluginSnapshot()?.activeTheme?.theme.id === theme().id;
              return (
                <View style={{ flexDirection: "row", alignItems: "center", gap: 7 }}>
                  <Text style={{ flex: 1, color: T.fg, fontSize: M.tiny, fontFamily: T.ui }}>
                    {theme().name}
                  </Text>
                  <Button
                    onPress={() => void applyTheme(theme().pluginId, active() ? null : theme().id)}
                    style={{
                      height: 22,
                      paddingHorizontal: 7,
                      borderRadius: M.controlRadius,
                      borderWidth: 1,
                      borderColor: active() ? T.accent : T.borderStrong,
                      cursor: "pointer",
                    }}
                    hoverStyle={{ backgroundColor: T.hover }}
                    focusVisibleStyle={focusRing}
                    accessibilityLabel={active() ? `Restore theme from ${theme().name}` : `Apply theme ${theme().name}`}
                  >
                    <Text style={{ color: active() ? T.accent : T.fg, fontSize: M.tiny, fontFamily: T.ui }}>
                      {active() ? "Active" : "Apply"}
                    </Text>
                  </Button>
                </View>
              );
            }}
          </Each>
        </View>
      </If>
      <View style={{ gap: 3 }}>
        <Text style={{ color: T.subtle, fontSize: M.tiny, fontWeight: "700", fontFamily: T.ui }}>
          PERMISSIONS
        </Text>
        <If when={caps().length === 0}>
          <Text style={{ color: T.faint, fontSize: M.tiny, fontFamily: T.ui }}>No declared permissions.</Text>
        </If>
        <Each of={caps()} key={(cap) => cap.id}>
          {(cap) => (
            <View style={{ flexDirection: "row", alignItems: "flex-start", gap: 6 }}>
              <Text style={{ width: 115, color: T.mono, fontSize: M.tiny, fontFamily: T.mono, numberOfLines: 1 }}>
                {cap().id}
              </Text>
              <Text style={{ flex: 1, color: T.faint, fontSize: M.tiny, fontFamily: T.ui }}>
                {cap().description}
                {cap().optional ? " (optional)" : ""}
              </Text>
              <Text style={{ color: cap().granted ? T.success : T.warning, fontSize: M.tiny, fontFamily: T.ui }}>
                {cap().granted ? "granted" : "not granted"}
              </Text>
            </View>
          )}
        </Each>
      </View>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 6, flexWrap: "wrap", marginTop: 2 }}>
        <Button
          onPress={() => void reloadPlugin(plugin().id)}
          style={{ height: 26, paddingHorizontal: 9, borderRadius: M.controlRadius, borderWidth: 1, borderColor: T.borderStrong, cursor: "pointer" }}
          hoverStyle={{ backgroundColor: T.hover }}
          focusVisibleStyle={focusRing}
          accessibilityLabel={`Reload ${plugin().name}`}
        >
          <Text style={{ color: T.fg, fontSize: M.tiny, fontFamily: T.ui }}>Reload</Text>
        </Button>
        <If when={plugin().previousVersion}>
          <Button
            onPress={() => void rollBackPlugin(plugin().id)}
            style={{ height: 26, paddingHorizontal: 9, borderRadius: M.controlRadius, borderWidth: 1, borderColor: T.borderStrong, cursor: "pointer" }}
            hoverStyle={{ backgroundColor: T.hover }}
            focusVisibleStyle={focusRing}
            accessibilityLabel={`Roll back ${plugin().name}`}
          >
            <Text style={{ color: T.fg, fontSize: M.tiny, fontFamily: T.ui }}>Roll back</Text>
          </Button>
        </If>
        <View style={{ flex: 1 }} />
        <Button
          onPress={() => void uninstallPlugin(plugin().id)}
          style={{ height: 26, paddingHorizontal: 9, borderRadius: M.controlRadius, borderWidth: 1, borderColor: T.dangerBorder, cursor: "pointer" }}
          hoverStyle={{ backgroundColor: T.hover }}
          focusVisibleStyle={focusRing}
          accessibilityLabel={`Uninstall ${plugin().name}`}
        >
          <Text style={{ color: T.danger, fontSize: M.tiny, fontFamily: T.ui }}>Uninstall</Text>
        </Button>
      </View>
    </View>
  );
}

function InstalledPage() {
  const plugins = () =>
    (pluginSnapshot()?.plugins ?? []).filter((plugin) => matches([plugin.name, plugin.id, plugin.description], pluginQuery()));
  const selected = () => plugins().find((plugin) => plugin.id === selectedPlugin()) ?? plugins()[0];
  return (
    <View style={{ flexDirection: "row", gap: 14, minHeight: 360 }}>
      <View style={{ width: 250, flexShrink: 0 }}>
        <If when={plugins().length === 0}>
          <Text style={{ color: T.muted, fontSize: M.small, fontFamily: T.ui, padding: 8 }}>
            No plugins installed or linked.
          </Text>
        </If>
        <Scroll style={{ maxHeight: 440 }}>
          <View style={{ gap: 2 }}>
            <Each of={plugins()} key={(plugin) => plugin.id}>
              {(plugin) => (
                <PluginListItem
                  plugin={plugin()}
                  selected={selected()?.id === plugin().id}
                  onSelect={() => selectedPlugin.set(plugin().id)}
                />
              )}
            </Each>
          </View>
        </Scroll>
      </View>
      <View style={{ width: 1, backgroundColor: T.border }} />
      <If when={selected()} else={
        <Text style={{ color: T.faint, fontSize: M.small, fontFamily: T.ui }}>Select a plugin.</Text>
      }>
        {(plugin) => <PluginDetails plugin={plugin()} />}
      </If>
    </View>
  );
}

function MarketRow(props: { plugin: MarketPlugin; onOpen: () => void }) {
  const plugin = () => props.plugin;
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: T.border }}>
      <Button
        onPress={props.onOpen}
        style={{ flex: 1, minWidth: 0, flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 3, cursor: "pointer", borderRadius: M.controlRadius }}
        hoverStyle={{ backgroundColor: T.hover }}
        focusVisibleStyle={focusRing}
        accessibilityLabel={`View details of ${plugin().name}`}
      >
        <View style={{ width: fs(28), height: fs(28), borderRadius: 7, alignItems: "center", justifyContent: "center", backgroundColor: T.elev, borderWidth: 1, borderColor: T.border, flexShrink: 0 }}>
          <Text style={{ color: T.fgStrong, fontSize: fs(12), fontWeight: "700", fontFamily: T.ui }}>{plugin().name.slice(0, 1).toUpperCase()}</Text>
        </View>
        <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
            <Text style={{ color: T.fgStrong, fontSize: M.small, fontWeight: "600", fontFamily: T.ui }}>{plugin().name}</Text>
            <Text style={{ color: T.faint, fontSize: M.tiny, fontFamily: T.mono }}>{plugin().version}</Text>
            <If when={plugin().featured}>
              <Text style={{ color: T.warning, fontSize: M.tiny, fontFamily: T.ui }}>Featured</Text>
            </If>
            <If when={!plugin().compatible}>
              <Text style={{ color: T.danger, fontSize: M.tiny, fontFamily: T.ui }}>Incompatible</Text>
            </If>
          </View>
          <Text style={{ color: T.muted, fontSize: M.tiny, fontFamily: T.ui, numberOfLines: 2 }}>{plugin().description}</Text>
          <Text style={{ color: T.faint, fontSize: M.tiny, fontFamily: T.ui, numberOfLines: 1 }}>
            {plugin().publisherName || plugin().publisher}
            {plugin().installed ? ` · installed ${plugin().installed}` : ""}
          </Text>
        </View>
      </Button>
      <Button
        onPress={() => void beginMarketInstall(plugin())}
        disabled={!plugin().compatible}
        style={{ height: 26, paddingHorizontal: 10, borderRadius: M.controlRadius, backgroundColor: T.accent, cursor: "pointer" }}
        hoverStyle={{ filter: "brightness(1.08)" }}
        focusVisibleStyle={focusRing}
        accessibilityLabel={`Install ${plugin().name}`}
      >
        <Text style={{ color: T.onAccent, fontSize: M.tiny, fontWeight: "600", fontFamily: T.ui }}>{plugin().installed ? "Update" : "Install"}</Text>
      </Button>
    </View>
  );
}

function CatalogRow(props: { plugin: CatalogPlugin; onOpen: () => void }) {
  const plugin = () => props.plugin;
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 6 }}>
      <Button
        onPress={props.onOpen}
        style={{ flex: 1, minWidth: 0, flexDirection: "row", alignItems: "center", gap: 7, paddingVertical: 2, cursor: "pointer", borderRadius: M.controlRadius }}
        hoverStyle={{ backgroundColor: T.hover }}
        focusVisibleStyle={focusRing}
        accessibilityLabel={`View details of ${plugin().name}`}
      >
        <Icon name="folder" size={14} opacity={0.7} />
        <View style={{ flex: 1, minWidth: 0, gap: 1 }}>
          <Text style={{ color: T.fg, fontSize: M.small, fontFamily: T.ui, numberOfLines: 1 }}>
            {plugin().name} <Text style={{ color: T.faint, fontSize: M.tiny, fontFamily: T.ui }}>{plugin().version}</Text>
          </Text>
          <Text style={{ color: T.faint, fontSize: M.tiny, fontFamily: T.ui, numberOfLines: 1 }}>{plugin().description}</Text>
        </View>
      </Button>
      <Button
        onPress={() => void beginCatalogInstall(plugin())}
        disabled={!!plugin().problem}
        style={{ height: 24, paddingHorizontal: 8, borderRadius: M.controlRadius, borderWidth: 1, borderColor: T.borderStrong, cursor: "pointer" }}
        hoverStyle={{ backgroundColor: T.hover }}
        focusVisibleStyle={focusRing}
        accessibilityLabel={`Install ${plugin().name}`}
      >
        <Text style={{ color: plugin().problem ? T.faint : T.fg, fontSize: M.tiny, fontFamily: T.ui }}>Install</Text>
      </Button>
    </View>
  );
}

function PluginDetailDialog() {
  const detail = () => pluginDetail();
  const market = (): MarketPlugin | null => {
    const current = detail();
    return current?.kind === "market" ? current.plugin : null;
  };
  const catalog = (): CatalogPlugin | null => {
    const current = detail();
    return current?.kind === "catalog" ? current.plugin : null;
  };
  const name = () => market()?.name ?? catalog()?.name ?? "";
  const close = () => pluginDetail.set(null);
  const install = () => {
    const current = detail();
    close();
    if (current?.kind === "market") void beginMarketInstall(current.plugin);
    else if (current?.kind === "catalog") void beginCatalogInstall(current.plugin);
  };
  return (
    <Dialog
      open={detail() !== null}
      animation="fade"
      accessibilityLabel={`${name()} details`}
      onOpenChange={(event) => {
        if (!event.open) close();
      }}
      backdropStyle={{ backgroundColor: T.scrim }}
      style={{
        width: 560,
        maxWidth: "92%",
        maxHeight: "84%",
        margin: "auto",
        borderRadius: M.islandRadius,
        borderWidth: 1,
        borderColor: T.borderStrong,
        backgroundColor: T.popup,
        overflow: "hidden",
        boxShadow: T.shadowDialog,
      }}
    >
      <View style={{ padding: 18, gap: 10, maxHeight: "80%" }}>
        <View style={{ flexDirection: "row", alignItems: "flex-start", gap: 10 }}>
          <View style={{ width: 36, height: 36, borderRadius: 9, alignItems: "center", justifyContent: "center", backgroundColor: T.elev, borderWidth: 1, borderColor: T.border }}>
            <Text style={{ color: T.fgStrong, fontSize: fs(16), fontWeight: "700", fontFamily: T.ui }}>{name().slice(0, 1).toUpperCase()}</Text>
          </View>
          <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
            <Text style={{ color: T.fgStrong, fontSize: fs(17), fontWeight: "600", fontFamily: T.ui }}>{name()}</Text>
            <Text style={{ color: T.muted, fontSize: M.tiny, fontFamily: T.mono, numberOfLines: 1 }}>
              {market()?.id ?? catalog()?.id ?? ""} · {market()?.version ?? catalog()?.version ?? ""}
              {market()?.publisherName || market()?.publisher ? ` · ${market()?.publisherName || market()?.publisher}` : ""}
            </Text>
          </View>
          <IconButton icon="close" label="Close plugin details" size={13} onPress={close} />
        </View>
        <Scroll style={{ maxHeight: 420 }} scrollbar={true}>
          <View style={{ gap: 9 }}>
            <Text style={{ color: T.fg, fontSize: M.small, lineHeight: fs(19), fontFamily: T.ui }}>
              {market()?.description ?? catalog()?.description ?? "No description."}
            </Text>
            <View style={{ gap: 4 }}>
              <Text style={{ color: T.subtle, fontSize: M.tiny, fontWeight: "700", fontFamily: T.ui }}>DETAILS</Text>
              <Each of={[
                market() ? ["Version", market()!.version] : null,
                catalog() ? ["Version", catalog()!.version] : null,
                market() ? ["Engine", market()!.engine] : null,
                market() ? ["Publisher", market()!.publisherName || market()!.publisher] : null,
                market()?.authors.length ? ["Authors", market()!.authors.join(", ")] : null,
                market()?.categories?.length ? ["Categories", market()!.categories!.join(", ")] : null,
                market()?.homepage ? ["Homepage", market()!.homepage!] : null,
                market()?.downloads != null ? ["Downloads", String(market()!.downloads)] : null,
                catalog() ? ["Local path", catalog()!.path] : null,
                catalog() ? ["Contributions", String(catalog()!.contributions.reduce((sum, item) => sum + item.count, 0))] : null,
              ].filter((row): row is [string, string] => !!row)} key={(row) => row[0]}>
                {(row) => (
                  <View style={{ flexDirection: "row", gap: 10 }}>
                    <Text style={{ width: 105, color: T.faint, fontSize: M.tiny, fontFamily: T.ui }}>{row()[0]}</Text>
                    <Text style={{ flex: 1, minWidth: 0, color: T.fg, fontSize: M.tiny, fontFamily: T.mono, numberOfLines: 2 }}>{row()[1]}</Text>
                  </View>
                )}
              </Each>
            </View>
            <If when={!!catalog()?.problem}>
              <Text style={{ color: T.danger, fontSize: M.tiny, fontFamily: T.ui }}>{catalog()?.problem}</Text>
            </If>
          </View>
        </Scroll>
        <View style={{ flexDirection: "row", justifyContent: "flex-end", gap: 8 }}>
          <Button onPress={close} style={{ height: 28, paddingHorizontal: 12, borderRadius: M.controlRadius, cursor: "pointer" }} hoverStyle={{ backgroundColor: T.hover }} focusVisibleStyle={focusRing} accessibilityLabel="Close">
            <Text style={{ color: T.muted, fontSize: M.small, fontFamily: T.ui }}>Close</Text>
          </Button>
          <Button
            onPress={install}
            disabled={market() ? !market()!.compatible : !!catalog()?.problem}
            style={{ height: 28, paddingHorizontal: 14, borderRadius: M.controlRadius, backgroundColor: T.accent, cursor: "pointer" }}
            hoverStyle={{ filter: "brightness(1.08)" }}
            focusVisibleStyle={focusRing}
            accessibilityLabel={`Install ${name()}`}
          >
            <Text style={{ color: T.onAccent, fontSize: M.small, fontWeight: "600", fontFamily: T.ui }}>
              {market()?.installed ? "Update" : "Install"}
            </Text>
          </Button>
        </View>
      </View>
    </Dialog>
  );
}

function MarketplacePage() {
  const market = () => pluginMarket().filter((plugin) => matches([plugin.name, plugin.id, plugin.description], pluginQuery()));
  const catalog = () => pluginCatalog().filter((plugin) => matches([plugin.name, plugin.id, plugin.description], pluginQuery()));
  return (
    <View style={{ gap: 10 }}>
      <If when={marketError()}>
        <Text style={{ color: T.warning, fontSize: M.tiny, fontFamily: T.ui }}>
          Marketplace unavailable: {marketError()} — local packages are listed below.
        </Text>
      </If>
      <If when={downloadBusy()}>
        <InlineProgress label={`Downloading ${downloadBusy()}…`} />
      </If>
      <View style={{ gap: 2 }}>
        <If when={market().length === 0 && !marketError()}>
          <Text style={{ color: T.muted, fontSize: M.small, fontFamily: T.ui, paddingVertical: 8 }}>
            No marketplace plugins match this search.
          </Text>
        </If>
        <Each of={market()} key={(plugin) => plugin.id}>
          {(plugin) => <MarketRow plugin={plugin()} onOpen={() => pluginDetail.set({ kind: "market", plugin: plugin() })} />}
        </Each>
      </View>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8, marginTop: 4 }}>
        <Text style={{ color: T.subtle, fontSize: M.tiny, fontWeight: "700", fontFamily: T.ui }}>
          LOCAL PACKAGES
        </Text>
        <View style={{ flex: 1 }} />
        <Button
          onPress={() => showLocal.set(!showLocal())}
          style={{ height: 20, paddingHorizontal: 5, borderRadius: 3, cursor: "pointer" }}
          hoverStyle={{ backgroundColor: T.hover }}
          focusVisibleStyle={focusRing}
          accessibilityLabel={showLocal() ? "Hide local packages" : "Show local packages"}
        >
          <Text style={{ color: T.link, fontSize: M.tiny, fontFamily: T.ui }}>
            {showLocal() ? "Hide" : `Show (${catalog().length})`}
          </Text>
        </Button>
      </View>
      <If when={showLocal()}>
        <View style={{ gap: 1 }}>
          <If when={catalog().length === 0}>
            <Text style={{ color: T.muted, fontSize: M.tiny, fontFamily: T.ui }}>
              No local plugin packages on the server.
            </Text>
          </If>
          <Each of={catalog()} key={(plugin) => plugin.id}>
            {(plugin) => <CatalogRow plugin={plugin()} onOpen={() => pluginDetail.set({ kind: "catalog", plugin: plugin() })} />}
          </Each>
        </View>
      </If>
      <PluginDetailDialog />
    </View>
  );
}

const inlineTick = signal(0);

function InlineProgress(props: { label: string }) {
  effect(() => {
    const timer = setInterval(() => inlineTick.set(inlineTick() + 1), 70);
    return () => clearInterval(timer);
  });
  return (
    <View style={{ gap: 3 }}>
      <View style={{ height: 3, borderRadius: 2, backgroundColor: T.border, overflow: "hidden" }}>
        <View
          style={{
            width: "30%",
            height: 3,
            marginLeft: `${(inlineTick() * 7) % 70}%`,
            backgroundColor: T.accent,
          }}
        />
      </View>
      <Text style={{ color: T.muted, fontSize: M.tiny, fontFamily: T.ui }}>{props.label}</Text>
    </View>
  );
}

function InstallReviewPage(props: { review: InstallReview }) {
  const review = () => props.review;
  const optionalCaps = () => review().preview.capabilities.filter((cap) => cap.optional);
  const requiredCaps = () => review().preview.capabilities.filter((cap) => !cap.optional);
  const selected = () => optional();
  const toggle = (id: string) => {
    const current = selected();
    optional.set(current.includes(id) ? current.filter((item) => item !== id) : [...current, id]);
  };
  return (
    <View style={{ gap: 12 }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
        <IconButton icon="chevron-left" label="Back" size={14} onPress={cancelInstallReview} />
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={{ color: T.fgStrong, fontSize: fs(16), fontWeight: "600", fontFamily: T.ui }}>
            {review().preview.name} {review().preview.version}
          </Text>
          <Text style={{ color: T.muted, fontSize: M.tiny, fontFamily: T.mono, numberOfLines: 1 }}>
            {review().preview.id} · {review().sourceName}
          </Text>
        </View>
      </View>
      <Text style={{ color: T.muted, fontSize: M.small, lineHeight: fs(18), fontFamily: T.ui }}>
        {review().preview.description}
      </Text>
      <If when={review().preview.replaces}>
        <Text style={{ color: T.warning, fontSize: M.tiny, fontFamily: T.ui }}>
          Replaces installed version {review().preview.replaces}.
        </Text>
      </If>
      <If when={review().preview.unsigned}>
        <Text style={{ color: T.warning, fontSize: M.small, fontFamily: T.ui }}>
          This package is not signed by a publisher the marketplace trusts.
        </Text>
      </If>
      <If when={review().preview.signerChanged}>
        <Text style={{ color: T.danger, fontSize: M.small, fontFamily: T.ui }}>
          The signing key differs from the installed copy.
        </Text>
      </If>
      <View style={{ gap: 3 }}>
        <Text style={{ color: T.subtle, fontSize: M.tiny, fontWeight: "700", fontFamily: T.ui }}>
          PERMISSIONS
        </Text>
        <Each of={requiredCaps()} key={(cap) => cap.id}>
          {(cap) => (
            <View style={{ flexDirection: "row", gap: 7, paddingVertical: 3 }}>
              <Text style={{ color: T.success, fontSize: M.tiny, fontFamily: T.ui }}>required</Text>
              <View style={{ flex: 1, gap: 1 }}>
                <Text style={{ color: T.fg, fontSize: M.tiny, fontFamily: T.mono }}>{cap().id}</Text>
                <Text style={{ color: T.faint, fontSize: M.tiny, fontFamily: T.ui }}>{cap().description}</Text>
              </View>
            </View>
          )}
        </Each>
        <Each of={optionalCaps()} key={(cap) => cap.id}>
          {(cap) => (
            <Button
              onPress={() => toggle(cap().id)}
              style={{ minHeight: 28, flexDirection: "row", alignItems: "center", gap: 7, paddingHorizontal: 4, borderRadius: 3, cursor: "pointer" }}
              hoverStyle={{ backgroundColor: T.hover }}
              focusVisibleStyle={focusRing}
              accessibilityLabel={`Toggle permission ${cap().id}`}
            >
              <CheckBoxMark checked={() => selected().includes(cap().id)} />
              <View style={{ flex: 1, gap: 1 }}>
                <Text style={{ color: T.fg, fontSize: M.tiny, fontFamily: T.mono }}>{cap().id}</Text>
                <Text style={{ color: T.faint, fontSize: M.tiny, fontFamily: T.ui }}>{cap().description}</Text>
              </View>
            </Button>
          )}
        </Each>
      </View>
      <If when={review().preview.warnings.length > 0}>
        <Text style={{ color: T.warning, fontSize: M.tiny, fontFamily: T.ui }}>
          {review().preview.warnings.join(" · ")}
        </Text>
      </If>
      <If when={installBusy()}>
        <InlineProgress label={installDetail() || "Installing…"} />
      </If>
      <View style={{ flexDirection: "row", justifyContent: "flex-end", gap: 8 }}>
        <Button
          onPress={cancelInstallReview}
          disabled={installBusy()}
          style={{ height: 28, paddingHorizontal: 12, borderRadius: M.controlRadius, cursor: "pointer" }}
          hoverStyle={{ backgroundColor: T.hover }}
          focusVisibleStyle={focusRing}
          accessibilityLabel="Cancel"
        >
          <Text style={{ color: T.muted, fontSize: M.small, fontFamily: T.ui }}>Cancel</Text>
        </Button>
        <Button
          onPress={() => void confirmInstall(optional())}
          disabled={installBusy()}
          style={{ height: 28, paddingHorizontal: 14, borderRadius: M.controlRadius, backgroundColor: T.accent, cursor: "pointer" }}
          hoverStyle={{ filter: "brightness(1.08)" }}
          focusVisibleStyle={focusRing}
          accessibilityLabel="Install plugin"
        >
          <Text style={{ color: T.onAccent, fontSize: M.small, fontWeight: "600", fontFamily: T.ui }}>
            {installBusy() ? "Installing…" : "Install"}
          </Text>
        </Button>
      </View>
      <If when={installError()}>
        <Text style={{ color: T.danger, fontSize: M.small, fontFamily: T.ui }}>{installError()}</Text>
      </If>
    </View>
  );
}

export function PluginsSettings() {
  let loadedOnce = false;
  effect(() => {
    if (loadedOnce) return;
    loadedOnce = true;
    void refreshPluginData();
  });
  effect(() => {
    if (installReview()) optional.set([]);
  });
  const tab = () => pluginTab();
  const queryText = () => pluginQuery();
  return (
    <View>
      <If when={installReview()}>
        {(review) => <InstallReviewPage review={review()} />}
      </If>
      <If when={!installReview()}>
        <View>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8, marginBottom: 10 }}>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={{ color: T.fgStrong, fontSize: fs(15), fontWeight: "600", fontFamily: T.ui }}>Plugins</Text>
            <Text style={{ color: T.muted, fontSize: M.tiny, fontFamily: T.ui }}>
              {pluginSnapshot()?.plugins.length ?? 0} installed
              {activeThemeName() ? ` · theme ${activeThemeName()}` : ""}
            </Text>
          </View>
          <Input autoCorrect={false}
            value={queryText()}
            onChange={({ value }) => pluginQuery.set(value)}
            placeholder="Search plugins"
            autoComplete="off"
            style={{
              width: 210,
              height: 28,
              paddingHorizontal: 8,
              borderRadius: M.controlRadius,
              borderWidth: 1,
              borderColor: T.borderStrong,
              backgroundColor: T.island,
              color: T.fg,
              fontSize: M.small,
              fontFamily: T.ui,
              placeholderColor: T.faint,
            }}
            focusStyle={{ borderColor: T.accent }}
            accessibilityLabel="Search plugins"
          />
          <IconButton icon="refresh" label="Refresh plugins" size={14} disabled={pluginsLoading()} onPress={() => void refreshPluginData()} />
        </View>
        <View style={{ flexDirection: "row", gap: 2, marginBottom: 10 }}>
          <Each
            of={[
              { value: "installed" as const, label: "Installed" },
              { value: "marketplace" as const, label: "Marketplace" },
            ]}
            key={(item) => item.value}
          >
            {(item) => (
              <Button
                onPress={() => {
                  pluginTab.set(item().value);
                  if (item().value === "marketplace" && pluginMarket().length === 0) void refreshMarket(false);
                }}
                style={{
                  height: 24,
                  paddingHorizontal: 10,
                  borderRadius: 3,
                  backgroundColor: tab() === item().value ? T.selected : "transparent",
                  cursor: "pointer",
                }}
                hoverStyle={{ backgroundColor: T.hover }}
                focusVisibleStyle={focusRing}
                accessibilityLabel={item().value === "installed" ? "Installed plugins" : "Marketplace"}
              >
                <Text style={{ color: tab() === item().value ? T.fgStrong : T.muted, fontSize: M.small, fontFamily: T.ui }}>
                  {item().label}
                </Text>
              </Button>
            )}
          </Each>
        </View>
        <If when={pluginsError()}>
          <Text style={{ color: T.danger, fontSize: M.tiny, fontFamily: T.ui, marginBottom: 8 }}>{pluginsError()}</Text>
        </If>
        <If when={pluginsLoading() && !pluginSnapshot()}>
          <Text style={{ color: T.muted, fontSize: M.small, fontFamily: T.ui }}>Loading plugins…</Text>
        </If>
        <If when={tab() === "installed"}>
          <InstalledPage />
        </If>
          <If when={tab() === "marketplace"}>
            <MarketplacePage />
          </If>
        </View>
      </If>
    </View>
  );
}
