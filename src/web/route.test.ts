import { expect, it } from 'vitest';
import { homeLink, parseRoute } from './route';

const at = (path: string) => parseRoute(new URL(path, 'https://spelstugan.test'));

it('knows where every kind of link leads', () => {
  expect(at('/')).toEqual({ at: 'start' });
  expect(at('/nowhere')).toEqual({ at: 'start' });
  expect(at('/g/abcdefabcdef')).toEqual({ at: 'group', group: 'abcdefabcdef', channel: null });
  expect(at('/g/abcdefabcdef/7')).toEqual({ at: 'group', group: 'abcdefabcdef', channel: 7 });
  expect(at('/j/abcdefabcdef#secret')).toEqual({ at: 'join', group: 'abcdefabcdef', code: 'secret' });
  expect(at('/d#who.secret')).toEqual({ at: 'device', code: 'who.secret' });
  expect(at(homeLink('who.secret'))).toEqual({ at: 'home', code: 'who.secret' });
  expect(at('/home')).toEqual({ at: 'home', code: '' });
});
