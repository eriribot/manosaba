// Shared by the stage, both model prompts and the installed Tavern extension.
import {fineFaceFor,fineFaceLabels,fineFaces,gestureFor,gestures,musicGuideGroups,objectionVoices,reenactments,replayAsset,trialCases} from './manosaba-ai-direction-data.js';
import {coverFace,defaultFrame,faceSafeHands,frameForFace,frameForHand,hasCover,hasWholePortrait,wholeFace,wholeFaceLabels,wholeFrame} from './manosaba-ai-faces.js';
import {caseEvents} from './manosaba-case-event-data.js';
import {caseTextMatches,evidencePhaseMatches,mentionedClues,sceneEvents} from './manosaba-case-cues.js';
export {fineFaceFor,fineFaceLabels,fineFaces,objectionVoices,reenactments,trialCases};
// One budget for the manual endpoint and SillyTavern connection profiles.
export const directorMaxTokens=65535;
// A spoken decision to end the evening. Only the calendar may accept it,
// and only after an actual final judgment with a next morning available.
export function overnightTurn(text) {
  if(typeof text!=='string')return false;
  const s=text.trim().replace(/[。！!]+$/u,'').replace(/^我?(?:先|直接|就|只)?/u,'')
    .replace(/^回到?(?:自己的?)?(?:地下)?(?:房间?|牢房|监房|寝室)去?[，, ]*/u,'');
  return /^(?:休息|睡觉|睡一觉|过夜|就寝|什么[也都]不做|继续(?:剧情)?)$/u.test(s) ||
    /^(?:休息|睡觉|睡一觉|睡|过夜|一觉睡|等|跳过)?到?(?:明天(?:早上|早晨|清晨|早)?|明早|天亮|次日(?:清晨)?|第二天(?:早上|清晨)?)$/u.test(s);
}
export const actors = {
  樱羽艾玛:'Ema', 二阶堂希罗:'Hiro', 莲见蕾雅:'Leia', 泽渡可可:'Coco', 紫藤亚里沙:'Alisa',
  橘雪莉:'Sherry', 城崎诺亚:'Noah', 佐伯米莉亚:'Miria', 黑部奈叶香:'Nanoka', 远野汉娜:'Hanna',
  宝生玛格:'Margo', 冰上梅露露:'Meruru', 夏目安安:'AnAn', 月代雪:'Yuki', 典狱长:'Warden', 看守:'Jailer',
};
export const actorNames = new Map(Object.entries(actors).map(([name,id]) => [id,name]));
export const gestureVocabulary=Object.fromEntries([...actorNames].map(([id,name])=>{
  const witch=gestures['Creature'+id];
  return [name,{常服:Object.keys(gestures[id]),...(witch && {魔女:Object.keys(witch)})}];
}));
const aliases = new Map();
for (const [name,id] of Object.entries(actors)) {
  aliases.set(name,id);
  aliases.set(id,id);
  aliases.set(name.replace(/^(樱羽|二阶堂|莲见|泽渡|紫藤|橘|城崎|佐伯|黑部|远野|宝生|冰上|夏目|月代)/,''),id);
}
export const actorId = name => aliases.get(name);
export const playerLabels = ['玩家','男主','你','{{user}}'];
export function isPlayerSpeaker(name,playerName) {
  return typeof name==='string' && (/^(?:玩家|男主(?:角)?|主角|你|我|@?player|user|\{\{user\}\})$/iu.test(name) ||
    (name===playerName && !actorId(name)));
}
export const periods = ['清晨','上午','中午','下午','傍晚','夜晚','深夜'];
export const personalEvents = {
  trust:'建立信任', comfort:'单独安抚', despair:'遭受强烈精神压力', overwrite:'放下原有羁绊',
  secret:'吐露心底的秘密', break:'公开表态站队', ritual:'直面并平息创伤',
  watch:'明确把玩家视为威胁', stand_down:'明确解除对玩家的警戒',
};
export const courtChapter=value=>typeof value==='string' && /^Act0[12]_Chapter0[1-6]$/u.test(value)?value:undefined;
const caseByDir=new Map(Object.entries(trialCases).map(([name,spec])=>[spec.dir,name]));
export function trialCaseName(value) {
  if (typeof value!=='string') return;
  if (Object.hasOwn(trialCases,value)) return value;
  return caseByDir.get(value);
}
export function trialBookScene(caseOrDir) {
  const name=trialCaseName(caseOrDir);
  return name ? trialCases[name].book : undefined;
}
// The authored catalog is the last state of the chapter. Resolve its names
// against this beat's inventory without changing the catalog for other saves.
// Older prompt snapshots have IDs only, so use the first title of the door.
export function trialCaseClues(caseOrDir,owned) {
  const name=trialCaseName(caseOrDir);
  if(!name)return;
  const clues=trialCases[name].clues;
  if(!owned)return clues;
  const version=id=>Array.isArray(owned) ? Number(owned.includes(id)) : owned[id];
  if(name==='二周目第二章' && version('7-7')>0 && !(version('7-11')>0))
    return {...clues,垃圾滑槽:'7-7'};
  if(name==='一周目第五章' && version('5-9')===1){
    const {处刑台通用门:id,...rest}=clues;
    return {...rest,巨大的门:id};
  }
  return clues;
}

// This is a shortlist for a model to confirm against numbered prose. The
// compiler independently validates the confirmed selections against the save.
export function caseCueCandidates(view,transcript) {
  let chapter=trialCases[trialCaseName(view?.caseChapter || view?.courtChapter || view?.trialCase)]?.dir ||
    (view?.playthrough===2?'Act02_Chapter01':'Act01_Chapter01');
  let done=new Set(view?.caseDone || []), prevented=Boolean(view?.casePrevented || done.has('rescue'));
  const candidates=[];
  let previous,penultimate;
  for(const row of transcript){
    const beat={previous:row.previous ?? previous,penultimate:row.penultimate ?? penultimate,
      scene:row.scene,explicitScene:row.explicitScene};
    penultimate=previous;
    previous={text:row.原文,speaker:row.姓名,player:row.姓名==='玩家',thought:row.thought,background:row.scene};
    if(previous.player || row.thought || !row.原文 || row.原文.startsWith('（'))continue;
    const next=chapter.slice(0,-1)+(Number(chapter.at(-1))+1);
    const advance=Object.hasOwn(caseEvents,next) && (prevented && view?.calendarVersion!==1 || done.has('outcome') || done.has('provisional'));
    const chapters=advance ? (prevented ? [next] : [chapter,next]) : [chapter];
    for(const id of chapters) {
      const spec=caseEvents[id], prior=id===chapter ? done : new Set();
      const entries=Object.entries(sceneEvents(spec));
      if(id==='Act01_Chapter01' && !prior.has('discovery') && !prevented)entries.unshift(['rescue',{label:'救下诺亚',requires:[]}]);
      const matches=entries.filter(([key,event])=>{
        if(prior.has(key) || !event.requires.every(k=>prior.has(k)) || !evidencePhaseMatches(key,event,prior))return false;
        if(prevented && id===chapter && (!key.startsWith('book.') || event.requires.length))return false;
        if(key.startsWith('book.') && prior.has('discovery') && !event.requires.length &&
          spec.events.discovery && event.source<spec.events.discovery.source)return false;
        return caseTextMatches(spec,key,event,row.原文,row.姓名,actorNames,trialCaseClues(id),{...beat,done:prior});
      });
      if(!matches.length)continue;
      if(id!==chapter){chapter=id;done=new Set();prevented=false;}
      for(const [key,event] of matches) {
        candidates.push({beat:row.段,chapter:trialCaseName(id),key,label:event.label});
        done.add(key);
        if(key==='rescue')prevented=true;
      }
      break;
    }
  }
  return candidates;
}

function maskUnreachedCaseLabel(key,label,hideIncident){
  if(!hideIncident)return label;
  if(/^discovery\d*$/u.test(key))return '确认现场遇害';
  if(/^review\d*$/u.test(key))return '重看案发现场';
  return label;
}

export function validDeputyDirectCue(baseline,chapter,key){
  const name=trialCaseName(chapter), dir=name && trialCases[name]?.dir;
  if(!dir || !key)return false;
  if(key==='nextCycle')return dir==='Act02_Chapter01' && baseline?.caseChapter==='Act01_Chapter05';
  if(key==='finalTrial')return dir==='Act02_Chapter06' && baseline?.caseChapter==='Act02_Chapter05';
  if(key==='epilogue')return dir==='Act02_Chapter05' && baseline?.caseChapter==='Act02_Chapter06';
  const baseName=trialCaseName(baseline?.caseChapter || baseline?.courtChapter || baseline?.trialCase) ||
    (baseline?.playthrough===2?'二周目第一章':'一周目第一章');
  const baseDir=trialCases[baseName]?.dir;
  const nextDir=baseDir && baseDir.slice(0,-1)+(Number(baseDir.at(-1))+1);
  const prevented=Boolean(baseline?.casePrevented || baseline?.caseDone?.includes('rescue'));
  const allowed=prevented?(baseline?.calendarVersion===1?[]:[nextDir]):
    [baseDir,...(baseline?.caseDone?.some(k=>['outcome','provisional'].includes(k)) && baseline?.calendarVersion!==1?[nextDir]:[])];
  if(!allowed.includes(dir) || !caseEvents[dir])return false;
  const events=sceneEvents(caseEvents[dir]);
  return Boolean(Object.hasOwn(events,key) || (key==='rescue' && dir==='Act01_Chapter01') || resolveTrialEvidence(name,key));
}

const milestoneTopic={
  lounge:/会客厅|一层大厅|一楼大厅|集合|广播|通知/u,
  announce:/审判|开庭|先行投票|零点|正午|晚间/u,
  investigate:/调查|搜查|查证|勘查|线索|取证|分头/u,
  summon:/审判庭|钟声|钟响|敲响|前往/u,
  debate:/审问|质证|盘问|辩论|作证/u,
  confession:/承认|供认|坦白|自首|供述|认下|凶手就是我|是我杀/u,
  verdict:/得票|票数|投票结果|表决结果|最终裁决|处刑按钮/u,
  provisional:/暂定|暂时认定|初步结论/u,
  outcome:/结案|幽闭|收押|散庭|处刑结束/u,
};

// Expose currently unlocked (requires-satisfied, uncompleted) case milestones
// to the deputy director without leaking unreached victims during peaceful days.
export function unlockedCaseMilestones(view={},story='',matchedKeys=new Set()) {
  view ||= {};
  if(!story)return [];
  const caseName=trialCaseName(view.caseChapter || view.courtChapter || view.trialCase);
  if(!caseName)return [];
  const dir=trialCases[caseName]?.dir;
  if(!dir)return [];
  const done=new Set(Array.isArray(view.caseDone)?view.caseDone:[]);
  const prevented=Boolean(view.casePrevented || done.has('rescue'));
  const next=dir.slice(0,-1)+(Number(dir.at(-1))+1);
  let target=dir, prior=done;
  if(prevented){
    if(view.calendarVersion===1 || !Object.hasOwn(caseEvents,next))return [];
    target=next; prior=new Set();
  }else if((done.has('outcome') || done.has('provisional')) && Object.hasOwn(caseEvents,next) && view.calendarVersion!==1){
    target=next; prior=new Set();
  }
  const spec=caseEvents[target];
  if(!spec)return [];
  const targetName=trialCaseName(target);
  const peacefulDaily=view.calendarVersion===1 && !view.skipConfirmed &&
    (!view.caseMode || view.caseMode==='日常') && (!view.casePhase || view.casePhase==='日常') &&
    ![...prior].some(k=>!k.startsWith('book.'));
  const list=[];
  if(!peacefulDaily){
    for(const [key,row] of Object.entries(sceneEvents(spec))){
      // `open` and `sighting`/`review` have dedicated beat checks in caseCueCandidates.
      if(key==='open' || /^sighting\d*$/u.test(key) || /^review\d*$/u.test(key))continue;
      if(prior.has(key) || matchedKeys.has(key) || !(row.requires || []).every(k=>prior.has(k)) || !evidencePhaseMatches(key,row,prior))continue;
      if(key.startsWith('book.')){
        const mentioned=row.book?.some(delta=>delta.category==='Clue' &&
          Object.entries(trialCaseClues(target)||{}).some(([name,id])=>id===delta.id && story.includes(name))) ||
          row.label.replace(/<[^>]*>/gu,'').split('、').some(s=>{
            const clean=s.replace(/^(?:取得|更新|移除)/u,'').replace(/（v\d+）.*$/u,'');
            return clean.length>=2 && story.includes(clean);
          });
        if(!mentioned)continue;
      }else{
        const topic=milestoneTopic[key.replace(/\d+$/u,'')];
        if(topic && !topic.test(story))continue;
        if(/^discovery\d*$/u.test(key) && !/遗体|尸体|遇害|死亡|身亡|断了?气|停止了?呼吸|没了呼吸/u.test(story))continue;
      }
      const hideIncident=view.calendarVersion===1 && !view.skipConfirmed && !prior.has('discovery') && !prior.has('sighting');
      list.push(targetName+'|'+key+'（'+maskUnreachedCaseLabel(key,row.label,hideIncident)+'）');
    }
  }
  if(!view.caseDivergent && !prevented){
    if(dir==='Act01_Chapter05' && done.has('outcome') && /回溯|回到最初|第一天|从头开始|最初的牢房/u.test(story))
      list.push('二周目第一章|nextCycle（希罗回溯到最初的牢房）');
    if(dir==='Act02_Chapter05' && done.has('open') && done.has('debate') &&
       (done.has('book.Trial19.723') || view.ownedClues?.includes('10-25')) && /大魔女|月代雪/u.test(story))
      list.push('二周目第六章|finalTrial（召唤出大魔女现身）');
    if(dir==='Act02_Chapter06' && done.has('open') && done.has('debate') && !done.has('epilogue') &&
       /终审|最终审判|最后的审判|这场审判|回到.{0,6}审判庭/u.test(story))
      list.push('二周目第五章|epilogue（月代雪宣布最终审判结束）');
  }
  return list;
}

