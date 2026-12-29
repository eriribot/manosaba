// Install the contents of the release ZIP beside the stage, without touching
// the SillyTavern installation or the player's optional original voice banks.
import fs from 'node:fs/promises';
import {constants, createReadStream, createWriteStream} from 'node:fs';
import {createHash, randomUUID} from 'node:crypto';
import {createRequire} from 'node:module';
import {homedir} from 'node:os';
import {createServer} from 'node:net';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
import {pipeline} from 'node:stream/promises';
import {Transform} from 'node:stream';

const indexName = 'asset-files.json';
const workName = '.manosaba-assets.work';
const fingerprint = /^[0-9a-f]{64}$/;
const runtimeMember = /^(?:preview\/js\/(?:[\w-]+|investigation\/(?:free-action|process|scope|targets))\.js|preview\/(?:[\w-]+\.mjs|manosaba[\w-]*\.css|manosaba\.html)|resource\/rolecard\/(?:tavern-(?:extension|server)\/[\w-]+\.(?:m?js|css)|tavern-extension\/manifest\.json|(?:install-extension|install-server|start-mobile)\.mjs|stage-card\.html)|tools\/mobile-assets\.mjs|魔裁启动\.sh)$/u;
const materials = /^(?:preview\/assets\/|resource\/(?:Audio|Background|CharacterPreviews|Characters|Custom\/Characters|Fonts|Movies|Prefabs|RepoPublic|Scenario|Spawn|Text|Timeline|UI|WebAssets|manosaba-character-parts)\/)/;
const allowed = /^(?:(?:resource|preview|tools)\/.+|打开与安装\.md|资源管理\.sh|魔裁启动\.sh|启动魔裁舞台\.cmd|启动角色卡舞台\.cmd|resource-pack\.json)$/;

