import {caseEvents} from './manosaba-case-event-data.js';
import {mvuVariables} from './manosaba-case-events.js';

// These localized text IDs explicitly identify the Sabbath or the summoning of the Great Witch.
// Earlier mentions of class ceremonies, exchanging phone IDs, and the doll ritual are unrelated.
const disclosures = new Map([
  ['Act01_Chapter02/Act01_Chapter02_Adv04',['0102Adv04_Margo013']],
  ['Act02_Chapter01/Act02_Chapter01_Adv13',['0201Adv13_Sherry005','0201Adv13_Hiro011','0201Adv13_Hiro022']],
  ['Act02_Chapter04/Act02_Chapter04_Adv16',['0204Adv16_Margo001','0204Adv16_Margo004']],
  ['Act02_Chapter05/Act02_Chapter05_Adv02',['0205Adv02_Choice001','0205Adv02_Choice002',
    '0205Adv02_Narrative029','0205Adv02_Narrative030','0205Adv02_Narrative036']],
  ['Act02_Chapter05/Act02_Chapter05_Adv04',['0205Adv04_Hiro004','0205Adv04_Narrative007']],
  ['Act02_Chapter05/Act02_Chapter05_Adv05',['0205Adv05_Hiro001']],
  ['Act02_Chapter05/Act02_Chapter05_Bad01',['0205Bad01_Narrative002']],
  ['Act02_Chapter05/Act02_Chapter05_Trial00',['0205Trial00_Hiro004','0205Trial00_Hiro009']],
  ['Act02_Chapter05/Act02_Chapter05_Trial09',['0205Trial09_Hiro117']]
]);
export function disclosesRitual(path,id) {
  return disclosures.get(path)?.includes(id) === true;
}
export function heardMeruruSecret(dossier) {
  const secrets = dossier?.prisoners?.Meruru?.confided_secrets;
  return Array.isArray(secrets) && secrets.includes('曾被大魔女当作实验体收留，也是这场监牢仪式的幕后执行者');
}

// Entry into a chapter isn't entry into every scene of that chapter. Compare
// only reached events on this branch with the first native disclosure, even
// if a time skip omitted the entire conversation. A sighting uses its parent
// discovery's script location, without inheriting any of its fate changes.
const firstDisclosure = {
  Act01_Chapter02:{scene:'Adv04',line:181},
  Act02_Chapter01:{scene:'Adv13',line:99},
};
export function branchRitualKnown({progress,dossier,book}={}) {
  if (dossier?.globals?.ritualKnown===true || heardMeruruSecret(dossier)) return true;
  const chapter=progress?.chapter, events=caseEvents[chapter]?.events;
  if (!events) return false;
  if (!firstDisclosure[chapter]) return chapter!=='Act01_Chapter01';
  if (chapter==='Act01_Chapter02' && book?.Profile?.Margo===2) return true;
  const gate=firstDisclosure[chapter];
  return (progress.done || []).some(key=>{
    const event=events[key.replace(/^sighting/u,'discovery')];
    if (!event || !event.source.startsWith(chapter+'/'+chapter+'_')) return false;
    const scene=event.source.split('_').at(-1);
    return /^Trial\d+$/u.test(scene) || /^Adv\d+$/u.test(scene) &&
      (scene>gate.scene || scene===gate.scene && event.line>=gate.line);
  });
}

// The book is readable after disclosure. Starting its special hearing is
// separate and cannot interrupt an investigation or the ordinary trial.
export function ritualAccess(run,branch) {
  const ritualKnown=branch ? branchRitualKnown(branch) : Boolean(run?.ritualKnown);
  let canHoldHearing=Boolean(ritualKnown && run?.canSave && !run.busy && !run.flow.pending);
  if (canHoldHearing && branch) {
    const {mode,phase}=mvuVariables(branch).chapter_manager;
    // The post-trial night is a daily scene, but the special hearing must
    // still wait until the ordinary case's chapter has been left.
    canHoldHearing=mode==='日常' && phase==='日常' && !branch.progress?.done?.includes('outcome');
  }
  return {ritualKnown,canHoldHearing};
}

// The AI can play the disclosure itself before the next indexed event. This
// stores just the knowledge flag, never a profile update or a completed seat.
export function ritualDisclosureStep(state,beat) {
  if (!firstDisclosure[state?.progress?.chapter] || !state.dossier?.globals || !beat?.text ||
      beat.player || beat.thought || beat.text.startsWith('（') || branchRitualKnown(state)) return state;
  const text=beat.text;
  if (/假如|如果|也许|假设|听说|传闻|梦见|回忆|猜测|万一|并非|从未|没有|尚未/u.test(text)) return state;
  // Sherry identifies the image with a rhetorical question in 0201Adv13.
  if (/不是/u.test(text) && !(/^(?:橘雪莉|雪莉|Sherry)$/u.test(beat.speaker) &&
      /这画的不是.{0,10}魔女安息仪式.{0,3}吗[?？]/u.test(text))) return state;
  const name=/魔女(?:的)?安息(?:日|仪式)|Sabbath/iu.test(text);
  const image=/图解|图案|插图|图画|壁画|这幅图|书中|书上|画的|召唤大魔女/u.test(text);
  if (!name || !image) return state;
  if (/[?？]/u.test(text) && !/^(?:宝生玛格|玛格|Margo|橘雪莉|雪莉|Sherry)$/u.test(beat.speaker)) return state;
  const dossier={...state.dossier,globals:{...state.dossier.globals,ritualKnown:true}};
  return {...state,dossier};
}

// These scenes have one entry and no choices or jumps between their first disclosure and exit.
const linearRevelations = new Set(['Act01_Chapter02/Act01_Chapter02_Adv04',
  'Act02_Chapter01/Act02_Chapter01_Adv13','Act02_Chapter04/Act02_Chapter04_Adv16']);
export function restoredRitualKnowledge(saved,track,{journey,ritualEnding}={}) {
  if (ritualEnding || heardMeruruSecret(saved.flow?.dossier)) return true;
  if (typeof saved.ritualKnown === 'boolean') return saved.ritualKnown;
  // A full playthrough earns this revision after Margo's line. A direct scene can preload it.
  if (journey && saved.trial?.book?.Profile?.Margo === 2) return true;
  const row = saved.row;
  if (!row?.id) return false;
  if (disclosesRitual(row.path,row.id)) return true;
  if (track?.path !== row.path || !linearRevelations.has(row.path)) return false;
  const first = disclosures.get(row.path)[0];
  let passed = false;
  for (const command of track.commands) {
    const id = command.params.Text?.value?.parts?.[0]?.id;
    if (id === first) passed = true;
    if (id === row.id) return passed;
  }
  return false;
}
