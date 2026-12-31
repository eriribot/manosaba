import {inputBridge} from './manosaba-input.js';
import {bindPadTouches} from './manosaba-keypad-layout.js';

const letters = ['qwertyuiop','asdfghjkl','zxcvbnm'];
const latinSymbols = [['1234567890','-_/.:@#+=','?!&%*(),'],['[]{}<>~','$^|\\`',';\'"']];
const symbols = ['1234567890','，。？！：；、…','（）「」—‘’'];

const cangjie='日月金木水火土竹戈十大中一弓人心手口尸廿山女田難卜重';
function button(text, label) {
  const element = document.createElement('button');
  element.type = 'button';
  element.textContent = text;
  if (label) element.setAttribute('aria-label',label);
  return element;
}

export function bindChatKeypad(composer) {
  return bindKeypad([composer],composer.closest('#sheld'));
}
export function bindProfileKeypad(dialog) {
  return bindKeypad([...dialog.querySelectorAll('.ma-profile-fields input,.ma-profile-fields textarea')],dialog);
}
export function bindSpeechKeypad(dialog,field) { return bindKeypad([field],dialog); }
export function bindSettingsKeypad(panel,fields) { return bindKeypad(fields,panel,true); }

function bindKeypad(fields,host,settings=false) {
  if (!host || !fields.length) return () => {};
  // Settings never connect to any candidate provider, including while pasting.
  const bridge=inputBridge();
  const chat=fields[0].id==='send_textarea';
  const root=chat?document.documentElement:host;
  const events=new AbortController(),listeners={signal:events.signal};
  const originalModes=new Map(fields.map(field=>[field,field.getAttribute('inputmode')]));
  let composer=fields[0],opener;
  if (chat) {
    opener = button('','打开横向键盘');
    opener.id = 'manosaba-open-keypad';
    opener.title = '打开横向键盘';
    opener.innerHTML = '<svg aria-hidden="true" viewBox="0 0 24 18" width="23" height="18" fill="none" stroke="currentColor" stroke-width="1.6"><rect x="1" y="1" width="22" height="16" rx="2"/><path d="M4 5h2m1.5 0h2m1.5 0h2m1.5 0h2m1.5 0h2M4 9h2m1.5 0h2m1.5 0h2m1.5 0h2m1.5 0h2M7 13h10"/></svg>';
    composer.after(opener);
  } else {
    opener = button(settings?'英文键盘':'横向键盘',settings?'打开内置英文键盘':'打开横向键盘');
    opener.className = 'ma-input-method';
    if (settings) host.querySelector('.ma-director-switch')?.append(opener);
    else if (host.id === 'player-speech') host.querySelector('footer').prepend(opener);
    else host.append(opener);
  }

  const normalName=opener.getAttribute('aria-label');
  const normalText=opener.textContent;
  const backLabel=document.createElement('span');
  backLabel.textContent='切回横向键盘';
  if(chat)opener.append(backLabel);
  const pad = document.createElement('section');
  pad.id = 'manosaba-keypad';
  pad.setAttribute('aria-label','横向键盘');
  pad.tabIndex = -1;
  pad.hidden = true;
  pad.innerHTML = `
    <header class="ma-pad-head">
      <button type="button" class="ma-pad-grip" aria-label="拖动悬浮键盘，轻点换边" title="左右拖动或点按换边" hidden>⠿</button>
      <button type="button" data-key="scheme" class="ma-pad-mode" aria-haspopup="true" aria-expanded="false"></button>
      <div class="ma-pad-picks" aria-label="候选词">
        <output aria-label="输入编码"></output><div class="ma-pad-words"></div>
      </div>
      <button type="button" data-key="layout" aria-label="键盘布局" aria-haspopup="true" aria-expanded="false">布局</button>
      <button type="button" data-key="system" title="系统键盘方向由手机决定" aria-label="系统键盘">系统<span>键盘</span></button>
      <button type="button" data-key="close" aria-label="收起侧边键盘">收起</button>
    </header>
    <div class="ma-pad-keys"></div>
    <div class="ma-pad-schemes" aria-label="输入方案" hidden></div>`;
  host.append(pad);
  const modeLabel=pad.querySelector('.ma-pad-mode'),menu=pad.querySelector('.ma-pad-schemes');
  const picks=pad.querySelector('.ma-pad-picks'),keys=pad.querySelector('.ma-pad-keys');
  const preedit=picks.querySelector('output'),wordBar=picks.querySelector('.ma-pad-words');
  let mode=settings?'en':'zh', lastLetters=mode, shift=false, symbolPage=0;
  let spelling='',candidates=[],parents=[],chatShell,caret,watcher,connection,pending=false;
  const compositions=new WeakMap(),queuedKeys=[];
  let typed='',releasePad;
  let progress='',failure='',previous=false,next=false,iceState='雾凇词表后台加载中';
  let {scheme,system,learn,layout='center',dock='right'}=bridge.settings();
  const layoutButton=pad.querySelector('[data-key="layout"]');
  const touches=bindPadTouches({pad,keys,root,bridge,settings,press:pressKey,listeners});
  const method=()=>bridge.list().find(item=>item.id===scheme);

  function restoreNativeInputMode(field) {
    const original = originalModes.get(field);
    if (original === null) field.removeAttribute('inputmode');
    else field.setAttribute('inputmode',original);
  }
  function applyMethod() {
    const pref=bridge.settings();
    const changed=pref.scheme!==scheme||pref.learn!==learn;
    const moved=pref.layout!==layout || pref.dock!==dock;
    ({scheme,system,learn,layout='center',dock='right'}=pref);
    for (const field of fields) {
      if (!system)field.setAttribute('inputmode','none');
      else restoreNativeInputMode(field);
    }
    opener.dataset.method=system?'system':'side';
    opener.title=system?'切回横向键盘':normalName;
    opener.setAttribute('aria-label',opener.title);
    if(chat)backLabel.hidden=!system;
    else opener.textContent=system?'切回横向键盘':normalText;
    if(pad.hidden)return;
    if(system)return hide();
    if(moved){
      touches.configure({layout,dock});
      drawKeys();
    }
    if(!settings&&changed) {
      release();
      mode=lastLetters='zh';
      showMenu(false);
      drawKeys();
      connect();
    }
    if(!menu.hidden)showMenu(menu.dataset.kind);
  }
  const unlisten=bridge.listen(applyMethod);
  applyMethod();

  function readCaret() {
    caret = {value:composer.value,start:composer.selectionStart ?? composer.value.length,end:composer.selectionEnd ?? composer.value.length};
  }
  function followCaret(field) {
    if(field.tagName!=='TEXTAREA')return;
    // The pad takes focus, so the browser won't scroll a textarea on its own.
    // Follow only the current selection, including multiline text pasted by ST.
    requestAnimationFrame(()=>{
      if(field!==composer||pad.hidden||!field.isConnected)return;
      if(field.selectionEnd===field.value.length)field.scrollTop=field.scrollHeight;
      else if(field.selectionStart===0)field.scrollTop=0;
    });
  }
  function insert(text, deleting = false) {
    if (!composer.isConnected || composer.readOnly || composer.disabled) return;
    if (caret?.value !== composer.value || composer.selectionStart !== composer.selectionEnd) readCaret();
    let {start,end} = caret;
    if (deleting && start === end && start) {
      const prefix = composer.value.slice(0,start);
      const segments = typeof Intl.Segmenter === 'function' ? new Intl.Segmenter().segment(prefix) : null;
      start = segments ? segments.containing(start-1).index : start-Array.from(prefix).pop().length;
    }
    if (composer.maxLength >= 0 && composer.value.length-end+start+text.length > composer.maxLength) return;
    composer.setRangeText(text,start,end,'end');
    const position = start+text.length;
    composer.setSelectionRange(position,position);
    followCaret(composer);
    caret = {value:composer.value,start:position,end:position};
    composer.dispatchEvent(new InputEvent('input',{bubbles:true,inputType:deleting ? 'deleteContentBackward' : 'insertText',data:deleting ? null : text}));
    return true;
  }
  function showPicks() {
    picks.hidden=settings||!menu.hidden;
    if(settings)return;
    preedit.textContent=spelling;
    wordBar.replaceChildren();
    if(failure) {
      const retry=key('retry',failure+' · 重试');
      retry.className='ma-retry-input';
      wordBar.append(retry);
    } else if(progress) {
      wordBar.textContent=progress;
    } else if(!spelling) {
      const english=mode==='en'||(mode==='symbols'&&lastLetters==='en');
      for(const mark of (english?['?','!',"'",':','@','/']:['？','！','……','：','「','」']))wordBar.append(key(mark));
    } else if(!pending) {
      if(previous)wordBar.append(key('previous','‹','上一页候选'));
      for(const [i,text] of candidates.entries()) {
        if(!text)continue;
        const choice=button(text);
        choice.dataset.pick=String(i);
        wordBar.append(choice);
      }
      if(next)wordBar.append(key('next','›','下一页候选'));
      if(!candidates.length)wordBar.append(key('raw','直接输入'));
    }
    wordBar.scrollLeft=0;
  }
  function release() {
    connection?.close();
    connection=null;
    queuedKeys.length=0;
    typed=spelling=progress=failure='';
    pending=previous=next=false;
    candidates=[];
  }
  function editCode(code,key) {
    if(key==='BackSpace')return code.slice(0,-1);
    return key?.length===1 && key!==' ' ? code+key : code;
  }
  function connect() {
    if(settings||mode!=='zh'||pad.hidden||connection)return;
    const item=method();
    progress=item.external?'连接中…':'准备 '+item.name+'…';
    const error=code=>{
      connection=null;progress='';pending=false;
      failure=({network:'方案下载失败',integrity:'方案校验失败',storage:'记词不可用',timeout:'输入法未响应'})[code]||'输入法不可用';
      showPicks();
    };
    try{
      connection=bridge.open(m=>{
        if(pad.hidden||events.signal.aborted)return;
        if(m.error)return error(m.error);
        if(Number.isInteger(m.tables)){
          iceState=m.tables===2?'雾凇基础和扩展词表已就绪':
            m.done===2?(m.tables?'已载入部分雾凇词表':'雾凇暂不可用，已保留基础拼音'):'雾凇词表后台加载中';
          const label=menu.querySelector('.ma-ice-state');
          if(label)label.textContent=iceState;
          return;
        }
        if(m.ready)progress='';
        else if(m.loading)progress='载入 '+item.name+' '+m.loading+'/'+m.total;
        else {
          pending=m.pending;
          // A commit can arrive after the next word's first keystroke.
          // Retire only the acknowledged keys, never replay committed text.
          const key=queuedKeys.shift();
          typed=m.preedit?editCode(typed,key):'';
          if(m.commit)insert(m.commit);
          if(!m.pending){
            spelling=m.preedit; candidates=m.candidates;
            previous=m.previous;next=m.next;
          }
        }
        showPicks();
      });
    }catch{error('engine');}
    showPicks();
  }
  function send(command) {
    if(!connection?.send(command))return;
    pending=true;
    if(!method()?.external)queuedKeys.push(command.key);
    spelling=editCode(spelling,command.key);
    showPicks();
  }
  function finishSpelling(useRaw=false) {
    if(spelling)insert((!pending&&!useRaw&&candidates[0])||spelling);
    if(spelling||pending) {
      release();
      showPicks();
    }
  }
  // Don't choose a word on the player's behalf during a hand-off. Keep only
  // the unfinished built-in code on its own field, never the displayed roots,
  // a live worker, API credentials or an external provider's key history.
  function rememberSpelling() {
    if(!spelling || caret?.value!==composer.value)return;
    if(method()?.external)return finishSpelling();
    const code=queuedKeys.reduce(editCode,typed);
    if(code)compositions.set(composer,{...caret,scheme,code});
  }
  function resumeSpelling() {
    const saved=compositions.get(composer);
    compositions.delete(composer);
    const resume=saved && saved.scheme===scheme && saved.value===composer.value && !method()?.external;
    if(resume){
      mode=lastLetters='zh';
      composer.setSelectionRange(saved.start,saved.end);
      readCaret();
    }
    drawKeys();
    showPicks();
    connect();
    if(resume)for(const key of saved.code)send({key});
  }
  function showMenu(kind) {
    if(settings && kind==='scheme')return;
    touches.reset();
    menu.hidden=!kind;
    menu.dataset.kind=kind||'';
    menu.setAttribute('aria-label',kind==='layout'?'键盘布局':'输入方案');
    modeLabel.setAttribute('aria-expanded',String(kind==='scheme'));
    layoutButton.setAttribute('aria-expanded',String(kind==='layout'));
    keys.inert=!!kind;
    picks.hidden=settings||!!kind;
    if(!kind)return;
    menu.replaceChildren();
    if(kind==='layout'){
      const group=document.createElement('div');
      group.className='ma-layout-options';
      for(const [id,label] of [['center','居中'],['floating','悬浮'],['split','分体']]){
        const b=button(label);
        b.dataset.layout=id;
        b.setAttribute('aria-pressed',String(id===layout));
        const icon=document.createElement('span');
        icon.setAttribute('aria-hidden','true');
        b.prepend(icon);
        group.append(b);
      }
      const tip=document.createElement('p');
      tip.textContent='按住字母可滑到邻键，松手输入。悬浮时拖动 ⠿ 或轻点换边。';
      menu.append(group,tip);
      if(/Android/i.test(navigator.userAgent)&&navigator.vibrate){
        const on=bridge.settings().haptic!==false;
        const haptic=key('haptic',on?'按键轻振已开':'按键轻振已关');
        haptic.setAttribute('aria-pressed',String(on));
        menu.append(haptic);
      }
      return;
    }
    const group=document.createElement('div');
    group.className='ma-schemes';
    for(const item of bridge.list()) {
      const option=button(item.name);
      option.dataset.scheme=item.id;
      option.setAttribute('aria-pressed',String(item.id===scheme));
      group.append(option);
    }
    const help=document.createElement('p');
    help.textContent=method()?.external?'由所选输入法处理本次按键与记词。':'游戏专名优先，雾凇词表随新版资源安装。Rime 在本机选词，记词只保存在当前站点。';
    menu.append(group);
    if(!method()?.external){
      const choice=key('learn',learn?'记词已开':'记词已关','本机记词');
      choice.setAttribute('aria-pressed',String(learn));
      menu.append(choice);
    }
    if(scheme==='pinyin_simp'){
      const status=document.createElement('p');
      status.className='ma-ice-state';status.textContent=iceState;
      menu.append(status);
    }
    menu.append(help);
  }
  function key(value, text=value, label) {
    const el = button(text,label);
    el.dataset.key = value;
    return el;
  }
  function drawKeys() {
    keys.replaceChildren();
    pad.dataset.language = mode;
    const language = mode === 'zh' ? method().name : mode === 'en' ? 'English' : '数字与符号';
    const label = composer.labels?.[0]?.textContent.trim() || composer.getAttribute('aria-label');
    modeLabel.textContent = (mode==='en'?'英文':mode==='symbols'?'符号':language)+(settings?'':' ▾');
    modeLabel.disabled=settings;
    modeLabel.title=(!chat && label ? label+' · ':'')+(settings?'英文键盘':'选择输入方案');
    modeLabel.setAttribute('aria-expanded',String(!menu.hidden&&menu.dataset.kind==='scheme'));
    const ascii = lastLetters === 'en';
    const rows = mode === 'symbols' ? (ascii ? latinSymbols[symbolPage] : symbols) : letters;
    const split=layout==='split',english=mode==='en'||(mode==='symbols'&&ascii);
    function banks(line,count){
      const buttons=[...line.children];
      line.replaceChildren();
      for(const list of [buttons.slice(0,count),buttons.slice(count)]){
        const side=document.createElement('div');
        side.className='ma-pad-bank';
        side.append(...list);
        line.append(side);
      }
    }
    rows.forEach((row,i) => {
      const line = document.createElement('div');
      line.className = 'ma-pad-row';
      if (i === 2 && (!split || mode==='symbols')) line.append(mode === 'en' ? key('shift','⇧','切换大小写')
        : mode === 'zh' ? key('separator','分词','拼音分词（如 西安 xi’an）') : ascii ? key('more-symbols',symbolPage ? '1/2' : '2/2','更多符号') : key('.'));
      for (const letter of row) {
        const el=key(letter,mode==='en'&&shift ? letter.toUpperCase() : letter);
        if(mode==='zh'&&scheme==='cangjie5'){
          const root=document.createElement('small');
          root.textContent=cangjie[letter.charCodeAt(0)-97];
          el.append(root);
        }
        line.append(el);
      }
      if (split && mode!=='symbols'){
        if(i===1)line.append(mode==='en'?key('shift','⇧','切换大小写'):key('separator','分词','拼音分词'));
        if(i===2)line.append(key(english?',':'，'),key(english?'.':'。'));
      }
      if (i === 2) line.append(key('erase','⌫','退格'));
      if (split)banks(line,Math.ceil(line.children.length/2));
      keys.append(line);
    });
    const actions = document.createElement('div');
    actions.className = 'ma-pad-row ma-pad-actions';
    actions.append(key('symbols',mode==='symbols'?'ABC':'123','切换数字符号'));
    if (!settings) actions.append(key('language',(mode==='symbols'?lastLetters:mode)==='en'?'中':'英','切换中英文'));
    else if (navigator.clipboard?.readText) actions.append(key('paste','粘贴'));
    const newline=key('newline',composer.tagName==='TEXTAREA'?'换行':'完成');
    if(split){
      actions.append(key('space','空格','左侧空格或选词'));
      const at=actions.children.length;
      actions.append(key('space','空格','右侧空格或选词'),key(english?'?':'？'),newline);
      banks(actions,at);
    }else actions.append(key(english ? ',' : '，'),key('space','空格','空格或选中首选词'),
      key(english ? '.' : '。'),newline);
    keys.append(actions);
  }
  function cleanupParents() {
    touches.close();
    root.removeAttribute('data-manosaba-keypad');
    composer.removeAttribute('data-ma-key-target');
    for (const parent of parents) parent.removeAttribute('data-manosaba-profile-keypad');
    parents = [];
    chatShell?.removeAttribute('data-manosaba-draft-keypad');
    chatShell=undefined;
    watcher?.destroy();
    watcher = undefined;
  }
  function hide(commit = true) {
    if (pad.hidden) return;
    releasePad?.();
    releasePad=undefined;
    if (commit) finishSpelling();
    release();
    wordBar.replaceChildren();
    preedit.textContent='';
    showMenu(false);
    caret = null;
    pad.hidden = true;
    cleanupParents();
  }
  function open() {
    if (composer.disabled || composer.readOnly || !pad.hidden || system) return;
    releasePad=bridge.claimKeypad(()=>{
      rememberSpelling();
      hide(false);
    });
    pad.hidden = false;
    readCaret();
    root.setAttribute('data-manosaba-keypad','');
    touches.configure({layout,dock});
    composer.setAttribute('data-ma-key-target','');
    if (chat) {
      chatShell=host.querySelector('#manosaba-local-stage')?.contentDocument?.documentElement;
      chatShell?.setAttribute('data-manosaba-draft-keypad','');
    } else {
      let container = window.frameElement;
      while (container && ['ma-stage','ma-handheld-stage','manosaba-local-stage'].includes(container.id)) {
        const parent = container.ownerDocument.documentElement;
        parents.push(parent);
        parent.setAttribute('data-manosaba-profile-keypad','');
        container = container.ownerDocument.defaultView.frameElement;
      }
    }
    pad.focus({preventScroll:true});
    followCaret(composer);
    try { navigator.virtualKeyboard?.hide?.(); } catch { /* inputmode already suppresses the native keyboard */ }
    resumeSpelling();
    if (typeof window.CloseWatcher === 'function') {
      watcher = new CloseWatcher();
      watcher.onclose = () => { hide(); (opener || composer).focus({preventScroll:true}); };
    }
  }

  function dismiss(){
    hide();
    opener.focus({preventScroll:true});
  }
  function useSideKeyboard(field=composer){
    if(events.signal.aborted||field.disabled||field.readOnly||!field.isConnected)return;
    const start=field.selectionStart,end=field.selectionEnd;
    if(system)bridge.select({system:false});
    if(document.activeElement===field)field.blur();
    try {navigator.virtualKeyboard?.hide?.();} catch { /* native focus already released */ }
    if(start!==null&&end!==null)field.setSelectionRange(start,end);
    open();
  }
  opener.addEventListener('pointerdown',event=>event.preventDefault(),listeners);
  opener.addEventListener('click',()=>{
    if(!pad.hidden)return dismiss();
    useSideKeyboard();
  },listeners);
  for(const field of fields){
    function selectField(){
      if(composer===field)return;
      if(!pad.hidden){
        rememberSpelling();
        release();
        touches.reset();
      }
      composer.removeAttribute('data-ma-key-target');
      composer=field;
      if(!pad.hidden){
        readCaret();composer.setAttribute('data-ma-key-target','');resumeSpelling();
      }
    }
    field.setAttribute('data-ma-input-field','');
    field.addEventListener('input',()=>compositions.delete(field),listeners);
    field.addEventListener('manosaba:side-keyboard',event=>{
      event.preventDefault();
      selectField();
      useSideKeyboard(field);
    },listeners);
    field.addEventListener('focus',selectField,listeners);
    field.addEventListener('click',event=>{
      if(system||(chat&&!event.isTrusted)||field.readOnly||field.disabled)return;
      selectField();
      if(pad.hidden)open();
      else {readCaret();pad.focus({preventScroll:true});}
    },listeners);
    field.addEventListener('manosaba:edit-draft',event=>{
      if(system)return;
      event.preventDefault();selectField();open();
    },listeners);
  }
  const beforeSubmit=()=>{if(!pad.hidden)finishSpelling();};
  host.querySelector('#send_but')?.addEventListener('click',beforeSubmit,{capture:true,signal:events.signal});
  host.querySelector('form')?.addEventListener('submit',beforeSubmit,{capture:true,signal:events.signal});
  pad.addEventListener('mousedown',event=>{if(event.target.closest('button'))event.preventDefault();},listeners);
  function pressKey(value) {
    switch(value) {
      case 'scheme':case 'layout':showMenu(!menu.hidden && menu.dataset.kind===value?false:value);return;
      case 'haptic':bridge.select({haptic:bridge.settings().haptic===false});return;
      case 'learn':finishSpelling();bridge.select({learn:!learn});return;
      case 'retry':release();connect();return;
      case 'system': {
        // A fullscreen chat hides its idle composer. Keep it laid out across
        // the hand-off so focus() runs synchronously inside this user gesture.
        const expose=chat&&root.hasAttribute('data-ma-immersive');
        if(expose)root.setAttribute('data-ma-expose-draft','');
        try {
          hide();
          bridge.select({system:true});
          composer.focus({preventScroll:true});
        } finally {
          if(expose)requestAnimationFrame(()=>root.removeAttribute('data-ma-expose-draft'));
        }
        return;
      }
      case 'close':dismiss();return;
      case 'paste': {
        const target=composer;
        return Promise.resolve(navigator.clipboard?.readText?.()).then(text=>{
          if(text&&target===composer&&!pad.hidden&&!events.signal.aborted)insert(text);
        }).catch(()=>{modeLabel.textContent='可长按输入框粘贴';});
      }
      case 'more-symbols':symbolPage=1-symbolPage;drawKeys();return;
      case 'previous':case 'next':send({previous:value==='previous'});return;
      case 'erase':
        if(spelling||pending)send({key:'BackSpace'});else insert('',true);
        return;
      case 'space':
        if(spelling||pending)send({key:' '});else insert(' ');
        return;
      case 'raw':finishSpelling(true);return;
      case 'newline':
        if(spelling||pending){send({key:'Return'});return;}
        if(composer.tagName==='TEXTAREA')insert('\n');else dismiss();
        return;
      case 'symbols':
        finishSpelling();
        if(mode==='symbols')mode=lastLetters;
        else {lastLetters=mode;mode='symbols';symbolPage=0;}
        drawKeys();showPicks();connect();return;
      case 'language':
        finishSpelling();release();
        mode=lastLetters=(mode==='symbols'?lastLetters:mode)==='en'?'zh':'en';
        shift=false;drawKeys();showPicks();connect();return;
      case 'shift':shift=!shift;drawKeys();return;
      case 'separator':if(spelling&&!spelling.endsWith("'"))send({key:"'"});return;
    }
    if(mode==='zh'&&/^[a-z]$/.test(value)){
      if(!connection&&!failure)connect();
      send({key:value});return;
    }
    finishSpelling();
    insert(mode==='en'&&shift?value.toUpperCase():value);
    if(shift){shift=false;drawKeys();}
  }
  pad.addEventListener('click',event=>{
    const el=event.target.closest('button');
    if(!el||pad.hidden)return;
    if(el.classList.contains('ma-pad-grip'))return;
    if(el.dataset.layout){
      showMenu(false);
      bridge.select({layout:el.dataset.layout});
      pad.focus({preventScroll:true});
      return;
    }
    if(el.dataset.scheme){
      finishSpelling();
      showMenu(false);
      if(el.dataset.scheme===scheme){
        mode=lastLetters='zh';drawKeys();connect();
      }else bridge.select({scheme:el.dataset.scheme});
      return;
    }
    if(el.dataset.pick!==undefined){if(!pending)send({pick:Number(el.dataset.pick)});return;}
    void pressKey(el.dataset.key);
  },listeners);
  // Handle hardware keys only while this keypad has focus. Never intercept an
  // IME's real composition or any other application field.
  pad.addEventListener('keydown',event=>{
    if(pad.hidden||event.isComposing||event.ctrlKey||event.metaKey||event.altKey)return;
    const k=event.key;
    if(k==='Escape'){
      event.preventDefault();event.stopPropagation();
      if(!menu.hidden)showMenu(false);else dismiss();
      return;
    }
    if(!menu.hidden||event.target!==pad)return;
    if(/^[a-zA-Z]$/.test(k)){
      event.preventDefault();
      if(mode==='zh')pressKey(k.toLowerCase());else insert(k);
    }else if(k==='Backspace'||k===' '||k==='Enter'){
      event.preventDefault();pressKey(k==='Backspace'?'erase':k===' '?'space':'newline');
    }else if(/^[1-9]$/.test(k)&&candidates[Number(k)-1]&&!pending){
      event.preventDefault();send({pick:Number(k)-1});
    }
  },listeners);
  window.addEventListener('pagehide',()=>hide(false),listeners);
  return ({commit=false}={})=>{
    hide(commit);unlisten();events.abort();opener.remove();pad.remove();
    for(const field of fields){
      restoreNativeInputMode(field);
      field.removeAttribute('data-ma-input-field');
    }
  };
}
