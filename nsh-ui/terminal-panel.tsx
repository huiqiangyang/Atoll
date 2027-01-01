import { Text, View, effect } from "nsh";
import { Terminal } from "nsh/base";
import { Button } from "./ui-button";
import { M, S, T, focusRing, fs } from "./theme";
import { rpc } from "./rpc";
import { ensureTerminal, project, terminalError, terminalId, terminalRuntime, terminalStarted, terminalTitle } from "./workbench";
import { toolActive } from "./tools";
import { prefs } from "./settings";
import { terminalFontStack } from "./fonts";
import { MOBILE } from "./mobile-ui";

export function TerminalStartPanel(props: { mobile?: boolean } = {}) {
  const pad = props.mobile ? MOBILE.page + 2 : 12;
  return (
    <View style={{ flex: 1, padding: pad, gap: props.mobile ? 10 : 8 }}>
      <If when={!props.mobile}>
        <Text style={{ color: T.fgStrong, fontSize: M.ui, fontWeight: "600", fontFamily: T.ui }}>Terminal</Text>
      </If>
      <Text
        style={{
          color: T.muted,
          fontSize: props.mobile ? MOBILE.body : M.small,
          lineHeight: fs(props.mobile ? 19 : 18),
          fontFamily: T.ui,
        }}
      >
        A shell in the project root on the machine running the ide-host server.
      </Text>
      <Button
        onPress={() => {
          terminalStarted.set(true);
          void ensureTerminal();
        }}
        style={{
          alignSelf: "flex-start",
          height: props.mobile ? MOBILE.tap : 28,
          paddingHorizontal: props.mobile ? 16 : 12,
          borderRadius: M.controlRadius,
          backgroundColor: T.accent,
          cursor: "pointer",
        }}
        hoverStyle={{ filter: "brightness(1.08)" }}
        focusVisibleStyle={focusRing}
        accessibilityLabel="Start Terminal"
      >
        <Text style={{ color: T.onAccent, fontSize: props.mobile ? MOBILE.row : M.small, fontWeight: "600", fontFamily: T.ui }}>
          Start Terminal
        </Text>
      </Button>
    </View>
  );
}

export function TerminalPanel(props: { mobile?: boolean } = {}) {
  const pref = () => prefs();
  const pad = props.mobile ? MOBILE.page + 2 : 12;
  let autoStarted = false;
  effect(() => {
    // Opening the Terminal tool (including restoring a visible bottom dock on
    // reload) starts the shell once; the explicit Start button remains only
    // for a terminal the user stopped.
    if (autoStarted || !project()) return;
    autoStarted = true;
    terminalStarted.set(true);
    void ensureTerminal();
  });
  return (
    <View style={{ flex: 1, minHeight: 0, backgroundColor: T.island }}>
      <If when={terminalError()}>
        <View style={{ padding: pad, gap: 8 }}>
          <Text style={{ color: T.danger, fontSize: props.mobile ? MOBILE.body : M.small, fontWeight: "600", fontFamily: T.ui }}>
            Terminal failed
          </Text>
          <Text style={{ color: T.muted, fontSize: props.mobile ? MOBILE.label : M.tiny, fontFamily: T.ui }}>{terminalError()}</Text>
          <Button
            onPress={() => {
              terminalError.set("");
              void ensureTerminal();
            }}
            style={[S.button, { alignSelf: "flex-start", height: props.mobile ? MOBILE.tap : 24 }]}
            hoverStyle={S.buttonHover}
            focusVisibleStyle={focusRing}
            accessibilityLabel="Retry Terminal"
          >
            <Text style={S.buttonLabel}>Retry</Text>
          </Button>
        </View>
      </If>
      <If when={!terminalError() && !terminalStarted()}>
        <TerminalStartPanel mobile={props.mobile} />
      </If>
      <If when={!terminalError() && terminalStarted() && terminalId() === null}>
        <View style={{ padding: pad }}>
          <Text style={{ color: T.muted, fontSize: props.mobile ? MOBILE.body : M.small, fontFamily: T.ui }}>
            Starting terminal…
          </Text>
        </View>
      </If>
      <If when={!terminalError() && terminalStarted() && terminalId() !== null}>
        <Terminal
          ref={(ref) => {
            terminalRuntime.ref = ref;
            terminalRuntime.ready = true;
            if (terminalRuntime.history) ref.write(terminalRuntime.history);
            if (toolActive("terminal") || props.mobile) ref.focus();
          }}
          scrollback={5000}
          fontFamily={terminalFontStack()}
          fontSize={pref().terminalFontSize}
          lineHeight={pref().terminalLineHeight}
          onData={({ data }) => {
            const id = terminalId();
            if (id !== null) void rpc.invoke("term_write", { id, data }).catch(() => undefined);
          }}
          onResize={({ cols, rows }) => {
            terminalRuntime.cols = cols;
            terminalRuntime.rows = rows;
            const id = terminalId();
            if (id !== null) void rpc.invoke("term_resize", { id, cols, rows }).catch(() => undefined);
          }}
          onTitleChange={({ title }) => terminalTitle.set(title)}
          accessibilityLabel="Terminal"
          style={props.mobile ? { flex: 1, minHeight: 0, paddingHorizontal: 8, paddingTop: 6 } : { flex: 1, minHeight: 0 }}
        />
      </If>
    </View>
  );
}
