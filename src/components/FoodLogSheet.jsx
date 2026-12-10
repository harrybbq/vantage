import { createPortal } from 'react-dom';
import Icon from './Icon';
import { backdropClose } from '../utils/backdropClose';
import { useFoodForm, MEAL_TYPES, FIELD_DEFS } from '../hooks/useFoodForm';

export default function FoodLogSheet({ userId, logDate, onClose, onSaved, prefill, onSaveMeal }) {
  const { form, set, saving, error, share, setShare, shareProblem, handleSave, savedMeal, handleSaveMeal } =
    useFoodForm({ userId, logDate, onClose, onSaved, prefill, onSaveMeal });

  const inputStyle = {
    padding: '10px 12px', border: '1px solid var(--border)', borderRadius: 'var(--radius-md)',
    background: 'var(--bg-base)', color: 'var(--text)', fontSize: 'var(--text-sm)',
    fontFamily: 'var(--sans)', width: '100%', boxSizing: 'border-box',
  };
  const labelStyle = {
    fontSize: 'var(--text-xs)', fontFamily: 'var(--mono)', color: 'var(--text-muted)',
    textTransform: 'uppercase', letterSpacing: '1px', marginBottom: '4px', display: 'block',
  };

  /* Portalled for the same reason as FoodSearch: this renders from
   * inside NutritionSection's .card, whose backdrop-filter makes it a
   * containing block for position:fixed, so `inset:0` meant "the
   * nutrition card" rather than "the viewport". */
  return createPortal(
    <div
      style={{ position: 'fixed', inset: 0, zIndex: 500, background: 'rgba(0,0,0,.45)', display: 'flex', alignItems: 'flex-end' }}
      {...backdropClose(() => onClose())}
    >
      <div style={{ width: '100%', background: 'var(--bg-base)', borderRadius: '20px 20px 0 0', padding: '24px 20px 44px', animation: 'sheet-up 300ms cubic-bezier(0.34,1.56,0.64,1) both', maxHeight: '92dvh', overflowY: 'auto' }}>
        {/* Handle */}
        <div style={{ width: '40px', height: '4px', background: 'var(--border)', borderRadius: '2px', margin: '0 auto 20px' }} />

        {/* Title row */}
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '20px' }}>
          <h3 style={{ margin: 0, fontSize: 'var(--text-md)', color: 'var(--text)', fontFamily: 'var(--serif)' }}>Log Food</h3>
          <button onClick={onClose} style={{ background: 'none', border: 'none', fontSize: '18px', color: 'var(--text-muted)', cursor: 'pointer', padding: '4px 8px', display: 'inline-flex' }} aria-label="Close"><Icon name="x" size={16} /></button>
        </div>

        {/* Meal type chips */}
        <div style={{ marginBottom: '18px' }}>
          <span style={labelStyle}>Meal</span>
          <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
            {MEAL_TYPES.map(m => (
              <button key={m} onClick={() => set('meal_type', m)}
                style={{ padding: '6px 14px', borderRadius: 'var(--radius-full)', border: '1px solid var(--border)', background: form.meal_type === m ? 'var(--em)' : 'transparent', color: form.meal_type === m ? '#fff' : 'var(--text-mid)', fontSize: 'var(--text-sm)', cursor: 'pointer', fontFamily: 'var(--sans)', textTransform: 'capitalize' }}>
                {m}
              </button>
            ))}
          </div>
        </div>

        {/* Food name + brand */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '12px', marginBottom: '18px' }}>
          <div>
            <label style={labelStyle}>Food name *</label>
            <input value={form.food_name} onChange={e => set('food_name', e.target.value)} style={inputStyle} placeholder="e.g. Chicken breast" autoFocus />
          </div>
          <div style={{ display: 'flex', gap: '10px' }}>
            <div style={{ flex: 2 }}>
              <label style={labelStyle}>Brand (optional)</label>
              <input value={form.brand} onChange={e => set('brand', e.target.value)} style={inputStyle} placeholder="e.g. Tesco" />
            </div>
            <div style={{ flex: 1 }}>
              <label style={labelStyle}>Serving ({form.serving_unit})</label>
              <div style={{ display: 'flex', gap: '6px' }}>
                <input type="number" value={form.serving_g} onChange={e => set('serving_g', e.target.value)} style={{ ...inputStyle, flex: 1, minWidth: 0 }} placeholder="100" min="0" step="1" />
                <div style={{ display: 'inline-flex', border: '1px solid var(--border)', borderRadius: 'var(--radius-md)', overflow: 'hidden', flexShrink: 0 }}>
                  {['g', 'ml'].map(u => (
                    <button key={u} type="button" onClick={() => set('serving_unit', u)}
                      style={{ padding: '0 10px', border: 'none', background: form.serving_unit === u ? 'var(--em)' : 'transparent', color: form.serving_unit === u ? '#fff' : 'var(--text-mid)', fontFamily: 'var(--mono)', fontSize: 'var(--fs-floor)', cursor: 'pointer' }}>
                      {u}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Macro fields — 2 column grid */}
        <div style={{ marginBottom: '8px' }}>
          <span style={labelStyle}>Nutrition per serving</span>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
            {FIELD_DEFS.map(f => (
              <div key={f.key}>
                <label style={{ ...labelStyle, marginBottom: '3px' }}>{f.label} <span style={{ color: 'var(--text-muted)', fontStyle: 'normal' }}>({f.unit})</span></label>
                <input
                  type="number"
                  value={form[f.key]}
                  onChange={e => set(f.key, e.target.value)}
                  style={inputStyle}
                  placeholder="0"
                  min="0"
                  step={f.step}
                />
              </div>
            ))}
          </div>
        </div>

        {error && <div style={{ color: '#e05252', fontSize: 'var(--text-xs)', marginBottom: '10px', fontFamily: 'var(--mono)' }}>{error}</div>}

        {/* Save as reusable meal template */}
        {onSaveMeal && (
          <button onClick={handleSaveMeal} type="button"
            style={{ width: '100%', marginTop: '6px', padding: '10px', borderRadius: 'var(--radius-md)', border: '1px dashed var(--border)', background: 'transparent', color: savedMeal ? 'var(--em-text)' : 'var(--text-muted)', cursor: 'pointer', fontFamily: 'var(--mono)', fontSize: 'var(--fs-floor)', letterSpacing: '1px', textTransform: 'uppercase', transition: 'color .15s' }}>
            {savedMeal ? 'Saved to your meals' : 'Save as a meal for later'}
          </button>
        )}

        {/* Share it, for whoever searches for it next. Only offered
            when the entry would actually be worth finding — see
            contributionProblem. */}
        {userId && !shareProblem && (
          <label className="fls-share">
            <input type="checkbox" checked={share} onChange={e => setShare(e.target.checked)} />
            <span>
              <b>Add to the shared food database</b>
              <em>Other users searching for this will find it. Your name is not attached.</em>
            </span>
          </label>
        )}

        {/* Action buttons */}
        <div style={{ display: 'flex', gap: '10px', marginTop: '12px' }}>
          <button onClick={onClose} style={{ flex: 1, padding: '12px', borderRadius: 'var(--radius-md)', border: '1px solid var(--border)', background: 'transparent', color: 'var(--text-mid)', cursor: 'pointer', fontFamily: 'var(--sans)', fontSize: 'var(--text-sm)' }}>
            Cancel
          </button>
          <button onClick={handleSave} disabled={saving}
            style={{ flex: 2, padding: '12px', borderRadius: 'var(--radius-md)', border: 'none', background: saving ? 'var(--border)' : 'var(--em)', color: '#fff', cursor: saving ? 'default' : 'pointer', fontFamily: 'var(--sans)', fontSize: 'var(--text-sm)', fontWeight: 600 }}>
            {saving ? 'Saving…' : 'Save Entry'}
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
}
