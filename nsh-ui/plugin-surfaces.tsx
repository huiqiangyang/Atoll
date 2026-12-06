// Plugin overlays and dialogs: web pages floating over the workbench or in a
// modal, resizable frame. Both follow the plugin snapshot, so disabling,
// updating or uninstalling a plugin removes what it contributed.
import { Text, View, effect, signal, windowSize } from "nsh";
import { Dialog } from "nsh/base";
import { Button } from "./ui-button";
import { Icon } from "./ui";
import { M, T, focusRing } from "./theme";
import {
  closePluginDialog,
  openPluginDialogs,
  pluginDialogs,
  pluginOverlays,
  prunePluginDialogs,
  sendPluginViewEvent,
  type PluginDialogDecl,
  type PluginOverlayDecl,
} from "./plugins";
import { PluginWebFrame } from "./plugin-web-frame";

const MIN_OVERLAY = 40;
const MAX_OVERLAY = 800;
const OVERLAY_ANCHORS = [
  "top-left",
  "top-center",
  "top-right",
  "middle-left",
  "center",
  "middle-right",
  "bottom-left",
  "bottom-center",
  "bottom-right",
];

type Placement = { anchor: string; width: number; height: number };

function placementFrom(current: Placement, args: Record<string, unknown>): Placement {
  const next = { ...current };
  if (typeof args.anchor === "string" && OVERLAY_ANCHORS.includes(args.anchor)) next.anchor = args.anchor;
  for (const key of ["width", "height"] as const) {
    const value = args[key];
    if (typeof value === "number" && Number.isFinite(value)) {
      next[key] = Math.round(Math.min(MAX_OVERLAY, Math.max(MIN_OVERLAY, value)));
    }
  }
  return next;
}

function overlayStyle(placement: Placement) {
  const [vertical, horizontal] = placement.anchor === "center" ? ["middle", "center"] : placement.anchor.split("-");
  const style: Record<string, string | number> = {
    position: "absolute",
    width: placement.width,
    height: placement.height,
    zIndex: 45,
  };
  const room = 10;
  if (vertical === "top") style.top = room;
  else if (vertical === "bottom") style.bottom = room;
  else {
    style.top = "50%";
    style.marginTop = -placement.height / 2;
  }
  if (horizontal === "left") style.left = room;
  else if (horizontal === "right") style.right = room;
  else {
    style.left = "50%";
    style.marginLeft = -placement.width / 2;
  }
  return style;
}

function PluginOverlay(props: { decl: PluginOverlayDecl }) {
  const placement = signal<Placement>({
    anchor: props.decl.anchor,
    width: props.decl.width,
    height: props.decl.height,
  });
  effect(() => {
    const current = placement();
    if (
      current.anchor !== props.decl.anchor ||
      current.width !== props.decl.width ||
      current.height !== props.decl.height
    ) {
      placement.set({ anchor: props.decl.anchor, width: props.decl.width, height: props.decl.height });
    }
  });
  return (
    <View
      style={[overlayStyle(placement()), { pointerEvents: "none", borderRadius: 8, overflow: "hidden" }]}
    >
      <View style={{ flex: 1, minWidth: 0, minHeight: 0, pointerEvents: props.decl.interactive ? "auto" : "none" }}>
        <PluginWebFrame
          pluginId={props.decl.pluginId}
          view={props.decl.id}
          label={props.decl.id}
          emptyOnError
          onFrameMessage={(message) => {
            if (typeof message.op !== "string" || !message.op.startsWith("overlay.")) return false;
            if (
              message.op === "overlay.place" &&
              typeof message.args === "object" &&
              message.args !== null
            ) {
              placement.set(placementFrom(placement(), message.args as Record<string, unknown>));
            }
            return true;
          }}
        />
      </View>
    </View>
  );
}

/** Plugin overlays whose `when` holds, over the workbench and under dialogs. */
export function PluginOverlays() {
  return (
    <View style={{ position: "absolute", left: 0, top: 0, width: "100%", height: "100%", zIndex: 45, pointerEvents: "none" }}>
      <Each of={pluginOverlays()} key={(decl) => `${decl.pluginId}:${decl.id}:${decl.width}x${decl.height}:${decl.anchor}`}>
        {(decl) => <PluginOverlay decl={decl()} />}
      </Each>
    </View>
  );
}

