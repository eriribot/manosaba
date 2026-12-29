// The path is chosen by the host administrator at the command line. No web
// endpoint accepts paths, URLs, shell commands, Git credentials or archive bytes.
import {createHash} from 'node:crypto';
import {createReadStream} from 'node:fs';
import {lstat, readFile, realpath} from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

export const root = await realpath(fileURLToPath(new URL('.', import.meta.url)));
export const lock = JSON.parse(await readFile(new URL('service-assets.json', import.meta.url), 'utf8'));
export const marker = '.manosaba-media.json';
export const digest = b => createHash('sha256').update(b).digest('hex');
export async function fileDigest(file) {
  const hash = createHash('sha256');
  for await (const chunk of createReadStream(file)) hash.update(chunk);
  return hash.digest('hex');
}

export async function entry(file) {
  return lstat(file).catch(err => {
    if (err.code !== 'ENOENT') throw err;
    return null;
  });
}

const dedicated = new Set(['preview/voice-runtime/bundle-layout.json.gz',
  'preview/voice-runtime/fsb5/fmod_vorbis_setup_packets.bin','preview/js/manosaba-pinyin.json']);
export function mediaMember(name) {
  if (typeof name !== 'string' || !name || name.length > 512 || /[\\:\x00-\x1f<>|?*"]/.test(name)
    || name.split('/').some(n => !n || n.startsWith('.') || /[. ]$/.test(n))) return false;
  if (dedicated.has(name)) return true;
  if (!name.startsWith('preview/assets/') &&
      (!name.startsWith('resource/') || name.startsWith('resource/rolecard/'))) return false;
  return !/\.(?:m?js|cjs|sh|cmd|bat|ps1|exe|dll|py|node|ts|jsx|php|htaccess|ini|yaml|yml|sqlite3?|db|bin)$/i.test(name);
}

export function decodeInventory(raw) {
  const release = lock.packages.find(p => p.indexSha256 === digest(raw));
  if (!release) throw Error('资源清单与本程序不匹配。');
  const data = JSON.parse(raw);
  if (data.version !== lock.version || !['manosaba-data/1','manosaba-assets/1'].includes(data.format)) {
    throw Error('资源版本与本程序不兼容。');
  }
  const files = new Map();
  const names = new Set();
  for (const [name, sha] of Object.entries(data.files)) {
    if (!mediaMember(name)) {
      if (data.format === 'manosaba-data/1') throw Error('资源包中含未授权的路径。');
      continue;
    }
    if (!/^[0-9a-f]{64}$/.test(sha) || names.has(name.toLowerCase())) throw Error('资源清单条目无效。');
    files.set(name, sha);
    names.add(name.toLowerCase());
  }
  if (files.size !== release.count) throw Error('资源条目不齐全。');
  return {release, files};
}

// A request can never choose a location. Directory links and file links are
// rejected even if the final destination happens to be inside this checkout.
export async function fileState(name, visited = new Set()) {
  if (!mediaMember(name)) throw Error('非法媒体路径。');
  const parts = name.split('/');
  let current = root;
  for (const part of parts.slice(0,-1)) {
    current = path.join(current,part);
    if (visited.has(current)) continue;
    const info = await entry(current);
    if (!info) return null;
    if (!info.isDirectory() || info.isSymbolicLink()) throw Error('目录被链接或文件占用 ' + name);
    visited.add(current);
  }
  const file = path.join(current, parts.at(-1));
  const info = await entry(file);
  if (!info) return null;
  if (info.isSymbolicLink() || !info.isFile()) throw Error('资源被链接或目录占用 ' + name);
  return file;
}

export async function inspectMedia({verify = false} = {}) {
  const file = path.join(root, marker);
  const stat = await entry(file);
  if (!stat) return {ready:false, code:'needs_media'};
  if (!stat.isFile() || stat.size > 16 * 1024 * 1024) throw Error('资源清单不可用。');
  const {release, files} = decodeInventory(await readFile(file));
  const visited = new Set();
  const items = Array.from(files.entries());
  for (let i=0; i<items.length; i+=16) {
    const ok = await Promise.all(items.slice(i,i+16).map(async ([name, sha]) => {
      const pathName = await fileState(name, visited);
      return Boolean(pathName && (!verify || await fileDigest(pathName) === sha));
    }));
    if (ok.includes(false)) return {ready:false, code:'incomplete_media'};
  }
  return {ready:true, code:'ready', media:release.name, count:files.size};
}
