// 按场景分层编译 <msb-*> 角色档案：
// - 焦点角色直接保留源世界书的核心人设区块与全部命中的多条 Audit Rules，确保人设精确；
// - 非焦点角色采用自然中文精简档案，同时保留称呼例外、逐字原声与全部命中的行为规则要点。
import { evalCondition, formatFateAnchor } from './msb-compiler.mjs';
import { MSB_CHARACTER_BRIEFS } from './msb-character-briefs.mjs';
import { dynamicRules } from './msb-rule-policy.mjs';

export function parseMsbAudit(auditText) {
  if (typeof auditText !== 'string' || !auditText.trim()) {
    return { header: '', calibration: '', thinking: '', targets: [], rules: [] };
  }
  const firstRule = auditText.search(/【Rule\s*\d+:/);
  const header = (firstRule >= 0 ? auditText.slice(0, firstRule) : auditText).trim();
  const calibration = (header.match(/^基础校准:\s*(.+)$/m)?.[1] || '').trim();
  const thinking = (header.match(/^思考方式:\s*(.+)$/m)?.[1] || '').trim();
  const targetsMatch = header.match(/特别判定对象:\n([\s\S]*?)(?=\n准则优先级:|$)/);
  const targets = targetsMatch
    ? targetsMatch[1].trim().split('\n').map((line) => line.replace(/^\s*-\s*/, '').trim()).filter(Boolean)
    : [];
  const rules = [];
  if (firstRule >= 0) {
    const body = auditText.slice(firstRule);
    for (const m of body.matchAll(/【Rule\s*(\d+):\s*([^\n】]+)】([\s\S]*?)(?=\n【Rule\s*\d+:|$)/g)) {
      const id = 'Rule' + m[1];
      const title = m[2].trim();
      const rawBody = m[3].trim();
      const lines = rawBody.split('\n').map((l) => l.trim()).filter(Boolean);
      const renderedLines = lines.map((l) =>
        /^>>触发条件\s*[:：]/u.test(l)
          ? '>>适用情境：' + l.replace(/^>>触发条件\s*[:：]\s*/u, '').replaceAll('触发条件', '适用情境')
          : l.replaceAll('触发条件', '适用情境')
      );
      const pick = (prefix) => (lines.find((l) => l.startsWith(prefix)) || '').slice(prefix.length).trim();
      const trigger = (pick('>>触发条件:') || pick('>>触发条件：')).replaceAll('触发条件', '适用情境');
      const action = pick('>>动作指令:') || pick('>>核心逻辑:');
      const tone = pick('>>语气限制:');
      const forbid = pick('>>绝对禁止:');
      rules.push({
        id,
        title,
        body: `【${id}：${title}】\n${renderedLines.join('\n')}`,
        compact: formatCompactRule(id, title, trigger, action, tone, forbid),
      });
    }
  }
  return { header, calibration, thinking, targets, rules };
}

function cleanSentence(text, maxLen = 64) {
  const s = String(text || '').replace(/\s+/g, ' ').trim();
  if (!s) return '';
  let depth = 0;
  for (let i = 0; i < s.length && i < maxLen; i++) {
    const ch = s[i];
    if ('「『“（('.includes(ch)) depth++;
    else if ('」』”）)'.includes(ch)) depth = Math.max(0, depth - 1);
    else if (depth === 0 && '。！？'.includes(ch)) return s.slice(0, i + 1);
  }
  if (s.length <= maxLen) return s;
  const cut = s.slice(0, maxLen);
  // Prefer a complete semicolon-delimited clause so we never leave a dangling "……时。" fragment.
  const semi = cut.lastIndexOf('；');
  if (semi >= 12) return cut.slice(0, semi) + '。';
  const comma = cut.lastIndexOf('，');
  if (comma >= 12 && !/(?:时|后|前|若|如果|一旦|当|遇到|面对|越)$/u.test(cut.slice(0, comma))) {
    return cut.slice(0, comma) + '。';
  }
  const earlierComma = comma > 12 ? cut.slice(0, comma).lastIndexOf('，') : -1;
  if (earlierComma >= 12) return cut.slice(0, earlierComma) + '。';
  return cut + '。';
}

