import {actorId,actorNames,testimonyTerms,trialCaseClues,trialEvidenceRequest} from './manosaba-ai-protocol.js';

// An old floor can contain plain lines and camera directions but no links.
// Extract short checkable observations, never a verdict, a reply or a jump.
// Score clauses separately: an accusation at the end does not invalidate
// what the witness reported at the beginning of the same line.
const uncertain=/要是|如果|假如|万一|会不会|说不定|可能|难道|我猜|我觉得|该不会|总不能|应该|大概|也许|到底|究竟|哪[个里儿]|谁[能先把]|据说|听说|声称|[?？]/u;
const divider=/[，。！；、,“”「」『』…～!|\n]/u;
const trace=/痕迹|指纹|血迹|脚印|裂痕|破损|坏掉|损坏|卡死|锁住|锁着|推不开|打不开|作响|纹丝不动|已经断|已经坏|沾着/u;
const movement=/赶到|冲到|站在|围了|杵在|待在|跟着|抵达|绕路|回到|离开|跑到|走到|进入|出门|一直在|不在|去[了过]/u;
const observation=/亲眼|看[见到]|听[见到]|闻[见到]|摸到|拧过|撞开|按下|拿到|拿走|收到|发来|发出|写[着明]|附[着带了]|夹着|摆着|放在|塞在|关着|开着|藏在|捡到|读过|瞧见|响[了起]/u;
const when=/(?:[零一二两三四五六七八九十百\d]+[点時时分秒]|[0-2]?\d[:：]\d{2}|清晨|正午|半夜|凌晨|昨晚|早上|之前|之后)/u;

function observations(text,labels) {
  const facts=[];
  for(const part of text.split(divider)) {
    const clause=part.trim().replace(/^(?:但是|不过|可是|而且|当时|其实|然后|还有|明明|那时候)/u,'')
      .replace(/(?:好不好|好吧|[呢呀哇哦啦欸])$/u,'');
    if(uncertain.test(clause) || /证言|矛盾|推理|^(?:所以|既然|就算|即使|先查验|请|那我就)|怎么|(?:时候|上面|下面|[吗么])$|(?:和|与).{1,8}的(?:门锁|照片|手机|证物)$/u.test(clause))continue;
    const label=labels.find(s=>clause.includes(s));
    const detail=clause.match(/从(?:里|外)面(?:被)?(?:反)?锁(?:住|上)?了|(?:破坏|撬动|摩擦|移动)痕迹|(?:伸手)?拧过.{0,4}门把手|根本(?:就)?(?:不在.{1,6}|推不开|打不开)|(?:留在|放在|待在|还在)(?:[一二三]楼)?(?:娱乐室|会客厅|审判庭|地下过道)(?:里)?/u)?.[0];
    const score=(detail?7:trace.test(clause)?5:0)+(movement.test(clause)?3:0)+(observation.test(clause)?3:0)+
      (/原封不动|亲手收|留在/u.test(clause)?6:0)+
      (when.test(clause)?2:0)+(label?3:0);
    if(!score)continue;
    // Keep negation and qualifiers. Do not crop the last 16 characters of
    // a longer claim: that can accidentally reverse its meaning.
    const term=testimonyTerms(text,[label,detail && !/(?:并未|没|并非|不曾)/u.test(clause.slice(0,clause.indexOf(detail)))?detail:null,clause])[0];
    if(term && (term.length>=4 || label))facts.push({term,score});
  }
  return facts.sort((a,b)=>b.score-a.score);
}

function candidate(row,labels) {
  const terms=testimonyTerms(row.text,row.options?.核心词).filter(term=>{
    const part=row.text.split(divider).find(p=>p.includes(term));
    return !uncertain.test(part || term);
  });
  const facts=observations(row.text,labels);
  return {row,terms,facts,score:facts.length ? facts[0].score+(facts[1]?.score||0)/2+(row.options?.核心词?2:0) : 0};
}

