import {profileRevision} from './manosaba-profile-revision.js';

const uncertain = /听说|据说|传闻|也许|假如|如果|要是|打算|准备去|猜测|怀疑|希望|以为|回忆|提到过|梦见|计划|万一|好像|或许|似乎|尚未|还没|没有(?!生命迹象|了?呼吸|了?脉搏)|并未|未能|不是|并非|不曾|没(?:有|能|法|敢|来得及)?(?:发现|看见|见到|救|取得|找到|拿到|捡起|更新|确认|开始)|(?:请求|请|去|必须|应该|准备|打算|想要)(?:你|大家|她)?(?:找|拿|取得|捡|出示|确认)|[？?]/u;
const hardSentenceUncertain = /听说|据说|传闻|假如|如果|要是|万一|回忆|提到过|梦见|据称|刚才说|消息称|[？?]/u;
const leadingRhetorical = /^(?:[^，,]{0,20}(?:好像|似乎|仿佛|并不是|不是|并非|(?:起初|原本|本|还)?以为)[^，,]{0,20}[，,]\s*)+/u;
function extractFactClauses(text) {
  const out = [];
  for (const raw of text.match(/[^。！？!?；;\n]+[。！？!?；;]?/gu) || []) {
    const s = raw.trim();
    if (!s) continue;
    if (!uncertain.test(s)) { out.push(s); continue; }
    if (hardSentenceUncertain.test(s)) continue;
    const stripped = s.replace(leadingRhetorical, '').trim();
    if (stripped && stripped !== s && !uncertain.test(stripped)) out.push(stripped);
  }
  return out;
}
const actions = {
  rescue:/获救|救下|救回|救了|救出|脱险|活了下来|逃过一劫/u,
  discovery:/发现|看到|看见|眼见|映入|眼前|倒在|倒下|找到|躺在|确认|目睹/u,
  lounge:/广播|通知|召集|集合|齐聚|赶往/u,
  announce:/预告|宣告|宣布|将.*举行|定于|会在|将.*开庭|要举行|定在.*审判/u,
  investigate:/调查|搜查|取证|勘查|查证/u,
  review:/重看|查看|重返|重回|返回|回到|再查|再次|重新|勘查|检查/u,
  summon:/召集|集合|押送|带(?:去|到|往)|进入|走进|抵达|返回|前往|步入/u,
  open:/(?:正式|现在|即刻|宣布|宣告|审判)[，、\s]*开庭|(?:宣布|宣告)[，、\s]*(?:本次|本场|本案)?(?:魔女)?审判(?:正式|现在)?开始/u,
  confession:/承认|供认|坦白|自首|供述|认下/u, verdict:/投票结果|表决结果|裁决|判决/u,
  outcome:/结案|幽闭|裁决.*生效|宣判|收押|确认.*去向/u, debate:/(?:审问|质证|盘问)开始|开始.*(?:审问|盘问|质证)|进入(?:审问|质证)环节|开始作证/u,
  preVote:/投票|表决/u, enter:/进入|走进|抵达|走入|步入/u, bell:/钟声|钟响|钟.*敲响/u,
  report:/目击|报告|通报/u, call:/广播|召集|通知/u, provisional:/暂定|暂时认定|初步结论/u,
};
const verbs=/取得|拿到|拿起|找到了?|发现|更新|替换|移除|交给|交出|收到|确认|收下|收起|查明|揭晓|揭开|记录|登记|公开|承认|裁定|判决|幽闭|核实|看清/u;
const obtain=/取得|获得|拿到|拿起|接过|找到|捡起|拾起|拾获|捡到|拾到|交给|交出|收到|收下|收起|收好|收进|放入证物|存进|存入|拍下|拍摄了|记录|登记|录入|入手|纳入|带走|留存|保存|收入(?:图鉴|手册|证物)/u;
const update=/更新|修正|补充|追加|更正|改写|改为|替换|升级/u;
const indirect=/假死|装死|照片|相片|录像|录音|视频|回放|重现|再演|复述|转述|推演|设想|幻觉|幻视|噩梦|梦里|梦中|想象|真以为|记得|曾经|据称|传来.{0,6}死讯|刚才说|消息称/u;
const death=/遗体|尸体|遇害|死亡|身亡|过世|死了|死去|断了?气|停止了?(?:呼吸|生命活动)|没有了?(?:生命迹象|呼吸|脉搏)|已(?:经)?死(?:亡|去)?(?:了|[。，！…]|$)/u;
const noDeath=/没死|活着|未死|并未|差点|险些|差一点|(?:仍有|还有|尚有|还在|仍在)(?:呼吸|脉搏)|死不了|死了心|吓死|累死|气死|饿死|笑死|要死|会死/u;
const shortName=name=>name.replace(/^(樱羽|二阶堂|莲见|泽渡|紫藤|橘|城崎|佐伯|黑部|远野|宝生|冰上|夏目|月代)/u,'');
const namesInText=(ids,actors)=>ids.map(id=>actors.has(id) && shortName(actors.get(id))).filter(Boolean);

