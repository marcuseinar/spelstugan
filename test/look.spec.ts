// @ts-nocheck
// For a moment only: what the table of Bygden looks like in Safari's engine. This is taken out again.
import { readFileSync } from 'node:fs';
import { devices, expect, test } from '@playwright/test';
import { connect, post, signIn } from '../tools/friends.mjs';

test.skip(({ browserName }) => browserName !== 'webkit' && !process.env.LOOK, 'Only Safari');
test.describe.configure({ retries: 0, timeout: 170_000 });
const GAMES = JSON.parse(readFileSync(new URL('./look.json', import.meta.url), 'utf8'));
const DUO = `Object.defineProperty(navigator, 'standalone', { configurable: true, value: true }); for (const [side, value] of [['width', 466], ['height', 678]]) Object.defineProperty(screen, side, { configurable: true, value });`;
const PAGES = DUO + `localStorage.setItem('settings', '{"pages":true}');`;
// Without what the phone keeps for its clock, which this browser can't pretend.
const groups = [
  { stage: DUO, views: { real: [317, 556], real100: [377, 644], closed: [458, 776], open: [1119, 787], open100: [867, 648], open115: [743, 561], upright: [787, 919], upright115: [582, 639], lying: [798, 521], lying115: [590, 367] } },
  { stage: PAGES, views: { stacked: [787, 919] } },
  { stage: '', views: { iphone: [393, 763], tiny: [320, 568], phonelying: [734, 372], ipad: [820, 1180] } },
  { stage: '', touch: false, views: { laptop: [1440, 900] } },
];
const look = () => {
  const found = [];
  const table = document.querySelector('.tabletop'); const T = table.getBoundingClientRect();
  const box = (one) => one.getBoundingClientRect();
  const seen = (one) => { const { width, height } = box(one); return width > 0 && height > 0 && getComputedStyle(one).visibility !== 'hidden'; };
  const name = (one) => one.matches('.menu-place') ? 'menu' : (one.getAttribute('aria-label') ?? one.textContent.trim()).slice(0, 26);
  const cross = (a, b) => Math.min(Math.min(a.right, b.right) - Math.max(a.left, b.left), Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top));
  const drawer = table.querySelector('.pull'); const isOut = drawer.classList.contains('out'); const D = box(drawer);
  const under = (one, r) => isOut && !drawer.contains(one) && cross(r, D) > 2; // The drawer lies over it for now.
  const buttons = [...table.querySelectorAll('button')].filter((one) => !one.closest('dialog') && seen(one) && !under(one, box(one)));
  for (const one of buttons) {
    const r = box(one);
    if (r.left < T.left - 1 || r.right > T.right + 1 || r.top < T.top - 1 || r.bottom > T.bottom + 1) found.push(`${name(one)} sticks out`);
    const least = one.matches('.plays .tile') ? 33 : one.matches('.tile, .your-card, .icon-button[aria-label=More]') ? 25 : one.matches('.front') ? 36 : 37.5;
    if (Math.min(r.width, r.height) < least) found.push(`${name(one)} is only ${Math.round(r.width)}x${Math.round(r.height)}`);
    const hit = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
    if (!one.disabled && !(hit && (one.contains(hit) || hit.contains(one)))) found.push(`${name(one)} is under ${hit?.closest('[class]')?.className?.baseVal ?? hit?.closest('[class]')?.className}`);
  }
  buttons.forEach((one, index) => buttons.slice(index + 1).forEach((other) => { const over = cross(box(one), box(other)); if (over > (one.matches('.front') ? 4 : 3) && !(one.matches('.tile') && other.matches('.tile'))) found.push(`${name(one)} on ${name(other)} by ${Math.round(over)}`); }));
  const lines = (root) => { const all = []; const walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT); while (walk.nextNode()) { const node = walk.currentNode; if (!node.data.trim() || !seen(node.parentElement) || node.parentElement.closest('.visually-hidden')) continue; const range = document.createRange(); range.selectNodeContents(node); for (const r of range.getClientRects()) all.push([node.data.trim().slice(0, 22), r, node.parentElement]); } return all; };
  const texts = [...table.children].filter((one) => !one.matches('dialog, .pointing')).flatMap(lines).filter(([, r, parent]) => !under(parent, r) && (isOut || !parent.closest('.inside')));
  const inside = table.querySelector('.inside'); const scrolls = inside.scrollHeight > inside.clientHeight + 1;
  if (isOut && scrolls) found.push('the drawer scrolls');
  for (const [text, r, parent] of texts) {
    if (scrolls && parent.closest('.inside')) continue;
    if (r.left < T.left + 1 || r.right > T.right - 1 || r.top < T.top || r.bottom > T.bottom + 1) found.push(`“${text}” is cut off`);
    for (const one of buttons) if (!one.contains(parent) && cross(r, box(one)) > 3) found.push(`“${text}” under ${name(one)}`);
  }
  texts.forEach(([text, r, parent], index) => texts.slice(index + 1).forEach(([other, q, at]) => { if (parent !== at && cross(r, q) > 3 && !(parent.closest('.friend') && parent.closest('.friend') === at.closest('.friend')) && !(scrolls && parent.closest('.inside'))) found.push(`“${text}” on “${other}”`); }));
  for (const friend of table.querySelectorAll('.friend')) { const f = box(friend); for (const part of friend.children) { const r = box(part); if (r.left < f.left - 0.5 || r.right > f.right + 0.5 || r.top < f.top - 0.5 || r.bottom > f.bottom + 0.5) found.push(`${part.tagName === 'B' ? 'points' : part.tagName === 'I' ? 'houses' : 'face'} leave their column by ${Math.round(Math.max(f.left - r.left, r.right - f.right, f.top - r.top, r.bottom - f.bottom))}`); } const all = [...friend.children]; all.forEach((one, index) => all.slice(index + 1).forEach((other) => { if (cross(box(one), box(other)) > 1) found.push('a column is too full'); })); }
  const rows = [...table.querySelectorAll('.status > p')].filter(seen).map((p) => new Set(lines(p).filter(([, r]) => r.height < 40).map(([, r]) => Math.round((r.top + r.bottom) / 16))).size);
  if (rows[0] > 2) found.push(`${rows[0]} lines of words`);
  return [...new Set(found)];
};
const button = (page, name) => page.getByRole('button', { name, exact: true });
/** What to do in a state before looking. */
const click = (one) => one.dispatchEvent('click');
const can = async (page, times) => { for (let n = 0; n < times; n += 1) await click(page.locator('.can').first()); };
const drawer = (page) => click(button(page, 'What gives points'));
const past = (page) => click(button(page, 'Back one move'));
const acts = {
  middle: null, 'middle one': (page) => can(page, 1), 'middle three': (page) => can(page, 3), 'middle card': (page) => click(page.locator('.your-card')), 'middle out': drawer, 'middle past': past,
  'middle tile': async (page) => { await can(page, 1); await click(page.locator('.tile').first()); },
  six: null, 'six one': (page) => can(page, 1), 'six three': (page) => can(page, 3), 'six five': (page) => can(page, 5), 'six out': drawer, sixWaiting: null, 'sixWaiting past': past,
  'six full': async (page) => { await page.evaluate(() => { const card = document.querySelector('.your-card'); const done = document.createElement('button'); done.className = 'done your-move'; done.textContent = 'New card'; card.replaceWith(done); document.querySelector('.status p').textContent = 'There is no room left in the flowers.'; }); },
  'six many': async (page) => { await page.evaluate(() => { document.querySelectorAll('.friend b').forEach((b, n) => { b.textContent = 104 + n; }); document.querySelectorAll('.friend i').forEach((i) => { i.lastChild.data = '38'; }); }); },
  'four many': async (page) => { await page.evaluate(() => { document.querySelectorAll('.friend b').forEach((b, n) => { b.textContent = 104 + n; }); document.querySelectorAll('.friend i').forEach((i) => { i.lastChild.data = '38'; }); }); },
  start: null, 'start in': drawer, second: null, waiting: null, over: null, 'over in': drawer, 'over past': past, four: null, 'four out': drawer, fourWaiting: null, fourOver: null, 'fourOver in': drawer, two: null, 'two out': drawer, twoWaiting: null, twoOver: null, twoClock: null, 'twoClock out': drawer, threeDays: null, lateDays: null, 'lateDays past': past, fourClock: null, 'fourClock one': (page) => can(page, 1), lateClock: null,
  watchMiddle: null, 'watchMiddle past': past, watchWaiting: null, watchOver: null, 'watchOver in': drawer, 'watchOver past': past, watchLateDays: null, watchTwoClock: null,
};