function openDialogs(): PluginDialogDecl[] {
  const open = openPluginDialogs();
  return pluginDialogs().filter((decl) => open[`${decl.pluginId}\u0000${decl.id}`]);
}

function PluginDialogSurface(props: { decl: PluginDialogDecl }) {
  const available = windowSize();
  const size = signal({
    width: Math.max(320, Math.min(props.decl.width, available.width - 40)),
    height: Math.max(200, Math.min(props.decl.height, available.height - 80)),
  });
  const resizing = signal(false);
  let drag: { x: number; y: number; width: number; height: number } | null = null;
  let closed = false;

  const close = () => {
    if (closed) return;
    closed = true;
    closePluginDialog(props.decl.pluginId, props.decl.id);
    void sendPluginViewEvent(props.decl.pluginId, props.decl.id, { kind: "closed" }, null);
  };
  const beginResize = (page: { x: number; y: number }) => {
    const current = size();
    drag = { x: page.x, y: page.y, width: current.width, height: current.height };
    resizing.set(true);
  };
  const moveResize = (page: { x: number; y: number }) => {
    if (!drag) return;
    size.set({
      width: Math.max(320, Math.min(1600, drag.width + page.x - drag.x)),
      height: Math.max(200, Math.min(1200, drag.height + page.y - drag.y)),
    });
  };
  const endResize = () => {
    drag = null;
    resizing.set(false);
  };
  return (
    <Dialog
      open
      animation="fade"
      accessibilityLabel={props.decl.title}
      onOpenChange={(event) => {
        if (!event.open) close();
      }}
      backdropStyle={{ backgroundColor: T.scrim }}
      style={{
        width: size().width,
        height: size().height,
        maxWidth: "94%",
        maxHeight: "90%",
        margin: "auto",
        borderRadius: M.islandRadius,
        borderWidth: 1,
        borderColor: T.borderStrong,
        backgroundColor: T.popup,
        overflow: "hidden",
        boxShadow: T.shadowDialog,
      }}
    >
      <View
        style={{ flex: 1, minHeight: 0, flexDirection: "column" }}
        onMouseMove={(event) => moveResize(event.pagePosition)}
        onMouseUp={endResize}
        onMouseLeave={endResize}
      >
        <View style={{ height: 32, flexShrink: 0, flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 10, borderBottomWidth: 1, borderBottomColor: T.border, backgroundColor: T.elev }}>
          <Icon name="tw-structure" size={13} />
          <Text style={{ flex: 1, minWidth: 0, color: T.fgStrong, fontSize: M.small, fontWeight: "600", fontFamily: T.ui, numberOfLines: 1 }}>
            {props.decl.title}
          </Text>
          <Button
            onPress={close}
            style={{ height: 22, paddingHorizontal: 8, borderRadius: M.controlRadius, cursor: "pointer" }}
            hoverStyle={{ backgroundColor: T.hover }}
            focusVisibleStyle={focusRing}
            accessibilityLabel={`Close ${props.decl.title}`}
          >
            <Text style={{ color: T.muted, fontSize: M.tiny, fontFamily: T.ui }}>Close</Text>
          </Button>
        </View>
        <View style={{ flex: 1, minHeight: 0 }}>
          <PluginWebFrame
            pluginId={props.decl.pluginId}
            view={props.decl.id}
            label={props.decl.title}
            onFrameMessage={(message) => {
              if (message.op !== "dialog.close") return false;
              close();
              return true;
            }}
          />
        </View>
        <View
          onPressDown={(event) => beginResize(event.pagePosition)}
          style={{ position: "absolute", right: 0, bottom: 0, width: 16, height: 16, cursor: "nwse-resize", alignItems: "center", justifyContent: "center" }}
          hoverStyle={{ backgroundColor: T.hover }}
          accessibilityLabel={`Resize ${props.decl.title}`}
        >
          <Icon name="chevron-down" size={10} opacity={resizing() ? 1 : 0.5} />
        </View>
      </View>
    </Dialog>
  );
}

/** The plugin dialogs opened by `views.reveal(id)`. */
export function PluginDialogs() {
  effect(() => {
    pluginDialogs();
    openPluginDialogs();
    prunePluginDialogs();
  });
  return (
    <View>
      <Each of={openDialogs()} key={(decl) => `${decl.pluginId}:${decl.id}`}>
        {(decl) => <PluginDialogSurface decl={decl()} />}
      </Each>
    </View>
  );
}
