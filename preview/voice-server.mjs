import {spawn} from 'node:child_process';
import {readFile,stat} from 'node:fs/promises';
import path from 'node:path';
import {createInterface} from 'node:readline';
import {createBundleReader} from './voice-runtime/bundle-reader.mjs';

const prefix = '/resource/Audio/Voice/_bundled/';
const cacheLimit = 24 * 1024 * 1024;
export const voiceRuntimeVersion = '1.0';

async function isFile(file) {
  try { return (await stat(file)).isFile(); }
  catch (error) {
    if (error.code === 'ENOENT' || error.code === 'ENOTDIR') return false;
    throw error;
  }
}

export function createVoiceServer(root, mediaRoot = root, options = {}) {
  const indexPath = path.join(mediaRoot,'resource','Audio','Voice','bundled-index.json');
  const script = path.join(root,'tools','manosaba_voice.py');
  const readBundle = createBundleReader(root, mediaRoot, options);
  const cache = new Map(), running = new Map();
  let index, worker, serial = 0, cacheSize = 0;

  function catalog() {
    return index ||= readFile(indexPath,'utf8').then(text => {
      const data = JSON.parse(text);
      if (data.version !== 1) throw new Error('Unsupported voice index version');
      return data;
    }).catch(error => { index = null; throw error; });
  }

  function connect() {
    if (worker) return worker;
    const custom = process.env.MANOSABA_VOICE_PYTHON;
    const windows = process.platform === 'win32';
    const executable = custom || (windows?'py':'python3');
    const args = !custom && windows ? ['-3.14','-B',script,'worker'] : ['-B',script,'worker'];
    const proc = spawn(executable,args,{cwd:root,stdio:['pipe','pipe','inherit'],windowsHide:true});
    const pending = new Map();
    const connection = worker = {proc,pending};
    const failed = error => {
      if (worker === connection) worker = null;
      for (const item of pending.values()) {
        clearTimeout(item.timeout);
        item.reject(error);
      }
      pending.clear();
    };
    proc.on('error',failed);
    proc.stdin.on('error',failed);
    proc.on('exit',() => failed(new Error('Voice decoder exited')));
    createInterface({input:proc.stdout}).on('line',line => {
      let result;
      try { result = JSON.parse(line); }
      catch {
        failed(new Error('Unexpected response from voice decoder'));
        proc.kill();
        return;
      }
      const item = pending.get(result.id);
      if (!item) return;
      pending.delete(result.id);
      clearTimeout(item.timeout);
      if (result.error) item.reject(new Error(result.error));
      else item.resolve(Buffer.from(result.wave,'base64'));
    });
    return connection;
  }

  function decode(bundle,pathId) {
    const {proc,pending} = connect(), id = ++serial;
    return new Promise((resolve,reject) => {
      const timeout = setTimeout(() => {
        pending.delete(id);
        reject(new Error('Voice decoder timed out'));
        proc.kill();
      },15000);
      pending.set(id,{resolve,reject,timeout});
      proc.stdin.write(JSON.stringify({id,bundle,pathId})+'\n');
    });
  }

  function cached(key,load) {
    if (cache.has(key)) {
      const hit = cache.get(key);
      cache.delete(key);
      cache.set(key,hit);
      return hit;
    }
    if (!running.has(key)) {
      const request = load().then(bytes => {
        if (bytes && bytes.length <= cacheLimit) {
          while (cacheSize + bytes.length > cacheLimit) {
            const oldest = cache.keys().next().value;
            cacheSize -= cache.get(oldest).length;
            cache.delete(oldest);
          }
          cache.set(key,bytes);
          cacheSize += bytes.length;
        }
        return bytes;
      }).finally(() => running.delete(key));
      running.set(key,request);
    }
    return running.get(key);
  }

  async function voice(req,res,url) {
    if (!url.startsWith(prefix)) return false;
    res.setHeader('Vary','Accept, Origin');
    if (req.headers.origin === 'http://127.0.0.1:8080') {
      res.setHeader('Access-Control-Allow-Origin', req.headers.origin);
      res.setHeader('Access-Control-Expose-Headers','X-Manosaba-Voice');
    }
    const key = url.slice(prefix.length).replace(/\.wav$/i,'');
    const {bundles,clips} = await catalog();
    const clip = Object.hasOwn(clips,key) ? clips[key] : undefined;
    if (!clip) { res.writeHead(404).end(); return true; }
    if (res.destroyed) return true;
    const name = bundles[clip[0]], id = clip[1], head = req.method === 'HEAD';
    if (!/^general-voice-[a-z0-9_]+\.bundle$/.test(name)) throw new Error('Invalid voice bank name');
    const legacy = path.join(root,'manosaba_game','manosaba_Data','StreamingAssets','aa','StandaloneWindows64',name);
    const types = String(req.headers.accept || '*/*').split(',').map(type=>type.trim());
    // Keep WAV for existing callers. The player advertises Ogg and can play
    // the original compressed packets on both Termux and desktop.
    if (types.includes('audio/ogg') || (types.includes('*/*') && (process.platform === 'android' || !await isFile(legacy)))) {
      const ogg = head ? await readBundle(name,id,true) : await cached('ogg/'+key,() => readBundle(name,id));
      if (ogg) {
        const headers = {'content-type':'audio/ogg','cache-control':'private, max-age=3600'};
        if (!head) headers['content-length'] = ogg.length;
        if (!res.destroyed) res.writeHead(200,headers).end(head ? undefined : ogg);
        return true;
      }
    }
    if (!await isFile(legacy) && !await readBundle(name,id,true)) {
      res.writeHead(404,{'X-Manosaba-Voice':'missing-source','cache-control':'no-store'}).end();
      return true;
    }
    const headers = {'content-type':'audio/wav','cache-control':'no-store'};
    if (head) { res.writeHead(200,headers).end(); return true; }
    const wave = await cached('wav/'+key,() => decode(name,id));
    if (!res.destroyed) res.writeHead(200,{...headers,'content-length':wave.length}).end(wave);
    return true;
  }
  voice.close = () => { worker?.proc.kill(); };
  return voice;
}
