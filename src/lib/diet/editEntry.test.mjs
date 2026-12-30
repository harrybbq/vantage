/** Correcting a logged food: node src/lib/diet/editEntry.test.mjs */
import assert from 'node:assert/strict';
import { formFrom, editProblem, entryPatch } from './editEntry.js';
import { groupByTime } from './foodDay.js';

let n = 0;
const eq = (a, b, m) => { assert.deepEqual(a, b, m); n++; };
const row = {
  id: 'e1', user_id: 'u', log_date: '2026-12-28', meal_type: 'lunch', food_name: 'Chicken breast', brand: null, barcode: null,
  serving_g: 150, calories: 248, protein_g: 46.5, carbs_g: 0, fat_g: 5.4, fibre_g: 0, sugar_g: 0, sodium_mg: 111,
  additional_nutrients: {}, source: 'search', created_at: '2026-12-28T13:05:00Z',
};
/** The form keeps every field as text. */
const typed = (entry, over = {}) => ({ ...Object.fromEntries(Object.entries(formFrom(entry)).map(([k, v]) => [k, v == null ? '' : typeof v === 'object' ? v : String(v)])), ...over });

eq(entryPatch(row, typed(row)), {}, 'opened and saved as it was: nothing to write');
eq(entryPatch(row, typed(row, { calories: '260' })), { calories: 260 }, 'one number changed is one column');
eq(entryPatch(row, typed(row, { serving_g: '200', calories: '331', protein_g: '62', fat_g: '7.2', sodium_mg: '148' })),
  { serving_g: 200, calories: 331, protein_g: 62, fat_g: 7.2, sodium_mg: 148 }, 'an amount moves its numbers with it');
eq(entryPatch(row, typed(row, { food_name: '  Chicken thigh ', brand: 'Aldi' })), { food_name: 'Chicken thigh', brand: 'Aldi' });
eq(entryPatch(row, typed(row, { fat_g: '' })), { fat_g: 0 }, 'an emptied number is nought');

// what an edit can never touch
for (const over of [{ calories: '1' }, { serving_g: '10' }, { food_name: 'x' }, { id: 'other', user_id: 'other', log_date: '2020-01-01', created_at: 'x', source: 'x' }]) {
  const p = entryPatch(row, typed(row, over));
  for (const k of ['id', 'user_id', 'log_date', 'created_at', 'source', 'meal_type']) eq(k in p, false, `${k} is left alone`);
}
eq(entryPatch(row, typed(row, { meal_type: 'dinner' })), { meal_type: 'dinner' }, 'the meal moves only when a form that shows it moved it');
{ // so it stays in its block of the day
  const day = [row, { ...row, id: 'e2', created_at: '2026-12-28T13:09:00Z', calories: 88 }];
  const after = day.map(e => (e.id === 'e1' ? { ...e, ...entryPatch(e, typed(e, { calories: '300' })) } : e));
  eq(groupByTime(after).map(g => [g.key, g.items.length, g.kcal]), [['e1', 2, 388]], 'one block, counted once');
}
{ // the unit rides in the JSON column, beside whatever else is there
  const milk = { ...row, food_name: 'Milk', additional_nutrients: { serving_unit: 'ml', iron: 2 } };
  eq(formFrom(milk).serving_unit, 'ml');
  eq(entryPatch(milk, typed(milk)), {}, 'still ml: not a change');
  eq(entryPatch(milk, typed(milk, { serving_unit: 'g' })), { additional_nutrients: { iron: 2 } });
  eq(entryPatch(row, typed(row, { serving_unit: 'ml' })), { additional_nutrients: { serving_unit: 'ml' } });
  eq(formFrom({ ...row, food_name: 'Protein milk' }).serving_unit, 'g', 'a word in the name does not turn grams into ml');
}
{ // a recipe has no weight, and stays that way
  const dish = { ...row, serving_g: 0, additional_nutrients: { recipe_id: 'r1', servings: 1 }, source: 'recipe' };
  eq(formFrom(dish).serving_g, '');
  eq(editProblem(dish, typed(dish)), '');
  eq(entryPatch(dish, typed(dish, { calories: '500' })), { calories: 500 }, 'no weight is invented, and its recipe stays');
}
eq(editProblem(row, typed(row)), '');
eq(editProblem(row, typed(row, { food_name: ' ' })), 'It needs a name.');
for (const g of ['', '0', 'abc', '-5']) eq(editProblem(row, typed(row, { serving_g: g })), 'Say how much it was.');
eq(editProblem(row, typed(row, { fat_g: '-1' })), 'A number can’t be below zero.');
console.log(`editEntry: ${n} checks passed`);
