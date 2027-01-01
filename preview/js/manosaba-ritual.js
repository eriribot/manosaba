import {directorRequest} from './manosaba-director-client.js';
import {bindSettingsKeypad} from './manosaba-keypad.js';
import {isPhoneBrowser} from './manosaba-viewport.js';
// Native menu pages read a live playthrough. Verdicts are submitted to the player only on a testimony click.
import './manosaba-ritual-pins.js';
import {PrisonModel} from './manosaba-prison-model.js';

const asset = path => '/resource/' + path;
function el(tag, css, content) {
  const item = document.createElement(tag);
  if (css) item.className = css;
  if (content != null) item.textContent = content;
  return item;
}
function button(label, css, click) {
  const item = el('button',css,label);
  item.type = 'button';
  item.onclick = click;
  return item;
}
function image(src, css, alt = '') {
  const item = el('img',css);
  item.src = src; item.alt = alt; item.draggable = false;
  return item;
}
function artButton(label, css, src, click) {
  const item = button('',css,click);
  item.setAttribute('aria-label',label); item.title = label;
  item.append(image(src));
  return item;
}
function background(item, url) {
  item.style.backgroundImage = 'url("' + url + '")';
}
function cssArt(item, name, url) {
  item.style.setProperty(name, 'url("' + url + '")');
}
function stageActors(scene, entries) {
  for (const [name,x,y,h,eyeLine] of entries) {
    const actor = image(asset('CharacterPreviews/'+name+'.png'),'w-actor');
    actor.style.left=x+'%'; actor.style.top=y+'%'; actor.style.height=h+'%';
    scene.append(actor);
    if (eyeLine !== undefined) {
      const shadow = actor.cloneNode();
      shadow.classList.add('w-eye-shadow');
      shadow.style.setProperty('--w-eye',eyeLine+'%');
      scene.append(shadow);
    }
  }
}
function whisper(g) {
  const lines = g.jealousy_tension >= 85
    ? ['放风时，有人盯着你的背影攥紧了手里的纸条……','审判庭的十三张席位已经就绪，这一次，所有人都在看着你。']
    : g.jealousy_tension >= 65
      ? ['牢房走廊尽头，似乎有两道脚步声在争执你昨晚去过哪间房。','放风时，中庭拐角处有两道视线正盯着你的背影。']
      : ['图书室的借阅册上，有人反复写下了你的名字。','放风结束后，有人悄悄把金属挂坠收进了衣领里。','熄灯后的牢房走廊里，传来一声很轻的叹息。'];
  return lines[Math.max(0,Math.floor(g.day || 1)-1)%lines.length];
}
export function updatePrisonPhone(overview, note, data) {
  const {state,profiles={}}=data || {};
  const filed=Object.keys(profiles).filter(id=>profiles[id]>0 && state?.prisoners[id]);
  const locked=filed.some(id=>PrisonModel.fateOf(state.prisoners[id])==='alive' && state.prisoners[id].lock_gate!=='NONE') ||
    (state?.globals.yuki_unlocked && PrisonModel.fateOf(state.prisoners.Yuki)==='alive' && state.prisoners.Yuki.lock_gate!=='NONE');
  overview.classList.toggle('ma-gate-mark',Boolean(locked));
  const alarm=(state?.globals.jealousy_tension||0)>=65;
  overview.classList.toggle('ma-tension-mark',alarm);
  overview.setAttribute('aria-description',[locked?'有待解心结':'',alarm?'监牢暗流告警':''].filter(Boolean).join('，'));
  // A generic late-night rumour contradicts a live morning tour.
  note.textContent=data?.calendar?.mode==='剧情探索'
    ? '第'+data.calendar.day+'天 · '+data.calendar.period+'　和艾玛、雪莉选择下一站。'
    : data?.dayCaption && state?.globals
      ? '第'+state.globals.day+'天 · '+state.globals.period+'　'+data.dayCaption
    : state ? whisper(state.globals) : '';
  note.title=note.textContent;
}
function canvas(className,width,height,draw) {
  const picture=el('canvas',className);
  picture.width=width*2;picture.height=height*2;picture.setAttribute('aria-hidden','true');
  const ctx=picture.getContext('2d');ctx.scale(2,2);draw(ctx,width,height);
  return picture;
}
function line(ctx,coords) {
  ctx.beginPath(); coords.forEach(([x,y],i)=>i?ctx.lineTo(x,y):ctx.moveTo(x,y));ctx.stroke();
}
function scales(ctx,w,h,tension) {
  const ink='#4d403a', ox='#862e40', cx=w/2, top=27, spread=77;
  const tilt=tension*.22;
  ctx.lineCap='round'; ctx.lineJoin='round';ctx.lineWidth=2;ctx.strokeStyle=ink;
  const pedestal=(pts,fill)=>{ctx.beginPath();pts.forEach(([x,y],i)=>i?ctx.lineTo(x,y):ctx.moveTo(x,y));ctx.closePath();ctx.fillStyle=fill;ctx.fill();ctx.stroke();};
  ctx.save();
  ctx.beginPath();ctx.ellipse(cx,h-11,69,4,0,0,Math.PI*2);ctx.fillStyle='#46372a20';ctx.fill();
  pedestal([[cx-35,h-14],[cx-22,h-23],[cx-9,h-24],[cx-5,top+13],[cx,top+1],[cx+5,top+13],[cx+8,h-24],[cx+22,h-23],[cx+35,h-14]],'#9b8977');
  line(ctx,[[cx-3,top+26],[cx-4,h-29]]);
  line(ctx,[[cx-23,h-19],[cx+23,h-19]]);
  ctx.strokeStyle=ink;
  for(const sign of [-1,1]) {
    const endX=cx+spread*sign, endY=top+sign*tilt;
    ctx.beginPath();ctx.moveTo(cx,top+3);ctx.bezierCurveTo(cx+sign*25,top+12,cx+sign*55,endY-9,endX,endY);ctx.stroke();
    ctx.beginPath();ctx.moveTo(cx,top+7);ctx.bezierCurveTo(cx+sign*27,top+16,cx+sign*54,endY-5,endX,endY+2);ctx.stroke();
    for(const lateral of [-29,0,29]) line(ctx,[[endX,endY+2],[endX+lateral*.45,endY+26],[endX+lateral,endY+47]]);
    ctx.beginPath();ctx.moveTo(endX-31,endY+46);ctx.quadraticCurveTo(endX,endY+72,endX+31,endY+46);ctx.quadraticCurveTo(endX,endY+51,endX-31,endY+46);ctx.fillStyle='#8b7768';ctx.fill();ctx.stroke();
    for(let h=0;h<8;h++){const p=endX-18+h*5;line(ctx,[[p,endY+49],[p+2,endY+51]]);}
  }
  ctx.beginPath();ctx.arc(cx,top+6,5,0,Math.PI*2);ctx.fillStyle=ox;ctx.fill();ctx.stroke();
  line(ctx,[[cx,top+5],[cx+tilt*.4,8]]);ctx.restore();
}

