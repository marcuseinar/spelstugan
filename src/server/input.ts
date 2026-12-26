import type { Command } from '../shared/protocol';
import { LIMITS, REACTIONS } from '../shared/protocol';

/** One line of visible text of a sensible length, or null. */
export function cleanLine(value: unknown, max: number): string | null {
  if (typeof value !== 'string') return null;
  const line = value.replace(/[\p{Cc}\p{Cf}\s]+/gu, ' ').trim();
  return line.length > 0 && line.length <= max ? line : null;
}

function cleanText(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const text = value.trim();
  return text.length > 0 && text.length <= LIMITS.text ? text : null;
}

const isCount = (value: unknown): value is number => Number.isSafeInteger(value) && (value as number) >= 0;
const isId = (value: unknown): value is number => Number.isSafeInteger(value) && (value as number) > 0;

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

  const { type, channel, message, before, nonce, against, ply, move, member } = input;
  switch (type) {
    case 'say': {
      const text = cleanText(input.text);
      const usable = isId(channel) && text !== null && typeof nonce === 'string' && nonce.length > 0 && nonce.length <= 40;
      if (!usable) return null;
      const spot = cleanLine(input.spot, LIMITS.spot) ?? undefined;
      const about = isId(input.about) || (input.about === 0 && spot) ? input.about : undefined; // Nobody played the start, but you can point at it.
      return { type, channel, text, nonce, replyTo: isId(input.replyTo) ? input.replyTo : undefined, about, spot };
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
      return isId(before) ? { type, channel, before } : { type, channel };
    case 'read':
      return isId(channel) ? { type, channel } : null;
    case 'add-channel': {
      const name = cleanLine(input.name, LIMITS.channelName);
      return name === null ? null : { type, name };
    }
    case 'new-game':
      return isId(against) ? { type, against } : null;
    case 'move':
      return isId(channel) && isCount(ply) && typeof move === 'string' && move.length <= 10 ? { type, channel, ply, move } : null;
    case 'resign':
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
