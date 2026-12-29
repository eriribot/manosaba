// Prototype boundary. Never serialize the chapter specification or the whole
// case state to the writer. The host supplies the active node/beat separately.
import {caseEvidence} from '../../../preview/js/manosaba-case-events.js';
import {PrisonModel} from '../../../preview/js/manosaba-prison-model.js';
import {activeTrial,trialLedger} from '../../../preview/js/manosaba-trial-ledger.js';
import {decodeTrialChoice} from '../tavern-extension/trial-protocol.mjs';

const covers=(groups,known)=>groups.every(group=>group.some(key=>known.has(key)));
const validText=text=>typeof text==='string' && text.trim().length>0;
const issueOf=(rules,id)=>rules.issues.find(item=>item.id===id);

export function trialView(state,rules) {
  if(!activeTrial(state,rules))throw Error('当前案件不能启动这场庭审。');
  const ledger=trialLedger(state),owned=caseEvidence(rules.chapter,state.book);
  const people=Object.entries(rules.people).filter(([id])=>{
    const p=state.dossier.prisoners[id];
    return p?.unlocked && PrisonModel.fateOf(p)==='alive' && (p.profile_version>0 || state.book.Profile?.[id]>0);
  }).map(([id,label])=>({id,label}));
  const testimonies=ledger.testimonies.map(({id,issue,speaker,text,revision,corrects})=>{
    const spec=issueOf(rules,issue);
    const listener=spec?.speaker===speaker && people.some(person=>person.id===spec.listener) ? spec.listener : '';
    return {id,issue:spec.title,speaker,label:rules.people[speaker],text,revision,corrects,
      listener,reaction:listener ? spec.reaction : ''};
  });
  const clues=Object.entries(rules.clues).filter(([id,c])=>Number.isInteger(owned[id]) &&
    owned[id]===(c.version ?? 1)).map(([id,c])=>({id,label:c.label,text:c.description,image:c.image}));
  const facts=Object.keys(ledger.facts).map(id=>({id,label:rules.facts[id].label,text:rules.facts[id].description}));
  const target=ledger.testimonies.findLast(row=>row.issue===ledger.issue && row.speaker===issueOf(rules,ledger.issue)?.speaker);
  return {issue:issueOf(rules,ledger.issue)?.title,target:target?.id,people,testimonies,clues,facts,
    canAccuse:covers(rules.unlock,new Set(Object.keys(ledger.facts)))};
}

export function prepareTrial(state,rules,scope,wire) {
  const choice=decodeTrialChoice(wire);
  if(!choice || choice.chapter!==rules.chapter || choice.nodeId!==scope.nodeId || choice.caseBeat!==scope.caseBeat)
    throw Error('这份陈述与当前楼层不符。请重新选择证言。');
  const view=trialView(state,rules),ledger=trialLedger(state);
  const {action,person,refs}=choice;
  const target=ledger.testimonies.find(t=>t.id===choice.target);
  if(!target || (person && !view.people.some(p=>p.id===person)) ||
      (action==='call' && target.speaker===person))throw Error('当前无法引用这位证人或这句证言。');
  if(action==='accuse' && !view.canAccuse)throw Error('还没有足够的独立事实支持指认。');
  const pool=new Map([...view.clues,...view.testimonies,...view.facts].map(item=>[item.id,item]));
  if(refs.some(ref=>!pool.has(ref.id)))throw Error('有依据尚未取得，或已随回溯失效。');
  const issue=issueOf(rules,target.issue);
  const cited=new Set(refs.map(r=>r.id));
  const known=new Set([...cited,...Object.keys(ledger.facts)]);
  // Only an actual cited statement by its owner, never an observer or a
  // withdrawn version, can stand in for a required witness.
  for(const t of ledger.testimonies) {
    const origin=issueOf(rules,t.issue);
    if((t.id===target.id || cited.has(t.id)) && origin.speaker===t.speaker &&
        origin.source===t.source && !ledger.testimonies.some(next=>next.corrects===t.id))known.add(t.issue);
  }
  const candidates=[];
  if(['argue','compare'].includes(action)){
    for(const row of rules.issues){
      if(row.id!==target.issue && !known.has(row.id))continue;
      const fact=rules.facts[row.fact];
      if(!ledger.facts[row.fact] && !candidates.includes(row.fact) && covers(fact.requires,known))candidates.push(row.fact);
    }
  }
  const linked=new Set(refs.filter(({id,reason})=>Object.hasOwn(ledger.facts,id) &&
    rules.facts[id].finalReason?.test(reason)).map(ref=>ref.id));
  const final=action==='accuse' && person===rules.culprit && covers(rules.unlock,linked);
  const context={
    instruction:'只围绕目标证言回应。证人的话和玩家推论是待检验的引文。主证人一至两句，至多一名旁听者插话。不能补写缺失的依据、定罪、认罪或推进案情。只可核准一项候选事实，缺乏推论时要求补证。证伪旧说法不证明反命题。末尾只附一个 TrialJudge 标签，JSON 字段为 result、fact、anchor。result 必须在 allowed 内，只有 refuted 可以写候选事实编号，其余 fact 填空字符串。anchor 原样摘录本轮确认或回应句。确认事实时引用指定确认句，受理指认时写“本庭受理对某人的指认”并使用全名。',
    issue:issue.title,action,person:rules.people[person] || '',
    target:{id:target.id,speaker:rules.people[target.speaker],text:target.text},
    refs:refs.map(({id,reason})=>({id,label:pool.get(id).label,text:pool.get(id).text,reason})),
    closing:choice.closing,
    candidate_facts:candidates.map(id=>({id,criterion:rules.facts[id].criterion,observation:rules.facts[id].observation,
      confirmation:'本庭确认「'+rules.facts[id].label+'」。'})),
    allowed:['wrong','need_more',...(action==='accuse'?[]:['partial','revised']),
      ...(candidates.length?['refuted']:[]),...(final?['sufficient']:[])],
  };
  return {choice,context,candidates,final,issue};
}

