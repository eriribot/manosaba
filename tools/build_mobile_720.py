"""Local mobile variant from the checked compact package. Media stays outside Git."""
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from zipfile import ZipFile, ZIP_DEFLATED
import argparse
import hashlib
import io
import json
import shutil
import subprocess

import imageio_ffmpeg
from PIL import Image, ImageChops
from build_compact_mobile import TARGET, ROOT, VERSION, digest, write_entry
from mobile_webp_overlay import check_release_members

CACHE = ROOT / "tmp" / f"compact-{VERSION}" / "mobile720"
OUT = ROOT / "output" / "mobile" / (VERSION + "-手机小包")
DATA = OUT / f"manosaba-data-v{VERSION}-720.zip"
MOVIES = ("resource/Movies/Act01_Opening.mp4", "resource/Movies/Act02_Opening.mp4")
EXTRA = {"preview/voice-runtime/bundle-layout.json.gz", "preview/voice-runtime/fsb5/fmod_vorbis_setup_packets.bin",
         "preview/js/manosaba-pinyin.json"}
QUALITY = {"resource/Background/": 84, "resource/Characters/": 86, "resource/Spawn/": 85,
           "preview/assets/relationship-map/": 89, "preview/assets/dossier/": 89}
PROFILE = "mobile-720-r1"


def asset(n):
    return (n.startswith("preview/assets/") or n in EXTRA or
            (n.startswith("resource/") and not n.startswith("resource/rolecard/")))


def mode(n):
    if n.endswith(".webp") and not any(k in n.lower() for k in ("mask", "stencil", "shadowmap")):
        return next((k for k in QUALITY if n.startswith(k)), None)


def source_index():
    with TARGET.open("rb") as f:
        check = hashlib.file_digest(f, "sha256").hexdigest()
    if TARGET.with_suffix(".zip.sha256").read_text().strip() != check + "  " + TARGET.name:
        raise ValueError("Unverified compact source")
    with ZipFile(TARGET) as src:
        names = src.namelist()
        check_release_members(names)
        idx = json.loads(src.read("asset-files.json"))
        if (idx["version"] != VERSION or set(names) != set(idx["files"]) | {"asset-files.json"}
                or json.loads(src.read("resource-pack.json"))["edition"] != "compact"):
            raise ValueError("Unexpected package")
        return idx


def candidate(name, sha):
    group = mode(name)
    return CACHE / PROFILE / (sha + "-" + str(QUALITY[group]) + ".webp")


def verify_still(before, after, scaled, name):
    with Image.open(io.BytesIO(before)) as orig, Image.open(io.BytesIO(after)) as new:
        if orig.is_animated or new.is_animated or new.format != "WEBP":
            raise ValueError(name)
        ratio = 2 if scaled else 1
        if orig.width != new.width * ratio or orig.height != new.height * ratio:
            raise ValueError("Changed aspect " + name)
        if "A" in orig.getbands() or "A" in new.getbands():
            if scaled:
                raise ValueError("Transparent rescale " + name)
            first = orig.getchannel("A") if "A" in orig.getbands() else None
            last = new.getchannel("A") if "A" in new.getbands() else None
            if first is None or last is None:
                if (first if first is not None else last).getextrema() != (255, 255):
                    raise ValueError("Alpha missing " + name)
            elif ImageChops.difference(first, last).getbbox():
                raise ValueError("Alpha changed " + name)


def can_scale(im, group):
    return (group == "resource/Background/" and im.width >= 3000 and im.width % 2 == im.height % 2 == 0
            and "A" not in im.getbands())


