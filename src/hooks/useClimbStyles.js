/**
 * The climb's stylesheet is only fetched for someone who has chosen it.
 *
 *   const design = useClimbStyles(wanted);
 *
 * 'climb' once its styles are in the page, 'wait' while they are being
 * fetched, and 'console' if they could not be (offline before they were
 * ever cached): the console is what the climb is built on, so that is a
 * whole design rather than half of one. Any other design passes through.
 */
import { useEffect, useState } from 'react';

let ready = false;

export function useClimbStyles(wanted, load = () => import('../design/climb/styles')) {
  const [state, setState] = useState(ready ? 'ready' : 'idle');
  useEffect(() => {
    if (wanted !== 'climb' || state === 'ready' || state === 'failed') return undefined;
    let live = true;
    load().then(() => { ready = true; if (live) setState('ready'); })
      .catch(() => { if (live) setState('failed'); });
    return () => { live = false; };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wanted, state]);
  if (wanted !== 'climb') return wanted;
  return state === 'ready' ? 'climb' : state === 'failed' ? 'console' : 'wait';
}
