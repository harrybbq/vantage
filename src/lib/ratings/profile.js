/**
 * The category profile under OVR: what you are best at, what to work on,
 * and the one thing that would move it next.
 *
 * OVR is earned from points in ANY of the three, so they are not things
 * you are graded on but a picture of where your points come from. This
 * turns that picture into a sentence.
 *
 * Pure. Reads the displayed ratings (S.ratings) rather than re-deriving,
 * so the words can never disagree with the numbers beside them.
 */
import { trackerDone } from '../trackers/done.js';
import { askedOn } from '../trackers/days.js';
import { moneyNow } from '../money/gate.js';
import { RATING_IDS, RATING_NAMES } from './names.js';
import { GOAL_AGE_DAYS, climbOf, plain } from './rules.js';
import { todayLines } from './todayLine.js';

const SELF_CHECK_KEY = { brain: 'brainScore', finance: 'financeScore', fitness: 'fitnessScore', social: 'socialScore' };

/**
 * The single most useful next step in `category`, in plain words.
 * → { kind, text } — kind is one of
 *   'add-tracker' · 'tick' · 'self-check' · 'savings' · 'friends' · 'keep'
 *
 * Under the rules in force this is todayLine.js, said as a sentence. The
 * rest of the function is the old rules' own order, for as long as they
 * answer (rules.js climbOf): a day you show up counts for life, so having a
 * tracker and ticking it come first; the self-check and the one-offs after.
 * `today` is the local 'YYYY-MM-DD' the logs are keyed by.
 */
export function nextStep(S, category, { today = '', friendCount = null, money = moneyNow() } = {}) {
  const label = RATING_NAMES[category] || category;
  const lower = category === 'brain' ? '' : `${label.toLowerCase()} `;
  if (climbOf(S) && today) {
    const t = todayLines({ S, today, friends: friendCount === 0 ? [] : null })[category];
    if (t) return { kind: t.done ? 'keep' : t.action?.kind || 'keep', text: `${t.line}.${t.done ? ` ${t.more ? `${t.more.line}.` : 'Come back tomorrow.'}` : ''}` };
  }
  const trackers = (Array.isArray(S?.trackers) ? S.trackers : []).filter(t => t && t.category === category);
  if (!trackers.length) {
    return { kind: 'add-tracker', text: `Add a ${lower}tracker. Every day you tick it counts, for good.` };
  }
  const day = (S?.logs || {})[today] || {};
  const done = t => trackerDone({ type: t.type, dailyGoal: plain(t.dailyGoal) }, plain(day[plain(t.id)]));
  const open = trackers.find(t => (!today || askedOn({ days: t.days }, today)) && !done(t));
  if (today && open && !trackers.some(done)) {
    return { kind: 'tick', text: plain(open.name) ? `Tick ‘${open.name}’ today.` : `Tick a ${lower}tracker today.` };
  }
  if (!S?.[SELF_CHECK_KEY[category]]?.result) {
    return { kind: 'self-check', text: `Take the ${label} self-check.` };
  }
  // Savings goals are the owner's only (lib/money/gate.js): nobody else is sent to them.
  if (category === 'finance' && money && !(Array.isArray(S?.savings) ? S.savings : []).some(g => (g?.target || 0) >= 10)) {
    return { kind: 'savings', text: 'Set a savings goal and pay into it.' };
  }
  if (category === 'social' && friendCount != null && friendCount < 3) {
    return { kind: 'friends', text: 'Add a friend.' };
  }
  return { kind: 'keep', text: `Done for today. Come back tomorrow: every day in ${label} counts.` };
}

/**
 * → { best, workOn } from the displayed ratings.
 *   best    { id, label, rating } — the highest category above the floor,
 *           or null while nothing has scored yet
 *   workOn  { id, label, rating, step } — the lowest category that is not
 *           the best, with its next step; null while nothing has scored
 *
 * Ties go to the earlier one in Track, Health, Social order,
 * so the line does not flicker between two equal ones.
 */
export function categoryProfile(S, opts = {}) {
  const r = S?.ratings || {};
  const rated = RATING_IDS.map(id => ({ id, label: RATING_NAMES[id], rating: Number(plain(r[id])) || 1 }));
  const top = rated.reduce((a, b) => (b.rating > a.rating ? b : a));
  if (top.rating <= 1) return { best: null, workOn: null };
  const low = rated.filter(c => c.id !== top.id).reduce((a, b) => (b.rating < a.rating ? b : a));
  return {
    best: top,
    workOn: { ...low, step: nextStep(S, low.id, opts) },
  };
}

/**
 * What the goals pages say about the rating, from rules.js goalCredit: one
 * wording for the board and the phone's list.
 * → SectionHelp's props
 */
export function goalCreditHelp(credit) {
  return {
    title: 'Goals and your rating',
    rows: [
      { term: 'A finished goal', def: `Worth three days of ${RATING_NAMES.brain}.` },
      { term: 'Two a week', def: `The first ${credit.max} you finish in a week count. The rest still pay their coins.` },
      { term: `${GOAL_AGE_DAYS}-day rule`, def: `Finish something within ${GOAL_AGE_DAYS} days of creating it and it does not count.` },
    ],
    foot: credit.tooSoon > 0
      ? `${credit.tooSoon} you finished this week ${credit.tooSoon === 1 ? 'was' : 'were'} made less than ${GOAL_AGE_DAYS} days before.`
      : 'Make as many as you like. This only affects your rating.',
  };
}
