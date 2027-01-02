import {dinnerThenRest,explicitOvernightTurn} from './manosaba-player-speech.js';

// One private cursor per reached page of Act 1, Chapter 1, player route.
// A chapter report is not a receipt for an event. The writer sees only the
// current section; neither the saved cursor nor the book contains player prose.
const sections = [
  null,
  {title:'一、亚里沙逃跑与蕾雅阻拦',focus:['Alisa','Leia','Ema'],
    steps:['接住男主刚才的话。看守还在清理血迹，亚里沙突然往外跑。','看守追上去，举起镰刀。','蕾雅拔剑挡在两人之间。','停在镰刀挥下的瞬间，给男主留出反应的机会。']},
  {title:'二、看守退场与室内异味',focus:['Leia','Alisa','Coco'],
    steps:['接住干预。若攻势仍在，蕾雅向后一跃避开镰刀，指出亚里沙没有违规。','看守无言，收手后带走希罗的遗体。','血腥味还在，可可忍不住吐了。']},
  {title:'三、发放手机与【魔女图鉴】',focus:['Leia','Ema','Alisa'],
    steps:['蕾雅请大家谨慎行事，提醒各自摸口袋。手机本来就在口袋里。','艾玛试着联络外界。蕾雅说明没有信号，带大家看魔女图鉴里的规定。']},
  {title:'四、亚里沙独走与全员分裂',focus:['Alisa','Ema','Leia'],
    steps:['亚里沙反对服从，独自离场。','艾玛含泪拒绝听从杀死希罗的人，蕾雅回应。','雪莉、汉娜和梅露露各有自己的理由，站到艾玛身边。']},
  {title:'五、离场顺序与两派格局',focus:['Leia','Ema','Sherry'],
    steps:['亚里沙已经先走。蕾雅一行先下楼，四名少女留在会客厅。','雪莉提议对付看守，艾玛劝阻，决定先回地下看规定。写到散场即止。']},
];

export function overnightBrief(text) {
  if(dinnerThenRest(text))return {focus:'Adv08',variant:'overnight',
    cue:'第1天傍晚。先演完玩家指定的用餐互动和同伴的回应，再写散席、回到0号临时单间躺下入睡。写到入睡就停。舞台接上第2天清晨，不再问他怎样度过今晚。'};
  if(explicitOvernightTurn(text))return {focus:'Adv08',variant:'overnight',
    cue:'第1天傍晚。玩家已经决定回房休息。若还在食堂，简短写完散席。若已离开，从当前位置接写。写到男主回到0号临时单间躺下入睡就停。舞台接上第2天清晨，不再问他怎样度过今晚。'};
}

