/**
 * What the climb's Pro sheet says (proCopy.js), and the friends' price test
 * (lib/billing/priceTest.js). Hermetic. Run: npm run check:console
 */
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { aNth, lookAsked, proHead, limitRows, STAYS_FREE, sideBySide, proQuestions } from './proCopy.js';
import { meaningfulEvidence } from '../../../lib/state/meaningful.js';
import { PRICE_TEST, priceTestLine, noteKeep, saidKeep } from '../../../lib/billing/priceTest.js';

const read = p => readFileSync(new URL(p, import.meta.url), 'utf8');
// The real caps, read from the source (the module itself imports React).
const src = read('../../../hooks/useTierLimits.js');
const CAPS = Object.fromEntries([...src.matchAll(/^\s+(\w+):\s+\{ limit: (\d+),\s+label: '([^']+)'/gm)].map(m => [m[1], { limit: Number(m[2]), label: m[3] }]));
Object.assign(CAPS, { ourApps: { feature: true, label: 'Our Apps', sub: '' }, generic: { feature: true, label: 'Vantage Pro', sub: '' } });

let n = 0;
const t = (name, fn) => { try { fn(); n++; } catch (e) { console.error(`✗ ${name}`); throw e; } };
const everything = [];
for (const sale of ['here', 'apps', 'none']) {
  for (const id of ['look:crimson', 'look:own', 'generic', 'friends', 'widgets', 'widgetSizes', 'ourApps', ...Object.keys(CAPS)]) {
    const h = proHead({ openId: `paywall:${id}`, caps: CAPS, count: 5, sale, lookName: id === 'look:crimson' ? 'Crimson' : '' });
    everything.push(h.tag, h.title, h.sub);
  }
  proQuestions('the App Store', sale !== 'none').forEach(x => everything.push(x.q, x.a));
}
everything.push(...STAYS_FREE);

t('it leads with what the person came for', () => {
  const head = (id, more) => proHead({ openId: `paywall:${id}`, caps: CAPS, ...more });
  assert.equal(head('look:crimson', { lookName: 'Crimson' }).title, 'Keep Crimson');
  assert.equal(head('look:own').title, 'Your own pair of colours');
  assert.equal(head('habits', { count: 5 }).title, 'Add a sixth habit');
  assert.equal(head('achievements', { count: 10 }).title, 'Set an eleventh goal');
  assert.equal(head('holidays', { count: 1 }).title, 'Plan a second trip');
  assert.equal(head('trackers', { count: 9 }).title, 'Add a tenth tracker', 'an account that kept what Pro let it make');
  assert.equal(head('trackers', { count: 30 }).title, 'Add another tracker');
  assert.equal(head('generic').kind, 'general');
  assert.equal(head('habits', { hasPro: true }).kind, 'pro');
  assert.equal(aNth(8), 'an eighth');
  assert.equal(lookAsked('paywall:look:own'), 'own');
  assert.equal(lookAsked('paywall:habits'), null);
});

t('with nothing on sale the top of the sheet says so, whatever opened it', () => {
  for (const id of ['look:crimson', 'look:own', 'generic', 'friends', 'widgets', 'habits', 'trackers', 'achievements', 'holidays', 'shopItems', 'links']) {
    const h = proHead({ openId: `paywall:${id}`, caps: CAPS, count: 5, lookName: id === 'look:crimson' ? 'Crimson' : '' });
    assert.match(h.sub, /isn’t on sale yet/, id);
  }
  assert.match(proHead({ openId: 'paywall:look:crimson', caps: CAPS, lookName: 'Crimson' }).sub, /free to wear until midnight, as often as you like/);
  assert.doesNotMatch(proHead({ openId: 'paywall:look:crimson', caps: CAPS, lookName: 'Crimson', sale: 'here' }).sub, /on sale|bought/);
  const web = proHead({ openId: 'paywall:look:crimson', caps: CAPS, lookName: 'Crimson', sale: 'apps' }).sub;
  assert.match(web, /bought in the iPhone and Android apps/);
  assert.doesNotMatch(web, /isn’t on sale/, 'never both');
});

t('no price, no old names, and none of what this stage leaves out', () => {
  for (const line of everything) {
    assert.doesNotMatch(line, /[£$€]\d/, line);
    assert.doesNotMatch(line, /\bOVR\b|holiday|achievement|shopping|\bbrief\b|\bprint|icon/i, line);
  }
});

t('the limits are the caps the app enforces, the one they hit first', () => {
  const rows = limitRows(CAPS, 'trackers');
  assert.deepEqual([rows[0].key, rows[0].free, rows[0].hit], ['trackers', CAPS.trackers.limit, true]);
  assert.ok(!rows.some(r => r.key === 'links'));
  assert.equal(limitRows(CAPS, 'links')[0].key, 'links');
});

t('friends are never sold, and never promised without a limit either', () => {
  // The free limit of five is gone from the app but stays in the database until the owner runs the file.
  assert.ok(!limitRows(CAPS, 'friends').some(r => r.key === 'friends'));
  for (const line of everything) assert.doesNotMatch(line, /(unlimited|no limit|as many|more|five) friends/i, line);
});

t('the sheet’s "40 a day" is what the server allows', () => {
  const day = /'food-detect': (\d+)/.exec(read('../../../../netlify/lib/aiQuota.js'))[1];
  assert.match(read('./ProSheet.jsx'), new RegExp(`to ${day} a day`));
});

t('five questions; the table has no brief and calls looks looks', () => {
  assert.equal(proQuestions('the App Store', true).length, 5);
  assert.equal(proQuestions('the App Store', false).length, 5);
  const rows = sideBySide(CAPS, 'habits');
  assert.ok(!rows.some(r => r.key === 'brief'));
  assert.equal(rows.find(r => r.key === 'accents').label, 'Whole looks');
});

t('the friends’ price test is off, is not an offer, and keeps one additive note', () => {
  assert.equal(PRICE_TEST.on, false, 'only the owner switches it on');
  assert.equal(priceTestLine(), '£4.99 a month or £29.99 a year');
  const S = { habits: [1], coins: 3 }, at = '2027-03-18T18:20:00.000Z', next = noteKeep(S, at);
  assert.deepEqual(next, { ...S, keepAtPrice: `£4.99/£29.99 ${at}` });
  assert.equal(noteKeep(next, 'later'), next, 'a second press writes nothing');
  assert.deepEqual(meaningfulEvidence({ keepAtPrice: next.keepAtPrice, customStep: '#aabbcc' }), [], 'not evidence of data to the anti-wipe guard');
  assert.ok(saidKeep(next) && !saidKeep(S) && !saidKeep(next, { month: '£5.99', year: '£29.99' }));
  const sheet = read('./ProSheet.jsx');
  assert.match(sheet, /PRICE_TEST\.on && /);
  const ask = sheet.slice(sheet.indexOf('function PriceQuestion'), sheet.indexOf('export default'));
  assert.match(ask, /Pro isn’t on sale, and this doesn’t buy it/);
  assert.doesNotMatch(ask, /\b(get pro|order|subscribe|pay now|checkout|card)\b/i);
});

t('no price is written anywhere in this folder', () => {
  const dir = new URL('./', import.meta.url);
  for (const f of readdirSync(dir)) if (/\.jsx?$/.test(f)) assert.doesNotMatch(readFileSync(new URL(f, dir), 'utf8'), /[£€]\d/, f);
});

console.log(`pro copy: ${n} tests passed`);
