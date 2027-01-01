/**
 * The money modals: a new savings goal, a contribution, and the goal's
 * editor. Moved out of Modals.jsx on 2026-12-09, when Money became the
 * owner's only: Modals imports this file lazily behind MONEY_IN_BUILD,
 * so a store build leaves it out, and mounts it only when useMoney()
 * says the account may see Money.
 *
 * Every write is additive on `prev` (a new goal, a changed goal, one
 * goal removed by its own Delete), exactly as before the move.
 */
import { ask } from '../../lib/ask';
import { useState, useRef, useEffect } from 'react';
import Icon from '../Icon';
import { Modal } from '../Modals';
import { addMoney } from '../../lib/savings/contribute';
import { payersOf } from '../../lib/savings/pots';

// ── Add Savings Goal (F4 Sprint 2) ──
function AddSavingsGoalModal({ openId, onClose, achievements, onAdd }) {
  const [form, setForm] = useState({ name: '', icon: '💰', target: '', achievementId: '', targetDate: '', image: null });
  function submit() {
    const target = parseFloat(form.target);
    if (!form.name.trim() || !target || target <= 0) return;
    onAdd({
      id: 'sv' + Date.now(),
      name: form.name.trim(),
      icon: form.icon || '💰',
      target,
      current: 0,
      contributions: [],
      achievementId: form.achievementId || null,
      targetDate: form.targetDate || null,
      image: form.image || null,
      createdAt: new Date().toISOString(),
    });
    setForm({ name: '', icon: '💰', target: '', achievementId: '', targetDate: '', image: null });
    onClose('addSavingsGoalModal');
  }
  const linkable = (achievements || []).filter(a => !a.completed);
  return (
    <Modal id="addSavingsGoalModal" openId={openId} onClose={onClose}>
      <h3>New Savings Goal</h3>
      <div className="fg"><label>Name</label><input type="text" placeholder="e.g. First Home" value={form.name} onChange={e => setForm(f => ({ ...f, name: e.target.value }))} /></div>
      <div className="fg">
        <label>Icon</label>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '5px' }}>
          {['💰','🏠','🚗','💍','✈️','🎓','🏥','📱','🎮','💸'].map(e => (
            <button key={e} type="button" onClick={() => setForm(f => ({ ...f, icon: e }))}
              style={{ fontSize: '18px', padding: '4px', borderRadius: '7px', cursor: 'pointer', lineHeight: 1,
                border: form.icon === e ? '2px solid var(--em)' : '2px solid transparent',
                background: form.icon === e ? 'rgba(42,158,98,0.15)' : 'rgba(0,0,0,0.06)',
              }}>{e}</button>
          ))}
        </div>
      </div>
      <div className="fg"><label>Target (£)</label><input type="number" min="1" step="any" placeholder="10000" value={form.target} onChange={e => setForm(f => ({ ...f, target: e.target.value }))} /></div>
      <div className="fg">
        <label>Target date (optional)</label>
        <input type="date" value={form.targetDate} onChange={e => setForm(f => ({ ...f, targetDate: e.target.value }))} />
        <div style={{ fontFamily: 'var(--mono)', fontSize: 'var(--fs-floor)', color: 'var(--text-muted)', marginTop: '4px' }}>
          Lets the card show a monthly contribution target.
        </div>
      </div>
      <SavingsImagePicker
        image={form.image}
        onChange={img => setForm(f => ({ ...f, image: img }))}
      />
      {linkable.length > 0 && (
        <div className="fg">
          <label>Link to an achievement (optional)</label>
          <select value={form.achievementId} onChange={e => setForm(f => ({ ...f, achievementId: e.target.value }))}>
            <option value="">— none —</option>
            {linkable.map(a => <option key={a.id} value={a.id}>{a.icon} {a.name}</option>)}
          </select>
          <div style={{ fontFamily: 'var(--mono)', fontSize: 'var(--fs-floor)', color: 'var(--text-muted)', marginTop: '4px' }}>
            Linked achievement auto-completes when this goal hits target.
          </div>
        </div>
      )}
      <div className="modal-actions">
        <button className="btn btn-ghost" onClick={() => onClose('addSavingsGoalModal')}>Cancel</button>
        <button className="btn btn-primary" onClick={submit}>Create</button>
      </div>
    </Modal>
  );
}

/**
 * Image picker for savings goals. Resizes client-side to 600px on the
 * long edge as JPEG @ 0.78 so we don't blow up the user_data JSON blob.
 * Typical output: 30-60 KB. The original file is never persisted.
 */
