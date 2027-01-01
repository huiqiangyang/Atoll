<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="nsh-ui/icon-1024.png">
    <img src="nsh-ui/icon-1024.png" alt="Atoll" height="56">
  </picture>
</p>

<p align="center">
  An IDE workbench built on Native Shell (nsh).
</p>

<p align="center">
  English · <a href="README.zh-CN.md">简体中文</a> · <a href="README.tr.md">Türkçe</a>
</p>

Atoll pairs a Rust backend with an nsh TSX workbench:

- **Backend (`crates/`, binary `atoll-server`)** — projects and workspaces, file search,
  LSP, DAP, VCS/Git, terminals, build and run, language services, the plugin host,
  and optional domains such as HTTP, databases, Docker, SSH/remote, JVM tooling and
  coding-agent sessions.
- **Client (`nsh-ui/`)** — the active workbench, built with nsh's native editor,
  window shell and renderer. It talks to `atoll-server --web` over WebSocket RPC
  (`/api/ws`, protocol v4).

The original React + Tauri desktop client has been removed. The same nsh client
builds for the web, macOS, Windows and Linux, with a mobile layout for narrow screens.

## Status

Atoll is under active development. The nsh workbench and the Rust server run from
source today; release artifacts are produced by `.github/workflows/release.yml` on
`v*` tags or manual dispatch. The plugin API is still a preview.

`atoll-server --web` can put token authentication in front of its own HTML login page,
but the nsh workbench does not implement that login screen yet. Local development
therefore runs the server with `--no-auth`.

## What is in the workbench

- **Layout** — dockable tool windows (Project, Git, Terminal, Problems, History,
  Agents, Usages, Call Hierarchy, Plugin Views), draggable dividers, editor tabs and
  splits, and a compact mobile shell.
- **Editor and code insight** — nsh's native editor with syntax highlighting from 97
  language definitions in `languages/`, in-file and across-files find/replace,
  Go to File, Search Everywhere, breadcrumbs, problems, and LSP features such as
  completion, hover, diagnostics, definitions, implementations, usages, call
  hierarchy, rename, formatting and optimize imports.
- **Git** — staging, commit options (sign-off, hooks, author), push, branch
  management, commit history graph, blame, stash, working-tree and commit diffs,
  and conflict resolution.
- **Agent sessions** — start tasks with installed coding agents (ACP), work in the
  local checkout or a new worktree, and steer, queue or stop running sessions.
- **Plugins** — sandboxed WebAssembly components (`wasm32-wasip2`) plus declarative
  themes, icon themes, languages and views. Manage them from Settings › Plugins, or
  start one with `atoll-plugin new`.
- **Java tooling** — JDT LS extensions, JUnit runner, JVM inspect, JDBC bridge,
  Kotlin bridge, Java build/usages bundles and a patched Lombok agent under `java/`.

Some backend crates are not yet exposed in the nsh client.

## Architecture

```
nsh TSX client (web or native, nsh-ui/)
        │  JSON over WebSocket: hello / invoke / response / event
        ▼
atoll-server --web  ──►  ide-host (Rust, crates/)
        │                  projects, search, VCS, LSP, DAP, terminals, plugins, ...
        └─ serves the built client from --web-dir, so page and socket share an origin
```

A native package can bundle `atoll-server` beside the app and start it on a random
loopback port; a client-only package or the web build connects to a configured
`atoll-server`.

## Repository layout

| Path | Contents |
| --- | --- |
| `crates/` | Rust backend: `ide-host` (`atoll-server` and `atoll-plugin` binaries) and domain crates (`ide-lsp`, `ide-vcs`, `ide-terminal`, `ide-plugin`, `ide-db`, `ide-web`, `ide-agent`, ...) |
| `nsh-ui/` | Active nsh TSX client, build/package scripts, mock server; see [`nsh-ui/README.md`](nsh-ui/README.md) |
| `languages/` | Language definitions (detection, comments, LSP, DAP) |
| `plugins/`, `sdk/`, `wit/` | Official and sample plugins, Rust plugin SDK, and the `atoll:plugin@1.0` WIT world |
| `java/` | Java tooling bundles and the patched Lombok agent |
| `fixtures/` | Sample projects used by tests and manual checks |
| `generators/` | Code and asset generators |

## Build and run

Requirements:

