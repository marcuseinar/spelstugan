import { DurableObject } from 'cloudflare:workers';
import type { Game } from '../shared/chess';
import { CLAUDE, giveUp, isPlayer, newGame, play, turnOf } from '../shared/chess';
import type { Channel, Command, GroupEvent, Member, Message } from '../shared/protocol';
import { CLOSED, LIMITS } from '../shared/protocol';
import type { Line } from './claude';
import { reasonForSilence, talk } from './claude';
import { chooseMove } from './engine';
import type { Env } from './index';
import { parseCommand } from './input';
import { hash, randomCode } from './secrets';

const PAGE = 50;
const DEVICE_CODE_LIFETIME = 10 * 60_000;
const CLAUDE_MOVES_AFTER = 700;
const CLAUDE_LISTENS_FOR = 1500;
const CLAUDE_REMEMBERS = 8;
const BURST = { messages: 15, within: 10_000 };

/** Applied in order, once each. Add to the end; never edit one that has shipped. */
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
];

export type Entry = { readonly token: string } | { readonly refused: string };
export type Preview = { readonly name: string; readonly members: readonly string[]; readonly alreadyIn: boolean };

/**
 * One group of friends: its people, channels and messages, and everyone's live connection.
 *
 * A member is a person. How they prove it lives in `logins`, separately, so that
 * passkeys or Apple sign-in can be added as another way to get a login.
 */
