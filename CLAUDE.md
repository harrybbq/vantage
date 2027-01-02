# Vantage — session context

Personal productivity/wellness app. React 18 + Vite SPA · Supabase (auth + Postgres, Zurich `eu-central-2`: Switzerland, not the EU) · Netlify (hosting + functions) · Capacitor planned for app stores. Owner: harrym3002@outlook.com.

## Deploy flow (always)
Develop on the designated `claude/*` branch — direct pushes to `master` are blocked.
Build → verify → commit → push → create PR (`harrybbq/vantage`, base `master`) with `gh api` → merge it. The repository was renamed from `visionboardreal` on 2026-12-08: the old name still redirects for git, but GitHub's API answers only to the new one. The live site is https://vantagevision.netlify.app (allowed in the cloud environment since the same day, so a deploy can be checked from a session: `sw.js` carries the `CACHE_VERSION`). Netlify auto-deploys master. Bump `CACHE_VERSION` in `public/sw.js` when a deploy should force clients onto the new build.

## Tier line (decided 2026-08-11)
**Both themes are free.** Cream and Dark OS ship to everyone — charging
for the good-looking one meant every new account met the weaker version
of the app first. Pro earns its money on **limits, customisation and
widget count**: the caps stay Pro, the wider widget set stays Pro. When
adding anything, ask which side of that line it falls on: a finished
look is free, *more* looks are paid.

**Colours (owner, 2026-12-30):** Forest Green, Ocean Blue and Slate are
free. Teal, Crimson, Indigo, Amber, Magenta, Steel and a pair of your own
are Pro. Purple, Sunset, Rose, Moss, Lagoon and Ultramarine are earned by
prestige and never sold; an account that had Pro before `EARNED_ONLY_FROM`
(`lib/ratings/prestigeRewards.js`) keeps the first three. Rating points,
league places, your own data, safety and being able to read the app are
never sold either.

Theme ids keep their legacy `-pro` suffix (`cream-pro`, `dark-os`)
because they are what `S.theme` holds; only the labels changed. The
retired `cream`/`dark` ids map forward in `resolveEffectiveTheme`.

