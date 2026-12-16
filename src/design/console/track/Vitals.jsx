/**
 * Vitals, console design (mockup "Notices, Food, Vitals, Social": A as
 * the page, C for the findings, B behind Compare; owner's pick
 * 2026-12-08). Until now this tab was classic's VitalsPanel with new
 * colours on it: seven full-width tiles before a chart, 2.7 screens long,
 * every metric a line, and three scatter cards that took a third of a
 * screen each to say "no real link".
 *
 *   read      the score (the device's own where there is one, as before:
 *             lib/vitals/readiness.js) and the day in a sentence
 *   tiles     two to a row. Each reading stands against the person's own
 *             USUAL RANGE (lib/vitals/usual.js: where 8 days in 10 fell
 *             over the 30 before) and says in words where today sits.
 *             Never colour alone.
 *   detail    tap a tile: each day thin, the 7-day average bold, the
 *             usual range shaded. Drag across it to read a day.
 *   compare   the fortnight in strips: one chart a metric, each in the
 *             form its data wants (a score as banded dots, a nightly
 *             total as columns from zero, a level as a line over its
 *             usual range), all on one shared run of days. Tap or drag a
 *             day and every strip reports it. One timeline, never two
 *             scales on one chart.
 *   findings  the same 30 days and the same question as the scatter
 *             cards, as a sentence and two bars. A pair with no pattern
 *             is one quiet line.
 *
 * Motion (the app's rules: short, once, on what changed): the score
 * counts and the ring follows when a reading arrives; a chart's average
 * draws once when it opens or its range changes. Nothing on first paint
 * of the page, and nothing under reduced motion.
 *
 * Reads S.vitalsLog and writes nothing. Entering a reading is still
 * VitalsEntryModal, which owns its own (additive) write.
 */
import { useMemo, useRef, useState } from 'react';
import { Button, Sheet, Segmented } from '../ui';
import TopBarActions from '../shell/TopBarActions';
import Icon from '../../../components/Icon';
import VitalsEntryModal from '../../../components/track/VitalsEntryModal';
import { useCountUp } from '../../../hooks/useCountUp';
import { availableMetrics, fmtMetric, sourceLabel, metricLabel, hasData } from '../../../lib/vitals/metrics';
import { readinessFor, seriesOf, dateRange, ymd } from '../../../lib/vitals/readiness';
import { recoveryProviderOn, recoveryName, whoopBand } from '../../../lib/vitals/recoverySource';
import { usualRange, standingOf, toneOf, standingWords, dayRead, rolling, findings } from '../../../lib/vitals/usual';
import './vitals.css';

const EMPTY = {};
const DOW = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const dateWords = (iso, long = false) => { const d = new Date(`${iso}T12:00:00`); return `${long ? `${DOW[d.getDay()]} ` : ''}${d.getDate()} ${MON[d.getMonth()]}`; };
const unitOf = m => (m.unit ? ` ${m.unit}` : '');
const TONE_INK = { good: 'var(--cx-accent)', bad: 'var(--cx-warn)', '': 'var(--cx-text)' };
/** A score's band, in the theme's own colours (not a device's neon), always with its word. */
const bandInk = b => (b === 'green' || b === 'primed' || b === 'steady' ? 'var(--cx-accent)' : b === 'yellow' || b === 'low' ? 'var(--cx-gold)' : b === 'red' || b === 'spent' ? 'var(--cx-danger)' : 'var(--cx-line-strong)');
/** How a metric is drawn in the strips: its data decides, not the page. */
const FORM = { recovery: 'dot', sleep: 'col', strain: 'col' };
const ZERO_MAX = { sleep: 10, strain: 21 };

