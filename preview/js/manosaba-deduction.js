import {actorId,actorNames,trialCaseClues} from './manosaba-ai-protocol.js';
import {caseEvents} from './manosaba-case-event-data.js';
import {caseEvidence,courtStatus} from './manosaba-case-events.js';
import {branchCourtCast,PrisonModel} from './manosaba-prison-model.js';

// A pair opens a line of questioning. It does not, by itself, establish guilt.
// Keep possible conclusions, testimony and witnesses out of the selection view.
// The seat order follows the chapter's TrialInit and is checked against the
// performance catalog in tests. Saved survivors may be added to that roster.
const cases={
  Act01_Chapter01:{
    seats:['Ema','Hanna','Sherry','Leia','Alisa','Coco','Miria','Margo','Nanoka','AnAn','Meruru'],
    routes:[
      {pair:['1-6','1-7'],lines:[
        ['Ema','把水果盘的照片和直播画面并排放。那颗苹果最后到了谁手里？'],
        ['Miria','我负责收拾道具，苹果就揣进了口袋。嘿，我还没舍得吃呢。'],
        ['','米莉亚把苹果放到台面上。凹陷处粘着一点干透的白漆。'],
        ['Ema','这点白漆和诺亚房里的痕迹连起来了。蕾雅，你在直播前去过那里？'],
      ]},
      {pair:['1-5','1-7'],lines:[
        ['Ema','白漆干得很慢。直播里蕾雅表演用的那颗苹果，米莉亚，你收拾的时候见过吗？'],
        ['Miria','在我这儿。咦，皮上这块白的怎么擦不下来？'],
        ['Ema','直播已经开始，白漆还没干。蕾雅，在那之前，你就见过诺亚了吧？'],
      ]},
    ],
    ending:[
      ['Leia','……是我。这一次，我没能把所有人的目光都引开。是我害死了诺亚。','confession'],
      ['','票数逐一亮起。投票结果指向莲见蕾雅。','verdict'],
      ['','审判结束。莲见蕾雅被送往永恒的囚牢，空下的席位再没有人应答。','outcome'],
    ],
  },
  Act01_Chapter02:{
    seats:['Ema','Hanna','Sherry','Alisa','Coco','Margo','Nanoka','AnAn','Meruru'],
    routes:[
      {pair:['2-7','2-8'],lines:[
        ['Ema','就用我的手机，拨米莉亚小姐的 ID 吧。'],
        ['','艾玛拨了出去。套着华丽保护壳的那部手机一声不响。'],
        ['','安安手里却响起了那声惨叫。她慌忙捂住手机，录音还在往下放。'],
        ['Ema','换了保护壳，手机的 ID 也不会变。安安，你在现场交给我们的是谁的手机？'],
      ]},
      {pair:['2-1','2-8'],lines:[
        ['Ema','邀请文让人二十点到场。汉娜，到了门口，你看见米莉亚了吗？'],
        ['Hanna','门一直关着。我只听到了她的声音。安安就在我旁边……'],
        ['Ema','请典狱长当庭呼叫米莉亚。看看安安在现场找到的那部手机会不会响。'],
        ['','证物台上一片安静。相同的声音从安安手边响了起来。'],
        ['Hanna','就是这个声音！连中间换气的地方都一样。'],
      ]},
      {pair:['2-1','2-6'],lines:[
        ['Ema','邀请文能定下时间。可录音里，谁亲眼看见过门后的米莉亚？'],
        ['Hanna','我没有。安安说是米莉亚在叫，接着就催我回去。'],
        ['Ema','安安，你怎么听一声就能认出来？请把你手边那部手机的铃声放给大家听。'],
        ['','安安迟迟没动。典狱长接过手机，点开铃声。汉娜重放了录音，两段声音的停顿和尾音完全重合。'],
        ['Hanna','原来我听见的，是铃声……'],
      ]},
    ],
    ending:[
      ['AnAn','别再放了……手机是吾辈换的。拿刀刺下去的，也是吾辈。','confession'],
      ['','投票结束。典狱长公布了结果，得票最多的是夏目安安。','verdict'],
      ['','人偶剧的幕布落下。处刑后，化为残骸的夏目安安被幽闭于永恒的囚牢。','outcome'],
    ],
  },
  Act01_Chapter03:{
    seats:['Ema','Sherry','Alisa','Coco','Margo','Nanoka','Meruru'],
    routes:[
      {pair:['3-8','3-11'],lines:[
        ['Ema','把人偶翻过来。这里也有一点红，跟门前石砖上的颜色一样。玛格，你认得吗？'],
        ['Margo','那是我用花调的颜色。昨晚我在火精之室给人偶做过标记，余下的花丢在了外面。'],
        ['Ema','请看石砖上的压痕。要是移动过的东西比人偶大得多，房间的名字还可靠吗？'],
      ]},
      {pair:['3-8','3-9'],lines:[
        ['Ema','三间客房的摆设都一样。玛格，你还记得把人偶收在哪间房吗？'],
        ['Margo','火精之室。我亲手做的红色标记还在。可你们在地精之室找到了它……'],
        ['Ema','假如人偶一直没离开原来的房间呢？请把整排房间的顺序重新排一次。'],
      ]},
      {pair:['3-10','3-13'],lines:[
        ['Ema','两张照片都从入口拍摄。把窗框的边沿对齐，再看窗外。'],
        ['Meruru','树干……昨晚还贴着窗框，今天却隔开了一截。'],
        ['Ema','一夜之间，树没动，房子却换了位置。雪莉，你的魔法能办到，对吧？'],
      ]},
    ],
    ending:[
      ['Sherry','侦探小姐被看穿了呢。花是我搬动房间时压坏的……汉娜的事，也是我做的。'],
      ['','这一轮表决，橘雪莉的名字留在了最上方。','verdict'],
      ['','审判结束。橘雪莉没能再回到自己的座位上。','outcome'],
    ],
  },
  // Chapter four has no final verdict. Its provisional hearing and the
  // interruption in Adv13 must stay on the existing trial path.
  Act01_Chapter05:{
    seats:['Ema','Coco','Margo','Meruru'],
    routes:[
      {pair:['5-8','5-10'],lines:[
        ['Ema','便条上是六位数。可保险箱早就打开了，奈叶香为什么还要碰数字键？'],
        ['Coco','把留有痕迹的键从上往下读……六、七、零。'],
        ['Ema','那是囚犯编号。梅露露，奈叶香最后想告诉我们的，是你的名字。'],
      ]},
      {pair:['5-10','5-17'],versions:{'5-17':2},lines:[
        ['Ema','我亲手摔坏过这块面板。今天它却完好无损。梅露露，你能让物品也恢复原状吗？'],
        ['Meruru','……可以。可光凭这件事，您也不能断定是我吧？'],
        ['Ema','所以还要核对保险箱。按从上往下的顺序，念一遍沾上血迹的键。'],
        ['Coco','六、七、零……是梅露露的囚犯编号！'],
      ]},
    ],
    ending:[
      ['Meruru','奈叶香小姐一直想留下这个答案啊。是我害死了她，也是我把各位带到了这里。'],
      ['','重审记录写下了冰上梅露露的供述，奈叶香和亚里沙的档案一并更新。','outcome'],
    ],
  },
};

