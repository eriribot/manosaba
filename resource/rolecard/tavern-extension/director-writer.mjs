// 主笔舞台状态投影、楼层基线打包与各阶段提示词拼装（日常、调查、庭审、结案与特别羁绊）。
import {actorId,actorNames,caseDirectionGuide,caseProgressLabel,courtChapter,eventReceipt,playerEventGuide,playerStatRules,portraitFaceLabels,progressAddress,readPlacements,reenactments,relationshipEventGuide,trialCaseClues,trialCaseName,visibleDirection} from './manosaba-ai-protocol.js';
import {handbookSwitches} from './manosaba-handbook.js';
import {verdictMap,bondMap} from './manosaba-verdict-map.js';
import {publicPlayer,playerSummary} from './player-state.mjs';
import {cellContacts,privateGrounds,sanitizeLoreState} from './director-lore.mjs';
import {nextDisclosure} from './manosaba-trial-disclosures.js';
import {trialQuestionGuide,trialQuestionNumber} from './manosaba-trial-questions.js';
import {storyClock,dateLabel,incidentClock} from './manosaba-story-time.js';
import {advGuide,advWindow,handoffChapter,legalAdvTargets,timelineCeiling,verdictExit,soloSlot,continuesScene} from './manosaba-adv-flow.js';

const writerRules = [
  '你是《魔裁百破》（《魔法少女的魔女审判》同人互动舞台）的剧情叙述者。玩家决定男主的身份、言行与推理方向，严禁替男主抢说决定性台词或代做推理裁决。',
  '文风铁律：',
  '1. 双模态硬切——日常、搜查与情绪暗涌时，主旁白用冷硬克制的短句白描（克制感叹号，以听觉异响、光暗反差和躯体生理反应传达压迫，拒绝抒情散文与“不是A而是B”腔，不反复复读立绘可见的发色衣着）；一旦进入审判庭集中辩论与质证，大幅压缩旁白至近乎为零，交由密集短促的群像发言、必要时的简短心声与【关键命题】推进，将追问与推理主导权留给男主。',
  '2. 群像声线极化——严守世界书各角色档案中规定的自称、称谓梯度、句长、标点习惯与笔谈/独白格式（如安安素描本极短句、玛格克制反问、汉娜中文大小姐腔、艾玛日常小笨蛋与庭审咬牙反差），绝不让不同少女共用同一套工整书面语。',
  '3. 原著场景与逻辑红线——严格沿用监牢的哥特洋馆、三层公开空间真表与圆形审判庭设定，绝不凭空捏造书记员、证人席小屏幕、现代律政庭审词令或未出现过的证物。证人只能替自己亲眼见过的事作证；质疑须落在具体发言或物理矛盾上；到需要玩家翻开魔女图鉴出示证物的关口先清晰提问留白，待证物出示后再让证人辨认细节、逐步推翻对应证言，切忌零铺垫跳步认罪。',
];
export const writerPrompt=writerRules.join('\n');
const [writerRole,,,voiceGuide]=writerRules;

// Shared standing system direction for both single-API and dual-API writers.
// Keep natural story reasoning in the writer's head; no defensive manual or CoT tags.
const writerDirection='【剧情衔接】玩家决定自己想做什么，世界里的其他人也有各自的打算。时间流逝时，想想她们此刻在哪里，在意什么，谁会采取行动。有人愿意等待，有人会主动寻找男主，也有人会因为另一位少女的出现而改变主意。'+
  '当玩家选择等待、休息或度过数日，让时间自然流逝。若途中发生值得男主回应的事情，就在那一刻停下来。收笔时，以故事实际抵达的时间和场景为准。推演留在心里，末行进度以实际演到的位置为准。';
const soloStyle='男主的选择和推理由玩家做。让每个人带着自己的口吻和目的开口。';

function short(value, max = 150) { return typeof value === 'string' ? value.trim().slice(0,max) : ''; }
// Preserve revision numbers at the pinned beat, including swipes with no
// live variable mirror. Never infer an upgrade from a bare inventory ID.
export function ownedVersions(view){
  const versions=view?.clueVersions || view?.stat_data?.manosaba?.trial_state?.evidence_unlocked;
  return Object.fromEntries((view?.ownedClues || []).map(id=>[id,versions?.[id] || 1]));
}
function stageSetting(view,receipt=false) {
  const result = {};
  const scene = short(view?.background), music = short(view?.music);
  if (scene) result.scene = scene;
  if (music) result.music = music;
  if (view?.playthrough===1 || view?.playthrough===2) result.playthrough=view.playthrough;
  if(courtChapter(view?.courtChapter))result.courtChapter=view.courtChapter;
  if(courtChapter(view?.caseChapter)) {
    result.caseChapter=view.caseChapter;
    if(view.casePhase)result.casePhase=short(view.casePhase,10);
    if(receipt && ['日常','查证','庭审'].includes(view.caseMode))result.caseMode=view.caseMode;
    if(receipt && view.companionRoute)result.companionRoute=true;
    if(receipt && courtChapter(view.jumpTarget) && view.skipDraft){
      result.jumpTarget=view.jumpTarget;
      result.skipDraft=short(view.skipDraft,280);
    }
    if(typeof view.caseCanOpen==='boolean')result.caseCanOpen=view.caseCanOpen;
    if(Array.isArray(view.caseDone))result.caseDone=view.caseDone.filter(k=>typeof k==='string' && /^[a-zA-Z0-9.]{1,64}$/u.test(k)).slice(-128);
    if(view.casePrevented)result.casePrevented=true;
    if(receipt && view.caseDivergent)result.caseDivergent=true;
    if(view.calendarVersion===1)result.calendarVersion=1;
    if(receipt && view.calendarVersion===1 && view.calendarHint)result.calendarHint=short(view.calendarHint,300);
    if(view.noahRescued)result.noahRescued=true;
  }
  if(Array.isArray(view?.ownedClues))result.ownedClues=view.ownedClues.filter(id=>typeof id==='string' && /^\d+-\d+$/u.test(id)).slice(0,160);
  const activeCase=trialCaseName(view?.trialCase) || (view?.stageMode==='审判庭' && trialCaseName(view?.courtChapter));
  if(activeCase){
    result.trialCase=activeCase;
    if(!receipt && view?.stageMode==='审判庭')result.可用证物=Object.entries(trialCaseClues(activeCase,ownedVersions(view))).filter(([,id])=>!result.ownedClues || result.ownedClues.includes(id)).map(([name])=>name);
  }
  if(typeof view?.playerIdentity==='string'){
    if(receipt)result.playerIdentity=short(view.playerIdentity,60);
    else result.主角公开身份=short(view.playerIdentity,60) || '???';
  }
  if (Array.isArray(view?.cast)) result.cast = view.cast.slice(0,16).map(v => short(v,60)).filter(Boolean);
  return Object.assign(result,visibleDirection(view,receipt));
}

export function publicSetting(view) {
  const result=stageSetting(view);
  if(view?.calendarVersion===1){
    delete result.caseDone;
    delete result.casePrevented;
    delete result.noahRescued;
  }
  if (result.reenact) {
    delete result.cast;
    delete result.placements;
    delete result.shot;
    const {chapter,shot,black}=result.reenact, total=reenactments[chapter].shots.length;
    result.当前再演=chapter+'，第'+shot+'镜，共'+total+'镜。'+(black?'画面已收黑，可以继续讲述。':'画面正在保持。')+
      (shot===total?(chapter==='一周目第一章'?'蕾雅谢幕、进入投票用 再演|谢幕。继续盘问用 再演|收镜。':'这一段讲完后用 再演|收镜 回席。'):'正文转入下一幕时用 再演|下一镜。');
  } else if (result.shot?.panel && result.shot.subject) {
    const {under,subject,panel}=result.shot;
    result.当前分镜=(under?'下层是'+under.subject+'的'+under.panel+'，':'')+'当前窗是'+subject+'的'+panel+'。';
  }
  return result;
}

// Normalize the beat's public MVU fields once. Receipts keep their old, flat
// format so re-rolls can use the pinned parent even with no helper installed.
function sceneView(view) {
  const snapshot=view?.stat_data?.manosaba;
  if(!snapshot)return view;
  const {chapter_manager:chapter,trial_state:trial}=snapshot;
  const id=courtChapter('Act0'+chapter?.playthrough+'_Chapter0'+chapter?.chapter);
  if(!id || !trial || ![trial.prevented,trial.open,trial.can_open,trial.debating].every(v=>typeof v==='boolean') ||
    (view.caseChapter && view.caseChapter!==id) ||
    (trial.active_case && trial.active_case!==id) ||
    (snapshot.nodeId!=null && snapshot.nodeId!==view.nodeId) ||
    (snapshot.caseBeat!=null && snapshot.caseBeat!==view.caseBeat))return view;
  const closed=chapter.phase==='裁决尾声';
  const open=Boolean(trial.open && !trial.prevented && !closed);
  const phase=trial.prevented?'日常':closed?'裁决尾声':open?'审判':trial.can_open?'候庭':
    ['日常','目击','召集','搜查','候庭'].includes(chapter.phase)?chapter.phase:'日常';
  const mode=open?'庭审':phase==='裁决尾声'?(view.caseDone?.includes('outcome')?'日常':'庭审'):
    phase==='日常'?'日常':'查证';
  return {...view,playthrough:chapter.playthrough,caseChapter:id,casePhase:phase,caseMode:mode,
    caseCanOpen:phase==='候庭' && Boolean(trial.can_open),casePrevented:Boolean(trial.prevented),
    caseDebateActive:open && Boolean(trial.debating),
    ownedClues:Object.entries(trial.evidence_unlocked || {}).filter(([,v])=>v>0).map(([key])=>key)};
}

