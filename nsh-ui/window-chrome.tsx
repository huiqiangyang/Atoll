import { View, platform } from "nsh";
import { windowState } from "nsh/desktop";
import { M, T, focusRing } from "./theme";
import { Icon } from "./ui";

const isNative = () => platform.os !== "web" && platform.desktop && platform.idiom !== "terminal";
const hasControls = () => isNative() && (platform.os === "windows" || platform.os === "linux");

function WindowButton(props: { control: "minimize" | "maximize" | "close"; icon: string; label: string }) {
  const close = props.control === "close";
  return (
    <View
      desktop={{ windowDrag: false, windowControl: props.control }}
      style={{
        width: 30,
        height: M.titlebar,
        borderRadius: 0,
        alignItems: "center",
        justifyContent: "center",
        cursor: "pointer",
      }}
      hoverStyle={{ backgroundColor: close ? T.trafficClose : T.stripeHover }}
      focusVisibleStyle={focusRing}
      accessibilityLabel={props.label}
      role="button"
    >
      <Icon name={props.icon} size={10} />
    </View>
  );
}

/** Native Windows/Linux title-bar controls. macOS keeps its traffic lights and
 *  the web lets the browser draw its own chrome. */
export function WindowControls() {
  const maximized = () => windowState()?.mode === "maximized";
  return (
    <If when={hasControls()}>
      <View style={{ flexDirection: "row", alignItems: "stretch", marginLeft: 8 }}>
        <WindowButton control="minimize" icon="window-minimize" label="Minimize" />
        <WindowButton
          control="maximize"
          icon={maximized() ? "window-restore" : "window-maximize"}
          label={maximized() ? "Restore" : "Maximize"}
        />
        <WindowButton control="close" icon="close" label="Close" />
      </View>
    </If>
  );
}

/** Frameless-window resize edges. They only exist on the native desktops; the
 *  web keeps the browser's own window resizing. */
export function WindowResizeEdges() {
  return (
    <If when={isNative()}>
      <View
        style={{
          position: "absolute",
          left: 0,
          top: 0,
          width: "100%",
          height: "100%",
          zIndex: 90,
          pointerEvents: "box-none",
        }}
      >
        <View
          desktop={{ windowResize: "top" }}
          style={{ position: "absolute", left: 8, right: 8, top: 0, height: 4, cursor: "ns-resize" }}
        />
        <View
          desktop={{ windowResize: "bottom" }}
          style={{ position: "absolute", left: 8, right: 8, bottom: 0, height: 4, cursor: "ns-resize" }}
        />
        <View
          desktop={{ windowResize: "left" }}
          style={{ position: "absolute", left: 0, top: 8, bottom: 8, width: 4, cursor: "ew-resize" }}
        />
        <View
          desktop={{ windowResize: "right" }}
          style={{ position: "absolute", right: 0, top: 8, bottom: 8, width: 4, cursor: "ew-resize" }}
        />
        <View
          desktop={{ windowResize: "topLeft" }}
          style={{ position: "absolute", left: 0, top: 0, width: 8, height: 8, cursor: "nwse-resize" }}
        />
        <View
          desktop={{ windowResize: "topRight" }}
          style={{ position: "absolute", right: 0, top: 0, width: 8, height: 8, cursor: "nesw-resize" }}
        />
        <View
          desktop={{ windowResize: "bottomLeft" }}
          style={{ position: "absolute", left: 0, bottom: 0, width: 8, height: 8, cursor: "nesw-resize" }}
        />
        <View
          desktop={{ windowResize: "bottomRight" }}
          style={{ position: "absolute", right: 0, bottom: 0, width: 8, height: 8, cursor: "nwse-resize" }}
        />
      </View>
    </If>
  );
}
