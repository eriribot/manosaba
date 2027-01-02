// 舞台状态与防剧透分支上下文投影：把当前可见画面、图鉴开关与稀疏角色进度整理给酒馆与主笔。
import {PrisonModel,visibleBranchBook,isPreventedCase,isExpiredCase} from './manosaba-prison-model.js';
import {participants,incidentRevisions} from './manosaba-case-routes.js';
import {playerOpeningPath,arrivalIntro} from './manosaba-player-arrival-legacy.js';
import {questioningPath} from './manosaba-player-opening.js';
import {relationshipSnapshot} from './manosaba-relations.js';
import {freeTimeView,activityDraft,calendarCheckpoint} from './manosaba-calendar.js';
import {dateLabel,conflictingTime} from './manosaba-story-time.js';
import {investigationView} from './manosaba-investigation.js';
import {publicStageBaseline,storedDialogueBeat,visibleCoverBeat} from './manosaba-ai-compiler.js';
import {verdictMemories} from './manosaba-execution.js';
import {hearingActions} from './manosaba-deduction-ui.js';
import {openingCaseProgress,mvuVariables} from './manosaba-case-events.js';
import {handbookSwitches} from './manosaba-handbook.js';
import {actorNames,courtChapter,trialCaseName} from './manosaba-ai-protocol.js';
import {replayAsset} from './manosaba-ai-direction-data.js';

// The host can add wrappers and apply preset regexes before generation.
// Use a literal from the last displayed page, not a raw byte or line index.
export function courtReadLimit(current){
  const {ai,aiBeat,node}=current;
  if(!node?.id || !Number.isSafeInteger(aiBeat) || aiBeat<0 || aiBeat>=ai.lines.length-1)return;
  const spoken=ai.lines.slice(0,aiBeat+1).filter(row=>!row.player && !row.procedure && !row.execution && row.text);
  const anchor=Array.from(spoken.at(-1)?.text.trim() || '').slice(-64).join('');
  const count=anchor ? spoken.reduce((n,row)=>n+row.text.split(anchor).length-1,0) : 0;
  return {nodeId:node.id,beat:storedDialogueBeat(ai,aiBeat),anchor,count};
}

// Keep this sparse and detached from the dossier. A later profile may also
// recap a prevented case, even after the original incident page was filtered.
export function branchLoreState(caseState) {
  const {dossier}=caseState, globals=dossier?.globals;
  const profiles=visibleBranchBook(caseState).Profile;
  // Act 2 starts several scenes before the handbook refreshes Hiro v1.
  // Ignore only the old book's contribution, preserving explicit events.
  const awaitingReset=caseState.progress?.chapter==='Act02_Chapter01' && profiles?.Hiro===1;
  const result={};
  if(globals?.meruru_exposed===true)result.meruruExposed=true;
  if(globals?.yuki_awakened>0)result.yukiAwakened=globals.yuki_awakened;
  for(const chapter of Object.keys(globals?.prevented_cases || {})){
    if(isPreventedCase(dossier,chapter))
      (result.blockedCases??=[]).push(chapter.slice(4,5)+'-'+chapter.slice(-1));
  }
  for(const id of actorNames.keys()){
    const p=dossier?.prisoners?.[id], entry={};
    if(profiles?.[id]>0)entry.profile=profiles[id];
    for(const field of ['gates_cleared','affection','trust','obsession','bond_overwrite']){
      if(p?.[field]>0)entry[field]=p[field];
    }
    if(Number.isFinite(p?.vigilance) && p.vigilance!==30)entry.vigilance=p.vigilance;
    const previousPage=awaitingReset && p?.profile_version>0 && p.profile_version===entry.profile;
    const witch=(p?.witch_factor ?? 0)-(previousPage ? p.story_witch_added ?? 0 : 0);
    if(witch>0)entry.witch_factor=witch;
    const fate=PrisonModel.fateOf(p);
    if(fate!=='alive' && (!previousPage || p.fate_event===true))entry.fate=fate;
    if(Object.keys(entry).length)(result.characters??={})[id]=entry;
  }
  const pairs=relationshipSnapshot(dossier)?.yuri;
  for(const [key,pair] of Object.entries(pairs || {})){
    // The first promise also needs an identifiable pair. A shared score of
    // 86 is a valid starting point, not evidence that the pair is absent.
    if(!pair.frozen)(result.pairs??={})[key]=pair.value;
  }
  return result;
}

export function caseEffects({progress,dossier},writer=false){
  if(!progress?.chapter||!dossier?.globals)return;
  const states={},alive=new Set();
  for(const chapter of Object.keys(incidentRevisions)){
    if(chapter.slice(0,5)!==progress.chapter.slice(0,5)||chapter>progress.chapter)continue;
    const id=chapter[4]+'-'+chapter.at(-1);
    if(isExpiredCase(dossier,chapter)){
      states[id]='expired';
      for(const actor of participants(chapter))if(incidentRevisions[chapter][actor].length)alive.delete(actor);
    }
    if(!isPreventedCase(dossier,chapter))continue;
    states[id]='resolved';
    if(writer)for(const actor of participants(chapter)){
      const p=dossier.prisoners?.[actor];
      if(p?.unlocked&&p.profile_version>0&&PrisonModel.fateOf(p)==='alive')alive.add(actor);
    }
  }
  if(Object.keys(states).length)return {states,...(alive.size&&{alive:[...alive]})};
}

