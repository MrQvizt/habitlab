// App updates, the screens' side (js/update.js), in Chromium with a stand-in for the Android part's
// bridge (window.Capacitor.Plugins.AppUpdate — the real one is android/…/update/UpdatePlugin.java):
// the build confirms itself after the first screen, looks for updates, says when new screens are
// waiting and switches to them; an update of the Android part itself is offered as an APK, with
// Android's permission and the download along the way; Settings → App updates; and none of it on
// the website or in an app from before the updater.
// Usage: node tests/update.cjs <base-url>
const { chromium } = require('playwright');
const base = process.argv[2] || 'http://localhost:8771/';

(async () => {
  const browser = await chromium.launch();
  const errors = [];
  const expect = (cond, msg) => cond || errors.push(msg);
  const NOW_CODE = Math.floor((Date.now() - Date.UTC(2025, 0, 1)) / 60000); // a build number is minutes since 1 Jan 2025
  const open = async ({ bridge = true, plugin = true, status = {} } = {}) => {
    const ctx = await browser.newContext({ viewport: { width: 360, height: 800 } });
    await ctx.route('https://jwjabhcebwnzhfphsuwg.supabase.co/**', (route) => route.fulfill({ status: 200, contentType: 'application/json', body: '[]' }));
    const page = await ctx.newPage();
    page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
    page.on('console', (m) => m.type() === 'error' && !/Failed to load resource/.test(m.text()) && errors.push('console: ' + m.text()));
    await page.addInitScript(({ bridge, plugin, status }) => {
      if (!bridge) return;
      // What the Android part would answer; a test changes `next` to say what a check finds.
      const up = (window.__up = { calls: [], listeners: {}, status: { level: 2, apkCode: 1000000, webCode: 1000000, downloaded: false, ready: 0, checked: 0, latest: 0, apkNeeded: false, apkNewer: false, apkSize: 0, canInstall: true, ...status }, next: {}, install: [] });
      const answer = () => JSON.parse(JSON.stringify(up.status));
      const app = {
        ready: async () => (up.calls.push('ready'), answer()),
        status: async () => (up.calls.push('status'), answer()),
        check: async () => {
          up.calls.push('check');
          if (up.next.fail) throw new Error('The release answered 503');
          Object.assign(up.status, up.next, { checked: Date.now() });
          return answer();
        },
        apply: async () => (up.calls.push('apply'), { applied: true }),
        installApk: async () => {
          up.calls.push('installApk');
          const step = up.install.shift() || { started: true };
          if (step.progress) for (const done of step.progress) up.listeners.progress?.({ done, total: up.status.apkSize });
          if (step.error) throw new Error(step.error);
          return step;
        },
        openInstallSettings: async () => void up.calls.push('openInstallSettings'),
        addListener: (ev, cb) => ((up.listeners[ev] = cb), { remove() {} }),
      };
      const noop = { addListener: () => ({ remove() {} }) };
      const quiet = new Proxy(noop, { get: (t, k) => t[k] || (async () => ({})) });
      window.Capacitor = { isNativePlatform: () => true, Plugins: { LocalNotifications: quiet, Preferences: { get: async () => ({ value: null }), set: async () => {} }, HabitAlarm: quiet, ...(plugin ? { AppUpdate: app } : {}) } };
    }, { bridge, plugin, status });
    await page.goto(base);
    await page.evaluate(() => localStorage.clear());
    await page.goto(base);
    await page.click('text=Explore with demo data first');
    await page.waitForSelector('.tg-hero');
    await page.addLocatorHandler(page.locator('.modal-wrap, .celebrate-modal'), async () => page.click('.modal-wrap button >> nth=-1, .celebrate-modal button >> nth=-1'));
    return page;
  };
  const calls = (page) => page.evaluate(() => window.__up?.calls.slice() || null);
  const count = async (page, name) => ((await calls(page)) || []).filter((c) => c === name).length;
  const toastText = async (page) => ((await page.locator('.toast.show').count()) ? page.textContent('.toast.show') : '');
  const noSideScroll = async (page, label) => expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), `${label}: the page scrolls sideways`);

  // ---------- The website, and an app from before the updater: nothing of this ----------
  {
    const web = await open({ bridge: false });
    await web.goto(base + '#/settings');
    await web.waitForSelector('a[href="#/settings/data"]');
    expect(!(await web.locator('a[href="#/settings/updates"]').count()), 'the website has no “App updates” (it is always the newest)');
    await web.goto(base + '#/settings/updates');
    await web.waitForTimeout(300);
    expect(!/Update automatically/.test(await web.textContent('main')), 'and its address shows nothing either');
    await web.context().close();
    const old = await open({ plugin: false });
    await old.goto(base + '#/settings');
    await old.waitForSelector('a[href="#/settings/data"]');
    expect(!(await old.locator('a[href="#/settings/updates"]').count()) && !(await old.locator('.update-card').count()), 'an app whose Android part has no updater shows nothing, and nothing breaks');
    await old.context().close();
  }

  // ---------- The app: confirm this build, look at the release, new screens are waiting ----------
  const page = await open();
  await page.waitForFunction(() => window.__up.calls.includes('ready'));
  expect((await calls(page))[0] === 'ready' && (await count(page, 'ready')) === 1, 'the first thing the screens tell the Android part: they are up (once): ' + (await calls(page)));
  expect(!(await count(page, 'check')), 'the first look at the release waits a moment');
  await page.evaluate((code) => { window.__up.next = { ready: code, latest: code }; }, NOW_CODE);
  await page.waitForFunction(() => window.__up.calls.includes('check'), null, { timeout: 9000 });
  await page.waitForSelector('.toast.show:has-text("A new version of Habit Lab is ready")');
  expect((await page.textContent('.toast.show button')).trim() === 'Update now', 'the message offers to update now: ' + (await toastText(page)));
  await page.click('.toast.show button');
  await page.waitForFunction(() => window.__up.calls.includes('apply'));
  // Settings → App updates
  await page.goto(base + '#/settings');
  await page.waitForSelector('a[href="#/settings/updates"]');
  expect(/App updates/.test(await page.textContent('a[href="#/settings/updates"]')) && /A new version is ready/.test(await page.textContent('a[href="#/settings/updates"]')), 'Settings lists App updates with what is waiting: ' + (await page.textContent('a[href="#/settings/updates"]')));
  await page.click('a[href="#/settings/updates"]');
  await page.waitForSelector('input[data-change=appUpdateAuto]');
  const facts = await page.textContent('.update-facts');
  expect(await page.isChecked('input[data-change=appUpdateAuto]'), 'updates are automatic to start with');
  expect(/Screens/.test(facts) && /Android part/.test(facts) && /Last checked/.test(facts) && /as installed/.test(facts) && /\b20\d\d\b/.test(facts), 'the page says what is running and when it last looked: ' + facts);
  expect(/only from this project’s own release page/.test(await page.textContent('main')) && /goes back to the one it was installed with/.test(await page.textContent('main')), 'and where updates come from and what happens if one fails');
  expect((await page.locator('.notice:has-text("A new version is ready") button[data-action=appUpdateNow]').count()) === 1, 'with the waiting version and “Update now”');
  await noSideScroll(page, 'App updates');
  const applied = await count(page, 'apply');
  await page.click('button[data-action=appUpdateNow]');
  await page.waitForFunction((n) => window.__up.calls.filter((c) => c === 'apply').length > n, applied);
  // Check now: nothing newer
  await page.evaluate(() => { window.__up.status.ready = 0; window.__up.next = { ready: 0 }; });
  const checks = await count(page, 'check');
  await page.click('button[data-action=appUpdateCheck]');
  await page.waitForFunction((n) => window.__up.calls.filter((c) => c === 'check').length > n, checks);
  await page.waitForSelector('.toast.show:has-text("You have the newest version")');
  await page.waitForSelector('.notice:has-text("You have the newest version")');
  // … and when the phone is offline, say so (only when asked by hand)
  await page.evaluate(() => { window.__up.next = { fail: true }; });
  await page.click('button[data-action=appUpdateCheck]');
  await page.waitForSelector('.toast.show:has-text("Couldn’t check for updates")');
  await page.evaluate(() => { window.__up.next = {}; });

  // Back after half an hour in the background with new screens waiting: they are used without asking
  await page.evaluate((code) => {
    window.__up.status.ready = code + 5;
    window.__up.next = { ready: code + 5 };
  }, NOW_CODE);
  await page.click('button[data-action=appUpdateCheck]');
  await page.waitForSelector('.toast.show:has-text("A new version of Habit Lab is ready")');
  const before = await count(page, 'apply');
  await page.evaluate(() => {
    const real = Date.now.bind(Date);
    let shift = 0;
    Date.now = () => real() + shift;
    const vis = (v) => { Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => v }); document.dispatchEvent(new Event('visibilitychange')); };
    vis('hidden');
    shift = 5 * 60e3; // five minutes away: not long enough
    vis('visible');
    window.__short = window.__up.calls.filter((c) => c === 'apply').length;
    vis('hidden');
    shift += 31 * 60e3;
    vis('visible');
  });
  await page.waitForFunction((n) => window.__up.calls.filter((c) => c === 'apply').length > n, before);
  expect((await page.evaluate(() => window.__short)) === before, 'a short time away does not reload the app');

  // The switch: off means nothing happens by itself
  await page.uncheck('input[data-change=appUpdateAuto]', { force: true });
  expect((await page.evaluate(() => JSON.parse(localStorage.getItem('habitlab.v1')).prefs.autoUpdate)) === false, 'switching it off is remembered');
  await page.reload();
  await page.waitForFunction(() => window.__up?.calls.includes('ready'));
  await page.waitForTimeout(5500);
  expect(!(await count(page, 'check')) && !(await count(page, 'apply')), 'with automatic updates off the app does not look or switch by itself (it still confirms it started): ' + (await calls(page)));
  await page.goto(base + '#/settings');
  await page.waitForSelector('a[href="#/settings/updates"]');
  expect(/Off — check by hand/.test(await page.textContent('a[href="#/settings/updates"]')), 'and Settings says so');
  await page.context().close();

  // ---------- The Android part itself is newer: the APK, with Android's permission on the way ----------
  const p2 = await open({ status: { apkNeeded: true, apkNewer: true, latest: NOW_CODE, apkSize: 4811636, checked: Date.now(), canInstall: false } });
  await p2.waitForSelector('.update-card');
  expect(/An app update is ready/.test(await p2.textContent('.update-card')) && /alarms or notifications/.test(await p2.textContent('.update-card')), 'Today says an app update is ready, and why it needs a tap: ' + (await p2.textContent('.update-card')));
  await noSideScroll(p2, 'Today with the update card');
  await p2.click('.update-card [data-action=appUpdateOpen]');
  await p2.waitForSelector('.sheet.open h2:has-text("Update Habit Lab")');
  expect(/4\.6 MB/.test(await p2.textContent('.sheet.open')) && /Your data stays/.test(await p2.textContent('.sheet.open')), 'the sheet says how big it is and that the data stays: ' + (await p2.textContent('.sheet.open')));
  // Android hasn't been told this app may install updates
  await p2.evaluate(() => { window.__up.install = [{ needsPermission: true }, { progress: [1200000, 2400000, 4811636], started: true }]; });
  await p2.click('.sheet.open [data-action=appUpdateStart]');
  await p2.waitForSelector('.sheet.open :text("Allow from this source")');
  await p2.click('.sheet.open [data-action=appUpdateSettings]');
  await p2.waitForFunction(() => window.__up.calls.includes('openInstallSettings'));
  // Allowed: download (with its progress), then Android's own question
  await p2.click('.sheet.open [data-action=appUpdateStart]');
  await p2.waitForSelector('.sheet.open :text("Android now asks whether to update Habit Lab")');
  expect((await count(p2, 'installApk')) === 2, 'the APK was asked for twice: once refused for the permission, once for real');
  await p2.click('.sheet.open [data-action=sheetClose] >> nth=-1');
  await p2.waitForFunction(() => !document.querySelector('.sheet.open'));
  // A download that doesn't match the release's checksum is not installed, and says so
  await p2.click('.update-card [data-action=appUpdateOpen]');
  await p2.evaluate(() => { window.__up.install = [{ error: 'The download didn’t match its checksum' }]; });
  await p2.click('.sheet.open [data-action=appUpdateStart]');
  await p2.waitForSelector('.sheet.open [role=alert]:has-text("checksum")');
  expect(/Nothing was changed/.test(await p2.textContent('.sheet.open [role=alert]')) && (await p2.locator('.sheet.open button:has-text("Try again")').count()), 'a bad download is refused, with a way to try again');
  await p2.keyboard.press('Escape');
  await p2.waitForFunction(() => !document.querySelector('.sheet.open'));
  // Later: the card goes away for this release, and comes back for the next one
  await p2.click('.update-card [data-action=appUpdateLater]');
  await p2.waitForFunction(() => !document.querySelector('.update-card'));
  expect((await p2.evaluate(() => JSON.parse(localStorage.getItem('habitlab.v1')).prefs.apkLater)) === NOW_CODE, '“Later” is remembered for this release');
  await p2.goto(base + '#/settings/updates');
  await p2.waitForSelector('.notice:has-text("An app update is ready") [data-action=appUpdateOpen]');
  await p2.evaluate((code) => { window.__up.next = { latest: code + 60, apkNeeded: true }; }, NOW_CODE);
  await p2.click('button[data-action=appUpdateCheck]');
  await p2.goto(base + '#/today');
  await p2.waitForSelector('.update-card');
  await p2.context().close();

  await browser.close();
  if (errors.length) {
    console.error('ERRORS:\n' + errors.join('\n'));
    process.exit(1);
  }
  console.log('update ok');
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
