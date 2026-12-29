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


def runtime(name):
    if name.startswith(("preview/verify/", "tools/package-")):
        return False
    return name.endswith((".mjs", ".js", ".json", ".html", ".css", ".md", ".py", "/LICENSE"))


def read_sources(ref=None):
    if ref:
        raw = subprocess.check_output(["git", "archive", "--format=tar", ref], cwd=ROOT)
        with tarfile.open(fileobj=io.BytesIO(raw)) as archive:
            entries = [item for item in archive if item.isfile() and runtime(item.name)]
            # 历史提交里还有旧工具。统一按当前目录规则选取，文件正文仍来自指定版本。
            paths = b"".join(item.name.encode() + b"\0" for item in entries)
            result = subprocess.run(["git", "check-ignore", "--no-index", "--stdin", "-z"],
                                    cwd=ROOT, input=paths, stdout=subprocess.PIPE)
            if result.returncode != 1:  # 没有命中忽略规则时 Git 返回 1
                result.check_returncode()
            ignored = set(result.stdout.decode().split("\0"))
            return {item.name: archive.extractfile(item).read() for item in entries if item.name not in ignored}

    # 读取工作区正文，包含尚未提交的新模块。
    names = subprocess.check_output(
        ["git", "ls-files", "-z", "--cached", "--others", "--exclude-standard"], cwd=ROOT
    ).decode("utf-8").split("\0")
    return {name: (ROOT / name).read_bytes() for name in names
            if runtime(name) and (ROOT / name).is_file() and not (ROOT / name).is_symlink()}


def pack(ref, destination):
    sources = read_sources(ref)
    version = json.loads(sources["resource/rolecard/tavern-extension/manifest.json"])["version"]
    if json.loads(sources["service-assets.json"])["version"] != version:
        raise ValueError("程序与资源清单版本不一致")
    destination.mkdir(exist_ok=True, parents=True)
    target = destination / f"manosaba-node-v{version}.zip"
    with ZipFile(target, "w") as out:
        for name in sorted(sources):
            info = ZipInfo(name)
            info.create_system = 3
            info.external_attr = 0o100644 << 16
            out.writestr(info, sources[name].replace(b"\r\n", b"\n"), compress_type=ZIP_DEFLATED, compresslevel=9)
    sha = hashlib.sha256(target.read_bytes()).hexdigest()
    with target.with_suffix(".zip.sha256").open("w", encoding="utf-8", newline="\n") as f:
        f.write(f"{sha}  {target.name}\n")
    print(json.dumps(dict(version=version, members=len(sources), name=target.name,
                          bytes=target.stat().st_size, sha256=sha)))


if __name__ == "__main__":
    args = argparse.ArgumentParser(description=__doc__)
    args.add_argument("--ref", default=None, help="可选 Git 提交或标签；不填则直接打当前目录")
    args.add_argument("--out", type=Path, required=True)
    opt = args.parse_args()
    pack(opt.ref, opt.out)
