import {caseOpeningForSave,compileAiFloor,reachedCaseState,reachedDialogueBeat,settleAiFloorDossier,projectBondGrowth} from './manosaba-ai-compiler.js';
import {chosenActivity,recoverBookedOuting} from './manosaba-calendar.js';
import {isPreventedCase} from './manosaba-prison-model.js';
import {chosenDeduction} from './manosaba-deduction.js';
import {verdictMemories} from './manosaba-execution.js';
import {verdictMap,bondMap} from './manosaba-verdict-map.js';

// The browser can update while the running Tavern still uses the previous
// calendar. Only the parent beat is pinned, never a client-supplied reward.
// Recompute from immutable receipts, including the morning booking if any.
export async function projectBondOpening(save,read){
  const chain=[],seen=new Set([save.nodeId]);
  if(save.aiFloor?.baseline?.originalCue){
    const key='growth.'+save.nodeId;
    save=projectBondGrowth(save,(await read([key]))[key]);
  }
  let cursor=save;
  while(Number.isSafeInteger(cursor.aiFloor?.baseline?.bondParentBeat)){
    const {parentNodeId:id,baseline:{bondParentBeat:beat}}=cursor.aiFloor;
    if(beat<0 || typeof id!=='string' || !/^(?:[a-f\d]{32}|[a-f\d-]{36})$/iu.test(id) || seen.has(id))return save;
    const key='node.'+id,booking='outing.'+id;
    const growth='growth.'+id;
    const values=await read([key,booking,growth]),record=values[key];
    if(record?.node?.id!==id || record.node.kind!=='ai-reply' || record.save?.nodeId!==id ||
        !record.save.aiFloor || !record.save.aiCaseProgress)return save;
    chain.push({child:cursor,beat});
    seen.add(id);
    cursor=projectBondGrowth(recoverBookedOuting(record.save,values[booking]),values[growth]);
  }
  for(const {child,beat} of chain.reverse()){
    const compiled=compileAiFloor(cursor.aiFloor,cursor.nodeId,{caseOpening:caseOpeningForSave(cursor)});
    const position=reachedDialogueBeat(compiled,beat);
    if(!compiled.lines[position])return save;
    const reached=reachedCaseState(cursor,position,compiled);
    if(!isPreventedCase(reached.dossier,'Act01_Chapter01') &&
      !compiled.bondHandoff &&
      !Number.isSafeInteger(cursor.aiFloor.baseline?.bondParentBeat))return save;
    const dossier=settleAiFloorDossier(child.aiFloor,reached.dossier,child.nodeId,undefined,undefined,{openingOnly:true});
    const same=JSON.stringify([dossier,reached.progress,reached.book])===
      JSON.stringify([child.aiDossier,child.aiCaseProgress,child.aiBook]);
    cursor=same?child:{...child,aiDossier:dossier,aiCaseProgress:reached.progress,aiBook:reached.book};
  }
  return cursor;
}

// Project the selected reply from its own starting state. Never renumber a
// committed beat: subsequent replies and manual saves still point to it.
export function projectFloorReplay(id,record,outing,profileName,faceCues){
  if(!id || record?.node?.kind!=='ai-reply' || record.node.id!==id ||
      record.save?.nodeId!==id || !record.save.aiFloor)return;
  const saved={...recoverBookedOuting(record.save,outing),aiBeat:0,aiDialogueVersion:1};
  const opening=caseOpeningForSave(saved);
  const compile=(state,floor=saved.aiFloor)=>compileAiFloor(floor,id,{profileName,faceCues,
    ...(saved.aiCaseProgress?{caseOpening:state}:{legacyOpening:state})});
  // Only a verdict or a booked rehearsal can gain an original cut on replay.
  // Ordinary floors keep the same ordering and version as the live reader.
  const canUpgrade=saved.aiCaseProgress && saved.memoryVersion!==2 &&
    (opening.progress.done.includes('open') && !opening.progress.done.includes('outcome') ||
      chosenActivity(opening,saved.aiFloor.playerTurn)?.id==='memory.Leia');
  const expanded=saved.aiCaseProgress && saved.aiFloor.baseline?.bondVersion!==1 &&
    (verdictMemories[opening.progress.chapter] && opening.progress.done.includes('open') ||
     opening.progress.chapter==='Act01_Chapter05' && opening.progress.done.includes('outcome'));
  const save=canUpgrade || expanded?{...saved,memoryVersion:2,
    ...(expanded && {aiFloor:{...saved.aiFloor,baseline:{...saved.aiFloor.baseline,bondVersion:1}}})}:saved;
  const caseOpening=save!==saved?caseOpeningForSave(save):opening;
  const compiled=compile(caseOpening,save.aiFloor);
  const pages=compiled.lines.filter(row=>row.native && row.sourceId);
  if(!pages.length)return {save:saved,node:record.node,compiled:save!==saved?compile(opening):compiled};
  const action=pages[0].memory && chosenActivity(caseOpening,save.aiFloor.playerTurn);
  if(pages[0].memory && action?.id!=='memory.'+action?.actor)return;
  const chapter=opening.progress.chapter;
  const cut=verdictMemories[chapter];
  const actor=action?.actor || cut?.actor || (chapter==='Act01_Chapter05'?'Meruru':undefined);
  let map=actor?bondMap[actor]:Object.values(verdictMap).find(m=>m.segments[0].from===pages[0].sourceId);
  if(map?.coda && pages.at(-1).sourceId===map.coda.to)map={...map,segments:[...map.segments,map.coda]};
  if(!action && actor==='Sherry')map={...map,segments:[...map.segments,...verdictMap.SherryPromise.segments]};
  if(!action && actor)map={...map,title:map.name+' · 裁决中的往事'};
  if(!map || map.segments[0].from!==pages[0].sourceId || map.segments.at(-1).to!==pages.at(-1).sourceId)
    throw Error('原作映射和本楼分镜不一致');
  // Anchor jumps by the actual source IDs, never by the exported page count
  // (a rescued Leia removes two lines from the middle of the second case).
  const segments=map.segments.map(({from,to,label,stills})=>{
    const start=pages.findIndex(l=>l.sourceId===from);
    const end=pages.findIndex(l=>l.sourceId===to);
    if(start<0 || end<start)throw Error('原作片段和本楼分镜不一致');
    return {label,stills,from,pages:end-start+1};
  });
  const position=pages[0].memory
    ? map.room+'羁绊事件 · '+(action.actor==='Leia'?'排练':'活动')+'正文前'
    : actor ? (cut?.beforePhone?'手机确认前':cut?'手机确认后 · 裁决途中':'火窑前')
    : (chosenDeduction(caseOpening,save.aiFloor.playerTurn)?'表决后，散庭正文前':'正文提示按键后');
  return {save,node:record.node,compiled,
    guide:{title:map.title,position,pages:pages.length,segments}};
}
