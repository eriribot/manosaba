// Checked fine facial expressions mined from the 441 original scenarios and verified against
// resource/manosaba-characters.json (zero unknown layer keys, single eye + single mouth active).
export const fineFaces = Object.freeze({
  Ema: Object.freeze({
    微笑:{keys:'Default,Angle01/Head01/Facial01/Eyes01>Eyes01_Normal_Open01,Angle01/Head01/Facial01/Mouth01>Mouth01_Smile_Open',angle:1},
    认真:{keys:'Default,Angle01/Head01/Facial01/Eyes01>Eyes01_Normal_Open02,Angle01/Head01/Facial01/Mouth01>Mouth01_Determined_Closed',angle:1},
    紧张:{keys:'Default,Angle01/Head01/Facial01/Eyes01>Eyes01_Normal_Open02,Angle01/Head01/Facial01/Mouth01>Mouth01_Nervous_Closed',angle:1},
    慌张:{keys:'Default,Angle01/Head01/Facial01/Eyes01>Eyes01_Surprised_Open01,Angle01/Head01/Facial01/Mouth01>Mouth01_Confused_Open',angle:1},
    坚定:{keys:'Determined2',angle:2},
    怒斥:{keys:'Determined2,Angle01/Head02/Facial02/Mouth02>Mouth02_Angry_Open',angle:2},
    无光:{keys:'Default,Angle01/Head01/Facial01/Eyes01>Eyes01_Normal_Lifeless01,Angle01/Head01/Facial01/Mouth01>Mouth01_Neutral_Closed',angle:1},
    尖叫:{keys:'Default,Angle01/Head01/Facial01/Eyes01>Eyes01_Scream_Closed01,Angle01/Head01/Facial01/Mouth01>Mouth01_Scream_Open',angle:1},
    闭眼:{keys:'Default,Angle01/Head01/Facial01/Eyes01>Eyes01_Normal_Closed01,Angle01/Head01/Facial01/Mouth01>Mouth01_Normal_Closed',angle:1},
  }),
  Hiro: Object.freeze({
    微笑:{keys:'Normal1,Eyes1_Normal_Open1,Mouth1_Smile_Open1',angle:1},
    坚定:{keys:'Normal1,Eyes1_Normal_Open1,Mouth1_Determined_Open2',angle:1},
    严肃:{keys:'Normal1,Eyes1_Serious_Open1,Mouth1_Angry_Closed1',angle:1},
    怒斥:{keys:'Normal1,Eyes1_Angry_Open1,Mouth1_Determined_Open2',angle:1},
    痛苦:{keys:'Normal1,Eyes1_Painful_Open1,Mouth1_Cry_Closed1',angle:1},
    闭眼:{keys:'Normal1,Eyes1_Normal_Closed1,Mouth1_Angry_Closed1',angle:1},
    侧身坚定:{keys:'Normal2,Eyes2_Normal_Open1,Mouth2_Determined_Open2',angle:2},
    侧身严肃:{keys:'Normal2,Eyes2_Serious_Open1,Mouth2_Angry_Closed1',angle:2},
  }),
  Leia: Object.freeze({
    微笑:{keys:'Default,Angle01/Facial/Eyes>Eyes_Smile_Open,Angle01/Facial/Mouth>Mouth_Smile_Open01',angle:1},
    冷笑:{keys:'Smile1,Angle01/Facial/Eyes>Eyes_Angry_Open02,Angle01/Facial/Mouth>Mouth_Smile_Open01',angle:1},
    狂笑:{keys:'Smile1,Angle01/Facial/Eyes>Eyes_Smile_Closed,Angle01/Facial/Mouth>Mouth_Smile_Open01',angle:1},
    怒斥:{keys:'Angry1,Angle01/Facial/Eyes>Eyes_Angry_Open02,Angle01/Facial/Mouth>Mouth_Yell_Open01',angle:1},
    困扰:{keys:'Default,Angle01/Facial/Eyes>Eyes_Uncomfortable_Open01,Angle01/Facial/Mouth>Mouth_Pensive_Closed',angle:1},
    阴沉:{keys:'Default,Angle01/Facial/Eyes>Eyes_Downcast_Open,Angle01/Facial/Mouth>Mouth_Normal_Closed',angle:1},
    闭眼:{keys:'Default,Angle01/Facial/Eyes>Eyes_Normal_Closed02,Angle01/Facial/Mouth>Mouth_Smile_Middle',angle:1},
  }),
  Coco: Object.freeze({
    微笑:{keys:'Default,Angle01/Facial/Eyes>Eyes_Smile_Open01,Angle01/Facial/Mouth>Mouth_Smile_Open',angle:1},
    得意:{keys:'Default,Angle01/Facial/Eyes>Eyes_Angry_Middle,Angle01/Facial/Mouth>Mouth_Smile_Open',angle:1},
    嫌弃:{keys:'Default,Angle01/Facial/Eyes>Eyes_Gross_Open,Angle01/Facial/Mouth>Mouth_Gross_Open',angle:1},
    滑稽:{keys:'Default,Angle01/Facial/Eyes>Eyes_Comical_Open,Angle01/Facial/Mouth>Mouth_Comical_Closed',angle:1},
    怒斥:{keys:'Angry1,Angle01/Facial/Eyes>Eyes_Angry_Open,Angle01/Facial/Mouth>Mouth_Angry_Open02',angle:1},
    困扰:{keys:'Default,Angle01/Facial/Eyes>Eyes_Uncomfortable_Open02,Angle01/Facial/Mouth>Mouth_Pensive_Open',angle:1},
    闭眼:{keys:'Default,Angle01/Facial/Eyes>Eyes_Normal_Closed,Angle01/Facial/Mouth>Mouth_Neutral_Closed',angle:1},
  }),
  Alisa: Object.freeze({
    微笑:{keys:'Default,Angle01/Facial/Eyes>Eyes_Smile_Open,Angle01/Facial/Mouth>Mouth_Smile_Closed',angle:1},
    严肃:{keys:'Default,Angle01/Facial/Eyes>Eyes_Serious_Open,Angle01/Facial/Mouth>Mouth_Angry_Closed01',angle:1},
    怒斥:{keys:'Angry1,Angle01/Facial/Eyes>Eyes_Angry_Open02,Angle01/Facial/Mouth>Mouth_Angry_Open03',angle:1},
    失望:{keys:'Default,Angle01/Facial/Eyes>Eyes_Disappointed_Open,Angle01/Facial/Mouth>Mouth_Pensive_Closed',angle:1},
    困扰:{keys:'Default,Angle01/Facial/Eyes>Eyes_Uncomfortable_Open01,Angle01/Facial/Mouth>Mouth_Angry_Closed02',angle:1},
    闭眼:{keys:'Default,Angle01/Facial/Eyes>Eyes_Normal_Closed,Angle01/Facial/Mouth>Mouth_Normal_Closed',angle:1},
  }),
  Sherry: Object.freeze({
    微笑:{keys:'Default,Angle01/Facial/Eyes>Eyes_Normal_Open04,Angle01/Facial/Mouth>Mouth_Normal_Open',angle:1},
    星星眼:{keys:'Default,Angle01/Facial/Eyes>Eyes_Sparkle_Open01,Angle01/Facial/Mouth>Mouth_Normal_Open',angle:1},
    眨眼:{keys:'Default,Angle01/Facial/Eyes>Eyes_Wink_Open01,Angle01/Facial/Mouth>Mouth_Normal_Open',angle:1},
    馋嘴:{keys:'Default,Angle01/Facial/Eyes>Eyes_Smile_Closed01,Angle01/Facial/Mouth>Mouth_Yum_Closed',angle:1},
    困惑:{keys:'Default,Angle01/Facial/Eyes>Eyes_Surprised_Open01,Angle01/Facial/Mouth>Mouth_Confused_Open',angle:1},
    怒斥:{keys:'Angry1,Angle01/Facial/Eyes>Eyes_Angry_Open02,Angle01/Facial/Mouth>Mouth_Neutral_Open',angle:1},
    闭眼:{keys:'Default,Angle01/Facial/Eyes>Eyes_Normal_Closed01,Angle01/Facial/Mouth>Mouth_Normal_Closed',angle:1},
  }),
  Noah: Object.freeze({
    微笑:{keys:'Default,Angle01/Facial/Eyes>Eyes_Normal_Open02,Angle01/Facial/Mouth>Mouth_Smile_Open01',angle:1},
    困惑:{keys:'Default,Angle01/Facial/Eyes>Eyes_Pensive_Open,Angle01/Facial/Mouth>Mouth_Confused_Open',angle:1},
    困扰:{keys:'Default,Angle01/Facial/Eyes>Eyes_Uncomfortable_Open,Angle01/Facial/Mouth>Mouth_Uncomfortable_Open',angle:1},
    怒斥:{keys:'Angry1,Angle01/Facial/Eyes>Eyes_Angry_Open,Angle01/Facial/Mouth>Mouth_Angry_Open',angle:1},
    闭眼:{keys:'Default,Angle01/Facial/Eyes>Eyes_Smile_Closed01,Angle01/Facial/Mouth>Mouth_Smile_Closed',angle:1},
  }),
  Miria: Object.freeze({
    微笑:{keys:'Default,Angle01/Facial/Eyes>Eyes_Normal_Open04,Angle01/Facial/Mouth>Mouth_Smile_Open02',angle:1},
    瞪视:{keys:'Default,Angle01/Facial/Eyes>Eyes_Glare_Open04,Angle01/Facial/Mouth>Mouth_Pensive_Closed',angle:1},
    坚定:{keys:'Default,Angle01/Facial/Eyes>Eyes_Determined_Closed,Angle01/Facial/Mouth>Mouth_Determined_Close',angle:1},
    失神:{keys:'Default,Angle01/Facial/Eyes>Eyes_Surprised_Lifeless01,Angle01/Facial/Mouth>Mouth_Pensive_Open',angle:1},
    尖叫:{keys:'Default,Angle01/Facial/Eyes>Eyes_Fearful_Open,Angle01/Facial/Mouth>Mouth_Scream_Open',angle:1},
    困扰:{keys:'Default,Angle01/Facial/Eyes>Eyes_Uncomfortable_Open,Angle01/Facial/Mouth>Mouth_Confused_Open',angle:1},
    闭眼:{keys:'Default,Angle01/Facial/Eyes>Eyes_Pensive_Closed,Angle01/Facial/Mouth>Mouth_Pensive_Closed',angle:1},
  }),
  Nanoka: Object.freeze({
    微笑:{keys:'Normal1,Angle01/Head/Head01/Eyes01>Eyes01_Normal_Open03,Angle01/Head/Head01/Mouth01>Mouth01_Smile_Closed01',angle:1},
    暴怒:{keys:'Angry1,Angle01/Head/Head01/Eyes01>Eyes01_Rage_Open01,Angle01/Head/Head01/Mouth01>Mouth01_Angry_Open01',angle:1},
    含泪:{keys:'Default,Angle01/Head/Head01/Eyes01>Eyes01_Tearful_Open01,Angle01/Head/Head01/Mouth01>Mouth01_Pensive_Closed01',angle:1},
    困惑:{keys:'Default,Angle01/Head/Head01/Eyes01>Eyes01_Confused_Open01,Angle01/Head/Head01/Mouth01>Mouth01_Normal_Closed01',angle:1},
    困扰:{keys:'Default,Angle01/Head/Head01/Eyes01>Eyes01_Uncomfortable_Open01,Angle01/Head/Head01/Mouth01>Mouth01_Pensive_Closed01',angle:1},
    闭眼:{keys:'Default,Angle01/Head/Head01/Eyes01>Eyes01_Normal_Closed01,Angle01/Head/Head01/Mouth01>Mouth01_Normal_Closed01',angle:1},
  }),
  Hanna: Object.freeze({
    微笑:{keys:'Default,Angle01/Head01/Facial01/Eyes01>Eyes01_Normal_Open,Angle01/Head01/Facial01/Mouth01>Mouth01_Smile_Open',angle:1},
    委屈:{keys:'Default,Angle01/Head01/Facial01/Eyes01>Eyes01_Angry_Closed,Angle01/Head01/Facial01/Mouth01>Mouth01_Cry_Open',angle:1},
    慌张:{keys:'Default,Angle01/Head01/Facial01/Eyes01>Eyes01_Pensive_Open,Angle01/Head01/Facial01/Mouth01>Mouth01_Surprised_Open',angle:1},
    怒斥:{keys:'Angry1,Angle01/Head01/Facial01/Eyes01>Eyes01_Angry_Open,Angle01/Head01/Facial01/Mouth01>Mouth01_Angry_Open02',angle:1},
    闭眼:{keys:'Default,Angle01/Head01/Facial01/Eyes01>Eyes01_Pensive_Closed,Angle01/Head01/Facial01/Mouth01>Mouth01_Neutral_Closed',angle:1},
  }),
  Margo: Object.freeze({
    微笑:{keys:'Default,Angle01/Facial/Eyes>Eyes_Smile_Open,Angle01/Facial/Mouth>Mouth_Smile_Open',angle:1},
    似笑非笑:{keys:'Default,Angle01/Facial/Eyes>Eyes_Smile_Middle,Angle01/Facial/Mouth>Mouth_Smile_Open',angle:1},
    冷眼:{keys:'Default,Angle01/Facial/Eyes>Eyes_Angry_Middle,Angle01/Facial/Mouth>Mouth_Neutral_Open',angle:1},
    困扰:{keys:'Default,Angle01/Facial/Eyes>Eyes_Uncomfortable_Open02,Angle01/Facial/Mouth>Mouth_Pensive_Closed',angle:1},
    闭眼:{keys:'Default,Angle01/Facial/Eyes>Eyes_Normal_Closed,Angle01/Facial/Mouth>Mouth_Neutral_Open',angle:1},
  }),
  Meruru: Object.freeze({
    微笑:{keys:'Normal1,Angle01/Head/Head01/Eyes01>Eyes01_Normal_Open02,Angle01/Head/Head01/Mouth01>Mouth01_Smile_Closed01',angle:1},
    低落:{keys:'Normal1,Angle01/Head/Head01/Eyes01>Eyes01_Downcast_Open01,Angle01/Head/Head01/Mouth01>Mouth01_Pensive_Closed01',angle:1},
    困扰:{keys:'Normal1,Angle01/Head/Head01/Eyes01>Eyes01_Uncomfortable_Open01,Angle01/Head/Head01/Mouth01>Mouth01_Pensive_Closed01',angle:1},
    怒斥:{keys:'Normal1,Angle01/Head/Head01/Eyes01>Eyes01_Angry_Open01,Angle01/Head/Head01/Mouth01>Mouth01_Angry_Open02',angle:1},
    闭眼:{keys:'Normal1,Angle01/Head/Head01/Eyes01>Eyes01_Angry_Closed01,Angle01/Head/Head01/Mouth01>Mouth01_Normal_Closed01',angle:1},
    侧身微笑:{keys:'Normal2,Angle01/Head/Head02/Eyes02>Eyes02_Normal_Open01,Angle01/Head/Head02/Mouth02>Mouth02_Smile_Closed01',angle:2},
  }),
  AnAn: Object.freeze({
    微笑:{keys:'Default,Angle01/Head/Facial/Eyes>Eyes_Normal_Open02,Angle01/Head/Facial/Mouth>Mouth_Smile_Open',angle:1},
    病态:{keys:'Default,Angle01/Head/Facial/Eyes>Eyes_Sick_Open01,Angle01/Head/Facial/Mouth>Mouth_Uncomfortable_Open',angle:1},
    低落:{keys:'Default,Angle01/Head/Facial/Eyes>Eyes_Downcast_Open,Angle01/Head/Facial/Mouth>Mouth_Pensive_Open',angle:1},
    怒斥:{keys:'Angry1,Angle01/Head/Facial/Eyes>Eyes_Angry_Open02,Angle01/Head/Facial/Mouth>Mouth_Yell_Open',angle:1},
    困扰:{keys:'Default,Angle01/Head/Facial/Eyes>Eyes_Uncomfortable_Open01,Angle01/Head/Facial/Mouth>Mouth_Uncomfortable_Open',angle:1},
    闭眼:{keys:'Default,Angle01/Head/Facial/Eyes>Eyes_Normal_Closed,Angle01/Head/Facial/Mouth>Mouth_Normal_Closed',angle:1},
  }),
});