// IDs can carry across chapters. Reject invented revisions in imported saves.
const knownRevisions=new Set();
for(const {events} of Object.values(caseEvents)){
  for(const event of Object.values(events)){
    for(const {category,id,version} of event.book || []){
      if(category==='Clue' && version>0)knownRevisions.add(id+'@'+version);
    }
  }
}

function eligible(state){
  const {chapter,done}=state?.progress || {};
  if(!Object.hasOwn(cases,chapter) || !Array.isArray(done) || !state.dossier?.prisoners ||
     done.includes('confession') || !courtStatus(state).open)return false;
  const events=caseEvents[chapter].events;
  const reached=key=>done.includes(key) && events[key].requires.every(reached);
  return reached('open');
}

// The first hearing has a physical prop, separate from the inventory's
// photograph. Only its custodian or a witnessed handover can move it.
export function appleCustody(state,beat){
  const {progress}=state;
  if(progress.chapter!=='Act01_Chapter01' || !courtStatus(state).open ||
      beat.player || beat.thought || beat.offstage || beat.parallel ||
      beat.speaker && actorId(beat.speaker)!=='Miria')return state;
  const prior=progress.apple;
  let apple=prior;
  for(const sentence of beat.text.split(/[。！!\n]/u)){
    if(!/苹果/u.test(sentence) || /[？?]|如果|假如|也许|可能|听说|据说|假设|要是|似乎|推测|打算|准备|并非|转述|[「“『]/u.test(sentence))continue;
    if(!beat.speaker && /照片|图鉴|回放|录像|镜头里|屏幕上|想起|想象|梦里|想要|请求|建议|要求/u.test(sentence))continue;
    if(/(?:取回|拿回|带回|送到|送进|送来|拿出|取出|摆上|放上|放到|放在).{0,16}苹果|苹果.{0,16}(?:送到|摆上|放上|放在|放到|交到|带回)/u.test(sentence) &&
        /审判庭|庭上|审判台|台面|证物台|证物桌|当庭/u.test(sentence) &&
        !/没|不|未|别|无法|禁止|不能|请|照片|录像|回放/u.test(sentence))apple='table';
    else if(/吃掉了|吃完了|已经丢了|找不到了|已经扔了|下落不明/u.test(sentence) && !/没|未|不曾/u.test(sentence))apple='missing';
    else if(/(?:留|放|搁|落|存|还|仍|一直|就)在.{0,5}(?:二楼|娱乐室)|苹果(?:都|全|就)?在(?:二楼|娱乐室)|(?:二楼|娱乐室).{0,12}(?:留着|放着|保管着)/u.test(sentence) &&
        !/并没|没(?:有)?.{0,6}(?:留|放)|不在(?:二楼|娱乐室)|已经取回|拿回来了|带到庭上|带在身上/u.test(sentence))apple='upstairs';
    else if(/不在(?:审判庭|庭上|这里|身上|我这)|没(?:有)?(?:把苹果)?带(?:来|进|到|在)|没在(?:庭上|我这)/u.test(sentence)){
      if(apple!=='upstairs')apple='absent';
    }
  }
  return apple===prior?state:{...state,progress:{...progress,apple}};
}

