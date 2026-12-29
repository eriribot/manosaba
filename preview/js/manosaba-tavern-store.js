// The card's playthrough lives in the signed-in Tavern user's chat-scoped Node store.
const query = typeof location === 'undefined' ? null : new URLSearchParams(location.search);
export const tavernGame = query?.get('embed') === 'tavern';
export const historyReplay = tavernGame && query.has('historyNode');
const avatar = query?.get('avatar'), chatId = query?.get('chatId');
let csrf, pending = Promise.resolve();
let epoch;
const preferences = {};
export function storageId() {
  if (typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  return Array.from(crypto.getRandomValues(new Uint8Array(16)),n => n.toString(16).padStart(2,'0')).join('');
}

export function checkChat() {
  const active = window.parent !== window && window.parent.getManosabaSession?.();
  if (!avatar || !chatId || active?.avatar !== avatar || active?.chatId !== chatId)
    throw new Error('酒馆聊天已切换，请重新打开当前聊天的舞台');
}
async function fetchStore(url,options) {
  try { return await fetch(url,{...options,signal:AbortSignal.timeout(20000)}); }
  catch (error) {
    throw new Error(error.name === 'TimeoutError' ? '连接酒馆存档服务超时' : '与酒馆存档服务的连接中断',{cause:error});
  }
}
async function request(action,payload,area='state') {
  if(historyReplay && (area!=='state' || action!=='read'))throw new Error('回放期间不能更改聊天进度');
  checkChat();
  async function token() {
    const response = await fetchStore('/csrf-token',{cache:'no-store'});
    if (!response.ok) throw Object.assign(new Error('无法连接酒馆'),{status:response.status});
    const {token} = await response.json();
    if (typeof token !== 'string') throw new Error('酒馆请求验证失败');
    return token;
  }
  for (let attempt=0;attempt<2;attempt++) {
    const header = await (csrf ||= token().catch(error => { csrf=null; throw error; }));
    checkChat();
    const response = await fetchStore('/api/plugins/manosaba/'+area+'/'+action,{
      method:'POST', cache:'no-store', headers:{'Content-Type':'application/json','X-CSRF-Token':header},
      body:JSON.stringify({avatar,chatId,...payload})
    });
    if (response.status === 403 && !attempt) { csrf=null; continue; }
    if (response.status === 409 && action === 'write') {
      const conflict = await response.json();
      if (conflict.epoch !== undefined && conflict.epoch !== payload.epoch)
        throw new Error('此聊天已从楼层回溯，请重新载入舞台');
      return null;
    }
    if (!response.ok) throw Object.assign(new Error('酒馆存档服务 HTTP '+response.status),{status:response.status});
    const result = await response.json();
    if (!Number.isSafeInteger(result.revision) || result.revision < 0 ||
        (action === 'read' && (!result.values || typeof result.values !== 'object')))
      throw new Error('酒馆存档服务响应无效');
    return result;
  }
}

export async function readChat(keys) {
  await pending;
  return (await request('read',{keys})).values;
}
// Cross-chat browsing is read-only. Never change this frame's writer, epoch or preferences.
export async function readGameCard(otherChat,keys) {
  await pending;
  if (historyReplay || !otherChat) throw Error('无法读取聊天存档');
  const result=await request('read',{chatId:otherChat,keys});
  checkChat();
  return result.values;
}
export function waitForChatWrites() { return pending; }

// Changing the active floor is a rewind: the server invalidates every older writer.
export async function restoreAiSlot(replyKey,expectedNodeId,slotRevision) {
  await pending;
  return request('restore',{replyKey,expectedNodeId,slotRevision},'nodes');
}

// makeChange runs again against fresh values on conflict, including writes from a second tab.
// Returning no change preserves the server revision (e.g. a stale manual-slot overwrite).
export function updateChat(keys,makeChange) {
  if(historyReplay)return Promise.resolve(false);
  const expectedEpoch = epoch;
  const task = pending.then(async () => {
    for (let attempt=0;attempt<5;attempt++) {
      const {revision,values,epoch:now} = await request('read',{keys});
      if ((now ?? 0) !== expectedEpoch) throw new Error('此聊天已从楼层回溯，请重新载入舞台');
      const change = makeChange(values);
      if (!change) return false;
      if (await request('write',{revision,epoch:expectedEpoch,set:change.set || {},remove:change.remove || []})) return true;
    }
    throw new Error('当前聊天正在另一处写档，请重试');
  });
  pending = task.catch(() => {});
  return task;
}
export function reportStorageError(error) {
  window.dispatchEvent(new CustomEvent('manosaba:storage-error',{detail:error.message}));
}
export async function openChatStore() {
  if (location.pathname !== '/api/plugins/manosaba/resource/stage/manosaba.html')
    throw new Error('请从酒馆角色卡打开服务器舞台');
  const keys=['progress','progress.player','speed','audio','resume','slots','currentNode','playerProfile'];
  let initial;
  try { initial = await request('read',{keys}); }
  catch (error) {
    if (historyReplay || error.status !== 404 || !await window.parent.ensureManosabaChat?.()) throw error;
    initial = await request('read',{keys});
  }
  epoch = initial.epoch ?? 0;
  const {resume,slots=[],currentNode,playerProfile,...settings} = initial.values;
  Object.assign(preferences,settings);
  return {resume,currentNode,playerProfile,hasSlots:slots.length > 0};
}
export const chatSetting = key => preferences[key];
export function saveChatSetting(key,value) {
  preferences[key] = value;
  void updateChat([],() => ({set:{[key]:value}})).catch(reportStorageError);
}
function mergeProgress(previous,value) {
  return {
    g_gameProgress:Math.max(previous?.g_gameProgress || 0,value.g_gameProgress || 0),
    g_moviePlayed:Math.max(previous?.g_moviePlayed || 0,value.g_moviePlayed || 0),
    g_playedCorrectChoice:(previous?.g_playedCorrectChoice | 0) | (value.g_playedCorrectChoice | 0)
  };
}
export function saveProgress(value,route) {
  const key = route === 'player' ? 'progress.player' : 'progress';
  const before = preferences[key];
  const progress = mergeProgress(before,value);
  if (before && Object.keys(progress).every(key => before[key] === progress[key])) return;
  preferences[key] = progress;
  void updateChat([key],values => ({set:{[key]:mergeProgress(values[key],progress)}}))
    .catch(error => { if (preferences[key] === progress) preferences[key] = before; reportStorageError(error); });
}
export async function hasRouteResume() {
  const values = await readChat(['resume.original','resume.player']);
  return Boolean(values['resume.original'] || values['resume.player']);
}
