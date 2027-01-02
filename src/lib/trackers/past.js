/**
 * What a tracker was, for the days it was that.
 *
 * A day already lived is judged by what the tracker asked then. Three things
 * change that later, and each used to rewrite every day behind it: a new
 * target (edit.js), a new auto-fill rule (autoLog.js), and removing it. So:
 *
 *   tracker.earlier   [{ to, dailyGoal, weeklyTarget, auto?, days? }], oldest
 *                     first: how it stood up to and including the day `to`.
 *                     `auto` is there when it had a rule, `days` when it was
 *                     for some days of the week only (days.js).
 *   S.removedTrackers { [id]: { type, category, dailyGoal, auto?, earlier?, at } }
 *                     a tracker taken away with days on it. No name, no
 *                     colour: only what those days are judged by. Without it a
 *                     day that missed its target read as one that was kept.
 *
 * Both are additive and neither is ever read as something to show. One
 * removed before this was written has no record and is treated as it was. A
 * tracker that is there wins over a record of it, so putting one back, or a
 * merge that keeps it, counts nothing twice.
 *
 * Pure, and imports nothing: autoLog.js, edit.js and the rating all read it.
 */
const isObj = v => !!v && typeof v === 'object' && !Array.isArray(v);
const pad = n => String(n).padStart(2, '0');

/** 'YYYY-MM-DD' moved by `n` days, by the calendar. */
export function shiftDay(iso, n) {
  const [y, m, d] = String(iso).split('-').map(Number);
  const at = new Date(Date.UTC(y, m - 1, d + n));
  return `${at.getUTCFullYear()}-${pad(at.getUTCMonth() + 1)}-${pad(at.getUTCDate())}`;
}

/** An id that can be one: anything else in a list is not a tracker. */
const isId = v => typeof v === 'string' || typeof v === 'number';
/** An auto-fill rule and nothing else about it, or null. */
const ruleIn = a => (isObj(a) && a.source ? { source: a.source, threshold: a.threshold ?? null } : null);
const sameRule = (a, b) => (a && a.source) === (b && b.source) && (a && a.threshold) === (b && b.threshold);

/**
 * `earlier`, with how the tracker stands now written down as what applied up
 * to yesterday. Call it before changing anything a day is judged by. Changed
 * twice in a day, the first call already said what yesterday had.
 */
export function keepPast(t, today) {
  const to = shiftDay(today, -1), earlier = Array.isArray(t.earlier) ? t.earlier : [];
  const last = earlier[earlier.length - 1];
  if (last && last.to >= to) return earlier;
  const auto = ruleIn(t.auto), days = Array.isArray(t.days) && t.days.length ? t.days : null;
  return [...earlier, { to, dailyGoal: t.dailyGoal || null, weeklyTarget: t.weeklyTarget || null, ...(auto ? { auto } : null), ...(days ? { days } : null) }];
}

/**
 * The tracker with this auto-fill rule, or with none (null), which it then
 * remembers was the person's choice (`autoOff`: see applyStepRules).
 */
export function withRule(t, auto, today) {
  const had = ruleIn(t.auto), next = ruleIn(auto);
  if (sameRule(had, next) && (next ? !t.autoOff : !!t.autoOff)) return t;
  const { auto: _auto, autoOff: _off, ...rest } = t;
  return {
    ...rest,
    ...(had && !sameRule(had, next) ? { earlier: keepPast(t, today) } : null),
    ...(next ? { auto: { ...auto } } : { autoOff: true }),
  };
}

/**
 * The rule that filled in a cell marked `source` on `day`: the one in force,
 * or, since a new rule also fills in the days just before it, the first such
 * rule after; or the last before, for the day it was switched off. Null when
 * the tracker says nothing about one.
 */
export function fillRuleOn(t, day, source) {
  const past = (t && Array.isArray(t.earlier) ? t.earlier : []).filter(e => isObj(e) && typeof e.to === 'string' && isObj(e.auto) && e.auto.source === source);
  return past.find(e => day <= e.to)?.auto
    || (isObj(t && t.auto) && t.auto.source === source ? t.auto : null)
    || past[past.length - 1]?.auto || null;
}

/** State without this tracker, and with what its days are judged by if it has any. `prev` when there is no such tracker. */
export function removeTracker(prev, id, now = Date.now()) {
  const t = ((prev && prev.trackers) || []).find(x => x && x.id === id);
  if (!t) return prev;
  const next = { ...prev, trackers: prev.trackers.filter(x => !(x && x.id === id)) };
  const used = Object.values(prev.logs || {}).some(day => isObj(day) && Object.prototype.hasOwnProperty.call(day, id));
  if (!used) return next;
  const auto = ruleIn(t.auto);
  const earlier = (Array.isArray(t.earlier) ? t.earlier : []).filter(isObj).map(({ to, dailyGoal, auto: a }) => ({ to, dailyGoal: dailyGoal || null, ...(a ? { auto: a } : null) }));
  const record = { type: t.type || 'number', category: t.category || 'general', dailyGoal: t.dailyGoal || null, ...(auto ? { auto } : null), ...(earlier.length ? { earlier } : null), at: now };
  return { ...next, removedTrackers: { ...(isObj(prev.removedTrackers) ? prev.removedTrackers : null), [id]: record } };
}

/** The records of trackers that are not there any more, newest first, as trackers. */
export function removedTrackers(S) {
  const gone = S && isObj(S.removedTrackers) ? S.removedTrackers : {};
  const here = new Set((Array.isArray(S && S.trackers) ? S.trackers : []).filter(t => isObj(t) && isId(t.id)).map(t => String(t.id)));
  const at = r => (typeof r.at === 'number' && r.at > 0 ? r.at : 0);
  return Object.keys(gone).filter(id => isObj(gone[id]) && !here.has(id)).map(id => ({ ...gone[id], id })).sort((a, b) => at(b) - at(a));
}

/**
 * A day's log after a form that shows the whole day is saved: what the form
 * holds, and whatever was there that the form does not show. A tracker that
 * was removed is not on it, and its ticks used to go with the save.
 */
export function saveDay(before, onForm, shown) {
  const rest = Object.entries(isObj(before) ? before : {}).filter(([id]) => !shown.includes(id));
  return { ...Object.fromEntries(rest), ...onForm };
}
