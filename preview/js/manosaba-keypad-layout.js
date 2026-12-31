// All three layouts use the same buttons and input provider. Only the
// floating grip needs an axis calculation. Browser hit testing already
// knows the rotation of the host and its nested frames.
export function bindPadTouches({pad,keys,root,bridge,settings,press,listeners}){
  const touches=new Map();
  const head=pad.querySelector('.ma-pad-head');
  const toolbar=el=>el?.parentElement===head && el.dataset.key && !el.disabled;
  const grip=pad.querySelector('.ma-pad-grip');
  let drag,resize;
  const target=e=>document.elementFromPoint(e.clientX,e.clientY)?.closest('button[data-key]');
  function pick(e,origin){
    const el=target(e);
    if(!el || (!keys.contains(el) && !toolbar(el)))return;
    const printable=node=>node.dataset.key?.length===1;
    if(origin && origin!==el && !(printable(origin) && printable(el)))return;
    return el;
  }
  function paint(touch,el){
    if(touch.el===el)return;
    const old=touch.el;
    touch.el=el;
    if(old && ![...touches.values()].some(t=>t.el===old)) {
      old.removeAttribute('data-down');
      old.removeAttribute('data-preview');
    }
    if(el){
      el.dataset.down='';
      if(!settings && el.dataset.key.length===1)
        el.dataset.preview=el.firstChild.textContent;
    }
  }
  function reset(){
    for(const t of touches.values())paint(t,null);
    touches.clear();
    root.style.removeProperty('--ma-pad-drag');
    drag=undefined;
    pad.removeAttribute('data-dragging');
  }
  function measure(){
    if(pad.hidden)return;
    const insets=bridge.insets?.();
    for(const [name,value] of Object.entries(insets||{}))
      root.style.setProperty('--ma-safe-'+name,value);
  }
  function onResize(){
    if(pad.hidden)return;
    reset();
    cancelAnimationFrame(resize);
    resize=requestAnimationFrame(measure);
  }
  function configure({layout='center',dock='right'}){
    reset();
    root.dataset.maPadLayout=pad.dataset.layout=layout;
    root.dataset.maDock=pad.dataset.dock=dock;
    grip.hidden=layout!=='floating';
    measure();
  }
  function close(){
    reset();
    cancelAnimationFrame(resize);
    delete root.dataset.maPadLayout;
    delete root.dataset.maDock;
    for(const name of ['top','right','bottom','left'])root.style.removeProperty('--ma-safe-'+name);
  }
  function feedback(){
    if(bridge.settings().haptic===false || !/Android/i.test(navigator.userAgent))return;
    try{navigator.vibrate?.(8);}catch{ /* Unsupported or denied by the WebView. */ }
  }
  function down(e){
    if(pad.hidden || drag || e.button!==0)return;
    const el=pick(e);
    if(!el)return;
    e.preventDefault();
    const touch={origin:el};
    touches.set(e.pointerId,touch);
    e.currentTarget.setPointerCapture(e.pointerId);
    paint(touch,el);
  }
  function move(e){
    const t=touches.get(e.pointerId);
    if(t)paint(t,pick(e,t.origin));
  }
  function end(e){
    const t=touches.get(e.pointerId);
    if(!t)return;
    touches.delete(e.pointerId);
    const el=e.type==='pointerup' && !pad.hidden && pick(e,t.origin);
    paint(t,null);
    if(!el)return;
    e.preventDefault();
    feedback();
    void press(el.dataset.key);
  }
  for(const area of [keys,head]){
    area.addEventListener('pointerdown',down,listeners);
    area.addEventListener('pointermove',move,listeners);
    for(const type of ['pointerup','pointercancel','lostpointercapture'])area.addEventListener(type,end,listeners);
    // pointerup may already have removed the keyboard from the hit test.
    // Cancel the touch's synthetic click before it can land in a frame below.
    area.addEventListener('touchend',event=>{
      if(event.cancelable && (area===keys || toolbar(event.target.closest('button'))))event.preventDefault();
    },{...listeners,passive:false});
    // Preserve native scrolling/clicks on the candidate strip and keyboard
    // activation by assistive technology. Suppress duplicate pointer clicks.
    area.addEventListener('click',event=>{
      if(area===head && !toolbar(event.target.closest('button')))return;
      if(event.detail || event.pointerType){event.preventDefault();event.stopPropagation();}
    },listeners);
  }
  function displacement(event){
    return ((event.clientX-drag.x)*drag.ax+(event.clientY-drag.y)*drag.ay)/drag.scale;
  }
  grip.addEventListener('pointerdown',e=>{
    if(e.button!==0 || touches.size || drag || grip.hidden)return;
    const row=keys.firstElementChild;
    const [first,last]=[row.firstElementChild,row.lastElementChild];
    const a=first.getBoundingClientRect(),b=last.getBoundingClientRect();
    const dx=b.x+b.width/2-a.x-a.width/2,dy=b.y+b.height/2-a.y-a.height/2;
    const length=Math.hypot(dx,dy);
    if(length<1)return;
    const span=last.offsetLeft+last.offsetWidth/2-first.offsetLeft-first.offsetWidth/2;
    const container=pad.parentElement;
    const width=container.id==='player-speech'?window.innerWidth:container.clientWidth;
    const space=Math.max(0,width-pad.offsetWidth);
    drag={id:e.pointerId,x:e.clientX,y:e.clientY,ax:dx/length,ay:dy/length,
      scale:length/Math.max(span,1),space,right:pad.dataset.dock==='right'};
    e.preventDefault();
    grip.setPointerCapture(e.pointerId);
    pad.dataset.dragging='';
  },listeners);
  grip.addEventListener('pointermove',e=>{
    if(e.pointerId!==drag?.id)return;
    const d=displacement(e);
    const range=drag.right?[-drag.space,0]:[0,drag.space];
    root.style.setProperty('--ma-pad-drag',Math.max(range[0],Math.min(range[1],d))+'px');
  },listeners);
  function dock(e){
    if(e.pointerId!==drag?.id)return;
    const distance=displacement(e),right=drag.right;
    const flip=right ? distance < -drag.space*.4 : distance > drag.space*.4;
    reset();
    if(e.type==='pointerup' && (flip || Math.abs(distance)<5))bridge.select({dock:right?'left':'right'});
  }
  for(const type of ['pointerup','pointercancel','lostpointercapture'])grip.addEventListener(type,dock,listeners);
  grip.addEventListener('click',event=>{
    if(!event.detail && !event.pointerType)bridge.select({dock:pad.dataset.dock==='right'?'left':'right'});
  },listeners);
  window.addEventListener('resize',onResize,listeners);
  window.addEventListener('blur',reset,listeners);
  document.addEventListener('visibilitychange',reset,listeners);
  return {configure,close,reset};
}
