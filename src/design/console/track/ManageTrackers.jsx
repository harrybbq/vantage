/**
 * Manage trackers: what fills each one in (auto-fill), add, change, remove.
 *
 * Same actions as the classic Trackers list on Track: "Add tracker"
 * opens the app's add-tracker modal through onOpenModal (so App's
 * free-tier cap still applies), auto-fill opens the classic
 * AutoFillModal (the caller mounts it), and remove is classic's own
 * (lib/trackers/past.js removeTracker), after a confirm.
 *
 * Changing one opens its form in the row: the name, unit, daily amount, the
 * days it is for, days a week and what else it counts for, and Remove (it was a bin on the row; two
 * icons there left a phone no room for the name). What a change writes,
 * and what the days already logged make of it, is lib/trackers/edit.js.
 */
import { useId, useState } from 'react';
import { Sheet, Button } from '../ui';
import { ruleChip, ruleLabel } from '../../../lib/trackers/autoLog';
import { recoveryProvider } from '../../../lib/vitals/recoverySource';
import { editTracker } from '../../../lib/trackers/edit';
import { cleanDays, daysOf, sayDays } from '../../../lib/trackers/days';
import DayPicker from '../../../components/trackers/DayPicker';
import { removeTracker } from '../../../lib/trackers/past';
import { trackerWeeklyCoins, getTodayStr } from '../../../utils/helpers';
import { ratingName } from '../../../lib/ratings/names';
import TIcon from './icons';
import { ask } from '../../../lib/ask';

/** Every tracker counts toward Track. This is the number it is shared with, if any; what else a tracker is filed under stays. */
const sharesWith = c => (c === 'fitness' || c === 'social' ? c : '');

function EditForm({ t, filled, onSave, onCancel, onRemove }) {
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const id = k => `cx-te-${uid}-${k}`;
  const number = t.type !== 'boolean';
  const [form, setForm] = useState({
    name: t.name || '', unit: t.unit || '', dailyGoal: t.dailyGoal ?? '', weeklyTarget: t.weeklyTarget ?? '', days: cleanDays(t.days), also: sharesWith(t.category),
  });
  const set = k => e => setForm(f => ({ ...f, [k]: e.target.value }));
  return (
    <form className="cx-track-tedit" data-testid="tracker-edit"
          onSubmit={e => { e.preventDefault(); if (form.name.trim()) onSave({ ...form, ...(form.also !== sharesWith(t.category) ? { category: form.also || 'general' } : null) }); }}>
      <div className="cx-field">
        <label className="cx-label" htmlFor={id('name')}>Name</label>
        <input id={id('name')} className="cx-input" type="text" value={form.name} maxLength={60} onChange={set('name')} data-testid="tracker-edit-name" />
      </div>
      <DayPicker value={form.days} onChange={days => setForm(f => ({ ...f, days }))} testId="tracker-edit-days" />
      <div className="cx-track-tedit-two">
        {number && (
          <div className="cx-field">
            <label className="cx-label" htmlFor={id('goal')}>A day</label>
            <input id={id('goal')} className="cx-input" inputMode="decimal" value={form.dailyGoal} placeholder="Any amount"
                   onChange={e => setForm(f => ({ ...f, dailyGoal: e.target.value.replace(/[^\d.]/g, '') }))} data-testid="tracker-edit-daily" />
          </div>
        )}
        {number && (
          <div className="cx-field">
            <label className="cx-label" htmlFor={id('unit')}>Unit</label>
            <input id={id('unit')} className="cx-input" type="text" value={form.unit} maxLength={12} placeholder="km, g, pages" onChange={set('unit')} data-testid="tracker-edit-unit" />
          </div>
        )}
        <div className="cx-field">
          <label className="cx-label" htmlFor={id('week')}>Days a week</label>
          <select id={id('week')} className="cx-input" value={form.days ? form.days.length : form.weeklyTarget} disabled={!!form.days} onChange={set('weeklyTarget')} data-testid="tracker-edit-week">
            <option value="">No target</option>
            {[1, 2, 3, 4, 5, 6, 7].map(n => <option key={n} value={n}>{n}</option>)}
          </select>
        </div>
        <div className="cx-field">
          <label className="cx-label" htmlFor={id('cat')}>Also counts for</label>
          <select id={id('cat')} className="cx-input" value={form.also} onChange={set('also')} data-testid="tracker-edit-category">
            <option value="">Nothing else</option>
            {['fitness', 'social'].map(c => <option key={c} value={c}>{ratingName(c)}</option>)}
          </select>
        </div>
      </div>
      {form.also !== sharesWith(t.category) && (
        <p className="cx-track-hint" role="status" data-testid="tracker-edit-also">Days you have already logged will count this way too.</p>
      )}
      <p className="cx-track-hint">
        Everything you have logged stays. Days before today keep the target and the days they had.{filled ? ` It still fills in by itself: ${filled}.` : ''}
      </p>
      <div className="cx-track-tedit-acts">
        <Button variant="primary" type="submit" disabled={!form.name.trim()} data-testid="tracker-edit-save">Save</Button>
        <Button onClick={onCancel}>Cancel</Button>
        <Button variant="danger" iconOnly icon="trash-2" label={`Remove ${t.name}`} onClick={onRemove} data-testid="tracker-edit-remove" />
      </div>
    </form>
  );
}

