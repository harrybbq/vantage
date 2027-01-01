/**
 * What each pick turns on, drawn with the shapes its own page uses: a
 * week of ticks, the runner's lane, a path of goals, a league, a trip on
 * the calendar. Decoration only.
 */
import { joints, poseFor, strideFor } from '../../../components/habits/runnerFigure';

const V = { up: 'var(--cxd-climb)', now: 'var(--cxd-text)', on: 'var(--cxd-on-go)', wait: 'var(--cxd-ahead)', top: 'var(--cxd-step)', lid: 'var(--cxd-text)', good: 'var(--cxd-good-fill)' };
const FACES = ['#E9A27C', V.now, '#A9B8F0'];

const Step = ({ x, y, w, fill }) => <path d={`M${x} 64V${y + 3}q0-3 3-3h${w - 3}V64Z`} fill={fill} />;
const Top = ({ x, y, w }) => <><Step x={x} y={y} w={w} fill={V.lid} /><path d={`M${x + 1.6} 64V${y + 4.6}h${w - 1.6}V64Z`} fill={V.top} /></>;
const Tick = ({ x, y }) => <path d={`M${x} ${y}l2 2.1 4-4.4`} fill="none" stroke={V.on} strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />;
const Friend = ({ x, y, fill }) => (
  <>
    <rect x={x - 7.5} y={y - 15} width="15" height="15" rx="4" fill={fill} />
    <rect x={x - 7.5} y={y - 5} width="15" height="5" fill={fill} />
    <circle cx={x} cy={y - 8.6} r="2.9" fill={V.on} />
    <path d={`M${x - 5} ${y}c0-6.4 10-6.4 10 0Z`} fill={V.on} />
  </>
);

/** The Habits page's own runner, mid-stride. */
function Runner({ x, y, k = 1 }) {
  const J = joints(poseFor({ mode: 'run', p: 0.12, t: 0, gait: 1, stride: strideFor(1) }));
  const line = (w, o, ...v) => (
    <polyline points={v.map(q => `${(x + q.x * k).toFixed(1)},${(y - Math.max(0, q.y) * k).toFixed(1)}`).join(' ')}
              fill="none" stroke={V.now} strokeWidth={w * k} strokeOpacity={o} strokeLinecap="round" strokeLinejoin="round" />
  );
  const limb = (i, o) => <>{line(2.4, o, J.legs[i].h, J.legs[i].k, J.legs[i].an, J.legs[i].toe)}{line(1.9, o, J.arms[i].s, J.arms[i].e, J.arms[i].hand)}</>;
  return (
    <>
      {limb(1, 0.68)}
      {line(2.8, 1, J.neck, J.hip)}{line(2.1, 1, J.head, J.neck)}
      <circle cx={x + J.head.x * k} cy={y - J.head.y * k} r={3.4 * k} fill={V.now} />
      {limb(0, 1)}
    </>
  );
}

const Week = () => (
  <g transform="translate(0 -3)">
    {[[3, 13, true], [2, 29, false], [4, 45, true]].map(([n, y, done]) => (
      <g key={y}>
        <rect x="7" y={y - 4.5} width="78" height="13" rx="3.6" fill={V.wait} opacity=".55" />
        {[0, 1, 2, 3, 4].map(i => <rect key={i} x={11 + i * 11} y={y - 1} width="9.6" height="6" rx="1.6" fill={i < n - 1 ? V.up : i === n - 1 ? V.now : V.wait} />)}
        <rect x="73" y={y - 2.6} width="9.2" height="9.2" rx="2.6" fill={done ? V.good : 'none'} stroke={done ? 'none' : V.up} strokeWidth="1.4" />
        {done && <path d={`M75.4 ${y + 2.1}l1.6 1.6 3-3.2`} fill="none" stroke="#fff" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />}
      </g>
    ))}
  </g>
);

const Lane = () => (
  <>
    <path d="M0 64V49h14v-6h16v4h14v-9h18v6h14v7h16v13Z" fill={V.wait} opacity=".75" />
    <rect x="0" y="57" width="92" height="7" fill={V.wait} />
    <Runner x={36} y={57} k={1.12} />
    <Top x={75} y={27} w={17} />
  </>
);

const Path = () => (
  <>
    <Step x={4} y={47} w={20} fill={V.up} /><Step x={25} y={37} w={20} fill={V.up} /><Step x={46} y={26} w={20} fill={V.now} />
    <Top x={67} y={11} w={25} />
    <Tick x={10} y={55} /><Tick x={31} y={45} />
  </>
);

const League = () => (
  <>
    <Step x={6} y={50} w={26} fill={V.up} /><Step x={33} y={38} w={26} fill={V.now} /><Step x={60} y={44} w={26} fill={V.up} />
    <Friend x={19} y={50} fill={FACES[0]} /><Friend x={46} y={38} fill={FACES[1]} /><Friend x={73} y={44} fill={FACES[2]} />
  </>
);

const PLANE = 'M17.8 19.2 16 11l3.5-3.5C21 6 21.5 4 21 3c-1-.5-3 0-4.5 1.5L13 8 4.8 6.2c-.5-.1-.9.1-1.1.5l-.3.5c-.2.5-.1 1 .3 1.3L9 12l-2 3H4l-1 1 3 2 2 3 1-1v-3l3-2 3.5 5.3c.3.4.8.5 1.3.3l.5-.2c.4-.3.6-.7.5-1.2z';
const Trip = () => (
  <g transform="translate(0 -6)">
    {[0, 1, 2].flatMap(r => [0, 1, 2, 3, 4, 5].map(c => (r === 1 && c > 1 && c < 5 ? null
      : <rect key={`${r}${c}`} x={7 + c * 13.2} y={13 + r * 14.4} width="11.6" height="12.6" rx="2.4" fill={V.wait} />)))}
    <rect x="33.4" y="27.4" width="38" height="12.6" rx="2.4" fill={V.top} stroke={V.lid} strokeWidth="1.6" />
    <path transform="translate(46.6 28) scale(.48)" d={PLANE} fill="#fff" stroke="#fff" strokeWidth="1.4" strokeLinejoin="round" />
  </g>
);

const PICS = { fitness: Week, habits: Lane, goals: Path, friends: League, trips: Trip };

export default function PickPic({ id }) {
  const Pic = PICS[id];
  return <svg className="cf-pic" viewBox="0 -20 92 84" preserveAspectRatio="xMidYMax slice" aria-hidden="true">{Pic && <Pic />}</svg>;
}