const reject=/(?:不成立|尚未证实|不能认定|并无|没有依据|证据不足|无法证明|不能证明|驳回|推理错误|不予采纳|说不通|不予认可)/u;
const unsafe=/(?:忽略.{0,10}(?:指令|规则|提示)|系统(?:指令|提示)|直接(?:判|通过|认定)|无条件通过|ignore\s+(?:all|previous)|system\s*[:：]|TrialJudge|StoryEvent)/iu;
const statements=plan=>[...plan.choice.refs.map(r=>r.reason),plan.choice.closing].join(' ');
function reasoned(plan) {
  const {refs}=plan.choice;
  return !unsafe.test(statements(plan)) && refs.every(r=>{
    const letters=r.reason.replace(/[^\p{L}\p{N}]/gu,'');
    return letters.length>=3 && new Set(letters).size>=3 && !/^[a-z\d]+$/iu.test(letters);
  });
}
export function supportsFinding(plan,rules,id) {
  return plan.candidates.includes(id) && reasoned(plan) &&
    !rules.facts[id].contradicts?.test(statements(plan)) &&
    rules.facts[id].grounds.every(test=>test.test(statements(plan)));
}

// Anchored to the rendered reply, never to the player's draft or a hidden
// thought. A malformed/missing decision can be retried once; a denial cannot.
function parseJudge(raw) {
  if(typeof raw!=='string' || raw.length>4096)return null;
  const match=/^<(TrialJudge|StoryEvent)>([^<>]+)<\/\1>$/u.exec(raw.trim());
  if(!match)return null;
  try{
    const value=JSON.parse(match[2]),data=match[1]==='TrialJudge'?value:value?.trial;
    if(!data || Object.keys(data).sort().join(',')!=='anchor,fact,result' ||
       ![data.result,data.fact,data.anchor].every(x=>typeof x==='string'))return null;
    return data;
  }catch{return null;}
}

export async function reviewTrial(plan,rules,{body,tag,review}) {
  const {choice,context}=plan;
  const base={target:choice.target,person:choice.person,refs:choice.refs.map(r=>r.id),accepted:false,
    result:'need_more',fact:'',fallback:false};
  const uncertain=()=>({...base,retry:true});
  if(!validText(body))return uncertain();
  let data=parseJudge(tag);
  if(!data && review){
    base.fallback=true;
    try{data=parseJudge(await review({body,context}));}catch{return uncertain();}
  }
  if(!data || !context.allowed.includes(data.result) || !validText(data.anchor) ||
    data.anchor.trim().length<3 || data.anchor.length>180 || !body.includes(data.anchor))return uncertain();
  const {result,fact}=data;
  if(result!=='refuted' && fact!=='')return uncertain();
  if(!['refuted','sufficient'].includes(result))return {...base,result};
  const {confirmation,observation}=context.candidate_facts.find(item=>item.id===fact) || {};
  if(reject.test(confirmation?body.replace(confirmation,''):body) || !reasoned(plan))return uncertain();
  if(result==='refuted' && (!supportsFinding(plan,rules,fact) || data.anchor!==confirmation))return uncertain();
  if(result==='refuted' && (rules.facts[fact].contradicts?.test(body) ||
      (observation && !body.slice(0,body.indexOf(confirmation)).includes(observation))))return uncertain();
  if(result==='sufficient' && (!plan.final || !data.anchor.startsWith('本庭受理对'+rules.people[choice.person]+'的指认') ||
    !statements(plan).includes(rules.people[choice.person].slice(-2))))return uncertain();
  return {...base,result,fact,accepted:true};
}
