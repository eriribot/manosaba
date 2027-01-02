import {PrisonModel,commitDossierEvent,isPreventedCase,isExpiredCase,readDossier,filterBranchBook} from './manosaba-prison-model.js';
import {relation,relationOffers} from './manosaba-relations.js';
import {bondScenes} from './manosaba-bond-scenes.js';
import {overnightTurn} from './manosaba-ai-protocol.js';
import {mapAdvRecommendation} from './manosaba-adv-flow.js';
import {hasStoryTime,incidentClock,morningDay} from './manosaba-story-time.js';

import {meetingPlace,observeOuting,outingSeed} from './manosaba-outings.js';
import {tourMap,tourDraft} from './manosaba-scripted-days.js';
import {firstChapter,extraOutings,idleTurn,nextAnchor,nextSlot,coveredHour,declinedOuting,watchesStream,spokenTrip,waitsOutEvening} from './manosaba-first-chapter.js';
import {nextChapter,beforeIncident,companionFor,confidingPerson,jumpPlan,resolveInvitation} from './manosaba-case-routes.js';

const first='Act01_Chapter01', second='Act01_Chapter02';
const slots=['清晨','午后','傍晚'];
// Read-only compatibility for signed drafts already present in older floors.
const oldRooms={Leia:'娱乐室',Noah:'庭院',Ema:'会客厅',Miria:'娱乐室',AnAn:'图书室',
  Nanoka:'庭院',Hanna:'食堂',Sherry:'会客厅',Coco:'娱乐室',Margo:'图书室',Meruru:'食堂',Alisa:'庭院'};


export function startCalendar(dossier,nodeId) {
  const g=dossier.globals;
  if(g.calendarVersion!==1 && nodeId)g.outingSeed=outingSeed(nodeId);
  if(g.calendarVersion!==1)Object.assign(g,{calendarVersion:1,ap:['深夜','凌晨'].includes(g.period)?0:1});
  return dossier;
}

function currentSlot(period) {
  if(/傍晚|黄昏|晚上|夜晚|晚间/.test(period))return 2;
  if(/放风|午后|下午|中午/.test(period))return 1;
  return 0;
}
const memoryKey=actor=>'bond/'+actor+'/memory';
// Per actor and per save branch. Old rehearsals used two separate flags.
function memoryPlayed(dossier,actor){
  return dossier.applied_events.includes(memoryKey(actor)) ||
    actor==='Leia' && (dossier.globals.leiaChildhood || dossier.globals.leiaMemory);
}

// A saved Leia can reach the first lock on any rescue route. Old saves may
// already have paid that lock during the oath, before the rehearsal existed.
function leiaRehearsal(dossier){
  const g=dossier.globals,p=dossier.prisoners.Leia;
  return g.playthrough===1 && isPreventedCase(dossier,first) && !memoryPlayed(dossier,'Leia') &&
    p.obsession<75 && (p.lock_gate==='SECRET_30' ||
      p.gates_cleared>=1 && p.affection>=30);
}

export function availableBond(dossier,actor){
  const g=dossier?.globals,p=dossier?.prisoners?.[actor];
  if(g?.calendarVersion!==1 || !Object.hasOwn(bondScenes,actor) || !p?.unlocked ||
    PrisonModel.fateOf(p)!=='alive' || p.obsession>=75 ||
    (actor==='Yuki'?!g.yuki_unlocked:!p.profile_version))return;
  if(actor==='Leia')return leiaRehearsal(dossier)?bondScenes.Leia:undefined;
  if(actor==='Meruru' && !g.meruru_exposed)return;
  if(memoryPlayed(dossier,actor))return;
  if(p.lock_gate==='SECRET_30' || p.gates_cleared>=1 && p.affection>=30)return bondScenes[actor];
}

