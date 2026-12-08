/**
 * The new design's notice: a banner under the page title, one at a time.
 *
 * It replaces classic's pill (components/CoinToast) in the new design
 * only. Under the title it is clear of the thumb and of the tab bar, and
 * the queue (hooks/useNoticeQueue) means a notice is never replaced by
 * the next one: it waits, and the banner says "2 of 3".
 *
 * A tap puts it away early. The region is polite to a screen reader; a
 * problem is assertive. Motion is the tokens', so reduced motion stills it.
 */
import { useEffect, useRef, useState } from 'react';
import Icon from '../../../components/Icon';
import './notices.css';

const ICON = { coin: 'coin', best: 'flame', ok: 'check', bad: 'triangle-alert', note: 'bell' };
const OUT_MS = 200;

export default function NoticeBanner({ notice, count = '', onDone }) {
  const [leaving, setLeaving] = useState(false);
  const done = useRef(onDone);
  done.current = onDone;
  const id = notice?.id;

  useEffect(() => {
    if (id == null) return undefined;
    setLeaving(false);
    const stay = setTimeout(() => setLeaving(true), notice.ms);
    const gone = setTimeout(() => done.current?.(), notice.ms + OUT_MS);
    return () => { clearTimeout(stay); clearTimeout(gone); };
  // one run per notice: its own object identity is not the point
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  return (
    <div className="cx-notice-host" aria-live={notice?.kind === 'bad' ? 'assertive' : 'polite'} aria-atomic="true" data-testid="notice-host">
      {notice && (
        <div key={id} className={`cx-notice is-${notice.kind}${leaving ? ' is-out' : ''}`} style={{ '--cx-notice-ms': `${notice.ms}ms` }}
             role={notice.kind === 'bad' ? 'alert' : 'status'} data-testid="notice" data-kind={notice.kind}
             onClick={e => { if (!e.target.closest('button')) done.current?.(); }}>
          <span className="cx-notice-ico" aria-hidden="true"><Icon name={ICON[notice.kind] || 'bell'} size={16} /></span>
          <span className="cx-notice-text">
            <b>{notice.title}</b>
            {notice.sub && <span>{notice.sub}</span>}
          </span>
          {notice.action && (
            <button type="button" className="cx-notice-act" onClick={() => { notice.action.onClick?.(); done.current?.(); }}>{notice.action.label}</button>
          )}
          {count && <span className="cx-notice-n cx-num">{count}</span>}
          <i className="cx-notice-time" aria-hidden="true" />
        </div>
      )}
    </div>
  );
}
