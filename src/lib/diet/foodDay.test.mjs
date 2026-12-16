// node src/lib/diet/foodDay.test.mjs
import assert from 'node:assert/strict';
import { groupByTime, barOf, diffText, isFloor, shiftDay, dayLabel, weekOf, minutesOf, clockOf, MARK, segmentsOf, leftOf, weekWords, dayWords, isKnownFood, scaleFood, amountsFor, previewOf } from './foodDay.js';

let n = 0;
const t = (name, fn) => { fn(); n++; console.log('ok', name); };
const at = (h, m) => new Date(2026, 10, 23, h, m).toISOString();
const E = (id, h, m, calories, protein_g = 0) => ({ id, created_at: at(h, m), calories, protein_g, food_name: id });

t('a breakfast of three things is one block; a meal hours later is its own', () => {
  const day = [E('oats', 7, 12, 372, 15), E('banana', 7, 14, 105, 1), E('shake', 7, 15, 152, 25), E('yoghurt', 10, 40, 164, 20),
    E('chicken', 13, 5, 642, 58), E('oil', 13, 9, 88), E('toast', 16, 30, 356, 13), E('coffee', 16, 32, 119, 6), E('chilli', 19, 45, 702, 52), E('cottage', 21, 20, 205, 26)];
  const g = groupByTime(day);
  assert.deepEqual(g.map(x => x.items.length), [3, 1, 2, 2, 1, 1]);
  assert.deepEqual(g.map(x => x.time), ['07:12', '10:40', '13:05', '16:30', '19:45', '21:20']);
  assert.equal(g[0].kcal, 629);
  assert.equal(g[0].protein, 41);
  assert.equal(g.reduce((s, x) => s + x.kcal, 0), 2905);
});

t('order is by time whatever order the rows arrive in, and a slow meal chains', () => {
  const g = groupByTime([E('c', 12, 35, 1), E('a', 12, 0, 1), E('b', 12, 18, 1), E('d', 13, 0, 1)]);
  assert.deepEqual(g.map(x => x.items.map(e => e.id).join('')), ['abc', 'd'], '18 and 17 minute gaps chain; 25 does not');
  assert.equal(groupByTime([E('a', 12, 0, 1), E('b', 12, 20, 1)]).length, 1, 'exactly the gap still joins');
  assert.equal(groupByTime([E('a', 12, 0, 1), E('b', 12, 21, 1)]).length, 2);
});

t('entries with no time stand alone, and bad input is safe', () => {
  const g = groupByTime([{ id: 'x', calories: 10 }, { id: 'y', calories: 20 }, E('a', 8, 0, 5)]);
  assert.equal(g.length, 3);
  assert.equal(g[0].time, '');
  assert.equal(minutesOf({ created_at: 'nonsense' }), -1);
  assert.equal(clockOf(435), '07:15');
  for (const bad of [undefined, null, [], 'x', [null]]) assert.deepEqual(groupByTime(bad), []);
});

t('a bar sits at its mark on target and runs past it when over', () => {
  assert.equal(barOf(2400, 2400).fill, MARK);
  assert.ok(barOf(2905, 2400).fill > MARK && barOf(2905, 2400).fill < 1);
  assert.equal(barOf(9999, 2400).fill, 1, 'capped at the end of the track');
  assert.ok(barOf(309, 250).fill > barOf(216, 180).fill, '124 % reads longer than 120 %');
  assert.deepEqual(barOf(0, 2400), { fill: 0, state: 'under', diff: -2400, pct: 0 });
  assert.deepEqual(barOf(50, 0), { fill: 0, state: 'none', diff: 0, pct: null });
});

t('what the bar means: a target lands within 5 %, a floor is met by passing it', () => {
  assert.equal(barOf(2905, 2400).state, 'over');
  assert.equal(barOf(2500, 2400).state, 'met', '104 % is landed');
  assert.equal(barOf(2300, 2400).state, 'met', '96 % is landed');
  assert.equal(barOf(2200, 2400).state, 'under');
  assert.equal(barOf(216, 180, { floor: true }).state, 'met', 'over on protein is the point');
  assert.equal(barOf(179, 180, { floor: true }).state, 'under', 'a floor is not met until it is');
  assert.ok(isFloor('Protein') && isFloor('fibre') && !isFloor('Fat') && !isFloor('Calories'));
  assert.ok(isFloor('Fat', { planned: true, planFloors: new Set(['protein', 'fat']) }), 'the plan can make fat a floor');
  assert.ok(!isFloor('Carbs', { planned: true, planFloors: new Set(['protein', 'fat']) }));
});

