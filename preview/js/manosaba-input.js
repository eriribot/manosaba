import {connectRime,rimeMethods} from './manosaba-rime.js';

// An installed provider receives only a dedicated port, never an editor, DOM
// event, session, dictionary or preceding text. No connection until selected.
const key='manosaba.input.v1';
function hostWindow() {
  let host=window;
  while(['ma-stage','ma-handheld-stage','manosaba-local-stage'].includes(host.frameElement?.id))
    host=host.parent;
  return host;
}
export function inputBridge() {
  const win=hostWindow();
  if(win.manosabaInput?.version===1)return win.manosabaInput;
  const methods=new Map(rimeMethods.map(({id,name})=>[id,{name,connect:port=>connectRime(port,id,state.learn)}]));
  let saved;
  // An embedded stage without its host bridge must remain storage-free.
  const owned=win===win.top;
  try {if(owned)saved=JSON.parse(win.localStorage.getItem(key));} catch { /* session preferences only */ }
  const state={scheme:methods.has(saved?.scheme)?saved.scheme:'pinyin_simp',
    system:false,learn:saved?.learn===true,
    layout:['center','floating','split'].includes(saved?.layout)?saved.layout:'center',
    dock:saved?.dock==='left'?'left':'right',haptic:saved?.haptic!==false};
  const changes=new win.EventTarget();
  const notify=()=>changes.dispatchEvent(new win.Event('change'));
  // Chat and the embedded stage load separate copies of this module, but
  // share this bridge. Close the previous pad before measuring the new one.
  let activeKeypad;
  const api=Object.freeze({
    version:1,
    claimKeypad(leave) {
      const previous=activeKeypad;
      activeKeypad=leave;
      previous?.();
      return ()=>{if(activeKeypad===leave)activeKeypad=undefined;};
    },
    settings:()=>({...state}),
    list:()=>[...methods].map(([id,m])=>({id,name:m.name,external:!!m.external})),
    listen(handler) {
      changes.addEventListener('change',handler);
      return ()=>changes.removeEventListener('change',handler);
    },
    insets(){
      // Nested frames report zero env() insets. Read the physical screen
      // edges once on open/resize, before mapping the clockwise rotation.
      const node=win.document.createElement('div');
      node.style.cssText='position:fixed;visibility:hidden;pointer-events:none;inset:0 auto auto 0;'+
        'padding:env(safe-area-inset-top,0px) env(safe-area-inset-right,0px) env(safe-area-inset-bottom,0px) env(safe-area-inset-left,0px)';
      win.document.body.append(node);
      try{
        const css=win.getComputedStyle(node);
        const {paddingTop:t,paddingRight:r,paddingBottom:b,paddingLeft:l}=css;
        return win.document.documentElement.hasAttribute('data-manosaba-sideways')?
          {left:t,right:b,bottom:l,top:r}:{left:l,right:r,bottom:b,top:t};
      }finally{node.remove();}
    },
    select({scheme,system,learn,layout,dock,haptic}) {
      if(methods.has(scheme))state.scheme=scheme;
      if(typeof system==='boolean')state.system=system;
      if(typeof learn==='boolean')state.learn=learn;
      if(['center','floating','split'].includes(layout))state.layout=layout;
      if(['left','right'].includes(dock))state.dock=dock;
      if(typeof haptic==='boolean')state.haptic=haptic;
      // A newly installed third-party provider must be explicitly chosen.
      // System input is a temporary hand-off. A fresh page must always give
      // the player a way back to the landscape keyboard, even after a crash.
      const saved={learn:state.learn,layout:state.layout,dock:state.dock,haptic:state.haptic,scheme:methods.get(state.scheme)?.external?'pinyin_simp':state.scheme};
      try { if(owned)win.localStorage.setItem(key,JSON.stringify(saved)); } catch { /* memory only */ }
      notify();
    },
    register({id,name,connect}) {
      if(typeof id!=='string'||!/^[-a-z0-9.]{1,48}$/.test(id)||methods.has(id)||
        typeof name!=='string'||!name.trim()||name.length>14||typeof connect!=='function')throw Error('输入方案无效或重复');
      const entry={name,connect,external:true};
      methods.set(id,entry);
      notify();
      return ()=>{
        if(methods.get(id)!==entry)return;
        methods.delete(id);
        if(id===state.scheme)api.select({scheme:'pinyin_simp'});
        else notify();
      };
    },
    open(receive) {
      const {port1,port2}=new win.MessageChannel();
      const method=methods.get(state.scheme);
      let closed=false,ready=false,stop,seq=0,last=0;
      const queue=[];
      let timer=win.setTimeout(()=>fail('network'),105000);
      function close() {
        if(closed)return;
        closed=true;
        queue.length=0;
        win.clearTimeout(timer);
        port1.close();
        try { if(typeof stop==='function')stop(); } catch { /* port is already closed */ }
      }
      function fail(error) {if(closed)return;close();receive({error});}
      function watch(){
        win.clearTimeout(timer);
        if(last<seq)timer=win.setTimeout(()=>fail('timeout'),7000);
      }
      function send(command) {
        if(closed||seq-last>=96)return;
        let packet;
        if(typeof command.key==='string'&&/^(?:[a-z' ]|BackSpace|Escape|Return)$/.test(command.key))packet={key:command.key};
        else if(Number.isInteger(command.pick)&&command.pick>=0&&command.pick<16)packet={pick:command.pick};
        else if(typeof command.previous==='boolean')packet={previous:command.previous};
        else return;
        packet.seq=++seq;
        if(!ready)queue.push(packet);
        else {port1.postMessage(packet);watch();}
        return seq;
      }
      port1.onmessage=({data:m})=>{
        if(closed||!m||typeof m!=='object')return;
        if(m.error)return fail(typeof m.error==='string'?m.error:'engine');
        if(!method.external&&Number.isInteger(m.tables)&&Number.isInteger(m.done)) {
          receive({tables:m.tables,done:m.done});return;
        }
        if(!ready) {
          if(Number.isInteger(m.loading)&&Number.isInteger(m.total))receive({loading:m.loading,total:m.total});
          if(m.ready===true) {
            ready=true;
            for(const cmd of queue)port1.postMessage(cmd);
            queue.length=0;watch();
            receive({ready:true});
          }
          return;
        }
        if(!Number.isInteger(m.seq)||m.seq!==last+1||m.seq>seq)return fail('response');
        last=m.seq;watch();
        const safe=(text,limit)=>typeof text==='string'&&text.length<=limit?text:'';
        receive({seq:last,pending:last<seq,preedit:safe(m.preedit,160),commit:safe(m.commit,256),
          candidates:Array.isArray(m.candidates)?m.candidates.slice(0,16).map(s=>safe(s,96)):[],
          previous:m.previous===true,next:m.next===true});
      };
      port1.onmessageerror=()=>fail('response');
      try {stop=method.connect(port2);}
      catch {close();throw Error('无法连接输入法');}
      return {send,close};
    }
  });
  win.manosabaInput=api;
  win.dispatchEvent(new win.Event('manosaba:ime-ready'));
  return api;
}
