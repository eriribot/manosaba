// 资源库路径、多档位清单（720 / full）、增量补丁 Overlay、独立语音目录与安全存储清理。
import {createHash} from 'node:crypto';
import {createReadStream, existsSync} from 'node:fs';
import {createRequire} from 'node:module';
import {readdir, readFile, rmdir, lstat, stat, statfs, unlink, writeFile, mkdir, rename} from 'node:fs/promises';
import path from 'node:path';
import {homedir} from 'node:os';
import {fileURLToPath} from 'node:url';

export const lock = JSON.parse(await readFile(new URL('service-assets.json', import.meta.url), 'utf8'));
export const release = lock.packages[0];
// 老酒馆的 yauzl 3.2.1 在部分 Node 版本会读不到 deflate 文件的结束事件。
// 使用随包锁定的副本。源码运行及注入测试仍使用宿主的加载器。
const zipPackage = new URL('./luker/node_modules/yauzl/package.json', import.meta.url);
const bundledZip = existsSync(zipPackage) ? createRequire(zipPackage)('./index.js') : null;
export const zipReader = requireHost => bundledZip || requireHost('yauzl');
const windows = process.platform === 'win32';
const termux = Boolean(process.env.TERMUX_VERSION || process.env.PREFIX?.includes('com.termux/'));
const defaultBase = windows
  ? path.join(process.env.LOCALAPPDATA || path.join(homedir(), 'AppData', 'Local'), 'Manosaba')
  : path.join(homedir(), '.local', 'share', 'manosaba');
const defaultLibrary = path.join(defaultBase, 'resources');
export const library = path.resolve(process.env.MANOSABA_MEDIA_HOME || defaultLibrary);
const folder = lock.version + '-720-' + release.sha256.slice(0, 12);
export const root = path.join(library, folder);
export const marker = '.manosaba-media.json';
export const activeMarker = '.manosaba-active.json';
export const patchMarker = '.manosaba-patch.json';
export const mediaConfigFile = new URL('media-config.json', import.meta.url);
const serviceRoot = fileURLToPath(new URL('.', import.meta.url));
function resolveMediaConfigPath() {
  if (process.env.MANOSABA_MEDIA_CONFIG) return path.resolve(process.env.MANOSABA_MEDIA_CONFIG);
  return fileURLToPath(mediaConfigFile);
}
export const displayLocation = process.env.MANOSABA_MEDIA_HOME ? '服主指定的资源目录' :
  (windows ? '%LOCALAPPDATA%/Manosaba/resources/' : '~/.local/share/manosaba/resources/') + folder;
export const hostKind = termux ? '安卓 Termux' : windows ? 'Windows' : '酒馆主机';
export const downloadsDir = path.resolve(process.env.MANOSABA_DOWNLOAD_DIR ||
  (termux ? path.join(homedir(), 'storage', 'downloads') : path.join(homedir(), 'Downloads')));
export const downloadsFile = path.join(downloadsDir, release.name);
export const digest = b => createHash('sha256').update(b).digest('hex');

export async function fileDigest(file, onBytes) {
  const hash = createHash('sha256');
  let done = 0;
  // Large ZIPs benefit from fewer read syscalls. Keep small asset streams small.
  for await (const chunk of createReadStream(file, onBytes ? {highWaterMark: 1024 * 1024} : {})) {
    hash.update(chunk);
    done += chunk.length;
    onBytes?.(done);
  }
  return hash.digest('hex');
}

export async function entry(file) {
  return stat(file).catch(err => {
    if (err.code !== 'ENOENT' && err.code !== 'ENOTDIR') throw err;
    return null;
  });
}

// 下载目录仅用于发现手动下载的包。安卓未授权时继续使用云端，
// 不放宽对实际资源库、安装位置、写入或清理失败的检查。
export function optionalDownloadError(err) {
  if (err.code === 'EACCES' || err.code === 'EPERM') return null;
  throw err;
}

// 异步解析资源根目录（支持 PC 通过 media-config.json 把资源放到非 C 盘；保持顶层同步导出兼容 VM 路径测试）。
export async function resolveLibrary() {
  if (process.env.MANOSABA_MEDIA_HOME) return path.resolve(process.env.MANOSABA_MEDIA_HOME);
  try {
    const raw = JSON.parse(await readFile(mediaConfigFile, 'utf8'));
    if (typeof raw?.mediaHome === 'string' && raw.mediaHome.trim()) {
      return path.resolve(raw.mediaHome.trim());
    }
  } catch (err) {
    if (err.code !== 'ENOENT') throw err;
  }
  return defaultLibrary;
}

