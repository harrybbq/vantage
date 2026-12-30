// node src/lib/habits/step.test.mjs
import assert from 'node:assert/strict';
import { habitStep, toStep } from './step.js';

const DAY = 86400000, H = 3600000;
const h = { id: 'h', startTime: 1, milestones: [{ id: 'm1', duration: 7 * DAY, coins: 20 }] };
const at = habitStep(h, 5 * DAY);
assert.equal(at.target.duration, 7 * DAY);
assert.ok(Math.abs(at.frac - 5 / 7) < 1e-9);
assert.ok(habitStep(h, 40 * DAY).frac < 1, 'past its own ladder it is on the road, not finished');
assert.deepEqual(habitStep({ id: 'x', startTime: 1, milestones: [] }, 5 * DAY), { target: null, frac: 1 }, 'no milestones, nothing to reach');

assert.equal(toStep(DAY + 17 * H), 'in 2 days', 'rounded up, never generous');
assert.equal(toStep(DAY), 'in 1 day');
assert.equal(toStep(23.5 * H), 'in 1 day');
assert.equal(toStep(3 * H - 1), 'in 3 hours');
assert.equal(toStep(1), 'in 1 hour');
assert.equal(toStep(0), 'today');
assert.equal(toStep(8 * DAY, 'week'), 'in 2 weeks');
assert.equal(toStep(DAY, 'month'), 'in 1 month');
console.log('habit step: 12 checks passed');
