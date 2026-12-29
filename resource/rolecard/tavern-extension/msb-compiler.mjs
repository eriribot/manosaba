// Pure, zero-dependency, zero-eval compiler for 《魔裁百破》 <msb-*> character templates.
// Safe for both SillyTavern browser extensions and Node.js build/validation scripts.

export const MSB_ALLOWED_KEYS = new Set([
  'playthrough',
  'chapter',
  'profile',
  'gates_cleared',
  'affection',
  'obsession',
  'witch_factor',
  'bond_overwrite',
  'meruru_exposed',
  'yuki_awakened',
  'fate',
  'in_court',
  'f2_studio_unlocked',
]);

function tokenizeExpr(input) {
  const tokens = [];
  let i = 0;
  while (i < input.length) {
    const ch = input[i];
    if (/\s/.test(ch)) {
      i++;
      continue;
    }
    const two = input.slice(i, i + 2);
    if (two === '&&' || two === '||' || two === '==' || two === '!=' || two === '>=' || two === '<=') {
      tokens.push({ type: 'op', value: two });
      i += 2;
      continue;
    }
    if (ch === '!' || ch === '>' || ch === '<' || ch === '(' || ch === ')') {
      tokens.push({ type: ch === '(' || ch === ')' ? 'paren' : 'op', value: ch });
      i++;
      continue;
    }
    if (ch === '\'' || ch === '"') {
      const q = ch;
      let j = i + 1;
      let str = '';
      while (j < input.length && input[j] !== q) {
        str += input[j++];
      }
      if (j >= input.length) throw new Error(`Unclosed string literal in expression: ${input}`);
      tokens.push({ type: 'str', value: str });
      i = j + 1;
      continue;
    }
    if (/[0-9]/.test(ch) || (ch === '-' && /[0-9]/.test(input[i + 1] || ''))) {
      let j = i + 1;
      while (j < input.length && /[0-9.]/.test(input[j])) j++;
      tokens.push({ type: 'num', value: Number(input.slice(i, j)) });
      i = j;
      continue;
    }
    if (/[A-Za-z_]/.test(ch)) {
      let j = i + 1;
      while (j < input.length && /[A-Za-z0-9_]/.test(input[j])) j++;
      const ident = input.slice(i, j);
      if (ident === 'true') tokens.push({ type: 'bool', value: true });
      else if (ident === 'false') tokens.push({ type: 'bool', value: false });
      else tokens.push({ type: 'ident', value: ident });
      i = j;
      continue;
    }
    throw new Error(`Unexpected token "${ch}" in expression: ${input}`);
  }
  return tokens;
}

export function evalCondition(expr, state) {
  if (!expr || !String(expr).trim()) return true;
  const tokens = tokenizeExpr(String(expr));
  let pos = 0;
  let sawUnknown = false;

  const peek = () => tokens[pos];
  const consume = () => tokens[pos++];

  function parseOr() {
    let left = parseAnd();
    while (peek()?.type === 'op' && peek().value === '||') {
      consume();
      const right = parseAnd();
      left = Boolean(left) || Boolean(right);
    }
    return left;
  }

  function parseAnd() {
    let left = parseNot();
    while (peek()?.type === 'op' && peek().value === '&&') {
      consume();
      const right = parseNot();
      left = Boolean(left) && Boolean(right);
    }
    return left;
  }

  function parseNot() {
    if (peek()?.type === 'op' && peek().value === '!') {
      consume();
      return !parseNot();
    }
    return parseCmp();
  }

  function parseCmp() {
    const leftVal = parsePrimary();
    const op = peek();
    if (op?.type === 'op' && ['==', '!=', '>=', '<=', '>', '<'].includes(op.value)) {
      consume();
      const rightVal = parsePrimary();
      if (leftVal === undefined || rightVal === undefined) return false;
      switch (op.value) {
        case '==': return leftVal === rightVal;
        case '!=': return leftVal !== rightVal;
        case '>=': return leftVal >= rightVal;
        case '<=': return leftVal <= rightVal;
        case '>': return leftVal > rightVal;
        case '<': return leftVal < rightVal;
      }
    }
    return leftVal;
  }

  function parsePrimary() {
    const tok = peek();
    if (!tok) return undefined;
    if (tok.type === 'paren' && tok.value === '(') {
      consume();
      const val = parseOr();
      if (peek()?.type !== 'paren' || peek()?.value !== ')') {
        throw new Error(`Missing closing parenthesis in expression: ${expr}`);
      }
      consume();
      return val;
    }
    if (tok.type === 'num' || tok.type === 'str' || tok.type === 'bool') {
      consume();
      return tok.value;
    }
    if (tok.type === 'ident') {
      consume();
      if (!MSB_ALLOWED_KEYS.has(tok.value)) {
        sawUnknown = true;
        return undefined;
      }
      const val = state?.[tok.value];
      return val === null ? undefined : val;
    }
    throw new Error(`Unexpected token ${JSON.stringify(tok)} in expression: ${expr}`);
  }

  const result = parseOr();
  if (pos !== tokens.length) {
    throw new Error(`Trailing tokens in expression: ${expr}`);
  }
  if (result === undefined) return false;
  return Boolean(result) && !(sawUnknown && !result);
}

