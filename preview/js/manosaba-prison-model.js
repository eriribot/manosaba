import './manosaba-prison-core.js';
import {settleRelation,settlePairScene,readRelationshipMemory,readRelationshipTransfer} from './manosaba-relations.js';
import {incidentRevisions,participants} from './manosaba-case-routes.js';
import {profileFacts} from './manosaba-bond-choices.js';
import {questioningFollowup} from './manosaba-player-opening.js';

// The experiment loads the same classic script directly from disk. Fixtures live on its page.
export const PrisonModel = globalThis.PrisonModel;
const {ids, createInitialState, act, refresh, log, fateOf, portraitStage} = PrisonModel;
const allIds = [...ids, 'Yuki'];
const score = value => Math.max(0,Math.min(100,value));
const copy = value => structuredClone(value);

export function isPreventedCase(state,caseId) {
  return Object.hasOwn(incidentRevisions,caseId) && Boolean(state?.globals?.prevented_cases?.[caseId]);
}
export function isExpiredCase(state,caseId) {
  return Object.hasOwn(incidentRevisions,caseId) && state?.globals?.expired_cases?.[caseId]===true && !isPreventedCase(state,caseId);
}

function savedRescueProfiles(globals){
  const result={};
  for(const [chapter,revisions] of Object.entries(incidentRevisions)){
    const saved=globals?.prevented_cases?.[chapter];
    if(!saved || !Object.entries(revisions).every(([id,blocked])=>Number.isInteger(saved[id]) &&
      saved[id]>=0 && saved[id]<(blocked[0] || 100)))continue;
    result[chapter]=Object.fromEntries(participants(chapter).map(id=>[id,saved[id]]));
  }
  return result;
}

export function branchCourtCast(state,chapter) {
  if(!chapter)return null;
  const present=new Set();
  for(const id of Object.keys(state?.globals?.prevented_cases || {})){
    if(id.slice(0,5)!==chapter.slice(0,5) || id>chapter || !isPreventedCase(state,id))continue;
    for(const actor of participants(id))present.add(actor);
  }
  if(!present.size)return null;
  const absent=ids.filter(id=>fateOf(state.prisoners[id])!=='alive');
  return {absent,additional:[...present].reverse().filter(id=>!absent.includes(id))};
}

function preventedRevision(state,id,version){
  return Object.keys(state.globals.prevented_cases || {}).find(chapter=>
    incidentRevisions[chapter]?.[id]?.includes(version));
}
// An elapsed opportunity does not prove a fate. Keep the last known profile
// if a later chapter tries to load the original victim/convict page.
function blockedBookRevision(state,id,version){
  return preventedRevision(state,id,version)||Object.keys(state.globals.expired_cases||{}).find(chapter=>
    isExpiredCase(state,chapter)&&incidentRevisions[chapter]?.[id]?.includes(version));
}
const closedFirst=state=>isPreventedCase(state,'Act01_Chapter01')||isExpiredCase(state,'Act01_Chapter01');
function branchProfiles(state,profiles) {
  if(!profiles || !state.globals.prevented_cases&&!state.globals.expired_cases)return profiles;
  let result=profiles;
  for(const [id,version] of Object.entries(profiles)){
    const chapter=blockedBookRevision(state,id,version);
    if(!chapter)continue;
    if(result===profiles)result={...profiles};
    const known=state.prisoners[id]?.profile_version;
    const previous=known && !blockedBookRevision(state,id,known)?known:state.globals.prevented_cases?.[chapter]?.[id];
    if(previous)result[id]=previous;
    else delete result[id];
  }
  return result;
}

export function filterBranchBook(state,book) {
  if(!book || !state?.globals?.prevented_cases&&!state?.globals?.expired_cases)return book;
  const profiles=branchProfiles(state,book.Profile);
  let result=profiles===book.Profile ? book : {...book,Profile:profiles};
  if(closedFirst(state) && book.Clue?.['1-8']>0){
    const clues={...book.Clue};
    delete clues['1-8'];
    result={...result,Clue:clues};
  }
  return result;
}