export function fineFaceFor(id, label) {
  if (typeof id !== 'string' || typeof label !== 'string') return;
  const table = fineFaces[id];
  return table && Object.hasOwn(table, label) ? table[label] : undefined;
}
export function fineFaceLabels(id) {
  return fineFaces[id] ? Object.keys(fineFaces[id]) : [];
}

// Verified CommonTrial voice lines from the 239 authored GosubToObjectionCutIn calls.
export const objectionVoices = Object.freeze({
  Ema: Object.freeze({1:'CommonTrial_Ema05117', 2:'CommonTrial_Ema05119', 3:'CommonTrial_Ema05120'}),
  Hiro: Object.freeze({1:'CommonTrial_Hiro00024', 2:'CommonTrial_Hiro00027', 3:'CommonTrial_Hiro00032'}),
  CreatureHiro: Object.freeze({1:'CommonTrial_Hiro00032', 2:'CommonTrial_Hiro00033', 3:'CommonTrial_Hiro00024'}),
});

// Compact Steins;Gate-style mood hints for the most frequently used BGMs (rest remain valid by name).
export const musicGuideGroups = Object.freeze([
  ['日常与羁绊', [
    ['日常','平日闲谈、食堂用餐、公馆自由活动'],['清晨相伴','清晨问候、平静相处、短暂安稳'],
    ['热闹闲谈','多人打闹、轻松插科打诨'],['玩笑拌嘴','轻快斗嘴、雪莉/可可带动气氛'],
    ['少女的心事','私下倾诉、脆弱情绪、坦白心意'],['心底低语','夜谈、低声秘密、克制压抑'],
    ['旧日誓约','回忆过去、重要承诺、羁绊深化'],['留信告白','情感爆发、直白表白、告别'],
  ]],
  ['探索与悬疑', [
    ['现场搜查','案发后勘查现场、核对证物'],['阴森宅邸','深夜走廊、禁区、寒意渗出'],
    ['宅邸初探','初入公馆、陌生空间摸索'],['禁区探查','地下室、冷冻室、隐藏通道'],
    ['不安逼近','异样感累积、暗处盯视、风暴前夜'],['骤见异状','突然发现尸体、血迹或致命破绽'],
    ['突发惨剧','凶案爆发、尖叫、瞬间冲击'],['私下查证','暗中核实证词、单独试探'],
  ]],
  ['审判与对峙', [
    ['开庭入场','全员入席、典狱长宣布开庭'],['审判','常规质证、集中辩论主旋律'],
    ['疑点交锋','发现矛盾、互相反驳、追问不在场证明'],['证词追问','步步紧逼、锁定证言漏洞'],
    ['证言交锋','高速辩论、双方针锋相对'],['正面对峙','点名真凶、分屏正面硬碰硬'],
    ['当面指认','戳穿谎言、铁证落地前的高压时刻'],['证物出示','出示关键证物、逆转局势'],
    ['局势逆转','论破成功、彻底推翻犯人防线'],['摊牌','凶手撕下面具、直面杀意'],
    ['情绪决堤','凶手崩溃认罪、爆发真心话'],['动机揭示','坦白作案动机与往事'],
    ['投票结果','审问结束、走向投票与裁决'],['宣告刑罚','判决落地、处刑前压迫'],
    ['魔女觉醒','魔女化异变、狂气失控'],['终庭开辩','最终审判高潮对决'],
  ]],
]);

