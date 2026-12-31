// The existing trial book owns the filmstrip, artwork, keyboard navigation,
// modal lifetime and profile pages. Only the current proposal lives here.
import {testimonyView,deductionDraft,testimonyDraft,testimonyLimit,testimonyError} from './manosaba-deduction.js';
import {courtStatus} from './manosaba-case-events.js';
import {bookData} from './manosaba-trial.js';

let stylesheet,entries;
function loadStyles(){
  if(stylesheet)return stylesheet;
  if(document.querySelector('style[data-manosaba-deduction]'))return stylesheet=Promise.resolve();
  const link=document.createElement('link');
  link.rel='stylesheet';
  link.href=new URL('../manosaba-deduction.css',import.meta.url).href;
  stylesheet=new Promise((resolve,reject)=>{
    link.onload=resolve;
    link.onerror=()=>{stylesheet=null;link.remove();reject(new Error('无法加载指认界面'));};
  });
  document.head.append(link);
  return stylesheet;
}

function el(tag,cls,text){
  const node=document.createElement(tag);
  node.className=cls;
  if(text!=null)node.textContent=text;
  return node;
}
function button(cls,text,click){
  const b=el('button',cls,text);
  b.type='button';
  b.onclick=click;
  return b;
}
const readable=text=>String(text||'').replace(/<[^>]*>/gu,'').replace(/\s+/gu,' ').trim();
const currentView=(branch,active)=>active===true && branch?.progress?.done?.includes('debate') && testimonyView(branch);
export const canDeduce=(branch,active)=>!!currentView(branch,active);

