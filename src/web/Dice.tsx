import type { CSSProperties } from 'react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { climbAt, diceOf, hasFallen, pairingsFor, SUMMITS, summitsOf, TRAILS, TRAILS_A_TURN } from '../shared/climb';
import { playerOf } from '../shared/game';
import type { BoardProps } from './Board';
import { shaking, tumbling } from './motion';
import type { Beat } from './show';
import { useClock } from './show';
import { nameFor } from './state';

const PIPS: Readonly<Record<number, readonly number[]>> = { 1: [4], 2: [2, 6], 3: [2, 4, 6], 4: [0, 2, 6, 8], 5: [0, 2, 4, 6, 8], 6: [0, 2, 3, 5, 6, 8] };

function Die({ shows, style }: { shows: number; style?: CSSProperties }) {
  return (
    <svg className="die" aria-hidden="true" viewBox="0 0 24 24" style={style}>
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

const [LARGE, GAP] = [50, 14];

/** Four large dice, on their way in or shaking their heads. */
function Tray({ beat }: { beat: Beat }) {
  const ms = useClock(beat);
  return (
    <div className="controls tray" style={beat.kind === 'fall' ? { transform: `translateX(${shaking(ms)}px)` } : undefined}>
      {beat.dice.map((die, index) => {
        if (beat.kind === 'fall') return <Die key={index} shows={die} />;
        const { x, y, turn, seen, shows } = tumbling(beat.dice, index, ms);
        return <Die key={index} shows={shows} style={{ transform: `translate(${x}px, ${y}px) rotate(${turn}deg)`, opacity: seen ? 1 : 0 }} />;
      })}
    </div>
  );
}

const Thrown = ({ dice }: { dice: readonly number[] }) => <div className="controls thrown">{dice.map((die, index) => <Die key={index} shows={die} />)}</div>;

/** The dice that just landed split up into the pairs. Every pairing has all four. */
function splitUp(pairings: HTMLElement): void {
  const { left, top, width, height } = pairings.getBoundingClientRect();
  let free: number[] = [];
  for (const [index, die] of [...pairings.querySelectorAll<SVGElement>('.die')].entries()) {
    const shows = die.childElementCount - 1; // Its pips.
    if (index % 4 === 0) free = pairings.dataset.dice!.split('').map(Number);
    const from = free.indexOf(shows);
    free[from] = 0;
    const to = die.getBoundingClientRect();
    const [x, y] = [left + width / 2 + (from - 1.5) * (LARGE + GAP), top + height / 2];
    die.animate([{ transform: `translate(${x - to.x - to.width / 2}px, ${y - to.y - to.height / 2}px) scale(${LARGE / to.width})` }, { transform: 'none' }], { duration: 380, easing: 'cubic-bezier(0.25, 0.8, 0.25, 1)' });
  }
}

const ANSWERS_WITHIN = 2_000;

/** The dice, and what you can do with them. Everyone else sees them too. */
export function ClimbControls({ game, state, ply, past, beat, onMove }: BoardProps) {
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

  const justRolled = useRef(false);
  const pairings = useCallback((row: HTMLDivElement | null) => void (row && justRolled.current && splitUp(row)), []);
  useEffect(() => void (justRolled.current = beat?.kind === 'roll'), [beat]);

  const climb = climbAt(game, ply);
  const last = game.moves[ply - 1];
  if (beat && !past) {
    if (beat.kind === 'climb') return <Thrown dice={beat.dice} />;
    return beat.kind === 'anchor' ? <div className="controls" /> : <Tray beat={beat} />;
  }
  if (game.dice && !past) {
    return (
      <div className="controls pairings" ref={pairings} data-dice={game.dice.join('')}>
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

  const fall = last !== undefined && hasFallen(last) && (
    <p className="fall">
      {diceOf(last).map((die, index) => <Die key={index} shows={die} />)}
      <span><strong>{nameFor(state, playerOf(game, ply - 1))} fell.</strong> No trail for these.</span>
    </p>
  );
  const climbing = Object.entries(climb.climbing);
  // They may roll again any moment.
  if (!onMove && !past && !game.ended && climbing.length > 0) return <Thrown dice={diceOf(last!)} />;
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
