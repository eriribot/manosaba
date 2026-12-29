// Administrator-side installer. Does not launch, stop or restart a process.
import {createWriteStream} from 'node:fs';
import {link, mkdir, readFile, realpath, unlink, writeFile} from 'node:fs/promises';
import {createHash, randomUUID} from 'node:crypto';
import {createRequire} from 'node:module';
import {execFileSync} from 'node:child_process';
import {parseArgs} from 'node:util';
import {Transform} from 'node:stream';
import {pipeline} from 'node:stream/promises';
import path from 'node:path';
import {installServer} from './resource/rolecard/install-server.mjs';
import {root, lock, marker, entry, fileState, fileDigest, inspectMedia, decodeInventory} from './service-media.mjs';

async function openPack(file, requireHost) {
  const stat = await entry(file);
  const candidate = stat?.isFile() && lock.packages.find(p => p.bytes === stat.size);
  if (!candidate || await fileDigest(file) !== candidate.sha256) {
    throw Error('这个资源包未通过版本和 SHA-256 核对。请使用本版配套资源。');
  }
  const yauzl = requireHost('yauzl');
  const zip = await new Promise((ok, fail) => yauzl.open(file,
    {lazyEntries:true,autoClose:false,strictFileNames:true}, (e, z) => e ? fail(e) : ok(z)));
  try {
    const entries = new Map();
    await new Promise((ok, fail) => {
      zip.once('end', ok).once('error', fail).on('entry', item => {
        const mode = (item.externalFileAttributes >>> 16) & 0xf000;
        if (entries.has(item.fileName) || (mode && mode !== 0x8000) || item.uncompressedSize > 256 * 1024**2) {
          fail(Error('不支持的 ZIP 条目。'));
          return;
        }
        entries.set(item.fileName, item);
        zip.readEntry();
      });
      zip.readEntry();
    });
    const open = name => new Promise((ok, fail) =>
      zip.openReadStream(entries.get(name), (e, data) => e ? fail(e) : ok(data)));
    const index = entries.get(candidate.index);
    if (!index || index.uncompressedSize > 16 * 1024**2) throw Error('缺少资源清单。');
    const chunks = [];
    for await (const block of await open(candidate.index)) chunks.push(block);
    const raw = Buffer.concat(chunks);
    const {files, release} = decodeInventory(raw);
    if (candidate !== release || [...files.keys()].some(n => !entries.has(n))) throw Error('包内文件与资源清单不一致。');
    return {files, raw, release, open, close:() => zip.close()};
  } catch (err) {
    zip.close();
    throw err;
  }
}

// A complete file becomes visible only after its digest is verified. link() is
// exclusive: a file created by the user during extraction is never replaced.
async function extract(pack, name, sha) {
  const dest = path.join(root, name);
  await mkdir(path.dirname(dest), {recursive:true});
  if (await fileState(name)) throw Error('安装时目标发生变化 ' + name);
  const temp = dest + '.tmp-' + randomUUID();
  try {
    const hash = createHash('sha256');
    const tap = new Transform({transform(chunk, _, done) { hash.update(chunk); done(null,chunk); }});
    await pipeline(await pack.open(name), tap, createWriteStream(temp, {flags:'wx'}));
    if (hash.digest('hex') !== sha) throw Error('解压校验失败 ' + name);
    await link(temp, dest);
  } finally {
    await unlink(temp).catch(e => { if (e.code !== 'ENOENT') throw e; });
  }
}

async function prepare(pack, apply) {
  const name = path.join(root, marker), state = await entry(name);
  if (state && (!state.isFile() || state.size !== pack.raw.length || !(await readFile(name)).equals(pack.raw))) {
    throw Error('本目录已经使用另一套资源，请给新版本单独建立空目录。');
  }
  const pending = [], dirs = new Set();
  for (const [file, sha] of pack.files) {
    const present = await fileState(file, dirs);
    if (!present) pending.push([file,sha]);
    else if (await fileDigest(present) !== sha) throw Error('已保留本地改动，请换一个空目录安装 ' + file);
  }
  console.log('配套资源', pack.release.name, '共', pack.files.size, '待补充', pending.length);
  if (!apply) return;
  for (const [i, [file, sha]] of pending.entries()) {
    await extract(pack, file, sha);
    if ((i+1)%500 === 0) console.log('已验证写入', i+1, '/', pending.length);
  }
  if (!state) {
    const tmp = name + '.tmp-' + randomUUID();
    await writeFile(tmp, pack.raw, {flag:'wx'});
    try { await link(tmp, name); } finally { await unlink(tmp); }
  }
}

async function run() {
  const {values:a} = parseArgs({options:{host:{type:'string'},profile:{type:'string'},assets:{type:'string'},
    apply:{type:'boolean'},verify:{type:'boolean'},help:{type:'boolean'}}});
  if (a.help || !process.argv.slice(2).length) {
    console.log('在解压后的程序目录使用 node install.mjs --host 酒馆目录 --assets 资源ZIP [--profile 已有账号目录] [--apply]');
    console.log('默认只检查。加 --apply 会写入发行资源、启用酒馆服务插件并安装前端。原配置首次改动前备份，不会重启服务。');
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
  if (!a.host || !a.assets) throw Error('请指定 --host 和 --assets，或先用 --help 查看说明。');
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
  const pack = await openPack(path.resolve(a.assets), requireHost);
  try { await prepare(pack, a.apply); } finally { pack.close(); }
  if (!a.apply) {
    console.log('检查通过，未写入。加 --apply 后启用 enableServerPlugins 并安装当前账号的前端。');
    return;
  }
  if (!(await inspectMedia()).ready) throw Error('资源就绪检查失败。');
  await installServer(host, {distribution:true});
  await mkdir(path.join(profile,'extensions'), {recursive:true});
  execFileSync(process.execPath,[path.join(root,'resource/rolecard/install-extension.mjs'),profile],
    {cwd:root, windowsHide:true, stdio:'inherit',env:{...process.env,MANOSABA_CODE_PATCH:'1'}});
  console.log('已安装。请自行在方便时重启酒馆，登录后访问 /api/plugins/manosaba/setup 确认 ready 为 true。');
}
run().catch(err=>{console.error(err.message);process.exitCode=1;});
