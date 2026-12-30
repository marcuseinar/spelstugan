// @ts-nocheck
// For a moment only: what the table of Bygden looks like in Safari's engine. This is taken out again.
import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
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
    const least = one.matches('.icon-button[aria-label=More]') ? 25 : one.matches('.front') ? 36 : 37.5;
    if (Math.min(r.width, r.height) < least) found.push(`${name(one)} is only ${Math.round(r.width)}x${Math.round(r.height)}`);
    const hit = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
    if (!one.disabled && !(hit && (one.contains(hit) || hit.contains(one)))) found.push(`${name(one)} is under ${hit?.closest('[class]')?.className?.baseVal ?? hit?.closest('[class]')?.className}`);
  }
  buttons.forEach((one, index) => buttons.slice(index + 1).forEach((other) => { const over = cross(box(one), box(other)); if (over > (one.matches('.front') ? 4 : 3)) found.push(`${name(one)} on ${name(other)} by ${Math.round(over)}`); }));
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
  const finger = parseFloat(getComputedStyle(table.querySelector('.map')).scrollMarginTop);
  for (const one of table.querySelectorAll('.way circle')) {
    const r = box(one); const label = one.parentElement.getAttribute('aria-label');
    if (r.left < T.left - 1 || r.right > T.right + 1 || r.top < T.top - 1 || r.bottom > T.bottom + 1) found.push(`${label} in the ring sticks out`);
    if (r.width < 1.05 * finger) found.push(`${label} in the ring is only ${Math.round(r.width)} (finger ${finger})`);
    for (const [fx, fy] of [[0.5, 0.5], [0.2, 0.5], [0.8, 0.5], [0.5, 0.2], [0.5, 0.8]]) { const hit = document.elementFromPoint(r.x + fx * r.width, r.y + fy * r.height); if (hit?.closest('.way') !== one.parentElement) { found.push(`${label} in the ring is under ${hit?.closest('[class]')?.className?.baseVal ?? hit?.closest('[class]')?.className}`); break; } }
  }
  const rows = [...table.querySelectorAll('.status > p')].filter(seen).map((p) => new Set(lines(p).filter(([, r]) => r.height < 40).map(([, r]) => Math.round((r.top + r.bottom) / 16))).size);
  if (rows[0] > 2) found.push(`${rows[0]} lines of words`);
  return [...new Set(found)];
};
const button = (page, name) => page.getByRole('button', { name, exact: true });
/** What to do in a state before looking. */
const click = (one) => one.dispatchEvent('click');
const can = async (page, times) => { for (let n = 0; n < times; n += 1) {
  const cards = page.locator('.can').and(page.getByRole('button', { name: /^(grass|forest|desert|flowers|canyon) [A-T]\d+($|, with your card)/ }));
  await click((await cards.count() ? cards : page.locator('.can').and(page.getByRole('button', { name: /^(grass|forest|desert|flowers|canyon|lake) / }))).first()); await page.waitForTimeout(40);
  const ways = page.locator('.way'); if (await ways.count()) await click((await page.locator('.way[data-way=""]').count() ? page.locator('.way[data-way=""]') : ways).first());
} };
/** Opens a ring on something that is in sight, wherever that is, and closes the one before. */
let turn = 0;
const ring = (words) => async (page) => {
  if (await page.locator('.way').count()) await page.locator('.choices').dispatchEvent('keydown', { key: 'Escape' });
  await page.waitForTimeout(60);
  const all = await page.locator('.can').evaluateAll((every, words) => { const pane = document.querySelector('.map').getBoundingClientRect(); return every.map((one, index) => [one, index]).filter(([one]) => new RegExp(words).test(one.getAttribute('aria-label'))).filter(([one]) => { const { x, y, width, height } = one.getBoundingClientRect(); const [cx, cy] = [x + width / 2, y + height / 2]; return cx > pane.x && cx < pane.right && cy > pane.y && cy < pane.bottom && document.elementFromPoint(cx, cy)?.closest('.map'); }).map(([, index]) => index); }, words);
  if (all.length) { await page.locator('.can').nth(all[(turn += 7) % all.length]).dispatchEvent('click'); await page.waitForTimeout(60); }
};
const drawer = (page) => click(button(page, 'What gives points'));
const past = (page) => click(button(page, 'Back one move'));
const acts = {
  middle: null, 'middle one': (page) => can(page, 1), 'middle three': (page) => can(page, 3), 'middle out': drawer, 'middle past': past,
  'waiting have': (page) => click(page.locator('.have')), 'sixWaiting have': (page) => click(page.locator('.have')), movers: null, 'movers three': (page) => can(page, 3), 'movers air': async (page) => { await ring('^Move')(page); await click(page.locator('.way').first()); },
  six: null, 'six one': (page) => can(page, 1), 'six three': (page) => can(page, 3), 'six five': (page) => can(page, 5), 'six out': drawer, sixWaiting: null, 'sixWaiting past': past,
  'six full': async (page) => { await can(page, 3); await page.evaluate(() => { document.querySelector('.done').textContent = 'New card'; document.querySelector('.status p').textContent = 'There is no room left in the flowers.'; }); },
  'six many': async (page) => { await page.evaluate(() => { document.querySelectorAll('.friend b').forEach((b, n) => { b.textContent = 104 + n; }); document.querySelectorAll('.friend i').forEach((i) => { i.lastChild.data = '38'; }); }); },
  'four many': async (page) => { await page.evaluate(() => { document.querySelectorAll('.friend b').forEach((b, n) => { b.textContent = 104 + n; }); document.querySelectorAll('.friend i').forEach((i) => { i.lastChild.data = '38'; }); }); },
  start: null, 'start in': drawer, second: null, waiting: null, over: null, 'over in': drawer, 'over past': past, four: null, 'four out': drawer, fourWaiting: null, fourOver: null, 'fourOver in': drawer, two: null, 'two out': drawer, twoWaiting: null, twoOver: null, twoClock: null, 'twoClock out': drawer, threeDays: null, lateDays: null, 'lateDays past': past, fourClock: null, 'fourClock one': (page) => can(page, 1), lateClock: null,
  watchMiddle: null, 'watchMiddle past': past, watchWaiting: null, watchOver: null, 'watchOver in': drawer, 'watchOver past': past, watchLateDays: null, watchTwoClock: null,
};
const rings = { 'middle ring': ring(' or '), 'six ring': ring(' or '), 'movers ring': ring('^Move'), 'many ring': ring(', .*, '), 'many ring again': ring(' or '), 'movers ring again': ring('^Move') }; // At every size anew.
for (const act of Object.keys(rings)) acts[act] = null;

