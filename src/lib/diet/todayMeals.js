/**
 * Today's food rows, for the Hub's small day flight and its log button:
 * when each thing was logged, what meal it was put under, and its size.
 * Four columns, one request a user a day until the total changes, shared
 * by every caller (daySummary.js has the totals; this has the shape).
 *
 *   useTodayMeals(userId, day, stamp) → rows ([] until they arrive)
 * `stamp` is the day's calorie total: when it moves, something was logged.
 */
import { useEffect, useState } from 'react';
import { supabase } from '../supabase';

let last = { key: '', rows: [], promise: null };

function load(userId, day, key) {
  if (last.key === key) return last.promise || Promise.resolve(last.rows);
  const promise = supabase.from('nutrition_log').select('id,created_at,meal_type,calories').eq('user_id', userId).eq('log_date', day)
    .then(({ data }) => data || [], () => []);
  last = { key, rows: last.rows, promise };
  promise.then(rows => { if (last.promise === promise) last = { key, rows, promise: null }; });
  return promise;
}

export function useTodayMeals(userId, day, stamp) {
  const [rows, setRows] = useState([]);
  useEffect(() => {
    if (!userId || !(Number(stamp) > 0)) { setRows([]); return undefined; }
    let live = true;
    load(userId, day, `${userId}|${day}|${stamp}`).then(r => { if (live) setRows(r); });
    return () => { live = false; };
  }, [userId, day, stamp]);
  return rows;
}