// Some AI branches left the lounge before the native handbook was issued.
// Keep the compiler's inventory immutable. A recorded zero removes a page.
export function visibleBranchBook({book={},dossier}) {
  const visible=copy(book);
  const profiles=visible.Profile ||= {};
  for(const [id,p] of Object.entries(dossier?.prisoners ?? {})) {
    if(p.unlocked!==false && p.profile_version>0 && !Object.hasOwn(profiles,id))
      profiles[id]=p.profile_version;
  }
  return filterBranchBook(dossier,visible);
}

export function visiblePlayerIdentity(state,nodeId,beat) {
  const g=state?.globals, reveal=g?.identity_reveal;
  if(reveal && reveal.node===nodeId && (!Number.isInteger(beat) || beat<reveal.beat))return '';
  return g?.player_identity || '';
}

function changeFate(p,fate) {
  if (fate==='dead') p.death_portrait_stage ||= portraitStage(p);
  else p.death_portrait_stage = null;
  p.alive = fate!=='dead';
  p.sequestered = fate==='sequestered';
  p.missing = fate==='missing';
}

function setCase(p,record) {
  p.case_record=record;
  p.death_cause=fateOf(p)==='dead' ? record?.text.zh || '' : '';
}

function observeWitchFloor(p,floor) {
  if (floor===p.story_witch_floor) return;
  if (floor<p.story_witch_floor) {
    p.witch_factor=Math.max(0,p.witch_factor-p.story_witch_added);
    p.story_witch_added=0;
  }
  const addition=Math.max(0,floor-p.witch_factor);
  p.witch_factor+=addition;
  p.story_witch_added+=addition;
  p.story_witch_floor=floor;
}

export function legacyAffinity(state,id,value) {
  if (!allIds.includes(id) || !Number.isFinite(value)) return false;
  const p = state.prisoners[id];
  if (fateOf(p)==='dead') return false;
  p.affection = score(value);
  p.affection_known = true;
  // Keep previously earned scores. A historical score alone is not a completed ritual.
  p.gates_cleared = Math.max(p.gates_cleared,p.affection>60 ? 2 : p.affection>30 ? 1 : 0);
  refresh(state);
  return true;
}

const actPath = /^Act(01|02)_Chapter\d+\//;
export function storyPlaythrough(path) {
  const act = actPath.exec(path)?.[1];
  return act ? Number(act) : undefined;
}

