"""Build a standalone and SillyTavern-compatible WebP resource ZIP."""

import argparse
import base64
import gzip
import hashlib
import html
import io
import json
import math
import os
import posixpath
import re
import shutil
import subprocess
from collections import Counter
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from urllib.parse import unquote
from zipfile import ZIP_DEFLATED, ZIP_STORED, ZipFile

from PIL import Image, ImageChops

from mobile_webp_overlay import check_release_members, is_test_member, package_runtime


ROOT = Path(__file__).resolve().parents[1]
VERSION = "2.26.3"
ROLECARD = "resource/rolecard"
CARD_NAMES = ("魔裁百破.png", "魔裁百破.json", "魔裁百破 · 酒馆演出.json")
ASSET_DIRS = (
    "Audio", "Background", "CharacterPreviews", "Characters", "Fonts",
    "manosaba-character-parts", "Movies", "Prefabs", "RepoPublic", "Scenario",
    "Spawn", "Text", "Timeline", "UI", "WebAssets",
)
ASSET_ROOTS = ("preview/assets", *(f"resource/{directory}" for directory in ASSET_DIRS))
ASSET_PREFIXES = tuple(folder + "/" for folder in ASSET_ROOTS)
PACK_DIRS = (*ASSET_ROOTS, "preview/js", "preview/voice-runtime", f"{ROLECARD}/tavern-extension", f"{ROLECARD}/tavern-server")
IMAGE_SUFFIXES = {".png", ".jpg", ".jpeg"}
TEXT_SUFFIXES = {
    ".cmd", ".css", ".csv", ".html", ".js", ".json", ".md", ".mjs", ".nani",
    ".py", ".sh", ".svg", ".txt", ".xml", ".yaml", ".yml",
}
LOSSY_ROOTS = ("resource/Background/MainBackground/", "resource/Background/Stills/")
IMAGE_METADATA = {"icc_profile", "exif", "xmp", "gamma", "chromaticity", "srgb", "dpi"}
GALLERY_LINK = re.compile(rb'''((?:\b(?:href|data-src|src)=|url\()["'])([^"']+)(["'])''')


def cover_members(index):
    """Only distribute registered portraits. Do not traverse the artist's Custom folder."""
    if index.get("version") != 1:
        raise ValueError("Unknown character overlay index version")
    for actor, poses in index["characters"].items():
        file = poses.get("YandereCover")
        if file is None:
            continue
        if not re.fullmatch(r"[a-z]+", actor) or file != f"Custom/Characters/{actor}/YandereCover.png":
            raise ValueError(f"Unexpected portrait path for {actor}")
        yield "resource/" + file


def collect_files() -> dict[str, Path]:
    files = {}
    spelling = set()

    def add(name, source):
        if is_test_member(name):
            return
        source = source.resolve(strict=True)
        source.relative_to(ROOT)
        if not source.is_file() or name.casefold() in spelling:
            raise ValueError(f"Invalid or duplicate package member: {name}")
        files[name] = source
        spelling.add(name.casefold())

    for folder in PACK_DIRS:
        base = (ROOT / folder).resolve(strict=True)
        base.relative_to(ROOT)
        for path in sorted(base.rglob("*")):
            relative = path.relative_to(base)
            if path.is_file() and not any(part.startswith(".") or part == "__pycache__" for part in relative.parts):
                add(f"{folder}/{relative.as_posix()}", path)

    for name in (
        "启动魔裁舞台.cmd", "启动角色卡舞台.cmd", "魔裁启动.sh", "preview/launch.mjs", "preview/manosaba.html",
        "preview/serve.mjs", "preview/voice-server.mjs", "resource/gallery.html", "resource/README.md",
        "resource/manifest.csv", "resource/manifest.json", f"{ROLECARD}/install-extension.mjs",
        f"{ROLECARD}/install-server.mjs", f"{ROLECARD}/start-mobile.mjs", f"{ROLECARD}/stage-card.html", "tools/game_source.py",
        "tools/manosaba_voice.py", "tools/mobile-assets.mjs", "tools/install-termux.sh",
    ):
        add(name, ROOT / name)

    for directory, pattern in (("preview", "manosaba*.css"), ("resource", "manosaba-*.json")):
        for source in sorted((ROOT / directory).glob(pattern)):
            add(f"{directory}/{source.name}", source)

    extra = files.get("resource/manosaba-characters-extra.json")
    if extra:
        portraits = json.loads(extra.read_bytes())
        revision = hashlib.sha256()
        for name in sorted(cover_members(portraits)):
            add(name, ROOT / name)
            revision.update(Path(name).parent.name.encode())
            revision.update(files[name].read_bytes())
        if portraits.get("revision") != revision.hexdigest()[:16]:
            raise ValueError(f"Update the portrait revision to {revision.hexdigest()[:16]}")

    for name in CARD_NAMES:
        add(f"{ROLECARD}/{name}", ROOT / ROLECARD / VERSION / name)
    add("打开与安装.md", ROOT / "tools/mobile-webp-install.md")
    add("preview/mobile-webp-runtime.mjs", ROOT / "tools/mobile_webp_runtime.mjs")

    manifest = json.loads(files[f"{ROLECARD}/tavern-extension/manifest.json"].read_bytes())
    card = json.loads(files[f"{ROLECARD}/魔裁百破.json"].read_bytes())
    book = json.loads(files[f"{ROLECARD}/魔裁百破 · 酒馆演出.json"].read_bytes())
    if (manifest["version"] != VERSION or card["data"]["character_version"] != VERSION
            or book["extensions"]["manosaba_version"] != VERSION):
        raise ValueError("Extension, card and book must match the target package version")
    with Image.open(files[f"{ROLECARD}/魔裁百破.png"]) as portrait:
        for key in ("chara", "ccv3"):
            if json.loads(base64.b64decode(portrait.text[key]))["data"] != card["data"]:
                raise ValueError(f"PNG {key} metadata differs from the JSON card")
    for name in ("preview/serve.mjs", f"{ROLECARD}/tavern-server/index.mjs"):
        package_runtime(name, files[name].read_bytes())
    return dict(sorted(files.items()))


