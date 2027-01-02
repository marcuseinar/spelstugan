import { DurableObject } from 'cloudflare:workers';
import { chance } from '../shared/chance';
import type { Game, Kind } from '../shared/game';
import { GAMES, giveUp, howItEnded, isPlayer, keenOf, makesSense, newGame, opponentsOf, play, playerOf, seenBy, stillIn, turnOf, wordsFor } from '../shared/game';
import type { Channel, Command, Glance, GroupEvent, Invitation, Last, Member, Message, Reaction, Roles, Wishes } from '../shared/protocol';
import { canManage, CLOSED, LIMITS, VERSION } from '../shared/protocol';
import type { Time } from '../shared/time';
import { inWords, isLate, isStrict, remindAt, tick, upAt, withMoreTime, withTime } from '../shared/time';
import type { Trouble } from '../shared/trouble';
import { listOf } from '../shared/words';
import type { Env } from './index';
import { parseCommand } from './input';
import { MESSAGE, Meter, NEW_GROUP, REQUEST } from './meter';
import type { Address } from './push';
import { send } from './push';
import { hash, randomCode } from './secrets';
import { reportOurs, warn } from './trouble';

const PAGE = 50;
const MOST_HELD = 500; // messages of one channel that a phone gets back at once
const LATELY = 200; // messages
const LAST = 'id, member, substr(text, 1, 120) AS text, at';
const DEVICE_CODE_LIFETIME = 10 * 60_000;
const HOME_SCREEN_CODE_LIFETIME = 24 * 60 * 60_000; // people don't always open a new icon at once
const SIGN_OF_LIFE = 60_000; // an app that someone looks at sends one every 25 seconds (see live.ts)
const BURST = { messages: 15, within: 10_000 };
const IN_A_ROW = 5 * 60_000; // of messages this close together, only the first makes a sound
const MOST_TROUBLE = 20; // reports a day. Anyone could send them, and by then we know.
const OUR_FACE = '/icon-180.png';
const FULL = 'Finish a few games first.';
const HAD_ENOUGH = 4429; // Not in CLOSED, so the app goes on trying by itself, and gets in again after midnight.
const EVERYONE = 0; // nobody's number, for what all people do together
const MOST_TOLD = 200; // characters of a message: a notification shows little more, and can hold 4 kB

/** Applied in order, once each. Add to the end; never edit one that has shipped, not even after its delivery was undone. */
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
  `ALTER TABLE messages ADD COLUMN reply INTEGER;
   CREATE TABLE reactions (message INTEGER NOT NULL, member INTEGER NOT NULL, emoji TEXT NOT NULL, PRIMARY KEY (message, member)) WITHOUT ROWID;`,
  // Devices that asked to be told when it is their turn. One browser has one login here.
  `CREATE TABLE devices (endpoint TEXT PRIMARY KEY, login TEXT NOT NULL, member INTEGER NOT NULL, keys TEXT NOT NULL, home TEXT NOT NULL);`,
  `ALTER TABLE messages ADD COLUMN about INTEGER;`,
  // A device can be told about messages as well, and choose either.
  `ALTER TABLE devices ADD COLUMN turns INTEGER NOT NULL DEFAULT 1;
   ALTER TABLE devices ADD COLUMN messages INTEGER NOT NULL DEFAULT 0;`,
  `ALTER TABLE members ADD COLUMN manages INTEGER NOT NULL DEFAULT 0;`,
  // Games say which one they are and list their players. White and black stay as well, for the version before this one.
  `UPDATE games SET game = json_set(game, '$.kind', 'chess', '$.players', json_array(json_extract(game, '$.white'), json_extract(game, '$.black')))
   WHERE json_extract(game, '$.players') IS NULL;`,
  `ALTER TABLE messages ADD COLUMN spot TEXT;`,
  `CREATE TABLE pictures (member INTEGER PRIMARY KEY, address TEXT NOT NULL, jpeg BLOB NOT NULL);`,
  `ALTER TABLE messages ADD COLUMN line TEXT;`,
  // Messages stay at their table when it plays a rematch. This is the channel that the game they were written in moved to.
  `ALTER TABLE messages ADD COLUMN past INTEGER;
   CREATE INDEX messages_by_past ON messages (past, id) WHERE past IS NOT NULL;`,
];

/** What a table is called while this version can't follow its game. Its chat goes on. */
const GAMELESS = 'A table on hold';

/** Who is on a connection, and whether they were looking when we last heard. */
interface Seat {
  readonly member: number;
  readonly here: boolean;
  readonly since: number;
}

/** What someone did who is out of a game that goes on. */
const GONE = { resigned: 'gave up', left: 'left', time: 'ran out of time' } as const;

/** For a notification: how it goes in a game, or what someone said. */
interface News {
  readonly title: string;
  readonly body: string;
  readonly said?: { readonly id: number; readonly silent: boolean };
}

export type Entry = { readonly token: string } | { readonly refused: string };

/**
 * One group of friends: its people, channels and messages, and everyone's live connection.
 *
 * A member is a person. How they prove it lives in `logins`, separately, so that
 * passkeys or Apple sign-in can be added as another way to get a login.
 */
export class Group extends DurableObject<Env> {
  private readonly meter = new Meter(this.ctx.storage);
  private readonly sql = this.meter.sql;
  private readonly recentlySaid = new Map<number, number[]>();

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

  /** Counts one more new group, unless there were too many today. Only for the group that counts them all, see groups.ts. */
  async mayStart(): Promise<boolean> {
    if (!this.meter.start(EVERYONE)) return false;
    if (this.meter.stop(EVERYONE, NEW_GROUP)) this.ctx.waitUntil(warn(this.env, 'So many groups were started that nobody can start another until midnight, UTC.'));
    return true;
  }

  async preview(invite: string, token: string): Promise<Invitation | null> {
    const alreadyIn = await this.knows(token);
    if (!alreadyIn && !this.opensWith(invite)) return null;
    return { ...this.glance(), alreadyIn };
  }

