#!/usr/bin/env bash
# Build the nsh workbench into nsh-ui/dist, flattened for --web-dir.
#   bash nsh-ui/build.sh [--asset-url <CDN URL>]
set -euo pipefail
cd "$(dirname "$0")/.."

ASSET_URL="${NSH_ASSET_URL:-}"
while [[ $# -gt 0 ]]; do
  case "$1" in
    --asset-url) ASSET_URL="${2:-}"; shift 2 ;;
    -h|--help) sed -n '2,3p' "$0" | sed 's/^# \{0,1\}//'; exit 0 ;;
    *) echo "unknown option: $1" >&2; exit 2 ;;
  esac
done

if ! command -v nsh >/dev/null 2>&1; then
  echo "error: nsh CLI not found in PATH" >&2
  exit 1
fi

rm -rf nsh-ui/dist
if [[ -n "$ASSET_URL" ]]; then
  nsh package nsh-ui/App.tsx --target web --out nsh-ui/dist --asset-url "$ASSET_URL"
else
  nsh package nsh-ui/App.tsx --target web --out nsh-ui/dist
fi
# nsh writes <out>/<AppName>/; the server serves this directory as the site root.
cp -a nsh-ui/dist/Atoll/. nsh-ui/dist/
rm -rf nsh-ui/dist/Atoll
# Inter / JetBrains Mono webfonts (icons are imported as nsh image assets).
#
# The `html,body` rule below is only the pre-first-frame default: it names the
# bundled interface font because that is what the settings default to. From the
# first frame on, every text the workbench draws carries the family the font
# settings resolve to (`nsh-ui/fonts.ts`), so this never wins over a choice the
# person made.
mkdir -p nsh-ui/dist/assets/fonts
cp nsh-ui/assets/fonts/*.woff2 nsh-ui/dist/assets/fonts/
python3 - <<'PY'
p = "nsh-ui/dist/index.html"
html = open(p).read()
style = """<style>
@font-face{font-family:"Inter";src:url("/assets/fonts/inter.woff2") format("woff2");font-weight:100 900;font-style:normal;font-display:swap}
@font-face{font-family:"JetBrains Mono";src:url("/assets/fonts/jetbrains-mono.woff2") format("woff2");font-weight:100 900;font-style:normal;font-display:swap}
html,body{font-family:"Inter",system-ui,-apple-system,"Segoe UI",sans-serif}
</style>
"""
if "@font-face" not in html:
    html = html.replace("</head>", style + "</head>")
open(p, "w").write(html)
PY
echo "nsh-ui/dist ready"
