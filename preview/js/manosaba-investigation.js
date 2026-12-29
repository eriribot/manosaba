import {investigationMaps} from './manosaba-investigation-data.js';
import {caseEvents} from './manosaba-case-event-data.js';
import {investigationScene} from './manosaba-investigation-scenes.js';
import {freeInvestigationSite} from './manosaba-investigation-stop.js';
import {freeAction} from './investigation/free-action.js';
import {investigationProcess} from './investigation/process.js';
import {beforeHandoff,remainingInvestigation,sweepDraft,sweepMode,wholeRoom} from './investigation/scope.js';

const rooms={
  BasementHallway:'地下过道',Lake:'湖',Lounge:'会客厅',EntranceHall:'玄关大厅',
  Infirmary:'医务室',MessHall:'食堂',RecreationRoom:'娱乐室',Showers:'淋浴房',
  SolitaryConfinement:'惩罚室',ChamberSalamander:'火精之室',ChamberUndine:'水精之室',
  ChamberGnome:'地精之室',FrontGuesthouse:'招待所',Warehouse:'仓库',
  Courtroom:'审判庭',CourtroomHallway:'审判庭入口过道',
};
const closed=['rescue','summon','enter','bell','open','provisional','verdict','outcome'];

// A native map sets a bit on departure, before playing the destination.
// A mid-scene fork inherits only the other completed sites. Ignore a mask
// outside this particular map loop, since exploration shares the variable.
export function nativeInvestigationVisits(chapter,path,flags){
  const map=Object.hasOwn(investigationMaps,chapter) && investigationMaps[chapter];
  if(!map || !Number.isSafeInteger(flags) || flags<0 || flags>map.mask)return;
  const rows=Object.entries(map.nodes);
  if(path!==map.source && !rows.some(([,node])=>node.source===path))return;
  const visited=[],tracks=new Map();
  for(const [id,node] of rows){
    const completed=node.source!==path && Boolean(flags & (1<<node.flag));
    if(completed)visited.push(id);
    tracks.set(node.source,completed);
  }
  return {visited,tracks};
}

// Public map data never includes future dialogue, evidence names or node keys.
export function investigationView(state){
  const {chapter,done=[],visited=[]}=state?.progress || {};
  const map=Object.hasOwn(investigationMaps,chapter) && investigationMaps[chapter];
  if(!map || !done.includes('investigate') || closed.some(key=>done.includes(key)) ||
    state.dossier?.globals?.prevented_cases?.[chapter])return;
  const activities=Object.entries(map.nodes).map(([id,row])=>{
    const room=rooms[id],seen=visited.includes(id);
    const floor=row.floor==='F2_1' && state.book?.Map?.F2>=2?'F2_2':row.floor;
    return {id,area:id,room,floor,cost:0,done:seen,label:'查证 · '+room,
      description:seen?'已完成此处的查证。':'前往'+room+'，调查现场并核对线索。'};
  });
  const remaining=activities.filter(row=>!row.done).length;
  const complete=remaining===0;
  if(complete)activities.push({id:'court',area:'Courtroom',room:'审判庭',floor:'F1_1',cost:0,done:false,
    label:'前往审判庭',description:'查证结束，响应集合通知，等待正式开庭。'});
  const hint=complete?'各处已查证完毕，可以前往审判庭。':'还有 '+remaining+' 处待查证。地图移动不消耗 AP。';
  return {active:true,chapter,activities,complete,hint,divergent:state.progress.divergent===true};
}

export function investigationDraft(view,id){
  if(id==='skip' || id==='brief')return sweepDraft(view,id);
  const option=view?.activities?.find(row=>row.id===id);
  if(!option || option.done)return '';
  const text=id==='court'?'响应集合通知，前往审判庭。停在候庭，不提前开庭。':
    '前往'+option.room+'查证。'+(view.divergent?'现场已经改变，只按本局实际所见交流，不补原定证物。':
      '舞台先播放本地点的调查片段，再接着写现场交流。')+'不要重复收录证物、转场或提前开庭。';
  return '【导演指令：查证/'+view.chapter+'/'+id+' '+text+'】';
}

export function investigationNode(state,id){
  const view=investigationView(state),choice=view?.activities.find(a=>a.id===id);
  if(!choice || choice.done)return;
  const {chapter}=view,events=caseEvents[chapter].events;
  if(id==='court')return {...choice,source:events.summon.source,
    beats:[{speaker:'',text:'钟声响彻监牢。广播通知大家结束调查，前往审判庭集合。',events:['summon']}]};
  const node=investigationMaps[chapter].nodes[id];
  if(view.divergent)return {...choice,source:node.source,
    beats:[{speaker:'',text:'来到'+choice.room+'。先核对眼前的情况，看看与先前的见闻有哪些出入。',events:[]}]};
  return {...choice,source:node.source,beats:investigationScene(node,state)};
}

