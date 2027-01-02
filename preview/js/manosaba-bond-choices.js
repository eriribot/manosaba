import {currentCase} from './manosaba-case-records.js';
import {meetingPath, meetingReveal, meetingTrust} from './manosaba-player-opening.js';
import {profileRevision} from './manosaba-profile-revision.js';
import {caseEvents} from './manosaba-case-event-data.js';

export function profileFacts(id, version, context, previousSource) {
  const facts=profileRevision(id,version);
  return facts && {...facts,caseRecord:currentCase(id,version,context,previousSource)};
}

// The localized text IDs are language-independent and survive a regenerated command rid.
// Set the day on the actual cut. Diary entries and flashbacks never add another night.
// The last flag preserves a pre-existing gameplay tick. Newly dated cuts only
// align the display and must not create extra jealousy or growth events.
export const times = {
  '0101Adv06_Narrative001':[1,'午后'], '0101Adv07_Narrative004':[1,'傍晚'],
  '0101Adv09_Narrative001':[1,'傍晚',true], '0101Adv10_Sherry001':[2,'清晨',true],
  '0101Adv16_Narrative001':[3,'傍晚'], '0101Adv18_Narrative001':[4,'清晨'],
  '0101Adv19_Narrative001':[4,'傍晚'], '0101Adv22_Narrative025':[4,'深夜'],
  '0101Adv23_Narrative001':[5,'清晨',true], '0101Adv34_Narrative001':[5,'傍晚'],
  '0101Adv35_Narrative001':[5,'深夜'], '0102Adv02_Narrative001':[6,'清晨',true],
  '0102Adv03_Narrative001':[6,'傍晚'], '0102Adv04_Narrative001':[7,'午后',true],
  '0102Adv05_Sherry001':[8,'清晨'],
  // "Several days" in 1-2 through 1-4 and 2-3 through 2-4 is game pacing.
  '0102Adv07_Narrative001':[11,'清晨'], '0102Adv14_Narrative001':[14,'傍晚'],
  '0102Adv16_Narrative001':[15,'清晨',true], '0102Adv16_Narrative042':[15,'深夜'],
  '0102Adv17_Narrative001':[16,'清晨'], '0102Adv17_Narrative010':[16,'傍晚'],
  '0102Adv18_Narrative001':[16,'深夜'], '0102Adv26_Narrative001':[17,'凌晨'],
  '0103Adv01_Narrative002':[17,'清晨',true], '0103Adv02_Narrative017':[18,'清晨'],
  '0103Adv04_Narrative001':[20,'清晨',true], '0103Adv14_Narrative001':[21,'清晨'],
  '0103Adv15_Narrative008':[21,'深夜'], '0103Adv16_Narrative009':[23,'深夜'],
  '0103Adv16_Narrative018':[24,'清晨'], '0103Adv17_Narrative001':[25,'清晨'],
  '0103Adv26_Narrative001':[25,'中午'], '0103Adv28_Narrative001':[25,'深夜'],
  '0104Adv01_Narrative016':[32,'傍晚'], '0104Adv06_Narrative001':[33,'清晨',true],
  '0104Adv12_Narrative001':[33,'中午'], '0104Adv13_Narrative001':[33,'午后'],
  '0105Adv01_Narrative001':[33,'午后'], '0105Adv05_Narrative001':[33,'傍晚'],
  '0105Adv09_Narrative001':[33,'深夜'],
  '0201Adv03_Narrative001':[1,'清晨'], '0201Adv07_Narrative001':[1,'傍晚'],
  '0201Adv09_Narrative001':[2,'清晨',true], '0201Adv10_Narrative001':[2,'傍晚'],
  '0201Adv11_Narrative001':[4,'清晨',true], '0201Adv18_Narrative001':[4,'傍晚'],
  '0201Adv19_Narrative001':[5,'傍晚'],
  '0201Adv20_Narrative001':[6,'清晨'], '0201Adv21_Narrative026':[6,'午后'],
  '0201Adv25_Narrative001':[6,'傍晚'], '0201Adv26_Narrative001':[6,'深夜'],
  '0202Adv01_Narrative002':[11,'清晨',true],
  '0202Adv03_Narrative001':[12,'清晨',true], '0202Adv11_Narrative001':[15,'清晨'],
  '0202Adv13_Narrative001':[15,'午后',true], '0202Adv18_Narrative001':[15,'傍晚',true],
  '0202Adv19_Narrative001':[15,'深夜'],
  '0203Adv01_Narrative001':[18,'午后'], '0203Adv02_Narrative001':[18,'傍晚'],
  '0203Adv03_Narrative001':[19,'午后',true], '0203Adv09_Narrative004':[22,'傍晚'],
  // Only the cut to court advances the day. The testimony about last
  // night's rain and this morning's railing is never itself a clock cue.
  '0203Adv10_Narrative001':[22,'傍晚',true], '0203Adv12_Narrative019':[23,'清晨'],
  '0203Adv14_Narrative001':[23,'深夜'], '0204Adv01_Sherry001':[24,'清晨'],
  '0204Adv02_Narrative001':[25,'清晨'], '0204Adv02_Narrative002':[25,'清晨',true],
  '0204Adv10_Narrative001':[25,'傍晚'], '0204Adv10_Narrative016':[25,'深夜'],
  '0204Adv11_Narrative001':[26,'中午'],
  '0204Adv12_Narrative010':[26,'午后'], '0204Adv13_Narrative008':[26,'傍晚'],
  '0204Adv15_Narrative001':[26,'深夜'],
  '0205Adv02_Hiro001':[1,'清晨'], '0205Adv07_Narrative001':[8,'清晨']
};

