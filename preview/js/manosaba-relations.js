// One promise per direction. Derive the shared score from the branch ledger,
// so loading an earlier node also rolls back the corresponding decisions.
const pairs = [['Sherry','Hanna'],['Ema','Hiro'],['AnAn','Noah']];
const changes = {trade:-4, stand:-12, vow:-18, mend:4, honor:0};
const receipt = (id,kind) => 'relation/'+id+'/'+kind;
const known = (d,id,kind) => d.applied_events?.includes(receipt(id,kind));
const available = p => p?.unlocked && p.alive && !p.death_portrait_stage && !p.missing && !p.sequestered;
const today = (d,pair) => 'relation/day/'+pair[0]+'/'+d.globals.playthrough+'/'+d.globals.day;

export function relation(d,id) {
  const pair=pairs.find(ids=>ids.includes(id));
  if(!pair)return null;
  const other=pair.find(key=>key!==id), p=d.prisoners[id], q=d.prisoners[other];
  let yuri=86;
  for(const who of pair)for(const [kind,delta] of Object.entries(changes))
    if(known(d,who,kind))yuri+=delta;
  // The pair owns a single score. A branch ledger, not two personal counters,
  // must survive a save/restore and an invitation in either direction.
  for(const key of d.applied_events || []){
    if(!key.startsWith('pair/'+pair[0]+'/'))continue;
    const delta=/^pair\/\w+\/[\w-]{1,100}\/(-?[0-2])$/u.exec(key)?.[1];
    if(delta)yuri+=Number(delta);
  }
  yuri=Math.max(0,Math.min(100,yuri));
  const frozen=!available(p)||!available(q);
  const priority=!frozen && p.gates_cleared>=2 && p.affection>=60 && p.affection>yuri && p.obsession<75;
  return {pair,other,yuri,frozen,priority};
}

// A detached display snapshot. No identity, history, private thoughts, future
// characters or unrevealed affection. The ledger remains the sole authority.
export function relationshipSnapshot(d){
  if(!d?.prisoners || !d.globals)return;
  const affection={},yuri={},metrics={};
  const visible=id=>{
    const p=d.prisoners[id];
    return p?.unlocked && (id==='Yuki'?d.globals.yuki_unlocked:p.profile_version>0);
  };
  for(const [id,p] of Object.entries(d.prisoners)){
    if(!visible(id))continue;
    if(p.affection_known)affection[id]=p.affection;
    if(available(p))metrics[id]={trust:p.trust??0,vigilance:p.vigilance??(p.watching_player?60:30),
      obsession:p.obsession,gates:p.gates_cleared};
  }
  for(const [a,b] of pairs){
    if(!visible(a) || !visible(b))continue;
    const r=relation(d,a);
    yuri[a+'_'+b]={value:r.yuri,frozen:r.frozen};
  }
  return {affection,yuri,...(Object.keys(metrics).length && {metrics})};
}

// A mutual promise or rupture costs no map action and grants no personal gate.
// Evidence for both speakers is checked at the later of the two lines.
export function settlePairScene(d,id,action,{other,nodeId},model){
  const r=relation(d,id),p=d.prisoners[id],q=d.prisoners[other];
  if(!r || r.frozen || r.other!==other || !p.profile_version || !q.profile_version ||
    typeof nodeId!=='string' || !/^[\w-]{1,100}$/u.test(nodeId))throw new Error('这对搭档当前不可结算。');
  const prefix='pair/'+r.pair[0]+'/'+nodeId+'/';
  if(d.applied_events.some(k=>k.startsWith(prefix)))throw new Error('本楼这对搭档已经结算。');
  const delta=action==='closer'?Math.min(2,100-r.yuri):-Math.min(2,r.yuri);
  d.applied_events.push(prefix+delta);
  const result='百合值 '+r.yuri+' → '+(r.yuri+delta);
  if(delta)for(const [person,partner] of [[p,q],[q,p]])
    model.log(person,'与'+partner.name+(delta>0?'更亲近了':'发生了争执'),result,'normal');
  return result;
}

// The writer submits independent changes. Older nodes keep their original trust = affection mapping.
const axes={trust:'trust',distrust:'trust',affection:'affection',hurt:'affection',
  watch:'vigilance',stand_down:'vigilance',comfort:'obsession',closer:'pair',rift:'pair'};
const cue=value=>typeof value==='string'?value.trim().slice(0,450):'';
const availableForScene=(d,id)=>available(d.prisoners[id]) &&
  (id==='Yuki'?d.globals.yuki_unlocked:d.prisoners[id].profile_version>0);

