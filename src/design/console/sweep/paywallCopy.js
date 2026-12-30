/**
 * What the console paywall says, as pure functions of FREE_CAPS.
 *
 * Pure on purpose (no React, no hooks): FREE_CAPS lives in
 * hooks/useTierLimits.js, which imports React context, so the caller
 * passes the caps in and paywallCopy.test.mjs pins the wording with a
 * fixture. Nothing here quotes a price — prices come from the store
 * product only (lib/billing/renewalWording.js).
 *
 * The tier line (CLAUDE.md): both themes are free; Pro is limits,
 * customisation and the wider widget set. The table says exactly that.
 */

/** Feature entries with their own wording that are not FREE_CAPS keys. */
export const FEATURE_KEYS = ['widgetSizes', 'widgets', 'friends'];

/** Which cap the sheet is about. Unknown ids (a bare `paywall:`) read as the generic entry. */
export function resolveCapKey(openId, caps) {
  if (typeof openId !== 'string' || !openId.startsWith('paywall:')) return null;
  const key = openId.slice('paywall:'.length);
  return (caps && caps[key]) || FEATURE_KEYS.includes(key) ? key : 'generic';
}

/** Is the sheet open at all? */
export const isPaywallId = openId => typeof openId === 'string' && openId.startsWith('paywall:');

const cap1 = s => (s ? s.charAt(0).toUpperCase() + s.slice(1) : s);

/** Singular of a cap label for the headline ("habit", "tracker"). */
function noun(label) {
  return String(label || '').replace(/^active /, '').replace(/ widgets$/, ' widget').replace(/s$/, '');
}

// Numeric caps whose Pro side is NOT unlimited. AI scans keep a fair
// daily limit on Pro (netlify/lib/aiQuota) — never claim "Unlimited".
const PRO_SIDE = { aiScans: 'Fair daily limit' };

// Row labels where the cap's own label reads wrong in a table.
const ROW_LABEL = { holidays: 'Holidays', aiScans: 'AI food scans a week' };

// Table order: the caps people hit most, first.
const ORDER = ['trackers', 'habits', 'achievements', 'shopItems', 'links', 'holidays', 'aiScans'];

/**
 * The free-vs-Pro rows. Every numeric cap in FREE_CAPS becomes a row
 * (feature gates like ourApps/generic do not); then the three
 * customisation lines that aren't caps. Themes are listed as free on
 * both sides on purpose.
 *   [{ key, label, free, pro, hit }]
 */
export function compareRows(caps, hitKey = null) {
  const numeric = Object.entries(caps || {})
    .filter(([, c]) => c && !c.feature && Number.isFinite(c.limit))
    .sort(([a], [b]) => {
      const ia = ORDER.indexOf(a), ib = ORDER.indexOf(b);
      return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib);
    })
    .map(([key, c]) => ({
      key,
      label: ROW_LABEL[key] || cap1(c.label),
      free: String(c.limit),
      pro: PRO_SIDE[key] || 'Unlimited',
      hit: key === hitKey,
    }));
  return [
    ...numeric,
    { key: 'widgets', label: 'Widget set and sizes', free: 'Core, standard size', pro: 'Full, all sizes', hit: hitKey === 'widgets' || hitKey === 'widgetSizes' },
    // Accents: 3 free, 6 more with Pro and a colour of your own. The 6
    // earned by prestige are earned on both sides; Pro never includes them.
    { key: 'accents', label: 'Accent colours', free: '3 + 6 by prestige', pro: '9 + your own, 6 by prestige', hit: false },
    { key: 'brief', label: "Today's brief", free: '–', pro: 'Every morning', hit: false },
    { key: 'themes', label: 'Themes', free: 'Both', pro: 'Both', hit: false },
  ];
}

/**
 * The top of the sheet for the cap that opened it:
 *   { tag, title, sub }
 * `tag` is the plain fact beside the Pro mark ("You've used all 5 free
 * habits"). The title and sub lead with what Pro gives for the thing the
 * person was doing (the paywall video's first move: the result, not the
 * limit), and say only what the code does. What stays free has its own
 * line lower down (FREE_STAYS), so the subs don't repeat it.
 * `count` (App passes it alongside the id) is how many exist now. Exactly
 * at the cap the tag says "5 of 5"; without a count, or over the cap (a
 * lapsed Pro account keeps what it made), it says "all N", true either way.
 */
