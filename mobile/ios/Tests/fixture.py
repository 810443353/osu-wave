"""Sample data for a fresh CI simulator only. Never packaged with Wave."""
from pathlib import Path
import hashlib
import json
import shutil
import sys
import wave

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
        track.writeframes(bytes(16000 * (227 + i)))
    raw = base / name
    name = hashlib.sha256(raw.read_bytes()).hexdigest() + ".wav"
    raw.rename(base / name)
    shutil.copyfile(f"../../src/assets/owc/{2025 - i}.jpg", base / (name + ".jpg"))
    songs.append(dict(title=title, artist=artist, file=name, setId=1+i, mapId=1+i))

(base / "library.json").write_text(json.dumps(dict(music=songs, lists=[])), encoding="utf-8")
