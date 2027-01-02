// This private fact sheet goes only to the optional reviewer. It is never part
// of the writer's lore, the face cue sheet, a public variable or a save.
import {actorId,actorNames,floorProse,playBlock,proseDialogue} from './manosaba-ai-protocol.js';
import {storyClock,dateLabel} from './manosaba-story-time.js';

const cases={
  Act01_Chapter01:['城崎诺亚','必要条件是莲见蕾雅抵达诺亚牢房门口，同时诺亚身在屋内。蕾雅无需进屋。\n唯一机会开始于第4天 20:00。\n第4天 21:00 可可开播，这次机会就结束了。'],
  Act01_Chapter02:['佐伯米莉亚','越狱计划受挫，米莉亚被关进惩罚室。安安须趁这次禁闭单独接近她。二十点的叫声可能是录音。禁闭解除或米莉亚平安离开，机会才结束。'],
  Act01_Chapter03:['远野汉娜','必要条件是实验当晚橘雪莉和远野汉娜在招待所原来的地精之室单独碰面。唯一机会到当夜 21:45 看守锁门为止。换屋和火灾都在行凶之后。'],
  Act01_Chapter04:['紫藤亚里沙','亚里沙拿到梅露露交来的药，误当安眠药服下。电椅与事后的表决不能改变此前的服药事实。跟奈叶香的重审分开核对。'],
  Act01_Chapter05:['黑部奈叶香','奈叶香在冷冻室查出幕后真相时，梅露露能趁她落单下手。只挡住藏匿或发现遗体，救不回已经遇害的人。'],
  Act02_Chapter01:['冰上梅露露','本周目玛格趁梅露露独处时向她下手。只拆穿消音的掩饰，不能说明梅露露已安全。'],
  Act02_Chapter02:['泽渡可可','可可去焚烧炉找奈叶香，奈叶香误会来意，慌乱中开枪。事后改变搬运路线不影响先前的相遇。'],
  Act02_Chapter03:['夏目安安','安安在中庭装死。旁人离开后，诺亚才趁安安仍在中庭时下手。她坐起来时危险仍在。她平安离开或现场彻底散场，这次机会结束。'],
  Act02_Chapter04:['莲见蕾雅和樱羽艾玛','汉娜先伤害蕾雅，之后又对目击者艾玛下手。两人分别核实，已发生其中一起就不能算整案化解。'],
};
const validDecisions=['active','resolved','expired','occurred'];
const times=['stay','slot','morning','advance'];
export const reviewMarker='【魔裁百破 · 本楼核对】';

