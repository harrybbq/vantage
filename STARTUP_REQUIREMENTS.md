# STARTUP REQUIREMENTS

What stands between Vantage today and Vantage on the App Store and Google
Play, in the order to do it. **Last checked against the code, the live
database and official sources: 21 December 2026.**

## Where Vantage stands

- **Live on the web**, with a handful of accounts and no paid plan on
  sale (`pro_live` is `false`). Whether strangers will use it and stay is
  unproven, which is why the friends' test (160) comes before any marketing.
- **No company, domain, developer account or store listing exists yet.**
  That chain is now the longest wait, and nobody but the owner can start it.
- **The app code for both stores is mostly written and has never run on a
  phone.** There is an `android/` project, no `ios/` project, and no
  Firebase project.
- **All the October and earlier December SQL is applied.** Three files are
  waiting. `supabase/wipe_guard_2026_12.sql` first: it mends the safety copy
  kept when an account is wiped, and can be run today. Then
  `supabase/rating_climb_2026_12.sql`, for the rating's new rules: it must be
  run before that build goes live, the same day. And
  `supabase/friends_uncapped_2026_12.sql`, which takes the friend limit off.

What changed since the last full pass (October) and is reflected here:
Money is the owner's only and out of the store build; Finance left the
rating; new accounts open in the new design; the menu is the Hub plus
three sections; Pro has a new sheet; and the December audits (security,
legal, design) added items 145 to 151.

## How to read this

- `[ ]` to do · `[~]` built, needs an action outside the code.
- **You** = only the owner can do it · **Claude** = code or writing ·
  **Solicitor** = needs professional advice first.
- **Numbers are permanent.** Code, SQL and other documents cite them. New
  items take the next number; closed ones move to the index at the end.
- The full record of every item up to 138, what was found, built and
  tested, is in [`docs/STARTUP_HISTORY.md`](docs/STARTUP_HISTORY.md).
