// The host can stay open over midnight or be suspended with the screen off.
// Use an absolute time with an offset. Only the current card gets the hint.
export function bindReleaseNotice(win,service,active,notes){
  let timer,latest,read,shown;
  const storage='manosaba.changelog.seen',hint='manosaba.changelog.hint';
  const get=key=>{try{return win.localStorage.getItem(key);}catch{return null;}};
  const put=(key,value)=>{try{win.localStorage.setItem(key,value);}catch{}};
  function update(){
    win.clearTimeout(timer);
    const button=win.document.querySelector('#manosaba-local-stage')?.contentDocument?.getElementById('ma-resources');
    const stamp=Date.parse(latest?.noticeAt);
    const delay=stamp-win.Date.now();
    const released=Number.isFinite(stamp) && delay<=0;
    if(delay>0)timer=win.setTimeout(update,Math.min(delay,2147483647));
    const unread=released && read!==latest.version && get(storage)!==latest.version && active();
    const holiday=latest?.journal?.artwork==='newyear-2027',label=holiday?'新年特刊':'更新通告';
    if(button){
      button.toggleAttribute('data-unread',!!unread);
      if(unread)button.title=label+' · '+latest.version+'　'+latest.title;
      else button.removeAttribute('title');
    }
    if(!unread || !button || button.hidden || win.document.hidden || shown===latest.version ||
        get(hint)===latest.version || typeof win.toastr?.info!=='function')return;
    shown=latest.version;
    put(hint,shown);
    win.toastr.info(holiday?'点「安装与资源」查看新年合照与更新内容。':'点此查看「'+latest.title+'」。','魔裁百破 '+latest.version+' · '+label,
      {timeOut:6500,escapeHtml:true,onclick:()=>{if(button.isConnected && active()){
        const frame=button.ownerDocument.defaultView;
        frame.dispatchEvent(new frame.Event('manosaba:journal'));
      }}});
  }
  service.refreshNotice=update;
  service.readNotice=version=>{
    if(version && version===latest?.version){read=version;put(storage,version);update();}
  };
  win.document.addEventListener('visibilitychange',update);
  win.addEventListener('pageshow',update);
  win.addEventListener('storage',e=>{if(e.key===storage)update();});
  void notes().then(({changelog})=>{
    if(changelog?.[0]?.journal?.kind!=='major')return;
    latest=changelog[0];
    update();
  }).catch(()=>{}); // Missing legacy notes must never block playing.
}

// Shared by the two native dialogs and the pre-install script. In a rotated
// top layer the finger's physical X axis runs opposite to the page's Y axis.
export function bindPanelTouch(dialog) {
  let gesture;
  dialog.addEventListener('touchstart',event=>{
    end();
    // Do not start the host chat's swipe recognizer behind a modal.
    event.stopPropagation();
    if(event.touches.length!==1 || event.target.closest('input,textarea,select,[contenteditable],.mj-full-photo,[data-zoom]'))return;
    const sideways=dialog.ownerDocument.documentElement.hasAttribute('data-manosaba-sideways');
    const article=dialog.querySelector('.mj-article,article:not([hidden]) .tt-log');
    // Keep native momentum in an upright scrolling area. Route swipes over
    // the stationery and portrait to the text, even when the image is a button.
    if(!sideways && (!article || article.contains(event.target)))return;
    const {clientX:x,clientY:y}=event.touches[0],target=article||dialog;
    gesture={x,y,sideways,target,top:target.scrollTop,reel:event.target.closest('.mj-reel')};
  },{passive:true});
  dialog.addEventListener('touchmove',event=>{
    if(!gesture || event.touches.length!==1){end();return;}
    const g=gesture,t=event.touches[0],dx=t.clientX-g.x,dy=t.clientY-g.y;
    const vertical=g.sideways?dx:-dy,horizontal=g.sideways?-dy:-dx;
    if(!g.axis){
      if(Math.max(Math.abs(vertical),Math.abs(horizontal))<5)return;
      if(Math.abs(horizontal)>Math.abs(vertical)){
        if(!g.sideways || !g.reel){gesture=null;return;}
        g.axis='x';g.left=g.reel.scrollLeft;g.reel.style.scrollSnapType='none';
      }else g.axis='y';
    }
    if(event.cancelable)event.preventDefault();
    event.stopPropagation();
    if(g.axis==='x')g.reel.scrollLeft=g.left+horizontal;
    else g.target.scrollTop=g.top+vertical;
  },{passive:false});
  function end(){
    if(gesture?.axis==='x')gesture.reel.style.removeProperty('scroll-snap-type');
    gesture=null;
  }
  dialog.addEventListener('touchend',end,{passive:true});
  dialog.addEventListener('touchcancel',end,{passive:true});
}
