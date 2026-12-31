/* Script names are aliases. Only request files actually listed by the extraction indexes. */
(() => {
  'use strict';
  const channels = ['bgm', 'ambient', 'sfx', 'voice'];
  const clamp = value => Number.isFinite(Number(value)) ? Math.min(1, Math.max(0, Number(value))) : 1;
  const statAudioBase = new URL('../assets/dossier/stat-audio/',document.currentScript?.src || new URL('js/manosaba-audio.js',document.baseURI));
  const statClips = new Set(['410','411','412','413','414','415','430','431','432','6a','6b','6c','6d']);

  function stem(path) {
    return String(path || '').split(/[?#]/)[0].split(/[\\/]/).pop().replace(/\.(mp3|ogg|wav)$/i, '').toLowerCase();
  }
  function voicePath(path) {
    const normalized = String(path || '').trim().replace(/\\/g,'/').toLowerCase().replace(/\.wav$/,'');
    return normalized.replace(/^.*\/audio\/voice\/|^\/?voice\//,'');
  }
  function code(name) {
    return stem(name).split(/\s/)[0].replace(/^ambi_/, 'ambient_')
      .replace(/_(\d+)(?=_|$)/g, (_, digits) => '_' + Number(digits));
  }
  function fileURL(base, file) {
    const url = new URL(file.split('/').map(encodeURIComponent).join('/'), base);
    // The shared 8080 entry uses its original saves. Its static host cannot decode Steam voice bundles.
    if (typeof __MSB_EMBEDDED__ === 'undefined' && url.origin === 'http://127.0.0.1:8080' &&
        file.startsWith('Voice/_bundled/')) url.port = '8081';
    return url.href;
  }

  class ManosabaAudio {
    constructor({base = '/resource/', clock} = {}) {
      this.base = new URL('Audio/', new URL(base.replace(/\/?$/, '/'), document.baseURI));
      this.clock = clock;
      this.files = new Map();
      this.voices = new Map();
      this.bundledVoices = new Set();
      this.voiceStems = new Map();
      this.active = new Map(channels.map(key => [key, new Set()]));
      this.statCueBuffers = new Map();
      this.statCueStops = new Map();
      this.lastStatWhoosh = -1;
      this.unsubscribe = clock?.onChange(rate => {
        for (const entry of this.active.get('voice')) {
          if (entry.media) entry.media.defaultPlaybackRate = entry.media.playbackRate = rate;
          else if (entry.sources.size && rate !== 1) {
            const part = entry.parts[0];
            const cursor = Math.max(0, this.ctx.currentTime - part.started) + part.offset;
            this.clearSources(entry);
            this.playSpokenMedia(entry,cursor);
          }
        }
        for (const entry of this.active.get('sfx')) {
          for (const source of entry.sources) source.playbackRate.value = rate;
        }
      });
      this.volume = {master: 1, bgm: 0.5, ambient: 0.5, sfx: 0.7, voice: 0.8};
      this.buses = new Map();
      this.catalogRequest = new AbortController();
      this.gesture = () => { void this.unlock(); };
      document.addEventListener('pointerdown', this.gesture, true);
      document.addEventListener('keydown', this.gesture, true);
    }

    init(group) {
      if (this.disposed) return Promise.resolve(false);
      if (!this.ready) {
        const read = async file => {
          const r = await fetch(new URL(file, this.base), {signal: this.catalogRequest.signal});
          if (!r.ok) throw new Error(file + ' HTTP ' + r.status);
          return r.json();
        };
        // Load lightweight BGM/SFX + custom voice indexes first (~75 KB).
        // Defer the 2.2 MB Steam bundled voice catalog until a bundled voice line is requested.
        this.ready = Promise.all([read('index.json'),read('Voice/index.json').catch(() => [])])
          .then(([tracks,voices]) => {
            for (const item of tracks) this.files.set(code(item.name), item.file);
            for (const item of voices) this.voices.set(stem(item.id), 'Voice/' + item.file);
            return true;
          }).catch(err => {
            this.ready = null;
            if (!this.disposed) throw err;
            return false;
          });
      }
      if (group === 'voice') return this.ready.then(ok => ok ? this.initBundledVoices() : false);
      return this.ready;
    }

    initBundledVoices() {
      if (this.disposed) return Promise.resolve(false);
      if (!this.bundledReady) {
        this.bundledReady = fetch(new URL('Voice/bundled-index.json', this.base), {signal: this.catalogRequest.signal})
          .then(r => r.ok ? r.json() : null)
          .catch(() => null)
          .then(bundled => {
            for (const key of Object.keys(bundled?.clips || {})) {
              this.bundledVoices.add(key);
              const id = stem(key);
              this.voiceStems.set(id,this.voiceStems.has(id) ? null : key);
            }
            return true;
          });
      }
      return this.bundledReady;
    }

    context() {
      if (!this.ctx) {
        this.ctx = new AudioContext();
        const master = this.ctx.createGain();
        master.gain.value = this.volume.master;
        master.connect(this.ctx.destination);
        this.buses.set('master', master);
        for (const group of channels) {
          const bus = this.ctx.createGain();
          bus.gain.value = this.volume[group];
          bus.connect(master);
          this.buses.set(group, bus);
        }
      }
      return this.ctx;
    }

    async unlock() {
      if (this.disposed) return false;
      try {
        const ctx = this.context();
        if (ctx.state !== 'running') await ctx.resume();
        if (ctx.state === 'running') this.removeGestures();
        return ctx.state === 'running';
      } catch { return false; }
    }

    removeGestures() {
      document.removeEventListener('pointerdown', this.gesture, true);
      document.removeEventListener('keydown', this.gesture, true);
    }

    setVolume(group, value) {
      if (!(group in this.volume)) return;
      this.volume[group] = clamp(value);
      const bus = this.buses.get(group);
      if (bus) bus.gain.value = this.volume[group];
    }

    resolve(group, name) {
      if (group === 'voice') {
        const id = stem(name), cached = this.voices.get(id);
        if (cached) return [cached];
        const path = voicePath(name);
        const key = this.bundledVoices.has(path) ? path : this.voiceStems.get(id);
        return key ? ['Voice/_bundled/' + key + '.wav'] : [];
      }
      // Original Naninovel uses Sfx_1; the exported clip is "Sfx_Scenario_001 Wake up".
      const key = code(name).replace(/^sfx_(\d+)$/, 'sfx_scenario_$1').replace(/^song_(\d+)$/, 'song_$1_1');
      if (group === 'bgm' && key.startsWith('bgm_') && !/_(?:intro|loop)$/.test(key)) {
        const base = key.replace(/_intro$/, '');
        const intro = this.files.get(base + '_intro');
        const loop = this.files.get(base + '_loop');
        if (intro || loop) return [intro, loop].filter(Boolean);
      }
      const file = this.files.get(key);
      return file ? [file] : [];
    }

    bgm(name, volume = 1, options) { return this.play('bgm', name, volume, options); }
    ambient(name, volume = 1, options) { return this.play('ambient', name, volume, options); }
    sfx(name, volume = 1, options) { return this.play('sfx', name, volume, options); }
    voice(name, volume = 1) { return this.play('voice', name, volume); }

    statCueBuffer(key, ctx) {
      if (!this.statCueBuffers.has(key)) {
        const load = fetch(new URL(key+'.wav',statAudioBase),{signal:this.catalogRequest.signal})
          .then(response => {
            if (!response.ok) throw Error(key+'.wav HTTP '+response.status);
            return response.arrayBuffer();
          }).then(bytes => ctx.decodeAudioData(bytes)).catch(error => {
            this.statCueBuffers.delete(key);
            if (!this.disposed) console.warn('Manosaba stat audio:',error);
            return null;
          });
        this.statCueBuffers.set(key,load);
      }
      return this.statCueBuffers.get(key);
    }

    // The animation supplies [cue, seconds] relative to its story-clock origin.
    // Faster reading moves each cue's onset. The sample keeps its recorded pitch and tail.
    playStatCues(events, startStoryMs = this.clock?.now()) {
      const jobs = new Set(), clock = this.clock;
      if (this.disposed || !clock || !Number.isFinite(startStoryMs)) return () => {};
      let ctx;
      try { ctx = this.context(); } catch { return () => {}; }
      if (ctx.state !== 'running') void this.unlock();

      const finish = job => {
        job.cancelTimer?.();
        jobs.delete(job);
        if (!jobs.size) stop();
      };
      const rememberWhoosh = job => {
        if (job.source && job.key.startsWith('6') && ctx.currentTime >= job.when &&
            job.when >= (this.lastStatWhooshAt ?? 0)) {
          this.lastStatWhoosh = 'abcd'.indexOf(job.key[1]);
          this.lastStatWhooshAt = job.when;
        }
      };
      const clearSource = job => {
        if (!job.source) return;
        rememberWhoosh(job);
        job.source.onended = null;
        job.source.stop();
        job.source.disconnect();
        job.source = null;
      };
      const stop = () => {
        unsubscribe();
        ctx.removeEventListener('statechange',align);
        for (const job of jobs) {
          job.cancelTimer?.();
          clearSource(job);
        }
        jobs.clear();
        this.statCueStops.delete(stop);
      };
      const schedule = job => {
        const storyNow = clock.now();
        if (job.wallStart === undefined || job.deadline >= storyNow)
          job.wallStart = performance.now() + (job.deadline-storyNow)/clock.rate;
        if (!job.buffer) return;
        // A rescheduled future cue uses a new buffer source. An already audible
        // one keeps playing at its original sample rate through a speed change.
        if (ctx.state === 'running' && job.source && ctx.currentTime >= job.when) {
          rememberWhoosh(job);
          return;
        }
        clearSource(job);
        job.cancelTimer?.();
        if (ctx.state !== 'running') {
          if (job.deadline <= storyNow) finish(job);
          else job.cancelTimer = clock.after(job.deadline-storyNow,() => schedule(job));
          return;
        }
        const delay = (job.wallStart-performance.now())/1000;
        const offset = Math.max(0,-delay);
        if (offset >= job.buffer.duration) { finish(job); return; }
        const source = ctx.createBufferSource();
        source.buffer = job.buffer;
        source.connect(this.buses.get('sfx'));
        job.source = source;
        job.when = ctx.currentTime + Math.max(0,delay);
        source.onended = () => { rememberWhoosh(job); source.disconnect(); finish(job); };
        source.start(job.when,offset,job.buffer.duration-offset);
      };
      const align = () => { for (const job of jobs) schedule(job); };
      const unsubscribe = clock.onChange(align);
      ctx.addEventListener('statechange',align);

      for (const remember of this.statCueStops.values()) remember();
      let previous = this.lastStatWhoosh;
      for (const [id, seconds] of events) {
        if (!Number.isFinite(seconds) || seconds < 0) continue;
        let key = String(id);
        if (key === '6') {
          previous = previous < 0 ? Math.floor(Math.random()*4) : (previous+1+Math.floor(Math.random()*3))%4;
          key = '6'+'abcd'[previous];
        }
        if (!statClips.has(key)) continue;
        const job = {key,deadline:startStoryMs+seconds*1000};
        jobs.add(job);
        schedule(job);
        void this.statCueBuffer(key,ctx).then(buffer => {
          if (!jobs.has(job)) return;
          if (!buffer) { finish(job); return; }
          job.buffer = buffer;
          schedule(job);
        });
      }
      if (jobs.size) this.statCueStops.set(stop,() => { for (const job of jobs) rememberWhoosh(job); });
      else stop();
      return stop;
    }

    play(group, name, volume, options = {}) {
      if (this.disposed) return Promise.resolve(false);
      const active = this.active.get(group);
      if ((group === 'bgm' || group === 'ambient') && active.size) {
        const entry = active.values().next().value;
        if (entry.name === name && !entry.fading) {
          entry.volume = clamp(volume);
          if (entry.gain) {
            const gain = entry.gain.gain, now = this.context().currentTime;
            const initial = gain.value;
            gain.cancelScheduledValues(now);
            gain.setValueAtTime(initial, now);
            if (options.changeDuration > 0) gain.linearRampToValueAtTime(entry.volume, now + options.changeDuration);
            else gain.setValueAtTime(entry.volume, now);
          }
          return entry.ready;
        }
      }
      if (group !== 'sfx') this.stop(group);
      if (!name) return Promise.resolve(false);
      const entry = {group, name, options, volume: clamp(volume), request: new AbortController(), sources: new Set()};
      active.add(entry);
      entry.ready = this.start(entry);
      return entry.ready;
    }

    async start(entry) {
      try {
        await this.init();
        const signal = entry.request.signal;
        if (signal.aborted) return false;
        let files = this.resolve(entry.group, entry.name);
        if (entry.group === 'voice' && !files.length) {
          await this.initBundledVoices();
          if (signal.aborted) return false;
          files = this.resolve(entry.group, entry.name);
        }
        if (entry.options.intro && files.length) {
          const intro = this.files.get(code(entry.options.intro));
          if (intro) files = [intro, files.at(-1)];
        }
        if (!files.length) {
          this.release(entry);
          return false;
        }
        const ctx = this.context();
        const buffers = await Promise.all(files.map(async file => {
          const cache = file.startsWith('Voice/Custom/') ? 'no-cache' : 'default';
          const bundled = file.startsWith('Voice/_bundled/');
          if (bundled) this.voiceAccept ??= document.createElement('audio').canPlayType('audio/ogg; codecs="vorbis"')
            ? 'audio/ogg, audio/wav;q=0.9' : 'audio/wav';
          const r = await fetch(fileURL(this.base, file), {signal, cache, headers:bundled ? {Accept:this.voiceAccept} : undefined});
          if (bundled && (r.ok || r.headers.get('X-Manosaba-Voice') === 'missing-source')) {
            const missing = !r.ok;
            if (this.missingVoiceSource !== missing) {
              this.missingVoiceSource = missing;
              window.dispatchEvent(new CustomEvent('manosaba:voice-source',{detail:{missing}}));
            }
          }
          if (!r.ok) throw new Error(file + ' HTTP ' + r.status);
          const bytes = await r.arrayBuffer();
          // Keep the compressed original for pitch-preserving playback if the speed changes mid-line.
          if (entry.group === 'voice' && this.clock) entry.voiceBlob = new Blob([bytes],{type:r.headers.get('content-type') || ''});
          return ctx.decodeAudioData(bytes);
        }));
        if (signal.aborted) return false;
        entry.gain = ctx.createGain();
        entry.gain.gain.value = entry.volume;
        if (entry.options.fade > 0) {
          entry.gain.gain.setValueAtTime(0, ctx.currentTime);
          entry.gain.gain.linearRampToValueAtTime(entry.volume, ctx.currentTime + entry.options.fade);
        }
        entry.gain.connect(this.buses.get(entry.group));
        entry.parts = buffers.map((buffer, i) => ({buffer, file:files[i]}));
        if (entry.group === 'voice' && this.clock && this.clock.rate !== 1) this.playSpokenMedia(entry,0);
        else this.schedule(entry, 0, 0);
        return true;
      } catch (err) {
        if (!entry.request.signal.aborted) console.warn('Manosaba audio:', entry.name, err);
        this.release(entry);
        return false;
      }
    }

    isPlaying(group) {
      // A voice being fetched still belongs to this line. Auto must wait for it to end or fail.
      return this.ctx?.state === 'running' && [...(this.active.get(group) || [])].some(entry =>
        entry.sources.size > 0 || group === 'voice');
    }

    playSpokenMedia(entry,offset) {
      const part = entry.parts[0];
      if (offset >= part.buffer.duration) { this.release(entry); return; }
      // AudioBufferSourceNode changes pitch with rate. HTML media time-stretches spoken lines.
      const media = new Audio();
      entry.media = media;
      entry.mediaUrl = URL.createObjectURL(entry.voiceBlob);
      entry.mediaSource = this.ctx.createMediaElementSource(media);
      entry.mediaSource.connect(entry.gain);
      media.preservesPitch = true;
      media.defaultPlaybackRate = media.playbackRate = this.clock.rate;
      media.onended = () => this.release(entry);
      media.onerror = () => this.release(entry);
      media.src = entry.mediaUrl;
      media.currentTime = offset;
      void media.play().catch(error => {
        if (entry.request.signal.aborted) return;
        console.warn('Manosaba voice playback:', entry.name, error);
        this.release(entry);
      });
    }

    schedule(entry, first, offset) {
      let when = this.ctx.currentTime + 0.01;
      for (let i = first; i < entry.parts.length; i++) {
        const part = entry.parts[i], start = i === first ? offset : 0;
        const source = this.ctx.createBufferSource();
        source.buffer = part.buffer;
        if (entry.group === 'sfx') source.playbackRate.value = this.clock?.rate || 1;
        source.loop = (entry.options.loop ?? ['bgm','ambient'].includes(entry.group)) &&
          i === entry.parts.length - 1 && !code(part.file).endsWith('_intro');
        source.connect(entry.gain);
        entry.sources.add(source);
        source.onended = () => {
          source.disconnect();
          entry.sources.delete(source);
          if (!entry.sources.size) this.release(entry);
        };
        part.started = when;
        part.offset = start;
        part.loop = source.loop;
        source.start(when, start);
        // Schedule the intro and its loop on the same sample clock.
        when += part.buffer.duration - start;
      }
      entry.firstPart = first;
    }

    playback(group = 'bgm') {
      const entry = this.active.get(group)?.values().next().value;
      if (!entry?.parts || (!entry.media && !entry.sources.size)) return null;
      const now = this.ctx.currentTime;
      let i = entry.firstPart ?? 0;
      while (i + 1 < entry.parts.length && now >= entry.parts[i+1].started) i++;
      const part = entry.parts[i], duration = part.buffer.duration;
      const elapsed = entry.media ? entry.media.currentTime : part.offset + Math.max(0, now - part.started);
      return {part:i, duration, current:part.loop ? elapsed % duration : Math.min(duration,elapsed),
        kind:code(part.file).endsWith('_intro') ? 'Intro' : part.loop ? 'Loop' : 'BGM'};
    }

    seek(seconds, group = 'bgm') {
      const entry = this.active.get(group)?.values().next().value;
      const info = this.playback(group);
      if (!info || entry.fading || !Number.isFinite(seconds)) return false;
      const offset = Math.max(0,Math.min(seconds,info.duration - 1 / this.ctx.sampleRate));
      if (entry.media) {
        entry.media.currentTime = offset;
        return true;
      }
      this.clearSources(entry);
      this.schedule(entry, info.part, offset);
      return true;
    }

    clearSources(entry) {
      for (const source of entry.sources) {
        source.onended = null;
        source.stop();
        source.disconnect();
      }
      entry.sources.clear();
    }

    release(entry) {
      entry.request.abort();
      if (entry.media) {
        entry.media.onended = entry.media.onerror = null;
        entry.media.pause();
        entry.media.removeAttribute('src');
        entry.media.load();
        entry.mediaSource.disconnect();
        URL.revokeObjectURL(entry.mediaUrl);
        entry.media = null;
      }
      this.clearSources(entry);
      entry.voiceBlob = null;
      entry.parts = null;
      entry.gain?.disconnect();
      this.active.get(entry.group).delete(entry);
      entry.onFadeEnd?.();
    }

    stop(group) {
      if (group === 'sfx') for (const stop of this.statCueStops.keys()) stop();
      for (const entry of this.active.get(group) || []) this.release(entry);
    }

    fadeOut(group, seconds) {
      const fades = [];
      for (const entry of this.active.get(group) || []) {
        if (!entry.gain || this.ctx.state !== 'running' || !(seconds > 0)) {
          this.release(entry);
          continue;
        }
        if (!entry.fading) {
          entry.fading = new Promise(resolve => { entry.onFadeEnd = resolve; });
          const now = this.ctx.currentTime, end = now + seconds;
          entry.gain.gain.setValueAtTime(entry.gain.gain.value, now);
          entry.gain.gain.linearRampToValueAtTime(0, end);
          for (const source of entry.sources) source.stop(end);
        }
        fades.push(entry.fading);
      }
      return Promise.all(fades);
    }

    stopAll() { for (const group of channels) this.stop(group); }

    dispose() {
      this.disposed = true;
      this.unsubscribe?.();
      this.removeGestures();
      this.catalogRequest.abort();
      this.stopAll();
      this.statCueBuffers.clear();
      if (this.ctx && this.ctx.state !== 'closed') void this.ctx.close();
    }
  }

  window.GAL.ManosabaAudio = ManosabaAudio;
})();
