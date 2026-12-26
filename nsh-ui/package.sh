#!/usr/bin/env bash
# Package Atoll for a native target or the web.
#
# Default: client only, as before.
#   bash nsh-ui/package.sh --target macos
#
# Bundle an atoll-server beside the desktop client (same host platform):
#   bash nsh-ui/package.sh --target macos --bundle-server
#   bash nsh-ui/package.sh --target linux --bundle-server --server-bin target/release/atoll-server
#
# Mobile clients talk to a configured atoll-server over the network:
#   bash nsh-ui/package.sh --target android --format apk
#   bash nsh-ui/package.sh --target android --format aab --keystore release.jks --key-alias upload
#   bash nsh-ui/package.sh --target ios --sign "Apple Distribution: …" --profile AppStore.mobileprovision
#
# The bundled server is copied into:
#   macOS   Atoll.app/Contents/Resources/atoll-server
#   Linux   Atoll/atoll-server
#   Windows Atoll/atoll-server.exe
# together with a minimal server-web/index.html, because atoll-server --web
# requires a readable web directory even though the native client only uses its
# WebSocket API.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"
export PATH="$PATH:$HOME/.nsh/bin:$HOME/.cargo/bin"
if ! command -v nsh >/dev/null 2>&1; then
  echo "nsh CLI not found in PATH (expected ~/.nsh/bin/nsh)" >&2
  exit 1
fi

TARGET=""
OUT="nsh-ui/out"
BUNDLE=0
SERVER_BIN=""
SIGN=""
NAME="Atoll"
ID="ai.l0ng.atoll.nsh"
ICON="nsh-ui/icon-1024.png"
FORMAT=""
ARCH=""
ABI=""
KEYSTORE=""
KEY_ALIAS=""
KEYSTORE_PASSWORD=""
APP_VERSION=""
BUILD=""
ASSET_URL=""
PROFILES=()

usage() {
  sed -n '2,22p' "$0" | sed 's/^# \{0,1\}//'
  cat <<'USAGE'
Options:
  --target <macos|linux|windows|web|android|ios|ios-simulator>
                                      Target (default: this host)
  --out <dir>                         Output directory (default: nsh-ui/out)
  --bundle-server                     Copy atoll-server into a desktop package
  --server-bin <path>                 Server binary (default: target/release/atoll-server)
  --sign <identity>                   Signing identity for macOS / iOS
  --profile <file>                    Provisioning profile for iOS / macOS (repeatable)
  --format <apk|aab|pkg|msix>         Android APK or AAB, macOS PKG, Windows MSIX
  --arch <arm64|x86_64|universal>     macOS architecture
  --abi <abi>                         Android ABI (e.g. arm64-v8a)
  --keystore <file>                   Android release keystore
  --key-alias <alias>                 Android keystore key alias
  --keystore-password <password>      Android keystore password (prefer NSH_KEYSTORE_PASSWORD)
  --app-version <version>             Override nsh.json version
  --build <number>                    Override nsh.json build number
  --asset-url <url>                   Web: CDN URL the site's files are served from
  --name <name>                       Display name (default: Atoll)
  --id <id>                           Bundle id (default: ai.l0ng.atoll.nsh)
  --icon <png>                        Icon (default: nsh-ui/icon-1024.png)
  -h, --help
USAGE
}

while [[ $# -gt 0 ]]; do
  case "$1" in
    --target) TARGET="${2:-}"; shift 2 ;;
    --out) OUT="${2:-}"; shift 2 ;;
    --bundle-server) BUNDLE=1; shift ;;
    --server-bin) SERVER_BIN="${2:-}"; BUNDLE=1; shift 2 ;;
    --sign) SIGN="${2:-}"; shift 2 ;;
    --profile) PROFILES+=("${2:-}"); shift 2 ;;
    --format) FORMAT="${2:-}"; shift 2 ;;
    --arch) ARCH="${2:-}"; shift 2 ;;
    --abi) ABI="${2:-}"; shift 2 ;;
    --keystore) KEYSTORE="${2:-}"; shift 2 ;;
    --key-alias) KEY_ALIAS="${2:-}"; shift 2 ;;
    --keystore-password) KEYSTORE_PASSWORD="${2:-}"; shift 2 ;;
    --app-version) APP_VERSION="${2:-}"; shift 2 ;;
    --build) BUILD="${2:-}"; shift 2 ;;
    --asset-url) ASSET_URL="${2:-}"; shift 2 ;;
    --name) NAME="${2:-}"; shift 2 ;;
    --id) ID="${2:-}"; shift 2 ;;
    --icon) ICON="${2:-}"; shift 2 ;;
    -h|--help) usage; exit 0 ;;
    *) echo "unknown option: $1" >&2; usage >&2; exit 2 ;;
  esac
done

