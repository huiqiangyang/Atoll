// Phone settings. Tactile grouped island cards with live connection presence.
import { Scroll, Text, View, signal } from "nsh";
import { Input } from "nsh/base";
import { Button } from "./ui-button";
import { Icon, IconButton } from "./ui";
import {
  MOBILE,
  MobileHairline,
  MobilePill,
  MobileRootHeader,
  MobileSectionHeader,
  MobileSegment,
  MobileSurface,
  mobileCardBorder,
  mobileWellBg,
} from "./mobile-ui";
import { T, disabled, focusRing, fs, setThemeMode, themeMode, type ThemeMode } from "./theme";
import { ToggleSwitch } from "./ui-toggle";
import { clampUiFontSize, prefs, setEditorSoftWrap, setUiFontSize, UI_FONT_SIZE_MAX, UI_FONT_SIZE_MIN } from "./settings";
import { saveServerAddress, serverDisplayAddress } from "./server-settings";
import { boot, connLabel, connection, projectName } from "./workbench";
import { rpc } from "./rpc";
import { checkForUpdates, workbenchVersion } from "./updates";

const THEMES: Array<{ value: ThemeMode; label: string; accessibilityLabel: string }> = [
  { value: "dark", label: "Dark", accessibilityLabel: "Dark theme" },
  { value: "light", label: "Light", accessibilityLabel: "Light theme" },
];

