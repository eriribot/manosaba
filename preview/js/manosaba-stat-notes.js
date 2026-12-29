// Four original vector layers supplied in five_stats/performance/notes.js. All pivots use its pen coordinates.
const noteArt = {
  frame: [
    '#f5ae1a',
    'M-85 15 Q-82 -26 -33 -57 Q-10 -72 27 -74 L72 -301 L113 -278 ' +
      'L154 -269 L142 -257 L199 -221 L232 -179 L202 -183 L224 -140 ' +
      'L171 -168 L136 -177 L116 -197 L91 -36 Q86 6 56 35 ' +
      'Q12 73 -42 73 L-37 65 Q-77 65 -85 36 Z',
  ],
  body: [
    '#000000',
    'M-72 4 C-62 -34 -5 -70 36 -62 L80 -295 L101 -277 L144 -266 ' +
      'L130 -257 L186 -223 L225.5 -186 L184 -195 L211 -155 ' +
      'L168 -178 L131 -187 L110 -217 L100 -152 L103 -156 ' +
      'L78 -26 C75 13 31 50 -16 58 L-41 61 L-34 53 Q-62 55 -72 32 Z',
  ],
  jaw: ['#000000', 'M-82 -37 Q-11 -1 82 -40 L74 -18 Q52 36 -4 37 Q-64 36 -82 -37 Z'],
  smile: [
    '#ffffff',
    'M-79 -31 Q-7 2 78 -34 Q54 34 -2 34 Q-58 34 -79 -31 Z ' +
      'M-61 0 L-52 -21 L-39 18 L-23 -15 L-5 33 L10 -15 L23 28 ' +
      'L39 -20 L47 13 L61 -27 L61 -16 L49 15 L45 16 L38 -6 ' +
      'L25 28 L21 29 L9 -1 L-3 34 L-7 34 L-23 -3 L-36 23 L-41 20 ' +
      'L-52 -8 L-58 3 Z',
  ],
};

const ns = 'http://www.w3.org/2000/svg';
export function createStatNoteIcon() {
  const icon = document.createElementNS(ns, 'svg');
  icon.setAttribute('viewBox', '-120 -308 360 390');
  icon.setAttribute('aria-hidden', 'true');
  icon.setAttribute('focusable', 'false');
  for (const [part, [fill, d]] of Object.entries(noteArt)) {
    const path = document.createElementNS(ns, 'path');
    path.setAttribute('d', d);
    path.setAttribute('fill', fill);
    path.setAttribute('fill-rule', 'evenodd');
    if (part === 'jaw' || part === 'smile') path.setAttribute('transform', 'translate(-31 32) rotate(-6)');
    icon.append(path);
  }
  return icon;
}

const palettes = [
  ['#e60024', '#ffa4a4'],
  ['#58e200', '#b6ff57'],
  ['#e46c00', '#ffff81'],
];
const unit = (t) => Math.min(1, Math.max(0, t));
const ease = (t) => 1 - (1 - unit(t)) ** 2;
const mix = (a, b, t) => a + (b - a) * t;
const arch = (t) => Math.sin(Math.PI * unit(t));
const pulse = (t) => (1 - Math.cos(2 * Math.PI * unit(t))) / 2;
const firstDelay = [0, 10, 19];
const landing = [
  [85.5, -51],
  [7.5, -82.5],
  [129, 25.5],
];
const lane = [0, -1, 1];
function noise(seed) {
  const bits = Math.imul(seed ^ 0x71bad71, 0x45d9f3b);
  const value = Math.imul(bits ^ (bits >>> 16), 0x45d9f3b);
  return ((value ^ (value >>> 16)) >>> 0) / 4294967296;
}
function cubic(a, b, c, d, t) {
  const v = 1 - t;
  return v * v * v * a + 3 * v * v * t * b + 3 * v * t * t * c + t * t * t * d;
}