t('the words are the plain difference', () => {
  assert.equal(diffText(barOf(2905, 2400)), '505 over');
  assert.equal(diffText(barOf(2200, 2400)), '200 left');
  assert.equal(diffText(barOf(2400, 2400)), 'on target');
  assert.equal(diffText(barOf(216, 180, { floor: true }), 'g'), '36 g over');
  assert.equal(diffText(barOf(12900, 2400)), '10,500 over');
  assert.equal(diffText(barOf(5, 0)), '');
});

t('days: stepping, labels and the week', () => {
  assert.equal(shiftDay('2026-11-23', -1), '2026-11-22');
  assert.equal(shiftDay('2026-03-01', -1), '2026-02-28');
  assert.equal(shiftDay('2026-12-31', 1), '2027-01-01');
  assert.equal(shiftDay('2026-03-29', 1), '2026-03-30', 'across the clock change');
  assert.equal(dayLabel('2026-11-23', '2026-11-23'), 'Today · Mon 23 Nov');
  assert.equal(dayLabel('2026-11-22', '2026-11-23'), 'Yesterday · Sun 22 Nov');
  assert.equal(dayLabel('2026-11-20', '2026-11-23'), 'Fri 20 Nov');
  const w = weekOf({ '2026-11-23': { cal: 121 }, '2026-11-22': { cal: 96 }, '2026-11-20': { cal: 71 } }, '2026-11-23');
  assert.deepEqual(w.map(x => x.label), ['Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun', 'Mon']);
  assert.deepEqual(w.map(x => x.pct), [null, null, null, 71, null, 96, 121]);
  assert.deepEqual(w.map(x => x.on), [false, false, false, false, false, true, false]);
  assert.equal(w[6].sel, true);
  assert.equal(weekOf(null, '2026-11-23').length, 7);
  assert.ok(weekOf({}, '2026-11-25', '2026-11-23')[6].future, 'a day after today is marked');
});

t('the calorie bar is cut into the day\'s blocks, on the bar\'s own scale', () => {
  const day = groupByTime([E('oats', 7, 42, 448), E('shake', 10, 30, 150), E('chicken', 13, 5, 591), E('chilli', 19, 40, 700)]);
  const seg = segmentsOf(day, 2400);
  assert.equal(seg.length, 4);
  assert.deepEqual(seg.map(s => s.key), day.map(g => g.key), 'a piece a block, in the order eaten');
  const total = seg.reduce((s, x) => s + x.w, 0);
  assert.ok(Math.abs(total - barOf(1889, 2400).fill) < 1e-9, 'together they are exactly the bar');
  assert.ok(Math.abs(seg[0].w - (448 / 2400) * MARK) < 1e-9);
  // far over: squeezed to the track, proportions kept
  const big = segmentsOf([{ key: 'a', kcal: 3000 }, { key: 'b', kcal: 1000 }], 2000);
  assert.ok(Math.abs(big[0].w + big[1].w - 1) < 1e-9);
  assert.ok(Math.abs(big[0].w / big[1].w - 3) < 1e-9);
  assert.deepEqual(segmentsOf(day, 0), [], 'no target, no pieces');
  assert.deepEqual(segmentsOf([], 2400), []);
  assert.deepEqual(segmentsOf([{ key: 'z', kcal: 0 }], 2400), [], 'a block with no calories has no piece');
  assert.deepEqual(segmentsOf(null, 2400), []);
});

t('the page leads with what is left', () => {
  assert.deepEqual(leftOf(1889, 2400), { n: 511, over: false });
  assert.deepEqual(leftOf(2467, 2400), { n: 67, over: true });
  assert.deepEqual(leftOf(2400, 2400), { n: 0, over: false });
  assert.deepEqual(leftOf(undefined, 2400), { n: 2400, over: false });
  assert.equal(leftOf(1889, 0), null, 'no target: nothing is "left"');
  assert.equal(leftOf(1889, null), null);
});

t('the week says itself', () => {
  const hist = {
    '2026-12-02': { cal: 96, pro: 104 }, '2026-12-03': { cal: 103, pro: 110 }, '2026-12-04': { cal: 97, pro: 101 },
    '2026-12-05': { cal: 119, pro: 120 }, '2026-12-06': { cal: 82, pro: 88 }, '2026-12-07': { cal: 100, pro: 100 }, '2026-12-08': { cal: 86, pro: 104 },
  };
  const w = weekOf(hist, '2026-12-08');
  assert.deepEqual(w.map(x => x.state), ['on', 'on', 'on', 'over', 'under', 'on', 'on']);
  assert.deepEqual(w.map(x => x.pro), [true, true, true, true, false, true, true]);
  const words = weekWords(w);
  assert.equal(words.title, '5 of 7 days on target');
  assert.equal(words.sub, 'Protein met on 6. Averaging 98% of target.');
  assert.equal(dayWords(w[3]), '119% of target, over, protein met.');
  assert.equal(dayWords(w[4]), '82% of target, under, protein short.');
  assert.equal(dayWords(w[5]), '100% of target, on target, protein met.');
  // a thin week counts only the days it has, and says nothing about protein it does not know
  const thin = weekOf({ '2026-12-08': { cal: 90 } }, '2026-12-08');
  assert.deepEqual(thin.map(x => x.state), ['none', 'none', 'none', 'none', 'none', 'none', 'on']);
  assert.equal(thin[6].pro, null);
  assert.equal(weekWords(thin).title, '1 of 1 day on target');
  assert.equal(weekWords(thin).sub, 'Averaging 90% of target.');
  assert.equal(dayWords(thin[0]), 'Nothing logged.');
  assert.equal(dayWords(thin[6]), '90% of target, on target.');
  assert.equal(weekWords(weekOf({}, '2026-12-08')).title, '');
  assert.equal(weekWords(null).title, '');
});