export async function resolveVoicesRoot(lib) {
  if (process.env.MANOSABA_VOICE_DIR) return path.resolve(process.env.MANOSABA_VOICE_DIR);
  try {
    const raw = JSON.parse(await readFile(mediaConfigFile, 'utf8'));
    if (typeof raw?.voiceDir === 'string' && raw.voiceDir.trim()) {
      return path.resolve(raw.voiceDir.trim());
    }
  } catch (err) {
    if (err.code !== 'ENOENT') throw err;
  }
  const baseLib = lib || await resolveLibrary();
  return path.join(path.dirname(baseLib), 'voices');
}

export function displayBaseLocation(lib, editionId = '720', ed = getEdition(editionId)) {
  const sub = ed ? ed.baseId : folder;
  if (process.env.MANOSABA_MEDIA_HOME) return '服主指定的资源目录/' + sub;
  if (lib && path.resolve(lib) !== path.resolve(defaultLibrary)) return path.join(lib, sub);
  return (windows ? '%LOCALAPPDATA%/Manosaba/resources/' : '~/.local/share/manosaba/resources/') + sub;
}

export async function readMediaConfig() {
  try {
    const raw = JSON.parse(await readFile(resolveMediaConfigPath(), 'utf8'));
    return raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
  } catch (err) {
    if (err.code === 'ENOENT') return {};
    throw err;
  }
}

export async function locationPresets({serviceDir = serviceRoot} = {}) {
  const cfg = await readMediaConfig();
  const candidates = [];
  if (typeof cfg.stDataRoot === 'string' && cfg.stDataRoot.trim()) {
    candidates.push({
      id: 'st_data',
      label: '酒馆数据目录（推荐 · 与卡同盘）',
      path: path.resolve(cfg.stDataRoot.trim(), '_manosaba', 'resources'),
    });
  }
  candidates.push({
    id: 'service_dir',
    label: '程序所在目录',
    path: path.resolve(serviceDir, 'media', 'resources'),
  });
  candidates.push({
    id: 'system_default',
    label: windows ? '系统默认（AppData）' : '系统默认（~/.local/share）',
    path: path.resolve(defaultLibrary),
  });
  const seen = new Set();
  const out = [];
  for (const c of candidates) {
    const key = windows ? c.path.toLowerCase() : c.path;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({...c, freeBytes: await diskFreeBytes(c.path)});
  }
  return out;
}

export async function validateAndSaveLocation(targetDir) {
  if (process.env.MANOSABA_MEDIA_HOME) {
    throw Error('当前酒馆已通过环境变量 MANOSABA_MEDIA_HOME 固定资源目录，请在启动脚本中修改。');
  }
  if (typeof targetDir !== 'string') throw Error('请提供有效的绝对路径。');
  const trimmed = targetDir.trim();
  if (!trimmed || /[\x00-\x1f]/.test(trimmed) || !path.isAbsolute(trimmed)) {
    throw Error('保存位置必须是有效的绝对路径（例如 D:\\ManosabaMedia 或 /data/...）。');
  }
  const resolved = path.resolve(trimmed);
  const parsed = path.parse(resolved);
  if (resolved === parsed.root) {
    throw Error('不能直接将磁盘根目录作为资源位置，请指定子文件夹。');
  }
  const baseName = path.basename(resolved).toLowerCase();
  if (baseName === 'voices' || baseName === 'manosaba-voices') {
    throw Error('资源位置不能以 voices 命名，避免与独立语音目录重叠。');
  }
  const cfg = await readMediaConfig();
  if (typeof cfg.stDataRoot === 'string' && cfg.stDataRoot.trim()) {
    const stRoot = path.resolve(cfg.stDataRoot.trim());
    if (resolved === stRoot) throw Error('不能直接将酒馆 data 根目录作为资源位置，请指定子目录（如 _manosaba/resources）。');
  }
  const curVoices = path.resolve(process.env.MANOSABA_VOICE_DIR || path.join(path.dirname(resolved), 'voices'));
  if (resolved === curVoices || resolved.startsWith(curVoices + path.sep) || curVoices.startsWith(resolved + path.sep)) {
    throw Error('资源位置不能与独立语音目录相同或互为父子目录。');
  }
  await mkdir(resolved, {recursive: true});
  const vRoot = path.join(path.dirname(resolved), 'voices');
  await writeMediaConfig({mediaHome: resolved});
  return {library: resolved, voicesRoot: vRoot, freeBytes: await diskFreeBytes(resolved)};
}