// Scene coordinates are already projected onto the current stage. The two hops have
// separate rebound and squash windows before the held note pulls back and sweeps out.
function firstPose(i, age, view) {
  const { width, height, scale } = view;
  const stretch = 1.2 * scale;
  const ox = width * 0.65,
    oy = height * 0.55;
  const x1 = ox - 85.5 * stretch,
    y1 = oy - 51 * stretch;
  const tx = ox + landing[i][0] * stretch,
    ty = oy + landing[i][1] * stretch;
  const seed = 4121 + 789 * i;
  const a = noise(seed) * 0.7 - 0.35,
    b = noise(seed + 1) * 0.7 - 0.35;
  const rest = 0.26 * stretch;
  if (age < 30) {
    const later = age >= 12,
      t = later ? (age - 12) / 18 : age / 12;
    const u = ease(t / (later ? 0.8 : 0.7)),
      jump = pulse(t / (later ? 0.65 : 0.6));
    const rebound = later ? pulse((t - 0.55) / 0.45) : pulse((t - 0.6) / 0.4);
    const squash = later ? rebound : arch((t - 0.55) / 0.3);
    const tilt = later ? mix(a, b, u) : a;
    const base = rest * (later ? 1 : mix(0.5, 1, u));
    return {
      x: later ? mix(x1, tx, u) : mix(ox, x1, u),
      y: (later ? mix(y1, ty, u) : mix(oy, y1, u)) + Math.cos(tilt) * stretch * (-80 * jump + 10 * rebound),
      sx: base * mix(1 - (later ? 0.25 : 0.3) * jump, later ? 1.25 : 1.2, squash),
      sy: base * mix(1 + (later ? 0.5 : 1) * jump, later ? 0.8 : 0.7, squash),
      tilt,
    };
  }
  const flyStart = 60 + 3 * i,
    p = unit((age - 30) / (flyStart - 30));
  const beat = Math.PI * (1.5 + 0.5 * noise(seed + 2)) * p;
  const tilt = b + 0.175 * Math.sin(beat),
    y = ty + stretch * 1.875 * (1 - Math.cos(beat)) ** 3;
  const sy = rest * (1 + 0.5 * Math.sin(beat) ** 2);
  if (age <= flyStart) return { x: tx, y, tilt, sx: rest, sy };

  const flight = (age - flyStart) / 42,
    pull = arch(flight / 0.47);
  const u = 0.7 * ease((flight - 0.42) / 0.3) + 0.3 * unit((flight - 0.6) / 0.4);
  const endY = height * 1.04 + scale * (lane[i] * 300 + 150 * (noise(seed + 3) - 0.5));
  const deltaY = endY - y,
    controlX = tx + 600 * scale;
  return {
    x: cubic(tx, controlX, controlX, -width * 0.38, u) - 30 * scale * pull,
    y: cubic(y, y + deltaY * 0.15, y + deltaY * 0.55, endY, u),
    sx: mix(rest, 2 * scale, u),
    sy: mix(sy, 2 * scale, u),
    tilt:
      mix(tilt, 0.61 * (2 * noise(seed + 7) - 1), u) +
      0.52 * Math.sin(12 * Math.PI * unit((flight - 0.42) / 0.58)) * (1 - u),
  };
}

