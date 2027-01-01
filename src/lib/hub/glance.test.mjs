// node src/lib/hub/glance.test.mjs
import assert from 'node:assert/strict';
import { glanceTiles, eventTile, dayWord, inWords, ratingStep } from './glance.js';
import { soonFor, trackerForTraining } from './soon.js';
import { mealWord, onNights } from './mealWord.js';

let n = 0;
const t = (name, fn) => { try { fn(); n += 1; } catch (e) { e.message = `${name}: ${e.message}`; throw e; } };
const now = new Date(2027, 2, 18, 18, 20);
const D = '2027-03-18';

t('a day in a word', () => {
  assert.equal(dayWord(D, now), 'Today');
  assert.equal(dayWord('2027-03-19', now), 'Tomorrow');
  assert.equal(dayWord('2027-03-24', now), 'Wed');
  assert.equal(dayWord('2027-03-26', now), '26 Mar');
  assert.equal(dayWord('2027-03-29', now), '29 Mar', 'over the clock change');
});
t('minutes only within the hour', () => {
  assert.equal(inWords('19:00', now), 'In 40 minutes');
  assert.equal(inWords('18:21', now), 'In 1 minute');
  assert.equal(inWords('18:00', now), 'Now');
  assert.equal(inWords('20:30', now), 'Today');
});
t('the event leads with its time, or its day when it has none', () => {
  const at = eventTile({ iso: D, sort: `${D} 19:00`, title: 'Leg day' }, 'w1', now);
  assert.deepEqual([at.n, at.word, at.what, at.phone, at.more], ['19:00', false, 'Leg day', 'Leg day', 'In 40 minutes']);
  const later = eventTile({ iso: '2027-03-19', sort: '2027-03-19 11:00', title: 'Plan' }, 'w1', now);
  assert.deepEqual([later.n, later.phone, later.more], ['11:00', 'Tomorrow', 'Tomorrow']);
  const day = eventTile({ iso: '2027-03-26', sort: '2027-03-26 99', title: 'Lisbon' }, 'w1', now);
  assert.deepEqual([day.n, day.word, day.phone], ['26 Mar', true, 'Lisbon']);
  assert.equal(eventTile(null, 'w1', now), null);
  assert.equal(eventTile({ iso: D, sort: `${D} 19:00`, title: 'x' }, null, now), null, 'no Up next widget, no tile');
});
t('a tile is only there when the hub can answer it; the rating always is', () => {
  assert.deepEqual(glanceTiles({ now }).map(x => x.key), ['rating']);
  assert.equal(glanceTiles({ now })[0].n, '–');
  const all = glanceTiles({ now, sources: { next: 'a', food: 'b', unread: 'c' }, event: { iso: D, sort: `${D} 19:00`, title: 'x' }, food: { left: -40 }, unread: 4, waiting: [{ name: 'Priya Nair', n: 2 }, { name: 'Leah O', n: 1 }, { name: 'Tom', n: 1 }], ovr: 44, prestige: 1, next: 'Prestige 2' });
  assert.deepEqual(all.map(x => [x.key, x.n]), [['next', '19:00'], ['food', '40'], ['unread', '4'], ['rating', '44']]);
  assert.deepEqual([all[1].what, all[1].tone], ['kcal over', 'warn']);
  assert.equal(all[2].more, '2 from Priya, 1 from Leah, 1 more');
  assert.equal(all[3].more, 'Prestige 2 at 99');
});
t('the rating’s last step is 99 and nothing less', () => {
  assert.deepEqual([null, 1, 10, 11, 44, 98, 99].map(ratingStep), [0, 0, 0, 1, 4, 8, 9]);
});

const ev = (title, time, kind = 'training') => ({ calendarEvents: { [D]: [{ id: 'e', title, kind, time }] } });
const T = (id, name, o) => ({ id, name, type: 'boolean', ...o });
t('the tracker a session ticks: the one picked, then one that fills itself, then the only one it could be', () => {
  const gym = T('g', 'Gym session'), lift = T('l', 'Lifting'), run = T('r', 'Run', { type: 'number', unit: 'km' });
  assert.equal(trackerForTraining({ trackers: [gym, run] }, 'Leg day'), 'g');
  assert.equal(trackerForTraining({ trackers: [gym, run] }, 'Easy run, 8 km'), 'r');
  assert.equal(trackerForTraining({ trackers: [gym, lift] }, 'Leg day'), null, 'two that fit is a guess');
  assert.equal(trackerForTraining({ trackers: [gym, lift], bodyGoal: { gymTrackerId: 'l' } }, 'Leg day'), 'l');
  assert.equal(trackerForTraining({ trackers: [T('x', 'Moved', { auto: { source: 'workout' } }), gym, lift] }, 'Leg day'), 'x');
  assert.equal(trackerForTraining({ trackers: [T('b', 'Read')] }, 'Leg day'), null);
});
t('only a training event, only within three hours, only today', () => {
  const S = (e, trackers = [T('g', 'Gym')]) => ({ ...e, trackers });
  assert.deepEqual(soonFor(S(ev('Leg day', '19:00')), D, now), { id: 'g', title: 'Leg day', time: '19:00' });
  assert.equal(soonFor(S(ev('Leg day', '21:30')), D, now), null);
  assert.equal(soonFor(S(ev('Leg day', '18:00')), D, now), null, 'already started');
  assert.equal(soonFor(S(ev('Leg day', '19:00', 'work')), D, now), null);
  assert.equal(soonFor(S(ev('Leg day', '')), D, now), null);
});

t('a meal is named only when the day so far agrees with the clock', () => {
  const at = (h, entries, night) => mealWord({ entries: entries.map(m => ({ meal_type: m })), now: new Date(2027, 2, 18, h, 0), night });
  assert.equal(at(18, ['breakfast', 'lunch']), 'dinner');
  assert.equal(at(18, ['lunch', 'dinner']), null, 'dinner is logged');
  assert.equal(at(18, []), null, 'nothing yet: it may be their breakfast');
  assert.equal(at(18, ['snack']), null);
  assert.equal(at(12, ['breakfast']), 'lunch');
  assert.equal(at(8, []), null);
  assert.equal(at(22, ['breakfast']), null);
  assert.equal(at(18, ['breakfast'], true), null, 'on nights');
});
t('nights are the rota’s, and only for an account that has one', () => {
  const at = (S, d, h) => onNights(S, `2026-10-0${d}`, new Date(2026, 9, d, h, 0));
  const rota = { rotation: {} };   // the default schedule, in use: nights on 3 to 6 October 2026
  assert.equal(at(rota, 4, 18), true);
  assert.equal(at(rota, 7, 3), true, 'still up after the last one');
  assert.equal(at(rota, 7, 18), false);
  assert.equal(at({}, 4, 18), false);
});

console.log(`glance: ${n} checks passed`);
