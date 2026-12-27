import { describe, expect, it } from 'vitest';
import { darkWhen, lookFrom } from './look';

describe('the look', () => {
  it('follows the device until you have chosen', () => {
    expect([lookFrom(null), lookFrom('purple'), lookFrom('system')]).toEqual(['system', 'system', 'system']);
    expect([lookFrom('light'), lookFrom('dark')]).toEqual(['light', 'dark']);
  });

  it('is dark when you chose dark, or when the device is and you chose nothing', () => {
    expect([darkWhen('system'), darkWhen('light'), darkWhen('dark')]).toEqual(['(prefers-color-scheme: dark)', 'not all', 'all']);
  });
});
