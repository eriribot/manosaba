import {caseEvents,caseNativeRowCursors} from './manosaba-case-event-data.js';
import {trialDisclosures} from './manosaba-trial-disclosures.js';
import {priorTrialQuestions} from './manosaba-trial-questions.js';
import {actorId, actorNames, caseCueCandidates, trialCases, trialCaseClues, trialCaseName} from './manosaba-ai-protocol.js';
import {caseTextMatches,evidencePhaseMatches,sceneEvents,stillCompatible} from './manosaba-case-cues.js';
import {freeTimeView} from './manosaba-calendar.js';
import {hasStoryTime,hearingClock,incidentDue} from './manosaba-story-time.js';
import {chapterCaption} from './manosaba-first-chapter.js';
import {loungeTitle} from './manosaba-lounge.js';
import {nativeInvestigationVisits} from './manosaba-investigation.js';
import {PrisonModel, applyBranchBookDeltas, commitDossierEvent, filterBranchBook, isPreventedCase, isExpiredCase, readDossier} from './manosaba-prison-model.js';

const own = (table, key) => Object.hasOwn(table, key) ? table[key] : undefined;
const rescue = {label:'救下诺亚', requires:[]};
const chapterId = name => trialCases[trialCaseName(name)]?.dir;
const mainTrack = /^(Act(\d\d)_Chapter(\d\d))\/\1_(Adv|Trial)(\d+)$/u;

// The player's lounge route can leave native playback before Adv05 calls
// System_ResetWitchBook. Grant only its three public sections, never its
// unrelated evidence, fate or character revisions. Zero is a removal.
export function loungeHandbook(book={}) {
  return {...book,
    Map:{F1:1,F2:1,B1:1,...book.Map},
    Rule:{1:1,2:1,3:1,4:1,5:1,...book.Rule},
    Note:{1:1,2:1,3:1,4:1,5:1,6:1,7:1,...book.Note}};
}

// The room, the court camera and a legally open hearing are independent.
// "open" stays in history even when the vote has already ended the hearing.
export function courtStatus({progress:{chapter,done,executionConfirmed},dossier}) {
  const events=own(caseEvents,chapter)?.events;
  const prevented=done.includes('rescue') || isPreventedCase(dossier,chapter);
  const closed=executionConfirmed || done.some(key=>['verdict','provisional','outcome'].includes(key));
  const eligible=Boolean(events) && !prevented && !isExpiredCase(dossier,chapter) && !closed;
  const open=eligible && done.includes('open');
  const ready=eligible && !open && events.open.requires.every(key=>done.includes(key));
  const started=done.some(key=>['sighting','sighting2','discovery','discovery2','call','announce','investigate','enter','summon','bell'].includes(key));
  const sighting=done.some(key=>/^sighting\d*$/u.test(key) && !done.includes(key.replace('sighting','discovery')));
  const phase=prevented || done.includes('outcome') ? '日常' : closed ? '裁决尾声' : open ? '审判' :
    ready || done.includes('summon') ? '候庭' : done.includes('investigate') ? '搜查' :
    sighting ? '目击' : started ? '召集' : '日常';
  return {phase,prevented,open,ready,activeCase:eligible && (started || ready || open) ? chapter : null};
}

// A version of zero is a removal. Use the chapter catalog, never the numeric
// prefix of an item (the same record can be relevant to multiple hearings).
export function caseEvidence(chapter,book) {
  const ids=Object.values(trialCaseClues(chapter,book?.Clue) || {});
  return Object.fromEntries(ids.filter(id=>book?.Clue?.[id]>0).map(id=>[id,book.Clue[id]]));
}

