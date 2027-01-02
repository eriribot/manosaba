// 原生账号扩展与卡内首次安装脚本共用的资源面板（支持 720p / WebP 满血双卷、增量补丁、独立语音与安全清理）。
import {bindPanelTouch} from './release-notice.mjs';

export function panelSource(){return bindPanelTouch.toString()+'\n'+createServicePanel.toString();}
export function createServicePanel(win, current, getHeaders, pinned = '', localNotes = null, desktop = null) {
  const doc = win.document, base = '/api/plugins/manosaba/';
  let journalSize, blockedInstall;
  let dialog, timer, href, serial = 0, selected, busy = false, heading, note, buttons, bar, details, extraBox;
  const errors = {
    space: '空间不足，请先清理旧版资源或腾出更多磁盘空间。',
    locked: '另一实例正在安装，请稍后再检查。',
    checksum: '校验不符，请重新取得同版资源 ZIP。',
    transfer_failed: '传输中断，可以重试。',
    conflict: '检测到同位置的本地改动，已保留文件。',
    install_failed: '安装没有完成，请在主机检查资源目录权限和可用空间。',
    wrong_file: '文件大小不符，请选择同版的纯资源包。',
    source: '当前酒馆未配置资源下载地址。可选择本地 ZIP。',
    busy: '已有安装任务，请等待。',
    cancelled: '下载已中止。',
  };
  const fmt = b => b == null ? '未知' : b >= 1e9 ? (b / 1e9).toFixed(2) + ' GB' : (b / 1e6).toFixed(1) + ' MB';

  // Watch only a known host task. Reopening, changing chat or disposal invalidates the poll.
  const chat=()=>doc.getElementById('manosaba-local-stage')?.dataset.chatId;
  function watchClosedJob(id,room=chat(),failures=0) {
    const watching=()=>id===serial && !dialog && active() && chat()===room;
    if(!watching() || !win.toastr)return;
    timer=win.setTimeout(async()=>{
      if(!watching())return;
      try{
        const res=await win.fetch(base+'setup?progress=1',{credentials:'same-origin',cache:'no-store',
          redirect:'error',signal:win.AbortSignal.timeout(15000)});
        if(!res.ok)throw Error();
        const status=await res.json();
        if(!watching() || status.plugin!=='manosaba')return;
        if(status.busy){watchClosedJob(id,room);return;}
        const ok=status.job?.phase==='ready' && status.ready;
        if(!ok && status.job?.phase!=='error')return;
        const notify=ok?win.toastr.success:win.toastr.warning;
        notify?.(ok?'资源安装完成，点此查看。':'安装未完成，点此查看原因。','魔裁百破',
          {timeOut:8000,escapeHtml:true,onclick:()=>{if(watching())void refresh();}});
      }catch{if(failures<2)watchClosedJob(id,room,failures+1);}
    },3000);
  }
  function close() {
    blockedInstall=undefined;
    const watching=dialog?.hasAttribute('data-progress');
    journalSize?.disconnect();
    serial++;
    win.clearTimeout(timer);
    if (href) win.URL.revokeObjectURL(href);
    href = null; dialog?.remove(); dialog = null; busy = false;
    if(watching)watchClosedJob(serial);
  }
  function active() { return Boolean(selected && current()?.id === selected); }
  // 卡内首次运行时还没有扩展样式或资源。构建器嵌入面板和触摸处理，样式与弹窗同生共灭。
  function panelStyle() {
    const ui = base + 'resource/RepoPublic/';
    return `
    #manosaba-service-panel {
      --serif:"Songti SC","Source Han Serif SC","Noto Serif CJK SC",SimSun,serif;
      --ms-panel-width:960px;
      --ruby:#801f36;
      position:fixed;inset:0;margin:auto;padding:0;width:min(var(--ms-panel-width),100dvw - 28px);
      max-width:none;max-height:calc(100dvh - 28px);height:fit-content;box-sizing:border-box;
      container-type:inline-size;overflow:auto;overscroll-behavior:contain;scrollbar-width:thin;scrollbar-color:#907978 #241d21;
      color:#f6ebe2;background:#211a1d;border:1px solid #99817b;border-radius:0;
      box-shadow:0 18px 64px #060306ad,0 0 0 4px #140f11b8;
      font:14px/1.55 system-ui,"Microsoft YaHei",sans-serif;font-variant-numeric:tabular-nums;
      text-align:left;text-shadow:none;overflow-wrap:anywhere;
      &::backdrop{background:#0e090db8;backdrop-filter:blur(3px)}
      &:not([data-journal]):has(.ms-extra:empty){--ms-panel-width:490px}
      &[data-art]{
        --paper:url("${ui}UI_WitchBook_1/Background_1.png");
        --ink:url("${ui}UI_Options/OptionsUnderlay.png");
        --rule:url("${ui}UI_WitchBook_2/Note_TitleUnderline.png");
        --brush:url("${ui}UI_Common/ButtonBase_Highlighted.png");
        --cross:url("${ui}UI_Common/CloseButton_Default.png");
      }
      & * {box-sizing:border-box;min-width:0;letter-spacing:normal;text-shadow:none}
      & [hidden],& :is(.ms-info,.ms-actions,.ms-extra,.ms-controls):empty {display:none!important}
      & :is(h2,h3,p) {margin:0;padding:0;color:inherit;border:0;background:none}
      & .ms-pages {display:grid;grid-template-columns:34% 1fr;position:relative}
      & .ms-cover p {text-wrap:balance}
      & .ms-cover {
        display:flex;flex-direction:column;align-items:center;justify-content:center;gap:12px;
        padding:32px 24px;color:#312125;text-align:center;box-shadow:inset 0 0 42px #5336364a;
        background:linear-gradient(#fff3dd52,#ffeeda3d),var(--paper,none) left center/209% 105% no-repeat,
          radial-gradient(ellipse,#eee2d4,#c5aaa1);
        outline:1px solid #68424775;outline-offset:-8px;
      }
      & .ms-cover-link {
        color:#5c2433!important;background:none;border:0;border-bottom:1px solid #7d4a5277;
        box-shadow:none;padding:3px 6px;min-height:36px;font:600 13px/1.3 var(--serif);letter-spacing:.06em;
      }
      & .ms-cover-link:is(:hover,:focus-visible) {background:#801f3618;color:#3a0d19!important;border-bottom-color:var(--ruby)}
      & .ms-dot {display:inline-block;width:7px;height:7px;border-radius:50%;background:#d82f52;margin-left:5px;box-shadow:0 0 6px #d82f52aa}
      & .ms-brand {
        color:#602435;font:700 14px/1.3 var(--serif);letter-spacing:.38em;text-indent:.38em;
        display:flex;align-items:center;gap:10px;
      }
      & .ms-brand::before,& .ms-brand::after {content:'';width:28px;border-top:1px solid #7b5154}
      & .ms-title {font:900 clamp(26px,3.6cqi,35px)/1.25 var(--serif);letter-spacing:.11em;text-indent:.11em;color:#29191d}
      & .ms-seal {display:none}
      & .ms-rule {position:relative;width:75%;height:22px;background:var(--rule,linear-gradient(transparent 47%,#57303688 47% 53%,transparent 53%)) center/100% 100% no-repeat}
      &:not([data-art]) .ms-rule::after {
        content:'';position:absolute;left:50%;top:50%;width:8px;height:8px;
        transform:translate(-50%,-50%) rotate(45deg);background:var(--ruby);outline:1px solid #7c4743;outline-offset:2px;
      }
      & h2 {font:700 20px/1.3 var(--serif);letter-spacing:.055em;color:var(--ruby)}
      & p {font:inherit;white-space:pre-line}
      & .ms-info {font-size:13px;text-wrap:balance;color:#563b3d;white-space:pre-line;max-width:100%;overflow-wrap:anywhere;user-select:text;font-variant-numeric:tabular-nums}
      & .ms-command {
        display:block;margin-top:9px;padding:11px 13px;background:#180e13a6;border-left:3px solid #c48077;
        color:#fff4dc;text-align:left;font:13px/1.6 Consolas,monospace;white-space:pre-wrap;
        word-break:normal;overflow-wrap:anywhere;direction:ltr;user-select:all;cursor:text;
      }
      & .ms-group:has(.ms-command) {grid-template-columns:minmax(0,1fr)}
      & .ms-group:has(.ms-command) .ms-controls:empty {display:none}
      & progress {width:100%;height:10px;accent-color:var(--ruby)}
      & :is(.ms-actions,.ms-controls) {display:flex;align-items:center;gap:8px;flex-wrap:wrap}
      & .ms-actions {justify-content:center;margin-top:6px;width:100%}
      & :is(button,a) {
        display:inline-flex;align-items:center;justify-content:center;min-height:42px;max-width:100%;padding:7px 14px;
        border:1px solid #a98b7f;border-radius:1px;background:#2b2023;color:#ffebd9!important;
        cursor:pointer;touch-action:manipulation;font:600 14px/1.35 system-ui,sans-serif;text-decoration:none;
        text-align:center;box-shadow:inset 0 0 0 2px #23191b;white-space:normal;
      }
      & .ms-guide {
        color:#691d31!important;font:600 14px/1.4 var(--serif);letter-spacing:.06em;
        background:transparent;box-shadow:none;border:0;text-decoration:underline;text-underline-offset:4px;
      }
      & .ms-guide::before {content:'↓';margin-right:6px}
      & .ms-actions button {color:#43272b!important;border-color:#785453;box-shadow:none;background:#fff3e436}
      & .ms-actions .ms-main {
        background:var(--brush,linear-gradient(108deg,#4e1d2a,#89253d 55%,#541524)) center/100% 100% no-repeat;
        border:0;color:#fff6eb!important;text-shadow:0 1px 3px #1e0812;box-shadow:none;
        width:min(225px,100%);min-height:52px;font:700 17px/1.35 var(--serif);letter-spacing:.09em;
        clip-path:polygon(5% 0,100% 0,98% 98%,0 100%);
      }
      & :is(button,a):is(:hover,:focus-visible) {background-color:#722439;color:#fff7ef!important;border-color:#f5d7ba}
      & .ms-main:is(:hover,:focus-visible) {filter:brightness(1.25)}
      & :is(button,a,input):focus-visible {outline:2px solid #ffca9d;outline-offset:-4px}
      & .ms-close {
        position:absolute;z-index:1;right:0;top:0;width:60px;height:48px;min-height:44px;
        font:26px/1 var(--serif);border:0;background:var(--cross,linear-gradient(215deg,#302124 57%,transparent 58%)) center/100% 100%;
        padding:0 0 12px 18px;box-shadow:none;
      }
      &[data-art] .ms-close {font-size:0}
      & .ms-close:is(:hover,:focus-visible) {background-color:transparent;filter:brightness(1.4)}
      & .ms-extra {
        display:flex;flex-direction:column;justify-content:center;padding:25px 34px 24px;
        background:linear-gradient(105deg,#1c1418a6,#291c20ad),var(--ink,radial-gradient(ellipse,#594044,#1a1418)) center/cover;
        box-shadow:inset 8px 0 16px #130b0e73;
      }
      & .ms-group {position:relative;display:grid;grid-template-columns:1fr auto;align-items:center;gap:9px 15px;padding:18px 0 18px 40px}
      & .ms-group:first-child {padding-top:25px}
      & .ms-group:first-child .ms-icon {top:25px}
      & .ms-group:only-child {padding-bottom:25px}
      & .ms-group+.ms-group {border-top:1px solid #bea29559}
      & .ms-group+.ms-group::after {content:'';position:absolute;top:-3px;left:12px;width:5px;height:5px;transform:rotate(45deg);background:#c7a295}
      & .ms-icon {position:absolute;left:0;top:17px;width:28px;height:28px;background:center/contain no-repeat}
      & .ms-caption {display:flex;align-items:baseline;gap:3px 12px;flex-wrap:wrap}
      & h3 {font:700 18px/1.35 var(--serif);letter-spacing:.065em;color:#fff2df}
      & .ms-meta {font-size:13px;color:#f5c4ae}
      & .ms-desc {margin-top:5px;color:#d6c3bd;font-size:13px;user-select:text}
      & .ms-controls {justify-content:flex-end}
      & .ms-controls:has(> button + button),& .ms-custom {grid-column:1/-1;justify-content:flex-start}
      & .ms-custom input {flex:1 1 144px;min-height:44px;border:1px solid #a08175;border-radius:0;color:#fff0df!important;
        background:#180f13;padding:8px 10px;font:16px/1.35 system-ui,sans-serif}
      & .ms-controls:has(.ms-delete + .ms-delete) button {flex-direction:column;flex:1 1 auto;gap:1px}
      & .ms-delete small {font:400 12px/1.2 system-ui;color:#ecc0b6}
      & .ms-controls:has(.ms-delete:only-child) small {margin-left:5px}
      & .ms-controls .ms-delete {color:#ffc1b9!important;border-color:#995c61;background:#361a23}
      & .ms-controls .ms-delete:is(:hover,:focus-visible) {background:#782538}
    }
    @media (pointer:coarse) {
      #manosaba-service-panel :is(button,a) {min-height:44px}
      #manosaba-service-panel .ms-cover-link {min-height:44px}
    }
    @container (max-width:810px) {
      #manosaba-service-panel {
        & .ms-cover {padding:22px 16px;gap:9px}
        & .ms-extra {padding:17px 21px}
        & .ms-group {padding:13px 0 13px 34px;gap:8px}
        & .ms-icon {width:24px;height:24px;top:13px}
        & .ms-controls button {padding-inline:10px}
        & .ms-actions .ms-main {font-size:16px}
        & .ms-close {width:54px;height:44px}
      }
    }
    @container (max-width:600px) {
      #manosaba-service-panel {
        & .ms-pages {grid-template-columns:1fr}
        & .ms-cover {padding:26px 22px}
        & .ms-extra {padding:6px 18px 12px}
        & .ms-seal {width:118px;height:48px}
        & .ms-rule {height:16px;width:min(225px,82%)}
        & .ms-group {padding:16px 0 14px 32px;grid-template-columns:1fr}
        & .ms-group:first-child {padding-top:16px}
        & .ms-group:first-child .ms-icon {top:16px}
        & .ms-controls {justify-content:flex-start}
        & .ms-icon {top:16px}
        & .ms-actions .ms-main {width:min(220px,100%)}
        & .ms-pages:has(.ms-extra:not(:empty)) .ms-seal {display:none}
        & .ms-actions {margin-top:0}
        & .ms-meta {font-size:12px}
      }
    }
    @media (max-height:510px),(max-width:510px) {
      #manosaba-service-panel {
        & .ms-cover {gap:6px;padding:18px 16px;justify-content:flex-start}
        & .ms-pages:has(.ms-extra:not(:empty)) .ms-cover:has(.ms-actions button + button) .ms-seal {display:none}
        & .ms-cover p {font-size:13px}
        & .ms-actions button {padding-inline:10px}
        & .ms-title {font-size:25px}
        & .ms-brand {font-size:12px}
        & .ms-seal {height:42px}
        & .ms-rule {height:14px}
        & .ms-extra {padding-block:8px}
        & .ms-group {padding-block:9px;gap:6px 10px}
        & .ms-group:first-child {padding-top:16px;padding-right:37px}
        & .ms-group:first-child .ms-icon {top:16px}
        & .ms-icon {top:11px}
        & .ms-caption {gap:1px 8px}
        & h3 {font-size:16px}
        & .ms-desc {font-size:12.5px;margin-top:3px}
        & .ms-controls button {padding:6px 10px;font-size:13px}
        & .ms-actions {gap:6px;margin-top:2px}
        & .ms-actions .ms-main {min-height:46px}
        & .ms-controls {gap:6px}
        & .ms-controls .ms-delete {padding-block:5px}
        @container (max-width:600px) { & .ms-group:first-child {padding-right:0} }
      }
    }
    @media (max-height:350px),(max-width:350px) {
      #manosaba-service-panel {
        & .ms-cover {justify-content:flex-start;padding-block:15px}
        & .ms-seal {display:none}
        & .ms-extra {padding-block:6px}
        & .ms-actions button {font-size:13px;padding-inline:7px}
        & .ms-actions .ms-main {font-size:15px}
        & .ms-group {padding-block:8px}
      }
    }
    /* 翻开的魔女图鉴。左右页沿用原画的书脊坐标和 2560 × 412 胶卷。 */
    @font-face {font-family:ManosabaJournal;src:url("${ui}fonts/SourceHanSerifSC.otf") format("opentype");font-display:swap}
    #manosaba-service-panel[data-art] {
      --serif:ManosabaJournal,"Source Han Serif SC","Songti SC",SimSun,serif;
      --balance:url("${ui}Home/TitleLogo@ZhHans.png");
      --ribbon:url("${ui}UI_Common/ButtonBase_Default.png");
      --film:url("${ui}UI_WitchBook_1/ItemSlot.png");
      --slate:url("${ui}UI_WitchBook_2/Background_2.png");
      --ivory-line:url("${ui}UI_WitchBook_2/Rule_SubtitleUnderline.png");
      & .ms-seal {background:none;display:flex;align-items:center;justify-content:center;gap:8px;width:100%;height:43px;mix-blend-mode:multiply}
      & .ms-seal::before,& .ms-seal::after,& .mj-heading::before,& .mj-heading::after {
        content:'';flex:none;width:1.08em;aspect-ratio:135/140;
        background:var(--balance) 7.02% 61.2%/785.93% 444.29% no-repeat;
      }
      & .ms-seal::after,& .mj-heading::after {transform:scaleX(-1)}
      & .ms-seal::before,& .ms-seal::after {width:39px}
      & .ms-seal {font:700 17px/1 var(--serif);color:#321e21;letter-spacing:.18em}
      & .ms-seal:not(:empty)+.ms-brand {display:none}
    }
    #manosaba-service-panel[data-journal] {
      --ms-panel-width:min(1240px,calc(184dvh - 50px));
      width:min(var(--ms-panel-width),calc(100dvw - 28px));height:auto;aspect-ratio:16/9;
      max-height:calc(100dvh - 24px);overflow:hidden;
      border:0;background:#191416;font-family:var(--serif);color:#f4e9de;line-height:1.55;
      & .ms-pages {display:block;position:absolute;inset:0;overflow:hidden}
      & :is(.ms-cover,.ms-extra) {display:none!important}
      & .ms-close {width:9%;height:14%;z-index:7;min-width:48px;min-height:44px}
      & .mj-book {
        position:absolute;inset:0;isolation:isolate;--strip:16.09375cqi;
        display:grid;grid-template-columns:49.45% 1fr;grid-template-rows:minmax(0,1fr) calc(var(--strip)*.801);
        background:var(--paper) center/100% 100% no-repeat,#b2a39d;
        font:400 clamp(14px,1.42cqi,18px)/1.65 var(--serif);
      }
      & .mj-book::before {content:'';position:absolute;inset:0;z-index:-2;pointer-events:none;
        background:var(--slate) center/100% 100% no-repeat,#302426;clip-path:inset(0 0 0 49.35%)}
      & .mj-left {position:relative;color:#21161d}
      & .mj-heading {
        position:absolute;z-index:2;top:4%;left:0;width:100%;height:12%;display:flex;align-items:center;
        justify-content:center;gap:.45em;mix-blend-mode:multiply;color:#21171a;
        font:600 3.18cqi/1.15 var(--serif);letter-spacing:.065em;
      }
      & .mj-heading span {letter-spacing:.1em;text-indent:.1em}
      & .mj-heading span::first-letter {color:#9d1232;font-size:1.19em}
      & .mj-portrait {
        position:absolute;inset:10% 0 10%;pointer-events:none;
        background:url("${ui}UI_WitchBook_1/PersonFrame.png") center center/auto 100% no-repeat
      }
      & .mj-figure {
        position:absolute;left:50%;transform:translateX(-50%);top:13.3%;height:72.4%;width:90%;max-width:none;
        object-fit:contain;filter:drop-shadow(0 .42cqi .55cqi #160f1a99);user-select:none
      }
      & .mj-portrait[data-guest] .mj-figure {
        top:9%;height:130%;object-position:center top;mask-image:linear-gradient(black 53%,transparent 61%)
      }
      & .mj-portrait[data-guest] {overflow:hidden}
      & .mj-portrait[data-guest] + .mj-sign {font-size:2.55cqi}
      & .mj-sign {
        position:absolute;z-index:2;display:flex;align-items:center;left:11%;top:59%;height:24%;
        background:url("${ui}UI_Adv/NamePlateBase.png") left center/100% 100% no-repeat;
        padding:0 0 .65cqi 3.62cqi;width:22.8cqi;font:500 3cqi/1 var(--serif);
        color:#fff6e9;text-shadow:.1cqi .13cqi .22cqi #140b0b;
      }
      & .mj-sign span {font:inherit;text-shadow:inherit}
      & .mj-sign span:first-child {color:#ff95ae;font-size:1.55em}
      & .mj-sign span:last-child {font-size:.86em}
      & .mj-tools {position:absolute;bottom:1%;left:7.5%;right:7.5%;display:flex;justify-content:center;align-items:center;gap:.75cqi}
      & .mj-book button {
        appearance:none;box-shadow:none;border:0;border-radius:0;background:transparent;padding:0;
        font:500 clamp(13px,1.42cqi,19px)/1.2 var(--serif);color:#f9e9db!important;
        min-height:42px;letter-spacing:.04em;position:relative;transition:filter .16s;
      }
      & .mj-book button:is(:hover,:focus-visible):not(:disabled) {filter:brightness(1.23);color:#fff9f1!important}
      & .mj-book button:focus-visible {outline:2px solid #edab8a;outline-offset:-4px}
      & :is(.mj-tools,.mj-update) button {
        background:var(--ribbon) center/100% 100% no-repeat;
        min-width:0;height:4.45cqi;padding:0 1.38cqi .2cqi;flex:1;
        text-shadow:0 2px 3px #100d11;white-space:nowrap;
      }
      & :is(.mj-tools,.mj-update) button:is(:hover,:focus-visible,:active), & .mj-update button:last-child {
        background-image:var(--brush)
      }
      & .mj-tools button {max-width:16cqi;font-size:clamp(14px,1.62cqi,21px)}
      & .mj-tools .mj-count {color:#321e27;font:600 1.3cqi/1 var(--serif);letter-spacing:.06em;white-space:nowrap;text-shadow:0 0 .28em #e9dbcc,0 0 .18em #f5dfd6}
      & .mj-right {
        position:relative;min-height:0;padding:3.65cqi 5.2cqi .5cqi 3.5cqi;
        display:flex;flex-direction:column;gap:.8cqi;
      }
      & .mj-meta {display:flex;align-items:center;flex:none;gap:.75cqi;margin-right:3.1cqi;color:#e5cabb}
      & .mj-edition {font:600 2.14cqi/1.38 var(--serif);letter-spacing:.06em;color:#ffefde}
      & .mj-date {margin-left:auto;white-space:nowrap;font:400 1.27cqi/1.5 var(--serif);letter-spacing:.03em;color:#d9c6bb}
      & .mj-reader {position:relative;flex:1;min-height:0}
      & .mj-article {height:100%;overflow-x:hidden;overflow-y:auto;overscroll-behavior:contain;padding-right:1.18cqi;scrollbar-width:none}
      & .mj-footer {border-top:1px solid #bd96766b;padding:1em 0 .5em;margin-top:1em;color:#ecc9a2;text-align:right;font-weight:600}
      & .mj-article::-webkit-scrollbar {display:none}
      & .mj-reader[data-more] .mj-article {
        mask-image:linear-gradient(to bottom,transparent 0,black var(--start),black calc(100% - var(--end)),transparent 100%);
      }
      & .mj-reader[data-more]::before,& .mj-reader[data-more]::after {
        content:'';position:absolute;pointer-events:none;right:1px;top:0;bottom:0;width:1px;background:#c5a89955;
      }
      & .mj-reader[data-more]::after {background:#e4cfc0;top:var(--top);height:var(--length);width:2px}
      & .mj-article:focus-visible {outline:1px solid #ba9f8c;outline-offset:-1px}
      & .mj-title {font:600 clamp(20px,2.32cqi,32px)/1.36 var(--serif);letter-spacing:.045em;color:#ffefe4}
      & .mj-title::after {content:'';display:block;height:2cqi;min-height:14px;margin:.15cqi 0 .28cqi;
        background:var(--ivory-line) left center/100% 185% no-repeat;opacity:.92}
      & .mj-summary {font:inherit;line-height:1.7;color:#f6e5db;margin-bottom:.83cqi}
      & .mj-group {display:grid;grid-template-columns:3.65em 1fr;column-gap:.7em;margin-top:.78em;align-items:start}
      & .mj-label {
        display:flex;align-items:center;justify-content:center;min-height:1.86em;
        background:var(--brush) center/100% 100% no-repeat;
        color:#ffe3d7;font:600 .91em/1.2 var(--serif);letter-spacing:.13em;padding:0 0 .12em .12em
      }
      & .mj-group ul {padding:0;margin:0;list-style:none;color:#ebdbd1;font:inherit;line-height:1.55}
      & .mj-group li {margin:0 0 .45em;padding:0;white-space:pre-wrap}
      & .mj-group li+li {border-top:1px solid #ddc6ba3b;padding-top:.42em}
      & .mj-group li:last-child {margin-bottom:0}
      & .mj-info {
        color:#cfbbb0;display:flex;flex-wrap:wrap;gap:.3em .9em;
        font:400 clamp(12px,1.17cqi,15px)/1.5 var(--serif);margin:1.1em 0 .15em;
      }
      & .mj-info span+span {color:#ffc9bd}
      & .mj-controls {display:grid;flex:none;gap:.4cqi;}
      & .mj-state {font:400 clamp(11px,1.08cqi,14px)/1.35 var(--serif);color:#d8c2b7;display:flex;align-items:center;gap:.42em}
      & .mj-state::before {content:'';width:.55em;height:.55em;transform:rotate(45deg);background:#c89788;flex:none}
      & .mj-state:empty,& .mj-controls:has(.mj-state:empty):has(.mj-update:empty) {display:none}
      & .mj-update {display:flex;gap:.4cqi}
      & .mj-update:empty {display:none}
      & .mj-update button {border:0;min-height:40px;padding-inline:1cqi}
      & .mj-update button:only-child {max-width:60%;margin-inline:auto}
      & .mj-update button.mj-patch {font-size:clamp(12px,1.2cqi,16px)}
      & .mj-history {
        position:absolute;bottom:0;left:0;right:0;height:var(--strip);pointer-events:none;z-index:-1;
        background:var(--film) center bottom/100% 100% no-repeat;
      }
      & .mj-reel {
        position:absolute;left:3.515625%;right:3.515625%;bottom:23.3%;height:38.835%;display:flex;
        overflow-x:auto;overflow-y:hidden;pointer-events:auto;gap:.60%;justify-content:flex-start;
        scroll-snap-type:x mandatory;overscroll-behavior-inline:contain;scrollbar-width:none
      }
      & .mj-reel::-webkit-scrollbar {display:none}
      & .mj-shot:only-child {cursor:default}
      & .mj-reel .mj-shot {
        flex:none;width:19.52%;height:100%;min-height:0;display:grid;
        grid-template-columns:48.45% 48.45%;grid-template-rows:minmax(0,1fr);gap:3.1%;overflow:hidden;scroll-snap-align:start;
        color:#e8d5c9!important;isolation:isolate;
      }
      & .mj-shot img {height:100%;width:100%;min-height:0;object-fit:contain;filter:sepia(.23) saturate(.65);opacity:.9;pointer-events:none;user-select:none}
      & .mj-shot .mj-caption {
        height:100%;display:flex;flex-direction:column;align-items:center;justify-content:center;
        font:500 1.36cqi/1.2 var(--serif);letter-spacing:.01em;gap:.25em;
      }
      & .mj-shot[aria-pressed=true] img {opacity:1;filter:none}
      & .mj-shot[aria-pressed=true] .mj-caption {
        color:#fff1e8;background:var(--brush) center/200% 120% no-repeat;
        outline:1px solid #de8a8f;outline-offset:-2px;
      }
      & .mj-shot[aria-pressed=true]::after {
        content:'';position:absolute;inset:0 51.55% 0 0;border:2px solid #cf6873;box-shadow:inset 0 0 9px #861631;
        pointer-events:none;
      }
      & .mj-history .mj-arrow {
        position:absolute;bottom:23.3%;height:38.835%;width:44px;min-height:0;z-index:1;
        background:var(--arrow) center/70% auto no-repeat;pointer-events:auto;
      }
      & .mj-prev {left:0;--arrow:url("${ui}UI_Common/Arrow_Left.png")}
      & .mj-next {right:0;--arrow:url("${ui}UI_Common/Arrow_Right.png")}
      & .mj-arrow:disabled {opacity:.25;cursor:default}
    }
    @container (min-width:570px) {
      #manosaba-service-panel[data-journal] {
        /* 胶卷原画的十格占 2380 / 2560，两端另留完整的触控区。 */
        & .mj-history {background-size:calc((100% - 88px)*2560/2380) 100%;background-repeat:repeat-x}
        & .mj-reel {left:44px;right:44px}
      }
    }
    @container (min-width:1001px) {
      #manosaba-service-panel[data-journal] .mj-group {margin-top:1.2em}
    }
    @media(pointer:coarse) {
      #manosaba-service-panel[data-journal] .mj-book button {min-height:44px}
    }
    @media(max-height:530px) and (min-width:580px) {
      #manosaba-service-panel[data-journal] {--ms-panel-width:min(100dvw - 20px,calc(224dvh - 45px));
        width:var(--ms-panel-width);height:calc(100dvh - 20px);max-height:calc(100dvh - 20px);aspect-ratio:auto}
    }
    html[data-manosaba-sideways] #manosaba-service-panel[data-journal] {
      --ms-panel-width:calc(224dvw - 45px);height:calc(100dvw - 20px);aspect-ratio:auto;
    }
    @container (max-width:1000px) {
      #manosaba-service-panel[data-journal] {
        & .mj-right {padding:3.1cqi 4.35cqi .3cqi 3cqi;gap:.55cqi}
        & .mj-article {font-size:clamp(13px,1.62cqi,16px)}
        & .mj-edition {font-size:clamp(16px,2.25cqi,22px)}
        & .mj-date {font-size:clamp(11px,1.35cqi,14px)}
        & .mj-title {font-size:clamp(17px,2.45cqi,23px)}
        & .mj-tools {left:5%;right:5%;gap:.38cqi}
        & .mj-tools button {max-width:18cqi}
        & .mj-tools .mj-count {font-size:12px}
        & .mj-summary,& .mj-group ul {line-height:1.5}
        & .mj-group {margin-top:.45em;column-gap:.46em}
        & .mj-history .mj-arrow {width:44px;background-size:48% auto}
        & .mj-shot .mj-caption {font-size:clamp(11px,1.53cqi,14px)}
        & .mj-update button {font-size:clamp(12px,1.53cqi,15px);padding:0 .52cqi .21cqi}
      }
    }
    @container (min-width:570px) and (max-width:850px) {
      #manosaba-service-panel[data-journal] {
        & .mj-book {--strip:max(114px,15cqi);grid-template-rows:minmax(0,1fr) calc(var(--strip)*.74)}
        & .mj-heading {top:3%;font-size:max(21px,3.28cqi)}
        & .mj-portrait {inset:9% 0 15%}
        & .mj-sign {top:54%;left:14%}
        & .mj-tools {bottom:-.3%}
        & .mj-right {padding:2.45cqi 3.7cqi 0 2.6cqi;gap:.38cqi}
        & .mj-meta {margin-right:3.55cqi}
        & .mj-history .mj-arrow {background-size:42% auto}
        & .mj-update {gap:0;flex-wrap:wrap}
        & .mj-update button {letter-spacing:0}
        & .mj-update button.mj-patch {flex:1 0 100%;max-width:100%}
      }
    }
    @container (min-width:570px) and (max-width:700px) {
      #manosaba-service-panel[data-journal] {
        & .mj-title::after {height:10px;min-height:10px}
        & .mj-group {margin-top:.2em}
        & .mj-group li:not(:last-child) {margin-bottom:.16em}
        & .mj-group li+li {padding-top:.16em}
        & .mj-label {min-height:1.64em}
        & .mj-summary {margin-bottom:0}
      }
    }
    @container (max-width:569px) {
      #manosaba-service-panel[data-journal] {
        & .mj-book {--strip:120px;display:grid;grid-template-columns:1fr;grid-template-rows:clamp(116px,44cqi,28%) minmax(0,1fr) 86px;
          background:var(--slate) right center/200% 100%,#34272a}
        & .mj-book::before {display:none}
        & .mj-left {grid-row:1;background:var(--paper) left center/207% 110%;overflow:hidden}
        & .mj-heading {top:9%;left:34%;width:57%;height:30%;font-size:clamp(20px,6cqi,30px);gap:.18em}
        & .mj-portrait {inset:0 62% 4% 0;background-size:100% 100%}
        & .mj-figure {height:76%;width:100%;top:9%}
        & .mj-portrait[data-guest] + .mj-sign {font-size:4.35cqi}
        & .mj-sign {width:33%;height:32%;top:65%;left:2%;font-size:5cqi;padding-left:5.3cqi}
        & .mj-tools {bottom:11%;left:35%;right:4%;gap:0}
        & .mj-tools button {max-width:55%;padding:0 1cqi;font-size:clamp(12px,3.63cqi,16px)}
        & .mj-tools .mj-count {display:none}
        & .ms-close {width:48px;height:46px;min-width:44px}
        & .mj-right {grid-row:2;padding:3cqi 6.5cqi 0 5.8cqi;gap:1cqi}
        & .mj-meta {gap:2cqi;margin-right:0}
        & .mj-edition {font-size:18px}
        & .mj-date {font-size:12px}
        & .mj-title {font-size:clamp(18px,5.5cqi,24px)}
        & .mj-article {font-size:clamp(14px,3.9cqi,17px);padding-right:2cqi}
        & .mj-controls {gap:1cqi}
        & .mj-state {font-size:12px}
        & .mj-info {font-size:12px;margin:.8em 0 .3em}
        & .mj-update {gap:0;flex-wrap:wrap}
        & .mj-update button {font-size:clamp(12px,3.47cqi,16px);padding:0 .6cqi 1cqi;letter-spacing:0}
        & .mj-update button.mj-patch {flex:1 0 100%}
        & .mj-history {background-size:calc(268% - 220px) 100%;background-repeat:repeat-x}
        & .mj-reel {left:44px;right:44px;gap:1.52%}
        & .mj-history .mj-arrow {width:44px;background-size:56% auto}
        & .mj-reel .mj-shot {width:49.24%}
        & .mj-shot .mj-caption {font-size:clamp(11px,3.1cqi,15px)}
      }
    }
    @media(max-width:599px) {
      html:not([data-manosaba-sideways]) #manosaba-service-panel[data-journal] {
        width:calc(100dvw - 16px);height:min(880px,100dvh - 18px);max-height:calc(100dvh - 18px);aspect-ratio:auto;
      }
    }
    #manosaba-service-panel[data-journal] {
      & .mj-portrait[data-group] {
        inset:18% 5.6% max(17%,52px);background:none;display:grid;place-items:center;overflow:visible;pointer-events:auto;
        container-type:size;grid-template: minmax(0,1fr) / minmax(0,1fr)
      }
      & .mj-portrait[data-group] .mj-figure {
        position:static;max-width:100%;width:min(100%,164cqh);height:auto;max-height:100%;object-fit:contain;
        transform:rotate(-2deg);filter:drop-shadow(.12cqi .32cqi .52cqi #25141c80);
        padding:1.2cqi;background:#fff9e9;box-sizing:border-box;mask-image:none
      }
      & .mj-portrait[data-group] + .mj-sign {display:none}
      & .mj-book button.mj-enlarge {position:absolute;inset:0;min-height:0;width:100%;cursor:zoom-in}
      & .mj-book button.mj-full-photo {
        position:absolute;inset:0;z-index:8;width:100%;height:100%;background:#110e13;cursor:zoom-out
      }
      & .mj-full-photo img {display:block;width:100%;height:100%;object-fit:contain}
      & .mj-full-photo::after {content:'收起合照';position:absolute;bottom:2%;right:2%;padding:.5em .85em;
        color:#fff8ef;background:#1e0f1dde;border:1px solid #e0c09d80;font:500 14px/1.45 var(--serif)}
      & .mj-book .mj-shot[data-group] img {object-fit:cover;object-position:center}
      & .mj-book :is(.mj-enlarge,.mj-full-photo)[hidden] {display:none!important}
    }
    @container (max-width:569px) {
      #manosaba-service-panel[data-journal] .mj-left:has([data-group]) {
        & .mj-heading {left:48%;width:42%;font-size:clamp(16px,4.9cqi,24px)}
        & .mj-portrait[data-group] {inset:6% 54% 8% 3%}
        & .mj-tools {left:47%;right:1%}
      }
    }
    @media(prefers-reduced-motion:reduce){
      #manosaba-service-panel .mj-book button {transition:none}
    }`;
  }

  function el(parent, tag, text, className) {
    const n = doc.createElement(tag);
    if (text != null) n.textContent = text;
    if (className) n.className = className;
    parent.append(n); return n;
  }
  function action(parent, label, work, primary = false) {
    const b = el(parent, 'button', label, primary ? 'ms-main' : '');
    b.type = 'button';
    b.addEventListener('click', event => { if (active() && !busy) void work(event); });
    return b;
  }
  function present(title, text, progress = false) {
    if (!dialog) {
      dialog = el(doc.body, 'dialog');
      dialog.id = 'manosaba-service-panel';
      bindPanelTouch(dialog);
      dialog.setAttribute('aria-label', '魔裁百破 · 安装与资源');
      el(dialog, 'style', panelStyle());
      const pages = el(dialog, 'div', null, 'ms-pages');
      const dismiss = el(pages, 'button', '×', 'ms-close');
      dismiss.setAttribute('aria-label', '关闭');
      dismiss.type = 'button'; dismiss.onclick = close; dialog.addEventListener('cancel', close);
      const cover = el(pages, 'div', null, 'ms-cover');
      cover.tabIndex = -1;
      cover.autofocus = true;
      el(cover, 'div', '魔裁百破', 'ms-seal');
      el(cover, 'div', '魔裁百破', 'ms-brand');
      el(cover, 'div', '安装与资源', 'ms-title');
      el(cover, 'div', null, 'ms-rule');
      heading = el(cover, 'h2');
      note = el(cover, 'p');
      note.setAttribute('role', 'status');
      bar = el(cover, 'progress'); bar.hidden = true;
      details = el(cover, 'div', '', 'ms-info');
      buttons = el(cover, 'div', null, 'ms-actions');
      const guide=el(cover,'a','下载安装图解','ms-guide');
      guide.href='https://github.com/eriribot/manosaba/releases/download/v2.26.3/manosaba-install-guide-1.07.pdf';
      guide.target='_blank';guide.rel='noopener noreferrer';guide.download='manosaba-install-guide-1.07.pdf';
      extraBox = el(pages, 'div', null, 'ms-extra');
      dialog.showModal();
    }
    if (dialog.hasAttribute('data-journal')) {
      journalSize?.disconnect();
      dialog.removeAttribute('data-journal');
      dialog.setAttribute('aria-label', '魔裁百破 · 安装与资源');
      dialog.querySelector('.mj-book')?.remove();
    }
    if(!progress || !dialog.hasAttribute('data-progress'))dialog.scrollTop=0;
    dialog.toggleAttribute('data-progress',progress);
    heading.textContent = title;
    note.textContent = text;
    details.textContent = '';
    buttons.replaceChildren();
    extraBox.replaceChildren();
    bar.hidden = true;
  }

  async function download() {
    const item = current();
    if (!item || busy) return;
    selected = item.id; busy = true;
    const id = ++serial;
    win.clearTimeout(timer);
    present('下载服务扩展', '正在准备程序包…');
    try {
      const payload = item.data?.archive;
      if (typeof payload !== 'string' || !payload) throw Error('卡片内没有附带程序包，请使用完整卡。');
      const raw = win.atob(payload), bytes = new Uint8Array(raw.length);
      for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
      if (id !== serial || !active()) return;
      if (href) win.URL.revokeObjectURL(href);
      href = win.URL.createObjectURL(new win.Blob([bytes], {type: 'application/zip'}));
      present('服务扩展已下载', '安卓或电脑在解压目录执行，路径换成酒馆根目录。\nnode install.mjs --host "<酒馆目录>"\niPad 本机 Luker 请把解压文件夹命名为 manosaba，放入「Luker → plugins」，启用服务插件。\n重启酒馆，回到卡内下载资源。');
      const link = el(buttons, 'a', '重新保存程序 ZIP', 'ms-main');
      link.href = href; link.download = 'manosaba-node-v' + item.data.version + '.zip';
      details.textContent = (bytes.length / 1e6).toFixed(2) + ' MB';
      link.click();
    } catch (e) { if (id === serial) present('未下载程序', e.message); }
    finally { if (id === serial) busy = false; }
  }

  const refresh = () => check(true, true);
  function again(parent=buttons,primary=false) {
    return action(parent,'重新检查',()=>{
      // 收起上一次检查的按钮，避免较慢的响应把刚选好的终端切回部署选择页。
      present('正在检查','正在确认酒馆服务和资源…');
      return refresh();
    },primary);
  }
  function copyText(label,text,code) {
    const button=action(buttons,label,async event=>{
      if(!event.isTrusted)return;
      try {await win.navigator.clipboard.writeText(text);button.textContent='已复制';}
      catch {
        if(code) {
          const range=doc.createRange();range.selectNodeContents(code);
          const selection=win.getSelection();selection?.removeAllRanges();selection?.addRange(range);
          button.textContent='请手动复制选中内容';
        } else {details.textContent=text;button.textContent='请长按上方文字复制';}
      }
    },true);
  }
  function serverStep(who,mode) {
    // 终端只在服主手里。浏览器负责展示或复制，不请求宿主执行命令。
    if(!mode) {
      present('扩展已安装','酒馆运行在哪里？\n按服务器的安装方式选一项。');
      group('folder','Linux 直装','服务器终端','平时进入酒馆文件夹，用 Node.js 或启动脚本运行酒馆。');
      group('patch','Docker 容器','容器管理','平时用 Docker、Compose 或服务器面板的「容器」启动酒馆。');
      group('screen','装过服务仍看到这里？','','先重启酒馆。若仍无效，请检查插件是否已启用，以及反向代理是否转发了酒馆的插件请求。');
      action(buttons,'Linux 直装',()=>serverStep(who,'linux'),true);
      action(buttons,'Docker 容器',()=>serverStep(who,'docker'),true);
      again();return;
    }
    const docker=mode!=='linux',inside=mode==='inside';
    const run='node "data/'+who.handle+'/extensions/manosaba/install-host.mjs" '+(docker?'--docker':'--linux');
    const command=inside ? 'cd /home/node/app && '+run : docker ? 'docker exec -w /home/node/app sillytavern '+run : run;
    present(inside?'容器内安装':docker?'Docker 安装':'Linux 安装',
      inside?'在酒馆容器的终端里粘贴命令。':docker?'在服务器终端执行。默认容器名为 sillytavern。\n容器名不同或用面板管理时，点「容器内终端」。':
      '用平时启动酒馆的账号登录服务器，进入有 server.js 的酒馆目录。');
    const controls=group('folder','复制到'+(inside?'容器':'服务器')+'终端','账号 · '+who.handle,
      docker?'请确认 config、data 和 plugins 都已挂载，重建容器后才会保留。':'命令适用于默认 data 目录。自定义目录请按安装说明指定账号。');
    const code=el(controls.previousElementSibling,'code',command,'ms-command');
    group('patch','确认后执行','','安装器会核对文件，备份配置并打开服务端插件。重启还会加载已装的其他插件，请先核对。');
    group('screen',docker?'重启酒馆容器':'重启酒馆','安装成功后','先保存进度，重启后刷新页面。用管理员账号回到原聊天，点「下载并安装资源」。');
    copyText('复制安装命令',command,code);
    if(docker)action(buttons,inside?'服务器终端':'容器内终端',()=>serverStep(who,inside?'docker':'inside'));
    action(buttons,'重新选择',()=>serverStep(who));again();
  }
  function lukerStep(who,installer) {
    const manual=who.manual || !installer.enableLuker;
    const first=!who.installed;
    present(who.enabled?'请重启 Luker':first?'请先启用服务端插件':'请启用服务端插件',
      who.enabled?'保存进度，完全退出并重新打开 Luker，再回到原聊天。':
      manual?'打开「账户 → 用户管理或管理员面板 → 后端 → 配置」，按当前界面设置并保存。':
      first?'当前账号是管理员。Luker 要求先开启服务端插件，保存后重启，再安装魔裁。':
      '服务插件已安装。确认后只开启「服务端插件」开关，保存后需要重启。');
    if(!who.enabled && who.others.length)details.textContent='开启后还会加载以下插件，请先核对\n'+who.others.join('、');
    if(who.enabled) {
      if(!first)group('patch','已找到服务目录','Luker','plugins/manosaba');
    } else if(manual) {
      group('patch','有「扩展与插件」时','','打开「服务端插件」并保存。无需开启自动更新。');
      const control=group('edit','只有 config.yaml 时','','找到 enableServerPlugins，把 false 改为 true 后保存。已经是 true 就直接重启。不要改路径或自动更新项。');
      el(control.previousElementSibling,'code','enableServerPlugins: true','ms-command');
    } else {
      group('patch','开启服务端插件','Luker','仅在信任现有插件时开启。确认后只保存这一项，也可点「手动设置」。');
      action(buttons,'确认开启服务端插件',async event=>{
        if(!event.isTrusted)return;
        const id=++serial;busy=true;
        const valid=()=>id===serial && active() && desktop===installer;
        present('正在保存','正在核对管理员和服务插件列表…');
        try {
          const ready=await installer.enableLuker(who,valid);
          if(valid())lukerStep(ready,installer);
        } catch(e) {
          if(valid()) {
            present('请核对插件开关',e.installHint || '未能确认配置，请重新检查或手动设置。');
            action(buttons,'手动设置',()=>lukerStep({...who,manual:true},installer));again();
          }
        } finally {if(id===serial)busy=false;}
      },true);
      action(buttons,'手动设置',()=>lukerStep({...who,manual:true},installer));
    }
    if(first)group('screen','重启后安装魔裁','下一步','回到原卡，打开「安装与资源」，点「安装扩展程序」。');
    else group('screen','重启后下载资源','下一步','完全退出再打开 Luker，回到「安装与资源」下载画质包。');
    again(buttons,who.enabled);
  }
  function needPicker() {
    present('请用手机浏览器打开','请用新版 Edge 普通标签页打开本机酒馆，登录原账号后回到这张卡。');
    details.textContent=win.location.origin;
    group('folder','授权文件夹','安卓','浏览器需要支持选择文件夹。请保持酒馆运行，授权时选择 Termux → SillyTavern。');
    again();
  }
  function termuxConflict(who,message='') {
    if (!desktop.choose || !desktop.repair) return needPicker();
    const offline=desktop.repairOnly;
    present(message?'修复未完成':offline?'修复首次安装':'安装器目录被占用',message ||
      (offline?'使用修复卡内的程序，保留原角色卡和聊天。':'将从官方仓库获取程序，保留同名目录和原文件。'));
    action(buttons,'一键修复',event=>chooseFolder(event,who,true),true);
    again();
    group('folder','选择酒馆文件夹','第 1 步','点左上角 ☰ → Termux → SillyTavern，再点「使用此文件夹」。');
    group('patch','确认修复',who.handle,'确认账号后允许保存更改。只安装服务和账号舞台，不动存档和资源。');
    group('screen','重启酒馆','最后一步','看到安装成功提示再重启，回到原聊天打开「安装与资源」。');
  }
  function gitStep(who) {
    const installer=desktop;
    if(who.kind==='remote' && !who.serverAdmin) {
      present('请由服主安装','请让服主用酒馆管理员账号打开这张卡，安装服务并下载资源。\n已经装过？请服主重启酒馆后重新检查。');
      again();return;
    }
    if(who.serverAdmin && !/^[\p{L}\p{N}_-][\p{L}\p{N}_.-]*$/u.test(who.handle)) {
      present('请核对账号目录','当前目录名需要手动指定，请服主按安装说明选择账号目录。');again();return;
    }
    if(who.kind==='other') {
      present('请用本机 Chrome 打开','Windows 请在运行酒馆的电脑上使用 Chrome，允许选择酒馆文件夹。其他主机可按仓库说明安装。');
      again();return;
    }
    const luker=who.kind==='luker',termux=who.kind==='termux';
    if(luker && who.enableFirst)return lukerStep(who,installer);
    const mobileFolder=termux && installer.choose && installer.inspect;
    if(!who.installed) {
      const conflict=termux && blockedInstall?.installer===installer &&
        blockedInstall.handle===who.handle && blockedInstall.version===who.version;
      if(conflict || (termux && installer.repairOnly))return termuxConflict(who);
      present(who.serverAdmin?'服务器首次安装':'首次安装',who.serverAdmin?
        '请由能管理服务器的服主操作。\n先用酒馆安装扩展，再复制一条命令到服务器。':
        luker ? '通过 Luker 从 Git 安装服务插件。\n插件会在重启后随酒馆运行。' :
        '通过酒馆从 Git 安装当前账号的扩展。\n请只安装你信任的程序。');
      group('patch',luker?'安装服务插件':'安装扩展程序','第 1 步','由酒馆获取「魔裁百破」服务安装器。');
      group('folder',who.serverAdmin?'在服务器安装服务':luker?'检查插件开关':termux && !mobileFolder?'完成服务安装':'选择酒馆文件夹','第 2 步',
        who.serverAdmin?'选择「Linux 直装」或「Docker 容器」，按提示在对应的终端执行。':
        luker?(who.enabled?'已开启，无需再次设置。':'安装后确认开启服务端插件并保存。'):mobileFolder?'从左上角菜单进入 Termux，选 SillyTavern。授权后自动安装。':
        termux?'建议用支持选择文件夹的手机浏览器打开本机酒馆。':'选择放着 Start.bat 的文件夹，确认后写入服务插件。');
      group('screen','重启酒馆','第 3 步','回到原聊天，选择画质并下载资源。');
      action(buttons,'安装扩展程序',async event=>{
        if(!event.isTrusted)return;
        const id=++serial; busy=true;
        const valid=()=>id===serial && active() && desktop===installer;
        present('正在安装扩展','正在通过酒馆从 Git 获取程序，请保持页面打开。');
        try {
          const installed=await installer.installGit(who,valid);
          if(valid())gitStep(installed);
        } catch(e) {
          if(valid()) {
            if(termux && e.extensionConflict){
              blockedInstall={installer,handle:who.handle,version:who.version};
              gitStep(who);
              return;
            }
            present('安装未完成',e.installHint || '请检查网络与酒馆状态，再点「重新检查」。');
            again();
          }
        } finally {if(id===serial)busy=false;}
      },true);
      again();return;
    }
    blockedInstall=undefined;
    if(luker)return lukerStep(who,installer);
    if(who.serverAdmin)return serverStep(who);
    if(termux && !mobileFolder)return needPicker();
    firstInstall(who);
  }
  function firstInstall(who, message = '') {
    const git=desktop?.git;
    const mobile=who.kind==='termux';
    present(message ? '安装未完成' : git?'扩展已安装':'首次安装', message || (mobile ?
      '选择手机里的 SillyTavern 文件夹。\n授权后自动安装，无需输入命令。' : '选择这台电脑上的酒馆目录。\n确认后自动安装服务和舞台。'));
    group('folder','选择酒馆文件夹','第 1 步',mobile ?
      '点左上角 ☰ → Termux → SillyTavern，再点「使用此文件夹」。' : '选平时双击 Start.bat 的那一层，点「允许」查看。');
    group('patch','确认安装','第 2 步',mobile ?
      '允许查看所选目录，核对账号后点「确认安装」和「保存更改」。' : '核对账号后，允许 Chrome 写入该文件夹。');
    group('screen','重启酒馆','第 3 步','重新打开这张卡，选择要下载的画质。');
    action(buttons,'选择酒馆文件夹',event=>chooseFolder(event,who),true);
    if(!git)action(buttons,'下载服务扩展',download);
    again();
  }
  async function chooseFolder(event,who,repair=false) {
    const installer=desktop;
    const back=repair?termuxConflict:firstInstall;
    if (!event.isTrusted) return;
    const id=++serial; busy=true;
    const valid=()=>id===serial && active() && desktop===installer;
    try {
      const root=await installer.choose();
      if (!valid()) return;
      present(repair?'正在准备修复':'正在核对安装位置',repair?
        (installer.repairOnly?'正在核对修复卡内的程序。':'正在获取并核对官方程序，请保持页面打开。'):
        installer.git?'正在逐个检查酒馆从 Git 取得的文件。':'检查当前酒馆、账号和卡内程序。');
      const progress=(n,total)=>{
        if(!valid())return;
        bar.hidden=false;bar.max=total;bar.value=n;
        details.textContent='已检查 '+n+' / '+total+' 个文件';
      };
      const setup=repair ? await installer.repair(root,current(),who,progress,valid)
        : await installer.inspect(root,current(),who,progress);
      if (!valid()) return;
      present(repair?'确认修复到本机':'确认安装到本机',repair?
        '将安装服务和账号舞台。已有同名目录会保留，重启后服务随酒馆运行。':'服务插件将随酒馆运行。请只安装来自可信作者的角色卡。');
      group('folder',setup.name,'版本 '+who.version,'服务插件 · plugins/manosaba');
      group('screen','账号舞台',who.handle,'扩展 · extensions/manosaba-stage');
      group('edit','服务插件',setup.changed?'需开启':'已开启',setup.changed?
        '先备份 config.yaml，再开启服务插件。'+(setup.others.length?'重启也会加载已有插件，请先核对：'+setup.others.join('、'):''):
        '沿用当前酒馆配置。');
      action(buttons,repair?'确认修复':'确认安装',e=>{if(e.isTrusted && valid()) return installToFolder(setup,who,back);},true);
      action(buttons,'返回',()=>back(who));
    } catch(e) {
      if (valid()) back(who,e.name==='AbortError'?'已取消选择。':e.installHint || '无法读取此目录，请重新选择酒馆文件夹。');
    } finally { if (id===serial) busy=false; }
  }
  async function installToFolder(setup,who,back) {
    const id=++serial; busy=true;
    const valid=()=>id===serial && active();
    present('正在安装','请允许浏览器保存更改，完成前保持页面打开。');
    const progress=(n,total,part)=>{
      if (!valid()) return;
      note.textContent=(part==='复核'?'正在复核已保存的文件。':'正在写入并检查'+part+'文件。')+'\n完成前请保持页面打开。';
      bar.hidden=false; bar.max=total; bar.value=n;
      details.textContent='已核对 '+n+' / '+total+' 个文件';
    };
    try {
      await setup.install(valid,progress);
      if (!valid()) return;
      present('已安装，请重启酒馆',who.kind==='termux' ?
        '保存进度，按平时的方式重启酒馆。\n保留此页面，回来点「刷新并继续」。' :
        '保存进度，关闭酒馆命令窗口。\n再双击 '+setup.launcher+'。');
      if (setup.changed) details.textContent='原配置已备份到 '+setup.backup;
      group('patch','服务与舞台已安装',who.handle,'保留此页面，酒馆重启后将自动检测。');
      group('screen','下一步','下载资源','刷新页面后回到原聊天，在「安装与资源」选择画质。');
      const reconnect=action(buttons,'检查重启状态',()=>{win.clearTimeout(timer);void waitForService();},true);
      const waitForService=async()=>{
        if (!valid()) return;
        reconnect.disabled=true;
        try {
          const r=await win.fetch(base+'setup',{credentials:'same-origin',cache:'no-store',redirect:'error',signal:win.AbortSignal.timeout(4000)});
          if (r.ok && (await r.json()).plugin==='manosaba' && valid()) {
            present('酒馆已重启','刷新页面加载新扩展，再进入原聊天。');
            action(buttons,'刷新并继续',()=>win.location.reload(),true);
            return;
          }
        } catch {}
        if (valid()) {
          reconnect.disabled=false;
          timer=win.setTimeout(waitForService,2500);
        }
      };
      timer=win.setTimeout(waitForService,2500);
    } catch(e) {
      if (valid()) back(who,e.installHint || '浏览器未能写入全部文件。请检查权限和磁盘空间，再选同一目录重试。');
    } finally { if (id===serial) busy=false; }
  }
  function later(id) {
    win.clearTimeout(timer);
    timer = win.setTimeout(() => { if (dialog && id === serial && active()) void check(true, false); }, 850);
  }

  function showProgress(job = {}, serverTime) {
    job=job || {};
    const {phase,total,done=0,speed=0,attempt=0}=job;
    const volume=job.partTotal>1?'（第 '+job.partIndex+'/'+job.partTotal+' 卷）':'';
    const title=({transfer:'正在下载/传输',verify:'正在核对 SHA-256',index:'正在读取资源目录',
      scan:'正在检查已有文件',extract:'正在安装',retry:'准备重试',finalize:'正在核对安装结果',
      activate:'正在加载资源'})[phase] || '正在准备';
    const hints=[];
    if(phase==='transfer'){
      if(job.offset>0)hints.push('从 '+fmt(job.offset)+' 续传');
      if(job.parallel)hints.push('双路下载');
      if(speed>0)hints.push(speed<1e6?Math.round(speed/1000)+' KB/s':fmt(speed)+'/s');
      if(total>done)hints.push('还剩 '+fmt(total-done));
    }
    if(phase==='verify')hints.push(job.cached?'正在复用本地暂存包':'正在核对已保存的文件');
    if(job.cached && phase==='scan')hints.push('正在复核上一卷，无需重复下载');
    if(phase==='retry')hints.push('第 '+attempt+' / '+job.maxRetries+' 次重试');
    if(phase==='transfer' && serverTime-job.updatedAt>8000)hints.push('等待数据，断线后将自动重试');
    else if(job.reason && (phase==='retry' || phase==='transfer'))hints.push(job.reason);
    present(title+volume,hints.join(' · ') || '任务在酒馆主机上进行，关闭面板后仍会继续。',true);
    if(hints.length>1){
      note.replaceChildren();
      for(const [i,hint] of hints.entries()){
        if(i)note.append(' · ');
        el(note,'span',hint).style.display='inline-block';
      }
    }
    const bytes=phase==='transfer' || phase==='verify' && total>1;
    const numeric=total>0 && (phase!=='verify'||bytes);
    bar.hidden=false;
    let result='';
    if(numeric){
      bar.max=total;bar.value=done;
      const count=bytes?fmt(done)+' / '+fmt(total):done+' / '+total+' 项';
      result=Math.floor(100*done/total)+'%　'+count;
    }else bar.removeAttribute('value');
    bar.setAttribute('aria-label',title+volume);
    details.textContent=[result,job.file].filter(Boolean).join('\n');
  }

  async function submit(from, file, options = {}) {
    if (!active()) return;
    const id = ++serial; busy = true;
    present('准备资源', from === 'upload' ? '正在把选中的 ZIP 传给当前酒馆…' : '正在通知酒馆…');
    try {
      const headers = new win.Headers(getHeaders());
      headers.set('Content-Type', 'application/json');
      headers.set('X-Manosaba-Media', '2');
      const payload = {from, ...(options.edition && {edition: options.edition}),
        ...(from === 'download' && options.url && {url: options.url}),
        ...(options.target && {target: options.target}), ...(options.voiceScope && {voiceScope: options.voiceScope})};
      const response = await win.fetch(base + 'media/start', {
        method: 'POST', headers, body: JSON.stringify(payload), credentials: 'same-origin', redirect: 'error',
      });
      if (id !== serial || !active()) return;
      const result = await response.json().catch(() => ({}));
      if (!response.ok && response.status !== 409) {
        throw Error(result.message || errors[result.error] || ('提交失败（HTTP ' + response.status + '）'));
      }
      if (file && response.ok) {
        const chunkSize = result.chunkSize || 4 * 1024 * 1024;
        headers.set('Content-Type', 'application/octet-stream');
        headers.set('X-Manosaba-Upload', result.upload);
        bar.hidden = false; bar.max = file.size; bar.value = 0;
        for (let offset = 0; offset < file.size; offset += chunkSize) {
          const end = Math.min(offset + chunkSize, file.size);
          headers.set('X-Manosaba-Offset', String(offset));
          const part = await win.fetch(base + 'media/file', {
            method: 'POST', headers, body: file.slice(offset, end), credentials: 'same-origin', redirect: 'error',
          });
          if (!part.ok || (await part.json()).received !== end) throw Error('分块传输中断，请重新检查资源后重试。');
          if (id === serial && dialog) {
            bar.value = end;
            details.textContent = (end / 1e6).toFixed(1) + ' / ' + (file.size / 1e6).toFixed(1) + ' MB';
          }
        }
      }
      busy = false; void check(true, false);
    } catch (e) {
      if (id !== serial || !active()) return;
      busy = false; present('未完成安装', e.message); again();
    }
  }

  async function cleanup(opts) {
    if (!active()) return;
    const id = ++serial; busy = true;
    try {
      const headers = new win.Headers(getHeaders());
      headers.set('Content-Type', 'application/json');
      const r = await win.fetch(base + 'media/cleanup', {
        method: 'POST', headers, body: JSON.stringify(opts), credentials: 'same-origin', redirect: 'error',
      });
      const data = await r.json().catch(() => ({}));
      if (!r.ok) throw Error(data.message || '清理失败');
      busy = false;
      if (id === serial && active()) {
        present('清理完成', '已释放 ' + fmt(data.freedBytes) + '（聊天记录与存档未改动）。');
        if (data.kept?.length) details.textContent = '已保留 ' + data.kept.length + ' 个目录。' +
          [...new Set(data.kept.map(x => x.reason))].join('、') + '。';
        action(buttons, '返回管理面板', refresh, true);
      }
    } catch (e) {
      if (id !== serial || !active()) return;
      busy = false; present('未完成清理', e.message); again();
    }
  }

  function choose(report) {
    const input = el(buttons, 'input');
    input.type = 'file'; input.accept = '.zip,application/zip'; input.hidden = true;
    input.addEventListener('change', () => {
      const file = input.files?.[0]; input.remove();
      if (!file || !active()) return;
      if (file.size !== (report.totalBytes ?? report.bytes)) {
        present('文件大小不符', '请选择 ' + report.file + '，不要选择程序包或角色卡。');
        again(); return;
      }
      present('导入到当前酒馆', '把所选 ZIP 传到 ' + win.location.host + ' 并安装。');
      details.textContent = file.name + ' · ' + fmt(file.size);
      action(buttons, '确认导入', () => submit('upload', file, {edition: '720'}), true);
      action(buttons, '返回', refresh);
    }, {once: true});
    input.click();
  }

  async function saveLocation(targetPath) {
    if (!active()) return;
    const id = ++serial; busy = true;
    try {
      const headers = new win.Headers(getHeaders());
      headers.set('Content-Type', 'application/json');
      const r = await win.fetch(base + 'media/location', {
        method: 'POST', headers, body: JSON.stringify({path: targetPath}), credentials: 'same-origin', redirect: 'error',
      });
      const data = await r.json().catch(() => ({}));
      if (!r.ok) throw Error(data.message || '保存位置失败');
      busy = false;
      if (id === serial && active()) void check(true, true);
    } catch (e) {
      if (id !== serial || !active()) return;
      busy = false; present('未能修改位置', e.message); again();
    }
  }

  // 图标只用固定路径。主机返回的目录、包名和错误都作为纯文本展示。
  const icons = {
    folder: 'M2 19V5h7l2 3h11v11z M3 11h18',
    screen: 'M2 4h20v13H2z M6 21h12 M12 17v4 M10 8l5 2.5-5 2.5z',
    patch: 'M12 2l9 5v10l-9 5-9-5V7z M3 7l9 5 9-5 M12 12v10 M7.5 4.5l9 5',
    voice: 'M8 6a4 4 0 0 1 8 0v6a4 4 0 0 1-8 0z M4 11v1a8 8 0 0 0 16 0v-1 M12 20v3 M8 23h8 M8 7h3 M8 10h3',
    disk: 'M2 13l3-9h14l3 9v7H2z M2 13h20 M17 16.5h1 M13 16.5h1',
    edit: 'M4 16 17 3l4 4L8 20l-5 1z M14 6l4 4 M4 16l4 4',
  };
  function group(icon, title, meta, description) {
    const box = el(extraBox, 'div', null, 'ms-group');
    const glyph = el(box, 'span', null, 'ms-icon');
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="#e4bca7" stroke-width="1.45" stroke-linejoin="round" stroke-linecap="round"><path d="${icons[icon]}"/></svg>`;
    glyph.style.backgroundImage = `url("data:image/svg+xml,${encodeURIComponent(svg)}")`;
    const info = el(box, 'div');
    const caption = el(info, 'div', null, 'ms-caption');
    el(caption, 'h3', title);
    if (meta) el(caption, 'span', meta, 'ms-meta');
    if (description) {
      const desc = el(info, 'div', null, 'ms-desc');
      // 长路径优先按目录换行，复制时不混入空格。
      const parts = icon === 'folder' ? description.split(/(?<=[/\\])/) : [description];
      for (const [i, part] of parts.entries()) {
        if (i) el(desc, 'wbr');
        desc.append(part);
      }
    }
    return el(box, 'div', null, 'ms-controls');
  }

  function displayPath(s, path) {
    // 仅简写 Termux 的家目录。路径输入框、保存和预设选择仍使用绝对路径。
    return s.host === '安卓 Termux' ? path.replace(/^\/data\/data\/com\.termux\/files\/home\//, '~/') : path;
  }

  function openLocationPicker(s) {
    if (!active()) return;
    present('选择资源保存位置', '切换后不会搬移旧文件。语音默认存放在同级 voices 目录。');
    details.textContent = '当前目录\n' + displayPath(s, s.libraryPath || s.location || '');
    for (const p of (s.locationPresets || [])) {
      const selectedPath = p.path === s.libraryPath;
      const tag = p.freeBytes != null ? '剩余 ' + fmt(p.freeBytes) : '';
      const row = group('folder', p.id === 'st_data' ? '酒馆数据目录（推荐）' : p.label, tag, displayPath(s, p.path));
      if (selectedPath) {
        el(row, 'span', '使用中', 'ms-meta');
      } else {
        action(row, '选择', () => saveLocation(p.path)).title = p.label;
      }
    }
    const custom = group('edit', '自定义路径');
    custom.classList.add('ms-custom');
    const input = el(custom, 'input');
    input.type = 'text';
    input.setAttribute('aria-label', '自定义绝对路径');
    input.placeholder = s.host === 'Windows' ? '如 D:\\ManosabaMedia\\resources' : '请输入绝对路径';
    input.value = s.libraryPath || '';
    action(custom, '保存路径', () => saveLocation(input.value));
    action(buttons, '返回', refresh, true);
  }

  function readSeenVersion() {
    try { return win.localStorage?.getItem('manosaba.changelog.seen') || ''; } catch { return ''; }
  }
  function markSeenVersion(v) {
    try { if (v) win.localStorage?.setItem('manosaba.changelog.seen', String(v)); } catch {}
    win.manosabaService?.readNotice?.(v);
  }
  // 旧服务的日志包含工程版本。优先读取能保留 1.00 尾零的玩家记录。
  async function playerNotes(updates) {
    const visible = list => Array.isArray(list)
      ? list.filter(v=>(v?.noticeAt==null || Date.parse(v.noticeAt)<=Date.now()) && typeof v?.version==='string' && /^[1-9]\d*\.\d{2}$/.test(v.version))
        .sort((a,b)=>Number(b.version)-Number(a.version)).slice(0,5) : [];
    const notes=visible(updates?.changelog);
    if (notes.length || !localNotes || updates?.publicOnly) return notes;
    return visible((await localNotes().catch(()=>null))?.changelog);
  }

  async function recheckUpdates() {
    if (!active()) return;
    const id = ++serial; busy = true;
    present('正在检查更新', '');
    try {
      const headers = new win.Headers(getHeaders());
      headers.set('Content-Type', 'application/json');
      const r = await win.fetch(base + 'media/check-updates', {
        method: 'POST', headers, body: '{}', credentials: 'same-origin', redirect: 'error',
      });
      if (!r.ok) throw Error('检查失败（HTTP ' + r.status + '）');
      const data = await r.json().catch(() => ({}));
      busy = false;
      if (id !== serial || !active()) return;
      const latest = await win.fetch(base + 'setup', {credentials: 'same-origin', cache: 'no-store'}).then(x => x.json()).catch(() => null);
      if (latest && id === serial && active()) {
        const updates=data.updates || latest.updates;
        const notes=await playerNotes(updates);
        if (id===serial && active()) openChangelog({...latest, updates:{...updates,changelog:notes}, patches:data.patches || latest.patches},true);
      } else {
        void check(true, false);
      }
    } catch (e) {
      if (id !== serial || !active()) return;
      busy = false; present('未能检查更新', e.message || '当前网络无法访问发布源，已保留本地通告。'); again();
    }
  }

  async function runWorldbookUpdate(wbMeta, restoreEmpty = false) {
    if (!active()) return;
    const id = ++serial; busy = true;
    present('正在热更世界书', '更新前自动备份原文件，保留你自改、自建和主动删除的条目…');
    try {
      const wi = win.__manosabaWorldInfo || await import('/scripts/world-info.js').catch(() => null);
      const targetName = wbMeta?.worldName || '魔裁百破 · 酒馆演出';
      // 只让酒馆自己的待保存编辑完成。缓存可能比另一页已保存的正文旧，不能主动写回。
      if (wi?.worldInfoCache?.has?.(targetName)) {
        const constants = await import('/scripts/constants.js').catch(() => null);
        await new Promise(resolve => win.setTimeout(resolve, (constants?.debounce_timeout?.relaxed ?? 1000) + 150));
        if (id !== serial || !active()) return;
      }
      const headers = new win.Headers(getHeaders());
      headers.set('Content-Type', 'application/json');
      const r = await win.fetch(base + 'media/update-worldbook', {
        method: 'POST', headers,
        body: JSON.stringify({worldName: targetName, restoreEmpty}),
        credentials: 'same-origin', redirect: 'error',
      });
      const data = await r.json().catch(() => ({}));
      if (!r.ok) throw Error(data.message || '世界书更新失败');
      // 清除目标世界书缓存并重新拉取，确保下一次加载和已打开编辑器拿到新版内容。
      const updatedName = data.worldName || targetName;
      wi?.worldInfoCache?.delete?.(updatedName);
      await (wi?.updateWorldInfoList?.() ?? win.SillyTavern?.getContext?.()?.updateWorldInfoList?.());
      await wi?.loadWorldInfo?.(updatedName);
      if (doc.querySelector('#world_editor_select option:checked')?.textContent?.trim() === updatedName) {
        if (wi?.showWorldEditor) await wi.showWorldEditor(updatedName);
        else wi?.reloadEditor?.(updatedName, false);
      }
      busy = false;
      if (id === serial && active()) {
        const extraDel = data.skippedDeleted ? `、尊重已删除 ${data.skippedDeleted} 条` : '';
        const msg = `新增 ${data.added} 条、更新 ${data.updated} 条、未变 ${data.unchanged} 条。\n已保留你修改/冲突的条目 ${data.preservedCustom} 条、自建条目 ${data.preservedUserAdded} 条${extraDel}。`;
        const empty = data.totalEntries === 0 && data.skippedDeleted > 0;
        present(empty ? '当前世界书为空' : '世界书热更完成',
          empty ? '已保留空书。若旧版首次同步没有装入条目，可在这里恢复官方内容。' : msg);
        details.textContent = data.backupPath ? '原世界书已备份至：manosaba-backups' : '已写入酒馆世界书目录。';
        if (empty) action(buttons, '恢复空书的官方条目', () => runWorldbookUpdate(wbMeta, true));
        action(buttons, '返回管理面板', refresh, true);
      }
    } catch (e) {
      if (id !== serial || !active()) return;
      busy = false; present('世界书未更新', e.message); again();
    }
  }

  // Both the chat and Git installer can open this panel on the same page.
  // Reattach to their original POST instead of deep-checking a legacy host.
  const programRequest = Symbol.for('manosaba.programUpdate');
  async function requestProgram() {
    const headers = new win.Headers(getHeaders());
    headers.set('Content-Type', 'application/json');
    const r = await win.fetch(base + 'media/update-service', {
      method:'POST', headers, body:'{}', credentials:'same-origin', redirect:'error',
    });
    const data = await r.json().catch(() => ({}));
    if (!r.ok) throw Error(data.message || '程序更新失败');
    return data;
  }

  function renderProgram(job, seconds) {
    const stages = {
      manifest: '正在读取更新清单', locate: '正在查找并核对程序包',
      transfer: job?.total && job.done === job.total ? '程序包已收齐，等待传输结束' : '正在下载程序包',
      retry: '网络连接中断，正在重试', verify: '正在核对程序包',
      index: '正在读取程序包目录', apply: '正在比较、备份和写入文件', sync: '正在更新账号前端',
    };
    const amount = !job?.total ? '' : job.phase === 'apply'
      ? ' · ' + job.done + ' / ' + job.total
      : ' · ' + fmt(job.done) + ' / ' + fmt(job.total);
    note.textContent = (stages[job?.phase] || '等待酒馆返回更新结果') + amount;
    details.textContent = (seconds > 0 ? '已等待 ' + seconds + ' 秒。' : '') +
      (job ? '请保持酒馆运行。' : '暂时没有分步进度，请勿重复更新、重启或清理缓存。');
  }

  function followProgram(request, id) {
    const visible = () => id === serial && active() && dialog && win[programRequest] === request;
    timer = win.setTimeout(async () => {
      if (!visible()) return;
      let job;
      if (!request.legacy) {
        try {
          const r = await win.fetch(base + 'setup?progress=program', {
            credentials:'same-origin', cache:'no-store', redirect:'error', signal:win.AbortSignal.timeout(4000),
          });
          const s = r.ok && await r.json();
          if (s?.plugin === 'manosaba') {
            job = s.programUpdate;
            request.legacy = !Object.hasOwn(s, 'programUpdate');
          }
        } catch { /* A status timeout does not cancel the update. */ }
      }
      if (!visible()) return;
      request.lastJob = job;
      renderProgram(job, Math.floor((Date.now() - request.start) / 1000));
      followProgram(request, id);
    }, request.legacy ? 3000 : 900);
  }

  async function runServiceUpdate() {
    if (!active()) return;
    const id = ++serial; busy = true;
    win.clearTimeout(timer);
    present('正在更新程序', '正在准备程序包，请保持酒馆运行…');
    const resumed = win[programRequest];
    const request = win[programRequest] ??= {
      start: Date.now(),
      result: requestProgram().finally(() => { delete win[programRequest]; }),
    };
    if (resumed) renderProgram(request.lastJob, Math.floor((Date.now() - request.start) / 1000));
    followProgram(request, id);
    try {
      const data = await request.result;
      if (id === serial && active()) {
        busy = false;
        if (data.extensionSynced !== true) {
          present('账号前端未更新', '请检查账号扩展目录与配套程序包后重试。' +
            (data.restartRequired ? '服务端文件已改变，仍需重启酒馆。' : ''));
          again();
          return;
        }
        const tip = data.restartRequired
          ? `共更新 ${data.changedFiles} 个文件（含服务端代码），请重启一次酒馆后生效。`
          : `共更新 ${data.changedFiles} 个前端文件，刷新页面即可生效（无需重启酒馆）。`;
        present('程序扩展已更新', tip);
        details.textContent = data.backupDir ? '旧版文件已自动备份，聊天与存档未改动。' : '当前已是最新文件。';
        action(buttons, '返回管理面板', refresh, true);
      }
    } catch (e) {
      if (id !== serial || !active()) return;
      busy = false; present('程序未更新', e.message); again();
    }
  }

  function openChangelog(s, checked=false) {
    if (!active()) return;
    const u = s.updates;
    const list = Array.isArray(u?.changelog) ? u.changelog.filter(v=>v?.noticeAt==null || Date.parse(v.noticeAt)<=Date.now()) : [];
    if (!list.length) {
      present('更新日志', u?.publicOnly && !u.remoteReachable ? '未能取得云端通告，请稍后再试。' : '当前没有可读的日志。');
      action(buttons,'返回',refresh);
      return;
    }
    markSeenVersion(list[0].version);
    present('更新日志','');
    dialog.setAttribute('data-journal','');
    dialog.setAttribute('aria-label','魔裁百破 · 更新日志');
    const pages = dialog.querySelector('.ms-pages');
    const book = el(pages,'div',null,'mj-book');
    const left = el(book,'div',null,'mj-left');
    const title = el(left,'h2',null,'mj-heading');
    const titleLabel=el(title,'span','更新日志');
    const frame = el(left,'div',null,'mj-portrait');
    const figure = el(frame,'img',null,'mj-figure');
    figure.draggable = false;
    figure.alt = '';
    const enlarge = action(frame,'',()=>{
      fullImage.src=figure.src;
      full.hidden=false;
      full.focus({preventScroll:true});
    });
    enlarge.className='mj-enlarge';
    enlarge.setAttribute('aria-label','放大 2027 新年合照');
    enlarge.title='点开查看完整合照';
    const full=action(book,'',()=>{
      full.hidden=true;
      enlarge.focus({preventScroll:true});
    });
    full.hidden=true;
    full.className='mj-full-photo';
    full.setAttribute('aria-label','收起合照');
    const fullImage=el(full,'img');
    fullImage.alt='魔裁百破 · 2027 新年合照';
    const sign = el(left,'div',null,'mj-sign');
    const nav = el(left,'div',null,'mj-tools');
    action(nav,'返回',refresh);
    const count = el(nav,'span','', 'mj-count');
    count.hidden=list.length===1;
    if (s.legacy) action(nav,'返回游戏',close);
    else action(nav,'检查更新',recheckUpdates);

    const right = el(book,'div',null,'mj-right');
    const meta = el(right,'div',null,'mj-meta');
    const version = el(meta,'span','', 'mj-edition');
    const date = el(meta,'time','', 'mj-date');
    const reader = el(right,'div',null,'mj-reader');
    const article = el(reader,'article',null,'mj-article');
    article.tabIndex = 0;
    article.setAttribute('aria-live','polite');
    function syncScroll() {
      const h=article.clientHeight, total=article.scrollHeight, y=article.scrollTop;
      reader.toggleAttribute('data-more',total>h+1);
      if (!h || total<=h+1) return;
      reader.style.setProperty('--length',100*h/total+'%');
      reader.style.setProperty('--top',100*y/total+'%');
      reader.style.setProperty('--start',y>1?'1em':'0px');
      reader.style.setProperty('--end',y+h<total-1?'1.4em':'0px');
    }
    article.addEventListener('scroll',syncScroll,{passive:true});
    if (win.ResizeObserver) {
      journalSize=new win.ResizeObserver(syncScroll);
      journalSize.observe(article);
    }
    doc.fonts?.ready.then(syncScroll);
    const controls = el(right,'div',null,'mj-controls');
    const previewStatus = () => {
      if (u.publicOnly) return u.remoteReachable ? '已发布 '+u.publishedVersion : '云端核对失败';
      const local=(u.previewFallback ? '日志读取失败，沿用 ' : '开发版 ')+(u.previewVersion || '—');
      if (!u.checkedAt) return local;
      if (!u.remoteReachable) return local+' · '+(u.remoteReason==='invalid_manifest'?'云端通告格式错误':'云端核对失败');
      return local+' · 已发布 '+u.publishedVersion;
    };
    const statusText = s.development ? previewStatus() : u.restartRequired ? '请重启酒馆' : u.hasUpdate ? '有更新' :
      !checked ? '' : u.remoteReason === 'stale_manifest' ? '本机版本高于云端' :
      u.remoteReachable ? '已是最新版' : '无法连接更新源';
    const state = el(controls,'div',statusText,'mj-state');
    if (u.checkedAt) state.title = '最近核对 ' + u.checkedAt.replace('T',' ').slice(0,19);
    const actions = el(controls,'div',null,'mj-update');
    const patches = (s.patches || []).filter(p=>!p.ready);
    if (patches.length && s.download) {
      action(actions,'热更 ' + patches.length + ' 个补丁',()=>submit('download',null,{target:'patches',edition:s.activeEdition})).className='mj-patch';
    }
    const components = u.components || {};
    if (components.worldbook) {
      const sync = action(actions,'同步世界书',()=>runWorldbookUpdate(components.worldbook));
      sync.title = '同步世界书（保留自改）';
      sync.setAttribute('aria-label',sync.title);
    }
    if (s.manager && components.service) action(actions,'更新程序',runServiceUpdate).setAttribute('aria-label','更新程序与前端');
    else if (s.manager && !s.legacy) {
      const hint = action(actions,'离线更新说明',()=>{
        present('离线更新','把同一次发布的 release-manifest.json 和程序 ZIP 放在酒馆主机服务端的 index.mjs 旁，再点「检查更新」。');
        action(buttons,'返回日志',()=>openChangelog(s),true);
      });
      hint.title = '未找到程序清单';
    }

    const history = el(book,'nav',null,'mj-history');
    history.setAttribute('aria-label','版本胶卷');
    let currentPage = 0;
    function turn(step) {
      const target = currentPage + step;
      if (target >= 0 && target < list.length) select(target);
    }
    function arrow(step,cls,label) {
      if (list.length===1) return null;
      const button=action(history,'',()=>turn(step));
      button.className='mj-arrow '+cls;
      button.setAttribute('aria-label',label);
      return button;
    }
    const prev = arrow(-1,'mj-prev','上一版');
    const reel = el(history,'div',null,'mj-reel');
    const next = arrow(1,'mj-next','下一版');
    // 角色跟着发布记录走。插入新日志、重新排序都不改变旧版的肖像和服装。
    const names = new Map(Object.entries({
      Ema:'樱羽艾玛',Hiro:'二阶堂希罗',Leia:'莲见蕾雅',Coco:'泽渡可可',Alisa:'紫藤亚里沙',
      Sherry:'橘雪莉',Noah:'城崎诺亚',Miria:'佐伯米莉亚',Nanoka:'黑部奈叶香',Hanna:'远野汉娜',
      Margo:'宝生玛格',Meruru:'冰上梅露露',AnAn:'夏目安安'
    }));
    const warden = {name:'典狱长',icon:'UI/WitchBook/Profile_Warden.png',art:'Characters/warden/12.png'};
    function presenter({journal}) {
      if(journal?.kind==='major' && journal.artwork==='newyear-2027'){
        const art='CharacterPreviews/newyear-2027.jpg';
        return {name:'2027 新年合照',icon:art,art,group:true};
      }
      if(journal?.kind==='major' && journal.character==='Jailer'){
        return {name:'看守',icon:'UI/WitchBook/Profile_Jailer.png',art:'Characters/jailer/1.png'};
      }
      if (journal?.kind !== 'major' || !names.has(journal.character)) return warden;
      const id = journal.character;
      const outfit=journal.outfit ?? 'regular';
      if (typeof outfit !== 'string' || !/^[a-z][a-z0-9-]{0,31}$/.test(outfit)) return warden;
      const suffix=outfit==='regular'?'':'_'+outfit;
      return {name:names.get(id),icon:'UI/WitchBook/Profile_'+id+suffix+'.png',art:'CharacterPreviews/'+id.toLowerCase()+suffix+'.png'};
    }
    const hosts = list.map(presenter);
    function showHost(host) {
      frame.toggleAttribute('data-guest',host !== warden && !host.group);
      frame.toggleAttribute('data-group',!!host.group);
      titleLabel.textContent=host.group?'新年特刊':'更新日志';
      enlarge.hidden=!host.group;
      full.hidden=true;
      figure.alt=host.group?'魔裁百破 · 2027 新年合照':'';
      figure.src=base+'resource/'+host.art;
      sign.replaceChildren();
      for (const c of host.name) el(sign,'span',c);
    }
    const shots = list.map((v,i)=>{
      const b = action(reel,'',()=>select(i));
      b.className='mj-shot';
      b.toggleAttribute('data-group',!!hosts[i].group);
      b.title = v.version + ' · ' + v.title;
      b.setAttribute('aria-label',b.title);
      const image = el(b,'img');
      image.alt=hosts[i].name;image.draggable=false;
      image.onerror=()=>fallback(i);
      image.src=base+'resource/'+hosts[i].icon;
      const label = el(b,'span',null,'mj-caption');
      el(label,'span',v.version);
      return b;
    });
    function fallback(i) {
      if (hosts[i]===warden) return;
      hosts[i]=warden;
      shots[i].querySelector('img').alt=warden.name;
      shots[i].querySelector('img').src=base+'resource/'+warden.icon;
      if (currentPage===i) showHost(warden);
    }
    figure.onerror=()=>fallback(currentPage);

    function select(i) {
      const item = list[i];
      currentPage=i;
      if (!count.hidden) count.textContent=String(i+1).padStart(2,'0')+' / '+String(list.length).padStart(2,'0');
      showHost(hosts[i]);
      version.textContent=item.version;
      date.textContent=item.date?.replaceAll('-',' . ') || '';
      article.replaceChildren();
      if(item.title) el(article,'h3',item.title,'mj-title');
      if(item.summary) el(article,'p',item.summary,'mj-summary');
      for (const [key,name] of [['story','剧情'],['trial','庭审'],['media','演出'],['added','新增'],['fixed','修复'],['improved','优化']]) {
        const rows=item.sections?.[key];
        if (!Array.isArray(rows) || !rows.length) continue;
        const group=el(article,'div',null,'mj-group');
        el(group,'span',name,'mj-label');
        const ul=el(group,'ul');
        for (const text of rows) el(ul,'li',text);
      }
      if(item.restartRequired) el(article,'div','需重启酒馆','mj-info');
      if(item.footer) el(article,'p',item.footer,'mj-footer');
      article.scrollTop=0;
      syncScroll();
      if (prev) prev.disabled=i===0;
      if (next) next.disabled=i===list.length-1;
      shots.forEach((b,k)=>b.setAttribute('aria-pressed',String(i===k)));
      const target=shots[i];
      const x=target.offsetLeft;
      if (x < reel.scrollLeft) reel.scrollLeft=x;
      else if (x + target.offsetWidth > reel.scrollLeft + reel.clientWidth) reel.scrollLeft=x + target.offsetWidth - reel.clientWidth;
    }
    book.addEventListener('keydown',e=>{
      if(!full.hidden){
        if(e.key==='Escape'){e.preventDefault();e.stopPropagation();full.click();}
        return;
      }
      if(e.key!=='ArrowLeft' && e.key!=='ArrowRight') return;
      e.preventDefault();e.stopPropagation();
      turn(e.key==='ArrowLeft'?-1:1);
      shots[currentPage].focus({preventScroll:true});
    });
    select(0);
    article.focus({preventScroll:true});
  }

  function confirmCleanup(title, description, opts) {
    present(title, description);
    action(buttons, '取消', refresh, true);
    action(buttons, '确认清理', () => cleanup(opts));
  }

  // iOS 版 Luker 把三个目录固定在 Documents 下。按主机路径识别，避免把
  // iPad 浏览器连接的 Windows / Termux 酒馆误当作本机，也不显示沙盒标识。
  function isLuker(s) {
    return s.locationLockedByEnv && s.libraryPath?.replaceAll('\\','/').endsWith('/Documents/ManosabaMedia/resources');
  }

  function openDownloads(s) {
    present('下载资源', '用本地包时，把原画 ZIP 放进 downloads，语音包放进 voices，再返回检查。');
    details.textContent = '文件 → 我的 iPad → Luker → ManosabaMedia';
    action(buttons, '返回并重新检查', refresh, true);
    const pending = Object.values(s.editions).some(ed => !ed.ready) || (s.voices?.total && !s.voices.ready);
    let input;
    if (pending) {
      const row = group('folder', '下载地址', '未预设', '填写发布者提供的 HTTPS 资源目录。仅用于本次下载，请勿输入账号或令牌。');
      row.classList.add('ms-custom');
      input = el(row, 'input');
      input.type = 'url'; input.autocomplete = 'off'; input.spellcheck = false;
      input.placeholder = '粘贴资源目录地址'; input.setAttribute('aria-label', '资源目录地址');
      input.addEventListener('input', () => input.setCustomValidity(''));
    }
    const start = options => {
      let url;
      try { url = new win.URL(input.value.trim()); } catch {}
      if (url?.protocol !== 'https:' || url.username || url.password || url.search || url.hash || /\.(?:zip|bundle)$/i.test(url.pathname)) {
        input.setCustomValidity('请填入 HTTPS 目录地址，不要包含账号、参数、文件名或令牌。');
        input.reportValidity(); return;
      }
      void submit('download', null, {...options, url: url.href});
    };
    for (const id of ['720', 'full']) {
      const ed = s.editions[id];
      if (!ed) continue;
      const label = id === 'full' ? '满血双卷' : '720p 精简版';
      const row = group('screen', label, ed.ready ? (s.activeEdition === id ? '使用中' : '已安装') : fmt(ed.totalBytes),
        ed.ready ? ed.label : '下载完成后自动启用这一画质。');
      if (!ed.ready) action(row, '下载 ' + label, () => start({edition: id}));
    }
    const v = s.voices;
    if (v?.total) {
      const row = group('voice', '独立原声语音', '已装 ' + v.installed + ' / ' + v.total + ' 个',
        v.ready ? '语音已齐全' : '仅补充缺少的包。');
      if (!v.ready) voiceActions(row, start);
    }
  }

  function voiceActions(row, start) {
    for (const [label, voiceScope] of [['补全全部语音','all'], ['仅第一幕','act01'], ['仅第二幕','act02']]) {
      action(row, label, () => start({target: 'voices', voiceScope}));
    }
  }

  function renderExtras(s) {
    if (!s.editions && !s.storage && !s.legacy && !s.development) return;
    const st = s.storage;
    const free = st?.freeBytes != null ? '剩余 ' + fmt(st.freeBytes) : '';
    if (isLuker(s)) {
      group('folder', '保存位置', free, '我的 iPad → Luker → ManosabaMedia → resources');
      if (s.manager && !s.download && s.editions) action(buttons, '下载资源', () => openDownloads(s));
    } else if (s.host==='安卓 Luker' && s.libraryPath?.endsWith('/luker-data/ManosabaMedia/resources') && s.locationLockedByEnv) {
      group('folder','保存位置',free,'Luker 应用存储 → ManosabaMedia → resources');
    } else if (s.libraryPath || s.location) {
      const row = group('folder', '保存位置', free, displayPath(s, s.libraryPath || s.location));
      if (s.locationLockedByEnv) el(row, 'span', '服主指定', 'ms-meta');
      else if (s.locationPresets?.length) action(row, '更改保存位置', () => openLocationPicker(s));
    }

    const altEd = s.activeEdition === 'full' ? s.editions?.['720'] : s.editions?.full;
    if (altEd && (altEd.local || s.download || altEd.ready)) {
      const row = group('screen', '可选画质', altEd.ready ? '已安装' : fmt(altEd.totalBytes), altEd.label);
      if (altEd.local) action(row, '从下载目录安装', () => submit('local', null, {edition: altEd.id}));
      if (s.download && !altEd.ready) action(row, '下载 ' + (altEd.id === 'full' ? '满血双卷' : '720p'), () => submit('download', null, {edition: altEd.id}));
    }

    const pendingPatches = (s.patches || []).filter(p => !p.ready);
    if (pendingPatches.length) {
      const total = pendingPatches.reduce((a, b) => a + (b.bytes || 0), 0);
      const row = group('patch', '增量补丁', `${pendingPatches.length} 个 · ${fmt(total)}`, '只更新变动的文件。');
      if (s.download) action(row, '下载补丁', () => submit('download', null, {target: 'patches', edition: s.activeEdition}));
      action(row, '本地导入补丁', () => submit('local', null, {target: 'patches', edition: s.activeEdition}));
    }

    const v = s.voices;
    if (v?.total > 0) {
      const row = group('voice', '独立原声语音', `已装 ${v.installed} / ${v.total} 个`,
        `${fmt(v.installedBytes)} / ${fmt(v.totalBytes)}`);
      if (s.download && !v.ready) voiceActions(row, opts => submit('download', null, opts));
    }

    if (s.updates?.changelog?.length && s.ready) {
      const u = s.updates;
      const seen = readSeenVersion();
      const unread = seen !== u.changelog[0].version;
      const label = '更新通告 · ' + u.changelog[0].version;
      const btn = action(buttons, label, () => openChangelog(s));
      btn.className = 'ms-cover-link';
      if (unread) el(btn, 'span', null, 'ms-dot');
    } else if (s.manager && !s.ready && s.updates) {
      action(buttons,'检查程序更新',recheckUpdates).className='ms-cover-link';
    } else if (s.development && s.ready) {
      action(buttons,'检查更新',recheckUpdates).className='ms-cover-link';
    }

    if (st) {
      const row = group('disk', '存储与清理', st.activeBytes ? '当前画质占用 ' + fmt(st.activeBytes) : '',
        '保留聊天记录与存档。');
      function remove(label, bytes, message, options) {
        const title = label + ' (' + fmt(bytes) + ')';
        const b = action(row, label, () => confirmCleanup(title, message, options));
        b.classList.add('ms-delete');
        el(b, 'small', fmt(bytes));
      }
      if (st.reclaimableBytes > 0) {
        remove('清理旧版/缓存', st.reclaimableBytes, '将核对旧画质和过期补丁，保留含自改或新增文件的目录。显示大小为最多可释放空间。',
          {pruneStale: true, pruneTemps: true});
      }
      if (st.downloadZipsCount > 0) {
        remove('删除源 ZIP', st.downloadZipsBytes, `将删除主机下载目录中的 ${st.downloadZipsCount} 个配套压缩包。请先确认已安装成功或另有备份。`,
          {pruneStale: false, pruneTemps: false, deleteDownloads: true});
      }
      if (st.voicesBytes > 0) {
        remove('仅卸载语音', st.voicesBytes, '只卸载清单内的语音包，保留其他文件。',
          {pruneStale: false, pruneTemps: false, cleanVoices: true});
      }
    }
  }

  async function check(show = false, deep = true, journal = false) {
    const item = current();
    if (!item) { selected = null; close(); return; }
    selected = item.id;
    if (win[programRequest]) return show ? runServiceUpdate() : undefined;
    const id = ++serial;
    win.clearTimeout(timer);
    if (show && !dialog) present('正在检查', '正在确认酒馆服务和资源…');
    try {
      const request = p => win.fetch(base + p, {
        credentials: 'same-origin', cache: 'no-store', redirect: 'manual', signal: win.AbortSignal.timeout(15000),
      });
      const status = await request('setup' + (deep && !desktop?.repairOnly ? '?check=1' : '?progress=1'));
      if (id !== serial || !active()) return;
      let s = await status.json().catch(() => null);
      if (status.status === 404) {
        const legacy = await request('status');
        if (id !== serial || !active()) return;
        if (legacy.status === 401 || legacy.status === 403 || legacy.type === 'opaqueredirect') throw Error('请先登录当前酒馆。');
        if (legacy.ok && (await legacy.json().catch(() => null))?.storage === 'chat') {
          const local = localNotes ? await localNotes().catch(()=>null) : null;
          if (id !== serial || !active()) return;
          s = {ready:true, legacy:true, updates:local && {changelog:local.changelog}};
        }
        else if (legacy.status === 404) {
          if(desktop?.git) {
            const installer=desktop;
            const state=await installer.status().catch(e=>{
              throw Error(e.installHint || '无法读取当前账号的插件状态，请重新检查。');
            });
            if(id===serial && active() && installer===desktop)gitStep(state);
            return;
          }
          const who = desktop && item.data?.archive && pinned && await desktop.account().catch(()=>null);
          if (id!==serial || !active()) return;
          if (who) { firstInstall(who); return; }
          present('没有找到服务扩展', '自建酒馆请在主机安装一次 Node 服务和舞台前端。手机仅连接他人酒馆时，请联系服主，不要在手机上重复安装。');
          if (item.data?.archive) action(buttons, '下载服务扩展', download, true);
          again(); return;
        } else throw Error('舞台服务暂时无法访问，请稍后重试。');
      } else if (!status.ok || s?.plugin !== 'manosaba') {
        throw Error(status.status === 401 || status.status === 403 || status.type === 'opaqueredirect' ? '请先登录当前酒馆。' : '无法确认服务版本，请刷新后重试。');
      }
      if (id !== serial || !active()) return;

      if (desktop?.repairOnly) {
        present('酒馆服务已启动','无需重复安装。请回到原角色卡，在「安装与资源」里检查更新或下载资源。');
        action(buttons,'关闭修复面板',close,true);
        return;
      }
      if (s.manager && s.programUpdate) {
        if (!show) return;
        present('正在更新程序', '');
        renderProgram(s.programUpdate, Math.max(0, Math.floor(((s.serverTime || Date.now()) - s.programUpdate.startedAt) / 1000)));
        later(id); return;
      }
      if (s.ready && !s.busy && s.updates) {
        const notes=await playerNotes(s.updates);
        if (id!==serial || !active()) return;
        s.updates={...s.updates,changelog:notes};
      }
      if (dialog && !s.busy) dialog.toggleAttribute('data-art', Boolean(s.ready));
      if (s.busy) {
        showProgress(s.job,s.serverTime);
        later(id); return;
      }

      const job = s.job;
      const error = job?.phase === 'error' && (job.message || errors[job.code]);
      if (s.ready) {
        // 卡片助手和独立安装器仍能显示引导，禁用的账号扩展自身没有执行机会。
        const disabled=win.SillyTavern?.getContext?.()?.extensionSettings?.disabledExtensions;
        if (!error && !win.manosabaService && Array.isArray(disabled) && disabled.includes('third-party/manosaba-stage')) {
          present('请启用舞台扩展','云端舞台资源已就绪。当前账号关闭了「魔裁百破 · 本地舞台」，聊天里可能只显示正则内容。');
          // 账号舞台尚未加载时，管理按钮和关闭键不能依赖素材请求成功。
          dialog.removeAttribute('data-art');
          group('screen','回到原聊天','保存草稿后','在「扩展 → 管理扩展程序」勾选「魔裁百破 · 本地舞台」，关闭面板并刷新。无需重新导卡或下载资源。');
          const manage=doc.getElementById('extensions_details');
          if (manage) action(buttons,'管理扩展程序',()=>{close();manage.click();},true);
          again();
          return;
        }
        if (!show) { close(); return; }
        if (journal && s.updates?.changelog?.length && !error) { openChangelog(s); return; }
        const frame = doc.querySelector('#manosaba-local-stage');
        const retry = frame?.contentDocument?.querySelector('#ma-retry');
        if (retry && !retry.hidden) retry.click();
        const edLabel = s.editions?.[s.activeEdition]?.label || '';
        present(error ? '上次安装未完成' : '资源已就绪', error || (s.legacy ? '' : edLabel));
        if (s.development && !s.updates?.publicOnly) details.textContent = '本地开发版';
        else if (s.development) details.textContent = '';
        else if (!s.legacy) details.textContent = [isLuker(s) ? 'Luker' : s.host, error && edLabel, '共 ' + s.count + ' 个资源文件'].filter(Boolean).join(' · ');
        action(buttons, '返回游戏', close, true);
        renderExtras(s);
        return;
      }

      if (!s.manager) {
        present('等待服主安装资源', '请联系服主在运行酒馆的设备安装资源。当前浏览器无需另存一份。');
        again(); return;
      }
      const fullLocal = isLuker(s) && s.editions?.full?.local && !s.local;
      const guide = fullLocal ? '已找到两卷原画 ZIP。点「从下载目录安装」即可使用满血版。'
        : s.local ? '已在主机下载目录找到配套包，导入时会自动校验。'
        : s.download ? '请先确认保存位置，再选择精简版或满血双卷。'
          : isLuker(s) ? '把同版 ZIP 放进「我的 iPad → Luker → ManosabaMedia → downloads」后重新检查，或点「下载资源」填写地址。'
          : '已启用服务。请选择本地纯资源 ZIP，或放入主机下载目录后重新检查。';
      present(error ? '安装未完成' : s.code === 'incomplete_media' ? '资源不完整' : '还需要舞台资源', error || guide);
      details.textContent = fullLocal ? 'Luker · 满血双卷 · ' + fmt(s.editions.full.totalBytes)
        : [isLuker(s) ? 'Luker' : s.host, fmt(s.bytes)].filter(Boolean).join(' · ') + '\n' + s.file;
      if (s.local) action(buttons, '导入下载目录里的包', () => submit('local', null, {edition: s.activeEdition || '720'}), true);
      if (s.download) action(buttons, '下载并安装资源', () => submit('download', null, {edition: s.activeEdition || '720'}), !s.local);
      if (s.editions?.['720'] && s.activeEdition !== 'full') {
        action(buttons, '选择 720p ZIP', () => choose(s.editions['720']), !s.local && !s.download && !fullLocal);
      }
      again();
      renderExtras(s);
    } catch (e) {
      if (id === serial && active()) { present('未能检查资源', e.message || '请确认当前酒馆在线。'); again(); }
    }
  }

  function enter() {
    if (current()?.id === selected && selected) return;
    selected = null; close();
    if (current()) void check(false, true);
  }
  function dispose() { selected = null; close(); }
  function setInstaller(installer) {
    if(!installer?.git)return;
    desktop=installer;
    if(dialog && !busy && active())void refresh();
  }
  function clearInstaller(installer) {if(desktop===installer)desktop=null;}
  return {enter, open: refresh, openJournal:()=>check(true,true,true), available: () => Boolean(current()?.id), download, dispose, setInstaller, clearInstaller};
}
