import { randomUUID } from 'node:crypto';
import { copyFile, mkdir, readFile, readdir, realpath, rename, rm, writeFile } from 'node:fs/promises';
import { isAbsolute, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const readFiles = async (manifest, html, notes) => ({
  'release-notes.mjs': 'export default ' + notes + ';\n',
  'host.mjs': await readFile(new URL('./tavern-server/host.mjs', import.meta.url), 'utf8'),
  'release-notice.mjs': await readFile(new URL('./tavern-extension/release-notice.mjs', import.meta.url), 'utf8'),
  'service-panel.mjs': await readFile(new URL('./tavern-extension/service-panel.mjs', import.meta.url), 'utf8'),
  'stage.css': await readFile(new URL('./tavern-extension/stage.css', import.meta.url), 'utf8'),
  'index.js': await readFile(new URL('./tavern-extension/index.js', import.meta.url), 'utf8'),
  'manosaba-viewport.js': await readFile(new URL('../../preview/js/manosaba-viewport.js', import.meta.url), 'utf8'),
  'manosaba-input.js': await readFile(new URL('../../preview/js/manosaba-input.js', import.meta.url), 'utf8'),
  'manosaba-lexicon.js': await readFile(new URL('../../preview/js/manosaba-lexicon.js', import.meta.url), 'utf8'),
  'manosaba-rime.js': await readFile(new URL('../../preview/js/manosaba-rime.js', import.meta.url), 'utf8'),
  'manosaba-keypad-layout.js': await readFile(new URL('../../preview/js/manosaba-keypad-layout.js', import.meta.url), 'utf8'),
  'manosaba-keypad.js': await readFile(new URL('../../preview/js/manosaba-keypad.js', import.meta.url), 'utf8'),
  'manosaba-keypad.css': await readFile(new URL('../../preview/manosaba-keypad.css', import.meta.url), 'utf8'),
  'baipo-variables.mjs': await readFile(new URL('./tavern-extension/baipo-variables.mjs', import.meta.url), 'utf8'),
  'variable-assistant.mjs': await readFile(new URL('./tavern-extension/variable-assistant.mjs', import.meta.url), 'utf8'),
  'manosaba-variable-review.js': await readFile(new URL('../../preview/js/manosaba-variable-review.js', import.meta.url), 'utf8'),
  'reply-nodes.mjs': await readFile(new URL('./tavern-extension/reply-nodes.mjs', import.meta.url), 'utf8'),
  'investigation-memory.mjs': await readFile(new URL('./tavern-extension/investigation-memory.mjs', import.meta.url), 'utf8'),
  'stage-choice.mjs': await readFile(new URL('./tavern-extension/stage-choice.mjs', import.meta.url), 'utf8'),
  'floor-history.mjs': await readFile(new URL('./tavern-extension/floor-history.mjs', import.meta.url), 'utf8'),
  'player-persona.mjs': await readFile(new URL('./tavern-extension/player-persona.mjs', import.meta.url), 'utf8'),
  'player-state.mjs': await readFile(new URL('./tavern-extension/player-state.mjs', import.meta.url), 'utf8'),
  'director.mjs': await readFile(new URL('./tavern-extension/director.mjs', import.meta.url), 'utf8'),
  'director-lore.mjs': await readFile(new URL('./tavern-extension/director-lore.mjs', import.meta.url), 'utf8'),
  'director-writer.mjs': await readFile(new URL('./tavern-extension/director-writer.mjs', import.meta.url), 'utf8'),
  'director-arrange.mjs': await readFile(new URL('./tavern-extension/director-arrange.mjs', import.meta.url), 'utf8'),
  'msb-compiler.mjs': await readFile(new URL('./tavern-extension/msb-compiler.mjs', import.meta.url), 'utf8'),
  'msb-character-briefs.mjs': await readFile(new URL('./tavern-extension/msb-character-briefs.mjs', import.meta.url), 'utf8'),
  'msb-scene-dossier.mjs': await readFile(new URL('./tavern-extension/msb-scene-dossier.mjs', import.meta.url), 'utf8'),
  'msb-rule-policy.mjs': await readFile(new URL('./tavern-extension/msb-rule-policy.mjs', import.meta.url), 'utf8'),
  'manosaba-lounge.js': await readFile(new URL('../../preview/js/manosaba-lounge.js', import.meta.url), 'utf8'),
  'manosaba-adv-flow.js': await readFile(new URL('../../preview/js/manosaba-adv-flow.js', import.meta.url), 'utf8'),
  'manosaba-adv-index.js': await readFile(new URL('../../preview/js/manosaba-adv-index.js', import.meta.url), 'utf8'),
  'manosaba-story-time.js': await readFile(new URL('../../preview/js/manosaba-story-time.js', import.meta.url), 'utf8'),
  'manosaba-director-client.js': await readFile(new URL('../../preview/js/manosaba-director-client.js', import.meta.url), 'utf8'),
  'manosaba-ai-protocol.js': await readFile(new URL('../../preview/js/manosaba-ai-protocol.js', import.meta.url), 'utf8'),
  'manosaba-ai-vocabulary.js': await readFile(new URL('../../preview/js/manosaba-ai-vocabulary.js', import.meta.url), 'utf8'),
  'manosaba-case-event-data.js': await readFile(new URL('../../preview/js/manosaba-case-event-data.js', import.meta.url), 'utf8'),
  'manosaba-trial-disclosures.js': await readFile(new URL('../../preview/js/manosaba-trial-disclosures.js', import.meta.url), 'utf8'),
  'manosaba-trial-questions.js': await readFile(new URL('../../preview/js/manosaba-trial-questions.js', import.meta.url), 'utf8'),
  'manosaba-verdict-map.js': await readFile(new URL('../../preview/js/manosaba-verdict-map.js', import.meta.url), 'utf8'),
  'manosaba-case-cues.js': await readFile(new URL('../../preview/js/manosaba-case-cues.js', import.meta.url), 'utf8'),
  'manosaba-handbook.js': await readFile(new URL('../../preview/js/manosaba-handbook.js', import.meta.url), 'utf8'),
  'manosaba-profile-revision.js': await readFile(new URL('../../preview/js/manosaba-profile-revision.js', import.meta.url), 'utf8'),
  'manosaba-player-speech.js': await readFile(new URL('../../preview/js/manosaba-player-speech.js', import.meta.url), 'utf8'),
  'manosaba-ai-direction-data.js': await readFile(new URL('../../preview/js/manosaba-ai-direction-data.js', import.meta.url), 'utf8'),
  'manosaba-ai-faces.js': await readFile(new URL('../../preview/js/manosaba-ai-faces.js', import.meta.url), 'utf8'),
  'identity.mjs': await readFile(new URL('./tavern-extension/identity.mjs', import.meta.url), 'utf8'),
  'stage-card.html': '<!doctype html>\n<html lang="zh-Hans"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>魔裁百破 · 本地舞台</title><style>*{box-sizing:border-box}html,body{margin:0;padding:0;overflow:hidden;background:#100e11}</style></head>\n' + html + '</html>\n',
  'manifest.json': manifest,
});

// Luker 与命令行使用同一份文件清单、备份和原子写入逻辑。
export async function installExtension(profile, {patchBackup = false, development = false, preserveExtra = false} = {}) {
  const root = await realpath(join(profile, 'extensions'));
  const target = join(root, 'manosaba-stage');
  const manifest = await readFile(new URL('./tavern-extension/manifest.json', import.meta.url), 'utf8');
  const html = await readFile(new URL('./stage-card.html', import.meta.url), 'utf8');
  const {changelog,version,revision} = JSON.parse(await readFile(new URL('../../service-assets.json',import.meta.url),'utf8'));
  const files = await readFiles(manifest, html, JSON.stringify({changelog,version,revision}));
  if (development) {
    const meta = JSON.parse(manifest);
    if (!Number.isSafeInteger(revision) || revision < 0) throw Error('缺少开发工程修订号。');
    meta.version += '+dev.r' + revision;
    files['manifest.json'] = JSON.stringify(meta, null, 2) + '\n';
  } else {
    await mkdir(target, { recursive: true });
  }
  if (await realpath(target) !== target) throw new Error('目标扩展目录指向其他位置。');
  const obsolete = new Set(development || preserveExtra ? [] : ['manosaba-ai-rehearsal.js']);
  const entries = await readdir(target, { withFileTypes: true });
  const owned = entries.some(file => file.name === 'manifest.json' && file.isFile());
  if (development && (!owned || entries.some(file => file.name === '.git'))) {
    throw Error('只同步已安装的非 Git 舞台。');
  }
  if (owned) {
    const existing = JSON.parse(await readFile(join(target, 'manifest.json'), 'utf8'));
    if (existing.display_name !== JSON.parse(manifest).display_name) throw new Error('目标目录已属于其他扩展。');
  }
  const backupRoot = join(root,'..','manosaba-backups');
  const batch = join(backupRoot,'stage-'+randomUUID());
  let backedUp = false;
  async function backupPrevious(name) {
    if (!patchBackup) return;
    if (!backedUp) {
      await mkdir(backupRoot,{recursive:true});
      if (await realpath(backupRoot)!==backupRoot) throw new Error('扩展备份目录指向其他位置。');
      await mkdir(batch);
      backedUp = true;
      console.log('已安装扩展的旧文件备份到 '+batch);
    }
    await copyFile(join(target,name),join(batch,name));
  }
  for (const file of entries) {
    if (!Object.hasOwn(files,file.name) && !obsolete.has(file.name) && owned) continue;
    if ((!Object.hasOwn(files,file.name) && !obsolete.has(file.name)) || !file.isFile())
      throw new Error('目标目录存在其他文件：' + file.name);
  }
  for (const file of entries) {
    if (!obsolete.has(file.name)) continue;
    await backupPrevious(file.name);
    await rm(join(target,file.name));
  }
  for (const [name, content] of Object.entries(files)) {
    if (entries.some(file => file.name === name)) {
      if (await readFile(join(target,name),'utf8') === content) continue;
      await backupPrevious(name);
    }
    const temporary = join(target, name + '.' + randomUUID() + '.tmp');
    try {
      await writeFile(temporary, content);
      await rename(temporary, join(target, name));
    } finally {
      await rm(temporary, { force: true });
    }
  }
  return target;
}

// 第一次更新仍由内存里的旧插件发起。旧入口会在程序目录下传入 data/default-user。
async function patchProfile(profile) {
  if (isAbsolute(profile)) return profile;
  const service=await realpath(new URL('../../',import.meta.url));
  if (await realpath(process.cwd())!==service) return profile;
  for (const host of [process.env.PWD,process.env.INIT_CWD,resolve(service,'../..')]) {
    if (!host || !isAbsolute(host)) continue;
    const plugin=await realpath(join(host,'plugins','manosaba')).catch(()=>null);
    if (plugin===service) return resolve(host,profile);
  }
  throw Error('找不到当前酒馆的账号目录。请重启酒馆，再点一次更新程序。');
}

// 旧版更新器可能从 plugins/manosaba 的目录联接调用此文件。Node 会把
// 入口模块解析为真实路径，但 argv[1] 仍可能保留联接路径。
async function cliEntry() {
  if (typeof import.meta.main === 'boolean') return import.meta.main;
  const arg = process.argv?.[1];
  if (!arg) return false;
  if (pathToFileURL(arg).href === import.meta.url) return true;
  const actual = await realpath(arg).catch(() => null);
  return Boolean(actual && pathToFileURL(actual).href === import.meta.url);
}

if (await cliEntry()) {
  if (!process.argv[2] || process.argv.length !== 3) {
    throw new Error('用法：node install-extension.mjs <酒馆用户数据目录，如 SillyTavern/data/default-user>');
  }
  const patchBackup=process.env.MANOSABA_CODE_PATCH === '1';
  const profile=patchBackup ? await patchProfile(process.argv[2]) : process.argv[2];
  console.log(await installExtension(profile, {patchBackup}));
}
