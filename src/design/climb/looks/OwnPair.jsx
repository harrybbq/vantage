/**
 * Your own pair (Pro): one colour dyes the app, the other is the top step.
 *
 * The first is S.customColor, as it has always been. The second is
 * S.customStep, and it is optional: without it the app finds one that suits
 * (lib/design/looks.js lookFrom), so an account that chose a colour long
 * ago already has a pair. The colour box reports every movement of the
 * pointer, so the tile follows at once and the app when it rests.
 */
import { useEffect, useRef, useState } from 'react';
import { lookFrom } from '../../../lib/design/looks';
import { tryLook } from '../../../lib/design/tryLook';
import Icon from '../../../components/Icon';
import { OWN, hexOf } from './useLooks';
import { metLooks } from './met';
import LookStamp from './LookStamp';

const REST_MS = 220;

function Well({ label, hint, value, onPick, testId }) {
  return (
    <label className="cx-ap-well">
      <i style={{ background: value }} aria-hidden="true" />
      <span><b>{label}</b><small>{hint}</small></span>
      <input type="color" value={value} onChange={e => onPick(e.target.value)} data-testid={testId} />
    </label>
  );
}

export default function OwnPair({ S, update, looks, facts, theme, onPro }) {
  const { own, worn, hasPro, wear } = looks;
  const [draft, setDraft] = useState(null);   // { ink?, step? } while a colour box is moving
  const timer = useRef(null);
  useEffect(() => () => clearTimeout(timer.current), []);

  const from = S.customColor || hexOf(own === OWN ? 'green' : own);
  const ink = draft?.ink || from;
  const second = draft && 'step' in draft ? draft.step : S.customStep || null;
  const stepNow = second || lookFrom(ink).step[theme === 'dark-os' ? 0 : 1].toLowerCase();
  const on = worn === OWN;

  const change = patch => {
    const next = { ...draft, ...patch };
    setDraft(next);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      tryLook(null); metLooks();
      update(prev => ({ ...prev, colorScheme: OWN, customColor: next.ink || prev.customColor || from, ...('step' in next ? { customStep: next.step } : null) }));
      setDraft(null);
    }, REST_MS);
  };

  return (
    <li className={`cx-ap-own${on ? ' is-on' : ''}`} data-testid="cx-look-own">
      <LookStamp facts={facts} hex={ink} second={second} theme={theme} />
      <div className="cx-ap-own-t">
        <b>Your own pair{on && <Icon name="check" size={17} strokeWidth={2.8} />}</b>
        <small>One colour dyes the app, one marks the top step. Every shade is worked out so the words stay readable.</small>
      </div>
      {hasPro ? (
        <div className="cx-ap-wells">
          <Well label="The app" hint="Dyes every page" value={ink} onPick={v => change({ ink: v })} testId="cx-own-ink" />
          <Well label="The top step" hint={second ? 'Yours' : 'Chosen to suit'} value={stepNow} onPick={v => change({ step: v })} testId="cx-own-step" />
          {(!on && S.customColor) && <button type="button" className="cx-btn" onClick={() => wear(OWN)}>Wear it</button>}
          {(on && second) && <button type="button" className="cx-btn" onClick={() => change({ step: null })}>Find a step to suit</button>}
        </div>
      ) : (
        <button type="button" className="cx-btn" onClick={onPro}>{on ? 'Wearing it. See Pro' : 'See Pro'}</button>
      )}
    </li>
  );
}