function member(name) {
  if (!allowed.test(name) || /[\\:\x00-\x1f]/.test(name) ||
      name.split('/').some(part => !part || part.startsWith('.'))) throw Error('无法识别的资源路径 '+name);
  return name;
}
function validate(data) {
  if (data?.format !== 'manosaba-assets/1' || !data.files?.['preview/manosaba.html'] || !data.files['魔裁启动.sh']) {
    throw Error('资源包缺少有效的文件清单');
  }
  for (const [name,hash] of Object.entries(data.files)) {
    member(name);
    if (!fingerprint.test(hash)) throw Error('资源校验值无效 '+name);
  }
  for (const [name,hashes] of Object.entries(data.legacy || {})) {
    member(name);
    if (!Array.isArray(hashes) || !hashes.every(h=>fingerprint.test(h))) throw Error('旧包校验值无效 '+name);
  }
  return data;
}
function validatePatch(data) {
  if(data?.format!=='manosaba-runtime-patch/1' || data.baseVersion!=='2.19.0' || !data.files?.['tools/mobile-assets.mjs'])
    throw Error('请选择适用于 WebP 2.19.0 的代码补丁');
  for(const [name,hash] of Object.entries(data.files)) {
    member(name);
    if(!runtimeMember.test(name) || !fingerprint.test(hash)) throw Error('代码补丁条目无效 '+name);
  }
  return data;
}
async function info(file) {
  try {return await fs.lstat(file);} catch (e) {if(e.code!=='ENOENT') throw e;return null;}
}
async function digest(file) {
  const hash = createHash('sha256');
  for await (const block of createReadStream(file)) hash.update(block);
  return hash.digest('hex');
}
// All package destinations must be beneath real directories. Never follow a
// user-created link to a voice directory, another installation or a chat.
async function fileState(root,name) {
  let current = root;
  const parts = name.split('/');
  for (let i=0;i<parts.length;i++) {
    current = path.join(current,parts[i]);
    const s = await info(current);
    if (!s) return null;
    if (i===parts.length-1 && s.isFile()) return digest(current);
    if (!s.isDirectory() || i===parts.length-1) return 'foreign';
  }
}
async function indexAt(root) {
  const file = path.join(root,indexName), s = await info(file);
  if (!s) return null;
  if (!s.isFile()) throw Error('资源清单路径被其他文件占用');
  return validate(JSON.parse(await fs.readFile(file,'utf8')));
}
async function looksInstalled(root) {
  return (await info(path.join(root,'preview/manosaba.html')))?.isFile() &&
    (await info(path.join(root,'resource/rolecard/stage-card.html')))?.isFile();
}
async function openZip(filename, host, patch) {
  let yauzl;
  try {yauzl=createRequire(path.join(host,'package.json'))('yauzl');}
  catch {throw Error('酒馆的 Node 依赖尚未安装。请先在 '+host+' 运行 npm install --omit=dev。');}
  const zip = await new Promise((ok,fail)=>yauzl.open(filename,{lazyEntries:true,autoClose:false,strictFileNames:true},(e,z)=>e?fail(e):ok(z)));
  const entries = new Map();
  try {
    await new Promise((ok,fail)=>{
      zip.on('error',fail).once('end',ok).on('entry',entry=>{
        try {
          const name=entry.fileName, mode=(entry.externalFileAttributes>>>16)&0xf000;
          if (name!==indexName) member(name);
          if ((mode && mode!==0x8000) || entries.has(name)) throw Error('资源包包含重复或非常规文件 '+name);
          entries.set(name,entry);zip.readEntry();
        } catch(e) {fail(e);}
      });
      zip.readEntry();
    });
    const stream = name=>new Promise((ok,fail)=>zip.openReadStream(entries.get(name),(e,s)=>e?fail(e):ok(s)));
    const entry = entries.get(indexName);
    if (!entry || entry.uncompressedSize>16*1024*1024) throw Error('请选择含资源管理器的新版 ZIP');
    const blocks = [];
    for await(const b of await stream(indexName)) blocks.push(b);
    const record=Buffer.concat(blocks), data=JSON.parse(record), index=patch ? validatePatch(data) : validate(data);
    if (Object.keys(index.files).length+1!==entries.size || Object.keys(index.files).some(n=>!entries.has(n))) {
      throw Error('ZIP 条目与资源文件清单不一致');
    }
    return {zip,stream,index,record};
  } catch(e) {zip.close();throw e;}
}
async function stageFile(pack,name,work) {
  const dest=path.join(work,'new',name), hash=createHash('sha256');
  await fs.mkdir(path.dirname(dest),{recursive:true});
  const check=new Transform({transform(bytes,_,next){hash.update(bytes);next(null,bytes);}});
  await pipeline(await pack.stream(name),check,createWriteStream(dest,{flags:'wx'}));
  if (hash.digest('hex')!==pack.index.files[name]) throw Error('ZIP 文件校验失败 '+name);
}
function line(notes,name) {
  notes.count++;
  if(notes.examples.length<6) notes.examples.push(name);
}
async function prune(root,names) {
  const dirs=new Set();
  for(const name of names){
    let dir=path.dirname(name);
    while(dir!=='.'){dirs.add(dir);dir=path.dirname(dir);}
  }
  for(const dir of [...dirs].sort((a,b)=>b.length-a.length)){
    const absolute=path.join(root,dir);
    if (await fs.realpath(absolute).catch(()=>null)!==absolute) continue;
    try {await fs.rmdir(path.join(root,dir));}
    catch(e){if(!['ENOENT','ENOTEMPTY','EEXIST','ENOTDIR'].includes(e.code))throw e;}
  }
}
async function backup(root,name,batch) {
  const relative=path.posix.join('manosaba-backups',batch,name);
  if(await fileState(root,relative)!==null) throw Error('备份目标已占用 '+relative);
  const dest=path.join(root,relative);
  await fs.mkdir(path.dirname(dest),{recursive:true});
  await fs.rename(path.join(root,name),dest);
  console.log('改动的运行文件已备份到 '+relative);
}
async function apply(root,work,plan) {
  if(plan.format!==1 || !/^[0-9a-f-]{36}$/.test(plan.batch)) throw Error('更新记录损坏');
  for(const item of plan.put){
    const name=member(item.name), staged=path.join(work,'new',name), dest=path.join(root,name);
    if (!await info(staged)) continue; // A prior run already atomically published this file.
    const current=await fileState(root,name);
    if(current==='foreign') throw Error('请先移开占用此路径的目录或链接 '+name);
    if(current && (current!==item.before || item.backup)){
      if(materials.test(name)) {console.log('保留玩家素材 '+name);continue;}
      await backup(root,name,plan.batch);
    }
    await fs.mkdir(path.dirname(dest),{recursive:true});
    await fs.rename(staged,dest);
  }
  for(const [name,hash] of Object.entries(plan.drop)){
    member(name);
    if(await fileState(root,name)===hash) await fs.unlink(path.join(root,name));
  }
  await prune(root,Object.keys(plan.drop));
  const next=path.join(work,indexName);
  if(await info(next)) await fs.rename(next,path.join(root,indexName));
}
async function discardWork(work) {
  // Preserve the ownership marker until the directory is empty. Termux can
  // stop in the middle of cleanup just as it can stop while publishing a file.
  await fs.rm(path.join(work,'new'),{recursive:true,force:true});
  for(const name of [indexName,'plan.tmp','plan.json','owner']) {
    await fs.rm(path.join(work,name),{force:true});
  }
  await fs.rmdir(work);
}
async function recover(root) {
  const work=path.join(root,workName), s=await info(work);
  if(!s) return;
  if(s.isDirectory() && !(await fs.readdir(work)).length){await fs.rmdir(work);return;}
  if(!s.isDirectory() || await fs.readFile(path.join(work,'owner'),'utf8').catch(()=>'')!=='manosaba-assets/1'){
    throw Error('临时更新目录已被其他文件占用 '+work);
  }
  const plan=path.join(work,'plan.json');
  if(await info(plan)){
    console.log('完成上次中断的更新');
    await apply(root,work,JSON.parse(await fs.readFile(plan,'utf8')));
  }
  await discardWork(work);
}
async function install(root,host,archive,old,patch) {
  const pack=await openZip(archive,host,patch), work=path.join(root,workName);
  const keep={count:0,examples:[]};
  const plan={format:1,batch:randomUUID(),put:[],drop:{}};
  let created=false, published=false;
  try {
    if(patch && (old?.version!==pack.index.baseVersion || !old.files['preview/mobile-webp-runtime.mjs'] || !await looksInstalled(root)))
      throw Error('请先安装完整 WebP 2.19.0 资源包，再运行代码补丁。');
    await fs.mkdir(work);created=true;
    await fs.writeFile(path.join(work,'owner'),'manosaba-assets/1');
    const legacy=await looksInstalled(root);
    const known = (name,hash)=>old?.files[name]===hash ||
      (legacy && (pack.index.legacy?.[name]?.includes(hash) || old?.legacy?.[name]?.includes(hash)));
    for(const [name,hash] of Object.entries(pack.index.files)){
      const current=await fileState(root,name);
      if(current===hash) continue;
      const custom=current && !known(name,current);
      if(custom && materials.test(name)){line(keep,name);continue;}
      if(current==='foreign') throw Error('请先移开占用运行文件位置的目录或链接 '+name);
      await stageFile(pack,name,work);
      plan.put.push({name,before:current,backup:Boolean(custom)});
    }
    const earlier=patch ? [] : new Set([...Object.keys(old?.files||{}),...Object.keys(legacy ? pack.index.legacy || {} : {})]);
    for(const name of earlier){
      if(Object.hasOwn(pack.index.files,name)) continue;
      const current=await fileState(root,name);
      if(!current) continue;
      if(known(name,current)) plan.drop[name]=current;
      else line(keep,name);
    }
    const nextRecord=patch ? JSON.stringify({...old,files:{...old.files,...pack.index.files}}) : pack.record;
    await fs.writeFile(path.join(work,indexName),nextRecord);
    await fs.writeFile(path.join(work,'plan.tmp'),JSON.stringify(plan));
    await fs.rename(path.join(work,'plan.tmp'),path.join(work,'plan.json'));published=true;
    await apply(root,work,plan);
    await discardWork(work);
    console.log('资源目录 '+root+'。安装或更新 '+plan.put.length+' 个文件，退役 '+Object.keys(plan.drop).length+' 个文件。');
    if(keep.count) console.log('保留已有改动 '+keep.count+' 个文件，包括 '+keep.examples.join('、'));
  } catch(e){
    if(created && !published) await discardWork(work);
    throw e;
  } finally {pack.zip.close();}
}
async function clean(root,index) {
  if(!index) throw Error('此目录还没有资源清单。请用新版 ZIP 安装或升级一次后再清理。');
  const gone=[], kept={count:0,examples:[]};
  let bytes=0;
  for(const [name,hash] of Object.entries(index.files)){
    if(!materials.test(name)) continue;
    const current=await fileState(root,name);
    if(!current) continue;
    if(current!==hash){line(kept,name);continue;}
    const dest=path.join(root,name);
    bytes+=(await fs.stat(dest)).size;
    await fs.unlink(dest);gone.push(name);
  }
  await prune(root,gone);
  console.log('已清理 '+gone.length+' 个发行素材，释放 '+(bytes/2**20).toFixed(1)+' MiB。再次安装 ZIP 即可补回。');
  if(kept.count) console.log('保留已改动素材 '+kept.count+' 个，包括 '+kept.examples.join('、'));
}
async function withLock(root,run) {
  // flock follows the open description across fork and releases automatically
  // on Termux process death. Windows named pipes have the same crash lifetime.
  if(process.platform==='win32'){
    const name=createHash('sha256').update(root.toLowerCase()).digest('hex');
    const lock=createServer();
    await new Promise((ok,fail)=>lock.once('error',fail).listen('\\\\.\\pipe\\manosaba-assets-'+name,ok));
    try{return await run();}finally{await new Promise(resolve=>lock.close(resolve));}
  }
  const file=await fs.open(path.join(root,'.manosaba-assets.lock'),constants.O_CREAT|constants.O_RDWR|constants.O_NOFOLLOW,0o600);
  try {
    const lock=spawnSync('flock',['-n','3'],{stdio:['ignore','ignore','inherit',file.fd]});
    if(lock.error) throw lock.error;
    if(lock.status!==0) throw Error('另一项素材操作正在进行');
    return await run();
  } finally {await file.close();}
}
async function main() {
  const [command,...args]=process.argv.slice(2);
  const isUpdate=command==='install' || command==='patch';
  const archive=isUpdate && args.shift();
  let selected,start=true;
  while(args.length){
    const option=args.shift();
    if(option==='--root' && args[0]) selected=path.resolve(args.shift());
    else if(option==='--no-start') start=false;
    else throw Error('未知参数 '+option);
  }
  if(!['install','patch','clean'].includes(command) || (isUpdate && !archive)) {
    throw Error('用法：node mobile-assets.mjs install 资源包.zip / patch 代码补丁.zip / clean，可加 --root 目录 或 --no-start');
  }
  const home=homedir(),host=path.resolve(process.env.SILLYTAVERN_HOME||path.join(home,'SillyTavern'));
  const dedicated=path.join(home,'manosaba-pack');
  const scriptRoot=path.dirname(path.dirname(path.resolve(process.argv[1]||'-')));
  const target=selected || (command==='clean' && await info(path.join(scriptRoot,indexName)) ? scriptRoot :
    await info(path.join(dedicated,indexName)) ? dedicated : await looksInstalled(home) ? home : dedicated);
  await fs.mkdir(target,{recursive:true});
  if(!(await fs.lstat(target)).isDirectory()) throw Error('请使用资源目录的真实路径');
  const root=await fs.realpath(target), hostRoot=await fs.realpath(host).catch(()=>host);
  if(root===path.parse(root).root || root===hostRoot || root.startsWith(hostRoot+path.sep)) throw Error('请指定单独的资源目录');
  await withLock(root,async()=>{
    await recover(root);
    const old=await indexAt(root);
    if(command==='clean') return clean(root,old);
    if(!old && !await looksInstalled(root)){
      const other=(await fs.readdir(root)).filter(n=>n!=='.manosaba-assets.lock');
      if(other.length) throw Error('首次安装请选择空目录，或已有魔裁资源的目录');
    }
    await install(root,host,path.resolve(archive),old,command==='patch');
  });
  if(isUpdate && start){
    const env=command==='patch' ? {...process.env,MANOSABA_CODE_PATCH:'1'} : process.env;
    const result=spawnSync('bash',[path.join(root,'魔裁启动.sh')],{cwd:root,stdio:'inherit',env});
    if(result.error) throw result.error;
    process.exitCode=result.status??1;
  }
}
main().catch(error=>{console.error(error.message);process.exitCode=1;});
