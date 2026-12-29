import {caseEvents} from '../manosaba-case-event-data.js';
import {investigationMaps} from '../manosaba-investigation-data.js';
import {investigationScene} from '../manosaba-investigation-scenes.js';
import {freeInvestigationSite,investigationLocation} from '../manosaba-investigation-stop.js';
import {investigationTarget} from './targets.js';

const nextRoom=/^(?:去往|前往|走向|赶往|来到|抵达|进入|走进|回到|返回|赶到|走到|站在|蹲在|停在|守在|去|回|到|在|留在|往)(?:(?:B1F|[12]F|地下[1一]层|[一二12]楼)的?)?/iu;
const action=/^(?:拍|按下快门|照相|留影|勘查|勘验|查验|查找|搜查|搜索|调查|查证|翻查|查看|察看|翻找|检查|核对|核实|放大|对照|比对|拾起|捡起|捡走|收好|取下|收集|打开|接收|收下|保存|下载|收取|点开|接过|记录|辨认|取出|翻阅|阅读|查看|打量|确认|拿起|找到|取走|取回|提取|拿到|找出|询问|问清|打听|取证)/u;
const deferred=/^(?:把|给|为|对准|将|向|针对|对|从|拿着|拿出|掏出|举起|用|蹲下|低头|走近|靠近|弯腰|俯身|伸手|退到)/u;
const invalid=/开庭|庭审|审判开始|自动完成|一键|拿完|全(?:部|都|拿|收|查)|所有证|(?:不|没|未|别)(?:敢|愿|想|能|再|去|打算|要|用)?(?:拍|收|拿|看|检查|调查|搜|捡|取|打开|放大|继续)|想象|想起|是否|假装|打听到|谈起|聊起|讨论|转述|记录里|梦到|翻看相册|查看相册|听见|看到她|看着她|(?:让|请|叫).{0,8}(?:去|拿|拍|搜|查)|(?:替我|帮我|还没|并未|未遂|没有|没能)|(?:结果|报告|记录|进度)如何/u;
const cleanStart=part=>part.replace(/^(?:我|男主角?|主角)?(?:先|再次|再|就|直接|现在|马上|立刻|继续|仔细|认真|重新|接着|顺手|随后|蹲下|低头|俯身|弯下腰|弯腰|伸手|趁机|小心地?)*/u,'');

// Restrict the subject to the player's own action clause. For example,
// "我去湖边，艾玛捡起发带" establishes a destination but is not a pickup.
function clauses(location){
  const {text,target}=location;
  let body=text;
  if(target){
    const first=body.indexOf(target);
    const prefix=body.slice(0,first);
    if(!prefix.replace(nextRoom,''))body=body.slice(first+target.length).replace(/^(?:门口|附近|里面|那边|这里|那里|里|内|处)/u,'');
    else if(!action.test(prefix) && !deferred.test(prefix))return [];
  }
  const parts=body.replace(/(对准[^，,。；;！!]{1,24})[，,](?:我)?(?=按下(?:了)?快门)/gu,'$1')
    .split(/[，,。；;！!]/u).map(cleanStart)
    .filter(s=>!/(?:先前|刚刚|已经)?拍(?:下|摄|好|到|过|完)的|(?:不|没|未)按下|(?:看|检查|核对)相册/u.test(s));
  return parts.filter(part=>action.test(part) || deferred.test(part) &&
    /(?:拍|照相|留影|按下快门|核对|检查|打听|取证|收好|保存|记下|放大|拾起|捡起|取出|核实|辨认|查看|调查)/u.test(part));
}

function selectedAction(state,route,location){
  const events=caseEvents[state.progress.chapter].events;
  const actions=clauses(location);
  const selected=[];
  for(const key of route.events){
    const event=events[key],target=investigationTarget(event);
    if(!target)continue;
    const {subject,label,requiresAction}=target;
    if(actions.some(s=>(subject.test(s)||s.includes(label)) && (!requiresAction || requiresAction.test(s))))
      selected.push({key,event,target});
  }
  if(selected.length!==1)return;
  const {key,event,target}=selected[0],{category,id,version}=target;
  if(state.progress.done.includes(key) || (state.book?.[category]?.[id]??0)!==version-1)return;
  if(event.requires.some(k=>!state.progress.done.includes(k) && !(k==='review' && route.events.includes(k))))return;
  return selected[0];
}

export function freeAction(state,view,turn,scene){
  if(!view || view.divergent || view.complete)return;
  const location=investigationLocation(view,turn,scene,true);
  if(!location || invalid.test(location.text))return;
  const {site,places}=location;
  // A generic cell background might be the player's own cell.
  if(!places.length && site.room!==scene)return;
  const {chapter,done}=state.progress;
  const route=investigationMaps[chapter].nodes[site.id];
  const choice=selectedAction(state,route,location);
  const interview=!route.events.length && clauses(location).some(s=>/^(?:询问|问清|打听|核对.{0,7}(?:证言|说法|口供|行踪))/u.test(s));
  if(!choice && !interview && !freeInvestigationSite(view,turn,scene))return;
  const beats=[];
  if(interview)beats.push(...investigationScene(route,state));
  else if(route.events.includes('review') && !done.includes('review') &&
    (!choice || choice.event.requires.includes('review'))){
    const review=investigationScene(route,state).find(row=>row.events.includes('review'));
    if(review)beats.push(review);
  }else if(site.room!==scene)beats.push({speaker:'',text:'来到'+site.room+'，停下脚步。',events:[]});
  const plan={...site,source:route.source,beats,free:true,complete:interview};
  if(interview)plan.focus='只核对当地的证言，不取得新物品。';
  else if(!choice)plan.focus='只写到场和当下的反应，等玩家指定调查对象。不替玩家寻找、拍摄或领取物品。';
  else{
    const {key,target}=choice;
    plan.focus='本次只做一件事。'+target.method+'。只写「'+target.label+'」的取得过程，在操作完成处停下。';
    plan.receipt={events:[key],text:'魔女手册已'+(target.version>1?'更新':'收录')+'「'+target.label+'」。'};
    // No total-count shortcut. Other stops can have unrelated evidence,
    // and revisiting a partial stop must not skip any unexamined objects.
    plan.complete=route.events.every(k=>k===key || done.includes(k) || beats.some(b=>b.events.includes(k)));
  }
  return plan;
}
