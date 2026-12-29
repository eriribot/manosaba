import {caseEvents} from '../manosaba-case-event-data.js';
import {investigationMaps} from '../manosaba-investigation-data.js';
import {investigationScene} from '../manosaba-investigation-scenes.js';
import {investigationTarget} from './targets.js';

// Only a writer sees this outline. Do not put it in the player's draft, the
// stored opening, a deputy request, a lore entry or the public map.
export function investigationProcess(state,view){
  if(!view || view.complete || view.divergent)return;
  const {chapter,done}=state.progress;
  const map=investigationMaps[chapter],events=caseEvents[chapter].events;
  const owned=new Set(),routes=[];
  for(const site of view.activities){
    const node=map.nodes[site.id],steps=[];
    for(const key of node.events){
      const event=events[key],target=investigationTarget(event);
      if(!target)continue;
      const {category,id,version,label,method}=target;
      const prior=state.book?.[category]?.[id]??0;
      if(prior>0)owned.add(label);
      if(site.done || done.includes(key) || prior>=version)continue;
      const need=event.requires.filter(k=>!done.includes(k) && k!=='review');
      const condition=need.length?'（须先'+need.map(k=>events[k].label.replace(/（v\d+）$/u,'')).join('、')+'）':'';
      steps.push(method+'→'+label+condition);
    }
    if(!node.events.length && !site.done){
      const testimony=investigationScene(node,state).map(row=>row.text).join('');
      steps.push('仅核对证言。'+testimony);
    }
    routes.push(site.room+'　'+(site.done?'已查':steps.join('，')||'核对现场余下证言'));
  }
  return ['【本案查证流程，只供主笔备查】',
    '各处可分次查。未查内容只供核对因果，角色尚不知道，禁止提前说出、照抄清单或主动带玩家走完路线。',
    '本分支已收录　'+([...owned].join('、')||'暂无')+'。',...routes].join('\n');
}
