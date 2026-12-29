import {caseEvents} from './manosaba-case-event-data.js';

// Short, branch-neutral adaptations of each location's localized Adv track.
// A string is narration only. A pair binds the observation to the original
// UpdateWitchBook line, or to the native review shot. Never grant a profile
// revision for a conversation the player has not actually had.
const scripts={
  Act01_Chapter01:{
    Adv26:[
      ['review','沿着地下过道回到诺亚的牢房。隔着门看去，房间中央仍是发现时的模样。'],
      [181,'手机接连震了两下。先传来的是昨天拍下的水果照片。'],
      [193,'下一张是诺亚的现场照片。两张照片被分别保存下来。'],
      [255,'放大现场照片，先前没看清的那件东西终于露出了全貌。把这一处单独圈了出来。'],
      [293,'退到门边，地板上的图案才连成一只完整的蝴蝶。快门轻响了一声。'],
      [327,'房里还弥漫着刺鼻的气味。镜头对准了落在诺亚身旁的喷漆罐。'],
      [358,'换个角度看，白色颜料上有一道极浅的划痕。镜头把这道痕迹也留下了。'],
      [414,'最后又翻出一堆拆得零零碎碎的零件。它们昨天就已经在这里了。'],
    ],
    Adv27:[
      '穿过树林，眼前就是湖岸。几个人正围在水边，争论着什么。',
      [183,'一根发带被递了过来。仔细看，布料上还沾着血。'],
    ],
    Adv28:[
      '会客厅墙壁上空了一块。昨天挂在这里的东西已经不见了。',
      '最后见到它的人是谁？几个人交换了眼神，谁也没先开口。',
    ],
    Adv29:[
      '玄关大厅里，清扫工具柜的门没有合严，一截长柄露在外面。',
      [82,'柜子里的扫帚被拆开了。拍下接头的样子后，扫帚也被列入了记录。'],
    ],
    Adv30:[
      '医务室里，翻纸声忽然停了。一册素描本被匆匆合上。',
      [169,'过了一会儿，一页画纸从安安的素描本上撕了下来，递到了众人面前。'],
    ],
    Adv31:[
      '食堂里几乎没人动筷子。话题绕了一圈，又回到了昨晚各自的去向。',
      '有人提起今早牢门解锁的时间。昨晚的不在场证明，真的够用吗？',
    ],
    Adv32:[
      '娱乐室里，沙发旁的手机上还留着先前的直播页面。',
      [82,'页面上有保存回放的选项。点开确认过时间，便把这段回放存了下来。'],
    ],
    Adv33:[
      '淋浴房门口，几位分头调查的人碰到了一起。',
      '话题转到了各自的魔法。有人刚要追问，旁边的人就移开了目光。',
    ],
  },
  Act01_Chapter02:{
    Adv20:[
      '惩罚室外的过道里响起一阵脚步声。有人把手里的东西递了过来。',
      [51,'那是刚从门上取下的锁。锁已经坏了，先把它收好。'],
      ['review','重新走进惩罚室，米莉亚仍留在原来的位置。'],
      [143,'手机的快门声打破了沉默。米莉亚的现场照片保存了下来。'],
      [168,'众人逐一确认了现场的物品，其中一件有明显的破损，单独做了记录。'],
      [211,'仔细检查后，竟在米莉亚口中发现了一把小钥匙。众人把它收了起来。'],
    ],
    Adv21:[
      '回到会客厅，沙发那边传来纸张被揉皱的声音。',
      [84,'递来的纸团被一点点摊平。邀请文上的字迹很潦草，约定的地点是惩罚室，时间是二十点。'],
    ],
    Adv22:[
      '娱乐室的银幕一片漆黑，映着房间里模糊的人影。',
      '收纳柜的门拉不动。仔细看，柜门上了锁。',
    ],
    Adv23:[
      '沿着地下过道，来到米莉亚住过的牢房前。',
      '这里或许能问到关于米莉亚的往事。只有亲历者才能说清当时发生了什么。',
    ],
    Adv24:[
      '淋浴房里没有水声。调查衣柜的人忽然招了招手。',
      [50,'衣柜里找到了一部手机。核对后确认是樱羽艾玛的，先单独保存。'],
    ],
    Adv25:[
      '玄关大厅的正门上着锁。门边有人在检查清扫工具柜。',
      '柜子里的用品似乎会定期更换。究竟是谁来补充的呢？',
    ],
  },
  Act01_Chapter03:{
    Adv20:[
      ['review','推开火精之室的门。火已经熄灭，汉娜的身影仍在横梁下。'],
      [55,'从门口拍下整间房的样子，留下现场全景。'],
      [62,'接着换了角度，单独保存了汉娜的照片。'],
      [94,'一片狼藉中，那根绳子也被单独拍了下来。'],
      [111,'有人递来一个烧焦的人偶。辨认了一会儿，才发现它是照着艾玛的样子做的。'],
    ],
    Adv21:[
      '水精之室没有被火波及，房里的一切都还保持着原样。',
      [45,'典狱长的雕像似乎有些不稳。为了之后和其他房间比对，拍下了它的样子。'],
    ],
    Adv22:[
      '再往里就是地精之室。地上落着一件东西。',
      [72,'捡起来一看，原来是亚里沙的人偶。'],
    ],
    Adv23:[
      [32,'站在招待所前，三间客房尽收眼底。建筑仍然完好，先拍下了全貌。'],
      [71,'走近外墙，烧焦的痕迹清晰可见。镜头记录了痕迹的位置。'],
      [111,'再低头看脚下，石砖地面也有值得留意的地方。又拍下了一张照片。'],
    ],
    Adv24:[
      '仓库的锁坏了。白天也能走进这间屋子。',
      [98,'在里面走了一段，地面上出现了可疑的痕迹。停下来拍照，记下位置。'],
      [119,'继续检查周围，又找到了一件与火灾有关的物证，单独收好。'],
    ],
    Adv25:[
      '返回医务室时，有人在床边发现了一张掉落的纸。',
      [86,'把纸展开，是一楼的设计图。图鉴的地图页多了一张可以对照的图纸。'],
    ],
  },
  Act01_Chapter04:{
    Adv09:[
      ['review','重新走进审判庭，一行人先来到发现亚里沙的位置。'],
      [55,'正中的电椅被单独拍了下来。'],
      [77,'又换了一个角度，把亚里沙的现场照片保存下来。'],
      [92,'她脚边散落着一大片玻璃碎片。照片上标出了碎片的范围。'],
      [114,'旁边还有蜡烛。究竟是谁用过的？先把它收好。'],
      [129,'最后退到能看清整个处刑台的地方，拍下了全景。'],
    ],
    Adv10:[
      '审判庭前的过道里，几个人停下脚步，开始对照各自听到的说法。',
      [148,'听完补充说明，先前有关电椅的记录里多了一条新信息。'],
      [177,'谈话中提到了地下的控制面板。这个位置被记了下来。'],
      [199,'接下来的说明还提到一间地下冷冻室。调查记录里又添了一处地点。'],
      [221,'升降记录证实了刚才的说法。处刑台的记录也随之更新。'],
    ],
    Adv11:[
      '地下牢房前的过道里传来拖沓的脚步声。',
      '有人一直没能睡好，听到审判临近的消息，更是连连叹气。',
    ],
  },
  Act01_Chapter05:{
    Adv03:[
      ['review','回到审判庭，众人走近奈叶香，重新检查现场。'],
      [40,'趁旁边的人还在交谈，先拍下奈叶香的现场照片。'],
      [99,'检查衣物时，奈叶香的口袋里露出了一张折得很小的便条。纸上写着一串数字。'],
    ],
    Adv04:[
      '从水精之室出发，电梯一路向下。门再度打开，眼前是陌生的地下设施。',
      [66,'映入眼帘的是一间操作室。先记录下这里的样子。'],
      [112,'墙上的控制面板看着很新。与原来的记录对照后，补上了这处差异。'],
      [172,'通风口敞开着。这个细节也被拍了下来。'],
      [268,'往里走，地面上的痕迹引起了大家的注意。快门响了一声。'],
      [284,'旁边还落着一件奈叶香的东西。核对过后，单独收了起来。'],
      [327,'保险箱已经开着，按键上沾着血。先拍下了箱门的样子。'],
      [336,'箱内放着几只装有透明液体的小瓶子，被逐一登记。'],
      [345,'小瓶旁边的第一件物品被单独拍照、编号。'],
      [354,'核对过箱里另一件物品，众人也留下了它的照片。'],
      [363,'箱底还压着厚厚一叠资料。取出后，报告按顺序排开。'],
      [369,'其中一份研究人员的调查书被另行收进了记录页。'],
      [500,'来到一扇带小窗的巨门前。门打不开，只能先拍下它的样子。'],
      [528,'冷冻室里的液氮被记在了调查清单上。'],
      [557,'把地下的见闻与原先的照片放在一起，补上了处刑台的调查记录。'],
      [592,'临走前又在墙边看见一个显眼的救急箱。箱内的用品也登记好了。'],
    ],
  },
};

