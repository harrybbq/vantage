/**
 * Money is the owner's only: what counts as money, and that nothing about
 * hiding it changes anyone's data. Run: npm run check:money
 */
import assert from 'node:assert/strict';
import { MONEY_WIDGETS, isMoneyWidget, MONEY_HONOURS, hasMoneyData, setMoneyNow, moneyNow } from './gate.js';
import { shownVisions, deriveVisionState, RETIRED_HONOURS } from '../visions/derive.js';
import { VISIONS } from '../visions/definitions.js';
import { nextStep } from '../ratings/profile.js';
import { DEFAULT_STATE } from '../../data/initialState.js';
import { PICK_IDS } from '../onboarding/onboarding.js';
import { AREA_NAV } from '../onboarding/areas.js';

let n = 0;
const t = (name, fn) => { try { fn(); n++; } catch (e) { console.error(`✗ ${name}`); throw e; } };

t('the money widgets: the Savings card, its three old forms, and Until pay', () => {
  assert.deepEqual([...MONEY_WIDGETS].sort(), ['prime:savings', 'savings-pots', 'savings-projection', 'subscriptions', 'untilpay']);
  for (const w of ['today', 'league', 'friends', 'upnext', 'coins', 'prime:trackers', 'prime:holidays', 'goals', 'market', 'trading']) {
    assert.equal(isMoneyWidget(w), false, `${w} is not money`);
  }
  assert.equal(isMoneyWidget('untilpay'), true);
});

t('what counts as holding money data', () => {
  assert.equal(hasMoneyData(DEFAULT_STATE), false, 'a new account holds none');
  assert.equal(hasMoneyData({ savings: [{ id: 's' }] }), true);
  assert.equal(hasMoneyData({ savingsAccounts: [{ id: 'a' }] }), true);
  assert.equal(hasMoneyData({ subscriptions: [{ id: 'b' }] }), true);
  assert.equal(hasMoneyData({ pay: { anchor: '2026-12-01', freq: 'month' } }), true);
  assert.equal(hasMoneyData({ projection: { items: [{ id: 'p' }] } }), true);
  assert.equal(hasMoneyData({ savings: [], subscriptions: [], pay: null, projection: { items: [] }, planLedger: { from: '2026-12' } }), false, 'empty containers and the plan ledger alone are not money');
  assert.equal(hasMoneyData(null), false);
});

t('honours that need savings: hidden from everyone else unless already earned', () => {
  assert.equal(MONEY_HONOURS.size, 4);
  for (const id of MONEY_HONOURS) assert.ok(VISIONS.some(v => v.id === id), `${id} is a real honour`);
  // Finance's own three honours left with it (2026-12-14): hidden for everyone unless earned.
  const R = RETIRED_HONOURS.size;
  assert.equal(R, 3);
  const none = shownVisions({ visions: {} }, false);
  assert.equal(none.length, VISIONS.length - 4 - R);
  assert.ok(!none.some(v => MONEY_HONOURS.has(v.id)));
  const earned = shownVisions({ visions: { 'savings-first': { unlockedAt: '2026-11-01' } } }, false);
  assert.equal(earned.length, VISIONS.length - 3 - R, 'one already earned stays in the case');
  assert.equal(shownVisions({}, true).length, VISIONS.length - R, 'the owner sees every money honour');
  assert.ok(shownVisions({ visions: { 'finance-30': { unlockedAt: '2026-11-01' } } }, true).some(v => v.id === 'finance-30'), 'an earned retired honour stays');
  setMoneyNow(false);
  assert.equal(deriveVisionState({ visions: {} }).totalCount, VISIONS.length - 4 - R);
  setMoneyNow(true);
  assert.equal(moneyNow(), true);
  assert.equal(deriveVisionState({ visions: {} }).totalCount, VISIONS.length - R);
  setMoneyNow(false);
});

t('nobody but the owner is sent to set a savings goal', () => {
  const S = { trackers: [{ id: 'f', name: 'No spend', category: 'finance', type: 'boolean' }], logs: { '2026-12-09': { f: true } }, financeScore: { result: 100 } };
  assert.equal(nextStep(S, 'finance', { today: '2026-12-09', money: false }).kind, 'keep');
  assert.equal(nextStep(S, 'finance', { today: '2026-12-09', money: true }).kind, 'savings');
});

t('a new account is seeded with no money, and the onboarding offers none', () => {
  assert.ok(!DEFAULT_STATE.trackers.some(x => x.category === 'finance' || x.unit === '£'), 'no money tracker');
  assert.ok(!DEFAULT_STATE.achievements.some(a => /£|house|save/i.test(a.name)), 'no money example goals');
  assert.ok(DEFAULT_STATE.connections.every(([a, b]) => DEFAULT_STATE.achievements.some(x => x.id === a) && DEFAULT_STATE.achievements.some(x => x.id === b)), 'every seeded link joins two seeded goals');
  assert.ok(!PICK_IDS.includes('money'));
  assert.ok(!('money' in AREA_NAV));
});

console.log(`money gate: ${n} tests passed`);
