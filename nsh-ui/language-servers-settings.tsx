import { Text, View, effect, signal } from "nsh";
import { Input, Progress } from "nsh/base";
import { Button } from "./ui-button";
import { M, T, focusRing, fs } from "./theme";
import { Icon, IconButton } from "./ui";
import {
  cancelInstall,
  clearInstallJob,
  installJobs,
  installTool,
  languages,
  refreshTools,
  restartTool,
  statusColor,
  statusLabel,
  tools,
  toolsError,
  toolsLoaded,
  toolsLoading,
  uninstallTool,
  type ToolInfo,
  type ToolKind,
} from "./lsp-tools";

const query = signal("");
const expanded = signal<string | null>(null);
function kindIcon(kind: ToolKind): string {
  if (kind === "debugger") return "tw-terminal";
  if (kind === "plugin") return "tw-agents";
  if (kind === "cli") return "tw-terminal";
  if (kind === "formatter") return "file-text";
  return "file-ts";
}

function ToolSection(props: { title: string; items: ToolInfo[]; empty: string }) {
  return (
    <If when={props.items.length > 0}>
      <View style={{ marginBottom: 14 }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 6, height: 28 }}>
          <Text style={{ color: T.muted, fontSize: M.small, fontWeight: "600", fontFamily: T.ui }}>
            {props.title}
          </Text>
          <Text style={{ color: T.faint, fontSize: M.tiny, fontFamily: T.mono }}>{props.items.length}</Text>
        </View>
        <Each of={props.items} key={(tool) => tool.name}>
          {(tool) => <ToolRow tool={tool()} />}
        </Each>
      </View>
    </If>
  );
}

function filtered(): ToolInfo[] {
  const text = query().trim().toLowerCase();
  return tools()
    .filter((tool) => {
      if (!text) return true;
      return [tool.name, tool.displayName, tool.command, ...tool.languages]
        .join(" ")
        .toLowerCase()
        .includes(text);
    })
    .sort((a, b) => {
      if (a.status === "missing" && b.status !== "missing") return -1;
      if (b.status === "missing" && a.status !== "missing") return 1;
      return a.displayName.localeCompare(b.displayName);
    });
}

function StatusBadge(props: { tool: ToolInfo }) {
  const missing = () => props.tool.status === "missing";
  const color = () => (missing() ? T.faint : statusColor(props.tool.status));
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
      <View
        style={{
          width: 6,
          height: 6,
          borderRadius: 3,
          backgroundColor: color(),
          opacity: missing() ? 0.6 : 1,
        }}
      />
      <Text style={{ color: color(), fontSize: M.tiny, fontWeight: missing() ? "400" : "500", fontFamily: T.ui }}>
        {missing() ? "Not installed" : statusLabel(props.tool.status)}
      </Text>
    </View>
  );
}

