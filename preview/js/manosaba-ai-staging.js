import {actorId,actorNames,compositions,courtChapter,debateActions,faceLabel,faces,framings,panels,parseActorPair,parseStandPosition,printerStyles,reactions,readPlacements,resolveFaceFor,shakeLevels,splitStyles,stageModes,tilts,transitionEffects,trialCaseName,trialCases,validFaceFor,visibleDirection,walks} from './manosaba-ai-protocol.js';
import {distances,expressions,lenses,motions,objections,scenes} from './manosaba-ai-vocabulary.js';
import {fineFaceFor,gestureFor,gestures,objectionVoices,panelFraming,replayAsset,replayBridges} from './manosaba-ai-direction-data.js';
import {coverFace,coverFrame,defaultFrame,faceSafeHands,frameForFace,frameForHand,hasCover,hasWholePortrait,restingFrame,wholeFace,wholeFrame} from './manosaba-ai-faces.js';
import {caseScoreFor, pastCaseShot, playCaseAudio} from './manosaba-case-score.js';

const named = (table,key) => Object.hasOwn(table,key) ? table[key] : undefined;
const hasLayers = id => !['Warden','Jailer','Yuki'].includes(id);
const depthPoses = {远:{y:55,scale:distances.远},中:{y:50,scale:distances.中},近:{y:35,scale:distances.近}};
const courtZoom = {全景:1,中景:2,近景:3,特写:4,复位:1};
const courtSide = {居左:'Left',居中:'Center',居右:'Right'}, courtRoll = {水平:'',左倾:'Left',右倾:'Right'};

export function reactionKeys(id,reaction,angle=1) {
  // The thirteen prefabs use three different spellings for the same overlay.
  // Leia and Miria store their translucent pale wash under Pale-2 (Pale-1 is opaque black),
  // while all other layered prefabs use Pale-1 / Pale1-1 / Pale1_1. Never hide Eyes.
  if (angle===2 && !['Ema','Hiro','Meruru'].includes(id)) angle=1;
  const [n,sep] = ['Meruru','Nanoka'].includes(id) ? [String(angle),'_'] : ['Ema','Hanna','Hiro'].includes(id) ? [String(angle),'-'] : ['','-'];
  const sweat = 'Sweat'+n+sep, pale = 'Pale'+n+sep;
  const paleOn = pale + (['Leia','Miria'].includes(id) ? '2' : '1');
  if (reaction === '冒汗') return [pale+'Off',sweat+'1'];
  if (reaction === '脸色发白' || reaction === '阴影') return [sweat+'Off',paleOn];
  if (reaction === '泛红') return [pale+'Off',sweat+'Off','Cheeks'+n+sep+'Flushed'];
  return reaction === '平复' ? [sweat+'Off',pale+'Off'] : [];
}

function cues(id,options,prior={}) {
  const optFace = options.表情 !== undefined ? resolveFaceFor(id, options.表情) : undefined;
  const face = optFace && validFaceFor(id,optFace) ? optFace : prior.face;
  // Keep the regular portrait in the saved costume, never on its witch counterpart.
  if (face===coverFace) return hasCover(id) && options.形态!=='魔女' ? {face} : {};
  const reaction = reactions.includes(options.神态) ? options.神态 : prior.reaction;
  return {...(face && {face}),...(reaction && {reaction})};
}

function look(id,options,prior={}) {
  const witch=hasLayers(id) && (options.形态==='魔女' || (options.形态!=='常服' && prior.witch===true));
  const rendered=witch?'Creature'+id:id, same=Boolean(prior.witch)===witch;
  const optFace=options.表情!==undefined ? resolveFaceFor(rendered, options.表情) : undefined;
  const invalidFace=(optFace!==undefined && !validFaceFor(rendered,optFace)) ||
    (options.神态!==undefined && !reactions.includes(options.神态));
  const requested=gestureFor(rendered,options.手势);
  let gesture=requested || (same ? prior.gesture : undefined);
  if (gesture==='收势') gesture=undefined;
  if (!hasWholePortrait(rendered)) {
    const held=(same?prior:prior.regular) || {};
    const {face,reaction}=cues(id,options,held);
    if (face===coverFace) return {rendered,witch,face,faceSet:true,gesture:undefined,reaction:undefined,
      appearance:id+'.'+coverFrame};
    const fine=face?fineFaceFor(id,face):undefined;
    const angle=fine?.angle || 1;
    const detail=optFace && validFaceFor(id,optFace)?undefined:held.detail;
    const toneOverride=detail && (reactions.includes(options.神态)?options.神态:held.toneOverride);
    const faceSet=Boolean(face || reaction || invalidFace || detail || (same && prior.faceSet));
    const sourceHand=same && gesture && gesture===held.sourceHand && options.表情===undefined && options.神态===undefined ? gesture : undefined;
    if (!sourceHand && (invalidFace || detail || (id==='Meruru' && angle===2) || (faceSet && !faceSafeHands[id].includes(gesture)))) gesture=undefined;
    const keys=gesture?[gestures[id][gesture]]:[];
    if (detail) keys.push(...reactionKeys(id,toneOverride,detail.angle));
    else keys.push(...(fine?fine.keys.split(','):[expressions[face || '平静']]),...reactionKeys(id,reaction,angle));
    return {rendered,witch,face,reaction,faceSet,gesture,sourceHand,detail,toneOverride,appearance:id+(keys.length?'.'+keys.join(','):'')};
  }
  const regular=witch ? (same ? prior.regular : {...cues(id,{},prior),...(prior.detail && {detail:prior.detail,toneOverride:prior.toneOverride})}) : undefined;
  const old=same?prior:{};
  const current=wholeFrame(rendered,old.frame) || (old.gesture && gestures[rendered][old.gesture]) || defaultFrame(rendered);
  const changingFace=options.表情!==undefined || options.神态!==undefined;
  // A new facial direction supersedes an earlier wish that could never be drawn.
  // Keep previously requested features that are actually visible (for example the sweat).
  const inherited=same && changingFace && old.cue ?
    {face:old.cue.face===old.face?old.face:undefined,reaction:old.cue.reaction===old.reaction?old.reaction:undefined} : old.cue;
  const cue=cues(rendered,options,same?inherited:regular);
  const hasCue=Boolean(cue.face || cue.reaction), faceSet=Boolean(hasCue || old.faceSet || invalidFace || (!same && regular?.detail));
  const anchor=hasCue?frameForFace(rendered,cue.face,cue.reaction,current):current;
  let frame=anchor;
  if (!frame && cue.face && cue.reaction) {
    const byFace=frameForFace(rendered,cue.face,undefined,current), byTone=frameForFace(rendered,undefined,cue.reaction,current);
    if (!byFace || !byTone) frame=byFace || byTone;
    else if (options.表情 && !options.神态) frame=byFace;
    else if (options.神态 && !options.表情) frame=byTone;
  }
  frame ||= old.gesture && !old.faceSet ? defaultFrame(rendered) : current;
  if (gesture) {
    const match=!invalidFace && anchor && frameForHand(rendered,gesture,gestures[rendered][gesture],faceSet?anchor:undefined);
    if (match) frame=match;
    else gesture=undefined;
  } else if (requested==='收势' && old.gesture) {
    frame=faceSet?restingFrame(rendered,frame):defaultFrame(rendered);
  }
  const shown=wholeFace(rendered,frame,cue.face);
  return {rendered,witch,frame,faceSet,cue:hasCue?cue:undefined,regular,gesture,...shown,
    appearance:frame===defaultFrame(rendered) && !gesture ? rendered : rendered+'.'+frame};
}

