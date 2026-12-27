import { expect, it } from 'vitest';
import { homeLink, parseRoute } from './route';

const at = (path: string) => parseRoute(new URL(path, 'https://spelstugan.test'));

it('carries a code for every group in the address of the Home Screen app', () => {
  const codes = [{ group: 'a'.repeat(12), code: 'b'.repeat(16) }, { group: 'c'.repeat(12), code: 'd'.repeat(16) }];
  expect(at(homeLink(codes))).toEqual({ at: 'home', codes });
  expect(at('/home')).toEqual({ at: 'home', codes: [] });
  expect(at('/home?in=nonsense')).toEqual({ at: 'home', codes: [] });
});

it('breaks on purpose at /oops, also after the address of a group', () => {
  for (const path of ['/oops', '/Oops/', `/g/${'a'.repeat(12)}/oops`, `/g/${'a'.repeat(12)}/1/oops`]) expect(at(path)).toEqual({ at: 'oops' });
  expect(at('/')).toEqual({ at: 'start' });
});
