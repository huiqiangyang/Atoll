// Settings and secrets declared by a plugin (`[contributes.settings]`,
// `[[contributes.secrets]]`). Values live in the host's normal settings store
// under `plugins.<id>.<key>`; secrets never leave the host.
import { effect, signal } from "nsh";
import { Input, Menu } from "nsh/base";
import { Text, View } from "nsh";
import { Button } from "./ui-button";
import { IconButton } from "./ui";
import { MenuItem } from "./ui-menu-item";
import { M, T, focusRing } from "./theme";
import { CheckBoxMark, ToggleSwitch as Toggle } from "./ui-toggle";
import { errorText, rpc } from "./rpc";
import { pluginSnapshot } from "./plugins";
import { showNotice } from "./workbench";
import { refreshPluginIcons } from "./plugin-icons";

export type PluginSetting = {
  key: string;
  type: string;
  title: string;
  description?: string | null;
  default?: unknown;
  options?: string[] | null;
  multiline?: boolean;
  group?: string | null;
  items?: PluginSetting | null;
  properties?: PluginSetting[] | null;
};

export type PluginSettingsDecl = {
  title: string;
  properties: PluginSetting[];
  pages: Array<{ id: string; title: string; properties: PluginSetting[]; actions: Array<{ title: string; command: string }> }>;
};

export type PluginSecretDecl = { name: string; label: string; description?: string | null };

type SecretStatus = { name: string; set: boolean };

const values = signal<Record<string, Record<string, unknown>>>({});
const secrets = signal<Record<string, SecretStatus[]>>({});
const loading = signal(false);
export const activeIconTheme = signal("");

export function pluginSettingsDecl(pluginId: string): PluginSettingsDecl | null {
  const item = pluginSnapshot()?.ui.find((entry) => entry.point === "settings" && (entry.pluginId ?? entry.plugin_id) === pluginId);
  return item ? (item.decl as PluginSettingsDecl) : null;
}

export function pluginIconThemes(pluginId: string): Array<{ id: string; label: string }> {
  return (pluginSnapshot()?.ui ?? [])
    .filter((entry) => entry.point === "iconThemes" && (entry.pluginId ?? entry.plugin_id) === pluginId)
    .map((entry) => entry.decl as { id: string; label: string });
}

export async function applyPluginIconTheme(pluginId: string, themeId: string | null): Promise<void> {
  const value = themeId ? `${pluginId}/${themeId}` : "";
  try {
    await rpc.invoke("settings_set", { scope: "global", key: "appearance.fileIconTheme", value: JSON.stringify(value) });
    activeIconTheme.set(value);
    await refreshPluginIcons();
  } catch (error) {
    showNotice(`Cannot apply icon theme: ${errorText(error)}`);
  }
}

export function pluginSecretDecls(pluginId: string): PluginSecretDecl[] {
  return (pluginSnapshot()?.ui ?? [])
    .filter((entry) => entry.point === "secrets" && (entry.pluginId ?? entry.plugin_id) === pluginId)
    .map((entry) => entry.decl as PluginSecretDecl);
}

async function loadConfig(pluginId: string): Promise<void> {
  loading.set(true);
  try {
    const settings = await rpc.invoke<{ plugins?: Record<string, Record<string, unknown>> }>("settings_get");
    const statuses = await rpc.invoke<SecretStatus[]>("plugin_secrets", { id: pluginId }).catch(() => []);
    values.set({ ...values(), [pluginId]: settings.plugins?.[pluginId] ?? {} });
    secrets.set({ ...secrets(), [pluginId]: Array.isArray(statuses) ? statuses : [] });
    activeIconTheme.set((settings as { appearance?: { fileIconTheme?: string } }).appearance?.fileIconTheme ?? "");
  } catch (error) {
    showNotice(`Cannot read plugin settings: ${errorText(error)}`);
  } finally {
    loading.set(false);
  }
}

function valueOf(pluginId: string, field: PluginSetting): unknown {
  const configured = values()[pluginId]?.[field.key];
  return configured === undefined ? field.default : configured;
}

