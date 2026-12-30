import './manosaba-prison-model.js';
import './manosaba-stat-fx.js';
import './manosaba-imprint-page.js';
import './manosaba-dossier.js';
import {attachRelations} from './manosaba-relation-view.js';
import {bookData} from './manosaba-trial.js';
import {playerEntry} from './manosaba-player-entry.js';
import {dateLabel} from './manosaba-story-time.js';

const japanese = {
  '主角档案侧签':'主人公の記録','人物':'人物','拓印':'刻印','身份':'身分','身份尚未公开':'身分は未公開',
  '当前周目':'現在の周回','第一周目':'一周目','第二周目':'二周目','幸存人数':'生存人数',' 人':'人',
  '按最初入狱的十三名囚犯统计，去向待核者暂不计入。':'収監時の十三人のうち、行方不明者を除いた人数。',
  '已拓印净印':'取得した刻印','结缘拓印魔法':'絆の刻印魔法','解开最终心锁后，净印常驻。':'最後の心の枷を解くと、刻印は永続する。',
  '十二枚常规净印':'十二の通常刻印','纹章详情':'刻印の詳細','终极净印':'終極の刻印','净印':'刻印','未解锁':'未解放',
  '尚无净印':'刻印は未取得','来源':'使い手','常驻效果':'永続効果','对你的警戒':'あなたへの警戒','高':'高',
  '正把你视为威胁。':'はあなたを脅威と見ている。','死亡回溯':'死に戻り','洗脑':'洗脳','液体操纵':'液体操作',
  '视线诱导':'視線誘導','交换':'入れ替わり','模仿':'模倣','幻视':'幻視','点火':'発火','怪力':'怪力','飘浮':'浮遊','千里眼':'千里眼','治愈':'治癒',
  '死亡时可回到此前的时间。':'死亡すると、過去の時点に戻れる。','可让信服你话语的人听从简单指令。':'あなたの言葉を信じた相手に、簡単な指示を聞かせる。',
  '可让画纸上的墨迹流动。':'画用紙の上のインクを動かせる。','可把他人的视线引向指定位置。':'相手の視線を狙った場所に誘導する。',
  '可与他人互换人格。':'他人と人格を入れ替えられる。','可模仿听过的声音。':'聞いたことのある声をまねできる。',
  '可从物品中窥见过去或未来的片段。':'物に宿る過去や未来の断片をのぞける。','可点燃眼前的物体。':'目の前の物に火をつけられる。',
  '可徒手抬起重物。':'重い物を素手で持ち上げられる。','可让身体浮离地面。':'自分の体を地面から浮かせられる。',
  '可感知远处的景象与声音。':'遠くの光景や音を感じ取れる。','可使受伤的身体恢复原状。':'傷ついた体を元の状態に戻せる。',
  '可调用月代雪的诅咒魔法。':'月代ユキの呪いの魔法を使える。',
  '概况':'概況','返回手机菜单':'メニューに戻る','好感度':'好感度','好感':'好感度','连带':'連動・','尚未记录':'未記録','点':'点',
  '当前进度尚未收录人物。':'現在、登録されている人物はいません。','正在翻开概况……':'記録を開いています……',
  '最近变化':'最近の変化','尚无记录':'記録なし','隐藏档案':'秘密の記録','囚犯编号':'囚人番号',
  '魔女化形态':'魔女化形態','羁绊归属':'絆の帰属','旧影未动':'変わらぬ面影','旧影剥落':'剥がれる面影',
  '墨痕易影':'墨に染まる面影','荆棘合拢':'閉じた茨','翻看背面私语':'裏の言葉を見る','合上背面私语':'表に戻す',
  '独占欲':'独占欲','平静':'平静','戒备他人':'警戒','暗中尾随':'密かに尾行','独占欲失控':'独占欲の暴走',
  '囚犯胶片':'囚人のフィルム','心结未解':'心の枷','告急':'警戒','向左翻阅胶片':'前のフィルム','向右翻阅胶片':'次のフィルム',
  '关系勋章':'絆の章','查看四勋章含义':'四つの勲章の説明','翻阅档案附记':'記録の追記を見る',
  '戒备':'警戒','信任':'信頼','羞怯':'はにかみ','永牢幽闭':'永久独房に幽閉','确认死亡':'死亡確認','去向待核':'所在未確認',
  '大魔女':'大魔女','魔女残骸':'魔女の残骸','案件档案':'事件記録','案件状态':'事件の状況','死因记录':'死因の記録',
  '死因待补录':'死因は未記録','生前档案':'生前の記録','返回案件':'事件記録に戻る','查看魔女化':'魔女化した姿を見る','返回神情肖像':'面影に戻る',
  '记录出处':'記録の出典','处境记录':'現況の記録','原作图鉴 · 人物记录':'原作図鑑・人物記録','原作剧情':'原作シナリオ','魔女审判':'魔女裁判','剧情':'物語',
  '返回变化':'変化に戻る','档案附记':'記録の追記','四勋章':'四つの勲章','旧日羁绊':'かつての絆','探视':'面会',
  '心结':'心の枷','魔女化':'魔女化','秘密':'秘密','尚未吐露':'未告白','人物档案':'人物記録','心动':'ときめき','嫉妒':'嫉妬',
  '待交付秘密':'秘密の告白を待つ','待公开站队':'公の場での決意を待つ','待直面心理创伤':'傷と向き合う時を待つ',
  '已敞开心扉':'心を開いた','暂无阻隔':'障壁なし','初动试探':'手探り','暗生情愫':'恋心の芽生え','深陷倾心':'深い恋慕',
  '临界暴走':'暴走寸前','因子活跃':'因子の活性化','潜伏压抑':'潜伏',
  '关系勋章说明':'絆の勲章について','红杠＝心结待解':'赤い線は心の枷','初识试探':'出会いと模索',
  '暗结同盟':'秘密の同盟','偏爱倾心':'募る想い','创伤平息':'傷の癒やし','心结待解':'心の枷',
  '达30交付秘密':'30で秘密を明かす','达60公开站队':'60で公に選ぶ','达85直面创伤':'85で傷と向き合う',
  '计入安息魔力':'安息の儀式に参加','挂坠可翻面':'ロケットの裏が開く','Ⅳ + 归属≥90':'Ⅳ + 絆の帰属≥90',
  '初识建立联系；好感达 30 压红杠，需「交付秘密」破结。':'出会いから生まれた絆。好感度30で秘密を打ち明けると、次の段階に進む。',
  '共享隐秘过往；好感达 60 需「公开站队」，动摇旧日羁绊。':'互いの過去を知る。好感度60で公の場で味方を選ぶと、以前の絆が揺らぐ。',
  '重心转向你，嫉妒易反扑；达 85 需「直面心理创伤」。':'想いが傾くほど嫉妬も募る。好感度85で心の傷と向き合う。',
  '心理创伤抚平，好感解至 100，点亮魔女安息仪式席位。':'心の傷が癒え、好感度の上限が100になる。魔女の安息の儀式に加わる。',
  '终阶朱红印；挂坠荆棘合拢，点击翻看私语。':'終の朱印。茨に包まれたロケットを裏返すと、秘密の言葉が読める。',
  '五维':'能力','当前状态':'現在の状態','居所':'居室','时序':'時系列','处境':'現況','警戒动向':'警戒状況',
  '名单外误收个体 · 同受审判规则约束':'名簿外収監個体・裁判規則の適用対象',
  'B1F · 0号临时单间':'B1F・0号仮独房','暂无异常警戒':'特段の警戒なし',
  '五维能力':'五維ステータス','五维速览':'五維一覧','总阶位':'総合ランク',
  '知识':'知識','勇气':'度胸','灵巧':'器用さ','体贴':'優しさ','魅力':'魅力',
  '凌晨':'未明','清晨':'早朝','放风':'自由時間','中午':'正午','午后':'午後','傍晚':'夕方','黄昏':'夕暮れ','深夜':'深夜',
  '最近成长':'最近の成長','尚无成长记录':'成長記録はまだありません','预览升级演出':'演出プレビュー'
};

