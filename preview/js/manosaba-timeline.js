// Unity's compiled playable timelines. Times are seconds, curves use coefficients relative to each key.
import {storyClock} from './manosaba-speed.js';
import {DebateTitle,isDebateTitle} from './manosaba-debate-title.js';
const BASE='/resource/Timeline/';
const W=1280,H=720;
const catalogs=new Map();
const json=name=>{
  if(!catalogs.has(name))catalogs.set(name,fetch(BASE+encodeURIComponent(name)+'.json').then(r=>{
    if(!r.ok)throw Error(name+' HTTP '+r.status);return r.json();
  }).catch(e=>{catalogs.delete(name);throw e;}));
  return catalogs.get(name);
};

export const isSpawnTimeline=name=>isDebateTitle(name)||/^(Reenact_|ObjectionCutIn_)/.test(name);

function scalar(curve,t){
  if(typeof curve==='number')return curve;
  if(curve.samples){
    const x=Math.max(0,Math.min(curve.samples.length-1,(t-curve.start)*curve.rate)),i=Math.floor(x);
    return curve.samples[i]+(curve.samples[Math.min(i+1,curve.samples.length-1)]-curve.samples[i])*(x-i);
  }
  if(!curve.length)return 0;
  let a=0,b=curve.length;
  while(a+1<b){const i=(a+b)>>1;if(curve[i][0]<=t)a=i;else b=i;}
  const [time,value,c3=0,c2=0,c1=0]=curve[a],x=Math.max(0,t-time);
  return ((c3*x+c2)*x+c1)*x+value;
}

function ramp(keys,t,index=1){
  if(t<=keys[0][0])return keys[0][index];
  for(let i=1;i<keys.length;i++)if(t<=keys[i][0]){
    const a=keys[i-1],b=keys[i],f=(t-a[0])/(b[0]-a[0]);return a[index]+(b[index]-a[index])*f;
  }
  return keys.at(-1)[index];
}
function particleCurve(c,t,random=0){
  if(c.mode===0)return c.hi;
  if(c.mode===3)return c.lo+(c.hi-c.lo)*random;
  const keys=c.keys;
  if(!keys.length)return c.hi;
  if(t<=keys[0][0])return c.hi*keys[0][1];
  for(let i=1;i<keys.length;i++)if(t<=keys[i][0]){
    const a=keys[i-1],b=keys[i],d=b[0]-a[0],x=(t-a[0])/d,u=1-x;
    return c.hi*(u*u*(1+2*x)*a[1]+x*u*u*d*a[3]+x*x*(3-2*x)*b[1]-x*x*u*d*b[2]);
  }
  return c.hi*keys.at(-1)[1];
}
function particleStarts(p,seed){
  // Stable per-emitter variation keeps scrubbing, fast-forward and reloading deterministic.
  let state=(seed||p.seed||1)>>>0;
  const rand=()=>{state^=state<<13;state^=state>>>17;state^=state<<5;return (state>>>0)/4294967296;};
  const times=[];for(let i=1;i<=p.rate*p.duration;i++)times.push(i/p.rate);
  for(const [t,n] of p.burst)for(let i=0;i<n;i++)times.push(t);
  return times.sort((a,b)=>a-b).map(born=>{
    const angle=rand()*Math.PI*2,rad=p.radius*Math.sqrt(1-p.thickness+rand()*p.thickness);
    const circle=p.shape===10||p.shape===0;
    return {born,life:particleCurve(p.life,0,rand()),size:particleCurve(p.size,0,rand()),speed:particleCurve(p.speed,0,rand()),
      rotation:particleCurve(p.rotation,0,rand()),x:circle?rad*Math.cos(angle):(rand()-.5)*p.box[0],
      y:circle?rad*Math.sin(angle):(rand()-.5)*p.box[1],z:circle?0:(rand()-.5)*p.box[2],
      dx:circle?Math.cos(angle):0,dy:circle?Math.sin(angle):0,dz:circle?0:1};
  });
}

