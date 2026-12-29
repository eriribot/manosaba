// Character-local bootstrap for a user who has not installed the native UI yet.
// The builder inserts the same audited panel function used by the UI extension.
(() => {
  'use strict';
  /*__SERVICE_PANEL__*/
  const host = window.parent;
  const id = getScriptId();
  const context = () => host.SillyTavern.getContext();
  function current() {
    const c = context();
    if (c.groupId != null || c.characterId == null) return null;
    const item = c.characters[c.characterId]?.data?.extensions?.tavern_helper?.scripts?.find(s=>s.id===id);
    return item?.data?.format === 'manosaba-service/2' ? item : null;
  }
  const native = host.manosabaService;
  const panel = native || createServicePanel(host, current, () => context().getRequestHeaders(), '__SERVICE_SHA256__');
  eventOn(getButtonEvent('安装与资源'), () => { if(current()) void panel.open(); });
  if (!native) {
    window.addEventListener('pagehide', () => panel.dispose(), {once:true});
    panel.enter();
  }
})();
