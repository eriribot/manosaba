// Storage-neutral session service. Node owns the account database. TT owns
// one serialized database per stable chat. Both execute these exact operations.
import {byteLength} from './values.mjs';
import {currentEpoch, initNodes, nodeOperations, recoverAiFloor, validateNodes} from './nodes.mjs';

const limitBytes = 16 * 1024 * 1024;
const keyPattern = /^[a-zA-Z0-9._:-]{1,100}$/;

export function reject(status, message) {
  return Object.assign(new Error(message), {status});
}

export const stageStatus = Object.freeze({version:1,storage:'chat',nodes:1,aiFloors:1});
export const maxRequestBytes = 17 * 1024 * 1024;
export function validateRequest(body, length) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw reject(400, 'Expected JSON object');
  if (length > maxRequestBytes) throw reject(413, 'Save payload too large');
}

export function initSchema(db) {
  db.exec(`CREATE TABLE IF NOT EXISTS rooms(avatar TEXT, chat TEXT, revision INTEGER NOT NULL, PRIMARY KEY (avatar,chat));
    CREATE TABLE IF NOT EXISTS items(avatar TEXT, chat TEXT, key TEXT, value TEXT NOT NULL,
      PRIMARY KEY (avatar,chat,key));`);
  initNodes(db);
}

// The route list, read-only flag and action are inseparable. Unknown paths
// cannot invoke properties from the prototype or call internal helpers.
export function sessionRoutes(store) {
  const routes = new Map([
    ['state/read', {readOnly:true, run:store.read}],
    ['state/write', {readOnly:false, run:store.write}],
  ]);
  for (const op of Object.keys(nodeOperations)) {
    routes.set('nodes/' + op, {
      readOnly:op === 'lookup', run:(owner, body) => store.nodes(op, owner, body),
    });
  }
  return routes;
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

export function createTransactions(target) {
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
        bytes += byteLength(row.value);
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
    if (entries.reduce((total, [,value]) => total + byteLength(value), 0) > limitBytes) throw reject(413, 'Save payload too large');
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
  return {read, write, nodes};
}
