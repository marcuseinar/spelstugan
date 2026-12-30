/** What lies on the map of Bygden. The owner had these pictures made by an image generator, and the lands are cut out as hexes that stand on a corner. */
const PICTURES = import.meta.glob<string>('./painted/*.webp', { eager: true, import: 'default' });
export const painted = (what: string): string => PICTURES[`./painted/${what}.webp`]!;

export const GROUNDS = ['grass', 'forest', 'desert', 'flowers', 'canyon', 'lake', 'mountain'] as const;

const [MIRRORED, TURNED] = [['', 'scale(-1 1)'], ['', 'rotate(60)', 'rotate(120)', 'rotate(180)', 'scale(-1 1)']];
/** The ways each land can lie, so that you don't see the same hex everywhere. What stands up in it, like a tree, is never turned. */
export const LIES: Readonly<Record<(typeof GROUNDS)[number], readonly string[]>> = { grass: TURNED, forest: MIRRORED, desert: MIRRORED, flowers: TURNED, canyon: TURNED, lake: MIRRORED, mountain: TURNED };
