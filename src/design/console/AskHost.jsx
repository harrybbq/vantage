/**
 * The one way the new design asks a question (lib/ask.js). A sheet from
 * the bottom: a plain title, one or two lines, and two buttons with the
 * safe one first. A destructive choice is outlined in red and says what
 * it does. Tapping outside, Esc and the close button are all "not now".
 *
 * Questions arriving while one is open wait their turn.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { Sheet, Button } from './ui';
import { setAskHost } from '../../lib/ask';

export default function AskHost() {
  const [queue, setQueue] = useState([]);
  const answered = useRef(false);

  useEffect(() => setAskHost(opts => new Promise(resolve => {
    setQueue(q => [...q, { ...opts, resolve, key: Date.now() + Math.random() }]);
  })), []);

  const current = queue[0] || null;
  useEffect(() => { answered.current = false; }, [current?.key]);

  const answer = useCallback(value => {
    if (!current || answered.current) return;
    answered.current = true;
    current.resolve(value);
    setQueue(q => q.slice(1));
  }, [current]);

  if (!current) return null;
  const { title, body = null, yes = 'Yes', no = 'Not now', danger = false } = current;
  return (
    <Sheet key={current.key} title={title} placement="bottom" width={440} onClose={() => answer(false)}
           className="cx-ask" testId="cx-ask" closeLabel={no} initialFocus='[data-ask="no"]'>
      {body && (Array.isArray(body) ? body : [body]).map((line, i) => <p key={i} className="cx-ask-body">{line}</p>)}
      <div className="cx-ask-buttons">
        <Button onClick={() => answer(false)} data-ask="no" data-testid="cx-ask-no">{no}</Button>
        <Button variant={danger ? 'danger' : 'primary'} onClick={() => answer(true)} data-ask="yes" data-testid="cx-ask-yes">{yes}</Button>
      </div>
    </Sheet>
  );
}
