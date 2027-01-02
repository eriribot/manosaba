import {byteLength,sameSnapshot} from './values.mjs';
import {caseOpeningForSave,compileAiFloor,reachedCaseState,rememberGreetingPlayer,settleAiFloorDossier,projectBondGrowth} from '../../../preview/js/manosaba-ai-compiler.js';
import {calendarCheckpoint,chosenActivity,recoverBookedOuting,narrativeStep,startCalendar} from '../../../preview/js/manosaba-calendar.js';
import {storyClock,storyTimeVersion} from '../../../preview/js/manosaba-story-time.js';
import {beginFirstChapter} from '../../../preview/js/manosaba-first-chapter.js';
import {loungeHandbook,nativeCaseHandoff} from '../../../preview/js/manosaba-case-events.js';
import {chosenInvestigation} from '../../../preview/js/manosaba-investigation.js';
import {atLoungeQuestioning,questioningPath} from '../../../preview/js/manosaba-player-opening.js';
import {PrisonModel,readDossier,registerQuestioningRoster} from '../../../preview/js/manosaba-prison-model.js';
import {writerRelationshipMemory} from '../../../preview/js/manosaba-relations.js';
import {dinnerThenRest} from '../../../preview/js/manosaba-player-speech.js';
import {verifiedReview} from '../../../preview/js/manosaba-variable-review.js';

const identifier = /^(?:[a-f0-9]{32}|[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12})$/i;
const rosterRevision = 2;
const fail = (status, message) => Object.assign(new Error(message), {status});
function id(value) {
  if (typeof value !== 'string' || !identifier.test(value)) throw fail(400, 'Invalid node or reply identifier');
  return value;
}
function item(db, room, key) {
  const row = db.prepare('SELECT value FROM items WHERE avatar=? AND chat=? AND key=?').get(...room, key);
  return row ? JSON.parse(row.value) : null;
}
const put = (db, room, key, value) => db.prepare('INSERT OR REPLACE INTO items(avatar,chat,key,value) VALUES(?,?,?,?)')
  .run(...room, key, JSON.stringify(value));

export function initNodes(db) {
  db.exec(`CREATE TABLE IF NOT EXISTS node_pins(
      avatar TEXT, chat TEXT, request TEXT, node TEXT, PRIMARY KEY(avatar,chat,request));
    CREATE TABLE IF NOT EXISTS node_replies(
      avatar TEXT, chat TEXT, reply TEXT, request TEXT NOT NULL, PRIMARY KEY(avatar,chat,reply));
    CREATE TABLE IF NOT EXISTS rewind_epochs(
      avatar TEXT, chat TEXT, epoch INTEGER NOT NULL, PRIMARY KEY(avatar,chat));
    CREATE TABLE IF NOT EXISTS generation_heads(
      avatar TEXT, chat TEXT, request TEXT, head TEXT, epoch INTEGER NOT NULL, fork TEXT, legacy_save TEXT, player_profile TEXT,
      PRIMARY KEY(avatar,chat,request));
    CREATE TABLE IF NOT EXISTS ai_floors(
      avatar TEXT, chat TEXT, reply TEXT, parent TEXT, PRIMARY KEY(avatar,chat,reply));`);
  if (!db.prepare('PRAGMA table_info(generation_heads)').all().some(column=>column.name==='player_profile')) {
    db.exec('ALTER TABLE generation_heads ADD COLUMN player_profile TEXT');
  }
  if (!db.prepare('PRAGMA table_info(generation_heads)').all().some(column=>column.name==='parent_beat'))
    db.exec('ALTER TABLE generation_heads ADD COLUMN parent_beat INTEGER');
}

export function currentEpoch(db, room) {
  return db.prepare('SELECT epoch FROM rewind_epochs WHERE avatar=? AND chat=?').get(...room)?.epoch ?? 0;
}

// Only source dialogue positions on the same take are ordered. A deliberate
// restore/rewind replaces the active resume and starts a new epoch.
function confirmedBeat(resume,nodeId) {
  return nodeId && resume?.nodeId===nodeId && resume.aiDialogueVersion===1 ? resume.aiBeat : -1;
}

export function validateNodes(db, room, set, remove) {
  if (set.resume?.aiFloor && set.resume.aiDialogueVersion===1 &&
      set.resume.aiBeat<confirmedBeat(item(db,room,'resume'),set.resume.nodeId))
    throw fail(412,'Reading position precedes the confirmed dialogue');
  if (remove.some(key => key.startsWith('node.'))) throw fail(422, 'A recovery node cannot be deleted');
  for (const [key, value] of Object.entries(set)) {
    if (!key.startsWith('node.')) continue;
    const nodeId = id(key.slice(5));
    if (value?.node?.id !== nodeId || value?.save?.nodeId !== nodeId ||
      byteLength(JSON.stringify(value.node)) > 16384) throw fail(422, 'Invalid recovery snapshot');
    const existing = item(db, room, key);
    if (existing && !sameSnapshot(value, existing)) throw fail(422, 'A recovery node cannot be overwritten');
  }
  if (set.currentNode != null) {
    const key = 'node.' + id(set.currentNode.id);
    const source = set[key] ?? item(db, room, key);
    if (!source || !sameSnapshot(source.node, set.currentNode)) throw fail(422, 'Current node has no matching snapshot');
  }
}

