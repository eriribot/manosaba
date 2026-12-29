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
const req=(admin,body)=>({user:{directories:{root:work},profile:{admin}},body,
  is:()=>true,get:k=>k==='X-Manosaba-Media'?'2':'0'});
test('service protects the shared library',async t=>{
  t.after(async()=>{
    exit();
    assert.equal(path.dirname(await fs.realpath(work)),await fs.realpath(parent));
    await fs.rm(work,{recursive:true,force:true});
  });
  assert.ok(root.startsWith(library+path.sep));
  assert.equal((await inspectMedia()).ready,false);
  assert.equal(await localAvailable(),false);
  const guest=response();
  await routes['get/setup'](req(false),guest);
  assert.equal(guest.data.manager,false);
  assert.equal(guest.data.location,undefined);
  for(const user of [false,true]){
    const denied=response();
    routes['post/media/start'](req(user,{from:'local',url:'untrusted'}),denied);
    assert.equal(denied.code,user?400:403);
    const bad=response();
    await routes['post/media/file'](req(user),bad);
    assert.equal(bad.code,user?400:403);
  }
  const remote=response();
  routes['post/media/start'](req(true,{from:'download'}),remote);
  assert.equal(remote.code,400);
  const noIntent=response();
  routes['post/media/start']({...req(true,{from:'local'}),get:()=>null},noIntent);
  assert.equal(noIntent.code,403);
  await fs.writeFile(downloadsFile,'wrong package');
  assert.equal(await localAvailable(),false);
  await assert.rejects(installMedia(downloadsFile,createRequire(import.meta.url)),/SHA-256/);
  await assert.rejects(fs.stat(root),{code:'ENOENT'});
  assert.equal(release.count,4734);
});

test('download source is fixed on the host and never taken from a card',()=>{
  try{
    for(const value of ['file:///tmp/file','http://example.org/pack','https://user@example.org/files']){
      process.env.MANOSABA_MEDIA_URL=value;
      assert.equal(remoteSource(),null);
    }
    process.env.MANOSABA_MEDIA_URL='https://example.org/files';
    assert.equal(remoteSource().hostname,'example.org');
  }finally{delete process.env.MANOSABA_MEDIA_URL;}
});
