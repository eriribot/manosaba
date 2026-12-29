"""Cross-check the data-only release against a locally built compact archive."""
import argparse
import hashlib
import json
import struct
import subprocess
import tempfile
from collections import Counter
from pathlib import Path
from zipfile import ZipFile

import imageio_ffmpeg

ROOT = Path(__file__).resolve().parents[3]


def check(condition, label):
    if not condition:
        raise ValueError(label)


def audio_hash(movie):
    cmd = [imageio_ffmpeg.get_ffmpeg_exe(), "-nostdin", "-v", "error", "-i", str(movie),
           "-map", "0:a:0", "-c:a", "copy", "-f", "hash", "-hash", "sha256", "-"]
    return subprocess.check_output(cmd, text=True).strip()


def verify_frames(old, new):
    names = [n for n in old.namelist() if n.endswith("/portraits.html")]
    converted = {n.removesuffix(".html") + ".msbp" for n in names}
    check(converted == {n for n in new.namelist() if n.endswith(".msbp")}, "sheet set")
    count = 0
    for n in names:
        original = json.loads(old.read(n).split(b'id="frames">')[1].split(b"</script>")[0])
        raw = new.read(n.removesuffix(".html") + ".msbp")
        check(raw[:8] == b"MSBP001\n", n)
        end = 12 + struct.unpack_from("<I", raw, 8)[0]
        check(12 < end <= min(len(raw) - 1, 1024 ** 2), n)
        info = json.loads(raw[12:end])
        check(set(info) == set(original), n)
        data = memoryview(raw)[end:]
        for key, frame in info.items():
            size, result = 0, hashlib.sha256()
            for start, length in frame["chunks"]:
                check(0 <= start and 0 < length and start + length <= len(data), n)
                size += length
                result.update(data[start:start + length])
            check(size == frame["size"] == original[key]["size"], n + " " + key)
            check(result.hexdigest() == frame["sha256"] == original[key]["sha256"], n + " " + key)
            count += 1
    check(count > 0, "no frames")
    return {"sheets": len(names), "frames": count}


def audit(compact, media):
    (ROOT / "tmp").mkdir(exist_ok=True)
    with ZipFile(compact) as old, ZipFile(media) as new, tempfile.TemporaryDirectory(
            prefix="audio-check-", dir=ROOT / "tmp") as work:
        files = json.loads(new.read("data-files.json"))["files"]
        check(set(files) | {"data-files.json"} == set(new.namelist()), "unindexed entries")
        counts = Counter(Path(n).suffix for n in files)
        report = verify_frames(old, new)
        for suffix in (".mp3", ".wav", ".mp4"):
            selected = {n for n in old.namelist() if n.endswith(suffix)}
            check(selected and selected == {n for n in files if n.endswith(suffix)}, suffix)
            for n in sorted(selected):
                if suffix == ".mp4":
                    a, b = (Path(work) / k for k in ("source.mp4", "mobile.mp4"))
                    a.write_bytes(old.read(n))
                    b.write_bytes(new.read(n))
                    check(audio_hash(a) == audio_hash(b), n)
                else:
                    with old.open(n) as a, new.open(n) as b:
                        check(hashlib.file_digest(a, "sha256").digest() == hashlib.file_digest(b, "sha256").digest(), n)
        return dict(report, audioCompared=True, payload=len(files), types=counts)


if __name__ == "__main__":
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("compact", type=Path)
    ap.add_argument("media", type=Path)
    opts = ap.parse_args()
    print(json.dumps(audit(opts.compact, opts.media), ensure_ascii=False, indent=2))