- Rust 1.100+ (the pinned toolchain is in `rust-toolchain.toml`)
- [nsh](https://nsh.dev) CLI 0.12+ for the client (`export PATH="$PATH:$HOME/.nsh/bin"`)
- Bun only for the mock backend; pnpm only when rebuilding a plugin's `web-src/`

```sh
# 1. Build the backend
cargo build -p ide-host --bin atoll-server

# 2. Build the nsh client
bash nsh-ui/build.sh

# 3. Serve the client and RPC from the same origin
./target/debug/atoll-server --web --no-auth --host 0.0.0.0 --port 8090 \
  --project /path/to/project --web-dir nsh-ui/dist
```

Open `http://127.0.0.1:8090/`. `--no-auth` is for local development only.
`--project` is auto-trusted; opening another path from the dialog trusts it before
loading.

To work on the UI without compiling Rust, run the mock backend (edits stay in memory):

```sh
bun nsh-ui/dev/mock-server.mjs      # PROJECT=/some/folder selects the root
```

## Packaging and releases

`nsh-ui/package.sh` wraps `nsh package` for the nsh client:

```sh
# Client only (default) or with a local atoll-server bundled beside it
bash nsh-ui/package.sh --target macos --out nsh-ui/out-macos
bash nsh-ui/package.sh --target macos --bundle-server \
  --server-bin target/release/atoll-server

# Other targets and store formats
bash nsh-ui/package.sh --target linux --bundle-server
bash nsh-ui/package.sh --target windows --bundle-server
bash nsh-ui/package.sh --target web --asset-url https://cdn.example.com/atoll
bash nsh-ui/package.sh --target android --format apk
bash nsh-ui/package.sh --target android --format aab --keystore release.jks --key-alias upload
bash nsh-ui/package.sh --target macos --format pkg --sign "Apple Distribution: ..."
bash nsh-ui/package.sh --target windows --format msix
```

`--bundle-server` supports desktop directory/archive packages for macOS, Linux and
Windows; `pkg` and `msix` packages carry the server separately. The bundled binary
must match the target OS and architecture. See [`nsh-ui/README.md`](nsh-ui/README.md)
for all flags, signing, store publishing and update notes.

`.github/workflows/release.yml` builds the web site and bundled desktop packages for
Linux, macOS and Windows on `v*` tags or manual dispatch, uploads them as workflow
artifacts, and on tags creates a GitHub Release with the artifacts.

### Self-hosted updates

Native clients check for updates on the `atoll-server` they are connected to.
`atoll-server` serves the files in its home's `updates/` folder — default
`~/.atoll/updates`, or `<home>/updates` with `--home` / `ATOLL_SERVER_HOME` — at
`/updates/<file>` (no auth, like the web assets). The client passes
`<server>/updates/latest.json` to `nsh/updater` (`nsh.json` opts into a feed chosen
at run time: `"updater": { "source": "runtime", "allowHttp": true, "packages": { "source": "runtime", "allowHttp": true, … } }`),
so updates work over a LAN or an HTTPS proxy without the client reaching GitHub.

For each release, the script in this repository fetches and places everything:

```sh
python3 scripts/fetch-updates.py                      # latest release into ~/.atoll/updates
python3 scripts/fetch-updates.py --version 0.1.60     # a specific release
python3 scripts/fetch-updates.py --dest /srv/atoll/updates
python3 scripts/fetch-updates.py --platform android   # Android + OTA package + notes only
```

The script finds the release on GitHub, downloads `Atoll-<version>-update-feed.tar.gz`,
reads its relative-URL manifest and downloads every file the manifest names into the
server's `updates/` folder, verifying each against the manifest's size and SHA-256 (or
GitHub's release asset digest where the manifest has none, such as the Android link).
Files are staged and renamed into place; `latest.json.sig` and `latest.json` are
written last. It is idempotent (already verified files are skipped; `--force`
re-downloads) and needs only Python 3. Set `GITHUB_TOKEN` / `GH_TOKEN` for higher
API rate limits or private repositories; `--platform` limits which platform entries
are fetched (the manifest still lists the others).

What ends up in the server's `updates/` folder:

- `latest.json`, `latest.json.sig` — the signed manifest with **relative** URLs, so
  the manifest, the OTA package and the archives are served from the same server
  origin
- `Atoll-<version>.nshpkg` — OTA update of the workbench code (all platforms)
- `Atoll-<version>.from-<build>-<id>.nshpatch` — patch from a recent OTA package,
  so an app already running that build downloads only the diff
- `Atoll-<version>-android.apk` — Android app build (opened in the browser when a
  new app build is needed)
- `Atoll-<version>-linux-x86_64.tar.gz`, `Atoll-<version>-macos-aarch64.zip`,
  `Atoll-<version>-windows-x86_64.zip` — desktop app builds
- `notes.<tag>.md` if the manifest carries localized notes

Nothing needs restarting: the files are read per request. Connected clients
discover the release on their next update check — the OTA `.nshpkg` downloads and
restarts into the new workbench on every platform (on runtimes before NSH 0.12,
Android and iOS run it from the next start), desktop whole-app updates download and
restart, and Android opens the APK URL from the server.

To place the files by hand instead:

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

Do not copy the release's top-level `latest.json` / `latest.json.sig`: those pin
absolute GitHub URLs for the default GitHub feed. The `-update-feed.tar.gz` archive
is the relative-URL pair for a self-hosted server.

## Plugins

Plugins are WebAssembly components built for `wasm32-wasip2`. A `plugin.toml`
manifest declares capabilities and UI contributions; declarative themes, icon themes
and languages need no code. The host runs them sandboxed and exposes the
`atoll:plugin@1.0` world from `wit/`.

```sh
# Create a new plugin from the bundled templates
cargo build -p ide-host --bin atoll-plugin
./target/debug/atoll-plugin new my-plugin

# Rebuild bundled plugin components after SDK or WIT changes
bash plugins/build.sh
```

See the [official plugins](plugins/official), the Rust SDK in
[`sdk/rust/atoll-plugin`](sdk/rust/atoll-plugin) and
[`plugins/README.md`](plugins/README.md). The plugin API is a preview and may change.

## Checks

```sh
export PATH="$PATH:$HOME/.nsh/bin"

nsh check nsh-ui/App.tsx
nsh test nsh-ui
bash nsh-ui/build.sh

cargo check -p ide-host --bin atoll-server
cargo test --workspace
```

When changing the UI, run the real server against the built `nsh-ui/dist` and check
the result in a browser, including console/page errors. For LSP behavior, install the
language server through Settings › Languages and test against a real project.
