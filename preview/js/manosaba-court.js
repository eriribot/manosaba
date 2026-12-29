// The static venue uses the Unity prefab's transformed meshes, UVs and material texture tiling.
// Characters share the ordinary compositor; their quads use the original 3D seat coordinates.
const W = 1280, H = 720;
const rad = degrees => degrees * Math.PI / 180;
let effects;
export function courtEffects() {
  return effects ||= fetch('/resource/manosaba-court-effects.json').then(r=>{
    if(!r.ok)throw Error('法庭演出资源 HTTP '+r.status);
    return r.json();
  }).catch(e=>{effects=null;throw e;});
}

// VibrationHelper.EvaluateStrength in v1.1.2. Frequency is the whole motion's half-wave count.
export function courtVibration(motion,elapsed,random=Math.random) {
  const t=elapsed/motion.duration;
  if (!(t>0 && t<1))return [0,0,0];
  const gain=Math.exp(-motion.frequency*motion.damping*t/(2*Math.PI))*Math.cos((motion.frequency-.5)*Math.PI*t);
  return motion.force.map(f=>f*gain*(motion.random ? 2*random()-1 : 1));
}
const vertex = `#version 300 es
in vec3 pos; in vec2 uv;
uniform vec3 eye; uniform vec3 angles; uniform vec3 shake; uniform int flatQuad; out vec2 tex; out vec3 world;
void main(){
  if(flatQuad==1){gl_Position=vec4(pos.xy,0.0,1.0);tex=uv;world=vec3(0.0);return;}
  vec3 v=pos-eye; float y=angles.y, p=angles.x, r=angles.z;
  v=vec3(cos(y)*v.x-sin(y)*v.z,v.y,sin(y)*v.x+cos(y)*v.z);
  v=vec3(v.x,cos(p)*v.y+sin(p)*v.z,-sin(p)*v.y+cos(p)*v.z);
  vec2 xy=mat2(cos(r),-sin(r),sin(r),cos(r))*v.xy;
  xy-=shake.xy;v.z-=shake.z;
  float f=3.7320508;
  gl_Position=vec4(xy.x*f*0.5625,xy.y*f,v.z*1.002002-0.2002002,v.z);
  tex=uv;world=pos;
}`;
const fragment = `#version 300 es
precision highp float;
in vec2 tex; in vec3 world; out vec4 color;
uniform sampler2D art,displacement,noiseA,noiseB,mask,gradient,sceneDepth;
uniform vec3 split,litColor,lightPos,lightDir,spot,particleColor,tint;
uniform vec4 noiseUV1,noiseUV2,distUV,maskUV;
uniform vec4 density,flame;
uniform float clock,depthFade,intensity,screenAlpha;uniform int mode;
void main(){
  if(split.z != 0.0 && (gl_FragCoord.x/1280.0-split.x-(gl_FragCoord.y/720.0-.5)*split.y)*split.z < 0.0)discard;
  if(mode==3){color=vec4(texture(art,tex).rgb,screenAlpha);return;}
  if(mode==2){
    float dist=texture(displacement,tex*distUV.xy+clock*distUV.zw).r*flame.x*.1;
    float a=texture(noiseA,tex*noiseUV1.xy+clock*noiseUV1.zw+dist).r;
    float b=texture(noiseB,tex*noiseUV2.xy+clock*noiseUV2.zw+dist).r;
    float n=clamp(pow(max(a*b,0.),density.x)*density.y,0.,1.)*density.z;
    float shape=texture(mask,tex*maskUV.xy+maskUV.zw+dist*flame.y).r;
    shape=clamp(pow(max(shape,0.),density.w)*flame.z,0.,1.);
    float opacity=shape-n*texture(gradient,tex+vec2(0.,.4)).r;
    float sceneZ=texture(sceneDepth,gl_FragCoord.xy/vec2(1280.,720.)).r;
    float linearZ=.1/(1.-sceneZ*.999);
    float fade=clamp((linearZ-1./gl_FragCoord.w)/depthFade,0.,1.);
    color=vec4(max(opacity,0.)*particleColor,clamp((opacity-flame.w)*fade,0.,1.));
    return;
  }
  color=texture(art,tex);
  if(color.a<0.015) discard;
  color.rgb *= tint;
  if(mode==1){
    vec3 toLight=lightPos-world;
    float d2=max(dot(toLight,toLight),.0001),angle=dot(-normalize(toLight),lightDir);
    float cone=clamp((angle-spot.y)/(spot.x-spot.y),0.,1.);
    float falloff=clamp(1.-pow(d2/(spot.z*spot.z),2.),0.,1.);
    float light=intensity*cone*cone*falloff*falloff/d2;
    color.rgb *= mix(vec3(1.),litColor,light/(1.+light));
  }
}`;

