// Disclosed case paragraphs from the matching numbered revision of WitchBookUI.prefab.
// Prior-world recollections in later, living profiles must never be imported into the current case.
const paragraphs = {
  Ema: {
    6:["遭某人杀害，尸体在电梯中被发现。","何者かによって殺害され、死体がエレベーターの中で発見された。"],
    7:["目击了远野汉娜杀害莲见蕾雅的现场，因而亦遭杀害。","遠野ハンナによる蓮見レイア殺害を目撃してしまい、殺害された。"],
  },
  Hiro: {
    1:["因反抗看守而遭杀害。","看守に歯向かい殺害された。"],
  },
  AnAn: {
    3:["她杀害了佐伯米莉亚，经审判认定为魔女而遭处刑。由于顺利得以证实为不死的魔女，她被幽闭于永恒的囚牢之中。","佐伯ミリアを殺害し、裁判の結果魔女として処刑。無事、不死の魔女と証明されたので永遠の牢獄へと幽閉された。"],
    6:["与希罗产生争执，并从2楼坠落。已确认死亡。","ヒロともみ合いになって２階から落下。死亡が確認された。"],
    7:["与希罗产生争执，并从2楼坠落。其后，遭城崎诺亚杀害。","ヒロともみ合いになって２階から落下。その後、城ケ崎ノアに殺害された。"],
  },
  Noah: {
    5:["遭某人杀害，在自己所属的牢房中被发现。","何者かに殺害され、自身の監房の中で発見された。"],
    6:["遭莲见蕾雅杀害。","蓮見レイアによって殺害された。"],
    11:["她杀害了夏目安安，经审判认定为魔女而遭处刑。","夏目アンアンを殺害し、裁判の結果魔女として処刑された。"],
  },
  Leia: {
    2:["她杀害了城崎诺亚，经审判认定为魔女而遭处刑。由于顺利得以证实为不死的魔女，她被幽闭于永恒的囚牢之中。","城ケ崎ノアを殺害し、裁判の結果魔女として処刑。無事、不死の魔女と証明されたので永遠の牢獄へと幽閉された。"],
    5:["遭某人杀害，尸体在电梯的顶部空间被发现。","何者かによって殺害され、死体がエレベーターの天井裏で発見された。"],
    6:["遭远野汉娜杀害。","遠野ハンナによって殺害された。"],
  },
  Miria: {
    3:["在惩罚室内遭某人杀害。","何者かによって懲罰房で殺害された。"],
    4:["在惩罚室内遭夏目安安杀害。","夏目アンアンによって懲罰房で殺害された。"],
  },
  Margo: {
    5:["她杀害了冰上梅露露，经审判认定为魔女而遭处刑。由于顺利得以证实为不死的魔女，她被幽闭于永恒的囚牢之中。","氷上メルルを殺害し、裁判の結果魔女として処刑。無事、不死の魔女と証明されたので永遠の牢獄へと幽閉された。"],
  },
  Nanoka: {
    3:["在处刑台上遭某人杀害。","何者かによって処刑台で殺害された。"],
    4:["在地下设施遭冰上梅露露杀害。","氷上メルルによって地下施設で殺害された。"],
    7:["为了阻止泽渡可可杀害姐姐，将其射杀。经审判发现她是魔女而遭处刑。由于顺利得以证实为不死的魔女，她被幽闭于永恒的囚牢之中。","姉を殺そうとする沢渡ココを止める為、射殺した。裁判によって暴かれ、魔女として処刑。無事、不死の魔女と証明されたので永遠の牢獄へと幽閉された。"],
  },
  Alisa: {
    3:["她在处刑台处遭某人杀害。","何者かによって処刑台で殺害された。"],
    4:["她受冰上梅露露诱导喝下【杀死魔女的药】，遭其杀害。","氷上メルルによって【魔女を殺す薬】を飲まされて殺害された。"],
  },
  Sherry: {
    4:["她杀害了远野汉娜，因魔女的嫌疑而遭处刑。并未产生魔女化。","遠野ハンナを殺害し、魔女の疑いで処刑された。魔女化はしていなかった。"],
    7:["她想要庇护将受处刑的远野汉娜，和她一同遭处刑。","遠野ハンナの処刑をかばい、共に処刑された。"],
  },
  Hanna: {
    3:["在招待所中遭某人杀害。","何者かによってゲストハウスで殺害された。"],
    4:["在招待所中遭橘雪莉杀害。","橘シェリーによってゲストハウスで殺害された。"],
    8:["杀害了莲见蕾雅和樱羽艾玛。被认定为魔女遭到处刑。","蓮見レイアと桜羽エマを殺害。魔女として処刑された。"],
  },
  Coco: {
    6:["尸体在中庭被发现。","中庭で死体が発見された。"],
    7:["遭黑部奈叶香杀害。","黒部ナノカによって殺害された。"],
  },
  Meruru: {
    6:["是监牢的幕后黑手，也是魔女。遭某人杀害。","牢屋敷の黒幕だった魔女。何者かに殺害された。"],
    7:["是监牢的幕后黑手，也是魔女。遭宝生玛格杀害。","牢屋敷の黒幕だった魔女。宝生マーゴに殺害された。"],
  },
};

