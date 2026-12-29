import {caseEvents} from './manosaba-case-event-data.js';
import {publicTrialText} from './manosaba-trial-questions.js';
import {actorNames} from './manosaba-ai-protocol.js';

// A row names a published fact, not a command for the model. Native line
// numbers pick the exact deltas and prerequisites from the case index.
// Only facts disclosed together share a row. Never advance by floor count.
const routes={
  Act01_Chapter01:[
    ['05.332','雪莉认出桶里的是她拆散的弩枪零件。',/拆(?:散|开|解|下).{0,9}弩枪.{0,5}(?:零件|部件)|(?:桶里|这些|这堆).{0,12}(?:零件|部件).{0,5}(?:是|来自|属于|装在).{0,9}(?:弩枪|十字弓)|弩枪.{0,8}(?:拆散|拆开|拆解|拆下).{0,8}(?:零件|部件|桶里)/u],
  ],
  Act01_Chapter02:[
    ['01.903','汉娜放出当时误触屏幕录下的音频文件。',/误触.{0,12}录(?:下|音)|汉娜.{0,8}(?:放出|播放|交出).{0,10}(?:音频|录音)/u],
    ['02.638','雪莉更正死因，米莉亚死于胸口的刺伤。',/(?:死因|死于|致命伤).{0,14}胸(?:口|部).{0,5}刺伤|胸(?:口|部).{0,5}刺伤.{0,7}(?:死因|致命伤)/u],
    ['03.695','奈叶香说这把钥匙是她在惩罚室里捡到的。',/钥匙.{0,12}惩罚室.{0,8}(?:捡到|捡起|拾到|找到)|惩罚室.{0,8}(?:捡到|捡起|拾到|找到).{0,6}钥匙/u],
    ['13.1213','典狱长否认自己发过拷问秀的邀请文。',/典狱长.{0,6}否认.{0,12}(?:邀请|拷问秀)/u],
    ['13.1227','清除米莉亚手机的数据至少需要三十分钟。',/(?:清除|清空|删除|重置).{0,8}手机.{0,13}(?:30|三十)分钟|手机.{0,8}(?:清除|清空|删除|重置|出厂设置).{0,12}(?:30|三十)分钟/u],
    ['13.1239','小钥匙开的是收纳柜。',/(?:小钥匙|嘴里.{0,5}钥匙).{0,14}(?:收纳柜|储物柜)|(?:收纳柜|储物柜).{0,4}小钥匙/u],
    ['13.1252','惩罚室的钥匙一直由看守保管。',/惩罚室.{0,5}钥匙.{0,10}看守.{0,6}(?:保管|管理|负责)|看守.{0,5}(?:保管|管理).{0,8}惩罚室.{0,4}钥匙/u],
  ],
  Act01_Chapter03:[
    ['03.828','看守眼里装有摄像头，录像能核对火精之室上锁的时间。',/看守.{0,9}(?:眼|视角).{0,12}(?:摄像头|录像)|摄像头.{0,12}看守视角/u],
    ['04.628','典狱长把昨晚的监控画面打印出来了。',/(?:监控|录像|监视器).{0,15}(?:打印出来|打印了|印成照片)/u],
    ['07.937','玛格用红色颜料在人偶上做了标记。',/颜料.{0,9}人偶.{0,8}标记|人偶.{0,9}颜料.{0,10}(?:标记|实验|玛格)/u],
    ['07.948','石砖地面上的红痕来自玛格实验用的颜料。',/石砖.{0,19}(?:玛格|实验).{0,9}颜料|(?:玛格|实验).{0,9}颜料.{0,10}石砖/u],
  ],
  Act01_Chapter04:[
    ['03.788','梅露露给亚里沙的是强效安眠药。',/(?:给|交给).{0,4}亚里沙.{0,12}安眠药|安眠药.{0,9}(?:给了亚里沙|药性非常强烈)|跟我给亚里沙.{0,6}的药是一样/u],
    ['06.970','玛格拿出的铝制瓶盖有一部分熔化了。',/铝(?:制)?(?:瓶)?盖.{0,14}(?:熔|融)化|(?:熔|融)化.{0,9}铝(?:制)?(?:瓶)?盖/u],
  ],
  Act01_Chapter05:[
    ['02.892','地下那扇巨大的门就是处刑台的搬入口。',/地下.{0,14}处刑台.{0,4}(?:搬入|出入|通用|搬运)|处刑台.{0,4}(?:搬入|出入|搬运).{0,14}(?:大门|巨大的门)/u],
  ],
  Act02_Chapter01:[
    ['00.157','照片里希罗昏倒在梅露露身旁。',/希罗.{0,6}(?:昏倒|倒在|倒下|失去意识).{0,10}(?:梅露露|尸体|现场)|梅露露.{0,6}(?:身旁|旁边).{0,9}希罗.{0,4}昏倒/u],
    ['00.179','凶器就是刺穿梅露露胸口的那把剑。',/刺(?:穿|入|进|中).{0,9}梅露露.{0,6}(?:胸|心).{0,9}剑|剑.{0,6}(?:刺穿|插在|刺进|贯穿).{0,5}梅露露.{0,5}(?:胸|心)|凶器(?:就)?是.{0,5}仪礼剑/u],
    ['00.315','梅露露的眼球异变是药物所致，死因是胸部的刺伤。',/梅露露.{0,20}(?:死因|死于).{0,10}(?:胸部|心脏|胸口).{0,6}刺伤|剑刃上涂抹药物.{0,8}刺伤胸口/u],
    ['02.340','碎瓶里装着梅露露的蓝色安眠药。',/(?:碎瓶|蓝色|蓝色的药|碎片|梅露露).{0,14}安眠药|安眠药.{0,12}(?:蓝色|碎片|甜味)/u],
    ['05.404','发现尸体前，几人听到从牢房传来玻璃破碎的声音。',/(?:发现尸体前|牢房|众人|几人).{0,18}玻璃.{0,5}(?:碎|裂)/u],
    ['06.1163','蕾雅早在四十分钟前就听到了微弱的碎裂声。',/(?:40|四十)分钟.{0,18}(?:微弱|细微|玻璃|碎裂).{0,5}声/u],
    ['06.1298','希罗衣服里找到的手机属于梅露露，数据已被清空。',meruruPhone],
    ['06.1369','安安整理好了大家的不在场证明。',/整理好.{0,8}不在场证明|大家的?不在场证明.{0,8}整理好/u],
    ['06.1901','艾玛接到了梅露露的电话，听她说遭到希罗袭击。',/(?:接到|打来|梅露露).{0,12}(?:电话|通话).{0,16}(?:希罗|袭击)/u],
    ['07.429','艾玛补充，梅露露在电话里说她在医务室被希罗袭击。',/(?:通话|电话|梅露露).{0,13}医务室.{0,9}希罗.{0,5}袭击/u],
  ],
  Act02_Chapter02:[
    ['00.158','可可死于枪击，额头中弹。',/(?:死因|死于).{0,6}枪(?:击|杀)|额头.{0,5}中弹(?:身亡|死亡)/u],
    ['00.177','在现场找到了可可的手机。',/(?:找到|发现|捡到).{0,9}可可的手机/u],
    ['02.618','可可被枪击时的直播还有回放。',/直播.{0,8}(?:有|留下|保存|能看|播放).{0,4}回放|可可.{0,12}直播回放.{0,8}(?:拍到|能看)/u],
    ['02.649','直播背景拍到了淋浴房墙上诺亚的画。',/淋浴房.{0,14}(?:诺亚的画|涂鸦|墙上的画)|(?:直播|回放).{0,12}淋浴房.{0,6}画/u],
    ['03.299','艾玛在淋浴房里听见了枪声。',/(?:艾玛|淋浴房).{0,12}听(?:见|到).{0,4}枪声/u],
    ['03.311','淋浴房的垃圾滑槽已经坏了。',/垃圾滑槽.{0,9}(?:坏了|坏掉了|损坏|通往焚烧炉)/u],
    ['03.552','垃圾滑槽的盖子已经脱落。',/垃圾滑槽.{0,4}盖.{0,9}(?:脱落|掉了|不见了|不在上面)/u],
    ['03.743','焚烧炉室的门一直开着，地板上还有血迹。',/焚烧炉室.{0,12}(?:不上锁|开着|血迹|没锁)/u],
    ['03.758','炉里找到沾血的衣服。',/炉.{0,10}(?:血|血迹).{0,6}(?:衣服|衣物)|炉.{0,10}(?:衣服|衣物).{0,6}血/u],
    ['03.771','炉里留着一堆画过画的纸。',/炉.{0,14}(?:纸堆|堆纸|画.{0,6}纸)/u],
    ['03.782','炉里还有一根近十米长的绳子。',/炉.{0,15}(?:绳子|长绳|绳索)/u],
    ['08.1027','纸堆是诺亚从画室丢下去的。',/(?:纸堆|这[些叠]纸).{0,10}(?:诺亚|画室).{0,9}丢|诺亚.{0,10}丢掉.{0,6}纸/u],
  ],
  Act02_Chapter03:[
    ['00.265','安安的背部被铁栅栏贯穿，当场死亡。',/(?:背部|后背|背后).{0,12}贯穿.{0,10}(?:死亡|死因)|安安.{0,10}铁栅.{0,7}(?:刺死|贯穿)/u],
    ['00.286','几根铁栅栏在根部折断了。',/(?:铁栅|栅栏).{0,12}(?:折断|断裂|断了)/u],
    ['00.333','中庭中央有一座干涸的喷泉。',/中庭.{0,12}(?:干涸|干枯|枯竭|泥泞)/u],
    ['00.350','诺亚的画室位于二楼，阳台正对中庭。',/诺亚的画室.{0,16}阳台.{0,12}中庭|二楼.{0,6}诺亚的画室阳台/u],
    ['01.611','米莉亚拿出了她从二楼拍的照片。',/米莉亚.{0,12}拍.{0,8}照片|这就是那时拍的照片/u],
    ['03.484','汉娜晾在外面的衣服完全没湿。',/衣服.{0,8}(?:完全没湿|晾干了|是干的)/u],
    ['04.674','铁栅栏留下了被移动过的痕迹。',/(?:铁栅|栅栏).{0,10}(?:移动过|被挪动|扭曲)/u],
    ['04.724','安安的尸体下面压着一部手机。',/安安的尸体下.{0,12}手机|手机.{0,12}安安的尸体下/u],
    ['04.758','可可的尸体照片显示，两次发现尸体的位置很近。',/可可的尸体照片.{0,17}(?:位置|附近|很近)|安安坠落的位置.{0,16}可可尸体.{0,6}附近/u],
  ],
  Act02_Chapter04:[
    ['00.185','艾玛穿着戏服倒在电梯内，身上有两处刺伤。',/(?:艾玛|小艾).{0,16}电梯.{0,12}两处刺伤|电梯(?:里|内).{0,7}发现.{0,6}艾玛的尸体.{0,10}两处刺伤/u],
    ['00.195','艾玛被蕾雅的刺剑刺伤。',/(?:蕾雅|小蕾)的刺剑.{0,8}(?:刺伤|刺穿|贯穿)|凶器.{0,5}(?:蕾雅的)?刺剑/u],
    ['00.228','亚里沙记得，舞台礼服当时还在画室。',/(?:舞台服装|舞台服|礼服).{0,10}还在画室/u],
    ['00.261','蕾雅倒在电梯顶板上方，后脑有钝器打击的痕迹。',/(?:蕾雅|小蕾).{0,16}(?:顶板|顶部).{0,12}后脑/u],
    ['00.273','蕾雅戴着的王冠没有受过撞击。',/王冠.{0,9}(?:毫无|没有).{0,6}(?:伤痕|痕迹|撞击|打击)/u],
    ['00.352','汉娜在电梯前找到的人字梯沾有血迹。',/人字梯.{0,12}(?:血迹|血痕)|(?:血迹|沾血).{0,8}人字梯/u],
    ['00.464','电梯原本限载两人，返程却只能乘坐一个人。',/电梯.{0,24}(?:只能乘坐|只能坐|只能载|只能上去).{0,3}(?:一|1)个?人/u],
    ['01.439','电梯顶板上方的空间十分闷热。',/电梯顶(?:板|部).{0,12}(?:闷热|热气|高温)/u],
    ['01.450','雪莉在电梯顶上找到了艾玛的衣服。',/(?:顶板|顶上|发现|找到).{0,9}艾玛的衣服/u],
    ['01.460','顶板上流着淡红色的液体。',/(?:电梯顶|顶板|顶部).{0,12}红色.{0,4}液体|血液.{0,6}疑似血液的液体/u],
    ['01.470','艾玛带来的行李里还有她的人偶。',/艾玛.{0,8}(?:行李|带来|随身).{0,9}人偶/u],
    ['04.1207','电脑一直将电梯限制为两人。',/电脑.{0,10}电梯.{0,9}(?:限|两人)|电梯.{0,12}电脑.{0,8}(?:限|两人)/u],
    ['04.1230','地下的大门连接着处刑台保管库。',/(?:大门|那扇门).{0,12}(?:连接|通往|通向).{0,7}处刑台保管库/u],
  ],
  Act02_Chapter05:[
    ['05.825+834+843+853','希罗梳理了这一轮梅露露、可可、安安、蕾雅的四起案件。',/(?:梳理|回顾|整理|回想).{0,14}梅露露.{0,6}可可.{0,6}安安.{0,6}蕾雅.{0,6}(?:四|4)起/u],
    ['19.666+676+684+692+700+723','希罗被灌入另一轮的记忆，想起了过去五起案件和十三人的原罪。',/(?:灌入|涌入|恢复|想起).{0,12}记忆.{0,16}(?:五|5)起案件.{0,8}(?:十三|13)人.{0,3}原罪/u],
  ],
};

