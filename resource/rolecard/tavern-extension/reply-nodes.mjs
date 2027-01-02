import {publicPlayer} from './player-state.mjs';
import {editReplyMessage} from './floor-history.mjs';
import {playBlock} from './manosaba-ai-protocol.js';
import {soloSlot} from './manosaba-adv-flow.js';
import {plain,writableScene,sceneFields,baipoRecord,publishVariables} from './baipo-variables.mjs';
import {backlogWarning,bookRequest,isBacklogNotice,isStoryMessage} from './identity.mjs';
import {playerActionText,historicalPlayerText} from './stage-choice.mjs';
import {syncFreshInvestigation} from './investigation-memory.mjs';
import {variableDesk} from './variable-assistant.mjs';
import {dateLabel} from './manosaba-story-time.js';
import {bondMap} from './manosaba-verdict-map.js';
import {loungeBrief,supperBrief,overnightBrief} from './manosaba-lounge.js';
// Message indexes and swipe indexes can both change. SillyTavern persists extra on each swipe.
const field = 'manosabaReplyNode';
const types = new Set(['normal', 'swipe', 'regenerate', 'continue', 'append', 'appendFinal']);
const idPattern = /^(?:[\da-f]{32}|[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12})$/i;
const uuid = () => Array.from(crypto.getRandomValues(new Uint8Array(16)), b => b.toString(16).padStart(2, '0')).join('');
const stamp = value => value ? new Date(value).getTime() : NaN;
const textReply = value => typeof value === 'string' && value.trim() && value.trim() !== '...';
const sameRoom = (a, b) => a && b && a.avatar === b.avatar && a.chatId === b.chatId;
const staleClock='舞台与酒馆的日期或进度未对齐。请刷新舞台，确认已读位置后重试。如果刚更新过程序，请先重启酒馆服务。';
const staleJump='跳案指令与当前日期、时段或案件不符。请从当前舞台重新选择一次快进。';
const staleFork='重抽起点与上一楼不符。请从上一楼继续，重新发送这次行动。';
function confirmsJump(opening,text){
  return opening?.calendarVersion===1 && opening.jumpTarget && opening.skipDraft &&
    text?.includes(opening.skipDraft) && text.match(/【导演指令：/gu)?.length===1;
}
// A turn-scoped instruction. The saved parent still precedes the debate banner.
function requestingCourt(view,text) {
  return text==='【导演指令：庭审/开始质证 开启本案第一轮质证。】' ? {...view,startQuestioning:true} : view;
}

// The stage validates the complete calendar draft. Here the persisted user
// turn must still identify exactly that actor, time slot type and morning room.
function bookingFor(text){
  if(typeof text!=='string' || text.match(/【导演指令：/gu)?.length!==1)return;
  return /【导演指令：放风\/(next\.)?memory\.([A-Za-z]+)\/\d+\/[^ 】\r\n]+ [^】\r\n]+】/u.exec(text);
}
function matchingBond(cue,text,morning){
  const booking=cue && bookingFor(text);
  if(!booking || Boolean(booking[1])!==Boolean(morning))return;
  const actor=booking[2];
  if(!Object.hasOwn(bondMap,actor) || cue!==(actor==='Leia'?'rehearsal':'memory.'+actor))return;
  const track=bondMap[actor];
  if(!morning || !morning.wake && morning.room===track.room)return track;
}

// Regeneration and editing reuse a detached copy of the pinned opening.
// Older private-visit hints have no authority to start a local insert.
function copyOpening(baseline,text,draft) {
  const copy=structuredClone(baseline);
  if(copy?.chapterContext?.focus==='Adv06' && copy.chapterContext.variant==='cellFree')
    copy.chapterContext=supperBrief(text) || copy.chapterContext;
  if(copy?.chapterContext?.focus==='Adv08')copy.chapterContext=overnightBrief(text) || copy.chapterContext;
  if(copy?.skipConfirmed && !confirmsJump(copy,text))delete copy.skipConfirmed;
  if(copy && (!matchingBond(copy.originalCue,text,copy.morning) ||
      draft!==undefined && bookingFor(text)?.[0]!==draft))delete copy.originalCue;
  return copy;
}

function precedingUser(chat,index) {
  for (let i=index-1;i>=0;i--) {
    const message=chat[i];
    if (!isStoryMessage(message)) continue;
    return message.is_user ? message : undefined;
  }
}

function stored(extra, started) {
  const value = extra?.[field];
  return value && value.started === stamp(started) && idPattern.test(value.requestId) &&
    idPattern.test(value.replyKey) && idPattern.test(value.nodeId) ? value : null;
}

// A cancelled request for a second take can lose gen_started on the message
// while leaving the single persisted swipe and its receipt intact.
function onlyTake(message) {
  if (!isStoryMessage(message) || message.is_user || message.swipes?.length!==1 || message.swipe_info?.length!==1 ||
      message.swipes[0]!==message.mes || !textReply(message.mes)) return null;
  const info=message.swipe_info?.[0], top=message.extra?.[field];
  const receipt=stored(info?.extra,info?.gen_started);
  return receipt?.confirmed && top?.confirmed && top.requestId===receipt.requestId && top.nodeId===receipt.nodeId &&
    top.replyKey===receipt.replyKey && top.started===receipt.started && sameRoom(top,receipt) ? receipt : null;
}

export async function nodeRequest(action, scope, payload, request = fetch) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 8500);
  try {
    const response = await request('/api/plugins/manosaba/nodes/' + action, {
      method: 'POST', credentials: 'same-origin', headers: SillyTavern.getContext().getRequestHeaders(),
      body: JSON.stringify({ ...scope, ...payload }), signal: controller.signal,
    });
    if (!response.ok) throw Object.assign(new Error('HTTP ' + response.status), {status:response.status});
    return await response.json();
  } finally { clearTimeout(timeout); }
}

function syncRestoredStage(stage, nodeId) {
  const requestId = uuid();
  return new Promise(resolve => {
    function done(ok) {
      clearTimeout(timer);
      window.removeEventListener('message', receive);
      resolve(ok);
    }
    function receive(event) {
      const reply = event.data;
      if (event.source === stage && event.origin === location.origin && reply?.channel === 'manosaba.stage.v1' &&
        reply.type === 'restore-result' && reply.requestId === requestId && reply.nodeId === nodeId) done(reply.ok === true);
    }
    const timer = setTimeout(() => done(false), 5500);
    window.addEventListener('message', receive);
    stage.postMessage({ channel: 'manosaba.stage.v1', type: 'restore-node', requestId, nodeId }, location.origin);
  });
}

