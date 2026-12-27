import { useEffect, useState } from 'react';
import type { Climb } from '../shared/climb';
import { climbAt, diceOf, hasFallen, pairingsFor, SUMMITS, summitsOf, TRAILS, TRAILS_A_TURN } from '../shared/climb';
import { playerOf } from '../shared/game';
import { initial } from './art';
import type { BoardProps, MiniBoardProps } from './Board';
import { memberWith, nameFor } from './state';

// They stand out against the trails and from each other, and none looks like the orange of your turn.
const [PLUM, BLUE, GOLD, SLATE] = ['#A3247A', '#1C5FC4', '#8A6500', '#23323B'] as const;
const ROPES = [PLUM, BLUE, GOLD, SLATE];
/** The rope nearest to each colour that people have in a group, in the order of `COLORS` in art.tsx. */
const NEAREST = [SLATE, PLUM, BLUE, GOLD, GOLD, PLUM, BLUE, SLATE];

/** The colour of someone's rope: as near to their own as the others leave free. */
export function ropeOf(players: readonly number[], player: number): string | undefined {
  const free = new Set<string>(ROPES);
  for (const one of players.toSorted((a, b) => a - b)) {
    const nearest = NEAREST[one % NEAREST.length]!;
    const rope = free.has(nearest) ? nearest : [...free][0];
    if (one === player) return rope;
    free.delete(rope!);
  }
  return undefined;
}

const [WIDE, HIGH, GROUND] = [390, 372, 342];
const [STEP, TRAIL] = [24.5, 34];
const NUMBERS = Object.keys(TRAILS).map(Number);
const middleOf = (trail: number): number => 25 + (trail - 2) * TRAIL;
const topOf = (trail: number): number => GROUND - TRAILS[trail]! * STEP;
const heightOf = (step: number): number => GROUND - (step - 0.5) * STEP;
const ROCK = `M0 ${HIGH}V${topOf(2) + 9}${NUMBERS.map((trail) => `L${middleOf(trail)} ${topOf(trail) - 12}`).join('')}L${WIDE} ${topOf(12) + 9}V${HIGH}Z`;
const LEDGES = NUMBERS.flatMap((trail) => Array.from({ length: TRAILS[trail]! - 1 }, (_, step) => `M${middleOf(trail) - 15} ${GROUND - (step + 1) * STEP}h30`)).join('');
const FLAG = 'v-17l12 5l-12 5';
/** What friends can point at. */
const PLACES = NUMBERS.flatMap((trail) => Array.from({ length: TRAILS[trail]! }, (_, below) => ({ trail, step: below + 1, name: below + 1 === TRAILS[trail] ? `top of ${trail}` : `${trail}, step ${below + 1}` })));

/** The mountain, with everyone's ropes on it. Each player has a side of their own on every trail, so four fit on one step. */
function Trails({ climb, players, thick = 3 }: { climb: Climb; players: readonly number[]; thick?: number }) {
  const sideOf = (player: number): number => (players.indexOf(player) - (players.length - 1) / 2) * 7.6;
  return (
    <>
      <path className="rock" d={ROCK} />
      {NUMBERS.map((trail) => {
        const owner = climb.taken[trail];
        return <rect key={trail} className="trail" x={middleOf(trail) - 15} y={topOf(trail)} width="30" height={GROUND - topOf(trail)} rx="7" style={owner === undefined ? undefined : { fill: ropeOf(players, owner) }} />;
      })}
      <path className="ledges" d={LEDGES} />
      {NUMBERS.map((trail) =>
        trail in climb.taken ? (
          <path key={trail} className="flag" d={`M${middleOf(trail) - 4} ${topOf(trail) + 26}${FLAG}`} />
        ) : (
          players.map((player) => {
            const [anchor, now] = [climb.anchors[player]?.[trail] ?? 0, climb.player === player ? climb.climbing[trail] : undefined];
            const x = middleOf(trail) + sideOf(player);
            const from = anchor > 0 ? heightOf(anchor) : GROUND;
            return (
              <g key={`${trail} ${player}`} className="rope" strokeWidth={thick} stroke={ropeOf(players, player)}>
                {anchor > 0 && <path d={`M${x} ${GROUND}V${from}`} />}
                {now !== undefined && <path className="loose" d={`M${x} ${from}V${heightOf(now)}`} />}
                {anchor > 0 && <circle cx={x} cy={from} r={thick} />}
              </g>
            );
          })
        ),
      )}
    </>
  );
}

