// Compact ZIP only. Join pre-compressed PNG blocks without inflating a full RGBA bitmap.
// A loose PNG/WebP always wins. The same sheet can be opened offline from gallery.html.
import {createHash} from 'node:crypto';
import {lstat, readFile, realpath} from 'node:fs/promises';
import path from 'node:path';

const route = /^\/resource\/Characters\/(creature[a-z]+)\/(\d+(?:[-_]\d+)?)\.png(?:\.webp)?$/;
const framesTag = Buffer.from('<script type="application/json" id="frames">');
const partsTag = Buffer.from('<script type="application/octet-stream" id="parts">');
const limit = 32 * 1024 * 1024;
let cached;

async function optionalStat(file) {
  try { return await lstat(file); }
  catch (err) { if (err.code !== 'ENOENT' && err.code !== 'ENOTDIR') throw err; }
}

async function readSheet(file, size) {
  const buf = await readFile(file);
  if(file.endsWith('.msbp')) {
    if (buf.length !== size || buf.length < 12 || buf.toString('ascii',0,8)!=='MSBP001\n') throw Error('Invalid portrait data');
    const end=12+buf.readUInt32LE(8);
    if(end>1024*1024 || end>=size) throw Error('Invalid portrait index');
    return {frames:JSON.parse(buf.toString('utf8',12,end)),data:buf.subarray(end),binary:true};
  }
  const a = buf.indexOf(framesTag);
  const b = buf.indexOf('</script>', a);
  const c = buf.indexOf(partsTag, b);
  const d = buf.indexOf('</script>', c);
  if (buf.length !== size || a < 0 || b <= a || c <= b || d <= c || b - a > 1024 * 1024) {
    throw Error('Invalid portrait sheet');
  }
  const frames = JSON.parse(buf.toString('utf8', a + framesTag.length, b));
  return {frames, data:buf.subarray(c + partsTag.length, d)};
}

function assemble(data, frame, binary) {
  if (!Array.isArray(frame.chunks) || frame.chunks.length > 1024) throw Error('Invalid portrait frame');
  let bytes = 0;
  const parts = frame.chunks.map(([offset, size]) => {
    if (!Number.isSafeInteger(offset) || !Number.isSafeInteger(size) ||
        offset < 0 || size < 1 || offset + size > data.length || (bytes += size) > limit) {
      throw Error('Invalid portrait slice');
    }
    return binary ? data.subarray(offset, offset+size) : Buffer.from(data.toString('ascii', offset, offset + size), 'base64');
  });
  const png = Buffer.concat(parts);
  if (png.length !== frame.size || createHash('sha256').update(png).digest('hex') !== frame.sha256) {
    throw Error('Portrait checksum mismatch');
  }
  return png;
}

export async function serveCompactPortrait(req, res, root, url) {
  const match = route.exec(url);
  if (!match || !['GET','HEAD'].includes(req.method)) return false;
  const [, folder, id] = match;
  const dir = path.join(root, 'resource', 'Characters', folder);
  const png = path.join(dir, id + '.png');
  if (await optionalStat(png) || await optionalStat(png + '.webp')) return false;
  const binaryFile=path.join(dir,'portraits.msbp');
  const file = await optionalStat(binaryFile) ? binaryFile : path.join(dir, 'portraits.html');
  const info = await optionalStat(file);
  if (!info || !info.isFile() || info.size > limit || await realpath(file) !== file) return false;
  if (!cached || cached.file !== file || cached.size !== info.size || cached.time !== info.mtimeMs) {
    const loaded = readSheet(file, info.size);
    cached = {file, size:info.size, time:info.mtimeMs, loaded};
    loaded.catch(() => { if (cached?.loaded === loaded) cached = undefined; });
  }
  const {frames, data, binary} = await cached.loaded;
  if (!Object.hasOwn(frames, id)) return false;
  const frame = frames[id];
  const bytes = assemble(data, frame, binary);
  const tag = '"' + frame.sha256 + '"';
  const headers = {'Content-Type':'image/png', ETag:tag, 'Cache-Control':'private, no-cache',
                   'Accept-Ranges':'bytes', 'X-Content-Type-Options':'nosniff'};
  if (req.headers['if-none-match'] === tag) {
    res.writeHead(304, headers).end();
    return true;
  }
  let start = 0, end = bytes.length - 1;
  const range = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range || '');
  if (range) {
    if (range[1]) {
      start = Number(range[1]);
      if (range[2]) end = Math.min(Number(range[2]), end);
    } else start = Math.max(0, bytes.length - Number(range[2]));
    if (start > end) {
      res.writeHead(416, {'Content-Range':'bytes */' + bytes.length}).end();
      return true;
    }
    headers['Content-Range'] = 'bytes ' + start + '-' + end + '/' + bytes.length;
  }
  headers['Content-Length'] = end - start + 1;
  res.writeHead(range ? 206 : 200, headers);
  res.end(req.method === 'HEAD' ? undefined : bytes.subarray(start, end + 1));
  return true;
}