async function saveValue(pluginId: string, key: string, value: unknown): Promise<void> {
  try {
    await rpc.invoke("settings_set", {
      scope: "global",
      key: `plugins.${pluginId}.${key}`,
      value: JSON.stringify(value),
    });
    const current = values()[pluginId] ?? {};
    values.set({ ...values(), [pluginId]: { ...current, [key]: value } });
  } catch (error) {
    showNotice(`Cannot save ${key}: ${errorText(error)}`);
  }
}

async function saveSecret(pluginId: string, name: string, value: string | null): Promise<void> {
  try {
    await rpc.invoke("plugin_secret_set", { id: pluginId, name, value });
  } catch (error) {
    showNotice(`Cannot save secret ${name}: ${errorText(error)}`);
  }
  await loadConfig(pluginId);
}

function textOf(value: unknown): string {
  return typeof value === "string" ? value : value === undefined || value === null ? "" : JSON.stringify(value);
}

function PluginSettingField(props: { pluginId: string; field: PluginSetting }) {
  const field = () => props.field;
  const pluginId = () => props.pluginId;
  const value = () => valueOf(pluginId(), field());
  const draft = signal(textOf(value()));
  let last = textOf(value());
  effect(() => {
    const next = textOf(valueOf(pluginId(), field()));
    if (next !== last) {
      last = next;
      draft.set(next);
    }
  });
  const save = (next: unknown) => void saveValue(pluginId(), field().key, next);
  return (
    <View style={{ gap: 3, paddingVertical: 3 }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
        <Text style={{ flex: 1, minWidth: 0, color: T.fg, fontSize: M.small, fontFamily: T.ui }}>
          {field().title}
        </Text>
        <If when={field().type === "boolean"} else={
          <If when={field().type === "string" && !!field().options?.length} else={
            <Input autoCorrect={false}
              value={draft()}
              onChange={({ value: next }) => draft.set(next)}
              onSubmit={() => {
                const raw = draft().trim();
                if (field().type === "integer") save(Number.parseInt(raw, 10) || 0);
                else if (field().type === "number") save(Number(raw) || 0);
                else if (field().type === "string") save(raw);
                else {
                  try {
                    save(JSON.parse(raw));
                  } catch (error) {
                    showNotice(`Invalid JSON: ${errorText(error)}`);
                  }
                }
              }}
              multiline={field().multiline || field().type === "array" || field().type === "object"}
              style={{
                width: 230,
                minHeight: field().multiline || field().type === "array" || field().type === "object" ? 58 : 26,
                paddingHorizontal: 6,
                borderRadius: 3,
                borderWidth: 1,
                borderColor: T.borderStrong,
                backgroundColor: T.island,
                color: T.fg,
                fontSize: M.tiny,
                fontFamily: field().type === "string" ? T.ui : T.mono,
              }}
              focusStyle={{ borderColor: T.accent }}
              accessibilityLabel={field().title}
            />
          }>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
              <Each of={field().options ?? []} key={(option) => option}>
                {(option) => (
                  <Button
                    onPress={() => save(option())}
                    style={{
                      height: 24,
                      paddingHorizontal: 7,
                      borderRadius: M.controlRadius,
                      borderWidth: 1,
                      borderColor: value() === option() ? T.accent : T.borderStrong,
                      backgroundColor: value() === option() ? T.selected : "transparent",
                      cursor: "pointer",
                    }}
                    hoverStyle={{ backgroundColor: T.hover }}
                    focusVisibleStyle={focusRing}
                    accessibilityLabel={option()}
                  >
                    <Text style={{ color: value() === option() ? T.fgStrong : T.muted, fontSize: M.tiny, fontFamily: T.ui }}>
                      {option()}
                    </Text>
                  </Button>
                )}
              </Each>
            </View>
          </If>
        }>
          <Toggle value={() => value() === true} small label={field().title} onChange={(on) => save(on)} />
        </If>
      </View>
      <If when={field().description}>
        <Text style={{ color: T.faint, fontSize: M.tiny, fontFamily: T.ui }}>{field().description}</Text>
      </If>
    </View>
  );
}

function PluginSecretField(props: { pluginId: string; secret: PluginSecretDecl; status?: SecretStatus }) {
  const draft = signal("");
  const secret = () => props.secret;
  const isSet = () => props.status?.set === true;
  return (
    <View style={{ gap: 3, paddingVertical: 3 }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 7 }}>
        <Text style={{ flex: 1, minWidth: 0, color: T.fg, fontSize: M.small, fontFamily: T.ui }}>
          {secret().label}
          <Text style={{ color: isSet() ? T.success : T.warning, fontSize: M.tiny, fontFamily: T.ui }}>
            {isSet() ? " · set" : " · not set"}
          </Text>
        </Text>
        <Input autoCorrect={false}
          value={draft()}
          onChange={({ value }) => draft.set(value)}
          onSubmit={() => {
            if (!draft().trim()) return;
            void saveSecret(props.pluginId, secret().name, draft().trim());
            draft.set("");
          }}
          placeholder="Value"
          autoComplete="off"
          style={{
            width: 210,
            height: 26,
            paddingHorizontal: 6,
            borderRadius: 3,
            borderWidth: 1,
            borderColor: T.borderStrong,
            backgroundColor: T.island,
            color: T.fg,
            fontSize: M.tiny,
            fontFamily: T.mono,
          }}
          focusStyle={{ borderColor: T.accent }}
          accessibilityLabel={`${secret().label} secret`}
        />
        <Button
          onPress={() => {
            if (!draft().trim()) return;
            void saveSecret(props.pluginId, secret().name, draft().trim());
            draft.set("");
          }}
          style={{ height: 24, paddingHorizontal: 7, borderRadius: M.controlRadius, backgroundColor: T.accent, cursor: "pointer" }}
          hoverStyle={{ filter: "brightness(1.08)" }}
          focusVisibleStyle={focusRing}
          accessibilityLabel={`Save ${secret().label}`}
        >
          <Text style={{ color: T.onAccent, fontSize: M.tiny, fontWeight: "600", fontFamily: T.ui }}>Save</Text>
        </Button>
        <IconButton
          icon="remove"
          label={`Clear ${secret().label}`}
          size={12}
          disabled={!isSet()}
          style={{ width: 22, height: 22 }}
          onPress={() => void saveSecret(props.pluginId, secret().name, null)}
        />
      </View>
      <If when={secret().description}>
        <Text style={{ color: T.faint, fontSize: M.tiny, fontFamily: T.ui }}>{secret().description}</Text>
      </If>
    </View>
  );
}

