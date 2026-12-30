/**
 * A tick from anywhere on the climb's Hub: the week's Next step, the Today
 * list and the rating card. One function, and it is the console's own
 * (console/hub/trackerLog.js applyTrackerChange, QuickLog's state change
 * word for word), so coins, streaks and auto-fill marks cannot differ.
 *
 *   const { set, tick } = useTick({ update, onShowCoinToast });
 *   set(id, value)   write today's value (false or 0 clears it)
 *   tick(tracker, value)   the one tap: a yes/no tracker is done, a counted
 *                    one goes up by its own step from `value`
 */
import { useCallback, useMemo, useRef } from 'react';
import { getTodayStr } from '../../../utils/helpers';
import { trackerStep } from '../../../lib/trackers/done';
import { sourceById } from '../../../lib/trackers/autoLog';
import { fireGoal, fireStreak7, fireStreak30 } from '../../../utils/confetti';
import { applyTrackerChange } from '../../console/hub/trackerLog';

/** How far one tap moves a counted tracker. */
export const stepFor = t => trackerStep(t, sourceById(t.auto?.source)?.step);

export function useTick({ update, onShowCoinToast }) {
  const toast = useRef(onShowCoinToast);
  toast.current = onShowCoinToast;
  const set = useCallback((id, v) => update(prev => applyTrackerChange(prev, id, v, getTodayStr(), {
    onToast: (...a) => toast.current?.(...a), onGoal: fireGoal, onStreak7: fireStreak7, onStreak30: fireStreak30,
  })), [update]);
  const tick = useCallback((t, value) => set(t.id, t.type === 'boolean' ? true : Math.round(((Number(value) || 0) + stepFor(t)) * 100) / 100), [set]);
  return useMemo(() => ({ set, tick }), [set, tick]);
}
