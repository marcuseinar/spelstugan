import { useSyncExternalStore } from 'react';
import { inApp, onIPhone } from './device';
import { MOST, note, tryAnotherWay } from './readings';
import { onChoice, settings } from './settings';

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
  whole.id = 'screen';
  whole.style.cssText = 'position: fixed; height: 100lvh; padding-bottom: env(safe-area-inset-bottom); visibility: hidden; pointer-events: none';
  document.body.append(whole);
  let timers: number[] = [];
  let width = 0;
  let paged = 0; // The width the pages were chosen for.
  let asked = 0;
  let asking = false;

  /** Or opened or closed. Anything less is only an edge that comes or goes. */
  const turned = (): boolean => Math.abs(innerWidth / width - 1) > 0.15;
  const look = (): void => {
    if (turned()) asked = 0;
    follow(seen);
    // A keyboard makes the page lower, but you still hold the phone the same way. The app's window, measured in points, stays as
    // high as it was. In a browser inside another app it doesn't, so the pages only change there when the width does.
    if (isWriting() && innerWidth === paged) return;
    paged = 0;
    turnPages(innerWidth, Math.max(innerHeight, whole.offsetHeight, (outerHeight / outerWidth) * innerWidth || 0));
  };
  const settle = (): void => {
    if (asking) return;
    look();
    width = paged = innerWidth;
    // In landscape the clock is beside the page or gone, but iOS can still keep its strip above the page, 47 to 82 pixels high.
    // It doesn't always say so, but then the page is a little too wide for its height.
    // The two screens of a Duo have nearly the same shape, so it doesn't matter that it only tells the size of the outer one.
    const excess = (innerWidth / page.clientHeight) * (Math.min(screen.width, screen.height) / Math.max(screen.width, screen.height));
    const cut = onPhone && innerWidth > innerHeight && excess > 1.01 && excess < 1.25;
    note(`check ${excess.toFixed(3)} ${cut ? 'CUT' : 'fine'}, pages ${page.dataset.pages}, asked ${asked}, app ${inApp}, writing ${isWriting()}`);
    if ((cut || seen.height < 1) && onIPhone && inApp && !isWriting() && asked < MOST) askForWholeScreen();
  };
  const later = (): void => {
    for (const timer of timers) clearTimeout(timer);
    timers = [400, 1500].map((wait) => setTimeout(settle, wait * (1 + asked)));
  };
  const now = (event?: Event): void => {
    note(event ? `${event.target === seen ? 'seen ' : ''}${event.type}` : 'start');
    if (asking && !turned()) return;
    look();
    later();
  };
  /**
   * Makes iOS lay the page out again. Nothing we draw reaches that strip, but this can take it away:
   * https://bugs.webkit.org/show_bug.cgi?id=322083. It listens to nothing while you turn the phone, so we go on until it has
   * heard us. It then keeps the page clear of the edges of the screen, and tells us that there are none.
   */
  const askForWholeScreen = (): void => {
    [asked, asking] = [asked + 1, true];
    const done = (): void => {
      asking = false;
      later();
    };
    if (tryAnotherWay(asked, done)) return;
    note(`ask ${asked}`);
    viewport.content = WANTED.replace('viewport-fit=cover', 'viewport-fit=auto');
    let waits = 0;
    const timer = setInterval(() => {
      if (getComputedStyle(whole).paddingBottom !== '0px' && ++waits < 20) return;
      clearInterval(timer);
      note(waits < 20 ? 'heard' : 'NOT heard');
      viewport.content = WANTED;
      done();
    }, 50);
  };
  for (const change of ['resize', 'scroll']) seen.addEventListener(change, now);
  for (const change of ['resize', 'pageshow']) addEventListener(change, now);
  addEventListener('visibilitychange', (event) => {
    asked = 0;
    now(event);
  });
  addEventListener('focusout', later); // Not now, or a button moves away before the tap on it counts.
  onChoice(look);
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

// An iPad has a larger screen. A Duo tells the size of its outer one, 466 by 678, also when it is open.
const onPhone = onIPhone && Math.min(screen.width, screen.height) < 700;
const isDuo = (width: number, height: number): boolean => onPhone && Math.max(width, height) < 1.7 * Math.min(width, height); // Other iPhones are longer.
const isOpen = (width: number, height: number): boolean => isDuo(width, height) && width > (width > height ? 850 : 640);
/** Whether this is an iPhone Duo. In a browser inside another app the screen can be that of another phone, and then only an open one shows. */
export const onDuo = (): boolean => isDuo(screen.width, screen.height) || isOpen(innerWidth, innerHeight);

/**
 * An open iPhone Duo can be a book: a game has one page and its chat the other, and nothing you press lies on the fold. The pages
 * are beside each other, or stacked when you turn it. Both are 475.5 by 669 points, but the app doesn't always get all of them: iOS
 * can keep the strip with the clock to itself, and Safari its buttons. So --fold is how much of the app the game's page is.
 */
function turnPages(width: number, height: number): void {
  const [short, long] = [Math.min(width, height), Math.max(width, height)];
  const open = settings().pages && isOpen(width, height);
  const pages = open ? (width > height ? 'beside' : 'stacked') : undefined;
  page.style.setProperty('--fold', open ? `${Math.max(long / 2, (475.5 / 669) * short)}px` : '');
  if (pages === page.dataset.pages) return;
  if (pages) page.dataset.pages = pages;
  else delete page.dataset.pages;
  dispatchEvent(new Event('pages'));
}

/** Whether the app has two pages now. */
export function useTwoPages(): boolean {
  return useSyncExternalStore(
    (changed) => {
      addEventListener('pages', changed);
      return () => removeEventListener('pages', changed);
    },
    () => page.dataset.pages !== undefined,
  );
}
