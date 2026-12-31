import {lstat, mkdir, realpath, stat} from 'node:fs/promises';
import path from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {createTransactions, initSchema, reject} from './session.mjs';
export {reject} from './session.mjs';

export function inside(root, file) {
  const relative = path.relative(root, file);
  return relative !== '..' && !relative.startsWith('..' + path.sep) && !path.isAbsolute(relative);
}

function fileName(name) {
  return typeof name === 'string' && name.length > 0 && name.length <= 255 &&
    !/[<>:"/\\|?*\x00-\x1f]/u.test(name) && !/[. ]$/u.test(name) &&
    !/^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(name);
}

async function existingFile(root, relative) {
  const directory = await realpath(root);
  const file = await realpath(path.join(directory, relative));
  if (!inside(directory, file) || !(await stat(file)).isFile()) throw reject(404, 'Character or chat not found');
  return file;
}

// Luker can store the chat in SQLite without a corresponding JSONL file.
// Bind its catalog to the authenticated request, never to a client-supplied user.
const listOwnedChats = Symbol('listOwnedChats');
export function requestDirectories(req, host) {
  const directories = req.user.directories;
  if (typeof host?.characters?.listCharacterChats !== 'function') return directories;
  const owner = host.users?.fromRequest?.(req);
  if (!owner?.handle || owner.directories?.root !== directories.root) throw reject(403, 'Invalid chat owner');
  return {
    ...directories,
    [listOwnedChats]: avatar => host.characters.listCharacterChats(owner, avatar, {simple:true}),
  };
}

async function scope(directories, avatar, chatId) {
  if (!fileName(avatar) || !avatar.endsWith('.png') || !fileName(chatId)) throw reject(400, 'Invalid character or chat');
  // Retain the existing account and character path checks on both hosts.
  const character = await existingFile(directories.characters, avatar);
  const actualAvatar = path.basename(character);
  if (directories[listOwnedChats]) {
    const chats = await directories[listOwnedChats](actualAvatar);
    if (!Array.isArray(chats) || !chats.some(chat =>
      chat?.file_id === chatId && chat.file_name === chatId + '.jsonl')) {
      throw reject(404, 'Character or chat not found');
    }
    return [actualAvatar, chatId];
  }
  const chat = await existingFile(directories.chats, path.join(path.basename(actualAvatar, '.png'), chatId + '.jsonl'));
  return [actualAvatar, path.basename(chat, '.jsonl')];
}

export function createStore() {
  const databases = new Map();
  async function database(root) {
    const account = await realpath(root);
    const dir = path.join(account, 'manosaba-stage');
    await mkdir(dir, {recursive:true});
    if (await realpath(dir) !== dir) throw reject(403, 'Invalid storage directory');
    const file = path.join(dir, 'saves.sqlite3');
    if (databases.has(dir)) return databases.get(dir);
    for (const suffix of ['', '-wal', '-shm']) {
      const entry = await lstat(file + suffix).catch(error => { if (error.code !== 'ENOENT') throw error; });
      if (entry && !entry.isFile()) throw reject(403, 'Invalid storage file');
    }
    if (databases.has(dir)) return databases.get(dir);
    const db = new DatabaseSync(file);
    try {
      db.exec('PRAGMA busy_timeout=3000; PRAGMA journal_mode=WAL;');
      initSchema(db);
      databases.set(dir, db);
      return db;
    } catch (error) {
      db.close();
      throw error;
    }
  }
  async function target(directories, body) {
    const room = await scope(directories, body.avatar, body.chatId);
    return {room, db:await database(directories.root)};
  }
  return {...createTransactions(target), close() {
    for (const db of databases.values()) db.close();
    databases.clear();
  }};
}