const shape = () => {
  const table = document.querySelector('.tabletop'); const T = table.getBoundingClientRect();
  const all = [...table.querySelectorAll('.pointing, .country, .look, .status > *, .status > p > *, .answer *, .steps > *, .drawer, .pull, .front, .front .friend, .front .friend > *, .inside, .inside p, .inside strong, .inside .friends, .inside [role=cell], .clocks, .clocks li, .clocks li > *, .time-up, .time-up > *, .undo, .dock, .dock > *, .dock svg')].filter((it) => !it.closest('dialog'));
  const count = {};
  return { table: [Math.round(T.width), Math.round(T.height)], parts: Object.fromEntries(all.map((it) => { const { left, top, width, height } = it.getBoundingClientRect(); const name = `${it.tagName.toLowerCase()}.${(it.getAttribute('class') ?? '').split(' ')[0]}<${(it.parentElement.getAttribute('class') ?? '').split(' ')[0]}`; count[name] = (count[name] ?? 0) + 1; return [`${name}#${count[name]}`, [left - T.left, top - T.top, width, height].map((one) => Math.round(one))]; })) };
};

const sitAt = async (browser, game, { width, height, stage, touch = true, scale = 1 }) => {
  const { id, cookie } = await post('', { group: 'Friday games', name: 'Anna' });
  const anna = connect(id, cookie);
  const { invite } = await anna.next('welcome');
  for (const name of ['Bo', 'Carin', 'David']) await post(`/${id}/join`, { code: invite, name });
  anna.send({ type: 'new-game', kind: 'village', against: [2, 3, 4] });
  const { channel } = await anna.next('channel');
  anna.send({ type: 'say', channel: channel.id, nonce: crypto.randomUUID(), text: 'Who took my place by the lake?' });
  await anna.next('said');
  const context = await browser.newContext({ viewport: { width, height }, hasTouch: touch, isMobile: touch, deviceScaleFactor: scale, reducedMotion: 'reduce', ignoreHTTPSErrors: true, locale: 'en-GB' });
  await signIn(context, cookie);
  const page = await context.newPage();
  if (stage) await page.addInitScript(stage);
  const { ago, ...table } = game;
  await page.routeWebSocket(/live/, (app) => {
    app.connectToServer().onMessage((data) => {
      if (data === 'pong') return app.send(data);
      const event = JSON.parse(data);
      if (event.type === 'welcome') event.channels.find((one) => one.id === channel.id).game = ago === undefined ? table : { ...table, since: Date.now() - ago };
      app.send(JSON.stringify(event));
    });
  });
  await page.goto(`/g/${id}/${channel.id}`);
  await page.locator('.game .map').waitFor();
  await page.evaluate(() => document.fonts.ready);
  return page;
};

