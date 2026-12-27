import type { Climb } from '../shared/climb';
import { climbAt, diceOf, hasFallen, TRAILS } from '../shared/climb';
import type { Game } from '../shared/game';
import { roundOf } from '../shared/game';
import type { Beat, Place } from './show';

// ---- The mountain, 390 wide and 372 high -------------------------------------

export const [WIDE, HIGH, GROUND] = [390, 372, 342];
export const [STEP, TRAIL] = [23.4, 34];
export const middleOf = (trail: number): number => 25 + (trail - 2) * TRAIL;
export const topOf = (trail: number): number => GROUND - TRAILS[trail]! * STEP;
export const heightOf = (step: number): number => (step === 0 ? GROUND : GROUND - (step - 0.5) * STEP);
export const anchorOf = (climb: Climb, trail: number): number => climb.anchors[climb.player]?.[trail] ?? 0;

// ---- What happens, one thing at a time ---------------------------------------

const ROLL = 1_130;
const [APPEAR, HOP, APART, SETTLE] = [200, 430, 110, 120];
const [SHAKE, SLIP, SWING, FADE] = [300, 260, 620, 240];
const [SET, PULL, NEXT_ANCHOR] = [190, 330, 170];
const [FILL, LEAVE, PLANT, BURST] = [560, 180, 380, 620];

/** What your board shows next, on its way to `until`. The dice of a move land before anyone climbs or falls. */
export function beatAfter(game: Game, at: Place, until: Place, behind: boolean): Beat | null {
  const beat = (kind: Beat['kind'], dice: readonly number[], lasts: number, to: Place): Beat => ({ kind, dice, lasts, from: at.ply, to, speed: behind && (kind === 'roll' || kind === 'climb') ? 2 : 1 });
  const roll = (dice: readonly number[]): Beat => beat('roll', dice, ROLL, { ply: at.ply, thrown: true });
  const move = at.ply < until.ply ? game.moves[at.ply] : undefined;
  if (move === undefined) return game.dice && until.thrown && !at.thrown ? roll(game.dice) : null;
  const dice = diceOf(move);
  if (dice.length > 0 && !at.thrown) return roll(dice);
  const [before, after] = [climbAt(game, at.ply), climbAt(game, at.ply + 1)];
  const to = { ply: at.ply + 1, thrown: false };
  if (hasFallen(move)) return { ...beat('fall', dice, fallOf(before).ends, to), says: 'No trail fits.' };
  if (dice.length > 0) return beat('climb', dice, Math.max(...hopsOf(before, after).map(({ ends }) => ends)) + SETTLE, to);
  return beat('anchor', dice, anchoringOf(before, after, wins(game, at.ply)).ends, to);
}

/** Where to start for someone who was away. More than one round would only be in the way. */
export function aRoundAgo(game: Game): number {
  const { turn } = climbAt(game, game.moves.length);
  const first = game.moves.findIndex((_, move) => roundOf(game, move) > turn - game.players.length);
  return first < 0 ? game.moves.length : first;
}

const wins = (game: Game, move: number): boolean => game.ended?.how === 'summits' && move === game.moves.length - 1;

/** What a phone that can vibrate does meanwhile: a wait, a buzz, and so on. */
export function buzzOf(game: Game, { kind, from }: Beat): number[] {
  if (kind === 'roll') return [0, 700, 12];
  if (kind === 'fall') {
    const { climbers, leaves } = fallOf(climbAt(game, from));
    return [0, Math.min(leaves, ...climbers.map(({ lands }) => lands)), 60];
  }
  return kind === 'anchor' ? [0, SET, 18] : [];
}

// ---- What it looks like, at any time -----------------------------------------

interface Climber {
  readonly trail: number;
  readonly x: number;
  readonly y: number;
  readonly turn: number;
  readonly size: number;
  /** Whether they hang in their rope. */
  readonly hangs: boolean;
}

export interface Frame {
  readonly climbers: readonly Climber[];
  /** How far the mountain is out of place. */
  readonly shake: readonly [number, number];
  /** Anchors on their way in. `pull` is how tight the rope below them is. */
  readonly anchors: readonly { readonly trail: number; readonly from: number; readonly y: number; readonly set: number; readonly pull: number }[];
  readonly summits: readonly { readonly trail: number; readonly fill: number; readonly flag: number }[];
  /** Bursts of snow or paper, by how old they are. */
  readonly bursts: readonly { readonly x: number; readonly y: number; readonly age: number; readonly far: number; readonly snow: boolean }[];
  readonly lit: boolean;
}

