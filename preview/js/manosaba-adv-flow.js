// Scene references are projections of a reached page. They never set a
// clock, award AP, change the current case or release a chapter of lore.
import {advSlots,advExits,advStarts} from './manosaba-adv-index.js';
import {actorNames,progressAddress} from './manosaba-ai-protocol.js';
import {incidentClock} from './manosaba-story-time.js';

const chapterKey=chapter=>/^Act0([12])_Chapter0([1-6])$/u.test(chapter)?chapter[4]+chapter.at(-1):'';
// Only an indexed, local verdict cut can show a scene from the next chapter
// while the ledger is still settling the previous trial.
export function handoffChapter(scene){
  if(scene?.slot?.handoff && scene.slot.handoff===advSlots[scene.id]?.handoff)
    return 'Act0'+scene.id[0]+'_Chapter0'+scene.id[1];
}
const anchors=Object.entries(advSlots);
const roomNames=[...new Set(anchors.map(([,v])=>v.room))];
const moves=roomNames.map(room=>[room,new RegExp('(?:前往|走到|来到|进|去|抵达|赶往|赶到|回到|直奔)(?:一楼|二楼|地下的?)?'+room,'u')]);
const sameSlot=(a,b)=>a.day===b.day && a.period===b.period;
const venue=name=>({'审判庭中央席':'审判庭','会客厅另一视角':'会客厅','医务室白昼':'医务室','夜间湖畔':'湖','湖边':'湖','庭院':'中庭','画室':'诺亚的画室'})[name]||name;
const notTravel=/[?？]|如果|假如|要是|考虑|不去|不想|没去|不打算|打算|计划|明天|明早|改天|听说|可能|要不要/u;

// The writer may close one unbooked slot (single-API or dual-API). The stage
// supplies the only possible destination. No date or chapter is accepted from the model.
const following={清晨:'午后',午后:'傍晚',傍晚:'清晨'};
const periodOrder={清晨:0,午后:1,傍晚:2};
const periodNames=['清晨','午后','傍晚'];
const clockRank=(day,period)=>day*3+(periodOrder[period] ?? 0);
const rankToClock=rank=>({day:Math.floor(rank/3),period:periodNames[rank%3]});
export function clockExceeds(target,ceil){
  if(!target || !ceil || !Number.isSafeInteger(target.day) || !Object.hasOwn(periodOrder,target.period))return false;
  return clockRank(target.day,target.period)>clockRank(ceil.maxDay,ceil.maxPeriod);
}
// Enforce deputy variable-review time permissions:
// - 'stay': veto (0 slots)
// - 'slot': at most 1 adjacent slot
// - 'morning': at most next day 清晨
// - 'advance': writer's full legal targetClock (bounded by timelineCeiling)
export function effectiveReviewTarget(curClock,writerClock,review,reviewApplied){
  if(!curClock || !Number.isSafeInteger(curClock.day) || !Object.hasOwn(periodOrder,curClock.period))return null;
  if(!reviewApplied)return writerClock || null;
  if(!review || review.time==='stay')return null;
  const nextPeriod=following[curClock.period];
  const oneSlot=nextPeriod ? {day:curClock.day+Number(curClock.period==='傍晚'),period:nextPeriod} : null;
  if(review.time==='slot')return oneSlot;
  if(review.time==='morning'){
    const dawn={day:curClock.day+1,period:'清晨'};
    if(!writerClock)return dawn;
    return clockRank(writerClock.day,writerClock.period)<=clockRank(dawn.day,dawn.period) ? writerClock : dawn;
  }
  if(review.time==='advance')return writerClock || oneSlot;
  return oneSlot;
}
// Single unified time adjudication before rendering prose or settling rewards:
// combines writer's claimed clock, program's hard ceiling, and deputy review
// into one authoritative decision consumed by stage, rewards, saves & history.
export function adjudicateFloorTime({curClock,writerClock,ceiling,review,reviewApplied,freeAvailable,storyPhase}={}){
  const curValid=Boolean(curClock && Number.isSafeInteger(curClock.day) && Object.hasOwn(periodOrder,curClock.period));
  const writerValid=Boolean(writerClock && Number.isSafeInteger(writerClock.day) && Object.hasOwn(periodOrder,writerClock.period));
  const hasCeil=Boolean(ceiling && Number.isSafeInteger(ceiling.maxDay) && Object.hasOwn(periodOrder,ceiling.maxPeriod));
  if(!curValid)return {suppressFuture:false,allowedClock:null,reason:'none'};
  const curRank=clockRank(curClock.day,curClock.period);
  const clampToCeil=target=>{
    if(!target)return null;
    const rank=clockRank(target.day,target.period);
    if(hasCeil){
      const ceilRank=clockRank(ceiling.maxDay,ceiling.maxPeriod);
      if(rank>ceilRank)return ceilRank>curRank ? {day:ceiling.maxDay,period:ceiling.maxPeriod} : null;
    }
    return rank>curRank ? target : null;
  };
  if(freeAvailable && reviewApplied){
    const rawAllowed=effectiveReviewTarget(curClock,writerValid?writerClock:null,review,true);
    const allowedClock=clampToCeil(rawAllowed);
    const allowedRank=allowedClock ? clockRank(allowedClock.day,allowedClock.period) : curRank;
    if(writerValid && clockRank(writerClock.day,writerClock.period)>allowedRank){
      const reason=review?.time==='stay' ? 'review-veto'
        : (hasCeil && rawAllowed && clockRank(rawAllowed.day,rawAllowed.period)>clockRank(ceiling.maxDay,ceiling.maxPeriod) ? 'ceiling' : 'review-clamp');
      return {suppressFuture:true,allowedClock,reason};
    }
    return {suppressFuture:false,allowedClock,reason:'ok'};
  }
  if(writerValid && hasCeil && (freeAvailable || (storyPhase && storyPhase!=='free')) && clockExceeds(writerClock,ceiling)){
    const allowedClock=clampToCeil({day:ceiling.maxDay,period:ceiling.maxPeriod});
    return {suppressFuture:true,allowedClock,reason:'ceiling'};
  }
  const allowedClock=freeAvailable && writerValid ? clampToCeil(writerClock) : null;
  return {suppressFuture:false,allowedClock,reason:'ok'};
}

