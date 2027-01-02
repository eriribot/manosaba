// The engine's narrow writer context stays internal. This is the only
// translation to the message variables shown by Tavern Helper.
import {publicPlayer} from './player-state.mjs';
import {isLoungeCaption,loungeBrief,loungeTitle} from './manosaba-lounge.js';
import {storyDate} from './manosaba-story-time.js';

// The stage runs in an iframe, so its Object.prototype differs from the host's.
export function plain(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const proto = Object.getPrototypeOf(value);
  return !proto || Object.getPrototypeOf(proto) === null;
}

export function writableScene(vars) {
  return plain(vars) && (vars.stat_data===undefined || (plain(vars.stat_data) &&
    (vars.stat_data.魔裁百破===undefined || plain(vars.stat_data.魔裁百破)) &&
    (vars.stat_data.manosaba===undefined || plain(vars.stat_data.manosaba))));
}

// Only these public fields can cross the floor boundary in either direction.
export function sceneFields(value) {
  if (!plain(value?.chapter_manager) || !plain(value?.trial_state)) return null;
  const {playthrough,chapter,phase,mode} = value.chapter_manager;
  if(mode!==undefined && !['日常','查证','庭审'].includes(mode))return null;
  const {active_case,prevented,can_open,open,debating,evidence_unlocked} = value.trial_state;
  if (![1,2].includes(playthrough) || !Number.isSafeInteger(chapter) || typeof phase !== 'string' ||
      !(active_case === null || typeof active_case === 'string') ||
      ![prevented,can_open,open,debating].every(flag => typeof flag === 'boolean') || !plain(evidence_unlocked)) return null;
  const ids = Object.keys(evidence_unlocked).sort();
  if (!ids.every(id => /^\d+-\d+$/.test(id) && Number.isSafeInteger(evidence_unlocked[id]) && evidence_unlocked[id] > 0)) return null;
  const player=publicPlayer(value.player);
  const {day,period,ap,stage}=value.chapter_manager;
  const current=playthrough===1 && chapter===1 && phase==='日常' && typeof stage==='string' &&
    (isLoungeCaption(stage) || /^(?:Adv(?:0[5-9]|1\d|2[0-2]) · [\u4e00-\u9fff]{2,12}|自由行动|活动中)$/u.test(stage))?{stage}:{};
  const calendar=Number.isSafeInteger(day) && day>0 && typeof period==='string' && period.length<=12 &&
    Number.isInteger(ap) && ap>=0 && ap<=1 ? {day,period,ap} : {};
  const {part,beat,phone}=value.chapter_manager.lounge || {};
  if(current.stage && Number.isInteger(part) && loungeTitle(part) && current.stage==='Adv05 · '+loungeTitle(part) &&
     loungeBrief(part,beat)?.loungeBeat===beat && [0,1,2].includes(phone))
    current.lounge={part,beat,phone};
  return {...(player && {player}),chapter_manager:{playthrough,chapter,...(mode && {mode}),phase,...current,...calendar},
    trial_state:{active_case,prevented,can_open,open,debating,evidence_unlocked:Object.fromEntries(ids.map(id=>[id,evidence_unlocked[id]]))}};
}

const people={Ema:'樱羽艾玛',Hiro:'二阶堂希罗',Sherry:'橘雪莉',Hanna:'远野汉娜',AnAn:'夏目安安',
  Noah:'城崎诺亚',Leia:'莲见蕾雅',Meruru:'冰上梅露露',Margo:'宝生玛格',Coco:'泽渡可可',
  Miria:'佐伯米莉亚',Alisa:'紫藤亚里沙',Nanoka:'黑部奈叶香',Yuki:'月代雪'};
const links={Sherry_Hanna:'雪莉与汉娜',Ema_Hiro:'艾玛与希罗',AnAn_Noah:'安安与诺亚'};
function social(value) {
  const 好感={},百合={};
  const metrics={信任:{},警戒:{},独占欲:{},心锁已解:{}};
  const score=n=>Number.isFinite(n) && n>=0 && n<=100;
  for(const [id,name] of Object.entries(people)){
    const n=value?.affection?.[id];
    if(score(n))好感[name]=n;
    const m=value?.metrics?.[id];
    if(!plain(m) || ![m.trust,m.vigilance,m.obsession].every(score) ||
        !Number.isInteger(m.gates) || m.gates<0 || m.gates>3)continue;
    metrics.信任[name]=m.trust;
    metrics.警戒[name]=m.vigilance;
    metrics.独占欲[name]=m.obsession;
    metrics.心锁已解[name]=m.gates;
  }
  for(const [key,label] of Object.entries(links)){
    const row=value?.yuri?.[key];
    if(score(row?.value) && typeof row.frozen==='boolean')百合[label]={百合值:row.value,冻结:row.frozen};
  }
  return {好感,百合,...(Object.keys(metrics.信任).length && metrics)};
}

