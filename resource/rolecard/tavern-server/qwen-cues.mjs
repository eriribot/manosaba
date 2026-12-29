// llama.cpp GBNF. Restrict the alphabet and legal actor for a numbered
// direction *before* sampling. The emitted text is consumed unmodified.
import {actorId,actorNames,portraitFaceLabels,reactions,directorAssets,sideLenses,sideMusic,sideSounds} from '../../../preview/js/manosaba-ai-protocol.js';
import {hasWholePortrait,wholeFaceLabels,faceSafeHands} from '../../../preview/js/manosaba-ai-faces.js';
import * as vocabulary from '../../../preview/js/manosaba-ai-vocabulary.js';

const quote=value=>JSON.stringify(value);
const oneOf=items=>'('+[...new Set(items)].map(quote).join(' | ')+')';
const actorName=name=>actorNames.get(actorId(name));
// The model can select any short, unique, verbatim part of a testimony.
function phrases(text) {
  const result=[];
  for(const span of text.split(/[，。！？；：、“”「」\s|<>]/u)){
    const chars=Array.from(span);
    for(let from=0;from<chars.length;from++)for(let size=2;size<=16 && from+size<=chars.length;size++){
      const part=chars.slice(from,from+size).join('');
      if(text.indexOf(part)===text.lastIndexOf(part))result.push(part);
    }
  }
  return result;
}
export function cueGrammar(messages) {
  const guide=messages?.[0]?.content;
  if(typeof guide!=='string' || !/本楼起点为(?:日常|搜查|候庭)。/u.test(guide))return;
  // Allow a short mixed floor with an opening, testimony and a proof prompt.
  // Neither events nor an answer are assumed to be true by the grammar.
  const events=[...guide.matchAll(/^(\d+)\|前\|案件\|([^|\s]+\|[\w.]+) （/gmu)];
  const opening=Number(events.find(m=>m[2].endsWith('|open'))?.[1]);
  const proofs=[...guide.matchAll(/^(\d+)\|后\|举证\|([^|\s]+\|[^|\n]+)$/gmu)];
  const mixed=opening && proofs.length && events.some(m=>m[2].endsWith('|debate')) && !guide.includes('再演|');
  if(!mixed && /本楼起点为候庭。|\|前\|案件\||段号\|后\|举证|庭内跟随发言/u.test(guide))return;
  let data;
  try {data=JSON.parse(messages[1].content);} catch {return;}
  const rows=data?.本楼正文, stage=data?.当前舞台;
  if(!stage || stage.stageMode==='审判庭' || stage.placements?.some?.(p=>p?.witch) ||
     !Array.isArray(rows) || !rows.length || rows.length>160 ||
     rows.some((r,i)=>r?.段!==i+1 || typeof r.原文!=='string' || typeof r.姓名!=='string'))return;
  if(mixed && (rows.length>48 || rows.some(r=>r.原文.length>120) ||
     rows.filter(r=>guide.includes('\n'+r.段+'|改|辩论|核心词=')).length>6))return;
  const tracks=Object.keys(vocabulary.music).filter(name=>guide.includes('→'+name));
  if(!tracks.length)return;
  const rules=['track ::= '+oneOf([...tracks,'无'])], parts=[],speakers=new Set();
  const shot=rows.map(r=>actorName(r.姓名));
  let last,scoreBeat=-10,location=stage.scene;
  for(const [index,{段:n,姓名,原文:text}] of rows.entries()){
    const id=actorId(姓名), name=shot[index], narr=姓名==='旁白', cues=[];
    function offer(prefix,values,required=false){
      if(!values?.length)return;
      const choices=typeof values==='string'?values:oneOf(values);
      cues.push('('+quote(n+'|'+prefix)+' '+choices+' "\\n")'+(required?'':'?'));
    }
    const court=mixed && n>=opening;
    const candidates=events.filter(m=>Number(m[1])===n);
    // An explicit no-op keeps rejection possible without letting the model
    // skip the decision by moving directly to the music/actor columns.
    for(const m of candidates)cues.push(oneOf([n+'|前|案件|'+m[2]+'\n','沿用\n']));
    const rooms=narr && !court?vocabulary.sceneOptions(text):[];
    const cut=vocabulary.sceneCut(text,rooms);
    if(narr)offer('前|场景|',rooms.filter(room=>room!==location),!!cut);
    if(cut)location=cut;
    // Avoid changing music on every line of an exchange. Score the opening,
    // moves, new announcements and explicit emotional turns.
    const pivot=/突然|猛地|打断|寂静|安静了|沉默|笑声|忍不住笑|欢呼|惊呼|惊叫|害怕|眼泪|泪水|颤抖|怒吼|不安|次日|清晨|夜色|深夜|早餐|晚安/u.test(text);
    if(n===1 || candidates.length || court || (n-scoreBeat>=4 && (rooms.length || pivot || (id==='Warden' && !speakers.has(id))))){
      const startSearch=n===1 && guide.includes('本楼起点为搜查。') && !tracks.includes(stage.music);
      offer('前|音乐|',startSearch?tracks.filter(t=>['现场搜查','私下查证','再查现场','搜寻旧书'].includes(t)):'track',startSearch);
      scoreBeat=n;
    }
    if(narr){
      const assets=directorAssets({story:text,vocabulary,commandsOnly:true});
      if(guide.includes('过场|') && /黑场|闪白|恢复画面/u.test(text))offer('前|过场|',['黑场','闪白','恢复']);
      const style=vocabulary.streamStyle(text);
      if(style)offer('前|对话样式|',[style],true);
      for(const key of ['环境音','音效','CG','机关图']){
        const options=assets.filter(c=>c.startsWith(key+'|'));
        if(!options.length)continue;
        if(['CG','机关图'].includes(key)){
          const display=/摊开|翻开|展示|出示|画面切到|给了.{0,8}特写/u.test(text) &&
            !/没|不曾|并未|收起|想起|准备|打算|假如|如果|提到/u.test(text);
          offer('前|',options.map(c=>c+'\n'+n+'|后|'+key+'|无'),display && options.length===1);
        }
        else offer('前|',options);
      }
      if(/离开|雨停|走进|停止|安静下来/u.test(text) && guide.includes('环境音|'))offer('前|环境音|',['无'],/雨停了|雨声停止|铃声停止/u.test(text));
      if(/突然|巨响|撞击|猛地/u.test(text))offer('前|震屏|',['轻','中','重']);
      if(last && /抱臂|双臂|双手|松开|伸手|举手|放下/u.test(text)){
        const safe=faceSafeHands[actorId(last)];
        if(safe?.length)offer('前|手势|'+last+'|',[...safe,'收势']);
      }
    }
    if(id){
      const before=rows[index-1]?.姓名==='旁白'?rows[index-1].原文:'';
      const offScreen=guide.includes('改|画外') && /画外音|只闻其声|门外传来|通风口.{0,5}传来/u.test(before);
      const start=cues.length;
      const full=hasWholePortrait(id),labels=wholeFaceLabels(id);
      const first=!speakers.has(id);
      if(first){
        rules.push('face-'+id+' ::= '+oneOf(portraitFaceLabels(id)));
        speakers.add(id);
      }
      if(guide.includes('走位|角色'))offer('前|走位|'+name+'|',['靠近','退至中景','从左入场','从右入场']);
      if(guide.includes('同框|甲,乙') && last && last!==name && /并肩|两人同框|站在.{0,5}[身旁侧]|一左一右/u.test(before))
        offer('前|同框|',[last+','+name,name+','+last]);
      if(full){
        const tones=labels.filter(k=>reactions.includes(k));
        const face=quote(n+'|前|表情|'+name+'|')+' face-'+id;
        const tone=tones.length?' | '+quote(n+'|前|脸色|'+name+'|')+' '+oneOf(tones):'';
        cues.push('((' +face+tone+') "\\n")'+(first?'':'?'));
      }else{
        offer('前|表情|'+name+'|','face-'+id,first);
        offer('前|脸色|'+name+'|',reactions);
      }
      if(faceSafeHands[id]?.length)offer('前|手势|'+name+'|',[...faceSafeHands[id],'收势']);
      if(guide.includes('分镜|角色') && last && last!==name && n<rows.length && /打断|插话|切入/u.test(before))
        offer('前|分镜|'+name+'|',['左斜切','右斜切'].map(side=>side+'\n'+(n+1)+'|前|收镜|全部'));
      if(offScreen)cues.push('('+quote(n+'|改|画外\n')+' | ('+cues.splice(start).join(' ')+'))');
      if(court){
        offer('前|镜头|',[name+'|近景',name+'|特写','跟随发言']);
        if(last && last!==name)offer('前|分屏|',[last+','+name+'|斜切','无']);
        if(guide.includes('\n'+n+'|改|辩论|核心词=')){
          // A direct challenge by a different speaker needs a selectable
          // phrase on the preceding testimony. The model picks the words.
          const challenged=proofs.some(m=>Number(m[1])===n+1) && shot[index+1] && shot[index+1]!==name &&
            events.some(m=>m[2].endsWith('|debate') && Number(m[1])<n);
          offer('改|辩论|核心词=',phrases(text),challenged);
        }
        if(id==='Ema' || id==='Hiro')offer('前|异议|'+name+'|',['1','2','3']);
      }
      last=name;
    } else if(!narr || cut)last=undefined;
    if(court)offer('后|举证|',proofs.filter(m=>Number(m[1])===n).map(m=>m[2]));
    if(cues.length)parts.push(...cues);
  }
  // Parallel ranges share the response but never the main room, court
  // grammar or required speakers. Keep their token choices in the same
  // vocabulary as the extension's validator.
  if(Array.isArray(data.平行剧情) && data.平行剧情.length){
    let next=rows.length;
    rules.push('side-track ::= '+oneOf(sideMusic),'side-sound ::= '+oneOf(sideSounds),'side-lens ::= '+oneOf(sideLenses));
    for(const cut of data.平行剧情){
      if(cut?.标签!=='parallel_line' || !Array.isArray(cut.正文))return;
      for(const row of cut.正文){
        if(row?.段!==++next || next>160 || typeof row.原文!=='string' || typeof row.姓名!=='string')return;
        const add=(op,choices)=>parts.push('('+quote(next+'|前|'+op+'|')+' '+choices+' "\\n")?');
        add('音乐','side-track');add('音效','side-sound');add('镜头','side-lens');
        const name=actorName(row.姓名);
        if(name)add('表情|'+name,oneOf(portraitFaceLabels(actorId(name))));
        if(row.姓名==='旁白'){
          const visible=[...actorNames.values()].filter(n=>row.原文.includes(n));
          if(visible.length)add('单人',oneOf(visible));
        }
      }
    }
  }
  if(!parts.length)return;
  return ['root ::= "<ManosabaCues>\\n" '+parts.join(' ')+' "</ManosabaCues>"',...rules].join('\n');
}