// Verified eye-centered vertical anchor (posY) per character for ADV cut-in masks,
// derived from manosaba-portrait-config.json + manosaba-characters.json eyes rects and
// cross-checked against authored Adv01/05/06/07/08/17/27/29 scripts.
export const panelFraming = Object.freeze({
  Ema:    Object.freeze({strip:33, slant:41, side:37}),
  Hiro:   Object.freeze({strip:30, slant:39, side:35}),
  Meruru: Object.freeze({strip:27, slant:37, side:33}),
  Hanna:  Object.freeze({strip:42, slant:48, side:44}),
  Sherry: Object.freeze({strip:20, slant:31, side:27}),
  AnAn:   Object.freeze({strip:41, slant:47, side:43}),
  Leia:   Object.freeze({strip:20, slant:27, side:28}),
  Coco:   Object.freeze({strip:34, slant:42, side:38}),
  Miria:  Object.freeze({strip:20, slant:30, side:27}),
  Margo:  Object.freeze({strip:20, slant:31, side:27}),
  Noah:   Object.freeze({strip:38, slant:45, side:41}),
  Nanoka: Object.freeze({strip:20, slant:31, side:27}),
  Alisa:  Object.freeze({strip:36, slant:43, side:39}),
  Yuki:   Object.freeze({strip:37, slant:44, side:40}),
  Warden: Object.freeze({strip:43, slant:50, side:46}),
  Jailer: Object.freeze({strip:18, slant:30, side:26}),
});

