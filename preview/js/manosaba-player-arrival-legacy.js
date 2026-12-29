// Released 2.4.0 saves store command indices in this track. Only legacy bookmarks enter it.
export const playerOpeningPath = 'Player/Arrival';
export const arrivalIntro = 'arrival-call';
export const arrivalPlayerLines = new Set(['arrival-answer','arrival-neighbor']);

const copy = {
  [arrivalIntro]:['牢门外响起钥匙声。看守翻开点名册，叫到了你的名字。','鉄扉の向こうで鍵が鳴った。看守が名簿をめくり、あなたの名前を呼ぶ。'],
  'arrival-knock':['里面的人，听得见吗？','中にいる者、聞こえるか？'],
  'arrival-answer':['听得见。你是谁？','聞こえる。あなたは誰だ？'],
  'arrival-neighbor':['隔壁也有人吗？','隣にも誰かいるのか？'],
  'arrival-guard':['这里的人都叫我看守。还有什么想问的，趁现在。','ここでは皆、私を看守と呼ぶ。他に聞きたいことがあれば今のうちだ。'],
  'arrival-ema':['我在！我叫樱羽艾玛。你也刚醒吗？','いるよ！　私は桜羽エマ。あなたも今起きたところ？']
};

const commands = [], labels = [];
function emit(type,values={},indent=0) {
  const line = commands.length;
  commands.push({type,line,rid:line,indent,params:Object.fromEntries(Object.entries(values).map(([k,value])=>[k,{value}]))});
}
const say = (id,actor='') => emit('PrintTextModified',{AuthorId:actor,Text:{parts:[{id}]}});
const label = name => labels.push({name,line:commands.length});
const jump = (name,indent=0) => emit('GotoModified',{Path:{name:{value:''},value:{value:name}}},indent);
function choice(id,destination) {
  emit('AddChoice',{ChoiceSummary:{parts:[{id}]},ButtonPath:'ChoiceButtons/Adv/Default'});
  jump(destination,1);
}
emit('HideActors',{ActorIds:['MainBackground-Overlay']});
emit('ModifyBackgroundExtended',{AppearanceAndTransition:'1_1'});
emit('ShowUI',{UINames:[{value:'ControlPanel'},{value:'AutoToggle'},{value:'WitchBookButtonUI'}]});
emit('AutoSave');
say(arrivalIntro);
say('arrival-knock','Jailer');
choice('arrival-answer','Guard');
choice('arrival-neighbor','Neighbor');
emit('StopForChoice');
label('Guard');
say('arrival-answer');
emit('AutoSave');
say('arrival-guard','Jailer');
jump('End');
label('Neighbor');
say('arrival-neighbor');
emit('UpdateWitchBook',{Category:'Profile',Id:'Ema',Version:1});
emit('AutoSave');
say('arrival-ema','Ema');
label('End');

const track = {path:playerOpeningPath,commands,labels,textMap:Object.fromEntries(Object.entries(copy).map(([id,pair])=>[id,pair[1]]))};
export const playerOpening = {track,text:new Map(Object.entries(copy).map(([id,pair])=>[id,{zh:pair[0]}]))};
