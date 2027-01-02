// The submitted chat message is kept intact in the save. Only its in-character
// words can be printed under the player's portrait.
const directionBlock = /<(advice|ooc|instructions?|导演指令)(?:\s[^>]*)?>[\s\S]*?(?:<\/\1\s*>|$)/giu;
const directionLabel = /^(?:[/（(【[]\s*)?(?:OOC\b|(?:场外|导演指令|编排指令|写作指令|剧情指令|advice)\s*[:：])/iu;
const followOutline = /^(?:好[的吧]?[，,]\s*)?(?:请|就|先|我们|还是|直接|继续|这次|本次|这楼|接下来|麻烦|严格|完全|从头|重新)*\s*(?:按(?:照)?|依(?:照|据)?|遵(?:照|循)|照(?:着)?|跟着|执行|采用|沿用|落实)[^。！？!?\n]{0,28}(?:\badvice\b|大纲|提纲|上文的安排|剧情提示|选项|前述指令|上面的指令|(?:最新|上一条|上面)的?建议)/iu;
const continueStory = /^(?:请|就|直接|接着|从这里|往下)*(?:继续(?:写作|写|推进|演出|编排|剧情|故事|上一段|上文)?|续写(?:剧情|故事|上文)?|推进(?:剧情|故事)|continue(?: the story)?)[。.!！\s]*$/iu;
const writingRequest = /^(?:请|就|这次|本楼|接下来|然后)*(?:让(?:男主角?|主角|玩家|\{\{user\}\})|(?:写|续写|描写|演出|编排)(?:一段|这一段|一下|下列|以下|接下来)|(?:我)?选(?:择)?(?:选项|第[一二三四五六七八九十\d]+(?:项|条|个(?:选项|建议))))/iu;
const waitOrRest = /^(?:我)?(?:先|直接|就)?(?:回(?:屋|房|牢房|单间))?(?:什么(?:也|都)不做|不做任何事|不行动|不作为|原地等待|原地休息|休息(?:一下|一会儿?|一个时段)?|睡觉|睡一觉|过夜|就寝|下一时段|跳过本时段|(?:等待?|等到|一直等|直接到|睡到)(?:下(?:一|个|一个)时段|放风结束|明早|明天|天亮|次日|晚饭|晚餐|宵禁))[。！!\s]*$/u;
const firstPersonAction = /^(?:(?:于是|接着|随后|然后)?(?:我|男主|主角|玩家)(?:便|就|先|慢慢|轻轻|默默|立刻|刚刚|再次|顺手|悄悄)*)(?:推开|拉开|举起|转身|走进|走向|走到|走出|退到|靠近|坐下|站起|抬起|点头|摇头|拿起|递给|敲门|环顾|看向|伸手|握住|摘下|拔出|蹲在|蹲下|掏出手机|(?:用手机)?拍(?:下|了张|了一张))/u;
const quotation = /^(?:“([\s\S]+)”|「([\s\S]+)」|『([\s\S]+)』|"([\s\S]+)")$/u;
// The evening clock and the caption filter must agree on an explicit rest.
// A question, quoted dialogue or an unrelated action stays in the scene.
export function explicitOvernightTurn(text){
  if(typeof text!=='string')return false;
  const action=text.trim().replace(/[。！!]+$/u,'').replace(/^我?(?:先|直接|就)?/u,'')
    .replace(/^吃完(?:晚?[饭餐])?(?:以后|后)?[，, ]*/u,'')
    .replace(/^回到?(?:自己的?)?(?:地下)?(?:屋|房间?|牢房|单间|监房|寝室)去?[，, ]*/u,'');
  return /^(?:睡觉|睡一觉|过夜|就寝|(?:一觉睡|睡|休息|等|一直等|等待|跳过)到?(?:明早|明天(?:早上|早晨|清晨)?|天亮|次日(?:清晨)?|第二天(?:早上|清晨)?))$/u.test(action);
}
// An actual dinner action can precede a separate, explicit return to bed.
// Require the player's own action and a complete final clause. Never turn a
// mention of sleep in a conversation, condition or future plan into a clock.
export function dinnerThenRest(text){
  if(typeof text!=='string' || explicitOvernightTurn(text))return false;
  const s=text.trim().replace(/[。！!]+$/u,'');
  if(!/^(?:(?:晚饭|晚餐|用餐|吃饭)(?:时|后|期间)[，, ]*)?我(?:先|顺手|主动)?(?:把|将|帮|替|收|端|拿|递|翻|吃|连同|和|与)/u.test(s) ||
     !/晚饭|晚餐|用餐|餐盘|碗筷|空碗/u.test(s) ||
     /[“”「」『』"‘’：:？?（）()【】<>]|如果|假如|要是|万一|不然|否则|的话|也许|说|问|打算|计划|准备|想要|能否|要不要|让|叫她|告诉|建议|商量/u.test(s))return false;
  const end=/[，,。；;！!\n]\s*(?:最后|然后|接着|随后|再)?(?:我)?(回[^，,。；;！!\n]{1,15}[，, ]*(?:睡|休息|等|就寝|过夜)[^，,。；;！!\n]*)$/u.exec(s);
  return Boolean(end && explicitOvernightTurn(end[1]));
}
export function speechContent(text) {
  return quotation.exec(text.trim())?.slice(1).find(Boolean) ?? text.trim();
}

// In daily scenes the player can describe their own character in third
// person. A parenthesized ADV instruction belongs to the writer, never the
// speech box. Do not turn mentions or questions about the player into moves.
function stagedAction(raw,name){
  if(/[（(]\s*(?:跳到|跳至|进入|转到|切到|接着|快进到)\s*adv\s*\d+(?:\.\d+)?\s*[）)]/iu.test(raw))return true;
  if(/[（(][^）)\n]{0,16}(?:内心|心想|心里想|心声)[^）)\n]*[）)]/u.test(raw))return true;
  const text=raw.replace(/^(?:于是|接着|随后|然后|说着)[，, ]*/u,'');
  if(!name || !text.startsWith(name) || /[?？“「『"：:]|是不是|要不要|如果|假如|要是|的话/u.test(text))return false;
  return /^(?:便|就|先|提前|径直|独自|悄悄|转身|默默|开始|打算)*(?:离开|离场|走出|走向|回到|回房|下楼|收拾|拿起|掏出|捣鼓|翻看|拨通|推开|拉开)/u.test(text.slice(name.length));
}
export function submittedPlayerSpeech(raw, name, {dailyDialogue=false}={}) {
  if (typeof raw !== 'string' || !raw.trim()) return;
  const clean=raw.replace(directionBlock,'').replace(/[（(【](?:OOC|场外|导演指令)\s*[:：][^）)】\n]*[）)】]/giu,'');
  const lines=[];
  for (const line of clean.split(/\r?\n/)) {
    const text=line.trim();
    const label=/^([^：:]{1,256})[：:]\s*(.+)$/u.exec(text);
    if (label && (label[1]===name || /^(?:玩家|男主|主角|我|user|\{\{user\}\})$/iu.test(label[1]))) {
      lines.push(label[2]);
      continue;
    }
    if (dailyDialogue && stagedAction(text,name) ||
        directionLabel.test(text) || followOutline.test(text) || continueStory.test(text) || writingRequest.test(text) ||
        waitOrRest.test(text) || explicitOvernightTurn(text)) continue;
    const spoken=/^(?:我|你|他)[^“「『"]{0,100}(?:说(?:道)?|问(?:道)?|回答(?:道)?|喊(?:道)?|补充(?:道)?)[：:，,\s]*([“「『"].+[”」』"])[。！\s]*$/u.exec(text);
    if (spoken) lines.push(speechContent(spoken[1]));
    else if (!/^(?:\*[^*]+\*|（[^（）]+）|\([^()]+\))$/u.test(text) && !firstPersonAction.test(text)) lines.push(line);
  }
  const literal=lines.join('\n');
  if (literal.trim()) return clean===raw ? literal : literal.trim();
}

// Keep the player's own text, including literal markup and line breaks. Reserve
// two lines in the original dialogue printer at every 16:9 stage size.
export function splitPlayerSpeech(text,{sentencePages=false,balanceTail=false}={}) {
  // Rehearsals put the question to a witness on its own page when it fits.
  // Existing chat bookmarks keep their original page boundaries by default.
  if(sentencePages){
    const sentences=String(text).match(/[^。！？!?…]*[。！？!?…]+[」』”’]*|[^。！？!?…]+$/gu)||[];
    const pages=[];
    let pending='';
    for(const sentence of sentences){
      if(pending && splitPlayerSpeech(pending+sentence).length>1){
        pages.push(...splitPlayerSpeech(pending));pending='';
      }
      pending+=sentence;
    }
    return [...pages,...splitPlayerSpeech(pending)];
  }
  const pages = [];
  let page = '', width = 0, line = 1;
  for (const glyph of String(text).replace(/\r\n?/g,'\n')) {
    const units = /^[\x20-\x7e]$/.test(glyph) ? 1 : 2;
    if (glyph === '\n' || width + units > 48) {
      if (line === 2) { pages.push(page); page = ''; line = 1; }
      else { line++; if (glyph === '\n') page += '\n'; }
      width = 0;
      if (glyph === '\n') continue;
    }
    page += glyph;
    width += units;
  }
  if (page) pages.push(page);
  // Keep the original two-line budget and page count. Give a stranded
  // sentence ending a few words from the previous page on new daily takes.
  if(balanceTail && pages.length>1 && !/[\r\n]/u.test(text) && textUnits(pages.at(-1))<=8){
    const prior=[...pages.at(-2)];
    if(prior.length>16){
      let split=prior.length-8;
      for(let i=prior.length-6;i>=prior.length-16;i--)
        if(/[，,。！？；：、]/u.test(prior[i-1])){split=i;break;}
      pages[pages.length-2]=prior.slice(0,split).join('');
      pages[pages.length-1]=prior.slice(split).join('')+pages.at(-1);
    }
  }
  return pages.filter(s => s.trim());
}

function glyphUnits(ch) {
  return /^[\x20-\x7e]$/.test(ch) ? 1 : 2;
}
function textUnits(str) {
  let w = 0;
  for (const ch of str) w += glyphUnits(ch);
  return w;
}

// Keep each non-debate Galgame dialogue page comfortably within ~2.6 lines
// (~29 Chinese chars/line => 152 half-width units = 76 Chinese chars) while
// preserving exact contiguous substrings and short pauses like 「……笨蛋。」.
export function splitGalPages(text, maxUnits = 152) {
  const src = String(text ?? '');
  if (!src.trim()) return [];
  if (!src.includes('\n') && textUnits(src) <= maxUnits) return [src];
  const sentenceTokens = src.match(/[^\n。！？!?…]+(?:[。！？!?…]+[”」』）)’"']*|\n|$)|[。！？!?…]+[”」』）)’"']*|\n/gu) || [src];
  const chunks = [];
  for (const tok of sentenceTokens) {
    if (tok === '\n') { chunks.push(tok); continue; }
    if (textUnits(tok) <= maxUnits) { chunks.push(tok); continue; }
    const clauses = tok.match(/[^；;，,、—]+(?:[；;，,、]+|——+|—+|\s*|$)|[；;，,、—]+/gu) || [tok];
    for (const cl of clauses) {
      if (textUnits(cl) <= maxUnits) { chunks.push(cl); continue; }
      let piece = '', w = 0;
      for (const ch of cl) {
        const u = glyphUnits(ch);
        if (piece && w + u > maxUnits) { chunks.push(piece); piece = ''; w = 0; }
        piece += ch; w += u;
      }
      if (piece) chunks.push(piece);
    }
  }
  const pages = [];
  let cur = '', curW = 0;
  for (const chunk of chunks) {
    if (chunk === '\n') {
      if (cur.trim()) pages.push(cur);
      cur = ''; curW = 0;
      continue;
    }
    const u = textUnits(chunk);
    if (cur && curW + u > maxUnits) {
      if (cur.trim()) pages.push(cur);
      cur = chunk; curW = u;
    } else {
      cur += chunk; curW += u;
    }
  }
  if (cur.trim()) pages.push(cur);
  return pages;
}
