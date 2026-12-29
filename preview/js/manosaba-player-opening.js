import {fineFaceFor} from './manosaba-ai-direction-data.js';
import {caseLineReached} from './manosaba-case-records.js';

export const meetingScene = 'Act01_Chapter01/Act01_Chapter01_Adv03';
export const meetingAfter = '0101Adv03_Ema009';
export const meetingPath = 'Player/MeetEma';
export const meetingReveal = 'meet-look-up';
export const freeChoice = 'meet-choose-words';
export const freeLine = 'meet-own-words';

export const questioningScene = 'Act01_Chapter01/Act01_Chapter01_Adv04';
export const questioningFollowup = 'Act01_Chapter01/Act01_Chapter01_Adv05';
export const questioningAfter = '0101Adv04_Ema028';
export const questioningPath = 'Player/LoungeQuestioning';
export const questioningChoiceSpeak = 'question-choose-speak';
export const questioningChoiceContinue = 'question-choose-continue';

// In pre-flag Adv04 saves the cursor is 508 while Ema028 is on screen.
// The first line after returning from the lounge advances it to 509.
const legacyLoungeReturnIndex = 508;

export function atLoungeQuestioning(flow) {
  if (flow?.vars?.playerRoute !== true) return false;
  if (flow.path === questioningPath) return true;
  const frame = flow.path?.startsWith('Act') ? flow : flow.stack?.findLast(frame=>frame.path?.startsWith('Act'));
  if (!frame?.path.startsWith('Act01_')) return false;
  if (flow.vars.playerQuestionedInLounge !== undefined) return flow.vars.playerQuestionedInLounge === true;
  if (frame.path === questioningScene) return frame.index > legacyLoungeReturnIndex;
  // The first possible bad ending is in Adv05. The first trial also follows the lounge.
  return caseLineReached(questioningAfter,frame) === true || /_(?:Bad\d+|TrialInit)$/.test(frame.path);
}

// 初遇台本。每项先简中、后日文。修改引号内的文字即可，左侧标识用于存档与分支。
const copy = {
  'meet-hand': ['艾玛还想喊住希罗。一只手伸到了她面前。','エマはもう一度ヒロを呼ぼうとした。その目の前に、手が差し出された。'],
  [meetingReveal]: ['她抬起头。蹲下来等她伸手的，竟是个和她差不多年纪的男生。','顔を上げる。目の前にしゃがんで手を差し出していたのは、自分と同じ年頃の男の子だった。'],
  'meet-question': ['……男生？你也被关在这里了？','……男の子？　あなたもここに閉じ込められたの？'],

  'meet-choose-cloth': ['递给她手帕','ハンカチを渡す'],
  'meet-choose-walk': ['扶她跟上队伍','手を貸して皆の後を追う'],
  [freeChoice]: ['自己开口','自分の言葉で話す'],

  'meet-offer-cloth': ['嗯。你膝盖流血了。给，拿这个按一会儿。','うん。膝から血が出てる。これ、しばらく押さえてて。'],
  'meet-ema-cloth': ['啊……谢谢。手帕我洗干净了再还你。','あ……ありがとう。ハンカチ、洗って返すね。'],
  'meet-offer-walk': ['抓稳。看守还在楼梯那边，我们慢慢走。','つかまって。看守はまだ階段のところだよ。ゆっくり行こう。'],
  'meet-ema-walk': ['嗯……走慢一点就好。我能跟上。','うん……少しゆっくりなら大丈夫。ついていけるよ。'],
  'meet-ema-words': ['……我叫樱羽艾玛。谢谢你愿意停下来。','……ボクは桜羽エマ。立ち止まってくれて、ありがとう。'],
};
export const meetingTrust = {id:'Ema',action:'trust',options:{amount:3,text:'在地下过道里，向跌倒的艾玛伸出手。'}};
export const meetingTranscriptLines = [
  {speaker:'',text:copy['meet-hand'][0]},
  {speaker:'',text:copy[meetingReveal][0]},
  {speaker:'樱羽艾玛',text:copy['meet-question'][0]},
  {speaker:'',text:'地下过道里，唯有你一名男生从独立单间走出。几道错愕的视线掠过，又被黑衣看守的压迫感逼着沿石阶走往一楼会客厅。'},
];

function buildTrack(path) {
  const commands = [], labels = [];
  function emit(type, values = {}, indent = 0) {
    const line = commands.length;
    commands.push({type,line,rid:line,indent,params:Object.fromEntries(Object.entries(values).map(([key,value])=>[key,{value}]))});
  }
  const say = (id, actor = '') => emit('PrintTextModified',{AuthorId:actor,Text:{parts:[{id}]}});
  const label = name => labels.push({name,line:commands.length});
  const jump = (name, indent = 0) => emit('GotoModified',{Path:{name:{value:''},value:{value:name}}},indent);
  function choice(id, destination) {
    emit('AddChoice',{ChoiceSummary:{parts:[{id}]},ButtonPath:'ChoiceButtons/Adv/Default'});
    jump(destination,1);
  }
  return {commands,labels,emit,say,label,jump,choice,finish:textMap=>({path,commands,labels,textMap})};
}

