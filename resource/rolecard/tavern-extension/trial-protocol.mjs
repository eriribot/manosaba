// V2 is kept separate from the installed v1 pair format until the host
// negotiates support. The caller rechecks ownership against its active beat.
export const trialChoiceLimit=4096;
const actionKeys='action,caseBeat,chapter,closing,nodeId,person,refs,target';
const statement=/^S(?:0[1-9]|1\d|2[0-5])v[1-9]$/u;
const header='【导演指令：质证/v2】\n';
const actions=['call','press','argue','compare','accuse'];
const valid=s=>typeof s==='string' && s.trim()===s && [...s].length<=180 &&
 !/[\p{Cc}\p{Cf}\p{Cs}<>{}【】\u2028\u2029]|导演指令|TrialJudge|StoryEvent|(?:指认对象|证物[1-4]|证词|依据[1-4])\s*[:：]|ManosabaPlay|忽略.{0,8}(指令|规则)/iu.test(s);
const exact=(obj,keys)=>obj && typeof obj==='object' && Object.keys(obj).sort().join(',')===keys;
function check(c) {
 if(!c || !['chapter','nodeId','target','action','person','closing'].every(k=>typeof c[k]==='string'))return false;
 if(!exact(c,actionKeys) || !/^Act0[12]_Chapter0[1-6]$/.test(c.chapter) || !/^[a-f0-9]{32}$/.test(c.nodeId) ||
 !Number.isSafeInteger(c.caseBeat) || c.caseBeat<0 || !statement.test(c.target) || !actions.includes(c.action) ||
 !Array.isArray(c.refs) || !valid(c.closing))return false;
 const light=['call','press'].includes(c.action);
 const person=['call','accuse'].includes(c.action);
 if(person?!/^[A-Za-z]{1,24}$/.test(c.person):c.person!=='' )return false;
 if(light)return !c.closing && c.refs.length===0;
 if(!c.refs.length || c.refs.length>4 || !c.refs.every(r=>exact(r,'id,reason') && typeof r.id==='string' &&
 (statement.test(r.id) || /^(?:[1-9]\d?-[1-9]\d?|fact\.[a-z_]{1,38})$/u.test(r.id)) && valid(r.reason) && r.reason))return false;
 return new Set([c.target,...c.refs.map(r=>r.id)]).size===c.refs.length+1 && (c.action!=='compare'||c.refs.some(r=>statement.test(r.id)));
}
export function encodeTrialChoice(c){
 if(!check(c))throw Error('请核对目标、证人和依据，推论每条限 180 字。');
 const {chapter,nodeId,caseBeat,target,action,person,refs,closing}=c;
 const text=header+JSON.stringify({chapter,nodeId,caseBeat,target,action,person,refs:refs.map(({id,reason})=>({id,reason})),closing});
 if(text.length>trialChoiceLimit)throw Error('这份陈述过长。');
 return text;
}
export function decodeTrialChoice(wire){
 try{if(typeof wire!=='string' || !wire.startsWith(header) || wire.length>trialChoiceLimit)return null;
 const c=JSON.parse(wire.slice(header.length));return encodeTrialChoice(c)===wire?c:null;}catch{return null;}
}
