// Plan tomorrow, step by step, with a mock of the native HabitAlarm plugin (as in alarms.cjs):
// how today went → habits (remove, undo, add, swap) → meals (lunchbox, eating out + what to be mindful
// of, a time for tomorrow only) → movement (when, where, what to get ready) → what if (an if-then
// plan) → tomorrow's alarm → the summary with tonight's checklist. Then: the alarms the phone was given, where "Log it" and "Plan tomorrow"
// lead, and how the plan shows up on the day itself.
// Usage: node tests/plan.cjs [url-of-www/index.html] [screenshotDir]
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
  const snap = async (name, full = true) => {
    if (!shots) return;
    await page.waitForTimeout(900);
    await page.screenshot({ path: `${shots}/${name}.png`, fullPage: full });
  };
  const state = () => page.evaluate(() => JSON.parse(localStorage.getItem('habitlab.v1')));
  await page.addInitScript(() => {
    const a = (window.__alarm = { set: [], listeners: {} });
    const ln = { checkPermissions: async () => ({ display: 'granted' }), requestPermissions: async () => ({ display: 'granted' }), createChannel: async () => {}, schedule: async () => {}, getPending: async () => ({ notifications: [] }), cancel: async () => {}, addListener: () => ({ remove() {} }) };
    const habitAlarm = {
      setAlarms: async (o) => (a.set.push(JSON.parse(JSON.stringify(o))), { exact: true, notifications: true, fullScreen: true, overlay: true, next: 0, count: o.alarms.length }),
      getStatus: async () => ({ exact: !window.__noExact, notifications: true, fullScreen: true, overlay: true, next: 0, count: 0 }),
      openSettings: async () => {},
      consumeRoute: async () => ({ route: null, message: null }),
      addListener: (ev, cb) => ((a.listeners[ev] = cb), { remove() {} }),
    };
    const prefs = { get: async ({ key }) => ({ value: sessionStorage.getItem('prefs:' + key) }), set: async ({ key, value }) => void sessionStorage.setItem('prefs:' + key, value) };
    window.Capacitor = { isNativePlatform: () => true, Plugins: { LocalNotifications: ln, Preferences: prefs, HabitAlarm: habitAlarm } };
  });
  await page.goto(url);
  await page.click('text=Explore with demo data');
  await page.waitForSelector('text=demo data');
  await page.addLocatorHandler(page.locator('.modal-wrap'), async () => page.click('.modal-wrap button >> nth=-1'));
  // Meal alarms and the wind-down on, so the phone gets alarms that follow the plan
  await page.evaluate(() => {
    const s = JSON.parse(localStorage.getItem('habitlab.v1'));
    s.alarms = { ...s.alarms, meals: { on: true, style: 'ring' }, wind: { on: true } };
    localStorage.setItem('habitlab.v1', JSON.stringify(s));
  });
  await page.reload();
  await page.waitForSelector('.tg-hero');
  const today = await page.evaluate(() => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; });

  // ---------- 1. Today ----------
  await page.goto(url + '#/plan');
  await page.waitForSelector('.pm-steps');
  const date = await page.getAttribute('.pm', 'data-date'); // the day being planned
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || date < today) errors.push('plan date: ' + date);
  if ((await page.locator('.pm-step').count()) !== 6) errors.push('six steps expected');
  if (!/Step 1 of 6/i.test(await page.textContent('.pm-count'))) errors.push('step counter');
  if ((await page.getAttribute('.pm-step.on', 'href')) !== '#/plan/today') errors.push('the plan should open on how today went');
  await page.click('button[data-action=ritRate][data-v="4"]');
  await page.waitForSelector('.rit-face.on[data-v="4"]');
  // Three questions end the day; each is optional (one answered here)
  if ((await page.locator('.rit-three textarea[data-rit-answer]').count()) !== 3) errors.push('three evening questions expected');
  await page.fill('textarea[data-rit-answer=good]', 'prepped lunch');
  await snap('p0-today');
  await page.click('.pm-bar .btn.primary');

  // ---------- 2. Habits ----------
  await page.waitForSelector('.pm-habit');
  if (!/Step 2 of 6/i.test(await page.textContent('.pm-count'))) errors.push('habits should be step 2');
  const before = (await state()).habits.active.map((a) => a.id);
  if ((await page.locator('.pm-habit').count()) !== before.length || before.length !== 3) errors.push('habits listed: ' + before.join());
  await snap('p1-habits');
  // Remove one, change your mind (Undo), then really remove it
  await page.click('[data-action=planHabitRemove] >> nth=0');
  await page.waitForFunction(() => document.querySelectorAll('.pm-habit').length === 2);
  await page.click('.toast button');
  await page.waitForFunction(() => document.querySelectorAll('.pm-habit').length === 3);
  await page.click('[data-action=planHabitRemove] >> nth=0');
  await page.waitForFunction(() => document.querySelectorAll('.pm-habit').length === 2);
  // Add one from the suggestions
  await page.click('[data-action=planHabitOpen]');
  await page.waitForSelector('.sheet.open [data-action=planHabitAdd]');
  const added = await page.getAttribute('.sheet.open [data-action=planHabitAdd] >> nth=0', 'data-id');
  await snap('p1b-add-habit', false);
  await page.click('.sheet.open [data-action=planHabitAdd] >> nth=0');
  await page.waitForFunction(() => document.querySelectorAll('.pm-habit').length === 3);
  if (!(await state()).habits.active.some((a) => a.id === added)) errors.push('added habit not active: ' + added);
  // All three slots in use: adding another asks which one makes room
  await page.waitForFunction(() => !document.querySelector('.sheet'));
  await page.click('[data-action=planHabitOpen]');
  await page.waitForSelector('.sheet.open [data-action=planHabitAdd]');
  const swapped = await page.getAttribute('.sheet.open [data-action=planHabitAdd] >> nth=0', 'data-id');
  await page.click('.sheet.open [data-action=planHabitAdd] >> nth=0');
  await page.waitForSelector('.sheet.open [data-action=swapHabit]');
  await page.click('.sheet.open [data-action=swapHabit] >> nth=0');
  await page.waitForFunction((id) => JSON.parse(localStorage.getItem('habitlab.v1')).habits.active.some((a) => a.id === id), swapped);
  if ((await state()).habits.active.length !== 3) errors.push('a swap should keep three habits');
  await page.waitForFunction(() => !document.querySelector('.sheet'));
  await page.click('.pm-bar .btn.primary');

  // ---------- 3. Meals ----------
  await page.waitForSelector('.pm-meal');
  if (!/Step 3 of 6/i.test(await page.textContent('.pm-count'))) errors.push('meals should be step 3');
  if ((await page.locator('.pm-meal').count()) < 3) errors.push('tomorrow’s meals not listed');
  if (await page.locator('.prep-item').count()) errors.push('nothing to prepare before any choice is made');
  // Lunch from a lunchbox → reminders to pack it and to put the bag by the fridge
  await page.click('[data-action=planHow][data-slot=lunch][data-how=packed]');
  await page.waitForSelector('.prep-item:has-text("Pack your lunchbox")');
  if (!(await page.locator('.prep-item:has-text("bag next to the fridge")').count())) errors.push('lunchbox: the bag reminder is missing');
  if ((await page.getAttribute('[data-action=planHow][data-slot=lunch][data-how=packed]', 'aria-checked')) !== 'true') errors.push('choice not marked');
  // Dinner out → asked what to be mindful of; an idea fills it, typing replaces it
  await page.click('[data-action=planHow][data-slot=dinner][data-how=out]');
  await page.waitForSelector('#pm-mind-dinner');
  await page.click('[data-action=planMindfulIdea][data-slot=dinner] >> nth=0');
  await page.waitForFunction(() => document.querySelector('#pm-mind-dinner')?.value.length > 5);
  await page.fill('#pm-mind-dinner', 'Stop when I’m comfortably full');
  await page.locator('#pm-mind-dinner').dispatchEvent('change');
  // Breakfast prepped; then back at home again (a changed mind leaves no reminder behind)
  await page.click('[data-action=planHow][data-slot=breakfast][data-how=prepped]');
  await page.waitForSelector('.prep-item:has-text("is made and in the fridge")');
  await page.click('[data-action=planHow][data-slot=breakfast][data-how=home]');
  await page.waitForFunction(() => !document.querySelector('.prep-item[data-id^="meal:breakfast"]'));
  // A snack is at home or comes along: no "eating out"
  const snackSlot = await page.evaluate(() => document.querySelector('[data-action=planHow][data-slot^=snack]')?.dataset.slot || '');
  if (snackSlot && (await page.locator(`[data-action=planHow][data-slot=${snackSlot}]`).count()) !== 2) errors.push('a snack should have two choices');
  // Lunch at 13:30 tomorrow only
  await page.fill('#pm-time-lunch', '13:30');
  await page.locator('#pm-time-lunch').dispatchEvent('change');
  await page.waitForSelector('.pm-usual');
  await page.click('[data-action=planMealTimeReset]');
  await page.waitForFunction(() => !document.querySelector('.pm-usual'));
  if ((await state()).mealTimes?.[date]?.lunch) errors.push('reset should clear the time for tomorrow');
  await page.fill('#pm-time-lunch', '13:30');
  await page.locator('#pm-time-lunch').dispatchEvent('change');
  await page.waitForSelector('.pm-usual');
  // Tick one reminder
  await page.click('.prep-item:has-text("Pack your lunchbox")');
  await page.waitForSelector('.prep-item.done:has-text("Pack your lunchbox")');
  {
    const st0 = await state();
    const p = st0.dayPlans[date];
    // The time is kept with the app's other moved meal times, so Today, the calendar and the alarms all follow it
    if (st0.mealTimes?.[date]?.lunch !== '13:30') errors.push('lunch time for tomorrow not saved: ' + JSON.stringify(st0.mealTimes));
    if (p.how.lunch !== 'packed' || p.how.dinner !== 'out' || p.how.breakfast) errors.push('meal choices not saved: ' + JSON.stringify(p));
    if (p.mindful.dinner !== 'Stop when I’m comfortably full') errors.push('mindful note not saved: ' + JSON.stringify(p.mindful));
    if (!p.prep['meal:lunch:pack']) errors.push('ticked reminder not saved');
    const order = await page.$$eval('input.pm-time', (els) => els.map((e) => e.value));
    if ([...order].sort().join() !== order.join()) errors.push('meals should stay in time order: ' + order.join());
  }
  await snap('p2-meals');
  await page.click('.pm-bar .btn.primary');

  // ---------- 4. Move ----------
  await page.waitForFunction(() => /Step 4 of 6/i.test(document.querySelector('.pm-count')?.textContent || ''));
  if (await page.locator('form[data-form=planSetWhen]').count()) {
    if (!(await page.locator('.pm-move .prep-item').count())) errors.push('a planned session should come with something to get ready');
    await page.fill('form[data-form=planSetWhen] >> nth=0 >> input[name=time]', '18:00');
    await page.fill('form[data-form=planSetWhen] >> nth=0 >> input[name=place]', 'Living room');
    await page.click('form[data-form=planSetWhen] >> nth=0 >> button');
    await page.waitForSelector('.plan-set:has-text("18:00 · Living room")');
    await page.click('.pm-move .prep-item >> nth=0');
    await page.waitForSelector('.pm-move .prep-item.done');
  } else {
    // A rest day is simply a rest day
    await page.waitForSelector('.pm-rest:has-text("Rest day on the plan")');
    if (await page.locator('.pm-move .prep-item').count()) errors.push('a rest day needs no preparation');
  }
  await snap('p3-move');
  await page.click('.pm-bar .btn.primary');

  // ---------- 5. What if ----------
  await page.waitForSelector('button[data-action=ritSit]');
  if (!/Step 5 of 6/i.test(await page.textContent('.pm-count'))) errors.push('what-if should be step 5');
  // Eating out was planned with dinner itself, so it isn't asked again here
  if (await page.locator('button[data-action=ritSit][data-k=out]').count()) errors.push('eating out should not be asked twice');
  await page.click('button[data-action=ritSit][data-k=late]');
  await page.click('button[data-action=ritPlan][data-k=late] >> nth=1');
  await page.waitForSelector('.rit-plan.on');
  await snap('p4-whatif');
  await page.click('.pm-bar .btn.primary');

  // ---------- 6. Alarm ----------
  await page.waitForSelector('.pm-night');
  if (!(await page.locator('.pm-night-off').count())) errors.push('no alarm is set yet: the step should say so');
  if (await page.locator('.pm-bar [href^="#/plan/"].btn.primary').count()) errors.push('the last step should end the plan, not lead to another step');
  await page.fill('#pm-wake', '06:10');
  await page.click('.pm-night-btn');
  await page.waitForSelector('input.pm-night-time');
  if ((await page.inputValue('input.pm-night-time')) !== '06:10') errors.push('alarm time not shown');
  // Change it with the big time; still one alarm, for that date only
  await page.fill('input.pm-night-time', '06:20');
  await page.locator('input.pm-night-time').dispatchEvent('change');
  await page.waitForFunction(() => JSON.parse(localStorage.getItem('habitlab.v1')).alarms.wake.list.some((w) => w.time === '06:20'));
  {
    const list = (await state()).alarms.wake.list;
    if (list.length !== 1 || list[0].date !== date || list[0].days.length || !list[0].on) errors.push('tomorrow’s alarm should be one one-time alarm: ' + JSON.stringify(list));
  }
  if (!/sleep/.test(await page.textContent('.pm-sleep'))) errors.push('the sleep you’d get should be shown');
  // No alarm after all … and set it again
  await page.click('[data-action=planWakeOff]');
  await page.waitForSelector('.pm-night-off');
  if ((await state()).alarms.wake.list.length) errors.push('"No alarm tomorrow" should remove the one-time alarm');
  await page.fill('#pm-wake', '06:20');
  await page.click('.pm-night-btn');
  await page.waitForSelector('input.pm-night-time');
  await snap('p4-alarm');
  // The phone won't allow exact alarms: the step says so
  await page.evaluate(() => (window.__noExact = true));
  await page.goto(url + '#/plan/move');
  await page.goto(url + '#/plan/wake');
  await page.waitForSelector('#pm-alarm-status .notice.warn');
  await page.evaluate(() => (window.__noExact = false));

  // ---------- Done ----------
  const xpBefore = await page.evaluate(() => Number(document.querySelector('.xp-chip')?.getAttribute('aria-label').match(/(\d+) XP/)?.[1] || 0));
  await page.click('[data-action=planDone]');
  await page.waitForSelector('.pm-done h1:has-text("Tomorrow is planned")');
  {
    const s = await state();
    if (s.flags.planned !== date) errors.push('planned flag: ' + s.flags.planned);
    if (s.planned?.[today] !== date) errors.push('the evening should be recorded: ' + JSON.stringify(s.planned));
    if (s.reflect?.[today]?.rate !== 4 || s.reflect[today].good !== 'prepped lunch') errors.push('how today went should be saved: ' + JSON.stringify(s.reflect));
    const plans = s.ritual?.[date]?.plans || [];
    if (plans.length !== 1 || plans[0].sit !== 'late' || !/freezer/.test(plans[0].text)) errors.push('the if-then plan should be saved: ' + JSON.stringify(s.ritual));
    const xpAfter = await page.evaluate(() => Number(document.querySelector('.xp-chip')?.getAttribute('aria-label').match(/(\d+) XP/)?.[1] || 0));
    if (xpAfter - xpBefore !== 10) errors.push(`planning should earn 10 XP, got ${xpAfter - xpBefore}`);
  }
  if (!(await page.locator('.pm-glance li:has-text("Wake up"):has-text("06:20")').count())) errors.push('summary: wake-up missing');
  if (!(await page.locator('.pm-glance li:has-text("Lunch"):has-text("13:30")').count())) errors.push('summary: lunch at its new time missing');
  if (!(await page.locator('.pm-glance li:has-text("eating out"):has-text("comfortably full")').count())) errors.push('summary: eating-out note missing');
  if (!(await page.locator('.pm .rit-list li:has-text("freezer")').count())) errors.push('summary: the if-then plan is missing');
  await snap('p5-done');
  // Tonight's checklist: tick the rest → everything's ready
  const left = await page.locator('.prep-item:not(.done)').count();
  if (!left) errors.push('some reminders should still be open');
  for (let i = 0; i < left; i++) await page.click('.prep-item:not(.done) >> nth=0');
  await page.waitForSelector('.toast.show >> text=Everything’s ready');
  await page.waitForSelector('.notice.ok:has-text("All set")');
  // Planning again tonight earns nothing more; #/plan now opens the summary
  await page.goto(url + '#/plan/wake');
  await page.click('[data-action=planDone]');
  await page.waitForSelector('.pm-done');
  if (Object.keys((await state()).planned).length !== 1) errors.push('one evening, one entry');
  await page.goto(url + '#/today');
  await page.waitForSelector('.tg-hero');
  if (await page.locator('.plan-card').count()) errors.push('planned and everything ready: no plan card on Today');
  await page.goto(url + '#/plan');
  await page.waitForSelector('.pm-done');

  // ---------- What the phone was told ----------
  await page.waitForTimeout(1500); // debounced sync
  {
    const last = (await page.evaluate(() => window.__alarm.set)).at(-1);
    const by = Object.fromEntries((last?.alarms || []).map((x) => [x.id, x]));
    const wake = Object.values(by).find((x) => x.kind === 'wake');
    if (!wake || wake.only !== date || wake.hour !== 6 || wake.minute !== 20) errors.push('tomorrow’s alarm not sent to the phone: ' + JSON.stringify(wake));
    const lunch = by[`meal_lunch@${date}`];
    if (!lunch || lunch.hour !== 13 || lunch.minute !== 30 || lunch.only !== date) errors.push('lunch alarm should follow the plan: ' + JSON.stringify(lunch));
    else {
      if (lunch.action !== 'Log it' || lunch.route !== '#/today/log/lunch') errors.push('meal alarm should lead to its log: ' + JSON.stringify([lunch.action, lunch.route]));
      if (!/lunchbox/.test(lunch.body)) errors.push('lunch alarm should mention the lunchbox: ' + lunch.body);
    }
    const dinner = by[`meal_dinner@${date}`];
    if (!dinner || !/Your intention: Stop when I’m comfortably full\./.test(dinner.body)) errors.push('dinner alarm should carry the intention: ' + dinner?.body);
    for (const m of Object.values(by).filter((x) => x.kind === 'meal')) if (/is ready/i.test(m.label + m.body)) errors.push('no alarm may claim the meal is ready: ' + m.body);
    if (by.wind?.action !== 'Plan tomorrow' || by.wind?.route !== '#/plan') errors.push('wind-down should lead to the plan: ' + JSON.stringify(by.wind && [by.wind.action, by.wind.route]));
  }

  // ---------- Where the alarm buttons lead ----------
  // "Log it" on a meal alarm: Today, with that meal's log open
  await page.evaluate(() => window.__alarm.listeners.route({ route: '#/today/log/lunch' }));
  await page.waitForSelector('.sheet.open [data-action=sheetMealAte][data-slot=lunch]');
  if (!/#\/today$/.test(await page.evaluate(() => location.hash))) errors.push('the log address should be used once: ' + (await page.evaluate(() => location.hash)));
  await snap('p6-log-it', false);
  await page.click('.sheet.open [data-action=sheetMealAte]');
  await page.waitForFunction((d) => JSON.parse(localStorage.getItem('habitlab.v1')).mealLog[d]?.lunch?.status === 'ate', today);
  await page.waitForFunction(() => !document.querySelector('.sheet'));
  // A slot that isn't in today's plan: the sheet for adding something you ate
  await page.evaluate(() => window.__alarm.listeners.route({ route: '#/today/log/snack3' }));
  await page.waitForSelector('.sheet.open form[data-form=sheetExtra]');
  await page.click('.sheet.open [data-action=sheetClose]');
  await page.waitForFunction(() => !document.querySelector('.sheet'));
  // "Plan tomorrow" on the wind-down
  await page.evaluate(() => window.__alarm.listeners.route({ route: '#/plan' }));
  await page.waitForSelector('.pm-done');

  // ---------- The day itself: what you planned shows up where you need it ----------
  await page.evaluate(([from, to]) => {
    const s = JSON.parse(localStorage.getItem('habitlab.v1'));
    s.dayPlans[to] = s.dayPlans[from];
    s.mealTimes = { ...(s.mealTimes || {}), [to]: s.mealTimes?.[from] };
    s.ritual = { ...(s.ritual || {}), [to]: s.ritual?.[from] };
    s.mealLog[to] = {};
    delete s.flags.takeAck;
    localStorage.setItem('habitlab.v1', JSON.stringify(s));
  }, [date, today]);
  await page.goto(url + '#/today');
  await page.reload();
  await page.waitForSelector('.tg-hero');
  if (!(await page.locator('.k-meal:has-text("13:30"):has-text("Lunchbox")').count())) errors.push('Today: lunch should sit at 13:30 and say Lunchbox');
  if (!(await page.locator('.k-meal:has-text("Eating out"):has-text("comfortably full")').count())) errors.push('Today: dinner should show the eating-out intention');
  if (!(await page.locator('.rit-today .rit-keep:has-text("freezer")').count())) errors.push('Today: the if-then plan should be there to tick off');
  if (await page.evaluate(() => new Date().getHours() >= 4 && new Date().getHours() < 17)) {
    await page.waitForSelector('.take-card:has-text("Your lunchbox")');
    await page.click('[data-action=takeAck]');
    await page.waitForFunction(() => !document.querySelector('.take-card'));
  }
  await snap('p7-the-day');
  // Ticking a meal you ate out asks what you had, instead of logging the recipe you didn't eat
  await page.click('.k-meal:has-text("Eating out") .check');
  await page.waitForSelector('.sheet.open form[data-form=sheetMealOtherSave]');
  await page.click('.sheet.open [data-action=sheetMealBack]');
  await page.waitForSelector('.sheet.open .meal-plan-note:has-text("Your intention")');
  if (!/Log what I had/.test(await page.textContent('.sheet.open .actions-grid .btn.primary'))) errors.push('eating out: the main button should log what you had');
  await page.click('.sheet.open [data-action=sheetClose]');
  await page.waitForFunction(() => !document.querySelector('.sheet'));

  // ---------- Habits-only mode: the food step is left out ----------
  await page.evaluate(() => {
    const s = JSON.parse(localStorage.getItem('habitlab.v1'));
    s.profile.habitsOnly = true;
    s.flags.planned = '';
    localStorage.setItem('habitlab.v1', JSON.stringify(s));
  });
  await page.goto(url + '#/plan');
  await page.reload();
  await page.waitForSelector('.pm-steps');
  if ((await page.locator('.pm-step').count()) !== 5 || (await page.locator('.pm-step[href="#/plan/meals"]').count())) errors.push('habits-only: five steps, no meals');
  // …and with no meals step, eating out is offered under "what if" again
  await page.goto(url + '#/plan/whatif');
  await page.waitForSelector('button[data-action=ritSit][data-k=out]');

  await browser.close();
  if (errors.length) {
    console.error(errors.join('\n'));
    process.exit(1);
  }
  console.log('plan ok');
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