/** Nothing moves. */
export function standing(climb: Climb): Frame {
  const climbers = Object.entries(climb.climbing).map(([trail, step]) => ({ trail: Number(trail), x: 0, y: heightOf(step), turn: 0, size: 1, hangs: false }));
  return { climbers, shake: [0, 0], anchors: [], summits: [], bursts: [], lit: false };
}

export function frameAt(game: Game, { kind, from }: Beat, ms: number): Frame {
  const [before, after] = [climbAt(game, from), climbAt(game, from + 1)];
  if (kind === 'climb') return climbing(before, after, ms);
  if (kind === 'fall') return falling(before, ms);
  if (kind === 'anchor') return anchoring(before, after, wins(game, from), ms);
  return standing(before);
}

/** How much of a part has passed, from 0 to 1. */
const part = (ms: number, start: number, length: number): number => Math.min(1, Math.max(0, (ms - start) / length));
const between = (from: number, to: number, t: number): number => from + (to - from) * t;
const slowing = (t: number): number => 1 - (1 - t) ** 3;
const overshooting = (t: number): number => 1 + 2.7 * (t - 1) ** 3 + 1.7 * (t - 1) ** 2;
/** Looks like chance, but is the same on every frame. */
export const chance = (seed: number): number => Math.abs(Math.sin(seed * 12.9898) * 43758.5453) % 1;

function hopsOf(before: Climb, after: Climb) {
  const moved = Object.keys(after.climbing).map(Number).filter((trail) => after.climbing[trail] !== before.climbing[trail]);
  return moved.map((trail, index) => {
    const isNew = !(trail in before.climbing);
    const from = before.climbing[trail] ?? anchorOf(before, trail);
    const steps = after.climbing[trail]! - from;
    const starts = index * APART + (isNew ? APPEAR : 0);
    return { trail, isNew, from, steps, starts, ends: starts + steps * HOP };
  });
}

function climbing(before: Climb, after: Climb, ms: number): Frame {
  const still = standing(before);
  const hops = hopsOf(before, after);
  const climbers = hops.map(({ trail, isNew, from, steps, starts }) => {
    const passed = part(ms, starts, steps * HOP) * steps;
    const hop = Math.min(Math.floor(passed), steps - 1);
    const t = passed - hop;
    return {
      trail,
      x: 0,
      y: between(heightOf(from + hop), heightOf(from + hop + 1), slowing(t)) - Math.sin(t * Math.PI) * 3,
      turn: Math.sin(t * Math.PI * 2) * 11,
      size: isNew ? overshooting(part(ms, starts - APPEAR, APPEAR)) : 1,
      hangs: false,
    };
  });
  return { ...still, climbers: [...still.climbers.filter(({ trail }) => hops.every((hop) => hop.trail !== trail)), ...climbers] };
}

function fallOf(before: Climb) {
  const climbers = standing(before).climbers.map(({ trail, y }, index) => {
    const step = anchorOf(before, trail);
    const to = step ? heightOf(step) + 7 : GROUND - 9;
    const drops = SHAKE + SLIP + index * 90;
    const lands = drops + 200 + 39 * Math.sqrt(Math.max(1, to - y));
    return { trail, from: y, to, onRope: step > 0, way: index % 2 ? -1 : 1, drops, lands, rests: lands + (step ? SWING : 140) };
  });
  const leaves = Math.max(SHAKE + SLIP, ...climbers.map(({ rests }) => rests)) + 260; // Nobody climbs yet when the first roll fails.
  return { climbers, leaves, ends: leaves + FADE };
}

