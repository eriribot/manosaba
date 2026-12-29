import {ambient, music} from './manosaba-ai-vocabulary.js';
import {caseScore} from './manosaba-case-score-data.js';
import {caseEvents} from './manosaba-case-event-data.js';

const channel = name => /^Ambi_/u.test(name) ? 'ambient' : 'music';
const trackId = name => name?.replace(/_(Loop|Intro)$/u,'');
const labels = new Map([...Object.entries(music), ...Object.entries(ambient)].map(([name,id])=>[id,name]));
const soundCommand = row => row.type==='PlayBgm' || row.type==='StopBgm';
const print = row => row.type==='PrintTextModified' || row.type==='PrintDebateText';

export function caseScoreFor({chapter,key}) {
  const group = Object.hasOwn(caseScore,chapter) && caseScore[chapter];
  if (!group || typeof key!=='string') return;
  const cue = key.replace(/^sighting(?=\d*$)/u,'discovery');
  if (Object.hasOwn(group,cue)) return group[cue];
}

// Shorter AI dialogue can reach a native exit before the nominal row count.
// In Adv17 the still is gone before the phone, while Adv20 keeps the review
// frame up when the photograph is collected.
export function pastCaseShot(held, marker) {
  const shot=caseScoreFor(held);
  if(!shot?.hide || held.chapter!==marker.chapter)return false;
  const event=caseEvents[marker.chapter].events[marker.key];
  return event?.source===shot.source && event.line>shot.hide.line;
}

// Neutralize competing director music only after this event was accepted. The
// current printed beat is delimited by the preceding print, not a source line.
export function playCaseAudio(score, state, commands, emit) {
  const channels = ['ambient','music'].filter(k=>score[k] || score.stop?.[k]);
  if(!channels.length)return;
  const start=commands.findLastIndex(print)+1;
  for(let i=commands.length-1;i>=start;i--){
    const row=commands[i];
    if(!soundCommand(row) || !channels.includes(channel(row.params.BgmPath?.value)))continue;
    commands.splice(i,1);
  }
  for(let i=start;i<commands.length;i++) commands[i].line=i;
  const both=score.stop?.music && score.stop?.ambient &&
    score.stop.music.line===score.stop.ambient.line && !score.stop.music.BgmPath;
  if(both){
    const {line,...params}=score.stop.music;
    emit('StopBgm',params);
  }
  for(const kind of channels){
    const last=commands.findLast(c=>soundCommand(c) && (!c.params.BgmPath?.value || channel(c.params.BgmPath.value)===kind));
    const previous=last?.type==='PlayBgm' ? last.params.BgmPath.value : undefined;
    const stop=score.stop?.[kind];
    if(!both && stop && previous){
      const {line,...params}=stop;
      emit('StopBgm',{...params,BgmPath:previous});
    }
    const cue=score[kind];
    state[kind]=labels.get(trackId(cue?.BgmPath)) || '无';
    if(!cue || (!stop && trackId(previous)===trackId(cue.BgmPath)))continue;
    const {line,...params}=cue;
    // The engine resolves the stem to the original loop. Retain the authored
    // intro explicitly (the finale uses an intro from a different track).
    emit('PlayBgm',{...params,BgmPath:trackId(params.BgmPath)});
  }
}