function SavingsImagePicker({ image, onChange }) {
  // Ref instead of a shared element id — the Add and Edit modals are
  // both mounted, so a hardcoded id collided (getElementById returned
  // the wrong modal's input and the picker silently did nothing).
  const inputRef = useRef(null);
  function pick() { inputRef.current?.click(); }
  function onFile(e) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const reader = new FileReader();
    reader.onload = ev => {
      const img = new Image();
      img.onload = () => {
        const MAX = 600;
        const scale = Math.min(1, MAX / Math.max(img.width, img.height));
        const w = Math.round(img.width * scale);
        const h = Math.round(img.height * scale);
        const canvas = document.createElement('canvas');
        canvas.width = w; canvas.height = h;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, w, h);
        onChange(canvas.toDataURL('image/jpeg', 0.78));
      };
      img.src = ev.target.result;
    };
    reader.readAsDataURL(file);
  }
  return (
    <div className="fg">
      <label>Photo (optional)</label>
      <input ref={inputRef} type="file" accept="image/*" style={{ display: 'none' }} onChange={onFile} />
      <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
        <div
          onClick={pick}
          style={{
            width: 64, height: 64, borderRadius: 10, cursor: 'pointer',
            border: '1px dashed var(--border)',
            background: image
              ? `center/cover no-repeat url(${image})`
              : 'linear-gradient(135deg, rgba(var(--em-rgb),.18), rgba(var(--em-rgb),.06))',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            fontSize: 22, color: 'var(--em-text)', overflow: 'hidden',
          }}
          title="Click to choose a photo"
        >{!image && <Icon name="image" size={26} strokeWidth={1.5} style={{ opacity: 0.5 }} />}</div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
          <button type="button" className="btn btn-ghost" onClick={pick} style={{ padding: '6px 12px' }}>
            {image ? 'Change photo' : 'Choose photo'}
          </button>
          {image && (
            <button type="button" className="btn btn-ghost" onClick={() => onChange(null)} style={{ padding: '4px 12px', color: 'rgb(220,60,60)', fontSize: 12 }}>
              Remove
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

// ── Add Contribution to a Savings Goal ──
function AddContributionModal({ openId, onClose, savings, accounts, onAdd }) {
  // openId format: 'addContributionModal:<savingsId>'
  const isOpen = typeof openId === 'string' && openId.startsWith('addContributionModal:');
  const goalId = isOpen ? openId.split(':')[1] : null;
  const goal = goalId ? (savings || []).find(g => g.id === goalId) : null;
  const [form, setForm] = useState({ amount: '', note: '', into: '' });
  useEffect(() => { if (goalId) setForm({ amount: '', note: '', into: '' }); }, [goalId]);
  if (!isOpen || !goal) return null;
  // A pot with accounts holds what they hold, so the money goes in one.
  const payers = payersOf(goal, accounts);
  function submit() {
    const amount = parseFloat(form.amount);
    if (!amount || amount === 0) return;
    onAdd(goalId, { id: 'c' + Date.now(), amount, note: form.note.trim() || null, ts: new Date().toISOString() }, form.into || null);
    onClose(openId);
  }
  return (
    <Modal id={openId} openId={openId} onClose={onClose}>
      <h3>Add to {goal.name}</h3>
      <div className="fg"><label>Amount (£) — negative to subtract</label><input type="number" step="any" placeholder="200" value={form.amount} onChange={e => setForm(f => ({ ...f, amount: e.target.value }))} autoFocus /></div>
      {payers.length > 0 && (
        <div className="fg"><label>Account</label>
          <select value={form.into || payers[0].id} onChange={e => setForm(f => ({ ...f, into: e.target.value }))}>
            {payers.map(a => <option key={a.id} value={a.id}>{a.name || 'Account'}</option>)}
          </select>
          <div style={{ fontFamily: 'var(--mono)', fontSize: 'var(--fs-floor)', color: 'var(--text-muted)', marginTop: '4px' }}>Its balance moves by this much too.</div>
        </div>
      )}
      <div className="fg"><label>Note (optional)</label><input type="text" placeholder="e.g. Bonus, Tax refund" value={form.note} onChange={e => setForm(f => ({ ...f, note: e.target.value }))} /></div>
      <div className="modal-actions">
        <button className="btn btn-ghost" onClick={() => onClose(openId)}>Cancel</button>
        <button className="btn btn-primary" onClick={submit}>Add</button>
      </div>
    </Modal>
  );
}

// ── Edit Savings Goal ──
function EditSavingsGoalModal({ openId, onClose, savings, achievements, onEdit, onDelete }) {
  const isOpen = typeof openId === 'string' && openId.startsWith('editSavingsGoalModal:');
  const goalId = isOpen ? openId.split(':')[1] : null;
  const goal = goalId ? (savings || []).find(g => g.id === goalId) : null;
  const [form, setForm] = useState({ name: '', icon: '💰', target: '', achievementId: '', targetDate: '', image: null });
  useEffect(() => {
    if (goal) setForm({
      name: goal.name || '',
      icon: goal.icon || '💰',
      target: String(goal.target || ''),
      achievementId: goal.achievementId || '',
      targetDate: goal.targetDate || '',
      image: goal.image || null,
    });
  }, [goalId]);
  if (!isOpen || !goal) return null;
  function submit() {
    const target = parseFloat(form.target);
    if (!form.name.trim() || !target || target <= 0) return;
    onEdit(goalId, {
      name: form.name.trim(),
      icon: form.icon || '💰',
      target,
      achievementId: form.achievementId || null,
      targetDate: form.targetDate || null,
      image: form.image || null,
    });
    onClose(openId);
  }
  async function handleDelete() {
    if (!(await ask({ title: 'Delete this savings goal?', body: 'What you have paid into it goes from its history. This can’t be undone.', yes: 'Delete the goal', danger: true, classic: 'Delete this savings goal? Contribution history will be lost. This cannot be undone.' }))) return;
    onDelete(goalId);
    onClose(openId);
  }
  const linkable = (achievements || []).filter(a => !a.completed || a.id === goal.achievementId);
  return (
    <Modal id={openId} openId={openId} onClose={onClose}>
      <h3>Edit Savings Goal</h3>
      <div className="fg"><label>Name</label><input type="text" value={form.name} onChange={e => setForm(f => ({ ...f, name: e.target.value }))} /></div>
      <div className="fg">
        <label>Icon</label>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '5px' }}>
          {['💰','🏠','🚗','💍','✈️','🎓','🏥','📱','🎮','💸'].map(e => (
            <button key={e} type="button" onClick={() => setForm(f => ({ ...f, icon: e }))}
              style={{ fontSize: '18px', padding: '4px', borderRadius: '7px', cursor: 'pointer', lineHeight: 1,
                border: form.icon === e ? '2px solid var(--em)' : '2px solid transparent',
                background: form.icon === e ? 'rgba(42,158,98,0.15)' : 'rgba(0,0,0,0.06)',
              }}>{e}</button>
          ))}
        </div>
      </div>
      <div className="fg"><label>Target (£)</label><input type="number" min="1" step="any" value={form.target} onChange={e => setForm(f => ({ ...f, target: e.target.value }))} /></div>
      <div className="fg">
        <label>Target date (optional)</label>
        <input type="date" value={form.targetDate} onChange={e => setForm(f => ({ ...f, targetDate: e.target.value }))} />
      </div>
      <SavingsImagePicker
        image={form.image}
        onChange={img => setForm(f => ({ ...f, image: img }))}
      />
      <div className="fg">
        <label>Linked achievement</label>
        <select value={form.achievementId} onChange={e => setForm(f => ({ ...f, achievementId: e.target.value }))}>
          <option value="">— none —</option>
          {linkable.map(a => <option key={a.id} value={a.id}>{a.icon} {a.name}</option>)}
        </select>
      </div>
      <div className="modal-actions" style={{ justifyContent: 'space-between' }}>
        <button className="btn btn-ghost" onClick={handleDelete} style={{ color: 'rgb(220,60,60)' }}>Delete</button>
        <div style={{ display: 'flex', gap: '8px' }}>
          <button className="btn btn-ghost" onClick={() => onClose(openId)}>Cancel</button>
          <button className="btn btn-primary" onClick={submit}>Save</button>
        </div>
      </div>
    </Modal>
  );
}

export default function SavingsModals({ openId, onClose, S, update }) {
  // ── Savings goals (F4 Sprint 2) ──
  function handleAddSavingsGoal(goal) {
    update(prev => ({ ...prev, savings: [...(prev.savings || []), goal] }));
  }
  function handleEditSavingsGoal(id, patch) {
    update(prev => ({
      ...prev,
      savings: (prev.savings || []).map(g => g.id === id ? { ...g, ...patch } : g),
    }));
  }
  function handleDeleteSavingsGoal(id) {
    update(prev => ({
      ...prev,
      savings: (prev.savings || []).filter(g => g.id !== id),
    }));
  }
  function handleAddContribution(goalId, contribution, accountId) {
    // Append + recompute + fire any linked achievement. The body moved
    // to lib/savings/contribute.js when the monthly plan post became a
    // second caller — two copies of "a pot crossed its target" would
    // have drifted, and the copy that drifted would be the one that
    // stopped paying the reward.
    update(prev => addMoney(prev, goalId, contribution, { accountId }));
  }

  return (
    <>
      <AddSavingsGoalModal openId={openId} onClose={onClose} achievements={S.achievements} onAdd={handleAddSavingsGoal} />
      <AddContributionModal openId={openId} onClose={onClose} savings={S.savings} accounts={S.savingsAccounts} onAdd={handleAddContribution} />
      <EditSavingsGoalModal openId={openId} onClose={onClose} savings={S.savings} achievements={S.achievements} onEdit={handleEditSavingsGoal} onDelete={handleDeleteSavingsGoal} />
    </>
  );
}
