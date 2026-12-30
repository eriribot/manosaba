(() => {
  'use strict';
  const model = window.PrisonModel;
  const element = (tag, className, text) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  };
  function field(label,value) {
    const row = element('div');
    row.append(element('dt','',label),element('dd','',value));
    return row;
  }
  function readPlayerData(state) {
    const defaults = model.defaultPlayerState();
    const raw = state?.player;
    const stats = { ...defaults.stats };
    if (raw?.stats && typeof raw.stats === 'object') {
      for (const def of model.playerStats) {
        if (Number.isFinite(Number(raw.stats[def.id]))) stats[def.id] = Math.max(0, Math.min(100, Number(raw.stats[def.id])));
      }
    }
    return {
      stats,
      recent_stat_changes: Array.isArray(raw?.recent_stat_changes) ? raw.recent_stat_changes : [],
      room: typeof raw?.room === 'string' && raw.room.trim() ? raw.room.trim() : defaults.room,
      status_note: typeof raw?.status_note === 'string' ? raw.status_note.trim() : ''
    };
  }
  function formatClock(state, api) {
    const {t} = api;
    const g = state?.globals;
    if (!g || !Number.isFinite(Number(g.day))) return t('尚未记录');
    const period = g.period ? t(g.period) : '';
    const dayStr = api.language === 'ja' ? `第${g.day}日` : `第 ${g.day} 天`;
    return [dayStr,period,api.dateLabel].filter(Boolean).join(' · ');
  }
  function watchingNames(state, api) {
    if (!state?.prisoners) return [];
    const list = [];
    for (const id of [...model.ids, 'Yuki']) {
      const p = state.prisoners[id];
      if (!p || p.unlocked === false || model.fateOf(p) !== 'alive' || !p.watching_player) continue;
      list.push(api.ids.includes(id) ? api.name(id) : p.name);
    }
    return list;
  }
  function profilePage(state,player,api,count,openStatTab) {
    const {t} = api;
    const pdata = readPlayerData(state);
    const panel = element('section','xp-profile');
    const bio = element('div','xp-bio');
    const identity = element('dl','xp-identity');
    const entry=field(t('身份'),player.identity);
    if(!player.identity){
      entry.lastElementChild.className='xp-unknown-identity';
      entry.lastElementChild.setAttribute('aria-label',t('身份尚未公开'));
      entry.lastElementChild.replaceChildren(player.unknownIdentity());
    }
    identity.append(entry);

    const statusCard = element('section','xp-status-card');
    statusCard.setAttribute('aria-label',t('当前状态'));
    const statusHead = element('div','xp-status-head');
    statusHead.append(element('h4','',t('当前状态')),element('span','xp-clock-pill',formatClock(state,api)));
    const statusGrid = element('dl','xp-status-grid');
    statusGrid.append(
      field(t('居所'),t(pdata.room)),
      field(t('处境'),pdata.status_note || t('名单外误收个体 · 同受审判规则约束'))
    );
    const watchers = watchingNames(state,api);
    const watchRow = field(t('警戒动向'),watchers.length ? watchers.join('、') : t('暂无异常警戒'));
    if (watchers.length) watchRow.lastElementChild.className = 'xp-watch-alert';
    statusGrid.append(watchRow);

    const miniStrip = element('div','xp-mini-stats');
    miniStrip.setAttribute('role','group');
    miniStrip.setAttribute('aria-label',t('五维速览'));
    for (const def of model.playerStats) {
      const info = model.statInfo(def.id, pdata.stats[def.id], api.language);
      const chip = element('button','xp-mini-chip' + (info.max ? ' is-max' : ''));
      chip.type = 'button';
      chip.dataset.stat = def.id;
      chip.title = `${info.name} · ${info.max ? 'MAX' : 'Lv.' + info.rank} ${info.title} (${info.value}/100)`;
      chip.append(
        element('span','xp-mini-name',info.name),
        element('strong','xp-mini-lv',info.max ? 'MAX' : 'Lv.' + info.rank)
      );
      chip.onclick = () => openStatTab(def.id);
      miniStrip.append(chip);
    }
    statusCard.append(statusHead,statusGrid,miniStrip);
    bio.append(identity,statusCard,player.fields());

    const stats = element('dl','xp-stats');
    stats.style.setProperty('--xp-divider','url("'+api.asset('RepoPublic/UI_WitchBook_2/Note_TitleUnderline.png')+'")');
    const unknown = t('尚未记录'), cycle = state?.globals?.playthrough;
    const surviving = field(t('幸存人数'),state ? model.confirmedSurvivors(state)+t(' 人') : unknown);
    surviving.title = t('按最初入狱的十三名囚犯统计，去向待核者暂不计入。');
    stats.append(field(t('当前周目'),cycle===2?t('第二周目'):cycle===1?t('第一周目'):unknown),surviving,field(t('已拓印净印'),count));
    panel.append(bio,stats);
    if (state) {
      const missing = model.ids.filter(id => model.fateOf(state.prisoners[id])==='missing');
      const deaths = model.ids.filter(id => model.fateOf(state.prisoners[id])==='dead').length;
      const notes = [];
      if (missing.length) {
        const who = missing.length===1 && api.ids.includes(missing[0]) ? api.name(missing[0]) : missing.length+t(' 人');
        notes.push(t('去向待核')+' · '+who);
      }
      if (deaths) notes.push(t('确认死亡')+' · '+deaths+t(' 人'));
      if (notes.length) panel.append(element('p','xp-fate-note',notes.join('　')));
    }
    return panel;
  }
  const demoReasons = {
    zh: {
      knowledge: ['在会客厅逐条核对证词，捕捉到时间线中的微妙矛盾。', '理清了监牢规则背后的逻辑脉络，洞察力跃升一阶。'],
      guts: ['在典狱长与众人注视下稳住声线，毫不退让地站了出来。', '面对审判压力未曾动摇分毫，心志彻底砥砺成型。'],
      proficiency: ['从细节处顺手拾起被忽视的线索，手法干净利落。', '不动声色地拆解了机关与破绽，应变手段更上一层楼。'],
      kindness: ['在熄灯前的低语里耐心倾听，悄然接住了对方濒临崩溃的情绪。', '用克制而笃定的温柔安抚了焦躁的众人，成为牢狱里的定心石。'],
      charm: ['简短的一句话便稳住了僵持的气氛，令在场少女纷纷侧目。', '从容气度自然凝聚人心，言行举止愈发令人难以移开视线。']
    },
    ja: {
      knowledge: ['証言の細部を突き合わせ、時間軸のわずかな矛盾を見抜いた。', '牢獄の規則に潜む構造を把握し、洞察力が一段と冴え渡った。'],
      guts: ['看守長と皆の視線を受け止めながら、揺るがず一歩前へ出た。', '裁判の重圧にも屈せず、揺るぎない度胸を刻み込んだ。'],
      proficiency: ['見落とされていた小さな手がかりを淀みなく拾い上げた。', '仕掛けと綻びを鮮やかに読み解き、立ち回りが洗練された。'],
      kindness: ['消灯前の静かな語らいに耳を傾け、崩れかけた心を受け止めた。', '穏やかな気遣いで張り詰めた空気を解きほぐした。'],
      charm: ['短い一言で緊迫した場を収め、周囲の視線を引き寄せた。', '落ち着いた佇まいが自然と信頼を集めている。']
    }
  };
  function statsPage(state,view,api) {
    const {t} = api;
    const ja = api.language === 'ja';
    const pdata = readPlayerData(state);
    const panel = element('section','xp-radar-page');
    const totalRank = model.playerStats.reduce((sum, def) => sum + model.statRank(pdata.stats[def.id]), 0);
    if (!model.playerStats.some(d => d.id === view.stat)) view.stat = 'knowledge';

    const header = element('header','xp-radar-head');
    const titleWrap = element('div','xp-radar-title');
    titleWrap.append(element('h3','',t('五维能力')),element('span','xp-rank-sum',`Lv.${totalRank} / 25`));
    const demoBtn = element('button','xp-demo-btn',t('预览升级演出'));
    demoBtn.type = 'button';
    demoBtn.title = 'POINT UP!! → RANK UP!! → MAX';
    header.append(titleWrap,demoBtn);

    const starStage = element('div','xp-radar-stage');
    const list = element('div','xp-stat-list');
    list.setAttribute('role','group');
    list.setAttribute('aria-label',t('五维能力'));
    const rows = new Map();
    let starWidget = null;

    function focusStat(statId) {
      if (!rows.has(statId)) return;
      view.stat = statId;
      for (const [id, row] of rows) {
        const active = id === statId;
        row.dataset.selected = String(active);
        row.setAttribute('aria-pressed', String(active));
      }
      starWidget?.update(pdata.stats, { selectedId: statId });
    }

    if (window.ManosabaStatFX?.createStarWidget) {
      starWidget = window.ManosabaStatFX.createStarWidget(pdata.stats, {
        language: api.language,
        selectedId: view.stat,
        starAsset: api.statStar,
        onSelect: id => focusStat(id)
      });
      starStage.append(starWidget.root);
    }

    for (const def of model.playerStats) {
      const info = model.statInfo(def.id, pdata.stats[def.id], api.language);
      const row = element('button','xp-stat-row' + (info.max ? ' is-max' : ''));
      row.type = 'button';
      row.dataset.stat = def.id;
      const top = element('div','xp-stat-top');
      top.append(
        element('span','xp-stat-name',info.name),
        element('span','xp-stat-lv',info.max ? 'MAX' : 'Lv.' + info.rank),
        element('span','xp-stat-title',info.title),
        element('span','xp-stat-val',`${info.value}/100`)
      );
      const bar = element('span','xp-stat-bar');
      bar.setAttribute('aria-hidden','true');
      const fill = element('i');
      fill.style.width = Math.round(info.progressInRank * 100) + '%';
      bar.append(fill);
      row.append(top,bar);
      row.onclick = () => focusStat(def.id);
      row.onpointerenter = e => { if (e.pointerType !== 'touch') focusStat(def.id); };
      rows.set(def.id, row);
      list.append(row);
    }
    focusStat(view.stat);

    demoBtn.onclick = () => {
      if (!window.ManosabaStatFX?.play) return;
      const sel = view.stat || 'knowledge';
      const step = Number(view.demoStep || 0);
      view.demoStep = step + 1;
      const mode = ['point', 'rank', 'max'][step % 3];
      const statsBefore = { ...pdata.stats };
      const statsAfter = { ...pdata.stats };
      const curVal = statsBefore[sel] ?? 10;
      const curRank = model.statRank(curVal);
      // Give each preview a valid gain, even when the real stat is capped.
      const boundary = Math.min(curRank * 20, 80);
      const before = mode === 'rank' ? boundary - 3 : mode === 'max'
        ? Math.max(80,Math.min(98,curVal)) : Math.min(curVal, boundary - 4);
      const after = before + (mode === 'rank' ? 5 : mode === 'max' ? 2 : 3);
      statsBefore[sel] = before;
      statsAfter[sel] = after;
      const rankBefore = model.statRank(before);
      const rankAfter = model.statRank(after);
      const langPack = demoReasons[ja ? 'ja' : 'zh'];
      const text = (langPack[sel] || langPack.knowledge)[mode === 'rank' ? 1 : 0];
      const host = document.getElementById('stage') || panel.closest('.ma-menu-screen') || document.body;
      void window.ManosabaStatFX.play({
        changes: [{ stat: sel, delta: after - before, before, after, rankBefore, rankAfter, text }],
        statsBefore, statsAfter, host,
        language: api.language, audio: api.audio, starAsset: api.statStar, preview: true
      });
    };

    const logBox = element('section','xp-stat-log');
    logBox.append(element('h4','',t('最近成长')));
    const recent = pdata.recent_stat_changes.slice(0, 3);
    if (recent.length) {
      const ul = element('ul','xp-log-list');
      for (const item of recent) {
        const info = model.statInfo(item.stat, item.after, api.language);
        const li = element('li','xp-log-item');
        li.append(element('span','xp-log-tag',`${info.name} +${item.delta}`));
        if (item.rankAfter > item.rankBefore) li.append(element('em','xp-log-rankup',`Lv.${item.rankAfter}`));
        li.append(element('span','xp-log-text',item.text || ''));
        ul.append(li);
      }
      logBox.append(ul);
    } else {
      logBox.append(element('p','xp-log-empty',t('尚无成长记录')));
    }

    panel.append(header,starStage,list,logBox);
    return { panel, focusStat };
  }
  function imprintWall(view,unlocked,count,api) {
    const {t} = api;
    const panel = element('section','xp-wall');
    const header = element('header','xp-wall-heading');
    header.append(element('h3','',t('结缘拓印魔法')),element('span','xp-count',count));
    const spread = element('div','xp-spread');
    const collection = element('div','xp-collection');
    const grid = element('div','xp-seal-grid');
    grid.setAttribute('role','group');
    grid.setAttribute('aria-label',t('十二枚常规净印'));
    collection.append(grid);
    const detail = element('section','xp-detail');
    detail.setAttribute('aria-label',t('纹章详情'));
    const title = element('h4');
    const description = element('dl');
    detail.append(title,description);

    const known = new Map(unlocked.map(seal => [seal.id,seal]));
    const buttons = new Map();
    let pinned = known.get(view.seal) || unlocked.at(-1);
    let shown;
    function inspect(seal) {
      if (!seal || shown===seal) return;
      if (shown) buttons.get(shown.id).removeAttribute('data-inspected');
      shown = seal;
      buttons.get(seal.id).setAttribute('data-inspected','');
      title.textContent = t(seal.name);
      description.replaceChildren(field(t('来源'),api.name(seal.id)),field(t('常驻效果'),t(seal.effect)));
    }
    function restoreDetail() {
      const focused = document.activeElement;
      inspect(focused?.matches('.xp-seal:focus-visible') && known.get(focused.dataset.seal) || pinned);
    }
    for (const [index,seal] of model.imprints.entries()) {
      const terminal = seal.id==='Yuki';
      const button = element('button','xp-seal'+(terminal?' xp-terminal':''));
      button.type = 'button';
      button.disabled = !known.has(seal.id);
      const mark = element('span','xp-seal-mark');
      mark.setAttribute('aria-hidden','true');
      button.append(mark);
      if (button.disabled) {
        button.setAttribute('aria-label',(terminal?t('终极净印'):t('净印')+' '+(index+1))+' · '+t('未解锁'));
      } else {
        button.dataset.seal = seal.id;
        button.setAttribute('aria-label',t(seal.name)+' · '+api.name(seal.id));
        button.setAttribute('aria-pressed',String(seal===pinned));
        const glyph = element('span','xp-glyph');
        glyph.style.backgroundPosition = (index%4*100/3)+'% '+(Math.floor(index/4)*100/3)+'%';
        mark.append(glyph);
        buttons.set(seal.id,button);
        button.onpointerenter = event => { if (event.pointerType !== 'touch') inspect(seal); };
        button.onpointerleave = restoreDetail;
        button.onfocus = () => inspect(seal);
        button.onblur = () => inspect(pinned);
        button.onclick = () => {
          if (pinned) buttons.get(pinned.id).setAttribute('aria-pressed','false');
          pinned = seal;
          view.seal = seal.id;
          button.setAttribute('aria-pressed','true');
          inspect(seal);
        };
      }
      if (terminal) {
        button.append(element('span','',t('终极净印')+' · '+(button.disabled?t('未解锁'):t(seal.name))));
        collection.append(button);
      } else grid.append(button);
    }
    if (pinned) inspect(pinned);
    else title.textContent = t('尚无净印');
    spread.append(collection,detail);
    panel.append(header,element('p','xp-rule',t('解开最终心锁后，净印常驻。')),spread);
    return panel;
  }
  function sideTabs({asset,language}) {
    const suffix = language==='ja' ? 'Ja' : 'ZhHans';
    const tabs = element('nav','xp-tabs');
    for (const [part,file] of Object.entries({
      'tab-idle':'TabBase_Default.png','tab-active':'TabBase_Highlighted.png',
      'people-idle':'TabLabel_Profile_Inactive@'+suffix+'.png','people-active':'TabLabel_Profile_Active@'+suffix+'.png'
    })) tabs.style.setProperty('--xp-'+part,'url("'+asset('RepoPublic/UI_WitchBook_1/'+file)+'")');
    // The ink follows the pointer. Keep the actual page selected until activation.
    let preview, contact;
    function highlight(target) {
      const next=target?.closest('.xp-tab:enabled');
      if(preview===next)return;
      preview?.removeAttribute('data-preview');
      preview=next;
      preview?.setAttribute('data-preview','');
    }
    function at(e) {
      const hit=document.elementFromPoint(e.clientX,e.clientY);
      return tabs.contains(hit) ? hit : null;
    }
    tabs.onpointerdown=e=>{
      if(!e.isPrimary || e.pointerType==='mouse' || e.button!==0)return;
      contact=e.pointerId;
      // Capture on the rail so a drag cannot also click the starting button.
      tabs.setPointerCapture(contact);
      highlight(e.target);
    };
    tabs.onpointermove=e=>{
      if(contact===e.pointerId)highlight(at(e));
      else if(contact==null && e.pointerType!=='touch')highlight(e.target);
    };
    tabs.onpointerleave=()=>{if(contact==null)highlight(null);};
    tabs.onpointerup=e=>{
      if(contact!==e.pointerId)return;
      highlight(at(e));
      const choice=preview;
      contact=null;
      highlight(null);
      choice?.click();
    };
    tabs.onpointercancel=tabs.onlostpointercapture=e=>{
      if(contact===e.pointerId){contact=null;highlight(null);}
    };
    tabs.onfocusin=e=>{if(e.target.matches(':focus-visible'))highlight(e.target);};
    tabs.onfocusout=()=>{if(contact==null)highlight(null);};
    return tabs;
  }
  function render(state,player,api) {
    const {t,playerView:view} = api;
    const root = document.createDocumentFragment();
    const tabs = sideTabs(api);
    tabs.setAttribute('role','tablist');
    tabs.setAttribute('aria-label',t('主角档案侧签'));
    tabs.setAttribute('aria-orientation','vertical');
    const unlocked = state ? model.unlockedImprints(state) : [];
    const count = state ? unlocked.length+' / '+model.imprints.length : t('尚未记录');
    const leaf = element('div','xp-leaf');
    const order = ['front','stats','wall'];
    const labels = {front:t('人物'),stats:t('五维'),wall:t('拓印')};
    const statsView = statsPage(state,view,api);
    let turn = () => {};
    const openStatTab = statId => {
      if (statId) statsView.focusStat(statId);
      turn('stats');
    };
    const panels = {front:profilePage(state,player,api,count,openStatTab),stats:statsView.panel,wall:imprintWall(view,unlocked,count,api)};
    const buttons = {};
    turn = key => {
      view.tab = key;
      for (const side of order) {
        const active = key===side;
        panels[side].hidden = !active;
        buttons[side].tabIndex = active ? 0 : -1;
        buttons[side].setAttribute('aria-selected',String(active));
      }
    };
    for (const key of order) {
      const panel = panels[key];
      const button = element('button','xp-tab');
      button.id = api.panelId+'-tab-'+key;
      button.dataset.side = key;
      button.type = 'button';
      button.setAttribute('role','tab');
      button.setAttribute('aria-label',labels[key]);
      panel.id = api.panelId+'-page-'+key;
      panel.setAttribute('role','tabpanel');
      panel.setAttribute('aria-labelledby',button.id);
      button.setAttribute('aria-controls',panel.id);
      button.onclick = () => turn(key);
      buttons[key] = button;
      tabs.append(button);
      leaf.append(panel);
    }
    tabs.onkeydown = event => {
      const idx = Math.max(0, order.indexOf(view.tab));
      const side = {
        ArrowDown:order[(idx+1)%order.length],
        ArrowUp:order[(idx+order.length-1)%order.length],
        Home:order[0],
        End:order[order.length-1]
      }[event.key];
      if (!side) return;
      event.preventDefault();
      turn(side);
      buttons[side].focus();
    };
    turn(order.includes(view.tab) ? view.tab : 'front');
    root.append(tabs,leaf);
    return root;
  }
  window.ManosabaImprintPage = Object.freeze({render,sideTabs});
})();
