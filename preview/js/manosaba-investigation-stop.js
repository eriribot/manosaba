import {caseEvents} from './manosaba-case-event-data.js';
import {investigationMaps} from './manosaba-investigation-data.js';

// Resolve player intent against the open map only. A longer room name wins
// at the same position (审判庭入口过道 must never send the player to 审判庭).
const aliases={
  BasementHallway:['地下走廊','地下通道','地牢过道'],
  Lake:['湖边','湖畔','湖岸','湖泊'],
  Lounge:['会客室'], EntranceHall:['玄关'], Infirmary:['医务间','保健室'],
  MessHall:['餐厅'], Showers:['淋浴室'], SolitaryConfinement:['禁闭室','拷问室'],
  FrontGuesthouse:['招待所前'], CourtroomHallway:['审判庭前的过道','审判庭前过道','审判庭入口走廊'],
};
const indirect=/[?？]|如果|假如|要是|打算|准备|计划|想去|考虑|建议|据说|听说|提到|回忆|昨天|之前|刚才|曾经|去过|路过|经过|途经|稍后|等会|待会|明天|取消|算了|放弃|拒绝|没去|未能|失败|改去|没法|无法|并非|让|叫她|拜托|请她|告诉|提醒|说过|(?:别|不|没|未)(?:再|要|想|能|去|查|调查|拍|搜|取证|收集|前往)/u;
const travel=/^(?:去往|前往|走向|赶往|来到|抵达|进入|走进|回到|返回|赶到|走到|回|去|到|在|留在|对|往)/u;
const task=/^(?:进行)?(?:现场)?(?:查证|调查|搜查|搜索|搜证|取证|勘查|勘验|搜寻|搜集|收集|查找|寻找|检查|查看现场|核对|拍照|拍下|拍摄|拍一张|(?:找|取|拿|获取)(?:到|回|一下)?(?:这里的|那里的)?(?:证物|证据|线索))/u;
const playerVerb=part=>part.replace(/^(?:我|男主角?|主角)?(?:先|再|就|直接|现在|马上|立刻|继续|一起|重新|动身|随后|仔细|认真|接着)*/u,'')
  .replace(/^(?:和|与|带着|跟|陪同)[\p{Script=Han}]{1,6}?(?:一起|一同|(?=去|到|前往|返回|回到))/u,'');

export function investigationLocation(view,turn,scene,byAction=false) {
  if(!view || view.complete || typeof turn?.text!=='string')return;
  let text=turn.text.trim();
  if(!text || text.includes('【导演指令'))return;
  text=text.replace(/^(?:“[^”]*”|「[^」]*」|『[^』]*』|"[^"]*")\s*/u,'').replace(/\s+/gu,'');
  if(!text || /[<>「『“"]/u.test(text) || indirect.test(text))return;
  if(turn.name && text.startsWith(turn.name))text=text.slice(turn.name.length);
  if(byAction)text=text.replace(/再次/gu,'再');
  text=playerVerb(text).replace(/[。！!，,]+$/u,'');
  const sites=view.activities.filter(s=>s.id!=='court');
  const names=new Map();
  for(const s of sites){
    for(const name of [s.room,...(aliases[s.id]||[])])names.set(name,s);
    if(s.id==='BasementHallway' && view.chapter==='Act01_Chapter01')
      for(const cell of ['4号牢房','四号牢房','诺亚的牢房'])names.set(cell,s);
  }
  // All names come from the fixed local map, never a model response.
  const labels=[...names.keys()].sort((a,b)=>b.length-a.length);
  if(!labels.length)return;
  const places=text.match(new RegExp(labels.join('|'),'gu'))||[];
  const here=sites.find(s=>s.room===scene || s.id==='BasementHallway' && scene==='牢房' && view.chapter==='Act01_Chapter01');
  const site=places.length ? names.get(places[0]) : here;
  if(!site || site.done || places.some(p=>names.get(p)!==site))return;
  const target=places[0] || text.match(/此处|这里|这儿|原地|就地|当前地点/u)?.[0];
  return {site,text,target,places};
}

export function freeInvestigationSite(view,turn,scene) {
  const location=investigationLocation(view,turn,scene);
  if(!location)return;
  const {site,text,target,places}=location;
  if(!target)return;
  const i=text.indexOf(target);
  const before=text.slice(0,i).replace(/(?:(?:B1F|[12]F|地下[1一]层|[一二12]楼)的?)$/iu,'');
  const after=text.slice(i+target.length).replace(/^(?:处|那边|那里|门口|一带|里面|内|里|附近)?[，,。]*/u,'');
  const verb=before.replace(travel,'');
  // A bare destination and a deliberate journey are map choices. With an
  // extra purpose, require actual investigation instead of e.g. meeting a friend.
  if(!after && places.length && !verb && !/^(?:在|对|留在)$/u.test(before))return site.id;
  if(verb==='看看' && /^(?:有|能).*?(?:线索|证据|证物)/u.test(after))return site.id;
  if(verb){
    // “调查地下过道” places the verb before the destination.
    if(task.test(verb) && /^(?:一下|一遍|清楚|完|：|:)?$/u.test(verb.replace(task,'')))return site.id;
    return;
  }
  // Check the action of the player, not a noun such as “调查结果” in
  // someone else's conversation. Never search the generated story.
  if(after.split(/[，,。；;！!]/u).some(part=>{
    const action=playerVerb(part).replace(/^(?:掏出|拿起|举起|用)(?:手机|相机)/u,'');
    return task.test(action) && !/^(?:调查|搜查|查证)(?:结果|情况|报告|记录|进度)/u.test(action);
  }))return site.id;
}

// Compatibility for investigationRevision 1 only. Keep its single receipt
// on the original page so a replay cannot change an existing child branch.
export function investigationCompletion(state,site) {
  const {chapter,done,visited=[],divergent}=state.progress;
  const map=investigationMaps[chapter],node=map?.nodes[site.id];
  if(!node || site.source!==node.source || visited.includes(site.id))return;
  const events=caseEvents[chapter].events,known=new Set(done),book={};
  const earned=[];
  let count=0;
  function collect(key) {
    const event=events[key],deltas=event?.book;
    if(known.has(key) || !deltas?.length || !event.requires.every(k=>known.has(k)))return;
    for(const {category,id,version} of deltas){
      if(!['Clue','Map','Note'].includes(category))return;
      const prior=book[category]?.[id] ?? state.book?.[category]?.[id] ?? 0;
      if(version!==prior+1)return;
    }
    for(const {category,id,version} of deltas){
      (book[category]??={})[id]=version;
      if(category==='Clue')count++;
    }
    known.add(key);
    earned.push(key);
  }
  if(!divergent){
    for(const key of node.events)collect(key);
    // A later visit may establish a missing prerequisite for a revision
    // already witnessed elsewhere (e.g. the courtroom and its hallway).
    for(const id of visited)for(const key of map.nodes[id]?.events||[]){
      if(events[key]?.requires.some(k=>earned.includes(k)))collect(key);
    }
  }
  const summary=count?'魔女手册已收录或更新 '+count+' 件证物。':earned.length?'魔女手册的记录已更新。':'';
  return {events:earned,text:site.room+'查证完毕。'+summary};
}
