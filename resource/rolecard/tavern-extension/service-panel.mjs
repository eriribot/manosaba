// Shared by the native account extension and the card-only first-run helper.
// All paths are fixed and same-origin. No credentials or archive are sent on entry.
export function createServicePanel(win, current, getHeaders, pinned = '') {
  const doc=win.document, base='/api/plugins/manosaba/';
  let dialog, timer, href, serial=0, selected, busy=false, heading, note, buttons, bar, details;
  const errors={space:'空间不足，请在运行酒馆的设备上留出约 2.2 GB。',locked:'另一实例正在安装，请稍后再检查。',
    checksum:'校验不符，请重新取得同版资源 ZIP。',transfer_failed:'传输中断，可以重试。',conflict:'检测到同位置的本地改动，已保留文件。',
    install_failed:'安装没有完成，请在主机检查资源目录权限和可用空间。',wrong_file:'文件大小不符，请选择同版的纯资源包。',
    source:'当前酒馆未配置资源下载地址。可选择本地 ZIP。',busy:'已有安装任务，请等待。',cancelled:'下载已中止。'};
  function close() {
    serial++;
    win.clearTimeout(timer);
    if(href)win.URL.revokeObjectURL(href);
    href=null; dialog?.remove(); dialog=null; busy=false;
  }
  function active(){return Boolean(selected && current()?.id===selected);}
  function el(parent,tag,text,css){
    const n=doc.createElement(tag);
    if(text!=null)n.textContent=text;
    if(css)n.style.cssText=css;
    parent.append(n);return n;
  }
  function action(label,work,primary=false){
    const b=el(buttons,'button',label,'cursor:pointer;font:600 15px/1.4 system-ui;padding:10px 14px;border:1px solid #997b66;border-radius:7px;'+
      (primary?'background:#f5dcbb;color:#361e1d':'background:#30242b;color:#f1dec7'));
    b.type='button';b.addEventListener('click',()=>{if(active()&&!busy)void work();});return b;
  }
  function present(title,text){
    if(!dialog){
      dialog=el(doc.body,'dialog',null,'position:fixed;inset:0;margin:auto;box-sizing:border-box;width:min(464px,94vw);max-height:90dvh;overflow:auto;'+
        'background:#211a20;color:#f6e7d7;border:1px solid #a38268;border-radius:14px;padding:clamp(15px,3vh,26px);font:15px/1.6 system-ui;text-align:left;box-shadow:0 16px 70px #0009;');
      dialog.id='manosaba-service-panel';dialog.setAttribute('aria-label','魔裁百破 · 安装与资源');
      const head=el(dialog,'div',null,'display:flex;align-items:center;justify-content:space-between;gap:12px');
      el(head,'small','魔裁百破  /  安装与资源','color:#e7bd9e;letter-spacing:.08em;pointer-events:none');
      const dismiss=el(head,'button','关闭','min-height:38px;min-width:58px;cursor:pointer;background:none;border:1px solid #976f60;color:inherit;border-radius:6px;');
      dismiss.type='button';dismiss.onclick=close;dialog.addEventListener('cancel',close);
      heading=el(dialog,'h2','','margin:9px 0 6px;font:700 21px/1.3 system-ui;color:inherit');
      note=el(dialog,'p','','margin:0 0 10px;line-height:1.6;white-space:pre-line;overflow-wrap:anywhere');note.setAttribute('role','status');
      bar=el(dialog,'progress',null,'width:100%;accent-color:#edc18e;margin-bottom:10px');bar.hidden=true;
      details=el(dialog,'div','','color:#dac3b2;font-size:13px;overflow-wrap:anywhere;white-space:pre-line;margin-bottom:13px');
      buttons=el(dialog,'div',null,'display:flex;flex-wrap:wrap;gap:9px');
      dialog.showModal();
    }
    heading.textContent=title;note.textContent=text;details.textContent='';
    buttons.replaceChildren();bar.hidden=true;
  }
  async function download(){
    const item=current();
    if(!item||busy)return;
    selected=item.id;
    busy=true;
    const id=++serial;
    win.clearTimeout(timer);
    present('核对卡内服务扩展','正在检查程序完整性…');
    try{
      const payload=item.data?.archive, expected=pinned||item.data?.sha256;
      if(typeof payload!=='string'||payload.length>6*1024*1024||!/^[0-9a-f]{64}$/.test(expected||''))throw Error('卡片缺少程序，请使用完整原卡。');
      if(!win.crypto?.subtle)throw Error('请通过本机 127.0.0.1 或 HTTPS 打开酒馆，以核对程序。');
      const raw=win.atob(payload), bytes=new Uint8Array(raw.length);
      for(let i=0;i<raw.length;i++)bytes[i]=raw.charCodeAt(i);
      const hash=await win.crypto.subtle.digest('SHA-256',bytes);
      if(id!==serial||!active())return;
      const actual=Array.from(new Uint8Array(hash),n=>n.toString(16).padStart(2,'0')).join('');
      if(actual!==expected||bytes[0]!==80||bytes[1]!==75)throw Error('卡内程序校验失败，下载已取消。');
      if(href)win.URL.revokeObjectURL(href);
      href=win.URL.createObjectURL(new win.Blob([bytes],{type:'application/zip'}));
      present('服务扩展已校验','已请求保存程序 ZIP。请在运行酒馆的设备解压，按 INSTALL.md 安装一次。重启酒馆后重新进卡，即可检查和安装资源。');
      const link=el(buttons,'a','重新保存程序 ZIP','padding:9px 14px;background:#f5dcbb;color:#361e1d;border-radius:7px;font-weight:600;');
      link.href=href;link.download='manosaba-node-v'+item.data.version+'.zip';
      details.textContent='SHA-256  '+expected;
      link.click();
    }catch(e){if(id===serial)present('未下载程序',e.message);}
    finally{if(id===serial)busy=false;}
  }
  const refresh=()=>check(true,true);
  const again=()=>action('重新检查',refresh);
  function later(id){
    win.clearTimeout(timer);
    timer=win.setTimeout(()=>{if(dialog&&id===serial&&active())void check(true,false);},850);
  }
  async function submit(from,file) {
    if(!active())return;
    const id=++serial;
    busy=true;
    present('准备资源',from==='upload'?'正在把选中的 ZIP 传给当前酒馆…':'正在通知酒馆…');
    try{
      const headers=new win.Headers(getHeaders());
      headers.set('Content-Type','application/json');
      headers.set('X-Manosaba-Media','2');
      const response=await win.fetch(base+'media/start',{method:'POST',headers,
        body:JSON.stringify({from}),credentials:'same-origin',redirect:'error'});
      if(id!==serial||!active())return;
      const result=await response.json().catch(()=>({}));
      if(!response.ok && response.status!==409)throw Error(errors[result.error]||'提交失败。请核对登录和管理员权限。');
      if(file && response.ok){
        if(!result.upload||result.chunkSize!==4*1024*1024)throw Error('当前服务不支持分块上传。');
        headers.set('Content-Type','application/octet-stream');
        headers.set('X-Manosaba-Upload',result.upload);
        bar.hidden=false;bar.max=file.size;bar.value=0;
        for(let offset=0;offset<file.size;offset+=result.chunkSize){
          const end=Math.min(offset+result.chunkSize,file.size);
          headers.set('X-Manosaba-Offset',String(offset));
          const part=await win.fetch(base+'media/file',{method:'POST',headers,body:file.slice(offset,end),
            credentials:'same-origin',redirect:'error'});
          if(!part.ok||(await part.json()).received!==end)throw Error('分块传输中断，请重新检查资源后重试。');
          if(id===serial && dialog){
            bar.value=end;
            details.textContent=(end/1e6).toFixed(1)+' / '+(file.size/1e6).toFixed(1)+' MB';
          }
        }
      }
      busy=false;void check(true,false);
    }catch(e){
      if(id!==serial||!active())return;
      busy=false;present('未完成安装',e.message);again();
    }
  }
  function choose(report){
    const input=el(buttons,'input');input.type='file';input.accept='.zip,application/zip';input.hidden=true;
    input.addEventListener('change',()=>{
      const file=input.files?.[0];input.remove();
      if(!file||!active())return;
      if(file.size!==report.bytes){present('文件大小不符','请选择 '+report.file+'，不要选择程序包或角色卡。');again();return;}
      present('导入到当前酒馆','将把所选 ZIP 传给 '+win.location.host+' 并校验。请确认这是你管理的酒馆。');
      details.textContent=file.name+' · '+(file.size/1e6).toFixed(1)+' MB';
      action('确认导入',()=>submit('upload',file),true);action('返回',refresh);
    },{once:true});
    input.click();
  }
  async function check(show=false,deep=true) {
    const item=current();
    if(!item){selected=null;close();return;}
    selected=item.id;
    const id=++serial;
    win.clearTimeout(timer);
    if(show&&!dialog)present('正在检查','正在确认酒馆服务和资源…');
    try{
      const request=path=>win.fetch(base+path,{credentials:'same-origin',cache:'no-store',redirect:'manual',
        signal:win.AbortSignal.timeout(15000)});
      const status=await request('setup'+(deep?'?check=1':''));
      if(id!==serial||!active())return;
      let s=await status.json().catch(()=>null);
      if(status.status===404){
        const legacy=await request('status');
        if(id!==serial||!active())return;
        if(legacy.status===401||legacy.status===403||legacy.type==='opaqueredirect')throw Error('请先登录当前酒馆。');
        if(legacy.ok && (await legacy.json().catch(()=>null))?.storage==='chat')s={ready:true,legacy:true};
        else if(legacy.status===404){
          present('没有找到服务扩展','自建酒馆请在主机安装一次 Node 服务和舞台前端。手机仅连接他人酒馆时，请联系服主，不要在手机上重复安装。');
          action('下载服务扩展',download,true);again();return;
        }else throw Error('舞台服务暂时无法访问，请稍后重试。');
      } else if(!status.ok||s?.plugin!=='manosaba'){
        throw Error(status.status===401||status.status===403||status.type==='opaqueredirect'?'请先登录当前酒馆。':'无法确认服务版本，请刷新后重试。');
      }
      if(id!==serial||!active())return;
      if(s.ready) {
        if(!show){close();return;}
        const frame=doc.querySelector('#manosaba-local-stage');
        const retry=frame?.contentDocument?.querySelector('#ma-retry');
        if(retry && !retry.hidden)retry.click();
        present('资源已就绪',s.legacy?'已连接原有舞台服务。':'已核对 '+s.count+' 个资源文件。可以回到游戏了。');
        if(s.location)details.textContent=s.host+'  ·  '+s.location;
        action('返回游戏',close,true);return;
      }
      if(!s.manager){present('等待服主安装资源','请联系服主在运行酒馆的设备安装资源。当前浏览器无需另存一份。');again();return;}
      const job=s.job;
      if(s.busy){
        const phase={transfer:'正在传输',verify:'正在核对下载文件',extract:'正在安装'}[job?.phase]||'正在准备';
        present(phase,'安装在酒馆主机上进行。关闭面板不会停止后台下载。');
        if(job?.total>0){
          bar.hidden=false;bar.max=job.total;bar.value=job.done;
          details.textContent=job.phase==='transfer'?(job.done/1e6).toFixed(1)+' / '+(job.total/1e6).toFixed(1)+' MB':
            job.phase==='extract'?job.done+' / '+job.total+' 个文件':'正在核对 SHA-256';
        }
        later(id);return;
      }
      const error=job?.phase==='error' && errors[job.code];
      const guide=s.local?'在主机下载目录找到了同名 ZIP。点击导入后会核对文件，不需要再次下载。':
        s.download?'下载并校验配套资源，安装后自动进入舞台。':'已启用服务。选择已有的纯资源 ZIP，或将原名文件放入主机的下载目录后重新检查。';
      present(error?'安装未完成':s.code==='incomplete_media'?'资源不完整':'还需要舞台资源',error||guide);
      details.textContent=s.file+' · '+(s.bytes/1e6).toFixed(1)+' MB\n'+s.host+'  ·  '+s.location;
      if(s.local)action('导入下载目录里的包',()=>submit('local'),true);
      if(s.download)action('下载并安装资源',()=>submit('download'),!s.local);
      action('选择资源 ZIP',()=>choose(s),!s.local&&!s.download);again();
    }catch(e){
      if(id===serial&&active()){present('未能检查资源',e.message||'请确认当前酒馆在线。');again();}
    }
  }
  function enter(){
    if(current()?.id===selected&&selected)return;
    selected=null;close();
    if(current())void check(false,true);
  }
  function dispose(){selected=null;close();}
  return {enter,open:refresh,download,dispose};
}