/* ── the small chart in a tile: 14 days, the usual range behind, today marked ── */
function Mini({ log, mkey, today, range, tone }) {
  const days = dateRange(14, new Date(`${today}T12:00:00`));
  const pts = seriesOf(log, mkey, 14, new Date(`${today}T12:00:00`));
  if (pts.length < 2) return <span className="cx-vt-mini is-empty" aria-hidden="true" />;
  const vals = pts.map(p => p.v).concat(range ? [range.lo, range.hi] : []);
  const mn = Math.min(...vals), mx = Math.max(...vals), sp = mx - mn || 1;
  const x = d => 4 + (days.indexOf(d) / 13) * 112, y = v => 21 - ((v - mn) / sp) * 18;
  const last = pts[pts.length - 1];
  return (
    <svg className="cx-vt-mini" viewBox="0 0 120 24" aria-hidden="true">
      {range && <rect x="0" y={y(range.hi)} width="120" height={Math.max(2, y(range.lo) - y(range.hi))} rx="2" className="cx-vt-band" />}
      <polyline points={pts.map(p => `${x(p.date).toFixed(1)},${y(p.v).toFixed(1)}`).join(' ')} className="cx-vt-line" />
      {last.date === today && <circle cx={x(last.date)} cy={y(last.v)} r="3.4" fill={TONE_INK[tone]} className="cx-vt-end" />}
    </svg>
  );
}

function Tile({ S, log, m, today, onOpen }) {
  const v = log[today]?.[m.key];
  const has = v != null && Number.isFinite(Number(v));
  const range = usualRange(log, m.key, today);
  const st = has ? standingOf(v, range) : null;
  const tone = toneOf(m, st);
  const words = has ? standingWords(m, v, range) : 'Not logged today';
  return (
    <button type="button" className="cx-vt-tile" onClick={() => onOpen(m.key)} data-testid="cx-vt-tile" data-metric={m.key}
            aria-label={`${metricLabel(m, S)}: ${has ? `${fmtMetric(v, m)}${unitOf(m)}, ${words}` : 'not logged today'}. Open chart`}>
      <span className="cx-vt-tile-h"><span>{metricLabel(m, S)}</span><span>{sourceLabel(m, S)}</span></span>
      <span className="cx-vt-tile-v"><b className="cx-num">{has ? fmtMetric(v, m) : '—'}</b>{m.unit && <small>{m.unit}</small>}</span>
      <Mini log={log} mkey={m.key} today={today} range={range} tone={tone} />
      <span className={`cx-vt-tile-s${tone ? ` is-${tone}` : ''}`}>
        {st === 'low' && <Icon name="arrow-down" size={12} strokeWidth={2.2} />}{st === 'high' && <Icon name="arrow-up" size={12} strokeWidth={2.2} />}{words}
      </span>
    </button>
  );
}

/* ── detail: one metric, big ── */
const niceStep = raw => { const mag = 10 ** Math.floor(Math.log10(raw || 1)); return [1, 2, 2.5, 5, 10].map(k => k * mag).find(s => s >= raw) || raw; };

