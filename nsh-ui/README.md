# Atoll — an nsh workbench

This directory is the **active client**: a from-scratch **nsh TSX** workbench for
the ide-host Rust backend. The original React + Tauri client has been removed.
Atoll talks to the backend through `atoll-server --web`'s WebSocket RPC
(`/api/ws`), and uses nsh's native editor, window shell and renderer.

## Design principles

1. **Componentize for reuse; do not write duplicate code.** When the same
   surface appears twice, extract one component or one model and share it.
   Examples: `DiffRows` renders both working-tree and commit diffs,
   `diff-model.ts` owns the line pairing and hunk model, `Segmented` /
   `DiffModeToggle` share the Inline / Side-by-side control, and the
   `ui-button` / `ui-menu-item` wrappers fix one layout bug for every button.
   Copy-pasting handlers, styles or rendering logic into a second view is not
   accepted.
2. **Use icons for actions, text only when the meaning needs it.** Toolbar and
   row actions use compact JetBrains `expui` icons with a tooltip and an
   accessibility label: History / Refresh, Stage / Unstage, Discard, Stash,
   Push, branch and file actions. Primary or destructive actions, and actions
   whose icon would be ambiguous (Commit, Commit & Push, Apply / Pop / Drop,
   Ours / Theirs / Resolve), keep a text label. Icon buttons use a 22 px hit
   target and 12–16 px glyphs; they do not replace a label with a mystery
   symbol.
3. **Design for dragging and flexible layouts.** Treat layout as something the
   user owns, not a fixed arrangement. Tool windows dock left/right/bottom,
   every meaningful split has a draggable divider with a 6–7 px hit area and a
   hover/drag accent, and sizes clamp so the editor and the main content never
   collapse. Examples: the island dividers, the commit workspace's diff /
   changed-files / commit-info strip, the diff pane divider, and the hunk
   list. Prefer flexible rows/ratios over hard-coded sidebars; persist sizes
   where the panel system already does, and keep secondary details in a
   resizable strip instead of squeezing the primary diff.

## Architecture

```
nsh TSX (web or native)
   │  hello / invoke / response / event   (JSON over WebSocket)
   ▼
atoll-server --web  ──►  ide-host (Rust)
   ▲                            projects, search, VCS, LSP, DAP, terminals, plugins
   └─ serves the nsh build (--web-dir), so page and socket share an origin
```

- The nsh app is target-agnostic: the same `App.tsx` packages for the web, macOS,
  Windows and Linux. On the web it resolves `api/ws` from the page; a native
  package uses its bundled `atoll-server` when present, else the configured
  LAN host (`ws://192.168.1.31:8090/api/ws`).
- The code editor is nsh's native `Editor` (syntax highlighting, line numbers,
  folding, selections, search), not CodeMirror in a WebView.
- The client does not use Tauri, React or the removed generated `src/bindings.ts`;
  the RPC commands used are typed locally in `types.ts`.

## Run it (web, recommended for now)

```sh
# 1. Backend (once; Rust 1.100+)
cargo build -p ide-host --bin atoll-server

# 2. nsh build (nsh CLI 0.12+ on PATH)
bash nsh-ui/build.sh

# 3. Serve the frontend and the RPC from the same origin
./target/debug/atoll-server --web --no-auth --port 8090 \
  --project /path/to/a/project --web-dir nsh-ui/dist

# open http://127.0.0.1:8090/
```

`--no-auth` is for local development. The server otherwise puts a token behind
its own HTML login page; the nsh workbench does not implement that login screen
yet (next step).

`--project` is auto-trusted by the server. Opening another path from the dialog
calls `project_trust_set` before `open_project`, so it also skips the trust
prompt.

## Run it without the Rust build