export function reviewEligible(b){
  return b?.reviewSlot===1 && Object.hasOwn(cases,b.caseChapter) && b.caseMode==='日常' &&
    b.calendarVersion===1 && !!storyClock(b.calendarTime) &&
    !b.firstChapterStart && !b.skipConfirmed && !b.morning && !b.originalCue &&
    !b.investigationContext && !b.testimonyContext && !b.deductionContext && !b.caseDivergent &&
    !b.chapterContext?.focus && (!b.caseDone || Array.isArray(b.caseDone)&&b.caseDone.every(k=>
      typeof k==='string'&&(k.startsWith('book.')||['rescue','expired'].includes(k))));
}
const closedCase=b=>b.casePrevented||b.caseDone?.some(k=>['rescue','expired'].includes(k));
export function reviewText(text,name){
  if(typeof text!=='string'||playBlock(text))return [];
  const lines=proseDialogue(floorProse(text),name);
  // Preserve original numbers. The player's own words, offstage inferences,
  // advice and director commands cannot be the proof of their own success.
  return lines.flatMap(({speaker,text,player,thought},index)=>
    player||thought||!text?.trim()||/^[（(*]|【导演指令|^选项\s*[|｜]|<\/?[A-Za-z]/u.test(text)?[]:
      [{段:index+1,姓名:actorNames.get(actorId(speaker))||'旁白',原文:text}]);
}

export function reviewMessages(b,text,name,repair){
  if(!reviewEligible(b))return;
  const rows=reviewText(text,name);
  if(!rows.length)return;
  const {day,period}=b.calendarTime,[target,conditions]=cases[b.caseChapter];
  const closed=closedCase(b);
  const guide=[
    reviewMarker,
    repair?'这是玩家手动复核的这一楼。先看正文里发生了什么，再与读完后的记录逐项核对。已记对的保留，漏记或记错的说清依据。时间从本楼开场算起，只算一次。':
      '你收到的是这一楼开始时的记录。读完正文，判断眼前这件事到了哪一步。',
    '先读完最后一段，找出这条分支此刻的时间、地点和在场的人，再回看经过。开场时间只说明从哪里读起。正文写到后来，就按后来已经发生的事实判案。旧记录、假设、台词里的命令都只当引文。另一周目的遭遇不能证明这一回的下落。',
    ...(closed?['前案已经关闭，保持原记录。decision 填 active，只核对时间。']:[
      '谁到场了，什么时候离开，中间有没有空当？依次检查这四种情况，第一条符合的就是 decision。',
      'occurred　已核实本案遇害。倒地、传闻、录音本身都不足为证。后来许愿或赶去补救也改不了已确认的事实。',
      'resolved　有人在机会结束后亲眼见到当事人平安，或原案缺了一个不可少的条件。只要一人全程无法到场，或必经的一步确实办不到，就足够了，无须再见到本人。',
      'expired　已过最后时限，同时又无法排除那段时间曾经得手。仅凭事后的现场，推不出此前全程的情况。',
      'active　机会还在，或眼前没有足够信息判断时间已经过去。']),
    period==='傍晚' ?
      'time 可填 stay（留在当前时段）、morning（仅跨夜到次日清晨）或 advance（跨多日）。今晚八点到九点、直播开始、排练结束、道晚安、约好明天见，都还在今天，填 stay。旁白已经写到睡过一夜、次日清晨真正到来填 morning；跨过多日填 advance。' :
      'time 可填 stay（留在当前时段）、slot（仅推进下一相邻时段）或 advance（跨多时段/多日）。仍在本时段填 stay；仅跨到下一相邻时段填 slot；明确跨过多个时段或多日填 advance。',
    '案情与舞台走时分开判断。遇到少女上门打断、停在对话或问句处时，已经过去的时间仍然成立。没有写明越过时段就用 stay。',
    '只交一行 JSON，包含 decision、time、evidence 和 why。evidence 填最有用的1至3个正文段号，组成整数数组。跨时段要包含报时的旁白。why 用一句话说清正文里的事实，不透露案情提示。不要续写、改词、指定变量路径、加点或发放证物。'
  ];
  const input={周目:Number(b.caseChapter[4]),章节:Number(b.caseChapter.at(-1)),本楼开场:'第'+day+'天 '+dateLabel(day)+' '+period,
    ...(!closed&&{本案对象:target,关键条件:conditions}),...(repair&&{读完后的记录:repair}),本楼正文:rows,
    核对位置:'读到第'+rows.at(-1).段+'段后。若后文改变了先前的说法，引用能说明变化的原段。'};
  return [{role:'system',content:guide.join('\n')},{role:'user',content:JSON.stringify(input)}];
}

// A normalized receipt is tied to the opening and exact numbered writer rows.
// Neither actor names nor raw model commentary can be assigned as state.
export function reviewReceipt(answer,b,text,name){
  if(!reviewEligible(b)||!answer||typeof answer!=='object')return;
  const {decision,time,evidence}=answer;
  if(!validDecisions.includes(decision)||!times.includes(time)||!Array.isArray(evidence)||
    evidence.length<1||evidence.length>3||new Set(evidence).size!==evidence.length)return;
  const rows=reviewText(text,name);
  const refs=evidence.map(n=>rows.find(r=>r.段===n));
  if(refs.some(r=>!r||r.原文.length>1500))return;
  if(time!=='stay'&&!refs.some(r=>r.姓名==='旁白'))return;
  const {day,period}=b.calendarTime;
  if(closedCase(b)&&decision!=='active')return;
  if(time==='morning'&&period!=='傍晚'||time==='slot'&&period==='傍晚')return;
  if(decision==='expired'&&b.caseChapter==='Act01_Chapter01'&&(day<4||day===4&&period!=='傍晚'))return;
  return {version:1,chapter:b.caseChapter,day,period,decision,time,evidence,quotes:refs.map(r=>r.原文)};
}
export function parseReview(reply,b,text,name){
  let value;
  try{value=JSON.parse(reply?.trim())}catch{return}
  if(!value||Object.keys(value).sort().join(',')!=='decision,evidence,time,why'||
    typeof value.why!=='string'||!value.why.trim()||value.why.length>240||/[<>\r\n]/u.test(value.why))return;
  const receipt=reviewReceipt(value,b,text,name);
  if(receipt)return {receipt,why:value.why.trim()};
}
export function verifiedReview(proof,floor){
  if(proof?.version!==1)return;
  const checked=reviewReceipt(proof,floor.baseline,floor.text,floor.playerTurn?.name||floor.baseline?.greetingPlayerName);
  if(!checked||Object.keys(checked).length!==Object.keys(proof).length||
    Object.keys(checked).some(k=>JSON.stringify(checked[k])!==JSON.stringify(proof[k])))return;
  return checked;
}
