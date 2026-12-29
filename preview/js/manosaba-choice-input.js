import {bindSpeechKeypad} from './manosaba-keypad.js';
import {isPhoneBrowser} from './manosaba-viewport.js';

export function createSpeechEditor(stage) {
  const dialog = document.createElement('dialog');
  dialog.id = 'player-speech';
  dialog.setAttribute('aria-labelledby','player-speech-title');
  dialog.innerHTML = `<form>
    <h2 id="player-speech-title"></h2>
    <textarea id="player-speech-text" rows="4" spellcheck="false" aria-labelledby="player-speech-title" aria-describedby="player-speech-count"></textarea>
    <footer><output id="player-speech-count"></output><button type="button"></button><button type="submit"></button></footer>
  </form>`;
  stage.append(dialog);
  const form = dialog.querySelector('form'), title = dialog.querySelector('h2');
  const field = form.querySelector('textarea'), counter = form.querySelector('output');
  const back = form.querySelector('[type=button]'), send = form.querySelector('[type=submit]');

  function edit({label,submitLabel,language='zh',limit=320,value='',start=value.length,end=start,direction='none',signal}) {
    signal.throwIfAborted();
    dialog.lang = language === 'ja' ? 'ja' : 'zh-Hans';
    title.textContent = label;
    back.textContent = language === 'ja' ? '戻る' : '返回';
    send.textContent = submitLabel;
    field.value = value;
    function refresh() {
      const over = field.value.length > limit;
      counter.textContent = field.value.length + ' / ' + limit;
      field.setAttribute('aria-invalid', String(over));
      send.disabled = over || !field.value.trim();
    }
    refresh();
    return new Promise(resolve => {
      const listeners = new AbortController(), events = {signal:listeners.signal};
      const releaseKeys = isPhoneBrowser() ? bindSpeechKeypad(dialog,field) : null;
      function finish(accepted) {
        releaseKeys?.({commit:!signal.aborted});
        const draft = {accepted,value:field.value,start:field.selectionStart,end:field.selectionEnd,direction:field.selectionDirection};
        listeners.abort();
        signal.removeEventListener('abort',abort);
        dialog.close();
        resolve(draft);
      }
      const abort = () => finish(false);
      signal.addEventListener('abort',abort,{once:true});
      back.addEventListener('click',abort,events);
      dialog.addEventListener('cancel',event => { event.preventDefault(); finish(false); },events);
      field.addEventListener('input',refresh,events);
      field.addEventListener('keydown',event => {
        if (event.key === 'Enter' && (event.ctrlKey || event.metaKey) && !event.isComposing && event.keyCode !== 229) {
          event.preventDefault();
          if (!send.disabled && !event.repeat) form.requestSubmit();
        }
      },events);
      form.addEventListener('submit',event => { event.preventDefault(); if (!send.disabled) finish(true); },events);
      dialog.showModal();
      field.setSelectionRange(start,end,direction);
      if (!releaseKeys || field.dispatchEvent(new Event('manosaba:edit-draft',{cancelable:true}))) field.focus({preventScroll:true});
    });
  }
  return {dialog,edit};
}

export function freeChoiceRow({label,inputLabel=label,language,submitLabel,shortSubmit=submitLabel,editorTitle,edit,limit=320,signal,answer}) {
  if (isPhoneBrowser()) {
    const trigger = document.createElement('button');
    trigger.type = 'button';
    trigger.className = 'mt-choice mt-write-choice';
    const caption = document.createElement('span');
    caption.className = 'mt-choice-label';
    caption.textContent = label;
    trigger.append(caption);
    let draft = {};
    trigger.addEventListener('click',async () => {
      const result = await edit({...draft,label:editorTitle,submitLabel,language,limit,signal});
      if (signal.aborted) return;
      if (result.accepted) answer(result.value.trim());
      else {
        draft = result;
        caption.textContent = result.value.trim() || label;
        trigger.focus({preventScroll:true});
      }
    },{signal});
    return trigger;
  }
  const ja = language === 'ja';
  const row = document.createElement('div');
  row.className = 'mt-choice mt-free-choice';
  row.dataset.freeLabel = label;
  row.innerHTML = `<button type="button" class="mt-free-expand"></button>
    <textarea class="mt-free-field mt-choice-label" rows="1" wrap="off" spellcheck="false"></textarea>
    <span class="mt-free-ruler" aria-hidden="true"><span></span></span>
    <button type="button" class="mt-free-send"></button>`;
  const field = row.querySelector('textarea'), ruler = row.querySelector('.mt-free-ruler span');
  const expand = row.querySelector('.mt-free-expand'), send = row.querySelector('.mt-free-send');
  field.placeholder = inputLabel + '…';
  field.setAttribute('aria-label',inputLabel);
  field.enterKeyHint = 'send';
  expand.textContent = ja ? '展開' : '展开';
  expand.setAttribute('aria-label',ja ? '長文を開く' : '展开长文');
  expand.title = expand.getAttribute('aria-label') + ' · Shift+Enter';
  send.textContent = shortSubmit;
  send.setAttribute('aria-label',submitLabel);
  send.title = submitLabel + ' · Enter';
  let expanded = false, composing = false, keepInline = false;

  function sync() {
    ruler.textContent = field.value;
    send.disabled = !field.value.trim();
  }
  function needsEditor() {
    return field.value.includes('\n') || field.value.length > limit ||
      ruler.getBoundingClientRect().width > field.getBoundingClientRect().width;
  }
  async function enlarge() {
    if (expanded || composing || signal.aborted) return;
    expanded = true;
    const draft = await edit({label:editorTitle,submitLabel,language,limit,signal,value:field.value,
      start:field.selectionStart,end:field.selectionEnd,direction:field.selectionDirection});
    if (signal.aborted) return;
    if (draft.accepted) { answer(draft.value.trim()); return; }
    field.value = draft.value;
    sync();
    // Returning from a long draft is deliberate. Keyboard and viewport resizes must leave it here.
    keepInline = needsEditor();
    field.focus({preventScroll:true});
    field.setSelectionRange(draft.start,draft.end,draft.direction);
    expanded = false;
  }
  function checkWidth() {
    if (expanded || composing || document.activeElement !== field || !field.value) return;
    if (!needsEditor()) keepInline = false;
    else if (!keepInline) void enlarge();
  }
  function submit() {
    if (composing || send.disabled || expanded) return;
    if (needsEditor()) void enlarge();
    else answer(field.value.trim());
  }
  sync();
  expand.onclick = enlarge;
  send.onclick = submit;
  row.onclick = event => { if (event.target === row) field.focus({preventScroll:true}); };
  field.oninput = event => { keepInline = false; sync(); if (!event.isComposing) checkWidth(); };
  field.addEventListener('compositionstart',() => { composing = true; },{signal});
  field.addEventListener('compositionend',() => { composing = false; requestAnimationFrame(checkWidth); },{signal});
  field.onkeydown = event => {
    if (event.key === 'Tab') return;
    event.stopPropagation();
    if (composing || event.isComposing || event.keyCode === 229) return;
    if (event.key === 'Enter') {
      event.preventDefault();
      if (!event.repeat) { if (event.shiftKey) void enlarge(); else submit(); }
    } else if (event.key === 'Escape') {
      event.preventDefault();
      (row.parentElement.querySelector('button.mt-choice:enabled') || expand).focus({preventScroll:true});
    }
  };
  const observer = new ResizeObserver(checkWidth);
  observer.observe(field);
  document.fonts.addEventListener('loadingdone',checkWidth,{signal});
  signal.addEventListener('abort',() => observer.disconnect(),{once:true});
  return row;
}
