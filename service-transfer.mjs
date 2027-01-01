import {createWriteStream} from 'node:fs';
import {mkdir, readFile, rename, unlink, writeFile} from 'node:fs/promises';
import {createHash, randomUUID} from 'node:crypto';
import {Transform} from 'node:stream';
import {pipeline} from 'node:stream/promises';
import {setTimeout as delay} from 'node:timers/promises';
import path from 'node:path';
import {
  library as defaultLibrary, root as defaultRoot, lock, release, zipReader, marker, entry, fileState, fileDigest,
  inspectMedia, inspectEdition, decodeInventory, decodePatchInventory, downloadsFile, downloadsDir,
  resolveLibrary, resolveVoicesRoot, getEdition, previousEdition, inspectPatches, announced, getVoicesCatalog, setActiveEdition,
  patchMarker, diskFreeBytes, cleanOrphanTemps, readMediaConfig, mergeRemotePatches, getLocalChangelog,
} from './service-media.mjs';

const unchanged = (a,b) => a?.isFile() && b?.isFile() &&
  a.dev===b.dev && a.ino===b.ino && a.size===b.size && a.mtimeMs===b.mtimeMs && a.ctimeMs===b.ctimeMs;

// Only reuse a check made on this file in the same installation. Nothing
// received from the browser, or cached across invocations, is a receipt.
async function verifyDisk(file, before, total, progress, signal) {
  progress({phase:'verify',done:0,total});
  const sha = await fileDigest(file,done=>{
    signal?.throwIfAborted();
    progress({phase:'verify',done,total});
  });
  if(!unchanged(before,await entry(file)))throw Error('核对期间文件发生变化，请等写入结束后再试。');
  return sha;
}

async function openPack(file, requireHost, expectedMeta, progress=()=>{}, verified) {
  const stat = await entry(file);
  let candidate = expectedMeta || null;
  if (!candidate) {
    candidate = stat?.isFile() && lock.packages.find(p => p.bytes === stat.size);
    if (!candidate) {
      for (const ed of [...Object.values(lock.editions||{}),...Object.values(lock.previousEditions||{})]) {
        const hit = ed.parts.find(p => p.bytes === stat?.size);
        if (hit) { candidate = hit; break; }
      }
    }
  }
  if (!stat?.isFile() || !candidate || stat.size !== candidate.bytes ||
      (!(verified?.sha===candidate.sha256 && unchanged(verified.stat,stat)) &&
      await verifyDisk(file,stat,candidate.bytes,progress) !== candidate.sha256)) {
    throw Error((expectedMeta?.name || '这个资源包')+' 未通过版本和 SHA-256 核对。请确认下载已完成，只重新获取不符的文件。');
  }
  progress({phase:'index'});
  const yauzl = zipReader(requireHost);
  const zip = await new Promise((ok, fail) => yauzl.open(file,
    {lazyEntries: true, autoClose: false}, (e, z) => e ? fail(e) : ok(z)));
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
    const indexName = candidate.index || 'data-files.json';
    const index = entries.get(indexName);
    if (!index) throw Error('缺少资源清单。');
    const chunks = [];
    for await (const block of await open(indexName)) chunks.push(block);
    const raw = Buffer.concat(chunks);
    const decoded = indexName === 'patch-files.json'
      ? decodePatchInventory(raw, candidate)
      : decodeInventory(raw);
    if (decoded.files && [...decoded.files.keys()].some(n => !entries.has(n))) {
      throw Error('包内文件与资源清单不一致。');
    }
    return {files: decoded.files, raw, decoded, open, close: () => zip.close()};
  } catch (err) {
    zip.close();
    throw err;
  }
}

async function extract(pack, destRoot, name, sha) {
  const dest = path.join(destRoot, name);
  const dir=path.dirname(dest), dirs=pack.dirs??=new Map();
  if(!dirs.has(dir))dirs.set(dir,mkdir(dir,{recursive:true}));
  await dirs.get(dir);
  const temp = dest + '.tmp-' + randomUUID();
  try {
    const hash = createHash('sha256');
    const tap = new Transform({transform(chunk, _, done) { hash.update(chunk); done(null, chunk); }});
    await pipeline(await pack.open(name), tap, createWriteStream(temp));
    if (hash.digest('hex') !== sha) throw Error('解压校验失败 ' + name);
    await rename(temp, dest);
  } catch(error) {
    await unlink(temp).catch(()=>{});
    throw error;
  }
}

// Drain in-flight work before closing a ZIP or reporting an error. Never queue
// thousands of inflate streams, particularly on Termux / Luker.
const lanes = process.platform==='android' || process.platform==='ios' ||
  process.env.TERMUX_VERSION || process.env.PREFIX?.includes('com.termux/') ? 2 : 4;
