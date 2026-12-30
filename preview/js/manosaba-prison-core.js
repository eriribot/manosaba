// Shared by the file:// review page and the production story player.
(() => {
  'use strict';
  const roster = {
    Ema:'樱羽艾玛', Hiro:'二阶堂希罗', AnAn:'夏目安安', Noah:'城崎诺亚', Leia:'莲见蕾雅',
    Miria:'佐伯米莉亚', Margo:'宝生玛格', Nanoka:'黑部奈叶香', Alisa:'紫藤亚里沙',
    Sherry:'橘雪莉', Hanna:'远野汉娜', Coco:'泽渡可可', Meruru:'冰上梅露露'
  };
  const ids = Object.freeze(Object.keys(roster));
  const thresholds = [30,60,85,100];
  const gates = ['SECRET_30','BREAK_60','TRAUMA_85','NONE'];
  const periods = ['清晨','放风','黄昏','深夜'];
  const playerStats = Object.freeze([
    {id:'knowledge',name:'知识',ja:'知識',aliases:['知识','知識','knowledge'],
      titles:['初涉浅闻','博闻强记','洞悉脉络','明察秋毫','智慧源泉'],
      jaTitles:['駆け出し','物知り','博学多識','明察秋毫','知恵の泉']},
    {id:'guts',name:'勇气',ja:'度胸',aliases:['勇气','勇氣','度胸','胆量','guts'],
      titles:['尚存犹豫','临危不乱','直面锋芒','无畏逆风','狮王之心'],
      jaTitles:['なくもない','肝っ玉','度胸満点','大胆不敵','ライオンハート']},
    {id:'proficiency',name:'灵巧',ja:'器用さ',aliases:['灵巧','靈巧','器用さ','手巧','proficiency'],
      titles:['笨拙生疏','熟稔灵便','心思缜密','巧手破局','点石成金'],
      jaTitles:['ぎこちない','それなり','器用貧乏','職人芸','超絶技巧']},
    {id:'kindness',name:'体贴',ja:'優しさ',aliases:['体贴','體貼','優しさ','温柔','kindness'],
      titles:['略显生分','善解人意','温柔笃定','抚平伤痕','大慈大悲'],
      jaTitles:['大人しい','聞き上手','心優しい','慈悲深い','大慈大悲']},
    {id:'charm',name:'魅力',ja:'魅力',aliases:['魅力','charm'],
      titles:['平平无奇','引人注目','从容服众','万众瞩目','超凡脱俗'],
      jaTitles:['存在感薄め','気になる存在','注目の的','カリスマ','魔性の魅力']}
  ].map(s => Object.freeze({...s,aliases:Object.freeze(s.aliases),titles:Object.freeze(s.titles),jaTitles:Object.freeze(s.jaTitles)})));
  const statMap = Object.fromEntries(playerStats.map(s => [s.id, s]));
  const statAliasMap = Object.fromEntries(playerStats.flatMap(s => s.aliases.map(a => [a.toLowerCase(), s.id])));
  const resolveStatId = raw => typeof raw === 'string' ? statAliasMap[raw.trim().toLowerCase()] || null : null;
  const statRank = value => {
    const v = clamp(value);
    return v >= 80 ? 5 : v >= 60 ? 4 : v >= 40 ? 3 : v >= 20 ? 2 : 1;
  };
  function statInfo(id, value, language = 'zh') {
    const def = statMap[id] || playerStats[0];
    const v = clamp(value);
    const rank = statRank(v);
    const ja = String(language).toLowerCase().startsWith('ja');
    return {
      id: def.id, name: ja ? def.ja : def.name, value: v, rank, max: rank >= 5,
      title: (ja ? def.jaTitles : def.titles)[rank - 1],
      nextThreshold: rank >= 5 ? 100 : rank * 20,
      progressInRank: rank >= 5 ? 1 : (v - (rank - 1) * 20) / 20
    };
  }
  function defaultPlayerState() {
    return {
      stats: Object.fromEntries(playerStats.map(s => [s.id, 10])),
      recent_stat_changes: [],
      room: 'B1F · 0号临时单间',
      status_note: ''
    };
  }
  const medals = Object.freeze([
    {tier:1,symbol:'Ⅰ',name:'初识试探',range:'0–30',gate:'达30交付秘密',
      desc:'初识建立联系；好感达 30 压红杠，需「交付秘密」破结。'},
    {tier:2,symbol:'Ⅱ',name:'暗结同盟',range:'30–60',gate:'达60公开站队',
      desc:'共享隐秘过往；好感达 60 需「公开站队」，动摇旧日羁绊。'},
    {tier:3,symbol:'Ⅲ',name:'偏爱倾心',range:'60–85',gate:'达85直面创伤',
      desc:'重心转向你，嫉妒易反扑；达 85 需「直面心理创伤」。'},
    {tier:4,symbol:'Ⅳ',name:'创伤平息',range:'85–100',gate:'计入安息魔力',
      desc:'心理创伤抚平，好感解至 100，点亮魔女安息仪式席位。'},
    {tier:5,symbol:'契',name:'荆棘合拢',range:'Ⅳ + 归属≥90',gate:'挂坠可翻面',
      desc:'终阶朱红印；挂坠荆棘合拢，点击翻看私语。'}
  ]);
  const profiles = Object.freeze({
    Ema:{
      magic:'杀死魔女的魔法',canon_anchor:'二阶堂希罗',
      secret:'曾目睹月代雪离去却不敢回想的愧疚',
      private_note:'对不起，希罗……这一次，我想只抓紧你的手。',
      flutter:[
        '放风时总下意识跟在你半步之后，递水时指尖微微发烫。',
        '只要你一开口，她便不再回头寻找希罗的身影，只悄悄攥住你的衣角。'
      ],
      jealousy:[
        '看见你和别的少女低声交谈时，她把画本抱紧在胸口，眼神暗了下去。',
        '“为什么你也能那样对别人笑呢……明明先拉住我手的人是你。”'
      ],
      witch:[
        '不安蔓延开来，她低头盯着颤抖的手心，害怕体内异样的魔法随时失控。',
        '指尖渗出冰冷的黑色气息，【杀死魔女的魔法】在恐惧中剧烈躁动。'
      ],
      trust_log:'放风时悄悄靠近了你半步',
      jealousy_log:'看见你与{target}低声交谈，眼底一暗',
      witch_log:'恐惧令【杀死魔女的魔法】趋于活跃'
    },
    Hiro:{
      magic:'死亡回溯',canon_anchor:'樱羽艾玛',
      secret:'曾多次直面死亡回溯，却不敢再提起雪的名字',
      private_note:'旧的约定到此为止。即便重来一百次，我选的也只有你。',
      flutter:[
        '嘴上仍冷着脸说“别做多余的事”，却在巡逻前替你把走廊动静先看了一遍。',
        '她不再把艾玛列在首位，而是把你的安危写进了下一次回溯的唯一前提。'
      ],
      jealousy:[
        '目光冷冷停在你刚离开的那扇牢门上，合起书页的力道重了一分。',
        '“你和她独处了十七分钟。如果重来一次，我不会让你走近那间房。”'
      ],
      witch:[
        '她压低呼吸强撑理性，指节泛白，过去死前的剧痛记忆正隐隐回涌。',
        '眼底浮现死寂般的执拗，哪怕撕裂【死亡回溯】的创伤也要将局面攥在手里。'
      ],
      trust_log:'嘴上冷淡却替你拦下了巡逻视线',
      jealousy_log:'冷眼记下了你与{target}独处的时间',
      witch_log:'执念刺痛【死亡回溯】的心理创伤'
    },
    AnAn:{
      magic:'洗脑',canon_anchor:'城崎诺亚',
      secret:'家人曾暴露在【洗脑】魔法下沦为提线木偶',
      private_note:'吾辈不想再怕幸福了……前提是，你只能听吾辈一个人的话。',
      flutter:[
        '素描本翻开的速度慢了下来，字迹末尾多了一个不敢直视你的小小句点。',
        '她合上写满『吾辈』的画册，第一次轻声用自己的声音唤了你的名字。'
      ],
      jealousy:[
        '在素描本上用力划掉刚写的字，笔尖差点戳穿纸页，抬头瞪着你身旁的人。',
        '纸页密密麻麻写满『不准看别人』，喉间挤出险些发动【洗脑】的低哑吐息。'
      ],
      witch:[
        '一想到“变得幸福”就本能发抖，她缩回角落死死捂住嘴不敢发声。',
        '恐惧与占有欲绞在一起，素描本上的字迹扭曲成失控的【洗脑】指令。'
      ],
      trust_log:'在素描本角落写下给你的小字',
      jealousy_log:'在素描本上划烂了{target}的名字',
      witch_log:'害怕失去与幸福，【洗脑】魔力失控外溢'
    },
    Noah:{
      magic:'液体操纵',canon_anchor:'夏目安安',
      secret:'被称为【气球】的过去，以及画作被窥见时的窒息感',
      private_note:'安安不会生气吧……现在诺亚画布上，全部都是你哦。',
      flutter:[
        '原本谁都不准靠近的画室，如今会给你留出一张沾着颜料的木凳。',
        '她把颜料抹在你手背上，歪着头说：“只有你可以看诺亚还没画完的画哦。”'
      ],
      jealousy:[
        '画笔停在半空，调色盘里的深红液体无声地朝你的鞋尖蔓延了一寸。',
        '“你身上有别人的气味……诺亚要把你画进只属于诺亚的画里，谁也不给看。”'
      ],
      witch:[
        '颜料水珠不安地顺着画架边缘滑落，她抱紧膝盖不让人看清画布。',
        '画室里的颜料与水渍违背重力爬上墙面，【液体操纵】翻涌成暗红漩涡。'
      ],
      trust_log:'破例让你留在了她的画室里',
      jealousy_log:'察觉你沾着{target}的气息，颜料漫过地板',
      witch_log:'创伤被触动，【液体操纵】失控翻涌'
    },
    Leia:{
      magic:'视线诱导',canon_anchor:'舞台上的掌声',
      secret:'为了赢得母亲与观众的注视，几乎耗尽了真实的自己',
      private_note:'聚光灯和旧台词都不要了。我的唯一观众，只能是你。',
      flutter:[
        '排练般完美的微笑松懈了一瞬，她轻声问你刚才是不是一直在看着她。',
        '她说就算整座剧场空无一人，只要观众席上坐着你，这出戏就足够完整。'
      ],
      jealousy:[
        '你移开视线的那一秒，她的笑意僵在嘴角，指尖无意识攥紧了裙摆。',
        '“为什么你的眼睛落在她身上？看着我——用【视线诱导】也好，你只能看着我！”'
      ],
      witch:[
        '害怕再度沦为无人注视的配角，她反复对着玻璃确认自己的笑容。',
        '双眸泛起危险的剧场聚光般暗芒，【视线诱导】本能地强迫周围聚焦于她。'
      ],
      trust_log:'卸下舞台腔调，认真问你有没有看她',
      jealousy_log:'见你的视线落在{target}身上，笑意骤冷',
      witch_log:'不受注视的恐惧引爆了【视线诱导】'
    },
    Miria:{
      magic:'互换',canon_anchor:'那位「老师」',
      secret:'曾因照片外泄几乎崩溃，靠模仿「老师」的口吻才勉强站稳',
      private_note:'我不想再学「老师」说话了——就以米莉亚的身份，留在你身边吧。',
      flutter:[
        '说着说着忘了装大叔口吻，脸一红又慌忙咳了两声把头发别到耳后。',
        '在你面前，她终于不再借用任何人的壳子，用原本少女的声音向你撒娇。'
      ],
      jealousy:[
        '勉强笑着调侃“大叔我可不吃醋”，可手指早已把衣袖绞得发皱。',
        '“要是能用【互换】变成她就好了……那样你现在对着笑的人就是我了吧？”'
      ],
      witch:[
        '一想到过往照片和嘲笑，她下意识抱紧双臂，声音重新僵硬成他人的腔调。',
        '模仿的面具寸寸崩裂，被曝光与抛弃的恐惧令【互换】魔力发出失控共鸣。'
      ],
      trust_log:'忘了装大叔口吻，对你露出了真实笑容',
      jealousy_log:'嘴上调侃你和{target}，手指却绞紧衣袖',
      witch_log:'伪装崩裂，【互换】魔法在恐慌中失控'
    },
    Margo:{
      magic:'模仿',canon_anchor:'扭曲的旧日宠爱',
      secret:'自幼在虐待中长大，只要听见“爱”字就会本能地发抖',
      private_note:'我终于不怕“被爱”这两个字了——但你的偏爱，不许分给别人。',
      flutter:[
        '她模仿别人的笑声逗你，却在你认真回应时罕见地怔住了两秒。',
        '她不再拿谎言试探你的底线，把颈侧靠在你掌心，低声确认这是不是真的温柔。'
      ],
      jealousy:[
        '微笑着精准模仿出那位少女刚才喊你名字的腔调，语尾却冷得像冰。',
        '“原来你的温柔也是可以分着给的呀……真像我以前最讨厌的那种‘爱’呢。”'
      ],
      witch:[
        '她笑着把玩袖扣，可眼底早已没了温度，像随时准备先一步毁掉一切信任。',
        '喉间叠出数道真假难辨的轻笑，对【被爱】的创伤反噬成冰冷的杀人冲动。'
      ],
      trust_log:'收起了试探的假笑，认真听你把话说完',
      jealousy_log:'笑着模仿起{target}喊你名字的腔调',
      witch_log:'对“被爱”的创伤反噬，笑声透出杀意'
    },
    Nanoka:{
      magic:'幻视',canon_anchor:'化作看守的姐姐',
      secret:'追随成为【残骸】的姐姐潜入监牢，一直藏着六发魔法枪',
      private_note:'姐姐，我已经找到能并肩走下去的人了。这一次，换我守着你。',
      flutter:[
        '擦拭魔法枪时不再背对着你，甚至默许你走到她抬枪警戒的死角里。',
        '她压低枪口，说这一次不想再只顾着被保护，只想和你并肩走出围墙。'
      ],
      jealousy:[
        '指尖掠过你留下的杯沿发动了【幻视】，看清画面后眸色骤然沉了下来。',
        '“我看到了——刚才在走廊里，你对她伸出了手。离她远一点，这是警告。”'
      ],
      witch:[
        '她按住隐隐作痛的额角，【幻视】带来的过度负担让呼吸变得急促。',
        '无休止的【幻视】过载令太阳穴青筋隐现，杀意与失去至亲的恐惧涌上枪膛。'
      ],
      trust_log:'放下了警戒，默许你站在她身侧',
      jealousy_log:'用【幻视】瞥见你与{target}的画面，神色骤沉',
      witch_log:'【幻视】过载，压抑的杀意逼近临界'
    },
    Alisa:{
      magic:'点火',canon_anchor:'未曾责怪她的大人们',
      secret:'关于那场火灾的悔恨',
      private_note:'旧的罪孽我已经放下了。从今往后，这把火只为你一个人烧。',
      flutter:[
        '嘴上骂着“你好烦”，却在放风起风时拉低兜帽，往你身旁挪了半步。',
        '她在没人的角落摘下口罩，别过脸小声说：“只有你……没有把我当成怪物。”'
      ],
      jealousy:[
        '指尖噼啪跳起一簇火星，口罩上方那双红瞳死死锁着你刚聊过天的方向。',
        '“啧……刚答应替我守住秘密，转头就往别人牢房钻？再敢那样，我连那扇门一起烧了！”'
      ],
      witch:[
        '兜帽下的呼吸越来越重，火场的焦糊味仿佛又涌回鼻尖，指尖灼热发烫。',
        '暴烈的赤焰从袖口失控蹿起，自责与怒火搅成灼人热浪，指甲暗暗伸长。'
      ],
      trust_log:'嘴硬骂了句烦人，却往你身旁挪了半步',
      jealousy_log:'盯着你和{target}，指尖跳起火星',
      witch_log:'自责引燃袖口，【点火】失控'
    },
    Sherry:{
      magic:'怪力',canon_anchor:'远野汉娜',
      secret:'年幼时在福利机构酿成的血案，以及强装普通的自欺',
      private_note:'对不起啦汉娜，我找到真正的专属搭档了。别松开我的手哦。',
      flutter:[
        '拉着你当她的“名侦探搭档”，可一牵到你的手，便刻意放轻力道生怕弄疼你。',
        '她不再拼命假装没心没肺，靠在你肩头问：“就算我不是普通人，你也不会逃吧？”'
      ],
      jealousy:[
        '笑容依旧灿烂，手里攥着的铁栏杆却悄无声息地被【怪力】捏出了一道浅印。',
        '“咦～搭档刚才和别人也那么要好呀？真奇怪，胸口闷得快控制不住力气了呢。”'
      ],
      witch:[
        '她反复轻念“我只是个普通人”，指关节却攥得咔嗒作响。',
        '明快的笑声骤然低了半度，【怪力】失去克制，随时会把理性与障碍一并捏碎。'
      ],
      trust_log:'挽起你的手腕，却小心翼翼收住了力道',
      jealousy_log:'笑着看你与{target}告别，铁栏被捏出浅印',
      witch_log:'“普通人”的自欺破碎，【怪力】濒临失控'
    },
    Hanna:{
      magic:'飘浮',canon_anchor:'橘雪莉',
      secret:'曾抛下家人离去的愧疚，以及夜里反复袭来的重压',
      private_note:'雪莉，我已经不需要别人替我结束痛苦了。我的归处就在你身边。',
      flutter:[
        '嘴硬说“只是顺手”，却替你把磨破的袖口一针一线缝得整整齐齐。',
        '卸下强撑的骄傲后，她把额头抵在你胸前，说终于不用一个人扛下所有事了。'
      ],
      jealousy:[
        '猛地收起针线盒，鞋跟离地浮起半寸，偏过头哼了一声却眼眶微红。',
        '“你到底把我的心意当什么了！？要是你敢走，我就把整座岛浮起来，谁也别想离开！”'
      ],
      witch:[
        '桌上的茶杯轻轻离地颤动，她咬紧下唇，被抛弃与失职的噩梦再度压上肩头。',
        '周身杂物不受控地悬空打转，【飘浮】魔力在窒息般的恐慌中急剧膨胀。'
      ],
      trust_log:'嘴上嫌弃，却悄悄替你缝好了袖口',
      jealousy_log:'见你走向{target}，鞋跟浮起半寸、眼眶发红',
      witch_log:'重压与绝望袭来，【飘浮】魔力剧烈失控'
    },
    Coco:{
      magic:'千里眼',canon_anchor:'狱外的祖父',
      secret:'除夕夜独自躲藏幸免于难的恐惧，以及透过照片凝望祖父的秘密',
      private_note:'爷爷，可可不再一个人躲在暗处了。现在，我只看着你一个人。',
      flutter:[
        '嘴上喊着“你好碍事”，却总把你拉进镜头里，偷偷看你是不是也在注视她。',
        '她收起祖父的照片，认真看着你的眼睛说：“现在，你才是可可碳唯一的头号推哦。”'
      ],
      jealousy:[
        '瞳孔微微一缩，透过【千里眼】早已看见你刚走出哪间牢房，嘴角笑意瞬间凉透。',
        '“别躲了哦，可可碳用【千里眼】全都看到了！你刚才为什么看着她笑啊，好恶心……！”'
      ],
      witch:[
        '她紧盯着空荡荡的走廊，仿佛又回到那个独自躲藏、听见悲鸣的除夕夜。',
        '【千里眼】仿佛穿透砖墙死死锁住一切动静，孤独与恐惧正把她推向彻底暴走。'
      ],
      trust_log:'嘴上嫌你碍事，却把你拉进了镜头中央',
      jealousy_log:'用【千里眼】看清你和{target}的举动，笑意凉透',
      witch_log:'被独自抛下的创伤翻涌，【千里眼】彻底过载'
    },
    Meruru:{
      magic:'治疗',canon_anchor:'大魔女大人',
      secret:'曾被大魔女当作实验体收留，也是这场监牢仪式的幕后执行者',
      private_note:'大魔女大人，我终于不用再苦苦追寻您了……因为我已经找到了不会抛下我的人。',
      flutter:[
        '替你包扎指尖细小的擦伤时连说话都不结巴了，掌心透出异常温暖的微光。',
        '她不再只念着寻找大魔女大人，而是红着眼眶抓住你的手：“请不要像她那样丢下我……”'
      ],
      jealousy:[
        '垂下眼睫轻声说着“没关系的”，可指尖亮起的【治疗】微光却冷得像针一样发颤。',
        '“明明我连你心里的伤都能治好……为什么还要看别人？把她们都关起来，你就只属于我了吧？”'
      ],
      witch:[
        '害怕再次被用后即抛的阴影笼罩眼底，她低声念着道歉，双手却止不住发抖。',
        '圣洁的【治疗】微光染上浑浊暗紫，被抛弃的绝望令温柔笑容崩坏成偏执杀意。'
      ],
      trust_log:'为你包扎擦伤时，说话罕见地不再结巴',
      jealousy_log:'听闻你与{target}亲近，温柔话语骤然发冷',
      witch_log:'被抛弃的绝望涌上心头，【治疗】微光染成暗紫'
    },
    Yuki:{
      magic:'大魔女的诅咒',canon_anchor:'五百年前的魔女之岛',
      secret:'散布魔女因子诅咒的真正源头，与留在人类世界的那段过往',
      private_note:'诅咒与旧梦都随风散去吧。从今往后，大魔女只为你一人停驻。',
      flutter:[
        '本已沉寂的诅咒低语停顿了一瞬，她饶有兴味地注视着竟敢向大魔女伸手的你。',
        '跨越五百年的恶意悄然松动，她轻抚你的脸颊：“真是不可思议的人类……竟让我不想毁掉世界了。”'
      ],
      jealousy:[
        '空气骤然冷了下来，她轻轻歪头：“你既已唤醒了我，视线却还分给那些预备魔女么？”',
        '“明明是我亲手种下的诅咒，却让她们抢走了你的时间……要我收回她们的魔力么？”'
      ],
      witch:[
        '淡淡的冷雾在她周身聚拢，五百年前岛屿陷落时的仇恨仍在静默回响。',
        '黑紫色的古老咒文在虚空中浮现，大魔女的恶意再度翻涌，整座监牢空气凝滞。'
      ],
      trust_log:'听完你的回应，她唇角泛起一丝难得的笑意',
      jealousy_log:'见你将目光分给{target}，周身寒意骤降',
      witch_log:'五百年的憎恶再度翻涌，咒文在虚空浮现'
    }
  });
  const witchArt = Object.freeze({
    Ema:    {full:'Characters/creatureema/0-1.png',    thumb:'CharacterPreviews/thumbs/creatureema/0-1.webp',    h:285, x:0.500, y:-1},
    Hiro:   {full:'Characters/creaturehiro/1.png',     thumb:'CharacterPreviews/thumbs/creaturehiro/1.webp',     h:285, x:0.455, y:-2},
    AnAn:   {full:'Characters/creatureanan/0-1.png',   thumb:'CharacterPreviews/thumbs/creatureanan/0-1.webp',   h:285, x:0.485, y:-2},
    Noah:   {full:'Characters/creaturenoah/0-1.png',   thumb:'CharacterPreviews/thumbs/creaturenoah/0-1.webp',   h:285, x:0.495, y:-2},
    Leia:   {full:'Characters/creatureleia/0-1.png',   thumb:'CharacterPreviews/thumbs/creatureleia/0-1.webp',   h:285, x:0.555, y:-2},
    Miria:  {full:'Characters/creaturemiria/0-1.png',  thumb:'CharacterPreviews/thumbs/creaturemiria/0-1.webp',  h:285, x:0.545, y:-2},
    Margo:  {full:'Characters/creaturemargo/0-1.png',  thumb:'CharacterPreviews/thumbs/creaturemargo/0-1.webp',  h:285, x:0.505, y:-2},
    Nanoka: {full:'Characters/creaturenanoka/0-1.png', thumb:'CharacterPreviews/thumbs/creaturenanoka/0-1.webp', h:285, x:0.480, y:-2},
    Alisa:  {full:'Characters/creaturealisa/0-1.png',  thumb:'CharacterPreviews/thumbs/creaturealisa/0-1.webp',  h:285, x:0.485, y:-2},
    Sherry: {full:'Characters/creaturesherry/0-1.png', thumb:'CharacterPreviews/thumbs/creaturesherry/0-1.webp', h:285, x:0.500, y:-2},
    Hanna:  {full:'Characters/creaturehanna/0_1.png',  thumb:'CharacterPreviews/thumbs/creaturehanna/0_1.webp',  h:285, x:0.500, y:-2},
    Coco:   {full:'Characters/creaturecoco/0-1.png',   thumb:'CharacterPreviews/thumbs/creaturecoco/0-1.webp',   h:285, x:0.485, y:-2},
    Meruru: {full:'Characters/creaturemeruru/0-1.png', thumb:'CharacterPreviews/thumbs/creaturemeruru/0-1.webp', h:285, x:0.485, y:-2},
    Yuki:   {full:'Characters/yuki/10.png',            thumb:'CharacterPreviews/thumbs/yuki/10.webp',            h:260, x:0.520, y:-2}
  });
  const clamp = value => Math.max(0,Math.min(100,Math.round(value * 1000000) / 1000000));
  const amount = (value,fallback) => Number.isFinite(value) && value>=0 ? value : fallback;
  const plus = value => value>=0 ? '+'+value : String(value);
  const locketStage = value => value>=90 ? 4 : value>=60 ? 3 : value>=30 ? 2 : 1;
  const obsessionLabel = value => value>=75 ? '独占欲失控' : value>=60 ? '暗中尾随' : value>=35 ? '戒备他人' : '平静';
  function fateOf(p) {
    if (p?.alive===false || p?.death_portrait_stage) return 'dead';
    if (p?.sequestered) return 'sequestered';
    return p?.missing ? 'missing' : 'alive';
  }
  // 槽位顺序与木刻母版一致。艾玛仍在囚犯名单中，月代雪独占终极净印。
  const imprints = Object.freeze([
    ['Hiro','死亡回溯','死亡时可回到此前的时间。'],
    ['AnAn','洗脑','可让信服你话语的人听从简单指令。'],
    ['Noah','液体操纵','可让画纸上的墨迹流动。'],
    ['Leia','视线诱导','可把他人的视线引向指定位置。'],
    ['Miria','交换','可与他人互换人格。'],
    ['Margo','模仿','可模仿听过的声音。'],
    ['Nanoka','幻视','可从物品中窥见过去或未来的片段。'],
    ['Alisa','点火','可点燃眼前的物体。'],
    ['Sherry','怪力','可徒手抬起重物。'],
    ['Hanna','飘浮','可让身体浮离地面。'],
    ['Coco','千里眼','可感知远处的景象与声音。'],
    ['Meruru','治愈','可使受伤的身体恢复原状。'],
    ['Yuki','大魔女','可调用月代雪的诅咒魔法。']
  ].map(([id,name,effect]) => Object.freeze({id,name,effect})));
  function unlockedImprints(state) {
    return imprints.filter(({id}) => state.prisoners[id].gates_cleared >= 3);
  }
  function confirmedSurvivors(state) {
    return ids.filter(id => ['alive','sequestered'].includes(fateOf(state.prisoners[id]))).length;
  }
  function portraitStage(p) {
    if (p?.death_portrait_stage) return p.death_portrait_stage;
    const cleared=p?.portrait_progress ?? p?.gates_cleared ?? 0;
    return cleared>=2 ? 'shy' : cleared>=1 ? 'trust' : 'guarded';
  }
  const displayWitchFactor = p=>fateOf(p)==='sequestered' ? 100 : p?.witch_factor ?? 0;
  function caseRecord(p,language='zh') {
    const lang=String(language).toLowerCase().startsWith('ja')?'ja':'zh';
    if (p?.case_record?.text?.[lang]) return p.case_record.text[lang];
    if (p?.death_cause?.trim()) return p.death_cause.trim();
    if (fateOf(p)==='dead') return lang==='ja'?'死因は未判明。':'死因尚未判明。';
    if (fateOf(p)==='missing') return lang==='ja'?'行方は未確認。':'去向待核。';
    return '';
  }
  function characterState(id,p) {
    const bio = profiles[id] || profiles.Alisa;
    const flutterStage = p.affection>=60 ? '深陷倾心' : p.affection>=15 ? '暗生情愫' : '初动试探';
    const jealousyStage = obsessionLabel(p.obsession);
    const witchStage = fateOf(p)==='sequestered' ? (id==='Yuki'?'大魔女':'魔女残骸') :
      p.witch_factor>=80 ? '临界暴走' : p.witch_factor>=50 ? '因子活跃' : '潜伏压抑';
    return {
      magic:bio.magic,
      flutterStage,flutter:bio.flutter[p.affection>=60?1:0],
      jealousyStage,jealousy:bio.jealousy[p.obsession>=60?1:0],
      witchStage,witch:bio.witch[displayWitchFactor(p)>=50?1:0]
    };
  }

  function prisoner(id,no,name) {
    const bio = profiles[id] || profiles.Alisa;
    return {prisoner_no:no,name,affection:0,bond_overwrite:0,canon_anchor:bio.canon_anchor,affection_known:false,
      trust:0,vigilance:30,obsession:0,witch_factor:0,archive_tier:1,lock_gate:'NONE',confided_secrets:[],recent_changes:[],
      gates_cleared:0,ritual_anchored:false,alive:true,unlocked:true,watching_player:false,
      private_note:bio.private_note};
  }
  function counts(state) {
    const cast = ids.map(id=>state.prisoners[id]);
    return {
      alive:cast.filter(p=>p.alive).length, anchors:cast.filter(p=>p.ritual_anchored).length,
      overwritten:cast.filter(p=>p.bond_overwrite===100).length,
      jealous:cast.filter(p=>p.alive && p.obsession>60).length
    };
  }
  function refresh(state) {
    const people = state.prisoners, g = state.globals;
    for (const p of Object.values(people)) {
      const stage = p.gates_cleared;
      p.lock_gate = stage<3 && p.affection>=thresholds[stage] ? gates[stage] : 'NONE';
      p.archive_tier = p.ritual_anchored && p.bond_overwrite>=90 ? 5 : stage+1;
    }
    const summary = counts(state);
    g.alive_prisoners = summary.alive;
    g.ritual_anchors = summary.anchors;
    g.meruru_anchored = people.Meruru.ritual_anchored;
    g.yuki_unlocked = people.Yuki.unlocked = g.yuki_awakened>=1;
  }
  function log(p,text,delta,kind) {
    p.recent_changes.unshift({text,delta,kind});
    p.recent_changes.length = Math.min(p.recent_changes.length,4);
  }
  function createInitialState() {
    const prisoners = Object.fromEntries(ids.map((id,i)=>[id,prisoner(id,String(658+i),roster[id])]));
    prisoners.Yuki = prisoner('Yuki','—','月代雪');
    const state = {prisoners,player:defaultPlayerState(),globals:{day:1,period:'清晨',playthrough:1,jealousy_tension:0,alive_prisoners:13,
      ritual_anchors:0,prevented_murders:0,no_executions:true,meruru_exposed:false,
      meruru_anchored:false,yuki_awakened:0,yuki_unlocked:false}};
    refresh(state);
    return state;
  }
  function jealousy(state,id,targetId,gain) {
    const watcher = state.prisoners[id];
    if (!watcher?.unlocked || fateOf(watcher)!=='alive' || id===targetId || watcher.affection<35 || gain<=0) return;
    const before = watcher.obsession;
    watcher.obsession = clamp(before + gain*watcher.affection/50);
    const delta = clamp(watcher.obsession-before);
    if (!delta) return;
    state.globals.jealousy_tension = clamp(state.globals.jealousy_tension+delta);
    const bio = profiles[id];
    const msg = bio ? bio.jealousy_log.replace('{target}',state.prisoners[targetId].name) : '得知你与'+state.prisoners[targetId].name+'独处';
    log(watcher,msg,'独占欲 '+plus(delta),'jealousy');
  }
  function trust(state,id,options) {
    const p = state.prisoners[id], previous = p.affection;
    p.affection = Math.max(previous,Math.min(thresholds[p.gates_cleared],clamp(previous+amount(options.amount,5))));
    const gain = clamp(p.affection-previous);
    if (!gain) return p.affection===100 ? '好感度已满。' : '未解的心结挡住了这次好感增长。';
    p.affection_known = true;
    log(p,options.text || profiles[id]?.trust_log || '尊重她的选择',plus(gain),'normal');
    const witnesses = [...(options.witnesses || []),...(options.heardBy || [])];
    for (const observer of new Set(witnesses)) jealousy(state,observer,id,gain);
    refresh(state);
    return p.name+'的好感度 '+plus(gain)+(p.lock_gate!=='NONE'?'，触及心结门槛。':'。');
  }
  function unlock(state,id,index,options) {
    const p = state.prisoners[id];
    if (p.gates_cleared!==index || p.affection<thresholds[index]) return '此刻没有待突破的心结。';
    p.gates_cleared++;
    if (p.portrait_progress!==undefined && index<2 && p.portrait_progress>=index)
      p.portrait_progress=Math.max(p.portrait_progress,index+1);
    if (index===0) {
      const secret = options.text || profiles[id]?.secret || '熄灯后吐露的过往';
      if (!p.confided_secrets.includes(secret)) p.confided_secrets.push(secret);
      log(p,secret,'敞开秘密','normal');
    } else if (index===1) {
      const old = p.bond_overwrite;
      p.bond_overwrite = clamp(old+12);
      log(p,options.text || '在众人面前选择了你','羁绊 '+plus(clamp(p.bond_overwrite-old)),'overwrite');
    } else {
      p.ritual_anchored = true;
      log(p,options.text || '直面并平息了心理创伤',ids.includes(id)?'魔力 +1':'已安定','overwrite');
    }
    refresh(state);
    return ['已交付秘密，好感度上限提升至60。','已公开站队，好感度上限提升至85。','已直面心理创伤，好感度上限提升至100。'][index];
  }
  function advance(state,clock) {
    const g = state.globals, next = (periods.indexOf(g.period)+1)%periods.length;
    if (clock) {
      g.day = clock.day ?? g.day + Number(clock.nextDay === true);
      g.period = clock.period;
      if(clock.alignOnly)return '第'+g.day+'天 · '+g.period;
    } else {
      if (!next) g.day++;
      g.period = periods[next];
    }
    for (const [id,p] of Object.entries(state.prisoners)) {
      if (!p.unlocked || fateOf(p)!=='alive' || p.obsession<75 || clock?.comforted===id) continue;
      const old = p.witch_factor;
      p.witch_factor = clamp(old+10);
      if (old<p.witch_factor) log(p,profiles[id]?.witch_log || '独占欲失控，魔女因子趋于活跃','魔女化 '+plus(clamp(p.witch_factor-old))+'%','jealousy');
    }
    return '第'+g.day+'天 · '+g.period;
  }
  function act(state,id,action,options={}) {
    if (action==='advance') return advance(state);
    if (action==='clock') return advance(state,options);
    if (action==='stat') {
      const key = resolveStatId(options.stat ?? id);
      if (!key) return '未识别的五维能力。';
      state.player ||= defaultPlayerState();
      state.player.stats ||= defaultPlayerState().stats;
      state.player.recent_stat_changes ||= [];
      const before = clamp(state.player.stats[key] ?? 10);
      const gain = Math.max(1, Math.min(20, Math.round(amount(options.amount, 1))));
      const after = clamp(before + gain);
      const delta = after - before;
      const rankBefore = statRank(before), rankAfter = statRank(after);
      state.player.stats[key] = after;
      const def = statMap[key];
      if (delta > 0) {
        state.player.recent_stat_changes.unshift({
          stat: key, delta, before, after, rankBefore, rankAfter,
          text: typeof options.text === 'string' && options.text.trim() ? options.text.trim().slice(0, 120) : def.name + '有所精进',
          ...(typeof options.nodeId === 'string' && options.nodeId ? { nodeId: options.nodeId } : {})
        });
        state.player.recent_stat_changes.length = Math.min(state.player.recent_stat_changes.length, 8);
      }
      return rankAfter > rankBefore
        ? def.name + ' +' + delta + '（境界提升至 Rank ' + rankAfter + ' · ' + def.titles[rankAfter - 1] + '）'
        : def.name + ' ' + plus(delta) + '。';
    }
    if (action==='player_status') {
      state.player ||= defaultPlayerState();
      if (typeof options.status_note === 'string') state.player.status_note = options.status_note.trim().slice(0, 140);
      if (typeof options.room === 'string' && options.room.trim()) state.player.room = options.room.trim().slice(0, 60);
      return '已更新主角当前状态。';
    }
    if (action==='awaken') {
      state.globals.yuki_awakened = Math.max(state.globals.yuki_awakened,
        Math.min(3,options.stage ?? state.globals.yuki_awakened+1));
      refresh(state);
      return '大魔女月代雪苏醒 '+state.globals.yuki_awakened+'/3。';
    }
    const p = state.prisoners[id];
    if (!p?.unlocked || fateOf(p)!=='alive') return '这份档案当前无法参与事件。';
    if (action==='confidence' || action==='distrust') {
      const before=p.trust ?? 0,delta=amount(options.amount,3)*(action==='confidence'?1:-1);
      p.trust=clamp(before+delta);
      if(p.trust!==before)log(p,options.text || (delta>0?'愿意把事情交给你':'不再采信你的话'),
        '信任 '+(delta>0?'+':'')+(p.trust-before),'normal');
      return p.name+'的信任 '+p.trust+'。';
    }
    if (action==='watch' || action==='stand_down') {
      const before=p.vigilance ?? (p.watching_player?60:30);
      p.vigilance=action==='watch'?Math.max(60,clamp(before+30)):Math.min(30,clamp(before-30));
      p.watching_player=p.vigilance>=60;
      if(before!==p.vigilance)log(p,options.text || (p.watching_player?'开始防备你':'放下戒心'),
        '警戒 '+before+' → '+p.vigilance,'normal');
      return p.name+(p.watching_player?'开始把你视为威胁。':'解除了对你的警戒。');
    }
    if (action==='trust') return trust(state,id,options);
    if (action==='hurt') {
      const before=p.affection;
      p.affection=clamp(before-amount(options.amount,3));
      if(p.affection!==before)log(p,options.text || '伤了她的心','好感 '+(p.affection-before),'normal');
      // Previous disclosures remain true even when the relationship cools.
      refresh(state);
      return p.name+'的好感 '+p.affection+'。';
    }
    if (action==='secret') return unlock(state,id,0,options);
    if (action==='break') return unlock(state,id,1,options);
    if (action==='ritual') return unlock(state,id,2,options);
    if (action==='witness') {
      const other = options.targetId || ids.find(key=>key!==id && state.prisoners[key].alive &&
        state.prisoners[key].affection<thresholds[state.prisoners[key].gates_cleared]);
      if (!other || other===id || !state.prisoners[other]?.unlocked || !state.prisoners[other].alive) return '没有可参与的另一位囚犯。';
      const before = p.obsession;
      const result = trust(state,other,{...options,witnesses:[id,...(options.witnesses || [])]});
      return result + p.name+'的独占欲变化 '+plus(clamp(p.obsession-before))+'。';
    }
    if (action==='overwrite') {
      const old = p.bond_overwrite;
      p.bond_overwrite = clamp(old+amount(options.amount,15));
      if (p.bond_overwrite>old) log(p,options.text || '放下了对'+p.canon_anchor+'的执念','羁绊 '+plus(clamp(p.bond_overwrite-old)),'overwrite');
      refresh(state);
      return '羁绊归属 '+p.bond_overwrite+'。';
    }
    if (action==='despair') {
      const old = p.witch_factor;
      p.witch_factor = clamp(old+amount(options.amount,4)*(p.affection>=35?.5:1));
      if (p.witch_factor>old) log(p,options.text || profiles[id]?.witch_log || '遭受强烈精神压力','魔女化 '+plus(clamp(p.witch_factor-old))+'%','normal');
      return '魔女化进度 '+p.witch_factor+'%。';
    }
    if (action==='comfort') {
      const old = p.obsession, witch = p.witch_factor;
      p.obsession = clamp(old-12);
      p.witch_factor = clamp(witch-5);
      state.globals.jealousy_tension = clamp(state.globals.jealousy_tension-(old-p.obsession));
      if (old!==p.obsession || witch!==p.witch_factor) log(p,'单独安抚了她',
        old!==p.obsession?'独占欲 −'+clamp(old-p.obsession):'魔女化 −'+clamp(witch-p.witch_factor)+'%','jealousy');
      return '安抚后，独占欲 '+p.obsession+'，魔女化 '+p.witch_factor+'%。';
    }
    return '未识别的档案事件。';
  }
  function ending(state,{failedDefense=false}={}) {
    const g = state.globals;
    if (failedDefense && g.jealousy_tension>=85) return 'bad';
    if (g.alive_prisoners===13 && g.ritual_anchors===13 && g.jealousy_tension<80 &&
      g.meruru_anchored && g.yuki_awakened===3) return 'true';
    const complete = ids.filter(id=>state.prisoners[id].bond_overwrite===100);
    if (complete.length===1 && state.prisoners[complete[0]].alive) return 'single';
    return null;
  }
  globalThis.PrisonModel = Object.freeze({
    ids,createInitialState,act,ending,counts,locketStage,obsessionLabel,
    medals,profiles,witchArt,characterState,refresh,log,fateOf,portraitStage,displayWitchFactor,caseRecord,
    imprints,unlockedImprints,confirmedSurvivors,
    playerStats,resolveStatId,statRank,statInfo,defaultPlayerState
  });
})();
