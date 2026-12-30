/**
 * A background picture per page: which key a page keeps its picture
 * under, what it shows, and what choosing or removing one writes.
 * Pure — no React, no DOM.
 *
 * The pictures live where they always have, `S.backgrounds`, with their
 * dim and blur beside them in `S.bgFx`. Until December 2026 both were
 * keyed by route alone, and a route can hold several pages: Calendar,
 * Food and Vitals are all 'track'. So a photo put on Food was on the
 * Calendar too.
 *
 *   'track'        the picture the whole route shares — what every
 *                  existing account has, and what classic still writes
 *   'track:diet'   that one page's own. New keys, inside the same two
 *                  objects, so older app versions carry them untouched
 *   null           this page has none, although its route has one
 *
 * A page shows its own picture, and its route's when it has none. So
 * nothing saved before moves until its owner changes it. A route with a
 * single page (Hub, Rewards, Habits, League, Settings…) has one key, the
 * route, exactly as before.
 */

/** Routes that hold more than one page, with the pages each design's tabs open. The first is the default. */
const VIEWS = Object.freeze({
  track: Object.freeze(['calendar', 'diet', 'vitals']),
  achievements: Object.freeze(['goals', 'savings']),
});
/** Classic's name for the calendar tab. */
const ALIAS = Object.freeze({ trackers: 'calendar' });
/** Pages only the owner is shown (lib/money/gate.js). They are never named to anyone else. */
const OWNER_PAGES = new Set(['achievements:savings']);

export const PAGE_LABEL = Object.freeze({
  hub: 'Hub',
  'track:calendar': 'Calendar', 'track:diet': 'Food', 'track:vitals': 'Vitals',
  'achievements:goals': 'Goals', 'achievements:savings': 'Money',
  shop: 'Rewards', habits: 'Habits', friends: 'People', leaderboard: 'League',
  holiday: 'Trips', settings: 'Settings', train: 'Train', upgrade: 'Upgrade',
  // the whole route: only ever a picture its pages share
  track: 'Track', achievements: 'Goals',
});

const has = (o, k) => !!o && Object.prototype.hasOwnProperty.call(o, k);
const pic = (backgrounds, k) => (has(backgrounds, k) && typeof backgrounds[k] === 'string' && backgrounds[k] ? backgrounds[k] : null);

/** The key a page keeps its picture under: 'track:diet', or the route itself where a route is one page. */
export function pageKey(route, view = null) {
  const views = VIEWS[route];
  if (!views) return route || 'hub';
  const v = ALIAS[view] || view;
  return `${route}:${views.includes(v) ? v : views[0]}`;
}

export const routeOfPage = key => String(key || '').split(':')[0];

/**
 * What a page shows:
 *   photo  the picture, or null
 *   from   'own' · 'shared' (its route's) · null (none)
 *   back   the route's picture is there to be had, and this page is not showing it
 */
export function pictureOn(backgrounds, key) {
  const route = routeOfPage(key);
  const shared = pic(backgrounds, route);
  if (key === route) return { photo: shared, from: shared ? 'own' : null, back: false };
  const own = pic(backgrounds, key);
  if (own) return { photo: own, from: 'own', back: false };
  if (has(backgrounds, key)) return { photo: null, from: null, back: !!shared };   // taken off here
  return { photo: shared, from: shared ? 'shared' : null, back: false };
}

/** Dim and blur go with the page the same way: its own, or its route's. */
export function fxOn(bgFx, key) {
  const fx = (has(bgFx, key) && bgFx[key]) || (bgFx || {})[routeOfPage(key)] || null;
  return { dim: 0, blur: 0, ...(fx || {}) };
}

/** The other pages showing the same shared picture as `key` does or could, by key. */
export function sharedWith(backgrounds, key, { isOwner = false } = {}) {
  const route = routeOfPage(key);
  if (!VIEWS[route] || !pic(backgrounds, route)) return [];
  return VIEWS[route].map(v => `${route}:${v}`)
    .filter(k => k !== key && (isOwner || !OWNER_PAGES.has(k)) && !has(backgrounds, k));
}

/**
 * Drop a shared picture no page shows any more: every page it was behind
 * has been given its own or had it taken off, so it has been replaced
 * everywhere and would only be carried about. The markers go with it.
 */
function tidy(bgs, route, opts) {
  if (!VIEWS[route] || !pic(bgs, route)) return bgs;
  const pages = VIEWS[route].map(v => `${route}:${v}`).filter(k => opts.isOwner || !OWNER_PAGES.has(k));
  if (pages.some(k => !has(bgs, k))) return bgs;
  delete bgs[route];
  for (const k of pages) if (!pic(bgs, k)) delete bgs[k];
  return bgs;
}