## Hard rules
- **DATA SAFETY IS PRIORITY #1.** All existing user data — the `user_data.state` JSON, `nutrition_log`, uploaded backgrounds, and profile pictures (Supabase Storage `avatars`/backgrounds buckets) — must be preserved and kept safe above all else. Before EVERY Netlify deploy, verify the change cannot lose or corrupt user data: state writes must be **additive** (new keys only, never overwrite/replace whole `state`), never run destructive migrations/Storage deletes/`user_data` rewrites, and never let a new client build wipe or reset state on load. The 2026-05-03 stale-SW incident (git `f6a7a50`) wiped data — treat that class of bug as unacceptable. When unsure whether a change is data-safe, stop and confirm before deploying.
- Commit trailers: `Co-Authored-By: Claude <model name> <noreply@anthropic.com>` — never put raw model IDs in commits/PRs/code.
- Supabase migrations can't be applied by tools (approval-gated). Write SQL to `supabase/*.sql` for the owner to run in the SQL editor; make client code fail soft until applied.
- Supabase compute is **Small** (Pro plan; confirmed from billing 2026-10-05 — Micro would cover today's load). Still design for Micro-level load: keep DB load minimal (JSON-path projections, module-scope caches in functions, no full-state transfers).
- Verify UI changes with a Playwright harness before committing: temp `harness.html` + `src/harness-main.jsx`, `npx vite --port 5199`, Playwright from `/opt/node22/lib/node_modules/playwright`, **use realistic heavy data** (sparse test data has hidden real overflow bugs before), delete harness files before commit.
- Mobile: content must FIT the viewport (no horizontal overflow, no zoom-out); modals/sheets cap height with internal scroll so the backdrop stays tappable.

## Architecture pointers
- All user data lives in one JSON state `S` in `user_data.state`, saved debounced. New features = new keys in `S` (no migrations). Key stores: `vitalsLog` (weight/sleep/rhr/recovery/strain — WHOOP + Apple Health + manual), `nutrition_log` table (food), `moodLog`, `bodyLog`, `subscriptions`, `savings`, `habits`, `shopItems`, `hubWidgets`, `privacy`.
- Hub widgets: shared React bodies (see `src/components/widgets/LifeWidgets.jsx`, `savings/SavingsWidgets.jsx`) rendered by `mobile/MobileWidget.jsx` (mobile stack) and as React islands in `HubSection.jsx` (desktop draggable canvas). Add a widget = META entry + renderBody case + both pickers (`AddMobileWidgetModal`, `Modals.jsx`).
- Netlify functions own anything cross-user or secret: leaderboard, WHOOP sync (`netlify/lib/whoop.js`), AI (`ai-food-detect`, `ai-coach-daily` — need `ANTHROPIC_API_KEY` env).
- Social: `profiles`/`friendships`/`messages`/`blocks`/`reports` tables, RLS-gated direct queries in `src/lib/friends/`. Report+block UI exists (friend card + DM ⋯ menu).
- iPhone calendar (iOS app, Pro, 2026-11-01): `lib/calendar/device.js` + `deviceSource.js`. Read on the device, never stored: App hands calendar surfaces a VIEW of S (`withDeviceEvents`, non-enumerable symbol) — never write it back. Settings card `settings/DeviceCalendarCard.jsx`; prefs per phone in localStorage.
- Lifts, two gyms, two plans (owner-only, 2026-11-13): `data/trainingProgramme.js` holds a written plan per gym, `PROGRAMME` (DXC, the base) and `PROGRAMME_GREENOCK`, same sessions and required sets slot for slot; a Greenock entry that takes a different exercise's slot carries `for` (the DXC name). `GYM_ONLY` records which gym has what (a lift's own `only`, set in Manage lifts › ⋯ › "Where you can do it", wins). `lib/lifts/gymPlan.js`: `planOf(gym, session)`, `switchExercise` (a session in progress changes gym: exercises with no set done become the other plan's counterpart, `workout.js` `setWorkoutGym`), `fitForGym` (safety net: nothing a gym lacks is shown). The adaptive Upper/Lower builds from the chosen gym's plan. A new exercise in either plan needs `EXERCISE_PARTS` (adaptive.js) and `PROGRAMME_MUSCLES` (muscles.js). Open: DXC has no seated leg curl, so DXC's Lower shows it as left out until the owner names what DXC has. Home UI (2026-11-23): three views on every screen (Today · Lifts · History, `LiftsTab` `HOME_PAGES`); the Today card puts Start first and folds the coaching detail (muscle tallies, catch-up tags, WHOOP chip, below-standard note) behind one "why" line (`WorkoutToday`); lifts are one list of rows with search, never-logged lifts in a collapsed group (`LiftList`); one week strip, no pips; labels have no `//` and take the console label style in the new design. Colour and motion (2026-11-23, mockup "Workout Moments"): each of the five sessions has its own colour (`lib/lifts/sessionColour.js`, a view of the session's name, nothing stored; it lays the colour over `--lf-accent` on the Today card, the live workout, the Finish sheet, each week-strip day and History's grid, so write new rules against `--lf-accent` and they follow); a workout that is not one of the five keeps the accent. Gold stays a best, indigo a night, red a problem, which is why Push is lime. The moments: a ticked set springs and moves a progress bar, a finished exercise gets a Done chip, a best bursts gold, and the save is the body map filling in (`workout/SavedMoment.jsx`). Confetti is rare on purpose: a small gold burst for a best, the full thing only when the save finishes the week.
- Habits (reworked 2026-11-23, "less like a chore"): the new design's page is **the track** — one lane a habit, all running at once (`design/console/sweep/HabitTrack.jsx` + `habit-track.css`, hosted by `ConsoleHabits.jsx`); classic keeps its roster + detail. The stages, ghost and relapse rules are untouched. **The runner's body was rebuilt 2026-12-23** by hill climbing (a numeric climb for contact and joint angles, then rounds of blind judging, best against challenger): `components/habits/runnerFigure.js` is one skeleton posed by angles, shared by the lane (`HabitRunner.jsx`), the ghost and the hub's `MiniRunner`. Feet are locked to the ground's speed (`paramsForDays().stride`), each move is a table of keys in `MOVES` with its own `PACE`, and the lane blends any change of move (`settle`). `npm run check:runner` holds what was won: planted feet, hands on the wall, no leg through it, nothing taller than the 64 px lane. Obstacle sizes, `dur` and `lead` in `KINDS` belong to those tables: change one, re-check the other. Three shared rules, all in `lib/habits/`, so they apply in both designs and the hub widgets: `record.js` (the number that doesn't reset: clean days of the last 30, or closed periods on budget; it also grows the runner's scenery via `view.js sceneryLevel`), `road.js` (an endless habit past its own milestones gets the next one automatically; one additive key `habit.autoPaid`; first look pays nothing; paid by `useHabitAwards`), and `relapse.js undoRelapse` (the one-tap "I slipped" offers Undo; it restores the habit only if nothing else touched it). A lane's face shows three things only (this run, what's next, the record); totals and the relapse count live in the opened lane's History. **The habit system, second pass (owner's pick from eight ideas, 2026-12-23; number 7, weekly trackers as lanes, was not taken).** Rules in `lib/habits/`, so both designs share them; the new screens are the new design's only.
  - `urge.js`: "Got an urge" on a Quit lane, five minutes on the clock, one more on `habit.urges` (by day, folded into months; merges across devices). Pays no coins, on purpose, and is never described as treatment. The running timer is a clock time in localStorage, not state.
  - `landing.js`: after a slip the message leads with the 30-day record, never the run that was lost. The new design's hub logs on one tap with Undo (classic keeps its "Sure?"); the opened lane can take a slip back until something has been earned since (`takeBackSlip`).
  - `road.js`: every habit has a road now. The "endless" box is gone; the flag is still written for older app versions and read by nothing. Coins: a step is never worth less than before, and over a year no rhythm of slipping out-earns staying clean (a test tries every one). `STARTER_LADDER` (`ladder.js`) is what a new habit starts with. "What's next" has one answer everywhere: `nextTarget` / `towards`.
  - `start.js`: "I already stopped on…" moves the clock and pays nothing for what has passed; honours count from `habit.addedAt` (`progress.js trackedMs`).
  - `finished.js`: after a year a habit can be folded away (`habit.finishedAt`; null when brought back). It keeps counting and being paid, leaves the hub and the coach, and frees its place in the free plan's five, which are ACTIVE habits. Use `activeHabits(S)`, not `S.habits`, for anything that nags or lists.
  - The planned allowance (strikes) can't be added any more; habits that have one keep it, and Edit offers to make it a budget.
  - "I had none" and "I never logged" are different (2026-12-27, `cutdown.js`): a closed week or month with nothing in it is `silent` until the user taps None (`habit.none`, spans of start → end) or logs a day in it. A silent period neither breaks the run nor adds to it, pays nothing, and is left out of "x of y"; the lane and classic's strip ask about it. Anything that reads `periods()` must leave `silent` ones out of its counts. Periods that began before `ANSWER_FROM` keep the verdict they had: it must be the Monday on or after the day this DEPLOYS, or weeks already paid for go quiet and pay again.
  - Averages, the 13-week slip chart and the longest run come from the kept runs (`meanRunMs`, `slipsByWeek`, `longestRunMs`), never from `relapseCount` or `strikeTimes`.
