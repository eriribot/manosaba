// Public names come from the zh-Hans WitchBook and the corresponding script cues.
// Image and audio descriptions are stage labels for the extracted files.
import {actors,framings,gestureVocabulary,panels,protocolSections,reactions,splitStyles,walks} from './manosaba-ai-protocol.js';
export {gestures,reenactments} from './manosaba-ai-direction-data.js';
export {actors};

export const scenes = {
  牢房:'1_1', 牢房铁门:'1_2', 地下过道:'2_1', 惩罚室过道:'3_1', 惩罚室过道深处:'3_2',
  玄关大厅:'4_1', 会客厅:'5_1', 会客厅另一视角:'5_2', 食堂:'6_1', 医务室:'7_1', 医务室白昼:'7_2',
  审判庭入口过道:'9_1', 宅邸过道:'9_2', '2F大厅':'10_1', 娱乐室:'11_1', 图书室:'12_1',
  审判庭:'13_1', 审判庭中央席:'14_1', 花田:'16_1', 湖:'17_1', 夜间湖畔:'17_2', 围墙:'18_1',
  监牢入口:'19_1', 夜间监牢入口:'19_2', 地下石廊:'20_1', 惩罚室:'21_1',
  招待所:'22_1', 夜间招待所:'22_2', 招待所火场:'22_3', 招待所火灾后:'22_4',
  地精之室:'23_1', 招待所客房:'23_2', 水精之室:'23_3', 水精之室暗门:'23_4', 火精之室:'23_5',
  夜间水精之室:'23_6', 夜间招待所客房:'23_7', 夜间水精之室暗门:'23_8', 仓库:'24_1', 仓库内侧:'24_2',
  地下研究室:'25_1', 地下研究室内侧:'25_2', 冷冻室:'26_1', 焚烧炉:'27_1', 中庭:'28_1', 夜间中庭:'28_2',
  诺亚的画室:'29_1', 昏暗的画室:'29_2', 淋浴房:'30_1', 淋浴房血迹:'30_2',
  电梯前厅:'31_1', 电梯开门:'31_2', 电梯轿厢:'31_3', 电梯关门:'31_4', 电梯井入口:'31_5',
  晴空:'32_1', 星空:'33_1', 暗红迷雾:'34_1',
};
// Read legacy floor text and use the map's directional labels without advertising obsolete names.
export const sceneAliases = {
  书房:'图书室',往花田方向:'花田',往湖方向:'湖',湖畔:'湖',湖边:'湖',
  大厅:'玄关大厅',一楼大厅:'玄关大厅',玄关:'玄关大厅',二楼大厅:'2F大厅',
  画室:'诺亚的画室',地下通道:'地下过道',走廊:'宅邸过道',洋馆走廊:'宅邸过道',
  地下走廊:'地下过道',牢房走廊:'地下过道',惩罚室走廊:'惩罚室过道',
  牢房的走廊:'地下过道',
  惩罚室分支走廊:'惩罚室过道',惩罚室岔道:'惩罚室过道',惩罚室外:'惩罚室过道',惩罚室门外:'惩罚室过道',
};
export const musicAliases = {
  广播:'典狱长广播', 典狱长:'典狱长广播', 对峙:'正面对峙', 质证:'证言交锋', 辩论:'审判',
  紧张:'剑拔弩张', 轻松:'热闹闲谈', 闲聊:'日常', 搜查:'现场搜查', 悬疑:'不安逼近',
  悲伤:'情绪决堤', 回忆:'遥远回忆', 温馨:'清晨相伴', 压抑:'阴森宅邸', 喜剧:'玩笑拌嘴',
  吐槽:'玩笑拌嘴', 热闹:'热闹闲谈', 危机:'骤见异状', 惨剧:'突发惨剧',
};
export const sfxAliases = {
  金属响:'敲击金属', 百叶窗:'敲击金属', 铁百叶:'敲击金属', 通风口:'敲击金属', 铁响:'敲击金属',
  脚步:'缓慢脚步', 脚步声:'缓慢脚步', 扑翅:'猫头鹰扑翅', 羽毛:'猫头鹰扑翅', 扇翅:'猫头鹰扑翅',
  鼓掌:'拍手', 开门:'推开木门', 关门:'关木门', 笑声:'少女笑声', 砸桌:'拍桌', 拍桌子:'拍桌',
  倒地:'身体倒地', 破碎:'玻璃碎裂', 玻璃破碎:'玻璃碎裂', 惊吓:'惊愕', 震惊:'惊愕',
  警报声:'警报', 叹气:'低落', 鸟叫:'猫头鹰叫',
};