export function createOverview(onBack) {
  const panel = document.createElement('section');
  panel.id = 'ma-overview';
  panel.className = 'ma-menu-screen ma-overview';
  panel.hidden = true;
  panel.setAttribute('role','dialog');
  panel.setAttribute('aria-modal','true');
  let revision = 0, view = null;
  let previousState, previousProfile, playerView;

  function placeholder(message,translate,backLabel) {
    const stage = document.createElement('section');
    stage.className = 'pd-dossier pd-placeholder';
    const heading = document.createElement('h1');
    heading.className = 'pd-title';
    heading.textContent = translate('概况');
    const close = document.createElement('button');
    close.type = 'button';
    close.className = 'pd-close';
    close.setAttribute('aria-label',backLabel);
    close.onclick = onBack;
    const status = document.createElement('p');
    status.className = 'pd-status';
    status.setAttribute('role','status');
    status.textContent = translate(message);
    stage.append(heading,close,status);
    panel.replaceChildren(stage);
  }

  async function show({state,profiles = {},playerProfile,publicIdentity,authors,language = 'zh',selectedId,visit,backLabel,refresh,ritualKnown,audio,openStats,calendar,chooseActivity,closeMenu,openRelations} = {},returnToVisit = false) {
    const current = ++revision;
    view?.dispose();
    view = null;
    const ja = language === 'ja';
    const translate = text => ja ? japanese[text] ?? text : text;
    const back = backLabel || translate('返回手机菜单');
    const known = PrisonModel.ids.filter(id => profiles[id] > 0 && state?.prisoners[id] && state.prisoners[id].unlocked!==false);
    if (state?.globals.yuki_unlocked && state.prisoners.Yuki && state.prisoners.Yuki.unlocked!==false) known.push('Yuki');
    panel.lang = ja ? 'ja' : 'zh-Hans';
    panel.setAttribute('aria-label',translate('概况'));
    if (!known.length && !playerProfile) {
      placeholder('当前进度尚未收录人物。',translate,back);
      return;
    }

    placeholder('正在翻开概况……',translate,back);
    // The relationship pages are still usable if an optional native bio is unavailable.
    const catalog = await bookData().catch(() => null);
    if (current !== revision) return;
    const entries = catalog?.entries.Profile || {};
    const player = playerEntry(playerProfile,authors || catalog?.authors,language,publicIdentity ?? '');
    if (!playerView || previousState!==state || previousProfile!==playerProfile?.id) {
      playerView = {tab:'front',seal:null,stat:'knowledge',demoStep:0};
      previousState = state;
      previousProfile = playerProfile?.id;
    }
    const ids = player ? [player.id,...known] : known;
    if (openStats && selectedId===player?.id) playerView.tab = 'stats';
    const entry = id => entries[id]?.[profiles[id]];
    const name = id => (entry(id) || entries[id]?.[1])?.name?.[ja ? 'ja' : 'zh'] || (id==='Yuki' && ja ? '月代ユキ' : state.prisoners[id].name);
    const portraitNames = new Map(known.map(id => [state.prisoners[id].name,name(id)]));
    const api = {
      ids, player, playerView, name, translate, language, backLabel:back, go:onBack, audio, calendar,
      dateLabel:dateLabel(state.globals?.day,language),
      statStar:new URL('../assets/dossier/player-stats-star.png',import.meta.url).href,
      medals:ritualKnown ? PrisonModel.medals : PrisonModel.medals.map(medal => medal.tier === 4
        ? {...medal,gate:ja?'好感度の上限が100になる':'好感上限升至 100',
          desc:ja?'心の傷が癒え、好感度の上限が100になる。':'心理创伤抚平，好感上限升至 100。'} : medal),
      expressionBase:new URL('../assets/dossier/expressions/',import.meta.url),
      draft:chooseActivity && closeMenu && (key=>{if(chooseActivity(key))closeMenu();}),
      visit:typeof visit === 'function' ? async (id,present) => {
        if(PrisonModel.fateOf(state.prisoners[id])!=='alive') return;
        const changed = await visit(id,present);
        if (changed && typeof refresh === 'function' && current === revision)
          await show({...refresh(), selectedId:id, backLabel,closeMenu,openRelations:!!present},!present);
      } : undefined,
      asset:file => '/resource/'+file,
      locket:index => new URL('../assets/dossier/locket-'+index+'.png',import.meta.url).href,
      anchor:text => portraitNames.get(text) || text,
      profile:id => entry(id)?.description?.[ja ? 'ja' : 'zh']?.replace(/<br\s*\/?>/gi,'\n').replace(/<[^>]+>/g,'').trim(),
      select(id) {
        if (current !== revision || !ids.includes(id)) return;
        view?.dispose();
        const dossier = window.renderDossier(panel,state,id,api);
        const relations=attachRelations(panel,state,id,api);
        view={backInner:()=>relations.close() || dossier.backInner(),dispose:relations.dispose,openRelations:relations.open};
      }
    };
    const heldFocus = panel.contains(document.activeElement);
    api.select(ids.includes(selectedId) ? selectedId : ids[0]);
    if(openRelations)view.openRelations();
    else if (returnToVisit) {
      panel.querySelector('.pd-notes[data-notes]')?.click();
      panel.querySelector('.pd-visit')?.focus({preventScroll:true});
    } else if (heldFocus) panel.querySelector('.pd-close')?.focus({preventScroll:true});
  }

  return {
    panel, show,
    backInner:() => view?.backInner() || false,
    hide() { revision++; view?.dispose(); view = null; panel.replaceChildren(); }
  };
}
