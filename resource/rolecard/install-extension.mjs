import { randomUUID } from 'node:crypto';
import { copyFile, mkdir, readFile, readdir, realpath, rename, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

const profile = process.argv[2];
if (!profile || process.argv.length !== 3) {
  throw new Error('用法：node install-extension.mjs <酒馆用户数据目录，如 SillyTavern/data/default-user>');
}
const root = await realpath(join(profile, 'extensions'));
const target = join(root, 'manosaba-stage');
const manifest = await readFile(new URL('./tavern-extension/manifest.json', import.meta.url), 'utf8');
const html = await readFile(new URL('./stage-card.html', import.meta.url), 'utf8');
const files = {
  'service-panel.mjs': await readFile(new URL('./tavern-extension/service-panel.mjs', import.meta.url), 'utf8'),
  'stage.css': await readFile(new URL('./tavern-extension/stage.css', import.meta.url), 'utf8'),
  'index.js': await readFile(new URL('./tavern-extension/index.js', import.meta.url), 'utf8'),
  'manosaba-viewport.js': await readFile(new URL('../../preview/js/manosaba-viewport.js', import.meta.url), 'utf8'),
  'manosaba-keypad.js': await readFile(new URL('../../preview/js/manosaba-keypad.js', import.meta.url), 'utf8'),
  'manosaba-keypad.css': await readFile(new URL('../../preview/manosaba-keypad.css', import.meta.url), 'utf8'),
  'baipo-variables.mjs': await readFile(new URL('./tavern-extension/baipo-variables.mjs', import.meta.url), 'utf8'),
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
};
await mkdir(target, { recursive: true });
if (await realpath(target) !== target) throw new Error('目标扩展目录指向其他位置。');
const obsolete = new Set(['manosaba-ai-rehearsal.js']);
const entries = await readdir(target, { withFileTypes: true });
const owned = entries.some(file => file.name === 'manifest.json' && file.isFile());
if (owned) {
  const existing = JSON.parse(await readFile(join(target, 'manifest.json'), 'utf8'));
  if (existing.display_name !== JSON.parse(manifest).display_name) throw new Error('目标目录已属于其他扩展。');
}
const patchBackup = process.env.MANOSABA_CODE_PATCH === '1';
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
console.log(target);
