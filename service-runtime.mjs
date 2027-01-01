// 魔裁百破 SillyTavern 服务端插件入口。支持多档位（720 / full 双卷）、增量补丁 Overlay、独立语音目录与安全存储清理。
import {readFile} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import {PassThrough} from 'node:stream';
import path from 'node:path';
import {info, init as start, exit as stop} from './resource/rolecard/tavern-server/index.mjs';
import {
  lock, release, hostKind, inspectMedia, inspectEdition, getEditions, getEdition,
  activeEditionId, installedEdition, resolveLibrary, resolveVoicesRoot, resolveOverlay, inspectVoices,
  displayBaseLocation, storageSummary, pruneMedia, cleanOrphanTemps,
  locationPresets, validateAndSaveLocation,
} from './service-media.mjs';
import {
  transfers, localAvailable, remoteSource, resolveDownloadSource,
  fetchRemoteManifest, buildUpdatesPayload,
} from './service-transfer.mjs';
import {updateUserWorldbook, applyServiceUpdate, isRestartPending, resolveServiceMeta} from './service-updater.mjs';
import {serveCompactPortrait} from './tools/compact-portraits.mjs';
import {resolveMobileAsset} from './tools/mobile_webp_runtime.mjs';

export {info};
let transfer;
export function exit(){ transfer?.abort(); stop(); }
const loggedIn = req => Boolean(req.user?.directories?.root);
const isManager = req => Boolean(loggedIn(req) && req.user?.profile?.admin === true);