function quaternion(e){
  const [x,y,z]=e.map(v=>v*Math.PI/360);
  const a=Math.cos(x),b=Math.sin(x),c=Math.cos(y),d=Math.sin(y),g=Math.cos(z),h=Math.sin(z);
  return [b*c*g+a*d*h,a*d*g-b*c*h,a*c*h-b*d*g,a*c*g+b*d*h];
}
function local(n){
  const [x,y,z,w]=n.q,[sx,sy,sz]=n.s;
  return new DOMMatrix([(1-2*(y*y+z*z))*sx,2*(x*y+z*w)*sx,2*(x*z-y*w)*sx,0,
    2*(x*y-z*w)*sy,(1-2*(x*x+z*z))*sy,2*(y*z+x*w)*sy,0,
    2*(x*z+y*w)*sz,2*(y*z-x*w)*sz,(1-2*(x*x+y*y))*sz,0,...n.p,1]);
}
function applyClip(nodes,assets,track,span,time){
  const clip=assets.clips[span.clip];if(!clip)return;
  const t=Math.max(0,Math.min(clip.duration,time));
  for(const [path,key,curve] of clip.rows){
    const n=nodes[track.bind[path]];if(!n)continue;
    const v=curve.map(c=>scalar(c,t));
    switch(key){
      case 'on':n.on=v[0]>.5;break;
      case 'q':case 's':n[key]=v;break;
      case 'e':n.q=quaternion(v);break;
      case 'p':
        if(!path && span.offset)n.p=v.map((value,i)=>value+span.offset[i]-(span.remove?scalar(curve[i],0):0));
        else n.p=v;
        break;
      case 'a':case 'r':case 'g':case 'b':n.color['rgba'.indexOf(key)]=v[0];break;
      default:n.properties[key]=v[0];
    }
  }
}
function sample(nodes,assets,director,time){
  for(const track of director.tracks){
    if(track.kind==='infinite'){applyClip(nodes,assets,track,track,time);continue;}
    const spans=track.spans;
    let span=spans.find(s=>time>=s.start&&time<s.start+s.len);
    if(!span && time===director.duration)span=spans.find(s=>Math.abs(s.start+s.len-time)<.00001);
    if(spans[0]?.kind==='active'){
      if(nodes[track.target])nodes[track.target].on=Boolean(span);continue;
    }
    if(spans[0]?.kind==='control'){
      for(const s of spans)if(nodes[s.node]){nodes[s.node].on=s===span;if(s===span)nodes[s.node].control=s;}
      continue;
    }
    if(!span){
      const previous=spans.filter(s=>s.start+s.len<=time).at(-1),next=spans.find(s=>s.start>time);
      span=previous?.post?previous:next?.pre?next:null;
    }
    if(span?.kind==='anim'){
      const localTime=Math.max(0,Math.min(span.len,time-span.start))*span.speed+span.in;
      applyClip(nodes,assets,track,span,localTime);
    }
  }
}

const vertex='#version 300 es\nlayout(location=0) in vec2 xy;layout(location=1) in vec2 texCoord;out vec2 uv;out vec4 vs_INTERP0;void main(){gl_Position=vec4(xy/vec2(12.8,7.2),0.,1.);uv=texCoord;vs_INTERP0=vec4(texCoord,0.,0.);}';
const frag='#version 300 es\nprecision highp float;in vec2 uv;uniform sampler2D img;uniform vec4 color;uniform float maskCut;out vec4 result;void main(){result=texture(img,uv)*color;if(maskCut>=0.&&result.a<=maskCut)discard;}';

