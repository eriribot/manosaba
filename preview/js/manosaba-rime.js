// Optional local provider. The keyboard talks only to its MessagePort.
// My RIME's unmodified Emscripten runtime and Rime schemas come from pinned npm
// releases. No user text, candidate choices or account data in asset requests.
export const rimeMethods = [
  {id:'pinyin_simp',name:'拼音'}, {id:'wubi86',name:'五笔'},
  {id:'jyut6ping3',name:'粤拼'}, {id:'cangjie5',name:'仓颉'},
];

function spawn(run,name) {
  const source=new Blob(['(',run.toString(),')(',publicAssets.toString(),')'],{type:'text/javascript'});
  const url=URL.createObjectURL(source);
  try{return new Worker(url,{name});}
  finally{URL.revokeObjectURL(url);}
}

import {openIce,releaseIce,loadGamePhrases} from './manosaba-lexicon.js';

export function connectRime(port,id,remember) {
  const worker=spawn(rimeProvider,'Rime');
  worker.onmessage=e=>port.postMessage(e.data);
  worker.onerror=event=>{event.preventDefault();port.postMessage({error:'engine'});};
  let glossary;
  if(id==='pinyin_simp'){
    try {glossary=openIce(spawn);} catch { /* base IME and game terms remain available */ }
  }
  let closed=false,started=false;
  const waiting=[];
  port.onmessage=e=>started?worker.postMessage(e.data):waiting.push(e.data);
  function start(game){
    if(closed)return;
    worker.postMessage({start:id,remember,glossary:glossary?.port,game},glossary?[glossary.port]:[]);
    started=true;
    for(const packet of waiting)worker.postMessage(packet);
    waiting.length=0;
  }
  if(id==='pinyin_simp')void loadGamePhrases().then(start);
  else start('');
  return ()=>{
    closed=true;port.close();worker.terminate();releaseIce(glossary);
  };
}

function publicAssets() {
  const iceCommit='1b6b7d8f02889df9a7fb17e6597bcb4b3835c8f9';
  const releases = {
    // Separate, unmodified Rime Ice dictionaries (iDvel/rime-ice, GPL-3.0-only).
    iceBase:['cn_dicts/base.dict.yaml',16614269,'HeMEkhQOvgUNIh8pr2EvjsPB6ARUh8h3fInBMcjnFcs='],
    iceExt:['cn_dicts/ext.dict.yaml',11923332,'Ao+Vvh6/u8t5hNW9jbWT5Ht1RiOjU3EXLkbjby0S2ic='],
    runtime:['@libreservice/my-rime/-/my-rime-0.10.9.tgz',1906778,'e8L+Ox0nc6ZHraWEqT/zeCM5Dhf6zLkSqpTCMKUkLig='],
    pinyin_simp:['@rime-contrib/pinyin-simp/-/pinyin-simp-0.1.1.tgz',756143,'B2WLsEekq+0XvrJ8U7piOFpltZP4jvD/0JAo18ZD5AA='],
    wubi86:['@rime-contrib/wubi/-/wubi-0.1.2.tgz',3330946,'m4Qia68GM4NRbwvlu2Kn850Qg3r9xbEmrDrM9fdX3aE='],
    jyut6ping3:['@rime-contrib/cantonese/-/cantonese-0.1.5.tgz',10790026,'rBWlq3YGl7GpfJ2zL2bsB8ophPHiH7h0w9DFw4IVRuY='],
    cangjie5:['@rime-contrib/cangjie/-/cangjie-0.1.3.tgz',7442230,'5ADZFbgZLXQtfGoa2afK/ZekdJCT40SCvGcwV1CI5Bg='],
    luna_pinyin:['@rime-contrib/luna-pinyin/-/luna-pinyin-0.1.1.tgz',4308640,'cWQbTJ0ZoG26bEBbCawi+1DbKoqsO3Re7a/wk+2zaAA='],
    stroke:['@rime-contrib/stroke/-/stroke-0.1.3.tgz',2749671,'74qjl8sfUe2IjHvCN9yGZcVWJfKTvIlj2icMeWIxDMw=']
  };
  function request(r) {
    return new Promise((ok,fail)=>{r.onsuccess=()=>ok(r.result);r.onerror=()=>fail(r.error);});
  }
  async function cache() {
    const open=indexedDB.open('msb-rime-public-v1',1);
    open.onupgradeneeded=()=>open.result.createObjectStore('releases');
    return request(open);
  }
  async function checked(bytes,length,hash) {
    if (bytes?.byteLength!==length) return false;
    if (self.crypto?.subtle) {
      const digest=await crypto.subtle.digest('SHA-256',bytes);
      return btoa(String.fromCharCode(...new Uint8Array(digest)))===hash;
    }
    // Integrity is checked on the exact cached bytes even on a LAN HTTP origin.
    if (!('integrity' in Request.prototype)) return false;
    const url=URL.createObjectURL(new Blob([bytes]));
    try { return (await self.fetch(url,{integrity:'sha256-'+hash})).ok; }
    catch { return false; } finally { URL.revokeObjectURL(url); }
  }
  async function archive(db,name) {
    const [file,length,hash]=releases[name];
    if(db) {
      const buf=await request(db.transaction('releases').objectStore('releases').get(hash)).catch(()=>null);
      if(await checked(buf,length,hash))return buf;
    }
    let error='network';
    const ice=name==='iceBase'||name==='iceExt';
    const sources=ice?['https://raw.githubusercontent.com/iDvel/rime-ice/'+iceCommit+'/',
      'https://cdn.jsdelivr.net/gh/iDvel/rime-ice@'+iceCommit+'/']:
      ['https://registry.npmjs.org/','https://registry.npmmirror.com/'];
    for(const base of sources) {
      const controller=new AbortController();
      const timer=setTimeout(()=>controller.abort(),ice?90000:45000);
      try {
        const r=await self.fetch(base+file,{credentials:'omit',referrerPolicy:'no-referrer',signal:controller.signal});
        if(!r.ok) continue;
        const buf=await r.arrayBuffer();
        if(!await checked(buf,length,hash)){error='integrity';continue;}
        if(db) {
          try { await request(db.transaction('releases','readwrite').objectStore('releases').put(buf,hash)); }
          catch { /* A full browser cache must not stop current input. */ }
        }
        return buf;
      } catch { /* retry the same immutable package from the mirror */ }
      finally { clearTimeout(timer); }
    }
    throw Error(error);
  }
  return {archive,cache,checked,releases};
}

