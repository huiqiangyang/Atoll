import { Overlay, Scroll, Text, View, effect, signal, windowSize } from "nsh";
import { Input, Menu, NumberInput } from "nsh/base";
import { Button } from "./ui-button";
import { ToggleSwitch as Toggle } from "./ui-toggle";
import { M, T, disabled, focusRing, fs, setThemeMode, themeMode } from "./theme";
import { Icon, projectLabel } from "./ui";
import { MenuItem } from "./ui-menu-item";
import { connLabel, connection, project } from "./workbench";
import { connectionLatencyMs, connectionSummary, reconnectNow, reconnectPhase } from "./reconnect";
import { LanguageServersSettings } from "./language-servers-settings";
import { PluginsSettings } from "./plugins-settings";
import { actionGroups, actionShortcutLabel, type ActionDefinition } from "./actions";
import { keymapPreset, keymapPresetLabel, setKeymapPreset } from "./keymap-preset";
import { rpc } from "./rpc";
import { checkForUpdates, workbenchVersion } from "./updates";
import { saveServerAddress, serverAddress, serverDisplayAddress } from "./server-settings";
import {
  applySettings,
  cancelSettingsDiscard,
  closeSettings,
  confirmSettingsDiscard,
  resetDraft,
  switchScope,
  settingsCategory,
  settingsDraft,
  settingsDirty,
  settingsError,
  settingsConfirm,
  settingsLoading,
  settingsOpen,
  settingsSaving,
  settingsScope,
  settingsStatus,
  requestCloseSettings,
  requestScope,
  UI_FONT_SIZE_MAX,
  UI_FONT_SIZE_MIN,
  updateDraft,
  type SettingsCategory,
  type WorkbenchPrefs,
} from "./settings";
type CategoryDef = { id: SettingsCategory; label: string; icon: string };
const CATEGORIES: CategoryDef[] = [
  { id: "appearance", label: "Appearance", icon: "appearance" },
  { id: "editor", label: "Editor", icon: "editor" },
  { id: "agents", label: "Agents", icon: "tw-agents" },
  { id: "languages", label: "Languages", icon: "file-text" },
  { id: "plugins", label: "Plugins", icon: "plugin" },
  { id: "terminal", label: "Terminal", icon: "tw-terminal" },
  { id: "keymap", label: "Keymap", icon: "keyboard" },
  { id: "server", label: "Server", icon: "server" },
  { id: "about", label: "About", icon: "info" },
];
const NAV_WIDTH = 184;
function SectionTitle(props: { children: string }) {
  return (
    <Text
      style={{
        color: T.fgStrong,
        fontSize: fs(15),
        fontWeight: "600",
        fontFamily: T.ui,
        marginBottom: 4,
      }}
    >
      {props.children}
    </Text>
  );
}
function Row(props: { label: string; description?: string; children?: any }) {
  return (
    <View
      style={{
        minHeight: 44,
        paddingVertical: 7,
        flexDirection: "row",
        alignItems: "center",
        gap: 16,
        borderBottomWidth: 1,
        borderBottomColor: T.border,
      }}
    >
      <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
        <Text style={{ color: T.fg, fontSize: M.ui, fontFamily: T.ui }}>{props.label}</Text>
        <If when={props.description}>
          <Text style={{ color: T.subtle, fontSize: M.tiny, lineHeight: fs(15), fontFamily: T.ui }}>
            {props.description ?? ""}
          </Text>
        </If>
      </View>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>{props.children}</View>
    </View>
  );
}
function NumberBox(props: {
  value: number;
  min: number;
  max: number;
  suffix?: string;
  label: string;
  onChange: (value: number) => void;
}) {
  return (
    <NumberInput
      value={props.value}
      min={props.min}
      max={props.max}
      step={1}
      accessibilityLabel={props.label}
      onChange={({ value }) => {
        if (value !== null) props.onChange(value);
      }}
      style={{
        width: 116,
        height: 28,
        flexDirection: "row",
        alignItems: "stretch",
        borderRadius: M.controlRadius,
        borderWidth: 1,
        borderColor: T.borderStrong,
        backgroundColor: T.island,
        overflow: "hidden",
      }}
      inputStyle={{
        flex: 1,
        minWidth: 40,
        height: 26,
        paddingHorizontal: 0,
        textAlign: "center",
        color: T.fgStrong,
        fontSize: M.small,
        fontFamily: T.mono,
      }}
      decrementButtonStyle={{
        width: 26,
        height: 26,
        alignItems: "center",
        justifyContent: "center",
        cursor: "pointer",
        backgroundColor: "transparent",
      }}
      incrementButtonStyle={{
        width: 26,
        height: 26,
        alignItems: "center",
        justifyContent: "center",
        cursor: "pointer",
        backgroundColor: "transparent",
      }}
      decrementButton={<Text style={{ color: T.muted, fontSize: 14, fontFamily: T.ui }}>−</Text>}
      incrementButton={<Text style={{ color: T.muted, fontSize: 14, fontFamily: T.ui }}>+</Text>}
      suffix={
        props.suffix ? (
          <View style={{ height: 26, justifyContent: "center", paddingRight: 4 }}>
            <Text style={{ color: T.muted, fontSize: M.tiny, fontFamily: T.mono }}>
              {props.suffix.trim()}
            </Text>
          </View>
        ) : undefined
      }
    />
  );
}
function TextBox(props: { value: string; label: string; onChange: (value: string) => void; disabled?: boolean }) {
  return (
    <Input autoCorrect={false}
      value={props.value}
      onChange={({ value }) => props.onChange(value)}
      disabled={props.disabled}
      style={{
        width: 260,
        height: 28,
        paddingHorizontal: 8,
        borderRadius: M.controlRadius,
        borderWidth: 1,
        borderColor: T.borderStrong,
        backgroundColor: T.island,
        color: T.fg,
        fontSize: M.small,
        fontFamily: T.mono,
        placeholderColor: T.faint,
      }}
      focusStyle={{ borderColor: T.accent }}
      accessibilityLabel={props.label}
      autoComplete="off"
      autoCapitalize="none"
    />
  );
}

