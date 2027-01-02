import { env, SELF } from 'cloudflare:test';
import { expect, vi } from 'vitest';
import type { Command, GroupEvent } from '../shared/protocol';
import type { Env } from './index';

export const ORIGIN = 'https://spelstugan.test';

type Of<T extends GroupEvent['type']> = Extract<GroupEvent, { type: T }>;

export function post(path: string, body: unknown, cookie = '', origin = ORIGIN): Promise<Response> {
  return SELF.fetch(ORIGIN + path, { method: 'POST', headers: { origin, cookie }, body: JSON.stringify(body) });
}

export const cookieOf = (response: Response): string => (response.headers.get('set-cookie') ?? '').split(';')[0] ?? '';

/** One person's phone: sends commands and waits for what comes back. */
export class Phone {
  private readonly inbox: GroupEvent[] = [];
  private wake = (): void => {};
  readonly closed: Promise<number>;

  constructor(private readonly socket: WebSocket) {
    socket.addEventListener('message', (event) => {
      this.inbox.push(JSON.parse(event.data as string) as GroupEvent);
      this.wake();
    });
    this.closed = new Promise((resolve) => socket.addEventListener('close', (event) => resolve(event.code)));
    socket.accept();
  }

  static async open(id: string, cookie: string): Promise<Phone> {
    const response = await SELF.fetch(`${ORIGIN}/api/groups/${id}/live`, { headers: { origin: ORIGIN, cookie, upgrade: 'websocket' } });
    if (!response.webSocket) throw new Error(`No live connection: ${response.status}`);
    return new Phone(response.webSocket);
  }

  send(command: Command): void {
    this.socket.send(JSON.stringify(command));
  }

  sendRaw(raw: string): void {
    this.socket.send(raw);
  }

  /** The next event of this type, skipping any others before it. */
  async next<T extends GroupEvent['type']>(type: T): Promise<Of<T>> {
    for (;;) {
      const at = this.inbox.findIndex((event) => event.type === type);
      if (at >= 0) return this.inbox.splice(0, at + 1).at(-1) as Of<T>;
      await new Promise<void>((resolve) => (this.wake = resolve));
    }
  }

  /** Whether an event of this type came in that nobody has looked at yet. */
  received(type: GroupEvent['type']): boolean {
    return this.inbox.some((event) => event.type === type);
  }

  async say(text: string, channel = 1, nonce: string = crypto.randomUUID(), replyTo?: number): Promise<Of<'said'>['message']> {
    this.send({ type: 'say', channel, text, nonce, replyTo });
    for (;;) {
      const said = await this.next('said');
      if (said.nonce === nonce) return said.message;
    }
  }
}

const anyValues = crypto.getRandomValues.bind(crypto);

/** From now on every throw gives this, and every card or seat is the one at this place. Codes stay as different as ever. */
export function chanceGives(number: number): void {
  vi.spyOn(crypto, 'getRandomValues').mockImplementation((values) => (values instanceof Uint32Array ? values.fill(number - 1) : anyValues(values)));
}

/** The group itself, to look at or change what it has stored. */
export function groupWith(id: string) {
  const { GROUPS } = env as unknown as Env;
  return GROUPS.get(GROUPS.idFromName(id));
}

export async function annasGroup() {
  const created = await post('/api/groups', { group: 'Friday games', name: 'Anna' });
  const { id } = (await created.json()) as { id: string };
  const cookie = cookieOf(created);
  const anna = await Phone.open(id, cookie);
  const welcome = await anna.next('welcome');
  const join = (name: string, code = welcome.invite) => post(`/api/groups/${id}/join`, { code, name });
  const arrive = async (name: string) => {
    const joined = await join(name);
    expect(joined.status).toBe(200);
    const phone = await Phone.open(id, cookieOf(joined));
    return { phone, cookie: cookieOf(joined), welcome: await phone.next('welcome') };
  };
  return { id, anna, cookie, welcome, join, arrive };
}
