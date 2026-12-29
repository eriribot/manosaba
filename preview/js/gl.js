'use strict';
/* =====================================================================
 * gl.js — 极薄 WebGL2 封装（方案 2 的全部“引擎”就是这一层）
 *   - program 缓存：一个 MODE 一个 program（对照原版 24 个 PS）
 *   - RenderTarget：RGBA8 纹理 + FBO，做 ping-pong 的 D（backdrop）
 *   - 动态 quad（4 顶点 TRIANGLE_STRIP），顶点变换在 CPU 上算 NDC
 *   - 纹理上传：canvas → RGBA8，FLIP_Y 使 v=0 对应图像底行（GL 习惯）
 *   - 硬件 blend 快路径（对照移植壳 BlendStates 的 14 项）
 * 无外部依赖。
 * ===================================================================== */
window.GAL = window.GAL || {};
(function (GAL) {
  const BLEND = GAL.blend;

  /* ------------------------------------------------------------------ */
  /* RenderTarget                                                       */
  /* ------------------------------------------------------------------ */
  class RenderTarget {
    constructor(gfx, w, h, opts) {
      this.gfx = gfx;
      this.w = w;
      this.h = h;
      this.tex = gfx.gl.createTexture();
      const gl = gfx.gl;
      gl.bindTexture(gl.TEXTURE_2D, this.tex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      const filter = opts && opts.nearest ? gl.NEAREST : gl.LINEAR;
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      this.fbo = gl.createFramebuffer();
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.fbo);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.tex, 0);
      const st = gl.checkFramebufferStatus(gl.FRAMEBUFFER);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      if (st !== gl.FRAMEBUFFER_COMPLETE) throw new Error('FBO incomplete: ' + st);
    }
    dispose() {
      const gl = this.gfx.gl;
      gl.deleteFramebuffer(this.fbo);
      gl.deleteTexture(this.tex);
    }
  }

  /* ------------------------------------------------------------------ */
  /* Gfx                                                                */
  /* ------------------------------------------------------------------ */
  class Gfx {
    constructor(canvas) {
      const attrs = {
        alpha: false,
        antialias: false,
        depth: false,
        stencil: false,
        premultipliedAlpha: false,
        preserveDrawingBuffer: false,
        powerPreference: 'high-performance',
        desynchronized: false,
      };
      const gl = canvas.getContext('webgl2', attrs);
      if (!gl) throw new Error('WebGL2 不可用');
      this.gl = gl;
      this.canvas = canvas;
      this.programs = new Map();
      this.texCache = new Map();
      this.timerExt = gl.getExtension('EXT_disjoint_timer_query_webgl2');
      this.debugExt = gl.getExtension('WEBGL_debug_renderer_info');
      this.anisoExt = gl.getExtension('EXT_texture_filter_anisotropic')
        || gl.getExtension('WEBKIT_EXT_texture_filter_anisotropic');
      this.maxAniso = this.anisoExt ? gl.getParameter(this.anisoExt.MAX_TEXTURE_MAX_ANISOTROPY_EXT) : 1;
      this.vbo = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, this.vbo);
      gl.bufferData(gl.ARRAY_BUFFER, 8 * 4 * 4, gl.DYNAMIC_DRAW);   // 4 verts × (pos2 + uv2)
      this.info = this._probeInfo();
    }

    _probeInfo() {
      const gl = this.gl;
      const dbg = this.debugExt;
      return {
        vendor: dbg ? gl.getParameter(dbg.UNMASKED_VENDOR_WEBGL) : gl.getParameter(gl.VENDOR),
        renderer: dbg ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER),
        version: gl.getParameter(gl.VERSION),
        shadingLanguage: gl.getParameter(gl.SHADING_LANGUAGE_VERSION),
        maxTexture: gl.getParameter(gl.MAX_TEXTURE_SIZE),
        timer: !!this.timerExt,
      };
    }

    /* ---------- program ---------- */
    program(key, build) {
      let p = this.programs.get(key);
      if (p) return p;
      const gl = this.gl;
      const src = build();
      const vs = this._shader(gl.VERTEX_SHADER, src.vert, key + ':vs');
      const fs = this._shader(gl.FRAGMENT_SHADER, src.frag, key + ':fs');
      const prog = gl.createProgram();
      gl.attachShader(prog, vs);
      gl.attachShader(prog, fs);
      gl.bindAttribLocation(prog, 0, 'a_pos');
      gl.bindAttribLocation(prog, 1, 'a_uv');
      gl.linkProgram(prog);
      if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
        const log = gl.getProgramInfoLog(prog);
        throw new Error('link failed ' + key + ': ' + log);
      }
      gl.deleteShader(vs);
      gl.deleteShader(fs);
      p = { prog, uni: new Map(), slots: this._uniformSlots(prog) };
      this.programs.set(key, p);
      return p;
    }

    _shader(type, src, tag) {
      const gl = this.gl;
      const sh = gl.createShader(type);
      gl.shaderSource(sh, src);
      gl.compileShader(sh);
      if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
        const log = gl.getShaderInfoLog(sh);
        gl.deleteShader(sh);
        throw new Error('compile failed ' + tag + ':\n' + log + '\n---\n' + numberLines(src));
      }
      return sh;
    }

    /** 活动 uniform 清单（名字 -> 类型/长度），用于「未显式赋值就清零」，杜绝上一帧残留 */
    _uniformSlots(prog) {
      const gl = this.gl;
      const n = gl.getProgramParameter(prog, gl.ACTIVE_UNIFORMS);
      const out = [];
      for (let i = 0; i < n; i++) {
        const info = gl.getActiveUniform(prog, i);
        if (!info) continue;
        const name = info.name.replace(/\[0\]$/, '');
        out.push({ name: name, type: info.type, size: info.size });
      }
      return out;
    }

    passProgram(modeId) {
      return this.program('m' + modeId, () => ({ vert: BLEND.VERTEX_SRC, frag: BLEND.fragmentSource(modeId) }));
    }

    /** 预乘拷贝（blit / 模式墙格子用），不带 24 模式的 blend 公式 */
    copyProgram() {
      return this.program('__copy', () => ({
        vert: BLEND.VERTEX_SRC,
        frag: `#version 300 es
precision highp float;
uniform sampler2D u_tex;
uniform vec4 u_color;
in vec2 v_uv;
out vec4 o_color;
void main()
{
    vec4 t = texture(u_tex, v_uv);
    o_color = vec4(t.rgb * u_color.a, t.a * u_color.a);
}
`,
      }));
    }

    /* ---------- texture ---------- */
    texture(key, source, opts) {
      const premul = !!(opts && opts.premul);
      const near = !!(opts && opts.nearest);
      const wantMip = !near && (!opts || opts.mipmap !== false);
      const cacheKey = key + (premul ? ':pm' : '') + (near ? ':nn' : '');
      if (this.texCache.has(cacheKey)) return this.texCache.get(cacheKey);
      const gl = this.gl;
      const tex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, opts && opts.flipY === false ? false : true);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, premul);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, source);
      if (wantMip) {
        gl.generateMipmap(gl.TEXTURE_2D);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
        if (this.anisoExt) {
          gl.texParameterf(gl.TEXTURE_2D, this.anisoExt.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(4, this.maxAniso));
        }
      } else {
        const f = near ? gl.NEAREST : gl.LINEAR;
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, f);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, f);
      }
      const wrap = opts && opts.repeat ? gl.REPEAT : gl.CLAMP_TO_EDGE;
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrap);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
      const sw = source.width || source.videoWidth || 1;
      const sh = source.height || source.videoHeight || 1;
      const rec = { tex, w: sw, h: sh };
      this.texCache.set(cacheKey, rec);
      return rec;
    }

    /** 从缓存里彻底删掉一张纹理（含 :pm / :nn 变体），必须真的调用 gl.deleteTexture */
    evictTexture(key) {
      const gl = this.gl;
      let n = 0;
      for (const ck of Array.from(this.texCache.keys())) {
        if (ck === key || ck.indexOf(key + ':') === 0) {
          const rec = this.texCache.get(ck);
          if (rec && rec.tex) { gl.deleteTexture(rec.tex); n++; }
          this.texCache.delete(ck);
        }
      }
      return n;
    }
    textureCount() { return this.texCache.size; }

    /* ---------- target ---------- */
    target(w, h, opts) { return new RenderTarget(this, w, h, opts); }

    bindTarget(rt, vp) {
      const gl = this.gl;
      if (rt) {
        gl.bindFramebuffer(gl.FRAMEBUFFER, rt.fbo);
        gl.viewport(0, 0, rt.w, rt.h);
      } else {
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
        if (vp) gl.viewport(vp[0], vp[1], vp[2], vp[3]);
        else gl.viewport(0, 0, this.canvas.width, this.canvas.height);
      }
    }

    /** 从 TypedArray 上传纹理（自检图案、基准测试用；不做 FLIP_Y） */
    textureFromData(key, data, w, h, opts) {
      if (this.texCache.has(key)) return this.texCache.get(key);
      const gl = this.gl;
      const tex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, data);
      const near = !!(opts && opts.nearest);
      const f = near ? gl.NEAREST : gl.LINEAR;
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, f);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, f);
      const wrap = opts && opts.repeat ? gl.REPEAT : gl.CLAMP_TO_EDGE;
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrap);
      const rec = { tex, w, h };
      this.texCache.set(key, rec);
      return rec;
    }

    /** 单通道 R8 纹理（STEC 调色 LUT 用：256 × 243 = 81 模式 × 3 通道） */
    textureR8(key, data, w, h) {
      if (this.texCache.has(key)) return this.texCache.get(key);
      const gl = this.gl;
      const tex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
      gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, w, h, 0, gl.RED, gl.UNSIGNED_BYTE, data);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      const rec = { tex, w, h };
      this.texCache.set(key, rec);
      return rec;
    }

    /** 像素裁剪（StageRuntime.ToScissor）：rect = [x, y(左上), w, h]，单位 = 目标 RT 像素 */
    setScissor(rt, rect) {
      const gl = this.gl;
      if (!rect) { gl.disable(gl.SCISSOR_TEST); return; }
      const H = rt ? rt.h : this.canvas.height;
      const W = rt ? rt.w : this.canvas.width;
      const x = Math.max(0, Math.min(W, Math.round(rect[0])));
      const y = Math.max(0, Math.min(H, Math.round(rect[1])));
      const right = Math.max(0, Math.min(W, Math.round(rect[0] + rect[2])));
      const bottom = Math.max(0, Math.min(H, Math.round(rect[1] + rect[3])));
      const w = Math.max(0, right - x);
      const h = Math.max(0, bottom - y);
      gl.enable(gl.SCISSOR_TEST);
      /* WebGL 视口原点在左下：把「左上角 y」翻成「左下角 y」 */
      gl.scissor(x, Math.max(0, H - (y + h)), w, h);
    }
    clearScissor() { this.gl.disable(this.gl.SCISSOR_TEST); }

    clear(rt, rgba) {
      const gl = this.gl;
      this.bindTarget(rt);
      gl.disable(gl.BLEND);
      gl.disable(gl.DEPTH_TEST);
      gl.colorMask(true, true, true, true);
      gl.clearColor(rgba[0], rgba[1], rgba[2], rgba[3] === undefined ? 1 : rgba[3]);
      gl.clear(gl.COLOR_BUFFER_BIT);
    }

    /* ---------- uniforms ---------- */
    _uniformLoc(p, name) {
      let loc = p.uni.get(name);
      if (loc === undefined) {
        loc = this.gl.getUniformLocation(p.prog, name);
        p.uni.set(name, loc);
      }
      return loc;
    }

    setUniforms(p, u) {
      const gl = this.gl;
      gl.useProgram(p.prog);
      // 采样器各自占一个纹理单元（u_tex → unit 0, u_backdrop → unit 1 …）
      const samplers = [];
      for (const name in u) {
        const val = u[name];
        if (val && val.tex) samplers.push([name, val]);
      }
      let unit = 0;
      for (const [name, val] of samplers) {
        const loc = this._uniformLoc(p, name);
        if (loc === null) continue;
        gl.activeTexture(gl.TEXTURE0 + unit);
        gl.bindTexture(gl.TEXTURE_2D, val.tex);
        gl.uniform1i(loc, unit);
        unit++;
      }
      for (const name in u) {
        const val = u[name];
        if (val && val.tex) continue;
        const loc = this._uniformLoc(p, name);
        if (loc === null) continue;
        if (typeof val === 'number') gl.uniform1f(loc, val);
        else if (typeof val === 'boolean') gl.uniform1i(loc, val ? 1 : 0);
        else if (val instanceof Float32Array || Array.isArray(val)) {
          if (val.length === 2) gl.uniform2fv(loc, val);
          else if (val.length === 3) gl.uniform3fv(loc, val);
          else if (val.length === 4) gl.uniform4fv(loc, val);
          else if (val.length === 9) gl.uniformMatrix3fv(loc, false, val instanceof Float32Array ? val : new Float32Array(val));
          else if (val.length === 16) gl.uniformMatrix4fv(loc, false, val instanceof Float32Array ? val : new Float32Array(val));
          else gl.uniform1fv(loc, val);
        }
      }
      /* 未显式赋值的 uniform 一律清零：否则会沿用上一个 draw 留下的值
         （例如 copy 直通 pass 会误吃上一层的 u_color / u_g1）。 */
      if (p.slots) {
        const zero = z => (z === 0 ? 0 : 0.001);
        for (const s of p.slots) {
          if (u && u[s.name] !== undefined) continue;
          const loc = this._uniformLoc(p, s.name);
          if (loc === null) continue;
          switch (s.type) {
            case gl.FLOAT: gl.uniform1f(loc, zero(0)); break;
            case gl.FLOAT_VEC2: gl.uniform2f(loc, 0, 0); break;
            case gl.FLOAT_VEC3: gl.uniform3f(loc, 0, 0, 0); break;
            case gl.FLOAT_VEC4: gl.uniform4f(loc, 0, 0, 0, 0); break;
            case gl.INT: case gl.BOOL: case gl.SAMPLER_2D: case gl.SAMPLER_CUBE: case gl.INT_SAMPLER_2D:
              gl.uniform1i(loc, 0); break;
            case gl.INT_VEC2: case gl.BOOL_VEC2: gl.uniform2i(loc, 0, 0); break;
            case gl.INT_VEC3: case gl.BOOL_VEC3: gl.uniform3i(loc, 0, 0, 0); break;
            case gl.INT_VEC4: case gl.BOOL_VEC4: gl.uniform4i(loc, 0, 0, 0, 0); break;
            case gl.FLOAT_MAT3: gl.uniformMatrix3fv(loc, false, new Float32Array(9)); break;
            case gl.FLOAT_MAT4: gl.uniformMatrix4fv(loc, false, new Float32Array(16)); break;
            case gl.FLOAT_MAT2: gl.uniformMatrix2fv(loc, false, new Float32Array(4)); break;
            case gl.FLOAT_MAT2x3: case gl.FLOAT_MAT2x4: case gl.FLOAT_MAT3x2:
            case gl.FLOAT_MAT3x4: case gl.FLOAT_MAT4x2: case gl.FLOAT_MAT4x3:
              gl.uniformMatrix4fv(loc, false, new Float32Array(16)); break;
            default: gl.uniform1f(loc, 0); break;
          }
        }
      }
    }

    /* ---------- blend ---------- */
    applyHwBlend(hw) {
      const gl = this.gl;
      if (!hw) { gl.disable(gl.BLEND); return; }
      gl.enable(gl.BLEND);
      const equations = { ADD: gl.FUNC_ADD, MIN: gl.MIN, MAX: gl.MAX };
      gl.blendEquationSeparate(equations[hw.eq || 'ADD'], equations[hw.alphaEq || 'ADD']);
      if (hw.color) {
        gl.blendFuncSeparate(
          gl[hw.color[0]], gl[hw.color[1]],
          gl[hw.alpha ? hw.alpha[0] : 'ZERO'], gl[hw.alpha ? hw.alpha[1] : 'ONE']
        );
      } else {
        gl.blendFuncSeparate(gl.ONE, gl.ZERO, gl.ZERO, gl.ONE);
      }
    }

    /* ---------- draw ---------- */
    /** verts: Float32Array(16) = [x,y,u,v] × 4 in NDC（左下→右下→左上→右上） */
    draw(rt, p, verts, uniforms, hwBlend, vp, primitive = this.gl.TRIANGLE_STRIP) {
      const gl = this.gl;
      this.bindTarget(rt, vp);
      gl.useProgram(p.prog);
      if (uniforms) this.setUniforms(p, uniforms);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.vbo);
      if (primitive === gl.TRIANGLES) gl.bufferData(gl.ARRAY_BUFFER, verts, gl.DYNAMIC_DRAW);
      else gl.bufferSubData(gl.ARRAY_BUFFER, 0, verts);
      gl.enableVertexAttribArray(0);
      gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 16, 0);
      gl.enableVertexAttribArray(1);
      gl.vertexAttribPointer(1, 2, gl.FLOAT, false, 16, 8);
      this.applyHwBlend(hwBlend);
      gl.drawArrays(primitive, 0, verts.length / 4);
      gl.disableVertexAttribArray(0);
      gl.disableVertexAttribArray(1);
    }

    /** 全屏 pass：读 src.tex 为 u_tex，backdrop 可选 */
    fullscreen(rt, modeId, uniforms, opts) {
      const p = this.passProgram(modeId);
      const V = fullscreenVerts(opts && opts.flipY);
      this.draw(rt, p, V, uniforms, opts && opts.hwBlend);
    }

    readPixels(rt) {
      const gl = this.gl;
      const buf = new Uint8Array(rt.w * rt.h * 4);
      this.bindTarget(rt);
      gl.readPixels(0, 0, rt.w, rt.h, gl.RGBA, gl.UNSIGNED_BYTE, buf);
      return buf;
    }

    /* ---------- 计时 ---------- */
    beginTimer() {
      if (!this.timerExt) return null;
      const gl = this.gl;
      const q = gl.createQuery();
      gl.beginQuery(this.timerExt.TIME_ELAPSED_EXT, q);
      return q;
    }
    endTimer(q) {
      if (!q) return Promise.resolve(null);
      const gl = this.gl;
      const ext = this.timerExt;
      gl.endQuery(ext.TIME_ELAPSED_EXT);
      return new Promise((resolve) => {
        const poll = () => {
          const disjoint = gl.getParameter(ext.GPU_DISJOINT_EXT);
          const avail = gl.getQueryParameter(q, gl.QUERY_RESULT_AVAILABLE);
          if (disjoint) { gl.deleteQuery(q); resolve(null); return; }
          if (avail) {
            const ns = gl.getQueryParameter(q, gl.QUERY_RESULT);
            gl.deleteQuery(q);
            resolve(ns / 1e6);
          } else {
            setTimeout(poll, 4);
          }
        };
        poll();
      });
    }
  }

  function numberLines(s) {
    return s.split('\n').map((l, i) => String(i + 1).padStart(3) + ' | ' + l).join('\n');
  }

  /** 全屏 quad（NDC 覆盖 -1..1）；uv 与 NDC 同向（v=0 底） */
  function fullscreenVerts(flipY) {
    const v0 = flipY ? 1 : 0;
    const v1 = flipY ? 0 : 1;
    return new Float32Array([
      -1, -1, 0, v0,
      1, -1, 1, v0,
      -1, 1, 0, v1,
      1, 1, 1, v1,
    ]);
  }

  /**
   * 由目标矩形生成 4 顶点（像素坐标，原点左上，y 向下）→ NDC
   * corners: 已含旋转的 4 个角（TL, TR, BL, BR），按 uv 对应
   */
  function quadVerts(corners, viewW, viewH, uv) {
    // 顶点顺序：BL, BR, TL, TR（TRIANGLE_STRIP）
    // uv = [u0, v0, u1, v1]（v0 为底边）；缺省整张贴图 0,0,1,1 —— _STCH 的 Crop 窗口就靠它
    const ndc = (x, y) => [(x / viewW) * 2 - 1, 1 - (y / viewH) * 2];
    const u0 = uv ? uv[0] : 0, v0 = uv ? uv[1] : 0, u1 = uv ? uv[2] : 1, v1 = uv ? uv[3] : 1;
    const TL = corners.TL, TR = corners.TR, BL = corners.BL, BR = corners.BR;
    const bl = ndc(BL[0], BL[1]);
    const br = ndc(BR[0], BR[1]);
    const tl = ndc(TL[0], TL[1]);
    const tr = ndc(TR[0], TR[1]);
    return new Float32Array([
      bl[0], bl[1], u0, v0,
      br[0], br[1], u1, v0,
      tl[0], tl[1], u0, v1,
      tr[0], tr[1], u1, v1,
    ]);
  }

  GAL.gfx = { Gfx, RenderTarget, fullscreenVerts, quadVerts };
})(window.GAL);