/** The monospaced families the editor and the terminal pickers offer. */
const FONT_FAMILIES = [
  "JetBrains Mono",
  "SF Mono",
  "Menlo",
  "Monaco",
  "Cascadia Code",
  "Consolas",
  "Fira Code",
  "Source Code Pro",
  "IBM Plex Mono",
  "monospace",
];

/** The interface families the Appearance picker offers. The first is the one the
 *  client bundles, so it is what a machine without the others falls back to. */
const UI_FONT_FAMILIES = [
  "Inter",
  "system-ui",
  "-apple-system",
  "Segoe UI",
  "PingFang SC",
  "Helvetica Neue",
  "Arial",
  "sans-serif",
];

function FontPicker(props: {
  value: string;
  label: string;
  onChange: (value: string) => void;
  families?: readonly string[];
  /** What an empty choice means; a fallback font picker leaves it unset. */
  emptyLabel?: string;
  disabled?: boolean;
}) {
  const families = props.families ?? FONT_FAMILIES;
  const values = () => (families.includes(props.value) ? families : [props.value, ...families]);
  const empty = props.emptyLabel ?? "None";
  return (
    <Menu
      offset={4}
      placement="bottom"
      align="end"
      popupStyle={{
        minWidth: 260,
        padding: 4,
        borderRadius: M.islandRadius,
        borderWidth: 1,
        borderColor: T.borderStrong,
        backgroundColor: T.popup,
        boxShadow: T.shadowMenu,
      }}
      trigger={
        <Button
          disabled={props.disabled}
          style={{
            width: 260,
            height: 30,
            paddingHorizontal: 9,
            borderRadius: M.controlRadius,
            borderWidth: 1,
            borderColor: T.borderStrong,
            backgroundColor: T.island,
            flexDirection: "row",
            alignItems: "center",
            gap: 5,
            cursor: props.disabled ? "default" : "pointer",
          }}
          hoverStyle={{ backgroundColor: T.hover }}
          disabledStyle={disabled}
          focusVisibleStyle={focusRing}
          accessibilityLabel={props.label}
        >
          <Text
            style={{
              flex: 1,
              minWidth: 0,
              color: props.value ? T.fg : T.faint,
              fontSize: M.small,
              fontFamily: props.value || T.ui,
              numberOfLines: 1,
            }}
          >
            {props.value || empty}
          </Text>
          <Icon name="chevron-down" size={12} opacity={0.7} />
        </Button>
      }
    >
      <Each of={values()} key={(font: string) => font}>
        {(font) => (
          <MenuItem
            onSelect={() => props.onChange(font())}
            checked={props.value === font()}
            style={{ height: 32, paddingHorizontal: 9, borderRadius: M.controlRadius, cursor: "pointer" }}
            hoverStyle={{ backgroundColor: T.hover }}
            focusStyle={{ backgroundColor: T.hover }}
          >
            <Text style={{ flex: 1, color: T.fg, fontSize: fs(13), fontFamily: font(), numberOfLines: 1 }}>{font()}</Text>
            <If when={props.value === font()}>
              <Icon name="check" size={13} />
            </If>
          </MenuItem>
        )}
      </Each>
      <If when={props.emptyLabel !== undefined}>
        <MenuItem
          onSelect={() => props.onChange("")}
          checked={props.value === ""}
          style={{ height: 32, paddingHorizontal: 9, borderRadius: M.controlRadius, cursor: "pointer" }}
          hoverStyle={{ backgroundColor: T.hover }}
          focusStyle={{ backgroundColor: T.hover }}
        >
          <Text style={{ flex: 1, color: T.muted, fontSize: fs(13), fontFamily: T.ui, numberOfLines: 1 }}>{empty}</Text>
          <If when={props.value === ""}>
            <Icon name="check" size={13} />
          </If>
        </MenuItem>
      </If>
    </Menu>
  );
}

