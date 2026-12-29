"""Repackage 720p media as data only. Never read a live user or upload anything."""
from collections import Counter
from html.parser import HTMLParser
from pathlib import Path
from zipfile import ZipFile, ZIP_DEFLATED, ZIP_STORED
import argparse
import base64
import hashlib
import json
import re
import struct

from build_compact_mobile import ROOT, VERSION, digest, write_entry
from build_mobile_720 import DATA
from mobile_webp_overlay import check_release_members

OUT = ROOT / 'output/mobile' / f'{VERSION}-进卡下载'
DEST = OUT / f'manosaba-resources-v{VERSION}-720.zip'
PERMITTED = {'.json','.png','.webp','.mp3','.mp4','.wav','.ico','.bin','.nani','.txt','.gz','.otf','.msbp','.csv'}


class Gallery(HTMLParser):
    def __init__(self):
        super().__init__()
        self.cards, self.item = [], None

    def handle_starttag(self, name, attributes):
        fields = dict(attributes)
        if name == "section":
            self.group = fields['data-group']
        if name == "figure":
            self.item = [self.group, fields["data-name"], fields["data-kind"]]
        if self.item is None:
            return
        if name == "a":
            self.item.append(fields["href"])
        if name == "img":
            self.item.extend([fields["data-src"],fields["alt"]])
        if name == "span":
            self.size = ""

    def handle_data(self, data):
        if self.item is not None and hasattr(self,'size'):
            self.size += data

    def handle_endtag(self, name):
        if self.item is not None and name == "span":
            self.item.append(self.size)
            del self.size
        if name == "figure":
            if len(self.item) != 7:
                raise ValueError("Missing gallery fields")
            self.cards.append(self.item)
            self.item = None


def portrait(payload):
    html = payload.decode("utf8")
    frames = json.loads(html.split('id="frames">')[1].split('</script>')[0])
    data = html.split('id="parts">')[1].split('</script>')[0]
    blocks, body = {}, bytearray()
    for frame in frames.values():
        chunks = []
        for a, n in frame['chunks']:
            if (a,n) not in blocks:
                raw = base64.b64decode(data[a:a+n],validate=True)
                blocks[a,n] = [len(body),len(raw)]
                body.extend(raw)
            chunks.append(blocks[a,n])
        frame["chunks"] = chunks
        png = b''.join(body[x:x+y] for x,y in chunks)
        if len(png) != frame["size"] or digest(png) != frame["sha256"]:
            raise ValueError("Changed portrait")
    head = json.dumps(frames,separators=(',',':')).encode()
    return b'MSBP001\n'+struct.pack('<I',len(head))+head+body


def build(source, destination):
    notes = source.with_suffix('.zip.sha256').read_text().split()
    with source.open('rb') as f:
        if notes != [hashlib.file_digest(f,'sha256').hexdigest(),source.name]:
            raise ValueError("Input ZIP digest")
    destination.parent.mkdir(parents=True,exist_ok=True)
    part = destination.with_suffix('.zip.partial')
    if destination.exists() or part.exists():
        raise FileExistsError(destination)
    files, stats = {}, Counter()
    with ZipFile(source) as src, ZipFile(part,'x') as out:
        table = json.loads(src.read("data-files.json"))
        if table["version"] != VERSION or table["format"] != "manosaba-data/1":
            raise ValueError("Unexpected data source")
        for n, sha in table["files"].items():
            if n == "resource/README.md":
                continue
            payload = src.read(n)
            if digest(payload) != sha:
                raise ValueError(n)
            method = src.getinfo(n).compress_type
            if n == "resource/gallery.html":
                parser = Gallery()
                parser.feed(payload.decode('utf8'))
                parser.close()
                if len(parser.cards) != 2654:
                    raise ValueError("Invalid gallery size")
                n = "resource/gallery-data.json"
                payload = json.dumps(parser.cards, ensure_ascii=False, separators=(',',':')).encode()
            elif re.fullmatch(r"resource/Characters/creature[a-z]+/portraits\.html",n):
                n = n.removesuffix(".html") + ".msbp"
                payload = portrait(payload)
                method = ZIP_STORED
            if Path(n).suffix not in PERMITTED or n in files:
                raise ValueError("Non-data or duplicate path " + n)
            files[n] = digest(payload)
            stats[Path(n).suffix] += 1
            write_entry(out,n,payload,method)
        index = json.dumps(dict(format="manosaba-media/2", version=VERSION, profile="720",files=files),
                           separators=(',',':'),ensure_ascii=False).encode()
        write_entry(out,"data-files.json",index,ZIP_DEFLATED)
    with ZipFile(part) as zipfile:
        check_release_members(zipfile.namelist())
        if (len(files)!=4734 or stats['.msbp']!=13 or len(zipfile.namelist())!=len(files)+1 or
                zipfile.read("data-files.json")!=index or part.stat().st_size>=1_000_000_000):
            raise ValueError("Failed resource selection")
        for name, sha in files.items():
            with zipfile.open(name) as stream:
                if hashlib.file_digest(stream,'sha256').hexdigest()!=sha:
                    raise ValueError("Output mismatch " + name)
    with part.open('rb') as f:
        sha = hashlib.file_digest(f,'sha256').hexdigest()
    part.rename(destination)
    receipt = dict(version=VERSION,revision=2,packages=[dict(name=destination.name,bytes=destination.stat().st_size,
        sha256=sha,index="data-files.json",indexSha256=digest(index),count=len(files))])
    with destination.with_suffix('.zip.sha256').open("x", encoding="utf8",newline="\n") as stream:
        stream.write(f"{sha}  {destination.name}\n")
    print(json.dumps(stats,indent=2))
    print(json.dumps(receipt,indent=2))
    (ROOT/'tmp'/'service-v1').mkdir(exist_ok=True,parents=True)
    (ROOT/'tmp/service-v1/media-v2.json').write_text(json.dumps(receipt,indent=2)+'\n',encoding='utf8',newline='\n')


if __name__=='__main__':
    ap=argparse.ArgumentParser(description=__doc__)
    ap.add_argument('--source',type=Path,default=DATA)
    ap.add_argument('--output',type=Path,default=DEST)
    args=ap.parse_args()
    build(args.source, args.output)
