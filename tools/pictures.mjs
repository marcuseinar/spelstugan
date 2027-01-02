// Takes the pictures for What's new (src/web/news.ts) from the app itself, for light and for dark, into public/news.
//   BASE=http://localhost:8787 npm run pictures [-- <id> …]     while `npm run dev` runs
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { chromium } from '@playwright/test';
import { BROWSER } from './browser.mjs';
import { BASE, connect, post, signIn } from './friends.mjs';

const browser = await chromium.launch(BROWSER);
const url = (type, bytes) => `data:image/${type};base64,${bytes.toString('base64')}`;
const icon = url('png', readFileSync('public/icon-180.png'));

/** Every picture lies on the green of the street: 400 wide, 250 high. */
const card = (image, place) => `<img src="${image}" style="position: absolute; box-shadow: 0 10px 30px #0006; ${place}">`;
const lockScreen = (dark, time, title, text) => `
  <p style="padding-top: 24px; text-align: center; color: #eaf3ee; font-weight: 500">Friday<br><b style="font-size: 66px; line-height: 1.05; font-weight: 600">${time}</b></p>
  <div style="position: absolute; inset: auto 20px 30px; padding: 13px 14px; display: flex; align-items: center; gap: 11px; border-radius: 20px; box-shadow: 0 10px 30px #0006; ${dark ? 'background: #26332dee; color: #eef3ef' : 'background: #f3f6f2f2; color: #1d2623'}">
    <img src="${icon}" style="width: 40px; border-radius: 10px"><p style="flex: 1; white-space: nowrap"><b style="font-weight: 650">${title}</b><br>${text}</p><small style="align-self: start; opacity: 0.6">now</small>
  </div>`;

// Bo is on his way up. Real dice would never climb the same way twice, so this game is made up.
const CLIMB = [
  '12 12', '12', '7 7', '7 7', '7 7', '6 6', '6 6', 'anchored', '8 8', '8 8', '7 7', '7 7', '7 7', '7 7', '4 4', 'anchored', '3 3', '3 3', '3', '6 6', '6 6', '6 6', '9 9', '9', 'anchored',
  '5 5', '5 5', '5', '10 10', '10', '8 8', '8', 'anchored', '5 5', '11 11', '9 9', '9 9', 'anchored', 'fell', '4 4', '4', 'anchored', '8 8', '7 7', '6 8',
];

// It's Bo's turn. He has made one of his trips, and has the cards for a track of the other. What Anna and Carin have, his phone doesn't know.
const TRAVEL = {
  start: 'white blue green red engine//green green green green yellow yellow white white white red red blue black:19 29 14/',
  moves: 'kept 2,21/3 0,kept 2/19 29,37/4 0,kept 3,17/2 0,24/3 0,2/1 0,6/1 0,30/4 0,23/3 0,34/4 0,42/5 0,5/1 0,blue 1/white,pile,white 0/green,pile'.split(','),
};

// It's Bo's turn again. He is about to build on the grass, and three landmarks can help him.
const VILLAGE = {
  start: 'farm barn-turned tavern paddock:hamlets quarters street//desert/',
  moves: 'desert L12 K12 M11,desert A8 B8 C8/flowers,flowers F13 G13 G12,desert L10 K11 N11 paddock K12-J14,flowers A9 B9 B10 farm C11/flowers,canyon L3 L4 K4,forest J10 J11 I11 paddock M11-O11,flowers C10 A10 L8 farm B12/flowers,grass E13 D13 C13,flowers H11 G11 F11 paddock J10-I8,flowers M8 M7 M6 tavern D8 farm E8 barn C11-N7/grass,canyon K5 L5 K3 tavern H13,canyon I14 F10 G9 paddock I14-G14 barn F10-F8,grass C12 E9 E10 tavern L9 barn E9-A7 farm A12 farm C7/grass,grass R13 S13 S14,forest K15 O10 P9 paddock P9-Q11 farm P11'.split(','),
};

/** Puts a made-up game on Bo's phone, and waits for what only that game has. Returns what makes it go on. */
async function pretend(page, game, shows) {
  let phone;
  await page.routeWebSocket(/live/, (app) => {
    phone = app;
    app.connectToServer().onMessage((data) => {
      const event = JSON.parse(data);
      if (event.type === 'welcome') {
        event.members.push({ id: 3, name: 'Carin' });
        event.channels.find(({ id }) => id === table.id).game = game;
      }
      app.send(JSON.stringify(event));
    });
  });
  await page.reload();
  await page.locator(shows).waitFor();
  return (more) => phone.send(JSON.stringify({ type: 'game', channel: table.id, game: { ...game, ...more } }));
}
const climb = (page, more) => pretend(page, { kind: 'climb', players: [1, 2, 3], ended: null, ...more }, '.game .mountain');

