#!/usr/bin/env bash
# Fast local build for the Linux server bundle.
#
# Dependency crates (for example dashmap) ship their own rust-toolchain.toml;
# rustup would otherwise try to download those old toolchains mid-build and can
# stall forever on a slow network. Pin the workspace toolchain here instead.
set -euo pipefail

ROOT="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd)"
TARGET="${TARGET:-x86_64-unknown-linux-musl}"
PROFILE="${PROFILE:-fast}"
TOOLCHAIN="${RUSTUP_TOOLCHAIN:-1.100.1-x86_64-unknown-linux-gnu}"

export RUSTUP_TOOLCHAIN="$TOOLCHAIN"
export CARGO_TARGET_DIR="${CARGO_TARGET_DIR:-$HOME/.cache/atoll-target}"
export CARGO_BUILD_JOBS="${CARGO_BUILD_JOBS:-$(nproc)}"
# Reuse compiler output across clean target directories when sccache is present.
if command -v sccache >/dev/null 2>&1; then
  export RUSTC_WRAPPER="${RUSTC_WRAPPER:-sccache}"
fi

cd "$ROOT"
started=$(date +%s)
cargo build --profile "$PROFILE" --target "$TARGET" -p ide-host --bin atoll-server "$@"
elapsed=$(( $(date +%s) - started ))

# `cargo` in this environment is a cache wrapper and may place the linked
# binary under its own target root instead of $CARGO_TARGET_DIR. Find the
# newest artifact in either location and copy it to a stable path.
bin=""
for root in "${CARGO_TARGET_DIR}" "$HOME/.cargo/targets"; do
  [ -d "$root" ] || continue
  found=$(find "$root" -type f \( -name atoll-server -o -name atoll_server \) -printf '%T@ %p\n' 2>/dev/null | sort -nr | head -1 | cut -d' ' -f2-)
  [ -n "$found" ] && { bin="$found"; break; }
done
mkdir -p "$ROOT/out"
if [ -n "$bin" ]; then
  install -m755 "$bin" "$ROOT/out/atoll-server"
  printf 'server: %s (built in %ss)\n' "$ROOT/out/atoll-server" "$elapsed"
else
  printf 'build finished in %ss, but no atoll-server artifact was found\n' "$elapsed" >&2
  exit 1
fi
