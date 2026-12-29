// Additive, immutable caseState snapshots for the first-chapter prototype.
// Keep the hidden chapter rules outside saved progress and the MVU projection.
import {courtStatus} from './manosaba-case-events.js';

export function trialLedger(state) {
  const {chapter,trialLedger:stored}=state.progress;
  if(stored && (stored.version!==1 || stored.chapter!==chapter)) throw Error('案件记录与当前章节不符。');
  return stored || {version:1,chapter,issue:null,testimonies:[],facts:{},accusation:null};
}

export function activeTrial(state,rules) {
  return state?.progress?.chapter===rules.chapter && !state.progress.divergent &&
    !state.progress.done.includes('confession') && courtStatus(state).open &&
    !trialLedger(state).accusation;
}

function write(state,ledger) {
  return {...state,progress:{...state.progress,trialLedger:ledger}};
}

export function trialSummary(state) {
  const ledger=trialLedger(state);
  return {current_issue:ledger.issue,confirmed_facts:Object.keys(ledger.facts)};
}

// A beat is a source position, not an instruction parsed from player text.
// Only the caller's authenticated debate, testimony, or correction events qualify.
export function recordTestimony(state,{nodeId,beat,issue,speaker,text,kind,corrects=null,source=null}) {
  const ledger=trialLedger(state),rows=ledger.testimonies;
  if(!['debate','testify','revise'].includes(kind) || typeof text!=='string' ||
    !text.trim() || text.length>380 || !issue || !speaker || !nodeId || !Number.isSafeInteger(beat) || beat<0 ||
    text.replace(/[\p{P}\p{Z}\s哈啊诶嗯哦欸唔呀呃哎]/gu,'').length<3 ||
    rows.some(r=>r.nodeId===nodeId && r.beat===beat && r.speaker===speaker))return state;
  const prior=rows.find(row=>row.id===corrects);
  if(kind==='revise') {
    if(!prior || prior.speaker!==speaker || prior.issue!==issue || prior.text===text ||
        rows.some(row=>row.corrects===prior.id))return state;
  }else if(corrects || rows.some(row=>row.issue===issue && row.speaker===speaker && row.text===text))return state;
  const number=prior?.number ?? rows.filter(row=>!row.corrects).length+1;
  const revision=(prior?.revision ?? 0)+1;
  if(number>25 || revision>9)return state;
  const id='S'+String(number).padStart(2,'0')+'v'+revision;
  const row={id,number,revision,corrects,issue,kind,speaker,text,nodeId,beat,source};
  return write(state,{...ledger,issue,testimonies:[...rows,row]});
}

// A statement is never replaced retroactively. Each accepted finding stores
// the exact statement version and clue versions from the successful turn.
export function recordFinding(state,decision,at) {
  const ledger=trialLedger(state);
  if(!decision || !decision.accepted || !at.nodeId || !Number.isSafeInteger(at.beat) || at.beat<0)return state;
  const proof={...at,target:decision.target,refs:decision.refs.map(id=>({id,version:state.book.Clue?.[id] ?? null}))};
  if(decision.result==='sufficient' && !ledger.accusation)
    return write(state,{...ledger,accusation:{...proof,person:decision.person}});
  if(decision.result!=='refuted' || !decision.fact || Object.hasOwn(ledger.facts,decision.fact))return state;
  return write(state,{...ledger,facts:{...ledger.facts,[decision.fact]:proof}});
}

export function nextTrialIssue(state,rules) {
  if(!activeTrial(state,rules))return null;
  const ledger=trialLedger(state);
  return rules.issues.find(item=>!ledger.facts[item.fact]) ?? null;
}

export function introduceIssue(state,rules,id,at) {
  if(!activeTrial(state,rules))return state;
  const issue=rules.issues.find(row=>row.id===id),ledger=trialLedger(state);
  if(!issue || ledger.facts[issue.fact])return state;
  if(ledger.testimonies.some(row=>row.issue===issue.id && row.source===issue.source))
    return ledger.issue===id ? state : write(state,{...ledger,issue:id});
  return recordTestimony(state,{...at,kind:'debate',speaker:issue.speaker,issue:id,text:issue.quote,source:issue.source});
}
