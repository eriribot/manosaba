(() => {
  'use strict';

  const tiers = ['', 'Ⅰ','Ⅱ','Ⅲ','Ⅳ','契'];
  const gateNames = {SECRET_30:'待交付秘密', BREAK_60:'待公开站队', TRAUMA_85:'待直面心理创伤'};
  const stages = ['旧影未动','旧影剥落','墨痕易影','荆棘合拢'];
  const expressions = {guarded:'戒备',trust:'信任',shy:'羞怯'};
  const fates = {dead:'确认死亡',sequestered:'永牢幽闭',missing:'去向待核'};
  const scriptBase = document.currentScript?.src;
  const art = {
    paper:'UI_WitchBook_1/Background_1.png', frame:'UI_WitchBook_1/PersonFrame.png',
    film:'UI_WitchBook_1/ItemSlot.png', shade:'UI_WitchBook_1/PersonOverlay.png',
    plate:'UI_Adv/NamePlateBase.png', close:'UI_Common/CloseButton_Default.png',
    left:'UI_Common/Arrow_Left.png', right:'UI_Common/Arrow_Right.png'
  };

  function make(tag, name, text) {
    const el = document.createElement(tag);
    if (name) el.className = name;
    if (text !== undefined) el.textContent = text;
    if (tag === 'button') el.type = 'button';
    return el;
  }
  function button(name, label, handler) {
    const el = make('button',name);
    el.setAttribute('aria-label',label);
    el.title = label;
    if (handler) el.addEventListener('click',handler);
    return el;
  }
  function portrait(id, expression, api, witchForm, isThumb = false) {
    const img = make('img', 'pd-portrait');
    img.alt = '';
    img.draggable = false;
    const witch = witchForm && PrisonModel.witchArt[id];
    if (witch) {
      img.src = api.asset(isThumb ? witch.thumb : witch.full);
      img.classList.add('pd-witch-art');
      img.style.setProperty('--wh', witch.h + '%');
      img.style.setProperty('--wx', String(witch.x));
      img.style.setProperty('--wy', witch.y + '%');
      return img;
    }
    img.src = new URL(id+'-'+expression+'.webp',api.expressionBase).href;
    img.classList.add('ep-expression');
    return img;
  }
  function fateMark(fate,t) {
    const mark=make('span','ep-fate-mark',t(fates[fate]));
    mark.dataset.fate=fate;
    mark.setAttribute('aria-hidden','true');
    return mark;
  }
  function setPortrait(host,id,p,api,isThumb=false) {
    const expression=PrisonModel.portraitStage(p), fate=PrisonModel.fateOf(p);
    const confined=fate==='sequestered';
    const label=confined?(id==='Yuki'?'大魔女':'魔女残骸'):expressions[expression];
    host.dataset.fate=fate;host.dataset.expression=expression;
    host.title=[api.name(id),api.t(label),fates[fate] && api.t(fates[fate])].filter(Boolean).join(' · ');
    const img=portrait(id,expression,api,confined,isThumb);
    host.append(img);
    return img;
  }
  function photoCracks() {
    const canvas = make('canvas', 'pd-cracks');
    canvas.width = canvas.height = 500;
    const c = canvas.getContext('2d');
    if (!c) return canvas;
    let seed = 89;
    const random = () => ((seed = (seed*16807)%2147483647)-1)/2147483646;
    function fissure(x,y,angle,length,width,depth) {
      c.lineWidth = width;
      c.strokeStyle = depth ? '#241328dd' : '#31203499';
      let heading = angle;
      const nodes = [];
      c.beginPath(); c.moveTo(x,y);
      for(let i=0;i<7;i++) {
        heading = angle+(random()-.5)*.75;
        x+=Math.cos(heading)*length/7; y+=Math.sin(heading)*length/7;
        c.lineTo(x,y); nodes.push([x,y]);
      }
      c.stroke();
      if(depth) for(const i of [2,4]) {
        const side = random()>.5 ? 1 : -1;
        fissure(...nodes[i],angle+side*(.43+random()*.63),length*(.24+random()*.22),width*.5,depth-1);
      }
    }
    for(let corner=0;corner<4;corner++) {
      c.save(); c.translate(corner%2 ? 500 : 0,corner>=2 ? 500 : 0);
      c.scale(corner%2 ? -1 : 1,corner>=2 ? -1 : 1);
      const stain = c.createRadialGradient(0,0,0,0,0,155);
      stain.addColorStop(0,'#251329eb');stain.addColorStop(.4,'#30213970');stain.addColorStop(1,'#29152e00');
      c.fillStyle=stain;c.fillRect(0,0,155,155);
      for(let i=0;i<6;i++) fissure(random()*22,random()*18,.16+i*.235,58+random()*76,1+random()*2.2,2);
      c.restore();
    }
    return canvas;
  }
  function nameplate(name) {
    const title = make('h2','pd-name');
    const parts = Array.from(name);
    const givenIndex = (name.startsWith('二阶堂') || name.startsWith('二階堂') || name.startsWith('城ケ崎')) ? 3 : name.startsWith('橘') ? 1 : 2;
    parts.forEach((letter,i) => {
      title.append(make('span',i===0 ? 'pd-first' : i===givenIndex ? 'pd-given' : '',letter));
    });
    return title;
  }
  function inkTitle(api) {
    const title=make('h1','pd-title',api.t('概况'));
    const canvas=make('canvas','pd-title-ink');
    canvas.setAttribute('aria-hidden','true');
    const original=new Image();
    original.onload=()=>{
      canvas.width=original.naturalWidth;canvas.height=original.naturalHeight;
      const c=canvas.getContext('2d');
      if(!c)return;
      c.drawImage(original,0,0);
      c.globalCompositeOperation='source-in';
      c.fillStyle='#211d20';c.fillRect(0,0,canvas.width,canvas.height);
    };
    original.src=api.asset('RepoPublic/UI_WitchBook_1/BookTitle@ZhHans.png');
    title.prepend(canvas);
    return title;
  }
  function drawLocket(p,api) {
    const s = PrisonModel.locketStage(p.bond_overwrite)-1;
    const text = api.t(stages[s])+' · '+api.t('羁绊归属')+' '+p.bond_overwrite;
    const el = make(s===3 ? 'button' : 'div','pd-locket');
    el.title = s===3 ? text+' · '+api.t('翻看背面私语') : text;
    el.setAttribute('aria-label',el.title);
    if(s<3) {el.tabIndex=0;el.setAttribute('role','img');}
    const pic = make('img');pic.alt='';pic.src=api.locket(s);pic.draggable=false;
    el.append(pic);
    if(s===3) {
      el.setAttribute('aria-pressed','false');
      const note = make('span','pd-private');
      note.append(make('del','',p.canon_anchor),make('span','',p.private_note));
      note.hidden=true;el.append(note);
      el.addEventListener('click',() => {
        const flip = el.getAttribute('aria-pressed') !== 'true';
        el.setAttribute('aria-pressed',String(flip));pic.hidden=flip;note.hidden=!flip;
        el.setAttribute('aria-label',flip ? api.t('合上背面私语') : el.title);
      });
    }
    return el;
  }
  function drawDivider(p,api) {
    const status=api.t(PrisonModel.obsessionLabel(p.obsession));
    const divider = button('pd-divider','察看独占欲状态');
    divider.setAttribute('aria-label',api.t('独占欲')+' · '+status);
    divider.removeAttribute('title');
    divider.setAttribute('aria-expanded','false');
    divider.style.setProperty('--ink-length',p.obsession+'%');
    divider.append(make('span','pd-inkline'),make('span','pd-diamond','◇'),make('span','pd-inkword',status));
    divider.onclick=()=>{
      const expand = divider.getAttribute('aria-expanded') !== 'true';
      divider.setAttribute('aria-expanded',String(expand));
      divider.toggleAttribute('data-dismissed',!expand);
    };
    const allowPeek = () => divider.removeAttribute('data-dismissed');
    divider.addEventListener('pointerenter',allowPeek);
    divider.addEventListener('focus',allowPeek);
    return divider;
  }
  function drawFilm(stage,state,active,api) {
    const ids = api.ids;
    const strip=make('div','pd-film');
    strip.setAttribute('role','group'); strip.setAttribute('aria-label',api.t('囚犯胶片'));
    for(const id of ids) {
      if (id === api.player?.id) {
        const tile = button('pd-tile',api.player.role+' · '+api.player.name,()=>api.select(id));
        tile.dataset.id = id;
        tile.setAttribute('aria-pressed',String(id===active));
        tile.tabIndex = id===active ? 0 : -1;
        tile.append(api.player.picture('pd-thumb'));
        strip.append(tile);
        continue;
      }
      const p=state.prisoners[id];
      const markers=[];
      if(p.lock_gate!=='NONE') markers.push('心结未解');
      const witch=PrisonModel.displayWitchFactor(p)>=80;
      const crisis=p.obsession>=75 || witch;
      if(crisis) markers.push('告急');
      if(p.archive_tier===5 || p.bond_overwrite>=90) markers.push('契');
      const mat=make('span','pd-thumb');
      setPortrait(mat,id,p,api,true);
      const tile = button('pd-tile',mat.title+(markers.length?' · '+markers.map(api.t).join('、'):''),()=>api.select(id));
      tile.dataset.id=id;tile.dataset.crisis=String(crisis);
      tile.dataset.fate=mat.dataset.fate;
      tile.setAttribute('aria-pressed',String(id===active));
      tile.tabIndex=id===active ? 0 : -1;
      if (id==='Yuki') tile.classList.add('pd-burnt');
      if(witch) mat.dataset.witch='true';
      tile.append(mat);
      if(p.lock_gate!=='NONE') tile.append(make('i','pd-wax'));
      if(markers.includes('契')) tile.append(make('span','pd-seal','契'));
      if(fates[mat.dataset.fate]) tile.append(fateMark(mat.dataset.fate,api.t));
      strip.append(tile);
    }
    const left=button('pd-film-arrow pd-prev',api.t('向左翻阅胶片'),()=>scrollByPage(-1));
    const right=button('pd-film-arrow pd-next',api.t('向右翻阅胶片'),()=>scrollByPage(1));
    function scrollByPage(dir) {
      const pitch=strip.children.length>1 ? strip.children[1].offsetLeft-strip.children[0].offsetLeft : strip.clientWidth;
      strip.scrollBy({left:dir*Math.max(1,Math.floor(strip.clientWidth/pitch))*pitch,behavior:'smooth'});
    }
    function arrows() {
      left.disabled=strip.scrollLeft<1;
      right.disabled=strip.scrollLeft+strip.clientWidth>=strip.scrollWidth-2;
    }
    strip.onscroll=arrows;
    strip.onkeydown=e=>{
      const index=ids.indexOf(e.target.closest('.pd-tile')?.dataset.id);
      if(index<0)return;
      const dest={ArrowLeft:index-1, ArrowRight:index+1, Home:0, End:ids.length-1}[e.key];
      if(dest===undefined)return;
      e.preventDefault();e.stopPropagation();const id=ids[Math.max(0,Math.min(ids.length-1,dest))];
      api.select(id);

    };
    stage.append(strip,left,right);
    requestAnimationFrame(()=>{
      if(!strip.isConnected)return;
      const tile=strip.querySelector('[aria-pressed=true]');
      strip.scrollLeft = api.filmOffset;
      if (tile) {
        if (tile.offsetLeft < strip.scrollLeft) strip.scrollLeft = tile.offsetLeft;
        if (tile.offsetLeft + tile.offsetWidth > strip.scrollLeft + strip.clientWidth)
          strip.scrollLeft = tile.offsetLeft + tile.offsetWidth - strip.clientWidth;
        if (api.focusTile) tile.focus({preventScroll:true});
      }
      arrows();
    });
  }

  window.renderDossier = function renderDossier(root,state,id,options) {
    const t = options.translate || (text => text);
    const ids = (options.ids || [...PrisonModel.ids,'Yuki']).filter(key => key === options.player?.id ||
      state.prisoners[key] && state.prisoners[key].unlocked!==false && (key!=='Yuki' || state.globals.yuki_unlocked));
    const api = {...options, t, ids, panelId:root.id || 'pd', name:options.name || (key => state.prisoners[key].name),
      expressionBase:options.expressionBase || new URL('../assets/dossier/expressions/',scriptBase),
      filmOffset:root.querySelector('.pd-film')?.scrollLeft || 0,
      focusTile:root.querySelector('.pd-film')?.contains(document.activeElement)};
    const stage=make('section','pd-dossier ep-dossier');
    for(const [key,file] of Object.entries(art))
      stage.style.setProperty('--pd-'+key,'url("'+api.asset('RepoPublic/'+file)+'")');
    root.replaceChildren(stage);
    const heading=inkTitle(api);
    const close=button('pd-close',api.backLabel || t('返回手机菜单'),()=>api.go('phone'));
    if(!ids.length) {
      stage.classList.add('pd-placeholder');
      stage.append(heading,close,make('p','pd-status',t('当前进度尚未收录人物。')));
      return {backInner:()=>false};
    }
    if(!ids.includes(id)) id=ids[0];
    const margin=make('div','pd-frame');
    if (id === api.player?.id) {
      const player = api.player;
      stage.setAttribute('aria-label',t('概况')+' · '+player.name);
      const picture = player.picture('pd-photo');
      picture.append(make('span','pd-shade'));
      const title = make('h2','pd-name ma-identity-name');
      title.title = player.name;
      title.append(player.nameplate());
      const notes = make('section','pd-player-record');
      notes.setAttribute('aria-label',player.role);
      if (api.playerView) {
        stage.dataset.subject = 'player';
        notes.append(window.ManosabaImprintPage.render(state,player,api));
      } else notes.append(make('h2','',player.role),player.fields());
      stage.append(heading,close,margin,picture,title,notes);
      drawFilm(stage,state,id,api);
      return {backInner:()=>false};
    }
    const displayName=api.name(id), p=state.prisoners[id], fate=PrisonModel.fateOf(p);
    const witchFactor=PrisonModel.displayWitchFactor(p);
    const caseText=(api.caseRecord || PrisonModel.caseRecord)(p,api.language || 'zh').trim();
    stage.dataset.fate=fate;
    stage.setAttribute('aria-label',t('概况')+' · '+displayName);
    const picture=make('div','pd-photo');
    picture.setAttribute('role','img');
    const isWitch = witchFactor>=80;
    picture.dataset.witch = String(isWitch);
    const expressionImage=setPortrait(picture,id,p,api);
    picture.setAttribute('aria-label',picture.title+' · '+t('魔女化')+' '+witchFactor+'%');
    picture.append(make('span','pd-shade'));
    if(witchFactor>=50) picture.append(photoCracks());
    if(isWitch) picture.append(make('span','pd-vignette'));
    const medals = options.medals || PrisonModel.medals;
    const currentMedal = medals[p.archive_tier - 1] || medals[0];
    const stamp = button('pd-tier',t('关系勋章')+' '+currentMedal.symbol+' · '+t(currentMedal.name)+'（'+t(currentMedal.range)+'，'+t(currentMedal.gate)+'）'+(p.lock_gate!=='NONE'?' · '+t('心结待解'):'')+' · '+t('查看四勋章含义'));
    stamp.append(make('span','',tiers[p.archive_tier]));
    stamp.dataset.locked=String(p.lock_gate!=='NONE');stamp.dataset.anchored=String(p.archive_tier===5);
    stage.append(heading,close,margin,picture,nameplate(displayName),stamp);
    if (api.player && p.watching_player && fate==='alive') {
      const danger = make('span','xp-watch',t('对你的警戒')+'　'+t('高'));
      danger.title = displayName+t('正把你视为威胁。');
      stage.append(danger);
    }
    if(fates[fate]) stage.append(fateMark(fate,t));
    let witchToggle;
    if(fate==='alive' && isWitch && PrisonModel.witchArt[id]) {
      witchToggle = button('ep-witch-switch',t('查看魔女化'));
      witchToggle.textContent=t('查看魔女化');
      witchToggle.setAttribute('aria-pressed','false');
      witchToggle.onclick=()=>{
        const show=witchToggle.getAttribute('aria-pressed')==='false';
        picture.querySelector('.pd-portrait').replaceWith(show ? portrait(id,picture.dataset.expression,api,true) : expressionImage);
        witchToggle.setAttribute('aria-pressed',String(show));
        witchToggle.textContent=t(show?'返回神情肖像':'查看魔女化');
        witchToggle.title=witchToggle.textContent;witchToggle.setAttribute('aria-label',witchToggle.textContent);
        picture.setAttribute('aria-label',show?displayName+' · '+t('魔女化形态'):picture.title);
      };
      stage.append(witchToggle);
    }

    const showTrust=api.player && fate==='alive' && (id==='Yuki'?state.globals.yuki_unlocked:p.profile_version>0);
    const score=make('div',showTrust?'pd-score pd-scores':'pd-score');
    const affection=make('div','pd-affection');
    affection.append(make('h2','',t('好感度')));
    const number=make('div','pd-number');
    if (p.affection_known === false) number.append(make('span','pd-unknown',t('尚未记录')));
    else number.append(make('strong','',String(p.affection)),make('span','',t('点')));
    affection.append(number);
    score.append(affection);
    if(showTrust){
      const trust=make('div','pd-trust'),value=make('div','pd-confidence');
      value.append(make('strong','',String(p.trust??0)),make('span','',t('点')));
      trust.append(make('h2','',t('信任')),value);
      score.append(trust);
    }
    const list=make('div','pd-records');
    const footer=make('div','pd-foot');
    footer.append(make('span','',id==='Yuki'?t('隐藏档案')+' · '+displayName:t('囚犯编号')+' '+p.prisoner_no));
    const actions=make('div','pd-foot-actions');
    const medalBtn=button('pd-notes',t('查看四勋章含义'));
    const notes=button('pd-notes',t('翻阅档案附记'));
    notes.dataset.notes = '';
    actions.append(medalBtn,notes);
    footer.append(actions);
    let mode='recent';
    function renderPanel(nextMode) {
      mode = nextMode;
      notes.textContent = t(mode==='notes' ? '返回变化' : '档案附记')+(mode==='notes'?' ‹':' ›');
      medalBtn.textContent = t(mode==='medals' ? '返回变化' : '四勋章')+(mode==='medals'?' ‹':' ›');
      notes.setAttribute('aria-expanded',String(mode==='notes'));
      medalBtn.setAttribute('aria-expanded',String(mode==='medals'));
      stamp.setAttribute('aria-expanded',String(mode==='medals'));
      list.replaceChildren();
      if(mode==='notes') {
        const mentalState = gateNames[p.lock_gate] || (p.gates_cleared===3 ? '已敞开心扉' : '暂无阻隔');
        const bio = PrisonModel.characterState(id,p);
        const headRow = make('div','pd-panel-head');
        headRow.append(make('h2','',t('档案附记')),make('span','pd-panel-sub',t('旧日羁绊')+'：'+(api.anchor?.(p.canon_anchor) || p.canon_anchor)));
        if (api.visit && fate==='alive') {
          const visit = button('pd-notes pd-visit',t('探视'),()=>api.visit(id));
          visit.textContent = t('探视')+' ›';
          headRow.append(visit);
        }
        list.append(headRow);
        if ((fate==='sequestered' || fate==='missing') && caseText) {
          const origin=make('div','pd-mood pd-book-origin');
          origin.append(make('strong','',t('处境记录')),make('p','',caseText));
          list.append(origin);
        }
        const summary = make('div','pd-summary-grid');
        for(const [label,value] of [
          ['心结',t(mentalState)],
          ['魔女化',witchFactor+'% · '+t(fate==='sequestered'?(id==='Yuki'?'大魔女':'魔女残骸'):bio.witchStage)],
          ['羁绊归属',p.bond_overwrite+' · '+t(stages[PrisonModel.locketStage(p.bond_overwrite)-1])],
          ['秘密',p.confided_secrets.length?p.confided_secrets.join('、'):t('尚未吐露')]
        ]) {
          const cell=make('div','pd-summary-cell');
          cell.append(make('span','',t(label)),make('strong','',value));
          summary.append(cell);
        }
        list.append(summary);
        const moods = [
          [t('心动')+' · '+t(bio.flutterStage),bio.flutter,'flutter'],
          [t('嫉妒')+' · '+t(bio.jealousyStage),bio.jealousy,'jealousy'],
          [t('魔女化')+' · '+bio.magic,bio.witch,'witch']
        ];
        for(const [tag,copy,kind] of moods) {
          const card=make('div','pd-mood');
          card.dataset.kind=kind;
          card.append(make('strong','',tag),make('p','',copy));
          list.append(card);
        }
        const entry = api.profile?.(id);
        if (entry) {
          const original = make('div','pd-mood pd-book-origin');
          original.append(make('strong','',t('人物档案')),make('p','',entry));
          list.append(original);
        }
      } else if(mode==='medals') {
        const headRow = make('div','pd-panel-head');
        headRow.append(make('h2','',t('关系勋章说明')),make('span','pd-panel-sub',t('红杠＝心结待解')));
        list.append(headRow);
        for(const item of medals) {
          const row=make('div','pd-medal-row');
          row.dataset.current=String(item.tier===p.archive_tier);
          row.dataset.reached=String(item.tier<=p.archive_tier);
          row.dataset.final=String(item.tier===5);
          const glyph=make('span','pd-medal-glyph',item.symbol);
          const body=make('div','pd-medal-body');
          body.append(make('strong','',t(item.name)+' '),make('small','',t(item.range)+'　'),make('span','',t(item.desc)));
          row.append(glyph,body);
          list.append(row);
        }
      } else {
        const recent=make('h2','',t('最近变化'));
        if(showTrust){
          const head=make('div','pd-panel-head');
          const metrics=[t('对你的警戒')+' '+(p.vigilance??(p.watching_player?60:30)),
            t('独占欲')+' '+p.obsession];
          head.append(recent,make('span','pd-panel-sub pd-social',metrics.join(' · ')));
          list.append(head);
        }else list.append(recent);
        if(!p.recent_changes.length)list.append(make('p','pd-empty',t('尚无记录')));
        for(const event of p.recent_changes.slice(0,4)) {
          const row=make('div','pd-log');
          row.dataset.kind=event.kind;
          const delta=make('span','pd-delta',event.delta);
          const linked=/^(信任|好感) (\+\d+) · 连带(好感|信任) (\+\d+)$/u.exec(event.delta);
          if(linked){
            const [,direct,main,other,bonus]=linked;
            delta.replaceChildren(t(direct)+' '+main,make('small','pd-linked',t('连带')+t(other)+' '+bonus));
          }
          row.append(make('span','',event.text),delta);list.append(row);
        }
      }
      list.scrollTop=0;
    }
    notes.onclick=()=>renderPanel(mode==='notes'?'recent':'notes');
    medalBtn.onclick=stamp.onclick=()=>renderPanel(mode==='medals'?'recent':'medals');
    renderPanel('recent');
    const locket = drawLocket(p,api), divider = drawDivider(p,api);
    stage.append(score,locket,divider,list,footer);
    let returnCase;
    if(fate==='dead') {
      const panel=make('section','ep-case'), info=make('dl','ep-case-data');
      panel.setAttribute('aria-label',t('案件档案'));
      info.append(make('dt','',t('案件状态')),make('dd','',t('确认死亡')),make('dt','',t('死因记录')),make('dd','',caseText || t('死因待补录')));
      const source=p.case_record?.source;
      if(caseText && typeof source==='string' && source) {
        const profile=/^Profile\.[\w]+\.(\d+)$/.exec(source);
        const scene=/^(\d{2})(\d{2})(Adv|Trial)(\d+)_/.exec(source);
        let reference=t('原作剧情');
        if(profile) reference=t('原作图鉴 · 人物记录')+' '+profile[1];
        if(scene) reference='第'+Number(scene[1])+'幕 第'+Number(scene[2])+'章 · '+t(scene[3]==='Trial'?'魔女审判':'剧情')+' '+Number(scene[4]);
        const citation=make('dd','ep-case-source',reference);
        citation.title=source;
        info.append(make('dt','',t('记录出处')),citation);
      }
      const archive=button('ep-case-switch',t('生前档案'),()=>setArchive(true));
      archive.textContent=t('生前档案')+' ›';
      returnCase=button('ep-return-case',t('返回案件'),()=>setArchive(false));
      returnCase.textContent='‹ '+t('返回案件');
      function setArchive(open) {
        stage.dataset.caseView=open?'archive':'case';
        panel.hidden=open;returnCase.hidden=!open;
        (open?returnCase:archive).focus({preventScroll:true});
      }
      panel.append(make('h2','',t('案件档案')),info,archive);
      list.before(panel);footer.prepend(returnCase);
      stage.dataset.caseView='case';returnCase.hidden=true;
    }
    drawFilm(stage,state,id,api);
    return {
      backInner() {
        if (witchToggle?.getAttribute('aria-pressed') === 'true') {
          witchToggle.click();witchToggle.focus({preventScroll:true});
        } else if (locket.getAttribute('aria-pressed') === 'true') {
          locket.click();
          locket.focus({preventScroll:true});
        } else if (divider.getAttribute('aria-expanded') === 'true') {
          divider.setAttribute('aria-expanded','false');
          divider.focus({preventScroll:true});
          divider.setAttribute('data-dismissed','');
        } else if (mode !== 'recent') {
          const previous = mode === 'notes' ? notes : medalBtn;
          renderPanel('recent');
          previous.focus({preventScroll:true});
        } else if (returnCase && !returnCase.hidden) {
          returnCase.click();
        } else return false;
        return true;
      }
    };
  };
})();