export const music = {
  标题:'Bgm_36_1', 日常:'Bgm_28_1', 审判:'Bgm_7_1', 往事独白:'Bgm_1_1', 开庭入场:'Bgm_2_1',
  当面指认:'Bgm_3_1', 疑点交锋:'Bgm_4_1', 现场搜查:'Bgm_5_1', 阴森宅邸:'Bgm_6_1',
  证言回顾:'Bgm_8_1', 最后的反问:'Bgm_8_2', 少女的心事:'Bgm_9_1', 典狱长广播:'Bgm_10_1',
  热闹闲谈:'Bgm_11_1', 剑拔弩张:'Bgm_12_1', 心底低语:'Bgm_13_1', 魔女觉醒:'Bgm_14_1',
  证词追问:'Bgm_15_1', 记忆疑点:'Bgm_15_2', 骤见异状:'Bgm_16_1', 岛上探索:'Bgm_17_1',
  玩笑拌嘴:'Bgm_18_1', 清晨相伴:'Bgm_19_1', 突发惨剧:'Bgm_20_1', 牢房苏醒:'Bgm_21_1',
  禁区探查:'Bgm_22_1', 不安逼近:'Bgm_23_1', 私下查证:'Bgm_24_1', 摊牌:'Bgm_25_1',
  宅邸初探:'Bgm_26_1', 再查现场:'Bgm_26_2', 搜寻旧书:'Bgm_27_1', 读到异文:'Bgm_27_2',
  书页深处:'Bgm_27_3', 旧日誓约:'Bgm_29_1', 幕间转折:'Bgm_30_1', 宣告刑罚:'Bgm_31_1',
  遥远回忆:'Bgm_32_1', 正面对峙:'Bgm_33_1', 众人相聚:'Bgm_34_1', 局势逆转:'Bgm_34_2',
  监牢巡行:'Bgm_35_1', 证言交锋:'Bgm_37_1', 故友质问:'Bgm_37_2', 矛盾浮现:'Bgm_38_1',
  最后的矛盾:'Bgm_38_2', 信任与怀疑:'Bgm_39_1', 开庭前夜:'Bgm_39_2', 留信告白:'Bgm_40_1',
  追忆往事:'Bgm_41_1', 投票结果:'Bgm_42_1', 裁决异声:'Bgm_42_2', 动机揭示:'Bgm_43_1',
  情绪决堤:'Bgm_43_2', 谢幕余音:'Bgm_44_1', 证物出示:'Bgm_45_1', 新证据:'Bgm_45_2',
  终庭应答:'Bgm_46_1', 终庭前奏:'Bgm_47_1', 终庭开辩:'Bgm_48_1', 歧路独白:'Bgm_49_1',
  歧路变奏:'Bgm_49_2', 剧情插曲一:'Song_1', 剧情插曲二:'Song_2', 剧情插曲三:'Song_3', 剧情插曲四:'Song_4',
};
export const ambient = {
  鸟鸣:'Ambi_1_1', 淋浴水声:'Ambi_2_1', 手机铃响:'Ambi_3_1', 房屋燃烧:'Ambi_4_1',
  电梯运行:'Ambi_5_1', 火势升腾:'Ambi_6_1', 地震:'Ambi_7_1', 大雨:'Ambi_8_1',
  锁链垂落:'Ambi_10_1', 少女笑语:'Ambi_11_1', 白噪声:'Ambi_101_1', 烈火:'Ambi_102_1',
};

