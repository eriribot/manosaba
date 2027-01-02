// A floor is data. Only this vocabulary can select a resource or emit an engine operation.
import {PrisonModel,readDossier,commitDossierEvent,registerQuestioningRoster} from './manosaba-prison-model.js';
import {atLoungeQuestioning} from './manosaba-player-opening.js';
import {recoverLounge,settleLounge} from './manosaba-lounge.js';
import {socialChanges,socialReader} from './manosaba-relations.js';
import {explicitOvernightTurn,splitGalPages,splitPlayerSpeech} from './manosaba-player-speech.js';
import {alignMieDialogue,floorDialogue,spokenBeforeMovement} from './manosaba-floor-dialogue.js';
import {parallelPlayer,mergeParallelPages} from './manosaba-parallel.js';
import {mieStatusEvents} from './manosaba-mie-status.js';
import {contextualFaceRows,recoverBondFace} from './manosaba-floor-faces.js';
import {testimonyRows} from './manosaba-floor-testimony.js';
import {caseCandidatesForBeat,caseEventStage,courtStatus,openingCaseProgress,reachCaseEvent} from './manosaba-case-events.js';
import {hasStoryTime} from './manosaba-story-time.js';
import {chosenActivity,finishActivity,finishAnchor,finishBondMemory,availableBond,freeTimeView,jumpToSecond,jumpToIncident,relationshipStep,narrativeStep,skipTimeStep,startCalendar,enterTime,settleCaseReview} from './manosaba-calendar.js';
import {verifiedReview} from './manosaba-variable-review.js';
import {reachesSleep,tourPage,tourStep,tourTitles,permitsDailyPage,paintingReceipt} from './manosaba-scripted-days.js';
import {firstChapter,nextAnchor,nextSlot,sceneWait,atNoahDoor,observedCare,careAnswer,heardCare,acceptedOuting,contactAt,readCellRules,settleCellRulesReport,reachedEveningAnchor,
  watchesStream,watchedStream,streamPerformance,firstMorning,nightRest,corridorStep,eveningPage} from './manosaba-first-chapter.js';
import {caseEvents} from './manosaba-case-event-data.js';
import {appleCustody,chosenDeduction,chosenTestimony} from './manosaba-deduction.js';
import {crossExamine,mandatoryCaseSteps} from './manosaba-case-flow.js';
import {trialQuestion,trialQuestionTopic,canRequestProof} from './manosaba-trial-questions.js';
import {ritualDisclosureStep} from './manosaba-ritual-knowledge.js';
import {atNoahDoorstep,chosenInvestigation,investigationStep,investigationView,requestedScenePhoto} from './manosaba-investigation.js';
import {investigationCompletion} from './manosaba-investigation-stop.js';
import {caseBackdrop,executionCue,entersKiln} from './manosaba-case-cues.js';
import {executionPartner,executionExchange} from './manosaba-trial-partner.js';
import {executionScenes,executionRows,verdictMemories,familyShots,leiaChildhood,kilnScene,sourceActor} from './manosaba-execution.js';
import {bondScenes} from './manosaba-bond-scenes.js';
import {verdictTracks,verdictCodas,bondTracks,sherryPromise} from './manosaba-verdict-data.js';
import {verdictMap,bondMap} from './manosaba-verdict-map.js';
import {advExits} from './manosaba-adv-index.js';
import {adjudicateFloorTime,advWindow,bookedAdv,classifyWriterProgress,clockExceeds,destinationShot,effectiveReviewTarget,handoffChapter,reachedAdv,resolveAdvTransition,soloBoundary,soloSlot,stepWorldTimeline,timelineCeiling,continuesScene,trackPhaseIndex} from './manosaba-adv-flow.js';
import {isPreventedCase} from './manosaba-prison-model.js';

import {arrivalRoom,entranceRoom,visitShot,scenes,sceneAliases,music,musicAliases,ambient,sfx,sfxAliases,cg,tricks,expressions} from './manosaba-ai-vocabulary.js';
import {playerTextWithoutPlan,actorNames,actorId,isPlayerSpeaker,isPlayerChoice,floorChoices,floorProse,floorSettlementTags,mieParallelCuts,mieSceneText,progressReport,parseStageRow,playBlock,proseDialogue,validSpeaker,periods,personalEvents,resolveTrialEvidence,trialCaseName,trialProofQuestion,testimonyTerms,trialEvidenceRequest} from './manosaba-ai-protocol.js';
import {FloorStaging,reactionKeys} from './manosaba-ai-staging.js';
import {gestures,reenactments,replayAsset,trialCases} from './manosaba-ai-direction-data.js';
import {coverFace,coverFrame,defaultFrame,frameForHand,hasCover,hasWholePortrait,wholeFace,wholeFrame} from './manosaba-ai-faces.js';
export {aiFloorGuide,aiFloorVocabulary} from './manosaba-ai-vocabulary.js';

const lookup=(map,key)=>typeof key==='string'&&Object.hasOwn(map,key)?map[key]:undefined;

// Keep the writer's rows and their ordinals. A selected visit supplies a
// known partner, so a pair of passing guests can leave even without a cue.
function visitRows(rows,partner){
  const result=[];
  let cues=[],guests=false;
  const cue=(head,value)=>({kind:'control',head,args:[value]});
  for(const row of rows){
    if(row.kind==='control'){cues.push(row);continue;}
    if(!row.player && row.speaker==='旁白'){
      const shot=visitShot(row.text);
      const room=entranceRoom(row.text);
      if(room && !cues.some(c=>c.head==='场景'))cues.unshift(cue('场景',room));
      if(shot?.departed && guests){
        // The camera stays with the visitors' host, not their destination.
        cues=cues.filter(c=>!['场景','同框','单人','走位'].includes(c.head));
        cues.unshift(cue('单人',partner));
        guests=false;
      }else{
        if(shot?.pair)guests=!shot.pair.includes(partner);
        if(shot?.solo===partner)guests=false;
        if(!cues.some(c=>['同框','单人','走位','分镜','叠镜'].includes(c.head))){
          const reaction=guests && row.text.startsWith(partner) && /迎上前|走上前|上前|迎了上去/u.test(row.text) &&
            cues.some(c=>['表情','手势','脸色','神态'].includes(c.head) && actorId(c.args[0])===actorId(partner));
          const cast=shot?.pair?cue('同框',shot.pair.join(',')):shot?.solo || reaction?cue('单人',shot?.solo || partner):null;
          if(cast)cues.splice(cues.findLastIndex(c=>c.head==='场景')+1,0,cast);
        }
      }
    }
    result.push(...cues,row);
    cues=[];
  }
  return result.concat(cues);
}

// A director can supply a hand cue for a named actor but omit her entrance.
// At dismissal, move the camera before the gesture. Keep deliberate group
// shots and never put a dead, absent or merely remembered guest on stage.
function dismissalRows(rows,dossier){
  const result=[];
  let cues=[];
  for(const row of rows){
    if(row.kind!=='speech'){cues.push(row);continue;}
    if(row.speaker==='旁白' && !cues.some(c=>['单人','同框','走位','分镜','叠镜','CG'].includes(c.head))){
      const line=row.text.replace(/^散庭后[^。！？]{0,24}?[，,]/u,'').trimStart();
      const subject=[...actorNames].find(([id,name])=>line.startsWith(name) &&
        dossier.prisoners[id] && PrisonModel.fateOf(dossier.prisoners[id])==='alive');
      if(subject && /^(?:站在|坐在|端着|停在|走到|伸手|低头|抬手|俯身|拿起|推开|靠在)/u.test(line.slice(subject[1].length))){
        const focus=[{kind:'control',head:'单人',args:[subject[1]]}];
        if(subject[0]==='Ema' && /空(?:木)?椅|无人落座/u.test(line) &&
           !cues.some(c=>c.head==='表情' && actorId(c.args[0])==='Ema'))
          focus.push({kind:'control',head:'表情',args:[subject[1],'沉思']});
        cues.splice(cues.findLastIndex(c=>c.head==='场景')+1,0,...focus);
      }
    }
    result.push(...cues,row);
    cues=[];
  }
  return result.concat(cues);
}

function dailyMusic(label,morning){
  if(/回忆|往事|怀旧/u.test(label))return '旧日誓约';
  if(/安心|温柔|倾诉|心事/u.test(label))return '少女的心事';
  if(/热闹|轻快|欢快/u.test(label))return '热闹闲谈';
  return morning || /早安|清晨|晨间/u.test(label)?'清晨相伴':'日常';
}
const eventStills=new Set(Object.values(caseEvents).flatMap(c=>Object.values(c.events).map(e=>e.still).filter(Boolean)));
// Adv36 flashes the TV on, off and back on before the next line. In the
// rehearsal, use a single fade with the first shot's scale and position.
// Do not alter the shared verdict track or skip printed/voiced commands.
function bondPresentation(track){
  if(track!==bondTracks.Leia)return track;
  const tv=cmd=>cmd?.type==='ModifyBackgroundExtended' && cmd.params.Id?.value==='Stills' &&
    cmd.params.SubId?.value==='Middle' && cmd.params.AppearanceAndTransition?.value.name?.value==='200_2';
  const at=track.findIndex(tv);
  if(at<0)return track;
  const [flash,hold,off,pause,fade]=track.slice(at,at+5);
  if(hold?.type!=='Wait' || off?.type!=='HideActors' || pause?.type!=='Wait' || !tv(fade))return track;
  const hidden=off.params.ActorIds?.value;
  if(hidden?.length!==1 || hidden[0].value!=='Stills-Middle')return track;
  return [...track.slice(0,at),{...fade,params:{...flash.params,...fade.params}},...track.slice(at+5)];
}
const bondStills=new Set(Object.values(bondMap).flatMap(track=>track.segments.flatMap(segment=>segment.stills)));
const verdictStills=new Set(Object.values(verdictMap).flatMap(track=>
  [track.phone,...track.segments.flatMap(segment=>segment.stills),...(track.coda?.stills||[])]).filter(Boolean));
const clipNumber=clip=>/^Sfx_(?:Scenario_)?(\d+)$/iu.exec(clip)?.[1].replace(/^0+/u,'');
// The same deputy can request an event and its low-level sound in either
// order. Only its accepted event should play that clip for this printed beat.
function redundantCaseControls(rows){
  const ignored=new Set();
  let group=[];
  for(const row of rows){
    if(row.kind==='control'){group.push(row);continue;}
    const clips=new Set();
    let firstDebate=false;
    for(const cue of group.filter(c=>c.head==='案件')){
      const chapter=trialCases[trialCaseName(cue.args[0])]?.dir;
      if(!chapter)continue;
      const event=caseEventStage({chapter,key:cue.args[1]});
      for(const clip of event?.sfxs || (event?.sfx?[event.sfx]:[]))clips.add(clipNumber(clip));
      if(event && event===caseEvents[chapter].events.debate)firstDebate=true;
    }
    for(const cue of group){
      if(cue.head==='音效'){
        const id=clipNumber(sfx[sfxAliases[cue.args[0]] || cue.args[0]] || '');
        if(id && clips.has(id))ignored.add(cue);
      }
      if(firstDebate && cue.head==='审问' && cue.args[0]==='开始')ignored.add(cue);
    }
    group=[];
  }
  return ignored;
}
const sceneName=name=>lookup(sceneAliases,name) ?? (lookup(scenes,name) && name);
// Recognize an actual scene heading/entrance. Dialogue about a future trial stays on its current stage.
const opensCourt=text=>/^(?:【(?:审判庭|魔女审判)】|(?:第一场|第[一二三四五六七八九十\d]+次)?(?:魔女审判|审判庭)(?:正式|再次|重新)?开庭(?=$|[，。！：\s])|审判庭[里内中]?[，。]|(?:众人|一行人)(?:走进|进入)审判庭[，。])/u.test(text);
function knownGesture(row) {
  const active=new Map();
  for(const key of row.keys || []){
    const group=/^(ArmL|ArmR|Arms)(?:\d+(?:[_-]\d+)?)?$/.exec(key)?.[1];
    if(!group)continue;
    if(group==='Arms')active.clear();else active.delete('Arms');
    active.set(group,key);
  }
  const art=gestures[row.actor] || {};
  return Object.keys(art).find(label=>art[label].split(',').every(k=>
    /^\d/.test(k) ? row.keys?.at(-1)===k : [...active.values()].includes(k)));
}

const faceNames=new Map(Object.entries(expressions).flatMap(([name,key])=>[[key,name],[(key==='Default'?'Normal':key)+'1',name]]));
function nativeLook(row,composer) {
  const id=row.actor,keys=row.keys || [];
  if (hasWholePortrait(id)) {
    const frame=wholeFrame(id,keys.at(-1)) || defaultFrame(id);
    const gesture=Object.entries(gestures[id]).find(([label,art])=>frameForHand(id,label,art,frame)===frame)?.[0];
    return {frame,...(keys.length && {faceSet:true}),...wholeFace(id,frame),...(gesture && {gesture}),
      ...(id.startsWith('Creature') && {witch:true})};
  }
  if (hasCover(id) && keys.length===1 && keys[0]===coverFrame) return {face:coverFace};
  let face,sweat,pale,flushed;
  for (const key of keys) {
    if (faceNames.has(key)) {face=faceNames.get(key);sweat=pale=flushed=undefined;continue;}
    const tone=/^(Sweat|Pale)1?[-_](Off|\d+)$/u.exec(key);
    if (tone?.[1]==='Sweat') sweat=tone[2]!=='Off';
    if (tone?.[1]==='Pale') pale=tone[2]!=='Off';
    if (/^Cheeks1?[-_](Normal|Off|Flushed)$/u.test(key)) flushed=key.endsWith('Flushed');
  }
  const reaction=pale?'脸色发白':sweat?'冒汗':flushed?'泛红':pale===false && sweat===false?'平复':undefined;
  const gesture=knownGesture(row);
  const detail=composer?.faceDetail?.(id,keys,[expressions[face || '平静'],...reactionKeys(id,reaction)]);
  return {...(face && !detail && {face}),...(reaction && {reaction}),...(gesture && {gesture,sourceHand:gesture}),...(detail && {detail})};
}

function nativeReplay(flow) {
  if(!flow?.vars?.isReenact || !flow.track?.commands || !Number.isInteger(flow.index))return;
  let state;
  for(let i=0;i<flow.index && i<flow.track.commands.length;i++){
    const c=flow.track.commands[i], path=c.params?.Path?.value;
    if(typeof path!=='string' || !path.startsWith('Reenact_'))continue;
    if(c.type==='SpawnExtended'){
      const chapter=state?.chapter || Object.keys(reenactments).find(label=>replayAsset(label,1)===path);
      const shot=(state?.shot || 0)+1;
      if(!chapter || replayAsset(chapter,shot)!==path)return;
      state={chapter,shot};
    }else if(state && c.type==='DestroySpawnedExtended')state.black=true;
  }
  return state;
}

// Only project the fallback to the next request. Keep the stored cues intact so
// the original pose can be retried when the missing asset becomes available.
export function visibleCoverBeat(beat,composer){
  const unavailable=composer?.unavailableCovers;
  if(!beat || !unavailable?.size)return beat;
  function visible(row){
    if(row?.face!==coverFace)return row;
    const id=actorId(row.name || row.subject);
    if(!id || !unavailable.has(id.toLowerCase()))return row;
    return {...row,face:'平静',...(id==='Yuki' && {frame:'16',cue:{face:'平静'}})};
  }
  const result={...beat};
  if(beat.placements)result.placements=beat.placements.map(visible);
  if(beat.shot)result.shot=beat.shot.under ? {...visible(beat.shot),under:visible(beat.shot.under)} : visible(beat.shot);
  return result;
}

