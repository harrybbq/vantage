/**
 * Vitals against your own usual (mockup "Notices, Food, Vitals, Social",
 * Vitals A with C, owner's pick 2026-12-08).
 *
 * A reading on its own says little: sleep 7.1 h is a good night for one
 * person and a short one for another. The page therefore shows every
 * reading against the person's own USUAL RANGE: the band their readings
 * fell in on 8 days of 10 over the 30 days before (the 10th to the 90th
 * of what they logged, the same reach readiness.js scores against).
 *
 *   usualRange     that band for a metric on a date, or null while there
 *                  are fewer than MIN_DAYS readings to make one
 *   standingOf     'low' | 'usual' | 'high' for a reading against it
 *   toneOf         whether that standing is good or bad for THIS metric
 *                  (more sleep is good, a higher resting heart rate is
 *                  not; weight, strain and burn have no good direction)
 *   standingWords  "0.4 h under usual" · "Usual 6.3–8.3"
 *   dayRead        the day in a sentence, from what was logged
 *   rolling        a trailing average, by date
 *   findings       "after longer nights your HRV averaged 67 ms; after
 *                  shorter ones, 57": two averages a person can read,
 *                  in place of a scatter and a correlation number
 *
 * Pure: no React, no DOM, no clock of its own.
 */
import { seriesOf, ymd } from './readiness.js';
import { VITAL_METRICS, fmtMetric } from './metrics.js';

export const USUAL_DAYS = 30;
export const MIN_DAYS = 7;
const DAY = 86_400_000;
const noon = date => new Date(`${date}T12:00:00`);
const dayBefore = date => ymd(new Date(noon(date).getTime() - DAY));
const mean = a => a.reduce((s, v) => s + v, 0) / (a.length || 1);

/** { lo, hi, n } from the `days` days BEFORE `date` (today is what is being judged, so it is left out). */
export function usualRange(vitalsLog, key, date = ymd(), days = USUAL_DAYS, min = MIN_DAYS) {
  const vals = seriesOf(vitalsLog, key, days, noon(dayBefore(date))).map(p => p.v).sort((a, b) => a - b);
  if (vals.length < min) return null;
  const at = q => vals[Math.min(vals.length - 1, Math.max(0, Math.round(q * (vals.length - 1))))];
  return { lo: at(0.1), hi: at(0.9), n: vals.length };
}

export function standingOf(v, range) {
  if (v == null || !Number.isFinite(Number(v)) || !range) return null;
  return Number(v) < range.lo ? 'low' : Number(v) > range.hi ? 'high' : 'usual';
}

/** 'good' | 'bad' | '' — only a metric with a good direction can be either. */
export function toneOf(metric, standing) {
  if (!metric || metric.goodHigh == null || !standing || standing === 'usual') return '';
  return (standing === 'high') === !!metric.goodHigh ? 'good' : 'bad';
}

const unitOf = m => (m && m.unit ? ` ${m.unit}` : '');

export function standingWords(metric, v, range) {
  const st = standingOf(v, range);
  if (!st) return range ? '' : 'No usual range yet';
  if (st === 'usual') return `Usual ${fmtMetric(range.lo, metric)}–${fmtMetric(range.hi, metric)}`;
  const gap = st === 'low' ? range.lo - Number(v) : Number(v) - range.hi;
  return `${fmtMetric(gap, metric)}${unitOf(metric)} ${st === 'low' ? 'under' : 'over'} usual`;
}

const READ = ['sleep', 'hrv', 'rhr'];
const READ_NAME = { sleep: 'Sleep', hrv: 'HRV', rhr: 'Rest HR' };

/** "Sleep 5.9 h, low for you. HRV 49 ms, low for you. Rest HR 62 bpm, high for you." ('' with nothing logged) */
export function dayRead(vitalsLog, date = ymd()) {
  const today = (vitalsLog || {})[date] || {};
  const out = [];
  for (const key of READ) {
    const m = VITAL_METRICS.find(x => x.key === key), v = today[key];
    if (v == null || !Number.isFinite(Number(v))) continue;
    const st = standingOf(v, usualRange(vitalsLog, key, date));
    out.push(`${READ_NAME[key]} ${fmtMetric(v, m)}${unitOf(m)}${st ? (st === 'usual' ? ', usual' : `, ${st} for you`) : ''}.`);
  }
  return out.join(' ');
}

/** points [{ date, v }] → the same dates with the average of that day and the `n − 1` before it that have a reading. */
export function rolling(points, n = 7) {
  return (points || []).map((p, i) => {
    const w = points.slice(Math.max(0, i - n + 1), i + 1).map(x => x.v);
    return { date: p.date, v: mean(w) };
  });
}