// Only a published result or the presiding warden's actual instruction can
// cue the handset. A single juror's vote and the second route's pre-vote cannot.
export function executionCue(text,speaker,subject,actors){
  if(!subject || speaker && !['旁白','典狱长'].includes(speaker))return;
  const line=text.replace(/[「」『』【】“”《》\s]/gu,'');
  if(!line || uncertain.test(line) || indirect.test(line) ||
    /预投|预先|事前|先行|第一轮投票|暂定|尚未|并没有|未曾|还未|并不|取消|中止|停止|作废|上次|上轮|不要|别按|不许|请勿|不能|不得|拒绝|阻止|一旦|等到|即将|稍后|准备|将要|应该|以前|上回|差点|险些|打比方/u.test(line))return;
  const target=actors.get(subject);
  if(!target)return;
  const name=shortName(target);
  const named=line.includes(name);
  const called=/(?:请|赶快|尽快|现在|立刻|马上|各位|大家|全员|务必|麻烦).{0,16}(?:按下|点击|按动|按一?下).{0,15}处刑(?:的)?(?:按钮|按键|键)|处刑按钮.{0,10}(?:已亮起|亮了起来|出现在)/u.test(line);
  const published=named && (
    new RegExp('(?:投票结果|表决结果|最终判决|最终裁决|得票最多的|票数最高的|被选为魔女的|本次的?魔女|当选的魔女)(?:已经?公布[，。！!]?|为|是|就是|指向|确认|[：:，、…—！!。]){0,6}(?:'+target+'|'+name+')','u').test(line) ||
    new RegExp(name+'(?:获得了?(?:最高票数?|最多票|最高的票数)|得票最多|票数最高|当选为?魔女|被(?:一致)?选为魔女|被判处刑)','u').test(line) ||
    new RegExp('(?:全体|所有人|所有少女|全员|大家|一致).{0,10}(?:把票投给|投给)了?(?:'+target+'|'+name+')','u').test(line));
  if(called && !published && [...actors].some(([id,full])=>id!==subject && id!=='Warden' && line.includes(shortName(full))))return;
  if(published || called && (speaker==='典狱长' || /典狱长|手机/u.test(line)))return {published,called};
}

export function entersKiln(text){
  return !uncertain.test(text) && !indirect.test(text) && !/不要|阻止|不再|准备|即将|之后|过往|逃出|获救|差点/u.test(text)
    && /艾玛.{0,10}(?:带着|拉着|牵着|推着|陪着|和|与)(?:冰上)?梅露露.{0,10}(?:走到|走上|来到|站在|登上|抵达).{0,8}(?:火窑|窑炉)|梅露露和(?:樱羽)?艾玛.{0,10}(?:走到|站在|来到).{0,8}(?:火窑|窑炉)/u.test(text);
}
// Backdrops under the insert. A camera can be outside the room it sees
// (the cell door, the balcony, the elevator roof). The room is not a trial.
const locations={
  270:['地下过道',/地下过道|地下走廊|牢房|牢门|囚室/u],
  280:['惩罚室',/惩罚室|拷问室|禁闭室/u],
  290:['招待所火场',/招待所|火精之室|客房/u],
  300:['审判庭',/审判庭|处刑台/u],310:['审判庭',/审判庭|处刑台/u],
  320:['牢房',/地下过道|地下走廊|牢房|囚室/u],
  330:['中庭',/中庭/u],340:['昏暗的画室',/中庭|阳台|画室/u],
  350:['电梯轿厢',/电梯/u],690:['电梯井入口',/电梯/u],
};
const namedLocation=/地下过道|地下走廊|地下石廊|牢房|牢门|囚室|拷问室|惩罚室|禁闭室|玄关大厅|会客厅|食堂|医务室|娱乐室|图书室|审判庭|宅邸过道|(?:2F|二楼)大厅|花田|湖畔|湖边|招待所|[地火水]精之室|客房|仓库|地下研究室|冷冻室|焚烧炉|中庭|阳台|画室|淋浴房|电梯|围墙|监牢入口/u;
export function caseBackdrop(still,scene){
  if(!still)return;
  const [room,location]=locations[still.split('_')[0]] || [];
  if(!room)return;
  if(still==='290_2')return '火精之室';
  if(still==='690_1')return room;
  return scene && location.test(scene) ? scene : room;
}

