// Draw the result lettering only. The caller owns the star, the placement, and the clock.
const width = 510;
const paddedWidth = 1024;
const paddedHeight = 768;

const layouts = {
  point: {
    title:'POINT UP!!', height:170, ink:[67,54,1455,444], shadow:[25,25,1519,497],
    advances:[58,49,21,48,51,60,59,25,26], heights:[106,77,81,85,78,106,112,122,129]
  },
  rank: {
    title:'RANK UP!!', height:170, ink:[108,54,1380,444], shadow:[80,19,1449,491],
    advances:[67,53,54,55,66,66,26,27], heights:[103,78,82,79,108,111,117,124]
  },
  max: {
    title:'MAX!!', height:210, ink:[92,110,1325,531], shadow:[35,80,1411,566],
    advances:[100,86,87,36,37], heights:[106,94,96,117,132]
  }
};

// Adapted from the supplied five_stats/performance/banner.js cut capitals.
// Each contour is one closed polygon, independent of installed fonts.
const letters = {
  R:['0,2 44,0 59,10 58,45 47,55 54,59 61,97 37,100 31,65 24,65 23,99 1,100','24,20 24,46 33,45 37,41 37,23 34,20'],
  A:['0,99 13,2 46,0 60,99 36,100 35,83 23,83 21,98','24,63 34,63 29,23'],
  N:['0,2 22,0 39,47 36,2 59,0 58,99 39,100 20,51 23,98 0,100'],
  K:['1,2 24,0 23,40 38,2 61,0 42,48 61,96 36,100 25,63 22,70 23,99 0,99'],
  P:['0,1 44,0 59,10 59,50 48,65 22,67 23,99 2,100','23,19 23,47 32,47 37,42 36,23 32,19'],
  O:['13,1 46,0 59,11 60,86 45,99 15,100 0,89 1,13','27,19 23,23 24,78 28,81 34,80 37,76 36,22 33,19'],
  I:['1,1 60,0 56,98 0,100'],
  T:['0,2 60,0 59,22 42,22 41,100 18,99 17,23 0,24'],
  U:['0,2 24,0 23,75 27,80 34,80 37,76 36,2 60,0 58,87 45,99 14,100 1,88'],
  '!':['1,1 60,0 51,70 10,73','8,79 53,77 55,98 5,100'],
  M:['0,1 22,0 30,42 38,2 60,0 59,98 42,100 43,53 35,94 24,95 16,54 17,99 0,100'],
  X:['0,4 24,0 32,30 40,2 61,1 44,49 60,98 35,100 28,69 20,99 0,99 16,47']
};

const words = new Map();
function cutWord(mode) {
  if (words.has(mode)) return words.get(mode);
  const {title, advances, heights} = layouts[mode];
  const path = new Path2D();
  let left = Infinity, top = Infinity, right = -Infinity, bottom = -Infinity;
  let cursor = 0, index = 0;
  for (const letter of title) {
    if (letter === ' ') { cursor += 15; continue; }
    const w = advances[index], h = heights[index];
    const angle = [1,-3,1,-1,1,-2,2,0,-1][index]*Math.PI/180;
    const baseline = [-1,5,-1,5,-3,1,-1,2,-3][index];
    for (const contour of letters[letter]) {
      const points = contour.split(' ');
      for (const [i, point] of points.entries()) {
        const [u,v] = point.split(',').map(Number);
        const y = (v/100-.5)*h;
        const x = (u/60-.5)*w - .269*y;
        const px = cursor + w/2 + x*Math.cos(angle) - y*Math.sin(angle);
        const py = baseline + x*Math.sin(angle) + y*Math.cos(angle);
        if (i===0) path.moveTo(px,py);
        else path.lineTo(px,py);
        left=Math.min(left,px); right=Math.max(right,px);
        top=Math.min(top,py); bottom=Math.max(bottom,py);
      }
      path.closePath();
    }
    cursor += w + (letter === '!' ? 3 : 6);
    index++;
  }
  // Flatten stroke and fill before fading: the overlap is one black mask on entry.
  const shadow = document.createElement('canvas');
  const pad = 10;
  shadow.width = Math.ceil((right-left+2*pad)*3);
  shadow.height = Math.ceil((bottom-top+2*pad)*3);
  const backing = shadow.getContext('2d');
  backing.scale(3,3);
  backing.translate(pad-left,pad-top);
  backing.lineJoin='bevel';
  backing.lineWidth=2*pad;
  backing.stroke(path);
  backing.fill(path,'evenodd');
  const word = {path,shadow,left,top,width:right-left,height:bottom-top};
  words.set(mode,word);
  return word;
}

