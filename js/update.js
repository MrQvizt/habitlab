// Updates without a file to install (the Android app only; the website is always the newest).
//
// The app is an Android part — alarms, notifications, the updater — around these screens. The
// Android part (android/…/update) looks at the project's release: newer screens are downloaded,
// checked and used from the next start; a newer Android part needs its APK, which the app can
// download and hand to Android's installer. This module is the screens' side of it:
//   · after the first screen is drawn, say so (`ready`) — a downloaded build that never says it is
//     dropped again by the Android part, and the app goes back to the screens inside the APK;
//   · look for updates now and then (at most every six hours, and when you ask in Settings);
//   · tell you when new screens are waiting ("Update now"), and switch to them by itself when the
//     app has been in the background for a while;
//   · offer the APK when only that will do.
// You → Settings → App updates shows what is running and has the switch for all of it.
import { esc, icon } from './ui/dom.js';
import { openSheet, closeSheet, updateSheet } from './ui/sheet.js';

const EVERY = 6 * 3600e3; // look at the release at most this often
const AWAY = 30 * 60e3; // back after this long in the background: switch to waiting screens without asking
const FIRST = 4000; // the first look, a moment after the app has opened

let info = null; // what the Android part last said: { level, apkCode, webCode, downloaded, ready, checked, latest, apkNeeded, apkNewer, apkSize, canInstall }
let checking = false;
let told = 0; // the build we already said is waiting
let hiddenAt = 0;
let apk = null; // the install sheet: { step: 'ask' | 'permission' | 'downloading' | 'handed' | 'error', done, total, error }
let listening = false;

const plugin = () => (typeof window !== 'undefined' && window.Capacitor?.isNativePlatform?.() ? window.Capacitor.Plugins?.AppUpdate || null : null);

/** Is this the Android app with an updater in it? (Builds from before it have none.) */
export const available = () => !!plugin();
export const status = () => info;
/** Automatic unless switched off in Settings. */
export const automatic = (state) => state?.prefs?.autoUpdate !== false;

const mb = (bytes) => `${Math.max(0.1, Math.round((bytes / 1048576) * 10) / 10)} MB`;
/** A build number is minutes since 1 Jan 2025 (the APK's versionCode): show it as the date it was built. */
export function buildDate(code) {
  const n = Number(code);
  if (!Number.isFinite(n) || n <= 0) return '';
  return new Date(Date.UTC(2025, 0, 1) + n * 60000).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
}

function redraw(ctx) {
  // The screens that show something about updates: Settings → App updates, Today and a supporter's page (the card).
  if (location.hash.startsWith('#/settings/updates') || location.hash.startsWith('#/support') || location.hash === '#/today' || location.hash === '' || location.hash === '#/') ctx.rerender();
}

/** Once, after the first screen is on: confirm this build, then start looking for the next. */
export async function started(ctx) {
  const p = plugin();
  if (!p) return;
  try {
    info = await p.ready();
  } catch (e) {
    return; // an Android part from before updates: nothing to do
  }
  redraw(ctx);
  setTimeout(() => automatic(ctx.state) && due() && check(ctx), FIRST);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') {
      hiddenAt = Date.now();
      return;
    }
    const away = hiddenAt ? Date.now() - hiddenAt : 0;
    if (!automatic(ctx.state)) return;
    // Back after a while with new screens waiting: use them now — nothing is half-typed after half an hour away.
    if (info?.ready && away >= AWAY && !document.querySelector('.sheet.open')) apply();
    else if (due()) check(ctx);
  });
}

const due = () => !info?.checked || Date.now() - info.checked > EVERY;

/** Look at the release. New screens are downloaded in the background; say so once when they are waiting. */
export async function check(ctx, { manual = false } = {}) {
  const p = plugin();
  if (!p || checking) return info;
  checking = true;
  redraw(ctx);
  try {
    info = await p.check();
    if (info.ready && told !== info.ready) {
      told = info.ready;
      ctx.toast('A new version of Habit Lab is ready.', { action: { label: 'Update now', run: () => apply() } });
    } else if (manual && !info.ready && !info.apkNeeded) ctx.toast('You have the newest version.');
  } catch (e) {
    if (manual) ctx.toast('Couldn’t check for updates — are you online?');
  } finally {
    checking = false;
    redraw(ctx);
  }
  return info;
}

