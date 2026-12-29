// MieMie cutaways belong to the audience. They have their own cast and
// sound, and never pass through the main dialogue/event interpreter.
import {actorId,actorNames,portraitFaceLabels,sideLenses,sideMusic,sideSounds} from './manosaba-ai-protocol.js';
import {FloorStaging} from './manosaba-ai-staging.js';
import {music,scenes,sceneAliases,sfx,arrivalRoom} from './manosaba-ai-vocabulary.js';

function room(name){
  const place=name?.replace(/(?:门前|门口|前方|前|里|内)$/u,'');
  // The dark desk with two CRTs is the available control room background.
  if(/^(?:管理室|监控室|控制室)$/u.test(place))return '地下研究室';
  const key=Object.hasOwn(sceneAliases,place)?sceneAliases[place]:place;
  return key!=='审判庭' && Object.hasOwn(scenes,key)?key:undefined;
}
function cutLocation(line){
  const cue=/^(?:同一时刻|与此同时|同一时间|另一边|此刻)[，。,\s]*(?:在)?([^，。！？]{1,32})/u.exec(line)?.[1];
  if(cue){
    const end=cue.replace(/(?:门前|门口|前方|前|里|内)$/u,'');
    if(/(?:管理室|监控室|控制室)$/u.test(end))return room('管理室');
    const name=Object.keys(scenes).filter(key=>end.endsWith(key)).sort((a,b)=>b.length-a.length)[0];
    if(name)return room(name);
  }
  return room(arrivalRoom(line));
}
function cachedCues(play){
  const raw=/<\/ManosabaPlay\s*>\s*<ManosabaParallel>([^<>]*)<\/ManosabaParallel>\s*$/iu.exec(play)?.[1];
  if(raw)try{return JSON.parse(raw) || {};}catch{/* an old or partial receipt has no side cues */}
  return {};
}
function changeRoom(stage,name){
  if(name)stage.room(name);
  else {
    stage.emit('HideAllCharacters');
    stage.emit('ModifyBackgroundExtended',{AppearanceAndTransition:'SolidColor',TintColor:'#10121a'});
  }
}
function black(stage){
  stage.emit('HidePrinter');
  stage.transition(['黑场']);
}

// Insert commands in reading order, but hold their pages outside the main
// timeline until its investigation, relationship and chapter logic is done.
export function parallelPlayer({cuts,play,alignment,faceCues,mainCount,playerName,emit,warnings,nextId,textMap,lines,pages,primary,state}){
  const cues=cachedCues(play);
  let index=0,number=0;
  return function showThrough(ordinal){
    while(index<cuts.length && cuts[index].after<=ordinal){
      const cut=cuts[index++],stage=new FloorStaging(emit,warnings);
      const at=lines.length;
      const mainView=lines.at(-1) || {...primary.context(),music:state.music};
      black(stage);
      emit('FloorParallel',{Enter:true});
      changeRoom(stage,room(cut.place) || cutLocation(cut.rows[0].text));
      let score='无';
      for(const row of cut.rows){
        const old=alignment?.parallel?.[number],cue=cues[++number];
        const retry=faceCues?.[mainCount+number];
        const actor=actorId(row.speaker);
        const first=row===cut.rows[0];
        const location=!first && !actor && cutLocation(row.text);
        const changed=location && location!==stage.scene;
        if(changed){
          black(stage);
          changeRoom(stage,location);
        }
        const track=cue?.music || old?.controls.find(c=>c.head==='音乐')?.args[0];
        if(sideMusic.includes(track) && track!==score){
          if(track==='无')emit('StopBgm',{BgmPath:music[score]});
          else emit('PlayBgm',{BgmPath:music[track]});
          score=track;
        }
        if(sideSounds.includes(cue?.sound))emit('PlaySfxModified',{SfxPath:sfx[cue.sound]});
        const solo=actorNames.get(cue?.solo) || old?.controls.find(c=>c.head==='单人')?.args[0];
        if(!actor && !row.player){
          if(solo && actorId(solo) && row.text.includes(solo))stage.solo(solo);
          else if(!stage.cast.size){
            const present=/^(?:[^，。！？]{0,16}的)?(看守|典狱长)(?:[，、]|只|正|将|从|走|停|微微|用|把|推|伸|抬|低)/u.exec(row.text)?.[1];
            if(present)stage.solo(present);
          }
        }
        if(actor){
          const face=[retry,cue].find(c=>c?.actor===actor && portraitFaceLabels(actor).includes(c.face))?.face ||
            old?.face || row.options?.表情;
          stage.speak(actor,portraitFaceLabels(actor).includes(face)?{表情:face}:{},false);
        }
        if(sideLenses.includes(cue?.lens))stage.camera([cue.lens]);
        if(first || changed)stage.transition(['恢复']);
        for(const [page,text] of (row.text.match(/[\s\S]{1,450}/gu) || []).entries()){
          const id=nextId();
          textMap[id]=text;
          const speaker=row.player?playerName || '玩家':actorNames.get(actor) || '';
          const line={id,text,speaker,...(row.player && {player:true}),music:score,...stage.context(),parallel:index,mainView};
          pages.push({at,line,source:old && old.start+page});
          emit('PrintTextModified',{AuthorId:actor || '',Text:{parts:[{id,text}]}});
        }
      }
      // Adjacent cutaways go straight to the next room under one blackout.
      if(!cuts[index] || cuts[index].after>ordinal){
        black(stage);
        emit('FloorParallel',{Enter:false});
        stage.transition(['恢复']);
      }
    }
  };
}

export function mergeParallelPages(lines,pages,caseTimeline,stateTimeline,sourceBeats,mainStart){
  const merged=[],original=[],beats=[],positions=[];
  let next=0;
  for(let i=0;i<=lines.length;i++){
    while(pages[next]?.at===i){
      const {line,source}=pages[next++];
      merged.push(line);
      original.push(source==null?undefined:mainStart+source);
    }
    positions.push(merged.length);
    if(i<lines.length){
      merged.push(lines[i]);
      original.push(sourceBeats?.[i]);
    }
  }
  for(const entry of [...caseTimeline,...stateTimeline])entry.beat=positions[entry.beat] ?? entry.beat;
  if(sourceBeats){
    for(const value of original)beats.push(value ?? ((beats.at(-1) ?? -1)+1));
  }
  return {lines:merged,sourceBeats:sourceBeats && beats};
}