// Keys are the actual clip numbers. The index has deliberate gaps.
const scenarioSounds = {
  1:'惊醒',3:'监视器',4:'牢门落锁',5:'拖行',6:'摔倒',7:'上楼回声',8:'猫头鹰扑翅',9:'挥落',10:'撞击',
  11:'重重撞击',12:'切肉',13:'重物坠落',14:'猫头鹰叫',15:'喷雾',16:'苹果碎裂',17:'落地',
  18:'甩开手',19:'身体倒地',20:'餐盘碎裂',22:'推开木门',23:'高处坠落',24:'轻浪',25:'撞墙',
  26:'棋子落地',27:'击打',28:'相机快门',29:'消息提示',30:'火焰',31:'倒茶',32:'拍桌',33:'钟声',
  34:'报喜',35:'心跳',36:'齿轮回响',37:'打开物件',38:'枪响',39:'鸟落地',40:'道口警铃',
  41:'拉窗帘',42:'书放上桌',43:'翻书',45:'布料撕裂',46:'火焰爆响',47:'淋浴',49:'双人地下奔跑',
  50:'捶地',51:'独自地下奔跑',52:'手铐断裂',53:'斩击',54:'列车驶过',55:'草丛窸窣',56:'丝线掠过',
  57:'学校铃声',58:'走廊奔跑',59:'挖掘',60:'手机掉落',61:'推书架',62:'打开铁门',64:'仓库翻动',
  65:'重击地面',66:'触碰纸页',68:'电梯到达',70:'多人过道奔跑',71:'多人户外奔跑',72:'脚步远去',
  73:'脚步靠近',74:'杂响',75:'猛推开门',76:'推搡',77:'敲门',78:'远处脚步',79:'敲击金属',80:'鞭响',
  81:'人摔倒',82:'烹饪',83:'炖煮',84:'炸猪排',85:'拳击',86:'按开关',89:'刺入声',90:'连续刺入声',
  92:'机关触发',93:'爆炸',94:'摆动破风',95:'皮带响',96:'手机撞地',97:'缓慢脚步',98:'拉动扳杆',
  99:'电流',100:'电火花',101:'拉起',103:'按电话键',104:'挂电话',105:'列车接近',107:'打开柜门',
  108:'骨节响',109:'手柄落地',111:'写字',112:'放下托盘',113:'喷雾回响',114:'魔法少女提示音',
  115:'争抢',116:'接住身体',117:'拍脸',118:'书堆翻动',119:'打开牢门',120:'玻璃碎裂',121:'滴水',
  122:'挥剑破风',123:'击中木板',125:'拍手',126:'室内奔跑',127:'悬吊声',128:'螺丝松动',
  129:'室内上楼',130:'跑下楼梯',131:'雷鸣',133:'连续枪响',134:'按键',135:'揉纸',136:'挪动椅子',
  137:'猛开木门',140:'水桶翻倒',141:'擦地',142:'冒泡',143:'炉内翻找',144:'关木门',145:'跳入水中',
  146:'电梯蜂鸣',147:'轿厢移动',148:'冰块碎裂',149:'碎石落下',150:'巨石落下',151:'笔折断',
  152:'笔落地',153:'窒闷声',154:'直升机',156:'水中挣扎',157:'电梯开门',159:'金铁相击',160:'格挡声',
  161:'弹丸落下',162:'剧烈心跳',163:'门外脚步',164:'树木断裂',165:'缓开大门',167:'重击闷响',
  168:'沉重坠地',169:'熄灯',170:'血滴',171:'泼溅',173:'独自户外奔跑',175:'冰裂回响',
  176:'冰层崩解',177:'挣扎',178:'着地',179:'躺到床上',180:'迟来的撞击',181:'少女笑声',182:'气泡翻涌',
  183:'第二声鞭响',184:'第三声鞭响',185:'铁门碎裂',
};
export const sfx = Object.fromEntries(Object.entries(scenarioSounds).map(([id,name]) => [name,'Sfx_Scenario_'+id.padStart(3,'0')]));
Object.assign(sfx,{
  提示轻响:'Sfx_Common_001',再次提示:'Sfx_Common_002',决定:'Sfx_Common_003',命中提示:'Sfx_Common_004',
  切换:'Sfx_Common_005',惊愕:'Sfx_Common_006',低落:'Sfx_Common_007',
  警报:'Sfx_System_Alert_001',取消:'Sfx_System_Cancel_001',选项确认:'Sfx_System_Choice_001',
  选项提示甲:'Sfx_System_Choice_002a',选项提示乙:'Sfx_System_Choice_002b',选项提示丙:'Sfx_System_Choice_002c',
  选择回应乙:'Sfx_System_Choice_003b',选择回应丙:'Sfx_System_Choice_003c',合上图鉴:'Sfx_System_CloseBook_001',
  关闭菜单:'Sfx_System_Close_001',处刑按钮:'Sfx_System_ExecuteButton_001',处刑按钮确认:'Sfx_System_ExecuteButton_002',
  读档:'Sfx_System_LoadData_001',菜单移动:'Sfx_System_Move_001',获得物品:'Sfx_System_ObtainItem_001a',
  获得物品变调:'Sfx_System_ObtainItem_001b',翻开图鉴:'Sfx_System_OpenBook_001',打开菜单:'Sfx_System_Open_001',
  存档:'Sfx_System_SaveData_001',连续存档:'Sfx_System_SaveData_001_2x',开始游戏:'Sfx_System_StartGame_001',
  提交:'Sfx_System_Submit_001',提交回应:'Sfx_System_Submit_003a',切换页签:'Sfx_System_Tab_001a',页签回应:'Sfx_System_Tab_001b',
});

