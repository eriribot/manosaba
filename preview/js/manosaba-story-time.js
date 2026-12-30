// The year is a calculation convention, never a field in a save or a prompt.
// A story day is a civil day. Host timezone, DST and request duration are irrelevant.
const epoch=Date.UTC(2025,3,7);
// Version 1 recordings reached the rain hearing on the same evening.
// Keep their original cuts; only new takes opt into the overnight hearing.
export const storyTimeVersion=2;
export const hasStoryTime=state=>state?.storyTimeVersion===1 || state?.storyTimeVersion===storyTimeVersion;
const periods={凌晨:0,清晨:1,上午:1,中午:2,午后:3,下午:3,放风:3,傍晚:4,黄昏:4,晚间:4,晚上:4,夜晚:4,深夜:5};

function civilDate(day){
  if(!Number.isSafeInteger(day) || day<1)return;
  const d=new Date(epoch+(day-1)*86400000);
  if(Number.isFinite(d.getTime()))return d;
}

export function storyDate(day){
  const d=civilDate(day);
  if(!d)return;
  return {date:d.getUTCMonth()+1+'月'+d.getUTCDate()+'日',weekday:'周'+'日一二三四五六'[d.getUTCDay()]};
}

export function dateLabel(day,language='zh'){
  const value=storyDate(day);
  if(!value)return '';
  if(language==='ja')return value.date+'（'+'月火水木金土日'[(day-1)%7]+'）';
  return value.date+' '+value.weekday;
}

// Only the day counter and reached period cross a generation boundary. Ignore
// any supplied date, weekday, clock string, time from memory or model metadata.
export function storyClock(source){
  if(!civilDate(source?.day) || typeof source.period!=='string' || !Object.hasOwn(periods,source.period))return;
  const {day,period,startDay}=source;
  return {day,period,...(Number.isSafeInteger(startDay) && startDay>0 && startDay<=day && {startDay})};
}

// A previous ACU row may supply minutes only for this same day and period.
// These are coarse scene ranges, not permissions to go out during a patrol.
export function matchesStoryTime(clock,stamp){
  const d=civilDate(clock?.day);
  const fields=typeof stamp==='string' && /^(\d{4}-\d\d-\d\d) ([01]\d|2[0-3]):[0-5]\d$/u.exec(stamp);
  if(!d || !fields || fields[1]!==d.toISOString().slice(0,10))return false;
  return withinPeriod(clock.period,Number(fields[2]));
}
function withinPeriod(period,hour){
  switch(period){
    case '凌晨':return hour<6;
    case '清晨':case '上午':return hour>=6 && hour<12;
    case '中午':case '午后':case '下午':return hour>=12 && hour<17;
    case '黄昏':case '傍晚':case '晚间':case '晚上':case '夜晚':return hour>=17 && hour<22;
    case '深夜':return hour>=22;
    case '放风':return hour>=6 && hour<10 || hour>=12 && hour<15 || hour>=17 && hour<22;
    default:return false;
  }
}

// Diagnostic only. Never rewrite the story, advance the branch or infer the
// present from a diary, a witness, a parallel cut or an appointment.
export function conflictingTime(beat,clock){
  if(!beat || beat.player || beat.thought || beat.parallel || beat.memory || beat.reenact || beat.offstage ||
      beat.native || beat.speaker && beat.speaker!=='旁白' || !storyClock(clock))return false;
  const text=typeof beat.text==='string'?beat.text.trim().split(/[。！!\n]/u,1)[0]:'';
  if(/回忆|记得|曾经|当时|昨天|明天|明早|约定|提醒|闹钟|日记|录[音像]|回放|预告|计划|规定|假如|如果|还没|[？?「“]/u.test(text))return false;
  const now=/^(?:今天是|现在是|此刻是|日期[为是]|(?:手机(?:屏幕)?|屏幕|电子钟|时钟)(?:顶端|上)?(?:显示[着的]?|跳动着|标明)[的为是]*)[，,：:\s]*/u.exec(text);
  if(!now)return false;
  const claim=text.slice(now[0].length);
  const today=storyDate(clock.day);
  const date=/^(?:\d{4}[年/-])?(\d{1,2})[月/-](\d{1,2})(?:日|号)?[，,（(\s]*/u.exec(claim);
  if(date && Number(date[1])+'月'+Number(date[2])+'日'!==today.date)return true;
  let rest=claim.slice(date?.[0].length || 0);
  const weekday=/^(?:星期|周)([一二三四五六日天])[，,）)\s]*/u.exec(rest);
  if(weekday && '周'+(weekday[1]==='天'?'日':weekday[1])!==today.weekday)return true;
  rest=rest.slice(weekday?.[0].length || 0);
  // Compare the hour, not the adjective. 下午五点 and 傍晚五点 are both 17:00.
  const named=/^(凌晨|清晨|早上|上午|中午|午后|下午|傍晚|黄昏|晚上|深夜)(十一|十二|[一二三四五六七八九十两]|[01]?\d|2[0-3])(?:点|时|[:：][0-5]\d)/u.exec(rest);
  if(named){
    const n=named[2].replace('两','二');
    let h=/^\d/u.test(n)?Number(n):['零','一','二','三','四','五','六','七','八','九','十','十一','十二'].indexOf(n);
    if(h<12 && /中午|午后|下午|傍晚|黄昏|晚上|深夜/u.test(named[1]))h+=12;
    return !withinPeriod(clock.period,h);
  }
  const hour=/^([01]?\d|2[0-3])[:：][0-5]\d(?!\d)/u.exec(rest);
  return !!hour && !withinPeriod(clock.period,Number(hour[1]));
}