// Keep the first view separate from confirmation. The synthetic row only
// borrows a still; native inventory and death effects belong to discovery.
const scenes=new WeakMap();
export function sceneEvents(spec) {
  if(scenes.has(spec))return scenes.get(spec);
  const rows={...spec.events};
  for(const [key,row] of Object.entries(spec.events)){
    if(!key.startsWith('discovery') || row.status!=='confirmed' || !row.still)continue;
    const {source,line,index,requires,still,subjects}=row;
    rows[key.replace('discovery','sighting')]={label:'目击现场',source,line,index,requires,still,subjects};
  }
  scenes.set(spec,rows);
  return rows;
}

export function stillCompatible(row,beat) {
  if(!row.still)return true;
  const code=row.still.split('_')[0], location=locations[code]?.[1];
  if(location){
    const here=beat.text.match(/(?:在|到了?|走进|进入|位于|身处|^)([^，。！；\n]{0,10})/gu) || [];
    const places=here.filter(c=>namedLocation.test(c));
    if(places.some(c=>!location.test(c)))return false;
    if(!places.length && (beat.explicitScene || beat.sceneEstablished) && beat.scene && !location.test(beat.scene))return false;
  }
  // The same victim may survive an earlier branch or appear in a different
  // setting. An incompatible still never blocks the underlying case event.
  if(code==='280' && /(?:平躺|仰卧|俯卧|躺在|倒在|趴在|倒卧).{0,5}(?:地|床|沙发|桌|水)|不在十字架|未被束缚|未被捆绑|双手自由/u.test(beat.text))return false;
  if((code==='290' || code==='300') && /(?:平躺|仰卧|俯卧|躺在|倒在|趴在|倒卧).{0,5}(?:地上|地板|床上|沙发|桌上)|已(?:经)?被放下/u.test(beat.text))return false;
  return true;
}

// An investigation pickup cannot be backfilled by testimony after the
// hearing starts. Court revisions and post-verdict handoffs have own anchors.
export function evidencePhaseMatches(key,row,done) {
  if(!row.book?.some(d=>d.category==='Clue'))return true;
  const closed=['verdict','outcome','provisional'].some(k=>done.has(k));
  if(key.startsWith('book.Trial'))return done.has('open') && !closed;
  return row.requires.includes('outcome') || (!done.has('open') && !closed);
}

function lastText(beat) {
  const prev=beat.previous;
  if(!prev || prev.player || prev.thought || prev.text?.startsWith('（') ||
    (prev.background && beat.scene && prev.background!==beat.scene))return '';
  return prev.text || '';
}

// The handbook reveals a complete revision, so a passing mention of its
// title (or "I found a witch") is insufficient. Keep the native event's
// chapter and prerequisites, and require the relevant fact or acquisition.
function publicPage(delta,clauses,text) {
  const {category,id,version}=delta;
  if(category==='Note' && id==='1' && version===2 && !clauses.some(c=>/都市传说/u.test(c)))return false;
  // A single time qualifier can govern both halves of the warden's line.
  // Only the old use as a prison may be negated. Keep questions, hearsay,
  // denials of the house and other document checks under the normal rules.
  if(category==='Note' && id==='8'){
    const history=text.replace(/((?:五百|500)年前(?:这里|此地|这栋建筑|这座宅邸)?)(?:根本|压根)?(?:就)?(?:不是|并非)(?:什么|一座)?(?:监牢|监狱)[，,]\s*而是/gu,'$1是');
    if(history!==text)clauses=clauses.concat(extractFactClauses(history));
  }
  // A narrator may switch subjects after reporting the wall test. An
  // unrelated intention later in that sentence does not undo the test.
  if(category==='Note' && id==='9')clauses=clauses.concat((text.match(/[^。！？!?；;\n]+[。！？!?；;]?/gu) || [])
    .filter(c=>!/[?？]/u.test(c)).map(c=>c.split(/[，,]/u)[0]).filter(c=>!uncertain.test(c)));
  return clauses.some(c=>{
    if(/准备|可能要|假设|打算|猜想|希望|想要|即将|尚无|是否|也没|未曾|未获|不曾|不知|还未|没法|不可能|绝非|并不|别去|别再|如果|明天/u.test(c))return false;
    if(category==='Map'){
      if(id==='F2')return /(?:走进|进入|抵达|来到|找到了|确认|揭开|打开).{0,12}诺亚的画室|(?:二楼|二层|2F).{0,20}(?:原来是|确实是|就是|确认为)诺亚的画室/iu.test(c);
      return id==='Blueprint' && /(?:一楼|一层|1F|监牢).{0,6}设计图/iu.test(c) && obtain.test(c);
    }
    if(id==='1' && version===2)return /魔法|魔女/u.test(c) && /十五岁|15岁/u.test(c) && /监牢|收监/u.test(c);
    if(id==='4' && version===2)return /大魔女/u.test(c) && /月代雪/u.test(c) && /就是|曾是|化名|真名|身份/u.test(c);
    if(id==='6' && version===2)return /魔女化/u.test(c) && /特雷德基姆/u.test(c) && /杀死|死亡/u.test(c);
    if(id==='8')return /五百年|500年/u.test(c) && /宅邸|大宅|洋馆/u.test(c) && /魔女/u.test(c);
    if(id==='9')return /大魔女/u.test(c) && /围墙|高墙/u.test(c) &&
      /干涉免疫|不受.{0,12}魔法.{0,12}物理|魔法.{0,8}物理.{0,8}(?:都无效|无法破坏)/u.test(c);
    if(id==='11')return /大魔女/u.test(c) && /诅咒/u.test(c) && /创造.{0,8}预备魔女/u.test(c);
    if(id==='12')return /(?:岛.{0,8}落入.{0,5}人类|人类.{0,5}(?:占领|夺取).{0,5}岛)/u.test(c) && /魔女/u.test(c);
    // Named documents can be acquired. Later revelations (including
    // multi-record bundles) remain gated by their explicit script event.
    const document={10:/过去囚犯留下的信/u,13:/研究人员的调查书/u,14:/跨年夜.{0,8}报纸|报纸.{0,16}跨年夜/u,
      15:/特雷德基姆/u,16:/刻着.{0,14}金属片|金属片.{0,12}逃脱/u,17:/大魔女的手记/u,18:/写给梅露露的信/u}[id];
    return Boolean(document?.test(c) && obtain.test(c));
  });
}