function preparedProfile(db,room,profileId) {
  if(!profileId) return {};
  const stored=item(db,room,'player.'+profileId);
  if (!stored) return {playerProfileId:profileId};
  const {name,appearance,personality,description}=stored;
  return {playerProfileId:profileId,playerProfile:{name,appearance,personality,description}};
}

// Same-floor swipes, regenerations, and edits share the opening stage baseline of their
// earliest sibling rather than whichever beat happened to be visible on screen mid-playback.
function rootForkBaseline(db, room, replyKey) {
  let current = replyKey;
  const visited = new Set();
  while (current && !visited.has(current)) {
    visited.add(current);
    const row = binding(db, room, current);
    const meta = row && generationHead(db, room, row.request, JSON.parse(row.node));
    if (meta?.fork && !visited.has(meta.fork)) {
      current = meta.fork;
      continue;
    }
    break;
  }
  return current ? recoverOuting(db,room,item(db,room,'node.'+current)?.save)?.aiFloor?.baseline : undefined;
}

const requestsJump=floor=>floor?.baseline?.skipConfirmed || floor?.playerTurn?.text?.includes('【导演指令：放风/skip/');
function verifyJump(reached,floor){
  const action=chosenActivity(reached,floor.playerTurn);
  if(action?.id!=='skip' || floor.baseline?.jumpTarget && action.target!==floor.baseline.jumpTarget)
    throw fail(412,'Fast-forward does not match the pinned day, slot or case');
}

function verifiedOpening(reached){
  const relationshipMemories=writerRelationshipMemory(reached?.dossier);
  return {calendarVerified:1,...(relationshipMemories && {relationshipMemories})};
}

function investigationPlan(reached,text,waiting=false){
  if(!text || !reached?.progress?.done?.includes('investigate'))return;
  return chosenInvestigation(reached,{text},{scoped:true,waiting});
}

// Check before pinning so a stale page or mismatched server cannot quietly
// start a new day from yesterday. A swipe reuses the original opening instead.
function verifyCalendar(db,room,node,beat,request,resume){
  if(!request.parentReplyKey && node?.kind==='ai-reply' && beat<confirmedBeat(resume,node.id))
    throw fail(412,'Generation precedes the confirmed dialogue');
  const expected=request.calendarCheckpoint;
  if(request.forkParentId!==undefined){
    if(!request.parentReplyKey || node?.id!==request.forkParentId || expected!==undefined)
      throw fail(412,'The original reply starts from a different parent');
    const original=item(db,room,'node.'+request.parentReplyKey)?.save?.aiFloor;
    const reached=node.kind==='ai-reply' || requestsJump(original)
      ? reachedCaseState(snapshot(db,room,node),beat ?? -1) : undefined;
    if(requestsJump(original))verifyJump(reached,original);
    const verified=verifiedOpening(reached);
    // Older sibling receipts lack a numeric time. Rebuild it from the original
    // parent beat, not the candidate currently on screen or its mirror.
    const time=storyClock(calendarCheckpoint(reached || {}));
    if(time)verified.calendarTime=time;
    if(original?.baseline?.investigationMode==='brief'){
      const plan=investigationPlan(reached,original.playerTurn?.text);
      if(plan?.mode!=='brief')throw fail(412,'This report no longer matches the parent investigation');
      verified.investigationBrief=plan.facts;
    }
    return verified;
  }
  if(expected===undefined && request.investigationSkip===undefined)return;
  if(request.parentReplyKey || node?.kind!=='ai-reply' || node.id!==request.nodeId ||
      !Number.isSafeInteger(beat) || beat!==request.caseBeat)
    throw fail(412,'The visible parent or beat changed');
  const base=snapshot(db,room,node);
  const reached=base?.aiFloor && reachedCaseState(base,beat);
  if(!reached || expected!==undefined && !sameSnapshot(expected,calendarCheckpoint(reached)))
    throw fail(412,'The server and stage disagree on the reached calendar');
  if(request.investigationSkip!==undefined){
    const text=request.investigationSkip;
    if(typeof text!=='string' || text.length>1000)throw fail(400,'Invalid investigation request');
    const plan=investigationPlan(reached,text,true);
    if(plan?.mode!=='skip')throw fail(412,'Incomplete or changed investigation');
    return {calendarVerified:1,investigationSummary:plan.summary};
  }
  return verifiedOpening(reached);
}

