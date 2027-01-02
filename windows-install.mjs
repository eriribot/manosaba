// Windows 和安卓共用目录安装器。安卓只用受检的发行清单和文件，不走旧卡内 ZIP。
export function createWindowsInstall(win, pinned, plan) {
  const {location, navigator} = win;
  const platform=navigator.userAgentData?.platform || navigator.userAgent;
  const android=/Android/i.test(platform);
  if (win.top !== win || !win.isSecureContext || !['localhost','127.0.0.1','[::1]'].includes(location.hostname)
      || (android ? !plan.git : !/Windows/i.test(platform))
      || !win.showDirectoryPicker || !navigator.locks?.request || !win.crypto?.subtle || (!plan.git && !win.DecompressionStream)
      || !win.SillyTavern?.libs?.yaml?.parseDocument) return null;
  const encoder = new TextEncoder();
  const decoder = new TextDecoder('utf-8',{fatal:true,ignoreBOM:true});
  const encode = value => encoder.encode(value);
  const decode = value => Uint8Array.from(win.atob(value), c=>c.charCodeAt(0));
  const hash = async value => Array.from(new Uint8Array(await win.crypto.subtle.digest('SHA-256',value)),
    n=>n.toString(16).padStart(2,'0')).join('');
  const equal = (a,b) => a.length===b.length && a.every((n,i)=>n===b[i]);
  const stage = 'manosaba-stage', service = 'manosaba';
  const marker = 'manosaba-card-install.pending.json';
  const fail = message => { throw Object.assign(Error(message), {installHint:message}); };
  const validName = s => typeof s==='string' && !!s && !/[<>:"/\\|?*\x00-\x1f]|[. ]$/u.test(s)
    && !/^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(s);
  const find = async (folder,name,dir=false) => {
    if (!validName(name)) fail('路径无效。请核对当前酒馆和账号。');
    try { return dir ? await folder.getDirectoryHandle(name) : await folder.getFileHandle(name); }
    catch (e) { if (e.name==='NotFoundError') return null; throw e; }
  };
  const read = async file => new Uint8Array(await (await file.getFile()).arrayBuffer());
  const json = async url => {
    const response = await win.fetch(url,{credentials:'same-origin',cache:'no-store',redirect:'error',
      signal:win.AbortSignal.timeout(6000)});
    if (!response.ok) fail('请先登录本机酒馆的管理员账号。');
    return response.json();
  };
  async function account() {
    const [version, me] = await Promise.all([json('/version'),json('/api/users/me')]);
    if (!version.agent?.startsWith('SillyTavern:') || version.lukerVersion || me.admin!==true || !validName(me.handle)) return null;
    return {version:version.pkgVersion,handle:me.handle};
  }
  async function readGit(extensions,item,release,progress,repairSource) {
    // 409 时不读取、移动或覆盖冲突目录。替代来源仍须通过同一套清单和逐文件校验。
    let source, raw;
    if (repairSource) {
      raw=await repairSource('install-set.json');
    } else {
      source=await find(extensions,service,true);
      const index=source && await find(source,'install-set.json');
      if (!index) fail('该账号下没有找到刚安装的 Git 扩展。请核对所选酒馆。');
      raw=await read(index);
    }
    if (await hash(raw)!==release.planSha256 || item.data?.sha256!==pinned) {
      fail('所选扩展与此安装器版本不同。请刷新酒馆，从扩展设置打开当前的服务安装器。');
    }
    const table=JSON.parse(decoder.decode(raw));
    if (table.version!==item.data.version || table.revision!==release.revision || table.sha256!==release.sha256) {
      fail('Git 安装清单和程序版本不一致，未写入文件。');
    }
    const server=new Map(), client=new Map();
    const folders=new Map([['',Promise.resolve(source)]]);
    function directory(path) {
      if (!folders.has(path)) {
        const cut=path.lastIndexOf('/');
        const parent=directory(cut<0?'':path.slice(0,cut));
        folders.set(path,parent.then(folder=>folder && find(folder,path.slice(cut+1),true)));
      }
      return folders.get(path);
    }
    async function load([path,size,digest]) {
      const parts=path.split('/');
      if (!parts.every(validName) || server.has(path) || !Number.isSafeInteger(size) || size<0 || size>8*1024*1024) {
        fail('Git 安装清单无效。');
      }
      let bytes;
      if (repairSource) {
        bytes=await repairSource(path,size);
        if (bytes.length!==size) fail('修复文件不完整，已停止安装。请重新检查。');
      } else {
        const name=parts.pop();
        const folder=await directory(parts.join('/'));
        const handle=folder && await find(folder,name);
        const file=handle && await handle.getFile();
        if(!file || file.size!==size)fail('Git 扩展文件缺失或大小不同，请检查扩展后重试。');
        bytes=new Uint8Array(await file.arrayBuffer());
      }
      if(await hash(bytes)!==digest)fail('Git 扩展校验未通过，已停止安装并保留原文件。');
      server.set(path,bytes);
      progress?.(server.size,table.server.length);
    }
    for(let i=0;i<table.server.length;i+=8) await Promise.all(table.server.slice(i,i+8).map(load));
    if(server.size!==table.server.length)fail('安装清单里有重复文件。');
    addClient(server,client,table.client,item);
    return {server,client};
  }
  function addClient(server,client,list,item) {
    for (const [name,source,inline] of list) {
      const bytes=source ? server.get(source) : decode(inline);
      if (!validName(name) || !bytes || client.has(name)) fail('舞台文件清单无效。');
      client.set(name,bytes);
    }
    if (!server.has('index.mjs') || !client.has('manifest.json') ||
        JSON.parse(decoder.decode(client.get('manifest.json'))).version!==item.data.version) fail('程序和舞台版本不一致。');
  }
  async function unpack(item) {
    if (typeof item?.data?.archive!=='string' || item.data.archive.length>5592408 || item.data.sha256!==pinned) {
      fail('卡内程序摘要不符，请重新导入发行卡。');
    }
    const zip=decode(item.data.archive);
    if (await hash(zip)!==pinned) fail('卡内程序校验失败，请重新导入发行卡。');
    const server=new Map(), client=new Map();
    for (const [path,offset,length,size] of plan.server) {
      if (!path.split('/').every(validName) || server.has(path)) fail('程序文件清单无效。');
      const data=new win.Blob([zip.subarray(offset,offset+length)]).stream()
        .pipeThrough(new win.DecompressionStream('deflate-raw'));
      const bytes=new Uint8Array(await new win.Response(data).arrayBuffer());
      if (bytes.length!==size) fail('程序包解压失败，请重新导入发行卡。');
      server.set(path,bytes);
    }
    addClient(server,client,plan.client,item);
    return {server,client};
  }
  function parseConfig(raw) {
    // 通过酒馆自带的 YAML 解析器定位布尔值。保留注释、换行、BOM 等全部其他字节。
    const yaml=win.SillyTavern.libs.yaml;
    try {
      const source=decoder.decode(raw), bom=source.startsWith('\uFEFF')?'\uFEFF':'';
      const text=source.slice(bom.length);
      const doc=yaml.parseDocument(text);
      if (doc.errors.length || !yaml.isMap(doc.contents) || doc.contents.flow) throw Error();
      const key='enableServerPlugins', old=doc.toJS();
      let next=text;
      if (old[key]!==true) {
        if (doc.has(key)) {
          const node=doc.get(key,true);
          if (!yaml.isScalar(node) || node.value!==false || node.anchor || !node.range) throw Error();
          next=text.slice(0,node.range[0])+'true'+text.slice(node.range[1]);
        } else {
          const at=doc.contents.range[0];
          next=text.slice(0,at)+key+': true'+(text.includes('\r\n')?'\r\n':'\n')+text.slice(at);
        }
        const after=yaml.parse(next);
        if (after[key]!==true) throw Error();
        delete after[key]; delete old[key];
        if (JSON.stringify(old)!==JSON.stringify(after)) throw Error();
      }
      return {data:old.dataRoot || 'data',port:old.port,changed:next!==text,bytes:encode(bom+next)};
    } catch { fail('无法安全修改 config.yaml。请由服主检查服务插件开关。'); }
  }
  async function put(file,bytes) {
    const writer=await file.createWritable();
    try {
      await writer.write(bytes);
      await writer.close();
    } catch (e) { await writer.abort().catch(()=>{}); throw e; }
    if (!equal(await read(file),bytes)) fail('文件写入后核对失败，请检查磁盘和文件夹权限。');
  }
  async function add(folder,name,bytes) {
    const file=await find(folder,name);
    if (file) {
      if (!equal(await read(file),bytes)) fail('发现内容不同的同名文件，已停止安装并保留原文件。');
      return;
    }
    const created=await folder.getFileHandle(name,{create:true});
    if ((await created.getFile()).size) fail('文件夹在安装时发生变化，请重新检查。');
    try { await put(created,bytes); }
    catch(e) {
      // 系统可能已经隔离了文件。保留原始错误，不重建、不自动重试。
      const unused=await created.getFile().then(f=>f.size===0,()=>false);
      if (unused) await folder.removeEntry(name).catch(()=>{});
      throw e;
    }
  }
  async function otherPlugins(plugins) {
    const others=[];
    if (plugins) {
      for await (const [name,handle] of plugins.entries()) {
        if (name!==service && (handle.kind==='directory' || /\.(m?js|cjs)$/i.test(name))) others.push(name);
      }
    }
    return others.sort();
  }
  async function inspect(root, item, who, progress, repairSource) {
    if (repairSource && (!android || !plan.git || who.kind!=='termux' || who.installed)) {
      fail('仅支持本机 Termux 酒馆的首次安装修复。');
    }
    const wrong=android ? '请点左上角菜单，选择 Termux → SillyTavern，里面应有 server.js 和 config.yaml。'
      : '请选择平时双击 Start.bat 的 SillyTavern 文件夹，里面应有 server.js 和 config.yaml。';
    const pkg=await find(root,'package.json'), cfg=await find(root,'config.yaml');
    const src=await find(root,'src',true);
    if (!pkg || !cfg || !src || !await find(src,'plugin-loader.js') || !await find(root,'server.js')) fail(wrong);
    let metadata;
    try { metadata=JSON.parse(decoder.decode(await read(pkg))); } catch { fail(wrong); }
    if (metadata.name!=='sillytavern' || metadata.version!==who.version) fail('所选目录与当前酒馆版本不符。'+wrong);
    const [major,minor,patch]=who.version.split('.').map(Number);
    if (!(major>1 || major===1 && (minor>19 || minor===19 && patch>=1))) fail('请先把酒馆更新到 1.19.1 或更高版本。');
    const raw=await read(cfg), config=parseConfig(raw);
    if (config.port && String(config.port)!==location.port) fail('所选酒馆的端口与当前页面不同，请检查文件夹。');
    const parts=String(config.data).replaceAll('\\','/').replace(/^\.\//,'').replace(/\/$/,'').split('/');
    if (!parts.every(validName)) fail('此酒馆使用外部账号目录，请由服主按 Git 仓库里的说明安装。');
    let profile=root;
    for (const part of [...parts,who.handle]) {
      profile=await find(profile,part,true);
      if (!profile) fail('这里没有当前酒馆的账号，请核对文件夹。');
    }
    const extensions=await find(profile,'extensions',true), characters=await find(profile,'characters',true);
    const ctx=win.SillyTavern.getContext(), avatar=ctx.characters?.[ctx.characterId]?.avatar;
    if (!extensions || !characters || !await find(profile,'settings.json') ||
        (!plan.standalone && !await find(characters,avatar))) {
      fail('这里找不到当前账号的角色卡，请选正在运行的酒馆目录。');
    }
    const plugins=await find(root,'plugins',true);
    const release=who.release || plan.git;
    const ticket=encode(JSON.stringify({sha256:release?.sha256 || pinned,account:who.handle}));
    const prior=plugins && await find(plugins,marker);
    if (prior && !equal(await read(prior),ticket)) fail('这里有另一次未完成的安装，请用原卡重新进入。');
    if (!prior && ((plugins && await find(plugins,service,true)) || await find(extensions,stage,true))) {
      fail('检测到已有魔裁组件，已保留原目录。请先重启酒馆，再点「重新检查」。');
    }
    const others=config.changed ? await otherPlugins(plugins) : [];
    const {server,client}=plan.git ? await readGit(extensions,item,release,progress,repairSource) : await unpack(item);
    const dataRoot=parts.join('/');
    const settings={stDataRoot:dataRoot};
    if (!android) settings.mediaHome=dataRoot+'/_manosaba/resources';
    server.set('media-config.json',encode(JSON.stringify(settings,null,2)+'\n'));
    const backup='config.yaml.manosaba-'+(await hash(raw)).slice(0,12)+'.bak';
    const launcher=!android && await find(root,'Start.bat')?'Start.bat':'平时的启动程序';
    async function install(active, progress) {
      if (await root.requestPermission({mode:'readwrite'})!=='granted') fail('未获得文件夹写入权限。可重新选择酒馆文件夹。');
      // 保留点击手势给权限提示，随后用同源互斥锁阻止另一个标签页同时写入。
      return navigator.locks.request('manosaba-windows-install',{ifAvailable:true},async lock=>{
        if (!lock) fail('另一个标签页正在安装。请等它完成，再重新检查。');
        await writeFiles(active,progress);
      });
    }
    async function writeFiles(active,progress) {
      const check=()=>{if(!active()) fail('角色卡已切换，安装已停止。请回到原卡继续。');};
      async function verifyHost() {
        const latest=await account();
        const current=win.SillyTavern.getContext();
        if (latest?.handle!==who.handle || latest.version!==who.version ||
            current.characters?.[current.characterId]?.avatar!==avatar || !equal(raw,await read(cfg))) {
          fail('酒馆账号、角色卡或配置已经变化，请重新选择目录。');
        }
        check();
      }
      await verifyHost();
      const base=plugins || await root.getDirectoryHandle('plugins',{create:true});
      const pending=await find(base,marker);
      if (prior ? !pending || !equal(await read(pending),ticket) :
          pending || await find(base,service,true) || await find(extensions,stage,true)) {
        fail('安装目录已变化，请重新检查。');
      }
      check();
      if (config.changed) await add(root,backup,raw);
      await add(base,marker,ticket);
      let count=0;
      const total=server.size+client.size;
      const entries=[], written=[];
      function fileError(name,error) {
        if (error?.installHint) throw error;
        const hint='无法保存或核对「'+name.split('/').at(-1)+'」。'+(android ?
          '请检查手机剩余空间，重新选择 Termux 里的 SillyTavern 并允许写入。' :
          '请检查空间、权限和 Windows 安全中心的保护历史。如有拦截请停止安装，联系作者。');
        throw Object.assign(Error(error?.message || hint,{cause:error}),{installHint:hint});
      }
      async function batch(items,run) {
        for (let i=0;i<items.length;i+=6) {
          const settled=await Promise.allSettled(items.slice(i,i+6).map(run));
          const error=settled.find(r=>r.status==='rejected');
          if (error) throw error.reason;
        }
      }
      for (const [parent,dir,files,last] of [[base,service,server,'index.mjs'],[extensions,stage,client,'manifest.json']]) {
        const folder=await parent.getDirectoryHandle(dir,{create:true});
        const dirs=new Map([['',Promise.resolve(folder)]]);
        function subdir(path) {
          if (!dirs.has(path)) {
            const cut=path.lastIndexOf('/');
            const container=cut<0?'':path.slice(0,cut);
            dirs.set(path,subdir(container).then(d=>d.getDirectoryHandle(path.slice(cut+1),{create:true})));
          }
          return dirs.get(path);
        }
        async function copy(name) {
          check();
          const cut=name.lastIndexOf('/');
          const dest=await subdir(cut<0?'':name.slice(0,cut));
          const file=name.slice(cut+1), bytes=files.get(name);
          try { await add(dest,file,bytes); } catch(e) { fileError(name,e); }
          if (name!==last) written.push({dest,file,bytes});
          progress(++count,total,dir===service?'酒馆服务':'账号舞台');
        }
        // Chrome 对每次关闭写入流都要做磁盘检查。限量并行，出错时等本批收尾再允许重试。
        const names=[...files.keys()].filter(n=>n!==last);
        await batch(names,copy);
        entries.push(()=>copy(last));
      }
      // 较早写入的文件可能在安装过程中被移除或改动。入口可加载之前再次核对整套内容。
      let verified=0;
      await batch(written,async ({dest,file,bytes})=>{
        check();
        try {
          const handle=await find(dest,file);
          if (!handle || !equal(bytes,await read(handle))) fileError(file);
          if (android) progress(++verified,written.length,'复核');
        } catch(e) { fileError(file,e); }
      });
      await verifyHost();
      if (config.changed && JSON.stringify(others)!==JSON.stringify(await otherPlugins(base))) {
        fail('服务插件列表已经变化，请重新核对要开启的插件。');
      }
      for (const publish of entries) await publish();
      await verifyHost();
      if (config.changed) await put(cfg,config.bytes);
      if (equal(await read(await find(base,marker)),ticket)) await base.removeEntry(marker);
    }
    return {name:root.name,changed:config.changed,backup,others,launcher,install};
  }
  return {
    account, inspect,
    choose:()=>win.showDirectoryPicker({id:'manosaba-tavern',mode:'read'}),
  };
}
