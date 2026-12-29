import {tavernGame,readChat,updateChat,storageId} from './manosaba-tavern-store.js';

export const slotsPerPage = 12;
export const manualPageCount = 15;
let connection;
export const routeLabels = {original:'原作回放',player:'男主正篇'};
function returnedToOriginal(data) {
  const flow = data?.run?.flow;
  if (data?.aiFloor || !flow?.vars?.playerRoute || flow.vars.playerQuestionedInLounge !== true) return false;
  // Old saves may have inferred "questioned" without ever playing the lounge. A newly
  // initialized lounge flag or its recorded choice distinguishes those playthroughs.
  if (typeof flow.vars.playerQuestioningDirect !== 'boolean' && !data.lastPoint?.includes('|Player/LoungeQuestioning:')) return false;
  const playerScene = path => /^(?:AI|Player)\//.test(path || '');
  return /^(?:Act\d+_Chapter\d+|Common)\//.test(data.path) && typeof flow.path === 'string' &&
    !playerScene(flow.path) && !flow.stack?.some(frame => playerScene(frame.path));
}
export function saveRoute(data) {
  if (returnedToOriginal(data)) return 'original';
  return data?.route === 'player' || data?.aiFloor || data?.run?.flow?.vars?.playerRoute ||
    /^(?:Player|AI)\//.test(data?.path || '') ? 'player' : 'original';
}
export function restoreSaveRoute(data) {
  if (!returnedToOriginal(data)) return data;
  const {playerProfileId,lastPoint,spoken,nodeId,...original} = data;
  const {flow} = data.run;
  return {...original,route:'original',run:{...data.run,flow:{...flow,vars:{...flow.vars,playerRoute:false}}}};
}

function connect() {
  return connection ||= new Promise((resolve,reject) => {
    const request = indexedDB.open('manosaba-save-slots',2);
    request.onupgradeneeded = event => {
      if (event.oldVersion === 0) {
        request.result.createObjectStore('entries',{keyPath:'id'}).createIndex('kind','kind');
        request.result.createObjectStore('snapshots');
      }
      request.result.createObjectStore('thumbnails');
    };
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const db = request.result;
      db.onversionchange = () => { db.close(); connection = null; };
      resolve(db);
    };
  }).catch(error => { connection = null; throw error; });
}

async function transaction(mode,operation) {
  const db = await connect();
  return new Promise((resolve,reject) => {
    const tx = db.transaction(['entries','snapshots','thumbnails'],mode);
    let result;
    tx.oncomplete = () => resolve(result?.result);
    tx.onabort = () => reject(tx.error || new Error('存档操作中断'));
    result = operation(tx.objectStore('entries'),tx.objectStore('snapshots'),tx.objectStore('thumbnails'));
  });
}