// Pin the original pointer, including an empty pointer. A repeated prepare after advancing
// or restarting must not silently associate the generation with the new active scene.
function prepare(db, room, request) {
  const {requestId, nodeId, parentReplyKey, playerProfileId,caseBeat}=request;
  const reviewSupport=request.reviewVersion===1?{reviewVersion:1}:{};
  id(requestId);
  if (nodeId != null) id(nodeId);
  if (parentReplyKey !== undefined) id(parentReplyKey);
  if (playerProfileId != null) id(playerProfileId);
  const existing = db.prepare('SELECT node FROM node_pins WHERE avatar=? AND chat=? AND request=?').get(...room, requestId);
  const resume=item(db,room,'resume');
  if (existing) {
    const node = JSON.parse(existing.node), meta = generationHead(db, room, requestId, node);
    if ((parentReplyKey ?? null) !== (meta.fork ?? null)) throw fail(409, 'Generation fork changed');
    const forkBaseline = meta.fork ? rootForkBaseline(db, room, meta.fork) : undefined;
    return {node,headId:meta.head,epoch:meta.epoch,...reviewSupport,...verifyCalendar(db,room,node,meta.parent_beat,request,resume),...preparedProfile(db,room,meta.player_profile),
      ...(forkBaseline !== undefined ? {baseline: forkBaseline} : {})};
  }
  const head = item(db, room, 'currentNode');
  if (nodeId !== undefined && (head?.id ?? null) !== nodeId) throw fail(409, 'The active game node changed');
  let node = head, legacy = node ? null : item(db, room, 'resume');
  const activeProfile=item(db,room,'playerProfile');
  let profileId=playerProfileId ?? activeProfile?.id ?? activeProfile;
  if (typeof profileId!=='string' || !identifier.test(profileId)) profileId=null;
  let forkBaseline;
  if (parentReplyKey !== undefined) {
    const source = binding(db, room, parentReplyKey);
    if (!source) throw fail(404, 'Original reply is not recorded in this chat');
    const originalFloor=item(db,room,'node.'+parentReplyKey)?.save?.aiFloor;
    if (originalFloor) profileId=originalFloor.playerProfileId ?? null;
    forkBaseline = rootForkBaseline(db, room, parentReplyKey);
    node = JSON.parse(source.node);
    legacy = node ? null : generationHead(db, room, source.request, node).legacy;
  }
  const epoch = currentEpoch(db, room);
  const forkRequest=parentReplyKey && binding(db,room,parentReplyKey)?.request;
  const parentBeat=forkRequest ? generationHead(db,room,forkRequest,node).parent_beat :
    node?.kind==='ai-reply' && resume?.nodeId===node.id
      ? (Number.isSafeInteger(caseBeat) ? Math.max(-1,caseBeat) : confirmedBeat(resume,node.id)) : null;
  const verified=verifyCalendar(db,room,node,parentBeat,request,resume);
  db.prepare('INSERT INTO node_pins(avatar,chat,request,node) VALUES(?,?,?,?)')
    .run(...room, requestId, JSON.stringify(node));
  db.prepare('INSERT INTO generation_heads(avatar,chat,request,head,epoch,fork,legacy_save,player_profile,parent_beat) VALUES(?,?,?,?,?,?,?,?,?)')
    .run(...room, requestId, head?.id ?? null, epoch, parentReplyKey ?? null, legacy ? JSON.stringify(legacy) : null,profileId,parentBeat ?? null);
  return {node,headId:head?.id ?? null,epoch,...reviewSupport,...verified,...preparedProfile(db,room,profileId),
    ...(forkBaseline !== undefined ? {baseline: forkBaseline} : {})};
}

function generationHead(db, room, requestId, node) {
  const meta = db.prepare('SELECT head,epoch,fork,legacy_save,player_profile,parent_beat FROM generation_heads WHERE avatar=? AND chat=? AND request=?')
    .get(...room, requestId);
  // Requests prepared before AI playback only stored the parent and had no epoch receipt.
  return meta ? {...meta,legacy:meta.legacy_save ? JSON.parse(meta.legacy_save) : null} :
    {head:node?.id ?? null,epoch:0,legacy:null};
}

function bind(db, room, {requestId, replyKey}) {
  id(requestId); id(replyKey);
  const pin = db.prepare('SELECT node FROM node_pins WHERE avatar=? AND chat=? AND request=?').get(...room, requestId);
  if (!pin) throw fail(404, 'Generation was not prepared in this chat');
  const node = JSON.parse(pin.node);
  const prior = db.prepare('SELECT request FROM node_replies WHERE avatar=? AND chat=? AND reply=?').get(...room, replyKey);
  if (prior && prior.request !== requestId) throw fail(409, 'Reply already belongs to another generation');
  if (!prior) db.prepare('INSERT INTO node_replies(avatar,chat,reply,request) VALUES(?,?,?,?)').run(...room,replyKey,requestId);
  return {replyKey,node:prior ? bound(db, room, replyKey) : node};
}

function binding(db, room, replyKey) {
  return db.prepare(`SELECT p.node,r.request FROM node_replies r JOIN node_pins p
    USING(avatar,chat,request) WHERE r.avatar=? AND r.chat=? AND r.reply=?`).get(...room,id(replyKey));
}
const floorNode = (replyKey,parentId) => ({id:replyKey,kind:'ai-reply',parentId});
function bound(db, room, replyKey) {
  const floor = db.prepare('SELECT parent FROM ai_floors WHERE avatar=? AND chat=? AND reply=?').get(...room,id(replyKey));
  if (floor) return floorNode(replyKey,floor.parent);
  const row = binding(db, room, replyKey);
  return row ? JSON.parse(row.node) : null;
}

function lookup(db, room, {replyKeys}) {
  if (!Array.isArray(replyKeys) || replyKeys.length > 512) throw fail(400, 'Invalid reply keys');
  const bindings = Object.create(null);
  for (const key of replyKeys) {
    const node = bound(db, room, key);
    if (node) bindings[key] = node;
  }
  return {bindings};
}

function savedQuestioningFlow(save) {
  return save?.run?.flow ?? (save?.path === questioningPath ? {path:questioningPath,vars:{playerRoute:true}} : undefined);
}

