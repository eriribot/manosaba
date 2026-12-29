import {trialEvidenceRequest} from './manosaba-ai-protocol.js';

// Native ChoiceEvidence with one Clue answer. Keep the line number in each
// receipt: two questions can refer to the same exhibit, even in one script.
// Directing the writer never exposes the answer or the post-choice inference.
function proof(number,line,id,question,response,topic,version=1){
  const key='proof.Trial'+String(number).padStart(2,'0')+'.'+line;
  return {key,number,id,version,question,response,topic};
}

const questions={
  Act01_Chapter01:[
    proof(4,327,'1-10','哪件证物能说明，凶器除了用手投掷，还能怎么用？',
      '这支箭能装上弩枪，光看伤口还不能断定有人徒手投掷。',/投掷|(?:徒手|用手).{0,6}(?:扔|投|掷)|(?:扔|投|掷).{0,6}箭|箭.{0,10}(?:扔出|掷出|投出)/u),
    proof(5,239,'1-1','哪件证物能核对雪莉说的那把弩枪还能不能用？',
      '过道桶里的零件还散着，先问雪莉能不能把它们装回去。',/雪莉.{0,18}(?:(?:无法|没法|不可能|不能)(?:行凶|杀)|弩枪|大弩|十字[弓弩]|拆散|拆解)|(?:弩枪|大弩|十字[弓弩]).{0,14}(?:还能|能否|能不能|是否可用|装回|复原|射得出|能发射)/u),
    proof(7,564,'1-8','哪件证物能核对诺亚当时有没有在房里走动，发出脚步声？',
      '白漆上没留下脚印，听见脚步还不能说明诺亚走过这里。',/脚步声|诺亚.{0,12}(?:走动|脚印|足迹)/u),
    proof(7,743,'1-5','哪件证物能解释路过的人为什么闻不到血腥味？',
      '这股颜料味很冲，隔着门也可能盖住血腥味。',/血腥味|血液的气味|闻到.{0,5}(?:气味|血味)|闻不(?:见|到).{0,5}(?:气味|血味)/u),
    proof(9,745,'1-4','哪件证物能让人在门外也把箭送到诺亚身边？',
      '把箭固定在长柄顶端，人站在门外也能把箭往里送。',/门外.{0,10}(?:箭|刺|够到)|凶器.{0,7}(?:碰到|够到|范围)|(?:延长|增加).{0,6}(?:射程|范围|距离)/u),
    proof(10,495,'1-3','哪件证物能证明有人真的把长枪做出来过？',
      '发带上同时沾着血和白漆，得查查它有没有用来捆住箭。',/(?:做|制|组装|绑|拼).{0,6}长枪(?!有关)|长枪.{0,8}(?:存在|做出|制作|组装)/u),
    proof(13,899,'1-5','哪件证物能证明扫帚上沾过的颜料擦不掉？',
      '罐上写着颜料一旦附着在木头上就很难去掉，扫帚上却没留下痕迹。',/扫帚.{0,10}(?:颜料|白漆|油漆)|(?:颜料|白漆).{0,12}扫帚/u),
    proof(14,186,'1-7','哪件证物能核对蕾雅赶到直播现场时剑尖上有没有白漆？',
      '先逐帧核对蕾雅的表演，剑尖有没有入镜还得看清楚。',/蕾雅是凶手的证据是|蕾雅.{0,12}(?:直播现场|开播|剑尖)|直播.{0,12}剑尖/u),
    proof(14,380,'1-6','哪件证物能帮我们找出表演时碰过剑尖的道具？',
      '照片能帮我们认出表演用的水果，实物现在在哪里还得再问。',/指示蕾雅是凶手的证据|(?:表演|道具).{0,12}剑尖|剑尖.{0,6}道具/u),
    proof(14,1025,'1-6','哪件证物能帮米莉亚想起收拾道具时拿走了什么？',
      '把果盘和直播对照一下，米莉亚收拾完以后，那颗苹果去了哪里？',/米莉亚.{0,16}(?:收拾|下落|道具|拿走)|(?:下落|收拾).{0,8}米莉亚/u),
  ],
  Act01_Chapter02:[
    proof(4,367,'2-6','哪件证物能核对惨叫和奈叶香发现尸体的先后顺序？',
      '汉娜录到了惨叫，再对照奈叶香进门的时间，中间究竟隔了多久？',/时间顺序|惨叫.{0,15}(?:顺序|时间差|先后)|奈叶香.{0,14}惨叫/u),
    proof(6,565,'2-6','哪件证物能说明不靠模仿也能伪造米莉亚的声音？',
      '录音能反复播放，隔门听到她的声音，不能证明她那时还在说话。',/伪造.{0,8}(?:声音|惨叫)|模仿.{0,10}(?:声音|声线)|声线模仿/u),
  ],
  Act01_Chapter03:[
    proof(2,625,'3-2','哪件证物能检验汉娜在屋里放火自焚的说法？',
      '起火点在招待所外面，屋里的人怎么点着外面的火？',/自焚|火灾.{0,12}自杀|汉娜.{0,9}放火/u),
    proof(4,499,'3-12','哪件证物能核对昨晚上锁时房间里有没有人？',
      '看守身上有摄像头，可以请典狱长调出昨晚上锁时的画面。',/昨(?:天晚|晚).{0,12}房间.{0,10}(?:有人|有任何人|无人|空|在场)/u),
    proof(5,495,'3-5','哪件证物能说明仓库的爆裂声未必是鞭炮？',
      '仓库有弹痕，夜里的那一声也可能是枪响。',/仓库.{0,14}(?:爆裂声|鞭炮|枪声)|爆裂声.{0,8}鞭炮/u),
    proof(6,525,'3-8','哪件证物能说明有人进过招待所？',
      '这只人偶是在地精之室找到的，得先问清它原先放在哪里。',/招待所.{0,14}(?:进入|进去|进过|出入)|(?:进入|进过|出入).{0,4}招待所/u),
    proof(8,674,'3-6','哪件证物能检验招待所昨晚发生地震的说法？',
      '两边房间的雕像都倒了，夹在中间的水精之室那一尊怎么还立着？',/地震/u),
    proof(12,530,'3-11','哪件证物能证明整栋建筑被抬起后还在别处落过地？',
      '石砖上的花被压扁了，可能有重物在这里短暂停放过。',/(?:建筑|房间|招待所).{0,18}(?:抬起|落地|移动|搬动)/u,2),
    proof(13,697,'3-5','哪件证物能核对雪莉中枪受伤的时间？',
      '弹痕旁没有血迹，那一枪可能打偏了，伤口出现的时间还要查。',/雪莉.{0,10}(?:受伤|中枪|枪伤|腿伤)/u),
  ],
  Act01_Chapter04:[
    proof(4,335,'4-6','哪件证物能解释没人泼水，亚里沙身上却湿透了？',
      '如果处刑台在地下冷冻过，回到地面解冻也会让她浑身湿透。',/亚里沙.{0,12}(?:湿|泼水)|没.{0,5}泼水/u),
    proof(5,255,'4-3','哪件证物能解释亚里沙脸上那道灼伤的形状？',
      '药瓶盖上的蝴蝶图案，和脸上那道伤的形状对得上。',/灼伤亚里沙的东西|亚里沙.{0,10}(?:灼伤|烫伤|伤痕).{0,8}(?:形状|图案|怎么来)/u),
    proof(6,386,'4-3','哪件证物可能是杀害亚里沙的凶器？',
      '还得查清她究竟服用了多少，现场有没有剩余的药液？',/亚里沙.{0,6}凶器|凶器.{0,8}亚里沙/u),
    proof(7,490,'4-5','哪件证物能和铝盖一起解释亚里沙的灼伤为什么可能是意外？',
      '碎片溅得很远，结合变形的铝盖，药瓶可能受热炸裂过。',/灼伤.{0,10}意外|铝盖.{0,14}(?:灼伤|烫伤|意外)/u),
    proof(9,458,'4-9','哪件证物能说明亚里沙为什么一直为魔女化烦恼？',
      '照片里她的身体已经明显魔女化了，她当时会不会一直想把变化藏起来？',/亚里沙.{0,14}魔女.{0,10}(?:烦恼|困扰|介怀|担心)/u),
  ],
  Act01_Chapter05:[
    proof(6,386,'5-17','哪件证物能核对梅露露的魔法能不能修复没有生命的东西？',
      '艾玛记得它被摔坏过，后来却完好无损，谁还见过它损坏时的样子？',/梅露露.{0,22}(?:无机物|非生物|没有生命|修复|修好)/u,2),
    proof(7,684,'5-10','哪件证物可能藏着奈叶香留下的另一条死亡讯息？',
      '数字键上留下了血迹，可以把沾血的几个数字按顺序读出来。',/奈叶香.{0,12}(?:另|第二).{0,6}(?:讯息|信息|留言)/u),
    proof(8,538,'5-5','哪件证物可能只有幕后黑手知道该怎么使用？',
      '保险箱里这瓶东西标着一个字母 B，先弄清这个记号代表什么。',/幕后黑手.{0,13}(?:使用|用过|能用|会用)|只有幕后黑手/u),
    proof(9,801,'5-7','哪件证物能帮我们核对奈叶香今早是否在地下遇害？',
      '这份文件来自地下保险箱，先问问谁能借它确认今早地下的情况。',/奈叶香.{0,14}地下.{0,5}(?:身亡|遇害|死亡|被杀)/u),
  ],
  Act02_Chapter01:[
    proof(9,347,'6-1','哪件证物能指出凶手进房时没留下脚印的落脚点？',
      '如果希罗早已倒下，她所在的位置就可能成了凶手的踏板。',/落脚点|不留脚印.{0,8}进/u),
    proof(11,588,'6-6','哪件证物上本不该出现玛格的指纹？',
      '先核对谁动过梅露露的手机，操作它的时候需不需要摘下手套？',/玛格.{0,12}指纹|指纹.{0,10}玛格/u),
  ],
  Act02_Chapter02:[
    proof(4,472,'7-5','哪件证物能指出淋浴房以外的杀人痕迹？',
      '焚烧炉室里有血迹，需要和直播出现的背景分开核对。',/淋浴房.{0,15}(?:杀人|血迹|痕迹)|其他地方.{0,8}杀人痕迹/u),
    proof(8,596,'7-9','哪件证物能说明通往二楼的秘密通道可能存在？',
      '炉子里的纸从哪里丢进去的，光靠淋浴房那条滑槽能解释吗？',/秘密通道|通往二楼的(?:密道|暗道)/u),
    proof(11,992,'7-4','哪件证物能核对奈叶香在医务室听见谈话的证词？',
      '淋浴房的隔音很好，关上门以后，在医务室怎么能听清谈话？',/奈叶香.{0,16}(?:听见|听到|谈话)|医务室.{0,10}(?:听到|听见)/u),
  ],
  Act02_Chapter03:[
    proof(6,464,'8-1','哪件证物能指出现场没被雨水冲走的痕迹？',
      '安安周围还留着大量血迹，雨水究竟冲走了什么？',/雨水.{0,10}(?:痕迹|冲走|抹去)|痕迹.{0,10}雨水/u),
    proof(6,660,'8-8','哪件证物能用来对照安安身边的血迹为什么反常？',
      '可可的照片里能看见血蝴蝶，可安安身边的血迹几乎没有变化。',/安安.{0,12}血迹.{0,10}(?:反常|不合理|不对劲|异常)|血蝴蝶.{0,10}对照/u),
    proof(8,528,'8-3','哪件证物能解释从二楼跳下却不受伤的办法？',
      '中庭有吊床的残骸，落地前也许能借它缓冲。',/二楼.{0,12}(?:跳|坠|落).{0,9}(?:受伤|无恙|缓冲)/u),
    proof(13,781,'8-6','哪件证物能检验诺亚用魔法让中庭下雨的说法？',
      '米莉亚拍照时喷泉里还有水，再对照雨后的水位看看。',/诺亚.{0,14}(?:下雨|降雨|造雨)|雨.{0,10}诺亚.{0,8}魔法/u),
  ],
  Act02_Chapter04:[
    proof(4,610,'9-10','哪件证物能说明凶器为什么从现场消失了？',
      '电梯顶上的血已经被稀释了，混进去的水是从哪儿来的？',/凶器.{0,12}(?:消失|不见|无影无踪)/u),
    proof(8,445,'9-3','哪件证物能解释凶手只让自己飘浮却带起了艾玛？',
      '艾玛身上的礼服是谁换的，换上它和她浮起来有什么关系？',/(?:自己|身体|艾玛).{0,8}(?:飘浮|漂浮|悬浮|浮起)/u),
    proof(10,537,'9-11','哪件证物能说明艾玛一直把汉娜当作朋友？',
      '汉娜亲手做的这只人偶，艾玛一直随身带着。',/艾玛.{0,12}(?:朋友|伙伴)/u),
  ],
  Act02_Chapter05:[
    proof(5,868,'10-18','哪起案件能让我们看清凶手的心理创伤？',
      '回到安安遇害那一案，诺亚最害怕被人看见的究竟是什么？',/凶手.{0,10}心理创伤/u),
    proof(25,450,'10-22','哪起案件能说明雪莉也曾设身处地为别人想过？',
      '回想汉娜提出的请求，雪莉当时怎样理解她的心情？',/雪莉.{0,14}(?:设身处地|共情|人类|替别人)|(?:你就是人类|你是人类)/u),
    proof(28,316,'10-25','哪条记录能让艾玛重新核对那段遭受霸凌的记忆？',
      '把那段过去再看一遍，当时真正被欺负的人是谁？',/艾玛.{0,18}(?:霸凌|虚假.{0,3}记忆|记忆.{0,6}虚假)/u),
    proof(28,560,'10-1','哪件证物是大魔女一直附身的咒物？',
      '这支笔一直在艾玛和希罗身边，正好能解释她怎么一路监视两人。',/附身.{0,6}(?:咒物|物品|东西)|大魔女.{0,10}附身/u,3),
  ],
  Act02_Chapter06:[
    proof(7,605,'10-7','哪件证物能让屏幕前的人反驳大魔女的说法？',
      '屏幕前的人还听过岛上留下的讯息，先核对那位大魔女究竟说过什么。',/大魔女.{0,9}(?:说法|说的.{0,3}错|主张)|反驳大魔女/u),
  ],
};