export function freeTimeView(dossier,progress,legacy=false,previousSchedule=false) {
  const g=dossier?.globals||{}, day=g.day||1,period=g.period||slots[0],ap=g.ap??1;
  const chapter=progress?.chapter, saved=isPreventedCase(dossier,first);
  const firstSaved=chapter===first && saved;
  const busy=progress?.done?.some(id=>!id.startsWith('book.') && id!=='rescue' && id!=='expired');
  const story=firstChapter(progress);
  const available=!!(g.calendarVersion===1 && chapter && !busy && ap>0 && !g.pendingActivity && !['深夜','凌晨'].includes(period) &&
    (!story || story.phase==='free'));
  const plan=g.calendarVersion===1 && (available || progress?.done?.includes('outcome')) && jumpPlan(dossier,progress);
  const canSkip=Boolean(plan);
  const activities=[];
  const add=(id,label,room,description,actor)=>activities.push({id,label,room,description,cost:1,...(actor && {actor})});
  if(available){
    extraOutings(dossier,progress,add);
    for(const actor of [...PrisonModel.ids,'Yuki']){
      const p=dossier.prisoners[actor];
      // Yuki is revealed by the ritual, outside the thirteen prisoner profiles.
      const known=actor==='Yuki' ? g.yuki_unlocked : p?.profile_version>0;
      if(!known || !p?.unlocked || PrisonModel.fateOf(p)!=='alive')continue;
      const place=legacy ? {room:oldRooms[actor]||'会客厅'} : meetingPlace(dossier,progress,actor,currentSlot(period));
      if(!place)continue;
      const bond=!previousSchedule && availableBond(dossier,actor);
      const {room,task}=bond || place;
      const start=activities.length;
      if(story && day===4 && period==='傍晚' && !saved && !isExpiredCase(dossier,first) && ['Leia','Noah'].includes(actor)){
        const label=actor==='Leia'?'陪蕾雅排练一小时':'给诺亚当一小时模特';
        add('hour.'+actor,label,room,'约她从晚上八点到九点一起活动，先听她本人答复。',actor);
      }
      if(p.obsession>=75)
        add('comfort.'+actor,p.gates_cleared>=2?'安抚'+p.name:'与'+p.name+'说清界限',room,'她不希望你再和别人独处。留一个时段听她说话，商量彼此能接受的距离。',actor);
      const link=relation(dossier,actor);
      const paired=link && dossier.prisoners[link.other].profile_version>0;
      function choice(kind,label,scene,reply,event){
        add(kind+'.'+actor,label,room,scene,actor);
        Object.assign(activities.at(-1),{reply,event,actorName:p.name});
      }
      if(paired)for(const o of relationOffers(dossier,actor)){
        choice(o.kind,o.label, o.scene+'兑现后'+o.effect+'。',o.reply,
          {id:actor,action:'relation',options:{kind:o.kind}});
      }
      const gate={
        SECRET_30:['confide','倾听秘密','她愿意说出一直藏着的秘密吗？','这个秘密我只告诉你。','secret'],
        BREAK_60:['support','公开署名','邀请她在登记簿上与你并列署名。','我愿意公开和你一起署名。','break'],
        TRAUMA_85:['heal','直面创伤','陪她说出并面对那段创伤。','我愿意面对那段过去了。','ritual']
      }[p.lock_gate];
      if(gate && p.obsession<75 && (previousSchedule || gate[0]!=='confide' || !(bond || actor==='Leia' && saved)))
        choice(gate[0],gate[1],gate[2],gate[3],{id:actor,action:gate[4]});
      if(progress.confided?.includes(actor) && beforeIncident(progress))
        add('resolve.'+actor,'回应'+p.name+'的心事',room,'陪她谈清上次的顾虑，约好接下来一起行动。等她亲口答复。',actor);
      if(bond){
        add('memory.'+actor,bond.label,room,bond.description,actor);
        activities.at(-1).bond=true;
      }else if(previousSchedule && actor==='Leia' && (legacy || room==='娱乐室') && g.leiaPromise &&
          p.gates_cleared>=1 && leiaRehearsal(dossier))
        add('memory.Leia','聚光灯熄灭之后',room,'陪蕾雅排练，听她说起病房里的电视。',actor);
      if(paired && link.priority)
        add('visit.'+actor,'接受'+p.name+'的邀约',room,'她先来找你了。和她一起度过这个放风时段。',actor);
      else add('visit.'+actor,'陪伴'+p.name,room,p.lock_gate!=='NONE'?'她有一件想与你谈的事。':'一起度过这个放风时段。',actor);
      if(task)for(const a of activities.slice(start)){
        a.task=bond && !a.bond && actor==='Leia'?'排练前的休息时间':task;
        a.description=a.task+'。'+a.description;
      }
    }
    add('read','翻阅旧书','图书室','静下心来阅读，知识 +1。');
    add('train','户外锻炼','庭院','和大家一起做体能训练，勇气 +1。');
    add('rest','休息一个时段','会客厅','不安排活动，等到下一次放风。');
  }
  const left=firstSaved ? Math.max(1,(6-day)*3-currentSlot(period)) : 3-currentSlot(period);
  const warning=canSkip?'将放弃'+(firstSaved?'会合前的 '+left+' 次放风':'到下一案前的自由时间')+'，包括'+
    (activities.some(a=>a.id==='memory.Leia')?'「聚光灯熄灭之后」、':activities.some(a=>a.bond)?'特别羁绊、':'')+'陪伴、阅读和锻炼。没有好感、五维或证物奖励。保留当前分支。':'';
  const companion=beforeIncident(progress) && companionFor(dossier,chapter);
  const following=dossier?.prisoners?.[companion || g.companion];
  const companionHint=following?.alive && !following.sequestered && !following.missing && following.affection>=60 ?
    following.name+'主动与主角结伴。若在场见到主角和别人亲近，她会在意。' : '';
  const tension=Object.values(dossier?.prisoners || {}).filter(p=>p.alive && !p.sequestered && !p.missing &&
    p.affection>=60 && p.gates_cleared>=2 && p.obsession>=75 && p.profile_version>0)
    .sort((a,b)=>b.obsession-a.obsession)[0];
  const hint=story ? '第'+day+'天'+period+'。'+(g.pendingActivity?'接着当前活动写。':'') :
    '第'+day+'天'+period+'，本时段 '+(available?1:0)+' AP。'+
    companionHint+(tension?tension.name+'的独占欲失控，她要求主角留下，冲突转向主角。给玩家回应或安抚的机会，不代判结局。':'')+
    (firstSaved?'第6天在会客厅会合。':'')+
    (g.pendingActivity?'接着上次的活动写，不再开始新活动。':'')+
    (afterCourt(progress)?period==='凌晨'?'零点庭审已结束。天亮仍是同一天，等舞台衔接至清晨。':
      '庭审已结束。若收到「明早」放风安排，由舞台衔接至次日清晨，直接写指定的日常，不提前发生下一案。':'')+
    (available?'闲聊不跨时段。只写玩家选中的一次活动，结束后停下，由舞台推进日历。只在明确收到已确认的跳案指令后快进。':'');
  return {available,chapter,day,period,companion:Boolean(companion),jumpTarget:plan?.target,ap:available||g.pendingActivity?ap:0,canSkip,skipWarning:warning,activities,hint};
}