/* ── findings ─────────────────────────────────────────────────────────── */

export const FINDING_MIN_DAYS = 8;      // readiness.js correlate's own floor
const FINDING_MIN_SIDE = 3;
const sd = a => { const m = mean(a); return Math.sqrt(mean(a.map(v => (v - m) ** 2))); };
const half = v => Math.round(v * 2) / 2;

const PAIRS = [
  { id: 'sleep-hrv', split: 'sleep', outcome: 'hrv', lag: 0, none: 'Sleep and HRV',
    title: up => (up ? 'Longer nights, higher HRV' : 'Longer nights, lower HRV'),
    text: (a, b) => `After nights of ${a.cut} hours or more your HRV averaged ${a.v}. After shorter nights, ${b.v}.` },
  { id: 'sleep-rhr', split: 'sleep', outcome: 'rhr', lag: 0, none: 'Sleep and resting heart rate',
    title: up => (up ? 'Longer nights, higher resting heart rate' : 'Longer nights, lower resting heart rate'),
    text: (a, b) => `After nights of ${a.cut} hours or more your resting heart rate averaged ${a.v}. After shorter nights, ${b.v}.` },
  { id: 'strain-sleep', split: 'strain', outcome: 'sleep', lag: 1, none: 'Strain and that night’s sleep',
    title: up => (up ? 'Harder days, longer nights' : 'Harder days, shorter nights'),
    text: (a, b) => `After your harder days you slept ${a.v} on average. After easier days, ${b.v}.` },
];

/**
 * → [{ id, kind, none, n, need, title, text, unit, a: { label, mean, shown, n }, b: {…} }]
 * kind: 'clear' | 'slight' (a pattern worth a card) · 'none' (looked,
 * nothing to report) · 'wait' (not enough days: n of `need`).
 * A pair nobody has readings for at all is left out.
 *
 * The split is at the person's own middle (a night against THEIR median
 * night, to the half hour; a day against their median strain), and the
 * outcome is the next morning's reading. It says "tends to", never
 * "causes": two averages are a description.
 */
export function findings(vitalsLog, date = ymd(), days = USUAL_DAYS) {
  const log = vitalsLog || {};
  const end = noon(date);
  const out = [];
  for (const p of PAIRS) {
    const m = VITAL_METRICS.find(x => x.key === p.outcome);
    const rows = [];
    for (const { date: d, v } of seriesOf(log, p.outcome, days, end)) {
      const src = p.lag ? ymd(new Date(noon(d).getTime() - p.lag * DAY)) : d;
      const s = log[src]?.[p.split];
      if (s == null || !Number.isFinite(Number(s))) continue;
      rows.push([Number(s), v]);
    }
    if (!rows.length) continue;
    if (rows.length < FINDING_MIN_DAYS) { out.push({ id: p.id, kind: 'wait', none: p.none, n: rows.length, need: FINDING_MIN_DAYS }); continue; }
    const sorted = rows.map(r => r[0]).sort((x, y) => x - y);
    const median = sorted[Math.floor(sorted.length / 2)];
    const cut = p.split === 'sleep' ? half(median) : median;
    const hi = rows.filter(r => r[0] >= cut).map(r => r[1]), lo = rows.filter(r => r[0] < cut).map(r => r[1]);
    if (hi.length < FINDING_MIN_SIDE || lo.length < FINDING_MIN_SIDE) { out.push({ id: p.id, kind: 'none', none: p.none, n: rows.length, need: FINDING_MIN_DAYS }); continue; }
    const ma = mean(hi), mb = mean(lo), spread = sd(rows.map(r => r[1]));
    const d = spread > 0 ? Math.abs(ma - mb) / spread : 0;
    const kind = d >= 0.7 ? 'clear' : d >= 0.35 ? 'slight' : 'none';
    const show = v => `${fmtMetric(v, m)}${unitOf(m)}`;
    const cutText = String(cut).replace(/\.0$/, '');
    const A = { label: p.split === 'sleep' ? `${cutText} h or more` : 'Harder days', mean: ma, shown: show(ma), n: hi.length };
    const B = { label: p.split === 'sleep' ? `Under ${cutText} h` : 'Easier days', mean: mb, shown: show(mb), n: lo.length };
    out.push({
      id: p.id, kind, none: p.none, n: rows.length, need: FINDING_MIN_DAYS, unit: m.unit,
      title: p.title(ma > mb), text: p.text({ v: show(ma), cut: cutText }, { v: show(mb) }),
      a: A, b: B,
    });
  }
  return out;
}
