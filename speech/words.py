"""Transcribe a bounded audio excerpt locally. Emit source microseconds."""
import json
from pathlib import Path
import subprocess
import sys

import vosk


def words(path, start, end):
    if start < 0 or not 0 < end - start <= 122_000_000:
        raise ValueError("Invalid range")
    audio = subprocess.check_output([
        "ffmpeg", "-v", "error", "-nostdin", "-protocol_whitelist", "file",
        "-format_whitelist", "mov,matroska,webm", "-ss", str(start / 1e6),
        "-i", path, "-t", str((end - start) / 1e6), "-vn", "-ac", "1",
        "-ar", "16000", "-f", "s16le", "pipe:1",
    ], timeout=90)
    vosk.SetLogLevel(-1)
    folder = Path(__file__).resolve().parents[1] / ".framecook-tools/vosk-model-small-es-0.42"
    model = vosk.Model(str(folder))
    decoder = vosk.KaldiRecognizer(model, 16000)
    decoder.SetWords(True)
    result = []
    for offset in range(0, len(audio), 8000):
        if decoder.AcceptWaveform(audio[offset:offset + 8000]):
            result.extend(json.loads(decoder.Result()).get("result", []))
    result.extend(json.loads(decoder.FinalResult()).get("result", []))
    return [dict(text=w["word"], start=start + round(w["start"] * 1e6),
                 end=start + round(w["end"] * 1e6), confidence=w["conf"]) for w in result]


if __name__ == "__main__":
    print(json.dumps(words(sys.argv[1], int(sys.argv[2]), int(sys.argv[3]))))