// Both a new turn and a reroll of an older cell opening must interpret the
// same submitted action. A time mentioned in dialogue or a plan is not a wait.
export function supperBrief(text) {
  if(!text)return;
  const action=text.replace(/“[^”]*(?:”|$)|「[^」]*(?:」|$)|『[^』]*(?:』|$)|"[^"]*(?:"|$)/gu,' ');
  // Accept a continuous wait-and-move instruction. Only the classifier
  // sees this boundary, never alter the player's actual words.
  const sentences=action.replace(/(等(?:候|待)?到(?:[五5]点|17[:：]00|十七[点时]|晚[餐饭]))(?=(?:直接)?(?:去|到|进|前往))/gu,'$1，')
    .split(/[。！!；;\n]/u);
  const wait=/^(?:我)?(?:先|直接|就|再|然后)?(?:在(?:牢房|房间|床上|单间)(?:里|内)?)?(?:休息|睡|等|一直等|等候|等待|闭目养神|跳过|快进|消磨时间)(?:至|到)?(?:(?:晚上|下午|傍晚)?[五5]点|17[:：]00|十七[点时]|晚(?:餐|饭))(?:时间|通知|铃声|开始|送达|响起|到来|时间到了|通知响起|放风(?:开门|解锁)?|开门)?$/u;
  for(const [i,sentence] of sentences.entries()){
    if(/[?？]|如果|假如|要是|明天|打算|计划|考虑|也许|可能|要不要/u.test(sentence))continue;
    const parts=sentence.split(/[，,]/u),index=parts.findIndex(s=>wait.test(s.trim()));
    if(index<0)continue;
    const after=[...parts.slice(index+1),...sentences.slice(i+1)];
    const meal=after.some(s=>!/[?？]|不去|打算|计划|如果|明天/u.test(s) &&
      /(?:去|到|进|往).{0,12}食堂|(?:一起|去)吃晚[餐饭]|去端.{0,5}饭/u.test(s));
    return {focus:'Adv06',variant:meal?'toDinner':'waitDinner',...(meal && {destination:'食堂'}),cue:meal?
      '男主在0号临时单间先完成开门前的行动。写清第1天傍晚17:00集合通知响起、牢门解锁，再接玩家去食堂吃晚饭的行动。食堂自助取餐、自由就座。盘里是颜色古怪、看不出原料的黏糊饭菜，另有一颗完整的苹果。诺亚和亚里沙没有来。写到眼下的用餐互动就停。':
      '男主在0号临时单间等晚餐。写到第1天傍晚17:00手机响起集合通知就停。'};
  }
}

export function loungeBrief(part,beat=0,side=0,phone=0) {
  if(!Number.isInteger(part) || !sections[part])return;
  const {title,steps}=sections[part];
  if(!Number.isInteger(beat) || !steps[beat])beat=0;
  const joined=part===4 && beat===2 && Number.isInteger(side) && side>0 && side<7?side:0;
  if(phone!==1 && phone!==2)phone=0;
  const pending=part===3 && phone ? ['蕾雅提醒大家别再冒险。','蕾雅请大家看图鉴里的生活规定。'] : steps;
  const next=joined?['雪莉','汉娜','梅露露'].filter((_,i)=>!(joined & 1<<i)).join('、')+'还没表态，只续写她们各自站到艾玛身边的反应。':pending.slice(beat).join('');
  const known=phone===2?'大家已核对男主身份，别再掏手机或重复盘问。':phone===1?'手机已在手里，不再找一遍。':
    part<3?'先处理眼前的危险，不查手机或图鉴。':'';
  const link=phone===2 && part===2?'事态平息后，蕾雅提醒大家冷静，留意图鉴里的规定。':
    part>=3?'男主若先走，跟着他离开，不必等每个人表态。若他留下，写到眼前这场谈话结束。':'';
  const cue='会客厅 · '+title+'。'+next+
    known+link+'玩家改变了局面就接住变化，不重复已经演过的动作，不替男主做决定。'+(link?'':'只写本段。');
  return {focus:'Adv05',loungePart:part,loungeBeat:beat,...(joined && {loungeSide:joined}),...(phone && {loungePhone:phone}),cue};
}
export const loungeTitle=part=>sections[part]?.title;
export const isLoungeCaption=stage=>sections.some(s=>s && stage==='Adv05 · '+s.title);
export const loungeFocus=part=>[...(sections[part]?.focus || [])];

export function afterLounge({loungePart,loungeBeat,loungeSide,loungePhone,...story}){
  return {...story,phase:'Adv06',contact:null};
}

// During a rolling upgrade an old server may retain the lounge cursor.
// Only the stage's pinned opening can recover it, never a writer's tag.
export function recoverLounge(progress,baseline){
  const story=progress?.story, hint=baseline?.chapterContext;
  if(progress?.chapter!=='Act01_Chapter01' || story?.phase!=='Adv05' || !hint ||
     !progress.done?.every(x=>x.startsWith('book.')) ||
     baseline.playthrough===2 || baseline.caseMode!=='日常' || baseline.caseChapter!=='Act01_Chapter01' ||
     baseline.skipConfirmed || baseline.originalCue)return progress;
  if(hint.focus==='Adv06' && story.loungePart>=3 && baseline.scene==='牢房' && !baseline.cast?.length)
    return {...progress,story:{...afterLounge(story),...(hint.variant==='cellFree' && {cellFree:true})}};
  if(story.loungePart!=null || hint.focus!=='Adv05' || !Number.isInteger(hint.loungePart))return progress;
  const b=loungeBrief(hint.loungePart,hint.loungeBeat,hint.loungeSide,hint.loungePhone);
  if(!b || !hint.cue?.startsWith?.('会客厅 · '+loungeTitle(hint.loungePart)+'。'))return progress;
  const {focus,cue,...cursor}=b;
  return {...progress,story:{...story,...cursor}};
}

// Use the named section of the user's temporary scan entry, even if grey.
// Keep only public paragraphs and known lines. Missing/renamed sections fall
// back to the short cue; never fall through to the complete book or next title.
export function loungeExcerpt(source,part,beat=0,seenPhone=0) {
  const brief=loungeBrief(part,beat);
  if(!brief || typeof source!=='string')return '';
  const title=sections[part].title;
  const rows=source.split(/\r?\n/u).map(s=>s.trim()).filter(Boolean);
  const start=rows.indexOf(title);
  if(start<0 || start!==rows.lastIndexOf(title))return '';
  const body=[];
  for(const row of rows.slice(start+1)){
    if(/^(?:[一二三四五六七八九十]+、|【(?:Adv|Trial)|关键选项)/u.test(row))break;
    if(/Bad\s*End|关键选项|分支结局|<[^>]*>|\{\{|【(?:Adv|Trial)\d/iu.test(row))continue;
    body.push(row);
  }
  const find=re=>body.find(s=>re.test(s)) || '';
  const slices=[];
  if(part===1){
    const row=find(/^沾满鲜血的会客厅/u);
    slices.push(row.match(/^.*?狂奔。/u)?.[0],row.match(/看守立刻.*?惊叫。/u)?.[0],
      row.match(/此时莲见蕾雅.*?发生！」/u)?.[0],row.match(/看守似乎.*?镰刀。/u)?.[0]);
  }else if(part===2){
    const row=find(/^(?:正线下，)?蕾雅轻喝/u).replace(/^正线下，/u,'').replace(/（艾玛推测[^）]*）/gu,'');
    slices.push(row.split('看守不再')[0],row.match(/看守不再.*$/u)?.[0],
      find(/^看守离开后/u).replace(/艾玛想起.*?泽渡可可便/u,'泽渡可可'));
  }else if(part===3){
    const phone=find(/^接着蕾雅让所有人检查/u);
    slices.push(find(/^此时蕾雅站/u)+(seenPhone?'':phone.split('艾玛摸出')[0].replace(/，$/u,'。')),
      seenPhone?phone.match(/蕾雅进一步说明.*$/u)?.[0]:phone.match(/艾玛摸出.*$/u)?.[0]);
  }else if(part===4){
    slices.push(find(/^听到要遵守规定/u),find(/^蕾雅转向/u),find(/^话音刚落/u).replace(/（艾玛看出[^）]*）/gu,''));
  }else{
    const first=find(/^2[.．] /u).replace(/^2[.．] /u,'').replace(/（台本未逐一点名[^）]*）/gu,'');
    const last=find(/^3[.．] /u).replace(/^3[.．] 留守4人：/u,'').replace(/，内心暗忖.*?于是提议/u,'，于是提议');
    slices.push(first,last);
  }
  const selected=slices.slice(brief.loungeBeat).filter(Boolean);
  if(!selected.length)return '';
  return ['【Adv05 · 会客厅后与两派对峙】',title,selected.join(part===1?'':'\n')].join('\n');
}

// Facts must be on the performed side of a floor. Never credit the user's
// suggested outcome, a question, conjecture, a flashback or a quoted example.
const hypothetical=/如果|假如|要是|假设|也许|万一|可能会|似乎要|听说|据说|回忆|想象|曾经|准备|打算|将要|正要|差点|险些|还没|并未|并没有|[?？]/u;
const carrying=/看守.{0,72}?(?:(?:扛起|抱起|背起|抬起|扛着|拎起).{0,18}希罗.{0,15}(?:遗体|尸体|残躯)|希罗.{0,15}(?:遗体|尸体|残躯).{0,16}(?:扛上|扛起|背上|抱起|抬起|拎起))/u;
function followsCarry(s){
  if(hypothetical.test(s))return false;
  // Do not transfer an exit to the guard from another actor. The first
  // clause may still describe e.g. blood which has not yet dried.
  const exit=s.match(/(?:靴音|靴声|脚步声|背影|黑影|身影|它|他|看守).{0,76}?(?:消失在|远去|走远|走出|离开|迈出|跨出|走了出去|退了出去)/u);
  if(!exit || /没|未|不曾|并不|不再|没有|停在|似乎|想要|仿佛/u.test(exit[0]))return false;
  if(/(?:艾玛|亚里沙|蕾雅|可可|雪莉|汉娜|诺亚|梅露露|奈叶香|米莉亚|玛格|安安|少女|男主|玩家|有人|她|你|我)/u.test(s))return false;
  return !/(?:没有|没能|尚未|未能|不曾).{0,5}$/u.test(s.slice(0,exit.index));
}
function evidence(lines,playerName) {
  const narration=[],spoken=[];
  let carryingLast=false,room,leftWithBody=false;
  for(const l of lines){
    const location=l.background??l.scene;
    if(location!==room){room=location;carryingLast=false;}
    if(l.player || l.thought || l.memory || l.reenact || l.procedure || /^\s*[*（(]/u.test(l.text)){carryingLast=false;continue;}
    if(l.speaker){
      carryingLast=false;
      if(!hypothetical.test(l.text))spoken.push([l.speaker,l.text]);
      continue;
    }
    const prose=l.text.replace(/「[^」]*」|『[^』]*』|“[^”]*”|"[^"]*"/gu,'');
    if(prose!==l.text)carryingLast=false;
    for(const s of prose.split(/(?<=[。！？!?])/u)){
      if(!s.trim())continue;
      if(carryingLast && followsCarry(s))leftWithBody=true;
      carryingLast=false;
      if(hypothetical.test(s) || /(?:没有|并未|不曾|未能|没)(?:逃|跑|追|挥|离|回(?!应|答|复|头|望|看|忆|想|话)|走|冲|拔|挡|动|拦|躲|出|退|查|掏|摸|举|扛|抬|抱|背|拎|消失|分|形成)|没能|未曾|尚未|并不打算/u.test(s))continue;
      const lift=s.match(carrying);
      carryingLast=!!lift && !/不曾|并不|没有|未能|没再|正想/u.test(s);
      if(carryingLast && followsCarry('看守'+s.slice(lift.index+lift[0].length)))leftWithBody=true;
      narration.push(playerName?s.replaceAll(playerName,'男主'):s);
    }
  }
  return {
    leftWithBody,dispersed:narration.some(dispersed),
    did:re=>narration.some(s=>re.test(s)),
    said:(name,re)=>spoken.some(([speaker,text])=>speaker.endsWith(name) && re.test(text)),
    heard:re=>spoken.some(([,text])=>re.test(text)),
  };
}

// A group departure is distinct from the guard or Alisa walking out alone.
function dispersed(s){
  if(/提议|建议|决定|催促|提醒|让大家|等大家|留下|还留|只剩/u.test(s))return false;
  const group=/(?:众人|大家|所有人|少女们|四名少女|四人|最后一人|最后一个人|会客厅里的人)(?:也|都|就此|终于|各自|陆续|纷纷|先后|相继|分头|已经|这才|随即|一同)*/u.exec(s);
  if(!group)return /会客厅(?:里|内)?(?:终于|已经|彻底)?(?:散场了|空无一人|空了)/u.test(s);
  return /^(?:(?:走出|离开|出)了?会客厅|(?:回到|返回|回)了?.{0,8}(?:牢房|单间)|下了楼|散去|散了|散场了|散会了)/u.test(s.slice(group.index+group[0].length));
}
// Keep partial actions on their branch. A verified phone and a warning can
// already be on stage before the usual phone section begins.
export function settleLounge(story,lines,report,invalid=false,playerName) {
  const {loungePart:part,loungeBeat=0}=story;
  if(story.phase!=='Adv05' || !loungeBrief(part))return;
  const proof=evidence(lines,playerName),{did,said}=proof;
  const found=did(/(?:口袋|衣兜|兜里).{0,35}手机|(?:摸出|拿出|掏出|取出|发现|翻出|按亮|按灭|举着).{0,24}手机/u);
  const verified=/图鉴.{0,15}(?:核实无误|核对无误|证实|核实了)|(?:核对过|核实了|确认了).{0,15}(?:000|零号|特例编号)/u;
  const phone=did(verified) || proof.heard(verified) ? 2 : Math.max(story.loungePhone||0,found?1:0);
  const next=(p,b,extra={})=>({loungePart:p,loungeBeat:b,...(phone && {loungePhone:phone}),...extra});
  // Follow the player's route. Once the danger is over, a performed exit
  // outweighs a stale Adv05 tag, even if the other group stays behind.
  const left=did(/(?:^|[，,])(?:于是|随后)?(?:你|男主|主角|他)(?:已经|终于|独自|率先|提前|先行|先|转身|径直|也|便|跟着大家)*(?:(?:离开|走出|跨出|出|迈出)了?会客厅|下了楼|(?:回到|走进|进入)了?.{0,10}(?:单间|牢房)|(?:离开了|离场了?|走了)(?:[。！…，,]|$))/u);
  const gone=!invalid && (proof.dispersed || left);
  if(part>=3 && gone)return {complete:true};
  let beat=loungeBeat;
  const take=(n,condition)=>{if(condition && beat===n)beat++;};
  const departure=proof.leftWithBody || did(/看守.{0,32}(?:带走|拖走|抬走|走出|离开|退出|消失|退场|迈出|走远)|希罗.{0,12}(?:遗体|尸体).{0,18}(?:带走|扛走|拖走|抬走)/u);
  const dodge=did(/蕾雅.{0,28}(?:跳开|跃开|后跳|躲开|闪开|闪过|避开|后跃|一跃|跃退)|(?:镰刀|刀刃|看守).{0,16}(?:落空|扑空|挥空|砍空|砍了个空|劈空|收手|收回|停下)/u);
  if(part===1){
    // A single performed sentence can have several clauses between subject
    // and verb. Keep its subject and stop before another actor takes over.
    take(0,did(/亚里沙(?:(?!看守|蕾雅|雪莉|艾玛|汉娜|奈叶香|梅露露|男主|玩家|众人|劝她|别跑|不许跑|不再跑|不敢跑).)*(?:狂奔|跑向|跑出|跑开|跑了|跑去|拔腿|逃跑|逃向|逃出|冲向|冲出|冲到|奔向|蹿|窜|夺门而出)|(?:奔向|冲向|跑向).{0,10}(?:大门|门口).{0,10}亚里沙/u));
    const guard=did(/看守.{0,30}(?:追|赶|挥|举|砍|劈|扑|镰刀|逼近)|镰刀.{0,20}(?:挥|举|劈|砍|扬|抡|寒光|落|斩|扫)/u);
    const block=did(/蕾雅.{0,80}(?:挡在|挡住|拦在|拦住|横剑|横在|冲到|冲进|站到|站在|护住|护在|插进|隔开|跃到)|(?:挡在|挡住|拦在).{0,24}蕾雅/u);
    const swing=did(/(?:镰刀|刀刃|刀锋|刀光|巨镰|利刃|看守).{0,48}(?:挥下|挥了|劈下|劈了|砍|落下|落了|斩下|斩落|劈向|挥向|斩向|扫向|横扫|劈落)|(?:挥下|劈下|抡下).{0,12}(?:镰刀|巨镰)/u);
    take(1,guard || (block && said('蕾雅',/住手|不许|停下|等一下/u)));
    take(2,block);
    take(3,swing || dodge || departure);
    // A concrete intervention can avert the chase. Never restart a danger
    // already resolved on screen, or invent a sword stroke on that branch.
    if(did(/(?:拉住|按住|拦住|抱住|截住).{0,8}亚里沙|亚里沙.{0,14}(?:被拉住|被拦住|停下了脚步|停住脚步)/u) &&
       did(/看守.{0,26}(?:停下|停住|收回|继续清理|放下|不再追|退回)/u))
      return next(2,1);
    if(beat>=4 && (dodge || departure))return next(2,departure?2:1);
  }else if(part===2){
    take(0,dodge || said('蕾雅',/没(?:有)?违反|没有理由|没(?:有)?违规/u));
    if(departure)beat=Math.max(beat,2);
    take(2,did(/可可.{0,32}(?:呕|吐|干呕|反胃)|(?:呕吐|干呕).{0,18}可可/u) || said('可可',/呕|吐/u));
    if(beat>=2 && gone)return {complete:true};
    if(beat===3 && phone===2 && said('蕾雅',/冷静|谨慎|定下.{0,8}行动方针|看看图鉴|阅读规定/u))return next(4,0);
  }else if(part===3){
    if(phone && (did(/图鉴.{0,24}(?:规定|规则|狱规|地图)/u) || said('蕾雅',/图鉴.{0,16}(?:规定|规则|狱规)/u)))return next(4,0);
    take(0,phone>0 || said('蕾雅',/口袋|衣兜|手机/u));
    take(1,(did(/图鉴/u)||said('蕾雅',/图鉴/u)) && (did(/(?:无|没|没有|毫无).{0,3}信号|信号.{0,6}(?:空|零|没有)|无法联[络系]/u)||proof.heard(/没有信号|无法联[络系]/u)||said('蕾雅',/信号|外界/u) ||
      story.loungePhone>0 && (said('蕾雅',/规定|规则|狱规/u)||did(/图鉴.{0,16}(?:规定|规则|狱规)/u))));
  }else if(part===4){
    // A split can be shown in one shot instead of three named reactions.
    if(did(/(?:分成|分作|分为|形成)了?两(?:派|拨|队|组|个阵营)|两(?:派|拨|个阵营)(?:的)?(?:少女|人|女孩)/u))return next(5,0);
    take(0,did(/亚里沙.{0,32}(?:离开|走出|跑出|冲出|摔门|甩门|走了|夺门|出门|推门而出)/u));
    take(1,said('艾玛',/不愿|不要听|不听|拒绝|不想|不原谅|不会原谅|不肯|绝不|不服从/u) || did(/艾玛.{0,24}(?:拒绝|摇头|反对|不服从)/u));
    if(beat===2){
      let side=story.loungeSide || 0;
      for(const [i,name] of ['雪莉','汉娜','梅露露'].entries()){
        const moved=did(new RegExp(name+'.{0,36}(?:(?:艾玛|她)的?(?:身边|身旁|旁边|一边|这边|那边|身后)|站到一起|贴住艾玛)','u'));
        if(moved || said(name,/我也.*(?:来|跟|站|选)|艾玛(?:这边|那边)|和你站|跟你走/u))side|=1<<i;
      }
      // Two of the three allies plus a matching hand-off are enough.
      const confirmed=report?.part===5 && (side & (side-1))!==0;
      if(side!==7 && !confirmed)return next(4,2,{loungeSide:side});
      beat++;
    }
  }else{
    take(0,did(/蕾雅.{0,40}(?:离开|带头|领着|走出|下楼|动身|回到|带着|走了|迈出|走向|走下)|(?:只剩|仅剩|留下).{0,16}(?:四|艾玛)/u));
    const leaving=did(/(?:艾玛|[四4](?:人|个|[名位](?:少女|女孩|姑娘))|众人|大家|她们|一行人|少女们).{0,48}(?:离开|走出|回到|回了|返回|下楼|走下|走向地下|回地下|出了会客厅)|会客厅.{0,16}(?:空了|空无一人|散场)/u);
    const decision=said('艾玛',/回(?:到)?(?:地下|牢房|房间)|先回去/u);
    take(1,leaving || decision);
    if(beat===2){
      // A bare daily label carries no specific instruction to hold a scene.
      // Require an actual departure in that case, not just a suggestion.
      const generic=!report || !report.adv && report.kind==='日常';
      if(!invalid && (report?.adv==='Adv06' && report.kind==='日常' || generic && leaving))return {complete:true};
      beat=1;
    }
  }
  return beat>=sections[part].steps.length ? next(part+1,0) : next(part,beat);
}
