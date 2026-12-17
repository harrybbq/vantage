/**
 * Finding a food: recent foods, the name search and a barcode lookup,
 * shared by classic's FoodSearch and the new design's search-first sheet
 * (design/console/track/FoodFind.jsx). Lifted out of FoodSearch
 * unchanged, so both ask the same sources the same way.
 *
 *   recent    the user's own last-logged foods, deduped by name (15)
 *   change    the search box; a search runs 500 ms after typing stops,
 *             from two characters
 *   community whether foods other people typed in are included (off by
 *             default, remembered on the device)
 *   lookupBarcode  what the camera calls when it reads a code
 */
import { useState, useRef, useEffect } from 'react';
import { supabase } from '../lib/supabase';
import { searchByBarcode, searchByName, readCommunityPref, writeCommunityPref } from '../lib/diet/foodSearch';

export function useFoodFinder(userId) {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState([]);
  const [community, setCommunity] = useState(readCommunityPref);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [recent, setRecent] = useState([]);
  const debounceRef = useRef(null);
  // Recent foods — the user's own last-logged items, deduped by name so
  // repeat meals are one tap to re-log (the biggest daily friction point).
  // RLS scopes nutrition_log to this user; we still filter for perf.
  useEffect(() => {
    if (!userId) return;
    let cancelled = false;
    (async () => {
      let data;
      try {
        ({ data } = await supabase
          .from('nutrition_log')
          .select('food_name,brand,serving_g,calories,protein_g,carbs_g,fat_g,fibre_g,sugar_g,sodium_mg,additional_nutrients,log_date,id')
          .eq('user_id', userId)
          .order('log_date', { ascending: false })
          .order('id', { ascending: false })
          .limit(80));
      } catch { return; } // fail soft — the Recent tab just won't appear
      if (cancelled || !Array.isArray(data)) return;
      const seen = new Set();
      const out = [];
      for (const r of data) {
        const key = String(r.food_name || '').toLowerCase().trim();
        if (!key || seen.has(key)) continue;
        seen.add(key);
        out.push({
          food_name: r.food_name, brand: r.brand || '',
          serving_g: r.serving_g, serving_unit: r.additional_nutrients?.serving_unit === 'ml' ? 'ml' : 'g',
          calories: r.calories, protein_g: r.protein_g, carbs_g: r.carbs_g, fat_g: r.fat_g,
          fibre_g: r.fibre_g, sugar_g: r.sugar_g, sodium_mg: r.sodium_mg,
        });
        if (out.length >= 15) break;
      }
      setRecent(out);
    })();
    return () => { cancelled = true; };
  }, [userId]);

  /* Flipping the toggle re-runs the search there and then rather than
     waiting for the next keystroke — the whole point of the switch is to
     see what it changes about the list you are looking at. */
  function toggleCommunity() {
    const next = !community;
    setCommunity(next);
    writeCommunityPref(next);
    const q = query.trim();
    if (q.length >= 2) doSearch(q, next);
  }

  function handleQueryChange(val) {
    setQuery(val);
    setError('');
    clearTimeout(debounceRef.current);
    if (!val.trim() || val.trim().length < 2) { setResults([]); return; }
    debounceRef.current = setTimeout(() => doSearch(val.trim()), 500);
  }

  async function doSearch(q, communityOverride) {
    setLoading(true);
    try {
      const res = await searchByName(q, communityOverride ?? community);
      if (res.length === 0) setError('No results found. Try a different search or add manually.');
      setResults(res);
    } catch (e) {
      // Surface what actually went wrong. The old blanket "check your
      // connection" hid 401s, rate limits and upstream timeouts behind
      // the one message that was almost never the real cause.
      setError(e?.message ? `Search failed — ${e.message}` : 'Search failed — check your connection.');
    }
    setLoading(false);
  }

  // Called when the camera reads a barcode. Returns what it found (an
  // array, empty when the code is unknown) or null when the lookup itself
  // failed, so a caller can act on it; classic ignores the return value.
  async function lookupBarcode(code) {
    setLoading(true);
    setError('');
    setResults([]);
    let found = null;
    try {
      const res = await searchByBarcode(code);
      found = Array.isArray(res) ? res : [];
      if (found.length === 0) {
        setError(`Barcode ${code} not found — add manually.`);
      } else {
        setResults(found);
      }
    } catch {
      setError('Barcode lookup failed — check your connection.');
    }
    setLoading(false);
    return found;
  }

  function clear() {
    clearTimeout(debounceRef.current);
    setQuery('');
    setResults([]);
    setError('');
  }

  useEffect(() => () => clearTimeout(debounceRef.current), []);

  return { query, change: handleQueryChange, results, loading, error, setError, recent, community, toggleCommunity, lookupBarcode, clear };
}
