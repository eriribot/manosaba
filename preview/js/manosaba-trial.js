import {renderAuthorName} from './manosaba-printer.js';
import {typeset} from './manosaba-scenario.js';
import {storyClock} from './manosaba-speed.js';
import {playerEntry,playerPicture} from './manosaba-player-entry.js';
import {resolveTrialEvidence,testimonyTerms} from './manosaba-ai-protocol.js';
import {conference} from './manosaba-trial-partner.js';
import {freeChoiceRow} from './manosaba-choice-input.js';

const uiArt = '/resource/RepoPublic/';
const value = (cmd, key) => cmd?.params?.[key]?.value;
const list = val => (val || []).map(item => item.value ?? item);
// Mark literal slices only. The first term remains valid on older saves.
function floorTerms(cmd,text) {
  const claims=value(cmd,'FloorClaims');
  return testimonyTerms(text,[value(cmd,'FloorClaim'),...(Array.isArray(claims)?claims:[])]);
}
function fitFloorText(content,initialSize) {
  // Three independent buttons can force three additional line breaks. Reserve
  // room for the rotated corners and the controls at both edges of the stage.
  const limit=content.parentElement?.clientHeight*.59;
  let size=initialSize;
  content.style.setProperty('--floor-size',size.toFixed(3)+'cqw');
  if(!limit)return;
  for(let tries=0;tries<4;tries++){
    const height=content.offsetHeight;
    if(height<=limit)break;
    size*=Math.min(.96,Math.sqrt(limit/height));
    content.style.setProperty('--floor-size',size.toFixed(3)+'cqw');
  }
}
const clean = text => String(text ?? '').replace(/<br\s*\/?>\s*\n?/gi, '\n').replace(/<[^>]+>/g, '');
const groups = {Clue:['证物','証拠'], Profile:['人物','人物'], Map:['地图','地図'],
  Rule:['规定','規則'], Note:['记录','記録']};
const sealedPages = {
  Map:['取得这页地图后，就能在这里查看布局。','地図を入手すると、ここで間取りを確認できます。'],
  Rule:['听过这条规定的说明后，就能在这里查阅。','規則の説明を聞くと、ここで読み返せます。'],
  Note:['交谈或调查时得知的事情，会陆续记在这里。','会話や調査で分かったことが、ここに書き加えられます。'],
};
const sealedName = '？？？？';
const tags = {Approval:'Agreement', Objection:'Objection', Question:'Doubt', Perjury:'Perjury',
  MagicEma:'Magic_Pink', MagicAnAn:'Magic_Yellow', MagicLeia:'Magic_Blue', MagicCoco:'Magic_Purple',
  MagicMargo:'Magic_Orange', MagicNanoka:'Magic_Gray'};
let catalog;
const cardsPerPage = 10;
export function bookData() {
  return catalog ||= Promise.all(['manosaba-witchbook.json','manosaba-names.json'].map(async file => {
    const response = await fetch('/resource/'+file);
    if (!response.ok) throw new Error(file+' HTTP '+response.status);
    return response.json();
  })).then(([book,names])=>({...book,authors:names.authors})).catch(e=>{catalog=null; throw e;});
}
function node(tag, name, text) {
  const n = document.createElement(tag);
  n.className = name;
  if (text != null) n.textContent = text;
  return n;
}
function btn(label, name, action) {
  const n = node('button', name, label);
  n.type = 'button';
  n.onclick = action;
  return n;
}
function img(src, css, alt='') {
  const n = node('img', css);
  n.src = src; n.alt = alt; n.draggable = false;
  return n;
}
function box(node, [x,y,w,h]) {
  Object.assign(node.style, {left: x/25.6+'%', top: y/14.4+'%', width:w/25.6+'%', height:h/14.4+'%'});
}
function updateBookScrollTrack(copy) {
  if (!copy) return;
  // Overlay scrollbars reserve no space and can disappear even on a long page.
  const overlay = copy.scrollHeight > copy.clientHeight && copy.offsetWidth === copy.clientWidth;
  copy.toggleAttribute('data-scroll-track',overlay);
  if (overlay) {
    copy.style.setProperty('--scroll-thumb-start',100*copy.scrollTop/copy.scrollHeight+'%');
    copy.style.setProperty('--scroll-thumb-end',100*(copy.scrollTop+copy.clientHeight)/copy.scrollHeight+'%');
  }
}
function dragBookScrollTrack(event) {
  const copy = event.currentTarget;
  if (!copy.hasAttribute('data-scroll-track') || event.button!==0 || event.pointerType==='touch') return;
  const bounds = copy.getBoundingClientRect(), inset = copy.closest('.mt-book').clientWidth/256;
  if (event.clientX < bounds.right-2*inset) return;
  event.preventDefault();
  const trackHeight = bounds.height-2*inset, thumbHeight = trackHeight*copy.clientHeight/copy.scrollHeight;
  const start = trackHeight*copy.scrollTop/copy.scrollHeight, y = event.clientY-bounds.top-inset;
  const grip = y>=start && y<=start+thumbHeight ? y-start : thumbHeight/2;
  const move = next => {copy.scrollTop = (next.clientY-bounds.top-inset-grip)*copy.scrollHeight/trackHeight;};
  copy.setPointerCapture(event.pointerId);
  copy.onpointermove = move;
  copy.onlostpointercapture = () => {copy.onpointermove = null;};
  move(event);
}
function floorDrawing(data,floor,lang,profiles) {
  const drawing = node('div','mt-book-floor');
  const sheet = img('/resource/'+floor.image,'mt-floor-image');
  box(sheet,floor.box);
  drawing.append(sheet);
  const directions = {Wall:'TopLeft',Lake:'Left',FlowerFields:'BottomLeft'};
  const measure = document.createElement('canvas').getContext('2d');
  measure.font = '40px '+(lang==='ja'?'WitchJapanese,':'')+'WitchMincho,serif';
  for (const [id,rect] of Object.entries(floor.areas)) {
    const room = node('div','mt-floor-room');
    room.dataset.id = id;
    box(room,rect);
    const text = data.areaNames[id]?.[lang] || id;
    const label = node('span','mt-floor-label',text);
    // Width thresholds serialized on the prefab's AreaLabel component.
    const width = measure.measureText(text).width;
    label.dataset.plate = String(1+[100,185,270,355].filter(limit=>width>limit).length);
    if (directions[id]) {
      const arrow = img(uiArt+'UI_WitchBook_2/Arrow_'+directions[id]+'.png','mt-floor-arrow');
      room.append(arrow);
    }
    room.append(label);
    drawing.append(room);
  }
  for (const [id,rect] of Object.entries(floor.prisoners || {})) {
    const visible = !profiles || profiles[id] > 0;
    const name = node('span','mt-floor-prisoner',visible ? data.areaNames[id]?.[lang] || id : '？？？');
    box(name,rect);
    drawing.append(name);
  }
  return drawing;
}

