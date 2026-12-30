import {lstat, mkdir, realpath, stat} from 'node:fs/promises';
import path from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {currentEpoch, initNodes, nodeOperations, recoverAiFloor, validateNodes} from './nodes.mjs';

const limitBytes = 16 * 1024 * 1024;
const keyPattern = /^[a-zA-Z0-9._:-]{1,100}$/;

export function reject(status, message) {
  return Object.assign(new Error(message), {status});
}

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

function validKeys(keys) {
  if (!Array.isArray(keys) || keys.length > 512 || keys.some(key =>
    typeof key !== 'string' || !keyPattern.test(key) || ['__proto__', 'constructor', 'prototype'].includes(key))) {
    throw reject(400, 'Invalid save keys');
  }
}

function transaction(db, write, callback) {
  db.exec(write ? 'BEGIN IMMEDIATE' : 'BEGIN');
  try {
    const result = callback();
    db.exec('COMMIT');
    return result;
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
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
      db.exec(`PRAGMA busy_timeout=3000;
        PRAGMA journal_mode=WAL;
        CREATE TABLE IF NOT EXISTS rooms(avatar TEXT, chat TEXT, revision INTEGER NOT NULL, PRIMARY KEY (avatar,chat));
        CREATE TABLE IF NOT EXISTS items(avatar TEXT, chat TEXT, key TEXT, value TEXT NOT NULL,
          PRIMARY KEY (avatar,chat,key));`);
      initNodes(db);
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
  function revision(db, room) {
    return db.prepare('SELECT revision FROM rooms WHERE avatar=? AND chat=?').get(...room)?.revision ?? 0;
  }
  async function read(directories, body) {
    if (body.keys !== undefined) validKeys(body.keys);
    const {room, db} = await target(directories, body);
    return transaction(db, false, () => {
      const values = Object.create(null);
      const query = 'SELECT key,value FROM items WHERE avatar=? AND chat=?';
      let bytes = 0;
      const parse = row => {
        if (!row) return;
        bytes += Buffer.byteLength(row.value);
        if (bytes > limitBytes) throw reject(413, 'Read fewer keys for large saves');
        const value = JSON.parse(row.value);
        values[row.key] = row.key === 'resume' || row.key === 'resume.player' || row.key.startsWith('slot.')
          ? recoverAiFloor(db,room,value) : value;
      };
      if (body.keys === undefined) {
        for (const row of db.prepare(query).iterate(...room)) {
          parse(row);
        }
      } else {
        const byKey = db.prepare(query + ' AND key=?');
        for (const key of body.keys) parse(byKey.get(...room, key));
      }
      return {revision:revision(db, room), epoch:currentEpoch(db, room), values};
    });
  }
  async function write(directories, body) {
    const {revision:expected, set = {}, remove = []} = body;
    if (!Number.isSafeInteger(expected) || expected < 0 ||
        (body.epoch !== undefined && (!Number.isSafeInteger(body.epoch) || body.epoch < 0)) ||
        !set || typeof set !== 'object' || Array.isArray(set)) {
      throw reject(400, 'Invalid save revision or values');
    }
    const keys = Object.keys(set);
    validKeys(keys);
    validKeys(remove);
    if (remove.some(key => Object.hasOwn(set, key))) throw reject(400, 'Cannot set and remove the same key');
    const entries = keys.map(key => [key, JSON.stringify(set[key])]);
    if (entries.reduce((total, [,value]) => total + Buffer.byteLength(value), 0) > limitBytes) throw reject(413, 'Save payload too large');
    const {room, db} = await target(directories, body);
    return transaction(db, true, () => {
      const current = revision(db, room);
      const epoch = currentEpoch(db, room);
      if (expected !== current || (body.epoch ?? 0) !== epoch) {
        throw Object.assign(reject(409, 'Save revision changed'), {revision:current,epoch});
      }
      if (!keys.length && !remove.length) return {revision:current,epoch};
      validateNodes(db, room, set, remove);
      const put = db.prepare('INSERT OR REPLACE INTO items(avatar,chat,key,value) VALUES(?,?,?,?)');
      for (const [key,value] of entries) put.run(...room, key, value);
      const del = db.prepare('DELETE FROM items WHERE avatar=? AND chat=? AND key=?');
      for (const key of remove) del.run(...room, key);
      db.prepare('INSERT OR REPLACE INTO rooms(avatar,chat,revision) VALUES(?,?,?)').run(...room, current + 1);
      return {revision:current + 1,epoch};
    });
  }
  async function nodes(operation, directories, body) {
    const {room, db} = await target(directories, body);
    return transaction(db, operation !== 'lookup', () => nodeOperations[operation](db, room, body));
  }
  return {read, write, nodes, close() {
    for (const db of databases.values()) db.close();
    databases.clear();
  }};
}
