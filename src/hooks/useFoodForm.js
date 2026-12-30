/**
 * Typing a food in: the form's state and its writes, shared by classic's
 * FoodLogSheet and the new design's short form (design/console/track/
 * FoodForm.jsx). Lifted out of FoodLogSheet unchanged, so both screens
 * save the same row the same way: amounts rescale the nutrients from
 * the prefill's density, "Save as a meal" and "Add to the shared food
 * database" (unticked, always) behave as they did.
 *
 * `initialMeal`: the meal an entry is saved under when nothing chose one.
 * The short form shows no meal (the new design's page never does) and
 * passes the one the time of day suggests; classic shows the chips.
 *
 * `entry`: a row already in the log, being corrected. The form opens on
 * its numbers and Save changes that row where it stands (lib/diet/
 * editEntry.js) in place of adding one.
 */
import { useState, useRef } from 'react';
import { supabase } from '../lib/supabase';
import { contributionProblem, toContribution } from '../lib/diet/contribute';
import { formFrom, editProblem, entryPatch } from '../lib/diet/editEntry';

export const MEAL_TYPES = ['breakfast', 'lunch', 'dinner', 'snack'];

export const FIELD_DEFS = [
  { key: 'calories',  label: 'Calories', unit: 'kcal', step: '1' },
  { key: 'protein_g', label: 'Protein',  unit: 'g',    step: '0.1' },
  { key: 'carbs_g',   label: 'Carbs',    unit: 'g',    step: '0.1' },
  { key: 'fat_g',     label: 'Fat',      unit: 'g',    step: '0.1' },
  { key: 'fibre_g',   label: 'Fibre',    unit: 'g',    step: '0.1' },
  { key: 'sugar_g',   label: 'Sugar',    unit: 'g',    step: '0.1' },
  { key: 'sodium_mg', label: 'Sodium',   unit: 'mg',   step: '1'   },
];

export const EMPTY_FORM = {
  meal_type: 'breakfast',
  food_name: '',
  brand: '',
  serving_g: '100',
  serving_unit: 'g',  // 'g' | 'ml' — ml accommodates liquids; the
                      // number still drives macro scaling identically
  calories: '',
  protein_g: '',
  carbs_g: '',
  fat_g: '',
  fibre_g: '',
  sugar_g: '',
  sodium_mg: '',
};

export const NUTRIENT_KEYS = ['calories', 'protein_g', 'carbs_g', 'fat_g', 'fibre_g', 'sugar_g', 'sodium_mg'];

// Fallback liquid detection for prefills that don't carry a serving_unit
// (older saved meals, older API responses). Search results and AI scans
// now send serving_unit themselves, which always wins.
const LIQUID_WORDS = /\b(milk|juice|water|cola|soda|lemonade|drink|smoothie|shake|coffee|latte|tea|beer|lager|cider|wine|vodka|gin|rum|whisky|kombucha|squash|cordial|broth|beverage)\b/i;
// A prefill can carry nulls: recent-foods re-log passes a nutrition_log
// row straight through, and `brand` is stored as null when it's blank.
// Spreading that over EMPTY_FORM replaces the '' default WITH null, and
// the first .trim() then throws. Coerce every string field back.
const STRING_FIELDS = [
  'food_name', 'brand', 'serving_g', 'serving_unit',
  ...NUTRIENT_KEYS,
];
function sanitisePrefill(prefill) {
  if (!prefill) return null;
  const out = { ...prefill };
  for (const k of STRING_FIELDS) {
    if (out[k] == null) delete out[k];        // let EMPTY_FORM's default win
    else if (typeof out[k] !== 'string') out[k] = String(out[k]);
  }
  return out;
}

function withLiquidDefault(prefill) {
  if (!prefill) return null;
  if (prefill.serving_unit) return prefill;
  if (LIQUID_WORDS.test(prefill.food_name || '')) return { ...prefill, serving_unit: 'ml' };
  return prefill;
}

