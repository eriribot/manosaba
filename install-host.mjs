// 由服主在酒馆根目录执行。独立保存服务，避免移除账号的 Git 扩展时连带停服。
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {lstat,mkdir,readFile,realpath,stat,writeFile} from 'node:fs/promises';
import {homedir} from 'node:os';
import {dirname,join} from 'node:path';
import {fileURLToPath} from 'node:url';

const digest=b=>createHash('sha256').update(b).digest('hex');
const exists=p=>lstat(p).catch(e=>{if(e.code!=='ENOENT')throw e;return null;});
const pin='9bb35e17a0a8bcf376b6de087252daf14bf667ba811687a038eed533055f0d28';
async function install() {
  const [mode,...extraArgs]=process.argv.slice(2);
  if(extraArgs.length || ![undefined,'--linux','--docker'].includes(mode))throw Error('请使用安装面板中完整的命令。');
  const host=await realpath(process.cwd());
  const source=await realpath(dirname(fileURLToPath(import.meta.url)));
  const profile=dirname(dirname(source));
  const data=await realpath(join(host,'data')).catch(()=>null);
  if(dirname(profile)!==data || join(profile,'extensions','manosaba')!==source ||
      !(await exists(join(profile,'settings.json')))?.isFile() || !(await exists(join(host,'src/plugin-loader.js')))?.isFile()) {
    throw Error('请在安装此扩展的 SillyTavern 目录中执行。');
  }
  // docker exec 可能以 root 进入，而酒馆经 PUID/PGID 降权运行。跟随酒馆创建的扩展目录属主写入。
  if(mode && process.getuid?.()===0) {
    const {uid,gid}=await stat(source);
    if(uid!==0) {
      process.setgroups([]);process.setgid(gid);process.setuid(uid);
    }
  }
  if(mode && !(await import('node:sqlite').catch(()=>null))?.DatabaseSync)
    throw Error('当前 Node.js 缺少内置 SQLite，请在酒馆或容器中使用 Node.js 24 后重试。');
  const raw=await readFile(join(source,'install-set.json'));
  if(digest(raw)!==pin)throw Error('安装清单与本次 Git 扩展不一致。');
  const {version,revision,server}=JSON.parse(raw);
  // 云主机可能没有可写的 HOME。容器的 data、plugins 和 config 由酒馆的官方配置持久化。
  const parent=mode ? join(data,'_manosaba') : await realpath(homedir());
  if(mode && await exists(parent) && await realpath(parent)!==parent)throw Error('酒馆的程序目录指向其他位置，未写入。');
  const target=join(parent,'Manosaba-v'+version+'-r'+revision);
  const plugin=join(host,'plugins/manosaba');
  const existing=await exists(plugin);
  if(existing && (!existing.isSymbolicLink() || await realpath(plugin)!==target))throw Error('已有其他服务插件目录，未覆盖。');
  const current=await exists(target);
  if(current && (!current.isDirectory() || await realpath(target)!==target))throw Error('程序目标不是独立目录。');
  const stage=join(profile,'extensions/manosaba-stage');
  if(!existing && await exists(stage))throw Error('已有舞台扩展，请先核对当前服务状态。');
  const files=new Map();
  for(const [name,size,sha] of server) {
    if(name.split('/').some(s=>!/^[-\w.@]+$/.test(s) || s==='.' || s==='..') || files.has(name))throw Error('无效安装清单。');
    const src=join(source,name);
    if(await realpath(src)!==src)throw Error('Git 文件指向其他位置。');
    const bytes=await readFile(src);
    if(bytes.length!==size || digest(bytes)!==sha)throw Error('Git 文件校验失败 '+name);
    files.set(name,bytes);
  }
  if(!files.has('install.mjs') || !files.has('index.mjs'))throw Error('缺少服务入口。');
  if(mode)await mkdir(parent,{recursive:true});
  if(!current)await mkdir(target);
  for(const [name,bytes] of files) {
    const dest=join(target,name);
    const parents=name.split('/').slice(0,-1);
    let parent=target;
    for(const part of parents) {
      parent=join(parent,part);
      if(!await exists(parent))await mkdir(parent);
      if(await realpath(parent)!==parent)throw Error('目标文件夹指向其他位置。');
    }
    if(!await exists(dest))await writeFile(dest,bytes,{flag:'wx'});
    if(await realpath(dest)!==dest || !bytes.equals(await readFile(dest)))throw Error('程序目录存在不同的文件，已保留原件。');
  }
  const args=[join(target,'install.mjs'),'--host',host,'--profile',profile];
  if(mode==='--docker' && !process.env.MANOSABA_MEDIA_HOME && !await exists(join(target,'media-config.json')))
    args.push('--media-home',join(parent,'resources'));
  for(const extra of [['--dry-run'],[]]) {
    execFileSync(process.execPath,[...args,...extra],{cwd:target,stdio:'inherit',windowsHide:true});
  }
}
install().catch(error=>{console.error(error.message);process.exitCode=1;});