class TimelineGPU{
  constructor(){
    this.canvas=document.createElement('canvas');this.canvas.width=W;this.canvas.height=H;
    const gl=this.gl=this.canvas.getContext('webgl2',{alpha:true,antialias:true,stencil:true,premultipliedAlpha:true,preserveDrawingBuffer:true});
    if(!gl)throw Error('演出需要 WebGL 2');
    const prog=this.prog=gl.createProgram();
    for(const [kind,src] of [[gl.VERTEX_SHADER,vertex],[gl.FRAGMENT_SHADER,frag]]){
      const shader=gl.createShader(kind);gl.shaderSource(shader,src);gl.compileShader(shader);
      if(!gl.getShaderParameter(shader,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(shader));
      gl.attachShader(prog,shader);gl.deleteShader(shader);
    }
    gl.linkProgram(prog);if(!gl.getProgramParameter(prog,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(prog));gl.useProgram(prog);
    this.buf=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,this.buf);
    for(const [name,offset] of [['xy',0],['texCoord',8]]){
      const loc=gl.getAttribLocation(prog,name);gl.enableVertexAttribArray(loc);gl.vertexAttribPointer(loc,2,gl.FLOAT,false,16,offset);
    }
    this.idx=gl.createBuffer();gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,this.idx);
    this.color=gl.getUniformLocation(prog,'color');this.cut=gl.getUniformLocation(prog,'maskCut');
    gl.enable(gl.BLEND);gl.blendFuncSeparate(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA,gl.ONE,gl.ONE_MINUS_SRC_ALPHA);
    this.textures=new Map();this.bytes=0;
  }
  async acquire(file){
    let entry=this.textures.get(file);
    if(!entry){
      const gl=this.gl;
      entry={refs:0,bytes:0};this.textures.set(file,entry);
      entry.ready=(async()=>{
        const image=new Image();image.src='/resource/'+file.split('/').map(encodeURIComponent).join('/');await image.decode();
        const texture=gl.createTexture();gl.bindTexture(gl.TEXTURE_2D,texture);gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL,true);
        gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,image);
        gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);
        entry.tex=texture;entry.bytes=image.width*image.height*4;this.bytes+=entry.bytes;
      })().catch(e=>{this.textures.delete(file);throw Error(file+': '+e.message);});
    }
    entry.refs++;await entry.ready;
  }
  release(files){
    for(const file of files){const entry=this.textures.get(file);if(entry)entry.refs--;}
    for(const [key,entry] of this.textures){
      if(this.bytes<96*1024*1024)break;
      if(entry.refs||!entry.tex)continue;
      this.gl.deleteTexture(entry.tex);this.textures.delete(key);this.bytes-=entry.bytes;
    }
  }
  material(mat,texture,nodes,time){
    const gl=this.gl;
    this.materials ||= new Map();
    let p=this.materials.get(mat.name);
    if(!p){
      const prog=gl.createProgram();
      for(const [type,source] of [[gl.VERTEX_SHADER,vertex],[gl.FRAGMENT_SHADER,mat.fragment]]){
        const s=gl.createShader(type);gl.shaderSource(s,source);gl.compileShader(s);
        if(!gl.getShaderParameter(s,gl.COMPILE_STATUS))throw Error(mat.name+': '+gl.getShaderInfoLog(s));
        gl.attachShader(prog,s);gl.deleteShader(s);
      }
      gl.linkProgram(prog);if(!gl.getProgramParameter(prog,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(prog));
      p={prog,uniforms:Object.fromEntries(Object.keys(mat.uniforms).map(k=>[k,gl.getUniformLocation(prog,k)]))};
      this.materials.set(mat.name,p);
    }
    gl.useProgram(p.prog);let unit=0;
    for(const [k,loc] of Object.entries(p.uniforms)){
      if(!loc)continue;
      const type=mat.uniforms[k];
      if(type==='sampler2D'){
        gl.activeTexture(gl.TEXTURE0+unit);gl.bindTexture(gl.TEXTURE_2D,k==='_MainTex'?texture:this.textures.get(mat.maps[k])?.tex);
        gl.uniform1i(loc,unit++);
      }else if(type==='float')gl.uniform1f(loc,k==='_UnscaledTime'?time:nodes.properties[k]??mat.floats[k]??0);
      else if(type==='vec4')gl.uniform4fv(loc,k==='_TimeParameters'?[time,Math.sin(time),Math.cos(time),0]:(mat.colors[k]||[0,0,0,0]));
      else if(type==='vec2')gl.uniform2f(loc,0,0);
    }
    const modes=[gl.ZERO,gl.ONE,gl.DST_COLOR,gl.SRC_COLOR,gl.ONE_MINUS_DST_COLOR,gl.SRC_ALPHA,
      gl.ONE_MINUS_SRC_COLOR,gl.DST_ALPHA,gl.ONE_MINUS_DST_ALPHA,gl.SRC_ALPHA_SATURATE,gl.ONE_MINUS_SRC_ALPHA];
    gl.blendFuncSeparate(...mat.blend.map(i=>modes[i]));
  }
  mesh(nodes,i,g,assets,mask,time=0){
    const n=nodes[i],m=n.matrix,gl=this.gl,geo=assets.geometry[g];
    const tex=this.textures.get(geo.file)?.tex;if(!tex)return;
    const src=geo.v,out=new Float32Array(src.length);
    // Unity SpriteSkin transforms a vertex by boneWorld * bindPose, then blends its bone weights.
    const bones=n.bones?.map((id,j)=>{
      const b=geo.bind?.[j];return b?nodes[id].matrix.multiply(new DOMMatrix(b)):null;
    });
    for(let k=0;k<src.length;k+=4){
      const x=src[k],y=src[k+1],weights=geo.weights?.[k/4];
      if(bones?.length && weights?.length){
        for(const [j,w] of weights){const b=bones[j];if(!b)continue;
          out[k]+=w*(b.m11*x+b.m21*y+b.m41);out[k+1]+=w*(b.m12*x+b.m22*y+b.m42);}
      }else{out[k]=m.m11*x+m.m21*y+m.m41;out[k+1]=m.m12*x+m.m22*y+m.m42;}
      out[k+2]=src[k+2];out[k+3]=src[k+3];
    }
    const mat=!mask&&assets.materials[n.draw?.material];
    if(mat?.fragment)this.material(mat,tex,n,time);
    else{
      gl.useProgram(this.prog);gl.activeTexture(gl.TEXTURE0);gl.bindTexture(gl.TEXTURE_2D,tex);
      gl.uniform4fv(this.color,mask?[1,1,1,1]:n.color);gl.uniform1f(this.cut,mask?.001:-1);
      gl.blendFuncSeparate(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA,gl.ONE,gl.ONE_MINUS_SRC_ALPHA);
    }
    gl.bufferData(gl.ARRAY_BUFFER,out,gl.STREAM_DRAW);
    geo.indices||=new Uint16Array(geo.tri);gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,geo.indices,gl.STREAM_DRAW);
    gl.drawElements(gl.TRIANGLES,geo.indices.length,gl.UNSIGNED_SHORT,0);
  }
  particles(n,time){
    const p=n.particle,m=n.matrix,gl=this.gl,clock=time-n.control.start;
    p.instances||=new Map();const seed=n.control.seed;
    if(!p.instances.has(seed))p.instances.set(seed,particleStarts(p,seed));
    gl.useProgram(this.prog);gl.activeTexture(gl.TEXTURE0);gl.uniform1f(this.cut,-1);
    gl.blendFuncSeparate(gl.SRC_ALPHA,p.add?gl.ONE:gl.ONE_MINUS_SRC_ALPHA,gl.ONE,gl.ONE_MINUS_SRC_ALPHA);
    gl.disable(gl.STENCIL_TEST);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,new Uint16Array([0,1,2,2,1,3]),gl.STREAM_DRAW);
    for(const q of p.instances.get(seed)){
      const age=clock-q.born;if(age<0||age>=q.life)continue;
      const t=age/q.life,alpha=ramp(p.alpha,t)*p.color[3];if(alpha<=.001)continue;
      const speed=q.speed,limit=p.limit,travel=p.dampen&&speed>limit?
        age*limit+(speed-limit)*(1-Math.exp(-p.dampen*60*age))/(p.dampen*60):age*speed;
      const x=q.x+q.dx*travel,y=q.y+q.dy*travel,z=q.z+q.dz*travel;
      const cx=m.m11*x+m.m21*y+m.m31*z+m.m41,cy=m.m12*x+m.m22*y+m.m32*z+m.m42-4.905*p.gravity*age*age;
      const scale=q.size*(p.resize?particleCurve(p.resize,t):1)*.5;
      const cs=Math.cos(q.rotation)*scale,sn=Math.sin(q.rotation)*scale;
      const verts=[];for(const [u,v] of [[0,0],[1,0],[0,1],[1,1]]){
        const a=u*2-1,b=v*2-1;verts.push(cx+cs*a-sn*b,cy+sn*a+cs*b,u,v);
      }
      const frame=Math.floor(particleCurve(p.frames,t)*p.cycles*p.files.length)%p.files.length;
      gl.bindTexture(gl.TEXTURE_2D,this.textures.get(p.files[Math.max(0,frame)])?.tex);
      gl.uniform4fv(this.color,[...p.color.slice(0,3).map((v,i)=>v*ramp(p.rgb,t,i+1)),alpha]);
      gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(verts),gl.STREAM_DRAW);gl.drawElements(gl.TRIANGLES,6,gl.UNSIGNED_SHORT,0);
    }
  }
  render(nodes,assets,order,time){
    const gl=this.gl;
    gl.viewport(0,0,W,H);gl.clearColor(0,0,0,0);gl.stencilMask(255);gl.clearStencil(0);gl.clear(gl.COLOR_BUFFER_BIT|gl.STENCIL_BUFFER_BIT);
    const masks=nodes.flatMap((n,i)=>n.visible&&n.mask?[i]:[]);
    if(masks.length){
      gl.enable(gl.STENCIL_TEST);gl.colorMask(false,false,false,false);
      gl.stencilFunc(gl.ALWAYS,1,255);gl.stencilOp(gl.KEEP,gl.KEEP,gl.REPLACE);
      for(const i of masks)this.mesh(nodes,i,nodes[i].mask,assets,true);
      gl.colorMask(true,true,true,true);gl.stencilMask(0);gl.stencilOp(gl.KEEP,gl.KEEP,gl.KEEP);
    }
    for(const i of order){
      const n=nodes[i];if(!n.visible)continue;
      if(n.particle){if(n.control)this.particles(n,time);continue;}
      if(!n.draw.on||(n.color[3]<=0&&!assets.materials[n.draw.material]?.fragment))continue;
      if(n.draw.mask){gl.enable(gl.STENCIL_TEST);gl.stencilFunc(n.draw.mask===1?gl.EQUAL:gl.NOTEQUAL,1,255);}
      else gl.disable(gl.STENCIL_TEST);
      this.mesh(nodes,i,n.draw.sprite,assets,false,time);
    }
    gl.disable(gl.STENCIL_TEST);
    return this.canvas;
  }
}
let gpu;
export class SpawnTimeline{
  static async create(name,params=[],language='zh'){
    if(isDebateTitle(name)){
      const scene=await json(name),player=new SpawnTimeline(name,params,scene,scene);
      await player.title.load(scene,language);
      return player;
    }
    const [asset,scene]=await Promise.all([json('assets'),json(name)]);
    const player=new SpawnTimeline(name,params,asset,scene);
    const results=await Promise.allSettled([...player.files].map(file=>player.gpu.acquire(file)));
    const failure=results.find(r=>r.status==='rejected');if(failure){player.dispose();throw failure.reason;}
    return player;
  }
  constructor(name,params,assets,scene){
    Object.assign(this,{name,params,assets,scene});
    if(scene.ui)this.title=new DebateTitle();
    else this.gpu=gpu||=new TimelineGPU();
    const order=i=>(scene.nodes[i].draw||scene.nodes[i].particle).order;
    this.order=scene.nodes.flatMap((n,i)=>n.draw||n.particle?[i]:[]).sort((a,b)=>order(a)-order(b));
    this.files=new Set(scene.nodes.flatMap(n=>[n.draw?.sprite,n.mask]).filter(Boolean).map(k=>assets.geometry[k].file));
    for(const n of scene.nodes){
      for(const file of Object.values(assets.materials?.[n.draw?.material]?.maps||{}))this.files.add(file);
      for(const file of n.particle?.files||[])this.files.add(file);
    }
    this.canvas=document.createElement('canvas');this.canvas.width=W;this.canvas.height=H;
    this.ctx=this.canvas.getContext('2d');this.storyIndex=Math.trunc(Number(params[0])||0);this.sources=[];
    this.phase=scene.cut?'cut':this.storyIndex===0?'open':'story';this.time=0;this.raf=0;
    this.finished=new Promise(r=>{this.finishSpawn=r;});
  }
  director(phase){return phase==='story'?(this.scene.story[this.storyIndex]||this.scene.story[0]):this.scene[phase];}
  frame(phase,time){
    const director=this.director(phase);
    const t=Math.max(0,Math.min(director.duration,time));
    const nodes=this.scene.nodes.map(n=>({...n,color:[...(n.tint||n.draw?.color||[1,1,1,1])],properties:{}}));
    if(phase==='close')sample(nodes,this.assets,this.director('story'),this.storyTime||0);
    sample(nodes,this.assets,director,t);
    if(this.title){this.title.frame(this.ctx,nodes);return this.canvas;}
    if(this.scene.variants){
      const keep=this.scene.variants[this.storyIndex]||[];
      for(const list of this.scene.variants)for(const i of list)nodes[i].on=keep.includes(i);
    }
    for(const n of nodes){
      const p=nodes[n.parent];n.visible=n.on&&(!p||p.visible);n.matrix=p?p.matrix.multiply(local(n)):local(n);
    }
    const rendered=this.gpu.render(nodes,this.assets,this.order,t);
    this.ctx.globalCompositeOperation='copy';this.ctx.drawImage(rendered,0,0);
    return this.canvas;
  }
  state(now=storyClock.now()){
    const state={phase:this.phase,time:this.time,storyTime:this.storyTime};
    if(this.started==null)return state;
    const duration=this.director(this.phase).duration;
    const elapsed=Math.max(0,(now-this.started)/1000);
    return {...state,time:this.phase==='story'&&this.director('story').wrap===1&&duration>0?elapsed%duration:Math.min(duration,elapsed)};
  }
  async start({phase=this.phase,time=0,storyTime,present,audio,instant=false}){
    this.present=present;this.audio=audio;this.storyTime=storyTime;
    this.unsubscribe=storyClock.onChange(()=>{
      if(!this.audio || !this.soundDirector || this.started==null)return;
      this.stopSounds();
      this.scheduleSounds(this.soundDirector,this.state().time);
    });
    this.play(phase,time,instant);
    await this.presented;return this.canvas;
  }
  play(phase,time=0,instant=false){
    if(this.phase==='story'&&phase==='close')this.storyTime=this.state().time;
    cancelAnimationFrame(this.raf);this.stopSounds();
    this.phase=phase;this.time=time;
    this.resolveBoundary?.();this.boundary=new Promise(r=>{this.resolveBoundary=r;});
    const director=this.director(phase);this.started=storyClock.now()-time*1000;
    this.soundDirector=instant?null:director;
    if(instant&&phase!=='story'){this.finishPhase(true);return;}
    if(!instant)this.scheduleSounds(director,time);
    this.paint(time);
    const tick=now=>{
      if(this.dead)return;
      const clock=this.state();
      if((this.phase!=='story'||director.wrap!==1)&&clock.time>=director.duration){this.finishPhase(false);return;}
      if(this.lastPaint==null||now-this.lastPaint>=1000/60-1){this.paint(clock.time);this.lastPaint=now;}
      this.raf=requestAnimationFrame(tick);
    };
    if(director.duration>0)this.raf=requestAnimationFrame(tick);
    if(phase==='story'&&director.duration===0){this.resolveBoundary?.();this.finishSpawn();this.started=null;}
  }
  paint(time){this.frame(this.phase,time);this.presented=this.present?.(this.canvas);}
  finishPhase(instant){
    cancelAnimationFrame(this.raf);this.stopSounds();const phase=this.phase;
    this.time=this.director(phase).duration;this.started=null;this.paint(this.time);this.resolveBoundary?.();
    if(phase==='open')this.play('story',0,instant);
    else this.finishSpawn();
  }
  async scheduleSounds(director,t){
    const audio=this.audio;if(!audio?.context)return;
    const ctx=audio.context(),bus=audio.buses?.get('sfx');
    if(!bus)return;
    const epoch=this.soundSerial;
    for(const track of director.tracks)for(const span of track.spans||[]){
      if(span.kind!=='audio'||span.start+span.len<=t)continue;
      const file=span.file;
      audio.timelineSounds||=new Map();
      if(!audio.timelineSounds.has(file))audio.timelineSounds.set(file,fetch(BASE+encodeURIComponent(file)+'.wav').then(r=>r.arrayBuffer()).then(b=>ctx.decodeAudioData(b)));
      try{
        const buffer=await audio.timelineSounds.get(file);
        if(this.dead||this.soundSerial!==epoch)return;
        const at=this.state().time,offset=span.in+Math.max(0,at-span.start);
        if(offset>=buffer.duration||at>=span.start+span.len)continue;
        const source=ctx.createBufferSource(),gain=ctx.createGain();source.buffer=buffer;source.connect(gain);gain.connect(bus);gain.gain.value=span.volume;
        source.playbackRate.value=storyClock.rate;
        source.start(ctx.currentTime+Math.max(0,span.start-at)/storyClock.rate,offset,Math.min(buffer.duration-offset,span.len-Math.max(0,at-span.start)));
        this.sources.push(source);source.onended=()=>{source.disconnect();gain.disconnect();};
      }catch(e){console.warn('Timeline audio',file,e);}
    }
  }
  stopSounds(){this.soundSerial=(this.soundSerial||0)+1;for(const s of this.sources){try{s.stop();}catch{}}this.sources=[];}
  skip(){if(this.phase!=='story'&&this.started!=null)this.finishPhase(true);}
  dispose(){
    if(this.dead)return;this.dead=true;this.unsubscribe?.();this.stopSounds();cancelAnimationFrame(this.raf);
    this.resolveBoundary?.();this.finishSpawn();this.gpu?.release(this.files);
  }
}