// A detached, allowlisted projection of the reached beat. The dossier remains
// authoritative. Never serialize the roster, identity, private notes or history.
export function mvuVariables({progress=openingCaseProgress(),dossier=readDossier(),book={}}={},view={}) {
  const {chapter,done}=progress;
  const court=courtStatus({progress,dossier});
  const mode=court.prevented || done.includes('outcome') ? '日常' :
    court.open || court.phase==='裁决尾声' ? '庭审' : court.activeCase ? '查证' : '日常';
  const {stats,room,status_note}=dossier.player ?? PrisonModel.defaultPlayerState();
  const {day=1,period='清晨',ap=1}=dossier.globals?.calendarVersion===1 ? freeTimeView(dossier,progress) : dossier.globals || {};
  const stage=chapterCaption(progress,dossier.globals?.pendingActivity);
  const {loungePart:part,loungeBeat:beat=0,loungePhone:phone=0}=progress.story || {};
  const lounge=Number.isInteger(part) && loungeTitle(part) && stage==='Adv05 · '+loungeTitle(part)
    ? {part,beat,phone}:undefined;
  return {
    player:{stats:Object.fromEntries(PrisonModel.playerStats.map(({id})=>[id,stats[id]])),room,status_note},
    chapter_manager:{playthrough:Number(chapter.slice(3,5)),chapter:Number(chapter.slice(-2)),mode,phase:court.phase,
      ...(stage && {stage}),...(lounge && {lounge}),day,period,ap:mode==='日常'?ap:0},
    trial_state:{active_case:court.activeCase,prevented:court.prevented,can_open:court.ready,
      open:court.open,debating:court.open && done.includes('debate') && view.caseDebateActive!==false,
      evidence_unlocked:caseEvidence(chapter,book)},
  };
}

// Full author/debug view. Only mvuVariables goes to the message mirror.
export function storyVariables({progress=openingCaseProgress(),dossier=readDossier(),book={}}={},view={}) {
  const {globals:g,prisoners}=dossier;
  const {player,chapter_manager,trial_state}=mvuVariables({progress,dossier,book},view);
  const characters={};
  for(const [id,p] of Object.entries(prisoners)){
    if(!p.unlocked || !(p.profile_version || book.Profile?.[id]))continue;
    characters[id]={status:PrisonModel.fateOf(p),profile_version:Math.max(p.profile_version || 0,book.Profile?.[id] || 0),
      affection:p.affection,trust:p.trust,vigilance:p.vigilance,bond_overwrite:p.bond_overwrite,obsession:p.obsession,
      witch_factor:p.witch_factor,gates_cleared:p.gates_cleared};
  }
  return {
    chapter_manager,
    world_info:{day:g.day,period:g.period,location:view.background || null},
    player,
    trial_state:{...trial_state,prevented_murders:g.prevented_murders},
    survivors:PrisonModel.confirmedSurvivors(dossier),imprints:PrisonModel.unlockedImprints(dossier).map(i=>i.id),
    characters,
  };
}

function savedCursor(frame, row) {
  if (Number.isInteger(frame.index) && frame.index >= 0) return frame.index;
  const path = mainTrack.exec(frame.path);
  const id = /^(\d{4}(?:Adv|Trial)\d+)_([A-Za-z]+)(\d+)$/u.exec(row?.id || '');
  if (row?.path !== frame.path || !path || id?.[1] !== path[2]+path[3]+path[4]+path[5]) return 0;
  return caseNativeRowCursors[frame.path]?.[id[2]]?.[Number(id[3])-1] || 0;
}

function sceneOrder(path, chapter, opening) {
  const match = mainTrack.exec(path);
  // A case may first be discovered in the preceding chapter's epilogue.
  if (match[1] !== chapter) return -1;
  const number = Number(match[5]);
  if (match[4] === 'Trial') return 1000+number;
  const lastAdv = /_Adv(\d+)$/u.exec(opening);
  return lastAdv && number <= Number(lastAdv[1]) ? number : 2000+number;
}

