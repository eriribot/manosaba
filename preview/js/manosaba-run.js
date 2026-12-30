import {ManosabaFlow} from './manosaba-flow.js';
import {branchCourtCast,filterBranchBook,readDossier,visibleBranchBook} from './manosaba-prison-model.js';
import {awakeningAtEntry} from './manosaba-bond-choices.js';
import {hiroDeathLine} from './manosaba-case-records.js';
import {ScenePerformance} from './manosaba-performance.js';
import {TrialUI, updateWitchBook} from './manosaba-trial.js';
import {Credits, promptStory} from './manosaba-interludes.js';
import {disclosesRitual, heardMeruruSecret, restoredRitualKnowledge} from './manosaba-ritual-knowledge.js';
import {atLoungeQuestioning, meetingScene, meetingPath, freeChoice, questioningScene, questioningPath, questioningFollowup, questioningChoiceSpeak, questioningChoiceContinue} from './manosaba-player-opening.js';
import {splitPlayerSpeech} from './manosaba-player-speech.js';
import {actorNames,isValidTrialEvidence,objectionVoices,resolveTrialEvidence,trialBookScene,trialCases} from './manosaba-ai-protocol.js';
import {claimPartner,challengeDraft} from './manosaba-trial-partner.js';
import {caseEvidence,loungeHandbook} from './manosaba-case-events.js';

export const firstScene = 'Act01_Chapter01/Act01_Chapter01_Adv01';
export const secondScene = 'Act02_Chapter01/Act02_Chapter01_Adv01';
export const chapterOf = path => path.split('/')[0];
export const isMainScene = path => /^Act\d+_Chapter\d+\//.test(path) && !path.endsWith('_TrialInit');
const value = (command, key) => command.params[key]?.value;

let entryBooks;
async function firstVisitBook(path) {
  entryBooks ||= fetch('/resource/manosaba-entry-books.json').then(response=>{
    if(!response.ok) throw new Error('图鉴进度 HTTP '+response.status);
    return response.json();
  }).catch(error=>{entryBooks=null;throw error;});
  const {scenes,states}=await entryBooks;
  return Object.hasOwn(scenes,path) ? structuredClone(states[scenes[path]]) : null;
}