export function readDossier(saved,variables={},flow) {
  const state = createInitialState();
  // Older slots can be inside a shared subroutine. Its caller identifies the story act.
  if (flow) {
    const caller = flow.stack?.findLast(frame=>actPath.test(frame.path));
    state.globals.playthrough = storyPlaythrough(flow.path) ?? storyPlaythrough(caller?.path) ?? 1;
  }
  state.version = 1;
  state.applied_events = [];
  state.globals.last_verdict = null;
  const records = saved?.version === 1 ? saved : null;
  const rescue = savedRescueProfiles(records?.globals);
  if(Object.keys(rescue).length)state.globals.prevented_cases=rescue;
  for(const chapter of Object.keys(incidentRevisions)){
    if(!rescue[chapter]&&records?.globals?.expired_cases?.[chapter]===true)
      (state.globals.expired_cases??={})[chapter]=true;
  }
  for (const id of allIds) {
    const p = state.prisoners[id], record = records?.prisoners?.[id];
    Object.assign(p,{sequestered:false,missing:false,profile_version:null,story_witch_floor:0,story_witch_added:0,
      death_portrait_stage:null,death_cause:'',case_record:null,fate_event:false,portrait_progress:0});
    if (record) {
      for (const key of ['affection','trust','bond_overwrite','obsession','witch_factor','story_witch_floor']) {
        if (Number.isFinite(record[key])) p[key] = score(record[key]);
      }
      p.story_witch_added=Number.isFinite(record.story_witch_added)?score(record.story_witch_added):
        Math.min(p.story_witch_floor,p.witch_factor);
      for (const key of ['affection_known','ritual_anchored','alive','sequestered','missing','fate_event','watching_player']) {
        if (typeof record[key]==='boolean') p[key] = record[key];
      }
      p.vigilance=Number.isFinite(record.vigilance)?score(record.vigilance):p.watching_player?60:30;
      p.watching_player=p.vigilance>=60;
      if (Number.isInteger(record.profile_version)) p.profile_version = record.profile_version;
      const prevented=preventedRevision(state,id,p.profile_version);
      if(prevented){
        p.profile_version=rescue[prevented][id] || null;
        if (!p.fate_event) {
          changeFate(p,'alive');
          observeWitchFloor(p,0);
        }
      }
      if (Number.isInteger(record.gates_cleared)) p.gates_cleared = Math.max(0,Math.min(3,record.gates_cleared));
      else if (p.ritual_anchored) p.gates_cleared = 3;
      if (Array.isArray(record.confided_secrets)) p.confided_secrets = record.confided_secrets.filter(s=>typeof s==='string');
      const memory=readRelationshipMemory(record.relationshipMemory);
      if(memory)p.relationshipMemory=memory;
      const transfer=readRelationshipTransfer(record.relationshipTransfer);
      if(transfer)p.relationshipTransfer=transfer;
      if (Array.isArray(record.recent_changes)) p.recent_changes = record.recent_changes.slice(0,4)
        .filter(row=>typeof row?.text==='string' && typeof row.delta==='string' && ['normal','overwrite','jealousy'].includes(row.kind))
        .map(row=>({...row}));
      p.portrait_progress=Number.isInteger(record.portrait_progress) ? Math.max(0,Math.min(2,record.portrait_progress)) :
        p.confided_secrets.length ? Math.min(2,p.gates_cleared) : 0;
      const facts=profileFacts(id,p.profile_version,undefined,record.case_record?.source);
      if (facts && !p.fate_event) {
        changeFate(p,facts.dead?'dead':facts.sequestered?'sequestered':facts.missing?'missing':'alive');
        setCase(p,facts.caseRecord);
      } else {
        changeFate(p,fateOf(p));
        if (fateOf(p)==='dead' && typeof record.death_cause==='string') p.death_cause=record.death_cause;
      }
      if (!p.alive && ['guarded','trust','shy'].includes(record.death_portrait_stage))
        p.death_portrait_stage=record.death_portrait_stage;
    } else {
      legacyAffinity(state,id,variables['affinity_'+id]);
    }
  }
  if (records?.globals) {
    const g = records.globals;
    if (typeof g.greeting_player_name === 'string') state.globals.greeting_player_name=g.greeting_player_name;
    if(typeof g.player_identity==='string' && g.player_identity.trim() && typeof g.identity_reveal?.node==='string' &&
        Number.isInteger(g.identity_reveal.beat) && g.identity_reveal.beat>=0) {
      state.globals.player_identity=g.player_identity.trim().slice(0,60);
      state.globals.identity_reveal={node:g.identity_reveal.node,beat:g.identity_reveal.beat};
    }
    if (g.playthrough===1 || g.playthrough===2) state.globals.playthrough = g.playthrough;
    if(allIds.includes(g.companion)) state.globals.companion=g.companion;
    if (Number.isFinite(g.jealousy_tension)) state.globals.jealousy_tension = score(g.jealousy_tension);
    if (Number.isInteger(g.prevented_murders)) state.globals.prevented_murders = Math.max(0,g.prevented_murders);
    if (Number.isInteger(g.yuki_awakened)) state.globals.yuki_awakened = Math.max(0,Math.min(3,g.yuki_awakened));
    if (Number.isInteger(g.day) && g.day>0) state.globals.day = g.day;
    if (typeof g.period==='string' && g.period) state.globals.period = g.period;
    if (g.calendarVersion===1) {
      state.globals.calendarVersion=1;
      if(Number.isInteger(g.outingSeed))state.globals.outingSeed=g.outingSeed>>>0;
      state.globals.ap=g.ap===0?0:1;
      if(typeof g.pendingActivity==='string' && (/^(?:(?:visit|resolve|comfort|trade|honor|stand|vow|mend|confide|support|heal)\.[A-Za-z]+|hour\.(?:Leia|Noah)|read|train|door|explore|window|infirmary|stream|patrol)$/u.test(g.pendingActivity) ||
        g.pendingActivity.startsWith('memory.') && allIds.includes(g.pendingActivity.slice(7))))
        state.globals.pendingActivity=g.pendingActivity;
      for (const key of ['leiaConfided','leiaReframed','leiaPromise','leiaMemory','leiaChildhood','wallSeen'])
        if(g[key]===true)state.globals[key]=true;
    }
    for (const key of ['no_executions','meruru_exposed','ritualKnown']) {
      if (typeof g[key]==='boolean') state.globals[key] = g[key];
    }
    if (['failed','survived'].includes(g.last_verdict)) state.globals.last_verdict = g.last_verdict;
  }
  if (records?.player && typeof records.player === 'object') {
    const src = records.player;
    if (src.stats && typeof src.stats === 'object') {
      for (const def of PrisonModel.playerStats) {
        if (Number.isFinite(src.stats[def.id])) state.player.stats[def.id] = score(src.stats[def.id]);
      }
    }
    if (Array.isArray(src.recent_stat_changes)) {
      state.player.recent_stat_changes = src.recent_stat_changes.slice(0, 8)
        .filter(row => row && PrisonModel.resolveStatId(row.stat) && Number.isFinite(row.delta) && row.delta > 0)
        .map(row => ({
          stat: PrisonModel.resolveStatId(row.stat),
          delta: Math.round(row.delta),
          before: score(Number.isFinite(row.before) ? row.before : 0),
          after: score(Number.isFinite(row.after) ? row.after : 0),
          rankBefore: Math.max(1, Math.min(5, Math.round(row.rankBefore || 1))),
          rankAfter: Math.max(1, Math.min(5, Math.round(row.rankAfter || 1))),
          text: typeof row.text === 'string' ? row.text.slice(0, 120) : '',
          ...(typeof row.nodeId === 'string' && row.nodeId ? { nodeId: row.nodeId } : {})
        }));
    }
    if (typeof src.room === 'string' && src.room.trim()) state.player.room = src.room.trim().slice(0, 60);
    if (typeof src.status_note === 'string') state.player.status_note = src.status_note.trim().slice(0, 140);
  }
  if (Array.isArray(records?.applied_events)) {
    state.applied_events = [...new Set(records.applied_events.filter(key=>typeof key==='string'))];
  }
  refresh(state);
  return state;
}

