// Compatibility for already saved MieMie replies without storyEventOnly.
// New writing must never use this translator, even if StoryEvent is absent.
// Convert two named fields to the existing writer events. Never import a
// snapshot of the player's totals, a room, a clock or a case from this tag.
import {actorId,actorNames} from './manosaba-ai-protocol.js';
import {PrisonModel} from './manosaba-prison-model.js';

function statRows(field,stats){
  const result=[];
  for(const cell of field.split(/[｜|；;]/u)){
    const m=/^\s*(知识|勇气|灵巧|体贴|魅力)\s*[:：]?\s*(\d{1,3})\s*[（(]\s*[+＋]([1-3])(?![\d.．])\s*([^（）()\r\n]{1,120})[）)]\s*$/u.exec(cell);
    if(!m)continue;
    const [,stat,total,delta,reason]=m,amount=Number(delta),text=reason.trim();
    const before=stats?.[PrisonModel.resolveStatId(stat)];
    if(!Number.isInteger(before) || Number(total)!==Math.min(100,before+amount) || !/\p{L}/u.test(text))continue;
    result.push({action:'stat',stat,amount,text});
  }
  return result;
}

// A relationship is declared by the writer, never inferred from dialogue.
// Use the reason only to choose among the speaker's actual onstage lines.
function speechAnchor(spoken,id,reason,playerName){
  let lines=spoken.filter(r=>actorId(r.speaker)===id).map(r=>r.text);
  if(/谢|感激/u.test(reason)){
    lines=lines.filter(t=>/谢了|谢谢|多谢|感谢|谢你|谢啦|谢您/u.test(t));
    if(lines.length<=1)return lines[0];
  }
  const direct=lines.filter(s=>/你(?!们)|您(?!们)/u.test(s) || playerName && s.includes(playerName));
  const candidates=direct.length?direct:lines;
  const words=[...reason.matchAll(/(?=([\p{Script=Han}]{2}))/gu)].map(m=>m[1]);
  const matched=candidates.filter(t=>words.some(word=>t.includes(word)));
  if(matched.length===1)return matched[0];
  if(direct.length===1)return direct[0];
}

function relationshipRows(field,spoken,playerName){
  const result=[];
  for(const m of field.matchAll(/(?:^|[、；;，,])\s*([\p{Script=Han}]{2,10})\s*[（(]([^（）()\r\n]{1,160})[）)](?=\s*(?:[、；;，,。]|$))/gu)){
    const [,name,detail]=m,id=actorId(name);
    if(!id || actorNames.get(id)!==name || id==='Warden' || id==='Jailer')continue;
    const cue=/^((?:好感度?|信任度?)(?:[与和及、](?:好感度?|信任度?))?)(微升|略升|(?:小幅|轻微|略有|明显|大幅)?(?:上升|提升|增加|提高))(?:[·，,：:](.+))?$/u.exec(detail.trim());
    if(!cue)continue;
    const [,axes,change,reason='']=cue;
    const quote=speechAnchor(spoken,id,reason,playerName);
    if(!quote)continue;
    const level=change.startsWith('大幅')?'high':change.startsWith('明显')?'mid':'low';
    if(axes.includes('信任'))result.push({action:'trust',id:name,level,quote});
    if(axes.includes('好感'))result.push({action:'affection',id:name,level,quote});
  }
  return result;
}

export function mieStatusEvents(status,rows,playerName,stats){
  const stage=rows.filter(r=>r.kind==='speech' && !r.player && !r.thought && !r.options?.画外 && !r.options?.心声 &&
    !/^\s*[（(]/u.test(r.text) && r.text?.trim());
  if(!stage.length)return [];
  const fields=[...status.matchAll(/^[^\S\r\n]*【(五维能力|关系变动|关系变化)】[^\S\r\n]*[:：][^\S\r\n]*([^\r\n]+)$/gmu)];
  const growth=fields.filter(m=>m[1]==='五维能力');
  const relationships=fields.filter(m=>m[1]!=='五维能力');
  return [
    ...(growth.length===1?statRows(growth[0][2],stats):[]),
    ...(relationships.length===1?relationshipRows(relationships[0][2],stage,playerName):[]),
  ];
}
