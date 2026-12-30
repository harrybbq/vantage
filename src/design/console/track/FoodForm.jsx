/**
 * Typing a food in, short (mockup "The Hub and the Old Seams", Logging
 * food, owner's pick 2026-12-09).
 *
 * Classic's form is eleven fields, starting with which meal it is, which
 * the new Food page never shows, and its Save button sits below the
 * fold. This is four: what it is, how much, calories and protein.
 * Everything else is behind "More nutrients". There are no meal chips;
 * the entry is still saved under a meal (the one the time of day
 * suggests, or the one a saved meal carries), so classic reads it as
 * before. The Add button is the sheet's footer, always on screen.
 *
 * NutritionSection mounts this through its `formView` prop in the new
 * design. The state and every write are classic's own form's
 * (hooks/useFoodForm.js): the same row, "Save as a meal", and "Add to
 * the shared food database", unticked.
 *
 * The same form corrects an entry already in the day (`entry`): it opens
 * on that row's numbers, and changing the amount moves them with it.
 */
import { useId, useState } from 'react';
import { Sheet, Button } from '../ui';
import { useFoodForm } from '../../../hooks/useFoodForm';
import { mealForTime } from '../../../lib/diet/logMath';
import './food.css';

const MORE = [
  { key: 'carbs_g', label: 'Carbs', unit: 'g', step: '0.1' },
  { key: 'fat_g', label: 'Fat', unit: 'g', step: '0.1' },
  { key: 'fibre_g', label: 'Fibre', unit: 'g', step: '0.1' },
  { key: 'sugar_g', label: 'Sugar', unit: 'g', step: '0.1' },
  { key: 'sodium_mg', label: 'Sodium', unit: 'mg', step: '1' },
];

function Field({ id, label, unit, children }) {
  return (
    <div className="cx-fq-field">
      <label htmlFor={id}>{label}{unit && <span> ({unit})</span>}</label>
      {children}
    </div>
  );
}

export default function FoodForm({ userId, logDate, onClose, onSaved, prefill, onSaveMeal, entry = null }) {
  const now = new Date();
  const fm = useFoodForm({
    userId, logDate, onClose, onSaved, prefill, onSaveMeal, entry,
    initialMeal: mealForTime(now.getHours(), now.getMinutes()),
  });
  const { form, set } = fm;
  const [more, setMore] = useState(!!entry);
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const id = k => `cx-fq-${uid}-${k}`;
  const filledMore = MORE.filter(m => parseFloat(form[m.key]) > 0).length + (String(form.brand || '').trim() ? 1 : 0);
  const num = (key, step) => (
    <input id={id(key)} type="number" inputMode="decimal" min="0" step={step} value={form[key]} placeholder="0"
           onChange={e => set(key, e.target.value)} data-testid={`food-form-${key}`} />
  );

  return (
    <Sheet title={entry ? 'Change this entry' : prefill?.food_name ? 'Check the details' : 'Type it in'} placement="bottom" onClose={onClose} testId="food-form"
           initialFocus={entry || prefill?.food_name ? null : `#${id('name')}`}
           footer={(
             <div className="cx-fq-foot">
               {fm.error && <p className="cx-ff-error" role="alert">{fm.error}</p>}
               <Button variant="primary" block onClick={fm.handleSave} disabled={fm.saving} data-testid="food-form-add">
                 {entry ? (fm.saving ? 'Saving…' : 'Save') : (fm.saving ? 'Adding…' : 'Add to the day')}
               </Button>
             </div>
           )}>
      <div className="cx-fq">
        {entry && <p className="cx-fd-note">It keeps its place in the day.{Number(entry.serving_g) > 0 ? ' Change the amount and the numbers follow it.' : ''}</p>}
        <Field id={id('name')} label="What it is">
          <input id={id('name')} type="text" value={form.food_name} onChange={e => set('food_name', e.target.value)}
                 placeholder="e.g. Chicken breast" autoComplete="off" data-testid="food-form-name" />
        </Field>
        <Field id={id('amount')} label="How much">
          <div className="cx-fq-amount">
            <input id={id('amount')} type="number" inputMode="decimal" min="0" step="1" value={form.serving_g} placeholder="100"
                   onChange={e => set('serving_g', e.target.value)} data-testid="food-form-amount" />
            <div className="cx-fq-unit" role="radiogroup" aria-label="Unit">
              {['g', 'ml'].map(u => (
                <button key={u} type="button" role="radio" aria-checked={form.serving_unit === u}
                        className={form.serving_unit === u ? 'is-on' : ''} onClick={() => set('serving_unit', u)}>{u}</button>
              ))}
            </div>
          </div>
        </Field>
        <div className="cx-fq-pair">
          <Field id={id('calories')} label="Calories" unit="kcal">{num('calories', '1')}</Field>
          <Field id={id('protein_g')} label="Protein" unit="g">{num('protein_g', '0.1')}</Field>
        </div>

        <button type="button" className="cx-fq-more" aria-expanded={more} onClick={() => setMore(v => !v)} data-testid="food-form-more">
          <span>More nutrients</span>
          <small>{filledMore && !more ? `${filledMore} filled in` : more ? 'Hide' : 'Carbs, fat, fibre…'}</small>
        </button>
        {more && (
          <div className="cx-fq-extra">
            <Field id={id('brand')} label="Brand" unit="optional">
              <input id={id('brand')} type="text" value={form.brand} onChange={e => set('brand', e.target.value)} placeholder="e.g. Tesco" autoComplete="off" />
            </Field>
            <div className="cx-fq-grid">
              {MORE.map(m => <Field key={m.key} id={id(m.key)} label={m.label} unit={m.unit}>{num(m.key, m.step)}</Field>)}
            </div>
            {userId && !entry && !fm.shareProblem && (
              <label className="cx-fq-share">
                <input type="checkbox" checked={fm.share} onChange={e => fm.setShare(e.target.checked)} />
                <span><b>Add it to the food search</b>Other people searching for it will find it. Your name is not attached.</span>
              </label>
            )}
          </div>
        )}

        {onSaveMeal && !entry && (
          <button type="button" className="cx-fd-link cx-fq-meal" onClick={fm.handleSaveMeal} data-testid="food-form-savemeal">
            {fm.savedMeal ? 'Saved to your meals' : 'Save as a meal for next time'}
          </button>
        )}
      </div>
    </Sheet>
  );
}
