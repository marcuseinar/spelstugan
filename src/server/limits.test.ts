import { runInDurableObject, SELF } from 'cloudflare:test';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { annasGroup, chanceGives, groupWith, ORIGIN, Phone, post } from './testing';

const [ANNA, BO] = [1, 2];
const SHARE = 2_500_000; // half of what is free in a day
const HAD_ENOUGH = 4429;
const today = () => new Date().toDateString();
const used = (id: string) => runInDurableObject(groupWith(id), (_, { storage }) => storage.kv.get<{ by: Record<number, number> }>('used')?.by ?? {});
const setUsed = (id: string, by: Record<number, number>) => runInDurableObject(groupWith(id), (_, { storage }) => storage.kv.put('used', { day: today(), by }));

afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe('what one person may ask for in a day', () => {
  it('runs out for a phone that never stops, but not for its friends, and comes back at midnight', async () => {
    const { id, anna, cookie, arrive } = await annasGroup();
    const { phone: bo } = await arrive('Bo');
    chanceGives(1); // Now all of it is written down, and even the smallest thing counts as a whole step.
    for (let times = 0; times < 600; times++) anna.send({ type: 'typing', channel: 1 });
    expect(await anna.closed).toBe(HAD_ENOUGH);
    expect(await (await Phone.open(id, cookie)).closed).toBe(HAD_ENOUGH);
    expect((await bo.say('Is Anna gone?')).member).toBe(BO);

    vi.setSystemTime(Date.now() + 24 * 60 * 60_000);
    expect((await (await Phone.open(id, cookie)).next('welcome')).you).toBe(ANNA);
  });

  it('lasts for many lively evenings', async () => {
    const { id, anna, arrive } = await annasGroup();
    const { cookie } = await arrive('Bo');
    await runInDurableObject(groupWith(id), (_, { storage: { sql } }) => {
      for (let one = 0; one < 2_000; one++) sql.exec('INSERT INTO messages (channel, member, text, at, nonce) VALUES (1, 1, ?, 0, ?)', `Message ${one}`, `old ${one}`);
    });
    for (let opened = 0; opened < 30; opened++) {
      const bo = await Phone.open(id, cookie);
      for (let conversation = 0; conversation < 8; conversation++) {
        bo.send({ type: 'history', channel: 1 });
        await bo.next('history');
      }
      for (let move = 0; move < 10; move++) bo.send({ type: 'point', channel: 1, ply: 0, spot: 'e4' });
      bo.send({ type: 'read', channel: 1 });
      await bo.next('read');
    }
    await anna.say('Good night');
    expect((await used(id))[BO] ?? 0).toBeLessThan(SHARE / 10);
  });

  it('depends on what is read and written, and not on how often they ask', async () => {
    const { id, anna } = await annasGroup();
    await runInDurableObject(groupWith(id), (_, { storage: { sql } }) => {
      for (let one = 0; one < 50; one++) sql.exec("INSERT INTO messages (channel, member, text, at, nonce) VALUES (1, 1, 'Hi', 0, ?)", `old ${one}`);
    });
    await setUsed(id, {});
    chanceGives(100); // Only what costs as much as 100 rows is written down.
    for (let times = 0; times < 100; times++) anna.send({ type: 'typing', channel: 1 });
    anna.send({ type: 'history', channel: 2 }); // Nothing is there.
    await anna.next('history');
    expect(await used(id)).toEqual({});
    anna.send({ type: 'history', channel: 1 });
    expect((await anna.next('history')).messages).toHaveLength(50);
    expect(await used(id)).toEqual({ [ANNA]: 5_000 });
    anna.send({ type: 'device-code' }); // Reads next to nothing, but writes.
    await anna.next('device-code');
    expect(await used(id)).toEqual({ [ANNA]: 10_000 });
  });
});

it('starts no more groups on a day when far too many were started', async () => {
  const start = () => post('/api/groups', { group: 'One more', name: 'Eve' });
  await setUsed('new groups', { 0: SHARE });
  const refused = await start();
  expect([refused.status, await refused.json()]).toEqual([429, { reason: 'Too many groups were started today. Try again tomorrow.' }]);

  await setUsed('new groups', {});
  chanceGives(1);
  expect((await start()).status).toBe(200);
  expect(await used('new groups')).toEqual({ 0: 5_000 });
});

it('stops reading what is sent along when it is too much', async () => {
  let parts = 0;
  const endless = new ReadableStream({
    pull(out) {
      out.enqueue(new Uint8Array(1_000).fill(32));
      if (++parts === 5_000) out.close();
    },
  });
  expect((await SELF.fetch(`${ORIGIN}/api/groups`, { method: 'POST', headers: { origin: ORIGIN }, body: endless })).status).toBe(400);
  expect(parts).toBeLessThan(100);
});
