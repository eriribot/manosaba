// Repack an existing card without changing its artwork, opening, original scripts or world book.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {mkdir, readFile, writeFile} from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath, pathToFileURL} from 'node:url';
import {parseArgs} from 'node:util';
import {createServicePanel} from './tavern-extension/service-panel.mjs';

const {values} = parseArgs({options:{
  'png-parser':{type:'string'}, 'card-dir':{type:'string'}, 'out-dir':{type:'string'}, service:{type:'string'}
}});
for (const key of ['png-parser','out-dir','service']) if (!values[key]) throw Error('Missing --' + key);
const source = fileURLToPath(new URL('.',import.meta.url));
const version = JSON.parse(await readFile(path.join(source,'tavern-extension/manifest.json'),'utf8')).version;
const bundle = path.resolve(values.service);
const base = path.resolve(values['card-dir'] || path.join(source,version));
const out = path.resolve(values['out-dir']);
assert.notEqual(base,out,'Use a new destination directory');
const parser = await import(pathToFileURL(path.resolve(values['png-parser'])).href);
const shell = await readFile(path.join(base,'魔裁百破.png'));
const original = JSON.parse(parser.read(shell));
assert.equal(typeof original.data.character_version,'string');
const card = JSON.parse(await readFile(path.join(base,'魔裁百破.json'),'utf8'));
assert.deepEqual(card.data, original.data);
const zip = await readFile(bundle);
assert.equal(path.basename(bundle),'manosaba-node-v'+version+'.zip');
const sha = createHash('sha256').update(zip).digest('hex');
assert.equal((await readFile(bundle+'.sha256','utf8')).trim(),sha+'  '+path.basename(bundle));
assert.ok(zip.length < 4 * 1024**2 && zip.readUInt32LE(0)===0x04034b50);
const code = await readFile(path.join(source,'service-download.js'),'utf8');
assert.equal(code.split('__SERVICE_SHA256__').length,2);
assert.equal(code.split('/*__SERVICE_PANEL__*/').length,2);
const script = {
  type:'script',enabled:true,id:'51bd6abb-9101-4e18-bd0f-003bba98a390',name:'魔裁百破 · 安装与资源',
  info:'进卡检查当前酒馆。点「安装与资源」可重新检查。程序包保存在卡内，资源由主机统一管理。',
  content:code.replace('__SERVICE_SHA256__',sha).replace('/*__SERVICE_PANEL__*/',()=>createServicePanel.toString()),
  button:{enabled:true,buttons:[{name:'安装与资源',visible:true}]},
  data:{format:'manosaba-service/2',version,sha256:sha,archive:zip.toString('base64')},export_with:{data:true,button:true}
};
const ext=card.data.extensions;
ext.tavern_helper.scripts = ext.tavern_helper.scripts.filter(s=>s.id!==script.id);
ext.tavern_helper.scripts.push(script);
const opening = ext.regex_scripts.find(s=>s.replaceString.includes('<!--manosaba-portable-stage-->'));
assert.ok(opening,'Missing stage regex');
const html = (await readFile(path.join(source,'stage-card.html'),'utf8')).trim();
opening.replaceString = ['<!--manosaba-portable-stage-->','\x60\x60\x60html',html,'\x60\x60\x60','<!--/manosaba-portable-stage-->'].join('\n');
card.data.creator_notes='启用酒馆助手的本卡脚本后，进卡自动检查服务与资源。在「安装与资源」中可下载服务扩展并安装资源。连接已有酒馆无需重复操作。\n'+card.data.creator_notes;
const text = JSON.stringify(card);
const png = parser.write(shell,text);
assert.deepEqual(JSON.parse(parser.read(png)).data,card.data);
assert.equal(card.data.first_mes,original.data.first_mes);
assert.deepEqual(card.data.character_book,original.data.character_book);
assert.deepEqual(ext.tavern_helper.scripts.slice(0,-1),original.data.extensions.tavern_helper.scripts.filter(s=>s.id!==script.id));
await mkdir(out,{recursive:true});
for (const [filename,bytes] of [['魔裁百破.png',png],['魔裁百破.json',text],['安装与资源.json',JSON.stringify(script)]]){
  await writeFile(path.join(out,filename),bytes);
}
console.log(JSON.stringify({version,sha,serviceBytes:zip.length,cardBytes:png.length,
  worldBookEntries:card.data.character_book.entries.length,button:script.button.buttons[0].name}));
