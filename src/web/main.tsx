import '@fontsource-variable/figtree';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import './style.css';

// Safari slides the page up behind the keyboard. Following the visible height keeps the header in view.
function followVisibleHeight(): void {
  document.documentElement.style.setProperty('--height', `${visualViewport?.height ?? innerHeight}px`);
  scrollTo(0, 0);
}
visualViewport?.addEventListener('resize', followVisibleHeight);
followVisibleHeight();

createRoot(document.getElementById('root') as HTMLElement).render(<App />);