function node(chapter,[source,fact,match]){
  const [part,lines]=source.split('.');
  const keys=lines.split('+').map(n=>'book.Trial'+part+'.'+n);
  const label=keys.length===1 ? caseEvents[chapter].events[keys[0]].label
    .replace(/（v\d+）/gu,'').replace(/^移除.*、取得/u,'替换') : part==='05'?'收录四起案件':'收录五起案件和十三人的原罪';
  return {number:Number(part),fact,label,match,keys};
}
// A long qualifier between the owner and the missing data should not change
// the result. A denial or a second handset in that clause should.
function meruruPhone(line){
  if(/(?:没(?:有)?|未|不)(?:被|能|曾|经|完全|彻底|人为|给){0,4}(?:清空|清除|删除|恢复|属于)|另[一台部]|其他手机/u.test(line))return false;
  return /手机.{0,8}梅露露.{0,12}(?:清空|清除|出厂)|梅露露的手机.{0,14}(?:衣服|口袋|出厂|清空|清除)/u.test(line) ||
    /手机(?:确实|的确|原本)?(?:是|属于|就是)梅露露的?[，。](?:而且|但|可是|不过)?(?:里面的|其中的|机内的|手机里的)?(?:数据|资料|内容|记录)(?:已经|全都|全部|都|已|被|完全|彻底|人为|给){0,6}(?:清空|清除|删除)/u.test(line);
}
export const trialNodes=Object.fromEntries(Object.entries(routes).map(([chapter,rows])=>
  [chapter,rows.map(row=>node(chapter,row))]));

