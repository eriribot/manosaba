import {matchesStoryTime} from './manosaba-story-time.js';

// ACU 2.1.8's insertRow targets the last *tabled* message, which can be
// the parent. Its public persistent import commits at the latest AI message.
// Use it only for the single chronicle sheet this adapter understands.
const key='sheet_ji_yao_biao';
const columns=['row_id','编码索引','时间跨度','概览','纪要','重要对话'];
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const code=n=>'AM'+String(n).padStart(4,'0');
const oneSheet=data=>data?.mate && Object.keys(data).filter(k=>k.startsWith('sheet_')).length===1 &&
  data[key]?.uid===key && data[key].name==='纪要表' && Array.isArray(data[key].content) &&
  same(data[key].content[0],columns) && data[key].content;

async function chronicle(data,report){
  const rows=oneSheet(data);
  if(!rows || rows.length<2 || rows.length>9999 || !report?.notes?.length)return;
  if(rows.slice(1).some((r,i)=>!Array.isArray(r) || r.length!==6 || r[0]!==String(i+1) || r[1]!==code(i+1)))return;
  // Legacy receipts have no clock. A new summary must never propagate a
  // stale date or invent a precise minute to satisfy a table's format.
  const time=rows.at(-1)[2]?.match?.(/ ~ (\d{4}-\d\d-\d\d \d\d:\d\d)$/u)?.[1];
  if(report.clock!==undefined && !matchesStoryTime(report.clock,time))return 'clockMismatch';
  if(!time)return;
  const facts=report.notes.map(({room,labels,statement})=>
    (labels.length?room+'的记录包括'+labels.join('、')+'。':'')+statement).join('');
  const summary='分头搜查的记录汇入魔女手册，众人等待集合广播';
  const ending='核对过的记录留在手册里，集合广播还没有响起。';
  let body='分头调查的人把各自的发现按地点汇到魔女手册中。'+report.text+facts;
  for(const detail of report.notes.flatMap(n=>n.observations||[])){
    if(body.length+ending.length>=240)break;
    if(body.length+detail.length+ending.length<=480)body+=detail;
  }
  if(body.length+ending.length<240 && report.previous){
    let prefix='本次汇总前，手册里已有以下记录。';
    for(const detail of await report.previous()){
      if(body.length+prefix.length+detail.length+ending.length>480)continue;
      body+=prefix+detail;
      prefix='';
      if(body.length+ending.length>=240)break;
    }
  }
  body+=ending;
  if(body.length>480 || body.length<240)return;
  if(rows.some(row=>row[3]===summary && row[4]===body))return;
  return [String(rows.length),code(rows.length),time+' ~ '+time,summary,body,''];
}

export async function syncInvestigationMemory({api,room,chat,message,report,current}){
  if(!api?.getTableHistoryContext || !api.exportTableSnapshotsAtMessages ||
      !api.exportTableAsJson || !api.importTableAsJson || !api.isTableFillInProgress)return 'absent';
  const context=api.getTableHistoryContext(),index=chat.length-1,swipe=message.swipe_id??0;
  const ready=()=>current() && chat.length===index+1 && chat[index]===message &&
    (message.swipe_id??0)===swipe && same(api.getTableHistoryContext(),context) &&
    !api.isTableFillInProgress();
  if(context?.version!==1 || context.chatId!==room.chatId || context.groupId!=null ||
      index<2 || message.is_user || message.is_system || !ready())return 'deferred';
  const data=JSON.parse(JSON.stringify(api.exportTableAsJson() || {}));
  const row=await chronicle(data,report);
  if(row==='clockMismatch')return row;
  if(!row)return 'native';
  if(!ready())return 'deferred';
  const lock=api.getTableLockState?.(key);
  if(lock && Object.values(lock).some(list=>list?.length))return 'native';
  const history=async()=>{
    const result=await api.exportTableSnapshotsAtMessages([index-1,index]);
    if(!result?.success || !ready())return [];
    return [index-1,index].map(i=>oneSheet(result.snapshots.find(s=>s.messageIndex===i)?.data));
  };
  const before=data[key].content,[parent,latest]=await history();
  if(!ready() || !same(before,parent) || !same(before,latest) ||
     !same(data,api.exportTableAsJson()))return 'deferred';
  data[key].content=[...before,row];
  if(!await api.importTableAsJson(JSON.stringify(data),{awaitFrontendReadback:false}))return 'failed';
  const [old,now]=await history();
  if(!ready() || !same(old,before) || !same(now,data[key].content) ||
      !same(now,oneSheet(api.exportTableAsJson())))return 'failed';
  return 'recorded';
}

// The optional ACU script can finish starting after the local receipt.
// Retry only pre-write conditions. Never retry an uncertain import.
export async function syncFreshInvestigation(options,provider,wait=ms=>new Promise(resolve=>setTimeout(resolve,ms))){
  const {chat,message,current}=options,swipe=message.swipe_id??0;
  let status;
  for(const ms of [0,500,1000,2000,4000,6000,8000]){
    if(ms)await wait(ms);
    if(!current() || chat.at(-1)!==message || (message.swipe_id??0)!==swipe)return 'cancelled';
    status=await syncInvestigationMemory({...options,api:provider()});
    if(status!=='absent' && status!=='deferred')break;
  }
  return status;
}