function Chart({ pts, avg, range, m, days, today, onPick, pick }) {
  const svg = useRef(null);
  const all = dateRange(days, new Date(`${today}T12:00:00`));
  const vals = pts.map(p => p.v).concat(range ? [range.lo, range.hi] : []);
  const mn0 = Math.min(...vals), mx0 = Math.max(...vals), pad = (mx0 - mn0) * 0.1 || 1, y0 = mn0 - pad, y1 = mx0 + pad;
  const X0 = 34, X1 = 312, Y0 = 10, Y1 = 128;
  const x = d => X0 + (all.indexOf(d) / Math.max(1, days - 1)) * (X1 - X0), y = v => Y1 - ((v - y0) / (y1 - y0)) * (Y1 - Y0);
  const step = niceStep((y1 - y0) / 3), ticks = [];
  for (let t = Math.ceil(y0 / step) * step; t <= y1 + 1e-9; t += step) ticks.push(Number(t.toFixed(4)));
  const tf = v => (step < 1 ? v.toFixed(1) : Math.round(v).toLocaleString('en-GB'));
  const at = e => {
    const r = svg.current.getBoundingClientRect(), px = ((e.clientX - r.left) / r.width) * 320;
    let best = 0, gap = Infinity;
    pts.forEach((p, i) => { const g = Math.abs(x(p.date) - px); if (g < gap) { gap = g; best = i; } });
    onPick(best);
  };
  const sel = pick != null ? pts[pick] : null, last = avg[avg.length - 1];
  return (
    <svg ref={svg} className="cx-vt-chart" viewBox="0 0 320 150" role="img" aria-label={`${m.label}, last ${days} days`}
         onPointerDown={at} onPointerMove={e => { if (e.pointerType === 'mouse' || e.buttons) at(e); }} onPointerLeave={() => onPick(null)}>
      {ticks.map(t => <g key={t}><line x1={X0} x2={X1} y1={y(t)} y2={y(t)} className="cx-vt-grid" /><text x={X0 - 6} y={y(t) + 3.5} textAnchor="end" className="cx-vt-tick">{tf(t)}</text></g>)}
      {range && <rect x={X0} y={y(range.hi)} width={X1 - X0} height={Math.max(1, y(range.lo) - y(range.hi))} className="cx-vt-band is-accent" />}
      <polyline points={pts.map(p => `${x(p.date).toFixed(1)},${y(p.v).toFixed(1)}`).join(' ')} className="cx-vt-raw" />
      <polyline key={days} pathLength="1" points={avg.map(p => `${x(p.date).toFixed(1)},${y(p.v).toFixed(1)}`).join(' ')} className="cx-vt-avg" />
      <circle cx={x(last.date)} cy={y(last.v)} r="4" className="cx-vt-avg-end" />
      {sel && <g><line x1={x(sel.date)} x2={x(sel.date)} y1={Y0} y2={Y1} className="cx-vt-cross" /><circle cx={x(sel.date)} cy={y(sel.v)} r="3.6" className="cx-vt-cross-dot" /></g>}
      <text x={X0} y="146" className="cx-vt-tick">{dateWords(all[0])}</text>
      <text x={X1} y="146" textAnchor="end" className="cx-vt-tick">{dateWords(all[all.length - 1])}</text>
    </svg>
  );
}

function Detail({ S, log, m, today, onClose, onEnter }) {
  const [days, setDays] = useState(30);
  const [pick, setPick] = useState(null);
  const pts = useMemo(() => seriesOf(log, m.key, days, new Date(`${today}T12:00:00`)), [log, m.key, days, today]);
  const avg = useMemo(() => rolling(pts, 7), [pts]);
  const range = usualRange(log, m.key, today);
  const shown = pick != null && pts[pick] ? pts[pick] : pts[pts.length - 1] || null;
  const shownRange = shown ? usualRange(log, m.key, shown.date) : null;
  const vals = pts.map(p => p.v);
  return (
    <Sheet title={metricLabel(m, S)} onClose={onClose} testId="cx-vt-detail" width={520}
           footer={m.src === 'vitals' ? <Button variant="primary" block icon="plus" onClick={onEnter}>Enter a reading</Button> : null}>
      <div className="cx-vt-detail">
        <Segmented label="Range" value={days} onChange={v => { setPick(null); setDays(v); }}
                   options={[{ value: 7, label: '7 days' }, { value: 30, label: '30 days' }, { value: 90, label: '90 days' }]} />
        {pts.length < 2 ? (
          <p className="cx-vt-empty">{pts.length ? 'One reading so far. A second one starts the chart.' : `No ${m.label.toLowerCase()} readings in these ${days} days.`}</p>
        ) : (
          <>
            <div className="cx-vt-readout" aria-live="polite">
              <span className="cx-vt-readout-v"><b data-testid="cx-vt-readout">{fmtMetric(shown.v, m)}</b>{m.unit && <small>{m.unit}</small>}</span>
              <span className="cx-vt-readout-d">{dateWords(shown.date, true)}<br />{standingWords(m, shown.v, shownRange)}</span>
            </div>
            <Chart pts={pts} avg={avg} range={range} m={m} days={days} today={today} pick={pick} onPick={setPick} />
            <dl className="cx-vt-kv">
              {range && <div><dt>Your usual range</dt><dd className="cx-num">{fmtMetric(range.lo, m)}–{fmtMetric(range.hi, m)}{unitOf(m)}</dd></div>}
              <div><dt>7-day average</dt><dd className="cx-num">{fmtMetric(avg[avg.length - 1].v, m)}{unitOf(m)}</dd></div>
              <div><dt>Lowest · highest, {days} days</dt><dd className="cx-num">{fmtMetric(Math.min(...vals), m)} · {fmtMetric(Math.max(...vals), m)}</dd></div>
            </dl>
            <p className="cx-vt-note">Thin line: each day. Bold line: the 7-day average. Shaded: your usual range, where 8 days in 10 fell over the 30 before today. Drag across the chart to read a day.</p>
          </>
        )}
      </div>
    </Sheet>
  );
}

