/**
 * Correcting a food that is already logged. Pure — no React, no Supabase.
 *
 * The row is changed where it stands (the table lets a person update
 * their own: "nutrition_log: own update", supabase/nutrition_schema.sql),
 * so it keeps its id, its day, its time and where it came from. One
 * request that either lands or doesn't: the entry can't be lost half way,
 * and nothing that watches for a NEW entry sees one.
 *
 * Only what changed is sent. The meal goes along only when a form that
 * shows it moved it, and anything else the row carries (the recipe it was
 * logged from) is left as it is.
 */
import { NUTRIENTS, unitOf } from './logMath.js';

const text = v => String(v ?? '').trim();
const amountOf = v => { const n = parseFloat(v); return Number.isFinite(n) && n > 0 ? n : null; };
/** A recipe is logged by the serving, with no weight. */
const hasAmount = entry => Number(entry?.serving_g) > 0;

/** A logged row as the form reads one: its unit rides in the JSON column. */
export function formFrom(entry) {
  return { ...entry, serving_unit: unitOf(entry), serving_g: hasAmount(entry) ? entry.serving_g : '' };
}

/** Why it can't be saved as it stands, in a sentence, or ''. */
export function editProblem(entry, form) {
  if (!text(form.food_name)) return 'It needs a name.';
  if (hasAmount(entry) && !amountOf(form.serving_g)) return 'Say how much it was.';
  if (NUTRIENTS.some(k => parseFloat(form[k]) < 0)) return 'A number can’t be below zero.';
  return '';
}

/** The columns to update → {} when nothing changed. */
export function entryPatch(entry, form) {
  const out = {};
  const put = (key, was, now) => { if (was !== now) out[key] = now; };
  put('food_name', text(entry.food_name), text(form.food_name));
  put('brand', text(entry.brand) || null, text(form.brand) || null);
  put('serving_g', Number(entry.serving_g) || 0, amountOf(form.serving_g) || 0);
  for (const k of NUTRIENTS) put(k, Number(entry[k]) || 0, parseFloat(form[k]) || 0);
  if (form.meal_type && form.meal_type !== entry.meal_type) out.meal_type = form.meal_type;
  const unit = form.serving_unit === 'ml' ? 'ml' : 'g';
  if (unit !== unitOf(entry)) {
    const { serving_unit: _was, ...rest } = entry.additional_nutrients || {};
    out.additional_nutrients = unit === 'ml' ? { ...rest, serving_unit: 'ml' } : rest;
  }
  return out;
}
