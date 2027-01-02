import { chance } from '../shared/chance';

/**
 * What a free day at Cloudflare holds, for all groups together: 5 million rows read. It ends at midnight, UTC.
 * It also holds 100,000 rows written and 100,000 requests, so each of those counts as 50 that are read.
 */
const FREE_DAY = 5_000_000;
const WRITTEN = 50;
export const REQUEST = 50;
export const MESSAGE = 5; // on a live connection: 20 make one request, and a few rows are read before we know what it asks for
export const NEW_GROUP = 1_500; // it writes 26 rows before anyone has said a word

/** What one person may use of it in a group. An ordinary day takes less than a twentieth of this, and the liveliest Sunday we could think of less than half. */
const SHARE = FREE_DAY / 2;
const STEP = 5_000;

interface Used {
  readonly day: string;
  readonly by: Readonly<Record<number, number>>;
}

/** Counts what each person makes a group read and write, so that a phone that has run wild can't use up the day for everyone. */
export class Meter {
  /** What was asked of the database since we started to count, or null while we don't. */
  private running: Pick<SqlStorageCursor<never>, 'rowsRead' | 'rowsWritten'>[] | null = null;

  constructor(private readonly storage: DurableObjectStorage) {}

  /** The database, where everything that is asked of it counts while we do. */
  readonly sql = {
    exec: <T extends Record<string, SqlStorageValue>>(query: string, ...values: SqlStorageValue[]): SqlStorageCursor<T> => {
      const cursor = this.storage.sql.exec<T>(query, ...values);
      this.running?.push(cursor);
      return cursor;
    },
  };

  /** Starts to count for someone, unless they have had their share of today. */
  start(member: number): boolean {
    const isLeft = (this.today().by[member] ?? 0) < SHARE;
    this.running = isLeft ? [] : null;
    return isLeft;
  }

  /** Puts what was read and written since then on their account, and what it cost besides. True when that was the last of their share. */
  stop(member: number, besides: number): boolean {
    const cost = (this.running ?? []).reduce((sum, { rowsRead, rowsWritten }) => sum + rowsRead + rowsWritten * WRITTEN, besides);
    this.running = null;
    // To write it down every time would cost as much as a move, and what is only in memory is gone after ten quiet seconds.
    // So chance decides. The more something costs, the more often it is written down, and then it counts as a whole step.
    if (chance(STEP) > cost) return false;
    const { day, by } = this.today();
    const used = (by[member] ?? 0) + Math.max(STEP, cost);
    this.storage.kv.put<Used>('used', { day, by: { ...by, [member]: used } });
    return used >= SHARE;
  }

  private today(): Used {
    const day = new Date().toDateString();
    const used = this.storage.kv.get<Used>('used');
    return used?.day === day ? used : { day, by: {} };
  }
}