const meet = buildTrack(meetingPath);
meet.say('meet-hand');
meet.emit('SetCustomVariable',{Expression:'playerMetEma = true'});
meet.emit('UpdateWitchBook',{Category:'Profile',Id:'Ema',Version:1});
meet.emit('ShowUI',{UINames:[{value:'WitchBookButtonUI'}]});
meet.say(meetingReveal);
meet.say('meet-question','Ema');
meet.emit('AutoSave');
meet.choice('meet-choose-cloth','Cloth');
meet.choice('meet-choose-walk','Walk');
meet.choice(freeChoice,'OwnWords');
meet.emit('StopForChoice');

meet.label('Cloth');
meet.emit('AutoSave');
meet.say('meet-offer-cloth','Player');
meet.say('meet-ema-cloth','Ema');
meet.jump('Done');
meet.label('Walk');
meet.emit('AutoSave');
meet.say('meet-offer-walk','Player');
meet.say('meet-ema-walk','Ema');
meet.jump('Done');
meet.label('OwnWords');
meet.emit('AutoSave');
meet.label('WordsPage');
meet.say(freeLine,'Player');
meet.emit('SetCustomVariable',{Expression:'playerReplyPage++'});
meet.emit('BeginIf',{Expression:'playerReplyPage < playerReplyPages'});
meet.jump('WordsPage',1);
meet.say('meet-ema-words','Ema');
meet.label('Done');
meet.emit('StopVoice');
meet.emit('Return');

export const playerMeeting = {
  track: meet.finish(Object.fromEntries(Object.entries(copy).map(([id,pair])=>[id,pair[1]]))),
  text: new Map(Object.entries(copy).map(([id,pair])=>[id,{zh:pair[0]}])),
};

// 希罗被看守斩首、典狱长离场后，会客厅内十二名幸存少女对唯一男主的集体质疑（GAL 引擎内原生演出 + 第 0 层同步底本）。
const fine = (id, label, extra = '') => {
  const keys = fineFaceFor(id, label)?.keys || 'Normal1';
  return id + '.' + keys + (extra ? ',' + extra : '');
};