export async function writeMediaConfig({mediaHome, voiceDir, stDataRoot, downloadBaseUrl}) {
  const prev = await readMediaConfig();
  const next = {...prev};
  if (mediaHome !== undefined) {
    if (mediaHome) next.mediaHome = path.resolve(mediaHome);
    else delete next.mediaHome;
  }
  if (voiceDir !== undefined) {
    if (voiceDir) next.voiceDir = path.resolve(voiceDir);
    else delete next.voiceDir;
  }
  if (stDataRoot !== undefined) {
    if (stDataRoot) next.stDataRoot = path.resolve(stDataRoot);
    else delete next.stDataRoot;
  }
  if (downloadBaseUrl !== undefined) {
    if (downloadBaseUrl) next.downloadBaseUrl = String(downloadBaseUrl).trim();
    else delete next.downloadBaseUrl;
  }
  const target = resolveMediaConfigPath();
  const tmp = target + '.tmp';
  await writeFile(tmp, JSON.stringify(next, null, 2) + '\n', 'utf8');
  await rename(tmp, target);
  return next;
}

// 档位定义（向下兼容旧版仅包含 packages[] 的 service-assets.json）
export function getEditions() {
  if (lock.editions && typeof lock.editions === 'object') return lock.editions;
  return {
    '720': {
      label: '720p 精简版（省空间）',
      baseId: folder,
      profile: '720',
      totalBytes: release.bytes,
      count: release.count,
      indexSha256: release.indexSha256,
      parts: [{...release, part: 1}],
    },
  };
}

export function getEdition(id = '720') {
  const editions = getEditions();
  return Object.hasOwn(editions, id) ? editions[id] : null;
}

// Keep old libraries in place. Never join a new part to a previous archive.
export function previousEdition(id) {
  const all=lock.previousEditions;
  return all && Object.hasOwn(all,id) ? all[id] : null;
}
export async function installedEdition(id,lib){
  const current=getEdition(id),old=previousEdition(id);
  if(!current||!old)return current;
  if((await entry(path.join(lib,current.baseId,marker)))?.isFile())return current;
  return (await entry(path.join(lib,old.baseId,marker)))?.isFile()?old:current;
}

// 运行时动态合并远端 release-manifest.json 下发的增量补丁（免重装 Node 服务）
let runtimePatches = [];

function normalizePatchMeta(p) {
  if (!p || typeof p !== 'object') return null;
  if (typeof p.id !== 'string' || !/^[a-z0-9][a-z0-9._-]{0,63}$/.test(p.id)) return null;
  if (typeof p.name !== 'string' || !p.name.endsWith('.zip') || !mediaMember(p.name)) return null;
  if (!Number.isSafeInteger(p.bytes) || p.bytes <= 0) return null;
  if (typeof p.sha256 !== 'string' || !/^[0-9a-f]{64}$/.test(p.sha256)) return null;
  if (typeof p.indexSha256 !== 'string' || !/^[0-9a-f]{64}$/.test(p.indexSha256)) return null;
  const count = Number.isSafeInteger(p.count) && p.count >= 0 ? p.count : 0;
  const profiles = Array.isArray(p.profiles) && p.profiles.every(x => typeof x === 'string')
    ? p.profiles : ['720', 'full'];
  return {
    id: p.id,
    ...(p.noticeAt && {noticeAt:p.noticeAt}),
    label: typeof p.label === 'string' && p.label.trim() ? p.label.trim() : p.id,
    name: p.name,
    bytes: p.bytes,
    sha256: p.sha256,
    index: typeof p.index === 'string' && mediaMember(p.index) ? p.index : 'patch-files.json',
    indexSha256: p.indexSha256,
    count,
    tombstones: Number.isSafeInteger(p.tombstones) && p.tombstones >= 0 ? p.tombstones : 0,
    profiles,
  };
}

export function mergeRemotePatches(remoteList) {
  if (!Array.isArray(remoteList)) return [];
  const clean = [];
  const seen = new Set();
  for (const item of remoteList) {
    const normalized = normalizePatchMeta(item);
    if (!normalized || seen.has(normalized.id)) continue;
    if (lock.bundledPatches?.some(p => p.id === normalized.id && p.sha256 === normalized.sha256)) continue;
    seen.add(normalized.id);
    clean.push(normalized);
  }
  runtimePatches = clean;
  return runtimePatches;
}

export function getPatches() {
  const base = Array.isArray(lock.patches) ? lock.patches : [];
  const merged = new Map();
  for (const p of base) {
    const n = normalizePatchMeta(p);
    if (n) merged.set(n.id, n);
  }
  for (const p of runtimePatches) merged.set(p.id, p);
  return Array.from(merged.values());
}

