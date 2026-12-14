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
    frame_motion = []
    prev_gray = None
    with tempfile.TemporaryFile() as log:
        with subprocess.Popen(args, stdout=subprocess.PIPE, stderr=log) as ff:
            while data := ff.stdout.read(w * h * 3):
                image = np.frombuffer(data, np.uint8).reshape(h, w, 3)
                gray = cv2.cvtColor(image, cv2.COLOR_BGR2GRAY)
                global_motion = 0.0 if prev_gray is None else float(np.mean(cv2.absdiff(gray, prev_gray)))
                frame_motion.append(round(global_motion, 3))
                _, faces = detector.detect(image)
                boxes = []
                if faces is not None:
                    for x, y, bw, bh, *_ in faces:
                        if bw >= 10 and bh >= h * 0.065:
                            motion = 0.0
                            expr = 0.0
                            if prev_gray is not None:
                                y1 = max(0, min(h - 1, int(y + bh * 0.55)))
                                y2 = max(y1 + 1, min(h, int(y + bh * 0.97)))
                                x1 = max(0, min(w - 1, int(x + bw * 0.18)))
                                x2 = max(x1 + 1, min(w, int(x + bw * 0.82)))
                                if y2 - y1 >= 4 and x2 - x1 >= 4:
                                    roi = gray[y1:y2, x1:x2]
                                    prev_roi = prev_gray[y1:y2, x1:x2]
                                    motion = float(np.mean(cv2.absdiff(roi, prev_roi)))
                                ey1 = max(0, min(h - 1, int(y + bh * 0.10)))
                                ey2 = max(ey1 + 1, min(h, int(y + bh * 0.58)))
                                ex1 = max(0, min(w - 1, int(x + bw * 0.12)))
                                ex2 = max(ex1 + 1, min(w, int(x + bw * 0.88)))
                                if ey2 - ey1 >= 4 and ex2 - ex1 >= 4:
                                    eroi = gray[ey1:ey2, ex1:ex2]
                                    prev_eroi = prev_gray[ey1:ey2, ex1:ex2]
                                    expr = float(np.mean(cv2.absdiff(eroi, prev_eroi)))
                            boxes.append([
                                round(float((x + bw / 2) / w), 5),
                                round(float(bw / w), 5),
                                round(float(y / h), 5),
                                round(float(bh / h), 5),
                                round(motion, 3),
                                round(expr, 3),
                            ])
                prev_gray = gray
                samples.append(boxes)
        if ff.returncode or not samples:
            raise RuntimeError("No video samples")
        log.seek(0)
        lines = log.read().decode(errors="replace")
    def times(filter_name, label):
        pattern = rf"^\[Parsed_{filter_name}_\d+ @ [^\]]+\] .*?{label}: ([\d.]+)"
        return [start + round(float(x) * 1e6) for x in re.findall(pattern, lines, re.M)]

    return dict(samples=samples, frameMotion=frame_motion, step=1_000_000 // FPS,
                cuts=times("scdet", r"lavfi\.scd\.time"),
                pauses=list(zip(times("silencedetect", "silence_start"),
                                times("silencedetect", "silence_end"))))


if __name__ == "__main__":
    print(json.dumps(scan(sys.argv[1], *map(int, sys.argv[2:]))))
