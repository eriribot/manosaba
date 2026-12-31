import {translations, typeset} from './manosaba-scenario.js';
import {DialoguePrinter} from './manosaba-printer.js';
import {initManosabaMenu} from './manosaba-menu.js';
import {StoryRun, firstScene, secondScene, chapterOf, isMainScene} from './manosaba-run.js';
import {ScenePerformance} from './manosaba-performance.js';
import {promptStory} from './manosaba-interludes.js';
import {keepPoint, markOption, keepEnding, routeIndex, pointSave} from './manosaba-route-journal.js';
import {slotIndex, writeAutoSlot, writeManualSlot, readPlayerProfile, storePlayerProfile, saveRoute, restoreSaveRoute, routeLabels} from './manosaba-save-slots.js';
import {editPlayerProfile} from './manosaba-player-profile.js';
import {playerNameRuns,playerPicture} from './manosaba-player-entry.js';
import {playerOpeningPath,playerOpening,arrivalIntro,arrivalPlayerLines} from './manosaba-player-arrival-legacy.js';
import {meetingScene,meetingPath,playerMeeting,freeLine,questioningScene,questioningPath,playerQuestioning} from './manosaba-player-opening.js';
import {splitPlayerSpeech} from './manosaba-player-speech.js';
import {createSpeechEditor} from './manosaba-choice-input.js';
import {mountSaveMenu} from './manosaba-save-menu.js';
import {chatGamesEnabled,takeGame,switchGame,listGames,currentGame} from './manosaba-chat-games.js';
import {storyClock} from './manosaba-speed.js';
import {PrisonModel,visiblePlayerIdentity,isPreventedCase} from './manosaba-prison-model.js';
import {ritualAccess} from './manosaba-ritual-knowledge.js';
import './manosaba-stat-fx.js';
import {affectionGains,noteAnchor,playAffectionNotes} from './manosaba-affection-fx.js';
import {visitPrisoner} from './manosaba-visits.js';
import {mapCalendar,activityDraft,chosenActivity} from './manosaba-calendar.js';
import {firstChapter,chapterCaption} from './manosaba-first-chapter.js';
import {investigationView,investigationDraft} from './manosaba-investigation.js';
import {remainingInvestigation} from './investigation/scope.js';
import {investigationReport} from './manosaba-activity-map.js';
import {caseOpeningForSave,compileAiFloor,reachedCaseState,restoredDialogueBeat,restoredDialogueDossier,storedDialogueBeat} from './manosaba-ai-compiler.js';
import {bindExecutionText} from './manosaba-execution.js';
import {chooseDeduction,hearingActions} from './manosaba-deduction-ui.js';
import {crossExamine} from './manosaba-case-flow.js';
import {mvuVariables} from './manosaba-case-events.js';
import {tavernGame,historyReplay,openChatStore,chatSetting,saveProgress,readChat,updateChat,reportStorageError,
  checkChat,storageId,restoreAiSlot,hasRouteResume,waitForChatWrites} from './manosaba-tavern-store.js';
import {buildStageContext} from './manosaba-stage-context.js';
import {installTavernBridge,readFloorReplay as loadFloorReplay} from './manosaba-player-bridge.js';

const ui = Object.fromEntries([...document.querySelectorAll('[id]')].map(n => [n.id,n]));
const entryWindow = window.frameElement?.id === 'ma-handheld-stage' ? window.parent : window;
function replaceStageUrl(url) {
  history.replaceState(null,'',url);
  if (entryWindow !== window) entryWindow.history.replaceState(null,'',url);
}
document.body.classList.toggle('ma-card-stage',historyReplay || window.frameElement?.id==='ma-stage');
const audio = new GAL.ManosabaAudio({clock:storyClock});
const printer = new DialoguePrinter(ui.dialogue,ui.words,ui.speaker);
const scenes = new Map(), names = new Map();
const manualKey = 'manosaba-stage-bookmark-v1', autoKey = 'manosaba-stage-autosave-v2';
const progressKey = 'manosaba-story-global-v1';
const ritualEndings = {bad:'十三艘跳 · 处刑台惨案',single:'独善其身 · 单人私奔',true:'魔女安息 · 全员生还'};
let stage, composer, current, title, controls, authorStyles, cancelAutoWait;
let voiceEnabled = false, auto = false, log = [];
let linkedScene, routeGroup, endingHints, journalUnavailable = false;
let saveMenu, availableSlots = false;
let autoSaveWrites = Promise.resolve();
let stageFailed = false;
let lastResume, lastNode, syncNotice, syncNoticeTimer;
let retryNode, latestNodeId;
let activeProfile, displayedAvatar, editingProfile = false;
const {dialog:speechDialog,edit:editSpeech} = createSpeechEditor(ui.stage);
const portrait = ui['player-portrait'];
const statStarAsset = new URL('../assets/dossier/player-stats-star.png', import.meta.url).href;
const shownStatNodes = new Set();
const nodeIdPattern = /^(?:[0-9a-f]{32}|[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})$/i;
function replayEvent(type){
  if(historyReplay)window.parent.postMessage({channel:'manosaba.stage.v1',type},location.origin);
}
if(historyReplay){
  window.addEventListener('keydown',event=>{
    if(event.key!=='Escape')return;
    event.stopImmediatePropagation();
    event.preventDefault();
    replayEvent('replay-close');
  },true);
}
const isAiSave = b => Boolean(tavernGame && b?.aiFloor && typeof b.aiFloor.text === 'string' && nodeIdPattern.test(b.nodeId));

const stageContext = (forWriter=false,session=current) => buildStageContext({
  current:session, linkedScene, ui, activeProfile, stageFailed, editingProfile,
  controls, saveMenu, speechDialog, currentIdentity:()=>currentIdentity(session), visibleBranch,
}, forWriter);

function clearSaveNotice() {
  clearTimeout(syncNoticeTimer);
  if (!syncNotice) return;
  syncNotice.replaceChildren();
  delete syncNotice.dataset.state;
  delete syncNotice.dataset.fading;
}

function showSaveNotice(state, message) {
  clearSaveNotice();
  syncNotice.dataset.state = state;
  syncNotice.textContent = message;
  if (state === 'saved') {
    syncNoticeTimer = setTimeout(() => {
      syncNotice.dataset.fading = '';
      syncNoticeTimer = setTimeout(clearSaveNotice, 240);
    }, 2000);
  }
}

const readFloorReplay = id => loadFloorReplay(id, nodeIdPattern);
installTavernBridge({
  nodeIdPattern, ui, audio, speechDialog, isAiSave,
  getCurrent: () => current,
  getLastNode: () => lastNode,
  getAuto: () => auto,
  setAuto: value => { auto = value; },
  cancelAutoWait: () => cancelAutoWait?.(),
  scheduleAuto,
  pauseAuto,
  closeMenu:()=>controls.close(),
  stageContext,
  visibleBranch,
  validSave,
  start,
  submitCaseAction,
  showSaveNotice,
  clearSaveNotice,
  getRetryNode: () => retryNode,
  getSyncNotice: () => syncNotice,
  setSyncNotice: el => { syncNotice = el; },
  getStageFailed: () => stageFailed,
});

