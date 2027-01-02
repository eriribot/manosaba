import {readFileSync,renameSync,rmSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {randomUUID} from 'node:crypto';
import {reject} from './state.mjs';
import {cueGrammar} from './qwen-cues.mjs';
import {directorMaxTokens} from '../../../preview/js/manosaba-ai-protocol.js';
import {reviewMarker} from '../../../preview/js/manosaba-variable-review.js';

const filename=dirs=>join(dirs.root,'.manosaba-director.json');
const blank={enabled:false,baseUrl:'',model:'',apiKey:''};
function current(dirs) {
  try { return JSON.parse(readFileSync(filename(dirs),'utf8')); }
  catch (err) { if(err.code==='ENOENT')return null; throw err; }
}
function summary(config) {
  const {enabled,baseUrl,model,apiKey}=config || blank;
  return {configured:!!config,enabled,baseUrl,model,hasKey:Boolean(apiKey)};
}
export function directorConfig(dirs) {return summary(current(dirs));}

function endpoint(base,resource='chat/completions') {
  let url;
  try {url=new URL(base);}
  catch {throw reject(400,'请填写完整的 API 地址。');}
  if(!['http:','https:'].includes(url.protocol) || url.username || url.password || url.search || url.hash)
    throw reject(400,'API 地址需使用 HTTP 或 HTTPS，密钥请填在独立输入栏。');
  const path=url.pathname.replace(/\/+$/,'') || '/v1';
  url.pathname=path.replace(/\/(?:chat\/completions|models)$/,'')+'/'+resource;
  return url.href;
}
function draft(dirs,input,operation='save') {
  if(typeof input.enabled!=='boolean' || typeof input.baseUrl!=='string' || typeof input.model!=='string' ||
    (input.apiKey!==undefined && typeof input.apiKey!=='string'))throw reject(400,'副 API 配置格式无效。');
  const baseUrl=input.baseUrl.trim(),model=input.model.trim(),key=input.apiKey?.trim();
  if(baseUrl.length>2048 || model.length>256 || (key?.length || 0)>4096 || /[\r\n\x00]/.test(model+(key || '')))
    throw reject(400,'副 API 配置字段过长或含有换行。');
  if((operation!=='save' || input.enabled) && !baseUrl)throw reject(400,'请填写 API 地址。');
  if((operation==='test' || (input.enabled && operation==='save')) && !model)throw reject(400,'请填写模型名称。');
  const target=baseUrl && endpoint(baseUrl), old=current(dirs);
  const matching=target && old?.baseUrl && endpoint(old.baseUrl)===target;
  if(!key && old?.apiKey && target && !matching && !input.clearKey)
    throw reject(400,'地址已更换，请重新填入此服务的密钥，或勾选清除密钥。');
  if(key && !target)throw reject(400,'请先填写此密钥对应的 API 地址。');
  return {enabled:input.enabled,baseUrl,model,apiKey:key || (matching && !input.clearKey ? old.apiKey : '')};
}
export function saveDirectorConfig(dirs,input) {
  const config=draft(dirs,input), target=filename(dirs), temp=target+'.'+randomUUID()+'.tmp';
  try {
    writeFileSync(temp,JSON.stringify(config),{mode:0o600,flag:'wx'});
    renameSync(temp,target);
  } finally {rmSync(temp,{force:true});}
  return summary(config);
}
async function providerJson(config,resource,options,timeout,signal) {
  let response;
  try {
    response=await fetch(endpoint(config.baseUrl,resource),{...options,redirect:'error',
      headers:{Accept:'application/json',...(options.body && {'Content-Type':'application/json'}),...(config.apiKey && {Authorization:'Bearer '+config.apiKey})},
      signal:AbortSignal.any([AbortSignal.timeout(timeout),...(signal?[signal]:[])])});
  } catch {
    if(signal?.aborted)throw reject(422,signal.reason?.name==='TimeoutError'?'副 API 已到本楼等待时限。':'本楼编排已取消。');
    throw reject(422,'未收到副 API 响应，请检查地址和网络后重试。');
  }
  if(!response.ok){
    if(response.status===400){
      const failure=await response.json().catch(()=>null);
      const message=String(failure?.error?.message||'');
      // Compatible providers report their output limit in several forms.
      const range=/max[_ ](?:output[_ ])?tokens[^\n]{0,80}?(?:\[\s*1\s*,\s*|(?:at most|up to|maximum(?: is| of)?|<=|less than or equal to)\s*)(\d{3,6})/i.exec(message);
      const err=reject(422,'副 API 返回 HTTP 400，请核对该模型支持的请求参数。');
      if(range)err.outputLimit=Number(range[1]);
      throw err;
    }else if(response.status===503){
      const failure=await response.json().catch(()=>null);
      if(failure?.error?.code==='upstream_rate_limited')throw reject(422,'副 API 返回 HTTP 503，上游正在限流，请稍后重试。');
    }else await response.body?.cancel();
    if(response.status===429)throw reject(422,'副 API 返回 HTTP 429，请求受到限流，请稍后重试。');
    if(response.status>=500)throw reject(422,'副 API 服务端返回 HTTP '+response.status+'，本次请求未完成。');
    throw reject(422,'副 API 返回 HTTP '+response.status+'，请核对地址、密钥及模型。');
  }
  return response.json().catch(()=>null);
}
export async function listDirectorModels(dirs,input,signal) {
  const config=draft(dirs,input,'models');
  const reply=await providerJson(config,'models',{method:'GET'},25000,signal);
  if(!Array.isArray(reply?.data))throw reject(422,'服务没有返回兼容的模型列表，可手填模型名称。');
  const ids=reply.data.map(item=>item?.id).filter(id=>typeof id==='string' && id.trim() && id.length<=256);
  return {models:[...new Set(ids)]};
}
async function complete(config,messages,test,signal) {
  const characters=test?0:messages[1].content.length;
  const timeout=test?45000:300000;
  const startedAt=Date.now();
  const elapsed=()=>((Date.now()-startedAt)/1000).toFixed(1)+'s';
  const deadline=AbortSignal.any([AbortSignal.timeout(timeout),...(signal?[signal]:[])]);
  const attempted=[];
  const variables=!test&&messages[0].content.startsWith(reviewMarker);
  let tokens=test?128:variables?4096:directorMaxTokens;
  if(!test)console.log(`[manosaba-director] 开始编排 model=${config.model} chars=${characters} maxTokens=${tokens}`);
  try {
    for(;;){
      attempted.push(tokens);
      // The local Qwen4 GGUF template defaults to high reasoning effort. A cue
      // sheet needs a short constrained completion. Keep other hosts unchanged.
      const localQwen=/qwen[-_ ]?4.*\.gguf$/iu.test(config.model) &&
        ['127.0.0.1','localhost','[::1]'].includes(new URL(config.baseUrl).hostname);
      // Keep variation for staging. For the case ledger select the most
      // probable next token so rare actor labels do not displace an event.
      const ledger=messages[0].content.includes('|前|案件|') || messages[0].content.includes('只复核案件事实');
      const body=JSON.stringify({model:config.model,messages,stream:false,max_tokens:tokens,
        ...(localQwen && {chat_template_kwargs:{enable_thinking:false},temperature:ledger||variables?0:0.15,
          ...(!variables&&{grammar:cueGrammar(messages)})})});
      let reply;
      try {reply=await providerJson(config,'chat/completions',{method:'POST',body},timeout,deadline);}
      catch(error){
        if(test || attempted.length>=3 || !error.outputLimit || error.outputLimit>=tokens || deadline.aborted)throw error;
        tokens=error.outputLimit;
        console.log(`[manosaba-director] 模型上限调整，重试编排 model=${config.model} nextMaxTokens=${tokens}`);
        continue;
      }
      const choice=reply?.choices?.[0];
      if(!test && choice?.finish_reason==='length')
        throw reject(422,'副 API 达到输出长度上限，未交付完整编排。');
      const content=choice?.message?.content;
      if(typeof content!=='string' || !content.trim())throw reject(422,'副 API 未返回可用的聊天补全文本。');
      const used=reply?.usage?.completion_tokens;
      const finish=typeof choice.finish_reason==='string'?choice.finish_reason:null;
      if(!test)console.log(`[manosaba-director] 编排完成 model=${config.model} 耗时=${elapsed()} tokens=${Number.isSafeInteger(used)?used:'?'} finish=${finish || '?'}`);
      return {content,budget:{attempted,finish,...(Number.isSafeInteger(used)&&used>=0 && {used})}};
    }
  } catch (error) {
    if(!test)console.warn(`[manosaba-director] 编排未完成 model=${config.model} 耗时=${elapsed()} reason=${error?.message || 'unknown'}`);
    throw error;
  }
}
export async function testDirector(dirs,input,signal) {
  const config=draft(dirs,input,'test');
  const sample='蓝窗'+randomUUID().slice(0,6);
  const reply=await complete(config,[{role:'user',content:'把「'+sample+'」的“蓝”改成“白”，只输出改好的文字。'}],true,signal);
  if(!reply.content.includes(sample.replace('蓝','白')))throw reject(422,'副 API 已连接，但返回内容没有完成短句测试。');
  return {ok:true};
}
export async function runDirector(dirs,{messages},signal) {
  const config=current(dirs);
  if(!config?.enabled)throw reject(409,'副 API 尚未启用。');
  if(!Array.isArray(messages) || messages.length!==2 ||
    !messages.every((m,i)=>m?.role===(i?'user':'system') && typeof m.content==='string' && m.content.length<=150000))
    throw reject(400,'本楼编排请求无效。');
  return complete(config,messages.map(({role,content})=>({role,content})),false,signal);
}