- Competitors, pricing and the marketing plan, with sources: the private
  document [Vantage market research](https://claude.ai/artifact/42Sop7iHtUx9UCZBEEY4FE).
- Outside facts marked † were seen only in search excerpts of official
  pages. Open the page before paying or submitting.

## The path, in order

1. **Clear the ground:** tell your employer (140) and check the name (139).
2. **Friends' test, on the web, now** (160). It costs nothing and answers
   the only question that matters yet: do people stay?
3. **Company:** identity check, incorporation, bank account (1, 3), then
   the app assigned to it (2b).
4. **Domain, website, mailboxes** (130, 72). Apple wants a public site on
   the organisation's own domain and an email address there.†
5. **D-U-N-S number** (4), then **Apple and Google accounts** (5, 6).
6. **First build on a real phone** (12 to 17).
7. **Solicitor's pass** (8, 71, 141, 142) and the store forms (74).
8. **Reviewer accounts** made 4 to 6 weeks early (122), then **submit**.
9. **Launch quietly**, by September or October 2027, so ratings build
   before January 2028.

**Why the company comes third:** with Apple's and the ICO's fees it costs
about £250 a year at the very least, and about £1,000 run sensibly,
whether or not anyone uses the app. If you would rather start the D-U-N-S
clock now, steps 2 and 3 can run together. All the Claude items can start
at any time, and so can everything Android.

---

## Do these first

- 85 `[~]` **You · 15 minutes.** **Finish the Supabase key switch.** The app
  in the browser is on the new key. Every server function is still on the
  old `service_role` key (checked in the logs, 21 December: 670 calls in a
  day, none on a new secret key). Supabase retires the old keys in "early
  2027", no day given.
  1. Supabase → Project Settings → API Keys: create a **secret key**.
  2. Netlify → environment variables: add it as `SUPABASE_SECRET_KEY`,
     Functions scope. Redeploy.
  3. Check `/.netlify/functions/health` says `"db":"ok"`, sync WHOOP once,
     and delete a throwaway test account. Deletion is the one path never
     proven on a new key.
  4. To undo: delete the variable and redeploy.

  Don't switch the old keys off in Supabase until the logs show none in use.
- 140 `[ ]` **You.** **Tell your employer about the company**, the way your
  contract asks. Check whether they want to know before you register it or
  after, and ask them to confirm they have no claim on the app.
- 139 `[ ]` **You, Solicitor.** **Clear the name before spending on it.** At
  least four live store apps use "Vantage" (one sells a "Vantage Pro"), and
  Polar holds trade marks for its Vantage watches. Get a clearance search
  before the domain, the store title or a trade mark application (165).
  The company's own name doesn't have to wait: it needn't be "Vantage".
  After the first store release the bundle id `com.vantage.app` is
  permanent, so a rename is cheapest now.
- 80 `[ ]` **You.** **Protect the accounts, and make the repository
  private.** Two-step login by authenticator app on GitHub, Supabase,
  Netlify, Anthropic, RevenueCat, the registrar and the owner email; one
  password manager. This repository is public, and this file lists open
  gaps. Steps per service: `docs/ACCOUNT_SECURITY.md`. If it goes private,
  move the policy link in `security.txt` to a page on the site.
- 149 `[ ]` **You, Claude.** **Two-step login for the owner inside Vantage.**
  The owner account can ban people and open the security console with a
  password alone; no account has a second step today. Turn on Supabase's
  authenticator login, then make the owner functions require it.
- 45 `[~]` **You · 5 minutes.** Set a monthly spending limit in the
  Anthropic console. The app's own daily caps are live.

## 1. Company

- 1 `[ ]` **You.** **Register a UK limited company**, you as sole director
  and shareholder. £100 online, £156 for the same day (since 1 February
  2026).† Verify your identity with Companies House first; you give your
  personal code twice, as director and as the person in control.† Pay for a
  registered and service address, or your home address goes on the public
  register. One company is enough: a second product can live in it.
- 2 `[ ]` **You.** If a friend may join later, write down now what they
  would get and on what terms. Shares are cheapest in tax while the company
  is worth little, so decide before launch, not after.
- 2b `[ ]` **You, Solicitor.** **Assign Vantage to the company** once it
  exists: code, name, domain and accounts, from you and from anyone else
  who contributed.
- 3 `[ ]` **You.** Business bank account. Apple and Google pay out only to
  an account matching the company's name.
- 167 `[ ]` **You.** One hour with an accountant before 2b: how to value the
  app when it moves across, costs you paid before the company existed, and
  whether to file yourself. Register for Corporation Tax within three months
  of becoming active.†
- 168 `[ ]` **You.** Cyber and professional indemnity insurance before launch.
  Tell the insurer about health data, messages and users from 13.
- 7 `[ ]` **You.** Pay the ICO data protection fee: £52 a year, £47 by
  Direct Debit.†
- 165 `[ ]` **You, Solicitor.** Trade mark application after 139: £205
  online for one class, £60 for each extra, three to four months if nobody
  objects.†

## 2. Domain, email and developer accounts

- 130 `[ ]` **You, Claude.** **Domain day.** Follow
  `docs/domain-day/CHECKLIST.md` in order. Keep
  `vantagevision.netlify.app` working: native builds, webhooks and the
  Health Shortcut call it by name. Same day: re-check the Supabase redirect
  list (28) and WHOOP's (31), and change `DEFAULT_API_BASE` before the
  first store build.
- 72 `[~]` **You.** Create `support@`, put it in `SUPPORT_EMAIL`
  (`src/lib/support.js`), and write down how you would answer someone who
  asks for a copy of their data. `/support` and `/delete-account` are live
  with a placeholder address.
- 76 `[~]` **You.** Create `security@` and fill it in `src/lib/support.js`,
  `SECURITY.md` and `security.txt`.
- 94 `[ ]` **You.** **Custom email sending** for sign-ups and resets. The
  built-in sender allows a few an hour, so about 50 sign-ups would break
  it. Resend, EU region: `docs/domain-day/EMAIL.md`.
- 4 `[ ]` **You.** **D-U-N-S number.** Free. Dun & Bradstreet says a
  registered UK company is issued one automatically and it answers within
  5 working days; Apple adds 2 for the data to reach it, and Google says up
  to 30 days.†
- 5 `[ ]` **You.** **Apple Developer Program** as an organisation, $99 a
  year. Then join the Small Business Program for the 15% rate: it is not
  automatic.†
- 6 `[ ]` **You.** **Google Play Console**, organisation account, $25 once.
  Organisations are exempt from the 12-testers-for-14-days rule. The
  company's phone and email are shown publicly.† Google's cut of UK
  subscriptions is 10% plus 5% for its billing.†
- 64 `[~]` **You, Claude.** Put the company's name, number, address and
  contact into the privacy policy and terms. They still say "to be
  completed on incorporation".

## 3. Legal and data protection

**For one solicitor's appointment.** Take the drafts; the questions are
already written in them.

- 8 `[~]` **Solicitor.** Sign off the data protection impact assessment
  (`docs/DPIA_DRAFT.md`, 18 questions). Update it first (143, 144).
- 71 `[~]` **You, Solicitor.** **Online Safety Act** assessments
  (`docs/ONLINE_SAFETY_ACT_DRAFT.md`). Messages and groups are live now, so
  the duties already apply: finish and sign these rather than waiting for
  launch.
- 109 `[~]` **You.** Fill in and sign `docs/OSA_GOVERNANCE.md`: the named
  person, cover, training record, complaint times.
- 113 `[~]` **You.** **Register with the NCA** to report child sexual abuse
  content, before any report is ever needed. In force since 7 April 2026
  whatever the size of the service.† Then fill the blanks in
  `docs/ABUSE_HANDLING.md` and rehearse it once.
- 141 `[ ]` **Solicitor, Claude.** **UK subscription rules, from 1 January
  2027** (SI 2026/1365).† Every UK plan Vantage sells will fall under them:
  key terms before buying, reminders about every six months and before a
  trial ends, 14 days to change your mind, leaving online. Ask who must send
  the reminders, the store or the company. Offer no free week until a
  trial-end reminder exists.
- 142 `[ ]` **You, Solicitor.** **Ages and launch countries.** Vantage has a
  13+ tick and nothing else. Texas already requires apps to use the store's
  age signal, and California does from 1 January 2027.† **Recommended:
  launch in the UK only**, and build the age signal before adding the US.
  The UK's own under-16 rules start on 26 May 2027; Ofcom's draft says
  services mainly for logging health activity are likely exempt, but the
  company must write down its own assessment.†
- 114 `[ ]` **You, Claude.** Store an age band at sign-up, and apply the
  teen defaults (search and leaderboard off) to every account, not only new
  ones. Decide with 142.
- 145 `[ ]` **Claude.** **Ask consent for health data typed by hand.** The
  consent sheet covers WHOOP and Oura only, but the policy says all health
  data rests on consent. Ask once, before the first weight, sleep or food
  entry.
- 143 `[~]` **Claude, then Solicitor.** **Correct the hosting line.** The
  database is in Zurich, Switzerland (`eu-central-2`). The app now says so
  (sign-in, privacy policy, health consent). Still saying "EU": the DPIA,
  `docs/ROPA.md`, `docs/STORE_PRIVACY_LABELS.md` and
  `docs/WEARABLE_APPROVALS.md`. Have the solicitor confirm the transfer
  wording, and whether people who agreed to health data while it said "EU
  servers" need asking again.
- 106 `[~]` **You.** Set the Netlify functions region (probably US today),
  record it in `docs/ROPA.md`, and adopt `docs/ADMIN_ACCESS_POLICY.md`.
- 75 `[ ]` **You.** Data processing agreements with Anthropic, RevenueCat,
  Netlify, Supabase and the mailbox provider.
- 146 `[ ]` **Claude.** Record when each person accepted the terms, and
  which version. Google and Apple sign-ups record the time; email sign-ups
  record nothing.
- 147 `[ ]` **Claude.** Open-source notices on the legal page (icons and the
  body map need theirs kept).
- 148 `[ ]` **You.** `public/background.jpg` carries an Adobe Stock number
  and no licence on record. Confirm you hold one, or say the word and it
  goes. Note where the other four backgrounds came from.
- 103 `[ ]` **You.** Decide whether other people see the Health rating. It
  counts logged health days and the days a habit was kept, though never
  WHOOP or Oura data.
- 169 `[ ]` **Solicitor.** **What the ratings are made of changed on 30
  December 2026.** Two new inputs go into scores other people see: the days
  a habit was kept (a habit can be "stop drinking"), and the dates on which
  two friends both wrote to each other, read from the messages table without
  the words. The policy says so (sections 2, 3 and 6). Ask: is a score that
  rests partly on habit days special category data once friends see it (DPIA
  question 3); is reading message dates for it covered by the contract
  basis, for the friend as well as the person; and does either need its own
  consent or an off switch.
- 108 `[ ]` **Claude.** Let a habit be private, and serve the fonts from the
  site instead of Google.

## 4. Get it onto a phone

- 12 `[ ]` **You.** **Decide how to build for iPhone.** A new Mac mini is
  about £899.† Without one: Xcode Cloud gives 25 hours a month with the
  Apple membership, and Codemagic 250 free minutes on a personal account.†
  **Recommended: start without a Mac**, and buy one only if debugging by
  remote build proves too slow.
- 13 `[ ]` **Claude, You.** Create the iOS project from Capacitor 8.5 or
  later, with Xcode 27. Apple requires the iOS 27 kit from April 2027.† The
  settings it needs are part D of `docs/STORE_SUBMISSION_PACK.md` §6.
- 14 `[ ]` **Claude.** Permission wording for the camera and the iPhone
  calendar. Exact keys: history, item 14.
- 15 `[ ]` **You.** Firebase project with `com.vantage.app` registered, then
  `FCM_SERVICE_ACCOUNT_JSON` and `FCM_PROJECT_ID` in Netlify; an Apple push
  key. Nothing is pushed until then, so don't sell "proactive nudges".
- 152 `[ ]` **Claude.** Android target level 37 by August 2027.† It is 36 now.
- 16 `[ ]` **You, Claude.** **The device test.** Everything here is written
  and has never run on a phone. Before it: add
  `com.vantage.app://auth-callback` to Supabase's redirect list, and run
  `npx cap sync android` on a machine with the Android tools.
  - sign in with Google and Apple, and by email (40, 42)
  - barcode and photo scan ask for the camera (102)
  - no push token before "Enable" is tapped; lock-screen text is generic
    (102, 104)
  - invite links open on another phone (129)
  - export: works on iPhone; Android needs `@capacitor/share` added (67)
  - the merged Android manifest has CAMERA and no advertising ID (102)
- 17 `[ ]` **You.** Buy, restore and cancel Pro on a real device in both
  stores. No purchase has ever been made.

## 5. Product work before launch

From the market research and the owner's plan. In order.

- 160 `[ ]` **You.** **The friends' test**, on the web, which is open today.
  30 to 50 people in real friend groups. **Gate: 10 of 40 still active in week four.** If not, fix the
  product before looking for more people.
- 153 `[ ]` **You, Claude.** **Food search on UK shopping.** Test it on 30
  own-brand and restaurant items. Add the free FatSecret and USDA keys
  (`FATSECRET_CLIENT_ID`, `FATSECRET_CLIENT_SECRET`, `FDC_API_KEY`); no code
  needed. Leading with food depends on this.
- 154 `[ ]` **Claude.** **Open Train to everyone as a plain logger**
  (CLAUDE.md, step 3). People expect last time's numbers beside each set, a
  rest timer that survives a locked phone, saved routines, own exercises,
  bests, import from Strong. Keep full history free: Hevy limits it to three
  months. The owner's plan, rota and gyms go behind the owner's account
  first.
- 155 `[ ]` **Claude.** Share image for the rating card and the weekly league
  result. No weight, no food.
- 156 `[ ]` **Claude.** Invites that survive a store install, so a new person
  lands with their friend.
- 157 `[ ]` **Claude.** Count where sign-ups come from and who comes back on
  days 1, 7 and 28. No third-party tracker.
- 158 `[ ]` **Claude.** Native rating prompt after a good moment. Never a
  reward for a rating.

## 6. Pro and prices

- 161 `[~]` **You.** **The price: £4.99 a month or £29.99 a year,** asked of
  friends before it is set. The question is built into the new Pro sheet and
  switched off: say when the friends' test (160) starts and it goes on
  (`PRICE_TEST` in `src/lib/billing/priceTest.js`, which also has the query
  that counts the answers). It takes no payment. If the price holds, create
  the products in both stores and the `pro` entitlement in RevenueCat.
- 123 `[ ]` **You.** `REVENUECAT_SECRET_API_KEY` in Netlify when the products
  exist. Without it, deleting an account can't remove its RevenueCat record,
  which `/delete-account` promises.
- 135 `[ ]` **Claude.** The payment webhook acknowledges a moved or cancelled
  subscription without looking it up, so a refund or a restore on a second
  account may leave the first on Pro. Fix before `pro_live`.
- 116 `[~]` **You.** Before submitting: `pro_live` to `true`, and
  `REVENUECAT_ALLOW_SANDBOX` removed if it was ever set.
- 117 `[~]` **You.** Apple sign-in key and the five `APPLE_…` variables, then
  the test in `docs/SIGN_IN_WITH_APPLE.md`. Apple requires its sign-in
  tokens to be revoked when an account is deleted.

## 7. Store submission

- 144 `[ ]` **Claude.** **Bring the store drafts up to date.** They still sell
  savings, bills and budgets, which left the public app: the listing,
  keywords and shot list (`docs/STORE_SUBMISSION_PACK.md` §5), the money
  rows in `docs/STORE_PRIVACY_LABELS.md` and the DPIA, two goals and a chat
  in the reviewer seed (`scripts/reviewer-demo/plan.mjs`), and
  `docs/RANKING_SYSTEM.md`, which still describes four categories.
- 10 `[~]` **You.** Enter the privacy labels and Data safety form from
  `docs/STORE_PRIVACY_LABELS.md`, after 144.
- 74 `[~]` **You.** The other store forms. Apple's new age questionnaire
  (13+, 16+, 18+) is now compulsory.†
- 121 `[ ]` **You.** Form decisions: Apple "Social Media" no; alcohol
  "infrequent"; encryption "none"; iPad or iPhone only; Play audience 13+
  or 18+.
- 122 `[~]` **You.** Create the reviewer accounts on the company domain 4 to
  6 weeks before submitting, then run the seeder (`docs/REVIEWER_KIT.md`).
- 73 `[~]` **You, Claude.** Review notes. Mention that WHOOP and Oura connect
  is switched off in the first native build: Apple's October 2026 rules ban
  hidden or dormant features (2.5.19).† If it can't be explained, compile it
  out.
- 162 `[ ]` **Claude, You.** Titles, screenshots and three custom product
  pages (habits, macros, league). Test narrower searches than "habit
  tracker".
- 131 `[~]` **You.** **Launch day:** add friends to the web list, close the web
  app to everyone else, change the policy's opening line. Steps: history,
  item 131. The switch is `open` today.

## 8. Running it safely

- 86 `[~]` **Claude.** Prove the rate limits on a deploy preview: 25 quick
  requests should give twenty passes, then refusals. Command: history, item
  86. Nobody has seen them work.
- 133 `[~]` **You.** Decide on a CAPTCHA for sign-in and sign-up.
  **Recommended: Cloudflare Turnstile**, before launch.
- 77 `[~]` **You.** Point an uptime monitor at `/.netlify/functions/health`,
  and turn on Supabase usage alerts.
- 79 `[~]` **You.** Set `ALERT_NTFY_TOPIC`, press "Send test alert", then file
  a test report and time the ping. Apple expects action within 24 hours.
- 82 `[~]` **You.** Run the first restore drill (`docs/RESTORE_RUNBOOK.md`).
  A backup nobody has restored is a hope.
- 27 `[~]` **You.** Buy point-in-time recovery (about $100 a month) for the
  move in items 25 and 26, and from public launch.
- 78 `[~]` **You.** Try the pause switch once: `VANTAGE_PAUSE=ai`, redeploy,
  check, remove.
- 134 `[ ]` **Claude, You.** Move the health-sync token out of the web
  address, store it hashed, and retire old ones. Needs one SQL file run.
- 151 `[ ]` **Claude.** `npm audit fix` for `ws` (one high, shipped with the
  database client), and an audit step in CI so the next one is noticed.
- 150 `[ ]` **Claude.** Write the rules on `user_data` into `supabase/`. They
  were made in the dashboard. Checked live on 21 December: one rule, own row
  only, for reading and writing.
- 60 `[~]` **Claude.** Move the content security policy from report-only to
  enforced.
- 105 `[~]` **You.** Run the coach's live safety test
  (`npm run coach:redteam:live -- --repeat 3`), commit the results, and
  check the helpline numbers.
- 112 `[~]` **You.** Security → Moderation: press "Re-screen profile
  pictures" until none are left.
- 69 `[ ]` **You.** Move the trading app's tables (`ledger`, `paper`,
  `research`) out of Vantage's database: `docs/TRADING_SCHEMA_MOVE.md`. Still
  there on 21 December. It is the owner's private tool, not the company's,
  so do this before 2b.