export function publicStageBaseline(performance,flow){
  const baseline={cast:[],stageMode:performance.court?.active?'审判庭':'日常'},room=performance.layers.Backdrop;
  const still=performance.layers.Stills,chapter=flow?.path?.split('/')[0];
  if(still && !still.hidden && Object.hasOwn(caseEvents,chapter)){
    const file=/\/Still_(\d+)_(\d+)\.png$/iu.exec(still.url || '');
    const key=file && Object.entries(caseEvents[chapter].events).find(([,entry])=>
      entry.source===flow.path && entry.still===Number(file[1])+'_'+Number(file[2]))?.[0];
    if(key)baseline.caseStill={chapter,key};
  }
  for(const [name,id] of Object.entries(scenes)){
    const file='Background_'+id.split('_').map(n=>n.padStart(3,'0')).join('_')+'.png';
    if(!room?.hidden&&room?.url?.endsWith('/'+file))baseline.background=name;
  }
  const playing=performance.audioState?.bgm?.[0]||performance.music?.[0];
  for(const [name,id] of Object.entries(music))if(playing?.replace(/_(Intro|Loop)$/i,'')===id)baseline.music=name;
  const court=performance.court?.active && performance.court;
  if(court){
    if(baseline.background)baseline.dayScene=baseline.background;
    baseline.background='审判庭';
  }
  const placements=new Map(), insets=[];
  for(const row of Object.values(performance.layers)){
    if(row.kind!=='actor'||row.hidden)continue;
    const layer=performance.stage.layers.get(row.id);
    if(!row.court && (!layer||!performance.stage.stage.slots.get(layer.slot)?.visible))continue;
    const name=actorNames.get(row.actor?.replace(/^Creature/,''));
    if(!name)continue;
    if(!baseline.cast.includes(name))baseline.cast.push(name);
    const pose=layer?.pose || row.pose || {}, mask=performance.layers[row.pose?.maskById];
    const visible=nativeLook(row,performance.composer);
    if(!court && mask?.pose?.rectSize){
      const [w,h]=mask.pose.rectSize;
      const x=mask.pose.posX;
      const panel=w===.4 && h===2 && (x===20||x===80) ? (x===20?'左切入':'右切入') : w===10 && h===.3 ? '横切入' :
        w===2 && h===2 && Math.abs(mask.pose.rotZ)===10 ? (mask.pose.rotZ<0?'左斜切':'右斜切') : null;
      if(panel)insets.push({depth:mask.pose.zIndex||0,view:{panel,subject:name,...visible}});
    }else if(!placements.has(name) || row.id===row.actor){
      placements.set(name,{name,x:pose.posX??50,y:pose.posY??50,scale:court?1:pose.scale??1,...visible});
    }
  }
  baseline.placements=[...placements.values()];
  insets.sort((a,b)=>a.depth-b.depth);
  if(insets.length)baseline.shot={...insets.at(-1).view,...(insets.length>1 && {under:insets.at(-2).view})};
  const replay=nativeReplay(flow);
  if(replay){baseline.stageMode='审判庭';baseline.dayScene=baseline.dayScene||baseline.background;baseline.background='审判庭';baseline.reenact=replay;}
  if(court){
    const splitOn=Boolean(court.split?.visible && (court.split.active ?? true));
    const first=court.split?.visible && !splitOn ? (court.targets?.[1] || court.targets?.[0]) : court.targets?.[0];
    const second=splitOn && court.targets?.[1];
    const subject=actorNames.get((court.targets ? first?.id : court.focused)?.replace(/^Creature/,''));
    const other=actorNames.get(second?.id?.replace(/^Creature/,''));
    if(baseline.cast.includes(subject)){
      if(other && other!==subject && baseline.cast.includes(other)){
        const reverse=second.side==='Left';
        baseline.shot={subject:reverse?other:subject,second:reverse?subject:other,
          split:second.roll==='Over'?'压入':second.roll==='Center'?'平切':'斜切'};
      }else baseline.shot={subject,follow:true,lens:({1:'全景',2:'中景',3:'近景',4:'特写'})[first?.level]||'复位',
        side:({Left:'居左',Right:'居右'})[first?.side]||'居中',tilt:({Left:'左倾',Right:'右倾'})[first?.roll]||'水平'};
    }
  }
  return visibleCoverBeat(baseline,performance.composer);
}

