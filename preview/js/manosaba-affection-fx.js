import {createNoteBrush} from './manosaba-stat-notes.js';
import {storyClock} from './manosaba-speed.js';

// Read the settled differences on this page, including a partial award at a gate.
export function affectionGains(before, after, withTrust=false) {
  const gains = [];
  if (!before?.prisoners || !after?.prisoners) return gains;
  for (const [actor, person] of Object.entries(after.prisoners)) {
    const old=before.prisoners[actor];
    if(!old)continue;
    const delta=Math.max(0,person.affection-old.affection);
    const trust=withTrust?Math.max(0,(person.trust??0)-(old.trust??0)):0;
    if(!delta && !trust)continue;
    const extra=axis=>Math.max(0,(person.relationshipTransfer?.[axis]??0)-(old.relationshipTransfer?.[axis]??0));
    const linkedAffection=Math.min(delta,extra('affection')),linkedTrust=Math.min(trust,extra('trust'));
    const direct=delta-linkedAffection;
    if(!withTrust && !direct)continue;
    gains.push({actor,name:person.name,delta,count:direct>=8?3:direct>=4?2:direct>0?1:0,
      ...(withTrust && {trust}),...(linkedAffection && {linkedAffection}),...(linkedTrust && {linkedTrust})});
  }
  return gains;
}

const clamp = (x, low, high) => Math.max(low, Math.min(high, x));
const unit = x => clamp(x, 0, 1);
const blue = '#1adcf5';
const spark = ['#b9f8ff', '#fff'];

// Work in the stage's 1920 × 1080 space. Use the portrait, even on a narrator's
// line. A change after a scene cut is attributed by name, never to the new speaker.
export function noteAnchor(stage, gain, gains=[gain]) {
  const {camera, layers} = stage;
  const zoom = 1 / Math.max(.08, 1 - camera.zoom);
  const cast = [];
  for (const row of layers.values()) {
    if (row.kind !== 'character' || !row.key || row.pose.opacity < .2 || row.maskById) continue;
    const p = row.pose;
    const x = 960 + (19.2 * p.posX + p.x - 960 - camera.x * 75) * zoom;
    const y = 540 + (10.8 * (50 - p.posY) + p.y + camera.y * 75) * zoom;
    if (x >= 0 && x <= 1920) cast.push({id:row.id, x, y, scale:p.scale * zoom});
  }
  const target = cast.find(p => p.id === gain.actor);
  if (!target) {
    const index = gains.indexOf(gain);
    const left = (index % 2 === 0) === cast.some(p => p.x > 960);
    return {x:left ? 230 : 1690, y:index < 2 ? 315 : 550, side:left ? 1 : -1, label:gain.name};
  }
  const {x, y, scale} = target;
  // Leave the two corner buttons clear. Split the gap with a second recipient.
  let left = x - 205, right = 1920 - x - 205;
  for (const other of cast) {
    if (other === target) continue;
    const distance = Math.abs(other.x - x);
    const gap = gains.some(g=>g.actor===other.id) ? distance/2 - 96 : distance - 200 * other.scale;
    if (other.x < x) left = Math.min(left, gap);
    else right = Math.min(right, gap);
  }
  const side = right === left ? (x < 960 ? 1 : -1) : right > left ? 1 : -1;
  const offset = clamp(265 * scale, 170, 390);
  const room = Math.max(left, right) - offset - 80;
  const step = clamp(room / Math.max(1, gain.count - 1), 82, 123);
  const start = clamp(x + side * offset - 30, 125, 1795);
  const end = start + side * step * Math.max(0,gain.count-1);
  const nearCorner = end < 275 || end > 1645;
  return {x:start, y:clamp(y - 270 * scale, nearCorner ? 430 : 236, 480), side, step,
    drift:clamp(room-step*(gain.count-1),0,164)};
}

function paint(ctx, brush, {x, y, side, step=123, drift=164, label}, count, frame, still) {
  ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height);
  if (label) {
    ctx.save();
    ctx.font = 'bold 40px WitchMincho, serif';
    ctx.textAlign = 'center';
    ctx.strokeStyle = '#100d19';
    ctx.lineWidth = 8;
    ctx.fillStyle = '#fff';
    ctx.globalAlpha = unit((114-frame)/18);
    ctx.strokeText(label, x, y+98);
    ctx.fillText(label, x, y+98);
    ctx.restore();
  }
  for (let i=0; i<count; i++) {
    const age = frame - i*8;
    if (age < 0 || age >= 114) continue;
    const t = unit(age/12) - 1;
    const pop = 1 + 2.8*t*t*t + 1.8*t*t;
    const fly = still ? 0 : unit((age-61)/53) ** 2;
    const fade = unit((114-age)/17);
    const size = .345 * pop * (1 - .38*fly);
    const wobble = Math.sin(age*.15 + i);
    const px = x + side * (i*step + fly*drift + 12*(pop-1));
    const py = y - i * (step<105 ? 56 : 42) + 39*(1-pop) + 7*wobble - fly*212;
    const tilt = side * (.23 - .22*i) + .095*wobble;
    ctx.save();
    ctx.globalAlpha = fade;
    brush.glyph({x:px,y:py,tilt,sx:size,sy:size*(1+.035*wobble)}, i, age, true);
    ctx.restore();
    for (let j=0; j<3; j++) {
      const life = ((age + 11*j + 5*i) % 36)/36;
      const angle = j*2.1 + i*.81 + .42;
      const spread = 46 + life*51;
      brush.glint(px + Math.cos(angle)*spread, py-29 + Math.sin(angle)*spread,
        (j === 0 ? 19 : 11)*Math.sin(Math.PI*life), angle*.15, j === 1 ? [blue,blue] : spark, pop*fade);
    }
  }
}