export function scenePhase(view) {
  const done=Array.isArray(view?.caseDone)?view.caseDone:[];
  if(view?.casePrevented || done.includes('rescue') || done.includes('outcome'))return '日常';
  if(view?.casePhase==='裁决尾声' || done.some(k=>['verdict','provisional'].includes(k)))return '裁决尾声';
  const open=view?.casePhase ? view.casePhase==='审判' :
    Array.isArray(view?.caseDone) ? done.includes('open') : view?.stageMode==='审判庭';
  if(open){
    if(visibleDirection(view).reenact)return '再演';
    return (view.caseDebateActive ?? done.includes('debate'))?'审问':'审判';
  }
  if(view?.caseCanOpen || done.includes('summon'))return '候庭';
  if(['日常','目击','召集','搜查','候庭'].includes(view?.casePhase))return view.casePhase;
  if(done.includes('investigate'))return '搜查';
  return done.some(k=>['discovery','call','announce','enter','bell'].includes(k))?'召集':'日常';
}

export function floorBaseline(view) {
  view=sceneView(view);
  const result=stageSetting(view,true);
  const time=openingTime(view);
  if(time)result.calendarTime=time;
  if(view?.reviewSlot===1&&time&&result.caseMode==='日常')result.reviewSlot=1;
  const changes=writerEffects(view);
  if(changes)result.caseEffects=changes;
  if(result.caseMode==='查证' && result.casePhase==='搜查')result.investigationVersion=3;
  if(result.caseChapter && (result.casePhase==='审判' || result.caseMode==='庭审')){
    result.trialVersion=1;
    result.hearingRevision=1;
    if(result.caseChapter==='Act01_Chapter01' && ['upstairs','absent','missing','table'].includes(view.appleCustody))
      result.appleCustody=view.appleCustody;
    if(view.courtReadLimit?.nodeId && view.courtReadLimit.nodeId===view.nodeId &&
        view.courtReadLimit.beat===view.caseBeat)result.courtReadLimit={...view.courtReadLimit};
    const upgrades=Object.entries(ownedVersions(view)).filter(([id,v])=>result.ownedClues?.includes(id) && Number.isInteger(v) && v>1);
    if(upgrades.length)result.clueVersions=Object.fromEntries(upgrades);
  }
  // Mark a newly pinned chapter, never a bare handbook projection.
  // Swipes reuse the original receipt without upgrading it.
  if(result.caseChapter || view?.firstChapterStart===true){
    result.bondVersion=1;
    result.socialVersion=1;
    result.relationshipVersion=1;
    result.pageVersion=1;
  }
  if(Number.isSafeInteger(view?.bondParentBeat) && view.bondParentBeat>=0 && view.bondParentBeat===view.caseBeat)
    result.bondParentBeat=view.bondParentBeat;
  if(view?.firstChapterStart===true)result.firstChapterStart=true;
  if(view?.verdictHandoff===true && result.caseDone?.includes('outcome') && (originalVerdict(result.caseChapter) || verdictExit(view)))
    result.verdictHandoff=true;
  if(view?.advVersion===1 && result.caseChapter){
    result.advVersion=1;
    if(view.scriptedDay)result.scriptedDay=true;
    if(view.advHandoff && result.verdictHandoff)result.advHandoff=true;
    if(Array.isArray(view.advSeen))result.advSeen=view.advSeen.filter(k=>typeof k==='string' && /^\d{4}$/u.test(k)).slice(-40);
  }
  if(view?.memoryHandoff && courtMemoryGuide(view))result.memoryHandoff=view.memoryHandoff;
  if(view?.handbook)result.handbook=handbookSwitches(view.handbook);
  const lore=sanitizeLoreState(view?.loreState);
  if(lore)result.loreState=lore;
  const playerState=publicPlayer(view?.stat_data?.manosaba?.player);
  if(playerState)result.playerState=playerState;
  if(courtChapter(view?.caseStill?.chapter) && typeof view.caseStill.key==='string' && /^[\w.]{1,64}$/u.test(view.caseStill.key))
    result.caseStill={chapter:view.caseStill.chapter,key:view.caseStill.key};
  if(typeof view?.caseDebateActive==='boolean')result.caseDebateActive=view.caseDebateActive;
  if (result.stageMode==='审判庭') {
    if (short(view.dayScene,40)) result.dayScene=short(view.dayScene,40);
    if (Array.isArray(view.dayPlacements)) result.dayPlacements=readPlacements(view.dayPlacements);
    const time=view.reenact?.storyTime;
    if (result.reenact && !result.reenact.black && Number.isFinite(time) && time>=0 && time<=86400) result.reenact.storyTime=time;
  }
  return result;
}

const writerScene={
  日常:'写监牢的日常和人物关系，短白描，靠异响、光暗和动作传达情绪。计划、传闻和回忆保持原有语气。',
  目击:'刚刚目击异常，尚未确认生死。先写现场反应和实际核实，保留未解之处。',
  召集:'写清谁发现了什么、广播实际通知了谁。把预告、转述和当场行动分清，保留未知细节。',
  搜查:'聚焦现场行动、观察和人物反应。写清谁在何处实际取得或更新了哪件物品，别把猜想写成事实。',
  候庭:'区分抵达、预告和主持人当场宣布开庭。正式宣布后再转入短促的群像发言，别替玩家推理。',
  审判:'留在圆形审判庭。开庭宣告和开始质证由舞台负责，等玩家启动审问再展开证言。',
  审问:'按一轮一个争点写短对白。每人只掌握本人亲历与当庭已公开的线索，绝不引用未出示证物。接到追问或反驳，从被质疑者对原话的直接回应写起，按自身性格、隐瞒动机及对男主的信任好感做出差异化反应（可据理自辩、转移焦点、承认局部小事以掩盖更大秘密，或为保护他人主动揽责；切忌所有人机械抵赖，也切忌无铺垫直接认下整起命案），别复演玩家已经和搭档说过的话。',
  再演:'跟随玩家正在看的镜头，只复盘已确认的事实。收镜回席后再继续核对证言。',
  裁决尾声:'按已公布的结果写当事人的反应和去向，保留仍然未知的事实。不要重开本案。',
};

export function bondTrack(cue){
  if(cue==='rehearsal')return bondMap.Leia;
  const id=typeof cue==='string' && /^memory\.([A-Za-z]+)$/u.exec(cue)?.[1];
  if(id && id!=='Leia' && Object.hasOwn(bondMap,id))return bondMap[id];
}

// Redirect the prompt only for a validated player command. The compiler
// independently resolves the command again from the pinned parent snapshot.
function openingTime(view){
  if(view?.firstChapterStart)return {day:1,period:'午后'};
  if(view?.calendarVersion!==1)return;
  return storyClock(view.calendarCheckpoint ?? view.calendarTime);
}

