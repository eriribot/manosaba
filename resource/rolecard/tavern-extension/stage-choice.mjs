import {backlogWarning,isBacklogNotice,isStoryMessage} from './identity.mjs';
import {overnightTurn,playerTextWithoutPlan} from './manosaba-ai-protocol.js';
// The stage owns the set of legal moves. The host owns the chat, the pending
// player message and the generation lock. A draft is never an action source.
const action = /^【导演指令：(?:查证|庭审|结案)\/[^\r\n]+$/u;
// Statements are a single user floor. Exact names, IDs and ownership are
// rechecked against the active stage before ST is allowed to send this text.
const statement = /^【导演指令：陈述\/Act0[12]_Chapter0[1-6]\/[A-Za-z]+\/\d+-\d+\+\d+-\d+】\n指认对象：[^\r\n]+\n证物1：[^\r\n]+\n证词：[^\r\n]{1,180}\n证物2：[^\r\n]+\n证词：[^\r\n]{1,180}$/u;
const stale = '场景或聊天已切换，请重新选择。';
const retry = '本次没有收到回复。可以重试，也可以重新选择行动。';
const fail = (error,retryable=true) => ({ok:false,error,retryable});
const legalAction = text => typeof text==='string' && text.length<=1000 && (action.test(text) || statement.test(text));

// Izumi can move the actual instruction or player prose out of mes during
// generation. Always unwrap a matching v1 user placeholder so the stage,
// lore focus and natural-language triggers read the player's real words,
// while never reading <advice> from a preceding AI message. Downstream
// action handlers still validate exact map/court drafts independently.
export function playerActionText(message) {
  if (message?.is_system) return '';
  return historicalPlayerText(message);
}
export function historicalPlayerText(message) {
  if (message?.is_user!==true || !isStoryMessage(message)) return '';
  const advice=message.extra?.izumi_advice;
  const visible=playerTextWithoutPlan(message.mes);
  return advice?.version===1 && advice.replacementText && visible===advice.replacementText &&
    typeof advice.text==='string' && advice.text.trim() && advice.text.length<=16000
    ? playerTextWithoutPlan(advice.text) : visible;
}

// A swipe can move the previous assistant message that carried Izumi's
// advice out of context. Only repair the one matching, still visible user
// envelope on the outgoing request. Never copy prose out of an AI turn.
export function repairRetryInput(chat,user,expected){
  const advice=user?.extra?.izumi_advice;
  if(!Array.isArray(chat) || !expected || expected===user?.mes || !Number.isInteger(advice?.assistantId) ||
      playerActionText(user)!==expected || !/advice/iu.test(user.mes))return;
  const slots=chat.filter(row=>row?.role==='user' && row.content===user.mes);
  if(slots.length!==1 || chat.some(row=>typeof row?.content==='string' &&
      (row.content.includes('<advice>'+expected+'</advice>') || row.content.trim()===expected.trim())))return;
  slots[0].content=expected;
}

// Keep the same slot and MVU data, but give the retry a fresh identity so
// cached transfers for the failed request cannot rewrite the new action.
function replaceAction(host,index,previous,text) {
  const extra={...previous.extra};
  delete extra.izumi_advice;
  delete extra.display_text;
  delete extra.token_count;
  const player={...previous,mes:text,extra};
  if (previous.swipes?.length) player.swipes=[text];
  if (previous.swipe_info?.length) player.swipe_info=[{...previous.swipe_info[0],extra:{...extra}}];
  host.chat[index]=player;
  host.updateMessageBlock?.(index,player);
  return player;
}

export const plannerWarning='小白X「剧情规划」把确认框放在了隐藏的聊天区。请停止本次生成，关闭「剧情规划」后重试。';

