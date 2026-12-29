import { describe, expect, it } from 'vitest';
import type { Game } from '../shared/game';
import { giveUp, newGame, play } from '../shared/game';
import type { GroupEvent, Message } from '../shared/protocol';
import type { GroupState, LocalEvent, Moving } from './state';
import { pack, unpack } from './kept';
import { EMPTY, isSending, isYourTurn, reduce, titleOf, writingIn } from './state';

const message = (id: number, member = 2): Message => ({ id, channel: 1, member, text: `Message ${id}`, at: id, ply: null, about: null, spot: null, line: null, replyTo: null, reactions: [] });
const said = (id: number, member = 2, nonce = `n${id}`): GroupEvent => ({ type: 'said', message: message(id, member), nonce });
const page = (ids: number[], before?: number): GroupEvent => ({
  type: 'history', channel: 1, more: true, messages: ids.map((id) => message(id)), ...(before === undefined ? {} : { before }),
});

const welcome: GroupEvent = {
  type: 'welcome', version: 10, now: 0, you: 1, name: 'Friday games', invite: 'abc', online: [1], owner: 1, managers: [],
  members: [{ id: 1, name: 'Anna' }, { id: 2, name: 'Bo' }],
  channels: [
    { id: 1, name: 'general', unread: 0, read: 0, game: null, last: null },
    { id: 2, name: '', unread: 0, read: 0, game: newGame('chess', [2, 1]), last: null },
  ],
};

const after = (...events: (GroupEvent | LocalEvent)[]): GroupState => [welcome, ...events].reduce(reduce, EMPTY);
const shown = (state: GroupState) => state.threads[1]?.messages.map(({ id }) => id);