const sitAt = async (browser, game, { width, height, stage, touch = true, scale = 1, motion = 'reduce' }) => {
  const { id, cookie } = await post('', { group: 'Friday games', name: 'Anna' });
  const anna = connect(id, cookie);
  const { invite } = await anna.next('welcome');
  for (const name of ['Bo', 'Carin', 'David']) await post(`/${id}/join`, { code: invite, name });
  anna.send({ type: 'new-game', kind: 'village', against: [2, 3, 4] });
  const { channel } = await anna.next('channel');
  anna.send({ type: 'say', channel: channel.id, nonce: crypto.randomUUID(), text: 'Who took my place by the lake?' });
  await anna.next('said');
  const context = await browser.newContext({ viewport: { width, height }, hasTouch: touch, isMobile: touch, deviceScaleFactor: scale, reducedMotion: motion, ignoreHTTPSErrors: true, locale: 'en-GB' });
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


// What the ring changed: your turn, and what you have while you wait.
const ONLY = ['middle', 'middle one', 'middle three', 'middle out', 'middle past', 'middle ring', 'six', 'six one', 'six three', 'six many', 'six full', 'six ring', 'four many', 'fourClock', 'fourClock one', 'lateClock', 'waiting', 'waiting have', 'sixWaiting', 'sixWaiting have', 'twoWaiting', 'lateDays', 'movers', 'movers three', 'movers air', 'movers ring', 'movers ring again', 'many ring', 'many ring again', 'over', 'watchMiddle'];
const PARTS = 4;
for (let part = 0; part < PARTS; part++) {
  test(`every part of the table ${part + 1}`, async ({ browser }) => {
    const jobs = groups.flatMap((group) => ONLY.map((act) => ({ ...group, act }))).filter((_, index) => index % PARTS === part);
    let looks = 0;
    for (const { stage, touch, views, act } of jobs) {
      const all = Object.entries(views);
      const page = await sitAt(browser, GAMES[act.split(' ')[0]], { width: all[0][1][0], height: all[0][1][1], stage, touch });
      await acts[act]?.(page);
      for (const [view, [width, height]] of all) {
        await page.setViewportSize({ width, height });
        await expect.poll(() => page.locator('#root').evaluate((it) => [innerWidth, it.offsetHeight].join()), { intervals: [50] }).toBe(`${width},${height}`);
        await page.waitForTimeout(150);
        await rings[act]?.(page);
        for (const one of await page.evaluate(look)) console.log(`BAD ${act}/${view}: ${one}`);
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

/** Turns by chance with a finger: every tap has to do what the map says. */
const see = () => {
  const pane = document.querySelector('.map').getBoundingClientRect();
  const at = (one) => { const box = one.getBoundingClientRect(); return { x: box.x + box.width / 2, y: box.y + box.height / 2, width: box.width }; };
  const hit = ({ x, y }) => { const what = document.elementFromPoint(x, y); return what?.closest('.way')?.dataset.way ?? (what?.closest('.map') ? 'map' : 'something else'); };
  const cans = [...document.querySelectorAll('.can')].map((one) => ({ label: one.getAttribute('aria-label'), ...at(one) })).filter(({ x, y }) => x > pane.left && x < pane.right && y > pane.top && y < pane.bottom).map((one) => ({ ...one, hit: hit(one) }));
  const ways = [...document.querySelectorAll('.way')].map((one) => ({ way: one.dataset.way, ...at(one.querySelector('circle')), hit: hit(at(one.querySelector('circle'))) }));
  return { cans, ways, words: document.querySelector('.status p')?.textContent, houses: document.querySelectorAll('.map .house[transform] .shadow').length, lifted: document.querySelectorAll('.lifted').length, isWhole: !document.querySelector('[aria-label="See the whole map"]'), finger: parseFloat(getComputedStyle(document.querySelector('.map')).scrollMarginTop), pane: { x: pane.x, y: pane.y, width: pane.width, height: pane.height } };
};
for (const [index, [view, state, width, height, stage]] of [['real', 'six', 317, 556, DUO], ['real', 'movers', 317, 556, DUO], ['real', 'many', 317, 556, DUO], ['open', 'movers', 1119, 787, DUO], ['open', 'many', 1119, 787, DUO], ['iphone', 'middle', 393, 763, '']].entries()) {
  test(`turns with a finger ${view} ${state}`, async ({ browser }) => {
    let s = index + 5; const random = () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 2 ** 32);
    const count = { taps: 0, rings: 0, closer: 0, beside: 0, undone: 0, done: 0, wrong: 0 };
    const wrong = (...what) => { count.wrong += 1; console.log('WRONG', view, state, ...what); };
    const page = await sitAt(browser, GAMES[state], { width, height, stage });
    const drawer = page.locator('.pull.out'); if (await drawer.count()) await page.getByRole('button', { name: 'What gives points' }).tap();
    await page.waitForTimeout(400);
    let last = { x: 0, y: 0, at: 0 };
    const tap = async ({ x, y }) => { count.taps += 1; if (Math.hypot(x - last.x, y - last.y) < 30) await page.waitForTimeout(Math.max(0, 500 - (Date.now() - last.at))); await page.touchscreen.tap(x, y); last = { x, y, at: Date.now() }; await page.waitForTimeout(250); };
    const until = Date.now() + 45_000;
    while (Date.now() < until) {
      const before = await page.evaluate(see);
      if (before.ways.length > 0) { wrong('a ring at the start'); break; }
      const free = before.cans.filter(({ hit }) => hit === 'map');
      if (before.cans.length === 0) { // The turn is over: once more from the start.
        count.done += 1; await page.reload(); await page.locator('.game .map').waitFor(); await page.waitForTimeout(500); continue;
      }
      const undo = page.getByRole('button', { name: 'Undo', exact: true });
      if (random() < 0.06 && (await undo.count())) { count.undone += 1; await undo.tap(); await page.waitForTimeout(250); continue; }
      if (free.length === 0) { await page.getByRole('button', { name: /See (the whole map|where you can build)/ }).first().tap(); await page.waitForTimeout(300); continue; }
      const best = free.filter(({ label }) => / or |^Move/.test(label)); const from = best.length > 0 && random() < 0.6 ? best : free;
      const one = from[Math.floor(random() * from.length)];
      await tap(one);
      let after = await page.evaluate(see);
      if (one.width < 0.65 * before.finger - 0.5) { count.closer += 1; if (after.houses !== before.houses || after.ways.length || after.lifted !== before.lifted) wrong('built on a map that is too small', one.label); continue; }
      if (/,.* or /.test(one.label) || (one.label.startsWith('Move') && after.ways.length > 0)) {
        count.rings += 1;
        if (after.ways.length < 2) { wrong('no ring for', one.label); continue; }
        const { x, y, width: w, height: h } = after.pane;
        for (const way of after.ways) {
          if (way.hit !== way.way) wrong('you cannot hit', way.way || 'card', 'for', one.label, 'there is', way.hit);
          if (way.x - way.width / 2 < x - 0.5 || way.x + way.width / 2 > x + w + 0.5 || way.y - way.width / 2 < y - 0.5 || way.y + way.width / 2 > y + h + 0.5) wrong('out of sight', way.way || 'card', 'for', one.label);
          if (way.width < 1.05 * after.finger - 1) wrong('too small', way.width, after.finger);
        }
        if (random() < 0.2) {
          const spot = [[0.15, 0.4], [0.85, 0.45], [0.5, 0.7], [0.3, 0.6]].map(([fx, fy]) => ({ x: x + fx * w, y: y + fy * h })).find((at) => after.ways.every((way) => Math.hypot(way.x - at.x, way.y - at.y) > way.width));
          count.beside += 1; await tap(spot); const closed = await page.evaluate(see);
          if (closed.ways.length || closed.houses !== before.houses || closed.lifted !== before.lifted) wrong('a tap beside the ring did something');
          continue;
        }
        const way = after.ways[Math.floor(random() * after.ways.length)];
        await tap(way); after = await page.evaluate(see);
        if (after.ways.length) { wrong('the ring stayed open after', way.way || 'card'); continue; }
        if (one.label.startsWith('Move') && !after.words.toLowerCase().startsWith(way.way)) wrong('moved with', after.words, 'and not', way.way);
      }
      if (one.label.startsWith('Move')) { if (after.lifted !== 1) wrong('nothing lifted for', one.label, after.words); }
      else if (after.houses !== before.houses + (before.lifted ? 0 : 1) || after.lifted !== 0) wrong('no house for', one.label, before.houses, after.houses, after.lifted, after.words);
    }
    console.log(`LOOK turns with a finger ${view} ${state} ${JSON.stringify(count)}`);
  });
}

test('pictures', async ({ browser }) => {
  for (const [act, width, height, scale] of [['middle ring', 317, 556, 1.5], ['movers ring', 317, 556, 1.5], ['movers air', 317, 556, 1.5], ['middle three', 317, 556, 1.5], ['waiting have', 317, 556, 1.5], ['six many', 317, 556, 1.5], ['many ring', 1119, 787, 1], ['six three', 1119, 787, 1], ['waiting', 1119, 787, 1]]) {
    const page = await sitAt(browser, GAMES[act.split(' ')[0]], { width, height, stage: DUO, scale });
    await (acts[act] ?? rings[act])?.(page);
    await page.waitForTimeout(500);
    await picture(page, `${act} ${width}`);
    await page.context().close();
  }
});

// As sharp as on the phone, after the camera has moved by itself: the whole map, your turn, and as close as it comes.
test('sharp', async ({ browser }) => {
  for (const [state, closer] of [['waiting', 0], ['six', 0], ['six', 1]]) {
    const page = await sitAt(browser, GAMES[state], { width: 317, height: 556, stage: DUO, scale: 3, motion: 'no-preference' });
    await page.waitForTimeout(3000);
    if (state === 'six') { await button(page, 'See where you can build').tap(); await page.waitForTimeout(1200); } // It glides there.
    if (closer) {
      await page.locator('.map').evaluate((pane) => { for (let i = 0; i < 14; i++) pane.dispatchEvent(new WheelEvent('wheel', { ctrlKey: true, deltaY: -20, clientX: 158, clientY: 300, bubbles: true, cancelable: true })); });
      await page.waitForTimeout(1200);
    }
    console.log('LOOK sharp', state, closer, 'a hex is', await page.evaluate(() => document.querySelector('[data-place]').getBoundingClientRect().width));
    await picture(page, `sharp ${state} ${closer}`);
    await page.context().close();
  }
});
