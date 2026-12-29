import {storyClock} from './manosaba-speed.js';

// Staff rolls keep running while the original scene changes the CGs behind them.
export class Credits {
  constructor(root) {
    this.root = root;
    this.roll = root.firstElementChild;
  }
  async show(act, language, signal) {
    const response = await fetch('/resource/manosaba-credits.json', {signal});
    if (!response.ok) throw new Error('无法载入原作制作名单');
    const catalog = await response.json();
    signal.throwIfAborted();
    this.hide();
    this.act = Number(act);
    const fragment = document.createDocumentFragment();
    for (const line of catalog.acts[this.act]) {
      if (line.right && fragment.lastChild) {
        fragment.lastChild.append('　' + line.text);
      } else {
        const node = document.createElement(line.heading ? 'h2' : 'p');
        node.textContent = line.text;
        fragment.append(node);
      }
    }
    if (this.act === 2) {
      const names = catalog.thanks[language] || catalog.thanks.zh;
      const thanks = document.createElement('p');
      thanks.className = 'supporters';
      thanks.textContent = names.join('　');
      fragment.append(thanks);
    }
    this.roll.replaceChildren(fragment);
    this.root.hidden = false;
    const distance = this.roll.offsetHeight + this.root.offsetHeight;
    const speed = this.root.offsetHeight / 1440 * 248;
    this.animation = this.roll.animate([{transform:'translateY(0)'}, {transform:'translateY(-' + distance + 'px)'}],
      {duration:1000 * distance / Math.max(speed, 1), fill:'forwards'});
    this.animation.playbackRate = storyClock.rate;
    this.unsubscribe = storyClock.onChange(rate => this.animation.updatePlaybackRate(rate));
  }
  async boundary(labels, line, signal) {
    const next = labels.find(item => item.line > line && /^(Reverse|End)Credits/.test(item.name));
    if (!next) return null;
    if (this.animation) await this.animation.finished.catch(() => {});
    signal.throwIfAborted();
    if (next.name === 'ReverseCredits1') {
      this.animation = this.roll.animate([{transform:'translateY(-100%)'}, {transform:'translateY(0)'}],
        {duration:7000, fill:'forwards'});
      this.animation.playbackRate = storyClock.rate;
    }
    return next.name;
  }
  skip() { this.animation?.finish(); }
  hide() {
    this.unsubscribe?.();
    this.unsubscribe = null;
    this.animation?.cancel();
    this.animation = null;
    this.act = 0;
    this.roll.replaceChildren();
    this.root.hidden = true;
  }
}

export function promptStory(message, options, signal, appearance = '') {
  signal.throwIfAborted();
  const dialog = document.querySelector('#story-prompt');
  dialog.dataset.appearance = appearance;
  dialog.setAttribute('aria-label',message);
  dialog.querySelector('p').textContent = message;
  return new Promise((resolve, reject) => {
    const close = value => {
      dialog.close();
      signal.removeEventListener('abort', abort);
      dialog.oncancel = null;
      resolve(value);
    };
    const abort = () => {
      dialog.close();
      dialog.oncancel = null;
      reject(signal.reason);
    };
    dialog.oncancel = event => { event.preventDefault(); close(null); };
    const nodes = options.map(([value, label]) => {
      const node = document.createElement('button');
      node.type = 'button';
      if (value === 'back') node.className = 'prompt-back';
      node.textContent = label;
      node.onclick = () => close(value);
      return node;
    });
    dialog.querySelector('div').replaceChildren(...nodes);
    signal.addEventListener('abort', abort, {once:true});
    dialog.showModal();
  });
}
