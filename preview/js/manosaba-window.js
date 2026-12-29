import {bindHandheldViewport,isPhoneBrowser} from './manosaba-viewport.js';

// Keep the game's own viewport horizontal so its canvas, dialogs and touch events
// all use the same coordinates. The tavern already supplies its own game frame.
const phone = isPhoneBrowser();
document.documentElement.toggleAttribute('data-manosaba-phone',phone);
if (window === window.top && phone) {
  const frame = document.createElement('iframe');
  frame.id = 'ma-handheld-stage';
  frame.title = document.title;
  frame.allow = 'autoplay; fullscreen';
  const entry = new URL(location.href);
  entry.searchParams.set('handheldFrame','1');
  frame.src = entry.href;
  document.body.replaceChildren(frame);
  bindHandheldViewport({frame});
} else {
  if (window.frameElement?.id === 'ma-handheld-stage') {
    const entry = new URL(location.href);
    entry.searchParams.delete('handheldFrame');
    history.replaceState(null,'',entry);
  }
  await import('./manosaba-player.js');
}