const clockIds=Object.keys(times).sort();
// A directory start has no preceding script cursor. Only consult earlier
// cuts, never a later line of the selected scene. Enter trials at the
// opening of the hearing, before any post-trial ADV or epilogue.
export function clockAtEntry(path){
  const match=/^(Act(0[12])_Chapter(0[1-6]))\/\1_(Adv|Trial)(\d+)$/u.exec(path);
  if(!match)return;
  const [,chapter,act,part,kind,number]=match;
  if(chapter==='Act02_Chapter06')return {day:1,period:'清晨'};
  let before=Number(number);
  if(kind==='Trial'){
    const hearing=caseEvents[chapter]?.events.open?.source.match(/_Adv(\d+)$/u);
    if(!hearing)return;
    before=Number(hearing[1])+1;
  }
  const cutoff=act+part+'Adv'+String(before).padStart(2,'0');
  const last=clockIds.findLast(id=>id.startsWith(act) && id<cutoff);
  if(last){
    const [day,period]=times[last];
    return {day,period};
  }
}

const awakening = {'0205Adv05_Yuki001':1,'0205Adv06_Yuki001':2,'0205Adv06_Yuki038':3};
// Chapter 6's trials sit between Adv05 and Adv06 in the fifth chapter's ending.
// Only passages already passed by the restored cursor may open the hidden dossier.
export function awakeningAtEntry(path,commands=[],cursor=0) {
  if (/^Act02_Chapter05\/Act02_Chapter05_Adv0[789]$/.test(path)) return 3;
  if (/^Act02_Chapter06\/Act02_Chapter06_Trial\d+$/.test(path)) return 1;
  if (!/^Act02_Chapter05\/Act02_Chapter05_Adv0[56]$/.test(path)) return 0;
  let stage=path.endsWith('Adv06') ? 1 : 0;
  for (const command of commands.slice(0,cursor)) {
    const id=command.params.Text?.value?.parts?.[0]?.id;
    if (Object.hasOwn(awakening,id)) stage=Math.max(stage,awakening[id]);
  }
  return stage;
}
function matchesTrack(path, id) {
  const match = /^(\d\d)(\d\d)Adv(\d+)_/.exec(id);
  return match && path === 'Act'+match[1]+'_Chapter'+match[2]+'/Act'+match[1]+'_Chapter'+match[2]+'_Adv'+match[3];
}
export function bondForCommand(path, command) {
  if (command.type !== 'PrintTextModified') return null;
  const id = command.params.Text?.value?.parts?.[0]?.id || '';
  if (path === meetingPath && id === meetingReveal) return meetingTrust;
  if (!matchesTrack(path,id)) return null;
  if (Object.hasOwn(awakening,id)) return {action:'awaken',options:{stage:awakening[id]}};
  if (Object.hasOwn(times,id)) {
    const [day,period,tick] = times[id];
    return {action:'clock',options:{day,period,alignOnly:!tick}};
  }
  return null;
}
export function bondForChoice(path, id) {
  if (!matchesTrack(path,id)) return null;
  // Hiro explicitly stays her hand on this branch. It prevents the attempt on Ema.
  if (id === '0204Adv10_Choice002') return {action:'prevent'};
  return null;
}
