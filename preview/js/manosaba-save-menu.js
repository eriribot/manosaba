import {manualPageCount,slotsPerPage,slotIndex,readSlot,readThumbnail,deleteSlot,newestAutoFirst,saveRoute,routeLabels} from './manosaba-save-slots.js';
import {tavernGame,readChat} from './manosaba-tavern-store.js';

function element(tag,className,text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text) node.textContent = text;
  return node;
}

function button(text,action) {
  const node = element('button','',text);
  node.type = 'button';
  node.onclick = action;
  return node;
}

function timestamp(value) {
  const date = new Date(value);
  const two = number => String(number).padStart(2,'0');
  return date.getFullYear()+'/'+two(date.getMonth()+1)+'/'+two(date.getDate())+
    ' '+two(date.getHours())+':'+two(date.getMinutes())+':'+two(date.getSeconds());
}

export function mountSaveMenu(stage,actions) {
  const dialog = element('dialog','ma-save-menu');
  const heading = element('h2','ma-save-title');
  heading.id = 'ma-save-heading';
  dialog.setAttribute('aria-labelledby',heading.id);
  const header = element('header','ma-save-header');
  const routeSelect = element('select','ma-save-route');
  routeSelect.setAttribute('aria-label','存档路线');
  for (const [route,label] of Object.entries(routeLabels)) routeSelect.add(new Option(label,route));
  routeSelect.onchange = () => {
    if (!view || view.busy || view.confirmation) return;
    view.route = routeSelect.value;
    view.bookmarkPage = 0;
    view.page = firstPage(view);
    view.notice = '';
    draw(view);
  };
  const pages = element('nav','ma-save-pages');
  pages.setAttribute('aria-label','存档分页');
  const grid = element('div','ma-save-grid');
  grid.setAttribute('role','group');
  grid.setAttribute('aria-label','存档槽');
  const status = element('p','ma-save-status');
  status.setAttribute('role','status');
  const footer = element('footer','ma-save-footer');
  const images = new Set();
  let view;

  function releaseImages() {
    for (const url of images) URL.revokeObjectURL(url);
    images.clear();
  }

  async function showThumbnail(state,card,load) {
    try {
      const blob = await load();
      if (!blob || view !== state || !card.isConnected) return;
      const image = element('img','ma-save-thumbnail');
      const url = URL.createObjectURL(blob);
      images.add(url);
      image.alt = '';
      image.onload = () => {
        if (view===state && card.isConnected) {
          card.prepend(image);
          card.dataset.thumbnail = 'true';
        }
      };
      image.src = url;
    } catch { /* A missing preview must not prevent loading the save. */ }
  }

  function close(data = null,slotRevision) {
    if (!view) return;
    const previous = view;
    view = null;
    dialog.inert = false;
    dialog.close();
    releaseImages();
    previous.signal?.removeEventListener('abort',previous.abort);
    previous.resolve(data && {data,slotRevision});
  }

  async function refresh(state) {
    try {
      state.entries = await slotIndex();
      if (tavernGame && state.mode === 'load') {
        const values = await readChat(['resume','resume.original','resume.player']);
        state.activeRoute = actions.valid(values.resume) ? saveRoute(values.resume) : null;
        state.legacy = Object.keys(routeLabels).flatMap(route => {
          const data = state.activeRoute === route ? values.resume : values['resume.'+route];
          return actions.valid(data) ? [['上次游玩',data]] : [];
        });
        try {
          const games = await actions.chatGames?.(values,state.entries);
          state.games = Array.isArray(games) ? games : null;
        } catch {
          state.games = null;
          state.notice = '其他聊天暂时无法读取，请稍后重试。';
        }
      }
      state.failure = '';
      actions.onInventory?.(state.entries.length > 0 || (state.games ?? state.legacy).length > 0);
    }
    catch { state.failure = tavernGame ? '无法读取此聊天的服务器存档。' : '浏览器无法访问分页存档。'; }
  }

  function routeEntries(state) { return state.entries.filter(entry => (entry.route || 'original') === state.route); }
  function routeBookmarks(state) {
    if (state.games) return state.games.filter(game=>game.route===state.route);
    return state.legacy.filter(([,data])=>saveRoute(data)===state.route).map(([label,data])=>({label,data}));
  }
  function firstPage(state) {
    const entries = routeEntries(state), bookmarks = routeBookmarks(state);
    if (tavernGame && bookmarks.length) return 'legacy';
    const manual = entries.filter(entry => entry.kind === 'manual');
    if (manual.length) return Math.ceil(Math.min(...manual.map(entry => entry.number))/slotsPerPage);
    return entries.length ? 'auto' : bookmarks.length ? 'legacy' : 1;
  }
  function draw(state) {
    const {mode,page,recordsLoaded,busy} = state;
    dialog.dataset.mode = mode;
    heading.textContent = mode==='save' ? '保存' : '读取';
    closeButton.setAttribute('aria-label','关闭'+heading.textContent);
    const allPages = Array.from({length:manualPageCount},(_,index) => index+1);
    const bookmarks = routeBookmarks(state);
    const bookmarkPages = Math.ceil(bookmarks.length/slotsPerPage);
    const bookmarkPage = Math.min(state.bookmarkPage,Math.max(0,bookmarkPages-1));
    routeSelect.value = state.route;
    routeSelect.disabled = mode === 'save' || busy || !recordsLoaded || Boolean(state.confirmation);
    if (mode === 'load') allPages.push('auto');
    if (mode === 'load' && bookmarks.length) allPages.push('legacy');
    const canChangePage = !busy && !state.confirmation && recordsLoaded;
    const changePage = (next,offset=0) => {
      state.page = next;
      state.bookmarkPage = offset;
      state.notice = '';
      draw(state);
      pages.querySelector('[aria-current=page]').focus({preventScroll:true});
    };
    const arrow = (direction,label) => {
      const index = allPages.indexOf(page);
      const control = button('',() => {
        const offset = bookmarkPage+direction;
        if (page==='legacy' && offset>=0 && offset<bookmarkPages) return changePage('legacy',offset);
        const next = allPages[(index+direction+allPages.length)%allPages.length];
        changePage(next,next==='legacy' && direction<0 ? bookmarkPages-1 : 0);
      });
      control.className = 'ma-save-arrow '+(direction<0?'ma-save-prev':'ma-save-next');
      control.setAttribute('aria-label',label);
      control.disabled = !canChangePage;
      return control;
    };
    pages.replaceChildren(arrow(-1,'上一页'),...allPages.map(number => {
      const resumeTab = (tavernGame ? '续玩' : '书签')+(page==='legacy' && bookmarkPages>1 ? ' '+(bookmarkPage+1)+'/'+bookmarkPages : '');
      const tab = button(number==='auto'?'Auto':number==='legacy'?resumeTab:String(number),() => changePage(number));
      tab.setAttribute('aria-label',number==='auto'?'自动存档页':number==='legacy'?(tavernGame?'续玩页':'旧书签页'):'第 '+number+' 页');
      if (number===page) tab.setAttribute('aria-current','page');
      tab.disabled = !canChangePage;
      return tab;
    }),arrow(1,'下一页'));

    const automatic = page === 'auto';
    const entries = routeEntries(state).filter(entry => entry.kind === (automatic?'auto':'manual'));
    const ordered = entries.sort(automatic ? newestAutoFirst : (a,b) => a.number-b.number);
    const manual = new Map(ordered.map(entry => [entry.number,entry]));
    releaseImages();
    grid.replaceChildren(...Array.from({length:slotsPerPage},(_,index) => {
      const legacyPage = page === 'legacy';
      const number = automatic || legacyPage ? index+1 : (page-1)*slotsPerPage+index+1;
      const bookmark = legacyPage && bookmarks[bookmarkPage*slotsPerPage+index];
      const game = state.games && bookmark;
      const entry = legacyPage ? game || bookmark?.data : automatic ? ordered[index] : manual.get(number);
      const cell = element('div','ma-save-cell');
      const card = button('',() => game ? pickGame(state,game,number) : bookmark ? close(entry) : pick(state,number,entry));
      card.className = 'ma-save-slot';
      const label = bookmark ? bookmark.label : (automatic?'自动 ':'槽位 ')+String(number).padStart(2,'0');
      card.dataset.slot = String(number);
      const meta = bookmark ? label : '['+(automatic?'A':'')+number+']'+(entry?.savedAt?' '+timestamp(entry.savedAt):'');
      card.append(element('span','ma-save-meta',meta));
      const location = entry && actions.label(game?.chapter || entry.path);
      card.setAttribute('aria-label',bookmark && (!game || game.current) ? label : entry ? label+' '+location : label+' 空');
      card.disabled = busy || !recordsLoaded || Boolean(state.confirmation) || ((tavernGame || !bookmark) && Boolean(state.failure)) ||
        (mode==='save' ? !state.canSave : !entry);
      cell.append(card);
      if (entry) {
        card.append(element('span','ma-save-location',location));
        if (game) {
          card.dataset.chatId = game.chatId;
          card.title = game.chatId;
          if (game.thumbnail) void showThumbnail(state,card,()=>game.thumbnail());
        }
        if (bookmark) return cell;
        if (entry.caption) card.title = entry.caption;
        if (entry.thumbnail) void showThumbnail(state,card,()=>readThumbnail(entry));
        const remove = button('',() => {
          state.confirmation = {kind:'delete',number,entry,label};
          state.notice = '删除'+label+'？';
          draw(state);
          footer.lastElementChild.focus();
        });
        remove.className = 'ma-save-delete';
        remove.setAttribute('aria-label','删除'+label);
        remove.disabled = busy || !recordsLoaded || Boolean(state.failure || state.confirmation);
        cell.append(remove);
      } else card.append(element('span','ma-save-empty','NO DATA'));
      return cell;
    }));

    status.textContent = state.failure || state.notice || (recordsLoaded?'':'正在读取存档…');
    footer.replaceChildren(status);
    footer.hidden = !status.textContent;
    footer.classList.toggle('ma-save-confirm',Boolean(state.confirmation));
    if (state.confirmation) {
      const {kind,number,entry,label} = state.confirmation;
      const deleting = kind==='delete';
      const confirm = deleting ? button('确认删除'+label,() => removeFrom(state,number,entry)) :
        button('覆盖槽位 '+number,() => saveTo(state,number,entry));
      const cancel = button(deleting?'取消删除':'取消覆盖',() => cancelConfirmation(state));
      confirm.disabled = cancel.disabled = busy;
      footer.append(confirm,cancel);
    }
    closeButton.disabled = busy || Boolean(state.confirmation);
  }

  function focusSlot(number,remove = false) {
    const card = grid.querySelector('[data-slot="'+number+'"]');
    const target = remove ? card?.parentElement.querySelector('.ma-save-delete') : card;
    (target && !target.disabled ? target : closeButton).focus();
  }

  function cancelConfirmation(state) {
    const {kind,number} = state.confirmation;
    state.confirmation = null;
    state.notice = '';
    draw(state);
    focusSlot(number,kind==='delete');
  }

  async function pickGame(state,game,number) {
    if (state.busy || view!==state) return;
    state.busy = true;
    dialog.inert = true;
    status.textContent = game.current ? '正在读取存档…' : '正在切换聊天…';
    footer.hidden = false;
    try {
      const data = await actions.openChatGame(game);
      // A switch to another chat replaces this stage. Only a local load returns a save.
      if (view===state && data) close(data);
    } catch (error) {
      if (view!==state) return;
      state.busy = false;
      dialog.inert = false;
      status.textContent = error?.message || '无法打开这条聊天，请重试。';
      focusSlot(number);
    }
  }

  async function pick(state,number,entry) {
    if (state.mode === 'save') {
      if (entry) {
        state.confirmation = {kind:'overwrite',number,entry};
        state.notice = '该槽位已有存档';
        draw(state);
        footer.lastElementChild.focus();
      } else await saveTo(state,number,null);
      return;
    }
    state.busy = true;
    draw(state);
    try {
      const data = await readSlot(entry);
      if (view !== state) return;
      if (data && actions.valid(data)) { close(data,entry.revision); return; }
      state.notice = '存档已变化或无法读取';
      await refresh(state);
    } catch { state.notice = '无法读取此存档'; }
    if (view !== state) return;
    state.busy = false;
    draw(state);
    closeButton.focus();
  }

  async function saveTo(state,number,entry) {
    state.busy = true;
    draw(state);
    try {
      const saved = await actions.save(number,entry?.revision);
      state.notice = saved ? '已保存到槽位 '+number : '存档已变化或当前无法保存';
      state.confirmation = null;
      await refresh(state);
    } catch { state.notice = '无法写入此存档'; }
    if (view !== state) return;
    state.busy = false;
    draw(state);
    focusSlot(number);
  }

  async function removeFrom(state,number,entry) {
    state.busy = true;
    draw(state);
    try {
      const deleted = await deleteSlot(entry);
      state.notice = deleted ? '已删除选中的存档' : '存档已变化，请重新选择';
      state.confirmation = null;
      await refresh(state);
    } catch { state.notice = '无法删除此存档'; }
    if (view !== state) return;
    state.busy = false;
    draw(state);
    focusSlot(number);
  }

  const closeButton = button('',() => close());
  closeButton.className = 'ma-save-close';
  header.append(heading,routeSelect,closeButton);
  dialog.append(header,grid,pages,footer);
  stage.append(dialog);
  dialog.oncancel = event => {
    event.preventDefault();
    if (!view || view.busy) return;
    if (view.confirmation) cancelConfirmation(view);
    else close();
  };

  function open(mode,{canSave=false,signal,legacy=[],route}={}) {
    if (view || signal?.aborted) return Promise.resolve(null);
    return new Promise(resolve => {
      const state = view = {mode,page:1,bookmarkPage:0,canSave,signal,resolve,legacy,entries:[],route:route || 'original'};
      state.abort = () => close();
      signal?.addEventListener('abort',state.abort,{once:true});
      draw(state);
      dialog.showModal();
      closeButton.focus();
      void refresh(state).then(() => {
        if (view !== state) return;
        if (mode==='load') {
          if (!route) state.route = state.activeRoute || state.games?.[0]?.route || state.entries.slice().sort((a,b)=>b.savedAt-a.savedAt)[0]?.route ||
            saveRoute(state.legacy[0]?.[1]);
          state.page = firstPage(state);
        }
        state.recordsLoaded = true;
        draw(state);
      });
    });
  }
  return {open,isOpen:() => dialog.open,close};
}