// The midpoint of leg two hits the gold star. The body compresses there, then the
// music note opens back up and exits screen right; it does not disappear on contact.
function panelPose(i, age, view, last) {
  const { width, height, scale, target } = view;
  const leg = age < 12 ? 0 : age < 30 ? 1 : 2;
  const t = unit((age - [0, 12, 30][leg]) / [12, 18, 36][leg]);
  const u = ease(t / (leg === 1 ? 0.5 : 0.7)),
    bounce = pulse(t);
  const bend = Math.min(height * 0.42, width * 0.29),
    laneY = lane[i] * 225 * scale;
  const xs = [-width * 0.1, target.x * (340.8 / 1140), target.x, width * 1.3];
  const ys = [height * 1.1 + laneY, target.y + height * 0.36 + laneY, target.y, target.y - laneY];
  const x0 = xs[leg],
    x1 = xs[leg + 1],
    y0 = ys[leg],
    y1 = ys[leg + 1];
  const w =
    leg !== 1 ? arch((t - 0.55) / 0.3) : last ? unit((t - 0.5) * 10) - unit((t - 0.9) * 10) : arch(2 * t - 1);
  const tilt = noise(1759 + 448 * i) * 0.7 - 0.35;
  const base = scale * mix(leg === 2 ? 0.8 : 1.25, leg === 1 ? 0.8 : 1.25, u);
  return {
    x: cubic(x0, mix(x0, x1, 0.25), mix(x0, x1, 0.75), x1, u),
    y: cubic(y0, mix(y0, y1, 0.25) - bend, mix(y0, y1, 0.75) - bend, y1, u),
    sx: base * mix(1 - 0.3 * bounce, leg === 1 ? 1.5 : 1.2, w),
    sy: base * mix(1 + bounce, leg === 1 ? 0.6 : 0.7, w),
    tilt: leg ? mix(tilt, -Math.abs(tilt), bounce) : tilt,
  };
}

// The two performances share the ink shapes and animated jaw, but not their timing or palette.
export function createNoteBrush(ctx, outline) {
  const paths = Object.fromEntries(Object.entries(noteArt).map(([key, [, d]]) => [key, new Path2D(d)]));
  const shard = new Path2D('M0 -1.25 Q.11 -.15 .87 -.08 L.22 .19 L.04 1.13 Q-.1 .24 -1 .12 L-.19 -.14 Z');
  function fill(part) {
    ctx.fillStyle = part === 'frame' && outline ? outline : noteArt[part][0];
    if (part === 'frame' && outline) {
      ctx.strokeStyle = outline;
      ctx.lineJoin = 'round';
      ctx.lineWidth = 9;
      ctx.stroke(paths[part]);
    }
    ctx.fill(paths[part], 'evenodd');
  }
  function glyph(p, i, age, compact = false) {
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.rotate(p.tilt);
    ctx.scale(p.sx, p.sy);
    fill('frame');
    fill('body');
    ctx.restore();
    const beat = age / 3.4 + i * 1.7,
      wobble = Math.sin(beat);
    const dx = (compact ? 1 + 3 * wobble : -34.5 + 14 * wobble) * p.sx,
      dy = (compact ? 11 + 3 * Math.cos(beat) : 36 + 6 * Math.cos(beat)) * p.sy;
    const c = Math.cos(p.tilt),
      s = Math.sin(p.tilt);
    ctx.save();
    ctx.translate(p.x + c * dx - s * dy, p.y + s * dx + c * dy);
    ctx.rotate(p.tilt + (compact ? .09 : .18) * wobble);
    if (compact) ctx.scale(p.sx * .93, p.sy * (.84 + .17 * Math.sin(beat + .6)));
    else ctx.scale(p.sx * (1.16 + 0.22 * wobble), p.sy * (0.9 + 0.37 * Math.sin(beat + 0.6)));
    fill('jaw');
    fill('smile');
    ctx.restore();
  }
  function glint(x, y, radius, angle, color, alpha) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle);
    ctx.scale(radius, radius);
    ctx.globalAlpha = alpha;
    ctx.fillStyle = color[0];
    ctx.fill(shard);
    ctx.scale(0.5, 0.5);
    ctx.fillStyle = color[1];
    ctx.fill(shard);
    ctx.restore();
  }
  return {glyph, glint};
}

