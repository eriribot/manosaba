import {lstat, mkdir, mkdtemp, readFile, realpath, rename, rm, unlink, writeFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import path from 'node:path';
import {lukerRoutes} from './luker-worldbook.mjs';

async function exists(file) {
  return lstat(file).catch(err => {
    if (err.code !== 'ENOENT') throw err;
    return null;
  });
}

// Luker 可独立从 Git 更新服务。启动时对齐单账号的舞台文件，不改用户的扩展开关。
async function installFirstExtension(host, docs) {
  const users = host?.users;
  if (users?.accountsEnabled !== false || host.host.isReadOnly?.()) return;
  const handles = await users.listHandles();
  if (handles.length !== 1 || handles[0] !== 'default-user') return;
  const owner = await users.byHandle(handles[0]);
  if (owner && owner.handle !== handles[0]) return;
  // 部分版本在账号仓库就绪之前加载插件。仅允许在实际沙盒中已存在的账号安装。
  const folder = owner?.directories?.root || path.join(docs, handles[0]);
  if (!(await exists(folder))?.isDirectory()) return;
  const profile = await realpath(folder);
  if (!profile.startsWith(docs + path.sep)) return;
  const extensions = path.join(profile, 'extensions');
  if (!(await exists(extensions))?.isDirectory()) return;
  const target = path.join(extensions, 'manosaba-stage');
  const current = await exists(target);
  const {installExtension} = await import('./resource/rolecard/install-extension.mjs');
  if (!current) {
    // 写到完整后再交给酒馆，意外退出时不会留下只能加载一半的前端。
    const stage = await mkdtemp(path.join(profile, '.manosaba-install-'));
    try {
      await mkdir(path.join(stage, 'extensions'));
      const built = await installExtension(stage);
      if (!await exists(target)) await rename(built, target);
    } finally {
      await rm(stage, {recursive: true, force: true});
    }
    return;
  }
  // 老版通告不带修订号。只解析安装器生成的 JSON，不在后端执行浏览器模块。
  const manifest = path.join(target, 'manifest.json');
  if (!current.isDirectory() || !(await exists(manifest))?.isFile() || await exists(path.join(target,'.git'))) return;
  const pending = path.join(profile, '.manosaba-stage-upgrade');
  const marker = await exists(pending);
  const installed = JSON.parse(await readFile(manifest, 'utf8'));
  if (installed.display_name !== '魔裁百破 · 本地舞台') return;
  const notes = path.join(target, 'release-notes.mjs');
  const noteFile = await exists(notes);
  if (!marker && noteFile) {
    if (!noteFile.isFile()) return;
    const source = (await readFile(notes,'utf8')).trim();
    if (!source.startsWith('export default {') || !source.endsWith('};')) return;
    const meta = JSON.parse(source.slice('export default '.length,-1));
    const lock = JSON.parse(await readFile(new URL('./service-assets.json',import.meta.url),'utf8'));
    if (installed.version !== lock.version || !Array.isArray(meta.changelog)) return;
    if (meta.version===lock.version && meta.revision>=lock.revision) return;
  }
  if (marker) {
    if (!marker.isFile() || await readFile(pending,'utf8') !== 'manosaba-stage') return;
  } else await writeFile(pending,'manosaba-stage',{flag:'wx'});
  await installExtension(profile, {patchBackup: true, preserveExtra: true});
  await unlink(pending);
}

export async function prepareLuker(router, host, legacy) {
  // Android 用 _server-plugins 别名加载模块。先解析到真实插件目录，再匹配宿主的账号根目录。
  const root = await realpath(new URL('.', import.meta.url));
  const docs = path.resolve(root, '../..');
  const android = !legacy && path.basename(docs) === 'luker-data';
  if (!legacy) {
    if (host.host.capabilities?.isMobileRuntime !== true || path.basename(path.dirname(root)) !== 'plugins') return null;
    if (android) {
      if (!host.host.dataRoot || await realpath(host.host.dataRoot) !== docs) return null;
    } else if (path.basename(docs) !== 'Documents') return null;
  }
  const media = path.join(docs, 'ManosabaMedia');
  // 旧安卓安装可能已把画质包和语音放在程序目录或自选位置。优先沿用，不移动也不重下。
  const configFile=path.join(root,'media-config.json');
  const config=android && await exists(configFile) ? JSON.parse(await readFile(configFile,'utf8')) : {};
  if (!config?.mediaHome?.trim()) process.env.MANOSABA_MEDIA_HOME ??= path.join(media, 'resources');
  process.env.MANOSABA_DOWNLOAD_DIR ??= path.join(media, 'downloads');
  // Android 的语音默认和实际资源目录同级。resolveVoicesRoot 也会保留单独指定的语音路径。
  if (!android) process.env.MANOSABA_VOICE_DIR ??= path.join(media, 'voices');
  const requireHost = createRequire(path.join(root, 'luker', 'package.json'));
  requireHost.resolve('yauzl');
  await installFirstExtension(host, docs).catch(err => {
    console.warn('[manosaba] 未能补装 Luker 账号前端，保留原账号，请检查后重试。', err.message);
  });
  return {router: lukerRoutes(router, host), requireHost, android};
}
