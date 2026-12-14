/**
 * Adding a food the app already knows (mockup "Notices, Food, Vitals,
 * Social", Food B, owner's pick 2026-12-08).
 *
 * Picking a food you had yesterday used to open the full form: meal,
 * name, brand, serving and seven nutrient fields, with the Add button
 * below the fold, and nothing said what the food would do to the day
 * until it was in it. A known food needs one decision, how much, and one
 * thing shown, where that takes today.
 *
 *   amount    a stepper and a few amounts worked out from the serving
 *   preview   Calories / Protein / Carbs / Fat as the page's own bars,
 *             each with the part this food adds drawn striped. Past a
 *             calorie target the stripe turns to the warning colour
 *             before anything is committed.
 *   add       one button; "Change the details" opens the full form for
 *             the rare time the label is wrong.
 *
 * NutritionSection mounts this through its `addView` prop for a food
 * that carries its own numbers (lib/diet/foodDay.js isKnownFood), on a
 * phone, in the new design. It writes nothing: `onAdd` is
 * NutritionSection's own insert. Classic and the desktop panel keep the
 * form.
 */
import { useMemo, useState } from 'react';
import { Sheet, Button } from '../ui';
import { MARK, scaleFood, previewOf, amountsFor } from '../../../lib/diet/foodDay';
import './food.css';

const int = v => Math.round(Number(v) || 0).toLocaleString('en-GB');

export default function FoodAdd({ food, rows, onAdd, onDetails, onClose }) {
  const unit = food.serving_unit === 'ml' ? 'ml' : 'g';
  const base = Math.max(1, Math.round(Number(food.serving_g) || 100));
  const [amount, setAmount] = useState(base);
  const [busy, setBusy] = useState(false);
  const amounts = useMemo(() => amountsFor(base), [base]);
  const scaled = useMemo(() => scaleFood(food, amount), [food, amount]);
  const preview = useMemo(() => previewOf(rows, scaled), [rows, scaled]);
  const step = n => setAmount(a => Math.max(5, Math.min(2000, a + n)));
  const add = async () => {
    if (busy) return;
    setBusy(true);
    try { await onAdd(scaled); } finally { setBusy(false); }
  };
  return (
    <Sheet title={food.food_name} eyebrow={food.brand || undefined} placement="bottom" width={480} onClose={onClose} testId="food-add"
           footer={(
             <div className="cx-fa-foot">
               <Button variant="primary" block onClick={add} disabled={busy} data-testid="food-add-go">
                 {busy ? 'Adding…' : `Add ${int(scaled.calories)} kcal to the day`}
               </Button>
               <button type="button" className="cx-fd-link cx-fa-details" onClick={onDetails} data-testid="food-add-details">Change the details</button>
             </div>
           )}>
      <div className="cx-fa">
        <div className="cx-fa-step" role="group" aria-label="Amount">
          <button type="button" onClick={() => step(-10)} aria-label={`10 ${unit} less`} data-testid="food-add-less">−</button>
          <output className="cx-fa-amt" aria-live="polite" data-testid="food-add-amount"><b>{int(amount)}</b> {unit}</output>
          <button type="button" onClick={() => step(10)} aria-label={`10 ${unit} more`} data-testid="food-add-more">+</button>
        </div>
        <div className="cx-fa-quick" role="group" aria-label="Common amounts">
          {amounts.map(a => (
            <button key={a} type="button" className={a === amount ? 'is-on' : ''} aria-pressed={a === amount} onClick={() => setAmount(a)}>{int(a)} {unit}</button>
          ))}
        </div>
        <h3 className="cx-fa-h">Takes the day to</h3>
        <div className="cx-fa-rows" data-testid="food-add-preview">
          {preview.map(r => (
            <div key={r.name} className={`cx-fa-row is-${r.state}`} data-macro={r.name}>
              <span className="cx-fa-n">{r.name}</span>
              <span className={`cx-fd-track is-${r.state === 'over' ? 'under' : r.state}`} aria-hidden="true">
                <i style={{ width: `${(r.from * 100).toFixed(1)}%` }} />
                <b className={r.state === 'over' ? 'is-over' : ''} style={{ left: `${(r.from * 100).toFixed(1)}%`, width: `${(Math.max(0, r.to - r.from) * 100).toFixed(1)}%` }} />
                {r.goal > 0 && <u style={{ left: `${MARK * 100}%` }} />}
              </span>
              <span className="cx-fa-v cx-num">
                {r.state === 'over'
                  ? <><b>{int(r.next - r.goal)}</b> over</>
                  : <><b>{int(r.next)}</b>{r.goal > 0 ? `/${int(r.goal)}` : ''}{r.unit && r.unit !== 'kcal' ? ` ${r.unit}` : ''}</>}
              </span>
            </div>
          ))}
        </div>
        <p className="cx-fa-note">The striped part is this food. {food.source_note || ''}</p>
      </div>
    </Sheet>
  );
}
