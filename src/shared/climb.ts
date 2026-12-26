import type { Game, Rules } from './game';

/** How many steps each trail has. The sums that two dice make most often have the longest. */
export const TRAILS: Readonly<Record<number, number>> = { 2: 3, 3: 5, 4: 7, 5: 9, 6: 11, 7: 13, 8: 11, 9: 9, 10: 7, 11: 5, 12: 3 };
export const SUMMITS = 3;
export const TRAILS_A_TURN = 3;

/** How many steps up, by trail. */
type Steps = Readonly<Record<number, number>>;

/** The mountain at one moment in a game. */
export interface Climb {
  /** Whose turn it is. */
  readonly player: number;
  /** Turns are counted from 1. */
  readonly turn: number;
  /** How far up the player is this turn. All of it is lost in a fall. */
  readonly climbing: Steps;
  /** Where each player's ropes are anchored. */
  readonly anchors: Readonly<Record<number, Steps>>;
  /** Who was first to the top of each trail. After that nobody can climb it. */
  readonly taken: Readonly<Record<number, number>>;
  readonly gone: readonly number[];
}

// What a move is called in a game. The dice follow after a slash: "6 8/3526", "fell/3356", "anchored".
const FELL = 'fell';
const ANCHORED = 'anchored';
const nameOf = (move: string): string => move.split('/')[0]!.replace(' ', ' & ');
const isClimb = (move: string): boolean => /^\d/.test(move);
export const hasFallen = (move: string | undefined): boolean => move?.startsWith(FELL) ?? false;
export const diceOf = (move: string): number[] => Array.from(move.split('/')[1] ?? '', Number);

export const summitsOf = ({ taken }: Climb, player: number): number => Object.values(taken).filter((owner) => owner === player).length;

// ---- What can be done ------------------------------------------------------

function canClimb({ player, climbing, anchors, taken }: Climb, trail: number): boolean {
  const step = climbing[trail] ?? anchors[player]?.[trail] ?? 0;
  const hasClimber = trail in climbing || Object.keys(climbing).length < TRAILS_A_TURN;
  return !(trail in taken) && step < TRAILS[trail]! && hasClimber;
}

function up(climb: Climb, trail: number): Climb {
  const step = climb.climbing[trail] ?? climb.anchors[climb.player]?.[trail] ?? 0;
  return { ...climb, climbing: { ...climb.climbing, [trail]: step + 1 } };
}

/** Climbs each trail in turn, and leaves out those that can't be climbed by then. */
function climbable(climb: Climb, trails: readonly number[]): number[] {
  const done: number[] = [];
  let now = climb;
  for (const trail of trails) {
    if (!canClimb(now, trail)) continue;
    now = up(now, trail);
    done.push(trail);
  }
  return done.sort((a, b) => a - b);
}

/** One way to make two pairs of four dice. */
export interface Pairing {
  readonly pairs: readonly [readonly [number, number], readonly [number, number]];
  /** The trails to climb. You climb both when you can. With one climber left for two new trails there are two choices. */
  readonly choices: readonly (readonly number[])[];
}

export function pairingsFor(climb: Climb, [a, b, c, d]: readonly number[]): Pairing[] {
  const pairings = new Map<string, Pairing>();
  for (const pairs of [[[a!, b!], [c!, d!]], [[a!, c!], [b!, d!]], [[a!, d!], [b!, c!]]] as const) {
    const [one, other] = pairs.map(([first, second]) => first + second) as [number, number];
    const ways = [climbable(climb, [one, other]), climbable(climb, [other, one])].filter((trails) => trails.length > 0);
    const choices = [...new Map(ways.map((trails) => [trails.join(' '), trails])).values()];
    const same = [one, other].sort((x, y) => x - y).join(' ');
    if (!pairings.has(same)) pairings.set(same, { pairs, choices });
  }
  return [...pairings.values()];
}

// ---- What has been done ----------------------------------------------------

