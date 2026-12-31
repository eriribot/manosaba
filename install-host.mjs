// 由本机管理员在酒馆目录执行。服务使用独立的程序目录，避免账号移除 Git 扩展时连带停服。
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {lstat,mkdir,readFile,realpath,writeFile} from 'node:fs/promises';
import {homedir} from 'node:os';
import {dirname,join} from 'node:path';
import {fileURLToPath} from 'node:url';

const digest=b=>createHash('sha256').update(b).digest('hex');
const exists=p=>lstat(p).catch(e=>{if(e.code!=='ENOENT')throw e;return null;});
const pin='633eb37197ba3b0426126760aa9b59748a5e3f25b73716d138fe27471e888657';
async function install() {
  const host=await realpath(process.cwd());
  const source=await realpath(dirname(fileURLToPath(import.meta.url)));
  const profile=dirname(dirname(source));
  if(dirname(profile)!==join(host,'data') || join(profile,'extensions','manosaba')!==source ||
      !(await exists(join(profile,'settings.json')))?.isFile() || !(await exists(join(host,'src/plugin-loader.js')))?.isFile()) {
    throw Error('请在安装此扩展的 SillyTavern 目录中执行。');
  }
  const raw=await readFile(join(source,'install-set.json'));
  if(digest(raw)!==pin)throw Error('安装清单与本次 Git 扩展不一致。');
  const {version,revision,server}=JSON.parse(raw);
  const target=join(await realpath(homedir()),'Manosaba-v'+version+'-r'+revision);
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
  for(const extra of [['--dry-run'],[]]) {
    execFileSync(process.execPath,[...args,...extra],{cwd:target,stdio:'inherit',windowsHide:true});
  }
}
install().catch(error=>{console.error(error.message);process.exitCode=1;});
