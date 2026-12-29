// 在酒馆所在主机执行：node install.mjs --host <SillyTavern目录>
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
    apply:{type:'boolean'},'dry-run':{type:'boolean'},verify:{type:'boolean'},help:{type:'boolean'}}});
  if (a.help || !process.argv.slice(2).length) {
    console.log('用法：node install.mjs --host 酒馆目录 [--assets 资源ZIP] [--profile 账号数据目录]');
    console.log('直接安装服务插件和当前账号的前端扩展（--apply 为兼容保留参数，效果相同；--dry-run 只检查不写入）。');
    console.log('单独核对本目录全部素材：node install.mjs --verify');
    return;
  }
  if (a.verify) {
    const state = await inspectMedia({verify:true});
    if (!state.ready) throw Error('资源未就绪 ' + state.code);
    console.log('资源核对通过',state.media,state.count);
    return;
  }
  if (!a.host) throw Error('请指定 --host 酒馆目录，或用 --help 查看说明。');
  const host = await realpath(a.host);
  const plugin = path.join(host,'plugins','manosaba');
  if (root === host || !(await entry(path.join(host,'src','plugin-loader.js')))?.isFile()) throw Error('酒馆目录不正确。');
  if (!(await import('node:sqlite')).DatabaseSync) throw Error('Node 需要内置 SQLite。');
  const pkg = path.join(host,'package.json'), requireHost = createRequire(pkg);
  const ver = JSON.parse(await readFile(pkg,'utf8')).version;
  const [major,minor,patch] = String(ver).split('.').map(Number);
  if (!(major>1 || major===1 && (minor>19 || minor===19 && patch>=1))) throw Error('需要 SillyTavern 1.19.1 或更高。');
  const yaml = requireHost('yaml'), configFile = path.join(host,'config.yaml');
  const config = yaml.parse(await readFile(await entry(configFile) ? configFile : path.join(host,'default/config.yaml'),'utf8'));
  const data = path.resolve(host,process.env.SILLYTAVERN_DATAROOT || config.dataRoot || 'data');
  const profile = a.profile ? await realpath(a.profile) : path.join(data,'default-user');
  if (a.profile && !(await entry(path.join(profile,'settings.json')))?.isFile()) throw Error('请指定已有账号的数据目录。');
  console.log('酒馆',ver, '服务位置',plugin, '账号',profile);
  const apply = !a['dry-run'];
  if (a.assets) await installMedia(path.resolve(a.assets),requireHost,apply,p=>{
    if (p.phase==='extract' && (p.done%500===0 || p.done===p.total)) console.log('资源安装',p.done,'/',p.total);
  });
  if (!apply) {
    console.log('检查完成（dry-run 未写入）。');
    return;
  }
  await installServer(host, {distribution:true});
  await mkdir(path.join(profile,'extensions'), {recursive:true});
  execFileSync(process.execPath,[path.join(root,'resource/rolecard/install-extension.mjs'),profile],
    {cwd:root, windowsHide:true, stdio:'inherit',env:{...process.env,MANOSABA_CODE_PATCH:'1'}});
  console.log('已安装服务和账号扩展。重启酒馆后进入角色卡即可使用；素材可在卡内「安装与资源」继续导入。');
}
run().catch(err=>{console.error(err.message);process.exitCode=1;});