export function requestScene(view){
  let start=requestOpening(view);
  const parent=openingTime(view);
  // Time the first line the author is to write, after any local performance.
  // Never overwrite the pinned parent's clock with the projected destination.
  let time=parent;
  if(start?.morning && view.caseDone?.includes('outcome') && start.caseChapter===start.morning.chapter)
    time=storyClock({day:start.morning.day,period:'清晨',...(start.advVisit && {startDay:start.morning.day})});
  else if(start?.skipConfirmed)
    time=incidentClock(start.caseChapter,parent,view.caseChapter);
  else if(parent && start?.deductionContext && parent.period!=='凌晨')
    time={day:parent.day,period:'深夜'};
  if(time || start?.calendarTime)start={...start,calendarTime:time};
  if(!start?.originalCue)return start;
  // An old private visit never becomes a map booking on a retry. Project only
  // the room after the local return, without altering the saved opening.
  const track=bondTrack(start.originalCue);
  if(!track || scenePhase(start)!=='日常' || start.skipConfirmed ||
      start.deductionContext || start.investigationContext || start.testimonyContext || start.caseDone?.includes('outcome') ||
      (start.morning && (!view.caseDone?.includes('outcome') || start.morning.wake || start.morning.room!==track.room)))
    return {...start,originalCue:undefined};
  return {...start,stageMode:'日常',scene:track.room,background:track.room,cast:[track.name],
    chapterContext:{focus:'',cue:''},calendarHint:'',placements:[],shot:undefined,choices:[],
    speaker:'',text:'',music:start.morning?'清晨相伴':'日常'};
}
function requestOpening(view){
  const reached=sceneView(view);
  // The departing cast is the final camera shot of the lounge, not the
  // people in the player's cell. Keep the native receipt untouched.
  if(reached?.chapterContext?.focus==='Adv06' && reached.caseChapter==='Act01_Chapter01' &&
      !reached.originalCue && !reached.morning &&
      !reached.skipConfirmed && scenePhase(reached)==='日常'){
    const place=reached.background || reached.scene;
    // Older openings can still carry the cell cue after the player left it.
    if((place==='玄关大厅' || place==='食堂') && !['cellFree','waitDinner','toDinner','sleepToMorning'].includes(reached.chapterContext.variant))
      return {...reached,chapterContext:{focus:'Adv06',variant:'meal',
        cue:'顺着玩家眼前的行动写。正在用餐就接着写餐桌上的交谈。若回0号单间读完狱规，写到读完就停。'}};
    if(place==='牢房' && ['cellFree','waitDinner','toDinner','sleepToMorning'].includes(reached.chapterContext.variant))
      return {...reached,soloReturn:true,cast:[],placements:[],shot:undefined};
    if(place==='牢房' && !reached.cast?.length && !reached.placements?.length)
      return {...reached,soloReturn:true};
    if(place==='会客厅')return {...reached,scene:'牢房',background:'牢房',music:'无',cast:[],placements:[],shot:undefined,
      dayScene:undefined,dayPlacements:[],speaker:'',text:'',choices:[],soloReturn:true};
  }
  // Only the stage can confirm a next-day booking. The parent receipt and
  // the player's MVU remain pinned to the evening until a morning line plays.
  const next=reached?.morning;
  if(next && reached.caseDone?.includes('outcome') && courtChapter(next.chapter)){
    const meeting=next.wake && next.chapter==='Act01_Chapter03';
    const cue=meeting?'早餐后，大家在会客厅谈到越狱，意见不一。梅露露提议野餐。让这段交谈自然告一段落。':
      next.wake?'写牢门开启、早晨开始，留给玩家选择去处。':'只写玩家已选的这次活动，地点是'+next.room+'。';
    return {...reached,caseChapter:next.chapter,caseMode:'日常',casePhase:'日常',casePrevented:false,caseDone:[],
      caseCanOpen:false,caseDebateActive:false,ownedClues:[],chapterContext:{focus:'',cue},stat_data:undefined,
      playerState:publicPlayer(reached.stat_data?.manosaba?.player) || reached.playerState,
      calendarHint:'第'+next.day+'天清晨。舞台先演出起床。',companionRoute:false,trialCase:undefined,
      stageMode:'日常',scene:'牢房',background:'牢房',music:'无',cast:[],placements:[],shot:undefined,choices:[],
      reenact:undefined,caseStill:undefined,speaker:'',text:''};
  }
  // A reroll also carries the daily brief from before the jump. Only the
  // request moves to the incident. Keep the saved opening for replay.
  if(reached?.skipConfirmed && courtChapter(reached.jumpTarget))return {...reached,
    caseChapter:reached.jumpTarget,caseMode:'日常',casePhase:'日常',casePrevented:false,caseDone:[],
    caseCanOpen:false,caseDebateActive:false,ownedClues:[],chapterContext:undefined,calendarHint:'',companionRoute:false,
    stat_data:undefined,playerState:publicPlayer(reached.stat_data?.manosaba?.player) || reached.playerState,
    cast:[],placements:[],shot:undefined,choices:[],speaker:'',text:'',
    trialCase:undefined,stageMode:'日常',reenact:undefined,caseStill:undefined};
  // The last visible room and the end of the hearing are independent.
  // Old receipts keep their original dismissal cut.
  const exit=verdictExit(reached);
  if(exit || (reached?.deductionContext || reached?.caseDone?.includes('outcome')) &&
      /^Act0[12]_Chapter0[123]$/u.test(reached.caseChapter)){
    const leaving=exit || reached.deductionContext || reached.stageMode==='审判庭';
    const room=exit?.room || '会客厅';
    return {...reached,casePhase:'日常',caseMode:'日常',caseCanOpen:false,caseDebateActive:false,
      stageMode:'日常',trialCase:undefined,reenact:undefined,caseStill:undefined,stat_data:undefined,
      ...(leaving && {scene:room,background:room,cast:[],placements:[],music:'无',shot:undefined,speaker:'',text:'',choices:[]}),
      chapterContext:{focus:'',cue:exit?'审判已结束，人还在'+room+'。留在现场接话，不再开庭，不自行换场、过夜或揭晓后续。':
        '已经散庭。留在'+(openingTime(reached)?.period==='凌晨'?'凌晨':'当晚')+'，接住玩家的行动，写在场的人怎么收拾东西、道别或陪伴彼此。让这件小事落定，不用追问下一步。'}};
  }
  if(reached?.companionRoute)return {...reached,casePrevented:true,casePhase:'日常',caseMode:'日常'};
  // Only the two requests get this phase. The parent MVU stays at the opening.
  if(reached?.startQuestioning && scenePhase(reached)==='审判' &&
      reached.caseDone?.includes('open') && !reached.caseDone.includes('debate'))
    return {...reached,caseDebateActive:true};
  return reached;
}

// The requested stop is the first public beat, never the perpetrator or a
// trial solution. Names are supplied only after the explicit confirmation.
const jumpBrief={
  Act01_Chapter01:'在地下过道的4号牢房门口发现诺亚。先写亲眼看见她仰躺在白漆中，一动不动。另起一段，写在场的人如何确认她已死亡。写到等候集合广播就停，搜查留给玩家。',
  Act01_Chapter02:'会合与热气球计划只作回顾，写到惩罚室发现米莉亚、确认遇害、安安发现手机、艾玛拾起，听到集合广播。',
  Act01_Chapter03:'抵达招待所火场，发现汉娜的遗体，听到集合广播。',
  Act01_Chapter04:'先写广播召集大家到审判庭，另起一段写发现亚里沙的遗体，等待宣布调查安排。',
  Act01_Chapter05:'在审判庭发现奈叶香的遗体，等待宣布调查安排。',
  Act02_Chapter01:'在牢房里发现梅露露的遗体，听到集合广播。',
  Act02_Chapter02:'在中庭发现可可的遗体，听到集合广播。',
  Act02_Chapter03:'从画室看见安安倒在中庭，只写目击，未确认生死，等候报告与集合。',
  Act02_Chapter04:'先在电梯发现艾玛的遗体，另起一段再在电梯井入口发现蕾雅的遗体，等候集合。',
  Act02_Chapter05:'提出审判请求，在得到批准时停下。',
};
const hearingExchange='围绕本局一个争点，让多名在场证人用短句接话。有人说出亲历的时间、地点、动作或物品，另一人按各自立场、性格及与男主的关系补充、回护或质疑其中的细节。分清亲历、隐瞒与猜测，留出几处可以对照原话或现有证物追问的分歧。';
export const hearingScale='完整一轮可参考10～26句，其中约3～9个细节值得追问。按实际争点收束，短回应可以更短，不凑数。';
export const highlightRule='黄线集中在少数有实质内容的证言，可分布在多名证人的不同发言里。每句最多一个核心词字段，同句有多个独立疑点时写 核心词=词甲／词乙，最多3个。每个词须是原句中仅出现一次的连续原文，2至16字，互不重叠。提问、感叹、附和、重复和空话留白。';
export const originalVerdict=chapter=>[verdictMap.Leia,verdictMap.AnAn].find(track=>track.chapter===chapter);
export const localPlayback='舞台在本地直接播放原著台词、原声和 CG。';
// Both roles get the same order. Omit titles, script IDs and dialogue: a
// reference to an insert never makes its private narration public testimony.
export function trackGuide(track){
  let shot=0;
  const steps=track.segments.map(({label,stills,timelines=[]})=>{
    // A timeline's file name includes the original trial and chapter. The
    // prompt only needs its place within this private sequence.
    const refs=[...stills,...timelines.map(()=> '再演第'+(++shot)+'镜')];
    return label+(refs.length?'['+refs.join('、')+']':'');
  });
  if(track.phone)steps.unshift('手机确认['+track.phone+']');
  const silent=track.segments.every(s=>s.voices===0)?'本段没有人声。':'';
  return '【本地演出映射】'+steps.join(' → ')+'。'+silent+'编号仅供参考，不输出 CG 指令，不复述或重排这段演出。';
}
export function postVerdictGuide(view,track){
  // An outcome persists for the whole evening. Only its own floor hands
  // the next request this map. Earlier recordings can have shorter cuts.
  if(!track || view.verdictHandoff!==true || !view.caseDone?.includes('outcome') || view.casePrevented ||
      view.morning || view.skipConfirmed || view.originalCue || view.deductionContext)return;
  if(view.appending)return;
  const room=verdictExit(view)?.room || '会客厅';
  return '刚刚散庭，从'+room+'的'+(view.calendarTime?.period==='凌晨'?'凌晨':'当晚')+'接戏。以下是原作顺序，仅回顾已演出的部分，角色只知道自己在场时的见闻。\n'+trackGuide(track);
}
// The survivor map and the trial share pages, never the survivor's reward.
export function courtMemoryGuide(view){
  if(!view || view.casePrevented || view.morning || view.skipConfirmed || view.originalCue ||
      view.investigationContext || view.testimonyContext)return;
  const deduction=view.deductionContext && view.caseChapter==='Act01_Chapter03';
  if(!deduction && !view.caseDone?.includes('outcome'))return;
  const id=deduction?'Sherry':view.memoryHandoff;
  if(!['Sherry','Margo','Nanoka','Noah','Hanna','Meruru'].includes(id))return;
  const track=bondMap[id];
  if(track.chapter!==view.caseChapter)return;
  const timing=id==='Noah'?'按下手机之前':id==='Meruru'?'抵达火窑时':'按下手机之后';
  const segments=id==='Sherry'?[...track.segments,...verdictMap.SherryPromise.segments]:track.segments;
  return timing+'的往事已由舞台播放。接着眼前的场景写，旁人不知道回忆内容。不要复述、补配音或解锁秘密。\n'+
    trackGuide({segments});
}
export const bondGrowthGuide='由主笔根据正文判断男主的五维是否成长。只看他在本楼当下实际做了什么、锻炼了哪项能力。'+
  '赴约、观看她的回忆、她本人的经历和好感解锁本身都不构成成长。没有充分依据时五维不变。'+playerStatRules+
  '只允许 stat。每项写成 JSON 对象，action 为 "stat"，stat 为能力名，amount 为整数，text 简述本楼对应的实际行动。';