// Keys select a checked appearance on this exact prefab. Empty entries are intentional.
export const gestures = {
  Ema:{伸手:'ArmR3,ArmL13'}, Hiro:{抱臂:'Arms3',伸手:'ArmR6,ArmL8',指认:'ArmR6,ArmL3'},
  Leia:{抱臂:'Arms',伸手:'ArmR2,ArmL5',指认:'ArmR10,ArmL1'},
  Coco:{抱臂:'ArmR10,ArmL8',伸手:'ArmR3,ArmL2',指认:'ArmR2,ArmL4'},
  Alisa:{抱臂:'Arms1',伸手:'ArmL8'},
  Sherry:{伸手:'ArmR11,ArmL10',指认:'ArmR9,ArmL4',竖指:'ArmR13,ArmL4'}, Noah:{伸手:'ArmR3,ArmL3',示意安静:'ArmR4,ArmL2'},
  Miria:{举手:'ArmR2,ArmL2'}, Nanoka:{伸手:'ArmR3,ArmL6',指认:'ArmR6,ArmL4'},
  Hanna:{举扇:'ArmR3,ArmL1'}, Margo:{抱臂:'ArmR7,ArmL5',摊手:'ArmR1,ArmL4'}, Meruru:{伸手:'ArmR1_1,ArmL16',合掌:'Arms1_1'},
  AnAn:{举屏:'Arms2'}, Yuki:{伸手:'6',叠手:'16'}, Warden:{展翅:'8'}, Jailer:{举镰:'3',挥镰:'5'},
  CreatureEma:{伸手:'1-1'}, CreatureHiro:{伸手:'6'}, CreatureLeia:{伸手:'4-1'},
  CreatureAlisa:{伸手:'1-1'}, CreatureHanna:{伸手:'0_1'}, CreatureMargo:{伸手:'3-1',叠手:'1-1'},
  CreatureMeruru:{发光举掌:'1-1'}, CreatureCoco:{}, CreatureSherry:{}, CreatureNoah:{},
  CreatureMiria:{}, CreatureNanoka:{}, CreatureAnAn:{},
};
const aliases = {抱胸:'抱臂',双臂交叉:'抱臂',伸出手:'伸手',指向:'指认',指着:'指认',放下手:'收势',递手机:'举屏'};
export function gestureFor(rendered,label) {
  if (typeof label!=='string') return;
  const name=Object.hasOwn(aliases,label) ? aliases[label] : label;
  return name==='收势' || Object.hasOwn(gestures[rendered] || {},name) ? name : undefined;
}

