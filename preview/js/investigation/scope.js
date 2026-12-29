import {caseEvents} from '../manosaba-case-event-data.js';
import {investigationMaps} from '../manosaba-investigation-data.js';
import {investigationLocation} from '../manosaba-investigation-stop.js';
import {investigationScene} from '../manosaba-investigation-scenes.js';
import {investigationTarget} from './targets.js';

// Only a whole command changes the scope. Quotes, questions, plans, negatives
// and object-specific actions must never match a substring of a shortcut.
const plain=text=>typeof text==='string'?text.trim().replace(/[。！!]+$/u,'').trim():'';
const review=/^(?:我)?(?:再|先)?(?:翻看|翻阅|查看|打开|看看|核对)(?:一下)?(?:已有的?|已收录的?|已取得的?|手册里?的?|手头的?)?(?:证据|证物|魔女手册|手册)$/u;
const skip=/^(?:我)?(?:直接|一键)?(?:(?:跳过|略过|省略)(?:本案的?|剩下的?|剩余的?)?(?:调查|查证|搜查|搜证)(?:阶段|过程)?|(?:拿齐|收齐|拿全|收全)(?:全部|所有|本案的?)?(?:证据|证物))(?:(?:，|,)?(?:直接)?(?:去|进|进入|前往)(?:庭审|审判庭|庭))?$/u;
const brief=/^(?:我|大家|我们)?(?:一起|分头|直接|一键)?(?:查证据|查证物|搜证据|查全案|调查全案|查完整案|查完所有地点|(?:把)?(?:这起案件|本案|全案|整案|剩下的|余下的|剩余的|全部|所有)(?:地点|证据|证物|线索)?(?:都|全部|统统)?(?:查完|搜完|查清楚?|调查完|查证完|查一遍)|(?:查完|搜完|调查|查证|收集|搜集)(?:全案的?|本案的?|剩下的|余下的|剩余的|全部|所有)(?:地点|证据|证物|线索))$/u;

export function caseCommand(text,waiting=false){
  const input=plain(text);
  if(review.test(input))return 'review';
  if(skip.test(input) || waiting && input==='跳过')return 'skip';
  if(brief.test(input))return 'brief';
}