// On the first AI reply after native playback, inherit the milestones already
// passed on the main route. The inventory itself comes from the actual save.
export function openingCaseProgress(save, baseline) {
  if (save?.aiCaseProgress) return structuredClone(save.aiCaseProgress);
  const flow = save?.run?.flow;
  const row = save?.run?.row || {path:save?.path,id:save?.id};
  const frame = [flow,...(flow?.stack || []).slice().reverse(),row].find(f=>mainTrack.test(f?.path));
  let chapter = chapterId(frame?.path?.split('/')[0]) || chapterId(baseline?.caseChapter || baseline?.courtChapter || baseline?.trialCase)
    || (baseline?.playthrough === 2 ? 'Act02_Chapter01' : 'Act01_Chapter01');
  if (!frame) return {chapter,done:[]};
  // Trial10 returns to chapter five *after* its hearing. Inheriting only
  // chapter five's earlier milestones here would reopen the finished court.
  if(chapter==='Act02_Chapter05' && /_Adv0[6-9]$/u.test(frame.path))return {chapter,done:['epilogue','outcome']};
  const cursor = savedCursor(frame,row);
  for (const [id,spec] of Object.entries(caseEvents)) {
    const discovery = spec.events.discovery;
    if (id !== chapter && discovery?.source === frame.path && cursor > discovery.index) {
      chapter = id;
      break;
    }
  }
  if (isPreventedCase(save?.aiDossier || flow?.dossier,chapter)) return {chapter,done:['rescue']};
  if (isExpiredCase(save?.aiDossier || flow?.dossier,chapter)) return {chapter,done:['expired']};
  const events = caseEvents[chapter].events, opening = events.open.source;
  const position = sceneOrder(frame.path,chapter,opening);
  const map = nativeInvestigationVisits(chapter,frame.path,flow?.vars?.chosenAreaFlag);
  const inventory = save?.aiBook ?? save?.run?.trial?.book ?? {};
  const done = new Set();
  function mark(key) {
    if (done.has(key)) return;
    done.add(key);
    for (const prior of events[key].requires) mark(prior);
  }
  for (const [key,event] of Object.entries(events)) {
    const same = event.source === frame.path;
    // ChoiceMapArea destinations can be traversed in any order. The current
    // destination still requires the exact command cursor, even with its bit set.
    const passed = same ? cursor > (event.endIndex ?? event.index) :
      (map?.tracks.get(event.source) ?? sceneOrder(event.source,chapter,opening) < position);
    if (!passed) continue;
    if (key.startsWith('book.')) {
      // The cursor can pass a choice without the player taking its evidence.
      // A later version, or the replacement in an atomic remove/obtain pair,
      // supplies positive proof even when the original item was subsequently removed.
      const gains = event.book.filter(b=>b.version>0);
      if (gains.length ? !gains.every(b=>(inventory[b.category]?.[b.id] || 0)>=b.version)
        : !event.book.every(b=>inventory[b.category]?.[b.id]===0)) continue;
    } else if (key==='review' && !same && !map?.tracks.get(event.source)) {
      // Returning to a scene is optional. Its earned items may prove the visit below.
      continue;
    }
    mark(key);
  }
  if(position>=1000 && position<2000){
    for(const key of priorTrialQuestions(chapter,position-1000,inventory.Clue))done.add(key);
  }
  return {chapter,done:[...done],...(map?.visited.length && {visited:map.visited})};
}

function resolveEvent(chapter, name) {
  if (chapter === 'Act01_Chapter01' && ['rescue',rescue.label].includes(name)) return ['rescue',rescue];
  const spec = own(caseEvents,chapter);
  if (!spec) return;
  const events=sceneEvents(spec);
  if (own(events,name)) return [name,events[name]];
  return Object.entries(events).find(([,row])=>row.label === name || row.aliases?.includes(name));
}

function blockedByRescue(dossier,chapter,key,event) {
  if(!isPreventedCase(dossier,chapter)&&!isExpiredCase(dossier,chapter))return false;
  // Earlier introductions and unrelated possessions remain available in the
  // saved chapter. Its discovery, consequences and investigation are cancelled.
  return !key.startsWith('book.') || event.requires.length>0;
}