function witness(row) {
  const id=row && actorId(row.speaker);
  return id && !['Warden','Jailer'].includes(id) && !row.player && !row.thought &&
    !row.options?.画外 && !row.options?.心声 && !/^[（(]|[|<>]/u.test(row.text) && !trialEvidenceRequest(row.text);
}

// Leave a well-directed floor alone. Guard against a model marking every
// interjection, and recover a sparse or legacy floor from different witnesses.
function fillMissing(entries,firstRound,recap) {
  const marked=entries.filter(e=>e.terms.length);
  const budget=Math.ceil(entries.length/5)+(entries.length>=8?1:0);
  if(entries.length>=8 && marked.length>Math.ceil(entries.length/3)) {
    const priority=e=>(e===recap?100:0)+e.terms.length*4+e.score;
    marked.sort((a,b)=>priority(b)-priority(a));
    for(const e of marked.splice(budget))e.terms=[];
  }
  const speakers=new Set(marked.map(e=>e.row.speaker));
  const waiting=entries.filter(e=>!e.terms.length && (firstRound || !e.row.options?.核心词) && e.score>0)
    .sort((a,b)=>b.score-a.score);
  function mark(e) {
    const best=e.facts.filter(f=>f.score>=3 || f===e.facts[0]).slice(0,2);
    e.terms=testimonyTerms(e.row.text,best.map(f=>f.term));
    speakers.add(e.row.speaker);
    marked.push(e);
  }
  if(recap && !recap.terms.length && recap.facts.length)mark(recap);
  if(marked.length>=Math.ceil(entries.length/6) && (!recap || marked.length>1))return;
  for(const e of waiting) {
    if(marked.length>=budget)break;
    if(!speakers.has(e.row.speaker))mark(e);
  }
  // A single witness may give several independent facts in one round.
  for(const e of waiting) {
    if(marked.length>=budget)break;
    if(!e.terms.length && e.score>=3)mark(e);
  }
}

export function testimonyRows(rows,state,firstRound,rebuttal=false) {
  const labels=Object.entries(trialCaseClues(state.progress.chapter,state.book?.Clue))
    .filter(([,id])=>state.book?.Clue?.[id]>0).map(([label])=>label);
  const lines=rows.filter(r=>r.kind==='speech');
  const entries=lines.filter(row=>witness(row) && (!rebuttal ||
    !/^(?:[嗯啊哦唉哎欸哼呃哈什那咦喂诶呀呜唔…！？，。～?!\s]*)$|^(?:[（(]?(?:低声|耳语|小声|悄声))/u.test(row.text)))
    .map(row=>candidate(row,labels));
  const last=lines.at(-1), tail=entries.at(-1);
  const recap=!rebuttal && tail && last.speaker==='旁白' && /追问|质疑|反驳/u.test(last.text) &&
    /第一轮质证|核对矛盾|发起追问|请(?:玩家)?选择/u.test(last.text) &&
    lines.findLast(r=>r.speaker!=='旁白')===tail.row ? tail : undefined;
  fillMissing(entries,firstRound,recap);
  const replacements=new Map();
  if(rebuttal){
    // Even a deputy's explicit debate marker cannot turn an aside, the
    // host or an interjection into public testimony.
    for(const row of lines)if(row.debate)replacements.set(row,{...row,debate:false});
  }
  for(const {row,terms} of entries) {
    const options={...row.options,核心词:terms.join('／')};
    replacements.set(row,{...row,debate:true,autoDebate:!row.debate,options});
  }
  // A named reaction belongs to the NEXT person. Require the action and
  // their immediate line to agree, so a passing reference cannot steal focus.
  for(let i=1;i<lines.length;i++){
    const intro=lines[i-1], next=lines[i];
    if(intro.speaker!=='旁白' || !replacements.has(next))continue;
    const id=actorId(next.speaker), name=actorNames.get(id);
    if(intro.text.trimStart().startsWith(name) && /点[了头]|皱|握|瞪|攥|抬|低[头眉]|站起|接过话|开口|喊|摇头|摆手|伸手|咬|捏|举起|看向|转过/u.test(intro.text))
      replacements.set(intro,{...intro,reaction:id});
  }
  // Keep the old beat count and the full answer. A legacy instruction card
  // becomes a short quotation with its own link, without a duplicate stop.
  if(recap?.terms.length) {
    const {row,terms}=recap, term=terms.at(-1);
    const clause=row.text.match(/[^，。！？；!?]+[，。！？；!?]*/gu)?.find(p=>p.includes(term));
    const text=row.text.length>40 && clause ? '「'+clause.replace(/[，；]$/u,'')+'」' : row.text;
    const shown=terms.filter(s=>text.includes(s));
    const full=replacements.get(row);
    replacements.set(last,{...full,text,options:{...row.options,核心词:shown.join('／')}});
    full.options.核心词=terms.filter(s=>!shown.includes(s)).join('／');
  }
  let previous;
  return rows.flatMap(row=>{
    if(row.kind==='speech')previous=row;
    if(row.head==='举证' && !trialEvidenceRequest(previous?.text || ''))return [];
    return [replacements.get(row)||row];
  });
}
