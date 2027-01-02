import { bookRequest, ownsWriterPrompt, cardName, isCardOpening, isStoryMessage, isQuestioningGreeting, prepareWriterHistory, opening, openingPattern, regexId } from './identity.mjs';
import {serviceHost} from './host.mjs';
import { installReplyNodes, nodeRequest } from './reply-nodes.mjs';
import { bindInvestigationInput, createStageChoice, repairRetryInput, watchPlanner } from './stage-choice.mjs';
import { editPlayerMessage, historyVersion, playerWords, replyDraft } from './floor-history.mjs';
import { createPlayerPersona } from './player-persona.mjs';
import { bindHandheldViewport, isPhoneBrowser } from './manosaba-viewport.js';
import { bindChatKeypad } from './manosaba-keypad.js';
import {setLexiconSource} from './manosaba-lexicon.js';
import { arrangeFloor, directorProfiles, floorBaseline, floorTranscript, selectDirector, visibleWriterContext, writerLore } from './director.mjs';
import {writerScene,dedupeExchanges,projectSetting,fitWriterLore,recordLoreScan,scanPlan} from './director-lore.mjs';
import {requestScene} from './director-writer.mjs';
import {createServicePanel} from './service-panel.mjs';
import {bindReleaseNotice} from './release-notice.mjs';
import {directorRequest,manualDirector} from './manosaba-director-client.js';
import {checkVariables} from './variable-assistant.mjs';
import {handbookSwitches} from './manosaba-handbook.js';
import {characters, chat as messages, this_chid as characterId, closeCurrentChat, deleteLastMessage, deleteMessage, getFirstDisplayedMessageId,
  extension_prompt_types, extension_prompt_roles,
  getOverswipeBehavior, isGenerating, online_status, sendMessageAsUser, setSendButtonState, showMoreMessages, swipe, swipeState} from '/script.js';
import {hasPendingFileAttachment} from '/scripts/chats.js';
import {OVERSWIPE_BEHAVIOR, SWIPE_DIRECTION, SWIPE_SOURCE, SWIPE_STATE} from '/scripts/constants.js';
import {selected_group as groupId} from '/scripts/group-chats.js';

let transport;
let mounted;
let mountedRoom;
let mountedGreeting;
let releaseViewport;

function enterStageWindow(frame) {
  const composer = document.getElementById('send_textarea');
  const releaseSize = bindHandheldViewport({composer, frame});
  const phone = isPhoneBrowser();
  frame.toggleAttribute('data-manosaba-phone',phone);
  if (!phone) return releaseSize;
  document.querySelector('#rightNavDrawerIcon.openIcon')?.click();
  if (!composer) return releaseSize;
  if (composer === document.activeElement) composer.blur();
  const dismiss = document.createElement('button');
  dismiss.type = 'button';
  dismiss.id = 'manosaba-dismiss-keyboard';
  dismiss.textContent = '收起';
  dismiss.setAttribute('aria-label','收起键盘，返回舞台');
  dismiss.onmousedown = event => event.preventDefault();
  dismiss.onclick = () => { composer.blur(); frame.focus({preventScroll:true}); };
  composer.parentElement.append(dismiss);
  const releaseKeys = bindChatKeypad(composer);

  // The host focuses its composer after loading a chat. Enter this card in play
  // mode, while letting a player's own tap, key or focus inside the frame win.
  const guard = new AbortController();
  const disarm = () => guard.abort();
  const options = {capture:true,signal:guard.signal};
  document.addEventListener('pointerdown',disarm,options);
  document.addEventListener('keydown',disarm,options);
  window.addEventListener('blur',disarm,{signal:guard.signal});
  composer.addEventListener('focus',() => {
    disarm();
    // Finish the host's synchronous focus dispatch before transferring focus.
    queueMicrotask(() => {
      if (frame.isConnected && document.activeElement === composer) frame.focus({preventScroll:true});
    });
  },options);
  return () => { disarm(); releaseKeys(); dismiss.remove(); releaseSize(); };
}

