"""Index and play AudioClips from the workspace's installed copy without exporting audio files."""

import argparse
import base64
import gc
import gzip
import hashlib
import io
import json
import os
import re
import struct
import sys

import UnityPy
from lz4.block import decompress


from game_source import BUNDLES, WORKSPACE
INDEX = WORKSPACE / "resource/Audio/Voice/bundled-index.json"
VOICE_BEFORE_PATH = "/audio/voice/"
BUNDLE_NAME = re.compile(r"general-voice-[a-z0-9_]+\.bundle")
LAYOUT = WORKSPACE / "preview/voice-runtime/bundle-layout.json.gz"


def bundle_file(name):
    if not BUNDLE_NAME.fullmatch(name):
        raise ValueError("Invalid voice bundle name")
    custom = os.environ.get("MANOSABA_VOICE_DIR")
    directories = ([WORKSPACE / custom] if custom else []) + [WORKSPACE / "manosaba-voices", BUNDLES]
    for folder in directories:
        directory = folder.resolve()
        candidate = (directory / name).resolve()
        if candidate.parent != directory:
            raise ValueError("Voice bundle is outside the source directory")
        if candidate.is_file():
            return candidate
    raise FileNotFoundError(name)


def make_index():
    bundles, clips = [], {}
    for path in sorted(BUNDLES.glob("general-voice-*.bundle")):
        source = bundle_file(path.name)
        env = UnityPy.load(str(source))
        number = len(bundles)
        bundles.append(path.name)
        for address, pointer in env.container.items():
            _, sep, relative = address.lower().partition(VOICE_BEFORE_PATH)
            if not sep or pointer.deref().type.name != "AudioClip":
                continue
            key = relative.rsplit(".", 1)[0]
            clip = [number, str(pointer.path_id)]
            if key in clips:
                if clips[key][1] != clip[1]:
                    raise ValueError("Conflicting AudioClip at " + key)
                continue
            clips[key] = clip
        del env
    if not clips:
        raise ValueError("No voices found in the workspace copy")
    output = INDEX.resolve()
    if not output.is_relative_to(WORKSPACE):
        raise ValueError("Voice index is outside the workspace")
    document = {"version": 1, "bundles": bundles, "clips": dict(sorted(clips.items()))}
    temporary = output.with_suffix(".tmp")
    temporary.write_text(json.dumps(document, separators=(",", ":")), encoding="utf-8")
    temporary.replace(output)
    print(f"{len(clips)} voices from {len(bundles)} bundles")


def block_layout(source):
    """Locate the LZ4/stored blocks and resource streams in a UnityFS bank."""
    def string(stream):
        value = bytearray()
        while (byte := stream.read(1)) != b"\0":
            if not byte or len(value) > 1024:
                raise ValueError("Invalid UnityFS string")
            value.extend(byte)
        return value.decode()

    with source.open("rb") as file:
        prefix = hashlib.sha256(file.read(65536)).hexdigest()
        file.seek(0)
        if string(file) != "UnityFS" or struct.unpack(">I", file.read(4))[0] < 7:
            raise ValueError("Unsupported UnityFS version")
        string(file)
        string(file)
        size, packed, plain, flags = struct.unpack(">QIII", file.read(20))
        if size != source.stat().st_size or flags & 0x400:
            raise ValueError("Unsupported bank layout")
        data = (file.tell() + 15) & ~15
        file.seek(size - packed if flags & 0x80 else data)
        info = file.read(packed)
        if flags & 63 in (2, 3):
            info = decompress(info, uncompressed_size=plain)
        elif flags & 63:
            raise ValueError("Unsupported directory compression")
        if not flags & 0x80:
            data += packed
        if flags & 0x200:
            data = (data + 15) & ~15
    directory = io.BytesIO(info)
    directory.seek(16)
    count = struct.unpack(">I", directory.read(4))[0]
    blocks = []
    for _ in range(count):
        raw, stored, kind = struct.unpack(">IIH", directory.read(10))
        if kind & 63 not in (0, 2, 3):
            raise ValueError("Unsupported audio block compression")
        blocks.append([raw, stored, kind & 63])
    streams = {}
    for _ in range(struct.unpack(">I", directory.read(4))[0]):
        start, length, _flags = struct.unpack(">QQI", directory.read(20))
        streams[string(directory)] = (start, length)
    return {"size": size, "prefix": prefix, "start": data, "blocks": blocks}, streams


def make_layout():
    catalog = json.loads(INDEX.read_bytes())
    expected = [set() for _ in catalog["bundles"]]
    for bank, clip_id in catalog["clips"].values():
        expected[bank].add(clip_id)
    banks = {}
    for name, ids in zip(catalog["bundles"], expected, strict=True):
        path = bundle_file(name)
        layout, streams = block_layout(path)
        env = UnityPy.load(str(path))
        ranges = {}
        for obj in env.objects:
            key = str(obj.path_id)
            if obj.type.name != "AudioClip" or key not in ids:
                continue
            resource = obj.read().m_Resource
            base, length = streams[resource.m_Source.rsplit("/", 1)[-1]]
            if not 0 <= resource.m_Offset < resource.m_Offset + resource.m_Size <= length:
                raise ValueError(f"Invalid voice range in {name}")
            ranges[key] = [base + resource.m_Offset, resource.m_Size]
        if ranges.keys() != ids:
            raise ValueError(f"Voice index differs from {name}")
        banks[name] = {**layout, "clips": ranges}
        del obj, env
        gc.collect()
    payload = json.dumps({"version": 1, "banks": banks}, separators=(",", ":")).encode()
    tmp = LAYOUT.with_suffix(".tmp")
    tmp.write_bytes(gzip.compress(payload, mtime=0))
    tmp.replace(LAYOUT)
    print(f"{len(banks)} seek tables, {sum(map(len, expected))} clip ranges, {LAYOUT.stat().st_size} bytes")


class VoiceDecoder:
    def __init__(self):
        self.bundle = None
        self.env = None
        self.clips = {}

    def decode(self, name, path_id):
        if name != self.bundle:
            replacing = self.env is not None
            self.bundle, self.env, self.clips = None, None, {}
            if replacing:
                gc.collect()
            env = UnityPy.load(str(bundle_file(name)))
            self.clips = {item.path_id: item for item in env.objects if item.type.name == "AudioClip"}
            self.bundle, self.env = name, env
        samples = self.clips[int(path_id)].read().samples
        if len(samples) != 1:
            raise ValueError("Expected one waveform per voice clip")
        wav = next(iter(samples.values()))
        if not wav.startswith(b"RIFF") or wav[8:12] != b"WAVE":
            raise ValueError("Decoder did not return a WAVE stream")
        return wav


def run_worker():
    decoder = VoiceDecoder()
    for line in sys.stdin:
        token = None
        try:
            query = json.loads(line)
            token = query["id"]
            wave = decoder.decode(query["bundle"], query["pathId"])
            result = {"id": token, "wave": base64.b64encode(wave).decode("ascii")}
        except Exception as err:
            result = {"id": token, "error": str(err)}
        print(json.dumps(result, separators=(",", ":")), flush=True)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("mode", choices=("index", "layout", "worker"))
    options = parser.parse_args()
    if options.mode == "index":
        make_index()
        make_layout()
    elif options.mode == "layout":
        make_layout()
    else:
        run_worker()
