#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
tool=.framecook-tools
uv venv --allow-existing --python 3.12 "$tool"
uv pip install --python "$tool/bin/python" vosk==0.3.45
tmp=$(mktemp "$tool/es-XXXXXX")
trap 'rm -f "$tmp"' EXIT
if [[ $# -eq 1 ]]; then
  cp -- "$1" "$tmp"
else
  curl -fsSL --retry 2 https://alphacephei.com/vosk/models/vosk-model-small-es-0.42.zip -o "$tmp"
fi
echo "09b239888f633ef2f0b4e09736e3d9936acfd810bc65d53fad45261762c6511f  $tmp" | sha256sum -c -
"$tool/bin/python" -I -m zipfile -e "$tmp" "$tool"