// These are cross-track cuts in the original, not ordinary chapter outcomes.
// Never infer them from the number of clues, a scene change, or a model tag.
const transitions={
  nextCycle:{from:'Act01_Chapter05',chapter:'Act02_Chapter01',label:'希罗回溯',room:'牢房',matches:hiroRewinds},
  finalTrial:{from:'Act02_Chapter05',chapter:'Act02_Chapter06',label:'大魔女现身',matches:witchAppears},
  epilogue:{from:'Act02_Chapter06',chapter:'Act02_Chapter05',label:'终审结束',room:'审判庭',matches:hearingEnds}
};
function canTransition({progress,dossier,book},key){
  const {chapter,done}=progress;
  if(transitions[key].from!==chapter || progress.divergent)return false;
  const court=courtStatus({progress,dossier});
  if(court.prevented||isExpiredCase(dossier,chapter))return false;
  if(key==='nextCycle')return done.includes('outcome');
  if(!done.includes('debate') || !court.open)return false;
  // A legacy save can have the published pages without their event receipt.
  const sins='book.Trial19.723';
  return key==='epilogue' || done.includes(sins) ||
    caseEvents[chapter].events[sins].book.every(({id,version})=>book?.Clue?.[id]>=version);
}

const narrator=beat=>!beat.speaker || beat.speaker==='旁白';
const indirect=/[?？]|如果|假如|假设|听说|据说|或许|也许|回忆|回想|曾经|梦见|梦中|录像|回放|想象|复述|尚未|还未|还没|没有|没能|并未|未能|失败|取消|阻止|打算|计划|准备|将要|即将|一旦|等到|应该|试图|尝试|是否|要不要|想要|为了|不要|不能|无法|未曾|并不|还要|不曾|假装|推测|提议|讨论/u;
const transitionLeadingRhetorical=/^(?:[^，,]{0,20}(?:好像|似乎|仿佛|并不是|不是|并非)[^，,]{0,20}[，,]\s*)+/u;
function cleanTransitionText(text){
  if(typeof text!=='string')return '';
  const stripped=text.trim().replace(transitionLeadingRhetorical,'').trim();
  if(/^(?:[^。！？!?]*(?:好像|似乎|仿佛|不是|并非))/u.test(stripped) &&
     !stripped.includes('，') && !stripped.includes(','))return '';
  return stripped;
}
function hiroRewinds(beat,trusted=false){
  const {speaker,previous}=beat, text=cleanTransitionText(beat.text);
  if(!text)return false;
  // A close-up can leave Hiro unnamed. Only a complete, affirmative cut to day one counts.
  if(narrator(beat) && /^(?:时间|时光)(?:终于|已经)?(?:退回了|倒回了|回到了|回溯到了?)(?:最初的那一天|最初那天|第一天)[。！!…]*$/u.test(text))return true;
  if(narrator(beat) && trusted && /(?:时间|时光|世界|意识).{0,12}(?:回溯|倒流|退回|重置)|希罗.{0,18}(?:回到|醒在|睁开眼).{0,10}(?:最初|第一天|牢房)/u.test(text))return true;
  if(narrator(beat))return /希罗.{0,15}(?:回溯了|回溯到|回到了?(?:最初|起点|过去|第一天|一切开始))|(?:时间|时光|世界).{0,8}(?:回溯|倒流|重置).{0,25}希罗/u.test(text);
  // 0105Adv11 ends with two lines by Hiro, after the bad-ending branches.
  return actorId(speaker)==='Hiro' && !previous?.player && !previous?.thought && actorId(previous?.speaker)==='Hiro' &&
    /这是【?回溯了】?吗/u.test(previous.text) && /那就得从头开始了/u.test(text);
}
function witchAppears(beat,trusted=false){
  const text=cleanTransitionText(beat.text);
  if(!text || !narrator(beat) || /(?:要|能|会|请|想|必须|去|尝试)召唤|(?:将|要|会|没|未)(?:现身|降临|出现)/u.test(text))return false;
  if(trusted && /(?:大魔女|月代雪).{0,16}(?:召唤|现身|降临|出现|苏醒|觉醒)/u.test(text))return true;
  return /召唤出了?(?:月代雪|大魔女)|(?:大魔女|月代雪).{0,12}(?:被召唤了?出来|现身|降临|出现在.{0,6}审判庭)|大魔女——雪，嫣然一笑/u.test(text);
}
function hearingEnds(beat,trusted=false){
  const text=cleanTransitionText(beat.text);
  if(!text)return false;
  if(narrator(beat) && /我们已经回到了往常的审判庭/u.test(text))return true;
  if(trusted && (narrator(beat) || actorId(beat.speaker)==='Yuki') &&
     /(?:终审|最终审判|最后的审判|终章审判|这场审判).{0,10}(?:结束|落幕|落下帷幕|闭庭|散庭|终结)(?!前|时|之?后)|回到.{0,6}(?:往常|原本|原来)的审判庭/u.test(text))return true;
  return (narrator(beat) || actorId(beat.speaker)==='Yuki') &&
    /(?:终审|最终审判|最后的审判|终章审判)(?:至此|正式|终于|已经|宣告|就此|圆满|，|、|\s){0,5}(?:结束|落幕|闭庭|散庭)(?!前|时|之?后)/u.test(text);
}
function transitionCandidate(state,beat,explicit=[]){
  const key=Object.keys(transitions).find(id=>transitions[id].from===state.progress.chapter);
  if(!key || beat.offstage || indirect.test(beat.text) || !canTransition(state,key))return;
  const trusted=explicit.some(([chap,k])=>k===key && (!chap || chapterId(chap)===transitions[key].chapter));
  if(transitions[key].matches(beat,trusted))return {chapter:transitions[key].chapter,key};
}

