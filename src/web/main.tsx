import '@fontsource-variable/familjen-grotesk';
import '@fontsource-variable/figtree';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { showLook } from './look';
import { startReporting } from './report';
import { startSound } from './sound';
import { startTelling } from './telling';
import './style.css';

// Safari slides the page up behind the keyboard, so the app follows the part of the screen that can be seen.
function followVisibleArea({ height, offsetTop, scale }: VisualViewport): void {
  if (scale > 1.01) return; // Zoomed in by hand.
  document.documentElement.style.setProperty('--height', `${height}px`);
  document.documentElement.style.setProperty('--top', `${offsetTop}px`);
  // Safari zooms in on a field with letters below 16 pixels, and the right side then ends up under the iPhone Duo's clock.
  // It measures them as they look on screen, so on a page set to 85% ours have to be larger.
  document.documentElement.style.setProperty('--typing', `${Math.max(17, Math.ceil(16 / scale))}px`);
  if (document.activeElement?.matches('input, textarea')) document.activeElement.scrollIntoView({ block: 'nearest' });
}
if (visualViewport) {
  const visible = visualViewport;
  for (const change of ['resize', 'scroll']) visible.addEventListener(change, () => followVisibleArea(visible));
  followVisibleArea(visible);
}

startReporting();
showLook();
startTelling();
startSound();
createRoot(document.getElementById('root') as HTMLElement).render(<App />);