// Older replies can recover their canon inventory and missing introductions from their own parent chain.
function recoverRoster(db,room,save) {
  if (!save?.aiFloor) return save;
  const needsBook = save.aiBook == null;
  const needsHandbook = !save.handbookRevision && (!save.aiBook?.Map || !save.aiBook?.Rule || !save.aiBook?.Note);
  const needsRoster = !(save.rosterRevision >= rosterRevision) &&
    !PrisonModel.ids.every(id=>save.aiDossier?.prisoners?.[id]?.profile_version > 0);
  if (!needsBook && !needsRoster && !needsHandbook) return save;
  let origin = save, greeting, book;
  const visited = new Set();
  while (origin?.aiFloor) {
    book ??= origin.aiBook;
    if (!needsRoster && !needsHandbook && book != null) break;
    if (!identifier.test(origin.nodeId) || visited.has(origin.nodeId)) break;
    visited.add(origin.nodeId);
    if (origin.aiFloor.parentNodeId) {
      origin = item(db,room,'node.'+origin.aiFloor.parentNodeId)?.save;
    } else {
      const row = binding(db,room,origin.nodeId);
      if (!row) break;
      const legacy = generationHead(db,room,row.request,JSON.parse(row.node)).legacy;
      if (!legacy && origin.aiFloor.baseline?.questioningGreeting === true) greeting = origin.aiFloor;
      origin = legacy;
    }
  }
  if (needsBook) save = {...save,aiBook:book ?? origin?.run?.trial?.book ?? {}};
  if (origin?.aiFloor) return save;
  if (!greeting && !atLoungeQuestioning(savedQuestioningFlow(origin))) return save;
  if (needsHandbook && !origin?.run?.flow?.vars?.hasWitchBook)
    save={...save,handbookRevision:1,aiBook:loungeHandbook(save.aiBook)};
  if (!needsRoster) return save;
  const dossier = readDossier(save.aiDossier);
  registerQuestioningRoster(dossier,origin?.run?.trial?.book?.Profile);
  if (greeting) rememberGreetingPlayer(dossier,greeting);
  return {...save,rosterRevision,aiDossier:dossier};
}

function recoverOuting(db,room,save) {
  if(!save?.aiFloor?.playerTurn || !/advice/iu.test(save.aiFloor.playerTurn.text))return save;
  return recoverBookedOuting(save,item(db,room,'outing.'+save.nodeId));
}

// The child's opening is authoritative for every field except earned linked
// credit. Replay only through the confirmed parent beat, never through EOF.
// Compare to the actual old outcome before carrying a change across a join.
function carryRelationshipCredit(child,original,projected,beat){
  const before=reachedCaseState(original,beat).dossier.prisoners;
  const after=reachedCaseState(projected,beat).dossier.prisoners;
  const people={...child.aiDossier.prisoners};
  for(const [id,p] of Object.entries(after)){
    const raw=before[id],stored=people[id];
    if(!p.relationshipTransfer || !stored || !raw || stored.trust!==raw.trust ||
       stored.affection!==raw.affection || !sameSnapshot(stored.relationshipTransfer,raw.relationshipTransfer))continue;
    const next={...stored,trust:p.trust,affection:p.affection,affection_known:p.affection_known,
      relationshipTransfer:p.relationshipTransfer};
    if(sameSnapshot(stored.recent_changes,raw.recent_changes))next.recent_changes=p.recent_changes;
    people[id]=next;
  }
  return {...child.aiDossier,prisoners:people};
}

// Pre-transfer saves are immutable. Rebuild the missing ledger in memory from
// the actual pinned branch. New replies already include it in their opening.
function recoverRelationships(db,room,save){
  const chain=[],seen=new Set();
  let cursor=save;
  while(cursor?.eventVersion===1 && cursor.aiFloor?.baseline?.socialVersion===1 &&
        cursor.aiDossier?.prisoners && cursor.aiCaseProgress && !cursor.relationshipHistoryVersion &&
        identifier.test(cursor.nodeId) && !seen.has(cursor.nodeId)){
    const receipt=binding(db,room,cursor.nodeId);
    if(!receipt)break;
    const parent=JSON.parse(receipt.node),through=generationHead(db,room,receipt.request,parent).parent_beat;
    if((parent?.id??null)!==cursor.aiFloor.parentNodeId)break;
    seen.add(cursor.nodeId);
    chain.push({save:cursor,through});
    if(parent?.kind!=='ai-reply' || !identifier.test(parent.id) || !Number.isSafeInteger(through) || through<0)break;
    const record=item(db,room,'node.'+parent.id);
    if(record?.save?.nodeId!==parent.id || !sameSnapshot(record.node,parent))break;
    cursor=record.save;
  }
  let original,projected;
  for(const {save:child,through} of chain.reverse()){
    const aiDossier=projected ? carryRelationshipCredit(child,original,projected,through) : child.aiDossier;
    projected={...child,relationshipHistoryVersion:1,aiDossier};
    original=child;
  }
  return projected || save;
}

// Rebuild missing route facts on a detached projection. Immutable recovery nodes
// and the user's JSONL retain the exact prose and the original branch ancestry.
export function recoverAiFloor(db,room,saved){
  return recoverRelationships(db,room,recoverStageFloor(db,room,saved));
}