// The first case can add several branch-specific witness statements to
// these same stops. Preserve those in full, abbreviate only the staging.
const firstCaseNotes={
  Adv28:'会客厅墙上昨天挂着的东西已经不见了。最后是谁见过它，还没人回答。',
  Adv31:'食堂里，大家对照了昨晚的去向和今早牢门解锁的时间。',
  Adv33:'淋浴房门口，几个人谈起各自的魔法。有人追问时，对方避开了目光。',
};
export function investigationScene(node,state,{report=false}={}){
  const {chapter,done,visited=[]}=state.progress;
  const track=node.source.slice(-5);
  let entries=[...scripts[chapter][track]];
  if(report && chapter==='Act01_Chapter01'){
    entries=entries.filter(entry=>typeof entry!=='string');
    if(firstCaseNotes[track])entries.push(firstCaseNotes[track]);
  }
  // A missed scene becomes hearsay only when this particular stop is played.
  // Derive the witnesses from this branch, never from a universal case summary.
  const night=chapter==='Act01_Chapter01' && state.progress.story;
  if(night?.phase==='case'){
    const names=ids=>ids.map(id=>id==='Player'?'你':state.dossier.prisoners[id]?.name).filter(Boolean).join('、');
    if(track==='Adv26' && night.lastVisit?.length)
      entries.push(names(night.lastVisit)+'确认，昨晚七点以后还见过活着的诺亚。');
    if(track==='Adv30' && night.phone==='Ema')
      entries.push('安安在本子上写道，昨晚是艾玛把手机送回来的。');
    if(track==='Adv31' && night.witnesses?.length)
      entries.push('大家核对了昨晚八点到九点的去向。当时在娱乐室的有'+names(night.witnesses)+'。');
    if(track==='Adv32' && night.crew?.length===2)
      entries.push('可可说，开播前她一直和米莉亚一起准备。回放只从九点开始。');
    if(track==='Adv32' && night.sawStream)
      entries.push('画面暂停在刺剑挑起苹果的那一刻。你昨晚亲眼看过这一幕。');
  }
  // A player may visit the corridor before the courtroom in chapter four.
  // Reconcile that testimony only after the original entries actually exist.
  if(chapter==='Act01_Chapter04' && track==='Adv09' && visited.includes('CourtroomHallway')){
    if(!done.includes('book.Adv10.148'))entries.push(['book.Adv10.148','回想起过道里听到的说明，又在电椅的照片旁补了一条记录。']);
    if(!done.includes('book.Adv10.221'))entries.push(['book.Adv10.221','对照过道里听到的升降记录，处刑台的调查记录也补全了。']);
  }
  const reached=new Set(done),events=caseEvents[chapter].events,beats=[];
  for(const entry of entries){
    const [line,text]=typeof entry==='string'?[null,entry]:entry;
    const key=typeof line==='number'?'book.'+track+'.'+line:line;
    if(key){
      if(reached.has(key) || !events[key].requires.every(k=>reached.has(k)))continue;
      reached.add(key);
    }
    beats.push({speaker:'',text,events:key?[key]:[]});
  }
  return beats.length?beats:[{speaker:'',text:'重新核对了先前的记录，现场没有新的变化。',events:[]}];
}
