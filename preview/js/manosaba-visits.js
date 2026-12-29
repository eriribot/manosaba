import {PrisonModel} from './manosaba-prison-model.js';
import {relation,relationOffers} from './manosaba-relations.js';
import {affectionGains,playAffectionNotes} from './manosaba-affection-fx.js';

const arrival = {
  Ema:'艾玛把椅子往你这边挪了半寸，手里还捏着帽檐。她等你先开口。',
  Hiro:'希罗听完门外的脚步声才收起书。她把空着的那把椅子转向你。',
  AnAn:'安安从素描本上撕下一角，把笔尖朝自己，将铅笔递给你。',
  Noah:'诺亚坐在画架前，用鞋尖把一张沾了颜料的矮凳推了过来。',
  Leia:'蕾雅在门边行了一礼。这回她没急着念开场白。走廊里只剩你们两个。',
  Miria:'米莉亚刚说了声“大叔我啊”，就停住了。她看看你，像在考虑换一种说法。',
  Margo:'玛格将一张占卜牌扣在桌上。她今天没有开价，只问你愿不愿意再坐一会儿。',
  Nanoka:'奈叶香朝你点了一下头，把靠墙的位置留给你。这个角落刚好能看见门口。',
  Alisa:'亚里沙靠着墙，假装没发现你。你经过门口时，她用鞋跟轻轻敲了敲身旁的空位。',
  Sherry:'雪莉举起放大镜，把你认真打量了一遍。她翻到本子里一张干净的纸，等你说话。',
  Hanna:'汉娜把刚叠好的毛巾放到一旁。她给你倒了杯水，也给自己留了一杯。',
  Coco:'可可惯常地朝空中挥了挥手，随后把镜头转向墙面。这一次她只看着你。',
  Meruru:'梅露露在灯下收好绷带。听见你的脚步，她给你让了半张长椅。',
  Yuki:'月代雪合上了那本旧书。冰凉的书扣响了一声，她抬起眼，等你走近。'
};
const gates = {
  SECRET_30:['把这次谈话留在你们之间','secret','她把那件一直没能说出口的事告诉了你。'],
  BREAK_60:['在公开登记簿上与她并列署名','break','她翻开公示的登记簿，在你的名字旁签下了自己的名字。'],
  TRAUMA_85:['陪她把那段记忆说到最后','ritual','她讲完最后一句话。你们坐了一会儿，她的呼吸终于慢了下来。']
};
const visitKey = (path,id) => 'visit:'+path+':'+id;

function choices(run,id) {
  const path = run.session.path, state = run.flow.dossier, person = state.prisoners[id];
  const witnesses = PrisonModel.ids.filter(other => other !== id && state.prisoners[other].alive &&
    !state.prisoners[other].sequestered && run.flow.hasEvent(visitKey(path,other)));
  const list = [], result = (label,reply,events) => list.push({label,reply,events});
  const event = (action,options) => ({id,action,options});
  const link=relation(state,id);
  if(link && run.trial.state.book?.Profile?.[link.other]>0){
    for(const o of relationOffers(state,id)){
      result(o.label+'（'+o.effect+'）',o.scene+'「'+o.reply+'」',
        [event('relation',{kind:o.kind})]);
    }
  }
  if (gates[person.lock_gate]) {
    const [label,action,reply] = gates[person.lock_gate];
    result(label,reply,[event(action)]);
  } else {
    const invited=link?.priority && run.trial.state.book?.Profile?.[link.other]>0;
    if (person.affection < 100) result(invited?'接受她的优先邀约':'留下陪她谈一会儿',PrisonModel.profiles[id].trust_log+'。',
      [event('trust',{amount:6})]);
    if (person.bond_overwrite < 100) {
      const invite = '把下次见面的约定写在公开登记簿上';
      const reply = witnesses.length ? '她签下了名字。本节登记过的'+witnesses.map(key=>state.prisoners[key].name).join('、')+'也看到了这页。' :
        '她签下了名字。此刻登记簿上还没有其他人的字迹。';
      result(invite,reply,[event('trust',{amount:4,witnesses,text:'与你约好了下次见面的时间'}),
        event('overwrite',{amount:8,text:'在公开登记簿上留下了与你的约定'})]);
    }
  }
  if (person.obsession>0 || person.witch_factor>0)
    result('陪她等到情绪平复','你听着，直到她不再紧攥着衣袖。',[event('comfort')]);
  return list;
}

function node(tag,text) {
  const el=document.createElement(tag);
  if (text) el.textContent=text;
  return el;
}
export function visitPrisoner(run,id,present) {
  const state=run?.flow.dossier, person=state?.prisoners[id];
  const discovered = id==='Yuki' ? state?.globals.yuki_unlocked : run?.trial.state.book?.Profile?.[id]>0;
  if (!person || !discovered || run.signal.aborted) return Promise.resolve(false);
  const path=run.session.path, key=visitKey(path,id);
  let notice = '';
  if (PrisonModel.fateOf(person)!=='alive') notice='这份档案仍在。此刻，走廊那头没有应答。';
  else if (!/_Adv\d+$/.test(path) || run.busy || !run.canSave)
    notice='等这段演出结束，在日常剧情的对白间隙再来吧。';
  else if (run.flow.hasEvent(key)) notice='本节的探视已经记下。下一节日常剧情里可以再来。';
  const offers = notice ? [] : choices(run,id);
  if(present)return new Promise(resolve=>{
    let committed=false;
    const cancel=()=>done(false);
    function done(changed){
      run.signal.removeEventListener('abort',cancel);
      resolve(changed);
    }
    run.signal.addEventListener('abort',cancel,{once:true});
    present({offers,notice,done,commit(offer){
      if(run.signal.aborted || committed || run.session.path!==path || !offers.includes(offer) || !run.canSave)return null;
      if(!run.flow.applyBondEvent(key,offer.events).applied)return null;
      committed=true;
      run.host.checkpoint();
      return run.flow.dossier;
    }});
  });
  const dialog = node('dialog'), title=node('h2','探视 · '+person.name);
  title.id='ma-visit-heading';
  dialog.className='ma-visit';
  dialog.setAttribute('aria-labelledby',title.id);
  const prose=node('p',notice || arrival[id]), actions=node('div');
  prose.setAttribute('aria-live','polite');
  dialog.append(title,prose,actions);
  const close = node('button','返回档案');
  close.type='button';close.className='ma-visit-back';close.onclick=()=>dialog.close();
  dialog.append(close);
  let committed=false, stopNotes;
  for (const offer of offers) {
    const button=node('button',offer.label);
    button.type='button';button.onclick=()=>{
      if (run.signal.aborted || run.session.path!==path || committed) return;
      const before={prisoners:run.flow.dossier.prisoners};
      const applied=run.flow.applyBondEvent(key,offer.events);
      committed=applied.applied;
      prose.textContent=committed ? offer.reply : applied.message;
      actions.replaceChildren();
      if (committed) {
        run.host.checkpoint();
        stopNotes=playAffectionNotes(dialog,run.host.audio,affectionGains(before,run.flow.dossier),
          ()=>({x:1450,y:232,side:1}));
      }
      close.focus();
    };
    actions.append(button);
  }
  document.getElementById('stage').append(dialog);
  return new Promise(resolve=>{
    const cancel=()=>dialog.close();
    run.signal.addEventListener('abort',cancel,{once:true});
    dialog.addEventListener('close',()=>{
      stopNotes?.();
      run.signal.removeEventListener('abort',cancel);
      dialog.remove();resolve(committed);
    },{once:true});
    dialog.showModal();
  });
}