export function PluginConfiguration(props: { pluginId: string }) {
  const pluginId = () => props.pluginId;
  const settings = () => pluginSettingsDecl(pluginId());
  const secretDecls = () => pluginSecretDecls(pluginId());
  const statuses = () => secrets()[pluginId()] ?? [];
  effect(() => {
    // Reload when the selected plugin changes.
    pluginId();
    void loadConfig(pluginId());
  });
  return (
    <If when={!!settings() || secretDecls().length > 0}>
      <View style={{ gap: 6 }}>
        <If when={!!settings()}>
          <View style={{ gap: 3 }}>
            <Text style={{ color: T.subtle, fontSize: M.tiny, fontWeight: "700", fontFamily: T.ui }}>
              SETTINGS
            </Text>
            <View style={{ borderWidth: 1, borderColor: T.border, borderRadius: M.controlRadius, paddingHorizontal: 9, paddingVertical: 4 }}>
              <Each of={settings()?.properties ?? []} key={(field: PluginSetting) => field.key}>
                {(field) => <PluginSettingField pluginId={pluginId()} field={field()} />}
              </Each>
            </View>
          </View>
        </If>
        <If when={secretDecls().length > 0}>
          <View style={{ gap: 3 }}>
            <Text style={{ color: T.subtle, fontSize: M.tiny, fontWeight: "700", fontFamily: T.ui }}>
              SECRETS
            </Text>
            <View style={{ borderWidth: 1, borderColor: T.border, borderRadius: M.controlRadius, paddingHorizontal: 9, paddingVertical: 4 }}>
              <Each of={secretDecls()} key={(secret: PluginSecretDecl) => secret.name}>
                {(secret) => (
                  <PluginSecretField
                    pluginId={pluginId()}
                    secret={secret()}
                    status={statuses().find((status) => status.name === secret().name)}
                  />
                )}
              </Each>
            </View>
          </View>
        </If>
        <If when={loading()}>
          <Text style={{ color: T.faint, fontSize: M.tiny, fontFamily: T.ui }}>Reading plugin settings…</Text>
        </If>
      </View>
    </If>
  );
}