// Consume the longest name at each occurrence. A separate mention of the
// shorter exhibit ("电梯和电梯顶部的空间") is still a distinct reference.
export function mentionedClues(text,names) {
  const found=[];
  for(const name of names.filter(n=>n && text.includes(n)).sort((a,b)=>b.length-a.length)){
    if(!text.includes(name))continue;
    found.push(name);
    text=text.replaceAll(name,'\0');
  }
  return found;
}

function matchEvidence(row,clauses,clues,beat) {
  const deltas=row.book.filter(d=>d.category==='Clue');
  // The fifth hearing inherits this appeal. Ordinary sound effects or
  // recording somebody's voice cannot create the final trial's exhibit.
  if(deltas.some(d=>d.id==='10-7')){
    const previous=lastText(beat);
    const appeal=/不(?:再)?(?:期望|想要)复仇|魔女的命运/u;
    return clauses.some(c=>/救救她|请你救她|救那孩子/u.test(c)) &&
      (clauses.some(c=>appeal.test(c)) || appeal.test(previous) && !uncertain.test(previous)) ||
      clauses.some(c=>/(?:手册|图鉴|证物).{0,9}(?:收录|取得|记录).{0,3}[「【『]声音[」】』]|(?:收录|取得|记录)了?证物[「【『]声音[」】』]/u.test(c));
  }
  // Bundles such as the thirteen sins belong to a scripted milestone.
  // A remove/add replacement has just one gain and stays atomic.
  if(deltas.filter(d=>d.version>0).length>1)return false;
  const operation=deltas.some(d=>d.version===0) ? /移除|撤销|替换|作废|删除/u :
    deltas.some(d=>d.version>1) ? update : obtain;
  if(!clauses.some(c=>operation.test(c)))return false;
  // The chapter catalog names the final revisions. Use the title printed on
  // this event instead, e.g. 巨大的门 before its purpose is established.
  const labels=row.label.split('、').map(s=>s.replace(/^(取得|更新|移除)/u,'').replace(/（v\d+）.*$/u,''));
  const aliases=labels.concat(labels.map(shortName));
  const names=Object.keys(clues || {}).concat(aliases);
  const previous=lastText(beat);
  return clauses.some(c=>{
    if(!operation.test(c) || /出示|展示|质证|举证|反驳|证言中|去取|准备|即将|想要|正要|试图|待会|稍后|刚才说|吩咐|拜托|希望|要求|明天|尚无|未取得|没拿|并没|别再/u.test(c))return false;
    if(c.split(/[，,]/u).some(part=>{
      const action=part.replace(/(?:通话|来电|聊天|通讯)记录/gu,'');
      const at=action.search(operation);
      if(at<0)return false;
      // “在电梯前找到人字梯” names the elevator as a place, not the object.
      return mentionedClues(part,names).some(n=>aliases.includes(n) &&
        (part.indexOf(n)>=at || !/(?:在|从|于).{0,16}(?:前|旁|里|上|下|内|外|门口|附近)$/u.test(action.slice(0,at))));
    }))return true;
    // A phone on the ground can be pointed out on the preceding line. Only
    // a definite pickup of that exact object in the same scene transfers it.
    if(operation!==obtain || !previous || uncertain.test(previous) || /自己的|另一|另一个|其他|我的|你的|她的/u.test(c))return false;
    return aliases.some(n=>n.endsWith('的手机') && previous.includes(n) &&
      /掉|落|在那|在这|地上|地面|桌上/u.test(previous) && /(?:捡起|拾起|拿起|收起|捡到)(?:了)?(?:那|这).{0,12}手机/u.test(c));
  });
}