export const questioningScript = [
  {id:'q-narr-01',actor:'',speaker:'',zh:'死寂重新压了下来。浓烈的血腥味在会客厅里蔓延，希罗的死彻底击碎了“恶作剧”的幻想。',ja:'重苦しい沈黙が再び落ちた。血の匂いがラウンジに満ち、ヒロの死は悪戯という幻想を完全に砕いた。'},
  {id:'q-narr-02',actor:'',speaker:'',zh:'幸存的十二名少女脸色惨白、神经绷紧到了极点。不知是谁最先转过视线——十余道目光齐刷刷钉在了大厅里最格格不入的那个人身上。',ja:'生き残った十二人の少女たちは青ざめ、張り詰めている。誰かが視線を向けたのを皮切りに、すべての目がこの場で最も異質な存在――あなたに突き刺さった。'},

  {id:'q-alisa-01',actor:'Alisa',speaker:'紫藤亚里沙',show:fine('Alisa','怒斥','Option-ArmL-Off'),zh:'……喂，等等。先不管那只臭猫头鹰——你这家伙到底是谁啊！？',ja:'……おい、待てよ。あのクソフクロウは置いといて――てめえ、何者なんだよ！？'},
  {id:'q-alisa-02',actor:'Alisa',speaker:'紫藤亚里沙',zh:'在楼下我就觉得不对劲了！这里清一色全是女的，那只鸟张口闭口也都是“魔女”、“少女”！凭什么唯独混进来你这么一个男的！？',ja:'下でも変だと思ってたんだ！　ここは女ばっかりだし、あの鳥も『魔女』だの『少女』だの言ってたろ！　なんで男のお前だけ混じってんだよ！？'},

  {id:'q-coco-01',actor:'Coco',speaker:'泽渡可可',show:fine('Coco','嫌弃'),zh:'哈啊？就是说啊！刚才光顾着被怪物吓到了都没细想……魔女因子不是只有少女才有吗？',ja:'はぁ？　マジそれな！　さっきは化け物にビビってスルーしてたけど……魔女因子って少女にしか出ないんじゃね？'},
  {id:'q-coco-02',actor:'Coco',speaker:'泽渡可可',zh:'而且楼下除了最里面凑单的梅露露，我们全都是两人一间！凭什么唯独你一个男生被单独关在隔离间里啊？喂——你该不会是运营方塞进来监视我们的内鬼吧～？',ja:'しかも下の牢屋、一番奥で余ったメルル以外は全員二人部屋なのに、なんであんただけ別の個室なの？　ねえ――運営側が送り込んだスパイか監視員なんじゃね～？'},

  {id:'q-nanoka-01',actor:'Nanoka',speaker:'黑部奈叶香',sfx:'Sfx_Scenario_037',show:'Nanoka.Normal1',zh:'……独立单间。和我们不一样的待遇。',ja:'……独房。私たちとは違う扱い。'},
  {id:'q-nanoka-02',actor:'Nanoka',speaker:'黑部奈叶香',show:fine('Nanoka','困扰'),zh:'站着别动。把手拿到看得见的地方，解释清楚。',ja:'そこから動くな。手を見える場所に出して、説明して。'},

  {id:'q-margo-01',actor:'Margo',speaker:'宝生玛格',show:fine('Margo','似笑非笑'),zh:'哎呀，真是敏锐的发现呢。呵呵……',ja:'あら、鋭い発見ね。ウフフ……。'},
  {id:'q-margo-02',actor:'Margo',speaker:'宝生玛格',show:fine('Margo','冷眼'),zh:'仔细想想，刚刚二阶堂小姐冲上去送命、把大家都吓得魂飞魄散的时候，这位先生看起来可比我们冷静得多呀？莫非……你早就知道反抗看守会是什么下场？',ja:'よく考えてみれば、さっき二階堂さんが飛び出して殺された時、こちらのお兄さんはずいぶん落ち着いて見えたわ？　まさか……逆らったらどうなるか、最初から知っていたのかしら？'},

  {id:'q-hanna-01',actor:'Hanna',speaker:'远野汉娜',show:fine('Hanna','慌张','Pale1-1'),zh:'没、没错！要是你是他们派来监视我们、看我们互相残杀的帮凶，岂不是把我们都耍得团团转吗！',ja:'そ、そうですわ！　もしあなたが監視のために送り込まれた共犯者なら、わたくしたちを愚弄するにも程がありますわ！'},
  {id:'q-hanna-02',actor:'Hanna',speaker:'远野汉娜',show:fine('Hanna','怒斥','ArmL2'),zh:'快点老实交代，你到底为什么会在这里啊！本小姐才不信什么巧合呢！',ja:'さっさと白状なさい！　どうしてここにいるんですの！　偶然なんて信じませんわよ！'},

  {id:'q-miria-01',actor:'Miria',speaker:'佐伯米莉亚',show:fine('Miria','困扰','Sweat-1'),zh:'呃、等一下啦各位，别一下子这么剑拔弩张嘛……不过话说回来，帅哥你确实很可疑欸？总得给大家一个能接受的说法吧？',ja:'えっと、ちょっと待ってよみんな、そんなにピリピリしないで……でもまあ、お兄さん確かに怪しいよ？　納得できる説明は欲しいかなー。'},

  {id:'q-leia-01',actor:'Leia',speaker:'莲见蕾雅',show:'Leia.Normal1,ArmR3,ArmL2',zh:'冷静一点，各位。眼下刚死了人，内讧和恐慌只会正中幕后黑手的下怀。',ja:'落ち着いてくれ、みんな。人が死んだ直後に取り乱しては、相手の思う壺だ。'},
  {id:'q-leia-02',actor:'Leia',speaker:'莲见蕾雅',show:fine('Leia','困扰','ArmR3,ArmL2'),zh:'不过她们的疑虑合情合理。在场十二位都是女性，唯独你作为唯一男性身处此地、住着特殊单间，至今也尚未报上名号。',ja:'だが、彼女たちの疑念にも一理ある。ここにいる十二人は全員女性だ。なのに君だけ唯一の男性で、個室を与えられ、まだ名乗ってもいない。'},
  {id:'q-leia-03',actor:'Leia',speaker:'莲见蕾雅',show:'Leia.Pensive1,ArmR3,ArmL2',zh:'为了证明你并非敌方派来的监视者，能请你现在说清楚吗？你究竟是谁，为什么会被关进这座魔女监牢？',ja:'敵の監視者ではないと証明するためにも、今ここで話してもらえないか？　君は何者で、なぜこの魔女牢にいる？'},

  {id:'q-sherry-01',actor:'Sherry',speaker:'橘雪莉',show:fine('Sherry','星星眼','ArmR11,ArmL10'),zh:'哦哦！封闭监牢里混进来的唯一异性，经典的“局外人嫌疑”展开！我也超好奇，你身上难道真的也有魔女因子吗？',ja:'おおっ！　閉ざされた牢屋敷に紛れ込んだ唯一の異性、王道の部外者容疑展開ですね！　私も気になります、本当に魔女因子があるんですか？'},

  {id:'q-anan-01',actor:'AnAn',speaker:'夏目安安',show:fine('AnAn','困扰','Arms2'),zh:'『吾辈亦觉此人来历蹊跷。在阐明身份之前，请勿靠近吾辈三步之内。』',ja:'『わがはいも此奴の素性は怪しいと見る。正体を明かすまで、三歩以内に近づくでない』'},

  {id:'q-meruru-01',actor:'Meruru',speaker:'冰上梅露露',show:'Meruru.Fearful1',zh:'对、对不起……虽然很失礼……但大家现在都很害怕……请、请你先站在那里说明一下好吗……',ja:'ご、ごめんなさい……失礼なんですけど……みんな今すごく怖くて……そ、そこから説明してもらえますか……'},

  {id:'q-ema-01',actor:'Ema',speaker:'樱羽艾玛',show:'Ema.Cry1',zh:'那个……刚才在地下过道里，是你停下来帮了我的吧……',ja:'あの……さっき地下通路で、立ち止まって助けてくれたんだよね……'},
  {id:'q-ema-02',actor:'Ema',speaker:'樱羽艾玛',show:fine('Ema','慌张'),zh:'你、你也是什么都不知道、突然在牢房里醒来的，对吧……？不是坏人……对吧？',ja:'あなたも何もわからないまま、急に牢屋で目が覚めたんだよね……？　悪い人じゃない……よね？'},

  {id:'q-noah-01',actor:'Noah',speaker:'城崎诺亚',show:fine('Noah','困惑'),zh:'呐……你的颜色，和大家不太一样呢。你是谁？',ja:'ねえ……きみの色、みんなとちょっと違うね。だれなの？'},

  {id:'q-narr-end',actor:'',speaker:'',hideChars:true,zh:'吊灯惨白的光线压在每个人的头顶。十二道截然不同的目光——敌意、审视、猜忌、好奇与微弱的期盼——齐齐锁死在你的身上，等待着你的第一句回答。',ja:'シャンデリアの冷たい光が頭上から降り注ぐ。敵意、警戒、好奇、そしてわずかな期待――十二人分の視線が、あなたの最初の一言を待っている。'},
];

