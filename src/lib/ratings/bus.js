/**
 * Two things that move the rating but are not in S, told to useRatings:
 *
 *   tellFoodDay(day, entries)   a day's food changed (useNutrition,
 *                               quickLog): how many entries it holds now
 *   tellWrote()                 a message was sent. Whether today counts
 *                               depends on the friend, so this only says it
 *                               is worth asking the server again
 *
 * Window events, like the rest of the app's (vantage:dm-unread). Nothing
 * about the food or the message is in them.
 */
export const FOOD_DAY_EVENT = 'vantage:food-day';
export const WROTE_EVENT = 'vantage:dm-wrote';

const send = (name, detail) => { try { window.dispatchEvent(new CustomEvent(name, { detail })); } catch { /* old browsers, tests */ } };
export const tellFoodDay = (day, entries) => send(FOOD_DAY_EVENT, { day, on: Number(entries) > 0 });
export const tellWrote = () => send(WROTE_EVENT, null);
