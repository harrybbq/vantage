/**
 * Background for the page you're on, in the console and the climb.
 *
 * A picture a page: Calendar, Food and Vitals each have their own, though
 * they are one route (lib/backgrounds/pages.js). Until a page is given one
 * it shows the picture its section already had, and the sheet says so:
 * choosing or removing here is always about this page only. `S.backgrounds`
 * and `S.bgFx` are the same ones classic shows. App owns the writes (the
 * file picker, the crop modal, remove, and the dim and blur values); this
 * sheet only offers them.
 *
 * Opened from the shell's image button (desktop top bar, phone app bar).
 *   info  { from: 'own' | 'shared' | null, others, full, elsewhere, onShared }
 *         from App. A shell that has none still works; it says less.
 */
import Icon from '../../../components/Icon';
import { Sheet } from '../ui';

/** Whose picture this is, in a few plain words. */
function whose({ photo, from, others }) {
  if (photo && from === 'shared' && others) return `The same picture as ${others}. Anything you change here is for this page only.`;
  if (photo) return 'Shown behind this page only, on every device you sign in on.';
  return 'Pick a photo for this page. Each page can have its own.';
}

export default function BackgroundSheet({ title, photo, fx, info = null, onChoose, onRemove, onFx, onClose }) {
  const dim = Math.round((fx && fx.dim) || 0);
  const blur = Math.round((fx && fx.blur) || 0);
  const { from = null, others = '', full = false, elsewhere = '', onShared = null } = info || {};
  const shared = !!photo && from === 'shared' && !!others;
  return (
    <Sheet title="Background" eyebrow={title} onClose={onClose} testId="cx-shell-bg" className="cx-shell-bg" width={400}>
      <div className="cx-shell-bg-body">
        <div className={`cx-shell-bg-preview${photo ? '' : ' is-empty'}`} aria-hidden="true">
          {photo
            ? <img src={photo} alt="" style={{ filter: blur ? `blur(${Math.min(blur, 12)}px)` : undefined }} />
            : <Icon name="image" size={22} strokeWidth={1.5} />}
          {photo && dim > 0 && <span className="cx-shell-bg-preview-dim" style={{ opacity: dim / 100 }} />}
        </div>
        <p className="cx-t13 cx-muted cx-shell-bg-note" data-testid="cx-shell-bg-whose">{whose({ photo, from, others })}</p>
        {full && (
          <p className="cx-t13 cx-shell-bg-note cx-shell-bg-full" role="status">
            Your pictures have reached their limit, so there is no room for another one here.
            {elsewhere ? ` Take one off another page first. The biggest are on ${elsewhere}.` : ''}
          </p>
        )}
        <div className="cx-shell-bg-actions">
          <button type="button" className="cx-btn cx-btn--primary" onClick={onChoose} disabled={full}>
            <Icon name="upload" size={16} strokeWidth={1.75} />
            {shared ? 'Choose one for this page' : photo ? 'Replace photo' : 'Choose a photo'}
          </button>
          {photo && (
            <button type="button" className="cx-btn" onClick={onRemove}>
              <Icon name="trash-2" size={16} strokeWidth={1.75} />{shared ? 'Take it off this page' : 'Remove'}
            </button>
          )}
          {!photo && onShared && (
            <button type="button" className="cx-btn" onClick={onShared}>
              {others ? `Use the one on ${others}` : 'Put the old one back'}
            </button>
          )}
        </div>
        {photo && (
          <div className="cx-shell-bg-fx">
            <label className="cx-shell-bg-range">
              <span className="cx-shell-bg-range-head"><span>Dim</span><span className="cx-num">{dim}%</span></span>
              <input type="range" min="0" max="80" step="1" value={dim}
                     onChange={e => onFx({ dim: Number(e.target.value), blur })} />
            </label>
            <label className="cx-shell-bg-range">
              <span className="cx-shell-bg-range-head"><span>Blur</span><span className="cx-num">{blur} px</span></span>
              <input type="range" min="0" max="40" step="1" value={blur}
                     onChange={e => onFx({ dim, blur: Number(e.target.value) })} />
            </label>
          </div>
        )}
      </div>
    </Sheet>
  );
}