export class CourtRenderer {
  constructor(composer, catalog, portraitActors) {
    this.composer=composer;
    this.catalog=catalog;
    this.portraitActors=portraitActors;
    this.canvas=document.createElement('canvas');
    this.canvas.width=W; this.canvas.height=H;
    const gl=this.gl=this.canvas.getContext('webgl2',{alpha:false,antialias:false,preserveDrawingBuffer:true});
    if (!gl) throw new Error('法庭需要 WebGL 2');
    this.program=gl.createProgram();
    for (const [kind,source] of [[gl.VERTEX_SHADER,vertex],[gl.FRAGMENT_SHADER,fragment]]) {
      const shader=gl.createShader(kind); gl.shaderSource(shader,source); gl.compileShader(shader);
      if (!gl.getShaderParameter(shader,gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(shader));
      gl.attachShader(this.program,shader); gl.deleteShader(shader);
    }
    gl.linkProgram(this.program);
    if (!gl.getProgramParameter(this.program,gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(this.program));
    gl.useProgram(this.program);
    const names='eye angles shake flatQuad split art displacement noiseA noiseB mask gradient sceneDepth litColor lightPos lightDir spot particleColor tint noiseUV1 noiseUV2 distUV maskUV density flame clock depthFade intensity screenAlpha mode'.split(' ');
    this.uniforms=Object.fromEntries(names.map(k=>[k,gl.getUniformLocation(this.program,k)]));
    gl.uniform1i(this.uniforms.flatQuad,0);
    gl.uniform3f(this.uniforms.tint,1,1,1);
    gl.uniform1f(this.uniforms.screenAlpha,1);
    this.buffer=gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER,this.buffer);
    const pos=gl.getAttribLocation(this.program,'pos'),uv=gl.getAttribLocation(this.program,'uv');
    gl.enableVertexAttribArray(pos);gl.vertexAttribPointer(pos,3,gl.FLOAT,false,20,0);
    gl.enableVertexAttribArray(uv);gl.vertexAttribPointer(uv,2,gl.FLOAT,false,20,12);
    gl.enable(gl.DEPTH_TEST);gl.enable(gl.BLEND);gl.blendFunc(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA);
    this.images=new Map();this.textures=new Map();this.billboards=new Map();
  }

  image(file) {
    if (!this.images.has(file)) {
      const img=new Image(); img.src='/resource/'+file.split('/').map(encodeURIComponent).join('/');
      this.images.set(file,img.decode().then(()=>img).catch(e=>{this.images.delete(file);throw e;}));
    }
    return this.images.get(file);
  }

  texture(key, image, repeat) {
    const gl=this.gl;
    if (this.textures.has(key)) {
      const t=this.textures.get(key); this.textures.delete(key); this.textures.set(key,t);return t;
    }
    const t=gl.createTexture();gl.bindTexture(gl.TEXTURE_2D,t);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL,true);
    gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,image);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,repeat?gl.REPEAT:gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,repeat?gl.REPEAT:gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);gl.generateMipmap(gl.TEXTURE_2D);
    this.textures.set(key,t);
    if(this.textures.size>18){
      for(const prior of this.textures.keys())if(!this.frameTextures?.has(prior)){
        gl.deleteTexture(this.textures.get(prior));this.textures.delete(prior);break;
      }
    }
    return t;
  }

  mesh(vertices,key,image,repeat) {
    const gl=this.gl;
    gl.bindTexture(gl.TEXTURE_2D,this.texture(key,image,repeat));
    this.geometry(vertices);
  }

  geometry(vertices) {
    const gl=this.gl;
    gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(vertices),gl.STREAM_DRAW);
    gl.drawArrays(gl.TRIANGLES,0,vertices.length/5);
  }

  async prepareFire() {
    const fx=await courtEffects(),gl=this.gl,u=this.uniforms,c=fx.fire.constants;
    const samplers={displacement:'_NoiseDistortion_Texture',noiseA:'_Noise_01_Texture',noiseB:'_Noise_02_Texture',mask:'_Mask_Texture',gradient:'_TextureSample2'};
    const images=await Promise.all(Object.values(samplers).map(k=>this.image(fx.fire.textures[k].file)));
    if(this.dead)return;
    this.fireTextures=[];
    Object.entries(samplers).forEach(([name,k],i)=>{
      const s=fx.fire.textures[k],t=gl.createTexture(),filter=s.point?gl.NEAREST:gl.LINEAR;
      gl.activeTexture(gl.TEXTURE1+i);gl.bindTexture(gl.TEXTURE_2D,t);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL,true);
      gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,images[i]);
      gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,filter);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,filter);
      for(const wrap of [gl.TEXTURE_WRAP_S,gl.TEXTURE_WRAP_T])gl.texParameteri(gl.TEXTURE_2D,wrap,s.repeat?gl.REPEAT:gl.CLAMP_TO_EDGE);
      gl.uniform1i(u[name],i+1);this.fireTextures.push(t);
    });
    // Copy opaque depth after each virtual camera so the soft particles intersect its own geometry.
    gl.activeTexture(gl.TEXTURE6);
    this.fireDepth=gl.createTexture();gl.bindTexture(gl.TEXTURE_2D,this.fireDepth);
    gl.texStorage2D(gl.TEXTURE_2D,1,gl.DEPTH_COMPONENT24,W,H);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.NEAREST);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.NEAREST);
    this.depthTarget=gl.createFramebuffer();gl.bindFramebuffer(gl.FRAMEBUFFER,this.depthTarget);
    gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.DEPTH_ATTACHMENT,gl.TEXTURE_2D,this.fireDepth,0);
    gl.drawBuffers([gl.NONE]);gl.readBuffer(gl.NONE);
    if(gl.checkFramebufferStatus(gl.FRAMEBUFFER)!==gl.FRAMEBUFFER_COMPLETE)throw Error('法庭粒子深度缓冲不可用');
    this.sceneTarget=gl.createFramebuffer();gl.bindFramebuffer(gl.FRAMEBUFFER,this.sceneTarget);
    this.sceneColor=gl.createRenderbuffer();gl.bindRenderbuffer(gl.RENDERBUFFER,this.sceneColor);
    gl.renderbufferStorage(gl.RENDERBUFFER,gl.RGBA8,W,H);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.RENDERBUFFER,this.sceneColor);
    this.sceneZ=gl.createRenderbuffer();gl.bindRenderbuffer(gl.RENDERBUFFER,this.sceneZ);
    gl.renderbufferStorage(gl.RENDERBUFFER,gl.DEPTH_COMPONENT24,W,H);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER,gl.DEPTH_ATTACHMENT,gl.RENDERBUFFER,this.sceneZ);
    if(gl.checkFramebufferStatus(gl.FRAMEBUFFER)!==gl.FRAMEBUFFER_COMPLETE)throw Error('法庭粒子颜色缓冲不可用');
    gl.bindFramebuffer(gl.FRAMEBUFFER,null);gl.uniform1i(u.sceneDepth,6);gl.activeTexture(gl.TEXTURE0);
    for(const [name,prefix] of [['noiseUV1','_Noise_01'],['noiseUV2','_Noise_02'],['distUV','_NoiseDistortion']])
      gl.uniform4f(u[name],...c[prefix+'_Scale'].slice(0,2),...c[prefix+'_Speed'].slice(0,2));
    gl.uniform4f(u.maskUV,...c._Mask_Scale.slice(0,2),...c._Mask_Offset.slice(0,2));
    gl.uniform4f(u.density,c._Noises_Power,c._Noises_Multiply,c._NoisesOpacityBoost,c._Mask_Power);
    gl.uniform4f(u.flame,c._DistortionAmount,c._DistortionMaskIntensity,c._Mask_Multiply,c._Dissolve);
    gl.uniform1f(u.depthFade,c._DepthFade);
    this.fireData=fx;
  }

  prepareFade() {
    if (this.fadeTarget) return;
    const gl=this.gl;
    this.fadeColor=gl.createTexture();
    gl.activeTexture(gl.TEXTURE0);gl.bindTexture(gl.TEXTURE_2D,this.fadeColor);
    gl.texStorage2D(gl.TEXTURE_2D,1,gl.RGBA8,W,H);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
    this.fadeDepth=gl.createRenderbuffer();gl.bindRenderbuffer(gl.RENDERBUFFER,this.fadeDepth);
    gl.renderbufferStorage(gl.RENDERBUFFER,gl.DEPTH_COMPONENT24,W,H);
    this.fadeTarget=gl.createFramebuffer();gl.bindFramebuffer(gl.FRAMEBUFFER,this.fadeTarget);
    gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,this.fadeColor,0);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER,gl.DEPTH_ATTACHMENT,gl.RENDERBUFFER,this.fadeDepth);
    if(gl.checkFramebufferStatus(gl.FRAMEBUFFER)!==gl.FRAMEBUFFER_COMPLETE)throw Error('法庭淡入缓冲不可用');
    gl.bindFramebuffer(gl.FRAMEBUFFER,null);
  }

  flames(venue,time,target=this.sceneTarget) {
    const gl=this.gl,u=this.uniforms,c=this.fireData.fire.constants;
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER,target);
    gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER,this.depthTarget);
    gl.blitFramebuffer(0,0,W,H,0,0,W,H,gl.DEPTH_BUFFER_BIT,gl.NEAREST);
    gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER,target);
    gl.uniform1i(u.mode,2);gl.uniform1f(u.clock,time*c._WindSpeed);gl.depthMask(false);
    for(const e of venue.emitters){
      const point=(x,y)=>[...e.pos.map((v,i)=>v+((x-.5+e.pivot[0])*e.right[i]+(y-.5+e.pivot[1])*e.up[i])*e.size),x,y];
      gl.uniform3fv(u.particleColor,e.color.map((k,i)=>k*c._ColorTop[i]*c._EmissiveIntensity));
      const quad=[point(0,0),point(1,0),point(0,1),point(1,0),point(1,1),point(0,1)].flat();
      this.geometry(quad);
      if(time% (1/e.rate) < e.lifetime-1/e.rate)this.geometry(quad);
    }
    gl.depthMask(true);gl.uniform1i(u.mode,0);
  }

  async render(state,actors) {
    const gl=this.gl;
    const objects=this.catalog.courts[state.venue]||this.catalog.courts.Court;
    const built=await Promise.all(objects.map(async obj=>[obj,await this.image(obj.file)]));
    const alpha0=state.screenAlpha?.[0] ?? (state.shown===false?0:1);
    const alpha1=state.screenAlpha?.[1] ?? (state.split?.visible?1:0);
    const screen0=alpha0>0.001 && state.cameras[0];
    const screen1=alpha1>0.001 && state.cameras[1];
    const splitActive=Boolean(screen1 && (state.split?.active ?? true));
    // StageScreenContainer uses a CanvasGroup alpha over the full-screen or split quadrilateral mask.
    const passes=screen1 && !splitActive && alpha1>=0.999
      ? [{camera:screen1,idx:1,clipped:false,alpha:1}]
      : [...(screen0?[{camera:screen0,idx:0,clipped:false,alpha:alpha0}]:[]),...(screen1?[{camera:screen1,idx:1,clipped:splitActive,alpha:alpha1}]:[])];
    const sprites=await Promise.all(Object.entries(state.seats).map(async ([id,seat])=>{
      if (seat<0 || actors[id]?.hidden) return;
      const theta=2*Math.PI*seat/state.count;
      if (!passes.some(({camera:c})=>Math.cos(theta-rad(c.yaw))>0.40)) return;
      const appearance=actors[id]?.keys||[],signature=appearance.join(',');
      let entry=this.billboards.get(id);
      if(!entry||entry.signature!==signature)entry={signature,sprite:await this.composer.compose(id,appearance)};
      this.billboards.delete(id);this.billboards.set(id,entry);
      const sprite=entry.sprite;
      const frame = sprite.frame;
      const fullW = frame?.width ?? sprite.w, fullH = frame?.height ?? sprite.h;
      const actor=this.portraitActors[id];
      if (!actor) throw Error('缺少立绘坐标配置 '+id);
      const geometry={...actor,plane:this.catalog.planes[id.toLowerCase()]};
      const plane=GAL.manosabaCharacter.portraitPlane(geometry,fullW,fullH,actors[id]?.pose?.pivot);
      const scale=actors[id]?.worldScale??.25;
      const [left,bottom,w,h]=plane.map(v=>v*scale);
      const world=actors[id]?.world||[16*Math.sin(theta),5,16*Math.cos(theta)];
      const [dx,dy]=actors[id]?.shakeWorld||[0,0];
      const [cx,cy,cz]=[world[0]+dx*Math.cos(theta),world[1]+dy,world[2]-dx*Math.sin(theta)];
      const point=(u,v)=>{
        const fx=frame ? (frame.left+u*sprite.w)/fullW : u;
        const fy=frame ? 1-(frame.top+(1-v)*sprite.h)/fullH : v;
        return [cx+(left+fx*w)*Math.cos(theta),cy+bottom+fy*h,cz-(left+fx*w)*Math.sin(theta),u,v];
      };
      const quad=[point(0,0),point(1,0),point(0,1),point(1,0),point(1,1),point(0,1)].flat();
      return {id,quad,sprite,rgb:actors[id]?.pose?.rgb || [1,1,1]};
    }));
    if(state.fire)await (this.fireReady ||= this.prepareFire());
    if (this.dead) return null;
    if (passes.some(p=>p.alpha<0.999)) this.prepareFade();
    const visible=sprites.filter(Boolean),actorsInFrame=new Set(visible.map(s=>s.id));
    this.frameTextures=new Set([...built.map(([obj])=>obj.file),...visible.map(s=>s.sprite.key)]);
    // A split can show both sides of the ring. Keep every portrait used by this frame resident.
    for(const id of this.billboards.keys())if(this.billboards.size>9&&!actorsInFrame.has(id))this.billboards.delete(id);
    const venue=state.fire && this.fireData.venues[state.venue] || (state.fire && this.fireData.venues.Court);
    if(venue){
      const l=venue.light,u=this.uniforms;
      gl.uniform3fv(u.litColor,venue.lightColor);gl.uniform3fv(u.lightPos,l.pos);gl.uniform3fv(u.lightDir,l.dir);
      gl.uniform3f(u.spot,Math.cos(rad(l.inner/2)),Math.cos(rad(l.outer/2)),l.range);gl.uniform1f(u.intensity,l.intensity);
    }
    const dest=venue?this.sceneTarget:null;
    gl.bindFramebuffer(gl.FRAMEBUFFER,dest);
    gl.viewport(0,0,W,H);gl.clearColor(.025,.018,.036,1);gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
    const drawScene=(camera,idx,clipped,target)=>{
      const yaw=rad(camera.yaw);
      gl.uniform1i(this.uniforms.flatQuad,0);
      gl.uniform3f(this.uniforms.eye,Math.sin(yaw)*camera.distance,camera.height,Math.cos(yaw)*camera.distance);
      gl.uniform3f(this.uniforms.angles,rad(camera.pitch),yaw,rad(camera.roll));
      gl.uniform3fv(this.uniforms.shake,state.offsets?.[idx] || [0,0,0]);
      const split=state.split;
      gl.uniform3f(this.uniforms.split,(split?.pos??50)/100,Math.tan(rad(split?.roll||0))*H/W,clipped ? (split.direction==='Left'?-1:1) : 0);
      gl.uniform3f(this.uniforms.tint,1,1,1);
      gl.uniform1i(this.uniforms.mode,venue ? 1 : 0);
      for(const [obj,img] of built)this.mesh(obj.vertices,obj.file,img,true);
      gl.uniform1i(this.uniforms.mode,0);
      for(const s of sprites)if(s){
        gl.uniform3fv(this.uniforms.tint,s.rgb);
        this.mesh(s.quad,s.sprite.key,s.sprite.canvas,false);
      }
      gl.uniform3f(this.uniforms.tint,1,1,1);
      if(venue)this.flames(venue,state.effectTime || 0,target);
    };
    const fullQuad=[-1,-1,0,0,0, 1,-1,0,1,0, -1,1,0,0,1, 1,-1,0,1,0, 1,1,0,1,1, -1,1,0,0,1];
    for(const [passIndex,{camera,idx,clipped,alpha}] of passes.entries()){
      if (alpha>=0.999) {
        gl.bindFramebuffer(gl.FRAMEBUFFER,dest);
        if (passIndex) gl.clear(gl.DEPTH_BUFFER_BIT);
        drawScene(camera,idx,clipped,dest);
      } else {
        gl.bindFramebuffer(gl.FRAMEBUFFER,this.fadeTarget);
        gl.clearColor(.025,.018,.036,1);gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
        drawScene(camera,idx,false,this.fadeTarget);
        gl.bindFramebuffer(gl.FRAMEBUFFER,dest);
        gl.disable(gl.DEPTH_TEST);
        gl.uniform1i(this.uniforms.flatQuad,1);
        gl.uniform1i(this.uniforms.mode,3);
        gl.uniform1f(this.uniforms.screenAlpha,alpha);
        const split=state.split;
        gl.uniform3f(this.uniforms.split,(split?.pos??50)/100,Math.tan(rad(split?.roll||0))*H/W,clipped ? (split.direction==='Left'?-1:1) : 0);
        gl.activeTexture(gl.TEXTURE0);gl.bindTexture(gl.TEXTURE_2D,this.fadeColor);
        this.geometry(fullQuad);
        gl.uniform1i(this.uniforms.flatQuad,0);
        gl.uniform1i(this.uniforms.mode,0);
        gl.enable(gl.DEPTH_TEST);
      }
    }
    if(venue){
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER,this.sceneTarget);
      gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER,null);
      gl.blitFramebuffer(0,0,W,H,0,0,W,H,gl.COLOR_BUFFER_BIT,gl.NEAREST);
      gl.bindFramebuffer(gl.FRAMEBUFFER,null);
    }
    return this.canvas;
  }

  dispose() {
    this.dead=true;
    for(const t of this.textures.values())this.gl.deleteTexture(t);
    this.textures.clear(); this.images.clear();this.billboards.clear();
    this.gl.deleteBuffer(this.buffer);this.gl.deleteProgram(this.program);
    for(const t of this.fireTextures || [])this.gl.deleteTexture(t);
    if(this.fireDepth)this.gl.deleteTexture(this.fireDepth);
    if(this.depthTarget)this.gl.deleteFramebuffer(this.depthTarget);
    if(this.sceneTarget)this.gl.deleteFramebuffer(this.sceneTarget);
    if(this.sceneColor)this.gl.deleteRenderbuffer(this.sceneColor);
    if(this.sceneZ)this.gl.deleteRenderbuffer(this.sceneZ);
    if(this.fadeTarget)this.gl.deleteFramebuffer(this.fadeTarget);
    if(this.fadeColor)this.gl.deleteTexture(this.fadeColor);
    if(this.fadeDepth)this.gl.deleteRenderbuffer(this.fadeDepth);
    this.gl.getExtension('WEBGL_lose_context')?.loseContext();
  }
}
