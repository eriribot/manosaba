"""Build a local compact edition from the verified 2.26.3 ZIP, keeping the source intact."""
import argparse
import base64
import hashlib
import json
import os
import re
import struct
import zlib
from collections import defaultdict
from concurrent.futures import ThreadPoolExecutor
from io import BytesIO
from pathlib import Path
from zipfile import ZIP_DEFLATED, ZIP_STORED, ZipFile, ZipInfo

import numpy as np
from PIL import Image

from build_mobile_webp import ROOT, ROLECARD, VERSION, CARD_NAMES
from mobile_webp_overlay import check_release_members

SOURCE = ROOT / f"output/mobile/manosaba-mobile-v{VERSION}-webp.zip"
TARGET = SOURCE.with_name(f"manosaba-mobile-v{VERSION}-compact.zip")
CACHE = ROOT / "tmp" / f"compact-{VERSION}" / "lossless"
PORTRAIT = re.compile(r"(resource/Characters/creature[a-z]+)/(\d+(?:[-_]\d+)?)\.png\.webp")
SERVER = f"{ROLECARD}/tavern-server/index.mjs"


def digest(data):
    return hashlib.sha256(data).hexdigest()


def read_base():
    expected, name = SOURCE.with_suffix(".zip.sha256").read_text(encoding="utf-8-sig").split()
    with SOURCE.open("rb") as source:
        if name != SOURCE.name or hashlib.file_digest(source, "sha256").hexdigest() != expected:
            raise ValueError("Full archive digest mismatch")
    with ZipFile(SOURCE) as source:
        data = json.loads(source.read("asset-files.json"))
        members = source.namelist()
        check_release_members(members)
        if (data["version"] != VERSION or data["format"] != "manosaba-assets/1" or
                len(set(n.casefold() for n in members)) != len(members) or
                set(members) != set(data["files"]) | {"asset-files.json"}):
            raise ValueError("Unexpected input archive")
        for name in CARD_NAMES:
            if source.read(f"{ROLECARD}/{name}") != (ROOT / ROLECARD / VERSION / name).read_bytes():
                raise ValueError(f"Wrong card snapshot: {name}")
        return data


def rgba(payload):
    with Image.open(BytesIO(payload)) as im:
        if im.format != "WEBP" or im.is_animated or im.info.keys() & {"icc_profile", "exif", "xmp"}:
            raise ValueError("Expected a static, untagged WebP")
        return im.convert("RGBA")


def repack_webp(task):
    """Recompress existing lossless streams only. Keep the old bytes if smaller."""
    name, sha = task
    with ZipFile(SOURCE) as src:
        old = src.read(name)
    if digest(old) != sha:
        raise ValueError(name)
    if old[12:16] != b"VP8L":
        return 0
    target = CACHE / (sha + ".webp")
    if target.exists():
        payload = target.read_bytes()
    else:
        buf = BytesIO()
        rgba(old).save(buf, "WEBP", lossless=True, exact=True, method=6, quality=100)
        payload = min((old, buf.getvalue()), key=len)
    if old != payload:
        a, b = rgba(old), rgba(payload)
        if (payload[12:16] != b"VP8L" or len(payload) >= len(old) or
                a.size != b.size or a.tobytes() != b.tobytes()):
            raise ValueError("Lossless recompression mismatch: " + name)
    if not target.exists():
        temp = target.with_suffix(".partial")
        temp.write_bytes(payload)
        temp.replace(target)
    return len(old) - len(payload)


