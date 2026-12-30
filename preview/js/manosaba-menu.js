// ControlPanel, AutoToggle, OptionsUI and LogUI share a 2560 × 1440 Unity canvas.
import {playbackRates, storyClock} from './manosaba-speed.js';
import {tavernGame,chatSetting,saveChatSetting} from './manosaba-tavern-store.js';
import {createOverview} from './manosaba-overview.js';
import {createActivityMap,investigationProgress} from './manosaba-activity-map.js';
import {createArrangementSettings, renderRitualBook, renderSpecialHearing, updatePrisonPhone} from './manosaba-ritual.js';

const art = '/resource/RepoPublic/';
const speedKey = 'manosaba.menu.playbackRate';
const labels = {Save:'保存', Load:'读取', Log:'对话记录', Options:'设置', Title:'返回标题', Overview:'概况'};
const controls = 'button:not(:disabled), select:not(:disabled), input:not(:disabled), a[href]';

function el(tag, css, text) {
  const node = document.createElement(tag);
  if (css) node.className = css;
  if (text) node.textContent = text;
  return node;
}
function button(css, label, action) {
  const node = el('button', css);
  node.type = 'button';
  node.setAttribute('aria-label', label);
  node.title = label;
  node.addEventListener('click', action);
  return node;
}
function sprite(node, normal, hover) {
  node.style.setProperty('--normal', 'url("' + art + normal + '")');
  if (hover) node.style.setProperty('--hover', 'url("' + art + hover + '")');
}
function localizedPanel(name) {
  const node = el('section', 'ma-menu-screen ma-' + name);
  node.hidden = true;
  node.setAttribute('role', 'dialog');
  node.setAttribute('aria-modal', 'true');
  node.setAttribute('aria-label', {phone:'菜单',options:'设置',log:'对话记录',ritual:'仪式',hearing:'非正式魔女审判'}[name]);
  return node;
}