function scoreValues(gain,ja){
  const values=[];
  const like=ja?'好感度':'好感', trust=ja?'信頼':'信任', linked=ja?'連動・':'连带';
  const add=(label,n,color)=>{if(n>0)values.push([label+' +'+n,color]);};
  add(like,gain.delta-(gain.linkedAffection||0),'#ffc5d9');
  add(trust,gain.trust-(gain.linkedTrust||0),'#95eaff');
  add(linked+like,gain.linkedAffection,'#ffc5d9');
  add(linked+trust,gain.linkedTrust,'#95eaff');
  return values;
}

function scoreLabel(ctx,gain,{x,y,side},frame,still,ja){
  const values=scoreValues(gain,ja),linked=gain.linkedAffection || gain.linkedTrust;
  const width=(ja?195:165)*values.length+34+(linked?(ja?140:108):0),half=width/2;
  const rise=still?1:1-(1-unit(frame/12))**3;
  const cx=clamp(x+side*40,half+36,1920-half-36);
  const cy=clamp(y+(gain.count?108:10),245,585);
  ctx.save();
  ctx.translate(cx,cy+(1-rise)*20);
  ctx.globalAlpha=rise*unit((114-frame)/16);
  ctx.beginPath();
  ctx.moveTo(-half+15,-49);ctx.lineTo(half,-49);ctx.lineTo(half-15,49);ctx.lineTo(-half,49);ctx.closePath();
  ctx.fillStyle='rgba(20,15,29,.92)';ctx.fill();
  ctx.strokeStyle='#dabfa3';ctx.lineWidth=2;ctx.stroke();
  ctx.textAlign='center';ctx.textBaseline='middle';
  ctx.font='bold 28px WitchMincho, serif';ctx.fillStyle='#f7e7cf';
  ctx.fillText(gain.name,0,-21,width-48);
  ctx.font='bold 36px WitchMincho, serif';
  const lengths=values.map(([label])=>ctx.measureText(label).width);
  const spacing=linked?36:18;
  const total=lengths.reduce((sum,n)=>sum+n,0)+(values.length-1)*spacing;
  const scale=Math.min(1,(width-44)/total);
  ctx.scale(scale,1);
  let left=-total/2;
  values.forEach(([label,color],i)=>{
    if(i && linked){
      ctx.fillStyle='#dabfa3';
      ctx.fillText('·',left-spacing/2,20);
    }
    ctx.fillStyle=color;
    ctx.fillText(label,left+lengths[i]/2,20);
    left+=lengths[i]+spacing;
  });
  ctx.restore();
}

export function playAffectionNotes(host, audio, gains, anchor, language='zh') {
  if (!gains.length) return;
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const start = storyClock.now();
  const items = gains.map(gain => {
    const canvas = document.createElement('canvas');
    canvas.className = 'ma-affection-notes';
    canvas.width = 1920;
    canvas.height = 1080;
    canvas.dataset.actor = gain.actor;
    canvas.dataset.count = gain.count;
    const ja=language.startsWith('ja');
    if(gain.trust!==undefined){
      canvas.dataset.affection=gain.delta;
      canvas.dataset.trust=gain.trust;
      canvas.setAttribute('role','status');
      canvas.setAttribute('aria-label',gain.name+' '+scoreValues(gain,ja).map(([label])=>label)
        .join(gain.linkedAffection || gain.linkedTrust?' · ':' '));
    }else canvas.setAttribute('aria-hidden','true');
    const ctx = canvas.getContext('2d');
    const brush = createNoteBrush(ctx, blue);
    host.append(canvas);
    const position=anchor(gain);
    return {canvas,ctx,brush,gain,position:gain.trust===undefined?position:{...position,label:null},ja};
  });
  // One sound for the strongest change on this beat. Every recipient gets their own notes.
  const count = Math.max(...gains.map(g => g.count));
  const stopSound = count ? audio?.playStatCues?.([[429+count, .06]], start) : undefined;
  let request;
  function stop(natural=false) {
    if (!items.length) return;
    cancelAnimationFrame(request);
    // At 4× the picture finishes before the sample. Preserve the recorded tail.
    if (!natural) stopSound?.();
    for (const {canvas} of items) canvas.remove();
    items.length = 0;
  }
  function draw() {
    const frame = (storyClock.now() - start)*.06;
    if (!items[0].canvas.isConnected) return stop();
    if (frame >= 114 + Math.max(0,count-1)*8) return stop(true);
    for (const {canvas,ctx,brush,gain,position,ja} of items) {
      const phase = reduced || frame >= 28 && frame < 61 ? 'hold' : frame < 28 ? 'enter' : 'exit';
      if (reduced && canvas.dataset.phase) continue;
      if (canvas.dataset.phase !== phase) canvas.dataset.phase = phase;
      paint(ctx, brush, position, gain.count, reduced ? 44 : frame, reduced);
      if(gain.trust!==undefined)scoreLabel(ctx,gain,position,reduced?44:frame,reduced,ja);
    }
    request = requestAnimationFrame(draw);
  }
  draw();
  return stop;
}