export function isMsbTemplate(raw) {
  return typeof raw === 'string' && raw.includes('<msb-meta>') && raw.includes('</msb-meta>');
}

export function parseMsbTemplate(raw) {
  const errors = [];
  if (typeof raw !== 'string') {
    return { errors: ['模板内容不是字符串'] };
  }
  const metaMatch = raw.match(/<msb-meta>\s*([\s\S]*?)\s*<\/msb-meta>/);
  if (!metaMatch) {
    errors.push('缺少 <msb-meta>...</msb-meta>');
    return { errors };
  }
  let meta;
  try {
    meta = JSON.parse(metaMatch[1]);
  } catch (e) {
    errors.push(`<msb-meta> JSON 解析失败: ${e.message}`);
    return { errors };
  }

  const compactMatch = raw.match(/<msb-compact>([\s\S]*?)<\/msb-compact>/);
  const profileMatch = raw.match(/<msb-profile\s+scope="public">([\s\S]*?)<\/msb-profile>/);
  if (!profileMatch) errors.push('缺少 <msb-profile scope="public">...</msb-profile>');

  const arcs = [];
  for (const m of raw.matchAll(/<msb-arc\s+id="([^"]+)"\s+require="([^"]+)">([\s\S]*?)<\/msb-arc>/g)) {
    arcs.push({ id: m[1], require: m[2], body: m[3].trim() });
  }

  const auditMatch = raw.match(/<msb-audit>([\s\S]*?)<\/msb-audit>/);
  if (!auditMatch) errors.push('缺少 <msb-audit>...</msb-audit>');

  const stages = [];
  for (const m of raw.matchAll(/<msb-stage\s+gate="([^"]+)">([\s\S]*?)<\/msb-stage>/g)) {
    stages.push({ gate: m[1], body: m[2].trim() });
  }

  const states = [];
  for (const m of raw.matchAll(/<msb-state\s+cond="([^"]+)">([\s\S]*?)<\/msb-state>/g)) {
    states.push({ cond: m[1], body: m[2].trim() });
  }

  const secrets = [];
  for (const m of raw.matchAll(/<msb-secret\s+id="([^"]+)"\s+require="([^"]+)">([\s\S]*?)<\/msb-secret>/g)) {
    secrets.push({ id: m[1], require: m[2], body: m[3].trim() });
  }

  const tagCounts = {};
  for (const m of raw.matchAll(/<(\/?)(msb-[a-z-]+)(?=(?:\s+[a-z_]+="[^"]*")*\s*>)/g)) {
    const key = m[2];
    tagCounts[key] = tagCounts[key] || { open: 0, close: 0 };
    if (m[1]) tagCounts[key].close++;
    else tagCounts[key].open++;
  }
  for (const [tag, { open, close }] of Object.entries(tagCounts)) {
    if (open !== close) errors.push(`标签 <${tag}> 开闭不匹配: open=${open}, close=${close}`);
  }

  const strippedOutside = raw
    .replace(/<msb-meta>[\s\S]*?<\/msb-meta>/g, '')
    .replace(/<msb-compact>[\s\S]*?<\/msb-compact>/g, '')
    .replace(/<msb-profile\s+scope="public">[\s\S]*?<\/msb-profile>/g, '')
    .replace(/<msb-arc\s+id="[^"]+"\s+require="[^"]+">[\s\S]*?<\/msb-arc>/g, '')
    .replace(/<msb-audit>[\s\S]*?<\/msb-audit>/g, '')
    .replace(/<msb-stage\s+gate="[^"]+">[\s\S]*?<\/msb-stage>/g, '')
    .replace(/<msb-state\s+cond="[^"]+">[\s\S]*?<\/msb-state>/g, '')
    .replace(/<msb-secret\s+id="[^"]+"\s+require="[^"]+">[\s\S]*?<\/msb-secret>/g, '')
    .trim();
  if (strippedOutside.length > 0) {
    errors.push(`存在落在 <msb-*> 区块之外的游离文本（${strippedOutside.length} 字符）`);
  }

  return {
    errors,
    meta,
    compact: compactMatch ? compactMatch[1].trim() : '',
    profile: profileMatch ? profileMatch[1].trim() : '',
    arcs,
    audit: auditMatch ? auditMatch[1].trim() : '',
    stages,
    states,
    secrets,
  };
}

export function formatFateAnchor(parsed, fate) {
  const no = parsed.meta.prisoner_no ? `（囚犯编号 ${parsed.meta.prisoner_no}）` : '';
  if (fate === 'dead') {
    return `[本分支当前状态：已死亡，仅可出现在回忆、证据记录或他人转述中，严禁作为活人现身]\n角色锚点：${parsed.meta.name}${no}`;
  }
  if (fate === 'missing') {
    return `[本分支当前状态：失踪、下落不明，剧情找到前不得作为在场人物现身，仅可被提及、搜寻或通过既有线索讨论]\n角色锚点：${parsed.meta.name}${no}`;
  }
  if (fate === 'sequestered') {
    return `[本分支当前状态：关押禁闭中，非探视或解除禁闭场景不得出现在公共区域]\n角色锚点：${parsed.meta.name}${no}`;
  }
  return '';
}

export function compileMsbTemplate(parsed, state = {}) {
  if (!parsed || parsed.errors?.length) {
    return { text: '', status: 'invalid', gate: null, arcsHit: [], statesHit: [], secretsHit: [] };
  }
  if (parsed.meta.require_unlock && !evalCondition(parsed.meta.require_unlock, state)) {
    return { text: '', status: 'locked', gate: null, arcsHit: [], statesHit: [], secretsHit: [] };
  }
  if (['dead', 'missing', 'sequestered'].includes(state.fate)) {
    return { text: formatFateAnchor(parsed, state.fate), status: state.fate, gate: null, arcsHit: [], statesHit: [], secretsHit: [] };
  }

  const parts = [];
  if (parsed.profile) parts.push(parsed.profile);

  const arcsHit = [];
  for (const arc of parsed.arcs || []) {
    if (evalCondition(arc.require, state)) {
      parts.push(arc.body);
      arcsHit.push(arc.id);
    }
  }

  if (parsed.audit) parts.push(parsed.audit);

  let gateUsed = null;
  if (parsed.stages.length > 0) {
    const g = String(Math.min(3, Math.max(0, Number(state.gates_cleared || 0))));
    const hit = parsed.stages.find((s) => s.gate === g);
    if (hit) {
      parts.push(hit.body);
      gateUsed = g;
    }
  }

  const statesHit = [];
  for (const st of parsed.states) {
    if (evalCondition(st.cond, state)) {
      parts.push(st.body);
      statesHit.push(st.cond);
    }
  }

  const secretsHit = [];
  for (const sec of parsed.secrets) {
    if (evalCondition(sec.require, state)) {
      parts.push(sec.body);
      secretsHit.push(sec.id);
    }
  }

  return { text: parts.join('\n\n'), status: 'alive', gate: gateUsed, arcsHit, statesHit, secretsHit };
}
