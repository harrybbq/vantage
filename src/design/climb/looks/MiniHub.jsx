/**
 * The person's own Hub, drawn small in any look (Appearance, a look opened
 * large, the Pro sheet).
 *
 * One flat drawing, not a live page: about eighty shapes, no hooks, no
 * data of its own. Every colour is one of the look's own properties, set
 * on the <svg>, so changing the look or the theme only changes those.
 * What it says comes from lib/design/lookPreview.js, worked out once.
 *
 *   <MiniHub facts={lookPreview(S, today, now)} hex="#7a1a1a" theme="dark-os" />
 *   <MiniHub facts={…} hex={…} second={…} theme="cream-pro" device="desktop" />
 *
 * It scales to whatever box it is given and is hidden from screen readers:
 * the words beside it say which look it is.
 */
import { memo, useId, useMemo } from 'react';
import Icon from '../../../components/Icon';
import Logo from '../../../components/Logo';
import { lookProps } from '../../../lib/design/looks';
import { shortDate, longDate, greeting } from '../../console/shell/nav';
import { initials, hueOf } from '../person/Face';

/** SVG words don't end in dots by themselves. `w` is the room in units, `size` the type size. */
const fit = (s, w, size) => { const n = Math.floor(w / (size * 0.53)); return s.length > n ? `${s.slice(0, Math.max(1, n - 1)).trimEnd()}…` : s; };
const T = ({ x, y, s, c = '--cx-text', w = 400, end = false, d = false, children }) => (
  <text x={x} y={y} fontSize={s} fontWeight={w} fill={`var(${c})`} textAnchor={end ? 'end' : undefined} className={d ? 'cx-mh-d' : undefined}>{children}</text>
);
const Box = ({ x, y, w, h, r = 14, c = '--cx-s1' }) => <rect x={x} y={y} width={w} height={h} rx={r} fill={`var(${c})`} />;
const Ico = ({ x, y, n, size, c = '--cx-mid', sw = 1.75 }) => <g transform={`translate(${x} ${y})`} color={`var(${c})`}><Icon name={n} size={size} strokeWidth={sw} /></g>;
/** A step of the flight: square feet, one round shoulder, as the real ones have. */
const Step = ({ x, y, w, h, c, r = 7 }) => <path d={`M${x} ${y + h}V${y + r}Q${x} ${y} ${x + r} ${y}H${x + w}V${y + h}Z`} fill={`var(${c})`} />;

function Person({ facts, x, y, size, id }) {
  const r = size / 2, p = facts.prestige, s = Math.round(size * 0.46);
  return (
    <g>
      <clipPath id={id}><circle cx={x + r} cy={y + r} r={r} /></clipPath>
      {facts.photo
        ? <image href={facts.photo} x={x} y={y} width={size} height={size} preserveAspectRatio="xMidYMid slice" clipPath={`url(#${id})`} />
        : <><circle cx={x + r} cy={y + r} r={r} fill={hueOf(facts.name)} /><text x={x + r} y={y + r + size * 0.13} fontSize={size * 0.38} fontWeight="600" fill="#FFFFFF" textAnchor="middle">{initials(facts.name)}</text></>}
      {p > 0 && <><rect x={x + size - s + 3} y={y + size - s + 3} width={s} height={s} rx={s * 0.17} fill="var(--cx-gold)" stroke="var(--cx-bg)" strokeWidth="2" /><text x={x + size - s / 2 + 3} y={y + size - s / 2 + 3 + s * 0.27} fontSize={s * 0.76} fontWeight="600" fill="var(--cx-bg)" textAnchor="middle" className="cx-mh-d">{Math.min(99, p)}</text></>}
    </g>
  );
}

