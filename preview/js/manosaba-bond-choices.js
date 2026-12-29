import {currentCase} from './manosaba-case-records.js';
import {meetingPath, meetingReveal, meetingTrust} from './manosaba-player-opening.js';
import {profileRevision} from './manosaba-profile-revision.js';

export function profileFacts(id, version, context, previousSource) {
  const facts=profileRevision(id,version);
  return facts && {...facts,caseRecord:currentCase(id,version,context,previousSource)};
}

// The localized text IDs are language-independent and survive a regenerated command rid.
// These spoken/narrated transitions are verified against the matching .nani and scenario track.
const times = {
  '0101Adv09_Narrative001':['放风'], '0101Adv10_Sherry001':['清晨',true],
  '0101Adv23_Narrative001':['清晨',true], '0102Adv02_Narrative001':['清晨',true],
  '0102Adv04_Narrative001':['放风',true], '0102Adv16_Narrative001':['清晨',true],
  '0103Adv01_Narrative002':['放风',true], '0103Adv04_Narrative001':['清晨',true],
  '0104Adv06_Narrative001':['清晨',true], '0201Adv09_Narrative001':['清晨',true],
  '0201Adv11_Narrative001':['清晨',false,4], '0202Adv01_Narrative002':['清晨'],
  '0202Adv03_Narrative001':['清晨',true], '0202Adv13_Narrative001':['放风'],
  '0202Adv18_Narrative001':['黄昏'], '0203Adv03_Narrative001':['放风',true],
  '0203Adv10_Narrative001':['放风'], '0204Adv02_Narrative002':['放风',true]
};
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
    const [period,nextDay=false,day] = times[id];
    return {action:'clock',options:{period,nextDay,day}};
  }
  return null;
}
export function bondForChoice(path, id) {
  if (!matchesTrack(path,id)) return null;
  // Hiro explicitly stays her hand on this branch. It prevents the attempt on Ema.
  if (id === '0204Adv10_Choice002') return {action:'prevent'};
  return null;
}