export function initManosabaMenu(actions = {}) {
  const stage = document.getElementById('stage'), tools = document.getElementById('tools');
  const menu = document.getElementById('menu'), mute = document.getElementById('mute');
  const library = document.getElementById('library');
  const phone = localizedPanel('phone'), options = localizedPanel('options'), log = localizedPanel('log');
  const overview = createOverview(back);
  const activities = createActivityMap(back,close);
  const routes = document.getElementById('routes');
  const ritual=localizedPanel('ritual'), hearing=localizedPanel('hearing');
  const views = {phone, options, library, log, ritual, hearing, overview:overview.panel, activities:activities.panel, ...(routes ? {routes} : {})}, stack = [];
  let playing = false, auto = false, beforeOpen, selectedPrisoner, visitTarget;
  const settings = {music: 0.5, sfx: 0.7, muted: false, voice: false};
  try {
    const speed = Number(tavernGame ? chatSetting('speed') : localStorage.getItem(speedKey));
    if (playbackRates.includes(speed)) storyClock.setRate(speed);
    const previous = tavernGame ? chatSetting('audio') : JSON.parse(localStorage.getItem('manosaba.menu.audio'));
    if (previous) {
      if (typeof previous.music === 'number') settings.music = Math.max(0, Math.min(1, previous.music));
      if (typeof previous.sfx === 'number') settings.sfx = Math.max(0, Math.min(1, previous.sfx));
      settings.muted = previous.muted === true;
      settings.voice = previous.voice === true;
    }
  } catch { /* Session controls still work when storage is unavailable. */ }

  library.setAttribute('role', 'dialog');
  library.setAttribute('aria-modal', 'true');
  library.classList.add('ma-library');
  const actionsByName = {};
  const openPhone = () => open('phone');
  menu.textContent = '';
  menu.title = '菜单';
  menu.setAttribute('aria-label','菜单');
  menu.setAttribute('aria-controls','ma-phone');
  menu.addEventListener('click',openPhone);
  phone.id = 'ma-phone';
  const autoButton = button('ma-auto', '自动阅读', () => {
    setAuto(!auto);
    actions.onAuto?.(auto);
  });
  autoButton.append(el('span', '', 'Auto'));
  const speedButton = button('ma-speed', '切换剧情倍速', () => storyClock.cycleRate());
  const previousLine = button('ma-line-arrow ma-previous-line','重播上一句',actions.onPreviousLine);
  const nextLine = button('ma-line-arrow ma-next-line','播放下一句',actions.onNextLine);
  previousLine.disabled = true;
  tools.append(autoButton,speedButton,previousLine,nextLine);
  stage.append(phone, options, log, overview.panel, ritual, hearing,activities.panel);
  const handset = el('div', 'ma-handset');
  const mapApp=button('ma-activity-app','自由行动地图',()=>openActivities());
  mapApp.hidden=true;
  mapApp.setAttribute('aria-haspopup','dialog');
  mapApp.setAttribute('aria-controls',activities.panel.id);
  const whisper = el('span','ma-whisper');
  const pager = el('div','ma-pager');
  pager.hidden = true;
  pager.setAttribute('role','group');
  pager.setAttribute('aria-label','手机翻页');
  const pages = [el('div','ma-app-page'), el('div','ma-app-page')];
  const dots = pages.map((page,index) => {
    page.id = 'ma-phone-page-' + (index + 1);
    const dot = button('ma-page-dot','手机第' + (index + 1) + '页',() => showPhonePage(index));
    dot.setAttribute('aria-controls',page.id);
    pager.append(dot);
    return dot;
  });
  let activePage = 0;
  function showPhonePage(index) {
    activePage = pager.hidden ? 0 : index;
    pages.forEach((page,i) => {
      page.hidden = i !== activePage;
      dots[i].setAttribute('aria-pressed',String(i === activePage));
    });
  }
  showPhonePage(0);
  handset.append(el('span','ma-wifi'),...pages,pager,whisper,mapApp);
  phone.append(handset);
  phone.addEventListener('click', e => { if (e.target === phone) back(); });

  const positions = {Save:[-141,367], Load:[162,367], Log:[-141,130], Options:[162,130], Title:[-141,-107], Overview:[162,-107]};
  for (const [name, [x,y]] of Object.entries(positions)) {
    const node = button('ma-phone-action',labels[name], () => {
      if (name === 'Options') return open('options');
      if (name === 'Log') return open('log');
      if (name === 'Overview') {selectedPrisoner=undefined;return open('overview');}
      if (name === 'Save' || name === 'Load') return actions.onSaveSlots(name.toLowerCase());
      close();
      actions.onTitle();
    });
    if (name === 'Overview') {
      node.setAttribute('aria-haspopup','dialog');
      node.setAttribute('aria-controls',overview.panel.id);
      const crack=el('span','ma-ink-fracture');crack.setAttribute('aria-hidden','true');node.append(crack);
    } else {
      sprite(node, 'UI_Menu/MenuButton_' + name + '_Normal@ZhHans.png',
        'UI_Menu/MenuButton_' + name + '_Highlighted@ZhHans.png');
    }
    node.style.left = (50 + 100 * x/882) + '%';
    node.style.top = (50 - 100 * y/1398) + '%';
    node.dataset.action = name.toLowerCase();
    actionsByName[name] = node;
    pages[0].append(node);
  }
  const ritualApp = button('ma-phone-action ma-ritual-app','仪式',() => open('ritual'));
  ritualApp.style.left = actionsByName.Save.style.left;
  ritualApp.style.top = actionsByName.Save.style.top;
  ritualApp.setAttribute('aria-haspopup','dialog');
  ritualApp.append(el('span','ma-app-label','仪式'));
  let swipeStart, tapFallback, suppressClickUntil = 0;
  handset.addEventListener('pointerdown',event => {
    if (!event.isPrimary || event.button !== 0) return;
    clearTimeout(tapFallback);
    suppressClickUntil = 0;
    swipeStart = {id:event.pointerId,x:event.clientX,y:event.clientY,button:event.target.closest('button')};
  });
  handset.addEventListener('pointercancel',() => { swipeStart = null; });
  handset.addEventListener('pointerup',event => {
    const start = swipeStart;
    swipeStart = null;
    if (!start || event.pointerId !== start.id) return;
    const dx = event.clientX - start.x, dy = event.clientY - start.y;
    const isTap = Math.abs(dx) < 10 && Math.abs(dy) < 10;
    if (isTap && event.pointerType === 'touch' && start.button &&
        document.elementFromPoint(event.clientX,event.clientY)?.closest('button') === start.button) {
      // Some touch browsers omit click after a swipe. Give a normal click time to run
      // before changing panels, so it cannot land on the dialogue underneath.
      tapFallback = setTimeout(() => {
        if (!phone.hidden && start.button.getClientRects().length) start.button.click();
      },400);
      return;
    }
    if (pager.hidden || Math.abs(dx) < Math.max(21,handset.clientWidth * .1) || Math.abs(dx) < 1.4 * Math.abs(dy)) return;
    suppressClickUntil = performance.now() + 400;
    showPhonePage(dx < 0 ? 1 : 0);
  });
  handset.addEventListener('click',event => {
    clearTimeout(tapFallback);
    if (event.detail && performance.now() < suppressClickUntil) {
      event.preventDefault();
      event.stopPropagation();
      suppressClickUntil = 0;
    }
  },true);
  handset.append(button('ma-phone-close','关闭菜单',back));

  const optionsClose = button('ma-screen-close','关闭设置',back);
  const chapter = button('ma-directory-button','剧本目录',() => open('library'));
  chapter.textContent = '剧本目录';
  const rows = el('div','ma-audio-rows');
  const row = (name, css) => {
    const node = el('div','ma-audio-row ' + css);
    node.append(el('span','ma-row-title',name));
    rows.append(node);
    return node;
  };
  const muteRow = row('背景音乐静音','ma-mute-row');
  if (mute) {
    mute.classList.add('ma-toggle');
    muteRow.append(mute);
    mute.onclick = () => { settings.muted = !settings.muted; applySound(true); };
  } else muteRow.hidden = true;
  function volumeControl(key, label) {
    const volumeRow = row(label,'ma-' + key + '-row');
    const meter = el('div','ma-meter'), value = el('output','ma-value'), slider = el('input','ma-volume');
    slider.type = 'range';
    slider.min = '0'; slider.max = '100'; slider.step = '1';
    slider.setAttribute('aria-label',label + '音量');
    slider.id = 'ma-' + key + '-volume';
    value.htmlFor = slider.id;
    meter.append(slider);
    volumeRow.append(value,meter);
    slider.oninput = () => {
      settings[key] = Number(slider.value) / 100;
      if (key === 'music' && settings.music > 0) settings.muted = false;
      applySound(true);
    };
    return () => {
      slider.value = String(Math.round(settings[key] * 100));
      value.textContent = slider.value;
      meter.style.setProperty('--fill',slider.value + '%');
    };
  }
  const showMusic = volumeControl('music','背景音乐');
  const showSfx = actions.onSfxVolume && volumeControl('sfx','音效');
  const voiceRow = row('角色语音','ma-voice-row');
  const voice = button('ma-toggle','角色语音',() => {settings.voice = !settings.voice; applySound(true);});
  voiceRow.hidden = !actions.onVoiceEnabled;
  voiceRow.append(voice);
  const voiceNote = el('p','ma-voice-source-note','这句需要原作语音文件。请将语音文件放入酒馆资源包的 manosaba-voices 目录，再重播这句。');
  voiceNote.hidden = true;
  voiceNote.setAttribute('role','status');
  voiceRow.append(voiceNote);
  window.addEventListener('manosaba:voice-source',event => { voiceNote.hidden = !event.detail?.missing; });
  const messageRows = el('div','ma-audio-rows');
  const speedRow = el('div','ma-audio-row ma-speed-row');
  const speedLabel = el('label','ma-row-title','剧情倍速');
  const speedSelect = el('select','ma-speed-select');
  speedLabel.htmlFor = speedSelect.id = 'ma-playback-rate';
  for (const rate of playbackRates) speedSelect.add(new Option(rate+'×',String(rate)));
  speedSelect.onchange = () => storyClock.setRate(speedSelect.value);
  speedRow.append(speedLabel,speedSelect);
  messageRows.append(speedRow);

  function showSpeed() {
    const label = storyClock.rate+'×';
    speedSelect.value = String(storyClock.rate);
    speedButton.textContent = label;
    speedButton.title = '剧情倍速 '+label+' · 点击切换';
    speedButton.dataset.rate = String(storyClock.rate);
  }
  storyClock.onChange(rate => {
    showSpeed();
    if (tavernGame) { saveChatSetting('speed',rate); return; }
    try { localStorage.setItem(speedKey,String(rate)); } catch { /* Keep the current session setting. */ }
  });
  showSpeed();

  const settingsTabs = new Map(), arrangement=createArrangementSettings();
  for (const [group,label,panel] of [['Message','文本设置',messageRows],['Audio','音频设置',rows],['Arrangement','副 API',arrangement.panel]]) {
    const tab = button('ma-options-tab',label,() => settingsPage(group));
    tab.dataset.group = group;
    panel.id = 'ma-settings-'+group;
    tab.setAttribute('aria-controls',panel.id);
    if (group==='Arrangement') tab.textContent='副 API';
    else {
      tab.style.setProperty('--inactive-label','url("'+art+'UI_Options/TabLabel_'+group+'_Inactive@ZhHans.png")');
      tab.style.setProperty('--active-label','url("'+art+'UI_Options/TabLabel_'+group+'_Active@ZhHans.png")');
    }
    settingsTabs.set(group,{tab,panel});
    options.append(tab,panel);
  }
  function settingsPage(group) {
    if (group==='Arrangement') arrangement.refresh();
    if (group!=='Arrangement' && !arrangement.panel.hidden) arrangement.reset();
    for (const [key,{tab,panel}] of settingsTabs) {
      tab.setAttribute('aria-pressed',String(key === group));
      panel.hidden = key !== group;
    }
  }
  settingsPage('Audio');
  options.append(optionsClose,chapter);
  if (routes) {
    const journal = button('ma-directory-button ma-routes-button','路线记录',() => open('routes'));
    journal.textContent = '路线记录';
    options.append(journal);
    routes.querySelector('.ma-screen-close').onclick = back;
  }

  function applySound(save) {
    showMusic();
    showSfx?.();
    if (mute) {
      mute.textContent = settings.muted ? '开' : '关';
      mute.setAttribute('aria-pressed', String(settings.muted));
      mute.setAttribute('aria-label','背景音乐静音');
    }
    voice.textContent = settings.voice ? '开' : '关';
    voice.setAttribute('aria-pressed',String(settings.voice));
    actions.onMusicVolume?.(settings.muted ? 0 : settings.music);
    actions.onSfxVolume?.(settings.sfx);
    actions.onVoiceEnabled?.(settings.voice);
    if (save) {
      if (tavernGame) { saveChatSetting('audio',{...settings}); return; }
      try { localStorage.setItem('manosaba.menu.audio', JSON.stringify(settings)); } catch { /* Private browsing. */ }
    }
  }

  const logEntries = el('div','ma-log-entries');
  logEntries.tabIndex = 0;
  logEntries.setAttribute('aria-label','已读对白');
  log.append(button('ma-screen-close','关闭记录',back),logEntries);
  const speak = button('ma-log-speak','发言',() => {
    if (!actions.canSpeak?.()) return;
    close();
    actions.onSpeak();
  });
  if (actions.onSpeak) { speak.textContent = '发言'; log.append(speak); }
  function refreshLog() {
    speak.hidden = !actions.canSpeak?.();
    const entries = actions.getLog?.() || [];
    const result = document.createDocumentFragment();
    for (const line of entries) {
      const article = el('article','ma-log-entry');
      if (line.speaker) article.append(el('h2','',line.speaker));
      article.append(el('p','',line.text));
      result.append(article);
    }
    if (!entries.length) result.append(el('p','ma-log-empty','暂无已读对白'));
    logEntries.replaceChildren(result);
    logEntries.scrollTop = logEntries.scrollHeight;
  }
  function setAuto(enabled) {
    auto = Boolean(enabled);
    autoButton.setAttribute('aria-pressed',String(auto));
  }
  function sync() {
    const name = stack.at(-1);
    const overviewWasOpen = !overview.panel.hidden, previous=stage.dataset.menu;
    for (const [key, panel] of Object.entries(views)) panel.hidden = key !== name;
    if (previous==='options' && name!=='options') arrangement.reset();
    if (name==='options' && previous!==name && !arrangement.panel.hidden) arrangement.refresh();
    if (name === 'overview' && !overviewWasOpen) {
      const data=actions.getOverview?.();
      const ja = data?.language==='ja';
      const fromBook = stack.length===1 && beforeOpen?.closest('.mt-book');
      const backLabel = stack.at(-2)==='ritual' ? (ja?'儀式に戻る':'返回仪式') :
        fromBook ? (ja?'図鑑に戻る':'返回魔女图鉴') : undefined;
      overview.show({...data,selectedId:selectedPrisoner,backLabel,closeMenu:close,openStats:Boolean(fromBook)});
    }
    if (name !== 'overview' && overviewWasOpen) overview.hide();
    if (previous==='activities' && name!==previous) activities.hide();
    if (name==='activities' && previous!==name) {
      const data=actions.getOverview?.();
      if (!data?.calendar) {back();return stack.at(-1);}
      activities.show(data,visitTarget);
    }
    tools.hidden = !playing || !!name;
    menu.setAttribute('aria-expanded',String(!!name));
    stage.dataset.menu = name || '';
    actions.onPanelChange?.(name);
    if (name === 'phone') {
      const data = actions.getOverview?.();
      mapApp.hidden=!data?.calendar;
      if (data?.calendar) {
        const {day,period,ap,mode,upcoming}=data.calendar;
        const checking=mode==='查证',tour=mode==='剧情探索';
        mapApp.title=checking?'查证地图':tour?'剧情探索地图':'自由行动地图';
        mapApp.setAttribute('aria-label',mapApp.title);
        mapApp.replaceChildren(el('strong','',checking?'查证地图':tour?'剧情探索':upcoming?(upcoming.day===day?'清晨安排':'明早安排'):'行动地图'),
          el('span','',checking?investigationProgress(data.calendar):tour?'还有 '+data.calendar.activities.length+' 处':'第'+day+'天 · '+period+'　'+ap+' AP'));
      }
      updatePrisonPhone(actionsByName.Overview,whisper,data);
      pager.hidden = !data?.ritualKnown;
      if (pager.hidden) {
        ritualApp.remove();
        showPhonePage(0);
      } else {
        const label = data.language === 'ja' ? '儀式' : '仪式';
        ritualApp.title = ritualApp.firstChild.textContent = label;
        ritualApp.setAttribute('aria-label',label);
        pages[1].append(ritualApp);
      }
      actionsByName.Save.disabled = !playing || !actions.onSaveSlots || !actions.canSave?.();
      actionsByName.Load.disabled = !actions.onSaveSlots;
      actionsByName.Title.disabled = !actions.onTitle;
      actionsByName.Log.disabled = !actions.getLog;
    }
    if (name === 'log') refreshLog();
    if (name === 'routes') actions.onRoutes?.();
    if ((name==='ritual'||name==='hearing') && previous!==name) {
      const data=actions.getOverview?.();
      if (!data?.state || !data.ritualKnown) {back();return stack.at(-1);}
      const worldActions={openDossier(id){selectedPrisoner=id;open('overview');},openHearing:()=>open('hearing'),
        submit:failed=>actions.submitRitual?.(failed),onTitle:()=>actions.onTitle?.(),back};
      if(name==='ritual') renderRitualBook(ritual,data,worldActions);
      else renderSpecialHearing(hearing,data,worldActions);
    }
    return name;
  }
  function open(name = 'phone',trigger = document.activeElement) {
    if (!Object.hasOwn(views, name) || stack.at(-1) === name) return;
    if (!stack.length) {
      beforeOpen = trigger;
      if (name === 'phone') showPhonePage(0);
    }
    stack.push(name);
    sync();
    views[name].querySelector(controls)?.focus({preventScroll:true});
  }
  function openActivities(actor) {
    visitTarget=actor;
    if (actor) selectedPrisoner=actor;
    open('activities');
  }
  function close() {
    const wasOpen = stack.length;
    stack.length = 0;
    sync();
    if (wasOpen && beforeOpen?.isConnected && beforeOpen.getClientRects().length) beforeOpen.focus({preventScroll:true});
  }
  function back() {
    if (stack.at(-1)==='activities' && activities.backInner()) return;
    if (stack.at(-1)==='overview' && overview.backInner?.()) return;
    if (stack.at(-1)==='hearing' && hearing.dataset.concluded) {actions.onTitle?.();return;}
    if (stack.length < 2) return close();
    const previous = stack.pop();
    const name = sync();
    const trigger = name==='phone' && previous==='activities' ? mapApp :
      name==='phone' && previous==='ritual' ? ritualApp :
      name==='phone' && previous==='overview' ? actionsByName.Overview :
      name==='ritual' && previous==='overview' ? ritual.querySelector('[data-id="'+selectedPrisoner+'"]') :
      name==='ritual' && previous==='hearing' ? ritual.querySelector('.w-stamp') : views[name].querySelector(controls);
    trigger?.focus({preventScroll:true});
  }
  function keys(e) {
    if (document.querySelector('dialog[open]')) return;
    const panel = views[stack.at(-1)];
    if (panel === phone && ['ArrowLeft','ArrowRight'].includes(e.key)) {
      e.preventDefault(); e.stopImmediatePropagation();
      showPhonePage(e.key === 'ArrowRight' ? 1 : 0);
      if (!pager.hidden) dots[activePage].focus({preventScroll:true});
      return;
    }
    if (!panel && e.target.closest?.('.mt-book[data-inspecting=true],.mt-free-field,.mt-choices[data-dismissible]')) return;
    if (e.key === 'Escape' && (panel || playing)) {
      e.preventDefault(); e.stopImmediatePropagation();
      if (panel) back(); else openPhone();
      return;
    }
    if (!panel || e.key !== 'Tab') return;
    const stops = [...panel.querySelectorAll(controls)].filter(n => n.getClientRects().length);
    const edge = e.shiftKey ? stops[0] : stops.at(-1);
    if (stops.length && (document.activeElement === edge || !panel.contains(document.activeElement))) {
      e.preventDefault();
      (e.shiftKey ? stops.at(-1) : stops[0]).focus();
    }
  }
  document.getElementById('close')?.addEventListener('click',back);
  document.addEventListener('keydown',keys,true);
  function setPlaying(value) {
    playing = Boolean(value);
    if (!playing) setAuto(false);
    sync();
  }
  setAuto(false);
  applySound(false);
  sync();
  function openDirectorSettings() {
    open('options');
    settingsPage('Arrangement');
    settingsTabs.get('Arrangement').tab.focus({preventScroll:true});
  }
  function openBookDossier(id,trigger) {
    selectedPrisoner = id;
    open('overview',trigger);
  }
  return {open, close, openActivities, openDirectorSettings, openBookDossier, isOpen:() => stack.length > 0, setAuto, setPlaying,
    setCanGoBack:enabled => { previousLine.disabled = !enabled; }};
}
