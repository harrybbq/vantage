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
