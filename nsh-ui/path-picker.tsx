// One browser for the atoll-server's files and folders, shared by plugin
// prompts (PickDirectory / PickFile) and the agent composer's attachments.
//
// nsh's own Picker.pickFiles on the web only reads browser files, so it cannot
// give the host a path. This dialog walks the host through the same RPC the
// project tree uses (`fs_read_dir`) and always answers with absolute paths.
import { Scroll, Text, View, effect, signal } from "nsh";
import { Dialog, Input } from "nsh/base";
import { Button } from "./ui-button";
import { Icon, IconButton } from "./ui";
import { M, T, disabled, focusRing, fs } from "./theme";
import { errorText, rpc } from "./rpc";
import { compareEntries, isDir, project } from "./workbench";
import type { FileEntry } from "./types";

export type PathPickerMode = "dir" | "file" | "both";
export type PathPickerFilter = { name: string; extensions: string[] };

export type PathPickerOptions = {
  title: string;
  mode: PathPickerMode;
  /** Files only: pick several paths. */
  multiple?: boolean;
  /** Files only: browse a folder and type the target file name. */
  save?: boolean;
  /** Where to start; falls back to the project, the host's home, then root. */
  initial?: string | null;
  /** The suggested file name of a save prompt. */
  filename?: string | null;
  /** File extensions the picker offers. */
  filters?: PathPickerFilter[];
  /** Who opened it (`plugin`, `agent`): lets the caller hide its own popup. */
  source?: string;
};

type PathPickerRequest = { id: number; options: PathPickerOptions };
type FilterChoice = { key: string; label: string; index: number };

const browsePath = signal("");
const browseEntries = signal<FileEntry[]>([]);
const browseLoading = signal(false);
const browseError = signal("");
const selectedFiles = signal<string[]>([]);
const filename = signal("");
const activeFilter = signal(-1);

export const pathPickerRequest = signal<PathPickerRequest | null>(null);

let nextRequestId = 1;
let requestGeneration = 0;
let loadSeq = 0;
let resolvePicker: ((paths: string[] | null) => void) | null = null;

// ---------------------------------------------------------------------------
// Host paths: either separator, drive roots and UNC shares
// ---------------------------------------------------------------------------

const isWindowsRoot = (path: string): boolean => /^[A-Za-z]:[\\/]?$/.test(path);
const isAbsolutePath = (path: string): boolean =>
  /^[\\/]/.test(path) || /^[A-Za-z]:[\\/]/.test(path) || /^\\\\/.test(path);

export function pathSeparator(path: string): "\\" | "/" {
  if (/^[A-Za-z]:[\\/]/.test(path)) return path.includes("/") && !path.includes("\\") ? "/" : "\\";
  if (/^\\\\/.test(path)) return "\\";
  return path.includes("\\") && !path.includes("/") ? "\\" : "/";
}

export function joinHostPath(dir: string, name: string): string {
  const clean = isWindowsRoot(dir) ? dir : dir.replace(/[\\/]+$/, "");
  if (!clean) return name;
  if (clean === "/") return `/${name.replace(/^[\\/]+/, "")}`;
  if (isWindowsRoot(clean)) {
    const base = clean.replace(/[\\/]+$/, "");
    const separator = clean.endsWith("/") ? "/" : "\\";
    return `${base}${separator}${name.replace(/^[\\/]+/, "")}`;
  }
  return `${clean}${pathSeparator(clean)}${name.replace(/^[\\/]+/, "")}`;
}

export function parentHostPath(path: string): string {
  const value = path.trim();
  if (!value || value === "/") return value || "/";
  if (isWindowsRoot(value)) return `${value.slice(0, 2)}\\`;
  if (/^\\\\[^\\/]+[\\/][^\\/]+[\\/]?$/.test(value)) return value;
  const clean = value.replace(/[\\/]+$/, "");
  if (!clean) return value;
  if (isWindowsRoot(clean)) return `${clean.slice(0, 2)}\\`;
  if (/^[A-Za-z]:[\\/]$/.test(clean)) return clean;
  const index = Math.max(clean.lastIndexOf("/"), clean.lastIndexOf("\\"));
  if (index < 0) return clean;
  if (index === 0) return clean.slice(0, 1);
  if (/^[A-Za-z]:[\\/]/.test(clean) && index === 2) return clean.slice(0, 3);
  if (clean.startsWith("\\\\")) {
    const parts = clean.split(/[\\/]+/).filter(Boolean);
    if (parts.length <= 2) return clean;
  }
  return clean.slice(0, index);
}

