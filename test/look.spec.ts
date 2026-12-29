// For a moment only: what Safari's engine does at the tables. This is taken out again.
import type { BrowserContext, Page } from '@playwright/test';
import { devices, expect, test } from '@playwright/test';
import { connect, post, signIn } from '../tools/friends.mjs';

test.skip(({ browserName }) => browserName !== 'webkit' && !process.env.LOOK, 'Only Safari');
test.describe.configure({ retries: 0, timeout: 150_000 });
const say = (...what: unknown[]): void => console.log('LOOK', ...what);

const facts = (page: Page): Promise<string> => page.evaluate(() => {
  const box = (it: Element): string => { const { top, height } = it.getBoundingClientRect(); return `${Math.round(top * 10) / 10}+${Math.round(height * 10) / 10}`; };
  const of = (which: string): string => { const it = document.querySelector(which); return it ? box(it) : '-'; };
  const game = document.querySelector('.game')!;
  const all = [...game.querySelectorAll(':scope > *, :scope > .status > *')].map((it) => `${(it.getAttribute('class') ?? it.tagName).split(' ')[0]} ${box(it)}`);
  const channel = document.querySelector<HTMLElement>('.channel')!;
  return `channel ${channel.offsetWidth}x${channel.offsetHeight} game ${of('.game')} first ${of('.game > :first-child')} line ${of('.divider')} talk ${of('.talk')} scroller ${of('.scroller')} composer ${of('.composer')} pulled ${document.querySelector<HTMLElement>('.table')!.style.getPropertyValue('--pulled')} rows ${getComputedStyle(game).gridTemplateRows} scrolls ${game.scrollHeight - game.clientHeight} || ${all.join(', ')}`;
});

test('what a pull does', async ({ page, context }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'standalone', { configurable: true, value: true });
    for (const [side, value] of [['width', 466], ['height', 678]] as const) Object.defineProperty(screen, side, { configurable: true, value });
    ['known:chess', 'known:climb', 'known:rails', 'known:village', 'told-no'].forEach((hint) => localStorage.setItem(hint, 'yes'));
  });
  await page.setViewportSize({ width: 951, height: 669 });
  await page.goto('/');
  const { id, cookie } = await post('', { group: 'Friday games', name: 'Anna' });
  const anna = connect(id, cookie);
  const { invite } = await anna.next('welcome');
  for (const name of ['Bo', 'Carin', 'Christoffer']) await post(`/${id}/join`, { code: invite, name });
  await signIn(context, cookie);
  const line = page.getByRole('slider', { name: 'Size of the chat' });
  const height = (): Promise<number> => page.locator('.scroller').evaluate((it) => (it as HTMLElement).offsetHeight);
  for (const kind of ['chess', 'climb', 'rails', 'village', 'village']) {
    anna.send({ type: 'new-game', kind, against: kind === 'chess' ? [2] : [2, 3, 4] });
    const { channel } = await anna.next('channel');
    anna.send({ type: 'say', channel: channel.id, nonce: crypto.randomUUID(), text: 'Nobody can stop me this time. '.repeat(5) });
    anna.send({ type: 'say', channel: channel.id, nonce: crypto.randomUUID(), text: 'Or so I thought', replyTo: (await anna.next('said')).message.id });
    await page.evaluate(() => Object.keys(localStorage).filter((key) => key.startsWith('pulled')).forEach((key) => localStorage.removeItem(key)));
    await page.goto(`/g/${id}/${channel.id}`);
    await expect(page.getByText('Or so I thought')).toBeVisible();
    for (const size of [{ width: 466, height: 678 }, { width: 787, height: 1022 }, { width: 1119, height: 787 }]) {
      await page.setViewportSize(size);
      await expect(page.locator('.table')).not.toHaveAttribute('style', /pulled: \d/);
      const usual = await height();
      const before = await facts(page);
      const pull = async (by: number): Promise<void> => {
        const { x, y, width } = (await line.boundingBox())!;
        const [middle, top] = [x + width / 2, y + 10];
        await page.mouse.move(middle, top);
        await page.mouse.down();
        await page.mouse.move(middle, top + by, { steps: 4 });
        await page.mouse.up();
      };
      await pull(-80);
      const off = (await height()) - usual - 80;
      say(`${kind} seat ${channel.game.players.indexOf(1)} at ${size.width}: off by ${off}`);
      if (Math.abs(off) < 2) {
        await pull(900);
        await pull(-50);
        continue;
      }
      say('  before', before);
      say('  after ', await facts(page));
      await page.waitForTimeout(500);
      say('  later ', await facts(page));
      const again = (await line.boundingBox())!;
      const [middle, from] = [again.x + again.width / 2, again.y + 10];
      await page.mouse.move(middle, from);
      await page.mouse.down();
      for (const by of [20, 40, 60, 80]) { // Back down, a step at a time.
        await page.mouse.move(middle, from + by);
        say(`  ${by} down`, await facts(page));
      }
      await page.mouse.up();
      for (const by of [80, 60, 40, 20, 0]) {
        const { y: now } = (await line.boundingBox())!;
        if (by === 80) await page.mouse.move(middle, now + 10), await page.mouse.down();
        await page.mouse.move(middle, from + by);
        say(`  up to ${by}`, await facts(page));
      }
      await page.mouse.up();
    }
  }
});