export function chosenInvestigation(state,turn,{freeText=false,byAction=false,scoped=false,waiting=false,scene}={}){
  const text=String(turn?.text || '');
  if(scoped){
    const view=investigationView(state);
    if(!view)return;
    if(view.complete)return text===investigationDraft(view,'court')?investigationNode(state,'court'):undefined;
    const mode=sweepMode(view,text,waiting);
    if(mode==='review')return;
    if(mode){
      const sweep=remainingInvestigation(state,view);
      return sweep && {...sweep,mode};
    }
    if(!view.divergent && !text.includes('【导演指令')){
      // Keep a personal action even when the player sends others away.
      // A request about the rest is never permission to replace this shot.
      const focus=view.chapter==='Act01_Chapter01' &&
        /^(?:我)?(?:自己|亲自)?拍(?:下|摄)?(?:城崎)?诺亚[，,](?:余下|剩下|其余)的(?:交给大家|由大家调查)[。！!]?$/u.test(text.trim())
        ?{...turn,text:'我拍下诺亚的遗体。'}:turn;
      const single=freeAction(state,view,focus,scene);
      if(single?.receipt)return single;
      const own=beforeHandoff(text);
      if(own){
        const action=freeAction(state,view,{...turn,text:own},scene);
        if(action?.receipt)return action;
      }
      const id=wholeRoom(view,turn,scene);
      return id?investigationNode(state,id):single;
    }
  }
  if(byAction && !text.includes('【导演指令'))
    return freeAction(state,investigationView(state),turn,scene);
  if(freeText && !text.includes('【导演指令')){
    const id=freeInvestigationSite(investigationView(state),turn,scene);
    return id && investigationNode(state,id);
  }
  const picks=[...text.matchAll(/【导演指令：查证\/(Act0[12]_Chapter0[1-6])\/([A-Za-z]+) [^】\r\n]+】/gu)];
  if(picks.length!==1 || picks[0][1]!==state?.progress?.chapter || text.includes('【导演指令：放风/'))return;
  const id=picks[0][2];
  if(picks[0][0]!==investigationDraft(investigationView(state),id))return;
  return investigationNode(state,id);
}

export function investigationPreview(state,turn,scene,waiting=false){
  const view=investigationView(state);
  if(!view || view.complete || !turn?.text?.trim())return;
  const mode=sweepMode(view,turn.text,waiting);
  if(mode==='review')return {mode,label:'仅翻阅手册'};
  const node=chosenInvestigation(state,turn,{byAction:true,scoped:true,waiting,scene});
  if(mode && !node)return {mode:'blocked',label:view.divergent?'现场已改变，请逐处查证':'尚缺必要发现或证物版本，请先核对现场'};
  if(!node)return;
  if(node.mode)return {mode,label:(mode==='skip'?'跳过调查 · 本地收录':'全案简报')+' · 余 '+node.sites.length+' 处'};
  if(node.receipt)return {mode:'single',label:'单件取证 · '+node.room};
  if(node.free && !node.complete)return {mode:'visit',label:'仅到场 · '+node.room};
  const events=caseEvents[view.chapter].events;
  const count=node.beats.flatMap(b=>b.events).filter(k=>events[k]?.book?.length).length;
  return {mode:'room',label:'整处 · '+node.room+(count?' · 余 '+count+' 项':' · 核对证言')};
}

export function investigationWriterContext(state,turn,scene,waiting=false){
  const text=turn?.text;
  if(typeof text!=='string' || !text.trim())return;
  const node=chosenInvestigation(state,turn,{byAction:true,scene,scoped:true,waiting});
  if(node?.mode==='brief')return {mode:'brief',brief:node.facts};
  if(node?.mode==='skip')return {mode:'skip',summary:node.summary};
  if(text.includes('【导演指令') || node && !node.free){
    if(node)return node.room+'。'+node.beats.map(row=>row.text).join('').slice(-640);
    return;
  }
  const process=investigationProcess(state,investigationView(state));
  if(process)return {process,site:node && node.room+'。'+node.beats.map(row=>row.text).join('')+node.focus};
}