export function rootHostPath(path: string): string {
  if (/^[A-Za-z]:/.test(path)) return `${path.slice(0, 2)}\\`;
  if (path.startsWith("\\\\")) {
    const share = /^(\\\\[^\\/]+[\\/][^\\/]+)/.exec(path);
    if (share) return share[1];
  }
  return "/";
}

// ---------------------------------------------------------------------------
// Opening and closing
// ---------------------------------------------------------------------------

function uniquePaths(paths: Array<string | null | undefined>): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const path of paths) {
    const clean = (path ?? "").trim();
    if (!clean || seen.has(clean)) continue;
    seen.add(clean);
    result.push(clean);
  }
  return result;
}

function startCandidates(options: PathPickerOptions): string[] {
  const initial = options.initial?.trim() ?? "";
  const projectRoot = project()?.root ?? "";
  const home = rpc.serverHome;
  return uniquePaths([
    initial,
    initial ? parentHostPath(initial) : null,
    projectRoot,
    home,
    rootHostPath(initial || projectRoot || home || "/"),
    "/",
  ]);
}

/** Shows the dialog and resolves with absolute paths, or null when cancelled. */
export function openPathPicker(options: PathPickerOptions): Promise<string[] | null> {
  if (resolvePicker) {
    const previous = resolvePicker;
    resolvePicker = null;
    previous(null);
  }
  const generation = ++requestGeneration;
  loadSeq++;
  const request = { id: nextRequestId++, options };
  pathPickerRequest.set(request);
  browseEntries.set([]);
  browseLoading.set(true);
  browseError.set("");
  selectedFiles.set([]);
  filename.set(options.filename?.trim() ?? "");
  activeFilter.set((options.filters?.length ?? 0) > 0 ? 0 : -1);
  browsePath.set(options.initial?.trim() || project()?.root || rpc.serverHome || "/");
  const promise = new Promise<string[] | null>((resolve) => {
    resolvePicker = resolve;
  });
  void startAt(startCandidates(options), generation);
  return promise;
}

/** Closes the dialog with a result (the caller may also cancel it). */
export function finishPathPicker(paths: string[] | null): void {
  const resolve = resolvePicker;
  resolvePicker = null;
  pathPickerRequest.set(null);
  if (resolve) resolve(paths);
}

function startAt(candidates: string[], generation: number): void {
  const tryNext = async (index: number): Promise<void> => {
    if (generation !== requestGeneration) return;
    if (index >= candidates.length) {
      if (candidates.length === 0) await loadDirectory("/", generation);
      return;
    }
    const ok = await loadDirectory(candidates[index]!, generation);
    if (generation !== requestGeneration) return;
    if (!ok) await tryNext(index + 1);
  };
  void tryNext(0);
}

async function loadDirectory(path: string, generation: number): Promise<boolean> {
  if (generation !== requestGeneration) return false;
  const seq = ++loadSeq;
  const previous = browsePath();
  browsePath.set(path);
  browseLoading.set(true);
  browseError.set("");
  if (previous && previous !== path) selectedFiles.set([]);
  try {
    const entries = await rpc.invoke<FileEntry[]>("fs_read_dir", { path });
    if (generation !== requestGeneration || seq !== loadSeq) return false;
    browseEntries.set(entries.slice().sort(compareEntries));
    return true;
  } catch (error) {
    if (generation !== requestGeneration || seq !== loadSeq) return false;
    browseEntries.set([]);
    browseError.set(errorText(error));
    return false;
  } finally {
    if (generation === requestGeneration && seq === loadSeq) browseLoading.set(false);
  }
}

function browseTo(path: string): void {
  const generation = requestGeneration;
  void loadDirectory(path, generation);
}

// ---------------------------------------------------------------------------
// Filters and visible rows
// ---------------------------------------------------------------------------

function filterChoices(): FilterChoice[] {
  const filters = pathPickerRequest()?.options.filters ?? [];
  if (filters.length === 0) return [];
  return [
    { key: "all", label: "All files", index: -1 },
    ...filters.map((filter, index) => ({
      key: `${index}:${filter.name}`,
      label: filter.name || `Filter ${index + 1}`,
      index,
    })),
  ];
}

function extensionsOf(index: number): string[] {
  const filter = pathPickerRequest()?.options.filters?.[index];
  if (!filter) return [];
  return filter.extensions
    .map((extension) => extension.trim().toLowerCase().replace(/^\*\./, "").replace(/^\./, ""))
    .filter(Boolean);
}