function ScopeSwitch() {
  return (
    <View
      style={{
        flexDirection: "row",
        alignItems: "center",
        padding: 2,
        gap: 2,
        borderRadius: M.controlRadius,
        backgroundColor: T.island,
        borderWidth: 1,
        borderColor: T.borderStrong,
      }}
    >
      <Button
        onPress={() => requestScope("global")}
        disabled={settingsLoading() || settingsSaving()}
        selected={settingsScope() === "global"}
        style={[
          { height: 22, paddingHorizontal: 9, borderRadius: 3, cursor: "pointer" },
          settingsScope() === "global" && { backgroundColor: T.selected },
        ]}
        hoverStyle={{ backgroundColor: T.hover }}
        disabledStyle={disabled}
        focusVisibleStyle={focusRing}
        accessibilityLabel="Global settings"
      >
        <Text
          style={{
            color: settingsScope() === "global" ? T.fgStrong : T.muted,
            fontSize: M.tiny,
            fontFamily: T.ui,
          }}
        >
          Global
        </Text>
      </Button>
      <Button
        onPress={() => requestScope("project")}
        disabled={!project() || settingsLoading() || settingsSaving()}
        selected={settingsScope() === "project"}
        style={[
          { height: 22, paddingHorizontal: 9, borderRadius: 3, cursor: "pointer" },
          settingsScope() === "project" && { backgroundColor: T.selected },
        ]}
        hoverStyle={{ backgroundColor: T.hover }}
        disabledStyle={disabled}
        focusVisibleStyle={focusRing}
        accessibilityLabel="Project settings"
      >
        <Text
          style={{
            color: settingsScope() === "project" ? T.fgStrong : T.muted,
            fontSize: M.tiny,
            fontFamily: T.ui,
          }}
        >
          Project
        </Text>
      </Button>
    </View>
  );
}
function ThemePreviewSwatch(props: { mode: "dark" | "light" }) {
  const dark = props.mode === "dark";
  return (
    <View
      style={{
        width: 28,
        height: 18,
        padding: 2,
        borderRadius: 4,
        borderWidth: 1,
        borderColor: dark ? "#40434a" : "#c9ccd4",
        backgroundColor: dark ? "#26282c" : "#e9eaee",
        flexDirection: "row",
        gap: 2,
      }}
    >
      <View style={{ width: 6, height: "100%", borderRadius: 2, backgroundColor: dark ? "#191a1c" : "#ffffff" }} />
      <View style={{ flex: 1, height: "100%", borderRadius: 2, backgroundColor: dark ? "#191a1c" : "#ffffff", padding: 2, gap: 2 }}>
        <View style={{ width: 10, height: 2, borderRadius: 1, backgroundColor: dark ? "#3871e1" : "#3574f0" }} />
        <View style={{ width: 7, height: 2, borderRadius: 1, backgroundColor: dark ? "#5f6269" : "#b8bcc7" }} />
      </View>
    </View>
  );
}

