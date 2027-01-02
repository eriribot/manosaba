// 世界书防剧透编译、单 API 手册裁切与原作剧情节选（仅处理当轮临时扫描数组，不改动原盘世界书）。
import {actorId,actorNames,protocolSections} from './manosaba-ai-protocol.js';
import {aiFloorVocabulary} from './manosaba-ai-vocabulary.js';
import {handbookLore,handbookSwitches} from './manosaba-handbook.js';
import {compileMsbTemplate,evalCondition,isMsbTemplate,parseMsbTemplate} from './msb-compiler.mjs';
import {compileMsbSceneEntry} from './msb-scene-dossier.mjs';
import {ruleSituation} from './msb-rule-policy.mjs';
import {loungeTitle,loungeFocus,loungeExcerpt} from './manosaba-lounge.js';
import {heardAccount} from './manosaba-adv-flow.js';
import {earlySetting} from './identity.mjs';

export const bookName = '魔裁百破 · 酒馆演出';
export const prefix = '[单API必开] ';

export function makeDirectorBook(terms) {
  return {name: bookName, extensions:{}, entries:protocolSections(terms).map(([label,content], index) => ({
    id:index, keys:[], comment:prefix + label, content, extensions:{position:1,prevent_recursion:true,ignore_budget:true}, enabled:true,
    constant:true, insertion_order:100-index, position:'after_char',
  }))};
}

// Only replace our shipped copy. In particular, a renamed, edited or muted
// page is the player's, even if another card uses the same numeric UID.
const publicMap='地下一层有监房、地下过道与惩罚室。一层有会客厅、食堂、医务室与通往室外的出口。二层有图书室和娱乐室。未揭露的房间保留未知标记。按本分支的地图和图鉴行动。';
// Exact r27 insertion relative to the older portraits. A changed menu or
// even a single private annotation makes the entire page ineligible.
const mealUpdate="食堂虽为自助取餐，但看守端出的日常饭菜一律是颜色诡异、黏糊糊看不出原料、极其难吃的糊状物（仅偶尔附带一颗完整苹果等水果；除橘雪莉觉得还不错、二周目希罗靠礼仪硬咽外，其余少女普遍皱眉嫌难吃），这是暗中操控这座监牢的策划者故意指示看守长期克扣伙食、借以累积精神压力并催化魔女化的手段（真身未揭晓前绝不点名是谁；严禁把监牢日常食堂写成丰盛美味的洋馆大餐）。只有后续剧情实际探索进入隐蔽的地下／后方物资仓库或秘密通路时，才可能翻出成堆储备罐头（其中大半竟也是那种可怕糊状食物的罐头，只能勉强搜寻其他罐头或面粉白糖等少量食材），此前不得凭空端出美食或提前剧透仓库与真凶。";
let currentManual;
function shippedManual(embedded,row){
  // A linked 102-entry book and an older portrait can carry different
  // revisions. Accept an exact shipped match from either; respect edits.
  const matches=e=>{
    if(e.id!==row.uid || e.comment!==row.comment)return false;
    if(e.content===row.content)return true;
    if(row.uid!==101 || row.comment!=='监牢世界观与明暗规则' || !row.content?.includes(mealUpdate))return false;
    return e.content===row.content.replace('宵禁锁门且禁交谈。'+mealUpdate,'宵禁锁门且禁交谈。');
  };
  return embedded.entries?.some?.(matches) || (currentManual??=makeDirectorBook(aiFloorVocabulary).entries).some(matches);
}
// r26 and older cards placed the action example in the manual itself.
// Recognise those exact rows, without treating edited manuals as stock.
const oldActionRow='| 玩家选项 | `选项|先去检查画室的调色盘。` | 楼末列出供玩家直接点选的行动（最多 8 条） |';
const oldActionExample='选项|追问典狱长口中的“变数”\n选项|先安抚情绪紧绷的亚里沙';
function shortManual(row,content,scene,capacity,embedded){
  const template=(currentManual??=makeDirectorBook(aiFloorVocabulary).entries)[row.uid];
  if(!template || template.comment!==row.comment)return content;
  const prior=row.uid===0 && row.content.includes('无新事实时省略。') &&
    embedded.entries?.some(e=>e.id===0 && e.comment===row.comment && e.content===row.content);
  const legacy=prior && row.content.includes(oldActionRow) && row.content.includes(oldActionExample);
  if(!prior && template.content!==row.content)return content;
  // At intermediate sizes the large asset tables crowd out the turn even
  // when ST accepts all five pinned rows. Retain the worked court example.
  if((row.uid===4 && capacity>=12288) || (row.uid===0 && capacity>=15360))return content;
  const lines=content.split('\n');
  const oldChoice=legacy?'\n楼末留给玩家做选择时，每个行动独占一行，写成 选项|行动。':'';
  if(capacity<8704){
    if(row.uid===0)return '在 <ManosabaPlay> 内逐行写 旁白|动作、玩家|台词、角色全名|台词。角色带参对白示例 樱羽艾玛|表情=坚定|我有异议！ 心声用 角色全名|心声|（原话）。玩家发言只用本人指定的原句，正文结束写 </ManosabaPlay>，结算和进度在块外。'+oldChoice;
    if(row.uid===1 && capacity<7168)return '全员通用表情有平静、高兴、生气、沉思、惊讶、害怕、哭泣、脸红。脸色可用冒汗、泛红、平复，脸色发白仅限极度惊惧或崩溃。';
    if(row.uid===2 && scene.loungePart && capacity<7168)return '场景|会客厅　当前仍在会客厅。';
    if(row.uid===2 && scene.inCourt)return '场景|审判庭　留在庭内。';
    if(row.uid===2 && capacity<7168)return '场景|名称　只切换至已开放且实际抵达的地点，例如牢房、会客厅、食堂、医务室、图书室。';
    if(row.uid===3)return '音乐|曲名　可选 日常、清晨相伴、现场搜查。停止用 音乐|无。';
    if(row.uid===4 && !scene.inCourt)return lines.find(s=>s.startsWith('- 赴庭与开庭')) || content;
    if(row.uid===4 && capacity<7168)return lines.filter(s=>/^- 赴庭与开庭|^\| (?:审问开始|主动质证|举证)|^- \*\*举证规则/u.test(s)).join('\n');
  }
  switch(row.uid){
    case 0:return lines.filter(s=>/^(?:> 每条助手|\| (?:切换日常|旁白|角色对白|角色带参|角色心声|角色画外|日常走位)|- (?:玩家发言|主角身份|普通闲聊))/u.test(s)).join('\n')+oldChoice;
    case 1:return lines.filter(s=>s.startsWith('- **全员通用') ||
      s.startsWith('| ') && scene.cast?.includes(s.split('|')[1].trim())).join('\n');
    case 2:return content.split('## 原作 CG')[0].trim();
    case 3:{
      const names=lines.map(s=>s.match(/^\| (?:日常与羁绊|探索与悬疑|审判与对峙) \| ([^|]+) \|/u)?.[1]).filter(Boolean);
      return names.length?'音乐|曲名　可选 '+names.join('、')+'。停止用 音乐|无。':content;
    }
    case 4:return lines.filter(s=>/^- 赴庭与开庭|^\| (?:进入\/离开|开庭与巡席)/u.test(s) ||
      scene.inCourt && /^(?:\| (?:审问开始|集中白字|主动质证|举证|搭档异议|案情再演)|- \*\*举证规则)/u.test(s)).join('\n');
    default:return content;
  }
}
function applyHandbook(entries,world,embedded,handbook,scene,manualCapacity) {
  const source=embedded.entries?.find?.(e=>e.id===105);
  const pages=handbookSwitches(handbook);
  for(const [index,row] of entries.entries()){
    if(row.world!==world || row.disable)continue;
    // The single-API manual and the opening cast can fill ST's scan budget
    // before the clock rule. Pin just the active shipped protocol on this
    // temporary scan. Custom, unlinked and muted rows keep their own flags.
    if(scene?.timed && row.uid===104 && row.constant && !row.ignoreBudget &&
       row.comment==='玩家主体权、隐藏真凶与庭审数值铁律' &&
       row.content?.includes('【剧情日历与报时边界】') && shippedManual(embedded,row)){
      entries[index]={...row,ignoreBudget:true};
      continue;
    }
    if(manualCapacity && manualCapacity<7168 && row.uid===109 && row.constant &&
       row.comment==='玩家行动选项（单/双API通用）' && row.content?.startsWith('【楼末玩家选项】') &&
       shippedManual(embedded,row)){
      // Keep the syntax and exclusions verbatim. Omit the dual-API
      // placement advice and sample answers in a tight single-API turn.
      const content=row.content.split('\n示例：\n')[0].replace(/^- 双 API 模式：[^\n]*\n/mu,'');
      entries[index]={...row,content};
      continue;
    }
    // The base setting must not answer the mystery in a heading. Only the
    // selected scene can supply the warden's remark or the outdoor evidence.
    if(scene?.privateGrounds && [101,102].includes(row.uid) && typeof row.content==='string' &&
       shippedManual(embedded,row)){
      const content=row.uid===101 && row.comment==='监牢世界观与明暗规则'
        ?row.content.replace('【孤岛监牢】与外界彻底隔绝','【监牢】与外界彻底隔绝')
          .replace('【魔女审判与行动边界】岛上发生命案','【魔女审判与行动边界】监牢发生命案')
        :row.uid===102 && row.comment==='男主登岛定位与典狱长将错就错协议'
          ?row.content.replace('绝不放见过监牢真相的外人离岛','绝不放见过监牢真相的外人离开'):row.content;
      if(content!==row.content)entries[index]={...row,content};
    }
    if(row.uid===1 && !(scene?.yukiAwakened>=1) && row.comment?.startsWith(prefix) &&
       typeof row.content==='string' &&
       shippedManual(embedded,row)){
      const content=row.content.replace('整身图（月代雪、','整身图（')
        .replace(/^\|[ \t]*月代雪[ \t]*\|[^\n]*\n?/gmu,'');
      if(content!==row.content)entries[index]={...row,content};
    }
    // Even the single-API examples and asset menu must respect the same
    // map switch. Only touch an unedited manual in this temporary scan.
    if(pages.Map?.F2!==2 && [0,2,4].includes(row.uid) && row.comment?.startsWith(prefix) &&
       shippedManual(embedded,row)){
      const content=row.content.replace('先去检查画室的调色盘。','先去翻看图书室的借阅记录。')
        .replace('画室的痕迹','现场的痕迹').replace('、诺亚的画室、昏暗的画室','').replace('、窗边的画室','');
      if(content!==row.content)entries[index]={...row,content};
    }
    if(manualCapacity && row.comment?.startsWith(prefix) && row.uid>=0 && row.uid<5){
      const visible=entries[index];
      const content=shortManual(row,visible.content,scene ?? {},manualCapacity,embedded);
      if(content && content!==visible.content)entries[index]={...visible,content};
    }
    if(row.uid!==105 || row.comment!=='监牢三层空间志与官方牢房真表' ||
       row.content!==publicMap)continue;
    const copy={...row,content:handbookLore(pages)};
    // Preserve custom triggers. Let ST do its normal word/budget/recursion scan.
    if(Array.isArray(row.key) && JSON.stringify(row.key)===JSON.stringify(source?.keys)){
      const keys=row.key.filter(key=>key!=='画室' || pages.Map?.F2===2);
      keys.push('图鉴');
      if(pages.Rule)keys.push('规定','规则','放风','宵禁');
      if(pages.Note)keys.push('记录','笔记');
      copy.key=[...new Set(keys)];
    }
    entries[index]=copy;
  }
}