// An actor can be a witness on the same line as another victim. Bind the
// finding to the named person nearest to it rather than any name in the line.
function identifiesVictim(c,finding,victims,actors){
  const at=c.search(finding);
  if(at<0)return false;
  const before=c.slice(0,at), after=c.slice(at);
  let subject, best=-1;
  for(const actor of actors.values()){
    const name=shortName(actor), i=before.lastIndexOf(name);
    if(i>best){best=i;subject=name;}
  }
  if(subject && victims.includes(subject)){
    const tail=before.slice(best+subject.length);
    return !/^(?:的)?(?:父母|母亲|父亲|妈妈|爸爸|朋友|家人|同学|祖母|妹妹|姐姐)|(?:看见|看到|发现|目睹|找到|声称|说过|说她|说自己|说有人).{0,16}$/u.test(tail);
  }
  if(!/^(?:遗体|尸体|遇害|死去|死亡|身亡).{0,10}(?:的|是|属于)/u.test(after))return false;
  const next=[...actors.values()].map(shortName).filter(name=>after.includes(name))
    .sort((a,b)=>after.indexOf(a)-after.indexOf(b))[0];
  return victims.includes(next);
}

const neutralNarrator=name=>!name || name==='旁白';
const unreliable=/过去|那时|早在|早就|昨天|前天|上次|上个周目|曾在|当年|先前|之前|此前|早已得知|消息|报道|提及|听到|回想|想起|假设|假若|预言|比喻|想过|一旦|可能|大概|仿佛|万一|差点|扮演|演戏|演练|排练|睡着|睡觉|午睡|休息|看书|翻书|昏倒|昏迷|晕倒|晕厥|昏厥|失去意识|装作|误以为|未必|并没有|还在呼吸|救活|没事|安然无恙/u;
const visibleCondition=/(?:被绑|被束缚|被捆|受缚).{0,18}(?:十字架|处刑台|电椅)|(?:倒在|躺在|倒伏|倒卧).{0,9}(?:血泊|血水)|(?:尸体|遗体).{0,12}(?:横陈|悬挂|躺|倒|被绑)|(?:胸口|腹部).{0,15}(?:伤口|刺伤)|仰面倒在地上|(?:被吊|悬挂|吊在).{0,8}(?:横梁|天花板)/u;
// The first cell scene names Noah on the paint before it describes the blood.
// This is a sighting only. No death, acquisition or investigation follows from the CG.
// One description of her posture may separate the paint and the stillness.
// Do not span a new subject or another sentence.
const motionlessOnFloor=/(?:仰躺|平躺|躺|仰面倒|倒|倒卧)在[^，,。！？]{0,10}(?:地板|地上|地面|石板|白漆|颜料)[^，,。！？]{0,10}(?:[，,](?:双臂|双手|手臂|四肢)(?:无力地|软软地|自然地)?(?:摊|垂|伸|散)[^，,。！？]{0,10})?[，,]?(?:一动不动|纹丝不动|毫无动静)/u;
const identityOnly=/^[—…\s]*(?:她(?:就)?是|那(?:就)?是|正是|竟然是)?[—…\s]*[\p{Script=Han}]{2,8}[。！…—\s]*$/u;
const apparentFinding=/栅栏.{0,8}贯穿|(?:倒在|倒伏在|躺在)(?:了)?(?:地上|中庭|血泊|血水)/u;
const validObservation=c=>Boolean(c && !uncertain.test(c) && !indirect.test(c) && !noDeath.test(c) && !unreliable.test(c));