/** The week as a flight, on the lead block. The block is dark in both themes, so its colours are the look's dark half. */
function Flight({ facts, x, y, w, sky, big, id }) {
  const top = big ? 92 : 70, step = (w - top) / 6, foot = y + sky, n = facts.left, head = n == null ? 'Your week' : 'to tick today';
  return (
    <g>
      <clipPath id={id}><rect x={x} y={y} width={w} height={sky + (big ? 64 : 56)} rx={big ? 18 : 16} /></clipPath>
      <g clipPath={`url(#${id})`}>
        <rect x={x} y={y} width={w} height={sky + 70} fill="var(--cx-hero)" />
        <rect x={x} y={foot} width={w} height="70" fill="var(--cxd-bg)" opacity=".38" />
        {facts.week.map((day, i) => {
          // the first steps stay under the words beside the figure
          const h = Math.round((sky * (i < 3 && n != null ? Math.min(day.h, big ? 50 : 54) : day.h)) / 100), last = i === 6, left = x + i * step, now = day.state === 'today';
          const col = last ? '--cxd-step' : now ? '--cxd-text' : day.state === 'past' ? '--cxd-climb' : '--cxd-ahead', ink = !last && (now || day.state === 'past') ? '--cxd-on-go' : '--cxd-text';
          const said = day.up > 0 && h >= 44 && !last && (now || day.state === 'past') ? `+${day.up}` : null;
          return (
            <g key={day.label}>
              {last && <Step x={left} y={foot - h} w={top} h={h} c="--cxd-text" r={9} />}
              <Step x={left + (last ? 4 : 0)} y={foot - h + (last ? 9 : 0)} w={(last ? top - 4 : step) - (last ? 0 : 2)} h={h - (last ? 9 : 0)} c={col} />
              {said && <T x={left + 7} y={foot - h + 19} s={13} w={600} c={ink}>{said}</T>}
              <text x={left + (last ? 13 : 7)} y={foot - 9} fontSize="13" fontWeight="500" fill={last ? '#FFFFFF' : `var(${ink})`}>{day.label}</text>
              {last && facts.prize > 0 && <><g transform={`translate(${left + 12} ${foot - h + 22})`} color="#FFFFFF"><Icon name="coin" size={16} strokeWidth={2} /></g><text x={left + 32} y={foot - h + 36} fontSize="18" fontWeight="600" fill="#FFFFFF" className="cx-mh-d">{facts.prize}</text><text x={left + 13} y={foot - h + 55} fontSize="12.5" fontWeight="500" fill="#FFFFFF">full week</text></>}
            </g>
          );
        })}
        {n == null
          ? <T x={x + 16} y={y + 34} s={19} w={600} d c="--cxd-text">{head}</T>
          : <><T x={x + (big ? 22 : 16)} y={y + (big ? 74 : 60)} s={big ? 74 : 60} w={600} d c="--cxd-text">{n}</T>
              <g transform={`translate(${x + (big ? 34 : 27) + String(n).length * (big ? 42 : 34)} ${y + (big ? 40 : 28)})`}><T x={0} y={0} s={big ? 19 : 17} w={600} d c="--cxd-text">{big ? head : 'to tick'}</T><T x={0} y={big ? 24 : 20} s={big ? 15 : 14} c="--cxd-mid">{`${facts.ticks} this week`}</T></g></>}
        {facts.next && (
          <g>
            <T x={x + 16} y={foot + (big ? 27 : 23)} s={12.5} c="--cxd-mid">Next step</T>
            <T x={x + 16} y={foot + (big ? 47 : 43)} s={big ? 17 : 16} w={600} d c="--cxd-text">{fit(facts.next.name, w - (big ? 330 : 190), 16)}</T>
            {facts.next.week && <T x={x + w - (big ? 128 : 100)} y={foot + (big ? 38 : 33)} s={13} c="--cxd-mid" end>{`${facts.next.week.have} of ${facts.next.week.want}`}</T>}
            <rect x={x + w - (big ? 114 : 88)} y={foot + (big ? 10 : 7)} width={big ? 104 : 82} height="42" rx="10" fill="var(--cxd-text)" />
            <g transform={`translate(${x + w - (big ? 98 : 76)} ${foot + (big ? 23 : 20)})`} color="var(--cxd-on-go)"><Icon name="check" size={16} strokeWidth={2.4} /></g>
            <T x={x + w - (big ? 74 : 54)} y={foot + (big ? 37 : 33)} s={16} w={600} c="--cxd-on-go">Tick</T>
          </g>
        )}
      </g>
    </g>
  );
}

const Fact = ({ f, x, y, w, h, wide }) => (
  <g>
    <Box x={x} y={y} w={w} h={h} r={12} />
    <T x={x + (wide ? 18 : 10)} y={y + (wide ? h / 2 + 10 : 29)} s={wide ? 30 : f.n.length > 5 ? 17 : 21} w={600} d>{f.n}</T>
    <T x={wide ? x + 30 + f.n.length * 18 : x + 10} y={wide ? y + h / 2 + 7 : y + 48} s={wide ? 16 : 13} c="--cx-mid">{fit(f.l, wide ? w - 48 - f.n.length * 18 : w - 14, wide ? 16 : 13)}</T>
  </g>
);