export function installReplyNodes({ getContext, currentRoom, stageWindow, render, notify, request = nodeRequest, syncStage = syncRestoredStage, director, onWaitState }) {
  let generation;
  let restoring = false;
  let seen = [], variants = [], seenRoom;
  const working = new Map();
  const controllers = new Set();
  const pending = new WeakMap();
  const reviewNew=new WeakSet(),reviews=new WeakMap();
  let freshReport;
  const idleWait = () => ({ phase: 'idle', startedAt: 0, phaseStartedAt: 0, streamedChars: 0, dualApi: false, floorIndex: null, canCancel: false, nodeId: null });
  let waitInfo = idleWait();
  let waitCycle = 0;
  let activeArrange = null;
  let lastStreamPush = 0;
  let idleGraceTimer = null;

  function clearIdleGrace() {
    if (idleGraceTimer) { clearTimeout(idleGraceTimer); idleGraceTimer = null; }
  }
  function pushWait(patch) {
    clearIdleGrace();
    const next = patch.phase === 'idle' ? idleWait() : { ...waitInfo, ...patch };
    waitInfo = next;
    try { onWaitState?.({ ...waitInfo }); } catch { /* Listener errors must never block reply persistence. */ }
  }
  function cancelArrange() {
    if (!activeArrange || activeArrange.controller.signal.aborted) return false;
    activeArrange.manualCancel = true;
    activeArrange.controller.abort();
    return true;
  }

  // Some connection profiles keep waiting for the provider after abort().
  // Release the UI immediately and discard any late result from that request.
  async function awaitDirection(signal,send) {
    signal.throwIfAborted();
    let stop;
    const aborted=new Promise((_,reject)=>{
      stop=()=>reject(signal.reason);
      signal.addEventListener('abort',stop,{once:true});
    });
    try {
      const result=await Promise.race([aborted,send()]);
      signal.throwIfAborted();
      return result;
    } finally { signal.removeEventListener('abort',stop); }
  }

  function beginArrangement(replyKey,floorIndex,visible) {
    const controller=new AbortController();
    controllers.add(controller);
    const timer=setTimeout(()=>controller.abort(),305000);
    const job={replyKey,controller,manualCancel:false,finish(){
      clearTimeout(timer);
      controllers.delete(controller);
      if(activeArrange===job)activeArrange=null;
    }};
    if(visible){
      activeArrange=job;
      const now=Date.now();
      pushWait({phase:'directing',startedAt:waitInfo.startedAt || now,phaseStartedAt:now,dualApi:true,floorIndex,canCancel:true});
      render();
    }
    return job;
  }

  function bind(room, receipt, text='', activate=false, floorIndex=null) {
    if (receipt.confirmed) return Promise.resolve();
    if (working.has(receipt.replyKey)) return working.get(receipt.replyKey);
    let settledStage = false;
    const cycle = waitCycle;
    const recovering=!activate && Number.isInteger(floorIndex);
    const operation = (async () => {
      let result;
      if (receipt.ai) {
        const prepared=receipt.prepare && await request('prepare',room,{...receipt.prepare,requestId:receipt.requestId});
        if (receipt.prepare?.parentReplyKey && prepared?.baseline !== undefined) {
          const turn=receipt.playerTurn?.text || historicalPlayerText(precedingUser(getContext().chat,floorIndex));
          receipt.baseline=copyOpening(prepared.baseline,turn,receipt.bondDraft);
        }
        let play = pending.get(receipt);
        if (play === undefined) {
          play = /<ManosabaPlay>[\s\S]+?<\/ManosabaPlay>/i.test(text) ? text : '';
          if (receipt.profileId) {
            // Restoring an unbound reply waits for the same director as a
            // new turn. Keep background swipes silent and don't activate
            // the recovery node until the explicit restore has succeeded.
            const job=beginArrangement(receipt.replyKey,floorIndex,activate || recovering);
            const playerName=prepared?.playerProfile?.name || receipt.playerTurn?.name || receipt.playerName ||
              (prepared?.baseline || receipt.baseline)?.greetingPlayerName;
            const directing=requestingCourt(receipt.baseline || {},receipt.playerTurn?.text);
            const {signal}=job.controller;
            const stillHere=()=>activate && cycle===waitCycle && sameRoom(room,currentRoom()) &&
              selected(floorIndex,room)?.replyKey===receipt.replyKey && getContext().chat[floorIndex]?.mes===text;
            try {
              // The two responses cannot write each other's output. A failed
              // variable check must never discard successfully arranged faces.
              const evaluate=reviewNew.has(receipt) && director.review && stillHere() &&
                getContext().chatMetadata?.manosabaVariableReview===true;
              const [cues,check]=await Promise.allSettled([
                awaitDirection(signal,()=>director.arrange(receipt.profileId,text,directing,signal,playerName)),
                evaluate?awaitDirection(signal,()=>director.review(receipt.profileId,text,receipt.baseline,signal,playerName)):null
              ]);
              if(stillHere()&&!signal.aborted&&getContext().chatMetadata?.manosabaVariableReview===true){
                if(check.status==='fulfilled'&&check.value?.receipt)reviews.set(receipt,check.value.receipt);
                if(check.status==='rejected')notify('warning','副 API 没交回可核对的变量。本楼按舞台规则结算，可在楼层记录里复核。');
              }
              if(cues.status==='rejected')throw cues.reason;
              play=cues.value;
            }
            catch {
              if (!sameRoom(room,currentRoom())) return;
              if(job.manualCancel && !recovering)receipt.skippedDirector=true;
              notify(job.manualCancel ? 'info' : 'warning', job.manualCancel
                ? '已跳过副导演编排，本楼按正文直接播放。'
                : '副导演未完成编排，本楼先按正文播放。可在舞台点击「重试副导演」。');
              play = '';
            } finally { job.finish(); }
          }
          pending.set(receipt,play);
        }
        if (!sameRoom(room,currentRoom())) return;
        const current=getContext().chat;
        const selectedHere=current.some(m=>m.extra?.[field]?.replyKey===receipt.replyKey);
        if (!selectedHere && !current.some(m=>m.swipe_info?.some(s=>s?.extra?.[field]?.replyKey===receipt.replyKey))) return;
        if ((activate || recovering) && selectedHere && cycle===waitCycle) {
          const now = Date.now();
          pushWait({ phase: 'committing', startedAt: waitInfo.startedAt || now, phaseStartedAt: now, floorIndex, canCancel: false });
        }
        result = await request('commit',room,{requestId:receipt.requestId,replyKey:receipt.replyKey,
          text,play,baseline:receipt.baseline,playerTurn:receipt.playerTurn,playerProfileId:receipt.playerProfileId,
          ...(receipt.soloAdvVersion && !receipt.profileId && {soloAdvVersion:receipt.soloAdvVersion}),
          ...(receipt.writerProgressVersion===1 && {writerProgressVersion:1}),
          ...(reviews.has(receipt)&&{variableReview:reviews.get(receipt)}),
          ...(receipt.extendReviewOf&&{extendReviewOf:receipt.extendReviewOf}),
          activate:activate && selectedHere,expectedNodeId:receipt.expected});
      } else result = await request('bind', room, { requestId: receipt.requestId, replyKey: receipt.replyKey });
      if (result.node?.id !== receipt.nodeId || result.replyKey !== receipt.replyKey) throw new Error('节点绑定未确认');
      receipt.confirmed = true;
      if (result.effectiveHistory !== undefined) receipt.effectiveHistory = result.effectiveHistory;
      else delete receipt.effectiveHistory;
      delete receipt.prepare;
      delete receipt.extendReviewOf;
      delete receipt.playerTurn; // SQLite owns the submitted words once the commit is acknowledged.
      pending.delete(receipt);
      reviews.delete(receipt);
      if (result.advanced && sameRoom(room,currentRoom()))
        notify('info','等待回复时已读到更后面的剧情。这条回复已保留，舞台仍停在新进度。');
      if (result.active && activate && sameRoom(room,currentRoom())) {
        freshReport=receipt.baseline?.investigationMode && {node:receipt.nodeId};
        const shown = await show(receipt.nodeId);
        if (shown) {
          settledStage = true;
          pushWait({ phase: 'settling', phaseStartedAt: Date.now(), floorIndex, nodeId: receipt.nodeId, canCancel: false });
        }
      }
    })().finally(() => {
      working.delete(receipt.replyKey);
      if (activate && !settledStage && working.size === 0 && cycle === waitCycle) {
        pushWait({ phase: 'idle' });
      }
      render();
    });
    working.set(receipt.replyKey, operation);
    return operation;
  }

  async function show(nodeId) {
    const stage = stageWindow();
    return stage && await syncStage(stage,nodeId);
  }

  const warnings=new WeakSet();
  function checkBacklog(message=getContext().chat.at(-1)){
    if (!isBacklogNotice(message) || warnings.has(message) || !currentRoom() ||
        message!==getContext().chat.at(-1)) return;
    warnings.add(message);
    if (generation && !generation.messages.size && sameRoom(generation.room,currentRoom())){
      generation=null;
      director?.clearWriter?.();
    }
    if (!working.size && waitInfo.phase==='writing') pushWait({phase:'idle'});
    notify('warning',backlogWarning);
  }
  function remember() {
    seenRoom = currentRoom();
    const chat = getContext().chat;
    seen = seenRoom ? chat.map((_,i)=>selected(i,seenRoom,chat)) : [];
    variants = !seenRoom ? [] : chat.flatMap((m,i)=>!isStoryMessage(m) || m.is_user ? [] : [seen[i],...(m.swipe_info || []).map(s=>stored(s?.extra,s?.gen_started))]
      .filter(r=>r?.ai && sameRoom(r,seenRoom)));
  }

  function seedPlayer(room,initial) {
    // The greeting has no AI reply key yet. Seed once, only while the
    // original single greeting is still selected. Never reset an old save.
    try {
      const helper=globalThis.TavernHelper, message=getContext().chat[0];
      const seed=sceneFields(initial), option={type:'message',message_id:0};
      if (!seed?.player || !message || message.is_user || message.is_system ||
          !sameRoom(room,currentRoom()) || getContext().chat.length!==1 ||
          (message.swipe_id ?? 0)!==0 || (message.swipes?.length ?? 1)!==1 ||
          (message.variables!==undefined && !Array.isArray(message.variables)) ||
          !helper?.updateVariablesWith || helper.updateVariablesWith.constructor.name==='AsyncFunction') return false;
      const vacant=vars=>writableScene(vars) && vars.stat_data?.魔裁百破===undefined && vars.stat_data?.manosaba===undefined;
      if (message.variables?.[0]!==undefined && !vacant(message.variables[0])) return false;
      if (helper.getVariables && !vacant(helper.getVariables(option))) return false;
      let writing=true;
      const result=helper.updateVariablesWith(vars=>{
        if(!writing || !vacant(vars) || !sameRoom(room,currentRoom()) || getContext().chat[0]!==message)
          throw new Error('开局楼层已切换');
        return publishVariables(vars,baipoRecord(seed));
      },option);
      writing=false;
      if(result?.then){result.catch(()=>{});return false;}
      return true;
    } catch { return false; }
  }

  // The host saves a normal chat when no synchronous helper is installed.
  // Only an idle, confirmed read cursor can request this fallback. Generation
  // and historical projections continue to use the stage as their authority.
  const pendingMirrors=new WeakSet(),mirrorWarnings=new WeakSet();
  let savingMirror=false;
  function floorScene(view, room, nodeId, player, native) {
    try {
      const {caseBeat} = view;
      if (!nodeId || view.nodeId !== nodeId || !Number.isSafeInteger(caseBeat) || caseBeat < -1) return view;
      const expected = sceneFields(view.stat_data?.manosaba);
      if (!expected) return view;
      const {chat} = getContext();
      const parent = chat.findLastIndex((m,i) => m.extra?.[field]?.nodeId === nodeId && selected(i,room,chat)?.confirmed === true);
      if (parent < 0) return view;
      const index=player ? chat.indexOf(player) : parent;
      if(player && (!player.is_user || player.is_system || index!==parent+1))return view;
      const message = chat[index], swipe = message.swipe_id ?? 0;
      if (!Number.isSafeInteger(swipe) || swipe < 0 || swipe >= (message.swipes?.length || 1)) return view;
      const info = message.swipe_info?.[swipe];
      const receipt = stored(info?.extra,info?.gen_started);
      // During a swipe the index may change before the visible text and extra.
      if (message.swipes?.length && message.mes !== message.swipes[swipe]) return view;
      if (message.swipes?.length > 1 && !receipt) return view;
      if (info?.extra?.[field] && (!receipt || receipt.replyKey !== message.extra?.[field]?.replyKey || receipt.nodeId !== nodeId)) return view;
      const current=()=>sameRoom(room,currentRoom()) && getContext().chat===chat && chat[index]===message &&
        (message.swipe_id??0)===swipe && (!message.swipes?.length || message.mes===message.swipes[swipe]) &&
        chat[parent]?.extra?.[field]?.nodeId===nodeId && selected(parent,room,chat)?.confirmed===true;
      const incompatible=()=>{
        if(native && current() && !mirrorWarnings.has(message)){
          mirrorWarnings.add(message);
          notify('warning','此楼的变量格式不兼容，已保留原数据。当前进度请看舞台。');
        }
        return view;
      };
      // Never normalize a legacy object into an array or overwrite another take.
      if(message.variables!==undefined && !Array.isArray(message.variables))return incompatible();
      const slot=()=>message.variables?.[swipe];
      if(slot()!==undefined && !writableScene(slot()))return incompatible();
      const record=baipoRecord({nodeId,caseBeat,...expected},view);
      const project=vars=>publishVariables(vars,record);
      const matches=vars=>writableScene(vars) && JSON.stringify(project(vars))===JSON.stringify(vars);
      const verified=()=>({...view,stat_data:{manosaba:expected}});
      const helper=globalThis.TavernHelper;
      const option={type:'message',message_id:index};
      const read=()=>{
        const vars=helper?.getVariables ? helper.getVariables(option) : slot() ?? {};
        if(vars?.then){vars.catch?.(()=>{});return;}
        return vars;
      };
      try{
        const vars=read();
        if(matches(vars) && current())return verified();
        if(writableScene(vars) && typeof helper?.updateVariablesWith==='function' &&
           helper.updateVariablesWith.constructor.name!=='AsyncFunction'){
          let writing=true,result;
          try{
            result=helper.updateVariablesWith(value=>{
              if(!writing || !current() || !writableScene(value))throw new Error('楼层已切换或变量格式不兼容');
              return project(value);
            },option);
          }finally{writing=false;}
          if(result?.then)result.catch?.(()=>{});
          else if(matches(read()) && current())return verified();
        }
      }catch{ /* A missing or incompatible helper can use the idle host path. */ }
      if(!native || !native.ready() || !current())return view;
      if(message.variables!==undefined && !Array.isArray(message.variables) ||
         slot()!==undefined && !writableScene(slot()))return incompatible();
      if(!matches(slot())){
        const value=project(slot() ?? {});
        (message.variables ??= [])[swipe]=value;
        pendingMirrors.add(chat);
      }
      return verified();
    } catch { return view; } // A missing or incompatible helper cannot block generation.
  }

  async function syncVisible(room,idle=()=>true) {
    try {
      const stage=stageWindow();
      if (!stage || !sameRoom(room,currentRoom())) return;
      const node=await stage.getManosabaConfirmedNode();
      if(!sameRoom(room,currentRoom()) || stageWindow()!==stage)return;
      const ready=()=>idle() && !generation && !restoring && !working.size && !savingMirror &&
        sameRoom(room,currentRoom()) && stageWindow()===stage;
      if(!node || !ready())return 'retry';
      const view=stage.getManosabaPublicContext({fromProgress:true});
      if(view.nodeId!==node || !Number.isSafeInteger(view.caseBeat) || view.caseBeat<0 ||
         !sceneFields(view.stat_data?.manosaba))return;
      const host=getContext(),{chat}=host;
      const native=typeof host.saveChat==='function'?{ready}:undefined;
      const message=chat.findLast(m=>m.extra?.[field]?.nodeId===node);
      const update=globalThis.TavernHelper?.updateVariablesWith;
      const repair=message?.swipe_id===1 && !message.gen_started && onlyTake(message)?.nodeId===node &&
        sameRoom(message.extra[field],room) && (native || typeof update==='function' && update.constructor.name!=='AsyncFunction');
      if (repair) message.swipe_id=0;
      const verified=floorScene(view,room,node,undefined,native);
      if(node===freshReport?.node && !freshReport.claimed && message===chat.at(-1) && message?.extra?.[field]?.confirmed){
        const report=stage.getManosabaInvestigationMemo?.(node,view.caseBeat);
        if(report && report.mode===message.extra[field].baseline?.investigationMode){
          // Only an active, newly committed reply can opt in once. Replays,
          // swipes, restores and loading an older chat must never write here.
          const claim=freshReport;
          claim.claimed=true;
          const current=()=>freshReport===claim && sameRoom(room,currentRoom()) && stageWindow()===stage &&
            getContext().chat===chat && message.extra?.[field]?.nodeId===node &&
            idle() && !generation && !restoring && !working.size;
          void syncFreshInvestigation({room,chat,message,report,current},()=>globalThis.AutoCardUpdaterAPI)
            .catch(()=>'failed').then(status=>{
              if(current() && status==='clockMismatch')
                notify('warning','查证已保存。上一条 ACU 纪要的时间与查证时的'+dateLabel(report.clock.day)+' '+report.clock.period+'不符，未追加纪要。');
              if(current() && ['failed','deferred'].includes(status))notify('warning','查证已保存。ACU 纪要未能确认，请在表格中核对。');
              if(freshReport===claim)freshReport=undefined;
            });
        }
      }
      if (verified===view) {
        if (repair && message.swipe_id===0) message.swipe_id=1;
        return message && !mirrorWarnings.has(message)?'retry':undefined;
      }
      // Deleting a reply may leave its player turn as the last MVU source.
      // Refresh only that pending turn immediately after the restored parent.
      if (chat.at(-1)?.is_user && chat.at(-2)===message) floorScene(verified,room,node,chat.at(-1),native);
      if(native && pendingMirrors.has(chat) && ready() && getContext().chat===chat){
        savingMirror=true;
        try{
          if(await host.saveChat()===false)throw new Error('未保存');
          pendingMirrors.delete(chat);
        }catch{
          if(sameRoom(room,currentRoom()) && message && !mirrorWarnings.has(message)){
            mirrorWarnings.add(message);
            notify('warning','舞台进度已保留，楼层变量暂未保存。');
          }
          return 'retry';
        }finally{savingMirror=false;}
      }
    } catch { /* A navigation or an unavailable helper must not interrupt the stage. */ }
  }

  async function begin(type, options, dryRun) {
    if(bookRequest(options))return;
    // A disconnected generation can exit without STOPPED or ENDED. Never
    // expose a preceding appointment to a dry run or background request.
    if(generation?.bondWriter)director?.clearWriter?.();
    if (dryRun || !types.has(type || 'normal')) return;
    const room = currentRoom();
    generation = null;
    if (!room) return;
    const previous = getContext().chat.at(-1);
    const run = { room, type, requestId: uuid(), previous, priorSwipes: previous?.swipes?.length || 0, messages: new Map() };
    generation = run;
    waitCycle++;
    const now = Date.now();
    pushWait({ phase: 'writing', startedAt: now, phaseStartedAt: now, streamedChars: 0, dualApi: false, floorIndex: null, canCancel: false, nodeId: null });
    try {
      const stage = stageWindow();
      let view = stage?.getManosabaPublicContext?.({forWriter:true,fromProgress:true});
      // Retrying a pending user turn starts a new reply. Only a swipe can
      // temporarily replace the answer at this exact index with "...".
      const index = getContext().chat.length-1;
      const prior = selected(index) || (type==='swipe' && !previous?.is_user && sameRoom(room,seenRoom) && seen[index]);
      const sibling = ['swipe','regenerate','continue','append','appendFinal'].includes(type) && prior?.ai;
      const checkpoint=!sibling && view?.calendarCheckpoint;
      // New receipts remember an intentional branch start. Older ones only
      // have the preceding confirmed answer to compare with the server pin.
      const forkParentId=sibling && view?.calendarCheckpoint &&
        (prior.parentId ?? seen.slice(0,index).findLast(entry=>entry?.confirmed && entry.ai)?.nodeId);
      const guarded=Boolean(checkpoint || forkParentId);
      if(guarded)run.blocked=staleClock;
      if(sibling)run.siblingIndex=index;
      const writerContextFor = (baseView, shared) => !shared ? baseView : {
        ...baseView, ...shared,
        // An absent marker in the original opening is not a later swipe's
        // rescue, hearing or evidence. Do not inherit those from the screen.
        stat_data:shared.stat_data,playerState:shared.playerState,stageMode:shared.stageMode,playthrough:shared.playthrough,
        nodeId:shared.nodeId,caseBeat:shared.caseBeat,courtReadLimit:shared.courtReadLimit,appleCustody:shared.appleCustody,playerIdentity:shared.playerIdentity,
        calendarVersion:shared.calendarVersion,calendarHint:shared.calendarHint,calendarTime:shared.calendarTime,
        calendarCheckpoint:undefined,handbook:shared.handbook,caseEffects:shared.caseEffects,reviewSlot:shared.reviewSlot,
        advVersion:shared.advVersion,advSeen:shared.advSeen,advHandoff:shared.advHandoff,scriptedDay:shared.scriptedDay,
        // The server pins the opening (including the event dialect) for all
        // siblings and edits. Never borrow a later page's relationship state.
        loreState:shared.loreState,relationships:undefined,relationshipMemories:undefined,legacySocial:shared.socialVersion!==1,
        chapterContext:shared.chapterContext,morning:shared.morning,originalCue:shared.originalCue,verdictHandoff:shared.verdictHandoff,firstChapterStart:shared.firstChapterStart,
        investigationContext:shared.investigationContext,companionRoute:shared.companionRoute,jumpTarget:shared.jumpTarget,skipDraft:shared.skipDraft,skipConfirmed:shared.skipConfirmed,
        caseChapter:shared.caseChapter,caseDone:shared.caseDone,casePhase:shared.casePhase,caseMode:shared.caseMode,
        caseCanOpen:shared.caseCanOpen,casePrevented:shared.casePrevented,noahRescued:shared.noahRescued,
        caseDivergent:shared.caseDivergent,clueVersions:shared.clueVersions,trialVersion:shared.trialVersion,
        caseDebateActive:shared.caseDebateActive,ownedClues:shared.ownedClues,trialCase:shared.trialCase,
        courtChapter:shared.courtChapter,caseStill:shared.caseStill,
        scene:shared.scene, background: shared.scene || shared.background, music: shared.music,
        dayScene:shared.dayScene,dayPlacements:shared.dayPlacements,choices:[],
        cast: Array.isArray(shared.cast) ? shared.cast : [],
        placements: Array.isArray(shared.placements) ? shared.placements : [],
        shot: shared.shot, reenact: shared.reenact, speaker: '', text: '',
      };
      run.profileId = await director?.profile() || '';
      if(generation!==run || !sameRoom(room,currentRoom()))return;
      if (waitInfo.phase === 'writing') pushWait({ dualApi: Boolean(run.profileId) });
      const projection=view?.stat_data?.manosaba;
      const mirror = !sibling && projection && (run.profileId || publicPlayer(projection.player));
      let nodeId;
      if (mirror) {
        nodeId = await stage?.getManosabaConfirmedNode?.();
        if (generation !== run || !sameRoom(room,currentRoom())) return;
        const verified = floorScene(view,room,nodeId);
        if (verified!==view) run.parentView=verified;
        view=verified;
      }
      const siblingTurn=sibling && playerActionText(previous?.is_user?previous:precedingUser(getContext().chat,getContext().chat.length-1));
      let requestText=sibling?siblingTurn:playerActionText(previous);
      const appending=sibling && ['continue','append','appendFinal'].includes(type);
      if(appending && (prior.baseline?.reviewSlot===1 || prior.writerProgressVersion===1))run.extendReviewOf=prior.replyKey;
      if(sibling){
        run.bondDraft=prior.bondDraft!==undefined ? prior.bondDraft : bookingFor(prior.playerTurn?.text)?.[0];
        if(!run.bondDraft && prior.baseline?.originalCue && prior.confirmed && stage?.getManosabaBondDraft){
          try{run.bondDraft=await stage.getManosabaBondDraft(prior.nodeId);}catch{ /* Unverified old booking. */ }
          if(generation!==run || !sameRoom(room,currentRoom()) || stageWindow()!==stage)return;
          if(!run.bondDraft)run.bondDraft=null;
        }
      }
      run.baseline = sibling ? copyOpening(prior.baseline || {},siblingTurn,run.bondDraft) : (director?.baseline(view) || {});
      const writerView=sibling ? writerContextFor(view, run.baseline) : view;
      const chapterRequest=()=>{
        const brief=stage?.getManosabaChapterContext?.(view?.nodeId,view?.caseBeat,requestText);
        const next=brief?.morning;
        // Only the pinned stage can validate an outing. Keep the hint separate
        // from the morning jump and never copy private lines into the receipt.
        delete run.baseline.originalCue;
        delete run.baseline.morning;
        delete run.baseline.advVisit;
        if(run.baseline.advVersion===1 && typeof brief?.advVisit==='string' && /^\d{4}$/u.test(brief.advVisit))
          run.baseline.advVisit=brief.advVisit;
        if(next && /^Act0[12]_Chapter0[2-4]$/u.test(next.chapter) && Number.isSafeInteger(next.day) && next.day>0 &&
           typeof next.room==='string' && /^[\u4e00-\u9fff]{1,12}$/u.test(next.room))
          run.baseline.morning={chapter:next.chapter,day:next.day,room:next.room,wake:next.wake===true};
        if(matchingBond(brief?.originalCue,requestText,run.baseline.morning))
          run.baseline.originalCue=brief.originalCue;
        const lounge=run.baseline.firstChapterStart?loungeBrief(1):
          brief?.focus==='Adv05' && loungeBrief(brief.loungePart,brief.loungeBeat,brief.loungeSide,brief.loungePhone);
        if(lounge)run.baseline.chapterContext=lounge;
        else if(brief && typeof brief.focus==='string' && /^(?:Adv(?:0[5-9]|1\d|2[0-2]))?$/u.test(brief.focus) &&
          typeof brief.cue==='string')run.baseline.chapterContext={focus:brief.focus,cue:brief.cue.slice(0,240),
            ...(typeof brief.destination==='string' && /^[\u4e00-\u9fff]{1,12}$/u.test(brief.destination) && {destination:brief.destination}),
            ...(typeof brief.heardIsland==='boolean'?{heardIsland:brief.heardIsland}:{}),
            ...(brief.lastStop===true && /^Adv1[2-5]$/u.test(brief.focus) &&
              ['tour','tourSafe','tourReleased'].includes(brief.variant)?{lastStop:true}:{}),
            ...(['watchStream','alisaFree','entertainment','afterDinner','tour','tourSafe','tourReleased','apart','invitation'].includes(brief.variant) ||
              brief.focus==='Adv08' && brief.variant==='overnight' ||
              brief.focus==='Adv06' && ['cellFree','waitDinner','toDinner','sleepToMorning'].includes(brief.variant)?{variant:brief.variant}:{})};
        else if(view?.stat_data?.manosaba?.chapter_manager?.stage)run.baseline.chapterContext={focus:'',cue:''};
        else delete run.baseline.chapterContext;
      };
      if(!sibling)chapterRequest();
      // Hold the full route only for this writer request. Never copy it to
      // the pinned opening, assistant metadata or the deputy's context.
      let investigationProcess,investigationBrief;
      const profile=run.profileId;
      const checkInvestigation=()=>{
        investigationProcess=undefined;
        investigationBrief=undefined;
        run.profileId=profile;
        delete run.baseline.investigationMode;
        delete run.baseline.investigationContext;
        if(!requestText || view?.casePhase!=='搜查' && !requestText.includes('【导演指令：查证/'))return;
        const selected=stage?.getManosabaInvestigationContext?.(view?.nodeId,view?.caseBeat,requestText);
        if(selected?.mode==='brief' && selected.brief){
          investigationBrief=selected.brief;
          run.baseline.investigationMode='brief';
          run.baseline.investigationVersion=3;
          run.profileId='';
          if(waitInfo.phase==='writing')pushWait({dualApi:false});
          return;
        }
        if(selected?.mode==='skip'){
          run.blocked='跳过调查只在本地收录，请从查证地图或输入框发送。';
          return;
        }
        const site=typeof selected==='string'?selected:selected?.site;
        if(typeof site==='string' && site)run.baseline.investigationContext=site.slice(0,680);
        if(typeof selected?.process==='string' && !requestText.includes('【导演指令') &&
          view?.caseMode==='查证' && view?.casePhase==='搜查')investigationProcess=selected.process;
      };
      if(!sibling)checkInvestigation();
      if(!sibling && requestText?.startsWith('【导演指令：陈述/')){
        const facts=stage?.getManosabaTestimonyContext?.(view?.nodeId,view?.caseBeat,requestText);
        if(facts && typeof facts==='string')run.baseline.testimonyContext=facts.slice(0,600);
      }
      if(!sibling && requestText?.startsWith('【导演指令：结案/')){
        const selected=stage?.getManosabaDeductionContext?.(view?.nodeId,view?.caseBeat,requestText);
        if(selected && typeof selected==='string')run.baseline.deductionContext=selected.slice(0,680);
      }
      const requestView=opening=>{
        if(run.baseline.advVisit && !appending)opening={...opening,advVisit:run.baseline.advVisit};
        if(opening?.originalCue!==run.baseline.originalCue)opening={...opening,originalCue:run.baseline.originalCue};
        // The lore scan also reads the writer's cast before rendering its
        // prompt. Expose the appointment, not the previous room's speakers.
        const bond=matchingBond(run.baseline.originalCue,sibling?siblingTurn:requestText,run.baseline.morning);
        if(bond)return {...opening,appending,stageMode:'日常',cast:[bond.name],chapterContext:{focus:'',cue:''},
          morning:run.baseline.morning};
        if(run.baseline.morning)return {...opening,morning:run.baseline.morning};
        if(appending && opening?.caseMode==='庭审')return {...opening,appending:true};
        const court=requestingCourt(opening,requestText);
        if(court!==opening)return court;
        if(run.baseline.testimonyContext)return {...opening,testimonyContext:run.baseline.testimonyContext};
        if(run.baseline.deductionContext)return {...opening,deductionContext:run.baseline.deductionContext};
        if(run.baseline.investigationContext)return {...opening,appending,investigationContext:run.baseline.investigationContext};
        const confirmed=confirmsJump(opening,requestText);
        if(confirmed)run.baseline.skipConfirmed=true;
        // A player can type on the title screen before a playable chapter
        // exists. The greeting baseline already authenticated that opening.
        if(run.baseline.firstChapterStart)return {...opening,firstChapterStart:true,
          caseChapter:'Act01_Chapter01',casePhase:'日常',caseMode:'日常',playthrough:1,
          chapterContext:run.baseline.chapterContext || loungeBrief(1)};
        if(run.baseline.chapterContext && !confirmed)return {...opening,chapterContext:run.baseline.chapterContext};
        return confirmed?{...opening,skipConfirmed:true}:opening;
      };
      // Normal ST generation starts before it appends the user message.
      // Re-check the persisted turn in the existing pre-WI interceptor. A
      // sibling always reuses its pinned parent's brief, never the later screen.
      // A booking is private to this request. Wait for the host's pre-WI
      // interceptor before exposing it. Keep the saved opening for recompiles.
      const offerWriter=source=>{
        if(requestText?.includes('【导演指令：放风/skip/') && !confirmsJump(source,requestText)){
          run.blocked=staleJump;
          return;
        }
        const request=requestView(appending?{...source,appending:true}:source);
        if(run.baseline.investigationMode==='skip'){
          run.blocked='这份本地调查记录可以回放，无需重新生成。';
          return;
        }
        const view=investigationBrief?{...request,investigationBrief}:
          investigationProcess?{...request,investigationProcess}:request;
        run.bondWriter=view?.originalCue ? view : undefined;
        run.ruleInput=sibling?siblingTurn:requestText;
        // Only a fresh writer request can opt in, before any deputy failure.
        run.soloAdvVersion=appending ? prior.soloAdvVersion :
          !run.profileId && soloSlot(run.baseline,run.ruleInput)?2:undefined;
        run.writerProgressVersion=appending ? prior.writerProgressVersion :
          (run.baseline?.caseMode==='日常' || run.baseline?.firstChapterStart===true) &&
          !run.baseline.skipConfirmed && !run.baseline.originalCue && !run.baseline.morning ? 1 : undefined;
        if(!run.bondWriter)director?.setWriter(view,Boolean(run.profileId),run.ruleInput,sibling && !appending);
      };
      let writerSource=writerView;
      const daily=view?.calendarVersion===1 && view.caseMode==='日常';
      const refreshScene=view?.stat_data?.manosaba?.chapter_manager?.stage || view?.caseDone?.includes('outcome');
      if(!sibling)run.refreshChapter=(user,forWriter)=>{
        const sent=playerActionText(user);
        if((!sent && !run.baseline.originalCue && !run.baseline.advVisit && !run.baseline.investigationContext && !investigationProcess && !investigationBrief) || generation!==run || !sameRoom(room,currentRoom()) || stageWindow()!==stage)return;
        if(sent===requestText)return;
        requestText=sent;
        const priorCue=run.baseline.originalCue;
        if(daily || refreshScene || run.baseline.firstChapterStart)chapterRequest();
        checkInvestigation();
        // Outside the first chapter and post-hearing bookings, only a change
        // to the local interlude needs to replace the writer's instructions.
        if(!forWriter && !refreshScene && priorCue===run.baseline.originalCue)return;
        delete run.baseline.skipConfirmed;
        if(forWriter)offerWriter(writerSource);
        else requestView(writerSource);
      };
      if(!run.blocked)offerWriter(writerView);
      if (!mirror) nodeId = await stage?.getManosabaConfirmedNode?.();
      if ((nodeId === null && !(director && view?.phase==='title')) || generation !== run || !sameRoom(room, currentRoom())) return;
      if(checkpoint && (!nodeId || view.nodeId!==nodeId))return;
      run.playerName=view?.playerProfile?.name;
      run.playerProfileId=sibling?prior.playerProfileId:view?.playerProfileId;
      if (sibling) run.playerTurn=prior.playerTurn;
      const pin = { requestId:run.requestId, ...(sibling ? {parentReplyKey:prior.replyKey} : {}),
        ...(run.baseline?.reviewSlot===1&&getContext().chatMetadata?.manosabaVariableReview===true&&{reviewVersion:1}),
        ...(forkParentId ? {forkParentId} : {}),
        ...(!sibling && Number.isSafeInteger(view?.caseBeat) ? {caseBeat:view.caseBeat} : {}),
        ...(checkpoint ? {calendarCheckpoint:checkpoint} : {}),
        ...(run.playerProfileId ? {playerProfileId:run.playerProfileId} : {}),
        ...(nodeId!==undefined ? { nodeId } : {}) };
      if (director && nodeId!==undefined) {
        run.ai=true;run.expected=nodeId;run.prepare=pin;
      }
      let result;
      try { result=await request('prepare',room,pin); }
      catch(error) {
        if (error.status!==404 || !director || sibling || !sameRoom(room,currentRoom())) throw error;
        // A new greeting can precede creation of its actual SillyTavern chat file.
        await getContext().saveChat();
        if (!sameRoom(room,currentRoom())) return;
        result=await request('prepare',room,pin);
      }
      if (generation!==run || !sameRoom(room,currentRoom())) return;
      // Older service versions accept unknown request fields. A successful
      // HTTP status alone cannot prove that the same clock was reached.
      if(guarded){
        if(result.calendarVerified!==1 || result.node?.id!==(forkParentId || nodeId))return;
        delete run.blocked;
      }
      let writerDirty = guarded;
      if (sibling && result.baseline !== undefined) {
        if(result.baseline?.skipConfirmed && !confirmsJump(result.baseline,siblingTurn)){
          run.blocked=staleJump;
          return;
        }
        run.baseline = copyOpening(result.baseline,siblingTurn,run.bondDraft);
        if(run.baseline.investigationMode==='brief'){
          if(!result.investigationBrief || appending){
            run.blocked='请回到原查证分支重新选择简报。';
            return;
          }
          investigationBrief=result.investigationBrief;
          run.profileId='';
        }
        writerDirty = true;
      }
      if(result.playerProfileId) {
        run.playerProfileId=result.playerProfileId;
        if(result.playerProfile) {
          run.playerName=result.playerProfile.name;
          writerDirty = true;
        }
      }
      if (writerDirty) {
        const mergedView = result.playerProfile ? {...view, playerProfile: result.playerProfile} : view;
        writerSource=sibling ? writerContextFor(mergedView, run.baseline) : mergedView;
        if(forkParentId && result.calendarTime)
          writerSource={...writerSource,calendarTime:result.calendarTime};
        // Only this writer request sees exchanges from the verified parent.
        // Never persist them in a baseline or send them to the director.
        if(guarded && !appending && result.relationshipMemories)
          writerSource={...writerSource,relationshipMemories:result.relationshipMemories};
        offerWriter(writerSource);
      }
      run.ai = Boolean(director && Object.hasOwn(result,'headId'));
      run.reviewSupported=pin.reviewVersion===1&&result.reviewVersion===1;
      if(pin.reviewVersion===1&&!run.reviewSupported)notify('warning','当前服务尚不支持案件核对，本楼沿用舞台规则。');
      delete run.prepare;
      if (director && !run.ai) notify('warning','请更新魔裁服务端插件以播放 AI 楼层。当前服务仅能绑定已有正篇节点。');
      run.expected = result.headId;
      if (idPattern.test(result.node?.id)) run.nodeId = result.node.id;
    } catch(error) {
      if(run.prepare?.forkParentId && error.status===412)run.blocked=staleFork;
      if (generation === run && !run.blocked) notify('warning', '本次回复未能确认游戏节点。');
    }
  }

  function receiptFor(run, message) {
    const replyKey=uuid();
    return { ...run.room, requestId:run.requestId, replyKey,nodeId:run.ai?replyKey:run.nodeId,
      ...(run.ai?{ai:true,expected:run.expected,profileId:run.profileId,baseline:run.baseline,...(run.prepare?{prepare:run.prepare}:{})}:{}),
      ...(run.ai && run.soloAdvVersion && !run.profileId && {soloAdvVersion:run.soloAdvVersion}),
      ...(run.ai && run.writerProgressVersion===1 && {writerProgressVersion:1}),
      ...(run.ai && run.nodeId ? {parentId:run.nodeId} : {}),
      ...(run.ai && run.bondDraft!==undefined?{bondDraft:run.bondDraft}:{}),
      ...(run.ai && run.playerProfileId?{playerProfileId:run.playerProfileId}:{}),
      ...(run.ai && run.playerTurn?{playerTurn:run.playerTurn}:{}),
      ...(run.ai && run.extendReviewOf?{extendReviewOf:run.extendReviewOf}:{}),
      ...(run.ai && !run.playerTurn && run.playerName?{playerName:run.playerName}:{}),
      started:stamp(message.gen_started), confirmed:false };
  }

  // Pin before accepting the player action. This path needs neither a writer
  // nor a director. The server reconstructs the summary from the same parent.
  async function prepareSkip(room,stage,{nodeId,caseBeat,text}){
    const host=getContext(),chat=host.chat;
    const view=stage.getManosabaPublicContext({forWriter:true,fromProgress:true});
    if(generation && !generation.ended || working.size || restoring ||
       view?.nodeId!==nodeId || view.caseBeat!==caseBeat || view.casePhase!=='搜查')return;
    const run={room,requestId:uuid(),expected:nodeId,nodeId,profileId:'',ai:true};
    const pin={requestId:run.requestId,nodeId,caseBeat,investigationSkip:text,
      ...(view.calendarCheckpoint && {calendarCheckpoint:view.calendarCheckpoint}),
      ...(view.playerProfileId && {playerProfileId:view.playerProfileId})};
    const result=await request('prepare',room,pin);
    const current=()=>sameRoom(room,currentRoom()) && stageWindow()===stage && getContext().chat===chat;
    if(!current() || result.headId!==nodeId || result.node?.id!==nodeId ||
       result.calendarVerified!==1 || !result.investigationSummary)return;
    run.playerProfileId=result.playerProfileId || view.playerProfileId;
    run.baseline={...director.baseline(view),investigationVersion:3,investigationMode:'skip',mapWaiting:true};
    return async player=>{
      if(!current() || chat.at(-1)!==player || playerActionText(player)!==text)return false;
      run.playerTurn={name:result.playerProfile?.name || view.playerProfile?.name || player.name,text};
      const now=new Date().toISOString(),mes=result.investigationSummary;
      const message={name:host.name2,is_user:false,is_system:false,mes,send_date:now,gen_started:now,
        gen_finished:now,swipe_id:0,swipes:[mes],extra:{api:'manosaba',model:'本地查证'}};
      const receipt=receiptFor(run,message);
      message.extra[field]=receipt;
      message.swipe_info=[{send_date:now,gen_started:now,gen_finished:now,extra:{...message.extra}}];
      const index=chat.length;
      chat.push(message);
      try{
        // Persist a recoverable, unconfirmed reply before advancing the game.
        // No generation events: passive AI listeners must not start a request.
        await host.saveChat();
      }catch(error){
        if(current() && chat.at(-1)===message)chat.pop();
        throw error;
      }
      if(!current() || chat.at(-1)!==message)return false;
      host.addOneMessage?.(message);
      waitCycle++;
      try{
        await bind(room,receipt,mes,true,index);
        if(!current() || chat.at(-1)!==message)return false;
        await host.saveChat();
        return receipt.confirmed;
      }finally{
        remember();render();
      }
    };
  }

  async function received(index, type) {
    const candidate=getContext().chat[index];
    if (isBacklogNotice(candidate)) return checkBacklog(candidate);
    if (!isStoryMessage(candidate)) return;
    const run = generation;
    if (!run || run.blocked || !types.has(type) || index <= 0 || !sameRoom(run.room, currentRoom())) return;
    if(run.siblingIndex!==undefined && index!==run.siblingIndex){
      generation=null;
      pushWait({phase:'idle'});
      notify('error',staleFork);
      return;
    }
    const { chat, streamingProcessor } = getContext();
    const message = chat[index];
    if (!message || message.is_user || message.is_system || !textReply(message.mes) ||
      !Number.isFinite(stamp(message.gen_started)) || !message.gen_finished ||
      streamingProcessor?.isStopped || streamingProcessor?.abortController?.signal.aborted) {
      if (working.size === 0 && waitInfo.phase === 'writing') pushWait({ phase: 'idle' });
      return;
    }
    const swipe = message.swipe_id ?? 0;
    if (!run.ai && !run.nodeId) {
      if (message.extra) delete message.extra[field];
      if (message.swipe_info?.[swipe]?.extra) delete message.swipe_info[swipe].extra[field];
      if (working.size === 0 && waitInfo.phase === 'writing') pushWait({ phase: 'idle' });
      return;
    }
    let entry = run.messages.get(message);
    if (!entry) {
      // GENERATION_STARTED runs before the host has recorded the outgoing user's
      // message. Capture the persisted neighbor of THIS reply, never a draft or model line.
      const user=precedingUser(chat,index);
      if(user && run.parentView)floorScene(run.parentView,run.room,run.parentView.nodeId,user);
      // A late Izumi transfer can miss the pre-WI hook. Re-read the actual
      // neighbour before both arranging and committing, never the AI's advice.
      run.refreshChapter?.(user,false);
      const text=historicalPlayerText(user);
      if(run.baseline?.originalCue){
        const draft=bookingFor(text)?.[0];
        if(!matchingBond(run.baseline.originalCue,text,run.baseline.morning) ||
            run.bondDraft && draft!==run.bondDraft)delete run.baseline.originalCue;
        else run.bondDraft=draft;
      }
      if(run.ai && typeof text==='string' && text.trim() && run.playerTurn?.text!==text) {
        run.playerTurn={name:run.playerName || user.name || getContext().name1 || '玩家',text};
      }
      entry = { index, selected: swipe, receipt: receiptFor(run, message) };
      if(run.reviewSupported&&!['continue','append','appendFinal'].includes(run.type)&&run.baseline?.reviewSlot===1&&
          !run.baseline.originalCue&&!run.baseline.skipConfirmed&&!run.baseline.morning)
        reviewNew.add(entry.receipt);
      run.messages.set(message, entry);
    }
    if (run.ended) generation = null;
    const receipt = entry.receipt;
    (message.extra ??= {})[field] = receipt;
    const info = message.swipe_info?.[swipe];
    if (info) (info.extra ??= {})[field] = receipt;
    try { await bind(run.room, receipt,message.mes,true,index); }
    catch(error) { notify('warning',error.status===412?staleJump:'节点绑定尚未确认，可在回复菜单重试。'); }
    // Streaming has already materialised its alternatives here; non-streaming does that after this event.
    await alternatives(run, message, entry);
    if (receipt.ai && sameRoom(run.room,currentRoom()) && getContext().chat[index]===message) {
      await getContext().saveChat();
    }
    remember();render();
  }

  async function alternatives(run, message, entry) {
    if (!sameRoom(run.room, currentRoom()) || getContext().chat[entry.index] !== message) return false;
    let changed = false;
    const start = run.previous === message ? run.priorSwipes : 0;
    for (let i = start; i < (message.swipe_info?.length || 0); i++) {
      if (!sameRoom(run.room, currentRoom()) || getContext().chat[entry.index] !== message) break;
      const info = message.swipe_info[i];
      if (i === entry.selected || !info || stamp(info.gen_started) !== entry.receipt.started ||
          !textReply(message.swipes?.[i])) continue;
      const old = stored(info.extra, info.gen_started);
      if (old?.requestId === run.requestId && old.replyKey !== entry.receipt.replyKey) continue;
      const receipt = receiptFor(run, info);
      (info.extra ??= {})[field] = receipt;
      if (message.swipe_id === i) (message.extra ??= {})[field] = receipt;
      changed = true;
      try { await bind(run.room, receipt,message.swipes[i],false); }
      catch { notify('warning', '备选回复的节点绑定尚未确认，可在回复菜单重试。'); }
    }
    return changed;
  }

  async function finish(run) {
    if (!run || !sameRoom(run.room, currentRoom())) return;
    let changed = false;
    for (const [message, entry] of run.messages) {
      if (await alternatives(run, message, entry)) changed = true;
    }
    if (run.type==='regenerate' && !run.messages.size && generation!==run) await deleted();
    if (changed && sameRoom(run.room, currentRoom())) await getContext().saveChat();
    render();
  }

  function selected(index, room=currentRoom(), chat=getContext().chat, version) {
    const message = chat[index];
    if (!(index > 0) || !isStoryMessage(message) || message.is_user) return null;
    const alternative = version!==undefined && version!==(message.swipe_id ?? 0);
    if (!textReply(alternative ? message.swipes?.[version] : message.mes)) return null;
    const source = alternative ? message.swipe_info?.[version] : message;
    const receipt = stored(source?.extra, source?.gen_started) ||
      (!alternative && !message.gen_started ? onlyTake(message) : null);
    return sameRoom(receipt, room) ? receipt : null;
  }

  function undirectedFloor() {
    const id=stageWindow()?.undirectedManosabaNode?.();
    if(!id)return;
    const chat=getContext().chat;
    const index=chat.findLastIndex((_,i)=>selected(i)?.nodeId===id);
    const receipt=selected(index);
    if(receipt?.ai && receipt.confirmed && receipt.profileId && !receipt.skippedDirector)
      return {index,id,receipt};
  }

  async function retryDirector(id) {
    const target=undirectedFloor(),stage=stageWindow(),room=currentRoom();
    if(!target || target.id!==id || restoring || working.size || waitInfo.phase==='writing')return false;
    const {index,receipt}=target,cycle=waitCycle;
    const job=beginArrangement(receipt.replyKey,index,true);
    const stillHere=()=>cycle===waitCycle && sameRoom(room,currentRoom()) && stage===stageWindow() &&
      selected(index)?.replyKey===receipt.replyKey && !job.controller.signal.aborted;
    try {
      const task=stage.replayManosabaCurrentFloor(id,async (floor,name)=>{
        const profile=await director.profile();
        if(!profile || !stillHere())return;
        const faces=await director.arrange(profile,floor.text,floor.baseline,job.controller.signal,
          floor.playerTurn?.name || name || receipt.playerName,true);
        if(stillHere())return faces;
      });
      working.set(receipt.replyKey,task);
      return await task;
    } finally {
      job.finish();
      working.delete(receipt.replyKey);
      if(cycle===waitCycle)pushWait({phase:'idle'});
      render();
    }
  }

  async function restore(index, selectVersion) {
    if (restoring) return;
    freshReport=undefined;
    const room = currentRoom();
    if (!room) return;
    restoring = true;
    const cycle=waitCycle;
    try {
      if (selectVersion && !await selectVersion()) return;
      const receipt = sameRoom(room,currentRoom()) && selected(index);
      if (!receipt) return;
      if (!receipt.confirmed) {
        // A lost HTTP response may follow a successful commit. Look up its stable
        // key before resending a director request with a potentially different take.
        if (receipt.ai) {
          const persisted=await request('lookup',room,{replyKeys:[receipt.replyKey]});
          receipt.confirmed=persisted.bindings?.[receipt.replyKey]?.id===receipt.nodeId;
        }
        if (!receipt.confirmed) await bind(room, receipt,getContext().chat[index].mes,false,index);
        if (!sameRoom(room, currentRoom()) || selected(index)?.replyKey !== receipt.replyKey) return;
        const message = getContext().chat[index];
        const info = message.swipe_info?.[message.swipe_id ?? 0];
        if (info?.extra?.[field]?.replyKey === receipt.replyKey) {
          info.extra[field].confirmed = true;
          delete info.extra[field].playerTurn;
        }
        delete receipt.playerTurn;
        await getContext().saveChat();
      }
      if (!sameRoom(room, currentRoom()) || selected(index)?.replyKey !== receipt.replyKey) return;
      const result = await request('restore', room, { replyKey: receipt.replyKey });
      if (result.node?.id !== receipt.nodeId) throw new Error('服务器节点不符');
      if (!sameRoom(room, currentRoom())) return;
      const stage = stageWindow();
      waitCycle++;
      const now = Date.now();
      pushWait({ phase: 'committing', startedAt: now, phaseStartedAt: now, floorIndex: index, canCancel: false, nodeId: receipt.nodeId });
      const loaded = stage && await syncStage(stage, receipt.nodeId);
      if (loaded) pushWait({ phase: 'settling', phaseStartedAt: Date.now(), floorIndex: index, nodeId: receipt.nodeId, canCancel: false });
      else pushWait({ phase: 'idle' });
      if (sameRoom(room, currentRoom())) notify(loaded ? 'success' : 'info', loaded
        ? '已恢复这条回复的游戏节点，舞台正在载入。' : '节点已恢复到当前聊天，可在舞台读取上次游玩。');
      return receipt.nodeId;
    } catch { pushWait({ phase: 'idle' }); notify('error', '恢复失败，请确认当前聊天的游戏服务在线后重试。'); }
    finally {
      restoring = false;
      if(cycle===waitCycle && waitInfo.floorIndex===index && !working.size &&
        ['directing','committing'].includes(waitInfo.phase))pushWait({phase:'idle'});
      render();
    }
  }

  // Ledger edits fork the original opening locally. Save the new take before
  // moving the active stage, and never send old prose to a model on save.
  const ledgerEdits=new WeakMap();
  async function editReply(index,message,change,isCurrent){
    const host=getContext(),room=currentRoom(),old=selected(index);
    if(!room || !old?.ai || !old.confirmed || old.nodeId!==change.performanceNode ||
       host.chat[index]!==message || !isCurrent() || ledgerEdits.has(message))return false;
    const receipt=receiptFor({room,requestId:uuid(),ai:true,expected:old.nodeId,
      profileId:old.profileId,baseline:old.baseline,playerTurn:old.playerTurn,bondDraft:old.bondDraft,soloAdvVersion:old.soloAdvVersion,
      playerName:old.playerName,playerProfileId:old.playerProfileId,prepare:{parentReplyKey:old.replyKey}},message);
    ledgerEdits.set(message,receipt);
    try{
      const saved=await editReplyMessage(host,index,message,change,isCurrent,async text=>{
        message.extra[field]=receipt;
        const info=message.swipe_info?.[change.version];
        if(info)info.extra[field]=receipt;
        // An old deputy cue sheet refers to pre-edit row numbers. Single-API
        // directions are in the edited text itself. Retry faces stays opt-in.
        pending.set(receipt,playBlock(text)?text:'');
        await bind(room,receipt,text,false);
        return receipt.confirmed && selected(index)?.replyKey===receipt.replyKey;
      });
      if(!saved || !receipt.confirmed)return false;
      freshReport=undefined;
      if(stageWindow()?.getManosabaPublicContext?.().nodeId===old.nodeId && isCurrent()){
        try{
          const result=await request('restore',room,{replyKey:receipt.replyKey,expectedNodeId:old.nodeId});
          if(result.node?.id!==receipt.nodeId || !isCurrent() || !await show(receipt.nodeId))
            throw Error('stage changed');
        }catch{
          if(sameRoom(room,currentRoom()))notify('warning','修改已保存，舞台未切换。可在楼层记录选择「从本楼继续」。');
        }
      }
      return true;
    }finally{ledgerEdits.delete(message);remember();render();}
  }
  async function edited(index) {
    freshReport=undefined;
    const old=selected(index),room=currentRoom(),message=getContext().chat[index];
    if (!old?.ai || !room || !message || message.is_system) return;
    if(ledgerEdits.get(message)?.replyKey===old.replyKey)return;
    const text=message.mes,swipe=message.swipe_id??0,requestId=uuid();
    try {
      const receipt=receiptFor({room,requestId,ai:true,expected:old.nodeId,
        profileId:await director.profile(),baseline:old.baseline,playerTurn:old.playerTurn,bondDraft:old.bondDraft,
        playerName:old.playerName || precedingUser(getContext().chat,index)?.name,playerProfileId:old.playerProfileId},message);
      receipt.prepare=old.confirmed ? {parentReplyKey:old.replyKey} : old.prepare || {parentReplyKey:old.replyKey};
      (message.extra??={})[field]=receipt;
      const info=message.swipe_info?.[swipe];
      if (info) (info.extra??={})[field]=receipt;
      await bind(room,receipt,text,true,index);
    } catch { notify('warning','这条编辑后的回复尚未确认保存，请在回复菜单重试。'); }
    finally { remember();render(); }
  }

  async function swiped(index) {
    freshReport=undefined;
    const room=currentRoom(), prior=sameRoom(room,seenRoom) && seen[index],next=selected(index);
    // The host emits SWIPED before generating a new empty alternative. Keep
    // the prior key so generation can still resolve its original parent.
    if (!next) return;
    remember();
    if (restoring || !room || !next.ai || !next.confirmed || !prior?.ai || prior.replyKey===next.replyKey) return;
    try {
      await request('restore',room,{replyKey:next.replyKey,expectedNodeId:prior.nodeId});
      if (sameRoom(room,currentRoom()) && selected(index)?.replyKey===next.replyKey) {
        if (await show(next.nodeId)) {
          waitCycle++;
          const now = Date.now();
          pushWait({ phase: 'settling', startedAt: now, phaseStartedAt: now, floorIndex: index, nodeId: next.nodeId, canCancel: false });
        }
      }
    } catch { /* A newer or unrelated active node wins; explicit restore remains available. */ }
    render();
  }

  async function deleted() {
    freshReport=undefined;
    const room=currentRoom();
    if (!room || !sameRoom(room,seenRoom)) { remember();return; }
    // SillyTavern removes the prior bubble internally during regenerate. Its
    // replacement was already prepared from the same parent.
    if (generation?.type==='regenerate' && sameRoom(generation.room,room)) return;
    const old=seen, previousVariants=variants;
    remember();
    const keys=new Set(variants.map(r=>r.replyKey));
    const removed=[...new Set(previousVariants.filter(r=>r.confirmed && !keys.has(r.replyKey)).map(r=>r.replyKey))];
    if (!removed.length) return;
    try {
      const stage=stageWindow(),head=await stage?.getManosabaConfirmedNode?.();
      const expected=head===undefined?old.findLast(r=>r?.ai)?.nodeId:head;
      if (!expected || !sameRoom(room,currentRoom())) return;
      // Swipes and manually restored branches can leave an earlier removed receipt
      // on a different lineage. Rewind the earliest actual ancestor exactly once.
      for (const replyKey of removed) {
        if (!sameRoom(room,currentRoom())) return;
        const result=await request('rewind',room,{replyKey,expectedNodeId:expected});
        if (result.changed) { if (sameRoom(room,currentRoom())) await show(result.node?.id??null); break; }
      }
    } catch { notify('warning','楼层已经删除，游戏回溯未能确认，可从保留的回复恢复节点。'); }
    render();
  }

  const variables=variableDesk({getContext,currentRoom,stageWindow,selected,sameRoom,director,request,uuid,show,
    syncVisible,remember,render,idle:()=>!generation&&!restoring&&!working.size&&['idle','settling'].includes(waitInfo.phase)});
  const { eventTypes: e, eventSource: events } = getContext();
  // A local /hide or /unhide can finish without an end event. New ST hosts
  // expose the point after commands and before the outgoing turn is added.
  events.on(e.GENERATION_AFTER_COMMANDS || e.GENERATION_STARTED, begin);
  if (e.STREAM_TOKEN_RECEIVED) {
    events.on(e.STREAM_TOKEN_RECEIVED, text => {
      if (waitInfo.phase !== 'writing' || typeof text !== 'string') return;
      const now = Date.now();
      if (now - lastStreamPush < 120 && text.length > waitInfo.streamedChars) return;
      lastStreamPush = now;
      pushWait({ streamedChars: text.length });
    });
  }
  events.on(e.GENERATION_STOPPED, () => {
    director?.clearWriter?.();
    const interrupted=generation;
    generation=null;
    if (working.size === 0) pushWait({ phase: 'idle' });
    if (interrupted?.type==='regenerate') return deleted();
  });
  events.on(e.MESSAGE_RECEIVED, received);
  events.on(e.GENERATION_ENDED, () => {
    director?.clearWriter?.();
    // Streaming can emit ENDED immediately before its final MESSAGE_RECEIVED.
    const run = generation;
    if (run) {
      run.ended = true;
      if (run.messages.size || !getContext().streamingProcessor?.isFinished) generation = null;
    }
    setTimeout(() => { finish(run).catch(() => notify('warning', '备选回复的节点记录未能保存。')); }, 0);
    if (waitInfo.phase === 'writing' && working.size === 0) {
      clearIdleGrace();
      const cycle = waitCycle;
      idleGraceTimer = setTimeout(() => {
        idleGraceTimer = null;
        if (cycle === waitCycle && waitInfo.phase === 'writing' && working.size === 0) pushWait({ phase: 'idle' });
      }, 1500);
      idleGraceTimer.unref?.();
    }
  });
  events.on(e.CHAT_CHANGED, () => {
    if (!sameRoom(seenRoom,currentRoom())) {
      const existing=getContext().chat.at(-1);
      if(isBacklogNotice(existing))warnings.add(existing);
      freshReport=undefined;
      for (const controller of controllers) controller.abort();
      variables.cancel();
      activeArrange = null;
      waitCycle++;
      director?.clearWriter?.();
      pushWait({ phase: 'idle' });
    }
    if (generation && !sameRoom(generation.room, currentRoom())) generation = null;
    remember();
  });
  if (director) {
    events.on(e.MESSAGE_EDITED,edited);
    events.on(e.MESSAGE_SWIPED,swiped);
    events.on(e.MESSAGE_DELETED,deleted);
  }
  remember();
  const existing=getContext().chat.at(-1);
  if (isBacklogNotice(existing)) warnings.add(existing);
  return {
    checkBacklog,
    variables,
    selected,
    editReply,
    prepareSkip,
    refreshChapterWriter(type='normal'){
      const run=generation;
      if(!run || run.ended || run.messages.size || !sameRoom(run.room,currentRoom()) ||
          (type || 'normal')!==(run.type || 'normal'))return;
      const {chat}=getContext();
      if(run.siblingIndex!==undefined && chat.length-1>=run.siblingIndex && chat.at(-1)?.is_user)
        run.blocked=staleFork;
      if(!run.blocked)run.refreshChapter?.(chat.at(-1),true);
      if(run.blocked){
        director?.clearWriter?.();
        generation=null;
        pushWait({phase:'idle'});
        notify('error',run.blocked);
        return false;
      }
      if(run.bondWriter)director?.setWriter(run.bondWriter,Boolean(run.profileId),run.ruleInput);
    },
    syncVisible,
    restore,
    seedPlayer,
    // ST can fail its connection check after GENERATION_STARTED but before
    // the stop button is shown. That path never emits GENERATION_ENDED.
    abandonChoice(player) {
      if (!generation || generation.previous!==player || generation.messages.size ||
          !sameRoom(generation.room,currentRoom())) return;
      generation=null;
      director?.clearWriter?.();
      if (!working.size && waitInfo.phase==='writing') pushWait({phase:'idle'});
    },
    busy: () => restoring || working.size > 0,
    isWorking: replyKey => Boolean(replyKey && working.has(replyKey)),
    waitState: () => ({ ...waitInfo }),
    cancelArrange,
    undirectedFloor, retryDirector,
  };
}
