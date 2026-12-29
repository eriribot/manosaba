// Repack an existing card without changing its artwork, opening, original scripts or world book.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {mkdir, readFile, writeFile} from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath, pathToFileURL} from 'node:url';
import {parseArgs} from 'node:util';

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
assert.equal(original.data.character_version,version);
const card = JSON.parse(await readFile(path.join(base,'魔裁百破.json'),'utf8'));
assert.deepEqual(card.data, original.data);
const zip = await readFile(bundle);
assert.equal(path.basename(bundle),'manosaba-node-v'+version+'.zip');
const sha = createHash('sha256').update(zip).digest('hex');
assert.equal((await readFile(bundle+'.sha256','utf8')).trim(),sha+'  '+path.basename(bundle));
assert.ok(zip.length < 4 * 1024**2 && zip.readUInt32LE(0)===0x04034b50);
const code = await readFile(path.join(source,'service-download.js'),'utf8');
assert.equal(code.split('__SERVICE_SHA256__').length,2);
assert.equal(code.split('__SERVICE_VERSION__').length,2);
const script = {
  type:'script',enabled:true,id:'51bd6abb-9101-4e18-bd0f-003bba98a390',name:'魔裁百破 · 下载服务扩展',
  info:'在当前卡的脚本按钮中点击「下载服务扩展」。从卡内核对并保存程序 ZIP，无需登录 GitHub。安装和重启由服主操作。',
  content:code.replace('__SERVICE_SHA256__',sha).replace('__SERVICE_VERSION__',version),
  button:{enabled:true,buttons:[{name:'下载服务扩展',visible:true}]},
  data:{archive:zip.toString('base64')},export_with:{data:true,button:true}
};
const ext=card.data.extensions;
assert.ok(!ext.tavern_helper.scripts.some(s=>s.id===script.id));
ext.tavern_helper.scripts.push(script);
const opening = ext.regex_scripts.find(s=>s.replaceString.includes('<!--manosaba-portable-stage-->'));
assert.ok(opening,'Missing stage regex');
const html = (await readFile(path.join(source,'stage-card.html'),'utf8')).trim();
opening.replaceString = ['<!--manosaba-portable-stage-->','\x60\x60\x60html',html,'\x60\x60\x60','<!--/manosaba-portable-stage-->'].join('\n');
card.data.creator_notes='【本地安装】自建酒馆可启用酒馆助手的本卡脚本，点击「下载服务扩展」，程序从卡内保存。另需配套资源 ZIP，由服主按 INSTALL.md 安装。没有酒馆助手时可直接使用单独的程序包。连接已安装的酒馆无需重复操作。\n'+card.data.creator_notes;
const text = JSON.stringify(card);
const png = parser.write(shell,text);
assert.deepEqual(JSON.parse(parser.read(png)).data,card.data);
assert.equal(card.data.first_mes,original.data.first_mes);
assert.deepEqual(card.data.character_book,original.data.character_book);
assert.deepEqual(ext.tavern_helper.scripts.slice(0,-1),original.data.extensions.tavern_helper.scripts);
await mkdir(out,{recursive:true});
for (const [filename,bytes] of [['魔裁百破.png',png],['魔裁百破.json',text],['下载服务扩展.json',JSON.stringify(script)]]){
  await writeFile(path.join(out,filename),bytes,{flag:'wx'});
}
console.log(JSON.stringify({version,sha,serviceBytes:zip.length,cardBytes:png.length,
  worldBookEntries:card.data.character_book.entries.length,button:script.button.buttons[0].name}));