// Order of SpawnExtended in the ten authored trial tracks. A repeated asset is a new shot.
export const reenactments = {
  一周目第一章:{prefix:'Ch01_E01',shots:[1,2,3,4,5,6,1]},
  一周目第二章:{prefix:'Ch01_E02',shots:[1,2,3,4,5]},
  一周目第三章:{prefix:'Ch01_E03',shots:[1,2,1,3,4,5,6]},
  一周目第四章:{prefix:'Ch01_E04',shots:[1,2,3,4,2]},
  一周目第五章:{prefix:'Ch01_E05',shots:[1,2,3,4,5,6,7,8]},
  二周目第一章:{prefix:'Ch02_E01',shots:[1,2,3,4,5,1]},
  二周目第二章:{prefix:'Ch02_E02',shots:[1,2,3,4,5,6]},
  二周目第三章:{prefix:'Ch02_E03',shots:[1,2,3,4,5,6]},
  二周目第四章:{prefix:'Ch02_E04',shots:[1,2,3,4,5]},
  二周目第六章:{prefix:'Ch02_E06',shots:[1,2,3,4,5]},
};
// Four inter-shot overlays in the source tracks. Three contain additional narration.
export const replayBridges = {
  二周目第二章:{3:'黑场',4:'闪白'}, 二周目第三章:{4:'黑场'}, 二周目第四章:{2:'闪红'},
};
export function replayAsset(chapter,shot) {
  if (typeof chapter!=='string' || !Object.hasOwn(reenactments,chapter) || !Number.isInteger(shot) || shot<1) return;
  const data=reenactments[chapter], n=data.shots[shot-1];
  if (n) return 'Reenact_'+data.prefix+'_S'+String(n).padStart(2,'0');
}

