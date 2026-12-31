// 酒馆先读取插件信息，再把宿主上下文传给 init。资源目录须在加载运行模块前确定。
import {createRequire} from 'node:module';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {serviceHost} from './resource/rolecard/tavern-server/host.mjs';
export {info} from './resource/rolecard/tavern-server/index.mjs';

let runtime;
export async function init(router, hostContext) {
  // r5–r9 的 Luker 更新器会改写这一行，并把本文件装为 service-entry.mjs。
  const requireHost = createRequire(path.resolve('package.json'));
  const legacy = path.basename(fileURLToPath(import.meta.url)) === 'service-entry.mjs';
  let options = {installation: 'node', requireHost};
  if (serviceHost({context:hostContext, legacy}) === 'luker') {
    const {prepareLuker} = await import('./service-luker.mjs');
    const luker = await prepareLuker(router, hostContext, legacy);
    if (luker) {
      router = luker.router;
      options = {installation: legacy ? 'luker-legacy' : 'luker', requireHost: luker.requireHost,
        androidLuker:luker.android};
    }
  }
  runtime = await import('./service-runtime.mjs');
  return runtime.init(router, hostContext, options);
}

export function exit() { return runtime?.exit(); }