// A comparison only. Both peers derive it from their own copy of the reached
// beat. Never hydrate a save, or decide an event, from a browser's checkpoint.
export function calendarCheckpoint({dossier,progress},view=freeTimeView(dossier,progress)){
  if(dossier?.globals?.calendarVersion!==1 || !progress?.chapter)return;
  const {chapter,day,period,ap}=view;
  return {chapter,day,period,ap,...(progress.startDay && {startDay:progress.startDay}),
    phase:progress.story?.phase || '',pending:dossier.globals.pendingActivity || '',
    jumpTarget:view.jumpTarget || '',done:[...progress.done]};
}

// The verdict belongs to the current night. Offer the next morning without
// rewriting that node or manufacturing a free slot during a hearing/retrial.
function afterCourt(progress){
  return /^Act0[12]_Chapter0[123]$/.test(progress?.chapter) && progress.done?.includes('outcome') &&
    !progress.done.includes('provisional') && nextChapter(progress.chapter);
}
function morningState(dossier,progress) {
  const chapter=afterCourt(progress);
  if(!chapter || dossier.globals.pendingActivity || dossier.globals.calendarVersion!==1)return;
  const copy=structuredClone(dossier);
  const startDay=morningDay(progress.chapter,copy.globals);
  setTime(copy,startDay,'清晨');
  return {dossier:copy,progress:{chapter,startDay,done:[]}};
}
export function mapCalendar(dossier,progress,previousSchedule=false) {
  const tour=tourMap(dossier,progress);
  if(tour)return tour;
  const now=freeTimeView(dossier,progress,false,previousSchedule);
  const next=morningState(dossier,progress);
  const view=next?freeTimeView(next.dossier,next.progress,false,previousSchedule):now;
  const recommendation=view.available && mapAdvRecommendation(next || {dossier,progress},view.activities);
  if(recommendation)view.recommendation=recommendation;
  if(!next)return view;
  const dawn=view.day===now.day?'天亮':'明早';
  const wake={id:'wake',label:'只休息到'+dawn,room:'牢房',cost:0,
    description:(dawn==='天亮'?'回房休息，停在清晨':'回房过夜，停在明早')+'放风时。保留行动点，不跳到下一案。'};
  return {...view,upcoming:{day:now.day,period:now.period,chapter:now.chapter},
    activities:[wake,...view.activities],canSkip:now.canSkip,skipWarning:now.skipWarning,jumpTarget:now.jumpTarget};
}

// These are player instructions, never accepted from a model sidecar.
export function activityDraft(view,id){
  if(view?.mode==='剧情探索')return tourDraft(view,id);
  const a=view?.activities?.find(row=>row.id===id);
  if(id==='skip'?!view?.canSkip:!view?.available || !a)return '';
  if(view.upcoming){
    const {upcoming:from}=view;
    if(id==='skip')return activityDraft({...view,...from,upcoming:null},id);
    const dawn=from.day===view.day?'天亮':'明早';
    const start='【导演指令：放风/next.'+id+'/'+from.day+'/'+from.period+' 从'+from.chapter+'散庭后回房，舞台已衔接至'+dawn+'，第'+view.day+'天清晨。';
    if(id==='wake')return start+'只写清晨放风开始时的日常，留给我选择活动，不消耗 AP，不跳案。】';
    const normal=activityDraft({...view,upcoming:null},id);
    return start+normal.slice(normal.indexOf(' ')+1);
  }
  let request=id==='skip'?'我已确认放弃剩余自由活动。沿当前分支快进到下一案的首次发现和召集，保留获救者与已作出的选择，停在自由调查前。':
    '本次放风去'+a.room+'，'+a.label+'。'+a.description+'只写这一次活动，留在当前时段。';
  if(id.startsWith('comfort.'))request+='由她表达真实的不安，保留我的选择。';
  if(a?.reply)request+='本次对象是'+a.actorName+'，她可以拒绝。只有她实际兑现时，才让她本人单独说出「'+a.reply+'」这句原话。';
  if(id==='skip' && view.chapter)request+='从第'+Number(view.chapter.slice(3,5))+'周目第'+Number(view.chapter.slice(-2))+'章接续。';
  if(id.startsWith('resolve.'))request+='回应她上次主动讲过的顾虑，邀请她接下来结伴行动。接受或拒绝都请由她本人明说。';
  if(id==='memory.Leia')request+=a.bond?'舞台先演出这段羁绊。接着写蕾雅回到娱乐室，回应我的陪伴，和我一起排完最后一幕。':
    '舞台会先呈现她回想母亲、病房电视与初登舞台的片段。接着写她回到当下的排练，回应我的陪伴，勿复述回忆。';
  else if(a?.bond)request+='舞台先演出这段羁绊。接着写她回到'+a.room+'后的回应，留在当下自然收尾。';
  return '【导演指令：放风/'+id+'/'+view.day+'/'+view.period+' '+request+'】';
}

