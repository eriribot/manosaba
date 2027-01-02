import {firstChapter} from './manosaba-first-chapter.js';
// Public movements from 世界书层/原著时序核对, PDF pp.13–14, 18–23,
// 32–36, 46–51, 60–62, 79–80, 89–90 and 100–101.
// A slot may have several stops. Choose one meeting point for each person.
const regular = {
  Ema:[['会客厅','把大家的疑问记在笔记上'],['庭院','绕着花坛散步'],['牢房','在门口整理随身物品']],
  Hiro:[['图书室','核对手册上的规定'],['玄关大厅','留心来往的人'],['会客厅','独自推敲今天的疑点']],
  Sherry:[['图书室','翻找侦探小说'],['玄关大厅','研究地板上的鞋印'],['庭院','寻找能当线索的痕迹']],
  Hanna:[['牢房','给布偶缝上袖口'],['会客厅','挑选缎带的颜色'],['庭院','给新绣样挑花色']],
  Leia:[['娱乐室','对着镜面练习谢幕'],['会客厅','替大家整理座椅'],['庭院','低声练习开场白']],
  Noah:[['牢房','蹲在墙边试新颜料'],['庭院','用画册记下树影'],['娱乐室','给空白纸板配色']],
  AnAn:[['娱乐室','挑选恐怖片'],['会客厅','在素描本上写写画画'],['牢房','用笔尖描画小人']],
  Meruru:[['医务室','分装草药茶'],['庭院','查看香草长势'],['食堂','给大家留热茶']],
  Alisa:[['湖边','靠在岸边吹风'],['庭院','独自靠着树干歇脚'],['食堂','坐在离人群最远的角落']],
  Miria:[['娱乐室','整理影片和遥控器'],['食堂','帮忙收拾餐具'],['会客厅','检查手机里的曲目']],
  Margo:[['图书室','抄录古书里的插图'],['牢房','整理桌上的塔罗牌'],['会客厅','摆好占卜用的桌布']],
  Coco:[['娱乐室','调试直播收音'],['牢房','对着手机试播'],['庭院','寻找合适的直播背景']],
  Nanoka:[['湖边','远远观察湖对岸'],['玄关大厅','核对几条出入路线'],['图书室','查找旧地图']],
  Yuki:[['庭院','沿花坛慢慢走着'],['会客厅','安静地听着屋里的谈话']]
};

// No random draw on render. A new game gets a new seed, old saves keep a
// deterministic fallback. Opening a tab, gaining trust and reloading do not reroll.
export function outingSeed(value) {
  let h=2166136261;
  for(const c of value)h=Math.imul(h^c.charCodeAt(0),16777619);
  return h>>>0;
}

// Only current, visible narration can displace a scheduled encounter. Keep
// landmark names and locations, never arbitrary prose, in the branch state.
const names={Ema:'艾玛',Hiro:'希罗',Sherry:'雪莉',Hanna:'汉娜',Leia:'蕾雅',Noah:'诺亚',
  AnAn:'安安',Meruru:'梅露露',Alisa:'亚里沙',Miria:'米莉亚',Margo:'玛格',Coco:'可可',Nanoka:'奈叶香',Yuki:'月代雪'};
