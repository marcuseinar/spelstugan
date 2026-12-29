import type { ReactNode, SVGProps } from 'react';
import type { Goal, Reason } from '../shared/village';

/** What stands on the map in Bygden: the places that help you, and the castles. Ours, except for the horse, which comes from Fluent Emoji. */
const PICTURES = {
  oracle: (
    <>
      <path fill="#ffc93c" d="M10.5 22.5a5.5 5.5 0 0 1 11 0z" />
      <path fill="#6fae45" d="M1.5 27c0-2.6 6.5-4.5 14.5-4.5s14.5 1.9 14.5 4.5s-6.5 4-14.5 4S1.5 29.6 1.5 27" />
      <path fill="#a9b4bc" d="M4.8 12h6.7l.8 15.3q-4 1.7-8.3 0zm15.7 0h6.7l.8 15.3q-4.3 1.7-8.3 0z" />
      <path fill="#77838c" d="M9.3 12h2.2l.8 15.3q-1.1.5-2.3.7zM25 12h2.2l.8 15.3q-1.1.5-2.3.7z" />
      <path fill="#c7d0d6" d="m2.5 11.5l1-5.2q.3-1.4 1.7-1.5l21.2-1.3q1.5-.1 1.9 1.3l1.5 5q.5 1.9-1.5 2.1L4.3 13.4q-2.1.1-1.8-1.9" />
      <path fill="#8d99a2" d="M2.5 11.5q0-.6.2-1.3l26.9-1.7l.2 1.3q.5 1.9-1.5 2.1l-24 1.5q-2.1.1-1.8-1.9" />
    </>
  ),
  farm: (
    <>
      <path fill="#f4c542" d="M1.5 20h29v8.5a2.5 2.5 0 0 1-2.5 2.5H4a2.5 2.5 0 0 1-2.5-2.5z" />
      <path stroke="#b97f16" strokeWidth="1.9" d="m7.5 20l-3 9.8M13.2 20l-1.4 10.7M18.8 20l1.4 10.7M24.5 20l3 9.8" />
      <path fill="#fff3da" d="M6 11h20v10H6z" />
      <path fill="#e2cfa6" d="M18.5 11H26v10h-7.5z" />
      <path fill="#5c9a3a" d="M2.5 12.5L8.5 3h15l6 9.5z" />
      <path fill="#437a28" d="m18.5 12.5l5-9.5l6 9.5z" />
      <path fill="#6b3f22" d="M9.5 14.5H14V21H9.5zm11 0h3.7v3.3h-3.7z" />
    </>
  ),
  oasis: (
    <>
      <path fill="#efcf73" d="M1 26.3c0-2.7 6.7-4.8 15-4.8s15 2.1 15 4.8s-6.7 4.9-15 4.9S1 29 1 26.3" />
      <path fill="#35a5e0" d="M5.5 26.7c0-1.7 4.9-3 10.8-3S27 25 27 26.7s-4.8 2.9-10.7 2.9s-10.8-1.2-10.8-2.9" />
      <path fill="none" stroke="#8d5630" strokeWidth="2.7" strokeLinecap="round" d="M9 24.5q-.6-7 2.5-13.5M24 24q.8-4.2-1-8.5" />
      <path fill="#3f9142" d="M11.8 10.8q-5.3-4.2-10 1.7Q2.5 5.7 9 7Q5.8 3 9.5.8q3 1.7 3.2 5.7q3.3-4.7 7.8-1q2 2.5.5 7q-3.5-4.7-9.2-1.7" />
      <path fill="#2c7031" d="M11.8 10.8Q9.3 9 6.7 9.3q2.8.7 3.1 5.7q3.5-1.5 2-4.2q3.2-1.6 5.4 2.9q.8-4.4-2.5-4.8z" />
      <path fill="#4da64a" d="M23 16q-3.3-2.7-6.6.9q.7-4.3 5-3.6q-1.7-2.6.8-4q2 1.2 2 3.7q2.5-2.7 5.3 0q1.2 1.9.2 4.6q-2.5-3-6.7-1.6" />
    </>
  ),
  tower: (
    <>
      <path fill="#6fae45" d="M4 28.7c0-1.7 5.4-3 12-3s12 1.3 12 3s-5.4 2.6-12 2.6s-12-.9-12-2.6" />
      <path fill="#c3ccd2" d="M10.7 14h10.6l1.4 14.5q-6.7 1.9-13.4 0z" />
      <path fill="#8d99a2" d="M17.5 14h3.8l1.4 14.5q-2.5.7-5.2.9z" />
      <path fill="#dfe5e8" d="M8.7 11.3h14.6v4.2q-7.3 1.5-14.6 0z" />
      <path fill="#a4afb7" d="M17.5 11.3h5.8v4.2q-2.9.6-5.8.7z" />
      <path fill="#e0482f" d="m16 .7l9.3 10.8q-9.3 2.2-18.6 0z" />
      <path fill="#ad2f1c" d="m16 .7l9.3 10.8q-3.9.9-7.8 1.1z" />
      <path fill="#46302a" d="M13.3 29.5v-4.2a2.7 2.7 0 0 1 5.4 0v4.2q-2.7.3-5.4 0m1.4-8.5v-2.3a1.3 1.3 0 0 1 2.6 0V21z" />
    </>
  ),
  tavern: (
    <>
      <path fill="#fbeccb" d="M5.5 17L16 4l10.5 13v13h-21z" />
      <path fill="#e3cd9d" d="m20 9l6.5 8v13H20z" />
      <path fill="none" stroke="#6b3f22" strokeWidth="2" d="M5.5 29h21m-20-11.5V29m19-11.5V29m-19-10.5h19m-14 0V29m9-10.5V29m-14-.5l5-9.5m14 9.5l-5-9.5M11 13h10" />
      <path fill="#6b3f22" d="M13.3 30v-6.3a2.7 2.7 0 0 1 5.4 0V30z" />
      <path fill="#ffc93c" d="M13.8 14.8h4.4V18h-4.4z" />
      <path fill="none" stroke="#ad2f1c" strokeWidth="4.2" strokeLinecap="round" d="M16 3.3L28.5 18" />
      <path fill="none" stroke="#e0482f" strokeWidth="4.2" strokeLinecap="round" d="M16 3.3L3.5 18" />
    </>
  ),
  barn: (
    <>
      <path fill="#b06f3e" d="M3.5 14L8 6.5L16 3l8 3.5l4.5 7.5v16h-25z" />
      <path fill="#94582e" d="m22 5.6l2 .9l4.5 7.5v16H22z" />
      <path fill="#fbeccb" d="M9 15.5h14V30H9z" />
      <path fill="#8a4f28" d="M11 17.5h10V30H11z" />
      <path stroke="#fbeccb" strokeWidth="1.9" d="M11.3 17.9L20.7 29.4M20.7 17.9L11.3 29.4" />
      <path fill="#46302a" d="M13.5 8.5h5v4h-5z" />
      <path fill="none" stroke="#5a341b" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round" d="M2.5 15.5L7 7l9-4.3L25 7l4.5 8.5" />
    </>
  ),
  harbour: (
    <>
      <path fill="#6b3f22" d="M15 1.5h2V21h-2z" />
      <path fill="#e0482f" d="m17 1.2l7 2.1l-7 2.2z" />
      <path fill="#fff6e2" d="M6.5 6.5h18.8q2.6 5.7 0 11.5H6.5q2.9-5.8 0-11.5" />
      <path fill="#e0482f" d="M7.7 10h18.6q.4 2.2.1 4.4H7.9q.4-2.2-.2-4.4" />
      <path fill="#a9683c" d="M1.8 18.5q2.7 1.5 6 1.5h16.4q3.3 0 6-1.5q-.3 6.5-4.5 9.5H6.3q-4.2-3-4.5-9.5" />
      <path fill="#7c4726" d="M2.6 22.7q13.4 1.5 26.8 0q-1 3.3-3.7 5.3H6.3q-2.7-2-3.7-5.3" />
      <path fill="#35a5e0" d="M1 27q2.5-2.4 5 0t5 0t5 0t5 0t5 0t5 0v2.2a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2z" />
    </>
  ),
  paddock: (
    <>
      <path fill="#1c1c1c" d="M8.986 5.288h-1.39v-2.29h5.738c.235 0 .426.19.426.426c0 .663-.345 1.244-.865 1.575h2.668c.24 0 .435.196.435.436A3.07 3.07 0 0 1 14.622 8h2.582c.228 0 .412.185.412.413a4.01 4.01 0 0 1-4.006 4.012h-2.625V8.51H8.986zm19.017 1.36V5.485c0-.268.217-.485.484-.485C29.323 5 30 5.678 30 6.514v1.989c0 1.38-1.118 2.5-2.497 2.5H26.35a.356.356 0 0 0-.356.356V16h-1.997V9.504c0-1.38 1.118-2.5 2.497-2.5h1.154c.196 0 .356-.16.356-.356M3.713 4.725A2.006 2.006 0 0 1 5.698 3h1.768a2.006 2.006 0 0 1-2.004 2.008H3.955a.246.246 0 0 1-.242-.283" />
      <path fill="#6d4534" d="M18.976 23.175v-7.789l4.149-.16v7.028l-.024.009l-3.875 3.88a.86.86 0 0 0-.25.604v.937a.316.316 0 0 1-.315.316h-1.367a.316.316 0 0 1-.315-.316v-.937c0-.762.296-1.48.834-2.018l.882-.878c.18-.18.28-.423.28-.676m-14.76.242a.38.38 0 0 0 .538 0l.873-.876a.38.38 0 0 0 0-.538l-.392-.392a.84.84 0 0 1-.244-.59v-2.36c0-.366.297-.662.662-.662h7.337v-2H5.652a2.66 2.66 0 0 0-2.659 2.662v2.36c0 .757.295 1.469.83 2.004z" />
      <path fill="#a56953" d="M16.01 12h7.04a4.916 4.916 0 0 1 4.913 4.92v7.18a2.57 2.57 0 0 1-.562 1.604l-3.234 4.048a.66.66 0 0 1-.515.248h-1.217a.232.232 0 0 1-.186-.371l2.239-2.989a2.4 2.4 0 0 0-.48-3.36l-2.512-1.887A1.96 1.96 0 0 0 20.319 21h-8.004a4.9 4.9 0 0 1-1.965-.406a.26.26 0 0 0-.287.056l-.88.88a.66.66 0 0 0 .016.952l1.262 1.274a.84.84 0 0 0 .59.244h.457c.264 0 .478.215.478.479v1.043a.48.48 0 0 1-.479.478h-.456a2.8 2.8 0 0 1-2.002-.83l-1.245-1.256a2.73 2.73 0 0 1-.811-1.91a2.65 2.65 0 0 1 .778-1.888l.642-.643a.26.26 0 0 0 .019-.348A4.95 4.95 0 0 1 7.4 16.712L6.29 8.667a.297.297 0 0 0-.405-.235l-1.648.665L2.5 8.5l.473-1.554l3.37-3.651a.28.28 0 0 0 .075-.195v-.83a.27.27 0 0 1 .415-.227l2.016 1.51c.467.367.839.703 1.111 1.195l3.038 5.477A3.44 3.44 0 0 0 16.011 12" />
      <path fill="#1c1c1c" d="M5.5 7a.49.49 0 0 1-.5-.483v-.534c0-.267.223-.483.5-.483c.275 0 .499.216.499.483v.534a.49.49 0 0 1-.5.483" />
      <path fill="#e39d89" d="M2.998 6.918c-.336.363-.739.78-.739.78c-.22.256-.31.605-.231.945c.154.675.839 1.008 1.48.75l.769-.311z" />
      <path fill="#b06f3e" d="M1 20.5h30v3H1zM1 26h30v3H1z" />
      <path fill="#7c4726" d="M4 18h3.2v13H4zm20.8 0H28v13h-3.2z" />
    </>
  ),
  castle: (
    <>
      <path fill="#8d99a2" d="M12 7h8v12h-8z" />
      <path fill="#a9b4bc" d="M9 15h2.6v2.2h2.9V15h3v2.2h2.9V15H23v15H9z" />
      <path fill="#c3ccd2" d="M2.5 12H10v18H2.5z" />
      <path fill="#8d99a2" d="M22 12h7.5v18H22z" />
      <path fill="#3e5a7e" d="M6.25 3.5L11 12.7H1.5zm19.5 0l4.75 9.2H21z" />
      <path fill="#54749c" d="m16 .5l5.3 7.7H10.7z" />
      <path fill="#46302a" d="M12.7 30v-5a3.3 3.3 0 0 1 6.6 0v5zM5.2 17.5h2V21h-2zm19.6 0h2V21h-2zM15 10.5h2v3h-2z" />
    </>
  ),
} as const;

