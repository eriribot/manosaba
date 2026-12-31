// Public keyboard resources. This module never receives a user's keystrokes,
// preferences, draft, account ID or private Rime volume.
const folder='resource/Keyboard/';
let read=path=>fetch('/'+path);
export function setLexiconSource(request) {
  // TT serves the same assets from its extension store. ST/Luker use the
  // existing authenticated resource router, including custom library locations.
  read=path=>(request||globalThis.fetch)('/api/plugins/manosaba/'+path);
}

export function gamePhrases(mixed=false) {
  // These public terms are separate from Rime's private user dictionary.
  const terms=new Map();
  function term(word,reading){
    const syllables=reading.split(' ');
    const codes=[syllables.join('')];
    if(syllables.length>1)codes.push(syllables.map(s=>s[0]).join(''));
    // Extra spellings are derived at runtime. Keep the distributed dictionary
    // stable and the expansion restricted to our small list of public names.
    if(mixed && syllables.length<=6)for(let mask=1;mask<(1<<syllables.length)-1;mask++){
      codes.push(syllables.map((s,i)=>mask&(1<<i)?s[0]:s).join(''));
    }
    for(const code of codes) {
      if(!terms.has(code))terms.set(code,[]);
      if(!terms.get(code).includes(word))terms.get(code).push(word);
    }
  }
  for(const [full,reading,surname]of [
    ['樱羽艾玛','ying yu ai ma',2],['二阶堂希罗','er jie tang xi luo',3],
    ['莲见蕾雅','lian jian lei ya',2],['紫藤亚里沙','zi teng ya li sha',2],
    ['橘雪莉','ju xue li',1],['远野汉娜','yuan ye han na',2],
    ['冰上梅露露','bing shang mei lu lu',2],['泽渡可可','ze du ke ke',2],
    ['佐伯米莉亚','zuo bo mi li ya',2],['宝生玛格','bao sheng ma ge',2],
    ['夏目安安','xia mu an an',2],['黑部奈叶香','hei bu nai ye xiang',2],
    ['城崎诺亚','cheng qi nuo ya',2],['月代雪','yue dai xue',2]
  ]){
    term(full,reading);
    term(full.slice(surname),reading.split(' ').slice(surname).join(' '));
  }
  for(const [word,reading]of Object.entries({
    魔裁百破:'mo cai bai po',魔裁:'mo cai',魔法少女:'mo fa shao nv',魔女审判:'mo nv shen pan',
    典狱长:'dian yu zhang',魔女图鉴:'mo nv tu jian',牢屋敷:'lao wu fu',惩罚室:'cheng fa shi',
    焚烧炉:'fen shao lu',圆形审判庭:'yuan xing shen pan ting',审判庭:'shen pan ting',
    囚牢:'qiu lao',医务室:'yi wu shi',会客厅:'hui ke ting',地下道:'di xia dao',
    牢房:'lao fang',牢狱:'lao yu',监牢:'jian lao',搜证:'sou zheng',举证:'ju zheng',
    证物:'zheng wu',证言:'zheng yan',裁决:'cai jue',诅咒:'zu zhou',魔女化:'mo nv hua',
    特别羁绊:'te bie ji ban',羁绊:'ji ban',露露:'lu lu',莉亚:'li ya'
  }))term(word,reading);
  const rows=['# Rime custom phrases'];
  for(const [code,words]of terms)
    words.forEach((word,i)=>rows.push(word+'\t'+code+'\t'+(10000-i)));
  return rows.join('\n')+'\n';
}

export async function loadGamePhrases() {
  const builtin=gamePhrases();
  const aliases=gamePhrases(true).split('\n').filter(line=>line && !builtin.includes(line+'\n')).join('\n')+'\n';
  try {
    const response=await read(folder+'msb_game.txt');
    if(response.ok) {
      const data=await response.text();
      if(data===builtin)return data+aliases;
    }
  } catch { /* pre-1.04 assets or a locally disabled download */ }
  return builtin+aliases;
}

// Keep the public, read-only index independent of the active composition.
// Switching fields or keyboards never copies the index into the page.
let ice,iceUsers=0,idle,serial=0;
export function openIce(spawn) {
  if(!ice) {
    ice=spawn(iceProvider,'Rime · 雾凇词表');
    const target=ice;
    target.onerror=()=>{target.terminate();if(ice===target)ice=null;};
    for(const [name,file]of [['iceBase','base.dict.yaml.gz'],['iceExt','ext.dict.yaml.gz']]){
      void (async()=>{
        let bytes,legacy=false;
        try{
          const response=await read(folder+file);
          legacy=response.status===404;
          if(response.ok)bytes=await response.arrayBuffer();
        }catch { /* A transient failure does not enable a different source. */ }
        if(target===ice)target.postMessage({load:name,bytes,legacy},bytes?[bytes]:[]);
      })();
    }
  }
  const {port1,port2}=new MessageChannel();
  const token=++serial;
  ice.postMessage({port:port1,token},[port1]);
  clearTimeout(idle);
  iceUsers++;
  return {port:port2,token};
}
export function releaseIce(handle){
  if(!handle)return;
  ice?.postMessage({close:handle.token});
  if(--iceUsers===0)idle=setTimeout(()=>{ice?.terminate();ice=null;},180000);
}

