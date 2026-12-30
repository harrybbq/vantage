/**
 * What the three numbers are called. The ONE place an id becomes a name:
 * the picker, the panel, the boards, honours and the coach all read it.
 *
 * Renamed 2026-12-30 (owner: "New rules, called Track, Health and
 * Social"), after the three tabs they grow from. Only the words changed.
 * The ids are what every account already holds (S.ratings.brain,
 * profiles.ratings, rating_snapshots.fitness, trackers[].category), so
 * they stay as they are, like the `-pro` theme ids.
 *
 * Finance left the rating on 2026-12-14. Its name stays for the trackers
 * and goals that still carry it.
 *
 * Pure, no imports: the Netlify functions read it too.
 */
export const RATING_IDS = Object.freeze(['brain', 'fitness', 'social']);

export const RATING_NAMES = Object.freeze({
  brain: 'Track',
  fitness: 'Health',
  social: 'Social',
  finance: 'Finance',
});

/** Three letters, for a column head on a phone. */
export const RATING_SHORT = Object.freeze({ brain: 'Trk', fitness: 'Hlt', social: 'Soc', finance: 'Fin' });

/** The name for an id; anything unknown reads as itself. */
export const ratingName = id => RATING_NAMES[id] || String(id || '');

/** The three, in order, for anything that draws them. */
export const RATING_LIST = Object.freeze(RATING_IDS.map(id => Object.freeze({ id, label: RATING_NAMES[id] })));