function falling(before: Climb, ms: number): Frame {
  const { climbers, leaves } = fallOf(before);
  let shake: Frame['shake'] = [0, 0];
  for (const { lands, onRope } of climbers) {
    const t = part(ms, lands, 380);
    const size = (onRope ? 4 : 6) * (1 - t) ** 2;
    if (t > 0) shake = [shake[0] + Math.sin(t * 34) * size, shake[1] + Math.cos(t * 41) * size * 0.7];
  }
  return {
    ...standing(before),
    shake,
    climbers: climbers.map(({ trail, from, to, onRope, way, drops, lands }) => {
      const size = 1 - part(ms, leaves, FADE);
      if (ms < drops) {
        const slip = part(ms, SHAKE, SLIP);
        return { trail, x: 0, y: from + Math.sin(slip * 8 * Math.PI) * 1.2, turn: way * 16 * slip, size, hangs: false };
      }
      if (ms < lands || !onRope) {
        const drop = part(ms, drops, lands - drops);
        return { trail, x: 0, y: between(from, to + (onRope ? 16 : 0), drop * drop), turn: way * (16 + 150 * drop), size, hangs: false };
      }
      const swing = part(ms, lands, SWING);
      const left = 1 - swing;
      return { trail, x: Math.sin(swing * 11) * 3 * left, y: to + Math.cos(swing * 15) * 16 * left ** 2, turn: way * (166 * left ** 2 + Math.sin(swing * 15) * 16 * left), size, hangs: true };
    }),
    bursts: climbers.filter(({ onRope }) => !onRope).map(({ trail, lands }) => ({ x: middleOf(trail), y: GROUND, age: part(ms, lands, BURST), far: 20, snow: true })),
  };
}

function anchoringOf(before: Climb, after: Climb, won: boolean) {
  const trails = Object.keys(before.climbing).map(Number);
  const reached = trails.filter((trail) => trail in after.taken);
  const tight = Math.max(0, trails.length - 1) * NEXT_ANCHOR + SET + PULL;
  const rises = tight + FADE;
  const planted = rises + reached.length * (FILL + LEAVE + PLANT);
  return { trails, reached, tight, rises, planted, ends: planted + (won ? 1_400 : 250) };
}

function anchoring(before: Climb, after: Climb, won: boolean, ms: number): Frame {
  const { trails, reached, tight, rises, planted } = anchoringOf(before, after, won);
  const summits = reached.map((trail, index) => {
    const starts = rises + index * (FILL + LEAVE + PLANT);
    const plants = starts + FILL + LEAVE;
    return { trail, plants, fill: slowing(part(ms, starts, FILL)), leaves: part(ms, starts + FILL, LEAVE), flag: overshooting(part(ms, plants, PLANT)) };
  });
  const paper = [0, 1, 2].map((index) => ({ x: WIDE / 2 + (index - 1) * 46, y: 40 + (index % 2) * 22, age: part(ms, planted + index * 300, BURST), far: 52, snow: false }));
  return {
    ...standing(before),
    climbers: standing(before).climbers.map((climber) => ({ ...climber, size: 1 - (summits.find(({ trail }) => trail === climber.trail)?.leaves ?? part(ms, tight, FADE)) })),
    anchors: trails.map((trail, index) => ({ trail, from: heightOf(anchorOf(before, trail)), y: heightOf(before.climbing[trail]!), set: part(ms, index * NEXT_ANCHOR, SET), pull: part(ms, index * NEXT_ANCHOR + SET, PULL) })),
    summits,
    bursts: [...summits.map(({ trail, plants }) => ({ x: middleOf(trail), y: topOf(trail) + 8, age: part(ms, plants, BURST), far: 44, snow: false })), ...(won ? paper : [])],
    lit: won && ms >= planted,
  };
}

// ---- The dice ----------------------------------------------------------------

/** One of the four dice while they roll in from the left, and what it shows on the way. */
export function tumbling(dice: readonly number[], index: number, ms: number) {
  const t = part(ms, index * 80, 700);
  const left = 1 - slowing(t);
  const seed = index + Number(dice.join(''));
  return {
    x: -230 * left,
    y: -Math.abs(Math.sin(t * Math.PI * 2.5)) * 34 * (1 - t),
    turn: -(380 + chance(seed) * 260) * left,
    seen: t > 0,
    shows: t > 0.72 ? dice[index]! : 1 + Math.floor(chance(seed + Math.floor(ms / 75) * 13) * 6),
  };
}

/** How far the dice shake their heads when no trail fits. */
export const shaking = (ms: number): number => Math.sin(part(ms, 0, SHAKE) * 28) * 7 * (1 - part(ms, 0, SHAKE));