// The bare family name selects its first frame. Only the listed variants can be selected.
function plates(groups) {
  const table = {}, guide = [];
  for (const [label,id,first=1,last=first,skip] of groups) {
    table[label] = id+'_'+first;
    for (let i=first+1;i<=last;i++) if (i!==skip) table[label+'·'+i] = id+'_'+i;
    const others = Array.from({length:last-first},(_,i)=>i+first+1).filter(i=>i!==skip);
    guide.push(label+(others.length?'（'+(others.length>2 && !skip ? others[0]+'～'+last : others.join('、'))+'）':''));
  }
  return {table,guide};
}
const stills = plates([
  ['铁栏下的蝴蝶',1],['蝶群与地面',2],['赤光中的剪影',10,1,5],['艾玛的羽翼',20,1,2],
  ['雪中梅露露',30],['花田飞行',40],['火光与彩窗',50,1,4],['可可直播特写',80],
  ['玛格的占卜',100],['诺亚的蝶画',110],['奈叶香的对峙',120],['亚里沙的关切',130],
  ['教室黑板',140,1,4],['隔间的记忆',150,1,2],['地上的少女',160],['雪光中的拥抱',170],
  ['烛光少女',180],['玩偶环绕',190],['荧幕的记忆',200,1,5],['暗处的注视',210],
  ['道口红灯',220,1,2],['雪中人影',230],['画布之间',240],['并肩而坐',250],['窗边的画室',260],
  ['红蝶纷飞',270,1,2],['蝶群中的身影',280],['玩偶与椅子',290,1,2],['窗边暗影',300],
  ['黑色荆棘',310],['破碎的白光',320],['石径上的花瓣',330],['湖畔夜色',340,1,2],
  ['斜照的窗光',350],['夕照中的回望',360,1,2],['紫光中的书',370,1,2],['两人的拥抱',380],
  ['黄昏屋顶',400,1,3],['天使像',410,1,4],['玩偶剧场',420,0,4],['舞台上的玩偶',421,1,9],
  ['烈日之下',430,1,3],['紫色圆盘',440,0,12],['白色巨像',450,1,5],['黑衣人偶',451,1,7],
  ['水球倒影',460,1,11],['沙漏与落石',470,1,10],['白光中的身影',480,1,5],
  ['铁栏内的少女',490],['典狱长特写',500],['摊开的魔女古书',510],['破窗特写',520],
  ['绳圈下的阴影',530],['交错的红线',540],['电光中的身影',550,1,2],['纠缠的锁链',560],
  ['红色舞台',570,0,15],['艾玛与手机',580,1,3],['希罗与手机',590,1,4],['金色大厅',690],
  ['审判庭与红蝶',700,1,6,5],
]);
const diagrams = plates([
  ['证言时间表','1_7',1,2],['长杆示意图','1_13',1,4],['房间平面图','5_3',1,3],
  ['现场站位图','6_9',1,6],['电梯剖面图','9_6',1,4],
]);
export const cg = stills.table, tricks = diagrams.table;
export const expressions = {平静:'Default',高兴:'Smile',生气:'Angry',沉思:'Pensive',惊讶:'Surprised',害怕:'Fearful',哭泣:'Cry',脸红:'Flushed'};
export const stands = {左:30,中:50,右:70}, distances = {近:1.3,中:1,远:.8};
export const motions = {点头:'EmoteNod',跳:'EmoteJump',摇晃:'EmoteShake',连跳:'EmoteJumpDouble',跌倒:'EmoteFall'};
export const lenses = {全景:-.12,中景:0,近景:.14,特写:.28,复位:0};
export const objections = {Ema:'Ema',Hiro:'Hiro',魔女希罗:'CreatureHiro'};
const keys = Object.keys;
export const aiFloorVocabulary = {
  scenes:keys(scenes),music:['无',...keys(music)],ambient:['无',...keys(ambient)],sfx:keys(sfx),
  cg:['无',...keys(cg)],cgGuide:stills.guide,tricks:['无',...keys(tricks)],trickGuide:diagrams.guide,
  expressions:keys(expressions),motions:keys(motions),stands:keys(stands),actors:keys(actors),gestures:gestureVocabulary,walks,panels,framings,reactions,splitStyles,
};
export const aiFloorGuide = protocolSections(aiFloorVocabulary).map(([,content])=>content).join('\n');

