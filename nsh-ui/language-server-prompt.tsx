import { Text, View, effect } from "nsh";
import { Dialog, Progress } from "nsh/base";
import { Button } from "./ui-button";
import { M, T, focusRing, fs } from "./theme";
import { Icon, IconButton } from "./ui";
import { cancelInstall, installTool, installJobs, missingServerPrompt, dismissMissingServer, checkMissingServer, ensureLspToolsLoaded, toolsLoaded, languagesLoaded } from "./lsp-tools";
import { openSettings, settingsOpen } from "./settings";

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
  const close = () => dismissMissingServer();
  const openServers = () => {
    void openSettings("languages");
    dismissMissingServer();
  };
  return (
    <Dialog
      open={!!prompt()}
      animation="fade"
      accessibilityLabel="Language server setup"
      onOpenChange={(event) => {
        if (!event.open) close();
      }}
      backdropStyle={{ backgroundColor: T.scrim }}
      style={{
        width: 500,
        maxWidth: "92%",
        margin: "auto",
        borderRadius: M.islandRadius,
        borderWidth: 1,
        borderColor: T.borderStrong,
        backgroundColor: T.popup,
        overflow: "hidden",
        boxShadow: T.shadowDialog,
      }}
    >
      <View style={{ padding: 20, gap: 12 }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
          <Icon name="intention-bulb" size={17} />
          <Text style={{ flex: 1, color: T.fgStrong, fontSize: fs(15), fontWeight: "600", fontFamily: T.ui }}>
            Language support for {prompt()?.language ?? ""}
          </Text>
          <IconButton icon="close" label="Close" size={13} onPress={close} />
        </View>
        <Text style={{ color: T.muted, fontSize: M.small, lineHeight: fs(18), fontFamily: T.ui }}>
          {tool()?.displayName ?? tool()?.name} is not installed on the server. Install it to get
          diagnostics, completion, code actions, Rename and Find Usages for this language.
        </Text>
        <View
          style={{
            padding: 10,
            gap: 4,
            borderRadius: M.controlRadius,
            borderWidth: 1,
            borderColor: T.border,
            backgroundColor: T.island,
          }}
        >
          <View style={{ flexDirection: "row", alignItems: "center", gap: 7 }}>
            <Text style={{ flex: 1, color: T.fg, fontSize: M.small, fontFamily: T.ui }}>
              {tool()?.displayName ?? tool()?.name}
            </Text>
            <Text style={{ color: T.warning, fontSize: M.tiny, fontFamily: T.ui }}>Missing</Text>
          </View>
          <Text style={{ color: T.faint, fontSize: M.tiny, fontFamily: T.mono, numberOfLines: 2 }}>
            {tool()?.command}
          </Text>
          <If when={tool()?.installMethod}>
            <Text style={{ color: T.faint, fontSize: M.tiny, fontFamily: T.ui }}>
              Install method: {tool()?.installMethod}
            </Text>
          </If>
        </View>
        <If when={!tool()?.canInstall}>
          <Text style={{ color: T.warning, fontSize: M.small, fontFamily: T.ui }}>
            This server cannot be installed automatically here.
          </Text>
          <If when={tool()?.unavailableReason}>
            <Text style={{ color: T.faint, fontSize: M.tiny, fontFamily: T.ui }}>
              {tool()?.unavailableReason}
            </Text>
          </If>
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
              <Text style={{ color: T.faint, fontSize: M.tiny, fontFamily: T.mono, numberOfLines: 3 }}>
                {job()?.lines[job()!.lines.length - 1]}
              </Text>
            </If>
          </View>
        </If>
        <If when={job()?.error}>
          <Text style={{ color: T.danger, fontSize: M.small, fontFamily: T.ui }}>{job()?.error}</Text>
        </If>
        <View style={{ flexDirection: "row", justifyContent: "flex-end", gap: 8, marginTop: 2 }}>
          <Button
            onPress={close}
            style={{ height: 28, paddingHorizontal: 12, borderRadius: M.controlRadius, cursor: "pointer" }}
            hoverStyle={{ backgroundColor: T.hover }}
            focusVisibleStyle={focusRing}
            accessibilityLabel="Later"
          >
            <Text style={{ color: T.muted, fontSize: M.small, fontFamily: T.ui }}>Later</Text>
          </Button>
          <If when={!tool()?.canInstall}>
            <Button
              onPress={openServers}
              style={{ height: 28, paddingHorizontal: 12, borderRadius: M.controlRadius, backgroundColor: T.accent, cursor: "pointer" }}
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
              style={{ height: 28, paddingHorizontal: 12, borderRadius: M.controlRadius, cursor: "pointer" }}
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
                height: 28,
                paddingHorizontal: 14,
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
              style={{ height: 28, paddingHorizontal: 14, borderRadius: M.controlRadius, backgroundColor: T.accent, cursor: "pointer" }}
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
    </Dialog>
  );
}
