import type { BrowserContext, Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import { connect, post, signIn } from '../tools/friends.mjs';

const OPEN = { width: 951, height: 669 }; // An iPhone Duo.
const CLOSED = { width: 466, height: 678 };
/**
 * The ways to hold it open, where its fold is then, and what its keyboard takes with Apple's bar above it, measured on a real one.
 * Upright, the keyboard gets larger when you fold the phone halfway. iOS can keep the strip with the clock, 84 or 82 pixels, to
 * itself. The last two are that real one, with Safari set to 85%.
 */
const POSES = [
  { size: OPEN, fold: 475.5, keyboards: [346] },
  { size: { width: 867, height: 669 }, fold: 475.5, keyboards: [346] },
  { size: { width: 669, height: 951 }, fold: 475.5, keyboards: [434, 564] },
  { size: { width: 669, height: 869 }, fold: 393.5, keyboards: [434, 564] },
  { size: { width: 1119, height: 787 }, fold: 559.5, keyboards: [407] },
  { size: { width: 787, height: 1022 }, fold: 462.6, keyboards: [510, 663] },
];
test.use({ viewport: OPEN });

/** Opened from the Home Screen, on something with a screen of this size. */
const holds = (page: Page, screen: { width: number; height: number }): Promise<unknown> =>
  page.addInitScript((size) => {
    Object.defineProperty(navigator, 'standalone', { configurable: true, value: true });
    for (const side of ['width', 'height'] as const) Object.defineProperty(screen, side, { configurable: true, value: size[side] });
  }, screen);

const asksForTwoPages = (page: Page): Promise<unknown> => page.addInitScript(() => localStorage.setItem('settings', '{"pages":true}'));

/** Signs Anna in, and gives her a table of every game, with as many friends as it has room for. She has answered a long message at each. */
const tablesFor = async (context: BrowserContext): Promise<readonly string[]> => {
  const { id, cookie } = await post('', { group: 'Friday games', name: 'Anna' });
  const anna = connect(id, cookie);
  const { invite } = await anna.next('welcome');
  for (const name of ['Bo', 'Carin', 'Christoffer']) await post(`/${id}/join`, { code: invite, name });
  await signIn(context, cookie);
  const tables: string[] = [];
  for (const kind of ['chess', 'climb', 'rails', 'village']) {
    anna.send({ type: 'new-game', kind, against: kind === 'chess' ? [2] : [2, 3, 4] });
    const { channel } = await anna.next('channel');
    anna.send({ type: 'say', channel: channel.id, nonce: crypto.randomUUID(), text: 'Nobody can stop me this time. '.repeat(5) });
    anna.send({ type: 'say', channel: channel.id, nonce: crypto.randomUUID(), text: 'Or so I thought', replyTo: (await anna.next('said')).message.id });
    tables.push(`/g/${id}/${channel.id}`);
  }
  return tables;
};

test.beforeEach(async ({ page }) => {
  await holds(page, CLOSED); // A Duo tells this one also when it is open.
  await page.goto('/');
});

/** Lets the phone say something about its screen that isn't so. Real ones have said all that follows here. */
const says = (page: Page, seen: { height: number; offsetTop?: number }, clientHeight: number = OPEN.height): Promise<void> =>
  page.evaluate(([seen, clientHeight]) => {
    for (const [name, value] of Object.entries(seen)) Object.defineProperty(visualViewport, name, { configurable: true, value });
    Object.defineProperty(document.documentElement, 'clientHeight', { configurable: true, value: clientHeight });
    visualViewport!.dispatchEvent(new Event('resize'));
  }, [seen, clientHeight] as const);

const takes = (page: Page, y: number, height: number, width: number = OPEN.width): Promise<void> =>
  expect.poll(() => page.locator('#root').boundingBox()).toEqual({ x: 0, y, width, height });

test('the app fills a phone that was just opened', async ({ page }) => {
  for (const height of [0, -33554432, 273]) {
    await says(page, { height });
    await takes(page, 0, 669);
  }
});

test('the app stays clear of the keyboard, and only of that', async ({ page }) => {
  const field = page.getByLabel('Your name');
  await field.focus();
  await says(page, { height: 374, offsetTop: 200 });
  await takes(page, 200, 374);
  await field.blur(); // The phone doesn't say that the keyboard has gone.
  await takes(page, 0, 669);
  await says(page, { height: 618, offsetTop: 47 }); // Or it keeps a strip below the page covered.
  await takes(page, 47, 618);
});

test('the app asks for a strip that is missing above it, but not forever', async ({ page }) => {
  await page.clock.install();
  await page.reload();
  const asked: string[] = [];
  await page.exposeFunction('hear', (content: string) => asked.push(content));
  const usual = await page.evaluate(() => {
    const viewport = document.querySelector<HTMLMetaElement>('meta[name=viewport]')!;
    new MutationObserver(() => (window as unknown as { hear(content: string): void }).hear(viewport.content)).observe(viewport, { attributes: true });
    return viewport.content;
  });
  for (const size of [CLOSED, { width: 678, height: 466 }, ...POSES.map(({ size }) => size), OPEN]) {
    await page.setViewportSize(size);
    await says(page, { height: size.height }, size.height);
    await page.clock.runFor(10_000);
  }
  expect(asked).toEqual([]);
  const other = usual.replace('viewport-fit=cover', 'viewport-fit=auto');
  for (const edge of ['0px', '34px']) { // This phone hears it but doesn't help, and then it doesn't even hear it.
    await page.evaluate((edge) => (document.querySelector<HTMLElement>('#screen')!.style.paddingBottom = edge), edge);
    await says(page, { height: 587 }, 587);
    await page.clock.runFor(3000);
    expect(asked.length).toBeLessThan(10); // It can take a while before iOS is done.
    await page.clock.runFor(60_000);
    expect(asked.splice(0)).toEqual(Array(5).fill([other, usual]).flat());
    await page.setViewportSize(CLOSED);
    await says(page, { height: CLOSED.height }, CLOSED.height);
    await page.setViewportSize(OPEN);
  }
});

for (const [name, phone, upright, turned, strip] of [
  ['an open Duo', CLOSED, { width: 669, height: 869 }, OPEN, 82],
  ['a Duo with the clock beside the page', CLOSED, { width: 669, height: 869 }, { width: 867, height: 669 }, 82],
  ['an ordinary iPhone', { width: 393, height: 852 }, { width: 393, height: 793 }, { width: 852, height: 393 }, 59],
] as const) {
  test(`the app gets that strip back from ${name}, which keeps quiet about it and is slow to listen`, async ({ page }) => {
    await holds(page, phone);
    await page.reload();
    await page.exposeFunction('giveBack', () => page.setViewportSize(turned));
    await page.setViewportSize(upright);
    await page.evaluate(() => {
      const [viewport, edges] = [document.querySelector<HTMLMetaElement>('meta[name=viewport]')!, document.querySelector<HTMLElement>('#screen')!];
      edges.style.paddingBottom = '34px';
      const listen = (): void => {
        const clear = edges.style.paddingBottom === '0px';
        if (viewport.content.includes('viewport-fit=auto')) edges.style.paddingBottom = '0px';
        else if (clear) (window as unknown as { giveBack(): void }).giveBack();
      };
      setTimeout(() => setInterval(listen, 300), 2000); // Not while you turn it.
    });
    await page.setViewportSize({ width: turned.width, height: turned.height - strip });
    await expect.poll(() => page.evaluate(() => innerHeight)).toBe(turned.height);
  });
}

/** Turns, opens or closes the phone. Since iOS 27.3 a keyboard makes the page lower, but not the window of the app. */
const turnTo = async (page: Page, { width, height }: { width: number; height: number }, keyboard = 0): Promise<void> => {
  await page.setViewportSize({ width, height: height - keyboard });
  const turned = ([width, height, left]: readonly [number, number, number]): boolean => {
    if (innerWidth !== width || innerHeight !== left) return false;
    for (const [name, value] of Object.entries({ outerWidth: width, outerHeight: height })) Object.defineProperty(window, name, { configurable: true, value });
    return dispatchEvent(new Event('resize'));
  };
  await expect.poll(() => page.evaluate(turned, [width, height, height - keyboard] as const)).toBe(true);
};

test('an open phone stays a book while you write', async ({ page }) => {
  await page.clock.install();
  await asksForTwoPages(page);
  await page.reload();
  const html = page.locator('html');
  await page.getByLabel('Your name').focus();
  for (const { size, keyboards: [keyboard, larger = keyboard] } of POSES) {
    const pages = size.width > size.height ? 'beside' : 'stacked';
    for (const covered of [keyboard, larger, 0] as number[]) {
      await turnTo(page, { width: 678, height: 466 }, 100); // iOS also does this for a moment when you leave the app, to take its picture.
      await expect(html).not.toHaveAttribute('data-pages');
      await turnTo(page, size, covered);
      await expect(html).toHaveAttribute('data-pages', pages);
      await page.clock.runFor(2000);
    }
  }
  await turnTo(page, { width: 867, height: 585 });
  await page.clock.runFor(2000);
  await turnTo(page, { width: 867, height: 239 }); // In a browser inside another app, the window gets lower as well.
  await expect(html).toHaveAttribute('data-pages', 'beside');
});

/** What is not on the page where it belongs, and what you press that lies on the fold. */
const misplaced = (page: Page, fold: number): Promise<string[]> =>
  page.evaluate((fold) => {
    const beside = innerWidth > innerHeight;
    const span = (it: Element): [number, number] => {
      const [{ left, top, right, bottom }, pane] = [it.getBoundingClientRect(), it.closest('.map')?.getBoundingClientRect()]; // A map can be larger than what you see of it.
      return beside ? [Math.max(left, pane?.left ?? left), Math.min(right, pane?.right ?? right)] : [Math.max(top, pane?.top ?? top), Math.min(bottom, pane?.bottom ?? bottom)];
    };
    const isFirst = (it: Element): boolean => span(it)[1] < fold + 1;
    const isSecond = (it: Element): boolean => span(it)[0] > fold - 1;
    const wrong: string[] = [];
    const [game, chat, dialog, board] = ['.game', '.talk', 'dialog', '.game .board'].map((one) => document.querySelector(one));
    if (game && !(beside ? isFirst : isSecond)(game)) wrong.push('the game');
    if (chat && !(beside || !game ? isSecond : isFirst)(chat)) wrong.push('the chat');
    if (dialog && !isSecond(dialog)) wrong.push('the dialog');
    if (board && board.clientWidth < 475) wrong.push(`a board of ${board.clientWidth}`);
    for (const it of document.querySelectorAll('button, a, input, textarea, [tabindex="0"]')) {
      if (it.checkVisibility() && !isFirst(it) && !isSecond(it)) wrong.push(it.getAttribute('aria-label') ?? it.textContent ?? '');
    }
    return wrong;
  }, fold);

/** What is wrong while you write. Nothing should be under the keyboard, and on an open phone the field is beside a larger board. */
const cramped = (page: Page): Promise<string[]> =>
  page.evaluate(() => {
    const [board, field] = ['.game :is(.board, .mountain, .map)', 'textarea'].map((one) => document.querySelector(one)!.getBoundingClientRect());
    const open = innerWidth > 640;
    const wrong: string[] = [];
    if (Math.max(board.bottom, field.bottom) > innerHeight) wrong.push('under the keyboard');
    if (open && field.left < board.right) wrong.push('the field under the board');
    if (board.width < (open ? 240 : 200)) wrong.push(`a board of ${board.width}`);
    return wrong;
  });

test('an open phone is a book, and keeps your place in it', async ({ page, context }) => {
  const tables = await tablesFor(context);
  await asksForTwoPages(page);
  for (const table of tables) {
    await page.setViewportSize(CLOSED);
    await page.goto(table);
    const message = page.getByPlaceholder('Say something');
    await message.fill('Half a thought');
    await message.blur();
    for (const { size, fold } of POSES) {
      await page.setViewportSize(size);
      await expect.poll(() => misplaced(page, fold)).toEqual([]);
    }
    await page.getByRole('button', { name: 'More', exact: true }).tap();
    await page.getByRole('menuitem', { name: 'How to play' }).tap();
    for (const { size, fold } of POSES) {
      await page.setViewportSize(size);
      await expect.poll(() => misplaced(page, fold)).toEqual([]);
    }
    await page.setViewportSize(CLOSED);
    await page.getByRole('button', { name: 'Close' }).tap();
    await expect(message).toHaveValue('Half a thought');
    await message.tap();
    for (const { size, fold } of POSES) {
      await page.setViewportSize(size); // The keyboard can go while the field is still in use, or be a real one.
      await expect.poll(() => misplaced(page, fold)).toEqual([]);
    }
  }

  await page.goto(tables[0]!.replace(/\/\d+$/, ''));
  for (const { size, fold } of POSES.filter(({ size }) => size.width > size.height)) {
    await page.setViewportSize(size);
    await expect.poll(() => misplaced(page, fold)).toEqual([]); // The list and a chat.
  }
});

test('what you opened is still there when you fold the phone', async ({ page, context }) => {
  const [table = ''] = await tablesFor(context);
  for (const [path, opens] of [[table.replace(/\d+$/, '1'), 'New table'], [table, 'You and this device']] as const) {
    await page.goto(path);
    await page.getByRole('button', { name: opens }).tap();
    for (const size of [CLOSED, OPEN]) {
      await page.setViewportSize(size);
      await takes(page, 0, size.height, size.width);
      await expect(page.locator('.home')).toHaveCount(size === OPEN && opens === 'New table' ? 1 : 0); // Where you opened it.
      await expect(page.getByRole('dialog', { name: opens })).toBeVisible();
    }
  }
});

test('a chat without a board keeps its width while you write', async ({ page, context }) => {
  const [table] = await tablesFor(context);
  await page.setViewportSize({ width: 401, height: 590 }); // A closed Duo, with Safari set to 115%.
  await page.goto(table!.replace(/\d+$/, '1'));
  await page.getByPlaceholder('Message general').fill('Is anyone here?');
  await page.getByRole('button', { name: 'Send' }).tap();
  const width = async () => (await page.getByRole('log').boundingBox())?.width;
  const before = await width();
  expect(before).toBeGreaterThan(300);
  await page.getByPlaceholder('Message general').tap();
  await page.setViewportSize({ width: 401, height: 271 }); // The keyboard.
  await expect.poll(() => page.evaluate(() => innerHeight)).toBe(271);
  expect(await width()).toBe(before);
});

/** What is wrong at the table of a phone that lies down: beside the board there is room for the chat when it is closed, and under it when it is open. */
const squeezed = (page: Page): Promise<string[]> =>
  page.evaluate(() => {
    const [game, board, chat] = ['.game', '.game :is(.board, .mountain, .map)', '.scroller'].map((one) => document.querySelector(one)!) as [Element, Element, Element];
    const { left, top, width, height } = chat.getBoundingClientRect();
    const { right, bottom } = board.getBoundingClientRect();
    const open = innerWidth > 900;
    const wrong: string[] = [];
    if (open ? top < bottom : left < right) wrong.push(`the chat ${open ? 'beside' : 'under'} the board`);
    if (!open && (width < 200 || height < 200)) wrong.push(`a chat of ${width} by ${height}`);
    if (open && game.scrollHeight > game.clientHeight + 1) wrong.push('the end of the game'); // On a closed phone it may scroll, for trips with long names.
    if (chat.scrollWidth > chat.clientWidth) wrong.push('messages wider than the chat');
    for (const it of document.querySelectorAll('.offer strong')) if (it.clientHeight > 45) wrong.push(`${it.textContent} on more than two lines`);
    return wrong;
  });

test('a phone that lies down shows the board, all you need to play, and what was said', async ({ page, context }) => {
  for (const table of await tablesFor(context)) {
    await page.goto(table);
    const [last, hint] = [page.getByText('Or so I thought'), page.getByRole('button', { name: 'No thanks' })];
    await expect(last).toBeVisible();
    await page.locator('.stage').evaluate((it) => (it.style.paddingRight = '84px')); // Beside the clock. Only a real phone says so itself.
    for (const size of [{ width: 678, height: 466 }, { width: 798, height: 542 }]) {
      await page.setViewportSize(size); // The second is that real one again, and so are the next, with and without the strip above the page.
      await expect.poll(() => squeezed(page)).toEqual([]);
    }
    for (const height of [705, 787]) {
      await page.setViewportSize({ width: 1119, height });
      await expect(async () => {
        if (await hint.count()) await hint.first().tap();
        expect(await squeezed(page)).toEqual([]);
        await expect(last).toBeInViewport({ ratio: 1, timeout: 200 });
      }).toPass({ timeout: 10_000 });
    }
    await expect(page.getByRole('button', { name: 'New table' })).toBeVisible(); // The list is there too.
  }
});

/** The words under a board that are broken in two, or lie over something else. */
const brokenWords = (page: Page): Promise<string[]> =>
  page.locator('.status').evaluate((line) => {
    const [words, { top, bottom }] = [line.querySelector('p')!.firstChild!, line.getBoundingClientRect()];
    return [...words.textContent!.matchAll(/\S+/g)].flatMap(({ 0: word, index }) => {
      const range = document.createRange();
      range.setStart(words, index);
      range.setEnd(words, index + word.length);
      const it = range.getBoundingClientRect();
      return range.getClientRects().length > 1 || it.top < top || it.bottom > bottom ? [word] : [];
    });
  });

/** The beginning of a game of Tågluff, up to where the first player takes one more card. */
const TRAVELLED = { moves: ['kept 2/33 8', '25/2 1', 'kept 2', 'red 0/white', 'blue 3/red', 'pile/yellow'], start: 'red green white blue black/black green engine green:33 8 19/' };

/** Lays these games on the tables, as if they had been played. */
const lay = (page: Page, tables: ReadonlyMap<number, object>): Promise<void> =>
  page.routeWebSocket(/live/, (phone) => {
    phone.connectToServer().onMessage((data) => {
      if (!String(data).includes('"type":"welcome"')) return phone.send(data);
      const event = JSON.parse(String(data));
      for (const { id, game } of event.channels) if (tables.has(id)) Object.assign(game, tables.get(id));
      phone.send(JSON.stringify(event));
    });
  });

test('the words under a board have room, and nothing jumps when you look back', async ({ page, context }) => {
  const { id, cookie } = await post('', { group: 'Friday games', name: 'Anna' });
  const anna = connect(id, cookie);
  const { invite } = await anna.next('welcome');
  await post(`/${id}/join`, { code: invite, name: 'Bo' });
  await signIn(context, cookie);
  const tables = new Map<number, object>();
  for (const [kind, played] of Object.entries({
    chess: { moves: ['e4', 'e5', 'Nf3', 'Nc6'] },
    climb: { moves: ['2 7/1251', 'anchored', '10 10/6464', 'anchored'] },
    rails: TRAVELLED,
  })) {
    anna.send({ type: 'new-game', kind, against: [2] });
    tables.set((await anna.next('channel')).channel.id, { players: [1, 2], ended: { how: 'resigned', winner: 2 }, ...played });
  }
  await lay(page, tables);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.addInitScript(() => ['known:chess', 'known:climb', 'known:rails', 'told-no'].forEach((hint) => localStorage.setItem(hint, 'yes')));
  const back = page.getByRole('button', { name: 'Back one move' });
  const places = async (): Promise<[number, number]> => [(await back.boundingBox())!.y, (await page.locator('.game :is(.board, .mountain, .map)').boundingBox())!.x];
  // The closed phone with Safari set to 115%, beside the clock, and the same phone on its side.
  for (const size of [{ width: 317, height: 590 }, { width: 590, height: 401 }]) {
    await page.setViewportSize(size);
    for (const table of tables.keys()) {
      await page.goto(`/g/${id}/${table}`);
      await expect(page.locator('.status')).toContainText('Bo won');
      await back.scrollIntoViewIfNeeded();
      const [arrow, board] = await places();
      for (let move = 0; move < 4; move++) {
        expect(await brokenWords(page)).toEqual([]);
        await back.tap();
        const [arrowNow, boardNow] = await places();
        expect(Math.abs(arrowNow - arrow)).toBeLessThan(2);
        expect(Math.abs(boardNow - board)).toBeLessThan(2);
      }
    }
  }
});

test('you see your own cards in Tågluff, also beside a clock and on a phone that lies down', async ({ page, context }) => {
  const { id, cookie } = await post('', { group: 'Friday games', name: 'Anna' });
  const anna = connect(id, cookie);
  const { invite } = await anna.next('welcome');
  await post(`/${id}/join`, { code: invite, name: 'Bo' });
  await signIn(context, cookie);
  anna.send({ type: 'new-game', kind: 'rails', against: [2] });
  const table = (await anna.next('channel')).channel.id;
  await lay(page, new Map([[table, { ...TRAVELLED, players: [1, 2], time: { each: 600_000, back: 5_000 }, since: Date.now(), used: {} }]]));
  await page.addInitScript(() => ['known:rails', 'told-no'].forEach((hint) => localStorage.setItem(hint, 'yes')));
  // Below the closed phone at 115% there are 34 more for the bar you swipe up.
  await page.setViewportSize({ width: 317, height: 556 });
  await page.goto(`/g/${id}/${table}`);
  const hand = page.getByRole('list', { name: 'Your hand' });
  await expect(page.locator('.status')).toContainText('Take one more card');
  await expect(hand).toBeInViewport({ ratio: 0.8 });
  await page.setViewportSize({ width: 590, height: 401 });
  await page.locator('.game').evaluate((game) => game.scrollTo(0, 1000));
  await expect(hand).toBeInViewport({ ratio: 0.8 });
});

test('you can pull the line between a board and its chat, and every game keeps it where you left it', async ({ page, context }) => {
  const [line, last] = [page.getByRole('slider', { name: 'Size of the chat' }), page.getByText('Or so I thought')];
  const height = (): Promise<number> => page.locator('.scroller').evaluate((it) => it.offsetHeight);
  const pull = async (by: number): Promise<void> => {
    const { x, y, width } = (await line.boundingBox())!;
    const [middle, top] = [x + width / 2, y + 10];
    await page.mouse.move(middle, top);
    await page.mouse.down();
    await page.mouse.move(middle, top + by, { steps: 4 });
    await page.mouse.up();
  };
  await page.addInitScript(() => ['known:chess', 'known:climb', 'known:rails', 'known:village', 'told-no'].forEach((hint) => localStorage.setItem(hint, 'yes')));
  const left: [table: string, size: typeof OPEN, height: number][] = [];
  for (const table of await tablesFor(context)) {
    await page.goto(table);
    await expect(last).toBeVisible();
    for (const size of [CLOSED, { width: 787, height: 1022 }, { width: 1119, height: 787 }]) {
      await page.setViewportSize(size);
      await takes(page, 0, size.height, size.width); // In Safari the app can be late with that.
      await expect(page.locator('.home')).toHaveCount(size.width < 1100 ? 0 : 1);
      await expect(page.locator('.table')).not.toHaveAttribute('style', /pulled: \d/); // This way of holding it has a line of its own.
      const usual = await height();
      await pull(-80);
      expect(Math.abs((await height()) - usual - 80)).toBeLessThan(3);
      await pull(900);
      await expect(last).toBeInViewport({ ratio: 1 });
      expect(await page.locator('.game').evaluate((it) => it.scrollHeight - it.clientHeight)).toBeLessThan(2);
      await pull(-50);
      left.push([table, size, await height()]);
    }
    await page.setViewportSize({ width: 678, height: 466 });
    await expect(line).toBeHidden(); // The chat is beside the board.
  }
  for (const [table, size, was] of left) {
    if (!page.url().endsWith(table)) await page.goto(table);
    await page.setViewportSize(size);
    await expect.poll(height).toBe(was);
  }
});

for (const pages of [false, true]) {
  test(`the board stays large while you write, with ${pages ? 'two pages' : 'the list beside it'}`, async ({ page, context }) => {
    const tables = await tablesFor(context);
    if (pages) await asksForTwoPages(page);
    for (const table of tables) {
      await turnTo(page, CLOSED);
      await page.goto(table);
      const message = page.getByPlaceholder('Say something');
      await message.tap();
      for (const { size, keyboards } of [...POSES, { size: CLOSED, keyboards: [340] }]) {
        for (const keyboard of keyboards) {
          await turnTo(page, size, keyboard);
          await expect.poll(() => cramped(page)).toEqual([]);
        }
      }
      await message.blur();
      await turnTo(page, CLOSED);
      await expect.poll(() => cramped(page)).toEqual([]);
    }
  });
}

test('only an iPhone Duo offers two pages, and only who asks for them gets them', async ({ page, context }) => {
  const [table = ''] = await tablesFor(context);
  const [html, message] = [page.locator('html'), page.getByPlaceholder('Say something')];
  const settings = page.getByRole('button', { name: 'You and this device' });
  await page.goto(table);
  await expect(message).toBeVisible();
  await expect(html).not.toHaveAttribute('data-pages');
  await settings.tap();
  const flip = page.getByRole('switch', { name: 'Two pages' });
  const atOnce = (it: HTMLElement): string | undefined => {
    it.click();
    return document.documentElement.dataset.pages;
  };
  expect(await flip.evaluate(atOnce)).toBe('beside');
  await page.reload();
  await expect(message).toBeVisible();
  await expect(html).toHaveAttribute('data-pages', 'beside');
  await page.getByRole('button', { name: 'Back', exact: true }).tap();
  await settings.tap();
  await flip.tap();
  await expect(html).not.toHaveAttribute('data-pages');

  for (const [screen, size, offered] of [
    [{ width: 393, height: 852 }, { width: 393, height: 793 }, 0],
    [{ width: 744, height: 1133 }, { width: 1133, height: 744 }, 0], // An iPad.
    [{ width: 414, height: 896 }, { width: 867, height: 585 }, 1], // A browser inside another app tells the screen of another phone.
  ] as const) {
    await holds(page, screen);
    await page.setViewportSize(size);
    await page.goto(table.replace(/\/\d+$/, ''));
    await settings.tap();
    await expect(page.getByRole('switch', { name: 'Sound' })).toBeVisible();
    await expect(flip).toHaveCount(offered);
    if (!offered) await expect(html).not.toHaveAttribute('data-pages');
  }
});