function startSecondCycle(state){
  // AI floors have no Adv04 cursor. Apply System_ResetWitchBook's
  // Reset2-1-Adv at the cut, without carrying over anyone's former fate.
  const profile={Alisa:5,AnAn:4,Coco:3,Ema:4,Hanna:5,Hiro:2,Jailer:1,Leia:3,Margo:3,
    Meruru:4,Miria:5,Nanoka:5,Noah:7,Sherry:5,Warden:1};
  const previous=readDossier(state.dossier),dossier=readDossier();
  dossier.player=previous.player;
  dossier.applied_events=previous.applied_events;
  for(const key of ['greeting_player_name','player_identity','identity_reveal','calendarVersion','outingSeed',
    'prevented_cases','expired_cases','prevented_murders','leiaMemory','leiaChildhood']){
    if(Object.hasOwn(previous.globals,key))dossier.globals[key]=previous.globals[key];
  }
  Object.assign(dossier.globals,{playthrough:2,ap:1});
  for(const [id,p] of Object.entries(dossier.prisoners)){
    for(const key of ['affection','affection_known','trust','vigilance','watching_player','bond_overwrite','obsession',
      'gates_cleared','confided_secrets','ritual_anchored','portrait_progress','recent_changes'])
      p[key]=previous.prisoners[id][key];
  }
  return applyBranchBookDeltas(dossier,loungeHandbook({Clue:{'10-1':2}}),
    Object.entries(profile).map(([id,version])=>({category:'Profile',id,version})));
}

// These two announcements are easily missed by the deputy. They only
// acknowledge an audible report or call for a vote, never the vote itself.
function proceduralBeat(key,beat){
  const {speaker,text}=beat;
  if(indirect.test(text) || /等候|等待|稍后|暂缓|没死|别投票|禁止投票/u.test(text))return false;
  if(key==='preVote'){
    if(narrator(beat))return /(?:典狱长|宣布|宣告|开始|进行|进入|完成|结束).{0,20}(?:先行|事前|预先|先).{0,5}投票|(?:先行|事前)投票.{0,6}(?:开始|结束|完成)/u.test(text);
    return actorId(speaker)==='Warden' && /(?:先行|事前|预先|调查之前|搜查之前|调查前|搜查前|先进行|先来|首先|宣布|各位|请|现在|开始).{0,14}(?:投票|表决|票选)/u.test(text);
  }
  if(narrator(beat))return /(?:目击者|蕾雅).{0,20}(?:报告|通报|告知|讲述)|(?:收到|听到|听见|听完|听取了).{0,12}(?:中庭|现场|安安).{0,10}报告/u.test(text);
  return actorId(speaker)==='Leia' && /安安.{0,10}(?:死了|倒在|遇害|没了呼吸)/u.test(text);
}