/** Tells of everything that happens to the drawer, and what you touch. */
const watch = async (page: Page, name: string, began: number): Promise<void> => {
  page.on('console', (message) => message.text().startsWith('SEEN') && say(name, Date.now() - began, message.text()));
  page.on('framenavigated', (frame) => say(name, Date.now() - began, 'goes to', frame.url().replace(/^.*\/\/[^/]+/, '')));
  await page.addInitScript(() => {
    const tell = (what: string): void => console.log(`SEEN ${Math.round(performance.now())} ${what}`);
    const nameOf = (it: EventTarget | null): string => (it instanceof Element ? `${it.tagName} ${it.getAttribute('class') ?? ''} ${it.getAttribute('aria-label') ?? ''}` : String(it));
    for (const type of ['pointerdown', 'pointerup', 'pointercancel', 'click'] as const) document.addEventListener(type, (event) => tell(`${type} ${(event as PointerEvent).pointerType} ${Math.round(event.clientX)},${Math.round(event.clientY)} ${event.detail} on ${nameOf(event.target)} | ${document.querySelector('.pull')?.className}`), true);
    new MutationObserver((changes) => {
      for (const { type, target, addedNodes, removedNodes } of changes) {
        if (type === 'attributes' && (target as Element).classList.contains('pull')) tell(`drawer is now "${(target as Element).className}"`);
        for (const [nodes, word] of [[addedNodes, 'came'], [removedNodes, 'went']] as const) nodes.forEach((it) => it instanceof Element && (it.matches('.drawer, .look, .undo, .game') || it.querySelector('.drawer')) && tell(`${nameOf(it)} ${word}`));
      }
    }).observe(document, { subtree: true, childList: true, attributes: true, attributeFilter: ['class'] });
  });
};

const free = (page: Page) => page.getByRole('button', { name: /^(grass|forest|desert|flowers|canyon) [A-T]\d+$/ });
const { defaultBrowserType: _, ...ANDROID } = devices['Pixel 7']!;

