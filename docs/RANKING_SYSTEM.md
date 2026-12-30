# Vantage — the rating

How the **three numbers and OVR** work end to end, so they can be reasoned
about or changed safely. Keep it in step with the code.

> **The rules changed on 2026-12-30** (owner: "New rules, called Track,
> Health and Social"). They are ONE file, `src/lib/ratings/rules.js`, run by
> the app and by the Netlify functions alike. The rules before them are kept,
> unchanged, in `derive.js` and `netlify/lib/recompute.js` (§9), because they
> answer until the SQL has been run, they say what an account's numbers were
> on the day it moved over, and going back to an older build goes back to
> them. Don't edit those two.

---

## 1. What it produces

Three numbers and one overall, each a whole number from **1 to 99**:

| Name on screen | Stored id | Grows from |
|---|---|---|
| **Track** | `brain` | ticks, calendar, goals |
| **Health** | `fitness` | food, vitals, activity, gym, habits |
| **Social** | `social` | messages both ways, friends, league weeks |
| **OVR** ("rating" in the climb) | `ovr` | all three |

`finance` is retired and always reads 1. The ids never changed: they are in
every account's `S.ratings`, `profiles.ratings`, `rating_snapshots` and on
every tracker. `src/lib/ratings/names.js` is the one place an id becomes a
name; `names.test.mjs` fails the build if the old words come back.

| Where | Field | Who sees it |
|---|---|---|
| Client state | `S.ratings` | The **person**. Worked out locally, seconds after a tick |
| `profiles` | `ratings` (jsonb), `ratings_ovr`, `ratings_computed_at` | **Everyone else**. Written only by the server |

**Trust boundary:** `S.ratings` can be edited by anyone with the console open,
and only they see it. The server works from the saved state and its own
tables. Gaming is prevented in the rules, not by trusting the client.

---

## 2. The rules

In one line: **each tab has a number; use a tab on a day and its number goes up.**

| Number | What counts | Points | Cap |
|---|---|---|---|
| Track | Tick any tracker, with or without a category | 1 for the day | 1 a day |
| | Add an event, a multi-day event or a trip (the day it is ADDED) | the same 1 | |
| | Finish a goal, whatever it is about | 3 | 2 a week (Mon to Sun), and at least 7 days after it was made |
| Health | Log any food, weight, sleep or resting heart rate, activity, or a gym session | 1 for the day | 1 a day |
| | A day at least one habit was kept (clean, or inside its budget) | ½, on top | ½ a day however many habits; finished days only; up to 7 days after you were last about |
| Social | You and a friend both write on the same day | 1 for the day | 1 a day |
| | A new friend | 2 | the first 4 a climb |
| | A settled league week with your group, if you used the app on 3 of its days | 2 | 1 a week |
| Shared | Tick a tracker marked Health or Social | ⅔ to Track and ⅔ to that number | only if nothing better fills the day |

- **A day is judged by what was asked THEN.** Changing any of these leaves
  every day behind it alone, because the old answer is written down first, by
  one function each; `targets.test.mjs` joins them to the rating and fails if
  anything writes one another way.

  | Change | Kept as | Written by |
  |---|---|---|
  | A tracker's daily target or days a week | `tracker.earlier` | `editTracker` |
  | Its auto-fill rule or bar | `tracker.earlier[].auto` | `setAutoRule` |
  | Removing it | `S.removedTrackers[id]`, no name | `removeTracker` |
  | A habit's budget, or Quit to Cut down and back | `habit.earlier` | `setBudget`, `toCut`, `toQuit` |
  | An event made several days, or one again | its own `createdAt` | `bornWith` |

  The old rules follow the first two on both sides. Changing "Also counts for"
  does re-split past days, and the form says so.
- **Nothing decays.** A day off is a day the number stands still. A number can
  only fall when something it rests on is removed: a friend or a habit
  deleted, a goal or an event deleted, a group left. A removed tracker's days
  stay as they were (one removed before 30 December 2026 left no record, and
  its ticks count for Track at any amount).
- **Everything counts from the last prestige**, and from the account's
  creation before the first one.
- **WHOOP and Oura readings never count** (item 124): `shareableView` takes
  them out first. Self-checks, honours, coins and savings are not in it.
- **A budget week nobody logged anything in** pays nothing until its owner
  says they had none (`cutdown.js` `silent`), then all of it.
- **Days** are the state's own day keys; a moment in time is its UTC day, on
  both sides. Tomorrow's date is let through, for time zones ahead of UTC.

**Points to numbers**

```
number = floor(1 + 98 × min(1, points / bar)^0.75), 1 to 99
each number:  bar = 106.25 (170 / 1.6)
OVR:          bar = 170, points = best + ½ next + 0.35 last (+ the climb's `extra`)
```

Rounded down, so 99 means full. A number at 99 keeps feeding OVR: **never tell
anyone it has stopped counting.** Points are added in sixths, as whole
numbers, so the two sides agree exactly.

`ladder.test.mjs` lives whole lives through the rules: a committed person
prestiges about every 101 to 104 days, someone who only trains 135, one tick a
day 185, three days a week 266. A committed first month reads 41.

---

## 3. A climb, and who knows what

`profiles.rating_climb` (server-owned; no client grant) says where the climb began:

```
{ v: 1, at, from, start: { brain, fitness, social }, extra, step: { at, by } }
```

- `from` the last day that does not count: the day of the last prestige.
- `start`, `extra` what each number, and OVR, set out with. Zero after a
  prestige; on the day the rules changed, whatever keeps a number from falling.
- `step` how far OVR moved when this account came over to the new rules, and
  when. The league and the weekly board take it off (§6).

The app gets the same thing, plus the dates that live in tables, as
`S.ratingClimb`: `{ …, food: [day], friends: [day], weeks: [Monday], two: [day] }`.
With those it does the server's sum itself. **`S.ratingClimb` null means the
server has not said the new rules are on, and the old ones answer.**

```
a tick ─► useRatings (1.5 s) ─► climbNumbers(S, S.ratingClimb) ─► S.ratings
       └► (30 s) POST recompute-ratings
              ├─ rpc rating_facts(user): dates, ids, amounts and counts, one read
              ├─ climbNumbers(the same rules file)
              ├─ PATCH profiles, if the climb there is still the one it read
              └─ { ratings, prestige, climb, … } ─► adoptRating(S)
```

Food is not in S: `bus.js` puts the day into the cached climb at once. A sent
message, or one received, asks the server again.

**Bounds.** A state is written by its owner, and the server works out other
people's boards and the nightly snapshot in the same few seconds. So `LIMITS`
in `rules.js` says how much of anything is looked at (many times what anybody
has), the SQL hands over no more, and the old rules get a cut-down state too
(`boundedState`). `rules.test.mjs` holds the time and throws malformed states
at it. The nightly job writes everyone who is ready first, then gives each
account still to be worked out a few seconds; one that fails or is slow misses
its own snapshot and nobody else's.

**Load:** one RPC (about 5 kB back) and one PATCH a recompute; it was six
requests. An account moving over reads its rating keys once more, and so does
a prestige.

---

## 4. The day the rules changed, for each account

`standing()` in `netlify/lib/recompute.js`, the first time an account is
worked out with the SQL in:

- **New since the change, never rated:** starts from nothing.
- **Anyone else:** each number starts at the higher of what it read (the old
  rules one last time, and the number on the profile, which is what people
  had been seeing) and what was really done since the last prestige under the
  new rules, held to 15 points. OVR is topped up by `extra` if the three
  alone would read lower. **No number goes down.**

The mark `rules: 2` inside `profiles.ratings` says which rules made it. A
rating without it, or a prestige later than the climb, means an old build
answered in between: the account moves over again, still never downwards. A
rating set by hand (`admin-set-rating`, `hand: true`) is never kept as earned.

**Order, and it is not optional:**

1. `supabase/wipe_guard_2026_12.sql` (the safety copies; needs no deploy).
2. `supabase/rating_climb_2026_12.sql`.
3. Deploy, the same day. **Never before 2.** Without it nothing breaks and
   nothing is lost, since the old rules go on answering on both sides, but the
   new forms already save trackers and goals with no category and say every
   tick counts, and the old rules pay those nothing. If it happens, run 2 at
   once.

**Going back:** deploy the build before. `prestige_baseline` is still
written at every prestige for exactly this.

---

## 5. Prestige

At a server-side OVR of 99 (`prestige-up.js`), once every 7 days: `prestige`
+1, `prestiged_at`, a new `rating_climb` from today with nothing in it, and
the numbers, in one conditional write. Nothing of the person's is touched.
`profiles.prestige_baseline` is still written (the old rules' raw points) for
going back.

- Lifetime sort key: `profiles.lifetime_rating` = `prestige × 100 + ratings_ovr`.
- Names and colours: `src/lib/ratings/prestige.js`, `prestigeRewards.js`.

### Tiers (display only)

`src/lib/ratings/tiers.js` → `ovrTier(ovr)` maps the OVR to a glow band. Purely
cosmetic (colour + label), does not affect any score:

| OVR | Tier |
|---|---|
| 0–19 | Bronze |
| 20–39 | Silver |
| 40–59 | Gold |
| 60–79 | Emerald |
| 80–89 | Diamond |
| 90–99 | Ruby |

(Distinct from the 3-tier **Starting / Mid / Elite** scale `RatingsPanel.jsx`
uses beside each number.)

---

## 6. Leagues and the weekly board

`netlify/lib/ratingsEpoch.js`. `climbSince(now, then, prestigedAt, thenAt, step)`:
a prestige in between counts as the climb to 99 plus the climb since; the
account's own step to new rules is taken off. `FORMULA_EPOCH_ISO` keeps
snapshots from before the last change off the boards: **set it to the deploy
day whenever the sums change** (`ratingsEpoch.test.mjs` fails if it is older
than the rules).

---

## 7. Changing something

1. Change `rules.js`, and only there. Say what it does in `rules.test.mjs`.
2. `node src/lib/ratings/ladder.test.mjs`: does the ladder still have a shape,
   and can it be gamed? For a new source ask: can it be had cheaply and at
   once? If so give it a cap, an age, or two people.
3. If it needs a fact the database does not hand over yet, add it to
   `rating_facts` as a date, an id or a count, and run
   `node scripts/rating-facts/test.mjs` (needs Postgres 16).
4. Every number moves at once, so decide what happens to the numbers people
   have (§4), and set `FORMULA_EPOCH_ISO`.
5. `todayLine.js` promises what the rules pay. Keep it true.

---

## 8. Key files

| File | Role |
|---|---|
| `src/lib/ratings/rules.js` | The rules. Both sides |
| `src/lib/ratings/names.js` | Id to name |
| `src/lib/ratings/todayLine.js` | One line a number: what would move it today |
| `src/lib/ratings/adopt.js`, `bus.js`, `src/hooks/useRatings.js` | The app's side |
| `netlify/lib/recompute.js` | The server's side, and the old rules |
| `netlify/lib/ratingStep.js`, `ratingsEpoch.js`, `leagues.js` | Measuring a week fairly |
| `supabase/rating_climb_2026_12.sql` | `rating_facts`, `profiles.rating_climb` |
| `src/lib/ratings/derive.js` | The old rules, app side |
| `netlify.toml` | `node_bundler = "esbuild"` for the three CommonJS functions that run the rules |

Tests: `rules`, `ladder`, `todayLine`, `names`, `ctx`, `profile` in
`src/lib/ratings/`; `netlify/lib/recompute.test.mjs`, `ratingsEpoch.test.mjs`;
`scripts/check-ratings-parity.mjs` (the old rules' two copies);
`scripts/rating-facts/test.mjs` (the SQL, by hand).

---

## 9. The old rules, as they were

Brain, Finance, Fitness and Social, in force until 2026-12-30: `derive.js` in
the app, `netlify/lib/recompute.js` on the server, held together by
`npm run check:parity`. After a prestige both took `profiles.prestige_baseline`
(cached as `S.prestigeBaseline`) off the raw points.

### 9a. Points → rating curve (`toRating`) — since 2026-10-21

```js
toRating(points, full) = clamp(round(1 + 98 × min(1, points / full)^0.75), 1, 99)
points <= 0 → 1

category: full = PILLAR_FULL   (= OVR_FULL / Σ BREADTH_WEIGHTS ≈ 81)
ovr:      full = OVR_FULL = 170, points = Σ sorted-desc category points × [1, 0.5, 0.35, 0.25]
```

Category points are net of the prestige baseline (§4b) before either curve.
Tuned so a committed all-rounder prestiges about every 90 days, one category
done well about every 6 months, two categories three days a week inside a
year — `src/lib/ratings/ladder.test.mjs` simulates those people through the
real code and prints the numbers. The weights are monotone: more points
anywhere never lowers OVR.

### 9b. Per-category composition (raw points before `toRating`)

```
brainPts   = selfCheck + days×1 + trackers30d       + ach×2.5 + visions
financePts = selfCheck + days×1 + trackers30d + savings + ach×2.5 + visions
fitnessPts = selfCheck + days×1 + trackers30d       + ach×2.5 + visions
socialPts  = selfCheck + days×1 + socialPoints(friends + active days) + ach×2.5 + visions
```

**Days you showed up** (`pillarDays`, DAY_POINTS = 1): lifetime count of
days with something logged in the category, once per category per day. For
Fitness a day counts if a fitness tracker was ticked, OR vitals were logged
(weight/sleep/RHR), OR activity was logged (any kcal > 0) — the union, not a
sum. On-target macro days (`ctx.macroDays`, a count without dates — nutrition
lives in its own tables; client caches it, server counts it with
`fetchMacroDays`) set a floor on that count. Until 2026-10-21 vitals, burn
and macros paid Fitness extra on top of its days (≈1.4/day more), so a
fitness-only user climbed ~3× faster than a brain-only one doing the same
work.

`onTargetMacroDays` = lifetime count of nutrition_daily_summary rows with
calories within [50%, 130%] of the CURRENT Calories goal (accepted
approximation).

### 9c. The point sources

| Source | Function | Max / shape |
|---|---|---|
| **Self-check** (per category) | `selfCheckPoints(score)` | 16-question quiz result `70–130` → linearly `2–6` pts (was 6–18 until 2026-10-21). Stored at `S.brainScore` / `financeScore` / `fitnessScore` / `socialScore` = `{ result, ts, testVersion }`. Re-takeable every 30 days. |
| **Trackers** | `trackerPoints(S, cat)` | Per tracker: `(days logged in last 30 / 30) * 10`, capped at 4 trackers' worth per category. No logs = 0 (creating trackers is worthless without history). Same weight in every category since 2026-10-21. |
| **Achievements** | `achievementPoints(S, cat)` | See anti-gaming below. Multiplied by **2.5** in the composition. |
| **Savings** (finance only) | `savingsPoints(S)` | Goals with target ≥ £10; counted target capped at £25k total; per-goal `min(current,target)/target`. Full £25k completion = 30 pts. |
| **Social** | `socialPoints(S, friendCount)` | `friends/20 * 12` (caps at 20 friends) + `activeDays/30 * 16` (distinct days with any log in last 30). |
| **Visions** | `visionPoints(S, cat)` | System milestones (`src/lib/visions/definitions.js`), user can't create/edit them — clean anti-gaming anchors. Each unlocked vision = `xp/40` pts to its category (was xp/4 until 2026-10-21 — the 8,200 xp catalogue was worth seven prestiges by itself); uncategorised visions split `0.25` across all four. |

Key constants (both files): `DAY_MS`, `TIME_SPACING_MS = 7 days`,
`SAVINGS_MIN_TARGET = 10`, `SAVINGS_TOTAL_CAP = 25000`,
`TRACKER_HISTORY_DAYS = 30`, `FULL_CREDIT_N = 8`.

---

### 9d. Anti-gaming, under the old rules

The whole point: ratings should reflect sustained real activity, not bursts.

1. **Trackers need history, not creation** — `trackerPoints` scales with logged
   days over a 30-day window. A freshly-created tracker is worth 0.

2. **Achievements: 7-day time-spacing** — a completed achievement only counts if
   `completedAt - createdAt >= 7 days`. Legacy/seed achievements without
   `createdAt` are treated as legitimately old. (`createdAt` is stamped at
   creation in `handleAddAchievement`.)

3. **Achievements: diminishing returns** (`FULL_CREDIT_N = 8`) — per category,
   the first 8 qualifying completions count fully; beyond that the count is
   `8 + sqrt((count - 8) * 8)`. So 50 completions ≈ 25, 100 ≈ 35, 1000 ≈ 97.
   Stops "create 1000, complete them all" inflation even with spacing.

4. **Achievements: daily creation cap** (UI, `handleAddAchievement` in
   `Modals.jsx`) — max new achievements per rolling 24h: **15 free / 40 Pro**.
   Client-side only (a determined attacker bypassing the UI is still neutered by
   rule 3 server-side).

5. **Savings caps + min target** — goals < £10 ignored; total counted target
   capped at £25k; overshooting a goal doesn't multiply.

6. **Self-checks** map a bounded `70–130` score to `2–6` pts, so one quiz can't
   dominate; re-takeable only every 30 days (`isCooldownActive` in
   `SelfCheck.jsx`).

7. **Visions** are system-defined and unforgeable — the anti-gaming anchor.

If you add a new point source, ask: *can a user inflate it cheaply and
instantly?* If yes, gate it (history window, time-spacing, diminishing returns,
or a hard cap) **in `deriveRatings`** so the server enforces it.
