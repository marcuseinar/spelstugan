# Adding a game

A game is a list of moves, the rules that say which are allowed, and a board that shows them. Here is a whole one, for two: take one, two or three sticks, and don't take the last. How everything around it works is in [architecture.md](architecture.md).

## The rules

They go in `src/shared/sticks.ts`:

```ts
import type { Rules } from './game';

const STICKS = 21;
export const leftIn = (moves: readonly string[]): number => moves.reduce((left, taken) => left - Number(taken), STICKS);

/** A move is how many sticks someone takes: "2". */
export const sticks: Rules = {
  title: 'Sticks',
  pitch: 'Take one, two or three sticks. Whoever takes the last one loses.',
  seats: [2, 2],
  turnIsRound: false,
  playerOf: ({ players }, move) => players[move % players.length]!,
  roundOf: ({ players }, move) => Math.floor(move / players.length) + 1,
  play({ players, moves }, member, move) {
    const left = leftIn(moves) - Number(move);
    if (!/^[123]$/.test(move) || left < 0) return null;
    const winner = players.find((player) => player !== member)!;
    return { moves: [...moves, move], ...(left === 0 && { ended: { how: 'last', winner } }) };
  },
  nameOf: (move) => move,
  wordsFor: (move) => `took ${move}`,
  remark: () => null,
  givingUp: 'Give up',
  endings: { last: 'by leaving the last stick' },
};
```

Their test goes in `src/shared/sticks.test.ts`:

```ts
import { expect, it } from 'vitest';
import { newGame, play } from './game';

it('is lost by whoever takes the last stick', () => {
  let game = newGame('sticks', [1, 2]);
  for (const taken of ['3', '3', '3', '3', '3', '3', '2']) game = play(game, (game.moves.length % 2) + 1, taken)!;
  expect(play(game, 2, '2')).toBeNull();
  expect(play(game, 2, '1')!.ended).toEqual({ how: 'last', winner: 1 });
});
```

## The board

It goes in `src/web/Sticks.tsx`. It shows the game after `ply` moves, and calls `onMove` with a move when there is one to make:

```tsx
import { leftIn } from '../shared/sticks';
import type { BoardProps, MiniBoardProps } from './Board';

export function SticksBoard({ game, ply, onMove }: BoardProps) {
  const left = leftIn(game.moves.slice(0, ply)); // You can also be looking back.
  return (
    <div className="sticks" role="group" aria-label="Sticks">
      <p data-place="sticks">{'| '.repeat(left)}</p>
      <div>
        {[1, 2, 3].map((taken) => (
          <button key={taken} type="button" disabled={!onMove || taken > left} onClick={() => onMove?.(`${taken}`)}>Take {taken}</button>
        ))}
      </div>
    </div>
  );
}

export const MiniSticks = ({ game }: MiniBoardProps) => <span className="mini-board" aria-hidden="true">{leftIn(game.moves)}</span>;
```

And its looks in `src/web/style.css`. `--board` is how wide a board may be right now:

```css
.sticks { width: var(--board); height: var(--board); display: grid; align-content: center; justify-items: center; gap: 20px; }
```

## Telling the rest

Add `'sticks'` to `Kind` and `sticks` to `GAMES` in `src/shared/game.ts`. `npm run typecheck` then names the three places that are left. With their imports, this is what goes there:

```ts
// LOOKS in src/web/Board.tsx
sticks: { Board: SticksBoard, Mini: MiniSticks },
// LESSONS in src/web/lessons.ts
sticks: { name: 'Sticks', rules: [{ title: 'Take some', text: 'Take one, two or three sticks. Whoever takes the last one loses.', before: [], then: ['3', '2'] }] },
// CHOICES in src/server/test-app.ts: what Anna or Bo could do now
sticks: ({ moves }) => ['1', '2', '3'].slice(0, leftIn(moves)),
```

That is all it takes to play. Turns, chat, comments on a move, looking back, clocks, rematches and notifications come by themselves.

## What more a game can have

All of it is described in `Rules` in `src/shared/game.ts` and `Look` in `src/web/Board.tsx`. Look at a game that has it:

| | In | See |
|---|---|---|
| Something dealt at the start | `deal` | `rails.ts` |
| Cards that only their owner sees | `seenBy` | `rails.ts` |
| Dice to choose from | `dice`, which `play` sets and clears | `climb.ts` |
| A turn of several moves | `playerOf` and `toDo` | `rails.ts` |
| A move of several parts, each with its place in the log | `partsOf`, and `part` for the board | `village.ts`, `Village.tsx` |
| An end that no single move decides | `over` | `village.ts` |
| Trying moves that nobody played | `tryOut` | `chess.ts` |
| Something to press that isn't the board | `Controls` | `Dice.tsx` |
| A board that plays what happened | `motion` | `motion.ts` |
| A colour for each player | `colorOf` | `paintOf` in `World.tsx` |
| Settings | `CHOICES` in `settings.ts` and `SettingsDialog.tsx` | `ChessBoard.tsx` |

Three things to know:

- **Where chance has a part, `play` gets it as `roll`.** Write what came up into the move, after a slash: `37/3 1`. Playing the moves again must always give the same board.
- **Once a game is out, its moves are kept for good.** Change how they are written only in a way that still reads the old ones.
- **Friends should hear of it.** A new game gets a story in `src/web/news.ts`, in the same delivery.