for (const round of [1, 2]) {
  test(`where the time goes ${round}`, async ({ page: anna, browser }) => {
    const began = Date.now();
    const mark = (what: string): void => say(`${round}: ${Date.now() - began}`, what);
    const bo = await (await browser.newContext(ANDROID)).newPage();
    await watch(anna, `${round} Anna`, began);
    await watch(bo, `${round} Bo`, began);
    const { id, cookie: annas } = await post('', { group: 'Friday games', name: 'Anna' });
    const live = connect(id, annas);
    const { invite } = await live.next('welcome');
    const { cookie: bos } = await post(`/${id}/join`, { code: invite, name: 'Bo' });
    await signIn(anna.context(), annas);
    await signIn(bo.context(), bos);
    live.send({ type: 'new-game', kind: 'village', against: [2] });
    const { channel } = await live.next('channel');
    await Promise.all([anna, bo].map((one) => one.goto(`/g/${id}/${channel.id}`)));
    const [first, second] = channel.game.players[0] === 1 ? [anna, bo] : [bo, anna];
    mark(`${channel.game.players[0] === 1 ? 'Anna' : 'Bo'} begins`);
    for (const phone of [first, second]) {
      await expect(phone.getByText('Your turn').first()).toBeVisible();
      mark('your turn');
      await phone.getByRole('button', { name: 'What gives points', exact: true }).tap();
      mark('pushed in');
      const whole = phone.getByRole('button', { name: 'See the whole map' });
      for (let house = 0; house < 3; house++) {
        for (let tries = 0; tries < 8 && (await phone.locator('.map .house').count()) < house + (phone === first ? 1 : 4); tries++) {
          if (await whole.isHidden()) {
            await free(phone).first().tap({ timeout: 2000 }).catch((error: Error) => mark(`could not tap: ${error.message.split('\n').slice(0, 40).join(' / ')}`));
            mark(`house ${house + 1}, try ${tries + 1}: came closer`);
            await expect(whole).toBeVisible({ timeout: 2000 }).catch(() => mark('but it did not'));
          }
          await free(phone).first().tap({ timeout: 1000 }).catch(async () => (mark('not in sight, so the whole map'), await whole.tap({ timeout: 2000 }).catch(() => mark('that is not there either'))));
          mark(`house ${house + 1}, try ${tries + 1}: tapped`);
          await expect(phone.locator('.map .house')).toHaveCount(house + (phone === first ? 1 : 4), { timeout: 1500 }).catch(() => mark('but no house'));
        }
        mark(`house ${house + 1} stands`);
      }
      await phone.getByRole('button', { name: 'Done', exact: true }).tap({ timeout: 5000 }).catch(() => mark('no Done'));
      mark('done');
    }
  });
}

// ---- A game that is well under way ----
const VILLAGE = {
  kind: 'village', players: [1, 2, 3], ended: null,
  start: 'farm barn-turned tavern paddock:hamlets quarters street//desert/',
  moves: 'desert L12 K12 M11,desert A8 B8 C8/flowers,flowers F13 G13 G12,desert L10 K11 N11 paddock K12-J14,flowers A9 B9 B10 farm C11/flowers,canyon L3 L4 K4,forest J10 J11 I11 paddock M11-O11,flowers C10 A10 L8 farm B12/flowers,grass E13 D13 C13,flowers H11 G11 F11 paddock J10-I8,flowers M8 M7 M6 tavern D8 farm E8 barn C11-N7/grass,canyon K5 L5 K3 tavern H13,canyon I14 F10 G9 paddock I14-G14 barn F10-F8,grass C12 E9 E10 tavern L9 barn E9-A7 farm A12 farm C7/grass,grass R13 S13 S14,forest K15 O10 P9 paddock P9-Q11 farm P11'.split(','),
};

async function pretend(context: BrowserContext, game: object): Promise<{ page: Page }> {
  const { id, cookie: annas } = await post('', { group: 'Friday games', name: 'Anna' });
  const anna = connect(id, annas);
  const { invite } = await anna.next('welcome');
  const { cookie } = await post(`/${id}/join`, { code: invite, name: 'Bo' });
  await post(`/${id}/join`, { code: invite, name: 'Carin' });
  anna.send({ type: 'new-game', kind: 'village', against: [2, 3] });
  const { channel } = await anna.next('channel');
  await signIn(context, cookie);
  const page = await context.newPage();
  await page.routeWebSocket(/live/, (app) => {
    app.connectToServer().onMessage((data) => {
      if (data === 'pong') return app.send(data);
      const event = JSON.parse(data as string);
      if (event.type === 'welcome') event.channels.find((one: { id: number }) => one.id === channel.id).game = game;
      app.send(JSON.stringify(event));
    });
  });
  await page.goto(`/g/${id}/${channel.id}`);
  await page.locator('.game .village').waitFor();
  await page.waitForTimeout(600);
  return { page };
}

