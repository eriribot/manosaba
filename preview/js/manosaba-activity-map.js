import {bookData} from './manosaba-trial.js';
import {PrisonModel} from './manosaba-prison-model.js';
import {dateLabel} from './manosaba-story-time.js';
import './manosaba-ritual-pins.js';

// Confirming an investigation requests a scene. Daily activities remain drafts.
// progress belongs to the subsequent scene, never to this overlay.
const areas={娱乐室:'RecreationRoom',图书室:'Library',会客厅:'Lounge',食堂:'MessHall',庭院:'Courtyard',中庭:'Courtyard',牢房:'BasementHallway',医务室:'Infirmary',淋浴房:'Showers',玄关大厅:'EntranceHall',招待所:'FrontGuesthouse',围墙:'Wall',湖边:'Lake',花田:'FlowerFields',画室:'NoahStudio',惩罚室外:'SolitaryConfinement'};
const floors={F1_1:'1F',F2_1:'2F',F2_2:'2F',B1_1:'B1F'};
const asset=path=>'/resource/'+path;

function el(tag,css,text) {
  const n=document.createElement(tag);
  n.className=css;
  if (text!=null) n.textContent=text;
  return n;
}
function button(label,css,action) {
  const n=el('button',css,label);
  n.type='button';
  n.onclick=action;
  return n;
}
function portrait(id,state) {
  const img=el('img','ma-map-face');
  img.alt=''; img.draggable=false;
  const expression=PrisonModel.portraitStage(state.prisoners[id]);
  img.src=new URL('../assets/dossier/expressions/'+id+'-'+expression+'.webp',import.meta.url).href;
  img.onerror=()=>img.remove();
  return img;
}
const special=a=>a.id.startsWith('memory.');
function bondMark() {
  const mark=el('span','ma-map-alert','!');
  mark.setAttribute('aria-hidden','true');
  return mark;
}

export function investigationProgress({activities,complete}) {
  const sites=activities.filter(a=>a.id!=='court');
  if (complete) return '查证完毕 · 前往候庭';
  return sites.length ? '已查 '+sites.filter(a=>a.done).length+' / '+sites.length+' 处' : '等待下一步';
}

// A receipt is just a view of this line's local discoveries. Inspecting a room
// here never re-enters a map node, spends AP or creates a new chat message.
export function investigationReport({notes},openBook,listen){
  const panel=el('section','ma-investigation-report');
  panel.setAttribute('aria-label','本次查证记录');
  const title=el('header','ma-report-heading');
  title.append(el('h2','','查证记录'),el('span','',notes.length+' 处回报'),el('b','','已核对'));
  const body=el('div','ma-report-body'),rooms=el('nav','ma-report-rooms');
  rooms.setAttribute('aria-label','查阅地点');
  const entry=el('article','ma-report-entry');
  entry.tabIndex=0;
  entry.setAttribute('aria-live','polite');
  function select(note){
    for(const [i,item] of Array.from(rooms.children).entries())item.setAttribute('aria-pressed',String(note===notes[i]));
    entry.replaceChildren(el('h3','',note.room+(note.testimony?' · 证言':' · 记录')));
    if(note.labels.length)entry.append(el('p','',note.labels.join('、')));
    if(note.statement)entry.append(el('p','',note.statement));
    entry.scrollTop=0;
  }
  for(const note of notes){
    const place=button(note.room,'ma-report-place',()=>select(note));
    if(note.testimony)place.append(el('small','','证言'));
    rooms.append(place);
  }
  select(notes.find(n=>n.testimony) || notes[0]);
  body.append(rooms,entry);
  const actions=el('footer','ma-report-actions');
  actions.append(button('翻阅手册','ma-report-book',openBook),button('听集合广播','ma-report-listen',listen));
  panel.append(title,body,actions);
  return panel;
}