// An old save may have received only part of a bundle. Never lower a
// version, resurrect a removed page or mint v2 in place of a missing v1.
function pending(chapter,done,clues,entry){
  const events=caseEvents[chapter].events;
  if(chapter==='Act02_Chapter05' && (!done.includes('debate') ||
      entry.number===19 && !trialNodes[chapter][0].keys.every(key=>events[key].book.every(d=>clues[d.id]>0))))return [];
  return entry.keys.filter(key=>{
    const row=events[key];
    if(done.includes(key) || !row.requires.every(k=>done.includes(k)))return false;
    if(key==='book.Trial03.311' && chapter==='Act02_Chapter02' && clues['7-11'])return false;
    return row.book.every(d=>d.version===0 ? clues[d.id]>0 : (clues[d.id] || 0)===d.version-1);
  });
}

export function nextDisclosure(chapter,done,clues){
  return trialNodes[chapter]?.find(entry=>pending(chapter,done,clues,entry).length);
}

// Original dialogue occasionally points to a prop on screen or finishes a
// correction across two lines. Require that speaker and the public context,
// rather than inferring a whole revision from “this”, “a key” or “30 min”.
function nativeDisclosure(chapter,beat,clues){
  const {speaker,text,previous:p}=beat;
  const previous=publicTrialText(p);
  if(/[？?]|假如|如果|假设|听说|转述|猜测|梦中|也许|或许|复述/u.test(text))return;
  if(chapter==='Act01_Chapter02' && speaker==='典狱长'){
    if(text==='看来是招人误会了，但那张纸并不是我们写的。' ||
       /(?:邀请文|拷问秀的纸).{0,8}(?:并非|不是)(?:我们|我|本座)写的/u.test(text))return '13.1213';
    if(text==='这个……大概是监牢内收纳柜的钥匙吧。')return '13.1239';
    if(text.startsWith('米莉亚小姐的人身束缚，还有房门的上锁都是我们经手的。'))return '13.1252';
    if(p?.speaker===speaker && previous.startsWith('出于保护机密的角度，为了让手机恢复出厂设置以后无法恢复数据') &&
        /^最少也需要【?30分钟】?左右吧。$/u.test(text))return '13.1227';
  }
  if(/假如|如果|假设|听说|转述|猜测|梦中|也许|或许|复述/u.test(previous))return;
  if(chapter==='Act01_Chapter03'){
    if(speaker==='典狱长' && previous.includes('昨晚的监控录像') && text.includes('把画面打印出来了'))return '04.628';
    if(speaker==='黑部奈叶香' && previous.includes('石砖地面') && text.includes('玛格做实验时用的颜料'))return '07.948';
  }
  if(chapter==='Act02_Chapter01'){
    if(speaker==='佐伯米莉亚' && previous.includes('一声碎掉的') && text.startsWith('就像玻璃瓶被打碎的声音'))return '05.404';
    if(speaker==='莲见蕾雅' && text.includes('我在那时好像听到了一个微弱的【声音】') && clues['6-5'])return '06.1163';
    if(speaker==='樱羽艾玛' && text==='梅露露说，她【被希罗袭击了】……' && clues['6-7'])return '06.1901';
  }
  if(chapter==='Act02_Chapter02'){
    if(speaker==='樱羽艾玛' && previous.includes('听到了【轻微的破裂声】') &&
        text==='现在想一想，那可能就是你射杀可可的【枪声】。')return '03.299';
    if(speaker==='莲见蕾雅' && clues['7-5'] && previous.includes('案发当时也一样，应该谁都能进出') &&
        text==='而焚烧炉里还剩下这些东西……请大家逐一确认！')return ['03.758','03.771','03.782'];
  }
  if(chapter==='Act02_Chapter04'){
    if(speaker==='佐伯米莉亚'){
      if(previous.includes('小艾穿着的是舞台剧的服装') && text.includes('推定死亡时间'))return '00.185';
      if(previous.includes('小蕾的尸体是在电梯顶板') && text.includes('后脑勺有被硬物打击'))return '00.261';
      if(previous.includes('舞台服装的王冠') && text==='但并没有发现被用这个王冠殴打过的痕迹。')return '00.273';
    }
    if(speaker==='远野汉娜' && clues['9-5'] && text==='发现这东西的时候，上面已经沾有血迹了哦。')return '00.352';
    if(speaker==='橘雪莉' && previous.includes('只能一次上去一个人') && text==='返程的时候只能一个一个乘坐了。')return '00.464';
    if(speaker==='橘雪莉' && previous.includes('一定使用过那个空间') &&
        text==='在那里发现了艾玛的衣服和她带来的行李，还有血液……疑似血液的液体。')return ['01.439','01.450','01.460','01.470'];
    if(speaker==='橘雪莉' && text.startsWith('顺便说一下，案件发生时，只能乘坐2人的设定……并没有被动过手脚！'))return '04.1207';
  }
}