// A sealed page receives only its category. No future names, images or detail events.
function sealedDetail(category,lang) {
  const ja = lang === 'ja';
  const title = node('h3',category === 'Rule' ? 'mt-rule-subtitle mt-locked-title' : 'mt-note-title',sealedName);
  const copy = node('div','mt-book-copy mt-locked-copy');
  copy.setAttribute('role','status');
  copy.append(node('h4','',ja?'未収録':'尚未收录'),node('p','',sealedPages[category][ja?1:0]));
  return [title,copy];
}

export function bookDetail(data,category,id,version,lang,player,profiles,noahAlias=false) {
  if (player && id === player.id) {
    const content = document.createDocumentFragment();
    const heading = node('h3','mt-profile-name ma-identity-name');
    heading.title = player.name;
    heading.append(player.nameplate());
    const copy = node('div','mt-book-copy mt-player-copy');
    copy.append(node('h4','',player.role),player.fields());
    content.append(player.picture('mt-evidence-img'),heading,copy);
    return content;
  }
  const entry = data.entries[category][id][version];
  const title = entry.name[lang] || entry.name.zh || id;
  const content = document.createDocumentFragment();
  if (category === 'Map') {
    const floor = data.maps[id+'_'+version] || data.maps[id];
    if (floor) content.append(floorDrawing(data,floor,lang,profiles));
    return content;
  }
  if (entry.image) content.append(img('/resource/'+entry.image,'mt-evidence-img'));
  const heading = node('h3','');
  if (category === 'Profile') {
    heading.className = 'mt-profile-name';
    heading.append(renderAuthorName(title,data.authors?.[id]?.[lang]?.runs));
  } else if (category === 'Rule') {
    const rule = node('div','mt-rule-title');
    const [number,subtitle] = splitRuleTitle(title);
    rule.append(node('span','mt-rule-label',groups.Rule[lang==='ja'?1:0]),node('span','mt-rule-number',number));
    content.append(rule);
    heading.className = 'mt-rule-subtitle';
    heading.textContent = subtitle;
  } else {
    heading.className = category === 'Note' ? 'mt-note-title' : 'mt-clue-title';
    heading.append(typeset(title));
  }
  const copy = node('div','mt-book-copy');
  const description = entry.description[lang] || entry.description.zh;
  if (description) {
    const text = node('p','');
    text.append(typeset(description));
    copy.append(text);
  }
  if(noahAlias && category==='Profile' && id==='Noah' && version>0 && version<4){
    copy.append(node('p','',lang==='ja'?'ノア本人が【バルーン】の名で絵を描いていると認めた。':'诺亚亲口承认，她作画时用的名字是【气球】。'));
  }
  content.append(heading,copy);
  return content;
}

// The resource exporter joins RuleData's numbering and subtitle with the first space.
function splitRuleTitle(title) {
  const split = title.indexOf(' ');
  return split < 0 ? [title,''] : [title.slice(0,split),title.slice(split+1)];
}
function initialState() {
  return {book:{}, bookRevision:2, correct:[], remaining:0, duration:0, timerPaused:false, pauseDepth:0, trial:false,
    debating:false, clockVisible:false, bookVisible:false, soundVisible:false, trackName:'', badId:null, timedOut:false, path:''};
}
const aborted = () => new DOMException('审判画面已切换','AbortError');

export function updateWitchBook(state, command) {
  if (command.type === 'ClearWitchBook') state.book = {};
  else (state.book[value(command,'Category')] ||= {})[value(command,'Id')] = value(command,'Version');
}

