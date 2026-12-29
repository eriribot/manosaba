/* Manosaba's 2560 × 1440 art direction on the original 1920 × 1080 WebGL stage. */
(() => {
  'use strict';
  const GAL = window.GAL;
  const W = 1920, H = 1080;
  const transitionTypes = { fade: 0, radial: 1, dissolve: 2, flash: 3 };
  let instance = 0;

  function ease(t, name) {
    if (name === 'EaseOutQuad') return 1 - (1 - t) ** 2;
    if (name === 'EaseOutBack') return 1 + 2.70158 * (t - 1) ** 3 + 1.70158 * (t - 1) ** 2;
    return t;
  }

  function solid(color) {
    const image = document.createElement('canvas');
    image.width = image.height = 1;
    const ctx = image.getContext('2d');
    ctx.fillStyle = color;
    ctx.fillRect(0, 0, 1, 1);
    return image;
  }

  const decodedImages = new Map();
  const pendingImages = new Map();
  async function loadImage(url) {
    if (decodedImages.has(url)) {
      const hit = decodedImages.get(url);
      decodedImages.delete(url);
      decodedImages.set(url, hit);
      return hit;
    }
    if (pendingImages.has(url)) return pendingImages.get(url);
    const task = (async () => {
      const image = new Image();
      image.src = url;
      await image.decode();
      decodedImages.set(url, image);
      if (decodedImages.size > 16) decodedImages.delete(decodedImages.keys().next().value);
      return image;
    })().finally(() => pendingImages.delete(url));
    pendingImages.set(url, task);
    return task;
  }

  function initialPose(id, kind) {
    const middle = id.endsWith('-Middle');
    // A cut-in's backdrop must cover the portraits from the preceding shot.
    let zIndex = 5;
    if (kind === 'background') zIndex = id === 'Overlay' ? 30 : middle ? 10 : 0;
    else if (id.includes('-')) zIndex = middle ? 20 : 100;
    return { posX: 50, posY: 50, x: 0, y: 0,
      scale: 1, rotation: 0, opacity: 1, blur: 0, zIndex };
  }

  function targetPose(previous, options) {
    const pose = { ...previous };
    for (const k of Object.keys(pose)) {
      if (options[k] != null && Number.isFinite(Number(options[k]))) pose[k] = Number(options[k]);
    }
    if (options.position != null && Number.isFinite(Number(options.position))) pose.posX = Number(options.position);
    if (Number.isFinite(options.rotZ)) pose.rotation = -options.rotZ;
    pose.opacity = Math.max(0, Math.min(1, pose.opacity));
    return pose;
  }

  class ManosabaStage {
    constructor(canvas) {
      this.canvas = canvas;
      this.clock = performance;
      canvas.style.width ||= '100%';
      canvas.style.height ||= '100%';
      canvas.style.objectFit = 'contain';
      this.gfx = new GAL.gfx.Gfx(canvas);
      this.stage = new GAL.stage.Stage(this.gfx, {stageW: W, stageH: H, rtW: 16, rtH: 9});
      this.layers = new Map();
      this.camera = {x:0, y:0, zoom:0};
      this.serial = 0;
      this.prefix = 'manosaba:' + (++instance) + ':';
      this.frame = 0;
      this.resize = this.resize.bind(this);
      this.observer = new ResizeObserver(this.resize);
      this.observer.observe(canvas);
      window.addEventListener('resize', this.resize);
      this.resize();
    }

    resize() {
      const rect = this.canvas.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      const dpr = window.devicePixelRatio || 1;
      const units = Math.max(1, Math.min(240, Math.round(Math.min(rect.width / 16, rect.height / 9) * dpr)));
      const width = units * 16, height = units * 9;
      if (width === this.canvas.width && height === this.canvas.height && width === this.stage.rtW) return;
      // A resize replaces Stage's snapshot target. Commit its transition before reallocating it.
      this.endTransition();
      this.canvas.width = width;
      this.canvas.height = height;
      this.stage.resize(width, height);
      this.draw();
    }

    background(url, options = {}) {
      const id = options.id || 'MainBackground';
      if (options.color != null) return this.show(id, 'background', options, 'color:' + options.color, () => solid(options.color));
      if (options.image) return this.show(id, 'background', options, options.key || options.image, () => options.image);
      if (url == null || url === 'Transparent') return this.hide(id, options.duration);
      return this.show(id, 'background', options, url, () => loadImage(url));
    }

    character(id, options = {}) {
      if (options.image) return this.show(id, 'character', options, options.key || options.image, () => options.image);
      if (options.url) return this.show(id, 'character', options, options.url, () => loadImage(options.url));
      return this.update(id, options);
    }

    async show(id, kind, options, source, load) {
      let row = this.layers.get(id);
      if (!row) {
        const used = new Set(Array.from(this.layers.values(), layer => layer.slot));
        let slot = 0;
        while (used.has(slot)) slot++;
        if (slot >= 40) throw new Error('Manosaba stage already has 40 active layer slots');
        row = { id, kind, slot, revision: 0, pose: initialPose(id, kind) };
        this.layers.set(id, row);
      }
      const revision = ++row.revision;
      let mask;
      if (options.maskPath && options.duration > 0) {
        const path = '/resource/UI/Transitions/' + encodeURIComponent(options.maskPath) + '.png';
        this.masks ||= new Map();
        if (!this.masks.has(path)) this.masks.set(path, loadImage(path).then(img => this.gfx.texture(path, img, {mipmap:false})));
        mask = await this.masks.get(path);
        if (!this.current(row, revision)) return false;
      }
      row.skipLoadAnimation = false;
      this.style(row, options);
      const changed = source !== row.source;
      if (changed) {
        const pending = Promise.resolve().then(load);
        row.pending = pending;
        let image;
        try {
          image = await pending;
        } catch (err) {
          if (!this.current(row, revision)) return false;
          row.pending = null;
          if (!row.key) this.remove(row);
          throw err;
        }
        if (!this.current(row, revision)) return false;
        row.pending = null;
        const w = image.naturalWidth || image.width, h = image.naturalHeight || image.height;
        if (!(w > 0 && h > 0)) throw new Error('Empty stage image: ' + id);
        const duration = row.skipLoadAnimation ? 0 : options.duration || 0;
        const useSnapshot = duration > 0 && (options.transition || (row.key && kind === 'background'));
        if (useSnapshot) {
          this.endTransition();
          this.draw();
          this.stage.beginTransition();
        }
        const first = !row.key;
        this.releaseImage(row);
        row.key = this.prefix + (++this.serial);
        row.source = source;
        row.w = w;
        row.h = h;
        row.spriteFrame = options.spriteFrame;
        GAL.assets.override(row.key, {canvas: image, w, h});
        if (first) {
          row.pose = targetPose(row.pose, options);
          if (!useSnapshot && duration > 0) row.pose.opacity = 0;
        }
        // A new main backdrop starts with a centered camera, even if the previous CG was panned.
        const base = id === 'MainBackground' ? initialPose(id, kind) : row.pose;
        const target = targetPose(base, {...options, opacity: options.opacity ?? 1});
        if (options.flipX != null) row.flipX = options.flipX;
        let transition;
        if (useSnapshot) transition = this.startTransition(id, duration, options.transition, mask);
        const moved = this.animate(row, target, duration, options.easing);
        return transition ? (await Promise.all([transition, moved])).every(Boolean) : moved;
      }
      row.pending = null;
      return this.update(id, {...options, opacity: options.opacity ?? 1});
    }

    // Dynamic render targets keep their layer, texture and transform between frames.
    async presentSurface(id, canvas, options={}) {
      const row=this.layers.get(id);
      if(!row?.key || row.source!==canvas || row.w!==canvas.width || row.h!==canvas.height) {
        if(row?.source===canvas)row.source=null;
        return this.background(null,{...options,id,image:canvas,key:canvas});
      }
      const gl=this.gfx.gl;
      gl.activeTexture(gl.TEXTURE0);
      for(const suffix of ['',':pm']){
        const texture=this.gfx.texCache.get(row.key+suffix);
        if(!texture)continue;
        gl.bindTexture(gl.TEXTURE_2D,texture.tex);
        gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL,true);
        gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL,suffix===':pm');
        gl.texSubImage2D(gl.TEXTURE_2D,0,0,0,gl.RGBA,gl.UNSIGNED_BYTE,canvas);
        gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);
      }
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL,false);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL,false);
      this.draw();
      return true;
    }

    current(row, revision) { return this.layers.get(row.id) === row && row.revision === revision; }

    async update(id, options = {}) {
      const row = this.layers.get(id);
      if (!row) return false;
      if (row.pending) {
        const revision = row.revision;
        await row.pending;
        if (!this.current(row, revision)) return false;
      }
      if (!row.key) return false;
      this.style(row, options);
      if (options.flipX != null) row.flipX = options.flipX;
      const target = targetPose(row.motion?.target || row.pose, options);
      return this.animate(row, target, options.duration || 0, options.easing);
    }

    async hide(id, duration = 0) {
      const row = this.layers.get(id);
      if (!row) return false;
      const revision = ++row.revision;
      row.pending = null;
      if (this.transition?.id === id) this.endTransition();
      if (row.key && duration > 0) {
        const done = await this.animate(row, {...row.pose, opacity: 0}, duration);
        if (!done || !this.current(row, revision)) return false;
      }
      this.remove(row);
      this.draw();
      return true;
    }

    releaseImage(row) {
      if (!row.key) return;
      this.gfx.evictTexture(row.key);
      GAL.assets.release(row.key);
      row.key = null;
    }

    remove(row) {
      row.motion?.done(false);
      this.stage.slots.delete(row.slot);
      this.layers.delete(row.id);
      this.releaseImage(row);
    }

    animate(row, target, duration, easing) {
      row.motion?.done(false);
      row.motion = null;
      if (!(duration > 0) || !Object.keys(target).some(k => target[k] !== row.pose[k])) {
        row.pose = target;
        this.draw();
        return Promise.resolve(true);
      }
      const result = new Promise(done => {
        row.motion = {from: {...row.pose}, target, start: this.clock.now(), duration, easing, done};
      });
      this.draw();
      this.requestFrame();
      return result;
    }

    startTransition(id, duration, name, mask) {
      const result = new Promise(done => {
        this.transition = {id, type: mask ? 2 : transitionTypes[name] ?? 0, mask, start: this.clock.now(), duration, progress: 0, done};
      });
      this.requestFrame();
      return result;
    }

    endTransition() {
      this.transition?.done(true);
      this.transition = null;
      this.stage.oldRT = null;
    }

    requestFrame() {
      if (this.frame) return;
      this.frame = requestAnimationFrame(() => {
        this.frame = 0;
        this.tick(this.clock.now());
      });
    }

    tick(t) {
      let moving = false;
      for (const row of this.layers.values()) {
        const motion = row.motion;
        if (!motion) continue;
        const fraction = Math.max(0, Math.min(1, (t - motion.start) / motion.duration));
        if (fraction === 1) {
          row.pose = motion.target;
          row.motion = null;
          motion.done(true);
        } else {
          const progress = ease(fraction, motion.easing);
          for (const key of Object.keys(motion.target)) {
            row.pose[key] = motion.from[key] + (motion.target[key] - motion.from[key]) * progress;
          }
          moving = true;
        }
      }
      if (this.transition) {
        const tr = this.transition;
        tr.progress = Math.max(0, Math.min(1, (t - tr.start) / tr.duration));
        if (tr.progress >= 1) this.endTransition();
        else moving = true;
      }
      this.draw();
      if (moving) this.requestFrame();
    }

    style(row, options) {
      for (const key of ['rgb','pivot','scissor','maskParent','maskById','rectSize','projection']) {
        if (options[key] !== undefined) row[key] = options[key];
      }
    }

    setCamera(pose) {
      Object.assign(this.camera, pose);
      this.draw();
    }
    setShake(id,x,y) {
      if(id==='Camera')this.shake=[x,y];
      else {
        const row=this.layers.get(id);
        if(!row)return;
        row.shake=[x,y];
      }
      this.draw();
    }

    place(row) {
      const mask = this.layers.get(row.maskById);
      if (row.maskById && !mask?.key) {
        this.stage.hide(row.slot);
        return;
      }
      if (row.kind === 'character' && row.maskById) {
        const dash = row.id.lastIndexOf('-');
        const sub = dash > 0 ? row.id.slice(dash + 1) : '';
        if (sub && row.maskById === 'Spawn-MaskingRectangle-' + sub) {
          const panelBg = this.layers.get('MainBackground-' + sub);
          if (panelBg && !panelBg.key) {
            this.stage.hide(row.slot);
            return;
          }
        }
      }
      const p = row.pose, background = row.kind === 'background';
      const frame = row.spriteFrame, frameW = frame?.width ?? row.w, frameH = frame?.height ?? row.h;
      let w, h;
      let [pivotX,pivotY] = row.pivot || row.projection?.pivot || [.5,.5];
      if (background) {
        // Framing uses cover at rest; camera pans can reveal the original overscan.
        const cover = Math.max(W / row.w, H / row.h);
        w = row.w * cover;
        h = row.h * cover;
        if (row.w === 1 && row.h === 1) { w = W; h = H; }
        // MaskingRectangle calculates width from camera height (_calculateWidthBasedOnCameraHeight in Unity).
        if (row.rectSize) { w = H * row.rectSize[0]; h = H * row.rectSize[1]; }
      } else {
        const geometry = row.projection;
        const referenceHeight = geometry?.referenceHeight ?? 1440;
        const screenPixelsPerUnit = H * (geometry?.referencePPU ?? 100) / referenceHeight;
        if (geometry) {
          const [left,bottom,worldWidth,worldHeight] = GAL.manosabaCharacter.portraitPlane(geometry,frameW,frameH,row.pivot);
          pivotX = -left / worldWidth;
          pivotY = -bottom / worldHeight;
          w = worldWidth * screenPixelsPerUnit;
          h = worldHeight * screenPixelsPerUnit;
        } else {
          const ppu = frame?.ppu ?? 100;
          w = frameW * screenPixelsPerUnit / ppu;
          h = frameH * screenPixelsPerUnit / ppu;
        }
      }
      w *= p.scale; h *= p.scale;
      const x = W * p.posX / 100 + p.x + (row.shake?.[0] || 0);
      const y = H * (1 - p.posY / 100) + p.y + (row.shake?.[1] || 0);
      const radians = p.rotation * Math.PI / 180, cos = Math.cos(radians), sin = Math.sin(radians);
      const point = (fx, fy) => {
        if (frame) {
          fx = (frame.left + fx * row.w) / frameW;
          fy = (frame.top + fy * row.h) / frameH;
        }
        const dx = (fx - pivotX) * w * (row.flipX ? -1 : 1);
        const dy = (fy - (1 - pivotY)) * h;
        const z = 1 / Math.max(.08, 1 - this.camera.zoom);
        return [W/2 + (x + dx*cos - dy*sin - W/2 - this.camera.x * 75 - (this.shake?.[0] || 0))*z,
          H/2 + (y + dx*sin + dy*cos - H/2 + this.camera.y * 75 - (this.shake?.[1] || 0))*z];
      };
      this.stage.setSlot(row.slot, {key: row.key, z: p.zIndex, alpha: Math.min(1, Math.max(0, p.opacity)),
        rgb: row.rgb || [1,1,1], scissor: row.scissor || null, maskParent: Boolean(row.maskParent),
        // Opaque black added to the scene preserves its color while Stage builds the alpha silhouette.
        blend: row.maskParent ? 'add' : 'normal', maskBy: mask?.slot ?? -1,
        blur: p.blur, quad: {TL: point(0, 0), TR: point(1, 0), BL: point(0, 1), BR: point(1, 1)}});
    }

    draw() {
      for (const row of this.layers.values()) if (row.key) this.place(row);
      this.stage.render();
      if (this.transition) this.stage.presentTransition(this.transition.progress, this.transition.type, undefined, this.transition.mask);
      else this.stage.present();
    }

    finish() {
      for (const row of this.layers.values()) {
        if (row.pending) row.skipLoadAnimation = true;
      }
      this.tick(Infinity);
    }

    reset() {
      if (this.frame) cancelAnimationFrame(this.frame);
      this.frame = 0;
      this.endTransition();
      for (const row of this.layers.values()) this.remove(row);
      this.camera = {x:0, y:0, zoom:0};
      this.shake=null;
      this.stage.reset();
      this.draw();
    }

    dispose() {
      this.observer.disconnect();
      window.removeEventListener('resize', this.resize);
      this.reset();
      this.gfx.gl.getExtension('WEBGL_lose_context')?.loseContext();
    }
  }

  GAL.ManosabaStage = ManosabaStage;
})();