// Legacy Izumi transfers sometimes pinned the replacement sentence. A separate
// receipt preserves the immutable node and can only resolve the exact booking
// offered on its parent. Never infer an action from generated prose.
export function recoverBookedOuting(save,receipt) {
  const floor=save?.aiFloor;
  if(!floor?.playerTurn || !/advice/iu.test(floor.playerTurn.text) || !floor.parentNodeId ||
     save.aiDossier?.globals?.calendarVersion!==1 || !Array.isArray(save.aiCaseProgress?.done) ||
     !save.aiCaseProgress.done.includes('outcome'))return save;
  if(!receipt || receipt.parent!==floor.parentNodeId || receipt.placeholder!==floor.playerTurn.text ||
     typeof receipt.text!=='string' || receipt.text.length>4000 ||
     !/^【导演指令：放风\/next\.[A-Za-z.]+\/\d+\/[^ 】]+ [^】\r\n]+】$/u.test(receipt.text))return save;
  const playerTurn={...floor.playerTurn,text:receipt.text};
  const choice=chosenActivity({dossier:save.aiDossier,progress:save.aiCaseProgress},playerTurn);
  if(!choice?.morning)return save;
  const {progress,dossier}=choice.morning;
  const morning={chapter:progress.chapter,day:dossier.globals.day,room:choice.room,wake:choice.id==='wake'};
  return {...save,aiFloor:{...floor,playerTurn,baseline:{...floor.baseline,morning}}};
}

// A signed pre-update conversation still owns its room and time slot. It
// cannot award the new map event, an extra visit reward or a secret.
function bookedActivity(view,id,dossier){
  const a=view.activities.find(row=>row.id===id);
  if(id==='confide.Leia' && a && isPreventedCase(dossier,first))
    return {id,actor:'Leia',room:a.room,task:a.task,cost:a.cost,label:a.label,awarded:true};
  return a;
}

// The header identifies a paid map slot. The player may rewrite the scene
// inside the brackets. Only the reached map supplies the actor, cost and task.
// Promises, bonds and exceptional events keep their separate confirmation rules.
function mapSlot(view,id){
  if(!view.available)return;
  const a=view.activities.find(row=>row.id===id);
  if(a?.cost===1&&!a.bond&&!a.event&&(!a.actor||id.startsWith('visit.')))
    return {...a,mapSlot:true};
}