const known = (data,id) => data.profiles?.[id]>0;
const number = value => Number(value.toFixed(1)).toString();
const enabledTrial = state => state.globals.jealousy_tension>=85 || Boolean(PrisonModel.ending(state,{failedDefense:false}));
const closeArt = (label,action)=>artButton(label,'w-close',asset('RepoPublic/UI_Common/CloseButton_Default.png'),action);

export function renderRitualBook(panel,data,actions) {
  const {state}=data;
  const g=state.globals, ja=data.language==='ja', t=(zh,jp)=>ja?jp:zh;
  panel.setAttribute('aria-label',t('仪式','儀式'));
  const scene=el('div','w-screen w-book');
  background(scene,asset('RepoPublic/UI_WitchBook_1/Background_1.png'));
  const left=el('section','w-left-page'), right=el('section','w-right-page');
  left.append(el('h2','w-heading',t('仪式','儀式')));
  const array=el('div','w-ring');
  array.append(canvas('w-ring-ink',360,360,ManosabaRitualPins.ringInk));
  const center=el('div','w-seal');
  if (g.yuki_unlocked) center.append(ManosabaRitualPins.badge('Yuki',asset));
  center.append(el('small','',g.yuki_awakened===3?t('阵眼苏醒','封印解除'):t('阵眼封印','封印')) ,
    el('strong','',g.yuki_unlocked?t('月代雪','月代ユキ'):t('未解明','未解明')));
  array.append(center);
  const statusLabels={alive:t('生还','生存'),dead:t('确认死亡','死亡確認'),sequestered:t('永牢幽闭','永久幽閉'),missing:t('去向待核','消息不明')};
  PrisonModel.ids.forEach((id,i)=>{
    const record=known(data,id) ? state.prisoners[id] : null;
    const fate=record && PrisonModel.fateOf(record);
    const node=button('','w-node',()=>actions.openDossier(id));
    ManosabaRitualPins.renderPin(node,i,id,record,fate,asset);
    node.title=record ? [record.name,record.prisoner_no,statusLabels[fate],
      record.ritual_anchored && t('安息魔力已点亮','安息の魔力を獲得')].filter(Boolean).join(' · ') : t('尚未收录','未登録');
    node.setAttribute('aria-label',node.title);
    array.append(node);
  });
  const ornament=image(asset('RepoPublic/UI_WitchBook_2/Note_TitleUnderline.png'),'w-prayer');
  left.append(array,el('p','w-count',t('安息魔力','安息の魔力')+'　'+g.ritual_anchors+' / 13'),ornament);
  const mood=g.jealousy_tension>=85?t('审判将至','審判の兆し'):g.jealousy_tension>=65?t('暗潮失衡','揺らぐ均衡'):
    g.jealousy_tension>=35?t('暗流涌动','波立つ水面'):t('暂时平静','束の間の静寂');
  right.append(el('h2','w-heading',t('监牢暗流与天平','監牢の天秤')),canvas('w-scales',255,108,(ctx,w,h)=>scales(ctx,w,h,g.jealousy_tension)),
    el('p','w-balance',mood+'　'+number(g.jealousy_tension)+' / 100'),el('h3','w-subject',t('生还与破局记录','生存と脱出の記録')));
  const registered=PrisonModel.ids.filter(id=>known(data,id)).map(id=>state.prisoners[id]);
  const endangered=registered.filter(p=>PrisonModel.fateOf(p)==='alive' && p.obsession>60).length;
  const missing=registered.filter(p=>PrisonModel.fateOf(p)==='missing').length;
  const alive=registered.filter(p=>['alive','sequestered'].includes(PrisonModel.fateOf(p))).length;
  const checklist=el('ul','w-checklist');
  const rows=[
    [g.no_executions?'✓':'×',t('处刑台记录 · 确认生还 ','処刑台の記録・生存確認 ')+alive+' / 13'+(missing?t('　去向待核 ','　消息不明 ')+missing:'')],
    [g.prevented_murders?'✓':'·',t('阻止凶案　','阻止した事件　')+g.prevented_murders+t(' 起',' 件')],
    [g.meruru_exposed?'✓':'□',g.meruru_exposed?t('查明冰上梅露露的幕后身份','氷上メルルの正体を解明'):t('查明监牢异变的幕后黑手','監牢の異変の黒幕を探る')],
    [endangered?'!':'·',endangered+t(' 名已收录囚犯独占欲超过 60',' 名の登録者が独占欲 60 超')]
  ];
  for(const [mark,label] of rows) {
    const row=el('li',mark==='!'?'is-alert':'');row.append(el('b','',mark),el('span','',label));checklist.append(row);
  }
  const hearing=button(t('开启特别审判','特別裁判を開く'),'w-stamp w-hearing-button',actions.openHearing);
  cssArt(hearing,'--w-normal',asset('RepoPublic/UI_Common/ButtonBase_Default.png'));
  cssArt(hearing,'--w-hover',asset('RepoPublic/UI_Common/ButtonBase_Highlighted.png'));
  hearing.disabled=data.canHoldHearing===false || !enabledTrial(state);
  right.append(checklist,hearing);
  if (hearing.disabled) right.append(el('small','w-hearing-condition',data.canHoldHearing===false
    ?t('请在日常对白间隙开庭。','通常の会話の合間に開廷してください。')
    :t('监牢暗流达到 85，或结局条件达成时开庭。','監牢の緊張が85に達するか、結末の条件を満たすと開廷。')));
  scene.append(left,right,closeArt(t('返回图鉴','図鑑に戻る'),actions.back));panel.replaceChildren(scene);
}