export class TrialUI {
  constructor({root=document.getElementById('stage'), audio, language=()=> 'zh', playerProfile, publicIdentity, onTimeout, onObjection, onNext, onBookDetail, onBookClose, onPlayerDossier} = {}) {
    this.actions = {onTimeout,onObjection,onNext,onBookDetail,onBookClose,onPlayerDossier};
    this.audio = audio;
    this.language = language;
    this.playerProfile = playerProfile;
    this.publicIdentity=publicIdentity;
    this.parent = root;
    this.dom = node('div','mt-trial');
    this.debate = node('div','mt-debate');
    this.clock = node('div','mt-clock');
    this.clock.setAttribute('role','timer');
    this.bookButton = btn('手册','mt-book-button',() => {
      this.viewBook().catch(e => {if (e.name !== 'AbortError') this.report(e);});
    });
    this.bookButton.setAttribute('aria-label','打开魔女手册');
    this.modal = node('section','mt-modal');
    this.modal.setAttribute('role','dialog');
    this.modal.setAttribute('aria-modal','true');
    this.toast = node('div','mt-toast');
    this.toast.setAttribute('role','status');
    this.sound = node('div','mt-sound');
    this.soundName = node('div','mt-sound-name');
    this.soundKind = node('span','mt-sound-kind');
    this.soundTime = node('span','mt-sound-time');
    this.seek = node('input','mt-sound-seek');
    this.seek.type = 'range'; this.seek.min = '0'; this.seek.step = '0.1';
    this.seek.setAttribute('aria-label','音乐播放位置');
    this.seek.oninput = () => this.audio?.seek(Number(this.seek.value));
    this.sound.append(this.soundName,this.soundKind,this.seek,this.soundTime);
    this.dom.append(this.debate,this.clock,this.bookButton,this.modal,this.sound,this.toast);
    this.parent.append(this.dom);
    this.reset();
    this.clockTick = setInterval(() => this.tick(),100);
  }
  report(error) {
    this.modal.hidden = false;
    this.modal.replaceChildren(node('p','mt-error',String(error.message || error)));
  }
  get executionVisible() { return this.executionShown; }
  isOpen() { return this.inspecting || !this.modal.hidden; }
  reset({keepState=false} = {}) {
    this.cancelPending();
    this.dismissDebate();
    this.executionShown = false;
    this.executionConfirmed = false;
    this.stopToast?.();
    this.toast.hidden = true;
    if (!keepState || !this.state) this.state = initialState();
    this.lastTick = performance.now();
    this.externalPause = false;
    this.sync();
  }
  cancelPending() {
    this.bookObserver?.disconnect();
    this.bookObserver = null;
    this.generation = (this.generation || 0) + 1;
    this.inspecting = false;
    this.pending?.controller.abort();
    this.pending?.reject(aborted());
    this.pending = null;
    this.executionCleanup?.();
    this.executionCleanup = null;
    this.modal.onkeydown = null;
    delete this.modal.dataset.dismissible;
    this.modal.replaceChildren();
    this.modal.hidden = true;
  }
  dispose() { this.reset(); clearInterval(this.clockTick); this.dom.remove(); }
  snapshot() { this.tick(); return structuredClone(this.state); }
  restore(data={}) {
    const paused = this.externalPause;
    this.reset();
    this.externalPause = paused;
    Object.assign(this.state,structuredClone(data));
    this.sync();
  }
  pause(enabled) { this.tick(); this.externalPause = !!enabled; }
  setRestoring(enabled) { this.tick(); this.restoring = enabled; }
  dismissDebate() { this.debate.replaceChildren(); this.debate.hidden = true; }
  hasObjection(label) {
    return !this.debate.hidden && [...this.debate.querySelectorAll('.mt-objection[data-label]')].some(b => !label || b.dataset.label === label);
  }