def prepare_webp(data, workers):
    CACHE.mkdir(exist_ok=True, parents=True)
    with ZipFile(SOURCE) as src:
        # Cached byte streams are decoded and compared again in build().
        unique = {}
        for name, sha in data["files"].items():
            if (not name.endswith(".webp") or PORTRAIT.fullmatch(name) or
                    src.getinfo(name).file_size < 48 * 1024 or (CACHE / (sha + ".webp")).is_file()):
                continue
            with src.open(name) as f:
                if f.read(16)[12:] == b"VP8L":
                    unique[sha] = name
        items = sorted(((name, sha) for sha, name in unique.items()),
                       key=lambda item: -src.getinfo(item[0]).file_size)
    saved = 0
    print(f"Checking {len(items)} distinct WebP files with {workers} workers", flush=True)
    with ThreadPoolExecutor(max_workers=workers) as pool:
        for i, gain in enumerate(pool.map(repack_webp, items), 1):
            saved += gain
            if i % 40 == 0 or i == len(items):
                print(f"WebP {i}/{len(items)}, saved {saved / 2**20:.2f} MiB", flush=True)


def png_chunk(tag, data):
    return struct.pack(">I", len(data)) + tag + data + struct.pack(">I", zlib.crc32(tag + data))


def sheet_template():
    template = (ROOT / "tools/compact-portrait.html").read_text(encoding="utf8")
    script = template.split("<script>", 1)[1].split("</script>", 1)[0]
    csp = base64.b64encode(hashlib.sha256(script.encode()).digest()).decode()
    return template.replace("__SCRIPT_HASH__", csp)


def encode_sheet(task):
    """PNG filter Up is reversible even at a band boundary. Independent raw deflate
    fragments end on byte boundaries, so any frame can be sent without recompression."""
    directory, members = task
    parts = bytearray()
    frames = {}
    saved = {}
    before = 0

    def add(key, make):
        if key not in saved:
            encoded = base64.b64encode(make())
            saved[key] = (len(parts), len(encoded))
            parts.extend(encoded)
        return saved[key]

    def band_data(block):
        stream = zlib.compressobj(8, zlib.DEFLATED, -15)
        return png_chunk(b"IDAT", stream.compress(block) + stream.flush(zlib.Z_SYNC_FLUSH))

    with ZipFile(SOURCE) as source:
        for name in members:
            token = PORTRAIT.fullmatch(name)[2]
            original = source.read(name)
            before += len(original)
            image = rgba(original)
            w, h = image.size
            pixels = np.asarray(image).reshape(h, w*4)
            lines = np.empty((h, w*4 + 1), np.uint8)
            lines[:, 0] = 2
            lines[0, 1:] = pixels[0]
            np.subtract(pixels[1:], pixels[:-1], out=lines[1:, 1:])
            ihdr = struct.pack(">IIBBBBB", w, h, 8, 6, 0, 0, 0)
            header = (b"\x89PNG\r\n\x1a\n" + png_chunk(b"IHDR", ihdr)
                      + png_chunk(b"IDAT", b"\x78\x9c"))
            chunks = [add(ihdr, lambda: header)]
            for row in range(0, h, 16):
                block = memoryview(lines[row:row + 16])
                chunks.append(add(hashlib.sha256(block).digest(), lambda: band_data(block)))
            tail = (png_chunk(b"IDAT", b"\x03\x00" + struct.pack(">I", zlib.adler32(lines)))
                    + png_chunk(b"IEND", b""))
            chunks.append(add(tail, lambda: tail))
            png = b"".join(base64.b64decode(parts[a:a+n], validate=True) for a, n in chunks)
            with Image.open(BytesIO(png)) as check:
                if (check.mode != "RGBA" or check.size != image.size
                        or check.tobytes() != image.tobytes()):
                    raise ValueError("PNG reconstruction mismatch: " + name)
            frames[token] = {"chunks": chunks, "size": len(png), "sha256": digest(png)}
    html = sheet_template().replace("__FRAMES__", json.dumps(frames, separators=(",", ":")))
    payload = html.replace("__PARTS__", parts.decode("ascii")).encode("utf8")
    if len(payload) > 32 * 1024 * 1024 or len(frames) != len(members):
        raise ValueError("Invalid portrait sheet size or duplicate frame: " + directory)
    print(f"{directory}: {len(frames)} exact frames, {before / 2**20:.2f} MiB -> "
          f"{len(payload) / 2**20:.2f} MiB before ZIP", flush=True)
    return directory + "/portraits.html", payload