const verdicts={
  bad:['十三艘跳 · 处刑台惨案','十三張の票・処刑台の惨劇','十三份证词同时落下。审判庭投出十三张同意票，处刑台为你一人升起。','十三人が同時に証言する。満場一致の判決とともに、処刑台が君だけのためにせり上がる。'],
  single:['独善其身 · 单人私奔线','二人だけの逃避行','围墙外只剩两个人的脚步声。她和你穿过小岛的夜雾，其余人的档案留在监牢中。','壁の外で響く足音は二人分だけ。君と彼女は夜霧を抜け、残された者の記録は監牢に眠る。'],
  true:['魔女安息 · 逆转全后宫','魔女の安息・全員生還','十三份魔力齐聚，魔女安息仪式逆转完成。大魔女月代雪从沉眠中醒来，所有囚犯以人类的身份走出监牢。','十三人の魔力が集い、安息の儀式は反転する。大魔女は長い眠りから目覚め、皆が人間として監牢を出る。']
};

export function renderSpecialHearing(panel,data,actions) {
  const {state}=data, ja=data.language==='ja', t=(zh,jp)=>ja?jp:zh;
  if(!Object.hasOwn(verdicts,data.concluded) && (data.canHoldHearing===false || !enabledTrial(state))) {actions.back();return;}
  panel.dataset.concluded='';
  const scene=el('div','w-screen w-trial');
  background(scene,asset('Background/MainBackground/Background_013_001.png'));
  stageActors(scene,[['Margo','margo',18,20,159,14],['Hiro','hiro',46,13,164,13.2],['Alisa','alisa',76,16,151,12.8]]
    .filter(([id])=>known(data,id) && PrisonModel.fateOf(state.prisoners[id])==='alive').map(([, ...actor])=>actor));
  const shade=el('div','w-shadow'), question=el('section','w-testimony'), choices=el('div','w-answers');
  const close=closeArt(t('返回仪式','儀式に戻る'),actions.back);
  question.append(el('h2','',t('联合质问','合同尋問')),el('p','',t('昨夜熄灯以后，你去了哪里？','昨夜、消灯後にどこへ行ったの？')));
  cssArt(choices,'--w-choice',asset('UI/Sprites/ChoiceFrame_Default.png'));
  cssArt(choices,'--w-choice-on',asset('UI/Sprites/ChoicesFrame_Highlighted.png'));
  const showVerdict=code=>{
    const ending=verdicts[code];
    if (ending) panel.dataset.concluded=code;
    question.remove();choices.remove();close.remove();
    const result=el('section','w-decision');result.setAttribute('aria-live','polite');result.tabIndex=-1;
    result.append(el('small','w-kicker',t('审判记录','審判の記録')),el('h2','',ending?ending[ja?1:0]:t('休庭 · 审判暂缓','休廷・審議の延期')),
      el('p','',ending?ending[ja?3:2]:t('证词已收录。审判席决定暂时休庭，等待新的证据。','証言を受理。新たな証拠を待ち、本日は休廷とする。')),
      button(ending?t('返回标题','タイトルへ'):t('返回仪式','儀式に戻る'),'w-stamp',ending?actions.onTitle:actions.back));
    scene.append(result);result.focus({preventScroll:true});
  };
  if (Object.hasOwn(verdicts,data.concluded)) {
    scene.append(shade);panel.replaceChildren(scene);showVerdict(data.concluded);return;
  }
  const judge=failed=>showVerdict(actions.submit(failed));
  const secret=button(t('请她用交付的秘密为我作证','二人だけの秘密で証言してほしい'),'',()=>judge(false));
  secret.disabled=!PrisonModel.ids.some(id=>known(data,id) && PrisonModel.fateOf(state.prisoners[id])==='alive' && state.prisoners[id].confided_secrets.length);
  secret.title=secret.disabled?t('尚无可作证的秘密','証言に使える秘密がない'):'';
  choices.append(secret,button(t('我昨天夜里只是和看守核对监规','昨夜は看守と規則を確認していた'),'',()=>judge(true)),
    button(t('交出夜巡记录，请逐项核验','巡回記録を提出する。照合してほしい'),'',()=>judge(false)));
  const intro=el('div','w-trial-intro');intro.setAttribute('aria-hidden','true');
  intro.append(el('small','',t('非正式魔女审判','非公式魔女裁判')),el('strong','',state.globals.jealousy_tension>=85?t('全员独占欲失控','独占欲の暴走'):t('联合质问','合同尋問')));
  scene.append(shade,question,choices,close,intro);panel.replaceChildren(scene);
}