function recoverStageFloor(db,room,saved){
  const save=recoverOuting(db,room,recoverRoster(db,room,saved));
  if(save?.eventVersion===1 && save.aiFloor?.baseline?.originalCue)
    return projectBondGrowth(save,item(db,room,'growth.'+save.nodeId));
  if(!save?.aiFloor || save.eventVersion || !save.aiCaseProgress ||
     save.aiCaseProgress.chapter!=='Act01_Chapter01' || save.aiCaseProgress.done.length ||
     save.aiDossier?.globals?.calendarVersion===1)return save;
  let current=save;
  const chain=[],visited=new Set();
  while(current?.aiFloor && chain.length<32){
    const parent=current.aiFloor.parentNodeId;
    if(!parent || visited.has(parent) || !identifier.test(parent))break;
    visited.add(parent);
    const receipt=binding(db,room,current.nodeId);
    const through=receipt && generationHead(db,room,receipt.request).parent_beat;
    const origin=item(db,room,'node.'+parent)?.save;
    if(!origin?.aiFloor || origin.eventVersion)break;
    // Old recordings predate beat receipts. Only a later, witnessed promise
    // can corroborate a disclosure from such an ancestor.
    if(through==null && origin.aiCaseProgress)break;
    chain.push({origin,through});
    current=origin;
  }
  let state={progress:save.aiCaseProgress,book:save.aiBook||{},dossier:startCalendar(readDossier(save.aiDossier))};
  let request=false;
  for(const {origin,through} of chain.reverse()){
    const floor=origin.aiFloor;
    if(!/蕾雅|围墙/.test(floor.play || floor.text))continue;
    const {lines}=compileAiFloor(floor,origin.nodeId);
    const end=through??lines.length-1;
    for(let i=0;i<=end && i<lines.length;i++){
      const line=lines[i];
      if(through==null && !(line.speaker==='莲见蕾雅' && /病房|病床|医院/.test(line.text)))continue;
      state=narrativeStep(state,line);
    }
    if(origin.nodeId===save.aiFloor.parentNodeId && end>=lines.length-1){
      const instructions=/<advice>([\s\S]*?)<\/advice>/iu.exec(floor.text)?.[1];
      // The 2.22 director removed advice when pinning a reply. For those
      // completed old branches require both the reader's explicit follow-up
      // and the visible sixth-day reunion, never an unplayed future summary.
      request=instructions ? /快进到.{0,20}案件/.test(instructions) :
        state.dossier.globals.wallSeen && /第[六6]天清晨[^\n]*诺亚/u.test(save.aiFloor.play||'');
    }
  }
  if(!state.dossier.globals.leiaPromise)return save;
  const legacyJump=request && /advice|快进到/u.test(save.aiFloor.playerTurn?.text||'') &&
    /第[六6]天/.test(save.aiFloor.play||'') && /热气球/u.test(save.aiFloor.play||'');
  // Only migrate a complete set of this reply's stat receipts. Older types
  // without a reversible before-value stay intact rather than being replayed.
  const prefix='ai/'+save.nodeId+'/';
  const player=state.dossier.player;
  const gains=player.recent_stat_changes.filter(row=>row.nodeId===save.nodeId);
  const timed=gains.length>0 && gains.length===state.dossier.applied_events.filter(k=>k.startsWith(prefix)).length &&
    gains.every(row=>player.stats[row.stat]===row.after);
  if(timed){
    for(const row of gains)player.stats[row.stat]=row.before;
    player.recent_stat_changes=player.recent_stat_changes.filter(row=>row.nodeId!==save.nodeId);
    state.dossier.applied_events=state.dossier.applied_events.filter(k=>!k.startsWith(prefix));
  }
  return {...save,aiDossier:state.dossier,aiBook:state.book,aiCaseProgress:state.progress,
    ...(timed && {eventVersion:1}),...(legacyJump && {legacyJump})};
}

function snapshot(db, room, node) {
  const record = item(db, room, 'node.' + node.id);
  if (!record || !sameSnapshot(record.node, node)) throw fail(422, 'Recovery snapshot is unavailable');
  return recoverAiFloor(db,room,record.save);
}

function versions(db, room) {
  const rev = db.prepare('SELECT revision FROM rooms WHERE avatar=? AND chat=?').get(...room);
  return {revision:rev?.revision ?? 0,epoch:currentEpoch(db,room)};
}

function nextRevision(db,room) {
  return db.prepare(`INSERT INTO rooms(avatar,chat,revision) VALUES(?,?,1)
    ON CONFLICT(avatar,chat) DO UPDATE SET revision=revision+1 RETURNING revision`).get(...room).revision;
}

function activate(db, room, node, save) {
  const del = db.prepare('DELETE FROM items WHERE avatar=? AND chat=? AND key=?');
  if (save) put(db, room, 'resume', save);
  else del.run(...room, 'resume');
  if (node) put(db, room, 'currentNode', node);
  else del.run(...room, 'currentNode');
  const revision = nextRevision(db,room);
  const {epoch} = db.prepare(`INSERT INTO rewind_epochs(avatar,chat,epoch) VALUES(?,?,1)
    ON CONFLICT(avatar,chat) DO UPDATE SET epoch=epoch+1 RETURNING epoch`).get(...room);
  return {revision,epoch};
}

function headId(db, room) {
  return item(db, room, 'currentNode')?.id ?? null;
}

function checkExpected(expected) {
  if (expected !== undefined && expected !== null) id(expected);
}