export function baipoRecord(value,view={}) {
  const scene=sceneFields(value);
  if(!scene)throw new TypeError('无法识别舞台的公开进度');
  const {player,chapter_manager:c,trial_state:t}=scene;
  const room=view.stageMode==='审判庭'?'审判庭':view.background;
  const 地点=typeof room==='string' && room.length<=48 && !/[\\/<>\r\n]/.test(room)?room:'';
  const 行程={周目:c.playthrough,章节:c.chapter,模式:c.mode??(t.open?'庭审':'日常'),进度:c.stage || c.phase,
    ...(c.day && {天数:c.day,时段:c.period,行动点:c.ap}),地点};
  // The unbound template also feeds the world's static initial variables.
  // Only a real branch with a read cursor has a current date to publish.
  const today=value.nodeId && Number.isSafeInteger(value.caseBeat) && value.caseBeat>=0 && storyDate(c.day);
  if(today)Object.assign(行程,{日期:today.date,星期:today.weekday});
  if(c.lounge)行程.会客厅={小节:c.lounge.part,本节已完成步数:c.lounge.beat,
    已找到手机:c.lounge.phone>=1,已核对身份:c.lounge.phone===2};
  const p=player?.stats;
  const 主角=p?{五维:{知识:p.knowledge,勇气:p.guts,灵巧:p.proficiency,体贴:p.kindness,魅力:p.charm},
    居所:player.room,处境:player.status_note}:undefined;
  const 案卷={当前案件:t.active_case??'',已阻止案件:t.prevented,可以开庭:t.can_open,
    开庭中:t.open,质证中:t.debating,证物版本:t.evidence_unlocked};
  const changes={};
  for(const [id,state] of Object.entries(view.caseEffects?.states||{})){
    if(!/^(1-[1-5]|2-[1-4])$/u.test(id)||+id[0]!==c.playthrough||+id[2]>c.chapter)continue;
    if(state==='resolved'||state==='expired')changes[id]=state==='resolved'?'原案已化解':'时机已过，结果待核';
  }
  if(Object.keys(changes).length)案卷.蝴蝶效应=changes;
  const 阅读位置={分支:value.nodeId??'',对白序号:value.caseBeat??-1};
  return {行程,...(主角 && {主角}),案卷,关系:social(view.relationships),阅读位置};
}

// Only retire the exact unused defaults of the former embedded book. In
// particular, ordinary calendars, changed contacts and third-party data survive.
const retired=['game_mode','chapter_manager','world_info','protagonist','contact','calendar'];
const keys=(o,list)=>plain(o) && Object.keys(o).length===list.length && list.every(k=>Object.hasOwn(o,k));
export function oldTemplate(data) {
  const {game_mode,chapter_manager:c,world_info:w,protagonist:p,contact,calendar:a}=data||{};
  return game_mode==='1' && keys(c,['enabled','playthrough','chapter','stage','scene_name']) && c.enabled===true &&
    keys(c.stage,['phase']) && keys(w,['time','location','environment']) &&
    keys(w.time,['current_time','day']) && w.time.current_time==='08:00' &&
    keys(w.location,['district','detailed_location']) && w.location.district==='监牢洋馆' &&
    keys(w.environment,['weather','period']) && w.environment.weather==='晴朗' &&
    keys(p,['evidence']) && keys(p.evidence,[]) && keys(contact,[]) &&
    keys(a,['year','month','current_day','days']) && a.year===2024 && a.month===4 && a.current_day===6 && keys(a.days,[]);
}

// Match the loaded MVU object schema, leaving unrelated schema flags alone.
function describe(value,flexible=false){
  if(!plain(value))return {type:typeof value,required:true};
  return {type:'object',properties:Object.fromEntries(Object.entries(value)
    .map(([k,v])=>[k,describe(v,['好感','百合','信任','警戒','独占欲','心锁已解','证物版本','蝴蝶效应'].includes(k))])),
    extensible:flexible,recursiveExtensible:false,required:true};
}
function previousMirror(data,key){
  const value=data?.[key];
  if(!plain(value))return false;
  if(key==='manosaba' && sceneFields(value))return true;
  return typeof value.nodeId==='string' && Number.isSafeInteger(value.caseBeat) &&
    (key==='manosaba' ? keys(value,['nodeId','caseBeat']) : plain(value.affection) && plain(value.yuri));
}
function replaceRoot(data,record,retire,source=data){
  const out={...data};
  if(retire)for(const key of retired)delete out[key];
  for(const key of ['manosaba','manosaba_relations']){
    if(previousMirror(source,key))delete out[key];
  }
  out.魔裁百破=record;
  return out;
}

export function publishVariables(vars,record){
  if(!writableScene(vars))throw new TypeError('楼层的变量容器无法兼容，已保留原值');
  const retire=Object.hasOwn(vars.initialized_lorebooks??{},'魔裁百破 · 酒馆演出') &&
    oldTemplate(vars.stat_data) && (!vars.display_data || oldTemplate(vars.display_data));
  // The helper is allowed to mutate its return value. Keep the comparison
  // snapshot independent so a changed write cannot pass its own readback.
  const result={...vars,stat_data:replaceRoot(vars.stat_data,structuredClone(record),retire)};
  if(plain(vars.display_data) && writableScene({stat_data:vars.display_data}))
    result.display_data=replaceRoot(vars.display_data,structuredClone(record),retire);
  if(vars.schema?.type==='object' && plain(vars.schema.properties))
    result.schema={...vars.schema,properties:replaceRoot(vars.schema.properties,describe(record),retire,vars.stat_data)};
  return result;
}
