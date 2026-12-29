"""从当前工作目录（或指定 Git 版本）生成服务端程序 ZIP。"""
import argparse
import hashlib
import io
import json
from pathlib import Path
import subprocess
import tarfile
from zipfile import ZIP_DEFLATED, ZipFile, ZipInfo

ROOT = Path(__file__).resolve().parents[1]
INCLUDE = {"INSTALL.md", "README.rst", "index.mjs", "install.mjs", "service-media.mjs", "service-assets.json",
           "service-transfer.mjs", "tools/media-gallery.html",
           "tools/compact-portraits.mjs", "tools/mobile_webp_runtime.mjs", "tools/game_source.py",
           "tools/manosaba_voice.py", "preview/voice-server.mjs", "preview/manosaba.html",
           "resource/rolecard/install-extension.mjs", "resource/rolecard/install-server.mjs",
           "resource/rolecard/stage-card.html"}


def read_sources(ref=None):
    if ref:
        raw = subprocess.check_output(["git", "archive", "--format=tar", ref], cwd=ROOT)
        files = {}
        with tarfile.open(fileobj=io.BytesIO(raw), mode="r:") as archive:
            for item in archive:
                if item.isfile():
                    files[item.name] = archive.extractfile(item).read()
        return files
    files = {}
    for folder in ("resource/rolecard/tavern-server", "resource/rolecard/tavern-extension",
                   "preview/js", "preview/voice-runtime"):
        for path in (ROOT / folder).rglob("*"):
            if path.is_file() and "__pycache__" not in path.parts and path.suffix != ".pyc":
                files[path.relative_to(ROOT).as_posix()] = path.read_bytes()
    for path in (ROOT / "preview").glob("*.css"):
        files[path.relative_to(ROOT).as_posix()] = path.read_bytes()
    for name in INCLUDE:
        path = ROOT / name
        if path.is_file():
            files[name] = path.read_bytes()
    return files


def pack(ref, destination):
    sources = read_sources(ref)
    names = {n for n in sources if n.startswith(("resource/rolecard/tavern-server/",
           "resource/rolecard/tavern-extension/", "preview/js/", "preview/voice-runtime/")) or
           (n.startswith("preview/") and n.endswith(".css"))} | (INCLUDE & set(sources))
    names = {n for n in names if "/verify/" not in n and ".test." not in n and not n.startswith(".git")}
    version = json.loads(sources["resource/rolecard/tavern-extension/manifest.json"])["version"]
    if json.loads(sources["service-assets.json"])["version"] != version:
        raise ValueError("程序与资源清单版本不一致")
    destination.mkdir(exist_ok=True, parents=True)
    target = destination / f"manosaba-node-v{version}.zip"
    with ZipFile(target, "w") as out:
        for name in sorted(names):
            info = ZipInfo(name)
            info.create_system = 3
            info.external_attr = 0o100644 << 16
            out.writestr(info, sources[name], compress_type=ZIP_DEFLATED, compresslevel=9)
    sha = hashlib.sha256(target.read_bytes()).hexdigest()
    with target.with_suffix(".zip.sha256").open("w", encoding="utf-8", newline="\n") as f:
        f.write(f"{sha}  {target.name}\n")
    print(json.dumps(dict(version=version, members=len(names), name=target.name,
                          bytes=target.stat().st_size, sha256=sha)))


if __name__ == "__main__":
    args = argparse.ArgumentParser(description=__doc__)
    args.add_argument("--ref", default=None, help="可选 Git 提交或标签；不填则直接打当前目录")
    args.add_argument("--out", type=Path, required=True)
    opt = args.parse_args()
    pack(opt.ref, opt.out)