- Goals on a phone (2026-11-23, mockup "Goals on a Phone", option A): in the new design the phone's Goals page is **Next up**, a list of every goal that can be finished now across all paths, then the paths as cards, then Waiting and Done folded (`design/console/sweep/GoalsPhone.jsx`, arranged by `lib/achievements/goalsList.js`). A goal's sheet holds its path as a trail and Edit, Link and Delete as buttons; nothing is behind a long press. `AchievementsSection` mounts it through its `phoneGoals` prop and hands it the board's own handlers, so there is one implementation of completing, linking and deleting. The desktop board and classic's phone player (`achievements/PathPlayer.jsx`) are untouched, on purpose.
- Food (2026-11-23, mockup "Food and Motion"): in the new design Health › Food is drawn by `design/console/track/FoodDay.jsx`: a day switcher, calories and Protein / Carbs / Fat as BARS with a mark at the target (a bar runs past its mark when the day does; `lib/diet/foodDay.js` `barOf`: under, met, over; protein and fibre are floors, fat too under the owner's plan), the most-logged foods one tap each, the day GROUPED by time (entries within 20 minutes share a block, `groupByTime`), seven days you can tap, and targets as a sheet. `NutritionSection` mounts it through its `view` prop and stays the owner of the data hooks, the plan's day targets, the goal toasts, the % history and every way of logging, so classic and the log sheets are untouched. Removing an entry offers Undo (a re-insert with the original time).
- Small motion (2026-11-23): the training tracker's rules everywhere it is used: short, once, on the thing that changed, off under reduced motion, no new confetti. `hooks/useCountUp.js` (a number counts when it CHANGES, never on first paint). In place: the coin balance counts up and glints when it grows (shell `CoinsChip`), a ticked tracker springs and a met week's coins travel from its row to the balance (`track/DayPanel.jsx`, a portal), the line under a section's tabs slides to the tab you tap (shell `SectionTabs`), a ticked goal's row slides away and what it unlocked arrives (`GoalsPhone`), food bars grow and a new entry drops in (`FoodDay`), savings fills grow and amounts count (new design only, CSS in `sweep.css`). Offered and not built: Rewards, Habits, League, Vitals, the hub rating.
- Logo (decided 2026-12-08, after eight rounds on the "Vantage Logo" canvas): **the stair V**, a V whose right arm climbs in steps with the top step in a second colour. Brand colours: phthalo green `#123524` V, burgundy `#800020` top step, cream `#F3EBDD` tile (burgundy cannot sit on the green: 1.2 to 1). `components/Logo.jsx`: `<Logo tile />` is the brand tile, for wherever the logo stands for the app (sign-in, sidebar, gate pages); bare `<Logo />` is the mark in the colours it is given, for small chips on a theme. The home-screen icons (web and Android) are drawn by `scripts/gen-logo-icons.mjs` from the same two paths; change one, change the other, and bump the `?v=` on the icon links in `index.html` and `manifest.json`. The share image was patched by hand, not by the script.
- Identity in the new design (decided 2026-12-08, mockup "Notices, Food, Vitals, Social", the softer version): the app carries the logo's and the sign-in screen's look. Grounds and inks in `design/console/tokens.css`: Dark OS is a green-black with cream text, the cream theme is the logo's cream with phthalo-green text (it was neutral "Paper"). Three static tokens no accent scheme recolours: `--cx-go` / `--cx-on-go`, the main button (the sign-in button: cream on dark, phthalo on cream; `.cx-btn--primary`, and the old design's `.btn-primary` wherever it is drawn inside the new one), and `--cx-mark`, burgundy, **only** for a target or a goal reached (a lighter burgundy on dark, where the true one cannot be seen). **A little more burgundy (owner, 2026-12-09, from the "Hub and the Old Seams" mockup):** `--cx-here` marks where you are (the open tab's line, the lit seat in the tab bar and sidebar, and a small square after each page's title, the logo's top step) and `--cx-wait` / `--cx-on-wait` fill the counts of what is waiting (shell badges, People's unread). Not taken: burgundy for things that are done (ticks, chosen filters), because on dark a burgundy tick sits next to the red of a problem. `--cx-display` (Space Grotesk 600, the wordmark's face) is for page and sheet titles and a page's one big figure. The Hub seat on the phone's tab bar is the brand tile. Not taken: a large cream panel at the top of every page (offered, declined). The accent schemes still colour what is measured (bars, ticks, links). `CX_SURFACES` in `lib/design/design.js` and the Lifts tokens (`lifts-tokens.css`, `lib/lifts/ui.js`) repeat the grounds and are kept in step by their tests. Classic is untouched.
- Four pages from one mockup (2026-12-08, "Notices, Food, Vitals, Social"; the owner took the recommended option in each, and all three Food additions). New design only; classic is untouched.
  - **Notices** (`design/console/notices/`): every caller still hands `showCoinToast` the same string; in the new design `lib/notices/notice.js` turns it into a notice and `useNoticeQueue` keeps a line, so three at once are three banners ("1 of 3") under the page title. Two **moments** are sheets on the logo's ground (`Moments.jsx`, class `cx-moment`): an honour (several at once are one sheet; the push pre-prompt waits for it to close) and Monday's league result, read once a week per device from `league_weeks` (`lib/league/lastWeek.js`, `useLeagueResult`; nothing changed on the server). The coin balance opens **Recent** (`lib/notices/recent.js`: coins and honours by day, read from `coinHistory` and `visions`, nothing stored). One thing at a time: honour, then the push question, then the league.
  - **Food**: the page leads with what is LEFT, the calorie bar is cut into the day's blocks (tap a block's heading to light its piece), the week says its result in words with each day marked, and a food that carries its own numbers opens `FoodAdd` (an amount and a preview on the page's own bars) through NutritionSection's `addView` prop; "Change the details" still opens the form. A host view gets no "goal hit" notice: the bar says it. For both designs the food goal is announced once a day (`lib/diet/goalSaid.js`); it used to repeat on every visit.
  - **Vitals** is its own page (`design/console/track/Vitals.jsx`, arithmetic in `lib/vitals/usual.js`): tiles two to a row, each reading against the person's own usual range (where 8 days in 10 fell over the 30 before today), a detail chart per tile, Compare (one strip a metric on one run of days, never two scales on one chart) and findings as a sentence with two bars. Classic's `VitalsPanel` is no longer mounted by the new design; `VitalsEntryModal` still does the writing.
  - **Social is People and League** (it was League, Friends, Messages; three tabs to two). People (`design/console/sweep/People.jsx`, `lib/friends/people.js`) is a view handed to classic's `FriendsRail` through `peopleView`, the way FoodDay is handed to NutritionSection: each friend once with their last message, unread count and rating; a row opens the conversation, the rating opens their card (a sheet, `cardSheet`). Both old views of the `friends` route land on People (`nav.js subOf`). League is one scroll: your group, how groups work (folded), the division, and the individual board behind a row. `useGroups` shares one request between views of the same board. The conversation (2026-12-10, "The Hub and the Old Seams") is still classic's `MessagesModal`, skinned for the new design by `sweep/conversation.css` (your messages the brand green, `--cx-mine`, with cream text; theirs the surface; Send the main button; sans day labels and times); FriendsRail hands it `ovr` and `onOpenCard` when a host has a card sheet, so the rating sits in its header and opens the card.
- The Hub's top (2026-12-14, "The Hub and the Old Seams", Hub B, owner's pick): the fixed rating card is gone from the new design's Hub, phone and desktop. In its place is **the day line** (`design/console/hub/DayLine.jsx`, rules in `lib/hub/dayLine.js`): one row of chips built from the widgets on the hub (what is left to tick, from Today or the Trackers card; calories left or over, from the Nutrition card or Macros; unread messages, from Friends; and the rating, always). A widget you do not have adds nothing. A chip scrolls to its widget and pulses it; the rating chip, pinned at the row's end so it never scrolls off a phone, opens the old compact card (`PlayerCard`) in a sheet with its prestige, honours and ratings links. Widgets, adding and arranging are as they were (A's gallery and arrange mode were not taken). Your first widget starts about 120 px down a phone instead of about 313.
- One floor (2026-12-30): anything that covers the screen (a form, a conversation, a sheet) is drawn at the end of `<body>` through `components/ui/Overlay` and has the same z-index as the others (500; in the console and the climb they join the sheets' 2000 while a sheet is open, `design/console/base.css`), so whichever opened last is on top. An overlay that is always mounted calls `useOnTop`. **Never give one a higher z-index**: that is how Report opened behind the conversation it was opened from, and drawing one inside a page is how a phone's tab bar came to cover Save (`.section` is a stacking context). Search opens things on another page with `lib/openSoon.js`.
- Asking a question (2026-12-10, "The Hub and the Old Seams", Pop-ups: one pattern, a section at a time): `ask({ title, body, yes, no, danger, classic })` in `lib/ask.js` returns a promise of true/false and can be called from anywhere, like `window.confirm`. In the new design it is one sheet from the bottom (`design/console/AskHost.jsx`, mounted by App): a plain title, a line or two, the safe button first, a destructive choice outlined in red and named for what it does, tapping outside is "not now". In classic it is still the browser's box with classic's own words (`classic` when the new copy differs), so classic is unchanged (`ask.test.mjs`). **Use `ask`, never `window.confirm`, for a new question.** Converted so far: Social (block, remove a friend, unsend, new invite link, group code, remove from group, leave group), Food (remove an entry, delete a target), Track's own sheets (delete an event or trip, remove a tracker), and the shared modals' deletes (goal, reward, trip, habit). Still the browser's box: settings and account (data export, delete account), vitals history, the background crop, ratings, classic's Track and event modal, the shop's bulk delete (classic only), and the owner-only areas.
- Pro's sheet in the new design (2026-12-14, mockup "Pro paywall mockup", built along a paywall teardown video's five moves): `sweep/ConsolePaywall.jsx` leads with what Pro gives for the cap that opened it (`paywallCopy.headline`), then a strip of the person's own counts (`ownCounts`, computed in App, nothing stored), the plans (yearly first with its saving, per month and `perDayLine`; the billed price stays the biggest number, as Apple's review expects), "What changes" (`gains`, the row that was hit first), `FREE_STAYS`, questions answered by what the code does (`questions`), and one pinned button naming the plan with that plan's renewal terms under it. The full Free/Pro table is folded. Prices, savings and any free week still come only from the store product. Store reviews are left out until there are five real ones to quote, never written by us; the day-5 "we'll remind you" for a free week is not built (offer a free week only once it is). Classic's `PaywallModal` is untouched.
- Logging food, the two screens between the page and the amount sheet (2026-12-10, "The Hub and the Old Seams"): in the new design, on a phone, **search first** (`track/FoodFind.jsx`: the box focused at the top; Barcode, Photo and Saved meals as three buttons; recent foods until you type, then results) and a **short form** (`track/FoodForm.jsx`: what it is, how much, calories, protein; the rest behind "More nutrients"; no meal chips, the row is saved under the meal the time of day suggests). `NutritionSection` takes them as `findView` / `formView`. The logic is shared with classic's `FoodSearch` and `FoodLogSheet`, which now run on the same hooks (`hooks/useFoodFinder.js`, `hooks/useFoodForm.js`); change a source or a write there and both designs follow. Desktop keeps `LogFoodPanel`.
- Rewards (2026-12-10, mockup "The Hub and the Old Seams", Rewards A): in the new design Track › Rewards is `design/console/sweep/Rewards.jsx`, handed to classic's `ShopSection` through its `view` prop (the section keeps every write: `markBought`, the price checks, delete with Undo, the add/edit/category modals). The balance leads; then what you can get now (one tap, "Get"), what you are saving for (how many coins to go, a meter), bought folded with Put back. Priority is the order inside each group, not a filter; chips are the categories with something wanted; search and an order appear at 12 wanted items (`lib/shop/rewards.js`). Getting something is the moment: the balance counts down, the row leaves, and the notice reads "X is yours" (`notice.js`). Not carried over from classic: bulk select and drag between categories. Classic is untouched.
- Sign-in on a phone (2026-12-08, mockup "Sign-in on a Phone", options A + C and animation 1): every signed-out visitor at phone width gets `components/auth/PhoneSignIn` (its own stylesheet, no theme or design tokens: it is drawn before either is known). Brand first: the logo and one line on cream, then Google, Apple and email, with email as a second step in a sheet. Welcome back: once the phone has signed in, the one way it used last time, and "Use another way". Desktop keeps `AuthScreen` (and `ConsoleAuth` behind the launch flip). All flows live in `hooks/useAuthForm.js`, shared with `ConsoleAuth`; classic's `AuthScreen` still has its own copy. `lib/auth/signInMoment.js` keeps two things in localStorage, both only a method name: the button tapped (`vb_signin_try`, promoted when a session arrives, so a redirect sign-in can be told from a returning visit) and the way in last time (`vb_last_signin`). A fresh sign-in on a phone plays `components/auth/SignInMoment` (the logo building itself, then opening into the app): it covers the screen while Board loads and opens when Board calls `onReady`, or after 3.6 s. It vetoes classic's boot for that arrival (`lib/boot/veto.js`), and does not play under reduced motion.
- JUBLIS gym link (owner-only, 2026-12-09): `netlify/functions/gym-week.mjs` (core `netlify/lib/gymWeek.mjs`, test `check:gymweek`) gives the owner's private Windows dashboard JUBLIS the current rota block's muscle tally, the Lifts "This week, by muscle" numbers, by importing `weekView`. The owner allowed this link for gym data ONLY: it reads one row's `state->lifts` and `state->rotation`, writes nothing, and copies out only block span/counts and per-group/part done, target and hits (no exercise names, weights, set dates or target-change notes). Auth is a shared bearer token, not a Supabase session; env `JUBLIS_GYM_TOKEN` (≥ 32 chars) and `JUBLIS_GYM_USER_ID` (whose data), and it fails closed (503) without them. "Today" is the London wall clock with the Lifts tab's night-shift rollover. It is the first function to import `src/lib` (ESM, so `.mjs`); keep the response contract stable, since JUBLIS is built against it. Never widen it to other state keys without the owner saying so.
- Agent relay (owner-only, 2026-12-28): a noticeboard of what the owner's coding agents are doing, for a small panel on JUBLIS. The plugin in `tools/agent-relay` (Claude Code hooks) posts a status note; `netlify/functions/agent-relay.mjs` (core `netlify/lib/agentRelay.mjs`, test `check:agentrelay`) keeps the latest one per agent in its own table (`supabase/agent_relay_2026_12.sql`); JUBLIS reads the board. It is separate from the gym link above and from all user data: it must never read another table. It holds project, state, kind of work and a file or tool NAME, never prompts, commands, code or replies, and the server refuses a note with any other field. Two keys in the `X-Agent-Relay-Token` header (not Authorization: a cloud environment attaches the key to every request to this host): `AGENT_RELAY_POST_TOKEN` can only post, `AGENT_RELAY_READ_TOKEN` can only read. Orders to agents do not go through it. JUBLIS is built against the GET shape, so keep it stable (`v: 1`).
- Legal: `/privacy` and `/terms` deep-link pre-auth (store requirement). The web cookie notice's "Got it" is what starts the page-speed beacon and the install prompt's visit counter (`lib/consent/cookieNotice.js`, legal audit 2026-12-14); anything else not strictly necessary goes behind the same gate. The audits of 2026-12-14 (security, legal, design) are in the doc "Vantage against three checklists" (https://claude.ai/artifact/3JxfZtDypHLU4x6sru6DFJ), with what needs the owner. Onboarding (replaced both old tours, Oct 2026): logic `src/lib/onboarding/onboarding.js`, overlay `components/onboarding/Onboarding.jsx`, hub Getting started card; per-page help: `SectionHelp`.

## Onboarding stays current (owner rule, 2026-10-29)
Every time a feature is added or changed, decide whether the onboarding
should cover it, and say which way you decided (and why) in the PR body
under "Onboarding". If it should, update the onboarding in the same PR.
- The onboarding is "pick what it's for, then do the first thing": one
  stop per pick (`PICKS` in `onboarding.js`), each opening the real add
  flow and done when the STATE says so. Keep it that small. A feature
  earns a place only if it is a better *first thing* for a pick, a new
  area big enough to be its own pick, or it changes how an existing
  first thing works.
- Changed the flow a pick points at (a modal id, the add button, the
  section, what counts as done)? Update that pick's `first`, its
  `data-ob` marker on the real button (both designs), and
  `onboarding.test.mjs`. A stale stop points at nothing.
- New pick: add it to `PICKS` (its copy, icon, section, modal, target,
  check and `done(S)`), mark the button, extend the test, and check the
  pick screen still fits a 360 px phone.
- The picks also decide the navigation for new accounts (below). A new
  pick needs an `AREA_NAV` entry in `lib/onboarding/areas.js` (which
  menu items it turns on) and `areas.test.mjs` extended.
- Owner-only features (the Upgrade section, trading, Open Banking) are
  never in the onboarding.
- Copy follows the house voice: plain, short, no claims the code doesn't
  back (check that a "counts toward your rating" line is true first).

**The climb has its own first evening (owner, 2026-12-30).** "A new account
ticks one thing it has already done, in place of October's tour. It hides
the rating's number for the first seven days, and drops the two example
trackers." Classic and the console keep October's (`Onboarding.jsx` and the
Getting started card), so a change to a pick is a change in BOTH:
- **The evening** (`design/climb/first/FirstEvening.jsx`, rules in
  `lib/onboarding/firstWeek.js`): the same `PICKS`, then "What have you
  already done today?", one tap, and it is a real tracker, ticked
  (`tickThing`, on `lib/trackers/tick.js`). Which page it is on is read from
  the state (`eveningAt`), so a refresh or a second tab lands right. The
  picks and the end go through `setPicks` / `finishOverlay` as before, so
  the menu (`areas.js`) follows them the same way. A pick's own first thing
  is no longer a stop: it waits on the Hub under "What's next" (`toSetUp`).