// An old slot's scene may exist in both campaigns. Its snapshot identifies the route.
let routedSlots;
function prepareSlots() {
  if (!routedSlots) routedSlots = classifyOldSlots().catch(error => { routedSlots = null; throw error; });
  return routedSlots;
}
async function classifyOldSlots() {
  const needsCheck = entry => !entry.route || (entry.route === 'player' && !entry.routeChecked &&
    /^(?:Act\d+_Chapter\d+|Common)\//.test(entry.path));
  function classify(slots,routes) {
    const used = new Set(slots.filter(e => e.kind === 'manual' && e.route === 'original').map(e => e.number));
    return slots.map(entry => {
      if (!routes.has(entry.revision)) return entry;
      let route = routes.get(entry.revision), number = entry.number;
      if (route === 'original' && entry.kind === 'manual') {
        if (used.has(number)) {
          number = 1;
          while (used.has(number)) number++;
          if (number > slotsPerPage * manualPageCount) { number = entry.number; route = 'player'; }
        }
        if (route === 'original') used.add(number);
      }
      return {...entry,route,routeChecked:true,...(entry.kind === 'manual' ? {number} : {})};
    });
  }
  if (!tavernGame) return transaction('readwrite',(entries,snapshots) => {
    const all = entries.getAll();
    all.onsuccess = () => {
      const checks = all.result.filter(needsCheck), routes = new Map();
      let left = checks.length;
      for (const entry of checks) {
        const saved = snapshots.get(entry.id);
        saved.onsuccess = () => {
          if (saved.result?.revision === entry.revision) routes.set(entry.revision,saveRoute(saved.result.data));
          if (--left === 0) for (const result of classify(all.result,routes)) {
            if (routes.has(result.revision)) entries.put(result);
          }
        };
      }
    };
  });
  const {slots=[]} = await readChat(['slots']);
  const routes = new Map();
  for (const entry of slots.filter(needsCheck)) {
    const data = await readSlot(entry);
    if (data) routes.set(entry.revision,saveRoute(data));
  }
  if (routes.size) await updateChat(['slots'],({slots=[]}) => {
    const unchecked = new Map(slots.filter(e => needsCheck(e) && routes.has(e.revision)).map(e => [e.revision,routes.get(e.revision)]));
    if (unchecked.size) return {set:{slots:classify(slots,unchecked)}};
  });
}
export async function slotIndex() {
  await prepareSlots();
  if (tavernGame) return (await readChat(['slots'])).slots || [];
  return transaction('readonly',entries => entries.getAll());
}

// Saves reference one immutable profile, so a picture is stored once across all its slots and floors.
export async function readPlayerProfile(id) {
  const get = async key => tavernGame ? (await readChat([key]))[key] :
    transaction('readonly',(_,snapshots) => snapshots.get(key));
  if (id === undefined) id = await get('playerProfile');
  if (typeof id !== 'string' || !/^(?:[a-f\d]{32}|[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12})$/i.test(id)) return null;
  const value = await get('player.'+id);
  return value ? {...value,id} : null;
}

export async function storePlayerProfile(value,activate) {
  const id = storageId(), key = 'player.'+id;
  if (tavernGame) {
    // Reserve the immutable record first. A failed host switch must not
    // replace the current profile or strand a half-created game on reload.
    if (activate) {
      await updateChat([],()=>({set:{[key]:value}}));
      try {
        await activate({...value,id});
        await updateChat([],()=>({set:{playerProfile:id}}));
      } catch (error) {
        await updateChat(['playerProfile'],values=>values.playerProfile===id?null:{remove:[key]}).catch(()=>{});
        throw error;
      }
    } else await updateChat([],() => ({set:{playerProfile:id,[key]:value}}));
  }
  else await transaction('readwrite',(_,snapshots) => {
    snapshots.put(value,key);
    snapshots.put(id,'playerProfile');
  });
  return {...value,id};
}

export const newestAutoFirst = (a,b) => (b.order ?? b.savedAt) - (a.order ?? a.savedAt);

export async function readSlot(entry) {
  if (tavernGame) {
    const key = 'slot.'+entry.revision;
    return (await readChat([key]))[key] || null;
  }
  const record = await transaction('readonly',(_,snapshots) => snapshots.get(entry.id));
  return record?.revision === entry.revision ? record.data : null;
}

export async function readThumbnail(entry) {
  if (!entry.thumbnail) return null;
  if (tavernGame) {
    const key = 'thumb.'+entry.revision, data = (await readChat([key]))[key];
    if (typeof data !== 'string' || !data.startsWith('data:image/jpeg;base64,')) return null;
    const bytes = Uint8Array.from(atob(data.slice('data:image/jpeg;base64,'.length)),c => c.charCodeAt(0));
    return new Blob([bytes],{type:'image/jpeg'});
  }
  const record = await transaction('readonly',(_,__,thumbnails) => thumbnails.get(entry.id));
  return record?.revision === entry.revision ? record.blob : null;
}

function store(entries,snapshots,thumbnails,entry,data,thumbnail) {
  if (thumbnail) {
    entry.thumbnail = true;
    thumbnails.put({revision:entry.revision,blob:thumbnail},entry.id);
  } else thumbnails.delete(entry.id);
  entries.put(entry);
  snapshots.put({revision:entry.revision,data},entry.id);
}

function remove(entries,snapshots,thumbnails,id) {
  entries.delete(id);
  snapshots.delete(id);
  thumbnails.delete(id);
}

export async function deleteSlot(entry) {
  if (tavernGame) return updateChat(['slots'],({slots=[]}) => {
    if (!slots.some(item => item.id === entry.id && item.revision === entry.revision)) return null;
    return {set:{slots:slots.filter(item => item.id !== entry.id)},remove:slotKeys([entry])};
  });
  let deleted = false;
  await transaction('readwrite',(entries,snapshots,thumbnails) => {
    const found = entries.get(entry.id);
    found.onsuccess = () => {
      if (!found.result || found.result.revision !== entry.revision) return;
      remove(entries,snapshots,thumbnails,entry.id);
      deleted = true;
    };
  });
  return deleted;
}

function metadata(id,kind,data,caption) {
  return {id,kind,route:saveRoute(data),routeChecked:true,caption,path:data.path,mode:data.mode,savedAt:Date.now(),revision:storageId()};
}
const slotKeys = entries => entries.flatMap(entry => entry.thumbnail
  ? ['slot.'+entry.revision,'thumb.'+entry.revision] : ['slot.'+entry.revision]);
function routeSlot(candidate,slots) {
  const scoped = candidate.route+':'+candidate.id;
  const slot = slots.find(entry => {
    if (entry.route !== candidate.route || entry.kind !== candidate.kind) return false;
    if (candidate.kind === 'manual') return entry.number === candidate.number;
    if (entry.mode !== candidate.mode) return false;
    const point = candidate.point;
    return point ? entry.point?.scriptPath === point.scriptPath && entry.point.lineIndex === point.lineIndex &&
      entry.point.inlineIndex === point.inlineIndex : !entry.point && entry.path === candidate.path;
  });
  if (slot) return {...candidate,id:slot.id};
  // Migrated slots keep their snapshot and thumbnail IDs, including IDs that now belong to the other route.
  const ids = new Set(slots.map(e => e.id));
  if (candidate.route === 'original' && !ids.has(candidate.id)) return candidate;
  return {...candidate,id:ids.has(scoped) ? scoped+':'+storageId() : scoped};
}
async function storeChatSlot(candidate,data,thumbnail,expectedRevision,node) {
  let image;
  if (thumbnail) image = await new Promise((resolve,reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(thumbnail);
  });
  const keys = node ? ['slots','node.'+node.id,'activeRoute'] : ['slots'];
  const endingKey = candidate.route === 'player' ? 'endings.player' : 'endings';
  if (node?.kind === 'ritual-ending') keys.push(endingKey);
  return updateChat(keys,values => {
    // The write may have reached SQLite even when the acknowledgement was lost.
    if (node && values['node.'+node.id]) return null;
    const slots = values.slots || [];
    const entry = routeSlot(candidate,slots);
    if (node && values.activeRoute && values.activeRoute !== entry.route) throw new Error('此聊天已切换到另一条路线');
    const previous = slots.find(item => item.id === entry.id);
    if (entry.kind === 'manual' && ((previous?.revision ?? null) !== expectedRevision ||
        (previous && previous.route !== entry.route))) return null;
    let retained = slots.filter(item => item.id !== entry.id);
    const removed = previous ? [previous] : [];
    if (entry.kind === 'auto') {
      const autos = retained.filter(item => item.kind === 'auto' && item.route === entry.route).sort(newestAutoFirst);
      entry.order = 1 + Math.max(0,...slots.filter(item => item.kind === 'auto').map(item => item.order ?? item.savedAt));
      removed.push(...autos.slice(slotsPerPage-1));
      retained = retained.filter(item => !removed.includes(item));
    }
    const set = {slots:[...retained,entry],['slot.'+entry.revision]:data};
    if (node) Object.assign(set,{resume:data,['resume.'+entry.route]:data,currentNode:node,['node.'+node.id]:{node,save:data}});
    if (node?.kind === 'ritual-ending') set[endingKey] = [...new Set([...(values[endingKey] || []),'ritual/'+node.ending])];
    if (image) { entry.thumbnail = true; set['thumb.'+entry.revision] = image; }
    return {set,remove:slotKeys(removed)};
  });
}

export async function writeManualSlot(number,data,caption,expectedRevision = null,thumbnail = null) {
  if (!Number.isInteger(number) || number < 1 || number > slotsPerPage * manualPageCount)
    throw new RangeError('存档编号无效');
  await prepareSlots();
  const candidate = {...metadata('manual:'+number,'manual',data,caption),number};
  if (tavernGame) return storeChatSlot(candidate,data,thumbnail,expectedRevision);
  let saved = false;
  await transaction('readwrite',(entries,snapshots,thumbnails) => {
    const found = entries.index('kind').getAll('manual');
    found.onsuccess = () => {
      const entry = routeSlot(candidate,found.result);
      if ((found.result.find(item => item.id === entry.id)?.revision ?? null) !== expectedRevision) return;
      store(entries,snapshots,thumbnails,entry,data,thumbnail);
      saved = true;
    };
  });
  return saved;
}

export async function writeAutoSlot(data,caption,thumbnail = null,node = null) {
  await prepareSlots();
  const point = data.autoSavePoint;
  // The first resumable line can belong to the next script after a goto.
  // Older scene-keyed entries keep their IDs and remain loadable.
  const id = point ? 'auto-point:'+JSON.stringify([data.mode,point.scriptPath,point.lineIndex,point.inlineIndex])
    : 'auto:'+data.mode+':'+data.path;
  const candidate = metadata(id,'auto',data,caption);
  if (point) candidate.point = point;
  if (tavernGame) return storeChatSlot(candidate,data,thumbnail,undefined,node);
  return transaction('readwrite',(entries,snapshots,thumbnails) => {
    const indexed = entries.index('kind').getAll('auto');
    indexed.onsuccess = () => {
      const entry = routeSlot(candidate,indexed.result);
      const previous = indexed.result.filter(item => item.id !== entry.id && item.route === entry.route).sort(newestAutoFirst);
      entry.order = 1 + Math.max(0,...indexed.result.map(item => item.order ?? item.savedAt));
      store(entries,snapshots,thumbnails,entry,data,thumbnail);
      for (const old of previous.slice(slotsPerPage-1)) remove(entries,snapshots,thumbnails,old.id);
    };
  });
}
