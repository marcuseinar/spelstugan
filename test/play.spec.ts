import type { Browser, BrowserContext, Locator, Page } from '@playwright/test';
import { devices, expect, test } from '@playwright/test';
import { connect, post, signIn } from '../tools/friends.mjs';

const tap = (page: Page, name: string | RegExp) => page.getByRole('button', { name, exact: true }).tap();
const reads = (page: Page, text: string | RegExp) => expect(page.getByText(text).first()).toBeVisible();

async function startTable(page: Page, game: string, friend: string, ...time: string[]): Promise<void> {
  await tap(page, 'New table');
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('button', { name: game }).tap();
  for (const choice of time) await dialog.getByRole('button', { name: choice, exact: true }).tap();
  await dialog.getByRole('button', { name: friend }).tap();
}

async function write(page: Page, text: string): Promise<void> {
  await page.getByPlaceholder('Say something').fill(text);
  await tap(page, 'Send');
}

async function slide(page: Page, from: string, to: string): Promise<void> {
  await page.locator(`[data-place=${from}]`).tap();
  await page.locator(`[data-place=${to}]`).tap();
}

async function movePiece(page: Page, from: string, to: string): Promise<void> {
  await reads(page, 'Your turn');
  await slide(page, from, to);
  await expect(page.getByText('Your turn')).toBeHidden();
}

/** What goes wrong in someone's browser, now and from here on. */
function complaintsOf(...phones: Page[]): readonly string[] {
  const errors: string[] = [];
  const complain = (text: string): void => {
    if (text.includes('interactive-widget')) return; // A word in index.html that Safari doesn't know. It says so, and goes on.
    console.log(`The browser says: ${text}`); // Often why a button never comes, and we get no further than that.
    errors.push(text);
  };
  for (const phone of phones) {
    phone.on('pageerror', (error) => complain(error.message));
    phone.on('console', (message) => message.type() === 'error' && complain(message.text()));
  }
  return errors;
}

async function giveUp(page: Page, name = 'Give up'): Promise<void> {
  await tap(page, 'More');
  await page.getByRole('menuitem', { name }).tap();
  await page.getByRole('dialog').getByRole('button', { name }).tap();
}

/** Nobody falls on the first roll of the first turns: every trail is still free. */
async function climbOnce(page: Page): Promise<void> {
  await tap(page, 'Roll the dice');
  await page.getByRole('button', { name: /^Climb/ }).first().tap();
  await tap(page, 'Anchor and stop');
}

const { defaultBrowserType: _, deviceScaleFactor: __, ...ANDROID } = devices['Pixel 7']!;

/** Anna and Bo sit down at a new table, each with a phone of their own. Whoever begins comes first. */
async function sitDown(anna: Page, browser: Browser, game: string): Promise<{ first: Page; second: Page; errors: readonly string[] }> {
  const bo = await (await browser.newContext(ANDROID)).newPage();
  const errors = complaintsOf(anna, bo);
  const { id, cookie: annas } = await post('', { group: 'Friday games', name: 'Anna' });
  const { invite } = await connect(id, annas).next('welcome');
  const { cookie: bos } = await post(`/${id}/join`, { code: invite, name: 'Bo' });
  await signIn(anna.context(), annas);
  await signIn(bo.context(), bos);
  await anna.goto(`/g/${id}`);
  await startTable(anna, game, 'Bo');
  await tap(anna, `Play ${game} with Bo`);
  await bo.goto(`/g/${id}`);
  await bo.getByRole('button', { name: /to move|first move/ }).tap();
  await reads(anna, /Your turn|Bo to move/);
  const [first, second] = (await anna.getByText('Your turn').isVisible()) ? [anna, bo] : [bo, anna];
  return { first, second, errors };
}

