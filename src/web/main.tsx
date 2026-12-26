import '@fontsource-variable/familjen-grotesk';
import '@fontsource-variable/figtree';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { startTelling } from './telling';
import './style.css';

// Safari slides the page up behind the keyboard, so the app follows the part of the screen that can be seen.
function followVisibleArea({ height, offsetTop, scale }: VisualViewport): void {
  if (scale > 1.01) return; // Zoomed in by hand.
  document.documentElement.style.setProperty('--height', `${height}px`);
  document.documentElement.style.setProperty('--top', `${offsetTop}px`);
  if (document.activeElement?.matches('input, textarea')) document.activeElement.scrollIntoView({ block: 'nearest' });
}
if (visualViewport) {
  const visible = visualViewport;
  for (const change of ['resize', 'scroll']) visible.addEventListener(change, () => followVisibleArea(visible));
  followVisibleArea(visible);
}

startTelling();
createRoot(document.getElementById('root') as HTMLElement).render(<App />);
