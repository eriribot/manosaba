// node --experimental-vm-modules preview/verify/tavern-server/media-host-paths.mjs [service root]
// This checks path selection only. It does not exercise Termux storage permissions.
import assert from 'node:assert/strict';
import {createContext, SourceTextModule, SyntheticModule} from 'node:vm';
import {readFile} from 'node:fs/promises';
import path from 'node:path';
import {pathToFileURL} from 'node:url';

const code = process.argv[2] ? pathToFileURL(path.resolve(process.argv[2], 'service-media.mjs'))
  : new URL('../../../service-media.mjs', import.meta.url);
const source = await readFile(code, 'utf8');
const lock = JSON.parse(await readFile(new URL('service-assets.json', code), 'utf8'));
const folder = lock.version + '-720-' + lock.packages[0].sha256.slice(0,12);
const name = lock.packages[0].name;
const home = '/data/data/com.termux/files/home';
const library = home + '/.local/share/manosaba/resources';
const inbox = home + '/storage/downloads';
const cases = [
  ['android', {TERMUX_VERSION:'test'}, '安卓 Termux', home, library, inbox],
  ['linux', {PREFIX:'/data/data/com.termux/files/usr'}, '安卓 Termux', home, library, inbox],
  ['linux', {}, '酒馆主机', '/test', '/test/.local/share/manosaba/resources', '/test/Downloads'],
  ['win32', {LOCALAPPDATA:'D:\\AppData\\Local'}, 'Windows', 'C:\\Player',
    'D:\\AppData\\Local\\Manosaba\\resources', 'C:\\Player\\Downloads'],
  ['android', {TERMUX_VERSION:'test', MANOSABA_MEDIA_HOME:'/test/library', MANOSABA_DOWNLOAD_DIR:'/test/inbox'},
    '安卓 Termux', home, '/test/library', '/test/inbox']
];

for (const [platform, env, kind, userHome, stored, download] of cases) {
  const paths = platform === 'win32' ? path.win32 : path.posix;
  const context = createContext({process:{platform,env}, URL});
  const mod = new SourceTextModule(source, {context, initializeImportMeta(meta){meta.url=code.href;}});
  await mod.link(async spec => {
    const impl = spec === 'node:path' ? {default:paths} :
      spec === 'node:os' ? {homedir:()=>userHome} : await import(spec);
    return new SyntheticModule(Object.keys(impl), function(){
      for(const k of Object.keys(impl)) this.setExport(k,impl[k]);
    }, {context});
  });
  await mod.evaluate();
  const {root,hostKind,downloadsFile,displayLocation} = mod.namespace;
  assert.equal(hostKind,kind);
  assert.equal(root,paths.join(stored,folder));
  assert.equal(downloadsFile,paths.join(download,name));
  if(env.MANOSABA_MEDIA_HOME) assert.equal(displayLocation,'服主指定的资源目录');
  else assert.equal(displayLocation, (platform==='win32' ? '%LOCALAPPDATA%/Manosaba/resources/'
    : '~/.local/share/manosaba/resources/')+folder);
  console.log(JSON.stringify({simulated:true,platform,hostKind,root,downloadsFile,displayLocation}));
}
