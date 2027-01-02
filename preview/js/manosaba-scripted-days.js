// Act01_Chapter01. A release from the cell is not an unallocated AP slot.
// The four destinations are the map in Adv11, not four paid appointments.
// Keep only reached visits on the private story cursor, never on the chat's
// public relationship sheet or the case-investigation checklist.
const chapter='Act01_Chapter01';
const places=[
  ['Adv12','娱乐室',/娱乐室/u,/电影|胶片|放映|投影|直播|米莉亚/u],
  ['Adv13','图书室',/图书室/u,/书架|旧书|书页|书本|血字|塔罗|占卜|玛格/u],
  ['Adv14','医务室',/医务室/u,/病床|茶香|茶杯|药品|安安|梅露露|中庭/u],
  ['Adv15','惩罚室外',/惩罚室|禁闭室/u,/铁门|门锁|小窗|隔窗|亚里沙/u],
];
export const tourTitles=Object.fromEntries(places.map(([id,room])=>[id,room]));
const isTour=story=>story?.dailyVersion===1 && story.phase==='Adv11' && !story.away;
export function tourMap(dossier,progress){
  const {story}=progress||{},g=dossier?.globals;
  if(progress?.chapter!==chapter || !isTour(story) || g?.day!==2 || g.ap!==0 ||
     g.calendarVersion!==1 || g.pendingActivity || progress.done.some(key=>!key.startsWith('book.') && key!=='rescue'))return;
  const activities=places.filter(([id])=>!story.tour?.includes(id)).map(([id,room])=>
    ({id,room,cost:0,label:'去'+room,description:'这次只去'+room+'。途中可以停下，也可以离队。'}));
  if(!activities.length)return;
  return {mode:'剧情探索',chapter,day:g.day,period:g.period,ap:0,available:true,canSkip:false,activities};
}
function visitDraft(view,site,last){
  return '【导演指令：探索/'+site.id+'/'+view.day+'/'+view.period+' 我和艾玛、雪莉去'+site.room+
    (last?'。这是最后一站。只写这一处的见闻，走访结束就和同伴道别。】':'。只写这一处的见闻，结束后留给我选下一站。】');
}
export function tourDraft(view,id){
  const site=view?.activities.find(a=>a.id===id);
  if(view?.mode!=='剧情探索' || !site || !Object.hasOwn(tourTitles,id))return '';
  return visitDraft(view,site,view.activities.length===1);
}
const direct=text=>String(text||'').trim().replace(/^[「“]|[”」]$/gu,'');
const uncertain=/假如|要是|如果|也许|可能|会不会|听说|打比方|想象|梦见|回想|昨天|明天|[?？]/u;
const refusal=/(?:我|今天|这次|这回|现在|还是|先|就)?不(?:想|打算|跟你们|和你们|陪你们|跟|一起|打算一起|要)?(?:去|跟|走|参加|同行|探索|逛|出门|了)|拒绝.{0,8}(?:邀约|邀请|同行)|你们(?:自己|先|两个)?去(?:吧|好了)|(?:离队|退出探索|留在(?:自己|我的)?(?:房间|单间|牢房))/u;
export function morningChoice(text,invited=true){
  const t=direct(text);
  if(!t || uncertain.test(t) || /【导演指令/u.test(t))return '';
  // Rejecting a destination isn't a refusal to join the group.
  const scoped=t.replace(/不(?:想|要|用)?去(?:娱乐室|图书室|医务室|惩罚室|禁闭室)/gu,'');
  if(refusal.test(scoped) && (invited || /离队|退出探索|不跟|不想跟|不参加|不同行|不一起|留在|你们(?:自己|先|两个)?去/u.test(scoped)))return 'apart';
  if(!invited)return '';
  if(/别去|不要去|不能去|没(?:有)?答应|并未|不跟|不想|不去|不同意|不愿|没跟|不行|改天|下次/u.test(t))return '';
  return /^(?:好[的啊呀吧哇哦啦]?|行[啊呀吧]?|当然(?:可以)?|可以[啊呀]?|走吧|算我一个)(?:[。！!，,、~～\s]|$)|(?:我|那就|咱们|我们|跟你们|跟艾玛和雪莉)?一起(?:去|走|看看|转转|找|探索|行动)|跟(?:上|着)(?:去|她|艾玛|雪莉|你们|两人)|答应.{0,6}(?:邀请|同行)|我跟(?:你|她|艾玛|雪莉).{0,12}(?:走|去|出门|同行)|我(?:去|来)(?:了|吧|[。！!]|$)/u.test(t)?'join':'';
}
export function chosenSite(state,text){
  const story=state.progress.story,turn=direct(text);
  if(story?.dailyVersion!==1)return;
  if(Object.hasOwn(tourTitles,story.phase))return story.phase;
  const view=tourMap(state.dossier,state.progress);
  if(!view)return;
  if(turn.includes('【导演指令')){
    if(turn.match(/【导演指令/gu).length!==1)return;
    const lines=turn.split(/\r?\n/u);
    // Older saves used the same wording on all four stops.
    const move=view.activities.find(a=>lines.includes(tourDraft(view,a.id)) ||
      view.activities.length===1 && lines.includes(visitDraft(view,a,false)));
    if(!move)return;
    const words=lines.filter(l=>!l.startsWith('【导演指令')).join(' ');
    if(/取消|放弃|不去|不想去|不走|换个|改去|改成|离队|别去|先等|暂缓|不跟/u.test(words) ||
       places.some(([id,,room])=>id!==move.id && room.test(words)))return;
    return move.id;
  }
  if(uncertain.test(turn) || /没|不|计划|想过|说过|提起|等会|等下|问问|取消|放弃|改天/u.test(turn))return;
  const matches=places.filter(([,room,re])=>re.test(turn));
  if(matches.length!==1 || !view.activities.some(a=>a.id===matches[0][0]))return;
  return /^(?:(?:我|咱们|我们|先|接着|下一站|然后|再|大家|一起|跟着|带着|和|跟|去|走|到|前往|选择|向|往|进入|进|直接|就|上楼|下楼|看看|[一二两]楼|地下|艾玛|雪莉|她们|你们|两人|、|，|,|吧|[。！!]){0,25})(?:娱乐室|图书室|医务室|惩罚室|禁闭室)/u.test(turn)?matches[0][0]:undefined;
}

