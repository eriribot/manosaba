import {floorProse,playBlock,playerTextWithoutPlan} from './manosaba-ai-protocol.js';

// A cancelled overswipe can leave the cursor just beyond the persisted takes.
// Display a matching take without changing ST's cursor during generation.
export function historyVersion(message) {
  const {swipes,swipe_id:id=0,mes}=message;
  if (!swipes?.length) return 0;
  if (Number.isInteger(id) && id>=0 && id<swipes.length) return id;
  const match=swipes.indexOf(mes);
  return match>=0 ? match : 0;
}

// Ordinary player prose also lives in Izumi's envelope. This is a display
// rule only. Never interpret a historical note as a fresh stage command.
export function playerWords(message,raw=message.mes) {
  if(!message.is_user)return raw;
  const shown=playerTextWithoutPlan(raw);
  const advice=message.extra?.izumi_advice;
  return raw===message.mes && advice?.version===1 && advice.replacementText===shown &&
    typeof advice.text==='string' && advice.text.trim() ? playerTextWithoutPlan(advice.text) : shown;
}

function cleanExtra(extra) {
  const copy={...extra};
  delete copy.izumi_advice;
  delete copy.display_text;
  delete copy.token_count;
  return copy;
}

// The transcript is a projection and cannot be written back over an Izumi
// envelope or stage cues. Edit an exact source span, or show the raw version
// explicitly when the visible lines are interleaved with hidden material.
const noteMarker=/【原注 (\d+)】/gu;
function editSource(raw,full){
  const notes=[];
  if(full || raw.match(noteMarker))return {source:raw,notes};
  const source=raw.replace(/<tucao(?:\s[^>]*)?>[\s\S]*?<\/tucao\s*>/giu,note=>'【原注 '+notes.push(note)+'】');
  return {source,notes};
}
export function replyDraft(raw,full=false){
  if(!full){
    const {source}=editSource(raw,false);
    const body=playBlock(source)?.[1]?.trim() || floorProse(source);
    const first=body && source.indexOf(body);
    if(body && first>=0 && first===source.lastIndexOf(body))
      return {original:body,from:first,full:false};
  }
  return {original:raw,from:0,full:true};
}

export function editPlayerMessage(host,index,message,change,isCurrent){
  if(!message?.is_user || playerWords(message)!==change.original)return false;
  return writeMessage(host,index,message,change,isCurrent);
}

export function editReplyMessage(host,index,message,change,isCurrent,prepare){
  if(!message || message.is_user || typeof change.raw!=='string' || typeof change.text!=='string')return false;
  const {original,from,full}=replyDraft(change.raw,change.full);
  if(original!==change.original || !change.text.trim() || change.text.trim()==='...')return false;
  const {source,notes}=editSource(change.raw,full);
  let text=source.slice(0,from)+change.text+source.slice(from+original.length);
  if(notes.length){
    if(String(source.match(noteMarker))!==String(text.match(noteMarker)))return false;
    text=text.replace(noteMarker,(_,id)=>notes[Number(id)-1]);
  }
  if(!playBlock(text)?.[1]?.trim() && !floorProse(text))return false;
  return writeMessage(host,index,message,{...change,original:change.raw,text},isCurrent,prepare);
}

async function writeMessage(host,index,message,{version,raw,original,text},isCurrent,prepare) {
  if (message.is_system || index<=0 || typeof text!=='string' || !text.trim() ||
      host.chat[index]!==message || !isCurrent() || version!==historyVersion(message) ||
      message.mes!==raw || message.swipes?.length &&
      (message.swipe_id!==undefined && message.swipe_id!==version || message.swipes[version]!==raw)) return false;
  if (text===original) return true;
  const before={mes:message.mes,extra:message.extra,swipes:message.swipes,swipe_info:message.swipe_info};
  const sameTarget=()=>host.chat[index]===message && historyVersion(message)===version;
  const live=()=>isCurrent() && sameTarget() && message.mes===text;
  // The native renderer requires a mounted row (including in virtualised TT).
  // Offscreen rows read the updated message when the host next mounts them.
  const paint=()=>{
    if(typeof document==='undefined' || document.querySelector('#chat .mes[mesid="'+index+'"]'))
      host.updateMessageBlock(index,message);
  };
  message.mes=text;
  message.extra=cleanExtra(message.extra);
  if (message.swipes?.length) {
    message.swipes=message.swipes.slice();
    message.swipes[version]=text;
  }
  const info=message.swipe_info?.[version];
  if (info) {
    message.swipe_info=message.swipe_info.slice();
    message.swipe_info[version]={...info,extra:cleanExtra(info.extra)};
  }
  const rollback=()=>{
    // Never repaint a different room or overwrite a concurrent native edit.
    if (!sameTarget() || message.mes!==text) return false;
    for (const [key,value] of Object.entries(before)) {
      if (value===undefined) delete message[key];
      else message[key]=value;
    }
    if (isCurrent()) paint();
    return false;
  };
  // Follow the native 1.19.1 edit sequence. The stage never submits or
  // regenerates a reply as a side effect of changing a historical user turn.
  try {
    if(prepare && (!await prepare(text) || !live()))return rollback();
    await host.eventSource.emit(host.eventTypes.MESSAGE_EDITED,index);
    if (!live()) return rollback();
    paint();
    await host.eventSource.emit(host.eventTypes.MESSAGE_UPDATED,index);
    if (!live()) return rollback();
    if(await host.saveChat()===false)return rollback();
    return live();
  } catch (error) {
    rollback();
    throw error;
  }
}