// Independent daily scenes (including Cycle 2 signature interactions) remain
// triggerable even if the chapter's murder case is prevented/resolved, as long
// as required participants are alive and the stage reaches their room/clock.
export const independentDailyEvents={
  2103:{id:'2103',chapter:'Act02_Chapter01',adv:'Adv03',day:1,period:'清晨',room:'牢房',independent:true,actors:['Hiro','Ema'],label:'希罗初见'},
  2104:{id:'2104',chapter:'Act02_Chapter01',adv:'Adv04',day:1,period:'清晨',room:'会客厅',independent:true,actors:['Hiro'],dynamicVariant:'cycle1Relations',label:'会客厅动态质问与十二人袒护'},
};
const isIndependentEvent=id=>typeof id==='string' && Object.hasOwn(independentDailyEvents,id);

export const continuesScene=text=>/^(?:我)?(?:继续(?:剧情)?|[.。…]{2,})[。！!]?$/u.test(text?.trim());
export function soloSlot(view,text){
  const clock=view?.calendarTime || view?.calendarCheckpoint;
  if(!clock || !Number.isSafeInteger(clock.day) || clock.day<1 || !view.caseChapter ||
      view.calendarVersion!==1 || view.advVersion!==1 || view.reviewSlot!==1 ||
      view.caseMode!=='日常' || view.casePhase!=='日常' || view.stageMode==='审判庭' ||
      view.originalCue || view.morning || view.firstChapterStart || view.skipConfirmed || view.appending ||
      view.reenact || view.caseDivergent || view.investigationContext || view.testimonyContext ||
      view.deductionContext || view.chapterContext?.focus || view.calendarCheckpoint?.pending ||
      view.caseDone?.some(k=>!k.startsWith('book.') && k!=='rescue' && k!=='expired') ||
      typeof text!=='string' || !text.trim() || text.includes('【导演指令') || !Object.hasOwn(following,clock.period))return;
  // The first night and the unresolved surveillance window have local cuts.
  if(view.caseChapter==='Act01_Chapter01' && (clock.day===1 || clock.day===4 &&
      clock.period==='傍晚' && !view.casePrevented && !view.caseDone?.some(k=>k==='rescue'||k==='expired')))return;
  const period=following[clock.period];
  const day=clock.day+Number(period==='清晨');
  const ceil=timelineCeiling(view);
  if(ceil && clockRank(day,period)>clockRank(ceil.maxDay,ceil.maxPeriod))return;
  return {period,day,transition:'转至'+(period==='清晨'?'次日清晨':period)};
}

// Single authoritative source for a chapter's shifted start day across
// legalAdvTargets, advWindow and reachedAdv.
function chapterDayOffset(key,clock,progress,view){
  const start=progress?.startDay ?? clock?.startDay ?? view?.calendarTime?.startDay ?? view?.calendarCheckpoint?.startDay ?? 0;
  return Math.max(0,start-advStarts[key]);
}
export function trackPhaseIndex(chapter,phase){
  const track=scriptedDailyTracks[chapter];
  return track ? track.findIndex(node=>node.adv===phase) : -1;
}
const scriptedDailyTracks={
  Act01_Chapter01:[
    {adv:'Adv05',day:1,period:'午后',label:'会客厅散场'},
    {adv:'Adv06',day:1,period:'午后',label:'回房与狱规'},
    {adv:'Adv07',day:1,period:'傍晚',label:'晚餐通知'},
    {adv:'Adv08',day:1,period:'傍晚',label:'第一顿晚餐'},
    {adv:'Adv09',day:1,period:'傍晚',label:'饭后过道'},
    {adv:'Adv10',day:2,period:'清晨',label:'次日清晨'},
  ],
};
const scriptedFreeExits={
  Act01_Chapter01:{
    Adv10:{next:['Adv11'],free:true},
    Adv16:{next:[],free:true},
    // Adv19 is the Day 4 pre-incident corridor; it must advance through Adv20
    // (recording lastVisit) and never bypass directly to free with 1 AP.
    Adv19:{next:['Adv20'],free:false},
    Adv20:{next:[],free:true},
  },
};

