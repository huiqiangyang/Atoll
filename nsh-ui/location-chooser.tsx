// The chooser for navigation that lands on more than one place: Go to
// Definition and Go to Implementation open this list instead of picking the
// first hit, the way IDEA's "choose" popup does. Rows show the file, the
// position and the source line; picking one opens it and reveals the line.
import { Scroll, Text, View, signal } from "nsh";
import { Dialog } from "nsh/base";
import { Button } from "./ui-button";
import { M, T, focusRing } from "./theme";
import { Icon } from "./ui";
import { fileIcon } from "./file-icons";
import { rpc, errorText } from "./rpc";
import { openPath, relativePath, revealLine, showNotice } from "./workbench";

export type NavLocation = {
  path: string;
  line: number;
  column: number;
  endLine: number;
  endColumn: number;
};

type ChoiceState = {
  title: string;
  locations: NavLocation[];
  /** Source line of each candidate, read once the dialog is open. */
  lines: Record<string, string>;
};

const choice = signal<ChoiceState | null>(null);
let choiceSeq = 0;

function sourceLine(text: string, line: number): string {
  const value = text.split("\n")[line] ?? "";
  return value.length > 160 ? `${value.slice(0, 157)}…` : value;
}

/** Opens the chooser for `locations`; the context lines load after it shows. */
export function chooseLocation(title: string, locations: NavLocation[]): void {
  if (locations.length === 0) return;
  const seq = ++choiceSeq;
  choice.set({ title, locations, lines: {} });
  const paths = [...new Set(locations.map((location) => location.path))];
  void rpc
    .invoke<(string | null)[]>("fs_read_texts", { paths })
    .then((texts) => {
      const current = choice();
      if (!current || seq !== choiceSeq) return;
      const lines: Record<string, string> = {};
      for (const location of current.locations) {
        const index = paths.indexOf(location.path);
        const text = texts?.[index];
        if (typeof text === "string") {
          lines[`${location.path}\u0000${location.line}`] = sourceLine(text, location.line);
        }
      }
      choice.set({ ...current, lines });
    })
    .catch(() => undefined);
}

export function closeLocationChoice(): void {
  choice.set(null);
}

export function locationChoiceOpen(): boolean {
  return choice() !== null;
}

async function pick(location: NavLocation): Promise<void> {
  closeLocationChoice();
  try {
    await openPath(location.path);
    revealLine(location.line);
  } catch (error) {
    showNotice(`Cannot open ${relativePath(location.path)}: ${errorText(error)}`);
  }
}

export function LocationChooserDialog() {
  const state = () => choice();
  return (
    <Dialog
      open={choice() !== null}
      animation="fade"
      accessibilityLabel={state()?.title ?? "Choose a location"}
      onOpenChange={(event) => {
        if (!event.open) closeLocationChoice();
      }}
      backdropStyle={{ backgroundColor: T.scrim }}
      style={{
        width: 640,
        maxWidth: "94%",
        height: 460,
        maxHeight: "70%",
        margin: "auto",
        borderRadius: M.islandRadius,
        borderWidth: 1,
        borderColor: T.borderStrong,
        backgroundColor: T.popup,
        overflow: "hidden",
        boxShadow: T.shadowDialog,
      }}
    >
      <View style={{ height: 38, flexDirection: "row", alignItems: "center", paddingHorizontal: 12 }}>
        <Text style={{ flex: 1, color: T.fgStrong, fontSize: M.small, fontWeight: "600", fontFamily: T.ui, numberOfLines: 1 }}>
          {state()?.title ?? ""}
        </Text>
        <Text style={{ color: T.faint, fontSize: M.tiny, fontFamily: T.ui }}>
          {String(state()?.locations.length ?? 0)}
        </Text>
      </View>
      <Scroll style={{ flex: 1, minHeight: 0 }} contentStyle={{ paddingBottom: 6 }}>
        <View style={{ gap: 1, paddingHorizontal: 6 }}>
          <Each of={state()?.locations ?? []} key={(location: NavLocation) => `${location.path}:${location.line}:${location.column}`}>
            {(location) => (
              <Button
                onPress={() => void pick(location())}
                style={{
                  height: 40,
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 8,
                  paddingHorizontal: 6,
                  borderRadius: M.rowRadius,
                  cursor: "pointer",
                }}
                hoverStyle={{ backgroundColor: T.hover }}
                focusVisibleStyle={focusRing}
                accessibilityLabel={`Open ${relativePath(location().path)} at line ${location().line + 1}`}
              >
                <Icon name={fileIcon(location().path)} size={14} />
                <View style={{ flex: 1, minWidth: 0, gap: 1 }}>
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 6, minWidth: 0 }}>
                    <Text style={{ color: T.fg, fontSize: M.tiny, fontFamily: T.ui, numberOfLines: 1, flexShrink: 1 }}>
                      {relativePath(location().path)}
                    </Text>
                    <Text style={{ color: T.link, fontSize: M.tiny, fontFamily: T.mono }}>
                      {`${location().line + 1}:${location().column + 1}`}
                    </Text>
                  </View>
                  <Text style={{ color: T.muted, fontSize: M.tiny, fontFamily: T.mono, numberOfLines: 1 }}>
                    {state()?.lines[`${location().path}\u0000${location().line}`] ?? ""}
                  </Text>
                </View>
              </Button>
            )}
          </Each>
        </View>
      </Scroll>
    </Dialog>
  );
}
