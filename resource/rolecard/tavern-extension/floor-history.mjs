import {playerTextWithoutPlan} from './manosaba-ai-protocol.js';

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

export async function editPlayerMessage(host,index,message,{version,raw,original,text},isCurrent) {
  if (!message?.is_user || message.is_system || index<=0 || typeof text!=='string' || !text.trim() ||
      host.chat[index]!==message || !isCurrent() || version!==historyVersion(message) ||
      message.mes!==raw || playerWords(message)!==original || message.swipes?.length &&
      (message.swipe_id!==undefined && message.swipe_id!==version || message.swipes[version]!==raw)) return false;
  if (text===original) return true;
  const before={mes:message.mes,extra:message.extra,swipes:message.swipes,swipe_info:message.swipe_info};
  const sameTarget=()=>host.chat[index]===message && historyVersion(message)===version;
  const live=()=>isCurrent() && sameTarget();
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
    if (isCurrent()) host.updateMessageBlock(index,message);
    return false;
  };
  // Follow the native 1.19.1 edit sequence. The stage never submits or
  // regenerates a reply as a side effect of changing a historical user turn.
  try {
    await host.eventSource.emit(host.eventTypes.MESSAGE_EDITED,index);
    if (!live()) return rollback();
    host.updateMessageBlock(index,message);
    await host.eventSource.emit(host.eventTypes.MESSAGE_UPDATED,index);
    if (!live()) return rollback();
    await host.saveChat();
    return live();
  } catch (error) {
    rollback();
    throw error;
  }
}