/** A stalled request must not leave the button on "Saving…" for good. */
const inTime = request => Promise.race([
  request, new Promise((_, reject) => { setTimeout(() => reject(new Error('timeout')), 12000); }),
]);

export function useFoodForm({ userId, logDate, onClose, onSaved, prefill: given, onSaveMeal, initialMeal = null, entry = null }) {
  const prefill = entry ? formFrom(entry) : given;
  const [form, setForm] = useState(() => {
    const p = withLiquidDefault(sanitisePrefill(prefill));
    const base = initialMeal ? { ...EMPTY_FORM, meal_type: initialMeal } : EMPTY_FORM;
    return p ? { ...base, ...p } : { ...base };
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  // Per-gram nutrient densities so editing the serving size rescales
  // every macro proportionally (e.g. search prefills per-100g; typing
  // 150g lifts calories/protein/etc by 1.5×). Seeded from the initial
  // values; a manual edit to a nutrient re-derives that field's
  // density at the current serving, so hand-tuned numbers keep
  // scaling correctly afterwards.
  const perGramRef = useRef((() => {
    const initial = prefill ? { ...EMPTY_FORM, ...sanitisePrefill(prefill) } : EMPTY_FORM;
    const serving = parseFloat(initial.serving_g) || 100;
    const map = {};
    // a recipe is logged by the serving, with no weight to scale from
    const weighed = !entry || Number(entry.serving_g) > 0;
    for (const k of NUTRIENT_KEYS) {
      const v = parseFloat(initial[k]);
      map[k] = weighed && Number.isFinite(v) && serving > 0 ? v / serving : null;
    }
    return map;
  })());

  function set(key, val) {
    if (key === 'serving_g') {
      setForm(f => {
        const next = { ...f, serving_g: val };
        const g = parseFloat(val);
        if (Number.isFinite(g) && g > 0) {
          for (const k of NUTRIENT_KEYS) {
            const density = perGramRef.current[k];
            if (density == null) continue;
            const scaled = density * g;
            next[k] = k === 'calories' || k === 'sodium_mg'
              ? String(Math.round(scaled))
              : String(Math.round(scaled * 10) / 10);
          }
        }
        return next;
      });
      return;
    }
    // Manual nutrient edit → that field's density follows the new
    // value at the current serving size.
    if (NUTRIENT_KEYS.includes(key)) {
      setForm(f => {
        const g = parseFloat(f.serving_g);
        const v = parseFloat(val);
        perGramRef.current[key] = Number.isFinite(v) && Number.isFinite(g) && g > 0 ? v / g : null;
        return { ...f, [key]: val };
      });
      return;
    }
    setForm(f => ({ ...f, [key]: val }));
  }

  /* Adding the food to the shared database, for the next person who
     searches for it.
     ────────────────────────────────────────────────────────────────
     Unticked, always. Logging your lunch is a private act and this is a
     publishing one; a default-on box would mean everyone who ever typed
     a panel in had published it without deciding to. The box only
     appears when the entry is worth sharing — an empty panel or a food
     called "lunch" helps nobody search for anything, so rather than
     offering it and then refusing, it is simply not offered. */
  const [share, setShare] = useState(false);
  const shareProblem = contributionProblem(form);

  async function contributeIfAsked() {
    if (!share || shareProblem || !userId) return;
    const row = toContribution(form, userId);
    if (!row) return;
    // Never fails the log. The food IS saved; the sharing is a bonus,
    // and the commonest failure is the unique index rejecting a food
    // somebody already added — which is the system working.
    try { await supabase.from('food_contributions').insert(row); } catch { /* already there, or not set up */ }
  }

  /** Correct the row in place. Asked for back, so a row that wasn't there to change is a failure said out loud. */
  async function saveEntry() {
    const problem = editProblem(entry, form);
    if (problem) { setError(problem); return; }
    const patch = entryPatch(entry, form);
    if (!Object.keys(patch).length) { onClose(); return; }
    setSaving(true);
    setError('');
    try {
      const { data, error: err } = await inTime(
        supabase.from('nutrition_log').update(patch).eq('id', entry.id).eq('user_id', userId).select('id'));
      if (err || !data?.length) { setError('Couldn’t save that. The entry is as it was. Check your connection and try again.'); return; }
      onSaved?.(entry);
      onClose();
    } catch {
      setError('Couldn’t save that. Check your connection and try again.');
    } finally {
      setSaving(false);
    }
  }

  async function handleSave() {
    if (entry) { await saveEntry(); return; }
    // `?? ''` throughout: the guard above used to be the only thing
    // standing between a null field and a TypeError thrown AFTER
    // setSaving(true) — which left the button pinned on "Saving…"
    // forever with no error and no way to retry. The try/finally below
    // is the real fix; this just stops it throwing in the first place.
    if (!(form.food_name ?? '').trim()) { setError('Food name is required.'); return; }
    setSaving(true);
    setError('');
    try {
    const row = {
      user_id: userId,
      log_date: logDate,
      meal_type: form.meal_type,
      food_name: (form.food_name ?? '').trim(),
      brand: (form.brand ?? '').trim() || null,
      serving_g: parseFloat(form.serving_g) || 100,
      calories:  parseFloat(form.calories)  || 0,
      protein_g: parseFloat(form.protein_g) || 0,
      carbs_g:   parseFloat(form.carbs_g)   || 0,
      fat_g:     parseFloat(form.fat_g)     || 0,
      fibre_g:   parseFloat(form.fibre_g)   || 0,
      sugar_g:   parseFloat(form.sugar_g)   || 0,
      sodium_mg: parseFloat(form.sodium_mg) || 0,
      // serving_g column stays numeric; the unit (g/ml) rides in the
      // JSON so liquid servings display correctly without a schema change.
      additional_nutrients: form.serving_unit === 'ml' ? { serving_unit: 'ml' } : {},
      source: 'manual',
    };
    // Race the insert against a timeout. Without this, a stalled request
    // (auth-token refresh hanging, DB briefly unresponsive, flaky mobile
    // connection) leaves the button pinned on "Saving…" forever with no
    // error and no way to retry.
    let err;
    try {
      const res = await inTime(supabase.from('nutrition_log').insert(row));
      err = res?.error;
    } catch {
      err = { message: 'timeout' };
    }
    if (err) { setError('Couldn’t save — check your connection and try again.'); return; }
    await contributeIfAsked();
    onSaved?.();
    onClose();
    } catch (e) {
      // Anything unexpected surfaces as a retryable error instead of a
      // silent hang.
      setError('Couldn’t save — ' + (e?.message || 'something went wrong') + '.');
    } finally {
      // ALWAYS runs. No future edit to the body above can strand the
      // button on "Saving…" again.
      setSaving(false);
    }
  }

  const [savedMeal, setSavedMeal] = useState(false);
  function handleSaveMeal() {
    if (!form.food_name.trim()) { setError('Give the meal a name before saving it.'); return; }
    onSaveMeal?.({
      id: 'meal' + Date.now(),
      name: form.food_name.trim(),
      food_name: (form.food_name ?? '').trim(),
      brand: form.brand.trim(),
      meal_type: form.meal_type,
      serving_g: form.serving_g,
      serving_unit: form.serving_unit,
      calories: form.calories,
      protein_g: form.protein_g,
      carbs_g: form.carbs_g,
      fat_g: form.fat_g,
      fibre_g: form.fibre_g,
      sugar_g: form.sugar_g,
      sodium_mg: form.sodium_mg,
    });
    setSavedMeal(true);
    setTimeout(() => setSavedMeal(false), 2000);
  }

  return { form, set, saving, error, setError, share, setShare, shareProblem, handleSave, savedMeal, handleSaveMeal };
}