async function eachLimited(items, visit, count=lanes) {
  let cursor=0, failure;
  async function worker(){
    while(!failure && cursor<items.length){
      const i=cursor++;
      try { await visit(items[i],i); } catch(e) { failure??=e; }
    }
  }
  await Promise.all(Array.from({length:Math.min(count,items.length)},worker));
  if(failure)throw failure;
}

async function prepare(pack, destRoot, apply, progress, {
  writeMarker = true, markerName = marker, baseOffset = 0, totalCount,
  overwriteModified = false, backupRoot = null,
} = {}) {
  if (apply) await mkdir(destRoot, {recursive: true});
  const mPath = path.join(destRoot, markerName);
  const state = await entry(mPath);
  const sameMarker = state && (await readFile(mPath)).equals(pack.raw);
  const pending = [];
  const skippedModified = [];
  const conflictBackupDir = backupRoot ? path.join(backupRoot, 'media-conflict-' + new Date().toISOString().replace(/[:.]/g, '-')) : null;
  const total = totalCount ?? pack.files.size;
  let scanned=0;
  progress({phase:'scan',done:baseOffset,total});
  await eachLimited([...pack.files],async ([file,sha])=>{
    const present = await fileState(file, destRoot);
    if (!present) {
      pending.push([file, sha, null]);
    } else if (await fileDigest(present) !== sha) {
      if (overwriteModified) {
        pending.push([file, sha, present]);
      } else {
        // 默认补装保护玩家自改图片：不覆盖已存在但内容不同的受管文件
        skippedModified.push(file);
      }
    }
    if(++scanned%32===0 || scanned===pack.files.size)progress({phase:'scan',done:baseOffset+scanned,total});
  });
  const alreadyDone = baseOffset + (pack.files.size - pending.length);
  progress({phase: 'extract', done: alreadyDone, total});
  if (!apply) return {skippedModified};
  let completed=0;
  await eachLimited(pending,async ([file,sha,existingPath])=>{
    if (existingPath && conflictBackupDir) {
      const bk = path.join(conflictBackupDir, file);
      await mkdir(path.dirname(bk), {recursive: true});
      await writeFile(bk, await readFile(existingPath));
    }
    await extract(pack, destRoot, file, sha);
    if (++completed % 10 === 0 || completed === pending.length) {
      progress({phase: 'extract', done: alreadyDone + completed, total});
    }
  });
  if (writeMarker && !sameMarker) {
    const tmp = mPath + '.tmp-' + randomUUID();
    await writeFile(tmp, pack.raw);
    await rename(tmp, mPath);
  }
  return {skippedModified, conflictBackupDir: conflictBackupDir && pending.some(p => p[2]) ? conflictBackupDir : null};
}

export async function installMedia(file, requireHost, apply = true, progress = () => {}) {
  const pack = await openPack(file, requireHost, undefined, progress);
  const targetRoot = pack.decoded.edition
    ? path.join(await resolveLibrary(), pack.decoded.edition.baseId)
    : defaultRoot;
  try { await prepare(pack, targetRoot, apply, progress); } finally { pack.close(); }
  if (apply && !(await inspectMedia({edition: pack.decoded.editionId})).ready) {
    throw Error('资源安装后仍不完整，请重试。');
  }
}

async function hasVolumes(ed) {
  if(!ed)return false;
  for(const part of ed.parts) {
    const s=await entry(path.join(downloadsDir,part.name)).catch(()=>null);
    if(!s?.isFile()||s.size!==part.bytes)return false;
  }
  return true;
}

export async function localAvailable(editionId) {
  const ed = editionId ? getEdition(editionId) : null;
  if (!ed) {
    const stat = await entry(downloadsFile).catch(() => null);
    return Boolean(stat?.isFile());
  }
  return await hasVolumes(ed)||await hasVolumes(previousEdition(editionId));
}

const disabledTokens = new Set(['none', 'off', 'disabled', 'false']);