// The debate marker remains in history after questioning ends. At the last
// stop a trailing stage direction can also close it after the last spoken line.
export function hearingActions(branch,{ai,aiBeat,finished},language='zh'){
  const line=ai.lines[aiBeat], ja=language==='ja';
  const hearing=branch && courtStatus(branch).open;
  const opening=hearing && !branch.progress.done.includes('debate');
  const live=finished && aiBeat===ai.lines.length-1 ? ai.endDebateActive : line?.caseDebateActive;
  const active=!!hearing && line?.stageMode==='审判庭' && !line.reenact && live===true;
  const enabled=canDeduce(branch,active);
  const statement=enabled && ai.testimony;
  const verdict=statement && deductionDraft(branch,statement);
  const deduce=enabled && {id:'deduce',text:statement ? (ja?'訂正する':'修正陈述') : (ja?'結論を示す':'自主指认')};
  // Model text cannot grant an action or add alternatives to the opening.
  const choices=opening ? [] : ai.choices.filter(text=>!/^\s*\[/.test(text) &&
    !/^(开始质证|自主指认|修正陈述|申请裁决|调取核验后裁决|继续质证|尋問を始める|結論を示す|訂正する|判決を求める|取寄せて検証後に判決|尋問を続ける)$/u.test(text.trim()));
  const options=choices.map((text,index)=>({id:String(index),text}));
  if(opening)options.push({id:'cross',text:ja?'尋問を始める':'开始质证'});
  else {
    if(verdict)options.push({id:'resolve',text:branch.progress.apple==='upstairs' && branch.progress.chapter==='Act01_Chapter01' ?
      (ja?'取寄せて検証後に判決':'调取核验后裁决') : (ja?'判決を求める':'申请裁决')});
    if(deduce)options.push(deduce);
    options.push({id:'free',text:statement ? (ja?'尋問を続ける':'继续质证') : (ja?'自分の行動を書く':'写下自己的行动')});
  }
  return {opening,active,statement,verdict,deduce,choices,options};
}

// The director receives just the two public descriptions. Free-form arguments
// stay on the user's own floor, and never become part of the system message.
export function testimonyFacts(branch,proposal){
  return proposal.materials.map((id,i)=>{
    const item=entries?.Clue?.[id]?.[branch.book.Clue[id]];
    return '证物'+(i+1)+'「'+proposal.labels[i]+'」'+readable(item?.description?.zh).slice(0,248);
  }).join('\n');
}

export async function chooseDeduction({trial,branch,active,signal,language='zh',previous}){
  const view=currentView(branch,active);
  if(!view || signal?.aborted || trial.isOpen())return null;
  const [data]=await Promise.all([bookData(),loadStyles()]);
  if(signal?.aborted || trial.isOpen())return null;
  entries=data.entries;
  const local=(zh,ja)=>language==='ja'?ja:zh;
  const version=(category,id)=>category==='Profile' ?
    branch.book.Profile?.[id] ?? branch.dossier.prisoners[id]?.profile_version : branch.book.Clue[id];
  const evidenceBook={
    Profile:Object.fromEntries(view.people.map(({id})=>[id,version('Profile',id)])),
    Clue:Object.fromEntries(view.materials.map(({id})=>[id,version('Clue',id)])),
  };
  const entry=(category,id)=>entries[category]?.[id]?.[version(category,id)];
  const title=(category,id)=>{
    const names=entry(category,id)?.name;
    return readable(names?.[language] || names?.zh || id);
  };
  const name=id=>title('Profile',id);
  const item=id=>title('Clue',id);
  const ordinal=i=>local(['壹','贰'][i],['一','二'][i]);
  const notes=new Map();
  const pair=[null,null];
  let person=null,slot=0;
  if(previous){
    person=previous.person;
    previous.materials.forEach((id,i)=>{pair[i]=id;notes.set(id,previous.testimonies[i]);});
  }
  const packet=()=>testimonyDraft(branch,{person,materials:pair,testimonies:pair.map(id=>notes.get(id))});
  const presentation={
    label:local('自主指认','自主指名'),
    initial:person?'Clue':'Profile',
    selected:category=>category==='Profile'?person:pair[slot] || view.materials.find(row=>!pair.includes(row.id))?.id,
    select({category,id,detail,modal,inventory,openPage,submit}){
      delete modal.dataset.review;
      const profile=category==='Profile';
      const openSlot=i=>{
        slot=i;
        openPage('Clue',pair[i]);
        modal.querySelector('.md-testimony')?.focus({preventScroll:true});
      };
      function stamps(){
        for(const card of inventory.querySelectorAll('.mt-item')){
          const at=pair.indexOf(card.dataset.id);
          if(!profile && at>=0)card.dataset.number=ordinal(at);
          else delete card.dataset.number;
        }
      }
      stamps();
      if(profile){
        const header=el('h3','md-heading',local('指认对象','指名する人物'));
        const pick=button('mt-submit md-action',local('指认此人','指名する'),()=>{
          person=id;
          openPage('Clue');
        });
        pick.dataset.id=id;
        detail.append(header,el('div','md-profile-hint',local('选择你要指认的人，再用两件证物说明理由。','人物を選び、二つの証拠で説明する。')),pick);
        return;
      }

      // Drafts follow the evidence ID. Switching away and back restores the
      // right text, but replacing an item never copies another item's words.
      if(pair.includes(id))slot=pair.indexOf(id);
      const by=button('md-accused',person?name(person):local('选择指认对象','人物を選ぶ'),()=>openPage('Profile',person));
      by.prepend(el('span','',local('指认','指名')));
      const tabs=el('div','md-pair');
      for(let i=0;i<2;i++){
        const current=slot===i,selected=current?id:pair[i];
        const tab=button('md-slot','',()=>openSlot(i));
        tab.append(el('b','',ordinal(i)),el('span','',selected?item(selected):local('待选证物','未選択')));
        tab.setAttribute('aria-pressed',String(current));
        tab.disabled=!selected;
        tabs.append(tab);
      }
      const writing=el('div','md-writing');
      const label=el('label','md-label',local('证词','証言')+'　'+ordinal(slot));
      const meter=el('span','md-meter');
      const field=el('textarea','md-testimony');
      field.id='md-testimony';
      field.rows=4;
      field.spellcheck=false;
      field.placeholder=slot===0?local('这件证物能说明什么？','この証拠から何が分かる？'):
        local('结合第一件证物，你发现了什么？','最初の証拠と合わせて、何が分かる？');
      label.htmlFor=field.id;
      writing.append(label,meter,field);
      const notice=el('p','md-error');
      notice.setAttribute('role','status');
      const action=button('mt-submit md-action','',()=>{
        const error=testimonyError(field.value);
        if(error){notice.textContent=error;field.focus();return;}
        notes.set(id,field.value);
        pair[slot]=id;
        if(!person){openPage('Profile');return;}
        const incomplete=pair.findIndex(key=>!key || testimonyError(notes.get(key)));
        if(incomplete>=0){openSlot(incomplete);return;}
        const text=packet();
        if(!text){notice.textContent=local('请重新核对两份证词。','証言を確認してください。');return;}
        stamps();
        review(text);
      });
      action.dataset.id=id;
      action.textContent=!person?local('选择人物','人物を選ぶ'):pair[1-slot]?
        local('核对陈述','確認する'):local('记下证词','証言を記す');
      const update=()=>{
        const count=[...field.value.trim()].length;
        meter.textContent=count+' / '+testimonyLimit;
        const error=testimonyError(field.value);
        notice.textContent=count && error?error:'';
        field.setAttribute('aria-invalid',String(Boolean(count && error)));
        action.disabled=!!error;
      };
      field.value=notes.get(id)||'';
      field.oninput=()=>{notes.set(id,field.value);update();};
      field.onkeydown=e=>{if(!e.isComposing && e.key==='Enter' && (e.ctrlKey || e.metaKey)){e.preventDefault();action.click();}};
      update();
      detail.append(by,tabs,writing,notice,action);

      function review(text){
        modal.dataset.review='';
        detail.replaceChildren();
        const accused=button('md-accused',name(person),()=>openPage('Profile',person));
        accused.prepend(el('span','',local('指认','指名')));
        detail.append(accused);
        pair.forEach((key,i)=>{
          const sheet=el('section','md-sheet');
          const edit=button('md-edit',local('改写','修正'),()=>openSlot(i));
          const icon=el('img','');
          icon.src='/resource/'+entry('Clue',key).image;
          icon.alt='';
          const head=el('header','');
          const heading=el('div','');
          heading.append(el('small','',local('证物','証拠')+'　'+ordinal(i)),el('h3','',item(key)));
          head.append(icon,heading);
          const line=el('div','md-label',local('证词','証言'));
          line.append(edit);
          const words=el('p','md-words',notes.get(key).trim().replace(/\s*[\r\n]+\s*/gu,' '));
          words.tabIndex=0;
          sheet.append(head,line,words);
          detail.append(sheet);
        });
        const present=button('md-submit md-action',local('当庭陈述','証言する'),()=>submit(text));
        detail.append(present);
        present.focus({preventScroll:true});
      }
    }
  };
  const wait=trial.book(data,['Profile','Clue'],{presentation,language,evidenceBook,dismissible:true},true);
  const close=()=>trial.answer(null);
  signal?.addEventListener('abort',close,{once:true});
  try{return await wait;}
  finally{signal?.removeEventListener('abort',close);}
}