// An explicit instant makes the release independent of the host's timezone.
// Invalid dates stay closed. Legacy releases have no gate.
export function announced(item,now=Date.now()){
  return item?.noticeAt==null || Date.parse(item.noticeAt)<=now;
}
export function getLocalChangelog(now=Date.now()) {
  return Array.isArray(lock.changelog) ? lock.changelog.filter(n=>announced(n,now)) : [];
}

export function getVoicesCatalog() {
  return lock.voices && Array.isArray(lock.voices.files) ? lock.voices : {count: 0, totalBytes: 0, files: []};
}

export async function editionRoot(editionId = '720', lib) {
  const ed = getEdition(editionId);
  if (!ed) throw Error('未知的资源档位：' + editionId);
  const baseLib = lib || await resolveLibrary();
  return path.join(baseLib, (await installedEdition(editionId,baseLib)).baseId);
}

export async function patchesRoot(lib) {
  const baseLib = lib || await resolveLibrary();
  return path.join(baseLib, 'patches');
}

export async function downloadFileFor(name) {
  return path.join(downloadsDir, name);
}

export async function activeEditionId(lib) {
  const baseLib = lib || await resolveLibrary();
  try {
    const data = JSON.parse(await readFile(path.join(baseLib, activeMarker), 'utf8'));
    if (typeof data?.edition === 'string' && getEdition(data.edition)) return data.edition;
  } catch (err) {
    if (err.code !== 'ENOENT') {
      // 忽略损坏的标记，回退检测已存在的资源目录
    }
  }
  const editions = getEditions();
  // 若玩家已装 full 则优先选用 full，否则默认 720
  for (const id of ['full', '720', ...Object.keys(editions)]) {
    if (!editions[id]) continue;
    const mark = await entry(path.join(await editionRoot(id,baseLib), marker));
    if (mark?.isFile()) return id;
  }
  return '720';
}

export async function setActiveEdition(editionId, lib) {
  const baseLib = lib || await resolveLibrary();
  const ed = await installedEdition(editionId,baseLib);
  if (!ed) throw Error('未知的资源档位：' + editionId);
  await mkdir(baseLib, {recursive: true});
  const target = path.join(baseLib, activeMarker);
  const tmp = target + '.tmp';
  await writeFile(tmp, JSON.stringify({edition: editionId, baseId: ed.baseId, updatedAt: new Date().toISOString()}, null, 2) + '\n', 'utf8');
  await rename(tmp, target);
}

// 只拒绝绝对路径、反斜杠和 .. 跳出资源目录的相对路径。
export function mediaMember(name) {
  return typeof name === 'string' && name.length > 0 && name.length <= 512 &&
    !path.isAbsolute(name) && !/^[a-zA-Z]:/.test(name) && !/[\\:\x00-\x1f]/.test(name) &&
    name.split('/').every(part => part && part !== '.' && part !== '..');
}

function validateFileMap(rawFiles) {
  if (!rawFiles || typeof rawFiles !== 'object' || Array.isArray(rawFiles)) {
    throw Error('资源清单文件表无效。');
  }
  const files = new Map();
  for (const [name, sha] of Object.entries(rawFiles)) {
    if (!mediaMember(name)) throw Error('资源包内路径无效：' + name);
    if (!/^[0-9a-f]{64}$/.test(sha)) throw Error('资源清单摘要无效：' + name);
    files.set(name, sha);
  }
  return files;
}

export function decodeInventory(raw) {
  const sha = digest(raw);
  // 1. 兼容旧 packages[] 与合并清单
  const legacy = lock.packages.find(p => p.indexSha256 === sha);
  if (legacy) {
    const data = JSON.parse(raw);
    if (data.version !== lock.version || data.format !== 'manosaba-media/2' || data.profile !== '720') {
      throw Error('资源版本与本程序不兼容。');
    }
    const files = validateFileMap(data.files);
    if (files.size !== legacy.count) throw Error('资源条目不齐全。');
    return {release: legacy, files, profile: '720', edition: getEdition('720')};
  }
  // 2. 支持多档位合并清单及单卷子清单
  const editions = getEditions();
  for (const [edId, ed] of [...Object.entries(editions),...Object.entries(lock.previousEditions||{})]) {
    if (ed.indexSha256 === sha) {
      const data = JSON.parse(raw);
      if (data.version !== lock.version || data.format !== 'manosaba-media/2' || data.profile !== ed.profile) {
        throw Error('资源版本与本程序不兼容。');
      }
      const files = validateFileMap(data.files);
      if (files.size !== ed.count) throw Error('资源条目不齐全。');
      return {release: ed.parts[0], files, profile: ed.profile, edition: ed, editionId: edId};
    }
    for (const part of ed.parts) {
      if (part.indexSha256 === sha) {
        const data = JSON.parse(raw);
        if (data.version !== lock.version || data.format !== 'manosaba-media/2' || data.profile !== ed.profile) {
          throw Error('分卷资源版本与本程序不兼容。');
        }
        const files = validateFileMap(data.files);
        if (files.size !== part.count) throw Error('分卷资源条目不齐全。');
        return {release: part, files, profile: ed.profile, edition: ed, editionId: edId, part};
      }
    }
  }
  throw Error('资源清单与本程序不匹配。');
}

