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

Looks come from `lib/design/looks.js`; `looks.test.mjs` holds every word to
4.5 to 1 on every ground, in all fifteen, in both themes.