const PARTS = 6;
for (let part = 0; part < PARTS; part++) {
  test(`every part of the table ${part + 1}`, async ({ browser }) => {
    const jobs = groups.flatMap((group) => Object.keys(acts).map((act) => ({ ...group, act }))).filter((_, index) => index % PARTS === part);
    let looks = 0;
    for (const { stage, touch, views, act } of jobs) {
      const all = Object.entries(views);
      const page = await sitAt(browser, GAMES[act.split(' ')[0]], { width: all[0][1][0], height: all[0][1][1], stage, touch });
      await acts[act]?.(page);
      for (const [view, [width, height]] of all) {
        await page.setViewportSize({ width, height });
        await expect.poll(() => page.locator('#root').evaluate((it) => [innerWidth, it.offsetHeight].join()), { intervals: [50] }).toBe(`${width},${height}`);
        await page.waitForTimeout(120);
        const [bad, parts] = [await page.evaluate(look), await page.evaluate(shape)];
        for (const one of bad) console.log(`BAD ${act}/${view}: ${one}`);
        console.log(`GEO ${act}/${view} ${JSON.stringify(parts)}`);
        looks++;
      }
      await page.context().close();
    }
    console.log(`LOOK ${looks} looks`);
  });
}

async function picture(page, name) {
  const { x, y, width, height } = await page.locator('.game').boundingBox();
  const data = (await page.screenshot({ type: 'jpeg', quality: 60, clip: { x, y, width, height } })).toString('base64');
  const parts = data.match(/.{1,3000}/g);
  parts.forEach((part, index) => console.log(`PIC ${name.replaceAll(' ', '_')} ${index + 1} ${parts.length} ${part}`));
}
test('pictures', async ({ browser }) => {
  for (const act of ['six', 'six one', 'six five', 'six many', 'middle card', 'middle three', 'four many', 'four out', 'fourClock', 'lateClock', 'lateDays', 'threeDays', 'twoClock', 'watchMiddle past', 'watchLateDays', 'watchOver', 'fourOver', 'start in']) {
    const page = await sitAt(browser, GAMES[act.split(' ')[0]], { width: 317, height: 556, stage: DUO, scale: 1.5 });
    await acts[act]?.(page);
    await page.waitForTimeout(500);
    await picture(page, act);
    await page.context().close();
  }
  const page = await sitAt(browser, GAMES.middle, { width: 317, height: 556, stage: DUO, scale: 1 });
  await page.getByRole('button', { name: 'More', exact: true }).tap();
  await page.getByRole('menuitem', { name: 'How to play' }).tap();
  await page.locator('.demo .tabletop').first().waitFor();
  for (let lesson = 1; lesson <= 6; lesson++) {
    await page.waitForTimeout(400);
    const data = (await page.screenshot({ type: 'jpeg', quality: 55 })).toString('base64').match(/.{1,3000}/g);
    data.forEach((part, index) => console.log(`PIC lesson${lesson} ${index + 1} ${data.length} ${part}`));
    const next = page.locator('.dialog, dialog').getByRole('button', { name: /^Next/ });
    if ((await next.count()) === 0) break;
    await next.first().tap();
  }
});

