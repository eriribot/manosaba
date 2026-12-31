import {createWriteStream} from 'node:fs';
import {mkdir, readFile, rename, unlink, writeFile} from 'node:fs/promises';
import {createHash, randomUUID} from 'node:crypto';
import {Transform} from 'node:stream';
import {pipeline} from 'node:stream/promises';
import path from 'node:path';
import {
  library as defaultLibrary, root as defaultRoot, lock, release, marker, entry, fileState, fileDigest,
  inspectMedia, inspectEdition, decodeInventory, decodePatchInventory, downloadsFile, downloadsDir,
  resolveLibrary, resolveVoicesRoot, getEdition, previousEdition, inspectPatches, announced, getVoicesCatalog, setActiveEdition,
  patchMarker, diskFreeBytes, cleanOrphanTemps, readMediaConfig, mergeRemotePatches, getLocalChangelog,
} from './service-media.mjs';

async function openPack(file, requireHost, expectedMeta) {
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
  if (!stat?.isFile() || !candidate || stat.size !== candidate.bytes || await fileDigest(file) !== candidate.sha256) {
    throw Error('这个资源包未通过版本和 SHA-256 核对。请使用本版配套资源。');
  }
  const yauzl = requireHost('yauzl');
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
  await mkdir(path.dirname(dest), {recursive: true});
  const temp = dest + '.tmp-' + randomUUID();
  try {
    const hash = createHash('sha256');
    const tap = new Transform({transform(chunk, _, done) { hash.update(chunk); done(null, chunk); }});
    await pipeline(await pack.open(name), tap, createWriteStream(temp));
    if (hash.digest('hex') !== sha) throw Error('解压校验失败 ' + name);
    await rename(temp, dest);
  } finally {
    await unlink(temp).catch(e => { if (e.code !== 'ENOENT') throw e; });
  }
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
  for (const [file, sha] of pack.files) {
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
  }
  const total = totalCount ?? pack.files.size;
  const alreadyDone = baseOffset + (pack.files.size - pending.length);
  progress({phase: 'extract', done: alreadyDone, total});
  if (!apply) return {skippedModified};
  for (const [i, [file, sha, existingPath]] of pending.entries()) {
    if (existingPath && conflictBackupDir) {
      const bk = path.join(conflictBackupDir, file);
      await mkdir(path.dirname(bk), {recursive: true});
      await writeFile(bk, await readFile(existingPath));
    }
    await extract(pack, destRoot, file, sha);
    if ((i + 1) % 20 === 0 || i + 1 === pending.length) {
      progress({phase: 'extract', done: alreadyDone + i + 1, total});
    }
  }
  if (writeMarker && !sameMarker) {
    const tmp = mPath + '.tmp-' + randomUUID();
    await writeFile(tmp, pack.raw);
    await rename(tmp, mPath);
  }
  return {skippedModified, conflictBackupDir: conflictBackupDir && pending.some(p => p[2]) ? conflictBackupDir : null};
}