export function legalAdvTargets(view){
  if(!view || view.caseMode==='查证' || view.caseMode==='庭审' || view.stageMode==='审判庭' ||
     view.originalCue || view.morning || view.skipConfirmed || view.appending || view.reenact ||
     view.caseDivergent || view.investigationContext || view.testimonyContext || view.deductionContext)return [];
  const chapter=view.caseChapter;
  const focus=view.chapterContext?.focus || view.storyPhase;
  const track=scriptedDailyTracks[chapter];
  if(track && focus && focus!=='free'){
    const idx=track.findIndex(node=>node.adv===focus);
    if(idx>=0){
      const targets=[];
      if(focus==='Adv05'){
        const part=view.chapterContext?.loungePart ?? view.loungePart;
        const phone=view.chapterContext?.loungePhone ?? view.loungePhone ?? 0;
        // Key crisis steps cannot be leaped over:
        // part 1 (sickle strike) -> only part 2;
        // part 2 (guard departure) -> part 3 (or part 4 if phone already verified).
        if(part===1)return [{adv:'Adv05',part:2,kind:'日常',day:1,period:'午后',label:'会客厅第2段'}];
        if(part===2){
          targets.push({adv:'Adv05',part:3,kind:'日常',day:1,period:'午后',label:'会客厅第3段'});
          if(phone===2)targets.push({adv:'Adv05',part:4,kind:'日常',day:1,period:'午后',label:'会客厅第4段'});
          return targets;
        }
        if(Number.isInteger(part) && part>=3 && part<5){
          for(let p=part+1;p<=5;p++)targets.push({adv:'Adv05',part:p,kind:'日常',day:1,period:'午后',label:'会客厅第'+p+'段'});
        }
      }
      if(focus==='Adv06' && view.chapterContext?.variant!=='cellFree')
        targets.push({adv:'Adv06',kind:'空白时间',day:1,period:'午后',label:'读完狱规留房'});
      // Day 1 afternoon (Adv05.03+/Adv06/Adv07) through evening (Adv08/Adv09) may skip
      // ahead to Day 2 morning (Adv10); program settles absent world events along the way.
      for(const node of track.slice(idx+1)){
        targets.push({...node,kind:'日常'});
      }
      return targets;
    }
    const exit=scriptedFreeExits[chapter]?.[focus];
    if(exit){
      const clock=view.calendarTime || view.calendarCheckpoint || {};
      return [
        ...exit.next.map(adv=>({adv,kind:'日常',day:clock.day,period:clock.period,label:adv})),
        ...(exit.free?[{adv:'',kind:'空白时间',day:clock.day,period:clock.period,label:'自由行动'}]:[]),
      ];
    }
  }
  const key=chapterKey(chapter);
  const clock=view.calendarTime || view.calendarCheckpoint;
  if(!key || !clock || !Number.isSafeInteger(clock.day) || !clock.period)return [];
  const seen=new Set(Array.isArray(view.advSeen)?view.advSeen:[]);
  const offset=chapterDayOffset(key,clock,view.progress,view);
  return anchors
    .filter(([k,v])=>k.startsWith(key) && !v.handoff && !seen.has(k) &&
      v.day+offset===clock.day && v.period===clock.period && available(view,k))
    .map(([k,v])=>({id:k,adv:'Adv'+k.slice(-2),kind:'日常',day:clock.day,period:clock.period,room:v.room,label:v.room}));
}

// Single authoritative progress classifier for scripted daily tracks:
// - 'stay': writer explicitly chose to stay on the current valid phase/part.
// - 'forward': writer explicitly chose a legal forward target.
// - 'none': missing, invalid, or out-of-range progress (regex fallback applies).
export function classifyWriterProgress(state,report,targetClock){
  const story=state?.progress?.story,chapter=state?.progress?.chapter;
  if(report?.chapter && report.chapter!==chapter)return {kind:'none'};
  if(!story || !chapter || story.phase==='free')return {kind:'none'};
  if(!report && !targetClock)return {kind:'none'};
  if(state.progress.done?.some(k=>!k.startsWith('book.') && k!=='rescue' && k!=='expired'))return {kind:'none'};
  const phase=story.phase;
  const targets=legalAdvTargets({
    caseChapter:chapter,caseMode:'日常',casePhase:'日常',
    calendarTime:state.dossier?.globals,progress:state.progress,
    storyPhase:phase,loungePart:story.loungePart,loungePhone:story.loungePhone,
  }).filter(t=>!t.id);
  // Allow clock-style progress tags (e.g. <progress>转至次日清晨</progress> or
  // <progress>转至傍晚</progress>) on Day 1 scripted tracks to map cleanly onto
  // the matching legal forward anchor.
  if(targetClock && Number.isSafeInteger(targetClock.day) && Object.hasOwn(periodOrder,targetClock.period)){
    const destAdv=targetClock.day>=2?'Adv10':targetClock.period==='傍晚'?'Adv07':'';
    const matched=destAdv && targets.find(t=>!t.part && t.adv===destAdv && t.kind==='日常');
    if(matched)return {kind:'forward',target:matched,targetPhase:matched.adv,targetIndex:trackPhaseIndex(chapter,matched.adv)};
    return {kind:'none'};
  }
  if(!report)return {kind:'none'};
  // Check legal STAY first (equal authority to legal FORWARD).
  if(phase==='Adv05'){
    if(report.adv==='Adv05' && report.kind==='日常' && (!report.part || report.part===story.loungePart))
      return {kind:'stay',phase,part:story.loungePart};
  }else if(phase==='Adv06'){
    if(report.adv==='Adv06' && (report.kind==='日常' || (story.cellFree && report.kind==='空白时间')))
      return {kind:'stay',phase};
  }else if(/^Adv\d{2}$/u.test(phase) && report.adv===phase && report.kind==='日常'){
    return {kind:'stay',phase};
  }
  const matched=targets.find(t=>{
    if(t.part)return report.adv===t.adv && report.part===t.part && report.kind==='日常';
    if(t.kind==='空白时间' && !t.adv)return report.kind==='空白时间' && (!report.adv || report.adv===phase);
    return report.adv===t.adv && report.kind===t.kind;
  });
  if(!matched)return {kind:'none'};
  const targetPhase=matched.kind==='空白时间' && !matched.adv ? 'free' : matched.adv;
  return {kind:'forward',target:matched,targetPhase,targetIndex:trackPhaseIndex(chapter,targetPhase)};
}