// Possible locations for the deputy, not automatic transitions. A room in
// dialogue, a plan or a memory is not an entrance.
function mappedLocation(text){
  for(const clause of text.split(/[。！？；]/u)){
    if(reportedMovement.test(clause) || /路过|途经|望向|看向|昨天|想去|(?:并未|没有|不能|还没)[^，,]{0,8}(?:走|进|跨|回|到|抵达)/u.test(clause))continue;
    const establishing=interiorShot(clause.trim());
    if(establishing)return establishing;
    if(/(?:退回|来到|走到|抵达|摸到).{0,12}惩罚室(?:的)?门(?:口|外|前)/u.test(clause))return '惩罚室过道';
    if(/(?:走回|返回|来到|回到|下到)地下.{0,6}(?:层|区|过道)|地下.{0,6}过道(?:里|内|依旧)|(?:站在|走到|停在).{0,12}牢房.{0,8}门前|对面.{0,8}牢房.{0,15}房门/u.test(clause))return '地下过道';
    if(/(?:来到|回到|走进|跨进).{0,10}(?:单间|牢房)(?!门|外)|(?:号|单人|双人)牢房[里内]/u.test(clause))return '牢房';
    if(/庭院.{0,5}(?:展开|映入眼帘)/u.test(clause))return '中庭';
    if(/偏廊(?:里|内|空无一人)|(?:走进|回到|拐进).{0,5}偏廊/u.test(clause))return '宅邸过道';
  }
}
export function sceneOptions(line) {
  if(/^\s*(?:\*|（|\(|「|“|『)/u.test(line))return [];
  const options=new Set();
  const add=name=>{if(Object.hasOwn(scenes,name) && !name.startsWith('审判庭'))options.add(name);};
  const text=line.replace(/“[^”]*”|「[^」]*」|『[^』]*』|"[^"]*"|\*[^*]*\*/gu,'');
  const entered=mappedLocation(text) || arrivalRoom(text);
  if(entered)return [entered];
  for(const clause of text.split(/[。！？；]/u)){
    if(reportedMovement.test(clause) || negatedMovement.test(clause) || /提议|路过|途经|还在.{0,8}休养|那会儿|早些时候|前[几两三一\d]+天/u.test(clause))continue;
    if(/监房区的电子门锁|门.{0,4}推开之前/u.test(clause))continue;
    if(/庭院.{0,5}(?:展开|眼前|映入)/u.test(clause)){add('中庭');continue;}
    if(/门外|望向|门口|走廊外/u.test(clause) && !/走出|站在|来到|抵达|开门/u.test(clause))continue;
    if(/地下.{0,5}(?:监房区|过道|走廊)|牢房门前|牢房外/u.test(clause))add('地下过道');
    if(/庭院/u.test(clause))add('中庭');
    if(/单间|监房内/u.test(clause))add('牢房');
    for(const name of Object.keys(scenes))if(clause.includes(name) && !clause.includes('走出'+name))add(name);
    for(const [alias,name] of Object.entries(sceneAliases))if(clause.includes(alias))add(name);
  }
  return [...options];
}

// Only an unambiguous arrival or location heading locks in a cut. Other
// mentions remain optional, including rooms glimpsed from the corridor.
export function sceneCut(line,rooms=sceneOptions(line)){
  if(rooms.length!==1)return;
  const room=rooms[0];
  if(mappedLocation(line)===room || arrivalRoom(line)===room || entranceRoom(line)===room)return room;
  const lead=line.split(/[。！？；]/u)[0];
  if(reportedMovement.test(lead) || /望向|门外传来|看向|隔着|路过|途经|(?:没有|并未|还没|没能|不能|不想).{0,10}(?:回|去|进)/u.test(lead))return;
  if(lead.startsWith(room+'里') || lead.startsWith(room+'内') ||
     /^(?:[一二三四五六七八九十\dF楼层东南西北侧方向角的]+)(?:食堂|会客厅|图书室|娱乐室|医务室)[里内]/u.test(lead) ||
     /(?:下到|登上|推开).{0,10}(?:图书室|食堂|娱乐室|会客厅|医务室)(?:的大?门|时)|(?:登上|下到).{0,10}楼。.{0,8}(?:图书室|娱乐室|食堂)的.{0,5}门/u.test(line))return room;
}

export function streamStyle(line){
  if(reportedMovement.test(line) || /还没|没有|并未|尚未|不再|明天|如果/u.test(line))return;
  if(/直播结束|(?:关闭|关掉|结束)(?:了)?直播|下播了/u.test(line))return '默认';
  if(/打开(?:了)?直播(?!回放|录像)|直播开始|开始直播|开播了/u.test(line))return '直播';
}

// Both the model shortlist and local playback use this exact recognition rule.
const dailyRoomNames=[...new Set([...Object.keys(scenes),...Object.keys(sceneAliases)])]
  .filter(n=>!['审判庭','审判庭中央席','晴空','星空','暗红迷雾'].includes(n))
  .sort((a,b)=>b.length-a.length);
const dailyRoomPatterns=dailyRoomNames
  .map(n=>n.replace(/[.*+?^${}()|[\]\\]/g,'\\$&'));
const arrivalRoomPattern=new RegExp('(?:走进|踏进|踏入|步入|迈进|迈入|来到|抵达|回到|推门进入|推开[^，。！？；\\n]{0,8}进入|转入|拐进|进到|进入)[^，。！？；\\n]{0,12}('+dailyRoomPatterns.join('|')+')','u');
const reportedMovement=/(?:明天|明日|打算|准备|计划|提议|建议|假如|如果|要是|听说|据说|听人说|想起|记得|回忆|想象|梦见|梦里|梦中|照片(?:里|中|上)|(?:视频|录像|回放|画面|影片|屏幕)(?:里|中|上|显示))/u;
const negatedMovement=/(?:想要|想去|想回|决定|还没|没有|并未|尚未|不曾|没能|不能|别去|不要去|不肯|不敢|能否|才会|就会|将会)[^，、]{0,12}$/u;
function interiorShot(text){
  if(reportedMovement.test(text) || /昨晚|昨天|还没|并未|尚未|没有/u.test(text))return;
  if(/^(?:地下走廊|地下过道|牢房走廊)的(?:电子)?门锁.{0,22}(?:落栓|开锁|解锁|弹开|咔哒)/u.test(text))return '地下过道';
  const interior=/^(?:[一二三四五六七八九十\d]+[层楼])?(会客厅|食堂|图书室|娱乐室|医务室)的(?:高窗|落地窗|窗帘|壁炉|吊灯|地板)(?:上|下|旁|边|透|映|洒|发|传|正|被|亮|响)/u.exec(text);
  if(interior)return interior[1];
}
export function entranceRoom(text){
  const room=interiorShot(text);
  if(room)return room;
  const heading=/^(?:散庭后[，、])?(会客厅|食堂|图书室|娱乐室|牢房|地下过道)(?:里|内|门口|，|。)/u.exec(text);
  if(heading)return heading[1];
  if(text.startsWith('食堂的') && /从(?:自己|她|他)?的?餐盘|在餐桌前|从隔壁桌/u.test(text))return '食堂';
}
export function arrivalRoom(text){
  // Only narrated motion changes the stage. Mask quoted speech before splitting
  // punctuation so a second clause inside a quotation cannot become an arrival.
  const narration=text.replace(/“[^”]*(?:”|$)|「[^」]*(?:」|$)|『[^』]*(?:』|$)|"[^"]*(?:"|$)/gu,' ')
    .replace(/地下(?:一|1)层的?(?:石砌)?(?:过道|走廊)/gu,'地下过道');
  let destination;
  for(const sentence of narration.split(/[。！？；\n]/u)){
    let reported=false;
    for(const clause of sentence.split(/[，,]/u)){
      if(/^(?:此刻|这时|眼下|现在|随后|这一次)/u.test(clause))reported=false;
      const match=arrivalRoomPattern.exec(clause);
      const prefix=match?clause.slice(0,match.index):clause;
      if(reportedMovement.test(prefix))reported=true;
      if(!match || reported || negatedMovement.test(prefix))continue;
      const suffix=clause.slice(match.index+match[0].length);
      if(/^(?:的)?(?:照片|录像|视频|画面|影片|梦境|回忆|计划|传闻)/u.test(suffix))continue;
      // The verb may be far from the room. Its greedy gap can consume a
      // qualifier, leaving only the generic "走廊" in the capture.
      const room=dailyRoomNames.find(n=>match[0].endsWith(n)) || match[1];
      destination=sceneAliases[room] ?? room;
    }
  }
  return destination;
}

// A person looking down a corridor remains in the room. Only staged
// narration (never dialogue or a planned visit) can suggest a cast change.
export function visitShot(text){
  const line=text.trim().split(/[。！？；]/u)[0];
  if(!line || reportedMovement.test(line) || /假设|曾经|昨晚|昨天|还没|并未|不曾|广播|电话|画外|录音|屏幕|照片|传闻|^[*“「（]/u.test(line))return;
  const pair=/^([\u4e00-\u9fff]{2,6}?)(?:与|和|、)([\u4e00-\u9fff]{2,6}?)(?:一前一后|并肩|一起|先后|同时)?(?:走到|来到|走进|走了进来|出现在|站在|推门)/u.exec(line);
  if(pair && Object.hasOwn(actors,pair[1]) && Object.hasOwn(actors,pair[2]) && pair[1]!==pair[2])return {pair:pair.slice(1)};
  if(/^(?:两人|二人|她们)(?:的)?(?:脚步声|身影)?.{0,30}(?:渐渐远去|消失在|离开了|已经走远)|^.{0,10}(?:目送|望着)她们(?:离开|走远)/u.test(line) &&
      !/没有(?:离开|消失|走远)|并没有|还在|尚未/u.test(line))return {departed:true};
  const solo=/^([\u4e00-\u9fff]{2,6}?)(?:独自|一个人)(?:站|坐|等|留|靠|守|在)/u.exec(line)?.[1];
  if(solo && Object.hasOwn(actors,solo))return {solo};
}
