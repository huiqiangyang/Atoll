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
exec cargo build --profile "$PROFILE" --target "$TARGET" -p ide-host --bin atoll-server "$@"
