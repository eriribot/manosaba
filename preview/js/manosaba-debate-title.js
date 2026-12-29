// UI Timeline tracks bind to the prefab's RectTransforms and CanvasGroups.
// Root coordinates are the original 2560 × 1440 Unity canvas, Y upwards.
const clamp=x=>Math.min(1,Math.max(0,x));
export const isDebateTitle=name=>name==='BeginDebateText'||name==='EndDebateText';

export class DebateTitle {
  constructor(){this.images=new Map();this.tints=new Map();}
  async load(scene,language){
    const files=new Set(scene.nodes.map(n=>n.image).filter(Boolean));
    await Promise.all([...files].map(async file=>{
      const localized=language==='ja'?file.replace('@ZhHans','@Ja'):file;
      const img=new Image();
      img.src='/resource/'+localized.split('/').map(encodeURIComponent).join('/');
      await img.decode();this.images.set(file,img);
    }));
  }
  image(file,color){
    const rgb=color.slice(0,3).map(c=>Math.round(clamp(c)*255));
    const source=this.images.get(file);
    if(rgb.every(n=>n===255))return source;
    const key=file+':'+rgb.join(',');
    if(this.tints.has(key))return this.tints.get(key);
    const canvas=document.createElement('canvas');canvas.width=source.naturalWidth;canvas.height=source.naturalHeight;
    const ctx=canvas.getContext('2d');ctx.drawImage(source,0,0);
    ctx.globalCompositeOperation='multiply';ctx.fillStyle='rgb('+rgb.join(',')+')';ctx.fillRect(0,0,canvas.width,canvas.height);
    ctx.globalCompositeOperation='destination-in';ctx.drawImage(source,0,0);
    if(this.tints.size>=24)this.tints.delete(this.tints.keys().next().value);
    this.tints.set(key,canvas);return canvas;
  }
  frame(ctx,nodes){
    const {width,height}=ctx.canvas;
    ctx.setTransform(1,0,0,1,0,0);ctx.clearRect(0,0,width,height);
    for(const n of nodes){
      const p=nodes[n.parent];
      n.visible=n.on && (!p||p.visible);
      if(!n.visible)continue;
      n.opacity=(p?.opacity??1)*(n.properties.groupAlpha??n.alpha??1);
      const [lo,hi,delta,pivot,anchored]=n.rect||[[0,0],[0,0],[0,0],[0,0],[0,0]];
      n.pivot=pivot;
      if(!p){
        n.w=2560;n.h=1440;n.matrix=new DOMMatrix([width/2560,0,0,-height/1440,0,height]);
      }else{
        n.w=p.w*(hi[0]-lo[0])+delta[0];n.h=p.h*(hi[1]-lo[1])+delta[1];
        const x=p.w*(lo[0]+(hi[0]-lo[0])*pivot[0]-p.pivot[0])+(n.properties.ax??anchored[0]);
        const y=p.h*(lo[1]+(hi[1]-lo[1])*pivot[1]-p.pivot[1])+(n.properties.ay??anchored[1]);
        const [qx,qy,qz,qw]=n.q,angle=Math.atan2(2*(qw*qz+qx*qy),1-2*(qy*qy+qz*qz))*180/Math.PI;
        n.matrix=p.matrix.translate(x,y).rotate(angle).scale(n.s[0],n.s[1]);
      }
      if(!n.image||n.opacity*n.color[3]<=0)continue;
      ctx.setTransform(n.matrix.scale(1,-1));ctx.globalAlpha=clamp(n.opacity*n.color[3]);
      ctx.drawImage(this.image(n.image,n.color),-n.w*pivot[0],-n.h*(1-pivot[1]),n.w,n.h);
    }
    ctx.globalAlpha=1;ctx.setTransform(1,0,0,1,0,0);
  }
}