if [[ -z "$TARGET" ]]; then
  case "$(uname -s)" in
    Darwin) TARGET=macos ;;
    Linux) TARGET=linux ;;
    MINGW*|MSYS*|CYGWIN*) TARGET=windows ;;
    *) echo "cannot infer target; pass --target" >&2; exit 2 ;;
  esac
fi

case "$TARGET" in
  macos|linux|windows|web|android|ios|ios-simulator) ;;
  *) echo "unsupported target: $TARGET" >&2; exit 2 ;;
esac

if [[ "$BUNDLE" == 1 ]]; then
  case "$TARGET" in
    macos|linux|windows) ;;
    *) echo "--bundle-server supports macos, linux and windows only (not $TARGET)" >&2; exit 2 ;;
  esac
  if [[ "$FORMAT" == "pkg" || "$FORMAT" == "msix" ]]; then
    echo "--bundle-server cannot add atoll-server to a --format $FORMAT package; package the server separately" >&2
    exit 2
  fi
fi

if [[ -n "$FORMAT" ]]; then
  case "$TARGET:$FORMAT" in
    android:apk|android:aab|macos:pkg|windows:msix) ;;
    *) echo "--format $FORMAT is not valid for --target $TARGET" >&2; exit 2 ;;
  esac
fi

if [[ "$TARGET" == "macos" && "$BUNDLE" == 1 && "$ARCH" == "universal" ]]; then
  echo "note: --bundle-server copies the host-built atoll-server; --arch universal only covers the client" >&2
fi

echo "→ packaging $NAME for $TARGET (bundle-server=$BUNDLE)"
ARGS=(nsh-ui/App.tsx --target "$TARGET" --out "$OUT" --name "$NAME" --id "$ID" --icon "$ICON")
if [[ -n "$SIGN" ]]; then ARGS+=(--sign "$SIGN"); fi
if [[ ${#PROFILES[@]} -gt 0 ]]; then
  for profile in "${PROFILES[@]}"; do ARGS+=(--profile "$profile"); done
fi
if [[ -n "$FORMAT" ]]; then ARGS+=(--format "$FORMAT"); fi
if [[ -n "$ARCH" ]]; then ARGS+=(--arch "$ARCH"); fi
if [[ -n "$ABI" ]]; then ARGS+=(--abi "$ABI"); fi
if [[ -n "$KEYSTORE" ]]; then ARGS+=(--keystore "$KEYSTORE"); fi
if [[ -n "$KEY_ALIAS" ]]; then ARGS+=(--key-alias "$KEY_ALIAS"); fi
if [[ -n "$KEYSTORE_PASSWORD" ]]; then ARGS+=(--keystore-password "$KEYSTORE_PASSWORD"); fi
if [[ -n "$APP_VERSION" ]]; then ARGS+=(--app-version "$APP_VERSION"); fi
if [[ -n "$BUILD" ]]; then ARGS+=(--build "$BUILD"); fi
if [[ -n "$ASSET_URL" ]]; then ARGS+=(--asset-url "$ASSET_URL"); fi

nsh package "${ARGS[@]}"

if [[ "$BUNDLE" == 0 ]]; then
  echo "✓ package ready in $OUT ($TARGET, server not bundled)"
  exit 0
fi

case "$TARGET" in
  windows) EXE_SUFFIX=".exe" ;;
  *) EXE_SUFFIX="" ;;
esac
if [[ -z "$SERVER_BIN" ]]; then
  SERVER_BIN="$ROOT/target/release/atoll-server$EXE_SUFFIX"
fi
if [[ ! -f "$SERVER_BIN" ]]; then
  echo "server binary not found: $SERVER_BIN" >&2
  echo "building it on this host…"
  cargo build --release --bin atoll-server
fi
if [[ ! -f "$SERVER_BIN" ]]; then
  echo "server binary not found after cargo build: $SERVER_BIN" >&2
  exit 3
fi

case "$TARGET" in
  macos)
    APP="$OUT/$NAME.app"
    RES="$APP/Contents/Resources"
    SERVER_DEST="$RES/atoll-server"
    WEB_DEST="$RES/server-web"
    ;;
  linux)
    APP="$OUT/$NAME"
    SERVER_DEST="$APP/atoll-server"
    WEB_DEST="$APP/server-web"
    ;;
  windows)
    APP="$OUT/$NAME"
    SERVER_DEST="$APP/atoll-server.exe"
    WEB_DEST="$APP/server-web"
    ;;
  *)
    echo "unsupported bundled target: $TARGET" >&2
    exit 2
    ;;
esac

if [[ ! -d "$APP" ]]; then
  echo "package output not found: $APP" >&2
  exit 3
fi

