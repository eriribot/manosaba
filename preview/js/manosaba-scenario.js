// Opening ADV scenes use the original Naninovel playlist and its localized text IDs.
export const opening = [1, 2, 3].map(n => 'Act01_Chapter01/Act01_Chapter01_Adv0' + n);

export function translations(source) {
  const rows = new Map();
  let entry;
  for (const line of source.replace(/^\uFEFF/, '').split(/\r?\n/)) {
    if (line.startsWith('# ')) {
      entry = {id: line.slice(2).trim(), zh: '', actor: ''};
      rows.set(entry.id, entry);
    } else if (entry && line.startsWith('; > ')) {
      entry.actor = line.slice(4).split(':')[0].trim();
    } else if (entry && line.trim() && !line.startsWith(';')) {
      entry.zh += (entry.zh && !entry.zh.endsWith('<br>') ? '\n' : '') + line;
    }
  }
  return rows;
}

// Only materialise Naninovel typesetting. Script links are annotations in reading mode.
export function typeset(text) {
  const result = document.createDocumentFragment();
  const stack = [{node:result}];
  for (const token of text.split(/(<\/?(?:br|ruby|color|b|size|cspace|link)\b[^>]*>)/gi)) {
    const top = stack.at(-1);
    const tag = /^<(\/?)(\w+)(?:=(?:"([^"]*)"|([^\s>]+)))?\s*\/?\s*>$/i.exec(token);
    if (!tag) { top.node.append(token); continue; }
    const [, close, type, quoted, bare] = tag, attr = quoted || bare || '';
    if (close) {
      if (top.type !== type) continue;
      if (type === 'ruby') {
        const rt = document.createElement('rt');
        rt.textContent = top.annotation;
        top.node.append(rt);
      }
      stack.pop();
    } else if (type === 'br') top.node.append(document.createElement('br'));
    else {
      const node = document.createElement(type === 'ruby' || type === 'b' ? type : 'span');
      if (type === 'color' && /^#[0-9a-f]{6}$/i.test(attr)) node.style.color = attr;
      if (type === 'size' && /^\d+$/.test(attr)) node.style.fontSize = Math.max(.75, Math.min(2, Number(attr) / 48)) + 'em';
      if (type === 'size' && /^\d*\.?\d+em$/.test(attr)) node.style.fontSize = attr;
      if (type === 'cspace' && /^-?\d*\.?\d+em$/.test(attr)) node.style.letterSpacing = attr;
      top.node.append(node);
      stack.push({type, node, annotation:attr});
    }
  }
  return result;
}

export {ScenePerformance, ScenePerformance as OpeningPerformance} from './manosaba-performance.js';
