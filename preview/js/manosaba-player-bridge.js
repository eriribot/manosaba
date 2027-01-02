// 舞台与酒馆宿主的窗口通信桥接：挂载上下文查询、节点回溯、放风/查证/庭审草稿校验及历史楼层回放。
import {readPlayerProfile} from './manosaba-save-slots.js';
import {chosenActivity,recoverBookedOuting} from './manosaba-calendar.js';
import {bookedAdv} from './manosaba-adv-flow.js';
import {firstChapterBrief} from './manosaba-first-chapter.js';
import {investigationView,investigationDraft,investigationPreview,investigationWriterContext} from './manosaba-investigation.js';
import {previousInvestigationClues} from './investigation/scope.js';
import {bookData} from './manosaba-trial.js';
import {restoredDialogueBeat,storedDialogueBeat,caseOpeningForSave,compileAiFloor,reachedCaseState} from './manosaba-ai-compiler.js';
import {reviewEligible,reviewText,verifiedReview} from './manosaba-variable-review.js';
import {courtStatus} from './manosaba-case-events.js';
import {hearingActions,testimonyFacts} from './manosaba-deduction-ui.js';
import {crossExamine} from './manosaba-case-flow.js';
import {chosenDeduction,chosenTestimony} from './manosaba-deduction.js';
import {tavernGame,historyReplay,readChat,updateChat,checkChat} from './manosaba-tavern-store.js';

export async function readFloorReplay(id, nodeIdPattern) {
  if(!nodeIdPattern.test(id))throw Error('回放楼层无效');
  const key='node.'+id,booking='outing.'+id,faces='faces.'+id;
  const [{projectFloorReplay,projectBondOpening},values]=await Promise.all([import('./manosaba-floor-replay.js'),readChat([key,booking,faces])]);
  checkChat();
  if(!values[key]?.save)throw Error('未找到本楼的演出记录');
  const profileId=values[key].save?.aiFloor?.playerProfileId;
  const profile=historyReplay && profileId ? await readPlayerProfile(profileId) : null;
  const record=values[key];
  const save=await projectBondOpening(record.save,readChat);
  const replay=projectFloorReplay(id,{...record,save},values[booking],profile?.name,values[faces]);
  if(!replay)throw Error('本楼没有可回放的 AI 回复');
  return replay;
}

// A manual check replays an isolated copy, never runs the live session and
// never touches a bookmark. Give the host only a bounded before/after display.
export function variablePreview(save,compiled,receipt){
  if(!save?.aiFloor||!save.aiCaseProgress||!compiled?.lines.length||!reviewEligible(save.aiFloor.baseline))return;
  const {baseline,text,playerTurn}=save.aiFloor;
  const name=playerTurn?.name||baseline.greetingPlayerName;
  if(!reviewText(text,name).length)return;
  const opening=caseOpeningForSave(save);
  function summary(floor,play){
    const reached=reachedCaseState(floor,play.lines.length-1,play);
    const {chapter,done}=reached.progress;
    const {day,period,ap}=reached.dossier.globals;
    return {周目:Number(chapter[4]),章节:Number(chapter.at(-1)),天数:day,时段:period,行动点:ap,
      案情:done.includes('expired')?'时机已过，结果待核':courtStatus(reached).prevented?'原案已化解':courtStatus(reached).phase};
  }
  const before=summary(save,compiled);
  if(!receipt){
    // Exclude the player's private draft, cue track and all other lore and
    // profile fields. The host already has the exact selected message.
    const {caseChapter,caseMode,calendarVersion,calendarTime,caseDone,casePrevented,reviewSlot}=baseline;
    return {before,name,opening:{caseChapter,caseMode,calendarVersion,calendarTime,caseDone,casePrevented,reviewSlot}};
  }
  const proof=verifiedReview(receipt,save.aiFloor);
  if(!proof)return;
  const floor={...save.aiFloor,variableReview:proof};
  const play=compileAiFloor(floor,save.nodeId,{caseOpening:opening});
  return {before,after:summary({...save,aiFloor:floor},play)};
}

