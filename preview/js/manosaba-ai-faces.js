// Each entry kept the same facial layers and the same expressive pixels as the face-only
// render for all eight expressions, with original, sweating, pale, flushed and recovered complexions.
export const faceSafeHands = {
  Ema:['伸手'], Hiro:['抱臂','伸手','指认'], Leia:['抱臂','伸手','指认'], Coco:['抱臂','伸手','指认'],
  Alisa:['抱臂','伸手'], Sherry:['伸手','竖指'], Noah:[], Miria:['举手'], Nanoka:['指认'],
  Hanna:['举扇'], Margo:['抱臂'], Meruru:['合掌'], AnAn:['举屏'],
};

// These regular-costume portraits already include both hands and the complexion.
export const coverFace='病娇捂脸', coverFrame='YandereCover';
export const hasCover = id => id==='Yuki' || Object.hasOwn(faceSafeHands,id);

// Sizes describe the actual numeric inventory of each whole-sprite prefab.
// Parallel pose families and explicit groups have byte-identical face crops in actor coordinates.
// Named faces are a smaller set, reviewed on the original artwork. A number alone has no meaning.
const portraits = {
  Yuki:{count:20, faces:{平静:'16',微笑:'3',闭眼:'4',惊讶:'5',沉思:'7',冷眼:'13',生气:'17',高兴:'19',低落:'20',[coverFace]:coverFrame}},
  // restingFrame uses the first peer on release. Frame 13 rests, 12 spreads the wings.
  Warden:{count:13, groups:[['1','2','5','8'],['3','6','9'],['4','7','10'],['13','12']],
    faces:{平静:'1',沉思:'9',严肃:'9',无语:'11',惊讶:'13',高兴:'13'},
    tones:{冒汗:'10',平复:'1'}, hands:{展翅:['8','12']}},
  Jailer:{count:5, groups:[['1','2','3']], faces:{平静:'1',生气:'5'}, hands:{举镰:['3'],挥镰:['5']}},
  CreatureEma:{rows:2,cols:7, faces:{惊讶:'0-6'}},
  CreatureHiro:{count:25, groups:[['4','7'],['5','10'],['8','19','21']],faces:{高兴:'4'}},
  CreatureLeia:{rows:6,cols:9},
  CreatureCoco:{rows:6,cols:11, parallel:[0,1,2,3,4],faces:{高兴:'0-2'}},
  CreatureAlisa:{rows:4,cols:11, parallel:[0,2,3]},
  CreatureSherry:{rows:2,cols:8, faces:{高兴:'0-3'}},
  CreatureNoah:{rows:2,cols:6, faces:{惊讶:'0-3'}},
  CreatureMiria:{rows:3,cols:6, parallel:[0,1,2],faces:{惊讶:'0-5'}},
  CreatureNanoka:{rows:3,cols:8, groups:[['1-5','1-6'],['2-5','2-6']]},
  CreatureHanna:{rows:3,cols:10,sep:'_', faces:{高兴:'0_2',惊讶:'0_4'}},
  CreatureMargo:{rows:4,cols:10,parallel:[0,1,2,3],faces:{高兴:'0-3',惊讶:'0-1'},
    handRows:{伸手:3,叠手:1}},
  CreatureMeruru:{rows:4,cols:9,parallel:[0,2,3],faces:{高兴:'0-4',惊讶:'0-8'}},
  CreatureAnAn:{rows:2,cols:9},
};
export const hasWholePortrait = id => Object.hasOwn(portraits,id);
export function wholeFaceLabels(id) {
  const spec=portraits[id];
  return spec?[...Object.keys(spec.faces || {}),...Object.keys(spec.tones || {})]:[];
}
export function defaultFrame(id) {
  const spec=portraits[id];
  return spec.count?'1':'0'+(spec.sep || '-')+'1';
}
export function wholeFrame(id,key) {
  if (id==='Yuki' && key===coverFrame) return key;
  if (!hasWholePortrait(id) || typeof key!=='string' || !/^\d{1,2}(?:[-_]\d{1,2})?$/.test(key)) return;
  const spec=portraits[id];
  if (spec.count) return String(Number(key))===key && Number(key)>=1 && Number(key)<=spec.count ? key : undefined;
  const sep=spec.sep || '-', [row,col]=key.split(sep).map(Number);
  if (row>=0 && row<spec.rows && col>=1 && col<=spec.cols && row+sep+col===key) return key;
}
function sameFaceFrames(id,frame) {
  const spec=portraits[id];
  if (spec.parallel) {
    const [row,col]=frame.split('-');
    if (spec.parallel.includes(Number(row))) return spec.parallel.map(n=>n+'-'+col);
  }
  return spec.groups?.find(g=>g.includes(frame)) || [frame];
}
export function wholeFace(id,frame,preferredFace) {
  const peers=sameFaceFrames(id,frame), spec=portraits[id];
  const label=table=>Object.entries(table || {}).find(([,key])=>peers.includes(key))?.[0];
  // A whole sprite can have two valid readings (e.g. Warden 9). Keep
  // the requested name only when this exact face crop really supports it.
  const preferred=typeof preferredFace==='string' && spec.faces?.[preferredFace];
  const face=preferred && peers.includes(preferred) ? preferredFace : label(spec.faces);
  return {face,reaction:label(spec.tones)};
}
export function frameForFace(id,face,reaction,current) {
  const spec=portraits[id], keys=[current,spec.faces?.[face],spec.tones?.[reaction]].filter(Boolean);
  return keys.find(key=>{
    const shown=wholeFace(id,key,face);
    return (!face || shown.face===face) && (!reaction || shown.reaction===reaction);
  });
}
export function frameForHand(id,label,standard,faceFrame) {
  if (!faceFrame) return standard;
  const spec=portraits[id], row=spec.handRows?.[label], peers=sameFaceFrames(id,faceFrame);
  if (row!==undefined) return peers.find(key=>key.startsWith(row+'-'));
  const choices=spec.hands?.[label] || [standard];
  return peers.find(key=>choices.includes(key));
}
export function restingFrame(id,frame) {
  return sameFaceFrames(id,frame)[0];
}
