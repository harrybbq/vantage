import { useDesign } from './useDesign';

/**
 * The overall number's word: "OVR" in classic and the console, "rating" in
 * the climb (its rule 9). For the few shared screens that print it.
 *   const overall = useOverallWord();        // 'OVR' | 'rating'
 *   const overall = useOverallWord(true);    // 'OVR' | 'Rating', to start a line
 */
export function useOverallWord(first = false) {
  return useDesign().isClimb ? (first ? 'Rating' : 'rating') : 'OVR';
}
