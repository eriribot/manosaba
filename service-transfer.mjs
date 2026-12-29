import {createWriteStream} from 'node:fs';
import {mkdir, readFile, rename, unlink, writeFile} from 'node:fs/promises';
import {createHash, randomUUID} from 'node:crypto';
import {Transform} from 'node:stream';
import {pipeline} from 'node:stream/promises';
import path from 'node:path';
import {library, root, lock, release, marker, entry, fileState, fileDigest, inspectMedia,
  decodeInventory, downloadsFile} from './service-media.mjs';

async function openPack(file, requireHost) {
  const stat = await entry(file);
  const candidate = stat?.isFile() && lock.packages.find(p => p.bytes === stat.size);
  if (!candidate || await fileDigest(file) !== candidate.sha256) {
    throw Error('这个资源包未通过版本和 SHA-256 核对。请使用本版配套资源。');
  }
  const yauzl = requireHost('yauzl');
  const zip = await new Promise((ok, fail) => yauzl.open(file,
    {lazyEntries:true,autoClose:false}, (e, z) => e ? fail(e) : ok(z)));
  try {
    const entries = new Map();
    await new Promise((ok, fail) => {
      zip.once('end', ok).once('error', fail).on('entry', item => {
        entries.set(item.fileName, item);
        zip.readEntry();
      });
      zip.readEntry();
    });
    const open = name => new Promise((ok, fail) =>
      zip.openReadStream(entries.get(name), (e, data) => e ? fail(e) : ok(data)));
    const index = entries.get(candidate.index);
    if (!index) throw Error('缺少资源清单。');
    const chunks = [];
    for await (const block of await open(candidate.index)) chunks.push(block);
    const raw = Buffer.concat(chunks);
    const {files, release} = decodeInventory(raw);
    if (candidate !== release || [...files.keys()].some(n => !entries.has(n))) throw Error('包内文件与资源清单不一致。');
    return {files, raw, release, open, close:() => zip.close()};
  } catch (err) {
    zip.close();
    throw err;
  }
}

async function extract(pack, name, sha) {
  const dest = path.join(root, name);
  await mkdir(path.dirname(dest), {recursive:true});
  const temp = dest + '.tmp-' + randomUUID();
  try {
    const hash = createHash('sha256');
    const tap = new Transform({transform(chunk, _, done) { hash.update(chunk); done(null,chunk); }});
    await pipeline(await pack.open(name), tap, createWriteStream(temp));
    if (hash.digest('hex') !== sha) throw Error('解压校验失败 ' + name);
    await rename(temp, dest);
  } finally {
    await unlink(temp).catch(e => { if (e.code !== 'ENOENT') throw e; });
  }
}

async function prepare(pack, apply, progress) {
  if (apply) await mkdir(root,{recursive:true});
  const name = path.join(root, marker), state = await entry(name);
  const sameMarker = state && (await readFile(name)).equals(pack.raw);
  const pending = [];
  for (const [file, sha] of pack.files) {
    const present = await fileState(file);
    if (!present || await fileDigest(present) !== sha) pending.push([file,sha]);
  }
  progress({phase:'extract',done:pack.files.size-pending.length,total:pack.files.size});
  if (!apply) return;
  for (const [i, [file, sha]] of pending.entries()) {
    await extract(pack, file, sha);
    if ((i+1)%20===0 || i+1===pending.length) progress({phase:'extract',done:pack.files.size-pending.length+i+1,total:pack.files.size});
  }
  if (!sameMarker) {
    const tmp = name + '.tmp-' + randomUUID();
    await writeFile(tmp, pack.raw);
    await rename(tmp, name);
  }
}

export async function installMedia(file, requireHost, apply = true, progress = () => {}) {
  progress({phase:'verify',done:0,total:1});
  const pack = await openPack(file, requireHost);
  try { await prepare(pack, apply, progress); } finally { pack.close(); }
  if (apply && !(await inspectMedia()).ready) throw Error('资源安装后仍不完整，请重试。');
}

export async function localAvailable() {
  const stat = await entry(downloadsFile).catch(()=>null);
  return Boolean(stat?.isFile());
}

export function remoteSource(value = process.env.MANOSABA_MEDIA_URL) {
  if (!value) return null;
  try {
    const url = new URL(value);
    if (url.protocol === 'https:' || url.protocol === 'http:') return url;
  } catch {}
  return null;
}

async function streamToZip(input, part, offset, progress, signal) {
  let received = offset;
  const meter = new Transform({transform(buf, _encoding, done) {
    received += buf.length;
    progress({phase:'transfer',done:received,total:release.bytes});
    done(null,buf);
  }});
  const sink = createWriteStream(part,{flags:offset ? 'a' : 'w'});
  await pipeline(input,meter,sink,{signal});
  return received;
}

async function download(part, progress, signal, sourceUrl) {
  const source = remoteSource(sourceUrl || process.env.MANOSABA_MEDIA_URL);
  if (!source) throw Error('未配置资源下载地址，或地址不是有效的 HTTP(S) 链接。');
  const existing = await entry(part);
  let offset = existing?.isFile() && existing.size < release.bytes ? existing.size : 0;
  const r = await fetch(source, {redirect:'follow', signal, headers:{'Accept-Encoding':'identity',
    ...(offset && {Range:'bytes='+offset+'-'})}});
  if (!r.ok || !r.body) throw Error('下载失败：HTTP ' + r.status);
  if (r.status !== 206) offset = 0;
  const received = await streamToZip(r.body, part, offset, progress, signal);
  if (received !== release.bytes) throw Error('下载不完整（' + received + ' / ' + release.bytes + ' 字节），重试可续传。');
}

export function transfers(requireHost, activate) {
  let current=null, last=null;
  const progress = value => { last=value; };
  const abort = () => { if (last?.phase==='transfer') current?.abort(); };
  async function run(kind, input) {
    if(current) throw Error('正在安装。');
    const token=current=new AbortController();
    let part, remove=false;
    try {
      await mkdir(library,{recursive:true});
      progress({phase:'transfer',done:0,total:release.bytes});
      if (kind==='local') {
        if (!(await localAvailable())) throw Error('下载目录没有找到 ' + release.name + '。');
        part=downloadsFile;
      } else if(kind==='download') {
        part=path.join(library,'.'+release.sha256+'.part');
        await download(part,progress,token.signal,typeof input==='string'?input:'');
        remove=true;
      } else if(kind==='upload'){
        part=path.join(library,'.'+randomUUID()+'.part');
        remove=true;
        await streamToZip(input,part,0,progress,token.signal);
      } else throw Error('未知来源：' + kind);
      await installMedia(part,requireHost,true,progress);
      await activate();
      progress({phase:'ready',done:release.count,total:release.count});
    } catch(err) {
      console.error('[manosaba] 资源安装失败：', err);
      progress({phase:'error',code:token.signal.aborted?'cancelled':'failed',message:err.message});
      throw err;
    } finally {
      if (remove && part) await unlink(part).catch(()=>{});
      current=null;
    }
  }
  return {run, abort, busy:()=>Boolean(current), state:()=>last};
}