def portraits(data, workers):
    groups = defaultdict(list)
    for name in data["files"]:
        match = PORTRAIT.fullmatch(name)
        if match:
            groups[match[1]].append(name)
    with ThreadPoolExecutor(max_workers=min(workers, 6)) as pool:
        return dict(pool.map(encode_sheet, groups.items()))


def replace_once(payload, before, after):
    if payload.count(before) != 1:
        raise ValueError(f"Unexpected release template: {before!r}")
    return payload.replace(before, after, 1)


def adapt(code, module, hook, statement):
    source = code.decode("utf-8")
    nl = "\r\n" if "\r\n" in source else "\n"
    return (f"import {{serveCompactPortrait}} from '{module}';" +
            nl + replace_once(source, hook, statement + nl + hook)).encode()


def rewrite_gallery(original, members):
    html = original.decode("utf-8")
    for name in members:
        folder, key = PORTRAIT.fullmatch(name).groups()
        local = folder.removeprefix("resource/")
        old = f'href="{local}/{key}.png.webp"'
        new = f'href="{local}/{key}.png" data-sheet="{local}/portraits.html#{key}"'
        html = replace_once(html, old, new)
    marker = "const q=document.getElementById('q'), kind=document.getElementById('kind');"
    patch = "if(location.protocol==='file:')for(const a of document.querySelectorAll('a[data-sheet]'))a.href=a.dataset.sheet;"
    return replace_once(html, marker, marker + "\n" + patch).encode()


def compact_guide(guide):
    extra = ("## 这份精简包怎么用\n\n"
             "这是一份独立的本地测试包，保留原包的角色卡、剧情、两段片头、背景音乐、音效和已附带的语音。"
             "自备的原作语音包仍需单独放置。精简包与普通 WebP 包选一个即可。\n\n"
             "电脑请解压到新目录，保留完整目录结构。安卓仍按下方步骤安装。"
             "如果你已经装过普通版，建议先保留旧目录与旧 ZIP，勿用文件管理器直接覆盖或混合解压。\n\n"
             "同一角色的魔女立绘会共用图片块。游戏按需还原整张图，不必先展开所有表情。"
             "离线查看时，双击 `resource/gallery.html`，再点立绘缩略图。"
             "请保留角色目录中的 `portraits.html` 文件。\n\n")
    text = guide.decode("utf-8").replace("首案公开测试指南", "本地精简包安装指南", 1)
    head, body = text.split("\n", 1)
    return (head + "\n\n" + extra + body.lstrip("\r\n")).encode("utf-8")


def overlays(base, packed, sheets):
    info = json.loads(base.read("resource-pack.json"))
    info["edition"] = "compact"
    info["shared_png"] = {"frames": len(packed), "sheets": len(sheets), "version": 1}
    server = base.read(SERVER)
    anchor = ("    const full = await resourceFile(root, directory, file, resolveImage);"
              if b"file, resolveImage);" in server else "    const full = await resourceFile(root, directory, file);")
    return {
        "resource-pack.json": (json.dumps(info, indent=2) + "\n").encode(),
        "打开与安装.md": compact_guide(base.read("打开与安装.md")),
        "preview/compact-portraits.mjs": (ROOT / "tools/compact-portraits.mjs").read_bytes(),
        "preview/serve.mjs": adapt(base.read("preview/serve.mjs"), "./compact-portraits.mjs",
                                   "  if (await voice(req,res,url)) return;",
                                   "  if (await serveCompactPortrait(req,res,root,url)) return;"),
        SERVER: adapt(server, "../../../preview/compact-portraits.mjs", anchor,
                      "    if (await serveCompactPortrait(req,res,root,resource)) return;"),
        "resource/gallery.html": rewrite_gallery(base.read("resource/gallery.html"), packed),
        **sheets,
    }


def write_entry(out, name, buf, method):
    meta = ZipInfo(name)
    meta.create_system = 3
    meta.external_attr = (0o100755 if name.endswith(".sh") else 0o100644) << 16
    out.writestr(meta, buf, compress_type=method, compresslevel=8 if method == ZIP_DEFLATED else None)