const arrival=/^(.{1,7}?)(?:独自|已经|悄悄|刚刚)?(?:来到|走进|走到|回到|进入|留在|正待在|正在|抵达)了?(会客厅|娱乐室|图书室|食堂|庭院|中庭|医务室|牢房|玄关大厅|淋浴房|湖边|围墙|招待所|花田)(?:里|内|附近|旁|外|门口)?(?:[，。！]|$)/u;
export function observeOuting(state,line){
  if(!state || !line.text || line.speaker || line.thought || line.player ||
    state.dossier?.globals?.calendarVersion!==1 || state.progress.done.some(k=>k!=='rescue'&&!k.startsWith('book.')))return state;
  const {chapter,outing={}}=state.progress, {day,period}=state.dossier.globals;
  const next={...outing};
  for(const sentence of line.text.split(/(?<=[。！？])/u)){
    if(/假如|如果|要是|据说|听说|也许|可能|希望|打算|准备让|计划让|明天|曾经|回忆|昨天|录音|回放|仿佛|梦见|[（「“?？]/u.test(sentence))continue;
    const match=sentence.trim().match(arrival);
    if(match){
      const id=Object.keys(names).find(i=>names[i]===match[1] || state.dossier.prisoners[i]?.name===match[1]);
      const phase=firstChapter(state.progress)?.phase;
      if(id)next[id]={day,period,...(phase && {phase}),room:match[2]==='中庭'?'庭院':match[2]};
    }
    if(chapter==='Act01_Chapter01' && /亚里沙(?:已|被|终于|提前|当场|获准|的)*(?:解除(?:了)?禁闭|离开了惩罚室|获释|免于禁闭)|看守放走了亚里沙/u.test(sentence))next.alisaFree=true;
    if(chapter==='Act01_Chapter02'){
      if(/热气球(?:已|已经|被|彻底|遭|遭到|给|人)*(?:毁|破坏|粉碎|撕碎|烧毁)|(?:粉碎|破碎|毁掉)的热气球/u.test(sentence)){next.balloon='lost';next.balloonDay=day;}
      else if(/热气球(?:已经|终于|重新|又|被)*(?:造好|完工|修好|修复完成)/u.test(sentence))next.balloon='ready';
    }
    if(chapter==='Act01_Chapter03'){
      if(/(?:野餐|花田聚会)(?:已经|终于|就此|也)*(?:结束|散场|取消)|从花田回到/u.test(sentence))next.picnic='over';
      else if(/(?:四人|大家|艾玛一行)(?:已经|终于|一起)*(?:来到|抵达)了?花田/u.test(sentence))next.picnic='there';
      else if(/艾玛的烧(?:已经|终于)?退了|艾玛(?:已|已经|终于|完全)*(?:退烧|恢复了精神)|野餐(?:正式|重新)?恢复/u.test(sentence))next.picnic='invite';
      else if(/艾玛(?:正|又|突然|竟然)*(?:发起了高烧|发烧了|高烧不退)|野餐(?:只好|被迫|宣布|再次)*(?:延期|推迟)/u.test(sentence))next.picnic='sick';
    }
  }
  if(!Object.keys(next).some(k=>next[k]!==outing[k]))return state;
  return {...state,progress:{...state.progress,outing:next}};
}