function isValidHttpUrl(value) {
  if (!value || typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (!trimmed || disabledTokens.has(trimmed.toLowerCase())) return null;
  try {
    const url = new URL(trimmed);
    if (url.protocol === 'https:' || url.protocol === 'http:') return url;
  } catch {}
  return null;
}

export function defaultRemoteUrl() {
  const envVal = process.env.MANOSABA_MEDIA_URL;
  if (typeof envVal === 'string') {
    const trimmed = envVal.trim();
    if (disabledTokens.has(trimmed.toLowerCase())) return null;
    if (trimmed) return isValidHttpUrl(trimmed);
  }
  return isValidHttpUrl(lock.downloadBaseUrl);
}

export function remoteSource(value) {
  if (value !== undefined) return isValidHttpUrl(value);
  return defaultRemoteUrl();
}

export async function resolveDownloadSource(explicitUrl) {
  if (typeof explicitUrl === 'string' && explicitUrl.trim()) {
    const parsed = isValidHttpUrl(explicitUrl);
    return {url: parsed, mode: parsed ? 'explicit' : 'disabled'};
  }
  const envVal = process.env.MANOSABA_MEDIA_URL;
  if (typeof envVal === 'string') {
    const trimmed = envVal.trim();
    if (disabledTokens.has(trimmed.toLowerCase())) return {url: null, mode: 'disabled'};
    if (trimmed) {
      const parsed = isValidHttpUrl(trimmed);
      return {url: parsed, mode: parsed ? 'env' : 'disabled'};
    }
  }
  try {
    const cfg = await readMediaConfig();
    if (typeof cfg?.downloadBaseUrl === 'string' && cfg.downloadBaseUrl.trim()) {
      const parsed = isValidHttpUrl(cfg.downloadBaseUrl);
      if (parsed) return {url: parsed, mode: 'custom'};
    }
  } catch {}
  const fallback = isValidHttpUrl(lock.downloadBaseUrl);
  return {url: fallback, mode: fallback ? 'default' : 'disabled'};
}

let manifestCache = null;
const manifestTtlMs = 10 * 60 * 1000;

function compareSemver(a, b) {
  const pa = String(a || '0').split('.').map(n => Number.parseInt(n, 10) || 0);
  const pb = String(b || '0').split('.').map(n => Number.parseInt(n, 10) || 0);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const d = (pa[i] || 0) - (pb[i] || 0);
    if (d !== 0) return d;
  }
  return 0;
}

export async function resolveManifestUrl(explicitUrl) {
  if (typeof explicitUrl === 'string' && explicitUrl.trim()) return isValidHttpUrl(explicitUrl);
  if (process.env.MANOSABA_MANIFEST_URL) return isValidHttpUrl(process.env.MANOSABA_MANIFEST_URL);
  const envBase = process.env.MANOSABA_MEDIA_URL;
  if (typeof envBase === 'string' && envBase.trim()) {
    if (disabledTokens.has(envBase.trim().toLowerCase())) return null;
    const baseUrl = isValidHttpUrl(envBase);
    if (baseUrl) {
      const dir = baseUrl.href.endsWith('/') ? baseUrl.href : baseUrl.href + '/';
      return new URL('release-manifest.json', dir);
    }
  }
  return isValidHttpUrl(lock.manifestUrl) ||
    (isValidHttpUrl(lock.downloadBaseUrl) ? new URL('release-manifest.json', lock.downloadBaseUrl) : null);
}