/* ── compare: the fortnight in strips ── */
function Strip({ S, log, m, all, sel, today }) {
  const pts = all.map(d => ({ date: d, v: log[d]?.[m.key] })).filter(p => p.v != null && Number.isFinite(Number(p.v))).map(p => ({ date: p.date, v: Number(p.v) }));
  const n = all.length, stepW = 188 / Math.max(1, n - 1), x = d => 6 + all.indexOf(d) * stepW;
  const form = FORM[m.key] || 'line';
  const range = form === 'line' ? usualRange(log, m.key, today) : null;
  const provider = m.key === 'recovery' ? recoveryProviderOn(S, all[sel]) : null;
  let marks = null;
  if (form === 'dot') {
    marks = pts.map(p => <circle key={p.date} cx={x(p.date)} cy={29 - (Math.min(100, p.v) / 100) * 25} r={n > 20 ? 2.2 : 3.2} fill={bandInk(whoopBand(p.v))} />);
  } else if (form === 'col') {
    const w = Math.max(2, Math.min(7, stepW - 2)), top = ZERO_MAX[m.key] || Math.max(...pts.map(p => p.v), 1);
    marks = pts.map(p => { const h = Math.max(1.5, (Math.min(top, p.v) / top) * 27); return <rect key={p.date} x={x(p.date) - w / 2} y={31 - h} width={w} height={h} rx="1.5" className={`cx-vt-col${all[sel] === p.date ? ' is-sel' : ''}`} />; });
  } else if (pts.length) {
    const vals = pts.map(p => p.v).concat(range ? [range.lo, range.hi] : []), mn = Math.min(...vals), mx = Math.max(...vals), sp = mx - mn || 1, y = v => 29 - ((v - mn) / sp) * 25;
    const s = pts.find(p => p.date === all[sel]);
    marks = (
      <>
        {range && <rect x="0" y={y(range.hi)} width="200" height={Math.max(2, y(range.lo) - y(range.hi))} className="cx-vt-band" />}
        {pts.length > 1 && <polyline points={pts.map(p => `${x(p.date).toFixed(1)},${y(p.v).toFixed(1)}`).join(' ')} className="cx-vt-line" />}
        {s && <circle cx={x(s.date)} cy={y(s.v)} r="3.2" className="cx-vt-end" fill="var(--cx-text)" />}
      </>
    );
  }
  const v = log[all[sel]]?.[m.key], has = v != null && Number.isFinite(Number(v));
  const sub = !has ? '' : m.key === 'recovery' ? (whoopBand(v) || '') : (standingOf(v, usualRange(log, m.key, all[sel])) || '');
  return (
    <div className="cx-vt-strip" data-metric={m.key}>
      <span className="cx-vt-strip-n">{m.key === 'recovery' ? recoveryName(provider).replace(/^(WHOOP|Oura) /, '') : m.label}<small>{form === 'dot' ? 'score' : form === 'col' ? 'from zero' : 'vs usual'}</small></span>
      <svg viewBox="0 0 200 34" aria-hidden="true" data-strip>
        <rect x={6 + sel * stepW - Math.max(8, stepW) / 2} y="0" width={Math.max(8, stepW)} height="34" rx="2" className="cx-vt-sel" />
        {marks}
      </svg>
      <span className="cx-vt-strip-v"><b className="cx-num">{has ? fmtMetric(v, m) : '—'}</b><small>{[m.unit, sub].filter(Boolean).join(' ')}</small></span>
    </div>
  );
}

