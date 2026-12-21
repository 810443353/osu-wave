"""Sample data for a fresh CI simulator only. Never packaged with Wave."""
from pathlib import Path
import hashlib
import json
import shutil
import sys
import wave
import math
from array import array

base = Path(sys.argv[1]) / "Library/Application Support/Wave"
base.mkdir(parents=True, exist_ok=True)
songs = []
for i, (title, artist) in enumerate([
    ("Northern Lights", "Signal"), ("Midnight Loop", "Luma"), ("星の海", "Aoi"),
    ("Snow", "Wave"), ("Cold Rain", "Iris"), ("Afterglow", "July"), ("Spring", "Wave"),
]):
    name = f"sample-{i}.wav"
    with wave.open(str(base / name), "wb") as track:
        track.setparams((1, 2, 8000, 0, "NONE", ""))
        # A low-level signal with distinct dynamics so screenshots exercise PCM analysis.
        tone = array("h", (round(480 * math.sin(2 * math.pi * (220 + i * 33) * j / 8000)) for j in range(8000)))
        for second in range(227 + i):
            envelope = 0.6 + 0.18 * math.sin(second * 0.23) + 0.13 * math.cos(second * (1.3 + i / 5))
            track.writeframesraw((tone if second == 0 else array("h", (round(n * envelope) for n in tone))).tobytes())
    raw = base / name
    name = hashlib.sha256(raw.read_bytes()).hexdigest() + ".wav"
    raw.rename(base / name)
    shutil.copyfile(f"../../src/assets/owc/{2025 - i}.jpg", base / (name + ".jpg"))
    songs.append(dict(title=title, artist=artist, file=name, setId=1+i, mapId=1+i))

lists = [dict(name="Northern Lights", songs=songs[:4]), dict(name="Afterglow", songs=songs[3:])]
(base / "library.json").write_text(json.dumps(dict(music=songs, lists=lists)), encoding="utf-8")
