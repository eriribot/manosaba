// 在酒馆所在主机执行：node install.mjs --host <SillyTavern目录>
import {mkdir, readFile, realpath, rm, lstat} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {execFileSync} from 'node:child_process';
import {parseArgs} from 'node:util';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
import {installServer} from './resource/rolecard/install-server.mjs';
import {
  entry, inspectMedia, inspectVoices, storageSummary, pruneMedia, writeMediaConfig, readMediaConfig,
  resolveLibrary, getEdition,
} from './service-media.mjs';
import {installMedia} from './service-transfer.mjs';

const root = await realpath(fileURLToPath(new URL('.', import.meta.url)));

function fmtGB(bytes) {
  if (bytes == null) return '未知';
  if (bytes >= 1e9) return (bytes / 1e9).toFixed(2) + ' GB';
  if (bytes >= 1e6) return (bytes / 1e6).toFixed(1) + ' MB';
  return bytes + ' B';
}

async function run() {
  const {values: a} = parseArgs({options: {
    host: {type: 'string'},
    profile: {type: 'string'},
    assets: {type: 'string'},
    edition: {type: 'string'},
    'media-home': {type: 'string'},
    'voice-dir': {type: 'string'},
    apply: {type: 'boolean'},
    'dry-run': {type: 'boolean'},
    verify: {type: 'boolean'},
    status: {type: 'boolean'},
    prune: {type: 'boolean'},
    'delete-downloads': {type: 'boolean'},
    'clean-voices': {type: 'boolean'},
    uninstall: {type: 'boolean'},
    'purge-media': {type: 'boolean'},
    help: {type: 'boolean'},
  }});

  if (a.help || !process.argv.slice(2).length) {
    console.log('用法：');
    console.log('  安装/更新：node install.mjs --host 酒馆目录 [--media-home D:\\ManosabaMedia] [--voice-dir 语音目录] [--assets 资源ZIP] [--profile 账号目录]');
    console.log('  校验素材：node install.mjs --verify [--edition 720|full]');
    console.log('  查看空间：node install.mjs --status');
    console.log('  清理残留：node install.mjs --prune [--delete-downloads] [--dry-run]');
    console.log('  清理语音：node install.mjs --clean-voices [--dry-run]');
    console.log('  卸载插件：node install.mjs --uninstall --host 酒馆目录 [--purge-media] [--dry-run]（默认保留聊天与 saves.sqlite3）');
    return;
  }

  if (a['media-home'] || a['voice-dir']) {
    if (a['dry-run']) {
      console.log('dry-run 预览路径配置：', {mediaHome: a['media-home'], voiceDir: a['voice-dir']});
    } else {
      const cfg = await writeMediaConfig({mediaHome: a['media-home'], voiceDir: a['voice-dir']});
      console.log('已保存路径配置 media-config.json：', cfg);
    }
    if (!a.host && !a.verify && !a.status && !a.prune && !a['clean-voices'] && !a.uninstall) return;
  }

  if (a.status) {
    const lib = await resolveLibrary();
    const s = await storageSummary({lib});
    const v = await inspectVoices({lib});
    console.log('资源库目录：', s.library);
    console.log('当前可用空间：', fmtGB(s.freeBytes));
    console.log('生效档位：', s.activeEdition, '占用', fmtGB(s.activeBytes));
    console.log('独立语音目录：', s.voicesRoot, `(${v.installed}/${v.total} 个，占用 ${fmtGB(s.voicesBytes)})`);
    console.log('过期旧版资源：', s.staleEditions.length, '项，', fmtGB(s.staleEditionsBytes));
    console.log('过期补丁目录：', s.stalePatches.length, '项，', fmtGB(s.stalePatchesBytes));
    console.log('断点/临时缓存：', s.tempFiles.length, '项，', fmtGB(s.tempBytes));
    console.log('下载目录源 ZIP：', s.downloadZips.length, '项，', fmtGB(s.downloadZipsBytes));
    console.log('待核对的资源与缓存上限：', fmtGB(s.reclaimableBytes));
    return;
  }

  if (a.prune || a['clean-voices']) {
    const res = await pruneMedia({
      dryRun: Boolean(a['dry-run']),
      pruneStale: Boolean(a.prune),
      pruneTemps: Boolean(a.prune),
      deleteDownloads: Boolean(a['delete-downloads']),
      cleanVoices: Boolean(a['clean-voices']),
    });
    console.log(res.dryRun ? 'dry-run 预计清理：' : '已完成清理：', res.removed.length, '项，释放', fmtGB(res.freedBytes));
    for (const item of res.removed) console.log('  -', item.kind, item.path, fmtGB(item.bytes));
    for (const item of res.kept) console.log('  保留', item.name, item.reason);
    return;
  }

  if (a.verify) {
    const ed = a.edition && getEdition(a.edition) ? a.edition : undefined;
    const state = await inspectMedia({verify: true, edition: ed});
    if (!state.ready) throw Error('资源未就绪 ' + state.code);
    console.log('资源核对通过', state.media, state.count);
    return;
  }

  if (!a.host) throw Error('请指定 --host 酒馆目录，或用 --help 查看说明。');
  const host = await realpath(a.host);
  const plugin = path.join(host, 'plugins', 'manosaba');
  if (root === host || !(await entry(path.join(host, 'src', 'plugin-loader.js')))?.isFile()) throw Error('酒馆目录不正确。');
  const pkg = path.join(host, 'package.json'), requireHost = createRequire(pkg);
  const ver = JSON.parse(await readFile(pkg, 'utf8')).version;
  const yaml = requireHost('yaml'), configFile = path.join(host, 'config.yaml');
  const config = yaml.parse(await readFile(await entry(configFile) ? configFile : path.join(host, 'default/config.yaml'), 'utf8'));
  const data = path.resolve(host, process.env.SILLYTAVERN_DATAROOT || config.dataRoot || 'data');
  const profile = a.profile ? await realpath(a.profile) : path.join(data, 'default-user');

  if (a.uninstall) {
    const extDir = path.join(profile, 'extensions', 'manosaba-stage');
    console.log('准备卸载（保留 chats/ 与 saves.sqlite3）：');
    console.log('  - 插件：', plugin);
    console.log('  - 前端扩展：', extDir);
    if (a['dry-run']) {
      if (a['purge-media']) console.log('  - 将同时清理资源库（--purge-media）');
      console.log('dry-run 未做任何删除。');
      return;
    }
    const pStat = await lstat(plugin).catch(() => null);
    if (pStat) await rm(plugin, {recursive: true, force: true});
    const eStat = await lstat(extDir).catch(() => null);
    if (eStat) await rm(extDir, {recursive: true, force: true});
    if (a['purge-media']) {
      const lib = await resolveLibrary();
      const result = await pruneMedia({lib, includeActive:true});
      console.log('已清理受管资源', fmtGB(result.freedBytes));
      for (const item of result.kept) console.log('  保留', item.name, item.reason);
    }
    console.log('已卸载插件与前端扩展。聊天记录、存档 saves.sqlite3 与独立语音已保留。');
    return;
  }

  if (!(await import('node:sqlite')).DatabaseSync) throw Error('Node 需要内置 SQLite。');
  const [major, minor, patch] = String(ver).split('.').map(Number);
  if (!(major > 1 || major === 1 && (minor > 19 || minor === 19 && patch >= 1))) throw Error('需要 SillyTavern 1.19.1 或更高。');
  if (a.profile && !(await entry(path.join(profile, 'settings.json')))?.isFile()) throw Error('请指定已有账号的数据目录。');
  console.log('酒馆', ver, '服务位置', plugin, '账号', profile);
  const apply = !a['dry-run'];
  if (a.assets) await installMedia(path.resolve(a.assets), requireHost, apply, p => {
    if (p.phase === 'extract' && (p.done % 500 === 0 || p.done === p.total)) console.log('资源安装', p.done, '/', p.total);
  });
  if (!apply) {
    console.log('检查完成（dry-run 未写入）。');
    return;
  }
  await installServer(host, {distribution: true});
  const cfgPrev = await readMediaConfig();
  const cfgUpdate = {stDataRoot: data};
  // Windows 默认把资源落到酒馆数据目录同盘的 _manosaba/resources（避免吃满 C 盘）
  if (process.platform === 'win32' && !process.env.MANOSABA_MEDIA_HOME && !cfgPrev.mediaHome && !a['media-home']) {
    cfgUpdate.mediaHome = path.join(data, '_manosaba', 'resources');
    console.log('默认资源位置已设为酒馆数据盘：', cfgUpdate.mediaHome);
  }
  await writeMediaConfig(cfgUpdate);
  await mkdir(path.join(profile, 'extensions'), {recursive: true});
  execFileSync(process.execPath, [path.join(root, 'resource/rolecard/install-extension.mjs'), profile],
    {cwd: root, windowsHide: true, stdio: 'inherit', env: {...process.env, MANOSABA_CODE_PATCH: '1'}});
  console.log('已安装服务和账号扩展。重启酒馆后进入角色卡即可使用；素材可在卡内「安装与资源」继续导入。');
}

run().catch(err => { console.error(err.message); process.exitCode = 1; });
