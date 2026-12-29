import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {createRequire} from 'node:module';

const parent=fileURLToPath(new URL('../../../tmp/',import.meta.url));
await fs.mkdir(parent,{recursive:true});
const work=await fs.mkdtemp(path.join(parent,'media-unit-'));
process.env.MANOSABA_MEDIA_HOME=path.join(work,'library');
process.env.MANOSABA_DOWNLOAD_DIR=work;
delete process.env.MANOSABA_MEDIA_URL;
const {root,library,release,downloadsFile,inspectMedia}=await import('../../../service-media.mjs');
const {localAvailable,remoteSource,installMedia}=await import('../../../service-transfer.mjs');
const {init,exit}=await import('../../../index.mjs');
const routes={};
await init({get(p,f){routes['get'+p]=f;},post(p,f){routes['post'+p]=f;}});
function response(){
  return {code:200,set(){return this;},sendStatus(code){this.code=code;},status(code){this.code=code;return this;},json(data){this.data=data;}};
}
const req=(loggedIn,body)=>({user:loggedIn?{directories:{root:work},profile:{admin:true}}:undefined,body,
  is:()=>true,get:()=>null});
test('logged-in users can install and report real errors',async t=>{
  t.after(async()=>{
    exit();
    assert.equal(path.dirname(await fs.realpath(work)),await fs.realpath(parent));
    await fs.rm(work,{recursive:true,force:true});
  });
  assert.ok(root.startsWith(library+path.sep));
  assert.equal((await inspectMedia()).ready,false);
  assert.equal(await localAvailable(),false);
  const anon=response();
  await routes['get/setup'](req(false),anon);
  assert.equal(anon.code,401);
  const user=response();
  await routes['get/setup'](req(true),user);
  assert.equal(user.data.manager,true);
  assert.ok(user.data.location);

  const badSource=response();
  await routes['post/media/start'](req(true,{from:'bogus'}),badSource);
  assert.equal(badSource.code,400);
  const anonStart=response();
  await routes['post/media/start'](req(false,{from:'download'}),anonStart);
  assert.equal(anonStart.code,401);
  const noUrl=response();
  await routes['post/media/start'](req(true,{from:'download'}),noUrl);
  assert.equal(noUrl.code,400);
  const anonFile=response();
  await routes['post/media/file'](req(false),anonFile);
  assert.equal(anonFile.code,401);
  const noSession=response();
  await routes['post/media/file'](req(true),noSession);
  assert.equal(noSession.code,400);

  await fs.writeFile(downloadsFile,'wrong package');
  assert.equal(await localAvailable(),true);
  await assert.rejects(installMedia(downloadsFile,createRequire(import.meta.url)),/SHA-256/);
  await assert.rejects(fs.stat(root),{code:'ENOENT'});
  assert.equal(release.count,4734);
});

test('download URL accepts plain HTTP and any HTTPS host',()=>{
  try{
    process.env.MANOSABA_MEDIA_URL='http://example.org/pack';
    assert.equal(remoteSource().hostname,'example.org');
    assert.equal(remoteSource('https://user@example.org/files').hostname,'example.org');
    assert.equal(remoteSource('file:///tmp/file'),null);
  }finally{delete process.env.MANOSABA_MEDIA_URL;}
});