describe('what a phone shows', () => {
  it('adds new messages to the end, once each', () => {
    expect(shown(after(page([1, 2]), said(3), said(3)))).toEqual([1, 2, 3]);
  });

  it('puts earlier messages before the ones already there', () => {
    expect(shown(after(page([5, 6]), said(7), page([3, 4], 5)))).toEqual([3, 4, 5, 6, 7]);
  });

  it('counts unread messages from others, not your own', () => {
    expect(after(said(1), said(2)).channels[0]?.unread).toBe(2);
    expect(after(said(1, 1)).channels[0]?.unread).toBe(0);
    expect(after(said(1), said(2, 1)).channels[0]?.unread).toBe(1); // Yours doesn't count, and doesn't mean you saw the first.
    expect(after(said(1), { type: 'read', channel: 1 }).channels[0]?.unread).toBe(0);
  });

  it('keeps what you wrote until the server has it, also across a lost connection', () => {
    const waiting = after({ type: 'saying', pending: { channel: 1, text: 'Hi', nonce: 'x', replyTo: null, about: null, spot: null, line: null } }, { type: 'disconnected' }, welcome);
    expect(waiting.pending).toHaveLength(1);
    // Someone else's message can't confirm yours, even with the same nonce.
    expect(reduce(waiting, said(1, 2, 'x')).pending).toHaveLength(1);
    expect(reduce(waiting, said(1, 1, 'x')).pending).toHaveLength(0);
  });

  it('knows an old message when it hears of it again after a lost connection', () => {
    const [channel] = after(said(1), { type: 'read', channel: 1 }, said(2, 1), said(3, 1), said(2, 1)).channels;
    expect(channel).toMatchObject({ last: { id: 3 }, read: 3, unread: 0 });
  });

  it('no longer counts an unread message once it is deleted', () => {
    const deleted = (member: number, ...messages: number[]): GroupEvent => ({ type: 'deleted', channel: 1, member, messages, last: null });
    const unread = (...events: GroupEvent[]) => after(said(1), { type: 'read', channel: 1 }, said(2), said(3), said(4, 1), ...events).channels[0]?.unread;
    expect([unread(), unread(deleted(2, 3)), unread(deleted(2, 2, 3)), unread(deleted(2, 1)), unread(deleted(1, 4))]).toEqual([2, 1, 0, 2, 2]);
  });

  it('marks a refused message instead of losing it', () => {
    const state = after({ type: 'saying', pending: { channel: 1, text: 'Hi', nonce: 'x', replyTo: null, about: null, spot: null, line: null } }, { type: 'refused', reason: 'Slow down', nonce: 'x' });
    expect(state.pending[0]?.refused).toBe('Slow down');
    expect(state.notice).toBeNull();
  });

  it('calls a game by who you play, and knows when it is your turn', () => {
    const [before, game] = [after(), play(newGame('chess', [2, 1]), 2, 'e4')!];
    expect(titleOf(before, before.channels[1]!)).toBe('Bo');
    expect(isYourTurn(before, before.channels[1]!)).toBe(false);
    expect(isYourTurn(before, reduce(before, { type: 'game', channel: 2, game }).channels[1]!)).toBe(true);
  });

  it('keeps your move until the server has it, also across a lost connection', () => {
    const now = (game: Game): GroupEvent => ({ type: 'game', channel: 2, game });
    const back = (game: Game): GroupEvent => ({ ...welcome, channels: [{ id: 2, name: '', unread: 0, read: 0, game, last: null }] });
    const first = play(newGame('chess', [2, 1]), 2, 'e4')!;
    const waiting = after(now(first), { type: 'moving', moving: { channel: 2, move: 'e5', ply: 1, thrown: false } }, { type: 'disconnected' });
    const left = (event: GroupEvent) => reduce(waiting, event).moving.map(({ move }) => move);
    expect([left(back(first)), left(now({ ...first, since: 5 })), left(said(1))]).toEqual([['e5'], ['e5'], ['e5']]); // More time, or a message, changes nothing.
    expect([left(back(play(first, 1, 'e5')!)), left(now(play(first, 1, 'e5')!))]).toEqual([[], []]);
    expect([left(now(play(first, 1, 'c5')!)), left(now(giveUp(first, 1, 'time')!)), left(welcome)]).toEqual([[], [], []]); // Too late.
    expect([left({ type: 'refused', reason: 'No' }), left({ type: 'refused', reason: 'No', nonce: 'x' })]).toEqual([[], ['e5']]); // The second was about a message.
  });

  it('keeps a throw until the dice have landed, and what you do with them until that is done', () => {
    const now = (game: Game): GroupEvent => ({ type: 'game', channel: 2, game });
    const start = newGame('climb', [1, 2]);
    const landed = play(start, 1, 'roll', () => 1)!;
    const waiting = (game: Game, move: string) => after(now(game), { type: 'moving', moving: { channel: 2, move, ply: 0, thrown: game.dice !== undefined } });
    const left = (state: GroupState, game: Game) => reduce(state, now(game)).moving.length;
    expect([left(waiting(start, 'roll'), start), left(waiting(start, 'roll'), landed)]).toEqual([1, 0]);
    expect([left(waiting(landed, '2 2'), landed), left(waiting(landed, '2 2'), play(landed, 1, '2 2')!)]).toEqual([1, 0]);
  });

  it('says so when a move takes a while to get there, and then it is no longer your turn', () => {
    const moving: Moving = { channel: 2, move: 'e5', ply: 1, thrown: false };
    const moved = after({ type: 'game', channel: 2, game: play(newGame('chess', [2, 1]), 2, 'e4')! }, { type: 'moving', moving });
    const says = (state: GroupState) => [isYourTurn(state, state.channels[1]!), isSending(state, 2)];
    expect(says(moved)).toEqual([true, false]);
    expect(says(reduce(moved, { type: 'slow', moving }))).toEqual([false, true]);
    expect(says(unpack(pack(moved)))).toEqual([false, true]); // The app was closed before it got there.
    expect(says(reduce(unpack(pack(moved)), { type: 'refused', reason: 'No' }))).toEqual([true, false]);
  });

  it('removes deleted messages, and the name of someone who left', () => {
    const state = after(page([1, 2]), { type: 'deleted', channel: 1, member: 2, messages: [1], last: null }, { type: 'member', member: { id: 2, name: null } });
    expect(shown(state)).toEqual([2]);
    expect(state.members.find(({ id }) => id === 2)?.name).toBeNull();
  });

  it('shows a new picture without moving anyone', () => {
    const people = (...events: GroupEvent[]) => after(...events).members.map(({ id, picture }) => [id, picture]);
    const anna = (picture: string | null): GroupEvent => ({ type: 'member', member: { id: 1, name: 'Anna', picture } });
    expect(people(anna('/cat'))).toEqual([[1, '/cat'], [2, undefined]]);
    expect(people(anna('/cat'), anna(null))).toEqual([[1, null], [2, undefined]]);
  });

  it('follows a new name for the group, and who may manage it', () => {
    const state = after({ type: 'renamed', name: 'Saturday games' }, { type: 'roles', owner: 1, managers: [2] });
    expect(state).toMatchObject({ name: 'Saturday games', owner: 1, managers: [2] });
  });

  it('remembers how far you had read', () => {
    const read = (state: GroupState) => state.channels[0]?.read;
    expect(read(after(said(1), said(2)))).toBe(0);
    expect(read(after(said(1), said(2), { type: 'read', channel: 1 }, said(3)))).toBe(2);
    expect(read(after(said(1, 1)))).toBe(1);
    expect(read(after(said(1), said(2, 1)))).toBe(0); // Written without looking at the first.
  });

  it('shows reactions, and drops a quote when what it quotes is deleted', () => {
    const answer: GroupEvent = { type: 'said', nonce: 'a', message: { ...message(3), replyTo: { id: 1, member: 2, text: 'Message 1' } } };
    const state = after(page([1, 2]), answer, { type: 'reacted', channel: 1, message: 2, reactions: [{ member: 1, emoji: '🔥' }] });
    expect(state.threads[1]?.messages.map(({ reactions }) => reactions.length)).toEqual([0, 1, 0]);
    expect(state.threads[1]?.messages[2]?.replyTo?.id).toBe(1);
    const gone = reduce(state, { type: 'deleted', channel: 1, member: 2, messages: [1], last: null });
    expect(gone.threads[1]?.messages[1]?.replyTo).toBeNull();
  });

  it('says who is writing until they are done', () => {
    const typing: GroupEvent = { type: 'typing', channel: 1, member: 2 };
    expect(writingIn(after(typing, typing), 1)).toBe('Bo is writing');
    expect(writingIn(after(typing), 2)).toBeNull();
    expect(writingIn(after(typing, said(1)), 1)).toBeNull();
    expect(writingIn(after(typing, { type: 'stopped-typing', channel: 1, member: 2 }), 1)).toBeNull();
    expect(writingIn(after(typing, { type: 'disconnected' }), 1)).toBeNull();
  });

  it('shows where friends point until they stop, say something, go away or someone plays', () => {
    const point = (spot: string | null, ply = 0, member = 2, channel = 2): GroupEvent => ({ type: 'pointing', channel, member, ply, spot });
    const spots = (...events: (GroupEvent | LocalEvent)[]) => after({ type: 'online', members: [1, 2, 3] }, ...events).pointing.map(({ member, ply, spot }) => [member, ply, spot]);
    expect(spots(point('e4'), point('e5'), point('d4', 0, 3))).toEqual([[2, 0, 'e5'], [3, 0, 'd4']]);
    expect(spots(point('e4'), point(null))).toEqual([]);
    expect(spots(point('e4'), said(1))).toHaveLength(1); // That was in another channel.
    expect(spots(point('e4', 0, 2, 1), said(1))).toEqual([]);
    expect(spots(point('e4'), point('d4', 0, 3), { type: 'online', members: [1, 3] })).toEqual([[3, 0, 'd4']]);
    expect(spots(point('e4'), { type: 'disconnected' })).toEqual([]);
    const first = play(newGame('chess', [2, 1]), 2, 'e4')!;
    const now = (game: Game): GroupEvent => ({ type: 'game', channel: 2, game });
    expect(spots(now(first), point('e5', 1), point('e4', 0, 3), now(play(first, 1, 'e5')!))).toEqual([[3, 0, 'e4']]); // Someone who looks back goes on.
    expect(spots(now(first), point('e5', 1), point('e4', 0, 3), now({ ...first, dice: [1, 2, 3, 4] }))).toHaveLength(2); // A throw of the dice is no move.
  });

  it('lets go of every moment in a game when there is a rematch, but not of the chat', () => {
    const first = play(newGame('chess', [2, 1]), 2, 'e4')!;
    const comment: GroupEvent = { type: 'history', channel: 2, more: false, messages: [{ ...message(1), channel: 2, ply: 1, about: 1, spot: 'e4', line: ['e5'] }] };
    const point: GroupEvent = { type: 'pointing', channel: 2, member: 2, ply: 1, spot: 'e5' };
    const before = after({ type: 'game', channel: 2, game: first }, comment, point);
    const rematch = { ...newGame('chess', [1, 2]), round: 1 };
    const came: GroupEvent = { ...welcome, channels: [{ id: 2, name: '', unread: 0, read: 0, game: rematch, last: null }] };
    for (const event of [{ type: 'game', channel: 2, game: rematch } as const, came]) { // Also when it began while the phone was away.
      const state = reduce(before, event);
      expect(state.threads[2]?.messages).toEqual([{ ...message(1), channel: 2 }]);
      expect([state.pointing, reduce(state, point).pointing]).toEqual([[], []]);
    }
  });

  it('opens with the latest it saw and what you had not sent yet, but no sign-in code', () => {
    const many = Array.from({ length: 60 }, (_, index) => index + 1);
    const state = after(page(many), { type: 'device-code', code: 'secret' }, { type: 'saying', pending: { channel: 1, text: 'Hi', nonce: 'x', replyTo: null, about: null, spot: null, line: null } });
    const kept = pack(state);
    expect(kept).not.toContain('secret');
    const opened = unpack(kept);
    expect(shown(opened)).toEqual(many.slice(10));
    expect(opened).toMatchObject({ you: 1, connected: false, name: 'Friday games', pending: [{ text: 'Hi' }] });
    expect([unpack(null), unpack('nonsense'), unpack('{"version":0,"you":1}')]).toEqual([EMPTY, EMPTY, EMPTY]);
    expect(unpack(kept.replace('"game":null', '"game":{"kind":"unheard of"}'))).toEqual({ ...EMPTY, pending: opened.pending }); // Kept by a delivery that was undone.
  });
});