function profileSettings(){
  const panel=el('section','ma-arrangement'),form=el('div','ma-director-form ma-profile-form');
  const row=el('div','ma-arrange-row'),label=el('label','','副导演连接'),select=el('select');
  label.htmlFor=select.id='ma-director-profile';
  const status=el('output','ma-arrange-status');
  status.setAttribute('aria-live','polite');
  const reload=button('刷新列表','ma-ink-button',()=>run('config'));
  const test=button('测试连接','ma-ink-button',()=>run('test'));
  const save=button('保存设置','ma-ink-button',()=>run('save'));
  const actions=el('div','ma-arrange-actions');
  row.append(label,select,reload);
  actions.append(status,test,save);
  form.append(row,el('p','','在 TT「API 连接 → 连接管理器」保存副模型配置，切回主笔连接，再来这里刷新列表。'),
    el('p','','测试只发一句测试消息。TT 首次连接自定义地址时，请先核对弹窗里的地址。'),actions);
  panel.append(form);
  let controller,ready=false,saved='';
  function busy(value){
    reload.disabled=value;
    select.disabled=save.disabled=value || !ready;
    test.disabled=select.disabled || !select.value;
  }
  select.onchange=()=>{busy(false);status.textContent=select.value===saved?'':'尚未保存';};
  function reset(){controller?.abort();ready=false;select.replaceChildren();busy(false);}
  async function run(action){
    if(action==='config')reset();
    else if(!ready || save.disabled)return;
    controller=new AbortController();
    const {signal}=controller;
    const profileId=select.value;
    busy(true);
    status.textContent=action==='test'?'正在测试，请留意 TT 弹窗…':action==='save'?'正在保存…':'正在读取连接…';
    try{
      const result=await directorRequest(action,{profileId},signal);
      if(signal.aborted)return;
      if(action==='config'){
        if(result.provider!=='profiles')throw Error('当前 TT 舞台版本不匹配，请更新角色卡。');
        select.add(new Option('关闭 · 仅使用主 API',''));
        for(const p of result.profiles)select.add(new Option(p.name,p.id));
        select.value=saved=result.profileId;
        ready=true;
        status.textContent=!result.available?'请先在 TT 启用连接管理器。':result.missing?'原副连接已失效，请重新选择。':
          !result.profiles.length?'还没有支持的连接配置。':saved?'副 API 已启用。':'当前使用单 API。';
      }else if(action==='test')status.textContent='连接成功。'+(saved===profileId?'':'选择尚未保存。');
      else{
        saved=result.profileId;
        status.textContent=saved?'已保存，副 API 已启用。':'已保存，当前使用单 API。';
      }
    }catch(err){if(!signal.aborted)status.textContent=err.message;}
    finally{if(!signal.aborted)busy(false);}
  }
  return {panel,refresh:()=>run('config'),reset};
}