// Native prose often puts the visual and the identification on separate
// pages. Bind only adjacent narration from the same room, in either order.
function observation(c,prior,victims,actors,apparent){
  if(!validObservation(c))return;
  const named=t=>victims.some(n=>t.includes(n));
  const onlySubject=t=>named(t) && ![...actors.values()].some(n=>!victims.includes(shortName(n)) && t.includes(shortName(n)));
  if(named(c)){
    if(/(?:已经|已)?终结了?.{2,7}的生命/u.test(c) && victims.some(n=>c.includes(n+'的生命')))return 'confirmed';
    if(identifiesVictim(c,death,victims,actors) &&
       /(?:死了|断了?气|停止了?(?:呼吸|生命活动)|身亡|遇害|过世|死亡)[。！…\s]*$/u.test(c))return 'confirmed';
    if(identifiesVictim(c,visibleCondition,victims,actors))return 'seen';
    if(onlySubject(c) && /悬挂在其中.{0,12}(?:少女|女孩)/u.test(c))return 'seen';
    if(apparent && (identifiesVictim(c,apparentFinding,victims,actors) ||
       onlySubject(c) && /栅栏.{0,8}贯穿的是/u.test(c)))return 'seen';
  }
  if(!validObservation(prior))return;
  if(/^她/u.test(c) && onlySubject(prior) && !/(?:看见|遇见|找到|发现).{0,6}(?:另一|别人|其他)/u.test(prior) &&
     ![...actors.values()].some(n=>c.includes(shortName(n))) && visibleCondition.test(c))return 'seen';
  if(!onlySubject(c) || [...actors.values()].some(n=>prior.includes(shortName(n))))return;
  const identified=identityOnly.test(c) || /倒在.{0,8}的是|躺在.{0,8}的是/u.test(c);
  if(identified && /(?:已经|已)(?:没有生命迹象|死亡|断了?气|停止了?呼吸)|(?:遗体|尸体)(?:正是|是|属于)/u.test(prior))return 'confirmed';
  if(identified && (visibleCondition.test(prior) || apparent && /栅栏.{0,8}贯穿/u.test(prior)))return 'seen';
}

// The native opening line identifies the presiding speaker, including the two
// special hearings. A narrator may describe the declaration in third person.
function declaresCourt(row,clauses,speaker,actorNames) {
  const id=/_([A-Za-z]+)\d+$/u.exec(row.row)?.[1];
  const name=actorNames.get(id);
  if(!name)return false;
  const narrator=!speaker || speaker==='旁白';
  const presides=speaker===id || speaker===name || (id!=='Warden' && speaker===name.slice(-2));
  if(!narrator && !presides)return false;
  return clauses.some(c=>{
    if(/将|预告|预计|稍后|到时|今晚|明天|未|不|别|没|请|等到|打算|能否|模仿|练习|复述|转述|引用|录像|录音|回放|曾经|刚才|上次|开庭[前后]|催促|让典狱长/u.test(c))return false;
    if(!actions.open.test(c))return false;
    if(!narrator)return true;
    const who=c.split(/[，、]/u).findLast(p=>/宣布|宣告/u.test(p));
    if(!who)return /^(?:本次|本场|本案)?(?:魔女)?审判(?:现在|正式)?开庭/u.test(c);
    return /典狱长(?:当场|随即|郑重|正式|现在|高声)?(?:宣布|宣告)/u.test(who) ||
      (id!=='Warden' && who.includes(name.slice(-2)));
  });
}