/** A tracker still to tick: today's amount on a bar, or the week in small blocks. */
function Row({ r, x, y, w, lit }) {
  const at = x + Math.round(w * 0.55);
  return (
    <g>
      {lit && <Box x={x - 8} y={y} w={w + 16} h={50} r={11} c="--cx-s3" />}
      <T x={x} y={y + 30} s={16} w={500}>{fit(r.name, w * 0.53, 16)}</T>
      {r.amount
        ? <><T x={at} y={y + 23} s={14} w={600}>{fit(`${r.amount.have} of ${r.amount.of}`, w * 0.36, 14)}</T><Box x={at} y={y + 31} w={w * 0.31} h={7} r={3} c="--cx-track" /><Box x={at} y={y + 31} w={Math.max(4, w * 0.31 * r.amount.p)} h={7} r={3} c="--cx-climb" /></>
        : r.week && <><T x={at} y={y + 23} s={14} w={600}>{`${r.week.have} of ${r.week.want}`}</T>{Array.from({ length: Math.min(7, r.week.want) }, (_, i) => <Box key={i} x={at + i * 18} y={y + 31} w={15} h={7} r={2} c={i < r.week.have ? '--cx-climb' : '--cx-track'} />)}</>}
      <rect x={x + w - 27} y={y + 12} width="26" height="26" rx="7" fill="none" stroke="var(--cx-line-strong)" strokeWidth="2" />
    </g>
  );
}
function Rows({ facts, x, y, w }) {
  if (!facts.rows.length) return null;
  return (
    <g>
      <Box x={x} y={y} w={w} h={56 + facts.rows.length * 51 + (facts.done ? 40 : 0)} r={16} />
      <T x={x + 14} y={y + 33} s={17} w={600} d>Also today</T>
      <T x={x + w - 14} y={y + 32} s={13} c="--cx-muted" end>{`${facts.rows.length} more to tick`}</T>
      {facts.rows.map((r, i) => <Row key={i} r={r} x={x + 14} y={y + 49 + i * 51} w={w - 28} lit={i === 0} />)}
      {facts.done > 0 && <><rect x={x + 14} y={y + 60 + facts.rows.length * 51} width="18" height="18" rx="5" fill="var(--cx-good-fill)" /><g transform={`translate(${x + 17} ${y + 63 + facts.rows.length * 51})`} color="#FFFFFF"><Icon name="check" size={12} strokeWidth={3} /></g><T x={x + 40} y={y + 74 + facts.rows.length * 51} s={14}>{`${facts.done} done today`}</T></>}
    </g>
  );
}
const rowsHeight = f => (f.rows.length ? 56 + f.rows.length * 51 + (f.done ? 40 : 0) + 10 : 0);

function Habits({ facts, x, y, w }) {
  if (!facts.habits.length) return null;
  return (
    <g>
      <Box x={x} y={y} w={w} h={54 + facts.habits.length * 46} r={16} />
      <T x={x + 14} y={y + 33} s={17} w={600} d>Habits</T>
      {facts.habits.map((h, i) => (
        <g key={i}>
          <T x={x + 14} y={y + 64 + i * 46} s={15} w={500}>{fit(h.name, w * 0.6, 15)}</T>
          <T x={x + w - 14} y={y + 64 + i * 46} s={14} c="--cx-mid" end>{fit(h.say, w * 0.3, 14)}</T>
          <Box x={x + 14} y={y + 74 + i * 46} w={w - 28} h={7} r={3.5} c="--cx-track" /><Box x={x + 14} y={y + 74 + i * 46} w={(w - 28) * Math.min(1, h.p)} h={7} r={3.5} c="--cx-climb" />
        </g>
      ))}
    </g>
  );
}
function Goals({ facts, x, y, w }) {
  if (!facts.goals) return null;
  const { done, total } = facts.goals, n = 10, on = Math.round((done / total) * n), s = (w - 28) / n;
  return (
    <g>
      <Box x={x} y={y} w={w} h={150} r={16} />
      <T x={x + 14} y={y + 33} s={17} w={600} d>Goals</T>
      <T x={x + w - 14} y={y + 32} s={13} c="--cx-muted" end>{`${done} of ${total} done`}</T>
      {Array.from({ length: n }, (_, i) => { const h = 16 + i * 7; return <Step key={i} x={x + 14 + i * s} y={y + 134 - h} w={s - 2} h={h} r={4} c={i === n - 1 ? '--cx-step' : i < on ? '--cx-climb' : '--cx-track'} />; })}
    </g>
  );
}

const TABS = [['Hub'], ['Track', 'calendar-days'], ['Health', 'activity'], ['Social', 'users']];