export function headline(capKey, caps, { hasPro = false, count = null } = {}) {
  const cap = (caps && caps[capKey]) || null;
  if (hasPro) {
    return { tag: 'Pro is active', title: "You're already on Pro", sub: 'Manage your subscription in Settings.' };
  }
  if (!cap || cap.feature) {
    if (capKey === 'widgetSizes') {
      return { tag: 'A Pro extra', title: 'Build the Hub you want to open', sub: 'Every widget works at its standard size for free. Pro makes them wider and taller.' };
    }
    if (capKey === 'widgets') {
      return { tag: 'A Pro extra', title: 'Build the Hub you want to open', sub: 'The core widgets stay free. Pro adds the wider set, at any size.' };
    }
    if (capKey === 'friends') {
      return { tag: 'Vantage Pro', title: 'More with your friends', sub: 'Friends, messages and your league stay free. Pro raises the limits and opens customisation.' };
    }
    if (capKey === 'ourApps') {
      return { tag: 'A Pro extra', title: 'Our Apps are part of Pro', sub: 'Add FloorplanStudio and the rest to your Hub.' };
    }
    return { tag: 'Vantage Pro', title: 'Room for everything you’re working on', sub: 'No limits on what you track, the Hub your way, your own colours, and a brief to start each day.' };
  }
  const n = cap.limit;
  if (capKey === 'aiScans') {
    return { tag: `You've used ${n} of ${n} this week`, title: 'Scan more plates with AI', sub: 'Barcode and text search are never limited. Pro lifts the weekly AI scan limit to a fair daily one.' };
  }
  const one = noun(cap.label);
  const w = numberWord(n);
  const OUTCOME = {
    habits: ['Keep every habit you’re building', `Free runs ${w} habits at once. Pro runs as many as you keep going.`],
    trackers: ['Track everything you’re working on', `Free tracks ${w} things. Pro tracks as many as you like.`],
    achievements: ['Room for every goal', `Free holds ${w} goals. Pro holds as many as you set.`],
    shopItems: ['Every reward you’re saving for', `Free keeps ${w} on your list. Pro keeps them all.`],
    links: ['Every link on your Hub', `Free holds ${w} link widgets. Pro holds as many as you add.`],
    holidays: ['Plan every trip', n === 1 ? 'Free plans one trip at a time. Pro plans as many as you like.' : `Free plans ${w} trips. Pro plans as many as you like.`],
  };
  const [title, sub] = OUTCOME[capKey]
    || [n === 1 ? `Plan more than one ${one}` : `Add more than ${w} ${cap.label}`, 'Pro raises the limits and opens customisation.'];
  return {
    tag: n === 1 ? `You've used your free ${one}`
      : count === n ? `You've used ${n} of ${n} free ${cap.label}`
      : `You've used all ${n} free ${cap.label}`,
    title,
    sub,
  };
}

/** Under "What changes": free is never smaller than this says. */
export const FREE_STAYS = 'Both themes, every section, friends and the league, and logging food by search or barcode. Your rating counts the same on Free and Pro.';

// Caps that are lists of things a person makes: the first "What changes"
// row speaks for all of them, naming the one that was hit.
const LIST_ROW = {
  links: ['Every link on your Hub', c => `Free stops at ${c.links?.limit} link widgets`],
  holidays: ['Every trip you plan', c => `Free plans ${c.holidays?.limit} at a time`],
  shopItems: ['Every reward on your list', c => `Free stops at ${c.shopItems?.limit}`],
};

/**
 * "What changes" with Pro, as outcomes, the row for the thing that was
 * hit first and marked:
 *   [{ key, icon, title, sub, hit }]
 * The iPhone calendar row shows only on iOS, where it exists. Every row
 * is true of the code: limits from FREE_CAPS, the widget set and sizes,
 * the morning brief (useDailyBrief, Pro only), accents (9 + your own).
 */