// The writer only needs the public timeline and a way to name an item. The
// director can resolve a more specific revision against the words already written.
export function caseDirectionGuide(view={},story='',{daily=false}={}) {
  view ||= {};
  const caseName=trialCaseName(view.caseChapter || view.courtChapter || view.trialCase) ||
    (view.playthrough===2?'二周目第一章':'一周目第一章');
  const dir=trialCases[caseName].dir;
  const chapters=view.casePrevented ? [] : [dir];
  const next=dir.slice(0,-1)+(Number(dir.at(-1))+1);
  if((view.calendarVersion!==1 && (view.casePrevented || dir==='Act01_Chapter01' && /诺亚.*获救|救下.*诺亚/u.test(story)) ||
      view.caseDone?.some(k=>['outcome','provisional'].includes(k))) && Object.hasOwn(caseEvents,next))
    chapters.push(next);
  if(!chapters.length)return '继续当前时段的自由活动，不自行跨日。';
  const segments=daily?['本楼实际发生下列事件时，在对应段落前单列「案件|章节|事件键」。人物档案随新见闻更新。']:
    ['案件演出用「案件|章节|事件键」放在事情实际发生的本段之前。双 API 写成「段号|前|案件|章节|事件键」。',
    '预告、集合、正式开庭 open、首次审问 debate 各有独立段落。开庭由本案主持人当场宣布。首次发现和重看分开。听说、假设、计划、回忆或玩家提议都沿用当前图鉴。',
    '目击现场但生死未明可用 sighting，确认后才写 discovery。实际取得具名证物可以用「案件|章节|证物名」。指认、出示、询问不发证物。更新或移除用索引中的完整事件名。人物档案只在实际取得新信息的段落更新。'];
  for(const chapter of chapters){
    const done=new Set(chapter===dir && Array.isArray(view.caseDone)?view.caseDone:[]);
    const hideIncident=view.calendarVersion===1 && !view.skipConfirmed &&
      !done.has('discovery') && !done.has('sighting') && !done.has('call');
    const entries=Object.entries(caseEvents[chapter]?.events || {});
    if(caseEvents[chapter]?.events.discovery2 && !hideIncident)
      segments.push('同一案先后发现不同人时，每次目击都单独写一段旁白，分别点明姓名与现场。只写当前已发生的发现。');
    const immediate=new Set([...done]);
    for(const [key,row] of entries){
      if(!key.startsWith('book.') && (row.requires || []).every(k=>done.has(k)))immediate.add(key);
    }
    const markers=entries.filter(([key,row])=>!key.startsWith('book.') && !done.has(key) &&
      (view.calendarVersion!==1 || (row.requires || []).every(k=>immediate.has(k))))
      .map(([key,row])=>key+'='+maskUnreachedCaseLabel(key,row.label,hideIncident));
    if(chapter==='Act01_Chapter01' && !done.has('discovery') && !done.has('rescue') && !hideIncident)
      markers.push('rescue=诺亚实际获救');
    const matched=entries.filter(([key,row])=>{
      if(!key.startsWith('book.') || done.has(key))return false;
      // Upcoming journal acquisitions can reveal a hidden room or document
      // by name. The compiler can resolve those from the actual narration.
      if(!story && view.handbook && row.book?.some(d=>['Map','Rule','Note'].includes(d.category) &&
        !(view.handbook[d.category]?.[d.id]>=d.version)))return false;
      if(!story){
        if(hideIncident && row.book?.some(d=>d.category==='Profile' && caseEvents[chapter]?.victims?.includes(d.id)))return false;
        return (row.requires || []).every(k=>done.has(k));
      }
      return row.book?.some(delta=>delta.category==='Profile' && story.includes(actorNames.get(delta.id)?.slice(-2)) ||
        delta.category==='Clue' && Object.entries(trialCaseClues(chapter)||{}).some(([name,id])=>id===delta.id && story.includes(name))) ||
        row.label.replace(/<[^>]*>/gu,'').split('、').some(label=>story.includes(label.replace(/^(取得|更新|移除)/u,'').replace(/（v\d+）.*$/u,'')));
    });
    if(markers.length)segments.push(trialCaseName(chapter)+'：'+markers.join('、'));
    if(matched.length)segments.push(matched.map(([key,row])=>key+'='+row.label).join('、'));
  }
  if(view.calendarVersion!==1 && view.noahRescued)segments.push('本局第一案中诺亚获救，蕾雅也存活并保有自由。');
  return segments.join('\n');
}
export function resolveTrialEvidence(caseOrDir, label, owned) {
  const caseName=trialCaseName(caseOrDir);
  if (!caseName || typeof label!=='string') return;
  const key=label.trim(), clues=trialCaseClues(caseName,owned ?? [key]);
  if (Object.hasOwn(clues,key)) return {caseName,label:key,id:clues[key]};
  const byId=Object.entries(clues).find(([,id])=>id===key);
  if (byId) return {caseName,label:byId[0],id:byId[1]};
}
export function isValidTrialEvidence(caseOrDir, id) {
  const clues=trialCaseClues(caseOrDir,[id]);
  return Boolean(clues && typeof id==='string' && Object.values(clues).includes(id));
}
// Mentioning exhibits in a rhetorical question is not a demand to present one.
export function trialEvidenceRequest(text) {
  if(/(?:无需|不用|不要|先别|不必|并未|没有)(?:你|玩家)?(?:出示|举证)|(?:如果|假如|上次|听说|回忆|待会|稍后).{0,24}(?:出示|举证)/u.test(text))return false;
  return /(?:请|该|现在|需要|要求|来|拿|要|能否|可以|你|^)(?:你|玩家|先|来|当庭|马上|立刻|给我|把.{1,12}){0,3}(?:出示|举证)|请从(?:魔女图鉴|手册)[^。！？]{0,12}选|(?:哪(?:一)?[个件项份张条种本段样]?|什么|何种|哪[里儿])(?:相关|当时|手头|现有|关键|有力|的|可以|能|用){0,3}(?:证据|证物)|(?:证据|证物)[^，。！？?]{0,12}(?:哪[个件项份张条种本段样一]|是什么|在哪里|拿出来|给我看)/u.test(text);
}
// AI links are inert, unique slices of this witness's own sentence. Never
// turn a script label, a repeated substring or an overlapping range into a link.
export function testimonyTerms(text,preferred) {
  if(typeof text!=='string' || !preferred)return [];
  const input=Array.isArray(preferred)?preferred:String(preferred).split('／');
  const ranges=[];
  for(const raw of input) {
    if(typeof raw!=='string')continue;
    const term=raw.trim().replace(/^【(.+)】$/u,'$1');
    if(!/^.{2,16}$/u.test(term) || /[<>|\r\n／]/u.test(term) || !/[\p{L}\p{N}]/u.test(term))continue;
    const start=text.indexOf(term), end=start+term.length;
    if(start<0 || start!==text.lastIndexOf(term) || ranges.some(r=>start<r.end && r.start<end))continue;
    ranges.push({term,start,end});
    if(ranges.length===3)break;
  }
  return ranges.sort((a,b)=>a.start-b.start).map(r=>r.term);
}
export function trialProofQuestion(text, caseOrDir='一周目第一章', owned) {
  const ask=/(?:请(?:你|玩家)?(?:先)?出示|请从(?:魔女图鉴|手册)[^。！？]{0,12}选|该(?:由)?你(?:来)?出示)([^。！？!?\n]*)/u.exec(text);
  if (!ask) return;
  if(/如果|假如|万一|待会|稍后|曾经|上次|听说|回忆|回放|复述|转述|录音|假设|模仿|说过|先别|不要|不用|无需/u.test(text.slice(0,ask.index)))return;
  const body=ask[1], caseName=trialCaseName(caseOrDir), clues=trialCaseClues(caseName,owned);
  if (!clues) return;
  // A later, unavailable title may contain an eligible shorter title.
  // Keep that longer span reserved even when only the old revision is held.
  const catalog=trialCases[caseName].clues;
  const exact=mentionedClues(body,clues===catalog?Object.keys(clues):Object.keys(clues).concat(Object.keys(catalog)));
  if (exact.length) return exact.length===1 && Object.hasOwn(clues,exact[0]) ? exact[0] : undefined;
  if (caseName==='一周目第一章') {
    const fruit=/果盘|水果|苹果/u.test(body), stream=/直播|重放|影像/u.test(body);
    if (fruit!==stream) return fruit?'水果的照片':'直播回放';
  }
}
const controls = new Set([
  '场景','音乐','CG','模式','环境音','音效','机关图','异议','举证','案件','进度',
  '开庭','审问','震屏','火焰','过场','对话样式',
  '镜头','分屏','分镜','叠镜','同框','单人','收镜','再演','手势','表情','脸色','神态','走位','选项',
]);
const option = /^(表情|脸色|神态|站位|远近|微动作|形态|手势)\s*=\s*(.*)$/u;
export const stageModes = ['日常','审判庭'];
export const walks = ['靠近','再靠近','退至中景','走近','从左入场','从右入场','向左退场','向右退场'];
export const panels = ['左切入','右切入','横切入','左斜切','右斜切'];
export const splitStyles = ['平切','斜切','压入'];
export const framings = ['全景','中景','近景','特写','复位'];
export const compositions = ['居中','居左','居右'], tilts = ['水平','左倾','右倾'];
export const faces = ['平静','高兴','生气','沉思','惊讶','害怕','哭泣','脸红'];
const faceAliases = new Map([
  ['默认','平静'],['平常','平静'],['正常','平静'],['冷静','平静'],['淡漠','平静'],['面无表情','平静'],['冷淡','平静'],
  ['开心','高兴'],['愉快','高兴'],['喜悦','高兴'],['欢喜','高兴'],['兴高采烈','高兴'],
  ['愤怒','生气'],['发怒','生气'],['恼火','生气'],['气愤','生气'],['怒火','生气'],
  ['思考','沉思'],['思索','沉思'],['若有所思','沉思'],['凝重','沉思'],['怀疑','沉思'],['警惕','沉思'],['审视','沉思'],
  ['震惊','惊讶'],['吃惊','惊讶'],['错愕','惊讶'],['愣住','惊讶'],['呆住','惊讶'],['愕然','惊讶'],['大惊','惊讶'],
  ['恐惧','害怕'],['惊恐','害怕'],['畏缩','害怕'],['胆怯','害怕'],['战栗','害怕'],['发抖','害怕'],
  ['悲伤','哭泣'],['难过','哭泣'],['哀伤','哭泣'],['落泪','哭泣'],['流泪','哭泣'],['痛哭','哭泣'],
  ['害羞','脸红'],['羞涩','脸红'],['羞恼','脸红'],['尴尬','脸红'],['赧然','脸红'],
]);
const semanticFaceGroups = [
  [['好奇'], ['好奇','困惑','认真','沉思']],
  [['冷眼'], ['冷眼','瞪视','严肃','沉思']],
  [['怒斥','暴怒','怒吼','喝斥','斥责'], ['怒斥','暴怒','冷眼','瞪视','生气']],
  [['严肃','认真','坚定','正色','冷峻'], ['严肃','认真','坚定','瞪视','沉思']],
  [['困惑','疑惑','迷茫','不解','纠结','为难','无奈'], ['困惑','困扰','沉思']],
  [['慌张','慌乱','焦急','紧张','惊慌','手足无措'], ['慌张','紧张','困扰','害怕','惊讶']],
  [['冷笑','坏笑','嘲讽','戏谑','调侃','玩味','得意','奸笑','轻蔑'], ['似笑非笑','冷笑','得意','微笑','高兴']],
  [['低落','沮丧','失望','委屈','痛苦','含泪','忧郁','阴沉'], ['低落','失望','委屈','痛苦','含泪','阴沉','沉思']],
  [['微笑','轻笑','浅笑','苦笑','强笑'], ['微笑','高兴']],
  [['狂笑','大笑','兴奋','激动','闪眼'], ['狂笑','星星眼','微笑','高兴']],
  [['无语','嫌弃','鄙夷','白眼','叹气'], ['无语','嫌弃','冷眼','困扰','沉思']],
  [['失神','无光','呆滞','空洞'], ['失神','无光','惊讶','沉思']],
  [['尖叫','崩溃'], ['尖叫','害怕','哭泣']],
];
const semanticFallback = new Map(semanticFaceGroups.flatMap(([keys, chain]) => keys.map(k => [k, chain])));
export const faceLabel = value => faceAliases.get(value) || value;
const extraFaceLabels = id => hasCover(id) && !hasWholePortrait(id) ? [...fineFaceLabels(id),coverFace] : fineFaceLabels(id);
const coverGuide = '常服少女双手捂脸、从指缝露出偏执目光时，单独用「'+coverFace+'」。普通害羞、吃醋时不用。不要叠加手势或脸色，换回其他表情即可解除。';
// Normal costume only. Whole portraits have no generic layer to fall back to.
export function portraitFaceLabels(id) {
  return hasWholePortrait(id) ? wholeFaceLabels(id).filter(label=>!reactions.includes(label))
    : [...new Set([...faces,...extraFaceLabels(id)])];
}
export function validFaceFor(id, value) {
  if (typeof value !== 'string') return false;
  const label = faceLabel(value);
  if (label===coverFace) return hasCover(id);
  return faces.includes(label) || Boolean(id && fineFaceFor(id, label)) || Boolean(id && wholeFaceLabels(id).includes(label));
}
function strictFaceFor(id, label) {
  if (!id || typeof label !== 'string') return false;
  return hasWholePortrait(id)
    ? wholeFaceLabels(id).includes(label)
    : validFaceFor(id,label);
}
export function resolveFaceFor(id, value) {
  if (typeof value !== 'string') return undefined;
  const label = faceLabel(value);
  if (!id || strictFaceFor(id, label)) return label;
  const chain = semanticFallback.get(label);
  if (chain) {
    const match = chain.find(cand => strictFaceFor(id, cand));
    if (match) return match;
  }
  return label;
}
export const reactions = ['冒汗','脸色发白','泛红','平复'];
const toneAliases=new Map([['苍白','脸色发白'],['发白','脸色发白'],['脸色不好','脸色发白'],['阴沉','脸色发白'],['阴沉脸','脸色发白'],['阴影','脸色发白'],['阴影蔽目','脸色发白'],['黑脸','脸色发白'],['脸红','泛红'],['出汗','冒汗'],['恢复','平复']]);
const toneLabel=value=>toneAliases.get(value) || value;
export const shakeLevels = ['轻','中','重'];
export const transitionEffects = ['黑场','闪白','闪红','恢复'];
export const printerStyles = ['默认','简约','直播'];
export const debateActions = ['开始','结束'];