function formatCompactRule(id, title, trigger, action, tone, forbid) {
  const bits = [];
  if (trigger) bits.push('情境：' + cleanSentence(trigger, 32));
  if (action) bits.push(cleanSentence(action, 44));
  else if (tone) bits.push(cleanSentence(tone, 44));
  if (forbid) bits.push(cleanSentence(forbid, 36));
  return `${id}（${title}）：${bits.join('')}`;
}

// 严格按 <msb-meta>.audit_triggers 计算当前生效的全部规则，允许多条同时共存，
// 不因进入庭审或触发高压力而擅自删掉常态/亲密行为规则。
export function selectActiveAuditRules(meta, state = {}, options = {}) {
  // Host requests always pin the situation. Keep the old comparison utility
  // available for offline A/B measurements without a live turn.
  if(options.situation)return dynamicRules(meta,state,options.situation);
  const triggers = meta?.audit_triggers || {};
  const active = new Set();
  const gate = Math.min(3, Math.max(0, Number(state.gates_cleared || 0)));
  const affection = Number.isFinite(state.affection) ? state.affection : 0;
  const obsession = Number.isFinite(state.obsession) ? state.obsession : 0;
  const witch = Number.isFinite(state.witch_factor) ? state.witch_factor : 0;
  const inCourt = Boolean(state.in_court);
  const intimate = Boolean(options.intimate);
  const add = (list) => {
    for (const id of Array.isArray(list) ? list : []) active.add(id);
  };

  if (inCourt && triggers.court?.length) {
    add(triggers.court);
    if (triggers.default?.includes('Rule1')) active.add('Rule1');
    if ((gate >= 1 || intimate) && triggers.default?.includes('Rule2')) active.add('Rule2');
  } else {
    // 完整保留 default 声明的全部常态规则（少女为 Rule1 + Rule2，管理者为 Rule1 + Rule2）。
    add(triggers.default);
  }

  if (obsession >= 60) add(triggers.obsession_high);
  if (witch >= 50) add(triggers.witch_high);
  if (gate >= 3 && affection >= 85) add(triggers.high_trust);

  if (active.size === 0 && Array.isArray(triggers.default)) add(triggers.default);

  const priority = Array.isArray(meta?.audit_priority) ? meta.audit_priority : [];
  const rank = (id) => {
    const idx = priority.indexOf(id);
    return idx >= 0 ? idx : 99;
  };
  return [...active].sort((a, b) => rank(a) - rank(b));
}

function extractSection(profile, startRe, stopRe) {
  const m = profile.match(startRe);
  if (!m) return '';
  const tail = profile.slice(m.index + m[0].length);
  const stop = stopRe ? tail.search(stopRe) : -1;
  return (stop >= 0 ? tail.slice(0, stop) : tail).trim();
}

function stripRosterList(text) {
  return text.replace(/（([^（）]*?、[^（）]*?、[^（）]*?、[^（）]*?、[^（）]*?、[^（）]*?)）/g, (full, inner) => {
    if (/小希|艾玛亲|不叫|严禁|例外/u.test(inner)) return full;
    const semi = inner.indexOf('；');
    return semi >= 0 ? `（${inner.slice(semi + 1).trim()}）` : '';
  });
}

function extractQuotes(profile) {
  const block = extractSection(profile, /常用原声台词:\s*\n/, /\n<\/[A-Za-z\s]+>/);
  if (!block) return [];
  return [...block.matchAll(/^\s*-\s*"(.+)"\s*$/gm)].map((m) => m[1]);
}

function pickQuotes(profile, inCourt, preferred, limit) {
  const quotes = extractQuotes(profile);
  if (!quotes.length) return [];
  const chosen = [];
  const add = (q) => {
    if (q && quotes.includes(q) && !chosen.includes(q)) chosen.push(q);
  };
  add(preferred);
  if (inCourt) {
    const courtRe = /证据|证明|凶手|推理|漏洞|否定|审判|凶器|臆想|举证|包庇|矛盾|逻辑|可能性|真相|事故|污蔑|清白/u;
    for (const q of quotes) {
      if (chosen.length >= limit) break;
      if (courtRe.test(q)) add(q);
    }
  }
  add(quotes[0]);
  for (const q of quotes.slice(1)) {
    if (chosen.length >= limit) break;
    if (!q.startsWith('（')) add(q);
  }
  for (const q of quotes) {
    if (chosen.length >= limit) break;
    add(q);
  }
  return chosen;
}

