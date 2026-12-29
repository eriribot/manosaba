'use strict';

window.GAL = window.GAL || {};
(function (GAL) {
  const width = 1000, height = 1440;

  function makeCanvas(w, h) {
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    return canvas;
  }

  function appearanceKeys(appearance) {
    return (Array.isArray(appearance) ? appearance : [appearance])
      .flatMap(value => String(value ?? '').split(','))
      .map(key => key.trim()).filter(Boolean);
  }

  function correctedKeys(actor, appearance) {
    const keys = appearanceKeys(appearance);
    if (!actor?.repairs) return keys;
    return keys.flatMap((key, index) => {
      let replacement = actor.repairs[key];
      if (replacement && typeof replacement === 'object') {
        // Meruru uses "Normal" with both heads. The arm, eyes and mouth following it
        // identify the prefab preset unambiguously on the two affected lines.
        const later = keys.slice(index + 1);
        const match = Object.keys(replacement).find(cue => cue.split(',').every(part => later.includes(part)));
        replacement = replacement[match];
      }
      return replacement ? appearanceKeys(replacement) : [key];
    });
  }

  function under(path, group) {
    return !group || path === group || path.startsWith(group + '/');
  }

  function groupOf(path) {
    const lastSlash = path.lastIndexOf('/');
    return lastSlash < 0 ? '' : path.slice(0, lastSlash);
  }

  // Compile the prefab composition map once. Each expression acts on all
  // descendant renderers, including a whole group when its layer is omitted.
  function compile(actor, expression, stack) {
    if (actor.compiled.has(expression)) return actor.compiled.get(expression);
    if (stack.has(expression)) throw new Error('Recursive composition: ' + expression);
    let ops = [];
    if (Object.hasOwn(actor.map, expression)) {
      const visiting = new Set([...stack, expression]);
      for (const key of appearanceKeys(actor.map[expression])) {
        const nested = compile(actor, key, visiting);
        if (nested) ops.push(...nested);
      }
    } else {
      const parts = expression.match(/^(.*?)([>+\-])([^/>+\-]*)$/);
      if (!parts && !expression.includes('/')) return null;
      const [, group, operator, leaf] = parts || ['', expression, '+', ''];
      const target = leaf ? [group, leaf].filter(Boolean).join('/') : group;
      const siblings = leaf ? group : groupOf(group);
      if (!actor.layers.some(layer => under(layer.path, target))) return null;
      actor.layers.forEach((layer, index) => {
        if (under(layer.path, target)) ops.push([index, operator !== '-']);
        else if (operator === '>' && under(layer.path, siblings)) ops.push([index, false]);
      });
    }
    actor.compiled.set(expression, ops);
    return ops;
  }

  function selectLayers(actor, keys) {
    if (!actor.compiled) actor.compiled = new Map();
    const last = actor.previous;
    const extendsLast = last && last.keys.length <= keys.length &&
      last.keys.every((key, i) => key === keys[i]);
    const flags = extendsLast ? last.flags.slice() : actor.layers.map(layer => Boolean(layer.on));
    const unknown = new Set(extendsLast ? last.unknown : []);
    const changes = extendsLast ? keys.slice(last.keys.length) : [...appearanceKeys(actor.default), ...keys];
    for (const key of changes) {
      const ops = compile(actor, key, new Set());
      if (!ops) unknown.add(key);
      else for (const [index, enabled] of ops) flags[index] = enabled;
    }
    actor.previous = {keys, flags, unknown};
    return {indices: flags.flatMap((on, index) => on ? [index] : []), unknown: [...unknown]};
  }

  // Native scripts also set individual eyes, mouths, complexions and second heads.
  // These indices refer only to the local prefab's original head and facial renderers.
  const faceLayer = path => /^(?:[^/]+\/)(?:Head\d*|Facial\d*|ClippingMask_Facial[^/]*)(?:\/|$)/.test(path);
  function restoreFace(actor,snapshot) {
    if (!actor?.layers || !Array.isArray(snapshot) || snapshot.length>64 ||
      !snapshot.every(i=>Number.isInteger(i) && actor.layers[i] && faceLayer(actor.layers[i].path))) return [];
    const desired=new Set(snapshot), initial=new Set(selectLayers(actor,[]).indices);
    return actor.layers.flatMap(({path},i)=>{
      if (!faceLayer(path) || initial.has(i)===desired.has(i)) return [];
      const n=path.lastIndexOf('/');
      return path.slice(0,n)+(desired.has(i)?'+':'-')+path.slice(n+1);
    });
  }

  function drawLayer(context, stencil, layer, image) {
    const [x, y, w, h] = layer.rect;
    context.globalCompositeOperation = layer.blend || 'source-over';
    if (!layer.write && !layer.test && !layer.color) {
      context.drawImage(image, x, y, w, h);
      return;
    }

    // Only read the covered rectangle. The material's stencil LessEqual test
    // compares the reference against the CURRENT buffer, and Replace writes it.
    const left = Math.max(0, Math.floor(x)), top = Math.max(0, Math.floor(y));
    const right = Math.min(width, Math.ceil(x + w)), bottom = Math.min(height, Math.ceil(y + h));
    if (left >= right || top >= bottom) return;
    const patch = makeCanvas(right - left, bottom - top);
    const ctx = patch.getContext('2d', {willReadFrequently: true});
    ctx.drawImage(image, x - left, y - top, w, h);
    const pixels = ctx.getImageData(0, 0, patch.width, patch.height);
    const rgba = pixels.data;
    const [r, g, b, a] = layer.color || [1, 1, 1, 1];
    const cutoff = (layer.cutoff || 0) * 255;
    for (let row = 0; row < patch.height; row++) {
      let cell = (top + row) * width + left;
      for (let col = 0; col < patch.width; col++, cell++) {
        const i = (row * patch.width + col) * 4;
        const alpha = rgba[i + 3] * a;
        if (!alpha || alpha < cutoff || (layer.test && layer.test > stencil[cell])) {
          rgba[i + 3] = 0;
          continue;
        }
        if (layer.write) stencil[cell] = layer.write;
        if (layer.color) {
          rgba[i] *= r;
          rgba[i + 1] *= g;
          rgba[i + 2] *= b;
          rgba[i + 3] = alpha;
        }
      }
    }
    ctx.putImageData(pixels, 0, 0);
    context.drawImage(patch, left, top);
  }

  class Composer {
    constructor({metadataUrl, charactersUrl}) {
      this.metadataUrl = new URL(metadataUrl, document.baseURI);
      this.charactersUrl = new URL(charactersUrl.replace(/\/?$/, '/'), document.baseURI);
      this.images = new Map();
      this.imageBytes = 0;
      this.pendingImages = new Map();
      this.pendingResults = new Map();
      this.unavailableCovers = new Set();
      this.results = new Map();
    }

    async catalog() {
      if (!this.metadata) {
        this.metadata = fetch(this.metadataUrl).then(async response => {
          if (!response.ok) throw new Error('Character metadata: HTTP ' + response.status);
          const catalog = await response.json();
          if (catalog.version !== 1) throw new Error('Unknown character metadata version');
          this.characters=catalog.characters;
          return this.characters;
        }).catch(error => { this.metadata = null; throw error; });
      }
      return this.metadata;
    }

    faceDetail(id,keys,reference) {
      const actor=this.characters?.[id.toLowerCase()];
      if (!actor?.layers) return;
      const selected=keys=>selectLayers(actor,keys).indices.filter(i=>faceLayer(actor.layers[i].path));
      const current=selected(keys), named=selected(reference);
      if (current.length===named.length && current.every((n,i)=>n===named[i])) return;
      return {on:current,...(current.some(i=>/\/(?:Head|Facial)02\//.test(actor.layers[i].path)) && {angle:2})};
    }

    async image(url) {
      const key = url.href;
      if (this.images.has(key)) {
        const hit = this.images.get(key);
        this.images.delete(key);
        this.images.set(key, hit);
        return hit;
      }
      if (this.pendingImages.has(key)) return this.pendingImages.get(key);
      const promise = new Promise((resolve, reject) => {
        const image = new Image();
        image.onload = () => resolve(image);
        image.onerror = () => reject(new Error('Cannot load character image: ' + key));
        image.src = key;
      }).then(image => {
        this.images.set(key, image);
        this.imageBytes += image.naturalWidth * image.naturalHeight * 4;
        while (this.imageBytes > 96 * 1024 * 1024 && this.images.size > 1) {
          const [first, oldest] = this.images.entries().next().value;
          this.images.delete(first);
          this.imageBytes -= oldest.naturalWidth * oldest.naturalHeight * 4;
        }
        return image;
      }).finally(() => this.pendingImages.delete(key));
      this.pendingImages.set(key, promise);
      return promise;
    }

    spriteUrl(actorId, name) {
      return new URL(encodeURIComponent(actorId) + '/' + encodeURIComponent(name) + '.png', this.charactersUrl);
    }

    // Optional whole portraits use the original camera and do not add a second
    // set of arms. Read the separate index only on the first explicit cover cue.
    async coverOverride(id) {
      this.extras ??= fetch(new URL('manosaba-characters-extra.json', this.metadataUrl), {cache:'no-cache'})
        .then(response => response.ok ? response.json() : null)
        .then(data => data?.version === 1 ? data : null)
        .catch(() => null);
      const catalog = await this.extras;
      const file = catalog?.characters?.[id]?.YandereCover;
      if (file !== 'Custom/Characters/' + id + '/YandereCover.png') return null;
      const url = new URL(file, this.metadataUrl);
      // The Tavern caches PNGs for a week. Supersede a previous matte immediately.
      if (/^[a-f0-9]{16}$/.test(catalog.revision)) url.searchParams.set('v',catalog.revision);
      const image = await this.image(url);
      const [w,h] = id === 'yuki' ? [2368,3776] : [width,height];
      if (image.naturalWidth !== w || image.naturalHeight !== h) throw Error('Unexpected portrait size: ' + file);
      return image;
    }

    async paint(id, layers) {
      const images = await Promise.all(layers.map(layer => this.image(
        layer.part ? new URL(layer.part, this.metadataUrl) : this.spriteUrl(id, layer.image)
      )));
      const canvas = makeCanvas(width, height);
      const ctx = canvas.getContext('2d');
      const stencil = new Uint8Array(width * height);
      layers.forEach((layer, i) => drawLayer(ctx, stencil, layer, images[i]));
      return canvas;
    }

    async compose(actorId, appearance = []) {
      const id = String(actorId).toLowerCase();
      const actor = (await this.catalog())[id];
      if (!actor) throw new Error('Unknown character: ' + actorId);
      const keys = correctedKeys(actor, appearance);
      const cover = keys.length===1 && keys[0]==='YandereCover' && (Boolean(actor.layers) || id==='yuki');
      if (actor.sprites && !cover) {
        const name = keys.at(-1) || actor.sprites[0];
        if (!actor.sprites.includes(name)) throw new Error('Unknown character sprite: ' + id + '.' + name);
        const canvas = await this.image(this.spriteUrl(id, name));
        return {canvas, w: canvas.naturalWidth, h: canvas.naturalHeight, key: id + ':' + name,
          layered: false, frame: actor.spriteFrames?.[name], unknown: []};
      }
      const {indices, unknown} = cover ? {unknown:[]} : selectLayers(actor, keys);
      let key = id + ':' + (cover ? 'YandereCover' : indices.join(','));
      if (cover) {
        try {
          const image = await this.coverOverride(id);
          if (image) {
            this.unavailableCovers.delete(id);
            return {canvas:image, w:image.naturalWidth, h:image.naturalHeight, key,
              layered:Boolean(actor.layers), unknown, ...(id==='yuki' && {frame:actor.spriteFrames['7']})};
          }
        } catch (error) {
          // Keep a distinct texture identity so a successful retry replaces the fallback.
          key += ':parts';
          console.warn('Using original pieces for ' + id, error);
        }
      }
      let canvas = this.results.get(key);
      if (!canvas) {
        if (!this.pendingResults.has(key)) {
          const render = cover
            ? import('./manosaba-cover.js').then(m=>m.composeCover(this,actor,id,selectLayers))
            : this.paint(id, indices.map(i => actor.layers[i]));
          const result = render.finally(() => this.pendingResults.delete(key));
          this.pendingResults.set(key, result);
        }
        try {
          canvas = await this.pendingResults.get(key);
        } catch (error) {
          // A missing optional pose must not hide the speaker on an older installation.
          if (!cover) throw error;
          console.warn('Cannot assemble '+key+', showing the resting pose.',error);
          this.unavailableCovers.add(id);
          return this.compose(id, id==='yuki' ? ['16'] : []);
        }
      }
      if (cover) this.unavailableCovers.delete(id);
      this.results.delete(key);
      this.results.set(key, canvas);
      if (this.results.size > 12) this.results.delete(this.results.keys().next().value);
      return {canvas, w: canvas.width, h: canvas.height, key, layered: Boolean(actor.layers), unknown,
        ...(actor.sprites && {frame:actor.spriteFrames['16']})};
    }
  }

  // Return the assembled image's rectangle in actor-local world units. The
  // layered portrait camera's 1:2 capture aspect is independently observable
  // on the non-centred native Hiro pivot (see the two-actor registration).
  function portraitPlane(geometry, frameWidth, frameHeight, overridePivot) {
    const [px,py] = overridePivot || geometry.pivot;
    const scale = geometry.scale ?? 1;
    if (geometry.plane) {
      const [left,bottom,w,h] = geometry.plane;
      const cameraHeight = geometry.cameraHeight;
      const cameraWidth = cameraHeight / 2;
      return [(left - (px - .5) * cameraWidth) * scale,
        (bottom - (py - .5) * cameraHeight) * scale, w * scale, h * scale];
    }
    const w = frameWidth * scale / geometry.ppu, h = frameHeight * scale / geometry.ppu;
    return [-px * w,-py * h,w,h];
  }

  GAL.manosabaCharacter = {Composer, correctedKeys, portraitPlane, restoreFace};
})(window.GAL);
