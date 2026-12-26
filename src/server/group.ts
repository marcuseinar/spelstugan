import { DurableObject } from 'cloudflare:workers';
import type { Game } from '../shared/chess';
import { giveUp, newGame, play } from '../shared/chess';
import type { Channel, Command, GroupEvent, Member, Message } from '../shared/protocol';
import { CLOSED, LIMITS } from '../shared/protocol';
import type { Env } from './index';
import { parseCommand } from './input';
import { hash, randomCode } from './secrets';
import { exists, migrate } from './storage';

const PAGE = 50;
const BURST = { messages: 15, within: 10_000 };

const MIGRATIONS = [
  `CREATE TABLE about (name TEXT NOT NULL, invite TEXT NOT NULL);
   CREATE TABLE members (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT, joined INTEGER NOT NULL);
   CREATE TABLE logins (hash TEXT PRIMARY KEY, member INTEGER NOT NULL, created INTEGER NOT NULL);
   CREATE TABLE device_codes (hash TEXT PRIMARY KEY, member INTEGER NOT NULL, expires INTEGER NOT NULL);
   CREATE TABLE channels (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL);
   CREATE TABLE messages (id INTEGER PRIMARY KEY AUTOINCREMENT, channel INTEGER NOT NULL, member INTEGER NOT NULL,
     text TEXT NOT NULL, at INTEGER NOT NULL, nonce TEXT NOT NULL, UNIQUE (member, nonce));
   CREATE INDEX messages_by_channel ON messages (channel, id);
   CREATE TABLE reads (member INTEGER NOT NULL, channel INTEGER NOT NULL, message INTEGER NOT NULL,
     PRIMARY KEY (member, channel));`,
  // A message in a game remembers how many moves had been played when it was written.
  `CREATE TABLE games (channel INTEGER PRIMARY KEY, game TEXT NOT NULL);
   ALTER TABLE messages ADD COLUMN ply INTEGER;`,
  // Member 0 was Claude, who could be played against for a short while. Its open games end as if it left.
  `UPDATE games SET game = json_set(game, '$.ended', json_object('how', 'left', 'winner',
     iif(json_extract(game, '$.white') = 0, json_extract(game, '$.black'), json_extract(game, '$.white'))))
   WHERE json_extract(game, '$.ended') IS NULL AND 0 IN (json_extract(game, '$.white'), json_extract(game, '$.black'));`,
  // How people sign in moved to accounts. `logins` stays until everyone has been back.
  `ALTER TABLE members ADD COLUMN account TEXT;
   CREATE UNIQUE INDEX members_by_account ON members (account);
   DROP TABLE device_codes;`,
];

export type Preview = { readonly name: string; readonly members: readonly string[]; readonly alreadyIn: boolean };

/**
 * One group of friends: its people, channels and messages, and everyone's live connection.
 *
 * A member is a person as this group knows them. Signing in is up to their account.
 */
