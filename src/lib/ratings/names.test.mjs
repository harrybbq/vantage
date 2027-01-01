// Run: node src/lib/ratings/names.test.mjs
//
// The three numbers are Track, Health and Social everywhere a person reads
// them (owner, 2026-12-30), and lib/ratings/names.js is the one place an id
// becomes a name. This reads the source and fails on the old words, so a
// screen written from an old one cannot bring them back.
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { RATING_IDS, RATING_LIST, RATING_NAMES, RATING_SHORT, ratingName } from './names.js';

let n = 0;
const eq = (a, b, m) => { assert.deepEqual(a, b, m); n++; };

eq([...RATING_IDS], ['brain', 'fitness', 'social'], 'the ids stay: every account, column and snapshot holds them');
eq(RATING_IDS.map(ratingName), ['Track', 'Health', 'Social']);
eq(RATING_LIST.map(c => c.label), ['Track', 'Health', 'Social']);
eq([ratingName('finance'), ratingName('general'), ratingName(undefined)], ['Finance', 'general', '']);
eq(new Set(Object.values(RATING_SHORT)).size, 4, 'four different short names');
eq(Object.keys(RATING_NAMES).sort(), ['brain', 'finance', 'fitness', 'social']);

// Where the words mean something else.
const ELSEWHERE = {
  'src/data/trendingItems.js': 'a shelf in a shop',
  'src/components/savings/Subscriptions.jsx': 'a kind of subscription',
};
const root = fileURLToPath(new URL('../../..', import.meta.url));
const files = dir => readdirSync(dir).flatMap(f => { const p = join(dir, f); return statSync(p).isDirectory() ? files(p) : [p]; })
  .filter(f => /\.(jsx?|mjs|html)$/.test(f) && !/\.test\.mjs$/.test(f));
/** Without comments, which may say what things used to be called. Newlines stay, so line numbers do. */
const code = text => text.replace(/\/\*[\s\S]*?\*\//g, c => c.replace(/[^\n]/g, ' ')).replace(/(^|[\s;{}(),])\/\/[^\n]*/g, '$1');
const found = [];
for (const f of [...files(join(root, 'src')), ...files(join(root, 'netlify')), join(root, 'index.html')]) {
  const rel = relative(root, f);
  if (rel in ELSEWHERE) continue;
  code(readFileSync(f, 'utf8')).split('\n').forEach((line, i) => { if (/\b(Brain|Fitness)\b/.test(line)) found.push(`${rel}:${i + 1}  ${line.trim().slice(0, 120)}`); });
}
// What is said to move the rating has to be true (honours stopped, and a goal
// finished in its first week never did). So every such claim is on this list
// with what makes it true; a new one fails until somebody has checked it.
const CLAIMS = {
  'src/components/AchievementsSection.jsx': [['count toward your rating', 'it says the goal does NOT, and rules.js agrees']],
  'src/design/console/sweep/GoalsPhone.jsx': [['toward your rating', 'the count this week, from goalCredit']],
  'src/components/FinanceCheck.jsx': [['feeds your Finance rating', 'the self-checks are offered only while the old rules answer']],
  'src/components/PrestigeRewardsButton.jsx': [['up from your ratings', 'not a claim: the button opens from there']],
  'src/components/consent/consentCopy.js': [['counts toward your ratings', 'it says nothing from WHOOP or Oura does']],
  'src/components/LegalPage.jsx': [['counts toward your ratings', 'self-checks no longer do; WHOOP and Oura never do'], ['counts toward your Health rating', 'a day with vitals, food or activity (daysOf)'], ['count toward your Social rating', 'days two friends both wrote (daysOf)']],
};
const claims = [];
for (const f of [...files(join(root, 'src')), ...files(join(root, 'netlify'))]) {
  const rel = relative(root, f), text = code(readFileSync(f, 'utf8'));
  for (const m of text.matchAll(/\b(?:feeds?|moves?|lifts?|raises?|boosts?|counts?|adds?|helps?|builds?|drives?|towards?|up)\b[^.;{}<>=]{0,45}\b(?:ratings?|OVR)\b/gi)) {
    const said = m[0].replace(/\s+/g, ' ');
    if (!(CLAIMS[rel] || []).some(([ok]) => ok === said)) claims.push(`${rel}:${text.slice(0, m.index).split('\n').length}  ${said}`);
  }
}
assert.deepEqual(claims, [], `something new is said to move the rating:\n  ${claims.join('\n  ')}\nIf rules.js agrees, add it to CLAIMS with why. If not, don't say it.`); n++;
assert.deepEqual(found, [], `the old names are back:\n  ${found.join('\n  ')}\nUse ratingName(id) from lib/ratings/names.js.`); n++;

console.log(`rating names: ${n} checks passed`);
