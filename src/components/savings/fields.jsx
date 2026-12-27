/** Small inputs the savings screens share. */
import { useState } from 'react';

/**
 * A number that is saved when you leave the field or press Enter, not on
 * every keystroke: "15000" typed into a balance passes through 1, 15 and
 * 150, and each would be a real balance, a month's snapshot and a new
 * forecast.
 */
export function CommitInput({ value, onCommit, ...rest }) {
  const [draft, setDraft] = useState(null);
  const saved = value == null ? '' : String(value);
  const commit = () => {
    if (draft != null && draft !== saved) onCommit(draft);
    setDraft(null);
  };
  return (
    <input
      type="number" inputMode="decimal" {...rest}
      value={draft != null ? draft : saved}
      onChange={e => setDraft(e.target.value)}
      onBlur={commit}
      onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur(); else if (e.key === 'Escape') setDraft(null); }}
    />
  );
}

/** Pick an account; `none` is the wording of the empty choice. */
export function AccountSelect({ accounts, value, onChange, none = 'account: none', label, skip = null }) {
  return (
    <select className="sb-field" value={value || ''} aria-label={label} onChange={e => onChange(e.target.value || null)}>
      <option value="">{none}</option>
      {accounts.filter(a => a.id !== skip).map(a => <option key={a.id} value={a.id}>{a.name || 'Account'}</option>)}
    </select>
  );
}

export const uid = p => p + Date.now().toString(36) + Math.round(Math.random() * 1e4).toString(36);