export function decodePatchInventory(raw, expectedPatch) {
  const sha = digest(raw);
  if (expectedPatch && expectedPatch.indexSha256 && sha !== expectedPatch.indexSha256) {
    throw Error('补丁清单摘要与版本记录不匹配。');
  }
  const data = JSON.parse(raw);
  if (data.format !== 'manosaba-patch/1' || typeof data.id !== 'string' || !/^[a-z0-9][a-z0-9._-]{0,63}$/.test(data.id)) {
    throw Error('补丁清单格式无效。');
  }
  const files = validateFileMap(data.files || {});
  const tombstones = [];
  for (const t of (Array.isArray(data.tombstones) ? data.tombstones : [])) {
    if (!mediaMember(t)) throw Error('补丁删除路径无效：' + t);
    tombstones.push(t);
  }
  return {id: data.id, label: data.label || data.id, version: data.version || lock.version,
    profiles: Array.isArray(data.profiles) ? data.profiles : ['720', 'full'], files, tombstones};
}

export async function fileState(name, baseRoot = root) {
  if (!mediaMember(name)) throw Error('非法媒体路径 ' + name);
  const file = path.join(baseRoot, name);
  const info = await entry(file);
  return info?.isFile() ? file : null;
}

export async function inspectEdition(editionId, {verify = false, lib} = {}) {
  const baseLib = lib || await resolveLibrary();
  const ed = await installedEdition(editionId,baseLib);
  if (!ed) return {ready: false, code: 'unknown_edition', edition: editionId};
  const edRoot = path.join(baseLib, ed.baseId);
  const markPath = path.join(edRoot, marker);
  const statInfo = await entry(markPath);
  if (!statInfo) return {ready: false, code: 'needs_media', edition: editionId, baseId: ed.baseId, root: edRoot};
  let decoded;
  try { decoded = decodeInventory(await readFile(markPath)); }
  catch (err) { return {ready: false, code: 'invalid_media', edition: editionId, message: err.message, root: edRoot}; }
  if(decoded.edition?.baseId!==ed.baseId||decoded.files.size!==ed.count)
    return {ready:false,code:'invalid_media',edition:editionId,root:edRoot,message:'资源目录和索引版本不一致。'};
  const items = Array.from(decoded.files.entries());
  for (let i = 0; i < items.length; i += 16) {
    const ok = await Promise.all(items.slice(i, i + 16).map(async ([name, sha]) => {
      const fileName = await fileState(name, edRoot);
      return Boolean(fileName && (!verify || await fileDigest(fileName) === sha));
    }));
    if (ok.includes(false)) return {ready: false, code: 'incomplete_media', edition: editionId, baseId: ed.baseId, root: edRoot};
  }
  return {ready: true, code: 'ready', edition: editionId, baseId: ed.baseId,
    media: ed.parts.length === 1 ? ed.parts[0].name : `${lock.version}-${editionId} (${ed.parts.length} 卷)`,
    count: decoded.files.size, root: edRoot};
}

export async function inspectMedia({verify = false, edition, lib} = {}) {
  const baseLib = lib || await resolveLibrary();
  const target = edition || await activeEditionId(baseLib);
  return inspectEdition(target, {verify, lib: baseLib});
}

