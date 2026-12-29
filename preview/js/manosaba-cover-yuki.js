// Yuki only has flattened sprites. Trace the raised sleeve in frame 15,
// relative to (800,600). The inner path keeps the gap between her fingers.
const sleeve = `
  M 157 330 Q 157 312 165 282 L 175 219 Q 179 213 186 224
  Q 194 250 182 302 L 197 291 Q 200 265 207 248 L 228 217
  L 224 185 Q 231 176 239 201 L 256 183 Q 264 179 262 193
  Q 257 219 238 247 L 239 283 L 276 280 Q 282 279 285 297
  L 311 355 Q 299 394 255 458 L 255 470 L 272 485
  Q 281 469 295 480 Q 332 506 352 548 L 336 582
  Q 402 607 403 670 L 400 671 L 408 718 Q 386 750 347 771
  L 194 878 L 12 1055 Q -76 1126 -112 1059
  Q -147 989 -106 913 Q -24 692 -7 656 L -3 520
  Q 0 491 31 484 L 34 411 L 76 436 L 92 390
  Q 119 373 171 427 L 179 432 Q 158 371 157 330 Z
  M 239 309 Q 252 307 273 303 Q 269 331 281 352
  L 262 365 Q 235 339 239 309 Z`;

export async function composeYukiCover(composer, actor) {
  const load = async id => {
    const frame = actor.spriteFrames[id], base = actor.spriteFrames['16'];
    const image = await composer.image(composer.spriteUrl('yuki', id));
    if (frame.left !== base.left || frame.top !== base.top ||
        image.naturalWidth !== 2368 || image.naturalHeight !== 3776) {
      throw new Error('Unexpected Yuki frame registration: ' + id);
    }
    return image;
  };
  const result = document.createElement('canvas');
  result.width = 2368;
  result.height = 3776;
  const ctx = result.getContext('2d');
  // Same head and hair, different faces. Frame 1 shades frame 3's smile.
  ctx.drawImage(await load('3'), 0, 0, 2368, 1110, 0, 0, 2368, 1110);
  ctx.save();
  ctx.globalAlpha = .59;
  ctx.globalCompositeOperation = 'darken';
  ctx.drawImage(await load('1'), 970, 490, 440, 400, 970, 490, 440, 400);
  ctx.restore();
  // Keep the hanging hair and hem from 9, and the unobscured waist from 15.
  ctx.drawImage(await load('9'), 0, 1110, 2368, 2666, 0, 1110, 2368, 2666);
  const pose = await load('15');
  ctx.save();
  ctx.clip(new Path2D('M 555 1110 H 1370 L 1456 1440 L 1456 1730 L 1600 1878 L 1615 1980 H 555 Z'));
  ctx.clearRect(555,1110,270,870); // Keep the outer edge antialiased only once.
  ctx.drawImage(pose, 555, 1110, 1060, 870, 555, 1110, 1060, 870);
  ctx.restore();
  // Extend the visible lock of hair under her elbow over the edge of 9's cuff.
  ctx.drawImage(pose,1444,1640,14,90,1444,1640,72,90);
  const arm = new Path2D(sleeve);
  function glove(a,b,c,d,x,y,topOnly=false) {
    ctx.save();
    if (topOnly) {
      ctx.beginPath();
      ctx.rect(0,0,1400,1110);
      ctx.clip();
    }
    ctx.transform(a,b,c,d,x,y);
    ctx.clip(arm,'evenodd');
    ctx.drawImage(pose,630,760,600,960,-170,160,600,960);
    ctx.restore();
  }
  // Mirror the whole sleeve on the right. On the left keep the original
  // elbow and angle just the glove inward, pinned at local y = 510.
  glove(-1.06, .01, -.08, 1.13, 1594, 525);
  glove(1, 0, -.29, 1.15, 800 + .29 * 510, 600 - .15 * 510, true);
  return result;
}