// Canonical per-chapter trial WitchBook scenes and Clue inventories from
// resource/manosaba-witchbook.json and resource/manosaba-entry-books.json.
export const trialCases = Object.freeze({
  一周目第一章: Object.freeze({dir:'Act01_Chapter01',book:'Act01_Chapter01/Act01_Chapter01_Trial15',clues:Object.freeze({
    希罗的钢笔:'10-1',被拆解的零件:'1-1',安安的素描本:'1-2',沾血的发带:'1-3',扫帚:'1-4',喷漆罐:'1-5',
    水果的照片:'1-6',直播回放:'1-7',城崎诺亚的尸体照片:'1-8',地板的划痕:'1-9',弩枪的箭矢:'1-10',画在地板上的蝴蝶:'1-11',
  })}),
  一周目第二章: Object.freeze({dir:'Act01_Chapter02',book:'Act01_Chapter02/Act01_Chapter02_Trial15',clues:Object.freeze({
    希罗的钢笔:'10-1',拷问秀的邀请文:'2-1',坏掉的门锁:'2-2',小钥匙:'2-3',惩罚室的钥匙:'2-4',刀刃破损的小刀:'2-5',
    汉娜的录音数据:'2-6',樱羽艾玛的手机:'2-7',佐伯米莉亚的手机:'2-8',佐伯米莉亚的尸体照片:'2-9',
  })}),
  一周目第三章: Object.freeze({dir:'Act01_Chapter03',book:'Act01_Chapter03/Act01_Chapter03_Trial14',clues:Object.freeze({
    希罗的钢笔:'10-1',监牢的设计图:'3-3',起火物:'3-1',烧焦的痕迹:'3-2',汉娜的尸体照片:'3-4',弹痕:'3-5',
    典狱长的雕像:'3-6',烧焦的人偶:'3-7',亚里沙的人偶:'3-8',招待所:'3-9',现场照片:'3-10',石砖地面:'3-11',
    看守摄像头:'3-12',昨晚的照片:'3-13',绳子:'3-14',
  })}),
  一周目第四章: Object.freeze({dir:'Act01_Chapter04',book:'Act01_Chapter04/Act01_Chapter04_Trial12',clues:Object.freeze({
    希罗的钢笔:'10-1',监牢的设计图:'3-3',蜡烛:'4-1',电椅:'4-2',安眠药:'4-3',铝制瓶盖:'4-4',
    玻璃碎片:'4-5',地下冷冻室:'4-6',控制面板:'4-7',处刑台:'4-8',亚里沙的尸体照片:'4-9',
  })}),
  一周目第五章: Object.freeze({dir:'Act01_Chapter05',book:'Act01_Chapter05/Act01_Chapter05_Trial10',clues:Object.freeze({
    希罗的钢笔:'10-1',监牢的设计图:'3-3',仪礼剑:'5-1',奈叶香的枪:'5-2',弹痕:'5-3',液氮:'5-4',
    透明的液体:'5-5',手枪:'5-6',资料:'5-7',便条纸:'5-8',处刑台通用门:'5-9',保险箱:'5-10',
    救急箱:'5-11',通风口:'5-12',奈叶香的尸体照片:'5-13',操作室:'5-14',地下冷冻室:'5-15',
    处刑台:'5-16',控制面板:'5-17',亚里沙的尸体照片:'5-18',
  })}),
  二周目第一章: Object.freeze({dir:'Act02_Chapter01',book:'Act02_Chapter01/Act02_Chapter01_Trial13',clues:Object.freeze({
    钢笔:'10-1',昏倒的希罗:'6-1',仪礼剑:'6-2',梅露露的尸体:'6-3',安眠药:'6-4',玻璃的声音:'6-5',
    梅露露的手机:'6-6',大家的不在场证明:'6-7',和梅露露的通话:'6-8',蕾雅听见的声音:'6-9',
  })}),
  二周目第二章: Object.freeze({dir:'Act02_Chapter02',book:'Act02_Chapter02/Act02_Chapter02_Trial13',clues:Object.freeze({
    钢笔:'10-1',可可的验尸结果:'7-1',可可的手机:'7-2',直播回放:'7-3',淋浴房:'7-4',焚烧炉室:'7-5',
    枪声:'7-6',衣物:'7-8',纸堆:'7-9',绳子:'7-10',垃圾滑槽:'7-11',
  })}),
  二周目第三章: Object.freeze({dir:'Act02_Chapter03',book:'Act02_Chapter03/Act02_Chapter03_Trial14',clues:Object.freeze({
    钢笔:'10-1',安安的验尸结果:'8-1',铁栅栏:'8-2',中庭:'8-3',诺亚的画室:'8-4',安安的手机:'8-5',
    米莉亚的照片:'8-6',衣物:'8-7',可可的尸体照片:'8-8',
  })}),
  二周目第四章: Object.freeze({dir:'Act02_Chapter04',book:'Act02_Chapter04/Act02_Chapter04_Trial11',clues:Object.freeze({
    钢笔:'10-1',艾玛的尸体照片:'9-1',刺剑:'9-2',礼服:'9-3',蕾雅的尸体照片:'9-4',王冠:'9-5',
    人字梯:'9-6',电梯:'9-7',电梯顶部的空间:'9-8',艾玛的衣服:'9-9',红色的液体:'9-10',
    艾玛的人偶:'9-11',地下的大门:'9-12',
  })}),
  二周目第五章: Object.freeze({dir:'Act02_Chapter05',book:'Act02_Chapter05/Act02_Chapter05_Trial28',clues:Object.freeze({
    钢笔:'10-1',仪礼剑:'6-2',声音:'10-7',冰上梅露露凶杀案:'10-16',泽渡可可凶杀案:'10-17',
    夏目安安凶杀案:'10-18',莲见蕾雅凶杀案:'10-19',城崎诺亚凶杀案:'10-20',佐伯米莉亚凶杀案:'10-21',
    远野汉娜凶杀案:'10-22',紫藤亚里沙凶杀案:'10-23',黑部奈叶香凶杀案:'10-24',
    '原罪：受厌恶之人':'10-25','原罪：正义的执行者':'10-26','原罪：编织谎言的沉睡公主':'10-27',
    '原罪：虚伪的艺术家':'10-28','原罪：舞台上的偶像':'10-29','原罪：高中出道辣妹':'10-30',
    '原罪：知晓爱之人':'10-31','原罪：来自过去的狙击手':'10-32','原罪：自罚上瘾':'10-33',
    '原罪：毁灭侦探':'10-34','原罪：幻想千金':'10-35','原罪：孤独的直播主':'10-36','原罪：胆怯的天使':'10-37',
  })}),
  二周目第六章: Object.freeze({dir:'Act02_Chapter06',book:'Act02_Chapter06/Act02_Chapter06_Trial10',clues:Object.freeze({
    钢笔:'10-1',仪礼剑:'6-2',声音:'10-7',冰上梅露露凶杀案:'10-16',泽渡可可凶杀案:'10-17',
    夏目安安凶杀案:'10-18',莲见蕾雅凶杀案:'10-19',城崎诺亚凶杀案:'10-20',佐伯米莉亚凶杀案:'10-21',
    远野汉娜凶杀案:'10-22',紫藤亚里沙凶杀案:'10-23',黑部奈叶香凶杀案:'10-24',
    '原罪：受厌恶之人':'10-25','原罪：正义的执行者':'10-26','原罪：编织谎言的沉睡公主':'10-27',
    '原罪：虚伪的艺术家':'10-28','原罪：舞台上的偶像':'10-29','原罪：高中出道辣妹':'10-30',
    '原罪：知晓爱之人':'10-31','原罪：来自过去的狙击手':'10-32','原罪：自罚上瘾':'10-33',
    '原罪：毁灭侦探':'10-34','原罪：幻想千金':'10-35','原罪：孤独的直播主':'10-36','原罪：胆怯的天使':'10-37',
  })}),
});
