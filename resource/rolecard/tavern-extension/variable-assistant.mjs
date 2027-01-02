// An optional second task on the configured deputy connection. Neither raw
// MVU dumps nor connection credentials belong in its planning/repair prompt.
import {reviewMessages,parseReview,reviewMarker} from './manosaba-variable-review.js';
import {deputyRequest} from './director-arrange.mjs';
import {baipoRecord,plain,writableScene,publishVariables} from './baipo-variables.mjs';

const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const mismatch='已切换聊天、回复版本或读点。请回到当前楼重新核对。';

export async function checkVariables(host,profile,text,baseline,signal,name,repair){
  if(!profile)return;
  const messages=reviewMessages(baseline,text,name,repair);
  if(!messages)return;
  signal.throwIfAborted();
  const result=await deputyRequest(host,profile,signal)(messages,4096);
  signal.throwIfAborted();
  const checked=parseReview(result?.content,baseline,text,name);
  if(!checked)throw Error('副 API 没有交回可核对的段号和判断。');
  return checked;
}

export function mirrorReport(view,vars){
  if(!writableScene(vars))throw Error('此楼的变量格式不兼容，已保留原数据。');
  const record=baipoRecord({nodeId:view.nodeId,caseBeat:view.caseBeat,...view.stat_data.manosaba},view);
  const projected=publishVariables(vars,record);
  const changes=[],details=[];
  const display=x=>x==null||x===''?'空白':typeof x==='boolean'?(x?'是':'否'):
    ['number','string'].includes(typeof x)?String(x).replace(/[\n\r\t]/gu,' ').slice(0,48):'旧格式';
  for(const [scope,label] of [['stat_data','楼层'],['display_data','显示副本'],['schema','字段定义']]){
    if(scope!=='stat_data'&&!vars[scope])continue;
    if(scope==='schema'){
      if(!same(vars.schema,projected.schema))changes.push('字段定义');
      continue;
    }
    if(!writableScene({stat_data:vars[scope]}))throw Error('显示副本格式不兼容，保留原值。');
    const old=vars[scope]?.魔裁百破;
    for(const group of Object.keys(record)){
      if(same(old?.[group],record[group]))continue;
      if(group==='行程'&&plain(old?.行程)){
        for(const field of new Set([...Object.keys(record.行程),...Object.keys(old.行程)])){
          if(same(record.行程[field],old.行程[field]))continue;
          const known=Object.hasOwn(record.行程,field),name=label+' · 行程 · '+(known?field:'旧字段');
          changes.push(name);
          if(known&&!plain(record.行程[field]))details.push(name+'　'+display(old.行程[field])+' → '+display(record.行程[field]));
        }
      }else{
        changes.push(label+' · '+group);
        if(group==='案卷'&&plain(old?.案卷))for(const key of ['已阻止案件','可以开庭','开庭中','质证中']){
          if(!same(old.案卷[key],record.案卷[key]))
            details.push(label+' · '+key+'　'+display(old.案卷[key])+' → '+display(record.案卷[key]));
        }
      }
    }
  }
  if(!changes.length&&!same(projected,vars))changes.push('旧版镜像');
  const {天数,时段,行动点,进度,地点}=record.行程;
  return {changes,details,position:[天数&&'第'+天数+'天',时段,进度,地点,行动点!=null?'行动点 '+行动点:''].filter(Boolean).join(' · ')};
}