// Fourteen independent white-face / black-edge shake samples. Keep these seekable.
function shakeTrack(radius, seed) {
  const samples = [];
  let degrees = 0;
  for (let i=0; i<14; i++) {
    seed = (Math.imul(seed,1664525)+1013904223) >>> 0;
    const roll = seed/4294967296;
    degrees += i === 0 ? Math.floor(roll*360) : 90+Math.floor(roll*180);
    const rad = degrees*Math.PI/180;
    samples.push([radius*Math.cos(rad),radius*Math.sin(rad)]);
  }
  return samples;
}
const baseShake = shakeTrack(1.5,78);
const inkShake = shakeTrack(4.5,1784);
const shadowShake = shakeTrack(6,4302);
const still = [0,0];

export function createStatBanner(mode) {
  if (!Object.hasOwn(layouts,mode)) throw new RangeError('Unknown stat banner '+mode);
  const layout = layouts[mode], word = cutWord(mode);
  const root = document.createElement('div');
  root.className = 'msf-stat-banner';
  root.dataset.mode = mode;
  root.setAttribute('aria-hidden','true');
  Object.assign(root.style,{position:'absolute',aspectRatio:width+'/'+layout.height,pointerEvents:'none'});
  const canvas = document.createElement('canvas');
  // Overscan accommodates the 1.7× entry rotation. The layout box is the settled word size.
  Object.assign(canvas.style,{position:'absolute',left:'50%',top:'50%',display:'block',
    width:(100*paddedWidth/width)+'%',maxWidth:'none',height:'auto',transform:'translate(-50%,-50%)'});
  root.append(canvas);
  const ctx = canvas.getContext('2d');

  function layer(rect,offset,color,outline,scale,angle) {
    ctx.save();
    ctx.translate(offset[0],offset[1]);
    ctx.rotate(angle);
    ctx.scale(scale,scale);
    // The supplied front and backing measurements use a 3× sheet and separate padding.
    ctx.translate(rect[0]/3-width/2,rect[1]/3-layout.height/2);
    const w = (rect[2]-rect[0])/3, h = (rect[3]-rect[1])/3;
    if (outline) {
      ctx.drawImage(word.shadow,0,0,w,h);
    } else {
      ctx.scale(w/word.width,h/word.height);
      ctx.translate(-word.left,-word.top);
      ctx.fillStyle = color;
      ctx.fill(word.path,'evenodd');
    }
    ctx.restore();
  }

  // The held word is identical for 46 frames. Repaint it only after a resize.
  let drawn = -1;
  function draw(frame) {
    const k = Math.floor(frame);
    if (!Number.isFinite(k) || k<6 || k>=86) {
      if (drawn !== -2) canvas.hidden = true;
      drawn = -2;
      return;
    }
    if (drawn === -2) canvas.hidden = false;
    // Each 60 Hz update advances half a local unit. Segment boundaries commit the end pose.
    const t = k===18 ? 9 : k===32 ? 16 : (k-1)/2;
    const entry = t<9 ? ((t-2)/7)**2 : 1;
    const exit = (Math.max(0,t-38)/5)**2;
    const scale = 1.7-.7*entry-.6*exit;
    const angle = (-27.6+10*entry+5*exit)*Math.PI/180;
    const density = Math.min(3,Math.max(1.5,root.clientWidth/width*(window.devicePixelRatio || 1)));
    const pixelWidth = Math.round(paddedWidth*density);
    const pose = k >= 32 && k < 78 ? 32 : k;
    if (drawn === pose && canvas.width === pixelWidth) return;
    drawn = pose;
    if (canvas.width!==pixelWidth) {
      canvas.width=pixelWidth;
      canvas.height=Math.round(paddedHeight*density);
    }
    ctx.resetTransform();
    ctx.clearRect(0,0,canvas.width,canvas.height);
    ctx.translate(canvas.width/2,canvas.height/2);
    ctx.scale(canvas.width/paddedWidth,canvas.height/paddedHeight);
    ctx.translate(...(baseShake[k-18] || still));
    ctx.globalAlpha=Math.trunc(255*entry*(1-exit))/255;
    layer(layout.shadow,shadowShake[k-18] || still,'#000',true,scale,angle);
    const color = t<16 ? '#fff' : mode==='max' ? '#ffff00' : '#ffe400';
    layer(layout.ink,inkShake[k-18] || still,color,false,scale,angle);
  }
  draw(-1);
  return {root,draw};
}