export function chosenActivity(state,turn,mapVersion=state?.mapActionVersion){
  const g=state?.dossier?.globals;
  if(g?.pendingActivity){
    if(g.pendingActivity.startsWith('memory.')){
      const actor=g.pendingActivity.slice(7);
      if(Object.hasOwn(bondScenes,actor) && (actor!=='Leia' || !g.leiaMemory && isPreventedCase(state.dossier,first))){
        const {label,room}=bondScenes[actor];
        return {id:g.pendingActivity,actor,label,room,cost:1,continuing:true,bond:true};
      }
    }
    // An unfinished pre-update conversation keeps the old appointment until
    // it ends. A new map no longer offers confide when a scene is available.
    const view=freeTimeView({...state.dossier,globals:{...g,pendingActivity:undefined}},state.progress,
      false,g.pendingActivity.startsWith('confide.'));
    if(g.pendingActivity==='confide.Leia' && isPreventedCase(state.dossier,first))
      return {id:g.pendingActivity,actor:'Leia',continuing:true,awarded:true};
    const activity=view.activities.find(a=>a.id===g.pendingActivity);
    if(activity)return {...activity,continuing:true};
  }
  const input=String(turn?.text||'');
  if(mapVersion===1 && input.includes('【导演指令：放风/')){
    if(input.match(/【导演指令：/gu)?.length!==1)return;
    const header=/【导演指令：放风\/([A-Za-z.]+)\/(\d+)\/([^\s】]+)\s+[^】]*】/u.exec(input);
    if(!header||!g)return;
    const [,key,day,period]=header;
    if(day===String(g.day)&&period===g.period){
      const next=key.startsWith('next.');
      const schedule=next?mapCalendar(state.dossier,state.progress):freeTimeView(state.dossier,state.progress);
      const picked=mapSlot(schedule,next?key.slice(5):key);
      if(picked&&!next)return picked;
      if(picked&&schedule.upcoming)return {...picked,morning:morningState(state.dossier,state.progress)};
    }
  }
  const match=[...input.matchAll(/【导演指令：放风\/([a-zA-Z.]+)\/(\d+)\/([^ ]+) [^】\n]+】/gu)];
  if(!match.length && afterCourt(state?.progress) && overnightTurn(turn?.text)){
    const morning=morningState(state.dossier,state.progress);
    if(morning)return {id:'wake',room:'牢房',cost:0,morning};
  }
  if(!match.length && firstChapter(state?.progress)?.phase==='free'){
    const view=freeTimeView(state.dossier,state.progress);
    if(!view.available)return;
    const resting=g.day===1?waitsOutEvening(turn?.text):idleTurn(turn?.text);
    if(resting || g.day===4 && g.period==='傍晚' && !isPreventedCase(state.dossier,first) &&
       watchesStream(turn?.text))return {id:'rest',idle:true};
    const trip=spokenTrip(state,turn?.text);
    return trip?view.activities.find(a=>a.id===trip):undefined;
  }
  if(match.length!==1 || !state)return;
  const [,id,day,period]=match[0], view=freeTimeView(state.dossier,state.progress);
  if((id==='skip' || /^(?:next\.)?memory\./u.test(id)) && turn.text.match(/【导演指令：/gu)?.length!==1)return;
  // A draft pinned to the older end of the second hearing used the dusk
  // timestamp. Revalidate the complete draft at curfew on this same branch.
  if(view.chapter===second && view.period==='深夜' && period==='傍晚' && afterCourt(state.progress) &&
      (id.startsWith('next.') || id==='skip')){
    return chosenActivity(state,{...turn,text:turn.text.replace(match[0][0],match[0][0].replace('/傍晚 ','/深夜 '))});
  }
  if(+day!==view.day || period!==view.period || turn.text.includes('【导演指令：查证/'))return;
  if(id.startsWith('next.')){
    let schedule=mapCalendar(state.dossier,state.progress);
    const key=id.slice(5);
    // Earlier receipts include the original room and task verbatim, including
    // the next-morning visit made before the rehearsal moved to the map.
    if(match[0][0]!==activityDraft(schedule,key))
      schedule=mapCalendar(state.dossier,state.progress,true);
    if(!schedule.upcoming || match[0][0]!==activityDraft(schedule,key))return;
    const picked=bookedActivity(schedule,key,state.dossier);
    if(!picked)return;
    return {...picked,morning:morningState(state.dossier,state.progress)};
  }
  if(id==='skip' && view.canSkip){
    const legacy='【导演指令：放风/skip/'+day+'/'+period+' 我已确认放弃剩余自由活动。跳至下一案。】';
    const oldDraft=activityDraft({...view,chapter:undefined},'skip');
    if(match[0][0]===activityDraft(view,'skip') ||
      (view.chapter===first || view.chapter===second) && (match[0][0]===legacy || match[0][0]===oldDraft))
      return {id,target:view.jumpTarget};
  }
  if(!view.available)return;
  if(match[0][0]===activityDraft(view,id))return view.activities.find(a=>a.id===id);
  if(id.includes('.')){
    const previous=freeTimeView(state.dossier,state.progress,false,true);
    if(match[0][0]===activityDraft(previous,id))return bookedActivity(previous,id,state.dossier);
  }
  if(g.outingSeed!=null)return;
  const old=freeTimeView(state.dossier,state.progress,true,true);
  if(match[0][0]===activityDraft(old,id))return bookedActivity(old,id,state.dossier);
}

function setTime(dossier,day,period,ap=1,comforted) {
  const g=dossier.globals;
  if(g.day!==day || g.period!==period)PrisonModel.act(dossier,null,'clock',{day,period,comforted});
  g.ap=ap;
}
export function jumpToSecond(state) {
  const dossier=readDossier(state.dossier);
  if(state.progress.chapter===second)return state;
  setTime(dossier,Math.max(6,dossier.globals.day),'清晨');
  return {...state,dossier,progress:{chapter:second,done:[]}};
}

// All people involved share the same chapter switch. A disclosed concern
// expires when acted on. The model cannot submit a raw switch or a chapter ID.
function resolveIncident(state,chapter,reviewed=false){
  const dossier=readDossier(state.dossier);
  const result=commitDossierEvent(dossier,'case/'+chapter+'/rescue',[{action:'prevent',options:{caseId:chapter}}]);
  if(!result.applied)return state;
  const companion=companionFor(dossier,chapter);
  if(companion)dossier.globals.companion=companion;
  const progress=chapter===state.progress.chapter?
    {...((reviewed||firstChapter(state.progress)) && state.progress),chapter,done:[...state.progress.done,'rescue']}:state.progress;
  if(progress!==state.progress)delete progress.confided;
  return {...state,dossier,progress,book:filterBranchBook(dossier,state.book)};
}

// The same original case can close without establishing a death or a rescue.
// Expiry never grants credit, unlocks a bond, or confirms a living witness.
export function settleCaseReview(state,review){
  const {chapter}=state.progress;
  if(!review||review.chapter!==chapter||!beforeIncident(state.progress)||
    isExpiredCase(state.dossier,chapter)||isPreventedCase(state.dossier,chapter))return state;
  if(review.decision==='resolved')return resolveIncident(state,chapter,true);
  if(review.decision!=='expired')return state;
  const dossier=readDossier(state.dossier);
  (dossier.globals.expired_cases??={})[chapter]=true;
  const progress={...state.progress,done:[...state.progress.done,'expired']};
  delete progress.confided;
  return {...state,dossier,progress,book:filterBranchBook(dossier,state.book)};
}

