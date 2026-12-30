// node src/lib/league/moves.test.mjs
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { MOVE_STEPS, movesFor, movesLine, MOVES_RULE, zoneNote } from './moves.js';

const { movementFor } = createRequire(import.meta.url)('../../../netlify/lib/leagues.js');
let n = 0;
const t = (name, fn) => { fn(); n += 1; console.log('ok -', name); };

t('the words count the way the Monday settle does, for any size of division', () => {
  for (let groups = 0; groups <= 60; groups++) assert.equal(movesFor(groups), movementFor(groups), `${groups} groups`);
});

t('the line under the title', () => {
  assert.equal(movesLine(), 'The top groups go up, the bottom ones go down.');
  assert.equal(movesLine(2), 'Nobody moves until a division has three groups.');
  assert.equal(movesLine(5), 'The top group goes up, the bottom one goes down.');
  assert.equal(movesLine(12), 'The top two groups go up, the bottom two go down.');
  assert.equal(movesLine(20), 'The top three groups go up, the bottom three go down.');
});

t('the written rule is the steps', () => {
  assert.deepEqual(MOVE_STEPS, [[3, 1], [8, 2], [13, 3]], 'the steps changed: rewrite MOVES_RULE');
  assert.match(MOVES_RULE, /one each way once it has three groups, two from eight, three from thirteen/);
});

t('your group\'s place', () => {
  const at = o => zoneNote({ division: 7, groups: 12, up: 'Jade', down: 'Silver', ...o });
  assert.equal(at({ zone: 'promoted' }), 'Finish in the top two and the group moves up to Jade.');
  assert.equal(at({ zone: 'relegated' }), 'The bottom two drop to Silver when the week closes.');
  assert.equal(at({ zone: 'held' }), 'Nothing moves from here. 2nd place or better goes up to Jade.');
  assert.equal(at({ zone: 'promoted', groups: 4 }), 'Finish top and the group moves up to Jade.');
  assert.equal(at({ zone: 'relegated', groups: 4 }), 'The bottom group drops to Silver when the week closes.');
  assert.equal(at({ zone: 'held', groups: 4 }), 'Nothing moves from here. 1st place or better goes up to Jade.');
  assert.equal(at({ zone: 'held', groups: 2 }), 'Nobody moves until a division has three groups.');
  assert.match(at({ zone: 'held', division: 1 }), /top division/);
});

console.log(`\n${n} league move tests passed`);
