import { describe, expect, it } from 'vitest';
import { CLAUDE, newGame, play } from '../shared/chess';
import type { GroupEvent, Message } from '../shared/protocol';
import type { GroupState, LocalEvent } from './state';
import { EMPTY, isYourTurn, reduce, titleOf } from './state';

const message = (id: number, member = 2): Message => ({ id, channel: 1, member, text: `Message ${id}`, at: id });
const said = (id: number, member = 2, nonce = `n${id}`): GroupEvent => ({ type: 'said', message: message(id, member), nonce });
const page = (ids: number[], before?: number): GroupEvent => ({
  type: 'history', channel: 1, more: true, messages: ids.map((id) => message(id)), ...(before === undefined ? {} : { before }),
});

const welcome: GroupEvent = {
  type: 'welcome', you: 1, name: 'Friday games', invite: 'abc', online: [1], claudeTalks: true,
  members: [{ id: 1, name: 'Anna' }, { id: 2, name: 'Bo' }],
  channels: [
    { id: 1, name: 'general', unread: 0, game: null },
    { id: 2, name: '', unread: 0, game: newGame(CLAUDE, 1) },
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
    expect(after(said(1), said(2, 1)).channels[0]?.unread).toBe(0);
    expect(after(said(1), { type: 'read', channel: 1 }).channels[0]?.unread).toBe(0);
  });

  it('keeps what you wrote until the server has it, also across a lost connection', () => {
    const waiting = after({ type: 'saying', pending: { channel: 1, text: 'Hi', nonce: 'x' } }, { type: 'disconnected' }, welcome);
    expect(waiting.pending).toHaveLength(1);
    // Someone else's message can't confirm yours, even with the same nonce.
    expect(reduce(waiting, said(1, 2, 'x')).pending).toHaveLength(1);
    expect(reduce(waiting, said(1, 1, 'x')).pending).toHaveLength(0);
  });

  it('marks a refused message instead of losing it', () => {
    const state = after({ type: 'saying', pending: { channel: 1, text: 'Hi', nonce: 'x' } }, { type: 'refused', reason: 'Slow down', nonce: 'x' });
    expect(state.pending[0]?.refused).toBe('Slow down');
    expect(state.notice).toBeNull();
  });

  it('calls a game by its players, and knows when it is your turn', () => {
    const [before, game] = [after(), play(newGame(CLAUDE, 1), CLAUDE, 'e4')!];
    expect(titleOf(before, before.channels[1]!)).toBe('You and Claude');
    expect(isYourTurn(before, before.channels[1]!)).toBe(false);
    expect(isYourTurn(before, reduce(before, { type: 'game', channel: 2, game }).channels[1]!)).toBe(true);
  });

  it('removes deleted messages, and the name of someone who left', () => {
    const state = after(page([1, 2]), { type: 'deleted', channel: 1, messages: [1] }, { type: 'member', member: { id: 2, name: null } });
    expect(shown(state)).toEqual([2]);
    expect(state.members.find(({ id }) => id === 2)?.name).toBeNull();
  });
});
