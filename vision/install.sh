#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
tool=.framecook-tools
uv venv --allow-existing --python 3.12 "$tool"
uv pip install --python "$tool/bin/python" 'opencv-python-headless==5.1.0.95' 'numpy==2.5.5'
model="$tool/yunet.onnx"
tmp=$(mktemp "$tool/yunet-XXXXXX")
trap 'rm -f "$tmp"' EXIT
if [[ $# -eq 1 ]]; then
  cp -- "$1" "$tmp"
else
  curl -fsSL --retry 2 https://media.githubusercontent.com/media/opencv/opencv_zoo/main/models/face_detection_yunet/face_detection_yunet_2023mar.onnx -o "$tmp"
fi
echo "8f2383e4dd3cfbb4553ea8718107fc0423210dc964f9f4280604804ed2552fa4  $tmp" | sha256sum -c -
mv "$tmp" "$model"