function ToolRow(props: { tool: ToolInfo }) {
  const tool = () => props.tool;
  const job = () => installJobs()[tool().name];
  const isExpanded = () => expanded() === tool().name;
  return (
    <View style={{ borderBottomWidth: 1, borderBottomColor: T.border }}>
      <View style={{ minHeight: 58, paddingVertical: 8, flexDirection: "row", alignItems: "flex-start", gap: 9 }}>
        <Icon name={kindIcon(tool().kind)} size={17} />
        <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 7, flexWrap: "wrap" }}>
            <Text
              style={{ color: T.fgStrong, fontSize: M.ui, fontWeight: "600", fontFamily: T.ui, numberOfLines: 1 }}
            >
              {tool().displayName}
            </Text>
            <Text style={{ color: T.faint, fontSize: M.tiny, fontFamily: T.mono, numberOfLines: 1 }}>
              {tool().name}
            </Text>
            <StatusBadge tool={tool()} />
            <If when={tool().companion}>
              <Text style={{ color: T.faint, fontSize: M.tiny, fontFamily: T.ui }}>companion</Text>
            </If>
          </View>
          <Text style={{ color: T.muted, fontSize: M.tiny, fontFamily: T.ui, numberOfLines: 1 }}>
            {tool().languages.length ? tool().languages.join(", ") : "No language"}
            {tool().version ? ` · ${tool().version}` : ""}
          </Text>
          <Text style={{ color: T.faint, fontSize: M.tiny, fontFamily: T.mono, numberOfLines: 1 }}>
            {tool().command}
            {tool().path ? ` · ${tool().path}` : ""}
          </Text>
          <If when={tool().customError || tool().unavailableReason}>
            <Text style={{ color: T.warning, fontSize: M.tiny, fontFamily: T.ui, numberOfLines: 2 }}>
              {tool().customError || tool().unavailableReason}
            </Text>
          </If>
          <If when={tool().status === "missing" && !tool().canInstall && tool().installHint}>
            <Text style={{ color: T.faint, fontSize: M.tiny, fontFamily: T.mono, numberOfLines: 3 }}>
              {tool().installHint}
            </Text>
          </If>
          <If when={job()?.busy || job()?.lines.length || job()?.error}>
            <View style={{ gap: 3, marginTop: 3 }}>
              <Progress
                value={Math.round((job()?.fraction ?? 0) * 100)}
                indeterminate={!!job()?.busy && job()?.fraction == null && !job()?.error}
                accessibilityLabel={`Installing ${tool().displayName}`}
                trackStyle={{ height: 3, borderRadius: 2, backgroundColor: T.border, overflow: "hidden" }}
                indicatorStyle={{
                  height: 3,
                  backgroundColor: job()?.error ? T.danger : T.accent,
                  ...(job()?.fraction == null ? { width: "35%" } : {}),
                }}
              />
              <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                <Text style={{ flex: 1, color: job()?.error ? T.danger : T.muted, fontSize: M.tiny, fontFamily: T.ui, numberOfLines: 1 }}>
                  {job()?.error || job()?.message || "Installing…"}
                </Text>
                <If when={job()?.lines.length}>
                  <Button
                    onPress={() => expanded.set(isExpanded() ? null : tool().name)}
                    style={{ height: 22, paddingHorizontal: 6, borderRadius: 3, cursor: "pointer" }}
                    hoverStyle={{ backgroundColor: T.hover }}
                    focusVisibleStyle={focusRing}
                    accessibilityLabel={isExpanded() ? "Hide install log" : "Show install log"}
                  >
                    <Text style={{ color: T.link, fontSize: M.tiny, fontFamily: T.ui }}>
                      {isExpanded() ? "Hide log" : "Log"}
                    </Text>
                  </Button>
                </If>
                <If when={job()?.busy}>
                  <Button
                    onPress={() => cancelInstall(tool().name)}
                    style={{ height: 22, paddingHorizontal: 6, borderRadius: 3, cursor: "pointer" }}
                    hoverStyle={{ backgroundColor: T.hover }}
                    focusVisibleStyle={focusRing}
                    accessibilityLabel="Cancel install"
                  >
                    <Text style={{ color: T.muted, fontSize: M.tiny, fontFamily: T.ui }}>Cancel</Text>
                  </Button>
                </If>
              </View>
              <If when={isExpanded() && job()?.lines.length}>
                <View style={{ maxHeight: 90, overflow: "hidden", padding: 5, borderRadius: 3, backgroundColor: T.island }}>
                  <Text style={{ color: T.faint, fontSize: M.tiny, fontFamily: T.mono, numberOfLines: 6 }}>
                    {job()?.lines.join("\n")}
                  </Text>
                </View>
              </If>
            </View>
          </If>
        </View>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 3, flexShrink: 0 }}>
          <If when={tool().canInstall && tool().status === "missing"}>
            <Button
              onPress={() => void installTool(tool().name)}
              disabled={job()?.busy}
              style={{
                height: 26,
                paddingHorizontal: 10,
                borderRadius: M.controlRadius,
                backgroundColor: T.accent,
                cursor: "pointer",
              }}
              hoverStyle={{ filter: "brightness(1.08)" }}
              focusVisibleStyle={focusRing}
              accessibilityLabel={`Install ${tool().displayName}`}
            >
              <Text style={{ color: T.onAccent, fontSize: M.tiny, fontWeight: "600", fontFamily: T.ui }}>
                {job()?.busy ? "Installing…" : "Install"}
              </Text>
            </Button>
          </If>
          <If when={tool().status !== "missing"}>
            <IconButton
              icon="refresh"
              label={`Restart ${tool().displayName}`}
              size={14}
              onPress={() => void restartTool(tool().name)}
            />
          </If>
          <If when={tool().canUninstall}>
            <IconButton
              icon="delete"
              label={`Uninstall ${tool().displayName}`}
              size={14}
              onPress={() => {
                clearInstallJob(tool().name);
                void uninstallTool(tool().name);
              }}
            />
          </If>
        </View>
      </View>
    </View>
  );
}