/** Where only your card lets you build in Bygden. */
const free = (page: Page) => page.getByRole('button', { name: /^(grass|forest|desert|flowers|canyon) [A-T]\d+$/ });
/** Taps something on the map of Bygden until that has worked. On the whole map the first tap only comes closer. From nearby, the place can be out of sight. */
async function touch(page: Page, place: Locator, works: () => Promise<void>): Promise<void> {
  const whole = page.getByRole('button', { name: 'See the whole map' });
  await expect(async () => {
    if (await whole.isHidden()) {
      await place.tap({ timeout: 2000 });
      await expect(whole).toBeVisible({ timeout: 2000 });
    }
    await place.tap({ timeout: 1000 }).catch(() => works().catch(() => whole.tap())); // On a slow computer it can have worked although the tap took too long.
    await works();
  }).toPass();
}
async function build(page: Page, place = free(page).first()): Promise<void> {
  const houses = page.locator('.map .house');
  const before = await houses.count();
  await touch(page, place, () => expect(houses).toHaveCount(before + 1, { timeout: 1500 }));
}

test('two friends meet, and play chess and Toppstugan', async ({ page: anna, browser }) => {
  const bo = await (await browser.newContext(ANDROID)).newPage();
  const errors = complaintsOf(anna, bo);

  await anna.goto('/');
  await anna.getByLabel('What is the group called?').fill('Friday games');
  await anna.getByLabel('Your name').fill('Anna');
  await tap(anna, 'Start group');
  await anna.getByRole('button', { name: 'Invite friends' }).first().tap();
  await bo.goto(await anna.getByLabel('Link').inputValue());
  await bo.getByLabel('Your name').fill('Bo');
  await tap(bo, 'Join the group');
  await tap(anna, 'Close');

  await tap(anna, 'You and this device');
  await anna.locator('input[type=file]').setInputFiles('tools/photos/cat.jpg');
  await tap(anna, 'Use this picture');
  await expect(anna.getByRole('button', { name: 'Remove' })).toBeVisible();
  await tap(anna, 'Close');
  const annasFace = bo.locator('.windows img');
  await expect(annasFace).toHaveCount(1);
  await expect.poll(() => annasFace.evaluate((it: HTMLImageElement) => it.naturalWidth)).toBe(256);

  await startTable(anna, 'Chess', 'Bo');
  await bo.getByRole('button', { name: /to move|first move/ }).tap();
  await reads(anna, /Your turn|Bo to move/);
  const [white, black] = (await anna.getByText('Your turn').isVisible()) ? [anna, bo] : [bo, anna];
  await movePiece(white, 'f2', 'f3');
  await movePiece(black, 'e7', 'e5');

  // Black plans while waiting, and White plays right into it.
  await slide(black, 'g2', 'g4');
  await slide(black, 'd8', 'h4');
  await reads(black, 'Checkmate');
  await tap(black, 'Done');
  await expect(white.locator('[data-place=g4] .piece')).toHaveCount(0);
  await movePiece(white, 'g2', 'g4');
  await black.reload();
  await tap(black, 'Your plan');
  await expect(black.locator('.line')).toHaveText(/2…Qh4#/);
  await tap(black, 'Make your move');
  await movePiece(black, 'd8', 'h4');
  await reads(black, 'You won by checkmate');
  await reads(white, /(Anna|Bo) won by checkmate/);
  await write(white, 'That was quick');
  await reads(black, 'That was quick');

  // What you have half-written is still there when the app starts again, and you go on after it.
  const field = black.getByPlaceholder('Say something');
  await field.fill('Too qu');
  await black.reload();
  await expect(field).toHaveValue('Too qu');
  await field.focus();
  await black.keyboard.type('ick');
  await tap(black, 'Send');
  await reads(white, 'Too quick');
  await expect(field).toHaveValue('');

  for (let i = 0; i < 2; i++) await tap(white, 'Back one move');
  await slide(white, 'e2', 'e4');
  await tap(white, 'Show friends');
  await white.getByPlaceholder('What is your idea?').fill('This was safer');
  await tap(white, 'Send');
  await reads(white, /(Anna|Bo) won by checkmate/);
  await black.getByRole('button', { name: 'What if, after e5' }).tap();
  await reads(black, /(Anna|Bo)'s idea/);
  await expect(black.locator('[data-place=e4] .piece')).toBeVisible();
  await tap(black, 'Done');

  // A rematch at the same table: the chat stays, and the game before it can still be looked at.
  await tap(white, 'Rematch');
  await reads(white, /Waiting for (Anna|Bo)/);
  await reads(black, /(Anna|Bo) wants a rematch/);
  await field.fill('Here we go');
  await tap(black, 'Rematch');
  await reads(black, 'Your turn'); // The other one begins now.
  await expect(field).toHaveValue('Here we go');
  await reads(white, 'Too quick');
  await tap(white, /won by checkmate/);
  await reads(white, 'What if');
  await tap(white, 'To the rematch');
  await reads(white, /(Anna|Bo) to move/);

  // With auto rematch on for both, giving up leads straight to the next.
  for (const phone of [black, white]) {
    await tap(phone, 'More');
    await phone.getByRole('menuitemcheckbox', { name: 'Auto rematch' }).tap();
    await expect(phone.getByRole('menuitemcheckbox', { name: 'Auto rematch' })).toBeChecked();
    await phone.keyboard.press('Escape');
  }
  await giveUp(black, 'Resign');
  await reads(white, 'Your turn');
  await expect(white.getByRole('button', { name: 'You won by resignation' })).toBeVisible();
  await tap(white, 'More');
  await white.getByRole('menuitemcheckbox', { name: 'Auto rematch' }).tap(); // Off again, so that it ends here.
  await white.keyboard.press('Escape');
  await giveUp(white, 'Resign');
  await reads(white, /(Anna|Bo) wants a rematch/);

  await tap(bo, 'Back');
  await startTable(bo, 'Toppstugan', 'Anna', 'No time limit', '5 min', 'Strict');
  await tap(bo, 'Play Toppstugan with Anna');
  await tap(anna, 'Back');
  await anna.getByRole('button', { name: /to move|first move/ }).tap();
  await reads(anna, /Your turn|Bo to move/);
  const [first, second] = (await anna.getByText('Your turn').isVisible()) ? [anna, bo] : [bo, anna];
  await climbOnce(first);
  await reads(first, 'Clock waits'); // Until everyone has had a turn.
  await climbOnce(second);
  await reads(first, 'Your turn');
  await expect(first.getByLabel('Clocks')).toHaveText(/^You4:5\d(Anna|Bo)5:00$/);
  await giveUp(first);
  await reads(second, 'You won as the last one on the mountain');

  expect(errors).toEqual([]);
});

test('two friends travel by train, and only see what the other has when it is over', async ({ page: anna, browser }) => {
  const { first, second, errors } = await sitDown(anna, browser, 'Tågluff');
  const friend = /^(Anna|Bo):/;
  const tripsOf = (page: Page) => page.getByRole('group', { name: 'Trips', exact: true }).getByRole('button');

  for (const phone of [first, second]) {
    const offered = phone.getByRole('group', { name: 'Trips to choose from' }).getByRole('button');
    await expect(offered).toHaveCount(3);
    await offered.first().tap();
    await expect(phone.getByRole('button', { name: 'Keep 1' })).toBeDisabled();
    await offered.last().tap();
    await tap(phone, 'Keep 2');
    await expect(tripsOf(phone)).toHaveCount(2);
    await tap(phone, 'Take a card from the pile');
    await reads(phone, 'Take one more card');
    await tap(phone, 'Take a card from the pile');
    await expect(phone.getByText('Your turn')).toBeHidden();
  }
  for (const phone of [first, second]) {
    await reads(phone, 'Your turn');
    await phone.locator('.track[tabindex="0"][aria-label*=", 1 "]').first().tap(); // Every colour has a track with a single space.
    await tap(phone, 'Lay it');
    await expect(phone.getByText('Your turn')).toBeHidden(); // One track is a whole turn.
    for (const step of ['Back one move', 'Back to now']) await tap(phone, step); // The track is no longer picked, or there would be no such buttons.
  }
  await reads(first, 'Your turn');
  await expect(second.getByRole('button', { name: friend })).toHaveAccessibleName(/: 1 points, 17 pieces of track left, 5 cards, 2 trips$/);
  await second.getByRole('button', { name: friend }).tap();
  await expect(second.getByLabel('Your hand')).toBeVisible();

  await giveUp(first);
  await reads(second, 'You won as the last one travelling');
  await second.getByRole('button', { name: friend }).tap();
  await reads(second, /(Anna|Bo) got 1 for tracks/);
  await expect(tripsOf(second)).toHaveCount(2);

  expect(errors).toEqual([]);
});

test('two friends build houses in the countryside', async ({ page: anna, browser }) => {
  const { first, second, errors } = await sitDown(anna, browser, 'Bygden');
  const castles = second.getByRole('row', { name: /^Castles 3 points for each castle that you have a house beside\. \d+ \d+$/ });
  await expect(castles).toBeInViewport(); // Everyone's first turn begins with what gives points.
  for (const phone of [first, second]) {
    await reads(phone, 'Your turn');
    await phone.getByRole('button', { name: /^Your card: 3 houses / }).tap({ trial: true }); // In sight, also while the points lie over the map.
    await tap(phone, 'What gives points');
    await expect(phone.getByRole('row', { name: /^Castles/ })).not.toBeInViewport();
    for (const more of ['2 more', '1 more']) {
      await build(phone);
      await reads(phone, more);
      await expect(phone.getByRole('button', { name: `Your card: ${more}` })).toBeVisible();
    }
    await tap(phone, 'Undo');
    await reads(phone, '2 more');
    const { x, y, width, height } = (await phone.locator('.map').boundingBox())!;
    await phone.mouse.move(x + width / 2, y + height / 2);
    await phone.mouse.down();
    await phone.mouse.move(x + width / 2 - 90, y + height / 2 - 60, { steps: 5 }); // You can drag the map without building anything.
    await phone.mouse.up();
    await reads(phone, '2 more');
    await tap(phone, 'See the whole map');
    await build(phone, free(phone).last());
    await build(phone);
    await expect(free(phone)).toHaveCount(0);
    await tap(phone, 'Done');
    await expect(phone.getByText('Your turn')).toBeHidden();
  }
  for (const phone of [first, second]) await expect(phone.locator('.map .house')).toHaveCount(6);
  await expect(castles).not.toBeInViewport();
  await tap(second, 'What gives points');
  await expect(castles).toBeInViewport();
  await tap(second, 'What gives points');

  await giveUp(first);
  await reads(second, 'You won as the last one in the village');
  await expect(second.getByRole('row', { name: /^Castles \d+ \d+$/ })).toBeInViewport();
  expect(errors).toEqual([]);
});

/** Anna, Bo's friend, is in the middle of a game in Bygden on this phone. She has a farm, a paddock and a harbour, and a card with grass. Returns the moves she sends. */
async function annaBuilds(page: Page, context: BrowserContext): Promise<readonly string[]> {
  const { id, cookie } = await post('', { group: 'Friday games', name: 'Anna' });
  const anna = connect(id, cookie);
  const { invite } = await anna.next('welcome');
  await post(`/${id}/join`, { code: invite, name: 'Bo' });
  anna.send({ type: 'new-game', kind: 'village', against: [2] });
  const { channel } = await anna.next('channel');
  await signIn(context, cookie);
  const later = { players: [1, 2], start: 'farm barn paddock harbour:rows town street/desert/flowers', moves: ['desert D11 C11 B11/canyon', 'flowers E3 F3 G3/canyon', 'canyon L14 M14 M13 paddock D11-E9/grass', 'canyon Q17 P18 P16/canyon'] };
  const sent: string[] = [];
  await page.routeWebSocket(/live/, (phone) => {
    const server = phone.connectToServer();
    phone.onMessage((data) => void (String(data).includes('"type":"move"') ? sent.push(JSON.parse(String(data)).move) : server.send(data)));
    server.onMessage((data) => {
      if (!String(data).includes('"type":"welcome"')) return phone.send(data);
      const event = JSON.parse(String(data));
      Object.assign(event.channels.find((one: { id: number }) => one.id === channel.id).game, later);
      phone.send(JSON.stringify(event));
    });
  });
  await page.goto(`/g/${id}/${channel.id}`);
  await reads(page, 'Your turn');
  return sent;
}

test('a ring asks with what you build or move a house, when there is more than one way', async ({ page, context }) => {
  const sent = await annaBuilds(page, context);
  const there = (name: string) => () => expect(page.getByRole('button', { name, exact: true })).toBeVisible({ timeout: 1500 });

  await touch(page, page.getByRole('button', { name: 'grass E10, with your card or farm' }), there('Your card'));
  await tap(page, 'Your farm');
  await touch(page, page.getByRole('button', { name: 'Move your house on E9' }), there('Your harbour'));
  await tap(page, 'Your paddock');
  await reads(page, 'move it two steps, straight');
  await touch(page, page.getByRole('button', { name: 'grass F11, with your paddock' }), there('Move your house on F11'));
  for (const more of ['3 more', '2 more', '1 more']) {
    await reads(page, `${more} on the grass`);
    await build(page);
  }
  await reads(page, 'Move a house, or finish'); // The harbour is still to be used.
  await touch(page, page.getByRole('button', { name: 'Move your house on C11' }), there('lake D10, with your harbour'));
  await touch(page, page.getByRole('button', { name: 'lake D10, with your harbour' }), () => expect(page.getByText('You lose a paddock for good')).toBeVisible({ timeout: 1500 })); // No other house of hers stands beside it.
  await tap(page, 'Done');
  expect(sent).toEqual([expect.stringMatching(/^grass farm E10 paddock E9-F11( [A-T]\d+){3} harbour C11-D10$/)]);
});

test('the log has every action of a turn, and leads to where it was done', async ({ page, context }) => {
  await annaBuilds(page, context);
  const wholeMap = page.getByRole('button', { name: 'See the whole map' });
  await expect(wholeMap).toBeVisible(); // On your turn you see the places where you can build from nearby.
  await tap(page, 'Moves');
  await tap(page, 'paddock got a farm');
  await reads(page, 'You used a paddock and got a farm');
  await expect(page.locator('.country .moved')).toHaveCount(1); // Where the house came from.
  await tap(page, 'Back one move');
  await reads(page, 'You built in the canyon and got a harbour');
  await expect(page.locator('.country .moved')).toHaveCount(0);
  await wholeMap.tap();
  await expect(wholeMap).toBeHidden();
  await tap(page, 'Forward one move');
  await reads(page, 'You used a paddock and got a farm');
  await expect(wholeMap).toBeHidden(); // You asked for that, so it stays.
  await tap(page, 'Forward one move');
  await reads(page, 'Your turn');
  await expect(wholeMap).toBeVisible();
});

/** Anna is signed in on this phone, and at each of these tables she begins. */
async function annaBegins(context: BrowserContext, ...kinds: string[]): Promise<{ anna: ReturnType<typeof connect>; group: string; tables: string[] }> {
  const { id, cookie } = await post('', { group: 'Friday games', name: 'Anna' });
  const anna = connect(id, cookie);
  const { invite } = await anna.next('welcome');
  await post(`/${id}/join`, { code: invite, name: 'Bo' });
  await signIn(context, cookie);
  const tables: string[] = [];
  while (tables.length < kinds.length) {
    anna.send({ type: 'new-game', kind: kinds[tables.length], against: [2] });
    const { channel } = await anna.next('channel');
    if (channel.game.players[0] === 1) tables.push(`/g/${id}/${channel.id}`);
  }
  return { anna, group: `/g/${id}`, tables };
}

test('who knows a game can turn off its tips, and still sees what to do', async ({ page, context }) => {
  const { tables: [rails, village] } = await annaBegins(context, 'rails', 'village');
  const withoutTips = async (tip: string | RegExp): Promise<void> => {
    await reads(page, tip);
    await tap(page, 'More');
    await page.getByRole('menuitem', { name: 'Settings' }).tap();
    await page.getByRole('switch', { name: 'Tips' }).tap();
    await tap(page, 'Close');
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(page.getByText(tip)).toHaveCount(0);
    await reads(page, 'Your turn');
  };
  await page.goto(rails!);
  await withoutTips('Keep at least two trips');

  await page.goto(village!);
  await tap(page, 'What gives points');
  await expect(page.getByRole('row', { name: /^Castles/ })).not.toBeInViewport();
  const castle = async (): Promise<void> => {
    const { x, y, width, height } = (await page.locator('.map [data-place^=castle]').first().boundingBox())!;
    await page.touchscreen.tap(x + width / 2, y + height / 2);
  };
  const says = page.getByRole('status').filter({ hasText: '3 points for each castle' });
  await castle();
  await expect(says).toBeVisible();
  await tap(page, 'Close');
  await withoutTips(/^Build 3 houses /);
  await castle();
  await expect(page.getByRole('button', { name: 'See the whole map' })).toBeVisible(); // Like a tap anywhere else.
  await expect(says).toHaveCount(0);
  await expect(page.getByRole('button', { name: /^Your card: 3 houses / })).toBeVisible();
  for (let house = 0; house < 3; house++) await build(page);
  await reads(page, 'Your turn');
  await tap(page, 'Done');
  await expect(page.getByText('Your turn')).toBeHidden();
});

test('a move that gets lost on the way goes again by itself, in every game', async ({ page, context }) => {
  const { anna, group, tables: [chess, climb, rails, village] } = await annaBegins(context, 'chess', 'climb', 'rails', 'village');
  let dead = false; // Like a phone in a tunnel: it takes what you send, and nobody gets it.
  await page.routeWebSocket(/live/, (phone) => {
    if (dead) return void phone.close();
    const server = phone.connectToServer();
    phone.onMessage((data) => void (dead || server.send(data)));
    server.onMessage((data) => void (dead || phone.send(data)));
  });

  await page.goto(chess!);
  await reads(page, 'Your turn');
  dead = true;
  await slide(page, 'e2', 'e4');
  await reads(page, 'Sending your move');
  await expect(page.locator('[data-place=e4] .piece')).toBeVisible();
  dead = false;
  await reads(page, 'Bo to move');
  expect((await anna.next('game')).game.moves).toEqual(['e4']);

  // Closing the app before the move has gone loses nothing either.
  await page.goto(climb!);
  await reads(page, 'Your turn');
  dead = true;
  await tap(page, 'Roll the dice');
  await reads(page, 'Sending your move');
  await page.goto(rails!);
  for (const trip of [0, 2]) await page.getByRole('group', { name: 'Trips to choose from' }).getByRole('button').nth(trip).tap();
  await tap(page, 'Keep 2');
  await reads(page, 'Sending your move');
  await page.goto(village!);
  await tap(page, 'What gives points');
  for (let house = 0; house < 3; house++) await build(page);
  await tap(page, 'Done');
  await reads(page, 'Sending your move');
  await page.goto(group);
  await expect(page.getByText('Sending your move')).toHaveCount(3);
  dead = false;
  await expect(page.getByText('Sending your move')).toHaveCount(0);
  expect((await anna.next('game')).game).toMatchObject({ kind: 'climb', dice: expect.anything() });
  expect((await anna.next('game')).game).toMatchObject({ kind: 'rails', moves: [expect.stringContaining('kept 2')] });
  expect((await anna.next('game')).game).toMatchObject({ kind: 'village', moves: [expect.stringMatching(/^\w+( [A-T]\d+){3}\/\w+$/)] });
});

test('a message stays with the board you see when you begin to write it', async ({ page, context }) => {
  const { id, cookie } = await post('', { group: 'Friday games', name: 'Anna' });
  const anna = connect(id, cookie);
  const { invite } = await anna.next('welcome');
  const bo = connect(id, (await post(`/${id}/join`, { code: invite, name: 'Bo' })).cookie);
  let channel;
  do {
    anna.send({ type: 'new-game', kind: 'chess', against: [2] });
    ({ channel } = await anna.next('channel'));
  } while (channel.game.players[0] !== 1);
  const play = async (who: typeof anna, ply: number, move: string): Promise<void> => {
    who.send({ type: 'move', channel: channel.id, ply, move });
    await anna.next('game');
  };
  await play(anna, 0, 'e4');
  await signIn(context, cookie);
  await page.goto(`/g/${id}/${channel.id}`);
  await reads(page, 'Bo to move');
  const [field, tag] = [page.locator('.composer textarea'), page.locator('.composer .about')];
  const said = async (): Promise<unknown> => {
    await tap(page, 'Send');
    const { about, ply } = (await anna.next('said')).message;
    return [about, ply];
  };

  await field.fill('Dinner at seven?');
  await expect(tag).toHaveCount(0); // There is nothing to choose.
  expect(await said()).toEqual([1, 1]);
  await expect(page.locator('.message .when')).toHaveCount(0);

  // Bo plays while Anna writes.
  await field.fill('My pawn');
  await play(bo, 1, 'e5');
  await expect(tag).toHaveText('On e4');
  await expect(tag).toHaveAttribute('aria-pressed', 'true');
  expect(await said()).toEqual([1, 2]);
  await expect(page.getByRole('button', { name: /^A comment/ })).toHaveText('On e4');
  await expect(tag).toHaveCount(0);

  // Switched off, it goes with the latest move. Looking at another one switches it on again.
  await tap(page, 'Back one move');
  await tag.tap();
  await expect(tag).toHaveAttribute('aria-pressed', 'false');
  await field.fill('Your pawn');
  expect(await said()).toEqual([null, 2]);
  await tap(page, 'Make your move');
  await tap(page, 'Back one move');
  await expect(tag).toHaveAttribute('aria-pressed', 'true');
  await tap(page, 'Make your move');

  // Without a word there is nothing to hold on to.
  await field.fill('Never mind');
  await field.fill('');
  await play(anna, 2, 'Nf3');
  await reads(page, 'Bo to move');
  await expect(tag).toHaveCount(0);
});

test('a table that breaks takes nothing else with it', async ({ page, context }) => {
  const { id, cookie } = await post('', { group: 'Friday games', name: 'Anna' });
  const anna = connect(id, cookie);
  const { invite } = await anna.next('welcome');
  await post(`/${id}/join`, { code: invite, name: 'Bo' });
  anna.send({ type: 'new-game', kind: 'chess', against: [2] });
  const { channel } = await anna.next('channel');
  await signIn(context, cookie);

  let damage: [string, string] = ['"moves":[]', '"moves":["e9"]'];
  await page.routeWebSocket(/live/, (phone) => {
    phone.connectToServer().onMessage((data) => phone.send(String(data).replace(...damage)));
  });
  await page.goto(`/g/${id}/${channel.id}`);
  await reads(page, "This board can't be shown right now");
  await reads(page, 'send a picture of it'); // Nobody hears of it by themselves here.
  await write(page, 'Can you see the board?');
  expect((await anna.next('said')).message.text).toBe('Can you see the board?');
  await tap(page, 'Back');
  await page.getByRole('button', { name: /^Bo/ }).last().tap();
  await reads(page, "This board can't be shown right now");

  // Something worse, that the app can't work around. This time somebody hears of it.
  const reports: unknown[] = [];
  await page.route('**/api/groups/trouble', async (route) => {
    reports.push(route.request().postDataJSON());
    await route.fulfill({ json: { sent: 'All that we were told' } });
  });
  damage = ['"kind":"chess"', '"kind":"unheard of"'];
  await page.reload();
  await reads(page, 'Something went wrong');
  await page.getByText('What was sent').tap();
  await reads(page, 'All that we were told');
  expect(reports.at(-1)).toEqual({ what: 'The whole app stopped', error: expect.stringMatching(/^TypeError: /), where: expect.stringMatching(/^\d+:\d+, /), version: expect.stringMatching(/^\w{7,}: ./) });
  expect(JSON.stringify(reports, (key, value) => (key === 'version' ? '' : value))).not.toMatch(/e9|Bo|see the board/); // A version can have an e9 of its own.

  // Once that is mended, nothing the phone has kept is in the way.
  damage = ['', ''];
  await tap(page, 'Start again');
  await reads(page, 'For you');
  await page.goto(`/g/${id}/${channel.id}`);
  await expect(page.getByRole('group', { name: 'Chess board' })).toBeVisible();
});
