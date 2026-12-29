import {relation} from './manosaba-relations.js';
import {affectionGains,playAffectionNotes} from './manosaba-affection-fx.js';
import {short,el,button,put,art,block,type,surface,meter,player,action,flash,digits} from './manosaba-relation-art.js';

// Face anchors from the packed 1000×1440 cut-ins. The plugin serves media only.
const anchors={Alisa:[487,195,321],AnAn:[497,205,390],Coco:[499,200,389],Ema:[492,197,375],Hanna:[465,239,453],Hiro:[572,203,380],Leia:[499,168,335],Margo:[489,188,370],Meruru:[491,205,405],Miria:[507,197,392],Nanoka:[466,206,378],Noah:[497,201,385],Sherry:[497,200,393],Yuki:[504,228,412]};
const ink='#261e25',berry='#720e27',cream='#fff0d9',gold='#ffd03a';
const eventArt={jealous:'jealous',divert:'divert',stand:'stand',priority:'priority',danger:'danger',care:'care'};
function backdrop(sheet,phone,id,mode,label){
  art(sheet,phone?'ui/screens/phone':'ui/screens/focus',0,0,phone?1080:1920,phone?1920:1080);
  art(sheet,'ui/original/ink-title',0,0,348,151);
  type(sheet,'关系网',28,11,215,88,59,cream,'left');
  flash(sheet,label,391,59,226,48,26);
  const [x,y,w]=anchors[id],s=(phone?558:565)/w;
  const file=id==='Sherry' && eventArt[mode]?'cutins/events/Sherry-'+eventArt[mode]:'cutins/'+id;
  const cutin=art(sheet,file,(phone?414:410)-x*s,(phone?513:431)-y*s,1000*s,1440*s);
  cutin.className='rm-cutin';
  if(phone)cutin.style.clipPath='inset(0 0 '+(1440*s-(1010-513+y*s))+'px 0)';
  else block(sheet,'rm-shade',0,840,1920,240);
  if(phone)art(sheet,'ui/panels/scrim',0,615,1080,520);
  art(sheet,'ui/names/'+id,...(phone?[59,701,464,128,-6]:[60,806,556,154,-7]));
  if(mode==='danger')art(sheet,'ui/effects/danger-ring',565,150,136,136);
  if(mode==='jealous')art(sheet,'ui/effects/attention',562,185,122,122);
  if(mode==='priority'||mode==='stand'){
    for(const [a,b,k] of [[213,241,67],[570,724,88],[710,315,51]])art(sheet,'ui/effects/star',a,b,k,k);
  }
}
function modal(map,render,exit){
  const n=el('section','rm-scene');
  n.setAttribute('role','dialog');
  n.setAttribute('aria-label','关系行动');
  map.firstElementChild.inert=true;
  map.append(n);
  let stop=surface(n,render);
  function dispose(){
    stop();
    n.remove();
    if(map.firstElementChild)map.firstElementChild.inert=false;
  }
  function close(){dispose();exit();}
  n.querySelector('button')?.focus({preventScroll:true});
  return {close,dispose};
}
const labels={trade:'先和她查案',honor:'按她们的原约走',stand:'请她公开站队',mend:'支持她补上旧约',vow:'重订搭档约定',comfort:'安抚她',
  secret:'倾听她的秘密',break:'在登记簿上署名',ritual:'陪她直面创伤',overwrite:'登记下次约定'};
