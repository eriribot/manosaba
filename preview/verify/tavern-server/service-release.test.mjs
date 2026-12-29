import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {decodeInventory, inspectMedia, lock, mediaMember} from '../../../service-media.mjs';
import {info, init, exit} from '../../../index.mjs';

test('the service and browser extension use the same version', async()=>{
  const extension=JSON.parse(await readFile(new URL('../../../resource/rolecard/tavern-extension/manifest.json',import.meta.url)));
  assert.equal(lock.version,extension.version);
  assert.equal(info.id,'manosaba');
  assert.ok(lock.packages.some(p=>p.bytes<1_000_000_000));
  for (const item of lock.packages) {
    assert.match(item.sha256,/^[a-f0-9]{64}$/);
    assert.match(item.indexSha256,/^[a-f0-9]{64}$/);
    assert.ok(item.count>0);
  }
});

test('no code, settings, profile or traversal paths via media imports',()=>{
  for(const name of ['../../etc/passwd','resource/../index.mjs','preview/js/player.js','resource/x.mjs',
    'resource/rolecard/魔裁百破.png','preview/assets/.env','data/default-user/secrets.json','resource/gallery.html',
    'resource/C:\\file','resource/Audio/test.cmd','resource/Audio/local.sqlite3','resource/Audio/config.yaml']){
    assert.equal(mediaMember(name),false,name);
  }
  for(const name of ['resource/Characters/creatureema/portraits.msbp','resource/Audio/file.mp3',
    'preview/js/manosaba-pinyin.json','preview/assets/image.webp'])assert.ok(mediaMember(name));
  assert.throws(()=>decodeInventory(Buffer.from('{"version":"2.26.3","files":{}}')),/清单/);
});

test('no game readiness without verified media, no web API for code installation',async t=>{
  const state=await inspectMedia();
  if(state.ready){assert.equal(state.count,lock.packages[0].count);return;}
  const routes={}, posts={};
  await init({get(key,fn){routes[key]=fn;},post(key,fn){posts[key]=fn;}});
  t.after(()=>exit());
  assert.deepEqual(Object.keys(routes).sort(),['/setup','/status']);
  assert.deepEqual(Object.keys(posts).sort(),['/media/file','/media/start']);
  const res={set(){return this;},sendStatus(code){this.code=code;},status(code){this.code=code;return this;},json(result){this.result=result;}};
  routes['/setup']({},res);
  assert.equal(res.code,401);
  routes['/status']({user:{directories:{root:'stub'}}},res);
  assert.equal(res.code,503);
  assert.equal(res.result.ready,false);
  assert.ok(!('root' in res.result));
});