// Search public Rime Ice tables only. Store byte offsets in compact buckets
// instead of constructing a JS string and a Map entry per dictionary row.
function iceProvider(assets) {
  const {cache,archive,checked,releases}=assets();
  const tables=[],decode=new TextDecoder();
  const bucket=(h,c)=>(h*31+c)&262143;
  function index(buffer){
    const bytes=new Uint8Array(buffer);
    let lines=1;
    for(let i=0;i<bytes.length;i++)if(bytes[i]===10)lines++;
    const heads=new Uint32Array(262144);
    const links=new Uint32Array((lines+1)*2);
    // A second chain stores row indices only. Both spellings share the same
    // byte buffer and string decoding happens only for the matched bucket.
    const initials=new Uint32Array(65536),next=new Uint32Array(lines+1);
    let cursor=0,row=0;
    while(cursor<bytes.length){
      const begin=cursor,lf=bytes.indexOf(10,begin),end=lf<0?bytes.length:lf;
      cursor=end+1;
      if(bytes[begin]===35 || begin===end)continue;
      const tab=bytes.indexOf(9,begin);
      if(tab<=begin||tab>=end)continue;
      let h=0,length=0,short=0,count=0;
      for(let j=tab+1;j<end&&bytes[j]!==9;j++){
        const c=bytes[j];if(c===32)continue;
        if(c<97||c>122){length=0;break;}
        if(j===tab+1 || bytes[j-1]===32){short=bucket(short,c)&65535;count++;}
        h=bucket(h,c);length++;
      }
      if(length<3||length>72)continue;
      row+=2;links[row]=begin;links[row+1]=heads[h];heads[h]=row;
      if(count>=2 && count<=12){next[row>>1]=initials[short];initials[short]=row;}
    }
    tables.push({bytes,heads,links,initials,next});
  }
  function lookup(code) {
    if(!/^[a-z]{2,72}$/.test(code))return [];
    let h=0;
    for(const ch of code)h=bucket(h,ch.charCodeAt(0));
    const hits=[];
    for(const {bytes,heads,links,initials,next}of tables) {
      function accept(row,short){
        const start=links[row],lf=bytes.indexOf(10,start);
        const line=decode.decode(bytes.subarray(start,lf<0?bytes.length:lf));
        const [text,spelling,weight]=line.split('\t');
        if(!text||!spelling||text.length>48)return;
        const key=short?spelling.split(' ').map(s=>s[0]).join(''):spelling.replaceAll(' ','');
        if(key===code)hits.push({text,weight:Number.parseInt(weight,10)||0,order:start,short});
      }
      for(let row=heads[h];row;row=links[row+1])accept(row,false);
      if(code.length<=12)for(let row=initials[h&65535];row;row=next[row>>1])accept(row,true);
    }
    hits.sort((a,b)=>a.short-b.short||b.weight-a.weight||a.order-b.order);
    return [...new Set(hits.map(it=>it.text))].slice(0,6);
  }
  const ports=new Map();
  let done=0;
  const report=port=>port.postMessage({tables:tables.length,done});
  self.onmessage=async({data:{port,token,close,load,bytes,legacy}})=>{
    if(load==='iceBase'||load==='iceExt'){
      try{
        if(bytes){
          const stream=new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
          const raw=await new Response(stream).arrayBuffer();
          const [,size,hash]=releases[load];
          if(await checked(raw,size,hash))index(raw);
        }else if(legacy){
          // Only legacy media lacks this path. Cached public packages still
          // work, with the pinned upstream source used on first use.
          const db=await cache().catch(()=>null);
          try{index(await archive(db,load));}finally{db?.close();}
        }
      }catch { /* No effect on Rime's basic scheme or the game names. */ }
      finally {done++;for(const p of ports.values())report(p);}
      return;
    }
    if(close){ports.get(close)?.close();ports.delete(close);return;}
    ports.set(token,port);
    port.onmessage=({data})=>{
      if(typeof data.query==='string')port.postMessage({id:data.id,words:lookup(data.query)});
    };
    report(port);
  };
}
