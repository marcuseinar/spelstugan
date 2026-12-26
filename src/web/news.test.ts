import { describe, expect, it } from 'vitest';
import { newerThan, STORIES } from './news';

describe("what's new", () => {
  it('has a picture for every story, for light and for dark', () => {
    const pictures = Object.keys(import.meta.glob('/public/news/*.webp'));
    const wanted = STORIES.flatMap(({ id }) => [`/public/news/${id}.webp`, `/public/news/${id}-dark.webp`]);
    expect(pictures.toSorted()).toEqual(wanted.toSorted());
  });

  it('counts what came after the last one you saw', () => {
    const [latest, before] = STORIES;
    expect([newerThan(latest!.id), newerThan(before!.id)]).toEqual([0, 1]);
    expect(newerThan(null)).toBe(STORIES.length);
    expect(newerThan('one we took away')).toBe(0);
  });
});
