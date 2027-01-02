// Private chapter rules. A person can be involved in different ways across
// cases. Nothing in this table belongs in a message variable or map label.
import {caseEvents} from './manosaba-case-event-data.js';

// Only the revisions publishing this particular incident become inapplicable.
// The fourth hearing is provisional. The following case shares its history,
// but Alisa is not a second target when Nanoka's scene begins.
export const incidentRevisions={
  Act01_Chapter01:{Noah:[5,6],Leia:[2]},
  Act01_Chapter02:{Miria:[3,4],AnAn:[3]},
  Act01_Chapter03:{Hanna:[3,4],Sherry:[4]},
  Act01_Chapter04:{Alisa:[3,4],Meruru:[],Ema:[]},
  Act01_Chapter05:{Nanoka:[3,4],Meruru:[3]},
  Act02_Chapter01:{Meruru:[6,7],Margo:[5]},
  Act02_Chapter02:{Coco:[6,7],Nanoka:[7]},
  Act02_Chapter03:{AnAn:[6,7],Noah:[11]},
  Act02_Chapter04:{Ema:[6,7],Leia:[5,6],Hanna:[8]},
};

const concerns={
  Act01_Chapter01:/嫉妒|抢走.{0,6}关注|才能|才华|被看见|妈妈.{0,8}病|画画.{0,8}害怕/u,
  Act01_Chapter02:/受罚|惩罚室|受惩罚|另一个我|另一个人格|抛下|丢下|气球/u,
  Act01_Chapter03:/火精之室|换房|房间|人偶|姐姐|招待所/u,
  Act01_Chapter04:/处刑台|审判庭|失控|药物|亚里沙/u,
  Act01_Chapter05:/幕后|真相|隐瞒|身份|调查/u,
  Act02_Chapter01:/噪声|声音|噪音|修女|秘密/u,
  Act02_Chapter02:/直播|垃圾|曝光|秘密/u,
  Act02_Chapter03:/假死|演戏|画室|害怕|谎言/u,
  Act02_Chapter04:/电梯|约定|逃走|谎言|舍弃/u,
};

export function participants(chapter){
  return Object.keys(incidentRevisions[chapter] || {});
}
export function beforeIncident(progress){
  return Boolean(progress && participants(progress.chapter).length &&
    progress.done.every(key=>key.startsWith('book.')));
}
export function availablePerson(p){
  return Boolean(p?.alive && !p.missing && !p.sequestered && p.unlocked);
}
export function companionFor(dossier,chapter){
  const people=participants(chapter);
  if(!people.length || !people.every(id=>availablePerson(dossier.prisoners[id])))return;
  return people.filter(id=>{
    const p=dossier.prisoners[id];
    return p.affection>=60 && p.gates_cleared>=2;
  }).sort((a,b)=>dossier.prisoners[b].affection-dossier.prisoners[a].affection)[0];
}
export function confidingPerson(state,line){
  const {progress,dossier}=state;
  if(!beforeIncident(progress) || !line.speaker || line.player || line.thought ||
    /听说|如果|也许|据说|开玩笑|假如|我不担心|我不怕|[?？]/u.test(line.text) ||
    !/我.{0,14}(?:怕|担心|嫉妒|不甘|难过|不安|害怕|受不了|焦虑|后悔|不敢|放心不下|不想|瞒着)/u.test(line.text) ||
    !concerns[progress.chapter]?.test(line.text))return;
  return participants(progress.chapter).find(id=>{
    const p=dossier.prisoners[id];
    return availablePerson(p) && (line.speaker===id || line.speaker===p.name) && !progress.confided?.includes(id);
  });
}

export function resolveInvitation(state,id,line){
  if(!state.progress.confided?.includes(id) || !beforeIncident(state.progress) || line.player || line.thought)return false;
  const p=state.dossier.prisoners[id];
  return availablePerson(p) && (line.speaker===id || line.speaker===p.name) &&
    !/也许|如果|说不定|要是|不愿意|没答应|不(?:跟|与|和)你|不再.{0,6}一起|不会.{0,6}陪你|拒绝|[?？]/u.test(line.text) &&
    /我(?:答应你|愿意|同意|保证|决定|会跟你|会和你|不再)|说定了|约好了/u.test(line.text) &&
    /一起|同行|结伴|不再|放下|放弃|不去|不会|不再独自|留在|陪着|说清楚|告诉大家/u.test(line.text);
}

// No crossing a playthrough boundary, skipping a hearing, or treating
// the interrupted fourth hearing as a completed verdict.
export function nextChapter(chapter){
  const next=chapter.slice(0,-1)+(Number(chapter.at(-1))+1);
  return Object.hasOwn(caseEvents,next)?next:undefined;
}
export function jumpPlan(dossier,progress){
  if(!progress || !dossier || dossier.globals.pendingActivity)return;
  const {chapter,done}=progress;
  const closed=id=>Boolean(dossier.globals.prevented_cases?.[id]||dossier.globals.expired_cases?.[id]===true);
  if(!closed(chapter) && !done.includes('outcome') && !beforeIncident(progress))return;
  let target=done.includes('outcome')?nextChapter(chapter):chapter;
  const companions=[];
  while(target && incidentRevisions[target]){
    if(!closed(target)){
      const actor=companionFor(dossier,target);
      if(!actor)break;
      companions.push({chapter:target,actor});
    }
    target=nextChapter(target);
  }
  if(!target || !caseEvents[target].events.discovery && !caseEvents[target].events.announce)return;
  // A confirmed absence cannot silently be converted into a new victim.
  if(participants(target).some(id=>!availablePerson(dossier.prisoners[id])))return;
  return {target,companions};
}