function ownsCard(character) {
  return character?.name === cardName && (!transport || transport.owns(character)) &&
    openingPattern.test(character.data?.first_mes) &&
    character.data.extensions?.regex_scripts?.some(rule => rule.id === regexId);
}

function ownsOpening() {
  return !groupId && ownsCard(characters[characterId]) && isCardOpening(messages[0]);
}

function release() {
  releaseViewport?.();
  releaseViewport = null;
  mounted?.remove();
  mounted = null;
  mountedRoom = null;
  mountedGreeting = null;
}

function attachStage(target,scope) {
  const frame = document.createElement('iframe');
  frame.id = 'manosaba-local-stage';
  frame.title = '魔裁百破 · 本地舞台';
  frame.allow = 'autoplay; fullscreen';
  frame.dataset.avatar = scope.avatar;
  frame.dataset.chatId = scope.chatId;
  if (transport) transport.attach(frame,scope);
  else {
    const entry = new URL('./stage-card.html', import.meta.url);
    entry.searchParams.set('dock','chat');
    frame.src = entry.href;
  }
  mounted = frame;
  mountedRoom = scope;
  mountedGreeting = messages[0];
  // The host owns every child of #chat and may discard floor zero during history pagination.
  target.after(frame);
  releaseViewport = enterStageWindow(frame);
}

