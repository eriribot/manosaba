"""Reassemble a single phone ZIP. The split installation uses the same code and media."""
from pathlib import Path
from zipfile import ZipFile, ZIP_DEFLATED
import argparse
import hashlib
import json

from build_compact_mobile import ROOT, TARGET, VERSION, ROLECARD, SERVER, CARD_NAMES, digest, write_entry, replace_once
from build_mobile_720 import DATA, OUT, PROFILE, asset, source_index
from mobile_webp_overlay import check_release_members


def player_guide(text):
    intro = """## 手机小包的两种用法

整包装好就能进卡。安卓自建酒馆按下方 Termux 步骤操作，电脑直接解压到新目录。这个 ZIP 保留两支 720p 片头和原音轨，部分大背景降为半宽半高，部分贴图使用有损压缩。原包的 MP3、WAV、界面文字和剧情均保留。自备的原作语音仍需另放。已经装好时不用再下载服务扩展。

另一种用法是单卡安装。只拿到角色卡的玩家可启用酒馆助手的本卡脚本，点「下载服务扩展」，从卡内保存服务 ZIP。此时另需同版的 manosaba-data-v2.26.3-720.zip 或 manosaba-mobile-v2.26.3-compact.zip。服主在解压后的程序目录阅读 INSTALL.md 再操作。手机只连接他人酒馆时，无需安装。

**本文件对应完整手机包。** 不要将资源分包直接交给下方整包安装命令。不要把两种安装方式混到同一个目录。已有同名卡时请保留旧卡和存档，另行导入带按钮的卡测试。魔女表情使用共享图片块，查看原图请从 resource/gallery.html 点击缩略图。

"""
    return ("# 魔裁百破 " + VERSION + " · 本地手机小包\n\n" + intro + "本次重点试玩" +
            text.split("本次重点试玩",1)[1]).encode()


def build(bundle, card_dir, dest):
    base = source_index()
    lock = json.loads((ROOT / "service-assets.json").read_bytes())
    media = next(item for item in lock["packages"] if item["name"] == DATA.name)
    with DATA.open("rb") as f:
        if hashlib.file_digest(f, "sha256").hexdigest() != media["sha256"]:
            raise ValueError("Unexpected data archive")
    partial = dest.with_suffix(".zip.partial")
    checksum = dest.with_suffix(".zip.sha256")
    if any(file.exists() for file in (dest, partial, checksum)):
        raise FileExistsError(dest)
    dest.parent.mkdir(parents=True, exist_ok=True)
    files = {}
    with ZipFile(TARGET) as old, ZipFile(DATA) as data, ZipFile(bundle) as node:
        index = json.loads(data.read("data-files.json"))
        if (index["version"] != VERSION or index["profile"] != PROFILE or
                set(index["files"]) != {n for n in base["files"] if asset(n)}):
            raise ValueError("Data selection differs")
        package = json.loads(old.read("resource-pack.json"))
        package.update(edition=PROFILE, movie_height=720,
                       lossy_only=["resource/Background/", "resource/Characters/", "resource/Spawn/",
                                   "preview/assets/relationship-map/", "preview/assets/dossier/"])
        raw_card = (card_dir / "魔裁百破.json").read_bytes()
        card = json.loads(raw_card)["data"]
        script = card["extensions"]["tavern_helper"]["scripts"][-1]
        if card["character_version"] != VERSION or digest(bundle.read_bytes()) not in script["content"]:
            raise ValueError("Wrong card or program")
        replacements = {
            "resource-pack.json": (json.dumps(package, indent=2) + "\n").encode(),
            "打开与安装.md": player_guide(old.read("打开与安装.md").decode()),
            f"{ROLECARD}/魔裁百破.png": (card_dir / '魔裁百破.png').read_bytes(),
            f"{ROLECARD}/魔裁百破.json": raw_card,
            "preview/compact-portraits.mjs": node.read("tools/compact-portraits.mjs"),
            "preview/mobile-webp-runtime.mjs": node.read("tools/mobile_webp_runtime.mjs"),
        }
        # The standard mobile loader mounts the nested module directly. The
        # separate service ZIP instead supplies these functions from index.mjs.
        boot = node.read(SERVER).decode()
        boot = replace_once(boot, "{servePortrait, resolveImage} = {}",
                            "{servePortrait = serveCompactPortrait, resolveImage = resolveMobileAsset} = {}")
        replacements[SERVER] = ("import {serveCompactPortrait} from '../../../preview/compact-portraits.mjs';\n"
                                "import {resolveMobileAsset} from '../../../preview/mobile-webp-runtime.mjs';\n"
                                + boot).encode()
        check_release_members(base["files"])
        with ZipFile(partial, "x") as out:
            for n, sha in base["files"].items():
                if asset(n):
                    buf = data.read(n)
                    if digest(buf) != index["files"][n]:
                        raise ValueError(n)
                elif n in replacements:
                    buf = replacements[n]
                elif n in node.namelist():
                    buf = node.read(n)
                else:
                    buf = old.read(n)
                    if digest(buf) != sha:
                        raise ValueError(n)
                write_entry(out, n, buf, old.getinfo(n).compress_type)
                files[n] = digest(buf)
            legacy = {n: list(v) for n, v in base["legacy"].items()}
            for n, sha in base["files"].items():
                if files[n] != sha and sha not in legacy.get(n, []):
                    legacy.setdefault(n, []).append(sha)
            receipt = json.dumps({**base, "files": files, "legacy": legacy},
                                 ensure_ascii=False, separators=(",", ":")).encode()
            write_entry(out, "asset-files.json", receipt, ZIP_DEFLATED)
    with ZipFile(partial) as result:
        check_release_members(result.namelist())
        if (len(result.namelist()) != len(files)+1 or
                json.loads(result.read("asset-files.json"))["files"] != files):
            raise ValueError("Wrong output manifest")
        for n, sha in files.items():
            with result.open(n) as stream:
                if hashlib.file_digest(stream, "sha256").hexdigest() != sha:
                    raise ValueError(n)
        if partial.stat().st_size >= 1_000_000_000:
            raise ValueError("Size over 1 GB")
        for n in CARD_NAMES[:2]:
            if result.read(f"{ROLECARD}/{n}") != (card_dir/n).read_bytes():
                raise ValueError("Wrong card")
    with partial.open("rb") as stream:
        sha = hashlib.file_digest(stream, "sha256").hexdigest()
    partial.rename(dest)
    with checksum.open("x", encoding="utf8", newline="\n") as stream:
        stream.write(f"{sha}  {dest.name}\n")
    print(json.dumps(dict(bytes=dest.stat().st_size, files=len(files), sha256=sha, name=dest.name)))


if __name__ == "__main__":
    args = argparse.ArgumentParser(description=__doc__)
    args.add_argument("--bundle", type=Path, required=True)
    args.add_argument("--card-dir", type=Path, required=True)
    args.add_argument("--out", type=Path, default=OUT / f"manosaba-mobile-v{VERSION}-720.zip")
    opt = args.parse_args()
    build(opt.bundle, opt.card_dir, opt.out)