export function caseCandidate(progress,dossier,args,beat,book={},trusted=false) {
  if (!beat || beat.player || beat.thought || beat.kind!=='speech' || !beat.text || beat.text.startsWith('（')) return;
  const chapter=chapterId(args[0]);
  if(progress.done.includes('epilogue') || chapter==='Act02_Chapter06' && progress.chapter!==chapter)return;
  const catalog=trialCaseClues(chapter);
  let found=chapter && resolveEvent(chapter,args[1]);
  if(chapter && !found) {
    found=Object.entries(caseEvents[chapter].events).find(([key,row])=>key.startsWith('book.') &&
      row.label.split('、').some(s=>s.replace(/^(取得|更新|移除)/u,'').replace(/（v\d+）.*$/u,'')===args[1]) &&
      row.book?.some(d=>d.category==='Clue' && d.version===(book.Clue?.[d.id] || 0)+1) &&
      (row.requires || []).every(id=>progress.chapter===chapter && progress.done.includes(id)));
  }
  if(!found || blockedByRescue(dossier,chapter,...found)) return;
  const [key,row]=found, current=progress.chapter;
  if(chapter==='Act02_Chapter02' && key==='book.Trial03.311' && book.Clue?.['7-11']>0)return;
  if(key.startsWith('book.Trial') && row.book?.some(d=>d.category==='Clue') &&
    (chapter==='Act02_Chapter05' || beat.offstage || progress.executionConfirmed || progress.divergent))return;
  // The fifth case reindexes earlier evidence. A single phrase cannot
  // acquire the whole four-item bundle, especially on a changed branch.
  if(chapter==='Act01_Chapter05' && key==='book.Adv01.7')return;
  const next=chapter.slice(0,-1)+String(Number(chapter.slice(-1))-1);
  const rescued=isPreventedCase(dossier,current) || isExpiredCase(dossier,current) || progress.done.includes('rescue');
  if(chapter!==current && (next!==current || (rescued ? dossier?.globals?.calendarVersion===1 :
    !progress.done.some(k=>k==='outcome' || k==='provisional'))))return;
  const done=chapter===current ? progress.done : [];
  if(done.includes('rescue') && (!key.startsWith('book.') || row.requires.length))return;
  if(key==='open' && !courtStatus({progress:{chapter,done},dossier}).ready)return;
  if(key==='debate' && !courtStatus({progress:{chapter,done},dossier}).open)return;
  const prior=new Set(done);
  if(prior.has(key) || (key==='rescue' && prior.has('discovery')) || !evidencePhaseMatches(key,row,prior) ||
    (row.requires || []).some(id=>!done.includes(id)))return;
  const matches=key==='report' || key==='preVote' ? proceduralBeat(key,beat) :
    caseTextMatches(caseEvents[chapter],key,row,beat.text,beat.speaker,actorNames,catalog,{...beat,done:prior,trusted});
  if(!matches)return;
  if(key.startsWith('book.') && row.book?.some(d=>d.version>0 && book[d.category]?.[d.id]>d.version))return;
  const clues=row.book?.filter(d=>d.category==='Clue') || [];
  if(clues.some(d=>d.version===0 ? !(book.Clue?.[d.id]>0) : (book.Clue?.[d.id] || 0)!==d.version-1))return;
  const confirmOnly=key.startsWith('discovery') && done.includes(key.replace('discovery','sighting'));
  return {chapter,key,...(confirmOnly && {confirmOnly:true}),...(!stillCompatible(row,beat) && {suppressStill:true})};
}

// A missing director tag must not lose an unambiguous, already visible beat.
// Profile revisions, confessions, verdicts and endings are never guessed.
// All candidates share the same opening snapshot: two cues on one beat
// cannot satisfy one another's prerequisites.
const automatic=new Set(['sighting','sighting2','discovery','discovery2','review','call','lounge','announce',
  'investigate','summon','enter','bell','open','debate']);