test('how smooth it is', async ({ browser }) => {
  const LOOKS: Readonly<Record<string, string>> = {
    asItIs: '',
    flatShine: '.shine { opacity: 1 !important; stroke: #ffffff6b !important } .shade { opacity: 1 !important; stroke: #1d3b2c33 !important } .country .pale { opacity: 1 !important; fill: #ffffff80 !important }',
    noShine: '.shine, .shade { display: none }',
    noScenes: '.country [data-on] > path:not(.area) { display: none }',
    noSpots: '.country rect[data-place] { display: none }',
    onlyLand: '.shine, .shade, .landmark, .house, .plots, .seams, .country [data-on] > path:not(.area) { display: none }',
    noVeil: '.veil, .drawer { display: none !important }',
  };
  for (const deviceScaleFactor of [3, 1]) {
    const context = await browser.newContext({ viewport: { width: 393, height: 659 }, deviceScaleFactor, isMobile: true, hasTouch: true, ignoreHTTPSErrors: true, bypassCSP: true });
    const { page } = await pretend(context, VILLAGE);
    for (const [name, css] of Object.entries(LOOKS)) {
      const style = await page.addStyleTag({ content: css || ' ' });
      const told: string[] = [];
      for (const label of ['See the whole map', 'See where you can build']) {
        if (await page.getByRole('button', { name: label }).isHidden()) continue;
        told.push(await page.evaluate(async (label) => {
          const frames: number[] = [];
          let [last, goes] = [performance.now(), true];
          const tick = (): void => { const now = performance.now(); frames.push(Math.round(now - last)); last = now; if (goes) requestAnimationFrame(tick); };
          requestAnimationFrame(tick);
          document.querySelector<HTMLElement>(`[aria-label="${label}"]`)!.click();
          await new Promise((resolve) => setTimeout(resolve, 1600));
          goes = false;
          return `${label.includes('whole') ? 'out' : 'in'}: ${frames.join(' ')}`;
        }, label));
      }
      say(`scale ${deviceScaleFactor} ${name}`, told.join(' | '));
      await style.evaluate((it) => (it as Element).remove());
    }
    await context.close();
  }
});

async function picture(page: Page, name: string): Promise<void> {
  const data = (await page.screenshot({ type: 'jpeg', quality: 55 })).toString('base64');
  const parts = data.match(/.{1,3000}/g)!;
  parts.forEach((part, index) => console.log(`PIC ${name} ${index + 1} ${parts.length} ${part}`));
}

for (const [view, width, height] of [['closed', 317, 556], ['open', 1119, 787], ['upright', 787, 1022]] as const) {
  test(`how it looks ${view}`, async ({ browser }) => {
    const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 1, isMobile: true, hasTouch: true, reducedMotion: 'reduce', ignoreHTTPSErrors: true });
    const { page } = await pretend(context, VILLAGE);
    const front = page.getByRole('button', { name: 'What gives points', exact: true });
    await picture(page, `${view}-turn`);
    say(`${view} turn`, await facts(page));
    await front.dispatchEvent('click');
    await page.waitForTimeout(500);
    await picture(page, `${view}-out`);
    await front.dispatchEvent('click');
    await page.getByRole('button', { name: 'Back one move' }).dispatchEvent('click');
    await page.waitForTimeout(500);
    await picture(page, `${view}-past`);
    await context.close();
    for (const [name, game] of [['first', { ...VILLAGE, moves: [VILLAGE.moves[0]] }], ['over', { ...VILLAGE, ended: { how: 'resigned', winner: 2 } }], ['waiting', { ...VILLAGE, moves: VILLAGE.moves.slice(0, -1) }]] as const) {
      const other = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 1, isMobile: true, hasTouch: true, reducedMotion: 'reduce', ignoreHTTPSErrors: true });
      const table = await pretend(other, game);
      await picture(table.page, `${view}-${name}`);
      say(`${view} ${name}`, await facts(table.page));
      await other.close();
    }
  });
}
