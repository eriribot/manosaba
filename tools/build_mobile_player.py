"""Verify the card against the code and data ZIPs. The player receives only PNG + media."""
import argparse
import base64
import hashlib
import json
from pathlib import Path
import re
from zipfile import ZipFile

from PIL import Image

ROOT = Path(__file__).resolve().parents[1]


def sha(file):
    with file.open('rb') as f:
        return hashlib.file_digest(f,'sha256').hexdigest()


def check(bundle, card_dir, media):
    lock = json.loads((ROOT/'service-assets.json').read_bytes())
    release = lock["packages"][0]
    if (media.name != release["name"] or media.stat().st_size != release["bytes"]
            or sha(media) != release["sha256"] or release["bytes"] >= 1_000_000_000):
        raise ValueError("Unexpected media package")
    with ZipFile(media) as zipfile:
        raw = zipfile.read(release["index"])
        table = json.loads(raw)
        names = zipfile.namelist()
        if (hashlib.sha256(raw).hexdigest() != release["indexSha256"] or
                table["version"] != lock["version"] or table["format"] != "manosaba-media/2" or
                set(names) != set(table["files"]) | {release["index"]} or
                len(set(x.casefold() for x in names)) != len(names) or len(names) != release["count"]+1):
            raise ValueError("Bad media inventory")
        for name, expected in table["files"].items():
            if (not re.search(r"\.(?:webp|png|mp4|mp3|wav|ico|otf|txt|csv|nani|json|msbp|bin|gz)$",name) or
                    name.startswith('resource/rolecard/') or '..' in Path(name).parts):
                raise ValueError("Unexpected code or private file " + name)
            with zipfile.open(name) as stream:
                if hashlib.file_digest(stream,'sha256').hexdigest() != expected:
                    raise ValueError("Corrupt media " + name)
    with ZipFile(bundle) as archive:
        if (json.loads(archive.read('service-assets.json')) != lock or archive.testzip()
                or not {'index.mjs','service-transfer.mjs','install.mjs','INSTALL.md'} <= set(archive.namelist())):
            raise ValueError("Different service revision")
    png = card_dir / '魔裁百破.png'
    data = json.loads((card_dir/'魔裁百破.json').read_bytes())["data"]
    with Image.open(png) as card:
        for tag in ('chara','ccv3'):
            if json.loads(base64.b64decode(card.text[tag],validate=True))['data'] != data:
                raise ValueError("Card payload mismatch " + tag)
    script = data["extensions"]["tavern_helper"]["scripts"][-1]
    if (data["character_version"] != lock["version"] or script["data"]["format"] != 'manosaba-service/2'
            or sha(bundle) != script["data"]["sha256"] or sha(bundle) not in script['content']
            or base64.b64decode(script["data"]["archive"],validate=True) != bundle.read_bytes()):
        raise ValueError("Card and service differ")
    dest = media.parent / png.name
    if dest.exists():
        if sha(dest) != sha(png):
            raise FileExistsError("Do not replace an existing player card")
    else:
        with dest.open('xb') as stream:
            stream.write(png.read_bytes())
    print(json.dumps(dict(version=lock["version"],resourceFiles=release["count"],mediaZip=media.stat().st_size,
                          serviceBytes=bundle.stat().st_size,serviceSHA256=sha(bundle),
                          cardBytes=dest.stat().st_size,cardSHA256=sha(dest),
                          totalBytes=media.stat().st_size+dest.stat().st_size,
                          bookEntries=len(data["character_book"]["entries"])),indent=2))


if __name__ == "__main__":
    args=argparse.ArgumentParser(description=__doc__)
    args.add_argument('--bundle',type=Path,required=True)
    args.add_argument('--card-dir',type=Path,required=True)
    args.add_argument('--resources',type=Path,required=True)
    opt=args.parse_args()
    check(opt.bundle,opt.card_dir,opt.resources)