async function read(url, json = true, signal) {
  const name = new URL(url,location.href).pathname.split('/').pop();
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const response = await fetch(url,{signal});
      if (!response.ok) throw Object.assign(new Error('无法读取 ' + name + ' · HTTP ' + response.status),{status:response.status});
      return await (json ? response.json() : response.text());
    } catch (error) {
      signal?.throwIfAborted();
      if (!(error instanceof TypeError)) throw error;
      if (attempt) throw new Error('读取 ' + name + ' 时连接中断，请检查舞台服务后重连',{cause:error});
      await new Promise(resolve => setTimeout(resolve,350));
    }
  }
}
function stored(key) {
  if (tavernGame) {
    if (key === progressKey) return chatSetting('progress');
    return key === autoKey ? lastResume : null;
  }
  try { return JSON.parse(localStorage.getItem(key)); } catch { return null; }
}
function routeProgress(route) {
  if (route !== 'player') return stored(progressKey);
  return tavernGame ? chatSetting('progress.player') : stored(progressKey+'.player');
}
function persist(flow,route) {
  if (!flow?.vars) return;
  if (tavernGame) { saveProgress(flow.vars,route); return; }
  const progress = {...routeProgress(route)};
  for (const key of ['g_gameProgress','g_moviePlayed'])
    progress[key] = Math.max(progress[key] || 0,flow.vars[key] || 0);
  progress.g_playedCorrectChoice = (progress.g_playedCorrectChoice | 0) | (flow.vars.g_playedCorrectChoice | 0);
  try { localStorage.setItem(route === 'player' ? progressKey+'.player' : progressKey,JSON.stringify(progress)); } catch { /* The session remains playable. */ }
}
function chapterLabel(key) {
  const m = /^Act(\d+)_Chapter(\d+)$/.exec(key);
  return m ? '第' + Number(m[1]) + '幕 · 第' + Number(m[2]) + '章' :
    ({Player:'主角开局',Common:'共通结局',System:'系统',Debug:'调试'}[key] || key);
}
function sceneLabel(path) {
  if (path === playerOpeningPath) return '牢房点名';
  if (path === questioningPath) return '会客厅质问';
  const m = /_(Adv|Trial|Bad)(\d+)$/.exec(path);
  return m ? ({Adv:'剧情',Trial:'审判',Bad:'结局'}[m[1]] + ' ' + Number(m[2])) : path.split('/').pop();
}
function available(path) {
  return ui.mode.value === 'read' || isMainScene(path) || path.startsWith('Common/');
}
function fillScenes(selected) {
  const paths = [...scenes.keys()].filter(path => available(path) && chapterOf(path) === ui.chapter.value);
  ui.scene.replaceChildren(...paths.map(p => new Option(sceneLabel(p),p)));
  if (paths.includes(selected)) ui.scene.value = selected;
}
function directory(selected) {
  const groups = [...new Set([...scenes.keys()].filter(available).map(chapterOf))].sort();
  ui.chapter.replaceChildren(...groups.map(key => new Option(chapterLabel(key),key)));
  const group = chapterOf(selected || firstScene);
  if (groups.includes(group)) ui.chapter.value = group;
  fillScenes(selected);
}
function locationFor(session,path) {
  if (session.path === path) return;
  session.path = path;
  ui.mode.value = session.mode;
  if (path !== playerOpeningPath && path !== questioningPath) directory(path);
  const url = new URL(location.href);
  url.searchParams.set('scene',path);
  url.searchParams.set('mode',session.mode);
  if (session.journey) url.searchParams.set('play','1');
  else url.searchParams.delete('play');
  replaceStageUrl(url);
}
// Direct jumps and gosubs often revisit the same few tracks. Keep long playthroughs bounded.
function cached(load) {
  const entries = new Map();
  return key => {
    const result = entries.get(key) || load(key).catch(error => {
      if (entries.get(key) === result) entries.delete(key);
      throw error;
    });
    entries.delete(key);
    entries.set(key,result);
    if (entries.size > 8) entries.delete(entries.keys().next().value);
    return result;
  };
}
function line(row,scene) {
  const lang = ui.language.value;
  const text = (lang === 'zh' && scene.text.get(row.id)?.zh) || scene.track.textMap[row.id] || row.literal || row.id || '';
  const author = authorStyles[row.actor]?.[lang];
  return {text, lang, name:author?.text || names.get(row.actor)?.[lang] || row.actor || '',nameRuns:author?.runs};
}
// The title can be ready before a chat opens its native scene. Ask the
// card to reread its hint when that scene or the title actually takes over.
function notifyStageReady() {
  if (tavernGame) window.parent.postMessage({channel:'manosaba.stage.v1',type:'ready'},location.origin);
}
// Signal a visible change only. The host reads the confirmed node and the
// public projection together once the stage has settled, including on rewind.
function notifyVisibleBeat(session) {
  if (session.aiBeat<session.readThrough)return;
  if (session.currentReplay && session.aiBeat<=session.currentReplay.through)return;
  if (tavernGame && !historyReplay && session===current && session.ai && session.aiBeat>=0)
    window.parent.postMessage({channel:'manosaba.stage.v1',type:'case-visible'},location.origin);
}
function showAffection(session,before,after) {
  const gains=affectionGains(before,after,!!session.ai);
  if(gains.length)session.stopNotes=playAffectionNotes(ui.stage,audio,gains,gain=>noteAnchor(stage,gain,gains),ui.language.value);
}
function record(session,row,speaker,text,redraw,plain=false) {
  if(session.row?.id!==row.id)session.stopNotes?.();
  session.row = row;
  ui.status.textContent = '';
  if (!redraw) {
    log.push({speaker,text:plain ? text : typeset(text).textContent});
  }
  session.readDelay = Math.max(2200,text.length * 65);
  if (session.ai) {
    const beat=session.ai.lines.findIndex(line=>line.id===row.id);
    session.report?.remove();
    session.report=null;
    const report=session.ai.lines[beat]?.investigationReport;
    if(report){
      pauseAuto();
      printer.complete();
      session.report=investigationReport(report,()=>session.run.trial.bookButton.click(),
        ()=>{if(session===current && session.aiBeat===beat)void advance(false,true);});
      ui.stage.append(session.report);
    }
    if (beat>=0 && session.aiBeat!==beat) {
      session.aiBeat=beat;
      session.readThrough=Math.max(session.readThrough,beat);
      syncVisibleBranch(session);
      // Compare only this page's settled snapshots, including when restoring the
      // last page. Going back/forward redraws it. A new explicit replay gets a fresh pass.
      if(!historyReplay && !redraw && session.floorSave.aiCaseProgress && session.ai.stateTimeline.some(e=>e.beat===beat)){
        const before=reachedCaseState(session.floorSave,beat-1,session.ai).dossier;
        showAffection(session,before,session.visibleDossier);
      }
      notifyVisibleBeat(session);
      // Until the old bookmark is passed, a re-read is local to the stage.
      if(historyReplay || beat<session.readThrough || session.currentReplay && beat<=session.currentReplay.through){
        scheduleAuto(session.readDelay);
        return;
      }
      const data=capture(session);
      // A swipe, rewind or another frame can change the server head before this queued write.
      void updateChat(['currentNode','resume','resume.player'],values=>{
        if(values.currentNode?.id!==data.nodeId || values.resume?.nodeId!==data.nodeId || current!==session)return;
        if(values.resume.aiDialogueVersion===1 && data.aiBeat<values.resume.aiBeat)return;
        // Opening a bookmark on a hidden line must not rewrite either save.
        const atPage=save=>save.aiBeat===data.aiBeat || session.ai.sourceBeats && restoredDialogueBeat(save,session.ai)===beat;
        if(values.resume.aiDialogueVersion===1 && atPage(values.resume) && values['resume.player']?.nodeId===data.nodeId && atPage(values['resume.player']))return;
        const resume = {...values.resume,aiBeat:data.aiBeat,aiDialogueVersion:1};
        const set={resume,'resume.player':resume};
        // Store one actual frame with a live reading-position change, never on a read-only replay.
        if (chatGamesEnabled && !session.previewSaved && !session.currentReplay && session.aiBeat===beat) {
          const frame=previewCanvas(session);
          if (frame) set.resumePicture={nodeId:data.nodeId,beat:data.aiBeat,image:frame.toDataURL('image/jpeg',.76)};
        }
        return {set};
      }).then(saved=>{if(saved && current===session && session.readThrough===beat){
        lastResume=data;
        session.previewSaved=true;
      }})
        .catch(error=>{if(current===session)reportStorageError(error);});
    }
    if(tavernGame && !historyReplay && row.debate && plain && beat>=0){
      const trial=session.run.trial;
      const {deduce}=hearingActions(visibleBranch(session),session,ui.language.value);
      if(deduce)trial.addDeductionEntry(deduce,()=>void deduceAtLine(session,beat));
      if(trial.debate.querySelector('.mt-objection'))pauseAuto();
    }
  }else if(!redraw && session.beforeLine){
    showAffection(session,session.beforeLine,session.run.flow.dossier);
    session.beforeLine=null;
  }
  scheduleAuto(session.readDelay);
}
function print(session,row,scene,redraw=false) {
  const playerBeat = session.ai?.lines.find(beat => beat.id === row.id && beat.player);
  const arrival = row.path === playerOpeningPath && session.profile;
  const display = playerBeat ? {name:playerBeat.speaker,text:playerBeat.text} : line(row,scene);
  const playerLine = (row.path === meetingPath && row.actor === 'Player') || (arrival && arrivalPlayerLines.has(row.id));
  if (row.path === meetingPath && row.id === freeLine) {
    const reviewing = session.turningPage || session.pageIndex<session.pages.length-1;
    const vars = reviewing ? session.pages[session.pageIndex].state.flow.vars : session.run.flow.vars;
    display.text = splitPlayerSpeech(vars.playerMeetingReply)[vars.playerReplyPage];
  }
  if (playerLine) display.name = session.profile.name;
  const instant = redraw && !session.turningPage;
  if (playerLine || (arrival && row.id === arrivalIntro))
    paintPlayer(session,session.profile.name,display.text,instant);
  else if (playerBeat) paintPlayer(session,display.name,display.text,instant);
  else {
    clearPlayerPortrait();
    printer.paint({...display,instant,plain:session.ai?.directed && !row.sourceTextId});
  }
  session.lastScene = scene;
  ui.dialogue.dataset.textId = row.id || '';
  ui.dialogue.hidden = false;
  record(session,row,display.name,display.text,redraw,Boolean((session.ai?.directed && !row.sourceTextId) || playerBeat || playerLine));
}

function clearPlayerPortrait() {
  portrait.hidden = true;
  delete ui.dialogue.dataset.player;
}

function paintPlayer(session,name,text,instant) {
  const avatar = session.profile?.avatar || '';
  if (avatar !== displayedAvatar) {
    portrait.replaceChildren(playerPicture(session.profile || {},'ma-dialogue-photo'));
    displayedAvatar = avatar;
  }
  name ||= '玩家';
  const nameRuns = playerNameRuns(name,authorStyles,ui.language.value);
  printer.paint({text,name,nameRuns,lang:ui.language.value,instant,plain:true});
  portrait.hidden = false;
  ui.dialogue.dataset.player = '';
  ui.dialogue.hidden = false;
}
function setHUD({control = true,auto = true} = {}) {
  ui.stage.dataset.controlPanel = control ? 'on' : 'off';
  ui.stage.dataset.autoToggle = auto ? 'on' : 'off';
}
function validSave(b) {
  return isAiSave(b) || Boolean(b && (scenes.has(b.path) || ((b.path === playerOpeningPath || b.path === questioningPath) && b.mode === 'stage' && nodeIdPattern.test(b.playerProfileId))) && ['read','stage'].includes(b.mode) &&
    ((b.mode === 'stage' && b.run?.flow?.version === 1) || typeof b.id === 'string'));
}
function bookmark(key) {
  const b = stored(key);
  if(isAiSave(b))return {...b,path:b.path || 'AI/'+b.nodeId};
  return validSave(b) ? b : null;
}
function titleAct(session) {
  const save = session ? session.floorSave : bookmark(autoKey);
  const flow = session?.run?.flow ?? save?.run?.flow;
  // A tavern branch can enter Act II without executing the original game's progress command.
  if (save?.aiFloor) {
    const baseline = save.aiFloor.baseline;
    if (save.aiCaseProgress?.chapter || baseline?.caseChapter || baseline?.courtChapter || baseline?.trialCase || baseline?.playthrough) {
      const chapter = visibleBranch(session)?.progress?.chapter ?? caseOpeningForSave(save).progress.chapter;
      if (/^Act0[12]_Chapter/.test(chapter)) return chapter.startsWith('Act02') ? 2 : 1;
    }
    const act = save.aiDossier?.globals?.playthrough ?? flow?.dossier?.globals?.playthrough;
    if (act === 1 || act === 2) return act;
  }
  const route = session?.route ?? saveRoute(save);
  const progress = routeProgress(route)?.g_gameProgress || 0;
  if (progress >= 6 || flow?.vars?.g_gameProgress >= 6) return 2;
  if ((session?.journey ?? save?.journey) && flow?.dossier?.globals?.playthrough === 2) return 2;
  return !session && !save && routeProgress('player')?.g_gameProgress >= 6 ? 2 : 1;
}
const canLoad = () => chatGamesEnabled || availableSlots || Boolean(bookmark(manualKey) || bookmark(autoKey));
const canSave = () => !current?.turningPage && (current?.mode === 'stage' ? Boolean(current.run?.canSave) : Boolean(current?.row));
const saveLabel = path => !path || path.startsWith('AI/') ? '酒馆剧情' :
  /^Act\d+_Chapter\d+$/.test(path) ? chapterLabel(path) : chapterLabel(chapterOf(path)) + ' · ' + sceneLabel(path);