export async function installMedia(file, requireHost, apply = true, progress = () => {}) {
  progress({phase: 'verify', done: 0, total: 1});
  const pack = await openPack(file, requireHost);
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

async function streamToFile(input, part, offset, expectedBytes, progress, signal, extra = {}) {
  let received = offset;
  const meter = new Transform({transform(buf, _encoding, done) {
    received += buf.length;
    progress({phase: 'transfer', done: received, total: expectedBytes, ...extra});
    done(null, buf);
  }});
  const sink = createWriteStream(part, {flags: offset ? 'a' : 'w'});
  await pipeline(input, meter, sink, {signal});
  return received;
}

// 支持 302 重定向、Range 断点续传、断流自动退避重试（最多 3 次）与最终 SHA-256 核对。
export async function downloadFile(urlObj, partPath, expectedBytes, expectedSha, progress, signal, extra = {}) {
  const maxRetries = 3;
  let lastErr;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    if (signal?.aborted) throw signal.reason || Error('下载已取消');
    try {
      const existing = await entry(partPath);
      let offset = existing?.isFile() && existing.size < expectedBytes ? existing.size : 0;
      if (existing?.isFile() && existing.size === expectedBytes) {
        if (!expectedSha || await fileDigest(partPath) === expectedSha) return partPath;
        await unlink(partPath).catch(() => {});
        offset = 0;
      }
      const r = await fetch(releaseRequestUrl(urlObj,'sha256',expectedSha), {
        redirect: 'follow',
        signal,
        headers: {'Accept-Encoding': 'identity', ...(offset && {Range: 'bytes=' + offset + '-'})},
      });
      if (!r.ok || !r.body) {
        const isGh404 = r.status === 404 && String(urlObj.hostname || '').includes('github.com');
        throw Error(isGh404
          ? '下载失败：HTTP 404（若仓库当前处于私有测试阶段，请等待开放公开或先使用本地压缩包导入）'
          : '下载失败：HTTP ' + r.status);
      }
      if (r.status !== 206) offset = 0;
      const received = await streamToFile(r.body, partPath, offset, expectedBytes, progress, signal, extra);
      if (received !== expectedBytes) {
        throw Error('下载不完整（' + received + ' / ' + expectedBytes + ' 字节）');
      }
      if (expectedSha) {
        progress({phase: 'verify', done: 0, total: 1, ...extra});
        const actual = await fileDigest(partPath);
        if (actual !== expectedSha) {
          await unlink(partPath).catch(() => {});
          throw Error('下载文件 SHA-256 校验失败，已清理坏包并准备重试。');
        }
      }
      return partPath;
    } catch (err) {
      lastErr = err;
      if (signal?.aborted || attempt === maxRetries) break;
      await new Promise(resolve => setTimeout(resolve, 600 * (attempt + 1)));
    }
  }
  throw Error(lastErr?.message || '下载失败，请重试续传。');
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
  const progress = value => { last = value; };
  const abort = () => { if (last?.phase === 'transfer') current?.abort(); };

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

    const maxPart = Math.max(...ed.parts.map(p => p.bytes));
    if (kind === 'download') {
      await checkDiskBudget(lib, ed.totalBytes + maxPart, ed.label);
    } else if (kind === 'upload') {
      await checkDiskBudget(lib, ed.totalBytes + maxPart, ed.label);
    } else {
      await checkDiskBudget(lib, ed.totalBytes, ed.label);
    }

    let singleIndex;
    const mergedFiles = {};
    let extractedOffset = 0;

    for (let i = 0; i < ed.parts.length; i++) {
      const partMeta = ed.parts[i];
      const extra = {edition: editionId, partIndex: i + 1, partTotal: ed.parts.length, file: partMeta.name};
      let zipPath, removeAfter = false;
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
          zipPath = path.join(lib, '.' + partMeta.sha256 + '.part');
          progress({phase: 'transfer', done: 0, total: partMeta.bytes, ...extra});
          await downloadFile(urlObj, zipPath, partMeta.bytes, partMeta.sha256, progress, signal, extra);
          // 下载中断保留已收的数据。只在整卷校验成功后进入解压、清理流程。
          removeAfter = true;
        } else if (kind === 'upload') {
          if (ed.parts.length > 1) throw Error('多卷资源请使用下载目录导入或远端 URL 下载。');
          zipPath = path.join(lib, '.' + randomUUID() + '.part');
          removeAfter = true;
          await streamToFile(inputStream, zipPath, 0, partMeta.bytes, progress, signal, extra);
        } else {
          throw Error('未知来源：' + kind);
        }

        progress({phase: 'verify', done: 0, total: 1, ...extra});
        const pack = await openPack(zipPath, requireHost, partMeta);
        try {
          await prepare(pack, destRoot, true, p => progress({...p, ...extra}), {
            writeMarker: false,
            baseOffset: extractedOffset,
            totalCount: ed.count,
          });
          // 单卷清单按打包时的原始顺序计算摘要。只有多卷才需要排序合并。
          if (ed.parts.length === 1) singleIndex = pack.raw;
          else for (const [f, s] of pack.files) mergedFiles[f] = s;
          extractedOffset += pack.files.size;
        } finally {
          pack.close();
        }
      } finally {
        // 边下边解边删：当前卷解压完立刻删临时包，避免双卷同时占手机空间
        if (removeAfter && zipPath) await unlink(zipPath).catch(() => {});
      }
    }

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
    return check;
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
      let zipPath, removeAfter = false;
      try {
        if (kind === 'local') {
          zipPath = path.join(downloadsDir, p.name);
          if (!(await entry(zipPath))?.isFile()) throw Error('下载目录缺少补丁 ' + p.name);
        } else {
          const resolved = await resolveDownloadSource(sourceUrl);
          const urlObj = resolved.url && resolvePartUrl(resolved.url.href, p.name, false);
          if (!urlObj) throw Error('未配置补丁下载地址。');
          zipPath = path.join(lib, '.' + p.sha256 + '.part');
          await downloadFile(urlObj, zipPath, p.bytes, p.sha256, progress, signal, extra);
          removeAfter = true;
        }
        const pack = await openPack(zipPath, requireHost, p);
        try {
          await prepare(pack, destDir, true, pr => progress({...pr, ...extra}), {
            writeMarker: true,
            markerName: patchMarker,
          });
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
    const lib = await resolveLibrary();
    const target = options.target || 'edition';
    const editionId = options.edition || '720';
    try {
      if (target === 'patches') {
        await installPatches(kind, typeof input === 'string' ? input : '', editionId, token.signal, lib);
        await activate(undefined);
      } else if (target === 'voices') {
        await installVoices(typeof input === 'string' ? input : '', options.voiceScope || 'all', token.signal, lib);
        await activate(undefined);
      } else {
        await installEditionParts(editionId, kind, typeof input === 'string' ? input : '',
          typeof input === 'string' ? null : input, token.signal, lib);
        await activate(editionId);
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