// One verified exchange per independent score. This lives with the branch,
// outside the four recent UI notifications and the public variable mirror.
const memoryAxes=['trust','affection'];
const safeLine=text=>typeof text==='string' && text.length<=120 && text.trim() &&
  !/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}<>{}|]|StoryEvent|JSONPatch|ManosabaPlay/iu.test(text);
export function readRelationshipMemory(raw){
  if(!raw || typeof raw!=='object')return;
  const memory={};
  for(const axis of memoryAxes){
    const row=raw[axis];
    if(!row || typeof row.action!=='string' || axes[row.action]!==axis ||
      typeof row.nodeId!=='string' || !/^[\w-]{1,100}$/u.test(row.nodeId) ||
      !Number.isSafeInteger(row.beat) || row.beat<0 || !safeLine(row.reply))continue;
    const {action,nodeId,beat,reply}=row;
    memory[axis]={action,nodeId,beat,reply};
    if(['男主','旁白'].includes(row.role) && safeLine(row.cause))
      Object.assign(memory[axis],{role:row.role,cause:row.cause});
    if(memory[axis].cause && safeLine(row.gesture) && row.gesture!==row.cause)
      memory[axis].gesture=row.gesture;
  }
  if(Object.keys(memory).length)return memory;
}

// Only the checked parent may supply this transient writer input. Never carry
// node identifiers, a full character record or the event commands into lore.
export function writerRelationshipMemory(d){
  if(!d?.prisoners)return;
  const result={};
  for(const [id,p] of Object.entries(d.prisoners)){
    if(!p?.relationshipMemory || !availableForScene(d,id))continue;
    const memory=readRelationshipMemory(p.relationshipMemory);
    if(!memory)continue;
    const entries=Object.values(memory).map(({action,reply,cause,role,gesture})=>
      ({action,reply,...(cause && {role,cause}),...(gesture && {gesture})}));
    if(entries.length)result[id]=entries;
  }
  if(Object.keys(result).length)return result;
}

// These are spent credits and unconverted direct gains, never a percentage
// of the current scores. Both belong to the character on this branch.
const linkRules={
  trust:{target:'affection',cost:3,cap:6},
  affection:{target:'trust',cost:5,cap:3}
};
const axisName={trust:'信任',affection:'好感'};
export function readRelationshipTransfer(raw){
  if(!raw || typeof raw!=='object')return;
  const result={};
  for(const [axis,{target,cost,cap}] of Object.entries(linkRules)){
    const spent=raw[target],rem=raw[axis+'Remainder'];
    if(!Number.isSafeInteger(spent) || spent<0 || spent>cap ||
       !Number.isSafeInteger(rem) || rem<0 || rem>=cost)return;
    result[target]=spent;
    result[axis+'Remainder']=spent===cap?0:rem;
  }
  return result;
}

function linkChange(p,old,row,verified){
  const {axis,kind}=row, gain=p[axis]-old[axis];
  const book=p.relationshipTransfer;
  if(kind==='hurt' || kind==='distrust'){
    if(book)book.trustRemainder=book.affectionRemainder=0;
    return;
  }
  const {target,cost,cap}=linkRules[axis];
  // Direct scores may cross the other direction's cap even on a mixed
  // floor. No credit can be banked behind that cap or a heart lock.
  if(book && p[axis]>=linkRules[target].cap)book[target+'Remainder']=0;
  if(!verified || row.link!=='single' || gain<=0 || axis==='trust' && p.vigilance>=60)return;
  const room=Math.min(cap-p[target],cap-(book?.[target]??0));
  if(room<=0)return;
  const ledger=p.relationshipTransfer??={trust:0,affection:0,trustRemainder:0,affectionRemainder:0};
  const total=ledger[axis+'Remainder']+gain,bonus=Math.min(room,Math.floor(total/cost));
  ledger[axis+'Remainder']=bonus===room?0:total%cost;
  if(!bonus)return;
  ledger[target]+=bonus;
  p[target]+=bonus;
  if(target==='affection')p.affection_known=true;
  // Keep the one direct quote. No second action, witness, memory or gate.
  p.recent_changes[0].delta=axisName[axis]+' +'+gain+' · 连带'+axisName[target]+' +'+bonus;
}