// Unified legal ADV transition resolver for scripted daily tracks only.
// The writer chooses the target; the program walks existing stage settlements
// (nextAnchor singleStep / firstMorning / enterTime) along the legal path so
// required world-state updates are never bypassed and story.phase is never undefined.
export function resolveAdvTransition(state,report,{lines=[],nextAnchor,firstMorning,enterTime,targetClock}={}){
  const decision=classifyWriterProgress(state,report,targetClock);
  if(decision.kind!=='forward')return null;
  const story=state.progress.story,chapter=state.progress.chapter;
  const startPhase=story.phase;
  const matched=decision.target;
  if(matched.adv==='Adv05' && matched.part){
    return {
      day:matched.day,period:matched.period,
      progress:{...state.progress,story:{...story,loungePart:matched.part,loungeBeat:0}},
    };
  }
  if(matched.adv==='Adv06' && matched.kind==='空白时间'){
    if(story.cellFree)return null;
    const {readingRules:_r,...clean}=story;
    return {
      day:matched.day,period:matched.period,
      progress:{...state.progress,story:{...clean,cellFree:true}},
    };
  }
  if(matched.adv==='Adv11' && story.phase==='Adv10'){
    return {
      day:state.dossier.globals.day,period:state.dossier.globals.period,
      progress:{...state.progress,story:{...story,phase:'Adv11',joined:true,contact:null}},
    };
  }
  if(story.phase==='Adv10' && matched.kind==='空白时间' && !matched.adv){
    return {
      day:state.dossier.globals.day,period:state.dossier.globals.period,
      progress:{...state.progress,story:{...story,phase:'free',away:true,contact:null}},
    };
  }
  const targetPhase=decision.targetPhase;
  const targetIdx=decision.targetIndex;
  // When jumping from Day 1 afternoon/early evening straight to Day 2 morning,
  // the protagonist skipped dinner/night: settle absent night events with []
  // so AnAn's care happens offstage without marking the protagonist as witness.
  const absentMorning=targetPhase==='Adv10' && !['Adv08','Adv09'].includes(startPhase);
  if(nextAnchor && enterTime){
    let cur=state;
    for(let guard=0;guard<8;guard++){
      const curPhase=cur.progress.story?.phase;
      if(!curPhase || curPhase===targetPhase)break;
      const curIdx=trackPhaseIndex(chapter,curPhase);
      if(targetIdx>=0 && curIdx>=targetIdx)break;
      if(targetPhase==='Adv10' && curPhase==='Adv09'){
        if(!firstMorning)return null;
        const morning=firstMorning(cur,absentMorning?[]:lines);
        return morning?.progress?.story?.phase ? morning : null;
      }
      const step=nextAnchor(cur,absentMorning?[]:lines,report,{singleStep:true});
      if(!step?.progress?.story?.phase)break;
      const stepIdx=trackPhaseIndex(chapter,step.progress.story.phase);
      if(targetIdx>=0 && stepIdx>targetIdx)break;
      cur=enterTime(cur,step);
      if(cur.progress.story?.phase==='free' && targetPhase!=='free')break;
    }
    if(cur!==state){
      if(targetPhase==='Adv10' && cur.progress.story?.phase==='Adv09' && firstMorning){
        const morning=firstMorning(cur,absentMorning?[]:lines);
        return morning?.progress?.story?.phase ? morning : null;
      }
      if(!cur.progress.story?.phase)return null;
      return {day:cur.dossier.globals.day,period:cur.dossier.globals.period,progress:cur.progress};
    }
  }
  return null;
}

