export const DEFAULT_STATE = {
  profile: { name: '', tagline: '', photo: null },
  links: [],
  achievements: [
    // New accounts only. The money examples (a1 "Save £10,000", a2 "Buy a
    // House") and the "Amount Saved" tracker (t3) stopped being seeded on
    // 2026-12-09, when Money became the owner's only. Accounts that have
    // them keep them; their ids stay known as seeds (lib/state/meaningful.js).
    { id: 'a3', name: 'Run 5K', desc: 'Complete a 5K run', icon: '🏃', x: 40, y: 40, completed: false, coins: 50, category: 'fitness' },
    { id: 'a4', name: 'Run 10K', desc: 'Build up to 10K', icon: '🏅', x: 370, y: 40, completed: false, locked: true, coins: 80, category: 'fitness' },
  ],
  connections: [['a3', 'a4']],
  trackers: [
    { id: 't1', name: 'Gym Session', type: 'boolean', color: '#1a7a4a', weeklyTarget: 3, weeklyCoins: 15, category: 'fitness' },
    { id: 't2', name: 'Protein Goal', type: 'boolean', color: '#2a9e62', weeklyTarget: 5, weeklyCoins: 10, category: 'fitness' },
  ],
  logs: {},
  // Where a log entry came from, parallel to `logs`:
  //   { [date]: { [trackerId]: sourceId | 'manual' } }
  // A source id means a rule in lib/trackers/autoLog.js filled that cell
  // from data already synced; 'manual' means the user decided it and no
  // rule may touch it again. Absent = never automated, never touched.
  logsAuto: {},
  shopItems: [],
  shopCategories: [],
  shopFilter: 'all',
  // colorScheme: scheme id ('green' default, or 'custom'). customColor
  // holds the hex when colorScheme === 'custom' (Pro colour wheel).
  customColor: null,
  widgetPositions: {},
  // Desktop hub content widgets added via the Add-Widget picker.
  // [{ id, type: 'habits' | 'holidays' }] — rendered in the canvas.
  hubWidgets: [],
  // Background images (data URLs), keyed by section id ('track'), or by
  // one page of a section that has several ('track:diet'; null there means
  // "none on this page"). lib/backgrounds/pages.js has the rules. Synced in
  // state so they follow the account across devices (migrated from the old
  // device-local localStorage('vb4_bg')).
  backgrounds: {},
  // Dim and blur for whatever is behind a section, keyed the same way
  // the images are: { [key]: { dim: 0-80 (%), blur: 0-40 (px) } }.
  // Absent means untouched, which is what every existing account looks
  // like — the layer only renders when a value is non-zero.
  bgFx: {},
  // Per-widget custom sizes { [widgetId]: { w, h } } set by dragging a
  // widget's resize grip. Cleared by the "Sort" action alongside
  // widgetPositions.
  widgetSizes: {},
  holidays: [],
  calYear: new Date().getFullYear(),
  calMonth: new Date().getMonth(),
  selectedLogDate: null,
  connectingFrom: null,
  multiSelectMode: false,
  multiSelectedDays: [],
  coins: 0,
  coinHistory: [],
  // notepadText / notepadPos / notepadWidth are no longer seeded — the
  // Notepad was removed in 2026-08. Anyone who had one keeps their text
  // in state; nothing reads it.
  ytWidgets: [],
  lastfm: { username: '', track: '', artist: '', album: '', artUrl: '', trackUrl: '', nowPlaying: false },
  ghCache: {},
  habits: [],
  streaks: {},
  // ── AI Coach state ────────────────────────────────────────────────
  // coachMemory: { [stableInsightId]: { lastShownYmd, lastDismissedYmd,
  //   lastActedYmd, showCount, dismissCount, actCount } }
  //   — drives heuristic cooldowns so the same insight doesn't loop.
  // coachBriefHistory: rolling array (max 7) of past LLM briefs sent
  //   back to the model on each fetch so it can avoid repeating
  //   yesterday's focus/watch/micro lines.
  coachMemory: {},
  coachBriefHistory: [],
  // ── Visions (shown as "Honours") ──────────────────────────────────
  // visions: { [visionId]: { unlockedAt: ISO } }
  //   System-tracked milestones (habit streaks, logging consistency,
  //   completed-achievement counts). Stamped once when their `check(S)`
  //   first passes. Each one's weight feeds the ratings; there is no
  //   Level any more (retired 2026-10). See src/lib/visions.
  // visionsBackfilled: marks the first-load silent backfill as done so
  //   we don't fire a burst of toasts when the feature lands for users
  //   whose state already meets several visions.
  visions: {},
  visionsBackfilled: false,
  // ── Notifications ────────────────────────────────────────────────
  // Preferences for push + in-app notifications. The push delivery
  // pipeline (Sprint 3 of FEATURE 2) reads these to decide whether
  // to fire a notification for a given event kind. Categories map
  // 1:1 to the `data.kind` values handled in src/lib/push/handlers.js.
  //   - quietHours: ISO HH:mm strings; no notifications fire in this
  //     window. Empty start/end strings disable quiet hours.
  //   - dailyReminderAt: HH:mm string for the optional daily nudge,
  //     null to disable.
  // The panel in Settings → Tools writes here.
  notifications: {
    visionUnlock: true,
    friendRequest: true,
    streakWarning: true,
    coachNudge: true,
    quietHours: { start: '', end: '' },
    dailyReminderAt: null,
  },
  // ── Savings goals (FEATURE 4 Sprint 2) ────────────────────────────
  // Named monetary goals + their contribution log. Lives in the same
  // user_data JSON blob; NO Supabase migration. Privacy hard rule:
  // amounts NEVER get published to public_stats and are redacted in
  // the AI Coach snapshot (count + names only, never £).
  //
  // Shape per goal:
  //   { id, name, icon, target, current, contributions: [...],
  //     achievementId?, createdAt }
  // Contribution: { id, amount, ts, note? }
  // achievementId optional — when goal completes (current >= target),
  // the linked achievement is auto-marked complete + its coin reward
  // fires. Same pipeline as the Achievements board.
  savings: [],
  // Which finished months have been posted from the cash flow, and the
  // month the feature started watching:
  //   { from: 'YYYY-MM', months: { 'YYYY-MM': { ts, total, itemIds } } }
  // `from` is what stops it back-posting months the user may already
  // have entered by hand. See lib/savings/planPost.js.
  planLedger: {},
  // ── Mobile widget stack (FEATURE 5 follow-up) ────────────────────
  // Vertical list rendered below the AI Coach on the mobile hub.
  // Each entry: { id, type, ...config }. Order = render order.
  //
  // Widget types implemented today (work without external APIs):
  //   - 'recent-wins'  — last 3 completed achievements
  //   - 'coin-history' — last 5 coin events
  //
  // Widget types stubbed (show "Requires X" CTA until wired):
  //   - 'vitals'    → needs F4 Sprint 1 (HealthKit / Health Connect)
  //   - 'calories'  → needs F4 Sprint 1
  //   - 'mail'      → needs Gmail/Outlook OAuth (deferred — separate vertical)
  //
  // Free for all users — Pro differentiation on mobile lives here
  // (more widgets unlocked) rather than via a separate layout.
  mobileWidgets: [],
  // ── The rating (FEATURE 5 Sprint 3; rules of 2026-12-30) ─────────
  // Track, Health and Social each 1-99 under their old ids (brain,
  // fitness, social: lib/ratings/names.js), plus a 1-99 OVR; `finance`
  // is retired and reads 1. Cached here after each derive; canonical truth for
  // friend display lives server-side (profiles.ratings, recomputed
  // by netlify/functions/recompute-ratings). See feature_playbook.md
  // F5 Sprint 3 for the full algorithm + anti-gaming rules.
  //
  // Last derived snapshot. Recomputed by src/lib/ratings/rules.js
  // on a debounce after relevant state changes.
  ratings: {
    brain:   1,
    finance: 1,
    fitness: 1,
    social:  1,
    ovr:     1,
    computedAt: null,
  },
  // Local cache of the canonical prestige level (profiles.prestige).
  // Written by useRatings from the server recompute response and by
  // the prestige-up flow. Display-only — the server enforces all
  // prestige rules; editing this changes nothing friend-visible.
  prestige: 0,
  // Local cache of profiles.prestige_baseline: the raw points per
  // category at the last prestige, which the rating subtracts so each
  // climb starts from the floor. Same source and status as `prestige`.
  // null = never prestiged (or not heard back from the server yet).
  prestigeBaseline: null,
  // Cache of what the server last counted the rating with and the app
  // can't see for itself: { friends, macroDays, createdAt } (lib/ratings/
  // derive ratingCtx). null until the first server recompute answers.
  ratingInputs: null,
  // Where this climb started and the dates the rating counts that live in
  // tables: { v, from, start, extra, food, friends, weeks, two } (lib/
  // ratings/rules.js). The server's (profiles.rating_climb), cached. null =
  // it has not said the new rules are on; the old ones answer.
  ratingClimb: null,
  // Result of the most-recent IQ self-check (F5 Sprint 4). Optional;
  // null means the user hasn't taken it. testVersion lets us migrate
  // the test bank later without invalidating old scores silently.
  brainScore: null, // { result: 0-160, ts, testVersion: 1 }
  // ── Friend-card privacy (FEATURE 1 follow-up) ────────────────────
  // Per-field toggles for what friends see on the profile card.
  // Defaults preserve existing behavior (visible), except the streak.
  // usePublishProfile reads these and zeros-out hidden fields when
  // it writes public_stats — so server-side data simply doesn't have
  // the value when a friend reads it. Toggling off a field clears
  // the value on the next debounced publish.
  privacy: {
    shareAvatar:   true,  // profile photo (vs @handle initial)
    // shareStreak deliberately absent: absent reads as OFF (it publishes
    // the habit's name). Accounts that already hold `true` keep it.
    shareHeatmap:  true,  // 91-day heatmap_days
    shareWins:     true,  // recent_wins (last 3 completed achievements)
    sharePresence: true,  // last_active_at + online dot heartbeat
  },
  // ── Hub module appearance ────────────────────────────────────────
  // Per-module background-transparency toggles, set via the right-click
  // menu on each hub module (Widgets / Ratings / Profile / Trackers /
  // Friends). { [moduleId]: true } makes that module's surface
  // transparent so the page shows through, like the Ratings Ledger.
  moduleTransparency: {},
  // Achievement board background toggles (right-click the board). Affect
  // only that section's canvas background, not the global theme.
  achBoardTransparent: false,
  // "Use the opposite of the current theme's default board background"
  // — on a light theme that's a dark board, on a dark theme a light one.
  achBoardInvert: false,
};