// Repair the current take only. A mechanical mirror refresh always comes from
// the stage. A different story outcome forks a sibling before touching the chat.
export function variableDesk({getContext,currentRoom,stageWindow,selected,sameRoom,director,idle,request,uuid,show,syncVisible,remember,render}){
  let pending,checking,mirror;
  function snapshot(scope,id){
    const host=getContext(),stage=stageWindow(),chat=host.chat;
    const index=chat.findLastIndex((m,i)=>m?.extra?.manosabaReplyNode?.nodeId===id&&selected(i,scope,chat)?.confirmed);
    const msg=chat[index],receipt=selected(index,scope,chat);
    if(!sameRoom(scope,currentRoom())||!receipt?.ai||receipt.nodeId!==id||!stage||!idle())throw Error(mismatch);
    const version=msg.swipe_id??0,view=stage.getManosabaPublicContext({fromProgress:true});
    if(view.nodeId!==id||!Number.isSafeInteger(view.caseBeat)||view.caseBeat<0||!view.stat_data?.manosaba||
      !Number.isInteger(version)||version<0||(msg.swipes?.length&&msg.swipes[version]!==msg.mes)||
      msg.variables!==undefined&&!Array.isArray(msg.variables))throw Error(mismatch);
    const vars=globalThis.TavernHelper?.getVariables?.({type:'message',message_id:index})??msg.variables?.[version]??{};
    if(vars?.then)vars.catch?.(()=>{});
    if(!plain(vars)||vars.then)throw Error('当前酒馆不支持同步读取这一楼的变量。');
    const report=mirrorReport(view,vars);
    const latest=index===chat.length-1&&stage.getManosabaVariablePreview?.(id,msg.mes);
    const stamp=JSON.stringify([vars.stat_data?.魔裁百破,vars.display_data?.魔裁百破,vars.schema?.properties?.魔裁百破]);
    return {host,stage,chat,index,msg,receipt,version,id,scope,beat:view.caseBeat,text:msg.mes,report,
      stamp,source:latest||undefined};
  }
  function recheck(old){
    const now=snapshot(old.scope,old.id);
    if(now.chat!==old.chat||now.msg!==old.msg||now.index!==old.index||now.stage!==old.stage||
      now.version!==old.version||now.beat!==old.beat||now.text!==old.text||now.receipt.replyKey!==old.receipt.replyKey)
      throw Error(mismatch);
    return now;
  }
  function cancel(){
    pending=undefined;mirror=undefined;
    checking?.abort();checking=undefined;
  }
  function inspect(scope,id){
    const start=snapshot(scope,id),{host,report,source,beat}=start;
    mirror=report.changes.length?{start,token:uuid()}:undefined;
    return {...report,beat,mirrorToken:mirror?.token,enabled:host.chatMetadata?.manosabaVariableReview===true,canJudge:!!source};
  }
  async function enable(scope,id,on){
    const {host}=snapshot(scope,id);
    if(typeof on!=='boolean'||!host.chatMetadata||typeof host.saveMetadata!=='function')throw Error('当前聊天不支持保存设置。');
    const meta=host.chatMetadata,old=meta.manosabaVariableReview;
    meta.manosabaVariableReview=on;
    try{if(await host.saveMetadata()===false)throw Error()}
    catch{
      if(old===undefined)delete meta.manosabaVariableReview;else meta.manosabaVariableReview=old;
      throw Error('设置未保存。');
    }
    return inspect(scope,id);
  }
  async function audit(scope,id){
    pending=undefined;
    checking?.abort();
    const start=snapshot(scope,id),controller=checking=new AbortController();
    const signal=AbortSignal.any([controller.signal,AbortSignal.timeout(90000)]);
    const profile=await director.profile();
    if(!profile)throw Error('请先在副 API 设置中启用连接。本地对齐无需连接。');
    const {source,report}=recheck(start);
    signal.throwIfAborted();
    if(!source){
      if(!report.changes.length)return {why:'本楼与舞台一致，无需修复。'};
      // A fixed scene or an older reply can be compared without exporting its text.
      const messages=[
        {role:'system',content:reviewMarker+'\n帮玩家核对楼层显示。舞台是已读进度，表中只列出不同的栏位。请用一句话说明哪些栏位需要按舞台对齐。只返回 {"why":"说明"}。别猜剧情，不写补丁。'},
        {role:'user',content:JSON.stringify({已读位置:report.position,不同栏位:report.changes})}
      ];
      const value=await deputyRequest(start.host,profile,signal)(messages,1024);
      signal.throwIfAborted();recheck(start);
      let why;
      try{why=JSON.parse(value?.content).why}catch{ /* local repair remains available */ }
      if(typeof why!=='string'||!why.trim()||why.length>240||/[<>\n\r]/u.test(why))throw Error('未收到可读的核对说明。');
      return {why};
    }
    const {opening,before,name}=source;
    const result=await director.review(profile,start.text,opening,signal,name,before);
    signal.throwIfAborted();
    const current=recheck(start);
    const preview=current.source&&current.stage.getManosabaVariablePreview(id,start.text,result?.receipt);
    if(!result||!preview?.after||!same(before,preview.before))throw Error(mismatch);
    const diff=Object.keys(before).filter(k=>!same(before[k],preview.after[k]))
      .map(k=>k+'　'+before[k]+' → '+preview.after[k]);
    if(diff.length)pending={start,token:uuid(),proof:result.receipt,before,after:preview.after};
    // Never repeat a private case condition (or a name from it) to the player.
    // Show the actual text that led to this proposal, not the model's gloss.
    const {decision,evidence,quotes}=result.receipt;
    const why=decision==='occurred'?'案发和开庭仍需舞台核实。':diff.length?'按本楼正文复算，建议调整下列记录。':'本楼复算完成。';
    return {why,diff,token:pending?.token,lines:evidence,
      excerpts:quotes.map((q,i)=>'第 '+evidence[i]+' 段　'+(q.length>100?q.slice(0,100)+'…':q))};
  }
  async function align(scope,id,token){
    const old=mirror?.start;
    if(!old||mirror.token!==token||old.id!==id||!sameRoom(old.scope,scope))throw Error(mismatch);
    if(await old.stage.getManosabaConfirmedNode()!==id||mirror?.token!==token||recheck(old).stamp!==old.stamp)
      throw Error(mismatch);
    pending=undefined;
    const status=await syncVisible(scope,()=>{try{return !!recheck(old)}catch{return false}});
    const now=recheck(old);
    if(status==='retry'||now.report.changes.length)throw Error('变量没有全部对齐，请重试。');
    return inspect(scope,id);
  }
  async function apply(scope,id,token){
    const plan=pending;
    if(!plan||plan.token!==token||plan.start.id!==id||!sameRoom(plan.start.scope,scope))throw Error(mismatch);
    pending=undefined;
    const {start,proof}=plan;
    const {host,msg,chat,index,version,stage,receipt:old}=recheck(start);
    const verify=()=>{
      const current=recheck(start);
      if(!current.source||current.stamp!==start.stamp)throw Error(mismatch);
      const preview=stage.getManosabaVariablePreview(id,start.text,proof);
      if(!same(preview?.before,plan.before)||!same(preview?.after,plan.after))throw Error(mismatch);
    };
    if(await stage.getManosabaConfirmedNode()!==id)throw Error(mismatch);
    verify();
    const requestId=uuid(),replyKey=uuid();
    const pin=await request('prepare',scope,{nodeId:id,parentReplyKey:old.replyKey,requestId,reviewVersion:1});
    if(pin?.headId!==id)throw Error(mismatch);
    if(pin.reviewVersion!==1)throw Error('服务端尚不支持另存修复版，已保留原版。');
    verify();
    const committed=await request('commit',scope,{requestId,replyKey,text:start.text,repairOf:old.replyKey,
      variableReview:proof,expectedNodeId:id,activate:false});
    if(committed?.node?.id!==replyKey||committed.replyKey!==replyKey||committed.active)throw Error(mismatch);
    verify();
    const receipt={...old,requestId,replyKey,nodeId:replyKey,expected:id,confirmed:true};
    if(committed.effectiveHistory!==undefined)receipt.effectiveHistory=committed.effectiveHistory;
    else delete receipt.effectiveHistory;
    const keep=['swipes','swipe_info','swipe_id','extra','variables'];
    const backup=keep.map(k=>[k,Object.hasOwn(msg,k),msg[k]]);
    const swipes=msg.swipes?.length?msg.swipes.slice():[msg.mes];
    const infos=msg.swipe_info?.length?msg.swipe_info.slice():[{send_date:msg.send_date,gen_started:msg.gen_started,gen_finished:msg.gen_finished,extra:msg.extra}];
    if(swipes.length!==infos.length||!infos[version]||swipes[version]!==msg.mes||
       !Number.isFinite(new Date(msg.gen_started).getTime())||typeof host.saveChat!=='function')throw Error('此楼版本记录不完整，原版已保留。');
    infos[version]={...infos[version],gen_started:msg.gen_started,extra:structuredClone(msg.extra)};
    const changed={...msg.extra,manosabaReplyNode:receipt};
    const newVersion=swipes.length;
    msg.swipes=[...swipes,msg.mes];
    msg.swipe_info=[...infos,{...infos[version],extra:structuredClone(changed)}];
    msg.swipe_id=newVersion;
    msg.extra=changed;
    if(msg.variables){msg.variables=msg.variables.slice();msg.variables[newVersion]=structuredClone(msg.variables[version]??{})}
    const here=()=>sameRoom(scope,currentRoom())&&getContext().chat===chat&&chat[index]===msg&&
      msg.swipe_id===newVersion&&msg.mes===start.text&&selected(index)?.nodeId===replyKey;
    let saved=false;
    try{
      if(await host.saveChat()===false)throw Error('未能保存修复版本。');
      saved=true;
      if(!here()||!idle()||stageWindow()!==stage)throw Error(mismatch);
      const next=await request('restore',scope,{replyKey,expectedNodeId:id});
      if(next?.node?.id!==replyKey)throw Error(mismatch);
    }catch(e){
      if(here()){
        for(const [k,owned,value] of backup){if(owned)msg[k]=value;else delete msg[k]}
        if(saved)await host.saveChat();
      }
      throw e;
    }
    if(!here())throw Error(mismatch);
    remember();render();
    host.updateMessageBlock?.(index,msg);
    if(!await show(replyKey))throw Error('修复版已存好。请从楼层记录重新进入。');
    return true;
  }
  return {inspect,enable,audit,align,apply,cancel};
}
