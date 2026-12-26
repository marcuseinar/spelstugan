import { env } from 'cloudflare:test';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Game } from '../shared/chess';
import { CLAUDE, turnOf } from '../shared/chess';
import { ANSWERS_A_DAY } from './budget';
import type { Phone } from './testing';
import { annasGroup } from './testing';

const ANNA = 1;
const BO = 2;

async function startGame(phone: Phone, against: number): Promise<{ channel: number; game: Game }> {
  phone.send({ type: 'new-game', against });
  const { channel } = await phone.next('channel');
  return { channel: channel.id, game: channel.game! };
}

describe('playing a friend', () => {
  async function annaAgainstBo() {
    const group = await annasGroup();
    const { phone: bo } = await group.arrive('Bo');
    const { channel, game } = await startGame(group.anna, BO);
    await bo.next('channel');
    const [white, black] = game.white === ANNA ? [group.anna, bo] : [bo, group.anna];
    return { ...group, bo, channel, game, white, black };
  }

  it('gives the game its own channel, and shows every move to everyone', async () => {
    const { channel, white, black } = await annaAgainstBo();
    white.send({ type: 'move', channel, ply: 0, move: 'e4' });
    expect((await black.next('game')).game.moves).toEqual(['e4']);
    black.send({ type: 'move', channel, ply: 1, move: 'e5' });
    await white.next('game');
    expect((await white.next('game')).game.moves).toEqual(['e4', 'e5']);
  });

  it('refuses a move out of turn or against the rules, and plays a repeated one once', async () => {
    const { channel, white, black } = await annaAgainstBo();
    black.send({ type: 'move', channel, ply: 0, move: 'e5' });
    await black.next('refused');
    white.send({ type: 'move', channel, ply: 0, move: 'Ke2' });
    await white.next('refused');
    white.send({ type: 'move', channel, ply: 0, move: 'e4' });
    white.send({ type: 'move', channel, ply: 0, move: 'e4' });
    black.send({ type: 'move', channel, ply: 1, move: 'e5' });
    await black.next('game');
    expect((await black.next('game')).game.moves).toEqual(['e4', 'e5']);
  });

  it('ends when a player resigns or leaves the group, and the chat stays open', async () => {
    const { anna, bo, channel, arrive } = await annaAgainstBo();
    bo.send({ type: 'resign', channel });
    expect((await anna.next('game')).game.ended).toEqual({ how: 'resigned', winner: ANNA });
    await anna.say('Well played', channel);

    const second = await startGame(anna, BO);
    bo.send({ type: 'leave', erase: false });
    expect(await anna.next('game')).toMatchObject({ channel: second.channel, game: { ended: { how: 'left', winner: ANNA } } });
    const cia = await arrive('Cia');
    expect(cia.welcome.channels.filter(({ game }) => game)).toHaveLength(2);
  });
});

describe('playing Claude', () => {
  type Asked = { system: string; messages: { content: string }[]; max_tokens: number };
  const asked: Asked[] = [];
  let answer: () => Response;

  const says = (text: string, stop_reason = 'end_turn') => () =>
    Response.json({ id: 'm', type: 'message', role: 'assistant', content: [{ type: 'thinking', thinking: '', signature: '' }, { type: 'text', text }], stop_reason, usage: {} });

  beforeEach(() => {
    asked.length = 0;
    answer = says('Good luck!');
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const request = new Request(input as RequestInfo, init as RequestInit);
      if (new URL(request.url).pathname === '/v1/models') {
        return Response.json({ data: [{ id: 'old-haiku', created_at: '2024-01-01' }, { id: 'big', created_at: '2026-01-01' }, { id: 'new-haiku', created_at: '2025-01-01' }], has_more: false });
      }
      asked.push(await request.json());
      return answer();
    });
  });
  afterEach(() => vi.restoreAllMocks());

  /** Anna's turn, whichever colour she got. */
  async function annaAgainstClaude() {
    const group = await annasGroup();
    let { channel, game } = await startGame(group.anna, CLAUDE);
    if (turnOf(game) === CLAUDE) ({ game } = await group.anna.next('game'));
    const move = game.moves.length === 0 ? 'e4' : 'a6';
    return { ...group, channel, game, move };
  }

  it('answers a move with a move, without using the API', async () => {
    const { anna, channel, game, move } = await annaAgainstClaude();
    anna.send({ type: 'move', channel, ply: game.moves.length, move });
    await anna.next('game');
    const { game: next } = await anna.next('game');
    expect(next.moves).toHaveLength(game.moves.length + 2);
    expect(turnOf(next)).toBe(ANNA);
    expect(asked).toEqual([]);
  });

  it('chats back once for several messages, and is not told any names', async () => {
    const { anna, channel } = await annaAgainstClaude();
    await anna.say('Hi Claude', channel);
    await anna.say('Ready?', channel);
    expect((await anna.next('claude-writing')).writing).toBe(true);
    expect((await anna.next('said')).message).toMatchObject({ member: CLAUDE, channel, text: 'Good luck!' });
    expect((await anna.next('claude-writing')).writing).toBe(false);
    expect(asked).toHaveLength(1);
    expect(asked[0]).toMatchObject({ model: 'new-haiku' });
    expect(asked[0]!.messages[0]!.content).toContain('Opponent: Hi Claude\nOpponent: Ready?');
    expect(JSON.stringify(asked[0])).not.toContain('Anna');
  });

  it('leaves those watching to talk among themselves, until they say its name', async () => {
    const { anna, arrive, channel } = await annaAgainstClaude();
    const { phone: bo } = await arrive('Bo');
    await bo.say('Anna will win this', channel);
    await bo.say('Right, claude?', channel);
    await anna.next('claude-writing');
    await anna.next('claude-writing');
    expect(asked).toHaveLength(1);
    await bo.say('Just kidding', channel);
    await scheduler.wait(1700);
    expect(asked).toHaveLength(1);
  });

  it('has something to say when the game ends', async () => {
    const { anna, channel } = await annaAgainstClaude();
    anna.send({ type: 'resign', channel });
    expect((await anna.next('said')).message.member).toBe(CLAUDE);
    expect(asked[0]!.messages[0]!.content).toContain('The game is over (resigned). You won.');
  });

  it('says why it is silent, and never posts half an answer', async () => {
    const { anna, channel } = await annaAgainstClaude();
    answer = () => Response.json({ type: 'error', error: { type: 'authentication_error', message: 'no' } }, { status: 401 });
    await anna.say('Hello?', channel);
    expect((await anna.next('refused')).reason).toContain('key');
    answer = says('I was going to s', 'max_tokens');
    await anna.say('Hello?', channel);
    for (const writing of [true, false]) expect((await anna.next('claude-writing')).writing).toBe(writing);
    anna.send({ type: 'history', channel });
    expect((await anna.next('history')).messages.every(({ member }) => member === ANNA)).toBe(true);
  });

  it('stops talking when the day’s budget is spent', async () => {
    const { anna, channel } = await annaAgainstClaude();
    const budgets = (env as unknown as { BUDGET: DurableObjectNamespace<import('./budget').Budget> }).BUDGET;
    const budget = budgets.get(budgets.idFromName('everyone'));
    for (let i = 0; i < ANSWERS_A_DAY; i += 1) await budget.spend();
    await anna.say('Hello?', channel);
    expect((await anna.next('refused')).reason).toContain('enough for today');
    expect(asked).toEqual([]);
  });
});
