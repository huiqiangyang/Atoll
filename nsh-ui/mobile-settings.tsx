// Phone settings. The desktop Settings dialog is a resizable window and does
// not fit a phone; this screen keeps the same primitives in a single column.
import { Scroll, Text, View, signal } from "nsh";
import { Input } from "nsh/base";
import { Button } from "./ui-button";
import { Icon, IconButton } from "./ui";
import { MOBILE, MobileSectionHeader, MobileTopBar } from "./mobile-ui";
import { M, T, disabled, focusRing, fs, setThemeMode, themeMode, type ThemeMode } from "./theme";
import { ToggleSwitch } from "./ui-toggle";
import { clampUiFontSize, prefs, setEditorSoftWrap, setUiFontSize, UI_FONT_SIZE_MAX, UI_FONT_SIZE_MIN } from "./settings";
import { saveServerAddress, serverDisplayAddress } from "./server-settings";
import { boot, connLabel, connection, projectName } from "./workbench";
import { rpc } from "./rpc";
import { checkForUpdates, workbenchVersion } from "./updates";

const THEMES: Array<{ value: ThemeMode; label: string }> = [
  { value: "dark", label: "Dark" },
  { value: "light", label: "Light" },
];

function MobileRow(props: { label: string; description?: string; children?: any }) {
  return (
    <View
      style={{
        minHeight: 56,
        paddingVertical: 9,
        paddingHorizontal: 14,
        flexDirection: "row",
        alignItems: "center",
        gap: 12,
        borderBottomWidth: 1,
        borderBottomColor: T.border,
      }}
    >
      <View style={{ flex: 1, minWidth: 0, gap: 3 }}>
        <Text style={{ color: T.fg, fontSize: MOBILE.row, fontFamily: T.ui }}>{props.label}</Text>
        <If when={props.description}>
          <Text style={{ color: T.faint, fontSize: MOBILE.meta, lineHeight: fs(16), fontFamily: T.ui }}>
            {props.description ?? ""}
          </Text>
        </If>
      </View>
      <View style={{ flexShrink: 0, flexDirection: "row", alignItems: "center", gap: 6 }}>{props.children}</View>
    </View>
  );
}

function ServerSection() {
  const draft = signal(serverDisplayAddress());
  const save = async () => {
    await saveServerAddress(draft());
    draft.set(serverDisplayAddress());
    await boot();
  };
  const stateColor = () =>
    connection() === "ready" ? T.success : connection() === "connecting" ? T.warning : T.danger;
  return (
    <View>
      <MobileSectionHeader title="Server" detail={rpc.serverVersion || "unknown"} />
      <View
        style={{
          padding: 10,
          gap: 8,
          borderBottomWidth: 1,
          borderBottomColor: T.border,
        }}
      >
        <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
          <Input autoCorrect={false}
            value={draft()}
            onChange={({ value }) => draft.set(value)}
            onSubmit={() => void save()}
            placeholder="local or host:8090"
            autoComplete="off"
            autoCapitalize="none"
            style={{
              flex: 1,
              minWidth: 0,
              height: MOBILE.input,
              paddingHorizontal: 9,
              borderRadius: 10,
              borderWidth: 1,
              borderColor: T.borderStrong,
              backgroundColor: T.elev,
              color: T.fg,
              fontSize: MOBILE.body,
              fontFamily: T.mono,
              placeholderColor: T.faint,
            }}
            focusStyle={{ borderColor: T.accent }}
            accessibilityLabel="Server address"
          />
          <Button
            onPress={() => void save()}
            style={{
              height: MOBILE.input,
              paddingHorizontal: 12,
              borderRadius: 10,
              backgroundColor: T.accent,
              alignItems: "center",
              justifyContent: "center",
              cursor: "pointer",
            }}
            hoverStyle={{ filter: "brightness(1.08)" }}
            disabledStyle={disabled}
            focusVisibleStyle={focusRing}
            accessibilityLabel="Reconnect to server"
          >
            <Text style={{ color: T.onAccent, fontSize: MOBILE.label, fontWeight: "600", fontFamily: T.ui }}>
              Reconnect
            </Text>
          </Button>
        </View>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
          <Text style={{ flex: 1, color: T.faint, fontSize: MOBILE.meta, lineHeight: fs(16), fontFamily: T.ui }}>
            local uses the bundled or loopback server. Enter host:8090, http://host:8090 or ws://host:8090/api/ws for a remote server.
          </Text>
          <Button
            onPress={() => {
              draft.set("local");
              void save();
            }}
            style={{
              height: 28,
              paddingHorizontal: 9,
              borderRadius: M.controlRadius,
              borderWidth: 1,
              borderColor: T.borderStrong,
              alignItems: "center",
              justifyContent: "center",
              cursor: "pointer",
            }}
            hoverStyle={{ backgroundColor: T.hover }}
            focusVisibleStyle={focusRing}
            accessibilityLabel="Use local server"
          >
            <Text style={{ color: T.fg, fontSize: MOBILE.meta, fontFamily: T.ui }}>Local</Text>
          </Button>
        </View>
      </View>
      <MobileRow label="Connection" description="The current socket and host version.">
        <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
          <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: stateColor() }} />
          <Text style={{ color: stateColor(), fontSize: MOBILE.meta, fontFamily: T.ui }}>{connLabel()}</Text>
        </View>
      </MobileRow>
      <MobileRow label="Host home" description="The data directory of the connected server.">
        <Text style={{ maxWidth: 160, color: T.muted, fontSize: MOBILE.meta, fontFamily: T.mono, numberOfLines: 1 }}>
          {rpc.serverHome || "local"}
        </Text>
      </MobileRow>
      <View style={{ padding: 12 }}>
        <Text style={{ color: T.faint, fontSize: MOBILE.meta, lineHeight: fs(17), fontFamily: T.ui }}>
          Changing the server reconnects this window. Unsaved tabs are lost.
        </Text>
      </View>
    </View>
  );
}