def prepare_one(task):
    name, sha, original = task
    key = candidate(name, sha)
    if not key.exists():
        group = mode(name)
        with Image.open(io.BytesIO(original)) as im:
            scaled = can_scale(im, group)
            size = ["-resize", str(im.width // 2), str(im.height // 2)] if scaled else []
        # Preserve image dimensions for all masks, composed sprites and scene overlays.
        args = ["cwebp", "-quiet", "-m", "4", "-q", str(QUALITY[group]), "-alpha_q", "100", *size,
                "-o", "-", "--", "-"]
        compressed = subprocess.run(args, input=original, capture_output=True, check=True).stdout
        result = compressed if len(compressed) < len(original) else original
        if result != original:
            verify_still(original, result, scaled, name)
        temp = key.with_suffix(".partial")
        temp.write_bytes(result)
        temp.replace(key)
    return len(original) - key.stat().st_size


def process(src, files, workers):
    (CACHE / PROFILE).mkdir(exist_ok=True, parents=True)
    done = saved = 0
    seen = set()
    tasks = []
    for name, sha in files.items():
        group = mode(name)
        if not group or src.getinfo(name).file_size < 15000:
            continue
        if (sha, QUALITY[group]) not in seen:
            tasks.append((name, sha))
            seen.add((sha, QUALITY[group]))
    with ThreadPoolExecutor(max_workers=workers) as pool:
        for pos in range(0, len(tasks), workers * 3):
            batch = tasks[pos:pos+workers*3]
            for gain in pool.map(prepare_one, ((n, s, src.read(n)) for n, s in batch)):
                saved += gain
                done += 1
            if done % (workers * 12) == 0 or done == len(tasks):
                print(f"Mobile {done}/{len(tasks)}, unique savings {saved/2**20:.2f} MiB", flush=True)


def video(file):
    ffmpeg = imageio_ffmpeg.get_ffmpeg_exe()
    path = CACHE / Path(file).name
    original = CACHE / ("source-" + path.name)
    if not path.is_file():
        subprocess.run([ffmpeg, "-nostdin", "-hide_banner", "-v", "error", "-n", "-i", str(original),
                        "-map", "0:v:0", "-map", "0:a:0", "-vf", "scale=1280:720:flags=lanczos",
                        "-c:v", "libx264", "-threads", "6", "-preset", "slow", "-crf", "21",
                        "-maxrate", "2900k", "-bufsize", "5000k", "-pix_fmt", "yuv420p", "-c:a", "copy",
                        "-movflags", "+faststart", str(path)], check=True)

    def audio(f):
        return subprocess.run([ffmpeg, "-nostdin", "-v", "error", "-i", str(f), "-map", "0:a:0",
                               "-c:a", "copy", "-f", "hash", "-hash", "sha256", "-"],
                              capture_output=True, check=True).stdout
    if audio(path) != audio(original):
        raise ValueError("Changed movie audio " + file)
    return path.read_bytes()


def store_member(src, info, sha, out, table, changes):
    n = info.filename
    buf = src.read(n)
    if digest(buf) != sha:
        raise ValueError(n)
    if n in MOVIES:
        (CACHE / ("source-" + Path(n).name)).write_bytes(buf)
        buf = video(n)
        changes["movies"] += 1
    elif mode(n) and len(buf) >= 15000:
        opt = candidate(n, sha).read_bytes()
        if opt != buf:
            if len(opt) >= len(buf):
                raise ValueError("Unexpected image size " + n)
            with Image.open(io.BytesIO(buf)) as orig:
                scaled = can_scale(orig, mode(n))
            verify_still(buf, opt, scaled, n)
            changes["scaled" if scaled else "recoded"] += 1
            buf = opt
    write_entry(out, n, buf, info.compress_type)
    table[n] = digest(buf)


def register(archive, index_name):
    with ZipFile(archive) as src:
        payload = src.read(index_name)
        inventory = json.loads(payload)
        selected = {n: sha for n, sha in inventory["files"].items() if asset(n)}
        check_release_members(src.namelist())
        if (inventory["version"] != VERSION or len(selected) != 4735 or
                (index_name == "data-files.json" and set(src.namelist()) != set(selected) | {index_name})):
            raise ValueError("Unexpected media layout")
        for n, sha in selected.items():
            with src.open(n) as stream:
                if hashlib.file_digest(stream, "sha256").hexdigest() != sha:
                    raise ValueError("Output verification failed: " + n)
    with archive.open("rb") as f:
        sha = hashlib.file_digest(f, "sha256").hexdigest()
    return dict(name=archive.name.removesuffix(".partial"), bytes=archive.stat().st_size,
                sha256=sha, index=index_name, indexSha256=digest(payload), count=len(selected))


def build(workers):
    base = source_index()
    OUT.mkdir(exist_ok=True, parents=True)
    part = DATA.with_suffix(".zip.partial")
    checksum = DATA.with_suffix(".zip.sha256")
    if any(p.exists() for p in (DATA, part, checksum)):
        raise FileExistsError(DATA)
    changes = dict(movies=0, scaled=0, recoded=0)
    with ZipFile(TARGET) as src:
        process(src, base["files"], workers)
        table = {}
        with ZipFile(part, "x") as out:
            for i in src.infolist():
                if asset(i.filename):
                    store_member(src, i, base["files"][i.filename], out, table, changes)
            new = dict(format="manosaba-data/1", version=VERSION, profile=PROFILE, files=table)
            raw = json.dumps(new, ensure_ascii=False, separators=(",", ":")).encode()
            write_entry(out, "data-files.json", raw, ZIP_DEFLATED)
    print("Changes", changes, "ZIP bytes", part.stat().st_size, flush=True)
    if part.stat().st_size >= 990_000_000:
        raise ValueError("Not enough room for the offline app")
    small, hq = register(part, "data-files.json"), register(TARGET, "asset-files.json")
    part.rename(DATA)
    with checksum.open("x", encoding="utf8", newline="\n") as f:
        f.write(small["sha256"] + "  " + DATA.name + "\n")
    lock = dict(version=VERSION, revision=1, packages=[small, hq])
    content = json.dumps(lock, indent=2) + "\n"
    (CACHE / "service-assets.json").write_text(content, encoding="utf8", newline="\n")
    print(content)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--workers", type=int, default=8)
    opts = parser.parse_args()
    if opts.workers < 1 or not shutil.which("cwebp"):
        parser.error("Positive worker count and cwebp required")
    build(opts.workers)
