import { chance } from '../shared/chance';
import { positionAfter } from '../shared/chess';
import { climbAt, pairingsFor } from '../shared/climb';
import type { Game, Kind } from '../shared/game';
import { keenOf, turnOf } from '../shared/game';
import { choicesIn, railsAt } from '../shared/rails';
import { turnByChance, villageAt } from '../shared/village';
import { TRACKS } from '../shared/world';
import type { Entry } from './group';
import { Group as RealGroup } from './group';
import type { Env } from './index';
import app from './index';

/**
 * The test app of a pull request starts from this file, and the real app from index.ts. Here one person can try
 * everything: your own group hears what goes wrong, and it has two friends in it who play by themselves.
 */
export default {
  fetch(request, env, ctx) {
    const [, yours] = /__Host-login-([a-z0-9]{12})=/.exec(request.headers.get('cookie') ?? '') ?? [];
    return app.fetch(request, { ...env, REPORTS: yours }, ctx);
  },
} satisfies ExportedHandler<Env>;

const PRETEND_FRIENDS = ['Anna', 'Bo'];
const PAUSE = 1500; // enough to see what one of them did before the next thing happens

/** All that the player whose turn it is could do now. The friends pick any of it, by chance. */
const CHOICES: Readonly<Record<Kind, (game: Game) => readonly string[]>> = {
  chess: ({ moves }) => positionAfter(moves).moves(),
  climb(game) {
    const now = climbAt(game, game.moves.length);
    if (game.dice) return pairingsFor(now, game.dice).flatMap(({ choices }) => choices.map((trails) => trails.join(' ')));
    return Object.keys(now.climbing).length > 0 ? ['roll', 'anchor'] : ['roll'];
  },
  /** By chance alone they would never get far, so here they save up for long tracks. */
  rails(game) {
    const now = railsAt(game, game.moves.length);
    const { pieces, cards } = now.seats[now.player]!;
    const choices = choicesIn(now).filter((choice) => choice !== 'ask');
    const spacesOf = (choice: string): number => TRACKS[Number(choice.slice(4))]![3];
    const long = choices.filter((choice) => choice.startsWith('lay') && (spacesOf(choice) > 2 || pieces < 6 || cards > 9));
    return long.length > 0 ? long : choices.filter((choice) => !choice.startsWith('lay'));
  },
  village: (game) => [turnByChance(villageAt(game, game.moves.length), chance)],
};

export class Group extends RealGroup {
  override async create(groupName: string, memberName: string): Promise<Entry> {
    const entry = await super.create(groupName, memberName);
    if ('refused' in entry) return entry;
    for (const name of PRETEND_FRIENDS) if (name.toLowerCase() !== memberName.toLowerCase()) this.addMember(name);
    return entry;
  }

  override async webSocketMessage(socket: WebSocket, raw: string | ArrayBuffer): Promise<void> {
    await super.webSocketMessage(socket, raw);
    if (this.exists()) await this.wakeFriends();
  }

  /** They do one thing in every game that waits for them: roll, climb, move a piece. */
  override async alarm(): Promise<void> {
    await super.alarm(); // It looks after the clocks as well.
    for (const { channel, game, friend } of this.waiting()) if (!this.answers(friend, channel, game)) this.endGame(channel, friend, 'resigned');
    for (const { channel, friend, auto } of this.asked()) this.wantRematch(auto === null ? { type: 'rematch', channel } : { type: 'auto-rematch', channel, on: auto }, friend);
    await this.wakeFriends();
  }

  /** Not in a game they can't make sense of, such as one from before its rules changed. Then they give it up, since all the others wait for them too. */
  private answers(friend: number, channel: number, game: Game): boolean {
    try {
      const choices = CHOICES[game.kind](game);
      return this.playFor(friend, channel, game, choices[chance(choices.length) - 1]!);
    } catch {
      return false;
    }
  }

  private async wakeFriends(): Promise<void> {
    const [{ storage }, soon] = [this.ctx, Date.now() + PAUSE];
    if (this.waiting().length + this.asked().length > 0 && ((await storage.getAlarm()) ?? Infinity) > soon) await storage.setAlarm(soon);
  }

  /** They always want a rematch when you do, and have it by itself as long as you have. */
  private asked(): { channel: number; friend: number; auto: boolean | null }[] {
    return [...this.games()].flatMap(([channel, game]) => {
      if (game.next !== undefined) return [];
      const friends = game.players.filter((player) => this.isPretend(player));
      const wantedIn = (those: readonly number[] = []): boolean => those.some((player) => !friends.includes(player));
      const auto = wantedIn(game.auto);
      return friends.flatMap((friend): { channel: number; friend: number; auto: boolean | null }[] => {
        if ((game.auto ?? []).includes(friend) !== auto) return [{ channel, friend, auto }];
        return game.ended && wantedIn(game.wants) && !keenOf(game).includes(friend) ? [{ channel, friend, auto: null }] : [];
      });
    });
  }

  private isPretend(member: number): boolean {
    return !this.finds('SELECT 1 FROM logins WHERE member = ?', member);
  }

  /** The games in which it is their turn: that of someone who has no way to sign in. */
  private waiting(): { channel: number; game: Game; friend: number }[] {
    return [...this.games()].flatMap(([channel, game]) => {
      const friend = turnOf(game);
      return friend === null || !this.isPretend(friend) ? [] : [{ channel, game, friend }];
    });
  }
}