export function showDecision(map,d,id,options,exit,draft=false,notice=''){
  const p=d.prisoners[id],name=short(p),r=relation(d,id);
  let offset=0,dialog;
  function draw(sheet,phone){
    const rows=options.slice(offset,offset+2);
    const trade=rows[0]?.kind==='trade';
    const invited=r?.priority && ['visit','trust'].includes(rows[0]?.kind);
    const subtitle=invited?'「今天要不要一起行动？」':trade?'「搭档，今天能不能先和我查？」':notice || rows[0]?.description || '「接下来，我们一起做什么？」';
    const detail=trade?'她本来答应'+short(d.prisoners[r.other])+'，要先把线索拿给她看。':
      notice?'本节没有可选择的行动。':draft?'确认后写入放风草稿，实际行动消耗 1 AP。':'本节只能探视她一次。';
    backdrop(sheet,phone,id,trade?'jealous':p.obsession>=75?'danger':invited?'priority':'divert',(draft?'放风':'日常')+' · 选择');
    const title=invited?name+'优先邀你':trade && p.obsession>=60?name+'拦住了你':name+'与你';
    const titleBox=block(sheet,'rm-flash',...(phone?[420,154,625,134,-4]:[749,94,748,135,-4]));
    type(titleBox,title,22,0,phone?575:700,130,phone?72:89,gold);
    meter(sheet,'obsession','独占欲',p.obsession,phone?846:1698,phone?586:151,360);
    const paper=block(sheet,'',...(phone?[15,827,1050,345,-2]:[701,233,1178,387,-2]));
    const w=phone?1050:1178;
    art(paper,'ui/panels/gate',0,0,w,phone?345:387);
    type(paper,subtitle,w*.105,phone?70:84,w*.79,92,50,ink);
    type(paper,detail,w*.105,phone?192:216,w*.79,90,38,berry);
    rows.forEach((o,i)=>{
      const x=phone?14:724,y=(phone?1170:602)+i*(phone?205:153),width=phone?1052:1124;
      const b=put(sheet,button('rm-option',o.label,()=>o.select()),x,y,width,193,-2.5);
      art(b,'ui/buttons/'+(i?'idle':'active'),0,0,width,193);
      const effect={trade:-4,stand:-12,honor:0,vow:-18,mend:4}[o.kind];
      const label=o.kind==='trade'?'先和'+name+'查案':labels[o.kind]||o.label;
      type(b,label,97,32,effect===undefined?760:445,113,51,cream,'left');
      if(effect!==undefined){
        type(b,effect===0?'百合值不变':o.kind==='trade'?'改约后百合值':'百合值',width-(effect?654:560),46,325,91,36,cream);
        if(effect)digits(b,(effect>0?'+':'')+effect,width-293,93,91,gold);
      }
    });
    const foot=trade && p.obsession>=60?'独占欲达到 60，'+name+'主动开口。':'';
    type(sheet,foot+(draft?'选择后写入草稿，放风消耗 1 AP。':'本次选择不额外消耗行动力。'),
      phone?61:718,phone?1590:953,phone?958:1132,85,phone?40:32,cream);
    action(sheet,'返回',phone?257:166,phone?1785:1004,phone?450:260,()=>dialog.close(),'idle','rm-return');
    if(options.length>2)action(sheet,'其他行动',phone?803:480,phone?1785:1004,phone?472:296,()=>{
      offset=offset+2>=options.length?0:offset+2;
      sheet.replaceChildren();draw(sheet,phone);
      sheet.querySelector('.rm-option')?.focus();
    },'idle');

  }
  dialog=modal(map,draw,exit);
  return dialog;
}
const cap=p=>[30,60,85,100][p.gates_cleared];
function report(before,after,id,kind,ids){
  const a=before.prisoners[id],p=after.prisoners[id],name=short(p);
  const link=relation(before,id),r=link && ids.includes(link.other)?link:null,next=r && relation(after,id);
  const partner=r && short(before.prisoners[r.other]);
  const yuri=r && [name+'与'+partner+'的百合值',r.yuri,next.yuri];
  const love=[name+'对你的好感',a.affection,p.affection];
  const bond=['你的百破进度',a.bond_overwrite,p.bond_overwrite];
  const jealousy=[name+'的独占欲',a.obsession,p.obsession];
  const witch=[name+'的魔女化',a.witch_factor,p.witch_factor];
  const gate=[name+'的好感上限',cap(a),cap(p),'解锁'];
  if(kind==='trade')return ['divert','改约','原本要交给'+partner+'的线索，'+name+'先给了你。',
    [['先找谁核对线索',partner,'你','改约'],yuri,[...love,p.lock_gate==='NONE'?'未变':'待突破']],'这次改约已经结算。'];
  if(kind==='stand')return ['stand','抉择',name+'当着大家的面选择了你。',[cap(a)!==cap(p)?gate:love,bond,yuri],'她公开选择了与你结伴。'];
  if(kind==='comfort')return ['care','安抚',name+'慢慢放松了肩膀。',[jealousy,witch,yuri||love],'她的情绪缓和了一些。'];
  if(kind==='honor'||kind==='mend')return [kind==='mend'?'reconcile':'advance','守约',name+'和'+partner+'一起核对了线索。',[love,yuri,bond],'她们已经履行了约定。'];
  if(next?.priority && !r?.priority)return ['priority','邀约',name+'来问你，今天能不能一起查案。',[love,yuri,['优先邀约对象',partner,'你','改变']],'好感超过百合值，她会优先邀请你。'];
  return ['advance','探视',p.recent_changes[0]?.text||'探视结束。',[love,kind==='vow'?yuri:cap(a)!==cap(p)?gate:jealousy,bond],'本次行动已记入档案。'];
}
export function showOutcome(map,api,before,after,id,kind,finish){
  // An observer's reaction is separate from the player's own action.
  const witness=api.ids.find(key=>key!==id && after.prisoners[key]?.obsession>before.prisoners[key]?.obsession);
  let result=report(before,after,id,kind,api.ids);
  if(witness){
    const actor=id, target=after.prisoners[actor], a=before.prisoners[witness],p=after.prisoners[witness];
    const name=short(p),r=relation(after,witness),danger=p.obsession>=75;
    result=[danger?'danger':'jealous',danger?'危机':'目击',name+' · '+p.recent_changes[0].text,
      [[target.name+'对你的好感',before.prisoners[actor].affection,target.affection],
       [name+'的独占欲',a.obsession,p.obsession],
       r && api.ids.includes(r.other) && !danger?[name+'与'+short(after.prisoners[r.other])+'的百合值',r.yuri,r.yuri]:
       [name+'的魔女化',a.witch_factor,p.witch_factor]],
       danger?'独占欲达到 75，跨时段会加深魔女化。':name+'吃醋了。'];
    id=witness;
  }
  return showCard(map,api,after,id,result,finish,{gains:affectionGains(before,after)});
}