export function relationshipStep(state,line,action){
  if(state.dossier?.globals?.calendarVersion!==1 || line.player || line.thought || !beforeIncident(state.progress) ||
    firstChapter(state.progress)?.phase==='Adv22')return state;
  const chapter=state.progress.chapter;
  if(companionFor(state.dossier,chapter) ||
    action?.id?.startsWith('resolve.') && resolveInvitation(state,action.actor,line))
    return resolveIncident(state,chapter);
  const actor=confidingPerson(state,line);
  if(!actor)return state;
  return {...state,progress:{...state.progress,confided:[...(state.progress.confided || []),actor]}};
}

export function jumpToIncident(state,action){
  const plan=jumpPlan(state.dossier,state.progress);
  if(!plan || plan.target!==action.target)return state;
  let advanced=state;
  for(const {chapter} of plan.companions){
    const next=resolveIncident(advanced,chapter);
    if(next===advanced)return state;
    advanced=next;
  }
  // Preserve the first chapter's off-screen choices when skipping its free
  // slots. Other new jumps land at the same time the writer was given.
  if(hasStoryTime(state)){
    const {chapter,startDay}=advanced.progress;
    const dossier=readDossier(advanced.dossier);
    const target=incidentClock(plan.target,{...dossier.globals,startDay},chapter,state.storyTimeVersion);
    if(!target)return state;
    let progress=chapter===plan.target?advanced.progress:{chapter:plan.target,done:[]};
    if(firstChapter(progress))progress=skipFirstDays(dossier,progress);
    // A cut does not simulate outings, bill AP or roll jealousy for skipped days.
    Object.assign(dossier.globals,target,{ap:0});
    if(plan.target===second || plan.target==='Act02_Chapter01')dossier.globals.ritualKnown=true;
    return {...advanced,dossier,progress};
  }
  // Earlier takes retain the relative-day interpretation they were recorded with.
  if(plan.target==='Act01_Chapter03' && advanced.dossier.globals.calendarVersion===1 &&
     (advanced.progress.chapter===second && advanced.progress.done.includes('outcome') ||
      advanced.progress.chapter===plan.target && advanced.progress.startDay)){
    // Only for an explicit skip. Adv01 is the next morning. Adv02–17
    // give relative times, not a date. Budget 3 sick days, picnic, the
    // library/warehouse, two more nights and the morning after the letter.
    const dossier=readDossier(advanced.dossier),day=dossier.globals.day;
    const startDay=advanced.progress.chapter===second?day+1:advanced.progress.startDay;
    const progress=advanced.progress.chapter===plan.target?advanced.progress:{chapter:plan.target,startDay,done:[]};
    setTime(dossier,Math.max(day+1,startDay+8),'清晨',0);
    return {...advanced,dossier,progress};
  }
  if(advanced.progress.chapter===plan.target){
    if(advanced.progress.chapter===first && firstChapter(advanced.progress)){
      // A confirmed fast-forward uses precisely the same NPC defaults as
      // waiting each turn. No phantom activity IDs, rewards or character rolls.
      const dossier=readDossier(advanced.dossier);
      const progress=skipFirstDays(dossier,advanced.progress);
      return {...advanced,progress,dossier};
    }
    if(plan.target!==second && plan.target!=='Act02_Chapter01')return advanced;
    const dossier=readDossier(advanced.dossier);
    dossier.globals.ritualKnown=true;
    return {...advanced,dossier};
  }
  const dossier=readDossier(advanced.dossier);
  // The only firm calendar date is the first reunion. Later chapters carry
  // the last known day until narration establishes a new date.
  if(state.progress.chapter===first)setTime(dossier,Math.max(6,dossier.globals.day),'清晨');
  if(plan.target===second || plan.target==='Act02_Chapter01')dossier.globals.ritualKnown=true;
  return {...advanced,dossier,progress:{chapter:plan.target,done:[]}};
}

function skipFirstDays(dossier,progress){
  while(firstChapter(progress) && dossier.globals.day<=4){
    const current={progress,dossier};
    const next=progress.story.phase==='free'?nextSlot(current,{id:'rest'},[]):nextAnchor(current,[]);
    Object.assign(dossier.globals,{day:next.day,period:next.period,ap:0});
    progress=next.progress;
  }
  return progress;
}

// Relative days are consumed only inside an explicitly requested legacy jump. Never
// interpret arbitrary dates in normal dialogue or in an old diary as time.
export function skipTimeStep(state,line){
  if(hasStoryTime(state) || line.speaker || line.player || line.thought || state.progress.chapter!==second ||
    state.progress.done.some(key=>!key.startsWith('book.')))return state;
  const text=line.text.split(/[。！？]/u).find(part=>/^(?:第二天|翌日|次日|接下来的三天里|直到|转眼到了?|时间滑向)/u.test(part));
  if(!text || /回忆|录音|假如|也许|曾经/.test(text))return state;
  const day=state.dossier.globals.day;
  let next,period;
  if(/^.{0,15}(?:第二天|翌日|次日)(?:早饭|清晨|早上)/u.test(text)){next=day+1;period='清晨';}
  else if(/^接下来的三天里/u.test(text)){next=day+2;period='傍晚';}
  else if(/^(?:直到|转眼到了?).{0,10}日清晨/u.test(text)){next=day+1;period='清晨';}
  else if(/^.{0,12}(?:次日|第二天|翌日)(?:夜晚|傍晚)/u.test(text)){next=day+1;period='傍晚';}
  else return state;
  const dossier=readDossier(state.dossier);
  setTime(dossier,next,period);
  return {...state,dossier};
}

