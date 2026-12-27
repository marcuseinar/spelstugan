import { memo, useMemo } from 'react';
import type { Climb } from '../shared/climb';
import { climbAt, SUMMITS, summitsOf, TRAILS } from '../shared/climb';
import { initial } from './art';
import type { BoardProps, MiniBoardProps } from './Board';
import { Climber } from './fluent';
import type { Frame } from './motion';
import { anchorOf, chance, frameAt, GROUND, heightOf, HIGH, middleOf, standing, STEP, topOf, TRAIL, WIDE } from './motion';
import { ROCK, Scenery } from './Scenery';
import { useSettings } from './settings';
import { useClock } from './show';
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

const NUMBERS = Object.keys(TRAILS).map(Number);
const ledgesOn = (trail: number, steps: number): string => Array.from({ length: steps }, (_, step) => `M${middleOf(trail) - 15} ${GROUND - (step + 1) * STEP}h30`).join('');
const LEDGES = NUMBERS.map((trail) => ledgesOn(trail, TRAILS[trail]! - 1)).join('');
const Flag = ({ trail, size = 1 }: { trail: number; size?: number }) => <path className="flag" d="M0 0v-20l14 5.5l-14 5.5" transform={`translate(${middleOf(trail) - 5} ${topOf(trail) + 27}) scale(${size})`} />;
/** Each player has a side of their own on every trail, so four ropes fit on one step. */
const sideOf = (players: readonly number[], player: number): number => (players.indexOf(player) - (players.length - 1) / 2) * 7.6;

/** Everything that is there to stay: summits that are taken, and ropes as far as they are anchored. */
const Trails = memo(({ climb, players, thick = 3 }: { climb: Climb; players: readonly number[]; thick?: number }) => (
  <>
    {NUMBERS.map((trail) => {
      const owner = climb.taken[trail];
      return <rect key={trail} className="trail" x={middleOf(trail) - 15} y={topOf(trail)} width="30" height={GROUND - topOf(trail)} rx="7" style={owner === undefined ? undefined : { fill: ropeOf(players, owner) }} />;
    })}
    <path className="ledges" d={LEDGES} />
    {NUMBERS.map((trail) =>
      trail in climb.taken ? (
        <Flag key={trail} trail={trail} />
      ) : (
        players.filter((player) => climb.anchors[player]?.[trail]).map((player) => {
          const [x, y] = [middleOf(trail) + sideOf(players, player), heightOf(climb.anchors[player]![trail]!)];
          return (
            <g key={`${trail} ${player}`} className="rope" strokeWidth={thick} stroke={ropeOf(players, player)}>
              <path d={`M${x} ${GROUND}V${y}`} />
              <circle cx={x} cy={y} r={thick} />
            </g>
          );
        })
      ),
    )}
  </>
));

/** The rope from the last anchor up to each climber. It is lost in a fall, unless they anchor it first. */
function Loose({ climb, players, climbers, thick = 3 }: { climb: Climb; players: readonly number[]; climbers: Frame['climbers']; thick?: number }) {
  return (
    <g className="rope" strokeWidth={thick} stroke={ropeOf(players, climb.player)}>
      {climbers.map(({ trail, y, hangs }) => <path key={trail} className={hangs ? undefined : 'loose'} d={`M${middleOf(trail) + sideOf(players, climb.player)} ${heightOf(anchorOf(climb, trail))}V${y}`} />)}
    </g>
  );
}

/** Anchors going in, and summits being taken. */
function Anchoring({ frame: { anchors, summits }, side, color }: { frame: Frame; side: number; color: string }) {
  return (
    <>
      {anchors.map(({ trail, from, y, set, pull }) => {
        const x = middleOf(trail) + side;
        const [size, wave] = [5 - 4 * set * set, Math.sin(pull * 18) * 3 * (1 - pull)];
        if (set === 0) return null;
        return (
          <g key={trail} className="rope" strokeWidth="3" stroke={color}>
            {pull > 0 && <path d={`M${x} ${from}Q${x + wave} ${(from + y) / 2} ${x} ${from + (y - from) * Math.min(1, pull * 2.5)}`} />}
            {pull > 0 && pull < 1 && <circle className="ripple" cx={x} cy={y} r={4 + 15 * (1 - (1 - pull) ** 3)} opacity={1 - pull} />}
            <circle cx={x} cy={y} r={3 * size} opacity={0.3 + 0.7 * set} />
          </g>
        );
      })}
      {summits.filter(({ fill }) => fill > 0).map(({ trail, fill, flag }) => (
        <g key={trail}>
          <rect x={middleOf(trail) - 15} y={GROUND - fill * (GROUND - topOf(trail))} width="30" height={fill * (GROUND - topOf(trail))} rx="7" fill={color} />
          <path className="ledges" d={ledgesOn(trail, Math.min(TRAILS[trail]! - 1, Math.floor(fill * TRAILS[trail]!)))} />
          {flag > 0 && <Flag trail={trail} size={flag} />}
        </g>
      ))}
    </>
  );
}