// Each finding is unlocked by a spoken line on the main route. Versions limit the finding
// to its own incident even when a later timeline revisits the same prisoner.
export const hiroDeathLine = '0101Adv04_Narrative090';
const findings = [
  ['Hiro',[1],hiroDeathLine,'反抗看守时，希罗被斩首。','看守に抵抗した際、ヒロは首を刎ねられた。'],
  ['Noah',[5,6],'0101Trial03_Sherry003','箭头曾刺入心脏。','矢じりが心臓に刺さっていた。'],
  ['Noah',[5,6],'0101Trial15_Leia017','蕾雅供述，她用箭刺穿了诺亚的心脏。','レイアは矢でノアの心臓を刺し貫いたと自白した。'],
  ['Miria',[3,4],'0102Trial02_Sherry015','庭审将致命伤修正为胸部刺伤。','裁判で致命傷は胸の刺し傷だと訂正された。'],
  ['Miria',[3,4],'0102Trial15_AnAn008','安安供述，她用刀反复刺向被绑在架子上的米莉亚。','アンアンは台に縛られたミリアを何度も刃物で刺したと自白した。'],
  ['Hanna',[3,4],'0103Trial14_Sherry005','雪莉供述，她把汉娜叫到招待所，用绳子勒死了她。','シェリーはハンナをゲストハウスに呼び、縄で絞殺したと自白した。'],
  ['Sherry',[4],'0103Adv27_Narrative080','雪莉未化为残骸，也没有再生，在处刑的烈火中死去。','シェリーはなれはてにならず、再生することもなく処刑の炎で焼け死んだ。'],
  ['Alisa',[3],'0104Trial12_Ema012','本次庭审推断，她沉睡时随处刑台降入地下，意外冻死。','この裁判では、眠ったまま処刑台と共に地下へ降り、事故で凍死したと推理された。'],
  ['Alisa',[3,4],'0105Trial08_Ema089','艾玛指出梅露露交给亚里沙的是杀死魔女的药「特雷德基姆」。','エマはメルルがアリサに渡したのは魔女を殺す薬「トレデキム」だったと指摘した。'],
  ['Alisa',[3,4],'0105Trial10_Meruru006','梅露露承认，她把特雷德基姆装进安眠药瓶，诱使亚里沙喝下。','メルルはトレデキムを睡眠薬の瓶に入れ、アリサに飲ませたと認めた。'],
  ['Nanoka',[3,4],'0105Trial10_Meruru025','梅露露供述，她从背后接近正在地下设施查看资料的奈叶香，开枪杀害了她。','メルルは地下施設で資料を調べるナノカに背後から近づき、射殺したと自白した。'],
  ['Meruru',[6,7],'0201Trial00_Leia017','庭审指出胸部有致命刺伤。','裁判で胸の刺し傷が死因と指摘された。'],
  ['Meruru',[6,7],'0201Trial13_Margo017','玛格供述，她用涂了毒药的剑反复刺向梅露露。','マーゴは毒を塗った剣でメルルを繰り返し刺したと自白した。'],
  ['Coco',[6,7],'0202Trial00_Leia008','庭审确认死因为枪击。','裁判で死因が銃撃と確認された。'],
  ['Coco',[6,7],'0202Trial13_Nanoka057','奈叶香供述，她射杀了可可，再将尸体搬到二楼抛入中庭。','ナノカはココを射殺し、遺体を二階へ運んで中庭へ落としたと自白した。'],
  ['AnAn',[6,7],'0203Trial02_Leia003','庭审指出，铁栅从背后刺穿身体，是致命伤。','裁判で、背中から体を貫いた鉄柵による致命傷が指摘された。'],
  ['AnAn',[6,7],'0203Trial14_Noah022','诺亚供述，她从背后用铁栅刺穿了安安的身体。','ノアはアンアンの背後から鉄柵で体を貫いたと自白した。'],
  ['Noah',[11],'0203Adv14_Narrative104','处刑后诺亚完全消失。她是否生还、是否被收监仍待核实。','処刑後、ノアは姿を完全に消した。生死と収監先は確認できていない。'],
  ['Ema',[6,7],'0204Trial03_Hiro026','庭审指出艾玛被蕾雅的刺剑刺中两次。','裁判でエマはレイアのレイピアで二度刺されたと指摘された。'],
  ['Ema',[6,7],'0204Trial11_Hanna011','汉娜供述，她为阻止艾玛呼喊拿起了蕾雅的剑。庭审查明，艾玛遭该剑刺中两次。','ハンナはエマに声を上げられる前にレイアの剣を取ったと供述した。裁判ではその剣による二つの刺し傷が確認された。'],
  ['Leia',[5,6],'0204Trial03_Hiro027','蕾雅的致命伤在后脑。','レイアの致命傷は後頭部への一撃だった。'],
  ['Leia',[5,6],'0204Trial11_Hanna007','汉娜供述，她在地下捡起冰块，从背后袭击了蕾雅。','ハンナは地下で氷を拾い、レイアの背後から襲ったと自白した。'],
  ['Sherry',[7],'0204Adv14_Narrative120','巨岩压下后，始终没有传来残骸的咆哮声。去向待核。','巨岩が落ちた後、なれはての咆哮は聞こえなかった。行方は未確認。'],
  ['Hanna',[8],'0204Adv14_Narrative120','巨岩压下后，始终没有传来残骸的咆哮声。去向待核。','巨岩が落ちた後、なれはての咆哮は聞こえなかった。行方は未確認。']
];

