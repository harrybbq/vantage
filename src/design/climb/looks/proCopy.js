/**
 * What the climb's Pro sheet says, as pure functions.
 *
 * The console's paywallCopy.js still owns what both designs say the same
 * way (which cap was hit, the side-by-side table, who gives refunds). This
 * file owns what the climb says differently: it leads with the thing the
 * person came for, and it says plainly where Pro is sold. `sale` is
 *   'none'   nowhere yet, which is today
 *   'apps'   in the phone apps, and this is the web
 *   'here'   in this app's store
 *
 * No price appears here. Prices come from the store product
 * (lib/billing/renewalWording.js), and the one exception, the friends'
 * test, is lib/billing/priceTest.js. proCopy.test.mjs pins the wording.
 */
import { resolveCapKey, compareRows, headline, questions, numberWord } from '../../console/sweep/paywallCopy.js';

const NTH = ['', 'first', 'second', 'third', 'fourth', 'fifth', 'sixth', 'seventh', 'eighth', 'ninth', 'tenth', 'eleventh', 'twelfth'];
/** What they were in the middle of adding: "a sixth", "an eleventh", "another". */
export const aNth = n => (NTH[n] ? `${n === 8 || n === 11 ? 'an' : 'a'} ${NTH[n]}` : 'another');

/** The things a person makes, and what the sheet calls one of them. */
const THINGS = { habits: 'habit', trackers: 'tracker', achievements: 'goal', holidays: 'trip', links: 'link', shopItems: 'reward' };
const NOT_YET = 'Pro isn’t on sale yet.', WHERE = { none: NOT_YET, apps: 'Pro is bought in the iPhone and Android apps.', here: '' };

const GAINS = 'Six more whole looks, a pair of your own, and no limits on what you track.';

/** 'paywall:look:crimson' → 'crimson', 'paywall:look:own' → 'own', anything else → null. */
export const lookAsked = openId => (/^paywall:look:(\w+)$/.exec(String(openId || '')) || [])[1] || null;

/**
 * The top of the sheet: { kind, capKey, tag, title, sub }.
 *   kind     'look' · 'own' · 'cap' · 'general' · 'pro' (they have it)
 *   lookName the name of the look asked for
 *   count    how many of the capped thing there are now
 */
export function proHead({ openId, caps, hasPro = false, count = null, sale = 'none', lookName = '' }) {
  const capKey = resolveCapKey(openId, caps), base = headline(capKey, caps, { hasPro, count });
  if (hasPro) return { kind: 'pro', capKey, tag: '', title: 'You have Pro', sub: base.sub };
  const look = lookAsked(openId), now = WHERE[sale], said = now && ` ${now}`;
  if (look === 'own') return { kind: 'own', capKey, tag: '', title: 'Your own pair of colours', sub: `One colour dyes the app, the other marks the top step. It comes with Pro.${said}` };
  if (look && lookName) return { kind: 'look', capKey, tag: '', title: `Keep ${lookName}`, sub: now ? `${now} ${lookName} is free to wear until midnight, as often as you like.` : GAINS };
  const cap = caps[capKey], thing = THINGS[capKey];
  if (cap && !cap.feature) {
    const n = Math.max(cap.limit, Number(count) || 0);
    return {
      kind: 'cap', capKey, tag: base.tag.replace('holiday', 'trip').replace('achievements', 'goals').replace('shopping items', 'rewards').replace('link widgets', 'links'),
      title: thing ? `${capKey === 'achievements' ? 'Set' : capKey === 'holidays' ? 'Plan' : 'Add'} ${aNth(n + 1)} ${thing}` : base.title,
      sub: !now || capKey === 'aiScans' ? base.sub.replace(/Free holds (\S+) link widgets/, 'Free holds $1 links') : `${base.sub.split('. ')[0]}. ${now} Taking one away makes room for another.`,
    };
  }
  if (['widgets', 'widgetSizes', 'ourApps', 'friends'].includes(capKey)) return { kind: 'general', capKey, tag: '', title: base.title, sub: `${base.sub}${said}` };
  return { kind: 'general', capKey, tag: '', title: 'Make it look like yours', sub: `${GAINS}${said}` };
}

const ROWS = [['habits', 'Habits running at once'], ['trackers', 'Trackers'], ['achievements', 'Goals'], ['holidays', 'Trips'], ['links', 'Links on your Hub'], ['shopItems', 'Rewards on your list']];
/** What free holds against Pro's "No limit", the one they met first at the top. Links and rewards only appear when they are the one. */
export function limitRows(caps, hitKey, friendCap) {
  const rows = ROWS.filter(([k]) => caps[k] && (!['links', 'shopItems'].includes(k) || k === hitKey)).map(([key, label]) => ({ key, label, free: caps[key].limit, hit: key === hitKey }));
  rows.push({ key: 'friends', label: 'Friends', free: friendCap, hit: hitKey === 'friends' });
  return [...rows.filter(r => r.hit), ...rows.filter(r => !r.hit)];
}

/** Free is never smaller than this says. */
export const staysFree = friendCap => [
  'Every section, both themes, three looks',
  `${numberWord(friendCap).replace(/^./, c => c.toUpperCase())} friends, messages and the league`,
  'Logging food by search or barcode',
  'All of your history, and a copy of it',
];

/** The table's rows in the climb's words. The morning brief is left out: this design doesn't show one yet. */
export function sideBySide(caps, hitKey) {
  const WORD = { accents: 'Whole looks', achievements: 'Goals', holidays: 'Trips', shopItems: 'Rewards', links: 'Links', habits: 'Habits running at once' };
  return compareRows(caps, hitKey).filter(r => r.key !== 'brief').map(r => ({ ...r, label: WORD[r.key] || r.label, pro: r.pro === 'Unlimited' ? 'No limit' : r.pro }));
}

/** The five questions, answered by what the app does today. */
export function proQuestions(store, sold) {
  const [stop, cancel, refund, rating] = questions(store);
  return [
    stop,
    { q: 'What happens to my look if I stop?', a: 'You keep the one you are wearing. Change it, and choosing it again needs Pro. The three free looks, and any you have earned, are always there.' },
    sold ? cancel : { q: 'How do I cancel?', a: `There is nothing to cancel: ${NOT_YET} When it is, you will be able to cancel any time in the App Store or Google Play.` },
    sold ? refund : { q: 'Can I get a refund?', a: 'Nothing can be bought yet. When it can, payments will go through Apple or Google, and refunds will be theirs to give.' },
    { q: rating.q, a: 'No. Free and Pro follow the same rules, and rating points and league places are never for sale.' },
  ];
}