export function Mountain({ game, state, ply, past }: BoardProps) {
  const climb = climbAt(game, ply);
  const { players } = game;
  const name = (player: number): string => memberWith(state, player)?.name ?? '–';
  const color = ropeOf(players, climb.player);
  const over = game.ended !== null && !past;
  const climbing = over ? [] : Object.entries(climb.climbing).map(([trail, step]) => [Number(trail), step] as const);
  const side = (players.indexOf(climb.player) - (players.length - 1) / 2) * 7.6;
  return (
    <svg className={past ? 'mountain past' : 'mountain'} viewBox={`0 0 ${WIDE} ${HIGH}`} role="img" aria-label={inWords(climb, players, (player) => nameFor(state, player))}>
      <Trails climb={climb} players={players} />
      {NUMBERS.map((trail) => {
        const inUse = climbing.some(([one]) => one === trail);
        return (
          <g key={trail} className={inUse ? 'number in-use' : 'number'}>
            {inUse && <rect x={middleOf(trail) - 14} y={HIGH - 27} width="28" height="23" rx="8" fill={color} />}
            <text x={middleOf(trail)} y={HIGH - 9}>{trail}</text>
          </g>
        );
      })}
      {PLACES.map(({ trail, step, name }) => <rect key={name} data-place={name} fill="none" x={middleOf(trail) - TRAIL / 2} y={GROUND - step * STEP} width={TRAIL} height={STEP} />)}
      {climbing.map(([trail, step]) => (
        <g key={trail} className="climber" transform={`translate(${middleOf(trail) + side} ${heightOf(step)})`}>
          <circle r="10.5" fill={color} />
          <text y="4.6">{initial(name(climb.player))}</text>
        </g>
      ))}
      {players.map((player, seat) => (
        <g key={player} className={climb.gone.includes(player) ? 'seat gone' : 'seat'} transform={`translate(${seat % 2 ? WIDE - 92 : 12} ${12 + 38 * Math.floor(seat / 2)})`}>
          {player === climb.player && !over && <rect className="turn" x="-6" y="-6" width="94" height="38" rx="12" />}
          {state.online.includes(player) && player !== state.you && <rect className="lamp" x="-2.5" y="-2.5" width="31" height="31" rx="10" />}
          <rect width="26" height="26" rx="8" fill={ropeOf(players, player)} />
          <text className="letter" x="13" y="18">{initial(name(player))}</text>
          <text x="34" y="10.5">{shortened(name(player))}</text>
          {Array.from({ length: SUMMITS }, (_, index) => (
            <path key={index} className="summit" d={`M${35 + index * 14} 25v-10l8 3.2l-8 3.2`} style={index < summitsOf(climb, player) ? { fill: ropeOf(players, player), stroke: ropeOf(players, player) } : undefined} />
          ))}
        </g>
      ))}
    </svg>
  );
}

const shortened = (name: string): string => (Array.from(name).length > 8 ? `${Array.from(name).slice(0, 7).join('')}…` : name);

/** For someone who can't see it: "Bo: 1 summit, trail 7 at step 3 of 13". */
function inWords({ player: climber, climbing, anchors, taken }: Climb, players: readonly number[], name: (player: number) => string): string {
  const all = players.map((player) => {
    const summits = Object.keys(taken).filter((trail) => taken[Number(trail)] === player).map((trail) => `summit of ${trail}`);
    const steps = { ...anchors[player], ...(player === climber ? climbing : {}) };
    const ropes = Object.entries(steps).filter(([trail]) => !(trail in taken)).map(([trail, step]) => `trail ${trail} at step ${step} of ${TRAILS[Number(trail)]}`);
    return `${name(player)}: ${[...summits, ...ropes].join(', ') || 'at the foot'}`;
  });
  return `The mountain. ${all.join('. ')}`;
}

export function MiniMountain({ game }: MiniBoardProps) {
  return (
    <svg className="mini-board mountain" aria-hidden="true" viewBox={`9 0 ${HIGH} ${HIGH}`}>
      <Trails climb={climbAt(game, game.moves.length)} players={game.players} thick={6} />
    </svg>
  );
}

