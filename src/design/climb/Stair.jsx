/**
 * The stair: how anything that ADDS UP is drawn.
 *
 * A row of the logo's own blocks, each a little higher than the last.
 * Blocks climbed are the look's climb colour, blocks ahead are the
 * panel's, and the last one is the target, in the look's second colour.
 * Calories, weight and anything where up is not good never use it.
 *
 *   <Stair total={4} done={2} />       2 of 4 this week
 *   <Stair total={10} done={4.4} />    a part-climbed step fills from its foot
 */
const BLOCKS_MAX = 10;

export default function Stair({ total, done, w = 9, h = 8, rise = 2.5, gap = 1.5, block = false, className = '', target = true, label }) {
  const real = Math.max(1, Number(total) || 1);
  const n = Math.min(BLOCKS_MAX, Math.round(real));
  const at = Math.max(0, Math.min(n, ((Number(done) || 0) / real) * n));
  const W = n * w + (n - 1) * gap, H = h + (n - 1) * rise;
  const r = Math.min(w, h) * 0.2;
  return (
    <svg className={`cx-stair ${className}`} width={block ? '100%' : W} height={H} viewBox={`0 0 ${W} ${H}`} role={label ? 'img' : undefined} aria-label={label} aria-hidden={label ? undefined : 'true'} >
      {Array.from({ length: n }, (_, i) => {
        const x = i * (w + gap), y = H - h - i * rise;
        const top = target && i === n - 1;
        const part = Math.max(0, Math.min(1, at - i));
        return (
          <g key={i}>
            <rect x={x} y={y} width={w} height={h} rx={r} fill={top ? 'var(--cx-step)' : part >= 1 ? 'var(--cx-climb)' : 'var(--cx-track)'} />
            {!top && part > 0 && part < 1 && <rect x={x} y={y} width={w * part} height={h} rx={r} fill="var(--cx-climb)" />}
            {top && <rect x={x + 0.6} y={y + 0.6} width={w - 1.2} height={h - 1.2} rx={r} fill="none" stroke="var(--cx-tread)" strokeWidth="1.2" />}
          </g>
        );
      })}
    </svg>
  );
}

/** The same stair at the full width of a row, for a page's own figure: blocks stretch, steps stay 4 px. */
export function StairRow({ total = 8, done = 0, rise = 4 }) {
  return (
    <span className="cx-stairrow" aria-hidden="true">
      {Array.from({ length: total }, (_, i) => {
        const top = i === total - 1, part = Math.max(0, Math.min(1, done - i));
        return <i key={i} className={top ? 'is-top' : ''} style={{ marginBottom: i * rise, '--p': `${part * 100}%` }} />;
      })}
    </span>
  );
}

/**
 * Small progress (c4). Everything that is not the page's flight is a STRIP:
 * the same steps laid flat, one equal block for each thing to do, in the
 * same three colours. Done is the climb colour, today is the light block,
 * the rest waits. A day that is counted in glasses or steps fills today's
 * block as it goes, so one bar holds the day and the week on one scale.
 *
 *   <Strip n={6} done={4} now />        4 of 6, the last of them today
 *   <Strip n={5} done={2} part={0.7} /> 2 of 5, and most of the way to today's
 *   <Strip p={0.4} />                   part of the way to the next thing
 */
export function Strip({ n = 0, done = 0, p = 0, now = false, part = 0, open = 0 }) {
  if (n > 0 && n <= 14) {
    const at = Math.min(n, Math.max(0, Math.round(done)));
    return (
      <span className="cx-strip" aria-hidden="true">
        {Array.from({ length: n }, (_, i) => (
          <i key={i} className={i < at ? (now && i === at - 1 ? 'is-on is-now' : 'is-on') : i < at + open ? 'is-now' : ''}>
            {i === at && !open && part > 0 && <u style={{ width: `${Math.max(12, Math.min(1, part) * 100).toFixed(1)}%` }} />}
          </i>
        ))}
      </span>
    );
  }
  const w = Math.max(0, Math.min(1, Number(p) || 0));
  return <span className="cx-strip" aria-hidden="true"><i className="is-run"><u style={{ width: `${(w * 100).toFixed(1)}%` }} /></i></span>;
}

/** The week, as many small blocks as it asks for (c6). One colour, never stretched, so it is not mistaken for today's bar. */
export function Pips({ n, done }) {
  return <span className="cx-pips" aria-hidden="true">{Array.from({ length: Math.min(7, n) }, (_, i) => <i key={i} className={i < done ? 'is-on' : ''} />)}</span>;
}

/**
 * A flight drawn small, beside the number it belongs to: the rating on its
 * tile, a path beside its name. One ramp: climbed is the strongest, the step
 * open to you is halfway, what waits is quiet. Nothing unfinished is ever
 * drawn as loudly as what is done.
 */
export function MiniFlight({ states, capped = false }) {
  const n = states.length;
  return (
    <span className="cx-mf" aria-hidden="true" style={{ '--n': n }}>
      {states.map((s, i) => <i key={i} className={`${s === 'on' ? 'is-on' : s === 'now' ? 'is-now' : s === 'me' ? 'is-me' : ''}${capped && i === n - 1 && s !== 'on' ? ' is-cap' : ''}`} style={{ height: `${18 + 82 * (i / Math.max(1, n - 1)) ** 1.35}%` }} />)}
    </span>
  );
}

/** A path's own flight, small: what is done, what is open now, what waits, and the top. */
export function PathFlight({ states }) {
  const n = k => states.filter(x => x === k).length;
  return <MiniFlight states={[...Array(n('completed')).fill('on'), ...Array(n('active')).fill('now'), ...Array(n('locked')).fill('ahead')]} capped />;
}