function Phone({ facts, now, id }) {
  const cards = 344, r = rowsHeight(facts), chip = facts.coins.length * 8.6;
  return (
    <>
      <Person facts={facts} x={16} y={10} size={32} id={`${id}p`} />
      <T x={60} y={21} s={12.5} c="--cx-mid">{shortDate(now)}</T>
      <T x={60} y={41} s={17} w={600} d>{fit(greeting(now, facts.name), 180, 17)}</T>
      <Box x={334 - chip} y={8} w={40 + chip} h={36} r={10} /><Ico x={344 - chip} y={18} n="coin" size={16} c="--cx-gold" sw={2} /><T x={364} y={32} s={15} w={600} end>{facts.coins}</T>
      <Flight facts={facts} x={16} y={58} w={358} sky={150} id={`${id}f`} />
      {facts.facts.map((f, i) => <Fact key={f.l} f={f} x={16 + i * 91} y={274} w={85} h={60} />)}
      <Rows facts={facts} x={16} y={cards} w={358} />
      <Habits facts={facts} x={16} y={cards + r} w={358} />
      <Goals facts={facts} x={16} y={cards + r + (facts.habits.length ? 64 + facts.habits.length * 46 : 0)} w={358} />
      <rect x="0" y="722" width="390" height="78" fill="var(--cxd-s1)" />
      {TABS.map(([label, icon], i) => {
        const cx = 49 + i * 97.5;
        return <g key={label}>{icon ? <Ico x={cx - 11} y={735} n={icon} size={22} c="--cxd-mid" /> : <g transform={`translate(${cx - 12} 734)`}><Logo tile size={24} /></g>}<text x={cx} y="776" fontSize="12" fontWeight="500" textAnchor="middle" fill={`var(${icon ? '--cxd-mid' : '--cxd-text'})`}>{label}</text></g>;
      })}
    </>
  );
}

function Desktop({ facts, now, id }) {
  const r = rowsHeight(facts), two = facts.rows.length ? 660 : 92;
  return (
    <>
      <rect width="64" height="800" fill="var(--cxd-s1)" />
      <g transform="translate(17 18)"><Logo tile size={30} /></g>
      <Box x={10} y={76} w={44} h={40} r={10} c="--cxd-s3" /><rect x="10" y="76" width="5" height="40" rx="2.5" fill="var(--cxd-step)" />
      {['house', 'calendar-days', 'activity', 'users'].map((n, i) => <Ico key={n} x={23} y={87 + i * 52} n={n} size={18} c={i ? '--cxd-mid' : '--cxd-text'} />)}
      <T x={92} y={39} s={23} w={600} d>Hub</T><T x={148} y={38} s={15} c="--cx-mid">{longDate(now)}</T>
      <Person facts={facts} x={1174} y={13} size={34} id={`${id}p`} />
      <Flight facts={facts} x={92} y={64} w={728} sky={226} big id={`${id}f`} />
      {facts.facts.slice(0, 3).map((f, i) => <Fact key={f.l} f={f} x={832} y={64 + i * 98} w={380} h={92} wide />)}
      <Rows facts={facts} x={92} y={366} w={556} />
      <Habits facts={facts} x={two} y={366} w={552} />
      <Goals facts={facts} x={two} y={366 + (facts.habits.length ? 66 + facts.habits.length * 46 : 0)} w={552} />
      {r > 0 && facts.prize > 0 && <><Box x={92} y={366 + r + 2} w={556} h={150} r={16} /><T x={106} y={366 + r + 35} s={17} w={600} d>Coins</T><Ico x={106} y={366 + r + 58} n="coin" size={26} c="--cx-gold" sw={2} /><T x={142} y={366 + r + 81} s={30} w={600} d>{facts.coins}</T></>}
    </>
  );
}

function MiniHub({ facts, hex, second = null, theme, device = 'phone', className = '' }) {
  const vars = useMemo(() => lookProps(hex, theme, second), [hex, theme, second]);
  const id = useId().replace(/[^a-zA-Z0-9]/g, ''), wide = device === 'desktop', W = wide ? 1240 : 390, now = new Date();
  return (
    <svg className={`cx-mh is-${device} ${className}`} style={vars} viewBox={`0 0 ${W} 800`} aria-hidden="true" focusable="false">
      {/* its own edge: the box it is given may be taller than the drawing */}
      <clipPath id={`${id}w`}><rect width={W} height="800" rx={wide ? 26 : 24} /></clipPath>
      <g clipPath={`url(#${id}w)`}>
        <rect width={W} height="800" fill="var(--cx-bg)" />
        {wide ? <Desktop facts={facts} now={now} id={id} /> : <Phone facts={facts} now={now} id={id} />}
      </g>
    </svg>
  );
}
export default memo(MiniHub);
