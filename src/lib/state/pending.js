/**
 * The unsaved edit that outlives the page: what useVisionBoardState puts
 * in this device's storage when the app is hidden with a save still to
 * make, and what the next load reads back and merges in. See the note
 * above its use there for why it exists.
 *
 * It holds the WHOLE state, pictures included, because it becomes the
 * basis of a write. Pictures are also the heavy part, and since each
 * page can have its own background (December 2026) they are the likely
 * reason storage says no. An edit must not be lost to a wallpaper, so
 * when it does not fit:
 *   1. the pictures cache is dropped and it is tried again. That cache is
 *      a nicety: the cloud still has them, and the next save rewrites it
 *   2. then it is kept without the backgrounds, under a key of its own.
 *      On the way back in, the backgrounds are whatever the cloud holds,
 *      which a merge reads as "this device did not touch them".
 *
 * The second kind has its own key because a version of the app from
 * before it existed must never read one: a state with no `backgrounds`
 * would look to its merge like someone had deleted them.
 *
 * Storage is handed in, so this is pure enough for Node.
 */
export const PENDING_PREFIX = 'vb4_pending:';
export const PENDING_LITE_PREFIX = 'vb4_pending_lite:';

function put(store, key, body) {
  try { store.setItem(key, JSON.stringify(body)); return true; } catch { return false; }
}
function drop(store, key) {
  try { store.removeItem(key); } catch { /* nothing to do */ }
}

/** → 'full' · 'lite' · false. `free()` gives storage back what it can spare. Never throws. */
export function writePending(store, userId, { state, baseUpdatedAt = null, ts }, free = null) {
  if (!store || !userId || !state) return false;
  const full = { ts, baseUpdatedAt, state };
  const fits = () => put(store, PENDING_PREFIX + userId, full);
  let ok = fits();
  if (!ok && free) {
    try { free(); } catch { /* it could spare nothing */ }
    ok = fits();
  }
  if (ok) { drop(store, PENDING_LITE_PREFIX + userId); return 'full'; }
  const { backgrounds, ...light } = state;
  if (!backgrounds) return false;
  if (!put(store, PENDING_LITE_PREFIX + userId, { ts, baseUpdatedAt, state: light })) return false;
  // the full one still there is an older look at the same edits
  drop(store, PENDING_PREFIX + userId);
  return 'lite';
}

function read(store, key) {
  try {
    const parsed = JSON.parse(store.getItem(key) || 'null');
    // Same shape check the loader uses: a snapshot missing `profile` is
    // the partial-write shape and must never be replayed.
    if (parsed?.state && typeof parsed.state === 'object' && 'profile' in parsed.state) return parsed;
  } catch { /* unreadable is the same as absent */ }
  return null;
}

/**
 * The edit left behind, or null. `cloud` is the stored state it is about
 * to be merged with: a snapshot kept without the backgrounds takes them
 * from there.
 */
export function readPending(store, userId, cloud = null) {
  if (!store || !userId) return null;
  const full = read(store, PENDING_PREFIX + userId);
  const lite = read(store, PENDING_LITE_PREFIX + userId);
  if (!lite || (full && (full.ts || 0) >= (lite.ts || 0))) return full;
  const state = cloud?.backgrounds ? { ...lite.state, backgrounds: cloud.backgrounds } : lite.state;
  return { ...lite, state };
}

export function clearPending(store, userId) {
  if (!store || !userId) return;
  drop(store, PENDING_PREFIX + userId);
  drop(store, PENDING_LITE_PREFIX + userId);
}
