const letters = ['qwertyuiop','asdfghjkl','zxcvbnm'];
const latinSymbols = [['1234567890','-_/.:@#+=','?!&%*(),'],['[]{}<>~','$^|\\`',';\'"']];
const symbols = ['1234567890','，。？！：；、…','（）「」—‘’'];
let dictionary;

function loadWords(url) {
  return dictionary ||= fetch(url).then(async response => {
    if (!response.ok) throw new Error('Dictionary unavailable');
    const {words} = await response.json();
    if (!words?.nihao) throw new Error('Invalid dictionary');
    return words;
  }).catch(error => { dictionary = null; throw error; });
}

// Offer whole words first, then shorter prefixes so a player can finish any
// sequence a word or a syllable at a time, including a name outside the lexicon.
function lookup(words, spelling) {
  const items = [];
  if (!words || !spelling) return items;
  const segment = spelling.split("'")[0];
  for (let length=segment.length; length>0; length--) {
    const key = segment.slice(0,length);
    if (!Object.hasOwn(words,key)) continue;
    for (const text of words[key].split(' ')) items.push({text,length});
  }
  return items;
}

function button(text, label) {
  const element = document.createElement('button');
  element.type = 'button';
  element.textContent = text;
  if (label) element.setAttribute('aria-label',label);
  return element;
}

export function bindChatKeypad(composer) {
  return bindKeypad([composer],composer.closest('#sheld'),'/api/plugins/manosaba/resource/stage/js/manosaba-pinyin.json');
}

export function bindProfileKeypad(dialog) {
  const fields = Array.from(dialog.querySelectorAll('.ma-profile-fields input,.ma-profile-fields textarea'));
  return bindKeypad(fields,dialog,new URL('./manosaba-pinyin.json',import.meta.url));
}

export function bindSpeechKeypad(dialog, field) {
  return bindKeypad([field],dialog,new URL('./manosaba-pinyin.json',import.meta.url));
}

export function bindSettingsKeypad(panel, fields) {
  return bindKeypad(fields,panel,null);
}

