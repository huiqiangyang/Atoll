import { Text, View, effect, signal } from "nsh";
import { Dialog } from "nsh/base";
import { Button } from "./ui-button";
import { CheckBoxMark } from "./ui-toggle";
import { M, T, focusRing, fs } from "./theme";
import { Icon, IconButton } from "./ui";
import { dismissPluginConsent, grantPluginConsent, pluginConsent, pluginSnapshot } from "./plugins";

const optional = signal<string[]>([]);

export function PluginConsentDialog() {
  effect(() => {
    pluginConsent();
    optional.set([]);
  });
  const request = () => pluginConsent();
  const name = () => {
    const id = request()?.pluginId;
    return pluginSnapshot()?.plugins.find((plugin) => plugin.id === id)?.name ?? id ?? "Plugin";
  };
  const required = () => request()?.capabilities.filter((cap) => !cap.optional) ?? [];
  const optionalCaps = () => request()?.capabilities.filter((cap) => cap.optional) ?? [];
  const toggle = (id: string) => {
    const current = optional();
    optional.set(current.includes(id) ? current.filter((item) => item !== id) : [...current, id]);
  };
  return (
    <Dialog
      open={!!request()}
      animation="fade"
      accessibilityLabel="Plugin permissions"
      onOpenChange={(event) => {
        if (!event.open) dismissPluginConsent();
      }}
      backdropStyle={{ backgroundColor: T.scrim }}
      style={{
        width: 520,
        maxWidth: "94%",
        margin: "auto",
        borderRadius: M.islandRadius,
        borderWidth: 1,
        borderColor: T.borderStrong,
        backgroundColor: T.popup,
        overflow: "hidden",
        boxShadow: T.shadowDialog,
      }}
    >
      <View style={{ padding: 20, gap: 11 }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
          <Icon name="tw-agents" size={18} />
          <Text style={{ flex: 1, color: T.fgStrong, fontSize: fs(15), fontWeight: "600", fontFamily: T.ui }}>
            {name()} needs permissions
          </Text>
          <IconButton icon="close" label="Close" size={13} onPress={dismissPluginConsent} />
        </View>
        <Text style={{ color: T.muted, fontSize: M.small, lineHeight: fs(18), fontFamily: T.ui }}>
          Grant only the capabilities you trust. Required permissions are part of enabling the plugin.
        </Text>
        <View style={{ gap: 4 }}>
          <Each of={required()} key={(cap) => cap.id}>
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
                <CheckBoxMark checked={() => optional().includes(cap().id)} />
                <View style={{ flex: 1, gap: 1 }}>
                  <Text style={{ color: T.fg, fontSize: M.tiny, fontFamily: T.mono }}>{cap().id}</Text>
                  <Text style={{ color: T.faint, fontSize: M.tiny, fontFamily: T.ui }}>{cap().description}</Text>
                </View>
              </Button>
            )}
          </Each>
        </View>
        <View style={{ flexDirection: "row", justifyContent: "flex-end", gap: 8 }}>
          <Button onPress={dismissPluginConsent} style={{ height: 28, paddingHorizontal: 12, borderRadius: M.controlRadius, cursor: "pointer" }} hoverStyle={{ backgroundColor: T.hover }} focusVisibleStyle={focusRing} accessibilityLabel="Not now">
            <Text style={{ color: T.muted, fontSize: M.small, fontFamily: T.ui }}>Not now</Text>
          </Button>
          <Button
            onPress={() => void grantPluginConsent(optional())}
            style={{ height: 28, paddingHorizontal: 14, borderRadius: M.controlRadius, backgroundColor: T.accent, cursor: "pointer" }}
            hoverStyle={{ filter: "brightness(1.08)" }}
            focusVisibleStyle={focusRing}
            accessibilityLabel="Grant permissions"
          >
            <Text style={{ color: T.onAccent, fontSize: M.small, fontWeight: "600", fontFamily: T.ui }}>Grant</Text>
          </Button>
        </View>
      </View>
    </Dialog>
  );
}
