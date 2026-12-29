// Character-local Tavern Helper script. The only source is this card's ZIP.
// A player's explicit button click verifies the bytes and starts one download.
(() => {
  'use strict';
  const label = '下载服务扩展';
  const expected = '__SERVICE_SHA256__';
  const filename = 'manosaba-node-v__SERVICE_VERSION__.zip';
  const host = window.parent.document;
  let dialog, href, busy = false;
  function close() {
    if (href) URL.revokeObjectURL(href);
    href = null;
    dialog?.remove();
    dialog = null;
  }
  function put(tag, text) {
    const el = host.createElement(tag);
    el.textContent = text;
    dialog.append(el);
    return el;
  }
  function help() {
    close();
    dialog = host.createElement('dialog');
    dialog.setAttribute('aria-label','魔裁服务扩展');
    dialog.style.cssText = 'width:min(440px,92vw);max-height:86dvh;overflow:auto;padding:22px;border:1px solid #987b65;border-radius:12px;background:#211b20;color:#fff1de;line-height:1.55;text-align:left;font:15px/1.55 system-ui;';
    const exit = put('button','关闭');
    exit.type = 'button';
    exit.style.cssText = 'float:right;color:inherit;background:transparent;padding:4px 12px;cursor:pointer;border:1px solid #987b65;border-radius:6px';
    exit.addEventListener('click', close);
    put('strong','魔裁百破 · 本地服务').style.fontSize = '18px';
    const status = put('p','正在核对卡内程序包…');
    status.setAttribute('role','status');
    put('p','只连接他人酒馆时，请交给服主安装。已有可运行的舞台可直接关闭。');
    put('p','自建酒馆请在运行酒馆的设备上解压程序包，另备同版资源包。打开 INSTALL.md，先检查，再由服主执行安装。此按钮不会改配置或重启酒馆。');
    host.body.append(dialog);
    dialog.addEventListener('cancel',close);
    dialog.showModal();
    return status;
  }
  window.addEventListener('pagehide',close);
  eventOn(getButtonEvent(label), async () => {
    if (busy) return;
    busy = true;
    const status = help();
    try {
      const item = getScriptTrees({type:'character'}).find(x => x.type === 'script' && x.id === getScriptId());
      const payload = item?.data?.archive;
      if (typeof payload !== 'string' || payload.length > 6 * 1024 * 1024) throw Error('卡内程序包缺失或不完整，请重新导入带安装按钮的原始 PNG。');
      if (!window.crypto?.subtle) throw Error('请在本机 127.0.0.1 或 HTTPS 打开酒馆，以便核对下载文件。');
      const raw = atob(payload);
      const bytes = new Uint8Array(raw.length);
      for (let i=0; i<raw.length; i++) bytes[i] = raw.charCodeAt(i);
      const hash = await crypto.subtle.digest('SHA-256', bytes);
      const actual = Array.from(new Uint8Array(hash), n => n.toString(16).padStart(2, '0')).join('');
      if (!dialog?.isConnected) return;
      if (actual !== expected || bytes[0] !== 80 || bytes[1] !== 75) throw Error('程序包校验失败，已取消下载。请改用完整的原始卡。');
      href = URL.createObjectURL(new Blob([bytes], {type:'application/zip'}));
      status.textContent = '校验通过，已请求下载 ' + filename + '。若浏览器未保存，请点下面的链接。';
      const download = put('a','保存服务扩展 ZIP');
      download.download = filename;
      download.href = href;
      download.style.cssText = 'display:inline-block;color:#321d1d;background:#f7dec0;padding:8px 16px;border-radius:6px;font-weight:600;';
      put('small','SHA-256  ' + expected).style.cssText = 'display:block;overflow-wrap:anywhere;margin-top:14px;color:#ddc6b4';
      download.click();
    } catch (error) {
      status.textContent = error instanceof Error ? error.message : '读取卡内程序失败，请检查酒馆助手版本。';
    } finally { busy = false; }
  });
})();