t('a known food is one with its own numbers', () => {
  const chicken = { food_name: 'Chicken breast, grilled', brand: null, serving_g: 180, calories: 297, protein_g: 55.8, carbs_g: 0, fat_g: 6.5 };
  assert.equal(isKnownFood(chicken), true);
  assert.equal(isKnownFood({ ...chicken, serving_g: '180', calories: '297' }), true, 'a recent row comes back as strings');
  assert.equal(isKnownFood({ ...chicken, calories: 0 }), true, 'water has no calories and is still known');
  assert.equal(isKnownFood(null), false, '"type it in" is the form');
  assert.equal(isKnownFood({ food_name: 'Lunch box', items: [chicken] }), false, 'a saved meal of several things is the form');
  assert.equal(isKnownFood({ ...chicken, serving_g: 0 }), false);
  assert.equal(isKnownFood({ ...chicken, calories: '' }), false);
  assert.equal(isKnownFood({ ...chicken, calories: undefined }), false);
  assert.equal(isKnownFood({ ...chicken, food_name: '  ' }), false);
});

t('another amount of the same food moves every number together', () => {
  const chicken = { food_name: 'Chicken breast, grilled', serving_g: 180, calories: 297, protein_g: 55.8, carbs_g: 0, fat_g: 6.5, fibre_g: 0, sugar_g: 0, sodium_mg: 120, source: 'search' };
  const more = scaleFood(chicken, 250);
  assert.equal(more.serving_g, 250);
  assert.equal(more.calories, 413);
  assert.equal(more.protein_g, 77.5);
  assert.equal(more.fat_g, 9);
  assert.equal(more.sodium_mg, 167);
  assert.equal(more.food_name, chicken.food_name);
  assert.equal(more.source, 'search', 'what is not a number is carried over');
  assert.deepEqual(scaleFood(chicken, 180), { ...chicken }, 'its own serving is itself');
  assert.equal(scaleFood(chicken, 0).calories, 0);
  assert.equal(scaleFood({ food_name: 'x', calories: 200 }, 50).calories, 100, 'no serving: read as per 100');
  assert.deepEqual(amountsFor(180), [90, 180, 270, 360]);
  assert.deepEqual(amountsFor(100), [50, 100, 150, 200]);
  assert.deepEqual(amountsFor(35), [20, 35, 55, 70]);
  assert.deepEqual(amountsFor(5), [5, 10]);
});

t('the preview is the page\'s own bars, before and after', () => {
  const rows = [
    { name: 'Calories', unit: 'kcal', value: 2054, goal: 2400, floor: false, field: 'calories' },
    { name: 'Protein', unit: 'g', value: 159, goal: 170, floor: true, field: 'protein_g' },
    { name: 'Fat', unit: 'g', value: 50, goal: 75, floor: false, field: 'fat_g' },
    { name: 'Carbs', unit: 'g', value: 218, goal: 0, floor: false, field: 'carbs_g' },
  ];
  const chicken = { calories: 297, protein_g: 55.8, carbs_g: 0, fat_g: 6.5 };
  const p = previewOf(rows, chicken);
  assert.deepEqual(p.map(x => x.state), ['met', 'met', 'under', 'none']);
  assert.equal(p[0].next, 2351);
  assert.ok(Math.abs(p[0].from - barOf(2054, 2400).fill) < 1e-9 && Math.abs(p[0].to - barOf(2351, 2400).fill) < 1e-9);
  assert.ok(p[1].to > MARK, 'protein runs past its mark');
  assert.equal(p[3].from, 0, 'no target, no bar');
  // a bigger portion goes over the calorie target; protein, a floor, cannot be "over"
  const big = previewOf(rows, { calories: 500, protein_g: 94, fat_g: 11 });
  assert.equal(big[0].state, 'over');
  assert.equal(big[0].next - big[0].goal, 154);
  assert.equal(big[1].state, 'met');
  assert.deepEqual(previewOf(null, chicken), []);
  assert.equal(previewOf(rows, null)[0].next, 2054);
});

console.log(`\n${n} tests passed`);
