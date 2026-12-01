// Alarm clock + morning messages, with a mock of the native HabitAlarm plugin standing in for
// android/.../alarm/HabitAlarmPlugin.java (same method names and payloads).
// Checks: settings page → alarms synced to the phone; values + why → messages; "I'm up" route opens
// the Good-morning screen with the alarm's message; reflection earns XP once.
// Usage: node tests/alarms.cjs [url-of-www/index.html] [screenshotDir]
const { chromium } = require('playwright');
const path = require('path');
const url = process.argv[2] || 'file://' + path.join(__dirname, '..', 'www', 'index.html');
const shots = process.argv[3] || null;

(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  const snap = async (name, full = false) => {
    if (!shots) return;
    await page.waitForTimeout(900);
    await page.screenshot({ path: `${shots}/${name}.png`, fullPage: full });
  };
  await page.addInitScript(() => {
    const a = (window.__alarm = { set: [], tests: [], opened: [], listeners: {}, route: null });
    const ln = {
      checkPermissions: async () => ({ display: 'granted' }),
      requestPermissions: async () => ({ display: 'granted' }),
      createChannel: async () => {},
      schedule: async () => {},
      getPending: async () => ({ notifications: [] }),
      cancel: async () => {},
      addListener: () => ({ remove() {} }),
    };
    const habitAlarm = {
      setAlarms: async (o) => (a.set.push(JSON.parse(JSON.stringify(o))), { exact: true, notifications: true, fullScreen: false, overlay: false, next: Date.now() + 3600e3, count: o.alarms.length }),
      getStatus: async () => ({ exact: true, notifications: true, fullScreen: false, overlay: false, next: Date.now() + 3600e3, count: a.set.at(-1)?.alarms.length || 0 }),
      openSettings: async (o) => void a.opened.push(o.which),
      test: async (o) => void a.tests.push(o),
      pickSound: async () => ({ uri: 'content://media/internal/audio/media/42', title: 'Cesium' }),
      previewSound: async (o) => void (a.previews = [...(a.previews || []), o]),
      stopPreview: async () => {},
      consumeRoute: async () => {
        const r = a.route;
        a.route = null;
        return r || { route: null, message: null };
      },
      addListener: (ev, cb) => ((a.listeners[ev] = cb), { remove() {} }),
    };
    const prefs = { get: async ({ key }) => ({ value: sessionStorage.getItem('prefs:' + key) }), set: async ({ key, value }) => void sessionStorage.setItem('prefs:' + key, value) };
    window.Capacitor = { isNativePlatform: () => true, Plugins: { LocalNotifications: ln, Preferences: prefs, HabitAlarm: habitAlarm } };
  });
  await page.goto(url);
  await page.click('text=Explore with demo data');
  await page.waitForSelector('text=demo data');
  await page.addLocatorHandler(page.locator('.modal-wrap'), async () => page.click('.modal-wrap button >> nth=-1'));

  await page.goto(url + '#/settings');
  await page.waitForSelector('text=Alarms & wake-up');
  await page.goto(url + '#/settings/alarms');
  await page.waitForSelector('.al-time');
  // Permission check shows the full-screen warning with a fix button
  await page.waitForSelector('[data-action=alarmPerm][data-which=fullScreen]');
  await page.click('[data-action=alarmPerm][data-which=fullScreen]');
  // Wake alarm on, weekdays only, then values and why
  await page.click('label.switch:has(input[data-change=wakeOn][data-id=w1])');
  await page.waitForSelector('.alarm-card.al-wake.on');
  // With an alarm on: offer "Display over other apps" so the wake screen can take over an unlocked phone
  await page.waitForSelector('[data-action=alarmPerm][data-which=overlay]');
  await page.click('[data-action=alarmPerm][data-which=overlay]');
  await page.click('[data-wake=w1] .al-day[data-day="6"]');
  await page.click('[data-wake=w1] .al-day[data-day="5"]');
  await page.fill('[data-wake=w1] input.al-time', '06:45');
  await page.locator('[data-wake=w1] input.al-time').dispatchEvent('change');
  if (!/Weekdays/.test(await page.textContent('[data-wake=w1] .al-rep'))) errors.push('repeat label should say Weekdays');
  // A second alarm, like a clock app: it takes the days the first one leaves free (the weekend)
  await page.click('[data-action=wakeAdd]');
  await page.waitForSelector('[data-wake=w2].on');
  if (!/Weekends/.test(await page.textContent('[data-wake=w2] .al-rep'))) errors.push('second alarm should start on the free days: ' + (await page.textContent('[data-wake=w2] .al-rep')));
  await page.fill('[data-wake=w2] input.al-time', '10:00');
  await page.locator('[data-wake=w2] input.al-time').dispatchEvent('change');
  await page.click('[data-wake=w2] .al-day[data-day="6"]'); // Saturday only; Sunday has no alarm
  // A third, one-time alarm: no days picked
  await page.click('[data-action=wakeAdd]');
  await page.waitForSelector('[data-wake=w3].on');
  await page.click('[data-wake=w3] .al-day[data-day="6"]');
  await page.waitForFunction(() => /Once/.test(document.querySelector('[data-wake=w3] .al-rep')?.textContent || ''));
  // Skip the next weekday alarm, then take that back
  await page.click('[data-wake=w1] [data-action=wakeSkip]');
  await page.waitForSelector('[data-wake=w1] .al-skipping');
  {
    const w = (await page.evaluate(() => JSON.parse(localStorage.getItem('habitlab.v1')).alarms.wake.list)).find((x) => x.id === 'w1');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(w.skip || '')) errors.push('skip not saved: ' + JSON.stringify(w));
  }
  await page.click('[data-wake=w1] [data-action=wakeSkip][data-undo]');
  await page.waitForFunction(() => !document.querySelector('[data-wake=w1] .al-skipping'));
  // Quiet until you're up: with meal chimes on, Saturday's breakfast waits for the 10:00 alarm
  await page.click('label.switch:has(input[data-path="meals.on"])');
  await page.waitForSelector('.al-mornings li');
  if ((await page.locator('.al-mornings li').count()) !== 7) errors.push('seven mornings should be listed');
  if (!(await page.locator('.al-mornings li:has-text("10:00"):has-text("breakfast chime")').count())) errors.push('the 10:00 morning should show the breakfast chime moving: ' + (await page.textContent('.al-mornings')));
  await page.waitForTimeout(1500); // debounced sync
  {
    const s1 = (await page.evaluate(() => window.__alarm)).set.at(-1);
    const ids = s1.alarms.map((x) => x.id);
    const w2 = s1.alarms.find((x) => x.id === 'wake_w2');
    const w3 = s1.alarms.find((x) => x.id === 'wake_w3');
    if (!w2 || w2.hour !== 10 || w2.days.join() !== '5') errors.push('second wake alarm spec: ' + JSON.stringify(w2));
    if (!w3 || !/^\d{4}-\d{2}-\d{2}$/.test(w3.only || '')) errors.push('one-time alarm should be bound to a date: ' + JSON.stringify(w3 && { only: w3.only, days: w3.days }));
    // No meal chime may be earlier than that day's first wake-up alarm
    const sat = s1.alarms.filter((x) => x.kind === 'meal' && !x.only && x.days.includes(5));
    if (!sat.length || sat.some((x) => x.hour < 10)) errors.push('a meal chime rings before the Saturday 10:00 alarm: ' + JSON.stringify(sat.map((x) => [x.id, x.hour, x.minute])));
    if (!ids.includes('meal_breakfast')) errors.push('weekday breakfast chime missing: ' + ids.join());
  }
  await snap('a0-wake-alarms', true);
  // Delete the one-time alarm; switch meal chimes off again
  await page.click('[data-wake=w3] [data-action=wakeDelete]');
  await page.waitForFunction(() => !document.querySelector('[data-wake=w3]'));
  // Sunday now has no alarm at all
  if (!(await page.locator('.al-mornings li.free:has-text("quiet until")').count())) errors.push('a morning without an alarm should say how long it stays quiet');
  await page.click('label.switch:has(input[data-path="meals.on"])');
  await page.click('label.switch:has(input[data-path="wind.on"])');
  await page.click('label.chip:has-text("Family")');
  await page.click('label.chip:has-text("Energy")');
  // Add your own: inside "Browse 610 reasons or add your own"
  if (!/Browse \d+ reasons or add your own/.test(await page.textContent('.reason-lib summary'))) errors.push('library heading wording');
  await page.click('.reason-lib summary');
  await page.fill('.own-value input', 'My kids');
  await page.click('.own-value button');
  await page.waitForSelector('label.chip.own:has-text("My kids")');
  if (!(await page.locator('label.chip.own:has-text("My kids") input:checked').count())) errors.push('a new own value is picked while there is room');
  // No limit of 3 any more: a 4th own reason is picked too
  await page.fill('.own-value input', 'Painting');
  await page.click('.own-value button');
  await page.waitForSelector('label.chip.own:has-text("Painting") input:checked');
  // Unticking an own reason keeps it on the list; it can be picked again later
  await page.click('label.chip.own:has-text("My kids")');
  await page.waitForTimeout(300);
  if (!(await page.locator('label.chip.own:has-text("My kids")').count())) errors.push('unticked own value disappeared');
  if (await page.locator('label.chip.own:has-text("My kids") input:checked').count()) errors.push('own value did not untick');
  await page.locator('label.chip.own:has-text("My kids") input').check();
  await page.waitForSelector('label.chip.own:has-text("My kids") input:checked');
  // × deletes an own value
  await page.fill('.own-value input', 'Temp value');
  await page.click('.own-value button');
  await page.waitForSelector('label.chip.own:has-text("Temp value")');
  await page.click('[data-action=affirmRemoveOwn][data-value="Temp value"]');
  await page.waitForTimeout(300);
  if (await page.locator('label.chip.own:has-text("Temp value")').count()) errors.push('delete did not remove the value');
  // Pick My kids again (untick Energy) for the rest of the test
  await page.click('label.chip:has-text("Energy")');
  await page.waitForTimeout(200);
  await page.locator('label.chip.own:has-text("My kids") input').check();
  await page.waitForSelector('label.chip.own:has-text("My kids") input:checked');
  await page.fill('[data-change=affirmWhy]', 'To have energy to play with my kids');
  await page.locator('[data-change=affirmWhy]').dispatchEvent('change');
  await page.fill('[data-change=affirmCustom]', 'Future you is proud of you.');
  await page.locator('[data-change=affirmCustom]').dispatchEvent('change');
  await page.waitForTimeout(1500); // debounced sync
  await snap('a1-alarms', true);
  await page.click('[data-action=alarmTest]');
  await page.waitForTimeout(300);
  // Sounds: the wake alarm gets Birdsong; the bedtime chime gets a sound picked on the phone
  await page.click('[data-action=alarmSoundOpen][data-key=wake]');
  await page.waitForSelector('.sheet.open .snd-list');
  if ((await page.locator('.sheet.open .snd-row').count()) < 7) errors.push('too few sounds offered');
  await page.click('.sheet.open [data-action=alarmSoundPlay][data-sound=marimba]'); // preview
  await page.click('.sheet.open [data-action=alarmSoundSet][data-sound=birdsong]');
  await page.waitForSelector('.sheet.open .snd-row.on:has-text("Birdsong")');
  await snap('a1b-sounds');
  await page.click('.sheet.open [data-action=alarmSoundPlay][data-sound=device]');
  await page.click('.sheet.open [data-action=sheetClose]');
  await page.waitForTimeout(400);
  if (!/Birdsong/.test(await page.textContent('[data-action=alarmSoundOpen][data-key=wake]'))) errors.push('wake card should show Birdsong');
  await page.click('label.switch:has(input[data-path="bed.on"])');
  await page.click('[data-action=alarmSoundOpen][data-key=bed]');
  await page.waitForSelector('.sheet.open [data-action=alarmSoundPhone]');
  await page.click('.sheet.open [data-action=alarmSoundPhone]');
  await page.waitForSelector('.sheet.open .snd-row.on:has-text("Cesium")');
  await page.click('.sheet.open [data-action=sheetClose]');
  await page.waitForTimeout(1500);
  {
    const s2 = (await page.evaluate(() => window.__alarm)).set.at(-1);
    const w = s2.alarms.find((x) => x.id === 'wake_w1');
    const b = s2.alarms.find((x) => x.id === 'bed');
    if (w?.sound !== 'melody' || w?.melody?.notes?.length !== 9) errors.push('wake alarm should carry the Birdsong melody: ' + JSON.stringify(w && { sound: w.sound, n: w.melody?.notes?.length }));
    if (b?.sound !== 'uri' || b?.uri !== 'content://media/internal/audio/media/42') errors.push('bedtime should carry the picked phone sound');
    const prev = (await page.evaluate(() => window.__alarm.previews)) || [];
    if (!prev.some((p) => p.sound === 'device')) errors.push('phone sound preview not requested');
  }

  const a = await page.evaluate(() => window.__alarm);
  const last = a.set.at(-1);
  if (!last) errors.push('alarms never synced to the phone');
  else {
    const wake = last.alarms.find((x) => x.id === 'wake_w1');
    if (!wake || wake.hour !== 6 || wake.minute !== 45 || wake.days.join() !== '0,1,2,3,4' || wake.style !== 'ring') errors.push('wake spec wrong: ' + JSON.stringify(wake));
    if (!last.alarms.some((x) => x.id === 'wind' && x.style === 'gentle')) errors.push('wind-down not synced');
    if (!last.messages.some((m) => /You care about the people you love/.test(m))) errors.push('values missing from messages');
    if (!last.messages.some((m) => /your kids/i.test(m))) errors.push('own value missing from messages');
    if (!last.messages.some((m) => /to have energy to play with my kids/.test(m))) errors.push('why missing from messages');
    if (!last.messages.includes('Future you is proud of you.')) errors.push('custom message missing');
    if (last.snooze !== 5) errors.push('snooze');
    // The lock-screen morning screen gets your values (with labels) and favourites
    if (!last.values?.some((v) => v.id === 'family' && v.label === 'Family' && v.phrase)) errors.push('values not sent to the phone: ' + JSON.stringify(last.values));
    if (!Array.isArray(last.favs)) errors.push('favourites not sent to the phone');
  }
  if (!a.opened.includes('fullScreen')) errors.push('permission button did not open settings');
  if (!a.opened.includes('overlay')) errors.push('overlay button did not open settings');
  if (!a.tests.some((t) => /^wake_w\d$/.test(t.id))) errors.push('test alarm not requested');
  if (!/Next alarm/.test(await page.textContent('#alarm-status'))) errors.push('next alarm not shown');

  // Reason library: 600 reasons, search, tap to add (as many as you like), tap again to remove
  await page.goto(url + '#/settings/alarms/reasons'); // the morning screen's link opens the library directly
  await page.waitForSelector('.reason-lib[open]');
  if ((await page.locator('.reason-btn').count()) < 600) errors.push('fewer than 600 reasons in the library');
  // Type once the screen has finished opening (a fill during the route's view transition lands on
  // the outgoing page's search box, which is then replaced).
  await page.waitForFunction(() => {
    let moving = false;
    try {
      moving = document.documentElement.matches(':active-view-transition');
    } catch (e) {
      /* older browsers: no such selector */
    }
    return !moving && document.querySelector('.reason-search')?.isConnected;
  });
  await page.fill('.reason-search', 'knee');
  await page.waitForFunction(() => [...document.querySelectorAll('.reason-btn:not([hidden])')].every((e) => /knee/i.test(e.textContent)), null, { timeout: 5000 }).catch(() => {});
  const hits = await page.$$eval('.reason-btn:not([hidden])', (els) => els.map((e) => e.textContent));
  if (!hits.length || !hits.every((t) => /knee/i.test(t))) errors.push('reason search: ' + hits.join(' | '));
  const all = await page.$$eval('.reason-btn', (els) => els.map((e) => e.textContent.slice(2)));
  if (all.some((t) => /\s/.test(t))) errors.push('library should be single words: ' + all.filter((t) => /\s/.test(t)).join(', '));
  for (const t of ['Knees', 'Freedom', 'Kids', 'Hiking']) {
    await page.fill('.reason-search', t);
    await page.click(`.reason-btn:not([hidden]) >> text=/^. ${t}$/`);
  }
  let aff = await page.evaluate(() => JSON.parse(localStorage.getItem('habitlab.v1')).affirm);
  const has = (list, t) => list.some((x) => x.toLowerCase() === t.toLowerCase()); // "Freedom" is also a built-in value ("freedom")
  for (const t of ['Knees', 'Freedom', 'Kids', 'Hiking']) if (!has(aff.values, t)) errors.push('library reason not picked: ' + t);
  if (aff.values.length < 6) errors.push('should allow more than 3 reasons: ' + aff.values.length);
  if (!(await page.locator('.reason-lib[open]').count())) errors.push('library closed after picking');
  await page.fill('.reason-search', 'Freedom');
  await page.click('.reason-btn.on:not([hidden]) >> text=/^. Freedom$/');
  aff = await page.evaluate(() => JSON.parse(localStorage.getItem('habitlab.v1')).affirm);
  if (has(aff.values, 'Freedom')) errors.push('tapping a picked reason should remove it');

  // "I'm up" on the phone → app opens the Good-morning screen with the alarm's message
  await page.goto(url + '#/today');
  await page.waitForSelector('.tg-hero');
  await page.evaluate(() => window.__alarm.listeners.route({ route: '#/wake', message: 'You deserve a healthy life.' }));
  await page.waitForSelector('.wake-screen');
  if ((await page.textContent('.wk-msg')) !== 'You deserve a healthy life.') errors.push('wake message not handed over');
  if (!/Browse \d+ reasons or add your own/.test(await page.textContent('.wk-link')) || (await page.getAttribute('.wk-link', 'href')) !== '#/settings/alarms/reasons') errors.push('morning screen link to the reasons library');
  if (!(await page.locator('.wk-value:has-text("Family")').count())) errors.push('values not offered for reflection');
  if (!(await page.locator('.wk-value:has-text("My kids")').count())) errors.push('own value not offered for reflection');
  if (!(await page.locator('.w-btn[disabled]').count())) errors.push('start should wait for a reflection');
  await snap('a2-wake');
  await page.click('.wk-heart');
  await page.click('.wk-value:has-text("Family")');
  // More than one reason, plus your own words
  await page.click('.wk-value:has-text("Me")');
  await page.click('[data-action=wakeOther]');
  await page.fill('[data-wake-other]', 'my health check in May');
  const why = await page.textContent('.wk-why');
  if (!/the people you love and your health check in May/.test(why) || !/you, /.test(why)) errors.push('reason line with several picks: ' + why);
  if ((await page.locator('.wk-value.on').count()) !== 2) errors.push('several values should stay picked');
  // Add → it becomes a picked chip and is saved for next time
  await page.click('.wk-add-btn');
  await page.waitForSelector('.wk-value.on:has-text("My health check in May")');
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('habitlab.v1')).affirm);
  if (!saved.values.includes('my health check in May') || !saved.own.includes('my health check in May')) errors.push('typed reason not saved: ' + JSON.stringify(saved));
  await page.click('.wk-value:has-text("My health check in May")');
  await page.click('.wk-value:has-text("Me")');
  if ((await page.locator('.wk-value.on').count()) !== 1) errors.push('tapping again should unpick');
  await snap('a3-wake-chosen');
  await page.click('.w-btn');
  await page.waitForSelector('.tg-hero');
  const st = await page.evaluate(() => JSON.parse(localStorage.getItem('habitlab.v1')));
  const today = await page.evaluate(() => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; });
  if (!st.wakes?.[today]) errors.push('morning intention not recorded');
  if (st.reasons?.date !== today || !st.reasons.values.includes('family')) errors.push('morning reasons not kept for the craving SOS: ' + JSON.stringify(st.reasons));
  if (!st.affirm.favs.includes('You deserve a healthy life.')) errors.push('favourite not saved');
  if (await page.evaluate(() => document.body.classList.contains('wrap-open'))) errors.push('overlay class left on');
  // "Start my day" on the lock screen: the app opens on Today and records the morning it was handed
  await page.evaluate(() => {
    const s = JSON.parse(localStorage.getItem('habitlab.v1'));
    s.wakes = {};
    localStorage.setItem('habitlab.v1', JSON.stringify(s));
  });
  await page.reload();
  await page.waitForSelector('.tg-hero');
  await page.evaluate((d) => window.__alarm.listeners.route({ route: '#/today', wake: JSON.stringify({ date: d, at: '06:52', values: ['family', 'me'], other: 'my kids', added: ['Freedom'], fav: true, message: 'You look beautiful.' }) }), today);
  await page.waitForSelector('.toast.show >> text=Your reasons today: you, the people you love and your kids');
  const st2 = await page.evaluate(() => JSON.parse(localStorage.getItem('habitlab.v1')));
  if (st2.wakes?.[today] !== '06:52') errors.push('lock-screen morning not recorded: ' + JSON.stringify(st2.wakes));
  if (!st2.affirm.favs.includes('You look beautiful.')) errors.push('lock-screen favourite not saved');
  if (!st2.affirm.values.some((x) => x.toLowerCase() === 'freedom')) errors.push('reason typed on the lock screen not saved: ' + JSON.stringify(st2.affirm));
  // A malformed hand-off is ignored safely
  await page.evaluate(() => window.__alarm.listeners.route({ route: '#/today', wake: '{"date":"<b>","at":"99:99"}' }));
  // Learn card
  await page.goto(url + '#/learn/morning_mind');
  await page.waitForSelector('#learn-morning_mind');

  // A meal you have already logged doesn't ring: the phone is told, and only that meal, only today.
  {
    const today = await page.evaluate(() => {
      const d = new Date();
      const iso = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      const st = JSON.parse(localStorage.getItem('habitlab.v1'));
      // An early wake-up alarm every day, so no meal chime waits for it; meal chimes on, snacks included
      st.alarms = { ...st.alarms, wake: { ...(st.alarms?.wake || {}), list: [{ id: 'w1', time: '04:30', days: [0, 1, 2, 3, 4, 5, 6], on: true }] }, meals: { on: true, style: 'gentle', snacks: true } };
      st.mealLog[iso] = {}; // nothing logged yet today
      localStorage.setItem('habitlab.v1', JSON.stringify(st));
      return iso;
    });
    await page.goto(url + '#/today');
    await page.reload();
    await page.waitForSelector('.tg-day button[data-action=mealCheck]');
    await page.waitForTimeout(1500); // debounced sync
    const lastSet = async () => (await page.evaluate(() => window.__alarm.set.at(-1)));
    const ringing = (set) => set.alarms.filter((x) => x.kind === 'meal' && (x.only ? x.only === today : !(x.skip || []).includes(today))).map((x) => x.route).sort();
    const before = await lastSet();
    if ((before.logged || []).length) errors.push('nothing is logged yet, but the phone was told: ' + JSON.stringify(before.logged));
    const slot = await page.getAttribute('.tg-day button[data-action=mealCheck] >> nth=0', 'data-slot');
    const route = `#/today/log/${slot}`;
    if (!ringing(before).includes(route)) errors.push(`${slot} should have an alarm today before it is logged: ${ringing(before).join()}`);
    await page.click('.tg-day button[data-action=mealCheck] >> nth=0');
    await page.waitForTimeout(1500);
    const after = await lastSet();
    if (JSON.stringify(after.logged) !== JSON.stringify([route])) errors.push('the phone should be told which meal is logged: ' + JSON.stringify(after.logged));
    if (ringing(after).includes(route)) errors.push(`${slot} is logged, so its alarm should not ring today: ` + JSON.stringify(after.alarms.filter((x) => x.route === route)));
    if (ringing(after).length !== ringing(before).length - 1) errors.push(`only the logged meal's alarm should go: ${ringing(before).join()} → ${ringing(after).join()}`);
    const weekly = after.alarms.find((x) => x.route === route && !x.only);
    if (!weekly || weekly.days.length !== 7) errors.push('the logged meal keeps its alarm on the other days: ' + JSON.stringify(weekly));
    // The alarms page says why there is no chime (the list shows this morning only before noon)
    await page.goto(url + '#/settings/alarms');
    await page.waitForSelector('.al-mornings li');
    if (new Date().getHours() < 12 && !/is logged, so no chime/.test(await page.textContent('.al-mornings li >> nth=0'))) errors.push('the morning list should say the logged meal has no chime: ' + (await page.textContent('.al-mornings li >> nth=0')));
    // Clearing the log brings the alarm back
    await page.goto(url + '#/today');
    await page.waitForSelector('.tg-day button[data-action=mealCheck]');
    await page.click(`.tg-day button[data-action=mealCheck][data-slot=${slot}]`);
    await page.waitForTimeout(1500);
    const cleared = await lastSet();
    if ((cleared.logged || []).length || !ringing(cleared).includes(route)) errors.push('clearing the log should bring the alarm back: ' + JSON.stringify(cleared.logged));
  }

  await browser.close();
  if (errors.length) {
    console.error(errors.join('\n'));
    process.exit(1);
  }
  console.log('alarms ok');
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