// After a concrete action the player may hand a photo to someone or ask
// for a second opinion. Re-parse only the action, never the quoted request.
// A cancellation, a failed attempt or another trip still vetoes this split.
export function beforeHandoff(text){
  if(!text || /[<>]|【导演指令|撤销|取消|算了|放弃|失败|未遂|没能|并未|没(?:有)?(?:拍|查|拿|看|保存|记录)|不算|假装|说说而已/u.test(text))return;
  const cut=/[，,。；;！!]\s*(?:(?:我)?(?:再|随后|然后|接着)?(?:把|将)(?:[^，,。；;！!「“『"]{0,12})(?:照片|相片|原图|手机|记录|图像)(?:[^，,。；;！!「“『"]{0,8})(?:交给|递给|拿给|发给|给)|(?:我)?(?:请|让)(?:她|大家|[\p{Script=Han}]{2,6})(?:先|独立|自己|也|再)?(?:判断|核对|看看|确认)|[「“『"])/u.exec(text);
  if(!cut)return;
  const tail=text.slice(cut.index+1).replace(/“[^”]*”|「[^」]*」|『[^』]*』|"[^"]*"/gu,'');
  if(/[?？「“『"]|(?:再|然后|接着|我)(?:去|前往|到|找|拍|搜|检查|调查|收下|打开|拿起|捡起)|跳过|查完|开庭|庭审/u.test(tail))return;
  return text.slice(0,cut.index);
}

export function wholeRoom(view,turn,scene){
  const loc=investigationLocation(view,turn,scene,true);
  if(!loc?.target || !loc.places.length && loc.site.room!==scene ||
     /[“”「」『』"‘’<>？?]/u.test(turn.text))return;
  const input=loc.text.replace(loc.target,'@');
  const [left,right,more]=input.split('@');
  if(more!==undefined)return;
  const before=left.replace(/^(?:去往|前往|走到|回到|去|到|在|回|把|将|对)?(?:(?:B1F|[12]F|地下[1一]层|[一二12]楼)的?)?/iu,'');
  const after=right.replace(/^(?:那边|这里|一带|现场|里面)?(?:的?(?:剩余|其余|剩下|全部|所有)?的?(?:证据|证物|线索))?[，,]?/u,'');
  if(before && after)return;
  if(/^(?:进行|继续|全部|都|仔细|彻底|完整|逐一|再)?(?:调查|查证|搜查|搜证|勘查|查完|查清|搜完|查遍)(?:一下|一遍|完毕|完|清楚|：|:)?$/u.test(before || after))
    return loc.site.id;
}

export const shortcuts={
  brief:'分头搜查剩余地点，汇总为一份简报。只核对本案事实，不提前开庭。',
  skip:'跳过调查，按本分支的查证记录直接汇总。等我听集合广播。',
};
export function sweepDraft(view,mode){
  if(!view?.active || view.complete || view.divergent || !Object.hasOwn(shortcuts,mode))return '';
  return '【导演指令：查证/'+view.chapter+'/'+mode+' '+shortcuts[mode]+'】';
}

export function sweepMode(view,text,waiting){
  if(!view || view.complete || !text)return;
  if(text.includes('【导演指令')){
    for(const mode of Object.keys(shortcuts))if(sweepDraft(view,mode)===text)return mode;
    return;
  }
  return caseCommand(text,waiting);
}

// A very short final stop may need context for the chronicle. Use only
// this case's already unlocked, exact revisions from the opening handbook.
export function previousInvestigationClues(progress,book,entries){
  const chapter=progress?.chapter,map=investigationMaps[chapter];
  if(!map || progress.divergent || !book?.Clue || !entries?.Clue)return [];
  const result=[];
  for(const route of Object.values(map.nodes))for(const key of route.events){
    const target=investigationTarget(caseEvents[chapter].events[key]);
    if(target?.category!=='Clue' || !progress.done.includes(key) || book.Clue[target.id]!==target.version)continue;
    const entry=entries.Clue[target.id]?.[target.version];
    const text=entry?.description?.zh?.replace(/<br\s*\/?>/giu,'').trim();
    if(text && !/[<>]/u.test(text))result.push('「'+target.label+'」'+text);
  }
  return result;
}

// Dry-run the same authored beats in order. Include stops with no items and
// the late courtroom revisions, without ever changing the parent's inventory.
export function remainingInvestigation(state,view){
  if(!view || view.complete || view.divergent || state.progress.executionConfirmed)return;
  const {chapter,activities}=view, map=investigationMaps[chapter], events=caseEvents[chapter].events;
  const done=new Set(state.progress.done),visited=new Set(state.progress.visited);
  if(!done.has('discovery') || events.discovery2 && !done.has('discovery2') ||
      done.has('preVote') || done.has('epilogue') || state.dossier?.globals?.prevented_cases?.[chapter])return;
  for(const key of ['discovery','discovery2','investigate','announce']){
    if(events[key] && (!done.has(key) || events[key].requires.some(k=>!done.has(k))))return;
  }
  const versions=new Map(),added=new Set(),updated=new Set(),other=new Set(),keys=[],sites=[],notes=[];
  const at=t=>versions.get(t.category+'/'+t.id) ?? state.book?.[t.category]?.[t.id] ?? 0;
  for(const site of activities){
    if(site.done)continue;
    const route=map.nodes[site.id],labels=[],statements=[],observations=[];
    const staged={...state,progress:{...state.progress,done:[...done],visited:[...visited]}};
    for(const beat of investigationScene(route,staged,{report:true})){
      if(!beat.events.length)statements.push(beat.text);
      for(const key of beat.events){
        const event=events[key];
        if(!event || done.has(key) || event.requires.some(k=>!done.has(k)))return;
        if(key!=='review'){
          const t=investigationTarget(event);
          if(!t || at(t)!==t.version-1)return;
          versions.set(t.category+'/'+t.id,t.version);
          if(t.category!=='Clue')other.add(t.label);
          else if(!state.book?.Clue?.[t.id])added.add(t.id);
          else updated.add(t.id);
          labels.push((t.version>1?'更新':'')+t.label);
          observations.push(beat.text);
        }
        done.add(key);keys.push(key);
      }
    }
    const testimony=!route.events.length;
    sites.push(site.id);visited.add(site.id);
    notes.push({room:site.room,testimony,labels,statement:statements.join(''),observations});
  }
  // A visited room can still have a pending revision. Refuse the whole sweep
  // if a prerequisite is missing, even if the map alone would look complete.
  for(const route of Object.values(map.nodes))for(const key of route.events){
    const t=investigationTarget(events[key]);
    if(!done.has(key) || t && at(t)<t.version)return;
  }
  if(!sites.length || !events.summon?.requires.every(k=>done.has(k)))return;
  const interviews=notes.filter(n=>n.testimony).length;
  const counts=['新增 '+added.size+' 件证物',updated.size && '更新 '+updated.size+' 件',
    other.size && '另有 '+other.size+' 项手册记录',interviews && '核对 '+interviews+' 处证言'].filter(Boolean).join('，');
  const text=counts+'。已查完 '+activities.length+' 处。';
  const facts=notes.map(({room,labels,statement})=>room+'　'+
    [labels.join('、'),statement].filter(Boolean).join('。')).join('\n');
  return {sites,notes,facts,receipt:{events:keys,text},summary:'调查记录汇总\n'+text+'\n'+facts};
}