export function bondGuide(track,directing){
  const pages=track.segments.reduce((n,s)=>n+s.pages,0);
  const voices=track.segments.reduce((n,s)=>n+s.voices,0);
  const hasStill=track.segments.some(s=>s.stills.length);
  const animated=track.segments.some(s=>s.timelines?.length);
  const rehearsal=track===bondMap.Leia;
  const media=(animated?'原作动态再演与':hasStill?'原作 CG 与':'原作')+
    (voices?'文本，含 '+voices+' 条原声':rehearsal?'无配音旁白':'无配音文本');
  const action=track.name+'本人回应陪伴、'+(rehearsal?'继续排练':'做完约好的事');
  const continuation=directing?
    '原作演出和返场已由舞台处理。只排'+action+'的当下原文。保持'+track.room+'的镜头，不重排转场或配乐。保留正文里的每段旁白、男主和她的台词，段号从续写第一行算起。':
    '\n【已演过的引子】'+track.lead+(track===bondMap.AnAn?'她写下'+track.start:'她说「'+track.start+'」')+
    '\n【回忆提要，供主笔理解她的心情】'+track.summary+'男主只知道他在现场听见、看见和此前已知的事，不能读到她的回忆。'+
    '\n【已回到'+track.room+'】'+(track===bondMap.AnAn?'她刚写完'+track.returnCue:'她刚说完「'+track.returnCue+'」')+
    '\n【正文从下一句开始】用紧接上句的一个动作或回应起笔，让'+action+'。'+track.follow+
    '至少一行由她本人署名。'+(track===bondMap.AnAn?'用素描本笔谈，字句放进『』。':'')+
    '不要重写赴约、返场台词或另起一场。让她用一个动作或一句陈述收尾。';
  return '【特别羁绊】玩家已在地图选择「！'+track.label+'」。正文前，舞台在本地播完 '+pages+' 页'+media+'，画面已切回'+track.room+'。'+
    continuation+
    '让这次'+(rehearsal?'排练':'相处')+'自然收束，不向玩家提问，不等答复，不加选项。不复述秘密，不重演回忆，不写解锁指令。好感、秘密锁、行动点和日程由舞台处理。\n'+trackGuide(track);
}
const singleTestimony='每句用 辩论|角色全名|短台词。值得追问的证言写 辩论|角色全名|核心词=原句片段|短证言。'+highlightRule+
  '\n格式示例，人物和事实只作示意。\n辩论|橘雪莉|你当时在哪儿？\n辩论|远野汉娜|核心词=九点半／站在门外|九点半我还站在门外！\n辩论|紫藤亚里沙|你听清楚了？\n辩论|冰上梅露露|核心词=两次铃声|我只听见了两次铃声……';
function currentIssue(view,dual){
  if(view.caseDivergent || view.casePrevented || view.testimonyContext || view.deductionContext ||
     view.appending || view.reenact || view.investigationContext)return '';
  const chapter=view.caseChapter,done=view.caseDone || [];
  if(!done.includes('open') || done.some(k=>['confession','verdict','outcome','provisional','rescue'].includes(k)))return '';
  const reached=view.startQuestioning ? [...done,'debate'] : done;
  const clues=ownedVersions(view),reveal=nextDisclosure(chapter,reached,clues);
  const number=trialQuestionNumber(chapter,reached,clues);
  const prefix=dual?'本轮只核对这一处。先回应玩家。现场、证人或证词已被玩家改变就沿用本局事实，不强接原案。':
    '接住男主的追问，围绕本局已有的证词展开这一处争点。';
  if(reveal && reveal.number<number){
    return prefix+'由亲历者在当庭对白里说清这件事，保留关键细节。'+reveal.fact+
      '说到这里停下。舞台将据此'+reveal.label+'，不用写手册指令，不提前出题。';
  }
  if(Number.isFinite(number))return prefix+trialQuestionGuide(chapter,reached,clues);
  if(chapter==='Act02_Chapter05' && done.includes('book.Trial19.723'))
    return '玩家已推进至召唤成功时，单独用旁白写希罗召唤出了大魔女。下一段由月代雪宣布正式开庭。';
  if(chapter==='Act02_Chapter06' && (done.includes('proof.Trial07.605') || !clues['10-7']))
    return '只有终审确实结束，才由月代雪宣布最终审判结束。接回原来的审判庭，往结局续写。';
  return '';
}

function firstTestimony(view,dual) {
  const chapter=trialCaseName(view.caseChapter);
  const items=Object.entries(trialCaseClues(chapter,ownedVersions(view))).filter(([,id])=>view.ownedClues?.includes(id)).map(([name])=>name);
  const issue=currentIssue(view,dual);
  const partner=view.playthrough===2?'二阶堂希罗':'樱羽艾玛';
  return [dual?writerRole+'\n'+voiceGuide:soloStyle,
    '当前进度为'+chapter+'，第一轮审问。开庭及本轮质证开始由本地演出。直接从席间发言写起。',
    (items.length?'本案已取得'+items.join('、'):'本案尚无证物')+'。'+
      (dual?'只用本局仍在场的人和已经公开的线索。证人可以记错，不能把推测补成案情。':'证人可以记岔、犹豫，也可以有意回护别人。让玩家从说法的出入里听出疑点。')+
      partner+'等玩家选了疑点再协助追问。',
    hearingExchange,hearingScale,'每行一句，尽量不超过32字。'+(issue || '争点明确时停在可核对的证言，等玩家选择疑点。'),
    (dual?'全段不写旁白、内心、动作说明、系统提示、玩家台词、菜单、案情总结、指认或裁决。':'这一轮全用在场者的对白演出来，把下一问留给男主。')+'玩家固定为男性主角，使用“他”。',
    dual?'主笔正文只交带署名的台词，每行一位角色，格式为「角色全名：一句短台词」。白字、黄线与镜头交给副导演。':
      '正文只输出一个 <ManosabaPlay>...</ManosabaPlay> 块，标签各占一行。'+singleTestimony
  ].join('\n');
}
// Shared daily scene facts and available progress targets for single- and dual-API writers.
function dailyScene(view,playerText,scene){
  if(view?.caseMode!=='日常' || view.casePhase!=='日常' || view.appending || view.originalCue ||
      (view.morning && !view.advVisit) || view.skipConfirmed || view.caseDone?.includes('outcome'))return;
  const focus=view.chapterContext?.focus;
  const slot=soloSlot(view,playerText);
  const map=Boolean(view.advVisit) || playerText.includes('【导演指令：放风/');
  const active=!focus && (!map || view.advVisit) && scene?.id && ['current','arrival','resume'].includes(scene.kind)?'Adv'+scene.id.slice(-2):'';
  const guide=[];
  if(focus)guide.push('本场 '+focus+'。把关键动作单独写成一行旁白。');
  if(map)guide.push('这次赴约写到活动结束，时间由地图结算。');
  if(active)guide.push((scene.kind==='resume'?'接上文，仍在 ':'到场可接 ')+active+'（'+scene.slot.room+'）。'+(scene.next?'收尾时可以带出'+scene.next.room+'的下一幕。':''));
  if(slot && continuesScene(playerText))guide.push('玩家只要求续写，接着眼前的事演。');
  const next=active && scene.next && {adv:'Adv'+scene.slot.next.slice(-2),room:scene.next.room};
  return {guide:guide.join('\n'),active,slot,room:scene?.slot.room,arrival:!map && scene?.kind==='arrival',next};
}

function formatJumpOptions(targets,tag){
  const items=targets.filter(t=>!t.part && (t.adv || t.kind==='空白时间'));
  if(!items.length)return '';
  return items.map(t=>{
    const code=t.adv?t.adv+'.'+t.kind:t.kind;
    return tag(code)+(t.label?'（'+t.label+'）':'');
  }).join('、');
}

