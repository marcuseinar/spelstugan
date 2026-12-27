import { memo } from 'react';
import { TRAILS } from '../shared/climb';
import { CottageFront } from './art';
import { Cloud, Tree } from './fluent';
import { HIGH, middleOf, topOf, WIDE } from './motion';

const OUT = 12; // The mountain shakes in a fall, so everything goes on a bit outside the picture.
const ALONG = Object.keys(TRAILS).map(Number).map((trail) => `L${trail === 7 ? `${middleOf(trail) - 15} ${topOf(trail) - 12}h30` : `${middleOf(trail)} ${topOf(trail) - 12}`}`).join('');
const RIDGE = `M${-OUT} ${topOf(2) + 9}${ALONG}L${WIDE + OUT} ${topOf(12) + 9}`;
export const ROCK = `${RIDGE}V${HIGH + OUT}H${-OUT}Z`;

/** The mountain without its trails, and the cabin at the top. */
export const Scenery = memo(({ lit }: { lit: boolean }) => (
  <>
    <defs>
      <linearGradient id="mountain-sky" x2="0" y2="1"><stop stopColor="#a9d3e8" /><stop offset="0.75" stopColor="#e6f1ee" /></linearGradient>
      <linearGradient id="mountain-rock" x2="0" y2="1"><stop stopColor="#8b9fab" /><stop offset="1" stopColor="#4f6672" /></linearGradient>
      <linearGradient id="mountain-snow" gradientUnits="userSpaceOnUse" x1="0" y1="70" x2="0" y2="215"><stop stopColor="#fff" /><stop offset="1" stopColor="#fff" stopOpacity="0" /></linearGradient>
      <clipPath id="mountain-inside"><path d={ROCK} /></clipPath>
    </defs>
    <rect x={-OUT} y={-OUT} width={WIDE + 2 * OUT} height={HIGH + 2 * OUT} fill="url(#mountain-sky)" />
    <path fill="#b9d3dd" d="M-12 207L22 158L44 182L84 128L118 176L150 140V320H-12ZM402 214L372 170L350 190L312 134L276 178L240 150V320H402Z" />
    <path fill="#fff" d="M84 128l-13 18l9-3l5 6l6-5l6 4ZM312 134l-13 18l9-3l5 6l6-5l6 4Z" />
    <Cloud x={43} y={134} size={50} />
    <Cloud x={351} y={138} size={42} />
    <path fill="#8fbf9c" d="M-12 264Q30 208 110 232V330H-12ZM402 264Q356 212 280 232V330H402Z" />
    {[[8, 248, 34], [30, 236, 28], [48, 228, 22], [382, 246, 32], [360, 236, 26], [343, 228, 20]].map(([x, y, size]) => <Tree key={x} x={x!} y={y!} size={size!} />)}
    <path d={ROCK} fill="url(#mountain-rock)" />
    <path d={RIDGE} fill="none" stroke="url(#mountain-snow)" strokeWidth="26" strokeLinejoin="round" clipPath="url(#mountain-inside)" />
    <g className="small-cottage" transform="translate(181 0.5) scale(0.62)" style={{ '--paint': '#B04A36' } as React.CSSProperties}>
      <g className={lit ? 'lit' : undefined}>
        <circle className="far glow" cx="23" cy="30" r="46" />
        <circle className="glow" cx="23" cy="30" r="28" />
      </g>
      <CottageFront lit={lit ? 3 : 0} />
    </g>
  </>
));
