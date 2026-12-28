/**
 * Only while this is tried out on a real phone: a test app writes down the numbers of the screen, and tries some other ways
 * to get all of it when the usual one doesn't help. Goes before this ships.
 */
const ON = location.hostname.startsWith('pr-') || location.hash === '#readings';
export const MOST = ON ? 6 : 5;

const { documentElement: page } = document;
const viewport = document.querySelector<HTMLMetaElement>('meta[name="viewport"]')!;
const USUAL = viewport.content;
const launch = Math.random().toString(36).slice(2, 6);
let lines: string[] = [];
let last = '';
let sending = 0;

function measure(css: string): HTMLElement {
  const it = document.createElement('div');
  it.style.cssText = `position: fixed; visibility: hidden; pointer-events: none; ${css}`;
  document.body.append(it);
  return it;
}
const edges = measure('padding: env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left)');
const heights = ['lvh', 'svh', 'dvh'].map((unit) => [unit, measure(`height: 100${unit}`)] as const);

const short = (it: number): number => Math.round(it * 100) / 100;

export function note(what: string): void {
  if (!ON) return;
  const seen = visualViewport!;
  const root = document.querySelector('#root')!.getBoundingClientRect();
  const numbers = [
    `inner ${innerWidth}x${innerHeight}`,
    `client ${page.clientWidth}x${page.clientHeight}`,
    heights.map(([unit, it]) => `${unit} ${it.offsetHeight}`).join(' '),
    `seen ${short(seen.width)}x${short(seen.height)} top ${short(seen.offsetTop)} page ${short(seen.pageTop)} scale ${short(seen.scale)}`,
    `scroll ${short(scrollY)}`,
    `outer ${outerWidth}x${outerHeight}`,
    `edges ${getComputedStyle(edges).padding}`,
    `angle ${screen.orientation?.angle}`,
    `root ${short(root.y)}+${short(root.height)}`,
  ].join(', ');
  if (numbers === last && what === 'by itself') return;
  lines.push(`${Math.round(performance.now())} ${what}: ${numbers === last ? 'the same' : numbers}`);
  last = numbers;
  clearTimeout(sending);
  sending = setTimeout(() => {
    void fetch('/api/screen', { method: 'POST', body: `${launch}\n${lines.join('\n')}`, keepalive: true });
    lines = [];
  }, 1500);
}

if (ON) {
  addEventListener('load', () => note(`${navigator.userAgent}, screen ${screen.width}x${screen.height} at ${devicePixelRatio}`));
  addEventListener('orientationchange', () => note('orientationchange'));
  setInterval(() => note('by itself'), 100);
}

const put = (content: string) => (): (() => void) => {
  viewport.content = content;
  return () => (viewport.content = USUAL);
};
const WAYS: readonly (readonly [string, () => () => void])[] = [
  [
    'flip',
    () => {
      const root = document.querySelector<HTMLElement>('#root')!;
      root.style.display = 'none';
      void root.offsetHeight;
      root.style.display = '';
      return () => undefined;
    },
  ],
  [
    'theme',
    () => {
      const colours = [...document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]')].map((it) => [it, it.content] as const);
      for (const [it] of colours) it.content = '#2b8a5f';
      return () => colours.forEach(([it, content]) => (it.content = content));
    },
  ],
  ['widget', put(USUAL.replace('resizes-content', 'overlays-content'))],
  ['width', put(USUAL.replace('width=device-width', 'width=900'))],
];

const wait = (ms: number): Promise<void> => new Promise((done) => setTimeout(done, ms));
/**
 * Half folded and upright, iOS makes the keyboard larger. Laid flat again it gets smaller, but the page keeps the low height. All we get
 * is a resize that changes nothing. Then these try to make iOS tell the page about its keyboard again, the gentlest first.
 */
const LOW: readonly (readonly [string, (field: HTMLElement) => Promise<void>])[] = [
  [
    'visual',
    async () => {
      viewport.content = USUAL.replace('resizes-content', 'resizes-visual');
      await wait(300);
      note('under resizes-visual');
      viewport.content = USUAL;
    },
  ],
  ['mode', async (field) => void (field.inputMode = 'text')],
  [
    'other',
    async (field) => {
      const other = document.createElement('textarea');
      other.style.cssText = 'position: fixed; top: 0; left: 0; width: 1px; height: 1px; opacity: 0; font-size: 24px';
      (field.closest('.table') ?? document.body).append(other);
      other.focus({ preventScroll: true });
      await wait(100);
      field.focus({ preventScroll: true });
      other.remove();
    },
  ],
  [
    'none',
    async (field) => {
      field.inputMode = 'none';
      await wait(500);
      field.inputMode = 'text';
    },
  ],
];
if (ON) {
  let [height, since, busy] = [0, 0, false];
  visualViewport!.addEventListener('resize', async () => {
    const low = innerHeight < 0.45 * (outerHeight / outerWidth) * innerWidth;
    if (innerHeight !== height) return void ([height, since] = [innerHeight, performance.now()]);
    if (busy || !low || outerWidth > outerHeight || innerWidth < 640 || performance.now() - since < 1000) return;
    const [field, before] = [document.activeElement, innerHeight];
    if (!(field instanceof HTMLElement) || !field.matches(':read-write')) return;
    busy = true;
    note('LAID FLAT?');
    for (const [name, way] of LOW) {
      await way(field);
      await wait(700);
      const helped = innerHeight > 1.1 * before;
      note(`${name} ${helped ? 'HELPED' : 'did not help'}`);
      if (helped) break;
    }
    field.removeAttribute('inputmode');
    busy = false;
  });
}

/** After two times the usual way. */
export function tryAnotherWay(asked: number, then: () => void): boolean {
  const way = WAYS[asked - 3];
  if (!ON || !way) return false;
  note(`try ${way[0]}`);
  const undo = way[1]();
  setTimeout(() => {
    note(`tried ${way[0]}`);
    undo();
    then();
  }, 300);
  return true;
}