function restore(db, room, {replyKey,expectedNodeId,slotRevision}) {
  checkExpected(expectedNodeId);
  if (expectedNodeId !== undefined && headId(db,room)!==expectedNodeId) throw fail(409,'Active node changed');
  const node = bound(db, room, replyKey);
  if (!node) throw fail(404, 'Reply has no recovery node');
  let save = snapshot(db, room, node);
  if (node.kind === 'ai-reply' && save?.aiFloor) {
    // Read the bookmark and activate its take in the same transaction.
    if (slotRevision!==undefined) {
      const slot=item(db,room,'slot.'+id(slotRevision));
      if (slot?.nodeId!==node.id) throw fail(409,'The selected slot changed');
      save={...save,aiBeat:slot.aiBeat,aiDialogueVersion:slot.aiDialogueVersion};
    }
    const row = binding(db, room, replyKey);
    const meta = row && generationHead(db, room, row.request, JSON.parse(row.node));
    const forkBaseline = meta?.fork ? rootForkBaseline(db, room, meta.fork) : undefined;
    if (forkBaseline !== undefined && !sameSnapshot(save.aiFloor.baseline, forkBaseline)) {
      save = {...save, aiFloor: {...save.aiFloor, baseline: forkBaseline}};
    }
  }
  return {replyKey,node,...activate(db,room,node,save)};
}

function floorContent(body,parentId) {
  const {text,play='',baseline} = body;
  if (typeof text!=='string' || !text.trim() || typeof play!=='string') throw fail(400,'Invalid floor text or direction');
  if (byteLength(text)>131072 || byteLength(play)>131072) throw fail(413,'Floor content exceeds 128 KiB');
  if (baseline !== undefined && (!baseline || typeof baseline!=='object' || Array.isArray(baseline) ||
    byteLength(JSON.stringify(baseline))>16*1024)) throw fail(400,'Invalid floor baseline');
  return {text,play,parentNodeId:parentId,...(baseline === undefined ? {} : {baseline})};
}

function playerTurnData(turn) {
  if (!turn || typeof turn!=='object' || typeof turn.name!=='string' || !turn.name.trim() ||
      turn.name.length>256 || typeof turn.text!=='string' || !turn.text.trim()) throw fail(400,'Invalid player turn');
  if (byteLength(turn.text)>131072) throw fail(413,'Player text exceeds 128 KiB');
  return {name:turn.name,text:turn.text};
}

