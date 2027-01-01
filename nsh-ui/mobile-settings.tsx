// Phone settings. Focused Tactile Islands cards: Server, Preferences, About.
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
  mobileIsDark,
  mobileWellBg,
} from "./mobile-ui";
import { T, focusRing, fs, setThemeMode, themeMode, type ThemeMode } from "./theme";
import { ToggleSwitch } from "./ui-toggle";
import { clampUiFontSize, prefs, setEditorSoftWrap, setUiFontSize, UI_FONT_SIZE_MAX, UI_FONT_SIZE_MIN } from "./settings";
import { saveServerAddress, serverDisplayAddress } from "./server-settings";
import { connLabel, connection } from "./workbench";
import { connectionLatencyMs, connectionSummary, reconnectNow, reconnectPhase } from "./reconnect";
import { rpc } from "./rpc";
import { checkForUpdates, workbenchVersion } from "./updates";

const THEMES: Array<{ value: ThemeMode; label: string; accessibilityLabel: string }> = [
  { value: "dark", label: "Dark", accessibilityLabel: "Dark theme" },
  { value: "light", label: "Light", accessibilityLabel: "Light theme" },
];

const ROW_BADGE_INSET = 55;

/** Reactive host metadata: reading `connection()` subscribes to reconnects
 *  that populate `rpc.serverHome` and `rpc.serverVersion`. */
function serverHome(): string {
  connection();
  return rpc.serverHome;
}

function serverVersion(): string {
  connection();
  return rpc.serverVersion;
}

function versionSummary(): string {
  const app = workbenchVersion();
  const srv = serverVersion();
  if (app && srv && app !== srv) return `v${app} · Server v${srv}`;
  const single = app || srv;
  return single ? `v${single}` : "Unknown version";
}

function RowBadge(props: { icon?: string; glyph?: string }) {
  return (
    <View
      style={{
        width: 30,
        height: 30,
        borderRadius: 8,
        borderWidth: 1,
        borderColor: mobileCardBorder(),
        backgroundColor: mobileWellBg(),
        alignItems: "center",
        justifyContent: "center",
        flexShrink: 0,
      }}
    >
      <If when={!!props.icon}>
        <Icon name={props.icon!} size={15} />
      </If>
      <If when={!props.icon && !!props.glyph}>
        <Text style={{ color: T.muted, fontSize: fs(11), fontWeight: "600", fontFamily: T.ui }}>
          {props.glyph ?? ""}
        </Text>
      </If>
    </View>
  );
}

