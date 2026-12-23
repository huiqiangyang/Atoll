import { Scroll, Text, View, effect, signal } from "nsh";
import { Dialog, Input } from "nsh/base";
import { Button } from "./ui-button";
import { M, T, disabled, focusRing, fs } from "./theme";
import { CheckBoxMark } from "./ui-toggle";
import { answerPluginPrompt, pluginPrompt, type PickItem, type PluginPrompt } from "./plugins";
import { PathPickerHost, finishPathPicker, openPathPicker, pathPickerRequest } from "./path-picker";

const selected = signal<string[]>([]);
const text = signal("");
let lastPromptId = "";
let pathPromptId = "";

type PromptRequest = NonNullable<ReturnType<typeof pluginPrompt>>;

function promptTitle(prompt: PluginPrompt): string {
  switch (prompt.kind) {
    case "input":
      return prompt.prompt;
    case "pickFile":
    case "pickDirectory":
    case "quickPick":
    case "confirm":
      return prompt.title;
    case "netPermission":
      return `Allow ${prompt.host}?`;
  }
}

function reset(prompt: PluginPrompt): void {
  text.set(prompt.kind === "input" ? prompt.value ?? "" : "");
  selected.set([]);
}

function isPathPrompt(prompt: PluginPrompt): prompt is Extract<PluginPrompt, { kind: "pickDirectory" | "pickFile" }> {
  return prompt.kind === "pickDirectory" || prompt.kind === "pickFile";
}

/** Opens the shared host picker for a plugin's path prompt and answers it. */
function choosePluginPath(current: PromptRequest): void {
  const prompt = current.prompt;
  if (!isPathPrompt(prompt)) return;
  const picked =
    prompt.kind === "pickDirectory"
      ? openPathPicker({ title: prompt.title, mode: "dir", initial: prompt.initial, source: "plugin" })
      : openPathPicker({
          title: prompt.title,
          mode: "file",
          save: prompt.save,
          filename: prompt.name,
          filters: prompt.filters,
          source: "plugin",
        });
  void picked.then((paths) => {
    if (pluginPrompt()?.promptId !== current.promptId) return;
    const path = paths?.[0];
    void answerPluginPrompt(path ? [path] : null);
  });
}