export const Picture = ({ of, ...place }: { of: keyof typeof PICTURES } & SVGProps<SVGSVGElement>) => <svg aria-hidden="true" viewBox="0 0 32 32" {...place}>{PICTURES[of]}</svg>;

const small = (x: number, y: number): string => `M${x - 3.6} ${y}l3.6-3.4l3.6 3.4v4.4h-7.2z`;
const Houses = ({ at }: { at: readonly (readonly [x: number, y: number])[] }) => <path className="own" d={at.map(([x, y]) => small(x, y)).join('')} />;
const hexAt = (x: number, y: number): string => `M${x} ${y - 5.6}l4.8 2.8v5.6l-4.8 2.8l-4.8-2.8v-5.6z`;
const Places = ({ at }: { at: readonly (readonly [x: number, y: number])[] }) => <path fill="#fff3d3" stroke="#e0a21f" strokeWidth="1.8" d={at.map(([x, y]) => hexAt(x, y)).join('')} />;

/** What each goal asks for, as you would see it on the map. */
const SIGNS: Readonly<Record<Goal, ReactNode>> = {
  lakeside: <><path fill="#6fbdf0" d="M1.5 16.5q2.6-2.8 5.2 0t5.3 0t5.3 0t5.2 0V21a2 2 0 0 1-2 2h-17a2 2 0 0 1-2-2z" /><path className="own" d="M5.6 7.6L12 1.6l6.4 6v6.2H5.6z" /></>,
  mountainside: <><path fill="#8f9ca5" d="M8.5 22L16 5.5L23.5 22z" /><path fill="#e9eef1" d="M8.5 22L16 5.5L15.4 22z" /><path className="own" d="M.8 15.4l5.4-5.2l5.4 5.2V22H.8z" /></>,
  neighbours: <><Places at={[[17, 12]]} /><path className="own" d="M.8 11.4l5.2-5l5.2 5V18H.8z" /></>,
  rows: <><path stroke="currentColor" strokeWidth="1.4" opacity="0.45" d="M1 7.4h22M1 15h22M1 22.6h22" /><Houses at={[[17.5, 3.4], [7, 11], [14, 18.6]]} /></>,
  street: <><path stroke="currentColor" strokeWidth="1.4" opacity="0.45" d="M1 5h22M1 20.4h22" /><Houses at={[[4.2, 12], [12, 12], [19.8, 12]]} /></>,
  hamlets: <><path fill="currentColor" opacity="0.28" d="M7 1.2a5.8 5.8 0 1 0 .01 0M18.6 6.2a5 5 0 1 0 .01 0M8.4 13.4a5.2 5.2 0 1 0 .01 0" /><path className="own" d="M3.4 7L7 3.6L10.6 7v4H3.4zM15.4 11.2l3.2-3l3.2 3v3.6h-6.4zM5.2 18.6l3.2-3l3.2 3v3.6H5.2z" /></>,
  town: <Houses at={[[8, 4.6], [16, 4.6], [4.2, 11.4], [12, 11.4], [19.8, 11.4], [8, 18.2], [16, 18.2]]} />,
  roads: <><Places at={[[5.6, 6.6], [18.4, 17.4]]} /><Houses at={[[13.4, 6.2], [10.8, 15]]} /></>,
  quarters: <><path fill="currentColor" opacity="0.28" d="M1 1h10.2v10.2H1zm11.8 0H23v10.2H12.8zM1 12.8h10.2V23H1z" /><path fill="#ffd36b" d="M12.8 12.8H23V23H12.8z" /><path fill="#1d2623" d="m14.3 20.8l-.6-5l2.3 1.9l1.9-2.9l1.9 2.9l2.3-1.9l-.6 5z" /></>,
  everywhere: <><path fill="currentColor" opacity="0.28" d="M.8.8h10.6v10.6H.8zm11.8 0h10.6v10.6H12.6zM.8 12.6h10.6v10.6H.8zm11.8 0h10.6v10.6H12.6z" /><Houses at={[[6.1, 5.6], [17.9, 5.6], [6.1, 17.4], [17.9, 17.4]]} /></>,
};

export const Sign = ({ of }: { of: Reason }) => (of === 'castles' ? <Picture of="castle" className="goal" /> : <svg aria-hidden="true" className="goal" viewBox="0 0 24 24">{SIGNS[of]}</svg>);