export function gains(caps, hitKey = null, { platform = 'web' } = {}) {
  const c = caps || {};
  const list = LIST_ROW[hitKey];
  const limits = list
    ? { key: 'limits', icon: 'square-check-big', title: list[0], sub: list[1](c) }
    : { key: 'limits', icon: 'square-check-big', title: 'Every habit, tracker and goal', sub: `Free stops at ${c.habits?.limit} habits, ${c.trackers?.limit} trackers and ${c.achievements?.limit} goals` };
  const rows = [
    { ...limits, hit: ['habits', 'trackers', 'achievements', 'links', 'holidays', 'shopItems'].includes(hitKey) },
    { key: 'widgets', icon: 'layout-grid', title: 'Your Hub, your way', sub: 'Every widget, at any size', hit: ['widgets', 'widgetSizes', 'ourApps'].includes(hitKey) },
    { key: 'brief', icon: 'sun', title: 'A brief each morning', sub: 'What to focus on, what to watch, one small step', hit: false },
    { key: 'accents', icon: 'palette', title: 'Your colours', sub: 'Nine accents and one of your own', hit: false },
  ];
  if (hitKey === 'aiScans') rows.unshift({ key: 'aiScans', icon: 'camera', title: 'More AI food scans', sub: `A fair daily limit instead of ${c.aiScans?.limit} a week`, hit: true });
  if (platform === 'ios') rows.push({ key: 'calendar', icon: 'calendar-days', title: 'Your iPhone calendar in Track', sub: 'Read on your phone, never stored', hit: false });
  return [...rows.filter(r => r.hit), ...rows.filter(r => !r.hit)];
}

/**
 * The questions people ask before paying, each answered by what the app
 * does today. `store` is storeName(platform) ("the App Store").
 *   [{ q, a }]
 */
export function questions(store = 'the App Store or Google Play') {
  const who = store === 'the App Store' ? 'Apple' : store === 'Google Play' ? 'Google' : 'Apple or Google';
  return [
    { q: 'What happens to my things if I stop?', a: 'Nothing is deleted. Every habit, tracker and goal you made stays, and you can keep using it. Past a free limit you just can’t add another until you’re back under it.' },
    { q: 'How do I cancel?', a: `Any time, in ${store} under Subscriptions. Settings › Subscription takes you there.` },
    { q: 'Can I get a refund?', a: `Payments go through ${who}, so refunds are theirs to give. You ask them from your purchase history.` },
    { q: 'Does Pro change my rating?', a: 'No. Your rating counts what you do, the same on Free and Pro.' },
    { q: 'What does the morning brief read?', a: 'Your own logs. It uses AI only after you’ve agreed to AI features; until then it is worked out on your phone. Nothing you log is used for advertising or sold.' },
  ];
}

/**
 * A short strip of the person's own counts for the top of the sheet:
 * the thing that was hit first, then the others they have, then the days
 * they've logged. Read from S, nothing stored. ['5 habits', '41 days logged']
 */
export function ownCounts(S, capKey = null) {
  if (!S || typeof S !== 'object') return [];
  const len = v => (Array.isArray(v) ? v.length : 0);
  const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
  const items = {
    habits: plural(len(S.habits), 'habit', 'habits'),
    trackers: plural(len(S.trackers), 'tracker', 'trackers'),
    achievements: plural(len(S.achievements), 'goal', 'goals'),
    widgets: plural(len(S.hubGrid?.items), 'widget on your Hub', 'widgets on your Hub'),
    holidays: plural(len(S.holidays), 'trip', 'trips'),
    shopItems: plural(len(S.shopItems), 'reward', 'rewards'),
  };
  const has = { habits: len(S.habits), trackers: len(S.trackers), achievements: len(S.achievements), widgets: len(S.hubGrid?.items), holidays: len(S.holidays), shopItems: len(S.shopItems) };
  const first = capKey === 'widgetSizes' || capKey === 'ourApps' ? 'widgets' : capKey;
  const order = [first, 'habits', 'trackers', 'achievements'].filter((k, i, a) => k && items[k] && has[k] > 0 && a.indexOf(k) === i);
  const out = order.slice(0, 2).map(k => items[k]);
  const logs = S.logs && typeof S.logs === 'object' ? S.logs : {};
  const days = Object.values(logs).filter(d => d && typeof d === 'object' && Object.values(d).some(v => v === true || (typeof v === 'number' && v > 0))).length;
  if (days > 0) out.push(plural(days, 'day logged', 'days logged'));
  return out;
}

const WORDS = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'];
/** "five" for 5; numerals from 11 up. */
export function numberWord(n) {
  return Number.isInteger(n) && n >= 0 && n <= 10 ? WORDS[n] : String(n);
}