/** Switch to the downloaded screens now (the page reloads; what you logged is already saved). */
export async function apply() {
  try {
    await plugin()?.apply();
  } catch (e) {
    /* stays on the current screens; the next start switches */
  }
}

// ---------- The APK: only when the Android part itself is newer ----------

/** A card for Today when the release has a newer Android part than this app. */
export function bannerHtml(state) {
  if (!info?.apkNeeded || state?.prefs?.apkLater === info.latest) return '';
  return `<div class="card update-card"><span class="cal-emoji" aria-hidden="true">⬆️</span><span class="grow"><strong>An app update is ready</strong><small class="muted">It changes alarms or notifications, which can’t update by themselves. One tap, then Android asks you to confirm.</small></span>
    <span class="update-acts"><button class="btn primary small" data-action="appUpdateOpen">Update</button><button class="btn ghost small" data-action="appUpdateLater">Later</button></span></div>`;
}

function sheetHtml() {
  const size = info?.apkSize ? ` (${mb(info.apkSize)})` : '';
  const head = `<div class="sheet-head"><div><div class="over">App update</div><h2>Update Habit Lab</h2></div><button class="icon-btn" data-action="sheetClose" aria-label="Close">${icon('x')}</button></div>`;
  if (apk.step === 'permission') {
    return `${head}<p>Android asks for your OK, once, before an app may install its own updates.</p>
      <ol class="update-steps"><li>Tap <strong>Open the setting</strong>.</li><li>Switch on <strong>Allow from this source</strong> for Habit Lab.</li><li>Come back here and tap <strong>Update</strong>.</li></ol>
      <div class="action-bar"><button class="btn primary" data-action="appUpdateSettings">Open the setting</button><button class="btn" data-action="appUpdateStart">Update</button></div>`;
  }
  if (apk.step === 'downloading') {
    const pct = apk.total ? Math.min(100, Math.round((apk.done / apk.total) * 100)) : 0;
    return `${head}<p>Downloading the update${size}…</p>
      <div class="meter" role="progressbar" aria-label="Download" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${pct}"><span style="width:${pct}%"></span></div>
      <p class="muted update-pct" aria-live="polite">${pct}%</p>`;
  }
  if (apk.step === 'handed') {
    return `${head}<div class="notice ok">${icon('check')}<div>Downloaded and checked. Android now asks whether to update Habit Lab — tap <strong>Update</strong> there. Your data stays.</div></div>
      <div class="action-bar"><button class="btn" data-action="appUpdateStart">Show it again</button><button class="btn ghost" data-action="sheetClose">Close</button></div>`;
  }
  if (apk.step === 'error') {
    return `${head}<div class="notice warn" role="alert">${icon('alert')}<div>${esc(apk.error || 'The update couldn’t be downloaded.')} Nothing was changed.</div></div>
      <div class="action-bar"><button class="btn primary" data-action="appUpdateStart">Try again</button><button class="btn ghost" data-action="sheetClose">Close</button></div>`;
  }
  return `${head}<p>This update changes the Android part of the app — alarms, notifications — which can’t update by itself.</p>
    <ul class="update-steps"><li>The app downloads it${size} and checks it against the project’s release.</li><li>Android then asks you to confirm. Your data stays.</li></ul>
    <div class="action-bar"><button class="btn primary" data-action="appUpdateStart">Update</button><button class="btn ghost" data-action="sheetClose">Not now</button></div>`;
}

function paint() {
  if (apk && document.querySelector('.sheet.open')) updateSheet(sheetHtml());
}

async function install(ctx) {
  const p = plugin();
  if (!p || !apk || apk.step === 'downloading') return;
  if (!listening) {
    listening = true;
    // How much has arrived, while the download runs.
    p.addListener?.('progress', (e) => {
      if (apk?.step !== 'downloading') return;
      apk.done = Number(e?.done) || 0;
      apk.total = Number(e?.total) || 0;
      const pct = apk.total ? Math.min(100, Math.round((apk.done / apk.total) * 100)) : 0;
      const bar = document.querySelector('.sheet.open .meter');
      if (!bar) return;
      bar.setAttribute('aria-valuenow', pct);
      bar.firstElementChild.style.width = `${pct}%`;
      const label = document.querySelector('.sheet.open .update-pct');
      if (label) label.textContent = `${pct}%`;
    });
  }
  apk = { step: 'downloading', done: 0, total: info?.apkSize || 0 };
  paint();
  try {
    const r = await p.installApk();
    if (r?.needsPermission) apk = { step: 'permission' };
    else if (r?.upToDate) {
      apk = null;
      closeSheet();
      ctx.toast('You have the newest version.');
      return;
    } else apk = { step: 'handed' };
  } catch (e) {
    apk = { step: 'error', error: /checksum/i.test(e?.message || '') ? 'The download didn’t match the release’s checksum.' : 'The update couldn’t be downloaded — are you online?' };
  }
  paint();
}

