import { useEffect, useMemo, useSyncExternalStore } from 'react';
import type { Mine } from '../shared/protocol';
import { post } from './api';
import { paintFor } from './art';
import { keepOrder, recallOrder } from './kept';
import { LiveGroup } from './live';
import type { GroupState } from './state';

/** One of your groups, and what keeps it up to date. */
export interface MyGroup {
  readonly live: LiveGroup;
  readonly state: GroupState;
  /** The colour of its cottage. */
  readonly paint: string;
}

const ASK_AGAIN = 5_000;

interface Known {
  readonly groups: readonly MyGroup[];
  /** Whether we have asked the server. Until then there may be more groups than this device remembers. */
  readonly asked: boolean;
}

/** Every group you are in on this device, in the order you came to them. All stay connected, so that each can show what goes on in it. */
class MyGroups {
  private known: Known = { groups: [], asked: false };
  private running: (() => void)[] | null = null;
  private readonly listeners = new Set<() => void>();

  constructor() {
    for (const id of recallOrder()) this.add(id);
  }

  readonly current = (): Known => this.known;

  readonly subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  /** Connects them all until the returned function is called. */
  readonly run = (): (() => void) => {
    this.running = this.known.groups.map(({ live }) => live.run());
    void this.ask();
    return () => {
      for (const stop of this.running ?? []) stop();
      this.running = null;
    };
  };

  add(id: string): void {
    const { groups } = this.known;
    if (groups.some(({ live }) => live.id === id)) return;
    const live = new LiveGroup(id);
    this.change({ groups: [...groups, { live, state: live.current(), paint: paintFor(id, groups.map(({ paint }) => paint)) }] });
    live.subscribe(() => this.change({ groups: this.known.groups.map((group) => (group.live === live ? { ...group, state: live.current() } : group)) }));
    this.running?.push(live.run());
  }

  private async ask(): Promise<void> {
    const answer = await post<readonly Mine[]>('/mine');
    if (!('ok' in answer)) return void setTimeout(() => this.running && void this.ask(), ASK_AGAIN);
    for (const { id } of answer.ok) this.add(id);
    this.change({ asked: true });
  }

  private change(news: Partial<Known>): void {
    const before = orderOf(this.known.groups);
    this.known = { ...this.known, ...news };
    const order = orderOf(this.known.groups);
    if (order.join() !== before.join()) keepOrder(order);
    for (const listener of this.listeners) listener();
  }
}

const orderOf = (groups: readonly MyGroup[]): string[] => groups.filter(({ state }) => state.ended === null).map(({ live }) => live.id);

/** Your groups, and the one you are visiting even if this device didn't know it yet. */
export function useMyGroups(visiting: string | null): Known {
  const mine = useMemo(() => new MyGroups(), []);
  useEffect(mine.run, [mine]);
  useEffect(() => {
    if (visiting !== null) mine.add(visiting);
  }, [mine, visiting]);
  return useSyncExternalStore(mine.subscribe, mine.current);
}