export function PluginPromptDialog() {
  const request = () => pluginPrompt();
  effect(() => {
    const current = request();
    if (!current) {
      lastPromptId = "";
      pathPromptId = "";
    } else if (lastPromptId !== current.promptId) {
      lastPromptId = current.promptId;
      pathPromptId = "";
      reset(current.prompt);
    }
    if (current && isPathPrompt(current.prompt) && pathPromptId !== current.promptId) {
      pathPromptId = current.promptId;
      choosePluginPath(current);
    }
    // The prompt was answered or replaced while its picker was open.
    const picker = pathPickerRequest();
    if (picker?.options.source === "plugin" && (!current || current.promptId !== pathPromptId)) {
      finishPathPicker(null);
    }
  });
  const answer = (value: string[] | null) => void answerPluginPrompt(value);
  return (
    <>
    <Dialog
      open={request() !== null}
      animation="fade"
      accessibilityLabel={request() ? promptTitle(request()!.prompt) : "Plugin prompt"}
      onOpenChange={(event) => {
        if (!event.open) answer(null);
      }}
      backdropStyle={{ backgroundColor: T.scrim }}
      style={{
        width: 460,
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
      <View style={{ padding: 18, gap: 10 }}>
        <If when={request()}>
          {(current) => (
            <View style={{ gap: 10 }}>
              <Text style={{ color: T.fgStrong, fontSize: fs(15), fontWeight: "600", fontFamily: T.ui }}>
                {promptTitle(current().prompt)}
              </Text>
              <If when={current().prompt.kind === "quickPick"} else={
                <If when={current().prompt.kind === "input"} else={
                  <If when={current().prompt.kind === "confirm"} else={
                    <If when={isPathPrompt(current().prompt)} else={
                      <Text style={{ color: T.muted, fontSize: M.small, fontFamily: T.ui }}>
                        This picker is not available in the web workbench yet.
                      </Text>
                    }>
                      <Text style={{ color: T.muted, fontSize: M.small, fontFamily: T.ui }}>
                        {current().prompt.kind === "pickDirectory"
                          ? "Choose a folder on the atoll-server host in the picker."
                          : "Choose a file on the atoll-server host in the picker."}
                      </Text>
                    </If>
                  }>
                    <Text style={{ color: T.muted, fontSize: M.small, fontFamily: T.ui }}>
                      {(current().prompt as Extract<PluginPrompt, { kind: "confirm" }>).message}
                    </Text>
                  </If>
                }>
                  <Input autoCorrect={false}
                    value={text()}
                    onChange={({ value }) => text.set(value)}
                    onSubmit={() => answer([text()])}
                    multiline={(current().prompt as Extract<PluginPrompt, { kind: "input" }>).multiline}
                    placeholder={(current().prompt as Extract<PluginPrompt, { kind: "input" }>).prompt}
                    autoFocus
                    style={{
                      minHeight: (current().prompt as Extract<PluginPrompt, { kind: "input" }>).multiline ? 84 : 30,
                      paddingHorizontal: 9,
                      borderRadius: M.controlRadius,
                      borderWidth: 1,
                      borderColor: T.borderStrong,
                      backgroundColor: T.island,
                      color: T.fg,
                      fontSize: M.ui,
                      fontFamily: T.ui,
                      placeholderColor: T.faint,
                    }}
                    focusStyle={{ borderColor: T.accent }}
                    accessibilityLabel={(current().prompt as Extract<PluginPrompt, { kind: "input" }>).prompt}
                  />
                </If>
              }>
                <View style={{ maxHeight: 250, borderWidth: 1, borderColor: T.border, borderRadius: M.controlRadius, overflow: "hidden" }}>
                  <Scroll style={{ maxHeight: 250 }} scrollbar={true}>
                    <Each
                      of={(current().prompt as Extract<PluginPrompt, { kind: "quickPick" }>).items}
                      key={(item: PickItem) => item.key}
                    >
                      {(item) => (
                        <Button
                          onPress={() => {
                            const p = current().prompt as Extract<PluginPrompt, { kind: "quickPick" }>;
                            if (p.multiple) {
                              const now = selected();
                              selected.set(now.includes(item().key) ? now.filter((key) => key !== item().key) : [...now, item().key]);
                            } else {
                              answer([item().key]);
                            }
                          }}
                          style={{
                            minHeight: 38,
                            flexDirection: "row",
                            alignItems: "center",
                            gap: 8,
                            paddingHorizontal: 9,
                            cursor: "pointer",
                          }}
                          hoverStyle={{ backgroundColor: T.hover }}
                          focusVisibleStyle={focusRing}
                          accessibilityLabel={item().label}
                        >
                          <If when={(current().prompt as Extract<PluginPrompt, { kind: "quickPick" }>).multiple}>
                            <CheckBoxMark checked={() => selected().includes(item().key)} />
                          </If>
                          <View style={{ flex: 1, minWidth: 0 }}>
                            <Text style={{ color: T.fg, fontSize: M.small, fontFamily: T.ui, numberOfLines: 1 }}>
                              {item().label}
                            </Text>
                            <If when={item().description}>
                              <Text style={{ color: T.faint, fontSize: M.tiny, fontFamily: T.ui, numberOfLines: 1 }}>
                                {item().description}
                              </Text>
                            </If>
                          </View>
                        </Button>
                      )}
                    </Each>
                  </Scroll>
                </View>
              </If>
            </View>
          )}
        </If>
        <View style={{ flexDirection: "row", justifyContent: "flex-end", gap: 8 }}>
          <Button
            onPress={() => answer(null)}
            style={{ height: 28, paddingHorizontal: 12, borderRadius: M.controlRadius, cursor: "pointer" }}
            hoverStyle={{ backgroundColor: T.hover }}
            focusVisibleStyle={focusRing}
            accessibilityLabel="Cancel plugin prompt"
          >
            <Text style={{ color: T.muted, fontSize: M.small, fontFamily: T.ui }}>Cancel</Text>
          </Button>
          <If when={request()?.prompt.kind === "confirm" || (request()?.prompt.kind === "quickPick" && (request()?.prompt as Extract<PluginPrompt, { kind: "quickPick" }>).multiple)}>
            <Button
              onPress={() => {
                const p = request()?.prompt;
                if (!p) return;
                if (p.kind === "confirm") answer([]);
                else if (p.kind === "quickPick") answer(selected());
              }}
              disabled={request()?.prompt.kind === "quickPick" && selected().length === 0}
              style={{
                height: 28,
                paddingHorizontal: 14,
                borderRadius: M.controlRadius,
                backgroundColor: T.accent,
                cursor: "pointer",
              }}
              hoverStyle={{ filter: "brightness(1.08)" }}
              disabledStyle={disabled}
              focusVisibleStyle={focusRing}
              accessibilityLabel={request()?.prompt.kind === "confirm" ? "Confirm" : "Apply selection"}
            >
              <Text style={{ color: T.onAccent, fontSize: M.small, fontWeight: "600", fontFamily: T.ui }}>
                {request()?.prompt.kind === "confirm" ? "OK" : "Select"}
              </Text>
            </Button>
          </If>
        </View>
      </View>
    </Dialog>
    <PathPickerHost priority={-1} />
    </>
  );
}