// Review the current invitation without changing the ledger or projecting rewards.
export function showInvitation(map,api,d,id,visit,finish,more){
  const p=d.prisoners[id],r=relation(d,id),name=short(p),partner=short(d.prisoners[r.other]);
  const rows=[[name+'对你的好感',null,p.affection],[name+'与'+partner+'的百合值',null,r.yuri],
    ['优先邀约对象',partner,'你','改变']];
  return showCard(map,api,d,id,['priority',d.globals.period,name+'想和你一起查案。',rows,
    '她已公开站队，好感也超过了百合值。'],finish,{visit,more});
}
function showCard(map,api,after,id,result,finish,{visit,more,gains=[]}){
  const [mode,label,title,rows,note]=result;
  let modalView;
  modalView=modal(map,(sheet,phone)=>{
    backdrop(sheet,phone,id,mode,(visit?'放风':'日常')+' · '+label);
    art(sheet,'ui/headings/'+mode,...(phone?[402,99,680,210,-4]:[729,50,748,231,-4]));
    const bond=after.prisoners[id].bond_overwrite;
    if(phone)meter(sheet,'bond','百破进度',bond,855,695,336);
    else{
      art(sheet,'ui/links/to-player',1460,142,268,45);
      const bar=block(sheet,'rm-flash',1400,124,156,68,-6);
      type(bar,'百破',7,0,65,68,28,cream);
      digits(bar,bond,115,34,65,gold,72);
    }
    player(sheet,api,...(phone?[876,508,267]:[1702,162,241]));
    const panel=block(sheet,'',...(phone?[46,817,988,860]:[720,304,1160,584,-2.5]));
    art(panel,'ui/panels/'+(phone?'phone':'result'),0,0,phone?988:1160,phone?860:584);
    type(panel,title,107,phone?78:56,phone?771:883,phone?100:88,phone?56:42,ink);
    rows.forEach(([text,from,to,badge],i)=>{
      const y=phone?303+i*141:216+i*118;
      const same=from===to, numeric=typeof from==='number';
      type(panel,text,phone?101:120,y-39,phone?407:419,78,phone?44:38,ink,'left');
      const col=same?'#796864':mode==='care'?'#166357':mode==='danger'?'#642b80':berry;
      if(from===null){
        digits(panel,to,810,y,phone?111:87,i?'#796864':berry,135);
        if(!phone)type(panel,'当前',881,y-37,125,74,26,'#796864');
        if(phone)block(panel,'rm-rule',96,y+65,779,4);
        return;
      }
      if(numeric){
        digits(panel,from,610,y,phone?94:65,'#7b6966',135);
        digits(panel,to,810,y,same?phone?94:65:phone?111:87,col,135);
      }else{
        type(panel,from,536,y-36,148,72,phone?46:35,'#7b6966');
        type(panel,to,748,y-36,124,72,phone?56:43,berry);
      }
      if(same)type(panel,'＝',664,y-32,90,64,38,col);
      else digits(panel,'→',710,y,phone?66:48,ink);
      if(phone)block(panel,'rm-rule',96,y+65,779,4);
      else if(same)type(panel,badge||'未变',881,y-37,125,74,26,col);
      else{
        const sticker=block(panel,'rm-delta',886,y-26,118,53,-4);
        sticker.style.backgroundColor=col;
        if(badge)type(sticker,badge,0,0,118,53,28,cream);
        else digits(sticker,(to>from?'+':'')+Math.round((to-from)*10)/10,59,26,58,cream,107);
      }
    });
    if(phone)type(panel,note,107,676,767,82,39,berry);
    else type(sheet,note,777,visit?966:940,726,80,29,cream,'left');
    if(visit){
      type(sheet,visit.room+'   /   1 AP',phone?35:777,phone?1725:911,414,86,phone?46:32,gold);
      action(sheet,'其他行动',phone?280:309,phone?1861:991,phone?397:361,()=>{
        modalView.dispose();
        more();
      },'idle');
      action(sheet,'接受邀约',phone?742:1688,phone?1771:984,phone?556:392,()=>api.draft(visit.id),'active','rm-accept');
    }else action(sheet,'继续',phone?742:1688,phone?1771:984,phone?556:392,()=>modalView.close(),'active','ma-visit-back');
    // Only the committed result, never the invitation or a resize of this card.
    if(gains.length){
      playAffectionNotes(sheet,api.audio,gains,gain=>({
        x:phone?330:195,y:phone?630:372,side:-1,step:102,drift:26,
        label:gain.actor===id?undefined:gain.name
      }));
      gains=[];
    }
  },finish);
  return modalView;
}