export function caseCandidatesForBeat(state,beat,explicit=[]) {
  if(beat.player || beat.thought || !beat.text || beat.kind!=='speech' || beat.text.startsWith('（'))return [];
  const {progress,dossier,book}=state;
  const cut=transitionCandidate(state,beat,explicit);
  if(cut)return [cut];
  const {chapter,done}=progress;
  const disclosures=courtStatus(state).open ? trialDisclosures(progress,book,beat) : [];
  const candidates=caseCueCandidates({caseChapter:chapter,caseDone:done,casePrevented:isPreventedCase(dossier,chapter),
    calendarVersion:dossier?.globals?.calendarVersion},
    [{段:1,姓名:beat.speaker || '旁白',原文:beat.text,scene:beat.scene,previous:beat.previous,
      penultimate:beat.penultimate,explicitScene:beat.explicitScene}]);
  const explicitSet=new Set(explicit);
  const requests=[...explicit];
  if(chapter==='Act02_Chapter01' && !done.includes('preVote'))requests.push([chapter,'preVote']);
  if(chapter==='Act02_Chapter03' && !done.includes('report'))requests.push([chapter,'report']);
  for(const candidate of candidates){
    const target=chapterId(candidate.chapter);
    // The next chapter's first discovery can interrupt the preceding
    // trial. Never use a rescue or mere mention to bypass the calendar.
    if(target!==chapter && !(done.includes('provisional') && /^(discovery|sighting)$/u.test(candidate.key) &&
      caseEvents[target]?.events.discovery?.source.startsWith(chapter+'/')))continue;
    const event=caseEvents[target]?.events[candidate.key];
    if(automatic.has(candidate.key) || (candidate.key.startsWith('book.') &&
      event.book?.length && (event.book.every(d=>d.category==='Clue') ||
        event.book.length===1 && ['Map','Note'].includes(event.book[0].category))))requests.push([target,candidate.key]);
  }
  const result=[];
  for(const args of requests){
    const marker=caseCandidate(progress,dossier,args,beat,book,explicitSet.has(args));
    if(!marker || result.some(m=>m.chapter===marker.chapter && m.key===marker.key))continue;
    // A named location in a discovery is not a second acquisition. Both
    // old director tags and automatic hints defer to the same authored beat.
    if(disclosures.length && marker.key.startsWith('book.Trial') &&
        caseEvents[chapter].events[marker.key]?.book?.some(d=>d.category==='Clue'))continue;
    result.push(marker);
  }
  for(const key of disclosures)result.push({chapter,key});
  return result;
}