// A planner draft is owned by the plugin. Never move its DOM, click Send,
// read its draft, or change the user's plugin settings.
export function watchPlanner({root,active,context,changed,warn}){
  const selector='section.ena-planner-preview';
  let pending=null;
  const warned=new WeakSet();
  function target(){
    if(!active() || !root.hasAttribute('data-manosaba-stage'))return null;
    const messages=context().chat;
    const index=messages.findLastIndex(m=>m?.is_user);
    const source=messages[index];
    if(!source || source.is_system || !isStoryMessage(source))return null;
    if(index!==messages.length-1 && !(index===messages.length-2 &&
        !messages.at(-1)?.is_system && ['', '...'].includes(messages.at(-1)?.mes?.trim())))return null;
    // LittleWhiteBox 3.4.7 inserts an editor sibling of .mes_text. Earlier
    // builds may put the preview in the text container itself.
    const row=root.querySelector('.mes[mesid="'+index+'"]');
    const node=row?.querySelector('.mes_text '+selector+', '+selector+'[data-lwb-message-part="editor"]');
    if(!node || !['preparing','ready','planning','preview','error'].includes(node.dataset.phase) ||
        !node.querySelector('.ena-planner-preview__actions button[data-action="send"]'))return null;
    return {source,node};
  }
  function refresh(){
    const next=target();
    if(next?.node===pending?.node && next?.source===pending?.source)return;
    pending=next;
    if(next && !warned.has(next.node)){
      warned.add(next.node);
      warn(plannerWarning);
    }
    changed();
  }
  const relevant=node=>node.nodeType===1 && (node.matches(selector)||node.querySelector(selector));
  const observer=new MutationObserver(changes=>{
    if(changes.some(c=>c.type==='attributes'?c.target.matches(selector):
        Array.from(c.addedNodes).some(relevant)||Array.from(c.removedNodes).some(relevant)))refresh();
  });
  observer.observe(root,{subtree:true,childList:true,attributes:true,attributeFilter:['data-phase']});
  return {
    refresh,
    decorate(state){
      if(!pending || state.phase!=='writing' || !pending.node.isConnected)return state;
      return {...state,plannerPending:true,canCancel:typeof context().stopGeneration==='function'};
    },
    stop(){
      const now=target();
      if(!now || now.node!==pending?.node || now.source!==pending.source || typeof context().stopGeneration!=='function')return false;
      context().stopGeneration();
      return true;
    },
    disconnect(){observer.disconnect();pending=null;},
  };
}

export function createStageChoice({
  getContext, room, sameRoom, stageWindow, busy, isOnline, hasPendingFileAttachment,
  sendMessageAsUser, setSendButtonState, deleteLastMessage, abandonChoice, prepareSkip,
}) {
  let sending=false, completed;
  async function submit(scope, {activity,submit,nodeId,caseBeat,text,typed=false}={}) {
    const localInput=typed===true && typeof text==='string' && text.length<=1000 &&
      !!text.trim() && !text.includes('【导演指令');
    if (submit!==true || activity!==true || typeof nodeId!=='string' || !nodeId ||
        !Number.isSafeInteger(caseBeat) || caseBeat<0 || !(typed?localInput:legalAction(text))) return fail('行动格式无效。',false);
    if (sending || busy()) return fail('上一轮尚未完成，请稍后重试。');
    sending=true;
    let locked=false;
    try {
      const stage=stageWindow(), host=getContext(), chat=host.chat, previous=chat.at(-1);
      const local=stage?.getManosabaInvestigationPreview?.(text)?.mode==='skip';
      const inRoom=()=>sameRoom(scope,room()) && getContext().chat===chat;
      function current() {
        if (!inRoom() || !stage || stageWindow()!==stage) return false;
        const view=stage.getManosabaPublicContext?.();
        if(view?.nodeId!==nodeId || view.caseBeat!==caseBeat)return false;
        if(local && stage.getManosabaInvestigationPreview?.(text)?.mode!=='skip')return false;
        return typed ? local : stage.isManosabaSubmitChoice?.(nodeId,caseBeat,text)===true;
      }
      const duplicate=completed && completed.reply===previous &&
        completed.nodeId===nodeId && completed.caseBeat===caseBeat;
      if (duplicate || !current() || await stage.getManosabaConfirmedNode?.()!==nodeId ||
          !current() || previous!==chat.at(-1)) return fail(stale,false);
      if (busy()) return fail('上一轮尚未完成，请稍后重试。');
      if (!local && !isOnline()) return fail('请先连接酒馆的生成 API，再重新选择。');
      // sendMessageAsUser attaches the host's pending file even if the draft is empty.
      if (hasPendingFileAttachment()) return fail('酒馆有待发送的附件，请先处理附件再选择。');
      if (isBacklogNotice(previous)) return fail(backlogWarning,false);
      const pending=previous?.is_user===true && !previous.is_system;
      if (previous?.is_system || (previous && !isStoryMessage(previous)) || (pending && (previous.extra?.manosabaReplyNode ||
          previous.extra?.file || previous.extra?.files?.length || previous.extra?.media?.length ||
          previous.swipes?.length>1 || previous.swipe_info?.length>1))) {
        return fail('末楼含系统记录、附件或备选内容，已保留。请先检查楼层记录。',false);
      }
      setSendButtonState(true);
      locked=true;
      const record=local && await prepareSkip?.(scope,stage,{nodeId,caseBeat,text});
      if(local && (!record || !current() || previous!==chat.at(-1)))return fail('未能确认本次调查，请重新打开查证地图。',false);
      // A failed request can leave the already persisted player floor at the
      // tail. Save again in case the initial write failed after pushing it.
      let player;
      if (pending) {
        const slot=chat.length-1;
        player=previous.mes===text && !previous.extra?.izumi_advice
          ? previous : replaceAction(host,slot,previous,text);
        await host.saveChat();
        if (player!==previous && current() && chat.at(-1)===player && host.eventTypes?.MESSAGE_UPDATED) {
          await host.eventSource.emit(host.eventTypes.MESSAGE_UPDATED,slot);
        }
      } else {
        player=await sendMessageAsUser(text);
      }
      if (!current() || player?.is_user!==true || player.is_system || chat.at(-1)!==player) return fail(stale,false);
      if (playerActionText(player)!==text) return fail('酒馆改写了行动指令，请检查输入正则后重试。');
      if(local){
        if(!await record(player))return fail('本地记录尚未确认，请检查楼层记录。',false);
        completed={nodeId,caseBeat,reply:chat.at(-1)};
        return {ok:true};
      }
      const index=chat.length;
      // ST normally processes slash commands, consumes #send_textarea, and
      // appends a user message. This turn already has one, including on retry.
      try {
        await host.generate('normal',{automatic_trigger:true,depth:1});
      } catch {
        // ST may throw *after* persisting a partial or completed reply. The
        // actual chat tail, not the return value, decides whether to retry.
      } finally {
        abandonChoice?.(player);
        // Only discard this attempt's empty streaming placeholder. Never
        // discard a partial answer, a previous floor or a different chat.
        const tail=chat[index];
        if (inRoom() && chat.length===index+1 && chat[index-1]===player &&
            isStoryMessage(tail) && !tail.is_user && !tail.is_system && !tail.extra?.manosabaReplyNode && !tail.extra?.reasoning &&
            typeof tail.mes==='string' && ['', '...'].includes(tail.mes.trim())) {
          await deleteLastMessage();
          if (inRoom()) await host.saveChat();
        }
      }
      if (!inRoom() || chat[index-1]!==player) return fail(stale,false);
      const reply=chat[index];
      if (isBacklogNotice(chat.at(-1))) return fail(backlogWarning,false);
      if (!isStoryMessage(reply) || reply.is_system || reply.is_user) return fail(retry);
      completed={nodeId,caseBeat,reply};
      if (!reply.extra?.manosabaReplyNode?.confirmed) return fail('回复未确认，请在楼层记录中重试或重抽该楼。',false);
      return {ok:true};
    } catch {
      return fail(retry);
    } finally {
      if (locked) setSendButtonState(false);
      sending=false;
    }
  }
  return {submit};
}

