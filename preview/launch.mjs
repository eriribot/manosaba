import {spawn} from 'node:child_process';
import {setTimeout as delay} from 'node:timers/promises';
import {fileURLToPath} from 'node:url';

const standaloneUrl = 'http://127.0.0.1:8081/preview/manosaba.html';
const legacyUrl = 'http://127.0.0.1:8080/resource/stage/manosaba.html';
const tavernUrl = 'http://127.0.0.1:8000/';
async function isReady(url) {
  try {
    const response = await fetch(url, {signal:AbortSignal.timeout(1500)});
    return response.ok && (await response.text()).includes('js/manosaba-player.js');
  } catch {
    return false;
  }
}

async function ensureStage(url) {
  if (await isReady(url)) return;
  const {port} = new URL(url);
  const server = spawn(process.execPath, [fileURLToPath(new URL('serve.mjs', import.meta.url))], {
    env:{...process.env, PORT:port}, detached:true, windowsHide:true, stdio:'ignore'
  });
  server.unref();
  for (let attempt = 0; attempt < 30; attempt++) {
    if (await isReady(url)) return;
    await delay(200);
  }
  throw new Error(`魔裁舞台启动失败，请检查本机 ${port} 端口是否被占用。`);
}

function openInBrowser(url) {
  spawn('rundll32.exe', ['url.dll,FileProtocolHandler', url], {
    detached:true, windowsHide:true, stdio:'ignore'
  }).unref();
}

if (process.argv.includes('--tavern')) {
  const endpoint = new URL('/api/plugins/manosaba/status', tavernUrl);
  let response;
  try {
    response = await fetch(endpoint, {signal:AbortSignal.timeout(3000)});
  } catch {
    throw new Error('请先启动 SillyTavern，然后打开「魔裁百破」角色卡。');
  }
  // Authentication is completed in the user's browser.
  if (response.status !== 401 && response.status !== 403 &&
      (!response.ok || (await response.json().catch(() => null))?.storage !== 'chat')) {
    throw new Error('酒馆的魔裁存档插件尚未就绪，请确认已安装并重启酒馆。');
  }
  openInBrowser(tavernUrl);
} else if (process.argv.includes('--legacy')) {
  await Promise.all([ensureStage(legacyUrl), ensureStage(standaloneUrl)]);
  openInBrowser(legacyUrl);
} else {
  await ensureStage(standaloneUrl);
  openInBrowser(standaloneUrl);
}
