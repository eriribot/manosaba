import { randomUUID } from 'node:crypto';
import { constants } from 'node:fs';
import { chmod, copyFile, lstat, mkdir, readFile, readlink, realpath, rename, rm, stat, symlink, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { isDeepStrictEqual } from 'node:util';

const source = fileURLToPath(new URL('./tavern-server', import.meta.url));

async function mountPlugin(host, distribution) {
  const target = path.join(host,'plugins','manosaba');
  const resolved = await realpath(distribution ? fileURLToPath(new URL('../../', import.meta.url)) : source);
  if (distribution && !(await stat(path.join(resolved, 'index.mjs'))).isFile()) throw Error('缺少独立服务入口。');
  await mkdir(path.dirname(target),{recursive:true});
  const entry = await lstat(target).catch(error => { if (error.code !== 'ENOENT') throw error; });
  if (!entry) {
    await symlink(resolved,target,process.platform === 'win32' ? 'junction' : 'dir');
    return true;
  }
  if (await realpath(target).catch(() => null) === resolved) return false;
  const previous = entry.isSymbolicLink() ? path.resolve(path.dirname(target),await readlink(target)) : '';
  if (distribution || !previous.endsWith(path.join(path.sep,'resource','rolecard','tavern-server'))) {
    throw new Error('酒馆 plugins/manosaba 已属于其他安装，位置为 '+target);
  }
  const next = target+'.'+randomUUID()+'.tmp';
  try {
    await symlink(resolved,next,process.platform === 'win32' ? 'junction' : 'dir');
    await rename(next,target);
  } finally { await rm(next,{force:true}); }
  return true;
}

export async function installServer(directory, {distribution = false} = {}) {
  const host = await realpath(directory);
  if (!(await stat(path.join(host,'src','plugin-loader.js'))).isFile()) throw new Error('找不到酒馆插件加载器。');
  const yaml = createRequire(path.join(host,'package.json'))('yaml');
  const configPath = path.join(host,'config.yaml');
  const existing = await realpath(configPath).catch(error => { if (error.code !== 'ENOENT') throw error; });
  const original = await readFile(existing || path.join(host,'default','config.yaml'),'utf8');
  const doc = yaml.parseDocument(original);
  if (doc.errors.length || !yaml.isMap(doc.contents)) throw new Error('无法读取酒馆 config.yaml 的顶层配置。');
  const config = doc.toJS();
  const key = 'enableServerPlugins';
  let next = original;
  if (config[key] !== true) {
    const value = doc.get(key,true);
    if (value?.range) {
      next = original.slice(0,value.range[0])+'true'+original.slice(value.range[1]);
    } else if (!doc.contents.flow && !doc.has(key)) {
      const start = doc.contents.range[0];
      next = original.slice(0,start)+key+': true'+(original.includes('\r\n')?'\r\n':'\n')+original.slice(start);
    } else {
      doc.set(key,true);
      next = String(doc);
    }
    if (!isDeepStrictEqual(yaml.parse(next),{...config,[key]:true})) {
      throw new Error('config.yaml 通过 YAML 引用共用了插件开关，无法单独修改该项。');
    }
  }
  const mounted = await mountPlugin(host, distribution);
  if (!existing || next !== original) {
    const dest = existing || configPath;
    const temporary = dest+'.'+randomUUID()+'.tmp';
    const mode = existing ? (await stat(dest)).mode & 0o777 : 0o600;
    try {
      await writeFile(temporary,next,{flag:'wx',mode});
      await chmod(temporary,mode);
      if (existing) {
        if (await readFile(dest,'utf8') !== original) throw new Error('酒馆配置刚刚被修改，请重新启动。');
        await copyFile(dest,dest+'.manosaba.bak',constants.COPYFILE_EXCL).catch(error => { if (error.code !== 'EEXIST') throw error; });
      }
      await rename(temporary,dest);
    } finally { await rm(temporary,{force:true}); }
  }
  return {host, config:{...config,[key]:true}, changed:mounted || !existing || next !== original};
}

if (process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url) {
  if (process.argv.length !== 3) throw new Error('用法：node install-server.mjs <SillyTavern 根目录>');
  const {host,changed} = await installServer(process.argv[2]);
  console.log(changed ? '舞台插件已挂载并启用，启动酒馆后生效。' : '舞台插件已挂载并启用。',host);
}
