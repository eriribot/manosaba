// Run once on the SillyTavern host. Never close or restart a process.
import {mkdir, readFile, realpath} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {execFileSync} from 'node:child_process';
import {parseArgs} from 'node:util';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
import {installServer} from './resource/rolecard/install-server.mjs';
import {entry, inspectMedia} from './service-media.mjs';
import {installMedia} from './service-transfer.mjs';

const root = await realpath(fileURLToPath(new URL('.',import.meta.url)));

async function run() {
  const {values:a} = parseArgs({options:{host:{type:'string'},profile:{type:'string'},assets:{type:'string'},
    apply:{type:'boolean'},verify:{type:'boolean'},help:{type:'boolean'}}});
  if (a.help || !process.argv.slice(2).length) {
    console.log('在解压后的程序目录使用 node install.mjs --host 酒馆目录 [--assets 纯资源ZIP] [--profile 已有账号目录] [--apply]');
    console.log('默认只检查。加 --apply 会启用酒馆服务插件并安装前端，资源可稍后在卡内安装。原配置首次改动前备份，不会重启服务。');
    console.log('单独核对本目录全部素材可执行 node install.mjs --verify');
    return;
  }
  if (a.verify) {
    if (a.apply || a.assets || a.host || a.profile) throw Error('请单独使用 --verify。');
    const state = await inspectMedia({verify:true});
    if (!state.ready) throw Error('资源未就绪 ' + state.code);
    console.log('资源核对通过',state.media,state.count);
    return;
  }
  if (!a.host) throw Error('请指定 --host，或先用 --help 查看说明。');
  const host = await realpath(a.host);
  const plugin = path.join(host,'plugins','manosaba');
  if (root === host || !(await entry(path.join(host,'src','plugin-loader.js')))?.isFile()) throw Error('酒馆目录不正确。');
  if ((await entry(plugin)) && await realpath(plugin).catch(()=>null) !== root) {
    throw Error('已安装另一套魔裁服务，已保留原插件。请使用独立的测试酒馆。');
  }
  if (!(await import('node:sqlite')).DatabaseSync) throw Error('Node 需要内置 SQLite。');
  const pkg = path.join(host,'package.json'), requireHost = createRequire(pkg);
  const ver = JSON.parse(await readFile(pkg,'utf8')).version;
  const [major,minor,patch] = String(ver).split('.').map(Number);
  if (!(major>1 || major===1 && (minor>19 || minor===19 && patch>=1))) throw Error('需要 SillyTavern 1.19.1 或更高。');
  const yaml = requireHost('yaml'), configFile = path.join(host,'config.yaml');
  const config = yaml.parse(await readFile(await entry(configFile) ? configFile : path.join(host,'default/config.yaml'),'utf8'));
  const accounts = String(process.env.SILLYTAVERN_ENABLEUSERACCOUNTS ?? config.enableUserAccounts) === 'true';
  if (accounts && !a.profile) throw Error('多账号酒馆请用 --profile 指定自己的账号目录。');
  const data = path.resolve(host,process.env.SILLYTAVERN_DATAROOT || config.dataRoot || 'data');
  const profile = a.profile ? await realpath(a.profile) : path.join(data,'default-user');
  if (a.profile && !(await entry(path.join(profile,'settings.json')))?.isFile()) throw Error('请指定已有账号的数据目录。');
  const ui = path.join(profile,'extensions','manosaba-stage');
  if (await entry(ui)) {
    const current = await readFile(path.join(ui,'manifest.json'),'utf8').then(JSON.parse).catch(()=>null);
    const ours = JSON.parse(await readFile(path.join(root,'resource/rolecard/tavern-extension/manifest.json'),'utf8'));
    if ((await entry(ui)).isSymbolicLink() || !current || current.display_name !== ours.display_name ||
        current.version !== ours.version || await entry(path.join(ui,'.git'))) {
      throw Error('该账号已有其他版本或 Git 管理的舞台扩展，已保留原目录。请先在独立账号测试。');
    }
  }
  console.log('酒馆',ver, '服务位置',plugin, '账号',profile);
  if (a.assets) await installMedia(path.resolve(a.assets),requireHost,a.apply,p=>{
    if (p.phase==='extract' && (p.done%500===0 || p.done===p.total)) console.log('资源核对',p.done,'/',p.total);
  });
  if (!a.apply) {
    console.log('检查通过，未写入。加 --apply 后启用 enableServerPlugins 并安装当前账号的前端。');
    return;
  }
  await installServer(host, {distribution:true});
  await mkdir(path.join(profile,'extensions'), {recursive:true});
  execFileSync(process.execPath,[path.join(root,'resource/rolecard/install-extension.mjs'),profile],
    {cwd:root, windowsHide:true, stdio:'inherit',env:{...process.env,MANOSABA_CODE_PATCH:'1'}});
  console.log('已安装服务和账号扩展。请在方便时重启酒馆，登录后进入角色卡检查资源。');
}
run().catch(err=>{console.error(err.message);process.exitCode=1;});
