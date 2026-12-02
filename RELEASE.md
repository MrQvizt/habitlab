# Release, deployment and rollback

Habit Lab ships as two artefacts built from the same code:

| Artefact | Built by | Delivered via |
| --- | --- | --- |
| **Web app** (`www/`: one HTML file + manifest + service worker; `api/invite.js`: the page behind a shared link) | `npm run build` | Vercel (preview per push; production from `main`) |
| **Android app** (`habit-lab.apk`, Capacitor) | `npm run android:apk` | GitHub Actions artefact; "latest" GitHub release from `main` |

Everything you log lives on your own device. The exceptions are opt-in and stored in the Supabase project
`habitlab` (eu-north-1):
- **Calendar sharing:** the activities you mark "Open to friends" (what, when, where) and the names of the
  supporters who join. Schema and functions: `supabase/shared_calendars.sql`.
- **Your account:** a private copy of your data, readable only by you (`supabase/account_data.sql`).
- **Supporters:** who follows your link with a supporter's account, what you let each of them see, and a short
  summary of exactly those parts (`supabase/supporters.sql`).

Database changes are migrations applied to that project (shared_calendars, cheers, account_data_sync,
shared_event_length, supporters, supporter_defaults, supporter_rings, accounts_only, supporter_default_start,
cheer_reactions). Each must leave the functions older app versions call unchanged, because
installed apps keep calling them: add functions rather than change their arguments. The one deliberate
exception is `accounts_only`, which closes joining and cheering with just a first name (`hl_join`, `hl_cheer`);
it is applied only after the app that asks for a supporter account is live.

## Quality gates (all must pass)

```bash
npm ci
npm test                                   # 126 unit tests (engines, store, fuzzing, performance budgets, CSP hash)
npm install --no-save playwright@1.63.0 axe-core@4.10.2 && npx playwright install chromium
npm run build && npm run test:browser      # 19 browser suites against the production build and headers
cd android && ./gradlew testDebugUnitTest  # native alarm scheduling
tools/sql-tests.sh --browser               # supporters: SQL access rules in a scratch Postgres, then the app against it
```

CI runs the same gates on every push and pull request (`.github/workflows/android.yml`: jobs `browser-tests`, `database-tests` and `build`).

`tests/build.test.mjs` fails if `vercel.json` is stale. The Content-Security-Policy contains the hash of the app's inline
script; a stale hash would make browsers block the app. **After any code change, run `npm run build` and commit
`vercel.json` and `dist/`.**

## Deploying

### Web
1. Push to a branch → Vercel builds a **preview** (`habitlab-git-<branch>-bpluz.vercel.app`). Check it.
2. Merge the pull request into `main` → Vercel deploys **production**. Merging is the release decision.
3. Verify: open the site, check the browser console is clean, and confirm the response headers include
   `Content-Security-Policy` (`curl -sI <url> | grep -i content-security`).

### Android
1. Merge into `main` → CI builds and publishes `habit-lab.apk` to the `latest` GitHub release, together with the
   screens on their own (`habit-lab-web.html`) and `update.txt` (the build number, the level of the Android part,
   and the SHA-256 and size of both files).
   - No build started after the merge (no checks on the commit on `main`)? GitHub can lose the push event in an
     outage (2 Dec 2026). Start it by hand: Actions → *Test & build Android APK* → *Run workflow* on `main`. A manual
     build of `main` publishes like a merge does; one on any other branch does not.
2. **Installed apps update themselves from that release** (see README, "Updates arrive by themselves"): the screens
   with nothing to tap, the Android part through a card and Android's installer. So a merge to `main` reaches phones
   within hours — there is no separate step, and no way to hold a merged change back from them.
   - Changed anything under `android/` (or `capacitor.config.json`, or a Capacitor version)? Run
     `node tools/native-level.mjs --bump` in the same change; the unit tests fail until you do. Phones on the old
     level then get the card *An app update is ready*.
   - If the new screens call something new in the Android part, use `--needs` instead: phones below that level stop
     receiving screens until they have installed the APK. Prefer `plugin?.method?.()` in the screens so this is rare.
3. Installing by hand still works: open the APK on the phone. Updates install over the previous version and keep all data, because:
   every build is signed with the same key (`android/app/debug-shared.keystore`), and `versionCode` is the number of
   minutes from 2025-01-01 to the commit (always increasing, also across squash merges).