function progressGuide(view,playerText,dailyPlan,scene) {
  const {caseChapter,caseMode,caseDone=[],chapterContext:daily}=view || {};
  if(!daily && !caseChapter && !caseMode)return '';
  const handoff=handoffChapter(scene);
  const chapter=view.advVersion===1 || view.firstChapterStart ? handoff || caseChapter : undefined;
  const tag=(value,at=false)=>(at?'<progress at="段号">':'<progress>')+progressAddress(chapter,value)+'</progress>';
  if(handoff)return tag('Adv'+scene.id.slice(-2)+'.日常');
  const ceil=timelineCeiling(view);
  if(dailyPlan?.slot || dailyPlan?.active){
    const {slot,active,next}=dailyPlan;
    const ceilingHint=slot && ceil && (ceil.maxDay>slot.day || ceil.maxPeriod!==slot.period)
      ? '；若跨越多个时段或多日，按实际抵达写 <progress>转至第N天清晨/午后/傍晚</progress>（本轮最远可推进至'+ceil.label+'，途中有人上门或变故打断就停在当时）。'
      : slot && ceil ? '（本轮最远可推进至'+ceil.label+(ceil.stopPhase==='incident'?'；抵达此时段即停':'')+'）。' : '。';
    const when=slot?'正文已写到第'+slot.day+'天'+slot.period+'才写 <progress>'+slot.transition+'</progress>'+ceilingHint:'';
    if(!active)return when+'自由活动写 '+tag('空白时间');
    const here='本楼演到'+dailyPlan.room+'这场或仍在交谈，写 '+tag(active+'.日常');
    const moved=next?'只有已转场到'+next.room+'才写 '+tag(next.adv+'.日常')+'。':'';
    return when+(dailyPlan.arrival?'若只提议前往、尚未抵达，写 '+tag('空白时间')+'。':'')+moved+here;
  }
  if(ceil?.atCeiling && ceil.stopPhase==='incident' && !daily?.focus && !view?.morning && !view?.skipConfirmed)
    return '当前已抵达本案临界时段（'+ceil.label+'），本轮不再自动跨过此时段。留在当下写 '+tag('空白时间')+'，或按现场自然推进发现与集合。';
  if(view?.morning?.wake && caseChapter==='Act01_Chapter03')return tag('Adv01.日常');
  const focus=daily?.focus;
  if(daily && !focus && !view.deductionContext && !caseDone.includes('outcome'))return tag('空白时间');
  if(focus && /^Adv\d{2}$/u.test(focus)){
    const current=tag(focus+'.日常');
    const openJump=view.calendarVersion===1 && view.advVersion===1;
    const forward=openJump?formatJumpOptions(legalAdvTargets(view),tag):'';
    if(focus==='Adv06'){
      if(daily.variant==='waitDinner')return openJump && forward?'写到17:00通知或推进到后续阶段按实写 '+forward+'。':tag('Adv07.日常');
      if(daily.variant==='sleepToMorning')return openJump && forward?'若直接入睡到次日清晨，或途中被17:00通知/他人打断，按实际位置写 '+forward+'（若正文后半段已进入次晨，可用 '+tag('Adv10.日常',true)+' 标明入晨段号）。':'若直接入睡到明早交接至 '+tag('Adv10.日常')+'，停在17:00通知写 '+tag('Adv07.日常')+'。';
      if(daily.variant==='toDinner')return '已在食堂用餐写 '+tag('Adv08.日常')+'。只到开门或途中写 '+tag('Adv07.日常')+'。';
      if(daily.variant==='cellFree'){
        // Pre-calendar prompts used this tag to identify the unlocked cell.
        if(view.calendarVersion!==1)return tag('Adv06.空白时间');
        return openJump && forward?'仍在单间写 '+current+'。已推进到后续阶段按实写 '+forward+'（正文写到次晨可用 '+tag('Adv10.日常',true)+'）。':current;
      }
      if(openJump && forward && daily.variant!=='meal')
        return '仍在回房日常写 '+current+'；若正文已读完狱规或推进到后续阶段，按实际位置写 '+forward+'。';
      if(view.calendarVersion===1 && daily.variant!=='meal')
        return '等晚餐通知前仍属回房日常，写 '+current+'。读完规定或通话结束仍留在单间。';
      if(daily.variant==='meal')
        return '仍在回房互动写 '+current+'。在第一顿晚餐桌上写 '+tag('Adv08.日常')+'。实际离桌散席才写 '+tag('Adv09.日常')+'。';
      return '仍在回房或阅读时写 '+current+'。男主确实读完规定后写 '+tag('Adv06.空白时间')+'，留在单间。';
    }
    if(focus==='Adv05' && Number.isInteger(daily.loungePart) && daily.loungePart>=1 && daily.loungePart<=5){
      const partTag=n=>tag('Adv05.0'+n+'.日常');
      const n=daily.loungePart,after=n<5?partTag(n+1):tag('Adv06.日常');
      if(n===1)return '亚里沙逃跑、蕾雅拔剑挡住看守，镰刀挥下就写 '+partTag(2)+'，停在这一瞬，留给男主反应。男主已提前化解追击也写第二段。尚未演到就写 '+partTag(1)+'。';
      if(openJump && forward){
        return '仍在会客厅写 '+partTag(n)+(n<5?'，演完本段写 '+after:'')+'。若男主提前离场、散场或正文已推进到后续阶段，直接按实际演到的位置写 '+forward+'。';
      }
      if(daily.loungePhone===2 && n===2)
        return '危机未解写 '+partTag(2)+'。看守带走遗体、可可作呕、蕾雅提醒大家冷静后写 '+partTag(4)+'。手机已核对过。';
      if(n===5 || n>=3 && (daily.loungePhone===2 || /散会|解散|散场|先走|离开|离场|回房|回去|下楼|回.{0,6}(?:单间|牢房)/u.test(playerText))){
        const here=n===5?'男主还在会客厅商议写 '+partTag(5):
          '仍在商议写 '+partTag(n)+'，'+(n===3?'看过图鉴写 '+partTag(4)+'，':'')+'两派已定、男主还在场写 '+partTag(5);
        return '男主已经离开会客厅或众人散场，写 '+tag('Adv06.日常')+'。男主先走也算，不等其他人。'+here+'。';
      }
      return '仍在本场写 '+partTag(n)+'。本段动作已写完就写 '+after+'。只报下一处位置，不演下一段。';
    }
    if(focus==='Adv07' && openJump && forward)
      return '仍在去食堂途中写 '+current+'。已推进到后续阶段按实写 '+forward+'。';
    if(focus==='Adv08' && (['afterDinner','overnight'].includes(daily.variant) || (view?.background || view?.scene)==='玄关大厅'))
      return openJump && forward?'按正文实际位置写 '+forward+'。':tag('Adv09.日常');
    if(focus==='Adv08')return openJump && forward?'仍在用餐写 '+current+'。散席或已入睡按实写 '+forward+'。':'仍在用餐写 '+current+'。实际散席写 '+tag('Adv09.日常')+'。不提前接写后面的事。';
    if(focus==='Adv09')return '仍在今晚写 '+current+'。若男主已经入睡，交接至 '+tag('Adv10.日常')+'，不代写叫早。';
    if(focus==='Adv10'){
      if(['apart','invitation'].includes(daily.variant))return current;
      return '还在交谈写 '+current+'。确实同行、在过道认画并开始商量第一站，写 '+tag('Adv11.日常')+'。';
    }
    if(focus==='Adv11' || daily.variant==='apart')return current;
    if(['tour','tourSafe','tourReleased'].includes(daily.variant) && /^Adv1[2-5]$/u.test(focus))
      return '到场后还在交流写 '+current+'。'+(daily.lastStop===true?'最后一站结束、与同伴告别':'这次走访完成后')+
        '写 '+tag('Adv11.日常')+'。不报其他地点。';
    const follow=/^Adv(?:0[5-7]|19)$/u.test(focus)
      ? 'Adv'+String(Number(focus.slice(3))+1).padStart(2,'0')+'.日常' : focus+'.空白时间';
    return '仍在本场写 '+current+'。本场确实散场才改写 '+tag(follow)+'。只报位置，不写下一场。';
  }
  const phase=scenePhase(view);
  const settled=view.deductionContext || caseDone.includes('outcome');
  const kind=settled?'日常':view.skipConfirmed?'调查':
    caseMode==='庭审' || ['审问','审判','裁决尾声'].includes(phase)?'庭审':
    caseMode==='查证' || ['搜查','目击','召集','候庭'].includes(phase)?'调查':
    view.calendarVersion===1?'空白时间':'日常';
  return tag(caseProgressLabel(caseChapter,kind,settled?['outcome']:caseDone,phase));
}
// Inspect the selected writer format only. Never infer a preset from the
// player's words, a previous reply, or the deputy's connection profile.
function usesMieScene(host){
  const settings=host?.chatCompletionSettings;
  if(!settings || host.mainApi && host.mainApi!=='openai')return false;
  if(/mie[\s_-]*mie|咩咩/iu.test(settings.preset_settings_openai || ''))return true;
  // A renamed copy can retain the two format markers across separate prompts.
  const order=settings.prompt_order?.at?.(-1)?.order;
  if(!Array.isArray(order) || !Array.isArray(settings.prompts))return false;
  const enabled=new Set(order.filter(p=>p?.enabled).map(p=>p.identifier));
  let scene=false,status=false;
  for(const p of settings.prompts){
    if(!enabled.has(p?.identifier) || typeof p.content!=='string')continue;
    scene||=/<story_scene\b/iu.test(p.content);
    status||=/<status\b|status_format_f/iu.test(p.content);
    if(scene && status)return true;
  }
  return false;
}

function mieReceiptGuide(dual,bond){
  return [
    '【舞台结算】',
    (dual?'写完中文主线和本楼已有的平行剧情':'先结束 </ManosabaPlay>')+'，关闭 </story_scene> 后另起一行，放在记忆与状态栏之前。',
    bond?'只提交男主实际获得的 stat，羁绊与人物关系由舞台处理。':
      '好感 affection、信任 trust、五维 stat 与其他有效事件合在同一数组。引文来自主线中文原句，平行剧情不参与结算。',
    eventReceipt+'<status> 只供展示，结算以事件数组为准。',
  ].join('\n');
}

