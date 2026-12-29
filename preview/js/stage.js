'use strict';
/* =====================================================================
 * stage.js — 槽位机（Stage Slot Machine）+ 合成管线
 *
 * 对应关系（本工程逆向证据）：
 *   slot 0..39               原版 STCH/STCC 的图层槽
 *   BlendStates.cs 14 项      硬件混合 → 快路径
 *   CompositorShaders 24 PS   24 个合成模式 → 慢路径（读 dst_texture）
 *   QuadFx(haze/mask/blur)    每层可挂
 *   StageRuntime.ToScissor    Crop / r.mask 分镜窗 → gl.scissor（屏幕像素空间）
 *   StecKernel + StecTables   STEC 调色（81 模式 LUT，逐层在取样前还原）
 *   Grade / Transition        STEC 后处理 / FADS 转场
 *
 * 两条合成路径：
 *   快（hw）：quad + 硬件 blend，只着色覆盖像素，无 readback。
 *   准（ps）：全屏 pass，逐像素用逆仿射求槽位局部 uv；未覆盖像素透传 backdrop。
 *             等价于原版「每层读渲染目标再写回」，24 个非线性公式全靠它。
 * ===================================================================== */
window.GAL = window.GAL || {};
(function (GAL) {
  const BLEND = GAL.blend;
  const { fullscreenVerts, quadVerts } = GAL.gfx;

  /* ------------------------------------------------------------------ */
  /* STEC 调色 —— StecKernel.Apply 的 GLSL 等价                          */
  /*   u_g1 = (numFlags, brightness(FxA), contrast(FxB), enabled)         */
  /*   u_g2 = (baseMode, weightBlue, weightRed, mode)                     */
  /*   u_lut = R8 纹理 256×243，行 = (mode-1)*3 + 通道(0=B,1=G,2=R)        */
  /* ------------------------------------------------------------------ */
  const GRADE_GLSL = `
uniform sampler2D u_lut;
uniform vec4 u_g1;
uniform vec4 u_g2;
uniform vec3 u_tint;
uniform vec4 u_luma;
uniform float u_sourcePremul;
float stecLut(int row, int v)
{
    return texelFetch(u_lut, ivec2(clamp(v, 0, 255), row), 0).r;
}
vec3 stecGrade(vec3 c)
{
    if (u_g1.w < 0.5) return c;
    int flags = int(u_g1.x + 0.5);
    int sub = flags & 255;
    int base = flags & -256;
    int mode = int(u_g2.w + 0.5);
    if (base == 0 && !(sub == 1 || sub == 16 || sub == 17)) return c;
    if (base == 256 || base == 512)
    {
        int row = (mode - 1) * 3;
        if (base == 256)
        {
            c = vec3(stecLut(row + 2, int(c.r * 255.0 + 0.5)),
                     stecLut(row + 1, int(c.g * 255.0 + 0.5)),
                     stecLut(row,     int(c.b * 255.0 + 0.5)));
        }
        else
        {
            float idx = (c.b * 255.0 * u_g2.y + c.g * 255.0 * 548.0 + c.r * 255.0 * u_g2.z + u_luma.x) / u_luma.y;
            int i2 = clamp(int(idx + 0.5), 0, 255);
            c = vec3(stecLut(row + 2, i2), stecLut(row + 1, i2), stecLut(row, i2));
        }
    }
    else if (base == 1024)
    {
        c = u_tint;
    }
    if ((sub & 16) != 0)
    {
        c = clamp((c * 255.0 + u_g1.y) / 255.0, 0.0, 1.0);
    }
    if ((sub & 1) != 0)
    {
        vec3 ci = floor(c * 255.0 + 0.5);
        float k = u_g1.z;
        vec3 r;
        if (k > 0.5)
        {
            vec3 lo = step(vec3(k), ci);
            vec3 hi = step(vec3(255.0 - k), ci);
            vec3 mid = clamp(255.0 * (ci - k) / max(1.0, 255.0 - 2.0 * k), 0.0, 255.0);
            r = lo * mix(mid, vec3(255.0), hi);
        }
        else if (k < -0.5)
        {
            r = ci * (255.0 + 2.0 * k) / 255.0 - k;
        }
        else
        {
            r = ci;
        }
        c = clamp(r / 255.0, 0.0, 1.0);
    }
    return c;
}
vec4 gradeSample(vec4 s)
{
    if (u_g1.w < 0.5) return s;
    if (u_sourcePremul < 0.5) return vec4(stecGrade(s.rgb), s.a);
    vec3 straight = s.a > 0.0005 ? clamp(s.rgb / s.a, 0.0, 1.0) : vec3(0.0);
    return vec4(stecGrade(straight) * s.a, s.a);
}
`;

  /* 预乘绘制：quad 快路径与 blit 共用（含每槽独立环境光染色 u_color.rgb、unpremul STEC 调色与屏幕遮罩 u_mask） */
  const COPY_SRC = `#version 300 es
precision highp float;
uniform sampler2D u_tex;
uniform sampler2D u_mask;
uniform vec4 u_color;
uniform vec4 u_fx;
uniform float u_straightOutput;
in vec2 v_uv;
out vec4 o_color;
` + GRADE_GLSL + BLEND.HAZE_GLSL + `
void main()
{
    vec4 t = gradeSample(texture(u_tex, hazeUv(v_uv)));
    float ma = (u_fx.y > 0.5) ? texelFetch(u_mask, ivec2(gl_FragCoord.xy), 0).a : 1.0;
    float ca = u_color.a * ma;
    o_color = vec4(t.rgb * u_color.rgb * (u_straightOutput > 0.5 ? 1.0 : ca), t.a * ca);
}
`;

  // Sample the border sheet as nine slices in the original 1920 × 1080 frame.
  const WINDOW_MASK_SRC = `#version 300 es
precision highp float;
uniform sampler2D u_tex;
uniform vec4 u_bounds, u_edges, u_tile;
in vec2 v_uv;
out vec4 o_color;
void main() {
    vec2 p = vec2(v_uv.x * 1920.0, (1.0 - v_uv.y) * 1080.0);
    vec2 nearEdge = p - u_bounds.xy, farEdge = u_bounds.zw - p;
    vec2 uv = vec2(0.5);
    if (u_edges.x > 0.0 && nearEdge.x < u_edges.x) uv.x = 0.5 * nearEdge.x / u_edges.x;
    else if (u_edges.z > 0.0 && farEdge.x < u_edges.z) uv.x = 1.0 - 0.5 * farEdge.x / u_edges.z;
    if (u_edges.y > 0.0 && nearEdge.y < u_edges.y) uv.y = 0.5 * nearEdge.y / u_edges.y;
    else if (u_edges.w > 0.0 && farEdge.y < u_edges.w) uv.y = 1.0 - 0.5 * farEdge.y / u_edges.w;
    vec2 atlas = vec2(textureSize(u_tex, 0));
    vec2 texel = u_tile.xy + clamp(uv * u_tile.zw, vec2(0.5), u_tile.zw - 0.5);
    float a = texture(u_tex, vec2(texel.x / atlas.x, 1.0 - texel.y / atlas.y)).a;
    o_color = vec4(1.0, 1.0, 1.0, a);
}`;

  /* 全屏 over：慢路径下的普通层（等价 MODE 8 的视觉语义，且正确处理贴图 alpha） */
  const OVER_SRC = `#version 300 es
precision highp float;
uniform sampler2D u_tex;
uniform sampler2D u_backdrop;
uniform sampler2D u_mask;
uniform vec4 u_color;
uniform vec4 u_fx;
uniform vec4 u_blur;
uniform mat3 u_uvmat;
uniform vec2 u_viewport;
uniform float u_fullscreen;
in vec2 v_uv;
out vec4 o_color;
` + GRADE_GLSL + `
vec2 baseUv()
{
    if (u_fullscreen > 0.5)
    {
        vec2 px = vec2(gl_FragCoord.x, u_viewport.y - gl_FragCoord.y);
        return (u_uvmat * vec3(px, 1.0)).xy;
    }
    return v_uv;
}
${BLEND.HAZE_GLSL}
vec4 blurTaps(vec2 uv)
{
    float sigma = max(u_blur.z, 0.01);
    int n = max(1, int(u_blur.w + 0.5));
    vec4 acc = texture(u_tex, uv);
    float sum = 1.0;
    float d = 0.70710678;
    for (int k = 1; k <= 12; k++)
    {
        if (k > n) break;
        float x = float(k) * 1.35;
        float w = exp(-x * x / (2.0 * sigma * sigma));
        vec2 ox = vec2(u_blur.x * x, 0.0);
        vec2 oy = vec2(0.0, u_blur.y * x);
        vec2 od1 = vec2(u_blur.x * x * d, u_blur.y * x * d);
        vec2 od2 = vec2(u_blur.x * x * d, -u_blur.y * x * d);
        acc += (texture(u_tex, uv + ox) + texture(u_tex, uv - ox) +
                texture(u_tex, uv + oy) + texture(u_tex, uv - oy)) * w;
        acc += (texture(u_tex, uv + od1) + texture(u_tex, uv - od1) +
                texture(u_tex, uv + od2) + texture(u_tex, uv - od2)) * (w * 0.75);
        sum += 7.0 * w;
    }
    return acc / sum;
}
void main()
{
    vec4 D = texelFetch(u_backdrop, ivec2(gl_FragCoord.xy), 0);
    vec2 uv = hazeUv(baseUv());
    if (u_fullscreen > 0.5 &&
        (any(lessThan(uv, vec2(0.0))) || any(greaterThan(uv, vec2(1.0)))))
    {
        o_color = D;
        return;
    }
    float ma = (u_fx.y > 0.5) ? texelFetch(u_mask, ivec2(gl_FragCoord.xy), 0).a : 1.0;
    if (ma <= 0.0005) { o_color = D; return; }
    vec4 S = gradeSample(u_fx.z > 0.5 ? blurTaps(uv) : texture(u_tex, uv));
    float ca = u_color.a * ma;
    vec3 src = S.rgb * u_color.rgb * ca;
    float sa = S.a * ca;
    o_color = vec4(src + D.rgb * (1.0 - sa), sa + D.a * (1.0 - sa));
}
`;

  const GRADE_SRC = `#version 300 es
precision highp float;
uniform sampler2D u_tex;
uniform vec4 u_gA;   // (sepiaBlend, cb, cr, saturation)
uniform vec4 u_gB;   // (flash, tintR, tintG, tintB)
uniform vec4 u_gC;   // (contrast, brightness, vignette, _)
in vec2 v_uv;
out vec4 o_color;

vec3 rgb2ycbcr(vec3 c)
{
    float y  = dot(c, vec3(0.299, 0.587, 0.114));
    float cb = dot(c, vec3(-0.168736, -0.331264, 0.5)) + 0.5;
    float cr = dot(c, vec3(0.5, -0.418688, -0.081312)) + 0.5;
    return vec3(y, cb, cr);
}
vec3 ycbcr2rgb(vec3 c)
{
    float y = c.x, cb = c.y - 0.5, cr = c.z - 0.5;
    return vec3(y + 1.402 * cr,
                y - 0.344136 * cb - 0.714136 * cr,
                y + 1.772 * cb);
}
void main()
{
    vec4 t = texture(u_tex, v_uv);
    vec3 c = t.rgb;
    float lum = dot(c, vec3(0.299, 0.587, 0.114));
    c = mix(vec3(lum), c, u_gA.w);
    if (u_gA.x > 0.0001)
    {
        vec3 ycc = rgb2ycbcr(c);
        c = mix(c, ycbcr2rgb(vec3(ycc.x, u_gA.y, u_gA.z)), u_gA.x);
    }
    c *= u_gB.yzw;
    c = (c - 0.5) * u_gC.x + 0.5 + u_gC.y;
    c = mix(c, vec3(1.0), u_gB.x);
    if (u_gC.z > 0.0001)
    {
        float d = distance(v_uv, vec2(0.5)) * 1.4142;
        c *= mix(1.0, smoothstep(1.05, 0.25, d), u_gC.z);
    }
    o_color = vec4(clamp(c, 0.0, 1.0), t.a);
}
`;

  const TRANSITION_SRC = `#version 300 es
precision highp float;
uniform sampler2D u_tex;
uniform sampler2D u_backdrop;
uniform vec4 u_params;   // (type, progress, soft, ruleMask?)
uniform vec2 u_viewport;
uniform sampler2D u_mask; // _FADS(2, ms, rule) 的 allpac3 规则遮罩
in vec2 v_uv;
out vec4 o_color;

float hash12(vec2 p)
{
    vec3 p3 = fract(vec3(p.xyx) * 0.1031);
    p3 += dot(p3, p3.yzx + 33.33);
    return fract((p3.x + p3.y) * p3.z);
}
void main()
{
    vec4 a = texture(u_backdrop, v_uv);
    vec4 b = texture(u_tex, v_uv);
    float t = clamp(u_params.y, 0.0, 1.0);
    float soft = max(u_params.z, 0.0005);
    int type = int(u_params.x + 0.5);
    float f;
    if (type == 0)
    {
        f = t;
    }
    else if (type == 1)
    {
        float d = distance(v_uv, vec2(0.5)) * 1.4142;
        f = smoothstep(t * 1.4142 + soft, t * 1.4142 - soft, d);
    }
    else if (u_params.w > 0.5)
    {
        // 规则遮罩擦除：遮罩灰度决定每个像素的转场相位
        float m = texture(u_mask, v_uv).r * 1.2;
        f = smoothstep(m - soft, m + soft, t);
    }
    else if (type == 2)
    {
        float n = hash12(floor(v_uv * u_viewport * 0.5));
        f = smoothstep(n - soft, n + soft, t);
    }
    else
    {
        float flash = clamp(1.0 - abs(t - 0.5) * 2.0, 0.0, 1.0);
        a = mix(a, vec4(1.0, 1.0, 1.0, a.a), flash);
        f = t;
    }
    o_color = mix(a, b, f);
}
`;

  const ANCHOR = {
    LT: [0, 0], CT: [0.5, 0], RT: [1, 0],
    LC: [0, 0.5], CC: [0.5, 0.5], RC: [1, 0.5],
    LB: [0, 1], CB: [0.5, 1], RB: [1, 1],
  };

  // DrawEffect.Decode / BlendStates. Script effect words select both a pixel
  // shader and the fixed-function blend applied to its result.
  const scriptStates = {
    1: { color: ['SRC_ALPHA', 'ONE_MINUS_SRC_ALPHA'], alpha: ['SRC_ALPHA', 'ONE_MINUS_SRC_ALPHA'] },
    2: { color: ['SRC_ALPHA', 'ONE'], alpha: ['SRC_ALPHA', 'ONE'] },
    4: { color: ['ZERO', 'ONE'], alpha: ['ONE', 'ZERO'] },
    5: { color: ['ZERO', 'ONE'], alpha: ['ONE', 'ONE'], alphaEq: 'MIN' },
    6: { color: ['DST_ALPHA', 'ONE_MINUS_DST_ALPHA'], alpha: ['ZERO', 'ONE'] },
    7: { color: ['DST_ALPHA', 'ONE'], alpha: ['ZERO', 'ONE'] },
    9: { color: ['ONE_MINUS_DST_COLOR', 'ZERO'], alpha: ['ZERO', 'ONE'] },
    10: { color: ['ZERO', 'ONE'], alpha: ['ZERO', 'ZERO'] },
    11: { color: ['ZERO', 'ONE'], alpha: ['ONE', 'ONE'], alphaEq: 'MAX' },
    13: { color: ['DST_ALPHA', 'ONE_MINUS_DST_ALPHA'], alpha: ['SRC_ALPHA', 'ONE_MINUS_SRC_ALPHA'] }
  };
  const tailStates = [2, 7, 1, 10, 11, 5, 4, 9, 1, 1, 1, 2, 1, 13, 1, 1];
  function scriptEffect(word) {
    const e = (word & 255) < 68 ? word & 255 : 0;
    let mode = e <= 25 ? e : e <= 51 ? e - 26 : 0;
    if (mode === 3) mode = 0;
    let state = e >= 52 ? tailStates[e - 52] : (e === 26 || e === 29 ? 6 : 1);
    if ((word & 256) && e <= 43 && ((11108933076640n >> BigInt(e)) & 1n)) state = 0;
    return { mode, hw: scriptStates[state], strength: e >= 27 && e <= 51 && e !== 29 ? 1 : 0,
      p2: !state && [5, 7, 9, 10].includes(mode) ? 0 : 1 };
  }

  // Each channel takes the translated capture, falling back to the unshifted
  // capture outside the translated quad. Its scene alpha survives both copies.
  // Mode 22 overlays the sum of the three tinted targets onto the original.
  const GHOST_SRC = `#version 300 es
precision highp float;
uniform sampler2D u_tex;
uniform vec4 u_ghost; // XY = translation in UV, Z = channel gain, W = fade alpha
in vec2 v_uv;
out vec4 o_color;
vec4 shifted(vec2 delta, vec4 base) {
    vec2 p = v_uv - delta;
    return any(lessThan(p, vec2(0.0))) || any(greaterThanEqual(p, vec2(1.0))) ? base : texture(u_tex, p);
}
void main() {
    vec4 base = texture(u_tex, v_uv);
    vec4 red = shifted(u_ghost.xy, base);
    vec4 green = shifted(-u_ghost.xy, base);
    vec4 blue = shifted(-2.0 * u_ghost.xy, base);
    vec3 channels = round(vec3(red.r, green.g, blue.b) * u_ghost.z * 255.0) / 255.0 * u_ghost.z;
    // The first channel replaces the target. The next two use SRC_ALPHA, ONE
    // for both color and alpha, including over a partly transparent night sky.
    vec3 sum = round(channels * vec3(1.0, green.a, blue.a) * 255.0) / 255.0;
    float capturedAlpha = min(1.0, red.a + green.a * green.a + blue.a * blue.a);
    float alpha = capturedAlpha * u_ghost.w;
    vec3 overlay = mix(2.0 * base.rgb * sum, 1.0 - 2.0 * (1.0 - base.rgb) * (1.0 - sum),
                       greaterThanEqual(base.rgb, vec3(0.5)));
    o_color = mix(base, vec4(overlay, alpha), alpha);
}`;

  function hazeUniforms(h) {
    return h ? {u_hazeA: [h.amp, h.waves, h.phase, h.voff],
      u_hazeB: [h.amp2 || 0, h.waves2 || 0, h.phase2 || 0, h.vscale || 0]} : {};
  }

  function makeSlot(id) {
    return {
      id, visible: false, key: null,
      x: 0, y: 0, sx: 1, sy: 1, rot: 0, anchor: 'LT',
      alpha: 1, z: 100,
      blend: 'normal',    // 'normal' | 'add' | 1..25
      rgb: [1, 1, 1],
      blur: 0, haze: null,
      strength: 1, p2: 0,
      uv: null,           // 仅保留给「整图窗口」用；Crop 一律走 scissor
      quad: null,         // 可选精确四角 { TL, TR, BL, BR }（1920×1080 帧像素，完整保留旋转/水平翻转/父级仿射）
      scissor: null,      // [x, y, w, h] 1920×1080 帧像素（StageRuntime.ToScissor）
      maskParent: false,  // 是否为其他子槽的遮罩母槽（alpha > 0 时构建 rtMask 剪影）
      maskBy: -1,         // 若 >= 0，受指定母槽遮罩（若母槽构建了 rtMask 则叠加剪影）
      grade: null,        // { mode, brightness, contrast, rgb }
    };
  }

  class Stage {
    constructor(gfx, opts) {
      opts = opts || {};
      this.gfx = gfx;
      this.stageW = opts.stageW || 3840;
      this.stageH = opts.stageH || 2160;
      this.rtW = opts.rtW || 960;
      this.rtH = opts.rtH || 540;
      this.slots = new Map();
      this.useHwPath = opts.useHwPath !== false;
      this.grade = { sepia: 0, cb: 0.5, cr: 0.5, sat: 1, flash: 0, tint: [1, 1, 1], contrast: 1, brightness: 0, vignette: 0.25 };
      this.stats = { layers: 0, fullPass: 0, hwPass: 0, scissor: 0 };
      this.liveSlotCount = 0;
      this.stec = null;       // { flags, weightBlue, weightRed, lumaOffset, lumaDivisor }
      this.gradeTex = null;   // R8 256×243
      this._buildPrograms();
      this._buildTargets();
    }

    _buildPrograms() {
      const g = this.gfx;
      this.copyProg = g.program('copy', () => ({ vert: BLEND.VERTEX_SRC, frag: COPY_SRC }));
      this.overProg = g.program('over', () => ({ vert: BLEND.VERTEX_SRC, frag: OVER_SRC }));
      this.gradeProg = g.program('grade', () => ({ vert: BLEND.VERTEX_SRC, frag: GRADE_SRC }));
      this.transProg = g.program('trans', () => ({ vert: BLEND.VERTEX_SRC, frag: TRANSITION_SRC }));
      this.windowProg = g.program('window-mask', () => ({ vert: BLEND.VERTEX_SRC, frag: WINDOW_MASK_SRC }));
    }

    _buildTargets() {
      const g = this.gfx;
      [this.rtA, this.rtB, this.rtC, this.rtMask, this.rtWindow].forEach((rt) => { if (rt) rt.dispose(); });
      this.rtA = g.target(this.rtW, this.rtH);
      this.rtB = g.target(this.rtW, this.rtH);
      this.rtC = g.target(this.rtW, this.rtH);
      this.rtMask = g.target(this.rtW, this.rtH);
      this.rtWindow = null;
      this.finalRT = this.rtA;
      this.oldRT = null;
    }

    resize(rtW, rtH) {
      this.rtW = rtW; this.rtH = rtH;
      this._buildTargets();
    }

    /** 注入 STEC 表（asset/data/stec.json 解出的 flags / weights / R8 LUT） */
    setStec(stec) {
      if (!stec) return;
      this.stec = stec;
      try {
        this.gradeTex = this.gfx.textureR8('__stec_lut', stec.luts, 256, 243);
      } catch (e) {
        this.gradeTex = null;
      }
    }

    /* ---------- 槽位 ---------- */
    slot(id) {
      let s = this.slots.get(id);
      if (!s) { s = makeSlot(id); this.slots.set(id, s); }
      return s;
    }
    setSlot(id, patch) {
      const s = this.slot(id);
      Object.assign(s, patch);
      if (patch.key) s.visible = true;
      return s;
    }
    hide(id) { const s = this.slots.get(id); if (s) s.visible = false; }
    clearAll() { this.slots.forEach((s) => { s.visible = false; }); }
    reset() {
      this.slots.clear();
      this.focus = this.ghost = this.focusLines = this.focusVerts = null;
      this.grade = { sepia: 0, cb: 0.5, cr: 0.5, sat: 1, flash: 0, tint: [1, 1, 1], contrast: 1, brightness: 0, vignette: 0.25 };
      this.oldRT = null;
    }

    /* ---------- 几何 ---------- */
    pixelScale() { return this.rtW / this.stageW; }

    corners(s) {
      const k = this.pixelScale();
      const ox = (this.shakeX || 0) * k;
      const oy = (this.shakeY || 0) * k;
      /* 精确仿射四角（1920×1080 帧像素）：直接缩放至 RT，完整保留旋转、水平/垂直翻转与父级变换 */
      if (s.quad) {
        const kx = this.rtW / 1920, ky = this.rtH / 1080;
        const map = (p) => [p[0] * kx + ox, p[1] * ky + oy];
        const TL = map(s.quad.TL), TR = map(s.quad.TR), BL = map(s.quad.BL), BR = map(s.quad.BR);
        const w = Math.hypot(TR[0] - TL[0], TR[1] - TL[1]);
        const h = Math.hypot(BL[0] - TL[0], BL[1] - TL[1]);
        return { TL, TR, BL, BR, w, h, cx: (TL[0] + BR[0]) * 0.5, cy: (TL[1] + BR[1]) * 0.5 };
      }
      const asset = GAL.assets.get(s.key);
      const w = asset.w * s.sx * k;
      const h = asset.h * s.sy * k;
      const a = ANCHOR[s.anchor] || ANCHOR.LT;
      // 震屏（_SQK2）：全局偏移，作用于所有槽位
      const cx = s.x * k + (0.5 - a[0]) * w + ox;
      const cy = s.y * k + (0.5 - a[1]) * h + oy;
      const hw = w / 2, hh = h / 2;
      const cos = Math.cos(s.rot || 0), sin = Math.sin(s.rot || 0);
      const pt = (dx, dy) => [cx + dx * cos - dy * sin, cy + dx * sin + dy * cos];
      return { TL: pt(-hw, -hh), TR: pt(hw, -hh), BL: pt(-hw, hh), BR: pt(hw, hh), w, h, cx, cy };
    }

    invAffine(c) {
      const ax = c.BR[0] - c.BL[0], ay = c.BR[1] - c.BL[1];
      const bx = c.TL[0] - c.BL[0], by = c.TL[1] - c.BL[1];
      let det = ax * by - ay * bx;
      if (Math.abs(det) < 1e-9) det = 1e-9;
      const m00 = by / det, m01 = -bx / det;
      const m10 = -ay / det, m11 = ax / det;
      const tx = -(m00 * c.BL[0] + m01 * c.BL[1]);
      const ty = -(m10 * c.BL[0] + m11 * c.BL[1]);
      return new Float32Array([m00, m10, 0, m01, m11, 0, tx, ty, 1]);
    }

    /** 槽位 scissor：帧像素(1920×1080) → RT 像素；空矩形仍裁掉整层 */
    scissorRect(s, rt) {
      const sc = s.scissor;
      if (!sc) return null;
      const w = rt ? rt.w : this.rtW, h = rt ? rt.h : this.rtH;
      const kx = w / 1920, ky = h / 1080;
      return [sc[0] * kx, sc[1] * ky, sc[2] * kx, sc[3] * ky];
    }

    /* ---------- STEC 逐层 uniform ---------- */
    _gradeU(s) {
      const gr = s.grade;
      const st = this.stec;
      if (!gr || !st || !this.gradeTex) {
        return { u_g1: [0, 0, 0, 0], u_g2: [0, 0, 0, 0], u_tint: [1, 1, 1], u_luma: [382.5, 765, 0, 0] };
      }
      const mode = gr.mode | 0;
      const br = (gr.brightness << 16) >> 16;
      const ct = (gr.contrast << 24) >> 24;
      let flags = (mode >= 1 && mode <= 81) ? (st.flags[mode - 1] | 0) : 0;
      flags = flags | (br !== 0 ? 16 : 0) | (ct !== 0 ? 1 : 0);
      const rgb = gr.rgb | 0;
      return {
        u_lut: this.gradeTex,
        u_g1: [flags, br, ct, (flags !== 0) ? 1 : 0],
        u_g2: [(mode >= 1 && mode <= 81) ? (st.weightBlue[mode - 1] | 0) : 0,
               (mode >= 1 && mode <= 81) ? (st.weightBlue[mode - 1] | 0) : 0,
               (mode >= 1 && mode <= 81) ? (st.weightRed[mode - 1] | 0) : 0,
               mode],
        u_tint: [((rgb >> 16) & 255) / 255, ((rgb >> 8) & 255) / 255, (rgb & 255) / 255],
        u_luma: [st.lumaOffset, st.lumaDivisor, 0, 0],
      };
    }

    /* ---------- 合成 ---------- */
    render() {
      const g = this.gfx;
      g.clear(this.rtA, [0, 0, 0, 1]);
      let cur = this.rtA, other = this.rtB;
      this.stats = { layers: 0, fullPass: 0, hwPass: 0, scissor: 0 };

      const list = [];
      this.slots.forEach((s) => { if (s.visible && s.key) list.push(s); });
      this.liveSlotCount = list.length;
      list.sort((a, b) => (a.z - b.z) || (a.id - b.id));

      /* 对齐 StageRuntime.DrawLayers：按升序绘制非遮罩槽，若其有遮罩子槽，紧随其后按序绘制子槽 */
      const byMask = new Map();
      for (const s of list) {
        if (s.maskBy >= 0) {
          if (!byMask.has(s.maskBy)) byMask.set(s.maskBy, []);
          byMask.get(s.maskBy).push(s);
        }
      }
      const ordered = [];
      for (const s of list) {
        if (s.maskBy >= 0) continue;
        // A fully transparent picture builds an empty silhouette for its children.
        if (s.maskParent && s.alpha <= 0) continue;
        ordered.push({ slot: s, useMask: false });
        if (byMask.has(s.id)) {
          const buildSil = !!s.maskParent;
          if (buildSil) ordered[ordered.length - 1].buildSil = true;
          for (const kid of byMask.get(s.id)) {
            if (kid.z > s.z || (kid.z === s.z && kid.id > s.id)) ordered.push({ slot: kid, useMask: buildSil });
          }
        }
      }

      const drawOne = (s, useMask, buildSil) => {
        if (s.effectWord != null && s.alpha <= 0) return;
        const asset = GAL.assets.get(s.key);
        const effect = s.effectWord == null ? null : scriptEffect(s.effectWord);
        const isNumBlend = typeof s.blend === 'number';
        const hw = this.useHwPath ? this._hwState(s) : null;
        // 滤色对源 RGB 是线性的，预乘后可由硬件与 shader 共用同一纹理。
        // 模式 11 先在直色空间加算并截顶，再按覆盖率与底图混合。
        const alphaWeighted = s.blend === 1 || s.blend === 2 || s.blend === 23;
        // Filter light in premultiplied space. gradeSample grades straight RGB and
        // reapplies coverage, so even a LUT with a nonzero black point fades to zero.
        const usePremul = effect
          ? BLEND.PREMUL_LIGHT_MODES.has(effect.mode) && effect.p2 === 1
          : !isNumBlend || alphaWeighted || (s.blend === 8 && !!hw);
        const tex = g.texture(s.key, asset.canvas, { premul: usePremul });
        const c = this.corners(s);
        const gradeU = this._gradeU(s);
        gradeU.u_straightOutput = 0;
        gradeU.u_sourcePremul = usePremul ? 1 : 0;
        let mask = useMask ? this.rtMask : null;
        if (s.softWindow) {
          const win = s.softWindow, [ax, ay, size] = win.frame;
          const sheet = GAL.assets.get(win.key);
          if (!this.rtWindow) this.rtWindow = g.target(this.rtW, this.rtH);
          g.draw(this.rtWindow, this.windowProg, fullscreenVerts(false), {
            u_tex: g.texture(win.key, sheet.canvas, { mipmap: false }), u_bounds: win.bounds,
            u_edges: win.edges, u_tile: [ax, ay, size, size]
          });
          mask = this.rtWindow;
        }
        const layerFx = { u_fx: [s.haze ? 1 : 0, mask ? 1 : 0, s.blur > 0 ? 1 : 0, 0], ...hazeUniforms(s.haze) };
        if (mask) layerFx.u_mask = mask;

        if (buildSil && this.rtMask) {
          g.clear(this.rtMask, [0, 0, 0, 0]);
          const scM = this.scissorRect(s, this.rtMask);
          if (scM) g.setScissor(this.rtMask, scM);
          g.draw(this.rtMask, this.copyProg, quadVerts(c, this.rtW, this.rtH, s.uv || null),
            { u_tex: tex, u_color: [1, 1, 1, s.alpha], u_mask: mask || tex,
              ...layerFx, ...gradeU }, null);
          if (scM) g.clearScissor();
        }

        if (effect) {
          let prog = this.copyProg;
          const uniforms = { u_tex: tex, u_color: [...s.rgb, s.alpha], ...gradeU, ...layerFx };
          if (effect.mode) {
            g.draw(other, g.copyProgram(), fullscreenVerts(false), { u_tex: cur, u_color: [1, 1, 1, 1] });
            prog = g.program('script-effect-' + effect.mode, () => ({
              vert: BLEND.VERTEX_SRC, frag: BLEND.fragmentSource(effect.mode, GRADE_GLSL, true)
            }));
            uniforms.u_backdrop = other;
            uniforms.u_params = [1 - effect.strength, effect.strength, effect.p2, 0];
          } else {
            uniforms.u_straightOutput = 1;
          }
          const sc = this.scissorRect(s, cur);
          if (sc) { g.setScissor(cur, sc); this.stats.scissor++; }
          if (s.coverage) {
            // Native picture effects run only over occupied tiles, even when the shader writes at zero source alpha.
            const point = (u, v) => [c.TL[0] + u * (c.TR[0] - c.TL[0]) + v * (c.BL[0] - c.TL[0]),
              c.TL[1] + u * (c.TR[1] - c.TL[1]) + v * (c.BL[1] - c.TL[1])];
            for (const [x0, y0, x1, y1] of s.coverage) {
              const l = x0 / s.pictureWidth, r = x1 / s.pictureWidth, t = y0 / s.pictureHeight, b = y1 / s.pictureHeight;
              const part = { TL: point(l, t), TR: point(r, t), BL: point(l, b), BR: point(r, b) };
              g.draw(cur, prog, quadVerts(part, this.rtW, this.rtH, [l, 1 - b, r, 1 - t]), uniforms, effect.hw);
            }
          } else {
            g.draw(cur, prog, quadVerts(c, this.rtW, this.rtH, s.uv), uniforms, effect.hw);
          }
          if (sc) g.clearScissor();
          if (effect.mode) this.stats.fullPass++; else this.stats.hwPass++;
        } else if (hw) {
          const sc = this.scissorRect(s, cur);
          if (sc) { g.setScissor(cur, sc); this.stats.scissor++; }
          g.draw(cur, this.copyProg, quadVerts(c, this.rtW, this.rtH, s.uv || null),
            { u_tex: tex, u_color: [...s.rgb, s.alpha], ...gradeU, ...layerFx }, hw);
          if (sc) g.clearScissor();
          this.stats.hwPass++;
        } else {
          const prog = isNumBlend ? g.program('stage-blend-' + s.blend, () => ({
            vert: BLEND.VERTEX_SRC,
            frag: BLEND.fragmentSource(s.blend, GRADE_GLSL),
          })) : this.overProg;
          const sc = this.scissorRect(s, other);
          if (sc) {
            /* 慢路径（含全部 24 种数字混合模式）：先整帧拷贝上一帧，再在 scissor 内叠加本层，
               防止窗口外残影或 Overlay/Add 溢出分镜框。 */
            g.draw(other, g.copyProgram(), fullscreenVerts(false), { u_tex: cur, u_color: [1, 1, 1, 1] });
            g.setScissor(other, sc);
            this.stats.scissor++;
          }
          const uni = this._layerUniforms(s, tex, cur, c, gradeU, mask);
          g.draw(other, prog, fullscreenVerts(false), uni);
          if (sc) g.clearScissor();
          const t = cur; cur = other; other = t;
          this.stats.fullPass++;
        }
        this.stats.layers++;
      };

      for (const item of ordered) drawOne(item.slot, item.useMask, item.buildSil);

      const ghost = this.ghost;
      if (ghost?.alpha > 0) {
        const program = g.program('ghost-channels', () => ({ vert: BLEND.VERTEX_SRC, frag: GHOST_SRC }));
        const rad = ghost.angle * Math.PI / 180, distance = 2 * ghost.amplitude;
        const blend = this.ghostProgress;
        const bright = blend == null ? (ghost.latched = ghost.bright) : ghost.latched + blend * (ghost.bright - ghost.latched);
        g.draw(other, program, fullscreenVerts(false), { u_tex: cur, u_ghost: [
          Math.cos(rad) * distance / 1920, Math.sin(rad) * distance / 1080,
          ((255 + Math.trunc(bright)) & 255) / 255, Math.round(ghost.alpha * 255) / 255,
        ] });
        cur = other;
      }
      const focus = this.focus;
      if (focus?.lines.length && focus.level * focus.alpha > 0) {
        if (this.focusLines !== focus.lines) {
          this.focusLines = focus.lines;
          this.focusVerts = GAL.storyEffects.lineVertices(focus);
        }
        const sheet = GAL.assets.get('__FOCUS_LINES');
        const tex = g.texture('__FOCUS_LINES', sheet.canvas, { premul: false, mipmap: false });
        g.draw(cur, this.copyProg, this.focusVerts, {u_tex: tex, u_mask: tex, u_fx: [0, 0, 0, 0],
          u_g1: [0, 0, 0, 0], u_straightOutput: 1,
          u_color: [1, 1, 1, Math.round(focus.level * focus.alpha * 255) / 255]}, scriptStates[1], null, g.gl.TRIANGLES);
      }
      this.finalRT = cur;
      return cur;
    }

    _layerUniforms(s, tex, backdrop, corners, gradeU, mask) {
      return Object.assign({
        u_tex: tex,
        u_backdrop: backdrop,
        u_uvmat: this.invAffine(corners),
        u_viewport: [this.rtW, this.rtH],
        u_fullscreen: 1,
        u_color: [s.rgb[0], s.rgb[1], s.rgb[2], s.alpha],
        u_params: [1 - s.strength, s.strength, s.p2, 0],
        u_fx: [s.haze ? 1 : 0, mask ? 1 : 0, s.blur > 0 ? 1 : 0, 0],
        u_blur: [1 / this.rtW, 1 / this.rtH, Math.max(s.blur, 0.01), Math.round(Math.min(12, s.blur * 0.35))],
        ...hazeUniforms(s.haze),
      }, mask ? { u_mask: mask } : {}, gradeU || {});
    }

    /* ---------- 后处理 ---------- */
    gradeActive() {
      const q = this.grade;
      return q.sepia > 0.001 || q.flash > 0.001 || q.contrast !== 1 || q.brightness !== 0
        || q.sat !== 1 || q.tint[0] !== 1 || q.tint[1] !== 1 || q.tint[2] !== 1 || q.vignette > 0.001;
    }

    applyGrade() {
      if (!this.gradeActive()) return this.finalRT;
      const g = this.gfx, q = this.grade;
      const dst = this.finalRT === this.rtA ? this.rtB : this.rtA;
      g.draw(dst, this.gradeProg, fullscreenVerts(false), {
        u_tex: this.finalRT,
        u_gA: [q.sepia, q.cb, q.cr, q.sat],
        u_gB: [q.flash, q.tint[0], q.tint[1], q.tint[2]],
        u_gC: [q.contrast, q.brightness, q.vignette, 0],
      });
      this.finalRT = dst;
      return dst;
    }

    beginTransition() {
      const g = this.gfx;
      g.draw(this.rtC, g.copyProgram(), fullscreenVerts(false), { u_tex: this.finalRT, u_color: [1, 1, 1, 1] });
      this.oldRT = this.rtC;
    }

    presentTransition(progress, type, soft, mask) {
      const g = this.gfx;
      if (!this.oldRT) { this.present(); return; }
      const dst = this.finalRT === this.rtA ? this.rtB : this.rtA;
      g.draw(dst, this.transProg, fullscreenVerts(false), {
        u_tex: this.finalRT,
        u_backdrop: this.oldRT,
        u_params: [type, progress, soft === undefined ? 0.08 : soft, mask ? 1 : 0],
        u_viewport: [this.rtW, this.rtH],
        u_mask: mask || this.blankTex || (this.blankTex = g.texture('__blank', (function () {
          const c = document.createElement('canvas'); c.width = 1; c.height = 1;
          const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, 1, 1); return c;
        })(), { mipmap: false })),
      });
      this._blit(dst);
    }

    present() { this._blit(this.finalRT); }

    _blit(rt) {
      const g = this.gfx;
      g.clearScissor();
      g.draw(null, g.copyProgram(), fullscreenVerts(false), { u_tex: rt, u_color: [1, 1, 1, 1] });
    }

    /** 硬件快路径判定（对应移植壳 BlendStates） */
    _hwState(s) {
      if (s.blur > 0 || s.haze) return null;
      const one = Math.abs(s.strength - 1) < 1e-6;
      const PREMUL = { color: ['ONE', 'ONE_MINUS_SRC_ALPHA'], alpha: ['ONE', 'ONE_MINUS_SRC_ALPHA'], eq: 'ADD' };
      const ADD = { color: ['ONE', 'ONE'], alpha: ['ONE', 'ONE'], eq: 'ADD' };
      if (s.blend === 'normal') return PREMUL;
      if (s.blend === 'add') return ADD;
      if (!one) return null;
      if (s.blend === 8) return PREMUL;
      if (s.blend === 1) return ADD;
      if (s.blend === 21) return { color: ['DST_COLOR', 'ZERO'], alpha: ['ZERO', 'ONE'], eq: 'ADD' };
      if (s.blend === 23) return { color: ['ONE_MINUS_DST_COLOR', 'ONE'], alpha: ['ZERO', 'ONE'], eq: 'ADD' };
      if (s.blend === 13) return { eq: 'MIN' };
      if (s.blend === 20) return { eq: 'MAX' };
      return null;
    }
  }

  GAL.stage = { Stage, makeSlot, ANCHOR };
})(window.GAL);