export function caseTextMatches(spec,key,row,text,speaker,actorNames,clues,beat={}) {
  const trusted=beat.trusted===true;
  const kind=key.replace(/\d+$/u,'');
  // After a sighting, “不是熏晕的……某人已经死了” rules out fainting.
  // Keep all normal checks on the second clause, including its named subject.
  const observationText=kind==='discovery' && beat.done?.has(key.replace('discovery','sighting')) ?
    text.replace(/^(?:并?不是|并非)(?:被(?:油漆味|漆味|气味))?(?:熏晕|晕倒|昏倒|昏迷)(?:的|了)?(?:…{1,3}|\.{3,6})\s*/u,'') : text;
  const clauses=extractFactClauses(observationText);
  const victims=namesInText(row.subjects || spec.victims || [],actorNames);
  if(kind==='rescue') return clauses.some(c=>c.includes('诺亚') && actions.rescue.test(c) &&
    !/未能|没能|无法|无力|没法|没(?:人|有)|未曾|救不了|没救|太迟|来不及|没来得及|试图|能否|要救|差点/u.test(c));
  if(kind==='sighting' || kind==='discovery') {
    if(!clauses.length || indirect.test(text) || noDeath.test(text))return false;
    const named=c=>victims.some(name=>c.includes(name));
    const previous=lastText(beat);
    const prevNamed=named(previous) && validObservation(previous) && !beat.explicitScene &&
      ![...actorNames.values()].some(n=>!victims.includes(shortName(n)) && previous.includes(shortName(n))) &&
      (actions.discovery.test(previous) || /探了?探|脉搏|颈侧|呼吸|检查/u.test(previous));
    const revealed=beat.done?.has(key.replace('discovery','sighting'));
    const apparent=row.status==='apparent';
    const narrated=neutralNarrator(speaker);
    const adjacent=narrated && neutralNarrator(beat.previous?.speaker) && !beat.explicitScene ? previous : '';
    const facts=narrated ? clauses.map((c,i)=>observation(c,i ? clauses[i-1] : adjacent,victims,actorNames,apparent)) : [];
    const finding=death;
    const examiner= /^(?:冰上)?梅露露$|^Meruru$/u.test(speaker);
    const confirmed=clauses.some((c,i)=>{
      if(!finding.test(c) || unreliable.test(c))return false;
      const prior=i>0 && named(clauses[i-1]) && validObservation(clauses[i-1]) && actions.discovery.test(clauses[i-1]);
      if(named(c))return identifiesVictim(c,finding,victims,actorNames) && (actions.discovery.test(c) || revealed || prevNamed ||
        /(?:脉搏|呼吸|检查|诊断|断气|过世|已(?:经)?死亡|停止了?生命活动)/u.test(c) && examiner);
      if(revealed && examiner && /摇了?摇头/u.test(previous) && /^(?:不行[，。…！]*)?她已(?:经)?(?:过世|死亡|断气)/u.test(c) &&
        validObservation(beat.penultimate?.text) && named(beat.penultimate.text) &&
        !beat.penultimate.player && !beat.penultimate.thought && neutralNarrator(beat.penultimate.speaker) &&
        beat.penultimate.background===beat.scene && /触碰|检查|脉搏/u.test(beat.penultimate.text))return true;
      return (prevNamed || prior) && /^(?:[「“『…—\s]*)?(?:她|已经|没(?:有|了)|停止|断了气|身体)/u.test(c);
    }) || facts.includes('confirmed');
    if(kind==='discovery')return confirmed || apparent && facts.includes('seen');
    if(confirmed || beat.done?.has(key.replace('sighting','discovery')))return false;
    if(narrated && row.still==='270_1' && clauses.some(c=>validObservation(c) &&
        !/扮作|故意|装作|闭目养神|盯着|望着|看着|眨眼|说话|开口|笑着|呼吸均匀|画中|画里|画布|画像|[“”「」『』"]/u.test(c) &&
        /白漆|白色(?:的)?(?:油漆|颜料)/u.test(c) &&
        identifiesVictim(c,motionlessOnFloor,victims,actorNames)))return true;
    // Never turn an ordinary encounter into an incident. The narration must
    // show both the person and the condition of the body here and now.
    return facts.includes('seen');
  }
  if(kind==='review'){
    if(['summon','open','provisional','outcome'].some(id=>beat.done?.has(id)) || indirect.test(text))return false;
    const subjects=namesInText(spec.events.discovery.subjects,actorNames);
    const room=locations[row.still?.split('_')[0]]?.[1];
    return clauses.some(c=>{
      if(/听到|想起|提起|将要|打算|准备|待会|提议|应该|必须|明天|稍后/u.test(c))return false;
      // Investigation prose can cut directly to the scene, with no “return”
      // verb. Bind the visible body to this visit, even in a shared courtroom.
      const body=/尸体|遗体/u, namedBody=identifiesVictim(c,body,subjects,actorNames);
      const atScene=room?.test(c) && /调查了?.{0,15}发现尸体的现场/u.test(c);
      if(body.test(c) && !namedBody && !atScene && [...actorNames.values()].some(n=>c.includes(shortName(n))))return false;
      if(neutralNarrator(speaker) && (atScene || namedBody && /躺在|倒在|倒卧|悬挂|横陈|被束缚|维持着/u.test(c)))return true;
      return actions.review.test(c) && (/案发现场|凶案现场|回到现场|返回现场|重返现场|重看现场|勘查现场|调查现场|查看现场/u.test(c) ||
        subjects.some(name=>c.includes(name)) && /尸体|遗体|案现场|遇害现场/u.test(c) ||
        room?.test(c) && /重返|回到|再次进入|返回|重回/u.test(c));
    });
  }
  if(kind==='open')return declaresCourt(row,clauses,speaker,actorNames) ||
    (trusted && (!speaker || speaker==='旁白' || speaker==='典狱长' || speaker==='月代雪' || speaker==='Warden' || speaker==='Yuki') &&
      clauses.some(c=>/(?:开庭|审判.{0,6}开始|庭审.{0,6}开始)/u.test(c) && !/将|预告|预计|稍后|到时|今晚|明天|未|不|别|没|请|等到|打算|能否|回放|曾经|刚才|上次|开庭[前后]/u.test(c)));
  if(kind==='announce')return clauses.some(c=>/开庭|审判|先行投票/u.test(c) && (trusted || /批准|决定|先行投票|预定|宣布|宣告|预告|将|定于|会在|要举行/u.test(c)));
  if(kind==='lounge')return clauses.some(c=>/会客厅|一层大厅|一楼大厅|集合通知|集合广播/u.test(c) && actions.lounge.test(c) &&
    !/想去|打算|商量|建议|提议|不如|明天|稍后再|约好/u.test(c));
  if(kind==='call')return clauses.some(c=>/审判庭/u.test(c) && actions.call.test(c));
  if(kind==='summon')return clauses.some(c=>{
    if(/预告|稍后|尚未|还未|即将|要是|闹钟|座钟|录音|回放|模仿/u.test(c))return false;
    if(spec.events.enter)return /提议|提案|提请|提出/u.test(c) && /审判庭/u.test(c);
    if(neutralNarrator(speaker) && !indirect.test(c) && !/将|会|快要|准备|不再|不能|应当|刚才|之前/u.test(c) &&
       /(?:铜钟|大钟|开庭钟)(?:自|从|在)?[^，。！？否未没不]{0,10}连(?:续)?响了?[一二三四五六七八九十\d]+[声下]/u.test(c))return true;
    return /审判庭/u.test(c) && actions.summon.test(c) ||
      /钟声.{0,8}(?:敲响|响起|回荡|传来)|钟响|(?:听见|听到|敲响|响起|传来).{0,8}钟声|钟.{0,4}敲响/u.test(c);
  });
  if(kind==='enter')return clauses.some(c=>/审判庭/u.test(c) && actions.enter.test(c));
  if(kind==='bell')return clauses.some(c=>/钟声响起|响钟|钟响|敲响|响起.{0,8}钟声/u.test(c) && !/未|稍后|将|录音/u.test(c));
  if(kind==='investigate')return clauses.some(c=>(trusted || /开始|着手|各自|分头|投入|展开|获准/u.test(c)) && actions.investigate.test(c) &&
    !/尚未|还未|还没|不要|禁止|暂停|结束|停止|稍后|等到|明天/u.test(c));
  if(kind==='debate')return clauses.some(c=>actions.debate.test(c) &&
    !/准备|即将|稍后|宣布前|开始前|刚才|上次|曾经|还未|还不|通知|等到|将要|待会|明天|明日|回放/u.test(c));
  if(kind==='confession'){
    const culprits=namesInText(spec.culprits,actorNames);
    return clauses.some(c=>culprits.some(name=>{
      const subject=speaker?.includes(name)?'(?:我|吾辈)':name;
      // “她承认自己是艾玛” is reported speech, not the witness confessing.
      return new RegExp(subject+'(?:终于|亲口|当庭|确实|已经|也|只好|都|只得|主动|正式){0,3}(?:承认|供认|坦白|自首|供述)(?!了?(?:她|他|自己是|我是|那是))','u').test(c)
        && /杀|害死|凶手|凶犯|罪行|罪名|犯案|自首|认罪/u.test(c);
    }));
  }
  if(kind==='verdict')return !!executionCue(text,speaker,spec.culprits[0],actorNames)?.published;
  if(actions[kind]) return clauses.some(c=>actions[kind].test(c));
  if(key.startsWith('book.')){
    if(row.book?.some(d=>d.category==='Clue'))return matchEvidence(row,clauses,clues,beat);
    if(row.book?.length===1 && ['Map','Note'].includes(row.book[0].category)){
      const delta=row.book[0];
      if(publicPage(delta,clauses,text))return true;
      // A receipt for a named document is valid. A generic update to an
      // existing title does not prove that the new secret was disclosed.
      if(delta.category!=='Note' || delta.version!==1)return false;
      const label=row.label.replace(/^(取得|更新)/u,'').replace(/（v\d+）.*$/u,'');
      return clauses.some(c=>c.includes(label) && /(?:图鉴|手册|记录栏).{0,10}(?:已更新|已收录|新增|已登记)/u.test(c));
    }
    const refs=[];
    for(const delta of row.book || []){
      if(delta.category==='Profile' && actorNames.has(delta.id)) {
        const name=actorNames.get(delta.id).slice(-2), facts=profileRevision(delta.id,delta.version);
        if(facts?.dead && !clauses.some(c=>c.includes(name) && !indirect.test(c) &&
          /遇害|死亡|遗体|尸体|身亡/u.test(c) && /确认|登记|更新|档案|资料|查明/u.test(c)))return false;
        if(facts?.sequestered && !clauses.some(c=>c.includes(name) && /幽闭|收押|隔离/u.test(c)))return false;
        if(!facts?.dead && !facts?.sequestered && !clauses.some(c=>c.includes(name) &&
          /档案|资料|身世|魔法|能力|身份|秘密|姓名|名字|自我介绍|揭开|揭晓/u.test(c)))return false;
        refs.push(name);
      }
    }
    const subjects=refs.length ? refs : row.label.replace(/<[^>]*>/gu,'').split('、').map(s=>s.replace(/^(取得|更新|移除)/u,'').replace(/（v\d+）$/u,''));
    return clauses.some(c=>subjects.some(n=>c.includes(n)) && verbs.test(c));
  }
  return clauses.some(c=>c.includes(row.label));
}