// The published greeting and the lounge scene are on the same side of Hiro's death.
// Register only the thirteen prisoners. Meeting someone does not settle a relationship or change an explicit fate.
export function registerQuestioningRoster(state,bookProfiles) {
  const profiles = {...bookProfiles}, missing = {};
  for (const id of ids) {
    const prisoner = state.prisoners[id];
    const bookVersion = Number.isInteger(profiles[id]) ? profiles[id] : 0;
    profiles[id] = Math.max(1, bookVersion, prisoner.profile_version || 0);
    if (prisoner.profile_version === profiles[id]) continue;
    if (prisoner.fate_event) {
      if (!prisoner.profile_version) prisoner.profile_version = profiles[id];
    } else missing[id] = profiles[id];
  }
  observeBook(state,missing,profileFacts,{path:questioningFollowup});
  return profiles;
}

// Known profile versions are observations of the current route. The same observation may
// arrive from inventory initialization, an old-save repair and later repeated book updates.
export function observeBook(state,profiles,factsFor,context,complete=false) {
  profiles = branchProfiles(state,profiles);
  let changed = false;
  if (complete) {
    for (const [id,p] of Object.entries(state.prisoners)) {
      if (p.profile_version===null || p.fate_event || profiles?.[id]>0) continue;
      p.profile_version=null;
      observeWitchFloor(p,0);
      changeFate(p,'alive');
      setCase(p,null);
      changed=true;
    }
  }
  for (const [id,version] of Object.entries(profiles || {})) {
    const p = state.prisoners[id];
    if (!allIds.includes(id) || !Number.isInteger(version) || version<=0) continue;
    if (p.profile_version===version && p.fate_event) continue;
    const facts = factsFor(id,version,context,p.profile_version===version ? p.case_record?.source : undefined);
    if (!facts) continue;
    if (p.profile_version===version) {
      if (p.case_record?.source!==facts.caseRecord?.source) setCase(p,facts.caseRecord);
      continue;
    }
    p.profile_version = version;
    p.fate_event=false;
    changeFate(p,facts.dead?'dead':facts.sequestered?'sequestered':facts.missing?'missing':'alive');
    setCase(p,facts.caseRecord);
    if (facts.executed) state.globals.no_executions = false;
    if (facts.meruruExposed) state.globals.meruru_exposed = true;
    const floor = Number.isFinite(facts.witchFloor) ? score(facts.witchFloor) : 0;
    observeWitchFloor(p,floor);
    changed = true;
  }
  if (changed) refresh(state);
  return profiles;
}

