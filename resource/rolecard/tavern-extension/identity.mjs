export const cardName = '魔裁百破';
export const openingHeader = '【魔裁百破 · 第一幕 第一章 · 牢屋敷的开幕】';
export const questioningHeader = '【一楼会客厅 · 希罗死后，十二名幸存少女对唯一男主的质疑】';

const rollCallOpening = '魔裁百破 · 正篇开幕\n在「新游戏」登记主角，从牢房点名开始。若舞台未显示，请用浏览器打开已安装魔裁后端的酒馆，进入这张角色卡。';
const legacyOpening = '魔裁百破 · 正篇开幕\n从第一幕第一章开始。若舞台未显示，请用浏览器打开已安装魔裁后端的酒馆，进入这张角色卡。';
const oldOpening = '魔裁百破 · 第一幕第二章 · 剧情 05';

// Lightweight fallback label; build.mjs compiles the full canon Adv01-Adv04 + MeetEma + LoungeQuestioning
// opening into card.data.first_mes so the LLM receives the exact in-engine opening while regex / manosaba-stage
// replaces floor 0's display with the pure WebGL2 GAL stage.
export const opening = `${openingHeader}\n从第一幕第一章（Adv01–Adv04 至希罗身亡与会客厅质问）开始。若舞台未显示，请用浏览器打开已安装魔裁后端的酒馆，进入这张角色卡。`;

const escapeRegex = text => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\r?\n/g, '\\r?\\n');
// Allow third-party presets/extensions to prepend floor markers or XML blocks (e.g. （第0楼）, <advice>...</advice>)
// before our opening header while matching the entire opening text for clean regex replacement into the GAL stage.
export const openingPattern = new RegExp(
  '(?:^(?:（第0楼）\\r?\\n)?(?:' +
  [rollCallOpening, legacyOpening, oldOpening].map(escapeRegex).join('|') +
  ')$|' + escapeRegex(openingHeader) + '[\\s\\S]*$)',
  'u'
);
export const isStoryOpening = text => typeof text === 'string' && text.includes(openingHeader);
export const isQuestioningGreeting = text => isStoryOpening(text) && text.includes(questioningHeader);

// /hide shares ST's system flag. Only the transcript and saved receipts may
// read a hidden turn. Never change its flag or use it as a new outgoing turn.
export const backlogWarning = '柏宝书因前楼未摘要拦截了本次生成。请打开柏宝书补摘，再只删除聊天末尾的柏宝书提示楼，回到舞台重试。';
export function isBacklogNotice(m){
  return !!m && !m.is_user && (m.extra?.bbs_internal_notice==='backlog' ||
    // /sendas emits MESSAGE_RECEIVED before the extension marks the row.
    (m.name==='柏宝书' && typeof m.mes==='string' && m.mes.includes('【柏宝书】本次生成已拦截')));
}
export function isHiddenStoryMessage(m){
  return m?.is_system===true && !m.extra?.type && !m.extra?.tool_invocations &&
    !m.extra?.bbs_internal_notice && !isBacklogNotice(m) &&
    !!(m.xb_summary_hidden===true || m.extra?.bbs_hidden || m.extra?.manosabaReplyNode || m.is_user || m.name===cardName);
}
export function isStoryMessage(m){
  return !!m && (m.is_system ? isHiddenStoryMessage(m) :
    !m.extra?.bbs_internal_notice && !m.extra?.tool_invocations && !isBacklogNotice(m));
}
export function isCardOpening(m){
  return isStoryMessage(m) && !m.is_user && (!m.is_system || m.name===cardName || m.xb_summary_hidden===true) &&
    typeof m.mes==='string' && openingPattern.test(m.mes);
}