def is_candidate(name: str) -> bool:
    return name.startswith(ASSET_PREFIXES) and Path(name).suffix.lower() in IMAGE_SUFFIXES


def try_lossy(source, rgb, cwebp):
    for quality in (92, 96):
        payload = subprocess.run(
            [cwebp, "-quiet", "-q", str(quality), "-m", "3", "-sharp_yuv", str(source), "-o", "-"],
            stdout=subprocess.PIPE, check=True,
        ).stdout
        with Image.open(io.BytesIO(payload)) as decoded:
            if decoded.size != rgb.size or decoded.mode != "RGB":
                raise ValueError(f"Unexpected WebP dimensions or mode for {source}")
            difference = ImageChops.difference(rgb, decoded).histogram()
        error = sum(count * (index % 256) ** 2 for index, count in enumerate(difference))
        samples = rgb.width * rgb.height * 3
        if not error or 10 * math.log10(255 ** 2 * samples / error) >= 34:
            return payload
    return None


def encode_image(name, source, cwebp):
    with Image.open(source) as original:
        if max(original.size) > 16383:
            return "oversized", None
        if original.mode not in {"1", "L", "LA", "P", "RGB", "RGBA"}:
            return "unsupported-mode", None
        if getattr(original, "is_animated", False) or IMAGE_METADATA.intersection(original.info):
            return "animation-or-metadata", None
        rgba = original.convert("RGBA")

    payload = None
    if name.startswith(LOSSY_ROOTS) and rgba.getextrema()[3] == (255, 255):
        payload = try_lossy(source, rgba.convert("RGB"), cwebp)
    mode = "lossy"
    if payload is None:
        output = io.BytesIO()
        rgba.save(output, format="WEBP", lossless=True, exact=True, method=3)
        payload = output.getvalue()
        mode = "lossless"
        with Image.open(io.BytesIO(payload)) as decoded:
            if decoded.size != rgba.size or ImageChops.difference(rgba, decoded.convert("RGBA")).getbbox(alpha_only=False):
                raise ValueError(f"Lossless WebP failed pixel verification for {source}")
    if len(payload) >= source.stat().st_size:
        return "no-size-gain", None
    return mode, payload


def rewrite_resource_links(payload, pattern, converted):
    def replace(match):
        encoded = match[2]
        raw = unquote(html.unescape(encoded.decode("utf-8")))
        logical = posixpath.normpath(posixpath.join("resource", raw))
        if logical in converted:
            return match[1] + encoded + b".webp" + match[3]
        return match[0]

    return pattern.sub(replace, payload)


def write_asset_index(archive):
    """Index the actual ZIP payload (including converted images and runtime overlays).

    The compressed build input holds the published hashes of the original PNG
    mobile ZIP and the last pre-manager WebP ZIP. Ship only obsolete hashes.
    """
    index = {}
    for entry in archive.infolist():
        if entry.is_dir() or entry.filename == "asset-files.json":
            raise ValueError(f"Unexpected member while creating asset index: {entry.filename}")
        with archive.open(entry) as source:
            index[entry.filename] = hashlib.file_digest(source, "sha256").hexdigest()
    history = json.loads(gzip.decompress((ROOT / "tools/mobile-legacy-hashes.json.gz").read_bytes()))
    legacy = {name: [h for h in hashes if h != index.get(name)] for name, hashes in history.items()}
    data = {"format": "manosaba-assets/1", "version": VERSION, "files": index,
            "legacy": {name: hashes for name, hashes in legacy.items() if hashes}}
    archive.writestr("asset-files.json", json.dumps(data, ensure_ascii=False, separators=(",", ":")), ZIP_DEFLATED)