def build(output, data, sheets):
    index = {}
    packed = [n for n in data["files"] if PORTRAIT.fullmatch(n)]
    recoded = saved = 0
    with ZipFile(SOURCE) as base, ZipFile(output, "x", allowZip64=True) as out:
        new = overlays(base, packed, sheets)
        expected = (set(data["files"]) - set(packed)) | set(new)
        check_release_members(expected)
        for item in base.infolist():
            name = item.filename
            if name == "asset-files.json" or name in new or PORTRAIT.fullmatch(name):
                continue
            sha = data["files"][name]
            buf = base.read(item)
            if digest(buf) != sha:
                raise ValueError("Input member mismatch: " + name)
            method = item.compress_type
            if name.endswith(".webp") and buf[12:16] == b"VP8L" and len(buf) >= 48 * 1024:
                alt = (CACHE / (sha + ".webp")).read_bytes()
                if alt != buf:
                    a, b = rgba(buf), rgba(alt)
                    if (len(alt) >= len(buf) or alt[12:16] != b"VP8L" or
                            a.size != b.size or a.tobytes() != b.tobytes()):
                        raise ValueError("Invalid lossless cache: " + name)
                    saved += len(buf) - len(alt)
                    recoded += 1
                    buf = alt
            if name.lower().endswith((".otf", ".wav", ".bin", ".mp3", ".png")):
                method = ZIP_DEFLATED
            write_entry(out, name, buf, method)
            index[name] = digest(buf)
        for name, buf in new.items():
            write_entry(out, name, buf, ZIP_DEFLATED)
            index[name] = digest(buf)
        if set(index) != expected:
            raise ValueError("Incomplete output")
        legacy = {name: list(values) for name, values in data["legacy"].items()}
        for name, sha in data["files"].items():
            if index.get(name) != sha and sha not in legacy.get(name, ()):
                legacy.setdefault(name, []).append(sha)
        inventory = {**data, "files": index, "legacy": legacy}
        write_entry(out, "asset-files.json", json.dumps(inventory, ensure_ascii=False,
                    separators=(",", ":")).encode(), ZIP_DEFLATED)
    with ZipFile(output) as check:
        check_release_members(check.namelist())
        record = json.loads(check.read("asset-files.json"))
        if (record != inventory or len(check.infolist()) != len(index) + 1 or
                len({n.casefold() for n in check.namelist()}) != len(index) + 1):
            raise ValueError("Broken release inventory")
        for name, sha in record["files"].items():
            with check.open(name) as stream:
                if hashlib.file_digest(stream, "sha256").hexdigest() != sha:
                    raise ValueError("Output member mismatch: " + name)
    print(json.dumps(dict(files=len(index), recoded=recoded, savedWebP=saved,
                          packed=len(packed), sheets=len(sheets)), indent=2), flush=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--workers", type=int, default=min(10, os.cpu_count() or 1))
    parser.add_argument("--output", type=Path, default=TARGET)
    args = parser.parse_args()
    if args.workers < 1:
        parser.error("Worker count must be positive")
    target = args.output.resolve()
    part = target.with_suffix(".zip.partial")
    checksum = target.with_suffix(".zip.sha256")
    if target.suffix != ".zip" or any(f.exists() for f in (target, part, checksum)):
        parser.error("Please use a new ZIP file name")
    target.parent.mkdir(parents=True, exist_ok=True)
    data = read_base()
    prepare_webp(data, args.workers)
    sheets = portraits(data, args.workers)
    build(part, data, sheets)
    if part.stat().st_size >= min(2**31, SOURCE.stat().st_size):
        raise ValueError("Compact edition did not meet the size target")
    with part.open("rb") as stream:
        sha = hashlib.file_digest(stream, "sha256").hexdigest()
    part.rename(target)
    with checksum.open("x", encoding="utf8", newline="\n") as stream:
        stream.write(f"{sha}  {target.name}\n")
    print(f"{target.name} ({target.stat().st_size:,} bytes) SHA-256 {sha}")


if __name__ == "__main__":
    main()