function legacySaves() {
  const latest = bookmark(autoKey);
  const list = [['手动书签',bookmark(manualKey)]];
  if (tavernGame) list.push(['上次游玩',latest]);
  else for (const route of Object.keys(routeLabels)) {
    const data = latest && saveRoute(latest) === route ? latest : bookmark(autoKey+'.'+route);
    if (data) list.push(['自动存档',data]);
  }
  return list.filter(([,data]) => data);
}
const saveCaption = () => ui.words.textContent.trim().slice(0,130);
let livePreview;
function rememberPreview(session) {
  if (!chatGamesEnabled || !session?.run || session.loading || session.currentReplay || !session.node?.id) return;
  livePreview={route:session.route,nodeId:session.node.id,image:frameThumbnail(session)};
}
async function openChatGame(item) {
  await autoSaveWrites;
  if (!item.current) return switchGame({type:'resume',chatId:item.chatId,route:item.route});
  const data=await currentGame(item.route,validSave);
  if (!validSave(data)) throw Error('当前进度已变化，请重新读取');
  return data;
}
function frameThumbnail(session) {
  const thumbnail=previewCanvas(session);
  return thumbnail ? new Promise(resolve=>thumbnail.toBlob(resolve,'image/jpeg',.76)) : Promise.resolve(null);
}
function previewCanvas(session) {
  if (session.mode !== 'stage' || !stage || ui.picture.hidden || !ui.picture.width || !ui.picture.height)
    return null;
  try {
    const thumbnail = document.createElement('canvas');
    thumbnail.width = 480;
    thumbnail.height = 270;
    const context = thumbnail.getContext('2d');
    if (!context) return null;
    context.imageSmoothingQuality = 'high';
    // WebGL clears its display buffer after presentation. Draw and copy in the same task.
    stage.draw();
    context.drawImage(ui.picture,0,0,thumbnail.width,thumbnail.height);
    const {data} = context.getImageData(0,0,thumbnail.width,thumbnail.height);
    let firstPixel = -1, brightest = 0, contrast = 0;
    for (let i=0;i<data.length;i+=4) {
      if (!data[i+3]) continue;
      if (firstPixel < 0) firstPixel = i;
      brightest = Math.max(brightest,data[i],data[i+1],data[i+2]);
      contrast = Math.max(contrast,Math.abs(data[i]-data[firstPixel]),
        Math.abs(data[i+1]-data[firstPixel+1]),Math.abs(data[i+2]-data[firstPixel+2]));
      if (brightest > 16 && contrast > 6) return thumbnail;
    }
  } catch { /* Thumbnail failures must not block a save. */ }
  return null;
}
function capture(session) {
  if(session.ai)return {...session.floorSave,path:session.path,mode:'stage',aiBeat:storedDialogueBeat(session.ai,session.aiBeat),aiDialogueVersion:1,
    id:session.row?.id,nodeId:session.node.id,language:ui.language.value};
  const {path,mode,row,run,journey,lastPoint} = session;
  const data = {format:2,route:session.route,path,mode,id:row?.id,language:ui.language.value,journey,lastPoint};
  if (session.profile?.id) data.playerProfileId = session.profile.id;
  if (session.spoken) data.spoken = {text:session.spoken.text,page:session.spoken.page};
  if (run) data.run = session.pageIndex >= 0 && session.pageIndex < session.pages.length-1
    ? session.pages[session.pageIndex].state : run.snapshot();
  if (tavernGame && session.node) data.nodeId = session.node.id;
  if (session.ritualEnding) data.ritualEnding = session.ritualEnding;
  return data;
}
function scheduleAutoSlot(session,data,node) {
  const caption = saveCaption(), thumbnail = frameThumbnail(session);
  const stillActive = () => current === session || (!current && node && latestNodeId === node.id);
  function enqueue() {
    if (node && stillActive()) {
      session.node = null;
      latestNodeId = node.id;
      retryNode = null;
      showSaveNotice('saving','正在保存剧情节点…');
    }
    const write = autoSaveWrites.then(() => thumbnail).then(blob => writeAutoSlot(data,caption,blob,node))
      .then(() => {
        slotsAvailable(true);
        if (!node) return null;
        lastNode = node;
        lastResume = data;
        if (latestNodeId === node.id) {
          session.node = node;
          if (stillActive()) {
            showSaveNotice('saved','剧情节点已保存');
            window.parent.postMessage({channel:'manosaba.stage.v1',type:'node-saved',node},location.origin);
          }
        }
        return node;
      }).catch(error => {
        if (tavernGame && stillActive()) {
          if (node && latestNodeId === node.id) {
            retryNode = () => { if (stillActive() && latestNodeId === node.id) enqueue(); };
          }
          reportStorageError(error);
        }
        return null;
      });
    autoSaveWrites = write;
    if (node) session.nodeReady = write;
  }
  enqueue();
}
function saveAuto({autoSavePoint,ritualEnding} = {}) {
  // A Tavern reply saves its reading position on each beat. A checkpoint from a
  // replayed game script belongs to the original campaign, not to this reply.
  if (!current || (current.ai && autoSavePoint)) return;
  let data;
  try {
    data = capture(current);
    if (autoSavePoint) data.autoSavePoint = autoSavePoint;
    if (current.run) persist(current.run.flow,current.route);
  } catch (error) { if (tavernGame) reportStorageError(error); return; }
  if (validSave(data)) {
    const trigger = autoSavePoint ? {kind:'autosave',...autoSavePoint}
      : ritualEnding ? {kind:'ritual-ending',ending:ritualEnding} : null;
    const node = tavernGame && trigger ? {id:storageId(),...trigger,scene:data.path,lineId:data.id || ''} : null;
    if (node) data.nodeId = node.id;
    scheduleAutoSlot(current,data,node);
  }
  if (tavernGame) return;
  try {
    const previous = bookmark(autoKey), route = saveRoute(data);
    if (previous && saveRoute(previous) !== route && !localStorage.getItem(autoKey+'.'+saveRoute(previous)))
      localStorage.setItem(autoKey+'.'+saveRoute(previous),JSON.stringify(previous));
    const json = JSON.stringify(data);
    localStorage.setItem(autoKey+'.'+route,json);
    localStorage.setItem(autoKey,json);
    title.setLoadAvailable(true);
  } catch { /* The IndexedDB autosave is independent of the quick fallback. */ }
}
function slotsAvailable(any) {
  availableSlots = any;
  title?.setLoadAvailable(canLoad());
}
// The book, dossier and phone follow the displayed page. The next turn uses
// this same timeline at the farthest page read on the active take.
function visibleBranch(session) {
  if (!session?.floorSave?.aiCaseProgress) return;
  return reachedCaseState(session.floorSave,session.aiBeat,session.ai);
}
function syncVisibleBranch(session) {
  const run=session.run;
  const state=visibleBranch(session) ?? (session.floorSave?.aiFloor && run &&
    {book:reachedCaseState(session.floorSave,session.aiBeat,session.ai).book,dossier:run.flow.dossier});
  if (!state || !run) return;
  if (session.floorSave?.aiCaseProgress && state.dossier && session.visibleDossier!==state.dossier) {
    session.visibleDossier=state.dossier;
    run.flow.dossier=structuredClone(state.dossier);
    run.performance.syncBranchSeats();
  }
  const noahAlias=state.progress?.story?.noahAlias===true;
  if (session.visibleBook!==state.book || session.visibleProfileSource!==state.dossier || session.visibleNoahAlias!==noahAlias) {
    session.visibleNoahAlias=noahAlias;
    session.visibleBook=state.book;
    session.visibleProfileSource=state.dossier;
    run.syncBranchBook(state);
  }
}
function currentIdentity(session=current) {
  return visiblePlayerIdentity(visibleBranch(session)?.dossier ?? session?.run?.flow.dossier,session?.node?.id,session?.aiBeat);
}
function activityMenu(session,branch) {
  if (!branch?.dossier || !tavernGame || session.aiBeat<0 || session.statFxPlaying || session.ritualEnding ||
      session.loading || session.turningPage || session.run?.trial.isOpen()) return;
  const investigation=investigationView(branch);
  if (investigation) return investigation.complete ? undefined : {...investigation,mode:'查证',
    canCollect:!session.currentReplay && session.aiBeat>=session.readThrough && Boolean(remainingInvestigation(branch,investigation))};
  if (!firstChapter(branch.progress) && !session.profile?.name && !Object.values(session.run?.trial.state.book.Profile ?? {}).some(version=>version>0)) return;
  const view=mapCalendar(branch.dossier,branch.progress);
  if(view.mode==='剧情探索' && session.aiBeat<session.ai.lines.length-1)return;
  if (view.available || view.canSkip) return view;
}
function submitCaseAction(session,text) {
  if(historyReplay || current!==session || session.submitting || !text || !tavernGame)return false;
  try { checkChat(); } catch { return false; }
  pauseAuto();
  if(syncNotice?.querySelector('.ma-retry-choice'))clearSaveNotice();
  session.submitting={beat:session.aiBeat,text};
  window.parent.postMessage({channel:'manosaba.stage.v1',type:'ai-choice',activity:true,submit:true,
    nodeId:session.node.id,caseBeat:storedDialogueBeat(session.ai,session.aiBeat),text},location.origin);
  return true;
}
function draftActivity(id,origin) {
  if (historyReplay || !current || current.node?.id!==origin.node || current.aiBeat!==origin.beat) return false;
  const view=activityMenu(current,visibleBranch(current));
  if (!view || view.mode!==origin.mode || view.chapter!==origin.chapter)return false;
  if(view.mode==='查证' && (id==='brief' || id==='skip'))
    return view.canCollect && submitCaseAction(current,investigationDraft(view,id));
  if(!(id==='skip' ? view.canSkip : view.activities.some(action=>action.id===id && !action.done)))return false;
  if(view.mode==='查证')return submitCaseAction(current,investigationDraft(view,id));
  const text=activityDraft(view,id);
  if (!text) return false;
  try { checkChat(); } catch { return false; }
  pauseAuto();
  window.parent.postMessage({channel:'manosaba.stage.v1',type:'ai-choice',activity:true,nodeId:current.node.id,text},location.origin);
  return true;
}
function overviewData() {
  const run = current?.run;
  const branch=visibleBranch(current);
  const {ritualKnown,canHoldHearing}=ritualAccess(run,branch);
  const profiles = run?.trial.state.book?.Profile || {};
  const calendar=activityMenu(current,branch);
  const story=firstChapter(branch?.progress),room=current?.ai?.lines[current.aiBeat]?.background;
  let dayCaption;
  if(story?.dailyVersion===1){
    dayCaption=chapterCaption(branch.progress,branch.dossier?.globals?.pendingActivity)?.replace(/^Adv\d+ · /u,'');
    if(/^Adv1[2-5]$/u.test(story.phase) && ['地下过道','宅邸过道'].includes(room) && !story.atCourtyard)
      dayCaption=room;
    if(story.lunchInvite && calendar?.activities?.some(a=>a.id==='lunch'))
      dayCaption='十二点放风，艾玛约你去食堂吃午饭。';
  }
  const origin=calendar && {node:current.node?.id,beat:current.aiBeat,mode:calendar.mode,chapter:calendar.chapter};
  const visit=calendar?.available && !calendar.mode ? id=>controls.openActivities(id) :
    run && !current.ai && !current.ritualEnding ? (id,present)=>visitPrisoner(run,id,present) : undefined;
  return {state:branch?.dossier ?? run?.flow.dossier,profiles,playerProfile:run ? run.playerProfile : current?.profile,authors:authorStyles,language:ui.language.value,concluded:current?.ritualEnding,
    publicIdentity:currentIdentity(),ritualKnown,canHoldHearing,
    calendar,dayCaption,visit,chooseActivity:calendar && (id=>draftActivity(id,origin)),refresh:overviewData,audio};
}
function submitRitual(failedDefense) {
  const run = current?.run;
  if (!run || current.loading || !ritualAccess(run,visibleBranch(current)).canHoldHearing) return null;
  if (current.ritualEnding) return current.ritualEnding;
  const ending = PrisonModel.ending(run.flow.dossier,{failedDefense:failedDefense===true});
  if (!ending) return null;
  current.ritualEnding = ending;
  saveAuto({ritualEnding:ending});
  if (!tavernGame) void keepEnding('ritual/'+ending,current.route).catch(() => {journalUnavailable=true;});
  return ending;
}
async function saveSlot(number,expectedRevision) {
  if (!canSave()) return false;
  const session = current;
  const data = capture(session), caption = saveCaption(), image = frameThumbnail(session);
  const node = await session.nodeReady;
  if (node) data.nodeId = node.id;
  else delete data.nodeId;
  const thumbnail = await image;
  const saved = await writeManualSlot(number,data,caption,expectedRevision,thumbnail);
  if (saved) {
    persist(session.run?.flow,session.route);
    slotsAvailable(true);
  }
  return saved;
}
async function load(b,{fromStore=false,slotRevision}={}) {
  if (!b) return;
  b = restoreSaveRoute(b);
  if (['zh','ja'].includes(b.language)) ui.language.value = b.language;
  if(isAiSave(b)){
    // Early rehearsals could save an original game's checkpoint over a reply.
    // Its scene still identifies the signed reply that owns the reading position.
    const sceneNode = /^AI\/([a-f0-9]{32})$/i.exec(b.path || '')?.[1];
    const replyId = sceneNode || b.nodeId;
    const activeId = current?.node?.id ?? lastNode?.id ?? null;
    if(slotRevision || activeId!==replyId && (!fromStore || (sceneNode && lastNode?.kind==='autosave'))){
      try{
        await restoreAiSlot(replyId,activeId,b.nodeId===replyId ? slotRevision : undefined);
        const url=new URL(location.href);
        url.searchParams.set('restoreNode',replyId);
        url.searchParams.set('restoreBeat',String(b.aiBeat||0));
        url.searchParams.set('restoreDialogueVersion',String(b.aiDialogueVersion||0));
        location.replace(url);
      }catch(error){reportStorageError(error);}
      return;
    }
    return start('AI/'+replyId,'stage',{nodeId:replyId,floorSave:b.nodeId===replyId ? b : {...b,nodeId:replyId}});
  }
  return start(b.path,b.mode,{saved:b.run,resume:b.run ? undefined : b.id,nodeId:b.nodeId,journey:b.journey === true,lastPoint:b.lastPoint,loadedSave:b,
    profileId:b.playerProfileId || null, spoken:b.spoken,
    ritualEnding:Object.hasOwn(ritualEndings,b.ritualEnding) ? b.ritualEnding : undefined});
}
async function showSaveMenu(mode,signal=current?.controller.signal) {
  if (saveMenu.isOpen()) return;
  if (mode==='load') rememberPreview(current);
  const run = current?.run;
  run?.trial.pause(true);
  let selected;
  try { selected = await saveMenu.open(mode,{canSave:canSave(),legacy:legacySaves(),signal,route:current?.route}); }
  finally {
    if (run && current?.run === run) run.trial.pause(controls.isOpen());
  }
  if (selected) void load(selected.data,{slotRevision:selected.slotRevision});
}
function recordBranch(session, event) {
  const path = event.path === meetingPath ? meetingScene : event.path === questioningPath ? questioningScene : event.path;
  if (!session.journey || !isMainScene(path) || /_Bad\d+$/.test(path)) return;
  const choice = event.kind === 'choice';
  const ids = choice ? event.options.filter(o => !o.locked).map(o => o.id) : [];
  if (choice && ids.length < 2) return;
  const profileId = session.run.flow.vars.playerRoute ? session.profile.id : null;
  const id = [path,event.command.line,...ids,...(profileId ? [profileId] : [])].join('|');
  session.lastPoint = id;
  const row = session.run.row;
  const excerpt = (row?.debate ? ui.stage.querySelector('.mt-debate-line') : ui.words)?.textContent?.trim();
  const kind = choice ? (/_Trial\d+$/.test(event.path) ? '审判选项' : '剧情选项') : event.kind === 'debate' ? '证言' :
    event.command.type === 'ChoiceEvidence' ? '出示证物' : '地图调查';
  const trial = session.run.trial.state;
  const timed = trial.debating && !trial.timerPaused && trial.remaining > 0 && !trial.timedOut;
  const point = {id,path,line:event.command.line,kind,excerpt:excerpt?.slice(0,80),
    count:ids.length, timeout:timed ? Number(session.run.flow.vars.commonBadEndId) : null};
  if (profileId) point.playerProfileId = profileId;
  const save = capture(session);
  session.branchWrite = Promise.resolve(session.nodeReady).then(node => {
    if (node) save.nodeId = node.id;
    return keepPoint(point,save);
  }).catch(() => {journalUnavailable = true;});
}
async function showRoutes() {
  const groupSelect = ui['route-chapter'], list = ui['route-list'], progress = ui['route-progress'];
  const paths = [...scenes.keys()], bad = paths.filter(p => /(?:_Bad|CommonBad)\d+$/.test(p));
  const groups = [...new Set(paths.filter(p => isMainScene(p) || p.startsWith('Common/')).map(chapterOf))].sort();
  groupSelect.replaceChildren(...groups.map(key => new Option(chapterLabel(key),key)));
  const selectedGroup = routeGroup || chapterOf(current?.path || firstScene);
  groupSelect.value = groups.includes(selectedGroup) ? selectedGroup : groups[0];
  list.replaceChildren();
  try {
    const [[allPoints,endings],hints] = await Promise.all([routeIndex(current?.route),endingHints ||= read('js/manosaba-ending-hints.json').catch(error => {
      endingHints = null; throw error;
    })]);
    const profileId = current?.run?.flow.vars.playerRoute ? current.profile.id : null;
    const points = current ? allPoints.filter(p => (p.playerProfileId || null) === profileId) : allPoints;
    const visited = new Set(endings);
    progress.textContent = '正篇' + (visited.has('complete') ? '已通关' : '未通关') + '　·　坏结局 ' +
      bad.filter(p => visited.has(p)).length + ' / ' + bad.length +
      (journalUnavailable ? '　·　部分记录写入失败' : '');
    const add = (tag,label) => { const el = document.createElement(tag); el.textContent = label; list.append(el); return el; };
    const endingNumber = hint => Number(/\d+$/.exec(hint.ending)[0]);
    function savedOrigin(hint) {
      return points.find(p => p.path === hint.path && (hint.kind === 'choice' ?
        p.line === hint.line && p.id.split('|').slice(2).includes(hint.optionId) :
        p.kind === '证言' && p.timeout === endingNumber(hint)));
    }
    async function revisit(point) {
      try {
        const saved = await pointSave(point.id);
        if (!saved) throw new Error();
        await load(saved);
      } catch { progress.textContent = '无法读取这处分歧存档'; }
    }
    const render = () => {
      list.replaceChildren();
      const reached = Object.keys(ritualEndings).filter(code => visited.has('ritual/'+code));
      if (reached.length) {
        add('h2','监牢羁绊结局　'+reached.length+' / 3');
        add('p',reached.map(code=>ritualEndings[code]).join('　'));
      }
      const group = groupSelect.value;
      const targets = hints.filter(h => group === 'Common' ? h.kind === 'timeout' : chapterOf(h.path) === group);
      const found = targets.filter(h => visited.has(h.ending));
      if (targets.length) {
        add('h2','坏结局　' + found.length + ' / ' + targets.length);
        const name = h => (h.kind === 'timeout' ? '共通结局 ' : '剧情结局 ') + endingNumber(h);
        if (found.length) add('p',found.map(name).join('　'));
        const details = document.createElement('details'), summary = document.createElement('summary');
        summary.textContent = '查看触发提示（含剧透）';
        details.append(summary);
        for (const hint of targets) {
          const p = document.createElement('p');
          const action = hint.kind === 'timeout' ? '在辩论倒计时走动时等到时间耗尽。' :
            '选择「' + ((ui.language.value === 'ja' && hint.ja) || hint.zh) + '」。';
          p.textContent = (visited.has(hint.ending) ? '已达成　' : '') + name(hint) + '　' +
            (group === 'Common' ? chapterLabel(chapterOf(hint.path)) + ' · ' : '') + sceneLabel(hint.path) + '　' + action;
          const point = savedOrigin(hint);
          if (point) {
            const button = document.createElement('button');
            button.type = 'button'; button.textContent = '回到此分歧';
            button.onclick = () => revisit(point);
            p.append(button);
          }
          details.append(p);
        }
        list.append(details);
      }
      add('h2','回到分歧');
      const shown = group === 'Common' ? targets.map(savedOrigin).filter(Boolean) : points.filter(p => chapterOf(p.path) === group);
      shown.sort((a,b) => a.path.localeCompare(b.path) || a.line-b.line);
      if (!shown.length) add('p','从新游戏实际遇到的分歧会保存在这里。');
      for (const p of shown) {
        const count = p.count ? '　已选 ' + p.tried.length + '/' + p.count : '';
        const chapter = group === 'Common' ? chapterLabel(chapterOf(p.path)) + ' · ' : '';
        const button = add('button',chapter + sceneLabel(p.path) + ' · ' + p.kind + count + (p.excerpt ? '　' + p.excerpt : ''));
        button.type = 'button';
        button.onclick = () => revisit(p);
      }
    };
    groupSelect.onchange = () => { routeGroup = groupSelect.value; render(); };
    render();
  } catch { progress.textContent = '浏览器无法打开路线记录'; }
}
async function chooseLoad(signal) {
  const options = [];
  const lastPoint = current?.lastPoint;
  let branchSave;
  if (lastPoint) {
    try { branchSave = await pointSave(lastPoint); } catch { journalUnavailable = true; }
    signal.throwIfAborted();
    if (branchSave) options.push(['branch','回到上个分歧\n' + chapterLabel(chapterOf(branchSave.path)) + ' · ' + sceneLabel(branchSave.path)]);
  }
  for (const [key,label] of [[manualKey,'手动书签'],[autoKey,'自动存档']]) {
    const b = bookmark(key);
    if (b && (!current || saveRoute(b) === current.route)) options.push([key,label + '\n' + chapterLabel(chapterOf(b.path)) + ' · ' + sceneLabel(b.path)]);
  }
  if (availableSlots) options.push(['slots','分页存档']);
  const key = await promptStory(options.length ? '读取存档' : '暂无存档',[...options,['back','返回']],signal,
    ui.language.value === 'ja' ? 'load-ja' : 'load-zh');
  if (key === 'slots') await showSaveMenu('load',signal);
  else if (key && key !== 'back') void load(key === 'branch' ? branchSave : bookmark(key));
}
function stopSession({skipProgress=false}={}) {
  cancelAutoWait?.();
  clearPlayerPortrait();
  window.ManosabaStatFX?.dismiss?.();
  const old = current;
  current = null;
  if (old) {
    old.stopNotes?.();
    if(!skipProgress && !old.currentReplay)persist(old.run?.flow,old.route);
    old.report?.remove();
    old.controller.abort();
    old.run?.dispose();
  }
  printer.complete();
  audio.stopAll();
}
function home(message = '') {
  stageFailed = false;
  const act = titleAct(current);
  rememberPreview(current);
  stopSession();
  if (!retryNode) clearSaveNotice();
  linkedScene = null;
  auto = false;
  controls.close(); controls.setAuto(false); controls.setPlaying(false);
  ui.dialogue.hidden = true;
  ui.status.textContent = message;
  ui.mode.value = 'stage';
  directory(act === 2 ? secondScene : firstScene);
  const url = new URL(location.href);
  if (tavernGame) { url.searchParams.delete('scene'); url.searchParams.set('play','1'); }
  else url.search = '';
  replaceStageUrl(url);
  ui.picture.hidden = true;
  title.show(act);
  setHUD();
  if (!historyReplay) notifyStageReady();
  void audio.bgm('Bgm_36_1');
}
function fault(session,error) {
  if (current !== session || error.name === 'AbortError') return;
  replayEvent('replay-error');
  console.error(error);
  home('演出中断 · ' + session.path + ' · ' + error.message);
  stageFailed = true;
}
function pauseAuto() {
  auto=false;
  controls.setAuto(false);
  cancelAutoWait?.();
}
function scheduleAuto(delay) {
  cancelAutoWait?.();
  if (!auto || !current || (current.finished && current.pageIndex===current.pages.length-1)) return;
  cancelAutoWait = storyClock.after(delay, () => {
    if (speechDialog.open || controls.isOpen() || current?.run?.busy || current?.run?.trial.isOpen() ||
        audio.isPlaying('voice') || ui['story-prompt'].open || saveMenu?.isOpen()) scheduleAuto(300);
    else void advance();
  });
}
function rememberPage(session,row) {
  // Page through the current scene. Only the live frontier executes scenario commands.
  // Native timed debates own their checkpoints. A literal AI testimony is
  // a normal reading stop and can be revisited without running commands.
  const scriptedDebate=row.debate && (!session.ai || row.sourceTextId);
  if (scriptedDebate || (session.pages.length && session.pages.at(-1).row.path!==row.path)) session.pages.length=0;
  if (!scriptedDebate) {
    const run=session.run;
    const state=session.ai ? {performance:run.performance.snapshot(),uiState:{...run.uiState},style:session.style}
      : run?.snapshot();
    if (state?.flow) state.row=row;
    session.pages.push({row,state});
  }
  session.pageIndex=session.pages.length-1;
  controls.setCanGoBack(session.pageIndex>0);
}
async function playPage(session,index) {
  const page=session.pages[index];
  if (!page || session.turningPage) return;
  session.stopNotes?.();
  session.turningPage=true;
  session.pageIndex=index;
  cancelAutoWait?.();
  try {
    const run=session.run;
    if (run) {
      await run.performance.restore(page.state.performance,run.flow,{keepMusic:true});
      session.controller.signal.throwIfAborted();
      // record() will restore the reached dossier and book at the new page.
      setHUD(page.state.uiState);
      run.host.printerStyle(page.state.style || 'Default');
    }
    if(session.ai)await run.showLine(page.row,true);
    else {
      const scene=run ? await run.host.context(page.row.path) : session.scene;
      session.controller.signal.throwIfAborted();
      print(session,page.row,scene,true);
    }
    if (run && (page.row.sourceVoice ?? page.row.actor) && run.host.voiceEnabled(page.row.path,page.row.sourceTextId))
      void audio.voice(page.row.sourceTextId || page.row.id);
    controls.setCanGoBack(index>0);
  } finally { session.turningPage=false; }
}
async function previousLine() {
  const session=current;
  if (!session || session.loading || session.turningPage || session.statFxPlaying || session.run?.busy || session.run?.trial.isOpen() ||
      controls.isOpen() || saveMenu?.isOpen() || ui['story-prompt'].open || speechDialog.open ||
      (ui.dialogue.hidden && !(session.ai && session.row?.debate && !session.run.trial.debate.hidden))) return;
  if (!session.spoken && session.pageIndex<1) return;
  if(syncNotice?.querySelector('.ma-retry-choice'))clearSaveNotice();
  pauseAuto();
  try {
    if (session.spoken) {
      if (session.spoken.page>0) {
        paintPlayer(session,session.profile.name,session.spoken.pages[--session.spoken.page],false);
        return;
      }
      delete session.spoken;
      await playPage(session,session.pageIndex);
    } else await playPage(session,session.pageIndex-1);
  } catch (error) { fault(session,error); }
}
async function advance(force = false, turnPage = false) {
  const session = current;
  if (!session || session.loading || session.turningPage || session.statFxPlaying || session.prompting || speechDialog.open || (force !== true && (controls.isOpen() || saveMenu?.isOpen()))) return;
  try {
    if (session.spoken && force !== true) {
      if (printer.complete() && !turnPage) { scheduleAuto(1200); return; }
      const next = session.spoken.page + 1;
      if (next < session.spoken.pages.length) {
        session.spoken.page = next;
        paintPlayer(session,session.profile.name,session.spoken.pages[next],false);
        scheduleAuto(3200);
      } else {
        delete session.spoken;
        print(session,session.row,session.lastScene,true);
        controls.setCanGoBack(session.pageIndex>0);
      }
      return;
    }
    if (force !== true && session.run?.trial.isOpen()) return;
    if (session.run?.busy) { await session.run.advance(); return; }
    if (force !== true && !ui.dialogue.hidden && printer.complete() && !turnPage) { scheduleAuto(900); return; }
    if (session.pageIndex<session.pages.length-1) { await playPage(session,session.pageIndex+1); return; }
    if(session.ai && session.finished) {
      if(historyReplay)return;
      if(!session.prompting)await chooseAiReply(session);
      return;
    }
    if (session.run) {
      session.stopNotes?.();
      if(!session.ai){
        const people=session.run.flow.dossier.prisoners;
        session.beforeLine={prisoners:Object.fromEntries(Object.entries(people).map(([id,p])=>
          [id,{affection:p.affection,relationshipTransfer:p.relationshipTransfer}]))};
      }
      await session.run.advance();
      return;
    }
    const row = session.rows[session.index++];
    if (row) { print(session,row,session.scene); rememberPage(session,row); }
    else home(session.rows.length ? '已读完本节对白' : '本节只有演出指令。');
  } catch (error) { fault(session,error); }
}
async function playFloorStatFx(session) {
  if (!session?.ai || !window.ManosabaStatFX?.play || current !== session) return;
  const nodeId = session.node?.id;
  if (!nodeId || !session.currentReplay && shownStatNodes.has(nodeId)) return;
  const playerData = (visibleBranch(session)?.dossier ?? session.run?.flow?.dossier)?.player;
  const recent = Array.isArray(playerData?.recent_stat_changes) ? playerData.recent_stat_changes : [];
  const changes = recent.filter(c => c && c.nodeId === nodeId && c.delta > 0).slice().reverse();
  if (!changes.length) return;
  const statsAfter = { ...PrisonModel.defaultPlayerState().stats, ...(playerData?.stats || {}) };
  const statsBefore = { ...statsAfter };
  for (let i = changes.length - 1; i >= 0; i--) statsBefore[changes[i].stat] = changes[i].before;
  session.statFxPlaying = true;
  try {
    // Ordinary reads claim the animation once. Explicit replays can display an
    // existing result again without deleting its receipt or awarding new points.
    if (!session.currentReplay || session.currentReplay.through<session.aiBeat) {
      const receipt = 'statFx.' + nodeId;
      try {
        const first = await updateChat(['currentNode',receipt], values => {
          if (current === session && values.currentNode?.id === nodeId && !values[receipt])
            return {set:{[receipt]:true}};
        });
        if (!first && !session.currentReplay) return;
      } catch (error) {
        if (current === session) reportStorageError(error);
      }
    }
    if (current !== session) return;
    shownStatNodes.add(nodeId);
    await window.ManosabaStatFX.play({
      changes, statsBefore, statsAfter,
      host: ui.stage, language: ui.language.value, audio, starAsset: statStarAsset
    });
  } finally {
    session.statFxPlaying = false;
  }
}
function atCourtOpening(session) {
  return session.ai.caseTimeline.some(step=>step.beat===session.aiBeat && step.marker.key==='open');
}
async function deduceAtLine(session,beat){
  if(current!==session || session.aiBeat!==beat || session.prompting || session.submitting || session.loading ||
    session.run.busy || session.turningPage || session.statFxPlaying || controls.isOpen() || saveMenu.isOpen())return;
  const branch=visibleBranch(session), language=ui.language.value;
  const {active,statement,deduce}=hearingActions(branch,session,language);
  if(!deduce)return;
  session.prompting=true;
  pauseAuto();
  try{
    const proposal=await chooseDeduction({trial:session.run.trial,branch,active,language,
      signal:session.controller.signal,previous:statement});
    if(proposal && current===session && session.aiBeat===beat && hearingActions(visibleBranch(session),session).deduce)
      submitCaseAction(session,proposal);
  }catch(error){
    if(current===session && error.name!=='AbortError')session.run.trial.showToast(error.message);
  }finally{session.prompting=false;}
}
async function chooseAiReply(session) {
  if(session.prompting || session.submitting || current!==session || controls.isOpen())return;
  const branch=visibleBranch(session);
  const map=investigationView(branch);
  if(map){
    pauseAuto();
    if(!map.complete)controls.openActivities();
    return;
  }
  const language=ui.language.value, ja=language==='ja';
  const {active,opening,statement,verdict,deduce,choices,options}=hearingActions(branch,session,language);
  const entry=session.run.trial.debate.querySelector('.mt-deduce');
  const line=entry?.parentElement.querySelector('.mt-debate-line');
  entry?.remove();
  session.prompting=true;
  try{
    while(current===session && !session.controller.signal.aborted){
      const selected=await session.run.trial.choose(options,{language,label:ja ? '次の行動を選ぶ' : '选择下一步行动',dismissible:true,
        keepDebate:active && !session.run.trial.debate.hidden,
        freeInput:{id:'free',promptFirst:!!statement,edit:editSpeech,limit:1000,editorTitle:ja ? '自由行動' : '自由行动',
          shortSubmit:ja ? '下書き' : '入草稿',submitLabel:ja ? '下書きに入れる' : '带入聊天草稿'}});
      if(current!==session)return;
      if(selected==='resolve' && verdict){submitCaseAction(session,verdict);return;}
      if(selected==='cross' && opening){ submitCaseAction(session,crossExamine); return; }
      if(selected==='deduce' && deduce){
        const proposal=await chooseDeduction({trial:session.run.trial,branch,active,signal:session.controller.signal,language,previous:statement});
        if(!proposal)continue;
        submitCaseAction(session,proposal);
        return;
      }
      const text=selected?.id==='free' ? selected.text : choices[selected];
      if(text)window.parent.postMessage({channel:'manosaba.stage.v1',type:'ai-choice',nodeId:session.node.id,text},location.origin);
      return;
    }
  }finally{
    if(active && deduce && line?.isConnected)line.after(entry);
    session.prompting=false;
  }
}
async function start(path,mode,{saved,resume,nodeId,journey = false,lastPoint,ritualEnding,floorSave,loadedSave,profileId,spoken,playerRoute = false,replay,currentReplay,opening,playedOpening} = {}) {
  if (!isAiSave(floorSave) && path !== playerOpeningPath && path !== questioningPath && !scenes.has(path)) return;
  stageFailed = false;
  stopSession({skipProgress:!!currentReplay});
  retryNode = latestNodeId = null;
  clearSaveNotice();
  if (stage) stage.reset();
  const controller = new AbortController(), signal = controller.signal;
  const route = playerRoute ? 'player' : saveRoute(floorSave || loadedSave || {path});
  const session = {mode,route,controller,index:0,pages:[],pageIndex:-1,loading:true,journey,lastPoint,ritualEnding,currentReplay};
  current = session;
  log = [];
  controls.setCanGoBack(false);
  controls.close(); controls.setPlaying(true);
  setHUD();
  ui.cover.hidden = true;
  ui.picture.hidden = mode === 'read';
  ui.dialogue.hidden = true;
  ui.dialogue.classList.remove('stream');
  delete ui.dialogue.dataset.style;
  ui.status.textContent = floorSave ? '载入酒馆剧情…' : '载入 ' + chapterLabel(chapterOf(path)) + ' · ' + sceneLabel(path) + '…';
  document.body.dataset.mode = mode;
  if(floorSave)session.path=path;else locationFor(session,path);
  try {
    const wantedProfile = floorSave ? floorSave.aiFloor.playerProfileId || null : profileId;
    session.profile = wantedProfile === undefined || wantedProfile === activeProfile?.id ? activeProfile :
      wantedProfile ? await readPlayerProfile(wantedProfile) : null;
    const greetingName = floorSave?.aiDossier?.globals?.greeting_player_name;
    if (!wantedProfile && !session.profile && typeof greetingName === 'string') session.profile = {name:greetingName};
    if ((path === playerOpeningPath || path === questioningPath || playerRoute || saved?.flow?.vars?.playerRoute) && !session.profile)
      throw new Error('此存档的主角资料缺失');
    signal.throwIfAborted();
    if(historyReplay || currentReplay){
      const source=historyReplay?replay:currentReplay;
      if(!source || source.node.id!==nodeId)throw Error('请从楼层记录打开回放');
      session.node=source.node;
      session.faceCues=source.faceCues;
      session.nodeReady=Promise.resolve(session.node);
    }else if (tavernGame) {
      if (session.profile?.id) {
        await activatePlayerPersona(session.profile);
        signal.throwIfAborted();
      }
      await autoSaveWrites;
      signal.throwIfAborted();
      const key = typeof nodeId === 'string' && nodeIdPattern.test(nodeId) ? 'node.'+nodeId : null;
      const keys = ['currentNode','resume','activeRoute'];
      const values = await readChat(key ? [...keys,key,'faces.'+nodeId] : keys);
      session.faceCues=values['faces.'+nodeId];
      signal.throwIfAborted();
      const record = key ? values[key] : null;
      const node = record?.node?.id === nodeId && validSave(record?.save) ? record.node : null;
      if(floorSave && node?.kind!=='ai-reply')throw new Error('此聊天没有对应的 AI 楼层存档');
      if(floorSave && values.currentNode?.id!==node.id)throw new Error('当前剧情楼层已切换，请重开舞台');
      const resumeSave = floorSave || loadedSave || record?.save;
      if (values.activeRoute !== route || (values.currentNode?.id ?? null) !== (node?.id ?? null) ||
          (!node && (resumeSave || values.resume))) {
        await updateChat(keys,latest => {
          if (latest.currentNode?.id !== values.currentNode?.id || latest.activeRoute !== values.activeRoute)
            throw new Error('当前聊天的路线已切换，请重新载入舞台');
          const set = {activeRoute:route,currentNode:node};
          if (latest.resume) set['resume.'+saveRoute(latest.resume)] = latest.resume;
          if (resumeSave) Object.assign(set,{resume:resumeSave,['resume.'+route]:resumeSave});
          return {set,remove:resumeSave ? [] : ['resume']};
        });
        signal.throwIfAborted();
        lastResume = resumeSave;
      }
      lastNode = session.node = node;
      session.nodeReady = Promise.resolve(node);
    }
    if(floorSave){
      if(!replay && (floorSave.aiFloor.baseline?.originalCue || Number.isSafeInteger(floorSave.aiFloor.baseline?.bondParentBeat))){
        const {projectBondOpening}=await import('./manosaba-floor-replay.js');
        const projected=await projectBondOpening(floorSave,readChat);
        signal.throwIfAborted();
        session.bondHandoff=projected!==floorSave;
        floorSave=projected;
      }
      session.ai=replay?.compiled ?? compileAiFloor(floorSave.aiFloor,nodeId,{profileName:session.profile?.name,faceCues:session.faceCues,
        legacyOpening:!floorSave.aiCaseProgress && caseOpeningForSave(floorSave),
        caseOpening:floorSave.aiCaseProgress && caseOpeningForSave(floorSave)});
      session.floorSave=floorSave;
      if(floorSave.aiCaseProgress && !replay){
        const opening=caseOpeningForSave(floorSave);
        const selected=chosenActivity(opening,floorSave.aiFloor.playerTurn);
        session.bondHandoff ||= session.ai.bondHandoff ||
          selected?.actor==='Leia' && isPreventedCase(opening.dossier,'Act01_Chapter01') ||
          session.ai.stateTimeline.some(({state})=>state.dossier?.globals.leiaPromise && !opening.dossier?.globals.leiaPromise);
      }
      session.aiBeat=-1;
      const startBeat=restoredDialogueBeat(floorSave,session.ai);
      session.readThrough=currentReplay?.through ?? startBeat;
      // A saved user page has no print command. Start at the floor opening
      // so its scene cues still run and the first reply is a real page.
      if((startBeat || floorSave.aiDialogueVersion===1) && !session.ai.lines[startBeat].userInput)
        resume=session.ai.lines[startBeat].id;
    }
    const loadTrack = cached(async p => {
      if (p === meetingPath) return playerMeeting.track;
      if (p === questioningPath) return playerQuestioning.track;
      if (p === playerOpeningPath) return playerOpening.track;
      if (session.ai && p === path) return session.ai.track;
      return read('/resource/Scenario/' + scenes.get(p).track,true,signal);
    });
    const context = cached(async p => {
      if (p === meetingPath) return playerMeeting;
      if (p === questioningPath) return playerQuestioning;
      if (p === playerOpeningPath) return playerOpening;
      if(session.ai && p===path)return {track:session.ai.track,text:new Map()};
      const [track,source] = await Promise.all([loadTrack(p), read('/resource/Text/' + scenes.get(p).localized,false,signal)]);
      return {track,text:translations(source)};
    });
    if(session.ai)await bindExecutionText(session.ai,context);
    if (mode === 'stage') {
      void audio.unlock();
      stage ||= new GAL.ManosabaStage(ui.picture);
      composer ||= new GAL.manosabaCharacter.Composer({
        metadataUrl:'/resource/manosaba-characters.json',charactersUrl:'/resource/Characters/'
      });
      session.run = new StoryRun(session,{
        publicIdentity:currentIdentity,
        onPlayerDossier:(id,trigger) => controls.openBookDossier(id,trigger),
        stage,composer,audio,root:ui.stage,credits:ui.credits,language:() => ui.language.value,
        globals:() => routeProgress(session.route) || {},voiceEnabled:(p,sourceId) => (!session.ai || !!sourceId) && session.path !== playerOpeningPath && voiceEnabled,
        editSpeech,
        questioningInput:language => {
          const ja = language === 'ja';
          return {editorTitle:ja ? '皆への返答' : '回应众人',inputLabel:ja ? '皆への返答' : '回应众人',
            shortSubmit:tavernGame ? (ja ? '下書き' : '入草稿') : (ja ? '話す' : '发言'),
            submitLabel:tavernGame ? (ja ? '下書きに入れる' : '带入酒馆草稿') : (ja ? '話す' : '发言'),limit:tavernGame ? 1000 : 320};
        },
        // The phone pauses every stage. Only a live tavern can submit a claim.
        pauseAuto,
        pauseForClaim:tavernGame && !historyReplay ? pauseAuto : undefined,
        respondToQuestion:text => {
          if(historyReplay)return false;
          if (tavernGame) {
            checkChat();
            window.parent.postMessage({channel:'manosaba.stage.v1',type:'ai-choice',nodeId:session.node?.id,text},location.origin);
            return false;
          }
          showLocalSpeech(session,text);
          return true;
        },
        continueOriginal:(path,run) => load({format:2,mode:'stage',route:'original',path,run,
          journey:session.journey,language:ui.language.value}),
        advance,loadTrack,context,line,rememberPage:row => rememberPage(session,row),record:(...args) => record(session,...args),
        onBookClose:() => scheduleAuto(session.readDelay || 2200),
        print:(...args) => print(session,...args),hideText:() => { clearPlayerPortrait(); ui.dialogue.hidden = true; },
        style:() => session.style || 'Default',printerStyle:style => {
          session.style = style;
          ui.dialogue.dataset.style = style;
          ui.dialogue.classList.toggle('stream',style === 'Stream');
        },
        status:message => { ui.status.textContent = message; },
        location:p => {if(!session.ai)locationFor(session,p);},diagnostic:d => { if (d.count === 1) console.warn('[演出]',d); },
        setHUD,clearLog:() => { log = []; },persist:flow => !historyReplay && !session.currentReplay && persist(flow,session.route),checkpointBook:tavernGame && !session.ai,checkpoint:point => {
          if (current === session && !signal.aborted) saveAuto({autoSavePoint:point});
        },chooseLoad,
        branch:event => recordBranch(session,event),
        picked:id => {
          const pointId = session.lastPoint;
          if (session.journey && pointId?.split('|').slice(2).includes(id))
            void Promise.resolve(session.branchWrite).then(() => markOption(pointId,id)).catch(() => {journalUnavailable = true;});
        },
        ending:path => {
          if (session.journey) void keepEnding(path,session.route).catch(() => {journalUnavailable = true;});
        },
        end:(message,event) => {
          if (session.path === playerOpeningPath) {
            // A pre-2.5 save in the retired roll call still has the entire Ema prologue ahead of it.
            void start(firstScene,'stage',{journey:true,profileId:session.profile.id,playerRoute:true});
            return;
          }
          if(session.ai){
            session.finished=true;
            notifyVisibleBeat(session);
            cancelAutoWait?.();
            if(historyReplay){
              replayEvent('replay-ended');
              return;
            }
            ui.status.textContent='本楼已读完';
            void playFloorStatFx(session).then(()=>{
              if(current!==session || session.pageIndex!==session.pages.length-1)return;
              const branch=visibleBranch(session);
              const replayed=!!session.currentReplay;
              session.currentReplay=undefined;
              if(replayed || session.ai.lines[session.aiBeat]?.parallel || session.ai.lines.some(row=>row.memory) ||
                  session.ai.choices.length || investigationView(branch) || session.ai.testimony ||
                  atCourtOpening(session) || hearingActions(branch,session).deduce)
                return chooseAiReply(session);
            }).catch(error=>fault(session,error));
            return;
          }
          if (session.journey && event?.reason === 'title' && event.path === 'Act02_Chapter05/Act02_Chapter05_Adv09')
            void keepEnding('complete',session.route).catch(() => {journalUnavailable = true;});
          home(message);
        }
      });
      if (resume && !session.ai) {
        const track = await loadTrack(path);
        if (!track.commands.some(c => c.params.Text?.value?.parts?.some(p => p.id === resume)))
          throw new Error('旧书签中的台词与本节不符');
      }
      signal.throwIfAborted();
      await session.run.init(path,{direct:path !== firstScene && path !== playerOpeningPath && opening !== 2,saved,resume,playerRoute,opening,playedOpening,
        aiBook:floorSave?.aiBook,
        aiDossier:floorSave && restoredDialogueDossier(floorSave,session.ai.lines,session.profile?.name)});
      if (current === session && session.ritualEnding) controls.open('hearing');
    } else {
      session.scene = await context(path);
      signal.throwIfAborted();
      const actors = new Map();
      for (const c of session.scene.track.commands) {
        for (const part of c.params.Text?.value?.parts || []) {
          if (part.id && c.params.AuthorId?.value) actors.set(part.id,c.params.AuthorId.value);
        }
      }
      session.rows = [...session.scene.text.values()].map(row => ({id:row.id,actor:actors.get(row.id) || row.actor,path}));
      if (resume) {
        session.index = session.rows.findIndex(row => row.id === resume);
        if (session.index < 0) throw new Error('书签中的台词与本节不符');
        session.pages=session.rows.slice(0,session.index).map(row=>({row}));
        session.pageIndex=session.pages.length-1;
      }
      session.loading = false;
      await advance();
    }
    if (session.ai) notifyVisibleBeat(session);
    else if (current === session && !historyReplay) notifyStageReady();
    if (!tavernGame && typeof spoken?.text === 'string' && session.profile && session.row && session.lastScene)
      showLocalSpeech(session,spoken.text.slice(0,320),spoken.page,true);
  } catch (error) { fault(session,error); }
}

