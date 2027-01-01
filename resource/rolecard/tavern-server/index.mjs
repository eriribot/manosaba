import path from 'node:path';
import {readFile, realpath, stat} from 'node:fs/promises';
import {gzipSync} from 'node:zlib';
import {fileURLToPath} from 'node:url';
import {createVoiceServer,voiceRuntimeVersion} from '../../../preview/voice-server.mjs';
import {installedRevision} from './revision.mjs';
import {createStore, inside, reject, requestDirectories} from './state.mjs';
import {sessionRoutes, stageStatus, validateRequest} from './session.mjs';
import {directorConfig,saveDirectorConfig,listDirectorModels,testDirector,runDirector} from './director-api.mjs';

export const info = {id:'manosaba', name:'魔裁百破', description:'在当前酒馆提供魔裁舞台与聊天独立存档。'};
const gameRoot = fileURLToPath(new URL('../../../', import.meta.url));
const journalImages = new Set(['/resource/CharacterPreviews/ema_smile.png','/resource/UI/WitchBook/Profile_Ema_smile.png']);
const prefix = '/api/plugins/' + info.id;
const media = /\.(?:png|jpe?g|webp|ico|ogg|mp3|wav|mp4|woff2?|ttf|otf)$/i;
const indexedAssets = new Set(['Audio','Scenario','Spawn','Text','Timeline']);
const assetRoots = new Set(['Audio','Background','CharacterPreviews','Characters','Fonts','manosaba-character-parts',
  'Movies','Prefabs','RepoPublic','Scenario','Spawn','Text','Timeline','UI','WebAssets']);
const catalogs = new Set(['manosaba-characters.json','manosaba-characters-extra.json','manosaba-court-effects.json','manosaba-credits.json',
  'manosaba-entry-books.json','manosaba-names.json','manosaba-performance.json','manosaba-witchbook.json']);
const store = createStore();
const dirRealCache = new Map();
const textCache = new Map();
const textCacheLimit = 180;
let voice;

