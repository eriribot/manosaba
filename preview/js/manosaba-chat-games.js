import {tavernGame,historyReplay,readChat,readGameCard,waitForChatWrites,checkChat} from './manosaba-tavern-store.js';
import {saveRoute,routeLabels} from './manosaba-save-slots.js';

const host = tavernGame && !historyReplay && window.parent.manosabaChatGames;
export const chatGamesEnabled = Boolean(host);
export const takeGame = () => host ? host.take() : null;

export async function switchGame(action) {
  await waitForChatWrites();
  checkChat();
  await host.open(action);
}

function routeResume(values,route) {
  return values.resume && saveRoute(values.resume)===route ? values.resume : values['resume.'+route];
}

async function progress(chatId,route,values,slots,valid) {
  const resume=routeResume(values,route);
  if (valid(resume) && saveRoute(resume)===route) return resume;
  // Some older chats kept slots without a current pointer. Inspect saved data
  // before assigning an unlabelled slot to either route.
  const newest=slots.filter(s=>!s.route || s.route===route).sort((a,b)=>b.savedAt-a.savedAt);
  for (const entry of newest) {
    const key='slot.'+entry.revision;
    const data=(await readGameCard(chatId,[key]))[key];
    if (valid(data) && saveRoute(data)===route) return data;
  }
}

export async function currentGame(route,valid) {
  const values=await readChat(['resume','resume.'+route,'slots']);
  return progress(window.parent.getManosabaSession()?.chatId,route,values,values.slots || [],valid);
}

function jpeg(data) {
  if (typeof data!=='string' || !data.startsWith('data:image/jpeg;base64,')) return null;
  return new Blob([Uint8Array.from(atob(data.slice(23)),c=>c.charCodeAt(0))],{type:'image/jpeg'});
}

function gameCard(chatId,route,save,slots,current,liveImage) {
  const point=save.autoSavePoint;
  const images=slots.filter(s=>s.thumbnail && (!s.route || s.route===route)).sort((a,b)=>b.savedAt-a.savedAt);
  const match=point && images.find(s=>s.point?.scriptPath===point.scriptPath &&
    s.point.lineIndex===point.lineIndex && s.point.inlineIndex===point.inlineIndex);
  const image=match || images.find(s=>s.path===save.path) || images[0];
  const savedAt=image?.savedAt || 0;
  const stamp=chatId.match(/(\d\d)-(\d\d) (\d\d)-(\d\d)-(\d\d) /);
  const label=current ? '上次游玩' : stamp ? stamp[1]+'/'+stamp[2]+' '+stamp.slice(3).join(':') : chatId;
  const chapter=save.aiCaseProgress?.chapter;
  const {nodeId,aiBeat,path}=save, isAI=Boolean(save.aiFloor);
  return {chatId,route,current,path,chapter,savedAt,label,async thumbnail() {
    if (liveImage) {
      const blob=await liveImage;
      if (blob) return blob;
    }
    if (isAI) {
      const {resumePicture}=await readGameCard(chatId,['resumePicture']);
      if (resumePicture?.nodeId===nodeId && resumePicture.beat<=aiBeat) {
        const blob=jpeg(resumePicture.image);
        if (blob) return blob;
      }
    }
    if (!image) return null;
    const key='thumb.'+image.revision;
    return jpeg((await readGameCard(chatId,[key]))[key]);
  }};
}

// The host enumerates only JSONL names for this character. Fetch the stage's
// bookmarks, never the chat transcript. Only visible cards request image bytes.
export async function listGames(values,entries,valid,live) {
  if (!host) return null;
  const active=window.parent.getManosabaSession()?.chatId;
  const cards=[];
  async function add(chatId,route,values,slots) {
    const save=await progress(chatId,route,values,slots,valid);
    if (!save) return;
    const current=chatId===active;
    const image=current && live?.route===route && live.nodeId===save.nodeId ? live.image : null;
    cards.push(gameCard(chatId,route,save,slots,current,image));
  }
  for (const route of Object.keys(routeLabels)) await add(active,route,values,entries);
  const ids=(await host.list()).filter(id=>id!==active);
  async function scan() {
    while (ids.length) {
      const id=ids.shift();
      try {
        const remote=await readGameCard(id,['resume','slots','resume.player','resume.original']);
        // Older chats may have one progress point for each of the two routes.
        for (const route of Object.keys(routeLabels)) {
          await add(id,route,remote,remote.slots || []);
        }
      } catch (error) {
        if (error.status!==404) throw error;
      }
    }
  }
  await Promise.all(Array.from({length:Math.min(3,ids.length)},scan));
  return cards.sort((a,b)=>Number(b.current)-Number(a.current) || b.savedAt-a.savedAt || b.chatId.localeCompare(a.chatId));
}