export function createActivityMap(back,close) {
  const panel=el('section','ma-menu-screen ma-activities');
  panel.id='ma-activities';
  panel.hidden=true;
  panel.setAttribute('role','dialog');
  panel.setAttribute('aria-modal','true');
  let revision=0, cancelSelection, paging;

  async function show({calendar,chooseActivity,state},actor) {
    const token=++revision;
    const {day,period,ap,canSkip,skipWarning,upcoming}=calendar;
    const dawn=upcoming?.day===day?'清晨':'明早';
    const checking=calendar.mode==='查证',tour=calendar.mode==='剧情探索';
    // Replace the ordinary visit before filtering by room or person. Keep
    // the calendar intact for older bookings and the exact draft validation.
    const bonds=new Map(calendar.activities.filter(special).map(a=>[a.actor,a]));
    const activities=checking || !bonds.size ? calendar.activities :
      calendar.activities.filter(a=>!bonds.has(a.actor) || bonds.get(a.actor)===a);
    panel.classList.toggle('ma-investigation',checking);
    panel.setAttribute('aria-label',checking?'查证地图':tour?'剧情探索地图':'自由行动地图');
    if (checking || tour) actor=undefined;
    // Appointments preview the booked morning. Investigation always shows
    // the current reached beat, never the date of the next free slot.
    const time=checking?state?.globals:calendar;
    const date=dateLabel(time?.day);
    const moment=[checking?investigationProgress(calendar):'第'+day+'天 · '+period,
      date && date+(checking?' · '+time.period:'')].filter(Boolean).join('　');
    const exit=button('','ma-screen-close',back);
    exit.setAttribute('aria-label','返回');
    const header=el('header','ma-map-heading');
    header.append(el('h1','',checking?'现场查证':tour?'剧情探索':upcoming?dawn+'安排':'自由行动'),el('span','',moment));
    if (!checking) header.append(el('strong','',tour?'余 '+activities.length+' 处':ap+' AP'));
    const map=el('div','ma-map-plan'),tabs=el('nav','ma-map-tabs');
    const side=el('section','ma-map-paper'),footer=el('footer','ma-map-footer');
    const hint=el('p','ma-map-hint',checking ? '选择地点，确认后生成现场剧情。查证不消耗行动点。' :
      tour?'和艾玛、雪莉一起走访。每次选一处，也可以告诉她们你想离队。':upcoming?'已散庭。'+dawn+'放风 1 AP，写入草稿不扣点。':'看地图和闲聊免费。活动结束后消耗 1 AP。');
    const recommended=calendar.recommendation;
    if(!checking && !tour && recommended && activities.some(a=>a.room===recommended.room && !a.bond)){
      hint.textContent=(upcoming?dawn:'')+'推荐 '+recommended.label+' · '+recommended.room+'　活动结束扣 1 AP';
    }
    footer.append(hint);
    if(checking && calendar.canCollect){
      const group=el('div','ma-investigation-actions');
      const count=activities.filter(row=>!row.done).length;
      hint.textContent='余 '+count+' 处 · 查证不消耗行动点。';
      for(const [mode,title,detail] of [['brief','分头搜查','阅读全案简报'],['skip','跳过调查','直接收录 · 免生成']]){
        const action=button('','ma-map-sweep',()=>{
          if(token!==revision || action.disabled)return;
          action.disabled=true;
          if(chooseActivity(mode))close();
          else hint.textContent='进度已变化，请重新打开地图。';
        });
        action.dataset.action=mode;
        action.append(el('strong','',title),el('span','',detail));
        group.append(action);
      }
      footer.append(group);
    }else if(checking && calendar.divergent)hint.textContent='现场已经改变，请按本次见闻逐处核对。';
    panel.replaceChildren(header,exit,map,tabs,side,footer);
    let room, floorId, data, selected;
    const secondFloor=activities.some(a=>a.room==='画室')?'F2_2':'F2_1';
    const levels=Object.keys(floors).filter(f=>checking ? activities.some(a=>a.floor===f) : !f.startsWith('F2') || f===secondFloor);
    const floorOf=name=>checking ? activities.find(a=>a.room===name)?.floor : levels.find(f=>data?.maps[f]?.areas[areas[name]]);
    const title=id=>state.prisoners[id]?.name || id;
    const options=()=>activities.filter(a=>actor ? a.actor===actor : !room || a.room===room);
    const pick=(target,level)=>{
      actor=undefined;room=target;floorId=level || floorOf(target) || floorId;draw();
    };
    const detail=(a,trigger)=>{
      const skip=a.id==='skip';
      if (checking && (a.done || token!==revision)) return;
      if (checking) {
        selected=a.id;
        floorId=a.floor;
        if (data) drawSheet();
      }
      const heading=el('h2','',a.label);
      const desc=el('p','ma-map-desc',skip ? skipWarning :
        (upcoming && a.id!=='wake'?'回房休息，'+dawn+'放风时赴约。':'')+
        (a.task && !a.description.startsWith(a.task)?a.task+'。':'')+a.description);
      const cancel=button('返回选择','ma-map-cancel',back);
      const send=button(checking ? '前往查证' :
        skip ? '确认快进，写入草稿' : '写入行动草稿','ma-map-send',()=>{
        if (token!==revision || send.disabled) return;
        send.disabled=true;
        if (chooseActivity(a.id)) close();
        else {
          hint.textContent='当前进度已变化，请返回舞台重新打开地图。';
        }
      });
      const confirm=el('div','ma-map-confirm');
      if (a.actor) confirm.append(portrait(a.actor,state));
      confirm.append(heading,el('strong','',checking ? [floors[a.floor],a.room,'确认后直接生成'].filter(Boolean).join(' · ') :
        tour ? moment+' · 剧情探索' : skip ? (upcoming?'散庭后':moment)+' · 将放弃以下时段与活动' :
        [a.room,a.actor && title(a.actor),a.cost+' AP'].filter(Boolean).join(' · ')),desc,cancel,send);
      if (special(a)) {
        // A rescue or a promise may have its own deadline in this slot.
        const other=calendar.activities.filter(b=>b.actor===a.actor && !/^(?:visit|confide|memory)\./.test(b.id));
        if (other.length) {
          const group=el('div','ma-map-other');
          group.append(el('strong','','其他行动'));
          for (const option of other) {
            const choice=button(option.label,'ma-map-item',()=>detail(option,trigger));
            choice.dataset.action=option.id;
            choice.disabled=option.cost>ap;
            choice.append(el('b','',option.cost+' AP'));
            group.append(choice);
          }
          confirm.append(group);
        }
      }
      paging?.disconnect();
      side.replaceChildren(confirm);
      cancelSelection=()=>{
        cancelSelection=undefined;
        draw();
        const target=trigger?.dataset.room ? [...map.querySelectorAll('[data-room]')].find(n=>n.dataset.room===trigger.dataset.room) :
          [...panel.querySelectorAll('[data-action]')].find(n=>n.dataset.action===trigger?.dataset.action);
        (target || exit).focus({preventScroll:true});
      };
      cancel.focus({preventScroll:true});
    };
    if (!checking && !tour && canSkip) {
      const skip=button('跳至下一案  »','ma-map-skip',event=>detail({id:'skip',label:'跳至下一案'},event.currentTarget));
      skip.dataset.action='skip';
      footer.append(skip);
    }
    function draw() {
      cancelSelection=undefined;
      selected=undefined;
      const titleBar=el('div','ma-map-title');
      titleBar.append(el('h2','',checking ? '查证地点' : actor ? title(actor) : room || (tour?'选择下一站':'可选行动')));
      if (actor || room) titleBar.append(button('全部','ma-map-all',()=>pick()));
      const list=el('div','ma-map-list');
      if (actor || room) list.setAttribute('aria-live','polite');
      const shown=options().sort((a,b)=>checking ? Number(!!a.done)-Number(!!b.done) : Number(special(b))-Number(special(a)));
      for (const action of shown) {
        const item=button('','ma-map-item',event=>detail(action,event.currentTarget));
        item.dataset.action=action.id;
        item.disabled=checking ? !!action.done : action.cost>ap;
        if (checking) item.dataset.visited=String(!!action.done);
        if (action.actor) item.append(portrait(action.actor,state));
        const copy=el('span','ma-map-copy');
        const name=action.actor && title(action.actor);
        if (checking) copy.append(el('small','',floors[action.floor]),el('strong','',action.id==='court'?'候庭':action.room));
        else if (tour) copy.append(el('strong','',action.room));
        else copy.append(el('strong','',action.label),
          el('small','',[action.room,action.task || (name && !action.label.includes(name) && name)].filter(Boolean).join(' · ')));
        if (!checking && special(action)) {
          item.classList.add('ma-map-special');
          const bond=el('small','ma-map-memory',name+' · 特别羁绊');
          bond.prepend(bondMark());
          copy.prepend(bond);
        } else if (action.actor && state.prisoners[action.actor]?.lock_gate!=='NONE') {
          copy.append(el('small','ma-map-memory','心结待解'));
        }
        item.append(copy,el('b','',checking ? action.done?'已查':'前往' : tour?'前往':action.cost+' AP'));
        list.append(item);
      }
      if (!shown.length) list.append(el('p','ma-map-desc',checking ? '当前没有可前往的查证地点。' :
        actor ? '这个时段她没有空。' : '这个时段没有可选行动。'));
      // On touch screens the scrollbar disappears when idle. Keep a page turn
      // visible on long lists without covering the last action.
      const turn=button('','ma-map-turn',()=>{
        if (turn.dataset.up==='true') list.scrollTop=0;
        else {
          const edge=list.scrollTop+list.clientHeight;
          const next=[...list.children].find(item=>item.offsetTop+item.offsetHeight>edge+1);
          list.scrollTop=next?.offsetTop ?? edge;
        }
        updateTurn();
      });
      function updateTurn() {
        const end=list.scrollHeight-list.clientHeight;
        turn.hidden=end<=1;
        const up=list.scrollTop>=end-1;
        turn.dataset.up=String(up);
        turn.setAttribute('aria-label',checking ? up?'回到地点列表顶部':'查看更多地点' : up?'回到行动列表顶部':'查看更多行动');
      }
      paging?.disconnect();
      side.replaceChildren(titleBar,list,turn);
      list.addEventListener('scroll',updateTurn);
      paging=new ResizeObserver(updateTurn);
      paging.observe(list);
      updateTurn();
      if (data) drawSheet();
    }
    function drawSheet() {
      tabs.replaceChildren();
      for (const f of levels) {
        if (!data.maps[f]) continue;
        const tab=button(floors[f],'ma-map-tab',()=>pick(undefined,f));
        tab.dataset.floor=f;
        tab.setAttribute('aria-pressed',String(f===floorId));
        if (!checking && f!==floorId && activities.some(a=>special(a) && floorOf(a.room)===f)) {
          tab.append(bondMark());
          tab.setAttribute('aria-description','有特别羁绊');
        }
        tabs.append(tab);
      }
      const floor=data.maps[floorId];
      if (!floor) {map.textContent='可从右侧选择地点。';return;}
      const [left,top,width,height]=floor.box;
      const sheet=el('img','ma-map-sheet');
      sheet.src=asset(floor.image);
      sheet.alt=floors[floorId]+' 平面图';
      map.style.aspectRatio=width+'/'+height;
      map.replaceChildren(sheet);
      if (checking) {
        // The court can be both a completed investigation site and the new
        // destination. Give the single pin to the action still available.
        const sites=new Map();
        for (const a of activities) {
          if (a.floor===floorId && (!sites.has(a.area) || !a.done)) sites.set(a.area,a);
        }
        for (const a of sites.values()) {
          const box=floor.areas[a.area];
          if (!box) continue;
          const [x,y,w,h]=box;
          const pin=button('','ma-map-pin',event=>detail(a,event.currentTarget));
          pin.dataset.room=a.room;
          pin.dataset.area=a.area;
          pin.dataset.visited=String(!!a.done);
          pin.disabled=!!a.done;
          pin.setAttribute('aria-label',a.room+(a.done?'（已查）':''));
          pin.setAttribute('aria-pressed',String(selected===a.id));
          // Outdoor exits are beyond the cropped sheet in the native layout.
          pin.style.left=Math.max(8,(x+w/2-left)*100/width)+'%';
          pin.style.top=((y+h/2-top)*100/height)+'%';
          pin.append(el('span','ma-map-room',a.room));
          map.append(pin);
        }
        return;
      }
      for (const area of new Set(activities.map(a=>a.room))) {
        const box=floor.areas[areas[area]];
        if (!box) continue;
        const [x,y,w,h]=box;
        const here=activities.filter(a=>a.room===area);
        const actors=[...new Set(here.map(a=>a.actor).filter(Boolean))];
        const pin=button('','ma-map-pin',()=>pick(area));
        pin.dataset.room=area;
        pin.setAttribute('aria-label',[area,...actors.map(title)].join(' · '));
        pin.setAttribute('aria-pressed',String(actor ? actors.includes(actor) : room===area));
        pin.style.left=Math.max(8,(x+w/2-left)*100/width)+'%';
        pin.style.top=((y+h/2-top)*100/height)+'%';
        if (actors.length) {
          const faces=el('span','ma-map-faces');
          const featured=here.filter(special).map(a=>a.actor);
          // Keep the invitation visible even in rooms with a +N overflow.
          if (featured.length) {
            pin.setAttribute('aria-description',featured.map(title).join('、')+' · 特别羁绊');
            actors.sort((a,b)=>Number(featured.includes(b))-Number(featured.includes(a)));
          }
          for (const id of actors.slice(0,4)) {
            const badge=ManosabaRitualPins.badge(id,asset);
            badge.dataset.id=id;
            if (featured.includes(id)) badge.append(bondMark());
            faces.append(badge);
          }
          if (actors.length>4) {
            const more=el('b','','+'+(actors.length-4));
            if (featured.length>4) more.append(bondMark());
            faces.append(more);
          }
          pin.append(faces);
        }
        pin.append(el('span','ma-map-room',area));
        map.append(pin);
      }
      if (!map.querySelector('.ma-map-pin')) map.append(el('p','ma-map-empty','这层暂无活动'));
    }
    // Keep the action list usable when the optional handbook image is missing.
    draw();
    try { data=await bookData(); }
    catch {
      if (token===revision) map.textContent='地图暂未载入，仍可从右侧选择行动。';
      return;
    }
    if (token!==revision) return;
    const target=checking ? activities.find(a=>!a.done) : options().find(special) ?? options().find(a=>a.actor) ?? options()[0];
    floorId ||= floorOf(target?.room) || levels[0] || 'F1_1';
    if (!cancelSelection) draw();
    else if (checking) drawSheet();
  }
  return {panel,show,hide(){revision++;cancelSelection=undefined;paging?.disconnect();paging=undefined;panel.replaceChildren();},
    backInner(){if (!cancelSelection) return false;cancelSelection();return true;}};
}