function AppearancePage() {
  const draft = () => settingsDraft();
  const themes = [
    { value: "dark" as const, label: "Dark" },
    { value: "light" as const, label: "Light" },
  ];
  return (
    <View>
      <SectionTitle>Appearance</SectionTitle>
      <Row label="Theme" description="Choose Dark or Light Islands; applies immediately and saves per device.">
        <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
          <Each of={themes} key={(theme) => theme.value}>
            {(theme) => {
              const active = () => themeMode() === theme().value;
              return (
                <Button
                  onPress={() => void setThemeMode(theme().value)}
                  selected={active()}
                  style={{
                    height: 32,
                    paddingHorizontal: 9,
                    borderRadius: M.widgetRadius,
                    borderWidth: 1,
                    borderColor: active() ? T.accent : T.borderStrong,
                    backgroundColor: active() ? T.userBubbleBg : T.island,
                    flexDirection: "row",
                    alignItems: "center",
                    gap: 7,
                    cursor: "pointer",
                  }}
                  hoverStyle={{ backgroundColor: active() ? T.userBubbleBg : T.hover }}
                  focusVisibleStyle={focusRing}
                  accessibilityLabel={`${theme().label} theme`}
                >
                  <ThemePreviewSwatch mode={theme().value} />
                  <Text style={{ color: active() ? T.fgStrong : T.muted, fontSize: M.small, fontWeight: active() ? "600" : "400", fontFamily: T.ui }}>
                    {theme().label}
                  </Text>
                </Button>
              );
            }}
          </Each>
        </View>
      </Row>
      <Row label="Use custom font" description="Draw panels, dialogs, and agent chat in a font family of your choice.">
        <Toggle
          value={() => draft().useCustomFont}
          label="Use custom font"
          onChange={(value) => updateDraft({ useCustomFont: value })}
        />
      </Row>
      <Row label="Interface font" description="Font family used across the interface when custom font is on.">
        <FontPicker
          value={draft().uiFontFamily}
          label="Interface font family"
          families={UI_FONT_FAMILIES}
          disabled={!draft().useCustomFont}
          onChange={(value) => updateDraft({ uiFontFamily: value })}
        />
      </Row>
      <Row label="Fallback font" description="Tried when the interface font lacks a character.">
        <FontPicker
          value={draft().uiFontFallback}
          label="Interface fallback font"
          emptyLabel="None"
          families={UI_FONT_FAMILIES}
          disabled={!draft().useCustomFont}
          onChange={(value) => updateDraft({ uiFontFallback: value })}
        />
      </Row>
      <Row label="Interface font size" description="Scales every text size in the interface.">
        <NumberBox
          value={draft().uiFontSize}
          min={UI_FONT_SIZE_MIN}
          max={UI_FONT_SIZE_MAX}
          suffix=" px"
          label="interface font size"
          onChange={(value) => updateDraft({ uiFontSize: value })}
        />
      </Row>
    </View>
  );
}
function EditorPage() {
  const draft = () => settingsDraft();
  return (
    <View>
      <SectionTitle>Editor</SectionTitle>
      <Row label="Font family" description="Monospaced family used by the code editor.">
        <FontPicker
          value={draft().editorFontFamily}
          label="Editor font family"
          onChange={(value) => updateDraft({ editorFontFamily: value })}
        />
      </Row>
      <Row label="Font size" description="Editor text size in points.">
        <NumberBox
          value={draft().editorFontSize}
          min={10}
          max={30}
          suffix=" px"
          label="editor font size"
          onChange={(value) => updateDraft({ editorFontSize: value })}
        />
      </Row>
      <Row label="Line height" description="Row height in points.">
        <NumberBox
          value={draft().editorLineHeight}
          min={14}
          max={44}
          suffix=" px"
          label="editor line height"
          onChange={(value) => updateDraft({ editorLineHeight: value })}
        />
      </Row>
      <Row label="Fallback font" description="A family tried when the code font lacks a character; also used by diffs and blame.">
        <FontPicker
          value={draft().editorFontFallback}
          label="Editor fallback font"
          emptyLabel="None"
          onChange={(value) => updateDraft({ editorFontFallback: value })}
        />
      </Row>
      <Row label="Tab size" description="Columns of a tab and of an indentation level.">
        <NumberBox
          value={draft().editorTabSize}
          min={1}
          max={8}
          label="tab size"
          onChange={(value) => updateDraft({ editorTabSize: value })}
        />
      </Row>
      <Row label="Soft wrap" description="Wrap long lines at the editor width.">
        <Toggle
          value={() => draft().editorSoftWrap}
          label="Soft wrap"
          onChange={(value) => updateDraft({ editorSoftWrap: value })}
        />
      </Row>
      <Row label="Show whitespace" description="Show spaces as dots and tabs as arrows.">
        <Toggle
          value={() => draft().editorShowWhitespace}
          label="Show whitespace"
          onChange={(value) => updateDraft({ editorShowWhitespace: value })}
        />
      </Row>
      <Row label="Show line numbers" description="Show the line-number gutter beside the editor.">
        <Toggle
          value={() => draft().editorShowLineNumbers}
          label="Show line numbers"
          onChange={(value) => updateDraft({ editorShowLineNumbers: value })}
        />
      </Row>
      <Row label="Git blame annotations" description="Show the author and date at the end of each line.">
        <Toggle
          value={() => draft().editorShowBlame}
          label="Git blame annotations"
          onChange={(value) => updateDraft({ editorShowBlame: value })}
        />
      </Row>
      <Row label="Use spaces" description="Indent with spaces instead of hard tabs.">
        <Toggle
          value={() => draft().editorInsertSpaces}
          label="Use spaces"
          onChange={(value) => updateDraft({ editorInsertSpaces: value })}
        />
      </Row>
    </View>
  );
}
function AgentsPage() {
  const draft = () => settingsDraft();
  return (
    <View>
      <SectionTitle>Agents</SectionTitle>
      <Row label="Chat follows interface font" description="Draw the conversation in the Appearance interface font.">
        <Toggle
          value={() => draft().chatUseUiFont}
          label="Chat follows interface font"
          onChange={(value) => updateDraft({ chatUseUiFont: value })}
        />
      </Row>
      <If when={!draft().chatUseUiFont}>
        <Row label="Chat font family" description="The conversation's text family.">
          <FontPicker
            value={draft().chatFontFamily}
            label="Chat font family"
            families={UI_FONT_FAMILIES}
            onChange={(value) => updateDraft({ chatFontFamily: value })}
          />
        </Row>
        <Row label="Chat fallback font" description="A family tried when the chat font lacks a character.">
          <FontPicker
            value={draft().chatFontFallback}
            label="Chat fallback font"
            emptyLabel="None"
            families={UI_FONT_FAMILIES}
            onChange={(value) => updateDraft({ chatFontFallback: value })}
          />
        </Row>
        <Row label="Chat font size" description="Conversation text size.">
          <NumberBox
            value={draft().chatFontSize}
            min={9}
            max={24}
            suffix=" px"
            label="chat font size"
            onChange={(value) => updateDraft({ chatFontSize: value })}
          />
        </Row>
      </If>
      <Row label="Chat code follows code font" description="Code in the conversation uses the Editor code font.">
        <Toggle
          value={() => draft().codeUseDefaultFont}
          label="Chat code follows code font"
          onChange={(value) => updateDraft({ codeUseDefaultFont: value })}
        />
      </Row>
      <If when={!draft().codeUseDefaultFont}>
        <Row label="Chat code font family" description="The conversation's code family.">
          <FontPicker
            value={draft().chatCodeFontFamily}
            label="Chat code font family"
            onChange={(value) => updateDraft({ chatCodeFontFamily: value })}
          />
        </Row>
        <Row label="Chat code fallback font" description="A family tried when the code font lacks a character.">
          <FontPicker
            value={draft().chatCodeFontFallback}
            label="Chat code fallback font"
            emptyLabel="None"
            onChange={(value) => updateDraft({ chatCodeFontFallback: value })}
          />
        </Row>
        <Row label="Chat code font size" description="Conversation code text size.">
          <NumberBox
            value={draft().chatCodeFontSize}
            min={9}
            max={24}
            suffix=" px"
            label="chat code font size"
            onChange={(value) => updateDraft({ chatCodeFontSize: value })}
          />
        </Row>
      </If>
    </View>
  );
}
function TerminalPage() {
  const draft = () => settingsDraft();
  return (
    <View>
      <SectionTitle>Terminal</SectionTitle>
      <Row label="Use editor font" description="Use the editor's family for terminal cells.">
        <Toggle
          value={() => draft().terminalUseEditorFont}
          label="Use editor font"
          onChange={(value) => updateDraft({ terminalUseEditorFont: value })}
        />
      </Row>
      <Row label="Font family" description="Used when the editor font is not inherited.">
        <FontPicker
          value={draft().terminalFontFamily}
          label="Terminal font family"
          onChange={(value) => updateDraft({ terminalFontFamily: value })}
        />
      </Row>
      <Row label="Font size" description="Terminal cell text size.">
        <NumberBox
          value={draft().terminalFontSize}
          min={9}
          max={24}
          suffix=" px"
          label="terminal font size"
          onChange={(value) => updateDraft({ terminalFontSize: value })}
        />
      </Row>
      <Row label="Fallback font" description="A family tried when the terminal font lacks a character.">
        <FontPicker
          value={draft().terminalFontFallback}
          label="Terminal fallback font"
          emptyLabel="None"
          onChange={(value) => updateDraft({ terminalFontFallback: value })}
        />
      </Row>
    </View>
  );
}
function KeymapPage() {
  return (
    <View>
      <SectionTitle>Keymap</SectionTitle>
      <Text style={{ color: T.faint, fontSize: M.tiny, lineHeight: fs(17), fontFamily: T.ui, marginBottom: 8 }}>
        IDEA-style shortcuts for the actions in this workbench. Changing the preset updates both the labels shown in the app and the keys that run them.
      </Text>
      <Row label="Keymap preset" description={`${keymapPresetLabel()} · saved per device`}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 2, padding: 2, borderRadius: M.controlRadius, backgroundColor: T.island, borderWidth: 1, borderColor: T.borderStrong }}>
          <Each
            of={[
              { value: "auto" as const, label: "Auto", accessibilityLabel: "Auto keymap" },
              { value: "mac" as const, label: "macOS", accessibilityLabel: "macOS keymap" },
              { value: "windows" as const, label: "Windows / Linux", accessibilityLabel: "Windows or Linux keymap" },
            ]}
            key={(preset) => preset.value}
          >
            {(preset) => (
              <Button
                onPress={() => void setKeymapPreset(preset().value)}
                selected={keymapPreset() === preset().value}
                style={[
                  { height: 22, paddingHorizontal: 8, borderRadius: 3, cursor: "pointer" },
                  keymapPreset() === preset().value && { backgroundColor: T.selected },
                ]}
                hoverStyle={{ backgroundColor: T.hover }}
                focusVisibleStyle={focusRing}
                accessibilityLabel={preset().accessibilityLabel}
              >
                <Text style={{ color: keymapPreset() === preset().value ? T.fgStrong : T.muted, fontSize: M.tiny, fontFamily: T.ui }}>
                  {preset().label}
                </Text>
              </Button>
            )}
          </Each>
        </View>
      </Row>
      <Each of={actionGroups()} key={(group) => group.title}>
        {(group) => (
          <View style={{ marginBottom: 10 }}>
            <Text style={{ height: 22, color: T.subtle, fontSize: M.tiny, fontWeight: "700", fontFamily: T.ui }}>
              {group().title.toUpperCase()}
            </Text>
            <Each of={group().rows} key={(command: ActionDefinition) => command.id}>
              {(command) => (
                <View
                  style={{
                    height: 30,
                    flexDirection: "row",
                    alignItems: "center",
                    borderBottomWidth: 1,
                    borderBottomColor: T.border,
                  }}
                >
                  <Text style={{ flex: 1, color: T.fg, fontSize: M.small, fontFamily: T.ui }}>{command().title}</Text>
                  <If when={command().source === "plugin"}>
                    <Text style={{ marginRight: 8, color: T.faint, fontSize: M.tiny, fontFamily: T.ui }}>
                      {command().pluginId ?? "plugin"}
                    </Text>
                  </If>
                  <Text style={{ color: T.muted, fontSize: M.tiny, fontFamily: T.mono }}>{actionShortcutLabel(command())}</Text>
                </View>
              )}
            </Each>
          </View>
        )}
      </Each>
    </View>
  );
}
function ServerPage() {
  const draft = signal(serverDisplayAddress());
  const busy = () => reconnectPhase() === "connecting" || reconnectPhase() === "reconnecting";
  const save = async () => {
    await saveServerAddress(draft());
    await reconnectNow({ force: true });
  };
  const statusLine = () => {
    const latency = connectionLatencyMs();
    const version = rpc.serverVersion ? ` · v${rpc.serverVersion}` : "";
    const ping = connection() === "ready" && latency !== null ? ` · ${latency} ms` : "";
    return `${connLabel()}${version}${ping}`;
  };
  return (
    <View>
      <SectionTitle>Server</SectionTitle>
      <Row label="Address" description="local uses the bundled or loopback server. Enter host:8090, http://host:8090 or ws://host:8090/api/ws for a remote server.">
        <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
          <Input autoCorrect={false}
            value={draft()}
            onChange={({ value }) => draft.set(value)}
            onSubmit={() => void save()}
            placeholder="local"
            autoComplete="off"
            autoCapitalize="none"
            style={{
              width: 230,
              height: 28,
              paddingHorizontal: 8,
              borderRadius: M.controlRadius,
              borderWidth: 1,
              borderColor: T.borderStrong,
              backgroundColor: T.island,
              color: T.fg,
              fontSize: M.tiny,
              fontFamily: T.mono,
              placeholderColor: T.faint,
            }}
            focusStyle={{ borderColor: T.accent }}
            accessibilityLabel="Server address"
          />
          <Button
            onPress={() => draft.set("local")}
            style={{ height: 28, paddingHorizontal: 9, borderRadius: M.controlRadius, borderWidth: 1, borderColor: T.borderStrong, cursor: "pointer" }}
            hoverStyle={{ backgroundColor: T.hover }}
            focusVisibleStyle={focusRing}
            accessibilityLabel="Use local server"
          >
            <Text style={{ color: T.fg, fontSize: M.tiny, fontFamily: T.ui }}>Local</Text>
          </Button>
        </View>
      </Row>
      <Row label="Connection" description={connectionSummary().detail}>
        <Text style={{ color: connection() === "ready" ? T.success : busy() ? T.warning : T.danger, fontSize: M.tiny, fontFamily: T.ui }}>
          {statusLine()}
        </Text>
      </Row>
      <Row label="Host home" description="The data directory of the connected server.">
        <Text style={{ maxWidth: 360, color: T.muted, fontSize: M.tiny, fontFamily: T.mono, numberOfLines: 1 }}>
          {rpc.serverHome || "local"}
        </Text>
      </Row>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8, paddingTop: 14 }}>
        <Text style={{ flex: 1, color: T.faint, fontSize: M.tiny, fontFamily: T.ui }}>
          Changing the server reconnects this window. Unsaved tabs are lost.
        </Text>
        <Button
          onPress={() => void save()}
          disabled={busy() && draft().trim() === serverDisplayAddress()}
          style={{ height: 28, paddingHorizontal: 12, borderRadius: M.controlRadius, backgroundColor: T.accent, cursor: "pointer" }}
          hoverStyle={{ filter: "brightness(1.08)" }}
          disabledStyle={disabled}
          focusVisibleStyle={focusRing}
          accessibilityLabel="Reconnect to server"
        >
          <Text style={{ color: T.onAccent, fontSize: M.small, fontWeight: "600", fontFamily: T.ui }}>Reconnect</Text>
        </Button>
      </View>
    </View>
  );
}

