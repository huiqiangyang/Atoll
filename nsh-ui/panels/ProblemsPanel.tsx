import { Scroll, Text, View, signal } from "nsh";
import type { EditorDiagnostic, EditorDiagnosticSeverity } from "nsh/base";
import { Button } from "../ui-button";
import { fileIcon } from "../file-icons";
import { problemCounts, problems, type Problem, type ProblemCounts } from "../lsp";
import { M, T, focusRing } from "../theme";
import { Icon, IconButton } from "../ui";
import { openPath, relativePath, revealLine } from "../workbench";
type ProblemGroup = {
  path: string;
  label: string;
  items: Problem[];
};
function severityColor(severity: EditorDiagnosticSeverity): string {
  if (severity === "error") return T.danger;
  if (severity === "warning") return T.warning;
  if (severity === "info") return T.link;
  return T.subtle;
}
const SEVERITY_LABEL: Record<EditorDiagnosticSeverity, string> = {
  error: "Error",
  warning: "Warning",
  info: "Info",
  hint: "Hint",
};
const SEVERITIES: EditorDiagnosticSeverity[] = ["error", "warning", "info", "hint"];
type SeverityFilter = EditorDiagnosticSeverity | null;
const severityFilter = signal<SeverityFilter>(null);
function severityOf(diagnostic: EditorDiagnostic): EditorDiagnosticSeverity {
  return diagnostic.severity ?? "error";
}
function plural(count: number, noun: string): string {
  return `${count} ${noun}${count === 1 ? "" : "s"}`;
}
function groupProblems(): ProblemGroup[] {
  const groups = new Map<string, ProblemGroup>();
  const filter = severityFilter();
  for (const problem of problems()) {
    if (filter && severityOf(problem.diagnostic) !== filter) continue;
    let group = groups.get(problem.path);
    if (!group) {
      group = { path: problem.path, label: relativePath(problem.path), items: [] };
      groups.set(problem.path, group);
    }
    group.items.push(problem);
  }
  return [...groups.values()];
}
function SeverityChip(props: {
  severity: EditorDiagnosticSeverity;
  count: number;
  active: boolean;
  onToggle: () => void;
}) {
  const label = () => `${plural(props.count, SEVERITY_LABEL[props.severity].toLowerCase())}`;
  return (
    <Button
      disabled={props.count === 0 && !props.active}
      onPress={props.onToggle}
      accessibilityLabel={`Filter ${label()}`}
      accessibilityState={{ selected: props.active }}
      style={{
        height: 20,
        paddingHorizontal: 6,
        borderRadius: M.controlRadius,
        flexDirection: "row",
        alignItems: "center",
        gap: 4,
        cursor: "pointer",
        backgroundColor: props.active ? T.selected : "transparent",
      }}
      hoverStyle={{ backgroundColor: props.active ? T.selectedStrong : T.hover }}
      disabledStyle={{ opacity: 0.55 }}
      focusVisibleStyle={focusRing}
    >
      <View style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: severityColor(props.severity) }} />
      <Text style={{ color: props.count > 0 ? (props.active ? T.fgStrong : T.muted) : T.faint, fontSize: M.tiny, fontFamily: T.ui }}>
        {label()}
      </Text>
    </Button>
  );
}

function Summary(props: { counts: () => ProblemCounts }) {
  const counts = () => props.counts();
  const active = () => severityFilter();
  const toggle = (severity: EditorDiagnosticSeverity) => {
    severityFilter.set(active() === severity ? null : severity);
  };
  return (
    <View
      style={{
        height: 28,
        flexShrink: 0,
        flexDirection: "row",
        alignItems: "center",
        gap: 3,
        paddingHorizontal: 7,
        borderBottomWidth: 1,
        borderBottomColor: T.border,
      }}
    >
      <If when={counts().total === 0} else={
        <View style={{ flexDirection: "row", alignItems: "center", gap: 3 }}>
          <Each of={SEVERITIES} key={(severity: EditorDiagnosticSeverity) => severity}>
            {(severity) => (
              <SeverityChip
                severity={severity()}
                count={counts()[severity()]}
                active={active() === severity()}
                onToggle={() => toggle(severity())}
              />
            )}
          </Each>
          <If when={active()}>
            <IconButton
              icon="close"
              label="Clear problem filter"
              size={10}
              style={{ width: 22, height: 22 }}
              onPress={() => severityFilter.set(null)}
            />
          </If>
        </View>
      }>
        <Text style={{ color: T.subtle, fontSize: M.small, fontFamily: T.ui }}>No problems</Text>
      </If>
    </View>
  );
}

