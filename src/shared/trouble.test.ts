import { expect, it } from 'vitest';
import { describe as told } from './trouble';

const says = (error: Error): string => told(error).error;

it('says what went wrong in our code', () => {
  expect(says(new TypeError("undefined is not an object (evaluating 'piece.color')"))).toBe("TypeError: undefined is not an object (evaluating 'piece.color')");
  expect(says(new Error('Minified React error #185; visit https://react.dev/errors/185?args[]=Bo for the full message'))).toBe('Error: React error #185');
  expect(says(new Error('no such column: spot: SQLITE_ERROR'))).toBe('Error: no such column: spot: SQLITE_ERROR');
});

it('never says what someone wrote or played', () => {
  const thrown = (use: () => unknown): Error => {
    try {
      use();
    } catch (error) {
      return error as Error;
    }
    throw new Error('Nothing went wrong.');
  };
  const secret = 'Hello Bo' as unknown as Record<string, unknown>;
  for (const error of [
    thrown(() => JSON.parse('Hello Bo')),
    thrown(() => 'color' in secret),
    thrown(() => ((secret.color = 1), 'use strict')),
    thrown(() => new Map(['Hello Bo'] as never)),
    new Error('Invalid move: Hello Bo'),
    new TypeError('"Hello Bo" is not an Object. (evaluating \'"color" in secret\')'),
  ]) {
    expect(error.message).toContain('Hello');
    expect(says(error)).not.toContain('Hello');
  }
});

it('says where, but not when it was somebody else', () => {
  const from = (stack: string) => told(Object.assign(new TypeError('Oops'), { stack })).where;
  expect(from('TypeError: Oops\n    at a (https://spelstugan.test/assets/index-B_x-1.js:40:1234)\n    at https://spelstugan.test/assets/index-B_x-1.js:40:99')).toBe('40:1234, 40:99');
  expect(from('a@https://spelstugan.test/assets/index-B_x-1.js:40:1234\n@https://spelstugan.test/assets/index-B_x-1.js:41:5')).toBe('40:1234, 41:5');
  expect(from('TypeError: Oops\n    at chrome-extension://abc/content.js:1:2')).toBe('');
});