export function reachCaseEvent(state,{chapter,key,suppressStill}) {
  if(state.progress.done.includes('epilogue'))return state;
  if(own(transitions,key)){
    if(transitions[key].chapter!==chapter || !canTransition(state,key))return state;
    const progress={chapter,done:key==='epilogue'?['epilogue','outcome']:[]};
    return {...state,progress,...(key==='nextCycle' && startSecondCycle(state))};
  }
  const pair=resolveEvent(chapter,key);
  if(!pair || blockedByRescue(state.dossier,chapter,...pair)) return state;
  if(chapter==='Act02_Chapter02' && pair[0]==='book.Trial03.311' && state.book?.Clue?.['7-11']>0)return state;
  if(state.progress.chapter!==chapter && (chapter==='Act02_Chapter06' ||
    state.progress.chapter.slice(0,5)!==chapter.slice(0,5)))return state;
  if(state.dossier?.globals?.calendarVersion===1 && state.progress.chapter!==chapter &&
    (state.progress.done.includes('rescue') || isPreventedCase(state.dossier,state.progress.chapter) || isExpiredCase(state.dossier,state.progress.chapter)))return state;
  const done=state.progress.chapter===chapter ? state.progress.done : [];
  if(done.includes(key) || pair[1].requires.some(k=>!done.includes(k)))return state;
  let {dossier,book}=state;
  const dated=hasStoryTime(state) && dossier?.globals?.calendarVersion===1;
  if(dated && (key==='sighting' || key==='discovery' && !done.includes('sighting')) &&
     !incidentDue(chapter,dossier.globals))return state;
  if(key==='rescue'){
    dossier=readDossier(dossier);
    if(!commitDossierEvent(dossier,'case/'+chapter+'/rescue',[{action:'prevent',options:{caseId:chapter}}]).applied)return state;
    book=filterBranchBook(dossier,book);
  } else if(pair[1].status==='confirmed' && pair[1].subjects?.some(id=>dossier?.prisoners?.[id]?.alive)) {
    dossier=readDossier(dossier);
    const deaths=pair[1].subjects.filter(id=>dossier.prisoners[id]?.alive).map(id=>({action:'confirm_death',id}));
    commitDossierEvent(dossier,'case/'+chapter+'/'+key,deaths);
  }
  if(pair[1].book?.length) {
    ({dossier,book}=applyBranchBookDeltas(dossier,book,pair[1].book));
  }
  const progress={...(chapter===state.progress.chapter && state.progress),chapter,done:[...done,key]};
  if(chapter==='Act01_Chapter05' && key==='announce' && !done.includes('book.Adv01.7') &&
    !isPreventedCase(dossier,'Act01_Chapter04')){
    const sources={'5-15':'4-6','5-16':'4-8','5-17':'4-7','5-18':'4-9'};
    const transfer=caseEvents[chapter].events['book.Adv01.7'].book;
    const owned=transfer.filter(d=>book.Clue?.[sources[d.id]]>0 && !book.Clue[d.id]);
    if(owned.length)({dossier,book}=applyBranchBookDeltas(dossier,book,owned));
    if(transfer.every(d=>book.Clue?.[d.id]>0))progress.done.push('book.Adv01.7');
  }
  if(suppressStill && /^(sighting|discovery)/u.test(key))progress.divergent=true;
  if(key==='rescue' || /^(sighting|discovery)/u.test(key))delete progress.confided;
  const firstCase=chapter==='Act01_Chapter01' && progress.story && ['discovery','summon','outcome'].includes(key);
  if(firstCase)
    progress.story={...progress.story,phase:'case'};
  // Clock cues never grant outings or change a character. A night ends at
  // the bell or the reached conclusion, not when a later event is announced.
  if(dated){
    const time=key==='discovery' || key==='sighting'?{}:hearingClock(chapter,key,dossier.globals,state.storyTimeVersion);
    if(time)dossier={...dossier,globals:{...dossier.globals,...time,ap:0}};
  }else if(firstCase){
    const period=({discovery:'清晨',summon:'傍晚',outcome:'深夜'})[key];
    dossier={...dossier,globals:{...dossier.globals,day:5,period,ap:0}};
  }else if(chapter==='Act01_Chapter02' && key==='outcome' && dossier?.globals?.calendarVersion===1){
    dossier={...dossier,globals:{...dossier.globals,period:'深夜',ap:0}};
  }
  return {...state,progress,dossier,book};
}

export function caseEventStage({chapter,key}) {
  if(own(transitions,key)?.chapter===chapter)return transitions[key];
  return resolveEvent(chapter,key)?.[1];
}

// A few native conclusions publish their profile versions on entry to the next
// chapter. A branch from the disposition line already knows those two facts.
export function nativeCaseHandoff(save,baseline) {
  const progress=openingCaseProgress(save,baseline);
  let dossier=save?.aiDossier ?? save?.run?.flow?.dossier;
  if(!save?.aiFloor && save?.run?.ritualKnown===true && dossier)
    dossier={...dossier,globals:{...dossier.globals,ritualKnown:true}};
  const book=save?.aiBook ?? save?.run?.trial?.book ?? {};
  const outcome=caseEvents[progress.chapter]?.events.outcome;
  if(!save?.aiFloor && outcome?.bookSource && progress.done.includes('outcome')){
    const deltas=outcome.book.filter(d=>(book[d.category]?.[d.id] || 0)<d.version);
    if(deltas.length)return {progress,...applyBranchBookDeltas(readDossier(dossier),book,deltas)};
  }
  return {progress,dossier,book};
}