// GitHub 同名附件替换后，网络中仍可能短暂复用旧的 302。不要动镜像或已签名的地址。
export function releaseRequestUrl(source,key,value) {
  if (!value || source?.origin!=='https://github.com' || source.search ||
      !/^\/[^/]+\/[^/]+\/releases\/download\//.test(source.pathname)) return source;
  const target=new URL(source.href);
  target.searchParams.set(key,String(value));
  return target;
}

export async function fetchRemoteManifest({force = false, url, cachedOnly = false} = {}) {
  const now = Date.now();
  const gate = Date.parse(lock.changelog?.[0]?.noticeAt);
  if (manifestCache && (now < manifestCache.fetchedAt || (manifestCache.fetchedAt < gate && now >= gate) ||
      now >= manifestCache.result.retryAt)) manifestCache = null;
  if (!force && !url && manifestCache && now - manifestCache.fetchedAt < manifestTtlMs) {
    return manifestCache.result;
  }
  if (cachedOnly) return null;
  const target = await resolveManifestUrl(url);
  if (!target) {
    return {reachable: false, reason: 'disabled', manifest: null, checkedAt: new Date(now).toISOString()};
  }
  const checkedAt = new Date(now).toISOString();
  try {
    const r = await fetch(releaseRequestUrl(target,'check',now), {
      redirect: 'follow',
      signal: AbortSignal.timeout(5000),
      headers: {Accept: 'application/json', 'Cache-Control': 'no-cache'},
    });
    if (!r.ok) {
      const reason = r.status === 404 && target.hostname.includes('github.com')
        ? 'private_or_missing' : 'http_' + r.status;
      const result = {reachable: false, reason, status: r.status, manifest: null, checkedAt};
      if (!url) manifestCache = {fetchedAt: now, result};
      return result;
    }
    const data = await r.json();
    if (data?.schema !== 'manosaba-release/1' || typeof data.version !== 'string') {
      const result = {reachable: false, reason: 'invalid_manifest', manifest: null, checkedAt};
      if (!url) manifestCache = {fetchedAt: now, result};
      return result;
    }
    if (!announced(data,now)) {
      const result={reachable:true,reason:'scheduled',manifest:null,checkedAt,retryAt:Date.parse(data.noticeAt)};
      if(!url)manifestCache={fetchedAt:now,result};
      return result;
    }
    const comparison=compareSemver(data.version,lock.version);
    if (comparison<0 || (comparison===0 && Number(data.revision||0)<Number(lock.revision||0))) {
      if (!url) manifestCache=null;
      return {reachable:false,reason:'stale_manifest',manifest:null,checkedAt};
    }
    mergeRemotePatches(data.patches);
    const result = {reachable: true, reason: 'ok', manifest: data, checkedAt};
    if (!url) manifestCache = {fetchedAt: now, result};
    return result;
  } catch (err) {
    const result = {reachable: false, reason: err.name === 'TimeoutError' ? 'timeout' : 'offline', manifest: null, checkedAt};
    if (!url) manifestCache = {fetchedAt: now, result};
    return result;
  }
}

export function buildUpdatesPayload(remoteResult, now=Date.now()) {
  const localChangelog = getLocalChangelog(now);
  const manifest = announced(remoteResult?.manifest,now) ? remoteResult?.manifest || null : null;
  const nextNotice = Math.min(...(lock.changelog || []).map(n=>Date.parse(n.noticeAt)).filter(t=>t>now),
    ...[remoteResult?.retryAt,Date.parse(remoteResult?.manifest?.noticeAt)].filter(t=>t>now));
  const latestVersion = manifest?.version || lock.version;
  const latestRevision = Number(manifest?.revision || lock.revision || 0);
  const cmp = compareSemver(latestVersion, lock.version);
  const hasUpdate = cmp > 0 || (cmp === 0 && latestRevision > Number(lock.revision || 0));
  // 旧发布源的工程日志不能盖掉本机的玩家版号。
  const remoteNotes = Array.isArray(manifest?.changelog)
    ? manifest.changelog.filter(v=>announced(v,now) && typeof v?.version==='string' && /^[1-9]\d*\.\d{2}$/.test(v.version)) : [];
  const current = cmp===0 && latestRevision===Number(lock.revision || 0);
  const changelog = (hasUpdate || current) && remoteNotes.length ? remoteNotes : localChangelog;
  return {
    ...(Number.isFinite(nextNotice) && {nextNoticeAt:new Date(nextNotice).toISOString()}),
    currentVersion: lock.version,
    currentRevision: Number(lock.revision || 0),
    latestVersion,
    latestRevision,
    hasUpdate,
    remoteReachable: Boolean(remoteResult?.reachable),
    remoteReason: remoteResult?.reason || 'unchecked',
    checkedAt: remoteResult?.checkedAt || null,
    changelog,
  };
}

export function resolvePartUrl(baseValue, filename, isSingle = false) {
  const url = baseValue !== undefined ? isValidHttpUrl(baseValue) : defaultRemoteUrl();
  if (!url) return null;
  if (isSingle && !url.pathname.endsWith('/') && url.pathname.endsWith('.zip')) return url;
  const baseStr = url.href.endsWith('/') ? url.href : url.href + '/';
  return new URL(filename, baseStr);
}

function transferMeter(progress, total, offset, extra) {
  let sample=Date.now(), base=offset, speed=0;
  return done=>{
    const now=Date.now(), span=now-sample;
    if(span>=450){
      const rate=(done-base)*1000/span;
      speed=Math.round(speed ? speed*.6+rate*.4 : rate);
      sample=now; base=done;
    }
    progress({phase:'transfer',done,total,speed,offset,...extra});
  };
}

async function streamToFile(input, part, offset, expectedBytes, progress, signal, extra = {}, hash) {
  let received = offset;
  const report=transferMeter(progress,expectedBytes,offset,extra);
  report(offset);
  const meter = new Transform({transform(buf, _encoding, done) {
    received += buf.length;
    if(received>expectedBytes)return done(Error('返回的文件超过本版大小。'));
    hash?.update(buf);
    report(received);
    done(null, buf);
  }});
  const sink = createWriteStream(part, {flags: offset ? 'a' : 'w',highWaterMark:512*1024});
  await pipeline(input, meter, sink, {signal});
  return received;
}

const rangeError = () => Object.assign(Error('下载源返回的分段位置不符，改为整卷重试。'),{badRange:true});
async function fetchSpan(url, start, end, total, bounded, signal) {
  const headers={'Accept-Encoding':'identity'};
  if(start || bounded)headers.Range='bytes='+start+'-'+(bounded?end:'');
  const r=await fetch(url,{redirect:'follow',signal,headers});
  const length=r.headers.get('content-length');
  const encoding=r.headers.get('content-encoding');
  // Check every offset and total before opening the destination for append.
  // A 200 is allowed only as a full restart. Never join it to a partial file.
  if(r.status===416 || (r.status===206 &&
      (r.headers.get('content-range')?.trim().toLowerCase()!=='bytes '+start+'-'+end+'/'+total ||
       length!==null && Number(length)!==end-start+1)))throw rangeError();
  if(![200,206].includes(r.status) || !r.body)throw Error('下载失败，HTTP '+r.status);
  if(encoding && encoding.toLowerCase()!=='identity')throw rangeError();
  if(r.status===200 && (r.headers.has('content-range') || length!==null && Number(length)!==total))throw rangeError();
  return r;
}

// Two in-flight ranges, bounded RAM, contiguous writes. No sparse or
// preallocated .part ever looks complete after a crash. Reuse the CDN redirect
// only inside this request; a retry resolves a fresh URL.
const spanBytes=8*1024*1024;
async function* orderedSpans(first,start,total,signal,touch,report){
  let received=start;
  async function* readSpan(pos, response) {
    const end=Math.min(total,pos+spanBytes)-1;
    const r=response || await fetchSpan(first.url,pos,end,total,true,signal);
    if(r.status!==206)throw rangeError();
    let filled=0;
    for await(const chunk of r.body){
      touch();
      filled+=chunk.length;
      if(filled>end-pos+1)throw rangeError();
      received+=chunk.length;
      report(received);
      yield chunk;
    }
    if(filled!==end-pos+1)throw Error('分段传输中断');
  }
  async function bufferSpan(pos){
    const block=Buffer.allocUnsafe(Math.min(spanBytes,total-pos));
    let filled=0;
    for await(const chunk of readSpan(pos)){
      block.set(chunk,filled);
      filled+=chunk.length;
    }
    return block;
  }
  const queue=[];
  let next=start+spanBytes;
  function schedule(){
    if(next>=total)return;
    const part=bufferSpan(next);
    // A later request may fail while the earlier one is still being read.
    part.catch(()=>{});
    queue.push(part);
    next+=spanBytes;
  }
  schedule();
  // Persist the first prefix right away even on a very slow connection.
  yield* readSpan(start,first);
  while(queue.length){
    schedule();
    yield await queue.shift();
  }
}

async function receive(url, file, offset, total, progress, signal, extra, parallel, idleMs, hash){
  const abort=new AbortController();
  const cancel=()=>abort.abort(signal.reason);
  signal?.addEventListener('abort',cancel,{once:true});
  // Per idle interval, never a deadline for the entire archive.
  const timer=setTimeout(()=>abort.abort(Error('下载长时间未收到数据')),idleMs);
  const touch=()=>timer.refresh();
  try{
    signal?.throwIfAborted();
    const end=parallel?Math.min(total,offset+spanBytes)-1:total-1;
    const r=await fetchSpan(url,offset,end,total,parallel,abort.signal);
    touch();
    const multi=parallel && r.status===206;
    const meta={...extra,parallel:multi};
    if(r.status===200 && offset){
      meta.reason='下载源不支持续传，已改为从头下载这一卷。';
      offset=0;
    }
    async function* single(){
      for await(const chunk of r.body){ touch(); yield chunk; }
    }
    const input=multi?orderedSpans(r,offset,total,abort.signal,touch,
      transferMeter(progress,total,offset,meta)):single();
    const received=await streamToFile(input,file,offset,total,multi?()=>{}:progress,abort.signal,meta,hash);
    if(received!==total)throw Error('下载不完整（'+received+' / '+total+' 字节）');
  }catch(error){
    if(abort.signal.aborted)throw abort.signal.reason;
    throw error;
  }finally{
    clearTimeout(timer);
    abort.abort();
    signal?.removeEventListener('abort',cancel);
  }
}

// All callers retain a full disk check. Fresh transfers additionally hash in
// flight, so a bad response need not be reread. A resumed file includes its
// existing prefix in the disk pass. Only this module can reuse the receipt.
async function downloadVerified(urlObj, partPath, expectedBytes, expectedSha, progress, signal, extra={}, options={}) {
  const maxRetries=3;
  const url=releaseRequestUrl(urlObj,'sha256',expectedSha);
  let restart=false,reason='',badCopies=0;
  let parallel=Boolean(options.parallel && expectedSha && expectedBytes>=2*spanBytes);
  for(let attempt=0; ; attempt++){
    signal?.throwIfAborted();
    const info={...extra,attempt,reason};
    const tell=p=>progress({...info,...p});
    try{
      const existing=await entry(partPath);
      const size=existing?.isFile()?existing.size:0;
      let offset=!restart && size<expectedBytes?size:0;
      if(!restart && size===expectedBytes){
        if(!expectedSha || await verifyDisk(partPath,existing,expectedBytes,p=>tell({...p,cached:true}),signal)===expectedSha)
          return {sha:expectedSha,stat:existing};
        await unlink(partPath);
        info.reason='本地暂存包核对不符，重新下载这一卷。';
      }
      const multi=parallel && expectedBytes-offset>=2*spanBytes;
      tell({phase:'transfer',done:offset,total:expectedBytes,offset,parallel:multi});
      const live=expectedSha && !offset ? createHash('sha256'):null;
      await receive(url,partPath,offset,expectedBytes,progress,signal,info,multi,options.idleMs??45000,live);
      const stat=await entry(partPath);
      if(!stat?.isFile() || stat.size!==expectedBytes)throw Error('落盘大小不符，请检查剩余空间。');
      if(expectedSha && ((live && live.digest('hex')!==expectedSha) ||
          await verifyDisk(partPath,stat,expectedBytes,tell,signal)!==expectedSha)){
        await unlink(partPath);
        badCopies++;
        throw Object.assign(Error('SHA-256 核对不符，已丢弃损坏的暂存包。'),{badCopy:true});
      }
      return {sha:expectedSha,stat};
    }catch(err){
      if(signal?.aborted)throw signal.reason || err;
      if(['ENOSPC','EACCES','EPERM','EROFS','EDQUOT','EISDIR'].includes(err.code))throw err;
      if(attempt>=maxRetries || badCopies>=2)throw Error((extra.file?extra.file+' · ':'')+(err.message || '下载失败，请重试。'));
      restart=Boolean(err.badRange || err.badCopy);
      reason=err.badRange || err.badCopy ? err.message : '传输中断，将从已保存的位置重试。';
      parallel=false;
      tell({phase:'retry',reason,attempt:attempt+1,maxRetries});
      await delay(600*(attempt+1),undefined,{signal});
    }
  }
}

export async function downloadFile(urlObj, partPath, expectedBytes, expectedSha, progress, signal, extra={}, options={}) {
  await downloadVerified(urlObj,partPath,expectedBytes,expectedSha,progress,signal,extra,options);
  return partPath;
}

async function checkDiskBudget(dir, requiredBytes, label) {
  const free = await diskFreeBytes(dir);
  if (free === null) return;
  const reserve = 150 * 1024 * 1024; // 保留 150 MB 系统缓冲
  if (free < requiredBytes + reserve) {
    const needGB = ((requiredBytes + reserve) / 1e9).toFixed(2);
    const freeGB = (free / 1e9).toFixed(2);
    throw Error(`磁盘空间不足：安装${label}建议至少剩余 ${needGB} GB，当前可用 ${freeGB} GB。可先清理旧版资源或断点缓存。`);
  }
}

export function advertisedEdition(id,manifest){
  const current=getEdition(id),previous=previousEdition(id);
  if(!current || !previous)return current;
  const advertised=manifest?.components?.media?.[id==='720'?'baseId720':'baseIdFull'];
  if(advertised===previous.baseId || (lock.cloudUsesPrevious && advertised!==current.baseId))return previous;
  return current;
}

export function transfers(requireHost, activate) {
  let current = null, last = null;
  const progress = value => { last = {...value,updatedAt:Date.now()}; };
  const abort = () => { if (['transfer','retry'].includes(last?.phase)) current?.abort(); };

  // Keep the first volume's pinned inventory instead of another gigabyte of
  // compressed data. It is never an activation marker. Revalidate on retry.
  async function installedPart(lib,destRoot,part) {
    const index=path.join(lib,'.'+part.sha256+'.part-index');
    const file=await entry(index);
    if(!file?.isFile() || file.size>8*1024*1024)return;
    const bytes=await readFile(index);
    if(createHash('sha256').update(bytes).digest('hex')!==part.indexSha256)return;
    const {files}=decodeInventory(bytes);
    let valid=true,done=0;
    await eachLimited([...files],async ([name,sha])=>{
      if(!valid)return;
      const existing=await fileState(name,destRoot);
      if(!existing || await fileDigest(existing)!==sha)valid=false;
      if(++done%16===0)progress({phase:'scan',done,total:files.size,file:part.name,cached:true});
    });
    if(valid)return files;
  }

  async function installEditionParts(editionId, kind, sourceUrl, inputStream, signal, lib) {
    let ed = getEdition(editionId);
    const old=previousEdition(editionId);
    if(ed&&old&&kind==='local'&&!await hasVolumes(ed)&&await hasVolumes(old))ed=old;
    if(ed&&old&&kind==='download'){
      const source=await resolveDownloadSource(sourceUrl);
      if(source.mode==='default'){
        // During a release, existing players can already get the program and
        // dictionary while the new full archives are still being verified.
        // Accept only either of the two inventories pinned in this program.
        const remote=await fetchRemoteManifest();
        ed=advertisedEdition(editionId,remote?.manifest);
      }
    }
    if (!ed) throw Error('未知的资源档位：' + editionId);
    const destRoot = path.join(lib, ed.baseId);
    await mkdir(lib, {recursive: true});
    await cleanOrphanTemps(lib);

    const mergedFiles = {};
    let extractedOffset = 0, firstPart=0;
    const staged=p=>path.join(lib,'.'+p.sha256+'.part');
    const completed=ed.parts.slice(0,-1).map(p=>staged(p)+'-index');
    if(kind==='download'){
      for(const part of ed.parts.slice(0,-1)){
        const previous=await installedPart(lib,destRoot,part);
        if(!previous)break;
        for(const [name,sha] of previous)mergedFiles[name]=sha;
        extractedOffset+=previous.size;
        firstPart++;
      }
    }
    const pending=ed.parts.slice(firstPart);
    const maxPart = Math.max(...pending.map(p => p.bytes));
    if (kind === 'download') {
      const sizes=await Promise.all(pending.map(async part=>{
        const info=await entry(staged(part));
        return info?.isFile() && info.size<=part.bytes ? part.bytes-info.size : part.bytes;
      }));
      await checkDiskBudget(lib, pending.reduce((n,p)=>n+p.bytes,0)+Math.max(...sizes), ed.label);
    } else if (kind === 'upload') {
      await checkDiskBudget(lib, ed.totalBytes + maxPart, ed.label);
    } else {
      await checkDiskBudget(lib, ed.totalBytes, ed.label);
    }

    let singleIndex;
    for (let i = firstPart; i < ed.parts.length; i++) {
      const partMeta = ed.parts[i];
      const extra = {edition: editionId, partIndex: i + 1, partTotal: ed.parts.length, file: partMeta.name};
      const report=p=>progress({...p,...extra});
      let zipPath, verified;
      try {
        if (kind === 'local') {
          zipPath = path.join(downloadsDir, partMeta.name);
          if (!(await entry(zipPath))?.isFile()) {
            throw Error('下载目录缺少 ' + partMeta.name + '。');
          }
        } else if (kind === 'download') {
          const resolved = await resolveDownloadSource(sourceUrl);
          const urlObj = resolved.url && resolvePartUrl(resolved.url.href, partMeta.name, ed.parts.length === 1);
          if (!urlObj) throw Error('未配置资源下载地址，或地址不是有效的 HTTP(S) 链接。');
          zipPath = staged(partMeta);
          const parallel=resolved.mode==='default' && urlObj.origin==='https://github.com' &&
            process.env.MANOSABA_DOWNLOAD_LANES!=='1';
          verified=await downloadVerified(urlObj,zipPath,partMeta.bytes,partMeta.sha256,progress,signal,extra,{parallel});
        } else if (kind === 'upload') {
          if (ed.parts.length > 1) throw Error('多卷资源请使用下载目录导入或远端 URL 下载。');
          zipPath = path.join(lib, '.' + randomUUID() + '.part');
          await streamToFile(inputStream, zipPath, 0, partMeta.bytes, progress, signal, extra);
        } else {
          throw Error('未知来源：' + kind);
        }

        const pack = await openPack(zipPath, requireHost, partMeta,report,verified);
        try {
          await prepare(pack, destRoot, true, report, {
            writeMarker: false,
            baseOffset: extractedOffset,
            totalCount: ed.count,
          });
          // 单卷清单按打包时的原始顺序计算摘要。只有多卷才需要排序合并。
          if (ed.parts.length === 1) singleIndex = pack.raw;
          else for (const [f, s] of pack.files) mergedFiles[f] = s;
          extractedOffset += pack.files.size;
          if(kind==='download' && i<ed.parts.length-1) {
            const temp=completed[i]+'.tmp-'+randomUUID();
            try{
              await writeFile(temp,pack.raw,{flag:'wx'});
              await rename(temp,completed[i]);
            }catch(error){
              await unlink(temp).catch(()=>{});
              throw error;
            }
          }
        } finally {
          pack.close();
        }
        if(kind==='download' && i<ed.parts.length-1)await unlink(zipPath).catch(()=>{});
      } catch(error) {
        error.message='第 '+(i+1)+'/'+ed.parts.length+' 卷 · '+(error.message.includes(partMeta.name)?'':partMeta.name+' · ')+error.message;
        throw error;
      } finally {
        // Uploads have a browser-owned original. Validated downloads stay on
        // disk until installation succeeds, including the final inventory.
        if (kind==='upload' && zipPath) await unlink(zipPath).catch(() => {});
      }
    }

    progress({phase:'finalize',edition:editionId});
    const sortedFiles = Object.fromEntries(Object.entries(mergedFiles).sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0));
    const combinedJson = singleIndex ?? JSON.stringify({
      format: 'manosaba-media/2',
      version: lock.version,
      profile: ed.profile,
      files: sortedFiles,
    });
    if (createHash('sha256').update(combinedJson).digest('hex') !== ed.indexSha256) {
      throw Error('安装清单与该画质的版本记录不一致。');
    }
    const markPath = path.join(destRoot, marker);
    const tmp = markPath + '.tmp-' + randomUUID();
    await writeFile(tmp, combinedJson, 'utf8');
    await rename(tmp, markPath);
    const check = await inspectEdition(editionId, {lib});
    if (!check.ready) throw Error('资源安装后仍不完整，请重试。');
    await setActiveEdition(editionId, lib);
    return kind==='download' ? [...completed,staged(ed.parts.at(-1))] : [];
  }

  async function installPatches(kind, sourceUrl, activeProfile, signal, lib) {
    const patches = (await inspectPatches(activeProfile,{lib,verify:true})).filter(p=>!p.ready);
    if (!patches.length) return;
    const pRoot = path.join(lib, 'patches');
    await mkdir(pRoot, {recursive: true});
    for (let i = 0; i < patches.length; i++) {
      const p = patches[i];
      const destDir = path.join(pRoot, p.id);
      const extra = {target: 'patches', partIndex: i + 1, partTotal: patches.length, file: p.name};
      let zipPath, verified, removeAfter = false;
      try {
        if (kind === 'local') {
          zipPath = path.join(downloadsDir, p.name);
          if (!(await entry(zipPath))?.isFile()) throw Error('下载目录缺少补丁 ' + p.name);
        } else {
          const resolved = await resolveDownloadSource(sourceUrl);
          const urlObj = resolved.url && resolvePartUrl(resolved.url.href, p.name, false);
          if (!urlObj) throw Error('未配置补丁下载地址。');
          zipPath = path.join(lib, '.' + p.sha256 + '.part');
          verified=await downloadVerified(urlObj,zipPath,p.bytes,p.sha256,progress,signal,extra);
        }
        const pack = await openPack(zipPath,requireHost,p,pr=>progress({...pr,...extra}),verified);
        try {
          await prepare(pack, destDir, true, pr => progress({...pr, ...extra}), {
            writeMarker: true,
            markerName: patchMarker,
          });
          removeAfter = kind==='download';
        } finally {
          pack.close();
        }
      } finally {
        if (removeAfter && zipPath) await unlink(zipPath).catch(() => {});
      }
    }
  }

  async function installVoices(sourceUrl, voiceScope, signal, lib) {
    const catalog = getVoicesCatalog();
    if (!catalog.files.length) return;
    const vRoot = await resolveVoicesRoot(lib);
    await mkdir(vRoot, {recursive: true});
    const wanted = catalog.files.filter(f => !voiceScope || voiceScope === 'all' || f.act === voiceScope);
    let needBytes = 0;
    const pending = [];
    for (const f of wanted) {
      const dest = path.join(vRoot, f.name);
      const st = await entry(dest);
      if (st?.isFile() && st.size === f.bytes) continue;
      pending.push(f);
      needBytes += f.bytes;
    }
    if (!pending.length) return;
    await checkDiskBudget(vRoot, needBytes, '原声语音包');
    for (let i = 0; i < pending.length; i++) {
      const f = pending[i];
      const resolved = await resolveDownloadSource(sourceUrl);
      const urlObj = resolved.url && resolvePartUrl(resolved.url.href, f.name, false);
      if (!urlObj) throw Error('未配置语音包下载地址。');
      const partPath = path.join(vRoot, '.' + f.name + '.part');
      const dest = path.join(vRoot, f.name);
      const extra = {target: 'voices', partIndex: i + 1, partTotal: pending.length, file: f.name};
      progress({phase: 'transfer', done: 0, total: f.bytes, ...extra});
      await downloadFile(urlObj, partPath, f.bytes, f.sha256, progress, signal, extra);
      await rename(partPath, dest);
    }
  }

  async function run(kind, input, options = {}) {
    if (current) throw Error('正在安装。');
    const token = current = new AbortController();
    progress({phase:'prepare'});
    const target = options.target || 'edition';
    const editionId = options.edition || '720';
    try {
      const lib = await resolveLibrary();
      if (target === 'patches') {
        await installPatches(kind, typeof input === 'string' ? input : '', editionId, token.signal, lib);
        await activate(undefined);
      } else if (target === 'voices') {
        await installVoices(typeof input === 'string' ? input : '', options.voiceScope || 'all', token.signal, lib);
        await activate(undefined);
      } else {
        const cleanup=await installEditionParts(editionId, kind, typeof input === 'string' ? input : '',
          typeof input === 'string' ? null : input, token.signal, lib);
        progress({phase:'activate',edition:editionId});
        await activate(editionId);
        for(const file of cleanup)await unlink(file).catch(()=>{});
      }
      progress({phase: 'ready', done: (getEdition(editionId) || release).count, total: (getEdition(editionId) || release).count});
    } catch (err) {
      console.error('[manosaba] 资源安装失败：', err);
      progress({phase: 'error', code: token.signal.aborted ? 'cancelled' : 'failed', message: err.message});
      throw err;
    } finally {
      current = null;
    }
  }

  return {run, abort, busy: () => Boolean(current), state: () => last};
}