export function parseStandPosition(value) {
  if (value === '左') return 30;
  if (value === '中') return 50;
  if (value === '右') return 70;
  if (typeof value === 'string') {
    const pct = /^(\d{1,3}(?:\.\d+)?)%$/.exec(value.trim());
    if (pct) {
      const n = Number(pct[1]);
      if (Number.isFinite(n) && n >= 0 && n <= 100) return Math.min(92, Math.max(8, Math.round(n)));
    }
  }
}

export function parseActorPair(raw) {
  const cleaned = String(raw || '').replace(/[（(][^）)]*[）)]/gu, '').trim();
  const parts = cleaned.split(/[,，、]/u).map(s => s.trim()).filter(Boolean);
  if (parts.length < 2) return null;
  const first = actorId(parts[0]), second = actorId(parts[1]);
  if (!first || !second || first === second) return null;
  if (parts.length > 2) {
    // Reject explicit 3+ actor lists, but tolerate trailing framing commentary after two named actors.
    const rest = parts.slice(2);
    if (rest.some(token => actorId(token))) return null;
    if (!rest.every(token => /[左右中同桌并肩近远镜靠站]/u.test(token))) return null;
  }
  return [first, second];
}

function readCues(row, id) {
  const f = typeof row?.face === 'string' ? faceLabel(row.face) : undefined;
  const faceOk = f && validFaceFor(id,f);
  if (faceOk && f===coverFace) return {face:f};
  const r = typeof row?.reaction === 'string' ? toneLabel(row.reaction) : undefined;
  return {...(faceOk && {face:f}),...(reactions.includes(r) && {reaction:r})};
}
function readDetail(row) {
  const detail=row?.detail;
  if (!Array.isArray(detail?.on) || detail.on.length>64 || !detail.on.every(i=>Number.isInteger(i) && i>=0 && i<256)) return {};
  return {detail:{on:[...new Set(detail.on)],...(detail.angle===2 && {angle:2})},...(reactions.includes(row.toneOverride) && {toneOverride:row.toneOverride})};
}
function visibleLook(row,id,receipt) {
  const witch=row.witch===true && hasWholePortrait('Creature'+id), rendered=witch?'Creature'+id:id;
  const hand=gestureFor(rendered,row.gesture), gesture=hand==='收势'?undefined:hand;
  if (!hasWholePortrait(rendered)) {
    const look=readCues(row,rendered), guarded=look.face || look.reaction || row.faceSet===true;
    if (look.face===coverFace) return look;
    const detail=readDetail(row);
    const sourceHand=gesture && row.sourceHand===gesture;
    if (gesture && (sourceHand || (!detail.detail && (!guarded || faceSafeHands[id].includes(gesture))))) look.gesture=gesture;
    if (receipt && sourceHand) look.sourceHand=gesture;
    if (receipt) Object.assign(look,detail);
    if (receipt && row.faceSet===true && !look.face && !look.reaction) look.faceSet=true;
    return look;
  }
  // Older floors sometimes reported the regular form's emotion on a whole sprite.
  const frame=wholeFrame(rendered,row.frame) || (gesture && gestures[rendered][gesture]);
  const look=frame?readCues(wholeFace(rendered,frame,row.face),rendered):{};
  if (witch) look.witch=true;
  if (gesture && frameForHand(rendered,gesture,gestures[rendered][gesture],frame)===frame) look.gesture=gesture;
  if (receipt) {
    if (frame) look.frame=frame;
    if (row.faceSet===true) look.faceSet=true;
    const cue=readCues(row.cue,rendered), regular={...readCues(row.regular,id),...readDetail(row.regular)};
    if (Object.keys(cue).length) look.cue=cue;
    if (witch && Object.keys(regular).length) look.regular=regular;
  }
  return look;
}

export function readPlacements(rows,allowed,receipt=true) {
  const result = [], seen = new Set();
  for (const row of rows.slice(0,16)) {
    const id = actorId(row?.name);
    if (!id || seen.has(id) || (allowed && !allowed.has(id)) || ![row.x,row.y,row.scale].every(Number.isFinite)) continue;
    if (row.x < -30 || row.x > 130 || row.y < -30 || row.y > 110 || row.scale < .5 || row.scale > 2.5) continue;
    result.push({name:actorNames.get(id),x:row.x,y:row.y,scale:row.scale,...visibleLook(row,id,receipt)});
    seen.add(id);
  }
  return result;
}

// Only currently visible staging data may enter model context.
export function visibleDirection(view,receipt=true) {
  const result = {};
  if (stageModes.includes(view?.stageMode)) result.stageMode = view.stageMode;
  const cast = new Set((Array.isArray(view?.cast) ? view.cast : []).map(actorId).filter(Boolean));
  const nameOf = value => cast.has(actorId(value)) ? actorNames.get(actorId(value)) : undefined;
  if (Array.isArray(view?.placements)) result.placements = readPlacements(view.placements,cast,receipt);
  const shot = view?.shot;
  if (shot && typeof shot === 'object') {
    const selected = {};
    for (const [key,values] of Object.entries({panel:panels,split:splitStyles,lens:framings,side:compositions,tilt:tilts}))
      if (values.includes(shot[key])) selected[key] = shot[key];
    for (const key of ['subject','second']) if (nameOf(shot[key])) selected[key] = nameOf(shot[key]);
    if (shot.follow === true) selected.follow = true;
    if (selected.panel && selected.subject) {
      Object.assign(selected,visibleLook(shot,actorId(selected.subject),receipt));
      const lower=shot.under;
      if (lower && panels.includes(lower.panel) && nameOf(lower.subject))
        selected.under={panel:lower.panel,subject:nameOf(lower.subject),...visibleLook(lower,actorId(lower.subject),receipt)};
    }
    if (Object.keys(selected).length) result.shot = selected;
  }
  const replay=view?.reenact;
  if (result.stageMode==='审判庭' && replay && replayAsset(replay.chapter,replay.shot))
    result.reenact={chapter:replay.chapter,shot:replay.shot,...(replay.black===true && {black:true})};
  return result;
}

export function parseStageRow(row) {
  // Treat a full-width separator like the same standalone action in prose.
  if(/^\s*选项\s*｜/u.test(row))row=row.replace('｜','|');
  const [first,...parts] = row.split('|'), head = first.trim();
  if (!parts.length) return {kind:'plain',text:row};
  if (controls.has(head)) {
    const args=parts.map(p=>p.trim());
    if ((head==='脸色' || head==='神态') && args.length>1) args[1]=toneLabel(args[1]);
    if (head==='表情' && args.length>1) args[1]=faceLabel(args[1]);
    return {kind:'control',head,args};
  }
  const debate = head === '辩论';
  const speaker = debate ? (parts.shift() || '').trim() : head;
  const options = Object.create(null);
  let thought = false;
  if (speaker !== '旁白') {
    while (parts.length > 1) {
      const modifier = parts[0].trim();
      if (modifier === '心声') thought = true;
      else if (modifier === '画外' || modifier === '留镜') options.画外 = true;
      // Some writers put a bare pose after an explicit expression. Only consume
      // actor-specific gesture names, leaving unknown text and literal pipes alone.
      else if(options.表情 && !options.手势 && Object.hasOwn(gestures[actorId(speaker)]||{},modifier)) options.手势=modifier;
      else if (debate && modifier.startsWith('核心词=')) options.核心词=modifier.slice(4).trim();
      else {
        const match = option.exec(modifier);
        if (!match) break;
        const name=match[1]==='脸色'?'神态':match[1], value=match[2].trim();
        options[name]=name==='神态'?toneLabel(value):name==='表情'?faceLabel(value):value;
      }
      parts.shift();
    }
  }
  return {kind:'speech',speaker,text:parts.join('|'),options,thought,debate};
}

export function validSpeaker(name,playerName,{legacy=false}={}) {
  if (!name || name.length>24 || /[<>/\\=]/u.test(name)) return false;
  return legacy ? !playerLabels.includes(name) && (name!==playerName || Boolean(actorId(name))) : !isPlayerSpeaker(name,playerName);
}

// Ena appends its plan on a fresh line, sometimes followed by a Shiro note.
// Project a complete tail only. Do not consume inline tags, incomplete blocks,
// leading text, ordinary dialogue after a tag, or a stand-alone note.
export function playerTextWithoutPlan(text) {
  if (typeof text!=='string' || !/<plot\b/i.test(text))return text;
  const marker=/(?:\r?\n){1,2}[ \t]*(?=<plot(?:\s|>))/iu.exec(text);
  if (!marker || !text.slice(0,marker.index).trim())return text;
  const tail=text.slice(marker.index+marker[0].length);
  if (!/^<plot(?:\s[^>]*)?>(?:(?!<\/?plot\b)[\s\S])*<\/plot\s*>(?:\s*<note(?:\s[^>]*)?>(?:(?!<\/?note\b)[\s\S])*<\/note\s*>)?\s*$/iu.test(tail))return text;
  return text.slice(0,marker.index).trimEnd();
}