function Compare({ S, log, metrics, today, onClose }) {
  const [span, setSpan] = useState(14);
  const all = useMemo(() => dateRange(span, new Date(`${today}T12:00:00`)), [span, today]);
  const [sel, setSel] = useState(span - 1);
  const box = useRef(null);
  const at = e => {
    const svg = box.current?.querySelector('[data-strip]'); if (!svg) return;
    const r = svg.getBoundingClientRect(), px = ((e.clientX - r.left) / r.width) * 200;
    setSel(Math.round(Math.max(0, Math.min(1, (px - 6) / 188)) * (all.length - 1)));
  };
  const safe = Math.min(sel, all.length - 1);
  return (
    <Sheet title="Compare" eyebrow="One timeline, a strip a metric" onClose={onClose} testId="cx-vt-compare" width={560}>
      <div className="cx-vt-compare">
        <div className="cx-vt-compare-h">
          <b data-testid="cx-vt-compare-day">{dateWords(all[safe], true)}</b>
          <Segmented label="Span" value={span} onChange={v => { setSpan(v); setSel(v - 1); }} options={[{ value: 14, label: '14D' }, { value: 30, label: '30D' }]} />
        </div>
        <div ref={box} className="cx-vt-strips" onPointerDown={at} onPointerMove={e => { if (e.pointerType === 'mouse' || e.buttons) at(e); }} data-testid="cx-vt-strips">
          {metrics.map(m => <Strip key={m.key} S={S} log={log} m={m} all={all} sel={safe} today={today} />)}
          <div className="cx-vt-strip is-axis" aria-hidden="true"><span /><span className="cx-vt-axis"><span>{dateWords(all[0])}</span><span>{dateWords(all[all.length - 1])}</span></span><span /></div>
        </div>
        <p className="cx-vt-note">Drag or tap across the strips to read a day. Each strip has its own scale; they share only the days.</p>
      </div>
    </Sheet>
  );
}

