// 开发酒馆直读制作人的玩家日志。这里只预览和比对，不把云端程序或补丁写进工作区。
import {readFile} from 'node:fs/promises';
import {releaseRequestUrl} from '../../../service-transfer.mjs';

function playerNotes(items) {
  if (!Array.isArray(items)) return [];
  return items.filter(n => typeof n?.version === 'string' && /^[1-9]\d*\.\d{2}$/.test(n.version))
    .sort((a,b) => Number(b.version)-Number(a.version)).slice(0,5);
}

export function canPreviewJournal(req) {
  return req.user?.profile?.admin===true &&
    ['127.0.0.1','::1','::ffff:127.0.0.1'].includes(req.socket?.remoteAddress);
}

export function developmentJournal({notesFile,lockFile,fetcher=fetch}) {
  let published=[], checkedAt=null, reason='unchecked';
  return async function readJournal({preview,check=false}) {
    const lock=JSON.parse(await readFile(lockFile,'utf8'));
    if (check) {
      checkedAt=new Date().toISOString();
      try {
        // 地址只取项目发布配置，不接受浏览器传入的 URL，也不复用程序包的降级判定。
        const url=new URL(lock.manifestUrl);
        if (url.protocol!=='https:' || url.username || url.password) throw Error('invalid source');
        const response=await fetcher(releaseRequestUrl(url,'check',Date.now()),{
          signal:AbortSignal.timeout(8000),headers:{Accept:'application/json','Cache-Control':'no-cache'},
        });
        if (!response.ok) throw Error('unavailable');
        const data=await response.json();
        const notes=data?.schema==='manosaba-release/1' ? playerNotes(data.changelog) : [];
        if (notes.length) published=notes;
        reason=notes.length?'ok':'invalid_manifest';
      } catch (error) { reason=error.name==='TimeoutError'?'timeout':'offline'; }
    }
    const result={publishedVersion:published[0]?.version,checkedAt,remoteReason:reason,remoteReachable:reason==='ok'};
    if (!preview) return {...result,publicOnly:true,changelog:published};
    let local;
    try { local=playerNotes(JSON.parse(await readFile(notesFile,'utf8'))); }
    catch { local=[]; }
    const fallback=!local.length;
    if (fallback) local=playerNotes(lock.changelog);
    const current=local[0]?.version;
    const newer=published.filter(n=>!current || Number(n.version)>Number(current));
    return {
      ...result,changelog:[...newer,...local].slice(0,5), previewVersion:current,previewFallback:fallback,
      hasUpdate:reason==='ok' && newer.length>0,
    };
  };
}
