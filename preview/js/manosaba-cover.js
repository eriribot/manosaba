// The face, clothing and both arms are original prefab pieces. No additional bitmap.
const faces = {
  ema: 'Default,Angle01/Head01/Facial01/Eyes01>Eyes01_Normal_Lifeless01,Angle01/Head01/Facial01/Mouth01>Mouth01_Smile_Closed,Cheeks1-Flushed,Pale1-1',
  hiro: 'Default,Angle01/Head01/Facial01/Eyes01>Eyes01_Surprised_Open,Angle01/Head01/Facial01/Mouth01>Mouth01_Smile_Open,Cheeks1-Flushed,Pale1-1',
  leia: 'Default,Angle01/Facial/Eyes>Eyes_Surprised_Open02,Angle01/Facial/Mouth>Mouth_Smile_Open01,Cheeks-Flushed,Pale-2',
  coco: 'Default,Angle01/Facial/Eyes>Eyes_Fearful_Open,Angle01/Facial/Mouth>Mouth_Smile_Closed,Cheeks-Flushed,Pale-1',
  alisa: 'Default,Angle01/Facial/Eyes>Eyes_Angry_Open03,Angle01/Facial/Mouth>Mouth_Smile_Closed,Cheeks-Flushed,Pale-1',
  sherry: 'Default,Angle01/Facial/Eyes>Eyes_Fearful_Open02,Angle01/Facial/Mouth>Mouth_Smile_Closed,Cheeks-Flushed,Pale-1',
  noah: 'Default,Angle01/Facial/Eyes>Eyes_Surprised_Open02,Angle01/Facial/Mouth>Mouth_Smile_Closed,Cheeks-Flushed,Pale-1',
  miria: 'Default,Angle01/Facial/Eyes>Eyes_Surprised_Lifeless01,Angle01/Facial/Mouth>Mouth_Smile_Closed,Cheeks-Flushed,Pale-2',
  nanoka: 'Normal1,Angle01/Head/Head01/Eyes01>Eyes01_Rage_Open01,Angle01/Head/Head01/Mouth01>Mouth01_Smile_Closed01,Cheeks1_Flushed,Pale1_1',
  hanna: 'Default,Angle01/Head01/Facial01/Eyes01>Eyes01_Fearful_Open,Angle01/Head01/Facial01/Mouth01>Mouth01_Smile_Open,Cheeks1-Flushed,Pale1-1',
  margo: 'Default,Angle01/Facial/Eyes>Eyes_Surprised_Open,Angle01/Facial/Mouth>Mouth_Smile_Middle,Cheeks-Flushed,Pale-1',
  meruru: 'Normal1,Angle01/Head/Head01/Eyes01>Eyes01_Surprised_Open01,Angle01/Head/Head01/Mouth01>Mouth01_Smile_Closed01,Cheeks1_Flushed,Pale1_1',
  anan: 'Default,Angle01/Head/Facial/Eyes>Eyes_Fearful_Open,Angle01/Head/Facial/Mouth>Mouth_Smile_Open,Cheeks-Flushed,Pale-1',
};

// [piece, dx, dy, mirror axis (0 for none), degrees, shoulder x, shoulder y, scaleY]
// Coordinates refer to the 1000 x 1440 portrait, before mirroring and translation.
const arms = {
  leia: [['R08',3,8,0,5,422,268,.72], ['R08',-3,8,500,5,422,268,.72]],
  ema: [['R11',4,7,0,7,400,414,.84], ['L15',-3,3,0,-7,625,407,.84]],
  hiro: [['R09',-6,3,0,5,438,363,.78], ['L10',4,3,0,-3,697,368,.67]],
  alisa: [['R08',0,0], ['L11',0,0,0,-13,580,474]],
  coco: [['R09',-13,-16], ['L07',-18,-26]],
  nanoka: [['R05',-9,9], ['L11',-16,11]],
  miria: [['R09',-5,0,0,-5,417,480,1.21], ['R09',5,3,505,-5,417,480,1.21]],
  sherry: [['L07',8,-11,497,-11,608,389], ['L07',-10,-7,0,-10,608,389]],
  margo: [['R04',20,-1], ['L04',10,-14]],
  meruru: [['R11',-9,-26,0,-8,407,461], ['L12',6,-23,0,9,575,461]],
  anan: [['R06',-15,5], ['L07',20,3]],
  hanna: [['L01'], ['R04']],
};

// Noah's ready-made raised hands hold a spray can. Assemble the open hand
// and the quilted shoulders from her spread pose with the pointed arm's cuff.
async function noahArms(composer,ctx) {
  const [right,left,bent]=await Promise.all(['R03','L03','R04'].map(piece=>
    composer.image(composer.spriteUrl('noah','Arm'+piece))));
  function patch(image,path,a,b,c,d,x,y){
    ctx.save();
    ctx.transform(a,b,c,d,x,y);
    ctx.clip(new Path2D(path));
    ctx.drawImage(image,0,0);
    ctx.restore();
  }
  const k=1440/3755;
  patch(right,'M 550 0 H 1119 V 640 L 970 533 L 805 469 L 610 400 L 540 365 Z',k,0,0,k,66,339);
  patch(left,'M 0 0 H 634 L 635 345 L 415 490 L 0 640 Z',k,0,0,k,489,345);
  for (const side of [1,-1]){
    ctx.save();
    if(side<0){ctx.translate(990,0);ctx.scale(-1,1);}
    ctx.save();
    ctx.translate(430,315);
    ctx.rotate(116*Math.PI/180);
    ctx.scale(.41,.41);
    ctx.drawImage(right,0,488,229,238,-227,-107,229,238);
    ctx.restore();
    patch(bent,'M 0 550 L 201 526 L 280 419 L 278 215 L 412 237 Q 465 243 516 271 L 614 276 V 850 H 0 Z',
      k,0,0,k,255,219);
    ctx.restore();
  }
}

export async function composeCover(composer, actor, id, selectLayers) {
  if (id==='yuki') {
    const {composeYukiCover}=await import('./manosaba-cover-yuki.js');
    return composeYukiCover(composer,actor);
  }
  const {indices,unknown}=selectLayers(actor,faces[id].split(','));
  if (unknown.length) throw Error(id+' unknown cover keys: '+unknown);
  // Discard the default arm shadows, accessories and props along with the arms.
  const base=indices.map(i=>actor.layers[i]).filter(l=>!l.path.includes('Arm'));
  if(id==='sherry'){
    const shade=actor.layers.find(l=>l.image==='Pale02');
    base.push({...shade,color:[1,1,1,.49]});
  }
  const poses=arms[id] ?? [];
  const [canvas,...parts]=await Promise.all([composer.paint(id,base),
    ...poses.map(([piece])=>composer.image(composer.spriteUrl(id,'Arm'+piece)))]);
  const ctx=canvas.getContext('2d');
  ctx.globalCompositeOperation='source-over';
  if(id==='noah') await noahArms(composer,ctx);
  poses.forEach(([piece,dx=0,dy=0,mirror,angle=0,x=0,y=0,scaleY=1],i)=>{
    const {rect}=actor.layers.find(l=>l.image==='Arm'+piece);
    ctx.save();
    ctx.translate(dx,dy);
    if(mirror){ctx.translate(mirror*2,0);ctx.scale(-1,1);}
    ctx.translate(x,y);
    ctx.rotate(angle*Math.PI/180);
    ctx.scale(1,scaleY);
    ctx.translate(-x,-y);
    ctx.drawImage(parts[i],...rect);
    ctx.restore();
  });
  return canvas;
}