/**
 * Where classic writes. Classic's button has always set the picture for
 * the whole section, and still does; but where the page in front of you
 * has its own, it is that one you mean.
 */
export const classicKey = (backgrounds, key) => (pic(backgrounds, key) ? key : routeOfPage(key));
/** The same for dim and blur: the ones in front of you are the ones the sliders move. */
export const classicFxKey = (S, key) => (has(S.bgFx, key) ? key : classicKey(S.backgrounds, key));

/** S with `photo` behind the page `key` (or, from classic, behind a whole route). */
export function withPicture(S, key, photo, opts = {}) {
  const bgs = { ...(S.backgrounds || {}), [key]: photo };
  const route = routeOfPage(key);
  if (key === route && VIEWS[route]) {
    // a whole section's picture: pages that had only turned the last one off show the new one
    for (const v of VIEWS[route]) if (has(bgs, `${route}:${v}`) && !pic(bgs, `${route}:${v}`)) delete bgs[`${route}:${v}`];
  }
  return { ...S, backgrounds: tidy(bgs, route, opts) };
}

/**
 * S with nothing behind the page `key`. A picture the page shares stays
 * on the others: this page is marked as having none instead.
 */
export function withoutPicture(S, key, opts = {}) {
  const bgs = { ...(S.backgrounds || {}) };
  const route = routeOfPage(key);
  if (key !== route && pic(bgs, route)) bgs[key] = null;
  else {
    delete bgs[key];
    // the whole section's went: its "none here" marks mean nothing without it
    if (key === route) for (const v of VIEWS[route] || []) if (has(bgs, `${route}:${v}`) && !pic(bgs, `${route}:${v}`)) delete bgs[`${route}:${v}`];
  }
  return { ...S, backgrounds: tidy(bgs, route, opts) };
}

/** S with the page showing its route's picture again. */
export function withShared(S, key) {
  if (!pictureOn(S.backgrounds, key).back) return S;
  const bgs = { ...S.backgrounds };
  delete bgs[key];
  return { ...S, backgrounds: bgs };
}

/** S with the page's dim and blur set. From classic, `key` is classicFxKey's. */
export function withFx(S, key, fx) {
  return { ...S, bgFx: { ...(S.bgFx || {}), [key]: { dim: 0, blur: 0, ...fx } } };
}

/* ── How much room pictures may take ──
 *
 * They are data URLs inside the one JSON state, which is downloaded when
 * the app opens and written back whole after an edit, and copied into
 * this device's storage (about 5 million characters) up to twice over:
 * the pictures cache and the unsaved-edit snapshot. So a new picture is
 * squeezed to about 120 kB (size.js) and they may take 1.5 MB between
 * them, which is one for every page there is. What is already saved is
 * never squeezed again or taken away: an account that is over can still
 * replace and remove, and only adding waits.
 */
export const PICTURE_MAX = 120_000;
export const PICTURES_MAX = 1_500_000;

export const picturesSize = backgrounds => Object.keys(backgrounds || {}).reduce((n, k) => n + (pic(backgrounds, k) || '').length, 0);

/** May `photo` go behind `key`? Always, if the pictures end up no bigger than they are. */
export function fits(S, key, photo, opts = {}) {
  const now = picturesSize(S.backgrounds);
  const next = picturesSize(withPicture(S, key, photo, opts).backgrounds);
  return next <= PICTURES_MAX || next <= now;
}

/** Is there room for one more ordinary picture behind `key`? What the sheet asks before you go and find one. */
export function roomFor(S, key, opts = {}) {
  return fits(S, key, 'x'.repeat(PICTURE_MAX), opts);
}

/**
 * Where room can be made, by page, `key` itself left out: pages with a
 * picture of their own, biggest first, then pages sharing one (that goes
 * only when the last of them lets it go).
 */
export function pagesWithPictures(backgrounds, key = null, { isOwner = false } = {}) {
  const seen = k => isOwner || !OWNER_PAGES.has(k);
  const all = Object.keys(backgrounds || {}).filter(k => pic(backgrounds, k) && PAGE_LABEL[k]);
  const own = all.filter(k => !VIEWS[k]).sort((a, b) => backgrounds[b].length - backgrounds[a].length);
  const shared = all.filter(k => VIEWS[k]).flatMap(r => VIEWS[r].map(v => `${r}:${v}`).filter(k => !has(backgrounds, k)));
  return [...own, ...shared].filter(k => k !== key && seen(k));
}

/** "Calendar", "Calendar and Food", "Hub, Calendar and Food". */
export function nameList(keys, max = 4) {
  const names = [...new Set(keys.map(k => PAGE_LABEL[k]).filter(Boolean))].slice(0, max);
  return names.length < 2 ? names[0] || '' : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
}