export class Group extends DurableObject<Env> {
  private readonly sql = this.ctx.storage.sql;
  private readonly recentlySaid = new Map<number, number[]>();

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    if (exists(ctx.storage)) migrate(ctx.storage, MIGRATIONS);
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong'));
  }

  // ---- Getting in -------------------------------------------------------

  create(groupName: string, memberName: string, account: string): void {
    migrate(this.ctx.storage, MIGRATIONS);
    this.sql.exec('INSERT INTO about (name, invite) VALUES (?, ?)', groupName, randomCode(16));
    this.sql.exec("INSERT INTO channels (name) VALUES ('general')");
    this.addMember(memberName, account);
  }

  preview(invite: string, account: string): Preview | null {
    const alreadyIn = this.memberWith(account) !== null;
    if (!alreadyIn && !this.opensWith(invite)) return null;
    return { name: this.about().name, members: this.present().map((member) => member.name as string), alreadyIn };
  }

  /** What the group is called, but only to someone who is in it. */
  nameFor(account: string): string | null {
    return this.memberWith(account) === null ? null : this.about().name;
  }

  /** Why they can't come in, or null when they are in. */
  join(invite: string, name: string, account: string): string | null {
    if (!this.opensWith(invite)) return 'This invite no longer works. Ask for a new link.';
    if (this.memberWith(account) !== null) return null;
    const present = this.present();
    if (present.length >= LIMITS.members) return 'This group is full.';
    if (present.some((member) => member.name?.toLowerCase() === name.toLowerCase())) {
      return `${name} is already here. If that's you, sign in with your passkey. Otherwise pick another name.`;
    }
    const member = this.addMember(name, account);
    this.broadcast({ type: 'member', member: { id: member, name } });
    return null;
  }

  /** Hands a person over to another account, unless that one is here already. */
  handOver(from: string, to: string): void {
    this.sql.exec('UPDATE OR IGNORE members SET account = ? WHERE account = ?', to, from);
  }

  /** The account of whoever has this sign-in from before there were accounts: this one, unless they already have another. */
  async adopt(login: string, account: string): Promise<string | null> {
    if (!exists(this.ctx.storage)) return null;
    const [found] = this.sql.exec<{ member: number }>('SELECT member FROM logins WHERE hash = ?', await hash(login)).toArray();
    if (!found) return null;
    this.sql.exec('UPDATE OR IGNORE members SET account = ? WHERE id = ? AND account IS NULL', account, found.member);
    return this.sql.exec<{ account: string | null }>('SELECT account FROM members WHERE id = ?', found.member).one().account;
  }

  // ---- Live connection --------------------------------------------------

  override async fetch(request: Request): Promise<Response> {
    const { 0: client, 1: server } = new WebSocketPair();
    const member = this.memberWith(request.headers.get('x-account') ?? '');
    if (member === null) {
      // A browser can't see why an upgrade was refused, so accept it and say so in the close code.
      server.accept();
      server.close(exists(this.ctx.storage) ? CLOSED.notSignedIn : CLOSED.noGroup);
      return new Response(null, { status: 101, webSocket: client });
    }
    this.ctx.acceptWebSocket(server);
    server.serializeAttachment(member);
    this.send(server, this.welcome(member));
    this.broadcast({ type: 'online', members: this.online() });
    return new Response(null, { status: 101, webSocket: client });
  }

  override async webSocketMessage(socket: WebSocket, raw: string | ArrayBuffer): Promise<void> {
    const command = parseCommand(raw);
    if (command === null) return this.send(socket, { type: 'refused', reason: "That didn't work. Try again." });
    await this.handle(command, socket.deserializeAttachment() as number, socket);
  }

  override webSocketClose(socket: WebSocket): void {
    if (exists(this.ctx.storage)) this.broadcast({ type: 'online', members: this.online(socket) });
  }

  private async handle(command: Command, member: number, socket: WebSocket): Promise<void> {
    switch (command.type) {
      case 'say':
        return this.say(command, member, socket);
      case 'delete':
        return this.delete(command.message, member);
      case 'history':
        return this.send(socket, this.history(command.channel, command.before));
      case 'read':
        return this.markRead(command.channel, member);
      case 'add-channel':
        return this.addChannel(command.name, socket);
      case 'new-game':
        return this.startGame(command.against, member, socket);
      case 'move':
        return this.move(command, member, socket);
      case 'resign':
        return this.endGame(command.channel, member, 'resigned');
      case 'replace-invite':
        this.sql.exec('UPDATE about SET invite = ?', randomCode(16));
        return this.broadcast({ type: 'invite', invite: this.about().invite });
      case 'leave':
        return this.leave(member, command.erase);
    }
  }

  private say(command: Extract<Command, { type: 'say' }>, member: number, socket: WebSocket): void {
    const { channel, text, nonce } = command;
    const refuse = (reason: string): void => this.send(socket, { type: 'refused', reason, nonce });
    if (!this.hasChannel(channel)) return refuse('That channel is gone.');

    // A phone that lost its connection resends what it isn't sure arrived.
    const [before] = this.sql
      .exec<Row>('SELECT id, channel, member, text, at FROM messages WHERE member = ? AND nonce = ?', member, nonce)
      .toArray();
    if (before) return this.send(socket, { type: 'said', message: before, nonce });
    if (this.isFlooding(member)) return refuse('Slow down a little.');

    const message = this.sql
      .exec<Row>(
        'INSERT INTO messages (channel, member, text, at, nonce, ply) VALUES (?, ?, ?, ?, ?, ?) RETURNING id, channel, member, text, at',
        channel, member, text, Date.now(), nonce, this.games().get(channel)?.moves.length ?? null,
      )
      .one();
    this.setRead(member, channel, message.id);
    this.broadcast({ type: 'said', message, nonce });
  }

  private delete(id: number, member: number): void {
    const [gone] = this.sql
      .exec<{ channel: number }>('DELETE FROM messages WHERE id = ? AND member = ? RETURNING channel', id, member)
      .toArray();
    if (gone) this.broadcast({ type: 'deleted', channel: gone.channel, messages: [id] });
  }

  private history(channel: number, before?: number): GroupEvent {
    const rows = this.sql
      .exec<Row>(
        'SELECT id, channel, member, text, at FROM messages WHERE channel = ? AND id < ? ORDER BY id DESC LIMIT ?',
        channel, before ?? Number.MAX_SAFE_INTEGER, PAGE + 1,
      )
      .toArray();
    const page = { type: 'history', channel, messages: rows.slice(0, PAGE).reverse(), more: rows.length > PAGE } as const;
    return before === undefined ? page : { ...page, before };
  }

  private markRead(channel: number, member: number): void {
    const { newest } = this.sql
      .exec<{ newest: number | null }>('SELECT max(id) AS newest FROM messages WHERE channel = ?', channel)
      .one();
    if (newest === null) return;
    this.setRead(member, channel, newest);
    for (const socket of this.ctx.getWebSockets()) {
      if (socket.deserializeAttachment() === member) this.send(socket, { type: 'read', channel });
    }
  }

  private addChannel(name: string, socket: WebSocket): void {
    const taken = this.sql.exec('SELECT 1 FROM channels WHERE name = ? COLLATE NOCASE', name).toArray().length > 0;
    if (taken) return this.send(socket, { type: 'refused', reason: `There is already a channel called ${name}.` });
    const { total } = this.sql.exec<{ total: number }>("SELECT count(*) AS total FROM channels WHERE name <> ''").one();
    if (total >= LIMITS.channels) return this.send(socket, { type: 'refused', reason: 'This group has all the channels it can hold.' });
    const { id } = this.sql.exec<{ id: number }>('INSERT INTO channels (name) VALUES (?) RETURNING id', name).one();
    this.broadcast({ type: 'channel', channel: { id, name, unread: 0, game: null } });
  }

  // ---- Games --------------------------------------------------------------

  private startGame(against: number, member: number, socket: WebSocket): void {
    const refuse = (reason: string): void => this.send(socket, { type: 'refused', reason });
    if (against === member) return refuse('Pick someone else to play against.');
    if (!this.present().some(({ id }) => id === against)) return refuse('They are no longer here.');
    const running = [...this.games().values()].filter((game) => !game.ended).length;
    if (running >= LIMITS.games) return refuse('Finish a few games first.');

    const game = Math.random() < 0.5 ? newGame(member, against) : newGame(against, member);
    const { id } = this.sql.exec<{ id: number }>("INSERT INTO channels (name) VALUES ('') RETURNING id").one();
    this.sql.exec('INSERT INTO games (channel, game) VALUES (?, ?)', id, JSON.stringify(game));
    this.broadcast({ type: 'channel', channel: { id, name: '', unread: 0, game } });
  }

  private move({ channel, ply, move }: Extract<Command, { type: 'move' }>, member: number, socket: WebSocket): void {
    const game = this.games().get(channel);
    if (!game || game.moves.length !== ply) return; // Already played, or overtaken; the game they were sent since then says so.
    const next = play(game, member, move);
    if (!next) return this.send(socket, { type: 'refused', reason: "That move isn't allowed." });
    this.save(channel, next);
  }

  private endGame(channel: number, member: number, how: 'resigned' | 'left'): void {
    const game = this.games().get(channel);
    const over = game && giveUp(game, member, how);
    if (over) this.save(channel, over);
  }

  private games(): Map<number, Game> {
    const rows = this.sql.exec<{ channel: number; game: string }>('SELECT channel, game FROM games').toArray();
    return new Map(rows.map(({ channel, game }) => [channel, JSON.parse(game) as Game]));
  }

  private save(channel: number, game: Game): void {
    this.sql.exec('UPDATE games SET game = ? WHERE channel = ?', JSON.stringify(game), channel);
    this.broadcast({ type: 'game', channel, game });
  }

  private async leave(member: number, erase: boolean): Promise<void> {
    for (const channel of this.games().keys()) this.endGame(channel, member, 'left');
    this.sql.exec('UPDATE members SET name = NULL, account = NULL WHERE id = ?', member);
    for (const table of ['logins', 'reads']) this.sql.exec(`DELETE FROM ${table} WHERE member = ?`, member);
    if (erase) this.eraseMessagesOf(member);

    for (const socket of this.ctx.getWebSockets()) {
      if (socket.deserializeAttachment() === member) socket.close(CLOSED.left);
    }
    if (this.present().length === 0) return this.ctx.storage.deleteAll();
    this.broadcast({ type: 'member', member: { id: member, name: null } });
  }

  private eraseMessagesOf(member: number): void {
    const gone = this.sql
      .exec<{ id: number; channel: number }>('DELETE FROM messages WHERE member = ? RETURNING id, channel', member)
      .toArray();
    for (const [channel, messages] of Map.groupBy(gone, (message) => message.channel)) {
      this.broadcast({ type: 'deleted', channel, messages: messages.map((message) => message.id) });
    }
  }

  // ---- Reading and writing ----------------------------------------------

  private welcome(member: number): GroupEvent {
    return {
      type: 'welcome',
      you: member,
      ...this.about(),
      members: this.sql.exec<{ id: number; name: string | null }>('SELECT id, name FROM members ORDER BY id').toArray(),
      channels: this.channelsFor(member),
      online: this.online(),
    };
  }

  private channelsFor(member: number): Channel[] {
    const games = this.games();
    return this.sql
      .exec<{ id: number; name: string; unread: number }>(
        `SELECT id, name, (SELECT count(*) FROM (
           SELECT 1 FROM messages WHERE channel = channels.id AND id > coalesce(
             (SELECT message FROM reads WHERE member = ? AND channel = channels.id), 0) LIMIT 100)) AS unread
         FROM channels ORDER BY id`,
        member,
      )
      .toArray()
      .map((channel) => ({ ...channel, game: games.get(channel.id) ?? null }));
  }

  private about(): { name: string; invite: string } {
    return this.sql.exec<{ name: string; invite: string }>('SELECT name, invite FROM about').one();
  }

  /** The people here now, without those who have left. */
  private present(): Member[] {
    return this.sql.exec<{ id: number; name: string }>('SELECT id, name FROM members WHERE name IS NOT NULL').toArray();
  }

  private addMember(name: string, account: string): number {
    const { id } = this.sql.exec<{ id: number }>('INSERT INTO members (name, joined, account) VALUES (?, ?, ?) RETURNING id', name, Date.now(), account).one();
    // Someone new starts caught up instead of with a wall of unread messages.
    this.sql.exec('INSERT INTO reads (member, channel, message) SELECT ?, channel, max(id) FROM messages GROUP BY channel', id);
    return id;
  }

  private memberWith(account: string): number | null {
    if (!exists(this.ctx.storage)) return null;
    const [member] = this.sql.exec<{ id: number }>('SELECT id FROM members WHERE account = ?', account).toArray();
    return member?.id ?? null;
  }

  private setRead(member: number, channel: number, message: number): void {
    this.sql.exec('INSERT OR REPLACE INTO reads (member, channel, message) VALUES (?, ?, ?)', member, channel, message);
  }

  private hasChannel(channel: number): boolean {
    return this.sql.exec('SELECT 1 FROM channels WHERE id = ?', channel).toArray().length > 0;
  }

  private opensWith(invite: string): boolean {
    return exists(this.ctx.storage) && this.about().invite === invite;
  }

  private isFlooding(member: number): boolean {
    const now = Date.now();
    const recent = (this.recentlySaid.get(member) ?? []).filter((at) => at > now - BURST.within);
    this.recentlySaid.set(member, [...recent, now].slice(-BURST.messages));
    return recent.length >= BURST.messages;
  }

  // ---- Sending ------------------------------------------------------------

  private online(except?: WebSocket): number[] {
    const sockets = this.ctx.getWebSockets().filter((socket) => socket !== except && socket.readyState === WebSocket.OPEN);
    return [...new Set(sockets.map((socket) => socket.deserializeAttachment() as number))];
  }

  private send(socket: WebSocket, event: GroupEvent): void {
    if (socket.readyState === WebSocket.OPEN) socket.send(JSON.stringify(event));
  }

  private broadcast(event: GroupEvent): void {
    for (const socket of this.ctx.getWebSockets()) this.send(socket, event);
  }
}

type Row = Message & Record<string, SqlStorageValue>;