export default function ManageTrackers({ S, update, onClose, onOpenModal, onAuto }) {
  const trackers = S.trackers || [];
  // WHOOP Recovery / Oura Readiness by name on a recovery rule's chip.
  const recProvider = recoveryProvider(S);
  const [editing, setEditing] = useState(null);     // tracker id
  async function remove(t) {
    if (!(await ask({ title: `Remove “${t.name}”?`, body: 'Its past ticks stay in your history.', yes: 'Remove', danger: true }))) return;
    update(prev => removeTracker(prev, t.id));
  }
  return (
    <Sheet title="Manage trackers" eyebrow={`${trackers.length} tracker${trackers.length === 1 ? '' : 's'}`} onClose={onClose}
           className="cx-track-manage" testId="track-manage"
           footer={<Button variant="primary" block icon="plus" onClick={() => { onClose(); onOpenModal('addTrackerModal'); }}>Add tracker</Button>}>
      {!trackers.length && <p className="cx-track-empty">No trackers yet. Add one for anything you want to do regularly.</p>}
      <ul className="cx-track-mlist">
        {trackers.map(t => {
          const chip = ruleChip(t, recProvider);
          const coins = t.weeklyTarget ? trackerWeeklyCoins(t) : 0;
          return (
            <li key={t.id} className={`cx-track-mrow${editing === t.id ? ' is-edit' : ''}`}>
              <span className="cx-track-mdot" style={{ background: t.color || 'var(--cx-accent)' }} aria-hidden="true" />
              <span className="cx-track-mmain">
                <span className="cx-track-mname">{t.name}</span>
                <span className="cx-track-mmeta">
                  {t.type === 'boolean' ? 'Yes or no' : (t.unit ? `Number · ${t.unit}` : 'Number')}
                  {daysOf(t) ? ` · ${sayDays(t.days)}` : t.weeklyTarget ? ` · ${t.weeklyTarget} a week` : ''}
                  {coins ? ` · ${coins} coins` : ''}
                </span>
              </span>
              <button type="button" className={`cx-chip cx-track-autochip${chip ? ' is-on' : ''}`}
                      title={ruleLabel(t, recProvider) ? `Filled in automatically: ${ruleLabel(t, recProvider)}` : 'Fill this in from synced data'}
                      onClick={() => onAuto(t)}>
                <TIcon name="zap" size={12} />{chip || 'Auto-fill'}
              </button>
              <Button variant="ghost" iconOnly icon="pencil" label={`Change ${t.name}`} aria-expanded={editing === t.id}
                      onClick={() => setEditing(e => (e === t.id ? null : t.id))} data-testid="tracker-edit-open" />
              {editing === t.id && (
                <EditForm t={t} filled={ruleLabel(t, recProvider)} onCancel={() => setEditing(null)} onRemove={() => remove(t)}
                          onSave={form => { update(prev => editTracker(prev, t.id, form, { today: getTodayStr() })); setEditing(null); }} />
              )}
            </li>
          );
        })}
      </ul>
    </Sheet>
  );
}
