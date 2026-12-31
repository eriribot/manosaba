// 酒馆「安装扩展程序」手动安装后的入口。只在点击或安装完成时打开，不代替玩家授权。
import {serviceHost} from './resource/rolecard/tavern-server/host.mjs';
import {createServicePanel} from './resource/rolecard/tavern-extension/service-panel.mjs';
import {createWindowsInstall} from './windows-install.mjs';
import {createGitInstall} from './git-install.mjs';

const git={"url":"https://github.com/eriribot/manosaba.git","branch":"main","version":"2.26.3","revision":22,"sha256":"87e7f1490dbb27fa31da503d058543e6cb8f99ebe46efb78b01dbca7fe07ad2b","planSha256":"3896c4b9c1c211cf92bae428399512f2f4d871e5d3721d289199300e3d97f551"};
const item={id:'manosaba-git-installer',data:{version:git.version,sha256:git.sha256,git}};
let panel;
function open() {
  if(serviceHost({browser:window})==='tt'){
    if(window.manosabaService?.available?.())return window.manosabaService.open();
    window.toastr?.info('请导入共用 PNG，启用酒馆助手和本卡脚本后打开聊天。TT 无需安装 Node 插件。','魔裁百破');
    return;
  }
  if(document.getElementById('manosaba-service-panel'))return;
  if(!panel) {
    const windows=createWindowsInstall(window,git.sha256,{git,standalone:true});
    const installer=createGitInstall(window,git,windows);
    panel=createServicePanel(window,()=>item,()=>window.SillyTavern.getContext().getRequestHeaders(),git.sha256,null,installer);
  }
  return panel.open();
}
const settings=document.getElementById('extensions_settings');
if(settings && !document.getElementById('manosaba-git-installer')) {
  const button=document.createElement('button');
  button.type='button';
  button.id='manosaba-git-installer';
  button.className='menu_button menu_button_icon wide100p';
  button.textContent='魔裁百破 · 服务安装器';
  button.addEventListener('click',open);
  settings.append(button);
}
export function onInstall() {return open();}