/** The phone's text size. The interface font size scales every text size in the
 *  workbench, including this screen's own, so the readout grows as you raise it. */
function TextSizeRow() {
  const size = () => clampUiFontSize(prefs().uiFontSize);
  return (
    <MobileRow label="Text size" description="Scales every text size in the workbench, on this window and on your other devices.">
      <Text style={{ width: 46, textAlign: "center", color: T.fgStrong, fontSize: MOBILE.body, fontFamily: T.mono }}>
        {`${size()} px`}
      </Text>
      <IconButton
        icon="remove"
        label="Smaller text"
        disabled={size() <= UI_FONT_SIZE_MIN}
        onPress={() => void setUiFontSize(size() - 1)}
      />
      <IconButton
        icon="add"
        label="Larger text"
        disabled={size() >= UI_FONT_SIZE_MAX}
        onPress={() => void setUiFontSize(size() + 1)}
      />
    </MobileRow>
  );
}

function AppearanceSection() {
  return (
    <View>
      <MobileSectionHeader title="Appearance" />
      <MobileRow label="Theme" description="Choose the dark or light Islands theme; applied immediately and saved per device.">
        <View
          style={{
            flexDirection: "row",
            alignItems: "center",
            gap: 2,
            padding: 2,
            borderRadius: M.controlRadius,
            backgroundColor: T.elev,
            borderWidth: 1,
            borderColor: T.borderStrong,
          }}
        >
          <Each of={THEMES} key={(theme) => theme.value}>
            {(theme) => (
              <Button
                onPress={() => void setThemeMode(theme().value)}
                selected={themeMode() === theme().value}
                style={[
                  { height: 26, paddingHorizontal: 10, borderRadius: 4, cursor: "pointer" },
                  themeMode() === theme().value && { backgroundColor: T.selected },
                ]}
                hoverStyle={{ backgroundColor: T.hover }}
                focusVisibleStyle={focusRing}
                accessibilityLabel={`${theme().label} theme`}
              >
                <Text
                  style={{
                    color: themeMode() === theme().value ? T.fgStrong : T.muted,
                    fontSize: MOBILE.meta,
                    fontFamily: T.ui,
                  }}
                >
                  {theme().label}
                </Text>
              </Button>
            )}
          </Each>
        </View>
      </MobileRow>
      <TextSizeRow />
    </View>
  );
}

function EditorSection() {
  return (
    <View>
      <MobileSectionHeader title="Editor" />
      <MobileRow label="Soft wrap" description="Wrap long lines at the editor width instead of scrolling sideways.">
        <ToggleSwitch
          value={() => prefs().editorSoftWrap}
          label="Soft wrap"
          onChange={(value) => void setEditorSoftWrap(value)}
        />
      </MobileRow>
    </View>
  );
}

function AboutSection() {
  return (
    <View>
      <MobileSectionHeader title="About" />
      <MobileRow label="Workbench" description="Atoll, built with nsh.">
        <Text style={{ color: T.muted, fontSize: MOBILE.meta, fontFamily: T.mono }}>
          {workbenchVersion() || rpc.serverVersion || "unknown"}
        </Text>
      </MobileRow>
      <MobileRow label="Updates" description="Check the connected server for a newer version.">
        <Button onPress={() => checkForUpdates()} accessibilityLabel="Check for Updates">
          <Text style={{ color: T.fg, fontSize: MOBILE.meta, fontFamily: T.ui }}>Check for Updates</Text>
        </Button>
      </MobileRow>
      <MobileRow label="Project">
        <Text style={{ maxWidth: 180, color: T.muted, fontSize: MOBILE.meta, fontFamily: T.ui, numberOfLines: 1 }}>
          {projectName()}
        </Text>
      </MobileRow>
      <MobileRow label="Server">
        <Text style={{ color: T.muted, fontSize: MOBILE.meta, fontFamily: T.mono }}>{rpc.serverVersion || "unknown"}</Text>
      </MobileRow>
    </View>
  );
}

export function MobileSettings() {
  return (
    <View style={{ flex: 1, minHeight: 0, backgroundColor: T.island }}>
      <MobileTopBar title="Settings" subtitle="Server, editor & appearance" />
      <Scroll style={{ flex: 1, minHeight: 0 }} contentStyle={{ paddingBottom: 24 }} scrollbar={false}>
        <ServerSection />
        <AppearanceSection />
        <EditorSection />
        <AboutSection />
        <View style={{ flexDirection: "row", alignItems: "center", gap: 6, padding: 14 }}>
          <Icon name="settings" size={14} opacity={0.5} />
          <Text style={{ color: T.faint, fontSize: MOBILE.meta, fontFamily: T.ui }}>Settings are saved per device.</Text>
        </View>
      </Scroll>
    </View>
  );
}