const PICTURES = {
  actions: async (page) => {
    await pretend(page, { kind: 'village', players: [1, 2, 3], ended: null, ...VILLAGE }, '.game .village');
    await page.getByRole('button', { name: 'Moves', exact: true }).tap();
    await page.getByRole('button', { name: 'paddock', exact: true }).last().tap();
    await page.waitForTimeout(400);
    const [from, turn] = [await page.locator('.country .moved').boundingBox(), await page.locator('li:has(.chosen)').boundingBox()];
    return card(await cut(page, { x: 0, y: from.y - 15, width: 400, height: 166 }), 'left: 24px; width: 352px; top: 18px; border-radius: 18px') + card(await cut(page, { x: 0, y: turn.y - 6, width: 400, height: turn.height + 12 }), 'left: 24px; width: 352px; bottom: 18px; border-radius: 14px');
  },
  tips: async (page) => {
    await pretend(page, { kind: 'village', players: [1, 2, 3], ended: null, ...VILLAGE }, '.game .village');
    await page.getByRole('button', { name: 'More', exact: true }).tap();
    await page.getByRole('menuitem', { name: 'Settings' }).tap();
    await page.getByRole('switch', { name: 'Tips' }).tap();
    const { x: left, y: top, ...size } = await page.locator('.dialog .person').boundingBox();
    const choice = await cut(page, { x: left - 16, y: top - 12, width: size.width + 32, height: size.height + 24 });
    await page.getByRole('button', { name: 'Close', exact: true }).tap();
    const { x, y, width, height } = await page.locator('.game').boundingBox();
    return card(choice, 'left: 24px; width: 352px; top: 15px; border-radius: 18px') + card(await cut(page, { x: x + 8, y: y + height - 133, width: width - 8, height: 130 }), 'left: 24px; width: 352px; bottom: 15px; border-radius: 18px'); // Without the line you pull.
  },
  attached: async (page) => {
    const goOn = await pretend(page, { ...table.game, moves: MOVES }, '.game .board');
    await page.locator('textarea').fill('Out for a walk again');
    goOn({ moves: [...MOVES, 'Nc3'] });
    await page.locator('.about').waitFor();
    return card(await cut(page, page.locator('.status')), 'left: 24px; width: 352px; top: 52px; border-radius: 18px') + card(await cut(page, page.locator('.composer')), 'left: 24px; width: 352px; bottom: 52px; border-radius: 18px');
  },
  rematch: async (page) => {
    const over = { ...table.game, ended: { how: 'resigned', winner: 2 }, wants: [1] };
    await pretend(page, over, '.status .go-on');
    await page.locator('.divider').evaluate((it) => (it.style.visibility = 'hidden'));
    const status = await cut(page, page.locator('.status'));
    await pretend(page, { ...table.game, auto: [2] }, '.game .board');
    await page.getByRole('button', { name: 'More', exact: true }).tap();
    return card(status, 'left: 24px; width: 352px; top: 26px; border-radius: 16px') + card(await cut(page, page.getByRole('menuitemcheckbox')), 'left: 84px; width: 232px; bottom: 60px; border-radius: 16px');
  },
  // The same phone twice, with a finger that still holds the line.
  divider: async (page) => {
    await page.evaluate(() => localStorage.setItem('told-no', 'yes'));
    await page.setViewportSize({ width: 400, height: 664 });
    const middle = async () => { const { x, y, width } = await page.locator('.divider').boundingBox(); return [x + width / 2, y + 10]; };
    const pulled = async (by, place) => {
      const [x, y] = await middle();
      await page.mouse.move(x, y);
      await page.mouse.down();
      await page.mouse.move(x, y + by, { steps: 5 });
      const [screen, [, line]] = [await cut(page, { x: 0, y: 0, width: 400, height: 664 }), await middle()];
      await page.mouse.up();
      return `<div style="position: absolute; top: 29px; width: 400px; zoom: 0.346; ${place}">${card(screen, 'width: 400px; border-radius: 36px')}<i style="position: absolute; left: 166px; top: ${line - 34}px; width: 68px; height: 68px; border-radius: 50%; background: #6b877c70; box-shadow: 0 0 0 4px #ffffffc0, 0 4px 20px #0006"></i></div>`;
    };
    return (await pulled(900, 'left: 125px')) + (await pulled(-900, 'left: 631px'));
  },
  // An iPhone Duo, open and then turned a quarter. It tells the size of its outer screen.
  book: async (page) => {
    const phone = async (width, height, place) => card(await cut(page, { x: 0, y: 0, width, height }), `width: ${width * 0.215}px; top: 50%; translate: 0 -50%; border-radius: 11px; outline: 4px solid #0a0d0c; ${place}`);
    await page.addInitScript(() => {
      Object.defineProperty(navigator, 'standalone', { value: true });
      for (const [side, value] of [['width', 466], ['height', 678]]) Object.defineProperty(screen, side, { value });
      localStorage.setItem('settings', '{"pages":true}');
    });
    await page.setViewportSize({ width: 951, height: 669 });
    await page.reload();
    await page.locator('.message').first().waitFor();
    const open = await phone(951, 669, 'left: 17px');
    await page.setViewportSize({ width: 669, height: 951 });
    await climb(page, { moves: CLIMB, dice: [4, 4, 3, 5] });
    return open + (await phone(669, 951, 'right: 17px'));
  },
  travelling: async (page, dark) => {
    await pretend(page, { kind: 'rails', players: [1, 2, 3], ended: null, ...TRAVEL }, '.game .world');
    const { x, y, width } = await page.locator('.game .world').boundingBox();
    return card(await cut(page, { x, y, width, height: width * 0.462 }), 'left: 32px; width: 336px; top: 0; border-radius: 0 0 14px 14px') + card(await cut(page, page.locator('.kept')), 'left: 32px; width: 336px; bottom: 8px; padding: 9px 0 0; border-radius: 14px; background: ' + (dark ? '#161d1a' : '#f4f5f1'));
  },
  // The table twice: while a friend plays you see the whole map, and on your turn it comes closer. There a ring asks with what you build.
  village: async (page) => {
    const show = async (game, place, tapped) => {
      await pretend(page, { kind: 'village', players: [1, 2, 3], ended: null, ...game }, '.game .village');
      if (tapped) await page.getByRole('button', { name: tapped }).tap();
      const { x, y, width, height } = await page.locator('.game').boundingBox();
      return card(await cut(page, { x, y, width, height: height - 3 }), `width: 180px; top: 50%; translate: 0 -50%; border-radius: 16px; ${place}`); // Without the line you pull.
    };
    return (await show({ ...VILLAGE, moves: VILLAGE.moves.slice(0, -1) }, 'left: 13px')) + (await show(VILLAGE, 'right: 13px', 'grass C11, with your card, farm or tavern'));
  },
  clock: async (page, dark) => {
    const [bonus, since] = [{ each: 300_000, back: 5_000 }, Date.now()];
    const moves = [...MOVES, 'Nc3'];
    const goOn = await pretend(page, { ...table.game, moves, time: bonus, left: { 1: 204_000, 2: 251_000 }, since }, '.clocks');
    goOn({ moves: [...moves, 'Ncb4'], left: { 1: 204_000, 2: 247_000 }, since });
    await page.locator('.clocks .paid').waitFor();
    const clocks = await cut(page, page.locator('.clocks'));
    await page.getByRole('button', { name: 'Back', exact: true }).tap();
    for (const name of ['New table', 'No time limit', '5 min']) await page.getByRole('button', { name, exact: true }).tap();
    const [first, last] = [await page.locator('.time-choice h3').last().boundingBox(), await page.getByRole('group', { name: 'Bonus time' }).boundingBox()];
    const choices = await cut(page, { x: last.x - 12, y: first.y - 4, width: last.width + 24, height: last.y + last.height + 12 - first.y + 4 });
    return card(clocks, 'left: 24px; width: 352px; top: 26px; padding: 10px 0 0; border-radius: 18px; background: ' + (dark ? '#161d1a' : '#f4f5f1')) + card(choices, 'left: 24px; width: 352px; bottom: 22px; border-radius: 18px');
  },
  landing: async (page) => {
    await page.goto(`${BASE}/g/${id}`);
    await page.getByRole('button', { name: 'You and this device' }).tap();
    return card(await cut(page, page.locator('.sound')), 'left: 24px; width: 352px; top: 50%; translate: 0 -50%; border-radius: 18px');
  },
  plan: async (page) => {
    for (const place of ['b1', 'c3', 'c6', 'e7', 'd2', 'd4', 'c7', 'c6']) await page.locator(`[data-place=${place}]`).tap();
    const [board, line] = [await page.locator('.pad').boundingBox(), await page.locator('.line').boundingBox()];
    const top = board.y + (board.height * 5) / 8;
    return card(await cut(page, { x: 0, y: top, width: 400, height: line.y + line.height - top }), 'left: 40px; width: 320px; top: 50%; translate: 0 -50%; border-radius: 18px');
  },
  // In a group of their own, so that the others' pictures stay as they were. Both photos are free to use, by Stéfan van der Walt and Rachel Michetti (scikit-image).
  picture: async (page) => {
    const bo = await post('', { group: 'Friday games', name: 'Bo' });
    const live = connect(bo.id, bo.cookie);
    const { invite: code } = await live.next('welcome');
    for (const name of ['Anna', 'Carin', 'David']) {
      const { cookie: theirs } = await post(`/${bo.id}/join`, { code, name });
      if (name === 'Carin') await post('/mine/picture', { picture: readFileSync('tools/photos/coffee.jpg', 'base64') }, theirs);
      connect(bo.id, theirs);
    }
    await page.context().clearCookies();
    await signIn(page.context(), bo.cookie);
    await page.goto(`${BASE}/g/${bo.id}`);
    await page.getByRole('button', { name: 'You and this device' }).tap();
    await page.locator('input[type=file]').setInputFiles('tools/photos/cat.jpg');
    const frame = await cut(page, page.locator('.crop'));
    await page.getByRole('button', { name: 'Use this picture' }).tap();
    await page.getByRole('button', { name: 'Close' }).tap();
    const { x, y, height } = await page.locator('.windows').boundingBox();
    return card(frame, 'left: 85px; width: 230px; top: -48px; border-radius: 0 0 18px 18px') + card(await cut(page, { x, y, width: 254, height }), 'left: 75px; width: 250px; bottom: 14px; border-radius: 18px');
  },
  settings: async (page) => {
    await page.evaluate(() => localStorage.setItem('settings', JSON.stringify({ board: 'wood', pieces: 'bold', season: 'evening' })));
    await page.reload();
    const board = await cut(page, page.locator('.game .board'));
    await climb(page, { moves: CLIMB });
    return card(board, 'left: 16px; width: 178px; top: 36px; border-radius: 14px') + card(await cut(page, page.locator('.game .mountain')), 'right: 16px; width: 178px; top: 40px; border-radius: 14px');
  },
  rules: async (page) => {
    await page.getByRole('button', { name: 'More', exact: true }).tap();
    await page.getByRole('menuitem', { name: 'How to play' }).tap();
    await page.getByRole('button', { name: 'queen', exact: true }).tap();
    const [board, pieces] = [await page.locator('.demo .board').boundingBox(), await page.locator('.pieces').boundingBox()];
    const top = board.y + board.height / 2;
    return card(await cut(page, { x: pieces.x - 8, y: top, width: pieces.width + 16, height: pieces.y + pieces.height + 8 - top }), 'left: 24px; width: 352px; top: 0; border-radius: 0 0 18px 18px');
  },
  captured: async (page) => {
    const [board, line] = [await page.locator('.board').boundingBox(), await page.locator('.captured').boundingBox()];
    const top = board.y + board.height / 2;
    return card(await cut(page, { x: board.x, y: top, width: board.width, height: line.y + line.height - top }), 'left: 24px; width: 352px; top: 25px; border-radius: 18px');
  },
  look: async (page, dark) => {
    await page.goto(`${BASE}/g/${id}`);
    await page.getByRole('button', { name: 'You and this device' }).tap();
    await page.getByRole('button', { name: dark ? 'Dark' : 'Light', exact: true }).tap();
    return card(await cut(page, page.locator('.dialog .field')), 'left: 24px; width: 352px; top: 50%; translate: 0 -50%; border-radius: 18px; padding: 16px; box-sizing: border-box; background: ' + (dark ? '#1e2723; color: #e9eeea' : '#ffffff; color: #1d2623'));
  },
  pieces: async (page) => {
    const { x, y, width } = await page.locator('.board').boundingBox();
    const square = width / 8;
    return card(await cut(page, { x, y: y + 3 * square, width, height: 5 * square }), 'left: 24px; width: 352px; top: 15px; border-radius: 18px');
  },
  falling: async (page) => {
    await page.clock.install();
    const moves = [...CLIMB, '7', '6 6', '6'];
    const goOn = await climb(page, { moves });
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await page.clock.pauseAt(Date.now() + 5_000);
    goOn({ moves: [...moves, 'fell/1121'] });
    await page.locator('.mountain[data-busy]').waitFor();
    await page.clock.runFor(2_080); // In the middle of the fall.
    const { x, y, width } = await page.locator('.game .mountain').boundingBox();
    const [mountain, dice] = [await cut(page, { x, y, width, height: width * 0.8 }), await page.locator('.tray').boundingBox()];
    return card(mountain, 'left: 16px; width: 256px; top: 22px; border-radius: 16px') + card(await cut(page, { x: dice.x + dice.width / 2 - 130, y: dice.y + 8, width: 130, height: 66 }), 'right: 14px; width: 104px; top: 74px; border-radius: 12px 12px 0 0') + card(await cut(page, { x: dice.x + dice.width / 2, y: dice.y + 8, width: 130, height: 66 }), 'right: 14px; width: 104px; top: 126px; border-radius: 0 0 12px 12px');
  },
  climbing: async (page) => {
    await climb(page, { moves: CLIMB, dice: [4, 4, 3, 5] });
    const [mountain, one, other] = [page.locator('.game .mountain'), ...(await page.locator('.pairings button').all())];
    return card(await cut(page, mountain), 'left: 16px; width: 236px; top: 12px; border-radius: 16px') + card(await cut(page, one), 'right: 14px; width: 120px; top: 70px; border-radius: 12px') + card(await cut(page, other), 'right: 14px; width: 120px; top: 132px; border-radius: 12px');
  },
  messages: (_, dark) => lockScreen(dark, '19:42', 'Carin in #general · Friday games', 'Anyone up for a game tonight?'),
  turns: (_, dark) => lockScreen(dark, '07:58', 'Your turn against Bo', 'Bo played Ke6 · Friday games'),
  moves: async (page) => {
    await page.getByRole('button', { name: 'Both' }).tap();
    const line = page.locator('.move-line', { hasText: 'Nxf7' }).first();
    await line.evaluate((it) => { while ((it = it.previousElementSibling)) it.style.visibility = 'hidden'; });
    const { y } = await line.boundingBox();
    const chat = await cut(page, { x: 0, y: y - 14, width: 400, height: 250 });
    return card(await cut(page, page.locator('.views')), 'left: 50%; translate: -50%; top: 14px; height: 44px; border-radius: 15px') + card(chat, 'left: 24px; width: 352px; top: 70px; border-radius: 18px');
  },
  comments: async (page) => {
    const message = page.locator('.message', { hasText: 'this one' });
    const { y, height } = await message.boundingBox();
    const said = await cut(page, { x: 0, y: y - 12, width: 400, height: height + 24 });
    await message.locator('.when').tap();
    await page.locator('textarea').fill('Not for a second');
    return card(said, 'left: 24px; width: 352px; top: 42px; border-radius: 18px') + card(await cut(page, page.locator('.composer')), 'left: 24px; width: 352px; bottom: 42px; border-radius: 18px');
  },
  rewind: async (page) => {
    await page.locator('.message', { hasText: 'Surprise!' }).locator('p').tap();
    return card(await cut(page, page.locator('.game')), 'left: 50px; width: 300px; bottom: 20px; border-radius: 18px');
  },
  pointing: async (page) => {
    const message = page.locator('.message', { hasText: 'in trouble' });
    await message.locator('p').tap();
    const place = await page.locator('[data-place=d5]').boundingBox();
    const board = await cut(page, { x: place.x - 201, y: place.y - place.height, width: 352, height: 190 });
    const { y, height } = await message.boundingBox();
    const said = await cut(page, { x: 0, y: y - 8, width: 400, height: height + 16 });
    return card(board, 'left: 24px; width: 352px; top: 18px; border-radius: 18px') + card(said, 'left: 24px; width: 352px; bottom: 18px; border-radius: 18px');
  },
  managing: async (page) => {
    await signIn(page.context(), annas); // It's her group, so she sees the switches.
    await page.goto(`${BASE}/g/${id}`);
    await page.locator('.group-name').tap();
    await page.getByRole('menuitem', { name: 'Edit group' }).tap();
    await page.locator('dialog :is(header, h3, p)').evaluateAll((parts) => parts.forEach((it) => (it.style.display = 'none')));
    return card(await cut(page, page.locator('.dialog')), 'left: 40px; width: 320px; top: 50%; translate: 0 -50%; border-radius: 18px');
  },
};

