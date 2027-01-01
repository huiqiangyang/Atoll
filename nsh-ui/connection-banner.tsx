// Shared connection status banner for Desktop and Mobile shells.
// Stays hidden while connected or during sub-second transient blips; surfaces
// clear status, live retry countdown and icon actions when the link is down.
import { Text, View } from "nsh";
import { IconButton } from "./ui";
import { MOBILE, mobileCardShadow, mobileToneWash } from "./mobile-ui";
import { M, T } from "./theme";
import {
  connectionSummary,
  reconnectError,
  reconnectNow,
  reconnectPhase,
  showConnectionBanner,
} from "./reconnect";
import { serverDisplayAddress } from "./server-settings";

export function ConnectionBanner(props: {
  mobile?: boolean;
  onOpenServerSettings?: () => void;
}) {
  const visible = () => showConnectionBanner() && reconnectPhase() !== "connected";
  const summary = () => connectionSummary();
  const busy = () => reconnectPhase() === "connecting" || reconnectPhase() === "reconnecting";
  const wash = () => mobileToneWash(summary().tone);
  const subDetail = () => {
    const err = reconnectError().trim();
    const addr = serverDisplayAddress();
    const showAddr = addr && addr !== "local" ? addr : "";
    if (reconnectPhase() === "superseded" || reconnectPhase() === "offline") return "";
    const redundant =
      !err ||
      err === "cannot connect to atoll-server" ||
      err === "connection closed" ||
      err === "server stopping" ||
      err === "window superseded";
    if (!redundant) {
      return showAddr ? `${showAddr} · ${err}` : err;
    }
    return showAddr;
  };

  return (
    <If when={visible()}>
      <View
        testID="connection-banner"
        style={
          props.mobile
            ? {
                marginHorizontal: MOBILE.page,
                marginTop: 6,
                marginBottom: 4,
                minHeight: 42,
                paddingLeft: 12,
                paddingRight: 6,
                paddingVertical: 6,
                borderRadius: MOBILE.radius,
                borderWidth: 1,
                borderColor: wash().border,
                backgroundColor: wash().bg,
                flexDirection: "row",
                alignItems: "center",
                gap: 8,
                flexShrink: 0,
                boxShadow: mobileCardShadow(),
              }
            : {
                marginHorizontal: M.stripe,
                marginBottom: 6,
                minHeight: 32,
                paddingLeft: 11,
                paddingRight: 6,
                paddingVertical: 4,
                borderRadius: M.islandRadius,
                borderWidth: 1,
                borderColor: wash().border,
                backgroundColor: wash().bg,
                flexDirection: "row",
                alignItems: "center",
                gap: 8,
                flexShrink: 0,
              }
        }
      >
        <View
          style={{
            width: 7,
            height: 7,
            borderRadius: 4,
            backgroundColor: wash().fg,
            flexShrink: 0,
          }}
        />
        <View style={{ flex: 1, minWidth: 0, flexDirection: props.mobile ? "column" : "row", alignItems: props.mobile ? "flex-start" : "center", gap: props.mobile ? 1 : 8 }}>
          <Text
            style={{
              color: T.fgStrong,
              fontSize: props.mobile ? MOBILE.label : M.small,
              fontWeight: "600",
              fontFamily: T.ui,
              numberOfLines: 1,
            }}
          >
            {summary().detail}
          </Text>
          <If when={!!subDetail()}>
            <Text
              style={{
                flexShrink: 1,
                minWidth: 0,
                color: T.muted,
                fontSize: props.mobile ? MOBILE.micro : M.tiny,
                fontFamily: T.mono,
                numberOfLines: 1,
              }}
            >
              {subDetail()}
            </Text>
          </If>
        </View>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 4, flexShrink: 0 }}>
          <If when={summary().canRetry}>
            <IconButton
              icon="refresh"
              label={reconnectPhase() === "superseded" ? "Take over session" : "Reconnect now"}
              size={props.mobile ? 16 : 14}
              disabled={busy()}
              style={
                props.mobile
                  ? { width: 32, height: 32, borderRadius: 9 }
                  : { width: 24, height: 24, borderRadius: M.controlRadius }
              }
              onPress={() => void reconnectNow({ force: true })}
            />
          </If>
          <If when={!!props.onOpenServerSettings}>
            <IconButton
              icon="settings"
              label="Server settings"
              size={props.mobile ? 16 : 14}
              style={
                props.mobile
                  ? { width: 32, height: 32, borderRadius: 9 }
                  : { width: 24, height: 24, borderRadius: M.controlRadius }
              }
              onPress={() => props.onOpenServerSettings?.()}
            />
          </If>
        </View>
      </View>
    </If>
  );
}
