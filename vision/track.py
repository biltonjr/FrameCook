"""Track one normalized target box in bounded memory with confidence and cut awareness."""
import json
import re
import subprocess
import sys
import tempfile

import cv2
import numpy as np

cv2.setNumThreads(1)
FPS = 5
STEP_US = 1_000_000 // FPS
MATCH_THRESHOLD = 0.58


def patch_hist(bgr):
    hist = cv2.calcHist([bgr], [0, 1, 2], None, [8, 8, 8], [0, 256, 0, 256, 0, 256])
    cv2.normalize(hist, hist)
    return hist.flatten()


def score_candidate(cand_bgr, tpl_bgr, tpl_hist, textured):
    if cand_bgr.shape != tpl_bgr.shape or cand_bgr.size == 0:
        return 0.0
    diff = float(np.mean(np.abs(cand_bgr.astype(np.float32) - tpl_bgr.astype(np.float32)))) / 255.0
    color_sim = max(0.0, 1.0 - diff * 2.1)
    hist_sim = max(0.0, float(cv2.compareHist(patch_hist(cand_bgr), tpl_hist, cv2.HISTCMP_CORREL)))
    if textured:
        res = cv2.matchTemplate(
            cv2.cvtColor(cand_bgr, cv2.COLOR_BGR2GRAY),
            cv2.cvtColor(tpl_bgr, cv2.COLOR_BGR2GRAY),
            cv2.TM_CCOEFF_NORMED,
        )
        ncc = max(0.0, float(res[0, 0]))
        return round(float(min(1.0, 0.40 * color_sim + 0.35 * hist_sim + 0.25 * ncc)), 4)
    return round(float(min(1.0, 0.55 * color_sim + 0.45 * hist_sim)), 4)


def track(path, start, stop, width, height, tx, ty, tw, th):
    scale = min(1.0, 480 / max(width, height))
    w, h = (max(32, round(n * scale / 2) * 2) for n in (width, height))
    bw = max(8, min(w - 2, round(tw * w)))
    bh = max(8, min(h - 2, round(th * h)))
    bx = max(0, min(w - bw, round(tx * w)))
    by = max(0, min(h - bh, round(ty * h)))

    args = [
        "ffmpeg", "-nostdin", "-nostats", "-hide_banner", "-threads", "2",
        "-filter_threads", "1", "-protocol_whitelist", "file",
        "-format_whitelist", "mov,matroska,webm", "-ss", str(start / 1e6),
        "-t", str((stop - start) / 1e6), "-i", path,
        "-map", "0:v:0", "-vf", f"scale={w}:{h},scdet=threshold=7,fps={FPS}",
        "-pix_fmt", "bgr24", "-threads", "1", "-f", "rawvideo", "pipe:1",
    ]
    samples = []
    tpl_bgr = None
    tpl_hist = None
    textured = False
    last_x, last_y = float(bx), float(by)
    vx, vy = 0.0, 0.0
    missed = 0

    with tempfile.TemporaryFile() as log:
        with subprocess.Popen(args, stdout=subprocess.PIPE, stderr=log) as ff:
            idx = 0
            while data := ff.stdout.read(w * h * 3):
                frame = np.frombuffer(data, np.uint8).reshape(h, w, 3)
                at = start + idx * STEP_US
                if tpl_bgr is None:
                    tpl_bgr = frame[by:by + bh, bx:bx + bw].copy()
                    tpl_hist = patch_hist(tpl_bgr)
                    textured = float(np.std(cv2.cvtColor(tpl_bgr, cv2.COLOR_BGR2GRAY))) > 8.0
                    samples.append(dict(
                        at=at,
                        box=[round(bx / w, 5), round(by / h, 5), round(bw / w, 5), round(bh / h, 5)],
                        confidence=1.0,
                        state="tracked",
                    ))
                    idx += 1
                    continue

                if missed == 0:
                    pred_x = last_x + vx * 0.65
                    pred_y = last_y + vy * 0.65
                    pad_x = max(bw * 1.8, w * 0.18)
                    pad_y = max(bh * 1.6, h * 0.16)
                    sx1 = max(0, int(pred_x - pad_x))
                    sy1 = max(0, int(pred_y - pad_y))
                    sx2 = min(w, int(pred_x + bw + pad_x))
                    sy2 = min(h, int(pred_y + bh + pad_y))
                else:
                    # Expand cleanly across the full frame while occluded to reacquire on exit.
                    sx1, sy1, sx2, sy2 = 0, 0, w, h

                roi = frame[sy1:sy2, sx1:sx2]
                if roi.shape[0] < bh or roi.shape[1] < bw:
                    sx1, sy1, sx2, sy2 = 0, 0, w, h
                    roi = frame

                res = cv2.matchTemplate(roi, tpl_bgr, cv2.TM_SQDIFF_NORMED)
                _, _, min_loc, _ = cv2.minMaxLoc(res)
                cx = sx1 + min_loc[0]
                cy = sy1 + min_loc[1]
                cand = frame[cy:cy + bh, cx:cx + bw]
                conf = score_candidate(cand, tpl_bgr, tpl_hist, textured)

                if conf >= MATCH_THRESHOLD:
                    if missed == 0:
                        vx = 0.5 * vx + 0.5 * (cx - last_x)
                        vy = 0.5 * vy + 0.5 * (cy - last_y)
                    else:
                        vx, vy = 0.0, 0.0
                    last_x, last_y = float(cx), float(cy)
                    missed = 0
                    samples.append(dict(
                        at=at,
                        box=[round(cx / w, 5), round(cy / h, 5), round(bw / w, 5), round(bh / h, 5)],
                        confidence=conf,
                        state="tracked",
                    ))
                else:
                    missed += 1
                    samples.append(dict(
                        at=at,
                        box=None,
                        confidence=conf,
                        state="occluded",
                    ))
                idx += 1

        if ff.returncode or not samples:
            raise RuntimeError("No video samples")
        log.seek(0)
        lines = log.read().decode(errors="replace")

    pattern = r"^\[Parsed_scdet_\d+ @ [^\]]+\] .*?lavfi\.scd\.time: ([\d.]+)"
    cuts = [start + round(float(x) * 1e6) for x in re.findall(pattern, lines, re.M)]
    first_cut = next((c for c in cuts if c > start + STEP_US // 2), None)
    if first_cut is not None:
        for s in samples:
            if s["at"] >= first_cut - STEP_US // 2:
                s["box"] = None
                s["confidence"] = 0.0
                s["state"] = "cut"

    return dict(step=STEP_US, cuts=cuts, samples=samples)


if __name__ == "__main__":
    p = sys.argv[1]
    start_us, stop_us, width, height = map(int, sys.argv[2:6])
    tx, ty, tw, th = map(float, sys.argv[6:10])
    print(json.dumps(track(p, start_us, stop_us, width, height, tx, ty, tw, th)))