function SettingRow(props: {
  label: string;
  description?: string;
  icon?: string;
  glyph?: string;
  first?: boolean;
  children?: any;
}) {
  return (
    <View>
      <If when={!props.first}>
        <MobileHairline inset={ROW_BADGE_INSET} />
      </If>
      <View
        style={{
          minHeight: 54,
          paddingVertical: 10,
          paddingHorizontal: 14,
          flexDirection: "row",
          alignItems: "center",
          gap: 11,
        }}
      >
        <If when={!!props.icon || !!props.glyph}>
          <RowBadge icon={props.icon} glyph={props.glyph} />
        </If>
        <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
          <Text style={{ color: T.fg, fontSize: MOBILE.row, fontWeight: "500", fontFamily: T.ui, numberOfLines: 1 }}>
            {props.label}
          </Text>
          <If when={!!props.description}>
            <Text style={{ color: T.subtle, fontSize: MOBILE.micro, lineHeight: fs(15), fontFamily: T.ui, numberOfLines: 1 }}>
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
  const dirty = () => draft().trim() !== serverDisplayAddress();
  const isLocal = () => draft().trim().toLowerCase() === "local";
  const connecting = () => reconnectPhase() === "connecting" || reconnectPhase() === "reconnecting";
  const primaryAction = () => dirty() || connection() !== "ready";
  const save = async () => {
    await saveServerAddress(draft());
    draft.set(serverDisplayAddress());
    await reconnectNow({ force: true });
  };
  const stateTone = () => connectionSummary().tone;
  const pillLabel = () => {
    const latency = connectionLatencyMs();
    if (connection() === "ready" && latency !== null) return `${connLabel()} · ${latency}ms`;
    return connLabel();
  };
  return (
    <View>
      <MobileSectionHeader title="Server" topGap={4}>
        <MobilePill label={pillLabel()} tone={stateTone()} />
      </MobileSectionHeader>
      <MobileSurface>
        <View style={{ padding: 12, gap: 8 }}>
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
            <If when={!isLocal()}>
              <IconButton
                icon="server"
                label="Use local server"
                size={17}
                style={{
                  width: MOBILE.input,
                  height: MOBILE.input,
                  borderRadius: MOBILE.radius,
                  borderWidth: 1,
                  borderColor: mobileCardBorder(),
                  backgroundColor: T.island,
                }}
                onPress={() => {
                  draft.set("local");
                  void save();
                }}
              />
            </If>
            <IconButton
              icon={dirty() ? "check" : "refresh"}
              label={dirty() ? "Save and reconnect" : "Reconnect to server"}
              size={17}
              onAccent={primaryAction()}
              disabled={connecting() && !dirty()}
              style={{
                width: MOBILE.input,
                height: MOBILE.input,
                borderRadius: MOBILE.radius,
                borderWidth: primaryAction() ? 0 : 1,
                borderColor: mobileCardBorder(),
                backgroundColor: primaryAction() ? T.accent : T.island,
              }}
              onPress={() => void save()}
            />
          </View>
          <If when={dirty()}>
            <Text style={{ paddingHorizontal: 2, color: T.warning, fontSize: MOBILE.micro, fontFamily: T.ui }}>
              Reconnecting drops unsaved tabs.
            </Text>
          </If>
          <If when={!dirty() && connection() !== "ready"}>
            <Text style={{ paddingHorizontal: 2, color: T.muted, fontSize: MOBILE.micro, fontFamily: T.ui }}>
              {connectionSummary().detail}
            </Text>
          </If>
        </View>
        <If when={!!serverHome()}>
          <MobileHairline inset={14} />
          <View
            style={{
              minHeight: 42,
              paddingVertical: 9,
              paddingHorizontal: 14,
              flexDirection: "row",
              alignItems: "center",
              gap: 8,
            }}
          >
            <Icon name="folder" size={14} opacity={0.75} />
            <Text style={{ color: T.muted, fontSize: MOBILE.body, fontFamily: T.ui }}>Host home</Text>
            <Text
              style={{
                flex: 1,
                minWidth: 0,
                textAlign: "right",
                color: T.subtle,
                fontSize: MOBILE.micro,
                fontFamily: T.mono,
                numberOfLines: 1,
              }}
            >
              {serverHome()}
            </Text>
          </View>
        </If>
      </MobileSurface>
    </View>
  );
}

/** Interface font size stepper. The scale applies immediately across the
 *  workbench, including this screen's own readout. */
function TextSizeRow() {
  const size = () => clampUiFontSize(prefs().uiFontSize);
  return (
    <SettingRow label="Text size" glyph="Aa">
      <View
        style={{
          height: 36,
          padding: 2,
          borderRadius: 11,
          borderWidth: 1,
          borderColor: mobileCardBorder(),
          backgroundColor: mobileWellBg(),
          flexDirection: "row",
          alignItems: "center",
          gap: 2,
        }}
      >
        <IconButton
          icon="remove"
          label="Smaller text"
          size={14}
          style={{
            width: 30,
            height: 30,
            borderRadius: 8,
            borderWidth: 1,
            borderColor: mobileCardBorder(),
            backgroundColor: mobileIsDark() ? T.elev : T.island,
          }}
          disabled={size() <= UI_FONT_SIZE_MIN}
          onPress={() => void setUiFontSize(size() - 1)}
        />
        <Text
          style={{
            minWidth: 44,
            paddingHorizontal: 4,
            textAlign: "center",
            color: T.fgStrong,
            fontSize: MOBILE.label,
            fontWeight: "600",
            fontFamily: T.mono,
            numberOfLines: 1,
          }}
        >
          {`${size()} px`}
        </Text>
        <IconButton
          icon="add"
          label="Larger text"
          size={14}
          style={{
            width: 30,
            height: 30,
            borderRadius: 8,
            borderWidth: 1,
            borderColor: mobileCardBorder(),
            backgroundColor: mobileIsDark() ? T.elev : T.island,
          }}
          disabled={size() >= UI_FONT_SIZE_MAX}
          onPress={() => void setUiFontSize(size() + 1)}
        />
      </View>
    </SettingRow>
  );
}

function PreferencesSection() {
  return (
    <View>
      <MobileSectionHeader title="Preferences" />
      <MobileSurface>
        <SettingRow first label="Theme" icon="appearance">
          <MobileSegment
            compact
            value={() => themeMode()}
            onChange={(value) => void setThemeMode(value)}
            options={THEMES}
          />
        </SettingRow>
        <TextSizeRow />
        <SettingRow label="Soft wrap" description="Wrap long lines in editor" icon="editor">
          <ToggleSwitch
            value={() => prefs().editorSoftWrap}
            label="Soft wrap"
            onChange={(value) => void setEditorSoftWrap(value)}
          />
        </SettingRow>
      </MobileSurface>
    </View>
  );
}

function AboutSection() {
  return (
    <View>
      <MobileSectionHeader title="About" />
      <MobileSurface>
        <View
          style={{
            minHeight: 58,
            paddingVertical: 11,
            paddingHorizontal: 14,
            flexDirection: "row",
            alignItems: "center",
            gap: 11,
          }}
        >
          <Icon name="atoll-mark" size={30} />
          <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
            <Text style={{ color: T.fgStrong, fontSize: MOBILE.row, fontWeight: "600", fontFamily: T.ui }}>
              Atoll
            </Text>
            <Text style={{ color: T.subtle, fontSize: MOBILE.micro, fontFamily: T.mono, numberOfLines: 1 }}>
              {versionSummary()}
            </Text>
          </View>
        </View>
        <MobileHairline inset={ROW_BADGE_INSET} />
        <Button
          onPress={() => checkForUpdates()}
          style={{
            minHeight: 50,
            paddingVertical: 10,
            paddingHorizontal: 14,
            flexDirection: "row",
            alignItems: "center",
            gap: 11,
            cursor: "pointer",
          }}
          hoverStyle={{ backgroundColor: T.hover }}
          focusVisibleStyle={focusRing}
          accessibilityLabel="Check for Updates"
        >
          <RowBadge icon="refresh" />
          <Text style={{ flex: 1, minWidth: 0, color: T.fg, fontSize: MOBILE.row, fontWeight: "500", fontFamily: T.ui }}>
            Check for updates
          </Text>
          <Icon name="chevron-right" size={14} opacity={0.55} />
        </Button>
      </MobileSurface>
    </View>
  );
}

export function MobileSettings() {
  return (
    <View style={{ flex: 1, minHeight: 0, backgroundColor: T.island }}>
      <MobileRootHeader title="Settings" />
      <Scroll style={{ flex: 1, minHeight: 0 }} contentStyle={{ paddingBottom: 16 }} scrollbar={false}>
        <ServerSection />
        <PreferencesSection />
        <AboutSection />
      </Scroll>
    </View>
  );
}