/** A piece of the app: an element, or a part of the page. */
async function cut(page, what) {
  await page.waitForTimeout(400);
  return url('png', await ('x' in what ? page.screenshot({ clip: what }) : what.screenshot()));
}

// Anna plays Bo, and the pictures show what Bo sees. After the last move it's her turn.
const MOVES = 'e4 e5 Nf3 Nc6 Bc4 Nf6 Ng5 d5 exd5 Nxd5 Nxf7 Kxf7 Qf3 Ke6'.split(' ');
const { id, cookie: annas } = await post('', { group: 'Friday games', name: 'Anna' });
const anna = connect(id, annas);
const { invite } = await anna.next('welcome');
const { cookie } = await post(`/${id}/join`, { code: invite, name: 'Bo' });
const bo = connect(id, cookie);
await bo.next('welcome');
anna.send({ type: 'let-manage', member: 2, manages: true });
let table;
do {
  anna.send({ type: 'new-game', kind: 'chess', against: [2] });
  table = (await anna.next('channel')).channel;
} while (table.game.players[0] !== 1);

const say = async (who, text, about, spot) => {
  who.send({ type: 'say', channel: table.id, text, about, spot, nonce: crypto.randomUUID() });
  await anna.next('said');
};
const playTo = async (last) => {
  for (let ply = table.game.moves.length; ply < last; ply++) {
    (ply % 2 ? bo : anna).send({ type: 'move', channel: table.id, ply, move: MOVES[ply] });
    table.game = (await anna.next('game')).game;
  }
};
await playTo(10);
await say(bo, 'There, all safe now');
await playTo(11);
await say(anna, 'Surprise!');
await say(bo, 'Oh no. I did not see that coming');
await playTo(14);
await say(bo, 'My king is going for a walk');
await say(anna, 'Did you see this one coming?', 11);
await say(anna, 'This knight is in trouble', 14, 'd5');
bo.send({ type: 'read', channel: table.id });
await bo.next('read');