export function installTavernBridge(host) {
  const {
    nodeIdPattern, ui, audio, speechDialog, isAiSave,
    getCurrent, getLastNode, getAuto, setAuto, cancelAutoWait, scheduleAuto, pauseAuto,
    stageContext, visibleBranch, validSave, start, submitCaseAction,
    showSaveNotice, clearSaveNotice, getRetryNode, getSyncNotice, setSyncNotice, getStageFailed,
  } = host;

  if(tavernGame && !historyReplay){
    window.getManosabaVariablePreview=(id,text,receipt)=>{
      checkChat();
      const cur=getCurrent();
      if(!id||cur?.node?.id!==id||!cur.ai||cur.loading||cur.submitting||cur.turningPage||cur.statFxPlaying||
          cur.currentReplay||cur.aiBeat!==cur.ai.lines.length-1||!cur.finished||cur.floorSave?.eventVersion!==1||
          typeof text!=='string'||text!==cur.floorSave?.aiFloor?.text)return;
      const result=variablePreview(cur.floorSave,cur.ai,receipt);
      if(result)return structuredClone(result);
    };
    window.getManosabaFloorPerformance=async id=>(await readFloorReplay(id, nodeIdPattern)).guide;
    window.undirectedManosabaNode=()=>{
      const cur=getCurrent(),floor=cur?.floorSave?.aiFloor;
      return cur?.ai && !cur.faceCues && !floor?.play && floor?.text && !/<ManosabaPlay>/iu.test(floor.text)
        ? cur.node.id : null;
    };
    // An explicit replay of the active reply stays on this stage. Re-read its
    // immutable opening, never restore another reply or send another player turn.
    window.replayManosabaCurrentFloor=async (id,retryFaces)=>{
      checkChat();
      const previous=getCurrent();
      if(!previous?.ai || previous.node?.id!==id || previous.loading || previous.submitting ||
          previous.statFxPlaying || previous.turningPage || previous.run?.busy || speechDialog.open)return false;
      const key='faces.'+id;
      const {currentNode,resume,[key]:cached}=await readChat(['currentNode','resume',key]);
      checkChat();
      if(previous!==getCurrent() || currentNode?.id!==id || resume?.nodeId!==id || !isAiSave(resume) ||
          previous.submitting || previous.statFxPlaying || previous.run?.busy)return false;
      const through=restoredDialogueBeat(resume,previous.ai);
      pauseAuto();
      let faceCues=cached;
      if(retryFaces && !cached){
        if(window.undirectedManosabaNode()!==id)return false;
        const floor=previous.floorSave.aiFloor;
        faceCues=await retryFaces(floor,previous.profile?.name);
        // A delayed deputy may only decorate this take. No write to the
        // original floor, reader bookmark, earned stats or selected version.
        const saved=faceCues && await updateChat(['currentNode',key],values=>{
          if(previous===getCurrent() && values.currentNode?.id===id && !values[key])
            return {set:{[key]:faceCues}};
        });
        if(!saved || previous!==getCurrent())return false;
      }
      await start('AI/'+id,'stage',{nodeId:id,currentReplay:{node:previous.node,through,faceCues},
        floorSave:{...previous.floorSave,aiBeat:0,aiDialogueVersion:1}});
      const now=getCurrent();
      return now?.node?.id===id && !!now.ai && !getStageFailed();
    };
    // Older replies kept the booking only in the saved floor. Expose just
    // the original map command for checking a reroll, never the rest of the turn.
    window.getManosabaBondDraft=async id=>{
      checkChat();
      if(!nodeIdPattern.test(id))return;
      const key='node.'+id,booking='outing.'+id;
      const values=await readChat([key,booking]);
      checkChat();
      const save=values[key]?.save;
      if(save?.nodeId!==id)return;
      const floor=recoverBookedOuting(save,values[booking]).aiFloor;
      return floor?.playerTurn?.text?.match(/【导演指令：放风\/(?:next\.)?memory\.[^】\r\n]+】/u)?.[0];
    };
    window.pauseManosabaForReplay=()=>{
      checkChat();
      const previous=getCurrent(),wasAuto=getAuto(),ctx=audio.ctx?.state==='running' && audio.ctx;
      setAuto(false);
      cancelAutoWait();
      if(ctx)void ctx.suspend().catch(()=>{});
      return ()=>{
        if(ctx)void ctx.resume().catch(()=>{});
        if(getCurrent()===previous && wasAuto){setAuto(true);scheduleAuto(2200);}
      };
    };
  }

  if (!tavernGame) return;

  const notice = document.createElement('output');
  notice.className = 'ma-chat-save-notice';
  ui.stage.append(notice);
  setSyncNotice(notice);

  // Browsing an earlier page doesn't move the point where the next turn starts.
  function progressSession(cur) {
    return cur?.ai && cur.aiBeat<cur.readThrough
      ? {...cur,aiBeat:cur.readThrough,fromProgress:true} : cur;
  }
  window.getManosabaPublicContext = options => {
    checkChat();
    const cur = options?.fromProgress ? progressSession(getCurrent()) : getCurrent();
    return {...stageContext(options?.forWriter===true,cur),nodeId:(cur ? cur.node : getLastNode())?.id || null};
  };
  // A page preview asks about the displayed line. Generation asks about the
  // confirmed line. A caller cannot use either to look ahead.
  function atBeat(nodeId,beat) {
    checkChat();
    const cur=getCurrent();
    if(!nodeId || cur?.node?.id!==nodeId)return;
    if(storedDialogueBeat(cur.ai,cur.aiBeat)===beat)return cur;
    if(cur.aiBeat<cur.readThrough && storedDialogueBeat(cur.ai,cur.readThrough)===beat)return progressSession(cur);
  }
  window.getManosabaChapterContext = (nodeId,beat,text) => {
    const cur=atBeat(nodeId,beat);
    if(!cur)return;
    const state=visibleBranch(cur);
    if(!state)return;
    // This is the next submission, even when the current node is a legacy save.
    const action=chosenActivity(state,{text},1);
    const advVisit=bookedAdv(state,action);
    const originalCue=action?.bond && !action.continuing ?
      action.actor==='Leia'?'rehearsal':action.id : undefined;
    if(action?.morning){
      const {progress,dossier}=action.morning;
      return {morning:{chapter:progress.chapter,day:dossier.globals.day,room:action.room,wake:action.id==='wake'},
        ...(originalCue && {originalCue}),...(advVisit && {advVisit})};
    }
    const brief=firstChapterBrief(state,action,text,stageContext(false,cur)?.background);
    return originalCue?{...brief,originalCue}:advVisit?{...brief,advVisit}:brief;
  };
  const mapWaiting=cur=>cur.ai && cur.aiBeat===cur.ai.lines.length-1 && !cur.currentReplay;
  window.getManosabaInvestigationMemo = (node,beat) => {
    const cur=atBeat(node,beat);
    if(!cur?.ai || historyReplay || cur.currentReplay || cur.loading)return;
    const line=cur.ai.lines.find((l,i)=>l.investigationReport && i<=cur.aiBeat && i<=cur.readThrough);
    if(line)return {...line.investigationReport,text:line.text,previous:async()=>{
      const {entries}=await bookData(),save=cur.floorSave;
      return previousInvestigationClues(save.aiCaseProgress,save.aiBook,entries);
    }};
  };
  window.getManosabaInvestigationPreview = text => {
    checkChat();
    const cur=getCurrent();
    if(historyReplay || !cur?.ai || cur.loading || cur.aiBeat<0 || cur.currentReplay)return;
    const state=visibleBranch(cur);
    if(!investigationView(state))return;
    const preview=investigationPreview(state,{text,name:cur.run?.playerProfile?.name || cur.profile?.name},
      stageContext(false,cur)?.background,mapWaiting(cur));
    if(!preview)return;
    if(cur.aiBeat<cur.readThrough && preview.mode!=='review')
      return {mode:'blocked',label:'正在回看，请先回到已读进度'};
    return {...preview,nodeId:cur.node.id,caseBeat:storedDialogueBeat(cur.ai,cur.aiBeat)};
  };
  window.openManosabaInvestigationBook = text => {
    const cur=getCurrent();
    if(window.getManosabaInvestigationPreview(text)?.mode!=='review' || cur.run.trial.isOpen())return false;
    pauseAuto();
    host.closeMenu?.();
    cur.run.trial.bookButton.click();
    return cur.run.trial.isOpen();
  };
  window.getManosabaInvestigationContext = (nodeId,beat,text) => {
    const cur=atBeat(nodeId,beat);
    if(!cur)return;
    const scene=stageContext(false,cur)?.background;
    return investigationWriterContext(visibleBranch(cur),{text,name:cur.run?.playerProfile?.name || cur.profile?.name},scene,mapWaiting(cur));
  };
  window.getManosabaTestimonyContext = (nodeId,beat,text) => {
    const cur=atBeat(nodeId,beat);
    if(!cur)return;
    const branch=visibleBranch(cur);
    if(!cur.ai || !hearingActions(branch,cur).deduce)return;
    const proposal=chosenTestimony(branch,{text});
    if(proposal)return testimonyFacts(branch,proposal);
  };
  window.getManosabaDeductionContext = (nodeId,beat,text) => {
    const cur=atBeat(nodeId,beat);
    if(!cur)return;
    const branch=visibleBranch(cur);
    if(!cur.ai || hearingActions(branch,cur).verdict!==text)return;
    const row=chosenDeduction(branch,{text});
    if(row)return row.beats.map(b=>b.text).join('').slice(-640);
  };
  window.isManosabaSubmitChoice = (nodeId,beat,text) => {
    checkChat();
    const cur = getCurrent();
    if(!nodeId || cur?.node?.id!==nodeId || storedDialogueBeat(cur.ai,cur.aiBeat)!==beat || cur.submitting?.text!==text)return false;
    const state=visibleBranch(cur);
    if(!state)return false;
    const map=investigationView(state);
    if(map)return !map.complete && !!text && (map.activities.some(a=>investigationDraft(map,a.id)===text) ||
      ['brief','skip'].some(id=>investigationDraft(map,id)===text &&
        window.getManosabaInvestigationPreview(text)?.mode===id));
    if(!cur.ai)return false;
    const {opening,deduce,verdict}=hearingActions(state,cur);
    return text===crossExamine ? !!opening : !!deduce && (verdict===text || !!chosenTestimony(state,{text}));
  };
  window.getManosabaConfirmedNode = async () => {
    checkChat();
    const session = getCurrent();
    const node = session ? await session.nodeReady : getLastNode();
    checkChat();
    return getCurrent() === session ? node?.id || null : null;
  };
  window.addEventListener('manosaba:storage-error',event => {
    showSaveNotice('error','写档失败 · '+event.detail);
    const retryNode = getRetryNode();
    if (retryNode) {
      const retry = document.createElement('button');
      retry.type = 'button'; retry.textContent = '重试保存此节点';
      retry.onclick = retryNode;
      getSyncNotice().append(' ',retry);
    }
  });
  window.addEventListener('message', async event => {
    if (historyReplay || event.origin !== location.origin) return;
    const {channel,type,requestId,nodeId} = event.data || {};
    if(channel==='manosaba.stage.v1' && event.source===window.parent && type==='ai-submit-result'){
      const cur = getCurrent();
      const pending=cur?.submitting;
      if(!pending || nodeId!==cur.node?.id || event.data.caseBeat!==storedDialogueBeat(cur.ai,pending.beat))return;
      cur.submitting=null;
      if(!event.data.ok && cur.aiBeat===pending.beat){
        const session=cur;
        showSaveNotice('error',event.data.error || '未能生成剧情，请重试。');
        if(event.data.retryable===false)return;
        const retry=document.createElement('button');
        retry.type='button';
        retry.className='ma-retry-choice';
        retry.textContent='重试本次行动';
        retry.onclick=event=>{
          event.stopPropagation();
          if(getCurrent()!==session || session.aiBeat!==pending.beat || session.node?.id!==nodeId){
            clearSaveNotice();
            return;
          }
          submitCaseAction(session,pending.text);
        };
        getSyncNotice().append(' ',retry);
      }
      return;
    }
    if (channel !== 'manosaba.stage.v1' || typeof requestId !== 'string' || !requestId.length || requestId.length > 96) return;
    const direct = event.source === window.parent;
    if (type === 'get-context' && direct) {
      const context = stageContext(), session = getCurrent();
      // Freeze the displayed text and its pending checkpoint at request time.
      const node = session ? await session.nodeReady : getLastNode();
      context.nodeId = node?.id || null;
      event.source.postMessage({channel,type:'context',requestId,context},event.origin);
    }
    if (type !== 'restore-node' || (!direct && event.source !== window.parent.parent) ||
        (nodeId !== null && (typeof nodeId !== 'string' || !nodeIdPattern.test(nodeId)))) return;
    try {
      checkChat();
      const {currentNode,resume} = await readChat(['currentNode','resume']);
      checkChat();
      if (nodeId === null ? Boolean(currentNode || resume) :
          (currentNode?.id !== nodeId || resume?.nodeId !== nodeId || !validSave(resume)))
        throw new Error('此节点尚未成为当前聊天的回溯位置');
      // A fresh document obtains the new server epoch and drops this run's queued callbacks.
      const url = new URL(location.href);
      if (nodeId === null) {url.searchParams.delete('restoreNode');url.searchParams.delete('scene');}
      else url.searchParams.set('restoreNode',nodeId);
      location.replace(url);
      event.source.postMessage({channel,type:'restore-result',requestId,nodeId,ok:true},event.origin);
    } catch (error) {
      event.source.postMessage({channel,type:'restore-result',requestId,nodeId,ok:false,error:error.message},event.origin);
    }
  });
}