async function openProblem(problem: Problem): Promise<void> {
  await openPath(problem.path);
  revealLine(problem.diagnostic.range.start.line);
}
function ProblemRow(props: { problem: () => Problem }) {
  const problem = () => props.problem();
  const diagnostic = () => problem().diagnostic;
  const severity = () => severityOf(diagnostic());
  const start = () => diagnostic().range.start;
  const location = () => `Ln ${start().line + 1}, Col ${start().column + 1}`;
  const meta = () => {
    const current = diagnostic();
    return [current.source, current.code].filter((part) => part !== undefined && part !== null && part !== "").join(" ");
  };
  return (
    <Button
      onPress={() => void openProblem(problem())}
      style={{
        height: 26,
        flexDirection: "row",
        alignItems: "center",
        gap: 8,
        paddingHorizontal: 8,
        borderRadius: M.rowRadius,
        backgroundColor: "transparent",
        cursor: "pointer",
      }}
      hoverStyle={{ backgroundColor: T.hover }}
      focusVisibleStyle={focusRing}
      accessibilityLabel={`${SEVERITY_LABEL[severity()]} at ${location()}: ${diagnostic().message}`}
    >
      <View
        style={{
          width: 8,
          height: 8,
          flexShrink: 0,
          borderRadius: 4,
          backgroundColor: severityColor(severity()),
        }}
      />
      <Text
        style={{
          flex: 1,
          minWidth: 0,
          color: T.fg,
          fontSize: M.small,
          fontFamily: T.ui,
          numberOfLines: 1,
        }}
      >
        {diagnostic().message}
      </Text>
      <If when={meta()}>
        <Text
          style={{
            maxWidth: 180,
            flexShrink: 1,
            color: T.muted,
            fontSize: M.tiny,
            fontFamily: T.ui,
            numberOfLines: 1,
          }}
        >
          {meta()}
        </Text>
      </If>
      <Text
        style={{
          flexShrink: 0,
          color: T.subtle,
          fontSize: M.tiny,
          fontFamily: T.mono,
          numberOfLines: 1,
        }}
      >
        {location()}
      </Text>
    </Button>
  );
}
export function ProblemsPanel() {
  const counts = () => problemCounts();
  const groups = () => groupProblems();
  return (
    <View style={{ flex: 1, minHeight: 0, flexDirection: "column" }}>
      <Summary counts={counts} />
      <If
        when={counts().total === 0 || groups().length === 0}
        else={
          <Scroll
            style={{ flex: 1, minHeight: 0 }}
            contentStyle={{ paddingHorizontal: 6, paddingTop: 2, paddingBottom: 6 }}
            scrollbar={true}
          >
            <Each of={groups()} key={(group: ProblemGroup) => group.path}>
              {(group) => (
                <View>
                  <View
                    style={{
                      height: 24,
                      flexDirection: "row",
                      alignItems: "center",
                      gap: 6,
                      paddingHorizontal: 8,
                      paddingTop: 2,
                    }}
                  >
                    <Icon name={fileIcon(group().label)} size={14} />
                    <Text
                      style={{
                        flex: 1,
                        minWidth: 0,
                        color: T.muted,
                        fontSize: M.small,
                        fontWeight: "600",
                        fontFamily: T.ui,
                        numberOfLines: 1,
                      }}
                    >
                      {group().label}
                    </Text>
                  </View>
                  <Each
                    of={group().items}
                    key={(problem: Problem) =>
                      `${problem.path}:${problem.source}:${problem.diagnostic.range.start.line}:${problem.diagnostic.range.start.column}:${problem.diagnostic.message}`
                    }
                  >
                    {(problem) => <ProblemRow problem={problem} />}
                  </Each>
                </View>
              )}
            </Each>
          </Scroll>
        }
      >
        <View style={{ flex: 1, minHeight: 0, alignItems: "center", justifyContent: "center", padding: 16 }}>
          <Text style={{ color: T.faint, fontSize: M.small, fontFamily: T.ui, textAlign: "center" }}>
            {(() => {
              switch (severityFilter()) {
                case "error": return "No errors.";
                case "warning": return "No warnings.";
                case "info": return "No info diagnostics.";
                case "hint": return "No hints.";
                default: return "No diagnostics reported by language servers.";
              }
            })()}
          </Text>
        </View>
      </If>
    </View>
  );
}
