// Public, version-specific abstracts of entries in manosaba-witchbook.json.
// Only the selected revision crosses the stage boundary. No clue, profile,
// condition, arbitrary ID or model-authored prose belongs in this snapshot.
const abstracts={
  Map:{
    B1:['地下层有牢房、地下过道、惩罚室和焚烧炉'],
    F1:['一层有会客厅、食堂、医务室、审判庭和室外出口'],
    F2:['二层有图书室、娱乐室和？？？？','二层有图书室、娱乐室和诺亚的画室'],
    Blueprint:['已取得一层设计图'],
  },
  Rule:{
    1:['非放风时须留在牢房，违规禁闭两天'],
    2:['看守巡逻时间不公开'],
    3:['放风限开放区域'],
    4:['发现尸体后解除拘禁搜查，开庭后讨论投票'],
    5:['放风为6–10、12–15、17–22时'],
  },
  Note:{
    1:['魔女是不死造物','传闻有魔法的少女十五岁时会被收监','魔女曾是岛上的种族，也指受诅咒变异的人'],
    2:['全国暗查魔女因子','魔女因子是大魔女散布的诅咒'],
    3:['监牢集中收容少女'],
    4:['典狱长提到寻找大魔女','大魔女曾化名月代雪'],
    5:['部分残骸成为看守'],
    6:['强烈压力加剧魔女化','魔女化会增强魔法，特雷德基姆能杀死魔女','精神重创会加速魔女化'],
    7:['处刑会促成完全魔女化'],
    8:['监牢五百年前是魔女宅邸'],
    9:['大魔女建的围墙抵御魔法与物理干涉'],
    10:['旧囚犯来信追溯诅咒'],
    11:['诅咒创造预备魔女'],
    12:['岛屿落入人类手中'],
    13:['调查书记录去除因子的代价'],
    14:['报纸报道跨年夜案件'],
    15:['特雷德基姆能杀死魔女'],
    16:['金属片记载逃脱失败'],
    17:['大魔女手记记载因子实验'],
    18:['写给梅露露的信提到最年轻的大魔女'],
  },
};

export function handbookSwitches(book) {
  const result={};
  if(!book || typeof book!=='object' || Array.isArray(book))return result;
  for(const [category,entries] of Object.entries(abstracts)){
    if(!Object.hasOwn(book,category))continue;
    const versions=book[category];
    if(!versions || typeof versions!=='object' || Array.isArray(versions))continue;
    for(const [id,list] of Object.entries(entries)){
      if(!Object.hasOwn(versions,id))continue;
      const version=versions[id];
      if(Number.isInteger(version) && version>0 && version<=list.length)(result[category]??={})[id]=version;
    }
  }
  return result;
}

export function handbookLore(book) {
  const labels={Map:'地图',Rule:'规定',Note:'记录'};
  const rows=Object.entries(handbookSwitches(book)).map(([category,versions])=>{
    const facts=Object.entries(versions).map(([id,v])=>abstracts[category][id][v-1]);
    return '【'+labels[category]+'】'+facts.join('。')+'。';
  });
  return [...rows,'未收录处保留？？？？，不得补写。'].join('\n');
}
