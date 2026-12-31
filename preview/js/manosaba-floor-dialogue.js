import {actorId,isPlayerSpeaker,mieSceneText,originalFloorProse,parseStageRow,playBlock,portraitFaceLabels,proseDialogue} from './manosaba-ai-protocol.js';
import {speechContent,splitPlayerSpeech,submittedPlayerSpeech} from './manosaba-player-speech.js';

function proseRows(prose,name,legacy) {
  return proseDialogue(prose,name,{legacy}).map(row=>({kind:'speech',speaker:'旁白',...row}));
}

function scriptRows(body,name,legacy) {
  return (body || '').split(/\r?\n/).filter(line=>line.trim()).flatMap(line=>{
    const row=parseStageRow(line);
    if (row.kind==='plain') return proseRows(row.text,name,legacy);
    if (legacy || row.kind!=='speech') return [row];
    if (isPlayerSpeaker(row.speaker,name)) return [{...row,player:true}];
    if (row.speaker==='旁白' && /[：:【“「『"]/u.test(row.text)) {
      const parsed=proseRows(row.text,name,false);
      if (parsed.some(beat=>beat.player)) return parsed;
    }
    return [row];
  });
}

// The writer owns the words; a cached director block may have dropped every
// protagonist row. Match the surrounding lines in order, including repeats.
function restorePlayerRows(script,story) {
  const key=(row,player=row.player)=>JSON.stringify([player?'@player':actorId(row.speaker)||row.speaker,row.text]);
  const positions=new Map();
  for (let i=story.length-1;i>=0;i--) {
    const k=key(story[i]);
    if (!positions.has(k)) positions.set(k,[]);
    positions.get(k).push(i);
  }
  const result=[];
  let source=0, afterMatch;
  function remaining(k) {
    const matches=positions.get(k);
    while (matches?.length && matches.at(-1)<source) matches.pop();
    return matches;
  }
  function insertUntil(end) {
    const players=story.slice(source,end).filter(row=>row.player);
    // Preserve scene setup before the first line and the next actor's cues after the restored line.
    if (players.length) result.splice(afterMatch ?? result.length,0,...players);
  }
  for (const row of script) {
    if (row.kind==='control') {
      result.push(row);
      if (afterMatch===result.length-1 && row.head==='举证') afterMatch=result.length;
      continue;
    }
    let matches=remaining(key(row));
    if (row.speaker==='旁白') {
      const owner=remaining(key(row,true));
      if (owner?.length && owner.at(-1)<(matches?.at(-1) ?? Infinity)) matches=owner;
    }
    if (!matches?.length) {
      if (!row.player) result.push(row);
      continue;
    }
    const match=matches.pop();
    insertUntil(match);
    result.push(story[match].player ? story[match] : row);
    afterMatch=result.length;
    source=match+1;
  }
  if (afterMatch===undefined && story.some(row=>row.player)) {
    const first=script.findIndex(row=>row.kind!=='control');
    return [...(first<0 ? script : script.slice(0,first)),...story];
  }
  insertUntil(story.length);
  return result;
}

// A daily conversation may start with the submitted question spread over
// several speech rows. Only the writer can establish the exchange. A second
// player turn needs a real character response in between, including on stage.
function answeredQuestion(rows,literal) {
  const speech=rows.filter(r=>r.kind==='speech');
  let i=speech.findIndex(r=>r.player);
  if(i<0)return false;
  let question='';
  while(speech[i]?.player)question+=speech[i++].text;
  if(question!==literal)return false;
  const rest=speech.slice(i),next=rest.findIndex(r=>r.player);
  return next>0 && rest.slice(0,next).some(r=>actorId(r.speaker)) &&
    !rest.slice(next).some(r=>r.player && speechContent(r.text)===literal);
}

// "好啊，一起去探索。我跟着艾玛走出房间。" may combine a spoken
// sentence and an action. Require the *writer's* first signed line and a
// complete positive movement clause. Never infer a clipped quote from the
// director's rows, a negation, a player question or an unfinished sentence.
export function spokenBeforeMovement(rows,literal){
  if(!literal || /[\r\n]/u.test(literal))return;
  const first=rows.find(r=>r.kind==='speech' && r.player);
  if(!first || first.thought || first.parallel || first.options?.心声 || first.options?.画外 ||
     !/[。！!]$/u.test(first.text) || !literal.startsWith(first.text))return;
  const after=literal.slice(first.text.length).trim();
  if(!/^(?:接着|随后|然后|于是)?我(?:跟着|跟上|随着|走进|走到|走向|走出|推开|来到|迈出|踏进)[^。！？?!“”「」『』："（）()【】<>]{1,55}。?$/u.test(after) ||
     /不|没|未|并非|若|如果|假如|打算|计划|可能|其实|但|只是|开玩笑|开口|说|喊|问|对话|想了想|心想|拒绝|取消|反悔/u.test(after))return;
  return first.text;
}

export function floorDialogue({body,main,prose,turn,name,legacy,faceCues,numberRows=false,dailyDialogue=false,mixedDialogue=false,writerDialogue=false}) {
  const story=proseRows(prose,name,legacy);
  const script=scriptRows(body,name,legacy);
  if (legacy) return {lead:turn?.text,rows:script,fallback:story};
  // Numbering precedes removal of player echoes and insertion of native cuts.
  if(faceCues && !script.length)for(const [index,row] of story.entries()){
    const cue=faceCues[index+1];
    if(cue?.actor && !row.player && actorId(row.speaker)===cue.actor && portraitFaceLabels(cue.actor).includes(cue.face))
      row.options={...row.options,表情:cue.face};
  }
  const written=playBlock(main)?.[1];
  // With no separate prose, a single-API writer's own signed script is the source.
  const transcript=story.length ? story : written ? scriptRows(written,name,false).filter(row=>row.kind==='speech') : [];
  let rows=script.length ? restorePlayerRows(script,transcript) : story;
  if(numberRows){
    let ordinal=0;
    for(const row of rows)if(row.kind==='speech')row.ordinal=++ordinal;
  }
  let literal=submittedPlayerSpeech(turn?.text,name,{dailyDialogue});
  if (!literal) {
    const input=turn?.text;
    if (!input) return {rows,fallback:story};
    const directions=new Set([input,...input.split(/\r?\n/)].map(speechContent));
    const audible=row=>!row.player || !directions.has(speechContent(row.text));
    return {rows:rows.filter(audible),fallback:story.filter(audible)};
  }

  // Only the user turn is hidden. restorePlayerRows has already checked the
  // signed dialogue against the writer, including paraphrases and follow-ups.
  if (!rows.some(row=>row.kind==='speech')) rows=[...rows,...story];
  const players=rows.filter(row=>row.player);
  if(writerDialogue && players.length)return {rows,fallback:[]};
  // Keep the original page layout for old replies. When the story starts
  // with a reaction, the lead is a logical anchor, never a printed line.
  const matches=new Map();
  if(dailyDialogue && mixedDialogue && literal===turn.text.trim()){
    const words=spokenBeforeMovement(transcript,literal);
    if(words && players[0]?.text===words){
      // Follow-on protagonist speech stays at its authored position. The
      // visual layer is not allowed to invent a second line for the player.
      const authored=transcript.filter(r=>r.player);
      if(players.length===authored.length && players.every((r,i)=>r.text===authored[i].text) &&
         answeredQuestion(transcript,words) && answeredQuestion(rows,words))
        return {lead:undefined,rows,fallback:[]};
      literal=words;
    }
  }
  const signature=speechContent(literal);
  if(dailyDialogue && literal===turn.text.trim() && signature===literal &&
      answeredQuestion(transcript,literal) && answeredQuestion(rows,literal))
    return {lead:undefined,rows,fallback:[]};
  const whole=players.find(row=>speechContent(row.text)===signature);
  if (whole) matches.set(whole,literal);
  else {
    const parts=literal.split('\n').filter(part=>part.trim());
    let i=0;
    for (const row of players) {
      if (i<parts.length && speechContent(row.text)===speechContent(parts[i])) matches.set(row,parts[i++]);
    }
    if (i!==parts.length) matches.clear();
  }
  // If the writer already placed explicit player dialogue lines inside a
  // mixed action+dialogue scene, keep those positioned spoken beats rather
  // than deleting them and dumping the raw action outline at beat 0.
  if (!matches.size && players.length && /[“「『"（(*]/u.test(turn?.text || '') &&
      players.some(row => literal.includes(speechContent(row.text)))) {
    return {lead:undefined,rows,fallback:[]};
  }
  rows=rows.filter(row=>!row.player || matches.has(row))
    .map(row=>row.player ? {...row,text:matches.get(row)} : row);
  return {lead:matches.size ? undefined : literal,rows,fallback:[]};
}

// An old MieMie recording numbered the entire bilingual reply, including notes.
// Use that version only for positions and visuals. The writer's filtered rows
// remain the sole source for words, speakers, choices and settlement.
const visualControls=new Set(['走位','手势','表情','神态','脸色','单人','同框','镜头','音乐','环境音','音效']);
const pagesFor=row=>row.player?splitPlayerSpeech(row.text).length:Math.ceil([...row.text].length/450);
export function alignMieDialogue(plan,{main,oldBody,turn,name,cuts=[]}){
  if(!plan.rows.length || plan.rows.some(row=>row.kind!=='speech'))return;
  const old=floorDialogue({body:oldBody,main:'',prose:originalFloorProse(main),turn,name});
  if(old.lead!==plan.lead)return;
  const spoken=old.rows.filter(r=>r.kind==='speech').map(r=>r.text).join('\n');
  const projected=mieSceneText(spoken,'positions')?.split('\n');
  if(!projected)return;
  const side=cuts.flatMap(cut=>cut.rows),parallel=[];
  const positions=side.length && mieSceneText(spoken,'cutPositions');
  const rows=[],indices=[];
  let ordinal=0,count=0,matched=0,controls=[],gesture;
  for(const row of old.rows){
    if(row.kind==='control'){
      if(visualControls.has(row.head))controls.push(row);
      continue;
    }
    const start=count,text=projected[ordinal++]?.trim();
    count+=pagesFor(row);
    if(!text){
      const value=positions?.[ordinal-1],next=side[parallel.length];
      if(value && next && value===next.text && (row.speaker==='旁白' && !next.speaker ||
          row.speaker===next.speaker || actorId(row.speaker) && actorId(row.speaker)===actorId(next.speaker))){
        parallel.push({start,face:row.options?.表情,controls});
      }
      // Cues on the Japanese original belong to the following translation.
      if(!/^\s*☆‹/u.test(row.text))controls=[];
      continue;
    }
    const target=plan.rows[matched++];
    if(!target)return;
    const signed=target.speaker===row.speaker && target.text===text;
    if(!signed && !(row.speaker==='旁白' && text===target.speaker+'：'+target.text))return;
    const id=signed && !target.player && actorId(target.speaker);
    const face=row.options?.表情;
    const options={...target.options};
    if(id && face && portraitFaceLabels(id).includes(face))options.表情=face;
    if(id && gesture?.args[0]===target.speaker)options.手势=gesture.args[1];
    // An old cue may precede the narration that introduces its speaker.
    // Apply it at that actor's entrance instead of gesturing offstage.
    gesture=target.speaker==='旁白'?controls.find(c=>c.head==='手势' &&
      text.startsWith(c.args[0]) && plan.rows[matched]?.speaker===c.args[0]):undefined;
    rows.push(...controls.filter(c=>c!==gesture),Object.keys(options).length?{...target,options}:target);
    controls=[];
    const pages=pagesFor(target);
    if(pages>count-start)return;
    for(let page=0;page<pages;page++)indices.push(start+page);
  }
  if(matched!==plan.rows.length)return;
  plan.rows=rows;
  return {indices,count,parallel:parallel.length===side.length?parallel:[]};
}
