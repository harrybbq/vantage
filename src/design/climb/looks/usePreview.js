import { useMemo } from 'react';
import { lookPreview } from '../../../lib/design/lookPreview';
import { getTodayStr } from '../../../utils/helpers';

/** The facts every small Hub on the page draws, worked out once. A minute's grain is plenty. */
export function usePreview(S, createdAt = null) {
  const minute = Math.floor(Date.now() / 60000);
  return useMemo(() => lookPreview(S, getTodayStr(), minute * 60000, createdAt), [S, minute, createdAt]);
}
