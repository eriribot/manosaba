// 魔裁百破 SillyTavern 服务端插件入口。资源和下载地址可由已登录用户在卡内面板提交。
import {readFile} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import {PassThrough} from 'node:stream';
import {createRequire} from 'node:module';
import path from 'node:path';
import {info, init as start, exit as stop} from './resource/rolecard/tavern-server/index.mjs';
import {root, release, inspectMedia, displayLocation, hostKind, lock} from './service-media.mjs';
import {transfers, localAvailable, remoteSource} from './service-transfer.mjs';
import {serveCompactPortrait} from './tools/compact-portraits.mjs';
import {resolveMobileAsset} from './tools/mobile_webp_runtime.mjs';

export {info};
let transfer;
export function exit(){ transfer?.abort(); stop(); }
const loggedIn = req=>Boolean(req.user?.directories?.root);

export async function init(router) {
  let state={ready:false,code:'checking'}, active=false, checking=null;
  async function check() {
    if (checking) return checking;
    checking=(async()=>{
      const next=await inspectMedia();
      if (next.ready && !active) {
        const gallery=await readFile(new URL('./tools/media-gallery.html',import.meta.url),'utf8');
        await start(router,{servePortrait:serveCompactPortrait,resolveImage:resolveMobileAsset,mediaRoot:root,gallery});
        active=true;
      }
      state=next;
    })().catch(err=>{ state={ready:false,code:'invalid_media',message:err.message}; }).finally(()=>{checking=null;});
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
    const job=transfer.state();
    res.set('Cache-Control','no-store').json({...report(),manager:true, busy:transfer.busy(),
      location:displayLocation,host:hostKind,file:release.name,bytes:release.bytes,
      local:!state.ready && await localAvailable(),download:Boolean(remoteSource()),job});
  });
  router.get('/status',(req,res,next)=>{
    if (!loggedIn(req)) return res.sendStatus(401);
    if (!state.ready) return res.set('Cache-Control','no-store').status(503).json(report());
    next();
  });
  function authorized(req,res,continuation=false) {
    if (!loggedIn(req)) {res.sendStatus(401);return false;}
    if (transfer.busy() && !continuation) {res.status(409).json({error:'busy',message:'已有安装任务正在进行'});return false;}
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
    if(!['local','download','upload'].includes(kind)) {
      return res.status(400).json({error:'source',message:'未知的安装来源'});
    }
    const url=typeof req.body?.url==='string' ? req.body.url.trim() : '';
    if(kind==='download' && !remoteSource(url || undefined)) {
      return res.status(400).json({error:'source',message:'请提供有效的 HTTP(S) 资源下载地址，或设置 MANOSABA_MEDIA_URL'});
    }
    if(kind==='upload'){
      const session=upload={id:randomUUID(),offset:0,stream:new PassThrough(),writing:false};
      refreshTimeout(session);
      void transfer.run('upload',session.stream).catch(()=>{}).finally(()=>{
        clearTimeout(session.timer);
        session.stream.destroy();
        if(upload===session)upload=null;
      });
      return res.set('Cache-Control','no-store').status(202).json({upload:session.id,chunkSize});
    }
    void transfer.run(kind,url).catch(()=>{});
    res.status(202).json({started:true});
  });
  router.post('/media/file',async (req,res)=>{
    if (!authorized(req,res,true)) return;
    const session=upload;
    if(!req.is('application/octet-stream') || !session || session.writing || session.stream.destroyed ||
       req.get('X-Manosaba-Upload')!==session.id || session.offset>=release.bytes) {
      return res.status(400).json({error:'wrong_file',message:'上传会话已失效，请重新选择文件'});
    }
    session.writing=true;
    refreshTimeout(session);
    try {
      let n=0;
      for await(const bytes of req){
        n+=bytes.length;
        await new Promise((resolve,reject)=>session.stream.write(bytes,err=>err?reject(err):resolve()));
      }
      session.offset+=n;
      if (session.offset>=release.bytes) {
        clearTimeout(session.timer);
        session.stream.end();
      }
      res.status(200).json({received:session.offset});
    } catch (err) {
      session.stream.destroy();
      if (!res.destroyed) res.status(422).json({error:'transfer_failed',message:err.message});
    } finally { session.writing=false; }
  });
  await check();
}
