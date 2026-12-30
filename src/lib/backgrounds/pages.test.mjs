/** A picture per page: node src/lib/backgrounds/pages.test.mjs */
import assert from 'node:assert/strict';
import {
  pageKey, pictureOn, fxOn, sharedWith, withPicture, withoutPicture, withShared, withFx, classicKey, classicFxKey,
  picturesSize, fits, roomFor, pagesWithPictures, nameList, PAGE_LABEL, PICTURE_MAX, PICTURES_MAX,
} from './pages.js';
import { squeeze, PICTURE_STEPS } from './size.js';
import { GROUPS } from '../../design/console/shell/nav.js';
import { mergeState } from '../state/merge.js';
import { hasMeaningfulData } from '../state/meaningful.js';

let n = 0;
const eq = (a, b, m) => { assert.deepEqual(a, b, m); n++; };
const ok = (v, m) => { assert.ok(v, m); n++; };
const P = c => `data:image/webp;base64,${c}`;
const A = P('A'), B = P('B'), C = P('C');

// ── keys ──
{
  const keys = GROUPS.flatMap(g => g.tabs).map(t => pageKey(t.section, t.sub));
  eq(new Set(keys).size, keys.length, 'every tab of every section has a key of its own');
  for (const t of GROUPS.flatMap(g => g.tabs)) eq(PAGE_LABEL[pageKey(t.section, t.sub)], t.label, `${t.label} is called what its tab is called`);
  for (const r of ['hub', 'shop', 'habits', 'friends', 'leaderboard', 'settings', 'train', 'upgrade', 'holiday']) eq(pageKey(r, 'whatever'), r, `${r} is one page: its key is unchanged`);
  eq(pageKey('track'), 'track:calendar', 'a bare route is its first page');
  eq(pageKey('track', 'trackers'), 'track:calendar', 'classic calls the calendar trackers');
  eq(pageKey('track', 'diet'), 'track:diet');
  eq(pageKey('achievements', null), 'achievements:goals');
}

// ── what was saved before keeps showing where it did ──
{
  const old = { hub: A, track: B };
  for (const v of [null, 'calendar', 'trackers', 'diet', 'vitals']) eq(pictureOn(old, pageKey('track', v)).photo, B, `Track › ${v} still shows Track's picture`);
  eq(pictureOn(old, 'hub'), { photo: A, from: 'own', back: false }, 'the Hub has one key and one page');
  eq(pictureOn(old, 'shop').photo, null, 'and nothing appears where there was nothing');
  eq(pictureOn(undefined, 'track:diet'), { photo: null, from: null, back: false }, 'no pictures at all is fine');
  eq(fxOn({ track: { dim: 30, blur: 4 } }, 'track:vitals'), { dim: 30, blur: 4 }, 'its dim and blur come with it');
  eq(fxOn(undefined, 'track:vitals'), { dim: 0, blur: 0 });
}

// ── choosing is for this page only ──
{
  const S = { coins: 5, backgrounds: { track: A, hub: C } };
  const T = withPicture(S, 'track:diet', B);
  eq(T.backgrounds, { track: A, hub: C, 'track:diet': B }, 'one key is added and nothing else is touched');
  eq(S.backgrounds, { track: A, hub: C }, 'the state it was given is not changed');
  eq(T.coins, 5);
  eq(pictureOn(T.backgrounds, 'track:diet'), { photo: B, from: 'own', back: false });
  eq(pictureOn(T.backgrounds, 'track:calendar').photo, A, 'the calendar keeps the shared one');
  eq(sharedWith(T.backgrounds, 'track:vitals'), ['track:calendar'], 'who else shows the shared one: not Food any more');
  eq(nameList(sharedWith(S.backgrounds, 'track:diet')), 'Calendar and Vitals');
  eq(withPicture({}, 'track:diet', B).backgrounds, { 'track:diet': B }, 'the first picture an account ever has');
}

// ── removing works whoever's picture it is, and stays off the others' ──
{
  const S = { backgrounds: { track: A } };
  const off = withoutPicture(S, 'track:diet');
  eq(off.backgrounds, { track: A, 'track:diet': null }, 'a shared picture stays, and this page is marked as having none');
  eq(pictureOn(off.backgrounds, 'track:diet'), { photo: null, from: null, back: true });
  eq(pictureOn(off.backgrounds, 'track:calendar').photo, A, 'the calendar still has it');
  eq(withShared(off, 'track:diet').backgrounds, { track: A }, 'and it can be put back');
  eq(withShared(S, 'track:diet'), S, 'nothing to put back, nothing written');

  const own = withoutPicture({ backgrounds: { track: A, 'track:diet': B } }, 'track:diet');
  eq(pictureOn(own.backgrounds, 'track:diet').photo, null, 'removing its own does not uncover the shared one');
  eq(withoutPicture({ backgrounds: { 'track:diet': B } }, 'track:diet').backgrounds, {}, 'with nothing shared the key just goes');
  eq(withoutPicture({ backgrounds: { hub: A, shop: B } }, 'hub').backgrounds, { shop: B }, 'a one-page route is as it was');

  // a picture no page shows any more has been replaced everywhere: it is not carried about
  let R = { backgrounds: { track: A } };
  R = withPicture(R, 'track:diet', B); R = withPicture(R, 'track:vitals', C);
  eq(R.backgrounds.track, A, 'still behind the calendar');
  R = withoutPicture(R, 'track:calendar');
  eq(R.backgrounds, { 'track:diet': B, 'track:vitals': C }, 'now behind nothing: dropped, marker and all');
}

