import {evaluateFlowExpression} from './manosaba-flow.js';
import {CourtRenderer,courtEffects,courtVibration} from './manosaba-court.js';
import {spawnPlate} from './manosaba-spawn.js';
import {SpawnTimeline,isSpawnTimeline} from './manosaba-timeline.js';
import {storyClock} from './manosaba-speed.js';

const clone = x => JSON.parse(JSON.stringify(x));
const defined = object => Object.fromEntries(Object.entries(object).filter(([,v]) => v !== undefined));
const number = x => x == null || x === '' || !Number.isFinite(Number(x)) ? undefined : Number(x);
const normal = x => x?.toLowerCase() === 'forefront' ? 'ForeFront' : x;
const layerId = (id,sub) => sub && sub !== 'Default' ? id+'-'+normal(sub) : id;
const venues = new Set(['MainBackground','Stills','Tricks']);
const bgPrefix = {MainBackground:'MainBackground/Background',Stills:'Stills/Still',Tricks:'Tricks/Trick'};
const backgroundRoot = '/resource/Background/';
const backgroundId = (actor,sub) => !sub || sub==='Default' ? (actor==='MainBackground'?'Backdrop':actor)
  : sub==='Overlay' && actor==='MainBackground' ? 'Overlay' : layerId(actor,sub);
// These two linear scenes only have a fresh entry (direct start or a soft-reset
// jump). Their authored order can repair v2 saves previously converted from v1.
const freshBackgroundScenes=new Set(['Act01_Chapter01/Act01_Chapter01_Adv02','Act01_Chapter02/Act01_Chapter02_Adv04']);
function orderBackgrounds(layers,onChange){
  // Naninovel gives each default background actor a Z step on first creation.
  // The map retains that order across new appearances, hides and save/load.
  const base=Object.values(layers).filter(row=>row.kind==='bg'&&row.id===backgroundId(row.actor));
  const room=base.findIndex(row=>row.actor==='MainBackground');
  base.forEach((row,index)=>{
    // In the native broadcast, the Z=2 CG still covers the separately enlarged
    // Front background at Coco014; the subsequent Overlay blackout covers both.
    const z=row.actor==='Stills'&&row.sceneZ===2 ? depth.Front+1
      : index<=room?(index-room)*.1:3+(index-room-1)*.1;
    if(row.pose.zIndex===z)return;
    row.pose.zIndex=z;
    onChange?.(row);
  });
}
const depth = {Overlay:250,Middle:10,Front:110,ForeFront:180,Flashback:25,ReplayBackdrop:161};
const defaultMask = 'Spawn-MaskingRectangle';
const defaultBorder = 'Spawn-MaskingRectangleBorder';
function maskForChild(id,available){
  const named=layerId(defaultMask,id.split('-')[1]);
  return available(named)||!available(defaultMask)?named:defaultMask;
}
function defaultMaskDepth(layers) {
  // A default rectangle can clip a regular portrait or a named group. The
  // compositor needs its silhouette before the lowest visible bound child.
  let z=159;
  for(const row of Object.values(layers))if(!row.hidden&&row.pose.maskById===defaultMask)
    z=Math.min(z,(row.pose.zIndex??(row.kind==='actor'?5:0))-1);
  return z;
}
const namedTints = new Map([['black','#000000'],['white','#ffffff']]);
const cameraDefault = () => ({yaw:0,pitch:0,roll:0,height:5.2,distance:10});
const canonical = name => name === 'anan' ? 'AnAn' : name[0].toUpperCase()+name.slice(1);
let catalogPromise;
let portraitConfigPromise;
function portraitConfig() {
  return portraitConfigPromise ||= fetch(new URL('./manosaba-portrait-config.json',import.meta.url)).then(r => {
    if (!r.ok) throw Error('立绘坐标配置 HTTP '+r.status);
    return r.json();
  }).catch(e=>{portraitConfigPromise=null;throw e;});
}
function catalog() {
  return catalogPromise ||= fetch('/resource/manosaba-performance.json').then(r => {
    if (!r.ok) throw Error('演出资源 HTTP '+r.status);
    return r.json();
  }).catch(e=>{catalogPromise=null;throw e;});
}

class Parameters {
  constructor(p,vars){this.p=p;this.vars=vars;}
  raw(k){
    const p=this.p[k];
    if (!p) return;
    if (p.resolved !== undefined) return p.resolved;
    const parts=p.raw?.parts || [];
    if(parts.some(x=>x.expression)){
      return parts.map(x=>x.expression ? evaluateFlowExpression(x.expression,this.vars) : x.text || '').join('');
    }
    return p.value;
  }
  list(k){
    const a=this.raw(k);
    if(Array.isArray(a))return a.map(x=>x?.hasValue===0?undefined:x?.value??x);
    return a == null ? [] : String(a).split(',').map(x=>x.trim()||undefined);
  }
  pair(k){
    const a=this.raw(k);
    if(a && typeof a==='object')return [a.name?.value||'',a.value?.value||''];
    const s=String(a??''),i=s.indexOf('.');
    return i<0?[s,'']:[s.slice(0,i),s.slice(i+1)];
  }
  n(k){return number(this.raw(k));}
  pose(bg=false){
    const [x,y]=this.list('ScenePosition'), rot=this.list('Rotation');
    let scale=number(this.list('Scale')[0]);
    if(bg && scale!=null && this.p.Scale?.raw?.parts?.some(x=>x.expression?.includes('g_backgroundDefaultScale')))scale/=this.vars.g_backgroundDefaultScale||1.125;
    const tint=String(this.raw('TintColor')??'').trim().toLowerCase();
    const hex=/^#([a-f0-9]{6})([a-f0-9]{2})?$/.exec(namedTints.get(tint)??tint);
    return defined({posX:number(x),posY:number(y),scale,rotZ:number(rot[2]),
      flipX:number(rot[1])!=null?Math.cos(rot[1]*Math.PI/180)<0:undefined,
      rgb:hex?[0,2,4].map(i=>parseInt(hex[1].slice(i,i+2),16)/255):undefined,
      opacity:hex?.[2]?parseInt(hex[2],16)/255:undefined});
  }
}