// A clean 1.04 install already contains exactly these four files. Match both
// the archive inventory and the patch digest so an updated patch still wins.
async function includedPatch(p,activeProfile,lib,verify){
  if(p.id!==lock.inputModule?.patchId || !lock.patches.some(x=>x.id===p.id && x.sha256===p.sha256))return false;
  const edition=getEdition(activeProfile);
  if(!edition)return false;
  const root=path.join(lib,edition.baseId);
  const mark=path.join(root,marker);
  if(!(await entry(mark))?.isFile())return false;
  try{
    const index=decodeInventory(await readFile(mark));
    if(index.edition?.baseId!==edition.baseId)return false;
    for(const [name,sha] of Object.entries(lock.inputModule.files)){
      if(index.files.get(name)!==sha)return false;
      const f=await fileState(name,root);
      if(!f || (verify && await fileDigest(f)!==sha))return false;
    }
    return true;
  }catch{return false;}
}

export async function inspectPatches(activeProfile = '720', {lib, verify = false} = {}) {
  const baseLib = lib || await resolveLibrary();
  const pRoot = path.join(baseLib, 'patches');
  const results = [];
  for (const p of getPatches()) {
    if (Array.isArray(p.profiles) && !p.profiles.includes(activeProfile)) continue;
    if (!announced(p) || await includedPatch(p,activeProfile,baseLib,verify)) continue;
    const dir = path.join(pRoot, p.id);
    const mark = path.join(dir, patchMarker);
    if (!(await entry(mark))?.isFile()) {
      results.push({...p, ready: false, root: dir});
      continue;
    }
    try {
      const decoded = decodePatchInventory(await readFile(mark), p);
      let ok = true;
      for (const [name, sha] of decoded.files) {
        const f = await fileState(name, dir);
        if (!f || (verify && await fileDigest(f) !== sha)) { ok = false; break; }
      }
      results.push({...p, ready: ok, root: dir, tombstonesList: decoded.tombstones});
    } catch {
      results.push({...p, ready: false, root: dir});
    }
  }
  return results;
}

export async function resolveOverlay(activeProfile = '720', {lib} = {}) {
  const statuses = await inspectPatches(activeProfile, {lib});
  // 最新补丁优先级最高（数组靠前）
  const overlayRoots = [];
  const tombstones = new Set();
  for (const item of statuses.slice().reverse()) {
    if (!item.ready) continue;
    overlayRoots.push(item.root);
    for (const t of (item.tombstonesList || [])) tombstones.add('/' + t.replace(/^\/+/, ''));
  }
  return {overlayRoots, tombstones, patches: statuses};
}

export async function inspectVoices({lib, verify = false, extraDirs = []} = {}) {
  const catalog = getVoicesCatalog();
  const vRoot = await resolveVoicesRoot(lib);
  const searchDirs = [...new Set([vRoot, ...extraDirs].filter(Boolean))];
  let installed = 0, installedBytes = 0;
  const missing = [];
  for (const f of catalog.files) {
    let found = null;
    for (const dir of searchDirs) {
      const loc = path.join(dir, f.name);
      const info = await entry(loc);
      if (info?.isFile() && info.size === f.bytes && (!verify || await fileDigest(loc) === f.sha256)) {
        found = loc;
        break;
      }
    }
    if (found) { installed++; installedBytes += f.bytes; }
    else missing.push(f.name);
  }
  return {
    root: vRoot,
    total: catalog.count,
    totalBytes: catalog.totalBytes,
    installed,
    installedBytes,
    ready: catalog.count > 0 && installed === catalog.count,
    missing,
  };
}

export async function diskFreeBytes(dir) {
  try {
    let probe = path.resolve(dir);
    while (!(await entry(probe))) {
      const parent = path.dirname(probe);
      if (parent === probe) break;
      probe = parent;
    }
    const info = await statfs(probe);
    return Number(info.bavail) * Number(info.bsize);
  } catch {
    return null;
  }
}

async function dirSize(dir) {
  let total = 0;
  const info = await entry(dir);
  if (!info) return 0;
  if (info.isFile()) return info.size;
  const items = await readdir(dir, {withFileTypes: true}).catch(() => []);
  for (const it of items) {
    const full = path.join(dir, it.name);
    if (it.isDirectory()) total += await dirSize(full);
    else if (it.isFile()) total += (await entry(full))?.size || 0;
  }
  return total;
}

