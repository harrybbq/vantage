/** A date on a goal: node src/lib/achievements/wantBy.test.mjs */
import assert from 'node:assert/strict';
import { readDay, wantByPatch, wantByText } from './wantBy.js';
import { goalsView } from './goalsList.js';

let n = 0;
const eq = (a, b, m) => { assert.deepEqual(a, b, m); n++; };
const today = '2026-12-30';

eq(readDay('2027-03-14'), '2027-03-14');
for (const bad of ['', null, undefined, '2027-02-30', '2027-13-01', '14/03/2027', '2027-3-4', {}, '0026-01-01']) eq(readDay(bad), null, `${bad} is no date`);

eq(wantByPatch(''), {}, 'no date asked for: no key at all');
eq(wantByPatch('2027-03-14'), { wantBy: '2027-03-14' });
eq(wantByPatch('', '2027-03-14'), { wantBy: null }, 'taken off again');

eq(wantByText({ wantBy: '2026-12-31' }, today), 'By 31 December');
eq(wantByText({ wantBy: '2027-03-14' }, today), 'By 14 March 2027', 'another year says which');
eq(wantByText({ wantBy: today }, today), 'By 30 December', 'the day itself has not gone');
eq(wantByText({ wantBy: '2026-12-01' }, today), 'Wanted by 1 December', 'passed: said plainly, nothing more');
eq(wantByText({ wantBy: '2027-03-14', completed: true }, today), '', 'done is done');
eq(wantByText({}, today), ''); eq(wantByText(null, today), ''); eq(wantByText({ wantBy: 'soon' }, today), '');

{ // it changes nothing about where a goal stands
  const goals = [{ id: 'a', name: 'A' }, { id: 'b', name: 'B' }, { id: 'c', name: 'C' }];
  const dated = goals.map((g, i) => ({ ...g, wantBy: ['2026-01-01', '2030-01-01', null][i] }));
  const ids = v => goalsView(v, [['a', 'b']]).next.map(e => e.goal.id);
  eq(ids(dated), ids(goals), 'same order, late or not');
}
console.log(`goal date: ${n} checks passed`);
