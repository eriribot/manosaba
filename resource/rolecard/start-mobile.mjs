import { spawn, execFileSync } from 'node:child_process';
import { constants } from 'node:fs';
import { access, copyFile, mkdir, open, readFile, readdir, realpath, rename, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { once } from 'node:events';
import { setTimeout as delay } from 'node:timers/promises';
import { installServer } from './install-server.mjs';
import { voiceRuntimeVersion } from '../../preview/voice-server.mjs';
import { installedRevision } from './tavern-server/revision.mjs';

const root = fileURLToPath(new URL('../../',import.meta.url));
const home = homedir();
const revision = await installedRevision(root);
const args = process.argv.slice(2);
if (args.some(arg => arg !== '--stage')) throw new Error('用法：bash 魔裁启动.sh [--stage]');
const {host,config,changed} = await installServer(process.env.SILLYTAVERN_HOME || path.join(home,'SillyTavern'));
const data = path.resolve(host,process.env.SILLYTAVERN_DATAROOT || config.dataRoot || 'data');
let profile = process.env.MANOSABA_PROFILE;
if (!profile && String(process.env.SILLYTAVERN_ENABLEUSERACCOUNTS ?? config.enableUserAccounts) === 'true') {
  const accounts = [];
  for (const entry of await readdir(data,{withFileTypes:true}).catch(error => { if (error.code !== 'ENOENT') throw error; return []; })) {
    if (entry.isDirectory() && await access(path.join(data,entry.name,'settings.json')).then(()=>true,()=>false)) accounts.push(entry.name);
  }
  if (accounts.length > 1) throw new Error('此酒馆有多个账号，请将 MANOSABA_PROFILE 设为要安装角色卡的用户数据目录。');
  profile = accounts[0];
}
profile = path.resolve(data,profile || 'default-user');
await mkdir(path.join(profile,'extensions'),{recursive:true});
execFileSync(process.execPath,[fileURLToPath(new URL('./install-extension.mjs',import.meta.url)),profile],{stdio:'inherit'});
if (process.env.MANOSABA_CODE_PATCH !== '1') {
  await mkdir(path.join(profile,'characters'),{recursive:true});
  await copyFile(fileURLToPath(new URL('./魔裁百破.png',import.meta.url)),path.join(profile,'characters','魔裁百破.png'),constants.COPYFILE_EXCL)
    .catch(error => { if (error.code !== 'EEXIST') throw error; });
}

const ssl = String(process.env.SILLYTAVERN_SSL_ENABLED ?? config.ssl?.enabled) === 'true';
const ipv6 = String(process.env.SILLYTAVERN_PROTOCOL_IPV4 ?? config.protocol?.ipv4) === 'false';
const origin = new URL((ssl?'https':'http')+'://'+(ipv6?'[::1]':'127.0.0.1')+':'+(process.env.SILLYTAVERN_PORT || config.port || 8000));
async function health() {
  let response;
  try {
    response = await fetch(new URL('/api/plugins/manosaba/status',origin),{redirect:'manual',headers:{Connection:'close'},signal:AbortSignal.timeout(2000)});
  } catch (error) {
    if (error.cause?.code === 'ECONNREFUSED') return 'off';
    if (error.name === 'TimeoutError') return 'starting';
    throw error;
  }
  if (response.status === 403) throw new Error('酒馆拒绝了本机健康检查（HTTP 403），请核对当前酒馆的访问设置。');
  if (response.status === 401 || (response.status >= 300 && response.status < 400 &&
      /\/login(?:[/?#]|$)/.test(response.headers.get('location') || ''))) return 'auth';
  if (response.status === 404) {
    const hostCheck = await fetch(new URL('/csrf-token',origin),{redirect:'manual',signal:AbortSignal.timeout(2000)});
    const hostReply = hostCheck.ok && await hostCheck.json().catch(()=>null);
    return typeof hostReply?.token === 'string' ? 'missing' : 'other';
  }
  if (response.status >= 500) return 'starting';
  const service = response.ok && await response.json().catch(()=>null);
  if (service?.version !== 1 || service.storage !== 'chat') return 'other';
  return response.headers.get('X-Manosaba-Revision') === revision ? 'ready' : 'outdated';
}

const pidFile = path.join(home,'st.pid');
const runningPid = async () => Number(await readFile(pidFile,'utf8').catch(()=>''));
async function owns(pid,cwd=host,script='server.js') {
  if (!Number.isSafeInteger(pid) || pid < 2) return false;
  try {
    const proc = '/proc/'+pid;
    const argv = (await readFile(proc+'/cmdline','utf8')).split('\0').filter(Boolean);
    return argv.length === 2 && path.basename(argv[0]) === 'node' && await realpath(proc+'/cwd') === path.resolve(cwd) &&
      path.resolve(cwd,argv[1]) === path.join(cwd,script);
  } catch { return false; }
}
async function stop(pid,cwd,script) {
  if (!await owns(pid,cwd,script)) throw new Error('旧服务不属于此启动器，请关闭它后重新启动。');
  process.kill(pid,'SIGTERM');
  const end = Date.now()+15000;
  while (await owns(pid,cwd,script) && Date.now()<end) await delay(200);
  if (await owns(pid,cwd,script)) throw new Error('服务仍在退出，稍后再次启动即可。');
}
async function start(script,cwd,logName,pidPath,env = process.env) {
  const log = await open(path.join(home,logName),'a',0o600);
  try {
    const child = spawn(process.execPath,[script],{cwd,env,stdio:['ignore',log.fd,log.fd],detached:true});
    await once(child,'spawn');
    child.unref();
    await writeFile(pidPath+'.tmp',String(child.pid)+'\n',{mode:0o600});
    await rename(pidPath+'.tmp',pidPath);
    return child.pid;
  } finally { await log.close(); }
}

let state = await health();
let pid = await runningPid();
const revisionFile = path.join(host,'.manosaba-server-revision');
const previous = await readFile(revisionFile,'utf8').catch(error => { if (error.code !== 'ENOENT') throw error; return ''; });
if (state === 'missing' || state === 'outdated' || (state === 'auth' && (changed || previous !== revision))) {
  if (!await owns(pid)) {
    // A standard foreground start has no st.pid. Only a single matching install can be restarted.
    const matches = [];
    for (const name of await readdir('/proc')) {
      if (/^\d+$/.test(name) && await owns(Number(name))) matches.push(Number(name));
    }
    if (matches.length !== 1) throw new Error('当前端口上的服务无法归属到此酒馆。请关闭旧酒馆后再运行本启动器。');
    [pid] = matches;
  }
  console.log('正在重启此酒馆以加载舞台插件…');
  await stop(pid,host,'server.js');
  state = 'off';
}
if (state === 'off' && !await owns(pid)) {
  pid = await start('server.js',host,'st.log',pidFile,{...process.env,SILLYTAVERN_ENABLESERVERPLUGINS:'true'});
}
const deadline = Date.now()+90000;
while (['off','starting'].includes(state) && Date.now()<deadline) {
  await delay(600);
  state = await health();
  if (state === 'off' && !await owns(pid)) throw new Error('酒馆启动后退出，请查看 ~/st.log。');
}
if (state !== 'ready' && state !== 'auth') throw new Error('酒馆舞台接口尚未就绪（'+state+'），请查看 ~/st.log。');
if (previous !== revision) {
  await writeFile(revisionFile+'.tmp',revision,{mode:0o600});
  await rename(revisionFile+'.tmp',revisionFile);
}
console.log(state === 'ready' ? '舞台存档接口已就绪。' : '酒馆已要求登录，请用浏览器登录后进卡验证舞台。',origin.href);

if (args.includes('--stage')) {
  const url = 'http://127.0.0.1:'+(process.env.PORT || 8081)+'/preview/manosaba.html';
  async function preview() {
    try {
      const response = await fetch(url,{headers:{Connection:'close'},signal:AbortSignal.timeout(2000)});
      if (!response.ok || !(await response.text()).includes('id="stage"')) return 'other';
      return response.headers.get('X-Manosaba-Voice-Version') === voiceRuntimeVersion ? 'ready' : 'outdated';
    } catch (error) { if (error.cause?.code === 'ECONNREFUSED') return 'off'; throw error; }
  }
  let status = await preview();
  if (status === 'outdated') {
    const stagePid = Number(await readFile(path.join(home,'stage.pid'),'utf8').catch(()=>''));
    await stop(stagePid,root,'preview/serve.mjs');
    status = 'off';
  }
  if (status === 'off') {
    await start('preview/serve.mjs',root,'serve.log',path.join(home,'stage.pid'));
    for (let i=0; i<30 && status==='off'; i++) { await delay(300); status=await preview(); }
  }
  if (status !== 'ready') throw new Error('独立舞台未就绪，请查看 ~/serve.log。');
  console.log('独立舞台已就绪。',url);
}