export class ScenePerformance {
  constructor(stage,composer,audio,onPrinter=()=>{},options={}){
    Object.assign(this,{stage,composer,audio,onPrinter,options});
    this.stage.clock=storyClock;
    this.layers={};this.court=null;this.camera={x:0,y:0,zoom:0};this.audioState={};
    this.diagnostics=new Map();this.pending=new Map();this.epoch=0;this.serial=0;this.alive=true;
    this.courtDirty=false;this.courtDrawSerial=0;this.timelines=new Map();this.cutLocks=new Set();
    this.pendingScreens=null;this.orbits=new Map();this.screenFades=new Map();
  }
  get finishOrbit(){
    if(!this.orbits?.size && !this.screenFades?.size)return null;
    return (snap=true)=>{
      for(const fn of [...(this.orbits?.values()||[])])fn(snap);
      for(const fn of [...(this.screenFades?.values()||[])])fn(snap);
    };
  }
  diag(reason,command=this.command){
    const key=(command?.type||'Scene')+'|'+reason;
    const item=this.diagnostics.get(key)||{type:command?.type||'Scene',reason,scene:this.path,line:(command?.line??-1)+1,count:0};
    item.count++;this.diagnostics.set(key,item);this.options.onDiagnostic?.({...item});
  }
  getDiagnostics(){return [...this.diagnostics.values()].map(x=>({...x}));}
  queue(id,fn){
    const epoch=this.epoch,c=this.command;
    const next=(this.pending.get(id)||Promise.resolve()).then(()=>this.alive&&epoch===this.epoch&&fn(epoch))
      .catch(e=>{if(this.alive&&epoch===this.epoch)this.diag(String(e.message||e),c);});
    this.pending.set(id,next);return next;
  }
  async settle(){
    while(this.pending.size){
      const current=[...this.pending.entries()];await Promise.all(current.map(x=>x[1]));
      for(const [k,v] of current)if(this.pending.get(k)===v)this.pending.delete(k);
    }
    if(this.courtDirty)await this.drawCourt();
  }
  get inputLocked(){return this.cutLocks.size>0;}
  skip(force=false){
    if(this.inputLocked&&!force)return false;
    if(force)for(const token of this.cutLocks)token.forced=true;
    this.instant=true;this.stage.finish();this.finishWait?.();this.finishMovie?.();this.finishCamera?.();this.finishOrbit?.();
    for(const e of this.effects||[])e.finish();for(const p of this.timelines.values())p.skip();
    return true;
  }
  async lockCut(work){
    const token={forced:false};this.cutLocks.add(token);
    try{return await work();}finally{this.cutLocks.delete(token);}
  }
  stop(){
    this.clearTimelines();
    this.alive=false;this.epoch++;this.cancelCourtEffects();this.skip();this.renderer?.dispose();this.renderer=null;
    this.stage.reset();this.audio.stopAll();
  }
  wait(ms){
    if(this.instant||this.seeking||!(ms>0))return;
    return new Promise(resolve=>{
      const finish=()=>{cancel();if(this.finishWait===finish)this.finishWait=null;resolve();};
      const cancel=storyClock.after(ms,finish);this.finishWait=finish;
    });
  }
  async enterScene(path){
    if(!path||path===this.path)return;
    this.path=path;
    const chapter=path.split('/')[0];
    if(!/^Act\d+_Chapter\d+$/.test(chapter))return;
    this.chapter=chapter;
    if(/_Adv\d+$/.test(path)&&this.court?.active)this.leaveCourt();
    if(/_Trial(?:Init|\d+)$/.test(path) && (!this.court||this.court.chapter!==chapter))await this.makeCourt();
  }
  async makeCourt(useVariables=false,floorChapter){
    this.data ||= await catalog();
    this.cancelCourtEffects();
    const ai=this.path?.startsWith('AI/');
    const hasFloorChapter=ai && Object.hasOwn(this.data.seats,floorChapter);
    if(hasFloorChapter)this.chapter=floorChapter;
    // On a direct jump the previous chapter's VM variables can still exist before TrialInit runs.
    const vars=useVariables && !hasFloorChapter?(this.options.variables?.()||{}):{}, spec=this.data.seats[this.chapter]||this.data.seats.Act01_Chapter01;
    const seats={};
    for(const [k,v] of Object.entries(spec))if(k.endsWith('Idx')){
      const idx=Number(vars[k]??v);
      if(!ai || idx>=0)seats[canonical(k.slice(0,-3))]=idx;
    }
    const pending=this.pendingScreens;this.pendingScreens=null;
    const shown=pending?.[0]??true, screen1=pending?.[1]??false;
    const venue=vars.stageName||spec.stageName;
    this.court={chapter:this.chapter,venue:venue==='CourtFinal'?'Court_Final':venue,count:vars.courtStandCount||spec.courtStandCount,
      seats,...(ai?{ai:true}:{}),cameras:[cameraDefault(),cameraDefault()],
      split:{visible:screen1,active:false,pos:50,roll:0,direction:'Left'},
      screenAlpha:[shown?1:0,screen1?1:0],active:true,shown};
    this.syncBranchSeats();
    for(const row of Object.values(this.layers)){
      if(ai&&row.kind==='actor'&&row.id===row.actor&&!row.hidden)this.seatFloorActor(row.actor);
      if(row.kind!=='actor'||row.id!==row.actor||!Object.hasOwn(seats,row.actor)||row.court)continue;
      row.advPose={...row.pose};row.court=true;if(ai&&row.hidden)row.hidden=false;
      if(!this.seeking)this.queue(row.id,()=>this.stage.hide(row.id,0));
    }
    this.courtDirty=true;
  }
  syncBranchSeats(){
    const court=this.court;
    if(!court?.active || !court.ai)return;
    const cast=this.options.branchCast?.(court.chapter);
    if(!cast)return;
    for(const actor of cast.absent){
      for(const form of [actor,'Creature'+actor]){
        delete court.seats[form];
        const row=this.layers[form];
        if(row && !row.hidden){
          row.hidden=true;
          if(!row.court && !this.seeking)this.queue(form,()=>this.stage.hide(form,0));
        }
      }
    }
    for(const actor of cast.additional)if(court.seats['Creature'+actor]==null)this.seatFloorActor(actor);
    this.courtDirty=true;
  }
  seatFloorActor(actor){
    const court=this.court;
    if(!court?.active||!court.ai||court.seats[actor]!=null)return;
    if(this.options.branchCast?.(court.chapter)?.absent.includes(actor.replace(/^Creature/,'')))return;
    // Use the original chapter's stand for cast members as they arrive.
    const counterpart=actor.startsWith('Creature')?actor.slice(8):'Creature'+actor;
    if(court.seats[counterpart]!=null){
      court.seats[actor]=court.seats[counterpart];delete court.seats[counterpart];return;
    }
    const occupied=new Set(Object.values(court.seats));
    const spec=this.data.seats[court.chapter] || this.data.seats.Act01_Chapter01;
    const roster=Object.entries(spec).filter(([key,idx])=>key.endsWith('Idx') && Number.isInteger(idx) && idx>=0);
    const native=roster.find(([key])=>canonical(key.slice(0,-3))===actor.replace(/^Creature/,''));
    let seat=native?.[1];
    if(seat===undefined || occupied.has(seat)){
      const reserved=new Set(roster.map(([,idx])=>idx));
      seat=0;
      while(occupied.has(seat)||reserved.has(seat))seat++;
    }
    court.seats[actor]=seat;
    court.count=Math.max(court.count,seat+1);
  }
  leaveCourt(){
    this.finishOrbit?.();this.cancelCourtEffects();this.pendingScreens=null;this.court.active=false;this.courtDirty=true;
    for(const row of Object.values(this.layers))if(row.court){
      row.court=false;row.hidden=true;row.pose=row.advPose||{};
      delete row.advPose;delete row.world;delete row.worldScale;
    }
  }
  cancelCourtEffects(){
    for(const fn of [...(this.screenFades?.values()||[])])fn(false);
    cancelAnimationFrame(this.courtFrame);this.courtFrame=0;this.courtRevision=(this.courtRevision||0)+1;
    this.courtDrawSerial++;
    this.shakes=[];this.fireStart=null;
  }
  courtVisible(view=this.court){
    return Boolean(view?.active && (view.shown || view.split?.visible || (view.screenAlpha?.[0]??0)>0.001 || (view.screenAlpha?.[1]??0)>0.001));
  }
  effectFrames(){
    const visible=this.courtVisible();
    if(this.courtFrame || !this.alive || !visible)return;
    if(!this.court.fire && !(this.shakes||[]).some(Boolean))return;
    const epoch=this.epoch,revision=this.courtRevision;
    this.courtFrame=requestAnimationFrame(async()=>{
      if(this.epoch!==epoch||this.courtRevision!==revision)return;
      // Orbit and screen fades already redraw the complete composite on each frame.
      if(!this.orbits.size && !this.screenFades.size)await this.drawCourt();
      if(this.epoch!==epoch||this.courtRevision!==revision)return;
      this.courtFrame=0;this.effectFrames();
    });
  }
  // Project the speaker onto the existing court for just the consultation.
  // Keep the saved camera, split-screen targets and witness pose intact.
  async withClaimSpeaker(id,show){
    const court=this.court,seat=court?.seats[id];
    if(!court?.active || !(seat>=0) || this.layers[id]?.hidden)return show(false);
    const epoch=this.epoch;
    const camera={height:5.3,distance:11,pitch:0,roll:0,yaw:(seat-.14)*360/court.count};
    const view={...court,cameras:[camera],screenAlpha:[1,0],split:{visible:false}};
    this.claimView=view;
    try{
      await this.drawCourt();
      if(this.alive && epoch===this.epoch && this.court===court)return await show(true);
    }finally{
      if(this.claimView===view){
        this.claimView=null;
        if(this.alive && epoch===this.epoch && this.court===court)await this.drawCourt();
      }
    }
  }
  async drawCourt(view=this.claimView || this.court){
    this.courtDirty=false;
    const epoch=this.epoch,revision=++this.courtDrawSerial;
    const visible=this.courtVisible(view);
    if(!visible){await this.stage.hide('Court');return;}
    try{
      this.data ||= await catalog();
      this.renderer ||= new CourtRenderer(this.composer,this.data,(await portraitConfig()).actors);
      const now=storyClock.now(),offsets=(this.shakes||[]).map((m,i)=>{
        if(!m)return [0,0,0];
        const elapsed=(now-m.start)/1000;
        if(elapsed>=m.duration){this.shakes[i]=null;return [0,0,0];}
        return courtVibration(m,elapsed);
      });
      const surface=await this.renderer.render({...view,offsets,effectTime:(now-(this.fireStart??now))/1000},this.layers);
      if(surface&&revision===this.courtDrawSerial&&epoch===this.epoch&&this.alive)await this.stage.presentSurface('Court',surface,{zIndex:2});
    }catch(e){if(this.alive&&epoch===this.epoch)this.diag(e.message);}
  }
  focus(id,idx=0,side='Center',roll='',level=1,split=false){
    this.orbits.get(idx)?.(false);
    const c=this.court,seat=c.seats[id]??Object.entries(c.seats).find(([k])=>k.toLowerCase()===id.toLowerCase())?.[1];
    if(seat==null||seat<0){this.diag('法庭没有可见座位 '+id);return;}
    const sign=side==='Left'?1:side==='Right'?-1:0;
    const zoom=Math.max(1,Math.min(4,level||1))-1;
    let offset=sign*.1,camRoll=roll==='Right'?-4:roll==='Left'?4:0,pitch=0;
    let distance=[10,11,12,13][zoom],height=[5.2,5.3,5.5,5.6][zoom];
    if(split){
      offset=sign*(side==='Right'&&roll==='Over'?.22:.25);
      if(roll==='Center')offset=-.2;
      camRoll=roll==='Center'?0:sign*5;pitch=roll==='Center'?0:side==='Right'&&roll==='Over'?-5:-1;
      distance=10;height=5.2;
      c.split={visible:true,active:true,pos:roll==='Center'?50:side==='Left'?(roll==='Over'?35:25):(roll==='Over'?65:75),
        direction:side,roll:side==='Right'&&roll==='Left'?-10:10};
      c.screenAlpha ||= [c.shown===false?0:1,1];
      this.screenFades.get(1)?.(false);
      c.screenAlpha[1]=1;
    }
    const target={height,distance,pitch,roll:camRoll,yaw:(seat+offset)*360/c.count};
    if (split && pitch!==0 && !this.instant && !this.seeking) {
      c.cameras[idx]={...target,pitch:0};
      void this.orbitMotion(idx,{...target,pitch:0},target,600,'OutQuad');
    } else {
      c.cameras[idx]=target;
    }
    (c.targets ||= [null,null])[idx]={id,side,roll,level};
    c.focused=id;c.explicit=true;this.courtDirty=true;
  }
  async speaker(id){
    if(this.court?.ai&&this.court.seats['Creature'+id]!=null)id='Creature'+id;
    if(this.court?.active&&!this.court.explicit&&id&&this.court.seats[id]>=0)this.focus(id);
  }
  stageId(id){
    const [actor,sub]=String(id).split('-');
    return venues.has(actor)?backgroundId(actor,sub):layerId(actor,sub);
  }
  async show(row,ms=0){
    const {id,kind,pose}=row;
    const duration=this.instant||this.seeking?0:ms,epoch=this.epoch;
    if(row.court){this.courtDirty=true;return;}
    if(row.hidden)return this.stage.hide(id,duration);
    if(!this.layers[id]||this.layers[id].hidden)return;
    if(kind==='bg')return this.stage.background(row.url,{...pose,id,color:row.color,duration,transition:row.transition,maskPath:row.maskPath});
    if(kind==='actor'){
      const [sprite,config,data]=await Promise.all([this.composer.compose(row.actor,row.keys),portraitConfig(),catalog()]);
      if(epoch!==this.epoch||!this.alive||!this.layers[id]||this.layers[id].hidden)return;
      const actor=config.actors[row.actor];
      if(!actor)throw Error('缺少立绘坐标配置 '+row.actor);
      const plane=data.planes[row.actor.toLowerCase()];
      if(sprite.layered && !plane)throw Error('缺少分层立绘平面 '+row.actor);
      for(const key of sprite.unknown||[])if(!this.diagnostics.has('ModifyCharacterExtended|未知立绘差分 '+row.actor+'.'+key))this.diag('未知立绘差分 '+row.actor+'.'+key,{type:'ModifyCharacterExtended'});
      return this.stage.character(id,{...pose,image:sprite.canvas,key:sprite.key,layered:sprite.layered,
        projection:{...actor,plane,referencePPU:config.referencePPU,referenceHeight:config.referenceResolution[1]},
        spriteFrame:sprite.frame,duration});
    }
    if(kind==='spawn'){
      if(isSpawnTimeline(row.name))return this.showTimeline(row,epoch);
      this.data ||= await catalog();
      const image=await spawnPlate(this.data,row.name,row.args,this.options.language?.()||'zh');
      if(epoch!==this.epoch||!this.alive||!this.layers[id]||this.layers[id].hidden)return;
      if(!image)throw Error('无可绘制的演出资源 '+row.name);
      return this.stage.background(null,{...pose,id,image,key:'spawn-'+(++this.serial),duration});
    }
  }
  syncDefaultMaskDepth(){
    if(!this.layers[defaultMask])return;
    const z=defaultMaskDepth(this.layers);
    for(const [id,rank] of [[defaultMask,z],[defaultBorder,z+13]]){
      const row=this.layers[id];
      if(row&&row.pose.zIndex!==rank)this.adjust(id,{zIndex:rank});
    }
  }
  paint(row,ms){
    if(row.id===defaultMask||row.id===defaultBorder)
      row.pose.zIndex=defaultMaskDepth(this.layers)+(row.id===defaultBorder?13:0);
    // A script can bind an invisible actor and fade it in several commands later.
    if(!row.hidden&&row.pose.maskById===defaultMask)this.syncDefaultMaskDepth();
    if(this.seeking)return;
    const snapshot=clone(row);
    return this.queue(row.id,()=>this.show(snapshot,ms));
  }
  hide(id,ms=0){
    if(!id)return;
    const row=this.layers[id];if(row){row.hidden=true;if(row.court){this.courtDirty=true;return;}}
    if(this.seeking)return;
    this.queue(id,()=>this.stage.hide(id,this.instant?0:ms));
  }
  async flushSeek(){
    if(!this.seeking)return;
    this.seeking=false;
    const oldInstant=this.instant;this.instant=true;
    try{
      this.stage.setCamera(this.camera);
      this.syncDefaultMaskDepth();
      // The court is a rendered surface. It has no ordinary background or portrait row.
      const courtVisible=this.courtVisible();
      if(courtVisible && !this.stage.layers.has('Court'))this.courtDirty=true;
      for(const id of [...this.stage.layers.keys()]){
        if(id==='Court' && courtVisible)continue;
        const row=this.layers[id];
        if(!row||row.hidden||row.court)this.queue(id,()=>this.stage.hide(id,0));
      }
      for(const row of Object.values(this.layers))if(!row.hidden&&!row.court)this.paint(row,0);
      await this.settle();
      this.effectFrames();
    }finally{this.instant=oldInstant;}
  }
  backgroundRow(p,layers,onDepthChange){
    const [appearance,transition]=p.pair('AppearanceAndTransition');
    const actor=p.raw('Id')||'MainBackground',sub=normal(p.raw('SubId'));
    if(!venues.has(actor)){this.diag('未知背景类别 '+actor);return;}
    const id=backgroundId(actor,sub),old=layers[id];
    if(!appearance&&!old)return;
    const row=old||{id,kind:'bg',actor,pose:{},keys:[]};
    const base=!sub||sub==='Default';
    if(appearance&&base){
      row.pose={posX:50,posY:50,rotZ:0,scale:1};
      delete row.sceneZ;
    }
    const sceneZ=number(p.list('ScenePosition')[2]);
    if(base&&sceneZ!==undefined)row.sceneZ=sceneZ;
    Object.assign(row.pose,p.pose(true));
    if(!base&&depth[sub]!=null)row.pose.zIndex=depth[sub];
    row.hidden=p.raw('Visible')===0||p.raw('Visible')===false||appearance==='Transparent';
    if(appearance==='SolidColor'){
      row.color=p.raw('TintColor')||'#000000';row.url=null;row.pose.rgb=[1,1,1];row.pose.opacity=1;
    }else if(appearance&&appearance!=='Transparent'){
      const grid=/^Grid_(\d+)$/.exec(appearance);
      if(grid&&actor==='MainBackground')row.url=backgroundRoot+'MainBackground/Grid_'+grid[1].padStart(3,'0')+'.png';
      else if(/^\d+(?:_\d+)+$/.test(appearance))row.url=backgroundRoot+bgPrefix[actor]+'_'+appearance.split('_').map(n=>n.padStart(3,'0')).join('_')+'.png';
      else {this.diag('未知背景差分 '+actor+'.'+appearance);return;}
      row.color=null;row.pose.opacity??=1;
    }
    row.transition=transition?transition.toLowerCase():undefined;row.maskPath=p.raw('DissolveTexturePath')||undefined;
    layers[id]=row;
    if(base)orderBackgrounds(layers,other=>{
      if(other!==row&&!other.hidden)onDepthChange?.(other);
    });
    return row;
  }
  modifyCharacter(p,characters){
    let [a,expression]=p.pair('IdAndAppearance');
    // One Bad01 command has a comma in place of the actor/appearance separator.
    if(!expression&&a.includes(',')){const split=a.indexOf(',');expression=a.slice(split+1);a=a.slice(0,split);}
    const actor=a,sub=normal(p.raw('SubId')),id=layerId(actor,sub);
    if(this.court?.active && this.court.ai && !sub &&
        this.options.branchCast?.(this.court.chapter)?.absent.includes(actor.replace(/^Creature/,'')))return;
    if(!sub && characters[actor.toLowerCase()])this.seatFloorActor(actor);
    const row=this.layers[id]||{id,kind:'actor',pose:{},keys:[]};
    const pose=p.pose();
    const previousPose={...row.pose};
    Object.assign(row.pose,pose);
    if(sub && depth[sub]!=null)row.pose.zIndex=depth[sub]+10;
    row.actor=actor;row.hidden=p.raw('Visible')===0||p.raw('Visible')===false;
    // Each compiled appearance token's last write supersedes its earlier writes.
    const replace=this.path?.startsWith('AI/') && p.raw('ReplaceAppearance')===true;
    if(replace)row.keys=[];
    const prefab=characters[actor.toLowerCase()];
    const preserved=replace && Array.isArray(p.raw('NativeFace')) ? GAL.manosabaCharacter.restoreFace(prefab,p.raw('NativeFace')) : [];
    if(expression || preserved.length){
      const keys=GAL.manosabaCharacter.correctedKeys(prefab,expression);
      // Restore the original face after its authored arms, before any new complexion overlay.
      if(preserved.length){
        const at=keys.findIndex(k=>!/^Arm[LRs]/.test(k));
        keys.splice(at<0?keys.length:at,0,...preserved);
      }
      row.keys=[...new Set([...row.keys,...keys].reverse())].reverse();
    }
    const world=p.list('Position').map(number);
    if(this.court?.active && !sub && (world.length||Object.hasOwn(this.court.seats,actor))){
      if(!row.court){row.advPose=previousPose;this.queue(id,()=>this.stage.hide(id,0));}
      row.court=true;
      if(world.length && world[1]<-30)row.hidden=true;
      if(world[0]!=null&&world[1]!=null&&world[2]!=null){
        const vars=this.options.variables?.()||{};
        row.world=[world[0]-(vars.stageOffsetX||0),world[1]-(vars.stageOffsetY||0),world[2]-(vars.stageOffsetZ||0)];
        if(Math.max(...row.world.map(Math.abs))>40)delete row.world;
      }
      if(pose.scale!=null)row.worldScale=pose.scale;
    }else row.court=false;
    this.layers[id]=row;
    if(row.court){this.courtDirty=true;return;}
    return this.paint(row,(p.n('Duration')||0)*1000);
  }
  adjust(id,change,ms=0,easing,panDuringText=false){
    if(!id)return;
    const row=this.layers[id];if(row){Object.assign(row.pose,defined(change));if(row.court){this.courtDirty=true;return;}}
    if(this.seeking)return;
    const command=this.command;
    return this.queue(id,epoch=>{
      const motion=this.stage.update(id,{...defined(change),duration:this.instant?0:ms,easing});
      if(!panDuringText || this.instant)return motion;
      // Wait for the layer to load and start moving. The original long pans
      // continue under several pages until a new pose or a hide replaces them.
      Promise.resolve(motion).catch(e=>{if(this.alive && epoch===this.epoch)this.diag(String(e.message||e),command);});
    });
  }
  async movie(name,opening){
    if(this.seeking||(!opening&&this.instant))return;
    const video=document.createElement('video');
    const source='/resource/Movies/'+encodeURIComponent(name)+'.mp4';
    video.src=window.frameElement?.msbStage?.movie?.(source) ?? source;
    video.playsInline=true;
    const level=opening ? this.audio.volume.master*this.audio.volume.bgm : 1;
    if(opening){
      video.dataset.opening=String(opening);
      video.tabIndex=0;
      video.setAttribute('aria-label',opening===2?'二周目片头，点击跳过':'一周目片头，点击跳过');
      video.style.cursor='pointer';
      // Some mobile players keep volume at 1. Use the game's mute choice directly.
      video.volume=level;
      video.muted=level===0;
    }
    video.defaultPlaybackRate=video.playbackRate=storyClock.rate;
    video.preservesPitch=true;
    const unsubscribe=storyClock.onChange(rate=>{video.defaultPlaybackRate=video.playbackRate=rate;});
    Object.assign(video.style,{position:'absolute',inset:0,width:'100%',height:'100%',objectFit:'contain',background:'black',zIndex:80});
    this.stage.canvas.parentElement.append(video);
    return new Promise(resolve=>{
      let blocked=false;
      const finish=(played=true)=>{
        if(this.finishMovie!==finish)return;
        this.finishMovie=null;unsubscribe();video.pause();video.removeAttribute('src');video.remove();resolve(played);
      };
      const fail=()=>{
        if(this.finishMovie!==finish)return;
        this.diag('影片加载失败 '+name);finish(false);
      };
      const play=()=>{
        blocked=false;
        video.play().catch(error=>{
          if(this.finishMovie!==finish)return;
          if(error.name!=='NotAllowedError'){fail();return;}
          // Keep the intended sound. If the host requires another gesture,
          // a tap on the picture resumes playback instead of skipping it.
          blocked=true;
          video.setAttribute('aria-label','轻触画面播放');
        });
      };
      this.finishMovie=finish;video.onended=()=>finish();video.onerror=fail;
      video.onclick=event=>{
        event.stopPropagation();
        if(blocked||(!opening&&video.paused))play();
        else finish();
      };
      if(opening){
        video.onkeydown=event=>{
          if(!['Enter',' ','ArrowRight'].includes(event.key))return;
          event.preventDefault();event.stopPropagation();
          if(!event.repeat)blocked ? play() : finish();
        };
        video.focus({preventScroll:true});
      }
      play();
    });
  }
  async showTimeline(row,epoch){
    const {id}=row;
    this.timelines.get(id)?.dispose();
    const player=await SpawnTimeline.create(row.name,row.args,this.options.language?.()||'zh');
    if(!this.alive||this.epoch!==epoch){player.dispose();return;}
    this.timelines.set(id,player);
    const fastCut=this.seeking||[...this.cutLocks].some(token=>token.forced);
    await player.start({...row.playhead,instant:!row.playhead&&(player.scene.cut?fastCut:this.instant||this.seeking),
      audio:this.seeking?null:this.audio,present:surface=>this.stage.presentSurface(id,surface,row.pose)});
    if(player.phase==='close')void player.boundary.then(()=>this.removeTimeline(id,player));
  }
  removeTimeline(id,player){
    if(!player||this.timelines.get(id)!==player)return;
    player.dispose();this.timelines.delete(id);delete this.layers[id];return this.stage.hide(id,0);
  }
  clearTimelines(){
    this.cutLocks.clear();for(const p of this.timelines.values())p.dispose();this.timelines.clear();
  }
  async closeTimeline(id){
    await this.pending.get(id);
    const player=this.timelines.get(id);if(!player)return;
    if(player.scene.close){
      player.play('close',0,this.instant||this.seeking);
      await player.boundary;
    }
    await this.removeTimeline(id,player);
  }
  async spawn(name,sub,args,pose={},playhead){
    const id=layerId('Spawn-'+name,sub);
    const row=this.layers[id]={id,name,args,kind:'spawn',pose:{zIndex:(depth[sub]??160)+2,...pose},hidden:false,...(playhead && {playhead})};
    return this.paint(row,0);
  }
  async sound(group,name,volume,options={}){
    if(this.seeking||!name)return;
    const c=this.command;
    const epoch=this.epoch;
    // Create the audio request synchronously so StopBgm and StopVoice can abort it during index loading.
    void this.audio[group](name,volume??1,options);
    if(this.audio.init && this.audio.resolve){
      try{await this.audio.init(group);if(this.alive&&epoch===this.epoch&&!this.audio.resolve(group,name).length)this.diag('缺少音频 '+name,c);}catch(e){if(this.alive&&epoch===this.epoch)this.diag(e.message,c);}
    }
    return;
  }
  resetScene(){
    for(const motion of this.normalShakes?.values()||[])motion.finish();
    this.clearTimelines();
    this.cancelCourtEffects();
    this.epoch++;this.finishWait?.();this.finishMovie?.();this.finishCamera?.();this.finishOrbit?.();this.pending.clear();this.layers={};
    this.court=null;this.courtDirty=false;this.pendingScreens=null;this.camera={x:0,y:0,zoom:0};this.stage.reset();this.path=null;
  }
  snapshot(){
    for(const [id,player] of this.timelines)if(this.layers[id])this.layers[id].playhead=player.state();
    const now=storyClock.now();
    const court=this.court&&{...this.court,fireTime:(now-(this.fireStart??now))/1000,
      shakes:(this.shakes||[]).map(m=>m&&({...m,start:undefined,elapsed:(now-m.start)/1000}))};
    return clone({version:3,maskBindingsVersion:1,path:this.path,chapter:this.chapter,layers:this.layers,court,
      camera:this.camera,audio:this.audioState,printer:this.printer});
  }
  async execute(command){
    this.command=command;
    const p=new Parameters(command.params||{},this.options.variables?.()||{}),t=command.type;
    const ids=()=>p.list('ActorIds').filter(Boolean).map(id=>this.stageId(id)).filter(Boolean);
    // Keep the three original discovery moves in sync with their holds.
    // At 1×/2×/4× this takes 3.25/2.6/1.95 real seconds. A click can still
    // skip it, and native playback, seek and investigation are untouched.
    const unit=p.raw('FloorReveal') ? ({1:5/12,2:2/3}[storyClock.rate] ?? 1)*1000 : 1000;
    const ms=(p.n('Duration')||0)*unit, sub=normal(p.raw('SubId'));
    let job;
    switch(t){
      case 'ModifyBackgroundExtended':{
        const row=this.backgroundRow(p,this.layers,other=>this.adjust(other.id,{zIndex:other.pose.zIndex}));
        if(row)job=this.paint(row,ms);break;}
      case 'ModifyCharacterExtended':job=this.modifyCharacter(p,await this.composer.catalog());break;
      case 'HideActors':for(const id of ids())this.hide(id,ms);break;
      case 'HideAllCharacters':case 'HideAllActors':
        for(const row of Object.values(this.layers))if(t==='HideAllActors'||row.kind==='actor')this.hide(row.id,ms);break;
      case 'ShowActors':
        for(const id of ids()){const row=this.layers[id];if(row){row.hidden=false;this.paint(row,ms);}}break;
      case 'AnimateActorExtended':
        for(const id of ids()){
          const row=this.layers[id];if(!row)continue;
          const patch={posX:p.n('ScenePositionX'),posY:p.n('ScenePositionY'),scale:p.n('Scale')};
          if(p.raw('Relative'))for(const key of Object.keys(patch))if(patch[key]!=null)patch[key]=(row.pose[key]||0)+patch[key]*(p.n('Multiplier')||1);
          this.adjust(id,patch,ms,p.raw('EasingTypeName'),command.panDuringText);
        }break;
      case 'ChangeActorPivot':
        for(const id of ids())this.adjust(id,{pivot:p.list('PivotPoint').map(Number)});break;
      case 'ChangeActorMaskability':
        for(const id of ids()){
          const mask=p.raw('Enable')?maskForChild(id,key=>this.layers[key]?.pose.maskParent&&!this.layers[key].hidden):null;
          this.adjust(id,{maskById:mask});
        }
        this.syncDefaultMaskDepth();break;
      case 'SpawnBlur':this.adjust(this.stageId(p.raw('ActorId')),{blur:(p.n('Intensity')??1)*8},(p.n('FadeDuration')||0)*unit);break;
      case 'ModifyCamera':{
        const [x,y]=p.list('Offset').map(number);
        job=this.cameraMotion({...this.camera,...defined({x,y,zoom:p.n('Zoom')})},ms);break;}
      case 'ShakePerspectiveStageCamera':{
        if(!this.court?.active)break;
        const i=p.n('Index')??0,force=[0,1,2].map(k=>number(p.list('Force')[k])??0);
        this.shakes ||= [];
        this.shakes[i]=force.some(Boolean)&&ms>0&&!this.seeking?{force,duration:ms/1000,start:storyClock.now(),
          frequency:p.n('Frequency')??10,damping:p.n('DampingRatio')??1,random:Boolean(p.raw('Randomly'))}:null;
        this.courtDirty=true;this.effectFrames();break;}
      case 'SpawnShake':job=this.normalShake(p);break;
      case 'EmoteJump':case 'EmoteJumpDouble':case 'EmoteShake':case 'EmoteNod':case 'EmoteFall':{
        if(this.instant||this.seeking)break;
        const actors=ids();
        const count=t==='EmoteJumpDouble'?2:Math.min(10,p.n('ShakeCount')||1);
        const horizontal=t.includes('Shake') && p.raw('ShakeHorizontally')!==0;
        const vertical=t.includes('Shake') ? Boolean(p.raw('ShakeVertically')) : true;
        const amp=(p.n('ShakeAmplitude')||.18)*75*(p.n('Multiplier')||1);
        const period=(p.n('ShakeDuration')||.19)*1000/(p.n('Speed')||1);
        for(const id of actors)if(id)this.queue('emote-'+id,async epoch=>{
          const row=this.layers[id],base=row?.pose||{};const x=base.x||0,y=base.y||0;
          const sequence=t==='EmoteFall'?[0,1,2]:[-1,.4,0];
          for(let i=0;i<count;i++)for(const step of sequence){
            if(!this.alive||this.epoch!==epoch)return;
            await this.stage.update(id,{x:x+(horizontal?step*amp:0),y:y+(vertical?step*amp:0),duration:this.instant?0:period/3});
          }
          if(row&&t==='EmoteFall')row.pose.y=y+2*amp;
        });break;}
      case 'LoadPerspectiveStage':await this.makeCourt(true,p.raw('FloorChapter'));break;
      case 'UnloadPerspectiveStage':if(this.court)this.leaveCourt();break;
      case 'GosubToModifyPerspectiveStageCamera':case 'GosubToSplitPerspectiveStageScreens':
        if(!this.court?.active)await this.makeCourt();
        this.focus(p.raw('LookCharacterId')||'',p.n('Index')||0,p.raw('Composition'),p.raw('RollDirection'),p.n('ZoomLevel'),t.includes('Split'));break;
      case 'ModifyPerspectiveStageCamera':{
        if(!this.court?.active)await this.makeCourt();
        const i=p.n('Index')||0,[pitch,yaw,roll]=p.list('Rotation').map(number);
        const cam=this.court.cameras[i];if(!cam)break;
        this.orbits.get(i)?.(false);const from={...cam};
        const to={...cam,...defined({height:p.n('Height'),distance:p.n('Distance'),pitch,yaw,roll})};
        if(this.court.targets)this.court.targets[i]=null;
        this.court.explicit=true;this.courtDirty=true;
        if(ms>0&&!this.instant&&!this.seeking)job=this.orbitMotion(i,from,to,ms,p.raw('EaseName'));
        else Object.assign(cam,to);
        break;}
      case 'SplitPerspectiveStageScreen':
        if(!this.court?.active)await this.makeCourt();
        this.screenFades.get(1)?.(false);
        this.court.screenAlpha ||= [this.court.shown===false?0:1,1];
        this.court.screenAlpha[1]=1;
        Object.assign(this.court.split,{active:true},defined({visible:true,pos:p.n('ScenePositionX'),roll:p.n('Roll'),direction:p.raw('SplitDirection')}));
        this.courtDirty=true;break;
      case 'HidePerspectiveStageScreen':case 'ShowPerspectiveStageScreen':{
        const visible=t.startsWith('Show'),idx=p.n('Index')||0,reset=Boolean(p.raw('Reset'));
        (this.pendingScreens ||= {})[idx]=visible;
        if(this.court?.active){
          job=this.screenMotion(idx,visible,ms,reset);
        }
        break;}
      case 'ChangeCourtFireFxActivity':
        if(this.court){
          this.court.fire=Boolean(p.raw('Enable'));
          this.fireStart=this.court.fire?(this.shaderClockOrigin??0):null;
          this.courtDirty=true;this.effectFrames();
        }break;
      case 'SpawnExtended':{
        const name=p.raw('Path'),args=p.list('Params'),pose=p.pose();
        if(name==='ShakeCamera'||name==='ShakeBackground'){
          const keys=['ActorId','ShakeCount','ShakeDuration','DurationVariation','ShakeAmplitude','AmplitudeVariation','ShakeHorizontally','ShakeVertically'];
          const s=Object.fromEntries(args.map((v,i)=>[keys[i],{value:v}]));
          s.ActorId={value:name==='ShakeCamera'?'Camera':args[0]||'MainBackground'};
          job=this.normalShake(new Parameters(s,{}));break;}
        if(name==='MaskingRectangle'){
          pose.rectSize=[(number(args[0])??100)/100,(number(args[1])??100)/100];
          pose.maskParent=true;pose.zIndex=(depth[sub]??160)-1;
          if(String(args[2])==='true')this.spawn('MaskingRectangleBorder',sub,args,{...pose,maskParent:false,zIndex:pose.zIndex+13});
        }
        const start=async()=>{
          const resume=this.path?.startsWith('AI/') && p.raw('ResumeStory')===true && name.startsWith('Reenact_');
          await this.spawn(name,sub,args,pose,resume?{phase:'story',time:p.n('StoryTime')||0}:undefined);
          if(isSpawnTimeline(name)&&p.raw('Wait'))await this.timelines.get(layerId('Spawn-'+name,sub))?.finished;
        };
        job=/^ObjectionCutIn_/.test(name)&&p.raw('Wait')?this.lockCut(start):start();
        break;}
      case 'DestroySpawnedExtended':{
        const name=p.raw('Path'),id=layerId('Spawn-'+name,sub);
        if(isSpawnTimeline(name)){
          if(this.seeking){delete this.layers[id];break;}
          if(this.path?.startsWith('AI/') && p.raw('ReleasePicture')===true){
            await this.pending.get(id);
            const player=this.timelines.get(id);
            if(player?.phase==='close')job=this.removeTimeline(id,player);
          }
          else job=this.closeTimeline(id);
          break;
        }
        this.hide(id,(number(p.list('Params')[0])||0)*1000);
        if(name==='MaskingRectangle'){const border=layerId('Spawn-MaskingRectangleBorder',sub);this.hide(border,0);delete this.layers[border];}
        delete this.layers[id];break;}
      case 'GosubToObjectionCutIn':{
        if(this.seeking||p.vars.enableDebugSkip)break;
        const name='ObjectionCutIn_'+p.raw('CutInKind'),epoch=this.epoch;
        await this.lockCut(async()=>{
          this.onPrinter(null);
          if(this.options.voiceEnabled?.(this.path,p.raw('VoicePath'))!==false)this.sound('voice',p.raw('VoicePath'),p.n('Volume'));
          await this.settle();if(epoch!==this.epoch||!this.alive)return;
          // Trial commands number cut-ins 1..3. The prefab object library stores
          // RefuteCutIn_*_001..003 at offsets 0..2; direct Spawn params use offsets.
          await this.spawn(name,sub,[Math.max(0,(p.n('Index')||1)-1)],{zIndex:230});
          const id=layerId('Spawn-'+name,sub),player=this.timelines.get(id);
          await player?.finished;await this.removeTimeline(id,player);
        });break;}
      case 'ShowMattes':{
        const id=layerId('Mattes',sub),width=p.list('Width').map(Number);
        const row=this.layers[id]={id,kind:'spawn',name:'Mattes',args:[width[0]||0,width[1]||0,p.raw('TintColor')||'#000000'],pose:{zIndex:depth[sub]??200}};
        this.paint(row,ms);break;}
      case 'HideMattes':this.hide(layerId('Mattes',sub),ms);break;
      case 'Wait':await this.wait((p.n('WaitMode')||0)*unit);break;
      case 'PlayMovie':await this.movie(p.raw('MovieName'));break;
      case 'PlayBgm':{
        const requested=p.raw('BgmPath'),group=/^ambi/i.test(requested||'')?'ambient':'bgm';
        const previous=this.audioState[group],name=requested||previous?.[0];
        if(!name)break;
        const state=[name,p.n('Volume')??previous?.[1]??1,{...(requested?{}:previous[2]),fade:p.n('FadeInDuration')||0,
          changeDuration:p.n('Duration')||0,loop:Boolean(p.raw('Loop')??true),intro:p.raw('IntroBgmPath')||(!requested?previous[2]?.intro:undefined)}];
        this.audioState[group]=state;if(group==='bgm')this.music=state;void this.sound(group,...state);break;}
      case 'StopBgm':{
        const name=p.raw('BgmPath'),groups=name?[/^ambi/i.test(name)?'ambient':'bgm']:['bgm','ambient'];
        for(const group of groups){if(name&&this.audioState[group]?.[0]!==name)continue;delete this.audioState[group];
          if(group==='bgm')this.music=null;this.audio.fadeOut(group,p.n('FadeOutDuration')||0);}
        break;}
      case 'PlaySfxModified':void this.sound('sfx',p.raw('SfxPath'),p.n('Volume'),{loop:Boolean(p.raw('Loop')),fade:p.n('FadeInDuration')});break;
      case 'PlayVoice':if(this.options.voiceEnabled?.()!==false)void this.sound('voice',p.raw('VoicePath'),p.n('Volume'));break;
      case 'StopSfx':this.audio.stop('sfx');break;
      case 'StopVoice':this.audio.stop('voice');break;
      case 'ModifyTextPrinter':this.printer=p.pair('IdAndAppearance')[1]||p.raw('Appearance')||'Default';this.onPrinter(this.printer);break;
      case 'HidePrinter':case 'ResetText':this.onPrinter(null);break;
      case 'ShowPrinter':this.onPrinter(this.printer||'Default');break;
      default:return false;
    }
    if(p.raw('Wait')===1||p.raw('Wait')===true){await job;await this.settle();}
    return true;
  }
  async normalShake(p){
    if(this.instant||this.seeking)return;
    const epoch=this.epoch;
    // ResolvePath falls back to ShakePrinter when no actor matches. Empty ActorId is used twice.
    const actor=p.raw('ActorId'),id=actor?this.stageId(actor):'Printer',row=this.layers[id];
    if(!id)return;
    const printer=id==='Printer'?document.getElementById('dialogue'):null;
    const originalTranslate=printer?.style.translate || '';
    const preset=(await courtEffects()).shake[id==='Camera'?'ShakeCamera':id==='Printer'?'ShakePrinter':row?.kind==='bg'?'ShakeBackground':'ShakeCharacter'];
    if(!this.alive||this.epoch!==epoch||this.instant)return;
    const value=(key,def)=>p.n(key)??preset[def];
    const count=value('ShakeCount','defaultShakesCount'),amplitude=value('ShakeAmplitude','defaultShakeAmplitude');
    const duration=value('ShakeDuration','defaultShakeDuration'),dv=value('DurationVariation','defaultDurationVariation');
    const av=value('AmplitudeVariation','defaultAmplitudeVariation');
    const horizontal=value('ShakeHorizontally','defaultShakeHorizontally'),vertical=value('ShakeVertically','defaultShakeVertically');
    const segments=[];let length=0;
    for(let i=0;i<count;i++){
      const delta=amplitude*(1+(Math.random()*2-1)*av);
      const period=Math.max(0,duration*(1+(Math.random()*2-1)*dv))*1000;
      if(period>0)segments.push({from:length,period,delta});
      length+=period;
    }
    if(!length)return;
    const prior=this.normalShakes?.get(id);prior?.finish();
    this.normalShakes ||= new Map();
    const effects=this.effects ||= new Set(),start=storyClock.now();
    let frame,done;
    const promise=new Promise(resolve=>{done=resolve;});
    const offset=(x,y)=>{
      if(row?.court){
        row.shakeWorld=[x,y];this.courtDirty=true;
        if(this.alive && this.court?.active)void this.drawCourt();
      }else if(printer){
        const px=this.stage.canvas.getBoundingClientRect().width*75/1920;
        printer.style.translate=x||y?(x*px)+'px '+(-y*px)+'px':originalTranslate;
      }else this.stage.setShake(id,x*75,-y*75);
    };
    const motion={finish:()=>{
      cancelAnimationFrame(frame);effects.delete(motion);
      if(this.normalShakes.get(id)===motion)this.normalShakes.delete(id);
      offset(0,0);done();
    }};
    const paint=()=>{
      const elapsed=storyClock.now()-start,s=segments.find(k=>elapsed<k.from+k.period);
      if(!s || this.epoch!==epoch || !this.alive){motion.finish();return;}
      const t=(elapsed-s.from)/s.period;
      const f=t<.25?-2*t:t<.75?-.5+3*(t-.25):1-4*(t-.75);
      const x=horizontal?s.delta*f:0,y=vertical?s.delta*f:0;
      offset(x,preset.preventPositiveYOffset?Math.min(0,y):y);
      frame=requestAnimationFrame(paint);
    };
    this.normalShakes.set(id,motion);effects.add(motion);frame=requestAnimationFrame(paint);
    return promise;
  }
  screenMotion(idx,visible,duration,reset=false){
    const c=this.court;
    if(!c?.active)return;
    c.screenAlpha ||= [c.shown===false?0:1,c.split?.visible?1:0];
    this.screenFades.get(idx)?.(false);
    const to=visible?1:0;
    const applyFinal=()=>{
      c.screenAlpha[idx]=to;
      if(idx===1){
        c.split.visible=visible;
        if(!visible&&reset)Object.assign(c.split,{active:false,pos:50,roll:0,direction:'Left'});
      }else c.shown=visible;
      this.courtDirty=true;this.effectFrames();
    };
    const from=c.screenAlpha[idx] ?? (idx===1?(c.split?.visible?1:0):(c.shown===false?0:1));
    if(!(duration>0) || this.instant || this.seeking || Math.abs(from-to)<0.001){
      applyFinal();return;
    }
    if(visible){if(idx===1)c.split.visible=true; else c.shown=true;}
    const epoch=this.epoch,start=storyClock.now();
    let stopped=false,frame,resolve;
    const done=new Promise(r=>{resolve=r;});
    const finish=(snap=true)=>{
      if(stopped)return;
      stopped=true;cancelAnimationFrame(frame);
      if(this.screenFades.get(idx)===finish)this.screenFades.delete(idx);
      if(snap && this.epoch===epoch && this.court===c)applyFinal();
      resolve();
    };
    this.screenFades.set(idx,finish);
    const draw=async()=>{
      if(stopped||this.epoch!==epoch||this.court!==c){finish();return;}
      const t=Math.min(1,(storyClock.now()-start)/duration);
      c.screenAlpha[idx]=from+(to-from)*t;
      await this.drawCourt();
      if(stopped)return;
      if(t>=1){finish();return;}
      frame=requestAnimationFrame(draw);
    };
    frame=requestAnimationFrame(draw);
    return done;
  }
  orbitMotion(index,from,to,duration,ease){
    const c=this.court,epoch=this.epoch,start=storyClock.now();
    let stopped=false,frame,resolve;
    const done=new Promise(r=>{resolve=r;});
    const finish=(snap=true)=>{
      stopped=true;cancelAnimationFrame(frame);if(this.orbits.get(index)===finish)this.orbits.delete(index);
      if(snap && this.epoch===epoch && this.court===c)Object.assign(c.cameras[index],to);
      this.courtDirty=true;resolve();
    };
    this.orbits.set(index,finish);
    const draw=async()=>{
      if(stopped||this.epoch!==epoch||this.court!==c){finish();return;}
      const t=Math.min(1,(storyClock.now()-start)/duration);
      const f=ease==='OutQuad'?t*(2-t):ease==='InOutQuad'?(t<.5?2*t*t:1-2*(1-t)**2)
        :ease==='OutSine'?Math.sin(t*Math.PI/2):ease==='InOutSine'?(.5-.5*Math.cos(Math.PI*t)):t;
      const camera={};
      for(const key of Object.keys(to)){
        let delta=to[key]-from[key];
        if(key==='yaw')delta=((delta+540)%360+360)%360-180;
        camera[key]=from[key]+delta*f;
      }
      Object.assign(c.cameras[index],camera);
      await this.drawCourt();
      if(stopped)return;
      if(t>=1){finish();return;}frame=requestAnimationFrame(draw);
    };
    // The opening moves the second camera for 25 seconds while the cast speaks.
    // Only a command carrying Wait owns that interval.
    frame=requestAnimationFrame(draw);return done;
  }
  cameraMotion(target,ms){
    this.finishCamera?.();
    if(this.seeking){Object.assign(this.camera,target);return;}
    const start=storyClock.now(),from={...this.camera},duration=this.instant||this.seeking?0:ms;
    const frame=t=>{
      const a=duration?Math.max(0,Math.min(1,(t-start)/duration)):1,f=a*a*(3-2*a);
      for(const k of Object.keys(target))this.camera[k]=from[k]+(target[k]-from[k])*f;
      this.stage.setCamera(this.camera);return a;
    };
    if(!duration){frame(start);return;}
    const result=new Promise(resolve=>{
      let token;
      const finish=()=>{cancelAnimationFrame(token);frame(Infinity);this.finishCamera=null;resolve();};
      const step=()=>{if(frame(storyClock.now())>=1)finish();else token=requestAnimationFrame(step);};
      this.finishCamera=finish;token=requestAnimationFrame(step);
    });
    return this.queue('Camera',()=>result);
  }
  restoreBackgrounds(version,flow){
    // Old local and Tavern saves can have different URL prefixes for the same installed art.
    for(const row of Object.values(this.layers)){
      if(row.kind!=='bg'||!row.url)continue;
      const suffix=row.url.split('/Background/').at(-1);
      if(/^(MainBackground|Stills|Tricks)\/[\w-]+\.png$/.test(suffix))row.url=backgroundRoot+suffix;
    }
    if((version??1)<2 && venues.has(this.layers.Backdrop?.actor))this.restoreFusedBackground(flow);
    else if(version===2&&freshBackgroundScenes.has(this.path)&&flow?.track?.path===this.path&&
      this.layers.Backdrop&&this.layers.Stills&&!this.layers.Tricks){
      // The old v1 converter appended the recovered room after the surviving CG,
      // or vice versa. Only the reached commands in this fresh scene decide the order.
      const ids=new Set();
      for(const c of flow.track.commands.slice(0,flow.index)){
        if(c.type!=='ModifyBackgroundExtended')continue;
        const sub=c.params.SubId?.value;
        if(!sub||sub==='Default')ids.add(backgroundId(c.params.Id?.value||'MainBackground'));
        if(ids.size===2)break;
      }
      if(ids.size===2){
        const [first,last]=ids,keys=Object.keys(this.layers);
        if(this.layers[last]&&keys.indexOf(first)>keys.indexOf(last)){
          const row=this.layers[last];delete this.layers[last];this.layers[last]=row;
        }
      }
    }
    // Before sceneZ was recorded, the only default 80_1 in this linear scene
    // was written with Z 2. Trial19 uses the same art without a Z override.
    const still=this.layers.Stills;
    if(this.path==='Act02_Chapter01/Act02_Chapter01_Adv05'&&still?.sceneZ==null&&
      still.url?.endsWith('/Stills/Still_080_001.png'))still.sceneZ=2;
    orderBackgrounds(this.layers);
  }
  restoreFusedBackground(flow){
    const saved=this.layers.Backdrop;
    delete this.layers.Backdrop;
    saved.id=backgroundId(saved.actor);
    this.layers[saved.id]=saved;
    const track=flow?.track;
    if(!track||track.path!==this.path||!flow.index)return;

    // V1 stored only the last default background actor. Recover missing actors only from
    // the uninterrupted part of the saved script, never guessing which branch was taken.
    const commands=track.commands.slice(0,flow.index);
    const entry=track.labels.findLast(label=>label.line<=commands.at(-1).line)?.line??0;
    let recovered={};
    for(const c of commands){
      if(c.line<entry)continue;
      if(c.indent||['BeginIf','BeginIfCurrentLanguage','Else','AddChoice','StopForChoice','Gosub','GotoModified','Return','ProcessBadEnd'].includes(c.type)){
        recovered={};continue;
      }
      const p=new Parameters(c.params,flow.vars);
      if(c.type==='ModifyBackgroundExtended'){
        if(p.raw('SubId')&&p.raw('SubId')!=='Default')continue;
        // Other expressions could have had different values when this command was executed.
        if(Object.values(c.params).some(arg=>arg.raw?.parts?.some(part=>part.expression&&part.expression!=='g_backgroundDefaultScale'))){
          recovered={};continue;
        }
        this.backgroundRow(p,recovered);
      }else if(c.type==='HideAllActors'){
        for(const row of Object.values(recovered))row.hidden=true;
      }else{
        for(const name of [...p.list('ActorIds'),p.raw('ActorId')].filter(Boolean)){
          const id=this.stageId(name),row=recovered[id];
          if(!row)continue;
          if(c.type==='ShowActors'||c.type==='HideActors')row.hidden=c.type==='HideActors';
          // These transient emotes return to the original pose before the next line.
          else if(!['EmoteShake','EmoteJump','EmoteJumpDouble','EmoteNod','SpawnShake'].includes(c.type))delete recovered[id];
        }
      }
    }
    // Use the proven first-add order. V1's one surviving actor supplies the exact
    // saved pose and visibility and may not be the first actor in the scene.
    recovered[saved.id]=saved;
    delete this.layers[saved.id];
    Object.assign(this.layers,recovered);
  }
  restoreMaskBindings(flow){
    if(!flow?.index||flow.track?.path!==this.path)return;
    const candidates=Object.values(this.layers).filter(row=>row.pose.maskById?.startsWith(defaultMask+'-')&&!this.layers[row.pose.maskById]);
    if(!candidates.length)return;
    // Legacy snapshots guessed the mask from the child's suffix. Reconstruct
    // only bindings witnessed in a straight-line portion of the saved track.
    // Destroy removes the silhouette, not the child's inside-mask requirement.
    const live=new Set(),bindings=new Map();
    for(const c of flow.track.commands.slice(0,flow.index)){
      if(c.indent||['BeginIf','BeginIfCurrentLanguage','Else','AddChoice','StopForChoice','GotoModified','Gosub','Return','CancelGosub'].includes(c.type)){
        live.clear();bindings.clear();continue;
      }
      if(c.params.Path?.value==='MaskingRectangle'){
        const key=layerId(defaultMask,normal(c.params.SubId?.value));
        if(c.type==='SpawnExtended')live.add(key);
        if(c.type==='DestroySpawnedExtended')live.delete(key);
      }else if(c.type==='ChangeActorMaskability'){
        for(const actor of c.params.ActorIds?.value||[]){
          const id=this.stageId(actor.value);
          bindings.set(id,c.params.Enable?.value?maskForChild(id,key=>live.has(key)):null);
        }
      }
    }
    for(const row of candidates)if(bindings.get(row.id)===defaultMask)row.pose.maskById=defaultMask;
  }
  async restore(s,flow,{keepMusic=false}={}){
    if(!s)return;
    const continuing=new Set();
    if(keepMusic){
      for(const group of ['bgm','ambient']){
        if(s.audio?.[group] && JSON.stringify(this.audioState[group])===JSON.stringify(s.audio[group]))continuing.add(group);
        else this.audio.stop(group);
      }
      this.audio.stop('voice');this.audio.stop('sfx');
    }else this.audio.stopAll();
    this.resetScene();this.audioState=clone(s.audio||{});
    this.music=this.audioState.bgm||null;const oldInstant=this.instant;this.instant=true;
    try{
      this.path=s.path;this.chapter=s.chapter;this.layers=clone(s.layers||{});this.court=clone(s.court||null);
      if(this.court?.ai && this.options.branchCast?.(this.court.chapter)){
        this.data ||= await catalog();
        this.syncBranchSeats();
      }
      this.restoreBackgrounds(s.version,flow);
      if(!s.maskBindingsVersion)this.restoreMaskBindings(flow);
      const now=storyClock.now();
      this.fireStart=this.court?.fire?now-1000*(this.court.fireTime||0):null;
      this.shaderClockOrigin=this.fireStart??0;
      this.shakes=(this.court?.shakes||[]).map(m=>m&&m.elapsed<m.duration?{...m,start:now-m.elapsed*1000}:null);
      this.courtDirty=Boolean(this.court);this.camera={...this.camera,...s.camera};this.stage.setCamera(this.camera);
      this.printer=s.printer;if(this.printer)this.onPrinter(this.printer);
      for(const row of Object.values(this.layers))if(!row.hidden&&!row.court)this.paint(row,0);
      await this.settle();this.effectFrames();
      for(const [group,sound] of Object.entries(this.audioState))if(sound&&!continuing.has(group))this.sound(group,...sound);
    }finally{this.instant=oldInstant;}
  }
}