// Self-contained so the same provider runs from a served page and TT's srcdoc.
// Modules use only this worker's memory. The optional private filesystem belongs
// to Rime. It is never enumerated, serialized to the game, or placed in a save.
function rimeProvider(assets) {
  const {cache,archive}=assets();
  const deps = {
    pinyin_simp:['stroke'], wubi86:['pinyin_simp','stroke'],
    jyut6ping3:['luna_pinyin','cangjie5','stroke'], cangjie5:['luna_pinyin','stroke']
  };
  let saved=false,ready=false;
  // Read only the exact files required by the selected scheme. Archives are
  // verified before decompression. No tar paths are ever used as filesystem paths.
  async function files(db,name) {
    const data=await archive(db,name);
    const stream=new Blob([data]).stream().pipeThrough(new DecompressionStream('gzip'));
    const buf=new Uint8Array(await new Response(stream).arrayBuffer());
    const want=name==='runtime'?['dist/rime.js','dist/rime.data','dist/rime.wasm']:
      ['schema.yaml','prism.bin','reverse.bin','table.bin'].map(ext=>name+'.'+ext);
    if(name==='luna_pinyin')want.push('luna_quanpin.prism.bin','luna_quanpin.schema.yaml');
    const found=new Map(),decoder=new TextDecoder();
    for(let i=0;i+512<=buf.length && buf[i];){
      const key=decoder.decode(buf.subarray(i,i+100)).split('\0')[0];
      const n=parseInt(decoder.decode(buf.subarray(i+124,i+136)),8);
      if(!Number.isSafeInteger(n)||n<0||i+512+n>buf.length)throw Error('integrity');
      const target=want.find(item=>'package/'+item===key);
      if(target)found.set(target,buf.slice(i+512,i+512+n));
      i+=512+Math.ceil(n/512)*512;
    }
    if(found.size!==want.length)throw Error('integrity');
    return found;
  }
  function sync(read) {
    return new Promise((ok,fail)=>self.Module.FS.syncfs(read,e=>e?fail(Error('storage')):ok()));
  }
  function call(name,type,params=[],values=[]) {
    return self.Module.ccall(name,type,params,values);
  }
  let isPinyin=false,letters='',options=[],glossary,available=0,queryId=0;
  const replies=new Map();
  function useGlossary(port){
    if(!port)return;
    glossary=port;
    port.onmessage=({data})=>{
      if(Number.isInteger(data.tables)){
        available=data.tables;
        self.postMessage({tables:available,done:data.done});
      }else replies.get(data.id)?.(data.words);
    };
  }
  function lookup(code){
    if(!glossary||!available||code.length<2)return [];
    return new Promise(resolve=>{
      const id=++queryId;
      const end=words=>{replies.delete(id);clearTimeout(timer);resolve(words);};
      const timer=setTimeout(()=>end([]),70);
      replies.set(id,end);
      glossary.postMessage({id,query:code});
    });
  }
  const terms=new Map();
  // Add a native stabledb custom phrase translator to the worker's profile.
  function gameSchema(fs,bytes,game){
    const schema=new TextDecoder().decode(bytes);
    const translator='    - script_translator';
    if(!schema.includes(translator))return bytes;
    fs.writeFile('/rime/msb_game.txt',game);
    return schema.replace(translator,'    - "table_translator@msb_game"\n'+translator)+
      '\nmsb_game:\n  dictionary: ""\n  user_dict: msb_game\n  db_class: stabledb\n'+
      '  enable_completion: false\n  enable_sentence: false\n  initial_quality: 99\n';
  }
  async function start(id,remember,port,game) {
    for(const row of game.split('\n')){
      const [word,code]=row.split('\t');
      if(!word||!code)continue;
      if(!terms.has(code))terms.set(code,[]);
      terms.get(code).push(word);
    }
    isPinyin=id==='pinyin_simp';
    if(isPinyin)useGlossary(port);
    if(!Object.hasOwn(deps,id))throw Error('scheme');
    const db=await cache().catch(()=>null);
    const needed=['runtime',id,...deps[id]];
    let count=0;
    const packs=await Promise.all(needed.map(async name=>{
      const pack=await files(db,name);
      self.postMessage({loading:++count,total:needed.length});
      return pack;
    })).finally(()=>db?.close());
    const runtime=packs.shift();
    const url=URL.createObjectURL(new Blob([runtime.get('dist/rime.js')],{type:'text/javascript'}));
    try {
      await new Promise((resolve,reject)=>{
        self.Module={wasmBinary:runtime.get('dist/rime.wasm'),getPreloadedPackage:()=>runtime.get('dist/rime.data').buffer,
          print(){},printErr(){},onRuntimeInitialized:resolve,onAbort:()=>reject(Error('engine'))};
        self._deployStatus=()=>{};
        self.importScripts(url);
      });
    } finally {URL.revokeObjectURL(url);}
    const fs=self.Module.FS;
    if(remember) {
      // User data is an engine-owned, origin-local volume. Never open a host's /rime.
      const dir='/msb-rime-local-v1';
      fs.mkdir(dir);
      fs.mount(self.IDBFS,{},dir);
      fs.symlink(dir,'/rime');
      await sync(true);
      saved=true;
    } else fs.mkdir('/rime');
    for(const pack of packs)for(const [file,bytes]of pack) {
      const data=isPinyin&&file==='pinyin_simp.schema.yaml'?gameSchema(fs,bytes,game):bytes;
      fs.writeFile('/usr/share/rime-data/build/'+file,data);
    }
    call('init',null);
    call('set_page_size',null,['number'],[9]);
    call('set_ime',null,['string'],[id]);
    ready=true;
    self.postMessage({ready:true});
  }
  async function handle({data:m}) {
    if(!ready)return start(m.start,m.remember,m.glossary,m.game);
    const pick=Number.isInteger(m.pick)?m.pick:(m.key===' '&&options.length?0:null);
    let value;
    if(pick!=null){
      const item=options[pick];
      if(!item)throw Error('key');
      if(item.index!=null) {
        value=JSON.parse(call('select_candidate_on_current_page','string',['number'],[item.index]));
      } else {
        // Exact public phrase. Clear Rime's current composition before a
        // single commit. Never pass a shifted candidate index to the engine.
        call('process','string',['string'],['{Escape}']);
        value={committed:item.text};
      }
      letters='';
    } else if(typeof m.previous==='boolean'){
      value=JSON.parse(call('change_page','string',['number'],[m.previous?1:0]));
    } else if(typeof m.key==='string' && (/^[a-z' ]$/.test(m.key)||['BackSpace','Escape','Return'].includes(m.key))){
      if(m.key==='BackSpace')letters=letters.slice(0,-1);
      else if(/^[a-z']$/.test(m.key))letters+=m.key;
      else letters='';
      value=JSON.parse(call('process','string',['string'],[m.key.length===1?m.key:'{'+m.key+'}']));
    } else throw Error('key');
    if(saved&&value.committed)await sync(false);
    const preedit=[value.head,value.body,value.tail].join('');
    if(!preedit||value.committed)letters='';
    const native=(value.candidates||[]).map(({text},index)=>({text,index}));
    options=native;
    if(isPinyin&&letters&&!value.page){
      const code=letters.replaceAll("'","");
      const named=terms.get(code)||[];
      const additional=await lookup(code);
      const ordered=[],seen=new Set();
      function insert(text){
        if(!text||seen.has(text))return;
        seen.add(text);
        ordered.push(native.find(candidate=>candidate.text===text)||{text});
      }
      named.forEach(insert);
      // Preserve Rime's learned choices. Put matching Ice phrases before
      // single-character completions when a full, longer phrase was typed.
      native.slice(0,2).filter(c=>c.text.length>1||!additional.length).forEach(c=>insert(c.text));
      additional.slice(0,4).forEach(insert);
      native.forEach(c=>insert(c.text));
      options=ordered.slice(0,16);
    }
    self.postMessage({seq:m.seq,commit:value.committed||'',preedit,
      candidates:options.map(c=>c.text),previous:value.page>0,next:value.isLastPage===false});
  }
  let queue=Promise.resolve();
  self.onmessage=e=>{
    queue=queue.then(()=>handle(e)).catch(error=>{
      const key=['network','storage','scheme','integrity'].includes(error.message)?error.message:'engine';
      self.postMessage({error:key});
      self.close();
    });
  };
}