const visibleLook = row => ({...(row.face && {face:row.face}),...(row.reaction && {reaction:row.reaction}),
  ...(row.gesture && {gesture:row.gesture}),...(row.witch && {witch:true}),...(row.frame && {frame:row.frame}),
  ...(row.faceSet && (row.frame || !row.face && !row.reaction) && {faceSet:true}),...(row.cue && {cue:row.cue}),
  ...(row.regular && Object.keys(row.regular).length && {regular:row.regular}),...(row.detail && {detail:row.detail}),
  ...(row.toneOverride && {toneOverride:row.toneOverride}),...(row.sourceHand && {sourceHand:row.sourceHand})});
const placementsOf = cast => [...cast].map(([id,p])=>({name:actorNames.get(id),x:p.x,y:p.y,scale:p.scale,...visibleLook(p)}));

// ADV uses screen-space layers. Trial uses seated world billboards and two cameras.
// Keep commands for these stages separate even when the location has the same name.
export class FloorStaging {
  constructor(emit,warnings) {
    this.emit = emit;
    this.warnings = warnings;
    this.cast = new Map();
    this.mode = '日常';
    this.dailyLens = '复位';
    this.shot = {follow:true};
    this.panels = [];
    this.panelHidden = new Set();
    this.reenact = null;
  }
  reject(reason) { this.warnings.push(reason); }
  start(scene,baseline) {
    const view = visibleDirection(baseline);
    this.chapter=courtChapter(baseline?.courtChapter) || (baseline?.playthrough===2?'Act02_Chapter01':'Act01_Chapter01');
    this.room(scene);
    if ((view.stageMode || (scene==='审判庭'?'审判庭':'日常')) === '审判庭') {
      this.modeTo('审判庭');
      if (Array.isArray(baseline?.dayPlacements)) for (const p of readPlacements(baseline.dayPlacements)) {
        const id=actorId(p.name);
        this.dayCast.set(id,{...look(id,{},p),x:p.x,y:p.y,scale:p.scale});
      }
    }
    if (view.placements) {
      for (const row of view.placements) {
        const id=actorId(row.name);
        const occupied=this.mode==='日常' && row.x===50 && row.y===50 && row.scale===1 &&
          [...this.cast.values()].some(p=>p.x===50 && p.y===50 && p.scale===1);
        this.portrait(id,{},{x:occupied?this.dailySlot(id):row.x,y:row.y,scale:row.scale},row);
      }
    } else {
      const cast = Array.isArray(baseline?.cast) ? baseline.cast.slice(0,16) : [];
      for (const [i,name] of cast.entries()) if (actorId(name)) this.portrait(actorId(name),{站位:['中','左','右'][i]});
    }
    const shot = view.shot;
    if (this.mode === '日常') {
      if (shot?.lens) this.camera([shot.lens],true);
      if (shot?.under) this.openPanel(actorId(shot.under.subject),shot.under.panel,shot.under,true);
      if (shot?.panel && shot.subject) this.openPanel(actorId(shot.subject),shot.panel,shot,true,Boolean(shot.under));
    } else if (shot) {
      const id = actorId(shot.subject);
      this.shot = {follow:shot.follow===true,lens:shot.lens,side:shot.side,tilt:shot.tilt};
      if (id) this.seatCamera(id);
      if (id && shot.second && shot.split) this.split([shot.subject+','+shot.second,shot.split]);
    }
    if (view.reenact) this.beginReplay(view.reenact,true,baseline.reenact.storyTime);
  }
  room(name) {
    this.revealMusicRows=0;
    this.offstageSpeaker=undefined;
    this.phonePeer=undefined;
    this.endReplay();
    this.closePanel(true,false);
    this.panelHidden.clear();
    if (this.mode === '日常') {
      this.emit('HideAllCharacters');
      this.cast.clear();
      if (this.dailyLens !== '复位') this.camera(['复位']);
    } else if (name!==this.scene) this.dayCast.clear();
    this.emit('HideActors',{ActorIds:['Stills','Stills-Middle','Tricks-Front']});
    this.caseStill=undefined;
    this.caseRows=0;
    this.scene = name;
    this.emit('ModifyBackgroundExtended',{AppearanceAndTransition:scenes[name]});
  }
  modeTo(name) {
    if (!stageModes.includes(name)) return this.reject('未知舞台模式');
    if (this.mode === name) return;
    this.revealMusicRows=0;
    this.clearCaseStill();
    this.endReplay();
    this.closePanel(true,false);
    this.panelHidden.clear();
    if (this.dailyLens !== '复位') this.camera(['复位']);
    if (name==='审判庭') {
      this.dayCast=this.cast;
      this.cast=new Map();
      this.emit('HideAllCharacters');
    } else this.cast=this.dayCast;
    if(name==='审判庭')this.emit('LoadPerspectiveStage',{FloorChapter:this.chapter});
    else this.emit('UnloadPerspectiveStage');
    if (name==='日常') this.emit('HideAllCharacters');
    this.mode = name;
    this.shot = {follow:true};
    this.lastSpeaker = undefined;
    for (const row of this.cast.values()) this.paintBase(row);
  }
  // A discovery is a cut-in. Native row counts cover a fixed script and
  // cannot measure the length of a generated exchange (6–25 lines).
  get revealingScene(){
    return /^(sighting|discovery)\d*$/u.test(this.caseStill?.key);
  }
  showCaseStill(marker,appearance,rows){
    this.modeTo('日常');
    this.pair('无');
    // A continued floor starts at the settled frame, never the reveal animation.
    const score=caseScoreFor(marker);
    const frames=score?.still===appearance ? score.shots : undefined;
    const last=frames && frames.findLast(([,type,p])=>type==='ModifyBackgroundExtended' && !p.SubId);
    const zoom=frames && frames.findLast(([,type,p])=>type==='AnimateActorExtended' && p.Scale && p.ActorIds.includes('Stills'));
    this.emit('ModifyBackgroundExtended',{Id:'Stills',AppearanceAndTransition:appearance,
      Scale:zoom ? [Number(zoom[2].Scale)] : last?.[2].Scale || [],ScenePosition:[50,50,2]});
    this.caseStill=marker;
    this.caseRows=rows ?? score?.rows ?? Infinity;
  }
  applyCaseScore(marker,state,commands,{showStill=true}={}){
    if(marker.confirmOnly)return;
    if(this.caseStill && pastCaseShot(this.caseStill,marker))this.clearCaseStill();
    const score=caseScoreFor(marker);
    if(!score)return;
    if(score.music || score.stop?.music)this.revealMusicRows=0;
    playCaseAudio(score,state,commands,this.emit);
    if(!score.still)return;
    this.clearCaseStill();
    if(!showStill || marker.suppressStill)return;
    this.modeTo('日常');
    this.pair('无');
    if(score.shots.length>1)this.emit('HidePrinter');
    this.caseStill={chapter:marker.chapter,key:marker.key};
    const reveal=this.revealingScene;
    for(const [,type,params] of score.shots)this.emit(type,reveal?{...params,FloorReveal:true}:params);
    this.caseRows=score.rows;
    // A portrait returning early must not let a mood tag interrupt the
    // discovery score for one sentence before the scripted broadcast.
    if(reveal && score.music)this.revealMusicRows=score.rows;
  }
  stepCaseScore(){
    if(this.revealMusicRows>0)this.revealMusicRows--;
    // A scene transition or the next case milestone can close the shot sooner.
    if(this.caseStill && (this.revealingScene || --this.caseRows<=0))this.clearCaseStill();
  }
  clearCaseStill(){
    if(!this.caseStill)return;
    const duration=caseScoreFor(this.caseStill)?.hide?.duration || 0;
    this.emit('HideActors',{ActorIds:['Stills','Stills-Middle'],Duration:duration});
    this.caseStill=undefined;
    this.caseRows=0;
  }
  // After a reveal some writers give the witnesses a silent reaction
  // before their first spoken line. Only stage a named, present witness.
  witnessReaction(text,prisoners,subjects){
    if(this.mode!=='日常' || this.caseStill || this.reenact || this.panels.length || this.cast.size>=2)return false;
    const line=text.trim().split(/[。！？!?]/u)[0];
    if(/如果|仿佛|好像|曾经|没有|并未|不曾|否认|回忆|想起|屏幕|直播|电话|画外|照片|录像|广播|梦中|远处/u.test(line))return false;
    const witness=[...actorNames].find(([,name])=>line.startsWith(name));
    if(!witness)return false;
    const [id,name]=witness;
    if(!prisoners?.[id]?.alive || subjects?.includes(id) || this.cast.has(id))return false;
    const action=line.slice(name.length);
    if(!/^(?:站在|靠在|双腿|两腿|扶住|捂住|瞪大|睁大|后退|踉跄|跌坐)/u.test(action))return false;
    const pale=/脸色白|脸色发白|面色惨白|脸色惨白/u.test(action);
    const face=pale || /发抖|腿一软|颤抖|跌坐/u.test(action) ? '害怕' :
      /睁得圆|睁大|瞪大|捂住.{0,2}嘴/u.test(action) ? '惊讶' : null;
    if(!face || !validFaceFor(id,face))return false;
    this.portrait(id,{表情:face,...(pale && {神态:'脸色发白'})});
    return true;
  }
  paintBase(row) {
    const pose = this.mode==='审判庭' ? {Scale:[.25]} : {ScenePosition:[row.x,row.y],Scale:[row.scale]};
    this.emit('ModifyCharacterExtended',{IdAndAppearance:row.appearance,ReplaceAppearance:true,...(row.detail && {NativeFace:row.detail.on}),...pose});
  }
  dailySlot(id,requested) {
    const others=[...this.cast].filter(([other])=>other!==id);
    if (requested===undefined) {
      // Authentic Manosaba ADV staging keeps 1 centered (50) or 2 balanced (30, 70) in foreground;
      // never auto-cram a 3rd standing character unless explicit positions are given.
      if (!others.length) return 50;
      if (others.length===1) {
        const [,otherRow]=others[0];
        if (Math.abs(otherRow.x-50)<=10) {
          otherRow.x=30;
          this.paintBase(otherRow);
          return 70;
        }
        return otherRow.x<50?70:30;
      }
      const victim=others.find(([other])=>other!==this.lastSpeaker) || others[0];
      const survivor=others.find(([other])=>other!==victim[0]);
      const target=victim[1].x>=40 && victim[1].x<=60 ? (survivor && survivor[1].x<50?70:30) : victim[1].x;
      this.emit('HideActors',{ActorIds:[victim[1].rendered]});
      this.cast.delete(victim[0]);
      this.panelHidden.delete(victim[0]);
      return target;
    }
    for (const [other,row] of others) {
      if (Math.abs(row.x-requested)>12) continue;
      this.emit('HideActors',{ActorIds:[row.rendered]});
      this.cast.delete(other);
      this.panelHidden.delete(other);
    }
    return requested;
  }
  portrait(id,options = {},position = {},restored) {
    const old = this.cast.get(id);
    const depth = this.mode==='日常' && named(depthPoses,options.远近);
    const priorLook = restored || old || (this.mode==='审判庭' ? this.dayCast.get(id) : undefined);
    const target=parseStandPosition(options.站位);
    const x=this.mode==='日常' && position.x===undefined && (!old || target!==undefined)
      ? this.dailySlot(id,target) : old?.x ?? 50;
    const row = {...look(id,options,priorLook),x,
      y:depth?.y ?? old?.y ?? 50,scale:depth?.scale ?? old?.scale ?? 1,...position};
    if (old && old.rendered!==row.rendered) this.emit('HideActors',{ActorIds:[old.rendered]});
    const wasHidden=this.panelHidden.delete(id);
    if (wasHidden || !old || row.appearance!==old.appearance || row.detail!==old.detail || row.x!==old.x || row.y!==old.y || row.scale!==old.scale) this.paintBase(row);
    this.cast.set(id,row);
    return row;
  }
  directActor(id,options) {
    const inset = this.panels.findLast(p=>p.id===id);
    if (inset) {
      const updated = look(id,options,inset);
      if (updated.rendered!==inset.rendered) this.emit('HideActors',{ActorIds:[inset.rendered+'-'+inset.sub]});
      const repaint=updated.appearance!==inset.appearance || updated.detail!==inset.detail;
      Object.assign(inset,{frame:undefined,cue:undefined,regular:undefined,detail:undefined,toneOverride:undefined,sourceHand:undefined},updated);
      if (repaint) {
        this.paintPanel(inset);
        this.bindPanel(inset);
      }
    }
    const row=inset || this.portrait(id,options);
    const hand=gestureFor(row.rendered,options.手势);
    if (options.手势 && !hand) this.reject('此形态没有该手势');
    else if (hand && hand!=='收势' && hand!==row.gesture) this.reject('优先保留脸部，省略未确认兼容的手势');
    if (options.表情 && row.face!==resolveFaceFor(row.rendered,options.表情)) this.reject('此形态未确认所需表情，保留当前脸部');
    if (options.神态 && row.reaction!==options.神态) this.reject('此形态未确认所需脸色，保留当前脸部');
    return row;
  }
  directVisible(kind,[name,label]) {
    const id=actorId(name);
    const visible=this.mode==='审判庭' || this.cast.has(id) || this.panels.some(p=>p.id===id);
    if (!id || !label || this.reenact || !visible) return this.reject(kind+'需要可见角色');
    this.directActor(id,{[kind]:label});
  }
  // A court split is a reaction shot. Retire its second camera before the
  // speaker's close-up, including when the split came from the saved parent.
  witnessShot(id) {
    const prior=this.shot;
    if(prior.second)this.emit('HidePerspectiveStageScreen',{Index:1,Reset:1});
    if(prior.second===id)this.witnessRight=true;
    else if(!prior.follow && prior.id===id && ['居左','居右'].includes(prior.side))
      this.witnessRight=prior.side==='居右';
    else if(this.previousWitness!==id)this.witnessRight=this.witnessRight===false;
    this.previousWitness=id;
    this.shot={follow:true,side:this.witnessRight?'居右':'居左',
      tilt:this.witnessRight?'左倾':'右倾',lens:'近景',testimony:true};
    this.seatCamera(id);
  }
  reactionShot(id) {
    if(this.mode!=='审判庭' || this.reenact || this.caseStill)return;
    if(this.shot.second)this.emit('HidePerspectiveStageScreen',{Index:1,Reset:1});
    this.shot={follow:true,lens:'中景',side:'居中',tilt:'水平'};
    this.seatCamera(id);
  }
  // A notice has a byline but no physical speaker. A private conversation
  // borrows one portrait until hang-up. Never dismiss a bystander on the call.
  narration(text,previous) {
    if(this.mode!=='日常' || this.reenact || this.caseStill)return;
    this.offstageSpeaker=undefined;
    const narration=text.replace(/[『「“"]对方正在输入[.…。]*[』」”"]/gu,'对方正在输入')
      .replace(/“[^”]*(?:”|$)|「[^」]*(?:」|$)|『[^』]*(?:』|$)|"[^"]*(?:"|$)/gu,'');
    for(const [i,s] of narration.trim().split(/[。！？；\n]/u).entries()){
      if(/未曾|还没|没有|并未|尚未|不曾|不要|别再|准备|打算|想要|正要|如果|假如|听说|记得|回忆|梦里|曾经|录像|回放/u.test(s))continue;
      if(/全体通知栏|全体通知.{0,12}(?:弹出|跳出|消息)|(?:广播|扩音器)[^，。]{0,24}(?:传来|传出|响起)|典狱长的声音.{0,10}(?:广播|扩音器)/u.test(s) ||
         /手机.{0,32}猫头鹰.{0,10}提示音|(?:屏幕|手机).{0,24}(?:弹窗|跳出|弹出).{0,32}(?:发件人|发送者).{0,24}(?:典狱长|猫头鹰)/u.test(s))
        this.offstageSpeaker='Warden';
      const throughDoor=/^([\u4e00-\u9fff]{2,6}?)隔着[^，。]{0,8}(?:门|墙|门板)传出.{0,12}(?:叫骂|声|嗓音)/u.exec(s);
      if(throughDoor)this.offstageSpeaker=actorId(throughDoor[1]);
      if(/(?:通话|电话|语音连接).{0,6}(?:切断|挂断|结束|中断)|(?:挂断|结束|切断)了?(?:这通|这次)?(?:电话|通话|语音通话)|退出了?聊天界面/u.test(s) ||
         /听筒.{0,12}(?:传来|传出|响起).{0,8}挂断的?(?:提示音|忙音)|通话界面.{0,6}(?:跳回|退回|切回).{0,8}(?:联络|联系人|聊天)列表/u.test(s)){
        if(this.phonePeer)this.dismiss(this.phonePeer);
        this.phonePeer=undefined;
      }else if(/对方正在输入|按下(?:了)?接听键|滑过接听键|接通了?(?:电话|语音)|听筒那头|电话那头|听筒.{0,22}(?<!未)(?<!没)接通/u.test(s))
        this.phonePeer??=null;
      const left=/^(?:随后|接着|只见|他目送)?([\u4e00-\u9fff]{2,6}?)(?:转身|独自|径直|扑扇着翅膀|拍打着翅膀|已经|从(?:门口|窗口|通风口)|[，,]){0,3}(?:走远了|离开了|走出了|跑出了|飞走了|飞出了|飞了出去|消失在)/u.exec(s.trim());
      // Resolve 她 only in the first sentence of a direct continuation.
      const follows=i===0 && previous?.speaker && !previous.player && previous.background===this.scene &&
        /^她(?!们)(?!.*(?:看着|目送|望着|看见|听见|送走))[^。！？]{0,36}(?:推开[^，。]{0,8}门|转身|独自|挥了挥手)[^。！？]{0,14}(?:走远了|走出了|跑远了|离开了|消失在|飞走了)/u.test(s);
      const id=follows?actorId(previous.speaker):left && actorId(left[1]);
      if(id)this.dismiss(id);
    }
  }
  dismiss(id) {
    for(const p of this.panels.filter(p=>p.id===id))this.removePanel(p,false);
    const row=this.cast.get(id);
    if(row)this.emit('HideActors',{ActorIds:[row.rendered]});
    this.cast.delete(id);
    this.panelHidden.delete(id);
    if(this.phonePeer===id)this.phonePeer=undefined;
  }
  speak(id,options,testimony=false) {
    if (this.reenact || this.caseStill || options.画外) return;
    if(this.mode==='日常'){
      if(this.offstageSpeaker===id)return;
      this.offstageSpeaker=undefined;
      if(this.phonePeer===null)this.phonePeer=this.cast.has(id)?undefined:id;
    }
    if (this.mode==='日常' && this.panels.length && !this.panels.some(p=>p.id===id)) {
      this.closePanel();
    }
    const row=this.directActor(id,options);
    this.lastSpeaker=id;
    if (options.微动作) {
      const command = named(motions,options.微动作);
      if (this.mode==='日常' && command) this.emit(command,{ActorIds:[row.sub ? row.rendered+'-'+row.sub : row.rendered]});
      else this.reject(this.mode==='日常'?'未知微动作':'庭内席位不执行平面微动作');
    }
    if (this.mode === '审判庭') {
      if (options.站位) this.reject('庭内角色沿用席位');
      if(testimony)return this.witnessShot(id);
      if(this.shot.testimony)this.shot={follow:true};
      if (this.shot.follow) {
        const lens = named({近:'近景',中:'中景',远:'全景'},options.远近);
        if (lens) this.shot.lens = lens;
        if (id!==this.shot.id || lens || this.shot.rendered!==row.rendered) this.seatCamera(id);
      } else if (this.shot.id===id && this.shot.rendered!==row.rendered && !this.shot.second) this.seatCamera(id);
    }
  }
  walk([name,action,targetName]) {
    const id=actorId(name), target=this.cast.get(actorId(targetName));
    if (this.mode!=='日常' || !id || !walks.includes(action)) return this.reject('无效日常走位');
    if (action==='走近' && (!target || id===actorId(targetName))) return this.reject('走近需要另一名在场角色');
    const entering=action==='从左入场' || action==='从右入场', leaving=action==='向左退场' || action==='向右退场';
    if (leaving && !this.cast.has(id)) return this.reject('退场角色不在场');
    if (!leaving && this.panelHidden.has(id)) {
      for (const p of this.panels.filter(p=>p.id===id)) this.removePanel(p);
    }
    const left=action.includes('左');
    const row=entering ? this.portrait(id,{}, {x:left?-25:125}) : this.cast.get(id) || this.portrait(id);
    let pose;
    if (entering) {
      const landing=left?30:70;
      const occupied=[...this.cast].some(([other,p])=>other!==id && Math.abs(p.x-landing)<5);
      pose={x:occupied?this.dailySlot(id):landing};
    }
    else if (leaving) pose={x:left?-25:125};
    else if (action==='走近') {
      const side = row.x<target.x || (row.x===target.x && target.x>=50) ? -1 : 1;
      pose={x:Math.min(92,Math.max(8,target.x+side*18))};
    } else pose=action==='靠近'?depthPoses.近:action==='再靠近'?{y:30,scale:1.4}:depthPoses.中;
    this.emit('AnimateActorExtended',{ActorIds:[row.rendered],...(pose.x!=null && {ScenePositionX:pose.x}),
      ...(pose.y!=null && {ScenePositionY:pose.y,Scale:pose.scale}),Duration:.5,EasingTypeName:'EaseOutQuad',Wait:true});
    Object.assign(row,pose);
    if (leaving)this.dismiss(id);
  }
  panelSide(layout) {
    return layout==='横切入' ? '横' : layout?.startsWith('左') ? '左' : layout?.startsWith('右') ? '右' : '';
  }
  openPanel(id,layout,saved,restoring=false,stack=false) {
    if (!layout || layout==='自动') {
      const same=this.cast.get(id);
      let balance=0;
      for (const [other,p] of this.cast) if (other!==id) balance+=Math.sign(p.x-50);
      layout=same && same.x!==50 ? (same.x<50?'左切入':'右切入') : balance<0?'右切入':'左切入';
      const existing=stack ? this.panels.at(-1)?.layout : undefined;
      if (existing?.startsWith('左')) layout='右切入';
      if (existing?.startsWith('右')) layout='左切入';
    }
    if (this.mode!=='日常' || !id || !panels.includes(layout)) return this.reject('无效日常分镜');
    // Never stack a second panel for the same actor or on the exact same screen half (e.g. 右斜切 over 右斜切).
    if (!stack || (this.panels.length===1 && (this.panels[0].id===id || this.panelSide(this.panels[0].layout)===this.panelSide(layout)))) {
      this.closePanel(true,true,id);
    }
    if (this.panels.length>=2) return this.reject('已有两层日常分镜，请先收镜');
    const lower=this.panels[0];
    if (lower?.sub==='ForeFront') {
      // A lower actor previously left alone. Normalize the surviving window before stacking again.
      this.removePanel(lower,false);
      this.openPanel(lower.id,lower.layout,lower,true);
    }
    // Hide any base-stage duplicate of the same character so she never renders twice side-by-side.
    if (this.cast.has(id) && !this.panelHidden.has(id)) {
      this.emit('HideActors',{ActorIds:[this.cast.get(id).rendered]});
      this.panelHidden.add(id);
    }
    const sub=this.panels.length?'ForeFront':'Front', strip=layout==='横切入', slant=layout.endsWith('斜切'), right=layout.startsWith('右');
    const x=right?80:20;
    const frame=panelFraming[id] || {strip:28,slant:38,side:34};
    const p={id,layout,sub,...look(id,{},restoring?saved:this.cast.get(id)),x:slant?(right?75:25):strip?(restoring?35:40):x,
      y:slant?frame.slant:strip?frame.strip:(restoring?frame.side:frame.side+8),scale:slant?1.15:strip?1.5:1.2};
    this.panels.push(p);
    this.emit('SpawnExtended',{Path:'MaskingRectangle',SubId:sub,
      Params:[slant?'200':strip?'1000':'40',strip?'30':'200','true',slant?'0.5':'0.3',slant?'#000000cc':'#000000'],
      ScenePosition:[slant?(right?107:-7):x,strip?60:50],...(slant && {Rotation:[0,0,right?10:-10]})});
    this.emit('ModifyBackgroundExtended',{SubId:sub,AppearanceAndTransition:scenes[this.scene],Scale:[strip?1.75:1.5],
      ScenePosition:slant?[right?90:10,80]:[strip?(restoring?25:28):right?40:60,strip?36:(restoring?40:44)]});
    this.emit('SpawnBlur',{ActorId:'MainBackground-'+sub,Intensity:slant?0:1});
    this.paintPanel(p);
    this.bindPanel(p);
    if (restoring || slant) return;
    const axis=strip?'ScenePositionX':'ScenePositionY', duration=strip ? .4 : .5;
    this.emit('AnimateActorExtended',{ActorIds:['MainBackground-'+sub],[axis]:strip?25:40,Duration:duration,EasingTypeName:'EaseOutQuad'});
    this.emit('AnimateActorExtended',{ActorIds:[p.rendered+'-'+sub],[axis]:strip?35:frame.side,Duration:duration,EasingTypeName:'EaseOutQuad'});
    if (strip) p.x=35; else p.y=frame.side;
  }
  paintPanel(p) {
    this.emit('ModifyCharacterExtended',{IdAndAppearance:p.appearance,ReplaceAppearance:true,...(p.detail && {NativeFace:p.detail.on}),
      SubId:p.sub,ScenePosition:[p.x,p.y],Scale:[p.scale]});
  }
  bindPanel(p) {
    this.emit('ChangeActorMaskability',{ActorIds:['MainBackground-'+p.sub,p.rendered+'-'+p.sub],Enable:true});
  }
  removePanel(p,restoreBase=true,skipRestoreId=null) {
    this.emit('HideActors',{ActorIds:[p.rendered+'-'+p.sub,'MainBackground-'+p.sub]});
    this.emit('DestroySpawnedExtended',{Path:'MaskingRectangle',SubId:p.sub});
    this.panels.splice(this.panels.indexOf(p),1);
    if (this.panelHidden.has(p.id) && !this.panels.some(other=>other.id===p.id)) {
      if (p.id===skipRestoreId) return;
      this.panelHidden.delete(p.id);
      if (restoreBase && this.mode==='日常' && this.cast.has(p.id)) {
        this.emit('ShowActors',{ActorIds:[this.cast.get(p.id).rendered]});
      }
    }
  }
  closePanel(all=true,restoreBase=true,skipRestoreId=null) {
    for (const p of this.panels.slice(all?0:-1).reverse()) this.removePanel(p,restoreBase,skipRestoreId);
  }
  solo(name){
    if(this.mode!=='日常')return this.reject('庭内角色沿用席位');
    const id=actorId(name);
    if(!id)return this.reject('单人需要有效角色名');
    if(this.panels.length)this.closePanel(true,false);
    for(const [other,row] of [...this.cast])if(other!==id){
      this.emit('HideActors',{ActorIds:[row.rendered]});this.cast.delete(other);this.panelHidden.delete(other);
    }
    this.portrait(id,{},{x:50,y:50,scale:1});
  }
  pair(names){
    if(this.mode==='日常' && names==='无'){
      this.closePanel(true,false);this.panelHidden.clear();this.emit('HideAllCharacters');this.cast.clear();return;
    }
    const pair=parseActorPair(names);
    if(this.mode!=='日常'||!pair)return this.reject('日常同框需要依次给出左右两人');
    const [left,right]=pair;
    this.closePanel(true,false);
    for(const [id,row] of this.cast)if(id!==left && id!==right){
      this.emit('HideActors',{ActorIds:[row.rendered]});this.cast.delete(id);this.panelHidden.delete(id);
    }
    this.portrait(left,{},{x:30,y:50,scale:1});
    this.portrait(right,{},{x:70,y:50,scale:1});
  }
  beginReplay(state,restoring=false,storyTime) {
    this.reenact={...state};
    this.emit('HidePerspectiveStageScreen',{Index:0});
    if (this.shot.second) this.emit('HidePerspectiveStageScreen',{Index:1,Reset:1});
    this.emit('ModifyTextPrinter',{IdAndAppearance:'Normal.Simple'});
    this.emit('ModifyBackgroundExtended',{SubId:'ReplayBackdrop',AppearanceAndTransition:'SolidColor',TintColor:'#000000'});
    if (state.black && this.replayBridge()) this.replayOverlay('#000000ff',0);
    if (!state.black) this.showReplay(restoring,storyTime);
  }
  showReplay(restoring=false,storyTime) {
    const {chapter,shot}=this.reenact;
    this.emit('SpawnExtended',{Path:replayAsset(chapter,shot),Wait:false,...(restoring && {ResumeStory:true,
      ...(Number.isFinite(storyTime) && storyTime>=0 && storyTime<=86400 && {StoryTime:storyTime})})});
    if (!restoring) this.emit('Wait',{WaitMode:1.5});
  }
  replayBridge() {
    const r=this.reenact;
    return replayBridges[r.chapter]?.[r.shot];
  }
  replayOverlay(color,duration,appearance='SolidColor.Custom') {
    this.emit('ModifyBackgroundExtended',{SubId:'Overlay',TintColor:color,Duration:duration,AppearanceAndTransition:appearance});
  }
  hideReplay(final) {
    const r=this.reenact;
    if (r.black) return;
    this.emit('DestroySpawnedExtended',{Path:replayAsset(r.chapter,r.shot),Wait:false});
    const bridge=!final && this.replayBridge();
    if (bridge) {
      this.replayOverlay('#00000000',0);
      this.replayOverlay('#000000ff',1);
    }
    this.emit('Wait',{WaitMode:final ? 0.5 : 1.5});
    if (bridge==='闪白' || bridge==='闪红') {
      const white=bridge==='闪白';
      if (white) this.emit('PlaySfxModified',{SfxPath:'Sfx_38'});
      this.replayOverlay(white?'#FFFFFFFF':'#FF0000FF',0);
      this.replayOverlay('#000000ff',0.5);
      if (!white) this.emit('PlaySfxModified',{SfxPath:'Sfx_12'});
      this.emit('Wait',{WaitMode:white?0.5:1});
      if (white) this.emit('Wait',{WaitMode:2});
    }
    // The source advances after its script wait, while the nominal two-second close is still running.
    this.emit('DestroySpawnedExtended',{Path:replayAsset(r.chapter,r.shot),ReleasePicture:true,Wait:true});
    r.black=true;
  }
  endReplay(returnToSeats=true) {
    if (!this.reenact) return;
    this.hideReplay(true);
    this.emit('HideActors',{ActorIds:['MainBackground-ReplayBackdrop','MainBackground-Overlay']});
    this.emit('ModifyTextPrinter',{IdAndAppearance:'Normal.Default'});
    if(returnToSeats){
      this.emit('ShowPerspectiveStageScreen',{Index:0});
      if (this.shot.second) this.emit('ShowPerspectiveStageScreen',{Index:1});
    }
    this.reenact=null;
  }
  replay([name,action]) {
    if (this.mode!=='审判庭') return this.reject('案情再演仅用于审判庭');
    const r=this.reenact;
    if (action==='开场' && replayAsset(name,1)) {
      if (r) return this.reject('已有案情再演，请先收镜');
      this.beginReplay({chapter:name,shot:1});
    } else if (r && !action && name==='谢幕'){
      if(replayAsset(r.chapter,r.shot+1))return this.reject('最后一镜结束后才能谢幕');
      this.endReplay(false);
      this.dayCast.clear();
      this.modeTo('日常');
      this.room('审判庭');
    } else if (r && !action && name==='收镜') this.endReplay();
    else if (r && !action && name==='留黑') this.hideReplay(false);
    else if (r && !action && name==='下一镜' && replayAsset(r.chapter,r.shot+1)) {
      this.hideReplay(false);
      if (this.replayBridge()) {
        this.replayOverlay('#000000',1.2,'Transparent.Custom');
        this.emit('Wait',{WaitMode:0.6});
      }
      r.shot++;delete r.black;
      this.showReplay();
    } else this.reject('无效案情镜次，请核对案件或收镜');
  }
  seatCamera(id) {
    const row=this.cast.get(id) || this.portrait(id);
    const s=this.shot;
    this.emit('GosubToModifyPerspectiveStageCamera',{Index:0,LookCharacterId:row.rendered,
      Composition:courtSide[s.side || '居中'],RollDirection:courtRoll[s.tilt || '水平'],ZoomLevel:courtZoom[s.lens || '复位']});
    s.id=id;s.rendered=row.rendered;
  }
  camera([name,lens,side,tilt],restoring=false) {
    if (this.mode==='日常') {
      const zoom = named(lenses,name);
      if (zoom===undefined) return this.reject('未知日常镜头');
      this.emit('ModifyCamera',{Zoom:zoom,Offset:[0,0],Duration:restoring?0:.22});this.dailyLens=name;
      return;
    }
    if (name==='跟随发言') { this.unsplit(); return; }
    const target=actorId(name);
    if ((!target&&!framings.includes(name)) || (lens&&!framings.includes(lens)) ||
      (side&&!compositions.includes(side)) || (tilt&&!tilts.includes(tilt))) return this.reject('未知庭审镜头');
    const prior=this.shot, id=target || prior.id;
    if (prior.second) this.emit('HidePerspectiveStageScreen',{Index:1,Reset:1});
    this.shot={follow:!target && prior.follow,lens:target?(lens||'复位'):name,side:side||'居中',tilt:tilt||'水平'};
    if (id) this.seatCamera(id);
  }
  unsplit() {
    const id=this.lastSpeaker || this.shot.id;
    if (this.shot.second) this.emit('HidePerspectiveStageScreen',{Index:1,Reset:1});
    this.shot={follow:true};
    if (id) this.seatCamera(id);
  }
  split([name,style='平切']) {
    if (this.mode!=='审判庭') return this.reject('分屏只用于审判庭');
    if (name==='无') { this.unsplit(); return; }
    const pair=parseActorPair(name);
    if (!pair || !splitStyles.includes(style)) return this.reject('无效分屏');
    this.shot={follow:false,side:'居左',second:pair[1],split:style};
    this.seatCamera(pair[0]);
    const other=this.portrait(pair[1]);
    this.emit('GosubToSplitPerspectiveStageScreens',{Index:1,LookCharacterId:other.rendered,Composition:'Right',
      RollDirection:{平切:'Center',斜切:'Left',压入:'Over'}[style]});
    if (style==='平切') this.emit('SplitPerspectiveStageScreen',{Index:1,ScenePositionX:50,Roll:0,SplitDirection:'Right'});
  }
  objection([name,variant='1']) {
    const id=actorId(name), kind=id==='Hiro' && this.cast.get(id)?.witch?'CreatureHiro':named(objections,id||name);
    if (this.mode!=='审判庭' || !kind || !['1','2','3'].includes(variant)) return this.reject('无效异议');
    const voice=objectionVoices[kind]?.[variant];
    this.emit('HidePrinter');
    this.emit('GosubToObjectionCutIn',{CutInKind:kind,Index:Number(variant),
      ...(voice && {VoicePath:voice,Volume:1})});
  }
  openCourt([arg='巡席'],speaker) {
    const caseName=trialCaseName(arg);
    const targetChapter=caseName ? trialCases[caseName].dir : courtChapter(arg);
    if (arg && arg!=='巡席' && !targetChapter) return this.reject('未知开庭章节');
    const changedChapter=Boolean(targetChapter && targetChapter!==this.chapter);
    if (targetChapter) this.chapter=targetChapter;
    if (this.mode!=='审判庭') this.modeTo('审判庭');
    else if (changedChapter) this.emit('LoadPerspectiveStage',{FloorChapter:this.chapter});
    this.emit('HidePrinter');
    // Load the seats at the starting angle before the timed sweep begins.
    const second=this.chapter==='Act01_Chapter02';
    this.emit('ShowPerspectiveStageScreen',{Index:1,Duration:0});
    this.emit('ModifyPerspectiveStageCamera',{Index:1,Height:3,Distance:4,Rotation:[-2,second?19.38:35,-2],Duration:0,Wait:true});
    this.emit('ModifyPerspectiveStageCamera',{Index:1,Height:second?4:3.2,Distance:4,Rotation:[-2,second?132.92:95,-2],Duration:second?3.2:2.4,EaseName:'InOutSine',Wait:true});
    this.shot={follow:true};
    if(speaker)this.seatCamera(speaker);
    this.emit('HidePerspectiveStageScreen',{Index:1,Duration:0.35,Reset:1,Wait:true});
    return caseName;
  }
  debateBanner([action]) {
    if (this.mode!=='审判庭' || this.reenact || !debateActions.includes(action)) return this.reject('审问标题仅用于审判庭（开始/结束）');
    const path=action==='开始'?'BeginDebateText':'EndDebateText';
    this.emit('HidePrinter');
    this.emit('SpawnExtended',{Path:path,Wait:true});
    this.emit('DestroySpawnedExtended',{Path:path});
  }
  shake([level='中']) {
    if (!shakeLevels.includes(level)) return this.reject('震屏强度仅可选轻、中、重');
    if (this.mode==='审判庭') {
      const cfg={轻:{f:[0.18,0.12,0],d:0.3,q:8},中:{f:[0.42,0.28,0],d:0.45,q:12},重:{f:[0.8,0.55,0],d:0.65,q:16}}[level];
      this.emit('ShakePerspectiveStageCamera',{Index:0,Force:cfg.f,Duration:cfg.d,Frequency:cfg.q,DampingRatio:1,Randomly:true});
      if (this.shot.second) this.emit('ShakePerspectiveStageCamera',{Index:1,Force:cfg.f,Duration:cfg.d,Frequency:cfg.q,DampingRatio:1,Randomly:true});
      return;
    }
    const amp={轻:0.15,中:0.32,重:0.6}[level], count={轻:2,中:4,重:6}[level];
    this.emit('SpawnShake',{ActorId:'Camera',ShakeCount:count,ShakeAmplitude:amp,ShakeDuration:0.08,ShakeHorizontally:true,ShakeVertically:true});
  }
  courtFire([toggle]) {
    if (this.mode!=='审判庭' || !['开','关'].includes(toggle)) return this.reject('火焰仅用于审判庭（开/关）');
    this.emit('ChangeCourtFireFxActivity',{Enable:toggle==='开'});
  }
  transition([kind]) {
    if (!transitionEffects.includes(kind)) return this.reject('未知过场效果（黑场/闪白/闪红/恢复）');
    if (kind==='恢复') { this.emit('HideActors',{ActorIds:['MainBackground-Overlay'],Duration:0.35}); return; }
    if (kind==='黑场') {
      this.emit('ModifyBackgroundExtended',{SubId:'Overlay',AppearanceAndTransition:'SolidColor',TintColor:'#000000',Duration:0.35,Wait:true});
      return;
    }
    const color=kind==='闪白'?'#ffffff':'#cc1422';
    this.emit('ModifyBackgroundExtended',{SubId:'Overlay',AppearanceAndTransition:'SolidColor',TintColor:color,Duration:0.08,Wait:true});
    this.emit('HideActors',{ActorIds:['MainBackground-Overlay'],Duration:0.35});
  }
  printerStyle([style]) {
    if (!printerStyles.includes(style)) return this.reject('对话样式仅可选默认、简约、直播');
    const mapped={默认:'Normal.Default',简约:'Normal.Simple',直播:'Normal.Stream'}[style];
    this.emit('ModifyTextPrinter',{IdAndAppearance:mapped});
  }
  context() {
    const placements=placementsOf(this.cast);
    const cast=placements.map(p=>p.name), s=this.shot;
    let shot;
    if (this.mode==='审判庭') shot={follow:s.follow,subject:actorNames.get(s.id),second:actorNames.get(s.second),split:s.split,lens:s.lens,side:s.side,tilt:s.tilt};
    else if (this.panels.length || this.dailyLens!=='复位') {
      shot={lens:this.dailyLens};
      let under;
      for (const p of this.panels) {
        const name=actorNames.get(p.id);
        const details={subject:name,panel:p.layout,...visibleLook(p)};
        shot={lens:this.dailyLens,...details,...(under && {under})};
        under=details;
        if (!cast.includes(name)) cast.push(name);
      }
    }
    return {stageMode:this.mode,courtChapter:this.chapter,background:this.mode==='审判庭'?'审判庭':this.scene,
      ...(this.mode==='审判庭' && {dayScene:this.scene,dayPlacements:placementsOf(this.dayCast)}),cast,placements,...(shot && {shot}),
      ...(this.reenact && {reenact:{...this.reenact}})};
  }
}
