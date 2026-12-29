import {actorNames} from './manosaba-ai-protocol.js';

// The eight phone stops on the main route. The fourth hearing in Act I is
// interrupted. The person at the phone and the verdict are independent.
export function executionPartner(chapter,dossier) {
  if(!/^Act0[12]_Chapter0[1-4]$/u.test(chapter))return;
  return claimPartner(chapter,null,dossier);
}

export function executionExchange(chapter,ja=false) {
  const hiro=chapter.startsWith('Act02_');
  if(ja)return hiro ?
    ['ヒロ、手が震えてもいい。僕もここにいる。','……気づいてたのね。もう少し、そばにいて。'] :
    ['エマ、こっちを見て。ゆっくり息をして。そばにいるよ。','……うん。もう少しだけ、ここにいてね。'];
  return ({
    Act01_Chapter01:['艾玛，慢慢来。我就在你旁边。','谢、谢谢你……那个，我能拉着你的袖子吗……？'],
    Act01_Chapter02:['艾玛，来，握着我的手。……好点了吗？','谢、谢谢你……明明你自己也在发抖，还来安慰我……'],
    Act01_Chapter03:['艾玛，手帕给你。我帮你挡着。','谢、谢谢……我、我还没跟雪莉说再见呢……'],
    Act01_Chapter04:['艾玛！我在这儿！听得见吗？','听、听得见……再叫我一声，好不好……？'],
    Act02_Chapter01:['希罗，我陪着你。……要我松手吗？','不许松。……你看前面。一直盯着我看干什么……'],
    Act02_Chapter02:['希罗，还在想奈叶香的事？跟我说说吧。','……你靠近点。我只说一遍。……我怕我弄错了。'],
    Act02_Chapter03:['希罗，靠我这边来吧。别人看不见。','……那你也不许看。肩膀借我一下……就一下。'],
    Act02_Chapter04:['希罗，你已经尽力了。','……别这么说。我好不容易才忍住的。手给我……再让我握一会儿。'],
  })[chapter];
}

// Free cross-examination only. Native trials keep their own handler and script.
export function claimPartner(chapter,witness,dossier) {
  const id=chapter.startsWith('Act02_') ? 'Hiro' : 'Ema';
  const p=dossier?.prisoners?.[id];
  if(id===witness || p && (p.alive===false || p.unlocked===false || p.missing || p.sequestered))return null;
  return {id,name:actorNames.get(id)};
}