export function createStatNotes(count, rankUp) {
  const root = document.createElement('canvas');
  root.className = 'msf-stat-notes';
  root.setAttribute('aria-hidden', 'true');
  Object.assign(root.style, {
    position: 'absolute',
    inset: '0',
    width: '100%',
    height: '100%',
    pointerEvents: 'none',
    zIndex: '4',
  });
  const ctx = root.getContext('2d');
  const total = Math.min(3, Math.max(0, Math.trunc(count) || 0));
  const {glyph,glint} = createNoteBrush(ctx);
  let painted = false;
  function trail(i, age, view, panel) {
    // Sample recent births instead of retaining or advancing particles on a private clock.
    const last = Math.floor(Math.min(age, panel ? 20 : 101 + 3 * i));
    for (let birth = Math.max(1, Math.ceil(age - 19)); birth <= last; birth++) {
      if (birth % (panel ? 6 : birth < 60 + 3 * i ? 10 : 2)) continue;
      const seed = i * 733 + birth * 31,
        t = unit((age - birth) / (12 + 7 * noise(seed + 1)));
      if (t >= 1) continue;
      const p = panel ? panelPose(i, birth, view, i === total - 1) : firstPose(i, birth, view);
      const r = (13 + 27 * noise(seed + 2)) * view.scale;
      glint(
        p.x + (noise(seed + 3) - 0.5) * 139 * view.scale,
        p.y + (noise(seed + 4) - 0.5) * 85 * view.scale,
        r,
        noise(seed + 5) * Math.PI,
        palettes[Math.floor(noise(seed + 6) * 3)],
        (1 - t) ** 3,
      );
    }
  }
  function impact(age, view) {
    const t = unit(age / 28);
    if (t >= 1) return;
    for (let j = 0; j < 8; j++) {
      const seed = 907 * j + 143,
        dx = (j % 2 ? -1 : 1) * (0.18 + noise(seed) * 0.8),
        u = ease(t);
      const distance = (150 + 190 * noise(seed + 1)) * view.scale * u;
      glint(
        view.target.x + dx * distance,
        view.target.y - (1 - Math.abs(dx) * 0.46) * distance,
        (18 + 29 * noise(seed + 2)) * view.scale,
        noise(seed + 3) * 3 + dx * t * 2,
        palettes[j % 3],
        (1 - t) ** 3,
      );
    }
  }
  function draw(frame, second, starHolder) {
    if (!ctx || !total) return;
    const panel = Number.isFinite(second) && frame >= second;
    const start = panel ? second : 8;
    const end = panel ? second + 66 + 12 * (total - 1) : 122 + 13 * (total - 1);
    if (frame < 8 || frame > end) {
      if (painted) ctx.clearRect(0, 0, root.width, root.height);
      painted = false;
      return;
    }
    const width = root.clientWidth,
      height = root.clientHeight;
    if (!width || !height) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const pxWidth = Math.round(width * dpr),
      pxHeight = Math.round(height * dpr);
    if (root.width !== pxWidth || root.height !== pxHeight) {
      root.width = pxWidth;
      root.height = pxHeight;
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, width, height);
    painted = true;
    const view = { width, height, scale: Math.min(width / 1920, height / 1080) };
    if (panel) {
      if (!starHolder?.isConnected) return;
      const stage = root.getBoundingClientRect(),
        star = starHolder.getBoundingClientRect();
      view.target = {
        x: ((star.left - stage.left + (star.width * 349) / 706) * width) / stage.width,
        y: ((star.top - stage.top + (star.height * 299) / 573) * height) / stage.height,
      };
      // Match the returning notes to the gold chart, not to the entire spread.
      // The source max-rank mesh spans 404 units at a projection scale of 1.5.
      const chartWidth = star.width * (288 / 706) * width / stage.width;
      view.scale = Math.min(view.scale,chartWidth/(404*1.5));
    }
    const time = frame - start;
    for (let i = total - 1; i >= 0; i--) {
      const age = time - (panel ? 12 * i : firstDelay[i]);
      if (age < 0 || age >= (panel ? 66 : 102 + 3 * i)) continue;
      glyph(panel ? panelPose(i, age, view, i === total - 1) : firstPose(i, age, view), i, age);
    }
    if (rankUp) {
      for (let i = total - 1; i >= 0; i--) trail(i, time - (panel ? 12 * i : firstDelay[i]), view, panel);
      if (panel && time >= 21) impact(time - 21, view);
    }
  }
  return { root, draw };
}
