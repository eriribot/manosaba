// 世界书 3-way 安全差量热更（自动备份 + 全字段签名 + 无基线不覆盖 + 尊重玩家删除）
// 与 Node 服务/前端一键自更新（预检 + 待重启标记 + Luker iPad 入口适配）。
import {createHash, randomUUID} from 'node:crypto';
import {mkdir, readFile, rename, unlink, writeFile, copyFile, access, constants} from 'node:fs/promises';
import {execFileSync} from 'node:child_process';
import path from 'node:path';
import {fileURLToPath, pathToFileURL} from 'node:url';
import {
  announced, entry, fileDigest, zipReader, mediaMember, downloadsDir, optionalDownloadError, resolveLibrary, lock,
} from './service-media.mjs';
import {downloadFile, resolveDownloadSource, resolvePartUrl} from './service-transfer.mjs';

const defaultServiceRoot = fileURLToPath(new URL('.', import.meta.url));
const defaultBaselineHashesPath = path.join(defaultServiceRoot, 'worldbook-baseline.json');
const requiredServiceFiles = [
  'index.mjs',
  'install.mjs',
  'service-media.mjs',
  'service-transfer.mjs',
  'service-assets.json',
  'resource/rolecard/tavern-extension/manifest.json',
];
const lukerSkipFiles = new Set(['install.mjs', 'INSTALL.md']);
const unifiedFiles = [
  'service-runtime.mjs', 'service-updater.mjs', 'service-luker.mjs', 'luker-worldbook.mjs',
  'resource/rolecard/install-extension.mjs', 'preview/js/package.json',
  'luker/node_modules/yauzl/index.js', 'luker/node_modules/yauzl/fd-slicer.js',
  'luker/node_modules/buffer-crc32/index.js', 'luker/node_modules/pend/index.js',
];

let restartPending = false;
export function isRestartPending() { return restartPending; }
export function _resetRestartPendingForTest() { restartPending = false; }

function stamp() {
  return new Date().toISOString().replace(/[:.]/g, '-');
}

