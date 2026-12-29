import http from 'node:http';
import {createReadStream} from 'node:fs';
import {realpath, stat} from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {pipeline} from 'node:stream/promises';
import {createVoiceServer,voiceRuntimeVersion} from './voice-server.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const port = Number(process.env.PORT || 8081);
const homepage = '/preview/manosaba.html';
const voice = createVoiceServer(root);
const mime = {
  '.html':'text/html; charset=utf-8', '.css':'text/css', '.js':'text/javascript',
  '.json':'application/json', '.nani':'text/plain; charset=utf-8', '.txt':'text/plain; charset=utf-8',
  '.png':'image/png', '.jpg':'image/jpeg', '.webp':'image/webp', '.ico':'image/x-icon',
  '.mp3':'audio/mpeg', '.wav':'audio/wav', '.ogg':'audio/ogg', '.mp4':'video/mp4',
  '.otf':'font/otf', '.woff2':'font/woff2'
};
const inside = file => {
  const rel = path.relative(root, file);
  return rel !== '..' && !rel.startsWith('..' + path.sep) && !path.isAbsolute(rel);
};

async function serve(req, res) {
  if (!['GET','HEAD'].includes(req.method)) return res.writeHead(405, {Allow:'GET, HEAD'}).end();
  let url;
  try { url = decodeURIComponent(new URL(req.url, 'http://localhost').pathname); }
  catch { return res.writeHead(400).end(); }
  if (url === '/favicon.ico') return res.writeHead(204).end();
  if (url === '/') return res.writeHead(302, {Location:homepage}).end();
  if (url === homepage) res.setHeader('X-Manosaba-Voice-Version',voiceRuntimeVersion);
  if (!/^\/(preview|resource)\//.test(url) || /[\\:\0]/.test(url) || url.split('/').includes('..')) return res.writeHead(404).end();
  if (await voice(req,res,url)) return;
  const file = await realpath(path.join(root, url));
  if (!inside(file)) return res.writeHead(403).end();
  const info = await stat(file);
  if (!info.isFile()) return res.writeHead(404).end();
  const headers = {'content-type':mime[path.extname(file).toLowerCase()] || 'application/octet-stream',
    'cache-control':'no-store', 'accept-ranges':'bytes'};
  let start = 0, end = info.size - 1;
  const range = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range || '');
  if (range) {
    if (range[1]) {
      start = Number(range[1]);
      if (range[2]) end = Math.min(end, Number(range[2]));
    } else if (range[2]) start = Math.max(0, info.size - Number(range[2]));
    if ((!range[1] && !range[2]) || start > end) return res.writeHead(416, {'content-range':'bytes */'+info.size}).end();
    headers['content-range'] = 'bytes '+start+'-'+end+'/'+info.size;
  }
  headers['content-length'] = end - start + 1;
  res.writeHead(range ? 206 : 200, headers);
  if (req.method === 'HEAD' || !info.size) return res.end();
  await pipeline(createReadStream(file, {start,end}), res);
}

http.createServer((req,res) => serve(req,res).catch(error => {
  if (!res.headersSent) res.writeHead(error.code === 'ENOENT' || error.code === 'ENOTDIR' ? 404 : 500).end();
  else if (!res.destroyed) res.destroy();
})).listen(port,'127.0.0.1',function () {
  console.log('http://127.0.0.1:'+this.address().port+homepage);
});