// Both replies are choices, never an inferred player line. A challenge can be
// made with a poor exhibit. Neither route asserts that the witness lied.
export function conference({partner,actor,term,language},evidence) {
  const hiro=partner.id==='Hiro',ja=language==='ja';
  const name=actorNames.get(actor);
  const focus='「'+term+'」';
  const item=evidence && '「'+evidence.label+'」';
  const note=actor==='Hanna' && /便条|纸条|邀请文/u.test(term);
  const together=note && evidence?.id==='2-1';
  const sound=actor==='Leia' && /传来|听见|听到|响声|声音/u.test(term);
  const photo=actor==='Coco' && /尸体照片|附.{0,6}照片/u.test(term);
  const opening=hiro ? name+'说的'+focus+'。你想从哪里入手？' :
    name+'刚才说'+focus+'……你也在意这句话吗？';
  const prompt=item ? (hiro ? '就用'+item+'。你想核对哪一点？' : '好，我来出示'+item+'。要我怎么问？') :
    (hiro ? '别让这句话含糊过去。你想先确认什么？' : '嗯，我来问。你想先弄清哪件事？');
  let lines;
  if(photo && (!item || evidence.id==='2-1'))lines=[
    ['问她在哪里看到那张照片。','你说还附着照片。你亲眼看见它和邀请文放在一起了吗？'],
    ['先分清看到邀请文和照片的时间。','你第一次看见那张照片，是读邀请文的时候，还是后来？']
  ];
  else if(together)lines=[
    ['先把约定时间和读到便条的时间分开。','邀请文上写的是晚上八点。可你本人，是几点读到它的？'],
    ['问她，便条上哪句话让她去了那里。','可以指给大家看吗？这张邀请文上的哪一句，让你决定过去？']
  ];
  else if(note && !item)lines=[
    ['问她，什么时候读到便条的。','你说'+focus+'。那你第一次读到它，是几点？'],
    ['先问她在哪儿看到的。','你第一次看到那张便条的时候，它放在哪里？']
  ];
  else if(sound && evidence?.id==='6-5')lines=[
    ['问她是不是大家都听见的那一声。','你刚才说的，是发现尸体前大家都听见的那声玻璃碎响吗？'],
    ['把听见的声音和判断的方向分开。','大家听见的都像是玻璃碎了。可是，声音传来的方向，你是怎么确定的？']
  ];
  else if(sound && !item)lines=[
    ['问她凭什么能听出方向。','你听见响声时站在哪里？凭什么能听出方向？'],
    ['先问清响声前后发生了什么。','听见响声前你在做什么？听见之后呢？请按顺序说。']
  ];
  else if(item)lines=[
    ['请她对照证物，再说一次。','请看看'+item+'。刚才那句'+focus+'，你还坚持吗？'],
    ['让她指出能印证证言的地方。',item+'的哪一点能印证你说的'+focus+'？请指给大家看。']
  ];
  else lines=[
    ['问清她是怎么知道的。','关于'+focus+'，是你自己确认过的，还是别人告诉你的？'],
    ['让她按顺序再讲一遍。','你说'+focus+'。能从那之前发生的事开始，按顺序讲一遍吗？']
  ];
  const address=actor==='Hanna'?'汉娜':actor==='Leia'?'蕾雅':actor==='Coco'?'可可':name;
  const localized=ja && (photo && (!item || evidence.id==='2-1') ? [
    ['写真をどこで見たのか聞こう。','写真と案内が一緒にあったのを、自分の目で見たの？'],
    ['案内と写真を見た時刻を分けよう。','初めて写真を見たのは案内を読んだ時？　それとも後？']
  ] : together ? [
    ['約束の時間と読んだ時間を分けよう。','案内にあるのは夜八時。あなたが読んだのは何時だったの？'],
    ['どの一文を見て行ったのか聞こう。','案内のどの一文を読んで、行こうと思ったの？']
  ] : note && !item ? [
    ['いつ読んだのか聞こう。','最初にそのメモを読んだのは何時？'],
    ['どこで見たのか聞こう。','初めてそのメモを見た時、どこに置いてあったの？']
  ] : sound && evidence?.id==='6-5' ? [
    ['みんなが聞いた音か確かめよう。','遺体を見つける前に、みんなが聞いたガラスの割れる音のこと？'],
    ['音の種類と方向を分けよう。','ガラスの割れるような音だった。けれど、どうやって方向を確かめたの？']
  ] : sound && !item ? [
    ['方向が分かった理由を聞こう。','その時どこにいたの？　どうして方向が分かったの？'],
    ['音の前後のことを聞こう。','その音を聞く前と後に何をしていたのか、順番に話して。']
  ] : item ? [
    ['証拠と照らして、もう一度聞こう。',item+'を見ても、まだ'+focus+'と言えるの？'],
    ['証言の根拠を示してもらおう。',item+'のどこが'+focus+'の裏付けになるの？']
  ] : [
    ['どうして知っているのか聞こう。',focus+'のこと、自分で確かめたの？　誰かから聞いたの？'],
    ['順を追って話してもらおう。',focus+'の前から、順を追って話してくれる？']
  ]);
  return {
    opening:ja ? focus+'……この言葉が気になるの？' : opening,
    prompt:ja ? (item ? item+'を見せて、何を確かめる？' : '何から確かめようか？') : prompt,
    options:lines.map(([hint,question],i)=>({
      hint,question:address+(hiro?'，':'，等一下！')+question,
      label:ja ? localized[i][0] : hint,
      spoken:ja ? localized[i][1] : undefined
    }))
  };
}

export function challengeDraft({actor,term,partner},evidence,exchange) {
  const action=evidence ? '出示「'+evidence.label+'」，反驳' : '追问';
  const target=action+actorNames.get(actor)+'证言中的「'+term+'」。';
  const words=partner && exchange ? '我低声对'+partner.name+'说：“'+exchange.hint+'”'+
    partner.name+'随即当庭问道：“'+exchange.question+'”' : '';
  return '（'+target+words+'）';
}