/** On to the next player who is still there. */
function pass(climb: Climb, players: readonly number[]): Climb {
  const at = players.indexOf(climb.player);
  const next = [...players.slice(at + 1), ...players.slice(0, at + 1)].find((player) => !climb.gone.includes(player));
  return { ...climb, player: next ?? climb.player, turn: climb.turn + 1, climbing: {} };
}

function anchor(climb: Climb): Climb {
  const { player, climbing, anchors, taken } = climb;
  const reached = Object.keys(climbing).filter((trail) => climbing[Number(trail)] === TRAILS[Number(trail)]);
  return {
    ...climb,
    anchors: { ...anchors, [player]: { ...anchors[player], ...climbing } },
    taken: { ...taken, ...Object.fromEntries(reached.map((trail) => [trail, player])) },
  };
}

function after(climb: Climb, move: string, players: readonly number[]): Climb {
  if (isClimb(move)) return move.split('/')[0]!.split(' ').map(Number).reduce(up, climb);
  return pass(move === ANCHORED ? anchor(climb) : climb, players);
}

/** Their ropes go with them, but the summits they reached stay taken. */
function without(climb: Climb, player: number, players: readonly number[]): Climb {
  const { [player]: _, ...anchors } = climb.anchors;
  const left = { ...climb, anchors, gone: [...climb.gone, player] };
  return climb.player === player ? pass(left, players) : left;
}

/** Working out a game takes a while, and the log asks about every move in it. */
const known = new WeakMap<Game, readonly Climb[]>();

/** The mountain at every moment, from before the first move to after the last. */
function momentsOf(game: Game): readonly Climb[] {
  const found = known.get(game);
  if (found) return found;
  const { players, moves, out = [] } = game;
  const leaving = (climb: Climb, ply: number): Climb => out.filter((one) => one.ply === ply).reduce((now, { player }) => without(now, player, players), climb);
  const moments = [leaving({ player: players[0]!, turn: 1, climbing: {}, anchors: {}, taken: {}, gone: [] }, 0)];
  for (const [index, move] of moves.entries()) moments.push(leaving(after(moments[index]!, move, players), index + 1));
  known.set(game, moments);
  return moments;
}

export const climbAt = (game: Game, ply: number): Climb => momentsOf(game)[ply]!;

// ---- The game ----------------------------------------------------------------

/** Four dice make two pairs, and each pair is a trail. Climb as long as you dare, and anchor before you fall. */
export const climb: Rules = {
  title: 'Toppstugan',
  pitch: 'Roll, climb, and anchor your rope before you fall. The first to three summits wins. For two to four.',
  seats: [2, 4],
  turnIsRound: true,
  playerOf: (game, move) => climbAt(game, move).player,
  roundOf: (game, move) => climbAt(game, move).turn,
  play(game, member, move, throwDie) {
    const { moves, dice } = game;
    const now = climbAt(game, moves.length);
    if (move === 'roll') {
      if (dice) return null;
      const thrown = [throwDie(), throwDie(), throwDie(), throwDie()];
      if (pairingsFor(now, thrown).some(({ choices }) => choices.length > 0)) return { dice: thrown };
      return { moves: [...moves, `${FELL}/${thrown.join('')}`] };
    }
    if (move === 'anchor') {
      if (dice || Object.keys(now.climbing).length === 0) return null;
      const won = summitsOf(anchor(now), member) >= SUMMITS;
      return { moves: [...moves, ANCHORED], ended: won ? { how: 'summits', winner: member } : null };
    }
    const allowed = dice && pairingsFor(now, dice).some(({ choices }) => choices.some((trails) => trails.join(' ') === move));
    return allowed ? { moves: [...moves, `${move}/${dice.join('')}`], dice: undefined } : null;
  },
  nameOf,
  wordsFor: (move) => (isClimb(move) ? `climbed ${nameOf(move)}` : nameOf(move)),
  remark: () => null,
  givingUp: 'Give up',
  endings: { summits: 'with three summits', resigned: 'as the last one on the mountain', left: 'as the last one on the mountain' },
};