const uncertain=/[？?]|如果|假如|假设|也许|或许|据说|听说|传闻|打算|计划|想要|猜测|怀疑|幻觉|梦中|复述|转述|引用|请出示|请举证|能否|是否|不能证明|尚未|还没|并没|并非|不是|不曾|未曾|没能|未能|否认了?这|别把|不可能|打不开|无关|没(?:有)?(?:给|把|拿|找到|听|看|见|拆|捡|刺)|并未|并不|没法/u;
// Only discard a leading contrast when the next clause affirms a fact in
// its own right. Never search the discarded negative clause for an exhibit.
const contrast=/^(?:这|那)?(?:些|堆|个)?(?:并不是|不是|并非)[^，,。！？!?]{1,15}[，,。！!](?=而是|(?:桶里(?:的)?)?(?:这|那)(?:些|堆|个)?(?:就|才|确实)?是)/u;
const notAFact=/(?:吗|么)[。！…]*$|(?:没有|毫无).{0,3}关系|绝非|难道|似乎|不相干|(?:哪一?.?|什么)证[物据]|(?:把|将).{0,24}证[物据](?:拿出来|拿给|摆出来|出示)/u;
// Mie can write an unlabelled quotation following a visible description
// of the witness. A different speaker or a break in the exchange cancels it.
const otherNames=[...actorNames.values()].filter(s=>s!=='橘雪莉').map(s=>s.slice(-2));
function sherryExamining(beat){
  if(beat.speaker)return beat.speaker==='橘雪莉';
  let examining=false,identified=false;
  for(const line of beat.recentTestimony || []){
    const text=publicTrialText(line);
    if(!text || line.stageMode!=='审判庭' || line.reenact || line.speaker && line.speaker!=='橘雪莉' ||
        otherNames.some(name=>text.includes(name)) || /另一人|插话|接过话|打断|换人/u.test(text)){
      examining=identified=false;
      continue;
    }
    if(/^(?:橘)?雪莉(?:的|正|将|拿|看|接|盯|伸|低|抬|剧烈|凝视|仔细|摸|端详|注视|指)/u.test(text))examining=true;
    if(examining && /桶.{0,15}(?:零件|部件|构件)/u.test(text) && !uncertain.test(text))identified=true;
  }
  return identified;
}
function meruruTestimony(beat,line,clues){
  // In a direct exchange only the question may name the phone. Keep the
  // question and Ema's public answer together, without inferring a location.
  if(clues['6-7'] && !clues['6-8'] &&
      beat.speaker==='樱羽艾玛' && beat.previous?.speaker==='二阶堂希罗'){
    const question=publicTrialText(beat.previous).replace(/[？?]$/u,'');
    if(!uncertain.test(question) && /艾玛.{0,15}(?:听筒|电话|通话).{0,10}听(?:到|见)/u.test(question) &&
        /梅露露.{0,16}(?:说|告诉我)(?:她|自己)?(?:遭到|被|遭受了?)希罗(?:的)?袭击/u.test(line)){
      return '06.1901';
    }
  }
  // Only the same witness may carry the victim's name across the next
  // sentence. A switch of speaker or a missing first edition breaks it.
  if(clues['6-8']===1 && beat.speaker==='樱羽艾玛' && beat.previous?.speaker===beat.speaker){
    const previous=publicTrialText(beat.previous);
    if(!uncertain.test(previous) && !notAFact.test(previous) &&
        /^(?:…+)?(?:冰上)?梅露露(?:她)?(?:哭|在哭|说|一直|当时|打来|在电话|在听筒)/u.test(previous) &&
        /^…*她(?:说|告诉我)[，…]*(?:自己|她)?在医务室(?:里)?(?:被|遭到)希罗(?:的)?袭击/u.test(line))return '07.429';
  }
  // After the murder weapon is identified, a witness may summarize both
  // findings without repeating the victim's name. Neither finding alone
  // nor a mention of another victim identifies this exhibit.
  if(clues['6-2']){
    const eyes=/^[…。]*(?:(?:不错|没错|确实|是的)[。，！…]+)?(?:(?:冰上)?梅露露的|死者的|她的)?(?:眼球|眼睛)的?(?:异变|异常|变化|变色)(?:完全|确实|正)?(?:是|由)(?:某种)?药物(?:所致|造成的?|导致的?)[，。；,]/u;
    const cause=/^(?:而|但)?(?:死因|致死的(?:真正)?原因)[，,]?(?:正是|就是|是)(?:胸部|胸口|心脏)(?:遭受|受到|所受)?的?(?:这|那)?(?:一[道处])?刺伤[。！!…]*$/u;
    const finding=eyes.exec(line);
    if(finding && cause.test(line.slice(finding[0].length)))return '00.315';
  }
}
export function trialDisclosures({chapter,done,divergent},book,beat){
  if(divergent || !done.includes('open') || !trialNodes[chapter])return [];
  const text=publicTrialText(beat);
  if(!text)return [];
  const clues=book?.Clue || {};
  const native=[nativeDisclosure(chapter,{...beat,text},clues)].flat().filter(Boolean);
  // A witness can state a fact and then speculate about its consequences
  // (e.g. Act01_Chapter05 Trial02). Only consider the asserted part.
  const line=text.replace(/[【】\s]/gu,'').replace(contrast,'').split(/[，,](?:但是?|不过|可)似乎/u,1)[0];
  if(!native.length && (uncertain.test(line) || notAFact.test(line)))return [];
  if(!native.length && chapter==='Act02_Chapter01'){
    const fact=meruruTestimony(beat,line,clues);
    if(fact)native.push(fact);
  }
  // Block denials before both the witness-specific and ordinary fact
  // matches. "没认错" is an affirmation, not a denial of dismantling.
  if(chapter==='Act01_Chapter01' && /否认|不承认|谁说|没(?:有)?[^，。！？]{0,12}拆|(?:从|尚|并)?未.{0,10}拆|不曾|不会|不可能|不记得/u
      .test(line.replace(/^没认错[哦啊呀]?[，,。！!]/u,'')))return [];
  // After examining the submitted parts, Sherry may identify the weapon
  // first, then admit taking it apart without repeating "零件".
  if(chapter==='Act01_Chapter01' && done.includes('proof.Trial05.239') && sherryExamining(beat) &&
     !/能不能|要我|让我|别|可以|会把/u.test(line)){
    const weapon=/弩枪|十字[弓弩]|大弩/u.test(line);
    const recognized=weapon && /桶里|桶中|刚才出示|这堆|这些|这把|那把/u.test(line) &&
      (/我(?:自己)?(?:之前|先前|昨天|当时)?(?:亲手)?(?:把.{0,10})?拆[散开解下掉卸]/u.test(line) ||
       /拆[散开解下掉卸].{0,18}(?:正是|就是|是由|是)我/u.test(line));
    const discarded=(weapon || /扳机|击发机/u.test(line)) &&
      /我.{0,20}(?:拆[散开下解卸]|卸下).{0,10}(?:丢|扔|放|装|沉).{0,5}桶/u.test(line);
    // Once 1-1 is on the stand, explicitly identifying those same parts
    // in the bucket suffices even if she omits the name of the weapon.
    const parts=/桶[里中](?:装着|放着)?的?(?:就|确实|正)?是这(?:些|堆)被?我(?:亲手)?拆[散开解下掉卸]的(?:零件|部件)/u.test(line);
    if(recognized || discarded || parts)return pending(chapter,done,clues,trialNodes[chapter][0]);
  }
  const keys=[];
  for(const entry of trialNodes[chapter]){
    if(native.length ? !native.includes(entry.keys[0].slice('book.Trial'.length)) :
      !(typeof entry.match==='function'?entry.match(line):entry.match.test(line)))continue;
    keys.push(...pending(chapter,done,clues,entry));
  }
  return keys;
}
