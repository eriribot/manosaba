// Only the operator installs the Node component. The browser may request a
// single, pre-approved data package; no command or download URL is accepted.
import {readFile} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import {PassThrough} from 'node:stream';
import {createRequire} from 'node:module';
import path from 'node:path';
import {info, init as start, exit as stop} from './resource/rolecard/tavern-server/index.mjs';
import {root, inspectMedia, displayLocation, hostKind, lock, release} from './service-media.mjs';
import {transfers, localAvailable, remoteSource} from './service-transfer.mjs';
import {serveCompactPortrait} from './tools/compact-portraits.mjs';
import {resolveMobileAsset} from './tools/mobile_webp_runtime.mjs';

export {info};
let transfer;
export function exit(){ transfer?.abort(); stop(); }
const loggedIn = req=>Boolean(req.user?.directories?.root);
const admin = req=>loggedIn(req) && req.user?.profile?.admin === true;

export async function init(router) {
  let state={ready:false,code:'checking'}, active=false, checking=null;
  async function check(verify=false) {
    if (checking) return checking;
    checking=(async()=>{
      const next=await inspectMedia({verify});
      if (next.ready && !active) {
        const gallery=await readFile(new URL('./tools/media-gallery.html',import.meta.url),'utf8');
        await start(router,{servePortrait:serveCompactPortrait,resolveImage:resolveMobileAsset,mediaRoot:root,gallery});
        active=true;
      }
      state=next;
    })().catch(()=>{ state={ready:false,code:'invalid_media'}; }).finally(()=>{checking=null;});
    await checking;
  }
  const requireHost=createRequire(path.resolve('package.json'));
  transfer=transfers(requireHost,async()=>{
    await check();
    if(!state.ready) throw Error('资源加载失败');
  });
  const report=()=>({plugin:info.id,build:lock.version,revision:lock.revision,...state});
  router.get('/setup', async (req,res)=>{
    if(!loggedIn(req))return res.sendStatus(401);
    if (req.query?.check==='1' && !transfer.busy()) await check();
    const manager=admin(req);
    const job=transfer.state();
    res.set('Cache-Control','no-store').json({...report(),manager, busy:transfer.busy(),
      ...(manager && {location:displayLocation,host:hostKind,file:release.name,bytes:release.bytes,
        local:!state.ready && await localAvailable(),download:Boolean(remoteSource()),job})});
  });
  router.get('/status',(req,res,next)=>{
    if (!loggedIn(req)) return res.sendStatus(401);
    if (!state.ready) return res.set('Cache-Control','no-store').status(503).json(report());
    next();
  });
  function authorized(req,res,continuation=false) {
    if (!loggedIn(req)) {res.sendStatus(401);return false;}
    if (!admin(req) || req.get('X-Manosaba-Media')!=='2') {res.sendStatus(403);return false;}
    if (transfer.busy() && !continuation) {res.status(409).json({error:'busy'});return false;}
    if (state.ready) {res.status(409).json({error:'already_ready'});return false;}
    return true;
  }
  let upload;
  const chunkSize=4*1024*1024;
  function refreshTimeout(session){
    clearTimeout(session.timer);
    session.timer=setTimeout(()=>{session.stream.destroy();},90000);
    session.timer.unref();
  }
  router.post('/media/start',(req,res)=>{
    if (!authorized(req,res)) return;
    const kind=req.body?.from;
    if(!req.is('application/json') || Object.keys(req.body||{}).length!==1 ||
       !['local','download','upload'].includes(kind) || kind==='download' && !remoteSource()) {
      return res.status(400).json({error:'source'});
    }
    if(kind==='upload'){
      const session=upload={id:randomUUID(),owner:req.user.profile.handle,offset:0,stream:new PassThrough(),writing:false};
      refreshTimeout(session);
      void transfer.run('upload',session.stream).catch(()=>{}).finally(()=>{
        clearTimeout(session.timer);
        session.stream.destroy();
        if(upload===session)upload=null;
      });
      return res.set('Cache-Control','no-store').status(202).json({upload:session.id,chunkSize});
    }
    void transfer.run(kind).catch(()=>{ /* the authenticated panel polls the sanitized state */ });
    res.status(202).json({started:true});
  });
  router.post('/media/file',async (req,res)=>{
    if (!authorized(req,res,true)) return;
    const session=upload;
    if(!req.is('application/octet-stream') || !session || session.writing || session.stream.destroyed ||
       req.user.profile.handle!==session.owner || req.get('X-Manosaba-Upload')!==session.id ||
       req.get('X-Manosaba-Offset')!==String(session.offset) || session.offset>=release.bytes) {
      return res.status(400).json({error:'wrong_file'});
    }
    const length=Math.min(chunkSize,release.bytes-session.offset);
    if (Number(req.get('content-length'))!==length) return res.status(400).json({error:'wrong_file'});
    session.writing=true;
    refreshTimeout(session);
    try {
      let n=0;
      for await(const bytes of req){
        n+=bytes.length;
        if(n>length)throw Error('Unexpected chunk');
        await new Promise((resolve,reject)=>session.stream.write(bytes,err=>err?reject(err):resolve()));
      }
      if(n!==length)throw Error('Short chunk');
      session.offset+=n;
      if (session.offset===release.bytes) {
        clearTimeout(session.timer);
        session.stream.end();
      }
      res.status(200).json({received:session.offset});
    } catch {
      session.stream.destroy();
      if (!res.destroyed) res.status(422).json({error:'transfer_failed'});
    } finally { session.writing=false; }
  });
  await check();
}
