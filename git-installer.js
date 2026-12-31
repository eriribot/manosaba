// 酒馆「安装扩展程序」手动安装后的入口。只在点击或安装完成时打开，不代替玩家授权。
import {createServicePanel} from './resource/rolecard/tavern-extension/service-panel.mjs';
import {createWindowsInstall} from './windows-install.mjs';
import {createGitInstall} from './git-install.mjs';

const git={"url":"https://github.com/eriribot/manosaba.git","branch":"main","version":"2.26.3","revision":15,"sha256":"300e20a07297b039fa1fd4570b20486f30add116895d9a814472151ca48cd5d1","planSha256":"07c34f6c9ee4d66bc944ece08a4c7855d53ce26335956f194df58371642c40e7"};
const item={id:'manosaba-git-installer',data:{version:git.version,sha256:git.sha256,git}};
let panel;
function open() {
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