// Only the local generation hook requests lore. In particular the generic
// get-context postMessage, navigation and MVU refresh never receive it.
export function buildStageContext(deps, forWriter=false) {
  const {current,linkedScene,ui,activeProfile,stageFailed,editingProfile,controls,saveMenu,speechDialog,currentIdentity,visibleBranch}=deps;
  const result = {
    scene:current?.path || linkedScene || ui.scene.value || '',
    mode:current?.mode || ui.mode.value,
    phase:'loading', lineId:'', speaker:'', text:'', choices:[]
  };
  const profile = current?.run ? current.run.playerProfile : current ? current.profile : activeProfile;
  // Before meeting Ema the cast must not see the protagonist's profile.
  // The host still needs the opaque save ID to pin the right user on reload.
  if (current?.profile?.id) result.playerProfileId=current.profile.id;
  const round=current?.run?.flow.dossier?.globals.playthrough;
  if(round===1 || round===2)result.playthrough=round;
  if (current?.run || profile) result.playerIdentity=currentIdentity();
  if (profile) {
    result.playerProfileId = profile.id;
    const {name,appearance,personality,description} = profile;
    result.playerProfile = {name,appearance,personality,description};
  }
  if (stageFailed) return {...result,phase:'error'};
  if (editingProfile) return {...result,phase:'interaction'};
  if (!document.body.dataset.ready || current?.loading || current?.turningPage) return result;
  const covered=controls.isOpen() || saveMenu.isOpen() || ui['story-prompt'].open;
  if (!current) return {...result,phase:covered?'interaction':'title'};
  const page=current.ai?.lines[current.aiBeat];
  const beat = visibleCoverBeat(page?.mainView || page,current.run?.performance?.composer);
  let caseState;
  if(current.floorSave?.aiCaseProgress) {
    caseState=visibleBranch(current);
    result.caseBeat=storedDialogueBeat(current.ai,current.aiBeat);
    if(current.bondHandoff)
      result.bondParentBeat=result.caseBeat;
  } else if (current.floorSave?.aiFloor && current.run?.flow.dossier?.player) {
    // Legacy replies have a restored dossier but no record of reached case
    // events. Share only its public player fields, without marking a case beat.
    const {player}=mvuVariables({dossier:current.run.flow.dossier});
    result.stat_data={manosaba:{player}};
  } else if(current.run && !current.ai) {
    const page=current.pageIndex<current.pages.length-1 ? current.pages[current.pageIndex]?.state : null;
    const flow=page?.flow || current.run.flow, trial=page?.trial || current.run.trial.state;
    const pos=openingCaseProgress({run:{flow,trial,row:current.row}});
    caseState={progress:pos,dossier:flow.dossier,book:trial.book};
    if(flow.path===questioningPath && flow.vars?.playerRoute===true)result.firstChapterStart=true;
    result.caseDebateActive=Boolean(trial.debating);
  }
  const chapter=courtChapter(beat?.courtChapter || current.path?.split('/')[0]);
  if(chapter)result.courtChapter=chapter;
  if(beat?.trialCase)result.trialCase=beat.trialCase;
  else if(/_Trial\d+$/u.test(current.path) && chapter)result.trialCase=trialCaseName(chapter);
  if (beat) Object.assign(result,{background:beat.background,music:beat.music,cast:[...beat.cast],
    ...(beat.caseStill && {caseStill:beat.caseStill}),...(typeof beat.caseDebateActive==='boolean' && {caseDebateActive:beat.caseDebateActive}),
    stageMode:beat.stageMode,dayScene:beat.dayScene,dayPlacements:beat.dayPlacements,placements:beat.placements,shot:beat.shot,reenact:beat.reenact,
    choices:current.finished && !current.statFxPlaying && current.pageIndex===current.pages.length-1 ? hearingActions(caseState,current).choices : []});
  else if(current.run?.performance)Object.assign(result,publicStageBaseline(current.run.performance,current.run.flow));
  if(current.run)result.handbook=handbookSwitches(caseState?.book ?? current.run.trial.state.book);
  if(caseState){
    if(current.ai && current.finished && current.aiBeat===current.ai.lines.length-1)
      result.caseDebateActive=current.ai.endDebateActive;
    const manosaba=mvuVariables(caseState,result);
    const {chapter_manager,trial_state}=manosaba;
    // This public projection belongs to the visible beat, even after seeking.
    result.stat_data={manosaba};
    if(forWriter)result.loreState=branchLoreState(caseState);
    const effects=caseEffects(caseState,forWriter);
    if(effects)result.caseEffects=effects;
    result.relationships=relationshipSnapshot(caseState.dossier);
    result.caseChapter=caseState.progress.chapter;
    result.playthrough=chapter_manager.playthrough;
    if((current.ai?.advEnd || /^Act01_Chapter0[12]$/.test(result.caseChapter)) && current.ai?.caseTimeline.some(e=>e.marker.key==='outcome' && e.marker.chapter===result.caseChapter &&
        e.beat<=current.aiBeat))result.verdictHandoff=true;
    if(forWriter && current.ai){
      result.advVersion=1;
      if(caseState.progress.advSeen?.length)result.advSeen=[...caseState.progress.advSeen];
      if(caseState.progress.story)result.scriptedDay=true;
      if(result.verdictHandoff && current.ai.advEnd)result.advHandoff=true;
    }
    // Pass only a completed, local cut to the immediately following request.
    const cutActor=verdictMemories[result.caseChapter]?.actor ||
      (result.caseChapter==='Act01_Chapter05' && caseState.progress.kilnShown?'Meruru':undefined);
    if(cutActor && current.ai && caseState.progress.done.includes('outcome')){
      const end=current.ai.lines.findLastIndex(row=>row.native && row.execution);
      if(end>=0 && end<=current.aiBeat)result.memoryHandoff=cutActor;
    }
    if (caseState.dossier?.globals?.calendarVersion) {
      result.calendarVersion=caseState.dossier.globals.calendarVersion;
      const calendar=freeTimeView(caseState.dossier,caseState.progress);
      if(forWriter&&current.ai&&calendar.available&&participants(caseState.progress.chapter).length)
        result.reviewSlot=1;
      if(!forWriter){
        result.calendarLabel=dateLabel(calendar.day)+' · '+calendar.period;
        if(!page?.parallel && conflictingTime(beat,calendar))result.timeConflict=true;
      }
      if(forWriter && current.ai && Number.isSafeInteger(result.caseBeat))
        result.calendarCheckpoint=calendarCheckpoint(caseState,calendar);
      const map=investigationView(caseState);
      result.calendarHint=map && forWriter
        ? '第'+calendar.day+'天'+calendar.period+'。'+map.hint
        : map?.hint || calendar.hint;
      if(calendar.companion)result.companionRoute=true;
      if(calendar.jumpTarget){
        result.jumpTarget=calendar.jumpTarget;
        result.skipDraft=activityDraft(calendar,'skip');
      }
    }
    result.caseDone=caseState.progress.done;
    if(caseState.progress.divergent)result.caseDivergent=true;
    result.caseMode=chapter_manager.mode;
    if(forWriter && current.ai && trial_state.open){
      const limit=courtReadLimit(current);
      if(limit)result.courtReadLimit=limit;
      if(result.caseChapter==='Act01_Chapter01' && caseState.progress.apple)
        result.appleCustody=caseState.progress.apple;
    }
    result.casePhase=chapter_manager.phase;
    result.caseCanOpen=trial_state.can_open;
    if(typeof result.caseDebateActive==='boolean')result.caseDebateActive=trial_state.debating;
    result.casePrevented=trial_state.prevented;
    result.noahRescued=isPreventedCase(caseState.dossier,'Act01_Chapter01');
    result.ownedClues=Object.keys(trial_state.evidence_unlocked);
  }
  if(result.reenact && !result.reenact.black){
    const asset=replayAsset(result.reenact.chapter,result.reenact.shot);
    const state=current.run?.performance?.timelines.get('Spawn-'+asset)?.state();
    if(state?.phase==='story')result.reenact={...result.reenact,storyTime:state.time};
  }
  const trial = current.run?.trial;
  // Menus hide dialogue and choices but do not change the pinned beat.
  if (covered) return {...result,phase:'interaction',choices:[]};
  if (speechDialog.open || current.statFxPlaying) return {...result,phase:'interaction'};
  if (trial?.isOpen()) {
    const choices = [...trial.modal.querySelectorAll('button.mt-choice:enabled,.mt-free-choice')].map(row => row.dataset.freeLabel || row.innerText.trim());
    return {...result,phase:choices.length ? 'choice' : 'interaction',choices};
  }
  result.phase = 'playing';
  if(page?.parallel || current.fromProgress){
    if(beat?.id)Object.assign(result,{lineId:beat.id,speaker:beat.speaker,text:beat.text});
    return result;
  }
  const debate = trial?.debate.querySelector('.mt-debate-line');
  if (debate && !trial.debate.hidden) {
    result.lineId = current.row?.id || '';
    result.speaker = debate.getAttribute('aria-label') || '';
    result.text = debate.innerText;
  } else if (!ui.dialogue.hidden) {
    result.lineId = ui.dialogue.dataset.textId || '';
    result.speaker = current.path === playerOpeningPath && current.row?.id === arrivalIntro && !current.spoken ? '' : ui.speaker.textContent;
    result.text = ui.words.innerText;
  }
  return result;
}
