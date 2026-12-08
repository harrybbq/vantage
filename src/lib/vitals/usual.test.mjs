/**
 * Vitals against your usual: the range, the words, the day's read, the
 * findings. Run: npm run check:vitals
 */
import assert from 'node:assert/strict';
import { usualRange, standingOf, toneOf, standingWords, dayRead, rolling, findings, MIN_DAYS, FINDING_MIN_DAYS } from './usual.js';
import { VITAL_METRICS } from './metrics.js';
import { ymd } from './readiness.js';

let n = 0;
const t = (name, fn) => { try { fn(); n++; } catch (e) { console.error(`✗ ${name}`); throw e; } };
const M = Object.fromEntries(VITAL_METRICS.map(m => [m.key, m]));
const TODAY = '2026-12-08';
const day = ago => ymd(new Date(new Date(`${TODAY}T12:00:00`).getTime() - ago * 86400000));
/** A log from a function of "days ago" → that day's readings. */
const logOf = (days, fn) => Object.fromEntries([...Array(days)].map((_, i) => [day(i), fn(i)]).filter(([, v]) => v));

t('the usual range is where 8 days in 10 fell, over the 30 days before today', () => {
  // thirty nights 6.0 … 8.9, and a today that must not count toward its own range
  const log = logOf(31, i => ({ sleep: i === 0 ? 3 : 6 + (i - 1) * 0.1 }));
  const r = usualRange(log, 'sleep', TODAY);
  assert.equal(r.n, 30);
  assert.ok(Math.abs(r.lo - 6.3) < 1e-9 && Math.abs(r.hi - 8.6) < 1e-9, `${r.lo}–${r.hi}`);
  assert.equal(standingOf(3, r), 'low');
  assert.equal(standingOf(6.3, r), 'usual', 'the edges are inside');
  assert.equal(standingOf(8.6, r), 'usual');
  assert.equal(standingOf(9, r), 'high');
  assert.equal(standingOf(null, r), null);
  assert.equal(standingOf(7, null), null);
  // too few readings: no range, and the page says so instead of inventing one
  assert.equal(usualRange(logOf(MIN_DAYS, i => ({ sleep: 7 })), 'sleep', TODAY), null, 'today plus six before is six');
  assert.ok(usualRange(logOf(MIN_DAYS + 1, i => ({ sleep: 7 })), 'sleep', TODAY));
  assert.equal(usualRange({}, 'sleep', TODAY), null);
  assert.equal(usualRange(null, 'sleep', TODAY), null);
});

t('good and bad depend on the metric; weight and strain have neither', () => {
  assert.equal(toneOf(M.sleep, 'low'), 'bad');
  assert.equal(toneOf(M.sleep, 'high'), 'good');
  assert.equal(toneOf(M.rhr, 'high'), 'bad', 'a higher resting heart rate is not the good direction');
  assert.equal(toneOf(M.rhr, 'low'), 'good');
  assert.equal(toneOf(M.hrv, 'usual'), '');
  assert.equal(toneOf(M.weight, 'high'), '');
  assert.equal(toneOf(M.strain, 'low'), '');
  assert.equal(toneOf(M.sleep, null), '');
});

t('the words beside a reading', () => {
  const r = { lo: 6.3, hi: 8.3, n: 30 };
  assert.equal(standingWords(M.sleep, 5.9, r), '0.4 h under usual');
  assert.equal(standingWords(M.sleep, 9, r), '0.7 h over usual');
  assert.equal(standingWords(M.sleep, 7, r), 'Usual 6.3–8.3');
  assert.equal(standingWords(M.rhr, 62, { lo: 52, hi: 58, n: 30 }), '4 bpm over usual');
  assert.equal(standingWords(M.strain, 9.8, { lo: 6.7, hi: 14.8, n: 30 }), 'Usual 6.7–14.8');
  assert.equal(standingWords(M.burnKcal, 2860, { lo: 2609, hi: 3071, n: 30 }), 'Usual 2,609–3,071');
  assert.equal(standingWords(M.sleep, 7, null), 'No usual range yet');
  assert.equal(standingWords(M.sleep, null, r), '');
});