export function meetingPlace(dossier,progress,id,slot) {
  const {chapter,done=[],startDay,outing={}}=progress, g=dossier.globals, day=g.day||1;
  const morning=slot===0, evening=slot===2;
  const at=(room,task)=>({room,task});
  const has=(...ids)=>ids.includes(id);
  const reached=adv=>done.some(key=>key.startsWith('book.Adv'+adv+'.'));
  const saved=done.includes('rescue') || g.prevented_cases?.[chapter];
  const closed=saved || g.expired_cases?.[chapter]===true;
  const firstSaved=g.prevented_cases?.Act01_Chapter01;
  const story=firstChapter(progress);
  if(story && id==='Alisa' && !outing.alisaFree && (day<3 || day===3 && !evening))return null;
  const seen=outing[id];
  if(seen && seen.day===day && seen.period===g.period && (!story || story.phase===seen.phase))
    return at(seen.room,'刚在这里露面，还没走远');
  if(chapter==='Act01_Chapter01'){
    if(day===1 && !evening && !reached('07')){
      if(id==='Ema')return at('会客厅','低头查看刚拿到的规则手册');
      if(id==='Leia')return at('会客厅','指给大家看手册上的地图');
      if(id==='Sherry')return at('会客厅','翻看手册里的监牢规定');
      if(id==='Hanna')return at('会客厅','催同伴回去看看各自的牢房');
      if(id==='Noah')return at('牢房','正打量哪面墙适合作画');
    }
    // A07–09. The change of plans is stronger evidence than the original roster.
    if(day===1 && evening){
      if(story && id==='Leia')return at('食堂','站在门边，向离席的人道晚安');
      if(id==='Noah')return at('牢房','正给墙壁和床架上色');
      if(id==='AnAn')return reached('09')?at('医务室','在通风处休息'):at('牢房','抱着素描本回房');
      if(id==='Meruru' && reached('09'))return at('医务室','准备缓解不适的香草茶');
      if(id==='Alisa' && !outing.alisaFree)return null;
      if(id==='Meruru')return at('食堂','还在收拾大家用过的茶杯');
      if(id==='Ema')return at('食堂','还在回想刚刚展示的魔法');
      if(id==='Sherry')return at('食堂','追问同桌魔法的细节');
      if(id==='Hanna')return at('食堂','正叫雪莉别再缠着人问了');
    }
    if(id==='Alisa' && (day===2 || day===3 && !evening) && !outing.alisaFree)return null;
    if(day===2){
      if(story && id==='AnAn' && !story.care)return at('牢房','在素描本上画画');
      if(story && id==='AnAn' && !story.care.learned && !story.visitedWard)return null;
      if(story && id==='Meruru')return at('医务室','给茶壶添上热水');
      if(story && morning && id==='Leia')return at('医务室','在门口和梅露露说话');
      if(story && morning && id==='Coco')return at('牢房','对着手机调试直播');
      if(id==='AnAn')return at('医务室','发烧卧床，只适合短暂探望');
      if(id==='Meruru')return at('医务室','正在冲泡香草茶照顾病人');
      if(morning){
        if(id==='Sherry')return at('牢房','在门外催艾玛出发探索');
        if(id==='Ema')return at('牢房','在过道口核对探索路线');
        if(id==='Miria')return at('娱乐室','坐在沙发上边看手机边放黑白老电影');
        if(id==='Margo')return at('图书室','正在翻阅旧书，桌上摊着塔罗牌');
        if(id==='Leia')return at('医务室','询问病人的情况');
      }
    }
    if(day<=4 && id==='Noah' && !closed)return at('牢房','忙着画画，连用餐都顾不上');
    if(day===3 && evening){
      if(id==='Leia')return at('会客厅','正在准备今晚的直播');
      const dinner={Ema:'端着餐盘向隔桌望去',Hanna:'伸手护住桌边的杯子',Sherry:'侧耳听隔桌聊街头艺术家',
        Alisa:'刚回到餐桌旁，脸色很差',Coco:'拿着手机打听涂鸦的作者',Meruru:'悄声劝大家先吃饭'};
      if(dinner[id])return at('食堂',dinner[id]);
    }
    if(day===4 && !evening){
      if(story && morning && has('Ema','Sherry'))return at('湖边',id==='Ema'?'查看湖畔通往花田的路':'研究招待所的门牌');
      if(story && morning && id==='Hanna')return at('庭院','望着头顶盘旋的猫头鹰');
      if(story?.trip==='early' && has('Ema','Sherry','Hanna'))return at('会客厅','提前结束了室外勘察');
      if(story?.trip==='apart' && story.outdoors?.includes(id) && story.outdoors.includes('Sherry'))return null;
      if(story?.trip==='apart' && has('Ema','Sherry','Hanna'))return at('会客厅','重新核对手册里的路线');
      if(id==='Sherry')return at('围墙','沿墙根寻找通路');
      if(id==='Ema')return at('围墙','仰头估算高墙的高度');
      if(id==='Hanna')return at('围墙','提醒同伴别走得太远');
    }
    if(day===4 && evening){
      if(story && !closed){
        const debate={Ema:'劝大家先听一听',Sherry:'正在核对时间',Hanna:'紧挨着同伴',Meruru:'在一旁劝架',
          Nanoka:'追问发带的下落',Alisa:'被人叫住问话',Margo:'合上手里的书，望着门口'};
        if(debate[id])return at('娱乐室',debate[id]);
        if(id==='AnAn' && story.care)return at('医务室','抱着素描本休息');
        if(id==='Leia')return at('食堂','正要离席，可以在她走前发出邀约');
        if(has('Coco','Miria'))return at('会客厅','可约在这里碰面，一起筹备联动直播');
      }
      if(saved && g.leiaPromise && id==='Leia' && !g.leiaMemory)return at('娱乐室','正在排练「聚光灯熄灭之后」');
      if(saved && id==='Noah')return at('庭院','在画册上试着描摹晚霞');
      if(!closed && has('Ema','Meruru'))return at('牢房',id==='Ema'?'正朝诺亚的房门走去':'在地下过道等同伴去吃饭');
      if(!closed && id==='Leia')return at('会客厅','正在调试直播设备');
    }
    if(day===5 && morning && saved && has('Noah','Leia'))return at('食堂',id==='Leia'?'在早餐桌边留了位置':'在餐巾边上画小人');
  }
  if(chapter==='Act01_Chapter02'){
    // A02–06 are dated. A07–13 are relative to construction, not an invented day 11.
    if(id==='Nanoka' && !firstSaved && reached('01'))return null;
    if(day===6 && morning){
      const reunion={Ema:'请大家坐下来谈谈',Hanna:'腾出沙发给同伴让座',Sherry:'凑到桌前听越狱的提议',Margo:'准备推举带队的人选',
        Coco:'捏着手机听大家争论',Meruru:'留意脸色发白的同伴',Miria:'疲惫地靠在沙发扶手上',AnAn:'有些头晕，坐在一旁休息',Alisa:'气冲冲地站在门边'};
      if(reunion[id])return at('会客厅',reunion[id]);
      if(firstSaved && has('Noah','Leia'))return at('会客厅',id==='Noah'?'把画册搁在桌上':'给同伴拉开两把椅子');
    }
    if(day===6 && slot===1 && has('AnAn','Meruru','Miria'))return at('医务室',
      {AnAn:'靠在病床上缓一缓',Meruru:'在床边照看同伴',Miria:'闭着眼在一旁休息'}[id]);
    if(day===6 && evening && has('Ema','Sherry','Hanna','Margo'))return at('牢房',
      {Ema:'到玛格房里商量越狱',Sherry:'在玛格桌旁推敲路线',Hanna:'在玛格房里核对分工',Margo:'为来访的同伴摆好椅子'}[id]);
    if(day===7 && slot===1 && has('Ema','Margo','Sherry','Hanna','Coco'))return at('图书室',
      {Ema:'对着笔记梳理大家的魔法',Margo:'摊开古书查找图解',Sherry:'在书页上比对图案',Hanna:'听大家讨论魔法的限制',Coco:'靠在书架旁翻看手机'}[id]);
    if(day===8 && !evening && !reached('05') && has('Ema','Sherry','Miria'))return at('围墙',
      {Ema:'蹲在墙根查看字迹',Sherry:'沿着墙根寻找更多记号',Miria:'掏出手机对准墙面'}[id]);
    if(day===8 && id==='Alisa')return at('湖边','独自在湖边考虑要不要帮忙');
    if(outing.balloon==='lost' && outing.balloonDay===day && !closed && has('Ema','Sherry','AnAn'))return at('围墙',
      {Ema:'弯腰捡起一块破布',Sherry:'仔细查看地上的碎片',AnAn:'呆坐在散落的布料旁'}[id]);
    if((reached('05') || day>8) && !closed && !outing.balloon && !reached('17')){
      if(has('Hanna','Sherry'))return at('牢房',id==='Hanna'?'在玛格房里缝制热气球球皮':'在旁边帮忙展开球皮');
      if(id==='Meruru')return at('牢房','在一旁调停球皮缝制的分歧');
      if(id==='Margo')return at('招待所','清点越狱要带的食物和布料');
      if(has('AnAn','Miria'))return at('娱乐室',id==='AnAn'?'正在挑一部恐怖片':'坐在沙发旁看电影');
      if(id==='Alisa')return at('淋浴房','在更衣区独处，正犹豫是否要加入');
    }
  }
  if(chapter==='Act01_Chapter03'){
    // A01, A04–13, A16. Do not assume a date for the illness or the picnic.
    if(reached('16') && id==='Ema')return at('牢房','需要静养，只适合短暂探望');
    if(!reached('13') && !reached('16') && !closed){
      if(outing.picnic==='sick' && has('Ema','Sherry','Hanna','Meruru'))return at('牢房',
        {Ema:'发烧卧床，只适合短暂探望',Sherry:'在床边压低了声音',Hanna:'替艾玛整理毯子',Meruru:'正给艾玛量体温'}[id]);
      if(outing.picnic==='there' && has('Ema','Sherry','Hanna','Meruru'))return at('花田',
        {Ema:'正在铺开野餐布',Sherry:'兴冲冲地举着扫帚',Hanna:'小心地把便当摆好',Meruru:'给大家倒香草茶'}[id]);
      if(day===startDay && morning && !outing.picnic && !reached('11')){
        const meeting={Ema:'攥着一张旧设计图，想再谈谈越狱',Sherry:'早餐后靠在桌边，听艾玛说起计划',Hanna:'坐在沙发边，迟疑着没接话',
          Meruru:'轻声提议去花田野餐',Margo:'垂眼听着，没表态',Coco:'低头摆弄手机，避开大家的视线',Alisa:'皱着眉站在门口，对越狱没兴趣'};
        if(meeting[id])return at('会客厅',meeting[id]);
      }
    }
    if(!closed && !reached('13') && !reached('16') && (outing.picnic==='invite' || !outing.picnic && reached('11'))){
      if(id==='Hanna')return at('牢房','正悄悄缝制一份慰问品');
      if(id==='Meruru')return at('医务室','正为野餐准备便当');
      if(id==='Coco')return at('娱乐室','正对着手机说话');
      if(id==='Margo')return at('图书室','翻阅有关魔女的古籍');
      if(id==='Sherry')return at('玄关大厅','留意看守打扫和巡逻的路线');
      if(id==='Alisa')return at('会客厅','皱着眉头独自在沙发上休息');
    }
  }
  if(chapter==='Act01_Chapter04'){
    if(id==='Alisa' && evening)return at('湖边','在湖畔独自吹风');
    if(has('Meruru','Ema') && !evening)return at('会客厅',id==='Meruru'?'询问同伴要不要一起散步':'打算到宅邸里走走');
  }
  if(chapter==='Act02_Chapter01' && day===4 && !evening && !reached('17') && !closed){
    if(has('Sherry','Hanna','Ema'))return at('图书室',{Sherry:'研究古书里的插画',Hanna:'在桌旁翻找资料',Ema:'凑近书页辨认图案'}[id]);
    if(has('Margo','Meruru','AnAn'))return at('医务室',{Margo:'靠着药柜听人说话',Meruru:'在桌上整理茶杯',AnAn:'捧着画本坐在床边'}[id]);
    if(id==='Alisa')return at('惩罚室外','手里攥着一张旧报纸');
    if(id==='Coco')return at('招待所','在水精之室摆弄手机');
    if(has('Noah','Hiro'))return at('玄关大厅',id==='Hiro'?'向同伴确认巡视路线':'打量哪面墙适合画画');
  }
  if(chapter==='Act02_Chapter02' && day===12 && !evening && !closed){
    if(has('Miria','AnAn'))return at('娱乐室',id==='Miria'?'对着影片揣摩船长的神态':'拿着剧本草稿对照影片');
    if(has('Ema','Hanna','Sherry'))return at('画室',{Ema:'核对道具清单',Hanna:'比量戏服的尺寸',Sherry:'帮忙整理道具'}[id]);
    if(has('Leia','Noah','Alisa'))return at('庭院',{Leia:'向同伴展示舞台背景草图',Noah:'比对舞台布景的颜色',Alisa:'靠在树下编吊床的绳子'}[id]);
    if(id==='Coco')return at('淋浴房','在门口拍墙上的涂鸦');
    if(id==='Nanoka')return at('湖边','在草丛里寻找发带');
  }
  if(chapter==='Act02_Chapter03' && slot===1 && !closed && !reached('12')){
    if(has('Alisa','Leia'))return at('庭院',id==='Alisa'?'躲着来邀请她上场的人':'在找扮演小仙子的人选');
    if(has('Noah','AnAn'))return at('画室',id==='Noah'?'正把画布一张张归位':'握着钢笔修改台词');
    if(has('Miria','Ema'))return at('娱乐室',id==='Miria'?'正举着手机拍照':'对着镜头有些不知所措');
    if(has('Hanna','Sherry'))return at('玄关大厅',id==='Hanna'?'正要去门外树下晾衣服':'准备帮忙把湿衣服拿出去');
  }
  const pool=regular[id];
  if(!pool)return null;
  const pick=(outingSeed([g.outingSeed??0,chapter,id].join('/'))+day*7+slot)%pool.length;
  return at(...pool[pick]);
}