// A read beat commits both projections together. The caller can discard them together on a swipe or rewind.
export function applyBranchBookDeltas(dossier,book,deltas) {
  const next = copy(dossier);
  const inventory = copy(filterBranchBook(next,book) || {});
  for (const {category,id,version} of deltas) {
    if (!['Profile','Clue','Map','Note','Rule'].includes(category) || typeof id!=='string' ||
        !/^[A-Za-z0-9_-]+$/.test(id) || ['__proto__','constructor','prototype'].includes(id) ||
        !Number.isInteger(version) || version<0) throw new Error('图鉴变更格式有误。');
    if(category==='Profile' && blockedBookRevision(next,id,version) ||
       category==='Clue' && id==='1-8' && version>0 && closedFirst(next))continue;
    (inventory[category] ||= {})[id] = version;
    if (category!=='Profile') continue;
    if (version>0) observeBook(next,{[id]:version},profileFacts);
    else if (Object.hasOwn(next.prisoners,id)) {
      const p = next.prisoners[id];
      p.profile_version = null;
      observeWitchFloor(p,0);
      if (!p.fate_event) {
        changeFate(p,'alive');
        setCase(p,null);
      }
      refresh(next);
    }
  }
  return {dossier:next,book:inventory};
}

const gates = {secret:'SECRET_30',break:'BREAK_60',ritual:'TRAUMA_85'};
const actions = new Set(['trust','hurt','confidence','distrust','closer','rift','secret','break','ritual','overwrite','comfort','despair','relation',
  'clock','advance','awaken','verdict','prevent','expose','death','execution','revive','witch',
  'confirm_death','sequester','missing','return','watch','stand_down','reveal_identity','stat','player_status']);
const worldActions = new Set(['clock','advance','awaken','verdict','prevent','expose','stat','player_status']);