function canSpeak() {
  if(historyReplay)return false;
  if(current?.submitting || current?.ai?.lines[current.aiBeat+1]?.procedure || investigationView(visibleBranch(current)))return false;
  const profile = current?.run ? current.run.playerProfile : current?.profile;
  return (!tavernGame || current?.path === playerOpeningPath || current?.path === questioningPath || current?.run?.flow.vars.playerMetEma) && profile && current.lastScene && !current.spoken && !ui.dialogue.hidden &&
    !current.loading && !current.run?.busy && !current.run?.trial.isOpen() && !current.run?.trial.state?.debating;
}
function showLocalSpeech(session,text,page=0,instant=false) {
  const pages = splitPlayerSpeech(text);
  if (!pages.length) return;
  const index = Number.isSafeInteger(page) ? Math.max(0,Math.min(page,pages.length-1)) : 0;
  session.spoken = {text,pages,page:index};
  log.push({speaker:session.profile.name,text});
  controls.setCanGoBack(true);
  audio.stop('voice');
  paintPlayer(session,session.profile.name,pages[index],instant);
  scheduleAuto(3200);
}
async function openSpeech() {
  if (!canSpeak()) return;
  const session = current;
  const language = ui.language.value, ja = language === 'ja';
  cancelAutoWait?.();
  const draft = await editSpeech({language,label:ja ? '自分の台詞' : '玩家发言',signal:session.controller.signal,
    submitLabel:tavernGame ? (ja ? '下書きに入れる' : '带入聊天草稿') : (ja ? '話す' : '发言'),limit:tavernGame ? 1000 : 320});
  if (!draft.accepted || current !== session) return;
  const text = draft.value.trim();
  if (tavernGame) {
    checkChat();
    window.parent.postMessage({channel:'manosaba.stage.v1',type:'ai-choice',nodeId:session.node?.id,text},location.origin);
  } else showLocalSpeech(session,text);
}
speechDialog.addEventListener('close',() => {if (current && !current.spoken) scheduleAuto(current.readDelay || 2200);});
ui.mode.onchange = () => directory(ui.scene.value);
function openGallery() {
  const url = new URL(ui.gallery.href);
  if (location.pathname.endsWith('/preview/manosaba.html')) url.searchParams.set('stage','preview');
  if (tavernGame) {
    checkChat();
    const scope = window.parent.getManosabaSession();
    url.search = new URLSearchParams({embed:'tavern',avatar:scope.avatar,chatId:scope.chatId});
  }
  (entryWindow === window ? location : entryWindow.location).assign(url);
}
ui.gallery.onclick = event => { event.preventDefault(); openGallery(); };
async function exitGame() {
  if (!tavernGame) { entryWindow.location.replace('about:blank'); return; }
  try {
    await autoSaveWrites;
    await waitForChatWrites();
    checkChat();
    await window.parent.exitManosabaChat();
  } catch (error) {
    ui.status.textContent = '退出未完成 · '+error.message;
  }
}
ui.chapter.onchange = () => fillScenes();
ui.language.onchange = async () => {
  const session = current;
  const row = session?.row;
  if (!row) return;
  try {
    if (session.pageIndex>=0 && session.pageIndex<session.pages.length-1) {
      if (!session.turningPage) await playPage(session,session.pageIndex);
    } else if (session.run) {
      if (!session.run.busy) await session.run.showLine(row,true);
    } else print(session,row,session.scene,true);
  } catch (error) { fault(session,error); }
};
ui.open.onclick = () => start(ui.scene.value,ui.mode.value,{profileId:current ? current.profile?.id || null : undefined});
async function activatePlayerPersona(profile,initial) {
  checkChat();
  const ensure=window.parent.ensureManosabaPlayerPersona;
  if (typeof ensure!=='function') throw new Error('请先更新酒馆的魔裁百破扩展，再登记主角');
  await ensure(profile,initial);
  checkChat();
}
const openingFor = startAt => startAt==='questioning' ? 1 : startAt==='hiro' ? 2 : undefined;
function startChoice({replay,startAt,playedOpening}) {
  const playerRoute=!replay;
  const opening=openingFor(startAt);
  const path=opening===1 ? questioningPath : opening===2 ? secondScene : firstScene;
  void audio.sfx('Sfx_System_StartGame_001');
  return start(path,'stage',{journey:true,playerRoute,opening,playedOpening,profileId:playerRoute ? activeProfile.id : null});
}
ui.start.onclick = async () => {
  if (editingProfile) return;
  if (tavernGame && !chatGamesEnabled && window.frameElement?.id==='ma-stage') {
    ui.status.textContent='请刷新酒馆页面以启用独立聊天存档。当前进度已保留。';
    return;
  }
  let profile,openingPlayback;
  if (!linkedScene) {
    editingProfile = true;
    try {
      let persona = null;
      if (tavernGame) persona = await window.parent.getManosabaPlayerPersona?.();
      const chosen = await editPlayerProfile({root:ui.stage,initial:activeProfile,persona,act:title.act,
        onSave:async (value,startAt) => {
          // Switching chats destroys this frame and its user activation. On touch
          // devices, launch the actual opening in the original start tap instead.
          const act=openingFor(startAt);
          if (act && chatGamesEnabled && matchMedia('(any-pointer: coarse)').matches) {
            audio.stopAll();
            const intro=new ScenePerformance({canvas:ui.picture},null,audio);
            openingPlayback=intro.movie('Act0'+act+'_Opening',act);
          }
          // A new game must not rebind the old chat's persona, even for a single frame.
          if (chatGamesEnabled) { profile=value; return; }
          if (tavernGame && activeProfile?.id && ['name','appearance','personality','description','avatar']
              .every(key=>(activeProfile[key] ?? '')===(value[key] ?? ''))) {
            await activatePlayerPersona(activeProfile,mvuVariables());
            return;
          }
          activeProfile = await storePlayerProfile(value,tavernGame
            ? profile=>activatePlayerPersona(profile,mvuVariables()) : undefined);
        }});
      if (!chosen) return;
      if (chatGamesEnabled) {
        let playedOpening;
        if (openingPlayback) {
          ui.stage.querySelector('video[data-opening]')?.focus({preventScroll:true});
          if (await openingPlayback) playedOpening=openingFor(chosen.startAt);
        }
        await autoSaveWrites;
        await switchGame({type:'new',profile,startAt:chosen.startAt,replay:chosen.replay,playedOpening});
      } else {
        void startChoice(chosen);
      }
    } catch (error) {
      ui.status.textContent = '无法开始游戏 · '+error.message;
      return;
    } finally { editingProfile = false; }
  } else {
    void audio.sfx('Sfx_System_StartGame_001');
    void start(linkedScene,ui.mode.value);
  }
};
ui.dialogue.onclick = ui.picture.onclick = () => advance();
document.addEventListener('keydown',event => {
  if (!current || editingProfile || current.statFxPlaying || speechDialog.open || controls.isOpen() || ui['story-prompt'].open || saveMenu?.isOpen() || event.repeat ||
      event.target.closest?.('input,textarea,[contenteditable=true],.mt-choices') ||
      !['Enter',' ','ArrowLeft','ArrowRight'].includes(event.key)) return;
  const focus = document.activeElement;
  if (['BUTTON','SELECT','A'].includes(focus.tagName) && focus.getClientRects().length &&
      focus !== ui.dialogue && !event.key.startsWith('Arrow')) return;
  event.preventDefault();
  if (event.key==='ArrowLeft') void previousLine();
  else void advance(false,event.key==='ArrowRight');
});

