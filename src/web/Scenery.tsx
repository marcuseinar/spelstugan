import { memo } from 'react';
import { TRAILS } from '../shared/climb';
import { CottageFront } from './art';
import { Cloud, Tree } from './fluent';
import { HIGH, middleOf, topOf, WIDE } from './motion';
import type { Settings } from './settings';

const OUT = 12; // The mountain shakes in a fall, so everything goes on a bit outside the picture.
const ALONG = Object.keys(TRAILS).map(Number).map((trail) => `L${trail === 7 ? `${middleOf(trail) - 15} ${topOf(trail) - 12}h30` : `${middleOf(trail)} ${topOf(trail) - 12}`}`).join('');
const RIDGE = `M${-OUT} ${topOf(2) + 9}${ALONG}L${WIDE + OUT} ${topOf(12) + 9}`;
export const ROCK = `${RIDGE}V${HIGH + OUT}H${-OUT}Z`;

interface Season {
  readonly sky: string;
  /** The sky at the horizon, and the rock at the ground. */
  readonly low: string;
  readonly foot: string;
  readonly rock: string;
  readonly far: string;
  readonly meadow: string;
  readonly trees: readonly [string, string];
  /** How far down the snow lies. */
  readonly snow: number;
}

export const SEASONS: Readonly<Record<Settings['season'], Season>> = {
  summer: { sky: '#a9d3e8', low: '#e6f1ee', rock: '#8b9fab', foot: '#4f6672', far: '#b9d3dd', meadow: '#8fbf9c', trees: ['#44911b', '#44911b'], snow: 26 },
  autumn: { sky: '#a3cfe6', low: '#fde8c4', rock: '#9c9a9c', foot: '#5f5f69', far: '#c7ccd0', meadow: '#cfae62', trees: ['#c8641c', '#dc9a26'], snow: 18 },
  winter: { sky: '#b3cbdc', low: '#eef3f7', rock: '#93a5b5', foot: '#5c7186', far: '#d3e0e9', meadow: '#f4f8fa', trees: ['#5f8a78', '#76a08e'], snow: 58 },
  evening: { sky: '#5b5a94', low: '#fbb98a', rock: '#77759b', foot: '#3d4164', far: '#a18bae', meadow: '#5d7f76', trees: ['#2c5f4a', '#356b54'], snow: 26 },
};

/** The mountain without its trails, and the cabin at the top. */
export const Scenery = memo(({ lit, season }: { lit: boolean; season: Settings['season'] }) => {
  const { sky, low, rock, foot, far, meadow, trees, snow } = SEASONS[season];
  return (
    <>
      <defs>
        <linearGradient id="mountain-sky" x2="0" y2="1"><stop stopColor={sky} /><stop offset="0.75" stopColor={low} /></linearGradient>
        <linearGradient id="mountain-rock" x2="0" y2="1"><stop stopColor={rock} /><stop offset="1" stopColor={foot} /></linearGradient>
        <linearGradient id="mountain-snow" gradientUnits="userSpaceOnUse" x1="0" y1="70" x2="0" y2="215"><stop stopColor="#fff" /><stop offset="1" stopColor="#fff" stopOpacity="0" /></linearGradient>
        <clipPath id="mountain-inside"><path d={ROCK} /></clipPath>
      </defs>
      <rect x={-OUT} y={-OUT} width={WIDE + 2 * OUT} height={HIGH + 2 * OUT} fill="url(#mountain-sky)" />
      <path fill={far} d="M-12 207L22 158L44 182L84 128L118 176L150 140V320H-12ZM402 214L372 170L350 190L312 134L276 178L240 150V320H402Z" />
      <path fill="#fff" d="M84 128l-13 18l9-3l5 6l6-5l6 4ZM312 134l-13 18l9-3l5 6l6-5l6 4Z" />
      <Cloud x={43} y={134} size={50} />
      <Cloud x={351} y={138} size={42} />
      <path fill={meadow} d="M-12 264Q30 208 110 232V330H-12ZM402 264Q356 212 280 232V330H402Z" />
      {[[8, 248, 34], [30, 236, 28], [48, 228, 22], [382, 246, 32], [360, 236, 26], [343, 228, 20]].map(([x, y, size], index) => <Tree key={x} x={x!} y={y!} size={size!} color={trees[index % 2]!} />)}
      <path d={ROCK} fill="url(#mountain-rock)" />
      <path d={RIDGE} fill="none" stroke="url(#mountain-snow)" strokeWidth={snow} strokeLinejoin="round" clipPath="url(#mountain-inside)" />
      <g className="small-cottage" transform="translate(181 0.5) scale(0.62)" style={{ '--paint': '#B04A36' } as React.CSSProperties}>
        <g className={lit ? 'lit' : undefined}>
          <circle className="far glow" cx="23" cy="30" r="46" />
          <circle className="glow" cx="23" cy="30" r="28" />
        </g>
        <CottageFront lit={lit ? 3 : 0} />
      </g>
    </>
  );
});