function available(chapter,done,clues){
  if(!Object.hasOwn(questions,chapter) || !Array.isArray(done) || !clues ||
    done.some(key=>['rescue','confession','verdict','outcome','provisional'].includes(key)))return [];
  return questions[chapter].filter(q=>!done.includes(q.key) && clues[q.id]===q.version);
}

// A branch leaving a native trial inherits only earlier scripts. Never
// treat the question at the current native bookmark as already answered.
export function priorTrialQuestions(chapter,number,clues){
  return (questions[chapter] || []).filter(q=>q.number<number && clues?.[q.id]>=q.version).map(q=>q.key);
}

export function trialQuestionNumber(chapter,done,clues){
  return available(chapter,done,clues)[0]?.number ?? Infinity;
}

export function trialQuestionGuide(chapter,done,clues){
  const next=available(chapter,done,clues)[0];
  if(!next)return '';
  return '围绕下列疑点核对在场证人的亲历。若本局证言支持这一问，最后由搭档原句问「'+next.question+
    '」并停在这里。出示和核对由舞台处理，别暗示答案。';
}

function publicLine(beat){
  return beat && !beat.player && !beat.thought && !beat.offstage && !beat.parallel && !beat.options?.心声 && !beat.options?.画外 &&
    !['玩家','男主'].includes(beat.speaker) && typeof beat.text==='string' && !/^\s*[（(]/u.test(beat.text);
}

// Preserve the dialogue displayed and sent to the director. Only the matcher
// unwraps a spoken line (MieMie) or a whole message on AnAn's writing board.
const pairs={'“':'”','「':'」','『':'』','"':'"'};
export function publicTrialText(beat){
  if(!publicLine(beat))return '';
  let text=beat.text.trim();
  while(text.length>=2 && pairs[text[0]]===text.at(-1))text=text.slice(1,-1).trim();
  // Inner quotes may mark a term ("弩枪"). A quoted question or command
  // inside someone else's speech never becomes an independent instruction.
  text=text.replace(/[“「『"]([^“”「」『』"？?！!。，,：:]{1,14})[”」』"]/gu,(match,term)=>
    /哪|什么|出示|举证|拿出|证明|我|你|这是|就是/u.test(term)?match:term);
  if(/^[（(]|[「」『』“”"]|复述|转述|引用|原话|问过|问道|说过/u.test(text))return '';
  return text;
}

function spoken(beat,direct=false){
  // "先别慌" reassures the room. Only strip a complete introductory
  // clause so "先别问" or a later refusal still blocks the question.
  const text=publicTrialText(beat).replace(/[【】\s]/gu,'')
    .replace(/^(?:(?:大家|各位|你们|你)[，,、…]*)?都?先?(?:不要|别)(?:着急|急|慌|紧张|打岔)[啊呀呢]?[，,。！!…]+/u,'');
  if(/上次|听说|据说|刚才说|曾经|回忆|假如|假设|万一|明天|待会|稍后|先别|别问|不用|无需|不必|并未要求|不知道|并非|并不是|没有哪|哪有|还没想好/u.test(text))return '';
  if(/不要|(?:没(?:有)?|别|不能|不许|不会|不是|并未)(?:再|去|在|想|要)?(?:问|把|将|要求|出示|举证|(?:让|叫|要)(?:你|大家|玩家)?(?:出示|举证))|不是(?:哪|什么)证?[物据]?/u.test(text))return '';
  // A conditional premise may introduce a direct request. It cannot by
  // itself establish the topic for a later demonstrative or an assertion.
  if(text.includes('如果')){
    const prefix=/^[^。！？?]*?如果[^，,。！？?]+[，,]/u.exec(text)?.[0];
    if(!direct || !prefix || /问|出示|举证|哪|什么/u.test(prefix))return '';
    const request=text.slice(prefix.length);
    if(request.includes('如果') || !(demand.test(request) || asksWhich.test(request)))return '';
  }
  return text;
}

// A claim on its own still belongs to the player to challenge. Only an
// explicit demand for an exhibit or an actual reveal can stop the floor.
const demand=/(?:哪一?(?:件|份|条|个|张|段|起|样|种)?|什么)(?:证物|证据|记录|案件)[，,呢啊呀…]*(?:最?能|可以|才|是|上|可用|可能|有|足以|来?(?:证明|核对|验证|解释|说明))|请(?:你|玩家)?(?:当庭|先)?出示|(?:把|将).{0,24}证[物据](?:拿出来|拿给|摆出来|出示)|把.{0,20}证据.{0,4}扣在公屏/u;
const reveal=/这[件份个条]证[物据](?:肯定|就)?(?:能|可以|足以)证明|证[据物][，,…！!]*那?就?是(?:[—…！!。]|这个|这件|$)|跟这件证物有矛盾|留下来了证据才对……就在这里|证据(?:可以|能)?证明.{1,20}就是[—…]|(?:落脚点|灼伤亚里沙的东西|杀害了亚里沙的凶器|死亡讯息|附身的咒物|那件东西|遗留在现场的痕迹)[，…]*那?就是/u;

const asksWhich=/证[据物][，,、…！!\s]*(?:究竟|到底|具体)?(?:是|会是|指的是)?哪一?[件份条个张种样](?:[啊呀呢吗]?[？?!！…。]*$)/u;
const requestsExhibit=text=>demand.test(text) || asksWhich.test(text) || reveal.test(text) && !/[？?]|难道|也许|大概/u.test(text);

// A director cue may identify an answer to a free question. It may not
// turn an ordinary statement or a cancelled request into a public one.
export function canRequestProof(beat){
  const text=spoken(beat,true);
  return Boolean(text && (requestsExhibit(text) || trialEvidenceRequest(text)));
}

export function trialQuestionTopic(chapter,beat){
  if(!Object.hasOwn(questions,chapter))return;
  const text=spoken(beat,true);
  if(!text || !requestsExhibit(text))return;
  // Resolve the topic before examining the inventory. A missing or already
  // answered exhibit cannot turn a different adjacent topic into the answer.
  const topics=line=>questions[chapter].filter(q=>q.topic.test(line));
  let hits=topics(text);
  if(!hits.length && /这(?:件|个|份|条|点|一|事|里)|那件东西|遗留在现场的痕迹|^证据就是|^请出示证/u.test(text)){
    // A demonstrative can point back to adjacent public testimony only.
    if(publicLine(beat.previous)){
      hits=topics(spoken(beat.previous));
      if(!hits.length)hits=topics(spoken(beat.penultimate));
    }
  }
  if(hits.length===1)return hits[0];
}

export function trialQuestion(chapter,done,clues,beat){
  const topic=trialQuestionTopic(chapter,beat);
  if(!topic || !available(chapter,done,clues).includes(topic))return;
  const {key,id,question,response}=topic;
  return {key,id,question,response};
}
