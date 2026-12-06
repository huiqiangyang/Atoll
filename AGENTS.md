# Atoll / Atoll — contributor guide

Atoll is the nsh workbench in `nsh-ui/`, talking to the Rust `atoll-server`
in `crates/`. The original React + Tauri desktop app has been removed; do not
reintroduce React, Tauri, CodeMirror or generated `src/bindings.ts` code into
the client.

## Layout

- `nsh-ui/` — the Atoll client: `App.tsx` shell, `workbench.ts` state/RPC,
  `editor.tsx` + `editor-lsp.ts` editor and LSP, `git.ts`/`diff-*` VCS,
  `agent*.tsx` sessions, `settings*`, `plugins*`, `panels/`, `mobile-*`,
  `theme.ts`. `nsh-ui/README.md` is the detailed client map.
- `crates/ide-*` — backend domains. Depend on `ide-core` for shared types; never
  reach into another crate's internals.
- `crates/ide-host` — the `atoll-server` binary and its WebSocket RPC
  (`/api/ws`, protocol v4), the local web plugin host, and `openidea-plugin`
  templates.
- `crates/ide-command` — command macros used by `ide-host`; backend tests may
  still mention the removed Tauri adapters.
- `languages/<id>.toml` — language definitions (detection, comments, LSP, DAP).
- `wit/`, `plugins/`, `sdk/` — plugin interface, bundled/sample plugins and SDK.
- `java/` — JDT LS extensions and the patched Lombok agent.
- `fixtures/` — sample projects per language used by backend tests and manual
  checks.

## Run

```sh
export PATH="$PATH:$HOME/.nsh/bin"
cargo build -p ide-host --bin atoll-server
bash nsh-ui/build.sh
./target/debug/atoll-server --web --no-auth --host 0.0.0.0 --port 8090 \
  --project /path/to/project --web-dir nsh-ui/dist
```

Open `http://<host>:8090/`. The client can also run with a mock backend:
`bun nsh-ui/dev/mock-server.mjs`.

Native packages:

```sh
nsh-ui/package.sh --target macos                 # client only (default)
nsh-ui/package.sh --target macos --bundle-server  # client + local server
```

A bundled server is copied beside the app; `nsh-ui/bundled-server.ts` starts it
on a random loopback port. Without a bundle the client keeps the LAN fallback.
The server binary must match the target OS/architecture.

## Verify

```sh
nsh check nsh-ui/App.tsx
bash nsh-ui/build.sh
cargo check -p ide-host --bin atoll-server
cargo test --workspace
```

When changing UI, use the real server and Playwright against the built dist;
check for console/page errors and inspect the result. For LSP behavior, install
the language server through Settings › Languages and test with a real project.

## Conventions

- Workbench state lives in signals in `nsh-ui/workbench.ts`; tool windows and
  mobile shells consume it rather than duplicating state.
- **Icons over words.** A user action is an icon button with an
  `accessibilityLabel`; do not use a text button for it. Text is for values,
  names and status, not for controls. Reuse `IconButton`, `Icon`, `Menu`,
  `MenuItem` and `Choice` before adding a one-off control.
- **Reuse our own components.** Reuse `DiffRows`, `Splitter`, `IconButton`,
  `ProgressIndicator`, `ToggleSwitch`, `AgentRow`, `Choice` and the shared
  dialogs; do not add parallel implementations of an existing control.
- Long server work reports through `progress.ts`, not success toasts.
- Do not add entries for unimplemented features.
- Keep `nsh check` clean and run the real backend for behavior changes.
