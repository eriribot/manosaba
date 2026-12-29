// Runtime selection only. The text, gates, secret conditions and priority
// always come from the linked book. Never parse a stat or mode from chat.
const cooperation={
  Ema:/照顾|包扎|递给.*(?:水|手帕)|安慰|冷落|关心/u,
  Hiro:/共同承担|一起(?:担|查|找)|帮忙|分工|并肩/u,
  AnAn:/素描本|画作|游戏|小说|剧本|不用说话/u,
  Noah:/画完|看画|画册|画笔|一起画/u,
  Leia:/展示|作品|帮(?:我|忙|她)|求助|请教|演法|排练/u,
  Miria:/老电影|照片|照顾|陪伴/u,
  Margo:/合理|合作|结盟|一起应对/u,
  Nanoka:/核对物证|一起(?:查|调查)|并肩|歇一会/u,
  Alisa:/受伤|遇险|有危险|伤口|出血|小心/u,
  Sherry:/并肩|一起(?:搜查|调查)|握手|牵手|易碎/u,
  Hanna:/缝|衣服|衣物|家务|照应/u,
  Coco:/接梗|吐槽|冤枉|开玩笑/u,
  Meruru:/熬夜|睡不着|情绪低落|伤心|难过/u,
  Yuki:/记不记得|还记得|那一次|停顿/u,
};
const confide={
  Ema:/不会离开|不会走|不丢下|一直陪|不用勉强|别逞强|真心话/u,
  Hiro:/一起承担|共同承担|算我的|错了也|一起负责/u,
  AnAn:/害怕|说心里话|真心话|脆弱|最怕/u,
  Noah:/画给我看|让我看|给我看|创作|画不下去|画不出来/u,
  Leia:/喜欢|想穿|想留|长发|发型|想演|演法|你来选|自己选|由你选|挑一/u,
  Miria:/原本|真实|不必装|不用装|什么都没有/u,
  Margo:/不求回报|不图|不需要回报|没有条件|不必还/u,
  Nanoka:/并肩|一起面对|一起承担|共同面对/u,
  Alisa:/听你说|说完|做错|原谅|难处/u,
  Sherry:/笑不出来|不用笑|不必笑|停顿|笑声/u,
  Hanna:/帮忙|窘迫|一起做|陪你|留下/u,
  Coco:/留灯|等你|你的推|喜欢的主播/u,
  Meruru:/孤独|孤单|不丢下|不会丢下|不会离开/u,
  Yuki:/孤独|孤单|寂寞|说完|听你说/u,
};
const crisis={
  Ema:/假装好人|装好人|都讨厌你/u,Hiro:/替罪羊|背黑锅/u,AnAn:/背叛者|叛徒/u,
  Noah:/偷看.*画|撕(?:开|掉|毁).*画/u,Leia:/你只是替补|可有可无|没人需要你/u,
  Miria:/偷看.*照片|擅自.*照片/u,Margo:/背叛了|根本不真心/u,Nanoka:/替你牺牲|替你去死/u,
  Alisa:/火焰.*失控|全靠你了/u,Sherry:/见死不救|死了才好/u,Hanna:/抛弃你|假千金/u,
  Coco:/只剩你一个|关灯.*躲/u,Meruru:/绝交|再也不是朋友/u,Yuki:/侵蚀加剧/u,
};

export function ruleSituation(id,scene,plan,mentioned) {
  const focus=plan.focus.has(id);
  const alone=focus && plan.intimate;
  const partner=plan.bondId===id;
  const direct=alone || partner || (focus && mentioned.has(id));
  const text=direct && typeof scene.playerText==='string' ? scene.playerText
    .replace(/<[^>]*>[\s\S]*?<\/[^>]+>|【导演指令：[^】]*】/gu,'').slice(-1200) : '';
  const investigation=Boolean(scene.investigation && (focus || scene.present.has(id)));
  const encounter=scene.loungePart;
  // Another girl's danger is a real scene trigger, independent of romance.
  const help=encounter===2 && id==='Alisa' && !scene.loungeBeat ||
    encounter===4 && id==='Sherry' || investigation && ['Hiro','Sherry'].includes(id);
  const underPressure=focus && Boolean(crisis[id]?.test(text));
  return {
    investigation,
    direct,
    privateTalk:alone && ['Ema','AnAn','Noah','Miria','Nanoka'].includes(id),
    cooperate:partner || help || Boolean(cooperation[id]?.test(text)),
    confide:direct && !scene.inCourt && !investigation && (alone || partner) &&
      Boolean(confide[id]?.test(text)),
    underPressure,
    enforcement:id==='Jailer' ? (encounter===1 || encounter===2 && !scene.loungeBeat ||
      /(?:攻击|袭击|踢|打|刺向)看守|越狱|冲出封锁/u.test(text)) :
      id==='Warden' && /破坏|反抗|越狱|放我们出去/u.test(text),
    execution:scene.execution===true,
  };
}

export function dynamicRules(meta,state,situation) {
  const {id,audit_triggers:t={}}=meta;
  const on=new Set();
  const allow=ids=>{for(const rule of ids || [])on.add(rule);};
  const standard=t.default || [];
  const npc=id==='Warden' || id==='Jailer';
  const gate=Number.isInteger(state.gates_cleared)?state.gates_cleared:0;
  const affection=Number.isFinite(state.affection)?state.affection:0;
  const familiar=gate>=1 && affection>=30;
  const specific=situation.privateTalk || situation.cooperate;
  if(standard.includes('Rule1'))on.add('Rule1');
  if(standard.includes('Rule2') && (npc?situation.enforcement:
     specific || (situation.direct && familiar)))on.add('Rule2');
  if(npc ? (id==='Jailer'?situation.execution:state.in_court) :
      (state.in_court || situation.investigation))allow(t.court);
  if(state.obsession>=60 || situation.underPressure)allow(t.obsession_high);
  if(state.witch_factor>=50)allow(t.witch_high);
  if(affection>=85 && gate===3 && situation.confide && !(state.vigilance>=60))allow(t.high_trust);
  return [...(meta.audit_priority || []),...on].filter((rule,i,all)=>on.has(rule) && all.indexOf(rule)===i);
}
