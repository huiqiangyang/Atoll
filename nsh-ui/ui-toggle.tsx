// Shared on/off switch. `value` is an accessor: the track and knob must follow
// the signal after the press, not the boolean captured when the row mounted.
import { View } from "nsh";
import { Button } from "./ui-button";
import { Icon } from "./ui";
import { T, disabled, focusRing } from "./theme";

export function ToggleSwitch(props: {
  value: () => boolean;
  label: string;
  onChange: (value: boolean) => void;
  disabled?: boolean;
  small?: boolean;
}) {
  const on = () => props.value();
  const width = () => (props.small ? 34 : 36);
  const height = () => (props.small ? 18 : 20);
  return (
    <Each of={[on()]} key={(value) => (value ? "on" : "off")}>
      {(value) => (
        <Button
          onPress={() => {
            if (!props.disabled) props.onChange(!value());
          }}
          disabled={props.disabled}
          accessibilityLabel={`${props.label}, ${value() ? "on" : "off"}`}
          style={{
            width: width(),
            height: height(),
            flexShrink: 0,
            borderRadius: height() / 2,
            padding: 2,
            flexDirection: "row",
            alignItems: "center",
            justifyContent: value() ? "flex-end" : "flex-start",
            backgroundColor: value() ? T.accent : T.borderStrong,
            cursor: "pointer",
          }}
          hoverStyle={{ filter: "brightness(1.08)" }}
          disabledStyle={disabled}
          focusVisibleStyle={focusRing}
        >
          <View
            style={{
              width: 14,
              height: 14,
              borderRadius: 7,
              backgroundColor: T.onAccent,
            }}
          />
        </Button>
      )}
    </Each>
  );
}

/** A checkbox mark that follows a signal; put it inside any pressable row. */
export function CheckBoxMark(props: { checked: () => boolean }) {
  return (
    <Each of={[props.checked()]} key={(on) => (on ? "on" : "off")}>
      {(on) => (
        <View
          style={{
            width: 14,
            height: 14,
            borderRadius: 3,
            borderWidth: 1,
            borderColor: on() ? T.accent : T.borderStrong,
            backgroundColor: on() ? T.accent : "transparent",
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <If when={on()}>
            <Icon name="check" size={10} />
          </If>
        </View>
      )}
    </Each>
  );
}