function AboutPage() {
  return (
    <View>
      <SectionTitle>About</SectionTitle>
      <Row label="Workbench" description="Atoll, built with nsh.">
        <Text style={{ color: T.muted, fontSize: M.small, fontFamily: T.mono }}>
          {workbenchVersion() || rpc.serverVersion || "unknown"}
        </Text>
      </Row>
      <Row label="Updates" description="Check the connected server for a newer version.">
        <Button onPress={() => checkForUpdates()} accessibilityLabel="Check for Updates">
          <Text style={{ color: T.fg, fontSize: M.small, fontFamily: T.ui }}>Check for Updates</Text>
        </Button>
      </Row>
      <Row label="Project" description="The project this window is showing.">
        <Text style={{ color: T.muted, fontSize: M.small, fontFamily: T.ui, numberOfLines: 1 }}>
          {projectLabel()}
        </Text>
      </Row>
      <Row label="Server" description="The ide-host server serving this page.">
        <Text style={{ color: T.muted, fontSize: M.small, fontFamily: T.mono }}>
          {rpc.serverVersion || "unknown"}
        </Text>
      </Row>
    </View>
  );
}
function SettingsBody() {
  const category = () => settingsCategory();
  return (
    <View style={{ flex: 1, minHeight: 0, flexDirection: "row" }}>
      <View
        style={{
          width: NAV_WIDTH,
          flexShrink: 0,
          padding: 8,
          gap: 2,
          borderRightWidth: 1,
          borderRightColor: T.border,
          backgroundColor: T.elev,
        }}
      >
        <Each of={CATEGORIES} key={(item: CategoryDef) => item.id}>
          {(item) => (
            <Button
              onPress={() => settingsCategory.set(item().id)}
              selected={category() === item().id}
              style={[
                {
                  height: 30,
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 8,
                  paddingHorizontal: 9,
                  borderRadius: M.controlRadius,
                  cursor: "pointer",
                },
                category() === item().id && { backgroundColor: T.selected },
              ]}
              hoverStyle={{ backgroundColor: T.hover }}
              focusVisibleStyle={focusRing}
              accessibilityLabel={item().label}
            >
              <Icon name={item().icon} size={15} />
              <Text
                style={{
                  color: category() === item().id ? T.fgStrong : T.muted,
                  fontSize: M.small,
                  fontFamily: T.ui,
                }}
              >
                {item().label}
              </Text>
            </Button>
          )}
        </Each>
      </View>
      <View style={{ flex: 1, minWidth: 0, minHeight: 0 }}>
        <Scroll style={{ flex: 1, minHeight: 0 }} contentStyle={{ padding: 18, paddingBottom: 24 }} scrollbar={true}>
          <If when={settingsLoading()}>
            <Text style={{ color: T.muted, fontSize: M.small, fontFamily: T.ui }}>Loading settings…</Text>
          </If>
          <If when={!settingsLoading()}>
            <If when={category() === "appearance"}>
              <AppearancePage />
            </If>
            <If when={category() === "editor"}>
              <EditorPage />
            </If>
            <If when={category() === "agents"}>
              <AgentsPage />
            </If>
            <If when={category() === "languages"}>
              <LanguageServersSettings />
            </If>
            <If when={category() === "plugins"}>
              <PluginsSettings />
            </If>
            <If when={category() === "terminal"}>
              <TerminalPage />
            </If>
            <If when={category() === "keymap"}>
              <KeymapPage />
            </If>
            <If when={category() === "server"}>
              <ServerPage />
            </If>
            <If when={category() === "about"}>
              <AboutPage />
            </If>
          </If>
        </Scroll>
      </View>
    </View>
  );
}
function discardText(): string {
  const pending = settingsConfirm();
  if (pending?.kind === "scope") {
    return `Switch to ${pending.scope} settings and discard the edits you have not applied?`;
  }
  return "Close Settings and discard the edits you have not applied?";
}
const settingsPosition = signal({ x: 0, y: 0 });
let settingsDrag: { startX: number; startY: number; baseX: number; baseY: number } | null = null;
let settingsWasOpen = false;

