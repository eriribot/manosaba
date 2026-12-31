export const manualDirector='manosaba/manual';

export async function directorRequest(action,data={},signal,request=fetch) {
  let host=window;
  for(let i=0;i<2 && !host.SillyTavern && host.parent!==host;i++) {
    try {if(host.parent.location.origin!==location.origin)break;host=host.parent;} catch {break;}
  }
  let headers=host.SillyTavern?.getContext?.().getRequestHeaders?.();
  if(!headers) {
    if(!location.pathname.startsWith('/api/plugins/manosaba/'))throw Error('请在酒馆的魔裁舞台中打开副 API 设置。');
    const token=await request('/csrf-token',{signal,cache:'no-store'});
    if(!token.ok)throw Error('请登录当前酒馆后重试。');
    headers={'Content-Type':'application/json','X-CSRF-Token':(await token.json()).token};
  }
  const res=await request('/api/plugins/manosaba/director/'+action,{method:'POST',headers,body:JSON.stringify(data),signal,cache:'no-store'});
  const result=await res.json().catch(()=>null);
  if(!res.ok || !result)throw Object.assign(Error(typeof result?.error==='string'?result.error:'副 API 服务不可用，请检查酒馆插件版本。'),{status:res.status});
  return result;
}
