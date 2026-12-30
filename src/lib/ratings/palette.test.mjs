// node src/lib/ratings/palette.test.mjs
import assert from 'node:assert/strict';
import { ratingShares } from './palette.js';
import { WEIGHTS, numbersFrom } from './rules.js';

let n = 0;
const t = (name, fn) => { fn(); n += 1; console.log('ok -', name); };
const CATS = ['brain', 'fitness', 'social'].map(id => ({ id }));
const pcts = r => ratingShares(r, CATS).map(s => s.pct);

t('whole per cents that add up to 100, for any three numbers', () => {
  for (let a = 1; a <= 99; a += 7) for (let b = 1; b <= 99; b += 6) for (let c = 1; c <= 99; c += 5) {
    const s = ratingShares({ brain: a, fitness: b, social: c }, CATS);
    assert.equal(s.reduce((x, y) => x + y.pct, 0), 100, `${a} ${b} ${c}`);
    assert.ok(Math.abs(s.reduce((x, y) => x + y.share, 0) - 1) < 1e-9);
    assert.ok(s.every(x => Math.abs(x.pct - x.share * 100) < 1.0001), `${a} ${b} ${c}`);
  }
});

t('they are the shares the rating itself is made of', () => {
  for (const points of [{ brain: 20, fitness: 60, social: 9 }, { brain: 90, fitness: 41, social: 40 }, { brain: 3, fitness: 8, social: 30 }]) {
    const real = Object.entries(points).sort((x, y) => y[1] - x[1]).map(([id, p], i) => [id, p * WEIGHTS[i]]);
    const total = real.reduce((x, y) => x + y[1], 0);
    // Read back from the whole numbers on the page, so within the width of one of them.
    for (const [id, p] of real) assert.ok(Math.abs(ratingShares(numbersFrom(points), CATS).find(s => s.id === id).share - p / total) < 0.03, `${id} of ${JSON.stringify(points)}`);
  }
});

t('the best counts most, whichever it is; equal numbers are worth the same', () => {
  const [a, b, c] = pcts({ brain: 23, fitness: 52, social: 23 });
  assert.ok(b > 70 && a + b + c === 100);
  assert.ok(Math.abs(a - c) <= 1, 'two at 23');
  const [x, y, z] = ratingShares({ brain: 40, fitness: 40, social: 40 }, CATS).map(s => s.share);
  assert.ok(Math.abs(x - y) < 1e-9 && Math.abs(y - z) < 1e-9);
});

t('nothing yet is an even split, and junk is nothing', () => {
  assert.deepEqual(pcts({ brain: 1, fitness: 1, social: 1 }).sort(), [33, 33, 34]);
  assert.deepEqual(pcts(null).sort(), [33, 33, 34]);
  assert.deepEqual(pcts({ brain: 'x', fitness: 30, social: -4 }), [0, 100, 0]);
});

console.log(`\n${n} rating share tests passed`);