- 24b `[ ]` **You.** `CRON_SECRET`, only if you want to run a scheduled job by
  hand.
- 95 `[~]` **You · 1 minute.** Check the weather chip still shows.
- 70 `[~]` **You, Claude.** Revoke the old Last.fm key (it is in git history);
  a personal email remains in `TRADING_APP_CLAUDE.md`.
- 138 `[ ]` **Claude.** Small known gaps, listed in the history.

## 9. WHOOP and Oura

Connecting is off in the first native build, so none of this blocks launch.

- 31 `[ ]` **You.** WHOOP dashboard: the redirect address must match exactly.
  Re-check on domain day.
- 127 `[~]` **You.** Add people to the wearable list, keep one place for
  WHOOP's reviewer, then switch it to invite-only. It is `open` today.
- 128 `[ ]` **You.** Ask WHOOP for more than 10 people. There is now a middle
  step of 100 that can be requested at any time; developers report waits of
  two months.†
- 30 `[ ]` **You.** Register the Oura app, set its two keys, and read the
  terms. Oura bars even prompting an AI with its data, so
  `AI_WEARABLE_DATA_ALLOWED` stays unset.†
- 125 `[~]` **You, Claude.** Oura: find out whether access can be revoked, then
  set `PROVIDERS.oura.revoke`. WHOOP is done.