function bindKeypad(fields, host, dictionaryUrl) {
  if (!host) return () => {};
  const chat = fields[0].id === 'send_textarea';
  const settings = !dictionaryUrl;
  const root = chat ? document.documentElement : host;
  const events = new AbortController();
  const listeners = {signal:events.signal};
  let composer = fields[0];
  const originalModes = new Map(fields.map(field=>[field,field.getAttribute('inputmode')]));
  let opener;
  if (chat) {
    opener = button('', '打开侧边键盘');
    opener.id = 'manosaba-open-keypad';
    opener.title = '侧边键盘';
    opener.innerHTML = '<i class="fa-solid fa-keyboard" aria-hidden="true"></i>';
    composer.after(opener);
  }
  for (const field of fields) field.setAttribute('inputmode','none');

  const pad = document.createElement('section');
  pad.id = 'manosaba-keypad';
  pad.setAttribute('aria-label','侧边键盘');
  pad.tabIndex = -1;
  pad.hidden = true;
  pad.innerHTML = `
    <header class="ma-pad-head">
      <span class="ma-pad-mode"></span>
      <button type="button" data-key="close" aria-label="收起侧边键盘">收起</button>
    </header>
    <div class="ma-pad-picks" aria-label="拼音候选">
      <output aria-label="待选拼音"></output><div class="ma-pad-words"></div>
      <button type="button" data-key="prev" aria-label="上一页候选">‹</button>
      <button type="button" data-key="next" aria-label="下一页候选">›</button>
    </div>
    <div class="ma-pad-keys"></div>`;
  host.append(pad);
  const modeLabel = pad.querySelector('.ma-pad-mode');
  const picks = pad.querySelector('.ma-pad-picks');
  const preedit = picks.querySelector('output');
  const wordBar = picks.querySelector('.ma-pad-words');
  const keys = pad.querySelector('.ma-pad-keys');
  const prev = picks.querySelector('[data-key=prev]');
  const next = picks.querySelector('[data-key=next]');
  let mode = settings ? 'en' : 'zh', lastLetters = mode, shift = false, symbolPage = 0;
  let spelling = '', words, wordError = false, candidates = [], page = 0, watcher;
  let parents = [], caret;
  const perPage = 5;

  function readCaret() {
    caret = {value:composer.value,start:composer.selectionStart,end:composer.selectionEnd};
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
    caret = {value:composer.value,start:position,end:position};
    composer.dispatchEvent(new InputEvent('input',{bubbles:true,inputType:deleting ? 'deleteContentBackward' : 'insertText',data:deleting ? null : text}));
    return true;
  }
  function showPicks() {
    if (settings) { picks.hidden = true; return; }
    preedit.textContent = spelling || (wordError && mode === 'zh' ? '词库未载入' : '');
    preedit.title = spelling;
    wordBar.replaceChildren();
    // Keep the letter rows still when a first tap turns punctuation into candidates.
    if (!spelling) {
      for (const mark of ['？','！','……','：','「','」']) wordBar.append(key(mark));
    }
    picks.setAttribute('aria-label',spelling ? '拼音候选' : '常用标点');
    for (const [i, candidate] of candidates.slice(page*perPage,(page+1)*perPage).entries()) {
      const choice = button(candidate.text);
      choice.dataset.pick = String(page*perPage+i);
      wordBar.append(choice);
    }
    prev.hidden = page === 0;
    next.hidden = (page+1)*perPage >= candidates.length;
  }
  function suggest() {
    page = 0;
    candidates = lookup(words,spelling);
    showPicks();
  }
  function choose(item) {
    if (!insert(item.text)) return;
    spelling = spelling.slice(item.length).replace(/^'+/,'');
    suggest();
  }
  function finishSpelling() {
    while (spelling) {
      const before = spelling;
      choose(candidates[0] || {text:spelling,length:spelling.length});
      if (before === spelling) break;
    }
  }
  function key(value, text=value, label) {
    const el = button(text,label);
    el.dataset.key = value;
    return el;
  }
  function drawKeys() {
    keys.replaceChildren();
    pad.dataset.language = mode;
    const language = mode === 'zh' ? '拼音' : mode === 'en' ? 'English' : '数字与符号';
    const label = composer.labels?.[0]?.textContent.trim() || composer.getAttribute('aria-label');
    modeLabel.textContent = !chat && label ? label+' · '+language : language;
    const ascii = lastLetters === 'en';
    const rows = mode === 'symbols' ? (ascii ? latinSymbols[symbolPage] : symbols) : letters;
    rows.forEach((row,i) => {
      const line = document.createElement('div');
      line.className = 'ma-pad-row';
      if (i === 2) line.append(mode === 'en' ? key('shift','⇧','切换大小写')
        : mode === 'zh' ? key('separator',"'","拼音分隔") : ascii ? key('more-symbols',symbolPage ? '1/2' : '2/2','更多符号') : key('.'));
      for (const letter of row) line.append(key(letter,mode==='en'&&shift ? letter.toUpperCase() : letter));
      if (i === 2) line.append(key('erase','⌫','退格'));
      keys.append(line);
    });
    const actions = document.createElement('div');
    actions.className = 'ma-pad-row ma-pad-actions';
    actions.append(key('symbols',mode==='symbols'?'ABC':'123','切换数字符号'));
    if (!settings) actions.append(key('language',(mode==='symbols'?lastLetters:mode)==='en'?'中':'英','切换中英文'));
    else if (navigator.clipboard?.readText) actions.append(key('paste','粘贴'));
    const english = (mode==='symbols' ? lastLetters : mode)==='en';
    actions.append(key(english ? ',' : '，'),key('space','空格','空格或选中首选词'),
      key(english ? '.' : '。'),key('newline',composer.tagName==='TEXTAREA'?'换行':'完成'));
    keys.append(actions);
  }
  function hide(commit = true) {
    if (pad.hidden) return;
    if (commit) finishSpelling();
    spelling = '';
    caret = null;
    pad.hidden = true;
    root.removeAttribute('data-manosaba-keypad');
    composer.removeAttribute('data-ma-key-target');
    for (const parent of parents) parent.removeAttribute('data-manosaba-profile-keypad');
    parents = [];
    watcher?.destroy();
    watcher = undefined;
  }
  async function open() {
    if (composer.disabled || composer.readOnly || !pad.hidden) return;
    // Keep the editing surface in view while key taps update the original field.
    pad.hidden = false;
    readCaret();
    root.setAttribute('data-manosaba-keypad','');
    composer.setAttribute('data-ma-key-target','');
    if (!chat) {
      let container = window.frameElement;
      while (container && ['ma-stage','ma-handheld-stage','manosaba-local-stage'].includes(container.id)) {
        const parent = container.ownerDocument.documentElement;
        parents.push(parent);
        parent.setAttribute('data-manosaba-profile-keypad','');
        container = container.ownerDocument.defaultView.frameElement;
      }
    }
    pad.focus({preventScroll:true});
    navigator.virtualKeyboard?.hide?.();
    drawKeys();
    suggest();
    if (typeof window.CloseWatcher === 'function') {
      watcher = new CloseWatcher();
      watcher.onclose = () => { hide(); (opener || composer).focus({preventScroll:true}); };
    }
    if (settings) return;
    try { words = await loadWords(dictionaryUrl); wordError = false; }
    catch { wordError = true; }
    if (!pad.hidden && !events.signal.aborted) suggest();
  }

  opener?.addEventListener('click',() => { void open(); },listeners);
  for (const field of fields) {
    function selectField() {
      if (composer === field) return;
      finishSpelling();
      composer.removeAttribute('data-ma-key-target');
      composer = field;
      if (!pad.hidden) {
        readCaret();
        composer.setAttribute('data-ma-key-target','');
        drawKeys();
      }
    }
    // The original field retains native selection, long-press paste and its
    // caret. Open after click so this tap cannot also press a newly shown key.
    field.addEventListener('click',event => {
      // SillyTavern clicks the composer while loading a chat. Only a player
      // tap or the explicit edit-draft event below should open our keyboard.
      if ((chat && !event.isTrusted) || field.readOnly || field.disabled) return;
      selectField();
      if (pad.hidden) void open();
      else readCaret();
    },listeners);
    field.addEventListener('manosaba:edit-draft',event => {
      event.preventDefault();selectField();void open();
    },listeners);
  }
  host.querySelector('#send_but')?.addEventListener('click',() => {
    if (!pad.hidden) finishSpelling();
  },{capture:true,signal:events.signal});
  pad.addEventListener('mousedown',event => {if(event.target.closest('button')) event.preventDefault();},listeners);
  pad.addEventListener('click',async event => {
    const el = event.target.closest('button');
    if (!el || pad.hidden) return;
    if (el.dataset.pick !== undefined) { choose(candidates[Number(el.dataset.pick)]); return; }
    const value = el.dataset.key;
    switch (value) {
      case 'prev': page--; showPicks(); return;
      case 'next': page++; showPicks(); return;
      case 'close': hide(); (opener || composer).focus({preventScroll:true}); return;
      case 'paste': {
        const target = composer;
        try {
          const text = await navigator.clipboard.readText();
          if (target === composer && !pad.hidden && !events.signal.aborted) insert(text);
        } catch { modeLabel.textContent = '可长按输入框粘贴'; }
        return;
      }
      case 'more-symbols': symbolPage = 1-symbolPage; drawKeys(); return;
      case 'erase':
        if (spelling) { spelling = spelling.slice(0,-1); suggest(); } else insert('',true);
        return;
      case 'space':
        if (spelling) choose(candidates[page*perPage] || {text:spelling,length:spelling.length}); else insert(' ');
        return;
      case 'newline': finishSpelling(); if (composer.tagName === 'TEXTAREA') insert('\n'); else hide(); return;
      case 'symbols':
        finishSpelling();
        if (mode === 'symbols') mode = lastLetters;
        else { lastLetters = mode; mode = 'symbols'; symbolPage = 0; }
        drawKeys(); return;
      case 'language':
        finishSpelling(); mode = (mode === 'symbols' ? lastLetters : mode) === 'en' ? 'zh' : 'en';
        shift = false; drawKeys(); return;
      case 'shift': shift = !shift; drawKeys(); return;
      case 'separator': if (spelling && !spelling.endsWith("'")) {spelling += "'"; suggest();} return;
    }
    if (mode === 'zh' && /^[a-z]$/.test(value)) { spelling += value; suggest(); return; }
    finishSpelling();
    insert(mode === 'en' && shift ? value.toUpperCase() : value);
    if (shift) { shift = false; drawKeys(); }
  },listeners);
  document.addEventListener('keydown',event => {
    if (event.key === 'Escape' && !pad.hidden) {
      event.preventDefault(); event.stopPropagation(); hide(); (opener || composer).focus({preventScroll:true});
    }
  },{capture:true,signal:events.signal});
  host.querySelector('form')?.addEventListener('submit',finishSpelling,{capture:true,signal:events.signal});
  window.addEventListener('pagehide',() => hide(false),listeners);
  return ({commit=false}={}) => {
    hide(commit);events.abort();opener?.remove();pad.remove();
    for (const [field,original] of originalModes) {
      if (original === null) field.removeAttribute('inputmode');
      else field.setAttribute('inputmode',original);
    }
  };
}