// The recording cannot identify a particular apple. Have the custodian
// identify the props and inspect them all, without letting prisoners leave.
const inspectTable=[
  ['Miria','昨晚收起来的道具都在这儿了。可要问她抛的是哪一颗，大叔我真认不出来。'],
  ['Ema','那就一颗一颗看。别擦，也别只看朝上的那一面。'],
  ['','米莉亚把苹果逐一转过来。其中一颗的果皮上有道窄窄的刺口。翻开的果皮底下，凝着一点白漆。'],
  ['Ema','白漆在刺口里面。蕾雅，直播开始前，你的剑尖碰过什么？'],
];
const inspectApples=[
  ['Ema','苹果还在二楼。请让看守把娱乐室那盘道具原样送来，我们都留在席位上。'],
  ['','典狱长准许了申请。看守把整盘苹果从二楼送到证物台上，随即重新锁好庭门。'],
  ...inspectTable,
];

export function deductionView(state){
  if(!state?.progress?.divergent)return testimonyView(state);
}

export function testimonyView(state){
  if(!eligible(state))return;
  const {chapter}=state.progress,{dossier,book}=state;
  const roster=new Set([...cases[chapter].seats,...(branchCourtCast(dossier,chapter)?.additional || [])]);
  const people=[];
  for(const id of roster){
    const p=dossier.prisoners[id];
    if(p?.unlocked && PrisonModel.fateOf(p)==='alive' && (p.profile_version>0 || book?.Profile?.[id]>0))
      people.push({id,name:actorNames.get(id)});
  }
  const owned=caseEvidence(chapter,book);
  const materials=Object.entries(trialCaseClues(chapter,owned))
    .filter(([,id])=>Number.isSafeInteger(owned[id]) && knownRevisions.has(id+'@'+owned[id]))
    .map(([label,id])=>({id,label:id==='10-1' && owned[id]>1?'钢笔':label}));
  if(!people.length || materials.length<2)return;
  return {chapter,people,materials};
}

// The adapter above supplies only the current case's public inventory. Each
// proof route has an unordered pair, optional revisions, and a short hearing.
function resolve(state,proposal,legacyEnding=false){
  const view=deductionView(state);
  if(!view)return;
  const {person,materials}=proposal || {};
  if(!view.people.some(row=>row.id===person) || !Array.isArray(materials) || materials.length!==2 ||
     materials[0]===materials[1] || !materials.every(id=>view.materials.some(row=>row.id===id)))return;
  const {chapter}=view, spec=cases[chapter], events=caseEvents[chapter];
  if(!events.culprits.includes(person))return;
  const route=spec.routes.find(({pair,versions})=>pair.every(id=>materials.includes(id) &&
    state.book.Clue[id]>=(versions?.[id] || 1)));
  if(!route)return;
  const apple=chapter==='Act01_Chapter01' && state.progress.apple;
  if(apple==='absent' || apple==='missing')return;
  const retrieve=apple==='upstairs';
  const hearing=retrieve?inspectApples:apple==='table'?inspectTable:route.lines;
  const lines=[...hearing,...spec.ending];
  // Preserve only the old two-line insert for recordings which counted it.
  if(legacyEnding && chapter==='Act01_Chapter01' && state.progress.story?.phase==='case' && view.people.some(p=>p.id==='Nanoka')){
    lines.push(['','典狱长刚振翅，一声枪响。它从半空跌落在地。',null,'Sfx_38'],
      ['Nanoka','幕后黑手就在我们之中。']);
  }
  const done=new Set(state.progress.done);
  for(const [speaker,,key] of lines){
    if(speaker && !view.people.some(row=>row.id===speaker))return;
    if(!key)continue;
    if(done.has(key) || !events.events[key]?.requires.every(prior=>done.has(prior)))return;
    done.add(key);
  }
  return {chapter,lines,retrieve};
}