function fallbackBrief(parsed, audit) {
  const callRaw = extractSection(parsed.profile, /对他人的称呼方式:\s*\n/, /\n口吻与逻辑:/);
  const calling = callRaw
    ? callRaw.split('\n').map((l) => stripRosterList(l.replace(/^\s*-\s*/, '').trim())).filter(Boolean).join(' ')
    : '';
  const coreRaw = extractSection(parsed.profile, /核心性格与矛盾特质:\s*\n/, /\n(?:表层经历|经历与处境|情感驱动|行为驱动)/);
  const persona = [audit.calibration, coreRaw.replace(/^\s*-\s*/gm, '').replace(/\n+/g, ' ')].filter(Boolean).join(' ');
  const quotes = extractQuotes(parsed.profile);
  const courtRe = /证据|证明|凶手|推理|漏洞|否定|审判|凶器|臆想|举证|包庇|矛盾|逻辑|可能性|真相|事故|污蔑|清白/u;
  return {
    calling,
    persona,
    dailyQuote: quotes[0] || '',
    courtQuote: quotes.find((q) => courtRe.test(q)) || quotes[0] || '',
  };
}

function gatePublicNote(gate) {
  switch (gate) {
    case '0': return '';
    case '1': return '已可私下结盟，但仍顾忌或暂不轻易公开站队。';
    case '2': return '必要时愿意顶住压力公开护航，仍按事实与本心行事。';
    case '3': return '愿意坦诚并肩，但不会变成无条件附和的工具人。';
    default: return '';
  }
}

function compactStageSummary(body, gate) {
  const stripped = String(body || '')
    .replace(/^【[^】]+】\s*/u, '')
    .replace(/\s*突破契机[：:][\s\S]*$/u, '')
    .replace(/。?称呼[^。]*。?/gu, '。')
    .replace(/。?自称[^。]*，直呼名字。?/gu, '。')
    .replace(/[；;，,]+。/gu, '。')
    .replace(/。{2,}/gu, '。')
    .trim();
  const label = ['初识戒备（未破30锁）', '暗结同盟（已破30锁，未破60锁）', '公开站队（已破60锁）', '创伤平息（已破85锁）'][Number(gate)] || '';
  const note = gatePublicNote(gate);
  const core = cleanSentence(stripped, 42);
  return `当前关系（${label}）：${core}${note}`;
}

function compactSectionSummary(body, maxLen = 68) {
  const lines = String(body || '').split('\n').map((l) => l.trim()).filter(Boolean);
  const heading = lines[0] || '';
  const detail = lines.slice(1).find((l) => !l.startsWith('原声锚点'))?.replace(/^-\s*/, '') || '';
  return detail ? `${heading}：${cleanSentence(detail, maxLen)}` : heading;
}

function filterVoiceForScene(voiceBlock, inCourt, hasPressure) {
  const lines = String(voiceBlock || '').split('\n').map((l) => l.trim()).filter(Boolean);
  if (lines.length <= 3) return lines.join('\n');
  const keep = [];
  const add = (re) => {
    for (const line of lines) {
      if (re.test(line) && !keep.includes(line)) keep.push(line);
    }
  };
  add(/平时|清醒时/u);
  if (inCourt) add(/审判庭|搜查|辩论/u);
  else add(/私下|熟络|试探|直播/u);
  if (hasPressure) add(/戳痛点|失焦|失态|自厌|冷脸|害怕|受惊|安静/u);
  add(/小动作|习惯/u);
  return keep.length ? keep.join('\n') : lines.join('\n');
}

