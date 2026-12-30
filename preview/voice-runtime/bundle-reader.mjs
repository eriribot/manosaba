import {createHash} from 'node:crypto';
import {open, readFile} from 'node:fs/promises';
import path from 'node:path';
import {promisify} from 'node:util';
import {gunzip} from 'node:zlib';
import {parseFsb5, SOUND_FORMAT} from './fsb5/parse.js';
import {decodeFmodVorbisSample} from './fsb5/decode-vorbis.js';
import {loadFmodVorbisSetupPackets} from './fsb5/setup-packets.js';

// UnityFS stores each block independently. A voice normally spans only a few
// 128 KiB blocks, even when the whole chapter is hundreds of megabytes.
function unpackBlock(input, size) {
  const out = Buffer.alloc(size);
  let src = 0, dst = 0;
  function length(n) {
    if (n !== 15) return n;
    let next;
    do {
      if (src >= input.length) throw new Error('Incomplete LZ4 length');
      next = input[src++];
      n += next;
    } while (next === 255);
    return n;
  }
  while (src < input.length) {
    const token = input[src++];
    const literals = length(token >>> 4);
    if (src+literals > input.length || dst+literals > size) throw new Error('Invalid LZ4 literals');
    input.copy(out,dst,src,src+literals);
    src += literals;
    dst += literals;
    if (src === input.length) break;
    const offset = input.readUInt16LE(src);
    src += 2;
    const count = length(token & 15)+4;
    if (!offset || offset > dst || dst+count > size) throw new Error('Invalid LZ4 match');
    for (let i=0;i<count;i++,dst++) out[dst] = out[dst-offset];
  }
  if (dst !== size) throw new Error('Incomplete voice bank block');
  return out;
}

async function readAt(file, position, size) {
  const result = Buffer.allocUnsafe(size);
  let done = 0;
  while (done < size) {
    const {bytesRead} = await file.read(result,done,size-done,position+done);
    if (!bytesRead) throw new Error('Incomplete voice bank');
    done += bytesRead;
  }
  return result;
}

export function createBundleReader(root, mediaRoot = root, options = {}) {
  const defaultGlobalVoices = process.platform === 'win32'
    ? path.join(process.env.LOCALAPPDATA || path.join(process.env.USERPROFILE || '', 'AppData', 'Local'), 'Manosaba', 'voices')
    : path.join(process.env.HOME || '', '.local', 'share', 'manosaba', 'voices');
  const directories = [
    ...(Array.isArray(options.voiceDirs) ? options.voiceDirs : []),
    process.env.MANOSABA_VOICE_DIR && path.resolve(root, process.env.MANOSABA_VOICE_DIR),
    defaultGlobalVoices,
    path.join(root, 'manosaba-voices'),
    path.join(root, 'manosaba_game', 'manosaba_Data', 'StreamingAssets', 'aa', 'StandaloneWindows64'),
  ].filter(Boolean);
  const verified = new Map();
  let catalog, setups;
  async function tables() {
    return catalog ||= readFile(path.join(mediaRoot,'preview/voice-runtime/bundle-layout.json.gz'))
      .then(promisify(gunzip)).then(bytes => {
        const {version,banks} = JSON.parse(bytes);
        if (version !== 1) throw new Error('Unsupported voice seek table');
        for (const bank of Object.values(banks)) {
          let raw = 0, stored = bank.start;
          bank.blocks = bank.blocks.map(([size,bytes,compression]) => {
            const block = {raw,stored,size,bytes,compression};
            raw += size;
            stored += bytes;
            return block;
          });
        }
        return banks;
      }).catch(error => { catalog=null; throw error; });
  }
  return async function readVoice(name,id,head = false) {
    if (!/^general-voice-[a-z0-9_]+\.bundle$/.test(name)) throw new Error('Invalid voice bank');
    const bank = (await tables())[name];
    const clip = bank?.clips[id];
    if (!clip) return null;
    for (const directory of directories) {
      const location = path.join(directory,name);
      const file = await open(location,'r').catch(error => {
        if (error.code !== 'ENOENT' && error.code !== 'ENOTDIR') throw error;
      });
      if (!file) continue;
      try {
        const info = await file.stat();
        if (info.size !== bank.size) continue;
        const stamp = [info.dev,info.ino,info.mtimeMs,info.ctimeMs].join('/');
        if (verified.get(location) !== stamp) {
          const header = await readAt(file,0,Math.min(65536,info.size));
          if (createHash('sha256').update(header).digest('hex') !== bank.prefix) continue;
          verified.set(location,stamp);
        }
        if (head) return true;
        const [start,size] = clip, end = start+size;
        const blocks = bank.blocks;
        let lo = 0, hi = blocks.length;
        while (lo < hi) {
          const mid = (lo+hi) >>> 1;
          if (blocks[mid].raw + blocks[mid].size <= start) lo=mid+1;
          else hi=mid;
        }
        const parts = [];
        for (let i=lo; i<blocks.length && blocks[i].raw<end; i++) {
          const block = blocks[i];
          const bytes = await readAt(file,block.stored,block.bytes);
          const raw = block.compression ? unpackBlock(bytes,block.size) : bytes;
          parts.push(raw.subarray(Math.max(0,start-block.raw),Math.min(block.size,end-block.raw)));
        }
        const fsb = parseFsb5(Buffer.concat(parts));
        if (fsb.header.mode !== SOUND_FORMAT.VORBIS || fsb.samples.length !== 1) throw new Error('Unsupported voice clip');
        setups ||= readFile(path.join(mediaRoot,'preview/voice-runtime/fsb5/fmod_vorbis_setup_packets.bin'))
          .then(loadFmodVorbisSetupPackets).catch(error => {setups=null;throw error;});
        const ogg = decodeFmodVorbisSample(fsb.samples[0],await setups);
        return Buffer.from(await ogg.arrayBuffer());
      } finally { await file.close(); }
    }
    return null;
  };
}