  sync() {
    const personalBook = this.playerProfile && !this.state.trial && !this.state.profileBookHidden;
    this.bookButton.hidden = (!this.state.bookVisible && !personalBook) || !this.modal.hidden || this.inspecting;
    this.clock.hidden = !this.state.clockVisible;
    this.sound.hidden = !this.state.soundVisible;
    if (this.state.soundVisible) this.updateSound();
    const s = Math.ceil(this.state.remaining);
    this.clock.textContent = Math.floor(s/60)+':'+String(s%60).padStart(2,'0');
  }
  updateSound() {
    const track = this.audio?.playback();
    const time = n => Math.floor(n/60)+':'+String(Math.floor(n%60)).padStart(2,'0');
    this.soundName.textContent = this.state.trackName || '−';
    this.soundKind.textContent = track?.kind || '−';
    this.soundTime.textContent = track ? time(track.current)+' / '+time(track.duration) : '− / −';
    this.seek.disabled = !track;
    this.seek.max = String(track?.duration || 1);
    this.seek.value = String(track?.current || 0);
  }
  showToast(text) {
    this.stopToast?.();
    this.toast.textContent = clean(text);
    this.toast.hidden = !this.toast.textContent;
    if (this.toast.hidden) return;
    const animation = this.toast.animate([{opacity:0},{opacity:1,offset:0.083},{opacity:1,offset:0.917},{opacity:0}],
      {duration:3600,fill:'both'});
    animation.playbackRate = storyClock.rate;
    const unsubscribe = storyClock.onChange(rate => animation.updatePlaybackRate(rate));
    this.stopToast = () => {
      animation.onfinish = null;
      animation.cancel();
      unsubscribe();
      this.stopToast = null;
    };
    animation.onfinish = () => {this.toast.hidden = true;this.stopToast();};
  }
  tick() {
    const now = performance.now(), elapsed = (now-this.lastTick)/1000;
    this.lastTick = now;
    const st = this.state;
    if (st.soundVisible) this.updateSound();
    if (!st.debating || st.timerPaused || this.externalPause || this.restoring || this.inspecting || st.remaining <= 0) return;
    st.remaining = Math.max(0,st.remaining-elapsed);
    this.sync();
    if (!st.remaining && !st.timedOut) {
      st.timedOut = true;
      this.cancelPending();
      this.dismissDebate();
      this.actions.onTimeout?.({path:st.path,badId:st.badId});
    }
  }
  showDebate(cmd, {text='',path,speaker='',literal=false,onClaim}={}) {
    this.dismissDebate();
    if (path) this.state.path = path;
    this.debate.hidden = false;
    const pos = list(value(cmd,'ScenePosition')), content = node('div','mt-debate-line');
    content.style.left = (pos[0] ?? 50)+'%';
    content.style.top = (100-(pos[1] ?? 50))+'%';
    content.style.setProperty('--roll',-(value(cmd,'Roll') || 0)+'deg');
    if (speaker) content.setAttribute('aria-label', speaker);
    if(literal){
      content.dataset.floor='';
      if(value(cmd,'FloorSide'))content.dataset.facing=value(cmd,'FloorSide');
      else if(text.length>40)content.dataset.length=text.length>220?'extended':text.length>88?'long':'medium';
      let cursor=0;
      for(const term of onClaim?floorTerms(cmd,text):[]){
        const start=text.indexOf(term);
        const button=btn(term,'mt-objection',e=>{
          e.stopPropagation();
          if(!this.isOpen() && !this.debate.hidden && this.debate.contains(button))onClaim(button,term);
        });
        content.append(text.slice(cursor,start),button);
        cursor=start+term.length;
      }
      content.append(text.slice(cursor));
    }
    else for (const part of String(text).split(/(<link\s*=\s*["'][^"']+["']\s*>[\s\S]*?<\/link>)/gi)) {
      const link = /^<link\s*=\s*["']([^"']+)["']\s*>([\s\S]*)<\/link>$/i.exec(part);
      if (link) {
        const b = btn(clean(link[2]),'mt-objection',e => {
          e.stopPropagation();
          if (this.actions.onObjection?.(link[1]) !== false) this.dismissDebate();
        });
        b.dataset.label = link[1];
        content.append(b);
      } else content.append(document.createTextNode(clean(part)));
    }
    const advance = btn('下一句','mt-debate-next',() => this.actions.onNext?.());
    this.debate.append(advance,content);
    if(content.dataset.facing){
      const size=Math.min(3.5,Math.sqrt(750/Math.max(1,Array.from(text).length)));
      fitFloorText(content,size);
      if(document.fonts.status==='loading')void document.fonts.ready.then(()=>{
        if(content.isConnected)fitFloorText(content,size);
      });
    }
  }
  addDeductionEntry(option,onSelect) {
    const entry=btn(option.text,'mt-deduce',event=>{
      event.stopPropagation();
      if(!this.isOpen() && !this.debate.hidden && entry.isConnected)onSelect();
    });
    entry.dataset.option=option.id;
    this.debate.append(entry);
  }
  async challenge(button,chapter,clues,claim,speak) {
    const language=this.language(), ja=language==='ja';
    const {partner}=claim;
    const option=(kind,text)=>({id:kind,text,command:partner && {params:{
      HandlerId:{value:'Trial'+partner.id},ButtonPath:{value:'Trial/'+kind}
    }}});
    const ask=(rows,label,line,exchange,onStage)=>this.choose(rows,{language,label,dismissible:true,keepDebate:true,
      consult:partner && {partner,line,exchange,onStage}});
    const choices=[option('Question',ja?'詳しく聞く':'追问这句话')];
    if(Object.keys(clues).length)choices.push(option('Objection',ja?'証拠を提示する':'出示证物'));
    this.debate.hidden=true;
    try {
      const action=await ask(choices,ja?'証言を検討する':'质证',partner && conference(claim).opening);
      if(!action || !button.isConnected)return;
      let id;
      if(action==='Objection'){
        const generation=this.generation;
        this.inspecting=true;
        const data=await bookData();
        if(generation!==this.generation || !button.isConnected)throw aborted();
        id=await this.book(data,['Clue'],{language,evidenceBook:{Clue:clues},dismissible:true,keepDebate:true},true);
        if(!id || !Object.hasOwn(clues,id) || !button.isConnected)return;
      }
      if(!partner)return {action,id};
      const talk=conference(claim,resolveTrialEvidence(chapter,id,clues));
      const hints=talk.options.map((entry,i)=>option('hint-'+i,entry.label));
      const reply=await ask(hints,ja?'相談する':'和'+partner.name+'商量',talk.prompt);
      const exchange=talk.options[hints.findIndex(hint=>hint.id===reply)];
      if(!exchange || !button.isConnected)return;
      const generation=this.generation;
      this.inspecting=true;
      this.sync();
      const confirmed=await speak(!!id,onStage=>{
        if(generation!==this.generation || !button.isConnected)throw aborted();
        return ask([option('Draft',ja?'下書きに入れる':'带入草稿')],
          ja?'法廷での発言':id?'当庭反驳':'当庭追问',exchange.spoken || exchange.question,exchange,onStage);
      });
      if(confirmed==='Draft' && button.isConnected)return {action,id,exchange};
    } finally {
      if(button.isConnected && this.debate.contains(button)){
        this.inspecting=false;
        this.debate.hidden=false;
        this.sync();
        button.focus({preventScroll:true});
      }
    }
  }
  begin(css,label) {
    this.cancelPending();
    if (this.restoring) this.setRestoring(false);
    this.modal.className = 'mt-modal '+css;
    this.modal.hidden = false;
    this.modal.setAttribute('aria-label',label);
    this.sync();
    return new Promise((resolve,reject) => { this.pending = {resolve,reject,controller:new AbortController()}; });
  }
  answer(id) {
    this.bookObserver?.disconnect();
    this.bookObserver = null;
    const p = this.pending;
    this.pending = null;
    p?.controller.abort();
    this.inspecting = false;
    this.executionCleanup?.(); this.executionCleanup = null;
    this.modal.onkeydown = null;
    delete this.modal.dataset.dismissible;
    this.modal.replaceChildren(); this.modal.hidden = true;
    this.sync();
    p?.resolve(id);
  }
  consultLine({partner,line,exchange,onStage},ja) {
    this.modal.classList.add('mt-consult');
    this.modal.classList.toggle('mt-consult-public',!!exchange);
    this.modal.classList.toggle('mt-consult-seat',!!onStage);
    const speaker=node('div','mt-consult-speaker');
    speaker.append(node('strong','',partner.name),node('span','',exchange?(ja?'法廷':'当庭发言'):(ja?'小声で':'席间低语')));
    const lead=node('div','mt-consult-lead');
    const name=this.playerProfile?.name || (ja?'主人公':'主角');
    lead.append(this.playerProfile?.avatar ? playerPicture(this.playerProfile,'mt-consult-face') :
      node('span','mt-consult-face mt-consult-initial',Array.from(name)[0]),
      node('strong','',name),
      node('span','',exchange?.label || (ja?'どう答える？':'你怎么说？')));
    this.modal.append(speaker,node('div','mt-consult-line',line),lead);
  }
  choose(options, {text=id=>id,path,language='zh',freeInput,label='选择回答',dismissible=false,keepDebate=false,consult} = {}) {
    const priorFocus = dismissible && document.activeElement;
    if(!keepDebate)this.dismissDebate();
    if (path) this.state.path = path;
    const court = options.some(o => /^Trial/.test(value(o.command,'HandlerId') || '') ||
      String(value(o.command,'ButtonPath')).includes('/Trial/'));
    const debug = options.some(o => value(o.command,'HandlerId')==='Debug');
    const wait = this.begin('mt-choices '+(court?'mt-court':debug?'mt-debug':'mt-adv'),label);
    if(keepDebate)this.inspecting=true;
    this.modal.lang = language === 'ja' ? 'ja' : 'zh-Hans';
    if (court) {
      const hiro = options.some(o => value(o.command,'HandlerId')==='TrialHiro');
      if(!consult?.onStage)this.modal.append(img('/resource/UI/Sprites/ChoicePortrait_'+(hiro?'Hiro':'Ema')+'.png','mt-choice-portrait'));
      if(consult)this.consultLine(consult,language==='ja');
    }
    const grid = node('div','mt-choice-list');
    for (const option of options) {
      const type = (value(option.command,'ButtonPath') || '').split('/').pop();
      const raw = option.textId ? text(option.textId) : option.text;
      const translated = typeof raw === 'object' ? raw?.[language] ?? raw?.text : raw;
      const label = option.command ? clean(translated) || option.text || option.textId : option.text;
      if (freeInput && option.id === freeInput.id && !value(option.command,'Lock')) {
        const row = freeChoiceRow({...freeInput,label,language,signal:this.pending.controller.signal,
          answer:reply=>this.answer({id:option.id,text:reply})});
        if (freeInput.promptFirst && !row.matches('button')) {
          const prompt = btn('','mt-choice',() => {
            prompt.replaceWith(row);
            row.querySelector('textarea').focus({preventScroll:true});
          });
          prompt.dataset.option = option.id;
          prompt.append(node('span','mt-choice-label',label));
          grid.append(prompt);
        } else grid.append(row);
        continue;
      }
      const b = btn('', 'mt-choice', () => this.answer(option.id));
      b.disabled = Boolean(value(option.command,'Lock'));
      b.dataset.kind = type; b.dataset.option = option.id;
      if (court && tags[type]) b.append(img(uiArt+'UI_Trial/Objection/'+tags[type]+'@'+(language==='ja'?'Ja':'ZhHans')+'.png','mt-choice-tag'));
      b.append(node('span','mt-choice-label',label)); grid.append(b);
    }
    let active;
    const select = row => {
      if (!row || row.matches(':disabled') || row === active) return;
      active?.removeAttribute('data-active');
      active = row;
      row.setAttribute('data-active','');
    };
    const rowOf = event => event.target.closest('.mt-choice');
    grid.addEventListener('focusin',event => select(rowOf(event)));
    grid.addEventListener('input',event => select(rowOf(event)));
    let pointerX, pointerY;
    grid.addEventListener('pointermove',event => {
      if (event.pointerType === 'touch' || (event.clientX === pointerX && event.clientY === pointerY)) return;
      pointerX = event.clientX;
      pointerY = event.clientY;
      select(rowOf(event));
    });
    grid.addEventListener('pointerleave',() => { pointerX = pointerY = undefined; });
    grid.addEventListener('pointerdown',event => select(rowOf(event)));
    grid.addEventListener('keydown',event => {
      const field = event.target.closest('textarea');
      if (event.isComposing || event.keyCode === 229 || (field && field.value)) return;
      const step = {ArrowUp:-1,ArrowDown:1}[event.key];
      if (step) {
        event.preventDefault();event.stopPropagation();
        const rows = [...grid.children].filter(row => !row.matches(':disabled'));
        const next = rows[(rows.indexOf(active)+step+rows.length)%rows.length];
        select(next);
        (next?.querySelector('textarea') || next)?.focus();
      } else if (!event.repeat && (event.key === 'Enter' || (!field && event.key === ' ')) &&
                 active && rowOf(event) !== active) {
        event.preventDefault();event.stopPropagation();
        if (active.matches('button')) active.click(); else active.querySelector('textarea').focus();
      }
    },true);
    this.modal.append(grid);
    if (dismissible) {
      this.modal.dataset.dismissible = '';
      const close = btn('','mt-choice-close',() => this.answer(null));
      close.setAttribute('aria-label',language === 'ja' ? '選択肢を閉じる' : '收起选项');
      this.modal.append(close);
      this.modal.onkeydown = event => {
        if (event.key === 'Escape') { event.preventDefault(); this.answer(null); }
        if (event.key !== 'Tab') return;
        const stops = [...this.modal.querySelectorAll('button:enabled,textarea')].filter(el => getComputedStyle(el).visibility === 'visible');
        const first = stops[0], last = stops.at(-1);
        if (document.activeElement === (event.shiftKey ? first : last)) {
          event.preventDefault(); (event.shiftKey ? last : first).focus();
        }
      };
    }
    (grid.querySelector('button.mt-choice:enabled') || grid.querySelector('textarea'))?.focus({preventScroll:true});
    return priorFocus ? wait.then(result => {
      if (priorFocus.isConnected) priorFocus.focus({preventScroll:true});
      return result;
    }) : wait;
  }
  async interact(cmd, opts={}) {
    const gen = this.generation;
    const data = await bookData();
    if (gen !== this.generation) throw aborted();
    if (opts.path) this.state.path = opts.path;
    if (cmd.type === 'ChoiceMapArea') return this.map(cmd,data,opts);
    if (cmd.type === 'ChoiceEvidence') return this.book(data,list(value(cmd,'CategoryNames')),opts,true);
    throw new Error('未知手册交互 '+cmd.type);
  }
  map(cmd,data,opts) {
    const areas = list(value(cmd,'MapAreaNames')), flags = opts.flags;
    const bits = typeof flags==='number'?flags:Number(flags?.[value(cmd,'FlagVariableName')] || 0);
    const floors = Object.keys(data.maps).filter(f => areas.some(id => data.maps[f].areas[id]) &&
      (f !== 'F2_2' || areas.includes('NoahStudio') || this.state.book.Map?.F2>=2) &&
      (f !== 'F2_1' || !(areas.includes('NoahStudio') || this.state.book.Map?.F2>=2)));
    const wait = this.begin('mt-map','选择调查地点');
    const draw = f => {
      const floor = data.maps[f], sheet = img('/resource/'+floor.image,'mt-map-sheet'); box(sheet,floor.box);
      const tabs = node('div','mt-map-tabs');
      for (const id of floors) {
        const button = btn(id.split('_')[0].replace(/^F(\d)/,'$1F'),'mt-tab',() => draw(id));
        button.setAttribute('aria-pressed',String(id===f)); tabs.append(button);
      }
      this.modal.replaceChildren(sheet,tabs);
      areas.forEach((id,i) => {
        if (!floor.areas[id]) return;
        const label = data.areaNames[id]?.[opts.language || 'zh'] || id;
        const room = btn(label,'mt-room',() => this.answer(id));
        room.dataset.id = id; room.dataset.visited = String(!!(bits & (1<<i)));
        if (bits & (1<<i)) room.setAttribute('aria-label',label+'（已调查）');
        box(room,floor.areas[id]); this.modal.append(room);
      });
    };
    if (floors.length) draw(floors[0]);
    return wait;
  }
  async viewBook({language=this.language()}={}) {
    if (this.pending || this.inspecting) return;
    const gen = this.generation;
    this.tick();
    if (gen!==this.generation) return;
    this.inspecting = true;
    try {
      const data = await bookData();
      if (gen!==this.generation || this.pending) throw aborted();
      return this.book(data,Object.keys(groups),{language},false);
    } finally {
      // Once the book opens, its own modal generation owns the inspection and timer.
      if (gen===this.generation) this.inspecting = false;
    }
  }
  book(data,categories,opts,present) {
    const opener = document.activeElement;
    const presentation=opts.presentation;
    const wait = this.begin('mt-book',presentation?.label || (present?'出示证物':'魔女手册'));
    this.inspecting = !present || !!presentation || !!opts.keepDebate;
    this.modal.toggleAttribute('data-deduction',!!presentation);
    if(presentation)this.pending.controller.signal.addEventListener('abort',()=>{
      delete this.modal.dataset.deduction;
      delete this.modal.dataset.review;
    },{once:true});
    this.modal.dataset.inspecting = String(!present);
    const lang = opts.language || 'zh', versionMap = opts.evidenceBook || this.state.book;
    const personal = !present && !!(this.playerProfile || this.state.branchHandbook);
    this.modal.lang = lang === 'ja' ? 'ja' : 'zh-Hans';
    const suffix = (lang === 'ja' ? 'Ja' : 'ZhHans')+'.png', art = uiArt+'UI_WitchBook_1/';
    const title = img(art+'BookTitle@'+suffix,'mt-book-title');
    const tabs = node('nav','mt-book-tabs'), inventory = node('div','mt-book-items'), detail = node('article','mt-book-detail');
    tabs.setAttribute('aria-label',lang==='ja'?'図鑑の分類':'图鉴分类');
    inventory.setAttribute('role','group');
    let cards = [], offset = 0;
    const tail = node('div','mt-book-tail');
    tail.setAttribute('aria-hidden','true');
    const renderStrip = () => {
      // Native ItemList uses a 225-wide cell and 14.5 spacing on a 2560-wide canvas.
      // Native story mode preserves its scroll offset across category changes.
      const pitch = this.modal.clientWidth * 239.5 / 2560;
      const extra = Math.max(0,offset+cardsPerPage-cards.length);
      tail.hidden = !extra || !cards.length;
      tail.style.flex = '0 0 '+Math.max(0,extra*pitch-this.modal.clientWidth*14.5/2560)+'px';
      inventory.scrollLeft = offset*pitch;
      prev.hidden = !cards.length || offset===0;
      next.hidden = offset+cardsPerPage >= cards.length;
      cards.forEach((card,i) => card.tabIndex = i>=offset && i<offset+cardsPerPage ? 0 : -1);
    };
    const moveStrip = direction => {
      if (direction < 0 && offset > 0 || direction > 0 && offset+cardsPerPage < cards.length) {
        offset += direction;
        renderStrip();
      }
    };
    const prev = btn(lang==='ja'?'前へ':'向前一格','mt-book-arrow mt-prev',()=>moveStrip(-1));
    const next = btn(lang==='ja'?'次へ':'向后一格','mt-book-arrow mt-next',()=>moveStrip(1));
    this.modal.append(detail,title,tabs,inventory,prev,next);
    const close = () => {
      this.tick();
      this.answer(null);
      this.actions.onBookClose?.();
      opener?.focus({preventScroll:true});
    };
    if (!present || opts.dismissible) {
      this.modal.append(btn(lang==='ja'?'図鑑を閉じる':'关闭手册','mt-book-close',close));
    }
    const markSelected = select => {
      for (const card of cards) card.setAttribute('aria-pressed',String(card===select));
    };
    const addSealedPage = category => {
      const select = btn('','mt-item',() => {
        markSelected(select);
        detail.replaceChildren(...sealedDetail(category,lang));
      });
      select.dataset.locked = '';
      select.dataset.variant = category==='Note' ? '1' : '2';
      select.setAttribute('aria-label',sealedName+(lang==='ja'?'（未収録）':'（尚未收录）'));
      select.append(node('span','mt-item-name',sealedName));
      inventory.append(select);
      cards.push(select);
    };
    const openPage=(category,selected)=>draw.call(this,category,selected);
    function draw(category,selected) {
      inventory.replaceChildren(); detail.replaceChildren();
      this.modal.dataset.category = category;
      for (const b of tabs.children) b.setAttribute('aria-pressed',String(b.dataset.group===category));
      cards = [];
      const indexed = personal && !!sealedPages[category];
      inventory.toggleAttribute('data-indexed',indexed);
      inventory.setAttribute('aria-label',indexed ? (lang==='ja'?'図鑑の項目':'图鉴条目') : (lang==='ja'?'登録項目':'已收录条目'));
      if (personal || presentation) offset = 0;
      const player = !present && category === 'Profile' ? playerEntry(this.playerProfile,data.authors,lang,this.publicIdentity?.()) : null;
      const ids = Object.keys(data.entries[category] || {});
      if (player) { ids.unshift(player.id); offset = 0; }
      // The version map records unlock operations; catalog order comes from the native data assets.
      for (const id of ids) {
        const own = player?.id === id;
        const version = versionMap[category]?.[id];
        const entry = version > 0 && data.entries[category]?.[id]?.[version];
        if (!own && !entry) {
          if (indexed) addSealedPage(category);
          continue;
        }
        const title = own ? player.name : entry.name[lang] || entry.name.zh || id;
        const itemName = own ? player.role+' · '+title : clean(title);
        const select = btn('','mt-item',() => {
          if(opts.acceptEvidence){this.stopToast?.();this.toast.hidden=true;}
          markSelected(select);
          detail.replaceChildren(bookDetail(data,category,id,version,lang,player,personal ? versionMap.Profile || {} : undefined,
            personal && this.state.noahAlias));
          if (own && this.actions.onPlayerDossier) {
            const dossier = btn(lang==='ja'?'五維ステータス':'查看五维','mt-player-dossier',
              () => this.actions.onPlayerDossier(player.id,dossier));
            dossier.setAttribute('aria-haspopup','dialog');
            detail.append(dossier);
          }
          if (!own) this.actions.onBookDetail?.(category,id,version);
          const copy = detail.querySelector('.mt-book-copy');
          if (copy) {
            copy.onscroll = () => updateBookScrollTrack(copy);
            copy.onpointerdown = dragBookScrollTrack;
            copy.querySelector('.ma-identity-source')?.addEventListener('toggle',()=>updateBookScrollTrack(copy));
            updateBookScrollTrack(copy);
            document.fonts.ready.then(() => {if (copy.isConnected) updateBookScrollTrack(copy);});
          }
          if(presentation){
            presentation.select({category,id,itemName,detail,modal:this.modal,inventory,openPage,
              submit:value=>this.answer(value)});
          }else if (present) {
            const submit = btn(lang==='ja'?'提示':'出示','mt-submit',() => {
              if(opts.acceptEvidence && !opts.acceptEvidence(id)){
                this.showToast(lang==='ja'?'この証拠では説明できない。':'这件证物回答不了刚才的问题。再选一件。');
                return;
              }
              if(opts.acceptEvidence){this.stopToast?.();this.toast.hidden=true;}
              this.answer(id);
            });
            submit.style.backgroundImage = 'url("'+art+'PresentButtonBody@'+suffix+'")';
            submit.dataset.id = id; detail.append(submit);
          }
        });
        select.dataset.id=id;
        select.setAttribute('aria-label',itemName);
        select.title = itemName;
        if (own) {
          select.dataset.player = '';
          select.append(player.picture('mt-item-icon'));
        } else if (entry.image) select.append(img('/resource/'+entry.image,'mt-item-icon'));
        const label = node('span','mt-item-name');
        if (category === 'Rule') {
          label.append(groups.Rule[lang==='ja'?1:0],document.createElement('br'),splitRuleTitle(title)[0]);
        } else if (own) label.textContent = title;
        else label.append(typeset(title));
        select.dataset.variant = category==='Note' ? '1' : label.querySelector('br') ? '3' : '2';
        select.append(label);
        inventory.append(select);
        cards.push(select);
      }
      inventory.append(tail);
      if (!cards.length) inventory.append(node('p','mt-empty',lang==='ja'?'登録されている項目はありません。':'本页尚无已收录的条目。'));
      else {
        const preferred = selected || presentation?.selected(category);
        const initial = Math.max(0,cards.findIndex(card=>preferred ? card.dataset.id===preferred : !card.hasAttribute('data-locked')));
        if (indexed || presentation) offset = Math.max(0,initial-cardsPerPage+1);
        cards[initial].click();
      }
      renderStrip();
    }
    for (const category of categories) {
      const tab = btn(groups[category]?.[lang==='ja'?1:0] || category,'mt-tab',() => {
        tab.dataset.opened = 'true';
        draw.call(this,category);
      });
      tab.style.setProperty('--inactive','url("'+art+'TabLabel_'+category+'_Inactive@'+suffix+'")');
      tab.style.setProperty('--active','url("'+art+'TabLabel_'+category+'_Active@'+suffix+'")');
      tab.dataset.group=category;tabs.append(tab);
    }
    if (categories.length) openPage(presentation?.initial || categories[0]);
    this.modal.onkeydown = event => {
      if (event.key === 'Tab') {
        const stops = [...this.modal.querySelectorAll('button:enabled,textarea:enabled')].filter(b=>b.tabIndex>=0 && b.getClientRects().length);
        const edge = event.shiftKey ? stops[0] : stops.at(-1);
        if (stops.length && document.activeElement===edge) {
          event.preventDefault();
          (event.shiftKey ? stops.at(-1) : stops[0]).focus({preventScroll:true});
        }
        return;
      }
      if (event.key === 'Escape' && !event.isComposing && (!present || opts.dismissible)) {
        event.preventDefault(); event.stopPropagation(); close(); return;
      }
      const inTabs = tabs.contains(event.target), inItems = inventory.contains(event.target);
      if (!inTabs && !inItems) return;
      const group = inTabs ? tabs : inventory;
      const buttons = [...group.querySelectorAll('button')];
      const directions = inTabs ? ['ArrowUp','ArrowDown'] : ['ArrowLeft','ArrowRight'];
      if (!directions.includes(event.key) && event.key !== 'Home' && event.key !== 'End') return;
      event.preventDefault(); event.stopPropagation();
      const at = buttons.indexOf(event.target.closest('button'));
      const step = event.key === directions[0] ? -1 : 1;
      let index;
      if (event.key === 'Home') index = 0;
      else if (event.key === 'End') index = buttons.length - 1;
      else index = Math.max(0,Math.min(buttons.length - 1,at + step));
      const target = buttons[index];
      if (inItems && target) {
        if (index < offset) offset = index;
        if (index >= offset+cardsPerPage) offset = index-cardsPerPage+1;
        renderStrip();
      }
      target?.focus({preventScroll:true});
      target?.click();
    };
    this.bookObserver = new ResizeObserver(() => {
      renderStrip();
      updateBookScrollTrack(detail.querySelector('.mt-book-copy'));
    });
    this.bookObserver.observe(this.modal);
    (inventory.querySelector('button[aria-pressed=true]') || tabs.querySelector('button:enabled'))?.focus({preventScroll:true});
    return wait;
  }
  waitExecution() {
    if (this.executionConfirmed) return Promise.resolve(true);
    if (!this.executionShown) return Promise.reject(new Error('处刑按钮尚未出现'));
    if (this.executionWait) return this.executionWait;
    const label = this.language() === 'ja' ? '処刑（クリックまたは長押し）' : '处刑（点击或长按）';
    const wait = this.begin('mt-execution',label);
    this.executionWait = wait;
    const phone = node('div','mt-execution-phone');
    const trigger = btn(label,'mt-execute',event => {
      if (!event.detail || tapped) confirm();
    });
    trigger.title = label;
    this.modal.append(phone,trigger);
    let pressedAt = null, tapped = false, fill = 0, previous = performance.now(), frame, confirmedAt = null;
    const press = () => { pressedAt = performance.now(); };
    const release = () => { pressedAt = null; };
    // A quick activation confirms. Releasing an unfinished long press still lets its gauge drain.
    const isTap = () => pressedAt !== null && performance.now() - pressedAt < 500;
    const confirm = () => {
      if (this.externalPause || confirmedAt !== null) return;
      confirmedAt = performance.now();
      trigger.style.setProperty('--fill','100%');
      trigger.classList.add('confirmed');
    };
    const step = time => {
      const dt = Math.min(.1,(time - previous)/1000);
      previous = time;
      if (confirmedAt === null && !this.externalPause) {
        fill = Math.min(1,Math.max(0,fill + dt * (pressedAt !== null ? 0.15 : -0.24)));
        trigger.style.setProperty('--fill',Math.round(100*fill)+'%');
        if (fill === 1) confirm();
      } else if (confirmedAt !== null && time - confirmedAt >= 1600 && !this.externalPause) {
        this.executionConfirmed = true;
        this.executionShown = false;
        this.answer(true);
        return;
      }
      frame = requestAnimationFrame(step);
    };
    trigger.onpointerdown = event => {
      if (!event.isPrimary || event.button !== 0) return;
      tapped = false;
      press();
    };
    trigger.onpointerup = event => {
      if (!event.isPrimary || event.button !== 0) return;
      tapped = isTap() && trigger.contains(document.elementFromPoint(event.clientX,event.clientY));
      release();
    };
    trigger.onpointerleave = trigger.onpointercancel = release;
    const activates = key => key === ' ' || key === 'Enter';
    trigger.onkeydown = event => {
      if (!activates(event.key)) return;
      event.preventDefault();
      if (!event.repeat) press();
    };
    trigger.onkeyup = event => {
      if (!activates(event.key)) return;
      event.preventDefault();
      if (isTap()) trigger.click();
      release();
    };
    trigger.onblur = release;
    window.addEventListener('blur',release);
    this.executionCleanup=()=>{cancelAnimationFrame(frame);window.removeEventListener('blur',release);this.executionWait=null;};
    trigger.focus({preventScroll:true}); frame=requestAnimationFrame(step);
    return wait;
  }
  command(cmd, {path,language,text,flags}={}) {
    this.tick();
    const st=this.state;
    if (path) st.path=path;
    switch (cmd.type) {
      case 'ShowToastUI': {
        const parts = cmd.params.Text?.raw?.parts || value(cmd,'Text')?.parts || [];
        this.showToast(parts.map(part => {
          const label = part.id ? text?.(part.id) ?? part.text : part.text;
          if (language === 'zh') {
            // Adv05 of Act02 Chapter05 leaves this localization blank. Translate its original 最終章.
            if (part.id === 'Toast_111' && label === '最終章') return '最终章';
            // Debug_Ui leaves this blank. Act01 Chapter01 Adv07 supplies the same Toast_001 in Chinese.
            if (part.id === 'Toast_001' && label === '魔女図鑑 更新…') return '魔女图鉴 更新…';
          }
          return label;
        }).join(''));
        break;
      }
      case 'UpdateAudioPlayerUi': {
        const parameter = cmd.params.TrackName;
        st.trackName = parameter?.raw?.parts?.map(part => part.expression ? flags?.[part.expression] : part.text).join('')
          || parameter?.value || '';
        break;
      }
      case 'SetTrialTimer':
        st.duration=st.remaining=Math.max(0,Number(value(cmd,'Time') || 0)); st.timedOut=false;break;
      case 'ChangeTrialMode': st.trial=!!value(cmd,'Enable'); if (!st.trial) st.debating=false;break;
      case 'ChangeDebateMode': st.debating=!!value(cmd,'Enable'); if (!st.debating) this.dismissDebate();break;
      case 'ChangeTrialPauseMode': {
        const enable=!!value(cmd,'Enable');
        st.pauseDepth=Math.max(0,st.pauseDepth+(enable?1:-1));
        if (value(cmd,'ProcessTimer') && (enable || !st.pauseDepth)) st.timerPaused=enable;
        break;
      }
      case 'SetBadId': st.badId=String(value(cmd,'CommonBadEndId')).padStart(2,'0');break;
      case 'Damage': break; // v1.1.2 Damage.Execute returns a completed task with no state change.
      case 'RecordCorrectChoice': {
        const n=value(cmd,'Number'); if (!st.correct.includes(n)) st.correct.push(n); break;
      }
      case 'ClearWitchBook': case 'UpdateWitchBook': updateWitchBook(st,cmd);break;
      case 'ShowWitchBookUi': return this.viewBook({language}).then(()=>true);
      case 'ShowUI': case 'HideUI': {
        const visible=cmd.type==='ShowUI';
        let handled=false;
        for (const name of list(value(cmd,'UINames'))) {
          if (name==='WitchBookButtonUI') {
            st.bookVisible=visible;
            st.profileBookHidden=!visible;
          }
          else if (name==='DebateUI') st.clockVisible=visible;
          else if (name==='SoundTestUI') st.soundVisible=visible;
          else if (name==='ExecutionButton') {
            this.executionShown=visible; this.executionConfirmed=false;
            if (!visible && this.executionWait) this.cancelPending();
          } else continue;
          handled=true;
        }
        this.sync();return handled;
      }
      default: return false;
    }
    this.sync();return true;
  }
}