function commit(db, room, body) {
  const {requestId,replyKey,activate:select=true,expectedNodeId} = body;
  id(requestId); id(replyKey); checkExpected(expectedNodeId);
  if (typeof select!=='boolean') throw fail(400,'Invalid activation');
  const pin = db.prepare('SELECT node FROM node_pins WHERE avatar=? AND chat=? AND request=?').get(...room,requestId);
  if (!pin) throw fail(404,'Generation was not prepared in this chat');
  const parent = JSON.parse(pin.node), floor = floorContent(body,parent?.id ?? null);
  const node = floorNode(replyKey,floor.parentNodeId);
  const meta = generationHead(db,room,requestId,parent);
  // A swipe/edit replays the original input, identity, and shared opening baseline,
  // including when the player watched another beat or changed persona in the meantime.
  const originalSave=meta.fork && recoverOuting(db,room,item(db,room,'node.'+meta.fork)?.save);
  const originalFloor=originalSave?.aiFloor;
  if(body.repairOf!==undefined){
    // Copy the immutable original here. A manual review cannot also edit a
    // line, change a face or supply a new player turn.
    if(select||!body.variableReview||!originalFloor||meta.fork!==body.repairOf||meta.fork!==expectedNodeId||
       meta.head!==meta.fork||headId(db,room)!==expectedNodeId||floor.text!==originalFloor.text||
       body.playerTurn!==undefined||body.playerProfileId!==undefined||body.play!==undefined||body.baseline!==undefined)
      throw fail(409,'The original reply changed before review');
    floor.play=originalFloor.play||'';
  }
  const originalTurn=originalFloor?.playerTurn;
  const forkBaseline=meta.fork ? rootForkBaseline(db,room,meta.fork) : undefined;
  if (forkBaseline !== undefined) floor.baseline = forkBaseline;
  if(body.playerProfileId!=null) id(body.playerProfileId);
  const profileId=meta.player_profile ?? (!meta.fork ? body.playerProfileId : null);
  if(profileId) floor.playerProfileId=profileId;
  if(body.playerTurn!==undefined) floor.playerTurn=playerTurnData(body.playerTurn);
  if(originalTurn && (!floor.playerTurn || originalTurn.text===floor.playerTurn.text)) floor.playerTurn=originalTurn;
  const playerName=profileId ? item(db,room,'player.'+profileId)?.name : undefined;
  if(floor.playerTurn && typeof playerName==='string' && playerName.trim()) floor.playerTurn.name=playerName;
  if(body.variableReview!==undefined){
    const verified=verifiedReview(body.variableReview,floor);
    if(!verified)throw fail(422,'Variable review does not match this reply');
    floor.variableReview=verified;
  }else if(originalFloor?.variableReview && meta.fork===body.extendReviewOf &&
    floor.text.startsWith(originalFloor.text)&&sameSnapshot(floor.playerTurn,originalFloor.playerTurn)){
    // A continuation must not forget a decision or re-send the old scene.
    // Recheck the original numbered quotes against the combined text.
    const previous=verifiedReview(originalFloor.variableReview,floor);
    if(previous)floor.variableReview=previous;
  }
  const head = headId(db,room), before = versions(db,room);
  const previous = binding(db,room,replyKey);
  if (previous && previous.request !== requestId) throw fail(409,'Reply belongs to another generation');
  const key = 'node.' + replyKey;
  const prior = item(db,room,key);
  if (prior) {
    if (!previous || !sameSnapshot(node,prior.node) || !sameSnapshot(floor,prior.save?.aiFloor))
      throw fail(409,'Reply content changed; a new reply version is required');
    return {replyKey,node,active:head===node.id,...before};
  }
  const base = parent ? snapshot(db,room,parent) : recoverAiFloor(db,room,meta.legacy);
  const questioningGreeting = !base && floor.baseline?.questioningGreeting === true;
  const reached=base?.aiFloor ? reachedCaseState(base,meta.parent_beat ?? -1) : nativeCaseHandoff(base,floor.baseline);
  if(requestsJump(floor))verifyJump(reached,floor);
  if(floor.variableReview){
    const {chapter,day,period}=floor.variableReview;
    const start=calendarCheckpoint(reached);
    if(requestsJump(floor)||!start||start.chapter!==chapter||start.day!==day||start.period!==period||
       start.ap!==1||start.pending||start.phase&&start.phase!=='free'||
       start.done.some(k=>!k.startsWith('book.')&&!['rescue','expired'].includes(k)))
      throw fail(412,'Variable review is not at this opening');
  }
  const scoped=floor.baseline?.investigationVersion===3;
  const sweep=scoped && investigationPlan(reached,floor.playerTurn?.text,floor.baseline.mapWaiting===true);
  if(scoped && (sweep?.mode!==floor.baseline.investigationMode ||
    sweep?.mode==='skip' && (floor.play || floor.text!==sweep.summary)))
    throw fail(412,'The investigation does not match the confirmed branch');
  const grant=questioningGreeting || (!base?.aiFloor && atLoungeQuestioning(savedQuestioningFlow(base)) && !base?.run?.flow?.vars?.hasWitchBook);
  // New male greetings opt in once. Recompiling a historical recording, loading a
  // bookmark or forging a model tag must never retrofit the clock.
  const begin=grant && floor.baseline?.firstChapterStart===true && !base?.aiFloor;
  // A continuation can only retain a decision from its unchanged original
  // script. Keep the end offset through successive appends, never a new time.
  const soloAdvEnd=body.extendReviewOf && meta.fork===body.extendReviewOf && originalSave?.soloAdvVersion===body.soloAdvVersion && originalFloor &&
    floor.text.startsWith(originalFloor.text) && sameSnapshot(floor.playerTurn,originalFloor.playerTurn) &&
    (originalSave.soloAdvEnd || originalFloor.text.length);
  const writerProgressEnd=body.extendReviewOf && meta.fork===body.extendReviewOf && originalSave?.writerProgressVersion===1 &&
    body.writerProgressVersion===1 && originalFloor &&
    floor.text.startsWith(originalFloor.text) && sameSnapshot(floor.playerTurn,originalFloor.playerTurn) &&
    (originalSave.writerProgressEnd || originalFloor.text.length);
  const save = {format:2,mode:'stage',nodeId:replyKey,aiFloor:floor,aiBeat:0,rosterRevision,eventVersion:1,handbookRevision:2,memoryVersion:2,
    // Time cues are immutable per take. Old bookmarks still run the old clock.
    storyTimeVersion,
    // The connection belongs to the individual take, not its shared swipe
    // opening. A deputy failure must never switch on writer-only settlement.
    ...([1,2].includes(body.soloAdvVersion) && !body.repairOf && !floor.variableReview && (!body.extendReviewOf || soloAdvEnd) &&
      floor.play===floor.text && floor.baseline?.reviewSlot===1 && floor.baseline.advVersion===1 &&
      {soloAdvVersion:body.soloAdvVersion,...(soloAdvEnd && {soloAdvEnd})}),
    // Unified writer daily progress (single-API and dual-API; deputy review still
    // takes priority on the same floor when verified, falling back here on failure).
    ...(body.repairOf
      ? (originalSave?.writerProgressVersion===1 && {writerProgressVersion:1,...(originalSave.writerProgressEnd && {writerProgressEnd:originalSave.writerProgressEnd})})
      : (body.writerProgressVersion===1 && (!body.extendReviewOf || writerProgressEnd) &&
          (floor.baseline?.caseMode==='日常' || floor.baseline?.firstChapterStart===true) && !requestsJump(floor) && !floor.baseline.originalCue &&
          {writerProgressVersion:1,...(writerProgressEnd && {writerProgressEnd})})),
    // Only a new submitted map turn opts in. Manual variable fixes keep the
    // original take's billing rule so their preview matches the saved result.
    ...(floor.playerTurn?.text.includes('【导演指令：放风/') &&
      (!body.repairOf||originalSave?.mapActionVersion===1) && {mapActionVersion:1}),
    // An older client still promises single-target free input. Pin that layout.
    ...(reached.progress?.done?.includes('investigate') && {investigationRevision:scoped?3:2}),
    ...(sweep?.mode==='skip' && {aiBeat:1,aiDialogueVersion:1}),
    // A new take inherits the opening, never the old take's status fallback.
    // Store this on the immutable reply, outside the shared swipe baseline.
    // Preserve signed protagonist lines even if the writer paraphrased the
    // submitted turn. Older bookmarks count only the lines retained then.
    ...(floor.playerTurn && {writerDialogue:true}),
    // New takes can contain multiple independent writer receipts. Preserve
    // historical settlement on replays, including the prior empty-first behavior.
    ...(floor.baseline?.socialVersion===1 && {storyEventOnly:true,storyEventVersion:2,relationshipHistoryVersion:1}),
    ...(floor.baseline?.socialVersion===1 && floor.baseline.relationshipVersion===1 && {relationshipVersion:1}),
    ...(reached.progress?.story?.phase==='Adv08' && reached.dossier?.globals?.day===1 &&
      dinnerThenRest(floor.playerTurn?.text) && {dinnerThenRest:true}),
    ...((reached.progress?.story?.dailyVersion===1 || ['Adv05','Adv06','Adv07','Adv08','free'].includes(reached.progress?.story?.phase)) && floor.baseline?.caseMode==='日常' &&
      floor.baseline.socialVersion===1 && !requestsJump(floor) && !floor.baseline.originalCue &&
      floor.playerTurn?.text && !floor.playerTurn.text.includes('【导演指令') && {dailyDialogue:true,mixedDialogue:true}),
    aiCaseProgress:begin?beginFirstChapter(reached.progress,floor.baseline.chapterContext):reached.progress,
    aiBook:grant ? loungeHandbook(reached.book) : reached.book,
    aiDossier:settleAiFloorDossier(floor,reached.dossier,replyKey,savedQuestioningFlow(base),playerName,
      {questioningGreeting,bookProfiles:base?.run?.trial?.book?.Profile,openingOnly:true})};
  // Upgrade only a newly committed first-day take. Replaying an existing
  // floor or continuing an already open free-time slot keeps its old clock.
  const story=save.aiCaseProgress?.story;
  if(save.aiCaseProgress?.chapter==='Act01_Chapter01' && /^Adv0[5-8]$/u.test(story?.phase) &&
     (begin || save.aiDossier?.globals?.calendarVersion===1 && save.aiDossier.globals.day===1) &&
     floor.baseline?.socialVersion===1 && !requestsJump(floor))
    save.aiCaseProgress={...save.aiCaseProgress,story:{...story,dailyVersion:1}};
  if(begin && save.aiCaseProgress.story){
    save.aiDossier.globals.period='午后';
    save.aiDossier.globals.ap=0;
  }
  // Derive effective history projection once from the unified adjudication when
  // writerProgressVersion===1, so rejected/overshot future prose never enters
  // next-floor writer memory or World Info scans while raw reply stays intact.
  let effectiveHistory;
  if(save.writerProgressVersion===1){
    const adjudicated=compileAiFloor(floor,replyKey,{caseOpening:caseOpeningForSave(save)});
    if(adjudicated.effectiveHistory!==undefined){
      effectiveHistory=adjudicated.effectiveHistory;
      save.effectiveHistory=effectiveHistory;
    }
  }
  if (!previous) bind(db,room,{requestId,replyKey});
  put(db,room,key,{node,save});
  db.prepare('INSERT INTO ai_floors(avatar,chat,reply,parent) VALUES(?,?,?,?)').run(...room,replyKey,node.parentId);
  // A late result can still be played from its own floor; it must not turn back
  // the reader's stage after a different message, tab, or rewind took ownership.
  const selected = select && head===meta.head && before.epoch===meta.epoch &&
    (expectedNodeId===undefined || head===expectedNodeId);
  const advanced = selected && !meta.fork && parent?.kind==='ai-reply' &&
    (meta.parent_beat ?? -1)<confirmedBeat(item(db,room,'resume'),parent.id);
  const active = selected && !advanced;
  return {replyKey,node,active,...(effectiveHistory!==undefined && {effectiveHistory}),...(advanced && {advanced:true}),...(active ? activate(db,room,node,save) :
    {epoch:before.epoch,revision:nextRevision(db,room)})};
}

