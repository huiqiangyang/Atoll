import { Text, View, effect, safeArea, windowSize } from "nsh";
import { Progress } from "nsh/base";
import { Button } from "./ui-button";
import { M, T, focusRing, fs } from "./theme";
import { Icon, IconButton } from "./ui";
import {
  cancelInstall,
  checkMissingServer,
  dismissMissingServer,
  ensureLspToolsLoaded,
  installJobs,
  installTool,
  languagesLoaded,
  missingServerPrompt,
  toolsLoaded,
} from "./lsp-tools";
import { openSettings, settingsOpen } from "./settings";

/** Non-blocking corner card for a missing language server. Opening a file never
 *  freezes the editor behind a modal scrim; users can keep reading or install
 *  in one click. */
export function LanguageServerPrompt() {
  effect(() => {
    if (settingsOpen()) return;
    if (!toolsLoaded() || !languagesLoaded()) {
      void ensureLspToolsLoaded();
      return;
    }
    void checkMissingServer();
  });

  const prompt = () => missingServerPrompt();
  const tool = () => prompt()?.tool;
  const job = () => {
    const name = tool()?.name;
    return name ? installJobs()[name] : undefined;
  };
  const mobile = () => windowSize().width < 760;
  const close = () => dismissMissingServer();
  const openServers = () => {
    void openSettings("languages");
    dismissMissingServer();
  };
  return (
    <If when={!!prompt() && !settingsOpen()}>
      <View
        accessibilityLabel="Language server setup"
        style={
          mobile()
            ? {
                position: "absolute",
                zIndex: 55,
                left: 12,
                right: 12,
                bottom: safeArea().bottom + 64,
                borderRadius: M.islandRadius,
                borderWidth: 1,
                borderColor: T.borderStrong,
                backgroundColor: T.popup,
                boxShadow: T.shadowDialog,
              }
            : {
                position: "absolute",
                zIndex: 55,
                right: 14,
                bottom: M.statusbar + 12,
                width: 390,
                maxWidth: "92%",
                borderRadius: M.islandRadius,
                borderWidth: 1,
                borderColor: T.borderStrong,
                backgroundColor: T.popup,
                boxShadow: T.shadowDialog,
              }
        }
      >
        <View style={{ padding: 14, gap: 10 }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
            <Icon name="intention-bulb" size={16} />
            <Text style={{ flex: 1, minWidth: 0, color: T.fgStrong, fontSize: M.ui, fontWeight: "600", fontFamily: T.ui, numberOfLines: 1 }}>
              Install {prompt()?.language ?? ""} language server
            </Text>
            <IconButton icon="close" label="Dismiss" size={12} style={{ width: 24, height: 24 }} onPress={close} />
          </View>
          <Text style={{ color: T.muted, fontSize: M.small, lineHeight: fs(17), fontFamily: T.ui }}>
            {tool()?.displayName ?? tool()?.name} adds diagnostics, completion, Rename and Find Usages on the server.
          </Text>
          <If when={!tool()?.canInstall}>
            <Text style={{ color: T.warning, fontSize: M.tiny, fontFamily: T.ui }}>
              {tool()?.unavailableReason || "Automatic install is not available for this server."}
            </Text>
            <If when={tool()?.installHint}>
              <Text style={{ color: T.muted, fontSize: M.tiny, fontFamily: T.mono, lineHeight: fs(16) }}>
                {tool()?.installHint}
              </Text>
            </If>
          </If>
          <If when={job()?.busy || job()?.lines.length}>
            <View style={{ gap: 4 }}>
              <Progress
                value={Math.round((job()?.fraction ?? 0) * 100)}
                indeterminate={!!job()?.busy && job()?.fraction == null}
                accessibilityLabel={`Installing ${tool()?.displayName ?? tool()?.name ?? "language server"}`}
                trackStyle={{ height: 3, borderRadius: 2, backgroundColor: T.border, overflow: "hidden" }}
                indicatorStyle={{
                  height: 3,
                  backgroundColor: T.accent,
                  ...(job()?.fraction == null ? { width: "35%" } : {}),
                }}
              />
              <Text style={{ color: T.muted, fontSize: M.tiny, fontFamily: T.mono, numberOfLines: 1 }}>
                {job()?.message || "Installing…"}
              </Text>
              <If when={job()?.lines.length}>
                <Text style={{ color: T.faint, fontSize: M.tiny, fontFamily: T.mono, numberOfLines: 2 }}>
                  {job()?.lines[job()!.lines.length - 1]}
                </Text>
              </If>
            </View>
          </If>
          <If when={job()?.error}>
            <Text style={{ color: T.danger, fontSize: M.small, fontFamily: T.ui }}>{job()?.error}</Text>
          </If>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
            <Text style={{ flex: 1, minWidth: 0, color: T.faint, fontSize: M.tiny, fontFamily: T.mono, numberOfLines: 1 }}>
              {tool()?.command ?? ""}
            </Text>
            <Button
              onPress={close}
              style={{ height: 26, paddingHorizontal: 10, borderRadius: M.controlRadius, cursor: "pointer" }}
              hoverStyle={{ backgroundColor: T.hover }}
              focusVisibleStyle={focusRing}
              accessibilityLabel="Later"
            >
              <Text style={{ color: T.muted, fontSize: M.small, fontFamily: T.ui }}>Later</Text>
            </Button>
            <If when={!tool()?.canInstall}>
              <Button
                onPress={openServers}
                style={{ height: 26, paddingHorizontal: 11, borderRadius: M.controlRadius, backgroundColor: T.accent, cursor: "pointer" }}
                hoverStyle={{ filter: "brightness(1.08)" }}
                focusVisibleStyle={focusRing}
                accessibilityLabel="Open Language Servers settings"
              >
                <Text style={{ color: T.onAccent, fontSize: M.small, fontWeight: "600", fontFamily: T.ui }}>
                  Language Servers
                </Text>
              </Button>
            </If>
            <If when={job()?.busy}>
              <Button
                onPress={() => {
                  const target = tool();
                  if (target) cancelInstall(target.name);
                }}
                style={{ height: 26, paddingHorizontal: 10, borderRadius: M.controlRadius, cursor: "pointer" }}
                hoverStyle={{ backgroundColor: T.hover }}
                focusVisibleStyle={focusRing}
                accessibilityLabel="Cancel install"
              >
                <Text style={{ color: T.muted, fontSize: M.small, fontFamily: T.ui }}>Cancel</Text>
              </Button>
            </If>
            <If when={tool()?.canInstall && !job()?.done}>
              <Button
                onPress={() => {
                  const target = tool();
                  if (target) void installTool(target.name);
                }}
                disabled={job()?.busy}
                style={{
                  height: 26,
                  paddingHorizontal: 12,
                  borderRadius: M.controlRadius,
                  backgroundColor: T.accent,
                  cursor: "pointer",
                }}
                hoverStyle={{ filter: "brightness(1.08)" }}
                focusVisibleStyle={focusRing}
                accessibilityLabel="Install language server"
              >
                <Text style={{ color: T.onAccent, fontSize: M.small, fontWeight: "600", fontFamily: T.ui }}>
                  {job()?.busy ? "Installing…" : "Install"}
                </Text>
              </Button>
            </If>
            <If when={job()?.done}>
              <Button
                onPress={close}
                style={{ height: 26, paddingHorizontal: 12, borderRadius: M.controlRadius, backgroundColor: T.accent, cursor: "pointer" }}
                hoverStyle={{ filter: "brightness(1.08)" }}
                focusVisibleStyle={focusRing}
                accessibilityLabel="Done"
              >
                <Text style={{ color: T.onAccent, fontSize: M.small, fontWeight: "600", fontFamily: T.ui }}>
                  Done
                </Text>
              </Button>
            </If>
          </View>
        </View>
      </View>
    </If>
  );
}
