// The same function runs at the plugin entry, in the installer and in the card.
// TT supplies an in-process API, not a Node plugin router. Select it before
// requesting /api/users/me, admin rights or a server-side Git installation.
export function serviceHost({browser, context, legacy, version} = {}) {
  if (browser?.__TAURITAVERN__ != null) return 'tt';
  if (legacy || context?.host?.name === 'luker' ||
      version?.lukerVersion || version?.agent?.startsWith?.('Luker:')) return 'luker';
  return 'node';
}

// This entry also ships verbatim in the authorized helper. Dispatch before
// initializing either driver. Both drivers own the same button and lifecycle.
export async function enterCardService({browser,scriptId,subscribe,onHide,embedded,server}) {
  let avatar,disposed=false,app,subscription;
  function active(){
    if(disposed)return;
    const ctx=browser.SillyTavern.getContext();
    if(ctx.groupId!=null||ctx.characterId==null)return;
    const c=ctx.characters[ctx.characterId];
    const extensions=c?.data?.extensions;
    const item=extensions?.tavern_helper?.scripts?.find(s=>s.id===scriptId);
    if(!c?.avatar || item?.data?.format!=='manosaba-service/2')return;
    avatar??=c.avatar;
    if(avatar===c.avatar)return {item,extensions};
  }
  onHide(()=>{
    disposed=true;
    subscription?.stop?.();
    app?.dispose?.();
  });
  if(serviceHost({browser})==='tt'){
    app=await embedded(browser.__TAURITAVERN__,()=>active()?.extensions.manosaba_tt);
    if(disposed){app.dispose?.();return;}
  }else{
    app=server(()=>active()?.item??null);
  }
  subscription=subscribe(()=>{if(active())return app.open();});
  return app.enter?.();
}