// Use the host's actual composer. Ordinary dialogue, single targets, room
// visits and writer briefs continue through ST's normal input and preset chain.
export function bindInvestigationInput({getContext,room,stageWindow,submit,busy,sameRoom}){
  const box=document.getElementById('send_textarea');
  if(!box)return;
  const hint=document.createElement('output');
  hint.id='manosaba-investigation-hint';
  hint.hidden=true;
  hint.setAttribute('aria-live','polite');
  const label=document.createElement('span'),local=document.createElement('button');
  local.type='button';
  local.hidden=true;
  hint.append(label,local);
  box.parentElement.append(hint);
  function update(){
    let preview;
    try{
      if(room() && box.value.trim())preview=stageWindow()?.getManosabaInvestigationPreview?.(box.value);
    }catch{ /* Switching chats or loading the stage. */ }
    hint.hidden=!preview;
    if(label.textContent!==(preview?.label||''))label.textContent=preview?.label||'';
    hint.dataset.mode=preview?.mode||'';
    local.hidden=preview?.mode!=='skip' && preview?.mode!=='review';
    local.textContent=local.hidden?'':preview.mode==='skip'?'立即收录':'打开手册';
    return preview;
  }
  async function send(event){
    if(event.defaultPrevented || event.isComposing || !box.value.trim())return;
    if(event.type==='keydown'){
      if(event.target!==box || event.key!=='Enter' || event.shiftKey || event.altKey ||
        !getContext().shouldSendOnEnter?.() || document.querySelector('dialog[open]'))return;
    }else if(event.target!==local && !event.target.closest?.('#send_but'))return;
    const preview=update(),scope=room(),text=box.value;
    if(!scope || !['review','skip','blocked'].includes(preview?.mode))return;
    event.preventDefault();
    event.stopImmediatePropagation();
    if(busy() || event.repeat)return;
    if(preview.mode==='blocked')return window.toastr?.warning(preview.label);
    const result=preview.mode==='review'?{ok:stageWindow()?.openManosabaInvestigationBook?.(text)}:
      await submit(scope,{activity:true,submit:true,typed:true,nodeId:preview.nodeId,caseBeat:preview.caseBeat,text});
    if(!sameRoom(scope,room()))return;
    if(!result.ok)return window.toastr?.warning(result.error || '请关闭当前窗口后再打开手册。');
    if(box.value===text){
      box.value='';
      box.dispatchEvent(new Event('input',{bubbles:true}));
    }
  }
  box.addEventListener('input',update);
  box.addEventListener('focus',update);
  document.addEventListener('keydown',send,true);
  document.addEventListener('click',send,true);
  return update;
}