  /** Whether this is the login of someone who is in the group. */
  async knows(token: string): Promise<boolean> {
    return (await this.memberWith(token)) !== null;
  }

  /** A code to bring this login along to the app on someone's Home Screen. */
  async codeFor(token: string): Promise<string | null> {
    const member = await this.memberWith(token);
    return member === null ? null : this.newDeviceCode(member, HOME_SCREEN_CODE_LIFETIME);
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

  /** Remembers where to reach this device and what about, or with null forgets it. `home` is the address of this group. */
  async reachAt(address: Address | null, { turns, messages }: Wishes, token: string, home: string): Promise<void> {
    const member = await this.memberWith(token);
    if (member === null) return;
    const login = await hash(token);
    this.sql.exec('DELETE FROM devices WHERE login = ?', login);
    if (address === null) return;
    this.sql.exec(
      'INSERT OR REPLACE INTO devices (endpoint, login, member, keys, home, turns, messages) VALUES (?, ?, ?, ?, ?, ?, ?)',
      address.endpoint, login, member, JSON.stringify(address.keys), home, Number(turns), Number(messages),
    );
  }

  /** Shows the others what you look like, or with null only your letter again. */
  async setPicture(jpeg: ArrayBuffer | null, address: string, token: string): Promise<void> {
    const member = await this.memberWith(token);
    if (member === null) return;
    if (jpeg === null) this.sql.exec('DELETE FROM pictures WHERE member = ?', member);
    else this.sql.exec('INSERT OR REPLACE INTO pictures (member, address, jpeg) VALUES (?, ?, ?)', member, address, jpeg);
    this.broadcast({ type: 'member', member: { id: member, name: this.nameOf(member), picture: jpeg && address } });
  }

  /** Your own picture, to bring along to another group. */
  async pictureOf(token: string): Promise<ArrayBuffer | null> {
    return this.pictureWhere('member = ?', await this.memberWith(token));
  }

  /** Anyone's picture, but only for someone who is in the group. */
  async pictureAt(address: string, token: string): Promise<ArrayBuffer | null> {
    return (await this.knows(token)) ? this.pictureWhere('address = ?', address) : null;
  }

  // ---- Live connection --------------------------------------------------

  override async fetch(request: Request): Promise<Response> {
    const { 0: client, 1: server } = new WebSocketPair();
    const member = await this.memberWith(request.headers.get('x-login') ?? '');
    if (member === null || !this.meter.start(member)) {
      // A browser can't see why an upgrade was refused, so accept it and say so in the close code.
      server.accept();
      server.close(member !== null ? HAD_ENOUGH : this.exists() ? CLOSED.notSignedIn : CLOSED.noGroup);
      return new Response(null, { status: 101, webSocket: client });
    }
    this.ctx.acceptWebSocket(server);
    this.seat(server, { member, here: true, since: Date.now() });
    this.send(server, this.welcome(member));
    this.broadcast({ type: 'online', members: this.online() });
    this.charge(member, REQUEST);
    return new Response(null, { status: 101, webSocket: client });
  }

  override async webSocketMessage(socket: WebSocket, raw: string | ArrayBuffer): Promise<void> {
    const member = this.memberOn(socket);
    if (!this.exists()) return; // Sent just before the last one left.
    if (!this.meter.start(member)) return socket.close(HAD_ENOUGH);
    await this.answer(raw, member, socket);
    if (this.exists()) this.charge(member, MESSAGE);
  }

  private async answer(raw: string | ArrayBuffer, member: number, socket: WebSocket): Promise<void> {
    const command = parseCommand(raw);
    if (command === null) return this.send(socket, { type: 'refused', reason: "That didn't work. Try again." });
    if (!this.isIn(member)) return; // Sent just before they left or were removed.
    if (!this.allows(command, member)) return this.send(socket, { type: 'refused', reason: "You can't do that in this group." });
    try {
      await this.handle(command, member, socket);
    } catch (error) {
      this.send(socket, { type: 'refused', reason: "That didn't work. Try again." });
      this.ctx.waitUntil(reportOurs(this.env, error));
    }
  }

  private charge(member: number, besides: number): void {
    if (this.meter.stop(member, besides)) this.ctx.waitUntil(warn(this.env, 'Someone asked for so much that they are shut out until midnight, UTC.'));
  }

  override webSocketClose(socket: WebSocket): void {
    if (this.exists()) this.broadcast({ type: 'online', members: this.online(socket) });
  }

  private allows(command: Command, member: number): boolean {
    const roles = this.roles();
    switch (command.type) {
      case 'let-manage':
        return member === roles.owner;
      case 'remove':
        return canManage(roles, member) && command.member !== roles.owner;
      case 'rename':
      case 'replace-invite':
        return canManage(roles, member);
      default:
        return true;
    }
  }

  private async handle(command: Command, member: number, socket: WebSocket): Promise<void> {
    switch (command.type) {
      case 'say':
        return this.say(command, member, socket);
      case 'react':
        return this.react(command.message, command.emoji, member);
      case 'typing':
        return this.broadcast({ type: 'typing', channel: command.channel, member }, member);
      case 'point':
        return this.broadcast({ ...command, type: 'pointing', member }, member);
      case 'here':
        this.seat(socket, { member, here: command.here, since: Date.now() });
        return this.broadcast({ type: 'online', members: this.online() });
      case 'delete':
        return this.delete(command.message, member);
      case 'history':
        return this.send(socket, this.history(command));
      case 'read':
        return this.markRead(command.channel, member);
      case 'add-channel':
        return this.addChannel(command.name, socket);
      case 'new-game':
        return this.startGame(command, member, socket);
      case 'move':
        return this.move(command, member, socket);
      case 'resign':
        if (command.round !== undefined && command.round !== (this.games().get(command.channel)?.round ?? 0)) return;
        return this.endGame(command.channel, member, 'resigned');
      case 'rematch':
      case 'auto-rematch':
        return this.wantRematch(command, member, socket);
      case 'more-time':
      case 'time-out':
        return this.decide(command, member);
      case 'rename':
        this.sql.exec('UPDATE about SET name = ?', command.name);
        return this.broadcast({ type: 'renamed', name: command.name });
      case 'let-manage':
        this.sql.exec('UPDATE members SET manages = ? WHERE id = ? AND name IS NOT NULL', Number(command.manages), command.member);
        return this.broadcast({ type: 'roles', ...this.roles() });
      case 'remove':
        if (!this.isIn(command.member)) return;
        this.letGo(command.member, CLOSED.removed);
        return this.replaceInvite(); // The link they came in by would let them straight back.
      case 'replace-invite':
        return this.replaceInvite();
      case 'device-code':
        return this.send(socket, { type: 'device-code', code: await this.newDeviceCode(member, DEVICE_CODE_LIFETIME) });
      case 'leave':
        return this.leave(member, command.erase);
    }
  }

  private say(command: Extract<Command, { type: 'say' }>, member: number, socket: WebSocket): void {
    const { channel, text, nonce, replyTo, about, spot, line } = command;
    const refuse = (reason: string): void => this.send(socket, { type: 'refused', reason, nonce });
    if (!this.hasChannel(channel)) return refuse('That channel is gone.');

    // A phone that lost its connection resends what it isn't sure arrived.
    const [before] = this.messages('m.member = ? AND m.nonce = ?', member, nonce);
    if (before) return this.send(socket, { type: 'said', message: before, nonce });
    if (this.isFlooding(member)) return refuse('Slow down a little.');

    // You can comment on a move without having the chat open, so writing doesn't mean you have read the rest.
    const hasUnread = this.hasUnread(member, channel);
    const game = this.games().get(channel);
    const played = game?.moves.length ?? null;
    const moment = played === null || about === undefined || about > played ? null : about;
    const tried = (moment !== null && line && GAMES[game!.kind].tryOut?.(game!.moves.slice(0, moment), line)) || null;
    const mark = moment === null ? null : (spot ?? null);
    const move = moment === 0 && !mark && !tried ? null : moment; // Nobody played the start, but you can point at it, or try something from there.
    const { id } = this.sql
      .exec<{ id: number }>(
        `INSERT INTO messages (channel, member, text, at, nonce, ply, about, spot, line, reply)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, (SELECT id FROM messages WHERE id = ? AND ? IN (channel, past))) RETURNING id`,
        channel, member, text, Date.now(), nonce, played, move, mark, tried && JSON.stringify(tried), replyTo ?? null, channel,
      )
      .one();
    if (!hasUnread) this.setRead(member, channel, id);
    this.spread(id, nonce, game);
  }

  /** Lets everyone have a message that was just written. */
  private spread(id: number, nonce: string, game?: Game): void {
    const message = this.messages('m.id = ?', id)[0]!;
    this.broadcast({ type: 'said', message, nonce });
    this.passOn(message, game);
  }

  private react(id: number, emoji: string | null, member: number): void {
    if (this.messages('m.id = ?', id).length === 0) return;
    if (emoji === null) this.sql.exec('DELETE FROM reactions WHERE message = ? AND member = ?', id, member);
    else this.sql.exec('INSERT OR REPLACE INTO reactions (message, member, emoji) VALUES (?, ?, ?)', id, member, emoji);
    this.showReactions(id);
  }

  private showReactions(id: number): void {
    const [{ reactions }, where] = [this.messages('m.id = ?', id)[0]!, this.sql.exec<Place>('SELECT channel, past FROM messages WHERE id = ?', id).one()];
    for (const channel of channelsOf(where)) this.broadcast({ type: 'reacted', channel, message: id, reactions });
  }

  private messages(where: string, ...values: SqlStorageValue[]): Message[] {
    return this.messagesIn(null, where, ...values);
  }

  /** Messages as everyone sees them: with what they answer and the reactions to them. Those from before a rematch have their moments only in the channel where that game is. */
  private messagesIn(channel: number | null, where: string, ...values: SqlStorageValue[]): Message[] {
    return this.sql
      .exec<Row>(
        `SELECT m.id, m.channel, m.member, m.text, m.at, m.ply, m.about, m.spot, m.line, m.past, r.id AS quoted, r.member AS quotedMember, substr(r.text, 1, 120) AS quotedText,
           (SELECT json_group_array(json_object('member', member, 'emoji', emoji)) FROM reactions WHERE message = m.id) AS reactions
         FROM messages m LEFT JOIN messages r ON r.id = m.reply WHERE ${where}`,
        ...values,
      )
      .toArray()
      .map(({ line, past, quoted, quotedMember, quotedText, reactions, ...message }) => ({
        ...message,
        ...(past !== null && (past === channel ? { channel } : { ply: null, about: null, spot: null })),
        line: line === null || (past !== null && past !== channel) ? null : (JSON.parse(line) as string[]),
        replyTo: quoted === null ? null : { id: quoted, member: quotedMember!, text: quotedText! },
        reactions: JSON.parse(reactions) as Reaction[],
      }));
  }

  private delete(id: number, member: number): void {
    const [gone] = this.sql
      .exec<Place>('DELETE FROM messages WHERE id = ? AND member = ? RETURNING channel, past', id, member)
      .toArray();
    if (!gone) return;
    this.sql.exec('DELETE FROM reactions WHERE message = ?', id);
    for (const channel of channelsOf(gone)) this.broadcast({ type: 'deleted', channel, member, messages: [id], last: this.lastIn(channel) });
  }

  private history({ channel, before, held = 0 }: Omit<Extract<Command, { type: 'history' }>, 'type'>): GroupEvent {
    const most = Math.min(Math.max(PAGE, held), MOST_HELD);
    const until = before ?? Number.MAX_SAFE_INTEGER;
    // Goes along both indexes and stops in time. An OR would read all that was ever written here, whenever someone opens the app.
    const ids = 'SELECT id FROM messages WHERE channel = ? AND id < ? UNION ALL SELECT id FROM messages WHERE past = ? AND id < ? ORDER BY id DESC LIMIT ?';
    const rows = this.messagesIn(channel, `m.id IN (${ids}) ORDER BY m.id DESC`, channel, until, channel, until, most + 1);
    const page = { type: 'history', channel, messages: rows.slice(0, most).reverse(), more: rows.length > most } as const;
    return before === undefined ? page : { ...page, before };
  }

  private markRead(channel: number, member: number): void {
    const { newest } = this.sql
      .exec<{ newest: number | null }>('SELECT max(id) AS newest FROM messages WHERE channel = ?', channel)
      .one();
    if (newest !== null) this.setRead(member, channel, newest); // Everything that was new can also have been deleted.
    for (const socket of this.ctx.getWebSockets()) {
      if (this.memberOn(socket) === member) this.send(socket, { type: 'read', channel });
    }
  }

  private addChannel(name: string, socket: WebSocket): void {
    const taken = this.sql.exec<{ name: string }>("SELECT name FROM channels WHERE name <> ''").toArray().map((one) => one.name.toLowerCase()); // SQLite only knows the small letters from a to z.
    if (taken.includes(name.toLowerCase())) return this.send(socket, { type: 'refused', reason: `There is already a channel called ${name}.` });
    if (taken.length >= LIMITS.channels) return this.send(socket, { type: 'refused', reason: 'This group has all the channels it can hold.' });
    const { id } = this.sql.exec<{ id: number }>('INSERT INTO channels (name) VALUES (?) RETURNING id', name).one();
    this.broadcast({ type: 'channel', channel: { id, name, unread: 0, read: 0, game: null, last: null } });
  }

  // ---- Games --------------------------------------------------------------

  private startGame({ kind, against, time }: Extract<Command, { type: 'new-game' }>, member: number, socket: WebSocket): void {
    const refuse = (reason: string): void => this.send(socket, { type: 'refused', reason });
    if (against.includes(member)) return refuse('Pick someone else to play against.');
    if (!against.every((other) => this.isIn(other))) return refuse('They are no longer here.');
    if (this.isFull()) return refuse(FULL);

    const game = this.begin(kind, shuffled([...against, member]), time);
    this.callToMove(this.addTable(game), game);
    if (time) this.setClock();
  }

  private isFull(): boolean {
    return [...this.games().values()].filter((game) => !game.ended).length >= LIMITS.games;
  }

  private begin(kind: Kind, players: readonly number[], time: Time | undefined): Game {
    const [now, plain] = [Date.now(), newGame(kind, players, chance, this.env.LANDSCAPES)];
    // An app that was opened before games listed their players looks for white and black.
    return { ...(time ? withTime(plain, time, now) : plain), ...{ white: players[0], black: players[1] }, at: now };
  }

  private addTable(game: Game): number {
    const { id } = this.sql.exec<{ id: number }>("INSERT INTO channels (name) VALUES ('') RETURNING id").one();
    this.sql.exec('INSERT INTO games (channel, game) VALUES (?, ?)', id, JSON.stringify(game));
    this.broadcast({ type: 'channel', channel: { id, name: '', unread: 0, read: 0, game, last: null } });
    return id;
  }

  protected wantRematch(command: Extract<Command, { type: 'rematch' | 'auto-rematch' }>, member: number, socket?: WebSocket): void {
    const { channel } = command;
    const game = this.games().get(channel);
    if (!game || !isPlayer(game, member) || game.next !== undefined) return;
    const others = (those: readonly number[] = []): number[] => those.filter((one) => one !== member);
    let next: Game;
    if (command.type === 'auto-rematch') next = { ...game, auto: [...others(game.auto), ...(command.on ? [member] : [])] };
    else if (!game.ended) return;
    else if (this.isFull()) return socket && this.send(socket, { type: 'refused', reason: FULL });
    else next = { ...game, wants: [...others(game.wants), member] };

    this.save(channel, next, game.at);
    if (!game.ended || keenOf(game).includes(member) || !keenOf(next).includes(member)) return;
    const rematch = this.rematch(channel, next);
    if (rematch) return this.callToMove(channel, rematch, 'The rematch has begun');
    for (const other of next.players) {
      if (!keenOf(next).includes(other)) this.tell(other, channel, { title: `${this.nameOf(member)} wants a rematch`, body: `${GAMES[game.kind].title} · ${this.about().name}` });
    }
  }

  /**
   * Begins another game if everyone wants it. The table goes on where it is, with all that was said there,
   * and the game that is over moves to a channel of its own, where it can still be looked at.
   */
  private rematch(channel: number, game: Game): Game | null {
    const { players, auto, wants: _, ...over } = game;
    if (keenOf(game).length < players.length || !players.every((player) => this.isIn(player)) || this.isFull()) return null;
    const past = this.addTable({ ...over, players, next: channel });
    this.sql.exec('UPDATE messages SET past = ? WHERE channel = ? AND past IS NULL', past, channel);
    const next = { ...this.begin(game.kind, [...players.slice(1), players[0]!], game.time), round: (game.round ?? 0) + 1, ...(auto && { auto }) }; // Someone else begins.
    this.save(channel, next);
    return next;
  }

  private move({ channel, ply, move }: Extract<Command, { type: 'move' }>, member: number, socket: WebSocket): void {
    const game = this.games().get(channel);
    if (!game || game.moves.length !== ply) return; // Already played, or overtaken; the game they were sent since then says so.
    if (isStrict(game) && isLate(game, Date.now())) return this.endGame(channel, turnOf(game)!, 'time'); // The alarm can be a little behind.
    if (!this.playFor(member, channel, game, move)) this.send(socket, { type: 'refused', reason: "That move isn't allowed." });
  }

  /** Whether the move was allowed. */
  protected playFor(member: number, channel: number, game: Game, move: string): boolean {
    const next = play(game, member, move);
    if (!next) return false;
    const saved = this.save(channel, tick(game, next, Date.now()));
    if (saved.ended) this.finish(channel, saved);
    else if (turnOf(next) !== member) this.callToMove(channel, next);
    return true;
  }

  protected endGame(channel: number, member: number, how: keyof typeof GONE): void {
    const game = this.games().get(channel);
    const next = game && giveUp(game, member, how);
    if (!next) return;
    const saved = this.save(channel, tick(game, next, Date.now()));
    if (saved.ended) return this.finish(channel, saved, how !== 'left'); // Whoever leaves is still here for a moment, but not for another game.
    if (how === 'time') this.tell(member, channel, { title: 'Your time is up', body: `${this.namesOf(stillIn(next))} play on · ${this.about().name}` });
    if (turnOf(next) !== turnOf(game)) this.callToMove(channel, next, `${this.nameOf(member)} ${GONE[how]}`);
  }

  private finish(channel: number, game: Game, mayGoOn = true): void {
    this.tellResult(channel, game, mayGoOn ? this.rematch(channel, game) : null);
  }

  /** Someone's time is up, and one of those who wait says what happens. Whoever is late may have moved just before that, and then nothing does. */
  private decide({ type, channel }: Extract<Command, { type: 'more-time' | 'time-out' }>, member: number): void {
    const game = this.games().get(channel);
    if (!game || !isLate(game, Date.now()) || !stillIn(game).includes(member)) return;
    const late = turnOf(game)!;
    if (late === member) return;
    if (type === 'time-out' || isStrict(game)) return this.endGame(channel, late, 'time');
    this.save(channel, withMoreTime(game, Date.now()));
    this.tell(late, channel, { title: this.turnAgainst(game, late), body: `${this.nameOf(member)} gave you more time · ${this.about().name}` });
  }

  /** Sees to every game where time has become short or run out since the last time this rang. */
  override async alarm(): Promise<void> {
    if (!this.exists()) return;
    const [before, now] = [this.lastRang(), Date.now()];
    const isDue = (at: number): boolean => at > before && at <= now;
    this.ctx.storage.kv.put('rang', now);
    for (const [channel, game] of this.games()) {
      try {
        if (isDue(upAt(game))) this.timeIsUp(channel, game);
        else if (isDue(remindAt(game))) this.remind(channel, game, now);
      } catch (error) {
        this.ctx.waitUntil(reportOurs(this.env, error)); // The clocks of the other games go on.
      }
    }
    this.setClock();
  }

  /** On a strict clock that is the end. Otherwise it's for the others to say, who hear of it. */
  private timeIsUp(channel: number, game: Game): void {
    const late = turnOf(game)!;
    if (isStrict(game)) return this.endGame(channel, late, 'time');
    for (const member of stillIn(game)) {
      if (member !== late) this.tell(member, channel, { title: `${this.nameOf(late)}'s time is up`, body: `You choose what happens · ${this.about().name}` });
    }
  }

  private remind(channel: number, game: Game, now: number): void {
    this.tell(turnOf(game)!, channel, { title: `${inWords(upAt(game) - now, game.time!)} left to move`, body: `${this.turnAgainst(game, turnOf(game)!)} · ${this.about().name}` });
  }

  /** A group has only one alarm, so it is set for whatever comes first in any of its games. */
  private setClock(): void {
    const before = this.lastRang();
    const next = Math.min(...[...this.games().values()].flatMap((game) => [remindAt(game), upAt(game)]).filter((at) => at > before));
    if (next < Infinity) void this.ctx.storage.setAlarm(next);
  }

  private lastRang(): number {
    return this.ctx.storage.kv.get<number>('rang') ?? 0;
  }

  /** By channel, and only those this version can follow. */
  protected games(): Map<number, Game> {
    const rows = this.sql.exec<{ channel: number; game: string }>('SELECT channel, game FROM games').toArray();
    const games = rows.map(({ channel, game }): [number, Game] => [channel, JSON.parse(game)]);
    return new Map(games.filter(([, game]) => makesSense(game)));
  }

  private save(channel: number, changed: Game, at = Date.now()): Game {
    const game = { ...changed, at };
    this.sql.exec('UPDATE games SET game = ? WHERE channel = ?', JSON.stringify(game), channel);
    this.broadcast({ type: 'game', channel, game });
    if (game.time) this.setClock();
    return game;
  }

  private replaceInvite(): void {
    const invite = randomCode(16);
    this.sql.exec('UPDATE about SET invite = ?', invite);
    this.broadcast({ type: 'invite', invite });
  }

  private async leave(member: number, erase: boolean): Promise<void> {
    if (erase) this.eraseMessagesOf(member);
    this.letGo(member, CLOSED.left);
    if (!this.finds('SELECT 1 FROM logins')) await this.ctx.storage.deleteAll();
  }

  /** Forgets someone's name, picture and every way they had in. What they wrote stays. */
  private letGo(member: number, why: number): void {
    for (const table of ['logins', 'device_codes', 'reads', 'devices', 'pictures']) this.sql.exec(`DELETE FROM ${table} WHERE member = ?`, member);
    // Without a device they don't hear how their games ended, and the others still hear their name.
    for (const channel of this.games().keys()) this.endGame(channel, member, 'left');
    this.sql.exec('UPDATE members SET name = NULL, manages = 0 WHERE id = ?', member);
    for (const socket of this.ctx.getWebSockets()) {
      if (this.memberOn(socket) === member) socket.close(why);
    }
    this.broadcast({ type: 'member', member: { id: member, name: null } });
    this.broadcast({ type: 'roles', ...this.roles() });
  }

  private eraseMessagesOf(member: number): void {
    const reactedTo = this.sql.exec<{ message: number }>('DELETE FROM reactions WHERE member = ? RETURNING message', member).toArray();
    for (const { message } of reactedTo) this.showReactions(message);
    const gone = this.sql
      .exec<Place & { id: number }>('DELETE FROM messages WHERE member = ? RETURNING id, channel, past', member)
      .toArray();
    this.sql.exec('DELETE FROM reactions WHERE message NOT IN (SELECT id FROM messages)');
    for (const [channel, messages] of Map.groupBy(gone.flatMap((message) => channelsOf(message).map((channel) => ({ id: message.id, channel }))), ({ channel }) => channel)) {
      this.broadcast({ type: 'deleted', channel, member, messages: messages.map((message) => message.id), last: this.lastIn(channel) });
    }
  }

  // ---- What goes wrong in the app -------------------------------------------

  /**
   * Writes it down here as a message from the app itself, if this is the group that hears of it (see trouble.ts).
   * The same trouble on another device only counts up, and on the server it is told once.
   * Gives what this device told us, or null when there was enough of it today.
   */
  async hear({ what, error, where, version }: Trouble, device: string | null): Promise<string | null> {
    if (!this.exists()) return null;
    const problem = [what, error, where && `At ${where}`, version && `Version ${version}`].filter((line) => line !== '').join('\n');
    const nonce = await hash(problem);
    const { kv } = this.ctx.storage;
    const known = kv.get<{ message: number; devices: string[] }>(`trouble:${nonce}`);
    if (known && device === null) return problem;

    const today = new Date().toDateString();
    const heard = kv.get<{ day: string; times: number }>('heard');
    const times = heard?.day === today ? heard.times : 0;
    if (times >= MOST_TROUBLE) return null;
    kv.put('heard', { day: today, times: times + 1 });

    const devices = [...(known?.devices ?? []), ...(device === null ? [] : [device])];
    const text = device === null ? problem : `${problem}\n${listOf([...new Set(devices)])}, on ${devices.length} device${devices.length === 1 ? '' : 's'}`;
    const { id, channel } = this.sql
      .exec<{ id: number; channel: number }>(
        `INSERT INTO messages (channel, member, text, at, nonce) VALUES ((SELECT min(id) FROM channels), ?, ?, ?, ?)
         ON CONFLICT DO UPDATE SET text = excluded.text RETURNING id, channel`,
        this.itself(), text, Date.now(), nonce,
      )
      .one();
    kv.put(`trouble:${nonce}`, { message: id, devices });
    if (id === known?.message) this.broadcast(this.history({ channel }));
    else this.spread(id, nonce);
    return `${problem}\n${device}`;
  }

  /** The app as one of the people here, but without a way to sign in. */
  private itself(): number {
    const [known] = this.sql.exec<{ member: number }>('SELECT member FROM pictures WHERE address = ?', OUR_FACE).toArray();
    if (known) return known.member;
    const id = this.addMember('Spelstugan');
    this.sql.exec("INSERT INTO pictures (member, address, jpeg) VALUES (?, ?, x'')", id, OUR_FACE);
    this.broadcast({ type: 'member', member: { id, name: 'Spelstugan', picture: OUR_FACE } });
    return id;
  }

  // ---- Telling those who are away -----------------------------------------

  /** Says what the last move was, unless something else made it their turn. */
  private callToMove(channel: number, game: Game, happened?: string): void {
    const member = turnOf(game)!;
    const others = stillIn(game).filter((player) => player !== member);
    const opponents = this.namesOf(others);
    const last = game.moves.length - 1;
    const [title, news] = last < 0 && !happened
      ? [others.length === 1 ? `${opponents} wants to play` : `New game with ${opponents}`, 'You make the first move']
      : [this.turnAgainst(game, member), happened ?? `${this.nameOf(playerOf(game, last))} ${wordsFor(game, last)}`];
    this.tell(member, channel, { title, body: `${news} · ${this.about().name}` });
  }

  /** Everyone who played hears how it ended, and whether there is more to come. */
  private tellResult(channel: number, game: Game, rematch: Game | null): void {
    const { winner } = game.ended!;
    for (const member of game.players) {
      const keen = keenOf(game).filter((player) => player !== member);
      const news = rematch ? `The rematch has begun${turnOf(rematch) === member ? ', and you make the first move' : ''}`
        : keen.length > 0 && !keenOf(game).includes(member) ? `${this.namesOf(keen)} ${keen.length === 1 ? 'wants' : 'want'} a rematch`
        : `Your game against ${this.namesOf(opponentsOf(game, member))}`;
      const who = winner === null ? 'Draw' : winner === member ? 'You won' : `${this.nameOf(winner)} won`;
      this.tell(member, channel, { title: `${who} ${howItEnded(game, game.ended!)}`, body: `${news} · ${this.about().name}` });
    }
  }

  private turnAgainst(game: Game, member: number): string {
    return `Your turn against ${this.namesOf(stillIn(game).filter((player) => player !== member))}`;
  }

  /** Tells the others what someone wrote. In a game that means its players, and whoever wrote there lately. */
  private passOn({ id, channel, member: author, text, at }: Message, game: Game | undefined): void {
    const { name } = this.sql.exec<{ name: string }>('SELECT name FROM channels WHERE id = ?', channel).one();
    const listening = this.sql.exec<{ member: number }>('SELECT DISTINCT member FROM devices WHERE messages AND member != ?', author).toArray();
    for (const { member } of listening) {
      const plays = game !== undefined && isPlayer(game, member);
      if (game && !plays && !this.finds('SELECT 1 FROM (SELECT member FROM messages WHERE channel = ? ORDER BY id DESC LIMIT ?) WHERE member = ?', channel, LATELY, member)) continue;
      const where = !game ? `#${name}` : plays ? 'your game' : `${this.namesOf(game.players)}'s game`;
      const silent = this.hasUnread(member, channel, { since: at - IN_A_ROW, before: id });
      this.tell(member, channel, { title: `${this.nameOf(author)} in ${where} · ${this.about().name}`, body: shorten(text), said: { id, silent } });
    }
  }

  /** Reaches the devices where someone wants to hear of such things, unless they are looking at the app already. */
  private tell(member: number, channel: number, { title, body, said }: News): void {
    const { PUSH_KEYS } = this.env;
    if (!PUSH_KEYS || this.online().includes(member)) return;
    const devices = this.sql
      .exec<{ endpoint: string; keys: string; home: string; messages: number }>(
        `SELECT endpoint, keys, home, messages FROM devices WHERE member = ? AND ${said ? 'messages' : 'turns'}`,
        member,
      )
      .toArray();
    if (devices.length === 0) return;
    const turns = [...this.games().values()].filter((game) => turnOf(game) === member).length;
    const unread = this.readingOf(member).reduce((sum, channel) => sum + channel.unread, 0);

    for (const { endpoint, keys, home, messages } of devices) {
      const topic = `${home.split('/').at(-1)}-${channel}${said ? '-chat' : ''}`;
      const notice = {
        title,
        body,
        navigate: `${home}/${channel}${said ? '#chat' : ''}`,
        tag: said ? `${topic}-${said.id}` : topic, // Every message stays readable: a phone piles them up by itself.
        silent: said?.silent ?? false,
        app_badge: String(turns + (messages ? unread : 0)), // What MainScreen shows as well.
      };
      const sending = send(notice, topic, { endpoint, keys: JSON.parse(keys) as Address['keys'] }, PUSH_KEYS).then((reached) => {
        if (!reached) this.sql.exec('DELETE FROM devices WHERE endpoint = ?', endpoint);
      });
      this.ctx.waitUntil(sending.catch(() => {})); // The app itself shows what is new, so one lost notice is no disaster.
    }
  }

  // ---- Reading and writing ----------------------------------------------

  private welcome(member: number): GroupEvent {
    return {
      type: 'welcome',
      version: VERSION,
      you: member,
      ...this.about(),
      ...this.roles(),
      members: this.sql
        .exec<{ id: number; name: string | null; picture: string | null }>('SELECT id, name, address AS picture FROM members LEFT JOIN pictures ON member = id ORDER BY id')
        .toArray(),
      channels: this.channelsFor(member),
      online: this.online(),
      now: Date.now(),
    };
  }

  private channelsFor(member: number): Channel[] {
    const games = this.games();
    // Asks for each channel on its own: GROUP BY would read every message there is.
    const newest = this.sql
      .exec<LastRow & { channel: number }>(
        `SELECT channel, ${LAST} FROM messages WHERE id IN (SELECT (SELECT max(id) FROM messages WHERE channel = channels.id) FROM channels)`,
      )
      .toArray();
    const lasts = new Map(newest.map(({ channel, ...last }) => [channel, last]));
    return this.readingOf(member).map((channel) => {
      const game = games.get(channel.id) ?? null;
      const name = channel.name || (game ? '' : GAMELESS);
      return { ...channel, name, game, last: lasts.get(channel.id) ?? null };
    });
  }

  /** The channels, with how far someone has read in each and how much is left. */
  private readingOf(member: number): Pick<Channel, 'id' | 'name' | 'read' | 'unread'>[] {
    return this.sql
      .exec<{ id: number; name: string; read: number; unread: number }>(
        `WITH mine AS (SELECT id, name, coalesce((SELECT message FROM reads WHERE member = ? AND channel = channels.id), 0) AS read FROM channels)
         SELECT id, name, read, (SELECT count(*) FROM (SELECT 1 FROM messages WHERE channel = mine.id AND id > mine.read AND member != ? LIMIT 100)) AS unread
         FROM mine ORDER BY id`,
        member, member,
      )
      .toArray();
  }

  /** Whether others have written something here that someone hasn't read. */
  private hasUnread(member: number, channel: number, { since = 0, before = Number.MAX_SAFE_INTEGER } = {}): boolean {
    return this.finds(
      `SELECT 1 FROM messages WHERE channel = ? AND member != ? AND at >= ? AND id < ?
       AND id > coalesce((SELECT message FROM reads WHERE member = ? AND channel = ?), 0) LIMIT 1`,
      channel, member, since, before, member, channel,
    );
  }

  private lastIn(channel: number): Last | null {
    return this.sql.exec<LastRow>(`SELECT ${LAST} FROM messages WHERE channel = ? ORDER BY id DESC LIMIT 1`, channel).toArray()[0] ?? null;
  }

  private glance(): Glance {
    return { name: this.about().name, members: this.present(), online: this.online() };
  }

  private about(): { name: string; invite: string } {
    return this.sql.exec<{ name: string; invite: string }>('SELECT name, invite FROM about').one();
  }

  /** The people here now, without those who have left. */
  private present(): Member[] {
    return this.sql.exec<{ id: number; name: string }>('SELECT id, name FROM members WHERE name IS NOT NULL').toArray();
  }

  private pictureWhere(condition: string, value: SqlStorageValue): ArrayBuffer | null {
    return this.sql.exec<{ jpeg: ArrayBuffer }>(`SELECT jpeg FROM pictures WHERE ${condition}`, value).toArray()[0]?.jpeg ?? null;
  }

  private isIn(member: number): boolean {
    return this.finds('SELECT 1 FROM members WHERE id = ? AND name IS NOT NULL', member);
  }

  /** The owner is whoever has been here longest: the one who started the group, until they leave. */
  private roles(): Roles {
    const present = this.sql.exec<{ id: number; manages: number }>('SELECT id, manages FROM members WHERE name IS NOT NULL ORDER BY id').toArray();
    return { owner: present[0]?.id ?? 0, managers: present.filter(({ manages }) => manages).map(({ id }) => id) };
  }

  private nameOf(member: number): string {
    return this.sql.exec<{ name: string | null }>('SELECT name FROM members WHERE id = ?', member).toArray()[0]?.name ?? 'Someone';
  }

  private namesOf(members: readonly number[]): string {
    return listOf(members.map((member) => this.nameOf(member)));
  }

  protected addMember(name: string): number {
    const { id } = this.sql.exec<{ id: number }>('INSERT INTO members (name, joined) VALUES (?, ?) RETURNING id', name, Date.now()).one();
    // Someone new starts caught up instead of with a wall of unread messages.
    this.sql.exec('INSERT INTO reads (member, channel, message) SELECT ?, id, coalesce((SELECT max(id) FROM messages WHERE channel = channels.id), 0) FROM channels', id);
    return id;
  }

  private async logIn(member: number): Promise<string> {
    const token = randomCode(32);
    this.sql.exec('INSERT INTO logins (hash, member, created) VALUES (?, ?, ?)', await hash(token), member, Date.now());
    return token;
  }

  private async memberWith(token: string): Promise<number | null> {
    if (!this.exists()) return null;
    const [login] = this.sql.exec<{ member: number }>('SELECT member FROM logins WHERE hash = ? AND member IN (SELECT id FROM members WHERE name IS NOT NULL)', await hash(token)).toArray();
    return login?.member ?? null;
  }

  private async newDeviceCode(member: number, lifetime: number): Promise<string> {
    const code = randomCode(16);
    this.sql.exec('DELETE FROM device_codes WHERE expires <= ?', Date.now()); // The others still wait for their device: one of them can be the Home Screen.
    this.sql.exec('INSERT INTO device_codes (hash, member, expires) VALUES (?, ?, ?)', await hash(code), member, Date.now() + lifetime);
    return code;
  }

  private setRead(member: number, channel: number, message: number): void {
    this.sql.exec('INSERT OR REPLACE INTO reads (member, channel, message) VALUES (?, ?, ?)', member, channel, message);
  }

  private hasChannel(channel: number): boolean {
    return this.finds('SELECT 1 FROM channels WHERE id = ?', channel);
  }

  protected finds(query: string, ...values: SqlStorageValue[]): boolean {
    return this.sql.exec(query, ...values).toArray().length > 0;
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

  /** Everyone who is looking at the app right now. */
  private online(except?: WebSocket): number[] {
    const sockets = this.ctx.getWebSockets().filter((socket) => socket !== except && this.isLooking(socket));
    return [...new Set(sockets.map((socket) => this.memberOn(socket)))];
  }

  /** A phone that lost its network can leave a connection open without ever saying goodbye, so it also has to show signs of life. */
  private isLooking(socket: WebSocket): boolean {
    const { here, since } = socket.deserializeAttachment() as Seat;
    const lastPing = this.ctx.getWebSocketAutoResponseTimestamp(socket)?.getTime() ?? 0;
    return here && socket.readyState === WebSocket.OPEN && Math.max(since, lastPing) > Date.now() - SIGN_OF_LIFE;
  }

  private seat(socket: WebSocket, seat: Seat): void {
    socket.serializeAttachment(seat);
  }

  private memberOn(socket: WebSocket): number {
    return (socket.deserializeAttachment() as Seat).member;
  }

  /** Everything that a phone is told goes through here, so nothing that only another player may know can get out. */
  private send(socket: WebSocket, event: GroupEvent): void {
    if (socket.readyState === WebSocket.OPEN) socket.send(JSON.stringify(asToldTo(this.memberOn(socket), event)));
  }

  private broadcast(event: GroupEvent, except?: number): void {
    for (const socket of this.ctx.getWebSockets()) {
      if (except === undefined || this.memberOn(socket) !== except) this.send(socket, event);
    }
  }

  // ---- Storage --------------------------------------------------------------

  protected exists(): boolean {
    return this.ctx.storage.kv.get('schema') !== undefined;
  }

  private migrate(): void {
    const done = this.ctx.storage.kv.get<number>('schema') ?? 0;
    if (done >= MIGRATIONS.length) return; // More when a newer version was here, before its delivery was undone.
    this.ctx.storage.transactionSync(() => {
      for (const migration of MIGRATIONS.slice(done)) this.sql.exec(migration);
      this.ctx.storage.kv.put('schema', MIGRATIONS.length);
    });
  }
}

/** An event as one member may hear it. A game can hold cards that they are not to see. */
function asToldTo(member: number, event: GroupEvent): GroupEvent {
  const hiding = (channel: Channel): Channel => ({ ...channel, game: channel.game && seenBy(channel.game, member) });
  switch (event.type) {
    case 'game':
      return { ...event, game: seenBy(event.game, member) };
    case 'channel':
      return { ...event, channel: hiding(event.channel) };
    case 'welcome':
      return { ...event, channels: event.channels.map(hiding) };
    default:
      return event;
  }
}

/** Where a message can be read: at its table, and with the game it was written in once that has moved. */
const channelsOf = ({ channel, past }: Place): number[] => (past === null ? [channel] : [channel, past]);

/** Puts each one in a place left to chance among those before. */
const shuffled = <T>(all: readonly T[]): T[] =>
  all.reduce<T[]>((mixed, one) => mixed.toSpliced(chance(mixed.length + 1) - 1, 0, one), []);

/** By whole characters, so that no emoji is cut in half. */
const shorten = (text: string): string => {
  const characters = [...text];
  return characters.length > MOST_TOLD ? `${characters.slice(0, MOST_TOLD - 1).join('')}…` : text;
};

type Row = {
  id: number; channel: number; member: number; text: string; at: number; ply: number | null; about: number | null; spot: string | null; line: string | null; past: number | null;
  quoted: number | null; quotedMember: number | null; quotedText: string | null; reactions: string;
};
type Place = { channel: number; past: number | null };
type LastRow = Last & Record<string, SqlStorageValue>;
