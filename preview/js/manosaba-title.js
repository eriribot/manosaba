/* TitleUI.prefab uses a 2560 × 1440 wrapper. The button pivots are measured from the bottom left. */
(() => {
  const art = '/resource/RepoPublic/Home/';
  const size = { width: 2560, height: 1440 };
  const buttons = [
    { key: 'LoadGame', label: '读取存档', action: 'load', box: [249,174,290,230], image: [0,-4,498,339], caption: [42,-99,149,35] },
    { key: 'NewGame', label: '新游戏', box: [562,221,260,206], image: [-10,-8,437,326], caption: [28,-84,111,34] },
    { key: 'Gallery', label: '画廊', action: 'gallery', box: [836,145,246,122], image: [-8,-8,362,267], caption: [17,-40,60,30] },
    { key: 'Options', label: '设置', action: 'settings', box: [1086,187,248,118], image: [-10,-2,338,252], caption: [14,-52,125,29] },
    { key: 'Exit', label: '退出', action: 'exit', box: [1299,129,164,106], image: [-11,7,277,222], caption: [11,-54,59,28] }
  ];
  const pct = (value, total) => (100 * value / total) + '%';
  const url = name => 'url("' + art + name + '.png")';

  function image(className, file, alt = '') {
    const el = document.createElement('img');
    el.className = className;
    el.src = art + file + '.png';
    el.alt = alt;
    el.draggable = false;
    return el;
  }

  function mount(cover, actions = {}) {
    const start = cover.querySelector('#start');
    if (!start) throw new Error('TitleUI requires button#start');
    const background = image('mt-background', 'Background/Background_' + (actions.act || 1));
    const curtain = document.createElement('div');
    curtain.className = 'mt-curtain';
    const wrapper = document.createElement('div');
    wrapper.className = 'mt-wrapper';
    const logo = image('mt-logo', 'TitleLogo@ZhHans', '魔法少女的魔女审判');
    const version = document.createElement('span');
    version.className = 'mt-version';
    version.textContent = 'Ver. 1.1.2';
    wrapper.append(image('mt-underlay', 'TitleOverlay'), logo, version);

    let loadButton;
    for (const b of buttons) {
      const node = b.key === 'NewGame' ? start : document.createElement('button');
      node.type = 'button';
      node.classList.add('mt-button');
      node.dataset.titleAction = b.action || 'start';
      node.setAttribute('aria-label', b.label);
      if (b.action) {
        node.disabled = typeof actions[b.action] !== 'function';
        node.onclick = () => actions[b.action]?.();
      }
      if (b.action === 'load') loadButton = node;
      const [x, y, width, height] = b.box;
      const [dx, dy, iw, ih] = b.image;
      const [lx, ly, lw, lh] = b.caption;
      Object.assign(node.style, {
        left: pct(x - width / 2, size.width),
        bottom: pct(y - height / 2, size.height),
        width: pct(width, size.width), height: pct(height, size.height)
      });
      const vars = {
        '--mt-normal': url('Button_' + b.key + '_Normal'),
        '--mt-highlighted': url('Button_' + b.key + '_Highlighted'),
        '--mt-label': url('Label_' + b.key + '@ZhHans'),
        '--mt-img-left': pct((width - iw) / 2 + dx, width),
        '--mt-img-bottom': pct((height - ih) / 2 + dy, height),
        '--mt-img-width': pct(iw, width), '--mt-img-height': pct(ih, height),
        '--mt-label-left': pct((width - lw) / 2 + dx + lx, width),
        '--mt-label-bottom': pct((height - lh) / 2 + dy + ly, height),
        '--mt-label-width': pct(lw, width), '--mt-label-height': pct(lh, height)
      };
      for (const [key, value] of Object.entries(vars)) node.style.setProperty(key, value);
      wrapper.append(node);
    }
    let act = actions.act || 1;
    cover.classList.add('manosaba-title');
    cover.replaceChildren(background, curtain, wrapper);
    // System_Title waits for 3 seconds or for the player to advance the reveal.
    cover.onpointerdown = event => {
      if (!event.target.closest('button')) cover.classList.add('mt-revealed');
    };
    return {
      setLoadAvailable(enabled) { loadButton.disabled = !enabled || typeof actions.load !== 'function'; },
      get act() { return act; },
      show(nextAct = act) {
        // Returning from the story must not depend on a hidden image restarting
        // its focus animation or the black curtain finishing on a new layer.
        act = nextAct;
        const file = 'Background/Background_' + act;
        const src = art + file + '.png';
        if (background.getAttribute('src') !== src || (background.complete && !background.naturalWidth)) {
          background.src = src;
        }
        cover.style.backgroundImage = url(file);
        cover.classList.add('mt-revealed');
        cover.hidden = false;
      }
    };
  }

  window.ManosabaTitle = { mount };
})();