4. Verify on a device: **Settings → Alarms & wake-up → Test in 5 s**, lock the phone, and check the wake screen
   appears and the melody plays; then check a chime alarm, and that alarms survive a reboot.

**Play Store:** not ready as-is. It needs a private release key (never commit it), `assembleRelease`, a privacy policy
and the Play declarations for `USE_EXACT_ALARM` and `USE_FULL_SCREEN_INTENT` (allowed for alarm-clock apps).

## Rolling back

### Web
- **Fastest:** in Vercel → Deployments, choose the last good production deployment → **Promote to Production**
  (instant, no rebuild).
- **In git:** `git revert <bad commit>` on `main` and push; Vercel redeploys.
- Users' data is unaffected (it's on their devices). The service worker is network-first, so the rolled-back
  version loads on the next online visit.

### Android
Android does not install an **older** `versionCode` over a newer one, the app's updater does not take older screens
either, and uninstalling erases the app's data. So:
- **Roll forward instead:** `git revert <bad commit>` and push to `main`. The revert is a new commit, so the new APK
  has a higher `versionCode` and installs over the bad one, keeping data.
- If someone must uninstall: first **Settings → Your data → Export**, then reinstall and import.

## Monitoring

Habit Lab collects **no telemetry and no crash reports** by design: health data never leaves the device (only
the shared-calendar data above does, when you create a link). Signals:
- CI status on every push (all test layers).
- Vercel deployment status and build logs.
- Users can export their data (Settings → Your data) to share when reporting a problem.

If remote crash reporting is ever wanted, it must be opt-in, strip all health data, and the CSP `connect-src` must be
widened to that one endpoint.

## Production readiness

| Requirement | Evidence | Status |
| --- | --- | --- |
| Core functionality works | 11 browser suites cover every screen and journey; 56 unit tests | ✅ |
| Critical journeys tested | Onboarding, logging, check-in, journey, Body Wrap, alarms, week start | ✅ |
| No known critical security issues | `xss` suite (16 fields), strict CSP verified in `web`, fuzzed import, private alarm receiver | ✅ |
| Build succeeds | `npm run build`, `assembleDebug`, CI | ✅ |
| Accessibility evaluated | axe-core WCAG 2.2 AA: 0 violations on 48 screen checks | ✅ |
| Devices and sizes | 320–1440 px, light and dark, new and long-term users (`robust`) | ✅ |
| Performance | Two-year dataset, 4× CPU throttle: meal tap 188 ms, habit tap 126 ms (`perf.test.mjs` budgets) | ✅ |
| Error handling and recovery | Storage-full banner, import validation, fuzzed corrupt data, offline mode | ✅ |
| Data integrity | Sanitiser on every load and import; history kept across plan rebuilds and week-start changes | ✅ |
| Native alarm on real devices | Verified by the owner on one phone: rings through silent mode; wake screen opens from the notification. Full-screen takeover while unlocked needs “Display over other apps” (added, not yet re-verified) | ⚠️ |
| Play Store release | Needs release key, privacy policy and declarations (above) | ❌ not started |

**Verdict:** the web app and the sideloaded Android app are ready for use. Before a wider Android rollout, verify the
alarm on at least one physical device per major Android version (12, 13, 14, 15) and on a Samsung (aggressive
battery management).

## Known risks and limitations

- **Native alarm not device-tested.** Scheduling maths is unit-tested (incl. daylight saving) and the JS bridge is
  tested with a mock, but ringing over the lock screen, full-screen intents and boot rescheduling were not run on
  real hardware. On Android 14+, "full-screen alarms" may need allowing in system settings (the app detects this and
  shows a button).
- **Unlocked phone:** Android shows a ringing alarm as a notification while the phone is in use; the wake screen
  only takes over directly if the user allows “Display over other apps” (prompted in Settings → Alarms). Locked
  phones use the full-screen intent.
- **Battery optimisation** on some phones (Samsung, Xiaomi, Huawei) can delay alarms; the app links to the setting.
- **Shared debug signing key** is committed so every build can update the last. Anyone with the repo can sign an APK
  that installs over the app; acceptable for sideloading among trusted users, not for public distribution.
