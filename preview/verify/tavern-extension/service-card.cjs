// Isolated real-helper acceptance. Pass a clean ST distribution, helper source,
// original PNG, expected Node ZIP, and a fresh local report directory.
const assert=require('node:assert/strict'),fs=require('node:fs/promises'),path=require('node:path');
const {once}=require('node:events'),{spawn}=require('node:child_process'),net=require('node:net');
const {setTimeout:delay}=require('node:timers/promises');
const {chromium}=require(process.env.PLAYWRIGHT_CORE||'playwright-core');
const {createHash}=require('node:crypto');
const sha=buf=>createHash('sha256').update(buf).digest('hex');
const [st,helper,card,archive,out]=process.argv.slice(2).map(v=>path.resolve(v));
const read=async f=>JSON.parse(await fs.readFile(f,'utf8'));
const root=path.resolve(__dirname,'../../..');
async function run(){
  const tmp=path.join(root,'tmp');
  await fs.mkdir(tmp,{recursive:true});
  const home=await fs.mkdtemp(path.join(tmp,'service-card-'));
  const host=path.join(home,'st'),user=path.join(host,'data','default-user');
  await fs.mkdir(out,{recursive:true});
  const helperVersion=(await read(path.join(helper,'manifest.json'))).version;
  const stVersion=(await read(path.join(st,'package.json'))).version;
  const version=(await read(path.join(root,'service-assets.json'))).version;
  const zip=await fs.readFile(archive);
  const copy=async (from,to)=>fs.cp(from,to,{recursive:true,filter:async item=>
    !['.git','third-party','bridgeapi_shujuku'].includes(path.basename(item))&&!(await fs.lstat(item)).isSymbolicLink()});
  for(const name of ['server.js','package.json','webpack.config.js','plugins.js','src','default','public']){
    await copy(path.join(st,name),path.join(host,name));
  }
  const th=path.join(host,'public/scripts/extensions/third-party/JS-Slash-Runner');
  for(const n of ['manifest.json','dist','lib','i18n'])await copy(path.join(helper,n),path.join(th,n));
  await fs.symlink(path.join(st,'node_modules'),path.join(host,'node_modules'),process.platform==='win32'?'junction':'dir');
  const config=['listen: false','protocol: {ipv4: true, ipv6: false}','browserLaunch: {enabled: false}',
    'enableServerPlugins: false','enableServerPluginsAutoUpdate: false','enableUserAccounts: false',
    'extensions: {enabled: true, autoUpdate: false}','skipContentCheck: true'].join('\n')+'\n';
  await fs.writeFile(path.join(host,'config.yaml'),config);
  for(const folder of ['characters','extensions','User Avatars'])await fs.mkdir(path.join(user,folder),{recursive:true});
  const settings=await read(path.join(host,'default/content/settings.json'));
  settings.firstRun=false;
  settings.power_user.world_import_dialog=false;
  settings.accountStorage={...settings.accountStorage,'AlertRegex_魔裁百破.png':'true'};
  await fs.writeFile(path.join(user,'settings.json'),JSON.stringify(settings));
  await fs.copyFile(path.join(host,'default/content/user-default.png'),path.join(user,'User Avatars/user-default.png'));
  await fs.copyFile(card,path.join(user,'characters','魔裁百破.png'));
  const netServer=net.createServer().listen(0,'127.0.0.1');
  await once(netServer,'listening');
  const port=netServer.address().port;
  await new Promise(resolve=>netServer.close(resolve));
  const url='http://127.0.0.1:'+port;
  let browser,page,tail='',count=0,writes=0;
  const server=spawn(process.execPath,['--preserve-symlinks','server.js','--port',String(port),
    '--dataRoot','./data','--configPath','./config.yaml'],{cwd:host,windowsHide:true,stdio:['ignore','pipe','pipe']});
  for(const stream of [server.stdout,server.stderr])stream.on('data',buf=>{tail=(tail+buf.toString()).slice(-700);});
  try{
    const until=Date.now()+60000;
    for(;;){
      if(server.exitCode!==null || Date.now()>until)throw Error('ST did not start');
      if(await fetch(url+'/csrf-token',{signal:AbortSignal.timeout(1400)}).then(r=>r.ok).catch(()=>false))break;
      await delay(200);
    }
    browser=await chromium.launch({headless:true,...(process.env.MANOSABA_HEADLESS_SHELL?
      {executablePath:process.env.MANOSABA_HEADLESS_SHELL}:{channel:'chrome'})});
    const context=await browser.newContext({viewport:{width:1050,height:630},acceptDownloads:true,serviceWorkers:'block'});
    await context.route('**/*',route=>{
      const req=route.request(),target=req.url();
      if(!target.startsWith(url+'/'))return route.abort();
      if(/\/api\/extensions\/(?:install|delete|update)|\/api\/plugins\/.+\/install/.test(target))writes++;
      return route.continue();
    });
    page=await context.newPage();
    page.setDefaultTimeout(18000);
    page.on('pageerror',e=>console.log('page error:',e.message.slice(0,110)));
    page.on('console',msg=>{
      if (msg.type()==='error' && /module|extension|runner|helper|export|download|脚本|安装/i.test(msg.text()))
        console.log('load:',msg.text().slice(0,180));
    });
    page.on('response',res=>{
      if(res.status()>=400 && res.url().startsWith(url+'/scripts/'))console.log('asset:',res.status(),new URL(res.url()).pathname);
    });
    page.on('download',()=>count++);
    await page.goto(url,{waitUntil:'domcontentloaded'});
    await page.waitForFunction(()=>window.SillyTavern?.getContext().characters.some(c=>c.name==='魔裁百破')&&
      !document.querySelector('#loader:not([style*="display: none"])'));
    const result=await page.evaluate(()=>{
      const ctx=SillyTavern.getContext(), i=ctx.characters.findIndex(c=>c.name==='魔裁百破');
      const data=ctx.characters[i].data;
      if(String(ctx.characterId)!==String(i)||!ctx.chat.length)void ctx.selectCharacterById(i,{switchMenu:false});
      return {version:data.character_version,book:data.character_book?.entries.length,
        scripts:data.extensions?.tavern_helper?.scripts?.map(s=>s.name)};
    });
    console.log(result);
    assert.equal(result.version,version);
    assert.equal(result.book,102);
    const button=page.getByText('下载服务扩展',{exact:true}).first();
    const end=Date.now()+26000;
    while(!await button.isVisible() && Date.now()<end){
      const confirm=page.getByText(/^(确认|確認|Confirm|是|Yes|OK)$/i).filter({visible:true}).first();
      const cancel=page.getByText(/^(No|否|拒绝|拒絕)$/i).filter({visible:true}).first();
      const body=(await page.locator('dialog[open],.vfm__content').allInnerTexts()).join(' ');
      if(/(?:嵌入式脚本|嵌入式腳本|embedded scripts|Tavern Helper.*scripts)/i.test(body) && await confirm.isVisible()){
        await confirm.click({timeout:2000}).catch(()=>{});
      }else if(/(?:regex|正则|正規表示)/i.test(body)&&await cancel.isVisible())await cancel.click({timeout:2000}).catch(()=>{});
      else await delay(300);
    }
    assert.equal(count,0);
    assert.ok(await button.isVisible(),'The helper download button is missing');
    const saved=page.waitForEvent('download',{timeout:15000});
    await button.click();
    const download=await saved;
    assert.equal(download.suggestedFilename(),path.basename(archive));
    await download.saveAs(path.join(out,'downloaded.zip'));
    assert.equal(sha(await fs.readFile(path.join(out,'downloaded.zip'))),sha(zip));
    assert.equal(count,1);
    assert.equal(writes,0);
    assert.equal(await fs.readFile(path.join(host,'config.yaml'),'utf8').then(s=>/^enableServerPlugins: false$/m.test(s)),true);
    await page.locator('dialog[aria-label="魔裁服务扩展"]').screenshot({path:path.join(out,'dialog.png')});
    await page.getByRole('button',{name:'关闭',exact:true}).filter({visible:true}).last().click();
    assert.equal(await page.locator('dialog[aria-label="魔裁服务扩展"]').count(),0);
    console.log(JSON.stringify({stVersion,helperVersion,count,bytes:zip.length,sha256:sha(zip),writes}));
  }catch(e){
    console.error(tail);
    if(page){
      await page.screenshot({path:path.join(out,'failure.png')}).catch(()=>{});
      console.error(await page.evaluate(()=>({helper:typeof window.TavernHelper,frames:document.querySelectorAll('iframe').length,
        overlays:[...document.querySelectorAll('dialog[open],.vfm__content')].map(x=>x.innerText.slice(0,250)),
        end:document.body.innerText.slice(-450)})).catch(()=>null));
    }
    throw e;
  }finally{
    await browser?.close();
    if(server.exitCode===null){const end=once(server,'exit');server.kill();await end;}
    assert.equal(path.dirname(await fs.realpath(home)),await fs.realpath(tmp));
    const link=path.join(host,'node_modules');
    if((await fs.lstat(link)).isSymbolicLink())await fs.unlink(link);
    await fs.rm(home,{recursive:true,maxRetries:3});
  }
}
run().catch(e=>{console.error(e);process.exitCode=1;});