export class Group extends DurableObject<Env> {
  private readonly sql = this.ctx.storage.sql;
  private readonly recentlySaid = new Map<number, number[]>();
  private readonly claudeListensIn = new Set<number>();

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    if (this.exists()) this.migrate();
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong'));
  }

  // ---- Getting in -------------------------------------------------------

  async create(groupName: string, memberName: string): Promise<Entry> {
    if (this.exists()) return { refused: 'That group already exists.' };
    this.migrate();
    this.sql.exec('INSERT INTO about (name, invite) VALUES (?, ?)', groupName, randomCode(16));
    this.sql.exec("INSERT INTO channels (name) VALUES ('general')");
    return { token: await this.logIn(this.addMember(memberName)) };
  }

  async preview(invite: string, token: string): Promise<Preview | null> {
    const alreadyIn = (await this.memberWith(token)) !== null;
    if (!alreadyIn && !this.opensWith(invite)) return null;
    return { name: this.about().name, members: this.present().map((member) => member.name as string), alreadyIn };
  }

  /** What the group is called, but only to someone who is in it. */
  async nameFor(token: string): Promise<string | null> {
    return (await this.memberWith(token)) === null ? null : this.about().name;
  }

  async join(invite: string, name: string): Promise<Entry> {
    if (!this.opensWith(invite)) return { refused: 'This invite no longer works. Ask for a new link.' };
    const present = this.present();
    if (present.length >= LIMITS.members) return { refused: 'This group is full.' };
    if (present.some((member) => member.name?.toLowerCase() === name.toLowerCase())) {
      return { refused: `${name} is already here. If that's you, get a sign-in link from the device you used before. Otherwise pick another name.` };
    }
    const member = this.addMember(name);
    this.broadcast({ type: 'member', member: { id: member, name } });
    return { token: await this.logIn(member) };
  }

  /** Swaps a code made on one device for a login on another. Each code works once. */
  async addDevice(code: string): Promise<Entry> {
    const refused = { refused: 'This link has been used or is too old. Make a new one on your other device.' };
    if (!this.exists()) return refused;
    const [found] = this.sql
      .exec<{ member: number }>('DELETE FROM device_codes WHERE hash = ? AND expires > ? RETURNING member', await hash(code), Date.now())
      .toArray();
    return found ? { token: await this.logIn(found.member) } : refused;
  }

  // ---- Live connection --------------------------------------------------

  override async fetch(request: Request): Promise<Response> {
    const { 0: client, 1: server } = new WebSocketPair();
    const member = await this.memberWith(request.headers.get('x-login') ?? '');
    if (member === null) {
      // A browser can't see why an upgrade was refused, so accept it and say so in the close code.
      server.accept();
      server.close(this.exists() ? CLOSED.notSignedIn : CLOSED.noGroup);
      return new Response(null, { status: 101, webSocket: client });
    }
    this.ctx.acceptWebSocket(server);
    server.serializeAttachment(member);
    this.send(server, this.welcome(member));
    this.broadcast({ type: 'online', members: this.online() });
    // If we were restarted while it was Claude's turn, someone coming back gets the game going again.
    for (const channel of this.games().keys()) this.claudeMoves(channel);
    return new Response(null, { status: 101, webSocket: client });
  }

  override async webSocketMessage(socket: WebSocket, raw: string | ArrayBuffer): Promise<void> {
    const command = parseCommand(raw);
    if (command === null) return this.send(socket, { type: 'refused', reason: "That didn't work. Try again." });
    await this.handle(command, socket.deserializeAttachment() as number, socket);
  }

  override webSocketClose(socket: WebSocket): void {
    if (this.exists()) this.broadcast({ type: 'online', members: this.online(socket) });
  }

  private async handle(command: Command, member: number, socket: WebSocket): Promise<void> {
    switch (command.type) {
      case 'say':
        if (this.say(command, member, socket)) await this.claudeAnswers(command.channel, socket);
        return;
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
        return this.endGame(command.channel, member, 'resigned', socket);
      case 'replace-invite':
        this.sql.exec('UPDATE about SET invite = ?', randomCode(16));
        return this.broadcast({ type: 'invite', invite: this.about().invite });
      case 'device-code':
        return this.send(socket, { type: 'device-code', code: await this.newDeviceCode(member) });
      case 'leave':
        return this.leave(member, command.erase);
    }
  }

  /** Whether this was a new message that Claude should answer. */
  private say(command: Extract<Command, { type: 'say' }>, member: number, socket: WebSocket): boolean {
    const { channel, text, nonce } = command;
    const refuse = (reason: string): false => {
      this.send(socket, { type: 'refused', reason, nonce });
      return false;
    };
    if (!this.hasChannel(channel)) return refuse('That channel is gone.');

    // A phone that lost its connection resends what it isn't sure arrived.
    const [before] = this.sql
      .exec<Row>('SELECT id, channel, member, text, at FROM messages WHERE member = ? AND nonce = ?', member, nonce)
      .toArray();
    if (before) {
      this.send(socket, { type: 'said', message: before, nonce });
      return false;
    }
    if (this.isFlooding(member)) return refuse('Slow down a little.');

    const message = this.post(channel, member, text, nonce);
    this.setRead(member, channel, message.id);
    // Players talk to Claude by just talking. Those watching say its name, so they can also talk among themselves.
    const game = this.games().get(channel);
    return game !== undefined && isPlayer(game, CLAUDE) && (isPlayer(game, member) || /\bclaude\b/i.test(text));
  }

  private post(channel: number, member: number, text: string, nonce: string): Message {
    const message = this.sql
      .exec<Row>(
        'INSERT INTO messages (channel, member, text, at, nonce, ply) VALUES (?, ?, ?, ?, ?, ?) RETURNING id, channel, member, text, at',
        channel, member, text, Date.now(), nonce, this.games().get(channel)?.moves.length ?? null,
      )
      .one();
    this.broadcast({ type: 'said', message, nonce });
    return message;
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
    if (against !== CLAUDE && !this.present().some(({ id }) => id === against)) return refuse('They are no longer here.');
    const running = [...this.games().values()].filter((game) => !game.ended).length;
    if (running >= LIMITS.games) return refuse('Finish a few games first.');

    const game = Math.random() < 0.5 ? newGame(member, against) : newGame(against, member);
    const { id } = this.sql.exec<{ id: number }>("INSERT INTO channels (name) VALUES ('') RETURNING id").one();
    this.sql.exec('INSERT INTO games (channel, game) VALUES (?, ?)', id, JSON.stringify(game));
    this.broadcast({ type: 'channel', channel: { id, name: '', unread: 0, game } });
    this.claudeMoves(id);
  }

  private async move({ channel, ply, move }: Extract<Command, { type: 'move' }>, member: number, socket: WebSocket): Promise<void> {
    const game = this.games().get(channel);
    if (!game || game.moves.length !== ply) return; // Already played, or overtaken; the game they were sent since then says so.
    const next = play(game, member, move);
    if (!next) return this.send(socket, { type: 'refused', reason: "That move isn't allowed." });
    this.save(channel, next);
    if (next.ended) return this.claudeAnswers(channel, socket);
    if (turnOf(next) !== CLAUDE) return;
    await scheduler.wait(CLAUDE_MOVES_AFTER);
    if (this.claudeMoves(channel)?.ended) await this.claudeAnswers(channel, socket);
  }

  private async endGame(channel: number, member: number, how: 'resigned' | 'left', socket?: WebSocket): Promise<void> {
    const game = this.games().get(channel);
    const over = game && giveUp(game, member, how);
    if (!over) return;
    this.save(channel, over);
    if (socket) await this.claudeAnswers(channel, socket);
  }

  private games(): Map<number, Game> {
    const rows = this.sql.exec<{ channel: number; game: string }>('SELECT channel, game FROM games').toArray();
    return new Map(rows.map(({ channel, game }) => [channel, JSON.parse(game) as Game]));
  }

  private save(channel: number, game: Game): void {
    this.sql.exec('UPDATE games SET game = ? WHERE channel = ?', JSON.stringify(game), channel);
    this.broadcast({ type: 'game', channel, game });
  }

  // ---- Claude ---------------------------------------------------------------

  /** Plays Claude's move if it is Claude's turn. The chess engine picks it, so this costs nothing. */
  private claudeMoves(channel: number): Game | undefined {
    const game = this.games().get(channel);
    if (!game || turnOf(game) !== CLAUDE) return undefined;
    const next = play(game, CLAUDE, chooseMove(game.moves));
    if (!next) return undefined;
    this.save(channel, next);
    return next;
  }

  /** The only place that uses the Claude API, and pays for it: one short call for what was just said. */
  private async claudeAnswers(channel: number, socket: WebSocket): Promise<void> {
    const key = this.env.ANTHROPIC_API_KEY;
    const listening = this.games().get(channel);
    if (!key || !listening || !isPlayer(listening, CLAUDE) || this.claudeListensIn.has(channel)) return;

    // Several messages in a row get one answer.
    this.claudeListensIn.add(channel);
    await scheduler.wait(CLAUDE_LISTENS_FOR);
    this.claudeListensIn.delete(channel);
    const game = this.games().get(channel);
    if (!game) return;

    this.broadcast({ type: 'claude-writing', channel, writing: true });
    try {
      const budget = this.env.BUDGET.get(this.env.BUDGET.idFromName('everyone'));
      if (!(await budget.spend())) {
        return this.send(socket, { type: 'refused', reason: 'Claude has talked enough for today, but still plays.' });
      }
      const text = await talk(key, game, this.lastLines(channel, game));
      if (text !== null && this.hasChannel(channel)) this.post(channel, CLAUDE, text, crypto.randomUUID());
    } catch (error) {
      this.send(socket, { type: 'refused', reason: reasonForSilence(error) });
    } finally {
      this.broadcast({ type: 'claude-writing', channel, writing: false });
    }
  }

  /** The end of the conversation, with roles instead of names: nobody's name leaves the group. */
  private lastLines(channel: number, game: Game): Line[] {
    return this.sql
      .exec<{ member: number; text: string }>('SELECT member, text FROM messages WHERE channel = ? ORDER BY id DESC LIMIT ?', channel, CLAUDE_REMEMBERS)
      .toArray()
      .reverse()
      .map(({ member, text }) => ({ who: member === CLAUDE ? 'You' : isPlayer(game, member) ? 'Opponent' : `Friend ${member}`, text }));
  }

  private async leave(member: number, erase: boolean): Promise<void> {
    for (const channel of this.games().keys()) await this.endGame(channel, member, 'left');
    this.sql.exec('UPDATE members SET name = NULL WHERE id = ?', member);
    for (const table of ['logins', 'device_codes', 'reads']) this.sql.exec(`DELETE FROM ${table} WHERE member = ?`, member);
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
      claudeTalks: Boolean(this.env.ANTHROPIC_API_KEY),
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

  private addMember(name: string): number {
    const { id } = this.sql.exec<{ id: number }>('INSERT INTO members (name, joined) VALUES (?, ?) RETURNING id', name, Date.now()).one();
    // Someone new starts caught up instead of with a wall of unread messages.
    this.sql.exec('INSERT INTO reads (member, channel, message) SELECT ?, channel, max(id) FROM messages GROUP BY channel', id);
    return id;
  }

  private async logIn(member: number): Promise<string> {
    const token = randomCode(32);
    this.sql.exec('INSERT INTO logins (hash, member, created) VALUES (?, ?, ?)', await hash(token), member, Date.now());
    return token;
  }

  private async memberWith(token: string): Promise<number | null> {
    if (!this.exists()) return null;
    const [login] = this.sql.exec<{ member: number }>('SELECT member FROM logins WHERE hash = ?', await hash(token)).toArray();
    return login?.member ?? null;
  }

  private async newDeviceCode(member: number): Promise<string> {
    const code = randomCode(16);
    this.sql.exec('DELETE FROM device_codes WHERE member = ? OR expires <= ?', member, Date.now());
    this.sql.exec('INSERT INTO device_codes (hash, member, expires) VALUES (?, ?, ?)', await hash(code), member, Date.now() + DEVICE_CODE_LIFETIME);
    return code;
  }

  private setRead(member: number, channel: number, message: number): void {
    this.sql.exec('INSERT OR REPLACE INTO reads (member, channel, message) VALUES (?, ?, ?)', member, channel, message);
  }

  private hasChannel(channel: number): boolean {
    return this.sql.exec('SELECT 1 FROM channels WHERE id = ?', channel).toArray().length > 0;
  }

  private opensWith(invite: string): boolean {
    return this.exists() && this.about().invite === invite;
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

  // ---- Storage --------------------------------------------------------------

  private exists(): boolean {
    return this.ctx.storage.kv.get('schema') !== undefined;
  }

  private migrate(): void {
    const done = this.ctx.storage.kv.get<number>('schema') ?? 0;
    if (done === MIGRATIONS.length) return;
    this.ctx.storage.transactionSync(() => {
      for (const migration of MIGRATIONS.slice(done)) this.sql.exec(migration);
      this.ctx.storage.kv.put('schema', MIGRATIONS.length);
    });
  }
}

type Row = Message & Record<string, SqlStorageValue>;
