// A coarse pointer also belongs to touch PCs and tablets. Keep the device
// decision independent of orientation, viewport size and an attached mouse.
export function isPhoneBrowser() {
  const ua = navigator.userAgent;
  if (/Windows NT|CrOS|Macintosh|iPad/i.test(ua)) return false;
  return navigator.userAgentData?.mobile === true ||
    /iPhone|iPod/i.test(ua) || /Android.*\bMobile\b/i.test(ua);
}

// The keyboard can make a portrait browser viewport wider than it is tall.
// Use the display orientation for rotation and the visible viewport for sizing.
export function bindHandheldViewport({composer, frame} = {}) {
  if (!isPhoneBrowser()) return () => {};
  const root = document.documentElement;
  const direction = screen.orientation;
  const visible = window.visualViewport;
  const events = new AbortController();
  const options = {signal:events.signal};
  let openHeight = 0, openWidth = 0, lastPortrait, markedDocuments = [], scheduled;
  // A native portrait IME sits outside the rotated body. Keep a labelled
  // return control on the physical keyboard edge, including nested dialogs.
  let target=null;
  const back=document.createElement('button');
  back.type='button';
  back.id='manosaba-restore-side';
  back.textContent='切回横向键盘';
  back.style.cssText='position:fixed;z-index:2147483646;right:8px;box-sizing:border-box;border:1px solid #dbad8a;border-radius:6px;padding:0 11px;height:36px;background:#6b3041;color:#fff1db;font:600 14px/1 system-ui,sans-serif;box-shadow:0 2px 10px #10070c80;touch-action:manipulation';
  back.hidden=true;
  root.append(back);
  back.addEventListener('pointerdown',e=>e.preventDefault(),options);
  back.addEventListener('click',()=>{
    const field=target;
    if(!field?.isConnected)return;
    const EventClass=field.ownerDocument.defaultView.Event;
    field.dispatchEvent(new EventClass('manosaba:side-keyboard',{cancelable:true}));
    back.hidden=true;
    target=null;
    afterFocus();
  },options);

  function clear() {
    back.hidden=true;
    target=null;
    root.removeAttribute('data-manosaba-sideways');
    root.removeAttribute('data-manosaba-editing');
    for (const name of ['length','top','left','width']) root.style.removeProperty('--ma-window-'+name);
    markFrames([]);
  }
  function markFrames(documents, layout) {
    for (const doc of markedDocuments) {
      if (!documents.includes(doc)) doc.documentElement?.removeAttribute('data-manosaba-stage-input');
    }
    for (const doc of documents) doc.documentElement?.setAttribute('data-manosaba-stage-input',layout);
    markedDocuments = documents;
  }
  function portraitDisplay() {
    if (direction?.type) return direction.type.startsWith('portrait');
    if (typeof window.orientation === 'number') return window.orientation % 180 === 0;
    if (screen.width && screen.height) return screen.width < screen.height;
    return matchMedia('(orientation: portrait)').matches;
  }
  function resize() {
    const unzoomed = visible && Math.abs(visible.scale - 1) < .01;
    const height = unzoomed ? visible.height : window.innerHeight;
    const width = unzoomed ? visible.width : window.innerWidth;
    const portrait = portraitDisplay();
    if (lastPortrait !== portrait) {
      openHeight = openWidth = 0;
      lastPortrait = portrait;
    }
    const active = document.activeElement;
    const documents = [];
    let field = active;
    if (frame && active === frame) {
      while (field?.tagName === 'IFRAME' && field.contentDocument?.documentElement) {
        documents.push(field.contentDocument);
        field = field.contentDocument.activeElement;
      }
    }
    const chat = composer && (active === composer ||
      (root.dataset.manosabaEditing === 'chat' && composer.parentElement?.contains(active)));
    const inGame = documents.length && field?.matches('input:not([type=file]),textarea,[contenteditable=true]');
    // IMEs sometimes blur before their resize animation finishes. Retain the
    // unoccluded height when focus transfers between fields during that window.
    if (!chat && !inGame && !root.hasAttribute('data-manosaba-editing')) openHeight = height;
    openHeight = Math.max(openHeight,height);
    const keyboard = (!visible || unzoomed) && (height < 145 || (openHeight-height > 90 && height < openHeight*.78));
    if (!keyboard) openWidth = width;
    const editing = keyboard && (chat || inGame);
    if (!editing && !portrait) { clear(); return; }
    root.toggleAttribute('data-manosaba-sideways',portrait);
    target=editing&&field?.hasAttribute('data-ma-input-field')?field:null;
    // In true landscape the labelled inline control is already beside the field.
    back.hidden=!(portrait&&target&&target.getAttribute('inputmode')!=='none');
    if(!back.hidden)back.style.top=Math.max(0,(unzoomed?visible.offsetTop:0)+height-42)+'px';
    if (editing) {
      root.dataset.manosabaEditing = chat ? 'chat' : 'stage';
      markFrames(documents,portrait ? 'portrait' : 'landscape');
      // Edge can include the landscape display cutout in the width only while the IME is open.
      root.style.setProperty('--ma-window-width',Math.min(width,openWidth || width)+'px');
      root.style.setProperty('--ma-window-left',unzoomed ? visible.offsetLeft+'px' : '0px');
    } else {
      root.removeAttribute('data-manosaba-editing');
      markFrames([]);
    }
    root.style.setProperty('--ma-window-length',unzoomed ? height+'px' : '100dvh');
    root.style.setProperty('--ma-window-top',unzoomed ? visible.offsetTop+'px' : '0px');
  }
  function afterFocus() {
    cancelAnimationFrame(scheduled);
    scheduled = requestAnimationFrame(resize);
  }
  document.addEventListener('focusin',afterFocus,options);
  document.addEventListener('focusout',afterFocus,options);
  direction?.addEventListener('change',resize,options);
  window.addEventListener('resize',resize,options);
  visible?.addEventListener('resize',resize,options);
  visible?.addEventListener('scroll',resize,options);
  resize();
  return () => { events.abort(); cancelAnimationFrame(scheduled); clear(); back.remove(); };
}