def build_archive(output, files, workers, cwebp):
    check_release_members(files)
    candidates = [(name, source) for name, source in files.items() if is_candidate(name)]
    input_names = {name.casefold() for name in files}
    converted = set()
    counts = Counter()
    image_bytes = 0
    with ZipFile(output, "x", allowZip64=True, compresslevel=6) as archive, ThreadPoolExecutor(workers) as pool:
        batch_size = workers * 2
        for start in range(0, len(candidates), batch_size):
            batch = candidates[start : start + batch_size]
            jobs = [pool.submit(encode_image, name, source, cwebp) for name, source in batch]
            for (name, source), job in zip(batch, jobs):
                mode, payload = job.result()
                counts[mode] += 1
                if payload is None:
                    archive.write(source, name, ZIP_STORED)
                    continue
                member = name + ".webp"
                if member.casefold() in input_names:
                    raise ValueError(f"WebP member conflicts with an existing asset: {member}")
                archive.writestr(member, payload, ZIP_STORED)
                converted.add(name)
                image_bytes += source.stat().st_size - len(payload)
            done = start + len(batch)
            if (start // batch_size) % 5 == 0 or done == len(candidates):
                print(f"Images {done}/{len(candidates)}, saved {image_bytes / 2**20:,.0f} MiB", flush=True)

        for name, source in files.items():
            if is_candidate(name):
                continue
            suffix = Path(name).suffix.lower()
            if suffix not in TEXT_SUFFIXES:
                archive.write(source, name, ZIP_STORED)
                continue
            payload = package_runtime(name, source.read_bytes())
            if suffix == ".sh":
                payload = payload.replace(b"\r\n", b"\n")
            elif name == "resource/gallery.html":
                payload = rewrite_resource_links(payload, GALLERY_LINK, converted)
                payload = payload.replace(
                    b"url.searchParams.get('stage')==='preview'",
                    b"url.protocol==='file:' || url.searchParams.get('stage')==='preview'",
                    1,
                )
            elif name == "resource/README.md":
                # The source notes contain workstation paths and development links.
                payload = (f"# 魔裁百破 {VERSION} 舞台资源\n\n"
                           "[打开与安装](../打开与安装.md) · [素材索引](gallery.html)\n\n"
                           "酒馆服务端会从本目录读取舞台资源，请保留解压后的目录结构。\n").encode("utf-8")
            elif name == "resource/manifest.json":
                catalog = json.loads(payload)
                catalog.pop("fails", None)  # local extraction errors include absolute paths
                payload = json.dumps(catalog, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
            elif name in {"resource/Scenario/index.json", "resource/Text/index.json"}:
                catalog = [item for item in json.loads(payload) if not is_test_member(item["file"])]
                payload = json.dumps(catalog, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
            archive.writestr(name, payload, ZIP_DEFLATED)

        manifest = {
            "version": VERSION,
            "image_members": dict(sorted(counts.items())),
            "image_bytes_saved": image_bytes,
            "webp_suffix": ".webp",
            "lossy_only": list(LOSSY_ROOTS),
        }
        archive.writestr("resource-pack.json", json.dumps(manifest, indent=2) + "\n", ZIP_DEFLATED)
        # Android Info-ZIP converts Windows OEM filenames even when bit 11 marks them UTF-8.
        for member in archive.infolist():
            if not member.filename.isascii():
                member.create_system = 3
                member.external_attr = (0o100755 if member.filename.endswith(".sh") else 0o100644) << 16
    # Reread the central directory to get canonical archive names and member offsets.
    with ZipFile(output, "a", allowZip64=True, compresslevel=6) as archive:
        write_asset_index(archive)
    with ZipFile(output) as archive:
        check_release_members(archive.namelist())
        if len(archive.infolist()) != len(files) + 2:
            raise ValueError("Archive member count changed during writing")
        bad_member = archive.testzip()
        if bad_member:
            raise ValueError(f"Archive member failed CRC check: {bad_member}")
        for name in CARD_NAMES:
            member = f"{ROLECARD}/{name}"
            if archive.read(member) != files[member].read_bytes():
                raise ValueError(f"Packaged role card differs from the {VERSION} snapshot: {member}")
    return manifest


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output", type=Path, default=ROOT / f"output/mobile/manosaba-mobile-v{VERSION}-webp.zip")
    parser.add_argument("--workers", type=int, default=min(12, os.cpu_count() or 1))
    parser.add_argument("--dry-run", action="store_true")
    args = parser.parse_args()
    if args.workers < 1:
        parser.error("--workers must be positive")
    files = collect_files()
    print(f"v{VERSION}: {len(files)} members, {sum(is_candidate(name) for name in files)} image candidates", flush=True)
    if args.dry_run:
        return
    cwebp = shutil.which("cwebp")
    if cwebp is None:
        parser.error("cwebp must be present on PATH")
    output = args.output.resolve()
    partial = output.with_name(output.name + ".partial")
    if output.exists() or partial.exists():
        parser.error(f"Output or partial archive already exists: {output}")
    output.parent.mkdir(parents=True, exist_ok=True)
    try:
        result = build_archive(partial, files, args.workers, cwebp)
        partial.rename(output)
    except BaseException:
        partial.unlink(missing_ok=True)
        raise
    print(json.dumps(result, ensure_ascii=False), flush=True)
    print(f"{output} ({output.stat().st_size:,} bytes)", flush=True)


if __name__ == "__main__":
    main()
