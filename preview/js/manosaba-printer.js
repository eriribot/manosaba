import {typeset} from './manosaba-scenario.js';
import {storyClock} from './manosaba-speed.js';

export function renderAuthorName(name, runs) {
  const label = document.createElement('span');
  label.className = 'name-runs';
  const design = n => n / 25.6 + 'cqw';
  for (const run of runs || [{text:name, size:73, color:'#fff', before:0, spacing:0, offset:0}]) {
    const part = document.createElement('span');
    part.textContent = run.text;
    // One unit on the original 2560-wide canvas. Compact nameplates can set a
    // legibility floor on the unit while preserving each authored run's size.
    Object.assign(part.style, {color:run.color, fontSize:`calc(${run.size} * var(--name-unit, 0.0390625cqw))`, marginLeft:design(run.before),
      letterSpacing:design(run.spacing), transform:'translateY(' + design(-run.offset) + ')'});
    label.append(part);
  }
  return label;
}

export class DialoguePrinter {
  constructor(dialogue, words, speaker) {
    Object.assign(this, {dialogue, words, speaker});
    this.glyphs = [];
    // The embedded stage can resize without a window resize (e.g. chat gutters).
    const refit = () => this.fitLine();
    new ResizeObserver(refit).observe(dialogue, {box:'border-box'});
    document.fonts.addEventListener('loadingdone', refit);
  }
  fitLine() {
    const {dialogue, words} = this;
    delete dialogue.dataset.extended;
    // Native lines carry authored breaks. Player speech has its own pagination.
    if (dialogue.hidden || !dialogue.dataset.textId?.startsWith('ai-') || dialogue.hasAttribute('data-player')) return;
    const frame = dialogue.getBoundingClientRect(), box = words.getBoundingClientRect();
    if (!frame.height || (box.bottom <= frame.bottom - frame.height * .035 && words.scrollWidth <= words.clientWidth)) return;
    dialogue.dataset.extended = '';
    if (words.getBoundingClientRect().height > frame.height * .7) dialogue.dataset.extended = 'scroll';
  }
  paint({text, name, nameRuns, lang, instant, plain = false}) {
    this.complete();
    this.words.scrollTop = 0;
    delete this.dialogue.dataset.extended;
    // print() assigns the line ID and portrait after paint() in the same task.
    queueMicrotask(() => this.fitLine());
    this.words.lang = lang === 'ja' ? 'ja' : 'zh-Hans';
    this.speaker.lang = this.words.lang;
    this.speaker.replaceChildren();
    if (name) this.speaker.append(renderAuthorName(name,nameRuns));
    const body = plain ? document.createDocumentFragment() : typeset(text);
    if (plain) body.append(text);
    if (instant || matchMedia('(prefers-reduced-motion: reduce)').matches) {
      this.words.replaceChildren(body);
      return;
    }
    // Keep layout fixed throughout reveal. A ruby annotation appears with its base glyphs.
    const wrap = parent => {
      for (const node of [...parent.childNodes]) {
        if (node.nodeType === Node.TEXT_NODE) {
          const fragment = document.createDocumentFragment();
          for (const char of node.textContent) {
            const glyph = document.createElement('span');
            glyph.textContent = char;
            this.glyphs.push(glyph);
            fragment.append(glyph);
          }
          node.replaceWith(fragment);
        } else if (node.nodeName === 'RUBY') this.glyphs.push(node);
        else if (node.nodeName !== 'BR') wrap(node);
      }
    };
    wrap(body);
    for (const glyph of this.glyphs) glyph.style.opacity = '0';
    this.words.replaceChildren(body);
    let shown = 0;
    const begin = storyClock.now();
    const reveal = () => {
      const count = Math.min(this.glyphs.length, 1 + Math.floor((storyClock.now() - begin) / 20));
      while (shown < count) this.glyphs[shown++].style.removeProperty('opacity');
      if (this.dialogue.dataset.extended === 'scroll' && shown) {
        const last = this.glyphs[shown-1];
        this.words.scrollTop = Math.max(this.words.scrollTop, last.offsetTop + last.offsetHeight - this.words.clientHeight);
      }
      if (shown === this.glyphs.length) this.complete();
      else this.frame = requestAnimationFrame(reveal);
    };
    this.dialogue.dataset.revealing = 'true';
    reveal();
  }
  complete() {
    const revealing = this.dialogue.dataset.revealing === 'true';
    cancelAnimationFrame(this.frame);
    for (const glyph of this.glyphs) glyph.style.removeProperty('opacity');
    this.glyphs = [];
    delete this.dialogue.dataset.revealing;
    return revealing;
  }
}