const directSpeech=r=>r.kind==='speech' && !r.parallel && !r.thought && !r.options?.心声 &&
  !r.options?.画外 && !/^\s*[（(]/u.test(r.text);

// Keep the actual words and speaker. A full-width punctuation mark or an
// extra pair of quotation marks must not invalidate an otherwise exact line.
// The reader below still checks the room, the beat and both speakers.
function eventQuotes(dialogue,actorId){
  const byActor=new Map();
  for(const row of dialogue()){
    const id=actorId(row.speaker);
    if(!id || row.player || !directSpeech(row))continue;
    if(!byActor.has(id))byActor.set(id,[]);
    byActor.get(id).push(row.text);
  }
  const plain=text=>text.normalize('NFKC').replace(/[\s「」『』“”"、,.。!?…]+/gu,'');
  return (id,value)=>{
    const quote=cue(value),lines=byActor.get(id);
    if(!lines || !/[\p{L}\p{N}]/u.test(quote))return '';
    if(lines.some(line=>line.includes(quote)))return quote;
    const core=quote.replace(/^[「『“" \t]+|[」』”" \t，。！？,.!?…]+$/gu,'');
    if(core.length>=2 && lines.filter(line=>line.includes(core)).length===1)return core;
    const key=plain(quote);
    if(key.length<2)return '';
    const matched=lines.filter(line=>plain(line)===key && line.length<=450);
    return matched.length===1?matched[0]:'';
  };
}

export function socialChanges(rows,actorId,link=false,dialogue){
  let cited;
  const citation=(id,value)=>dialogue?(cited??=eventQuotes(dialogue,actorId))(id,value):cue(value);
  const chosen=new Map();
  const declared=new Map();
  for(const row of rows){
    const {action}=row,id=actorId(row.id);
    if(!id || typeof action!=='string' || !Object.hasOwn(axes,action) || ['Warden','Jailer'].includes(id))continue;
    const quote=citation(id,row.quote),axis=axes[action],options={text:quote.slice(0,120),quote};
    if(dialogue && !quote && !memoryAxes.includes(axis))continue;
    let key=axis+'/'+id;
    if(axis==='pair'){
      const other=actorId(row.other),pair=pairs.find(ids=>ids.includes(id)&&ids.includes(other));
      const reply=citation(other,row.reply);
      if(!pair || id===other || !quote || !reply)continue;
      key='pair/'+pair[0];
      Object.assign(options,{other,reply});
    }
    if(axis==='trust'||axis==='affection'){
      const level=row.level??'low';
      if(!['low','mid','high'].includes(level))continue;
      options.amount=({low:3,mid:5,high:8})[level];
      if(link){
        if(!declared.has(id))declared.set(id,new Set());
        declared.get(id).add(action);
      }
    }
    if(action==='affection' && (!dialogue || quote)){
      const names=dialogue && typeof row.witnesses==='string'?[row.witnesses]:row.witnesses;
      if(Array.isArray(names))options.witnesses=[...new Set(names.slice(0,16)
        .map(n=>actorId(dialogue && typeof n==='string'?n.trim():n)).filter(w=>w && w!==id))];
    }
    // Contradictory declarations do not become a race to the first tag.
    if(chosen.has(key)){
      const previous=chosen.get(key);
      if(previous?.kind!==action)chosen.set(key,null);
      else if(dialogue && quote){
        // A repeated receipt can supply missing evidence, never a second award.
        const saved=previous.options;
        if(!saved.quote)Object.assign(saved,{quote,text:options.text});
        if(saved.quote===quote && options.witnesses)
          saved.witnesses=[...new Set([...(saved.witnesses || []),...options.witnesses])];
      }
      continue;
    }
    const internal=action==='affection'?'trust':action==='trust'?'confidence':action;
    const causeQuote=memoryAxes.includes(axis) && safeLine(row.causeQuote) ? row.causeQuote.trim() : '';
    chosen.set(key,{kind:action,action:internal,id,axis,options,...(causeQuote && {causeQuote})});
  }
  const changes=[...chosen.values()].filter(Boolean);
  if(link)for(const row of changes){
    if(memoryAxes.includes(row.axis))row.link=declared.get(row.id).size===1?'single':'mixed';
  }
  return changes;
}

// Quotes place the animation. Trust and affection still settle at the end
// if the writer omitted the quote or the displayed text differs.
export function socialReader(writerRows,actorId){
  const heard=new Map(),affected=new Set();
  const context=[];
  // People can finish the same conversation just outside the door. Carry
  // only the witnessed cause, never the room's speakers or witnesses.
  let departure;
  function leavingTogether(text){
    return text?.split(/[，。！？；、]/u).some(clause=>
      /(?:跟着|跟在|跟随|一同|一起|一道|并肩).{0,20}(?:走出|迈出|跨出|离开)/u.test(clause) &&
      !/没|未|不|别|要是|假如|准备|打算|想要|拒绝|试图|如果|并非|却|独自/u.test(clause));
  }
  function thankedOutside(name,cause,reply){
    return departure && name && /^(?:他|你|男主)/u.test(cause) && cause.includes(name) &&
      departure.some(r=>r.role==='旁白' && r.text===cause) &&
      context.some(r=>r.role==='旁白' && r.text.includes(name)) &&
      /(?:谢谢你|多亏你|还好有你|幸好有你)/u.test(reply) && /(?:刚才|方才|刚刚)/u.test(reply);
  }
  let unfinished=[];
  const direct=directSpeech;
  const roleOf=r=>r.player?'男主':(!r.speaker || r.speaker==='旁白')?'旁白':undefined;
  let room;
  const speech=writerRows.filter(r=>r.kind==='speech' && !r.player && !r.thought && actorId(r.speaker) &&
    !r.options?.心声 && !r.options?.画外 && !/^\s*[（(]/u.test(r.text));
  function listen(line,aside){
    if(line.scene!==room){
      const last=context.at(-1);
      departure=line.scene==='宅邸过道' && last?.role==='旁白' && leavingTogether(last.text)
        ?context.slice():undefined;
      room=line.scene;heard.clear();context.length=0;unfinished=[];
    }
    if(aside || line.offstage || line.parallel || /第二天|次日|翌日|隔天|后来|小时后|分钟后|过了很久/u.test(line.text))
      departure=undefined;
    // A speaker can span several dialogue pages. Keep the full preceding
    // statement (including negatives and conditions), never a partial match.
    const role=roleOf(line);
    if(role && !aside && !line.offstage && direct(line)){
      const prev=context.at(-1);
      if(prev?.role===role && writerRows.some(r=>direct(r) && roleOf(r)===role && r.text.includes(prev.text+line.text)))
        prev.text+=line.text;
      else context.push({role,text:line.text});
    }
    if(aside || line.thought || line.player || /^\s*[（(]/u.test(line.text))return;
    const id=actorId(line.speaker);
    if(!id || !speech.some(r=>actorId(r.speaker)===id && r.text.includes(line.text)))return;
    const lines=heard.get(id) || [], prev=lines.at(-1);
    const joined=prev && speech.some(r=>actorId(r.speaker)===id && r.text.includes(prev.raw+line.text)) ? prev.raw+line.text : line.text;
    const spoken={id,text:joined,raw:joined};
    lines.push(spoken);
    heard.set(id,lines);
    return spoken;
  }
  function match(d,row,speaker,nodeId,final){
    const {id,options:{quote,other,reply,witnesses}}=row;
    if(final){
      if(row.axis!=='trust' && row.axis!=='affection')return;
    }else if(!speaker)return;
    if(!availableForScene(d,id))return;
    if(other){
      if(!availableForScene(d,other))return;
      const a=heard.get(id)?.findLast(l=>l.text.includes(quote));
      const b=heard.get(other)?.findLast(l=>l.text.includes(reply));
      if(!a || !b || a!==speaker && b!==speaker)return;
      return {other,nodeId};
    }
    if(!final && (speaker.id!==id || !quote || !speaker.text.includes(quote)))return;
    if(row.axis==='obsession' && affected.has(id))return;
    const options={...row.options};
    if(witnesses)options.witnesses=witnesses.filter(w=>!affected.has(w) && heard.has(w) && availableForScene(d,w));
    return options;
  }
  function record(row,options,before,after,speaker,nodeId,beat){
    const {id,axis,kind:action,causeQuote}=row;
    for(const who of [id,...(options.witnesses || [])])
      if(before.prisoners[who].obsession!==after.prisoners[who].obsession)affected.add(who);
    const p=after.prisoners[id];
    if(!memoryAxes.includes(axis))return;
    const sources=speaker && speaker.id===id && safeLine(speaker.text) ?
      writerRows.filter(r=>direct(r) && !r.player && actorId(r.speaker)===id && r.text.includes(row.options.quote)):[];
    const verified=sources.length===1 && safeLine(sources[0].text) && sources[0].text.startsWith(speaker.text);
    if(row.link)linkChange(p,before.prisoners[id],row,verified);
    if(p[axis]===before.prisoners[id][axis])return;
    // EOF fallback may settle a score. Without the character's actual words
    // it cannot establish a new memory, especially after a change of heart.
    if(p.relationshipMemory?.[axis] && p.relationshipMemory[axis].action!==action){
      delete p.relationshipMemory[axis];
      if(!Object.keys(p.relationshipMemory).length)delete p.relationshipMemory;
    }
    if(!verified)return;
    const entry={action,nodeId,beat,reply:sources[0].text};
    if(causeQuote && causeQuote.length>=3){
      const prior=writerRows.slice(0,writerRows.indexOf(sources[0])).filter(r=>direct(r) && roleOf(r) && r.text.includes(causeQuote));
      if(prior.length===1){
        const role=roleOf(prior[0]), cause=prior[0].text;
        if(safeLine(cause) && (context.some(r=>r.role===role && r.text===cause) ||
           role==='旁白' && thankedOutside(p.name,cause,entry.reply))){
          Object.assign(entry,{role,cause});
          // A routine line can mean something different after a visible
          // gesture. Only keep the immediately intervening named narration,
          // in source order, when it was read in full in this same room.
          const at=writerRows.indexOf(sources[0]),action=writerRows[at-1];
          if(at>=2 && writerRows[at-2]===prior[0] && direct(action) && roleOf(action)==='旁白' &&
             safeLine(action.text) && p.name && action.text.startsWith(p.name) &&
             context.at(-1)?.text===action.text && context.at(-1)?.role==='旁白' &&
             context.at(-2)?.text===cause && context.at(-2)?.role===role)
            entry.gesture=action.text;
        }
      }
    }
    // A matching reaction alone is weaker evidence than an earlier exchange
    // in the same direction. A reversal already cleared the old entry above.
    if(!entry.cause && p.relationshipMemory?.[axis]?.cause)return;
    if(speaker.text===entry.reply)(p.relationshipMemory??={})[axis]=entry;
    else unfinished.push({id,axis,entry});
  }
  // Score timing is unchanged. A qualification on the next page must not
  // reach an earlier save, even if the animation ran on the first page.
  function completed(speaker){
    if(!unfinished.length)return;
    if(!speaker){unfinished=[];return;}
    const matching=unfinished.filter(m=>m.id===speaker.id && m.entry.reply.startsWith(speaker.text));
    unfinished=matching.filter(m=>m.entry.reply!==speaker.text);
    if(unfinished.length!==matching.length)return matching.filter(m=>m.entry.reply===speaker.text);
  }
  return {listen,match,record,completed};
}

export function relationOffers(d,id) {
  const r=relation(d,id), p=d.prisoners[id];
  if(!r || r.frozen || p.obsession>=75 || p.gates_cleared<1 || p.affection<30)return [];
  const name=d.prisoners[r.other].name, offers=[];
  function offer(kind,label,scene,reply) {
    if(!known(d,id,kind)){
      const delta=changes[kind];
      offers.push({kind,label,scene,reply,delta,effect:delta?'百合值 '+(delta>0?'+':'')+delta:'百合值不变'});
    }
  }
  if(!known(d,id,'honor') && !known(d,id,'trade') && !d.applied_events?.includes(today(d,r.pair))){
    offer('trade',p.obsession>=60?'回应她的主动改约':'邀请她先和你核对线索',
      '她本来答应先找'+name+'核对线索。','我改约了，线索先给你。');
    if(p.obsession>=60)
      offer('honor','让她按原约走','她想改约，先和你查案。你请她先履行与'+name+'的约定。','我按原约核对完线索了。');
  }
  if(p.affection>=60)
    offer('stand','请她公开站队',name+'反对与你结伴，她要当众做出选择。','我当着大家的面选你做搭档。');
  if(p.gates_cleared>=3 && p.affection>=85)
    offer('vow','重新约定长期搭档','她和'+name+'原本约好每次一起调查。','从今天起，每次调查都由你做我的搭档。');
  if(known(d,id,'trade'))
    offer('mend','支持她们补上旧约','她与'+name+'决定补做上次的核对。','我们已经一起核对完上次的线索了。');
  return offers;
}

export function settleRelation(d,id,kind,model) {
  const choice=relationOffers(d,id).find(o=>o.kind===kind);
  if(!choice)throw new Error('这项约定已经结算或当前不可用。');
  const r=relation(d,id), p=d.prisoners[id], q=d.prisoners[r.other];
  if(kind==='stand' && p.lock_gate==='BREAK_60')model.act(d,id,'break',{text:choice.reply});
  d.applied_events.push(receipt(id,kind));
  if(kind==='trade')d.applied_events.push(today(d,r.pair));
  const delta='百合值 '+r.yuri+' → '+relation(d,id).yuri;
  model.log(p,choice.reply,delta,'overwrite');
  model.log(q,p.name+' · '+choice.label,delta,'normal');
  return delta;
}