function centerSettings(width: number, height: number): void {
  const size = windowSize();
  const x = Math.max(12, Math.round((size.width - width) / 2));
  const y = Math.max(
    M.titlebar + 8,
    Math.round(M.titlebar + (size.height - M.titlebar - M.statusbar - height) / 2),
  );
  settingsPosition.set({ x, y });
}

function beginSettingsDrag(page: { x: number; y: number }): void {
  const base = settingsPosition();
  settingsDrag = { startX: page.x, startY: page.y, baseX: base.x, baseY: base.y };
}

function moveSettingsDrag(page: { x: number; y: number }, width: number, height: number): void {
  if (!settingsDrag) return;
  const size = windowSize();
  const x = Math.max(0, Math.min(size.width - width, settingsDrag.baseX + page.x - settingsDrag.startX));
  const y = Math.max(
    M.titlebar,
    Math.min(size.height - M.statusbar - height, settingsDrag.baseY + page.y - settingsDrag.startY),
  );
  settingsPosition.set({ x, y });
}

function endSettingsDrag(): void {
  settingsDrag = null;
}

export function SettingsSurface() {
  effect(() => {
    if (settingsOpen() && !project() && settingsScope() === "project") void switchScope("global");
  });
  effect(() => {
    const open = settingsOpen();
    if (open && !settingsWasOpen) centerSettings(width(), height());
    settingsWasOpen = open;
    if (!open) settingsDrag = null;
  });
  const runApply = async (closeAfter: boolean) => {
    if (await applySettings()) {
      if (closeAfter) closeSettings();
    }
  };
  const width = () => Math.min(860, Math.max(520, windowSize().width - 120));
  const height = () => Math.min(720, Math.max(420, windowSize().height - M.titlebar - M.statusbar - 24));
  const escape = () => {
    if (settingsConfirm()) cancelSettingsDiscard();
    else requestCloseSettings();
  };
  return (
    <If when={settingsOpen()}>
      <Overlay
        style={{
          left: settingsPosition().x,
          top: settingsPosition().y,
          width: width(),
          height: height(),
          borderRadius: M.islandRadius,
          borderWidth: 1,
          borderColor: T.borderStrong,
          backgroundColor: T.island,
          overflow: "hidden",
          boxShadow: T.shadowDialog,
        }}
        onCancel={escape}
      >
      <View
        testID="settings-surface"
        role="region"
        accessibilityLabel="Settings"
        style={{ flex: 1, minHeight: 0, flexDirection: "column", position: "relative" }}
        onMouseMove={(event) => moveSettingsDrag(event.pagePosition, width(), height())}
        onMouseUp={endSettingsDrag}
        onMouseLeave={endSettingsDrag}
      >
        <View
          style={{
            height: 48,
            flexShrink: 0,
            flexDirection: "row",
            alignItems: "center",
            gap: 10,
            paddingHorizontal: 16,
            borderBottomWidth: 1,
            borderBottomColor: T.border,
          }}
        >
          <View
            onPressDown={(event) => beginSettingsDrag(event.pagePosition)}
            style={{ flex: 1, minWidth: 0, height: "100%", flexDirection: "row", alignItems: "center", cursor: "grab" }}
            accessibilityLabel="Drag Settings"
            accessibilityHint="Drag this header to move the Settings window"
          >
            <Text style={{ color: T.fgStrong, fontSize: fs(16), fontWeight: "600", fontFamily: T.ui }}>
              Settings
            </Text>
          </View>
          <If when={settingsCategory() !== "languages" && settingsCategory() !== "plugins"}>
            <ScopeSwitch />
          </If>
          <Button
            onPress={requestCloseSettings}
            style={{ width: 24, height: 24, borderRadius: 4, alignItems: "center", justifyContent: "center", cursor: "pointer" }}
            hoverStyle={{ backgroundColor: T.hover }}
            focusVisibleStyle={focusRing}
            accessibilityLabel="Close settings"
          >
            <Icon name="close" size={14} />
          </Button>
        </View>
        <SettingsBody />
        <View
          style={{
            height: 52,
            flexShrink: 0,
            flexDirection: "row",
            alignItems: "center",
            gap: 8,
            paddingHorizontal: 16,
            borderTopWidth: 1,
            borderTopColor: T.border,
          }}
        >
          <Button
            onPress={resetDraft}
            disabled={settingsSaving()}
            style={{ height: 26, paddingHorizontal: 8, borderRadius: M.controlRadius, cursor: "pointer" }}
            hoverStyle={{ backgroundColor: T.hover }}
            disabledStyle={disabled}
            focusVisibleStyle={focusRing}
            accessibilityLabel="Restore defaults"
          >
            <Text style={{ color: T.muted, fontSize: M.small, fontFamily: T.ui }}>Restore defaults</Text>
          </Button>
          <Text
            style={{
              flex: 1,
              color: settingsError() ? T.danger : T.faint,
              fontSize: M.tiny,
              fontFamily: T.ui,
              numberOfLines: 1,
            }}
          >
            {settingsError() || settingsStatus()}
          </Text>
          <Button
            onPress={requestCloseSettings}
            disabled={settingsSaving()}
            style={{ height: 28, paddingHorizontal: 12, borderRadius: M.controlRadius, cursor: "pointer" }}
            hoverStyle={{ backgroundColor: T.hover }}
            disabledStyle={disabled}
            focusVisibleStyle={focusRing}
            accessibilityLabel="Cancel settings"
          >
            <Text style={{ color: T.muted, fontSize: M.small, fontFamily: T.ui }}>Cancel</Text>
          </Button>
          <Button
            onPress={() => void runApply(false)}
            disabled={!settingsDirty() || settingsSaving()}
            style={{ height: 28, paddingHorizontal: 12, borderRadius: M.controlRadius, cursor: "pointer" }}
            hoverStyle={{ backgroundColor: T.hover }}
            disabledStyle={disabled}
            focusVisibleStyle={focusRing}
            accessibilityLabel="Apply settings"
          >
            <Text style={{ color: T.fg, fontSize: M.small, fontFamily: T.ui }}>
              {settingsSaving() ? "Applying…" : "Apply"}
            </Text>
          </Button>
          <Button
            onPress={() => void runApply(true)}
            disabled={settingsSaving()}
            style={{
              height: 28,
              paddingHorizontal: 14,
              borderRadius: M.controlRadius,
              backgroundColor: T.accent,
              cursor: "pointer",
            }}
            hoverStyle={{ filter: "brightness(1.08)" }}
            disabledStyle={disabled}
            focusVisibleStyle={focusRing}
            accessibilityLabel="OK settings"
          >
            <Text style={{ color: T.onAccent, fontSize: M.small, fontWeight: "600", fontFamily: T.ui }}>
              OK
            </Text>
          </Button>
        </View>
        <If when={settingsConfirm()}>
          <View
            style={{
              position: "absolute",
              left: 0,
              top: 0,
              width: "100%",
              height: "100%",
              zIndex: 100,
              alignItems: "center",
              justifyContent: "center",
              backgroundColor: T.scrim,
            }}
          >
            <View
              style={{
                width: 420,
                maxWidth: "90%",
                padding: 20,
                gap: 10,
                borderRadius: M.islandRadius,
                borderWidth: 1,
                borderColor: T.borderStrong,
                backgroundColor: T.popup,
                boxShadow: T.shadowDialog,
              }}
            >
              <Text style={{ color: T.fgStrong, fontSize: fs(15), fontWeight: "600", fontFamily: T.ui }}>
                Discard unsaved changes?
              </Text>
              <Text style={{ color: T.muted, fontSize: M.small, lineHeight: fs(18), fontFamily: T.ui }}>
                {discardText()}
              </Text>
              <View style={{ flexDirection: "row", justifyContent: "flex-end", gap: 8, marginTop: 4 }}>
                <Button
                  onPress={cancelSettingsDiscard}
                  style={{ height: 28, paddingHorizontal: 12, borderRadius: M.controlRadius, cursor: "pointer" }}
                  hoverStyle={{ backgroundColor: T.hover }}
                  focusVisibleStyle={focusRing}
                  accessibilityLabel="Keep editing"
                >
                  <Text style={{ color: T.muted, fontSize: M.small, fontFamily: T.ui }}>Keep editing</Text>
                </Button>
                <Button
                  onPress={confirmSettingsDiscard}
                  style={{
                    height: 28,
                    paddingHorizontal: 14,
                    borderRadius: M.controlRadius,
                    backgroundColor: T.danger,
                    cursor: "pointer",
                  }}
                  hoverStyle={{ filter: "brightness(1.08)" }}
                  focusVisibleStyle={focusRing}
                  accessibilityLabel="Discard changes"
                >
                  <Text style={{ color: T.onDanger, fontSize: M.small, fontWeight: "600", fontFamily: T.ui }}>
                    Discard
                  </Text>
                </Button>
              </View>
            </View>
          </View>
        </If>
      </View>
      </Overlay>
    </If>
  );
}
