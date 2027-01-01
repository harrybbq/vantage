/**
 * Console paywall copy (paywallCopy.js), checked against a FREE_CAPS
 * fixture shaped like hooks/useTierLimits.js. Hermetic.
 * Run: npm run check:console
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolveCapKey, isPaywallId, compareRows, headline, numberWord, gains, questions, ownCounts, FREE_STAYS } from './paywallCopy.js';

const CAPS = {
  links: { limit: 3, label: 'link widgets' },
  habits: { limit: 5, label: 'active habits' },
  achievements: { limit: 10, label: 'achievements' },
  holidays: { limit: 1, label: 'holiday' },
  shopItems: { limit: 50, label: 'shopping items' },
  trackers: { limit: 5, label: 'trackers' },
  aiScans: { limit: 3, label: 'AI food scans this week' },
  ourApps: { feature: true, label: 'Our Apps', sub: '…' },
  generic: { feature: true, label: 'Vantage Pro', sub: '…' },
};

let n = 0;
const t = (name, fn) => { try { fn(); n++; } catch (e) { console.error(`✗ ${name}`); throw e; } };

t('feature entries have their own wording', () => {
  assert.equal(resolveCapKey('paywall:widgetSizes', CAPS), 'widgetSizes');
  assert.match(headline('widgetSizes', CAPS).sub, /wider and taller/);
  assert.match(headline('widgets', CAPS).sub, /core widgets stay free/);
  assert.match(headline('friends', CAPS).title, /friends/);
  assert.ok(compareRows(CAPS, 'widgetSizes').find(r => r.key === 'widgets').hit, 'the widget row is the one highlighted');
});

t('resolveCapKey: known caps pass through; bare and unknown ids fall back to generic', () => {
  assert.equal(resolveCapKey('paywall:trackers', CAPS), 'trackers');
  assert.equal(resolveCapKey('paywall:ourApps', CAPS), 'ourApps');
  assert.equal(resolveCapKey('paywall:', CAPS), 'generic');
  assert.equal(resolveCapKey('paywall:friends', CAPS), 'friends');
  assert.equal(resolveCapKey('paywall:nope', CAPS), 'generic');
  assert.equal(resolveCapKey('addHabitModal', CAPS), null);
  assert.equal(resolveCapKey(null, CAPS), null);
  assert.equal(isPaywallId('paywall:x'), true);
  assert.equal(isPaywallId('settings'), false);
});

t('compareRows: one row per numeric cap, none for feature gates, values from the caps', () => {
  const rows = compareRows(CAPS, 'trackers');
  const keys = rows.map(r => r.key);
  for (const k of ['trackers', 'habits', 'achievements', 'shopItems', 'links', 'holidays', 'aiScans']) assert.ok(keys.includes(k), k);
  assert.ok(!keys.includes('ourApps') && !keys.includes('generic'));
  const tr = rows.find(r => r.key === 'trackers');
  assert.deepEqual([tr.label, tr.free, tr.pro, tr.hit], ['Trackers', '5', 'Unlimited', true]);
  assert.equal(rows.filter(r => r.hit).length, 1);
  assert.equal(rows[0].key, 'trackers', 'most-hit caps first');
  // A cap changed in FREE_CAPS changes the table — nothing is restated.
  assert.equal(compareRows({ ...CAPS, habits: { limit: 7, label: 'active habits' } }).find(r => r.key === 'habits').free, '7');
});

t('compareRows: AI scans are never sold as unlimited; themes are free on both sides', () => {
  const rows = compareRows(CAPS);
  assert.equal(rows.find(r => r.key === 'aiScans').pro, 'Fair daily limit');
  const th = rows.find(r => r.key === 'themes');
  assert.equal(th.free, th.pro);
  assert.equal(th.free, 'Both');
});

t('the accents row counts what the pickers hold: earned ones are never Pro’s', () => {
  const src = readFileSync(new URL('../../../components/SettingsSection.jsx', import.meta.url), 'utf8');
  const list = src.slice(src.indexOf('export const SCHEMES'), src.indexOf('];', src.indexOf('export const SCHEMES'))).split('\n').filter(l => /id: '/.test(l));
  const pro = list.filter(l => /pro: true/.test(l)).length, free = list.filter(l => !/pro: true|prestige:/.test(l)).length;
  const row = compareRows(CAPS).find(r => r.key === 'accents');
  assert.deepEqual([row.free, row.pro], [`${free} + 6 by prestige`, `${free + pro} + your own, 6 by prestige`]);
  assert.match(gains(CAPS).find(g => g.key === 'accents').sub, new RegExp(`^${numberWord(free + pro)} `, 'i'));
});

t('headline: the tag names the cap that was hit; the title leads with what Pro gives', () => {
  const tr = headline('trackers', CAPS);
  assert.equal(tr.title, 'Track everything you’re working on');
  assert.equal(tr.tag, "You've used all 5 free trackers");
  assert.match(tr.sub, /Free tracks five things/);
  assert.equal(headline('habits', CAPS).title, 'Keep every habit you’re building');
  assert.match(headline('habits', CAPS).sub, /five habits/);
  assert.equal(headline('holidays', CAPS).title, 'Plan every trip');
  assert.match(headline('holidays', CAPS).sub, /one trip at a time/);
  assert.equal(headline('holidays', CAPS).tag, "You've used your free holiday");
  assert.match(headline('shopItems', CAPS).sub, /Free keeps 50/);
  assert.match(headline('aiScans', CAPS).sub, /never limited/);
  assert.equal(headline('generic', CAPS).title, 'Room for everything you’re working on');
  assert.equal(headline('ourApps', CAPS).title, 'Our Apps are part of Pro');
  assert.equal(headline('trackers', CAPS, { hasPro: true }).title, "You're already on Pro");
  // a cap changed in FREE_CAPS changes the words
  assert.match(headline('habits', { ...CAPS, habits: { limit: 7, label: 'active habits' } }).sub, /seven habits/);
});

t('headline: never claims Pro raises the rating or speeds prestige', () => {
  const all = Object.keys(CAPS).concat('widgets', 'widgetSizes', 'friends').flatMap(k => Object.values(headline(k, CAPS))).join(' ');
  assert.ok(!/rating|prestige|OVR/i.test(all));
});

t('headline: a count exactly at the cap reads "N of N"; over it, or unknown, stays "all N"', () => {
  assert.equal(headline('habits', CAPS, { count: 5 }).tag, "You've used 5 of 5 free active habits");
  assert.equal(headline('habits', CAPS, { count: 7 }).tag, "You've used all 5 free active habits");
  assert.equal(headline('habits', CAPS, { count: null }).tag, "You've used all 5 free active habits");
  assert.equal(headline('holidays', CAPS, { count: 1 }).tag, "You've used your free holiday");
});

t('copy carries no em-dash and no // label', () => {
  const all = [
    ...compareRows(CAPS).flatMap(r => [r.label, r.free, r.pro]),
    ...Object.keys(CAPS).flatMap(k => Object.values(headline(k, CAPS))),
    ...gains(CAPS, 'habits', { platform: 'ios' }).flatMap(g => [g.title, g.sub]),
    ...questions().flatMap(x => [x.q, x.a]),
    FREE_STAYS,
  ].join('\n');
  assert.ok(!all.includes('—'), 'no em-dash');
  assert.ok(!all.includes('//'), 'no // labels');
});

t('the morning brief is not sold: the console never shows it, only the classic Hub does', () => {
  const all = JSON.stringify([
    compareRows(CAPS), gains(CAPS, 'habits', { platform: 'ios' }), questions(),
    ...Object.keys(CAPS).concat('widgets', 'widgetSizes', 'friends').map(k => headline(k, CAPS)),
  ]);
  assert.ok(!/brief/i.test(all));
});

t('numberWord', () => {
  assert.equal(numberWord(5), 'five');
  assert.equal(numberWord(10), 'ten');
  assert.equal(numberWord(50), '50');
});

t('gains: the row that was hit comes first and is marked; limits come from the caps', () => {
  const h = gains(CAPS, 'habits');
  assert.equal(h[0].key, 'limits'); assert.equal(h[0].hit, true);
  assert.equal(h[0].sub, 'Free stops at 5 habits, 5 trackers and 10 goals');
  assert.equal(h.filter(g => g.hit).length, 1);
  const w = gains(CAPS, 'widgetSizes');
  assert.equal(w[0].key, 'widgets'); assert.equal(w[0].hit, true);
  const trip = gains(CAPS, 'holidays');
  assert.equal(trip[0].title, 'Every trip you plan'); assert.equal(trip[0].sub, 'Free plans 1 at a time');
  const g = gains(CAPS, 'generic');
  assert.equal(g.filter(x => x.hit).length, 0);
  assert.deepEqual(g.map(x => x.key), ['limits', 'widgets', 'accents']);
  // AI scans: its own row, first, and never "unlimited"
  const ai = gains(CAPS, 'aiScans');
  assert.equal(ai[0].key, 'aiScans'); assert.match(ai[0].sub, /fair daily limit instead of 3 a week/i);
  // the iPhone calendar only on iOS
  assert.ok(!gains(CAPS, null).some(x => x.key === 'calendar'));
  assert.ok(!gains(CAPS, null, { platform: 'android' }).some(x => x.key === 'calendar'));
  assert.ok(gains(CAPS, null, { platform: 'ios' }).some(x => x.key === 'calendar'));
  assert.ok(!gains(CAPS, 'habits').some(x => /unlimited/i.test(x.sub) && x.key === 'aiScans'));
});

t('questions: answered for the store the person uses; no refund promised by us', () => {
  const ios = questions('the App Store');
  assert.equal(ios.length, 4);
  assert.match(ios.find(x => /cancel/.test(x.q)).a, /the App Store under Subscriptions/);
  assert.match(ios.find(x => /refund/.test(x.q)).a, /through Apple, so refunds are theirs/);
  assert.match(questions('Google Play').find(x => /refund/.test(x.q)).a, /through Google/);
  assert.match(questions().find(x => /refund/.test(x.q)).a, /Apple or Google/);
  assert.match(ios.find(x => /rating/.test(x.q)).a, /^No\./);
  assert.match(FREE_STAYS, /Both themes/);
});

t('ownCounts: the hit thing first, then others they have, then days logged; nothing for nothing', () => {
  const S = { habits: [1, 2, 3, 4, 5], trackers: [1, 2], achievements: [], hubGrid: { items: [1, 2, 3, 4, 5, 6] },
    logs: { '2026-12-01': { t1: true }, '2026-12-02': { t1: false }, '2026-12-03': { t2: 3 }, '2026-12-04': {} } };
  assert.deepEqual(ownCounts(S, 'habits'), ['5 habits', '2 trackers', '2 days logged']);
  assert.deepEqual(ownCounts(S, 'widgetSizes'), ['6 widgets on your Hub', '5 habits', '2 days logged']);
  assert.deepEqual(ownCounts(S, 'trackers'), ['2 trackers', '5 habits', '2 days logged']);
  assert.deepEqual(ownCounts({ habits: [1], logs: { a: { x: true } } }, 'generic'), ['1 habit', '1 day logged']);
  assert.deepEqual(ownCounts({}, 'habits'), []);
  assert.deepEqual(ownCounts(null, 'habits'), []);
});

console.log(`paywall copy: ${n} tests passed`);