/** Snow or paper, up in the air and down again. */
function Burst({ burst: { x, y, age, far, snow }, color }: { burst: Frame['bursts'][number]; color: string }) {
  if (age <= 0 || age >= 1) return null;
  const pieces = snow ? 11 : 18;
  const colors = snow ? ['#fff', '#dfe7ea'] : [color, '#fff', '#ffd36b'];
  return Array.from({ length: pieces }, (_, piece) => {
    const way = Math.PI * (1 + (piece + 0.5) / pieces);
    const out = far * (0.6 + chance(piece + x) * 0.6) * (1 - (1 - age) ** 3);
    return <circle key={piece} cx={x + Math.cos(way) * out} cy={y + Math.sin(way) * out + 26 * age * age} r={2 + chance(piece + y) * 2.6} fill={colors[piece % colors.length]} opacity={1 - age} />;
  });
}

export function Mountain({ game, state, ply, past, beat, onSkip }: BoardProps) {
  const { season } = useSettings();
  const climb = climbAt(game, ply);
  const ms = useClock(beat);
  const frame = useMemo(() => (beat ? frameAt(game, beat, ms) : standing(climb)), [game, beat, ms, climb]);
  const { players } = game;
  const name = (player: number): string => memberWith(state, player)?.name ?? '–';
  const picture = (player: number): string | undefined => memberWith(state, player)?.picture ?? undefined;
  const color = ropeOf(players, climb.player)!;
  const over = game.ended !== null && !past && !beat;
  const climbers = over ? [] : frame.climbers.filter(({ size }) => size > 0);
  const side = sideOf(players, climb.player);
  return (
    <svg className={past ? 'mountain past' : 'mountain'} data-busy={beat ? '' : undefined} viewBox={`0 0 ${WIDE} ${HIGH}`} role="img" aria-label={inWords(climb, players, (player) => nameFor(state, player))} onClick={beat ? onSkip : undefined}>
      <g transform={`translate(${frame.shake.join(' ')})`}>
        <Scenery season={season} lit={season === 'evening' || frame.lit || (over && game.ended?.winner !== null)} />
        {past && <rect className="long-ago" x="-12" y="-12" width={WIDE + 24} height={HIGH + 24} />}
        <Trails climb={climb} players={players} />
        <Loose climb={climb} players={players} climbers={climbers} />
        <Anchoring frame={frame} side={side} color={color} />
        {NUMBERS.map((trail) => {
          const inUse = climbers.some((climber) => climber.trail === trail);
          return (
            <g key={trail} className={inUse ? 'number in-use' : 'number'}>
              {inUse && <rect x={middleOf(trail) - 14} y={HIGH - 27} width="28" height="23" rx="8" fill={color} />}
              <text x={middleOf(trail)} y={HIGH - 11}>{trail}</text>
            </g>
          );
        })}
        {climbers.map(({ trail, x, y, turn, size }) => (
          <g key={trail} transform={`translate(${middleOf(trail) + side / 2 + x} ${y}) rotate(${turn}) scale(${1.5 * size})`}><Climber color={color} /></g>
        ))}
        {frame.bursts.map((burst, index) => <Burst key={index} burst={burst} color={color} />)}
      </g>
      {NUMBERS.map((trail) => <rect key={trail} data-place={`trail ${trail}`} fill="none" x={middleOf(trail) - TRAIL / 2} y={topOf(trail)} width={TRAIL} height={HIGH - topOf(trail)} />)}
      <clipPath id="portrait"><rect x="2" y="2" width="22" height="22" rx="6" /></clipPath>
      {players.map((player, seat) => (
        <g key={player} className={climb.gone.includes(player) ? 'seat gone' : 'seat'} transform={`translate(${seat % 2 ? WIDE - 92 : 12} ${12 + 38 * Math.floor(seat / 2)})`}>
          <rect className={player === climb.player && !over ? 'plate turn' : 'plate'} x="-6" y="-6" width="94" height="38" rx="12" />
          {state.online.includes(player) && player !== state.you && <rect className="lamp" x="-2.5" y="-2.5" width="31" height="31" rx="10" />}
          <rect width="26" height="26" rx="8" fill={ropeOf(players, player)} />
          <text className="letter" x="13" y="18">{initial(name(player))}</text>
          {picture(player) && <image href={picture(player)} x="2" y="2" width="22" height="22" clipPath="url(#portrait)" />}
          <text x="34" y="10.5">{shortened(name(player))}</text>
          {Array.from({ length: SUMMITS }, (_, index) => (
            <path key={index} className="summit" d={`M${35 + index * 14} 25v-10l8 3.2l-8 3.2`} style={index < summitsOf(climb, player) ? { fill: ropeOf(players, player), stroke: ropeOf(players, player) } : undefined} />
          ))}
        </g>
      ))}
    </svg>
  );
}

const shortened = (name: string): string => (Array.from(name).length > 7 ? `${Array.from(name).slice(0, 6).join('')}…` : name);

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
  const climb = climbAt(game, game.moves.length);
  return (
    <svg className="mini-board mountain" aria-hidden="true" viewBox={`9 0 ${HIGH} ${HIGH}`}>
      <path className="rock" d={ROCK} />
      <Trails climb={climb} players={game.players} thick={6} />
      <Loose climb={climb} players={game.players} climbers={standing(climb).climbers} thick={6} />
    </svg>
  );
}
