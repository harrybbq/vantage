# The climb

The third design (`S.design === 'climb'`), chosen by the owner on 2026-12-30
from the mock-ups of the day before. An owner preview until `CLIMB_FROM` in
`lib/design/design.js` is given a date.

**How it is built.** On top of the console, not instead of it.
- `<html>` says `data-design="console"` *and* `data-look`. Every rule in this
  folder is scoped to both, so the console can never pick one up.
- A screen that has been drawn for the climb lives here and is mounted through
  `<DesignSlot use={Console…} climb={Climb…}>`. A screen without one shows the
  console's, dyed by the look.
- **Never edit a file in `design/console/` for the climb.** Copy it here and
  change the copy, or import it unchanged. The owner switches between the two
  and expects the console exactly as it was. The one exception is a fault,
  which is fixed in both.
- `useDesign().isClimb` for the rare shared component that must differ;
  `isConsole` stays true for the climb.
- The styles are one lazy chunk, fetched only by someone who has chosen it.
- `pages.css` is for the pages not drawn yet: today's console screens, with
  every colour that was written into them handed to the look. Redraw a page
  and its part of that file goes.
- A picture behind a page belongs to that page (`lib/backgrounds/pages.js`).
  A new shell passes App's `bgInfo` on to `BackgroundSheet` as `info`, and a
  new Appearance page shows `design/BackgroundLine.jsx`.

**The rules of the design** (from the mock-ups' notes)
1. One flight of steps a page, drawn big, with your face on the step you are
   on, and one big number beside it that answers the page's question.
2. The second colour (`--cx-step`) is the last step of a flight and always says
   what is up there. Never mid-stair. No prize, no second colour.
3. Climbed is `--cx-climb`; where you stand is full cream; what you could do
   now has a light edge; what waits is quiet.
4. A step names its unit. Nothing falls: a quiet day is a flat step.
5. The top step only promises what can still be won.
6. Good news is one green, a problem one red, coins, prestige and bests one
   gold, in every look.
7. Prestige has one sign: the gold step with its number, on the corner of a
   face (`person/Face.jsx`).
8. "I slipped" is always on the left, "Got an urge" always on the right.
9. One word a thing: Rewards, Trips, Tick, Next step, rating, Dark and Light.
   No "OVR", "Shop", "Holidays".

**The first evening and week** (`first/`): `FirstEvening.jsx` is the climb's
onboarding, `FirstWeek.jsx` the Hub's lead until day eight; `Flight.jsx` draws
the steps for both and `lib/onboarding/firstWeek.js` holds the rules. The two
example trackers are left out by a view (`lib/trackers/examples.js`): read
trackers from the `S` a screen is handed, and never write that `S` back.

Looks come from `lib/design/looks.js`; `looks.test.mjs` holds every word to
4.5 to 1 on every ground, in all fifteen, in both themes.

**Looks** (`looks/`): Settings, the Pro sheet and the strip at the foot.
- *Who has what* is `accentAccess` (`lib/ratings/prestigeRewards.js`), the one
  rule all three designs read. Free: Forest Green, Ocean Blue, Slate. Pro: the
  next six and a pair of your own. Purple, Sunset, Rose, Moss, Lagoon and
  Ultramarine are earned; Pro opened the first three until `EARNED_ONLY_FROM`,
  and an account that had Pro before then keeps them.
- *Wearing one* goes through `useLooks().wear(id)`: for good if it is theirs,
  until midnight if it isn't (`lib/design/tryLook.js`, a note on the device,
  never in `S`).
- *Your own pair* is `S.customColor` and, if they chose one, `S.customStep`.
  `lookFrom(hex, second)` in `looks.js` makes a whole look of any colour.
- *The small Hubs* (`MiniHub`, `LookStamp`) are one flat SVG each, coloured by
  the look's own properties, saying what `lib/design/lookPreview.js` reads from
  `S`. Never mount a live page to show a look.
- *The strip* (`LookBar`) sets `data-look-bar` and `--cx-bar-h` on `<html>`.
  Anything new that docks at the foot of the window has to stand on top of it
  (the list is in `looks.css`).
- *Prices* come from the store product. The one exception is the friends'
  question, `lib/billing/priceTest.js`, off until the owner says.

**The Hub** (`hub/`, `shell/`): the console's Hub with today standing in its
week at the top.
- *One arrangement.* `ClimbHub` uses the console's `useHubGrid`, `HubGrid`,
  `useFriendsHub` and grid rules, so `S.hubGrid`, `S.cardStyle` and
  `S.onboarding.hidden` mean the same in both designs. Never fork those.
- *The week* is `lib/hub/weekClimb.js`: what counts, what is met and what it
  pays come from `lib/trackers` and the awards actually made. The tiles are
  `lib/hub/glance.js`. Both are pure and tested; `WeekClimb.jsx` only draws.
- *A tick* goes through `useTick`, which is the console's own state change.
- *A body* the climb does not draw is the console's (`WidgetBody.jsx` falls
  through to it). Food and Trips answer several blocks at once and draw any
  other block chosen for the card under them.
- *Words.* `words.js` is where Achievements and Holidays become Goals and
  Trips. Types, ids and stored titles never change.
- *The shell* is the console's component. `ClimbShell` only hands it your
  prestige as custom properties, and `shell.css` draws the step.

**The prestige step** (`person/`): `finish.js` is what it looks like further
up the ladder (4 a second step, 7 an edge, 10 two golds, 15 a light lid),
worked out from the prestige number alone. Anywhere a face is drawn, use
`<Face>`; nothing else may draw a step.
