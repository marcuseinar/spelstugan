import Anthropic from '@anthropic-ai/sdk';
import type { Game } from '../shared/chess';
import { CLAUDE, positionAfter, turnOf } from '../shared/chess';
import { LIMITS } from '../shared/protocol';

/** The cheapest kind there is, and good company. The newest of its kind is looked up, so it never goes out of date. */
const KIND = 'haiku';

const CHARACTER = `You are Claude, playing a friendly game of chess in a small group's chat.
Reply to the last thing said, in its language, in one or two short sentences of plain text. Be warm and a little playful.
A simple chess program picks your moves, and you may say so. If asked about a move, say what it does on the board.
Don't tell your opponent what to play unless they ask for help.`;

export interface Line {
  readonly who: string;
  readonly text: string;
}

let known: string | undefined;

export async function talk(apiKey: string, game: Game, lines: readonly Line[]): Promise<string | null> {
  const client = new Anthropic({ apiKey, maxRetries: 1, timeout: 20_000 });
  const answer = await client.messages.create({
    model: (known ??= await newestOf(KIND, client)),
    max_tokens: 800, // room for a little thought; what it writes is far shorter
    output_config: { effort: 'low' },
    system: CHARACTER,
    messages: [{ role: 'user', content: describe(game, lines) }],
  });
  if (answer.stop_reason !== 'end_turn') return null;
  const text = answer.content.map((block) => (block.type === 'text' ? block.text : '')).join('');
  return text.trim().slice(0, LIMITS.text) || null;
}

export function reasonForSilence(error: unknown): string {
  if (error instanceof Anthropic.AuthenticationError) return "Claude can't talk: its key isn't working.";
  if (error instanceof Anthropic.RateLimitError) return 'Claude is busy. Try again in a minute.';
  return "Claude can't talk right now, but still plays.";
}

async function newestOf(kind: string, client: Anthropic): Promise<string> {
  const { data } = await client.models.list({ limit: 100 });
  const [newest] = data.filter(({ id }) => id.includes(kind)).sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at));
  if (!newest) throw new Error(`There is no ${kind} to talk to.`);
  return newest.id;
}

/** All Claude gets to know: the board, the last moves and the last few lines, in a few hundred tokens. */
export function describe(game: Game, lines: readonly Line[]): string {
  const you = game.white === CLAUDE ? 'white' : 'black';
  const status = game.ended
    ? `The game is over (${game.ended.how}). ${game.ended.winner === null ? 'It was a draw.' : game.ended.winner === CLAUDE ? 'You won.' : 'You lost.'}`
    : turnOf(game) === CLAUDE ? 'It is your turn.' : "It is your opponent's turn.";
  const chat = lines.map(({ who, text }) => `${who}: ${text.slice(0, 300)}`);
  return [
    `You play ${you}. ${status}`,
    `Position: ${positionAfter(game.moves).fen()}`,
    `Last moves: ${game.moves.slice(-6).join(' ') || 'none yet'}`,
    'Chat:',
    ...(chat.length > 0 ? chat : ['(nothing yet)']),
    ...(game.ended ? ['If nobody is waiting for an answer, say something short about the game.'] : []),
  ].join('\n');
}