export function createArrangementSettings() {
  if(typeof __MSB_EMBEDDED__!=='undefined' && __MSB_EMBEDDED__)return profileSettings();
  const panel=el('section','ma-arrangement'), dialog=el('dialog','ma-arrangement-prompt');
  const explain=button('编排说明','ma-ink-button',()=>dialog.showModal());
  dialog.setAttribute('aria-label','GAL 编排说明');
  dialog.append(el('h2','','GAL 编排'),el('p','','开启后，主模型写剧情，副模型把本楼已写出的正文编排为演出。支持 OpenAI 兼容的聊天补全接口。保存的配置属于当前酒馆账号。'),button('合上','ma-ink-button',()=>dialog.close()));
  dialog.addEventListener('close',()=>explain.focus({preventScroll:true}));
  const form=el('form','ma-director-form');
  const status=el('output','ma-arrange-status');status.setAttribute('aria-live','polite');
  const toggle=button('关','ma-ink-button',()=>setEnabled(toggle.getAttribute('aria-checked')!=='true'));
  toggle.setAttribute('role','switch');toggle.setAttribute('aria-label','启用副 API');
  function setEnabled(on) {toggle.setAttribute('aria-checked',String(on));toggle.textContent=on?'开':'关';}
  function row(label,input) {const r=el('div','ma-arrange-row');r.append(label,input);form.append(r);}
  function field(title,id,type,placeholder) {
    const label=el('label','',title), input=el('input');
    label.htmlFor=input.id='ma-director-'+id;input.type=type;input.placeholder=placeholder;
    input.autocomplete=type==='password'?'new-password':'off';input.spellcheck=false;
    row(label,input);return input;
  }
  const head=el('div','ma-director-switch');head.append(toggle,explain);row(el('span','','启用副 API'),head);
  const handheld=isPhoneBrowser();
  // URL inputs lack the selection API used by an on-screen keyboard.
  const address=field('API 地址','url',handheld?'text':'url','https://…/v1');
  const urlFormat=document.createElement('input');urlFormat.type='url';
  const model=field('模型名称','model','text','填写服务商提供的模型 ID');
  const modelPicker=el('div','ma-director-models'), load=button('拉取模型','ma-ink-button',()=>submit('models'));
  const choices=el('select');choices.setAttribute('aria-label','可用模型');
  model.replaceWith(modelPicker);modelPicker.append(model,load,choices);
  function clearModels(){choices.replaceChildren();choices.hidden=true;}
  function showModels(models){
    clearModels();
    if(!models.length)return;
    choices.add(new Option('选择可用模型（'+models.length+'）',''));
    for(const id of models)choices.add(new Option(id,id));
    choices.value=models.includes(model.value)?model.value:'';
    choices.hidden=false;
  }
  choices.onchange=()=>{if(choices.value)model.value=choices.value;};
  model.oninput=()=>{choices.value=model.value;};
  address.oninput=clearModels;
  const key=field('API 密钥','key','password','按服务商要求填写');
  address.maxLength=2048;model.maxLength=256;key.maxLength=4096;
  const remove=el('label','ma-director-clear'),check=el('input');check.type='checkbox';
  check.onchange=()=>{if(check.checked)key.value='';clearModels();};
  key.oninput=()=>{if(key.value)check.checked=false;clearModels();};
  remove.append(check,document.createTextNode('清除已保存的密钥'));form.append(remove);
  const save=button('保存设置','ma-ink-button',()=>submit('save'));
  const test=button('测试连接','ma-ink-button',()=>submit('test'));
  for(const b of [toggle,explain,load,save,test])b.type='button';
  const footer=el('div','ma-arrange-actions');footer.append(status,test,save);form.append(footer);
  form.onsubmit=e=>{e.preventDefault();void submit('save');};
  panel.append(form,dialog);
  let epoch=0,controller,releaseKeys,ready=false;
  function busy(value){for(const input of [toggle,address,model,key,choices,check,load,save,test])input.disabled=value;}
  function showKey(stored){key.value='';check.checked=false;remove.hidden=!stored;key.placeholder=stored?'已保存，留空沿用':'按服务商要求填写';}
  async function refresh(){
    releaseKeys?.();
    if(handheld) releaseKeys=bindSettingsKeypad(panel,[address,model,key]);
    const n=++epoch;controller?.abort();controller=new AbortController();
    ready=false;busy(true);setEnabled(false);address.value=model.value='';showKey(false);clearModels();status.textContent='正在读取设置…';
    try {
      const cfg=await directorRequest('config',{},controller.signal);
      if(n!==epoch)return;
      const legacy=!cfg.configured && Boolean(window.parent.getManosabaDirectorProfiles?.()?.profileId);
      address.value=cfg.baseUrl;model.value=cfg.model;showKey(cfg.hasKey);setEnabled(cfg.enabled || legacy);
      status.textContent=legacy?'当前沿用旧连接。保存此表单可切换为独立配置。':'';
      ready=true;busy(false);
    } catch(err) {if(n===epoch)status.textContent=err.message;}
  }
  async function submit(operation){
    if(!ready || save.disabled)return;
    const enabled=toggle.getAttribute('aria-checked')==='true';
    if(enabled || operation!=='save'){
      urlFormat.value=address.value;
      if(!urlFormat.value.trim() || !urlFormat.checkValidity()){status.textContent='请填写有效的 API 地址。';address.focus();return;}
      if(operation!=='models' && !model.value.trim()){status.textContent='请填写模型名称。';model.focus();return;}
    }
    const n=epoch;
    const data={enabled,baseUrl:address.value.trim(),model:model.value.trim(),apiKey:key.value,clearKey:check.checked};
    busy(true);status.textContent={models:'正在拉取模型…',test:'正在测试当前填写的配置…',save:'正在保存…'}[operation];
    try {
      const result=await directorRequest(operation,data,controller.signal);
      if(n!==epoch)return;
      if(operation==='models'){
        showModels(result.models);
        status.textContent=result.models.length?'已拉取 '+result.models.length+' 个模型。':'服务返回了空列表，可手填模型名称。';
      }else if(operation==='test')status.textContent='测试成功，模型已返回回复。';
      else {showKey(result.hasKey);status.textContent=enabled?'已保存，副 API 已启用。':'已保存，当前使用单 API。';}
    } catch(err) {if(n===epoch)status.textContent=err.message;}
    finally {if(n===epoch)busy(false);}
  }
  function reset(){epoch++;controller?.abort();releaseKeys?.();releaseKeys=null;ready=false;key.value='';if(dialog.open)dialog.close();}
  setEnabled(false);showKey(false);clearModels();busy(true);
  return {panel,reset,refresh};
}