// ---- The turn as it is tested, with everything that happens to the drawer ----
const tap = (page, name) => page.getByRole('button', { name, exact: true }).tap();
const reads = (page, text) => expect(page.getByText(text).first()).toBeVisible();
const free = (page) => page.getByRole('button', { name: /^(grass|forest|desert|flowers|canyon) [A-T]\d+$/ });
async function build(page, place = free(page).first()) {
  const [houses, whole] = [page.locator('.map .house'), page.getByRole('button', { name: 'See the whole map' })];
  const before = await houses.count();
  await expect(async () => {
    if (await whole.isHidden()) {
      await place.tap({ timeout: 2000 });
      await expect(whole).toBeVisible({ timeout: 2000 });
    }
    await place.tap({ timeout: 1000 }).catch(() => whole.tap());
    await expect(houses).toHaveCount(before + 1, { timeout: 1500 });
  }).toPass({ timeout: 25_000 });
}
const watch = () => {
  const tell = (what) => console.log(`SEEN ${Math.round(performance.now())} ${what}`);
  const nameOf = (it) => (it instanceof Element ? `${it.tagName} ${it.getAttribute('class') ?? ''} ${it.getAttribute('aria-label') ?? ''}` : String(it));
  tell(`loads ${location.pathname}`);
  for (const type of ['pointerdown', 'pointerup', 'pointercancel', 'click']) document.addEventListener(type, (event) => tell(`${type} ${event.pointerType} ${Math.round(event.clientX)},${Math.round(event.clientY)} ${event.detail} on ${nameOf(event.target)} | ${document.querySelector('.pull')?.className}`), true);
  new MutationObserver((changes) => {
    for (const { type, target, addedNodes, removedNodes } of changes) {
      if (type === 'attributes' && target.classList.contains('pull')) tell(`drawer is now "${target.className}"`);
      for (const [nodes, word] of [[addedNodes, 'came'], [removedNodes, 'went']]) nodes.forEach((it) => it instanceof Element && (it.matches('.drawer, .look, .undo, .game') || it.querySelector('.drawer')) && tell(`${nameOf(it)} ${word}, drawer ${document.querySelector('.pull')?.className}`));
    }
  }).observe(document, { subtree: true, childList: true, attributes: true, attributeFilter: ['class'] });
};
for (const [scale, rounds] of [[3, 4], [1, 2]]) for (let round = 1; round <= rounds; round++) {
  test(`a turn at scale ${scale}, ${round}`, async ({ browser }) => {
    const began = Date.now(); const lines = [];
    const mark = (what) => lines.push(`${Date.now() - began} ${what}`);
    const phones = {};
    for (const [name, device] of [['anna', devices['iPhone 15']], ['bo', devices['Pixel 7']]]) {
      const { defaultBrowserType, ...rest } = device;
      const page = await (await browser.newContext({ ...rest, deviceScaleFactor: Math.min(scale, rest.deviceScaleFactor), ignoreHTTPSErrors: true })).newPage();
      page.on('console', (message) => message.text().startsWith('SEEN') && mark(`${name} ${message.text()}`));
      page.on('pageerror', (error) => mark(`${name} ERROR ${error.message}`));
      await page.addInitScript(watch);
      phones[name] = page;
    }
    const { anna, bo } = phones;
    try {
      const { id, cookie: annas } = await post('', { group: 'Friday games', name: 'Anna' });
      const { invite } = await connect(id, annas).next('welcome');
      const { cookie: bos } = await post(`/${id}/join`, { code: invite, name: 'Bo' });
      await signIn(anna.context(), annas); await signIn(bo.context(), bos);
      await anna.goto(`/g/${id}`);
      await tap(anna, 'New table');
      const dialog = anna.getByRole('dialog');
      await dialog.getByRole('button', { name: 'Bygden' }).tap();
      await dialog.getByRole('button', { name: 'Bo' }).tap();
      await tap(anna, 'Play Bygden with Bo');
      mark('table asked for');
      await bo.goto(`/g/${id}`);
      await bo.getByRole('button', { name: /to move|first move/ }).tap();
      await reads(anna, /Your turn|Bo to move/);
      const [first, second] = (await anna.getByText('Your turn').isVisible()) ? [anna, bo] : [bo, anna];
      mark(`sat down, ${first === anna ? 'anna' : 'bo'} first`);
      const castles = second.getByRole('row', { name: /^Castles 3 points for each castle that you have a house beside\. \d+ \d+$/ });
      await expect(castles).toBeInViewport();
      for (const phone of [first, second]) {
        await reads(phone, 'Your turn'); mark('your turn');
        await tap(phone, 'What gives points'); mark('pushed in');
        for (const more of ['2 more', '1 more']) { await build(phone); mark('built'); await reads(phone, more); }
        await tap(phone, 'Undo'); mark('undone');
        await reads(phone, '2 more');
        const { x, y, width, height } = await phone.locator('.map').boundingBox();
        await phone.mouse.move(x + width / 2, y + height / 2);
        await phone.mouse.down();
        await phone.mouse.move(x + width / 2 - 90, y + height / 2 - 60, { steps: 5 });
        await phone.mouse.up(); mark('dragged');
        await reads(phone, '2 more');
        await tap(phone, 'See the whole map'); mark('whole map');
        await build(phone, free(phone).last()); mark('built the last');
        await build(phone); mark('built');
        await expect(free(phone)).toHaveCount(0);
        await tap(phone, 'Done'); mark('done');
        await expect(phone.getByText('Your turn')).toBeHidden();
      }
      console.log(`LOOK turn at scale ${scale}, ${round}: ${Date.now() - began} ms`);
    } catch (error) {
      console.log(`LOOK turn at scale ${scale}, ${round} FAILED after ${Date.now() - began} ms: ${String(error).slice(0, 700).replaceAll('\n', ' / ')}`);
      for (const line of lines) console.log(`TURN ${scale}/${round} ${line}`);
    }
  });
}