- **The first week** (`FirstWeek.jsx`, `firstWeek(S, today)`): seven steps
  from the day the account was made, a quiet day is a flat step, and day
  eight is the ordinary week with nothing written. `comingUp` only promises
  what `tick.js` and `lib/visions` really pay; change a rule there and check
  its lines.
- **One new key, `S.onboarding.day1`** ('YYYY-MM-DD'), written once by that
  evening. It starts the week and marks who came in that way.
- **The example trackers are hidden, never removed**
  (`lib/trackers/examples.js` `withoutExamples`, a view App hands the climb;
  writes still go to S): only for an account with `day1`, and only while an
  example is exactly as seeded and nothing has ever used it. Deleting them
  could lose a tick made on another device (the test shows it).
- **The rating's number** waits for the same seven days
  (`lib/ratings/quietWeek.js` `ratingIsQuiet`): your own, in the climb only.
- **Replay** (Settings) is a rehearsal in the climb: `S.tutorialCompleted`
  is `false` there and missing on a new account, which is how the two are
  told apart, so never seed that key. It runs on a copy (`rehearsalOf`) and
  writes its end, plus the picks for an account whose menu follows them.
- A new pick also needs a `STARTERS` entry (something to tick, six words or
  fewer), a `SETUP` line, a drawing in `PickPics.jsx` and a `LINE` in
  `FirstEvening.jsx`; `firstWeek.test.mjs` fails without the first two.