function safeWorldName(name) {
  if (typeof name !== 'string') return '魔裁百破 · 酒馆演出';
  const cleaned = name.trim().replace(/[\\/:*?"<>|\x00-\x1f]/g, '');
  if (!cleaned || cleaned === '.' || cleaned === '..') return '魔裁百破 · 酒馆演出';
  return cleaned;
}

function normalizeEntriesMap(book) {
  const out = new Map();
  if (!book || typeof book !== 'object' || !book.entries) return out;
  if (Array.isArray(book.entries)) {
    for (const e of book.entries) {
      if (!e || typeof e !== 'object') continue;
      const key = String(e.uid ?? e.id ?? '');
      if (key) out.set(key, e);
    }
    return out;
  }
  if (typeof book.entries === 'object') {
    for (const [k, e] of Object.entries(book.entries)) {
      if (e && typeof e === 'object') out.set(String(k), e);
    }
  }
  return out;
}

function canonicalize(val) {
  if (Array.isArray(val)) return val.map(canonicalize);
  if (val && typeof val === 'object') {
    const out = {};
    for (const k of Object.keys(val).sort()) out[k] = canonicalize(val[k]);
    return out;
  }
  return val;
}

// 1.19 在打开编辑器时补空对象，1.20 则迁移成空数组。真实筛选和深度角色参与比较。
function isEmptyFilter(f) {
  if (Array.isArray(f)) return f.length === 0;
  return f && f.isExclude === false && Array.isArray(f.names) && !f.names.length &&
    Array.isArray(f.tags) && !f.tags.length && Object.keys(f).length === 3;
}

export function entrySignature(e, legacy = false) {
  const payload = {};
  if (e && typeof e === 'object') {
    for (const k of Object.keys(e).sort()) {
      if (k === 'uid' || k === 'id') continue;
      if (!legacy && k === 'characterFilter' && isEmptyFilter(e[k])) continue;
      // 保留 r4 官方基线原有的 role: 0 表示。
      payload[k] = !legacy && k === 'role' && e.position !== 4 && e.role === null ? 0 : canonicalize(e[k]);
    }
  }
  return createHash('sha256').update(JSON.stringify(payload)).digest('hex').slice(0, 16);
}

export function mergeWorldbookDelta(currentBook, incomingBook, {
  baselineBook = null, baselineHashes: explicitHashes = null, forceOverwrite = false, restoreEmpty = false, version, revision,
} = {}) {
  if (!incomingBook || typeof incomingBook !== 'object' || !incomingBook.entries || typeof incomingBook.entries !== 'object') {
    throw Error('新版世界书格式无效（缺少 entries 字段）。');
  }
  const incomingMap = normalizeEntriesMap(incomingBook);
  if (!incomingMap.size) throw Error('新版世界书条目为空，已中止覆盖。');

  const currentMap = normalizeEntriesMap(currentBook);
  const currentExt = (currentBook && typeof currentBook.extensions === 'object' && !Array.isArray(currentBook.extensions))
    ? {...currentBook.extensions} : {};
  const savedHashes = (currentExt.manosaba_base_hashes && typeof currentExt.manosaba_base_hashes === 'object')
    ? currentExt.manosaba_base_hashes : null;

  const baselineHashes = {};
  if (savedHashes) {
    Object.assign(baselineHashes, savedHashes);
  } else if (explicitHashes && typeof explicitHashes === 'object') {
    Object.assign(baselineHashes, explicitHashes);
  } else if (baselineBook) {
    for (const [id, ent] of normalizeEntriesMap(baselineBook)) {
      baselineHashes[id] = entrySignature(ent);
    }
  }
  const respectDeletions = currentBook != null && !(restoreEmpty && currentMap.size === 0);

  const mergedEntries = {};
  const newBaseHashes = {};
  const preservedList = [];
  let added = 0, updated = 0, unchanged = 0, preservedCustom = 0, preservedUserAdded = 0, skippedDeleted = 0;

  // 1. 遍历新版官方条目
  for (const [id, incEntry] of incomingMap) {
    const incSig = entrySignature(incEntry);
    if (!currentMap.has(id)) {
      // 如果基线里有该 UID 且当前用户书里没有，说明玩家主动删除了这条官方条目 → 尊重删除不强行复活
      if (respectDeletions && Object.hasOwn(baselineHashes, id) && !forceOverwrite) {
        newBaseHashes[id] = baselineHashes[id];
        skippedDeleted++;
        continue;
      }
      mergedEntries[id] = structuredClone(incEntry);
      newBaseHashes[id] = incSig;
      added++;
      continue;
    }

    const curEntry = currentMap.get(id);
    const curSig = entrySignature(curEntry);
    if (curSig === incSig) {
      mergedEntries[id] = structuredClone(curEntry);
      newBaseHashes[id] = incSig;
      unchanged++;
      continue;
    }

    const baseSig = Object.hasOwn(baselineHashes, id) ? baselineHashes[id] : null;
    // 严格 3-way 安全规则：仅在明确存在旧基线且当前条目仍等于旧基线时才自动更新；
    // 无基线、玩家自建撞号 UID、或玩家修改了任意字段时一律保留现有条目！
    const safeToAutoUpdate = Boolean(baseSig && (curSig === baseSig || entrySignature(curEntry, true) === baseSig));
    if (safeToAutoUpdate || forceOverwrite) {
      mergedEntries[id] = structuredClone(incEntry);
      newBaseHashes[id] = incSig;
      updated++;
    } else {
      mergedEntries[id] = structuredClone(curEntry);
      if (baseSig) newBaseHashes[id] = baseSig;
      preservedCustom++;
      preservedList.push({
        uid: id,
        comment: curEntry.comment || incEntry.comment || '',
        reason: baseSig ? 'user_edited' : 'conflict_no_baseline',
      });
    }
  }

  // 2. 原样保留玩家自建的非撞号条目
  for (const [id, curEntry] of currentMap) {
    if (incomingMap.has(id)) continue;
    mergedEntries[id] = structuredClone(curEntry);
    preservedUserAdded++;
  }

  const incomingExt = (incomingBook.extensions && typeof incomingBook.extensions === 'object' && !Array.isArray(incomingBook.extensions))
    ? incomingBook.extensions : {};
  const merged = {
    ...(currentBook && typeof currentBook === 'object' ? currentBook : {}),
    name: currentBook?.name || incomingBook.name || '魔裁百破 · 酒馆演出',
    extensions: {
      ...currentExt,
      manosaba_version: version || incomingExt.manosaba_version || lock.version,
      manosaba_revision: Number(revision ?? incomingExt.manosaba_revision ?? lock.revision ?? 0),
      manosaba_base_hashes: newBaseHashes,
      manosaba_updated_at: new Date().toISOString(),
    },
    entries: mergedEntries,
  };

  return {
    merged,
    stats: {
      added,
      updated,
      unchanged,
      preservedCustom,
      preservedUserAdded,
      skippedDeleted,
      preservedList,
      totalEntries: Object.keys(mergedEntries).length,
      version: merged.extensions.manosaba_version,
      revision: merged.extensions.manosaba_revision,
    },
  };
}

function validateFileMeta(meta, label) {
  if (!meta || typeof meta !== 'object') throw Error(`缺少${label}更新元数据。`);
  if (typeof meta.name !== 'string' || !mediaMember(meta.name)) throw Error(`${label}文件名无效。`);
  if (!Number.isSafeInteger(meta.bytes) || meta.bytes <= 0) throw Error(`${label}字节数无效。`);
  if (typeof meta.sha256 !== 'string' || !/^[0-9a-f]{64}$/.test(meta.sha256)) throw Error(`${label} SHA-256 摘要无效。`);
}

// 同一 ZIP 的摘要不能内嵌。离线清单由服主放在服务入口旁或显式指定，不能由请求指定。
function localManifestPath() {
  return process.env.MANOSABA_RELEASE_MANIFEST
    ? path.resolve(process.env.MANOSABA_RELEASE_MANIFEST) : path.join(defaultServiceRoot, 'release-manifest.json');
}

export async function resolveServiceMeta(remote, manifestFile = localManifestPath()) {
  if (!announced(remote)) return null;
  if (remote?.components?.service) return remote.components.service;
  const raw = await readFile(manifestFile, 'utf8').catch(err => {
    if (err.code === 'ENOENT') return null;
    throw err;
  });
  if (!raw) return null;
  let data;
  try { data = JSON.parse(raw); } catch { return null; }
  const meta = data?.components?.service;
  if (!announced(data) || data?.schema !== 'manosaba-release/1' || !meta || meta.version !== data.version ||
      meta.revision !== data.revision || meta.name !== 'manosaba-node-v' + data.version + '.zip' ||
      !mediaMember(meta.name) || !Number.isSafeInteger(meta.bytes) || meta.bytes < 1 ||
      !/^[0-9a-f]{64}$/.test(meta.sha256)) return null;
  return meta;
}

async function fetchAssetFile(meta, sourceUrl, label, progress) {
  validateFileMeta(meta, label);
  // 私有发布或离线时，程序和世界书都可随清单放在服务目录，仍按各自摘要核验。
  const dirs = new Set([downloadsDir, path.dirname(localManifestPath())]);
  let mismatched = false;
  for (const dir of dirs) {
    const localCandidate = path.join(dir, meta.name);
    const localStat = dir===downloadsDir ? await entry(localCandidate).catch(optionalDownloadError) : await entry(localCandidate);
    if (!localStat?.isFile()) continue;
    const matches = localStat.size === meta.bytes && (dir===downloadsDir ?
      await fileDigest(localCandidate).catch(optionalDownloadError) : await fileDigest(localCandidate)) === meta.sha256;
    if (matches) {
      return {filePath: localCandidate, cleanup: false};
    }
    mismatched = true;
  }
  const resolved = await resolveDownloadSource(sourceUrl);
  const urlObj = resolved.url && resolvePartUrl(resolved.url.href, meta.name, false);
  if (!urlObj && mismatched) throw Error(`本地${label}与发布清单的大小或 SHA-256 不一致。`);
  if (!urlObj) throw Error(`未配置有效的${label}下载地址。`);
  const lib = await resolveLibrary();
  await mkdir(lib, {recursive: true});
  const tmpFile = path.join(lib, '.' + meta.sha256 + '.update.part');
  await downloadFile(urlObj, tmpFile, meta.bytes, meta.sha256, progress || (() => {}), undefined, {file: meta.name});
  return {filePath: tmpFile, cleanup: true};
}

async function loadBundledBaselineHashes(baselineHashesPath, currentBook) {
  try {
    const raw = JSON.parse(await readFile(baselineHashesPath, 'utf8'));
    if (!raw?.hashes || typeof raw.hashes !== 'object') return null;
    // 先更新程序、后首次同步时，旧卡没有已保存的基线。只认同一 UID 的旧版完整签名。
    // mergeWorldbookDelta 仍优先使用账号上次同步的基线，避免覆盖玩家后来改回的内容。
    if (raw.previousHashes && !currentBook?.extensions?.manosaba_base_hashes) {
      const entries=normalizeEntriesMap(currentBook);
      let previousBook=false;
      for (const [id,row] of entries) {
        const earlier=raw.earlierHashes?.[id];
        if (!Object.hasOwn(raw.hashes,id) || (!Object.hasOwn(raw.previousHashes,id) && !Array.isArray(earlier))) continue;
        const signature=entrySignature(row);
        if (raw.previousHashes[id]===signature || (Array.isArray(earlier) && earlier.includes(signature))) {
          raw.hashes[id]=signature;
          previousBook=true;
        }
      }
      // 旧卡从未同步过时，用已知旧条目或旧修订号确认版本。空书、用户删条与占号均不覆盖。
      const revision=currentBook?.extensions?.manosaba_revision;
      if (entries.size && Array.isArray(raw.addedIds) &&
          (Number.isSafeInteger(revision) ? revision<=raw.previousRevision : previousBook)) {
        for(const id of raw.addedIds) if(!entries.has(id)) delete raw.hashes[id];
      }
    }
    return raw.hashes;
  } catch {
    return null;
  }
}

export async function updateUserWorldbook({
  userDirs, worldName, incomingMeta, sourceUrl, forceOverwrite = false, restoreEmpty = false,
  baselineBookPath = null, baselineHashesPath = defaultBaselineHashesPath, useBundledBaseline = true, progress,
}) {
  if (!userDirs?.worlds || !userDirs?.root) throw Error('缺少当前酒馆账号目录，请登录后重试。');
  validateFileMeta(incomingMeta, '世界书');
  const resolvedName = safeWorldName(worldName || incomingMeta.worldName);
  const worldsDir = path.resolve(userDirs.worlds);
  const targetFile = path.resolve(worldsDir, resolvedName + '.json');
  if (!targetFile.startsWith(worldsDir + path.sep)) throw Error('非法世界书路径。');

  const asset = await fetchAssetFile(incomingMeta, sourceUrl, '世界书', progress);
  try {
    const incomingRaw = await readFile(asset.filePath, 'utf8');
    const incomingBook = JSON.parse(incomingRaw);
    let currentBook = null, oldRaw = null;
    let backupPath = null;
    const exists = await entry(targetFile);
    if (exists?.isFile()) {
      oldRaw = await readFile(targetFile, 'utf8');
      currentBook = JSON.parse(oldRaw);
      const backupDir = path.resolve(userDirs.root, 'manosaba-backups');
      await mkdir(backupDir, {recursive: true});
      backupPath = path.join(backupDir, `worldbook-${stamp()}-${randomUUID()}.json`);
      await writeFile(backupPath, oldRaw, 'utf8');
    }

    let baselineBook = null;
    let baselineHashes = null;
    if (baselineBookPath && (await entry(baselineBookPath))?.isFile()) {
      baselineBook = JSON.parse(await readFile(baselineBookPath, 'utf8'));
    } else if (useBundledBaseline && baselineHashesPath) {
      baselineHashes = await loadBundledBaselineHashes(baselineHashesPath, currentBook);
    }

    const {merged, stats} = mergeWorldbookDelta(currentBook, incomingBook, {
      baselineBook,
      baselineHashes,
      forceOverwrite: Boolean(forceOverwrite),
      restoreEmpty: restoreEmpty === true,
      version: incomingMeta.version,
      revision: incomingMeta.revision,
    });

    await mkdir(worldsDir, {recursive: true});
    const tmp = targetFile + '.tmp-' + randomUUID();
    try {
      await writeFile(tmp, JSON.stringify(merged, null, 2) + '\n', 'utf8');
      const latest = await readFile(targetFile, 'utf8').catch(err => {
        if (err.code === 'ENOENT') return null;
        throw err;
      });
      if (latest !== oldRaw) throw Error('同步期间世界书又有修改，已保留磁盘上的版本。请重新同步。');
      await rename(tmp, targetFile);
    } finally {
      await unlink(tmp).catch(err => { if (err.code !== 'ENOENT') throw err; });
    }
    return {
      ok: true,
      worldName: resolvedName,
      targetFile,
      backupPath,
      ...stats,
    };
  } finally {
    if (asset.cleanup) await unlink(asset.filePath).catch(() => {});
  }
}

function isBackendPath(relPath, isLuker) {
  if (relPath === 'service-luker.mjs' || relPath === 'luker-worldbook.mjs' || relPath.startsWith('luker/')) {
    return isLuker;
  }
  return relPath === 'index.mjs' ||
    relPath === 'service-entry.mjs' ||
    relPath === 'service-runtime.mjs' ||
    relPath === 'preview/js/package.json' ||
    relPath === 'install.mjs' ||
    relPath === 'service-media.mjs' ||
    relPath === 'service-transfer.mjs' ||
    relPath === 'service-updater.mjs' ||
    relPath === 'service-assets.json' ||
    relPath === 'worldbook-baseline.json' ||
    relPath.startsWith('resource/rolecard/tavern-server/') ||
    relPath.startsWith('preview/voice-');
}

function isBlockedServiceMember(relPath) {
  return relPath === 'media-config.json' ||
    relPath.startsWith('.git/') ||
    relPath.startsWith('node_modules/') ||
    relPath.startsWith('chats/') ||
    relPath.startsWith('manosaba-stage/') ||
    relPath.startsWith('manosaba-voices/') ||
    relPath.startsWith('resources/') ||
    relPath.startsWith('voices/');
}

async function usesLegacyEntry(absRoot) {
  try {
    const idx = await readFile(path.join(absRoot, 'index.mjs'), 'utf8');
    return idx.includes('service-entry.mjs') && idx.includes('ManosabaMedia');
  } catch {
    return false;
  }
}

export async function applyServiceUpdate({
  serviceRoot = defaultServiceRoot,
  userDirs = null,
  serviceMeta,
  sourceUrl,
  requireHost,
  installation,
  progress,
  syncExtension = true,
}) {
  validateFileMeta(serviceMeta, '程序扩展');
  if (typeof requireHost !== 'function') throw Error('缺少宿主 require 函数。');
  const absRoot = path.resolve(serviceRoot);
  // SillyTavern 默认给出相对账号路径。安装子进程的 cwd 会切到插件目录。
  const profile = userDirs?.root ? path.resolve(userDirs.root) : null;
  // 只使用 init 识别的宿主。独立调用更新器时仍能识别旧版 Luker 的双入口。
  const legacy = installation === 'luker-legacy' || (!installation && await usesLegacyEntry(absRoot));
  const isLuker = legacy || installation === 'luker';

  // 写入任何后端文件前先预检前端扩展目标目录，避免半更新状态。
  if (syncExtension && profile) {
    const extRoot = path.join(profile, 'extensions');
    const st = await entry(extRoot);
    if (!st?.isDirectory()) {
      throw Error('前端扩展目录不存在：' + extRoot + '，已中止更新以保持版本一致。');
    }
    await access(extRoot, constants.W_OK);
  }

  progress?.({phase: 'locate'});
  const asset = await fetchAssetFile(serviceMeta, sourceUrl, '程序扩展', progress);
  const yauzl = zipReader(requireHost);
  let zip;
  try {
    progress?.({phase: 'index'});
    zip = await new Promise((ok, fail) => yauzl.open(asset.filePath,
      {lazyEntries: true, autoClose: false}, (e, z) => e ? fail(e) : ok(z)));
    const entries = new Map();
    await new Promise((ok, fail) => {
      zip.once('end', ok).once('error', fail).on('entry', item => {
        if (!item.fileName.endsWith('/')) {
          if (!mediaMember(item.fileName)) { fail(Error('程序包内包含非法路径：' + item.fileName)); return; }
          entries.set(item.fileName, item);
        }
        zip.readEntry();
      });
      zip.readEntry();
    });

    const unified = entries.has('service-runtime.mjs') || (await entry(path.join(absRoot,'service-runtime.mjs')))?.isFile();
    if (entries.has('service-entry.mjs')) throw Error('程序包不能包含旧版 Luker 专用启动文件。');
    for (const reqFile of unified ? [...requiredServiceFiles, ...unifiedFiles] : requiredServiceFiles) {
      if (!entries.has(reqFile)) throw Error('程序包缺少核心文件：' + reqFile);
    }

    const readEntry = item => new Promise((ok, fail) => {
      zip.openReadStream(item, (e, stream) => {
        if (e) return fail(e);
        const chunks = [];
        stream.on('data', c => chunks.push(c));
        stream.once('end', () => ok(Buffer.concat(chunks)));
        stream.once('error', fail);
      });
    });

    const backupBase = profile
      ? path.join(profile, 'manosaba-backups', 'service-' + stamp())
      : path.join(path.dirname(absRoot), 'manosaba-service-backups', stamp());

    const changedFiles = [];
    let backendChanged = false;
    let backupDir = null;

    let compared = 0;
    for (const [rawRelPath, item] of entries) {
      progress?.({phase: 'apply', done: compared++, total: entries.size});
      if (isBlockedServiceMember(rawRelPath)) continue;
      if (legacy && (lukerSkipFiles.has(rawRelPath) || rawRelPath === 'preview/js/package.json')) {
        continue;
      }

      let targetRelPath = rawRelPath;
      let nextBytes = await readEntry(item);

      // 旧版只保留引导壳。新装 Luker 和普通 Node 都直接更新根入口。
      if (legacy && rawRelPath === 'index.mjs') {
        const oldReq = "const requireHost = createRequire(path.resolve('package.json'));";
        const text = nextBytes.toString('utf8');
        if (!text.includes(oldReq)) {
          throw Error('程序包 index.mjs 与 Luker 适配器不兼容，已中止更新。');
        }
        nextBytes = Buffer.from(text.replace(oldReq, 'const requireHost = createRequire(import.meta.url);'), 'utf8');
        targetRelPath = 'service-entry.mjs';
      }

      const dest = path.resolve(absRoot, targetRelPath);
      if (!dest.startsWith(absRoot + path.sep)) throw Error('程序包路径越界：' + targetRelPath);
      const nextHash = createHash('sha256').update(nextBytes).digest('hex');
      const existing = await entry(dest);
      if (existing?.isFile() && await fileDigest(dest) === nextHash) continue;

      if (existing?.isFile()) {
        if (!backupDir) {
          backupDir = backupBase;
          await mkdir(backupDir, {recursive: true});
        }
        const bkTarget = path.join(backupDir, targetRelPath);
        await mkdir(path.dirname(bkTarget), {recursive: true});
        await copyFile(dest, bkTarget);
      }

      await mkdir(path.dirname(dest), {recursive: true});
      const tmp = dest + '.tmp-' + randomUUID();
      await writeFile(tmp, nextBytes);
      await rename(tmp, dest);
      changedFiles.push(targetRelPath);
      if (isBackendPath(targetRelPath, isLuker)) {
        backendChanged = true;
        restartPending = true;
      }
    }

    let extensionSynced = false;
    const extInstaller = path.join(absRoot, 'resource/rolecard/install-extension.mjs');
    if (syncExtension && profile && (await entry(extInstaller))?.isFile()) {
      progress?.({phase: 'sync'});
      if (isLuker) {
        // iOS 没有独立的 node 命令。按安装器内容更新模块缓存，资源每次重新读取。
        const url = pathToFileURL(extInstaller);
        url.searchParams.set('revision', await fileDigest(extInstaller));
        const {installExtension} = await import(url.href);
        await installExtension(profile, {patchBackup: true});
      } else {
        execFileSync(process.execPath, [extInstaller, profile], {
          cwd: absRoot,
          windowsHide: true,
          stdio: 'pipe',
          env: {...process.env, MANOSABA_CODE_PATCH: '1'},
        });
      }
      extensionSynced = true;
    }

    return {
      ok: true,
      installKind: isLuker ? 'luker' : 'node',
      version: serviceMeta.version || lock.version,
      revision: Number(serviceMeta.revision ?? lock.revision ?? 0),
      changedFiles: changedFiles.length,
      changedSample: changedFiles.slice(0, 12),
      backendChanged,
      restartRequired: Boolean(backendChanged || restartPending),
      extensionSynced,
      backupDir,
    };
  } finally {
    if (zip) zip.close();
    if (asset.cleanup) await unlink(asset.filePath).catch(() => {});
  }
}
