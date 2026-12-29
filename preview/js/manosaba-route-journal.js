import {tavernGame,readChat,updateChat,storageId} from './manosaba-tavern-store.js';

// The original manual bookmark and autosave stay independent of the route journal.
// Keep scene snapshots out of the index read by the menu.
let database;
function connect() {
  return database ||= new Promise((resolve, reject) => {
    const request = indexedDB.open('manosaba-route-journal', 1);
    request.onupgradeneeded = () => {
      for (const store of ['points','saves','endings']) request.result.createObjectStore(store);
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  }).catch(error => { database = null; throw error; });
}
async function transact(stores, mode, write) {
  const db = await connect();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(stores, mode);
    let result;
    tx.oncomplete = () => resolve(result?.result);
    tx.onabort = () => reject(tx.error || new Error('路线记录写入中断'));
    result = write(tx);
  });
}
export function keepPoint(point, save) {
  if (tavernGame) return updateChat(['points'],({points=[]}) => {
    if (points.some(item => item.id === point.id)) return null;
    const saveKey = 'route.'+storageId();
    return {set:{points:[...points,{...point,tried:[],saveKey}],[saveKey]:save}};
  });
  return transact(['points','saves'], 'readwrite', tx => {
    const points = tx.objectStore('points'), found = points.get(point.id);
    found.onsuccess = () => {
      if (found.result) return;
      points.add({...point, tried:[]}, point.id);
      tx.objectStore('saves').add(save, point.id);
    };
  });
}
export function markOption(pointId, optionId) {
  if (tavernGame) return updateChat(['points'],({points=[]}) => {
    const point = points.find(item => item.id === pointId);
    if (!point || point.tried.includes(optionId)) return null;
    point.tried.push(optionId);
    return {set:{points}};
  });
  return transact('points', 'readwrite', tx => {
    const points = tx.objectStore('points'), found = points.get(pointId);
    found.onsuccess = () => {
      const point = found.result;
      if (point && !point.tried.includes(optionId)) {
        point.tried.push(optionId);
        points.put(point, pointId);
      }
    };
  });
}
export function keepEnding(path,route = 'original') {
  const key = route === 'player' ? 'endings.player' : 'endings';
  if (tavernGame) return updateChat([key],values => {
    const endings = values[key] || [];
    return endings.includes(path) ? null : {set:{[key]:[...endings,path]}};
  });
  const id = route === 'player' ? 'player:'+path : path;
  return transact('endings', 'readwrite', tx => tx.objectStore('endings').put(id,id));
}
export function routeIndex(route = 'original') {
  const key = route === 'player' ? 'endings.player' : 'endings';
  if (tavernGame) return readChat(['points',key]).then(values => [values.points || [],values[key] || []]);
  const all = store => transact(store,'readonly',tx => tx.objectStore(store).getAll());
  return Promise.all([all('points'),all('endings').then(ids => route === 'player'
    ? ids.filter(id => id.startsWith('player:')).map(id => id.slice(7)) : ids.filter(id => !id.startsWith('player:')))]);
}
export function pointSave(id) {
  if (tavernGame) return readChat(['points']).then(async ({points=[]}) => {
    const key = points.find(item => item.id === id)?.saveKey;
    return key ? (await readChat([key]))[key] : null;
  });
  return transact('saves','readonly',tx => tx.objectStore('saves').get(id));
}