export function LanguageServersSettings() {
  effect(() => {
    if (!toolsLoaded() && !toolsLoading()) void refreshTools();
  });
  const installedTools = () => filtered().filter((tool) => tool.status !== "missing");
  const missingTools = () => filtered().filter((tool) => tool.status === "missing");
  const missing = () => tools().filter((tool) => tool.status === "missing").length;
  return (
    <View>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 10, marginBottom: 8 }}>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={{ color: T.fgStrong, fontSize: fs(15), fontWeight: "600", fontFamily: T.ui }}>
            Language Servers
          </Text>
          <Text style={{ color: T.muted, fontSize: M.tiny, fontFamily: T.ui }}>
            Installed on the atoll-server host. {tools().length} tool{tools().length === 1 ? "" : "s"}
            {missing() > 0 ? ` · ${missing()} missing` : ""}
          </Text>
        </View>
        <Input autoCorrect={false}
          value={query()}
          onChange={({ value }) => query.set(value)}
          placeholder="Search servers or languages"
          autoComplete="off"
          style={{
            width: 230,
            height: 28,
            paddingHorizontal: 8,
            borderRadius: M.controlRadius,
            borderWidth: 1,
            borderColor: T.borderStrong,
            backgroundColor: T.island,
            color: T.fg,
            fontSize: M.small,
            fontFamily: T.ui,
            placeholderColor: T.faint,
          }}
          focusStyle={{ borderColor: T.accent }}
          accessibilityLabel="Search language servers"
        />
        <IconButton icon="refresh" label="Refresh tools" size={15} disabled={toolsLoading()} onPress={() => void refreshTools()} />
      </View>
      <If when={toolsError()}>
        <Text style={{ color: T.danger, fontSize: M.small, fontFamily: T.ui, paddingVertical: 6 }}>{toolsError()}</Text>
      </If>
      <If when={toolsLoading() && !toolsLoaded()}>
        <Text style={{ color: T.muted, fontSize: M.small, fontFamily: T.ui, paddingVertical: 10 }}>Loading language servers…</Text>
      </If>
      <If when={toolsLoaded() && filtered().length === 0}>
        <Text style={{ color: T.muted, fontSize: M.small, fontFamily: T.ui, paddingVertical: 10 }}>
          {tools().length === 0 ? "No language tools are configured." : "No tools match this search."}
        </Text>
      </If>
      <ToolSection title="Installed" items={installedTools()} empty="None installed." />
      <ToolSection title="Available" items={missingTools()} empty="Everything is installed." />
      <If when={languages().length > 0}>
        <Text style={{ color: T.faint, fontSize: M.tiny, fontFamily: T.ui, lineHeight: fs(16) }}>
          {languages().length} language{languages().length === 1 ? "" : "s"} supported by the host.
        </Text>
      </If>
    </View>
  );
}
