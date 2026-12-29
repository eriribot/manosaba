import {actorId,actorNames,resolveFaceFor,validFaceFor} from './manosaba-ai-protocol.js';

// These directions are strong overlays. Correct them only when the same
// printed beat explicitly describes mild illness, recovery or sleepy shyness.
const recovery=/(?:病后初愈|病刚好|刚退烧|退了烧|睡眼惺忪|气色[^，。！？]{0,12}(?:红润|好转|好多了)|脸色[^，。！？]{0,8}恢复|只是(?:有点|有些|略显)?(?:困倦|疲惫|害羞))/gu;
const crisis=/(?:惊恐|惊惧|惊骇|恐惧|吓得|骇然|骇得|绝望|濒死|失去(?:了)?意识|昏厥|晕厥|昏倒|晕倒|失神|崩溃|黑化)/u;
const names=[...actorNames].map(([id,full])=>[id,full.replace(/^(?:樱羽|二阶堂|莲见|泽渡|紫藤|橘|城崎|佐伯|黑部|远野|宝生|冰上|夏目|月代)/u,'')]);

function ordinaryLook(beat,id) {
  if (!id || beat.player || crisis.test(beat.text)) return false;
  for (const match of beat.text.matchAll(recovery)) {
    if (beat.speaker!=='旁白') return actorId(beat.speaker)===id && !names.some(([other,name])=>other!==id && beat.text.includes(name));
    const prefix=beat.text.slice(0,match.index);
    let nearest=-1,subject;
    for(const [other,name] of names){
      const at=prefix.lastIndexOf(name);
      if(at>nearest){nearest=at;subject=other;}
    }
    if(subject===id) return true;
  }
  return false;
}

function controlForBeat(row,beat) {
  if (!['表情','神态','脸色'].includes(row.head)) return row;
  const [who,look]=row.args;
  if (!['病态','脸色发白'].includes(look) || !ordinaryLook(beat,actorId(who))) return row;
  return {...row,args:[who,look==='病态'?'困扰':'平复']};
}

function restoreRecoveredFace(stage,beat) {
  if(stage.mode!=='日常' || stage.reenact || beat.player) return;
  for(const row of [...stage.cast.values(),...stage.panels]) {
    if(row.reaction!=='脸色发白' && row.face!=='病态') continue;
    const id=row.id ?? row.rendered;
    if(!ordinaryLook(beat,id)) continue;
    const name=actorNames.get(id);
    if(row.face==='病态') stage.directVisible('表情',[name,'困扰']);
    if(row.reaction==='脸色发白') stage.directVisible('神态',[name,'平复']);
  }
}

// The director may attach a reaction to the preceding player line. If an
// offstage actor is explicitly introduced by the next narration and speaks
// immediately after it, show the face on that introduction. Never invent an
// entrance from an isolated name, a remote voice or a future scene.
function narratedEntrance(control,rows,index,stage) {
  if(control.head!=='表情' || stage.mode!=='日常' || stage.caseStill || stage.reenact || stage.panels.length)return;
  const [name,face]=control.args, id=actorId(name);
  if(!id || stage.cast.has(id) || !validFaceFor(id,resolveFaceFor(id,face)))return;
  const at=index+Number(Boolean(rows[index].player)), intro=rows[at], next=rows[at+1];
  if(intro?.speaker!=='旁白' || intro.player || actorId(next?.speaker)!==id ||
    next.player || next.thought || next.options?.画外 || next.options?.形态==='魔女')return;
  const first=intro.text.trim().split(/[。！？]/u)[0];
  if(![actorNames.get(id),names.find(([key])=>key===id)?.[1]].some(n=>n && first.startsWith(n)))return;
  if(!/呼喊|喊|开口|叫道|出声|跑来|走近|冲上|站了出来/u.test(first) ||
    /没有|并未|不曾|曾经|如果|假如|想起|回忆|梦见|直播|手机|屏幕|电话|广播|门外|远处|录音|耳机|画外/u.test(first))return;
  return {at,id,control};
}

// A few old replies cached a template instead of the deputy's directions.
// Restore only unambiguous, visible actions by the booked girl. No new API
// calls during replay, no changes to a usable sheet or to the saved message.
export function recoverBondFace(stage,id,text){
  const name=actorNames.get(id);
  if(!name || !stage.cast.has(id) || stage.mode!=='日常' || stage.reenact || stage.caseStill ||
     !text.startsWith(name))return;
  const action=text.slice(name.length).split(/[。！？「『]/u)[0];
  if(/没有|没再|并未|不曾|忍住|如果|假如|想起|似乎|仿佛|过去|当年|回忆|曾经|他说|男主/u.test(action))return;
  const face=/露出(?:了)?(?:一丝|一点|一抹)?微笑|微笑起来|笑出声|轻笑了/u.test(action)?'微笑':
    /闭上(?:了)?(?:眼睛|双眼)|合上(?:了)?双眼/u.test(action)?'闭眼':
    /微怔|怔住|愣住|瞪大(?:了)?眼/u.test(action)?'惊讶':
    /眉眼(?:缓缓)?舒展|神色(?:恢复|重归)平静/u.test(action)?'平静':undefined;
  if(face && validFaceFor(id,face))stage.directVisible('表情',[name,face]);
}

export function* contextualFaceRows(rows,stage) {
  let pending=[];
  let entrance;
  for(const [index,beat] of rows.entries()) {
    if(beat.kind==='control'){pending.push(beat);continue;}
    for(const control of pending){
      const entry=narratedEntrance(control,rows,index,stage);
      if(entry){entrance=entry;continue;}
      yield stage.mode==='日常'?controlForBeat(control,beat):control;
    }
    pending=[];
    if(entrance?.at===index){
      const {id,control}=entrance;
      if(!stage.caseStill && stage.mode==='日常' && !stage.reenact){
        stage.directActor(id,{表情:controlForBeat(control,beat).args[1]});
      }
      entrance=undefined;
    }
    restoreRecoveredFace(stage,beat);
    const opt=beat.options;
    if(stage.mode==='日常' && (opt?.神态==='脸色发白' || opt?.表情==='病态') && ordinaryLook(beat,actorId(beat.speaker))){
      yield {...beat,options:{...opt,...(opt.神态==='脸色发白' && {神态:'平复'}),...(opt.表情==='病态' && {表情:'困扰'})}};
    }else yield beat;
  }
  yield* pending;
}