/* ── the page ── */
export default function Vitals({ S, update }) {
  const today = ymd();
  const log = S?.vitalsLog || EMPTY;
  const provider = recoveryProviderOn(S, today);
  const ready = useMemo(() => readinessFor(log, today, 30, { provider }), [log, today, provider]);
  const all = useMemo(() => availableMetrics(S), [S]);
  const tiles = all.filter(m => m.key !== 'recovery');
  const stripMetrics = useMemo(() => ['recovery', 'sleep', 'hrv', 'rhr', 'strain', 'weight'].map(k => all.find(m => m.key === k)).filter(m => m && hasData(S, m.key)), [all, S]);
  const found = useMemo(() => findings(log, today), [log, today]);
  const [open, setOpen] = useState(null);
  const [compare, setCompare] = useState(false);
  const [entry, setEntry] = useState(false);
  const shownScore = useCountUp(ready.score == null ? 0 : ready.score, { ms: 900 });
  const read = dayRead(log, today);
  const C = 2 * Math.PI * 30;
  const patterns = found.filter(f => f.kind === 'clear' || f.kind === 'slight'), quiet = found.filter(f => f.kind === 'none' || f.kind === 'wait');
  const openMetric = open ? all.find(m => m.key === open) : null;

  return (
    <div className="cx-vt" data-testid="cx-vt">
      <TopBarActions placement="end">
        <Button variant="primary" icon="plus" iconOnly label="Enter a reading" onClick={() => setEntry(true)} data-testid="cx-vt-enter" />
      </TopBarActions>

      <section className="cx-vt-card cx-vt-read" aria-label="Today">
        <svg className="cx-vt-ring" viewBox="0 0 74 74" role="img" aria-label={ready.score == null ? 'No score yet' : `${Math.round(ready.score)}, ${ready.state}`}>
          <circle cx="37" cy="37" r="30" className="cx-vt-ring-track" />
          {ready.score != null && <circle cx="37" cy="37" r="30" className="cx-vt-ring-arc" stroke={bandInk(ready.state)} strokeDasharray={C} strokeDashoffset={C * (1 - Math.max(0, Math.min(100, ready.score)) / 100)} transform="rotate(-90 37 37)" />}
          <text x="37" y="39" textAnchor="middle" className="cx-vt-ring-n" data-testid="cx-vt-score">{ready.score == null ? '—' : Math.round(shownScore)}</text>
          <text x="37" y="52" textAnchor="middle" className="cx-vt-ring-s">{ready.score == null ? '' : ready.state}</text>
        </svg>
        <div className="cx-vt-read-t">
          <span className="cx-vt-eyebrow">{ready.source === 'device' ? recoveryName(provider) : 'Readiness'}</span>
          <p className="cx-vt-read-line">{read || ready.note}</p>
          {read && ready.source !== 'device' && <p className="cx-vt-read-note">{ready.note}</p>}
        </div>
      </section>

      <div className="cx-vt-tiles">
        {tiles.map(m => <Tile key={m.key} S={S} log={log} m={m} today={today} onOpen={setOpen} />)}
      </div>

      {stripMetrics.length > 1 && (
        <Button block onClick={() => setCompare(true)} data-testid="cx-vt-compare-open">Compare the fortnight</Button>
      )}

      {found.length > 0 && (
        <section className="cx-vt-find" aria-label="What your last 30 days show" data-testid="cx-vt-find">
          <h2 className="cx-vt-h">What your last 30 days show</h2>
          {patterns.map(f => { const mx = Math.max(f.a.mean, f.b.mean) || 1; return (
            <article key={f.id} className="cx-vt-card cx-vt-finding" data-finding={f.id}>
              <span className="cx-vt-tag is-on">{f.kind === 'clear' ? 'Clear pattern' : 'Slight pattern'}</span>
              <h3>{f.title}</h3>
              <p>{f.text}</p>
              <div className="cx-vt-cmp">
                <span>{f.a.label}</span><span className="cx-vt-cmp-t"><i className="is-a" style={{ width: `${(f.a.mean / mx) * 100}%` }} /></span><b className="cx-num">{f.a.shown}</b>
                <span>{f.b.label}</span><span className="cx-vt-cmp-t"><i style={{ width: `${(f.b.mean / mx) * 100}%` }} /></span><b className="cx-num">{f.b.shown}</b>
              </div>
              <small>{f.a.n} days against {f.b.n} · a tendency, not proof</small>
            </article>
          ); })}
          {quiet.length > 0 && (
            <article className="cx-vt-card cx-vt-quiet">
              <span className="cx-vt-tag">No pattern yet</span>
              <ul>{quiet.map(f => <li key={f.id}><span>{f.none}</span><small>{f.kind === 'wait' ? `${f.n} of the ${f.need} days needed` : 'looked, nothing to report'}</small></li>)}</ul>
            </article>
          )}
        </section>
      )}

      {openMetric && <Detail S={S} log={log} m={openMetric} today={today} onClose={() => setOpen(null)} onEnter={() => { setOpen(null); setEntry(true); }} />}
      {compare && <Compare S={S} log={log} metrics={stripMetrics} today={today} onClose={() => setCompare(false)} />}
      {entry && <VitalsEntryModal S={S} update={update} onClose={() => setEntry(false)} />}
    </div>
  );
}
