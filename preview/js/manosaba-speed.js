// Story time stays continuous when the player changes speed during a line or transition.
export const playbackRates = Object.freeze([1, 2, 4]);

let rate = 1;
let realStart = 0;
let storyStart = 0;
const listeners = new Set();
const at = realTime => storyStart + (realTime - realStart) * rate;

export const storyClock = {
  get rate() { return rate; },
  now() { return at(performance.now()); },
  cycleRate() {
    this.setRate(playbackRates[(playbackRates.indexOf(rate) + 1) % playbackRates.length]);
  },
  setRate(value) {
    const next = Number(value);
    if (!playbackRates.includes(next) || next === rate) return;
    const now = performance.now();
    storyStart = at(now);
    realStart = now;
    rate = next;
    for (const listener of [...listeners]) listener(rate);
  },
  onChange(listener) {
    listeners.add(listener);
    return () => listeners.delete(listener);
  },
  after(milliseconds, callback) {
    const end = this.now() + milliseconds;
    let timer;
    const schedule = () => {
      clearTimeout(timer);
      timer = setTimeout(() => { unsubscribe(); callback(); }, Math.max(0, end - this.now()) / rate);
    };
    const unsubscribe = this.onChange(schedule);
    schedule();
    return () => { clearTimeout(timer); unsubscribe(); };
  }
};