// Read only what was actually said on this branch. The player's proposal,
// narrator's speculation and an unconfirmed intention cannot settle the oath.
export function narrativeStep(state,line,activity) {
  state=observeOuting(state,line);
  if(!state || line.player || line.thought || state.progress.chapter!==first ||
    state.dossier?.globals?.calendarVersion!==1 || state.progress.done.includes('discovery'))return state;
  const {speaker}=line, g=state.dossier.globals;
  const text=(line.text?.match(/[^。！？!?]+[。！？!?]?/gu)||[])
    .filter(s=>!/假如|要是|据说|转述|录音|回放|[?？]/u.test(s)).join('');
  if(!text || line.text.startsWith('（'))return state;
  const story=firstChapter(state.progress);
  if(isExpiredCase(state.dossier,first)||story?.phase==='Adv22' || story && g.day>=5 && !state.progress.done.includes('rescue'))return state;
  if(!story && !activity && !speaker && g.outingSeed!=null && g.day===1 && g.period==='午后' &&
    !/明天|回忆|可能|打算|如果|还没/u.test(text) && /晚(?:餐|饭)(?:时间到了|已经开始|结束|后放风)|(?:吃完|用完)(?:了)?晚(?:餐|饭)/u.test(text)){
    const dossier=readDossier(state.dossier);
    setTime(dossier,1,'傍晚');
    return {...state,dossier};
  }
  let mark;
  if(speaker==='莲见蕾雅' || speaker==='Leia' || speaker==='蕾雅'){
    if(!g.leiaConfided && /妈妈|母亲/.test(text) && /病房|医院|病床|住院/.test(text) && /我/.test(text))mark='leiaConfided';
    else if(g.leiaConfided && !g.leiaReframed && /诺亚/.test(text) &&
      /才华|舞台|不再嫉妒|放下了|不必.*争|不会.*伤害/.test(text) &&
      /我也有|不再|用不着|放下了|不会.*伤害|不必/.test(text))mark='leiaReframed';
    else if(g.leiaReframed && !g.leiaPromise && /约好了|拉[勾钩]|答应你|我保证|说定了/.test(text) &&
      /不会让任何人掉队|一个不[少落]|一起活着|所有人.*离开|保护.*诺亚/.test(text))mark='leiaPromise';
  }
  if(!speaker && !g.wallSeen && g.day<=4 && /围墙|高墙/.test(text) && /横亘|混凝土|墙根|攀爬|墙顶|勘察/.test(text))mark='wallSeen';
  if(!mark)return state;
  const dossier=readDossier(state.dossier), ng=dossier.globals;
  ng[mark]=true;
  if(mark==='wallSeen' && !activity && !story)setTime(dossier,4,'傍晚');
  if(mark!=='leiaPromise')return {...state,dossier};
  const p=dossier.prisoners.Leia;
  if(!p.alive || !dossier.prisoners.Noah.alive)return state;
  if(!isPreventedCase(dossier,first) && !commitDossierEvent(dossier,'case/'+first+'/rescue',
    [{action:'prevent',options:{caseId:first}}]).applied)return state;
  // The oath can bring her to the lock, but it is not her bond event.
  const leia=dossier.prisoners.Leia;
  leia.affection=Math.max(30,leia.affection);leia.affection_known=true;
  PrisonModel.refresh(dossier);
  if(ng.day<4 && !story)setTime(dossier,4,'清晨');
  const progress={...(story && state.progress),chapter:first,done:[...new Set([...state.progress.done,'rescue'])]};
  delete progress.confided;
  return {...state,dossier,progress,book:filterBranchBook(dossier,state.book)};
}

// The first page back in the room owns this state. AP and the ordinary
// outing reward still belong to the end of the conversation.
export function finishBondMemory(state,actor){
  const scene=availableBond(state.dossier,actor);
  if(!scene)return state;
  const dossier=readDossier(state.dossier),p=dossier.prisoners[actor];
  if(!p.gates_cleared && !commitDossierEvent(dossier,'bond/'+actor+'/secret',
    [{id:actor,action:'secret',options:{text:scene.secret}}]).applied)return state;
  if(actor==='Leia')dossier.globals.leiaChildhood=true;
  dossier.applied_events.push(memoryKey(actor));
  return {...state,dossier};
}

export function enterTime(state,next,comforted){
  if(!next)return state;
  const dossier=readDossier(state.dossier);
  setTime(dossier,next.day,next.period,next.progress.story.phase==='free'?1:0,comforted);
  return {...state,dossier,progress:next.progress};
}

export function finishAnchor(state,lines,report){
  return enterTime(state,nextAnchor(state,lines,report));
}

export function acceptedReply(action,lines){
  return !action.reply || lines.some(l=>!l.player && !l.thought && !l.memory && l.speaker===action.actorName &&
    l.text.trim().replace(/^[「“]|[」”]$/gu,'').replace(/[。！!]$/u,'')===action.reply.slice(0,-1));
}