function blocks(floor) {
  const main=typeof floor?.text==='string'?floor.text:'';
  const director=typeof floor?.play==='string'?floor.play:'';
  // Older director caches include the preset's wrappers as narrator lines.
  // Never play those scripts directly, even when their numbering is damaged.
  if((!director || director!==main && /<story_scene(?=[\s>])|☆‹/iu.test(director)) && mieSceneText(main)!=null){
    const oldBody=/^\s*<ManosabaPlay\s*>([\s\S]*?)<\/ManosabaPlay\s*>/iu.exec(director)?.[1];
    const body=playBlock(main)?.[1];
    return {body,source:main,main,oldBody,alignMie:!body};
  }
  const arranged=playBlock(director)?.[1];
  // An older director could cache only the dots in a quoted output template.
  // Recover the writer's words in memory, even when there is no player line
  // to match. Keep intentional pauses and all usable directed scripts.
  const template=arranged && /^(?:旁白\s*\|\s*)?(?:\.{3,}|…+|⋯+)$/u.test(arranged.trim());
  if(arranged?.trim() && !(template && /[^\s.…⋯]/u.test(floorProse(main))))
    return {body:arranged,source:director,main};
  return {body:playBlock(main)?.[1],source:main,main,recoveredTemplate:!!template};
}
function confirmsIdentity(quote,identity,playerName) {
  if (/[?？]/u.test(quote)) return false;
  return quote.split(/[，,。！!；;\n]/u).some(clause=>{
    const pos=clause.indexOf(identity);
    if(pos<0 || (!/(?:你|您|主角|玩家|\{\{user\}\})/u.test(clause) && !(playerName && clause.includes(playerName))))return false;
    return !/(?:不是|并非|绝非|不可能是|否认|未必|可能|也许|大概|如果|假如|疑似|据说|怀疑|猜测|难道|莫非|恐怕)/u.test(clause.slice(0,pos));
  });
}
function confirmedIdentityBeat(lines,options,playerName) {
  if (!confirmsIdentity(options.quote,options.identity,playerName)) return -1;
  return lines.findIndex(line=>!line.parallel && !line.player && line.text.trim()===options.quote);
}
// Each block is independent. An empty or malformed block cannot consume
// another block's changes. Old recordings keep the original first-block rule.
function storyEvents(tags,multiple=false,warnings) {
  const result=[],seen=new Set();
  let invalid=0;
  for(const [,body] of tags.matchAll(/<StoryEvent\s*>([\s\S]*?)<\/StoryEvent\s*>/giu)){
    const json=multiple ? /^\s*\x60{3}(?:json)?\s*([\s\S]*?)\s*\x60{3}\s*$/iu.exec(body)?.[1] ?? body : body;
    let rows;
    try{rows=JSON.parse(json);}catch{if(!multiple)return [];invalid++;continue;}
    if(!multiple)return Array.isArray(rows)?rows.slice(0,32).filter(row=>row && typeof row==='object'):[];
    if(!Array.isArray(rows)){invalid++;continue;}
    for(const row of rows){
      if(typeof row?.action!=='string' || !row.action.trim())continue;
      for(const key of ['action','id','other','level','stat'])if(typeof row[key]==='string')row[key]=row[key].trim();
      if(row.action==='stat'){
        if(typeof row.amount==='string' && /^[123]$/u.test(row.amount.trim()))row.amount=Number(row.amount);
        if(!Number.isInteger(row.amount) || row.amount<1 || row.amount>3 || typeof PrisonModel.resolveStatId(row.stat ?? row.id)!=='string')continue;
      }
      let signature;
      try{signature=JSON.stringify(row);}catch{continue;}
      if(seen.has(signature))continue;
      seen.add(signature);
      result.push(row);
      if(result.length>=32)break;
    }
    if(result.length>=32)break;
  }
  if(invalid)warnings?.push('有 '+invalid+' 段 StoryEvent 不是有效的 JSON 数组，已跳过这些段落。');
  return result;
}
// A one-off writer assessment is scoped to one immutable reply. Symbol data
// survives in-memory replay projections but never enters JSON saves or prompts.
const assessedGrowth=Symbol('assessedGrowth');
export function projectBondGrowth(save,receipt){
  const floor=save?.aiFloor,cue=floor?.baseline?.originalCue;
  if(!cue || save.eventVersion!==1 || receipt?.version!==1 || receipt.nodeId!==save.nodeId ||
     receipt.parentNodeId!==floor.parentNodeId || receipt.cue!==cue ||
     !Array.isArray(receipt.events) || !receipt.events.length || receipt.events.length>5)return save;
  const prose=floorProse(floor.text);
  const used=new Set();
  let total=0;
  for(const row of receipt.events){
    const stat=typeof row?.stat==='string' && PrisonModel.resolveStatId(row.stat);
    if(row?.action!=='stat' || !stat || used.has(stat) || !Number.isInteger(row.amount) ||
        row.amount<1 || row.amount>3 || (total+=row.amount)>5 ||
        typeof row.text!=='string' || !row.text.trim() || row.text.length>120 ||
        typeof row.quote!=='string' || !row.quote.trim() || !prose.includes(row.quote))return save;
    used.add(stat);
  }
  return {...save,aiFloor:{...floor,[assessedGrowth]:receipt}};
}
// Adv06 follows the player, including an early return during the split.
function atPlayerCell(text,playerName,report){
  if(/^\s*[*（(]/u.test(text))return false;
  const narration=text.replace(/“[^”]*(?:”|$)|「[^」]*(?:」|$)|『[^』]*(?:』|$)|"[^"]*(?:"|$)/gu,' ');
  for(let sentence of narration.split(/(?<=[。！？；\n])/u)){
    if(/听说|据说|如果|假如|要是|打算|准备|提议|想象|回忆|梦见|记得|还没|没有|尚未|没能|并未|正要|想要|差点|[？?]|(?:吧|的话)[。！]?\s*$/u.test(sentence))continue;
    if(playerName)sentence=sentence.replaceAll(playerName,'男主');
    // A scene can open inside the player's cell without replaying the walk.
    if(report?.adv==='Adv06' && (report.kind==='日常' || report.kind==='空白时间')){
      const here=sentence.trim();
      if(/^(?:B1F\s*[·・]?\s*|地下一层的?)?[0０零]号(?:临时)?(?:单间|单室|牢房)(?:内|里)(?!的)/iu.test(here))return true;
      if(/^(?:你|男主|主角|他)(?:正|已经)?(?:坐|躺|靠|倚)(?:在|着|上)[^，,。]{0,16}床/u.test(here) &&
         !/医务室|病床|会客厅|沙发|她的/u.test(here))return true;
    }
    // The room may be described by its entrance rather than by number.
    if(/^(?:你|男主|主角|他).{0,60}(?:单间|单室|自己的牢房).{0,24}(?:走|钻|踏|迈)了?进去/u.test(sentence) &&
       !/她|别人|看着|目送|并不|不曾|未曾|不敢|不愿/u.test(sentence))return true;
    for(const part of sentence.trim().split(/\s*[，,]\s*/u)){
      if(/^(?:此时|随后|这时)?(?:你|男主|主角|他)(?:已(?:经)?|终于|独自|先行|先)?(?:正?在|回到|返回|走进|踏进|进入|抵达)了?(?:B1F\s*[·・]?\s*|地下一层的?)?(?:[0０零]号的?)?(?:自己|你)?的?(?:临时单间|单间|牢房)(?!的?(?:门|外|前|旁|照片|画面))/iu.test(part) ||
        /^(?:回到|返回|走进|踏进|进入)了?[0０零]号(?:临时单间|单间|牢房)(?:里|内|后)?[。！]?$/u.test(part))return true;
    }
  }
  return false;
}
function entersOwnRoom(text,playerName){
  if(/^\s*[*（(]|[“「『"？?]|听说|回忆|打算|还没|没有|没能|并未|正要|曾经|如果|准备|目送他|看见他|看着他/u.test(text))return false;
  const own=playerName?text.replaceAll(playerName,'男主'):text;
  return /(?:^|[，,。]\s*)(?:他|你|男主|主角)(?!们)[^。！？]{0,48}(?:(?:推开|打开).{0,16}[零0０]号(?:临时)?单间.{0,14}(?:走|钻|踏|迈)了?进去|(?:回到|走进|踏进|进入)了?.{0,10}[零0０]号(?:临时)?单间(?!的?门|前|外))/u.test(own);
}
// The walk and the room number may be two adjacent lines. Only a performed
// entrance and the following room description count, both in writer order.
// A camera change to the cell, a plan or another prisoner's entrance cannot
// advance the underlying story.
function enteredNumberedCell(previous,text,playerName,report,mainDialogue){
  if(report?.adv!=='Adv06' || !['日常','空白时间'].includes(report.kind) ||
     !previous || previous.player || previous.speaker || previous.thought || previous.offstage ||
     !/^(?:铁?门(?:框)?上(?:的)?)?(?:门牌|号牌|铭牌)(?:上)?(?:刻|写|印|标|挂)[^。？！\d零〇一二三四五六七八九十]{0,12}[0０零](?![\d０-９一二三四五六七八九十])/u.test(text) ||
     !/四壁|墙(?:根|角|壁)|屋内|室内|房内|铁架床|床铺|房间里/u.test(text) ||
     /照片|图鉴|示意图|门外|并非|不是|难道|[？?]/u.test(text))return false;
  const entry=playerName?previous.text.replaceAll(playerName,'男主'):previous.text;
  if(!/^(?:你|男主|主角|他)[^。！？\n]{0,80}门[^。！？\n]{0,16}(?:走|钻|踏|迈)了?进去[。！]?$/.test(entry) ||
     /她|别人|看着|看见|目送|听说|想起|回忆|假如|要是|如果|打算|准备|计划|想象|没|未|不|正要|想要|差点|[“「『"]/u.test(entry))return false;
  const rows=mainDialogue().filter(r=>r.kind==='speech');
  const narrator=r=>r && !r.player && (!r.speaker || r.speaker==='旁白');
  return rows.some((r,i)=>narrator(r) && r.text===text && narrator(rows[i-1]) && rows[i-1].text===previous.text);
}

function floorEvents(source, main = source, timed=false, assessment,writer) {
  const events=[];
  const seenStats=new Set();
  let totalStatGain=0;
  const pushStat=(rawStat, rawAmount, text)=>{
    const stat=PrisonModel.resolveStatId(rawStat);
    if(typeof rawAmount!=='number' && typeof rawAmount!=='string')return;
    const value=writer?rawAmount:Number(rawAmount);
    if(!Number.isInteger(value) || value<=0 || writer && value>3)return;
    const amount=Math.min(3,value);
    if(!stat || seenStats.has(stat) || totalStatGain+amount>5)return;
    seenStats.add(stat);
    totalStatGain+=amount;
    events.push({action:'stat',options:{stat,amount,...(text?{text:text.slice(0,120)}:{})}});
  };
  const playerEvent=row=>{
    if(row.action==='stat'){
      // The writer decides what was earned. Text and quotes are display metadata.
      pushStat(row.stat ?? row.id, writer ? row.amount : row.amount ?? row.delta ?? 1,
        typeof row.text==='string'?row.text.trim():'');
      return true;
    }
    if(row.action!=='player_status')return false;
    const options={};
    if(typeof row.status_note==='string') options.status_note=row.status_note.trim().slice(0,140);
    if(typeof row.room==='string' && row.room.trim()) options.room=row.room.trim().slice(0,60);
    if(Object.keys(options).length)events.push({action:'player_status',options});
    return true;
  };
  const multiple=writer?.multiple===true;
  const mainTags=floorSettlementTags(main,multiple);
  const tags=main===source || writer ? mainTags : floorSettlementTags(source);
  const rows=writer ? (writer.statusRows ?? storyEvents(mainTags,multiple,writer.warnings)) :
    timed && main!==source ? [...storyEvents(mainTags),...storyEvents(tags)] : storyEvents(tags);
  const seen=new Set();
  for(const row of rows){
    if(writer && (writer.bond ? row.action!=='stat' : !['stat','reveal_identity','player_status'].includes(row.action)))continue;
    // For the new protocol pushStat deduplicates canonical axes only after
    // validation. An invalid first occurrence never shadows a later correction.
    if(timed && !multiple){
      const key=row.action+'/'+(actorId(row.id) || row.stat || row.id || '');
      if(row.action==='clock' || seen.has(key))continue;
      seen.add(key);
    }
    if(row.action==='reveal_identity'){
      const identity=typeof row.identity==='string' && row.identity.trim(),quote=typeof row.quote==='string' && row.quote.trim();
      if(identity && identity.length<=60 && quote && quote.length<=450 && quote.includes(identity) &&
        !/^(?:未知|尚未公开|尚未揭晓)$/.test(identity))
        events.push({action:'reveal_identity',options:{identity,quote}});
      continue;
    }
    if(row.action==='clock'&&periods.includes(row.period)){
      events.push({action:'clock',options:{period:row.period}});continue;
    }
    if(multiple && row.action==='player_status'){
      const prior=events.find(e=>e.action==='player_status');
      if(prior){
        for(const field of ['status_note','room'])if(!(field in prior.options) && typeof row[field]==='string' && row[field].trim())
          prior.options[field]=row[field].trim().slice(0,field==='room'?60:140);
        continue;
      }
    }
    if(playerEvent(row))continue;
    const id=actorId(row.id);
    if(!id||['Warden','Jailer'].includes(id)||!lookup(personalEvents,row.action))continue;
    const options={};
    if(timed && typeof row.quote==='string' && row.quote.trim())options.quote=row.quote.trim().slice(0,450);
    if(typeof row.text==='string')options.text=row.text.slice(0,140);
    if(Array.isArray(row.witnesses))options.witnesses=[...new Set(row.witnesses.map(actorId).filter(i=>i&&i!==id&&!['Warden','Jailer'].includes(i)))];
    if(row.action==='trust')options.amount=lookup({low:3,mid:5,high:8},row.level)??3;
    events.push({action:row.action,id,options});
  }
  const progressBlock=/<progress\s*>([\s\S]*?)<\/progress\s*>/i.exec(mainTags)?.[1];
  if(writer && !writer.bond)events.push(...socialChanges(rows,actorId,writer.link,writer.dialogue));
  if(progressBlock && !writer){
    for(const m of progressBlock.matchAll(/五[维維][.。·]([^：:\s]+)\s*[:：]\s*\+?\s*(\d+)(?:\s*[（(]([^）)\n]{1,60})[）)])?/gi)){
      pushStat(m[1], Number(m[2]), (m[3] || '').trim());
    }
  }
  // A native writer settlement always wins. Never combine it with a repair.
  if(assessment && !seenStats.size)for(const row of assessment.events)playerEvent(row);
  // The director may replace the script with stage cues. The writer owns the
  // protagonist sidecar. Append it after legacy events to keep their receipt IDs.
  if(!timed && main!==source) for(const row of storyEvents(mainTags)) playerEvent(row);
  return events;
}
export function rememberGreetingPlayer(dossier,floor) {
  if (floor.playerProfileId) return;
  const name = floor.playerTurn?.name || floor.baseline?.greetingPlayerName;
  dossier.globals.greeting_player_name = typeof name === 'string' ? name.trim().slice(0,256) : '';
}

export function settleAiFloorDossier(floor,parentDossier,nodeId,parentFlow,playerName,{questioningGreeting=false,bookProfiles,openingOnly=false}={}){
  const dossier=readDossier(parentDossier,parentFlow?.vars ?? {},parentFlow);
  if (questioningGreeting || atLoungeQuestioning(parentFlow)) registerQuestioningRoster(dossier,bookProfiles);
  if (questioningGreeting) rememberGreetingPlayer(dossier,floor);
  // A reply may branch before the line that reveals the identity in its parent.
  if(floor?.baseline?.playerIdentity==='' && dossier.globals.identity_reveal){
    delete dossier.globals.player_identity;delete dossier.globals.identity_reveal;
  }
  if(openingOnly){
    // A05 ends just before the A06 15:00 clock. Older and pinned saves keep their own time.
    if(questioningGreeting && !parentDossier?.globals?.calendarVersion && dossier.globals.day===1 &&
      dossier.globals.period==='清晨')dossier.globals.period='午后';
    return startCalendar(dossier,questioningGreeting || atLoungeQuestioning(parentFlow) ? nodeId : undefined);
  }
  let lines;
  const parsed=blocks(floor);
  for(const [i,event] of floorEvents(parsed.source,parsed.main).entries()){
    if(event.action==='stat') event.options={...event.options,nodeId};
    if(event.action==='reveal_identity'){
      if(dossier.globals.player_identity)continue;
      lines ||= compileAiFloor(floor,nodeId,{profileName:playerName}).lines;
      const beat=confirmedIdentityBeat(lines,event.options,playerName || floor?.playerTurn?.name);
      if(beat<0)continue;
      event.options={identity:event.options.identity,node:nodeId,beat};
    }
    commitDossierEvent(dossier,'ai/'+nodeId+'/'+i,[event]);
  }
  return dossier;
}


// Treat a brief as factual speech only. Neither a role assignment nor a
// conclusion in a stray piece of model output can grant a trial step.
function investigationBriefRows(rows,dossier){
  const brief=[];
  let remaining=180;
  const unsafe=/真凶|凶手|犯人|元凶|主谋|幕后黑手|杀人|行凶|动手的|下手的|杀(?:了|死|害|掉)|害死|谋杀|作案|破案|举证|出示|指认|指控|定案|锁定嫌疑|裁决|投票|开庭|宣判|定罪|处刑|集合广播|证物组合|StoryEvent|JSONPatch|ManosabaPlay|【导演指令/iu;
  for(const row of rows){
    if(row.kind!=='speech' || row.player || row.parallel || row.thought || row.options?.画外 || row.options?.心声)continue;
    const {kind,speaker,text}=row;
    const person=dossier?.prisoners?.[actorId(speaker)];
    if(speaker && speaker!=='旁白' && (!person?.alive || person.missing || person.sequestered))continue;
    if(!/[\p{L}]/u.test(text) || unsafe.test(text) || text.length>remaining)continue;
    brief.push({kind,speaker,text,options:{}});
    remaining-=text.length;
    if(brief.length>=5)break;
  }
  return brief;
}

// Produce the same compiled command shape as an authored Naninovel track, with local text IDs.
// No model text is interpolated into an expression, filename, HTML, resource URL or jump target.
export function compileAiFloor(floor,nodeId,{profileName,legacy=false,caseOpening,legacyOpening,faceCues}={}){
  // Old receipts can predate projection in the live host. Never rewrite a stored floor.
  if(floor?.playerTurn?.text){
    const text=playerTextWithoutPlan(floor.playerTurn.text);
    if(text!==floor.playerTurn.text)floor={...floor,playerTurn:{...floor.playerTurn,text}};
  }
  const {body,main,source,recoveredTemplate,alignMie,oldBody}=blocks(floor),path='AI/'+nodeId;
  const commands=[],textMap=Object.create(null),lines=[],choices=[],warnings=[];
  const pages=[];
  const nextId=()=>'ai-'+nodeId+'-'+(lines.length+pages.length);
  const caseTimeline=[];
  const stateTimeline=[];
  const pendingCase=[];
  let witnesses;
  let establishedRoom;
  let caseState=caseOpening;
  let activity=chosenActivity(caseOpening,floor.playerTurn);
  const visitId=floor.baseline?.advVersion===1 && floor.baseline.advVisit && bookedAdv(caseOpening,activity);
  const booked=visitId && visitId===floor.baseline.advVisit;
  const sceneWindow=caseOpening && floor.baseline?.advVersion===1 && !floor.baseline.advVisit
    ? advWindow(floor.baseline,floor.playerTurn?.text) : undefined;
  // Keep old receipts reproducible. Copying a retired draft into a new turn
  // must not substitute a one-line answer for a scheduled recollection.
  const bondRules=floor.baseline?.bondVersion===1;
  const scheduledBond=activity?.actor && availableBond(activity.morning?.dossier || caseOpening.dossier,activity.actor);
  if(bondRules && scheduledBond && activity.id.startsWith('confide.'))
    activity={...activity,awarded:true};
  const story=firstChapter(caseOpening?.progress);
  const reviewed=floor.variableReview&&caseOpening?.timed&&!activity?.morning&&!activity?.bond&&
    activity?.id!=='skip'&&!caseOpening.legacyJump&&verifiedReview(floor.variableReview,floor);
  const review=reviewed && reviewed.chapter===caseOpening.progress.chapter &&
    reviewed.day===caseOpening.dossier.globals.day && reviewed.period===caseOpening.dossier.globals.period &&
    freeTimeView(caseOpening.dossier,caseOpening.progress).available ? reviewed : null;
  const writerProgress=caseOpening?.writerProgressVersion===1;
  const slot=(caseOpening?.soloAdvVersion || writerProgress) && caseOpening.timed && !caseOpening.legacyJump &&
    (writerProgress ? true : !floor.variableReview && body && source===main && floor.play===main) &&
    floor.baseline?.caseChapter===caseOpening.progress.chapter &&
    floor.baseline.calendarTime?.day===caseOpening.dossier.globals.day &&
    floor.baseline.calendarTime.period===caseOpening.dossier.globals.period &&
    freeTimeView(caseOpening.dossier,caseOpening.progress).available &&
    soloSlot({...floor.baseline,caseDone:caseOpening.progress.done,caseDivergent:caseOpening.progress.divergent,
      casePrevented:isPreventedCase(caseOpening.dossier,caseOpening.progress.chapter)},floor.playerTurn?.text);
  // The old free-day shortcut reads “继续” (and short idle inputs like “等到明早”)
  // as resting until the next slot. Under writerProgressVersion===1, hand all
  // free-slot idle turns to the writer's progress & world timeline stepper.
  if(slot && activity?.idle && (writerProgress || continuesScene(floor.playerTurn.text)))activity=undefined;
  const solo=!activity && slot;
  const progressEnd=caseOpening?.writerProgressEnd || (solo ? caseOpening.soloAdvEnd : 0);
  const receiptText=progressEnd ? main.slice(0,progressEnd) : main;
  const reportInfo=(story || solo || writerProgress || booked) && progressReport(
    receiptText,
    writerProgress && caseOpening?.dossier?.globals
      ? {multiSlot:true,current:{day:caseOpening.dossier.globals.day,period:caseOpening.dossier.globals.period}}
      : caseOpening?.soloAdvVersion===2 && solo?.transition,
    handoffChapter(sceneWindow) || (activity?.morning || caseOpening)?.progress?.chapter
  );
  // Pre-render timeline ceiling check (single source of truth with director-writer):
  // if the writer's reported targetClock exceeds the hard ceiling, suppress
  // overshot future prose and future rewards before rendering or settling.
  const freeAvailable=Boolean(caseOpening && freeTimeView(caseOpening.dossier,caseOpening.progress).available);
  const floorCeiling=writerProgress && caseOpening && !activity && !caseOpening.legacyJump
    ? timelineCeiling({
        caseChapter:caseOpening.progress.chapter,caseMode:'日常',casePhase:'日常',
        calendarTime:caseOpening.dossier.globals,progress:caseOpening.progress,
        caseDone:caseOpening.progress.done,
        casePrevented:isPreventedCase(caseOpening.dossier,caseOpening.progress.chapter) || Boolean(caseOpening.dossier.globals.expired_cases?.[caseOpening.progress.chapter]),
        storyPhase:story?.phase,loungePart:story?.loungePart,scriptedDay:Boolean(story),
      })
    : null;
  const targetOvershoot=Boolean(writerProgress && floorCeiling && !reportInfo?.invalid && reportInfo?.targetClock &&
    (freeAvailable || (story && story.phase!=='free')) && clockExceeds(reportInfo.targetClock,floorCeiling));
  // Single authoritative progress decision on scripted daily tracks when writerProgressVersion===1:
  // 'stay' and 'forward' both own settlement; legacy prose regexes run ONLY when kind==='none'.
  const writerDecision=writerProgress && !targetOvershoot && story && story.phase!=='free' && !activity
    ? classifyWriterProgress(
        caseOpening,
        !reportInfo?.invalid ? reportInfo?.progress : undefined,
        !reportInfo?.invalid ? reportInfo?.targetClock : undefined
      )
    : {kind:'none'};
  const writerAuthoritative=writerDecision.kind!=='none';
  const returning=story?.phase==='Adv05' && story.loungePart>=3 && !reportInfo.invalid &&
    (!writerAuthoritative || (writerDecision.kind==='forward' && writerDecision.targetIndex>=trackPhaseIndex(caseOpening?.progress?.chapter,'Adv06')));
  const byStop=caseOpening?.investigationRevision===1;
  const scoped=caseOpening?.investigationRevision===3;
  const byAction=scoped || caseOpening?.investigationRevision===2;
  const investigation=chosenInvestigation(caseOpening,floor.playerTurn,{freeText:byStop,byAction,scoped,
    waiting:floor.baseline?.mapWaiting===true,scene:floor.baseline?.scene});
  const sweep=investigation?.sites && investigation;
  const photo=byStop || byAction ? undefined : requestedScenePhoto(caseOpening,floor.playerTurn);
  const deduction=caseOpening && chosenDeduction(caseOpening,floor.playerTurn,floor.baseline?.advVersion!==1);
  const statementTurn=typeof floor.playerTurn?.text==='string' && floor.playerTurn.text.startsWith('【导演指令：陈述/');
  const testimony=statementTurn && caseOpening && chosenTestimony(caseOpening,floor.playerTurn);
  const hearing=caseOpening?.progress;
  const handset=hearing && !statementTurn && !investigation && !hearing.divergent && !hearing.executionConfirmed &&
    hearing.done.includes('open') && !hearing.done.includes('outcome') && !courtStatus(caseOpening).prevented &&
    executionPartner(hearing.chapter,caseOpening.dossier);
  const nominee=handset && (hearing.chapter==='Act01_Chapter04'?'Ema':caseEvents[hearing.chapter].culprits[0]);
  const native=caseOpening?.memoryVersion===2;
  const withMemories=native || caseOpening?.memoryVersion===1;
  const cut=native && handset && Object.keys(verdictTracks).find(id=>verdictMap[id].chapter===hearing.chapter);
  const exit=native && handset && floor.baseline?.advVersion===1 && advExits[hearing.chapter];
  const dismissal=exit?.room || '会客厅';
  // Existing recordings retain their own last page and all child beat IDs.
  const coda=cut && exit && verdictCodas[cut];
  const canPlayCoda=coda && coda.every(({actor})=>!actor || !caseOpening.dossier.prisoners[actor] ||
    PrisonModel.fateOf(caseOpening.dossier.prisoners[actor])==='alive');
  const original=cut && (canPlayCoda?verdictTracks[cut].concat(coda):verdictTracks[cut]);
  const expanded=native && bondRules;
  const insert=expanded && handset && verdictMemories[hearing.chapter];
  let voteAnnounced=false,confirmed=false;
  // Use regular pages so the encouragement, reply and each subsequent still
  // are independently resumable. Only a reached post-button page counts.
  function scriptedLine(actor,text,{player=false,sourceId,still,memory=false,voice}={}){
    const id=nextId();
    const speaker=player ? playerName || caseState.dossier.globals.greeting_player_name || '主角' : actorNames.get(actor) || '';
    textMap[id]=text;
    lines.push({id,speaker,text,player,sourceId,still,music:state.music,...stage.context(),...(voice!==undefined && {native:true}),
      ...(memory?{memory:true}:{execution:true,trialCase,caseDebateActive:false})});
    emit('PrintTextModified',{AuthorId:actor,Text:{parts:[{id,text}]}});
    if(sourceId)commands.at(-1).sourceTextId=sourceId;
    if(voice!==undefined)commands.at(-1).sourceVoice=voice;
  }
  function showExecutionStill(still,[scale,x,y]=[1,50,50]){
    emit('ModifyBackgroundExtended',{Id:'Stills',AppearanceAndTransition:still,
      Scale:[scale],ScenePosition:[x,y,2],Duration:.6,Wait:true});
  }
  function settleOutcome(){
    const marker={chapter:hearing.chapter,key:'outcome'};
    const reached=reachCaseEvent(caseState,marker);
    if(reached!==caseState){
      recordState(reached);
      emit('FloorCaseEvent',{Index:caseTimeline.length});
      caseTimeline.push({beat:lines.length,marker,state:caseState});
    }
  }
  // Only the exported presentation commands run here. Printed pages keep their
  // floor IDs, so seeking never executes another script's choices or saves.
  function playOriginal(track,memory=false,cutaway=false,settle=!memory && !cutaway){
    const savedLeia=track===verdictTracks.AnAn && isPreventedCase(caseState.dossier,'Act01_Chapter01');
    if(!memory && !cutaway){
      stage.modeTo('日常');
      stage.room('审判庭中央席');
      // Reconstruct the last pose under the phone in Adv35 and Adv27.
      emit('ModifyBackgroundExtended',{AppearanceAndTransition:'14_1',Scale:[3],ScenePosition:[30,15],Duration:0});
      emit('ModifyCharacterExtended',{IdAndAppearance:'Warden.1',Scale:[3.8],ScenePosition:[35,10],Duration:0});
    }
    for(const cmd of track){
      if(cmd.type==='PrintTextModified'){
        // Only these two lines presuppose Leia's death in the previous trial.
        if(savedLeia && (cmd.sourceId==='0102Adv27_AnAn013' || cmd.sourceId==='0102Adv27_AnAn014'))continue;
        if(settle && cmd===track.at(-1))settleOutcome();
        scriptedLine(cmd.actor,cmd.zh,{...cmd,memory});
        continue;
      }
      if(cmd.type==='PlayBgm')state.music=Object.keys(music).find(k=>music[k]===cmd.params.BgmPath.value) || '无';
      if(cmd.type==='StopBgm')state.music='无';
      const pan=cmd.type==='AnimateActorExtended' && !cmd.params.Wait?.value && Number(cmd.params.Duration?.value)>3;
      commands.push({...cmd,line:commands.length,...(pan && {panDuringText:true})});
    }
    if(memory)emit('HidePrinter');
    if(track===bondTracks.Yuki)emit('DestroySpawnedExtended',{Path:'Reenact_Ch02_E06_S04',Wait:true});
    emit('HideActors',{ActorIds:['Stills','Stills-Middle','Stills-Front','Stills-ForeFront','Stills-Forefront','MainBackground-Overlay']});
    stage.printerStyle(['默认']);
    sound('music','无');
  }
  // A flashback in a verdict never pays a bond reward or settles the case.
  function courtMemory(track,settle=false){
    const musicBefore=state.music,room=stage.scene;
    emit('HidePrinter');
    sound('music','无');
    emit('HideActors',{ActorIds:['Stills','Stills-Middle','Stills-Front']});
    playOriginal(track,false,true,settle);
    if(room && stage.mode==='日常')stage.room(room);
    if(musicBefore!=='无')sound('music',musicBefore);
  }
  function playStills(rows,{settle=false,memory=false,cut}={}){
    let previous;
    for(const [i,[still,sourceId]] of rows.entries()){
      const shot=familyShots[sourceId];
      if(caseOpening?.memoryVersion===1){
        if(sourceId==='0102Adv27_Narrative041' || sourceId==='0102Adv27_Narrative072')sound('music','无');
        if(sourceId==='0102Adv27_Narrative045' || sourceId==='0101Adv36_Narrative001')sound('music','往事独白');
        if(sourceId==='0102Adv27_Narrative067'){
          emit('ModifyBackgroundExtended',{SubId:'Middle',AppearanceAndTransition:'SolidColor',TintColor:'#000000',Duration:.6,Wait:true});
          emit('HideActors',{ActorIds:['Stills']});
        }
        if(sourceId==='0102Adv27_Narrative071'){
          emit('ModifyCharacterExtended',{IdAndAppearance:'Ema.Normal1',SubId:'Middle',ReplaceAppearance:true,
            ScenePosition:[40,42],Scale:[1.9],Rotation:[0,0,-5],Duration:.9});
          emit('AnimateActorExtended',{ActorIds:['Ema-Middle'],ScenePositionX:60,EasingTypeName:'Linear',Duration:10});
        }
        if(sourceId==='0102Adv27_Narrative074'){
          stage.replayOverlay('#730c16ff',.35);
          emit('HideActors',{ActorIds:['MainBackground-Middle','Ema-Middle']});
        }
        if(sourceId==='0102Adv27_Narrative075' || sourceId==='0101Adv36_Narrative029')sound('music','谢幕余音');
      }
      if(still && (still!==previous || shot))showExecutionStill(still,shot);
      if(sourceId==='0102Adv27_Narrative075' && previous==='')stage.transition(['恢复']);
      previous=still;
      const promise=cut?.actor==='Sherry' && i===rows.length-1;
      if(settle && i===rows.length-1 && !promise)settleOutcome();
      const actor=sourceActor(sourceId);
      if(!still && (actor==='Ema' || actor==='Warden'))stage.speak(actor,{},false);
      scriptedLine(actor,'……',{sourceId,still,memory});
      if(cut?.after===sourceId){
        for(const row of cut.bridge || []){
          const id=sourceId.split('_')[0]+'_'+row;
          scriptedLine(sourceActor(id),'……',{sourceId:id,still});
        }
        courtMemory(bondTracks[cut.actor]);
        previous=undefined;
      }
      if(promise)courtMemory(sherryPromise,settle);
    }
    if(memory)emit('HidePrinter');
    if(previous)emit('HideActors',{ActorIds:['Stills'],Duration:.45});
  }
  function requestConfirmation(){
    if(!handset || confirmed)return;
    confirmed=true;
    voteAnnounced=false;
    debateActive=false;
    const {phone}=executionScenes[hearing.chapter];
    const [encourage,reply]=executionExchange(hearing.chapter);
    const previousMusic=state.music;
    emit('HidePrinter');
    sound('music','无');
    if(insert){
      stage.modeTo('日常');
      stage.room('审判庭中央席');
      if(insert.beforePhone)courtMemory(bondTracks[insert.actor]);
    }
    if(phone)showExecutionStill(phone);
    else stage.speak(handset.id,{表情:'紧张'},false);
    scriptedLine('',encourage,{player:true,still:phone});
    scriptedLine(handset.id,reply,{still:phone});
    emit('PlaySfxModified',{SfxPath:'Sfx_35'});
    emit('HidePrinter');
    const ui={UINames:[{value:'ExecutionButton'}]};
    emit('ShowUI',ui);
    emit('WaitForInput');
    emit('HideUI',ui);
    recordState({...caseState,progress:{...caseState.progress,executionConfirmed:true}});
    if(original)playOriginal(original);
    else{
      sound('music','宣告刑罚');
      if(phone)emit('PlaySfxModified',{SfxPath:'Sfx_36'});
      playStills(executionRows(hearing.chapter,caseOpening.memoryVersion,deduction),{settle:Boolean(phone && !deduction),cut:insert});
      sound('music','无');
    }
    if(withMemories && (exit || /^Act01_Chapter0[12]$/.test(hearing.chapter)) && caseState.progress.done.includes('outcome')){
      stage.modeTo('日常');
      stage.room(dismissal);
      establishedRoom=dismissal;
    }else if(previousMusic!=='无')sound('music',previousMusic);
  }
  let locationBeat,scriptedStep,conclusionBeat;
  const automatic=caseOpening?.automatic || Boolean(floor.baseline?.caseMode);
  function markersAtLine(beat){
    if(!caseState || stage.reenact)return [];
    const {chapter,visited}=caseState.progress;
    if(conclusionBeat)return conclusionBeat.events.map(key=>({chapter,key}));
    if(deduction || statementTurn)return [];
    if(scriptedStep)return scriptedStep.local?[]:[{chapter,key:scriptedStep.key}];
    if(locationBeat){
      // Only the local table supplies event keys. Never read them from chat.
      return locationBeat.events.map(key=>({chapter,key})).filter(marker=>{
        const event=caseEvents[chapter].events[marker.key];
        return event && (event.book || ['review','summon'].includes(marker.key));
      });
    }
    if(investigation || activity?.morning || byAction && investigationView(caseState))return [];
      if(chapter==='Act01_Chapter01' && !beat.speaker && /^[“「『"]/u.test(beat.text) &&
         caseState.progress.done.includes('proof.Trial05.239') && caseState.book?.Clue?.['1-1']===1)
        beat.recentTestimony=lines.slice(-6);
      const candidates=caseCandidatesForBeat(caseState,beat,pendingCase);
    // A director cannot start tomorrow's investigation, rescue or trial.
    if(firstChapter(caseState.progress) && activity?.id!=='skip')
      return candidates.filter(m=>m.chapter===chapter && /^book\.Adv(?:0[789]|10|14)\./u.test(m.key) &&
        permitsDailyPage(caseState,m.key,floor.playerTurn?.text,lines,beat,playerName));
    // Old recordings did not have a map. Preserve their dialogue order.
    if(!(visited?.length || floor.baseline?.caseMode) || !investigationView(caseState))return candidates;
    const captured=photo?.(beat);
    if(captured)return captured;
    // After the first choice, the player controls the remaining map stops.
    return candidates.filter(m=>!['summon','review','open'].includes(m.key) &&
      !caseEvents[chapter].events[m.key]?.book?.some(d=>d.category==='Clue'));
  }
  const timed=caseOpening?.timed===true;
  const growth=activity?.bond && !activity.continuing && floor[assessedGrowth]?.nodeId===nodeId
    ? floor[assessedGrowth] : undefined;
  // The deputy owns faces only. Both single and dual API stat events come
  // from the writer's original text, including on the day after a hearing.
  const courtReply=timed && caseOpening.relationshipVersion===1 && caseOpening.storyEventOnly &&
    floor.baseline?.socialVersion===1 && Boolean(testimony || deduction ||
      floor.playerTurn?.text===crossExamine && courtStatus(caseOpening).open && !hearing.done.includes('debate'));
  const currentProtocol=timed && (!statementTurn || courtReply) && floor.baseline?.socialVersion===1;
  const dailyDialogue=caseOpening?.dailyDialogue===true && !!story &&
    !activity && !statementTurn && !investigation && !deduction && !photo;
  const multiple=caseOpening?.storyEventVersion===2;
  const writer=currentProtocol?{bond:Boolean(activity?.bond),multiple,warnings,
    link:(caseOpening.relationshipVersion===1 && caseOpening.storyEventOnly || caseOpening.relationshipHistoryVersion===1) && !activity &&
      !deduction && !caseOpening.legacyJump && !floor.baseline.originalCue}:undefined;
  const playerName=floor?.playerTurn?.name || (!legacy && (profileName || floor?.baseline?.greetingPlayerName)) || undefined;
  let writerRows;
  const mainDialogue=()=>writerRows ??= floorDialogue({body:playBlock(main)?.[1],main,
    prose:floorProse(main),name:floor.playerTurn?.name || profileName,legacy:false}).rows;
  if(writer && multiple)writer.dialogue=mainDialogue;
  // Only old Mie saves used the status summary. New replies, including
  // swipes of those saves, use exactly the same writer events as Izumi.
  if(writer && !caseOpening.storyEventOnly && !writer.bond && !floor.baseline.originalCue && /<status(?=[\s>])/iu.test(main)){
    const status=mieSceneText(main,'status');
    if(status){
      writer.statusRows=mieStatusEvents(status,mainDialogue(),playerName,caseOpening.dossier?.player?.stats);
      // A historical status summary cannot supply the direct quote required
      // for a transfer, even when this branch can recover older exchanges.
      writer.link=false;
    }
  }
  // The stage owns the exhibits, hearing and verdict. A valid player's
  // statement may earn a response, but cannot supply the response itself.
  const changes=courtReply ? socialChanges(storyEvents(floorSettlementTags(main,multiple),multiple,warnings),actorId,true,writer?.dialogue)
      .filter(row=>row.axis==='trust' || row.axis==='affection') :
    timed && !statementTurn && !sweep?floorEvents(activity?.bond?main:source,main,true,growth,writer):[];
  const reader=changes.some(e=>e.axis)?socialReader(mainDialogue(),actorId):undefined;
  // A running server may still use yesterday's room/task or accept an AI
  // secret. Share the same handoff decision with the reader and its replay.
  const bondHandoff=activity?.bond || bondRules && (scheduledBond || changes.some(e=>e?.action==='secret'));
  let jump=activity?.id==='skip' || caseOpening?.legacyJump;
  let eveningAnchor=-1;
  function recordState(next,beat=lines.length){
    if(!next || next===caseState)return;
    caseState=next;
    stateTimeline.push({beat,state:next});
  }
  // The rest has already spent this slot on the page before the local
  // greeting. The new morning is still unread. Preserve older take timelines.
  function sleepPage(state){
    if(!caseOpening.dinnerThenRest && !caseOpening.dailyDialogue)return state;
    const {dossier}=state;
    return {...state,dossier:{...dossier,globals:{...dossier.globals,period:'深夜',ap:0}}};
  }
  function passage(room,speaker,text){
    scriptedStep={key:'日程',local:true};
    if(room && stage.scene!==room && stage.mode==='日常')stage.room(room);
    dialogue(speaker,text);
    scriptedStep=undefined;
  }
  function showLiveStream(){
    if(caseState.progress.story?.sawStream || !watchesStream(floor.playerTurn?.text))return;
    passage(null,'',streamPerformance);
    recordState(watchedStream(caseState),lines.length-1);
  }
  function settlePersonal(line,beat,final=false,aside=false){
    if(!changes.length || courtReply && final || activity?.id==='wake' || story && activity?.id==='skip')return;
    // Older daily takes showed the entire mixed input at beat zero. Keep
    // their page numbers. Only its verified spoken part can match a reason.
    const spoken=!final && reader && dailyDialogue && line.player && !aside &&
      line.text===floor.playerTurn?.text && spokenBeforeMovement(mainDialogue(),line.text);
    const speaker=!final && reader?.listen(spoken?{...line,text:spoken}:line,aside);
    const completed=reader?.completed(speaker);
    if(completed){
      const dossier=readDossier(caseState.dossier);
      for(const {id,axis,entry} of completed)
        (dossier.prisoners[id].relationshipMemory??={})[axis]={...entry,beat};
      recordState({...caseState,dossier},beat);
    }
    for(const [i,row] of changes.entries()){
      if(!row)continue;
      const {action,id}=row;
      let options={...row.options};
      if(action==='reveal_identity'){
        if(final || caseState.dossier.globals.player_identity || confirmedIdentityBeat([line],options,playerName)<0)continue;
        Object.assign(options,{node:nodeId,beat});
      }else if(id){
        if(action==='secret' && (bondRules || id==='Leia' && caseState.dossier.globals.playthrough===1))continue;
        // A selected promise needs its own spoken confirmation, not a second
        // gate or trust award from the same floor's optional story events.
        if(activity?.actor===id && (action==='trust' || (activity.event || activity.bond) &&
          ['secret','break','ritual','overwrite'].includes(action) ||
          action==='comfort' && activity.id.startsWith('comfort.')))continue;
        if(row.axis){
          // A status summary has no verbatim quote. Require its matched line
          // to have been heard, even if the regular receipt permits EOF.
          if(final && writer?.statusRows)continue;
          if(activity?.event && row.axis==='pair' || activity?.actor===id && row.axis==='affection')continue;
          options=reader.match(caseState.dossier,row,speaker,nodeId,final);
          if(!options)continue;
        }else if(final || line.player || line.thought || !options.quote || !line.text.includes(options.quote) ||
            (actorId(line.speaker)!==id && !line.text.includes(actorNames.get(id)?.slice(-2))))continue;
      }else{
        if(!final || !currentProtocol && !lines.some(l=>!l.player))continue;
        if(action==='stat'){
          if(activity && ['train','read','rest','skip'].includes(activity.id))continue;
          options.nodeId=nodeId;
        }
      }
      delete options.quote;
      const dossier=readDossier(caseState.dossier);
      if(commitDossierEvent(dossier,'ai/'+nodeId+'/'+i,[{action,id,options}]).applied){
        if(row.axis)reader.record(row,options,caseState.dossier,dossier,!writer?.statusRows && speaker,nodeId,beat);
        recordState({...caseState,dossier},beat);
      }
      changes[i]=null;
    }
  }
  let debateActive=Boolean(caseOpening?.progress.done.includes('debate') && floor.baseline?.caseDebateActive!==false);
  const courtAuthorized=()=>!caseState || courtStatus(caseState).open;
  const baselineCase=trialCaseName(floor?.baseline?.trialCase) || trialCaseName(floor?.baseline?.courtChapter);
  let trialCase=trialCaseName(caseOpening?.progress.chapter) || baselineCase || (floor?.baseline?.playthrough===2?'二周目第一章':'一周目第一章');
  let lastProof, proofBeat=-1, cutInBeat=-1, pendingClue, pendingQuestion, explicitSceneOnBeat=false;
  let insideOwnRoom=false;
  const state={music:'无',ambient:'无'};
  if(lookup(music,floor?.baseline?.music))state.music=floor.baseline.music;
  function emit(type,params={}){
    commands.push({type,line:commands.length,params:Object.fromEntries(Object.entries(params).map(([k,value])=>[k,{value}]))});
  }
  const stage=new FloorStaging(emit,warnings);
  let blockedProofBeat=-1;
  function evidence(chapterOrLabel,maybeLabel) {
    if(statementTurn || deduction || lines.length===blockedProofBeat || pendingQuestion && proofBeat===lines.length)return;
    const hasChapter=maybeLabel!==undefined && maybeLabel!=='';
    const chapter=hasChapter ? chapterOrLabel : (trialCase || trialCaseName(stage.chapter));
    const label=hasChapter ? maybeLabel : chapterOrLabel;
    const resolved=resolveTrialEvidence(chapter,label,caseState?.book?.Clue);
    if(!resolved||stage.mode!=='审判庭'||stage.reenact){
      warnings.push('举证需要审判席和对应案件的原作证物');return;
    }
    if(caseState && (!courtAuthorized() || trialCases[resolved.caseName].dir!==caseState.progress.chapter ||
      (caseState.progress.done.includes('debate') && !debateActive))){
      warnings.push('这道举证不属于当前庭审');return;
    }
    if(caseState && !(caseState.book?.Clue?.[resolved.id]>0)){
      warnings.push('当前分支尚未取得该证物：'+resolved.label);return;
    }
    if(proofBeat===lines.length){
      if(lastProof!==resolved.label)warnings.push('同一次出示请求有两个不同的答案');
      return;
    }
    trialCase=resolved.caseName;lastProof=resolved.label;proofBeat=lines.length;pendingClue=resolved.id;
    emit('ChoiceEvidence',{CategoryNames:[{value:'Clue'}],CorrectEvidenceId:resolved.id,FloorTrial:resolved.caseName});
    return true;
  }
  function showPresentedClue(){
    if(!pendingClue)return false;
    emit('SpawnExtended',{Path:'Clue',Params:[pendingClue]});
    emit('PlaySfxModified',{SfxPath:'Sfx_Common_001'});
    pendingClue=undefined;return true;
  }
  function sound(kind,name){
    const table=kind==='ambient'?ambient:music,old=lookup(table,state[kind]);
    if(name==='无'){if(old)emit('StopBgm',{BgmPath:old});}
    else emit('PlayBgm',{BgmPath:table[name]});
    state[kind]=name;
  }
  function dialogue(name,text,options={},debate=false,player=false,preservePages=false){
    if(!text)return;
    if(stage.mode!=='审判庭')lastProof=undefined;
    const actor=player?undefined:actorId(name);
    if(!player && !name && !stage.reenact && !investigation && !deduction && !statementTurn && !scriptedStep){
      const night=story?.dailyVersion===1 && !activity && stage.mode==='日常' && !options.心声 && !options.画外 &&
        ['Adv08','Adv09'].includes(story.phase) && (caseOpening.dinnerThenRest || nightRest(floor.playerTurn?.text));
      if(night && entersOwnRoom(text,playerName))insideOwnRoom=true;
      else if(insideOwnRoom && /(?:他|你|男主|主角).{0,18}(?:离开|走出|跑出|被带出|被拖进|被押进|押往|送去)/u.test(text))insideOwnRoom=false;
      if(night && insideOwnRoom){
        if(stage.scene!=='牢房')stage.room('牢房');
        establishedRoom='牢房';
      }else if(returning && !activity && stage.mode==='日常' && caseState.progress.story?.phase==='Adv05' &&
         !options.心声 && !options.画外 && (atPlayerCell(text,playerName,reportInfo.progress) ||
          dailyDialogue && enteredNumberedCell(lines.at(-1),text,playerName,reportInfo.progress,mainDialogue))){
        recordState(finishAnchor(caseState,[]));
        if(stage.scene!=='牢房')stage.room('牢房');
        establishedRoom='牢房';
      }else if(stage.mode==='日常' && courtAuthorized() && opensCourt(text)){
        stage.modeTo('审判庭');if(!body)sound('music','审判');
      }
      else if(!body || !explicitSceneOnBeat && stage.mode==='日常'){
        let place=(!body && entranceRoom(text)) || arrivalRoom(text);
        if(!place && baseline?.advVersion===1 && !options.心声 && !options.画外 &&
           destinationShot(baseline.chapterContext?.destination,text))place=sceneName(baseline.chapterContext.destination);
        if(!place && photo && !options.心声 && !options.画外 && atNoahDoorstep(text))place='地下过道';
        if(currentProtocol && caseState.progress.story?.phase==='Adv06' && !activity && stage.mode==='日常' && !explicitSceneOnBeat){
          if(!options.心声 && !options.画外 && atPlayerCell(text,playerName))place='牢房';
          else if(place==='牢房')place=undefined;
        }
        if(place && (stage.mode==='日常' || text.startsWith('散庭后'))){
          establishedRoom=place;
          const changed=stage.mode!=='日常' || stage.scene!==place;
          if(!body)stage.modeTo('日常');
          if(stage.scene!==place)stage.room(place);
          if(!body && changed)sound('music','日常');
        }
      }
    }
    const explicitScene=explicitSceneOnBeat;
    explicitSceneOnBeat=false;
    const partner=(caseState ? caseState.progress.chapter.startsWith('Act02_') : floor?.baseline?.playthrough===2)?'Hiro':'Ema';
    // Bound a single browser layout while preserving long paragraphs over successive beats.
    // AI testimony can reference only a literal slice of this speaker's line,
    // never a script jump, URL or user-supplied markup.
    const cleanText=debate&&source===main?text.replace(/<\/?link\b[^>]*>/gi,''):text;
    const beats=player?splitPlayerSpeech(text,{balanceTail:dailyDialogue}):((!debate || preservePages) && floor?.baseline?.pageVersion===1?splitGalPages(cleanText):cleanText.match(/[\s\S]{1,450}/gu) || []);
    const request={speaker:name,text,player,options,previous:lines.at(-1),penultimate:lines.at(-2)};
    const topic=caseState && trialQuestionTopic(caseState.progress.chapter,request);
    const terms=debate && !topic && !options.心声 && !options.画外 && !/^[（(]/u.test(text) && !trialEvidenceRequest(text)
      ? testimonyTerms(text,options.核心词) : [];
    for(const [page,literal] of beats.entries()){
      if(stage.caseStill?.key==='review' && (player || actor && !options.画外))stage.clearCaseStill();
      stage.stepCaseScore();
      // ChoiceEvidence blocks playback. The receipt belongs to the first
      // line *after* the answer, never the question or an earlier bookmark.
      if(pendingQuestion){
        const {progress}=caseState;
        recordState({...caseState,progress:{...progress,done:[...progress.done,pendingQuestion.key]}});
        pendingQuestion=undefined;
      }
      const current={kind:'speech',player,speaker:actor?actorNames.get(actor):name,thought:options.心声 || text.startsWith('（'),offstage:options.画外,text:literal,
        scene:stage.scene,explicitScene,sceneEstablished:stage.scene===establishedRoom,
        previous:lines.at(-1),penultimate:lines.at(-2)};
      if(page===beats.length-1 && caseState && !stage.reenact && stage.mode==='审判庭' &&
          !scriptedStep && (!statementTurn || testimony) && (!deduction || conclusionBeat))
        recordState(appleCustody(caseState,{...current,text:cleanText}));
      const cue=handset && !confirmed && !deduction && !stage.reenact && !player && !current.thought &&
        caseState.progress.chapter===hearing.chapter && (stage.mode==='审判庭' || stage.scene==='审判庭') &&
        executionCue(literal,current.speaker,nominee,actorNames);
      if(voteAnnounced && !cue?.called && /开始(?:执行)?处刑|处刑开始|宣布散庭|审判落幕|被幽闭|处刑结束/u.test(literal)){
        requestConfirmation();
        if(original && !deduction && confirmed)return;
      }
      if(caseState && !sweep && !stage.reenact && !locationBeat && !deduction && !statementTurn && !scriptedStep){
        if(jump && !player && (!caseOpening.legacyJump || /第[六6]天|热气球|米莉亚.{0,6}惩罚室/u.test(literal))){
          recordState(caseOpening.legacyJump ? jumpToSecond(caseState) : jumpToIncident(caseState,activity));
          trialCase=trialCaseName(caseState.progress.chapter);
          jump=false;
        }
        if(!jump && (activity?.id==='skip' || caseOpening.legacyJump))recordState(skipTimeStep(caseState,current));
        if(activity?.id!=='skip' && !caseOpening.legacyJump)recordState(relationshipStep(caseState,current,review?undefined:activity));
        if(story && !player && !name && atNoahDoor(activity))recordState(observedCare(caseState,activity,[...lines,current]));
        if(story?.dailyVersion===1 && !activity && stage.mode==='日常'){
          const chapterId=caseState.progress.chapter;
          const allowStepTo=nextPhase=>!writerAuthoritative ||
            (writerDecision.kind==='forward' && writerDecision.targetIndex>=trackPhaseIndex(chapterId,nextPhase));
          if(!writerAuthoritative || writerDecision.kind==='forward'){
            const next=eveningPage(caseState,current,playerName);
            if(next && allowStepTo(next.progress?.story?.phase))recordState(enterTime(caseState,next));
          }
          if(caseState.progress.story?.phase==='Adv09')recordState(corridorStep(caseState,current,floor.playerTurn?.text,playerName));
          if(caseState.progress.story?.phase==='Adv10')recordState(paintingReceipt(caseState,floor.playerTurn?.text,lines,current,playerName));
          if(!writerAuthoritative || writerDecision.kind==='forward')
            recordState(tourPage(caseState,floor.playerTurn?.text,lines,current,playerName));
        }
        if(caseState.progress.story?.phase==='Adv06' && !options.画外)recordState(readCellRules(caseState,current,playerName));
        if(story && !activity && stage.mode==='日常' &&
            (!writerAuthoritative || (writerDecision.kind==='forward' &&
              writerDecision.targetIndex>trackPhaseIndex(caseState.progress.chapter,caseState.progress.story?.phase))) &&
            reachedEveningAnchor(caseState,current,playerName,baseline?.advVersion===1)){
          recordState(finishAnchor(caseState,[]));
          eveningAnchor=lines.length;
        }
        recordState(narrativeStep(caseState,current,activity));
        recordState(ritualDisclosureStep(caseState,current));
        settlePersonal(current,lines.length,false,options.画外);
      }else if(courtReply && !stage.reenact && !conclusionBeat && !scriptedStep &&
        (testimony || deduction && caseState.progress.done.includes('outcome'))){
        settlePersonal(current,lines.length,false,options.画外);
      }
      // Old replies predate case receipts. Allow visible document discoveries
      // without retroactively staging an investigation or changing a fate.
      if(!caseState && legacyOpening && !stage.reenact){
        for(const marker of caseCandidatesForBeat(legacyOpening,current)){
          const entries=caseEventStage(marker)?.book;
          if(entries?.length!==1 || !['Map','Note'].includes(entries[0].category))continue;
          legacyOpening=reachCaseEvent(legacyOpening,marker);
          stateTimeline.push({beat:lines.length,state:legacyOpening});
        }
      }
      // A demand for proof cannot itself establish a new exhibit. This also
      // covers a deputy attaching a book update to the question's own line.
      const markers=markersAtLine(current).filter(marker=>!topic ||
        !caseEvents[marker.chapter]?.events[marker.key]?.book?.some(d=>d.category==='Clue'));
      if(cue?.published){
        // A warden's announcement alone cannot unlock private footage.
        // When this hearing has a verdict, wait for reachCaseEvent below.
        const key=hearing.chapter==='Act01_Chapter04'?'provisional':'verdict';
        if(!withMemories || !caseEvents[hearing.chapter].events.verdict ||
            hearing.done.includes('verdict'))voteAnnounced=true;
        if(caseEvents[hearing.chapter].events[key] && !markers.some(m=>m.key===key))
          markers.push({chapter:hearing.chapter,key});
      }
      for(const marker of markers) {
        if(!marker || stage.reenact || (marker.key==='debate' && stage.mode!=='审判庭')) continue;
        if(handset && marker.chapter===hearing.chapter && marker.key==='outcome' && !confirmed){
          // Never let “宣判” on the call itself publish a later profile early.
          if(cue || !(voteAnnounced || hearing.done.includes('verdict')))continue;
          requestConfirmation();
          if(original && !deduction && confirmed)return;
        }
        // A summons cannot double as the court declaration on the same line.
        if(['open','debate'].includes(marker.key) && caseTimeline.at(-1)?.beat===lines.length)continue;
        if(locationBeat && caseEventStage(marker)?.book?.some(d=>d.category==='Clue' &&
          (d.version===0 ? !caseState.book.Clue?.[d.id] : (caseState.book.Clue?.[d.id]||0)!==d.version-1)))continue;
        const reached=reachCaseEvent(caseState,marker);
        if(reached===caseState)continue;
        // The native Adv23 profile update follows the assembly notification.
        // Only its public, undetermined-cause revision belongs on this page.
        if(marker.key==='lounge' && marker.chapter==='Act01_Chapter01' && caseOpening?.handbookRevision===2 &&
           !reached.progress.divergent && reached.progress.done.includes('discovery')){
          const victim=reached.dossier.prisoners.Noah;
          if(victim?.alive===false && victim.fate_event && !victim.death_cause &&
             (victim.profile_version??0)<5 && (reached.book?.Profile?.Noah??0)<5)
            markers.push({chapter:marker.chapter,key:'book.Adv23.197',confirmOnly:true});
        }
        if(handset && marker.key==='verdict' && !confirmed)voteAnnounced=true;
        const confirmedAfterSight=marker.key.startsWith('discovery') &&
          caseState.progress.done.includes(marker.key.replace('discovery','sighting'));
        recordState(reached);
        trialCase=trialCaseName(marker.chapter);
        const event=caseEventStage(marker);
        const index=caseTimeline.length;
        caseTimeline.push({beat:lines.length,marker,state:caseState});
        // A bookmark on a court cue resumes here. Select its own score first
        // so the previous BGM never starts underneath the incoming title.
        const courtCue=marker.key==='open' || marker.key==='debate';
        if(!courtCue)emit('FloorCaseEvent',{Index:index});
        if(['nextCycle','finalTrial','epilogue'].includes(marker.key)){
          stage.modeTo('日常');
          stage.chapter=marker.chapter;
          debateActive=false;
          lastProof=undefined;
        }
        if(!event.still && stage.caseStill && (stage.caseStill.chapter!==marker.chapter ||
          ['call','lounge','announce','investigate','preVote','summon','enter','open'].includes(marker.key)))stage.clearCaseStill();
        const backdrop=event.room || (!marker.suppressStill && !confirmedAfterSight && caseBackdrop(event.still,stage.scene));
        if(backdrop && sceneName(backdrop) && (stage.scene!==backdrop || event.still && stage.mode!=='日常')){
          stage.modeTo('日常');stage.room(backdrop);
          establishedRoom=backdrop;
        }
        if(!confirmedAfterSight)stage.applyCaseScore(marker,state,commands,{showStill:!marker.suppressStill});
        if(courtCue)emit('FloorCaseEvent',{Index:index});
        // The supplied close-up shows the lounge. Hold only for the warden's
        // announcement, never over a remote broadcast or a courtroom shot.
        if(automatic && marker.key==='announce' && actor==='Warden' && event.room==='会客厅' &&
           stage.scene===event.room && !marker.suppressStill && !stage.caseStill){
          stage.showCaseStill({chapter:marker.chapter,key:marker.key},cg.典狱长特写,1);
        }
        for(const clip of event.sfxs || (event.sfx ? [event.sfx] : []))emit('PlaySfxModified',{SfxPath:clip});
        if(marker.key==='open'){stage.openCourt([trialCase],options.画外?undefined:actor);debateActive=false;}
        if(marker.key==='debate'){stage.debateBanner(['开始']);debateActive=true;}
      }
      // When a witness delivers the finding, let the camera finish first,
      // then return to the witness for the line itself.
      if(stage.revealingScene && (actor || player))stage.clearCaseStill();
      if(stage.revealingScene)witnesses={room:stage.scene,subjects:caseEventStage(stage.caseStill)?.subjects};
      else if(witnesses && (player || name || explicitScene || stage.scene!==witnesses.room ||
        !stage.witnessReaction(literal,caseState?.dossier?.prisoners,witnesses.subjects)))witnesses=undefined;
      if(!name && !player && !current.thought && !current.offstage && !scriptedStep && !statementTurn)
        stage.narration(literal,current.previous);
      if(page===0 && actor)stage.speak(actor,options,debate && debateActive);
      if(lastProof && stage.mode==='审判庭' && !stage.reenact && actor===partner && /^(?:[“「])?(?:我有)?异议[！!。]/u.test(literal)){
        if(cutInBeat!==lines.length)stage.objection([name,'2']);
        lastProof=undefined;
      }
      // A long paragraph may span several pages. Keep looking for its literal
      // anchor there, but never carry an unused candidate into another speech.
      const showingClue=showPresentedClue();
      const id=nextId();
      textMap[id]=literal;
      lines.push({id,speaker:actor?actorNames.get(actor):name,text:literal,...(player?{player:true}:{}),music:state.music,...stage.context(),
        ...((stage.mode==='审判庭' || withMemories && activity?.actor==='Leia') && (current.thought || options.画外) && {thought:true}),
        ...(scriptedStep && {procedure:scriptedStep.key}),
        ...(stage.caseStill && {caseStill:stage.caseStill}),...(caseState?.progress.done.includes('debate') && {caseDebateActive:debateActive}),
        ...(stage.mode==='审判庭' && trialCase && {trialCase})});
      const claims=caseState && debateActive && courtAuthorized() && actor && !['Warden','Jailer'].includes(actor)
        ? terms.filter(term=>literal.includes(term)) : [];
      const side=debate && stage.shot.testimony && stage.shot.side;
      // Keep the submitted turn in the timeline for evidence, relationship
      // quotes and old bookmarks. Only the reply gets actual dialogue stops.
      if(player && options.userInput)lines.at(-1).userInput=true;
      else emit(debate?'PrintDebateText':'PrintTextModified',{AuthorId:player?'':actor||name,Text:{parts:[{id,text:literal}]},
        ...(side && {ScenePosition:[side==='居左'?71:29,50],Roll:side==='居左'?4:-4,FloorSide:side}),
        ...(claims.length && {FloorClaim:claims[0],FloorClaims:claims,FloorTrial:trialCase})});
      if(showingClue)emit('DestroySpawnedExtended',{Path:'Clue'});
      if(cue?.called && (voteAnnounced || hearing.done.includes('verdict')))requestConfirmation();
      const progress=caseState?.progress;
      if(progress?.chapter==='Act01_Chapter05' && progress.done.includes('outcome') && !progress.kilnShown &&
         !progress.divergent && !courtStatus(caseState).prevented && !stage.reenact && !player && !current.thought &&
         !actor && !statementTurn && entersKiln(literal)){
        emit('HidePrinter');
        recordState({...caseState,progress:{...progress,kilnShown:true}});
        if(expanded)courtMemory(bondTracks.Meruru);
        playStills(kilnScene);
      }
    }
    if(caseState && stage.mode==='审判庭' && !canRequestProof(request))blockedProofBeat=lines.length;
    if(!player && !statementTurn && !scriptedStep && !deduction && !investigation && !options.心声 &&
        !options.画外 && !/^[（(]/u.test(text) && trialCase && stage.mode==='审判庭' && !stage.reenact){
      const clues=caseState?.book?.Clue;
      const progress=caseState?.progress;
      if(topic){
        // A deputy cue on the same line cannot change a fixed answer, or
        // revive a question that this particular branch must skip.
        const question=!progress.divergent && courtAuthorized() && debateActive &&
          trialQuestion(progress.chapter,progress.done,clues,request);
        if(question && evidence(trialCase,question.id))pendingQuestion=question;
        else blockedProofBeat=lines.length;
      }else{
        const clue=trialProofQuestion(text,trialCase,clues);
        if(clue)evidence(trialCase,clue);
      }
    }
  }
  emit('HideActors',{ActorIds:['MainBackground-Overlay']});
  const baseline=floor?.baseline;
  // Both the original play block and the writer's prose must respect
  // turns where the stage supplies its own controls or the scene is over.
  const allowChoices=!statementTurn && !deduction && !sweep && !activity?.bond && !baseline?.originalCue &&
    !baseline?.testimonyContext && !baseline?.deductionContext && !baseline?.investigationBrief &&
    !baseline?.caseCanOpen && baseline?.casePhase!=='裁决尾声' &&
    !(baseline?.caseMode==='查证' && ['搜查','召集','候庭'].includes(baseline.casePhase));
  const addChoice=label=>{
    if(choices.length<8 && isPlayerChoice(label) && !choices.includes(label))choices.push(label);
  };
  const visit=activity?.task && activity.actor && actorNames.get(activity.actor);
  const freshOuting=activity && !activity.continuing && (visit || activity.morning);
  const startScene=baseline?.stageMode==='审判庭' && sceneName(baseline.dayScene);
  const prose = floorProse(main);
  const opening=(body||prose).trimStart().replace(/^旁白\|/u,'');
  const prologue=!sweep && body?.trimStart().split(/\r?\n/).map(parseStageRow);
  // Compound dinner directions were printed as speech by older builds. Pin
  // the corrected reading on new replies so an old save keeps its page IDs.
  const turn=statementTurn || caseOpening?.dinnerThenRest ? undefined : floor?.playerTurn;
  const cuts=legacy || sweep?[]:mieParallelCuts(main,playerName);
  const plan=floorDialogue({body,main,prose,turn,name:playerName,legacy,faceCues,numberRows:cuts.length>0,dailyDialogue});
  if(sweep){
    // The skip has a real previous page for rewind, but opens at the receipt.
    // A brief can contribute words only, never commands, score tags or a verdict.
    const local=sweep.mode==='skip';
    plan.lead=local?'跳过调查，汇总剩下的记录。':'大家分头搜查，查完后一起核对。';
    plan.rows=local?[]:investigationBriefRows(plan.rows,caseState.dossier);
    plan.fallback=[];
  }
  const directedMie=!sweep && alignMie && !legacy && oldBody && alignMieDialogue(plan,{main,oldBody,turn,name:playerName,cuts});
  const alignment=directedMie || (!sweep && alignMie && !legacy && alignMieDialogue(plan,{main,turn,name:playerName,cuts}));
  const showCuts=cuts.length?parallelPlayer({cuts,play:floor.play===main?'':floor.play,alignment,faceCues,
    mainCount:proseDialogue(prose,playerName).length,playerName,emit,warnings,nextId,textMap,lines,pages,primary:stage,state}):null;
  if(visit)plan.rows=visitRows(plan.rows,visit);
  const firstSpeech=plan.rows.findIndex(r=>r.kind==='speech');
  const intro=firstSpeech<0?[]:plan.rows.slice(0,firstSpeech);
  const startCue=prologue?.[0]?.head==='场景'?prologue[0]:freshOuting && intro.find(r=>r.head==='场景');
  const initialScene=startCue && sceneName(startCue.args[0]);
  const firstRoom=!baseline?.stageMode && !baseline?.scene && (initialScene || entranceRoom(opening));
  const selectedRoom=startScene||sceneName(baseline?.scene)||firstRoom||'牢房';
  const wouldOpen=baseline?.stageMode==='审判庭' || (!baseline?.stageMode && selectedRoom==='审判庭');
  if(freshOuting){
    // Clear yesterday's shot even when today's meeting uses the same room.
    stage.start(activity.morning?'牢房':selectedRoom,{stageMode:'日常',playthrough:baseline?.playthrough,
      courtChapter:activity.morning?.progress.chapter || caseState.progress.chapter});
    state.music='无';
  }else if(story?.phase==='Adv06' && story.cellFree && selectedRoom==='牢房' && baseline?.chapterContext?.variant==='cellFree'){
    // A reroll can predate the phone fix. This opening is the locked solo
    // cell, so do not replay a caller from the immutable parent camera.
    stage.start(selectedRoom,{stageMode:'日常',courtChapter:caseState.progress.chapter});
  }else if(wouldOpen && !courtAuthorized())stage.start(startScene||'会客厅',{stageMode:'日常',playthrough:baseline?.playthrough});
  else stage.start(selectedRoom,caseState ? {...baseline,courtChapter:caseState.progress.chapter} : baseline);
  const held=!freshOuting && baseline?.caseStill;
  if(caseState && held && held.chapter===caseState.progress.chapter && caseState.progress.done.includes(held.key) &&
    !isPreventedCase(caseState.dossier,held.chapter)){
    const appearance=caseEventStage(held)?.still;
    if(appearance)stage.showCaseStill({chapter:held.chapter,key:held.key},appearance);
  }
  if(state.music!=='无')sound('music',state.music);
  else if(freshOuting && !intro.some(c=>c.head==='音乐'))sound('music',activity.morning?'清晨相伴':'日常');
  else if(!freshOuting && firstRoom && !body)sound('music','日常');
  if(!baseline?.stageMode && !baseline?.scene && courtAuthorized() && opensCourt(opening)){
    stage.modeTo('审判庭');if(!body && state.music==='无')sound('music','审判');
  }
  const firstRound=caseState && floor.playerTurn?.text===crossExamine && courtAuthorized() &&
    !stage.reenact && !caseState.progress.done.includes('debate') && plan.rows.some(r=>r.kind==='speech' && !r.player);
  const continuing=caseState && debateActive && courtAuthorized() && !stage.reenact && !statementTurn &&
    !deduction && !plan.rows.some(r=>['审问','案件','再演','举证'].includes(r.head));
  // A valid statement is still part of the hearing. Its two player lines
  // are inserted separately below. Never promote a forged or stale turn.
  const rebuttal=!!(testimony && debateActive && courtAuthorized() && !stage.reenact);
  if(firstRound || continuing || rebuttal)plan.rows=testimonyRows(plan.rows,caseState,firstRound,rebuttal);
  const duplicateControls=caseState && redundantCaseControls(plan.rows);
  const playerLine=(text,userInput=false)=>dialogue(playerName || '玩家',text,{userInput},false,true);
  // A sweep's local announcement, signed protagonist lines and actual
  // testimony belong to the performance, even though they share the portrait.
  if(plan.lead?.trim()) playerLine(plan.lead,!sweep);
  // A spoken inference is not an instruction or a case fact. Present the
  // selected object with its own words, without opening ChoiceEvidence twice.
  if(testimony){
    if(stage.mode!=='审判庭')stage.modeTo('审判庭');
    for(const [i,id] of testimony.materials.entries()){
      pendingClue=id;
      playerLine(testimony.testimonies[i]);
    }
  }
  const playerBeats=lines.length;
  // Only an exact, branch-checked booking can cross this boundary. The map
  // preview and the player's own text never change the parent node.
  const hasReply=plan.rows.some(r=>r.kind==='speech' && !r.player);
  if(activity?.morning && hasReply){
    const {dossier,progress}=activity.morning;
    stage.modeTo('日常');
    if(stage.scene!=='牢房')stage.room('牢房');
    establishedRoom='牢房';
    trialCase=trialCaseName(progress.chapter);
    recordState({...caseState,dossier,progress});
    const first=plan.rows[firstSpeech];
    const alreadyAwake=first?.speaker==='旁白' && !first.player && entranceRoom(first.text)==='地下过道' &&
      /清晨|早晨|晨光|早上/u.test(first.text);
    if(!alreadyAwake)dialogue('','第'+progress.startDay+'天清晨，牢门解锁。走廊里渐渐传来脚步声。');
  }
  // Reserve the slot from the first local beat (including a morning cut).
  // The separate, persistent switch is set only on the girl's return line.
  if(activity?.bond && !activity.continuing && hasReply){
    const {dossier}=caseState;
    recordState({...caseState,dossier:{...dossier,globals:{...dossier.globals,pendingActivity:activity.id}}},playerBeats);
  }
  // Use the selected destination when the director supplied no establishing shot.
  if((activity?.task || (story || activity?.morning) && activity?.room) && !activity.continuing && !initialScene && !entranceRoom(opening) &&
      plan.rows.some(r=>r.kind==='speech' && !r.player)){
    const dest=sceneName(({庭院:'中庭',惩罚室外:'惩罚室过道'})[activity.room] || activity.room);
    if(dest && stage.mode==='日常' && stage.scene!==dest){
      stage.room(dest);
      establishedRoom=dest;
    }
  }
  if(story && plan.rows.some(r=>r.kind==='speech' && !r.player)){
    if(story.phase==='Adv22')showLiveStream();
    const answer=careAnswer(caseOpening,activity,floor.playerTurn?.text);
    if(answer){
      passage(null,answer.speaker,answer.text);
      recordState(heardCare(caseState,answer.id),lines.length-1);
    }
  }
  if(firstRound){
    if(stage.mode!=='审判庭')stage.modeTo('审判庭');
    scriptedStep={key:'debate'};
    const host={Act02_Chapter05:'二阶堂希罗',Act02_Chapter06:'月代雪'}[caseState.progress.chapter] || '典狱长';
    dialogue(host,'现在开始质证。请说出你亲眼见到的事。');
    scriptedStep=undefined;
  }
  if(deduction && plan.rows.some(r=>r.kind==='speech' && !r.player)){
    if(debateActive){stage.debateBanner(['结束']);debateActive=false;}
    for(const row of deduction.beats){
      if(original && row.events.includes('outcome') && voteAnnounced){
        requestConfirmation();
        if(caseState.progress.done.includes('outcome'))continue;
      }
      conclusionBeat=row;
      if(row.sfx)emit('PlaySfxModified',{SfxPath:row.sfx});
      dialogue(row.speaker,row.text);
    }
    conclusionBeat=undefined;
    if(caseState.progress.done.includes('outcome') && establishedRoom!==dismissal){
      stage.modeTo('日常');
      stage.room(dismissal);
      establishedRoom=dismissal;
    }
    if(caseState.progress.done.includes('outcome'))plan.rows=dismissalRows(plan.rows,caseState.dossier);
  }
  const settleVisit=byStop && investigation && investigation.id!=='court' && hasReply;
  if(investigation && !sweep && hasReply){
    stage.modeTo('日常');
    stage.room(investigation.room);
    establishedRoom=investigation.room;
    for(const row of investigation.beats){
      if(stage.caseStill?.key==='review')stage.clearCaseStill();
      // V1 had a single receipt. Map visits otherwise retain the native
      // item-by-item timing, including when a typed action got one earlier.
      locationBeat=settleVisit ? {events:row.events.filter(k=>k==='review')} : row;
      dialogue(row.speaker,row.text);
    }
    locationBeat=undefined;
    if(!settleVisit && !investigation.free && investigation.beats.length)
      recordState(investigationStep(caseState,investigation.id),lines.length-1);
  }
  // Only a validated map appointment owns the recollection. The local
  // prologue and return do not settle an AI event or count as evidence.
  if((activity?.bond || withMemories && activity?.id==='memory.Leia') && !activity.continuing && hasReply){
    const actor=activity.actor,scene=bondScenes[actor];
    stage.modeTo('日常');
    stage.room(scene.room);
    establishedRoom=scene.room;
    const words=(text,face)=>{
      stage.speak(actor,face?{表情:face}:{},false);
      scriptedLine(actor,text,{memory:true});
    };
    if(activity.bond){
      scriptedLine('',scene.lead,{memory:true});
      words(scene.start,scene.startFace);
    }else if(!native)words('这段台词，小时候我每天都在妈妈的病床边练。');
    // Drop the speaker and the last caption before the first CG starts loading.
    emit('HidePrinter');
    const previous=state.music;
    sound('music','无');
    stage.pair('无');
    if(activity.bond || native)playOriginal(bondPresentation(bondTracks[actor]),true);
    else{
      playStills(leiaChildhood,{memory:true});
      sound('music','无');
    }
    if(previous!=='无')sound('music',previous);
    if(activity.bond){
      stage.room(scene.room);
      words(scene.end,scene.returnFace);
      recordState(finishBondMemory(caseState,actor),lines.length-1);
    }else{
      if(!native)words('我说要保护妈妈。可每次说到最后，还是忍不住求她看我一眼。');
      const {dossier}=caseState;
      recordState({...caseState,dossier:{...dossier,globals:{...dossier.globals,leiaChildhood:true}}},lines.length-1);
      if(!native)words('今天就把这把椅子留给你。让我用自己的声音，再念一遍吧。');
    }
  }else if(activity?.id==='memory.Leia' && !activity.continuing && plan.rows.some(r=>r.kind==='speech' && !r.player)){
    stage.room('娱乐室');
    emit('HideAllCharacters');
    for(const [frame,words] of [
      ['200_1','蕾雅关掉电视。漆黑的屏幕只映出两把并排的椅子。她说，小时候病房里的电视也是这样。'],
      ['200_2','直到某一天，屏幕亮了。母亲的眼睛跟着画面里的人动了一下。'],
      ['200_3','那是蕾雅第一次想站到舞台中央。那时候她想要的观众，只有一个人。'],
    ]){
      emit('ModifyBackgroundExtended',{Id:'Stills',AppearanceAndTransition:frame,ScenePosition:[50,50,2]});
      dialogue('',words);
    }
    emit('HideActors',{ActorIds:['Stills']});
    dialogue('莲见蕾雅','今晚不演王子了。能不能请你留下来，听我用自己的声音念一遍？');
  }
  function speech(beat) {
    const {speaker,options,thought,debate}=beat;
    if(beat.player){if(!statementTurn)playerLine(beat.text);return;}
    if(speaker==='旁白'){
      if(recoveredTemplate && activity?.bond && !activity.continuing)recoverBondFace(stage,activity.actor,beat.text);
      if(beat.reaction && debateActive && courtAuthorized())stage.reactionShot(beat.reaction);
      dialogue('',beat.text);return;
    }
    if(!validSpeaker(speaker,playerName,{legacy})){warnings.push('无效发言人');return;}
    const text=thought&&source===main&&!beat.text.startsWith('（')?'（'+beat.text+'）':beat.text;
    if(debate && !beat.autoDebate && stage.mode!=='审判庭')warnings.push('日常舞台使用普通对白');
    // Existing bookmarks count the original, paginated rebuttal pages.
    dialogue(speaker,text,options,debate&&stage.mode==='审判庭'&&!stage.reenact,false,
      rebuttal && (beat.autoDebate || baseline?.hearingRevision===1));
  }
  const mainStart=lines.length;
  // Single unified pre-render adjudication: combines writer's targetClock,
  // program's hard ceiling, and deputy variable review BEFORE rendering prose
  // or settling rewards, so stage, stats, saves and next-floor history agree.
  const preReviewVisible=review && freeAvailable && !activity && !sweep && !statementTurn && !stage.reenact
    ? plan.rows.filter(r=>r.kind==='speech' && !r.player && !r.thought && !r.options?.画外)
        .map(r=>r.text.replace(/\s+/gu,'')).join('')
    : '';
  const preReviewApplied=Boolean(preReviewVisible && review.quotes.every(q=>preReviewVisible.includes(q.replace(/\s+/gu,''))));
  const adjudication=writerProgress && caseOpening && !activity && !sweep && !statementTurn && !investigation && !deduction && !caseOpening.legacyJump
    ? adjudicateFloorTime({
        curClock:caseOpening.dossier.globals,
        writerClock:!reportInfo?.invalid ? reportInfo?.targetClock : null,
        ceiling:floorCeiling,
        review,reviewApplied:preReviewApplied,
        freeAvailable,storyPhase:story?.phase,
      })
    : {suppressFuture:false,allowedClock:null,reason:'none'};
  const clampOvershoot=Boolean(adjudication.suppressFuture && !sweep && !statementTurn && !investigation && !deduction);
  if(clampOvershoot)changes.length=0;
  if(!clampOvershoot){
  showCuts?.((plan.rows[firstSpeech]?.ordinal ?? 1)-1);
  for(const beat of contextualFaceRows(plan.rows,stage)){
    if(original && confirmed && !deduction)break;
    if(beat.kind==='speech'){
      speech(beat);pendingCase.length=0;
      if(beat.ordinal)showCuts?.(beat.ordinal);
      continue;
    }
    const {head,args}=beat,name=args[0];
    if(head==='进度')continue;
    if(story && activity?.id!=='skip' && (['开庭','举证','审问','再演'].includes(head) ||
      head==='模式' && name==='审判庭'))continue;
    if(statementTurn && ['开庭','再演','过场'].includes(head))continue;
    if((statementTurn || deduction || investigation) && ['案件','场景','模式','机关图','CG','举证','审问'].includes(head))continue;
    if(duplicateControls?.has(beat))continue;
    if(stage.caseStill && ['单人','同框','分镜','叠镜','手势','表情','脸色','神态','走位','镜头','机关图'].includes(head)){
      if(!stage.revealingScene && !(stage.caseStill.key==='review' && ['单人','同框','分镜','叠镜'].includes(head)))continue;
      stage.clearCaseStill();
    }
    if(head==='案件'){pendingCase.push(args);continue;}
    if(stage.reenact && ['镜头','分屏','异议','机关图','CG','审问'].includes(head)){
      warnings.push('先收起案情再演再切庭审画面');continue;
    }
    if(head==='场景'){
      const scene=sceneName(name);
      if(scene)establishedRoom=scene;
      if(!scene)warnings.push('未知场景');
      else if(scene==='审判庭'){
        if(!courtAuthorized()){
          if(stage.mode==='日常' && scene!==stage.scene)stage.room(scene);
          explicitSceneOnBeat=true;
          continue;
        }
        if(stage.mode==='日常' && scene!==stage.scene)stage.room(scene);stage.modeTo('审判庭');explicitSceneOnBeat=true;
      }
      else {stage.modeTo('日常');if(scene!==stage.scene)stage.room(scene);explicitSceneOnBeat=true;}
      continue;
    }
    if(['音乐','环境音'].includes(head)){
      if(head==='音乐' && (stage.caseStill || stage.revealMusicRows>0))continue;
      const kind=head==='音乐'?'music':'ambient',table=kind==='music'?music:ambient;
      const resolved=kind==='music'?(lookup(musicAliases,name)??name):name;
      if(resolved==='无'||lookup(table,resolved))sound(kind,resolved);
      else if(kind==='music' && stage.mode==='日常' && (visit || activity?.morning)){
        const replacement=dailyMusic(name,activity?.morning);
        if(state.music!==replacement)sound('music',replacement);
      }else warnings.push('未知声音');
      continue;
    }
    if(head==='音效'){
      const resolved=lookup(sfxAliases,name)??name;
      if(lookup(sfx,resolved))emit('PlaySfxModified',{SfxPath:sfx[resolved]});else warnings.push('未知音效');
      continue;
    }
    if(head==='CG'||head==='机关图'){
      const diagram=head==='机关图', id=diagram?'Tricks':'Stills', plate=lookup(diagram?tricks:cg,name);
      if(!diagram && caseState && bondStills.has(plate))continue;
      if(!diagram && caseState && eventStills.has(plate))continue;
      // The director can know the CG number without being able to insert
      // another copy through a model-generated alias before the local cue.
      if(!diagram && native && (original || activity?.actor==='Leia' || floor.baseline?.verdictHandoff) &&
          verdictStills.has(plate))continue;
      if(name==='无'){
        if(!diagram && stage.caseStill)stage.clearCaseStill();
        else emit('HideActors',{ActorIds:[diagram?'Tricks-Front':id]});
      }else if(plate){
        if(!diagram)stage.clearCaseStill();
        emit('ModifyBackgroundExtended',{Id:id,...(diagram?{SubId:'Front'}:{}),AppearanceAndTransition:plate,ScenePosition:[50,50,2]});
      }
      else warnings.push('未知'+head);
      continue;
    }
    if(head==='模式'){if(name==='审判庭' && !courtAuthorized())continue;stage.modeTo(name);explicitSceneOnBeat=true;continue;}
    if(head==='开庭'){
      if(caseState)continue;
      const c=stage.openCourt(args);if(c)trialCase=c;explicitSceneOnBeat=true;continue;
    }
    if(head==='审问'){
      if(caseState && (!courtAuthorized() || stage.mode!=='审判庭' || !caseState.progress.done.includes('debate') ||
        (name==='开始' && debateActive) || (name==='结束' && !debateActive)))continue;
      stage.debateBanner(args);if(name==='开始'||name==='结束')debateActive=name==='开始';continue;
    }
    if(head==='震屏'){stage.shake(args);continue;}
    if(head==='火焰'){stage.courtFire(args);continue;}
    if(head==='过场'){stage.transition(args);continue;}
    if(head==='对话样式'){stage.printerStyle(args);continue;}
    if(head==='举证'){evidence(name,args[1]);continue;}
    if(head==='走位'){stage.walk(args);continue;}
    if(head==='单人'||head==='同框'){
      // The first-person player has a dialogue portrait, never a standing slot.
      const names=String(name||'').split(/[,，、]/u).map(s=>s.trim());
      const others=names.filter(s=>!isPlayerSpeaker(s,playerName));
      if(others.length!==names.length && stage.mode==='日常'){
        if(others.length===1)stage.solo(others[0]);
        else stage.pair(others.join(',') || '无');
      }else if(head==='单人')stage.solo(name);
      else stage.pair(name);
      continue;
    }
    if(['手势','表情','脸色','神态'].includes(head)){stage.directVisible(head==='脸色'?'神态':head,args);continue;}
    if(head==='再演'){
      const replay=stage.reenact;
      stage.replay(args);
      if(replay && name==='谢幕' && !stage.reenact)sound('music','投票结果');
      continue;
    }
    if(stage.mode!=='日常' && ['收镜','分镜','叠镜'].includes(head)){
      warnings.push('庭内收回对质用 分屏|无，收起再演用 再演|收镜');continue;
    }
    if(head==='收镜'){
      if(name==='上层'||name==='全部')stage.closePanel(name==='全部');else warnings.push('未知日常收镜范围');
      continue;
    }
    if(head==='分镜'||head==='叠镜'){
      if(name==='无'&&head==='分镜')stage.closePanel();else stage.openPanel(actorId(name),args[1],{},false,head==='叠镜');
      continue;
    }
    if(head==='分屏'){stage.split(args);continue;}
    if(head==='镜头'){stage.camera(args);continue;}
    if(head==='异议'){stage.objection(args);cutInBeat=lines.length;continue;}
    if(head==='选项'){
      if(allowChoices && args.length===1)addChoice(name);
      continue;
    }
  }
  if(allowChoices)for(const label of floorChoices(main,{includeAction:choices.length===0}))addChoice(label);
  }
  const mainEnd=lines.length;
  // The last real line stays at its original index, including in old saves.
  // Only the new local beat after a successful choice earns the receipt.
  if(pendingQuestion && courtAuthorized() && !stage.reenact){
    scriptedStep={key:'proof',local:true};
    dialogue(caseState.progress.chapter.startsWith('Act02_')?'二阶堂希罗':'樱羽艾玛',pendingQuestion.response);
    scriptedStep=undefined;
  }
  if(!clampOvershoot && (!original || !confirmed || deduction))showCuts?.(Infinity);
  if(!clampOvershoot && lines.length===playerBeats)for(const beat of plan.fallback)speech(beat);
  const asking=/[?？][”」』]*$/u.test(lines.at(-1)?.text.trim());
  const waitingForPlayer=()=>choices.length>0 || asking;
  const performed=lines.slice(playerBeats).some(l=>!l.player && !l.procedure && l.text.trim());
  if(!clampOvershoot && lines.length===playerBeats && !pages.length && sweep?.mode!=='skip')
    dialogue('',sweep?'未收到可核对的简报，手册保持原状。可从地图重新选择。':'本楼没有可播放的对白。');
  if(voteAnnounced)requestConfirmation();
  if(lines.at(-1)?.execution){
    choices.length=0;
    if(!exit && withMemories && stage.mode==='日常' && establishedRoom==='会客厅' &&
        caseState.progress.done.includes('outcome') && /^Act01_Chapter0[12]$/.test(hearing.chapter))
      passage(null,'','回到会客厅，有人把椅子一把一把推回桌下。没有人说话。');
  }
  if(showPresentedClue()){emit('HidePrinter');emit('Wait',{WaitMode:1.2});emit('DestroySpawnedExtended',{Path:'Clue'});}
  // A booked visit belongs to the performed slot. finishActivity may move
  // the clock to another period on this very page. Recheck the reservation
  // against the opening, then record the scene before that single AP debit.
  if(booked && performed && !clampOvershoot && !reportInfo?.invalid && mainEnd>mainStart &&
     caseState && !caseState.progress.divergent && !stage.reenact){
    const visit=advWindow({...baseline,caseChapter:caseState.progress.chapter,caseMode:'日常',casePhase:'日常',
      calendarTime:caseState.dossier.globals,progress:caseState.progress,advSeen:caseState.progress.advSeen});
    if(visit?.id===visitId)recordState(reachedAdv(caseState,visit,lines.slice(mainStart,mainEnd),
      reportInfo?.progress,true,baseline),lines.length-1);
  }
  if(caseState && !sweep && !statementTurn && (lines.length>playerBeats || clampOvershoot)){
    const previous=caseState;
    const startDay=previous.dossier.globals.day,startPhase=story?.phase;
    // Unified daily passage emitter shared by writer-driven transitions,
    // overshoot clamping, and legacy fallbacks.
    // Under writerProgressVersion===1: prefer the writer's structured beat
    // attribute (<progress at="N"> / beat="N"); fall back only to an
    // unambiguous dawn-opening narrator beat (never prospective/memory lines).
    // Legacy saves (!writerProgress) keep their exact original replay behavior.
    const findDawnBeat=()=>{
      if(!writerProgress)return -1;
      if(Number.isInteger(reportInfo?.transitionBeat) && reportInfo.transitionBeat>=1 && lines.length>mainStart){
        return Math.min(lines.length-1,mainStart+reportInfo.transitionBeat-1);
      }
      for(let i=mainStart;i<lines.length;i++){
        const l=lines[i];
        if(l.player || l.thought || l.offstage || l.memory || l.reenact || l.procedure || l.speaker)continue;
        const t=l.text.trim();
        if(/^(?:次日|第二天|翌日)(?:的)?清晨/u.test(t) &&
           !/闹钟|定在|约定|打算|计划|想起|回忆|梦见|如果|要是|假如|[？?「『“"]/u.test(t))return i;
        if(t.includes('牢门的锁舌弹开了'))return i;
      }
      return -1;
    };
    const commitDailyMorning=(morning)=>{
      const dawnBeat=findDawnBeat();
      if(dawnBeat>=0){
        const beforeDawn=stateTimeline.findLast(entry=>entry.beat<dawnBeat)?.state || caseOpening;
        const dawnState=enterTime(beforeDawn,morning);
        for(const entry of stateTimeline){
          if(entry.beat>=dawnBeat)entry.state=enterTime(entry.state,morning);
        }
        const atIndex=stateTimeline.findIndex(entry=>entry.beat>=dawnBeat);
        if(atIndex<0)stateTimeline.push({beat:dawnBeat,state:dawnState});
        else if(stateTimeline[atIndex].beat>dawnBeat)stateTimeline.splice(atIndex,0,{beat:dawnBeat,state:dawnState});
        caseState=enterTime(caseState,morning);
        return;
      }
      if(caseState.progress.story?.phase==='Adv09'){
        const midnight={...caseState.progress,story:{...caseState.progress.story,sleeping:true}};
        recordState(enterTime(caseState,{day:1,period:'深夜',progress:midnight}),lines.length-1);
      }
      if(morning.progress.story.contact==='Ema')passage('牢房','樱羽艾玛','早上好。雪莉约我吃过早饭去转转，你要来吗？');
      else passage('牢房','','第二天清晨，牢门的锁舌弹开了。');
      choices.length=0;
      recordState(enterTime(caseState,morning),lines.length-1);
    };
    const emitDailyPassages=(beforePhase)=>{
      const now=firstChapter(caseState.progress);
      if(!now)return false;
      let emitted=false;
      if(now.phase==='Adv16' && beforePhase!=='Adv16'){passage('食堂','','第三天晚餐的铃声响了。食堂里又摆上了餐盘。');emitted=true;}
      if(now.phase==='Adv19' && beforePhase!=='Adv19'){passage('牢房','','晚餐前，过道里传来两个人的脚步声。');emitted=true;}
      if(now.phase==='Adv20' && beforePhase!=='Adv20'){passage('食堂','','晚饭刚结束，奈叶香在门外叫住了大家。');emitted=true;}
      if(now.phase==='Adv22' && beforePhase!=='Adv22'){
        // Adv21 is private. A stream notification is public, its contents are not.
        passage(null,'','晚上九点，手机亮起了三人联动直播的通知。');
        showLiveStream();
        passage(null,'','十点的就寝铃响了，过道里一扇扇门落了锁。');
        recordState(finishAnchor(caseState,[]));
        emitted=true;
      }
      if(emitted)choices.length=0;
      return emitted;
    };
    if(clampOvershoot){
      // Writer's future progression was rejected by deputy review (stay/slot/morning)
      // or exceeded the hard timeline ceiling: future prose & rewards are already
      // suppressed; execute ONLY the adjudicated time step and stop passage.
      if(adjudication.reason==='review-veto'){
        passage(null,'','本楼时间复核未通过跨时段推进，舞台保持在当前时段。');
        warnings.push('副 API 复核未通过本楼跨时段推进，已跳过未成立的未来正文与结算。');
      }else if(freeAvailable){
        const stepped=adjudication.allowedClock
          ? stepWorldTimeline(caseState,adjudication.allowedClock,{nextSlot,enterTime,nodeId,readDossier,PrisonModel,jumpToSecond})
          : null;
        if(stepped){
          if(previous.dossier.globals.day===4 && stepped.dossier.globals.day>=5 && isPreventedCase(stepped.dossier,'Act01_Chapter01'))
            passage('食堂','莲见蕾雅','诺亚君，这边！我帮你留了位置。');
          recordState(stepped,lines.length);
          const emitted=emitDailyPassages(startPhase);
          if(!emitted){
            const g=stepped.dossier.globals;
            passage(null,'',adjudication.reason==='review-clamp'
              ? '本楼时间复核仅确认推进至第'+g.day+'天'+g.period+'，舞台停靠在此刻。'
              : floorCeiling?.stopPhase==='incident'
                ? '时间推进至第'+g.day+'天'+g.period+'，已抵达本案临界时段。可留在现场推进案情，或从地图确认进入案件。'
                : '时间已推进至本轮上限（'+floorCeiling.label+'），主线在此停靠。');
          }
        }else{
          passage(null,'','当前已处于'+floorCeiling.label+'临界时段，无法直接跨过。请留在当下处理，或从地图确认后续推进。');
        }
        warnings.push(adjudication.reason==='review-clamp'
          ? '副 API 复核限制了本楼时间跨度，已跳过超出范围的正文与结算。'
          : '本楼时间进度超出可达上限（'+floorCeiling.label+'），已截停并跳过越界正文与结算。');
      }else if(story && story.phase!=='free'){
        if(floorCeiling?.stopPhase==='Adv10'){
          const advJump=resolveAdvTransition(caseState,{adv:'Adv10',kind:'日常'},{lines:[],nextAnchor,firstMorning,enterTime});
          if(advJump)commitDailyMorning(advJump);
        }else{
          passage(null,'','当前处于关键节点（'+floorCeiling.label+'），无法直接跨过。请按眼下局势继续推进。');
        }
        warnings.push('本楼时间进度超出可达上限（'+floorCeiling.label+'），已截停并跳过越界正文与结算。');
      }
      choices.length=0;
    }else{
    settlePersonal(null,lines.length-1,true);
    const trust=changes.find(e=>e?.action==='trust' && e.id===activity?.actor)?.options;
    const waiting=waitingForPlayer();
    // Only the end of the writer's displayed text owns the decision. A clock
    // suggestion can spend one free slot, never replace a native activity or
    // jump over a compulsory scene. Parallel prose and the player's draft are
    // not independent sources of facts.
    let advanceReviewedSlot=false,reviewApplied=false;
    if(review&&performed&&!stage.reenact&&mainEnd>mainStart&&
       freeTimeView(caseState.dossier,caseState.progress).available){
      const visible=lines.slice(mainStart,mainEnd).filter(l=>!l.player&&!l.thought&&!l.offstage&&!l.procedure&&!l.memory&&!l.reenact)
        .map(l=>l.text.replace(/\s+/gu,'')).join('');
      if(review.quotes.every(q=>visible.includes(q.replace(/\s+/gu,'')))){
        reviewApplied=true;
        recordState(settleCaseReview(caseState,review),mainEnd-1);
        // Resting on the critical night would itself start discovery. A
        // clock-only suggestion may not decide whether anyone died.
        const critical=review.chapter==='Act01_Chapter01'&&review.day===4&&review.period==='傍晚'&&
          !caseState.progress.done.some(k=>k==='rescue'||k==='expired')&&!isPreventedCase(caseState.dossier,review.chapter);
        // A new question can hold the clock in legacy saves without undoing a rescue.
        // Under writerProgressVersion===1, pausing mid-scene for the player's answer
        // (trailing question or end-of-floor choices) NEVER rolls back elapsed time.
        advanceReviewedSlot=(writerProgress?true:!waiting)&&!activity&&!critical&&review.time!=='stay';
      }
    }
    // The writer chooses the handoff in the progress line. When deputy variable
    // review succeeded on this floor, it takes priority so time settles once;
    // when review is off or failed, fall back to the writer's legal progress.
    const ending=reportInfo?.progress;
    const soloAdvance=!reviewApplied && solo && performed && !stage.reenact && mainEnd>mainStart &&
      ending?.kind==='空白时间' && !ending.adv && !ending.part &&
      (receiptText===main || (writerProgress ? Boolean(caseOpening.writerProgressEnd) : body===playBlock(receiptText)?.[1])) &&
      baseline.caseChapter===caseState.progress.chapter && !caseState.progress.divergent &&
      baseline.calendarTime.day===caseState.dossier.globals.day &&
      baseline.calendarTime.period===caseState.dossier.globals.period &&
      freeTimeView(caseState.dossier,caseState.progress).available &&
      ((caseOpening.soloAdvVersion===2 || writerProgress)
        ? reportInfo.advance && lines.slice(mainStart,mainEnd).some(l=>!l.player && !l.procedure && !l.memory && !l.reenact && l.text.trim())
        : soloBoundary(solo,prologue.findLast(row=>row.kind==='speech' || row.kind==='plain' && row.text.trim()),lines[mainEnd-1]));
    const resolvedTargetClock=writerProgress
      ? effectiveReviewTarget(caseState.dossier.globals,reportInfo?.targetClock,review,reviewApplied)
      : null;
    let timelineStepped=false;
    if(!story && !activity && (soloAdvance || advanceReviewedSlot)){
      if(writerProgress && resolvedTargetClock){
        const stepped=stepWorldTimeline(caseState,resolvedTargetClock,{nextSlot,enterTime,nodeId,readDossier,PrisonModel,jumpToSecond});
        if(stepped){recordState(stepped,lines.length-1);timelineStepped=true;}
      }else{
        activity={id:'rest',idle:true,writerClock:true};
      }
    }
    // Unified authoritative progress handling on scripted daily tracks:
    // - 'stay': respect writer's explicit stay (no legacy regex override).
    // - 'forward': walk legal stage settlements to target and run unified passages.
    // - 'none': fall back cleanly to legacy prose regexes.
    if(writerDecision.kind==='stay' && performed && !stage.reenact){
      // Writer explicitly held current stage; keep choices and current clock intact.
    }else if(writerDecision.kind==='forward' && performed && !stage.reenact){
      const advJump=resolveAdvTransition(caseState,reportInfo.progress,{lines,nextAnchor,firstMorning,enterTime,targetClock:reportInfo.targetClock});
      if(advJump){
        if(startDay===1 && advJump.day===2 && advJump.progress?.story?.phase==='Adv10'){
          commitDailyMorning(advJump);
        }else{
          recordState(enterTime(caseState,advJump),lines.length-1);
          emitDailyPassages(startPhase);
        }
      }
    }else if(eveningAnchor>=0){
      // Don't count the same action again at floor end. Only a later, actual
      // dismissal can release the evening after an on-page arrival at dinner.
      const after=lines.slice(eveningAnchor+1);
      if(caseState.progress.story?.phase==='Adv08' && after.length &&
          !sceneWait(caseState.progress.story,undefined,undefined,false,'',after,playerName)){
        recordState(finishAnchor(caseState,after),lines.length-1);
        choices.length=0;
      }
    }else if(returning && caseState.progress.story?.phase==='Adv06'){
      // Already crossed on the arrival line. No second advance from a tag alone.
      choices.length=0;
    }else if(story?.dailyVersion===1 && ['Adv08','Adv09'].includes(story.phase) && !activity){
      const text=floor.playerTurn?.text;
      const holdSleep=writerProgress?asking:waiting;
      const sleeping=performed && !holdSleep && (caseOpening.dinnerThenRest || nightRest(text)) &&
        reachesSleep(lines,playerName);
      const report=reportInfo.invalid?undefined:reportInfo.progress;
      if(performed && caseState.progress.story?.phase==='Adv08' && (sleeping ||
          !sceneWait(story,'Adv08',report,holdSleep,'',lines,playerName,false))){
        recordState(finishAnchor(caseState,lines,report),lines.length-1);
      }
      if(caseState.progress.story?.phase==='Adv09' && sleeping){
        const night=caseState.progress;
        const midnight={...night,story:{...night.story,sleeping:true}};
        recordState(enterTime(caseState,{day:1,period:'深夜',progress:midnight}),lines.length-1);
        commitDailyMorning(firstMorning(caseState,lines));
      }
    }else if(story?.dailyVersion===1 && !activity &&
        (['Adv10','Adv11'].includes(story.phase) || Object.hasOwn(tourTitles,story.phase))){
      const step=performed && tourStep(caseState,floor.playerTurn?.text,lines,
        reportInfo.invalid?undefined:reportInfo.progress,waiting,playerName,story);
      if(step)recordState(enterTime(caseState,step),lines.length-1);
    }else if(story && activity?.id!=='skip'){
      // The native clock, appointments and compulsory scenes own settlement.
      const {invalid,progress:report}=reportInfo;
      if(!invalid && story.phase==='Adv06' && !caseState.progress.story?.cellFree){
        recordState(settleCellRulesReport(caseState,report,lines,playerName),lines.length-1);
      }
      const lounge=settleLounge(story,lines,report,invalid,playerName);
      const freeWait=writerProgress && story.phase==='free' ? false : waiting;
      const hold=lounge ? !lounge.complete : activity?.id!=='rest' && (invalid && story.phase!=='free' ||
        sceneWait(caseState.progress.story || story,floor.baseline?.chapterContext?.focus,report,report?freeWait:(writerProgress && story.phase==='free'?false:choices.length>0),
          floor.playerTurn?.text,lines,playerName,caseOpening.dinnerThenRest));
      if(performed && firstChapter(caseState.progress)){
        if(story.phase==='free'){
          if(!activity){
            activity=acceptedOuting(caseOpening,floor.playerTurn,lines,freeTimeView(caseOpening.dossier,caseOpening.progress));
            if(!activity && writerProgress && resolvedTargetClock && (soloAdvance || advanceReviewedSlot)){
              const before=caseState.dossier.globals;
              const stepped=stepWorldTimeline(caseState,resolvedTargetClock,{nextSlot,enterTime,nodeId,readDossier,PrisonModel,jumpToSecond});
              if(stepped){
                if(before.day===4 && stepped.dossier.globals.day>=5 && isPreventedCase(stepped.dossier,'Act01_Chapter01'))
                  passage('食堂','莲见蕾雅','诺亚君，这边！我帮你留了位置。');
                recordState(stepped,lines.length-1);timelineStepped=true;
              }
            }else if(!activity&&(soloAdvance || advanceReviewedSlot&&!hold))activity={id:'rest',idle:true,writerClock:true};
            if(activity && caseState.dossier.prisoners[activity.actor]?.affection>
              caseOpening.dossier.prisoners[activity.actor]?.affection)activity={...activity,awarded:true};
          }
          if(activity){
            const activityHold=writerProgress && activity.id==='rest' ? false : hold;
            let next=finishActivity(caseState,activity,nodeId,lines,trust,activityHold);
            const before=caseState.dossier.globals,after=next.dossier.globals;
            const care=next.progress.story?.care;
            if(before.day===1 && after.day===2){
              if(activity.id==='rest')recordState(sleepPage(caseState),lines.length-1);
              if(care && !care.learned && atNoahDoor(activity)){
                const helper={Leia:'蕾雅',Ema:'艾玛',Noah:'诺亚'}[care.by];
                passage('牢房','','安安在门边晃了一下。'+helper+'扶稳她，送她去了医务室。');
                next=heardCare(next,'witness');
                recordState({...caseState,progress:next.progress},lines.length-1);
              }
              passage('牢房','樱羽艾玛','早上好。雪莉约我吃过早饭去转转，你要来吗？');
            }else if(before.day===4 && after.day===5 && isPreventedCase(next.dossier,'Act01_Chapter01')){
              if(activity.id.startsWith('hour.') && !caseState.progress.done.includes('rescue')){
                passage(null,'',activity.actor==='Leia'?'九点的提示音响起时，蕾雅刚和你排完最后一遍。':
                  '直到九点，诺亚才放下画笔，把给你画的肖像翻了过来。');
                // The intervention is real at nine. Tomorrow's AP is not.
                recordState({...next,dossier:{...next.dossier,globals:{...after,day:4,period:'深夜',ap:0}}},lines.length-1);
              }
              passage('食堂','莲见蕾雅','诺亚君，这边！我帮你留了位置。');
            }
            recordState(next,lines.length-1);
          }else if(!timelineStepped)recordState(contactAt(caseState,lines),lines.length-1);
        }else if(lounge && hold){
          const {progress}=caseState,{loungeSide,...previousStory}=progress.story;
          recordState({...caseState,progress:{...progress,story:{...previousStory,...lounge}}},lines.length-1);
        }else if(!hold){
          const dismissed=finishAnchor(caseState,lines,report);
          // If the player explicitly slept / waited till morning from Adv08
          // (e.g. "吃完回房睡觉" or "等到天亮"), carry across Day 1 evening into Day 2 morning.
          if(story.phase==='Adv08' && firstChapter(dismissed.progress)?.phase==='free' &&
             dismissed.dossier.globals.day===1 && !waiting &&
             (caseOpening.dinnerThenRest || explicitOvernightTurn(floor.playerTurn?.text))){
            const slept=finishActivity(dismissed,{id:'rest',idle:true},nodeId,lines,undefined,false);
            if(slept.dossier.globals.day===2){
              recordState(sleepPage(dismissed),lines.length-1);
              passage('牢房','樱羽艾玛','早上好。雪莉约我吃过早饭去转转，你要来吗？');
            }
            recordState(slept,lines.length-1);
          }else recordState(dismissed,lines.length-1);
        }
        const now=firstChapter(caseState.progress);
        const emitted=emitDailyPassages(startPhase);
        // Preserve valid end-of-floor choices when advancing via writer's internal
        // clock rest (not a real map booking) and no local passage intervened.
        const realActivity=activity && !activity.writerClock;
        if((!hold && (realActivity || (!writerProgress && story.phase!=='free'))) || (!emitted && soloAdvance && now?.phase!=='free'))
          choices.length=0;
      }
    }else if((!activity?.mapSlot||performed) && (!activity?.morning || caseState.progress.chapter===activity.morning.progress.chapter))
      recordState(finishActivity(caseState,activity,nodeId,lines,trust,waiting),lines.length-1);
    if(story && performed && caseState.progress.story?.phase==='case' && !caseState.progress.done.includes('discovery')){
      passage('牢房','','第五天清晨，牢门刚开，隔壁传来一声尖叫。');
      scriptedStep={key:'discovery'};
      dialogue('','赶到门前的人确认，城崎诺亚已经遇害。');
      scriptedStep=undefined;
    }
    if(previous.progress.chapter!==caseState.progress.chapter){
      stage.room('会客厅');
      dialogue('樱羽艾玛','大家都到齐了吧？早饭时说的事，我们一起商量一下！');
      if(!caseState.dossier.globals.expired_cases?.Act01_Chapter01)
        dialogue('','诺亚把画册搁在桌上，蕾雅从旁边拉开了两把椅子。');
    }else if(!story && previous.dossier.globals.day===4 && caseState.dossier.globals.day===5 && isPreventedCase(caseState.dossier,'Act01_Chapter01')){
      stage.room('食堂');
      dialogue('莲见蕾雅','诺亚君，这边！我帮你留了位置。');
    }
    }
  }
  if(sweep && !stage.reenact && (sweep.mode==='skip' || hasReply && mainEnd>mainStart)){
    // Dry-run all events first. Expose only the final result, on one printed
    // page. In particular a review in the batch never starts a site CG.
    let next=caseState;
    const markers=sweep.receipt.events.map(key=>({chapter:caseState.progress.chapter,key}));
    for(const marker of markers)next=reachCaseEvent(next,marker);
    for(const id of sweep.sites)next=investigationStep(next,id);
    if(markers.every(m=>next.progress.done.includes(m.key)) && investigationView(next)?.complete){
      stage.clearCaseStill();
      dialogue('',sweep.receipt.text);
      const beat=lines.length-1;
      // Bind the summary to its receipt beat. The next page may already
      // be the evening (or midnight) summons by the time ACU becomes ready.
      const {day,period}=next.dossier.globals;
      lines[beat].investigationReport={notes:sweep.notes,mode:sweep.mode,clock:{day,period}};
      for(const marker of markers)caseTimeline.push({beat,marker,state:next});
      recordState(next,beat);
    }else dialogue('','尚缺必要记录，请先返回地图核对。');
  }else if(investigation?.free && hasReply && mainEnd>mainStart && !stage.reenact && investigationView(caseState)){
    locationBeat=investigation.receipt;
    if(locationBeat)dialogue('',locationBeat.text);
    if(investigation.complete && (!locationBeat || locationBeat.events.every(k=>caseState.progress.done.includes(k))))
      recordState(investigationStep(caseState,investigation.id),lines.length-1);
    locationBeat=undefined;
  }else if(settleVisit && mainEnd>mainStart && !stage.reenact && investigationView(caseState)){
    locationBeat=investigationCompletion(caseState,investigation);
    if(locationBeat){
      dialogue('',locationBeat.text);
      recordState(investigationStep(caseState,investigation.id),lines.length-1);
    }
    locationBeat=undefined;
  }
  // Append missing procedure only at the end of this floor. Never insert
  // beats before a bookmarked line or commit events until their printed page.
  if(automatic && caseState && lines.length>playerBeats && !stage.reenact){
    for(const step of mandatoryCaseSteps(caseState)){
      scriptedStep=step;
      if(step.room && stage.scene!==step.room && stage.mode==='日常')stage.room(step.room);
      dialogue(step.speaker,step.text);
      scriptedStep=undefined;
    }
    if(investigationView(caseState) || lines.at(-1)?.procedure)choices.length=0;
  }
  if(!clampOvershoot && caseState && baseline?.advVersion===1 && !baseline.advVisit && !reportInfo?.wrongChapter && hasReply && mainEnd>mainStart &&
      caseState.progress.chapter===baseline.caseChapter && !caseState.progress.divergent &&
      (!deduction || confirmed && caseState.progress.done.includes('outcome'))){
    // A scoped map report can only belong to a checked booking above, never
    // to the next period just opened by that same activity.
    const report=reportInfo && !reportInfo.invalid && !(activity?.mapSlot && reportInfo.progress?.chapter)
      ? reportInfo.progress : undefined;
    recordState(reachedAdv(caseState,sceneWindow,lines.slice(mainStart,mainEnd),report,writerProgress,baseline),lines.length-1);
  }
  // Play the compact sequence, but keep the original numbering for bookmarks
  // and for children which already point into this reply. Include the trailing
  // hidden notes in the final page so a completed parent stays completed.
  let sourceBeats;
  if(alignment && mainEnd-mainStart===alignment.indices.length){
    const {indices,count}=alignment;
    sourceBeats=lines.map((_,i)=>i<mainStart?i:i<mainEnd?mainStart+indices[i-mainStart]:i+count-indices.length);
  }
  let display=lines;
  if(pages.length)({lines:display,sourceBeats}=mergeParallelPages(lines,pages,caseTimeline,stateTimeline,sourceBeats,mainStart));
  if(sourceBeats){
    sourceBeats[display.length-1]=lines.length-1+alignment.count-alignment.indices.length;
    // Several inline cuts can share a single old row. Never save two new
    // pages at the same ordinal when that old layout cannot be recovered.
    if(pages.length && sourceBeats.some((n,i,a)=>i && n<=a[i-1]))sourceBeats=undefined;
  }
  const effectiveHistory=clampOvershoot
    ? display.slice(playerBeats).filter(l=>!l.player && l.text?.trim())
        .map(l=>l.speaker?l.speaker+'：'+l.text:l.text).join('\n')
    : undefined;
  return {path,track:{path,commands,labels:[],textMap},lines:display,choices,warnings,directed:source!==main || !!directedMie,caseTimeline,stateTimeline,
    ...(exit && (!coda || canPlayCoda) && confirmed && caseState.progress.done.includes('outcome') && {advEnd:true}),
    ...(sourceBeats && {sourceBeats}),
    ...(effectiveHistory!==undefined && {effectiveHistory}),
    ...(bondHandoff || expanded && lines.some(row=>row.execution && row.native) ? {bondHandoff:true} : {}),
    ...(testimony && {testimony}),
    endDebateActive:debateActive && courtAuthorized()};
}

export function caseOpeningForSave(save) {
  const baseline=save.aiFloor?.baseline;
  return {progress:recoverLounge(openingCaseProgress(save,baseline),baseline),book:save.aiBook || {},dossier:save.aiDossier,
    ...(save.mapActionVersion===1 && {mapActionVersion:1}),
    ...([1,2].includes(save.soloAdvVersion) && {soloAdvVersion:save.soloAdvVersion,...(save.soloAdvEnd && {soloAdvEnd:save.soloAdvEnd})}),
    ...(save.writerProgressVersion===1 && {writerProgressVersion:1,...(save.writerProgressEnd && {writerProgressEnd:save.writerProgressEnd})}),
    ...(hasStoryTime(save) && {storyTimeVersion:save.storyTimeVersion}),
    ...(save.storyEventOnly===true && {storyEventOnly:true}),
    ...(save.storyEventVersion===2 && {storyEventVersion:2}),
    ...(save.relationshipVersion===1 && {relationshipVersion:1}),
    // Match floorBaseline's playable chapter boundary. A pre-chapter
    // greeting or an old status-only compatibility turn keeps its dialect.
    ...(save.relationshipHistoryVersion===1 && (baseline?.caseChapter || baseline?.firstChapterStart) &&
      {relationshipHistoryVersion:1}),
    ...(save.dinnerThenRest===true && {dinnerThenRest:true}),
    ...(save.writerDialogue===true && {writerDialogue:true}),
    ...(save.dailyDialogue===true && {dailyDialogue:true}),
    ...(save.mixedDialogue===true && {mixedDialogue:true}),
    ...(save.handbookRevision===2 && {handbookRevision:2}),
    ...([1,2,3].includes(save.investigationRevision) && {investigationRevision:save.investigationRevision}),
    ...([1,2].includes(save.memoryVersion) && {memoryVersion:save.memoryVersion}),
    ...(save.format===2 && save.aiCaseProgress && {automatic:true}),
    ...(save.eventVersion===1 && {timed:true}),...(save.legacyJump && {legacyJump:true})};
}

export function reachedCaseState(save,beat,compiled) {
  const opening=caseOpeningForSave(save);
  if(beat<0)return opening;
  if(!compiled){
    compiled=compileAiFloor(save.aiFloor,save.nodeId,save.aiCaseProgress ? {caseOpening:opening} : {legacyOpening:opening});
    beat=reachedDialogueBeat(compiled,beat);
  }
  return (compiled.stateTimeline || compiled.caseTimeline).findLast(entry=>entry.beat<=beat)?.state || opening;
}

export function storedDialogueBeat(ai,beat){
  return ai?.sourceBeats?.[beat] ?? beat;
}

// A historical branch can point to the Japanese line *before* a reward.
// Only inherit effects that had already been reached at that position.
export function reachedDialogueBeat(ai,beat){
  return ai.sourceBeats?.findLastIndex(index=>index<=beat) ?? beat;
}

// Old bookmarks stored only the ordinal of a page. Align the old spoken lines
// in sequence before saving the repaired ordinal, so repeated NPC lines also resume correctly.
export function restoredDialogueBeat(save,current) {
  const beat=Number.isSafeInteger(save.aiBeat) ? Math.max(0,save.aiBeat) : 0;
  if(current.sourceBeats){
    const next=current.sourceBeats.findIndex(index=>index>=beat);
    return next<0?current.lines.length-1:next;
  }
  if (!beat || save.aiDialogueVersion===1) return Math.min(beat,current.lines.length-1);
  const old=compileAiFloor(save.aiFloor,save.nodeId,{legacy:true}).lines;
  const key=line=>JSON.stringify([line.speaker,line.text]);
  const positions=new Map();
  for (let i=current.lines.length-1;i>=0;i--) {
    const k=key(current.lines[i]);
    if (!positions.has(k)) positions.set(k,[]);
    positions.get(k).push(i);
  }
  let found=-1;
  for (const [i,line] of old.entries()) {
    const matches=positions.get(key(line));
    while (matches?.length && matches.at(-1)<=found) matches.pop();
    if (matches?.length) {
      found=matches.pop();
      if (i>=beat) break;
    }
  }
  return Math.max(0,found);
}

export function restoredDialogueDossier(save,lines,profileName) {
  const dossier=save.aiDossier, g=dossier?.globals;
  if (g?.identity_reveal?.node!==save.nodeId) return dossier;
  for (const event of floorEvents(blocks(save.aiFloor).source)) {
    if (event.action!=='reveal_identity' || event.options.identity!==g.player_identity) continue;
    const beat=confirmedIdentityBeat(lines,event.options,profileName || save.aiFloor.playerTurn?.name);
    if (beat<0) continue;
    if (beat===g.identity_reveal.beat) break;
    return {...dossier,globals:{...g,identity_reveal:{...g.identity_reveal,beat}}};
  }
  return dossier;
}
