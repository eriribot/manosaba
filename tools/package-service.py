"""Prepare the server ZIP from the reviewed Git tree, never from an installed account."""
import argparse
import hashlib
import importlib.util
import json
from pathlib import Path
from zipfile import ZIP_DEFLATED, ZipFile, ZipInfo

guard = importlib.util.spec_from_file_location("check_git", Path(__file__).with_name("check-git-code.py"))
audit = importlib.util.module_from_spec(guard)
guard.loader.exec_module(audit)
ROOT = audit.ROOT
INCLUDE = {"INSTALL.md", "index.mjs", "install.mjs", "service-media.mjs", "service-assets.json",
           "service-transfer.mjs", "tools/media-gallery.html",
           "tools/compact-portraits.mjs", "tools/mobile_webp_runtime.mjs", "tools/game_source.py",
           "tools/manosaba_voice.py", "preview/voice-server.mjs", "preview/manosaba.html",
           "resource/rolecard/install-extension.mjs", "resource/rolecard/install-server.mjs", "resource/rolecard/stage-card.html"}


def pack(ref, destination):
    sources = audit.check(ref)
    names = {n for n in sources if n.startswith(("resource/rolecard/tavern-server/",
           "resource/rolecard/tavern-extension/", "preview/js/", "preview/voice-runtime/")) or
           (n.startswith("preview/") and n.endswith(".css"))} | INCLUDE
    version = json.loads(sources["resource/rolecard/tavern-extension/manifest.json"])["version"]
    if json.loads(sources["service-assets.json"])["version"] != version:
        raise ValueError("Wrong resource version")
    if any("verify/" in n or "test." in n or n.startswith(".git") for n in names):
        raise ValueError("Development file in runtime")
    destination.mkdir(exist_ok=True,parents=True)
    target = destination / f"manosaba-node-v{version}.zip"
    with ZipFile(target, "x") as out:
        for name in sorted(names):
            info = ZipInfo(name)
            info.create_system = 3
            info.external_attr = 0o100644 << 16
            out.writestr(info, sources[name], compress_type=ZIP_DEFLATED, compresslevel=9)
    with ZipFile(target) as archive:
        if set(archive.namelist()) != names or any(archive.read(n) != sources[n] for n in names):
            raise ValueError("Output differs from audited code")
    sha = hashlib.sha256(target.read_bytes()).hexdigest()
    with target.with_suffix(".zip.sha256").open("x",encoding="utf-8",newline="\n") as f:
        f.write(f"{sha}  {target.name}\n")
    print(json.dumps(dict(version=version, members=len(names), name=target.name, bytes=target.stat().st_size, sha256=sha)))


if __name__ == "__main__":
    args = argparse.ArgumentParser(description=__doc__)
    args.add_argument("--ref", default="HEAD")
    args.add_argument("--out", type=Path, required=True)
    opt = args.parse_args()
    pack(opt.ref, opt.out)
