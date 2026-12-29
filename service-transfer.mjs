import {createWriteStream} from 'node:fs';
import {link, mkdir, readFile, statfs, unlink, writeFile} from 'node:fs/promises';
import {DatabaseSync} from 'node:sqlite';
import {createHash,randomUUID} from 'node:crypto';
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
    {lazyEntries:true,autoClose:false,strictFileNames:true}, (e, z) => e ? fail(e) : ok(z)));
  try {
    const entries = new Map();
    await new Promise((ok, fail) => {
      zip.once('end', ok).once('error', fail).on('entry', item => {
        const mode = (item.externalFileAttributes >>> 16) & 0xf000;
        if (entries.has(item.fileName) || (mode && mode !== 0x8000) || item.uncompressedSize > 256 * 1024**2) {
          fail(Error('不支持的 ZIP 条目。'));
          return;
        }
        entries.set(item.fileName, item);
        zip.readEntry();
      });
      zip.readEntry();
    });
    const open = name => new Promise((ok, fail) =>
      zip.openReadStream(entries.get(name), (e, data) => e ? fail(e) : ok(data)));
    const index = entries.get(candidate.index);
    if (!index || index.uncompressedSize > 16 * 1024**2) throw Error('缺少资源清单。');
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

// A complete file becomes visible only after its digest is verified. link() is
// exclusive: a file created by the user during extraction is never replaced.
async function extract(pack, name, sha) {
  const dest = path.join(root, name);
  await mkdir(path.dirname(dest), {recursive:true});
  if (await fileState(name)) throw Error('安装时目标发生变化 ' + name);
  const temp = dest + '.tmp-' + randomUUID();
  try {
    const hash = createHash('sha256');
    const tap = new Transform({transform(chunk, _, done) { hash.update(chunk); done(null,chunk); }});
    await pipeline(await pack.open(name), tap, createWriteStream(temp, {flags:'wx'}));
    if (hash.digest('hex') !== sha) throw Error('解压校验失败 ' + name);
    await link(temp, dest);
  } finally {
    await unlink(temp).catch(e => { if (e.code !== 'ENOENT') throw e; });
  }
}

async function prepare(pack, apply, progress) {
  if (apply) {
    await ensureLibrary();
    await mkdir(root,{recursive:true});
    if (!(await entry(root)).isDirectory()) throw Error('资源目录不可用。');
  }
  const name = path.join(root, marker), state = await entry(name);
  if (state && (!state.isFile() || state.size !== pack.raw.length || !(await readFile(name)).equals(pack.raw))) {
    throw Error('本目录已经使用另一套资源，请给新版本单独建立空目录。');
  }
  const pending = [], dirs = new Set();
  for (const [file, sha] of pack.files) {
    const present = await fileState(file, dirs);
    if (!present) pending.push([file,sha]);
    else if (await fileDigest(present) !== sha) throw Error('已保留本地改动，请换一个空目录安装 ' + file);
  }
  progress({phase:'extract',done:pack.files.size-pending.length,total:pack.files.size});
  if (!apply) return;
  for (const [i, [file, sha]] of pending.entries()) {
    await extract(pack, file, sha);
    if ((i+1)%20===0 || i+1===pending.length) progress({phase:'extract',done:pack.files.size-pending.length+i+1,total:pack.files.size});
  }
  if (!state) {
    const tmp = name + '.tmp-' + randomUUID();
    await writeFile(tmp, pack.raw, {flag:'wx'});
    try { await link(tmp, name); } finally { await unlink(tmp); }
  }
}

async function ensureLibrary() {
  await mkdir(library,{recursive:true});
  if (!(await entry(library)).isDirectory()) throw Error('资源目录不能指向链接。');
}

export async function installMedia(file, requireHost, apply = true, progress = () => {}) {
  progress({phase:'verify',done:0,total:1});
  const pack = await openPack(file, requireHost);
  try { await prepare(pack, apply, progress); } finally { pack.close(); }
  if (apply && !(await inspectMedia()).ready) throw Error('请核对资源文件。');
}

export async function localAvailable() {
  const stat = await entry(downloadsFile).catch(()=>null);
  return Boolean(stat?.isFile() && stat.size === release.bytes);
}

export function remoteSource() {
  // Set by the operator only. A card or browser cannot supply a URL.
  const raw = process.env.MANOSABA_MEDIA_URL;
  if (!raw) return null;
  try {
    const url = new URL(raw);
    if (url.username || url.password || url.hash) return null;
    if (url.protocol === 'https:' || (url.protocol === 'http:' && ['127.0.0.1','[::1]','localhost'].includes(url.hostname))) return url;
  } catch {}
  return null;
}

async function streamToZip(input, part, offset, progress, signal) {
  let received = offset;
  const meter = new Transform({transform(buf, _encoding, done) {
    received += buf.length;
    if (received > release.bytes) return done(Error('文件过大。'));
    progress({phase:'transfer',done:received,total:release.bytes});
    done(null,buf);
  }});
  const sink = createWriteStream(part,{flags:offset ? 'a' : 'wx',mode:0o600});
  await pipeline(input,meter,sink,{signal});
  if (received !== release.bytes) throw Error('传输不完整。');
}

// Resume a partially fetched package only for an exact range response. Redirect
// targets are limited to the same origin or the GitHub release-asset CDN.
async function download(part,progress,signal) {
  const source = remoteSource();
  if (!source) throw Error('未配置下载地址。');
  const existing = await entry(part);
  if (existing && (!existing.isFile() || existing.size>release.bytes)) throw Error('临时路径冲突。');
  let offset = existing?.size || 0;
  if (offset === release.bytes) return;
  let url = source;
  for (let jump=0;jump<=4;jump++){
    const r=await fetch(url,{redirect:'manual',signal,headers:{'Accept-Encoding':'identity',
      ...(offset && {Range:'bytes='+offset+'-'})}});
    if ([301,302,303,307,308].includes(r.status)) {
      await r.body?.cancel();
      if (!r.headers.has('location')) throw Error('下载地址无效。');
      const next = new URL(r.headers.get('location'),url);
      const approved = next.origin === source.origin ||
        (source.hostname==='github.com' && next.protocol==='https:' && next.port==='' &&
          ['release-assets.githubusercontent.com','objects.githubusercontent.com'].includes(next.hostname));
      if (!approved || next.username || next.password) throw Error('下载地址不受信任。');
      url=next;
      continue;
    }
    if (r.status!==200 && r.status!==206) { await r.body?.cancel(); throw Error('资源暂时不可用。'); }
    if (r.status===206 && r.headers.get('content-range')!=='bytes '+offset+'-'+(release.bytes-1)+'/'+release.bytes) {
      await r.body?.cancel(); throw Error('断点范围不匹配。');
    }
    if (r.status===200) offset=0;
    if (r.headers.has('content-length') && Number(r.headers.get('content-length'))!==release.bytes-offset) {
      await r.body?.cancel(); throw Error('长度不符。');
    }
    if (existing && !offset) await unlink(part);
    await streamToZip(r.body,part,offset,progress,signal);
    return;
  }
  throw Error('重定向过多。');
}

export function transfers(requireHost, activate) {
  let current=null, last=null;
  const progress = value => { last=value; };
  const abort = () => { if (last?.phase==='transfer') current?.abort(); };
  async function run(kind, request) {
    if(current) throw Error('正在安装。');
    const token=current=new AbortController();
    let handle,part,remove=false;
    try {
      await ensureLibrary();
      const lockFile=path.join(library,'.install-'+release.sha256+'.sqlite3');
      if ((await entry(lockFile))?.isSymbolicLink()) throw Error('锁文件被占用。');
      handle=new DatabaseSync(lockFile);
      try { handle.exec('BEGIN EXCLUSIVE'); } catch { throw Object.assign(Error('正在安装。'),{code:'EEXIST'}); }
      const disk=await statfs(library);
      if (disk.bavail * disk.bsize < (kind==='local'?1_150_000_000:2_150_000_000)) {
        throw Error('空间不足。');
      }
      progress({phase:'transfer',done:0,total:release.bytes});
      if (kind==='local') {
        if (!(await localAvailable())) throw Error('下载目录没有配套 ZIP。');
        part=downloadsFile;
      } else if(kind==='download') {
        part=path.join(library,'.'+release.sha256+'.part');
        await download(part,progress,token.signal);
        remove=true;
      } else if(kind==='upload'){
        part=path.join(library,'.'+randomUUID()+'.part');
        remove=true;
        await streamToZip(request,part,0,progress,token.signal);
      } else throw Error('未知来源。');
      await installMedia(part,requireHost,true,progress);
      await activate();
      progress({phase:'ready',done:release.count,total:release.count});
    } catch(err) {
      // Respond with stable error categories, never a pathname, provider URL or credential.
      const code = token.signal.aborted?'cancelled':err.code==='EEXIST'?'locked':
        err.code==='ENOSPC'||err.message==='空间不足。'?'space':
        /SHA-256|校验|长度不符/.test(err.message)?'checksum':/改动|另一套|占用/.test(err.message)?'conflict':
        last?.phase==='transfer'?'transfer_failed':'install_failed';
      progress({phase:'error',code});
      throw Error(code);
    } finally {
      if (remove && part) await unlink(part).catch(()=>{});
      handle?.close();
      current=null;
    }
  }
  return {run, abort, busy:()=>Boolean(current), state:()=>last};
}
