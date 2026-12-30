import {relation,relationOffers} from './manosaba-relations.js';
import {PrisonModel as model} from './manosaba-prison-model.js';
import {short,el,button,image,put,art,type,surface,meter,player,action,flash} from './manosaba-relation-art.js';
import {showDecision,showOutcome,showInvitation} from './manosaba-relation-scene.js';

const status={dead:'确认死亡',missing:'去向待核',sequestered:'永牢幽闭'};
function face(id,p,priority=false){
  if(model.fateOf(p)==='dead')return 'faces-dead/'+id+'/'+model.portraitStage(p);
  const mood=p.obsession>=75 || model.displayWitchFactor(p)>=80?'crisis':priority?'shy':
    p.obsession>=60 || p.obsession>=35 && p.recent_changes?.[0]?.kind==='jealousy'?'jealous':model.portraitStage(p);
  return 'faces/'+id+'/'+mood;
}
function node(sheet,id,p,cx,cy,size,focus,priority,click){
  const fate=model.fateOf(p),s=size/512;
  const n=put(sheet,button('rm-node',p.name,click),cx-size/2,cy-size/2,size,size);
  const kind=fate==='dead'?'dead':model.displayWitchFactor(p)>=80?'witch':
    p.obsession>=60 && !priority?'jealous':focus?'selected':'plain';
  art(n,'ui/nodes/'+kind,0,0,size,size);
  const head=art(n,face(id,p,priority),74*s,74*s,364*s,364*s);
  head.style.borderRadius='50%';
  if(fate==='dead')art(n,'ui/nodes/mourning-ribbon',0,0,size,size);
  if(status[fate])art(n,'ui/stamps/'+fate,88*s,243*s,336*s,144*s).className='rm-stamp';
  art(n,'ui/names/'+id,24*s,382*s,464*s,128*s);
}
function story(d,id,r){
  const p=d.prisoners[id],other=r && d.prisoners[r.other],fate=model.fateOf(p);
  const name=short(p),partner=other && short(other);
  const gate={SECRET_30:'交付秘密',BREAK_60:'公开站队',TRAUMA_85:'直面创伤'}[p.lock_gate];
  if(status[fate])return [p.name+' · '+status[fate],'已保留她的档案。','关系冻结，无法继续行动。','pause'];
  if(p.obsession>=75)return [name+'的独占欲失控了。','她希望你留下来听她说。','换时段魔女化 +10。安抚可降低独占欲。','crisis'];
  if(r?.frozen)return [partner+' · '+status[model.fateOf(other)],'她们之间的约定暂时搁置。','旧伴不在场，百合值暂停变化。','pause'];
  if(r?.priority)return [name+'这次先来找你了。',id==='Sherry'?'「搭档，一起去会客厅吧。我发现了新线索！」':'「今天要不要和我一起行动？」',
    '已公开站队。好感超过百合值，'+name+'优先邀你。','first'];
  if(r && p.obsession>=60 && relationOffers(d,id).some(o=>o.kind==='trade'))
    return [name+'拦住了你。','「今天能不能先和我查？」','她想改变与'+partner+'的约定。是否答应由你决定。','invite'];
  if(r && p.gates_cleared>=2 && p.affection<=r.yuri)
    return [name+'还是会先找'+partner+'。','「我跟'+partner+'约好了……你要一起来吗？」',
      '已公开站队。好感超过 '+r.yuri+' 后，'+name+'会优先邀你。',p.affection===r.yuri?'tied':'rival'];
  const next=gate||['30 交付秘密','60 公开站队','85 直面创伤'][p.gates_cleared];
  return [gate?name+'还有一道心结。':p.name+' · '+(p.obsession>=35?'心生醋意':'个人关系'),
    p.recent_changes?.[0]?.text || (r?'她与'+partner+'仍有约在先。':'和她一起度过下次放风吧。'),
    next?(gate?'好感已到上限，下一步 · ':'下一道心结 · ')+next:'心结已全部解开。',gate?'cap':p.obsession>=35?'jealous':'safe'];
}
export function attachRelations(panel,d,current,api){
  const ids=api.ids.filter(key=>d.prisoners[key]);
  const stage=panel.querySelector('.pd-dossier');
  const launch=button('rm-open','关系网',open);
  launch.textContent=api.language==='ja'?'相関図':'关系网';
  if(ids.length)stage.append(launch);
  const map=el('section','rm-board');
  map.setAttribute('aria-label','关系网');
  let stop,roster,scene,selected=ids.includes(current)?current:ids[0];
  function dispose(){stop?.();scene?.close();map.remove();stage.inert=false;}
  function close(){
    if(!map.isConnected)return false;
    if(scene){scene.close();return true;}
    if(roster){map.firstElementChild.inert=false;roster.remove();roster=null;map.querySelector('.rm-switch').focus();return true;}
    dispose();
    launch.focus({preventScroll:true});
    return true;
  }
  function choose(){
    if(roster)return close();
    map.firstElementChild.inert=true;
    roster=el('nav','rm-list');
    roster.setAttribute('aria-label','切换人物');
    for(const id of ids){
      const p=d.prisoners[id],fate=model.fateOf(p);
      const b=button('rm-tile',api.name(id),()=>{close();select(id);});
      b.dataset.id=id;
      b.setAttribute('aria-pressed',String(id===selected));
      b.append(image(face(id,p)),el('span','',api.name(id)));
      if(status[fate])b.append(image('ui/stamps/'+fate,'rm-small-stamp'));
      roster.append(b);
    }
    const back=button('rm-return','返回关系网',close);
    back.textContent='返回';
    roster.append(back);
    map.append(roster);
    roster.querySelector('[aria-pressed=true]').focus({preventScroll:true});
  }
  function open(){
    stage.inert=true;
    panel.append(map);
    select(selected);
    map.tabIndex=-1;
    map.focus({preventScroll:true});
  }
  function select(id){
    selected=id;
    stop?.();
    map.replaceChildren();
    stop=surface(map,(sheet,phone)=>paint(sheet,phone,id));
  }
  function paint(sheet,phone,id){
    const p=d.prisoners[id],link=relation(d,id),r=link && ids.includes(link.other)?link:null;
    const [headline,quote,hint,tag]=story(d,id,r);
    const priority=!!r?.priority,available=model.fateOf(p)==='alive';
    const visit=api.calendar?.available && api.calendar.mode!=='查证'?api.calendar.activities.filter(a=>a.actor===id):null;
    if(priority && visit)visit.sort((a,b)=>Number(b.id.startsWith('visit.'))-Number(a.id.startsWith('visit.')));
    const room=visit?.[0]?.room;
    const canAct=available && api.visit && (!visit || visit.length);
    const invitation=!available?'关系冻结':priority?'接受邀约':p.obsession>=75?'安抚'+short(p):tag==='invite'?'回应她':'陪伴'+short(p);
    const foot=room?room+'   /   1 AP':canAct?'日常   /   探视':'本时段不可用';
    const openActions=()=>{
      if(!canAct)return;
      const before=structuredClone(d);
      const finish=()=>{scene=null;map.querySelector('.rm-go')?.focus({preventScroll:true});};
      if(visit && api.draft){
        const options=visit.map(a=>({label:a.label,kind:a.id.split('.')[0],description:a.description,select:()=>api.draft(a.id)}));
        const chooseActivity=()=>{scene=showDecision(map,d,id,options,finish,true);};
        if(priority && visit[0].id==='visit.'+id)scene=showInvitation(map,api,d,id,visit[0],finish,chooseActivity);
        else chooseActivity();
      }else api.visit(id,({offers,notice,commit,done})=>{
        const options=offers.map(o=>{
          const kind=o.events[0].options?.kind||o.events.at(-1).action;
          return {label:o.label,kind,select(){
            const after=commit(o);
            if(!after)return;
            scene.dispose();
            scene=showOutcome(map,api,before,after,id,kind,()=>{scene=null;done(true);});
          }};
        });
        if(priority)options.sort((a,b)=>Number(b.kind==='trust')-Number(a.kind==='trust'));
        if(p.obsession>=75)options.sort((a,b)=>Number(b.kind==='comfort')-Number(a.kind==='comfort'));
        scene=showDecision(map,d,id,options,()=>{finish();done(false);},false,notice);
      });
    };
    const otherType=r && (r.frozen?'frozen':r.yuri>=75?'old-close':r.yuri>=40?'old-contested':r.yuri?'old-loose':'old-released');
    const aff=p.affection_known?p.affection:'？';
    const vals=[['bond','百破进度',p.bond_overwrite],['obsession','独占欲',p.obsession],['witch','魔女化',model.displayWitchFactor(p)]];
    const period=visit && api.calendar.upcoming ? (api.calendar.upcoming.day===api.calendar.day?'清晨':'明早')+' · 第'+api.calendar.day+'天' :
      (visit?'放风':api.calendar?.mode==='查证'?'查证':api.visit?'日常':'档案')+' · '+d.globals.period;
    if(phone){
      art(sheet,'ui/screens/phone',0,0,1080,1920);
      art(sheet,'ui/original/ink-title',0,0,375,175);
      type(sheet,'关系网',24,12,244,100,76,'#fff2dc');
      flash(sheet,period,451,68,280,68,36);
      player(sheet,api,178,455,355);
      node(sheet,id,p,555,413,481,true,priority,choose);
      if(r)node(sheet,r.other,d.prisoners[r.other],920,450,332,false,false,()=>select(r.other));
      meter(sheet,'affection','好感',aff,244,704,396);
      if(r)meter(sheet,'yuri','百合值',r.yuri,815,704,396);
      art(sheet,'ui/panels/phone',46,792,988,860);
      type(sheet,headline,155,858,770,107,56,'#74112b');
      type(sheet,quote,147,1020,777,89,43,'#231821');
      type(sheet,hint,142,1120,782,83,40,'#81112d');
      vals.forEach(([k,l,v],i)=>meter(sheet,k,l,v,540,1270+i*120,414));
      action(sheet,'返回',861,91,355,close,'idle','rm-back');
      type(sheet,foot,40,1706,421,109,43,'#ffdb57');
      action(sheet,invitation,756,1762,557,openActions,canAct?'active':'disabled','rm-go');
      action(sheet,'切换人物',286,1854,375,choose,'idle','rm-switch');
      action(sheet,'查看档案',785,1854,375,()=>api.select(id),'idle','rm-profile');
      return;
    }
    art(sheet,'ui/screens/overview',0,0,1920,1080);
    // Keep only the title strip. The printed tabs below it are static mockups.
    art(sheet,'ui/screens/navigation',0,0,1920,1080).style.clipPath='inset(0 150px 900px 0)';
    flash(sheet,period,400,63,256,53,30);
    if(visit)meter(sheet,'ap','行动力',api.calendar.ap,1545,77,244);
    else flash(sheet,!available?'关系冻结':canAct?'日常探视':'仅供查看',1545,77,220,57,30);
    const dx=r?0:270;
    if(priority)art(sheet,'ui/links/ribbon',249,286,608,112);
    art(sheet,'ui/links/'+(!available?'frozen':priority?'priority':'to-player'),234+dx,295,580,96);
    if(r)art(sheet,'ui/links/'+otherType,894,295,559,96);
    for(const x of r?[372,705,1055,1370]:[642,975])art(sheet,'ui/links/'+(x<800+dx?'pin':'pin-old'),x-15,328,30,30);
    player(sheet,api,229+dx,340,353);
    node(sheet,id,p,885+dx,337,440,true,priority,choose);
    if(r)node(sheet,r.other,d.prisoners[r.other],1511,340,341,false,false,()=>select(r.other));
    meter(sheet,'affection','好感',aff,534+dx,265,302);
    art(sheet,'ui/tags/'+tag,407+dx,392,264,70,-3);
    if(r){
      meter(sheet,'yuri','百合值',r.yuri,1210,265,302);
      if(!priority && !r.frozen)art(sheet,'ui/tags/rival',1070,392,264,70,-3);
    }
    art(sheet,'ui/panels/gate',54,572,1110,365);
    type(sheet,headline,187,649,826,74,54,priority?'#720e27':'#261e25','left');
    type(sheet,quote,186,718,824,58,33,'#261e25','left');
    type(sheet,hint,184,803,829,64,34,'#720e27','left');
    vals.forEach(([k,l,v],i)=>meter(sheet,k,l,v,1404,620+i*104,351));
    const exit=put(sheet,button('rm-close','关闭关系网',close),1794,16,112,86);
    art(exit,'ui/original/close',0,0,112,86);
    const tabs=window.ManosabaImprintPage.sideTabs(api);
    tabs.setAttribute('aria-label','档案侧签');
    sheet.append(tabs);
    for(const [side,label] of [['front','人物'],['stats','五维'],['wall','拓印'],['relations','关系']]){
      const b=button('xp-tab',side==='relations'?(api.language==='ja'?'相関':label):api.translate(label),()=>{
        if(side==='relations')return choose();
        if(side==='front')return api.select(id);
        api.playerView.tab=side;
        api.select(api.player.id);
      });
      b.dataset.side=side;
      if(side==='relations')b.setAttribute('aria-current','page');
      b.disabled=(side==='stats'||side==='wall') && !api.player;
      tabs.append(b);
    }
    const back=put(sheet,button('rm-flash rm-back','返回档案',close),57,977,206,56,-4);
    art(back,'ui/original/back',14,10,36,36);
    type(back,'返回',50,0,132,56,30,'#fff0dd');
    const change=put(sheet,button('rm-switch','切换人物',choose),307,957,248,91);
    type(change,'‹  切换人物  ›',0,0,248,91,29,'#fff0dd');
    type(sheet,foot,1036,966,480,80,32,'#ffda56');
    action(sheet,invitation,1661,996,406,openActions,canAct?'active':'disabled','rm-go');
  }
  return {close,dispose,open};
}