function etagMatches(header, etag) {
  if (!header) return false;
  const trimmed = header.trim();
  if (trimmed === '*') return true;
  const strip = tag => tag.trim().replace(/^W\//i, '');
  const target = strip(etag);
  return trimmed.split(',').some(tag => strip(tag) === target);
}

async function cachedTextResource(full, ext, isDataFile) {
  const info = await stat(full);
  if (!info.isFile()) throw reject(404, 'Unknown resource');
  const cached = textCache.get(full);
  if (cached && cached.mtimeMs === info.mtimeMs && cached.size === info.size) {
    textCache.delete(full);
    textCache.set(full, cached);
    return cached;
  }
  const source = await readFile(full, 'utf8');
  // The standalone release addresses /resource from the origin root. Preserve relative
  // paths and existing plugin URLs when rendering that same release under the host router.
  // Fast-path skip megabyte regex scan on pure data catalogs that contain no /resource/ URLs.
  const mounted = source.includes('/resource/')
    ? source.replace(/(^|[("'\x60=\s])\/resource\//g, '$1' + prefix + '/resource/')
    : source;
  const body = Buffer.from(mounted, 'utf8');
  const gzip = body.length >= 1024 ? gzipSync(body, {level: 6}) : null;
  const etag = `W/"${info.size.toString(16)}-${Math.trunc(info.mtimeMs).toString(16)}-${body.length.toString(16)}"`;
  const entry = {mtimeMs: info.mtimeMs, size: info.size, etag, body, gzip, ext, isDataFile};
  textCache.delete(full);
  textCache.set(full, entry);
  if (textCache.size > textCacheLimit) textCache.delete(textCache.keys().next().value);
  return entry;
}

function splitResource(pathname) {
  let decoded;
  try { decoded = decodeURIComponent(pathname); }
  catch { throw reject(400, 'Invalid URL'); }
  const parts = decoded.slice(1).split('/');
  if (parts.some(s => !s || s.startsWith('.') || /[\\:\x00-\x1f<>|?*"~]/.test(s) || /[. ]$/.test(s))) {
    throw reject(404, 'Unknown resource');
  }
  return parts;
}

function assetPath(parts) {
  const [first, ...tail] = parts;
  const rest = tail.join('/');
  if (first === 'stage' && (
    rest === 'manosaba.html' || /^manosaba(?:-[\w-]+)?\.css$/.test(rest) ||
    /^js\/(?:util|assets|blend|gl|stage)\.js$/.test(rest) ||
    /^js\/investigation\/(?:free-action|process|scope|targets)\.js$/.test(rest) ||
    /^js\/manosaba-[a-z0-9-]+\.(?:js|json)$/.test(rest) || (rest.startsWith('assets/') && media.test(rest)))) {
    return ['preview', rest];
  }
  if (!rest && (catalogs.has(first) || first === 'gallery.html' || first === 'gallery-data.json')) return ['resource', first];
  if (first === 'Keyboard' && ['base.dict.yaml.gz','ext.dict.yaml.gz','msb_game.txt','RIME-ICE-LICENSE.txt'].includes(rest))
    return ['resource/Keyboard',rest];
  if (first === 'Custom' && /^Characters\/[a-z]+\/YandereCover\.png$/.test(rest)) return ['resource/Custom', rest];
  if (assetRoots.has(first) && (media.test(rest) ||
    (indexedAssets.has(first) && rest.endsWith('.json')) ||
    (first === 'Text' && /\.(?:txt|nani)$/i.test(rest)) ||
    (first === 'Scenario' && rest.endsWith('.nani')))) return ['resource/' + first, rest];
  throw reject(404, 'Unknown resource');
}

async function resourceFile(root, folder, file, resolveImage = realpath) {
  const dirKey = root + '\0' + folder;
  let directory = dirRealCache.get(dirKey);
  if (!directory) {
    directory = await realpath(path.join(root, folder));
    if (!inside(root, directory)) throw reject(404, 'Unknown resource');
    dirRealCache.set(dirKey, directory);
    if (dirRealCache.size > 64) dirRealCache.delete(dirRealCache.keys().next().value);
  }
  const full = await resolveImage(path.join(directory, file));
  if (!inside(directory, full) || !(await stat(full)).isFile()) {
    throw reject(404, 'Unknown resource');
  }
  return full;
}

function wrap(action) {
  return async (req, res) => {
    try {
      if (!req.user?.directories?.root) throw reject(401, 'Sign in to SillyTavern');
      await action(req, res);
    } catch (error) {
      if (res.headersSent) { if (!res.writableEnded) res.destroy(); return; }
      const missing = error.code === 'ENOENT' || error.code === 'ENOTDIR';
      const status = error.status || (missing ? 404 : 500);
      const result = {error:missing ? 'Not found' : status < 500 ? error.message : 'Stage service unavailable'};
      if (error.revision !== undefined) result.revision = error.revision;
      if (error.epoch !== undefined) result.epoch = error.epoch;
      if (status >= 500) console.error('[manosaba] request failed', error.code || error.name);
      res.status(status).json(result);
    }
  };
}

// 仅直连工程的开发酒馆在启动时调用。账号由本机指定，浏览器和远端清单均不能选写入位置。
async function syncDevelopmentStage(root) {
  if (!globalThis.DATA_ROOT) return;
  const config = path.join(root, '.manosaba-stage.local.json');
  const raw = await readFile(config, 'utf8').catch(error => {
    if (error.code !== 'ENOENT') throw error;
  });
  if (raw === undefined) return;
  const {profile} = JSON.parse(raw);
  if (!path.isAbsolute(profile)) throw Error('请指定本机酒馆账号的绝对路径。');
  const account = path.resolve(profile);
  if (path.relative(await realpath(globalThis.DATA_ROOT), path.dirname(account))) return;
  const target = path.join(account, 'extensions', 'manosaba-stage');
  if (path.relative(target, await realpath(target))) throw Error('开发舞台目录指向其他位置。');
  const {installExtension} = await import('../install-extension.mjs');
  await installExtension(account, {patchBackup:true, development:true});
  console.info('[manosaba] 已同步本地开发舞台。');
}

export async function init(router, {servePortrait, resolveImage, mediaRoot, gallery, getMediaContext, hostContext} = {}) {
  const root = await realpath(gameRoot);
  const initialAssets = mediaRoot ? await realpath(mediaRoot) : root;
  let currentAssets = initialAssets;
  let currentOverlays = [];
  let currentTombstones = new Set();
  let currentVoiceDirs = [];
  const ctxGetter = typeof getMediaContext === 'function' ? getMediaContext : () => null;
  async function syncContext() {
    const next = ctxGetter();
    if (!next) return;
    const nextAssets = next.mediaRoot ? await realpath(next.mediaRoot) : initialAssets;
    const nextOverlays = [];
    for (const dir of (next.overlayRoots || [])) {
      try { nextOverlays.push(await realpath(dir)); } catch { /* 跳过已移除的补丁目录 */ }
    }
    const nextTombstones = next.tombstones instanceof Set ? next.tombstones : new Set(next.tombstones || []);
    const nextVoiceDirs = Array.isArray(next.voiceDirs) ? next.voiceDirs : [];
    const changed = nextAssets !== currentAssets ||
      nextOverlays.join('\0') !== currentOverlays.join('\0') ||
      nextVoiceDirs.join('\0') !== currentVoiceDirs.join('\0');
    currentAssets = nextAssets;
    currentOverlays = nextOverlays;
    currentTombstones = nextTombstones;
    currentVoiceDirs = nextVoiceDirs;
    if (changed) {
      dirRealCache.clear();
      textCache.clear();
      voice?.close();
      voice = createVoiceServer(root, currentAssets, {voiceDirs: currentVoiceDirs});
    }
  }
  voice = createVoiceServer(root, currentAssets, {voiceDirs: currentVoiceDirs});
  await syncContext();
  const revision = await installedRevision(root);
  // 只有从工程目录直接启动的开发服务提供预览。发行版的同名接口由 service-runtime 管理。
  const notesFile=path.join(root,'docs','玩家更新日志.json');
  if (!mediaRoot && !getMediaContext && (await stat(notesFile).catch(()=>null))?.isFile()) {
    await syncDevelopmentStage(root).catch(error => console.error('[manosaba] 开发舞台同步失败', error.message));
    const {developmentJournal,canPreviewJournal}=await import('./development-journal.mjs');
    const journal=developmentJournal({notesFile,lockFile:path.join(root,'service-assets.json')});
    router.get('/setup',wrap(async (req,res)=>{
      res.set('Cache-Control','no-store').json({
        plugin:info.id,ready:true,development:true,manager:false,updates:await journal({preview:canPreviewJournal(req)}),
      });
    }));
    router.post('/media/check-updates',wrap(async (req,res)=>{
      res.set('Cache-Control','no-store').json({ok:true,updates:await journal({preview:canPreviewJournal(req),check:true})});
    }));
  }
  router.get('/status', wrap((_req, res) => res.set({'Cache-Control':'no-store','X-Manosaba-Voice-Version':voiceRuntimeVersion,'X-Manosaba-Revision':revision}).json(stageStatus)));
  function post(route, handler) {
    router.post(route, wrap(async (req, res) => {
      if (!req.is('application/json')) throw reject(400, 'Expected JSON object');
      validateRequest(req.body, Number(req.get('content-length')));
      const controller=new AbortController();
      res.once('close',()=>controller.abort());
      res.set('Cache-Control','no-store').json(await handler(requestDirectories(req,hostContext), req.body,controller.signal));
    }));
  }
  for (const [route, operation] of sessionRoutes(store)) post('/' + route, operation.run);
  for (const [route,handler] of Object.entries({config:directorConfig,save:saveDirectorConfig,models:listDirectorModels,test:testDirector,arrange:runDirector}))
    post('/director/'+route,handler);
  router.use('/resource', wrap(async (req, res) => {
    if (!['GET','HEAD'].includes(req.method)) { res.set('Allow','GET, HEAD').sendStatus(405); return; }
    const parts = splitResource(req.path);
    const [directory, file] = assetPath(parts);
    const resource = '/resource/' + parts.join('/');
    if (resource.startsWith('/resource/Audio/Voice/_bundled/')) {
      await syncContext();
      await voice(req, res, resource);
      return;
    }
    await syncContext();
    if (currentTombstones.has(resource)) { res.sendStatus(404); return; }
    // Compatibility for previously installed clients. The current UI uses
    // the system IME or Rime. The legacy file remains in the original media.
    const code = directory === 'preview' && !file.startsWith('assets/') && file !== 'js/manosaba-pinyin.json';
    // 增量补丁 Overlay 优先于基础包 .msbp 和基础包散图
    let overlayFull = null;
    if (!code && currentOverlays.length) {
      for (const ovRoot of currentOverlays) {
        try {
          overlayFull = await resourceFile(ovRoot, directory, file, resolveImage);
          break;
        } catch (err) {
          if (err.status !== 404 && err.code !== 'ENOENT' && err.code !== 'ENOTDIR') throw err;
        }
      }
    }
    if (!overlayFull && servePortrait && await servePortrait(req, res, currentAssets, resource)) return;
    if (!overlayFull && gallery && resource === '/resource/gallery.html') {
      res.set('Cache-Control','no-cache').type('html').send(gallery);
      return;
    }
    const webp = journalImages.has(resource);
    const bundled = webp || resource==='/resource/CharacterPreviews/newyear-2027.jpg';
    const full = overlayFull || await resourceFile(code || bundled ? root : currentAssets, directory, webp ? file+'.webp' : file, resolveImage);
    const ext = path.extname(file).toLowerCase();
    if (['.html','.css','.js','.json','.txt','.nani'].includes(ext)) {
      const isDataFile = (ext === '.json' || ext === '.txt' || ext === '.nani') && directory !== 'preview';
      const entry = await cachedTextResource(full, ext, isDataFile);
      res.set('ETag', entry.etag);
      res.set('Cache-Control', isDataFile ? 'private, max-age=300, must-revalidate' : 'no-cache');
      res.set('Vary', 'Accept-Encoding');
      if (etagMatches(req.get('if-none-match'), entry.etag)) {
        res.status(304).end();
        return;
      }
      if (ext === '.nani') res.type('text/plain; charset=utf-8');
      else res.type(ext);
      const useGzip = Boolean(entry.gzip && /\bgzip\b/i.test(req.get('accept-encoding') || ''));
      const payload = useGzip ? entry.gzip : entry.body;
      if (useGzip) res.set('Content-Encoding', 'gzip');
      res.set('Content-Length', String(payload.length));
      if (req.method === 'HEAD') res.status(200).end();
      else res.status(200).send(payload);
      return;
    }
    await new Promise((resolve, rejectFile) => res.sendFile(full, {maxAge:'7d'}, error => error ? rejectFile(error) : resolve()));
  }));
}

export function exit() { store.close(); voice?.close(); }