export const updateActions = {
  appUpdateOpen(el, ev, ctx) {
    apk = { step: 'ask' };
    openSheet(sheetHtml(), { label: 'Update Habit Lab', onClose: () => { if (apk?.step !== 'downloading') apk = null; } });
  },
  appUpdateStart(el, ev, ctx) {
    if (!apk) apk = { step: 'ask' };
    install(ctx);
  },
  async appUpdateSettings() {
    try {
      await plugin()?.openInstallSettings();
    } catch (e) {
      /* the sheet's steps say where the setting is */
    }
  },
  /** Not now: the card goes away until the next release. */
  appUpdateLater(el, ev, ctx) {
    if (!info?.latest) return;
    ctx.update((st) => {
      st.prefs = { ...st.prefs, apkLater: info.latest };
      return st;
    }, { quiet: true });
  },
  appUpdateCheck(el, ev, ctx) {
    check(ctx, { manual: true });
  },
  appUpdateNow() {
    apply();
  },
  appUpdateAuto(el, ev, ctx) {
    ctx.update((st) => {
      st.prefs = { ...st.prefs, autoUpdate: !!el.checked };
      return st;
    }, { quiet: true });
    if (el.checked && due()) check(ctx);
  },
};

// ---------- Settings → App updates ----------

/** One line for the Settings list. */
export function summary(state) {
  if (!info) return 'Automatic';
  if (info.apkNeeded) return 'An app update is ready';
  if (info.ready) return 'A new version is ready';
  return automatic(state) ? 'Automatic · up to date' : 'Off — check by hand';
}

export function settingsHtml(state) {
  const on = automatic(state);
  const s = info || {};
  const when = s.checked ? new Date(s.checked).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : 'not yet';
  const state1 = s.apkNeeded
    ? `<div class="notice info">${icon('info')}<div class="grow"><strong>An app update is ready.</strong> It changes alarms or notifications, which can’t update by themselves.</div><button class="btn primary small" data-action="appUpdateOpen">Update</button></div>`
    : s.ready
      ? `<div class="notice ok">${icon('check')}<div class="grow"><strong>A new version is ready.</strong> It is used the next time the app opens.</div><button class="btn primary small" data-action="appUpdateNow">Update now</button></div>`
      : s.checked ? `<div class="notice ok">${icon('check')}<div>You have the newest version.</div></div>` : '';
  return `<div class="card">
      <label class="switch-row"><span class="grow"><strong>Update automatically</strong><small class="muted">New versions arrive over the internet: downloaded in the background, checked, and used the next time the app opens. No file to install.</small></span>
        <span class="switch"><input type="checkbox" data-change="appUpdateAuto" ${on ? 'checked' : ''} aria-label="Update automatically"><span></span></span></label>
    </div>
    ${state1}
    <div class="card">
      <dl class="update-facts">
        <div><dt>Screens</dt><dd>${esc(buildDate(s.webCode) || '—')}${s.downloaded ? ' · updated online' : ' · as installed'}</dd></div>
        <div><dt>Android part</dt><dd>${esc(buildDate(s.apkCode) || '—')}</dd></div>
        <div><dt>Last checked</dt><dd>${esc(when)}</dd></div>
      </dl>
      <button class="btn" data-action="appUpdateCheck" ${checking ? 'disabled' : ''}>${checking ? 'Checking…' : 'Check now'}</button>
      ${s.apkNewer && !s.apkNeeded ? `<button class="btn ghost" data-action="appUpdateOpen">Reinstall the newest app</button>` : ''}
    </div>
    <p class="muted" style="font-size:var(--text-xs)">Updates come only from this project’s own release page, over a secure connection, and every file is checked against the checksum published there. If a new version doesn’t start, the app goes back to the one it was installed with. Changes to alarms and notifications need the app itself to update: you get a card, tap Update, and Android asks you to confirm.</p>`;
}
