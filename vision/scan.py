"""Sample faces in bounded memory. Return box coordinates, never frames."""
import json
from pathlib import Path
import re
import subprocess
import sys
import tempfile

import cv2
import numpy as np

cv2.setNumThreads(1)
FPS = 5


def scan(path, start, stop, width, height):
    model = Path(__file__).resolve().parents[1] / ".framecook-tools/yunet.onnx"
    scale = 416 / max(width, height)
    w, h = (max(32, round(n * scale / 2) * 2) for n in (width, height))
    detector = cv2.FaceDetectorYN.create(str(model), "", (w, h), 0.75, 0.3, 500)
    args = [
        "ffmpeg", "-nostdin", "-nostats", "-hide_banner", "-threads", "2",
        "-filter_threads", "1", "-protocol_whitelist", "file",
        "-format_whitelist", "mov,matroska,webm", "-ss", str(start / 1e6),
        "-t", str((stop - start) / 1e6), "-i", path,
        "-map", "0:v:0", "-vf", f"scale={w}:{h},scdet=threshold=7,fps={FPS}",
        "-pix_fmt", "bgr24", "-threads", "1", "-f", "rawvideo", "pipe:1",
        "-map", "0:a:0?", "-map", "0:v:0", "-c:v", "copy",
        "-af", "silencedetect=noise=-36dB:d=0.45", "-f", "null", "-",
    ]
    samples = []
    with tempfile.TemporaryFile() as log:
        with subprocess.Popen(args, stdout=subprocess.PIPE, stderr=log) as ff:
            while data := ff.stdout.read(w * h * 3):
                image = np.frombuffer(data, np.uint8).reshape(h, w, 3)
                _, faces = detector.detect(image)
                boxes = []
                if faces is not None:
                    for x, y, bw, bh, *_ in faces:
                        if bw >= 10 and bh >= h * 0.065:
                            boxes.append([round(float(v), 5) for v in
                                          ((x + bw / 2) / w, bw / w, y / h, bh / h)])
                samples.append(boxes)
        if ff.returncode or not samples:
            raise RuntimeError("No video samples")
        log.seek(0)
        lines = log.read().decode(errors="replace")
    def times(filter_name, label):
        pattern = rf"^\[Parsed_{filter_name}_\d+ @ [^\]]+\] .*?{label}: ([\d.]+)"
        return [start + round(float(x) * 1e6) for x in re.findall(pattern, lines, re.M)]

    return dict(samples=samples, step=1_000_000 // FPS,
                cuts=times("scdet", r"lavfi\.scd\.time"),
                pauses=list(zip(times("silencedetect", "silence_start"),
                                times("silencedetect", "silence_end"))))


if __name__ == "__main__":
    print(json.dumps(scan(sys.argv[1], *map(int, sys.argv[2:]))))