function passesFilter(name: string, index: number): boolean {
  if (index < 0) return true;
  const wanted = extensionsOf(index);
  if (wanted.length === 0 || wanted.includes("*")) return true;
  const dot = name.lastIndexOf(".");
  const extension = dot >= 0 ? name.slice(dot + 1).toLowerCase() : "";
  return wanted.includes(extension);
}

function visibleEntries(): FileEntry[] {
  const options = pathPickerRequest()?.options;
  if (!options) return [];
  return browseEntries().filter(
    (entry) => isDir(entry) || (options.mode !== "dir" && passesFilter(entry.name, activeFilter())),
  );
}

function saveTarget(): string | null {
  const value = filename().trim();
  if (!value) return null;
  if (isAbsolutePath(value)) return value;
  const current = browsePath();
  if (!current) return null;
  return joinHostPath(current, value);
}

// ---------------------------------------------------------------------------
// Dialog
// ---------------------------------------------------------------------------

function ShortcutButton(props: { label: string; onPress: () => void }) {
  return (
    <Button
      onPress={props.onPress}
      style={{ height: 24, paddingHorizontal: 8, borderRadius: M.controlRadius, cursor: "pointer" }}
      hoverStyle={{ backgroundColor: T.hover }}
      focusVisibleStyle={focusRing}
      accessibilityLabel={props.label}
    >
      <Text style={{ color: T.link, fontSize: M.tiny, fontFamily: T.ui }}>{props.label}</Text>
    </Button>
  );
}

function FilterButton(props: { choice: () => FilterChoice }) {
  const selected = () => activeFilter() === props.choice().index;
  return (
    <Button
      onPress={() => activeFilter.set(props.choice().index)}
      style={{
        height: 24,
        paddingHorizontal: 9,
        borderRadius: 12,
        borderWidth: 1,
        borderColor: selected() ? T.accent : T.borderStrong,
        backgroundColor: selected() ? T.selected : "transparent",
        cursor: "pointer",
      }}
      hoverStyle={{ backgroundColor: selected() ? T.selected : T.hover }}
      focusVisibleStyle={focusRing}
      accessibilityLabel={`Show ${props.choice().label}`}
    >
      <Text
        style={{
          color: selected() ? T.fgStrong : T.muted,
          fontSize: M.tiny,
          fontWeight: selected() ? "600" : "400",
          fontFamily: T.ui,
        }}
      >
        {props.choice().label}
      </Text>
    </Button>
  );
}

