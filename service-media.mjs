// 资源库路径、清单与文件状态读取。
import {createHash} from 'node:crypto';
import {createReadStream} from 'node:fs';
import {readFile, stat} from 'node:fs/promises';
import path from 'node:path';
import {homedir} from 'node:os';

export const lock = JSON.parse(await readFile(new URL('service-assets.json', import.meta.url), 'utf8'));
export const release = lock.packages[0];
const windows = process.platform === 'win32';
const termux = Boolean(process.env.TERMUX_VERSION || process.env.PREFIX?.includes('com.termux/'));
const defaultLibrary = windows ? path.join(process.env.LOCALAPPDATA || path.join(homedir(),'AppData','Local'),'Manosaba','resources')
  : path.join(homedir(),'.local','share','manosaba','resources');
export const library = path.resolve(process.env.MANOSABA_MEDIA_HOME || defaultLibrary);
const folder = lock.version + '-720-' + release.sha256.slice(0,12);
export const root = path.join(library,folder);
export const marker = '.manosaba-media.json';
export const displayLocation = process.env.MANOSABA_MEDIA_HOME ? '服主指定的资源目录' :
  (windows ? '%LOCALAPPDATA%/Manosaba/resources/' : '~/.local/share/manosaba/resources/') + folder;
export const hostKind = termux ? '安卓 Termux' : windows ? 'Windows' : '酒馆主机';
export const downloadsFile = path.join(process.env.MANOSABA_DOWNLOAD_DIR ||
  (termux ? path.join(homedir(),'storage','downloads') : path.join(homedir(),'Downloads')),release.name);
export const digest = b => createHash('sha256').update(b).digest('hex');
export async function fileDigest(file) {
  const hash = createHash('sha256');
  for await (const chunk of createReadStream(file)) hash.update(chunk);
  return hash.digest('hex');
}

export async function entry(file) {
  return stat(file).catch(err => {
    if (err.code !== 'ENOENT') throw err;
    return null;
  });
}

// 只拒绝绝对路径、反斜杠和 .. 跳出资源目录的相对路径。
export function mediaMember(name) {
  return typeof name === 'string' && name.length > 0 && name.length <= 512 &&
    !path.isAbsolute(name) && !/^[a-zA-Z]:/.test(name) && !/[\\:\x00-\x1f]/.test(name) &&
    name.split('/').every(part => part && part !== '.' && part !== '..');
}

export function decodeInventory(raw) {
  const release = lock.packages.find(p => p.indexSha256 === digest(raw));
  if (!release) throw Error('资源清单与本程序不匹配。');
  const data = JSON.parse(raw);
  if (data.version !== lock.version || data.format !== 'manosaba-media/2' || data.profile !== '720') {
    throw Error('资源版本与本程序不兼容。');
  }
  const files = new Map();
  for (const [name, sha] of Object.entries(data.files)) {
    if (!mediaMember(name)) throw Error('资源包内路径无效：' + name);
    if (!/^[0-9a-f]{64}$/.test(sha)) throw Error('资源清单摘要无效：' + name);
    files.set(name, sha);
  }
  if (files.size !== release.count) throw Error('资源条目不齐全。');
  return {release, files};
}

export async function fileState(name) {
  if (!mediaMember(name)) throw Error('非法媒体路径 ' + name);
  const file = path.join(root, name);
  const info = await entry(file);
  return info?.isFile() ? file : null;
}

export async function inspectMedia({verify = false} = {}) {
  const file = path.join(root, marker);
  const statInfo = await entry(file);
  if (!statInfo) return {ready:false, code:'needs_media'};
  const {release, files} = decodeInventory(await readFile(file));
  const items = Array.from(files.entries());
  for (let i=0; i<items.length; i+=16) {
    const ok = await Promise.all(items.slice(i,i+16).map(async ([name, sha]) => {
      const fileName = await fileState(name);
      return Boolean(fileName && (!verify || await fileDigest(fileName) === sha));
    }));
    if (ok.includes(false)) return {ready:false, code:'incomplete_media'};
  }
  return {ready:true, code:'ready', media:release.name, count:files.size};
}
