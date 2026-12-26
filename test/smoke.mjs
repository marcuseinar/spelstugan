// Two friends meet and talk on a deployed copy of the app, then clean up after themselves.
//   BASE=https://… npm run smoke
const BASE = new URL(process.env.BASE).origin;

const step = async (what, promise) => {
  const late = new Promise((_, no) => setTimeout(() => no(new Error(`Took too long: ${what}`)), 15_000).unref());
  const result = await Promise.race([promise, late]);
  console.log(`ok  ${what}`);
  return result;
};

const post = async (path, body) => {
  const response = await fetch(`${BASE}/api/groups${path}`, { method: 'POST', headers: { origin: BASE }, body: JSON.stringify(body) });
  if (!response.ok) throw new Error(`${path || '/'} answered ${response.status}: ${await response.text()}`);
  return { ...(await response.json()), cookie: response.headers.get('set-cookie')?.split(';')[0] };
};

const connect = (id, cookie) => {
  const socket = new WebSocket(`${BASE.replace('http', 'ws')}/api/groups/${id}/live`, { headers: { origin: BASE, cookie } });
  const inbox = [];
  let wake = () => {};
  socket.onmessage = ({ data }) => (inbox.push(JSON.parse(data)), wake());
  return {
    send: (command) => socket.send(JSON.stringify(command)),
    closed: new Promise((resolve) => (socket.onclose = ({ code }) => resolve(code))),
    next: async (type) => {
      for (;;) {
        const at = inbox.findIndex((event) => event.type === type);
        if (at >= 0) return inbox.splice(0, at + 1).at(-1);
        await new Promise((resolve) => (wake = resolve));
      }
    },
  };
};

const page = await step('the page loads', fetch(BASE).then((response) => response.text()));
if (!page.includes('<title>Spelstugan</title>')) throw new Error('That is not our page.');

const { id, cookie } = await step('Anna starts a group', post('', { group: 'Smoke test', name: 'Anna' }));
const anna = connect(id, cookie);
const { invite } = await step('Anna is connected', anna.next('welcome'));

const bo = connect(id, (await step('Bo joins by link', post(`/${id}/join`, { code: invite, name: 'Bo' }))).cookie);
await step('Bo is connected', bo.next('welcome'));

anna.send({ type: 'say', channel: 1, text: 'Hello Bo', nonce: 'smoke' });
const { message } = await step('Bo hears Anna', bo.next('said'));
if (message.text !== 'Hello Bo') throw new Error(`Bo heard "${message.text}".`);

// Claude's moves are free. It isn't spoken to here, because its answers are not.
anna.send({ type: 'new-game', against: 0 });
const { channel } = await step('Anna starts a game against Claude', anna.next('channel'));
const annaIsWhite = channel.game.black === 0;
if (annaIsWhite) {
  anna.send({ type: 'move', channel: channel.id, ply: 0, move: 'e4' });
  await step('Anna moves', anna.next('game'));
}
const { game } = await step('Claude moves', anna.next('game'));
if (game.moves.length !== (annaIsWhite ? 2 : 1)) throw new Error(`Unexpected moves: ${game.moves.join(' ')}`);

for (const [name, phone] of Object.entries({ Bo: bo, Anna: anna })) {
  phone.send({ type: 'leave', erase: true });
  if ((await step(`${name} leaves`, phone.closed)) !== 4410) throw new Error('The connection closed for another reason.');
}
const gone = connect(id, cookie);
if ((await step('the empty group is gone', gone.closed)) !== 4404) throw new Error('The group is still there.');
process.exit(0);