export function evaluateDeduction(state,proposal){
  if(!resolve(state,proposal))return {ok:false,feedback:'这两项还无法把疑点和指认对象联系起来。可以换一组，或继续质证。'};
  return {ok:true,feedback:'这组材料可以当庭核对。提交后将进入结案陈述。'};
}

export function deductionDraft(state,proposal){
  const proof=resolve(state,proposal);
  if(!proof)return '';
  const action=proof.retrieve?'申请调取核验后裁决':'提交结案主张';
  return '【导演指令：结案/'+proof.chapter+'/'+proposal.person+'/'+proposal.materials.join('+')+' '+action+'】';
}

export function chosenDeduction(state,turn,legacyEnding=false){
  const match=/^【导演指令：结案\/(Act0[12]_Chapter0[1-6])\/([A-Za-z]+)\/(\d+-\d+)\+(\d+-\d+) (提交结案主张|申请调取核验后裁决)】$/u.exec(turn?.text);
  if(!match || match[0]!==turn.text || match[1]!==state?.progress?.chapter)return;
  const proof=resolve(state,{person:match[2],materials:[match[3],match[4]]},legacyEnding);
  if(!proof || proof.retrieve!==(match[5]==='申请调取核验后裁决'))return;
  return {beats:proof.lines.map(([id,text,key,sfx])=>({speaker:actorNames.get(id) || '',text,events:key?[key]:[],...(sfx && {sfx})}))};
}

// The first line is machine-readable. The five visible lines form a single
// player turn. Rebuild all labels from the pinned inventory, never from chat.
export const testimonyLimit=180;
const cleanStatement=value=>typeof value==='string'?value.trim().replace(/\s*[\r\n\u2028\u2029]+\s*/gu,' '):'';
export function testimonyError(value){
  const text=cleanStatement(value);
  if(!text || !text.replace(/\p{Cf}/gu,'').trim())return '请写下这件证物能说明什么。';
  if([...text].length>testimonyLimit)return '每段证词最多 180 字。';
  if(/[<>{}\p{Cc}\u202a-\u202e\u2066-\u2069]|导演指令|(?:证物\s*[12]|证词|指认对象)\s*[:：]/u.test(text))
    return '只写你的证词，证物名和编号会自动填入。';
  return '';
}

export function testimonyDraft(state,proposal){
  const view=testimonyView(state);
  const {person,materials,testimonies}=proposal || {};
  if(!view || !Array.isArray(materials) || materials.length!==2 || materials[0]===materials[1] ||
     !Array.isArray(testimonies) || testimonies.length!==2)return '';
  const target=view.people.find(p=>p.id===person);
  if(!target)return '';
  const lines=['【导演指令：陈述/'+view.chapter+'/'+person+'/'+materials.join('+')+'】','指认对象：'+target.name];
  for(const i of [0,1]){
    const material=view.materials.find(m=>m.id===materials[i]);
    if(!material || testimonyError(testimonies[i]))return '';
    lines.push('证物'+(i+1)+'：'+material.label,'证词：'+cleanStatement(testimonies[i]));
  }
  return lines.join('\n');
}
export function chosenTestimony(state,turn){
  const text=turn?.text;
  if(typeof text!=='string' || text.length>1000)return;
  const lines=text.split('\n');
  if(lines.length!==6)return;
  const parts=/^【导演指令：陈述\/(Act0[12]_Chapter0[1-6])\/([A-Za-z]+)\/(\d+-\d+)\+(\d+-\d+)】$/u.exec(lines[0]);
  if(!parts || parts[1]!==state?.progress?.chapter)return;
  const proposal={person:parts[2],materials:parts.slice(3),testimonies:[lines[3].slice(3),lines[5].slice(3)]};
  if(testimonyDraft(state,proposal)!==text)return;
  return {...proposal,name:lines[1].slice(5),labels:[lines[2].slice(4),lines[4].slice(4)]};
}
