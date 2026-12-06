#!/usr/bin/env bash
# Build the nsh workbench into nsh-ui/dist, flattened for --web-dir.
set -euo pipefail
cd "$(dirname "$0")/.."

if ! command -v nsh >/dev/null 2>&1; then
  echo "error: nsh CLI not found in PATH" >&2
  exit 1
fi

rm -rf nsh-ui/dist
nsh package nsh-ui/App.tsx --target web --out nsh-ui/dist
# nsh writes <out>/<AppName>/; the server serves this directory as the site root.
cp -a nsh-ui/dist/Atoll/. nsh-ui/dist/
rm -rf nsh-ui/dist/Atoll
# Inter / JetBrains Mono webfonts (icons are imported as nsh image assets).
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