function settleVisit(dossier,action,key,lines,trust,progress){
  const {actor,id}=action,p=dossier.prisoners[actor],g=dossier.globals;
  const endorsed=trust?.quote && lines.some(l=>!l.memory && !l.player && l.speaker===p.name && l.text.includes(trust.quote));
  const amount=id.startsWith('resolve.') && !progress.done.includes('rescue') ? 0 :
    id.startsWith('memory.')?8:endorsed?trust.amount:5;
  const witnesses=Object.keys(dossier.prisoners).filter(who=>{
    const observer=dossier.prisoners[who];
    return who!==actor && (who===g.companion || relation(dossier,who)?.other===actor && observer.profile_version>0)
      && PrisonModel.fateOf(observer)==='alive' && lines.some(l=>!l.player && !l.thought && l.speaker===observer.name);
  });
  const event=action.event || (id.startsWith('comfort.') ? {action:'comfort',id:actor} :
    {action:'trust',id:actor,options:{amount,text:action.label,witnesses}});
  const confirmed=acceptedReply(action,lines);
  if(!confirmed || (!action.event && amount===0) || action.awarded)dossier.applied_events.push(key);
  else if(!commitDossierEvent(dossier,key,[event]).applied)return false;
  if(id==='memory.Leia')dossier.globals.leiaMemory=true;
  return true;
}

export function finishActivity(state,action,nodeId,lines,trust,waiting=false){
  if(!action || action.id==='skip' || action.id==='wake' || !lines.some(l=>!l.player))return state;
  const dossier=readDossier(state.dossier),g=dossier.globals;
  const key='activity/'+nodeId;
  if(dossier.applied_events.includes(key))return state;
  const {actor,id}=action;
  const scheduled=firstChapter(state.progress)?.phase==='free';
  // Branching away before the return cancels the reservation without
  // unlocking the memory, paying for it or starting it again on this turn.
  if(action.bond && action.continuing && !memoryPlayed(dossier,actor) ||
      state.progress.done.some(k=>k!=='rescue'&&k!=='expired'&&!k.startsWith('book.'))){
    if(!g.pendingActivity)return state;
    delete g.pendingActivity;
    return {...state,dossier};
  }
  if(waiting && !action.mapSlot && id!=='rest' && !(id.startsWith('resolve.') && state.progress.done.includes('rescue'))){
    g.pendingActivity=id;
    return {...state,dossier};
  }
  delete g.pendingActivity;
  // Both a spoken promise and keeping her company for the full hour can
  // rescue Leia during this slot. Reserve her secret before awarding the visit.
  const savesFirstCase=scheduled && !isPreventedCase(dossier,first) && !isExpiredCase(dossier,first) && coveredHour(state,action,lines);
  if(id==='confide.Leia' && (savesFirstCase || isPreventedCase(dossier,first)))
    action={...action,awarded:true};
  if(actor){
    const p=dossier.prisoners[actor];
    // A mention, quotation by a third party or inner monologue is not a meeting.
    // Older recorded outings retain the previous narration-based settlement.
    const needsVoice=action.task || action.event || id.startsWith('comfort.');
    const rejected=scheduled && /^(?:visit|hour)\./u.test(id) && p && declinedOuting(lines,p.name);
    // Her return line already established the meeting on the previous floor.
    // A narrative-only close still consumes the reserved slot exactly once.
    const alreadyMet=action.bond && action.continuing && state.dossier.globals.pendingActivity===id &&
      memoryPlayed(dossier,actor);
    if(rejected || !p || PrisonModel.fateOf(p)!=='alive' || !alreadyMet && !lines.some(l=>!l.player && (needsVoice ?
      !l.thought && l.speaker===p.name : l.speaker===p.name || l.text.includes(p.name.slice(-2))))) {
      if(!scheduled&&!action.mapSlot)return action.continuing?{...state,dossier}:state;
      // A booked slot can expire without anyone speaking or earning trust.
      dossier.applied_events.push(key);
      if(rejected)action={id:'rest'};
    }else if(!settleVisit(dossier,action,key,lines,trust,state.progress))return state;
  }else if(id==='read' || id==='train'){
    if(!commitDossierEvent(dossier,key,[{action:'stat',options:{stat:id==='read'?'knowledge':'guts',amount:1,text:action.label,nodeId}}]).applied)return state;
  }else dossier.applied_events.push(key);
  if(scheduled){
    let reached={...state,dossier};
    if(savesFirstCase)reached=resolveIncident(reached,first);
    const next=nextSlot(reached,action,lines);
    const advanced=enterTime(reached,next,id.startsWith('comfort.')?actor:undefined);
    return next?.day>=6 && (isPreventedCase(advanced.dossier,first)||isExpiredCase(advanced.dossier,first))?jumpToSecond(advanced):advanced;
  }
  const slot=currentSlot(g.period);
  const day=g.day+Number(slot===2);
  setTime(dossier,day,slots[(slot+1)%3],1,id.startsWith('comfort.')?actor:undefined);
  if(state.progress.chapter===first && (isPreventedCase(dossier,first)||isExpiredCase(dossier,first)) && day>=6)
    return jumpToSecond({...state,dossier});
  return {...state,dossier};
}
