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

  function clear() {
    root.removeAttribute('data-manosaba-sideways');
    root.removeAttribute('data-manosaba-editing');
    root.removeAttribute('data-manosaba-portrait-input');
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
    if (!chat && !inGame) openHeight = height;
    openHeight = Math.max(openHeight,height);
    const keyboard = (!visible || unzoomed) && (height < 145 || (openHeight-height > 90 && height < openHeight*.78));
    if (!keyboard) openWidth = width;
    const editing = keyboard && (chat || inGame);
    if (!editing && !portrait) { clear(); return; }
    root.toggleAttribute('data-manosaba-sideways',portrait && !editing);
    root.toggleAttribute('data-manosaba-portrait-input',portrait && !!editing);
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
  return () => { events.abort(); cancelAnimationFrame(scheduled); clear(); };
}
