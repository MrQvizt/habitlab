# Habit Lab

An evidence-based, adaptive habit coach for adults with overweight or obesity who want to lose weight and keep it off.
It builds a **meal plan**, a **workout plan** and a small set of **habits**, and adjusts all three from a weekly check-in.

- **No account needed, no tracking.** Plain HTML, CSS and JavaScript modules. Your data stays on the device
  (`localStorage`, mirrored to native storage in the Android app), with export/import for backups. Works offline
  and installs as a PWA. The app only talks to a server for the things you switch on: saving your progress to
  an account, a link friends can join you through, and what you choose to show a supporter.
- **Two ways in.** The welcome screen ends in a choice: **Get started** builds a plan of your own;
  **Support someone** makes a supporter's account for cheering on a friend or family member
  ([Supporters](#supporters-two-kinds-of-account)).
- **Built from the research.** [`RESEARCH.md`](RESEARCH.md) is the evidence brief (102 cited sources). It ends with
  26 design rules, and the code implements them. The in-app **Learn** section explains each one in plain language.

## Run it

```bash
git clone https://github.com/MrQvizt/habitlab.git && cd habitlab
python3 -m http.server 8000     # any static server works
# open http://localhost:8000
```

ES modules need to be served over HTTP, so opening `index.html` from the file system won't work. To deploy, copy the
folder to any static host (GitHub Pages, Netlify, Cloudflare Pages). There are no dependencies.

**Single-file version:** `node tools/build.mjs` bundles everything into `dist/habit-lab.html`. That one file opens
straight from disk (double-click it), with no server needed. The bundler is a ~100-line script with no dependencies.

Click **Explore with demo data** on the welcome screen to see ten weeks of sample history, including a plateau.

## Android app

Install `habit-lab.apk` from the [latest release](https://github.com/MrQvizt/habitlab/releases/tag/latest). GitHub Actions builds it on every push to `main`.

1. Open the link on your phone and download the APK.
2. Open the file and allow installs from your browser when Android asks.
3. In the app, go to **Settings → Reminders & encouragement** and turn reminders on.

### Updates arrive by themselves

Once the app has the updater in it (the first APK built after 2 Dec 2026), you don't install files any more.
The app is an Android part — alarms, notifications, the updater — around screens that are one web file, and it
keeps itself up to date from the project's own `latest` release:

- **The screens** update with nothing to tap. When the app opens (at most every six hours) it reads `update.txt`
  from the release; if the screens there are newer, it downloads `habit-lab-web.html`, checks it against the
  SHA-256 in `update.txt`, and uses it from the next start. You get a message with **Update now**, and after
  half an hour in the background the app switches by itself. Almost every change is of this kind.
- **The Android part** can only change with an APK. When the release has a newer one, Today shows *An app update
  is ready*: one tap downloads it, checks it the same way and opens Android's installer, which asks you to confirm.
  The first time, Android also asks you to allow Habit Lab to install its updates.
- **If a new version doesn't start**, the app notices within twenty seconds (or at the next start), goes back to
  the screens inside the APK, and never takes that build again.
- **Settings → App updates** shows what is running, checks on request, and has the switch to turn automatic
  updates off.

What is trusted: only files from that one release, fetched over HTTPS from GitHub's own hosts, whose checksum and
size match `update.txt` from the same place. The release is written by the build on `main`. There is no separate
signature — see Known risks in `RELEASE.md`. The website needs none of this: it is always the newest.

How it is built: `android/app/src/main/java/com/mrqvizt/habitlab/update/` (the rules in `UpdateState`, tested on
the JVM), `js/update.js` (the screens' side) and `tools/update-manifest.mjs` (writes `update.txt` in the build).
`android/native.json` holds the *level* of the Android part: a unit test fails when native code changes without
the level being raised (`node tools/native-level.mjs --bump`), because that is how phones learn they need the APK.

### Updating by hand, without losing progress

Download the new `habit-lab.apk` and open it. Android shows **Update** rather than Install, and all your data stays.
Several things guarantee this:

- **Same signing key:** every build is signed with `android/app/debug-shared.keystore`. Android only accepts an update signed with the key of the installed version.
- **Rising version code:** each build's version code is the number of minutes from 1 Jan 2025 to its commit, so a newer build always counts as an upgrade.
- **Fixed app address:** the app's internal address is pinned (`https://localhost`, in `capacitor.config.json`). Saved data is tied to that address.
- **Native backup copy:** every save is also copied to Android's native app storage. If the web storage is ever empty or older, the app restores from that copy at startup. The native storage is also included in Android's automatic backup.
- **Old data upgrades:** older saved data is migrated to the current format when the app loads.
- **Manual backup:** **Settings → Your data → Export backup** saves a file you can import on any device.

Never uninstall to update: uninstalling erases the app's data. If an update is ever refused, export a backup first.

To build it yourself, you need Node 22, JDK 21 and the Android SDK (platform 35):

```bash
npm ci
echo "sdk.dir=$ANDROID_HOME" > android/local.properties
npm run android:apk            # → android/app/build/outputs/apk/debug/app-debug.apk
```

The Android app is the same web app wrapped with [Capacitor](https://capacitorjs.com/). Reminders use native scheduled
notifications, so they arrive even when the app is closed. The shared debug key is `android/app/debug-shared.keystore`.
It is fine for sideloading, but publishing to the Play Store would need a private release key.

## iPhone app

The iPhone app is the same screens in Capacitor's iOS shell (`ios/`), installed through **TestFlight**, not the
App Store. Reminders are real notifications that arrive with the app closed. Not in it (yet): the alarm clock
and the self-updater, which are Android-only — on iPhone a new version arrives through TestFlight instead.
iOS keeps at most 64 scheduled notifications per app, so the app schedules the 60 soonest and tops them up each
time it opens.

GitHub Actions (`.github/workflows/ios.yml`) builds it on every push. A build of `main` is signed and uploaded to
App Store Connect, and shows up in TestFlight after Apple has processed it. Pull requests are only compiled.

### One-time setup (needs the paid Apple Developer Program)

1. **App ID:** developer.apple.com → Certificates, Identifiers & Profiles → Identifiers → **+** → App IDs → App:
   description `Habit Lab`, Bundle ID **Explicit** `com.mrqvizt.habitlab`. No capabilities needed.
2. **The app in App Store Connect:** appstoreconnect.apple.com → Apps → **+** → New App: iOS, name `Habit Lab`
   (any free name), the bundle ID above, SKU `habitlab`. It is never submitted to the App Store.
3. **API key:** App Store Connect → Users and Access → Integrations → App Store Connect API → Team Keys → **+**,
   access **Admin**. Download the `.p8` (only possible once); note the Key ID and the Issuer ID.
4. **Team ID:** developer.apple.com → Account → Membership details.
5. **GitHub secrets** (repo → Settings → Secrets and variables → Actions): `ASC_KEY_ID`, `ASC_ISSUER_ID`,
   `ASC_KEY_P8` (the whole text of the `.p8`), `APPLE_TEAM_ID`.
6. Run the workflow on `main` (Actions → Build iPhone app → Run workflow), or merge anything.

### Installing on your iPhone

1. App Store Connect → Habit Lab → **TestFlight** → Internal Testing → **+** to make a group, and add yourself
   (your Apple account must be a user of the team, which the account holder is).
2. Install **TestFlight** from the App Store on the iPhone, open the invite email (or the TestFlight app), and
   tap **Install**. Later builds appear there as updates; your data stays.
3. Open Habit Lab → **Settings → Reminders & encouragement** and allow notifications.

A TestFlight build works for 90 days; every build of `main` starts a new 90 days. Internal testing (up to 100
people on the team) needs no review from Apple.

## Design

The app works like a native app:
- **Bottom sheets** hold details and actions. Close them by swiping down, tapping the background, pressing Escape or using the Android back button.
- **Undo snackbars** replace "are you sure?" dialogs for anything reversible.
- **Today** starts with a single "Next up" action.
- **Buttons are easy to reach:** touch targets are at least 44 px, and primary actions sit in sticky bars at the bottom of the screen.
- **Navigation**: Today · Plan · (+) · Progress · You. Plan holds the schedule, food and movement behind one
  switcher; (+) opens one Log sheet for everything; alarms and the inbox sit in the top bar. Page transitions
  respect reduced-motion settings.
- **One sheet per planned session**, wherever you tap it: preview, start, move to another day, set a time.
- **Plan tomorrow** is a four-step evening ritual (how today went, tomorrow at a glance, what's different,
  an if-then plan), shown back on Today the next day.
- **Visual style**: Inter, borderless soft cards, big tabular numbers, one icon set, light haptics on picks.

Light and dark themes are designed separately. Text and icons meet WCAG AA contrast. `node tests/screens.cjs` takes a
screenshot tour for design review.

## Rewards and reminders

- **Rewards:** you earn XP for logging meals, doing habits, moving, weighing in and doing the weekly check-in.
  - A logged meal earns the same XP whatever you ate.
  - Nothing rewards eating less or a lower weight.
  - There are daily quests, with a "perfect day" bonus for completing them all.
  - Levels and 36 badges mark progress.
  - The streak counts days you log anything, and missing a single day doesn't break it.
  - Habits have small-win levels, for example: swapped one sugary drink → swapped about half → no sugary drinks today. Every level earns XP and keeps the streak.
  - Occasional lucky bonuses add variety.
  - Celebrations (confetti, chimes, a short vibration) respect your device's reduced-motion setting. Sound and vibration can be turned off.
- **Reminders:** specific nudges such as "Lunch: Greek salad with chicken" or "Strength session A".
  - The schedule: morning weigh-in, meal logging, movement, each habit at its time of day, an afternoon encouragement, an evening streak saver and a weekly check-in.
  - Each reminder is skipped once you've done the thing, and all times are configurable.
- **Alarms that lead somewhere:** a meal alarm says what time it is ("Time for lunch — how do you feel about lunch
  right now?") and its button is **Log it**, which opens that meal's log. The wind-down alarm's button is
  **Plan tomorrow**. Either can still be snoozed or switched off with "Not now".
  - A meal you have already logged (eaten, something else, or skipped) doesn't ring that day: its alarm is
    left out, a snooze of it is dropped, and a chime or "log it" reminder still on show is cleared.

## Plan tomorrow

A couple of minutes in the evening, one step at a time (`js/views/plan.js`, `js/engine/prep.js`):

1. **Today:** how did today go?
   - Five faces.
   - A habit you haven't ticked is asked about: did it happen, a smaller version, or not today. "Not today" can
     say what got in the way (forgot, no time, too tired …) and gets one practical sentence for tomorrow.
   - Three questions to end the day, one each for happiness, keeping going and hope. Each is optional and
     saved as you go. The wording turns from day to day: the three the app began with (what went well, what
     you're proud of, what you're looking forward to) and five adapted from exercises taught in Yale's
     "The Science of Well-Being" (gratitude, savouring, kindness and connection, a strength you used, and
     tomorrow's wish and obstacle).
2. **Habits:** are these the ones for tomorrow? Add one, swap one in, or take one off.
3. **Meals:** the menu and the times, which can be changed for tomorrow only (Today, the calendar, the meal alarms
   and the reminders all follow). For each meal: at home, meal-prepped, lunchbox or eating out.
   - Lunchbox: "pack your lunchbox" and "put your bag next to the fridge".
   - Eating out: you write what you want to be mindful of, and it is waiting at that meal the next day.
4. **Move:** when and where. A rest day is simply a rest day. Anything else comes with what to get ready
   ("lay out your workout clothes", "pack your bag for squash").
5. **What if:** anything different tomorrow (a late day, a party, travel, stress, short on sleep)? An if-then plan
   for each, from suggestions or in your own words. They show on Today the next day, to tick off when used.
6. **Alarm:** when you'll wake up tomorrow. Only that morning changes; regular alarms stay as they are.

**Diary** (You → Diary, or ＋ → Diary): your journey in your own words, day by day. It keeps your answers to
the three evening questions next to anything you write yourself, and a day can be shared as text.

Everything to get ready is a reminder you tick off, collected under **Before bed** on the summary, with tomorrow
at a glance. Planning earns XP once per evening. The next morning Today lists what must leave the house with you.

## Supporters: two kinds of account

Changing habits is easier with someone in your corner. So there are two kinds of account
(`js/account.js`, `js/support.js`, `js/views/support.js`, `js/views/supporters.js`):

- **Your own plan** — everything above. An account is optional and only saves your progress online.
- **A supporter's account** — no plan to fill in. A first name, an email and a password, then the app opens on
  **the people you support**:
  - *How it's going:* the parts that person has chosen to show you.
  - *Join them:* the walks and activities they opened to friends, one tap to join under your name, add it to
    your own calendar, or say you can't make it after all. Your joins follow your account to any phone.
  - *Send a cheer:* it lands in their inbox. The screen suggests cheering the effort, not the scale.
    Your cheers are listed underneath, each with the person's reaction once they've given one.

**Reactions.** In the person's inbox every cheer has a row of six under it — 👍 ❤️ 🚀 ⭐ 💪 🙏. One tap
answers the cheer: a sign, not a reply. Another one replaces it, the same one again takes it back. The
supporter who sent the cheer (and nobody else) sees it next to their message, and is told once. Only the
reaction's name is stored, checked against a fixed list. Cheers from before supporter accounts, or from
someone who no longer supports you, have no row: a reaction there would reach nobody.

**How to support.** The first thing on a supporter's page is a big button, *How to support*: a guide to the
mental side as much as the practical one — start by asking, what to say and what to leave unsaid (nine
"don't say … try instead" pairs with why each one hurts), messages to send, helping the mindset shift, what
to do and not to do, when it stalls, and when to get more help — with its sources at the end. A message in
the guide goes into the person's cheer box with one tap (*Send to Alex*), to send as it is or change first.
Anyone can read it at `#/how-to-support`, account or not; the invitation page links to it, and the person
with the plan finds it under You → Supporters. The text is in `js/data/supportguide.js`; what each source
was checked to say is in `RESEARCH.md`.

**How two people connect.** The person with the plan has a link (You → Supporters, the same link as their shared
calendar). A supporter pastes it into their app, or opens it and taps *Create a supporter account* — the link
is then followed as soon as the account exists, even if the confirmation email opens in another browser.
**The link has a preview.** It is `…/j/<id>`: pasted into WhatsApp, Messenger, iMessage or Slack it shows
"*Adam has asked for your support*", a line about what that means and a picture (`api/invite.js`, a small
server function — chat apps read only a page's tags and never the part of an address after `#`). Opened, it
goes straight on to the invitation. Links from before (`…/#/join/<id>`) keep working, without the name in
their preview.

The link itself is an invitation: it says who asked for support and what there is to join, and leads to
*Create a supporter account*. Joining and cheering need that account, so the person always knows who is in their
corner (a first name alone used to be enough; it no longer is).

**The person chooses what supporters see** (You → Supporters): a **default**, then each person's own switches.
- *The default — what a new supporter starts with:* everyone who joins through the link gets exactly this, and
  sees it at once. Until it is chosen, a new supporter sees only the activities marked *Open to friends*.
- *One person:* tap a name and switch things off (or on) for them alone. *Set to my default* gives them what a
  newcomer would get now.
- Changing the default later is for people who join after that; nobody already there changes.

Four things can be switched on:

| Switch | What the supporter sees |
| --- | --- |
| Streak and level | Day streak, level, days since the start |
| Habits | The habits being built and the last seven days of each (done, a smaller version, not done). Each habit has its own *Share with supporters* switch (Habits → the habit), so one can be kept private |
| Movement | This week's active minutes and strength sessions against the plan |
| Health rings | This week's seven body rings (heart, muscles, brain, knees, gut, blood sugar, kidneys) as percentages — how full, not the amounts behind them, and without the boost a ring gets from weight lost |
| Weight change | The trend's change since the start — never the weight itself. Not offered while "Weight check" is off |

Never shared: what you eat, calories, your weight, your diary, your health answers, or a habit you switched off.

How it's kept private:
- The phone publishes a short summary holding **only the parts someone may see** — a supporter, or, through
  the default, whoever joins next (that is what lets a new supporter see it at once). With no default and no
  supporters, nothing is published. The server drops anything else it is sent.
- Each supporter is given only their own parts. Switching something off, removing a supporter, or a supporter
  leaving removes it from what is stored, not just from what is shown.
- A supporter is removed with one tap; their joins go with them. If they follow the link again they start
  with the default, like anyone new.
- Sample (demo) data is never shown to supporters.

Someone with a plan of their own can support a friend too (You → Support someone), and a supporter can start a
plan later and keeps supporting the same people.

Server side: `supabase/supporters.sql` — locked tables, one function per action. The person's functions need
their calendar's secret key; a supporter's need a login.

## What it does

| Area | How it adapts |
| --- | --- |
| **Calories** | Mifflin–St Jeor × activity factor (1.4–1.85), minus a 350, 500 (default) or 750 kcal deficit. The deficit is capped at ≤1% of body weight and ≤1 kg per week, with floors of 1,200 kcal (women) and 1,500 kcal (men). Targets are recalculated for every 2 kg change in trend weight. |
| **Learned energy needs** | With ≥14 days of data and ≥80% of days fully logged, the app estimates `TDEE_obs = mean intake − Δtrend × 7700 / days`. It moves 30% toward that estimate each week, capped at ±150 kcal. |
| **Weigh-ins** | You choose how often (About you → Weight check): daily, weekly (on your check-in day) or monthly (the first check-in day of the month). Today, the quests and the morning reminder ask for a weigh-in only on those days. The trend's smoothing follows the days between weigh-ins (10% a day), so it reads the same daily and doesn't lag for months otherwise. With too few weigh-ins in 3 weeks, the pace and the plateau check use the last 6 weeks (weekly) or 13 weeks (monthly) instead. |
| **Protein / fibre** | 1.4 g/kg (minimum 1.2) of body weight capped at BMI 30; at least 25 g fibre. |
| **Meal plan** | 78 recipes. Nutrition is computed from per-ingredient data, and portions are scaled so each day lands within 5% of target. The plan respects diet (omnivore, pescatarian, vegetarian, vegan), 8 allergens, disliked foods, cooking time, budget and variety. It also offers leftovers, swaps, favourites, a recipe browser and an aisle-grouped shopping list. |
| **Logging other food** | Search about 4,000 foods (yours first), then set how much: a count in halves (½, 1, 1½ …) of a household unit — 1 fruit, 1 slice, a plate — and next to it the weight in grams (millilitres for drinks), which can be typed over. The two move together: 1½ kiwis shows 105 g; typing 90 g shows "≈ 1.3". Every food has a weight: the tables' own, or a typical one for everyday dishes (marked "≈"). Fibre add-ins — psyllium husk (also found as "fiberhusk" or "Metamucil"), chia, ground flaxseed, oat and wheat bran — are in the list, and their fibre counts toward the day. **Eating out** builds a meal from its parts: salad bowl, poke bowl, sushi, a plate of fish or meat with sides, soup and bread, wok, kebab / falafel / meze, breakfast, and the counter meals (burrito, sub, burger, pizza). Nothing is marked good or bad; each kind has lighter and heavier parts. |
| **Workouts** | Seven progression chains, from a chair sit-to-stand up to goblet squats. They are filtered by equipment (none, bands, dumbbells, gym) and by painful joints (knees, back, shoulders, wrists). Double progression is driven by per-exercise feedback ("too easy", "just right", "too hard", "it hurt"). Strength sessions fall on non-consecutive days. Cardio rises by about 10% a week (10–20 min) toward 150 and then 200–250 min a week. The step goal rises by 500 once it is met on 5 of 7 days, capped at 10,000 (8,000 at 60+). |
| **Habits** | 25 habits, each an "After I [cue], I will [habit]" plan with a tiny fallback version. Up to 3 are active at a time, shown against a 66-day horizon. Each habit has a time of day you can set (Habits → the habit → Time of day), or "Any time": Today and the Day view of your schedule show it at that time, and it gets a reminder then. Until you set one, the time is read from the cue. Streaks are forgiving ("never miss twice"). Each habit has a 4-item automaticity check, and the app suggests the next habit based on your stated struggles. |
| **Weekly check-in** | Asks about adherence, hunger, energy, stress, sleep, alcohol and barriers. Responses: <br>• Too fast (>1%/week over 21 days): +150 kcal. <br>• Plateau (<0.25%/week with good adherence): choose −150 kcal, +30 activity minutes, more structure, or a 4-week maintenance phase. <br>• Low adherence: make the plan easier, never cut calories. <br>• Week 8 with under 2% lost: offer extra support. <br>• Goal reached: switch to maintenance with a ±2 kg band and a reset plan. <br>• Barriers: a problem-solving plan for each one picked. |
| **Safety** | Pregnancy, under-18s, BMI <18.5 and eating-disorder warning signs switch the app to **habits-only mode**, with no calorie numbers and no weighing. Under About you, three switches choose what you track: habit tracking, weight check and count calories. Warnings cover diabetes medication, heart and kidney disease, and GLP-1 medicines. Eating-disorder questions are asked again every 4 weeks. Stop signs are shown alongside workouts. |

## Code layout

```
js/engine/   pure logic (no DOM): calc, trend, meals, workouts, habits, adjust, safety, game (XP),
             journey, body (Body Wrap rings and levels), alarms, reminders, schedule, prep (the evening plan),
             support (the summary a supporter may see)
js/data/     foods, recipes, exercises, habits, hobbies (836, 2024 Compendium), learn cards,
             affirmations, melodies
js/views/    one module per screen; render() returns HTML, actions handle events
js/store.js  state, persistence, sanitising and derived values (targets, plans, schedules)
js/account.js, sync.js, share.js, support.js   your account, merging two copies of your data, your shared
             link and supporters, and (for a supporter) the people you support
api/         invite.js: the page behind a shared link (/j/<id>) — its preview in chat apps, then on to the app
supabase/    the server side: locked tables and the functions the app may call
android/     Capacitor shell + native alarm clock (app/src/main/java/.../alarm)
ios/         Capacitor shell for iPhone (TestFlight); tools/ios-assets.py draws its icon
tests/       unit tests (*.test.mjs), browser suites (*.cjs) and database checks (*.sql)
tools/       build.mjs (bundler + security headers), serve.mjs, browser-tests.mjs, heavy-state.mjs
```

## Tests

```bash
npm test                      # 126 unit tests: engines, store, fuzzing, performance budgets, build/CSP check
npm run build && npm run test:browser   # 19 browser suites against the production build + headers
cd android && ./gradlew testDebugUnitTest   # native alarm scheduling (incl. daylight saving)
tools/sql-tests.sh --browser  # supporters: the SQL in a scratch Postgres, then the app against it (PGHOST/PGUSER…)
```

Browser suites need Playwright and axe-core: `npm install --no-save playwright@1.63.0 axe-core@4.10.2 && npx playwright install chromium`.

| Suite | What it proves |
| --- | --- |
| `e2e`, `demo`, `journey` | Onboarding → every screen → logging → check-in; demo plateau flow; new-user journey |
| `wrap`, `flow` | Body Wrap story, body-part sheets and levels; every screen within two taps; week start |
| `xss` | Script payloads in all 16 user/import-controlled fields never execute |
| `web` | Production security headers, CSP blocks injected script, installable, works offline, storage-full warning |
| `a11y` | axe-core WCAG 2.2 AA on 23 screens + a sheet, light and dark: 0 violations |
| `robust` | 22 screens × new and long-term user × 320–1440 px: no errors, NaN or sideways scrolling |
| `native`, `alarms` | The Android notification and alarm bridges, with mocked native plugins |
| `update` | App updates, the screens' side, with a stand-in for the Android part: the build confirms itself, looks at the release, says when new screens are waiting and switches to them (also by itself after half an hour away); the APK update with Android's permission, the download and a failed checksum; Settings → App updates and its switch; nothing of it on the website or in an older app |
| `calendar`, `account`, `session` | Calendar views and plan sheet; account sync; workout timers and drafts |
| `food` | Amounts in halves and in grams (a count and a weight that follow each other), psyllium husk and its fibre, eating out built from its parts (plate, bowls, sushi … as well as counter meals), your own foods, saved meals, swap chooser, moved meal times |
| `textfit` | Every screen and sheet with Android's font size at 130% (360 px) and at 320 px: no cut-off, spilling or overlapping text |
| `plan` | Plan tomorrow step by step: how today went, habits, meals (lunchbox, eating out, times), movement, if-then plans, the alarm, tonight's checklist; where "Log it" and "Plan tomorrow" lead |
| `support` | The two kinds of account: sign up as a supporter, follow a link, see only what was switched on, join, leave, cheer; a reaction to a cheer (given, changed, taken back, not saved when the service is down) and the supporter seeing it; the "How to support" button and guide, and a message from it sent as a cheer; a default for everyone and an adjustment for one person; health rings; a habit kept private; a supporter removed, a new phone, the link page as an invitation that needs an account, and the confirmation email. `tests/supporters.sql` proves the same rules in the database, and `tools/sql-tests.sh --browser` runs this walkthrough against that real SQL |

CI (`.github/workflows/android.yml`) runs all of it on every push and pull request.
Release, deployment and rollback: see [`RELEASE.md`](RELEASE.md).

## Data and fonts

- Food values: most foods come from the USDA National Nutrient Database for Standard Reference, Release 28
  (US Department of Agriculture, Agricultural Research Service; public domain), imported by
  `tools/usda-import.py` into `js/data/usda.js`. Everyday dishes, sides and build-it parts are typical
  portions from food composition tables and published restaurant nutrition; their weights (what a plate,
  a bowl or one fruit weighs) are typical too, which is why the app shows them with "≈".
- Font: Inter, SIL Open Font License 1.1 (`fonts/Inter-OFL.txt`).

## Disclaimer

Habit Lab provides general information based on published guidelines. It is not medical advice and does not
replace care from a doctor or registered dietitian. Nutrition values are approximate.
