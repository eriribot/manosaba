import {caseEvents} from './manosaba-case-event-data.js';
import {investigationView} from './manosaba-investigation.js';

export const crossExamine='【导演指令：庭审/开始质证 开启本案第一轮质证。】';

// These are public procedural steps, never a discovery, testimony, vote or
// verdict. The presence of a picture alone cannot establish anyone's fate.
const announcements={
  Act01_Chapter01:'今晚举行魔女审判。搜查时间有限，请各自安排。',
  Act01_Chapter02:'这次破例，魔女审判定在今晚零点。各位，时间可不等人。',
  Act01_Chapter03:'正午举行魔女审判。到时候，请各位准时到场。',
  Act01_Chapter04:'正午开庭。搜查期间，暂时解除外出限制。',
  Act01_Chapter05:'准许重审。只给各位一点时间重新调查。',
  Act02_Chapter01:'魔女审判前，先进行一轮投票。',
  Act02_Chapter02:'和上回一样，开庭前先进行投票。请各位想好自己的选择。',
  Act02_Chapter03:'审判前照例要进行投票。请各位先听取现场报告。',
  Act02_Chapter04:'接到通知后，众人赶往审判庭。'
};

export function mandatoryCaseSteps(state){
  if(!state)return [];
  const {chapter,done}=state.progress,events=caseEvents[chapter]?.events;
  if(!events || state.dossier?.globals?.prevented_cases?.[chapter] ||
    done.some(key=>['rescue','open','provisional','verdict','outcome'].includes(key)))return [];
  const reached=new Set(done),steps=[];
  const add=(key,speaker,text,room)=>{
    if(!events[key] || reached.has(key) || !events[key].requires.every(id=>reached.has(id)))return;
    reached.add(key);
    steps.push({key,speaker,text,room});
  };
  const first=chapter.startsWith('Act01_');
  if(events.discovery){
    if(!reached.has('discovery') || events.discovery2 && !reached.has('discovery2'))return [];
    add('report','','阳台上的目击者向大家报告了中庭的情况。');
    add('lounge','','手机同时响了起来。典狱长发来集合通知，要求所有人立刻前往会客厅。');
    add('announce',chapter==='Act02_Chapter04'?'':'典狱长',announcements[chapter]);
    if(first){
      add('investigate','','众人分头搜查。摊开地图，决定先去哪里。');
      // Finishing the last stop grants the summons, never a verdict.
      if(!reached.has('summon') && !investigationView(state)?.complete)return steps;
    }else{
      // The second playthrough retains its own choices. Never cast a vote
      // for the player or invent a result to force a hearing.
      add('preVote','典狱长','请各位指出自己最怀疑的人选。');
      if(!reached.has('summon') && chapter!=='Act02_Chapter04')return steps;
    }
  }else if(!reached.has('summon'))return [];
  add('summon','',first?'钟声响遍监牢。搜查结束，所有人前往审判庭。':'钟声响遍监牢。众人应召前往审判庭。','审判庭');
  add('enter','','众人走进审判庭，各自站到席位前。','审判庭');
  add('bell','','钟声在审判庭内回荡。');
  add('open',chapter==='Act02_Chapter05'?'二阶堂希罗':'典狱长','魔女审判，现在开庭！');
  return steps;
}
