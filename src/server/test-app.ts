import { positionAfter } from '../shared/chess';
import { climbAt, pairingsFor } from '../shared/climb';
import type { Game, Kind } from '../shared/game';
import { turnOf } from '../shared/game';
import type { Entry } from './group';
import { Group as RealGroup } from './group';

export { default } from './index';

const PRETEND_FRIENDS = ['Anna', 'Bo'];
const PAUSE = 1500; // enough to see what one of them did before the next thing happens

/** All that the player whose turn it is could do now. */
const CHOICES: Readonly<Record<Kind, (game: Game) => readonly string[]>> = {
  chess: ({ moves }) => positionAfter(moves).moves(),
  climb(game) {
    const now = climbAt(game, game.moves.length);
    if (game.dice) return pairingsFor(now, game.dice).flatMap(({ choices }) => choices.map((trails) => trails.join(' ')));
    return Object.keys(now.climbing).length > 0 ? ['roll', 'anchor'] : ['roll'];
  },
};

/**
 * The test app of a pull request starts from this file, and the real app from index.ts. Every group here has
 * two friends who play by themselves, so that one person can try everything. They pick their moves by chance.
 */
export class Group extends RealGroup {
  override async create(groupName: string, memberName: string): Promise<Entry> {
    const entry = await super.create(groupName, memberName);
    if ('refused' in entry) return entry;
    for (const name of PRETEND_FRIENDS) if (name.toLowerCase() !== memberName.toLowerCase()) this.addMember(name);
    return entry;
  }

  override async webSocketMessage(socket: WebSocket, raw: string | ArrayBuffer): Promise<void> {
    await super.webSocketMessage(socket, raw);
    if (!this.exists()) return;
    if (!this.finds('SELECT 1 FROM logins')) return this.ctx.storage.deleteAll(); // Only the two of them are left.
    await this.wakeFriends();
  }

  /** They do one thing in every game that waits for them: roll, climb, move a piece. */
  override async alarm(): Promise<void> {
    for (const { channel, game, friend } of this.waiting()) {
      const choices = CHOICES[game.kind](game);
      this.playFor(friend, channel, game, choices[Math.floor(Math.random() * choices.length)]!);
    }
    await this.wakeFriends();
  }

  private async wakeFriends(): Promise<void> {
    const { storage } = this.ctx;
    if (this.waiting().length > 0 && (await storage.getAlarm()) === null) await storage.setAlarm(Date.now() + PAUSE);
  }

  /** The games in which it is their turn. They are the ones who have no way to sign in. */
  private waiting(): { channel: number; game: Game; friend: number }[] {
    return [...this.games()].flatMap(([channel, game]) => {
      const friend = turnOf(game);
      return friend === null || this.finds('SELECT 1 FROM logins WHERE member = ?', friend) ? [] : [{ channel, game, friend }];
    });
  }
}