try {
  // Start static metadata, audio index and character catalog fetches in parallel with chat store init.
  const staticCatalogs = Promise.all([
    read('/resource/Scenario/index.json'),read('/resource/Text/index.json'),
    read('/resource/Text/Localization_zh-hans/Text/CharacterNames.txt',false),read('/resource/manosaba-names.json')
  ]);
  void audio.init().catch(() => {});
  composer ||= new GAL.manosabaCharacter.Composer({
    metadataUrl:'/resource/manosaba-characters.json',charactersUrl:'/resource/Characters/'
  });
  void composer.catalog().catch(() => {});
  if (tavernGame) {
    const initial = await openChatStore();
    lastResume = initial.resume;
    lastNode = initial.currentNode;
    availableSlots = initial.hasSlots || (!lastResume && await hasRouteResume());
    if (initial.playerProfile) activeProfile = await readPlayerProfile(initial.playerProfile);
  } else activeProfile = await readPlayerProfile().catch(() => null);
  const [tracks,textIndex,characterNames,styles] = await staticCatalogs;
  authorStyles = styles.authors;
  const localized = new Map(textIndex.filter(x => x.category.endsWith('/Scripts')).map(x => [x.name,x.file]));
  for (const track of tracks) {
    const text = localized.get(track.path.split('/').pop());
    if (text) scenes.set(track.path,{track:track.file,localized:text});
  }
  let japanese = '';
  for (const row of characterNames.split(/\r?\n/)) {
    if (row.startsWith('; ')) japanese = row.slice(2);
    const m = /^(\w+):\s*(.+)$/.exec(row);
    if (m) names.set(m[1],{ja:japanese,zh:m[2]});
  }
  const query = new URLSearchParams(location.search), selected = query.get('scene');
  linkedScene = !tavernGame && query.get('play') !== '1' && scenes.has(selected) ? selected : null;
  ui.mode.value = query.get('mode') === 'read' || (scenes.has(selected) && !isMainScene(selected) && !selected.startsWith('Common/')) ? 'read' : 'stage';
  const pendingGame=takeGame();
  const act = pendingGame?.startAt==='hiro' ? 2 : titleAct();
  directory(selected || (act === 2 ? secondScene : firstScene));
  saveMenu = mountSaveMenu(ui.stage,{valid:validSave,label:saveLabel,save:saveSlot,onInventory:slotsAvailable,
    chatGames:(values,entries)=>listGames(values,entries,validSave,livePreview),openChatGame});
  controls = initManosabaMenu({
    onMusicVolume(v) { audio.setVolume('bgm',v); audio.setVolume('ambient',v); },
    onSfxVolume(v) { audio.setVolume('sfx',v); },
    onVoiceEnabled(on) { voiceEnabled = on; if (!on) audio.stop('voice'); },
    onAuto(on) { auto = on; scheduleAuto(2200); },
    onPreviousLine:previousLine,onNextLine:() => advance(false,true),
    onPanelChange(name) {
      if(name)current?.stopNotes?.();
      current?.run?.trial.pause(Boolean(name));
    },onRoutes:showRoutes,
    onTitle:() => home(),getLog:() => log,getOverview:overviewData,submitRitual,onSaveSlots:showSaveMenu,canSave,
    canSpeak,onSpeak:openSpeech
  });
  controls.setPlaying(false);
  title = window.ManosabaTitle.mount(ui.cover,{
    settings:() => controls.open('options'),gallery:openGallery,exit:exitGame,
    load:() => showSaveMenu('load'),
    act
  });
  title.setLoadAvailable(canLoad());
  if (!tavernGame) void slotIndex().then(entries => slotsAvailable(entries.length > 0)).catch(() => {});
  document.body.dataset.ready = 'true';
  notifyStageReady();
  if(query.get('settings')==='director')controls.openDirectorSettings();
  ui.start.disabled = ui.open.disabled = false;
  const restoredId = query.get('restoreNode');
  const autoRestoreById = Boolean(tavernGame && restoredId && lastNode?.id === restoredId && lastResume?.nodeId === restoredId && validSave(lastResume));
  const returnToTitle = query.get('title') === '1';
  if (returnToTitle) {
    const url = new URL(location.href);
    url.searchParams.delete('title');
    replaceStageUrl(url);
  }
  const autoRestoreLatest = Boolean(!restoredId && !returnToTitle && tavernGame && lastNode && lastResume?.nodeId === lastNode.id && validSave(lastResume) &&
    (isAiSave(lastResume) || lastResume.path === playerOpeningPath || lastResume.path === questioningPath || lastResume.run?.flow?.vars?.playerRoute));
  if(historyReplay){
    const id=query.get('historyNode'),source=query.get('sourceId');
    const replay=await readFloorReplay(id);
    if(source && !replay.guide?.segments.some(s=>s.from===source))throw Error('本楼没有对应的原作演出');
    const beat=source?replay.compiled.lines.findIndex(l=>l.native && l.sourceId===source):0;
    // Historical previews use the existing corner control and Escape. No
    // second set of controls overlays the scene.
    ui.menu.title='返回楼层记录';
    ui.menu.setAttribute('aria-label',ui.menu.title);
    ui.menu.removeAttribute('aria-controls');
    ui.menu.addEventListener('click',event=>{
      event.stopImmediatePropagation();
      replayEvent('replay-close');
    },true);
    await start('AI/'+id,'stage',{nodeId:id,floorSave:{...replay.save,aiBeat:storedDialogueBeat(replay.compiled,beat)},replay});
  }else if (pendingGame?.type==='new') {
    if (lastResume || lastNode || activeProfile || availableSlots) throw Error('这条聊天已经有进度，已取消新游戏。');
    ui.start.disabled=true;
    try {
      if (!pendingGame.replay) activeProfile=await storePlayerProfile(pendingGame.profile,
        profile=>activatePlayerPersona(profile,mvuVariables()));
      void startChoice(pendingGame);
    } finally { ui.start.disabled=false; }
  }else if (pendingGame?.type==='resume') {
    const {route}=pendingGame;
    const saved=await currentGame(route,validSave);
    if (validSave(saved)) void load(saved);
    else ui.status.textContent='此聊天的存档已变化，请重新选择。';
  }else if (tavernGame && restoredId) {
    const url = new URL(location.href);
    url.searchParams.delete('restoreNode');
    const beat=url.searchParams.get('restoreBeat');
    const dialogueVersion=url.searchParams.get('restoreDialogueVersion');
    url.searchParams.delete('restoreBeat');
    url.searchParams.delete('restoreDialogueVersion');
    history.replaceState(null,'',url);
    if (autoRestoreById){
      const save=isAiSave(lastResume)&&beat!=null&&/^\d{1,6}$/.test(beat)
        ? {...lastResume,aiBeat:Number(beat),aiDialogueVersion:dialogueVersion==='1'?1:0} : lastResume;
      void load(save,{fromStore:true});
    } else void audio.bgm('Bgm_36_1');
  } else if (autoRestoreLatest) {
    void load(lastResume,{fromStore:true});
  } else {
    void audio.bgm('Bgm_36_1');
  }
} catch (error) {
  stageFailed = true;
  replayEvent('replay-error');
  ui.status.textContent = '舞台初始化失败 · ' + error.message;
  if (tavernGame && !document.body.dataset.ready && (error.cause instanceof TypeError ||
      error.cause?.name === 'TimeoutError' || [401,403,408,429].includes(error.status) || error.status >= 500)) {
    window.parent.postMessage({channel:'manosaba.stage.v1',type:'startup-unavailable',status:error.status},location.origin);
  }
  console.error(error);
}