const qCopy = {
  ...Object.fromEntries(questioningScript.map(row => [row.id, [row.zh, row.ja]])),
  [questioningChoiceSpeak]: ['在酒馆输入框回应众人（接入 AI 续写）', '酒場の入力欄で皆に答える（AI 続行）'],
  [questioningChoiceContinue]: ['暂不介入，继续观看原作后续', '介入せず原作の続きを見る'],
};

const q = buildTrack(questioningPath);
q.emit('HideActors',{ActorIds:['MainBackground-Overlay']});
q.emit('HideAllCharacters');
q.emit('ModifyBackgroundExtended',{AppearanceAndTransition:'5_1'});
q.emit('PlayBgm',{BgmPath:'Bgm_33_1',Volume:1,Loop:1,FadeInDuration:0.6});
// StoryRun registers the roster when this existing UI command opens the book. Saved command indexes stay stable.
q.emit('ShowUI',{UINames:[{value:'ControlPanel'},{value:'AutoToggle'},{value:'WitchBookButtonUI'}]});
q.emit('SetCustomVariable',{Expression:'playerMetEma = true'});
q.emit('SetCustomVariable',{Expression:'playerQuestionedInLounge = true'});

for (const row of questioningScript) {
  if (row.sfx) q.emit('PlaySfxModified',{SfxPath:row.sfx,Volume:1,Loop:0});
  if (row.hideChars) {
    q.emit('HideAllCharacters');
  } else if (row.show) {
    q.emit('HideAllCharacters');
    q.emit('ModifyCharacterExtended',{IdAndAppearance:row.show,ScenePosition:[50]});
  }
  if (!row.actor) q.emit('StopVoice');
  q.say(row.id, row.actor);
}

q.label('WaitResponse');
q.emit('AutoSave');
q.choice(questioningChoiceSpeak,'SpeakInTavern');
q.choice(questioningChoiceContinue,'ContinueCanon');
q.emit('StopForChoice');

q.label('SpeakInTavern');
q.jump('WaitResponse');

q.label('ContinueCanon');
q.emit('BeginIf',{Expression:'playerQuestioningDirect'});
q.emit('GotoModified',{Path:{name:{value:questioningFollowup},value:{value:''}}},1);
q.emit('Return');

export const playerQuestioning = {
  track: q.finish(Object.fromEntries(Object.entries(qCopy).map(([id,pair])=>[id,pair[1]]))),
  text: new Map(Object.entries(qCopy).map(([id,pair])=>[id,{zh:pair[0]}])),
};
