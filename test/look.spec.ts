// @ts-nocheck
// For a moment only: what lies over the map of Bygden in Safari's engine when the drawer has gone in. This is taken out again.
import { devices, expect, test } from '@playwright/test';
import { connect, post, signIn } from '../tools/friends.mjs';

test.skip(({ browserName }) => browserName !== 'webkit' && !process.env.LOOK, 'Only Safari');
test.describe.configure({ retries: 0, timeout: 100_000 });

/** What Safari itself says about the drawer, and about what is on top of every place where you can build. */
const state = () => {
  const [pull, inside] = ['.pull', '.inside'].map((one) => document.querySelector(one));
  const nameOf = (it) => (it ? `${it.tagName.toLowerCase()}.${it.getAttribute('class') ?? ''}` : 'nothing');
  const tops = {};
  const map = document.querySelector('.map').getBoundingClientRect();
  for (const it of document.querySelectorAll('.can')) {
    const { x, y, width, height } = it.getBoundingClientRect();
    const [atX, atY] = [x + width / 2, y + height / 2];
    if (atX < map.left || atX > map.right || atY < map.top || atY > map.bottom) continue;
    const [all, one] = [document.elementsFromPoint(atX, atY), document.elementFromPoint(atX, atY)];
    const name = all[0] === it ? 'free' : `${nameOf(all[0])} in ${nameOf(all[0]?.closest('.inside, .front, .veil, .dock, .steps, .look, .map, .status'))}`;
    tops[name] = (tops[name] ?? 0) + 1;
    if (one !== all[0]) tops[`but one says ${nameOf(one)}`] = (tops[`but one says ${nameOf(one)}`] ?? 0) + 1;
  }
  const moves = [pull, document.querySelector('.veil')].map((it) => it.getAnimations().map((one) => `${one.transitionProperty} ${one.playState} ${Math.round(one.currentTime ?? -1)}`).join('+'));
  return { drawer: pull.className, bottom: Math.round(pull.getBoundingClientRect().bottom), transform: getComputedStyle(pull).transform, inert: inside.inert, veil: getComputedStyle(document.querySelector('.veil')).visibility, moves, tops, close: document.querySelector('.look')?.getAttribute('aria-label'), houses: document.querySelectorAll('.map .house').length };
};
const clock = () => `${Math.round(performance.now())}/${Math.round(document.timeline.currentTime ?? -1)} ${document.visibilityState}`;

const HIDES = '.pull:not(.out, [data-pulled]) .inside { visibility: hidden; transition: visibility 0s 0.32s; }';
for (const [index, [scale, hides]] of [[3, false], [3, true], [1, false], [3, false], [3, true], [1, false]].entries()) {
  test(`over the map at ${scale}${hides ? ', hidden' : ''} ${index + 1}`, async ({ browser }) => {
    const { defaultBrowserType, ...phone } = devices['iPhone 15'];
    const context = await browser.newContext({ ...phone, deviceScaleFactor: scale, ignoreHTTPSErrors: true, bypassCSP: true });
    const { id, cookie } = await post('', { group: 'Friday games', name: 'Anna' });
    const anna = connect(id, cookie);
    const { invite } = await anna.next('welcome');
    await post(`/${id}/join`, { code: invite, name: 'Bo' });
    let mine;
    for (let tries = 0; tries < 12 && !mine; tries++) {
      anna.send({ type: 'new-game', kind: 'village', against: [2] });
      const { channel } = await anna.next('channel');
      if (channel.game.players[0] === 1) mine = channel.id;
    }
    await signIn(context, cookie);
    const page = await context.newPage();
    await page.goto(`/g/${id}/${mine}`);
    await expect(page.getByText('Your turn').first()).toBeVisible();
    if (hides) await page.addStyleTag({ content: HIDES });
    await page.waitForTimeout(1500);
    const name = `OVER ${scale}${hides ? ' hidden' : ''} #${test.info().title.split(' ').at(-1)}`;
    const front = page.getByRole('button', { name: 'What gives points', exact: true });
    const began = Date.now();
    for (let time = 1; time <= 3; time++) {
      await front.tap();
      let before = '';
      for (const until = Date.now() + (time === 1 ? 9000 : 4000); Date.now() < until; await page.waitForTimeout(150)) {
        const [now, when] = [JSON.stringify(await page.evaluate(state)), await page.evaluate(clock)];
        if (now !== before) console.log(`${name} in ${time} ${Date.now() - began} ${when} ${now}`);
        before = now;
      }
      if (time < 3) {
        await front.tap();
        await page.waitForTimeout(1200);
        console.log(`${name} out ${time} ${Date.now() - began} ${JSON.stringify(await page.evaluate(state))}`);
      }
    }
    await context.close();
  });
}

