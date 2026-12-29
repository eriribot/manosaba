import {storyClock} from './manosaba-speed.js';
import {createStatBanner} from './manosaba-stat-banner.js';
import {createStatNotes,createStatNoteIcon} from './manosaba-stat-notes.js';
(() => {
  'use strict';

  const SVG_NS = 'http://www.w3.org/2000/svg';
  const STAR_W = 706;
  const STAR_H = 573;
  const CENTER = [349, 299];

  // Calibrated to preview/assets/dossier/player-stats-star.png (706x573) inner parchment pentagon apexes.
  const VERTICES = Object.freeze({
    knowledge:   [349, 132], // 正上 知识
    guts:        [504, 249], // 右上 勇气
    proficiency: [441, 422], // 右下 灵巧
    kindness:    [257, 422], // 左下 体贴
    charm:       [194, 249], // 左上 魅力
  });

  // Clean non-overlapping rank badge anchors tucked outside each gothic banner plaque.
  const BADGE_POS = Object.freeze({
    knowledge:   [452, 74],
    guts:        [654, 246],
    proficiency: [598, 486],
    kindness:    [106, 486],
    charm:       [50, 246],
  });

  // Airy title-ribbon positions with zero overlap against plaques, spikes, or inner pentagon.
  const CAPTION_POS = Object.freeze({
    knowledge:   [236, 76],  // Symmetrically balances Lv badge on right of top plaque
    guts:        [590, 308],
    proficiency: [494, 542],
    kindness:    [206, 542],
    charm:       [112, 308],
  });

  const RAYS = ['knowledge', 'guts', 'proficiency', 'kindness', 'charm'];
  // Measured outer tips & inner valleys of stat-star-gold.webp scaled to 1254x1254 around fold (623, 688).
  const GOLD_RAYS = [
    [4, -669], [620, -193], [405, 532], [-433, 527], [-621, -192],
  ];
  const GOLD_VALLEYS = [
    [156.9, -216.0], [260.9, 84.8], [0.0, 242.5], [-267.9, 87.0], [-158.4, -218.0],
  ];
  const PLAQUE_CENTERS = [
    [349, 86], [583, 227], [489, 468], [205, 463], [110, 222],
  ];

  const scriptBase = import.meta.url;
  const starAssetUrl = custom => custom || new URL('../assets/dossier/player-stats-star.png', scriptBase).href;
  const goldAssetUrl = custom => new URL('stat-star-gold.webp', starAssetUrl(custom)).href;

  function svgEl(tag, attrs = {}) {
    const el = document.createElementNS(SVG_NS, tag);
    for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, String(v));
    return el;
  }

  function pointFor(statId, value, boostRatio = 0) {
    const [vx, vy] = VERTICES[statId] || CENTER;
    // Rank 5 (MAX) begins at 80 and reaches the full inner parchment pentagon vertex.
    const clamped = Math.min(80, Math.max(0, Number(value) || 0));
    const ratio = Math.min(1.16, 0.22 + 0.78 * (clamped / 80) + boostRatio);
    return [CENTER[0] + (vx - CENTER[0]) * ratio, CENTER[1] + (vy - CENTER[1]) * ratio];
  }

  function sectorCoeffs(index, tips) {
    const next = (index + 1) % RAYS.length;
    const [px, py] = GOLD_RAYS[index];
    const [qx, qy] = GOLD_RAYS[next];
    const ux = tips[index][0] - CENTER[0];
    const uy = tips[index][1] - CENTER[1];
    const vx = tips[next][0] - CENTER[0];
    const vy = tips[next][1] - CENTER[1];
    const det = px * qy - py * qx;
    return [
      (ux * qy - vx * py) / det,
      (uy * qy - vy * py) / det,
      (vx * px - ux * qx) / det,
      (vy * px - uy * qx) / det,
      CENTER[0],
      CENTER[1],
    ];
  }

  function sectorMatrix(index, tips) {
    return 'matrix(' + sectorCoeffs(index, tips).join(' ') + ')';
  }

  function starOutlinePoints(tips) {
    const pts = [];
    for (let i = 0; i < RAYS.length; i++) {
      pts.push(tips[i]);
      const [a, b, c, d, e, f] = sectorCoeffs(i, tips);
      const [gx, gy] = GOLD_VALLEYS[i];
      pts.push([a * gx + c * gy + e, b * gx + d * gy + f]);
    }
    return pts.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(' ');
  }

  function regularStarPoints(cx, cy, outerR, innerR) {
    const pts = [];
    for (let i = 0; i < 10; i++) {
      const angle = (-90 + i * 36) * (Math.PI / 180);
      const r = i % 2 === 0 ? outerR : innerR;
      pts.push(`${(cx + Math.cos(angle) * r).toFixed(1)},${(cy + Math.sin(angle) * r).toFixed(1)}`);
    }
    return pts.join(' ');
  }

  let uidSeed = 0;

  /**
   * Builds a live, pixel-aligned 5-stat Gothic x P5 Star Radar widget.
   */
  function createStarWidget(initialStats, { language = 'zh', selectedId = null, onSelect = null, compact = false, starAsset = null } = {}) {
    const uid = 'msf-g-' + (++uidSeed);
    const wrap = document.createElement('div');
    wrap.className = 'msf-star-wrap' + (compact ? ' msf-compact' : '');
    wrap.style.setProperty('--star-aspect', `${STAR_W} / ${STAR_H}`);

    const img = document.createElement('img');
    img.className = 'msf-star-art';
    img.src = starAssetUrl(starAsset);
    img.alt = language === 'ja' ? '主人公の五維ステータス星盤' : '主角五维能力星盘';
    img.draggable = false;

    const svg = svgEl('svg', {
      class: 'msf-star-svg',
      viewBox: `0 0 ${STAR_W} ${STAR_H}`,
      'aria-hidden': 'true',
    });

    const defs = svgEl('defs');
    const goldImg = svgEl('image', {
      id: uid + '-gold',
      x: -623, y: -688, width: 1254, height: 1254,
      href: goldAssetUrl(starAsset),
    });
    const surgeGrad = svgEl('radialGradient', { id: uid + '-surge', cx: '50%', cy: '50%', r: '56%' });
    surgeGrad.append(
      svgEl('stop', { offset: '0%', 'stop-color': '#fffbe0', 'stop-opacity': '0.92' }),
      svgEl('stop', { offset: '60%', 'stop-color': '#ffd648', 'stop-opacity': '0.58' }),
      svgEl('stop', { offset: '100%', 'stop-color': '#d8382c', 'stop-opacity': '0.18' })
    );
    const maxBadgeGrad = svgEl('linearGradient', { id: uid + '-max', x1: '0%', y1: '0%', x2: '100%', y2: '100%' });
    maxBadgeGrad.append(
      svgEl('stop', { offset: '0%', 'stop-color': '#a81927' }),
      svgEl('stop', { offset: '55%', 'stop-color': '#6f0f19' }),
      svgEl('stop', { offset: '100%', 'stop-color': '#b77416' })
    );
    defs.append(goldImg, surgeGrad, maxBadgeGrad);

    const fullTips = RAYS.map(id => VERTICES[id]);

    // Subtle translucent recessed star guide that lets the hand-drawn parchment grid shine through.
    const track = svgEl('g', { class: 'msf-star-track' });
    const guideOutline = svgEl('polygon', {
      class: 'msf-star-guide',
      points: starOutlinePoints(fullTips),
    });

    // Expanding surge ghost star (animated during upgrade spikes so even +1/+2 gains punch visually).
    const surgePoly = svgEl('polygon', {
      class: 'msf-star-surge',
      points: starOutlinePoints(fullTips),
      fill: `url(#${uid}-surge)`,
      opacity: '0',
    });

    // Live 5-sector faceted gold star.
    const live = svgEl('g', { class: 'msf-star-fill' });
    const pieces = [];
    for (let index = 0; index < RAYS.length; index++) {
      const next = (index + 1) % RAYS.length;
      const clip = svgEl('clipPath', { id: uid + '-sector-' + index });
      clip.append(svgEl('polygon', { points: '0,0 ' + GOLD_RAYS[index].join(',') + ' ' + GOLD_RAYS[next].join(',') }));
      defs.append(clip);
      const face = svgEl('use', { href: '#' + goldImg.id, 'clip-path': 'url(#' + clip.id + ')' });
      const base = svgEl('g', { transform: sectorMatrix(index, fullTips) });
      const piece = svgEl('g', { 'data-ray': RAYS[index] });
      base.append(face.cloneNode());
      piece.append(face);
      track.append(base);
      live.append(piece);
      pieces.push(piece);
    }

    // Crisp gothic hand-inked contour hugging the gold star silhouette + inner sheen highlight.
    const starRim = svgEl('polygon', { class: 'msf-star-rim', points: starOutlinePoints(fullTips) });
    const starSheen = svgEl('polygon', { class: 'msf-star-sheen', points: starOutlinePoints(fullTips) });

    // Ornate center hub jewel & vertex tip diamonds.
    const gemLayer = svgEl('g', { class: 'msf-gems' });
    const centerGem = svgEl('polygon', {
      class: 'msf-center-gem',
      points: `${CENTER[0]},${CENTER[1] - 7} ${CENTER[0] + 7},${CENTER[1]} ${CENTER[0]},${CENTER[1] + 7} ${CENTER[0] - 7},${CENTER[1]}`,
    });
    const tipGems = new Map();
    for (const id of RAYS) {
      const g = svgEl('polygon', { class: 'msf-tip-gem', points: '0,0 0,0 0,0 0,0' });
      gemLayer.append(g);
      tipGems.set(id, g);
    }
    gemLayer.append(centerGem);

    const waveLayer = svgEl('g', { class: 'msf-wave-layer' });
    const badgeLayer = svgEl('g', { class: 'msf-badges' });
    const fxLayer = svgEl('g', { class: 'msf-fx-layer' });
    svg.append(defs, track, guideOutline, waveLayer, surgePoly, live, starRim, starSheen, gemLayer, badgeLayer, fxLayer);

    const model = window.PrisonModel;
    const statDefs = model?.playerStats || [
      { id: 'knowledge', name: '知识', ja: '知識' },
      { id: 'guts', name: '勇气', ja: '度胸' },
      { id: 'proficiency', name: '灵巧', ja: '器用さ' },
      { id: 'kindness', name: '体贴', ja: '優しさ' },
      { id: 'charm', name: '魅力', ja: '魅力' },
    ];

    const badges = new Map();
    const hitAreas = new Map();

    for (const def of statDefs) {
      const [bx, by] = BADGE_POS[def.id];
      const badge = svgEl('g', {
        class: 'msf-rank-badge',
        transform: `translate(${bx} ${by}) rotate(-7)`,
      });
      const badgeInner = svgEl('g', { class: 'msf-rank-inner' });
      const plateShadow = svgEl('polygon', {
        class: 'msf-rank-shadow',
        points: '-28,-13 36,-16 32,18 -31,21',
      });
      const plate = svgEl('polygon', {
        class: 'msf-rank-plate',
        points: '-32,-16 33,-19 29,15 -35,18',
      });
      const label = svgEl('text', {
        class: 'msf-rank-text',
        x: '0', y: '6',
        'text-anchor': 'middle',
      });
      badgeInner.append(plateShadow, plate, label);
      badge.append(badgeInner);

      const [cx, cy] = CAPTION_POS[def.id];
      const captionGroup = svgEl('g', {
        class: 'msf-caption-wrap',
        transform: `translate(${cx} ${cy}) rotate(${def.id === 'knowledge' ? -3 : def.id === 'guts' || def.id === 'proficiency' ? -2 : 2})`,
      });
      const captionPlate = svgEl('polygon', {
        class: 'msf-caption-plate',
        points: '-49,-14 51,-16 48,12 -52,14',
      });
      const caption = svgEl('text', {
        class: 'msf-stat-caption',
        x: '0', y: '5',
        'text-anchor': 'middle',
      });
      captionGroup.append(captionPlate, caption);

      badgeLayer.append(badge, captionGroup);
      badges.set(def.id, { group: badge, inner: badgeInner, plate, label, captionGroup, caption });

      if (typeof onSelect === 'function') {
        const [vx, vy] = PLAQUE_CENTERS[RAYS.indexOf(def.id)];
        const hit = document.createElement('button');
        hit.type = 'button';
        hit.className = 'msf-hit';
        hit.dataset.stat = def.id;
        hit.style.left = ((vx / STAR_W) * 100).toFixed(2) + '%';
        hit.style.top = ((vy / STAR_H) * 100).toFixed(2) + '%';
        hit.setAttribute('aria-label', language === 'ja' ? def.ja : def.name);
        hit.addEventListener('click', () => onSelect(def.id));
        hit.addEventListener('pointerenter', e => { if (e.pointerType !== 'touch') onSelect(def.id, true); });
        wrap.append(hit);
        hitAreas.set(def.id, hit);
      }
    }

    wrap.prepend(img, svg);

    // Animate only the gold sectors. The badges change once, on the result beat.
    function shape(stats, scale = 1, boost = {}) {
      const tips = RAYS.map(id => {
        const [x, y] = pointFor(id, stats?.[id] ?? 10, boost[id] || 0);
        return [CENTER[0] + scale * (x - CENTER[0]), CENTER[1] + scale * (y - CENTER[1])];
      });
      pieces.forEach((piece, index) => piece.setAttribute('transform', sectorMatrix(index, tips)));
      const outline = starOutlinePoints(tips);
      starRim.setAttribute('points', outline);
      starSheen.setAttribute('points', outline);

      tips.forEach(([x,y],i) => {
        const gem = tipGems.get(RAYS[i]);
        const r = gem.classList.contains('is-pulse') ? 7.5 : gem.classList.contains('is-active') ? 5.6 : 3.8;
        gem.setAttribute('points', `${x},${y-r} ${x+r},${y} ${x},${y+r} ${x-r},${y}`);
      });
    }

    function update(stats, opts = {}) {
      const activeId = opts.selectedId !== undefined ? opts.selectedId : selectedId;
      const pulseSet = new Set(opts.pulseIds || []);
      for (const id of RAYS) {
        const val = Math.max(0, Math.min(100, Number(stats?.[id] ?? 10)));
        const rank = model ? model.statRank(val) : (val >= 80 ? 5 : val >= 60 ? 4 : val >= 40 ? 3 : val >= 20 ? 2 : 1);
        const isPulse = pulseSet.has(id);
        const isActive = activeId === id || isPulse;
        const gem = tipGems.get(id);
        gem.classList.toggle('is-active', isActive);
        gem.classList.toggle('is-pulse', isPulse);
        const b = badges.get(id);
        b.caption.textContent = model?.statInfo(id, val, language).title || '';
        b.label.textContent = rank >= 5 ? 'MAX' : 'Lv.' + rank;
        b.group.classList.toggle('is-max', rank >= 5);
        b.group.classList.toggle('is-active', isActive);
        b.group.classList.toggle('is-pulse', isPulse);
        b.plate.style.fill = rank >= 5 ? `url(#${uid}-max)` : '';
        b.captionGroup.classList.toggle('is-active', isActive);
        b.captionGroup.classList.toggle('is-max', rank >= 5);

        const hit = hitAreas.get(id);
        if (hit) hit.setAttribute('aria-pressed', String(activeId === id));
      }
      shape(stats);
    }

    function setSurge(stats, boostMap = {}, opacity = 0) {
      if (opacity <= 0.01) {
        surgePoly.setAttribute('opacity', '0');
        return;
      }
      const tips = RAYS.map(id => pointFor(id, stats?.[id] ?? 10, boostMap[id] || 0));
      surgePoly.setAttribute('points', starOutlinePoints(tips));
      surgePoly.setAttribute('opacity', opacity.toFixed(3));
    }

    function pulseWave(rankUp = false) {
      const count = rankUp ? 2 : 1;
      for (let i = 0; i < count; i++) {
        const wave = svgEl('polygon', {
          class: 'msf-star-wave' + (rankUp ? ' is-rankup' : ''),
          points: regularStarPoints(CENTER[0], CENTER[1], 112, 46),
        });
        wave.style.animationDelay = (i * 150) + 'ms';
        waveLayer.append(wave);
        wave.addEventListener('animationend', () => wave.remove(), {once:true});
      }
    }

    function fireBeam(statId, rankUp = false) {
      const [vx, vy] = VERTICES[statId] || CENTER;
      const dx = vx - CENTER[0], dy = vy - CENTER[1];
      const len = Math.hypot(dx, dy) || 1;
      const nx = -dy / len, ny = dx / len;
      const spread = rankUp ? 24 : 15;
      const tipX = CENTER[0] + dx * 1.12;
      const tipY = CENTER[1] + dy * 1.12;
      const beam = svgEl('polygon', {
        class: 'msf-ray-beam' + (rankUp ? ' is-rankup' : ''),
        points: `${CENTER[0]},${CENTER[1]} ${(vx + nx * spread).toFixed(1)},${(vy + ny * spread).toFixed(1)} ${tipX.toFixed(1)},${tipY.toFixed(1)} ${(vx - nx * spread).toFixed(1)},${(vy - ny * spread).toFixed(1)}`,
      });
      fxLayer.append(beam);
      beam.addEventListener('animationend', () => beam.remove(), {once:true});
    }

    function burstShatter(statId) {
      pulseWave(true);
      fireBeam(statId, true);
      const [vx, vy] = VERTICES[statId] || CENTER;
      const b = badges.get(statId);
      if (b) {
        b.inner.classList.remove('is-popping');
        void b.inner.getBoundingClientRect();
        b.inner.classList.add('is-popping');
      }
      // 8 radiating P5 crimson-gold diamond shards exploding around the upgraded vertex
      for (let i = 0; i < 8; i++) {
        const ang = (i / 8) * Math.PI * 2 + 0.22;
        const dist = 68 + (i % 2) * 34;
        const sx = Math.cos(ang) * dist;
        const sy = Math.sin(ang) * dist;
        const shard = svgEl('polygon', {
          class: 'msf-shard' + (i % 2 === 0 ? ' is-gold' : ' is-crimson'),
          points: `${vx},${vy - 9} ${vx + 6},${vy} ${vx},${vy + 9} ${vx - 6},${vy}`,
        });
        shard.style.setProperty('--dx', sx.toFixed(1) + 'px');
        shard.style.setProperty('--dy', sy.toFixed(1) + 'px');
        shard.style.setProperty('--rot', ((i * 45) - 90) + 'deg');
        shard.style.animationDelay = (i * 22) + 'ms';
        fxLayer.append(shard);
        shard.addEventListener('animationend', () => shard.remove(), {once:true});
      }
    }

    update(initialStats, { selectedId });
    return { root: wrap, update, shape, setSurge, pulseWave, fireBeam, burstShatter, pointFor };
  }

  // 60 Hz dispatch points from the supplied performance study. The first
  // returning note drives the star, the last one starts the lettering.
  function timeline(delta, rankUp) {
    const count = delta >= 5 ? 3 : delta >= 3 ? 2 : 1;
    const panel = [125, 138, 153][count - 1];
    const second = panel + 26;
    const star = second + 21;
    const title = star + 12 * (count - 1);
    const exit = title + 86 + 30 + (rankUp ? 81 : 0);
    const cues = [[409 + count, 8 / 60]];
    if (rankUp) cues.push([415, 68 / 60]);
    cues.push([6, panel / 60], [rankUp ? 413 : 414, title / 60]);
    return {count, panel, second, star, title, exit, end:exit + 14, cues};
  }

  const unit = x => Math.max(0, Math.min(1, x));
  const easeOut = x => 1 - (1 - unit(x)) ** 2;

  let finishActive = null;

  function dismissActive() {
    finishActive?.();
  }

  async function play({ changes = [], statsBefore, ...options } = {}) {
    if (!Array.isArray(changes)) return;
    const earned = changes.filter(c => c?.delta > 0 && c.after > c.before);
    if (!earned.length) return;
    dismissActive();

    // Only the chart advances here. The floor has already settled every gain.
    let shown = statsBefore;
    for (const [index, change] of earned.entries()) {
      const next = { ...shown, [change.stat]: change.after };
      const advance = await playChange(change, shown, next, index, earned.length, options);
      if (!advance) break;
      shown = next;
    }
  }

  function playChange(change, statsBefore, statsAfter, index, total,
    { host, language = 'zh', audio = null, preview = false, starAsset = null }) {
    const model = window.PrisonModel;
    const ja = String(language).toLowerCase().startsWith('ja');
    const hasNext = index + 1 < total;
    // Always launch full-stage cut-in so the P5 kinetic diagonal slash & readout card have full breathing room.
    const container = (host && !host.classList.contains('xp-radar-stage') ? host : null)
      || document.getElementById('stage')
      || host?.closest?.('.ma-menu-screen')
      || document.body;
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    const before = model.statInfo(change.stat, change.before, language);
    const after = model.statInfo(change.stat, change.after, language);
    const rankUp = after.rank > before.rank;
    const mode = rankUp ? 'rank' : before.max ? 'max' : 'point';
    const plan = timeline(change.delta, rankUp);

    const overlay = document.createElement('section');
    overlay.className = 'msf-overlay';
    overlay.dataset.mode = mode;
    overlay.tabIndex = -1;
    overlay.setAttribute('role', 'status');
    overlay.setAttribute('aria-live', 'polite');
    overlay.setAttribute('aria-label', rankUp
      ? (ja ? 'ランクアップ' : '五维境界突破')
      : (ja ? '能力アップ' : '五维能力提升'));

    // Kinetic P5 diagonal obsidian-crimson backdrop + sweeping speedlines + faint rotating star crest
    const backdrop = document.createElement('div');
    backdrop.className = 'msf-backdrop';
    const slash = document.createElement('div');
    slash.className = 'msf-slash';
    const speedlines = document.createElement('div');
    speedlines.className = 'msf-speedlines';
    const bgStar = svgEl('svg', { class: 'msf-bg-star', viewBox: '0 0 600 600', 'aria-hidden': 'true' });
    bgStar.append(
      svgEl('polygon', { class: 'msf-bg-star-outer', points: regularStarPoints(300, 300, 275, 112) }),
      svgEl('polygon', { class: 'msf-bg-star-mid', points: regularStarPoints(300, 300, 210, 86) }),
      svgEl('polygon', { class: 'msf-bg-star-inner', points: regularStarPoints(300, 300, 140, 58) })
    );
    const flash = document.createElement('div');
    flash.className = 'msf-flash';
    slash.append(speedlines, bgStar);
    backdrop.append(slash, flash);

    const card = document.createElement('div');
    card.className = 'msf-stage-card';

    // Left: live Gothic x P5 Star Radar with 5-pointed faceted gold star core
    const starHolder = document.createElement('div');
    starHolder.className = 'msf-fx-star';
    const widget = createStarWidget(statsBefore, { language, selectedId: change.stat, starAsset });
    starHolder.append(widget.root);
    const banner = createStatBanner(mode);
    starHolder.append(banner.root);
    const notes = reduced ? null : createStatNotes(plan.count, rankUp);

    const info = document.createElement('div');
    info.className = 'msf-info';

    const stamp = document.createElement('span');
    stamp.className = 'msf-break-stamp';
    stamp.textContent = rankUp ? (ja ? 'ランクアップ' : '境界突破') : (ja ? '最高ランク' : '已达最高阶');

    const head = document.createElement('div');
    head.className = 'msf-info-head';
    const statTag = document.createElement('span');
    statTag.className = 'msf-stat-tag';
    statTag.textContent = after.name;
    const deltaTag = document.createElement('span');
    deltaTag.className = 'msf-delta-tag';
    deltaTag.textContent = '+' + change.delta;
    const notesRow = document.createElement('span');
    notesRow.className = 'msf-notes-row';
    const noteCount = plan.count;
    for (let i = 0; i < noteCount; i++) {
      const n = createStatNoteIcon();
      n.classList.add('msf-head-note');
      n.style.setProperty('--idx', String(i));
      notesRow.append(n);
    }
    const calloutSub = document.createElement('span');
    calloutSub.className = 'msf-callout-sub';
    calloutSub.append(statTag, ' ', deltaTag);
    head.append(calloutSub, notesRow);

    const rankRow = document.createElement('div');
    rankRow.className = 'msf-rank-row';
    const rankNum = document.createElement('strong');
    rankNum.className = 'msf-rank-num';
    rankNum.textContent = before.max ? 'RANK MAX' : 'RANK ' + before.rank;
    const rankTitles = document.createElement('div');
    rankTitles.className = 'msf-rank-titles';
    const oldTitle = document.createElement('span');
    oldTitle.className = 'msf-rank-old';
    oldTitle.textContent = before.title;
    const newTitle = document.createElement('span');
    newTitle.className = 'msf-rank-new';
    newTitle.textContent = after.title;
    rankTitles.append(oldTitle, newTitle);
    rankRow.append(rankNum, rankTitles);

    const meter = document.createElement('div');
    meter.className = 'msf-meter';
    const meterTrack = document.createElement('div');
    meterTrack.className = 'msf-meter-track';
    const meterFill = document.createElement('div');
    meterFill.className = 'msf-meter-fill';
    meterFill.style.width = Math.round(before.progressInRank * 100) + '%';
    const meterGlow = document.createElement('div');
    meterGlow.className = 'msf-meter-glow';
    meterTrack.append(meterFill, meterGlow);
    const meterNums = document.createElement('div');
    meterNums.className = 'msf-meter-nums';
    const numBefore = document.createElement('span');
    numBefore.textContent = `${change.before} → `;
    const numCur = document.createElement('strong');
    numCur.textContent = String(change.before);
    const numMax = document.createElement('span');
    numMax.textContent = ' / 100';
    meterNums.append(numBefore, numCur, numMax);
    meter.append(meterTrack, meterNums);

    const reason = document.createElement('p');
    reason.className = 'msf-reason';
    reason.textContent = change.text || '';

    const hint = document.createElement('span');
    hint.className = 'msf-hint';
    hint.textContent = (preview ? (ja ? '演出プレビュー · ' : '演出预览 · ') : '')
      + (hasNext ? (ja ? 'クリック / Space で次へ' : '点击或按空格看下一项')
        : (ja ? 'クリック / Space で閉じる' : '点击或按空格结束'));

    if (mode !== 'point') info.append(stamp);
    info.append(head, rankRow, meter);
    if (reason.textContent) info.append(reason);
    info.append(hint);

    const controls = document.createElement('div');
    controls.className = 'msf-controls';
    const speed = document.createElement('button');
    const skip = document.createElement('button');
    speed.type = skip.type = 'button';
    speed.className = 'msf-speed';
    speed.setAttribute('aria-label', ja ? '再生速度を変更' : '切换演出和剧情倍速');
    skip.className = 'msf-skip';
    if (total > 1) {
      const counter = document.createElement('span');
      counter.className = 'msf-counter';
      counter.textContent = `${index + 1} / ${total}`;
      controls.append(counter);
    }
    skip.textContent = total > 1 ? (ja ? 'すべてスキップ' : '全部跳过') : (ja ? 'スキップ' : '跳过');
    controls.append(speed, skip);
    card.append(starHolder, info);
    overlay.append(backdrop, card);
    if (notes) overlay.append(notes.root);
    overlay.append(controls);
    const previousFocus = document.activeElement;
    container.append(overlay);
    overlay.focus({preventScroll:true});

    // Start CSS flourishes on the same rate as the seekable layers and update
    // in flight as well. No animation outside the cut-in is affected.
    function syncAnimations(element) {
      for (const animation of element.getAnimations({subtree:element === overlay})) {
        if (animation.playbackRate !== storyClock.rate) animation.playbackRate = storyClock.rate;
      }
    }
    function syncRate() {
      speed.textContent = storyClock.rate + '×';
      speed.title = speed.getAttribute('aria-label') + ' · ' + speed.textContent;
      syncAnimations(overlay);
    }
    overlay.addEventListener('animationstart', e => syncAnimations(e.target));
    overlay.addEventListener('transitionrun', e => syncAnimations(e.target));
    const unsubscribe = storyClock.onChange(syncRate);
    syncRate();

    function reveal() {
      overlay.classList.add('is-result');
      if (rankUp) {
        overlay.classList.add('is-climax');
        if (!reduced) widget.burstShatter(change.stat);
      }
      widget.update(statsAfter, {selectedId:change.stat, pulseIds:[change.stat]});
      rankNum.textContent = after.max ? 'RANK MAX' : 'RANK ' + after.rank;
      numCur.textContent = String(change.after);
      meterFill.style.width = (after.progressInRank * 100) + '%';
    }

    function surge(age) {
      // A short spring for points, a longer charge and sudden snap for ranks.
      const duration = rankUp ? 42 : 22;
      const rise = easeOut(age / (rankUp ? 30 : 6));
      const snap = unit((age - duration + 6) / 6) ** 2;
      const scale = .6 + .7 * rise - .3 * snap;
      const flare = rise * (1 - snap);
      const live = {...statsBefore, [change.stat]:change.before + (change.after - change.before) * rise};
      const boost = {[change.stat]:flare * (rankUp ? .28 : .13)};
      widget.shape(live, scale, boost);
      widget.setSurge(live, boost, flare * .86);
    }

    let opened = false, hit = false, revealed = false;
    function draw(frame) {
      notes?.draw(frame, plan.second, starHolder);
      if (frame < plan.panel) return;
      if (!opened) {
        opened = true;
        overlay.classList.add('is-open');
      }
      const enter = unit((frame - plan.panel) / 14) ** 2;
      const exit = unit((frame - plan.exit) / 14) ** 2;
      starHolder.style.opacity = enter - exit;
      starHolder.style.transform = `rotate(${-30 * (1-enter) + 40 * exit}deg) scale(${1.5 - .5 * enter - .6 * exit})`;
      if (exit > 0) overlay.style.opacity = 1 - exit;
      if (frame < plan.star) return;
      if (!hit) {
        hit = true;
        overlay.classList.add('is-surging');
        widget.pulseWave();
        widget.fireBeam(change.stat);
      }
      const age = frame - plan.star;
      const impact = Math.max(plan.title, plan.star + (rankUp ? 36 : 16));
      if (frame < impact) {
        const t = easeOut(age / (impact - plan.star));
        const stop = rankUp ? before.nextThreshold : change.after;
        const end = rankUp ? 1 : after.progressInRank;
        numCur.textContent = String(Math.round(change.before + (stop - change.before) * t));
        meterFill.style.width = 100 * (before.progressInRank + (end - before.progressInRank) * t) + '%';
      } else if (!revealed) {
        revealed = true;
        reveal();
      }
      if (age <= 42) surge(age);
      else if (overlay.classList.contains('is-surging')) {
        overlay.classList.remove('is-surging');
        widget.shape(statsAfter);
        widget.setSurge(statsAfter);
      }
      if (rankUp && revealed) meterFill.style.width = 100 * after.progressInRank * easeOut((frame - impact) / 24) + '%';
      banner.draw(frame - plan.title);
    }

    return new Promise(resolve => {
      const start = storyClock.now();
      const cues = reduced ? [[rankUp ? 413 : 414, 0]] : plan.cues;
      const stopSound = audio?.playStatCues?.(cues, start);
      let raf;
      const duration = reduced ? 1900 : plan.end * 1000 / 60;
      const cancelEnd = storyClock.after(duration, () => done('end'));
      function done(reason = 'dismiss') {
        if (finishActive !== done) return;
        finishActive = null;
        cancelEnd();
        cancelAnimationFrame(raf);
        unsubscribe();
        if (reason !== 'end') stopSound?.();
        window.removeEventListener('keydown', onKey, true);
        const restore = overlay.contains(document.activeElement);
        overlay.remove();
        if (restore && previousFocus?.isConnected) previousFocus.focus({preventScroll:true});
        resolve(reason === 'end' || reason === 'next');
      }
      function onKey(e) {
        if (!overlay.isConnected || overlay.closest('[hidden]')) return done();
        if (!['Tab','Escape',' ','Enter'].includes(e.key)) return;
        e.preventDefault();
        e.stopImmediatePropagation();
        if (e.key === 'Tab') {
          const focusSpeed = e.target === skip || (e.target === overlay && !e.shiftKey);
          (focusSpeed ? speed : skip).focus({preventScroll:true});
        } else if (!e.repeat) {
          if (e.key === 'Escape' || e.target === skip) done();
          else if (e.target === speed) storyClock.cycleRate();
          else done('next');
        }
      }
      speed.addEventListener('pointerdown', e => e.preventDefault());
      overlay.addEventListener('click', e => {
        e.stopPropagation();
        if (speed.contains(e.target)) storyClock.cycleRate();
        else if (skip.contains(e.target)) done();
        else done('next');
      });
      window.addEventListener('keydown', onKey, true);
      finishActive = done;

      if (reduced) {
        overlay.classList.add('is-open');
        starHolder.style.opacity = '1';
        reveal();
        banner.draw(40);
        return;
      }
      let previous = -1;
      function tick() {
        if (!overlay.isConnected || overlay.closest('[hidden]')) return done();
        const frame = Math.floor((storyClock.now() - start) * .06);
        if (frame !== previous) draw(frame);
        previous = frame;
        raf = requestAnimationFrame(tick);
      }
      tick();
    });
  }

  window.ManosabaStatFX = Object.freeze({
    STAR_W, STAR_H, CENTER, VERTICES,
    createStarWidget, play, dismiss: dismissActive,
  });
})();