// Require a current, visible action. A deputy's room change, hearsay, a promise,
// a quoted direction or the travel draft itself is never an arrival receipt.
const excluded=/录像|回放|梦中|假设|听见她说|刚才提到|回忆|以前|曾经|尚未|还没|没有|并未|从未|不曾|打算|准备|计划|正要|想去|想要|拒绝|放弃|取消|差点|远远望|隔着屏幕|短信|手机上|照片里|听说|听闻|听人说|如果|假如|[“「『"？?]/u;
const visible=l=>!l.player && !l.memory && !l.reenact && !l.procedure && !l.offstage && !l.thought && !/^\s*[*（(]/u.test(l.text);
const facts=lines=>lines.filter(l=>visible(l)&&!l.speaker).flatMap(l=>l.text.split(/[。！!\n]|(?<=[？?])/u))
  .map(s=>s.trim()).filter(s=>s&&!excluded.test(s)&&!/没(?:有)?(?:去|走|进|到|睡|跟|踏|看|来|离)|(?:还|并|始终)?未(?:曾)?(?:走|去|踏|进|离|入睡)|决定|即将|正打算|差一点|似乎|也许|或许|会不会/u.test(s));
export function reachesSleep(lines,name){
  // A plan or a progress tag alone is insufficient. Use the last completed
  // act of sleeping, not a nap or an example earlier in a long dinner reply.
  const tail=lines.filter(visible).slice(-8);
  const items=facts(tail);
  const dawnLines=tail.filter(l=>!l.speaker).flatMap(l=>l.text.replace(/『[^』]{1,10}』/gu,'').split(/[。！!\n]|(?<=[？?])/u))
    .map(s=>s.trim()).filter(s=>s&&!excluded.test(s));
  const dawn=dawnLines.some(s=>/(?:次日|第二天|翌日)清晨/u.test(s)) &&
    dawnLines.some(s=>/睁开眼|醒来|铃声|门锁/u.test(s));
  if(dawn)return true;
  for(const raw of items.slice(-5).reverse()){
    const s=name?raw.replaceAll(name,'男主'):raw;
    if(/(?:男主|他|你|主角).{0,24}(?:惊醒|醒来|睡不着|又睁开|起身开门|睡意全无|毫无睡意|迟迟未睡)/u.test(s))return false;
    const ended=/(?:入睡|睡去|睡了?过去|睡下|睡着|进入了?梦乡|沉入.{0,4}(?:梦乡|睡梦)|熟睡|酣睡)/u.exec(s);
    if(!ended)continue;
    if(/没(?:能|法)?|并未|未能|无法|不能|难以|尚未|不曾|假装|装作|装睡|差(?:点|一点)|打算|本想|想(?:着|要)?(?:睡|入睡)|正要|即将|快要|就要|将要|仿佛|以为|以便|等到|能否|要是|睡着后|睡过去后|入睡后|睡着前/u.test(s))continue;
    const subject=s.slice(0,ended.index).match(/男主|他(?!人|们)|你|主角|她|少女|艾玛|雪莉|梅露露|安安|诺亚|蕾雅/gu)?.at(-1);
    if(subject?/^(?:男主|他|你|主角)$/u.test(subject):/回到.{0,8}单间|拉上被子|闭上双眼|躺下|合眼|^沉沉|^终于/u.test(s))return true;
  }
  return false;
}
export function tourBrief(state,text){
  const s=state.progress.story;
  if(s?.dailyVersion!==1)return;
  if(!['Adv10','Adv11'].includes(s.phase) && !Object.hasOwn(tourTitles,s.phase))return;
  const choice=morningChoice(text,s.phase==='Adv10');
  if(s.away || choice==='apart')return {focus:s.phase,variant:'apart',cue:s.away?
    '玩家已经选择不随行。少女们在别处探索，别重复邀请，也别把场外见闻写给男主。顺着他的选择写，等本段时间确实过去再收场。':
    '男主明确不参加，尊重决定。女孩可以回应后自行出发，不让男主跟上、不重复纠缠。只写眼前离别和他自己的行动。'};
  if(s.phase==='Adv10'){
    const joined=choice==='join' || s.joined;
    return joined?{focus:'Adv10',cue:'第2天清晨。承接男主答应同行。艾玛已被雪莉叫醒，别重播叫早。写走廊相遇、认画和探索缘由。到商量第一站就停，具体地点留给玩家选。'}:
      {focus:'Adv10',variant:'invitation',cue:'第2天清晨。艾玛来邀男主和她、雪莉一起探索。接住他的回答，不重复敲门或擅自让他答应。她们有自己的打算，没同行就别把她们的见闻写给他。'};
  }
  const site=chosenSite(state,text);
  if(!site){
    const remaining=tourMap(state.dossier,state.progress)?.activities.map(a=>a.room).join('、');
    return {focus:'Adv11',cue:'现在是剧情探索的选点。'+(remaining?'还可选择'+remaining+'。':'')+
      '可以回应他的问题，等男主选择一处，不能自选下一站、重走已经看过的地点或擅自推进时间。'};
  }
  const variant=site==='Adv14' && s.care===null?'tourSafe':site==='Adv15' && state.progress.outing?.alisaFree?'tourReleased':'tour';
  const lastStop=places.every(([id])=>site===id || s.tour?.includes(id));
  return {focus:site,variant,...(lastStop && {lastStop}),cue:(s.phase==='Adv11'?'男主已选择去':'接着目前在')+tourTitles[site]+
    (variant==='tourSafe'?'。安安没有因此住院':variant==='tourReleased'?'。亚里沙已经解除禁闭，只看这里的环境':'')+
    '。只写这个地点的当场经历，停顿和未完的交谈可以留到下一楼。'+
    (lastStop?'这是这次同行的最后一站。走访结束后和同伴道别就停笔，时间由舞台推进。':
      '真正看完才回到选点。不罗列目的地，由地图提供选项。')+'别同时游览其他地点。'};
}
const leave=/(?:离开|走出|迈出|退出|退回)(?:了)?(?:这里|这间|房间|门口|门外|大门|中庭|娱乐室|图书室|医务室|禁闭室|惩罚室)|告别|道别|回到.{0,8}(?:走廊|过道|楼梯|大厅)|选.{0,4}下一站|结束.{0,6}(?:参观|探索|走访)/u;
const awayEnd=/(?:过去|度过|等到|到了|转眼|慢慢|很快|一直|直到).{0,12}(?:黄昏|傍晚|日落|太阳落山|晚餐)|(?:傍晚|黄昏|晚餐).{0,8}(?:已到|来临|时分|响起)|(?:她们|艾玛和雪莉).{0,9}(?:探索结束|探索完|回来了)/u;
function siteSeen(site,said,name,inside){
  const [,,re,detail]=places.find(([id])=>site===id);
  const start=inside?0:said.findIndex(raw=>{
    const s=name?raw.replaceAll(name,'男主'):raw;
    // Adv15 is a visit to the corridor. Passing the protagonist's room
    // on the way does not count as inspecting a punishment cell.
    if(site==='Adv15' && s.split(/[，,；]/u).some(part=>
      /(?:他(?!人)|男主|三人|我们|一行人|大家).{0,18}(?:拐进|转进|转入|走进|走入|进入|踏进).{0,16}(?:惩罚室|禁闭室).{0,6}(?:走廊|岔道|过道)/u.test(part) &&
      !/没|不|未|要是|绕开|绕过|而非|路过|打算|只是|想要/u.test(part)))return true;
    if(!re.test(s) || /(?:路过|经过|绕过|前往|方向|不(?:去|进|走)|没能|未能|拒绝|只是听)/u.test(s))return false;
    if(/(?:没|未|不|拒绝)(?:有|曾|能|肯|愿|想|敢)?(?:推|拉|打开|走|迈|踏|进入|到达|抵达)/u.test(s))return false;
    if(site!=='Adv15' && /门外|门口|隔着门|门前|门牌|外面|外头/u.test(s) && !/走进|迈进|踏进|进入|跨进/u.test(s))return false;
    const via=/(?:他|男主|主角|你|三人|我们|一行人|大家|一行三人).{0,20}(?:走进|踏进|推开|进入|来到|到了|走到|停在|抵达|跨进|站在|迈进|回到)/u.test(s);
    return via || /^(?:走进|进入|来到|抵达|踏进|推开|站在|一进|刚进)/u.test(s) ||
      re.test(s.slice(0,8)) && detail.test(s) && !/(?:门外|隔着门|方向|前方|还差|路过|绕过|前往)/u.test(s);
  });
  if(start<0)return {};
  const here=said.slice(start),gone=here.findIndex(s=>leave.test(s) ||
    site==='Adv15' && /(?:走回|返回|回到|上到).{0,10}(?:一层|一楼|宅邸过道|玄关大厅)/u.test(s));
  const experienced=here.slice(0,gone<0?undefined:gone+1).some(s=>detail.test(s) &&
    (site!=='Adv15' || !/(?:[0０零]号|临时单间|自己的房间)/u.test(s)));
  return {arrived:true,experienced,left:gone>=0};
}
// A camera change alone is insufficient. The writer may spread the sign,
// opening the door and the first description of the interior over three
// paragraphs. "没有拉开窗帘" negates the curtains, not entry into the room.
function roomRevealed(site,prior,line,name){
  if(site==='Adv15' || !visible(line) || line.speaker)return false;
  const [,room,,detail]=places.find(([id])=>site===id);
  const inside=['整间'+room,'这间'+room,room+'里',room+'内'].some(p=>line.text.startsWith(p));
  if(!inside && (!detail.test(line.text) || /门外|门口|隔着|远远|门缝|窗外|没看见|未见|没看到|没有|门前|退回|[「“『"]/u.test(line.text)) ||
     /以前|听说|如果|想象|据说|她说|照片|屏幕上|回忆|听闻|[？?]/u.test(line.text))return false;
  const rows=prior.slice(-6).filter(l=>visible(l) && !l.speaker);
  const at=rows.findLastIndex(l=>(l.text.includes(room) || site==='Adv14' && /(?:红)?十字(?:标志|标记|木牌|门牌|徽记)/u.test(l.text)) &&
    /门口|门前|门牌|室外|门外/u.test(l.text) &&
    !/没到|并未|路过|离开|听说|记得|如果|想象|[？?]/u.test(l.text));
  if(at<0)return false;
  const approach=rows.slice(at+1);
  if(approach.some(l=>/关上|转身离开|退回|绕开|没进去|未进去|换了|另一[扇间]|走错|取消|放弃|拒绝|隔着门|门缝里看/u.test(l.text)))return false;
  const entered=facts(approach);
  return !entered.some(l=>/转身|离开|停下|折返|退回|关上门|绕开|放弃|拒绝|(?:没|未|不)(?:有|曾|能|肯|愿|想|敢)?(?:推|拉|打开|走|迈|踏|进入)/u.test(l)) &&
    entered.some(t=>/(?:男主|他|你|三人|一行人|我们|大家).{0,35}(?:推开|拉开|走进|踏进|迈进|进入).{0,9}门/u.test(name?t.replaceAll(name,'男主'):t));
}
const entersYard=t=>/(?:来到|走进|进入|抵达|站在|到了|踏进|踏入|步入|迈进|走入).{0,8}中庭(?!门|外|的门|入口|方向)/u.test(t) &&
  !/打算|还没|没有|并未|如果|假如|回忆|准备|听说|走向|只想|通往/u.test(t);
export function tourPage(state,text,prior,line,name){
  const story=state.progress.story;
  if(story?.dailyVersion!==1 || story.away || state.progress.chapter!==chapter ||
     !(story.phase==='Adv11' || Object.hasOwn(tourTitles,story.phase)) ||
     !visible(line) || morningChoice(text,false)==='apart')return state;
  if(line.speaker){
    if(story.phase!=='Adv14' || !story.atCourtyard || story.heardIsland || line.speaker!=='典狱长' ||
       !/(?:这座|这个|这片|这儿的|来到|到达|来到了)岛/u.test(line.text) ||
       /如果|假如|未必|并非|不是|猜想|[？?]/u.test(line.text))return state;
    return {...state,progress:{...state.progress,story:{...story,heardIsland:true}}};
  }
  const site=chosenSite(state,text);
  if(!site || story.phase===site && story.inRoom && site!=='Adv14')return state;
  const said=facts([line]);
  if(site==='Adv14' && story.atCourtyard){
    if(!said.some(t=>/(?:离开|走出|退出|迈出)(?:了)?中庭|(?:回到|走回|返回).{0,10}(?:过道|走廊|医务室|牢房)/u.test(t)))return state;
    return {...state,progress:{...state.progress,story:{...story,atCourtyard:false}}};
  }
  const saw=siteSeen(site,said,name,story.phase===site);
  if(!saw.arrived && !roomRevealed(site,prior,line,name))return state;
  const inRoom=Boolean(story.inRoom || saw.experienced || !saw.arrived && siteSeen(site,said,name,true).experienced);
  const atCourtyard=site==='Adv14' && said.some(entersYard);
  if(story.phase===site && !!story.inRoom===inRoom && !atCourtyard)return state;
  return {...state,progress:{...state.progress,story:{...story,phase:site,inRoom,...(atCourtyard && {atCourtyard:true})}}};
}
const mural=/喷漆画|壁画|涂鸦|画作|画风|画面.{0,5}色彩|(?:墙|门|诺亚|隔壁).{0,18}(?:画|喷漆)|(?:幅|张|面).{0,8}画|画满|彩绘/u;
function paintingStep(story,lines,name){
  let corridor=story.inCorridor,seen=story.sawPainting,recognised=story.recognised;
  for(const line of lines){
    if(!visible(line))continue;
    for(const raw of facts([line])){
      const s=name?raw.replaceAll(name,'男主'):raw;
      if(/(?:他|男主|你|主角|三人|一行人|我们|大家).{0,38}(?:走进|来到|走出|踏上|见到|看见|站在|停在|跟着|望向|抬头|跟上|看到|沿着|推开|跨出|穿过|驻足).{0,40}(?:过道|走廊|牢房|画|房门|门口|诺亚|涂鸦)/u.test(s))corridor=true;
      if(corridor && mural.test(s))seen=true;
    }
    if(!seen || !/气球/u.test(line.text) || uncertain.test(line.text) ||
       /不是|否认|拿着|飘起|挂了|吹起|捡起|像个|仿佛|热气球|气球(?:飞|爆|破|飘)/u.test(line.text))continue;
    const identifies=/画风|画作|街头|画家|艺术家|(?:叫|认出|竟是|就是|原来是|是)[！!…，、\s「『“《]*气球|气球.{0,12}诺亚/u.test(line.text);
    if(identifies && (line.speaker==='橘雪莉' || line.speaker==='城崎诺亚' ||
      !line.speaker && /雪莉|诺亚/u.test(line.text)))recognised=true;
  }
  return {...(corridor && {inCorridor:true}),...(seen && {sawPainting:true}),...(recognised && {recognised:true})};
}
// The bundled v4 entry includes two facts about magic that a player can
// miss the night before. Store only what Noah confirmed in this branch.
export function paintingReceipt(state,text,prior,line,name){
  const s=state.progress.story;
  if(s?.dailyVersion!==1 || s.phase!=='Adv10' || s.away || s.noahAlias ||
     state.progress.chapter!==chapter || !visible(line) || line.speaker!=='城崎诺亚' ||
     !state.dossier.prisoners.Noah?.unlocked || state.book?.Profile?.Noah>=4)return state;
  const choice=morningChoice(text);
  if(choice==='apart' || (choice!=='join' && !s.joined))return state;
  const admits=line.text.split(/[。！!\n]|(?<=[？?])/u).some(t=>
    !uncertain.test(t) && !/并非|不是|否认|没叫|没有|从没|才不|开玩笑|假装|吹起|热气球|气球(?:飞|爆|破|飘)/u.test(t) &&
    /(?:我|诺亚)(?:本人)?(?:就|才)?是(?:那个|大家说的)?[『“「【《]*气球|(?:管|把)(?:我|诺亚)(?:的画)?叫(?:作|做)?[『“「【《]*气球|(?:我|诺亚)的(?:署名|艺名|笔名)(?:就)?(?:是|叫)[『“「【《]*气球|[『“「【《]*气球[』”」】》]*(?:就)?是(?:我|诺亚)(?:啊|啦|哦|呀|呢|了|的署名|的艺名|[，,~～]|$)/u.test(t));
  if(!admits || !paintingStep(s,prior,name).sawPainting)return state;
  return {...state,progress:{...state.progress,story:{...s,noahAlias:true}}};
}
// Book receipts from later scenes must not leak through a convincing quote
// in a different room. There is no implicit visit based on a camera command.
export function permitsDailyPage(state,key,text,prior,line,name){
  const s=state.progress.story;
  if(s?.dailyVersion!==1)return true;
  if(!visible(line))return false;
  const scene=key.split('.')[1];
  if(scene==='Adv09')return s.phase==='Adv09' && !!s.doorSeen;
  if(scene==='Adv10')return s.phase==='Adv10' && !s.away && s.noahAlias && state.book?.Profile?.Noah===3 &&
      (morningChoice(text)==='join' || s.joined) &&
      !!paintingStep(s,[...prior,line],name).recognised;
  if(scene==='Adv14'){
    if(s.away || morningChoice(text,false)==='apart' || chosenSite(state,text)!=='Adv14')return false;
    const said=facts(prior);
    if(!siteSeen('Adv14',said,name,s.phase==='Adv14').arrived)return false;
    return line.speaker==='典狱长' && s.atCourtyard===true;
  }
  return scene===s.phase;
}
export function tourStep(state,text,lines,report,waiting,name,openingStory=state.progress.story){
  const story=state.progress.story;
  if(!tourBrief(state,text))return;
  const choice=morningChoice(text,story.phase==='Adv10'),said=facts(lines);
  const moved=flags=>({...state.progress,story:{...story,...flags,contact:null}});
  const stay=flags=>({progress:moved(flags),day:2,period:state.dossier.globals.period});
  function gap(flags){
    // A morning tour can end at the 10:00 lock. Noon is then still free.
    // A rule, a lunch invitation or a plan on its own does not move time.
    // The warning bell has already sounded. "即将" in its announcement
    // describes the approaching inspection, not a future sound.
    const closing=facts(lines.slice(-16).map(l=>({...l,text:l.text.replace(
      /((?:传来|响起)了?.{0,10}(?:十点|10点|10:00)巡查(?:时段)?)即将(?=临近的预备(?:钟|铃))/gu,'$1')})));
    const morning=!flags.away && state.dossier.globals.period==='清晨' &&
      closing.some(t=>!/(?:想起|回想|提到|规定|昨天|早先|记得|刚才|图鉴|每[日天])/u.test(t) &&
        /(?:十点|10点|10:00).{0,16}(?:预备钟|钟声|铃声|钟响|预备铃)|清晨.{0,12}(?:同行|走访|探索).{0,12}(?:结束|收尾|落下帷幕)/u.test(t)) &&
      !said.some(t=>awayEnd.test(t) || /午后|下午|午餐后|午饭后|十二点.{0,8}已经/u.test(t));
    const lunch=morning && lines.some(l=>visible(l) && l.speaker==='樱羽艾玛' &&
      /(?:中午|十二点|12点|12:00).{0,22}一起.{0,8}(?:午饭|午餐|吃饭)/u.test(l.text) &&
      !/不能|不想|不去|昨天|明天|要是|如果|她说|本来|取消|改天/u.test(l.text));
    return {progress:moved({...flags,phase:'free',scouts:['Ema','Sherry',...(!flags.away?['Player']:[])],
      ...(lunch && {lunchInvite:true})}),day:2,period:morning?'午后':'傍晚'};
  }
  if(story.away || choice==='apart'){
    const flags={away:true,phase:'Adv11'};
    return !waiting && said.some(s=>awayEnd.test(s))?gap(flags):stay(flags);
  }
  if(story.phase==='Adv10'){
    if(choice!=='join' && !story.joined)return;
    const viewed=paintingStep(story,lines,name);
    return stay({joined:true,...viewed,
      ...(viewed.recognised && (report?.adv==='Adv11' && report.kind==='日常' || !waiting && said.some(s=>/探索|下一站|第一站/u.test(s))) && {phase:'Adv11'})});
  }
  const site=chosenSite(state,text);
  if(!site)return;
  // The room may have become active mid-floor. A departure from the
  // previous room must not close this one before the first visit.
  let observed=siteSeen(site,said,name,openingStory.phase===site);
  if(!observed.arrived && story.phase===site){
    const index=lines.findIndex((l,i)=>roomRevealed(site,lines.slice(0,i),l,name));
    if(index>=0)observed=siteSeen(site,facts(lines.slice(index)),name,true);
  }
  if(!observed.arrived)return;
  const experienced=observed.experienced || story.inRoom;
  if(!experienced && observed.left)return stay({phase:'Adv11',inRoom:false,atCourtyard:false});
  const nextQuestion=lines.some(l=>visible(l) && /(?:下一站|接下来|下一个地方).{0,10}(?:去哪|哪里|哪儿|哪一|哪边)/u.test(l.text));
  // The ward and courtyard are one outing. Leaving the ward for the
  // courtyard is a scene change, even when the next reply is still pending.
  const movingOn=site==='Adv14' && (report?.adv===site || said.some(entersYard) && waiting && !nextQuestion);
  const finished=experienced && !movingOn &&
    (observed.left || (!waiting || nextQuestion) && report?.adv==='Adv11' && report.kind==='日常');
  if(!finished)return stay({phase:site,inRoom:!!experienced});
  const tour=[...new Set([...(story.tour||[]),site])];
  const flags={phase:'Adv11',tour,inRoom:false,atCourtyard:false,...(site==='Adv14' && {visitedWard:true})};
  return tour.length===places.length?gap(flags):stay(flags);
}
