import {playerPicture} from './manosaba-player-entry.js';

// Layout coordinates match the 1920×1080 and 1080×1920 reference boards.
// Sprite paths are relative to the module so the plugin and standalone routes agree.
const root=new URL('../assets/relationship-map/webp/',import.meta.url);
export function short(p){
  return p.name.match(/米莉亚|奈叶香|亚里沙|梅露露|月代雪$/)?.[0] || p.name.slice(-2);
}
export function el(tag,cls,text){
  const item=document.createElement(tag);
  item.className=cls;
  if(text!=null)item.textContent=text;
  return item;
}
export function image(file,cls=''){
  const img=el('img',cls);
  img.alt='';
  img.src=new URL(file+'.webp',root).href;
  return img;
}
export function button(cls,label,click){
  const btn=el('button',cls);
  btn.setAttribute('aria-label',label);
  btn.type='button';
  btn.onclick=click;
  return btn;
}
export function put(parent,item,x,y,w,h,angle=0){
  Object.assign(item.style,{position:'absolute',left:x+'px',top:y+'px',width:w+'px',height:h+'px'});
  if(angle)item.style.transform='rotate('+angle+'deg)';
  parent.append(item);
  return item;
}
export function art(parent,file,...rect){return put(parent,image(file),...rect);}
export function block(parent,cls,...rect){return put(parent,el('div',cls),...rect);}
export function type(parent,text,x,y,w,h,size,color,align='center'){
  const n=put(parent,el('span','rm-type',text),x,y,w,h);
  Object.assign(n.style,{fontSize:size+'px',color,textAlign:align,lineHeight:h+'px'});
  // Limit long names and live dialogue to their printed area.
  if(n.clientWidth && n.scrollWidth>w)n.style.fontSize=Math.floor(size*w/n.scrollWidth)+'px';
  return n;
}
export function surface(host,paint){
  let previous;
  const sheet=el('div','rm-sheet');
  host.append(sheet);
  function layout(){
    const w=host.clientWidth,h=host.clientHeight;
    if(!w || !h)return;
    const phone=w<h, width=phone?1080:1920,height=phone?1920:1080;
    Object.assign(sheet.style,{width:width+'px',height:height+'px',transform:'scale('+w/width+','+h/height+')'});
    if(phone!==previous){
      previous=phone;
      sheet.replaceChildren();
      paint(sheet,phone);
    }
  }
  const observer=new ResizeObserver(layout);
  observer.observe(host);
  layout();
  return ()=>observer.disconnect();
}
const glyphs={'−':'minus','-':'minus','+':'plus','.':'point','→':'arrow','%':'percent'};
export function digits(parent,value,x,y,height,color,max=Infinity){
  const str=String(value);
  const chars=[...str].map(c=>glyphs[c]||c);
  const widths=chars.map(c=>({point:34,plus:104,minus:100,arrow:134,percent:113}[c]||87));
  const total=widths.reduce((a,b)=>a+b,0),scale=Math.min(height/196,max/total);
  const group=block(parent,'rm-number',x-total*scale/2,y-98*scale,total*scale,196*scale);
  group.setAttribute('aria-label',str);
  let left=0;
  chars.forEach((c,i)=>{
    const item=put(group,el('i',''),(left+widths[i]/2-69)*scale,0,138*scale,196*scale);
    item.style.backgroundColor=color;
    item.style.mask='url("'+new URL('ui/digits/'+c+'.webp',root).href+'") center/contain no-repeat';
    left+=widths[i];
  });
}
const colors={affection:'#ffd03a',obsession:'#ffca49',yuri:'#f3bbd5',bond:'#ff7186',witch:'#ddbbff',ap:'#a4e4ee'};
export function meter(parent,key,label,value,x,y,w){
  const s=w/560;
  const badge=block(parent,'rm-meter',x-w/2,y-s*77,w,s*154,-3);
  badge.setAttribute('aria-label',label+value);
  badge.setAttribute('role','img');
  art(badge,'ui/meters/'+key,0,0,w,s*154);
  if(value==='？')type(badge,value,291*s,0,219*s,150*s,86*s,colors[key]);
  else digits(badge,value,401*s,77*s,124*s,colors[key],203*s);
}
export function player(parent,api,cx,cy,size){
  const n=block(parent,'rm-player',cx-size/2,cy-size/2,size,size);
  art(n,'ui/nodes/player',0,0,size,size);
  const avatar=api.player?.picture('rm-avatar') || playerPicture({},'rm-avatar');
  put(n,avatar,0,0,size,size);
  avatar.style.mask='url("'+new URL('ui/nodes/mask-player.webp',root).href+'") center/contain no-repeat';
  art(n,'ui/names/Player',130*size/512,382*size/512,252*size/512,128*size/512);
  n.setAttribute('aria-label',api.player?.name||'你');
}
export function action(parent,label,x,y,w,fn,variant='active',cls=''){
  const h=w*138/640;
  const b=put(parent,button('rm-action '+cls,label,fn),x-w/2,y-h/2,w,h,-3);
  art(b,'ui/buttons/'+variant,0,0,w,h);
  type(b,label,w*.08,0,w*.73,h,w*.078,'#fff0d8');
  b.disabled=variant==='disabled';
  return b;
}
export function flash(parent,txt,x,y,w,h,size,angle=-4){
  const tag=block(parent,'rm-flash',x-w/2,y-h/2,w,h,angle);
  type(tag,txt,14,0,w-28,h,size,'#fff0db');
}
