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
    if(button){
      button.toggleAttribute('data-unread',!!unread);
      if(unread)button.title='新年特刊 · '+latest.version+'　'+latest.title;
      else button.removeAttribute('title');
    }
    if(!unread || !button || button.hidden || win.document.hidden || shown===latest.version ||
        get(hint)===latest.version || typeof win.toastr?.info!=='function')return;
    shown=latest.version;
    put(hint,shown);
    win.toastr.info('点「安装与资源」查看新年合照与更新内容。','魔裁百破 '+latest.version+' · 新年特刊',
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
    if(changelog?.[0]?.journal?.artwork!=='newyear-2027')return;
    latest=changelog[0];
    update();
  }).catch(()=>{}); // Missing legacy notes must never block playing.
}
