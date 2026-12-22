// A plugin's web page (`web = "web/index.html"`), in an nsh WebView.
//
// The host serves the page and its files under the `atoll-plugin` scheme;
// the frame talks to the plugin's code only through view messages. Overlays,
// dialogs, editor panels and web custom editors share this component so page
// loading, theme changes and reloads on plugin updates happen once.
import { Text, View, WebView, effect, signal } from "nsh";
import type { WebViewRef } from "nsh";
import { errorText } from "./rpc";
import { fontSettings } from "./fonts";
import { frameThemeScript } from "./plugin-frame-style";
import { M, T, pluginThemeTokens, themeMode } from "./theme";
import {
  onPluginViewMessage,
  pluginSnapshot,
  pluginWebPageUrl,
  sendPluginViewEvent,
} from "./plugins";

type PageState =
  | { status: "loading" }
  | { status: "ready"; url: string }
  | { status: "error"; message: string };

export function PluginWebFrame(props: {
  pluginId: string;
  view: string;
  label: string;
  doc?: number | null;
  /** Empty when the page can't load (an overlay leaves no hole). */
  emptyOnError?: boolean;
  /** Return true when the page's message was handled here (a dialog close). */
  onMessage?: (text: string) => boolean;
  /** The bridge's JSON envelope (`{ tag, call, op, args }`), before text handling. */
  onFrameMessage?: (message: Record<string, unknown>) => boolean;
}) {
  const page = signal<PageState>({ status: "loading" });
  let web: WebViewRef | null = null;

  effect(() => {
    pluginSnapshot();
    let live = true;
    page.set({ status: "loading" });
    pluginWebPageUrl(props.pluginId, props.view).then(
      (url) => {
        if (live) page.set({ status: "ready", url });
      },
      (error: unknown) => {
        if (live) page.set({ status: "error", message: errorText(error) });
      },
    );
    return () => {
      live = false;
    };
  });

  effect(() =>
    onPluginViewMessage(props.pluginId, props.view, (text) => {
      web?.postMessage(JSON.stringify({ text }));
    }),
  );

  // A page we do not build still has to follow the theme and the fonts. Reading
  // the tokens and the font settings here subscribes this effect, so pushing the
  // variables again is what stops a frame from keeping the last theme.
  effect(() => {
    pluginThemeTokens();
    themeMode();
    fontSettings();
    web?.injectJavaScript(frameThemeScript());
  });

  const receive = (data: string): void => {
    let text = data;
    try {
      const parsed = JSON.parse(data) as { atoll?: unknown; text?: unknown };
      if (parsed && typeof parsed === "object" && props.onFrameMessage?.(parsed)) return;
      if (typeof parsed?.atoll === "string") text = parsed.atoll;
      else if (typeof parsed?.text === "string") text = parsed.text;
    } catch {
      // A page may post plain text.
    }
    if (props.onMessage?.(text)) return;
    void sendPluginViewEvent(props.pluginId, props.view, { kind: "message", text }, props.doc ?? null);
  };

  const state = () => page();
  const errorMessage = () => {
    const current = state();
    return current.status === "error" ? current.message : "";
  };
  const readyUrl = () => {
    const current = state();
    return current.status === "ready" ? current.url : undefined;
  };
  return (
    <View style={{ flex: 1, minWidth: 0, minHeight: 0 }}>
      <If when={state().status === "loading"}>
        <View style={{ flex: 1, minHeight: 0, alignItems: "center", justifyContent: "center" }}>
          <Text style={{ color: T.faint, fontSize: M.tiny, fontFamily: T.ui }}>Loading {props.label}…</Text>
        </View>
      </If>
      <If when={state().status === "error" && !props.emptyOnError}>
        <View style={{ flex: 1, minHeight: 0, alignItems: "center", justifyContent: "center", padding: 12 }}>
          <Text style={{ color: T.warning, fontSize: M.small, fontFamily: T.ui, textAlign: "center" }}>
            {props.label} cannot load: {errorMessage()}
          </Text>
        </View>
      </If>
      <If when={state().status === "ready"}>
        <WebView
          ref={(ref) => {
            web = ref;
          }}
          src={readyUrl()}
          injectedJavaScriptBeforeContentLoaded={frameThemeScript()}
          style={{ flex: 1, minWidth: 0, minHeight: 0, backgroundColor: T.island }}
          onMessage={({ data }) => receive(data)}
          onError={({ message }) => page.set({ status: "error", message })}
        />
      </If>
    </View>
  );
}
