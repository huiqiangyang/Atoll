#!/usr/bin/env bash
# Build this checkout and publish it to the local Atoll deployment:
#   - web workbench -> nsh-ui/dist (served by atoll-server)
#   - atoll-server -> target/debug/atoll-server (restarted under pm2 when managed)
#   - signed OTA package + signed latest.json -> the local update feed
#     (~/.atoll/updates, served by atoll-server under /updates/)
#
# Env:
#   KEYS_DIR            default nsh-ui/keys (release/update secrets live here)
#   ATOLL_SERVER_HOME   default ~/.atoll; the update feed is <home>/updates
#   UPDATES_DIR         override the update feed directory
#   OTA_BUILD           build number for the OTA package (default: nsh.json build)
#   SKIP_WEB=1          reuse the current nsh-ui/dist
#   SKIP_SERVER=1       do not rebuild or restart atoll-server
#   SKIP_ANDROID=1      do not build the local Android APK
#   RESTART=0           do not restart the pm2 atoll-server service
set -euo pipefail
cd "$(dirname "$0")/.."
export PATH="$HOME/.nsh/bin:$HOME/.local/bin:$PATH"

ROOT="$PWD"
KEYS_DIR="${KEYS_DIR:-$ROOT/nsh-ui/keys}"
export RELEASE_KEY="${RELEASE_KEY:-$KEYS_DIR/release.secret}"
export RELEASE_CERT="${RELEASE_CERT:-$KEYS_DIR/release.cert}"
export UPDATE_KEY="${UPDATE_KEY:-$KEYS_DIR/update.secret}"
ATOLL_SERVER_HOME="${ATOLL_SERVER_HOME:-$HOME/.atoll}"
UPDATES_DIR="${UPDATES_DIR:-$ATOLL_SERVER_HOME/updates}"
ANDROID_OUT="$ROOT/.nsh/local-android"

VERSION="$(python3 -c 'import json;print(json.load(open("nsh-ui/nsh.json"))["version"])')"
BUILD="$(python3 -c 'import json;print(json.load(open("nsh-ui/nsh.json"))["build"])')"
OTA_BUILD="${OTA_BUILD:-$BUILD}"

if [ "${SKIP_SERVER:-0}" != "1" ]; then
  cargo build -p ide-host --bin atoll-server
fi

if [ "${SKIP_WEB:-0}" != "1" ]; then
  bash nsh-ui/build.sh
fi

if [ "${SKIP_ANDROID:-0}" != "1" ]; then
  if [ -z "${ANDROID_HOME:-}" ] && [ -z "${ANDROID_SDK_ROOT:-}" ] && [ -d /usr/lib/android-sdk ]; then
    export ANDROID_HOME=/usr/lib/android-sdk
  fi
  mkdir -p "$HOME/.android" "$UPDATES_DIR"
  # Same debug keystore as CI so local APKs install over earlier builds.
  cp -f nsh-ui/android-debug.keystore "$HOME/.android/debug.keystore"
  rm -rf "$ANDROID_OUT"
  bash nsh-ui/package.sh --target android --format apk --out "$ANDROID_OUT"
  apk="$(find "$ANDROID_OUT" -name '*.apk' -print -quit)"
  [ -n "$apk" ] || { echo "no .apk produced in $ANDROID_OUT" >&2; exit 1; }
  cp "$apk" "$UPDATES_DIR/Atoll-${VERSION}-android.apk"
fi

for var in RELEASE_KEY RELEASE_CERT UPDATE_KEY; do
  [ -s "${!var}" ] || { echo "$var missing/empty: ${!var}" >&2; exit 1; }
done
mkdir -p "$UPDATES_DIR"

PKG="$UPDATES_DIR/Atoll-${VERSION}.nshpkg"
nsh publish --key "$RELEASE_KEY" --cert "$RELEASE_CERT" --build "$OTA_BUILD" --out "$PKG" nsh-ui
nsh verify --root "$ROOT/nsh-ui/keys/root.pub" "$PKG"

previous=()
while IFS= read -r pkg; do
  [ -n "$pkg" ] && previous+=(--previous-package "$pkg")
done < <(find "$UPDATES_DIR" -maxdepth 1 -name 'Atoll-*.nshpkg' ! -name "$(basename "$PKG")" | sort -V | tail -n 3)

link_args=()
if [ -f "$UPDATES_DIR/Atoll-${VERSION}-android.apk" ]; then
  link_args+=(--link "android=Atoll-${VERSION}-android.apk")
fi

nsh update-manifest \
  --package "$PKG" \
  --key "$UPDATE_KEY" \
  --entry nsh-ui \
  --out "$UPDATES_DIR" \
  "${link_args[@]}" \
  "${previous[@]}"
[ -s "$UPDATES_DIR/latest.json" ] && [ -s "$UPDATES_DIR/latest.json.sig" ] || {
  echo "manifest not written in $UPDATES_DIR" >&2
  exit 1
}

if [ "${SKIP_SERVER:-0}" != "1" ] && [ "${RESTART:-1}" != "0" ]; then
  if command -v pm2 >/dev/null 2>&1 && pm2 describe atoll-server >/dev/null 2>&1; then
    pm2 restart atoll-server --update-env
  else
    echo "pm2 atoll-server not found; restart the service serving nsh-ui/dist manually" >&2
  fi
fi

echo "Local Atoll deployment updated: version ${VERSION}, build ${BUILD}, OTA build ${OTA_BUILD}"
echo "  web:     $ROOT/nsh-ui/dist"
echo "  feed:    $UPDATES_DIR"
echo "  manifest: $UPDATES_DIR/latest.json"
ls -lh "$PKG" "$UPDATES_DIR/latest.json" "$UPDATES_DIR/latest.json.sig"
