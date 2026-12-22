// One fallback for a failed view: an nsh ErrorBoundary around a part of the
// workbench, so a plugin or editor fault stays inside its panel instead of
// taking down the whole window.
import { ErrorBoundary, Text, View } from "nsh";
import { Button } from "./ui-button";
import { M, T, focusRing, fs } from "./theme";

export function CrashBoundary(props: { label: string; compact?: boolean; children: any }) {
  return (
    <ErrorBoundary
      fallback={(error, reset) => (
        <View
          style={{
            flex: 1,
            minWidth: 0,
            minHeight: 0,
            alignItems: "center",
            justifyContent: "center",
            padding: props.compact ? 10 : 20,
            gap: 7,
            backgroundColor: T.island,
          }}
        >
          <Text
            style={{
              color: T.fgStrong,
              fontSize: M.small,
              fontWeight: "600",
              fontFamily: T.ui,
              textAlign: "center",
            }}
          >
            {`${props.label} could not be shown`}
          </Text>
          <Text
            style={{
              maxWidth: 420,
              color: T.muted,
              fontSize: M.tiny,
              lineHeight: fs(16),
              fontFamily: T.mono,
              textAlign: "center",
              numberOfLines: 4,
            }}
          >
            {error instanceof Error ? error.message : String(error)}
          </Text>
          <Button
            onPress={reset}
            style={{
              height: 26,
              paddingHorizontal: 10,
              borderRadius: M.controlRadius,
              borderWidth: 1,
              borderColor: T.borderStrong,
              backgroundColor: T.elev,
              cursor: "pointer",
            }}
            hoverStyle={{ backgroundColor: T.hover }}
            focusVisibleStyle={focusRing}
            accessibilityLabel={`Reload ${props.label}`}
          >
            <Text style={{ color: T.fg, fontSize: M.small, fontWeight: "500", fontFamily: T.ui }}>
              Reload
            </Text>
          </Button>
        </View>
      )}
    >
      {props.children}
    </ErrorBoundary>
  );
}
