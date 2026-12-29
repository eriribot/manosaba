'use strict';
/* =====================================================================
 * util.js — 方案 2「零依赖 WebGL2 合成器」基础层
 *  - 向量/插值数学（供 24 个混合模式的 JS 参考实现使用）
 *  - exportMrt0：原版 PS4 的 MRT0 颜色导出模拟（NaN→0、clamp、fp16 RTZ）
 *  - 确定性伪随机（自检图案、程序化素材）
 * 无任何外部依赖；file:// 直开可用。
 * ===================================================================== */
window.GAL = window.GAL || {};
(function (GAL) {
  /* ---------- 标量 ---------- */
  const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
  const clamp01 = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);
  const lerp = (a, b, t) => a + (b - a) * t;
  const smoothstep = (t) => { t = clamp01(t); return t * t * (3 - 2 * t); };

  /* ---------- 缓动（对应原版 Easing.cs 的常用几种） ---------- */
  const ease = {
    linear: (t) => t,
    inOut: (t) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2),
    out: (t) => 1 - (1 - t) * (1 - t),
    in: (t) => t * t,
    outBack: (t) => { const c = 1.70158; return 1 + (c + 1) * Math.pow(t - 1, 3) + c * Math.pow(t - 1, 2); },
    outElastic: (t) => {
      const c = (2 * Math.PI) / 3;
      return t === 0 ? 0 : t === 1 ? 1 : Math.pow(2, -10 * t) * Math.sin((t * 10 - 0.75) * c) + 1;
    },
  };

  /* ---------- 3 元向量（RGB）---------- */
  const v = (x, y, z) => [x, y, z];
  const vadd = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
  const vsub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  const vmul = (a, b) => [a[0] * b[0], a[1] * b[1], a[2] * b[2]];
  const vsc = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
  const vmin = (a, b) => [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.min(a[2], b[2])];
  const vmax = (a, b) => [Math.max(a[0], b[0]), Math.max(a[1], b[1]), Math.max(a[2], b[2])];
  const vabs = (a) => [Math.abs(a[0]), Math.abs(a[1]), Math.abs(a[2])];
  const vmin1 = (a) => vmin(a, [1, 1, 1]);
  const vmax0 = (a) => vmax(a, [0, 0, 0]);
  const vfloor = (a) => [Math.floor(a[0]), Math.floor(a[1]), Math.floor(a[2])];
  const vmap = (a, f) => [f(a[0]), f(a[1]), f(a[2])];
  const vsplat = (x) => [x, x, x];
  const vgt = (a, b) => [a[0] > b[0], a[1] > b[1], a[2] > b[2]];
  const vge = (a, b) => [a[0] >= b[0], a[1] >= b[1], a[2] >= b[2]];
  const vlt = (a, b) => [a[0] < b[0], a[1] < b[1], a[2] < b[2]];
  const vle = (a, b) => [a[0] <= b[0], a[1] <= b[1], a[2] <= b[2]];
  const vsel = (c, ifTrue, ifFalse) => [
    c[0] ? ifTrue[0] : ifFalse[0],
    c[1] ? ifTrue[1] : ifFalse[1],
    c[2] ? ifTrue[2] : ifFalse[2],
  ];
  const vdivc = (k, a) => [k / a[0], k / a[1], k / a[2]];

  /* ---------- 原版 MRT0 导出（compositing.md §2.6） ----------
   * NaN → 0、clamp 到 [0,1]、再按 IEEE binary16 向零舍入
   * （GCN: v_cvt_pkrtz_f16_f32 + exp mrt0 compr）。
   * 显式实现，使结果不依赖驱动把 float32 写进 RGBA8 的方式。
   * ------------------------------------------------------------------ */
  const _f32 = new Float32Array(1);
  const _u32 = new Uint32Array(_f32.buffer);

  function exportMrt0Channel(x) {
    if (!Number.isFinite(x)) x = 0;          // NaN / ±inf → 0（GLSL: clamp(mix(x,0,isNan))）
    x = clamp01(x);
    if (x < 6.103515625e-05) {               // 低于 2^-14：走 fp16 次正规数，步长 2^-24，RTZ
      return Math.floor(x * 16777216) / 16777216;
    }
    _f32[0] = x;
    _u32[0] &= 0xffffe000;                   // 砍掉 23 位尾数中的低 13 位 = fp16 精度截断
    return _f32[0];
  }
  const exportMrt0 = (c3, a) => [exportMrt0Channel(c3[0]), exportMrt0Channel(c3[1]), exportMrt0Channel(c3[2]), exportMrt0Channel(a)];

  /* UNORM8 写入：GL 规范是 round(v*255) */
  const quant8 = (x) => clamp(Math.round(clamp01(x) * 255), 0, 255);

  /* ---------- 确定性伪随机 ---------- */
  function mulberry32(seed) {
    let a = seed >>> 0;
    return function () {
      a = (a + 0x6d2b79f5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  /* ---------- DOM ---------- */
  const $ = (sel, root) => (root || document).querySelector(sel);
  const $$ = (sel, root) => Array.from((root || document).querySelectorAll(sel));
  function el(tag, attrs, children) {
    const n = document.createElement(tag);
    if (attrs) for (const k in attrs) {
      if (k === 'class') n.className = attrs[k];
      else if (k === 'text') n.textContent = attrs[k];
      else if (k.startsWith('on')) n.addEventListener(k.slice(2), attrs[k]);
      else n.setAttribute(k, attrs[k]);
    }
    if (children) (Array.isArray(children) ? children : [children]).forEach((c) => n.appendChild(typeof c === 'string' ? document.createTextNode(c) : c));
    return n;
  }

  const fmt = (x, d) => (Number.isFinite(x) ? x.toFixed(d === undefined ? 2 : d) : String(x));

  GAL.util = {
    clamp, clamp01, lerp, smoothstep, ease,
    v, vadd, vsub, vmul, vsc, vmin, vmax, vabs, vmin1, vmax0, vfloor, vmap, vsplat,
    vgt, vge, vlt, vle, vsel, vdivc,
    exportMrt0, exportMrt0Channel, quant8,
    mulberry32, $, $$, el, fmt,
  };
})(window.GAL);
