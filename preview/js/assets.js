'use strict';
/* =====================================================================
 * assets.js — 程序化占位素材（零外部文件）
 *
 * 为什么程序化：方案 2 的验证目标是「渲染核 + 槽位协议」，
 * 真实资产（MZP 解包出的 5K PNG，单张 5～13 MB）会掩盖启动/解码开销，
 * 也无法随 HTML 一起分发。这里用 Canvas2D 现画：
 *   - 3 张背景（夜校舍 / 黄昏教室 / 血月街道）
 *   - 7 张立绘（3 角色 × 表情差分）
 *   - 4 张混合测试图（S / D，模式墙与自检各一套）
 * 都是有 alpha 的 RGBA 贴图，结构与原版「背景 + 立绘差分」一致。
 * 需要真实资产时调用 GAL.assets.override(key, {canvas,w,h})。
 * ===================================================================== */
window.GAL = window.GAL || {};
(function (GAL) {
  const { mulberry32 } = GAL.util;

  const STAGE_W = 3840;
  const STAGE_H = 2160;

  /* ------------------------------------------------------------------ */
  /* 背景                                                               */
  /* ------------------------------------------------------------------ */
  function vgrad(ctx, w, h, stops) {
    const g = ctx.createLinearGradient(0, 0, 0, h);
    stops.forEach(([p, c]) => g.addColorStop(p, c));
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
  }

  function radial(ctx, x, y, r, inner, outer) {
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, inner);
    g.addColorStop(1, outer);
    return g;
  }

  function vignette(ctx, w, h, strength) {
    const vig = ctx.createRadialGradient(w / 2, h * 0.48, h * 0.24, w / 2, h * 0.5, h * 1.02);
    vig.addColorStop(0, 'rgba(0,0,0,0)');
    vig.addColorStop(1, `rgba(0,0,0,${strength})`);
    ctx.fillStyle = vig;
    ctx.fillRect(0, 0, w, h);
  }

  /* 夜校舍走廊：单点透视地板 + 窗列 + 月光光柱 */
  function bgCorridorNight() {
    const w = 1920, h = 1080;
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    const ctx = c.getContext('2d');
    vgrad(ctx, w, h, [[0, '#0a1020'], [0.45, '#111a2e'], [0.72, '#141d33'], [1, '#070a12']]);

    const vpx = w * 0.52, vpy = h * 0.46;

    ctx.strokeStyle = 'rgba(120,150,200,0.20)';
    ctx.lineWidth = 2;
    for (let i = -6; i <= 6; i++) {
      ctx.beginPath(); ctx.moveTo(vpx + i * 210, vpy - 6); ctx.lineTo(vpx + i * 900, -60); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(vpx + i * 210, vpy + 6); ctx.lineTo(vpx + i * 900, h + 60); ctx.stroke();
    }
    ctx.strokeStyle = 'rgba(90,120,170,0.16)';
    for (let k = 1; k < 22; k++) {
      const t = Math.pow(k / 22, 2.1);
      const y = vpy + t * (h - vpy) * 1.02;
      ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke();
    }

    for (let i = 0; i < 5; i++) {
      const t0 = i / 5, t1 = (i + 0.72) / 5;
      const x0 = vpx + (900 - vpx) * t0, x1 = vpx + (900 - vpx) * t1;
      const yTop0 = vpy + (-60 - vpy) * t0 * 0.16, yBot0 = vpy + (h * 0.78 - vpy) * t0;
      const yTop1 = vpy + (-60 - vpy) * t1 * 0.16, yBot1 = vpy + (h * 0.78 - vpy) * t1;
      ctx.fillStyle = 'rgba(150,190,255,0.10)';
      ctx.beginPath();
      ctx.moveTo(x0, yTop0); ctx.lineTo(x1, yTop1); ctx.lineTo(x1, yBot1); ctx.lineTo(x0, yBot0);
      ctx.closePath(); ctx.fill();
      ctx.strokeStyle = 'rgba(190,215,255,0.26)'; ctx.lineWidth = 3; ctx.stroke();
    }

    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.fillStyle = radial(ctx, vpx + 300, h * 0.62, 700, 'rgba(150,195,255,0.28)', 'rgba(150,195,255,0)');
    ctx.beginPath(); ctx.ellipse(vpx + 300, h * 0.66, 760, 420, -0.28, 0, Math.PI * 2); ctx.fill();
    ctx.restore();

    const rnd = mulberry32(7);
    ctx.fillStyle = 'rgba(200,220,255,0.5)';
    for (let i = 0; i < 160; i++) {
      ctx.globalAlpha = 0.10 + rnd() * 0.35;
      ctx.beginPath(); ctx.arc(rnd() * w, rnd() * h * 0.9, 0.6 + rnd() * 1.8, 0, Math.PI * 2); ctx.fill();
    }
    ctx.globalAlpha = 1;

    vignette(ctx, w, h, 0.72);
    return { canvas: c, w, h };
  }

  /* 黄昏教室 */
  function bgRoomDusk() {
    const w = 1920, h = 1080;
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    const ctx = c.getContext('2d');
    vgrad(ctx, w, h, [[0, '#2a1a1c'], [0.3, '#5a2f28'], [0.62, '#8a4a30'], [1, '#1a0f10']]);

    const rnd = mulberry32(21);
    for (let i = 0; i < 3; i++) {
      const x = 210 + i * 520, y = 170, ww = 420, hh = 520;
      const g = ctx.createLinearGradient(x, y, x, y + hh);
      g.addColorStop(0, 'rgba(255,200,140,0.92)');
      g.addColorStop(0.55, 'rgba(232,132,86,0.86)');
      g.addColorStop(1, 'rgba(120,54,44,0.85)');
      ctx.fillStyle = g; ctx.fillRect(x, y, ww, hh);
      ctx.strokeStyle = 'rgba(38,20,20,0.9)'; ctx.lineWidth = 12;
      ctx.strokeRect(x, y, ww, hh);
      ctx.beginPath();
      ctx.moveTo(x + ww / 2, y); ctx.lineTo(x + ww / 2, y + hh);
      ctx.moveTo(x, y + hh * 0.42); ctx.lineTo(x + ww, y + hh * 0.42);
      ctx.stroke();
    }
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 3; i++) {
      const x = 210 + i * 520;
      ctx.fillStyle = radial(ctx, x + 210, h * 0.86, 480, 'rgba(255,168,96,0.30)', 'rgba(255,168,96,0)');
      ctx.beginPath(); ctx.ellipse(x + 230, h * 0.88, 360, 120, 0, 0, Math.PI * 2); ctx.fill();
    }
    ctx.restore();
    ctx.fillStyle = 'rgba(20,10,10,0.72)';
    for (let i = 0; i < 5; i++) {
      const x = 60 + i * 400 + rnd() * 30, y = 760 + rnd() * 40;
      ctx.beginPath();
      ctx.moveTo(x, y); ctx.lineTo(x + 260, y - 18); ctx.lineTo(x + 250, y + 46); ctx.lineTo(x - 10, y + 62);
      ctx.closePath(); ctx.fill();
    }
    vignette(ctx, w, h, 0.78);
    return { canvas: c, w, h };
  }

  /* 血月街道 */
  function bgStreetBlood() {
    const w = 1920, h = 1080;
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    const ctx = c.getContext('2d');
    vgrad(ctx, w, h, [[0, '#0b0308'], [0.35, '#2a0510'], [0.6, '#4a0a14'], [1, '#120207']]);

    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.fillStyle = radial(ctx, 1420, 250, 520, 'rgba(255,90,70,0.55)', 'rgba(255,60,40,0)');
    ctx.beginPath(); ctx.arc(1420, 250, 520, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
    ctx.fillStyle = '#e8604a';
    ctx.beginPath(); ctx.arc(1420, 250, 132, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = 'rgba(150,40,30,0.55)';
    ctx.beginPath(); ctx.arc(1392, 224, 30, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(1450, 288, 18, 0, Math.PI * 2); ctx.fill();

    const rnd = mulberry32(99);
    for (let i = 0; i < 16; i++) {
      const bw = 90 + rnd() * 190;
      const x = i * 128 - 40;
      const bh = 220 + rnd() * 420;
      ctx.fillStyle = '#07020a';
      ctx.fillRect(x, h * 0.72 - bh, bw, bh + 60);
      ctx.fillStyle = 'rgba(240,140,80,0.10)';
      for (let k = 0; k < 5; k++) {
        if (rnd() > 0.55) ctx.fillRect(x + 14 + (k % 2) * 34, h * 0.72 - bh + 40 + Math.floor(k / 2) * 62, 20, 26);
      }
    }
    ctx.fillStyle = 'rgba(24,6,10,0.94)';
    ctx.fillRect(0, h * 0.72, w, h);
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.fillStyle = radial(ctx, 1420, h * 0.78, 620, 'rgba(255,80,60,0.22)', 'rgba(255,80,60,0)');
    ctx.beginPath(); ctx.ellipse(1420, h * 0.8, 660, 180, 0, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
    return { canvas: c, w, h };
  }

  /* ------------------------------------------------------------------ */
  /* 立绘                                                              */
  /* ------------------------------------------------------------------ */
  const PALETTES = {
    arc: { hair: '#f6e6b4', hair2: '#c9a45e', coat: '#2f4670', coat2: '#101a30', skin: '#fadfd0', skin2: '#e6bda9', eye: '#cf2340', rim: '#ffe9a8' },
    ciel: { hair: '#2b3a5c', hair2: '#131c33', coat: '#2d2d38', coat2: '#101017', skin: '#f7ddcd', skin2: '#e2bda9', eye: '#4a79de', rim: '#9fd0ff' },
    akiha: { hair: '#1a141a', hair2: '#080609', coat: '#5c1521', coat2: '#2a0810', skin: '#f8ded1', skin2: '#e3bdaa', eye: '#d84f5a', rim: '#ff9a9a' },
  };

  /* 表情：eyeOpen 0..1、brow 眉偏移、mouth 'smile'|'flat'|'frown'|'o' */
  const EXPR = {
    smile: { eyeOpen: 0.46, brow: 2, mouth: 'smile' },
    calm: { eyeOpen: 0.82, brow: 0, mouth: 'flat' },
    angry: { eyeOpen: 0.66, brow: -8, mouth: 'frown' },
    close: { eyeOpen: 0.05, brow: 1, mouth: 'smile' },
    surprise: { eyeOpen: 1.0, brow: 6, mouth: 'o' },
  };

  function drawFigure(palKey, exprName) {
    const w = 760, h = 1500;
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    const ctx = c.getContext('2d');
    const P = PALETTES[palKey] || PALETTES.arc;
    const E = EXPR[exprName] || EXPR.calm;
    const cx = w / 2;

    const hairGrad = ctx.createLinearGradient(cx - 300, 40, cx + 300, 1250);
    hairGrad.addColorStop(0, P.hair2);
    hairGrad.addColorStop(0.32, P.hair);
    hairGrad.addColorStop(0.66, P.hair2);
    hairGrad.addColorStop(1, P.hair);

    /* ---- 1. 后发（在头之下，两侧垂到腰） ---- */
    ctx.fillStyle = hairGrad;
    ctx.beginPath();
    ctx.moveTo(cx - 140, 330);
    ctx.bezierCurveTo(cx - 216, 82, cx - 56, 34, cx, 34);
    ctx.bezierCurveTo(cx + 56, 34, cx + 216, 82, cx + 150, 330);
    ctx.bezierCurveTo(cx + 212, 640, cx + 224, 980, cx + 186, 1180);
    ctx.bezierCurveTo(cx + 110, 1214, cx - 110, 1214, cx - 186, 1180);
    ctx.bezierCurveTo(cx - 224, 980, cx - 212, 640, cx - 140, 330);
    ctx.closePath();
    ctx.fill();

    /* ---- 2. 身体（外套） ---- */
    const bodyGrad = ctx.createLinearGradient(0, 470, 0, h);
    bodyGrad.addColorStop(0, P.coat);
    bodyGrad.addColorStop(0.6, P.coat);
    bodyGrad.addColorStop(1, P.coat2);
    ctx.fillStyle = bodyGrad;
    ctx.beginPath();
    ctx.moveTo(cx - 150, 486);
    ctx.bezierCurveTo(cx - 206, 556, cx - 246, 920, cx - 258, 1240);
    ctx.lineTo(cx - 268, h);
    ctx.lineTo(cx + 268, h);
    ctx.lineTo(cx + 258, 1240);
    ctx.bezierCurveTo(cx + 246, 920, cx + 206, 556, cx + 150, 486);
    ctx.closePath();
    ctx.fill();

    /* 衣领 + 前襟 */
    ctx.strokeStyle = 'rgba(255,255,255,0.16)';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(cx - 112, 494);
    ctx.quadraticCurveTo(cx, 606, cx + 112, 494);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,0.09)';
    ctx.beginPath();
    ctx.moveTo(cx, 594); ctx.lineTo(cx, 1230);
    ctx.stroke();
    /* 肩部受光 */
    ctx.fillStyle = 'rgba(255,255,255,0.05)';
    ctx.beginPath();
    ctx.moveTo(cx - 150, 486);
    ctx.quadraticCurveTo(cx - 190, 520, cx - 214, 620);
    ctx.quadraticCurveTo(cx - 160, 560, cx - 100, 540);
    ctx.closePath(); ctx.fill();

    /* 袖子 / 手臂（暗部 + 内侧反光） */
    ctx.lineCap = 'round';
    ctx.strokeStyle = 'rgba(0,0,0,0.28)';
    ctx.lineWidth = 52;
    ctx.beginPath();
    ctx.moveTo(cx - 128, 566);
    ctx.bezierCurveTo(cx - 178, 760, cx - 172, 960, cx - 152, 1152);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(cx + 128, 566);
    ctx.bezierCurveTo(cx + 178, 760, cx + 172, 960, cx + 152, 1152);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,0.05)';
    ctx.lineWidth = 16;
    ctx.beginPath();
    ctx.moveTo(cx - 104, 580);
    ctx.bezierCurveTo(cx - 148, 770, cx - 144, 960, cx - 128, 1140);
    ctx.stroke();
    ctx.lineCap = 'butt';

    /* ---- 3. 脖子 ---- */
    ctx.fillStyle = P.skin2;
    ctx.beginPath();
    ctx.moveTo(cx - 46, 366); ctx.lineTo(cx + 46, 366);
    ctx.lineTo(cx + 56, 492); ctx.lineTo(cx - 56, 492);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = 'rgba(60,20,20,0.22)';
    ctx.beginPath(); ctx.ellipse(cx, 388, 54, 22, 0, 0, Math.PI * 2); ctx.fill();

    /* ---- 4. 头 ---- */
    const faceGrad = ctx.createLinearGradient(cx - 130, 160, cx + 130, 460);
    faceGrad.addColorStop(0, P.skin);
    faceGrad.addColorStop(1, P.skin2);
    ctx.fillStyle = faceGrad;
    ctx.beginPath();
    ctx.moveTo(cx - 130, 296);
    ctx.bezierCurveTo(cx - 130, 168, cx - 64, 120, cx, 120);
    ctx.bezierCurveTo(cx + 64, 120, cx + 130, 168, cx + 130, 296);
    ctx.bezierCurveTo(cx + 130, 400, cx + 66, 462, cx, 462);
    ctx.bezierCurveTo(cx - 66, 462, cx - 130, 400, cx - 130, 296);
    ctx.closePath(); ctx.fill();

    /* ---- 5. 刘海 ---- */
    ctx.fillStyle = hairGrad;
    ctx.beginPath();
    ctx.moveTo(cx - 134, 308);
    ctx.bezierCurveTo(cx - 150, 128, cx - 50, 72, cx, 72);
    ctx.bezierCurveTo(cx + 50, 72, cx + 150, 128, cx + 134, 308);
    ctx.bezierCurveTo(cx + 106, 244, cx + 76, 208, cx + 42, 192);
    ctx.bezierCurveTo(cx + 18, 256, cx - 24, 266, cx - 54, 222);
    ctx.bezierCurveTo(cx - 84, 266, cx - 110, 292, cx - 134, 308);
    ctx.closePath(); ctx.fill();
    /* 发丝高光 */
    ctx.strokeStyle = 'rgba(255,255,255,0.22)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(cx - 78, 150);
    ctx.bezierCurveTo(cx - 40, 108, cx + 20, 104, cx + 62, 140);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(cx - 108, 246);
    ctx.bezierCurveTo(cx - 120, 176, cx - 96, 140, cx - 62, 122);
    ctx.stroke();

    /* ---- 6. 五官 ---- */
    const eyeY = 340;
    const eyeDX = 58;
    for (const sgn of [-1, 1]) {
      const ex = cx + sgn * eyeDX;
      const open = E.eyeOpen;
      /* 眼白 */
      ctx.fillStyle = 'rgba(255,252,250,0.96)';
      ctx.beginPath();
      ctx.ellipse(ex, eyeY, 31, 23 * open + 3.5, 0, 0, Math.PI * 2);
      ctx.fill();
      /* 虹膜 */
      const irisR = 17 * Math.min(1, open + 0.2);
      ctx.fillStyle = P.eye;
      ctx.beginPath();
      ctx.ellipse(ex, eyeY + 1, irisR, irisR * 1.12, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(18,6,10,0.88)';
      ctx.beginPath();
      ctx.ellipse(ex, eyeY + 1, irisR * 0.48, irisR * 0.6, 0, 0, Math.PI * 2);
      ctx.fill();
      /* 高光 */
      ctx.fillStyle = 'rgba(255,255,255,0.94)';
      ctx.beginPath(); ctx.arc(ex - 6, eyeY - 8, 4.8, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(ex + 6, eyeY + 8, 2.1, 0, Math.PI * 2); ctx.fill();
      /* 上眼线 */
      ctx.strokeStyle = 'rgba(34,14,20,0.94)';
      ctx.lineWidth = 4.2;
      ctx.beginPath();
      ctx.moveTo(ex - 33, eyeY - 15 * open - 6);
      ctx.quadraticCurveTo(ex, eyeY - 30 * open - 14, ex + 33, eyeY - 15 * open - 6);
      ctx.stroke();
      /* 眉 */
      ctx.strokeStyle = 'rgba(58,34,28,0.78)';
      ctx.lineWidth = 3.4;
      ctx.beginPath();
      ctx.moveTo(ex - 27, eyeY - 48 + E.brow);
      ctx.quadraticCurveTo(ex, eyeY - 60 + E.brow, ex + 27, eyeY - 46 + E.brow);
      ctx.stroke();
    }

    /* 鼻 */
    ctx.strokeStyle = 'rgba(150,90,80,0.32)';
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.moveTo(cx + 3, 372); ctx.lineTo(cx - 3, 392);
    ctx.stroke();

    /* 嘴 */
    ctx.strokeStyle = 'rgba(158,72,84,0.88)';
    ctx.lineWidth = 3.4;
    ctx.beginPath();
    if (E.mouth === 'smile') {
      ctx.moveTo(cx - 21, 414); ctx.quadraticCurveTo(cx, 434, cx + 21, 414);
    } else if (E.mouth === 'frown') {
      ctx.moveTo(cx - 19, 424); ctx.quadraticCurveTo(cx, 406, cx + 19, 424);
    } else if (E.mouth === 'o') {
      ctx.ellipse(cx, 420, 9, 13, 0, 0, Math.PI * 2);
    } else {
      ctx.moveTo(cx - 16, 420); ctx.lineTo(cx + 16, 420);
    }
    ctx.stroke();

    /* ---- 7. 边缘光 ---- */
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.strokeStyle = P.rim;
    ctx.lineWidth = 5;
    ctx.globalAlpha = 0.5;
    ctx.beginPath();
    ctx.moveTo(cx + 128, 300);
    ctx.bezierCurveTo(cx + 212, 640, cx + 224, 980, cx + 186, 1180);
    ctx.stroke();
    ctx.globalAlpha = 0.34;
    ctx.beginPath();
    ctx.moveTo(cx + 124, 484);
    ctx.bezierCurveTo(cx + 238, 548, cx + 288, 900, cx + 308, 1240);
    ctx.stroke();
    ctx.restore();

    return { canvas: c, w, h };
  }

  /* ------------------------------------------------------------------ */
  /* 混合测试图                                                         */
  /* ------------------------------------------------------------------ */
  function swatchS() {
    const n = 64;
    const c = document.createElement('canvas');
    c.width = n; c.height = n;
    const ctx = c.getContext('2d');
    const img = ctx.createImageData(n, n);
    const rnd = mulberry32(0x5eed);
    const KEYS = [0, 1, 0.5, 3 / 255, 1 - 3 / 255, 1 / 255, 254 / 255, 0.25, 0.75];
    for (let y = 0; y < n; y++) {
      for (let x = 0; x < n; x++) {
        const i = (y * n + x) * 4;
        const k = y * n + x;
        const pick = (salt) => {
          const idx = (k * 7 + salt * 13) % 23;
          return idx < KEYS.length ? KEYS[idx] : rnd();
        };
        img.data[i] = Math.round(pick(1) * 255);
        img.data[i + 1] = Math.round(pick(2) * 255);
        img.data[i + 2] = Math.round(pick(3) * 255);
        img.data[i + 3] = Math.round(pick(4) * 255);
      }
    }
    ctx.putImageData(img, 0, 0);
    return { canvas: c, w: n, h: n };
  }

  function swatchD() {
    const n = 64;
    const c = document.createElement('canvas');
    c.width = n; c.height = n;
    const ctx = c.getContext('2d');
    const img = ctx.createImageData(n, n);
    const rnd = mulberry32(0xd00d);
    const KEYS = [0, 1, 0.5, 3 / 255, 1 - 3 / 255, 2 / 255, 253 / 255, 0.125, 0.875];
    for (let y = 0; y < n; y++) {
      for (let x = 0; x < n; x++) {
        const i = (y * n + x) * 4;
        const k = y * n + x;
        const pick = (salt) => {
          const idx = (k * 11 + salt * 5) % 19;
          return idx < KEYS.length ? KEYS[idx] : rnd();
        };
        img.data[i] = Math.round(pick(5) * 255);
        img.data[i + 1] = Math.round(pick(6) * 255);
        img.data[i + 2] = Math.round(pick(7) * 255);
        img.data[i + 3] = Math.round(pick(8) * 255);
      }
    }
    ctx.putImageData(img, 0, 0);
    return { canvas: c, w: n, h: n };
  }

  /* 模式墙用：既要有大片平滑区（看公式形状），也要有硬边与极限值 */
  function wallS() {
    const w = 512, h = 512;
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    const ctx = c.getContext('2d');
    const g = ctx.createLinearGradient(0, 0, w, 0);
    g.addColorStop(0, 'rgba(255,60,60,1)');
    g.addColorStop(0.33, 'rgba(60,255,120,1)');
    g.addColorStop(0.66, 'rgba(70,120,255,1)');
    g.addColorStop(1, 'rgba(255,240,240,1)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, 120, 120);
    ctx.fillStyle = '#000'; ctx.fillRect(w - 120, 0, 120, 120);
    const ag = ctx.createLinearGradient(0, h * 0.5, 0, h);
    ag.addColorStop(0, 'rgba(255,255,255,0)');
    ag.addColorStop(1, 'rgba(255,255,255,1)');
    ctx.globalCompositeOperation = 'destination-out';
    ctx.fillStyle = ag; ctx.fillRect(0, h * 0.5, w, h * 0.5);
    ctx.globalCompositeOperation = 'source-over';
    ctx.fillStyle = 'rgba(255,220,120,0.92)';
    ctx.beginPath(); ctx.arc(w * 0.5, h * 0.4, 120, 0, Math.PI * 2); ctx.fill();
    return { canvas: c, w, h };
  }

  function wallD() {
    const w = 512, h = 512;
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    const ctx = c.getContext('2d');
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, '#101018');
    g.addColorStop(0.5, '#7a7a86');
    g.addColorStop(1, '#d8d8e0');
    ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 8; i++) {
      ctx.fillStyle = i % 2 ? 'rgba(255,255,255,0.55)' : 'rgba(0,0,0,0.35)';
      ctx.fillRect(0, i * 64 + 8, w, 24);
    }
    ctx.globalAlpha = 0.5;
    for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) {
      if ((x + y) % 2) continue;
      ctx.fillStyle = '#fff'; ctx.fillRect(x * 64, y * 64, 64, 64);
    }
    ctx.globalAlpha = 1;
    return { canvas: c, w, h };
  }

  /* ------------------------------------------------------------------ */
  /* 特效占位：花瓣 / 月亮（真实版从 asset/fx/ 加载后覆盖） */
  function petalsPlaceholder() {
    const w = 1200, h = 1600;
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    const ctx = c.getContext('2d');
    const rnd = mulberry32(11);
    for (let i = 0; i < 46; i++) {
      const x = rnd() * w, y = rnd() * h, r = 8 + rnd() * 18;
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(rnd() * Math.PI);
      const g = ctx.createRadialGradient(0, 0, 0, 0, 0, r);
      g.addColorStop(0, 'rgba(220,245,255,0.9)');
      g.addColorStop(1, 'rgba(140,200,240,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.ellipse(0, 0, r, r * 0.62, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
    return { canvas: c, w, h };
  }

  function moonPlaceholder() {
    const w = 1200, h = 1076;
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    const ctx = c.getContext('2d');
    const g = ctx.createRadialGradient(w / 2, h / 2, 40, w / 2, h / 2, w / 2);
    g.addColorStop(0, 'rgba(255,255,250,1)');
    g.addColorStop(0.72, 'rgba(240,240,225,0.95)');
    g.addColorStop(1, 'rgba(200,210,255,0)');
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(w / 2, h / 2, w / 2, 0, Math.PI * 2); ctx.fill();
    return { canvas: c, w, h };
  }

  /* ------------------------------------------------------------------ */
  const DEFS = {
    /* 背景（真实版 → asset/bg/*.webp） */
    bg_street: { make: bgCorridorNight, kind: 'bg', label: '白日十字路口' },
    bg_alley: { make: bgCorridorNight, kind: 'bg', label: '夜晚小巷' },
    bg_classroom: { make: bgRoomDusk, kind: 'bg', label: '教室窗边' },
    bg_mansion: { make: bgStreetBlood, kind: 'bg', label: '远野宅邸' },
    bg_bedroom: { make: bgRoomDusk, kind: 'bg', label: '卧室' },
    bg_cafe: { make: bgRoomDusk, kind: 'bg', label: '咖啡厅' },
    /* 旧 key 保留给程序化模式 */
    bg_corridor: { make: bgCorridorNight, kind: 'bg', label: '夜校舍走廊（占位）' },
    bg_room: { make: bgRoomDusk, kind: 'bg', label: '黄昏教室（占位）' },
    bg_blood: { make: bgStreetBlood, kind: 'bg', label: '血月街道（占位）' },
    /* 立绘（真实版 → asset/chara/*.webp） */
    arc_white: { make: () => drawFigure('arc', 'smile'), kind: 'char', label: '爱尔奎特·白毛衣' },
    arc_dress: { make: () => drawFigure('arc', 'calm'), kind: 'char', label: '爱尔奎特·白裙' },
    akiha: { make: () => drawFigure('akiha', 'calm'), kind: 'char', label: '秋叶' },
    ciel: { make: () => drawFigure('ciel', 'calm'), kind: 'char', label: '希耶尔' },
    shiki: { make: () => drawFigure('arc', 'calm'), kind: 'char', label: '志贵' },
    vlov: { make: () => drawFigure('ciel', 'angry'), kind: 'char', label: '弗洛夫' },
    noel: { make: () => drawFigure('akiha', 'calm'), kind: 'char', label: '诺艾尔' },
    /* 单元测试立绘（程序化，不替换） */
    arc_smile: { make: () => drawFigure('arc', 'smile'), kind: 'char', label: '程序化·微笑' },
    arc_calm: { make: () => drawFigure('arc', 'calm'), kind: 'char', label: '程序化·平静' },
    arc_angry: { make: () => drawFigure('arc', 'angry'), kind: 'char', label: '程序化·愤怒' },
    ciel_surprise: { make: () => drawFigure('ciel', 'surprise'), kind: 'char', label: '程序化·惊讶' },
    akiha_close: { make: () => drawFigure('akiha', 'close'), kind: 'char', label: '程序化·闭眼' },
    /* 特效（真实版 → asset/fx/*.webp） */
    fx_petals: { make: petalsPlaceholder, kind: 'fx', label: '花瓣' },
    fx_moon: { make: moonPlaceholder, kind: 'fx', label: '月亮' },
    /* 测试图 */
    wall_s: { make: wallS, kind: 'test', label: 'S 测试图' },
    wall_d: { make: wallD, kind: 'test', label: 'D 测试图' },
    selftest_s: { make: swatchS, kind: 'test', label: '自检 S' },
    selftest_d: { make: swatchD, kind: 'test', label: '自检 D' },
  };

  /* 真实素材清单（v2 规范集：全部按 CatalogEntry Name0+Name1 拼合，零死线零模糊零黑边） */
  const REAL = {
    bg_train: '../asset/bg/train_morning.webp',
    bg_train_sun: '../asset/bg/train_sunlight.webp',
    bg_park_night: '../asset/bg/park_night.webp',
    bg_alley: '../asset/bg/alley_night.webp',
    bg_hotel: '../asset/bg/hotel_suite.webp',
    bg_classroom: '../asset/bg/classroom.webp',
    bg_mansion: '../asset/bg/mansion.webp',
    bg_mansion_blood: '../asset/bg/mansion_blood.webp',
    bg_street: '../asset/bg/street_day.webp',
    arc_white: '../asset/chara/arc_white.webp',
    arc_gentle: '../asset/chara/arc_gentle.webp',
    arc_coat: '../asset/chara/arc_coat.webp',
    arc_dress: '../asset/chara/arc_coat.webp',     // 兼容旧 key，指向真实白风衣立绘（已移除死线版）
    ciel: '../asset/chara/ciel.webp',
    ciel_blush: '../asset/chara/ciel_blush.webp',
    ciel_hurry: '../asset/chara/ciel_hurry.webp',
    ciel_relief: '../asset/chara/ciel_relief.webp',
    ciel_turn: '../asset/chara/ciel_turn.webp',
    ciel_laugh: '../asset/chara/ciel_laugh.webp',
    ciel_surprise: '../asset/chara/ciel_surprise.webp',
    ciel_smile: '../asset/chara/ciel_smile.webp',
    akiha: '../asset/chara/akiha.webp',
    akiha_closed: '../asset/chara/akiha_closed.webp',
    hisui: '../asset/chara/hisui.webp',
    kohaku: '../asset/chara/kohaku.webp',
    noel: '../asset/chara/noel.webp',
    shiki: '../asset/chara/shiki.webp',
    vlov: '../asset/chara/vlov.webp',
  };

  // 调试样例的实图加载失败时，复用同类程序化图。原作纹理优先从 overrides 读取。
  const sampleFallbacks = {
    bg_train: 'bg_room', bg_train_sun: 'bg_room', bg_park_night: 'bg_alley',
    bg_hotel: 'bg_room', bg_mansion_blood: 'bg_blood',
    arc_gentle: 'arc_smile', arc_coat: 'arc_dress', akiha_closed: 'akiha_close',
    ciel_blush: 'ciel', ciel_hurry: 'ciel_surprise', ciel_relief: 'ciel',
    ciel_turn: 'ciel', ciel_laugh: 'ciel', ciel_smile: 'ciel',
    hisui: 'ciel', kohaku: 'akiha',
  };
  const cache = new Map();
  const overrides = new Map();

  /* file:// 下 <img> 会把 canvas 标成 tainted，texImage2D 会抛 SecurityError。
     加载时就测一次，tainted 的直接不登记 → 自动回退程序化素材。 */
  function isTainted(img) {
    try {
      const c = document.createElement('canvas');
      c.width = 1; c.height = 1;
      const g = c.getContext('2d');
      g.drawImage(img, 0, 0, 1, 1);
      g.getImageData(0, 0, 1, 1);
      return false;
    } catch (e) {
      return true;
    }
  }

  GAL.assets = {
    STAGE_W, STAGE_H, DEFS, REAL,
    keys() { return Object.keys(DEFS); },
    realKeys() { return Object.keys(REAL); },
    get(key) {
      if (overrides.has(key)) return overrides.get(key);
      const sample = sampleFallbacks[key] || key;
      if (cache.has(sample)) return cache.get(sample);
      const def = DEFS[sample];
      if (!def) throw new Error('unknown asset: ' + key);
      const rec = Object.assign({ kind: def.kind, label: def.label }, def.make());
      cache.set(sample, rec);
      return rec;
    },
    override(key, rec) { overrides.set(key, rec); },
    release(key) { overrides.delete(key); },
    isReal(key) { return overrides.has(key); },
    /**
     * 加载 asset/ 下的真实图片。失败/被 taint 的 key 不登记，get() 自动回退占位。
     * @returns {Promise<{ok:number,total:number,blocked:boolean,failed:string[]}>}
     */
    async loadReal(onProgress) {
      const keys = Object.keys(REAL);
      const state = { ok: 0, total: keys.length, blocked: false, failed: [] };
      let done = 0;
      const loadOne = (key) => new Promise((resolve) => {
        const img = new Image();
        img.decoding = 'async';
        img.onload = () => {
          if (isTainted(img)) {
            state.blocked = true;
          } else {
            overrides.set(key, {
              canvas: img, w: img.naturalWidth, h: img.naturalHeight, kind: 'real', label: key,
            });
            state.ok++;
          }
          done++;
          if (onProgress) onProgress(done, keys.length, key);
          resolve();
        };
        img.onerror = () => {
          state.failed.push(key);
          done++;
          if (onProgress) onProgress(done, keys.length, key);
          resolve();
        };
        img.src = REAL[key];
      });
      await Promise.all(keys.map(loadOne));
      return state;
    },
  };
})(window.GAL);