- 126 `[~]` **You.** Confirm WHOOP's three colours and Oura's wording with
  them.
- 115 `[~]` **You.** Test connecting on a device before switching it on.

## 10. Before real numbers

- 25 `[ ]` **Claude, You.** Move pictures out of the saved state into storage.
  The average account is about 250 kB and the largest 1.5 MB, sent on every
  open. Plan: `docs/STATE_SIZE_PLAN.md`. Needs 82 and 27 first.
- 26 `[ ]` **Claude.** Move the daily logs into tables. The first store build
  should come after this, or carry the update gate.
- 136 `[ ]` **You.** Ratings can still be raised by editing one's own saved
  state: goals with no date count in full. Dropping them lowers real
  people's ratings, so it is a decision. The lasting fix is 26.
- 89 `[ ]` **You.** Netlify is shared with two other sites and each production
  deploy costs credits. Batch the releases.

## 11. Marketing

Five hours a week and £500 before any income. Evidence, budgets and stop
points: [Vantage market research](https://claude.ai/artifact/42Sop7iHtUx9UCZBEEY4FE).

**What to expect:** 100 paying people needs roughly 3,500 to 10,000
downloads, so 6 to 12 months.

**What to say:** food and habits first, with friends. Free and unlimited
barcode and food search, no ads, price shown up front. **Never say** "first"
or "only", that the rating is measured rather than ticked, or anything about
losing weight to an audience that may be under 18.

- 159 `[ ]` **Claude, You.** Invite-list sign-up with a proper opt-in. Decide
  the old `waitlist` table: delete it (`supabase/waitlist_retire_2026_10.sql`)
  unless its consent can be shown.
- 166 `[ ]` **You.** One short video a week from now, to find a format before
  launch.
- 163 `[ ]` **You.** Apply for Apple featuring 8 to 12 weeks before launch;
  open Apple pre-orders and Google pre-registration 4 to 6 weeks before.
  Google's ends for good if the app isn't out within 90 days.†
- 164 `[ ]` **You.** The first 90 days: £120 Apple Ads test, £180 on small
  adult creators, £200 held for whatever works. Label every paid post "Ad".

---

## Closed

Done, or folded into the item shown. Detail in `docs/STARTUP_HISTORY.md`.

| Numbers | What |
|---|---|
| 9, 61, 65, 66, 83, 84, 99, 100, 101, 107 | Policy and terms pages, deletion wording, paywall links, wearable and AI consent, profile privacy, consent record, policy matched to the code, waitlist form and mood entries removed |
| 11, 40, 41, 42, 43, 62, 102, 104, 118, 119, 120, 129 | Bundle id, native API address, purchases bundled, native sign-in, Android 16 settings, owner screens compiled out, Android permissions, safe lock-screen text, message and name filters, store copy, invite links. Written and tested in the build; the phone test is item 16 |
| 18, 19, 20, 21, 22, 23, 97, 98 | Paywall bypass, spending gates, account deletion, security headers, dependency fixes to October, server-side ratings writes, scan limits, consent checked on the server |
| 24, 49 | Health-sync hardening. What is left is 134 |
| 28, 29, 32 to 39 | Supabase addresses, Oura table, September database fixes, leaked-password protection |
| 44, 46, 47, 48, 50 to 59 | Ranking and webhook rules, leagues, scheduler, whole-state writes, address checks, group handover, error text, anti-wipe guard, escaping, sign-out clearing, caching, error boundaries, photos. What is left is 135, 136 |
| 63, 68, 110, 111 | Moderation queue, reports, blocks, suspension, teen defaults for new accounts. What is left is 112, 114 |
| 67 | Export and deletion gaps. What is left is in 16 and 125 |
| 81, 87, 88, 90 to 93, 96 | Pull request checklist, push timing, database size, trending removed, leaderboard cache, presence, wearable sync pool, retention |
| 124, 132, 137 | Wearable data out of shared ratings, December SQL, scheduled functions not callable |

---

## Standing rules

- **Lifetime is a grant, never a purchase.** The paywall filters it out
  (`UNSELLABLE`). Grants run through `supabase/lifetime_grants.sql`.
- **SQL is run by the owner.** It goes in `supabase/*.sql`; tools can't
  apply it.
- **Merging to `master` is a deploy.** Netlify publishes it, and each one
  costs 15 credits.
- **Every table with a user's data** declares
  `references auth.users(id) on delete cascade`, or it outlives the account.
- **Never re-run `profiles_column_lockdown.sql`.** Its grants predate the
  leaderboard lockdown and would re-open it.
- **Name the address in code.** `signUp` and `resetPasswordForEmail` pass
  `window.location.origin`, and Supabase honours only addresses on its
  list. Leaving either out sends people to a dead page (item 28).
- **A wearable's redirect address is a constant** (`netlify/lib/redirectUri.js`),
  never built from the request, and its `state` is never predictable
  (`netlify/lib/oauthState.js`). The reasons are in the history under
  "Wearables".
- **Disconnecting a wearable deletes its tokens**, because the privacy
  policy says so.

## Running costs

Read from the billing pages on 5 October 2026 and not re-checked since, at
about £0.75 to the dollar.

| Service | Monthly | Note |
|---|---|---|
| Supabase, Pro with Small compute | about £23 | |
| Netlify, Pro | about £15 | shared with two other sites |
| Anthropic | not known | check the console, and set the limit (45) |
| **Today** | **about £38** | |
| Apple, spread over a year | about £7 | from item 5 |
| ICO, spread over a year | about £4 | from item 7 |
| Company, done yourself | about £10 | confirmation statement, public address, filing software |
| Company, run sensibly | about £75 | adds a year-end accountant and insurance, instead of the row above |
| Domain and mailbox | not priced yet | with item 130 |
| Point-in-time recovery | about £75 | from launch (27) |

One-off: company £100, Google £19, trade mark £205 or more, solicitor not
quoted.