// Strip common third-party preset planning/meta/MVU XML blocks and unwrap <content>/<now_plot>
// so dual-API directing and fallback playback only process story prose.
// Walk outer blocks in order. An example inside a note can itself mention
// <think> and a planner can quote its closing tag in a Markdown template.
// Those examples must never become prose, director commands or rewards.
const presetNotes=/<(?:(think|thinking|thought|reasoning|konatan_planning~?|planning|plan|cot|draft)|(advice|tucao|UpdateVariable|Analysis|JSONPatch|StoryEvent|progress|Memory|details|disclaimer|ManosabaParallel|bbs_start|bbs_end|bbs_items|bbs_vars|scene_time|summary|action))(?:\s[^>]*)?>/gi;
const mieNotes=/<(lore_search|acg_think|combat_driver|story_driver|story_scene_format|parallel_line_drive|parallel_line|locator|memory_log|wlog|status|special_status|affinity|npc_log|secure_log|selection|htmlcontent)(?:\s[^>]*)?\/?>/i;
function withoutPresetNotes(text,{settlement=false,mie=false,keepLines=false,requireComplete=false,onBlock,onNote}={}){
  const open=new RegExp(mie?presetNotes.source+'|'+mieNotes.source:presetNotes.source,'gi');
  const code=/```[\s\S]*?```|`[^`\r\n]*`/;
  let visible='',start=0,match;
  while((match=open.exec(text))){
    visible+=text.slice(start,match.index);
    if((match[3] || /^bbs_/i.test(match[2])) && match[0].endsWith('/>')){start=open.lastIndex;continue;}
    const plan=match[1] || match[3],note=match[2];
    const nested=(match[1] || match[3])?'<'+(match[1] || match[3])+'(?:\\s[^>]*)?\\/?>|':'';
    const close=new RegExp((plan?code.source+'|':'')+nested+'</'+(plan || note)+'\\s*>','gi');
    close.lastIndex=open.lastIndex;
    let token,depth=1;
    while((token=close.exec(text))){
      if(!token[0].startsWith('<'))continue;
      // Izumi 1029 may quote its own closing tag followed by the start
      // of a tucao template without Markdown delimiters. Only skip that
      // example when a second real boundary precedes any new plan.
      if(/^konatan_planning~?$/i.test(plan) &&
          /^<content>\s*<tucao>\s*(?:\.{3}|…)/i.test(text.slice(close.lastIndex,close.lastIndex+80))){
        const next=/<\/tucao\s*>|<\/?konatan_planning~?\s*>/i.exec(text.slice(close.lastIndex));
        if(next?.[0].toLowerCase()===token[0].toLowerCase())continue;
      }
      if(token[0].startsWith('</')){if(!--depth)break;}
      else if(!token[0].endsWith('/>'))depth++;
    }
    if(!token)return requireComplete?undefined:visible;
    const body=text.slice(open.lastIndex,token.index);
    if(onBlock && match[3])onBlock(match[3].toLowerCase(),visible.length,body);
    if(onNote)onNote((match[1] || match[2] || match[3]).toLowerCase(),match[1]?'plan':match[3]?'mie':'note',body);
    start=open.lastIndex=close.lastIndex;
    if(settlement && /^(StoryEvent|progress)$/i.test(note))
      visible+=text.slice(match.index,start);
    else if(keepLines)visible+=text.slice(match.index,start).replace(/[^\n]/gu,'');
    else if(match[3]?.toLowerCase()==='parallel_line')visible+='\n';
  }
  return visible+text.slice(start);
}

function parseActionChoices(body){
  if(typeof body!=='string')return [];
  const list=[];
  for(const raw of body.replace(/\r\n?/g,'\n').split('\n')){
    const line=raw.trim();
    if(!line || /^<!--/.test(line) || /^<\/?[a-z_][^>]*>$/iu.test(line))continue;
    const cleaned=line
      .replace(/^\[Opt\d+[^\]]*\]\s*/iu,'')
      .replace(/^选项\s*[|｜]\s*/u,'')
      .replace(/^(?:[-*•]|\d+[.、）)])\s+/u,'')
      .trim();
    if(!isPlayerChoice(cleaned) || list.includes(cleaned))continue;
    list.push(cleaned);
    if(list.length>=8)break;
  }
  return list;
}

// Separate third-party preset blocks by role: planning/CoT, time/summary metadata,
// external option blocks (<action>), story prose, and settlement tags.
export function separatePresetContent(text){
  if(typeof text!=='string')return {planning:[],sceneTime:[],summaries:[],actionChoices:[],prose:'',settlement:''};
  const planning=[],sceneTime=[],summaries=[],actionChoices=[];
  const seenChoices=new Set();
  const raw=mieSceneText(text) ?? text;
  const cleaned=raw.replace(/<!--[\s\S]*?(?:-->|$)/gu,'');
  withoutPresetNotes(cleaned,{
    onNote:(tag,kind,body)=>{
      const trimmed=body.trim();
      if(kind==='plan')planning.push({tag,body:trimmed});
      else if(tag==='scene_time' && trimmed)sceneTime.push(trimmed);
      else if(tag==='summary' && trimmed)summaries.push(trimmed);
      else if(tag==='action'){
        for(const choice of parseActionChoices(body)){
          if(seenChoices.has(choice) || actionChoices.length>=8)continue;
          seenChoices.add(choice);
          actionChoices.push(choice);
        }
      }
    },
  });
  return {
    planning,
    sceneTime,
    summaries,
    actionChoices,
    prose:floorProse(text),
    settlement:floorSettlementTags(text,true),
  };
}

// MieMie writes ☆‹original› followed by the translation. Work inside a
// story_scene only: unmarked Chinese, names, punctuation and pauses are prose.
// Ordinary replies (including Izumi) keep their existing parsing rules.
function mieLine(line){
  let text=line.replace(/<\/?(?:t_small|t_big|t_s|span)(?:\s[^>]*)?>/giu,'');
  // A stage row may put the name and face *before* the original. Drop the
  // whole row when the translation follows on its own line.
  const marker=text.indexOf('☆‹');
  if(marker>=0){
    const prefix=text.slice(0,marker).trimEnd();
    if(!prefix || /[：:|]$/u.test(prefix)){
      const end=text.indexOf('›',marker+2);
      const translated=end<0?'':text.slice(end+1).trimStart();
      if(!translated)return '';
      text=prefix+translated;
    }
  }
  return text.replace(/^\s*\*{3,}\s*$/u,'')
    .replace(/^\s*典獄长(?=[：:|])/u,'典狱长');
}
export function mieSceneText(text,mode='prose'){
  if(typeof text!=='string' || !/<(?:story_scene|story_driver|combat_driver|lore_search|acg_think)(?=[\s>])/iu.test(text))return;
  // Strip whole outer notes first. A scene, stage instruction or reward
  // quoted in a driver, a parallel scene or the archive is never authoritative.
  const cuts=mode==='cuts' || mode==='cutPositions'?[]:null;
  const status=mode==='status'?[]:null;
  const keepLines=mode==='positions' || mode==='cutPositions',settlement=mode==='settlement' || mode==='events' || !!status;
  const source=text.replace(/<!--[\s\S]*?(?:-->|$)/gu,part=>keepLines?part.replace(/[^\n]/gu,''):'');
  const visible=withoutPresetNotes(source.replace(/<StatusPlaceHolderImpl\s*\/?>/giu,''),{settlement,mie:true,keepLines,requireComplete:!!status,
    onBlock:(cuts || status) && ((tag,offset,body)=>{
      if(tag==='parallel_line')cuts?.push({offset,body});
      if(tag==='status')status?.push({offset,body});
    })});
  if(visible===undefined)return;
  const scenes=[...visible.matchAll(/(?<!\x60)<story_scene(?:\s[^>]*)?>([\s\S]*?)(?:<\/story_scene\s*>|$)/giu)];
  if(status){
    // A complete, top-level status can substitute for an omitted receipt.
    // An explicit StoryEvent (even []) wins. Never expose status as prose,
    // progress, raw directives or part of the deputy's transcript.
    const last=scenes.at(-1);
    if(!last || !/<\/story_scene\s*>$/iu.test(last[0]) || status.length!==1 ||
       /<StoryEvent\b/iu.test(visible) || /[<>]/u.test(status[0].body))return;
    const end=last.index+last[0].length;
    if(status[0].offset<end || visible.slice(end).replace(/<progress(?:\s+(?:at|beat)\s*=\s*["']?\d{1,3}["']?)?\s*>[^<>]*<\/progress\s*>/iu,'').trim())return;
    return status[0].body;
  }
  if(cuts){
    // Collect only complete children of a real scene. The main text and
    // settlement paths above never inherit a parallel scene's tags or cues.
    const result=[];
    let index=0,previous=0,ordinal=0,preceding='';
    for(const scene of scenes){
      const end=scene.index+scene[0].length-(scene[0].match(/<\/story_scene\s*>$/iu)?.[0].length || 0);
      let from=end-scene[1].length;
      while(index<cuts.length && cuts[index].offset<=end){
        const {offset,body}=cuts[index++];
        if(offset<from || /<\/?(?:parallel_line|story_scene)(?=[\s>])/iu.test(body))continue;
        if(keepLines){
          ordinal+=visible.slice(previous,offset).split('\n').length-1;
          const side=withoutPresetNotes(body,{mie:true,keepLines:true});
          for(const [i,line] of side.split('\n').entries())result[ordinal+i]=mieLine(line).trim();
        }else result.push({before:preceding+visible.slice(from,offset),body});
        previous=from=offset;
        preceding='';
      }
      preceding+=visible.slice(from,end)+'\n';
    }
    return result;
  }
  if(!scenes.length){
    if(/^\s*<(?:lore_search|acg_think|combat_driver|story_driver)(?=[\s>])/iu.test(source))return '';
    return;
  }
  if(keepLines){
    // Leave a blank for every omitted source row. A repeated line in a
    // parallel scene must not steal the onstage speaker's expression.
    let previous=0,result='';
    for(const m of scenes){
      result+=visible.slice(previous,m.index).replace(/[^\n]/gu,'')+m[1];
      previous=m.index+m[0].length;
    }
    return result.split('\n').map(mieLine).join('\n');
  }
  const story=scenes.map(m=>m[1]).join('\n').split(/\r\n?|\n/u).map(mieLine).join('\n').trim();
  if(!settlement)return story;
  const last=scenes.at(-1);
  const tail=visible.slice(last.index+last[0].length).trim();
  // Only the writer's own trailing receipt can follow the visible scene.
  // Leave duplicate/invalid reports to progressReport's existing checks.
  const extra=tail.replace(/<(StoryEvent|progress)\b[^>]*>[\s\S]*?<\/\1\s*>/giu,'').replace(/^[ \t]*选项\s*[|｜][^\r\n]*$/gmu,'').trim();
  if(mode==='events' && extra){
    // Some presets append a footer after the receipt. Only take the complete
    // leading run of allowed blocks. Never search an unknown note for rewards.
    const block=/(?:<(StoryEvent|progress)(?:\s+(?:at|beat)\s*=\s*["']?\d{1,3}["']?)?\s*>[\s\S]*?<\/\1\s*>|选项\s*[|｜][^\r\n]*)\s*/iyu;
    let end=0;
    while(block.exec(tail))end=block.lastIndex;
    return story+'\n'+tail.slice(0,end);
  }
  return tail && !extra?story+'\n'+tail:story;
}

export const sideMusic=['日常','玩笑拌嘴','阴森宅邸','监牢巡行','不安逼近','突发惨剧','心底低语','幕间转折','无'];
export const sideSounds=['监视器','猫头鹰扑翅','猫头鹰叫','电流','按开关','拉动扳杆','缓慢脚步','脚步远去','打开铁门','敲击金属','机关触发','牢门落锁','杂响','钟声'];
export const sideLenses=['复位','近景','特写'];

// A cut is display data, never a second floor. Keep its original position
// separately so a director can number all main rows exactly as before.
export function mieParallelCuts(text,playerName){
  if(typeof text!=='string' || !/<parallel_line(?=[\s>])/iu.test(text))return [];
  const cuts=[];
  let after=0,script=false;
  for(const {before,body} of mieSceneText(text,'cuts') || []){
    let prose=[];
    const flush=()=>{after+=proseDialogue(originalFloorProse(prose.join('\n')),playerName).length;prose=[];};
    for(const line of before.replace(/(<\/?ManosabaPlay\s*>)/giu,'\n$1\n').split(/\r?\n/u).map(mieLine)){
      if(/^<\/?ManosabaPlay\s*>$/iu.test(line)){flush();script=line[1]!=='/';}
      else if(script){if(line.trim() && parseStageRow(line).kind==='speech')after++;}
      else prose.push(line);
    }
    flush();
    let place='';
    const visible=withoutPresetNotes(body,{mie:true,onBlock:(tag,_,value)=>{
      if(tag!=='locator' || place)return;
      const room=(value.match(/地点\s*[:：]\s*([^\r\n]+)/u)?.[1] || value).split('·').at(-1).trim();
      if(/^[\p{Script=Han}\dF]{1,16}$/u.test(room))place=room;
    }});
    const translated=visible.split(/\r?\n/u).map(mieLine).join('\n')
      .replace(/<ManosabaCues\b[^>]*>[\s\S]*?(?:<\/ManosabaCues\s*>|$)/giu,'');
    const ownScript=/^\s*<ManosabaPlay\s*>([^<>]*)<\/ManosabaPlay\s*>\s*$/iu.exec(translated);
    const wrapped=ownScript && playBlock(text);
    const clean=wrapped?ownScript[1]:originalFloorProse(translated);
    const lines=clean.split('\n').filter(line=>line.trim() && !/^\s*<\/?[a-z_][^>]*>/iu.test(line) &&
      parseStageRow(line).kind!=='control');
    const rows=script || wrapped?lines.flatMap(line=>{
      const row=parseStageRow(line);
      if(row.kind==='plain')return proseDialogue(line,playerName);
      if(row.text && isPlayerSpeaker(row.speaker,playerName))return [{...row,player:true}];
      return row.text && validSpeaker(row.speaker,playerName)?[row]:[];
    }):proseDialogue(lines.join('\n'),playerName);
    if(rows.length)cuts.push({after,place,rows});
  }
  return cuts;
}

// Settlement tags belong outside the performed script, planning and preset notes.
export function floorSettlementTags(text,events=false) {
  const raw=mieSceneText(text,events?'events':'settlement') ?? (text || '');
  return withoutPresetNotes(raw.replace(/<!--[\s\S]*?(?:-->|$)/gu,''),{settlement:true,mie:events})
    .replace(/<StatusPlaceHolderImpl\s*\/?>/gi,'')
    .replace(/<ManosabaPlay\b[^>]*>[\s\S]*?(?:<\/ManosabaPlay\s*>|$)/gi,'');
}
// ADV numbers restart in every chapter of both acts. Keep the player's
// chapter-first address separate from the internal ActNN_ChapterNN key.
const numerals='〇一二三四五六';
export function progressAddress(chapter,value){
  if(!courtChapter(chapter))return value;
  return '第'+numerals[chapter.at(-1)]+'章.第'+numerals[chapter[4]]+'幕.'+value;
}
const ordinal=s=>numerals.includes(s)?numerals.indexOf(s):Number(s);
const address=/^(?:第([1-6一二三四五六])章\.第([12一二])幕|第([12一二])幕\.第([1-6一二三四五六])章)\./u;
// Only the writer's final line describes where the performed scene stopped.
// Never interpret a quoted example, a player turn or a director cue as a clock.
export function parseProgressValue(raw) {
  if (typeof raw !== 'string') return;
  const value=raw.trim().replaceAll('．','.');
  const scope=address.exec(value);
  const chapter=scope && 'Act0'+ordinal(scope[2]||scope[3])+'_Chapter0'+ordinal(scope[1]||scope[4]);
  const m = /^(?:adv(\d{1,3})\.(?:0([1-5])\.)?)?(日常|空白时间|调查|庭审|完)$/iu.exec(value.slice(scope?.[0].length || 0));
  if (!m) return;
  const [,n,part,kind] = m;
  if (part && (Number(n)!==5 || kind!=='日常' || chapter && chapter!=='Act01_Chapter01')) return;
  return {kind, adv:n?'Adv'+String(Number(n)).padStart(2,'0'):'', ...(part && {part:Number(part)}),...(chapter && {chapter})};
}
export function floorProgress(text) {
  return progressReport(text).progress;
}
const clockOrder={清晨:0,午后:1,傍晚:2};
export function parseClockTransition(raw,current){
  if(typeof raw!=='string' || !current || !Number.isSafeInteger(current.day) || current.day<1)return;
  const s=raw.trim(),curIdx=clockOrder[current.period] ?? -1;
  let day,period;
  const abs=/^转至第(\d{1,3})天(清晨|午后|傍晚)$/u.exec(s);
  if(abs){
    day=Number(abs[1]);period=abs[2];
  }else if(s==='转至次日清晨' || s==='转至翌日清晨'){
    day=current.day+1;period='清晨';
  }else if(s==='转至午后' || s==='转至傍晚'){
    day=current.day;period=s.slice(2);
  }else return;
  const nextIdx=clockOrder[period];
  if(!Number.isSafeInteger(day) || day<current.day || (day===current.day && nextIdx<=curIdx))return;
  return {day,period};
}
export function progressReport(text,transition,expectedChapter) {
  // Some presets put the last writer line just INSIDE content/now_plot, then
  // append MVU notes. Only peel those two closing wrappers, never arbitrary
  // trailing prose or markup. Ambiguous duplicate reports cannot set a clock.
  const outer=floorSettlementTags(text).replace(/<StoryEvent\b[^>]*>[\s\S]*?(?:<\/StoryEvent\s*>|$)/giu,'');
  const count=(outer.match(/<progress\b/giu) || []).length;
  if(count!==1)return {invalid:count>1};
  const tail=outer.trimEnd().replace(/(?:<\/(?:content|now_plot)\s*>\s*){1,2}$/iu,'').trimEnd();
  const match=/(?:^|\n|[。！？…!?」”]|<\/(?:content|now_plot)\s*>)[ \t]*<progress(?:\s+(?:at|beat)\s*=\s*["']?(\d{1,3})["']?)?\s*>\s*([^<>]{1,32}?)\s*<\/progress\s*>$/iu.exec(tail);
  const beatNum=match?.[1]?Number(match[1]):0;
  const transitionBeat=Number.isInteger(beatNum) && beatNum>=1 ? beatNum : undefined;
  const value=match?.[2];
  // The pinned stage supplied either one adjacent slot (legacy v2 string) or
  // multi-slot/multi-day forward clock targets (writerProgressVersion===1).
  if(match && transition){
    if(typeof transition==='string' && value===transition)
      return {progress:{kind:'空白时间',adv:''},advance:true,...(transitionBeat && {transitionBeat})};
    if(typeof transition==='object' && transition.multiSlot && transition.current){
      const targetClock=parseClockTransition(value,transition.current);
      if(targetClock)return {progress:{kind:'空白时间',adv:''},advance:true,targetClock,...(transitionBeat && {transitionBeat})};
    }
  }
  const progress=match && parseProgressValue(value);
  if(!progress)return {invalid:true};
  if(progress.chapter && expectedChapter && progress.chapter!==expectedChapter)return {invalid:true,wrongChapter:true};
  return {progress,...(transitionBeat && {transitionBeat})};
}

// Refer to the current native scene, never to an unreached clue or suspect.
export function caseProgressLabel(chapter,kind,done=[],phase='') {
  const events=caseEvents[chapter]?.events;
  const key=kind==='庭审' ? (phase==='裁决尾声'?'verdict':'open') :
    kind==='调查' ? (phase==='候庭'?'summon':phase==='搜查'?'investigate':'discovery') :
    done.includes('outcome')?'outcome':null;
  if(!key || !events)return kind;
  const last=[...done].reverse().find(k=>/_Adv\d+$/u.test(events[k]?.source));
  const scene=(kind==='调查' && phase==='搜查' && last ? events[last] : events[key]) || events[last];
  const adv=/_(Adv\d+)$/u.exec(scene?.source)?.[1];
  return adv?adv+'.'+kind:kind;
}
export const playerStatRules = '能力可取知识、勇气、灵巧、体贴、魅力，每项一次 1～3 点，每楼合计至多 5 点。普通对话、计划和待选行动本身没有成长。';
export const playerEventGuide = '【男主】男主确实在本楼锻炼能力时，按他实际做过的事记录成长。例如 {"action":"stat","stat":"知识","amount":2,"text":"核对了三份证词的时间差"}，amount 为整数。'+playerStatRules+
  '居所或处境确有变化时，player_status 只含发生变化的字段，如 {"action":"player_status","room":"新居所","status_note":"已发生的变化"}。';
// The outer layout differs between presets. Keep exactly one shared contract for the payload.
export const eventReceipt='每楼恰好一个 <StoryEvent>JSON 数组</StoryEvent>，最多 32 项。标签内只有数组，不含代码围栏或分析。没有有效事件也返回 <StoryEvent>[]</StoryEvent>。';
const relationshipJudgment='【本楼关系复核】以本楼主线为准。每位在场少女的回应里，哪些话流露了亲近或疏远，哪些话表明采信或起疑？好感与信任分别判断，可同楼同增、同减或一升一降，两项都允许不变。\n'+
  '好感增用 affection。留座、等同行、受照顾害羞时，看她的话里是否流露在意或想多相处，有才记 low。主动关心安危或展露脆弱 mid，深厚依恋 high。礼貌道谢、旁观或获救本身不加好感。受冷落刺伤、被利用而疏远、背叛决裂依次为 hurt 的 low、mid、high。害羞嘴硬、吃醋拌嘴、傲娇挖苦不记 hurt。\n'+
  '采信或托付用 trust。认可具体判断并照做 low，交托要事 mid，托付性命 high。失信起疑用 distrust，敷衍可疑 low，隐瞒要事 mid，构陷背约 high。单纯放松或道谢不足以证明信任。';
const spokenChanges=relationshipJudgment+'每个有依据的人都单独记录，好感和信任都有依据时分两条提交，trust 只代表信任，affection 只代表好感。\n'+
  '每人每项至多一条。id 为本人全名，quote 是她本楼同一行的连续原话，保留标点，不含署名、旁白或心声。以上四项用 level 分档。明确诱因可用 causeQuote 摘录此前同场男主的话或写他行动的旁白。例如 [{"action":"trust","id":"角色全名","level":"low","quote":"照你说的办"},{"action":"affection","id":"角色全名","level":"mid","quote":"你手还在抖，我有点担心你"}]。';
export function relationshipEventGuide(witness=true,pair=true,{solo=false,axesOnly=false}={}){
  if(solo)return relationshipJudgment+'男主独处，没有直接交流，两项都不记。';
  if(axesOnly)return spokenChanges+'本次仅结算上述四项。出示证物、质证成立、裁决和本地演出本身不计。';
  return [spokenChanges,
    '【警戒】她允许男主做的事和原先有什么不同？新把他当成威胁用 watch。解除误会后亲口撤回监视、允许靠近或放他进门用 stand_down，哪怕嘴上仍在呛他。仅仅同处一室不计。例 {"action":"stand_down","id":"角色全名","quote":"不用再盯着你了"}。',
    '【独占欲】谁目击了亲近，谁接受了安抚？'+(witness?'此前同场发过言、好感已达35且亲眼目睹的少女，列在获好感者的 affection 项里，如 "witnesses":["目击者全名"]。好感实增才带动目击者的独占欲。':'目击者好感未到35时，旁观不增加独占欲。')+
      '本人亲口接受男主单独安抚用 comfort，和 watch 一样带 id、quote。普通关心或心声不计。',
    pair?'【百合值】既有搭档的两句原话是否互相印证？同场履约或和解用 closer，明确失约反目用 rift。双方合记一条，如 {"action":"closer","id":"甲的全名","quote":"我来守约了","other":"乙的全名","reply":"我也说到做到"}。普通同框或缺一方原话不计。':'',
    '数值、连带变化和心锁由舞台结算。stat 的 text 写具体行动，quote 可省略。'
  ].filter(Boolean).join('\n');
}
export const playBlock = text => typeof text==='string' &&
  /<ManosabaPlay\s*>([\s\S]*?)<\/ManosabaPlay\s*>/i.exec(withoutPresetNotes(mieSceneText(text) ?? text));
export function floorProse(text) {
  return originalFloorProse(mieSceneText(text) ?? text);
}
// Only the old bookmark adapter needs the pre-filter order. Never send this
// unfiltered representation to the director or to the floor reader.
export function originalFloorProse(text) {
  if (typeof text!=='string') return '';
  const visible=withoutPresetNotes(text).replace(/<ManosabaPlay\b[^>]*>[\s\S]*?(?:<\/ManosabaPlay\s*>|$)/gi,'');
  return storyFromVisibleText(visible).replace(/^`{3}(?:html|xml|text|plaintext)?\s*`{3}$/i,'').trim();
}
export function extractStoryProse(raw) {
  return typeof raw==='string'?storyFromVisibleText(withoutPresetNotes(mieSceneText(raw) ?? raw)):'';
}
const choiceLine=/^选项\s*[|｜]\s*(.+)$/u;
// Trial controls belong to the stage. Reject them before a choice can
// hold the scene open, even when an older preset emits them as text.
const stageAction=/^(开始质证|自主指认|修正陈述|申请裁决|调取核验后裁决|继续质证|写下自己的行动|尋問を始める|結論を示す|訂正する|判決を求める|取寄せて検証後に判決|尋問を続ける|自分の行動を書く)$/u;
export function isPlayerChoice(label){
  return typeof label==='string' && !!label.trim() && label.length<=200 &&
    !/^\s*\[|【\s*导演指令\s*[：:]|[|｜\r\n]/u.test(label) && !stageAction.test(label.trim());
}
export function floorChoices(text,{includeAction=true}={}) {
  if (typeof text!=='string' || (!text.includes('选项') && (!includeAction || !/<action(?:\s[^>]*)?>/iu.test(text)))) return [];
  const list=[];
  if (text.includes('选项')) {
    const source=withoutPresetNotes(mieSceneText(text,'settlement') ?? text,{settlement:true})
      .replace(/<ManosabaPlay\b[^>]*>[\s\S]*?(?:<\/ManosabaPlay\s*>|$)/gi,'')
      .replace(/<!--[\s\S]*?(?:-->|$)/g,'')
      .replace(/<pic\b[^>]*\/\s*>|<pic\b[^>]*>[\s\S]*?(?:<\/pic\s*>|$)/giu,'')
      .split(/<(?:StoryEvent|progress)\b/iu,1)[0]
      .replace(/<\/?(?:content|now_plot|evidenceLog|bbs_start|bbs_end|bbs_items|bbs_vars)(?:\s[^>]*)?\/?>/gi,'');
    for (const raw of source.replace(/\r\n?/g,'\n').split('\n')) {
      const label=choiceLine.exec(raw.trim())?.[1]?.trim();
      if (!isPlayerChoice(label) || list.includes(label)) continue;
      list.push(label);
      if (list.length>=8) break;
    }
  }
  if (list.length || !includeAction) return list;
  const play=playBlock(text)?.[1];
  if (play && play.replace(/\r\n?/g,'\n').split('\n').some(raw=>isPlayerChoice(choiceLine.exec(raw.trim())?.[1]?.trim())))
    return [];
  return separatePresetContent(text).actionChoices;
}
function storyFromVisibleText(visible) {
  let text=visible
    .replace(/<\/?(?:bbs_start|bbs_end|bbs_items|bbs_vars)(?:\s[^>]*)?\/?>/gi, '')
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<pic(?:\s[^>]*)?>[\s\S]*?<\/pic\s*>/gi, '')
    .replace(/<(?:StatusPlaceHolderImpl|pic)\b[^>]*\/?>/gi, '');
  const contents = [...text.matchAll(/<content(?:\s[^>]*)?>([\s\S]*?)<\/content\s*>/gi)]
    .map(m => m[1].trim()).filter(Boolean);
  if (contents.length) text = contents.join('\n\n');
  const plots = [...text.matchAll(/<now_plot(?:\s[^>]*)?>([\s\S]*?)<\/now_plot\s*>/gi)]
    .map(m => m[1].trim()).filter(Boolean);
  if (plots.length) text = plots.join('\n\n');
  text = text
    .replace(/<\/?(?:content|now_plot|evidenceLog)(?:\s[^>]*)?>/gi, '')
    .replace(/\r\n?/g, '\n')
    .split('\n').map(l => l.trim()).filter(l => l && !/^[（(【\[]\s*第\s*\d+\s*楼\s*[）)】\]]$/u.test(l) && !choiceLine.test(l)).join('\n');
  return text;
}

const namedRoles = [...aliases.keys()].filter(name=>/\p{Script=Han}/u.test(name))
  .sort((a,b)=>b.length-a.length).join('|');
const leadingRole = new RegExp('^('+namedRoles+')','u');
const narratorBreak = new RegExp('[。！？；]|[，,](?=\\s*(?:'+namedRoles+'))','u');
const speechCue = /说(?:道|着|完|了)|问(?:道|了)|(?:说|问)(?=[：:，,。\s]|$)|(?:冷冷|淡淡|轻声|低声|沉声|柔声|急切|颤声|沙哑|冷|轻|苦|嗤|叹|答|喊|嚷|喝|叫|念|写|笑)道(?=[：:，,。\s“「『"]|$)|回答|反问|追问|质问|打断|插嘴|插话|补了?一句|补充|嘀咕|咕哝|呢喃|喃喃|开口|冷笑|轻笑|苦笑|嗤笑|嘲讽|调侃|挑衅|吐槽|低声|轻声|沉声|柔声|颤声|怒吼|低吼|大喊|嘶喊|尖叫|哭喊|喝斥|呵斥|咆哮|哽咽|催促|结结巴巴|写下|(?:举起|翻开|亮出)素描本/u;
const stageActorHead = name => Boolean(actorId(name) || /^(?:玩家|男主(?:角)?|主角|你|我|@?player|user|\{\{user\}\})$/iu.test(name));

export function signedDialogue(line) {
  const match=/^([^：:\n]{1,256})[：:][ \t]*(.+)$/u.exec(line) ||
    /^【([^】\n]{1,256})】[ \t]*(.+)$/u.exec(line) ||
    /^\{([^}\n]{1,64})\}[ \t]*([「『“"].+)$/u.exec(line);
  if (!match) return;
  let name=match[1].trim(), text=match[2];
  if (name.startsWith('**') && (name.endsWith('**') || text.startsWith('**'))) {
    if (!name.endsWith('**')) text=text.slice(2).trimStart();
    name=name.replace(/^\*\*|\*\*$/gu,'').trim();
  }
  name=name.replace(/^【(.+)】$/u,'$1').trim();
  const noted=/^([^（(]{1,32}?)\s*[（(][^）)]{1,24}[）)]$/u.exec(name);
  const head=noted && noted[1].trim().replace(/^\*\*|\*\*$/gu,'').trim();
  if (head && stageActorHead(head)) name=head;
  return {name,text,offset:line.length-text.length};
}

function narrationSubject(text,playerName,includePlayer,previous) {
  let actor = includePlayer ? previous : undefined;
  for (const sentence of text.split(narratorBreak)) {
    const clause = sentence.trim().replace(/^(?:这时|此时|随后|接着)[，,]\s*/u,'');
    if (!clause) continue;
    const playerSubject = includePlayer && ((playerName && !actorId(playerName) && clause.startsWith(playerName) && playerName) ||
      /^(?:男主角?|主角|玩家|我(?!们)|你(?!们)|\{\{user\}\})/iu.exec(clause)?.[0]);
    const name = playerSubject || leadingRole.exec(clause)?.[1];
    if (!name) {
      if (!/^她(?!们)/u.test(clause) && !(includePlayer && actor==='玩家' && /^他(?!们)/u.test(clause))) actor = undefined;
      continue;
    }
    const rest = clause.slice(name.length).trimStart();
    const other = leadingRole.exec(rest.replace(/^(?:、|和|与|跟|同|以及)\s*/u,''));
    actor = (!includePlayer && name===playerName) || /^(?:们|的)/u.test(rest) || other ||
      /^(?:离开|退场|走出|走远|一直沉默|没有开口|没说话)/u.test(rest) ? undefined : (playerSubject ? '玩家' : actorId(name));
  }
  return actor;
}

// Plain prose can establish a speaker without a separate director. Only infer from
// a neighbouring named subject or an actual speech attribution in the same line.
export function proseDialogue(text,playerName,{legacy=false}={}) {
  const beats = [];
  let previousSubject, lastSpeaker, start=0;
  for (const raw of text.split('\n')) {
    const offset=start+raw.length-raw.trimStart().length;
    start+=raw.length+1;
    const line=raw.trim();
    if (!line) continue;
    const old=legacy && /^([^：:]{1,80})[：:]\s*(.+)$/u.exec(line);
    const signed=legacy ? old && {name:old[1].trim(),text:old[2]} : signedDialogue(line);
    const name=signed?.name;
    if (name && (legacy ? playerLabels.includes(name) || (name===playerName && !actorId(name)) : isPlayerSpeaker(name,playerName))) {
      if (!legacy) beats.push({speaker:'玩家',text:signed.text,player:true,sourceOffset:offset+signed.offset});
      previousSubject = undefined;
      lastSpeaker='玩家';
      continue;
    }
    if (name && actorId(name)) {
      const trailed=!legacy && /^([“][^“”]+[”]|[「][^「」]+[」]|[『][^『』]+[』]|"[^"]+")([ \t]*[\p{Script=Han}][^“”「」『』"]*)$/u.exec(signed.text);
      if (trailed && trailed[2].trim()) {
        beats.push({speaker:name,text:trailed[1]});
        const tail=trailed[2].trim();
        beats.push({text:tail});
        previousSubject = narrationSubject(tail,playerName,true,actorId(name));
      } else {
        beats.push({speaker:name,text:signed.text});
        previousSubject = undefined;
      }
      lastSpeaker=name;
      continue;
    }
    const quotes = [...line.matchAll(/“[^“”]+”|「[^「」]+」|『[^『』]+』|"[^"]+"/gu)];
    if (quotes.length===1) {
      const [quote] = quotes, before=line.slice(0,quote.index), after=line.slice(quote.index+quote[0].length);
      let speaker = previousSubject;
      if (before.trim() || after.trim()) {
        const speakerBefore = (speechCue.test(before) || /[：:]\s*$/u.test(before))
          ? narrationSubject(before,playerName,!legacy,/^他(?!们)/u.test(before) && lastSpeaker==='玩家' ? lastSpeaker : undefined) : undefined;
        const speakerAfter = speechCue.test(after)
          ? narrationSubject(after.replace(/^[，,。\s—]+/u,''),playerName,!legacy) : undefined;
        speaker = speakerAfter || speakerBefore;
        if (speakerBefore && speakerAfter && speakerBefore!==speakerAfter) speaker = undefined;
      }
      if (speaker) {
        if (before.trim()) beats.push({text:before});
        beats.push({speaker,text:quote[0],...(speaker==='玩家' && {player:true,sourceOffset:offset+quote.index})});
        if (after.trim()) beats.push({text:after});
        previousSubject = undefined;
        lastSpeaker = speaker;
        continue;
      }
    } else if (!legacy && quotes.length>=2) {
      const parts=[];
      let cursor=0, activeSpeaker=previousSubject, explicitAny=false, ambiguous=false;
      for (let i=0; i<quotes.length; i++) {
        const q=quotes[i], gap=line.slice(cursor,q.index), nextEnd=quotes[i+1]?.index ?? line.length;
        const tail=line.slice(q.index+q[0].length,nextEnd);
        let speaker;
        const hasCueBefore=speechCue.test(gap) || /[：:]\s*$/u.test(gap);
        const subjBefore=narrationSubject(gap,playerName,true,/^他(?!们)/u.test(gap.trim()) && (activeSpeaker==='玩家'||lastSpeaker==='玩家') ? '玩家' : activeSpeaker);
        if (hasCueBefore && subjBefore) { speaker=subjBefore; explicitAny=true; }
        else if (i>0 && activeSpeaker && (!subjBefore || subjBefore===activeSpeaker) && /[，,：:。！!？?]\s*$/u.test(gap.trim())) { speaker=activeSpeaker; }
        else if (i===0 && !gap.trim() && speechCue.test(tail)) {
          speaker=narrationSubject(tail.replace(/^[，,。\s—]+/u,''),playerName,true);
          if (speaker) explicitAny=true;
        }
        if (!speaker) { ambiguous=true; break; }
        if (gap.trim()) parts.push({text:gap});
        parts.push({speaker,text:q[0],...(speaker==='玩家' && {player:true,sourceOffset:offset+q.index})});
        activeSpeaker=speaker;
        cursor=q.index+q[0].length;
      }
      if (!ambiguous && explicitAny) {
        const rest=line.slice(cursor);
        if (rest.trim()) parts.push({text:rest});
        beats.push(...parts);
        previousSubject=undefined;
        lastSpeaker=activeSpeaker;
        continue;
      }
    }
    beats.push({text:line});
    previousSubject = quotes.length ? undefined : narrationSubject(line,playerName,!legacy,
      /^他(?!们)/u.test(line) && (previousSubject==='玩家' || lastSpeaker==='玩家') ? '玩家' : undefined);
    lastSpeaker=undefined;
  }
  return beats;
}

function characterTableRows(selectedIds) {
  const ids = selectedIds?.length ? selectedIds : [...actorNames.keys()];
  const rows = ['| 角色 | 招牌精细表情（通用8项+默认之外） | 常服手势（含脸部安全） | 整身/魔女已确认脸与手势 |', '| --- | --- | --- | --- |'];
  for (const id of ids) {
    const name = actorNames.get(id);
    if (!name) continue;
    const fines = extraFaceLabels(id);
    const hands = Object.keys(gestures[id] || {});
    const safe = faceSafeHands[id];
    const handText = hands.length
      ? hands.map(h => (safe && !safe.includes(h) ? h + '（无表情时用）' : h)).join('、')
      : '—';
    const wholeOwn = wholeFaceLabels(id);
    const witchId = 'Creature' + id;
    const witchHands = Object.keys(gestures[witchId] || {});
    const witchFaces = wholeFaceLabels(witchId);
    const extra = [
      ...(wholeOwn.length ? ['常服脸：' + wholeOwn.join('、')] : []),
      ...(witchFaces.length ? ['魔女脸：' + witchFaces.join('、')] : []),
      ...(witchHands.length ? ['魔女手势：' + witchHands.join('、')] : []),
    ].join('；') || '—';
    rows.push(`| ${name} | ${fines.length ? fines.join('、') : '—'} | ${handText} | ${extra} |`);
  }
  return rows.join('\n');
}

function musicGuideTable(terms = {}) {
  const listed = new Set();
  const lines = ['| 分类 | 调用名称 | 选曲参考 |', '| --- | --- | --- |'];
  for (const [group, items] of musicGuideGroups) {
    for (const [name, desc] of items) {
      listed.add(name);
      lines.push(`| ${group} | ${name} | ${desc} |`);
    }
  }
  const rest = (terms.music || []).filter(m => m !== '无' && !listed.has(m));
  if (rest.length) lines.push('', '其余可用曲目：' + rest.join('、') + '。停止音乐写 `音乐|无`。');
  return lines.join('\n');
}

// The deputy can only request a pose actually compatible with the selected face.
// Full-body sprites have a small, separate inventory, including witch variants.
function directorFaceRow(id,witch) {
  const sprite=witch?'Creature'+id:id;
  const name='| '+actorNames.get(id)+' | ';
  if(!hasWholePortrait(sprite)) {
    const safe=faceSafeHands[id] || [];
    const hands=safe.length?'手势 '+safe.join('、')+(id==='Meruru'?'（侧身禁用）':''):'省略手势';
    return name+'常服表情另有 '+extraFaceLabels(id).join('、')+' | '+hands;
  }
  const labels=[],tones=[],hands=[];
  for(const label of wholeFaceLabels(sprite)){
    const tone=reactions.includes(label);
    const frame=frameForFace(sprite,tone?undefined:label,tone?label:undefined,defaultFrame(sprite));
    if(!frame)continue;
    (tone?tones:labels).push(label);
  }
  for(const [gesture,key] of Object.entries(gestures[sprite] || {})){
    const compatible=labels.filter(label=>frameForHand(sprite,gesture,key,frameForFace(sprite,label)));
    if(compatible.length)hands.push(gesture+'仅配'+compatible.join('/'));
  }
  return name+(witch?'魔女':'整身')+'仅用 '+[
    labels.length?'表情 '+labels.join('、'):'保持当前画面',
    tones.length && '脸色 '+tones.join('、')+'（与表情二选一）',
    hands.length && '手势 '+hands.join('、'),
  ].filter(Boolean).join(' | ');
}

const closingTracks=new Set(['投票结果','宣告刑罚','魔女觉醒','动机揭示','情绪决堤']);
function directorScore({day,investigation,court,ending,replay,music,story,vocabulary}) {
  const tracks=new Map();
  function add(name,when) {
    if(!vocabulary?.music || Object.hasOwn(vocabulary.music,name))tracks.set(name,when);
  }
  if(day || investigation)add('典狱长广播','典狱长发布通知');
  if(replay)add('证言回顾','还原案发过程');
  for(const [group,items] of musicGuideGroups){
    for(const [name,description] of items){
      const selected=group==='日常与羁绊' ? day : group==='探索与悬疑' ? investigation :
        closingTracks.has(name) ? ending : court && !replay;
      if(selected)add(name,name==='日常'? '平日闲谈或用餐':description.split('、')[0]);
    }
  }
  if(day && !investigation){
    add('不安逼近','不安累积');
    add('骤见异状','突然发现异常');
  }
  if(day && /牢房.{0,8}(?:醒|睁眼)|醒来.{0,8}牢房/u.test(story))add('牢房苏醒','在牢里醒来');
  if(day && /对峙|剑拔弩张|冲突|争吵|吵起来|怒吼/u.test(story))add('剑拔弩张','冲突升级');
  if(investigation && /重新|重返|再查|回到现场/u.test(story))add('再查现场','重返现场');
  if(investigation && /翻阅|搜书|书架|古书/u.test(story))add('搜寻旧书','翻查书籍');
  return '音乐切换用 音乐|曲名。'+(music && music!=='无'?'原曲不合时换曲。':'开场按氛围选曲。')+
    '氛围转折段前切换，沿用时省略，停止用 音乐|无。\n'+
    [...tracks].map(([name,when])=>when+'→'+name).join('，');
}

// Text only shortlists optional assets. Use registered Chinese names, never file
// IDs or story text as commands. The local compiler owns case-event stills.
const reservedStills=new Set(Object.values(caseEvents).flatMap(c=>Object.values(c.events).map(e=>e.still).filter(Boolean)));
const soundActions=[
  [/推门|推开.{0,4}门|开(?:了|着)?门/u,'推开木门'],[/关(?:上|了)?门|门.{0,3}合上/u,'关木门'],
  [/叩门|敲(?:了|响|打).{0,4}门/u,'敲门'],[/牢门.{0,4}开|打开.{0,3}牢门/u,'打开牢门'],
  [/牢门.{0,4}锁/u,'牢门落锁'],[/(?:扇动|扑扇).{0,3}翅膀|扑棱|振翅/u,'猫头鹰扑翅'],
  [/脚步.{0,5}(?:靠近|走近|渐近|由远及近)/u,'脚步靠近'],[/脚步.{0,5}(?:走远|渐远|远去)/u,'脚步远去'],
  [/(?:拍|砸|捶).{0,5}桌/u,'拍桌'],[/倒(?:了|出)?.{0,3}茶/u,'倒茶'],[/放下.{0,5}(?:餐盘|托盘)/u,'放下托盘'],
  [/移(?:开|动).{0,3}椅子|拉开.{0,3}椅/u,'挪动椅子'],[/翻(?:开|动|了|过).{0,4}(?:书|一页)|翻页/u,'翻书'],
  [/写下|书写|落笔/u,'写字'],[/玻璃.{0,6}(?:碎|裂)/u,'玻璃碎裂'],
  [/钟响|钟.{0,3}敲响/u,'钟声'],[/手机.{0,6}(?:摔|落|掉)/u,'手机掉落'],[/消息.{0,4}(?:提示|响)/u,'消息提示'],
  [/打雷|雷声/u,'雷鸣'],[/电梯.{0,4}(?:叮|到达)/u,'电梯到达'],
  [/挥(?:下|动|舞|出).{0,4}镰刀|挥镰|镰刀.{0,4}挥/u,'挥落'],
  [/拔出.{0,4}(?:刺剑|长剑|剑)|挥(?:出|动).{0,4}(?:刺剑|剑)|刺剑.{0,4}寒光/u,'挥剑破风'],
  [/(?:猛然|突然|开始|拔腿)(?:狂奔|奔跑|逃跑)/u,'室内奔跑'],
];
const ambience=[
  [/鸟啼|鸟叫|啾啾/u,'鸟鸣'],[/暴雨|瓢泼|雨声/u,'大雨'],[/水流.{0,5}淋浴|淋浴.{0,5}水声/u,'淋浴水声'],
  [/手机.{0,5}(?:来电|铃声|响起)/u,'手机铃响'],[/电梯.{0,4}(?:上升|下降|启动)/u,'电梯运行'],
  [/(?:房子|宅邸|招待所).{0,6}(?:起火|燃烧)/u,'房屋燃烧'],
];
const illustrations=[
  [/典狱长.{0,6}(?:特写|占满画面)/u,'典狱长特写'],[/可可.{0,5}直播.{0,4}(?:特写|镜头)/u,'可可直播特写'],
  [/玛格.{0,6}(?:占卜|塔罗牌)/u,'玛格的占卜'],[/诺亚.{0,8}(?:蝴蝶画|画.{0,3}蝴蝶)/u,'诺亚的蝶画'],
  [/(?:摊|翻)开.{0,5}魔女古书/u,'摊开的魔女古书'],[/破(?:碎的)?窗.{0,4}特写/u,'破窗特写'],
];
const diagrams=[
  [/证言.{0,4}(?:时间轴|时间线|时间表)/u,'证言时间表'],[/房间.{0,4}(?:平面图|布局图)/u,'房间平面图'],
  [/现场.{0,5}(?:站位图|位置图)/u,'现场站位图'],[/电梯.{0,4}(?:剖面图|截面图)/u,'电梯剖面图'],
];

// Return whitelisted instructions, never text pasted from the supplied story.
export function directorAssets({story,vocabulary,replay,caseStill,commandsOnly=false}){
  if(!vocabulary || !story)return [];
  const {sfx={},sfxAliases={},ambient={},cg={},tricks={}}=vocabulary;
  const optional=story.split(/[。！？?!；\n]/u).filter(s=>!/并没有|并未|没有听到|明天|打算|不要|假如|如果|从没|回忆起/u.test(s)).join('\n')
    .replace(/(时间表|示意图|平面图|站位图|剖面图|截面图)的?第([一二三四五六七八九1-9])(?:版|张|页)/gu,
      (_,type,n)=>type+'·'+(Number(n) || '零一二三四五六七八九'.indexOf(n)));
  const actions=new Set();
  const add=name=>{if(Object.hasOwn(sfx,name))actions.add(name);};
  for(const [pattern,name] of soundActions)if(pattern.test(optional))add(name);
  for(const [name,key] of Object.entries(sfx))if(key.startsWith('Sfx_Scenario_') && optional.includes(name))add(name);
  for(const [alias,name] of Object.entries(sfxAliases))if(optional.includes(alias))add(name);
  if(!/猫头鹰|典狱长|咕咕/u.test(optional))actions.delete('猫头鹰叫');
  if(actions.has('脚步靠近') || actions.has('脚步远去') || actions.has('门外脚步'))actions.delete('缓慢脚步');
  if(actions.has('打开牢门') || actions.has('电梯开门') || actions.has('打开铁门'))actions.delete('推开木门');
  const blocks=[];
  const commands=(head,items)=>[...items].map(name=>head+'|'+name).join('、');
  if(actions.size)blocks.push('瞬时动作实际发生才选 '+commands('音效',actions)+'。');
  function candidates(registered,hints,blocked) {
    const hits=hints.filter(([pattern])=>pattern.test(optional)).map(([,name])=>name);
    return Object.entries(registered).filter(([name,key])=>{
      if(blocked?.has(key))return false;
      if(hits.includes(name) && !optional.includes(name+'·'))return true;
      // A requested plate ·12 must not also suggest the base plate or ·1.
      const index=optional.indexOf(name);
      return index>=0 && !/[·\d]/u.test(optional.charAt(index+name.length));
    }).map(([name])=>name);
  }
  const loops=candidates(ambient,ambience);
  const stills=replay || caseStill?[]:candidates(cg,illustrations,reservedStills);
  const plates=replay || caseStill?[]:candidates(tricks,diagrams);
  if(commandsOnly)return [['音效',actions],['环境音',loops],['CG',stills],['机关图',plates]]
    .flatMap(([key,items])=>[...items].map(name=>key+'|'+name));
  if(loops.length)blocks.push('持续声可选 '+commands('环境音',loops)+'。离开时写 环境音|无。');
  if(!replay && !caseStill){
    if(stills.length)blocks.push('正文明确展示对应画面才选 '+commands('CG',stills)+'，段后用 CG|无。');
    if(plates.length)blocks.push('正文明确展示示意图才选 '+commands('机关图',plates)+'，段后用 机关图|无。');
  }
  return blocks;
}

// The single-API book below keeps the complete reference. The deputy sees only
// portraits in the shot or speaking on this floor and the relevant score.
export function directorQuickRef(options={}) {
  const {actors=[],placements=[],replay}=options;
  const ids=[...new Set(actors.map(actorId).filter(Boolean))];
  const witches=new Set(placements.filter(p=>p.witch).map(p=>actorId(p.name)));
  const blocks=[];
  if(ids.length && !replay){
    blocks.push('表情与脸色必须丰富鲜活。每人首次说话或情绪转折前写 表情|角色|表情名。手势|角色|动作 只配实际动作，松手写 手势|角色|收势。优先保脸。');
    if(ids.some(id=>!witches.has(id) && !hasWholePortrait(id)))blocks.push(
      '常服通用表情 '+faces.join('、')+'。脸色|角色|脸色名 选冒汗、泛红、脸色发白、平复。发白仅限极度惊惧或崩溃，缓和后平复。');
    if(ids.some(id=>!witches.has(id) && hasCover(id)))blocks.push(coverGuide);
    blocks.push(...ids.map(id=>directorFaceRow(id,witches.has(id))));
  }
  blocks.push(directorScore(options));
  if(!options.numberedAssets)blocks.push(...directorAssets(options));
  return blocks.join('\n');
}

export function protocolSections(terms = {}) {
  const list = (key, fallback) => (terms[key] || fallback).join('、');
  return [
    ['演出语法与事件格式', [
      '# 魔裁百破 · 单 API 楼层演出手册',
      '',
      '> 每条助手回复的剧情正文放在一个完整的 `<ManosabaPlay>...</ManosabaPlay>` 块内（半角 `|` 分隔字段、半角 `=` 传参）。块内保持故事密度与角色声线。事件数组和进度行在演出块外，顺序以本楼指引为准。',
      '',
      '## 指令速查表',
      '| 演出内容 | 一行怎么写 | 效果 |',
      '| --- | --- | --- |',
      '| 切换日常场景 | `场景|食堂` | 切背景并清场，自动保持或切回日常模式 |',
      '| 音乐 / 环境音 / 音效 | `音乐|审判`、`环境音|大雨`、`音效|拍桌` | 切换声道；`音乐|无` / `环境音|无` 停止该声道 |',
      '| CG / 机关图 | `CG|典狱长特写`、`机关图|证言时间表·2` | 显示原作插画或机关叠图；`CG|无` / `机关图|无` 收起 |',
      '| 旁白 | `旁白|门外响起缓慢的脚步声。` | 叙述文本，不切换发言角色 |',
      '| 角色对白（沿用状态） | `樱羽艾玛|你听见了吗？` | 显示姓名牌与立绘，沿用本楼已设表情/站位 |',
      '| 角色带参对白 | `樱羽艾玛|表情=坚定|脸色=冒汗|站位=35%|远近=近|我有异议！` | 切换精细表情/脸色/手势/站位（支持 `左/中/右` 或 `0%–100%`） |',
      '| 角色心声 | `樱羽艾玛|心声|（不对……时间线对不上。）` | 以括号内心独白显示 |',
      '| 角色画外 / 留镜发言 | `典狱长|画外|咳咳，那名特殊囚犯由本座负责。` | 保留当前画面（空镜或听者反应表情），不切出新立绘、不抢镜头，只署名说话 |',
      '| 独立改表情/脸色/手势 | `表情|蕾雅|狂笑`、`脸色|蕾雅|脸色发白`、`手势|希罗|抱臂` | 在旁白或无声镜头前提前改写可见角色状态 |',
      '| 日常走位、单人与同框 | `单人|紫藤亚里沙`、`同框|艾玛,汉娜`、`走位|雪莉|靠近` | `单人` 切干净单人居中立绘；`同框` 排双人；`同框|无` 清场留空镜 |',
      '| 日常遮罩分镜（极克制） | `分镜|蕾雅|横切入`、`叠镜|汉娜|左斜切`、`收镜|全部` | **仅在底镜已有他人时**偶尔做突发插话/瞥视（整楼 0～2 次）；绝不在空屋给单人套分镜 |',
      '| 过场 / 震屏 / 框体 | `过场|闪白`、`过场|黑场`、`过场|恢复`、`震屏|中`、`对话样式|直播` | 全屏闪白/闪红/黑场、画面震动、切换默认/简约/直播弹幕框 |',
      '',
      '## 参数与画面连续规则',
      '| 参数 | 可用值 | 写法与继承 |',
      '| --- | --- | --- |',
      '| `表情` | 8 项通用表情 + `默认` + 各角色招牌精细表情（见《角色立绘调用表》） | 在本楼延续；`表情=默认` 恢复平静基础脸 |',
      '| `脸色` / `神态` | `冒汗`、`脸色发白`、`泛红`、`平复` | 与表情叠加（均保留眼神）；`脸色发白`仅限极度惊惧/崩溃/黑化，普通疲倦或拌嘴禁用；情绪缓和后写`脸色=平复`恢复 |',
      '| `手势` | 各角色表内已核实手势，或 `收势` | **脸部优先**：手势与表情冲突时省略手势，只在原文有动作时使用 |',
      '| `形态` | `常服`、`魔女` | 十三名少女可切魔女整身形态 |',
      '| `站位` | `左`(30%)、`中`(50%)、`右`(70%) 或 `0%`–`100%`（如 `站位=38%`） | 仅用于日常平面；庭审席位自动沿用 3D 证人台 |',
      '| `远近` | `远`、`中`、`近` | 日常控制半身景别；庭内映射为全景/中景/近景 |',
      '| `微动作` | `' + list('motions',['点头','跳','摇晃','连跳','跌倒']) + '` | 仅用于日常平面立绘 |',
      '',
      '- **转场必切 `场景|`**（优先原则）：沿用当前舞台模式、位置与机位；一旦旁白描写人物实际抵达新房间或户外地点，**必须在抵达段前立即写 `场景|房间名`**（自动清场并切背景），禁止停留在旧牢房演食堂或大厅戏；仅口头提及、计划前往或回忆某地时不切。',
      '- **演出核心四原则**：① **90% 具名对白直接用正常立绘**：谁说话就让谁切出正常立绘，不用写多余开窗指令；日常底镜自动保持 1～2 人（绝不挤 3 人），想突出单人写 `单人|角色`，双人对谈写 `同框|甲,乙`。② **绝不在空背景/单人底镜上套 `分镜`，也不同侧叠镜**：画面里没有其他人或只有发言人自己时，严禁用 `横切入`/`左斜切`/`右斜切` 代替普通单人立绘；`分镜` 仅在底镜已有他人且需要突发打断/远景瞥视时偶尔使用（整楼最多 0～2 次），切回他人前立刻 `收镜|全部`。③ **`画外` 只用于真画外音或听者反应镜**：门外/通风口发声或镜头刻意停在听者表情上时写 `角色|画外|台词`，常规对话让发言人切立绘。④ **高密度精细表情与主动切 BGM（分镜克制 ≠ 表情偷懒）**：每位角色出场与每次语气、微情绪起伏都积极切换表内精细表情与脸色（含典狱长 `无语/严肃/惊讶/冒汗`），绝不一张默认脸演完全楼；但**严禁把 `脸色发白` 或安安 `病态` 用于普通大病初愈、疲倦或拌嘴吐槽**，情绪平复后及时写 `脸色=平复`；同时随气氛转折主动用 `音乐|曲名` 换曲。',
      '- 玩家发言用 `玩家|台词`，在对话发生的位置保留玩家原句或玩家已指定的台词。动作写作旁白，场外编排指令留在正文外。',
      '- 日常范例（空镜起手 → 单人入镜 → 画外应答留看听者反应）：',
      '```text\n<ManosabaPlay>\n场景|会客厅\n音效|惊愕\n旁白|天花板的铁百叶哗啦作响，几根白羽飘落。\n音乐|典狱长广播\n典狱长|画外|咳咳——吵什么呢，关于这位特殊囚犯，本座来说清楚。\n典狱长|站位=中|这位可是本座亲自挑来的变数呀。\n紫藤亚里沙|表情=怒斥|站位=中|你这臭鸟少打哑谜！男的怎么会混进魔女牢！？\n表情|紫藤亚里沙|惊讶\n典狱长|画外|因为“她”体内的东西，比你们想的更有趣呢。\n</ManosabaPlay>\n```',
      '',
      '## 舞台事件格式',
      '剧情正文结束后的结算范围由本楼指引确定。事件合用一个 JSON 数组，零变化对应空数组。典狱长与看守没有囚犯档案。',
      '- 主角身份概况记作 `???`。当面证实身份时才有 `{"action":"reveal_identity","identity":"身份名","quote":"逐字照录整拍原句"}`，猜测、提问和否认均不计。',
      '- 普通闲聊、口头计划和待选行动本身不产生变化。旧版变量补丁和整份变量表不参与结算。',
    ].join('\n')],
    ['角色立绘表情与手势调用表', [
      '# 角色立绘、精细表情与手势调用表',
      '',
      '- **全员通用 8 基础表情**：`平静`（别名 `默认`）、`高兴`、`生气`、`沉思`、`惊讶`、`害怕`、`哭泣`、`脸红`。',
      '- **全员通用 4 脸色/神态**：`冒汗`、`脸色发白`（额前阴沉苍白叠加，保留眼神；**仅限极度惊惧、崩溃或黑化**，普通疲倦/大病初愈/拌嘴禁用，缓和后用 `平复` 恢复）、`泛红`、`平复`。安安的 `病态` 同样仅限剧烈虚弱发作或崩坏时刻。',
      '- **优先保脸**：正文同时写表情与动作时优先保留脸部；未核实兼容的手势直接省略，只在原文保留动作描写。整身图（月代雪、典狱长、看守、魔女形态）仅用下表已确认的脸部与手势。',
      '- '+coverGuide,
      '',
      characterTableRows(),
      '',
      '### 精细表情与脸色用法示例',
      '```text\n橘雪莉|表情=星星眼|哇——这个诡计的构造太有意思了！\n二阶堂希罗|表情=侧身严肃|手势=抱臂|别急着下结论。\n莲见蕾雅|表情=害怕|脸色=脸色发白|……什……么……！？\n莲见蕾雅|表情=狂笑|脸色=平复|哈哈……哈哈哈，真精彩啊！\n```',
    ].join('\n')],
    ['中文场景插画与机关图列表', [
      '# 场景、CG 插画与机关图列表',
      '',
      '## 日常与探索场景（`场景|名称`）',
      '| 区域 | 可用场景名 |',
      '| --- | --- |',
      '| 监牢与通道 | 牢房、牢房铁门、地下过道、惩罚室过道、惩罚室过道深处、惩罚室、地下石廊、监牢入口、夜间监牢入口 |',
      '| 公馆室内 | 玄关大厅、会客厅、会客厅另一视角、食堂、医务室、医务室白昼、审判庭入口过道、宅邸过道、2F大厅、娱乐室、图书室、诺亚的画室、昏暗的画室、淋浴房、淋浴房血迹 |',
      '| 审判庭与设施 | 审判庭、审判庭中央席、仓库、仓库内侧、地下研究室、地下研究室内侧、冷冻室、焚烧炉、电梯前厅、电梯开门、电梯轿厢、电梯关门、电梯井入口 |',
      '| 招待所与户外 | 招待所、夜间招待所、招待所火场、招待所火灾后、地精之室、招待所客房、夜间招待所客房、水精之室、夜间水精之室、水精之室暗门、夜间水精之室暗门、火精之室、中庭、夜间中庭、花田、湖、夜间湖畔、围墙、晴空、星空、暗红迷雾 |',
      '',
      '## 原作 CG 插画（`CG|基本名` 或 `CG|基本名·编号`，收起写 `CG|无`）',
      list('cgGuide',['可可直播特写','典狱长特写']),
      '',
      '## 机关叠图（`机关图|基本名` 或 `机关图|基本名·编号`，收起写 `机关图|无`）',
      list('trickGuide',['证言时间表']),
    ].join('\n')],
    ['中文音乐环境音与音效选曲表', [
      '# 音乐、环境音与音效选曲表',
      '',
      '## 核心背景音乐（`音乐|调用名称`，停止写 `音乐|无`）',
      musicGuideTable(terms),
      '',
      '## 环境音（`环境音|名称`，停止写 `环境音|无`）',
      list('ambient',['无','鸟鸣','大雨']),
      '',
      '## 音效（`音效|名称`）',
      list('sfx',['钟声','翻书','写字']),
    ].join('\n')],
    ['审判庭镜头举证与再演手册', [
      '# 审判庭镜头、辩论、举证与案情再演手册',
      '',
      '## 审判庭核心指令速查表',
      '| 演出内容 | 一行怎么写 | 效果 |',
      '| --- | --- | --- |',
      '| 进入/离开立体法庭 | `模式|审判庭` / `模式|日常` | 切入 3D 圆形审判席（自动入席）或返回平面 |',
      '| 开庭与巡席环拍 | `案件|一周目第一章|open` | 写在主持人正式宣布开庭的当句前。首次审问另起一段写 `案件|一周目第一章|debate` |',
      '| 审问开始/结束动画 | `审问|开始`、`审问|结束` | 播放原作发光「审问开始 / 审问结束」标题演出 |',
      '| 集中白字辩论 | `辩论|橘雪莉|证言内容` | 使用原作无框白字辩论样式，自动切发言席 |',
      '| 主动质证 | `辩论|莲见蕾雅|核心词=直播里／没露过面|我在直播里没露过面。` | 审问中可给不同证人的多句证言标黄，每句一至三处，用全角／分隔。每处原文连续、唯一、不重叠，2至16字。只标可核对的事实，允许略过 |',
      '| 固定席位镜头 | `镜头|二阶堂希罗|特写|居左|右倾` | 依次可选景别（' + framings.join('/') + '）、构图（' + compositions.join('/') + '）、倾斜（' + tilts.join('/') + '） |',
      '| 恢复自动切席 | `镜头|跟随发言` | 解除固定机位与分屏，回到跟随发言人 |',
      '| 双人分屏对质 | `分屏|樱羽艾玛,莲见蕾雅|斜切` | 保持两席对质（可选 `' + splitStyles.join('/') + '`）；`分屏|无` 收回 |',
      '| 镜头震动 / 火焰 | `震屏|轻` / `震屏|中` / `震屏|重`、`火焰|开` / `火焰|关` | 庭审物理镜头震动（日常亦可用 `震屏`）、开启/关闭庭审火焰 |',
      '| 举证（开魔女图鉴） | `举证|一周目第一章|直播回放` 或 `举证|直播回放` | 紧接在提问句**之后**，等玩家翻图鉴点出示，选对才继续 |',
      '| 搭档异议动画 | `异议|樱羽艾玛|2`、`异议|二阶堂希罗|2`、`异议|魔女希罗|3` | 播放原作异议 Cut-In 动画与对应原生语音（编号 1/2/3） |',
      '| 案情再演 | `再演|一周目第一章|开场`、`再演|下一镜`、`再演|留黑`、`再演|收镜`、`再演|谢幕` | 按原作镜序播放确认后的案情插画（支持 ' + Object.keys(reenactments).join('、') + '） |',
      '',
      '## 庭审调度铁律',
      '- 赴庭与开庭分段写。开庭时可以配 `音乐|审判`。仅切换场景或模式不能开庭。日常的 `站位`、`走位`、`分镜/叠镜/收镜` 在庭内一律不用。',
      '- **举证规则**：提问先照录，`举证|...` 紧跟提问句之后、任何反驳揭晓之前；证物名须取自当前章节的魔女图鉴（支持全部 11 章）。单纯提及证物不开图鉴；选项、CG、再演不能代替举证。',
      '- **搭档与异议**：一周目默认搭档樱羽艾玛，二周目默认搭档二阶堂希罗。证物击破关键矛盾时在反驳前加对应 `异议|...|2`。',
      '- **再演黑场**：二周目第二章第 3/4 镜、二周目第三章第 4 镜后可用 `再演|留黑` 停在黑场讲述，再接 `再演|下一镜`；未查清案情前的盘问保持庭审席位。',
      '',
      '### 完整庭审范例',
      '```text\n<ManosabaPlay>\n音乐|审判\n案件|一周目第一章|open\n典狱长|魔女审判现在开庭。\n案件|一周目第一章|debate\n典狱长|审问开始。\n辩论|紫藤亚里沙|表情=怒斥|别装蒜了！画室的痕迹全对着你！\n镜头|樱羽艾玛|近景\n樱羽艾玛|心声|（不对——那场直播里有个反常的细节！）\n镜头|跟随发言\n樱羽艾玛|表情=坚定|请出示能重看当时直播画面的证物！\n举证|一周目第一章|直播回放\n震屏|中\n异议|樱羽艾玛|2\n分屏|樱羽艾玛,莲见蕾雅|斜切\n莲见蕾雅|表情=害怕|脸色=脸色发白|……什……么……！？\n莲见蕾雅|表情=狂笑|脸色=平复|哈哈……哈哈哈，真精彩啊！\n分屏|无\n</ManosabaPlay>\n```',
    ].join('\n')],
  ];
}