export function PathPickerDialog() {
  const request = () => pathPickerRequest();
  const options = () => request()?.options;
  const mode = () => options()?.mode ?? "file";
  const save = () => !!options()?.save;
  const multiple = () => !!options()?.multiple;
  const entries = () => visibleEntries();
  const choices = () => filterChoices();
  const currentPath = () => browsePath() || "…";
  const parent = () => parentHostPath(browsePath());
  const canGoUp = () => !!browsePath() && parent() !== browsePath();
  const canConfirm = () => {
    const settings = options();
    if (!settings || !browsePath() || browseLoading() || !!browseError()) return false;
    if (settings.mode === "dir") return true;
    if (settings.save) return !!saveTarget();
    return selectedFiles().length > 0;
  };
  const confirmLabel = () => {
    const settings = options();
    if (!settings) return "Select";
    if (settings.mode === "dir") return "Select Folder";
    if (settings.save) return "Save";
    const count = selectedFiles().length;
    if (settings.mode === "both") return count > 1 ? `Attach ${count} items` : "Attach";
    return count > 1 ? `Select ${count} Files` : "Select File";
  };

  const choose = (entry: FileEntry) => {
    const settings = options();
    if (!settings) return;
    if (isDir(entry)) {
      browseTo(entry.path);
      return;
    }
    if (settings.mode !== "file" && settings.mode !== "both") return;
    if (settings.save) {
      filename.set(entry.name);
      return;
    }
    const selected = selectedFiles();
    if (settings.multiple) {
      selectedFiles.set(
        selected.includes(entry.path) ? selected.filter((path) => path !== entry.path) : [...selected, entry.path],
      );
    } else {
      selectedFiles.set(selected.length === 1 && selected[0] === entry.path ? [] : [entry.path]);
    }
  };

  const confirm = () => {
    const settings = options();
    if (!settings || !canConfirm()) return;
    if (settings.mode === "dir") {
      finishPathPicker([browsePath()]);
      return;
    }
    if (settings.save) {
      const target = saveTarget();
      if (target) finishPathPicker([target]);
      return;
    }
    if (selectedFiles().length > 0) finishPathPicker(selectedFiles());
  };

  return (
    <Dialog
      open={request() !== null}
      animation="fade"
      accessibilityLabel={options()?.title ?? "Choose a path"}
      onOpenChange={(event) => {
        if (!event.open) finishPathPicker(null);
      }}
      backdropStyle={{ backgroundColor: T.scrim }}
      style={{
        width: 620,
        maxWidth: "92%",
        maxHeight: "82%",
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
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
          <Icon name={mode() === "dir" ? "folder" : "file-text"} size={18} />
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={{ color: T.fgStrong, fontSize: fs(15), fontWeight: "600", fontFamily: T.ui }}>
              {options()?.title ?? "Choose a path"}
            </Text>
            <Text style={{ color: T.muted, fontSize: M.tiny, fontFamily: T.ui, numberOfLines: 1 }}>
              {mode() === "dir"
                ? "Choose a folder on the atoll-server host"
                : save()
                  ? "Browse a folder and name the file to save"
                  : mode() === "both"
                    ? "Choose files, or attach the current folder"
                    : multiple()
                      ? "Choose one or more files on the atoll-server host"
                      : "Choose a file on the atoll-server host"}
            </Text>
          </View>
          <ShortcutButton label="Home" onPress={() => browseTo(rpc.serverHome || "/")} />
          <ShortcutButton label="Root" onPress={() => browseTo(rootHostPath(browsePath()))} />
        </View>

        <View
          style={{
            height: 30,
            flexDirection: "row",
            alignItems: "center",
            gap: 6,
            paddingHorizontal: 7,
            borderRadius: M.controlRadius,
            borderWidth: 1,
            borderColor: T.borderStrong,
            backgroundColor: T.island,
          }}
        >
          <IconButton
            icon="chevron-left"
            label="Parent folder"
            size={12}
            disabled={!canGoUp()}
            style={{ width: 20, height: 20 }}
            onPress={() => {
              if (canGoUp()) browseTo(parent());
            }}
          />
          <Icon name="folder" size={13} opacity={0.75} />
          <Text style={{ flex: 1, minWidth: 0, color: T.fg, fontSize: M.tiny, fontFamily: T.mono, numberOfLines: 1 }}>
            {currentPath()}
          </Text>
          <If when={mode() === "both"}>
            <IconButton
              icon="folder"
              label="Attach this folder"
              size={13}
              disabled={!browsePath() || browseLoading()}
              style={{ width: 22, height: 22 }}
              onPress={() => finishPathPicker([browsePath()])}
            />
          </If>
        </View>

        <If when={choices().length > 0}>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 5 }}>
            <Each of={choices()} key={(choice) => choice.key}>
              {(choice) => <FilterButton choice={choice} />}
            </Each>
          </View>
        </If>

        <If when={!!browseError()}>
          <Text style={{ color: T.danger, fontSize: M.tiny, fontFamily: T.ui }}>{browseError()}</Text>
        </If>

        <View
          style={{
            flex: 1,
            minHeight: 220,
            maxHeight: 340,
            borderWidth: 1,
            borderColor: T.border,
            borderRadius: M.controlRadius,
            backgroundColor: T.island,
            overflow: "hidden",
          }}
        >
          <If
            when={!browseLoading()}
            else={
              <View style={{ flex: 1, alignItems: "center", justifyContent: "center", padding: 20 }}>
                <Text style={{ color: T.muted, fontSize: M.small, fontFamily: T.ui }}>Reading folders…</Text>
              </View>
            }
          >
            <If
              when={entries().length > 0}
              else={
                <View style={{ flex: 1, alignItems: "center", justifyContent: "center", padding: 20 }}>
                  <Text style={{ color: T.faint, fontSize: M.small, fontFamily: T.ui }}>
                    {mode() === "dir"
                      ? "No subfolders here. You can still select this folder."
                      : save()
                        ? "No matching files here. Type a file name below to save here."
                        : "No matching files here."}
                  </Text>
                </View>
              }
            >
              <Scroll style={{ flex: 1 }} scrollbar={true}>
                <Each of={entries()} key={(entry) => entry.path}>
                  {(entry) => {
                    const selected = () => !isDir(entry()) && selectedFiles().includes(entry().path);
                    return (
                      <Button
                        onPress={() => choose(entry())}
                        accessibilityLabel={
                          isDir(entry()) ? `Open folder ${entry().name}` : `Choose file ${entry().name}`
                        }
                        style={{
                          minHeight: 28,
                          flexDirection: "row",
                          alignItems: "center",
                          gap: 7,
                          paddingHorizontal: 9,
                          backgroundColor: selected() ? T.selected : "transparent",
                          cursor: "pointer",
                        }}
                        hoverStyle={{ backgroundColor: selected() ? T.selected : T.hover }}
                        focusVisibleStyle={focusRing}
                      >
                        <Icon name={isDir(entry()) ? "folder" : "file-text"} size={14} opacity={0.8} />
                        <Text
                          style={{
                            flex: 1,
                            minWidth: 0,
                            color: selected() ? T.fgStrong : T.fg,
                            fontSize: M.small,
                            fontFamily: T.ui,
                            numberOfLines: 1,
                          }}
                        >
                          {entry().name}
                        </Text>
                        <If when={selected()}>
                          <Text style={{ color: T.accent, fontSize: M.small, fontFamily: T.ui }}>✓</Text>
                        </If>
                        <If when={isDir(entry())}>
                          <Icon name="chevron-right" size={11} opacity={0.4} />
                        </If>
                      </Button>
                    );
                  }}
                </Each>
              </Scroll>
            </If>
          </If>
        </View>

        <If when={mode() === "file" && save()}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
            <Text style={{ color: T.subtle, fontSize: M.tiny, fontFamily: T.ui }}>File name</Text>
            <Input autoCorrect={false}
              value={filename()}
              onChange={({ value }) => filename.set(value)}
              onSubmit={() => confirm()}
              placeholder="name.ext"
              autoComplete="off"
              style={{
                flex: 1,
                minWidth: 0,
                height: 28,
                paddingHorizontal: 8,
                borderRadius: M.controlRadius,
                borderWidth: 1,
                borderColor: T.borderStrong,
                backgroundColor: T.island,
                color: T.fg,
                fontSize: M.small,
                fontFamily: T.mono,
                placeholderColor: T.faint,
              }}
              focusStyle={{ borderColor: T.accent }}
              accessibilityLabel="The file name to save"
            />
          </View>
        </If>

        <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
          <Text
            style={{
              flex: 1,
              minWidth: 0,
              color: T.faint,
              fontSize: M.tiny,
              fontFamily: T.ui,
              numberOfLines: 1,
            }}
          >
            {mode() !== "dir" && !save() && selectedFiles().length > 0
              ? `${selectedFiles().length} file${selectedFiles().length === 1 ? "" : "s"} selected`
              : browsePath()}
          </Text>
          <Button
            onPress={() => finishPathPicker(null)}
            style={{ height: 28, paddingHorizontal: 12, borderRadius: M.controlRadius, cursor: "pointer" }}
            hoverStyle={{ backgroundColor: T.hover }}
            focusVisibleStyle={focusRing}
            accessibilityLabel="Cancel path picker"
          >
            <Text style={{ color: T.muted, fontSize: M.small, fontFamily: T.ui }}>Cancel</Text>
          </Button>
          <Button
            onPress={confirm}
            disabled={!canConfirm()}
            style={{
              height: 28,
              paddingHorizontal: 14,
              borderRadius: M.controlRadius,
              cursor: "pointer",
              backgroundColor: T.accent,
            }}
            hoverStyle={{ filter: "brightness(1.08)" }}
            disabledStyle={disabled}
            focusVisibleStyle={focusRing}
            accessibilityLabel={confirmLabel()}
          >
            <Text style={{ color: T.onAccent, fontSize: M.small, fontWeight: "600", fontFamily: T.ui }}>
              {confirmLabel()}
            </Text>
          </Button>
        </View>
      </View>
    </Dialog>
  );
}

/**
 * Mounts the shared dialog once. The plugin-prompt dialog passes a lower
 * priority than a conversation, so on the desktop it keeps the single dialog
 * even as agent tabs open and close; on mobile only a conversation hosts it.
 */
export function PathPickerHost(props: { priority?: number } = {}) {
  const id = nextHostId++;
  const priority = props.priority ?? 0;
  effect(() => {
    pathPickerHosts.update((hosts) =>
      [...hosts, { id, priority }].sort((a, b) => a.priority - b.priority || a.id - b.id),
    );
    return () => pathPickerHosts.update((hosts) => hosts.filter((host) => host.id !== id));
  });
  const primary = () => pathPickerHosts()[0]?.id === id;
  return (
    <If when={primary()}>
      <PathPickerDialog />
    </If>
  );
}

const pathPickerHosts = signal<Array<{ id: number; priority: number }>>([]);
let nextHostId = 1;
