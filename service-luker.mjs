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

// iOS 没有可供玩家运行的 node 命令。只为已确定的单账号补装，已有前端由更新按钮维护。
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
  // r3 等旧版没有更新按钮。先确认归属，升级中断后下次重试，其他目录原样保留。
  const manifest = path.join(target, 'manifest.json');
  if (!current.isDirectory() || !(await exists(manifest))?.isFile()) return;
  const pending = path.join(profile, '.manosaba-stage-upgrade');
  const marker = await exists(pending);
  if (!marker && await exists(path.join(target, 'release-notes.mjs'))) return;
  if (JSON.parse(await readFile(manifest, 'utf8')).display_name !== '魔裁百破 · 本地舞台') return;
  if (marker) {
    if (!marker.isFile() || await readFile(pending,'utf8') !== 'manosaba-stage') return;
  } else await writeFile(pending,'manosaba-stage',{flag:'wx'});
  await installExtension(profile, {patchBackup: true});
  await unlink(pending);
}

export async function prepareLuker(router, host, legacy) {
  const root = await realpath(new URL('.', import.meta.url));
  const docs = path.resolve(root, '../..');
  // 浏览器在 iPad 上并不能证明服务跑在 iOS。Luker 还可以运行在普通桌面环境。
  if (!legacy && (host.host.capabilities?.isMobileRuntime !== true ||
      path.basename(docs) !== 'Documents' || path.basename(path.dirname(root)) !== 'plugins')) return null;
  const media = path.join(docs, 'ManosabaMedia');
  process.env.MANOSABA_MEDIA_HOME ??= path.join(media, 'resources');
  process.env.MANOSABA_DOWNLOAD_DIR ??= path.join(media, 'downloads');
  process.env.MANOSABA_VOICE_DIR ??= path.join(media, 'voices');
  const requireHost = createRequire(path.join(root, 'luker', 'package.json'));
  requireHost.resolve('yauzl');
  await installFirstExtension(host, docs).catch(err => {
    console.warn('[manosaba] 未能补装 Luker 账号前端，保留原账号，请检查后重试。', err.message);
  });
  return {router: lukerRoutes(router, host), requireHost};
}
