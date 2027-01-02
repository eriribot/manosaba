// Act 1, ch.1, male route. PDF pp.18–30. The cursor is private to the
// reached page. Only the current caption is mirrored into message variables.
import {availablePerson} from './manosaba-case-routes.js';
import {afterLounge,loungeBrief,loungeTitle,supperBrief,overnightBrief} from './manosaba-lounge.js';
import {explicitOvernightTurn} from './manosaba-player-speech.js';
import {tourTitles,tourBrief} from './manosaba-scripted-days.js';

const first='Act01_Chapter01';
const titles={
  Adv05:'会客厅散场',Adv06:'回房与狱规',Adv07:'晚餐通知',Adv08:'第一顿晚餐',
  Adv09:'饭后的过道',Adv10:'清晨邀约',Adv11:'监牢探索',...tourTitles,
  Adv16:'第三日晚餐',Adv19:'晚餐前的过道',Adv20:'失物通报',Adv22:'联动直播',
  free:'自由行动'
};
export function beginFirstChapter(progress,opening) {
  if(progress.chapter!==first || progress.story || progress.done.some(id=>!id.startsWith('book.')))return progress;
  // Only a new, pinned questioning hand-off opts in. Old branches without
  // this marker cannot suddenly return to the attack after checking phones.
  const split=opening?.focus==='Adv05' && opening.loungePart===1;
  return {...progress,story:{phase:'Adv05',...(split && {loungePart:1,loungeBeat:0})}};
}
export function firstChapter(progress) {
  return progress?.chapter===first && Object.hasOwn(titles,progress.story?.phase) &&
    progress.done.every(id=>id==='rescue'||id==='expired'||id.startsWith('book.')) ? progress.story : undefined;
}
export function chapterCaption(progress,pending) {
  const story=firstChapter(progress),phase=story?.phase;
  if(!phase)return;
  if(story.sleeping)return 'Adv09 · 已就寝';
  if(phase==='Adv09' && story.curfew)return 'Adv09 · 宵禁';
  if(phase==='Adv11' && story.away)return 'Adv11 · 分头行动';
  if(phase==='Adv14' && story.atCourtyard)return 'Adv14 · 中庭';
  if(phase==='Adv06' && story.cellFree)return story.dailyVersion===1?'Adv06 · 单间等候':'Adv06 · 牢房空闲时间';
  if(phase==='Adv05' && loungeTitle(story.loungePart))return 'Adv05 · '+loungeTitle(story.loungePart);
  return phase==='free' ? (pending?'活动中':titles.free) : phase+' · '+titles[phase];
}
export function idleTurn(text) {
  // A submitted wait/continue counts as doing nothing. Opening the map, a
  // question, a quoted command and a stale booking are not a request to wait.
  return !text?.trim() || /^(?:我)?(?:什么(?:也|都)不做|不做任何事|不行动|不作为|原地等待|原地休息|休息(?:一下|一会儿?|一个时段)?|回房休息|继续(?:剧情)?|下一时段|(?:等待?|等到|直接到)(?:下(?:一|个|一个)时段|放风结束|明早|晚饭|晚餐|天亮)|跳过本时段|[.。…]{2,})[。！!]?$/u.test(text.trim());
}
// Accept a direct answer to a displayed invitation or an unambiguous trip.
// Resolve it against the same current map as a clicked draft.
export function spokenTrip(state,text){
  const {day,period}=state.dossier.globals;
  const command=(text||'').trim().replace(/[。！!]+$/u,'');
  if(invitedToLunch(state.dossier,state.progress) &&
    /^(?:我)?(?:中午|现在)?(?:(?:和|跟)艾玛(?:一起)?去(?:食堂)?吃午(?:饭|餐)|去食堂(?:和|找)艾玛(?:一起)?吃午(?:饭|餐)|去食堂赴约)$/u.test(command))return 'lunch';
  if(day===1 && /^(?:我)?(?:现在|先|直接)?(?:去|到|走到|前往)(?:隔壁(?:牢房)?|诺亚(?:的)?(?:牢房|房间|房门)|安安(?:的)?房门)(?:门口|前)?(?:看看|看一看|查看一下|敲门|找诺亚|找安安)?$/u.test(command))return 'door';
  if(day===2 && period==='清晨' && state.progress.story.contact==='Ema' &&
    /^(?:好[啊呀]?[，,]?)?(?:我)?(?:和你们|跟你们|跟艾玛和雪莉)?一起去(?:探索|转转|看看)?$/u.test(command))return 'explore';
}
// A notification only proves a stream started. Seeing the performance and
// later saving its replay are separate facts, neither grants the other.
export function watchesStream(text){
  const request=(text||'').replace(/【导演指令：[^】]*】/gu,'').trim();
  return !/如果|假如|听说|可能|昨天|昨晚|回放|不看|没看|没(?:有)?(?:打开|点开|收看)|不(?:想|愿|去|要|打算)?(?:收看|看|打开|点开)|[?？「“]/u.test(request) &&
    /^(?:(?:我|先|直接|在|到|等|晚上|八点|九点).{0,24}?)?(?:收看|观看|打开|点开|看完|看).{0,7}直播[。!！]?$/u.test(request);
}
export const streamPerformance='屏幕上，蕾雅用刺剑挑起一颗苹果。米莉亚把苹果收进口袋。';
export function watchedStream(state){
  return {...state,progress:changes(state.progress,{sawStream:true})};
}
const phaseAfter={Adv05:'Adv06',Adv06:'Adv07',Adv07:'Adv08',Adv08:'free',Adv16:'free',Adv19:'Adv20',Adv20:'free'};
const endsDinner=/晚(?:饭|餐)(?:已经|刚刚|总算|也)?(?:结束|散场|吃完|用完|过后|后放风)|(?:吃完|用完)(?:了)?晚(?:饭|餐)|餐盘(?:已经|被)?收走/u;
const uncertain=/要是|假如|如果|可能|似乎|也许|没(?:有)?(?:来|能|去|陪|接|送|答应|阻止|拦住|收回|清理|擦净)|拒绝|还没|并未|打算|准备|听说|据说|传闻|想象|回忆|昨日|昨天|昨晚|明天|曾经|计划|[「『“?？（(]/u;
const statements=lines=>lines.filter(line=>!line.player && !line.speaker && !line.thought)
  .flatMap(line=>line.text.match(/[^。！？!?]+[。！？!?]?/gu) || []).filter(s=>!uncertain.test(s));
const present=(d,id)=>availablePerson(d.prisoners[id]);
const changes=(progress,data)=>({...progress,story:{...progress.story,...data}});

// This break belongs to the reached page of the locked cell. It is never
// an outing, and both structured progress reports and prose can unlock it.
const rules=/狱规|监规|规定(?!时间|时限)|规章|规则|守则|罚则|条款|作息.{0,8}(?:罚则|处罚|门禁)|(?:罚则|处罚).{0,8}作息/u;
const finished=/(?:读|看|翻|阅|核对|核查|查阅|梳理|整理|剖析|浏览)完|(?:读|看|翻|核对|核查|梳理|整理|浏览|扫|过)(?:过|了)?(?:一遍|一轮)|从头.{0,5}(?:到尾|看完)|通读|阅毕|收入眼底|了然于胸|(?:默)?记(?:在心里|了下来|住了)/u;
const studied=/(?:仔细|认真|逐条|逐项|逐一).{0,8}(?:核对|核查|研读|查阅|阅读|读|看|整理|梳理|浏览)了|(?:核对|核查|研读|梳理|剖析)了.{0,20}(?:作息|罚则|条款|规定|狱规)/u;
const unfinished=/没|尚未|未曾|并未|未能|不曾|不想|还差|只差|正要|快要|即将|差点|决定|等你|等到|请|提醒|要求|让你|让他|先别|的话|再考虑|一半|[“”"]|(?:快|想|要|得|将|别)(?:要|能)?(?:看|读|核对)完/u;
const partial=/(?:第|前|其中|只.{0,4})[一二三四两\d]+条|只(?:读|看)完?了?[一两几]条/u;
function finishedRules(sentence,name){
  const s=name?sentence.replaceAll(name,'你'):sentence;
  if(!rules.test(s) || unfinished.test(s) || partial.test(s) ||
     /^(?:艾玛|樱羽艾玛|少女|她|别人|对方|典狱长|看守)/u.test(s.trim()) ||
     /(?:艾玛|少女|她).{0,10}(?:读|看|翻)完|看守.{0,6}叫你/u.test(s))return false;
  // Finishing a different page and opening the rules is still the start.
  if(/(?:看|读|翻)完[^，。]{0,12}(?:地图|日记|档案|资料|短信)|(?:规定|狱规).{0,12}(?:还剩|只看|没看)/u.test(s))return false;
  return finished.test(s) || studied.test(s);
}
export function readCellRules(state,line,playerName){
  const story=firstChapter(state?.progress);
  if(story?.phase!=='Adv06' || story.cellFree || line.procedure || line.memory || line.reenact)return state;
  const said=statements([line]);
  if(story.dailyVersion===1){
    if(line.offstage)return state;
    const start=s=>rules.test(s) && /打开|点开|翻到|点进|展开|开始|正在/u.test(s) &&
      !/核对完|读完|看完|翻完|查阅完|读过一遍|逐条核对了|仔细核对了/u.test(s);
    const reading=story.readingRules || said.some(start);
    const shut=reading && said.some(s=>!unfinished.test(s) &&
      /(?:他|你|男主|主角|^)(?:终于|轻轻|随后|慢慢)?(?:退出|收起|合上|关掉|关闭|看完|读完).{0,10}(?:细则|狱规|规定|规则|条款)/u.test(s));
    if(!shut && !said.some(s=>!start(s) && finishedRules(s,playerName)))
      return reading && !story.readingRules?{...state,progress:changes(state.progress,{readingRules:true})}:state;
    const {readingRules,...done}=story;
    return {...state,progress:{...state.progress,story:{...done,cellFree:true}}};
  }
  if(!said.some(s=>finishedRules(s,playerName)))return state;
  return {...state,progress:changes(state.progress,{cellFree:true})};
}
export function settleCellRulesReport(state,report,lines,playerName){
  const story=firstChapter(state?.progress);
  if(story?.phase!=='Adv06' || story.dailyVersion===1 || story.cellFree || report?.adv!=='Adv06' || report.kind!=='空白时间')return state;
  const validLines=lines.filter(l=>!l.procedure && !l.memory && !l.reenact);
  if(!statements(validLines).some(s=>finishedRules(s,playerName)))return state;
  return {...state,progress:changes(state.progress,{cellFree:true})};
}
const passing=/^(?:我)?(?:什么(?:也|都)不做|不做任何事|不行动|不作为|下一时段|休息一个时段|跳过本时段|(?:等待?|等到|直接到)(?:下(?:一|个|一个)时段|放风结束|明早|天亮))[。！!]?$/u;
export const waitsOutEvening=text=>passing.test(text?.trim()) || explicitOvernightTurn(text) ||
  /^(?:我)?(?:休息|回房休息|原地等待|等待宵禁|等到宵禁)[。！!]?$/u.test(text?.trim());
export function nightRest(text){
  if(waitsOutEvening(text))return true;
  const t=String(text || '').trim();
  if(/[「“"？?]|如果|假如|打算|考虑|也许|没去睡|不睡|不想睡|不回房/u.test(t))return false;
  const end=t.split(/[，,。！!]/u).filter(Boolean).at(-1)?.trim();
  return end && explicitOvernightTurn(end);
}
const bypassDoor=text=>nightRest(text) || /绕开|不去|不管|不看|没去|不参与|直接回房|不跟|离开这里/u.test(text||'');
function mealFacts(lines){
  const normalized=lines.filter(l=>!l.procedure && !l.memory && !l.reenact)
    .map(l=>typeof l.text==='string' && l.text.includes('『')
      ? {...l,text:l.text.replace(/『(\d{1,2}[:：]\d{2})』/gu,'$1')} : l);
  return statements(normalized)
    .filter(s=>!/没|未|将要|正要|等到|等你|等他|想等|打算|计划|猜|等晚[餐饭]|饭后再|晚餐结束后再|梦见|回想|曾经|[“”"]/u.test(s));
}
function entersMessHall(sentence,playerName){
  const s=playerName?sentence.replaceAll(playerName,'男主'):sentence;
  return !/(?:看着|望着|目送|看见|听见|跟他提起|想象|准备|即将|快要|还差|曾在)/u.test(s) &&
    (/推开食堂(?:木)?门/u.test(s) ||
      (/你|男主|他(?!人)|两人|二人|我们|众人|大家|一行人|^(?:走进|进入|来到|抵达|迈进|踏进)/u.test(s) &&
       /(?:走进|进入|来到|到了|到达|抵达|迈进|踏进).{0,8}食堂|在.{0,8}空桌.{0,6}坐/u.test(s)));
}

// A long answer can reach the curfew release after the return to the cell.
// Only a witnessed clock / entrance can move the cursor mid-reply. A timetable
// or somebody's plan cannot move it. Neither dinner nor dismissal awards AP.
export function reachedEveningAnchor(state,line,playerName,connected=false){
  const story=firstChapter(state.progress),phase=story?.phase;
  if(state.dossier.globals.day!==1 || !['Adv06','Adv07'].includes(phase) ||
      line.player || line.thought || line.memory || line.reenact || line.procedure || /^\s*[*（(]/u.test(line.text))return false;
  // Require both the just-heard alert and a present-tense release. Never let
  // a quoted rule, replayed announcement or a character imitating it set time.
  if(phase==='Adv06' && line.speaker==='典狱长'){
    const prior=line.previous;
    return !!prior && !prior.offstage && mealFacts([prior]).some(s=>
      !/录像|录音|回放|倒计时|以往|狱规|模拟/u.test(s) &&
      /手机.{0,32}猫头鹰.{0,10}提示音|(?:全体通知|广播|扩音器).{0,24}(?:响起|传来|传出|弹出)/u.test(s)) &&
      !/明天|明日|假如|如果|昨天|昨日|每[天日]|曾经|规定|将于|还没|尚未|没有|取消|推迟|[？?]/u.test(line.text) &&
      (/^\s*[『「“"]?(?:(?:下午|傍晚|晚间)[五5]点|17[:：]00|十七点).{0,10}晚[餐饭]放风(?:时间|时段)?(?:现在|正式|已经)?(?:开始|开启)/u.test(line.text) ||
       story.dailyVersion===1 && /^\s*[『「“"]?(?:(?:下午|傍晚|晚间)[五5]点|17[:：]00|十七点).{0,10}晚间放风(?:时间|时段)?(?:现在|正式|已经)?(?:开始|开启)/u.test(line.text));
  }
  if(line.speaker || line.offstage)return false;
  return mealFacts([line]).some(sentence=>{
    const s=playerName?sentence.replaceAll(playerName,'男主'):sentence;
    if(/狱规|规定|时间表|作息|距离|还差|将于|即将|预告|等着|准备|每[日天]|以往|录音|回放|倒计时/u.test(s))return false;
    if(connected && phase==='Adv06' &&
       (/(?:牢门|门锁|锁舌).{0,6}(?:下午五点|傍晚五点|17[:：]00|十七点)(?:整)?(?:响了|响起|弹开|解锁)|(?:下午五点|傍晚五点|17[:：]00|十七点)(?:整)?[，,。 ]{0,2}(?:牢门|门锁|锁舌).{0,6}(?:解锁|弹开|开启)/u.test(s) ||
        /(?:17[:：]00|十七点|下午五点|傍晚五点).{0,28}(?:扬声器|铃声|钟声|门锁).{0,24}(?:响起|解开|解锁|弹开)/u.test(s)))return true;
    if(connected && phase==='Adv07' && line.scene==='食堂' && /取餐台|取餐窗|配餐台|排着队|端着盘子|餐盘/u.test(s))return true;
    if(phase==='Adv07')return entersMessHall(s) ||
      /(?:推开.{0,5}门|(?:餐厅|食堂).{0,20}(?:吊灯|餐桌)).{0,55}取餐(?:窗口|吧?台)|(?:他|男主|你).{0,12}(?:端来|端起|端回|端着|放下|接过).{0,8}(?:餐盘|托盘|份饭)/u.test(s);
    const sounded=/(?:下午五点|傍晚五点|17[:：]00|十七点)(?:整)?的?(?:沉闷|悠长)?(?:报时声|钟声|铃声|集合通知).{0,8}(?:传来|响起|敲响|穿透|响彻|撞破|打破)/u;
    return sounded.test(s) || /(?:敲响|敲过|报出|响起)了?(?:下午|傍晚|晚间)(?:五点|5点)|(?:晚间|傍晚)(?:五点|5点)?.{0,10}放风时段(?:与晚餐|正式|终于)?(?:开启|开始)了?/u.test(s);
  });
}
// Keep the visible hand-off at the player's own return tray. Other diners
// can leave first, and a reminder that the lights will go out isn't curfew.
export function eveningPage(state,line,name){
  const story=firstChapter(state.progress),{day,period}=state.dossier.globals;
  if(story?.dailyVersion!==1 || day!==1 || !['Adv08','Adv09'].includes(story.phase) ||
      line.player || line.speaker || line.offstage || line.memory || line.reenact || line.procedure)return;
  const said=mealFacts([line]).map(t=>name?t.replaceAll(name,'男主'):t);
  if(story.phase==='Adv08' && said.some(t=>!/(?:打算|目送|望着|看着|看见|准备|正要|快要|过会儿|已经吃完的其他)/u.test(t) &&
    (/(?:男主|他(?!人|们)|主角|你|两人|一行人|众人|大家).{0,22}(?:离开|走出|迈出|出了|踏出)了?食堂/u.test(t) ||
     /(?:男主|他(?!人|们)|主角|你|两人|众人|大家).{0,19}(?:托盘|餐盘|空碗|餐具).{0,14}(?:推进|滑进|送回|交还|交给|放回|放进|送到|递进|放上).{0,12}(?:回收|窗口|传菜)/u.test(t) ||
     /(?:男主|他(?!人|们)|主角|你|两人|众人|大家).{0,15}(?:退还|交还|送还)了?.{0,12}(?:餐盘|托盘)/u.test(t) ||
     /(?:男主|他(?!人|们)|主角|你|两人|三人).{0,42}(?:走回|回到|返回|穿过).{0,12}(?:玄关|地下过道|地下.{0,4}通道|单间|牢房)/u.test(t))))
    return {day,period,progress:changes(state.progress,{phase:'Adv09',contact:null})};
  if(period==='傍晚' && said.some(t=>!/(?:提醒|依照|规定|即将|之前|到时候|准备)/u.test(t) &&
     /十[点记]|宵禁|就寝铃|22[:：]00|二十二点/u.test(t) && /落锁|熄灭|熄了灯|灯灭|强制锁闭/u.test(t)))
    return {day,period:'深夜',progress:changes(state.progress,{phase:'Adv09',curfew:true,contact:null})};
}
function supperOver(sentence,name,report){
  const s=name?sentence.replaceAll(name,'你'):sentence;
  if(/晚[餐饭](?:已经|刚刚|总算|也)?(?:结束|散场|过后|后放风)|食堂.{0,8}(?:空了|散场|只剩下空桌)/u.test(s))return true;
  if(/(?:众人|大家|人们|你|他|两人|主角|男主|少女们|一前一后)[^。！？!?]{0,20}(?:离开|走出|迈出|踏出|出了)了?食堂/u.test(s))return true;
  if(/(?:迈出|走出|离开|出了)食堂[^。！？!?]{0,16}(?:回到|来到|走进|进入).{0,10}(?:玄关大厅|地下过道|牢房|单间|会客厅)/u.test(s))return true;
  if(/^(?:艾玛|蕾雅|雪莉|汉娜|她|隔壁桌|同桌|有人|其他人)/u.test(s.trim()) && !/你|他|男主|主角|众人|大家/u.test(s))return false;
  // Putting cutlery on a tray is the start of dinner. Require a returned
  // tray or an actual handoff to the return rack, never just “放进托盘”.
  if((report?.kind==='空白时间' || /你|他|两人|男主|主角/u.test(s)) &&
     /(?:交还|送还|送回|退还).{0,10}(?:餐盘|托盘)|(?:交还|放回|放进|送还|送回|退还|收进).{0,12}(?:回收架|回收窗|传菜窗|回收处)|(?:餐盘|托盘).{0,12}(?:送回|交还|退还|放回|送还)/u.test(s))return true;
  return endsDinner.test(s) || /(?:餐盘|碗筷).{0,8}(?:收走|收拾干净)/u.test(s) ||
    report?.kind==='空白时间' && /吃完了最后一口/u.test(s);
}
function explicitlyStillDining(lines){
  const raw=lines.filter(l=>!l.player && !l.speaker && !l.thought && !l.procedure && !l.memory && !l.reenact).map(l=>l.text).join('。');
  return /(?:刚拿起筷子|刚开始吃|还没吃完|尚未吃完|晚餐还没结束|晚饭还没结束|还没有散席)/u.test(raw) &&
    !/(?:离开|走出|迈出|出了)食堂|回收架|回收窗|晚餐结束|晚饭结束/u.test(raw);
}
function explicitlyNoBell(lines){
  const raw=lines.filter(l=>!l.player && !l.speaker && !l.thought && !l.procedure && !l.memory && !l.reenact).map(l=>l.text).join('。');
  return /(?:晚餐|晚饭|通知|铃声).{0,8}(?:还没|尚未|并未|没有)(?:响|到|发来|传来)/u.test(raw);
}

// Trust valid structured progress signals from the writer first,
// falling back to broad prose observations when a tag was omitted.
export function sceneWait(story,focus,report,waiting,text,lines,playerName,dinnerThenRest=false) {
  if(story.phase==='Adv06'){
    if(passing.test(text?.trim()) || supperBrief(text) && !explicitlyNoBell(lines))return false;
    const hasMealOrBellCue=mealFacts(lines).some(s=>/晚[餐饭]|食堂|晚餐通知|铃声|提示音|门锁.{0,6}(?:打开|解开|解除)|牢门.{0,6}(?:打开|解锁|解开)|餐盘|放风/u.test(s));
    if(report && hasMealOrBellCue && !explicitlyNoBell(lines)){
      if(report.adv==='Adv07' && report.kind==='日常')return false;
      if(report.adv==='Adv08' && (report.kind==='日常' || report.kind==='空白时间' && !explicitlyStillDining(lines)))return false;
    }
    const bell=mealFacts(lines).some(s=>/(?:晚餐|晚饭)(?:时间(?:已经)?到了|开始|(?:的)?(?:通知|铃声|提示音).{0,8}(?:响|传来|收到|弹出))|(?:收到|弹出|发来|响起).{0,12}晚(?:餐|饭)(?:时间|通知|铃声)/u.test(s));
    return !bell;
  }
  if(story.phase==='Adv07'){
    if(passing.test(text?.trim()))return false;
    if(report?.adv==='Adv08' && (report.kind==='日常' || report.kind==='空白时间' && !explicitlyStillDining(lines)))return false;
    if(!report || report.adv==='Adv07')
      return !mealFacts(lines).some(s=>entersMessHall(s,playerName) || supperOver(s,playerName,report));
    return true;
  }
  if(story.phase==='Adv08'){
    if(story.dailyVersion===1 && explicitlyStillDining(lines))return true;
    if(waitsOutEvening(text))return false;
    if(dinnerThenRest && !waiting && report?.adv==='Adv08' && report.kind==='空白时间' && !explicitlyStillDining(lines))return false;
    // A blank-time label can appear while food is still on the table.
    // The player passing time or a reached dismissal supplies the boundary.
    return !mealFacts(lines).some(s=>supperOver(s,playerName,report));
  }
  if(idleTurn(text) && text && !/^继续(?:剧情)?[。！!]?$/u.test(text.trim()))return false;
  if(story.phase!=='free' && statements(lines).some(s=>endsDinner.test(s)) &&
      ['Adv05','Adv07','Adv16'].includes(story.phase))return false;
  if(!report || report.kind==='完')return !report && waiting && !idleTurn(text);
  const {adv,kind}=report;
  if(story.phase==='free'){
    if(kind==='日常' && focus && adv===focus)return true;
    return waiting && !idleTurn(text);
  }
  if(kind==='日常' && adv===phaseAfter[story.phase])return false;
  if(kind==='空白时间' && (!adv || adv===story.phase) && phaseAfter[story.phase]==='free')return false;
  return true;
}

// Day 1 has no spare afternoon. The after-dinner corridor follows supper.
export function nextAnchor(state,lines,report,{singleStep=false}={}) {
  const {progress,dossier}=state, story=firstChapter(progress);
  if(!story || story.phase==='free')return;
  const say=statements(lines);
  if(story.phase==='Adv22')return {day:5,period:'清晨',progress:changes(progress,{phase:'case'})};
  let phase=phaseAfter[story.phase];
  if(!phase)return;
  if(story.phase==='Adv05' && story.loungePart)
    return {day:dossier.globals.day,period:dossier.globals.period,progress:{...progress,story:afterLounge(story)}};
  if(story.phase==='Adv06'){
    const {cellFree,readingRules,...rest}=story;
    if(!singleStep){
      const atCanteenOrMeal=mealFacts(lines).some(s=>/食堂|晚[餐饭]|餐盘/u.test(s));
      const enteredCanteen=mealFacts(lines).some(s=>entersMessHall(s) || /推开食堂|走进食堂|来到食堂/u.test(s));
      if((report?.adv==='Adv08' || enteredCanteen) && atCanteenOrMeal && !explicitlyNoBell(lines))phase='Adv08';
      if(dossier.globals.day===1 && mealFacts(lines).some(s=>supperOver(s,undefined,report)))phase=story.dailyVersion===1?'Adv09':'free';
    }
    return {day:dossier.globals.day,period:'傍晚',progress:{...progress,story:{...rest,phase,contact:null}}};
  }
  if(!singleStep && dossier.globals.day===1 && mealFacts(lines).some(s=>supperOver(s,undefined,report)))phase='free';
  if(story.dailyVersion===1 && phase==='free' && dossier.globals.day===1)phase='Adv09';
  const flags={phase,contact:null};
  if(story.phase==='Adv19'){
    if(progress.done.includes('rescue') || dossier.globals.prevented_cases?.[first])
      return {day:4,period:'傍晚',progress:changes(progress,{phase:'free',contact:null})};
    flags.lastVisit=['Ema','Meruru'].filter(id=>present(dossier,id) &&
      !say.some(s=>s.includes(dossier.prisoners[id].name.slice(-2)) && /没去|放弃|离开过道|转身回房/u.test(s)));
  }
  const period=phase==='free' || phase==='Adv07' || phase==='Adv08'?'傍晚':dossier.globals.period;
  return {day:dossier.globals.day,period,progress:changes(progress,flags)};
}

// The stage decides who was free to help. Nobody is picked from an unrelated
// room by a random encounter roll. Facts contain IDs only, never model text.
function firstNight(state,action,lines,onlyObserved=false) {
  const {dossier:d,progress}=state, {day,period}=d.globals;
  if(Object.hasOwn(progress.story,'care'))return {};
  const said=statements(lines);
  const atDoor=atNoahDoor(action);
  const transfer=atDoor && said.find(s=>/(?:抱|背|搀|扶|送).{0,5}安安.{0,12}医务室|安安.{0,6}(?:抱|背|搀|扶|送).{0,8}医务室/u.test(s));
  // “你看见艾玛扶着安安” has an observer and a helper. Only the
  // subject of the actual carrying verb can replace the default helper.
  const carrier=transfer && [...transfer.matchAll(/(艾玛|蕾雅|诺亚|你|男主|主角)(?=.{0,9}?(?:抱|背|搀|扶|送))/gu)].at(-1)?.[0];
  const helper=({艾玛:'Ema',蕾雅:'Leia',诺亚:'Noah',你:'Player',男主:'Player',主角:'Player'})[carrier];
  const carried=helper==='Player' || present(d,helper)?helper:undefined;
  const before=transfer?said.slice(0,said.indexOf(transfer)):said;
  const safe=atDoor && !carried && before.some(s=>/收回(?:了)?(?:所有|全部|鲜红的|红色的)?(?:喷漆|颜料|红漆)|(?:擦净|清理干净|洗掉)了?.{0,5}(?:喷漆|颜料|红漆)|安安.{0,8}(?:安然无恙|并无不适|没有(?:晕倒|昏倒))/u.test(s));
  if(onlyObserved && !carried && !safe)return {};
  const here=id=>{
    if(carried && (id==='AnAn' || id===carried))return true;
    // A named move inside this outing beats the afternoon's last sighting.
    const name=d.prisoners[id].name;
    const went=before.findLast(s=>s.includes(name.slice(-2)) &&
      /走进|来到|一起去|前往|回到|留在|抵达|并肩走到/u.test(s) && /食堂|庭院|牢房|过道|医务室|会客厅|图书室|娱乐室/u.test(s));
    if(went)return /牢房|地下过道/u.test(went);
    if(action.actor===id)return action.room==='牢房';
    const seen=progress.outing?.[id];
    if(seen?.day===day && seen.period===period && seen.phase==='free')return seen.room==='牢房';
    return true;
  };
  if(!present(d,'AnAn') || !present(d,'Noah') || !here('AnAn') || !here('Noah') || safe)
    return {care:null};
  const witnesses=['Leia','Ema','Noah'].filter(id=>present(d,id) && here(id));
  const by=carried || witnesses[0];
  if(!by)return {care:null};
  const care={by,witnesses:[...witnesses,'AnAn']};
  if(present(d,'Meruru') && (action.actor!=='Meruru' || action.room==='医务室'))care.witnesses.push('Meruru');
  if(atDoor && carried)care.learned='witness';
  return {care};
}

export const atNoahDoor=action=>action?.id==='door' || action?.room==='牢房' && ['Noah','AnAn'].includes(action.actor);

// A local visit has no AP booking. Require a sighting on the player's page
// before processing an intervention. Keep that sighting across a floor break.
export function corridorStep(state,line,turn,name){
  const s=firstChapter(state.progress);
  if(s?.dailyVersion!==1 || s.phase!=='Adv09' || s.sleeping || Object.hasOwn(s,'care') ||
    line.player || line.speaker || line.memory || line.reenact || line.offstage || line.procedure ||
    bypassDoor(turn))return state;
  const page=name?{...line,text:line.text.replaceAll(name,'男主')}:line;
  const seen=s.doorSeen || statements([page]).some(t=>
    !/没有|没走|没去|未到|不去|没能|尚未|离开|绕开|转身走|决定|门后传来/u.test(t) &&
    /(?:男主|他|你|主角).{0,18}(?:走到|来到|站在|靠近|抵达|停在|看见|看到|望向|闻到).{0,26}(?:诺亚.{0,7}(?:房|门)|隔壁.{0,8}(?:房|门)|红漆|喷漆|通红的牢房)/u.test(t));
  if(!seen)return state;
  const at=s.doorSeen?state:{...state,progress:changes(state.progress,{doorSeen:true})};
  return observedCare(at,{id:'door'},[page]);
}

// A sleeping protagonist can miss Adv09. Resolve the girls' own branch
// without crediting him with a sighting, an outing or a private conversation.
export function firstMorning(state,lines){
  const {progress,dossier}=state;
  const care=firstNight(state,{id:'rest'},lines);
  const contact=present(dossier,'Ema')?'Ema':null;
  const {sleeping,curfew,...story}=progress.story;
  return {day:2,period:'清晨',progress:{...progress,story:{...story,...care,contact,phase:'Adv10'}}};
}

// Commit a visible intervention on its own page, even if the next page asks
// a question and the rest of the outing is continued in another floor.
export function observedCare(state,action,lines){
  if(!atNoahDoor(action) || state.dossier.globals.day!==1 || !['free','Adv09'].includes(firstChapter(state.progress)?.phase))return state;
  const facts=firstNight(state,action,lines,true);
  return Object.hasOwn(facts,'care')?{...state,progress:changes(state.progress,facts)}:state;
}

export function careAnswer(state,action,text) {
  const care=state?.progress?.story?.care;
  const query=text?.replace(/【导演指令：[^】]*】/gu,'') || '';
  if(!care || care.learned || state.progress.chapter!==first || !/安安/u.test(query) ||
    !/谁|怎么|送|抱|背|医务室|发生什么/u.test(query) || /假如|如果|不问|没问|别说/u.test(query))return;
  const id=action ? action.actor : state.progress.story.contact;
  if(!care.witnesses.includes(id) || !present(state.dossier,id))return;
  const named=['Ema','Noah','Leia','Meruru'].find(k=>query.includes(state.dossier.prisoners[k].name.slice(k==='Meruru'?-3:-2)));
  if(named && named!==id)return;
  const who=state.dossier.prisoners[id].name;
  const names={Leia:'蕾雅',Noah:'诺亚',Ema:'艾玛',Player:'你'};
  const by=care.by===id?'我':names[care.by];
  const reply=id==='AnAn'?'『是'+by+'送我去医务室的。』':
    id==='Meruru'?'安安到医务室的时候，是'+by+'送她来的。':
    '那天安安晕倒了，是'+by+'送她去医务室的。';
  return {speaker:who,text:reply,id};
}
export function heardCare(state,id) {
  const {progress}=state;
  if(!progress.story?.care || progress.story.care.learned)return state;
  return {...state,progress:changes(progress,{care:{...progress.story.care,learned:id}})};
}
export function knownCare(progress) {
  const care=progress?.story?.care;
  if(!care?.learned)return '';
  const by={Leia:'蕾雅',Ema:'艾玛',Noah:'诺亚',Player:'男主'}[care.by];
  const from={Leia:'蕾雅',Ema:'艾玛',Noah:'诺亚',AnAn:'安安',Meruru:'梅露露'}[care.learned];
  return (from?'男主听'+from+'说过，':'男主亲历，')+'第一晚是'+by+'送安安去医务室。';
}

const speakingTo=(lines,name)=>lines.filter(l=>!l.player && !l.thought && l.speaker===name);
const agreed=(lines,name)=>speakingTo(lines,name).some(l=>!/假如|如果|抱歉|对不起|下次|[?？]/u.test(l.text) &&
  /^(?:[「“『])?(?:好|行|可以|没问题)[。！!」”』]*$|好啊|好呀|我愿意|我陪你|走吧|一起去|我跟你|我答应|说定了|那就一起/u.test(l.text.trim()));
export function declinedOuting(lines,name){
  const absent=lines.some(l=>!l.speaker && !l.player && !l.thought && !/如果|假如|昨天|[?？]/u.test(l.text) &&
    (l.text.includes(name.slice(-2)) || /^她/u.test(l.text)) && /没(?:有)?来|爽约|没(?:能)?赴约|没(?:有)?出现|没等到|没见到/u.test(l.text));
  return absent || speakingTo(lines,name).some(l=>/我(?:今天|现在)?(?:不能去|不去|没空|不想去)|下次再约|改天吧|没法陪你|不能陪你|今天不行|不方便|我拒绝|不能答应|先走一步|我得先走/u.test(l.text));
}

// A typed invitation may be accepted in the performed scene. A proposal by
// itself is free. The persisted player turn and the reply must agree.
export function acceptedOuting(state,turn,lines,view){
  if(firstChapter(state?.progress)?.phase!=='free' || !turn?.text || turn.text.includes('【导演指令：') ||
    /假如|如果|明天|打算|不想|没有|上次/u.test(turn.text) ||
    !/约|邀请|陪|一起|带走|带着|同行|单独/u.test(turn.text))return;
  const matches=view.activities.filter(a=>a.id.startsWith('visit.') &&
    turn.text.includes(state.dossier.prisoners[a.actor].name.slice(a.actor==='Meruru' || a.actor==='Nanoka'?-3:-2)));
  if(matches.length!==1)return;
  const picked=matches[0],name=state.dossier.prisoners[picked.actor].name;
  const prose=statements(lines);
  if(declinedOuting(lines,name))return;
  const accepts=agreed(lines,name);
  const moved=prose.find(s=>s.includes(name.slice(-2)) && /你|主角|男主/u.test(s) &&
    /一起|陪|同行|并肩|答应|跟着|两人|随你|离开/u.test(s));
  if(!accepts && !moved)return;
  const room=(moved || turn.text).match(/会客厅|娱乐室|图书室|食堂|庭院|中庭|医务室|牢房|玄关大厅|湖边|围墙|招待所|花田/u)?.[0];
  const hour=view.activities.find(a=>a.id==='hour.'+picked.actor);
  const selected=hour && /(?:八点|八时|20[点时]|20:00).{0,8}(?:九点|九时|21[点时]|21:00)|(?:整整一|一整|陪.{0,6}一)个小时/u.test(turn.text)?hour:picked;
  return room?{...selected,room}:selected;
}

export function contactAt(state,lines){
  if(!firstChapter(state?.progress))return state;
  const last=lines.findLast(l=>!l.player && l.speaker && !l.thought);
  const id=last && Object.keys(state.dossier.prisoners).find(key=>state.dossier.prisoners[key].name===last.speaker);
  const contact=id || null;
  if(state.progress.story.contact===contact)return state;
  return {...state,progress:changes(state.progress,{contact})};
}

function invitedToLunch(dossier,progress){
  return progress?.chapter===first && progress.story?.dailyVersion===1 && progress.story.phase==='free' &&
    progress.story.lunchInvite===true && dossier.globals.day===2 && dossier.globals.period==='午后' && present(dossier,'Ema');
}
export function extraOutings(dossier,progress,add) {
  if(firstChapter(progress)?.phase!=='free')return;
  const {day,period}=dossier.globals;
  const all=(...ids)=>ids.every(id=>present(dossier,id));
  if(invitedToLunch(dossier,progress))add('lunch','和艾玛吃午饭','食堂','十二点放风后，在食堂和艾玛一起吃午饭。');
  if(day===1 && all('Noah','AnAn'))add('door','去隔壁看看','牢房','路过诺亚和安安的房门，留意刺鼻的喷漆味。');
  if(day===2 && period==='清晨'){
    if(all('Ema','Sherry'))add('explore','跟艾玛和雪莉探索','玄关大厅','一起走访娱乐室、图书室、医务室和惩罚室外，整趟只占一个清晨。');
    if(!progress.outing?.alisaFree && all('Alisa'))add('window','隔窗探视亚里沙','惩罚室外','隔着小窗问问她逃跑时遇到了什么。');
    if(!progress.story.care?.learned)add('infirmary','去医务室看看','医务室','看看有没有需要帮忙的事。');
  }
  if(day===3 && period==='傍晚' && all('Leia'))add('stream','一起看直播','娱乐室','用手机收看蕾雅的直播，和身边的人聊聊。');
  if(day===4 && period==='清晨' && all('Ema','Sherry'))add('patrol','一起去室外勘察','湖边','跟艾玛和雪莉寻找出路。途中遇上追逐会占用午后，提前返回则保留午后行动。');
}
export function freeScene(dossier,progress,action) {
  if(!action || !firstChapter(progress))return;
  const {day,period}=dossier.globals;
  const {id,actor}=action;
  if(day===1 && atNoahDoor(action) && !Object.hasOwn(progress.story,'care'))return 'Adv09';
  if(day===2 && period==='清晨'){
    if(id==='explore')return 'Adv11';
    if(id==='window')return 'Adv15';
    if(id==='infirmary')return 'Adv14';
    return ({Ema:'Adv10',Sherry:'Adv10',Miria:'Adv12',Margo:'Adv13',Meruru:'Adv14',Leia:'Adv14',AnAn:'Adv14'})[actor];
  }
  if(day===3 && period==='傍晚' && (actor==='Leia'||id==='stream'))return 'Adv17';
  if(day===4 && id==='patrol')return 'Adv18';
  if(day===4 && period==='傍晚' && action.room==='娱乐室' && !progress.done.includes('rescue')&&!progress.done.includes('expired'))return 'Adv20';
}

// Briefs are for the current turn only. In particular, an unrelated outing
// or empty slot never inherits the previous/next ADV, its guards or NPC diary.
const briefs={
  Adv05:'承接本局已经发生的事，留在会客厅，散场就停。男主自行表态。',
  Adv06:'第1天午后（15时后），放风结束，男主在0号临时单间。接着玩家的行动写，他可以翻看图鉴和狱规。读完留在单间，等他安排余下的时间。',
  Adv07:'手机刚响起的是17:00的晚餐集合通知。隔壁传来喷漆声，过道里响起看守的脚步。只写男主去一楼食堂路上的见闻，走进食堂就停。',
  Adv08:'第1天傍晚 · 第一顿晚餐。餐盘里是看守供应的黏糊糊、颜色诡异的难吃糊状饭菜与一颗完整苹果（除雪莉外大多嫌难吃）。紧接上一楼实际位置和玩家行动写同桌互动或魔法话题。若仍在交谈或添餐就留在餐桌，吃完散席则停在离桌处。接下来仍有原作日常。',
  Adv09:'隔壁牢房里满是刺鼻的红漆，安安朝门口走来。允许男主干预，只写眼前的反应。',
  Adv10:'早餐后在牢房门口遇到艾玛和雪莉，雪莉从画风认出了「气球」。',
  Adv11:'跟艾玛和雪莉探索。走访娱乐室的旧电影、图书室的旧书、医务室和惩罚室外。亚里沙只能隔窗交谈。',
  Adv12:'米莉亚在娱乐室放黑白电影，可可在手机屏幕里直播。',
  Adv13:'图书室里有一本带着血字的旧书，玛格可以为人占卜。',
  Adv14:'梅露露在医务室泡茶，蕾雅可以带人去中庭。只写亲眼所见。',
  Adv15:'在惩罚室门外隔窗交谈，亚里沙提起高墙、猫头鹰和看守。',
  Adv16:'第三日晚餐。可可谈起「气球」，亚里沙不耐烦，蕾雅试图平息争执。以实际到场情况为准，散席就停。',
  Adv17:'晚餐后蕾雅开播，安慰大家。只写当前所在地点和屏幕所见。',
  Adv18:'从湖畔、花田到招待所。汉娜随后汇合，雪莉想试试高墙的强度。尊重玩家干预，遇险则先返回。',
  Adv19:'晚餐前经过地下过道。艾玛和梅露露往牢房走，是否同行由玩家决定。',
  Adv20:'晚餐后，奈叶香提起失窃的弩枪和发带，先让大家作出反应。',
  Adv22:'手机刚收到直播通知，只写当下看到的内容。'
};
export function firstChapterBrief(state,action,text,currentRoom) {
  const story=firstChapter(state?.progress);
  if(!story || action?.id==='skip')return;
  const {progress,dossier}=state;
  const tour=tourBrief(state,text);
  if(tour){
    tour.heardIsland=story.heardIsland===true;
    if(story.heardIsland)tour.cue+='男主在中庭亲耳听到典狱长提过“岛”，尚未亲自勘察。';
    if(story.noahAlias && /诺亚|气球|画家|艺术家/u.test(text || ''))tour.cue+='诺亚曾当面承认自己用“气球”署名。';
    const answer=careAnswer(state,action,text);
    if(answer)tour.cue+='舞台先播'+answer.speaker+'的回答「'+answer.text+'」，只写听完后的反应。';
    return tour;
  }
  if(story.phase==='Adv09'){
    if(story.curfew)return {focus:'Adv09',variant:'apart',cue:'已到第一晚宵禁。男主在0号单间内，牢门落锁。按他的行动写，不安排外出。入睡后由舞台衔接次晨。'};
    if(story.sleeping || bypassDoor(text))
      return {focus:'Adv09',variant:'apart',cue:'第一顿晚餐后。男主不参与隔壁的事，不替他写旁人见闻。只按他的安排写。若选择睡觉，写到他回到0号临时单间入睡，次晨由舞台衔接。'};
    if(Object.hasOwn(story,'care'))
      return {focus:'Adv09',variant:'apart',cue:'仍是第一天晚餐后。眼前的事已经处理过，接着你们当下的位置和对话写，不重复刚才的意外。男主可以继续交谈、离开或回房。'};
    return {focus:'Adv09',cue:briefs.Adv09+' 跟随男主实际位置。他可以不靠近。没有走到门口就不能看见里面的事。'};
  }
  const id=story.phase==='free'?freeScene(dossier,progress,action):story.phase;
  if(id==='Adv06'){
    const supper=supperBrief(text);
    if(supper)return supper;
    const wait=passing.test(text?.trim());
    if(story.readingRules && !wait)return {focus:id,cue:'第1天下午，男主在0号临时单间读狱规。接着已读到的位置写，不重复开篇。关掉页面后仍在室内，等到本次开门通知才出门。'};
    const tailClause=typeof text==='string' && !/[?？“”「」『』"]|如果|假如|要是|打算|计划/u.test(text)
      ? text.trim().replace(/[。！!]+$/u,'').split(/[，,。；;！!\n]/u).at(-1)?.trim() : '';
    const wantsMorning=explicitOvernightTurn(text) || explicitOvernightTurn(tailClause) || (wait && /明早|明天|天亮|次日|睡/u.test(text || ''));
    if(wantsMorning)return {focus:id,variant:'sleepToMorning',cue:
      '男主在0号临时单间打算直接休息到明早。若途中无人打断或未起身赴晚餐，可自然写到入睡并交接至次日清晨；若被17:00通知或他人动静打断，停在当下即可。'};
    if(story.cellFree || wait)return {focus:id,variant:wait?'waitDinner':'cellFree',cue:wait?
      '男主在0号临时单间等晚餐。写到第1天傍晚17:00手机响起集合通知就停。':
      '第1天15时后，男主独自在0号临时单间。规定已读完，牢门仍锁着。只写眼下的行动，别重讲规定；若玩家明确安排休息或跳过后续，按实际经过自然推进。'};
    if(currentRoom && ['食堂','玄关大厅'].includes(currentRoom)){
      return {focus:id,cue:'以男主当前所在的'+currentRoom+'与上一楼已发生的剧情为准自然接续，不拉回单间重演。若正在用餐就按餐桌互动写；若回0号单间读完狱规就停在单间。'};
    }
  }
  if(id==='Adv08'){
    const rest=overnightBrief(text);
    if(rest)return rest;
  }
  if(id==='Adv08' && currentRoom && ['玄关大厅','地下过道','牢房'].includes(currentRoom)){
    return {focus:id,variant:'afterDinner',cue:'第一顿晚餐已散席，当前位于'+currentRoom+'。接下来是饭后过道日常。顺着玩家当下的行动写，不回食堂重演晚餐。'};
  }
  if(id==='Adv05' && loungeTitle(story.loungePart))return loungeBrief(story.loungePart,story.loungeBeat,story.loungeSide,story.loungePhone);
  let cue=briefs[id] || '';
  if(!id && invitedToLunch(dossier,progress)){
    if(action?.id==='lunch')cue='第2天十二点放风。男主选择赴艾玛的午餐邀约，接着两人清晨分别时的约定写在食堂的午餐。';
    else if(!action)cue='第2天十二点放风。清晨艾玛约过男主一起吃午饭，是否赴约由玩家决定。';
  }
  if(!id && story.phase==='free' && dossier.globals.day===1 && !action)
    cue='晚餐后放风，男主还可以安排一次活动。闲聊和查看地图都不占用这次机会。留在今晚，等他决定去处。';
  if(!id && story.phase==='free' && dossier.globals.day===1 && dossier.globals.period==='傍晚' && action?.id==='rest')
    cue='第1天晚餐已结束，男主选择休息。只写到今晚入睡为止，舞台会接上第2天清晨的敲门声。';
  const variant=id==='Adv22' && watchesStream(text) && !story.sawStream?'watchStream':
    id==='Adv20' && story.phase==='free'?'entertainment':
    id==='Adv16' && progress.outing?.alisaFree?'alisaFree':undefined;
  if(variant==='watchStream')cue='舞台先播手机画面。'+streamPerformance+'只接着写当下反应。';
  if(variant==='entertainment')cue='娱乐室里奈叶香质问亚里沙，玛格插话，其他人劝架。';
  if(id==='Adv11' && progress.outing?.alisaFree)cue='与艾玛、雪莉自由探索监牢。亚里沙已经解除禁闭。';
  if(variant==='alisaFree')cue='第三日晚餐。可可谈起「气球」。亚里沙早已获释。';
  if((id==='Adv14' || id==='Adv11') && story.care)cue+='走到医务室才看见安安发烧卧床。';
  if(id==='Adv09')cue+='不要替其他人安排送医，舞台负责衔接。';
  if(id==='Adv10' && story.care)cue+='门口没见到安安。';
  const answer=careAnswer(state,action,text);
  if(answer)cue+='舞台先播'+answer.speaker+'的回答「'+answer.text+'」，只写听完后的反应。';
  else if(/安安/u.test(text || '') && /谁|怎么|送|抱|背|医务室|发生什么/u.test(text))cue+=knownCare(progress) || '只按男主亲历回答。没有在场证人就保留疑问。';
  const source=action ? action.actor : story.contact;
  if(source && story.scouts?.includes(source) && /探索|亚里沙.*(?:说|讲)|高墙|惩罚室/u.test(text || '') && !progress.outing?.alisaFree)
    cue+='被问到的同伴参加过探索。她可以转述亚里沙隔窗说的高墙会消除火焰，男主没跟队就没亲眼见过。';
  if(source && story.outdoors?.includes(source) && /勘察|孤岛|海浪|围墙|高墙/u.test(text || ''))
    cue+='这位同行者听见过海浪声，可以说出监牢可能在孤岛上的推测。';
  // A Note about the age of the house does not certify hearing its location.
  // Preserve that distinction even after leaving the four-stop map.
  const beforeOutdoors=story.dailyVersion===1 && dossier.globals.day<=3;
  if(beforeOutdoors && story.heardIsland)cue+='男主在中庭亲耳听到典狱长提过“岛”，尚未亲自勘察。';
  return {focus:id || '',cue,...(variant && {variant}),...(beforeOutdoors && {heardIsland:story.heardIsland===true})};
}

// Only a booked, actually sustained intervention can occupy the entire hour.
// A mention, score increase, ordinary greeting or intended visit is not one.
export function coveredHour(state,action,lines){
  const {day,period}=state.dossier.globals;
  if(!firstChapter(state.progress) || day!==4 || period!=='傍晚' ||
    !['Noah','Leia'].includes(action.actor) || !present(state.dossier,action.actor))return false;
  const speaker=state.dossier.prisoners[action.actor].name,name=speaker.slice(-2);
  const prose=statements(lines);
  if(declinedOuting(lines,speaker) || prose.some(s=>/提前(?:告别|结束|离去|离开|走了)|中途(?:离开|分开)|临时(?:取消|有事)|只(?:陪|待|聊)了.{0,4}(?:分钟|一会)/u.test(s)))return false;
  // The duration is printed on this specific invitation. Short actual assent
  // suffices here. A routine visit still needs an observed uninterrupted hour.
  if(action.id==='hour.'+action.actor && agreed(lines,speaker))return true;
  return prose.some(s=>s.includes(name) && /你|男主|主角|两人|二人/u.test(s) &&
    /一直|始终|全程|寸步不离|一个小时|一整晚/u.test(s) &&
    /在一起|相伴|陪|守在|没离开|没有离开|未离开|没分开|守着/u.test(s) &&
    /开播|直播开始|九点|21[点时]|二十一[点时]|一整晚|整个小时/u.test(s));
}

// Close a single slot in game time. No wall timer, no list of completed ADVs.
export function nextSlot(state,action,lines) {
  const {progress,dossier}=state,story=firstChapter(progress);
  if(story?.phase!=='free')return;
  const {day,period}=dossier.globals,am=period==='清晨',pm=period==='午后';
  let next=day+Number(!am&&!pm),when=am?'午后':pm?'傍晚':'清晨';
  const facts={phase:'free',contact:null};
  if(story.lunchInvite)facts.lunchInvite=false;
  if(day===1)Object.assign(facts,firstNight(state,action,lines));
  if(day===2 && am){
    facts.scouts=['Ema','Sherry'].filter(id=>present(dossier,id) && action.actor!==id);
    if(action.id==='explore')facts.scouts.push('Player');
  }
  if(day===2 && (action.id==='infirmary' || action.id==='explore' || action.room==='医务室'))facts.visitedWard=true;
  if(day===1)facts.contact='Ema';
  if(day===3 && pm)facts.phase='Adv16';
  if(day===4 && am){
    const safe=statements(lines).some(s=>/阻止了?雪莉|拦住了?雪莉|雪莉.{0,6}(?:放弃|没有|收回)|提前(?:回|返回|折返)|避开了?看守/u.test(s));
    facts.trip=action.id!=='patrol'?'apart':safe?'early':'chase';
    facts.outdoors=['Ema','Sherry','Hanna'].filter(id=>present(dossier,id) && id!==action.actor);
    if(facts.trip==='chase')when='傍晚';
  }
  const pending=!progress.done.includes('rescue') && !progress.done.includes('expired') && !dossier.globals.prevented_cases?.[first];
  if(day===4 && when==='傍晚' && pending)facts.phase='Adv19';
  if(day===4 && period==='傍晚' && pending){
    // 20–21 has already elapsed. Keep the result private until next morning.
    const inRoom=(id,room)=>{
      if(!present(dossier,id))return false;
      const seen=progress.outing?.[id];
      if(seen?.day===day && seen.period===period && seen.phase==='free')return seen.room===room;
      return action.actor!==id || action.room===room;
    };
    facts.witnesses=['Ema','Sherry','Hanna','Meruru','Margo','Alisa','Nanoka'].filter(id=>inRoom(id,'娱乐室'));
    if(action.room==='娱乐室')facts.witnesses.push('Player');
    facts.crew=['Coco','Miria'].filter(id=>present(dossier,id) && (id!==action.actor || action.room==='会客厅'));
    if(story.care && inRoom('AnAn','医务室') && present(dossier,'Ema'))facts.phone='Ema';
    facts.phase='Adv22';
    next=4;when='傍晚';
  }
  return {day:next,period:when,progress:changes(progress,facts)};
}