// ---- What you do ---------------------------------------------------------------

const PIPS: Readonly<Record<number, readonly number[]>> = { 1: [4], 2: [2, 6], 3: [2, 4, 6], 4: [0, 2, 6, 8], 5: [0, 2, 4, 6, 8], 6: [0, 2, 3, 5, 6, 8] };

function Die({ shows }: { shows: number }) {
  return (
    <svg className="die" aria-hidden="true" viewBox="0 0 24 24">
      <rect x="1" y="1" width="22" height="22" rx="6" />
      {PIPS[shows]?.map((place) => <circle key={place} cx={6.5 + (place % 3) * 5.5} cy={6.5 + Math.floor(place / 3) * 5.5} r="2.1" />)}
    </svg>
  );
}

function Pair({ dice: [one, other], usable }: { dice: readonly [number, number]; usable: boolean }) {
  return (
    <span className={usable ? 'pair' : 'pair unusable'}>
      <b>{one + other}</b>
      <span><Die shows={one} /><Die shows={other} /></span>
    </span>
  );
}

const ANSWERS_WITHIN = 2_000;

/** The dice, and what you can do with them. Everyone else sees them too. */
export function ClimbControls({ game, state, ply, past, onMove }: BoardProps) {
  // Until the server has answered, a second tap would only be refused.
  const [sent, setSent] = useState<typeof game | null>(null);
  useEffect(() => {
    if (!sent) return;
    const timer = setTimeout(() => setSent(null), ANSWERS_WITHIN);
    return () => clearTimeout(timer);
  }, [sent]);
  const disabled = !onMove || sent === game;
  const act = (move: string): void => {
    setSent(game);
    onMove?.(move);
  };

  const climb = climbAt(game, ply);
  if (game.dice && !past) {
    return (
      <div className="controls pairings">
        {pairingsFor(climb, game.dice).map(({ pairs, choices }) => {
          const [one, other] = pairs;
          const sums = pairs.map(([a, b]) => a + b);
          const key = sums.join(' ');
          if (choices.length > 1) {
            return (
              <div key={key} className="either">
                {pairs.map((pair, index) => (
                  <button key={sums[index]} type="button" disabled={disabled} aria-label={`Climb ${sums[index]}`} onClick={() => act(`${sums[index]}`)}><Pair dice={pair} usable /></button>
                ))}
              </div>
            );
          }
          const [trails = []] = choices;
          return (
            <button key={key} type="button" disabled={disabled || trails.length === 0} aria-label={trails.length === 0 ? `No trail for ${sums.join(' and ')}` : `Climb ${trails.join(' and ')}`} onClick={() => act(trails.join(' '))}>
              <Pair dice={one} usable={trails.includes(sums[0]!)} />
              <Pair dice={other} usable={sums[0] === sums[1] ? trails.length === 2 : trails.includes(sums[1]!)} />
            </button>
          );
        })}
      </div>
    );
  }

  const last = game.moves[ply - 1];
  const fall = last !== undefined && hasFallen(last) && (
    <p className="fall">
      {diceOf(last).map((die, index) => <Die key={index} shows={die} />)}
      <span><strong>{nameFor(state, playerOf(game, ply - 1))} fell.</strong> No trail for these.</span>
    </p>
  );
  const climbing = Object.entries(climb.climbing);
  const reached = climbing.filter(([trail, step]) => step === TRAILS[Number(trail)]).length;
  const wins = summitsOf(climb, climb.player) + reached >= SUMMITS;
  return (
    <>
      {fall}
      {onMove && climbing.length === 0 && <div className="controls"><button type="button" className="primary" disabled={disabled} onClick={() => act('roll')}>Roll the dice</button></div>}
      {onMove && climbing.length > 0 && (
        <div className="controls">
          <button type="button" className={wins ? 'primary' : 'soft'} disabled={disabled} onClick={() => act('anchor')}>{wins ? 'Anchor and win' : 'Anchor and stop'}</button>
          <button type="button" className={wins ? 'soft' : 'primary'} disabled={disabled} onClick={() => act('roll')}>
            <span>Roll again<small>{['no more trails', '1 more trail', '2 more trails'][TRAILS_A_TURN - climbing.length]}</small></span>
          </button>
        </div>
      )}
    </>
  );
}
