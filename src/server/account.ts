import { DurableObject } from 'cloudflare:workers';
import { hash, randomCode } from './secrets';
import { exists, migrate } from './storage';

const MIGRATIONS = [
  `CREATE TABLE sessions (hash TEXT PRIMARY KEY, created INTEGER NOT NULL);
   CREATE TABLE codes (hash TEXT PRIMARY KEY, expires INTEGER NOT NULL);
   CREATE TABLE passkeys (id TEXT PRIMARY KEY, public_key BLOB NOT NULL, counter INTEGER NOT NULL, created INTEGER NOT NULL);
   CREATE TABLE groups (id TEXT PRIMARY KEY);`,
];

export interface Passkey {
  readonly id: string;
  readonly publicKey: ArrayBuffer;
  readonly counter: number;
}

/**
 * One person: the ways they can sign in, and the groups they are in.
 *
 * Knows nothing about them, not even a name; those live in the groups. Another way
 * to sign in, such as Apple's, would be one more table here.
 */
export class Account extends DurableObject {
  private readonly sql = this.ctx.storage.sql;

  constructor(ctx: DurableObjectState, env: Cloudflare.Env) {
    super(ctx, env);
    if (exists(ctx.storage)) migrate(ctx.storage, MIGRATIONS);
  }

  /** Starts a session on one device. The first one makes the account. */
  async open(): Promise<string> {
    migrate(this.ctx.storage, MIGRATIONS);
    const token = randomCode(32);
    this.sql.exec('INSERT INTO sessions (hash, created) VALUES (?, ?)', await hash(token), Date.now());
    return token;
  }

  async has(token: string): Promise<boolean> {
    return exists(this.ctx.storage) && this.sql.exec('SELECT 1 FROM sessions WHERE hash = ?', await hash(token)).toArray().length > 0;
  }

  async close(token: string): Promise<void> {
    this.sql.exec('DELETE FROM sessions WHERE hash = ?', await hash(token));
  }

  async delete(): Promise<void> {
    await this.ctx.storage.deleteAll();
  }

  about(): { groups: string[]; passkeys: string[] } {
    const ids = (table: 'groups' | 'passkeys'): string[] =>
      this.sql.exec<{ id: string }>(`SELECT id FROM ${table} ORDER BY rowid`).toArray().map(({ id }) => id);
    return { groups: ids('groups'), passkeys: ids('passkeys') };
  }

  addGroups(groups: readonly string[]): void {
    for (const group of groups) this.sql.exec('INSERT OR IGNORE INTO groups (id) VALUES (?)', group);
  }

  removeGroups(groups: readonly string[]): void {
    for (const group of groups) this.sql.exec('DELETE FROM groups WHERE id = ?', group);
  }

  /** A code that starts a session on another device, once. */
  async newCode(lifetime: number): Promise<string> {
    const code = randomCode(16);
    this.sql.exec('DELETE FROM codes');
    this.sql.exec('INSERT INTO codes (hash, expires) VALUES (?, ?)', await hash(code), Date.now() + lifetime);
    return code;
  }

  async openWith(code: string): Promise<string | null> {
    if (!exists(this.ctx.storage)) return null;
    const used = this.sql.exec('DELETE FROM codes WHERE hash = ? AND expires > ? RETURNING 1', await hash(code), Date.now()).toArray();
    return used.length > 0 ? this.open() : null;
  }

  /** Also used to remember how often a passkey was used, which gives away a copied one. */
  savePasskey({ id, publicKey, counter }: Passkey): void {
    this.sql.exec(
      'INSERT INTO passkeys (id, public_key, counter, created) VALUES (?, ?, ?, ?) ON CONFLICT (id) DO UPDATE SET counter = excluded.counter',
      id, publicKey, counter, Date.now(),
    );
  }

  passkey(id: string): Passkey | null {
    if (!exists(this.ctx.storage)) return null;
    const [found] = this.sql
      .exec<{ id: string; publicKey: ArrayBuffer; counter: number }>('SELECT id, public_key AS publicKey, counter FROM passkeys WHERE id = ?', id)
      .toArray();
    return found ?? null;
  }
}