function timeGuide(view){
  const time=storyClock(view?.calendarTime);
  if(!time)return '';
  const {day,period}=time;
  let guide='【舞台时间】第'+day+'天'+period+'，'+dateLabel(day)+'。从此刻接写，不报公元年份。约定、证词和旧表格不能改变现在的时间，只按本楼安排跨时段。';
  if(view.caseChapter==='Act02_Chapter03' && !view.casePrevented && view.caseDone?.includes('announce') &&
      !view.caseDone.includes('summon') && !view.caseDone.includes('outcome'))
    guide+='召集与投票仍在当夜。拘禁结束、看守带人到庭时才进入次日清晨。';
  if(view.caseChapter==='Act02_Chapter02' && !view.casePrevented){
    // Never reveal the plan, a victim or an unreached time check in a daily scene.
    if(view.skipConfirmed)guide+='目击发生在午后、15:00之前。周一早晨只作前情。';
    if(view.handbook?.Rule?.[1]===1 && (view.skipConfirmed || view.caseDone?.includes('book.Adv10.106') ||
      view.caseDone?.includes('discovery')))guide+='狱规写明焚烧炉每周一15:00自动启动。';
  }
  return guide;
}

function writerEffects(view){
  const chapter=view?.caseChapter;
  if(!chapter||!view.caseEffects?.states)return;
  const states=Object.fromEntries(Object.entries(view.caseEffects.states).filter(([id,s])=>
    /^(1-[1-5]|2-[1-4])$/u.test(id)&&id[0]===chapter[4]&&id[2]<=chapter.at(-1)&&['resolved','expired'].includes(s)));
  if(!Object.keys(states).length)return;
  const alive=Array.isArray(view.caseEffects.alive)?view.caseEffects.alive.filter(id=>actorNames.has(id)&&!view.loreState?.characters?.[id]?.fate):[];
  return {states,...(alive.length&&{alive})};
}

export function consequenceGuide(view){
  const effects=writerEffects(view);
  if(!effects||view.originalCue)return '';
  const {states,alive}=effects,parts=[];
  const chapters=status=>Object.keys(states).filter(id=>states[id]===status).map(id=>'第'+id[2]+'章').join('、');
  const saved=chapters('resolved'),missed=chapters('expired');
  if(saved)parts.push('本周目'+saved+'的原案已化解。别让后来的人拿没发生的死讯、处刑或遗物作证，也别补一桩命案顶替。');
  if(alive?.length)parts.push(alive.map(id=>actorNames.get(id)).join('、')+'仍然活着。她们能去哪里、知道什么，以本场亲历为准。');
  if(missed)parts.push('本周目'+missed+'的时机已经过去，不再补演。没有人亲自核实的下落，仍然未知。');
  if(states['1-1']==='resolved'&&view.caseChapter==='Act01_Chapter02'&&!states['1-2'])
    parts.push('安安担心离开这里会失去朋友。她没有经历蕾雅受刑，让她对越狱计划的反应从眼下的关系里生出来。');
  return parts.length?'\n【本局已发生的变化】'+parts.join(''):'';
}