t('the day in a sentence, from what was logged', () => {
  const log = logOf(31, i => (i === 0 ? { sleep: 5.9, hrv: 49, rhr: 62, weight: 81.7 } : { sleep: 6.5 + (i % 5) * 0.4, hrv: 56 + (i % 7) * 2, rhr: 53 + (i % 4) }));
  assert.equal(dayRead(log, TODAY), 'Sleep 5.9 h, low for you. HRV 49 ms, low for you. Rest HR 62 bpm, high for you.');
  assert.equal(dayRead({ [TODAY]: { sleep: 7.2 } }, TODAY), 'Sleep 7.2 h.', 'no usual range yet: the reading alone');
  assert.equal(dayRead({ [TODAY]: { weight: 82 } }, TODAY), '', 'weight has no place in a recovery read');
  assert.equal(dayRead({}, TODAY), '');
  assert.equal(dayRead(null, TODAY), '');
});

t('a trailing average keeps every date', () => {
  const pts = [1, 2, 3, 4, 5, 6, 7, 8, 9].map((v, i) => ({ date: day(8 - i), v }));
  const r = rolling(pts, 7);
  assert.equal(r.length, 9);
  assert.equal(r[0].v, 1);
  assert.equal(r[6].v, 4, '1…7');
  assert.equal(r[8].v, 6, '3…9');
  assert.equal(r[8].date, TODAY);
  assert.deepEqual(rolling([], 7), []);
  assert.deepEqual(rolling(null), []);
});

t('findings: two averages you can read, and silence when there is no pattern', () => {
  // long nights (8 h) on even days, short (6 h) on odd; HRV follows sleep, strain follows nothing
  const log = logOf(30, i => { const long = i % 2 === 0; return { sleep: long ? 8 : 6, hrv: long ? 68 + (i % 3) : 56 + (i % 3), rhr: long ? 53 : 57, strain: 8 + (i % 5) }; });
  const f = findings(log, TODAY);
  assert.deepEqual(f.map(x => x.id), ['sleep-hrv', 'sleep-rhr', 'strain-sleep']);
  const hrv = f[0];
  assert.equal(hrv.kind, 'clear');
  assert.equal(hrv.title, 'Longer nights, higher HRV');
  assert.equal(hrv.a.label, '8 h or more');
  assert.equal(hrv.b.label, 'Under 8 h');
  assert.equal(hrv.a.n + hrv.b.n, 30);
  assert.equal(hrv.a.shown, '69 ms');
  assert.equal(hrv.b.shown, '57 ms');
  assert.equal(hrv.text, 'After nights of 8 hours or more your HRV averaged 69 ms. After shorter nights, 57 ms.');
  assert.equal(f[1].title, 'Longer nights, lower resting heart rate');
  assert.equal(f[1].kind, 'clear');
  assert.equal(f[1].a.shown, '53 bpm');
  // too few days: it waits and says how many it has
  const few = findings(logOf(5, () => ({ sleep: 7, hrv: 60 })), TODAY);
  assert.deepEqual(few, [{ id: 'sleep-hrv', kind: 'wait', none: 'Sleep and HRV', n: 5, need: FINDING_MIN_DAYS }]);
  // enough days and no difference: looked, nothing to report
  const flat = findings(logOf(20, i => ({ sleep: i % 2 ? 6 : 8, hrv: 60 + (i % 4 < 2 ? 1 : -1) })), TODAY);
  assert.equal(flat[0].kind, 'none');
  // everyone slept the same: there is no "longer" side to compare
  const same = findings(logOf(20, i => ({ sleep: 7, hrv: 60 + (i % 5) })), TODAY);
  assert.equal(same[0].kind, 'none');
  // a pair with no readings at all is not mentioned
  assert.deepEqual(findings(logOf(20, () => ({ weight: 82 })), TODAY), []);
  assert.deepEqual(findings(null, TODAY), []);
  // strain is judged against the NEXT night
  const lag = findings(logOf(30, i => ({ strain: i % 2 ? 15 : 7, sleep: i % 2 ? 6.5 : 8 })), TODAY);
  const s = lag.find(x => x.id === 'strain-sleep');
  assert.equal(s.kind, 'clear');
  assert.equal(s.title, 'Harder days, longer nights', 'yesterday\'s hard day (odd) is followed by today\'s long night (even)');
});

console.log(`vitals usual: ${n} tests passed`);