// Legacy recordings only. Keep the old photo beat and its bookmark stable.
// New investigations settle from the selected map stop, not the wording.
const noahBody=/(?:城崎)?诺亚的?(?:遗体|尸体)(?!的?(?:照片|相片)?(?:旁边|附近|背后|身边|边上|周围))/u;
const uncertainShot=/打算|准备|想要|假如|如果|要是|等会|待会|之后再|回忆|想起|昨天|曾经|录像|视频|相册|翻看|回放|梦见|想象|没|不(?:敢|能|再|要|曾|愿|想|打算)?拍|别拍|未|失败|取消|放弃|无法|[?？]/u;
const indirectShot=/[“”「」『』"（(]|据说|听说|提起|转述|照片里|照片中|屏幕上|监控|画面里|看见|看到|看着|目睹|听见|拜托|让她/u;
// The automatic meeting ends in the lounge. An untagged cut back to the
// doorway must establish a present location, not merely mention cell four.
export function atNoahDoorstep(text){
  if(uncertainShot.test(text) || indirectShot.test(text) || /听到|之前|早先|那时|刚才|记得|回想|梦中/u.test(text))return false;
  return /(?:油漆味|颜料味|漆味).{0,8}(?:在|从)(?:第?[4四]号|诺亚的)牢房门口.{0,8}(?:盘桓|弥漫|飘来|扑来)|(?:站|停|蹲|守)在(?:第?[4四]号|诺亚的)牢房门口/u.test(text);
}
export function requestedScenePhoto(state,turn){
  if(!turn?.text || turn.text.includes('【导演指令：'))return;
  const {chapter,done,divergent,visited}=state?.progress || {};
  if(chapter!=='Act01_Chapter01' || divergent || !done.includes('discovery') ||
      !done.includes('investigate') || visited?.includes('BasementHallway') || state.book?.Clue?.['1-8'] ||
      state.dossier?.prisoners?.Noah?.alive!==false || !investigationView(state))return;
  const spoken=turn.text.replace(/“[^”]*”|「[^」]*」|『[^』]*』|"[^"]*"/gu,'').trim();
  const action=turn.name?spoken.replaceAll(turn.name,'男主'):spoken;
  if(!noahBody.test(action) || uncertainShot.test(action) || indirectShot.test(action) ||
      /让|叫|请她|要求|提醒|替我|帮我/u.test(action) || !/^(?:我|男主|主角|用|拿|举起|掏出|拍|给|对准|把)/u.test(action) ||
      !/(?:拍(?:了|摄|下|一|个|张|照|几)?).{0,10}诺亚的?(?:遗体|尸体)|诺亚的?(?:遗体|尸体).{0,12}拍/u.test(action))return;
  let framedAt;
  return beat=>{
    const previous=framedAt;
    framedAt=undefined;
    if(beat.player || beat.speaker || beat.thought || beat.offstage || !['牢房','地下过道'].includes(beat.scene) ||
        uncertainShot.test(beat.text) || indirectShot.test(beat.text))return;
    const s=turn.name?beat.text.replaceAll(turn.name,'男主'):beat.text;
    const captured=previous===beat.scene && !beat.explicitScene &&
      /快门(?:声)?.{0,16}(?:响|传来)|(?:响起|传来).{0,10}快门声|照片.{0,6}(?:已保存|保存成功)/u.test(s);
    if(!captured){
      if(!/^(?:他|你|我|男主|主角)/u.test(s))return;
      if(/(?:手机|相机|镜头).{0,8}对准.{0,20}诺亚.{0,48}按下了?(?:拍摄键|快门)/u.test(s) &&
         (noahBody.test(s) || /(?:白漆|颜料).{0,12}(?:躺|倒).{0,8}诺亚/u.test(s)))framedAt=beat.scene;
      if(!noahBody.test(s) || !/(?:拍下|拍到|拍摄了|拍了).{0,10}诺亚的?(?:遗体|尸体)|诺亚的?(?:遗体|尸体).{0,8}拍了?下来/u.test(s))return;
    }
    // Both receipts share the shutter beat. The later book row must not
    // close the review shot before this page is even displayed.
    return [{chapter,key:'review'},{chapter,key:'book.Adv26.193',confirmOnly:true}];
  };
}

// Commit only after the final local beat. Never use a clue count as a visit:
// some rooms contain only testimony, and evidence can also come from dialogue.
export function investigationStep(state,id){
  if(id==='court' || !investigationView(state)?.activities.some(row=>row.id===id && !row.done))return state;
  const {progress}=state;
  return {...state,progress:{...progress,visited:[...(progress.visited || []),id]}};
}