export async function init(router, hostContext, {requireHost, installation, androidLuker}) {
  let state = {ready: false, code: 'checking'};
  let active = false, checking = null;
  let writing = false, programUpdate = null;
  let mediaContext = {mediaRoot: null, overlayRoots: [], tombstones: new Set(), voiceDirs: []};
  let currentLib = await resolveLibrary();
  let currentVoicesRoot = await resolveVoicesRoot(currentLib);
  let currentEdition = await activeEditionId(currentLib);

  async function refreshOverlayAndVoices(editionId) {
    currentLib = await resolveLibrary();
    currentVoicesRoot = await resolveVoicesRoot(currentLib);
    const ed = await installedEdition(editionId,currentLib) || getEdition('720');
    const ov = await resolveOverlay(ed.profile, {lib: currentLib});
    mediaContext = {
      mediaRoot: path.join(currentLib, ed.baseId),
      overlayRoots: ov.overlayRoots,
      tombstones: ov.tombstones,
      voiceDirs: [currentVoicesRoot],
    };
    return ov;
  }

  async function check(requestedEdition) {
    if (checking) return checking;
    checking = (async () => {
      currentLib = await resolveLibrary();
      currentVoicesRoot = await resolveVoicesRoot(currentLib);
      await cleanOrphanTemps(currentLib).catch(() => {});
      const targetEd = requestedEdition && getEdition(requestedEdition)
        ? requestedEdition
        : await activeEditionId(currentLib);
      const next = await inspectMedia({edition: targetEd, lib: currentLib});
      if (next.ready) {
        currentEdition = targetEd;
        await refreshOverlayAndVoices(targetEd);
        if (!active) {
          const gallery = await readFile(new URL('./tools/media-gallery.html', import.meta.url), 'utf8');
          await start(router, {
            hostContext,
            servePortrait: serveCompactPortrait,
            resolveImage: resolveMobileAsset,
            mediaRoot: next.root,
            gallery,
            getMediaContext: () => mediaContext,
          });
          active = true;
        }
      }
      state = next;
    })().catch(err => {
      state = {ready: false, code: 'invalid_media', message: err.message};
    }).finally(() => { checking = null; });
    await checking;
  }

  transfer = transfers(requireHost, async editionId => {
    await check(editionId);
    if (editionId && !state.ready) throw Error(state.message || '资源安装后未能加载，请重新检查。');
  });

  const report = () => {
    const {root: _internalRoot, ...pub} = state || {};
    return {plugin: info.id, build: lock.version, revision: lock.revision, ...pub};
  };

  async function buildEditionsStatus() {
    const out = {};
    for (const id of Object.keys(getEditions())) {
      const ed=await installedEdition(id,currentLib);
      const st = await inspectEdition(id, {lib: currentLib});
      out[id] = {
        id,
        label: ed.label,
        baseId: ed.baseId,
        totalBytes: ed.totalBytes,
        count: ed.count,
        parts: ed.parts.length,
        ready: st.ready,
        local: !st.ready && await localAvailable(id),
        file: ed.parts.length === 1 ? ed.parts[0].name : `${lock.version}-${id} (${ed.parts.length} 卷)`,
        location: displayBaseLocation(currentLib, id, ed),
      };
    }
    return out;
  }

  router.get('/setup', async (req, res) => {
    if (!loggedIn(req)) return res.sendStatus(401);
    const manager = isManager(req);
    if (req.query?.progress === 'program' && manager) {
      return res.set('Cache-Control', 'no-store').json({...report(), manager, programUpdate, serverTime: Date.now()});
    }
    // Progress is polled while thousands of files are changing. Do not scan
    // editions, storage, voices or remote updates on the installer's hot path.
    if (req.query?.progress==='1' && transfer.busy()) {
      return res.set('Cache-Control','no-store').json({...report(),manager,busy:true,job:transfer.state(),serverTime:Date.now()});
    }
    // A deep check can unlink .update.part files. Only collect status while a writer owns the library.
    if (req.query?.check === '1' && !writing && !transfer.busy()) await check();
    const edMeta = await installedEdition(currentEdition,currentLib) || getEdition('720');
    const editions = await buildEditionsStatus();
    const remoteResult = await fetchRemoteManifest({cachedOnly:req.query?.check !== '1'});
    const overlay = await resolveOverlay(edMeta.profile, {lib: currentLib});
    const voices = await inspectVoices({lib: currentLib});
    const storage = manager ? await storageSummary({lib: currentLib, activeEdition: currentEdition}) : null;
    const presets = manager ? await locationPresets() : [];
    const dlSource = await resolveDownloadSource();
    const pendingPatches = overlay.patches.filter(p => !p.ready);
    const activeComponents = remoteResult?.manifest?.components || lock.components || {};
    const updates = {
      ...buildUpdatesPayload(remoteResult),
      restartRequired: isRestartPending(),
      components: {
        service: manager ? await resolveServiceMeta(remoteResult?.manifest) : null,
        worldbook: activeComponents.worldbook || null,
      },
      pendingPatchesCount: pendingPatches.length,
      pendingPatchesBytes: pendingPatches.reduce((a, b) => a + (b.bytes || 0), 0),
    };
    res.set('Cache-Control', 'no-store').json({
      ...report(),
      manager,
      busy: transfer.busy(),
      programUpdate: manager ? programUpdate : undefined,
      location: manager ? displayBaseLocation(currentLib, currentEdition, edMeta) : undefined,
      libraryPath: manager ? currentLib : undefined,
      locationLockedByEnv: Boolean(process.env.MANOSABA_MEDIA_HOME),
      locationPresets: presets,
      host: androidLuker ? '安卓 Luker' : hostKind,
      file: edMeta.parts.length === 1 ? edMeta.parts[0].name : `${lock.version}-${currentEdition} (${edMeta.parts.length} 卷)`,
      bytes: edMeta.totalBytes,
      activeEdition: currentEdition,
      editions,
      patches: overlay.patches.map(({root: _r, tombstonesList: _t, ...rest}) => rest),
      voices: {
        total: voices.total,
        totalBytes: voices.totalBytes,
        installed: voices.installed,
        installedBytes: voices.installedBytes,
        ready: voices.ready,
      },
      storage: storage ? {
        freeBytes: storage.freeBytes,
        activeBytes: storage.activeBytes,
        voicesBytes: storage.voicesBytes,
        staleEditionsBytes: storage.staleEditionsBytes,
        stalePatchesBytes: storage.stalePatchesBytes,
        tempBytes: storage.tempBytes,
        reclaimableBytes: storage.reclaimableBytes,
        downloadZipsBytes: storage.downloadZipsBytes,
        downloadZipsCount: storage.downloadZips.length,
      } : null,
      local: manager && !state.ready && await localAvailable(currentEdition),
      download: manager && Boolean(dlSource.url),
      downloadSourceMode: dlSource.mode,
      updates,
      job: transfer.state(),
    });
  });

  router.get('/status', (req, res, next) => {
    if (!loggedIn(req)) return res.sendStatus(401);
    if (!state.ready) return res.set('Cache-Control', 'no-store').status(503).json(report());
    next();
  });

  function authorized(req, res, personal = false) {
    if (!loggedIn(req)) { res.sendStatus(401); return false; }
    if (!personal && !isManager(req)) {
      res.status(403).json({error: 'forbidden', message: '需要酒馆管理员权限才能修改主机共享资源或程序。'});
      return false;
    }
    return true;
  }

  // Take the slot before the first await. Media transfers keep their own lock
  // after /start returns. Upload continuation and read-only status stay available.
  function registerWrite(route, handler, {personal = false} = {}) {
    router.post(route, async (req, res) => {
      if (!authorized(req, res, personal)) return;
      if (writing || transfer.busy()) {
        return res.status(409).json({error: 'busy', message: '已有安装或更新任务正在进行，请等待完成。'});
      }
      writing = true;
      try {
        if (checking) await checking;
        return await handler(req, res);
      } finally {
        writing = false;
      }
    });
  }

  let upload;
  const chunkSize = 4 * 1024 * 1024;
  function refreshTimeout(session) {
    clearTimeout(session.timer);
    session.timer = setTimeout(() => { session.stream.destroy(); }, 90000);
    session.timer.unref();
  }

  registerWrite('/media/start', async (req, res) => {
    const kind = req.body?.from;
    if (!['local', 'download', 'upload'].includes(kind)) {
      return res.status(400).json({error: 'source', message: '未知的安装来源'});
    }
    const target = ['edition', 'patches', 'voices'].includes(req.body?.target) ? req.body.target : 'edition';
    const editionId = typeof req.body?.edition === 'string' && getEdition(req.body.edition)
      ? req.body.edition : '720';
    const voiceScope = ['all', 'act01', 'act02'].includes(req.body?.voiceScope) ? req.body.voiceScope : 'all';
    const url = typeof req.body?.url === 'string' ? req.body.url.trim() : '';
    if (kind === 'download') {
      const resolved = await resolveDownloadSource(url || undefined);
      if (!resolved.url) {
        return res.status(400).json({error: 'source', message: '请提供有效的 HTTP(S) 资源下载地址，或设置 MANOSABA_MEDIA_URL'});
      }
    }
    if (kind === 'upload') {
      const edMeta = getEdition(editionId);
      if (!edMeta || edMeta.parts.length > 1) {
        return res.status(400).json({error: 'source', message: '多卷满血资源请用下载目录导入或 URL 下载'});
      }
      const session = upload = {id: randomUUID(), offset: 0, stream: new PassThrough(), writing: false, total: edMeta.totalBytes};
      refreshTimeout(session);
      void transfer.run('upload', session.stream, {edition: editionId, target: 'edition'}).catch(() => {}).finally(() => {
        clearTimeout(session.timer);
        session.stream.destroy();
        if (upload === session) upload = null;
      });
      return res.set('Cache-Control', 'no-store').status(202).json({upload: session.id, chunkSize});
    }
    void transfer.run(kind, url, {edition: editionId, target, voiceScope}).catch(() => {});
    res.status(202).json({started: true, edition: editionId, target});
  });

  router.post('/media/file', async (req, res) => {
    if (!authorized(req, res)) return;
    const session = upload;
    if (!req.is('application/octet-stream') || !session || session.writing || session.stream.destroyed ||
      req.get('X-Manosaba-Upload') !== session.id || session.offset >= session.total) {
      return res.status(400).json({error: 'wrong_file', message: '上传会话已失效，请重新选择文件'});
    }
    session.writing = true;
    refreshTimeout(session);
    try {
      let n = 0;
      for await (const bytes of req) {
        n += bytes.length;
        await new Promise((resolve, reject) => session.stream.write(bytes, err => err ? reject(err) : resolve()));
      }
      session.offset += n;
      if (session.offset >= session.total) {
        clearTimeout(session.timer);
        session.stream.end();
      }
      res.status(200).json({received: session.offset});
    } catch (err) {
      session.stream.destroy();
      if (!res.destroyed) res.status(422).json({error: 'transfer_failed', message: err.message});
    } finally { session.writing = false; }
  });

  registerWrite('/media/location', async (req, res) => {
    try {
      const targetPath = req.body?.path;
      const saved = await validateAndSaveLocation(targetPath);
      currentLib = saved.library;
      currentVoicesRoot = saved.voicesRoot;
      await check();
      res.set('Cache-Control', 'no-store').json({
        ok: true,
        libraryPath: saved.library,
        voicesRoot: saved.voicesRoot,
        freeBytes: saved.freeBytes,
      });
    } catch (err) {
      res.status(400).json({error: 'location_invalid', message: err.message});
    }
  });

  router.post('/media/check-updates', async (req, res) => {
    if (!loggedIn(req)) return res.sendStatus(401);
    const manager = isManager(req);
    const edMeta = await installedEdition(currentEdition,currentLib) || getEdition('720');
    const url = manager && typeof req.body?.url === 'string' ? req.body.url.trim() : undefined;
    const remoteResult = await fetchRemoteManifest({force: true, url});
    const overlay = await resolveOverlay(edMeta.profile, {lib: currentLib});
    const pendingPatches = overlay.patches.filter(p => !p.ready);
    const activeComponents = remoteResult?.manifest?.components || lock.components || {};
    const updates = {
      ...buildUpdatesPayload(remoteResult),
      restartRequired: isRestartPending(),
      components: {
        service: manager ? await resolveServiceMeta(remoteResult?.manifest) : null,
        worldbook: activeComponents.worldbook || null,
      },
      pendingPatchesCount: pendingPatches.length,
      pendingPatchesBytes: pendingPatches.reduce((a, b) => a + (b.bytes || 0), 0),
    };
    res.set('Cache-Control', 'no-store').json({
      ok: true,
      updates,
      patches: overlay.patches.map(({root: _r, tombstonesList: _t, ...rest}) => rest),
    });
  });

  // 个人世界书只写当前登录账号的 directories.worlds；元数据一律来自服务端权威清单。
  registerWrite('/media/update-worldbook', async (req, res) => {
    try {
      const body = req.body && typeof req.body === 'object' ? req.body : {};
      const manager = isManager(req);
      const url = manager && typeof body.url === 'string' ? body.url.trim() : undefined;
      const remoteResult = await fetchRemoteManifest({force: false});
      const wbMeta = remoteResult?.manifest?.components?.worldbook || lock.components?.worldbook || null;
      if (!wbMeta) return res.status(404).json({error: 'no_worldbook_meta', message: '未找到可用的世界书更新清单。'});
      const result = await updateUserWorldbook({
        userDirs: req.user.directories,
        worldName: body.worldName || wbMeta.worldName,
        incomingMeta: wbMeta,
        sourceUrl: url,
        forceOverwrite: Boolean(body.forceOverwrite),
        restoreEmpty: body.restoreEmpty === true,
      });
      res.set('Cache-Control', 'no-store').json(result);
    } catch (err) {
      res.status(400).json({error: 'worldbook_update_failed', message: err.message});
    }
  }, {personal: true});

  // 共享程序与服务自更新：强制管理员，serviceRoot 与 serviceMeta 一律由服务端权威确定。
  registerWrite('/media/update-service', async (req, res) => {
    const startedAt = Date.now();
    const progress = ({phase, done, total}) => {
      programUpdate = {phase, done, total, startedAt, updatedAt: Date.now()};
    };
    progress({phase: 'manifest'});
    try {
      const body = req.body && typeof req.body === 'object' ? req.body : {};
      const url = typeof body.url === 'string' ? body.url.trim() : undefined;
      const remoteResult = await fetchRemoteManifest({force: false});
      const svcMeta = await resolveServiceMeta(remoteResult?.manifest);
      if (!svcMeta) return res.status(404).json({error: 'no_service_meta', message: '缺少配套发布清单。离线更新请将 release-manifest.json 和程序 ZIP 放到服务端 index.mjs 旁。'});
      const result = await applyServiceUpdate({
        installation,
        userDirs: req.user.directories,
        serviceMeta: svcMeta,
        progress,
        sourceUrl: url,
        requireHost,
        syncExtension: body.syncExtension !== false,
      });
      res.set('Cache-Control', 'no-store').json(result);
    } catch (err) {
      res.status(400).json({error: 'service_update_failed', message: err.message});
    } finally {
      programUpdate = null;
    }
  });

  registerWrite('/media/cleanup', async (req, res) => {
    try {
      const body = req.body && typeof req.body === 'object' ? req.body : {};
      const result = await pruneMedia({
        lib: currentLib,
        dryRun: Boolean(body.dryRun),
        pruneStale: body.pruneStale !== false,
        pruneTemps: body.pruneTemps !== false,
        deleteDownloads: Boolean(body.deleteDownloads),
        cleanVoices: Boolean(body.cleanVoices),
        activeEdition: currentEdition,
        beforeDelete: async () => {
          if (body.cleanVoices) await refreshOverlayAndVoices(currentEdition);
        },
      });
      await check(currentEdition);
      res.set('Cache-Control', 'no-store').json(result);
    } catch (err) {
      res.status(500).json({error: 'cleanup_failed', message: err.message});
    }
  });

  await check();
}