// ---- The turn as it was tested when it failed, with the reason for every tap that didn't land ----
const tap = (page, name) => page.getByRole('button', { name, exact: true }).tap();
const reads = (page, text) => expect(page.getByText(text).first()).toBeVisible();
const free = (page) => page.getByRole('button', { name: /^(grass|forest|desert|flowers|canyon) [A-T]\d+$/ });
const watch = () => {
  const tell = (what) => console.log(`SEEN ${Math.round(performance.now())} ${what}`);
  const nameOf = (it) => (it instanceof Element ? `${it.tagName} ${it.getAttribute('class') ?? ''} ${it.getAttribute('aria-label') ?? ''}` : String(it));
  for (const type of ['pointerdown', 'pointercancel', 'click']) document.addEventListener(type, (event) => tell(`${type} ${event.pointerType} ${Math.round(event.clientX)},${Math.round(event.clientY)} on ${nameOf(event.target)} | ${document.querySelector('.pull')?.className}`), true);
  new MutationObserver((changes) => {
    for (const { type, target, addedNodes, removedNodes } of changes) {
      if (type === 'attributes' && target.classList.contains('pull')) tell(`drawer is now "${target.className}"`);
      for (const [nodes, word] of [[addedNodes, 'came'], [removedNodes, 'went']]) nodes.forEach((it) => it instanceof Element && (it.matches('.drawer, .look, .undo, .game') || it.querySelector('.drawer')) && tell(`${nameOf(it)} ${word}, drawer ${document.querySelector('.pull')?.className}`));
    }
  }).observe(document, { subtree: true, childList: true, attributes: true, attributeFilter: ['class'] });
  let last = performance.now();
  requestAnimationFrame(function frame() { const now = performance.now(); if (now - last > 400) tell(`a frame took ${Math.round(now - last)}`); last = now; requestAnimationFrame(frame); });
};
for (let round = 1; round <= 8; round++) {
  test(`a turn ${round}`, async ({ browser }) => {
    const began = Date.now(); const lines = [];
    const mark = (what) => lines.push(`${Date.now() - began} ${what}`);
    const say = async (page, who, what, error) => mark(`${who} ${what}: ${String(error).split('\n').filter((line) => !/^\s*$|Call log/.test(line)).slice(0, 14).map((line) => line.trim()).join(' / ').slice(0, 900)} => ${JSON.stringify(await page.evaluate(state)).slice(0, 700)}`);
    const phones = {};
    for (const [name, device] of [['anna', devices['iPhone 15']], ['bo', devices['Pixel 7']]]) {
      const { defaultBrowserType, ...rest } = device;
      const page = await (await browser.newContext({ ...rest, ignoreHTTPSErrors: true })).newPage();
      page.on('console', (message) => message.text().startsWith('SEEN') && mark(`${name} ${message.text()}`));
      page.on('pageerror', (error) => mark(`${name} ERROR ${error.message}`));
      await page.addInitScript(watch);
      phones[name] = page;
    }
    const { anna, bo } = phones;
    const whoIs = (page) => (page === anna ? 'anna' : 'bo');
    const build = async (page, place = free(page).first()) => {
      const [houses, whole] = [page.locator('.map .house'), page.getByRole('button', { name: 'See the whole map' })];
      const before = await houses.count();
      await expect(async () => {
        if (await whole.isHidden()) {
          await place.tap({ timeout: 2000 }).catch(async (error) => { await say(page, whoIs(page), 'NO TAP on the whole map', error); throw error; });
          await expect(whole).toBeVisible({ timeout: 2000 }).catch(async (error) => { await say(page, whoIs(page), 'NOT CLOSER', error); throw error; });
        }
        await place.tap({ timeout: 1000 }).catch(async (error) => { await say(page, whoIs(page), 'NO TAP from nearby', error); await whole.tap(); });
        await expect(houses).toHaveCount(before + 1, { timeout: 1500 });
      }).toPass({ timeout: 25_000 });
    };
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
      await bo.goto(`/g/${id}`);
      await bo.getByRole('button', { name: /to move|first move/ }).tap();
      await reads(anna, /Your turn|Bo to move/);
      const [first, second] = (await anna.getByText('Your turn').isVisible()) ? [anna, bo] : [bo, anna];
      mark(`sat down, ${whoIs(first)} first`);
      const castles = second.getByRole('row', { name: /^Castles 3 points for each castle that you have a house beside\. \d+ \d+$/ });
      await expect(castles).toBeInViewport();
      for (const phone of [first, second]) {
        await reads(phone, 'Your turn'); mark(`${whoIs(phone)} your turn ${JSON.stringify(await phone.evaluate(state)).slice(0, 300)}`);
        await tap(phone, 'What gives points'); mark(`pushed in ${JSON.stringify(await phone.evaluate(state)).slice(0, 500)}`);
        for (const more of ['2 more', '1 more']) { await build(phone); mark('built'); await reads(phone, more); }
        await tap(phone, 'Undo'); mark('undone');
        await reads(phone, '2 more');
        await build(phone, free(phone).last()); mark('built the last');
        await build(phone); mark('built');
        await tap(phone, 'Done'); mark('done');
        await expect(phone.getByText('Your turn')).toBeHidden();
      }
      console.log(`LOOK turn ${round}: ${Date.now() - began} ms`);
    } catch (error) {
      console.log(`LOOK turn ${round} FAILED after ${Date.now() - began} ms: ${String(error).slice(0, 300).replaceAll('\n', ' / ')}`);
    }
    for (const line of lines) console.log(`TURN ${round} ${line}`);
  });
}