- **Android backups are on** (`allowBackup`): data can follow the user to a new phone via their Google backup
  (encrypted). That is a deliberate trade-off for keeping progress; turn it off if health data must never leave the
  device.
- **The CSP applies to the web build only.** Inside the Android app, Capacitor injects its own bridge script, so the
  page-level policy isn't used there; script injection is still prevented by escaping (verified by `xss`).
- **Research content is general information,** not medical advice; sources are cited in-app and in `RESEARCH.md`.
- **Shared calendars:** anyone with a link can read that calendar's open activities (the invitation page);
  joining and cheering need a supporter account that follows the link. Links are random UUIDs (unguessable),
  only the owner's secret key can publish, read names or delete, joining is limited to 100 per activity and
  cheers to 50 a day per calendar. The Supabase advisor flags the public functions and the no-policy tables —
  both intentional (see the SQL files).
- **Supporters:** a supporter account is an email and a password; names are what people type, not verified.
  Anyone holding a person's link can follow it, and then starts with the open activities plus the person's
  default — so the default should hold only what they'd show anyone they send the link to, with more (or
  less) chosen for one person afterwards. The default's parts are published ahead of anyone joining, so that
  a newcomer sees them at once.
- **Self-updating app (since 2 Dec 2026).** The Android app downloads newer screens — code that runs with access to
  everything in the app — from the `latest` release and uses them without asking.
  - *Trust:* files are taken only from that release, over HTTPS from `github.com` / `*.githubusercontent.com`, and
    must match the SHA-256 and size in the release's `update.txt`. Whoever can write that release (the build on
    `main`, and anyone with write access to the repository) decides what runs on every phone. There is **no
    separate signature**: it would need a private key kept as a repository secret, which has not been set up.
    The APK's own signing key is the shared debug key in this public repository, so Android's "same signer"
    check proves nothing here; the checksum from the release is what decides for APK updates too.
  - *A bad build:* screens that don't draw their first screen within twenty seconds are dropped and never taken
    again, and the app runs the screens inside the APK. Screens that start but misbehave are not caught by
    that: fix forward on `main`. Installing any APK by hand always returns the app to that APK's own screens.
  - *Not tested on a phone.* The rules are tested on the JVM and the screens' side in a browser with a stand-in
    for the Android part; the Android code itself (switching folders, downloading, opening the installer) was
    compiled and reviewed but had not run on a device when this was written. The first update after installing
    the updater is the real test.
- **Reactions to cheers:** a cheer now keeps the account that sent it (so only that supporter can be shown
  the reaction) and the person's reaction — one word from a fixed list, never free text. A deleted account
  leaves its cheers as a name and a message. Cheers sent before this got an account only where exactly one
  supporter of that person had that name and had joined before the cheer was sent.
- **Sign-up needs no email (since 1 Dec 2026).** The owner switched **Confirm email** off (Supabase →
  Authentication → Sign In / Providers → Email): a new account is logged in at once, and addresses are not
  checked — a mistyped one can't receive a password reset. Why: with Supabase's built-in email sender and
  confirmation on, the whole app got only a couple of emails an hour; two friends signed up from a shared
  link and the next six tries were refused with `over_email_send_rate_limit`. If confirmation is wanted
  again, connect your own email sender first (Authentication → SMTP) and raise the limit under
  Authentication → Rate Limits. The app still explains the refusal plainly should it ever come back
  ("we can only send a few emails an hour… try again in about an hour").
- **Link previews:** a shared link (`/j/<id>`) is answered by a Vercel function (`api/invite.js`) that looks up
  the first name behind the link and returns it in the page's preview tags. Whoever receives the link — and
  the chat service that draws the preview — sees that first name, as the invitation page itself shows it.
  The page carries no script and is served under the same Content-Security-Policy as the app. Removing a
  supporter doesn't stop them using the link itself; "Stop sharing" ends the link for everyone. Each person's
  summary is published by their own phone, so a supporter sees it as of the last time that app was open.
  The Android app tells the person about a new supporter within about 15 minutes; supporters themselves get no
  notifications yet (they see changes when they open the app).
- **Join links point at the production web app** (`habitlab-eight.vercel.app`), so they work once this is
  merged and deployed. Other `*.vercel.app` aliases of the project are behind Vercel login.
