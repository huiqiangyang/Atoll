import { Scroll, Text, View } from "nsh";
import { Dialog } from "nsh/base";
import { Button } from "./ui-button";
import { M, T, focusRing, fs } from "./theme";
import { Icon } from "./ui";
import { relativePath } from "./workbench";
import { blame, closeBlame, type BlameLine } from "./git";
import { formatDate } from "./format";
type BlameRow = {
  line: BlameLine;
  index: number;
  text: string;
};
function shortCommit(commit: string): string {
  return /^0+$/.test(commit) ? "local" : commit.slice(0, 8);
}
function sourceLines(text: string): string[] {
  const lines = text.replace(/\r\n/g, "\n").replace(/\r/g, "\n").split("\n");
  if (lines.length > 0 && lines[lines.length - 1] === "") lines.pop();
  return lines;
}
export function BlameDialog() {
  const rows = (): BlameRow[] => {
    const current = blame();
    if (!current) return [];
    const source = sourceLines(current.text);
    return current.lines.map((line, index) => ({
      line,
      index,
      text: source[index] ?? "",
    }));
  };
  return (
    <Dialog
      open={blame() !== null}
      animation="fade"
      accessibilityLabel="Git Blame"
      onOpenChange={(event) => {
        if (!event.open) closeBlame();
      }}
      backdropStyle={{ backgroundColor: T.scrim }}
      style={{
        width: 760,
        maxWidth: "94%",
        height: 580,
        maxHeight: "86%",
        margin: "auto",
        borderRadius: M.islandRadius,
        borderWidth: 1,
        borderColor: T.borderStrong,
        backgroundColor: T.popup,
        overflow: "hidden",
        boxShadow: T.shadowDialog,
      }}
    >
      <View style={{ flex: 1, minHeight: 0, flexDirection: "column" }}>
        <View
          style={{
            height: 44,
            flexShrink: 0,
            flexDirection: "row",
            alignItems: "center",
            gap: 8,
            paddingHorizontal: 16,
            borderBottomWidth: 1,
            borderBottomColor: T.border,
          }}
        >
          <Icon name="tw-vcs" size={15} />
          <Text style={{ color: T.fgStrong, fontSize: fs(15), fontWeight: "600", fontFamily: T.ui }}>
            Git Blame
          </Text>
          <Text
            style={{
              flex: 1,
              minWidth: 0,
              color: T.muted,
              fontSize: M.tiny,
              fontFamily: T.mono,
              numberOfLines: 1,
            }}
          >
            {relativePath(blame()?.path ?? "")}
          </Text>
          <Text style={{ color: T.faint, fontSize: M.tiny, fontFamily: T.ui }}>
            {blame()?.loading ? "Loading…" : `${rows().length} line${rows().length === 1 ? "" : "s"}`}
          </Text>
          <Button
            onPress={closeBlame}
            style={{
              width: 24,
              height: 24,
              borderRadius: 4,
              alignItems: "center",
              justifyContent: "center",
              cursor: "pointer",
            }}
            hoverStyle={{ backgroundColor: T.hover }}
            focusVisibleStyle={focusRing}
            accessibilityLabel="Close Git Blame"
          >
            <Icon name="close" size={14} />
          </Button>
        </View>
        <If
          when={!blame()?.loading && rows().length > 0}
          else={
            <View style={{ flex: 1, alignItems: "center", justifyContent: "center", padding: 20 }}>
              <Text style={{ color: T.faint, fontSize: M.small, fontFamily: T.ui }}>
                {blame()?.loading ? "Loading blame…" : "No blame data for this file."}
              </Text>
            </View>
          }
        >
          <Scroll style={{ flex: 1, minHeight: 0 }} contentStyle={{ paddingBottom: 6 }} scrollbar={true}>
            <Each of={rows()} key={(row: BlameRow) => `${row.index}:${row.line.commit}`}>
              {(row) => (
                <View
                  style={{
                    height: 26,
                    flexDirection: "row",
                    alignItems: "center",
                    gap: 6,
                    paddingHorizontal: 8,
                    borderBottomWidth: 1,
                    borderBottomColor: T.border,
                  }}
                >
                  <Text
                    style={{
                      width: 40,
                      color: T.gutter,
                      fontSize: M.tiny,
                      textAlign: "right",
                      fontFamily: T.mono,
                      numberOfLines: 1,
                    }}
                  >
                    {String(row().index + 1)}
                  </Text>
                  <Text style={{ width: 64, color: T.link, fontSize: M.tiny, fontFamily: T.mono, numberOfLines: 1 }}>
                    {shortCommit(row().line.commit)}
                  </Text>
                  <Text style={{ width: 92, color: T.muted, fontSize: M.tiny, fontFamily: T.ui, numberOfLines: 1 }}>
                    {row().line.author}
                  </Text>
                  <Text style={{ width: 76, color: T.faint, fontSize: M.tiny, fontFamily: T.mono, numberOfLines: 1 }}>
                    {formatDate(row().line.timeMs)}
                  </Text>
                  <Text style={{ width: 150, color: T.faint, fontSize: M.tiny, fontFamily: T.ui, numberOfLines: 1 }}>
                    {row().line.summary}
                  </Text>
                  <Text
                    style={{
                      flex: 1,
                      minWidth: 0,
                      color: T.fg,
                      fontSize: M.tiny,
                      fontFamily: T.mono,
                      numberOfLines: 1,
                    }}
                  >
                    {row().text || " "}
                  </Text>
                </View>
              )}
            </Each>
          </Scroll>
        </If>
      </View>
    </Dialog>
  );
}