function MobileRow(props: { label: string; description?: string; first?: boolean; children?: any }) {
  return (
    <View>
      <If when={!props.first}>
        <MobileHairline inset={14} />
      </If>
      <View
        style={{
          minHeight: 54,
          paddingVertical: 11,
          paddingHorizontal: 14,
          flexDirection: "row",
          alignItems: "center",
          gap: 12,
        }}
      >
        <View style={{ flex: 1, minWidth: 0, gap: 3 }}>
          <Text style={{ color: T.fg, fontSize: MOBILE.row, fontWeight: "500", fontFamily: T.ui }}>{props.label}</Text>
          <If when={props.description}>
            <Text style={{ color: T.subtle, fontSize: MOBILE.micro, lineHeight: fs(16), fontFamily: T.ui }}>
              {props.description ?? ""}
            </Text>
          </If>
        </View>
        <View style={{ flexShrink: 0, flexDirection: "row", alignItems: "center", gap: 6 }}>{props.children}</View>
      </View>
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
  const stateTone = () =>
    connection() === "ready" ? "success" : connection() === "connecting" ? "warning" : "danger";
  return (
    <View>
      <MobileSectionHeader title="Server" detail={rpc.serverVersion || "unknown"} topGap={6} />
      <MobileSurface>
        <View style={{ padding: 13, gap: 10 }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
            <Input
              autoCorrect={false}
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
                paddingHorizontal: 12,
                borderRadius: MOBILE.radius,
                borderWidth: 1,
                borderColor: mobileCardBorder(),
                backgroundColor: mobileWellBg(),
                color: T.fg,
                fontSize: MOBILE.body,
                fontFamily: T.mono,
                placeholderColor: T.subtle,
              }}
              focusStyle={{ borderColor: T.accent }}
              accessibilityLabel="Server address"
            />
            <Button
              onPress={() => void save()}
              style={{
                height: MOBILE.input,
                paddingHorizontal: 14,
                borderRadius: MOBILE.radius,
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
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
            <Text style={{ flex: 1, color: T.subtle, fontSize: MOBILE.micro, lineHeight: fs(16), fontFamily: T.ui }}>
              Use local for the loopback server, or host:8090 for a remote host.
            </Text>
            <Button
              onPress={() => {
                draft.set("local");
                void save();
              }}
              style={{
                height: 30,
                paddingHorizontal: 11,
                borderRadius: 9,
                borderWidth: 1,
                borderColor: mobileCardBorder(),
                backgroundColor: T.island,
                alignItems: "center",
                justifyContent: "center",
                cursor: "pointer",
              }}
              hoverStyle={{ backgroundColor: T.hover }}
              focusVisibleStyle={focusRing}
              accessibilityLabel="Use local server"
            >
              <Text style={{ color: T.fg, fontSize: MOBILE.micro, fontWeight: "500", fontFamily: T.ui }}>Local</Text>
            </Button>
          </View>
        </View>
        <MobileRow label="Connection" description="Current socket status">
          <MobilePill label={connLabel()} tone={stateTone()} />
        </MobileRow>
        <MobileRow label="Host home" description="Connected server data directory">
          <Text style={{ maxWidth: 150, color: T.muted, fontSize: MOBILE.micro, fontFamily: T.mono, numberOfLines: 1 }}>
            {rpc.serverHome || "local"}
          </Text>
        </MobileRow>
      </MobileSurface>
      <Text
        style={{
          paddingHorizontal: MOBILE.page + 4,
          paddingTop: 7,
          paddingBottom: 2,
          color: T.subtle,
          fontSize: MOBILE.micro,
          lineHeight: fs(16),
          fontFamily: T.ui,
        }}
      >
        Changing the server reconnects this window and drops unsaved tabs.
      </Text>
    </View>
  );
}

/** The phone's text size. The interface font size scales every text size in the
 *  workbench, including this screen's own, so the readout grows as you raise it. */
function TextSizeRow() {
  const size = () => clampUiFontSize(prefs().uiFontSize);
  return (
    <MobileRow label="Text size" description="Scales interface text across the workbench">
      <IconButton
        icon="remove"
        label="Smaller text"
        size={15}
        style={{
          width: 34,
          height: 34,
          borderRadius: 9,
          borderWidth: 1,
          borderColor: mobileCardBorder(),
          backgroundColor: T.island,
        }}
        disabled={size() <= UI_FONT_SIZE_MIN}
        onPress={() => void setUiFontSize(size() - 1)}
      />
      <Text style={{ width: 44, textAlign: "center", color: T.fgStrong, fontSize: MOBILE.body, fontWeight: "600", fontFamily: T.mono }}>
        {`${size()} px`}
      </Text>
      <IconButton
        icon="add"
        label="Larger text"
        size={15}
        style={{
          width: 34,
          height: 34,
          borderRadius: 9,
          borderWidth: 1,
          borderColor: mobileCardBorder(),
          backgroundColor: T.island,
        }}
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
      <MobileSurface>
        <MobileRow first label="Theme" description="Islands Dark or Light, saved per device">
          <MobileSegment
            compact
            value={() => themeMode()}
            onChange={(value) => void setThemeMode(value)}
            options={THEMES}
          />
        </MobileRow>
        <TextSizeRow />
      </MobileSurface>
    </View>
  );
}

function EditorSection() {
  return (
    <View>
      <MobileSectionHeader title="Editor" />
      <MobileSurface>
        <MobileRow first label="Soft wrap" description="Wrap long lines instead of horizontal scroll">
          <ToggleSwitch
            value={() => prefs().editorSoftWrap}
            label="Soft wrap"
            onChange={(value) => void setEditorSoftWrap(value)}
          />
        </MobileRow>
      </MobileSurface>
    </View>
  );
}

function AboutSection() {
  return (
    <View>
      <MobileSectionHeader title="About" />
      <MobileSurface>
        <MobileRow first label="Workbench" description="Atoll, built with nsh">
          <Text style={{ color: T.muted, fontSize: MOBILE.label, fontFamily: T.mono }}>
            {workbenchVersion() || rpc.serverVersion || "unknown"}
          </Text>
        </MobileRow>
        <MobileRow label="Updates" description="Check the server feed for a newer build">
          <Button
            onPress={() => checkForUpdates()}
            style={{
              height: 32,
              paddingHorizontal: 13,
              borderRadius: 9,
              borderWidth: 1,
              borderColor: mobileCardBorder(),
              backgroundColor: T.island,
              alignItems: "center",
              justifyContent: "center",
              cursor: "pointer",
            }}
            hoverStyle={{ backgroundColor: T.hover }}
            focusVisibleStyle={focusRing}
            accessibilityLabel="Check for Updates"
          >
            <Text style={{ color: T.fg, fontSize: MOBILE.label, fontWeight: "500", fontFamily: T.ui }}>Check</Text>
          </Button>
        </MobileRow>
        <MobileRow label="Project">
          <Text style={{ maxWidth: 180, color: T.muted, fontSize: MOBILE.label, fontFamily: T.ui, numberOfLines: 1 }}>
            {projectName()}
          </Text>
        </MobileRow>
        <MobileRow label="Server">
          <Text style={{ color: T.muted, fontSize: MOBILE.label, fontFamily: T.mono }}>{rpc.serverVersion || "unknown"}</Text>
        </MobileRow>
      </MobileSurface>
    </View>
  );
}

export function MobileSettings() {
  const version = () => workbenchVersion() || rpc.serverVersion;
  return (
    <View style={{ flex: 1, minHeight: 0, backgroundColor: T.island }}>
      <MobileRootHeader title="Settings" badge={version() ? `v${version()}` : undefined} />
      <Scroll style={{ flex: 1, minHeight: 0 }} contentStyle={{ paddingBottom: 16 }} scrollbar={false}>
        <ServerSection />
        <AppearanceSection />
        <EditorSection />
        <AboutSection />
        <View style={{ flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: MOBILE.page + 4, paddingTop: 14 }}>
          <Icon name="settings" size={13} opacity={0.55} />
          <Text style={{ color: T.subtle, fontSize: MOBILE.micro, fontFamily: T.ui }}>Settings are saved per device.</Text>
        </View>
      </Scroll>
    </View>
  );
}
