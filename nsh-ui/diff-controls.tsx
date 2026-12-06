// Shared diff controls, so the working-tree diff and the commit diff use the
// same segmented buttons instead of each keeping its own copy.
import { Text, View } from "nsh";
import { Button } from "./ui-button";
import { M, T, focusRing } from "./theme";
import { diffMode, type DiffMode } from "./diff";

export type SegmentOption<T extends string> = {
  label: string;
  value: T;
  accessibilityLabel: string;
};

export function Segmented<T extends string>(props: {
  options: SegmentOption<T>[];
  value: () => T;
  onChange: (value: T) => void;
  testID?: string;
}) {
  return (
    <View
      testID={props.testID}
      style={{ flexDirection: "row", alignItems: "center", gap: 2, padding: 2, borderRadius: M.controlRadius, backgroundColor: T.elev, flexShrink: 0 }}
    >
      <Each of={props.options} key={(option: SegmentOption<T>) => option.value}>
        {(option) => {
          const active = () => props.value() === option().value;
          return (
            <Each of={[active()]} key={(on) => (on ? "on" : "off")}>
              {(on) => (
                <Button
                  onPress={() => props.onChange(option().value)}
                  accessibilityLabel={option().accessibilityLabel}
                  style={{
                    height: 22,
                    paddingHorizontal: 8,
                    borderRadius: M.controlRadius,
                    borderWidth: 1,
                    borderColor: on() ? T.selectedStrong : "transparent",
                    backgroundColor: on() ? T.selected : "transparent",
                    flexDirection: "row",
                    alignItems: "center",
                    justifyContent: "center",
                    cursor: "pointer",
                  }}
                  hoverStyle={{ backgroundColor: on() ? T.selected : T.hover }}
                  focusVisibleStyle={focusRing}
                >
                  <Text style={{ color: on() ? T.fgStrong : T.muted, fontSize: M.tiny, fontWeight: on() ? "600" : "400", fontFamily: T.ui, numberOfLines: 1 }}>
                    {option().label}
                  </Text>
                </Button>
              )}
            </Each>
          );
        }}
      </Each>
    </View>
  );
}

export function DiffModeToggle() {
  return (
    <Segmented
      testID="diff-mode-toggle"
      value={() => diffMode()}
      onChange={(value: DiffMode) => diffMode.set(value)}
      options={[
        { label: "Inline", value: "inline", accessibilityLabel: "Show inline diff" },
        { label: "Side by side", value: "side", accessibilityLabel: "Show side-by-side diff" },
      ]}
    />
  );
}