`dev/mock-server.mjs` implements the handful of RPC commands the workbench uses,
serves `dist`, and reads a real folder for the tree. It needs [Bun](https://bun.sh),
not Rust:

```sh
bun nsh-ui/dev/mock-server.mjs          # PROJECT=/some/folder to choose the root
# open http://127.0.0.1:8090/
```

Edits stay in memory; `doc_save` does not write to disk. This is how the UI was
iterated before the backend finished compiling.

## Native package

The same source builds a native app, which uses nsh's native editor instead of a
webview. `package.sh` defaults to **client only**:

```sh
nsh-ui/package.sh --target macos --out nsh-ui/out-macos
open -a nsh-ui/out-macos/Atoll.app
```

A client-only package connects to the configured LAN development host
(`ws://192.168.1.31:8090/api/ws`, see `rpc.ts`).

### Bundle the server into the client

Pass `--bundle-server` to copy `atoll-server` beside the app code. The app
then spawns it on a random loopback port and opens a local WebSocket session;
no separate terminal or LAN server is needed.

```sh
# Build/package on the same OS/architecture as the target.
nsh-ui/package.sh --target macos --out nsh-ui/out-macos --bundle-server

# Use an already-built server for the target:
nsh-ui/package.sh --target macos --bundle-server   --server-bin target/release/atoll-server
```

What the script adds:

| Target | Server location |
| --- | --- |
| macOS | `Atoll.app/Contents/Resources/atoll-server` |
| Linux | `Atoll/atoll-server` |
| Windows | `Atoll/atoll-server.exe` |

It also writes a minimal `server-web/index.html` beside the binary:
`atoll-server --web` requires a readable web directory, while the native
client only uses `/api/ws`. On macOS the script re-signs the app after copying
(ad hoc by default, or the identity passed with `--sign`).

The server binary must match the target OS and CPU. Without `--bundle-server`
nothing is copied and the client keeps the LAN behavior. The bundled server
stores its data under the app's nsh data directory, so LSP tool installs and
settings survive app updates.

### Other targets and release flags

`package.sh` forwards nsh's packaging flags and supports the targets the client
can run on:

```sh
# Web with a CDN asset URL (build.sh forwards the same flag)
bash nsh-ui/build.sh --asset-url https://cdn.example.com/atoll

# Android: APK for direct install, AAB for Google Play
bash nsh-ui/package.sh --target android --format apk
NSH_KEYSTORE_PASSWORD=… bash nsh-ui/package.sh --target android --format aab \
  --keystore release.jks --key-alias upload --build 42

# iOS simulator / device (device needs macOS + Xcode and a profile)
bash nsh-ui/package.sh --target ios-simulator
bash nsh-ui/package.sh --target ios --sign "Apple Distribution: …" \
  --profile AppStore.mobileprovision

# macOS distribution: universal binary, signed and optionally a Mac App Store pkg
bash nsh-ui/package.sh --target macos --arch universal --sign "Developer ID Application: …"
bash nsh-ui/package.sh --target macos --format pkg --sign "Apple Distribution: …" \
  --profile MacAppStore.provisionprofile

# Windows MSIX for the Microsoft Store
bash nsh-ui/package.sh --target windows --format msix
```

Other forwarded flags: `--profile` (repeatable), `--abi`, `--arch`,
`--app-version`, `--build`, `--keystore-password`. `--bundle-server` is only
for `macos`, `linux` and `windows` directory/archive packages; store `pkg` and
`msix` formats must carry the server separately.

### Publishing and updates

Store publishing and signed updates use the official `nsh` release commands
(documentation: `nsh.dev/docs/publish`, `/docs/app-updates`, `/docs/ota-updates`):

- `nsh package --target <ios|macos|android|linux|windows>` writes the store
  artifact (`.ipa`, `.pkg`, `.aab`, `.tar.gz`, `.msix`).
- `nsh publish <platform> <artifact>` uploads to App Store Connect, Google Play,
  Flathub or the Microsoft Store; configure listing metadata in `nsh.json`'s
  `"store"` object or a `store/` directory and keep credentials in CI secrets,
  never in the repository. `nsh publish status` / `nsh publish doctor` inspect
  a release.
- Self-updates use `nsh/updater` against the connected `atoll-server`'s
  `/updates/` directory (`~/.atoll/updates` by default): the signed
  `latest.json` + `latest.json.sig`, the OTA `.nshpkg` and the app archives
  are served from that one origin. `nsh.json` sets
  `"updater": { "source": "runtime", "allowHttp": true, "packages": { "source": "runtime", "allowHttp": true, … } }`,
  so the client passes the server's manifest URL at each check: OTA first
  (`checkForPackage`, `downloadPackage`, `restartToPackage`), then a
  whole-app update (`checkForUpdate`: desktop downloads and restarts,
  Android/iOS opens the archive URL from the same server).
- OTA TSX packages use `nsh keygen` / `nsh certify` / `nsh publish --key --cert`
  and `nsh update-manifest`; only enable after the client/server RPC protocol
  compatibility is versioned.

#### Self-hosted feed on `atoll-server`

`atoll-server` serves the files in its home's `updates/` folder (default
`~/.atoll/updates`; `<home>/updates` with `--home` / `ATOLL_SERVER_HOME`) at
`/updates/<file>` — no auth, `no-cache`, flat file names only. The client derives
the manifest URL from the connected server (`<server>/updates/latest.json`), so
`nsh.json` sets `"source": "runtime"` and `"allowHttp": true` under `updater` and
`updater.packages` (plain HTTP is accepted only on the manifest's own origin).

`scripts/fetch-updates.py` (Python 3, stdlib only) does the whole sync:

```sh
python3 scripts/fetch-updates.py                      # latest release to ~/.atoll/updates
python3 scripts/fetch-updates.py --version 0.1.60 --dest /srv/atoll/updates
python3 scripts/fetch-updates.py --platform android   # Android + OTA package + notes
```

It resolves the GitHub release, downloads `Atoll-<version>-update-feed.tar.gz`
(the signed `latest.json` + `latest.json.sig` written by `nsh update-manifest`
without `--base-url`, so every URL in the manifest is relative to the manifest and
resolves on the server; patches named by `package.deltas` are included too), reads
the manifest and downloads every file it names into `updates/`. Files are verified against the manifest's size/SHA-256 — or GitHub's
release asset digest/size where the manifest has none, such as the
`platforms.android` link — staged under a temporary name, and renamed into place.
`latest.json.sig` and `latest.json` are written last, so a client never reads a
manifest whose files are not in place yet. The script is idempotent: verified files
are skipped; `--force` re-downloads, `--platform` limits which platform entries are
fetched (the manifest still lists the others). `GITHUB_TOKEN` / `GH_TOKEN` raises
API rate limits or reaches private repositories.

The files in `updates/`:

- `latest.json`, `latest.json.sig` — the relative-URL manifest and its signature
  (never copy the GitHub release's top-level `latest.json`: that one points at
  `https://github.com/.../releases/download/<tag>/...`)
- `Atoll-<version>.nshpkg` — signed OTA package of the workbench code (used on
  every platform; `restartToPackage` switches to it at once, iOS/Android included;
  runtimes before NSH 0.12 run it from the next start on phones)
- `Atoll-<version>.from-<build>-<id>.nshpatch` — patch from an earlier OTA
  package (`nsh update-manifest --previous-package`), so apps already running
  one download only what changed and rebuild the new package locally
- `Atoll-<version>-android.apk` — the Android app build the manifest's
  `platforms.android` link opens in the browser when a new app build is needed
- `Atoll-<version>-linux-x86_64.tar.gz`,
  `Atoll-<version>-macos-aarch64.zip`,
  `Atoll-<version>-windows-x86_64.zip` — desktop app builds for whole-app updates
- `notes.<tag>.md` — only for languages the manifest lists notes in

No server restart or client change is needed. The next update check of a connected
client fetches `latest.json` and its signature: OTA runs first (`checkForPackage` →
`downloadPackage` → `restartToPackage`, or the next start on older phone runtimes), then whole-app updates
(`checkForUpdate`: desktop downloads with progress and calls `installAndRestart`;
Android/iOS opens the archive URL).

By hand, the same placement is:

```sh
V=0.1.60
mkdir -p ~/.atoll/updates
tar -xzf "Atoll-${V}-update-feed.tar.gz" -C ~/.atoll/updates
gh release download "v${V}" --repo huiqiangyang/Atoll --dir ~/.atoll/updates \
  --pattern "Atoll-${V}.nshpkg" \
  --pattern "Atoll-${V}-android.apk" \
  --pattern "Atoll-${V}-linux-x86_64.tar.gz" \
  --pattern "Atoll-${V}-macos-aarch64.zip" \
  --pattern "Atoll-${V}-windows-x86_64.zip"
```

The Android job copies `nsh-ui/android-debug.keystore` to
`$HOME/.android/debug.keystore` before `nsh package` so every CI build is signed by
the same key and can install over the previous release.

Release builds should set `build` (and usually `version`) in `nsh.json`, or
override with `--build` / `--app-version` from CI. The desktop package carries
`atoll-server`, so publish server and client builds together.

`.github/workflows/release.yml` packages the web site and bundled desktop apps
for Linux, macOS and Windows on `v*` tags or manual dispatch, uploading each as
an artifact. Store signing/notarization and `nsh publish` credentials belong in
repository secrets and can be added to that workflow when a release channel is
chosen.

## Visual parity

The shell follows the original Islands layout and token metrics rather than an
approximation:

- 40 px title bar with the project widget (20 px avatar + name + chevron), the
  branch widget and the 30 × 30 Settings tool
- 40 px tool-window stripes with the compact left group (Project, Terminal,
  Problems, Git) and the right Agents button, 10 px apart
- 240 × 830 project island, 10 px radius, 6 px island gap; 40 px header and
  24 px tree rows with the original 4/8 px padding and 5 px radius
- three tool-window slots like IDEA's grid: left 240 px, bottom 280 px under
  the editor, right 300 px; left/right islands run the full height, the bottom
  island spans the editor column, with 6 px gaps and stripe buttons toggling
  each slot; the left stripe keeps the IDE grouping: Project on top, a spacer,
  then Terminal/Problems/Git bottom-aligned (Agents on the right)
- 10 px editor island at x=286, 40 px tab strip, 28 px tabs, `#233558` selected
  tab, 26 px breadcrumbs, 56 px tab-actions trailing area
- 30 px status bar on the frame, 13 px UI type, 6 px island radius/gaps exactly
  as `tokens.css`
- Inter and JetBrains Mono webfonts, and the original JetBrains `expui` /
  `atoll` icons imported as nsh SVG image assets (web and native)

## What works today

- WebSocket RPC client: `hello`/`ready`, `invoke`/`response`, streaming
  channels (search, terminal), `event` dispatch, reconnect, error kinds
- Workbench shell: title bar, activity bar/stripes, project island, status bar,
  notices, tab-actions trailing area
- Project tree from `fs_read_dir`: directories expand on demand, ignored and
  excluded entries filtered, refresh on `fsChanged`
- **Search**: Search Everywhere (double Shift) mixes actions, files and index
  symbols; Go to File, Recent Files, Find in Files (streaming), Find Action,
  Go to Class, Go to Symbol and Go to Line. Replace in Files (Ctrl+Shift+R)
  supports include/exclude masks, regex, case, whole words and preserve-case,
  with streaming progress and a summary. Choosing a file or symbol opens it
  and reveals its line; actions run in place.
- **IDEA keymap**: Save / Save All, Settings (`Ctrl+Alt+S`), New File
  (`Alt+Insert`), Close (`Ctrl+W` / `Ctrl+F4` / `Alt+W`; on macOS `⌘W` /
  `⌘F4` / `⌥W`), Commit (`Ctrl+K`), Push
  (`Ctrl+Shift+K`), Project/Git/Terminal/Problems
  (`Alt+1/7/9/F12/6`), Hide All Tool Windows (`Ctrl+Shift+F12`) and New Agent
  Task (`Ctrl+Alt+A`), Go to Declaration (`Ctrl+B`), Show Context Actions
  (`Alt+Enter`), Rename Symbol (`Shift+F6`), Reformat Code (`Ctrl+Alt+L`),
  Optimize Imports (`Ctrl+Alt+O`) and Find Usages (`Alt+F7`). While the editor
  has the focus: Duplicate (`Ctrl+D`), Delete Line (`Ctrl+Y`), Comment (`Ctrl+/`),
  Expand/Shrink Selection (`Ctrl+W` / `Ctrl+Shift+W`; on macOS `⌥↑` / `⌥↓`), Move Line
  (`Alt+Shift+Up/Down`), Next/Previous Occurrence (`Alt+J` / `Alt+Shift+J`).
  The Settings › Keymap page switches the preset between Auto, macOS and
  Windows/Linux; both labels and real bindings follow it (⌘ on macOS, Ctrl on
  Windows/Linux), and the choice is saved per device
- **Split editors**: Split Right / Split Down follow IDEA and clone the current
  tab into a new group, so the same file can be viewed twice; every group has
  its own tab strip and active tab, with a 2 px accent showing the focused one.
  The tab context menu adds Split, Move to Right/Left Split, Open in Opposite
  Group and Close; the Project tree adds Open in Right Split. `Split and Move
  Right/Down`, `Move to Opposite Group`, `Open in Opposite Group` and
  `Goto Next/Previous Splitter` live in Find Action. Closing a duplicated tab
  leaves the other group's copy open; Unsplit merges the groups and keeps the
  focused tab. The divider is draggable.
- Three-slot tool windows: left (Project/Git), bottom (Terminal/Problems, plus
  Git History opened from the Git tool window) and right (Agents), toggled from
  the stripes and closable from their headers. Git History is not a second
  stripe entry
- **Themes**: Settings › Appearance switches Islands Dark and Islands Light.
  Both palettes come from the original `tokens.css`; `T` is a proxy over the
  active theme, so surfaces, editor colors, diffs, VCS colors and monochrome
  icons update immediately. The choice is saved per device.
- **Resizable tool windows**: drag the 6 px island divider to resize the left,
  right or bottom island; a hover/drag accent marks the hit area. Sizes clamp
  to keep an editor (left 180–min(480, 32% width), right 220–min(600, 32%),
  bottom 120–560), double-click a divider restores the IDE default
  (240/300/280), and sizes persist per device through nsh `Storage`. Hidden
  panels keep their size.
- **Docking**: drag a tool-window header onto the left, right or bottom drop
  zone. The tool moves
  between slots, its stripe button follows, an emptied slot hides, and the new
  slot opens with the tool active. Slots, the active tool and slot visibility
  persist via nsh `Storage`; the Terminal replays its PTY stream after a move
  or hide so its screen survives. The left stripe keeps Git in IDEA's VCS group
  at the bottom; the Git panel's History icon opens the bottom log.
- **Mobile shell**: below 760 px the three-island workbench becomes a phone
  layout with bottom Agents / Files / Git tabs and a pushed-screen stack.
  Files has a search entry, collapsible recent files, 48 px tree rows and a full-screen
  viewer; Git has a branch card, touch-sized changes, stash actions, a commit
  bottom sheet, mobile History with a filter sheet and 62 px commit rows, diff
  and commit workspaces; Agents has status-grouped
  cards, search, conversation and New Task. Top and bottom safe areas are
  respected, while desktop above the breakpoint keeps the existing grid.
  Settings stays a desktop surface; the phone layout deliberately omits its
  entry and shortcut.
- **Native window chrome**: Windows/Linux builds get minimize/maximize/close
  buttons (macOS keeps its traffic lights; the web hides them), the title bar
  is a drag region, and frameless edges/corners resize the window via
  `desktop={{ windowResize }}`. Window placement persistence is still open.
- Terminal tool window: a real PTY on the server with input, resize, output,
  kill/restart, and the screen kept while the bottom panel is hidden or another
  tool window is shown
- VCS: branch / ahead / behind in the status bar, changed files coloured in the
  project tree, refreshed after saves and filesystem events
- **Code intelligence**: LSP diagnostics in the editor and the Problems panel
  (grouped by file, counts, click to reveal); LSP completion (typed and
  trigger characters), hover cards, and go-to-definition via F12 / Ctrl-click.
  Diagnostics are re-requested after a project load, and the Problems panel
  follows the editor's live document set.
- **Agent-first welcome**: an empty editor is a start screen for agent work,
  not a list of file shortcuts: New Agent Task, recent sessions with status and
  provider, and Open File / Search Everywhere as secondary actions. Opening a
  project from the no-project Welcome dialog goes straight to the New Agent
  Task page, so the first thing a fresh workspace offers is a task for an agent.
- **Plugins**: Settings › Plugins has Installed and Marketplace tabs. Installed
  plugins show status, capabilities, contributions and source; they can be
  enabled/disabled, reloaded, rolled back and uninstalled. Marketplace entries
  download through the host, preview capabilities and consent, then install;
  the bundled official catalog is available as local packages. Live plugin
  `commands` contributions join Find Action and run with the current editor
  context. Declarative plugin views render in the Plugin Views tool window
  (tree/list/form/table/HTML), custom editors open matching files as plugin tabs,
  plugin themes apply from the details page, and plugin status-bar items refresh
  in the status bar. Plugin `menus` appear in project-tree and editor-tab
  context menus, `keymaps` bind where the platform allows them, and runtime
  `consentRequested` opens a permission dialog. Plugin runtime events drive
  status, theme, task and view messages. Plugins execute on the
  atoll-server host in the project's Wasm runtime.
- **Status-bar progress**: foreground server work reports in the status bar
  with a title, detail, determinate or indeterminate bar, percent, task count
  and Cancel instead of a toast: Save, Open Project, Git commit/fetch/pull/push
  and history rewrites, Code Actions, Rename, Reformat, Optimize Imports, Find
  Usages and tool install/uninstall/restart. Finished tasks show a short result
  (`Pushed`, `Saved …`, `Formatted 3 lines`) and fade; failures stay red longer.
  The status-bar history button and Find Action › Task Center open a persistent
  task list with running/done/failed states, details, expandable logs, Cancel
  for running work and Clear for finished history. The short fade only affects
  the status bar, not this list.
- **Language Servers management**: Settings › Languages lists every language
  server, formatter, debugger, plugin and CLI from `tools_list`, grouped by
  kind and searchable, with Installed / On PATH / Custom / Missing status,
  executable, version, languages and manual install hints. Missing tools install
  through `tools_install` with streamed lines, download progress, cancel and an
  expandable log; installed tools restart or uninstall through
  `lsp_restart_named` / `tools_uninstall`. The first file opened for a language
  whose server is missing prompts once with Install / Later; manual-only tools
  link to the Language Servers page. Tools live on the atoll-server host,
  not the client.
- **Code actions and refactoring**: Alt+Enter (or Mod+.) opens a grouped Code
  Actions menu with quick fixes and refactors, disabled reasons and the
  server's preferred entry; applying an action goes through
  `lsp_apply_code_action`, so lazy edits and commands resolve on the host.
  Rename Symbol (Shift+F6) uses `lsp_prepare_rename` for the current name and
  `lsp_rename` for the edit; single-file edits apply directly, while multi-file
  or structural edits open a preview with the files, change counts and an
  incomplete-search warning. Reformat Code (Mod+Alt+L) formats the selection
  or whole file through `lsp_format` as one local undo step; Optimize Imports
  (Mod+Alt+O) applies the server's `source.organizeImports` action. Find Usages
  (Alt+F7) streams `lsp_references` into the bottom Usages tool window while
  the server indexes, with file groups, line/column rows, a partial-results
  note and click-to-reveal. Cmd+W closes the menu, dialogs and Usages window
  before the editor tab.
- **Git tool window**: one merged Commit + Git surface with staged/unstaged
  sections and icon actions, per-file stage/unstage/discard, diff, amend,
  commit, commit & push, commit options (sign-off, hooks, author), stash,
  conflicts, and a single History icon that opens the bottom log. Branch
  switching, creation, merge, fetch, pull and the branch manager live in the
  title-bar branch widget. Staged changes are committed from the index, so a partially
  staged file keeps its unstaged edits out. Commit rows in History open full
  message/branches/changed files.
- **Git changes layout**: the title-bar branch widget shows the branch and
  ahead/behind counts; its popup has a search field, grouped Sync actions
  (Update Project, Fetch, Push) and Branch actions (New Branch, Merge Branch,
  Manage Branches), then the local branch list with the current branch checked.
  The Git panel starts with Changes, with one History icon and Refresh in that
  header; staged/unstaged headers carry icon-only Stage all / Unstage all, and
  per-file Stage / Unstage / Discard icons have hover tooltips. Stash all is an archive icon in the Stashes
  header; the footer keeps Commit / Commit & Push as text and Push as an icon,
  so the file list gets the vertical space. Discard still confirms; stash rows
  offer Apply / Pop / Drop; conflict rows keep text actions because the words
  are clearer than icons. Git writes that change the tree close stale
  documents and refresh the tree, VCS colors, diagnostics and stash list.
- **Agents**: the Agents tool window lists ACP coding-agent sessions by state
  (needs input, failed, running, ready, archived) with search, unread/attention
  markers, rename/archive/delete, and a New Agent Task page (provider, local vs
  worktree, first message). A session opens as an editor tab with the Markdown
  conversation, tool output, plans, questions and permission cards; the
  composer sends, steers while running, stops, and keeps a per-session draft.
  Installable registry providers are offered from the New Task page. Session
  tabs and agent-tab close/save behavior are kept separate from document tabs.
- **Git history depth**: bottom log filters by message, author, branch, date
  preset and path; a dynamic lane graph rail; file history from project-tree
  actions; the bottom Git History is the commit list/graph, and selecting a
  commit opens a main-window commit workspace: the parent ↔ commit diff uses
  the main area, and a bottom strip holds changed files on the left and commit
  information on the right. The strip height, the files/info split and the diff
  panes all have draggable separators; ‹ File / File › navigates changed files. No modal, and the details never squeeze the diff.
- **Annotate with Git Blame**: per-line commit/author/date/summary/source. Commit rows have a
  right-click menu: Copy Hash, Cherry-pick, Revert, Create Branch Here, Create
  Tag Here and Reset Current Branch (soft/mixed/hard).
- **Diff review**: click a changed file in the Git tool window to open its staged
  and working-tree diff in the editor island. Inline and side-by-side use the
  same aligned row renderer: old/new line numbers, green/red line backgrounds,
  intra-line change highlights and hunk headers. Files with both staged and
  unstaged edits get a section switch; staging is whole-file (`vcs_stage`),
  there is no separate hunk rail. The draggable center divider adjusts pane
  widths.
- **File operations**: rename and delete from each project-tree row's actions
  menu; New File / New Folder from the same menu; dirty editors block a
  rename/delete with an explicit notice; open tabs follow renamed files and
  closed deleted ones. External disk conflicts surface a notice and keep the
  buffer; full reload remains for a later slice.
- New File / New Folder from the project tool window header
- **Settings**: the title-bar gear or `Ctrl+,` opens a non-modal workbench
  surface with Appearance / Editor / Languages / Plugins / Terminal / Keymap /
  About, Global or Project scope, and Apply / OK / Cancel. It leaves the status
  bar, its progress indicator and the Task Center visible, so plugin/tool
  installs keep reporting while Settings is open, and the editor/tree beside it
  stay usable. Editor font family, size, line height, tab size, soft wrap,
  whitespace and spaces-vs-tabs; terminal font, size and editor-font inheritance
  are written through `settings_set` and applied live. An edited draft asks
  before closing or switching scope; keymap editing is read-only for now.
  Settings persist in the host.
- Tabs: open, switch, close, dirty marker; closing a dirty tab asks
  Save / Discard / Cancel. Hidden bottom tool windows are unmounted (the
  Terminal process and stream stay alive), so their controls are not left in
  the keyboard/screen-reader tree.
- Switching projects is blocked while editors are dirty (save or close them
  first), and a reconnect to the same project keeps the open editors
- Editor: nsh `Editor` with the file's language, line numbers, soft wrap off,
  folding, indent guides, save
- Shortcuts: `mod+s` save, `mod+o` open project, `mod+w` close tab
- Editing loop: full-document diff → `doc_edit(baseVersion, changes)` with a
  serialized per-document queue; `doc_save` waits for the queue, then saves
- Status: project, Git flag, line/column, language, encoding, line ending,
  connection state

## Not migrated yet

These are the next slices, roughly in dependency order:

1. **Auth + trust**: token login for `atoll-server --web`; a real trust prompt
   instead of auto-trust.
2. **External reload**: the `docDiskConflict` notice is in; the Keep / Reload
   dialog and applying `docPatched` are still open.
3. **VCS depth**: editable three-way merge, line-level staging, amend target,
   tags/remotes, parent-commit diff, remote picker and force-push confirmation;
   aligned inline/side-by-side diff, read-only merge view, blame, file
   history, stash, file-level conflict resolution, branch
   create/delete/rename/rebase/merge/fetch/pull, commit options, commit
   details, right-click commit actions and the filtered bottom Git history are
   in. The graph is a dynamic lane rail, not a full curved topology.
4. **Run / Debug / Database / HTTP client**: each is a tool
   window plus its command surface; none needs a new architecture.
5. **Layout profiles / window placement**: split editors, tool windows and
   draggable splitters are in; saving a layout per project and restoring native
   window bounds are still open.
6. **Settings depth, keymaps, multi-window, remote development, plugins**: the
   editor/terminal typography and theme switching are in; UI zoom, full keymap
   editing and the rest of the host settings tree are open.

## Layout

```
nsh-ui/
  App.tsx              desktop/mobile shell switch, title bar, stripes, status bar, dialogs
  mobile-shell.tsx     phone tabs, pushed screens and navigation state
  mobile-model.ts      shared phone view model over workbench/git/agent signals
  mobile-ui.tsx        shared mobile top bar, section header, search and empty states
  mobile-files.tsx     recent files + project tree
  mobile-git.tsx       branch card, touch changes, stashes and commit sheet
  mobile-history-controls.tsx  mobile History toolbar and filter sheet
  mobile-agents.tsx    grouped session cards
  actions.ts           unified action registry: Find Action, keymaps, Settings and plugins
  commands.ts          built-in workbench actions registered in actions.ts
  workbench.ts         state, document sync/save, project tree state, terminal,
                       Find Action palette, VCS status, boot
  editor.tsx           tabs, breadcrumbs, nsh Editor host, hover overlay
  agent.ts             agent sessions, subscriptions, conversations, actions
  agent-welcome.tsx    empty-editor agent entry and recent sessions
  agent-view.tsx       conversation, Markdown entries, composer, New Task page
  markdown.ts          small block parser for agent replies
  editor-lsp.ts        completion / hover / definition mapping to lsp_* RPC
  lsp.ts               diagnostics store, Problems data, lsp_resend handshake
  lsp-refactor.tsx     code actions menu, rename dialog/preview, format, optimize imports
  usages.ts            streaming Find Usages request and result state
  package.sh           native packaging; optional --bundle-server
  bundled-server.ts    start/supervise a bundled atoll-server
  progress.ts          foreground task store, persistent history and cancellable handles
  progress-indicator.tsx  status-bar task label, bar, percent and cancel
  task-center.tsx      persistent recent-task list, log view, cancel and clear
  plugins.ts           plugin inventory, install/consent flow, marketplace, runtime events
  plugin-points.ts     generic contribution kernel: typed items, when clauses, reconciliation, dispose
  plugin-contributions.ts  built-in projections: commands/keymaps into the action registry,
                       menus, views, custom editors, themes
  plugins-settings.tsx Settings › Plugins installed/marketplace pages
  plugins-custom.tsx   plugin custom-editor tabs
  plugin-consent.tsx   runtime plugin permission grant dialog
  panels/PluginViewPanel.tsx  declarative plugin views and HTML web views
  plugin-status-bar.tsx plugin status-bar items and their menus
  lsp-tools.ts         tools_list / install / uninstall state, missing-server detection
  language-servers-settings.tsx  Settings › Languages inventory and install flow
  language-server-prompt.tsx     first-use missing language server prompt
  panels/UsagesPanel.tsx  grouped usages list, click to reveal
  project-tree.tsx     tree, row actions, rename/delete dialogs
  file-ops.ts          fs_rename/fs_delete, tab bookkeeping, external events
  git.ts               stage/commit/push, stash, branches, conflicts, log and blame state
  diff.ts              staged/working text pairs, sections, merge state
  diff-view.tsx        diff toolbar, section switch, binary notice
  merge-view.tsx       read-only three-way conflict view
  blame-dialog.tsx     Git blame dialog
  diff-rows.tsx        shared row renderer: line numbers, highlights, divider
  diff-model.ts        line LCS, paired rows, hunk headers, intra-line ranges
  diff-controls.tsx    shared Inline / Side-by-side segmented control
  commit-diff-pane.tsx    parent ↔ commit diff in the commit workspace
  commit-workspace.tsx    diff + bottom changed-files/commit-info strip
  commit-view-state.ts    commit workspace open state
  settings.ts          host settings subset → editor/terminal signals
  settings-dialog.tsx  non-modal settings surface (scope, forms, apply/discard)
  panels.tsx           slot shell + tool content routing
  tools.ts             tool identity, slots, docking, active/hidden state
  dock-zones.tsx       left/right/bottom drop targets
  layout.ts            resizable panel sizes, clamps and persistence
  resize-handle.tsx    the island-gap divider (drag, reset, cursor)
  window-chrome.tsx    native minimize/maximize/close + resize edges
  branch-widget.tsx    title-bar branch widget + searchable grouped branch popup
  replace.ts           Replace in Files state and replace_in_files request
  replace-dialog.tsx   Find / replace / masks / Replace All
  panels/              Git (with commit form), Problems, Git History, Agents
  terminal-panel.tsx   PTY terminal view
  ui.tsx               shared icons, buttons, avatars, panel chrome
  file-icons.ts        file-extension icon map
  rpc.ts               WebSocket RPC client (protocol subset)
  types.ts             the IPC shapes used by this slice
  theme.ts             Islands Dark/Light tokens; reactive T proxy + metrics
  dev/mock-server.mjs  Bun dev backend (no Rust)
  nsh.json             app id ai.l0ng.atoll.nsh, dark appearance
```