function applyOne(state,event) {
  const {id,action,options={}} = event || {};
  const g = state.globals, p = state.prisoners[id];
  if (!actions.has(action) || !options || typeof options!=='object') throw new Error('档案事件格式有误。');
  if(action==='reveal_identity'){
    if(g.player_identity || typeof options.identity!=='string' || !options.identity.trim() || options.identity.length>60 ||
      typeof options.node!=='string' || !Number.isInteger(options.beat) || options.beat<0)throw new Error('身份公开记录无效。');
    g.player_identity=options.identity.trim();g.identity_reveal={node:options.node,beat:options.beat};
    return '已记录公开的主角身份。';
  }
  if (options.amount!==undefined && (!Number.isFinite(options.amount) || options.amount<0)) throw new Error('档案数值无效。');
  for (const field of ['witnesses','heardBy']) {
    if (options[field]!==undefined && (!Array.isArray(options[field]) || options[field].some(key=>!allIds.includes(key))))
      throw new Error('目击者编号无效。');
  }
  if (action==='clock' && (typeof options.period!=='string' || !options.period ||
      (options.day!==undefined && !(Number.isInteger(options.day) && options.day>0)))) throw new Error('未知剧情时段。');
  if (action==='awaken' && options.stage!==undefined && ![1,2,3].includes(options.stage)) throw new Error('苏醒阶段无效。');
  if (action==='stat') {
    if (!PrisonModel.resolveStatId(options.stat ?? id)) throw new Error('未知的五维能力。');
    if (options.amount !== undefined && (!Number.isFinite(options.amount) || options.amount < 1 || options.amount > 20))
      throw new Error('五维成长数值无效。');
    return act(state, id, 'stat', options);
  }
  if (action==='player_status') return act(state, id, 'player_status', options);
  if (action==='verdict') {
    if (!['failed','survived'].includes(options.result)) throw new Error('未记录的裁决。');
    g.last_verdict = options.result;
    return '裁决已记入档案。';
  }
  if (action==='prevent') {
    if (options.caseId !== undefined) {
      const chapter=options.caseId;
      if(!Object.hasOwn(incidentRevisions,chapter))throw new Error('当前章节没有可干预案件。');
      if(isPreventedCase(state,chapter)||isExpiredCase(state,chapter))throw new Error('这起案件已经关闭。');
      const savedProfiles={};
      for(const [actor,versions] of Object.entries(incidentRevisions[chapter])){
        const prisoner=state.prisoners[actor],known=prisoner.profile_version || 0;
        if(g.playthrough!==Number(chapter.slice(3,5)) || fateOf(prisoner)!=='alive' || known>=(versions[0] || 100))
          throw new Error('已经越过本案可干预的时点。');
        savedProfiles[actor]=known;
      }
      (g.prevented_cases ||= {})[chapter]=savedProfiles;
    }
    g.prevented_murders++;
    return '已制止一次凶案。';
  }
  if (action==='expose') { g.meruru_exposed = true; return '已揭穿修女伪装。'; }
  if (!worldActions.has(action) && !allIds.includes(id)) throw new Error('未知囚犯档案。');
  if (['death','confirm_death','execution','revive','sequester','missing','return'].includes(action)) {
    if (!p.alive && action!=='revive') throw new Error('死亡已经确认。');
    const fate = ({death:'dead',confirm_death:'dead',execution:'missing',revive:'alive',
      sequester:'sequestered',missing:'missing',return:'alive'})[action];
    changeFate(p,fate);
    setCase(p,null);
    if (fate==='dead' && typeof options.cause==='string') p.death_cause=options.cause.trim();
    p.fate_event=true;
    if (action==='execution') g.no_executions = false;
    refresh(state);
    return '已更新'+p.name+'的生存记录。';
  }
  if (!worldActions.has(action) && (!p.unlocked || fateOf(p)!=='alive')) throw new Error('这份档案当前无法参与事件。');
  if(action==='relation')return settleRelation(state,id,options.kind,PrisonModel);
  if(action==='closer'||action==='rift')return settlePairScene(state,id,action,options,PrisonModel);
  if (Object.hasOwn(gates,action) && p.lock_gate!==gates[action]) throw new Error('此刻没有待突破的心结。');
  if (action==='witch') {
    if (!Number.isFinite(options.amount)) throw new Error('缺少魔女化数值。');
    p.witch_factor = score(options.amount);
    if (options.text) log(p,options.text,'魔女化 '+p.witch_factor+'%','normal');
    return '魔女化进度 '+p.witch_factor+'%。';
  }
  return act(state,id,action,options);
}

export function commitDossierEvent(state,key,events) {
  if (typeof key!=='string' || !key || !Array.isArray(events) || !events.length)
    return {applied:false,message:'缺少档案事件。'};
  if (state.applied_events.includes(key)) return {applied:false,message:'这次事件已记入档案。'};
  const next = copy(state);
  try {
    const messages = events.map(event=>applyOne(next,event));
    next.applied_events.push(key);
    Object.assign(state,next);
    return {applied:true,message:messages.join(' ')};
  } catch (err) {
    return {applied:false,message:err.message};
  }
}