// Pre-generation spoiler-free hard ceiling: tells the writer how far time can
// legally advance on this floor without revealing unplayed murders or culprits,
// and enforces the exact same stop points inside stepWorldTimeline.
export function timelineCeiling(view){
  const clock=view?.calendarTime || view?.calendarCheckpoint;
  if(!view || !clock || !Number.isSafeInteger(clock.day) || clock.day<1 || !Object.hasOwn(periodOrder,clock.period) ||
      !view.caseChapter || view.caseMode==='查证' || view.caseMode==='庭审' || view.stageMode==='审判庭' ||
      view.originalCue || view.morning || view.skipConfirmed || view.appending || view.reenact ||
      view.caseDivergent || view.investigationContext || view.testimonyContext || view.deductionContext ||
      view.calendarCheckpoint?.pending ||
      view.caseDone?.some(k=>!k.startsWith('book.') && k!=='rescue' && k!=='expired'))return null;
  const chapter=view.caseChapter;
  const focus=view.chapterContext?.focus || view.storyPhase;
  const resolved=Boolean(view.casePrevented || view.caseDone?.some(k=>k==='rescue' || k==='expired'));
  const curRank=clockRank(clock.day,clock.period);
  if(chapter==='Act01_Chapter01'){
    if(focus==='Adv05'){
      const part=view.chapterContext?.loungePart ?? view.loungePart;
      if(part===1 || part===2)return {maxDay:1,maxPeriod:'午后',stopPhase:'Adv05',atCeiling:true,label:'第1天午后'};
    }
    if(clock.day===1)return {maxDay:2,maxPeriod:'清晨',stopPhase:'Adv10',atCeiling:false,label:'第2天清晨'};
    // Day 3 evening Adv16 (mandatory dinner) runs in nextSlot regardless of whether
    // Noah/Leia were rescued early; keep pre-gen ceiling and stepper 100% aligned.
    const scripted=view.scriptedDay!==false && (!view.progress || Boolean(view.progress.story));
    if(scripted && curRank<clockRank(3,'傍晚'))return {maxDay:3,maxPeriod:'傍晚',stopPhase:'Adv16',atCeiling:false,label:'第3天傍晚'};
    if(!resolved){
      if(curRank<clockRank(4,'傍晚'))return {maxDay:4,maxPeriod:'傍晚',stopPhase:'Adv19',atCeiling:false,label:'第4天傍晚'};
      return {maxDay:4,maxPeriod:'傍晚',stopPhase:'critical',atCeiling:true,label:'第4天傍晚'};
    }
    if(clock.day<6)return {maxDay:6,maxPeriod:'清晨',stopPhase:'nextChapter',atCeiling:false,label:'第6天清晨'};
    const cap=rankToClock(curRank+21);
    return {maxDay:cap.day,maxPeriod:cap.period,atCeiling:false,label:'第'+cap.day+'天'+cap.period};
  }
  if(!resolved){
    const startDay=view.progress?.startDay ?? clock.startDay;
    const inc=incidentClock(chapter,{day:clock.day,period:clock.period,...(startDay && {startDay})},chapter);
    if(inc && Object.hasOwn(periodOrder,inc.period)){
      const incRank=clockRank(inc.day,inc.period);
      // Allow reaching the incident slot itself (never stuck one slot early),
      // while refusing to cross past it without entering or resolving the case.
      const capRank=Math.min(Math.max(curRank,incRank),curRank+21);
      const cap=rankToClock(capRank);
      return {maxDay:cap.day,maxPeriod:cap.period,stopPhase:capRank===incRank?'incident':undefined,atCeiling:capRank<=curRank,label:'第'+cap.day+'天'+cap.period};
    }
  }
  const cap=rankToClock(curRank+21);
  return {maxDay:cap.day,maxPeriod:cap.period,atCeiling:false,label:'第'+cap.day+'天'+cap.period};
}

// Unified World Timeline Stepper for free-day multi-slot / multi-day jumps.
// Clamps against timelineCeiling, steps slot-by-slot through existing chapter
// world evolution (nextSlot / enterTime), stops cleanly at mandatory events
// (Adv16 / Adv19 / Adv22), never double-bills, and awards no free stats/clues.
export function stepWorldTimeline(state,targetClock,{nextSlot,enterTime,nodeId,readDossier,PrisonModel,jumpToSecond}={}){
  if(!state || !targetClock || !Number.isSafeInteger(targetClock.day) || !Object.hasOwn(periodOrder,targetClock.period))return null;
  const g=state.dossier?.globals;
  if(!g || !Number.isSafeInteger(g.day) || !Object.hasOwn(periodOrder,g.period))return null;
  const key=nodeId?'activity/'+nodeId:'';
  if(key && state.dossier.applied_events?.includes(key))return null;
  const chapter=state.progress?.chapter;
  const prevented=Boolean(chapter && (g.prevented_cases?.[chapter] || state.progress?.done?.includes('rescue')));
  const expired=Boolean(chapter && (g.expired_cases?.[chapter] || state.progress?.done?.includes('expired')));
  const ceil=timelineCeiling({
    caseChapter:chapter,caseMode:'日常',casePhase:'日常',
    calendarTime:g,progress:state.progress,caseDone:state.progress?.done,
    casePrevented:prevented || expired,storyPhase:state.progress?.story?.phase,
  });
  if(!ceil)return null;
  const curRank=clockRank(g.day,g.period);
  const destRank=Math.min(clockRank(targetClock.day,targetClock.period),clockRank(ceil.maxDay,ceil.maxPeriod));
  if(destRank<=curRank)return null;
  const dossier=readDossier(state.dossier);
  delete dossier.globals.pendingActivity;
  if(key)dossier.applied_events.push(key);
  let cur={...state,dossier};
  if(cur.progress?.story?.phase==='free' && nextSlot && enterTime){
    for(let guard=0;guard<24;guard++){
      const cg=cur.dossier.globals;
      if(clockRank(cg.day,cg.period)>=destRank || cur.progress.story?.phase!=='free')break;
      const step=nextSlot(cur,{id:'rest',idle:true,writerClock:true},[]);
      if(!step)break;
      cur=enterTime(cur,step);
    }
    if(cur.dossier.globals.day>=6 && (prevented || expired) && jumpToSecond)return jumpToSecond(cur);
    return cur;
  }
  const dest=rankToClock(destRank);
  if(PrisonModel)PrisonModel.act(dossier,null,'clock',{day:dest.day,period:dest.period});
  else Object.assign(dossier.globals,{day:dest.day,period:dest.period});
  dossier.globals.ap=1;
  if(chapter==='Act01_Chapter01' && (prevented || expired) && dest.day>=6 && jumpToSecond)return jumpToSecond(cur);
  return cur;
}