// Structured message parts can carry the same request marker as plain text.
// Deliberately ignore URLs, attachments and the player's persistent chat.
export function bookRequest(data){
  const marked=part=>typeof part==='string' ? /\[BB[A-Z]_(?:REQ|WI):/i.test(part) :
    Array.isArray(part) ? part.some(marked) :
    !!part && typeof part==='object' && (marked(part.content) || marked(part.text) || marked(part.mes));
  return marked(Array.isArray(data)?data:data?.chat) || marked(data?.messages);
}

// Both public ST and LittleWhiteBox emit {chat, dryRun:false}. Only touch
// a payload that actually contains the current stage's injected instructions.
// No extra identifiers are put into the player's chat or the model prompt.
export function ownsWriterPrompt(data,instructions){
  if(!instructions || data?.dryRun || !Array.isArray(data?.chat) || bookRequest(data))return false;
  const norm=s=>s.replace(/\s+/gu,'');
  const expected=norm(instructions);
  if(!expected)return false;
  return data.chat.some(row=>{
    if(!row || row.role==='tool')return false;
    const body=typeof row.content==='string' ? row.content :
      Array.isArray(row.content) ? row.content.map(part=>typeof part==='string'?part:
        typeof part?.text==='string'?part.text:'').join('') : '';
    return body.length>0 && norm(body).includes(expected);
  });
}

// ST 1.19.1 assigns index before calling generate_interceptor. Swipe has
// popped its target there; regenerate has already removed the old reply.
// Derive this from the selected conversation, never a durable "sent" bit.
const writerTypes=new Set(['normal','regenerate','swipe','continue','append','appendFinal']);
// Keep story prose and advice, but don't offer an old score or cursor as
// a worked example. Replace rows in the outgoing copy only.
// A few shipped setting phrases propagated to older assistant turns. Limit
// this projection to location claims in our own early outgoing history.
// Keep questions, hypotheses and authored input, including player theories.
export function earlySetting(text){
  return text.replace(/[^。！？!?\r\n]+[。！？!?]?/gu,s=>
    /[?？]|也许|如果|要是|可能|或许|假如|说不定|假设|猜|怀疑|推测|未必|仿佛|好像|典狱长.{0,10}(?:说|提|透露)/u.test(s)?s:
    s.replace(/孤岛(?=监牢|食堂|豪华晚宴|悬疑)/gu,'')
      .replace(/海岛(?=晨光)/gu,'').replace(/这座孤岛地下/gu,'这座监牢地下')
      .replace(/逃出孤岛的线索/gu,'逃出监牢的线索'));
}
// Never reinsert prose removed by a preset. If the read line is missing
// from the outgoing copy, omit that partial answer rather than leak its end.
function readPrefix(text,{anchor,count}){
  if(typeof anchor!=='string' || !anchor || anchor.length>128 || !Number.isSafeInteger(count) || count<1)return '';
  const block=/<(content|ManosabaPlay)\s*>/iu.exec(text);
  const start=block?.index ?? 0;
  let end=start+(block?.[0].length || 0);
  for(let n=0;n<count;n++){
    const at=text.indexOf(anchor,end);
    if(at<0)return '';
    end=at+anchor.length;
  }
  return text.slice(start,end)+(block?'</'+block[1]+'>':'');
}
export function prepareWriterHistory(prompt,history,type='normal',scene,limit){
  if(!writerTypes.has(type || 'normal') || !Array.isArray(prompt) || prompt===history)return;
  omitPlayedOpening(prompt,history,type);
  const limits=new Map();
  const effectiveByNode=new Map();
  for(const item of history || []){
    const child=item?.extra?.manosabaReplyNode, cut=child?.baseline?.courtReadLimit;
    if(child?.confirmed && child.ai && !item.is_user && isStoryMessage(item) && cut?.nodeId && cut.nodeId===child.parentId)
      limits.set(cut.nodeId,cut);
    if(child?.confirmed && child.ai && !item.is_user && isStoryMessage(item) && typeof child.effectiveHistory==='string' && child.nodeId)
      effectiveByNode.set(child.nodeId,child.effectiveHistory);
  }
  if(limit?.nodeId)limits.set(limit.nodeId,limit);
  for(const [i,row] of prompt.entries()){
    // Older bundled openings name the location before the courtyard.
    // Keep the player's transcript as-is, including all custom greetings.
    if(row?.index===0 && !row.is_user && !row.is_system && isStoryOpening(row.mes) &&
       row.mes===history?.[0]?.mes){
      const mes=row.mes.replace('橘雪莉：哦哦！封闭孤岛里混进来的唯一异性，经典的“局外人嫌疑”展开！',
        '橘雪莉：哦哦！封闭监牢里混进来的唯一异性，经典的“局外人嫌疑”展开！');
      if(mes!==row.mes)prompt[i]={...row,mes};
    }
    if(!row?.extra?.manosabaReplyNode?.ai || row.is_user || row.is_system || typeof row.mes!=='string')continue;
    if(i===prompt.length-1 && ['continue','append','appendFinal'].includes(type))continue;
    const nodeMeta=row.extra.manosabaReplyNode;
    const effective=typeof nodeMeta.effectiveHistory==='string' ? nodeMeta.effectiveHistory : effectiveByNode.get(nodeMeta.nodeId);
    if(typeof effective==='string'){
      if(effective!==row.mes)prompt[i]={...row,mes:effective,...('original_mes' in row && {original_mes:effective})};
      continue;
    }
    const cut=limits.get(nodeMeta.nodeId);
    const text=cut?readPrefix(row.mes,cut):row.mes;
    const prose=scene?.earlyGrounds && !row.extra.edited?earlySetting(text):text;
    const mes=prose.replace(/<(StoryEvent|progress)\b[^>]*>[\s\S]*?<\/\1\s*>/giu,'')
      .replace(/<StatusPlaceHolderImpl\s*\/>\s*$/iu,'');
    if(cut || mes!==row.mes)prompt[i]={...row,mes,...(cut && 'original_mes' in row && {original_mes:mes})};
  }
}
export function omitPlayedOpening(prompt,history,type='normal'){
  if(!writerTypes.has(type || 'normal') || !Array.isArray(prompt) || !Array.isArray(history) ||
      prompt===history || history[0]?.is_user || history[0]?.is_system || !isStoryOpening(history[0]?.mes))return false;
  const at=prompt.findIndex(row=>row?.index===0 && !row.is_user && !row.is_system &&
    typeof row.mes==='string' && (!row.mes.trim() || isStoryOpening(row.mes)));
  if(at<0)return false;
  const stop=history.length-(type==='swipe'?1:0);
  for(let i=1;i<stop;i++){
    const item=history[i];
    if(!item || item.is_user || item.is_system || item.extra?.type==='narrator' ||
      item.extra?.bbs_internal_notice || typeof item.mes!=='string' || !item.mes.trim() || item.mes.trim()==='...')continue;
    prompt.splice(at,1);
    return true;
  }
  return false;
}
export const regexId = 'cb627360-d134-49e9-8beb-78b3c58adb6c';
