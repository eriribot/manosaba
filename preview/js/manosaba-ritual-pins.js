// Shared by the ritual, the activity map and the file:// dossier experiment.
(() => {
  const scaleRadius = 152;
  // Older offline resource packs have only the eleven original pins.
  const paperDolls = {Hiro:'2-3-2_Hiro',Noah:'Noa',Yuki:'2-6-1_Yuki'};

  function ringInk(ctx,w) {
    const c=w/2, tau=2*Math.PI, step=tau/13;
    const point=(r,t)=>[c+r*Math.cos(t),c+r*Math.sin(t)];
    ctx.strokeStyle='#594942';ctx.lineWidth=.95;
    for(const r of [63,101,145,scaleRadius,157]) {
      ctx.beginPath();ctx.arc(c,c,r,0,tau);ctx.stroke();
    }
    ctx.save();ctx.globalAlpha=.24;
    for(let i=0;i<13;i++) {
      const angle=i*step-Math.PI/2;
      ctx.beginPath();ctx.moveTo(...point(104,angle));
      ctx.lineTo(...point(104,angle+step*4));ctx.lineTo(...point(104,angle+step*8));ctx.stroke();
    }
    ctx.restore();
    for(let i=0;i<104;i++) {
      const angle=i*tau/104-Math.PI/2;
      ctx.beginPath();ctx.moveTo(...point(i%8===0?145:149,angle));ctx.lineTo(...point(scaleRadius,angle));ctx.stroke();
    }
  }

  function picture(url,css) {
    const image=document.createElement('img');
    image.src=url;image.alt='';image.draggable=false;image.className=css;
    return image;
  }

  function badge(id,asset) {
    const crest=document.createElement('i');
    crest.className='w-herald';
    const pin=picture(asset('Spawn/_textures/Pin_'+id+'.png'),'w-pin');
    crest.append(pin);
    const paperDoll=paperDolls[id];
    if (paperDoll) {
      pin.addEventListener('error',()=>{
        pin.src=asset('Spawn/_textures/Pin_Nanoka.png');
        const face=document.createElement('i');
        face.className='w-paper-face';
        face.dataset.id=id;
        face.append(picture(asset('Spawn/_textures/'+paperDoll+'.png'),''));
        crest.append(face);
      },{once:true});
    }
    return crest;
  }

  function renderPin(node,index,id,p,fate,asset) {
    const angle=index*2*Math.PI/13-Math.PI/2, radius=scaleRadius/360*100;
    node.style.left=(50+radius*Math.cos(angle))+'%';
    node.style.top=(50+radius*Math.sin(angle))+'%';
    node.disabled=!p;
    if (!p) {
      node.textContent='◇';
      return;
    }
    node.dataset.id=id;
    node.dataset.fate=fate;
    node.dataset.anchored=String(p.ritual_anchored);
    const number=document.createElement('span');
    number.className='w-number';number.textContent=p.prisoner_no;
    node.append(badge(id,asset),number);
    if (fate==='dead') {
      const cross=document.createElement('i');
      cross.className='w-cross';
      node.append(cross);
    }
  }
  globalThis.ManosabaRitualPins=Object.freeze({badge,ringInk,renderPin});
})();
