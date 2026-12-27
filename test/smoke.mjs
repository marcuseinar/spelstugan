// Two friends meet and talk on a deployed copy of the app, then clean up after themselves.
//   BASE=https://… npm run smoke
import { readFileSync } from 'node:fs';
import { BASE, connect, post } from '../tools/friends.mjs';

const step = async (what, promise) => {
  const late = new Promise((_, no) => setTimeout(() => no(new Error(`Took too long: ${what}`)), 15_000).unref());
  const result = await Promise.race([promise, late]);
  console.log(`ok  ${what}`);
  return result;
};

const page = await step('the page loads', fetch(BASE).then((response) => response.text()));
if (!page.includes('<title>Spelstugan</title>')) throw new Error('That is not our page.');

const saved = await step('the page to save on the Home Screen loads', fetch(`${BASE}/home`).then((response) => response.text()));
const manifest = await (await fetch(BASE + /rel="manifest" href="([^"]+)"/.exec(saved)[1])).json();
if ('start_url' in manifest) throw new Error('An iPhone would not save the sign-in.');

const { key } = await step('it can send notifications', post('/push-key', {}));
if (!/^[\w-]{87}$/.test(key)) throw new Error('The key for notifications is not one.');

const { id, cookie } = await step('Anna starts a group', post('', { group: 'Smoke test', name: 'Anna' }));
const anna = connect(id, cookie);
const { invite } = await step('Anna is connected', anna.next('welcome'));

const { cookie: bos } = await step('Bo joins by link', post(`/${id}/join`, { code: invite, name: 'Bo for real' })); // A test app has a Bo already (see test-app.ts).
const bo = connect(id, bos);
const { you: boHimself } = await step('Bo is connected', bo.next('welcome'));

const photo = readFileSync(new URL('../tools/photos/coffee.jpg', import.meta.url));
await step('Anna chooses a picture', post('/mine/picture', { picture: photo.toString('base64') }, cookie));
const { member } = await step('Bo hears of it', bo.next('member'));
const look = (cookie) => fetch(BASE + member.picture, { headers: { cookie } });
const seen = Buffer.from(await (await step('Bo sees it', look(bos))).arrayBuffer());
if (!seen.equals(photo)) throw new Error('Bo saw something else.');
if ((await step('a stranger asks for it', look(''))).status !== 404) throw new Error('Strangers can see it.');

anna.send({ type: 'say', channel: 1, text: 'Hello Bo', nonce: 'smoke' });
const { message } = await step('Bo hears Anna', bo.next('said'));
if (message.text !== 'Hello Bo') throw new Error(`Bo heard "${message.text}".`);

bo.send({ type: 'react', message: message.id, emoji: '👍' });
await step('Anna sees his reaction', anna.next('reacted'));
bo.send({ type: 'say', channel: 1, text: 'Hello Anna', nonce: 'smoke', replyTo: message.id });
const { message: answer } = await step('Anna gets his reply', anna.next('said'));
if (answer.replyTo?.text !== 'Hello Bo') throw new Error('The reply lost what it answers.');

anna.send({ type: 'new-game', kind: 'chess', against: [boHimself] });
const { channel } = await step('Anna starts a game against Bo', bo.next('channel'));
const [white, other] = channel.game.players[0] === 1 ? [anna, bo] : [bo, anna];
white.send({ type: 'move', channel: channel.id, ply: 0, move: 'e4' });
const { game } = await step('the first move arrives', other.next('game'));
if (game.moves.join() !== 'e4') throw new Error(`Unexpected moves: ${game.moves.join(' ')}`);
white.send({ type: 'point', channel: channel.id, ply: 1, spot: 'e4' });
const { spot } = await step('the other sees where they point', other.next('pointing'));
if (spot !== 'e4') throw new Error(`They point at ${spot}.`);
white.send({ type: 'say', channel: channel.id, text: 'My favourite', nonce: 'smoke comment', about: 1, spot: 'e4', line: ['e5', 'Nf3'] });
const { message: comment } = await step('a comment with a mark and a plan arrives', other.next('said'));
if (comment.about !== 1 || comment.spot !== 'e4') throw new Error(`The comment is about move ${comment.about}, at ${comment.spot}.`);
if (comment.line?.join() !== 'e5,Nf3') throw new Error(`The plan became ${comment.line}.`);

for (const [name, phone] of Object.entries({ Bo: bo, Anna: anna })) {
  phone.send({ type: 'leave', erase: true });
  if ((await step(`${name} leaves`, phone.closed)) !== 4410) throw new Error('The connection closed for another reason.');
}
const gone = connect(id, cookie);
if ((await step('the empty group is gone', gone.closed)) !== 4404) throw new Error('The group is still there.');
process.exit(0);
