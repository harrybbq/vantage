/**
 * The line of notices the new design shows one at a time
 * (lib/notices/notice.js holds the rules; this only keeps the state).
 */
import { useCallback, useRef, useState } from 'react';
import { emptyQueue, push as add, shift, label } from '../lib/notices/notice';

export function useNoticeQueue() {
  const [q, setQ] = useState(emptyQueue);
  const seq = useRef(0);
  const push = useCallback(n => { if (n) setQ(p => add(p, { ...n, id: ++seq.current })); }, []);
  const done = useCallback(() => setQ(shift), []);
  return { current: q.items[0] || null, count: label(q), push, done };
}