// ── Money is the owner's: its page is never named to anyone else, nor kept for them ──
{
  const S = { backgrounds: { achievements: A } };
  eq(sharedWith(S.backgrounds, 'achievements:goals'), [], 'nobody else shares it, as far as they can see');
  eq(sharedWith(S.backgrounds, 'achievements:goals', { isOwner: true }), ['achievements:savings']);
  eq(withoutPicture(S, 'achievements:goals').backgrounds, {}, 'so removing it removes it');
  eq(withoutPicture(S, 'achievements:goals', { isOwner: true }).backgrounds, { achievements: A, 'achievements:goals': null });
  eq(pagesWithPictures({ 'achievements:savings': A, hub: B }), ['hub']);
}

// ── classic: a whole section at a time, on the same data ──
{
  const S = { backgrounds: { track: A } };
  const k = classicKey(S.backgrounds, 'track:diet');
  eq(k, 'track', 'classic sets the section');
  eq(withPicture(S, k, B).backgrounds, { track: B });
  eq(withoutPicture(S, k).backgrounds, {}, 'and removes it from the section');
  const T = { backgrounds: { track: A, 'track:diet': B } };
  eq(pictureOn(T.backgrounds, pageKey('track', 'diet')).photo, B, 'a photo put on Food in the new design shows on classic’s Diet tab');
  eq(classicKey(T.backgrounds, 'track:diet'), 'track:diet', 'and there it is that one the button means');
  eq(classicKey(T.backgrounds, 'track:calendar'), 'track');
  eq(withPicture({ backgrounds: { track: A, 'track:diet': null } }, 'track', B).backgrounds, { track: B }, 'a new section picture shows on every page of it');
  eq(withPicture({ backgrounds: { track: A, 'track:diet': C } }, 'track', B).backgrounds, { track: B, 'track:diet': C }, 'except one with its own');
  eq(classicFxKey({ backgrounds: { track: A }, bgFx: { 'track:diet': { dim: 9 } } }, 'track:diet'), 'track:diet');
  eq(classicFxKey({ backgrounds: { track: A } }, 'track:diet'), 'track');
  eq(withFx({ bgFx: { hub: { dim: 5, blur: 0 } } }, 'track:diet', { dim: 20 }).bgFx, { hub: { dim: 5, blur: 0 }, 'track:diet': { dim: 20, blur: 0 } });
}

// ── room ──
{
  const big = 'x'.repeat(400_000), one = 'x'.repeat(PICTURE_MAX);
  let S = { backgrounds: {} };
  const pages = GROUPS.flatMap(g => g.tabs).filter(t => !t.owner).map(t => pageKey(t.section, t.sub));
  for (const k of ['hub', 'settings', ...pages]) { ok(fits(S, k, one), `${k} has room`); S = withPicture(S, k, one); }
  ok(picturesSize(S.backgrounds) <= PICTURES_MAX, 'every page there is can have one');
  const heavy = { backgrounds: { hub: big, track: big, shop: big, habits: big, friends: big } };   // saved before: 2 MB
  ok(!roomFor(heavy, 'settings'), 'an account that is over cannot add');
  ok(roomFor(heavy, 'hub'), 'but can replace one, which makes it smaller');
  ok(!fits(heavy, 'track:diet', one), 'its own beside a shared one is adding');
  eq(picturesSize({ hub: A, 'track:diet': null }), A.length, 'a page with none weighs nothing');
  eq(pagesWithPictures({ hub: A, shop: big, 'track:diet': null }, 'habits'), ['shop', 'hub'], 'biggest first');
  eq(pagesWithPictures({ track: big, hub: A, 'track:diet': A }, 'settings'), ['hub', 'track:diet', 'track:calendar', 'track:vitals'], 'a shared one last, by the pages that show it');
  eq(nameList(['hub']), 'Hub'); eq(nameList([]), ''); eq(nameList(['hub', 'shop', 'habits']), 'Hub, Rewards and Habits');
}

// ── squeezing ──
{
  const enc = (e, q) => `data:image/webp;base64,${'x'.repeat(Math.round(e * q * 200))}`;
  const seen = [];
  const out = squeeze((e, q) => { seen.push(e); return enc(e, q); }, PICTURE_MAX);
  ok(out.length <= PICTURE_MAX, 'steps down until it fits');
  ok(seen.length < PICTURE_STEPS.length && seen[0] === 1600, 'and no further than it has to');
  ok(squeeze(() => A, PICTURE_MAX) === A, 'one that fits at once is left at its best');
  const stubborn = squeeze((e, q) => enc(e * 10, q), PICTURE_MAX);
  eq(stubborn.length, enc(8000, PICTURE_STEPS.at(-1)[1]).length, 'one that never fits comes back at its smallest');
  eq(squeeze(() => null, PICTURE_MAX), null); eq(squeeze(() => 'data:,', PICTURE_MAX), null, 'a canvas that gave nothing');
}

// ── two devices, and the wipe guard ──
{
  const base = { backgrounds: { track: A } };
  const phone = withPicture(base, 'track:diet', B), desk = withPicture(base, 'track:vitals', C);
  eq(mergeState(base, phone, desk).state.backgrounds, { track: A, 'track:diet': B, 'track:vitals': C }, 'two pages set on two devices both survive');
  eq(mergeState(base, withoutPicture(base, 'track:diet'), desk).state.backgrounds, { track: A, 'track:diet': null, 'track:vitals': C }, 'taken off on one, set on the other');
  eq(mergeState(base, { backgrounds: { ...base.backgrounds } }, phone).state.backgrounds, phone.backgrounds, 'a device that touched nothing takes the other’s');
  ok(hasMeaningfulData({ backgrounds: { 'track:diet': B } }), 'a page’s picture alone is data the wipe guard protects');
}
console.log(`backgrounds: ${n} checks passed`);
