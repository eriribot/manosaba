// Isolated real-helper acceptance. Pass a clean ST distribution, helper source,
// original PNG, expected Node ZIP, and a fresh local report directory.
const assert=require('node:assert/strict'),fs=require('node:fs/promises'),path=require('node:path');
const {once}=require('node:events'),{spawn,execFileSync}=require('node:child_process'),net=require('node:net');
const http=require('node:http'),{createReadStream}=require('node:fs');
const {setTimeout:delay}=require('node:timers/promises');
const {chromium}=require(process.env.PLAYWRIGHT_CORE||'playwright-core');
const {createHash}=require('node:crypto');
const sha=buf=>createHash('sha256').update(buf).digest('hex');
const [st,helper,card,archive,out]=process.argv.slice(2).map(v=>path.resolve(v));
const read=async f=>JSON.parse(await fs.readFile(f,'utf8'));
const root=path.resolve(__dirname,'../../..');
const mode=process.env.MANOSABA_TEST_MODE||'card';
const native=mode!=='card';
const both=native && process.env.MANOSABA_TEST_BOTH==='1';
const service=path.resolve(process.env.MANOSABA_TEST_SERVICE||path.join(path.dirname(archive),'service'));
const media=process.env.MANOSABA_TEST_MEDIA;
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
  if(!native||both)for(const n of ['manifest.json','dist','lib','i18n'])await copy(path.join(helper,n),path.join(th,n));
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
  if(both)settings.extension_settings={...settings.extension_settings,tavern_helper:{
    script:{enabled:{characters:['魔裁百破.png']},popuped:{characters:['魔裁百破.png']}}
  }};
  await fs.writeFile(path.join(user,'settings.json'),JSON.stringify(settings));
  await fs.copyFile(path.join(host,'default/content/user-default.png'),path.join(user,'User Avatars/user-default.png'));
  await fs.copyFile(card,path.join(user,'characters','魔裁百破.png'));
  const netServer=net.createServer().listen(0,'127.0.0.1');
  await once(netServer,'listening');
  const port=netServer.address().port;
  await new Promise(resolve=>netServer.close(resolve));
  const url='http://127.0.0.1:'+port;
  let browser,page,tail='',count=0,writes=0;
  const env={...process.env,MANOSABA_MEDIA_HOME:path.join(home,'library'),
    MANOSABA_DOWNLOAD_DIR:mode==='local'?path.dirname(media):home};
  delete env.MANOSABA_MEDIA_URL;
  let source,served=0,checks=0,installs=0,chunks=0;
  if(native){
    const tool=path.join(service,'install.mjs');
    const options={env,cwd:service,windowsHide:true,encoding:'utf8'};
    execFileSync(process.execPath,[tool,'--host',host,'--dry-run'],options);
    assert.equal(await fs.readFile(path.join(host,'config.yaml'),'utf8'),config);
    await assert.rejects(fs.lstat(path.join(host,'plugins','manosaba')),{code:'ENOENT'});
    execFileSync(process.execPath,[tool,'--host',host],options);
    assert.equal(await fs.realpath(path.join(host,'plugins/manosaba')),await fs.realpath(service));
    assert.equal((await read(path.join(user,'extensions','manosaba-stage','manifest.json'))).version,version);
    if(mode==='download'){
      const data=await read(path.join(service,'service-assets.json')),item=data.packages[0];
      const first=1024*1024;
      await fs.mkdir(env.MANOSABA_MEDIA_HOME,{recursive:true});
      const buf=Buffer.alloc(first),file=await fs.open(media);
      try{await file.read(buf,0,first,0);}finally{await file.close();}
      await fs.writeFile(path.join(env.MANOSABA_MEDIA_HOME,'.'+item.sha256+'.part'),buf);
      source=http.createServer((req,res)=>{
        if(req.url==='/pack'){res.writeHead(302,{location:'/media.zip'});res.end();return;}
        if(req.url!=='/media.zip'||req.headers.range!=='bytes='+first+'-'){res.writeHead(416);res.end();return;}
        served++;
        res.writeHead(206,{'content-length':item.bytes-first,'content-range':'bytes '+first+'-'+(item.bytes-1)+'/'+item.bytes});
        createReadStream(media,{start:first}).pipe(res);
      }).listen(0,'127.0.0.1');
      await once(source,'listening');
      env.MANOSABA_MEDIA_URL='http://127.0.0.1:'+source.address().port+'/pack';
    }
  }
  const server=spawn(process.execPath,['--preserve-symlinks','server.js','--port',String(port),
    '--dataRoot','./data','--configPath','./config.yaml'],{cwd:host,env,windowsHide:true,stdio:['ignore','pipe','pipe']});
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
    const observe=route=>{
      const req=route.request(),target=req.url();
      if(!target.startsWith(url+'/'))return route.abort();
      if(target.includes('/api/plugins/manosaba/setup?check=1'))checks++;
      if(target.includes('/api/plugins/manosaba/media/start'))installs++;
      if(target.includes('/api/plugins/manosaba/media/file'))chunks++;
      if(/\/api\/extensions\/(?:install|delete|update)|\/api\/plugins\/.+\/install/.test(target))writes++;
      return route.continue();
    };
    async function session(viewport) {
      const fresh=await browser.newContext({viewport,acceptDownloads:true,serviceWorkers:'block'});
      await fresh.route('**/*',observe);
      return fresh;
    }
    const context=await session(native?{width:904,height:406}:{width:1050,height:630});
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
    const panel=page.locator('#manosaba-service-panel');
    if(native){
      const actions={local:'导入下载目录里的包',download:'下载并安装资源',upload:'选择资源 ZIP'};
      const action=panel.getByRole('button',{name:actions[mode]});
      await action.waitFor();
      if(both)await page.waitForFunction(()=>typeof window.TavernHelper!=='undefined' &&
        [...document.querySelectorAll('iframe')].some(el=>el.id.includes('51bd6abb')||el.name.includes('51bd6abb')),{},{timeout:9000});
      assert.equal(await panel.count(),1);
      assert.equal(count,0);assert.equal(installs,0);assert.ok(checks>0);
      const status=await (await context.request.get(url+'/api/plugins/manosaba/setup')).json();
      assert.equal(status.ready,false);assert.equal(status.manager,true);
      assert.equal((await context.request.get(url+'/api/plugins/manosaba/status')).status(),503);
      await panel.screenshot({path:path.join(out,'pending.png')});
      if(mode==='upload'){
        const [select]=await Promise.all([page.waitForEvent('filechooser'),action.click()]);
        await select.setFiles(media);
        const [first]=await Promise.all([page.waitForResponse(url+'/api/plugins/manosaba/media/file'),
          panel.getByRole('button',{name:'确认导入'}).click()]);
        assert.equal((await first.json()).received,4*1024*1024,'首块上传后的累计字节数');
      }else await action.click();
      await panel.getByText('资源已就绪',{exact:true}).waitFor({timeout:150000});
      await panel.screenshot({path:path.join(out,'ready.png')});
      await panel.getByRole('button',{name:'返回游戏'}).click();
      const stage=page.frameLocator('#manosaba-local-stage').frameLocator('#ma-stage');
      await stage.locator('#start:visible').waitFor({timeout:45000});
      await page.screenshot({path:path.join(out,'title.png')});
      assert.ok(execFileSync(process.execPath,[path.join(service,'install.mjs'),'--verify'],
        {cwd:service,env,windowsHide:true,encoding:'utf8'}).includes('4734'));
      const endpoint=url+'/api/plugins/manosaba/';
      const ready=await (await context.request.get(endpoint+'setup?check=1')).json();
      assert.equal(ready.ready,true);assert.equal(ready.count,4734);
      // 两份舞台配置从程序目录取，拼音词库从资源库取。
      for(const part of ['portrait-config','ending-hints','pinyin']){
        const data=await context.request.get(endpoint+'resource/stage/js/manosaba-'+part+'.json');
        assert.equal(data.status(),200,part);
        assert.ok(Object.keys(await data.json()).length,part);
      }
      const thumb=await context.request.get(endpoint+'resource/Characters/creatureema/0-1.png');
      assert.equal(thumb.status(),200);assert.equal(thumb.headers()['content-type'],'image/png');
      const gallery=await context.newPage();
      await gallery.goto(endpoint+'resource/gallery.html?kind=portrait&q=creatureema');
      await gallery.locator('figure img').first().waitFor();
      assert.ok(await gallery.locator('figure img').first().evaluate(async img=>{await img.decode();return img.naturalWidth>0;}));
      assert.equal(await gallery.locator('figure').count(),14);
      await gallery.close();
      async function openFresh() {
        const next=await session({width:390,height:844});
        assert.equal((await next.cookies()).length,0);
        const view=await next.newPage();
        view.setDefaultTimeout(25000);
        await view.goto(url,{waitUntil:'domcontentloaded'});
        await view.waitForFunction(()=>window.manosabaService&&SillyTavern.getContext().characters.some(c=>c.name==='魔裁百破'));
        await view.evaluate(()=>{
          const c=SillyTavern.getContext(),i=c.characters.findIndex(c=>c.name==='魔裁百破');
          if(String(c.characterId)!==String(i)||!c.chat.length)void c.selectCharacterById(i,{switchMenu:false});
        });
        return view;
      }
      const beforeChecks=checks;
      const again=await openFresh();
      page=again;
      await again.frameLocator('#manosaba-local-stage').frameLocator('#ma-stage').locator('#start:visible').waitFor({timeout:45000});
      assert.ok(checks>beforeChecks);
      assert.equal(await again.locator('#manosaba-service-panel').count(),0);
      assert.equal(installs,1);assert.equal(served,mode==='download'?1:0);assert.equal(writes,0);
      assert.equal(chunks,mode==='upload'?Math.ceil(ready.bytes/(4*1024*1024)):0);
      await again.screenshot({path:path.join(out,'fresh-session.png')});
      console.log(JSON.stringify({mode,checks,installs,served,chunks,files:ready.count,stVersion,both,secondBrowserReady:true,emptyCookies:true}));
      if(mode==='local'){
        // Only disturb freshly extracted data in this test's private temporary library.
        const asset=(await read(path.join(service,'service-assets.json'))).packages[0];
        const dir=path.join(home,'library',version+'-720-'+asset.sha256.slice(0,12));
        const missing=path.join(dir,'preview/js/manosaba-pinyin.json');
        const keep=path.join(dir,'preview/voice-runtime/bundle-layout.json.gz');
        const kept=await fs.stat(keep);
        assert.equal(path.dirname(await fs.realpath(home)),await fs.realpath(tmp));
        assert.ok((await fs.realpath(missing)).startsWith(await fs.realpath(home)+path.sep));
        const expected=sha(await fs.readFile(missing));
        await fs.rename(missing,path.join(home,'held-out.json'));
        page=await openFresh();
        const repair=page.locator('#manosaba-service-panel');
        await repair.getByText('资源不完整',{exact:true}).waitFor();
        const state=await (await context.request.get(endpoint+'setup')).json();
        assert.equal(state.code,'incomplete_media');assert.equal(state.ready,false);
        assert.equal((await context.request.get(endpoint+'status')).status(),503);
        assert.equal(installs,1);
        await repair.screenshot({path:path.join(out,'missing.png')});
        await repair.getByRole('button',{name:actions.local}).click();
        await repair.getByText('资源已就绪',{exact:true}).waitFor({timeout:150000});
        await repair.screenshot({path:path.join(out,'repaired.png')});
        assert.equal(sha(await fs.readFile(missing)),expected);
        assert.equal((await fs.stat(keep)).mtimeMs,kept.mtimeMs);
        assert.equal((await fs.stat(keep)).ino,kept.ino);
        assert.equal(installs,2);assert.equal(writes,0);
        assert.equal((await context.request.get(endpoint+'status')).status(),200);
        console.log(JSON.stringify({missing:state.code,repaired:true,intactPeerPreserved:true,served,checks,writes}));
      }
      return;
    }
    const button=panel.getByText('下载服务扩展',{exact:true}).first();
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
    await panel.screenshot({path:path.join(out,'dialog.png')});
    await panel.getByRole('button',{name:'关闭',exact:true}).click();
    assert.equal(await panel.count(),0);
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
    source?.close();
    if(server.exitCode===null){const end=once(server,'exit');server.kill();await end;}
    assert.equal(path.dirname(await fs.realpath(home)),await fs.realpath(tmp));
    const link=path.join(host,'node_modules');
    if(native){
      const plugin=path.join(host,'plugins','manosaba');
      if((await fs.lstat(plugin)).isSymbolicLink())await fs.unlink(plugin);
    }
    if((await fs.lstat(link)).isSymbolicLink())await fs.unlink(link);
    await fs.rm(home,{recursive:true,maxRetries:3});
  }
}
run().catch(e=>{console.error(e);process.exitCode=1;});