async function take(name, dark) {
  const colorScheme = dark ? 'dark' : 'light';
  const app = await browser.newContext({ viewport: { width: 400, height: 1100 }, isMobile: true, hasTouch: true, deviceScaleFactor: 3, colorScheme, reducedMotion: 'reduce', locale: 'en-GB', timezoneId: 'Europe/Stockholm' });
  await signIn(app, cookie);
  const page = await app.newPage();
  await page.goto(`${BASE}/g/${id}/${table.id}`);
  await page.locator('.message').first().waitFor();
  const inside = await PICTURES[name](page, dark);

  const frame = await browser.newPage({ viewport: { width: 400, height: 250 }, deviceScaleFactor: 3 });
  await frame.setContent(`<style>* { margin: 0; box-sizing: border-box } body { height: 250px; overflow: hidden; position: relative; font: 15px/1.35 system-ui, sans-serif; background: linear-gradient(160deg, #235443, #0f2b22) }</style>${inside}`);
  const smaller = await frame.evaluate(async (whole) => {
    const image = Object.assign(new Image(), { src: whole });
    await image.decode();
    const canvas = Object.assign(document.createElement('canvas'), { width: image.width, height: image.height });
    canvas.getContext('2d').drawImage(image, 0, 0);
    return canvas.toDataURL('image/webp', 0.86);
  }, url('png', await frame.screenshot()));
  const file = `public/news/${name}${dark ? '-dark' : ''}.webp`;
  const bytes = Buffer.from(smaller.split(',')[1], 'base64');
  writeFileSync(file, bytes);
  console.log(`${file}  ${Math.round(bytes.length / 1024)} kB`);
  await app.close();
}

mkdirSync('public/news', { recursive: true });
const asked = process.argv.slice(2);
const names = asked.length > 0 ? asked : Object.keys(PICTURES);
await Promise.all(names.flatMap((name) => [take(name, false), take(name, true)]));
await browser.close();
process.exit(0);
