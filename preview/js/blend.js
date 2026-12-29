'use strict';
/* =====================================================================
 * blend.js — 24 个合成模式（原版 CommonFragmentParamsConstants PS 家族）
 *
 * 真源（两路互相印证，均来自本工程逆向产物）：
 *   _work/port_compositor.glsl          移植壳 GLSL（24 个 MODE 全量）
 *   _work/round_b_modes.tsv             GCN/gfx700 反汇编→数值判定出的公式
 *   _work/round_b_alpha.tsv             alpha 两族（nexl / PS）
 *   _work/VERIFICATION_AND_SHADERS.md   §2.2 24↔24、§2.4 判决表
 *
 * 每个模式给两份等价实现：
 *   glsl — 注入 WebGL2 fragment shader（#define MODE 走 24 个 program）
 *   js   — CPU 参考，用于自检时与 GPU readPixels 逐像素对照
 * 两份写法不同（一份向量语言、一份元组运算），因此一致本身是有意义的证据。
 *
 * 模式号缺 3，与原版一致（MODE 1..25，无 3）。
 * ===================================================================== */
window.GAL = window.GAL || {};
(function (GAL) {
  const U = GAL.util;
  const {
    vadd, vsub, vmul, vsc, vmin, vmax, vabs, vmin1, vmax0, vsplat, vgt, vge, vle, vsel, vdivc,
  } = U;

  /* 原版 f32 字面量 0x3C40C0C1（v_cmp_gt_f32 的判据，≈3/255）——按位精确取，
     而不是写 3/255：两者差 ~2e-6，会改变 dodge 的黑场边界判定 */
  const DODGE_BLACK = (function () {
    const u = new Uint32Array([0x3c40c0c1]);
    return new Float32Array(u.buffer)[0];
  })();

  /* ------------------------------------------------------------------ */
  /* alpha 族（round_b_alpha.tsv）：决定第 4 通道                           */
  /* ------------------------------------------------------------------ */
  const ALPHA_GLSL = {
    nexl: 'a = 1.0 + p1 * (D.a - 1.0);',
    PS: 'kk = ca * sa; a = kk + p1 * (D.a - kk);',
  };

  /* ------------------------------------------------------------------ */
  /* 24 个模式的定义                                                     */
  /* ------------------------------------------------------------------ */
  /* 每个 js 的入参：S=[r,g,b,a] D=[r,g,b,a] ca,sa,p1,p2 Crgb=[r,g,b]      */
  const MODES = [
    {
      id: 1, name: 'add', cn: '加算', fam: 'nexl',
      glsl: 'rgb = min(vec3(1.0), d + ca * s);',
      js: (S, D, ca) => vmin1(vadd(D.slice(0, 3), vsc(S.slice(0, 3), ca))),
    },
    {
      id: 2, name: 'addalpha', cn: '加算(带 alpha 权重)', fam: 'nexl',
      glsl: 'rgb = min(vec3(1.0), ca * s + d * (1.0 - ca * sa));',
      js: (S, D, ca, sa) => vmin1(vadd(vsc(S.slice(0, 3), ca), vsc(D.slice(0, 3), 1 - ca * sa))),
    },
    {
      id: 4, name: 'darken', cn: '变暗', fam: 'nexl',
      glsl: 'rgb = d + ca * (min(d, s) - d);',
      js: (S, D, ca) => {
        const d = D.slice(0, 3), s = S.slice(0, 3);
        return vadd(d, vsc(vsub(vmin(d, s), d), ca));
      },
    },
    {
      id: 5, name: 'dodge', cn: '颜色减淡(PsColorDodge5)', fam: 'nexl',
      glsl: `{
      float k = ca * max(p2, sa);
      vec3 den = 1.0 - s * k;
      vec3 q = mix(d * (1.0 / den), vec3(1.0), lessThanEqual(den, vec3(0.0)));
      rgb = mix(min(q, vec3(1.0)), vec3(0.0), lessThan(d, vec3(dodgeBlack)));
    }`,
      js: (S, D, ca, sa, p1, p2) => {
        const d = D.slice(0, 3), s = S.slice(0, 3);
        const k = ca * Math.max(p2, sa);
        const out = [0, 0, 0];
        for (let i = 0; i < 3; i++) {
          const den = 1 - s[i] * k;
          const q = den <= 0 ? 1 : d[i] / den;      // v_min_f32(d*rcp(den), d<3/255?0:1)
          out[i] = d[i] < DODGE_BLACK ? 0 : Math.min(q, 1);
        }
        return out;
      },
    },
    {
      id: 6, name: 'lighten', cn: '变亮', fam: 'nexl',
      glsl: 'rgb = d + ca * (max(d, s) - d);',
      js: (S, D, ca) => {
        const d = D.slice(0, 3), s = S.slice(0, 3);
        return vadd(d, vsc(vsub(vmax(d, s), d), ca));
      },
    },
    {
      id: 7, name: 'multiplicative', cn: '正片叠底(带强度)', fam: 'nexl',
      glsl: `{
      float k = ca * max(p2, sa);
      rgb = d + k * (s * d - d);
    }`,
      js: (S, D, ca, sa, p1, p2) => {
        const d = D.slice(0, 3), s = S.slice(0, 3);
        const k = ca * Math.max(p2, sa);
        return vadd(d, vsc(vsub(vmul(s, d), d), k));
      },
    },
    {
      id: 8, name: 'opaque', cn: '正常(覆盖)', fam: 'nexl',
      glsl: 'rgb = d + ca * (s - d);',
      js: (S, D, ca) => vadd(D.slice(0, 3), vsc(vsub(S.slice(0, 3), D.slice(0, 3)), ca)),
    },
    {
      id: 9, name: 'screen', cn: '滤色', fam: 'nexl',
      glsl: `{
      float k = ca * max(p2, sa);
      rgb = 1.0 - (1.0 - d) * (1.0 - s * k);
    }`,
      js: (S, D, ca, sa, p1, p2) => {
        const d = D.slice(0, 3), s = S.slice(0, 3);
        const k = ca * Math.max(p2, sa);
        return vsub(vsplat(1), vmul(vsub(vsplat(1), d), vsub(vsplat(1), vsc(s, k))));
      },
    },
    {
      id: 10, name: 'sub', cn: '减算(减 S 的反相)', fam: 'nexl',
      glsl: 'rgb = max(vec3(0.0), d + ca * (s - 1.0));',
      js: (S, D, ca) => vmax0(vadd(D.slice(0, 3), vsc(vsub(S.slice(0, 3), vsplat(1)), ca))),
    },
    {
      id: 11, name: 'ps_add', cn: '加算(顶点色 RGB)', fam: 'PS',
      glsl: 'rgb = min(vec3(1.0), d + C.rgb * s);',
      js: (S, D, ca, sa, p1, p2, Crgb) => vmin1(vadd(D.slice(0, 3), vmul(Crgb, S.slice(0, 3)))),
    },
    {
      id: 12, name: 'ps_burn', cn: '颜色加深', fam: 'PS',
      glsl: `{
      rgb = mix(max(vec3(0.0), (1.0 / s) * (d - 1.0) + 1.0), vec3(0.0), lessThanEqual(s, vec3(0.0)));
    }`,
      js: (S, D) => {
        const d = D.slice(0, 3), s = S.slice(0, 3);
        const out = [0, 0, 0];
        for (let i = 0; i < 3; i++) {
          if (s[i] <= 0) { out[i] = 0; continue; }
          out[i] = Math.max(0, (1 / s[i]) * (d[i] - 1) + 1);
        }
        return out;
      },
    },
    {
      id: 13, name: 'ps_darken', cn: '变暗(纯)', fam: 'PS',
      glsl: 'rgb = min(d, s);',
      js: (S, D) => vmin(D.slice(0, 3), S.slice(0, 3)),
    },
    {
      id: 14, name: 'ps_diff', cn: '差值', fam: 'PS',
      glsl: 'rgb = abs(d - s);',
      js: (S, D) => vabs(vsub(D.slice(0, 3), S.slice(0, 3))),
    },
    {
      id: 15, name: 'ps_diff5', cn: '差值(带 alpha 权重)', fam: 'nexl',
      glsl: 'rgb = abs(d - s * (ca * sa));',
      js: (S, D, ca, sa) => vabs(vsub(D.slice(0, 3), vsc(S.slice(0, 3), ca * sa))),
    },
    {
      id: 16, name: 'ps_dodge', cn: '颜色减淡(纯)', fam: 'PS',
      glsl: 'rgb = mix(min(vec3(1.0), d * (1.0 / (1.0 - s))), vec3(1.0), greaterThanEqual(s, vec3(1.0)));',
      js: (S, D) => {
        const d = D.slice(0, 3), s = S.slice(0, 3);
        const out = [0, 0, 0];
        for (let i = 0; i < 3; i++) out[i] = s[i] >= 1 ? 1 : Math.min(1, d[i] * (1 / (1 - s[i])));
        return out;
      },
    },
    {
      id: 17, name: 'ps_dodge5', cn: '颜色减淡(PsColorDodge5)', fam: 'nexl',
      glsl: `{
      float k = ca * sa;
      vec3 den = 1.0 - s * k;
      vec3 q = mix(d * (1.0 / den), vec3(1.0), lessThanEqual(den, vec3(0.0)));
      rgb = mix(min(q, vec3(1.0)), vec3(0.0), lessThan(d, vec3(dodgeBlack)));
    }`,
      js: (S, D, ca, sa) => {
        const d = D.slice(0, 3), s = S.slice(0, 3);
        const k = ca * sa;
        const out = [0, 0, 0];
        for (let i = 0; i < 3; i++) {
          const den = 1 - s[i] * k;
          const q = den <= 0 ? 1 : d[i] / den;
          out[i] = d[i] < DODGE_BLACK ? 0 : Math.min(q, 1);
        }
        return out;
      },
    },
    {
      id: 18, name: 'ps_exclusion', cn: '排除', fam: 'PS',
      glsl: 'rgb = s + d - 2.0 * d * s;',
      js: (S, D) => {
        const d = D.slice(0, 3), s = S.slice(0, 3);
        return vsub(vadd(s, d), vsc(vmul(d, s), 2));
      },
    },
    {
      id: 19, name: 'ps_hardlight', cn: '强光(基于 C.rgb*S)', fam: 'PS',
      glsl: `{
      vec3 x = C.rgb * s;
      rgb = mix(2.0 * x * d, 1.0 - 2.0 * (1.0 - d) * (1.0 - x), greaterThanEqual(x, vec3(0.5)));
    }`,
      js: (S, D, ca, sa, p1, p2, Crgb) => {
        const d = D.slice(0, 3), s = S.slice(0, 3);
        const x = vmul(Crgb, s);
        return vsel(vge(x, vsplat(0.5)),
          vsub(vsplat(1), vsc(vmul(vsub(vsplat(1), d), vsub(vsplat(1), x)), 2)),
          vsc(vmul(x, d), 2));
      },
    },
    {
      id: 20, name: 'ps_lighten', cn: '变亮(纯)', fam: 'PS',
      glsl: 'rgb = max(d, s);',
      js: (S, D) => vmax(D.slice(0, 3), S.slice(0, 3)),
    },
    {
      id: 21, name: 'ps_multi', cn: '正片叠底(纯)', fam: 'PS',
      glsl: 'rgb = d * s;',
      js: (S, D) => vmul(D.slice(0, 3), S.slice(0, 3)),
    },
    {
      id: 22, name: 'ps_overlay', cn: '叠加', fam: 'PS',
      glsl: 'rgb = mix(2.0 * d * s, 1.0 - 2.0 * (1.0 - d) * (1.0 - s), greaterThanEqual(d, vec3(0.5)));',
      js: (S, D) => {
        const d = D.slice(0, 3), s = S.slice(0, 3);
        return vsel(vge(d, vsplat(0.5)),
          vsub(vsplat(1), vsc(vmul(vsub(vsplat(1), d), vsub(vsplat(1), s)), 2)),
          vsc(vmul(d, s), 2));
      },
    },
    {
      id: 23, name: 'ps_screen', cn: '滤色(纯)', fam: 'PS',
      glsl: 'rgb = s + d - d * s;',
      js: (S, D) => {
        const d = D.slice(0, 3), s = S.slice(0, 3);
        return vsub(vadd(s, d), vmul(d, s));
      },
    },
    {
      id: 24, name: 'ps_softlight', cn: '柔光(|d|^e)', fam: 'PS',
      glsl: `{
      vec3 e = mix(2.0 * (1.0 - s), 1.0 / (2.0 * s), greaterThanEqual(s, vec3(0.5)));
      vec3 ad = abs(d);
      rgb = mix(exp2(log2(max(ad, vec3(1e-30))) * e), vec3(0.0), lessThanEqual(ad, vec3(0.0)));
    }`,
      js: (S, D) => {
        const d = D.slice(0, 3), s = S.slice(0, 3);
        const out = [0, 0, 0];
        for (let i = 0; i < 3; i++) {
          const e = s[i] >= 0.5 ? 1 / (2 * s[i]) : 2 * (1 - s[i]);
          const ad = Math.abs(d[i]);
          out[i] = ad <= 0 ? 0 : Math.pow(2, Math.log2(Math.max(ad, 1e-30)) * e);
        }
        return out;
      },
    },
    {
      id: 25, name: 'ps_sub', cn: '线性加深', fam: 'PS',
      glsl: 'rgb = max(vec3(0.0), d + s - 1.0);',
      js: (S, D) => vmax0(vadd(D.slice(0, 3), vsub(S.slice(0, 3), vsplat(1)))),
    },
  ];

  const BY_ID = new Map(MODES.map((m) => [m.id, m]));
  const ORDER = MODES.map((m) => m.id);
  // add, addalpha and screen read the light contribution directly from picture RGB.
  // Screen's P2=0 variant applies the texel alpha in its formula instead.
  const PREMUL_LIGHT_MODES = new Set([1, 2, 9]);

  /* 模式号 3 在原版里不存在（PS 数量 24 = MODE 1..25 缺 3） */
  function describe(id) {
    const m = BY_ID.get(id);
    return m ? `${m.id} ${m.name}` : `${id} (unknown)`;
  }

  /* 硬件 blend 可精确表达的子集（strength=1 时）；用于免 readback 快路径 */
  const HW = {
    1: { color: ['SRC_ALPHA', 'ONE'], alpha: ['ZERO', 'ONE'], eq: 'ADD' },
    8: { color: ['SRC_ALPHA', 'ONE_MINUS_SRC_ALPHA'], alpha: ['ZERO', 'ONE'], eq: 'ADD' },
    13: { eq: 'MIN' },
    20: { eq: 'MAX' },
    21: { color: ['DST_COLOR', 'ZERO'], alpha: ['ZERO', 'ONE'], eq: 'ADD' },
    23: { color: ['ONE_MINUS_DST_COLOR', 'ONE'], alpha: ['ZERO', 'ONE'], eq: 'ADD' },
  };

  /* ------------------------------------------------------------------ */
  /* fragment shader 生成                                                */
  /* ------------------------------------------------------------------ */
  const HAZE_GLSL = `
uniform vec4 u_hazeA;
uniform vec4 u_hazeB;
vec2 hazeUv(vec2 uv)
{
    if (u_fx.x < 0.5) return uv;
    const float tau = 6.2831853;
    float s = u_hazeA.w + u_hazeB.w * uv.y;
    float dx = sin(tau * (fract(s * u_hazeA.y) + fract(u_hazeA.z))) * u_hazeA.x;
    float dy = cos(tau * (fract(s * u_hazeB.y) + fract(u_hazeB.z))) * u_hazeB.x;
    return uv + vec2(dx, dy);
}`;
  const HEADER = `#version 300 es
precision highp float;
precision highp int;
uniform sampler2D u_tex;
uniform sampler2D u_backdrop;
uniform sampler2D u_mask;
uniform vec4 u_params;   // (1-strength, strength, p2, 0)
uniform vec4 u_color;    // 顶点色（RGBA，整层一个）
uniform vec4 u_fx;       // (haze, mask, blur, 0)
uniform vec4 u_blur;     // (du, dv, sigma, n)
uniform mat3 u_uvmat;      // (全屏 pass) 屏幕像素 → 槽位 uv 的逆仿射
uniform vec2 u_viewport;   // (全屏 pass) RT 尺寸
uniform float u_fullscreen;// 0 = quad 顶点 uv, 1 = 逐像素求局部 uv
in vec2 v_uv;
out vec4 o_color;

/* 全屏 pass 时从 gl_FragCoord 反解槽位局部 uv：这样每层只需一次全屏 pass，
   未覆盖的像素原样透传，等价于原版「每层读 dst_texture 再写回」。 */
vec2 baseUv()
{
    if (u_fullscreen > 0.5)
    {
        vec2 px = vec2(gl_FragCoord.x, u_viewport.y - gl_FragCoord.y);
        return (u_uvmat * vec3(px, 1.0)).xy;
    }
    return v_uv;
}

vec4 exportMrt0(vec4 x)
{
    bvec4 isNan = greaterThan(floatBitsToUint(x) & uvec4(0x7FFFFFFFu), uvec4(0x7F800000u));
    x = clamp(mix(x, vec4(0.0), isNan), 0.0, 1.0);
    vec4 normal = uintBitsToFloat(floatBitsToUint(x) & uvec4(0xFFFFE000u));
    vec4 subnormal = floor(x * 16777216.0) * (1.0 / 16777216.0);
    return mix(normal, subnormal, lessThan(x, vec4(6.103515625e-05)));
}

${HAZE_GLSL}

vec4 blurTaps(vec2 uv)
{
    float sigma = max(u_blur.z, 0.01);
    int n = int(u_blur.w + 0.5);
    vec4 acc = texture(u_tex, uv);
    float sum = 1.0;
    for (int k = 1; k <= n; k++)
    {
        float x = float(k);
        float w = exp(-x * x / (2.0 * sigma * sigma));
        acc += texture(u_tex, uv + vec2(u_blur.x * x, 0.0)) * w;
        acc += texture(u_tex, uv - vec2(u_blur.x * x, 0.0)) * w;
        acc += texture(u_tex, uv + vec2(0.0, u_blur.y * x)) * w;
        acc += texture(u_tex, uv - vec2(0.0, u_blur.y * x)) * w;
        sum += 4.0 * w;
    }
    return acc / sum;
}
`;

  const TRI_BODY = `
void main()
{
    vec4 D = texelFetch(u_backdrop, ivec2(gl_FragCoord.xy), 0);
    vec2 uv = hazeUv(baseUv());
    if (u_fullscreen > 0.5 &&
        (any(lessThan(uv, vec2(0.0))) || any(greaterThan(uv, vec2(1.0)))))
    {
        o_color = D;   // 该像素不属于本层：原样透传
        return;
    }
    vec4 S = texture(u_tex, uv);
#ifdef PICTURE_LIGHT
    if (S.a == 0.0) discard; // Empty texels must also leave destination alpha intact.
#endif
#ifdef STAGE_GRADE
    S = gradeSample(S);
#endif
    vec3 s = S.rgb;
    vec3 d = D.rgb;
    vec4 C = u_color;
    float ma = 1.0;
    if (u_fx.y > 0.5)
    {
        ma = texelFetch(u_mask, ivec2(gl_FragCoord.xy), 0).a;
        if (ma <= 0.0005) { o_color = D; return; }
        C.a *= ma;
    }
    float ca = C.a;
    float sa = S.a;
#ifdef STAGE_SCREEN
    s *= C.rgb * ca;
#endif
    float p1 = u_params.y;
    float p2 = u_params.z;
    float dodgeBlack = uintBitsToFloat(0x3C40C0C1u);
    vec3 rgb;
    float a;
    float kk;
    %BODY%
    // alpha 家族（round_b_alpha.tsv）：nexl 走 D.a 直插，PS 走 ca*sa 加权
#if FAM_NEXL
    a = 1.0 + p1 * (D.a - 1.0);
#else
    kk = ca * sa;
    a = kk + p1 * (D.a - kk);
#endif
#ifdef STAGE_ADD
    rgb = mix(d, rgb, ca * sa);
    a = D.a;
#elif defined(STAGE_SCREEN)
    a = D.a;
#else
    #ifdef SCRIPT_EFFECT
    if (u_fx.y > 0.5) a *= ma;
    #else
    if (u_fx.y > 0.5) { rgb = mix(d, rgb, ma); a = mix(D.a, a, ma); }
    #endif
#endif
    o_color = exportMrt0(vec4(rgb, a));
}
`;

  const PASSTHRU_BODY = {
    0: `
void main()
{
    vec2 uv = hazeUv(v_uv);
    vec4 C = u_color;
    vec4 src = (u_fx.z > 0.5 ? blurTaps(uv) : texture(u_tex, uv));
    o_color = exportMrt0(src * C);
}
`,
    100: `
void main()
{
    o_color = exportMrt0(u_color);
}
`,
    101: `
void main()
{
    vec2 uv = hazeUv(v_uv);
    float m = texture(u_tex, uv).r;
    float lo = u_params.x;
    float hi = u_params.y;
    float t = clamp((m - lo) * (1.0 / (hi - lo)), 0.0, 1.0);
    float f = clamp(abs(u_params.z - t * t * (3.0 - 2.0 * t)), 0.0, 1.0);
    o_color = exportMrt0(u_color * f);
}
`,
  };

  function fragmentSource(modeId, stageGrade = '', scriptEffect = false) {
    if (PASSTHRU_BODY[modeId] !== undefined) {
      return HEADER + PASSTHRU_BODY[modeId];
    }
    const m = BY_ID.get(modeId);
    if (!m) throw new Error('unknown blend mode ' + modeId);
    const body = TRI_BODY
      .replace('%BODY%', m.glsl)
      .replace('#if FAM_NEXL', m.fam === 'nexl' ? '#if 1' : '#if 0');
    let stage = '';
    if (stageGrade) {
      stage = stageGrade + '\n#define STAGE_GRADE\n';
      if (scriptEffect) {
        stage += '#define SCRIPT_EFFECT\n';
        if (PREMUL_LIGHT_MODES.has(modeId)) stage += '#define PICTURE_LIGHT\n';
      } else if (modeId === 11) stage += '#define STAGE_ADD\n';
      else if (modeId === 23) stage += '#define STAGE_SCREEN\n';
    }
    return HEADER + stage + body;
  }

  const VERTEX_SRC = `#version 300 es
precision highp float;
layout(location = 0) in vec2 a_pos;   // NDC
layout(location = 1) in vec2 a_uv;
out vec2 v_uv;
void main()
{
    v_uv = a_uv;
    gl_Position = vec4(a_pos, 0.0, 1.0);
}
`;

  /* ------------------------------------------------------------------ */
  /* CPU 参考：与上面 GLSL 同语义                                          */
  /* ------------------------------------------------------------------ */
  /**
   * @param {number} modeId
   * @param {number[]} S 源像素 [r,g,b,a]
   * @param {number[]} D 目标像素 [r,g,b,a]
   * @param {object} o  { ca, p1, p2, Crgb }
   * @returns {number[]} [r,g,b,a] （未做 exportMrt0 量化）
   */
  function refPixel(modeId, S, D, o) {
    const ca = o.ca !== undefined ? o.ca : 1;
    const p1 = o.p1 !== undefined ? o.p1 : 1;
    const p2 = o.p2 !== undefined ? o.p2 : 0;
    const Crgb = o.Crgb || [1, 1, 1];
    const sa = S[3];

    if (modeId === 100) return [o.Crgb ? o.Crgb[0] : 1, o.Crgb ? o.Crgb[1] : 1, o.Crgb ? o.Crgb[2] : 1, ca];

    const m = BY_ID.get(modeId);
    if (!m) throw new Error('unknown blend mode ' + modeId);
    const rgb = m.js(S, D, ca, sa, p1, p2, Crgb);
    const a = m.fam === 'nexl'
      ? 1 + p1 * (D[3] - 1)
      : ca * sa + p1 * (D[3] - ca * sa);
    return [rgb[0], rgb[1], rgb[2], a];
  }

  GAL.blend = {
    MODES, BY_ID, ORDER, HW, DODGE_BLACK, PREMUL_LIGHT_MODES,
    describe, fragmentSource, VERTEX_SRC, refPixel, ALPHA_GLSL, HAZE_GLSL,
  };
})(window.GAL);