## Direction: fewer tabs, one clear purpose (owner, restated 2026-11-23)
The owner's standing goal for the product, above any single feature:
**shrink the number of tabs and give the app a clearer purpose.** Today it
reads as "a bit of this and a bit of that". Weigh every piece of work
against it.
- **No new top-level destination.** A new feature goes inside an existing
  section, or it replaces one. If it seems to need its own tab, stop and
  ask where it folds first.
- **When touching a section, ask whether it should still be a section.**
  Polishing a tab is not progress on this goal; removing or merging one
  is. (The Nov 2026 Habits rework made Habits better and left the tab
  count where it was. Say so plainly when that is the trade.)
- **Done so far:** Holiday folded into Track (its route remains for deep
  links); new accounts only see the areas they picked (below); the new
  design's navigation is the Hub plus three sections (2026-11-23).
- **Where the count stands** (new design): Hub, Track, Health, Social,
  on desktop and phone alike (+ Upgrade for the owner: last in the
  sidebar, and a fifth seat on the phone's tab bar).
  Settings is behind the avatar and the phone's More sheet is gone.
  Classic still has its seven; it was left alone on purpose.
- **The structure is decided (owner, 2026-11-23, from mockups):** the Hub
  plus THREE sections, with Settings behind the avatar and no More
  drawer on a phone.
  - **Track** — Calendar · Goals (today's Achievements) · Money (savings,
    which lives inside Achievements today; the owner's only since
    2026-12-10) · Rewards (today's Shopping).
  - **Health** — Train (the gym tracker, out of the owner-only Upgrade
    area) · Food · Vitals · Habits.
  - **Social** — People · League (2026-12-08: Friends and Messages became one list, People; it was League · Friends · Messages).
- **How the sections are built** (`design/console/shell/nav.js`): a
  section is a GROUP of tabs and a tab is a PLACE, an existing route
  plus the view of that page to show. Nothing moved underneath: Goals
  and Money are the `achievements` route's two views, Food and Vitals
  the `track` route's, Messages the `friends` route's. `navigate(route,
  view)` in App carries the view (`subTab`, session state) and console
  pages read it as `activeSub`. So every old route, shortcut and widget
  still lands and lights its tab. A new page goes in as a tab of a
  group, never as a new sidebar entry. Train is the `train` route
  (`UpgradeSection only="lifts"`), owner-only until step 3.
- **Order agreed:** (1) the gym tracker's UI, where it lives now — done,
  see Lifts below; (2) restructure the navigation into the three
  sections — done; (3) open Train to everyone as a PLAIN LOGGER first (start a
  workout, log sets, history, bests), with pick-a-plan as a later piece.
  The owner's programme, rota, two gyms and avoided lifts are written
  into the app today and must sit behind the owner's account before
  step 3: every other user gets no plan by default. Train also has to
  leave the owner-only bundle, which is compiled out of the native build.
- The wider purpose statement (the OVR rating as the spine) is still a
  candidate, not a decision.

## The rating's rules (owner, 2026-12-30)
Three numbers named after the three tabs: **Track, Health, Social**. The
stored ids stay `brain`, `fitness`, `social` (`lib/ratings/names.js` is
the one place an id becomes a word). One line says it: use a tab on a day
and its number goes up. `docs/RANKING_SYSTEM.md` is the reference.
- `src/lib/ratings/rules.js` is the only copy of the rules: the app runs
  it on `S`, `netlify/lib/recompute.js` runs the same file on what the
  SQL function `rating_facts` hands it. Change a rule there and nowhere
  else; the SQL decides nothing.
- **The server holds the switch.** `supabase/wipe_guard_2026_12.sql` and
  `supabase/rating_climb_2026_12.sql` were run on 2027-01-01, the day this
  deployed. Without them `S.ratingClimb` is null and the old rules
  (`derive.js`) answer on both sides. `FORMULA_EPOCH_ISO` must be the day
  any later change to the rules deploys.
- Nothing decays, everything counts from the last prestige, and nobody's
  number fell on the day it changed. Honours and self-checks no longer
  feed it. Finance still reads 1 (below).
- **A day is judged by what was asked that day.** Changing a tracker's
  target or auto-fill keeps the old one on `tracker.earlier`; removing one
  leaves a nameless record in `S.removedTrackers` (`lib/trackers/past.js`).
  Every place that edits or removes a tracker goes through `editTracker`,
  `withRule` and `removeTracker`; a day saved from a form goes through
  `saveDay`, which keeps the ticks the form doesn't show.
- Everything a person's own state makes the server do is capped in
  `rules.js`: one account must never be able to stall the nightly job.

## The days a tracker is for (owner, 2027-01-02)
"I go to the gym Monday to Friday, the tracker should only be asking me to
tick it Monday to Friday." Chosen when it is made and changed later, in all
three designs (`components/trackers/DayPicker.jsx`).
- One additive field, `tracker.days` (`[1..7]`, Monday first; missing is any
  day), and one rule file, `lib/trackers/days.js`. **It decides what the app
  asks for, never what counts**: a tick on another day still counts toward
  the week, its coins, a goal and the rating, and no rule that pays reads it.
- The week's target follows the days (five chosen is five a week). Past days
  keep the days they had, on `tracker.earlier`. A run of ticks carries over
  a day it was not for.
- **Anything that lists, counts or nags about today's trackers reads
  `trackersOn(S, day)`, not `S.trackers`.** A day that asks for nothing says
  "Nothing to tick today", never "Add a tracker" or "All ticked". The coach
  is told the days (`asked_on`) and must not call the others missed.

## The climb: the third design (owner, 2026-12-30)
Chosen from mock-ups (https://claude.ai/artifact/QwXp6e8astGi23sDDptnEf,
which also holds the design's source for the pages not built yet, in
`source/`). `src/design/climb/README.md` has its rules; read it first.
- **Three designs live side by side** (`S.design`: `classic`, `console`,
  `climb`), and only the owner can switch (Settings › Appearance). The
  owner: "dont delete the current design when implementing the new one.
  allow me to toggle". So never edit `design/console/` for the climb.
- `CLIMB_FROM` in `lib/design/design.js` opens it to accounts created
  from that moment. It is null: setting it starts the friends' test, and
  that is the owner's call. So is `on` in `lib/billing/priceTest.js`
  (£4.99 a month or £29.99 a year, a question only, no payment).
- **Order agreed:** the Hub, looks, the rating and the first evening
  (built), then the friends' test, then Calendar, Goals, Rewards, Food,
  Vitals, Habits, People, League, Honours, the moments, sign-in and "Your
  climb" (this month free, the year free to look at, saving and printing
  it with Pro). Until a page is drawn it is the console's, dyed by
  `climb/pages.css`; when it is, its part of that file goes.
- Agreed with it, for those pages: a day that has not happened cannot be
  ticked, reporting someone in a group is one link under the list, no
  confetti for a reward, an honour's medal has the second colour on top.
- **A background picture per page** (all designs): `lib/backgrounds/
  pages.js`. A page shows its own picture, else its route's. New pictures
  are squeezed to about 120 kB, 1.5 MB in all; saved ones are never
  touched again.

## The smaller app (decided 2026-11-12)
Accounts created from `SMALLER_APP_FROM` (`lib/account/cohort.js`) get
two things; every earlier account is left exactly as it was.
- **The redesign by default** (`defaultDesignFor` in `lib/design/design.js`).
  Nothing is written: the account's creation time decides it, and an
  explicit `S.design` still wins. `DEFAULT_DESIGN` stays `'classic'`, so
  for existing accounts the redesign is still the owner preview.
- **A menu that follows the onboarding picks** (`lib/onboarding/areas.js`).
  Hub, Track (the calendar) and Health (Food, Vitals) always show; a
  pick turns on its tabs, and Social appears with the Friends pick; an
  area with data in it always shows; the rest sit behind **Add an area**
  (the sidebar's row on desktop, an Add seat on the phone's tab bar). It is a view: routes, search and widgets reach every
  section, and the only state is `S.onboarding.scoped` / `.added`.
  "Show me everything" in the onboarding means everything.
- Not done yet, on purpose: the seeded Gym and Protein trackers and the
  running goals still arrive for everyone (the money examples stopped
  on 2026-12-10, see Money below; existing accounts keep theirs). The climb
  hides the two trackers until one is used (Onboarding, above). Diet
  and Vitals tabs inside Track are not scoped either.

## Startup / store readiness
`STARTUP_REQUIREMENTS.md` is the single source of truth for "what's left
before launch". Rewritten 2026-12-21: open work only, in order, each item
tagged You / Claude / Solicitor. Rules for keeping it that way:
- **Item numbers are permanent** (code, SQL and docs cite them). A new item
  takes the next number; never reuse or renumber one.
- **An open item says what is left, in a few lines.** No stacked status
  notes. When it is done, take it out of its section and add its number to
  the Closed table; anything worth keeping about how goes in the PR.
- `docs/STARTUP_HISTORY.md` is the old file, items 1 to 138 in full. Read it
  for the why; don't add to it.
- Competitors, pricing and the marketing plan with sources are in the
  private doc "Vantage market research"
  (https://claude.ai/artifact/42Sop7iHtUx9UCZBEEY4FE), not in the repo: the
  repo is public.

## Money is owner-only in the public release (owner, 2026-12-09)
"I think we don't have savings or financial stuff in the public release
as that's a lot of responsibility, keep it owner-gated."
- **What it covers:** savings goals, subscriptions and bills, pay day,
  the monthly plan, and their hub widgets: anything that holds a
  person's finances. Coins and Rewards are not money and stay.
- **Built 2026-12-10.** Hide, never delete: rendering is filtered, state
  never is. Whether money shows is `moneyShown(isOwner)` (`lib/money/build.js`:
  the owner, and never in a native build), handed down by `MoneyProvider`
  / `useMoney()` (`lib/money/MoneyContext.js`); plain functions that
  React context cannot reach (classic's hub islands, `primeData`,
  `nextStep`, `shownVisions`) read `moneyNow()` (`lib/money/gate.js`,
  which also lists `MONEY_WIDGETS`, `MONEY_HONOURS` and `hasMoneyData`;
  it runs in Node, `build.js` does not). For everyone else: Track is
  Calendar · Goals · Rewards, the savings/bills/until-pay widgets and the
  Savings prime are skipped (still in `S.hubGrid`, `S.hubWidgets`,
  `S.mobileWidgets`), the calendar shows no bills or pay day, a trip
  hides its savings pot (the link stays), the four savings honours show
  only once earned, and links to the savings view land on Goals. The
  onboarding has no Money pick. The Finance rating stays.
- **Out of the store build.** Every money component is lazy behind
  `MONEY_IN_BUILD` (`components/savings/lazy.js`, `SavingsModals.jsx`,
  `Subscriptions.jsx`), so a native build has none of it;
  `scripts/check-native-bundle.mjs` (CI, after the native build) fails
  if any marker string from the money or Upgrade code is in `dist-native`.
  A new money screen goes in one of those lazy files and adds a marker.
- **Accounts that hold money data** (`hasMoneyData`) see `MoneyMovedNotice`
  once, before any honour, league or push sheet: it says nothing was
  deleted and offers the data download. Either button writes
  `S.moneyNoticeAt`, the only new key.
- **New accounts** no longer get "Save £10,000", "Buy a House" or the
  "Amount Saved" tracker (`initialState.js`); existing accounts keep
  theirs, and the old ids are still known as seeds.
- Not changed: the privacy policy, terms, support pages and the export
  card still mention savings (true of the data held); an owner's call.
- **Finance left the rating (owner, 2026-12-14):** "drop the Finance sector … focus this app on the health, habits, planning, organising focus with macro logging and now gym session tracking." OVR is built from Brain, Fitness and Social (`CATEGORIES` in `lib/ratings/derive.js` and its server mirror `netlify/lib/recompute.js`, weights 1 / 0.5 / 0.35); `PILLAR_FULL` keeps its four-category value so no one's category numbers moved. `finance` still reads 1 in every rating object, snapshot and league split, so the `rating_snapshots.finance` column and older app versions keep their shape; Finance points are still derived but count toward nothing. The category picker offers Finance only to an item that already has it; the three Finance honours (Books Open, Thirty and Hundred in the Black) show only once earned (`RETIRED_HONOURS`). `FORMULA_EPOCH_ISO` (`netlify/lib/ratingsEpoch.js`) must be the day this DEPLOYS. Measured before the change: 2 of the 7 accounts with snapshots had any Finance, the highest 18, never their best category.

## Savings forecasts (owner-only, 2026-12-27)
One run of `lib/savings/forecast.js` is behind every date and total Savings
shows. It replaced "what's left ÷ this month's payments". The owner's
acceptance test is the first test in `forecast.test.mjs`; keep it passing.
- **Where things are said.** Cash-flow rows (`S.projection.items`) stay the
  one place monthly money is described: a row can carry `split` (accounts,
  each with a `cap` per tax year and an `overflowId`) and exact `start` /
  `end` days; `from` / `until` months are written beside them for the month
  sums and older versions (`rows.js`, `schedule.js windowPatch`). Bonuses
  are `S.projection.payments`, each date with its own amount
  (`schedule.js`). Paid on `S.pay` (the working day before a weekend or
  bank holiday, `payday.js`), else the month's last day.
- **One source of truth.** A pot with accounts IS what they hold
  (`pots.js`): read `potsNow(S)`, never `S.savings[].current`, anywhere an
  amount is shown; it is a view, never written back. `goal.payFrom` is the
  pot's own list and order (without it, the accounts with that `goalId`).
  A shared account serves dated pots first, soonest first; no pound is
  counted twice. `account.drainable` is kept and no longer read.
- **Lifetime ISA** (`accounts.js`): £4,000 a tax year, enforced; 25% the
  month after each payment, kept apart from interest. It pays only for a
  pot with `firstHome`, in the forecast and in Complete (`payersOf` is the
  one gate). An unmarked account is read from its name, so one called
  "LISA" is protected from the first look.
- **What a balance already holds.** `account.countedTo` says which planned
  payments are in it, so typing a balance after pay day and then confirming
  the month never adds the money twice. Every deposit goes through
  `entries.js`, which also keeps `paidIn` (per tax year), `bonusDue` and
  `overDue`. Balances save when the field is left, not per keystroke.
- **Honest rates.** Shares have "assumed growth": it moves the forecast,
  never today's balance (`interest.js isInvested`). `nearRate` is used while
  a pot due within five years needs the account. Blended is cash only.
- A pot is spent at the end of the month it is due, or lands in if later or
  undated: a month's `end` is before that, `after` is what is left.
- Career › Money has its own house forecast with its own inputs. Not joined.

## Back burner: Open Banking (owner-only) — decided 2026-09-09
Money is the one place left where the app asks for data it could sense.
An Open Banking link (TrueLayer / Plaid / GoCardless) would do to
savings and expenses what WHOOP did to calories burned: continuous,
accurate, arriving unattended. **Owner-only, and not now** — the
implications of shipping it in a public build are too heavy for release.
Same constraint as the trading widget below: owner-gating is a UI gate,
and a store reviewer sees the whole binary regardless. If it is ever
built, it is web-only and absent from the native build until that is
settled. Keep it in mind when touching the savings surfaces — do not
design them in a way that would have to be unpicked — but do not build
toward it.

The cheaper pattern is already in use and should be preferred: DERIVE
rather than sense. Subscriptions roll their own renewal dates forward;
the monthly plan post proposes the finished month from the cash flow and
takes one tap. Neither needs a bank.

## Possible future: trading P/L widget (owner-only)
Owner is building a separate "sibling" app where AI agents trade stocks
automatically — a "digital factory" of agents. That app owns:
allocate/withdraw funds per agent, halt/start each agent, per-agent
stats UI. Vantage gets a **read-only** view of it.

Widget spec as described: one bar per agent showing its total fund,
profit/loss % (since start and today), and which stocks it holds.
**Owner-only for the foreseeable future.** Constraints agreed before any
build starts:
- **Broker credentials never touch the client.** `VITE_*` vars are
  bundled into public JS. Keys live in Netlify function env only, and
  the function verifies the JWT + checks the owner email SERVER-side
  (pattern: `netlify/functions/admin-set-rating.js`). `useIsOwner` is a
  UI gate, not an access control — the leaderboard forgery proved that.
- **Trading data does NOT go in `S`.** State is already ~967 kB and is
  re-downloaded on open / rewritten on save (items 25-26). Fetch live
  from the function on mount with a short cache, or give it its own
  RLS-gated table.
- **The link is a read-only pull, one direction.** Vantage never sends
  orders and never holds broker credentials. Sibling app exposes one
  signed read-only endpoint; Vantage's function fetches and caches it.
  Token: `getRandomValues`, sent as a HEADER not a query string, and
  rotatable — the health-sync token got both of those wrong.
- ⚠️ **Store risk, decide before building:** an app showing live
  brokerage positions draws financial-services review from Apple/Google
  (often needs to BE the institution or be authorised by it), and
  reviewers see the whole binary regardless of owner-gating. May argue
  for keeping this web-only and absent from the native build. UK: showing
  your own numbers isn't FCA-regulated; arranging/advising, managing
  anyone else's money, or selling signals IS.

## Next project: Vantage Home
A new dashboard surface styled like a Home Assistant wall panel (owner has a reference screenshot — ask for it): dense dark tile grid, at-a-glance stats with mini graphs/gauges, header chips, right rail with day recap + forecast-style rows + media-player-style card. Reimagines the hub's widgets (vitals, macros, body, mood, savings, subscriptions, weather?, calendar?) as compact tiles. Keep it OPTIONAL alongside the existing hub, reuse existing widget bodies/stores where possible, respect the existing theme system (`SettingsSection` SCHEMES) and Pro gating conventions.

## Playtest feedback (Finlay, 2026-08-10) — LIVING DOCUMENT
Artifact: https://claude.ai/code/artifact/d192f4b0-0bf1-431b-b636-001f685e6f37
(also https://claude.ai/artifact/SszHK487TVbY3nJ27WmZj4 — same page.)
File: `/tmp/.../scratchpad/ba-site-237/vantage-feedback.html` — republish
with that URL as `url` to keep the link. Since 2026-10-21 screenshots
are image FILES (`img/*.jpg`, published via `files` with `root` set to
the folder), not data URIs — the page had reached 13.6 MB of a 16 MB
cap. A scratchpad doesn't survive the session: in a new one, `read` the
artifact with `path` for the page and each `img/` file, add entries,
and publish the page plus every referenced image (≤255 files a call).

**Keep it current, with evidence.** Whenever anything visual ships,
update the artifact in the same session — it is the running record of
what we changed and why, and a stale version is worse than none.

Every visual change gets a **before/after pair** in its "Change log"
section, captured from the running app rather than drawn:

1. Screenshot the new state from a Playwright harness (same component,
   same data, tight crop round the module).
2. `git checkout <pre-change-sha> -- <files>` , screenshot again, then
   `git checkout HEAD -- <files>`. The "before" must be the real thing,
   not a reconstruction from memory.
3. Add an entry with the date, the merged SHA and PR, one paragraph on
   what the change is FOR, and a measurements table where there are
   numbers worth keeping.

The point is that a decision can be re-examined by looking. If something
turns out to have been better the old way, the old way is on the page
next to the commit that replaced it — which is what makes a revert a
decision rather than an archaeology exercise.

The five named defects, in order:
1. Visions unlock toast is a dead end; catalogue only opens from Settings
2. Achievement anti-gaming rules (7-day spacing · first 8 full credit ·
   sqrt taper) are invisible to the user
3. Seven `SectionHelp` tooltips are 200–400 char run-on prose
4. Export is `JSON.stringify(S)` — ~1 MB plaintext of weight/meals/money
5. Audit features not touched in months (Mood was the first — removed)

Also captured there: the "500+ apps in one" argument (the fix is to stop
rendering unchosen features as empty states, not to cut features), the
"looks like Claude" diagnosis (cream #fdfaf3 + Playfair + one accent is
the generated-design house style; the operator console is the answer we
already own), and the OVR-as-spine bet.

**Not recorded there:** anything in the owner-only Upgrade section
(Career, Diet, Rotation, Review and its menu) stays OFF the Before &
After page from 2026-09-27 on, at the owner's request.

**Correction worth remembering:** Vantage gathers NO purchase history
and has no bank/Open Banking integration — savings and expenses are
manual entry only. Don't repeat that claim.

## Shop prices (Diet → Planner) — refresh every ~4 months
`src/lib/diet/shopping.js` hard-codes typical pack sizes and prices for
Tesco, Morrisons, Aldi and Lidl (`CATALOGUE`, `PRICES_AS_OF`). There is
no live feed by the owner's choice. Every four months or so, review the
table, update the prices and `PRICES_AS_OF`, and keep `shopping.test.mjs`
passing. The owner's own corrections (`S.shopPrefs.storePacks`, `.out`)
always win over the table, so a refresh never overrides them.
Last refresh: Sep 2026 (#219), Tesco/Morrisons/Aldi checked on their
websites. Lidl UK lists no grocery prices online, so `PRICED_AS` makes
Lidl read Aldi's column; drop that entry once Lidl prices are verified
(Lidl Plus app or a receipt).
Check the SPEC, not just the product name: the Sep 2026 refresh priced
"beef mince" from the 20% pack while recipes use 5%. Lean mince now has
its own entry (Morrisons £5.05/500 g, owner-checked); Tesco and Aldi 5%
are `U` (stocked, price unchecked — shows "price not checked", never a
guess). Fill those in at the next refresh.
