import type { Kind } from '../shared/game';
import { GAMES, KINDS } from '../shared/game';
import type { Command } from '../shared/protocol';
import { LIMITS, REACTIONS } from '../shared/protocol';
import type { Time } from '../shared/time';
import { TIMES } from '../shared/time';
import type { Trouble } from '../shared/trouble';
import { oneLine } from '../shared/words';

/** One line of visible text of a sensible length, or null. */
export function cleanLine(value: unknown, max: number): string | null {
  if (typeof value !== 'string') return null;
  const line = oneLine(value);
  return line.length > 0 && line.length <= max ? line : null;
}

function cleanText(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const text = value.trim();
  return oneLine(text) !== '' && text.length <= LIMITS.text ? text : null;
}

/** A picture as the app sends it, or null if it isn't one. */
export function parsePicture(value: unknown): ArrayBuffer | null {
  if (typeof value !== 'string') return null;
  try {
    const jpeg = Uint8Array.from(atob(value), (letter) => letter.charCodeAt(0));
    return [0xff, 0xd8, 0xff].every((byte, at) => jpeg[at] === byte) ? jpeg.buffer : null;
  } catch {
    return null;
  }
}

/** What went wrong in someone's app, or null if it doesn't say. Anyone can send this, so it is only text, and short. */
export function parseTrouble(value: Record<string, unknown> | null): Trouble | null {
  const line = (key: keyof Trouble): string => cleanLine(String(value?.[key] ?? '').slice(0, LIMITS.trouble), LIMITS.trouble) ?? '';
  const what = line('what');
  return what === '' ? null : { what, error: line('error'), where: line('where'), version: line('version') };
}

const isCount = (value: unknown): value is number => Number.isSafeInteger(value) && (value as number) >= 0;
const isId = (value: unknown): value is number => Number.isSafeInteger(value) && (value as number) > 0;

const isLine = (value: unknown): value is string[] => Array.isArray(value) && value.length > 0 && value.length <= LIMITS.line && value.every((move) => typeof move === 'string');

/** Whether these are the others in a game: as many as it takes, and nobody twice. */
function isPartyFor(kind: Kind, others: unknown): others is number[] {
  const [fewest, most] = GAMES[kind].seats;
  if (!Array.isArray(others) || !others.every(isId) || new Set(others).size !== others.length) return false;
  return others.length + 1 >= fewest && others.length + 1 <= most;
}

/** One of the limits you can choose from, or null if it isn't. */
function parseTime(value: unknown): Time | null {
  const { each, back } = (value ?? {}) as Partial<Time>;
  const time = TIMES.find((one) => one.time.each === each)?.time;
  if (!time || (back !== time.back && !(back === 0 && time.back !== undefined))) return null;
  return back === undefined ? { each: time.each } : { each: time.each, back };
}

/** Turns whatever arrived on a socket into a command, or null if it isn't one. */
export function parseCommand(raw: string | ArrayBuffer): Command | null {
  if (typeof raw !== 'string' || raw.length > LIMITS.text * 4) return null;
  let input: Record<string, unknown>;
  try {
    input = JSON.parse(raw);
  } catch {
    return null;
  }
  if (typeof input !== 'object' || input === null) return null;

  const { type, channel, message, before, nonce, ply, move, member } = input;
  switch (type) {
    case 'say': {
      const text = cleanText(input.text);
      const usable = isId(channel) && text !== null && typeof nonce === 'string' && nonce.length > 0 && nonce.length <= 40;
      if (!usable) return null;
      const spot = cleanLine(input.spot, LIMITS.spot) ?? undefined;
      const about = isCount(input.about) ? input.about : undefined;
      return { type, channel, text, nonce, replyTo: isId(input.replyTo) ? input.replyTo : undefined, about, spot, line: isLine(input.line) ? input.line : undefined };
    }
    case 'react': {
      const { emoji } = input;
      const known = emoji === null || (typeof emoji === 'string' && REACTIONS.includes(emoji));
      return isId(message) && known ? { type, message, emoji } : null;
    }
    case 'typing':
      return isId(channel) ? { type, channel } : null;
    case 'point': {
      const spot = cleanLine(input.spot, LIMITS.spot);
      return isId(channel) && isCount(ply) && (spot !== null || input.spot === null) ? { type, channel, ply, spot } : null;
    }
    case 'here':
      return typeof input.here === 'boolean' ? { type, here: input.here } : null;
    case 'delete':
      return isId(message) ? { type, message } : null;
    case 'history':
      if (!isId(channel)) return null;
      return { type, channel, ...(isId(before) && { before }), ...(isId(input.held) && { held: input.held }) };
    case 'read':
      return isId(channel) ? { type, channel } : null;
    case 'add-channel': {
      const name = cleanLine(input.name, LIMITS.channelName);
      return name === null ? null : { type, name };
    }
    case 'new-game': {
      const kind = KINDS.find((one) => one === input.kind);
      const time = input.time === undefined ? undefined : parseTime(input.time);
      return kind && isPartyFor(kind, input.against) && time !== null ? { type, kind, against: input.against, time } : null;
    }
    case 'move':
      return isId(channel) && isCount(ply) && typeof move === 'string' && move.length <= LIMITS.move ? { type, channel, ply, move } : null;
    case 'resign':
      return isId(channel) ? { type, channel, round: isCount(input.round) ? input.round : undefined } : null;
    case 'auto-rematch':
      return isId(channel) && typeof input.on === 'boolean' ? { type, channel, on: input.on } : null;
    case 'rematch':
    case 'more-time':
    case 'time-out':
      return isId(channel) ? { type, channel } : null;
    case 'rename': {
      const name = cleanLine(input.name, LIMITS.groupName);
      return name === null ? null : { type, name };
    }
    case 'let-manage':
      return isId(member) && typeof input.manages === 'boolean' ? { type, member, manages: input.manages } : null;
    case 'remove':
      return isId(member) ? { type, member } : null;
    case 'replace-invite':
    case 'device-code':
      return { type };
    case 'leave':
      return { type, erase: input.erase === true };
    default:
      return null;
  }
}
