// Dev-only backend for the nsh workbench.
//
// It speaks the same WebSocket RPC subset as `atoll-server --web` and serves
// `../dist`, so the UI can be developed without a full Rust build:
//
//   bun nsh-ui/dev/mock-server.mjs
//   open http://127.0.0.1:8090/
//
// PROJECT selects the folder the tree opens (default: this nsh-ui folder).
// Edits stay in memory; doc_save does not write to disk.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const DIST = path.resolve(here, "../dist");
const PROJECT = path.resolve(process.env.PROJECT || path.resolve(here, ".."));
const PORT = Number(process.env.PORT || 8090);

const docs = new Map();
let nextDoc = 1;
let nextVersion = 1;

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript",
  ".css": "text/css",
  ".wasm": "application/wasm",
  ".bin": "application/octet-stream",
  ".json": "application/json",
  ".webmanifest": "application/manifest+json",
  ".png": "image/png",
  ".svg": "image/svg+xml",
  ".woff2": "font/woff2",
};

const LANGUAGES = {
  ts: "typescript",
  tsx: "tsx",
  js: "javascript",
  jsx: "jsx",
  mjs: "javascript",
  cjs: "javascript",
  json: "json",
  rs: "rust",
  py: "python",
  go: "go",
  java: "java",
  kt: "kotlin",
  md: "markdown",
  css: "css",
  html: "html",
  yaml: "yaml",
  yml: "yaml",
  toml: "toml",
};

function projectInfo() {
  return {
    trusted: true,
    root: PROJECT,
    name: path.basename(PROJECT),
    displayName: path.basename(PROJECT),
    isGit: fs.existsSync(path.join(PROJECT, ".git")),
  };
}

function readDir(dir) {
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  return entries
    .filter((entry) => entry.name !== "node_modules" && entry.name !== "target")
    .map((entry) => {
      const full = path.join(dir, entry.name);
      let stat;
      try {
        stat = fs.statSync(full);
      } catch {
        stat = { size: 0, mtimeMs: 0 };
      }
      return {
        name: entry.name,
        path: full,
        kind: entry.isDirectory() ? "dir" : entry.isSymbolicLink() ? "symlink" : "file",
        size: stat.size,
        mtimeMs: stat.mtimeMs,
        ignored: false,
        excluded: false,
        hidden: entry.name.startsWith("."),
        targetKind: null,
      };
    });
}

function languageOf(file) {
  const ext = path.extname(file).slice(1).toLowerCase();
  return LANGUAGES[ext] ?? "";
}

function invoke(cmd, args) {
  switch (cmd) {
    case "window_take_launch":
      return { project: PROJECT, files: [] };
    case "window_complete_launch":
      return null;
    case "project_trust_set":
    case "project_trust_add_location":
      return null;
    case "open_project":
    case "project_current":
      return projectInfo();
    case "fs_read_dir":
      return readDir(args.path);
    case "doc_open": {
      const text = fs.readFileSync(args.path, "utf8");
      const doc = {
        id: nextDoc++,
        path: args.path,
        text,
        version: nextVersion++,
        language: languageOf(args.path),
        encoding: "UTF-8",
        hasBom: false,
        lineEnding: "LF",
        readOnly: false,
        dirty: false,
      };
      docs.set(doc.id, doc);
      return { ...doc };
    }
    case "doc_edit": {
      const doc = docs.get(args.doc);
      if (!doc) throw new Error("unknown document");
      if (doc.version !== args.baseVersion) throw new Error("stale document version");
      for (const change of args.changes?.changes ?? []) {
        doc.text = doc.text.slice(0, change.from) + change.insert + doc.text.slice(change.to);
      }
      doc.version = nextVersion++;
      doc.dirty = true;
      return doc.version;
    }
    case "doc_save": {
      const doc = docs.get(args.doc);
      if (doc) doc.dirty = false;
      return null;
    }
    case "doc_close":
      docs.delete(args.doc);
      return null;
    default:
      throw new Error(`mock: unsupported command ${cmd}`);
  }
}

function serveStatic(url) {
  let filePath = decodeURIComponent(url.pathname);
  if (filePath === "/") filePath = "/index.html";
  const full = path.join(DIST, filePath);
  const file = Bun.file(full);
  if (!full.startsWith(DIST) || !fs.existsSync(full)) {
    return new Response(Bun.file(path.join(DIST, "index.html")), {
      headers: { "content-type": MIME[".html"] },
    });
  }
  return new Response(file, {
    headers: { "content-type": MIME[path.extname(full)] ?? file.type ?? "application/octet-stream" },
  });
}

const server = Bun.serve({
  port: PORT,
  hostname: "0.0.0.0",
  fetch(request, server) {
    const url = new URL(request.url);
    if (url.pathname === "/api/ws") {
      if (server.upgrade(request)) return undefined;
      return new Response("websocket upgrade failed", { status: 400 });
    }
    return serveStatic(url);
  },
  websocket: {
    open() {},
    message(socket, raw) {
      let message;
      try {
        message = JSON.parse(String(raw));
      } catch {
        return;
      }
      if (message.type === "ping") {
        socket.send(JSON.stringify({ type: "pong" }));
        return;
      }
      if (message.type === "hello") {
        socket.send(
          JSON.stringify({
            type: "ready",
            window: "main",
            instance: "mock",
            server: { version: "mock", protocol: 4, os: "linux", arch: "x64", home: "/root" },
          }),
        );
        return;
      }
      if (message.type !== "invoke") return;
      try {
        const data = invoke(message.cmd, message.args ?? {});
        console.log(`invoke ${message.cmd}`);
        socket.send(JSON.stringify({ type: "response", id: message.id, ok: true, data }));
      } catch (error) {
        console.error(`invoke ${message.cmd}: ${error}`);
        socket.send(
          JSON.stringify({
            type: "response",
            id: message.id,
            ok: false,
            error: { kind: "io", message: String(error?.message ?? error) },
          }),
        );
      }
    },
    close() {},
  },
});

console.log(`mock atoll-server on http://127.0.0.1:${PORT} (project ${PROJECT})`);