function rewind(db, room, {replyKey,expectedNodeId}) {
  id(replyKey); checkExpected(expectedNodeId);
  const current = item(db,room,'currentNode');
  if (expectedNodeId===undefined) throw fail(400,'Rewind requires the observed active node');
  if ((current?.id ?? null)!==expectedNodeId) throw fail(409,'Active node changed');
  const original = binding(db,room,replyKey), floor = bound(db,room,replyKey);
  if (!original || floor?.kind!=='ai-reply') throw fail(404,'Unknown AI reply');
  let ancestor = current;
  while (ancestor?.kind==='ai-reply') {
    if (ancestor.id===replyKey) {
      const parent = JSON.parse(original.node);
      const meta=generationHead(db,room,original.request,parent);
      let base = parent ? snapshot(db,room,parent) : meta.legacy;
      if(base?.aiCaseProgress && meta.parent_beat>=0 && meta.parent_beat!=null)
        base={...base,aiBeat:meta.parent_beat,aiDialogueVersion:1};
      return {replyKey,node:parent,changed:true,...activate(db,room,parent,base)};
    }
    ancestor = ancestor.parentId ? bound(db,room,ancestor.parentId) : null;
  }
  return {replyKey,node:current,changed:false,...versions(db,room)};
}

export const nodeOperations = {prepare,bind,lookup,restore,commit,rewind};
