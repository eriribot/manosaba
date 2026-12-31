// 仅在 Luker 宿主启用。普通酒馆仍由原路由直接读写 worlds/。
import {mkdtemp, readFile, rm, writeFile} from 'node:fs/promises';
import path from 'node:path';
import {isDeepStrictEqual} from 'node:util';

async function snapshot(store, owner, name) {
  const canonical = await store.resolveName(owner, name);
  // 2.10 的插件接口仅公开 get/save，2.11 的 read 还能区分损坏文件。已有同名记录却读不出内容时停止。
  const record = store.read ? await store.read(owner, name) : await store.get(owner, name).then(value=>({
    exists:value!=null,valid:value!=null,value,
  }));
  if (canonical == null && record?.exists === false) return null;
  if (canonical !== name || !record?.valid || !record.value?.entries ||
      typeof record.value.entries !== 'object') {
    throw Error('无法核对 Luker 中的世界书，请先在酒馆中确认书名与内容。');
  }
  return structuredClone(record.value);
}

function worldbookHandler(host, handler) {
  const pending = new Set();
  return async (req, res) => {
    const dirs = req.user?.directories;
    if (!dirs?.root) return res.sendStatus(401);
    const owner = host?.users?.fromRequest?.(req);
    if (!owner?.handle || owner.handle !== req.user.profile?.handle || owner.directories?.root !== dirs.root) {
      return res.sendStatus(403);
    }
    const store = host.storage?.worldInfo;
    const legacyStore = !store?.read && typeof store?.get==='function' && typeof store?.save==='function';
    if (!store?.resolveName || (!legacyStore && (!store.read || !host.worldInfo?.saveWorldInfo)) || !host.sync?.runGatedWrite) {
      return res.status(503).json({message: '当前 Luker 未提供世界书接口，未写入。'});
    }
    const name = req.body?.worldName ?? '魔裁百破 · 酒馆演出';
    if (typeof name !== 'string' || !name || name !== name.trim() || /[\\/:*?"<>|\x00-\x1f]/u.test(name) ||
        name === '.' || name === '..' || req.body?.forceOverwrite) {
      return res.status(400).json({message: '请使用有效书名并保留自改条目。'});
    }
    if (pending.has(owner.handle)) return res.status(409).json({message: '当前账号正在同步世界书。'});
    pending.add(owner.handle);
    let worlds;
    try {
      // 让原更新器在临时副本上完成清单校验、备份与三方合并。真实账号根目录仍用于备份。
      const before = await snapshot(store, owner, name);
      worlds = await mkdtemp(path.resolve(dirs.root, '.manosaba-book-'));
      const target = path.join(worlds, name + '.json');
      if (before) await writeFile(target, JSON.stringify(before));
      const user = {...req.user, directories: {...dirs, worlds}};
      const result = {
        code: 200, set() { return this; },
        status(code) { this.code = code; return this; },
        sendStatus(code) { this.code = code; },
        json(data) { this.data = data; },
      };
      await handler({user, body: {...req.body, worldName: name}}, result);
      if (result.code !== 200) return res.status(result.code).json(result.data || {message: '同步失败。'});
      const data = result.data;
      if (!data?.ok || data.worldName !== name || data.targetFile !== target) throw Error('更新结果与目标书名不符。');
      const next = JSON.parse(await readFile(target, 'utf8'));
      // Luker 分开保存文件标识和显示名。新副本不能沿用发布包里另一份书的标题。
      next.name = before?.name || name;
      // 下载期间不占用宿主写锁。等到写入时才重新确认原书，保存时复用同一把锁。
      const committed = await host.sync.runGatedWrite(owner, async () => {
        if (!isDeepStrictEqual(before, await snapshot(store, owner, name))) return false;
        if (legacyStore) {
          await store.save(owner,name,next);
        } else {
          const saved = await host.worldInfo.saveWorldInfo(owner, name, next, {syncGate: false});
          if (!saved?.ok || saved.name!==name) throw Error('无法确认 Luker 已保存更新，请重新打开世界书核对。');
        }
        if (!isDeepStrictEqual(next, await snapshot(store, owner, name))) {
          throw Error('无法确认 Luker 已保存更新，请重新打开世界书核对。');
        }
        return true;
      });
      if (!committed) return res.status(409).json({message: '同步期间世界书又有修改，请重新同步。'});
      const {targetFile, ...summary} = data;
      return res.set('Cache-Control', 'no-store').json(summary);
    } catch (error) {
      return res.status(400).json({error: 'worldbook_update_failed', message: error.message});
    } finally {
      pending.delete(owner.handle);
      if (worlds) await rm(worlds, {recursive: true, force: true});
    }
  };
}

// 独立包装注册接口，避免修改酒馆共享的 router、请求或其他插件的路由。
const wrapped = new WeakSet();
export function lukerRoutes(router, host) {
  // 已装 r9 的入口可能已调用过一次。重复包装会让内层误读临时目录。
  if (wrapped.has(router)) return router;
  const routes = {
    get: (...args) => router.get(...args),
    use: (...args) => router.use(...args),
    post(route, handler, ...rest) {
      return router.post(route, route === '/media/update-worldbook' ? worldbookHandler(host, handler) : handler, ...rest);
    },
  };
  wrapped.add(routes);
  return routes;
}
