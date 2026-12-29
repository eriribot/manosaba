// SillyTavern discovers this module at plugins/manosaba/index.mjs.
// Installation is a CLI operation, separate from all authenticated game APIs.
import {info, init as start, exit} from './resource/rolecard/tavern-server/index.mjs';
import {inspectMedia, lock} from './service-media.mjs';
import {serveCompactPortrait} from './tools/compact-portraits.mjs';
import {resolveMobileAsset} from './tools/mobile_webp_runtime.mjs';

export {info, exit};
export async function init(router) {
  const state = await inspectMedia().catch(() => ({ready:false,code:'invalid_media'}));
  const report = {plugin:info.id, build:lock.version, revision:lock.revision, ...state};
  router.get('/setup', (req, res) => {
    if (!req.user?.directories?.root) return res.sendStatus(401);
    res.set('Cache-Control','no-store').json(report);
  });
  if (!state.ready) {
    router.get('/status', (req, res) => {
      if (!req.user?.directories?.root) return res.sendStatus(401);
      res.set('Cache-Control','no-store').status(503).json(report);
    });
    return;
  }
  await start(router, {servePortrait:serveCompactPortrait, resolveImage:resolveMobileAsset});
}
