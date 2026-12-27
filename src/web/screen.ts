import { inApp, onIPhone } from './device';
import { report } from './report';

const { documentElement: page } = document;
const viewport = document.querySelector<HTMLMetaElement>('meta[name="viewport"]')!;
const WANTED = viewport.content;

/**
 * The app fills the screen by itself, see #root in style.css. This steps in when something covers a part of it, and when
 * an iPhone loses track of its own screen. An iPhone Duo does that when you open it.
 */
export function startFillingScreen(): void {
  if (!visualViewport) return;
  const seen = visualViewport;
  const whole = document.createElement('div');
  whole.style.cssText = 'position: fixed; height: 100lvh; visibility: hidden; pointer-events: none';
  document.body.append(whole);
  let timers: number[] = [];
  let width = 0;
  let asked = 0;

  const settle = (): void => {
    follow(seen);
    if (innerWidth !== width) [width, asked] = [innerWidth, 0]; // Opened, closed or turned.
    if (location.hostname.startsWith('pr-')) tell(seen, whole, asked);
    // In landscape the clock is beside the page or gone, but iOS can still keep its strip above the page, 47 to 82 pixels high.
    const strip = (Math.max(innerHeight, whole.offsetHeight) - page.clientHeight) * seen.scale;
    const lost = seen.height < 1 || (innerWidth > innerHeight && strip > 40 && strip < 100);
    if (lost && onIPhone && inApp && !isWriting() && asked++ < 3) askForWholeScreen(later);
  };
  const later = (): void => {
    for (const timer of timers) clearTimeout(timer);
    timers = [400, 1500].map((wait) => setTimeout(settle, wait));
  };
  const now = (): void => {
    follow(seen);
    later();
  };
  for (const change of ['resize', 'scroll']) seen.addEventListener(change, now);
  for (const change of ['resize', 'pageshow']) addEventListener(change, now);
  addEventListener('visibilitychange', () => {
    asked = 0;
    now();
  });
  addEventListener('focusout', later); // Not now, or a button moves away before the tap on it counts.
  now();
}

const isWriting = (): boolean => document.activeElement?.matches(':read-write') ?? false;

/**
 * Safari slides the page up behind the keyboard, so the app follows the part of the page that can be seen. An iPhone can also
 * keep a strip below the page covered when the keyboard has closed: https://bugs.webkit.org/show_bug.cgi?id=329518
 * Anything else it says then is wrong. An iPhone Duo that was just opened can say that 0 pixels can be seen, or -33554432,
 * and leave it at that.
 */
function follow({ height, offsetTop, scale }: VisualViewport): void {
  const writing = isWriting();
  const zoomed = scale > 1.01; // By hand.
  if (writing && zoomed) return;
  const covered = !zoomed && height < page.clientHeight - 1 && height > (writing ? 1 : 0.8 * page.clientHeight);
  page.style.setProperty('--height', covered ? `${height}px` : '100%');
  page.style.setProperty('--top', covered ? `${Math.max(0, offsetTop)}px` : '0px');
  // Safari zooms in on a field with letters below 16 pixels, and the right side then ends up under the iPhone Duo's clock.
  // It measures them as they look on screen, so on a page set to 85% ours have to be larger. Nobody can set it below 50%.
  if (scale >= 0.5) page.style.setProperty('--typing', `${Math.max(17, Math.ceil(16 / scale))}px`);
  if (writing) document.activeElement!.scrollIntoView({ block: 'nearest' });
}

/** Makes iOS lay the page out again. Nothing we draw reaches that strip, but this can take it away: https://bugs.webkit.org/show_bug.cgi?id=322083 */
function askForWholeScreen(then: () => void): void {
  viewport.content = WANTED.replace('viewport-fit=cover', 'viewport-fit=auto');
  setTimeout(() => {
    viewport.content = WANTED;
    then();
  }, 50);
}

/** Only while this is tried out on a real phone: a test app writes the numbers in its first channel. Goes before this ships. */
function tell(seen: VisualViewport, whole: HTMLElement, asked: number): void {
  whole.style.padding = ['top', 'right', 'bottom', 'left'].map((side) => `env(safe-area-inset-${side})`).join(' ');
  const parts = {
    window: [innerWidth, innerHeight],
    page: [page.clientWidth, page.clientHeight],
    all: [whole.offsetHeight],
    seen: [seen.width, seen.height, seen.offsetTop, seen.pageTop, seen.scale],
    scroll: [scrollY],
    outer: [outerWidth, outerHeight],
    safe: getComputedStyle(whole).padding.split(' ').map(parseFloat),
  };
  const numbers = Object.entries(parts).map(([part, of]) => `${part} ${of.map((it) => Math.round(it * 100) / 100).join(' ')}`).join(', ');
  void report(`My screen, asked ${asked} times`, new RangeError(numbers));
}