// Several scenes share one row. Use only the exact heading reached by
// the stage. A missing or ambiguous heading never grants the whole row.
const dailyUid={
  Adv06:312,Adv07:312,Adv08:312,Adv09:312,
  Adv10:313,Adv12:313,Adv13:313,Adv14:313,Adv15:313,Adv16:313,Adv17:313,
  Adv18:314,Adv19:314,Adv20:314,Adv22:314,
};
function dailyExcerpt(row,focus,scene){
  if(!Object.hasOwn(dailyUid,focus) || dailyUid[focus]!==row.uid || typeof row.content!=='string')return '';
  // The infirmary choice belongs to an actual outing, never a free keyword.
  if(focus==='Adv09' && scene.caseChapter!=='Act01_Chapter01')return '';
  const sections=row.content.split(/(?=【\s*(?:Adv|Trial)\s*\d)/iu);
  const matches=sections.filter(s=>s.startsWith('【'+focus+' ·'));
  if(matches.length!==1)return '';
  const [header,...rest]=matches[0].trim().split(/\r?\n/u);
  if(!/^【Adv\d{2} · [^【】\r\n]{1,72}】$/u.test(header) || /[<>]|\{\{|\}\}/u.test(matches[0]))return '';
  const lines=[];
  for(let line of rest){
    if(scene.heardAccount && line.startsWith(scene.heardAccount))
      line=line.replace(/^[^。]*。/u,'');
    // Don't resolve AnAn's escort or a stream the player never opened.
    if(focus==='Adv09' && /^数名少女/u.test(line))break;
    if(focus==='Adv14' && scene.wardSafe){
      line=line.replace('医务室为安安、','医务室为');
      if(line.startsWith('安安在床'))line=line.match(/蕾雅经由过道.+$/u)?.[0] || '';
    }
    if(focus==='Adv15' && scene.alisaFree){
      if(!line.startsWith('第2天'))continue;
      line=line.replace('、亚里沙。','。');
    }
    if(focus==='Adv22' && !scene.watchStream){
      const notice=line.match(/手机传出可可声音，直播开始。/u);
      if(!notice)continue;
      line=notice[0];
    }
    if(focus==='Adv17' && !line.startsWith('此时手机显示'))continue;
    if(focus==='Adv16' && scene.alisaFree)line=line.replace('刚出惩罚室的亚里沙','亚里沙');
    if(focus==='Adv19')line=line.replace('（大半天消耗在与看守捉迷藏上）','').replace('梅露露担心她被追赶，','梅露露');
    if(focus==='Adv20' && scene.entertainment && !line.startsWith('四人跟至') && !line.startsWith('沙发旁观'))continue;
    line=line.split(/(?:关键)?选项[：:]/u)[0].replace(/（(?:触发)?魔女图鉴更新）/gu,'').trim();
    if(line && !/Bad\s*End|正线下|分支结局/iu.test(line))lines.push(line);
  }
  const title=focus==='Adv15' && scene.alisaFree?'【Adv15 · 地下惩罚室外】':header;
  return lines.length?[title,...lines].join('\n'):'';
}
// Replace only the known icebreaker in the temporary scan. The warden can
// answer the player, but checking 000 must wait until the handset scene.
function icebreaker(row,focus,scene){
  const part=scene.loungePart;
  if(row.uid!==102 || row.disable || row.comment!=='男主登岛定位与典狱长将错就错协议' ||
     !((focus==='Adv05' && part) || focus==='Adv06'))return row;
  const match=/^【开局破冰与差异化戒备】初醒会客厅阶段，.*?避免卡死在无限自证。/mu;
  if(typeof row.content!=='string' || !match.test(row.content))return row;
  const known=scene.loungePhone===2;
  const intro=known?'她们核对过男主的身份，别再让他自证。':
    part<3?'大家仍有疑问。男主若喊典狱长，它可简短应声，随即接回眼前的险情。':
    part===3?'读到图鉴时当场核对 000 号词条。':'沿用此前的核对结果，别再安排一次身份盘问。';
  return {...row,content:row.content.replace(match,'【开局破冰与差异化戒备】'+intro)};
}
function currentSection(arrays,world,focus,scene){
  let chosen;
  for(const entries of arrays){
    for(let i=entries.length-1;i>=0;i--){
      const row=entries[i];
      if(row.world!==world)continue;
      if(row.uid===102){entries[i]=icebreaker(row,focus,scene);continue;}
      // An older MVU preset may re-enable the shipped compatibility receipt.
      // Its obsolete instructions are redundant even when the book was renamed.
      if(row.uid===106 && row.comment==='[mvu_update]百破 · 行动回执' && typeof row.content==='string'){
        const content=row.content
          .replace(/^只记录本楼已经发生的变化。没有变化就省略事件块。需要记录时在正文或演出块后另附 <StoryEvent>\[\.\.\.\]<\/StoryEvent> 数组。\r?\n/u,'')
          .replace(/^有实质变化才写，全部合用一个 <StoryEvent> 数组。/mu,'')
          .replace(/^正文或演出块之后另起一行。每楼恰好一个 <StoryEvent>.*$/mu,'');
        if(content!==row.content)entries[i]={...row,content};
        continue;
      }
      if(row.uid===0 && row.comment?.startsWith(prefix) && typeof row.content==='string'){
        // Replace just the obsolete shipped hints. The active writer request
        // supplies one contract for both APIs. Keep unrelated manual edits.
        entries[i]={...row,content:row.content
          .replace('每条助手回复输出且只输出一个完整的','每条助手回复的剧情正文使用一个完整的')
          .replace('不写块外多余解释。','结算和进度在演出块外。')
          .replace('如本楼产生新事实事件，在 \x60</ManosabaPlay>\x60 后另附可选 \x60<StoryEvent>[...]</StoryEvent>\x60 JSON 数组。','')
          .replace('## 可选 \x60<StoryEvent>\x60 事件格式','## 舞台事件格式')
          .replace('另写可选 \x60<StoryEvent>[...]</StoryEvent>\x60（最多 32 项），只记本楼已发生事实，无新事实时省略。','按本楼结算规则写事件数组（最多 32 项）。')
          .replace('- 普通闲聊、口头计划与待选行动不发 \x60<StoryEvent>\x60；','- 普通闲聊、口头计划与待选行动不计变化。')
          .replace(/^- 支持的 \x60action\x60：\x60trust\x60（建立信任）[^\n]*\n/gmu,'')
          .replace(/^- 男主确实在本楼锻炼能力时，记 [^\n]*只填发生变化的字段。\r?\n/gmu,'')
          .replace(/^- \x60trust\x60 的 \x60level\x60 取 [^\n]*门槛由舞台真代码结算。\r?\n/gmu,'')
          .replace(/\x60{3}json\r?\n<StoryEvent>\[\{"action":"trust","id":"樱羽艾玛","level":"mid","witnesses":\[.*?<\/StoryEvent>\r?\n\x60{3}/gu,'')
          .replace(/；\x60clock\x60[^\n]*/gu,'。').replace(/,\{"action":"clock","period":"傍晚"\}/gu,'')};
      }
      if(!plotEntry(row))continue;
      entries.splice(i,1);
      if(chosen || !focus || !(row.comment?.startsWith('1-1 ') || dailySource(row)))continue;
      if(focus==='Adv06' && scene.cellBreak)continue;
      if(focus==='Adv08' && scene.afterDinner)continue;
      if(focus==='Adv05' && (row.uid!==131 || scene.dynamicRules && !scene.loungePart))continue;
      const content=focus==='Adv05'?loungeExcerpt(row.content,scene.loungePart ?? 1,scene.loungeBeat,scene.loungePhone):
        dailyExcerpt(row,focus,scene);
      if(!content)continue;
      chosen={...row,disable:false,constant:true,comment:'当场参考 · '+focus,content,
        ignoreBudget:true,preventRecursion:true,excludeRecursion:true};
      entries.splice(i,0,chosen);
    }
  }
}

// No user text or arbitrary dossier properties in the pinned opening. Invalid
// versions are unknown, not the highest revision (which could reveal a case).
const profileLimits={Ema:8,Hiro:4,AnAn:10,Noah:13,Leia:9,Miria:10,Margo:7,Nanoka:11,
  Alisa:11,Sherry:9,Hanna:11,Coco:10,Meruru:10,Yuki:0,Warden:2,Jailer:2};
export function sanitizeLoreState(raw){
  if(!raw || typeof raw!=='object' || Array.isArray(raw))return;
  const clean={};
  const revision=(n,max)=>Number.isInteger(n) && n>0 && n<=max;
  if(raw.meruruExposed===true)clean.meruruExposed=true;
  if(revision(raw.yukiAwakened,3))clean.yukiAwakened=raw.yukiAwakened;
  if(Array.isArray(raw.blockedCases)){
    const ids=raw.blockedCases.filter(id=>typeof id==='string' && /^(?:1-[1-5]|2-[1-4])$/u.test(id));
    if(ids.length)clean.blockedCases=[...new Set(ids)];
  }
  for(const id of actorNames.keys()){
    const p=raw.characters?.[id];
    if(!p || typeof p!=='object' || Array.isArray(p))continue;
    const entry={};
    if(revision(p.profile,profileLimits[id]))entry.profile=p.profile;
    if(revision(p.gates_cleared,3))entry.gates_cleared=p.gates_cleared;
    for(const field of ['affection','trust','obsession','witch_factor','bond_overwrite']){
      const value=p[field];
      if(Number.isFinite(value) && value>0 && value<=100)entry[field]=value;
    }
    if(Number.isInteger(p.vigilance) && p.vigilance>=0 && p.vigilance<=100 && p.vigilance!==30)
      entry.vigilance=p.vigilance;
    if(['dead','missing','sequestered'].includes(p.fate))entry.fate=p.fate;
    if(Object.keys(entry).length)(clean.characters??={})[id]=entry;
  }
  for(const key of ['Sherry_Hanna','Ema_Hiro','AnAn_Noah']){
    const n=raw.pairs?.[key];
    if(Number.isInteger(n) && n>=0 && n<=100)(clean.pairs??={})[key]=n;
  }
  if(Object.keys(clean).length)return clean;
}

function guardPlotEntries(arrays,world,playthrough,chapter,blocked){
  for(const entries of arrays){
    for(let i=entries.length-1;i>=0;i--){
      const row=entries[i];
      if(row.world!==world)continue;
      const m=/^([12])-(\d+) 原作剧情/u.exec(row.comment);
      if(!m)continue;
      if(Number(m[1])>playthrough || Number(m[1])===playthrough && Number(m[2])>chapter ||
        blocked.has(m[1]+'-'+m[2]))entries.splice(i,1);
    }
  }
}

// Act02 Adv01–04 still carry the previous ending's handbook (state 59).
// The first independent revisions are those issued at Adv05 (state 60).
// Ignore stale pages locally. Never grant the next revision ahead of time.
const secondOpening={Ema:4,Hiro:2,AnAn:4,Noah:7,Leia:3,Miria:5,Margo:3,
  Nanoka:5,Alisa:5,Sherry:5,Hanna:5,Coco:3,Meruru:4};
export function currentLoreProfile(id,profile,playthrough,chapter) {
  if(!Number.isInteger(profile) || profile<1 || profile>profileLimits[id])return 0;
  return playthrough===2 && chapter===1 && profile<(secondOpening[id] ?? 1) ? 0 : profile;
}

const sceneCoordinationUid = 199;
const sceneCoordinationRule = [
  '【群像判断原则】',
  '判断每个人的言行时，把她对男主的私人态度、对眼前事情的判断，以及此刻愿不愿意公开表态分开处理，不按好感自动划阵营。',
  '亲近男主的人发现证词有漏洞也会追问，戒备男主的人见到物理证据也会按事实作证；没有依据的立场先留白。',
].join('\n');

const actorAliases = [
  ['Ema', ['樱羽艾玛', '艾玛']],
  ['Hiro', ['二阶堂希罗', '希罗']],
  ['AnAn', ['夏目安安', '安安']],
  ['Noah', ['城崎诺亚', '诺亚']],
  ['Leia', ['莲见蕾雅', '蕾雅']],
  ['Miria', ['佐伯米莉亚', '米莉亚']],
  ['Margo', ['宝生玛格', '玛格']],
  ['Nanoka', ['黑部奈叶香', '奈叶香']],
  ['Alisa', ['紫藤亚里沙', '亚里沙']],
  ['Sherry', ['橘雪莉', '雪莉']],
  ['Hanna', ['远野汉娜', '汉娜']],
  ['Coco', ['泽渡可可', '可可']],
  ['Meruru', ['冰上梅露露', '梅露露']],
  ['Yuki', ['月代雪', '小雪']],
  ['Warden', ['典狱长']],
  ['Jailer', ['看守']],
];

// A phone contact can be the focus of a conversation without being on
// camera. Recognize only a directed contact, not a name in a recollection.
export function cellContacts(text){
  if(typeof text!=='string' || !/内网|手机|电话|通话|消息|短信|拨给|拨通|私聊|私信/u.test(text))return [];
  const parts=text.split(/[。！？!?；;\n，,]/u).filter(s=>
    !/不(?:想|会|要|用|再|准备|打算)?(?:给|跟|和|去|联系|打|发|拨|想)|没有|没给|别给|如果|要是|是否|能不能|要不要|打算|假如|想起|曾经|刚才/u.test(s));
  return actorAliases.filter(([id,names])=>id!=='Warden' && id!=='Jailer' &&
    parts.some(s=>names.some(name=>{
      const i=s.indexOf(name);
      if(i<0)return false;
      const before=s.slice(0,i),after=s.slice(i+name.length);
      return /(?:联系|安慰|私聊|私信|拨给|回拨|拨通|接听|打给|发给)(?:一下|一下子|了)?$/u.test(before) ||
        /[给跟和向与对]$/u.test(before) && /^(?:通话|打(?:了?个)?电话|发(?:了|送)?(?:一条|条|个)?(?:消息|短信|私信)|聊)/u.test(after);
    }))).map(([id])=>id);
}

function mentionedActorIds(text, aliveIds) {
  if (typeof text !== 'string' || !text.trim()) return [];
  const hits = [];
  for (const [id, names] of actorAliases) {
    if (!aliveIds.has(id)) continue;
    let earliest = Infinity;
    for (const label of names) {
      const pos = text.indexOf(label);
      if (pos >= 0 && pos < earliest) earliest = pos;
    }
    if (earliest < Infinity) hits.push({ id, pos: earliest });
  }
  hits.sort((a, b) => a.pos - b.pos);
  return hits.map((h) => h.id);
}

function bondActorFromScene(scene) {
  const direct = typeof scene?.bondActor === 'string' ? actorId(scene.bondActor.trim()) || scene.bondActor.trim() : '';
  if (direct && actorNames.has(direct)) return direct;
  const cue = scene?.originalCue;
  if (cue === 'rehearsal') return 'Leia';
  const m = typeof cue === 'string' && /^memory\.([A-Za-z]+)$/u.exec(cue);
  return m && actorNames.has(m[1]) ? m[1] : '';
}

export function selectSceneFocus(scene, aliveIds, playthrough, inCourt) {
  const castAlive = Array.isArray(scene?.cast)
    ? [...new Set(scene.cast.map((name) => actorId(typeof name === 'string' ? name.trim() : '')).filter((id) => aliveIds.has(id)))]
    : [];
  const bondId = bondActorFromScene(scene);
  if (bondId && aliveIds.has(bondId)) {
    return { focus: new Set([bondId]), intimate: true, narrowScan: true, bondId };
  }

  const explicit = Array.isArray(scene?.focusActors)
    ? scene.focusActors.map((name) => actorId(typeof name === 'string' ? name.trim() : '') || name).filter((id) => aliveIds.has(id))
    : [];
  const mentioned = mentionedActorIds(scene?.playerText, aliveIds);

  if (inCourt) {
    const maxFocus = Number.isInteger(scene?.maxFocus) ? Math.max(1, scene.maxFocus) : 4;
    const focus = new Set();
    const partner = playthrough === 2 ? 'Hiro' : 'Ema';
    if (aliveIds.has(partner)) focus.add(partner);
    for (const id of [...explicit, ...mentioned]) {
      if (focus.size >= maxFocus) break;
      if (id !== 'Warden' && id !== 'Jailer') focus.add(id);
    }
    return { focus, intimate: false, narrowScan: false, bondId: '' };
  }

  const isPrivateRoom = castAlive.length >= 1 && castAlive.length <= 2 && scene?.groupScene !== true;
  if (isPrivateRoom) {
    const maxFocus = Number.isInteger(scene?.maxFocus) ? Math.max(1, scene.maxFocus) : 2;
    const focus = new Set();
    for (const id of [...castAlive, ...explicit, ...mentioned]) {
      if (focus.size >= maxFocus) break;
      focus.add(id);
    }
    return { focus, intimate: castAlive.length === 1, narrowScan: true, bondId: '' };
  }

  const maxFocus = Number.isInteger(scene?.maxFocus) ? Math.max(0, scene.maxFocus) : 2;
  const focus = new Set();
  for (const id of [...explicit, ...mentioned]) {
    if (focus.size >= maxFocus) break;
    if (id !== 'Warden' && id !== 'Jailer') focus.add(id);
  }
  return { focus, intimate: false, narrowScan: false, bondId: '' };
}

const changeNames={trust:'增加信任',distrust:'产生疑虑',affection:'增进好感',hurt:'受伤疏远'};
const usableQuote=s=>typeof s==='string' && s.length<=120 && s.trim() &&
  !/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}<>{}|]|StoryEvent|JSONPatch|ManosabaPlay/iu.test(s);
function pastExchanges(name,rows,earlyGrounds){
  if(!Array.isArray(rows))return [];
  const result=[];
  for(const row of rows.slice(0,2)){
    if(!row || typeof row.action!=='string' || !Object.hasOwn(changeNames,row.action) || !usableQuote(row.reply))continue;
    // A recovered memory and the history that can supersede it must have
    // the same public wording. Preserve the original in the branch ledger.
    const project=t=>earlyGrounds?earlySetting(t):t;
    const reply=project(row.reply);
    const cause=['男主','旁白'].includes(row.role) && usableQuote(row.cause) ? project(row.cause) : '';
    const gesture=cause && usableQuote(row.gesture) && row.gesture.startsWith(name) ? project(row.gesture) : '';
    const lead=cause ? row.role+'「'+cause+'」'+(gesture?'旁白「'+gesture+'」':'')+'随后' : '';
    const changed=reply!==row.reply || cause && cause!==row.cause || gesture && gesture!==row.gesture;
    const line='往事（'+changeNames[row.action]+(changed?'，略去未经查证的方位':'')+'，仅供理解反应，勿复述或重算）'+lead+name+'「'+reply+'」';
    result.push({line,name,reply,cause,role:row.role,...(gesture && {gesture})});
  }
  return result;
}

// Check what actually survived history truncation. A summary, another
// character's line or an incomplete exchange cannot replace this evidence.
export function dedupeExchanges(chat,notes){
  if(!Array.isArray(chat) || !notes?.length)return;
  const history=chat.filter(m=>m?.role==='assistant' && typeof m.content==='string')
    .map(m=>m.content.split(/\r?\n/u).map(s=>s.trim()));
  const signed=(s,who,text)=>s.startsWith(who) && ['：',':','|'].includes(s[who.length]) &&
    s.slice(who.length+1).trim()===text;
  for(const {line,name,reply,cause,role,heading,gesture} of notes){
    const present=history.some(rows=>{
      let seen=!cause,moved=!gesture;
      for(const row of rows){
        if(seen && moved && signed(row,name,reply))return true;
        if(seen && gesture && (row===gesture || signed(row,'旁白',gesture)))moved=true;
        if(!seen && (role==='旁白' ? row===cause || signed(row,'旁白',cause) :
          role==='男主' && (signed(row,'玩家',cause) || signed(row,'男主',cause))))seen=true;
      }
      return false;
    });
    if(!present)continue;
    for(const m of chat){
      // Izumi wraps world information as a user turn. Identify our own
      // exact dossier header and single inserted line, never a player echo.
      if(!['system','user'].includes(m?.role) || typeof m.content!=='string' || !heading)continue;
      const start=m.content.indexOf(heading);
      if(start<0)continue;
      const at=m.content.indexOf('\n'+line,start+heading.length);
      const end=at+1+line.length;
      if(at<0 || end<m.content.length && m.content[end]!=='\n')continue;
      m.content=m.content.slice(0,at)+m.content.slice(end);
      break;
    }
  }
}

// Compile <msb-*> character source entries on the temporary scan arrays only.
function compileCharacterLore(arrays, world, handbook, scene, playthrough, chapter, blocked, optionalPages) {
  const in_court = typeof scene?.inCourt === 'boolean'
    ? scene.inCourt
    : Boolean(scene?.stageMode === '审判庭' || scene?.casePhase === '审判' || scene?.casePhase === '审问');
  const f2_studio_unlocked = handbookSwitches(handbook).Map?.F2 === 2;
  // observeBook keeps the fact once learned, even across the Act 2 reset.
  // Rescuing Meruru can preserve the fresh v4/v5 cover past chapter one.
  const hiddenAgain = playthrough===2 && (chapter===1 || blocked.has('2-1')) &&
    (scene?.characterStates?.Meruru?.profile ?? 0)<6;
  const meruru_exposed = scene?.meruruExposed===true && !hiddenAgain;
  const yuki_awakened = Number.isInteger(scene?.yukiAwakened) ? scene.yukiAwakened : 0;
  const sceneMode = scene?.dossierMode === 'scene';
  const castIds = new Set(
    Array.isArray(scene?.cast)
      ? scene.cast.map(name => actorId(typeof name === 'string' ? name.trim() : '')).filter(Boolean)
      : [],
  );

  // First pass: parse templates & build per-character state so scene-layered
  // mode can determine alive roster, focus actors, and peer names accurately.
  const staged = [];
  const aliveIds = new Set();
  const peerNames = [];
  for (const entries of arrays) {
    for (let i = entries.length - 1; i >= 0; i--) {
      const row = entries[i];
      if (row?.world !== world || !isMsbTemplate(row.content)) continue;
      const parsed = parseMsbTemplate(row.content);
      if (parsed.errors.length > 0) {
        entries.splice(i, 1);
        continue;
      }
      const cs = scene?.characterStates?.[parsed.meta.id] || {};
      const state = {
        playthrough,
        chapter,
        in_court,
        f2_studio_unlocked,
        meruru_exposed,
        yuki_awakened,
        profile: currentLoreProfile(parsed.meta.id,cs.profile,playthrough,chapter),
        gates_cleared: Number.isInteger(cs.gates_cleared) ? cs.gates_cleared : 0,
        affection: Number.isFinite(cs.affection) ? cs.affection : 0,
        trust: Number.isFinite(cs.trust) ? cs.trust : 0,
        vigilance: Number.isFinite(cs.vigilance) ? cs.vigilance : 30,
        obsession: Number.isFinite(cs.obsession) ? cs.obsession : 0,
        witch_factor: Number.isFinite(cs.witch_factor) ? cs.witch_factor : 0,
        bond_overwrite: Number.isFinite(cs.bond_overwrite) ? cs.bond_overwrite : 0,
        fate: typeof cs.fate === 'string' ? cs.fate : 'alive',
      };
      if(blocked.size){
        parsed.secrets=parsed.secrets.filter(({id})=>{
          const m=/_case_([12])_(\d+)$/u.exec(id);
          return !m || !blocked.has(m[1]+'-'+m[2]);
        });
      }
      staged.push({ entries, row, parsed, state });
      const unlocked = !parsed.meta.require_unlock || evalCondition(parsed.meta.require_unlock, state);
      if (unlocked && !['dead', 'missing', 'sequestered'].includes(state.fate)) {
        aliveIds.add(parsed.meta.id);
        if (castIds.has(parsed.meta.id)) peerNames.push(parsed.meta.name);
      }
    }
  }

  const focusPlan = sceneMode ? selectSceneFocus(scene, aliveIds, playthrough, in_court) : null;
  const current=sceneMode && scene.dynamicRules && {...scene,present:castIds};
  const mentioned=current && new Set(mentionedActorIds(scene.playerText,aliveIds));
  const notes=[];
  const recall=current && scene.relationshipMemories;
  const selected=new Set(recall ? [...new Set([...mentioned,...focusPlan.focus,...castIds])]
    .filter(id=>aliveIds.has(id) && (castIds.has(id) || focusPlan.focus.has(id)) && recall[id]?.length &&
      (!scene.soloReturn || scene.contacts?.includes(id))).slice(0,2) : []);
  let compiledAnyInSceneMode = false;

  for (const item of staged) {
    const { entries, row, parsed, state } = item;
    const index = entries.indexOf(row);
    if (index < 0) continue;
    const isFocus = Boolean(focusPlan?.focus.has(parsed.meta.id));
    const options=sceneMode && {
      tier:isFocus?'focus':'compact',
      intimate:Boolean(focusPlan?.intimate && isFocus),
      singleFocus:Boolean(focusPlan?.focus.size===1 && isFocus),
      situation:current?ruleSituation(parsed.meta.id,current,focusPlan,mentioned):undefined,
      peerNames,
    };
    const compiled=options?compileMsbSceneEntry(parsed,state,options):compileMsbTemplate(parsed,state);
    if (compiled.status === 'locked' || !compiled.text || /<\/?msb-[a-z-]+/u.test(compiled.text)) {
      entries.splice(index, 1);
      continue;
    }
    if (sceneMode) compiledAnyInSceneMode = true;
    const present = compiled.status === 'alive' && (castIds.has(parsed.meta.id) || Boolean(focusPlan?.bondId === parsed.meta.id) || isFocus);
    if(current && scene.soloReturn && !mentioned.has(parsed.meta.id) ||
       current && scene.loungePart && compiled.status==='alive' && !present){
      // Do not summon the warden (or a departed actor) via greeting keywords.
      entries.splice(index,1);
      continue;
    }
    const copy = { ...row, disable: false, constant: present, content: compiled.text };
    if(current && present){
      const values=[];
      if(state.trust || state.affection || selected.has(parsed.meta.id))
        values.push('信任'+state.trust,'好感'+state.affection,'已解心锁'+state.gates_cleared);
      values.push('警戒'+state.vigilance+(state.vigilance>=60?'，仍在提防男主':state.vigilance<30?'，已放松戒备':''),
        '独占欲'+state.obsession);
      if(state.affection>=18 && state.trust>=15 && state.vigilance<50)values.push('心意亲近且愿意依靠');
      else if(state.affection>=15 && state.vigilance>=50)values.push('私心喜欢男主，却怀疑他有所隐瞒');
      else if(state.affection>=15 && state.trust<=5)values.push('愿意亲近男主，遇到要紧事仍会自己判断');
      else if(state.trust>=12 && state.affection<=8)values.push('认可男主能力与判断，私人关系仍疏远');
      else if(state.affection<=5 && state.trust<=3 && state.vigilance>=50)values.push('排斥男主并保持警戒');
      for(const [key,value] of Object.entries(scene.pairs || {})){
        const [a,b]=key.split('_');
        if(parsed.meta.id===a && castIds.has(b) && aliveIds.has(b))
          values.push('与'+actorNames.get(b)+'的百合值'+value);
      }
      if(values.length)copy.content+='\n本局关系（勿念数值） '+values.join('，')+'。';
      if(selected.delete(parsed.meta.id)){
        for(const note of pastExchanges(parsed.meta.name,recall[parsed.meta.id],scene?.earlyGrounds)){
          copy.content+='\n'+note.line;
          notes.push({...note,heading:compiled.text.split('\n',1)[0]});
        }
      }
    }
    if (sceneMode && focusPlan?.narrowScan && !present) {
      // Narrow keyword scan to only the player's latest message in private/bond rooms,
      // preventing the previous floor's group scene from dragging bystanders in.
      copy.scanDepth = 1;
      copy.extensions = { ...(copy.extensions || {}), scan_depth: 1 };
    }
    const optional=optionalPages?.get(row.uid);
    if(optional && compiled.status==='alive'){
      optional.rank=isFocus?6:present?4:1;
      if(isFocus){
        const brief=compileMsbSceneEntry(parsed,state,{...options,tier:'compact'});
        if(brief.status==='alive')optional.compact=brief.text+copy.content.slice(compiled.text.length);
      }
    }else if(optional)optionalPages.delete(row.uid);
    const aliasLocked=parsed.meta.id==='Noah' && state.profile<4 && chapter<2 && playthrough!==2;
    if(aliasLocked && Array.isArray(row.key))
      copy.key=row.key.filter(key=>!/^(?:气球|Balloon)$/iu.test(key));
    // Never rely on a negative instruction inside a profile to conceal the
    // word. A stale installed book may still include the old warning lines.
    if(!f2_studio_unlocked || aliasLocked){
      const sanitize=text=>text.split('\n').filter(line=>
        (f2_studio_unlocked || !/画室/u.test(line)) && (!aliasLocked || !/气球|Balloon/iu.test(line))).join('\n');
      copy.content=sanitize(copy.content);
      if(optional?.compact)optional.compact=sanitize(optional.compact);
    }
    entries[index] = copy;
  }

  if (sceneMode && compiledAnyInSceneMode && !scene.soloReturn) {
    const target = arrays.find((entries) => entries.some((r) => r?.world === world)) || arrays[0];
    if (target && !arrays.some(rows=>rows.some(r=>r?.world===world && r?.uid===sceneCoordinationUid))) {
      target.unshift({
        uid: sceneCoordinationUid,
        world,
        key: [],
        keysecondary: [],
        comment: '群像判断原则（动态编译）',
        content: sceneCoordinationRule,
        constant: true,
        selective: false,
        disable: false,
        order: 99,
        position: 1,
        excludeRecursion: true,
        preventRecursion: true,
        extensions: { position: 1, prevent_recursion: true, exclude_recursion: true },
      });
    }
  }
  return notes;
}

// Pin this turn only. No raw player input ever enters the saved baseline.
// The last prompt hook can receive the card description concatenated with
// the player's preset and chat. Replace only the shipped line of our card.
// The saved card, user input, preset wording and earlier prose stay intact.
export function projectSetting(chat,scene) {
  if(!scene?.privateGrounds || !Array.isArray(chat))return;
  for(const [index,row] of chat.entries()){
    const text=row?.content;
    if(typeof text!=='string' || !['user','system','developer'].includes(row.role) ||
       !text.includes('你是《魔裁百破》（《魔法少女的魔女审判》同人互动舞台）的剧情叙述者。'))continue;
    const content=text.replace(/(\n3\. 原著场景与(?:举证|逻辑)红线——严格沿用)孤岛(?=监牢的哥特洋馆、三层(?:公开)?空间真表与圆形审判庭设定，绝不凭空捏造书记员、证人席小屏幕、现代律政庭审词令或未出现过的证物。)/u,'$1');
    if(content!==text){chat[index]={...row,content};return;}
  }
}
export function privateGrounds(view){
  return view?.caseChapter==='Act01_Chapter01' && !view.skipConfirmed &&
    !view.investigationContext && !view.testimonyContext && !view.caseDone?.includes('outcome') &&
    (!view.caseMode || view.caseMode==='日常') && (!view.casePhase || view.casePhase==='日常');
}
export function writerScene(view,playerText='') {
  const cm=view?.stat_data?.manosaba?.chapter_manager;
  const playthrough=(cm?.playthrough ?? view?.playthrough)===2?2:1;
  const chapter=Number.isInteger(cm?.chapter)?cm.chapter:undefined;
  const phase=view?.casePhase ?? cm?.phase;
  const inCourt=Boolean(!view?.morning && !view?.originalCue && !view?.caseDone?.includes('outcome') &&
    (view?.stageMode==='审判庭' || view?.caseMode==='庭审' || cm?.mode==='庭审' ||
    ['审判','审问','裁决尾声'].includes(phase) || view?.testimonyContext));
  const investigation=Boolean(!inCourt && !view?.morning && !view?.originalCue &&
    (phase==='搜查' || view?.investigationContext || view?.caseMode==='查证' && !phase));
  const cast=Array.isArray(view?.cast)?view.cast.filter(n=>typeof n==='string'):[];
  const lore=sanitizeLoreState(view?.loreState);
  const brief=view?.chapterContext;
  const chapterFocus=view?.morning || view?.skipConfirmed || view?.originalCue || inCourt || investigation ||
    ['apart','invitation'].includes(brief?.variant)?'':brief?.focus || '';
  const here=chapterFocus==='Adv05' && loungeTitle(brief?.loungePart);
  const contacts=view?.soloReturn && chapterFocus==='Adv06'
    ? brief.variant==='toDinner' ? mentionedActorIds(playerText,new Set(actorNames.keys())) : cellContacts(playerText)
    : [];
  return {chapterFocus,playthrough,chapter,caseChapter:view?.caseChapter,inCourt,investigation,cast,soloReturn:view?.soloReturn,
    heardAccount:heardAccount(view),
    ...(view?.calendarTime && {timed:true}),
    ...(privateGrounds(view) && {privateGrounds:true,
      ...((typeof brief?.heardIsland==='boolean' ? !brief.heardIsland :
        /^Adv(?:0[5-9]|1[0-5])$/u.test(brief?.focus) && !view.handbook?.Note?.['8'] &&
        !view.caseDone?.includes('book.Adv14.245') && !brief.cue?.includes('亲耳听到典狱长')) && {earlyGrounds:true})}),
    execution:phase==='裁决尾声',dossierMode:'scene',dynamicRules:true,playerText,
    originalCue:view?.originalCue,groupScene:inCourt || investigation,
    ...(view?.relationshipMemories && !view.skipConfirmed && !view.appending && (!view.soloReturn || contacts.length) && !view.originalCue &&
      {relationshipMemories:view.relationshipMemories,...(contacts.length && {contacts})}),
    ...(chapterFocus==='Adv06' && ['cellFree','waitDinner','toDinner','meal'].includes(brief.variant) && {cellBreak:true}),
    ...(chapterFocus==='Adv08' && (['afterDinner','overnight'].includes(brief?.variant) || view?.background==='玄关大厅') && {afterDinner:true}),
    watchStream:brief?.variant==='watchStream',alisaFree:['alisaFree','tourReleased'].includes(brief?.variant),
    wardSafe:brief?.variant==='tourSafe',entertainment:brief?.variant==='entertainment',
    ...(here && {loungePart:brief.loungePart,loungeBeat:brief.loungeBeat || 0,
      ...([1,2].includes(brief.loungePhone) && {loungePhone:brief.loungePhone})}),
    characterStates:lore?.characters,pairs:lore?.pairs,meruruExposed:lore?.meruruExposed,
    yukiAwakened:lore?.yukiAwakened,blockedCases:view?.caseEffects?.states?
      [...new Set([...(lore?.blockedCases||[]),...Object.keys(view.caseEffects.states).filter(id=>/^(1-[1-5]|2-[1-4])$/u.test(id))])]:lore?.blockedCases};
}


// The stock scan uses part of the input window. Some hosts allow WI to
// consume 100%, which can leave the final chat without the player's words
// or the stage prompt. Only consider our own unedited, replaceable pages.
// Keep the calendar, active script, action rules and every foreign book.
function inputCapacity(context){
  const chat=context.mainApi==='openai' && context.chatCompletionSettings;
  return chat ? Number(chat.openai_max_context)-Number(chat.openai_max_tokens||0) : Number(context.maxContext);
}

// ST sends only four lore arrays at ENTRIES_LOADED, then clones each row.
// Correlate optional pages by the exact compiled row, not scan order. The
// writer owns these maps for one turn, even when a preset scans in parallel.
function pageKey(row){
  return JSON.stringify([row.world,row.uid,row.comment,row.content]);
}
export function recordLoreScan(writer,groups,pages,notes,playerName){
  for(const note of notes || []){
    const key=JSON.stringify([note.heading,note.line]);
    const known=writer.notes ??= new Map();
    if(!known.has(key))known.set(key,note);
  }
  if(!pages?.size)return;
  const known=writer.optionalPages ??= new Map();
  for(const rows of Object.values(groups).filter(Array.isArray))for(const row of rows){
    const page=pages.get(row?.uid);
    if(!page || page.world!==undefined && page.world!==row.world)continue;
    const key=pageKey(row);
    if(!known.has(key))known.set(key,page);
    // ST expands {{user}} between ENTRIES_LOADED and SCAN_DONE. Match
    // only the exact expansion, and expand the replacement excerpt too.
    if(playerName && row.content?.includes('{{user}}')){
      const resolve=text=>text.replaceAll('{{user}}',()=>playerName);
      const expanded=pageKey({...row,content:resolve(row.content)});
      if(!known.has(expanded))known.set(expanded,page.compact?{...page,compact:resolve(page.compact)}:page);
    }
  }
}
export function scanPlan(writer,scan){
  if(!writer.optionalPages?.size || !scan?.activated?.entries?.size)return;
  const pages=new Map();
  for(const row of scan.activated.entries.values()){
    if(!row)continue;
    const page=writer.optionalPages.get(pageKey(row));
    if(page)pages.set(row.uid,page);
  }
  return pages;
}
export async function fitWriterLore(context,scan,writer){
  const entries=scan?.activated?.entries,plan=writer?.optionalPages;
  const capacity=inputCapacity(context);
  if(!plan?.size || !entries?.size || scan.state?.next!==0 || !(capacity>0) ||
    !(scan.budget?.current>=Math.floor(capacity/4)) || context.mainApi!=='openai' ||
    typeof context.getTokenCountAsync!=='function')return;
  const data=context.characters[context.characterId]?.data;
  const prompt=context.extensionPrompts?.['manosaba-current-floor']?.value;
  const world=plan.values().next().value?.world;
  if(!prompt || !data || !world)return;
  const optional=[],fixed=[data.description,prompt];
  for(const [key,row] of entries){
    if(row.world!==world || typeof row.content!=='string')continue;
    const info=plan.get(row.uid);
    if(info?.world===world && info.comment===row.comment)optional.push({key,row,...info});
    else fixed.push(row.content);
  }
  if(!optional.length)return;
  // Count only this card using ST's cached, local chat-completion tokenizer.
  // Reserve space for the current input, message wrappers and preset.
  const available=capacity-512-Math.max(256,2*(writer.scene.playerText?.length||0));
  const count=async text=>{
    const n=await context.getTokenCountAsync(text);
    if(!Number.isSafeInteger(n) || n<1)throw Error('Token count unavailable');
    return n;
  };
  try{
    if(await count([...fixed,...optional.map(p=>p.row.content)].join('\n'))<=available)return;
    // When a profile is too large, use its existing gated compact rendering.
    // Reserve the focus cast before the roster, side cast and duplicate style
    // guidance. Never truncate a statement or commit anything to the book.
    optional.sort((a,b)=>b.rank-a.rank);
    const [required,...costs]=await Promise.all([count(fixed.join('\n')),...optional.map(p=>count(p.compact||p.row.content))]);
    let free=available-required;
    const keep=new Set();
    for(const [i,item] of optional.entries()){
      if(costs[i]>free)continue;
      keep.add(item);free-=costs[i];
    }
    for(const item of optional){
      if(entries.get(item.key)!==item.row)continue;
      if(!keep.has(item))entries.delete(item.key);
      else if(item.compact)entries.set(item.key,{...item.row,content:item.compact});
    }
  }catch{ /* Missing local counts leave the native selection untouched. */ }
}

const protocol = row => typeof row.comment==='string' && row.comment.startsWith(prefix);
// A renamed book (or daily row) still carries the original chapter anchors.
const dailyHeaders=new Map([
  [131,'【Adv05 · 会客厅后与两派对峙】'],[312,'【Adv06 · 658号牢房与图鉴规定】'],
  [313,'【Adv10 · 次日清晨与“气球”】'],[314,'【Adv18 · 室外探索与孤岛高墙】'],
]);
const dailySource = row => dailyHeaders.has(row.uid) && typeof row.content==='string' &&
  row.content.startsWith(dailyHeaders.get(row.uid));
const plotEntry = row => /^[12]-\d+ 原作剧情/u.test(row.comment) ||
  row.comment==='一周目第一章 · 质问后衔接（Adv05）' || dailySource(row);
const profileEntry = row => row.uid>=201 && row.uid<=216 && isMsbTemplate(row.content);

// ST's "world" field is an opaque source key for this scan. A title isn't
// proof of ownership: even the name stored in the portrait can be changed.
// Prefer the card's actual link among identified copies, then character
// lore. A partial scan may contain only one of the card's own pages.
function resolveScanBook(groups,arrays,embedded,linked){
  const original=new Map((embedded.entries || []).map(e=>[e.id,e]));
  const books=new Map();
  for(const entries of arrays)for(const row of entries){
    if(!row?.world || typeof row.world!=='string')continue;
    const source=original.get(row.uid);
    const samePage=source && row.comment && source.comment===row.comment;
    const manual=protocol(row),plot=plotEntry(row),profile=profileEntry(row);
    if(!manual && !plot && !profile && !samePage)continue;
    let book=books.get(row.world);
    if(!book){
      book={world:row.world,character:false,pages:new Set(),marked:false,matched:false};
      books.set(row.world,book);
    }
    if(entries===groups.characterLore)book.character=true;
    // A portrait can also contain player-authored pages. Only deduplicate
    // known program sections, never the whole file or all matching UIDs.
    if(manual || plot || profile || samePage && (row.uid>=101 && row.uid<=109 || [127,145,151].includes(row.uid)))
      book.pages.add(row);
    if(samePage && (source.content===row.content || row.uid===101 && shippedManual(embedded,row)))book.matched=true;
    if(book.marked)continue;
    const text=typeof row.content==='string'?row.content:'';
    const meta=profile && row.extensions?.manosaba;
    if(manual && row.uid===0 && text.includes('<ManosabaPlay>') ||
       profile && (meta?.msb_version===1 && actorNames.has(meta.id) ||
         actorNames.has(/<msb-meta>\s*\{\s*"id"\s*:\s*"(\w+)"/u.exec(text)?.[1])) ||
       dailySource(row))book.marked=true;
  }
  const candidates=[...books.values()].filter(b=>b.marked || b.world===linked || b.character && b.matched);
  const primary=candidates.find(b=>b.world===linked && b.marked) ||
    candidates.find(b=>b.marked && b.character) || candidates.find(b=>b.marked) ||
    candidates.find(b=>b.world===linked) || candidates[0];
  if(!primary)return;
  if(candidates.length===1)return primary.world;
  // Only discard recognised program rows from redundant copies. A player
  // note or an ACU export in the same file is independent of the copy.
  for(const entries of arrays)for(let i=entries.length-1;i>=0;i--){
    const row=entries[i],source=books.get(row?.world);
    if(source?.marked && source!==primary && source.pages.has(row))entries.splice(i,1);
  }
  return primary.world;
}

// Filter the temporary arrays before WI scanning. Never edit the player's saved book.
export function writerLore(context, groups, dual, handbook, scene, optionalPages) {
  const data = context.characters[context.characterId]?.data;
  const embedded = data?.character_book || makeDirectorBook();
  const linked = data?.extensions?.world;
  const arrays = Object.values(groups).filter(Array.isArray);
  let world=resolveScanBook(groups,arrays,embedded,linked);
  if(!world){
    // An intentionally empty linked book stays empty. Only fall back when
    // the external book is absent. Do not merge into an unrelated source.
    if(!context.convertCharacterBook || !Array.isArray(groups.characterLore) ||
       linked && context.getWorldInfoNames?.()?.includes(linked))return;
    world=embedded.name || bookName;
    while(arrays.some(rows=>rows.some(row=>row?.world===world)))world+=' (embedded)';
    const generated=context.convertCharacterBook(structuredClone(embedded));
    for(const entry of Object.values(generated.entries))groups.characterLore.push({...entry,world});
  }
  if (dual) {
    for (const entries of arrays) for (let i = entries.length - 1; i >= 0; i--) {
      if (entries[i].world===world && protocol(entries[i])) entries.splice(i, 1);
    }
  }
  // A book saved in dual mode can have the entire single-API manual switched
  // off. Recover the five shipped rows only for this request, including edits
  // to their contents. Keep individual switches and every other book intact.
  if (!dual) {
    for (const entries of arrays) {
      const manual=entries.filter(e=>e.world===world && protocol(e) && Number.isInteger(e.uid) && e.uid>=0 && e.uid<5);
      if (manual.length!==5 || new Set(manual.map(e=>e.uid)).size!==5 || !manual.every(e=>e.disable===true)) continue;
      for (const e of manual) entries[entries.indexOf(e)]={...e,disable:false};
    }
  }
  const playthrough=scene?.playthrough===2 ? 2 : 1;
  const chapter=Number.isInteger(scene?.chapter) ? scene.chapter :
    Number(/Chapter0?(\d+)/u.exec(scene?.caseChapter)?.[1] || 1);
  const blocked=new Set(scene?.blockedCases || []);
  // Project the unedited manual first. currentSection also rewrites UID 0.
  const capacity=inputCapacity(context);
  if(optionalPages && scene?.timed){
    optionalPages.clear();
    const rank={101:3,102:5,103:2,105:3,108:1};
    for(const entries of arrays)for(const row of entries){
      if(row.world!==world || !(Object.hasOwn(rank,row.uid) || profileEntry(row)))continue;
      if(shippedManual(embedded,row))optionalPages.set(row.uid,{world,comment:row.comment,rank:rank[row.uid]||1});
    }
  }
  // ST calculates the default 4K preset on opening a chat, before there
  // is a pinned scene. Use the short reference for that preview too.
  const preview=!scene && context.mainApi==='openai';
  const manualCapacity=!dual && (scene?.timed || preview) && capacity>0 && capacity<20480 ? capacity : 0;
  for(const entries of arrays)applyHandbook(entries,world,embedded,handbook,scene,manualCapacity);
  guardPlotEntries(arrays,world,playthrough,chapter,blocked);
  if(typeof scene?.chapterFocus==='string'){
    const focus=playthrough===1 && chapter===1 && !blocked.has('1-1') && !scene.inCourt && !scene.investigation
      ? scene.chapterFocus : '';
    if(focus==='Adv05' && loungeTitle(scene.loungePart)){
      const part=scene.loungePart;
      const cast=actorAliases.filter(([id])=>!['Hiro','Yuki','Warden'].includes(id) &&
        (id!=='Jailer' || part===1 || part===2 && scene.loungeBeat<2) &&
        (id!=='Alisa' || part<4 || part===4 && !scene.loungeBeat) &&
        (part!==5 || !scene.loungeBeat || ['Ema','Sherry','Hanna','Meruru'].includes(id))).map(([,names])=>names[0]);
      const focusActors=loungeFocus(part).filter(id=>cast.includes(actorNames.get(id)));
      scene={...scene,cast,groupScene:true,maxFocus:3,focusActors,
        characterStates:{...scene.characterStates,Hiro:{...scene.characterStates?.Hiro,fate:'dead'}}};
    }else if(scene.loungePart)scene={...scene,loungePart:undefined,loungeBeat:undefined};
    currentSection(arrays,world,focus,scene);
  }
  else if(!scene || scene?.openingAdv05===false){
    for(const entries of arrays)for(let i=entries.length-1;i>=0;i--){
      const row=entries[i];
      if(row.world===world && row.uid===131 && plotEntry(row))
        entries.splice(i,1);
    }
  }
  return compileCharacterLore(arrays,world,handbook,scene,playthrough,chapter,blocked,optionalPages);
}