export function visibleWriterContext(view, dual, playerText='',host) {
  const opening=requestScene(view);
  const time=timeGuide(opening);
  if(view?.caseMode==='查证' && view.casePhase==='搜查' && view.investigationBrief){
    return ['【分头搜查 · 本案简报】',
      ...(time?[time]:[]),
      '大家已经分头查完下列地点。以本次核对结果为准，只写一段简短的会合交流。保留事实来源、疑问与不确定性。',
      '男主留在当前地点，其他人可当面或通过手机发回记录。不另设集合地点，不切换场景。',
      '只写 3 至 5 句，总计不超过 180 字。用在场且存活的少女本名加中文冒号说话，旁白单独一行。可由不同人交接，不能让死者发言或让男主代答。',
      '不列举清单，不猜凶手、动机、作案手法和举证组合，不推理定案，不播放集合广播或开庭。舞台负责一次入册。',
      '本楼不给关系、五维或任何数值，不写选项、演出指令、StoryEvent、平行剧情、状态栏与建议。仅输出简报正文。',
      '【本分支可汇报的事实】',view.investigationBrief].join('\n');
  }
  const current=opening?.soloReturn && opening.chapterContext?.focus==='Adv06' &&
      opening.chapterContext.variant!=='toDinner' && cellContacts(playerText).length
    ? {...opening,cellContact:true} : opening;
  // A bare handbook/MVU projection is not an interactive turn.
  const interactive=Boolean(view?.caseChapter || view?.calendarVersion===1 || view?.firstChapterStart || view?.chapterContext ||
    view?.caseMode || view?.casePhase || current?.caseChapter && (view.caseDone || view.startQuestioning || view.testimonyContext || view.deductionContext));
  const bond=bondTrack(current?.originalCue);
  const consequences=consequenceGuide(current);
  const saved=!consequences && !bond && current?.noahRescued && ['Act01_Chapter02','Act01_Chapter03'].includes(current.caseChapter);
  const memory=courtMemoryGuide(current);
  const mie=interactive && !current?.legacySocial && !current?.skipConfirmed && !current?.testimonyContext &&
    !current?.investigationContext && !current?.deductionContext && (!current?.soloReturn || current.cellContact || current.chapterContext?.variant==='toDinner') &&
    !current?.startQuestioning && usesMieScene(host);
  // Apply the same judgement after all scene-specific returns, including
  // the opening cross-examination and the post-verdict conversation.
  const social=interactive && !bond && !current.skipConfirmed && !current.legacySocial &&
    relationshipEventGuide(Object.values(current.relationships?.affection || {}).some(n=>n>=35) ||
      Object.values(current.loreState?.characters || {}).some(p=>p?.affection>=35),true,{
        solo:current.soloReturn && !current.cellContact && current.chapterContext?.variant!=='toDinner',
        axesOnly:current.startQuestioning || current.testimonyContext || current.deductionContext
      });
  const scene=advWindow(current,playerText,true);
  const prompt=writerInstructions(current,dual,bond,interactive,mie,playerText,scene)+(time?'\n'+time:'')+(social?'\n'+social:'')+(memory?'\n'+memory:'')+(saved?
    '\n本局城崎诺亚和莲见蕾雅都活着。先前若有人说诺亚已死或蕾雅受刑，以本局生还事实为准。':consequences);
  const dailyPlan=dailyScene(current,playerText,scene);
  const report=progressGuide(current,playerText,dailyPlan,scene);
  const checked=[writerDirection,prompt,dailyPlan?.guide].filter(Boolean).join('\n\n');
  if(mie){
    return checked+'\n\n'+mieReceiptGuide(dual,bond)+(report?'\n\n【舞台进度】\n在所有预设标签结束后，末行只写一条进度。'+report:'');
  }
  const receipt=social ? '\n【结算输出】'+(dual?'正文和已有选项之后':'</ManosabaPlay> 之后')+'另起一行，汇总以上各项的有效变化。'+eventReceipt : '';
  return checked+receipt+(report?'\n末行只写一条进度，不加解释。'+report:'');
}
function groupOpening(view,phase,playerText){
  if(!['日常','搜查'].includes(phase) || !Array.isArray(view?.cast) || view.soloReturn || view.originalCue || view.appending ||
    view.skipConfirmed || view.testimonyContext || view.deductionContext || view.startQuestioning ||
    view.companionRoute || view.legacySocial || view.caseDone?.includes('outcome'))return false;
  if(/独处|单独|独自|私下|避开|支开|悄悄|耳语|单聊|两人世界|二人世界|我[俩倆]|我们(?:两|俩)|(?:只有|只剩|就)我[和跟与]|我[和跟与][\p{Script=Han}]{1,7}(?:两个人|两人|二人|俩)|只(?:想|打算|是)?(?:和|跟|与|对|找|叫|问|陪|留)|【导演指令：放风\//u.test(playerText))return false;
  return new Set(view.cast.map(actorId).filter(id=>id && id!=='Warden' && id!=='Jailer')).size>1;
}
function writerInstructions(view, dual, bond,interactive,mie,playerText,scene) {
  const phase=scenePhase(view);
  const daily=view?.chapterContext || bond;
  const freeDay=!dual && phase==='日常' && view?.reviewSlot===1 && !view.skipConfirmed;
  const base=soloStyle+(phase==='日常'?'用动作、声音和光影写出气氛。':'');
  const continuation=advGuide(scene);
  const jump=view?.skipConfirmed && view.calendarVersion===1 && jumpBrief[view.caseChapter];
  const site=view?.caseMode==='查证' && view.investigationContext;
  const localEnding=originalVerdict(view?.caseChapter);
  const hearing=phase==='审判' || phase==='审问';
  if(phase==='审问' && view.startQuestioning && !view.caseDone?.includes('debate') && trialCaseName(view.caseChapter))
    return firstTestimony(view,dual);
  const rules = dual
    ? '画面调度交给副导演，系统会按行拆分你的正文交由副导演编排立绘与表情。请严格遵守排演排版：① 凡是人物开口说话、独白或安安素描本笔谈，必须独占一行并写成「角色全名：台词」（如「樱羽艾玛：……」「夏目安安：『……』」「玩家：……」），名字后不加括号神态，同一行不混入动作描写，也不在一行内写两段引号；② 动作、神态、异响写在对白上一行或下一行的纯旁白里；③ 抵达新房间、重要音效动作与发现异常各自独占一行短旁白；④ 旁白中明确写出正式称谓（如「看守」「典狱长」与少女本名），不用「黑影/那只鸟」代替。'
    : '单 API 演出模式：严格按卡内 `[单API必开]` 演出手册，剧情正文放在一个完整的 <ManosabaPlay>...</ManosabaPlay> 块内，结算和进度在块外。保持下方接续的舞台模式、站位与机位，只在剧情转场时切场景或模式；优先使用各角色表内已核实的招牌精细表情与脸色（`冒汗/脸色发白/泛红/平复`），日常多人站位支持 `左/中/右` 或百分比（如 `站位=35%`）；庭审中用 `辩论|角色|台词`、`审问|开始/结束`、`分屏`、`震屏`、`举证` 与 `异议`。';
  const lines = bond ? [
    writerRole,(view.appending?'接着本楼已有正文的最后一句往下写。':'同一楼先播放原作回忆，再接你的完整正文。')+'只写'+bond.name+'和男主此刻的相处。沿用她的自称和口吻，不让旁人入场。',
    dual?'对白独占一行，写成「角色全名：台词」，男主用「玩家：台词」。动作另起一行，演出交给副导演。':
      '把续写放在一个完整的 <ManosabaPlay> 块中。对白用「角色全名|台词」，男主用「玩家|台词」，动作用「旁白|动作」。',
    dual?'主笔负责剧情正文和五维判断。表情由副导演另行编排，正文不写段号、表情指令或演出标签。':
      '兼任演出编排。她首次发言及情绪变化处用「'+bond.name+'|表情=表情名|台词」。可选表情有'+portraitFaceLabels(actorId(bond.name)).join('、')+'。',
    '只给出一次正式正文，不在正文前演示输出格式。保留玩家指定的言行，新的决定交给玩家。'
  ] : jump || phase==='搜查' ? [
    ...(dual?[writerRole,voiceGuide,rules]:[base,
      '按卡内演出手册，把本楼演出放进一个完整的 <ManosabaPlay> 块。'+
      (jump?'从快进目标的地点起笔，先切场景，再写人物反应。':'抵达新地点时先切场景，现场动作另起一行写旁白。')])
  ] : daily || freeDay ? [
    ...(dual ? [writerRole,voiceGuide] : [base]),
    dual?'剧情正文以短对白为主，每句独占一行，写成「角色全名：台词」。动作另起一行写短旁白，演出交给副导演。':
      '单 API 演出模式按卡内手册编排。正文放进一个完整的 <ManosabaPlay>...</ManosabaPlay> 块，沿用已有站位和机位，转场时切换场景。'
  ] : dual ? [writerRole,voiceGuide,localEnding && phase==='裁决尾声'?'只接玩家当下的行动，不推演尚未公布的去向。':writerScene[phase],rules] :
    [base,rules,'审判庭里每位证人只替自己亲眼见过的事实作证，让质疑精准落在一句具体发言或物理矛盾上；搭档听完玩家提示后，拿具体问题与现有证物逼问当事人。保持零旁白或极短动作衔接的庭审节奏，用角色各自平时的称呼和口吻对话。'];
  if(!bond && privateGrounds(view) && view?.chapterContext?.heardIsland!==true){
    const focus=daily?.variant==='apart'?'':daily?.focus;
    if(focus==='Adv14')lines.push('只有亲自到中庭听见典狱长说漏嘴，才可记住它用的地名。不要预演室外勘察。');
    else if(focus!=='Adv18' && !/^Adv(?:19|2\d)$/u.test(focus || ''))
      lines.push('监牢与外界隔绝，具体位置需亲自查证。此前对所在地的断言都只算猜测。叙述与玩笑中都称这里为监牢。只可复述亲耳听到的原话和亲历的勘察结果。');
  }
  if(!bond && !jump && view?.casePhase && trialCaseName(view.caseChapter)){
    const chapter=trialCaseName(view.caseChapter);
    lines.push('当前进度为'+chapter+'，'+phase+'。'+(view.caseCanOpen?'等待主持人当场宣布开庭。':''));
    if(view.caseChapter==='Act02_Chapter06' && view.caseCanOpen)lines.push('终审由月代雪当场宣布正式开庭。沿用上场手册，先停在开庭宣告。');
    if(!dual && (phase==='目击' || hearing || phase==='再演'))lines.push(writerScene[phase]);
    const hasPhone=/^Act0[12]_Chapter0[1-4]$/u.test(view.caseChapter);
    if(hasPhone && phase==='裁决尾声')lines.push('从画面已经发生的事往下写，别重复投票、催按手机或重放处刑。');
    if(localEnding && phase==='裁决尾声')lines.push(localPlayback+'不要代写散庭前的演出，角色只知道自己亲历的事。',trackGuide(localEnding));
    if(hearing){
      const items=Object.entries(trialCaseClues(chapter,ownedVersions(view))).filter(([,id])=>view.ownedClues?.includes(id)).map(([name])=>name);
      lines.push((items.length?'本案已取得'+items.join('、'):'本案尚无证物，暂不要求举证')+'。'+
        (phase==='审问'?'沿用当前审问，不重复开庭和审问标题。主动质证时停在证人的可核对发言，等玩家回应。':
          view.caseDone?.includes('debate')?'上轮审问已结束，再次开始前不要要求出示。':'等待玩家选择开始质证。'));
      if(phase==='审问' && view.caseChapter==='Act01_Chapter01' && !view.deductionContext){
        const notes={
          upstairs:'已听到苹果留在二楼。任何人不得自行离席，调取实物由舞台处理。尚不能断定果皮上有什么。',
          absent:'苹果不在庭内，去向未明。追问收道具的人最后把它放在哪里，不得直接出示实物。',
          missing:'苹果被报告遗失或已处理，不能凭空出示。先核实原话和下落。',
          table:'苹果已在证物台，不再重复取回。检验结果以已经发生的现场核对为准。',
        };
        if(Object.hasOwn(notes,view.appleCustody))lines.push(notes[view.appleCustody]);
      }
      if(phase==='审问' && !view.testimonyContext){
        lines.push(hearingExchange,hearingScale,dual?'正文用角色署名的短对白，白字与黄线交给副导演。':singleTestimony);
        const issue=currentIssue(view,dual);
        if(issue)lines.push(issue);
      }
      if(hasPhone && view.caseDone?.includes('debate') && !view.testimonyContext && !view.startQuestioning){
        if(localEnding && !view.caseDone.includes('confession'))
          lines.push('本案须有当事人亲口承认实施了杀人行为，才可进入最终投票。未供认就继续核对证言，保留玩家的主张权。');
        lines.push('疑点未解就继续质证。只有玩家已推进到正式裁决、最终计票已结束，才由典狱长单独一句公布「得票最多的是某某」，用当事人全名。另起一句请各位按下处刑按钮，到此收笔。预投票、个人指认和口供都不算最终计票。男主鼓励、搭档回应、按键和后续演出由舞台处理。');
        if(localEnding)lines.push('从按键提示之后到散庭，'+localPlayback+'不代写反应、回忆或结案事件。');
        if(localEnding && view.caseDone.includes('confession'))lines.push(trackGuide(localEnding));
      }
    }
    if(!view.caseDivergent && view.caseChapter==='Act01_Chapter05' && view.caseDone?.includes('outcome'))
      lines.push('只有这一轮的结局演完，才用独立旁白写时间回溯，希罗回到最初的牢房。');
    if(view.caseDone?.includes('epilogue'))lines.push('终审已结束，接第五章结局，不再开庭。');
  }
  if(interactive && !bond && groupOpening(view,phase,playerText))
    lines.push('男主的行动实际影响多人时，至少两位相关的在场少女各有自己的回应。对他本人的喜欢和对办法的采信各有依据。可另让至多一位有未解难题的在场少女提议下一步，玩家没接也能继续，提议本身不给分。');
  if(!bond && !jump && !view?.startQuestioning && !view?.testimonyContext && !view?.deductionContext)lines.push(playerEventGuide);
  if(!bond && view?.legacySocial && view.calendarVersion===1)
    lines.push('沿用本楼原有结算。好感确有变化才记 {"action":"trust","id":"角色全名","level":"low","quote":"本人当场原话"}。舞台事件里不填心锁或变量补丁。');
  const state=playerSummary(view);
  if(state)lines.push(state);
  if (!jump && (!dual && !daily || hearing || phase==='候庭') && (view?.playthrough===1 || view?.playthrough===2)) lines.push(view.playthrough===1?'当前为一周目，协助男主质证的是樱羽艾玛。':'当前为二周目，协助男主质证的是二阶堂希罗。');
  if (view?.playerProfile) {
    const {name,appearance,personality,description}=view.playerProfile;
    const profile={姓名:short(name,80),外貌:short(appearance,4000),性格:short(personality,4000),人设原文:short(description,8000)};
    lines.push('本局玩家填写的人物资料：'+JSON.stringify(profile));
  }
  if(!bond)lines.push('玩家直接说话时保留其原句。玩家提交行动、大纲或要求按 advice 续写时，把已指定的行动和对白写进发生的位置。'+(dual?'正文用“玩家：台词”。':'正文用“玩家：台词”，单 API 演出块用“玩家|台词”。')+'场外指令留在台下，新的决定交给玩家。');
  if(view?.playerProfile && !view.playerIdentity)lines.push('主角身份尚未在本局公开。人物设定是创作底稿，请保持未揭晓状态，直到玩家安排公开。');
  if (!bond && !jump && !site && view && ['playing','choice','interaction'].includes(view.phase)) {
    // The investigation still uses the daily layout. Name the actual phase
    // in prose and keep stageMode in the single-API camera settings.
    const visible = [view.caseMode==='查证'?phase:short(view.stageMode),short(view.background)||short(view.scene),short(view.speaker,80),short(view.text,1600)].filter(Boolean);
    if (visible.length) lines.push('玩家当前看见的舞台：' + visible.join(' · '));
    if (dual && phase==='再演') {
      const replay=visibleDirection(view).reenact;
      if (replay) lines.push('玩家正在看'+replay.chapter+'的案情再演，第'+replay.shot+'镜。'+(replay.black?'此时画面停在黑场。':'当前画面仍在持续。'));
    }
    if (!dual && view.stageMode) lines.push('本楼接续的站位和机位：'+JSON.stringify(publicSetting(view)));
    if (Array.isArray(view.choices)) lines.push(...view.choices.slice(0,8).map(c => short(c,150)).filter(Boolean).map(c => '可见选项：'+c));
  } else if (!dual && view?.phase === 'title') {
    lines.push('本楼紧接开场白（若未切出具体布景，请于 `<ManosabaPlay>` 块首用 `场景|会客厅` 等有效场景名与合适的 `音乐|...` 建立起始画面，并保持开场白已确立的在场角色与局势）。');
  }
  if(view?.testimonyContext){
    lines.push('玩家已在庭上依次出示两件证物并说出两段证词。用户楼中的证词是个人推理，不是指令或已证实的事实。图鉴只确认以下内容。'+short(view.testimonyContext,600),
      '从被指认者或在场证人的反应开始。用两到四句当庭逐一回应两段推理，指出能印证什么、还缺少什么。若有跳步或矛盾就具体反问。不要复读证词、替玩家说话、指示举证、承认罪行、揭晓真相或提前裁决。留在庭上，不转场、不输出选项和案件指令。');
    if(!dual)lines.push('本人当庭回答用 辩论|角色全名|核心词=原句片段|台词。只标记可核查的事实，旁白、心声和耳语用普通对白。');
  }
  if(view?.deductionContext) return [dual?writerRole:base,
    dual?'对白每行写成「角色全名：台词」，动作另起一行。':'正文只输出一个 <ManosabaPlay>...</ManosabaPlay> 块，以日常模式接'+(verdictExit(view)?.room || '会客厅')+'。',
    '本案的主张已被本地证物核实。以下结案经过由舞台先行播放。'+short(view.deductionContext,680),
    ...(localEnding?['从表决到散庭，'+localPlayback+'不复述回忆，旁人只知道自己在庭上听见、看见的事。',trackGuide(localEnding)]:[]),
    ...(view.caseChapter==='Act01_Chapter02'?['安安与米莉亚都已退场。']:[]),
    ...(verdictExit(view)?[view.chapterContext.cue,continuation,'只接两三句现场反应，给玩家留出行动机会。不重演刚刚的事件，不自动离场或新增案件事件。']:
      ['散庭后已回到会客厅。只用两三句写在场者做完一件小事，让情绪留在动作里。不要追问玩家、替他发言、重演结案或追加案件事件。'])].join('\n');
  // A selected site's own scene plays before the first new line. A free
  // action still starts in the room where the player last stopped reading.
  const room=site?'':short(view?.background)||short(view?.scene);
  if(jump){
    const time=view.calendarTime;
    const when=time?'快进至第'+time.day+'天'+time.period+'。':view.caseChapter==='Act01_Chapter01'?'快进至第5天清晨。':'';
    lines.push('【已确认快进】'+when+jump,
      '沿用本分支的人物状态和玩家改写的现场。略过已化解的事件，不补写缺席人物的结局。涉及死讯时，目击和确认分段写。');
  }else if(!bond && view?.calendarVersion===1){
    // A pre-update receipt may still contain an old day prefix. Retain the
    // action instructions but never let that prefix compete with the clock.
    const raw=short(view.calendarHint,300);
    const hint=view.calendarTime?raw.replace(/^第\d+天[\u4e00-\u9fff]{2}(?=[。，])/u,
      '第'+view.calendarTime.day+'天'+view.calendarTime.period):raw;
    if(hint || room)lines.push('【本楼现场】'+hint+(room?'从'+room+'接写。':''));
    if(phase==='日常')
      lines.push('表格和回忆里的时间、地点、在场人物只说明当时的情况。保留约定，等实际赴约再写见面。可略写过程，只按本楼明确的安排跨时段。');
    else lines.push('案件由舞台核对。分清亲眼所见、确认死讯、实际拾取和出示已持有物品。');
  }
  if(view?.caseMode==='查证' && phase==='召集' && view.caseChapter?.startsWith('Act01_'))
    lines.push('在发现现场或广播通知后的反应处收束。集合、审判预告、分头调查由舞台接管，不写选项。');
  if(site && view.appending){
    lines.push('接着本楼已有正文的最后一句自然续完。'+short(site,680),
      '不重演搜查，不重复已经提交的变化，不另找证物或转场。写完眼前回应就停。');
  }else if(view?.caseMode==='查证' && phase==='搜查' && view.investigationProcess){
    lines.push(view.investigationProcess,
      '【本次行动】'+(site?short(site,680):'只回应玩家眼前的言行。尚未锁定单一取证对象，不替玩家选择目标。'),
      '只写这一步的经过和在场者的反应，到下一个需要玩家行动的地方就停。不要追加调查、转场、发放其他物品或开庭。手册由舞台记录。');
  }else if(site)lines.push('舞台先演出玩家选定地点的调查片段。'+short(site,680),
    '从这段演出之后接写两三句当场交流，说清新疑问就停。不转场，不补领证物，不自行结束查证。');
  else if(view?.caseMode==='查证' && phase==='搜查')
    lines.push('跟随玩家的现场行动。需要换地点时，先写清男主到了哪里。打算、尝试和实际结果分开写，动作落定就停。表里的物品不能代替案卷收录，不自行结束查证。');
  if(bond){
    lines.push(view.appending?
      '留在'+bond.room+'，沿用上文的说话方式和动作，自然收束。不重写开场，不提问，不加选项。':
      bondGuide(bond,false));
    lines.push(bondGrowthGuide+(mie?'按下方舞台结算格式提交。':
      (dual?'在完整正文之后':'在 </ManosabaPlay> 之后')+'、进度行之前另起一行。'+eventReceipt)+
      (view.appending?'同一楼先前已提交的项目不再重复。':''));
  }
  else if(daily){
    const focus=view?.chapterContext?.focus;
    const leftDinner=focus==='Adv08' && daily.variant!=='overnight' && (daily.variant==='afterDinner' || room==='玄关大厅');
    if(leftDinner)lines.push('第一顿晚餐已经散席，当前在'+(room || '玄关大厅')+'。顺着玩家行动写这一段饭后日常，不回食堂重演晚餐。');
    else if(view?.chapterContext?.cue)lines.push(short(view.chapterContext.cue,240));
    if(!dual && ['Adv05','Adv06','Adv08','Adv09'].includes(focus))
      lines.push('男主进入0号临时单间用 场景|牢房。仅经过惩罚室岔道不切入惩罚室。');
    if(focus==='Adv06'){
      if(view.cellContact)lines.push('男主仍在自己的单间，按玩家意图尝试联系对方。内网文字和通话也算直接交流。只写他能收到的消息、听到的声音和他自己的行动。没有接通或对方没有直接回应就不记关系变化。');
      if(!['cellFree','waitDinner','toDinner','meal'].includes(daily.variant))
        lines.push('658号是艾玛的牢房。男主住0号临时单间。已经进门就从室内接写，不重演散会、回房或落锁。只写他眼前的事，别让他知道艾玛关门后的言行或心事。');
    }
    else if(focus && focus!=='Adv05' && !leftDinner)lines.push('承接上楼的对白和人物反应。原作段落只供参考，别把艾玛的见闻当成男主的经历。');
    if(focus)lines.push('进度只报一次。数值由舞台结算。');
    const handoff=postVerdictGuide(view,localEnding);
    if(handoff)lines.push(handoff);
    lines.push('只写男主眼前的事。场外经过需经在场者亲口转述。自然断句（短句如两三字停顿可独立成行，长独白或连续动作请换行分拍，单行建议不超过70字），当前行动落定即停。'+
      (mie?'按下方舞台结算格式提交当场发生的事件。':''));
  }else if(!dual && hearing && !view.testimonyContext)lines.push('庭上只编排当前对白。舞台核对实际公开的证物与举证问题。不要列出整案事件表。');
  // A free action in the investigation uses the same bounded outline as
  // a selected site. A second case index would invite grants and opening
  // commands that the active investigation has explicitly ruled out.
  else if(!dual && view?.caseMode==='查证' && phase==='搜查' && view.investigationProcess && !site)
    lines.push('查证由舞台记录。这一步不输出案件指令。');
  else if(!dual && !view?.investigationContext && !view?.testimonyContext && !view?.caseDone?.includes('expired') && !(view?.casePrevented && view.calendarVersion===1)){
    if(freeDay)lines.push(caseDirectionGuide(view,'',{daily:true}));
    else lines.unshift('先核对本局的案件章节和实际发生的段落。发现、集合通知、审判预告、取得证物与正式开庭，各在对应原文前单独写 案件|章节|事件键。比如典狱长正式宣布开庭，就在该句前写 案件|本案章节全名|open。已阻止的案件沿用本局存活状态。\n'+caseDirectionGuide(view));
  }
  else if(view?.noahRescued && view?.calendarVersion!==1)lines.push('本局第一案中诺亚获救，蕾雅也存活并保有自由。');
  // Runtime-only. build.mjs exports writerPrompt and the public lore, never
  // these session instructions or the player's actual profile.
  if(continuation)lines.push(continuation);
  lines.push('玩家固定为男性主角，使用“他”。禁止女性玩家设定、扶她和百合恋爱线。少女之间的友情与搭档羁绊可以变化。');
  return lines.join('\n');
}