// 仅匹配本程序生成的受管临时文件名，绝不误删玩家自建文件（如 portrait.tmp-personal.png）。
export function isManagedTempName(name) {
  return /^\.(?:[0-9a-f]{64}\.(?:part|update\.part)|[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.part)$/.test(name) ||
    /^\.manosaba-(?:media|active|patch)\.json\.tmp-[0-9a-f-]{36}$/.test(name);
}
export function isManagedVoiceTempName(name) {
  return /^\.general-voice-[a-z0-9_]+\.bundle\.part$/.test(name);
}
function pathsOverlap(a, b) {
  const ra = path.resolve(a), rb = path.resolve(b);
  return ra === rb || ra.startsWith(rb + path.sep) || rb.startsWith(ra + path.sep);
}

export async function storageSummary({lib, activeEdition, includeActive = false} = {}) {
  const baseLib = lib || await resolveLibrary();
  const activeId = activeEdition || await activeEditionId(baseLib);
  const activeEd = await installedEdition(activeId,baseLib);
  const activeBaseId = activeEd?.baseId;
  const vRoot = await resolveVoicesRoot(baseLib);
  const freeBytes = await diskFreeBytes(baseLib);

  const staleEditions = [];
  const tempFiles = [];
  const items = await readdir(baseLib, {withFileTypes: true}).catch(() => []);
  for (const it of items) {
    const full = path.join(baseLib, it.name);
    if (it.isFile() && isManagedTempName(it.name)) {
      tempFiles.push({path: full, name: it.name, bytes: (await entry(full))?.size || 0});
    } else if (it.isDirectory() && it.name !== 'patches' && (includeActive || it.name !== activeBaseId)) {
      // 严格白名单：只认包含 .manosaba-media.json 的受管资源目录
      if ((await entry(path.join(full, marker)))?.isFile()) {
        staleEditions.push({path: full, name: it.name, bytes: await dirSize(full)});
      }
    }
  }

  // 过期补丁（不在当前 lock.patches 中的目录，且必须含 .manosaba-patch.json）
  const activePatchIds = new Set(getPatches().map(p => p.id));
  const stalePatches = [];
  const pRoot = path.join(baseLib, 'patches');
  const pItems = await readdir(pRoot, {withFileTypes: true}).catch(() => []);
  for (const it of pItems) {
    const full = path.join(pRoot, it.name);
    if (it.isDirectory() && (includeActive || !activePatchIds.has(it.name)) && (await entry(path.join(full, patchMarker)))?.isFile()) {
      stalePatches.push({path: full, name: it.name, bytes: await dirSize(full)});
    }
  }

  // 下载目录里的同名源 ZIP（只报告大小匹配的，绝不自动删）
  const downloadZips = [];
  const knownZips = new Map();
  for (const ed of Object.values(getEditions())) {
    for (const part of ed.parts) knownZips.set(part.name, part.bytes);
  }
  for (const p of getPatches()) knownZips.set(p.name, p.bytes);
  for (const [name, expectedBytes] of knownZips) {
    const loc = path.join(downloadsDir, name);
    const st = await entry(loc).catch(optionalDownloadError);
    if (st?.isFile() && st.size === expectedBytes) {
      downloadZips.push({path: loc, name, bytes: st.size});
    }
  }

  // 语音临时残留（只认受管 .general-voice-*.bundle.part）
  const vItems = await readdir(vRoot, {withFileTypes: true}).catch(() => []);
  for (const it of vItems) {
    if (it.isFile() && isManagedVoiceTempName(it.name)) {
      const full = path.join(vRoot, it.name);
      tempFiles.push({path: full, name: 'voices/' + it.name, bytes: (await entry(full))?.size || 0});
    }
  }

  // 只统计受管清单里的真实语音 bundle 体积，不计入非语音文件
  const managedVoiceFiles = [];
  if (!pathsOverlap(baseLib, vRoot)) {
    const catalogNames = new Set(getVoicesCatalog().files.map(f => f.name));
    for (const it of vItems) {
      if (it.isFile() && catalogNames.has(it.name)) {
        const full = path.join(vRoot, it.name);
        managedVoiceFiles.push({path: full, name: it.name, bytes: (await entry(full))?.size || 0});
      }
    }
  }

  const activeBytes = activeBaseId ? await dirSize(path.join(baseLib, activeBaseId)) : 0;
  const sum = list => list.reduce((a, b) => a + b.bytes, 0);
  const voicesBytes = sum(managedVoiceFiles);

  return {
    library: baseLib,
    voicesRoot: vRoot,
    freeBytes,
    activeEdition: activeId,
    activeBytes,
    voicesBytes,
    managedVoiceFiles,
    staleEditions,
    staleEditionsBytes: sum(staleEditions),
    stalePatches,
    stalePatchesBytes: sum(stalePatches),
    tempFiles,
    tempBytes: sum(tempFiles),
    downloadZips,
    downloadZipsBytes: sum(downloadZips),
    reclaimableBytes: sum(staleEditions) + sum(stalePatches) + sum(tempFiles),
  };
}

export async function cleanOrphanTemps(lib) {
  const baseLib = lib || await resolveLibrary();
  // 进卡、重新检查和切换画质都可能触发扫描。清理孤立临时文件时保留可续传的当前分卷。
  const known = [...Object.values(getEditions()), ...Object.values(lock.previousEditions || {})]
    .flatMap(ed => ed.parts).concat(getPatches());
  const keepParts = new Set(known.map(p => '.' + p.sha256 + '.part'));
  let freed = 0;
  const items = await readdir(baseLib, {withFileTypes: true}).catch(() => []);
  for (const it of items) {
    if (!it.isFile()) continue;
    if (!isManagedTempName(it.name) || keepParts.has(it.name)) continue;
    const full = path.join(baseLib, it.name);
    const sz = (await entry(full))?.size || 0;
    await unlink(full).catch(() => {});
    freed += sz;
  }
  return freed;
}

// 旧版本的摘要未必还在当前锁文件里，按各自安装时的清单检查，先整目录核对再动手。
async function inspectRemovableTree(target) {
  const patch = target.kind === 'stale_patch';
  const mark = patch ? patchMarker : marker;
  const inventory = path.join(target.path, mark);
  if (!(await lstat(target.path)).isDirectory() || !(await lstat(inventory)).isFile()) {
    return {reason: '目录或清单是链接'};
  }
  const raw = await readFile(inventory);
  const data = JSON.parse(raw);
  if (patch ? data.format !== 'manosaba-patch/1' || data.id !== target.name : data.format !== 'manosaba-media/2') {
    return {reason: '清单不匹配'};
  }
  const expected = validateFileMap(data.files);
  const files = [], dirs = [];
  async function walk(folder, prefix) {
    for (const item of await readdir(folder, {withFileTypes:true})) {
      const name = prefix + item.name;
      const full = path.join(folder,item.name);
      if (name === mark) continue;
      if (item.isDirectory()) {
        const reason = await walk(full, name + '/');
        if (reason) return reason;
      } else {
        if (!item.isFile() || !expected.has(name)) return '含清单外文件或链接';
        if (await fileDigest(full) !== expected.get(name)) return '含修改过的文件';
        files.push(full);
      }
    }
    dirs.push(folder);
  }
  const reason = await walk(target.path, '');
  return {reason, files, dirs, inventory};
}

export async function pruneMedia({lib, dryRun = false, pruneStale = true, pruneTemps = true, includeActive = false,
  deleteDownloads = false, cleanVoices = false, activeEdition, beforeDelete} = {}) {
  const baseLib = lib || await resolveLibrary();
  const report = await storageSummary({lib: baseLib, activeEdition, includeActive});
  const targets = [];
  if (pruneStale) {
    for (const x of report.staleEditions) targets.push({kind: 'stale_edition', ...x});
    for (const x of report.stalePatches) targets.push({kind: 'stale_patch', ...x});
  }
  if (pruneTemps) {
    for (const x of report.tempFiles) targets.push({kind: 'temp', ...x});
  }
  if (deleteDownloads) {
    for (const x of report.downloadZips) targets.push({kind: 'download_zip', ...x});
  }
  if (cleanVoices) {
    // 严格安全约束：拒绝与资源库重叠；只逐个删除清单内的语音 bundle，绝不整目录 rm(voicesRoot)。
    if (pathsOverlap(baseLib, report.voicesRoot)) {
      throw Error('独立语音目录与资源库重叠，已拒绝清理语音。');
    }
    for (const vf of report.managedVoiceFiles) {
      targets.push({kind: 'voice_file', ...vf});
    }
  }
  if (!dryRun && targets.length && beforeDelete) await beforeDelete();
  const removed = [], kept = [];
  let freedBytes = 0;
  for (const t of targets) {
    if (t.kind === 'stale_edition' || t.kind === 'stale_patch') {
      const plan = await inspectRemovableTree(t).catch(() => ({reason:'无法核对旧清单或文件'}));
      if (plan.reason) {
        kept.push({name:t.name, kind:t.kind, reason:plan.reason});
        continue;
      }
      if (!dryRun) {
        // 不递归删除，核对之后新放进目录的文件也不在删除列表里。
        for (const file of plan.files) await unlink(file);
        await unlink(plan.inventory);
        for (const dir of plan.dirs) await rmdir(dir);
      }
    } else if (!dryRun) {
      await unlink(t.path).catch(err => { if (err.code !== 'ENOENT') throw err; });
    }
    removed.push(t);
    freedBytes += t.bytes;
  }
  return {dryRun, freedBytes, removed, kept};
}