export function compileMsbSceneEntry(parsed, state = {}, options = {}) {
  if (!parsed || parsed.errors?.length) {
    return { text: '', status: 'invalid', tier: null, gate: null, arcsHit: [], statesHit: [], secretsHit: [], rulesHit: [] };
  }
  if (parsed.meta.require_unlock && !evalCondition(parsed.meta.require_unlock, state)) {
    return { text: '', status: 'locked', tier: null, gate: null, arcsHit: [], statesHit: [], secretsHit: [], rulesHit: [] };
  }
  if (['dead', 'missing', 'sequestered'].includes(state.fate)) {
    return {
      text: formatFateAnchor(parsed, state.fate),
      status: state.fate,
      tier: 'absent',
      gate: null,
      arcsHit: [],
      statesHit: [],
      secretsHit: [],
      rulesHit: [],
    };
  }

  const tier = options.tier === 'focus' ? 'focus' : 'compact';
  const inCourt = Boolean(state.in_court);
  const audit = parseMsbAudit(parsed.audit);
  const brief = MSB_CHARACTER_BRIEFS[parsed.meta.id] || fallbackBrief(parsed, audit);
  const ruleIds = selectActiveAuditRules(parsed.meta, state, options);
  const activeRules = ruleIds.map((id) => audit.rules.find((r) => r.id === id)).filter(Boolean);

  const arcsHit = [];
  const activeArcs = [];
  for (const arc of parsed.arcs || []) {
    if (evalCondition(arc.require, state)) {
      arcsHit.push(arc.id);
      activeArcs.push(arc);
    }
  }

  let gateUsed = null;
  let activeStage = null;
  if (parsed.stages.length > 0) {
    const g = String(Math.min(3, Math.max(0, Number(state.gates_cleared || 0))));
    const hit = parsed.stages.find((s) => s.gate === g);
    if (hit) {
      gateUsed = g;
      activeStage = hit;
    }
  }

  const statesHit = [];
  const activeStates = [];
  for (const st of parsed.states || []) {
    if (evalCondition(st.cond, state)) {
      statesHit.push(st.cond);
      activeStates.push(st);
    }
  }

  const secretsHit = [];
  const activeSecrets = [];
  for (const sec of parsed.secrets || []) {
    if (evalCondition(sec.require, state)) {
      secretsHit.push(sec.id);
      activeSecrets.push(sec);
    }
  }

  const room = parsed.meta.room && parsed.meta.room !== '未知' ? parsed.meta.room : '';
  const no = parsed.meta.prisoner_no ? `${parsed.meta.prisoner_no}${room ? `·${room}` : ''}` : room;
  const header = `【${parsed.meta.name}${no ? ` ${no}` : ''}${tier === 'focus' ? ' · 焦点' : ''}${inCourt ? ' · 庭审' : ''}】`;

  if (tier === 'compact') {
    const parts = [header];
    if (parsed.compact) {
      parts.push(parsed.compact);
    } else {
      if (brief.calling) parts.push(`称呼：${brief.calling}`);
      if (brief.persona) parts.push(`人设：${brief.persona}`);
      const quote = inCourt ? (brief.courtQuote || brief.dailyQuote) : brief.dailyQuote;
      if (quote) parts.push(`原声：「${quote}」`);
    }
    if (activeStage) parts.push(compactStageSummary(activeStage.body, gateUsed));
    for (const st of activeStates) parts.push(st.body);
    if (activeRules.length) {
      // 非焦点角色也保留全部命中规则的行为要点，不因精简丢掉 Rule1/Rule2/Rule3/Rule4/Rule5。
      const shown = options.compactRuleLimit ? activeRules.slice(0, options.compactRuleLimit) : activeRules;
      parts.push(`行为规则：${shown.map((r) => r.compact).join(' ')}`);
    }
    for (const arc of activeArcs) parts.push(compactSectionSummary(arc.body, 64));
    for (const sec of activeSecrets) parts.push(compactSectionSummary(sec.body, 68));
    return {
      text: parts.join('\n'),
      status: 'alive',
      tier,
      gate: gateUsed,
      arcsHit,
      statesHit,
      secretsHit,
      rulesHit: activeRules.map((r) => r.id),
    };
  }

  // Live focal roles retain the source profile, peer interactions, and voice.
  // Cut the priority legend as it advertises rules absent from this request.
  if(options.situation){
    const preamble=audit.header.replace(/^准则优先级[：:].*$/gmu,'').trim();
    const parts=[header,parsed.profile,...activeArcs.map(a=>a.body),preamble,
      ...activeRules.map(r=>r.body),activeStage?.body,...activeStates.map(s=>s.body),...activeSecrets.map(s=>s.body)];
    return {text:parts.filter(Boolean).join('\n\n'),status:'alive',tier,gate:gateUsed,
      arcsHit,statesHit,secretsHit,rulesHit:activeRules.map(r=>r.id)};
  }
  // 焦点档：直接沿用源世界书里的核心段落，避免转写失真，同时保留全部并发命中的规则。
  const parts = [header];
  const basic = extractSection(parsed.profile, /基础信息:\s*\n/, /\n(?:特质|核心性格|核心铁律|公开行为)/);
  const core = extractSection(parsed.profile, /核心性格与矛盾特质:\s*\n/, /\n(?:表层经历|经历与处境|情感驱动|行为驱动)/);
  const drive = extractSection(parsed.profile, /(?:情感驱动|行为驱动):\s*\n/, /\n原著人际关系:/);
  const callRaw = extractSection(parsed.profile, /对他人的称呼方式:\s*\n/, /\n口吻与逻辑:/);
  const voiceRaw = extractSection(parsed.profile, /口吻与逻辑:\s*\n/, /\n常用原声台词:/);

  if (parsed.compact) {
    parts.push(parsed.compact);
  } else {
    if (basic) parts.push(`基础信息：\n${basic}`);
    if (core) parts.push(`性格与矛盾：\n${core}`);
    if (drive && (options.intimate || options.singleFocus)) parts.push(`情感与行为驱动：\n${drive}`);
    if (callRaw) {
      const cleanedCall = callRaw.split('\n').map((l) => stripRosterList(l)).join('\n');
      parts.push(`称呼方式：\n${cleanedCall}`);
    } else if (brief.calling) {
      parts.push(`称呼方式：${brief.calling}`);
    }
    if (voiceRaw) {
      parts.push(`口吻与习惯：\n${filterVoiceForScene(voiceRaw, inCourt, activeStates.length > 0)}`);
    } else if (brief.persona) {
      parts.push(`人设：\n${brief.persona}`);
    }
  }

  const focusQuotes = pickQuotes(
    parsed.profile,
    inCourt,
    inCourt ? brief.courtQuote : brief.dailyQuote,
    options.intimate ? 4 : 3,
  );
  if (focusQuotes.length) {
    parts.push(`官方原声：\n${focusQuotes.map((q) => `- "${q}"`).join('\n')}`);
  }
  if (audit.calibration) parts.push(`校准要点：${audit.calibration}`);
  if (audit.thinking) parts.push(`思考方式：${audit.thinking}`);
  if (audit.targets.length) {
    const peerNames = new Set(Array.isArray(options.peerNames) ? options.peerNames : []);
    const relevantTargets = audit.targets.filter((line) => {
      if (/\{\{user\}\}|全体少女|全部少女|调查对象/u.test(line)) return true;
      for (const name of peerNames) {
        if (name && line.includes(name)) return true;
      }
      return false;
    });
    if (relevantTargets.length) {
      parts.push(`关键对象：\n${relevantTargets.map((l) => `- ${l}`).join('\n')}`);
    }
  }
  if (activeStage) {
    const boundary = gatePublicNote(gateUsed);
    parts.push(`${activeStage.body}${boundary ? `\n${boundary}` : ''}`);
  }
  for (const st of activeStates) parts.push(st.body);
  for (const arc of activeArcs) parts.push(arc.body);
  if (activeRules.length) {
    if (activeRules.length >= 2 && (inCourt || activeStates.length > 0 || gateUsed === '3')) {
      parts.push('以上关系阶段、覆盖态与下列规则此刻同时生效，请顺着当下处境自然写出其中的犹疑与矛盾，不要只按单一情绪处理。');
    }
    for (const rule of activeRules) parts.push(rule.body);
  }
  for (const sec of activeSecrets) parts.push(sec.body);

  return {
    text: parts.join('\n\n'),
    status: 'alive',
    tier,
    gate: gateUsed,
    arcsHit,
    statesHit,
    secretsHit,
    rulesHit: activeRules.map((r) => r.id),
  };
}
