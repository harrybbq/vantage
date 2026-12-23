/**
 * In-app notices for the new design (mockup "Notices, Food, Vitals,
 * Social", option B, owner's pick 2026-12-08).
 *
 * The old design has one pill and the last message wins: tick a tracker
 * that finishes a week and extends a streak and you see one of the two.
 * Here every caller still hands over the same string it always has
 * (App's showCoinToast is the one door), and this file turns that string
 * into a notice and keeps the notices in a line.
 *
 *   toNotice   a pill's string and type → { kind, title, sub }
 *   push       add one to the line (a repeat of one still waiting is dropped)
 *   shift      the one showing is done; the next comes up
 *   label      "2 of 3" while more than one is in the burst, else ''
 *
 * Pure: no DOM, no React, no clock.
 */

export const NOTICE_MS = 2600;
export const NOTICE_MS_PROBLEM = 3600;
/** More than this many waiting and a new one is dropped: a storm is not information. */
export const QUEUE_MAX = 6;

const tidy = s => String(s || '').replace(/[!.]+$/, '').replace(/\s+/g, ' ').trim();
/** Leading pictures the pill used as its icon; a notice has a real one. */
const stripLead = s => s.replace(/^(?:[☀-➿⬀-⯿■-◿]|[\uD83C-\uDBFF][\uDC00-\uDFFF]|️|\s)+/, '');

/**
 * kind: 'coin' (earned) · 'best' (a streak) · 'ok' (something met) ·
 *       'bad' (a problem) · 'note' (anything else)
 */
export function toNotice(message, type, { duration, action } = {}) {
  const raw = String(message || '').trim();
  let kind = type === 'error' ? 'bad' : type === 'earn' ? 'coin' : 'note';
  let title = tidy(stripLead(raw)) || tidy(raw);
  let sub = '';

  // "+25 ⬡ — Gym weekly goal!" · "+120 ⬡ from your group's week" · "+50 ⬡ earned!"
  const coin = raw.match(/^\+\s?(\d[\d,]*)\s*⬡\s*(?:[—–-]\s*)?(.*)$/);
  // "🔥 7 day streak on Gym!" · "🔥 30 day streak — incredible consistency!"
  const streak = raw.match(/(\d+) day streak(?: on (.+?))?!?(?:\s*[—–-]\s*.*)?$/);
  // Rewards: "-400 ⬡ spent on Cinema night!" · "-900 ⬡ spent on 3 items"
  const spend = raw.match(/^-\s?(\d[\d,]*)\s*⬡\s*spent on ([^·⬡]+?)!?$/);
  if (spend) {
    kind = 'ok';
    const what = tidy(spend[2]);
    const many = what.match(/^(\d+) items?$/);
    title = many ? `${many[1]} things are yours` : `${what} is yours`;
    const paid = Number(spend[1].replace(/,/g, ''));
    sub = `${paid.toLocaleString('en-GB')} ${paid === 1 ? 'coin' : 'coins'} spent`;
  } else if (coin) {
    kind = 'coin';
    const n = coin[1];
    title = `+${n} ${n === '1' ? 'coin' : 'coins'}`;
    sub = tidy(coin[2]);
    if (/^earned$/i.test(sub)) sub = '';
    else if (/^from /i.test(sub)) sub = sub.charAt(0).toUpperCase() + sub.slice(1);
  } else if (streak) {
    kind = 'best';
    title = `${streak[1]} days in a row`;
    sub = tidy(streak[2]);
  } else if (/^Logged\. \S/.test(raw)) {
    // A slip or a budget day from the hub (lib/habits/landing.js): the kind number is the line.
    title = 'Logged';
    sub = tidy(raw.slice(8));
  } else if (kind !== 'bad' && /\b(goal hit|met)\b/i.test(raw)) {
    kind = 'ok';
  }
  const ms = Number.isFinite(duration) && duration > 0 ? duration : (kind === 'bad' ? NOTICE_MS_PROBLEM : NOTICE_MS);
  return { kind, title, sub, ms, action: action || null };
}

export const emptyQueue = () => ({ items: [], done: 0, total: 0 });

const same = (a, b) => a.kind === b.kind && a.title === b.title && a.sub === b.sub;

/** Add a notice. Returns the same object when nothing changed. */
export function push(q, notice) {
  if (!notice || !notice.title) return q;
  if (q.items.some(n => same(n, notice))) return q;
  if (q.items.length >= QUEUE_MAX) return q;
  const fresh = q.items.length === 0;
  return {
    items: [...q.items, notice],
    done: fresh ? 0 : q.done,
    total: fresh ? 1 : q.total + 1,
  };
}

/** The one showing has finished. */
export function shift(q) {
  if (!q.items.length) return q;
  const items = q.items.slice(1);
  return items.length ? { items, done: q.done + 1, total: q.total } : emptyQueue();
}

/** "2 of 3" for the one showing, or '' when it is alone. */
export function label(q) {
  return q.items.length && q.total > 1 ? `${q.done + 1} of ${q.total}` : '';
}