// Admission to a scene is handled by the branch/booking code. This only dates
// an already confirmed jump. Relative chapters have a pacing budget, not an
// automatic deadline. A late branch never rewinds to meet a nominal date.
const jumps={
  Act01_Chapter01:[5,'清晨'],
  Act01_Chapter02:[16,'傍晚',10],
  Act01_Chapter03:[25,'清晨',8],
  Act01_Chapter04:[33,'清晨',7],
  Act01_Chapter05:[33,'午后'],
  Act02_Chapter01:[6,'午后'],
  Act02_Chapter02:[15,'午后'],
  Act02_Chapter03:[22,'傍晚',6],
  Act02_Chapter04:[26,'午后',2],
};

export function incidentClock(target,from,chapter,version=storyTimeVersion){
  from=storyClock(from);
  if(!from)return;
  // Act 2 ch.5 begins with the last rewind. It still uses act 2's files.
  if(target==='Act02_Chapter05')return {day:1,period:'清晨'};
  if(!Object.hasOwn(jumps,target))return;
  const [planned,period,days]=jumps[target];
  // Ch.4 starts at breakfast, visits the rooms the following day, then
  // reaches the elevator at noon the day after. V1 started one day earlier.
  const span=version===1 && target==='Act02_Chapter04'?3:days;
  const passed=periods[from.period]>periods[period];
  let day=Math.max(planned,from.day+Number(passed));
  if(span!==undefined){
    const start=chapter===target?from.startDay:from.day+Number(from.period!=='凌晨');
    if(start)day=Math.max(day,start+span);
  }
  // D12 is Friday. The first eligible Monday is D15. If the player stayed
  // past the afternoon, keep the weekly rhythm on this branch.
  if(target==='Act02_Chapter02')day+=(7-(day-1)%7)%7;
  return {day,period};
}

// The meeting after the midnight hearing is later that same calendar morning.
export function morningDay(chapter,clock){
  return Math.max(chapter==='Act01_Chapter01'?6:1,clock.day+Number(clock.period!=='凌晨'));
}

// Only the fixed discoveries have a mandatory weekday/day gate. A guessed
// duration ("several days") is never a reason to reject a changed branch.
export function incidentDue(chapter,clock){
  if(!['Act01_Chapter01','Act02_Chapter01','Act02_Chapter02'].includes(chapter))return true;
  const target=incidentClock(chapter,clock,chapter);
  return !!target && target.day===clock.day && periods[target.period]===periods[clock.period];
}

// The bell, not the announcement of a future trial, changes the time.
export function hearingClock(chapter,key,{day,period},version=storyTimeVersion){
  if(version===storyTimeVersion){
    // The warden gives them about 90 minutes until midnight (1-2 Adv18).
    if(chapter==='Act01_Chapter02' && key==='lounge')return {day,period:'深夜'};
    if(chapter==='Act01_Chapter04' && key==='provisional' && periods[period]<periods.午后)
      return {day,period:'午后'};
    // From the evening report to the hearing after confinement (2-3
    // Adv12–13). Neither a witness nor a second read can advance the day.
    if(chapter==='Act02_Chapter03' && key==='summon')return {day:day+1,period:'清晨'};
    if(chapter==='Act02_Chapter04' && key==='outcome')return {day,period:'深夜'};
  }
  if(key==='summon'){
    if(chapter==='Act01_Chapter02')return {day:day+1,period:'凌晨'};
    if(chapter==='Act02_Chapter05')return;
    const bell=chapter==='Act01_Chapter03' || chapter==='Act01_Chapter04'?'中午':'傍晚';
    return {day,period:periods[period]>periods[bell]?period:bell};
  }
  if(key==='outcome' && /^Act0[12]_Chapter0[123]$/.test(chapter))
    return {day,period:period==='凌晨'?'凌晨':'深夜'};
}