// Version 1 recordings used a literal scene heading. Keep their read points.
export function soloBoundary(target,row,line){
  if(!target || row?.kind!=='speech' || row.speaker!=='旁白' || row.player || row.thought || row.debate ||
      row.parallel || row.options?.画外 || row.options?.心声 || !line || line.speaker || line.player || line.parallel ||
      line.thought || line.offstage || line.memory || line.reenact || line.procedure || line.execution)return false;
  const text=row.text.trim();
  if(line.text.trim()!==text || text.length>68 ||
      /[「『“"？?《【<>]|计划|如果|假如|可能|也许|还没|尚未|未到|并未|打算|准备|将要|才会|将会|说过|提到|听说|据说|回忆|想起|回放|录像|梦中|梦里|明天|昨天|约定|预告|倒计时/u.test(text))return false;
  const parts=/^(?:第(\d+)天)?(午后|傍晚|次日清晨|翌日清晨|清晨)[，,。]\s*(\S.+)$/u.exec(text);
  if(!parts || parts[1] && Number(parts[1])!==target.day || !/\p{L}/u.test(parts[3]))return false;
  const label=parts[2];
  if(target.period==='清晨' ? !(parts[1]?label==='清晨':['次日清晨','翌日清晨'].includes(label)) : label!==target.period)return false;
  return !/第\d+天|清晨|午后|傍晚|深夜|次日|翌日|凌晨/u.test(parts[3]);
}
function destination(text){
  const t=String(text||'').replace(/“[^”]*(?:”|$)|「[^」]*(?:」|$)|『[^』]*(?:』|$)|"[^"]*(?:"|$)/gu,' ');
  if(notTravel.test(t))return;
  const goals=moves.filter(([,pattern])=>pattern.test(t));
  if(goals.length===1)return goals[0][0];
}
// A place name alone might be a plan or a memory. A current establishing
// shot at the requested destination can also omit the verb of arrival.
export function destinationShot(room,text){
  if(!roomNames.includes(room) || !text.startsWith(room) || notTravel.test(text) ||
     /[“「『"]|回忆|梦|照片|屏幕|尚未|还没|以前|昨|据说|记得|想起|回放|视频|门外|门口/u.test(text))return false;
  return /(?:里|内|前|旁|下|边|上|角落|窗台|天花板|门框|地面|墙壁).{0,6}(?:传来|亮着|站着|放着|坐着|排着|挂着|摆着|映着|飘着|挤满|挤着|响起)/u.test(text);
}
function available(v,id){
  const slot=advSlots[id];
  if(!slot)return false;
  const ind=isIndependentEvent(id)?independentDailyEvents[id]:null;
  if(!ind && (v.loreState?.blockedCases?.includes(id[0]+'-'+id[1]) ||
     v.caseEffects?.states?.[id[0]+'-'+id[1]]))return false;
  const cast=v.loreState?.characters;
  if(cast){
    if(ind?.actors?.some(actor=>cast[actor]?.fate))return false;
    for(const [actor,name] of actorNames){
      if(cast[actor]?.fate && (slot.opening+(slot.account||'')).includes(name.slice(-2)))return false;
    }
  }
  return true;
}
function barred(v,{allowIndependent=false}={}){
  return !v || v.advVersion!==1 || v.skipConfirmed || v.originalCue || v.investigationContext ||
    v.testimonyContext || v.caseDivergent || (!allowIndependent && v.casePrevented) || v.reenact || v.caseDone?.includes('provisional');
}
export function independentEventsFor(view){
  if(barred(view,{allowIndependent:true}) || view.appending || view.morning || view.stageMode==='审判庭' ||
     view.caseMode==='查证' || view.caseMode==='庭审' || view.deductionContext)return [];
  const key=chapterKey(view.caseChapter);
  if(!key)return [];
  const clock=view.calendarTime || view.calendarCheckpoint;
  const seen=new Set(Array.isArray(view.advSeen)?view.advSeen:[]);
  const offset=chapterDayOffset(key,clock,view.progress,view);
  return Object.values(independentDailyEvents).filter(ev=>{
    if(ev.chapter!==view.caseChapter || seen.has(ev.id) || !available(view,ev.id))return false;
    if(clock && Number.isSafeInteger(clock.day) && clock.period){
      return ev.day+offset===clock.day && ev.period===clock.period;
    }
    return true;
  });
}

// A completed local cut can join a different chapter without changing the
// case ledger. An old outcome alone does not prove that the cut played.
export function verdictExit(v){
  if(barred(v) || v.morning || !(v.deductionContext || v.advHandoff && v.verdictHandoff && v.caseDone?.includes('outcome')))return;
  return advExits[v.caseChapter];
}
export function advWindow(view,text='',includePosition=false){
  if(barred(view,{allowIndependent:true}) || view.appending)return;
  // Only the stage's checked map booking supplies this ID. Never infer it
  // from a room mentioned in an editable activity description.
  if(view.advVisit){
    const id=view.advVisit,slot=advSlots[id],key=chapterKey(view.caseChapter);
    const clock=view.calendarTime || view.calendarCheckpoint;
    if(!key || typeof id!=='string' || !id.startsWith(key) || !clock || !slot || slot.handoff ||
       view.playthrough && +key[0]!==view.playthrough ||
       view.caseMode!=='日常' || view.casePhase!=='日常' || view.advSeen?.includes(id) ||
       slot.day+chapterDayOffset(key,clock,view.progress,view)!==clock.day || slot.period!==clock.period ||
       !available(view,id) || (view.casePrevented && !isIndependentEvent(id)))return;
    return {id,slot,kind:'arrival'};
  }
  const prevented=Boolean(view.casePrevented || view.caseEffects?.states?.[chapterKey(view.caseChapter)?.[0]+'-'+chapterKey(view.caseChapter)?.[1]]);
  if(prevented){
    const room=venue(view.background||view.scene),goal=view.chapterContext?.destination||destination(text);
    const ind=independentEventsFor(view).find(ev=>ev.room===(goal||room));
    if(!ind && includePosition && (!goal || goal===room)){
      const played=independentEventsFor({...view,advSeen:[]}).find(e=>e.room===room && view.advSeen?.includes(e.id));
      if(played)return {id:played.id,slot:advSlots[played.id],kind:'resume',independent:true};
    }
    if(!ind || !advSlots[ind.id])return;
    return {id:ind.id,slot:advSlots[ind.id],kind:goal && goal!==room?'arrival':'current',independent:true};
  }
  const exit=verdictExit(view);
  const seen=new Set(Array.isArray(view.advSeen)?view.advSeen:[]);
  if(exit){
    const id=exit.next,slot=advSlots[id];
    if(available(view,id) && slot.handoff===view.caseChapter){
      if(!seen.has(id))return {id,slot,kind:'handoff'};
      if(includePosition && venue(view.background||view.scene)===slot.room)return {id,slot,kind:'resume'};
    }
    return;
  }
  if(view.caseMode!=='日常' || view.casePhase!=='日常' || view.stageMode==='审判庭' ||
     view.caseDone?.some(k=>!k.startsWith('book.')) || view.morning && !view.morning.wake ||
     !view.morning?.wake && /【导演指令：/u.test(text) || view.calendarCheckpoint?.pending)return;
  const clock=view.calendarTime || view.calendarCheckpoint,brief=view.chapterContext;
  const key=chapterKey(view.caseChapter);
  if(!clock || !key || !Number.isSafeInteger(clock.day) || !clock.period ||
     view.playthrough && +key[0]!==view.playthrough || view.caseEffects?.states?.[key[0]+'-'+key[1]] ||
     ['apart','cellFree','waitDinner','overnight','afterDinner','invitation','meal','entertainment','tourReleased','tourSafe','alisaFree'].includes(brief?.variant))return;
  const room=venue(view.background||view.scene),goal=brief?.destination||destination(text);
  const offset=chapterDayOffset(key,clock,view.progress,view);
  const onTime=slot=>slot.day+offset===clock.day && slot.period===clock.period;
  let id,slot;
  if(brief?.focus){
    // The existing scripted cursor is authoritative. Only a confirmed
    // compound action can cross the time boundary to a later destination.
    id=key+brief.focus.slice(-2);
    slot=advSlots[id];
    if(!slot || !onTime(slot) || slot.handoff)return;
    const next=advSlots[slot.next];
    if(!available(view,slot.next) || next.handoff || seen.has(slot.next) || next.day!==slot.day)return;
    if(brief.destination || goal && sameSlot(slot,next)){
      // Follow verified forward edges only. The generator excludes loops,
      // menus, unreviewed scenes and incident boundaries.
      for(let k=slot.next;k && !seen.has(k) && available(view,k);k=advSlots[k].next){
        const dest=advSlots[k];
        if(dest.handoff || !sameSlot(next,dest))break;
        if(dest.room===goal)return {id:k,slot:dest,kind:'arrival'};
      }
    }
    if(!sameSlot(slot,next) || goal && goal!==next.room)return;
    return {id:slot.next,slot:next,kind:goal?'arrival':'edge'};
  }
  // Empty slots in an existing scripted chapter remain free. Projections
  // for other chapters use the branch's own first day, never wall time.
  if(!room || !view.morning?.wake && (view.calendarCheckpoint?.phase || view.scriptedDay))return;
  const active=anchors.filter(([k,v])=>k.startsWith(key) && !v.handoff && onTime(v) && !seen.has(k) && available(view,k));
  if(view.morning?.wake)return active.length?{slot:active[0][1],kind:'place'}:undefined;
  const match=active.find(([,v])=>v.room===(goal||room));
  // Repeat the position, not the opening. A seen scene never becomes a
  // new candidate on the map or for a second receipt.
  if(!match && includePosition && (!goal || goal===room)){
    const last=[...seen].reverse().find(k=>k.startsWith(key) && available(view,k) &&
      !advSlots[k].handoff && onTime(advSlots[k]) && advSlots[k].room===room);
    if(last)return {id:last,slot:advSlots[last],kind:'resume'};
  }
  if(!match)return;
  [id,slot]=match;
  const next=advSlots[slot.next];
  return {id,slot,kind:goal && goal!==room?'arrival':'current',
    ...(available(view,slot.next) && !next.handoff && sameSlot(slot,next) && !seen.has(slot.next) && {next})};
}

export function advGuide(window){
  if(!window || window.kind==='resume')return '';
  const {slot,kind,next}=window;
  if(kind==='place')return '本时段的原作场景在'+slot.room+'。等玩家选择去向，不代他出席。';
  const edge=s=>'【下一场入口】本场收尾时才参考。'+s.room+'的开头是「'+s.opening+
    '」只为转场留出话头，未到场不能写成亲历，不提前改进度。';
  if(kind==='edge')return edge(slot);
  const lead=kind==='handoff'?'【本地演出已停在'+slot.room+'】以下是刚刚公开的现场，只续在场者的反应，不再复述。':
    kind==='arrival'?'【跨场承接】按玩家选择去'+slot.room+'，抵达后才写。途中没看见的事由现场目击者自然提起一次。':
    '【当场参考 · '+slot.room+'】接已有剧情，已经演过的事不要重复。';
  return lead+'「'+slot.opening+'」'+(slot.account?' 到场可知「'+slot.account+'」':'')+
    ' 服从本局已发生的改变。区分当面见闻和猜测，不替男主决定或补写亲历。'+(next?'\n'+edge(next):'');
}

export function heardAccount(view){
  const focus=view?.chapterContext?.focus;
  if(view?.advVersion!==1 || !/^Adv\d\d$/u.test(focus))return;
  const id=chapterKey(view.caseChapter)+focus.slice(-2);
  if(view.advSeen?.includes(id))return advSlots[id]?.account;
}

function availabilityForState(state,view){
  const prisoners=state?.dossier?.prisoners;
  const deadCharacters=prisoners ? Object.fromEntries(
    Object.entries(prisoners).filter(([,p])=>p && (p.alive===false || p.fate && p.fate!=='alive'))
      .map(([id,p])=>[id,{fate:p.fate || 'dead'}])
  ) : {};
  const blockedCases=[...(view?.loreState?.blockedCases || [])];
  const chapter=state?.progress?.chapter;
  const prevented=chapter && (state?.dossier?.globals?.prevented_cases?.[chapter] || state?.dossier?.globals?.expired_cases?.[chapter] ||
    state?.progress?.done?.includes('rescue') || state?.progress?.done?.includes('expired'));
  if(prevented && /^Act0([12])_Chapter0([1-6])$/u.test(chapter))blockedCases.push(chapter[4]+'-'+chapter.at(-1));
  return {
    caseEffects:view?.caseEffects,
    loreState:{
      ...(view?.loreState || {}),
      blockedCases,
      characters:{...(view?.loreState?.characters || {}),...deadCharacters},
    },
  };
}
// One projection for the map, the submitted outing and the compiler. The
// activity list comes from the branch's schedule, never from generated prose.
export function mapAdvRecommendation(state,activities){
  const {progress,dossier}=state || {},clock=dossier?.globals;
  if(!clock || !progress?.chapter || progress.story || progress.divergent || clock.pendingActivity ||
     clock.playthrough && +progress.chapter[4]!==clock.playthrough ||
     progress.done?.some(k=>!k.startsWith('book.') && k!=='rescue' && k!=='expired'))return;
  const choices=activities.filter(a=>!a.bond && !a.event && a.cost===1 && (a.id.startsWith('visit.') || a.id==='read'));
  if(!choices.length)return;
  const targets=legalAdvTargets({caseChapter:progress.chapter,calendarTime:clock,progress,
    advSeen:progress.advSeen,...availabilityForState(state)});
  for(const target of targets){
    const action=choices.find(a=>venue(a.room)===target.room);
    if(action)return {id:target.id,room:action.room,label:progressAddress(progress.chapter,target.adv)};
  }
}
export function bookedAdv(state,action){
  if(!action?.mapSlot || action.continuing)return;
  return mapAdvRecommendation(action.morning || state,[action])?.id;
}
// A report identifies a scene. The branch, performed room and clock
// determine whether it can be recorded. A local cut owns its own handoff.
export function reachedAdv(state,window,lines,report,trusted=false,view){
  const handoff=handoffChapter(window);
  if(report?.chapter && report.chapter!==(handoff || state?.progress?.chapter))return state;
  if(!handoff && trusted && report?.adv && report.kind==='日常'){
    const digits=/^Adv(\d{2})$/u.exec(report.adv)?.[1];
    const key=chapterKey(state?.progress?.chapter);
    const id=digits && key && key+digits;
    if(id && !state.progress.advSeen?.includes(id) && advSlots[id] && !advSlots[id].handoff){
      const clock=state.dossier?.globals;
      const offset=chapterDayOffset(key,clock,state.progress,view);
      const slot=advSlots[id];
      const onTime=clock && slot.day+offset===clock.day && slot.period===clock.period;
      const allowed=onTime && (window?.id===id || (window?.next && advSlots[window.id]?.next===id) || !window);
      const visible=lines.filter(l=>!l.player && !l.memory && !l.offstage && !l.reenact && !l.thought && !l.procedure && !l.execution && l.text?.trim());
      const visitedRoom=visible.some(l=>venue(l.background)===slot.room);
      if(allowed && visitedRoom && available(availabilityForState(state,view),id)){
        return {...state,progress:{...state.progress,advSeen:[...(state.progress.advSeen||[]),id]}};
      }
    }
  }
  if(!window?.id || state.progress.advSeen?.includes(window.id))return state;
  const {room,opening,account}=window.slot;
  const visible=lines.filter(l=>!l.player && !l.memory && !l.offstage && !l.reenact && !l.thought && !l.procedure &&
    !l.execution && venue(l.background)===room && l.text?.trim());
  if(!visible.length)return state;
  if(window.kind!=='handoff'){
    const ref=window.kind==='current'?opening+'\n'+(account||''):account||opening;
    // Require two non-overlapping pieces of evidence in a single line.
    // A name by itself (e.g. noticing an empty seat) cannot confirm a report.
    if(!visible.some(l=>{
      if(/[?？]|也许|要是|如果|假如|打算|好像|可能|想象|梦见/u.test(l.text) && !ref.includes(l.text))return false;
      const hits=[...l.text.matchAll(/(?=([\p{Script=Han}]{2}))/gu)].filter(m=>ref.includes(m[1]));
      return hits.some((a,i)=>hits.slice(i+1).some(b=>b.index>=a.index+2 &&
        a[1]!==b[1] && Math.abs(ref.indexOf(a[1])-ref.indexOf(b[1]))>=2));
    }))return state;
  }
  return {...state,progress:{...state.progress,advSeen:[...(state.progress.advSeen||[]),window.id]}};
}