export function startLocalRenderer(createService,adapter) {
  transport = adapter;
  setLexiconSource(adapter?.request);
  const { messageFormatter, eventSource, eventTypes } = SillyTavern.getContext();
  function room() {
    if (!ownsOpening()) return null;
    const {avatar,chat:chatId} = characters[characterId];
    return avatar && chatId ? { avatar, chatId } : null;
  }
  const service = createService(room);
  window.manosabaService=service;
  bindReleaseNotice(window,service,()=>!!mounted && !!room(),async()=>(await import('./release-notes.mjs')).default);
  const chat = document.getElementById('chat');
  const sameRoom = (a,b) => Boolean(a && b && a.avatar===b.avatar && a.chatId===b.chatId);
  let lastCharacter, lastGroup, lastChat, entering = false;
  function selectionChanged() {
    const character = characters[characterId];
    if (lastCharacter === characterId && lastGroup === groupId && lastChat === character?.chat) return false;
    lastCharacter = characterId;
    lastGroup = groupId;
    lastChat = character?.chat;
    entering = !groupId && (ownsCard(character) ||
      (character?.shallow && character.name === cardName && messages[0]?.name !== cardName));
    return true;
  }
  function scopeChat(settled = false) {
    selectionChanged();
    const scope = room();
    if (settled || scope) entering = false;
    if (mounted && !sameRoom(scope,mountedRoom)) {
      // /go changes the character id before clearing the outgoing character's rows.
      if (mountedGreeting === messages[0] && !transport?.managed()) {
        for (const row of chat.children) row.setAttribute('data-manosaba-departing','');
      }
      release();
      service.dispose();
    }
    chat.toggleAttribute('data-manosaba-stage',Boolean(scope || entering));
    return scope;
  }
  function mountOpening(settled = false) {
    const scope = scopeChat(settled);
    if (scope && !mounted) {
      attachStage(chat,scope);
      service.enter();
    }
  }
  // The native /go path yields after changing these live bindings, without a DOM mutation or event.
  // In steady state this only compares three values; there are no layout reads or DOM writes.
  function beforePaint() {
    if (selectionChanged()) mountOpening();
    // /sendas can finish marking its notice after the final ST event.
    const tail=messages.at(-1);
    if (mounted && tail?.extra?.bbs_internal_notice==='backlog') replies.checkBacklog(tail);
    requestAnimationFrame(beforePaint);
  }
  const context = () => SillyTavern.getContext();
  const personas = createPlayerPersona({getContext:context,currentRoom:room});
  const restorePersona = async scope => {
    try { await personas.restore(scope); }
    catch(error) {
      if (sameRoom(scope,room())) window.toastr?.error(error.message);
    }
  };
  // Restore before ST expands {{user}} and saves a new user message.
  eventSource.on(eventTypes.GENERATION_STARTED, async (type,options,dryRun) => {
    if(bookRequest(options))return;
    const scope=room();
    if (!dryRun && scope && personas.bound(scope) && !personas.active(scope)) await restorePersona(scope);
  });
  window.manosabaCheckPlayer = (promptChat,_size,abort,type) => {
    if(bookRequest(promptChat))return;
    const scope=room();
    if (scope && personas.bound(scope) && !personas.active(scope)) {
      abort(true);
      window.toastr?.error('尚未切换到本局主角，请重新打开本聊天。');
      return;
    }
    if(scope){
      if(replies.refreshChapterWriter(type)===false){
        abort(true);
        return;
      }
      const pinned=sameRoom(writer?.scope,scope)?writer:undefined;
      prepareWriterHistory(promptChat,messages,type,pinned?.scene,pinned?.courtReadLimit);
    }
  };
  let writer,manualScope;
  // A single system message for this writer turn, independent of lore scans.
  const setWriterSystem=(host,text)=>host.setExtensionPrompt('manosaba-current-floor',text,
    extension_prompt_types.IN_PROMPT,0,false,extension_prompt_roles.SYSTEM);
  const director = {
    profile: async () => {
      const legacy=directorProfiles(context()).profileId,scope=room();
      try {
        const config=await directorRequest('config',{},undefined,transport?.request);
        if(config.provider==='profiles')return config.profileId;
        const selected=config.configured ? (config.enabled?manualDirector:'') : legacy;
        if(sameRoom(scope,room()))manualScope=selected===manualDirector?scope:undefined;
        return selected;
      } catch(err) {
        // A temporary config read failure must not silently turn the writer
        // into the director. The manual endpoint rechecks enabled on arrange.
        if(sameRoom(scope,manualScope))return manualDirector;
        if([404,405].includes(err.status))return legacy;
        if(sameRoom(scope,room()))window.toastr?.warning('未能读取副 API 设置，本次按单 API 处理。');
        return '';
      }
    },
    baseline: view => {
      const baseline = floorBaseline(view);
      if ((!view || view.phase === 'title') && isQuestioningGreeting(messages[0]?.mes)) {
        baseline.questioningGreeting = true;
        baseline.greetingPlayerName = context().name1;
        baseline.firstChapterStart = true;
        baseline.socialVersion = 1;
        baseline.relationshipVersion = 1;
      }
      return baseline;
    },
    arrange: (...args) => arrangeFloor(context(),...args),
    review: (...args) => checkVariables(context(),...args),
    setWriter: (view,dual,playerText,retry=false) => {
      // Unwrap Izumi's user envelope across all phases so scene focus,
      // dynamic character rules and progress prompts see the player's actual words.
      const user=messages.findLast(m=>m.is_user && !m.is_system);
      const direction=user && user.mes===playerText ? playerWords(user) : playerText;
      writer={scope:room(),dual,handbook:handbookSwitches(view?.handbook),courtReadLimit:view?.courtReadLimit,
        ...(retry && user && direction && {retryUser:user,retryInput:direction}),
        scene:writerScene(requestScene(view),direction)};
      const host=context();
      writer.instructions=visibleWriterContext(view,dual,direction,host);
      setWriterSystem(host,writer.instructions);
    },
    clearWriter: () => {writer=undefined;setWriterSystem(context(),'');},
  };
  window.manosabaDirector = {
    profiles: () => room() ? directorProfiles(context()) : null,
    select: profileId => room() ? selectDirector(context(),profileId) : null,
  };
  eventSource.on(eventTypes.WORLDINFO_ENTRIES_LOADED, async groups => {
    if(bookRequest(groups))return;
    const start=room();
    if (!start) return;
    const pinned=sameRoom(writer?.scope,start) ? writer : undefined;
    const dual=pinned?.dual ?? Boolean(await director.profile());
    if (sameRoom(room(),start) && (!pinned || pinned===writer)) {
      const pages=pinned?.scene?.timed && eventTypes.WORLDINFO_SCAN_DONE ? new Map() : undefined;
      const notes=writerLore(context(),groups,dual,pinned?.handbook,pinned?.scene,pages);
      if(pinned)recordLoreScan(pinned,groups,pages,notes,context().name1);
    }
  });
  if(eventTypes.WORLDINFO_SCAN_DONE)eventSource.on(eventTypes.WORLDINFO_SCAN_DONE,scan=>{
    if(!writer || bookRequest(scan) || !sameRoom(writer.scope,room()))return;
    const optionalPages=scanPlan(writer,scan);
    if(optionalPages?.size)return fitWriterLore(context(),scan,{...writer,optionalPages});
  });
  if(eventTypes.CHAT_COMPLETION_PROMPT_READY)eventSource.on(eventTypes.CHAT_COMPLETION_PROMPT_READY, data=>{
    if(sameRoom(writer?.scope,room()) && ownsWriterPrompt(data,writer.instructions)){
      projectSetting(data?.chat,writer.scene);
      dedupeExchanges(data?.chat,writer.notes && [...writer.notes.values()]);
      if(writer.retryUser && writer.retryUser===messages.findLast(m=>m.is_user && !m.is_system))
        repairRetryInput(data?.chat,writer.retryUser,writer.retryInput);
    }
  });
  let sceneTimer;
  function scheduleScene(scope,attempt=0) {
    if (!scope || !sameRoom(scope,room())) return;
    clearTimeout(sceneTimer);
    const timer=sceneTimer=setTimeout(async()=>{
      const active=()=>sceneTimer===timer && sameRoom(scope,room());
      if(!active())return;
      const status=busy()?'retry':await replies.syncVisible(scope,()=>active() && !busy());
      // A swipe or the final streaming event can briefly outrun its receipt.
      // New navigation supersedes the timer, including an in-flight read.
      if(status==='retry' && attempt<3 && active())scheduleScene(scope,attempt+1);
    },200*(2**attempt));
  }
  function renderReplyActions() {
    mounted?.contentWindow?.dispatchEvent(new Event('manosaba:floor-history'));
    updateInvestigationHint?.();
    if (mounted) scheduleScene(mountedRoom);
  }
  let planner,lastWaitPhase;
  function pushWaitState(detail) {
    if(lastWaitPhase!==detail.phase){
      lastWaitPhase=detail.phase;
      planner?.refresh();
    }
    mounted?.contentWindow?.dispatchEvent(new CustomEvent('manosaba:wait-state', { detail:planner?.decorate(detail) ?? detail }));
  }
  const stageWindow = () => mounted?.contentDocument?.querySelector('#ma-stage[src],#ma-stage[srcdoc]')?.contentWindow;
  const replies = installReplyNodes({
    getContext: context, currentRoom: room, render: renderReplyActions, director,
    request:(action,scope,body)=>nodeRequest(action,scope,body,transport?.request),
    stageWindow,
    onWaitState: pushWaitState,
    notify: (level, text) => window.toastr?.[level]?.(text),
  });
  window.manosabaPlayerPersona = {
    active:personas.active,
    async ensure(scope,profile,initial) {
      if (!profile || !sameRoom(scope,room())) throw new Error('聊天已切换，请重新登记');
      const result=await personas.ensure(scope,profile);
      if (initial && personas.active(scope,profile.id)) replies.seedPlayer(scope,initial);
      return result;
    },
  };
  planner=watchPlanner({
    root:chat,context,active:()=>!!mounted && sameRoom(mountedRoom,room()) && replies.waitState().phase==='writing',
    changed:()=>pushWaitState(replies.waitState()),
    warn:text=>window.toastr?.warning(text,'魔裁百破',{timeOut:15000}),
  });
  window.manosabaWait = {
    state: () => room() ? planner.decorate(replies.waitState()) : { phase: 'idle' },
    stopPlanner: () => planner.stop(),
    cancelArrange: () => room() ? replies.cancelArrange() : false,
  };
  window.manosabaCloseChat = scope => {
    if (!sameRoom(scope,room()) || busy()) return false;
    return closeCurrentChat();
  };
  const nativeIds = new WeakMap();
  let nextNativeId = 0;
  function nativeKey(message) {
    if (!nativeIds.has(message)) nativeIds.set(message,++nextNativeId);
    return nativeIds.get(message);
  }
  const completedText = (text,user) => typeof text==='string' && text.trim() && (user || text.trim()!=='...');
  const storyFloor = message => isStoryMessage(message) && completedText(message.mes,message.is_user);
  const currentVersion = historyVersion;
  const format = (message,text) => message.is_user
    ? playerWords(message,text) : floorTranscript(text);
  const rerunnable = (index,message) => index===messages.length-1 && !message.is_user && !message.is_system &&
    message.extra?.manosabaReplyNode?.baseline?.investigationMode!=='skip' &&
    getOverswipeBehavior(index,message)===OVERSWIPE_BEHAVIOR.REGENERATE;
  let changing = false;
  const locked = () => isGenerating() || swipeState!==SWIPE_STATE.NONE || replies.busy();
  const busy = () => changing || locked();
  // The stage is unmounted when the host changes chats. Keep the selection in
  // this tab only, addressed to one character and one destination chat.
  let pendingGame;
  async function gameChats(scope) {
    if (!sameRoom(scope,room())) throw Error('当前聊天已经切换');
    const response=await fetch('/api/characters/chats',{
      method:'POST',headers:context().getRequestHeaders(),
      body:JSON.stringify({avatar_url:scope.avatar,simple:true})
    });
    if (!response.ok || !sameRoom(scope,room())) throw Error('无法读取聊天列表');
    const files=await response.json();
    if (!Array.isArray(files)) throw Error('聊天列表不可用');
    return files.map(file=>file.file_id ?? file.file_name?.replace(/\.jsonl$/i,'')).filter(Boolean);
  }
  window.manosabaChatGames = {
    list:gameChats,
    take(scope) {
      const pending=pendingGame;
      if (!pending || !sameRoom(scope,room()) || !sameRoom(scope,pending) || Date.now()>pending.until) return null;
      pendingGame=null;
      return pending.action;
    },
    async open(scope,action) {
      if (!sameRoom(scope,room()) || busy()) throw Error('请在本楼处理完毕后切换聊天');
      changing=true;
      try {
        const ids=await gameChats(scope);
        if (locked() || !sameRoom(scope,room())) throw Error('聊天状态已变化，请重新选择');
        const fresh=action.type==='new';
        const stamp=new Date();
        const date=new Date(+stamp-stamp.getTimezoneOffset()*60000).toISOString().slice(0,19).replace('T',' ').replaceAll(':','-');
        const suffix=Array.from(crypto.getRandomValues(new Uint8Array(6)),b=>b.toString(16).padStart(2,'0')).join('');
        const chatId=fresh ? cardName+' - '+date+' '+suffix : action.chatId;
        if (fresh ? ids.includes(chatId) : action.type!=='resume' || !ids.includes(chatId) || chatId===scope.chatId)
          throw Error('聊天已变化，请重新打开存档列表');
        if (fresh && transport) {
          await transport.newRoom(scope,chatId);
          if (locked() || !sameRoom(scope,room())) throw Error('聊天状态已变化，请重新选择');
        }
        const target={avatar:scope.avatar,chatId};
        pendingGame={...target,action:structuredClone(action),until:Date.now()+60000};
        await context().openCharacterChat(chatId);
        if (!sameRoom(target,room())) {
          const active=characters[characterId];
          if (!groupId && active?.avatar===target.avatar && active.chat===chatId && ownsCard(active))
            throw Error('已打开聊天，但没认出魔裁开场白。请先导出 JSONL 备份，再检查第 0 楼。');
          throw Error('无法打开目标聊天');
        }
      } catch (error) {
        pendingGame=null;
        window.toastr?.error(error.message);
        throw error;
      } finally { changing=false; }
    }
  };
  window.manosabaChoice = createStageChoice({
    getContext:context, room, sameRoom, stageWindow, busy, isOnline:()=>online_status!=='no_connection',
    hasPendingFileAttachment, sendMessageAsUser, setSendButtonState, deleteLastMessage, abandonChoice:replies.abandonChoice,
    async prepareSkip(scope,stage,action){
      if(personas.bound(scope) && !personas.active(scope))await restorePersona(scope);
      if(!sameRoom(scope,room()) || personas.bound(scope) && !personas.active(scope))return;
      return replies.prepareSkip(scope,stage,action);
    },
  });
  const updateInvestigationHint=bindInvestigationInput({
    getContext:context,room,stageWindow,submit:window.manosabaChoice.submit,busy,sameRoom
  });
  function floorMessage(scope,index,key) {
    if (!sameRoom(scope,room()) || !Number.isInteger(index) || index<=0) return;
    const message=messages[index];
    if (!storyFloor(message) || nativeIds.get(message)!==key) return;
    return message;
  }
  async function displayNativeFloor(index) {
    const first=getFirstDisplayedMessageId();
    if (first>index) await showMoreMessages((Number.isFinite(first) ? first : messages.length)-index);
  }
  window.manosabaFloorHistory = {
    scheduleScene,
    variables:replies.variables,
    undirectedNode: scope => sameRoom(scope,room()) && !busy() ? replies.undirectedFloor()?.id : null,
    retryDirector: (scope,id) => sameRoom(scope,room()) && !busy() && replies.retryDirector(id),
    entries(scope) {
      if (!sameRoom(scope,room())) return {floors:[],busy:true};
      let nodeId;
      try { nodeId=stageWindow()?.getManosabaPublicContext?.().nodeId; } catch { /* The stage is loading. */ }
      const floors=messages.flatMap((message,index) => {
        if (index===0 || !storyFloor(message)) return [];
        const receipt = replies.selected(index,scope,messages);
        const excerpt = format(message,message.mes).trim().split('\n',1)[0].slice(0,64);
        const arranging = Boolean(receipt && replies.isWorking(receipt.replyKey));
        return [{index,key:nativeKey(message),user:!!message.is_user,excerpt,version:currentVersion(message),
          arranging,current:Boolean(nodeId && receipt?.nodeId===nodeId)}];
      });
      return {floors,busy:busy()};
    },
    read(scope,index,key,version) {
      const message=floorMessage(scope,index,key);
      if (!message || !Number.isInteger(version) || version<0) return;
      const versions=message.swipes?.length || 1;
      const raw=version===currentVersion(message) ? message.mes : message.swipes?.[version];
      if (version>=versions || !completedText(raw,message.is_user)) return;
      const receipt=replies.selected(index,scope,messages,version);
      const editable=!!(message.is_user || receipt?.ai && receipt.confirmed) && !message.is_system && version===currentVersion(message) &&
        (!message.swipes?.length || (message.swipe_id??0)===version && message.swipes[version]===message.mes);
      return {raw,story:format(message,raw),versions,editable,replayable:!!receipt,rerunnable:rerunnable(index,message),
        ...(editable && !message.is_user && {draft:replyDraft(raw)}),
        ...(receipt?.ai && receipt.confirmed && {performanceNode:receipt.nodeId})};
    },
    async edit(scope,index,key,change) {
      const message=floorMessage(scope,index,key);
      if (!message || message.is_system || busy()) return false;
      changing=true;
      try {
        await displayNativeFloor(index);
        const current=()=>floorMessage(scope,index,key)===message && !locked();
        return message.is_user ? await editPlayerMessage(context(),index,message,change,current)
          : await replies.editReply(index,message,change,current);
      } finally {
        changing=false;
        renderReplyActions();
      }
    },
    async replay(scope,index,key,version) {
      const message=floorMessage(scope,index,key);
      const receipt=message && replies.selected(index,scope,messages,version);
      if (busy() || !receipt) return;
      return replies.restore(index,async()=>{
        if (version===currentVersion(message)) return true;
        await displayNativeFloor(index);
        if (floorMessage(scope,index,key)!==message || isGenerating() ||
            replies.selected(index,scope,messages,version)?.replyKey!==receipt.replyKey) return false;
        await swipe(null,SWIPE_DIRECTION.RIGHT,{source:SWIPE_SOURCE.SWIPE_PICKER,repeated:false,
          message,forceMesId:index,forceSwipeId:version,forceDuration:0});
        return floorMessage(scope,index,key)===message && replies.selected(index)?.replyKey===receipt.replyKey;
      });
    },
    async rerun(scope,index,key) {
      const message=floorMessage(scope,index,key);
      if (!message || busy() || !rerunnable(index,message)) return false;
      const version=message.swipes?.length || 1;
      await swipe(null,SWIPE_DIRECTION.RIGHT,{source:SWIPE_SOURCE.SWIPE_PICKER,repeated:false,
        message,forceMesId:index,forceSwipeId:version,forceDuration:0});
      return floorMessage(scope,index,key)===message && (message.swipes?.length || 0)>version;
    },
    async remove(scope,index,key) {
      const message=floorMessage(scope,index,key);
      if (!message || busy()) return false;
      changing=true;
      try {
        await displayNativeFloor(index);
        if (floorMessage(scope,index,key)!==message || locked()) return false;
        await deleteMessage(index,undefined,false,false);
        if (sameRoom(scope,room()) && !messages.includes(message)) {
          await context().saveChat();
          return true;
        }
        return false;
      } finally {
        changing=false;
        renderReplyActions();
      }
    },
  };
  // SillyTavern formats rows synchronously before inserting them and emits CHAT_CHANGED afterwards.
  messageFormatter?.addHook(text => { scopeChat(); return text; },{stage:messageFormatter.stage.BEFORE_REGEX});
  // Suppress only our portable fallback code block in this card's real greeting,
  // preserving any third-party preset regex transformations on message 0.
  const portableBlock = /<!--manosaba-portable-stage-->[\s\S]*?<!--\/manosaba-portable-stage-->\s*/g;
  const legacyPortableBlock = /```html\s*<body>[\s\S]*?manosaba\.stage\.v1[\s\S]*?```\s*/g;
  messageFormatter?.addHook((text, message) => {
    if (message.isUser || message.isReasoning || !ownsOpening()) return text;
    if (Number(message.messageId) === 0) {
      if (portableBlock.test(text)) return text.replace(portableBlock, '');
      if (legacyPortableBlock.test(text)) return text.replace(legacyPortableBlock, '') || opening;
      return text;
    }
    return message.isSystem ? text : floorTranscript(text);
  }, { stage: messageFormatter?.stage.AFTER_REGEX });

  for (const name of ['APP_READY', 'CHAT_CHANGED', 'MORE_MESSAGES_LOADED', 'USER_MESSAGE_RENDERED', 'CHARACTER_MESSAGE_RENDERED', 'MESSAGE_UPDATED', 'MESSAGE_SWIPED', 'MESSAGE_DELETED']) {
    if (eventTypes[name]) eventSource.on(eventTypes[name], async () => {
      mountOpening(name === 'CHAT_CHANGED'); renderReplyActions();
      if (name==='CHAT_CHANGED' || name==='APP_READY') await restorePersona(room());
    });
  }
  for (const name of ['GENERATION_STARTED', 'GENERATION_STOPPED', 'GENERATION_ENDED']) {
    eventSource.on(eventTypes[name], () => requestAnimationFrame(renderReplyActions));
  }
  new MutationObserver(() => mountOpening()).observe(chat,{childList:true});
  mountOpening();
  if (room()) void restorePersona(room());
  requestAnimationFrame(beforePaint);
  renderReplyActions();
}

function nativePanel(room) {
  return createServicePanel(window,()=>{
    const scope=room();
    if (!scope) return null;
    // 旧卡没有内嵌安装包，已加载的原生前端仍能管理本局、查看日志。
    const embedded=characters[characterId]?.data?.extensions?.tavern_helper?.scripts?.find(s=>s.data?.format==='manosaba-service/2');
    return embedded || {id:JSON.stringify([scope.avatar,scope.chatId])};
  },()=>SillyTavern.getContext().getRequestHeaders(),'',async ()=>(await import('./release-notes.mjs')).default);
}

// Only the installed account loads Node management UI. Embedded builds use
// this same renderer with their own storage and installation capabilities.
if (typeof __MSB_EMBEDDED__ === 'undefined' && serviceHost({browser:window}) !== 'tt')
  startLocalRenderer(nativePanel);