const discoveries = new Set(['Noah.5','Miria.3','Hanna.3','Alisa.3','Nanoka.3','Meruru.6','AnAn.6','Ema.6','Leia.5','Coco.6']);
const pending = new Set(['Noah.11','Sherry.7','Hanna.8']);
// Destination of the last trial's GotoModified, verified against the compiled track.
const finalAdv = {'0101':35,'0102':27,'0103':27,'0104':13,'0105':6,'0201':26,'0202':19,'0203':14,'0204':14};
const findingIds = new Set(findings.map(row=>row[2]));
export const isCaseFinding = textId=>findingIds.has(textId);

export function caseLineReached(textId, context) {
  const path = /^(Act(\d\d)_Chapter(\d\d))\/\1_(Adv|Trial)(\d+)$/.exec(context?.path || '');
  if (!path) return false;
  const [,act,chapter,part,number] = /^(\d\d)(\d\d)(Adv|Trial)(\d+)_/.exec(textId);
  if (act!==path[2]) return false;
  if (chapter!==path[3]) return Number(chapter)<Number(path[3]);
  if (part===path[4]) {
    if (Number(number)!==Number(path[5])) return Number(number)<Number(path[5]);
    // A saved cursor is the next command; a character cannot know a future line.
    return context.commands?.slice(0,context.cursor).some(c=>c.params?.Text?.value?.parts?.[0]?.id===textId);
  }
  // The last ADV returns from that chapter's trial. Earlier ADV scenes precede it.
  const postTrial = finalAdv[act+chapter];
  return part==='Trial' ? Number(path[5])>=postTrial : Number(number)<postTrial;
}

export function currentCase(id,version,context,previousSource) {
  const paragraph = paragraphs[id]?.[version];
  if (!paragraph) return null;
  const label = id+'.'+version;
  const eligible = findings.filter(row=>row[0]===id && row[1].includes(version));
  const onStoryRoute = /\/Act\d\d_Chapter\d\d_(Adv|Trial)\d+$/.test(context?.path || '');
  const finding = eligible.findLast(row=>onStoryRoute ? caseLineReached(row[2],context) : row[2]===previousSource);
  const [zh,ja] = paragraph;
  if (finding) return {version,source:finding[2],text:{zh:zh+' '+finding[3],ja:ja+' '+finding[4]}};
  const suffix = discoveries.has(label) ? [' 具体死因尚未判明。',' 詳しい死因は未判明。'] :
    pending.has(label) ? [' 处刑后去向待核。',' 処刑後の行方は未確認。'] : ['',''];
  return {version,source:'Profile.'+label,text:{zh:zh+suffix[0],ja:ja+suffix[1]}};
}
