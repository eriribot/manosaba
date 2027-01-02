import {serviceHost} from './resource/rolecard/tavern-server/host.mjs';

// 由构建器注入固定仓库信息。聊天、卡片数据及输入框不能指定要执行的代码来源。
export function createGitInstall(win, git, windows) {
  const name='third-party/manosaba';
  const occupied=Symbol('extension install conflict');
  const local=['localhost','127.0.0.1','[::1]'].includes(win.location.hostname);
  const fail=message=>{throw Object.assign(Error(message),{installHint:message});};
  const ctx=()=>win.SillyTavern.getContext();
  async function request(path, data, timeout=10000) {
    const result=await win.fetch(path,{
      credentials:'same-origin',cache:'no-store',redirect:'error',signal:win.AbortSignal.timeout(timeout),
      ...(data && {method:'POST',headers:{...ctx().getRequestHeaders(),'Content-Type':'application/json'},body:JSON.stringify(data)}),
    });
    if(result.status===401)fail('当前登录已失效。请刷新酒馆，登录原账号后重新检查。');
    if(result.status===403) {
      if(path==='/api/users/plugins/install') {
        const error=(await result.json().catch(()=>null))?.error;
        if(typeof error==='string' && error.startsWith('Server plugins are disabled')) {
          fail('Luker 已关闭服务端插件。请先核对已有插件，在「后端 → 配置 → 扩展与插件」开启服务端插件，保存并重启 Luker 后重新检查。');
        }
        fail('Luker 拒绝安装。请在管理员面板的「后端 → 服务端插件」查看提示，再刷新酒馆重新检查。');
      }
      if(path==='/api/users/plugins/list')fail('Luker 拒绝读取插件列表。请刷新酒馆，并在管理员面板查看「后端 → 服务端插件」。');
      if(path==='/api/users/config/structured/save')fail('Luker 拒绝保存开关。请用管理员面板手动设置，再重新检查。');
      fail('酒馆拒绝了请求。请刷新页面，确认当前登录账号有管理权限后重新检查。');
    }
    if(path==='/api/users/config/structured/save' && [404,405].includes(result.status))return null;
    if(result.status===409) {
      if(path==='/api/extensions/install')return occupied;
      if(path==='/api/users/plugins/install')fail('Luker 报告安装冲突。请在「后端 → 服务端插件」核对 manosaba 的状态，再重新检查。');
      fail('酒馆状态有变化。请刷新原页面，确认当前账号后重新检查。');
    }
    if(!result.ok)fail(data && path.endsWith('/install')
      ? '酒馆从 Git 安装失败。请检查主机能否连接 GitHub、仓库是否已发布，再点「重新检查」。'
      : '酒馆没有提供可用的扩展管理接口。请核对宿主版本与账号权限。');
    return result.json();
  }
  const same=(a,b)=>['url','branch','version','revision','sha256','planSha256'].every(k=>a?.[k]===b[k]);
  function validate(meta) {
    const published=meta?.manosaba;
    // 同一角色卡版本允许制作人后续发布更高修订。不能接受同版异包、指定其他来源或回退。
    const newer=published?.version===git.version && published.url===git.url && published.branch===git.branch &&
      Number.isSafeInteger(published.revision) && published.revision>git.revision &&
      [published.sha256,published.planSha256].every(s=>typeof s==='string' && /^[a-f0-9]{64}$/.test(s));
    if(meta?.js!=='git-installer.js' || (!same(published,git) && !newer)) {
      fail('安装器与本卡版本不符。请在酒馆「管理扩展程序」中更新「魔裁百破 · 服务安装器」，刷新后重试。');
    }
    return published;
  }
  async function officialRelease() {
    const source=await win.fetch('https://raw.githubusercontent.com/eriribot/manosaba/main/manifest.json',{
      credentials:'omit',referrerPolicy:'no-referrer',redirect:'error',cache:'no-store',signal:win.AbortSignal.timeout(15000),
    });
    if(!source.ok)fail('尚未读到服务安装清单。请核对网络和发布状态，没有安装旧版。');
    return validate(await source.json());
  }
  async function status() {
    if (serviceHost({browser:win})==='tt') fail('TT 请直接导入 1.04 或更新的共用角色卡，并启用酒馆助手及本卡脚本。');
    if (win.top!==win) return {kind:'remote'};
    const [version,me]=await Promise.all([request('/version'),request('/api/users/me')]);
    if(me?.admin!==true || typeof me.handle!=='string' || !me.handle) return {kind:'remote'};
    const who={handle:me.handle,version:version.pkgVersion};
    if (serviceHost({version})==='luker') {
      const state=await request('/api/users/plugins/list',{});
      if(!state?.ok || !Array.isArray(state.plugins) || typeof state.enabled!=='boolean') {
        fail('请在 Luker 的管理员面板检查「后端 → 服务端插件」。');
      }
      const existing=state.plugins.find(p=>p.directory?.toLowerCase()==='manosaba');
      const others=state.plugins.filter(p=>p!==existing).map(p=>p.directory);
      // 2.10 的「运行时配置」只有 YAML 编辑器，不支持按字段保存。
      const lukerVersion=version.lukerVersion || version.agent?.split(':')[1] || '';
      const manual=/^v?2\.10\./.test(lukerVersion);
      // rc.3 起，关闭服务端插件时管理员也不能安装。已验证的旧版保留先安装再开启的顺序。
      const legacyOrder=manual || /^v?2\.11\.0-(?:rc\.[12]|beta\.\d+)(?:\+.*)?$/.test(lukerVersion);
      const enableFirst=!state.enabled && !existing && !legacyOrder;
      return {...who,kind:'luker',lukerVersion,installed:!!existing,enabled:state.enabled,others,manual,enableFirst};
    }
    if(!version.agent?.startsWith('SillyTavern:'))return {kind:'remote'};
    const [major,minor,patch]=String(who.version).split('.').map(Number);
    if (!(major>1 || major===1 && (minor>19 || minor===19 && patch>=1))) fail('请先把酒馆更新到 1.19.1 或更高版本。');
    const platform=win.navigator.userAgentData?.platform || win.navigator.userAgent;
    const android=/Android/i.test(platform);
    // 连接远端时浏览器的平台不能用来判断服务跑在哪里。只有已登录的普通酒馆管理员可继续。
    const serverAdmin=!local || (!android && /Linux/i.test(platform));
    const kind=serverAdmin ? 'remote' : android ? 'termux' : windows ? 'windows' : 'other';
    if(kind==='other')return {...who,kind};
    if(serverAdmin)who.serverAdmin=true;
    const extensions=await request('/api/extensions/discover');
    if(!Array.isArray(extensions))fail('无法读取当前账号的扩展列表。');
    const found=extensions.find(e=>e.name?.toLowerCase()===name);
    if(found) {
      if(found.type!=='local') fail('检测到全局同名扩展，请先由服主核对，未做改动。');
      const installed=validate(await request('/scripts/extensions/'+name+'/manifest.json'));
      if(!same(installed,git) && !same(installed,await officialRelease()))fail('安装器与发布清单不一致，请核对版本。');
      who.release=installed;
    }
    return {...who,kind,installed:!!found};
  }
  async function recheck(who,active) {
    const latest=await status();
    if(!active() || latest.kind!==who.kind || latest.handle!==who.handle || latest.version!==who.version ||
       latest.serverAdmin!==who.serverAdmin || latest.lukerVersion!==who.lukerVersion || latest.manual!==who.manual || latest.enabled!==who.enabled ||
       JSON.stringify(latest.others)!==JSON.stringify(who.others)) {
      fail('酒馆、角色或账号已切换，请重新检查。');
    }
    return latest;
  }
  async function enableLuker(who,active) {
    const current=await recheck(who,active);
    if(current.kind!=='luker' || current.enabled!==false || current.installed!==who.installed ||
       (!current.installed && !current.enableFirst))fail('服务插件状态已变化，请重新检查。');
    if(current.manual)return current;
    // 只提交管理员在面板上确认的开关，旧版不读写整份配置。
    const result=await request('/api/users/config/structured/save',{changes:{enableServerPlugins:true}});
    if(!active())return;
    if(result===null)return {...current,manual:true};
    if(!result?.ok || result.appliedKeys?.length!==1 || result.appliedKeys[0]!=='enableServerPlugins' ||
       result.overriddenKeys?.includes('enableServerPlugins'))fail('未能确认开关生效，请在 Luker 配置中检查服务端插件。');
    const ready=await status();
    if(ready.kind!=='luker' || ready.handle!==who.handle || ready.installed!==who.installed || !ready.enabled)
      fail('尚未读到已开启的插件开关，请在 Luker 配置中核对并重启。');
    return ready;
  }
  async function installGit(who,active) {
    const latest=await recheck(who,active);
    if(latest.installed) return latest;
    if(latest.kind==='luker') {
      if(latest.enableFirst)fail('请先启用服务端插件，保存并重启 Luker 后再安装。');
      // Luker 2.11 只支持仓库默认分支。未发布、走错分支时不能把旧服务装进 plugins。
      if(git.branch!=='main')fail('Luker 的服务管理器只能安装正式主分支，请等待发布。');
      await officialRelease();
      if(!active())return;
      const result=await request('/api/users/plugins/install',{repoUrl:git.url},180000);
      if(!result?.ok || result.plugin?.directory!=='manosaba')fail('未能确认 Luker 的安装结果，请重新检查。');
    } else if(latest.kind==='windows' || latest.kind==='termux' || latest.serverAdmin) {
      const result=await request('/api/extensions/install',{url:git.url,global:false,branch:git.branch},180000);
      if(result===occupied) {
        // Another tab may have finished after discover. Never clone twice
        // or trust paths from the error body. Use the usual account and
        // release validation before allowing the service step.
        if(!active())return;
        const checked=await recheck(who,active);
        if(checked.installed)return checked;
        const hint='酒馆报告安装冲突，复查仍未识别到服务安装器。请等其他安装结束，再核对当前账号 extensions 下的 manosaba 同名目录。原文件已保留。';
        throw Object.assign(Error(hint),{installHint:hint,extensionConflict:true});
      }
      if(result?.folderName!=='manosaba')fail('酒馆返回的扩展目录与预期不同，请重新检查。');
    } else fail('请在运行酒馆的设备上安装。');
    if(!active())return;
    const ready=await status();
    if(!ready.installed || ready.kind!==who.kind || ready.handle!==who.handle)fail('未能在原账号确认安装，请重新检查。');
    return ready;
  }
  let recovery;
  async function repair(root,item,who,progress,active) {
    const current=await recheck(who,active);
    if(!windows || current.kind!=='termux' || current.installed || git.branch!=='main') {
      fail('酒馆状态已变化，请点「重新检查」。');
    }
    // 只从固定发行仓库读取。清单须与发行版本一致，各成员通过摘要后才允许确认。
    const release=await officialRelease().catch(e=>{
      if(e.installHint)throw e;
      fail('无法连接官方仓库。请检查网络，或导入作者提供的离线修复卡。');
    });
    if(!active())return;
    // 返回上一步时只重查发行版本。仅缓存已全部核对成功的一套文件，
    // 不保存账号、目录句柄或写权限，下次选择目录仍需复核每个文件。
    const cached=recovery?.key===release.planSha256 ? recovery.files : null;
    const files=cached || new Map();
    const controller=new win.AbortController();
    async function readFile(file) {
      if(!active())throw Error('cancelled');
      if(files.has(file))return files.get(file);
      const url='https://raw.githubusercontent.com/eriribot/manosaba/main/'+file.split('/').map(encodeURIComponent).join('/');
      const timer=win.setTimeout(()=>controller.abort(),30000);
      try {
        const res=await win.fetch(url,{credentials:'omit',referrerPolicy:'no-referrer',redirect:'error',
          cache:'no-store',signal:controller.signal});
        if (!res.ok) throw Error('HTTP '+res.status);
        const bytes=new Uint8Array(await res.arrayBuffer());
        files.set(file,bytes);
        return bytes;
      } catch {
        fail('没有取全修复文件。请检查网络后重试，或在酒馆导入作者提供的离线修复卡。原文件已保留。');
      } finally { win.clearTimeout(timer); }
    }
    try {
      const setup=await windows.inspect(root,item,{...current,release},progress,readFile);
      if(active() && !cached) {
        const entry=recovery={key:release.planSha256,files};
        win.setTimeout(()=>{if(recovery===entry)recovery=undefined;},120000);
      }
      return setup;
    } finally { controller.abort(); }
  }
  return {git,status,installGit,enableLuker,choose:windows?.choose,inspect:windows?.inspect,
    repair:windows && git.branch==='main' ? repair : undefined};
}