export class StoryRun {
  constructor(session, host) {
    this.session = session;
    this.host = host;
    this.signal = session.controller.signal;
    this.uiState = {control:true, auto:true};
    this.ritualDisclosed = false;
    this.flow = new ManosabaFlow({loadTrack:host.loadTrack, language:host.language, variables:host.globals(),
      onSoftReset:() => {
        if (this.disposed || this.signal.aborted) return;
        this.performance.resetScene();
        this.performancePath = null;
      }});
    this.performance = new ScenePerformance(host.stage, host.composer, host.audio, style => {
      if (!style) host.hideText();
      else host.printerStyle(style);
    }, {variables:() => this.flow.vars, branchCast:chapter=>branchCourtCast(this.flow.dossier,chapter),
      language:host.language, onDiagnostic:host.diagnostic, voiceEnabled:host.voiceEnabled});
    this.trial = new TrialUI({root:host.root, audio:host.audio, language:host.language, onNext:() => host.advance(),
      onBookClose:host.onBookClose, onPlayerDossier:host.onPlayerDossier,
      publicIdentity:host.publicIdentity,
      onBookDetail:(category,id,version) => {
        if (category === 'Profile' && id === 'Margo' && version === 2) this.ritualDisclosed = true;
      },
      onObjection:label => this.requestJump({label, call:true}),
      onTimeout:() => this.requestJump({path:'System/System_Subroutine', label:'TimeIsUp', timeout:true})});
    this.credits = new Credits(host.credits);
    this.timedBranches = new Set();
    this.busy = false;
    this.disposed = false;
    this.pendingAutoSaves = [];
  }
  async init(path, {direct, saved, resume, playerRoute = false, aiDossier, aiBook, opening, playedOpening} = {}) {
    if (saved?.flow) {
      this.pendingAutoSaves = saved.pendingAutoSaves || [];
      this.trial.setRestoring(true);
      await this.flow.restore(saved.flow);
      this.ritualDisclosed = restoredRitualKnowledge(saved,this.flow.track,this.session);
      if (!saved.flow.dossier) this.restoreAwakening(path);
      this.signal.throwIfAborted();
      const globals = this.host.globals();
      for (const key of ['g_gameProgress','g_moviePlayed'])
        this.flow.vars[key] = Math.max(this.flow.vars[key] || 0, globals[key] || 0);
      this.flow.vars.g_playedCorrectChoice = (this.flow.vars.g_playedCorrectChoice | 0) | (globals.g_playedCorrectChoice | 0);
      this.host.persist(this.flow);
      let trialSave = saved.trial;
      if (saved.flow.vars?.playerQuestionedInLounge === undefined && atLoungeQuestioning(this.flow)) {
        this.flow.vars.playerQuestionedInLounge = true;
        // The lounge ShowUI was absent in these saves. Adv05 takes over the button at hasWitchBook.
        if ((path === questioningScene || path === questioningFollowup) && !this.flow.vars.hasWitchBook) {
          trialSave = {...trialSave,bookVisible:true,profileBookHidden:false};
        }
      }
      await this.restoreTrial(trialSave);
      this.signal.throwIfAborted();
      this.syncPrisonBook({complete:true});
      await this.performance.restore(saved.performance,this.flow);
      this.signal.throwIfAborted();
      Object.assign(this.uiState, saved.uiState);
      this.host.setHUD(this.uiState);
      if (saved.style) this.host.printerStyle(saved.style);
      if (saved.row) {
        await this.showLine(saved.row, true);
        this.host.rememberPage?.(saved.row);
        const pending = this.flow.track.commands[this.flow.pending?.index];
        if (!pending || (saved.row.debate && pending.type === 'Stop' && this.flow.pending.kind !== 'choice')) {
          this.trial.setRestoring(false);
          this.session.loading = false;
          return;
        }
      }
    } else {
      const directQuestioning = path === questioningPath;
      await this.flow.start(path, {direct,variables:{playerRoute,playerMetEma:directQuestioning || opening === 2,
        playerQuestionedInLounge:directQuestioning,playerQuestioningDirect:directQuestioning}});
      if (direct) this.restoreAwakening(path);
      if (direct && ((isMainScene(path) && !/_Bad\d+$/.test(path)) || directQuestioning)) {
        const baseline = await firstVisitBook(directQuestioning ? questioningFollowup : path);
        if (baseline) {
          this.trial.state.book = baseline;
          this.flow.preparedBookPath = directQuestioning ? questioningScene : path;
        }
        this.syncPrisonBook({complete:true});
      }
      if (aiDossier) this.flow.dossier = readDossier(aiDossier);
      if (aiBook || aiDossier) this.syncBranchBook({book:aiBook,dossier:this.flow.dossier});
      this.signal.throwIfAborted();
      await this.performance.enterScene(path);
      this.performancePath = path;
      this.signal.throwIfAborted();
      this.resume = resume;
      this.performance.seeking = Boolean(resume);
      await this.host.stage.background(null, {id:'Overlay', color:'#000000'});
    }
    this.signal.throwIfAborted();
    this.host.status('');
    if (opening && !saved && !resume) await this.playOpening(opening,playedOpening===opening);
    this.session.loading = false;
    await this.advance();
  }
  async playOpening(act,alreadyPlayed=false) {
    const vars = this.flow.vars;
    this.host.hideText();
    this.performance.instant = false;
    if (act === 2) {
      vars.g_gameProgress = Math.max(6,vars.g_gameProgress);
      // Adv04 issues the new handbook. Until then, don't show Act I's deaths in Hiro's prologue.
      vars.hasWitchBook = false;
      vars.isDebugDirectJump = false;
      this.trial.state.book = {};
      this.trial.state.bookVisible = false;
      this.syncPrisonBook({complete:true});
      this.trial.sync();
    }
    const played = alreadyPlayed || await this.performance.movie('Act0'+act+'_Opening',act);
    this.signal.throwIfAborted();
    if (played) {
      vars.g_moviePlayed = Math.max(act,vars.g_moviePlayed);
      // Only suppress the later Adv04 cue in a run that already showed this movie.
      if (act === 1) vars.loungeOpeningPlayed = true;
      else if (act === 2) vars.hiroOpeningPlayed = true;
    }
    this.host.persist(this.flow);
  }
  get ritualKnown() {
    return this.ritualDisclosed || heardMeruruSecret(this.flow.dossier);
  }
  get playerProfile() {
    return this.flow.vars.playerRoute && !this.flow.vars.playerMetEma ? null : this.session.profile;
  }
  snapshot() {
    return {flow:this.flow.snapshot(), trial:this.trial.snapshot(), performance:this.performance.snapshot(), ritualKnown:this.ritualKnown,
      ...(this.pendingAutoSaves.length ? {pendingAutoSaves:[...this.pendingAutoSaves]} : {}),
      row:this.row, uiState:{...this.uiState}, style:this.host.style()};
  }
  restoreAwakening(path) {
    const stage = awakeningAtEntry(path,this.flow.track.commands,this.flow.path===path ? this.flow.index : 0);
    if (stage) this.flow.applyBondEvent('story/yuki-entry/'+stage,[{action:'awaken',options:{stage}}]);
  }
  syncBranchBook(state) {
    const book=visibleBranchBook(state);
    this.trial.state.noahAlias=state.progress?.chapter==='Act01_Chapter01' && state.progress.story?.noahAlias===true;
    this.trial.state.branchHandbook=true;
    this.trial.state.book=book;
    this.trial.state.bookVisible=Object.values(book).some(group=>Object.values(group).some(v=>v>0));
    this.trial.sync();
  }
  syncPrisonBook(options) {
    if (atLoungeQuestioning(this.flow) && !this.flow.vars.hasWitchBook &&
        [questioningPath,questioningScene,questioningFollowup].includes(this.flow.path)) {
      this.trial.state.book=loungeHandbook(this.trial.state.book);
      this.trial.state.branchHandbook=true;
    }
    const book = filterBranchBook(this.flow.dossier,this.trial.state.book);
    this.trial.state.book = book;
    const profiles = this.flow.syncPrisonBook(book.Profile,options);
    if (profiles && profiles !== book.Profile) book.Profile = profiles;
  }
  async restoreTrial(saved = {}) {
    if (saved.bookRevision >= 2 || !saved.book) { this.trial.restore(saved); return; }
    // Old saves missed the unconditional chapter inventory call. Only replay a reset passed by the saved cursor.
    const frames = [this.flow, ...this.flow.stack.toReversed()];
    for (const frame of frames) {
      if (!isMainScene(frame.path)) continue;
      const track = await this.flow.trackFor(frame.path);
      const command = track.commands.slice(0,frame.index).findLast(c => c.type === 'GosubResetWitchBook' && !c.indent);
      if (!command) continue;
      const target = await this.flow.witchBookReset(command,frame.path);
      if (!target) continue;
      const replay = new ManosabaFlow({loadTrack:p => this.flow.trackFor(p)});
      await replay.start(target[0],{variables:this.flow.vars});
      replay.index = replay.track.commands.length;
      await replay.call(...target);
      const inventory = {book:{}};
      while (true) {
        this.signal.throwIfAborted();
        const event = await replay.next();
        if (event.kind === 'end') break;
        if (!['UpdateWitchBook','ClearWitchBook'].includes(event.command?.type)) throw new Error('手册重建时遇到意外指令');
        updateWitchBook(inventory,event.command);
      }
      for (const [group,entries] of Object.entries(saved.book))
        Object.assign(inventory.book[group] ||= {},entries);
      saved = {...saved,book:inventory.book};
      break;
    }
    this.trial.restore({...saved,bookRevision:2});
  }
  get canSave() {
    return !this.disposed && ((!this.busy && this.row) || this.flow.pending?.kind === 'choice' ||
      ['ChoiceEvidence','ChoiceMapArea'].includes(this.flow.track?.commands[this.flow.pending?.index]?.type));
  }
  dispose() {
    this.disposed = true;
    this.trial.dispose();
    this.credits.hide();
    this.performance.stop();
  }
  requestJump(destination) {
    if (this.disposed || this.jump) return false;
    if (destination.call && (this.busy || !this.row?.debate || this.row.path !== this.flow.path ||
      !this.trial.hasObjection(destination.label))) return false;
    this.jump = destination;
    if (destination.timeout) this.trial.cancelPending();
    this.performance.skip(true);
    if (!this.busy) void this.host.advance(true);
    return true;
  }
  async challenge(row,button,term=value(row.command,'FloorClaim')) {
    if(this.disposed || this.busy || this.row!==row || this.trial.isOpen())return;
    const trial=value(row.command,'FloorTrial');
    const chapter=trialCases[trial]?.dir, speaker=actorNames.get(row.actor);
    if(!chapter || !speaker || !term)return;
    this.host.pauseForClaim();
    const clues=caseEvidence(chapter,this.trial.state.book);
    const partner=claimPartner(chapter,row.actor,this.flow.dossier);
    const claim={partner,actor:row.actor,term,language:this.host.language()};
    const speak=async(withEvidence,show)=>{
      this.signal.throwIfAborted();
      const witch=partner.id==='Hiro' && this.performance.court?.seats.CreatureHiro>=0;
      const kind=witch?'CreatureHiro':partner.id;
      if(withEvidence){
        this.performance.instant=false;
        await this.performance.execute({type:'GosubToObjectionCutIn',params:{
          CutInKind:{value:kind},Index:{value:2},VoicePath:{value:objectionVoices[kind][2]},Volume:{value:1}
        }});
        this.signal.throwIfAborted();
      }
      return this.performance.withClaimSpeaker(kind,show);
    };
    try {
      const answer=await this.trial.challenge(button,chapter,clues,claim,speak);
      if(!answer || this.disposed || this.signal.aborted || this.row!==row)return;
      const evidence=resolveTrialEvidence(trial,answer.id,clues);
      if(answer.action==='Objection' && (!evidence || this.trial.state.book.Clue?.[answer.id]!==clues[answer.id]))return;
      this.host.respondToQuestion(challengeDraft(claim,evidence,answer.exchange));
    } catch(error) {
      if(error.name!=='AbortError' && !this.disposed)this.trial.showToast('质证暂时无法完成，请重试。');
    }
  }
  async showLine(row, redraw = false) {
    this.row = row;
    if (this.trial.playerProfile !== this.playerProfile) {
      this.trial.playerProfile = this.playerProfile;
      this.trial.sync();
    }
    const scene = await this.host.context(row.path);
    this.signal.throwIfAborted();
    const {text, name} = this.host.line(row, scene);
    if (row.debate) {
      this.host.hideText();
      const literal=row.path.startsWith('AI/') && !row.sourceTextId;
      const onClaim=literal && this.host.pauseForClaim && ((button,term)=>void this.challenge(row,button,term));
      this.trial.showDebate(row.command, {path:row.path, text, actor:row.actor, speaker:name,literal,onClaim});
      this.host.record(row, name, text, redraw,literal);
    } else {
      this.trial.dismissDebate();
      this.host.print(row, scene, redraw);
    }
    if (disclosesRitual(row.path,row.id)) this.ritualDisclosed = true;
    if (row.debate && !redraw) {
      this.saveCheckpoints();
      const {debating,timerPaused,remaining,badId} = this.trial.state;
      const key = row.path + '|' + badId;
      const timed = Boolean(debating && !timerPaused && remaining > 0 && badId && !this.timedBranches.has(key));
      if (timed) this.timedBranches.add(key);
      if (timed || this.trial.hasObjection()) this.host.branch?.({path:row.path,kind:'debate',command:row.command,timed,badId});
    }
    if (!redraw && this.trial.restoring) this.trial.setRestoring(false);
  }
  async finishSeek() {
    await this.performance.flushSeek();
    this.signal.throwIfAborted();
    for (const channel of ['bgm','ambient']) {
      const sound = this.performance.audioState[channel];
      if (sound) void this.host.audio[channel](...sound);
    }
  }
  async dialog(command, path, debate, redraw = false) {
    const part = value(command, 'Text')?.parts?.[0];
    let id = part?.id;
    if (!id && !part?.text) return false;
    const actor = value(command, 'AuthorId') || (debate && /_([A-Za-z]+)\d+$/.exec(id)?.[1]) || '';
    const row = {path, id, actor, literal:part.text, debate,...(command.sourceTextId && {sourceTextId:command.sourceTextId})};
    if (command.sourceVoice!==undefined) row.sourceVoice=command.sourceVoice;
    if (debate) row.command = command;
    if (this.resume && id !== this.resume) {
      this.host.rememberPage?.(row);
      return false;
    }
    if (debate && actor && !redraw) await this.performance.speaker(actor);
    const restoringBookmark = Boolean(this.resume);
    if (restoringBookmark) this.resume = null;
    if (restoringBookmark && this.performance.seeking) await this.finishSeek();
    else {
      await this.performance.settle();
      this.signal.throwIfAborted();
    }
    await this.showLine(row,redraw);
    // Bookmarks predating flow snapshots store only their last visible line.
    if (restoringBookmark) this.ritualDisclosed ||= restoredRitualKnowledge({row},this.flow.track,this.session);
    if ((row.sourceVoice ?? actor) && !redraw && this.host.voiceEnabled(path,command.sourceTextId)) void this.host.audio.voice(command.sourceTextId || id);
    this.saveCheckpoints();
    if (!redraw) this.host.rememberPage?.(row);
    return debate || value(command, 'WaitForInput') !== 0;
  }
  async interact(event) {
    const {path, track, command} = event;
    const scene = await this.host.context(path);
    this.signal.throwIfAborted();
    const options = {path, language:this.host.language(), flags:this.flow.vars, text:id => this.host.line({id}, scene).text};
    if (event.kind === 'choice') {
      this.trial.dismissDebate();
      if (this.performance.seeking) await this.performance.flushSeek();
      else await this.performance.settle();
      this.signal.throwIfAborted();
      const own = path === meetingPath && event.options.find(option => option.textId === freeChoice);
      if (own) options.freeInput = {id:own.id,edit:this.host.editSpeech,
        editorTitle:options.language === 'ja' ? '自分の台詞' : '玩家发言',submitLabel:options.language === 'ja' ? '話す' : '发言'};
      const replyOption = path === questioningPath && event.options.find(option => option.textId === questioningChoiceSpeak);
      if (replyOption) options.freeInput = {id:replyOption.id,edit:this.host.editSpeech,promptFirst:true,
        ...this.host.questioningInput(options.language)};
      const selection = this.trial.choose(event.options, options);
      if (event.options.some(option => disclosesRitual(path,option.textId))) this.ritualDisclosed = true;
      this.saveCheckpoints();
      this.host.branch?.(event);
      const selected = await selection;
      this.signal.throwIfAborted();
      const id = selected?.id ?? selected;
      if (own && id === own.id) {
        const reply = selected.text;
        Object.assign(this.flow.vars,{playerMeetingReply:reply,playerReplyPage:0,playerReplyPages:splitPlayerSpeech(reply).length});
      }
      if (replyOption && id === replyOption.id) return this.host.respondToQuestion(selected.text);
      if (!this.jump) {
        this.flow.choose(id);
        this.host.picked?.(id);
        if (path === questioningPath && event.options.some(option => option.id === id && option.textId === questioningChoiceContinue)) {
          // Keep the chosen script cursor. It returns to the caller, or enters Adv05 for a direct visit.
          const saved = this.snapshot();
          saved.flow.vars.playerRoute = false;
          saved.row = null;
          saved.pendingAutoSaves = [{scriptPath:path,lineIndex:command.line,inlineIndex:command.inline ?? 0}];
          const destination = saved.flow.vars.playerQuestioningDirect ? questioningFollowup : saved.flow.stack.at(-1).path;
          await this.host.continueOriginal(destination,saved);
          return true;
        }
      }
      return;
    }
    if (command.type === 'ChoiceEvidence' || command.type === 'ChoiceMapArea') {
      if(path.startsWith('AI/') && command.type==='ChoiceEvidence'){
        const correct=value(command,'CorrectEvidenceId'), floorTrial=value(command,'FloorTrial');
        const bookScene=trialBookScene(floorTrial);
        if(!bookScene || !isValidTrialEvidence(floorTrial,correct))throw Error('未知的案件举证');
        // Seeking a previously reached beat can cross an already-resolved question.
        // A bookmark on the question itself still reopens the book on the next click.
        if(this.resume){this.flow.answer(correct);return;}
        options.evidenceBook=this.session.floorSave?.aiCaseProgress
          ? {Clue:caseEvidence(trialCases[floorTrial].dir,this.trial.state.book)} : await firstVisitBook(bookScene);
        this.signal.throwIfAborted();
        if(!command.sourceScene)options.acceptEvidence=id=>id===correct;
      }
      if (this.performance.seeking) await this.performance.flushSeek();
      else await this.performance.settle();
      this.signal.throwIfAborted();
      this.saveCheckpoints();
      this.host.branch?.(event);
      const answer = await this.trial.interact(command, options);
      this.signal.throwIfAborted();
      if (!this.jump) this.flow.answer(answer);
    } else if (this.trial.executionVisible) {
      this.host.pauseAuto?.();
      await this.trial.waitExecution();
      this.signal.throwIfAborted();
      if (!this.jump) await this.flow.gotoLabel('ExecutionConfirmed');
    } else if (this.credits.act) {
      const label = await this.credits.boundary(track.labels, command.line, this.signal);
      if (!label) throw new Error('片尾缺少回调标签');
      await this.flow.gotoLabel(label);
    } else if (this.row?.debate && command.type === 'Stop') {
      this.host.status('点选证言中标出的词句');
      return true;
    } else if (command.type === 'Stop') {
      this.host.end('本节演出结束',event);
      return true;
    } else throw new Error('缺少交互选项 · ' + path + ' · ' + command.type + ' · ' + (command.line + 1));
  }
  saveCheckpoints() {
    const points = this.pendingAutoSaves.splice(0);
    if (!points.length && this.pendingBookCheckpoint) points.push(this.pendingBookCheckpoint);
    this.pendingBookCheckpoint = null;
    for (const point of points) this.host.checkpoint(point);
  }
  async command(event) {
    const {command, path} = event, type = command.type;
    if(type==='FloorParallel' && path.startsWith('AI/')){
      // Both snapshots are taken under an opaque black frame. The cutaway
      // gets an empty stage, and returns the exact cast, camera and score.
      const performance=this.performance;
      if(value(command,'Enter')){
        const main=this.parallelReturn ??= performance.snapshot();
        const overlay=main.layers.Overlay;
        await performance.restore({...main,layers:overlay?{Overlay:overlay}:{},camera:{},court:null,audio:{},printer:'Default'},this.flow);
      }else if(this.parallelReturn){
        await performance.restore(this.parallelReturn,this.flow);
        this.parallelReturn=null;
      }
      return false;
    }
    if(type==='FloorCaseEvent' && path.startsWith('AI/')) {
      const index=value(command,'Index'), timeline=this.session.ai.caseTimeline;
      const {state,marker,beat}=timeline[index];
      // Seats are needed before the shot. The book belongs to the printed beat
      // (syncVisibleBranch), even when summon/open reuse the previous inventory.
      this.flow.dossier=readDossier(state.dossier);
      this.performance.syncBranchSeats();
      // The opening and title belong to the target line, including line zero
      // on a new floor. Keep earlier ceremonies silent when seeking past them.
      if (this.resume && this.performance.seeking && (marker.key==='open'||marker.key==='debate') &&
          this.session.ai.lines[beat]?.id===this.resume) {
        await this.finishSeek();
        this.performance.instant=false;
      }
      return false;
    }
    if (type === 'PrintTextModified' || type === 'PrintDebateText') {
      if (path===questioningScene && value(command,'Text')?.parts?.[0]?.id===hiroDeathLine) this.syncPrisonBook();
      return this.dialog(command, path, type === 'PrintDebateText', event.redrawTestimony);
    }
    if (type === 'ShowUI' || type === 'HideUI') {
      const on = type === 'ShowUI';
      const targets = (value(command, 'UINames') || []).map(n => n.value);
      if (on && path === questioningPath && this.flow.vars.playerRoute && targets.includes('WitchBookButtonUI')) {
        this.syncPrisonBook();
        // Pin the first visible line as the parent even if the player writes before the final choice.
        if (!this.resume) this.pendingAutoSaves.push({scriptPath:path,lineIndex:command.line,inlineIndex:command.inline ?? 0});
      }
      if (targets.includes('ControlPanel')) this.uiState.control = on;
      if (targets.includes('AutoToggle')) this.uiState.auto = on;
      this.host.setHUD(this.uiState);
      await this.trial.command(command, {path, language:this.host.language(), flags:this.flow.vars});
      return false;
    }
    const trialOptions = {path, language:this.host.language(), flags:this.flow.vars};
    if (type === 'ShowToastUI') {
      const scene = await this.host.context(path);
      this.signal.throwIfAborted();
      trialOptions.text = id => this.host.line({id}, scene).text;
    }
    if (type === 'RecordCorrectChoice') this.host.persist(this.flow);
    if (type === 'PlayMovie') {
      const movie = value(command,'MovieName');
      if (movie === 'Act01_Opening' && this.flow.vars.loungeOpeningPlayed) return false;
      if (movie === 'Act02_Opening' && this.flow.vars.hiroOpeningPlayed) return false;
    }
    const category = type === 'UpdateWitchBook' && value(command,'Category');
    if (this.host.checkpointBook && !this.resume) {
      const book = this.trial.state.book;
      const changed = type === 'ClearWitchBook' ? Object.keys(book).length > 0 :
        category && book[category]?.[value(command,'Id')] !== value(command,'Version');
      if (changed) {
        this.pendingBookCheckpoint ??= {scriptPath:path,lineIndex:command.line,inlineIndex:command.inline ?? 0};
      }
      if (type === 'ShowWitchBookUi' && this.pendingBookCheckpoint && this.row) this.saveCheckpoints();
    }
    if (await this.trial.command(command, trialOptions)) {
      if (type==='ClearWitchBook' || category==='Profile')
        this.syncPrisonBook();
      else if (category==='Clue')
        this.trial.state.book = filterBranchBook(this.flow.dossier,this.trial.state.book);
      return false;
    }
    switch (type) {
      case 'AutoSave':
        if (!this.resume) this.pendingAutoSaves.push({scriptPath:path,lineIndex:command.line,inlineIndex:command.inline ?? 0});
        break;
      case 'ProcessBadEnd': this.host.persist(this.flow); this.host.ending?.(path); break;
      case 'ClearBacklog': this.host.clearLog(); break;
      case 'HidePrinter': case 'ResetText':
        this.trial.dismissDebate(); this.host.hideText(); this.row = null; break;
      case 'ShowPrinter': break; // The following Print command supplies content and reveals the printer.
      case 'Skip': case 'ProcessInput': break; // Input holds are consumed at each movie, decision and dialogue boundary.
      case 'WaitForNextFrame':
        if (!this.performance.instant) await new Promise(resolve => requestAnimationFrame(resolve));
        break;
      case 'WaitForInput':
        if (this.trial.executionVisible) {
          // A bookmark beyond the phone already crossed this input boundary.
          if(this.resume && path.startsWith('AI/'))break;
          this.host.pauseAuto?.();
          await this.trial.waitExecution();
        }
        else if (!this.performance.instant) await promptStory('继续演出', [['next','继续']], this.signal);
        break;
      case 'BlockInteraction': await this.performance.wait(1000 * Number(this.flow.resolve(command.params.Duration) || 0)); break;
      case 'ShowCreditsUi': await this.credits.show(value(command, 'ActNumber'), this.host.language(), this.signal); break;
      case 'HideCreditsUi': this.credits.hide(); break;
      case 'ShowLoadUi': await this.host.chooseLoad(this.signal); break;
      default:
        if (!await this.performance.execute(command))
          throw new Error('未接入指令 ' + type + ' · ' + path + ' · ' + (command.line + 1));
    }
    return false;
  }
  async advance() {
    if (this.disposed) return;
    if (this.busy) {
      if (!this.flow.pending || this.credits.act) { this.performance.skip(); this.credits.skip(); }
      return;
    }
    this.busy = true;
    this.performance.instant = Boolean(this.resume);
    this.host.audio.stop('voice');
    try {
      let commands = 0;
      while (!this.disposed) {
        if (this.jump) {
          const dest = this.jump; this.jump = null;
          this.trial.dismissDebate();
          if (dest.call) await this.flow.callLabel(dest.label);
          else await this.flow.jump(dest.path, dest.label);
        }
        const previousPath = this.flow.path;
        const previousAct = this.flow.dossier.globals.playthrough;
        const event = await this.flow.next();
        this.signal.throwIfAborted();
        if (!this.resume && !this.session.ai) {
          // The male lead enters questioning before Adv04 reaches its original movie.
          if (previousPath === questioningScene && event.path === questioningPath && !this.flow.vars.loungeOpeningPlayed)
            await this.playOpening(1);
          // EndAdv can pass through a shared subroutine before reaching Hiro's first scene.
          else if (previousAct === 1 && this.flow.dossier.globals.playthrough === 2)
            await this.playOpening(2);
        }
        const stagePath = event.command?.sourceScene || (event.path === meetingPath ? meetingScene : event.path === questioningPath ? questioningScene : event.path);
        if (stagePath !== this.performancePath) {
          this.performancePath = stagePath;
          await this.performance.enterScene(stagePath);
          this.signal.throwIfAborted();
        }
        if (isMainScene(event.path) || event.path.startsWith('Common/')) this.host.location(event.path);
        if (event.kind === 'end') {
          if (this.performance.seeking) await this.performance.flushSeek();
          this.host.persist(this.flow);
          this.host.end(event.reason === 'eof' ? '本节演出结束' : '',event);
          break;
        }
        try {
          const paused = event.kind === 'command' ? await this.command(event) : await this.interact(event);
          if (paused && !this.jump) break;
        } catch (error) {
          if (!this.jump || error.name !== 'AbortError') throw error;
        }
        if (++commands % 64 === 0) await new Promise(resolve => setTimeout(resolve, 0));
      }
    } finally { this.busy = false; }
  }
}