mkdir -p "$WEB_DEST"
cp "$SERVER_BIN" "$SERVER_DEST"
chmod +x "$SERVER_DEST"
# The official plugin catalog is read from the server's `plugins/` folder.
# Ship only what the host loads at run time: leave out Cargo build dirs,
# node_modules, web sources and source maps (which are often present in a
# developer checkout and can add tens of megabytes to the package).
if [[ -d "$ROOT/plugins/official" ]]; then
  plugins_dest="$(dirname "$SERVER_DEST")/plugins/official"
  mkdir -p "$(dirname "$plugins_dest")"
  rm -rf "$plugins_dest"
  mkdir -p "$plugins_dest"
  (
    cd "$ROOT/plugins/official"
    tar -cf - \
      --exclude='target' --exclude='*/target' \
      --exclude='node_modules' --exclude='*/node_modules' \
      --exclude='web-src' --exclude='*/web-src' \
      --exclude='*.sources' --exclude='*/web.sources' \
      --exclude='.gitignore' --exclude='*/.gitignore' \
      --exclude='Cargo.toml' --exclude='*/Cargo.toml' \
      --exclude='Cargo.lock' --exclude='*/Cargo.lock' \
      --exclude='src' --exclude='*/src' \
      .
  ) | tar -C "$plugins_dest" -xf -
fi
cat > "$WEB_DEST/index.html" <<'HTML'
<!doctype html><meta charset="utf-8"><title>Atoll Server</title>
HTML

if [[ "$TARGET" == "macos" ]]; then
  # Copying the server invalidates the package's signature; sign the nested
  # executable and the app again. Ad hoc is enough for local use; for
  # distribution pass --sign "Developer ID Application: …".
  if [[ -n "$SIGN" ]]; then
    codesign --force --deep --options runtime --timestamp --sign "$SIGN" "$APP"
  else
    codesign --force --deep --sign - "$APP"
  fi
fi

if [[ "$TARGET" == "linux" && -f "$OUT/$NAME.tar.gz" ]]; then
  rm -f "$OUT/$NAME.tar.gz"
  tar -C "$OUT" -czf "$OUT/$NAME.tar.gz" "$NAME"
fi

if [[ "$TARGET" == "windows" ]]; then
  # `nsh package` wrote `$NAME.zip` and `$NAME-setup.exe` before the server was
  # copied into `$NAME/`; rebuild both so the portable zip and the installer
  # carry the bundled server (and bundled official plugins) too.
  if [[ -f "$OUT/$NAME.zip" ]]; then
    rm -f "$OUT/$NAME.zip"
    if command -v zip >/dev/null 2>&1; then
      (cd "$OUT" && zip -qr "$NAME.zip" "$NAME")
    elif command -v python3 >/dev/null 2>&1; then
      python3 - "$OUT" "$NAME" <<'PY'
import os, sys, zipfile
out, name = sys.argv[1], sys.argv[2]
with zipfile.ZipFile(os.path.join(out, name + ".zip"), "w", zipfile.ZIP_DEFLATED) as archive:
    for base, dirs, files in os.walk(os.path.join(out, name)):
        dirs.sort()
        archive.writestr(os.path.relpath(base, out).replace(os.sep, "/") + "/", b"")
        for file in sorted(files):
            full = os.path.join(base, file)
            archive.write(full, os.path.relpath(full, out).replace(os.sep, "/"))
PY
    else
      echo "note: zip/python3 not found; $OUT/$NAME.zip predates the bundled server" >&2
    fi
  fi
  # Recompile the Inno Setup script (`Source: "Atoll\*"; recursesubdirs`) when
  # ISCC is installed; otherwise the setup exe from `nsh package` predates the
  # bundled server.
  if [[ -f "$OUT/$NAME.iss" ]]; then
    iscc=""
    for candidate in ISCC.exe iscc.exe iscc; do
      if command -v "$candidate" >/dev/null 2>&1; then iscc="$(command -v "$candidate")"; break; fi
    done
    if [[ -z "$iscc" ]]; then
      for candidate in \
        "/c/Program Files (x86)/Inno Setup 6/ISCC.exe" \
        "/c/Program Files/Inno Setup 6/ISCC.exe" \
        "${LOCALAPPDATA:-$HOME/AppData/Local}/Programs/Inno Setup 6/ISCC.exe"; do
        if [[ -f "$candidate" ]]; then iscc="$candidate"; break; fi
      done
    fi
    if [[ -n "$iscc" ]]; then
      out_win="$OUT"
      script_win="$OUT/$NAME.iss"
      if command -v cygpath >/dev/null 2>&1; then
        out_win="$(cygpath -w "$OUT")"
        script_win="$(cygpath -w "$OUT/$NAME.iss")"
      fi
      MSYS2_ARG_CONV_EXCL='*' MSYS_NO_PATHCONV=1 "$iscc" /Q "/O$out_win" "$script_win"
    else
      echo "note: Inno Setup (ISCC.exe) not found; $OUT/$NAME-setup.exe predates the bundled server" >&2
      echo "      install Inno Setup 6 or ship the directory $APP" >&2
    fi
  fi
fi

echo "✓ bundled package ready: $APP"
echo "  server: $SERVER_DEST"
