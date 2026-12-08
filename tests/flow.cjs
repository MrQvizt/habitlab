// Navigation audit: every screen is reachable from a tab within two taps, the long-term
// features hang off Progress, and screens without a tab light up the tab they belong to.
// Usage: node tests/flow.cjs [baseUrl] [screenshotDir]
const { chromium } = require('playwright');
const base = process.argv[2] || 'http://localhost:8765/';
const shots = process.argv[3] || null;

(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  await page.goto(base);
  await page.evaluate(() => localStorage.clear());
  await page.goto(base);
  await page.click('text=Explore with demo data first');
  await page.waitForSelector('.tg-hero');
  await page.addLocatorHandler(page.locator('.modal-wrap'), async () => page.click('.modal-wrap button >> nth=-1'));
  const tabs = ['today', 'calendar', 'meals', 'move', 'progress', 'you'];
  const linksOf = async (route) => {
    await page.goto(base + '#/' + route);
    await page.waitForTimeout(300);
    return page.evaluate(() => [...new Set([...document.querySelectorAll('main a[href^="#/"]')].filter((a) => !a.closest('.topbar')).map((a) => a.getAttribute('href').slice(2).split('/')[0]))]);
  };
  const one = new Set(tabs);
  for (const t of tabs) for (const l of await linksOf(t)) one.add(l);
  const two = new Set(one);
  for (const r of [...one]) if (!tabs.includes(r) && !['wrap', 'wake', 'learn'].includes(r)) for (const l of await linksOf(r)) two.add(l);
  for (const r of ['journey', 'body', 'rewards', 'checkin', 'learn', 'wrap', 'shopping', 'settings']) if (!two.has(r)) errors.push(`${r} is more than two taps from a tab`);
  const prog = await linksOf('progress');
  for (const r of ['journey', 'body', 'rewards', 'checkin', 'learn', 'wrap']) if (!prog.includes(r)) errors.push(`Progress hub does not link to ${r}`);
  // Tab highlighting for screens without their own tab
  for (const [route, tab] of [['journey', 'progress'], ['body', 'progress'], ['rewards', 'progress'], ['learn', 'progress'], ['shopping', 'planner'], ['calendar', 'planner'], ['habits', 'you'], ['settings', 'you']]) {
    await page.goto(base + '#/' + route);
    await page.waitForTimeout(200);
    const active = await page.evaluate(() => document.querySelector('.bottomnav a.active')?.getAttribute('href'));
    if (active !== '#/' + tab) errors.push(`${route}: expected ${tab} tab active, got ${active}`);
  }
  // Plan tab: remembers Schedule / Food / Move, and the switcher is on all three
  await page.goto(base + '#/meals');
  await page.waitForSelector('.plan-tabs a.on[href="#/meals"]');
  await page.goto(base + '#/planner');
  await page.waitForFunction(() => location.hash === '#/meals');
  // The top bar always has alarms and the inbox
  for (const href of ['#/settings/alarms', '#/inbox']) if (!(await page.locator(`.topbar a[href="${href}"]`).count())) errors.push(`top bar is missing ${href}`);
  // (+) opens one sheet with everything you can log
  await page.click('.bottomnav .tab-log');
  await page.waitForSelector('.sheet .ql-grid');
  for (const a of ['openExtra', 'openWeigh', 'quickActivity', 'quickHabits', 'calAdd']) if (!(await page.locator(`.sheet .ql-tile[data-action=${a}]`).count())) errors.push(`log sheet is missing ${a}`);
  // No step counting anywhere: only movement you set out to do counts
  if (await page.locator('.sheet [data-action=openSteps], .sheet .ql-tile:has-text("Steps")').count()) errors.push('the log sheet should not offer steps');
  await page.click('.sheet .ql-tile[data-action=openWeigh]');
  await page.waitForSelector('.sheet form[data-form=sheetWeigh]');
  await page.keyboard.press('Escape');
  // One Activity entry for any movement (no separate "walk" and "other activity")
  if (await page.locator('.ql-tile:has-text("Walk"), .ql-tile:has-text("Other activity")').count()) errors.push('log sheet should have one Activity tile');
  await page.click('.bottomnav .tab-log');
  await page.click('.sheet .ql-tile[data-action=quickActivity]');
  await page.fill('.sheet [data-act-other]', 'tenn');
  await page.click('.sheet .act-sug button >> nth=0');
  await page.click('.sheet .quick-chips button:has-text("45 min")');
  await page.click('.sheet .ql-days button >> nth=1');
  await page.click('.sheet form[data-form=quickActivitySave] button.primary');
  await page.waitForSelector('.toast.show >> text=45 min');
  const acts = await page.evaluate(() => { const s = JSON.parse(localStorage.getItem('habitlab.v1')); const d = new Date(Date.now() - 864e5); const k = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; return s.workouts.log[k] || []; });
  if (!acts.some((x) => /tennis/i.test(x.name || '') && x.minutes === 45)) errors.push('activity should be logged on the chosen day: ' + JSON.stringify(acts));
  // Habits from the Log sheet, including a day you forgot
  await page.click('.bottomnav .tab-log');
  await page.click('.sheet .ql-tile[data-action=quickHabits]');
  await page.click('.sheet .ql-days button >> nth=2');
  const hid = await page.getAttribute('.sheet .qh-row >> nth=0', 'data-id');
  if (await page.locator(`.sheet .qh-row.on[data-id="${hid}"]`).count()) {
    await page.click(`.sheet .qh-row[data-id="${hid}"]`); // already ticked in the demo: untick first
    await page.waitForSelector(`.sheet .qh-row:not(.on)[data-id="${hid}"]`);
  }
  await page.click(`.sheet .qh-row[data-id="${hid}"]`);
  await page.waitForSelector(`.sheet .qh-row.on[data-id="${hid}"]`);
  const ticked = await page.evaluate((id) => { const s = JSON.parse(localStorage.getItem('habitlab.v1')); const d = new Date(Date.now() - 2 * 864e5); const k = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; return !!s.habits.log[k]?.[id]; }, hid);
  if (!ticked) errors.push('a habit ticked for two days ago should be saved on that day');
  await page.keyboard.press('Escape');
  // A strength session in the calendar opens its preview with Start, Move day and Set time
  await page.goto(base + '#/calendar');
  await page.click('button[data-action=calView][data-v=month]');
  await page.click('.cm-item.plan:has-text("Str") >> nth=0');
  await page.waitForSelector('.sheet .pi-list li');
  for (const sel of ['[data-action=planStart]', '[data-action=openMoveItem]', '[data-action=calFromPlan]']) if (!(await page.locator(`.sheet ${sel}`).count())) errors.push(`plan sheet is missing ${sel}`);
  await page.click('.sheet [data-action=planStart]');
  await page.waitForFunction(() => /#\/move\/session\/[AB]/.test(location.hash));
  await page.goto(base + '#/today');
  // "N of M done" only counts what's ticked
  const counted = await page.evaluate(() => {
    const [done, total] = (document.querySelector('.day-count')?.textContent.match(/\d+/g) || []).map(Number);
    const ticked = [...document.querySelectorAll('.timeline-list > li.is-done')].filter((li) => li.querySelector('.check')).length;
    return { done, total, ticked };
  });
  if (counted.done !== counted.ticked) errors.push('day counter does not match ticked rows: ' + JSON.stringify(counted));
  // Progress ends on your weight: trend, chart, next milestone, one-tap weigh-in — below everything else
  await page.goto(base + '#/progress');
  await page.waitForSelector('.w-hero .w-big');
  // The chart is folded away until you ask for it
  if (await page.locator('.w-hero .trend-chart').isVisible()) errors.push('Progress: the weight chart should be folded away at first');
  if (!(await page.locator('.w-hero .w-tiles').isVisible()) || !(await page.locator('.w-hero .w-weigh').isVisible())) errors.push('Progress: the numbers and the weigh-in button should show without opening the chart');
  await page.click('.w-hero .w-chart > summary');
  await page.waitForSelector('.w-hero .w-chart[open] .trend-chart');
  const place = await page.evaluate(() => {
    const after = (a, b) => !!(a && b && (a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_PRECEDING)); // b comes before a
    const hero = document.querySelector('main .w-hero');
    const h2 = (t) => [...document.querySelectorAll('main h2')].find((h) => h.textContent.trim().startsWith(t));
    return { belowHub: after(hero, document.querySelector('main .hub-grid')), belowActivity: after(hero, h2('Active minutes')), belowCheckins: after(hero, h2('Check-in history')), weighInsBelowHero: after([...document.querySelectorAll('main summary')].find((x) => /All weigh-ins/.test(x.textContent)), hero) };
  });
  for (const [k, ok] of Object.entries(place)) if (!ok) errors.push('Progress: the weight card should sit at the bottom (' + k + ')');
  // …and says how far you are from your starting weight right now, next to what the smoothed trend says
  const change = await page.evaluate(() => {
    const s = JSON.parse(localStorage.getItem('habitlab.v1'));
    const last = s.weights[s.weights.length - 1];
    const pct = ((last.kg - s.profile.startWeightKg) / s.profile.startWeightKg) * 100;
    return { want: `${pct < 0 ? '−' : '+'}${Math.abs(pct).toFixed(1)}%`, now: document.querySelector('.w-hero .w-now')?.textContent || '', trend: document.querySelector('.w-hero .w-trend')?.textContent || '' };
  });
  if (!change.now.includes(change.want)) errors.push(`Progress: current change should read ${change.want}, got "${change.now}"`);
  if (!/^(Now|Latest) [−+]\d/.test(change.now)) errors.push('Progress: current change is not labelled: ' + change.now);
  if (!/^Trend −\d/.test(change.trend)) errors.push('Progress: trend change is not labelled: ' + change.trend);
  if (!(await page.locator('.w-hero .ms.next, .w-hero .ms.done').count())) errors.push('milestones missing on Progress');
  const yTicks = await page.$$eval('.w-hero .trend-chart text.axis', (t) => t.map((x) => Number(x.textContent)).filter((n) => !Number.isNaN(n)));
  if (Math.min(...yTicks) < 95) errors.push('chart axis should hug your weight, not stretch to a far goal: ' + yTicks.join(','));
  await page.click('.w-ranges button[data-value=all]');
  await page.waitForSelector('.w-ranges button.on[data-value=all]');
  if (!(await page.locator('.w-hero .trend-chart').isVisible())) errors.push('Progress: changing the range folded the chart away');
  // …and it stays as you left it while you look around, then folds again when you close it
  await page.goto(base + '#/today');
  await page.waitForSelector('.tg-hero');
  await page.goto(base + '#/progress');
  await page.waitForSelector('.w-hero .w-big');
  if (!(await page.locator('.w-hero .trend-chart').isVisible())) errors.push('Progress: the chart did not stay open after a visit to Today');
  await page.click('.w-hero .w-chart > summary');
  await page.waitForTimeout(200);
  if (await page.locator('.w-hero .trend-chart').isVisible()) errors.push('Progress: the chart did not fold away again');
  await page.click('.w-hero .w-weigh');
  await page.waitForSelector('.sheet form[data-form=sheetWeigh]');
  await page.keyboard.press('Escape');
  // Today: rings hero with your body right under it, then one "Your day" timeline (meals, habits, movement together)
  await page.goto(base + '#/today');
  await page.waitForSelector('.tg-day');
  const order = await page.evaluate(() => [...document.querySelectorAll('main .section-head h2')].map((h) => h.textContent));
  if (order.indexOf('Your body this week') < 0 || order.indexOf('Your day') < order.indexOf('Your body this week')) errors.push('Today: your body should sit under the rings, before Your day — ' + order.join(' > '));
  const underRings = await page.evaluate(() => document.querySelector('.rings-hero')?.nextElementSibling?.textContent || '');
  if (!/Your body this week/.test(underRings)) errors.push('Today: the body rings should come straight after the day rings');
  if (order.includes('Food') || order.includes('Habits')) errors.push('Today still has separate Food/Habits sections: ' + order.join(' > '));
  if ((await page.locator('.rings-hero .day-rings-svg .rf').count()) !== 3) errors.push('Today: three day rings expected');
  if ((await page.locator('.tl-now').count()) !== 1) errors.push('Today: exactly one Now line expected');
  // Habits sit next to the meal their cue names ("After I finish lunch" right after lunch)
  const seq = await page.$$eval('.timeline-list > li', (els) => els.map((e) => e.className.includes('k-meal') ? 'meal:' + e.querySelector('.over').textContent : e.className.includes('k-habit') ? 'habit:' + e.querySelector('.title').textContent : e.className));
  const lunch = seq.findIndex((x) => /LUNCH|Lunch/.test(x));
  const walk = seq.findIndex((x) => /10-minute walk after a meal/.test(x));
  if (walk >= 0 && lunch >= 0 && walk < lunch) errors.push('after-lunch habit placed before lunch: ' + seq.join(' | '));
  // Ticking every meal closes the Eat ring and celebrates
  const eatBefore = await page.textContent('.ring-leg:nth-child(1)');
  for (let i = 0; i < 8; i++) {
    const open = page.locator('.tg-day button[data-action=mealCheck]:not(.on)');
    if (!(await open.count())) break;
    await open.first().click();
    await page.waitForTimeout(120);
    if (await page.locator('.sheet').count()) await page.keyboard.press('Escape');
    await page.waitForTimeout(250);
  }
  const eatAfter = await page.textContent('.ring-leg:nth-child(1)');
  if (!/✓/.test(eatAfter)) errors.push(`Eat ring did not close: ${eatBefore} → ${eatAfter}`);
  if (!/ring closed/.test((await page.locator('.ring-banner').textContent().catch(() => '')) || '')) errors.push('no "ring closed" celebration');
  // No step tracking: the Move ring never mentions steps, and logged steps don't close it
  await page.evaluate(() => {
    const st = JSON.parse(localStorage.getItem('habitlab.v1'));
    const d = new Date();
    const t = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    st.steps = { [t]: 50000 }; // old saved steps (from an earlier version) are ignored
    st.workouts.log[t] = [];
    localStorage.setItem('habitlab.v1', JSON.stringify(st));
  });
  await page.reload();
  await page.waitForSelector('.ring-leg');
  const moveLeg = await page.textContent('.ring-leg:nth-child(2)');
  if (/step/i.test(moveLeg)) errors.push('Move ring still shows steps: ' + moveLeg);
  if (!/Rest day/.test(moveLeg) && /✓/.test(moveLeg)) errors.push('steps closed the Move ring: ' + moveLeg);
  // Craving SOS: this morning's reasons, a short tool, how it feels after; never shows food
  await page.evaluate(() => {
    const st = JSON.parse(localStorage.getItem('habitlab.v1'));
    const d = new Date();
    st.reasons = { date: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`, values: ['family', 'Freedom'], other: '' };
    localStorage.setItem('habitlab.v1', JSON.stringify(st));
  });
  await page.goto(base + '#/today');
  await page.reload();
  await page.click('.bottomnav .tab-log');
  await page.click('.sheet [data-href="#/sos"]');
  await page.waitForSelector('.sos-tools');
  if (!/This morning you said/.test(await page.textContent('.sos-hero')) || !/the people you love and freedom/.test(await page.textContent('.sos-hero'))) errors.push('SOS should show this morning’s reasons: ' + (await page.textContent('.sos-hero')));
  const sosText = (await page.textContent('main')).toLowerCase();
  for (const w of ['chocolate', 'pizza', 'sweets', 'crisps', 'soda', 'cake']) if (sosText.includes(w)) errors.push(`SOS screen mentions "${w}"`);
  if ((await page.locator('.sos-tool').count()) < 6) errors.push('SOS tools missing');
  await page.click('.sos-tool[data-tool=puzzle]');
  await page.waitForSelector('.sos-puzzle');
  if ((await page.locator('.sos-tile:not(.blank)').count()) !== 8) errors.push('puzzle tiles');
  const t1 = await page.textContent('[data-timer]');
  await page.waitForTimeout(1300);
  if ((await page.textContent('[data-timer]')) === t1) errors.push('SOS timer not counting down');
  await page.click('button[data-action=sosDone]');
  await page.click('button[data-action=sosResult][data-v=gone]');
  await page.waitForSelector('text=You rode it out');
  const cr = await page.evaluate(() => Object.values(JSON.parse(localStorage.getItem('habitlab.v1')).cravings || {}).flat());
  if (!cr.some((c) => c.tool === 'puzzle' && c.result === 'gone')) errors.push('craving not logged: ' + JSON.stringify(cr));
  // Leaving and coming back starts fresh
  await page.goto(base + '#/today');
  await page.goto(base + '#/sos');
  await page.waitForSelector('.sos-tools');
  if (await page.locator('.sos-tool[data-tool=picture]').count()) errors.push('Picture a place should be gone');
  // Craving check-in: answer every question (high), get a ranked result with a fact and suggestions
  await page.click('.sos-tool[data-tool=quiz]');
  for (let k = 0; k < 15 && !(await page.locator('.quiz-res').count()); k++) {
    if (await page.locator('.quiz-n').count()) await page.click('.quiz-n[data-v="8"]');
    else if (await page.locator('.quiz-opts button').count()) await page.click('.quiz-opts button >> nth=-1');
    else if (await page.locator('.quiz-chip').count()) {
      await page.click('.quiz-chip >> nth=0');
      await page.click('button[data-action=quizFinish]');
    }
  }
  if (!(await page.locator('.quiz-res').count())) errors.push('check-in never reached a result');
  else {
    const qt = await page.textContent('.quiz-res');
    if (!/Did you know/.test(qt)) errors.push('check-in result has no fact');
    if ((await page.locator('.quiz-res .sos-tools > *').count()) < 2) errors.push('check-in should suggest at least two things');
    if ((await page.locator('.quiz-bar').count()) < 3) errors.push('check-in should rank what it found');
    for (const w of ['chocolate', 'pizza', 'sweets', 'crisps', 'soda', 'cake', 'burger']) if (qt.toLowerCase().includes(w)) errors.push(`check-in mentions "${w}"`);
    await page.click('button[data-action=quizDone]');
    await page.click('button[data-action=sosResult][data-v=weaker]');
    const q = await page.evaluate(() => Object.values(JSON.parse(localStorage.getItem('habitlab.v1')).cravings || {}).flat().find((c) => c.tool === 'quiz'));
    if (!q || !q.cause) errors.push('check-in not logged with its cause: ' + JSON.stringify(q));
  }
  await page.goto(base + '#/today');
  await page.goto(base + '#/sos');
  await page.waitForSelector('.sos-tools');
  // Catch your reasons: only positive words fall; tapping or dragging one to the plant catches it
  await page.click('.sos-tool[data-tool=sort]');
  // Words keep moving, so act on the highest one, wherever it is right now.
  const topBox = async (sel) => {
    await page.waitForFunction((s) => {
      const top = document.querySelector('[data-arena]').getBoundingClientRect().top + 10;
      return [...document.querySelectorAll(s)].some((e) => e.getBoundingClientRect().top > top);
    }, sel, { timeout: 15000 });
    return page.evaluate((s) => {
      const top = document.querySelector('[data-arena]').getBoundingClientRect().top + 10;
      const r = [...document.querySelectorAll(s)].map((e) => e.getBoundingClientRect()).filter((x) => x.top > top).sort((a, b) => a.top - b.top)[0];
      return { x: r.left, y: r.top, width: r.width, height: r.height };
    }, sel);
  };
  {
    const bb = await topBox('.sos-word:not([disabled])');
    await page.mouse.click(bb.x + bb.width / 2, bb.y + bb.height / 2);
  }
  await page.waitForTimeout(300);
  const score1 = Number(await page.textContent('[data-score]'));
  if (!(score1 >= 10)) errors.push('tapping a word should score points: ' + score1);
  {
    const bb = await topBox('.sos-word:not([disabled])');
    const plant = await page.locator('[data-zone=plant]').boundingBox();
    await page.mouse.move(bb.x + 10, bb.y + 10);
    await page.mouse.down();
    await page.mouse.move(plant.x + plant.width / 2, plant.y + 10, { steps: 6 });
    await page.mouse.up();
  }
  const score2 = Number(await page.textContent('[data-score]'));
  if (!(score2 > score1)) errors.push(`dragging a word to the plant should score points: ${score1} → ${score2}`);
  if (await page.locator('[data-zone=bin], .sos-word.excuse').count()) errors.push('the game should have no bin and no negative words');
  const gameText = (await page.textContent('main')).toLowerCase();
  for (const w of ['chocolate', 'pizza', 'sweets', 'crisps', 'soda', 'cake', 'burger', 'just this once', 'deserve it']) if (gameText.includes(w)) errors.push(`Catch your reasons mentions "${w}"`);
  await page.click('button[data-action=sosDone]');
  if (!/⭐ \d+/.test(await page.textContent('main'))) errors.push('the score should be shown afterwards');
  if (!/New best!/.test(await page.textContent('main'))) errors.push('a first round should be a new best');
  const best = await page.evaluate(() => JSON.parse(localStorage.getItem('habitlab.v1')).game.sosBest);
  if (best !== score2 && !(best > score2)) errors.push('best score not saved: ' + best);
  // Slow breathing and eyes closed have a speaker button
  await page.goto(base + '#/today');
  await page.goto(base + '#/sos');
  await page.click('.sos-tool[data-tool=breathe]');
  await page.click('button[data-action=sosSound]');
  if ((await page.getAttribute('button[data-action=sosSound]', 'aria-pressed')) !== 'false') errors.push('speaker button should mute');
  await page.click('button[data-action=sosSound]');
  await page.goto(base + '#/today');
  await page.goto(base + '#/sos');
  await page.waitForSelector('.sos-tools');
  await page.goto(base + '#/today');
  await page.waitForSelector('.tg-hero');
  // Forgot to log yesterday: step back on Today, tick a meal and a habit → saved to yesterday, not today
  const ymd = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const yday = ymd(new Date(Date.now() - 864e5));
  await page.evaluate((y) => {
    const st = JSON.parse(localStorage.getItem('habitlab.v1'));
    delete st.mealLog[y];
    delete st.habits.log[y];
    localStorage.setItem('habitlab.v1', JSON.stringify(st));
  }, yday);
  await page.goto(base + '#/today');
  await page.reload();
  await page.waitForSelector('.day-nav');
  await page.click('.day-nav a[aria-label="Previous day"]');
  await page.waitForSelector('.past-day');
  if (!/Yesterday/.test(await page.textContent('.day-nav-label'))) errors.push('day nav label: ' + (await page.textContent('.day-nav-label')));
  await page.click('.tg-day button[data-action=mealCheck] >> nth=0');
  await page.waitForTimeout(300);
  await page.click('.tg-day button[data-action=habitCheck] >> nth=0');
  await page.waitForTimeout(300);
  const back = await page.evaluate((y) => JSON.parse(localStorage.getItem('habitlab.v1')), yday);
  if (!Object.keys(back.mealLog[yday] || {}).length) errors.push('meal ticked on yesterday not saved to yesterday');
  if (!Object.keys(back.habits.log[yday] || {}).length) errors.push('habit ticked on yesterday not saved to yesterday');
  // Up to 7 days back; not into the future
  await page.goto(base + '#/today/' + ymd(new Date(Date.now() - 7 * 864e5)));
  // (wait for the new day to render — the previous past day's banner is already on screen)
  await page.waitForSelector('.day-nav [aria-label="Previous day"][aria-disabled=true]', { timeout: 5000 }).catch(() => errors.push('should stop at 7 days back'));
  await page.goto(base + '#/today/' + ymd(new Date(Date.now() + 864e5)));
  await page.waitForSelector('.tg-hero');
  if (await page.locator('.past-day').count()) errors.push('future date should show today');
  // Leaving Today resets: the weigh-in sheet elsewhere defaults to today
  await page.goto(base + '#/today/' + yday);
  await page.waitForSelector('.past-day');
  await page.goto(base + '#/progress');
  await page.goto(base + '#/today');
  await page.waitForSelector('.tg-hero');
  if (await page.locator('.past-day').count()) errors.push('Today should open on today again');

  // Lapsed user: nothing logged for 4 days → a kind welcome-back card, dismissible for today
  await page.evaluate(() => {
    const st = JSON.parse(localStorage.getItem('habitlab.v1'));
    const cut = new Date(Date.now() - 4 * 864e5).toISOString().slice(0, 10);
    for (const m of [st.mealLog, st.habits.log, st.workouts.log]) for (const d of Object.keys(m)) if (d > cut) delete m[d];
    st.weights = st.weights.filter((w) => w.date <= cut);
    localStorage.setItem('habitlab.v1', JSON.stringify(st));
  });
  await page.reload();
  await page.waitForSelector('.tg-hero');
  if (!/Welcome back/.test((await page.locator('.welcome-back').textContent().catch(() => '')) || '')) errors.push('no welcome-back card after 4 days away');
  else {
    await page.click('[data-action=freshStart]');
    if (await page.locator('.welcome-back').count()) errors.push('welcome-back card did not dismiss');
  }
  // One long-term meter per body part: Rewards shows levels (no separate medal counts)
  await page.goto(base + '#/rewards');
  await page.waitForSelector('.medal-wall');
  if (!/Body levels/.test(await page.textContent('main'))) errors.push('Rewards should show body levels');
  if (/to gold|to silver/.test(await page.textContent('main'))) errors.push('old medal counts still shown');
  // Progress: no duplicate milestones card; hub first
  await page.goto(base + '#/progress');
  await page.waitForSelector('.hub-grid');
  if (await page.locator('main h2:text-is("Milestones")').count()) errors.push('duplicate Milestones card on Progress');
  if (shots) await page.screenshot({ path: `${shots}/flow-progress.png`, fullPage: true });
  // Only last week's wrap is collectable; older wraps are view-only
  const older = await page.evaluate(() => { const d = new Date(); d.setDate(d.getDate() - ((d.getDay() + 6) % 7) - 14); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; });
  await page.goto(base + '#/wrap/' + older);
  await page.waitForSelector('.wrap-story');
  for (let k = 0; k < 15 && (await page.locator('.w-tap.right').count()); k++) await page.keyboard.press('ArrowRight');
  if (await page.locator('[data-action=wrapClaim]').count()) errors.push('an older wrap offers XP');
  await page.keyboard.press('Escape');
  await page.waitForSelector('.tg-hero');
  // Settings: day, alarms and reminders sit together and point at each other
  await page.goto(base + '#/settings');
  await page.waitForSelector('main a[href="#/settings/profile"]');
  const hubOrder = await page.evaluate(() => [...document.querySelectorAll('main a[href^="#/settings/"]')].filter((a) => !a.closest('.topbar')).map((a) => a.getAttribute('href').split('/').pop()));
  const i = (k) => hubOrder.indexOf(k);
  if (!(i('alarms') === i('day') + 1 && i('reminders') === i('alarms') + 1)) errors.push('settings order: ' + hubOrder.join(','));
  if (!(await linksOf('settings/reminders')).includes('settings')) errors.push('reminders page');
  await page.goto(base + '#/settings/reminders');
  await page.waitForSelector('form[data-form=reminders]');
  if (!(await page.locator('main a[href="#/settings/alarms"]').count())) errors.push('Reminders should point to Alarms');
  await page.goto(base + '#/settings/alarms');
  await page.waitForSelector('.al-time');
  if (!(await page.locator('main a[href="#/settings/reminders"]').count())) errors.push('Alarms should point to Reminders');
  // Week start: switch to Sunday and check every weekly view follows
  await page.goto(base + '#/settings/day');
  await page.waitForSelector('[data-change=weekStartSet]');
  await page.selectOption('[data-change=weekStartSet]', '6');
  await page.waitForSelector('.week-strip span.first:text-is("Sun")');
  const st = await page.evaluate(() => JSON.parse(localStorage.getItem('habitlab.v1')));
  if (st.prefs.weekStart !== 6) errors.push('week start not saved');
  if (Number(st.reminders.checkinDay) !== 5) errors.push('check-in reminder should move to Saturday, got ' + st.reminders.checkinDay);
  if (shots) await page.screenshot({ path: `${shots}/flow-week.png` });
  await page.goto(base + '#/meals');
  await page.waitForSelector('.daytabs a');
  const dayTabs = await page.$$eval('.daytabs a', (as) => as.map((a) => a.textContent.slice(0, 3)));
  if (dayTabs[0] !== 'Sun' || dayTabs[6] !== 'Sat') errors.push('meal tabs order: ' + dayTabs.join(','));
  if ((await page.$$('.daytabs a.on')).length !== 1) errors.push('exactly one meal tab selected');
  await page.goto(base + '#/move');
  // Move: one list of this week's sessions (Start / Done / Move), no separate week strip
  await page.waitForSelector('.session-list');
  if (await page.locator('main .week').count()) errors.push('Move should not repeat the calendar as a week strip');
  if (!(await page.locator('.session-row a[href^="#/move/session/"], .session-row .tag').count())) errors.push('strength sessions should have Start (or show Done)');
  // Your own habit: make it (all 3 slots in use → saved under "Yours"), free a slot, start it,
  // tick it on Today, survive a reload, edit it; a second one can be deleted.
  await page.goto(base + '#/habits');
  await page.$eval('details.own-habit', (d) => (d.open = true));
  await page.fill('form[data-form=ownCreate] input[name=title]', 'Stretch my calves');
  await page.fill('form[data-form=ownCreate] input[name=cue]', 'brush my teeth');
  await page.fill('form[data-form=ownCreate] input[name=tiny]', 'One stretch');
  await page.click('form[data-form=ownCreate] button.primary');
  await page.waitForSelector('main li:has-text("Stretch my calves") .tag:has-text("yours")');
  if (!(await page.locator('main li:has-text("Stretch my calves"):has-text("After I brush my teeth")').count())) errors.push('own habit cue should read "After I brush my teeth"');
  await page.click('main .rows button[data-action=manage] >> nth=0');
  await page.click('.sheet button[data-action=remove]');
  await page.waitForSelector('.sheet-scrim', { state: 'detached' }).catch(() => {});
  await page.click('main li:has-text("Stretch my calves") button[data-action=add]');
  await page.waitForSelector('main .rows button[data-action=manage]:has-text("Stretch my calves")');
  await page.goto(base + '#/today');
  await page.click('.tg-day button[data-action=habitCheck][aria-label="Stretch my calves"]');
  await page.reload();
  await page.waitForSelector('.tg-day button[data-action=habitCheck][aria-label="Stretch my calves"][aria-pressed=true]').catch(() => errors.push('own habit tick should be saved on Today'));
  await page.goto(base + '#/habits');
  await page.click('main .rows button[data-action=manage]:has-text("Stretch my calves")');
  await page.click('.sheet details summary:has-text("Edit your habit")');
  await page.fill('.sheet form[data-form=ownSave] input[name=title]', 'Stretch my calves and hips');
  await page.click('.sheet form[data-form=ownSave] button');
  await page.waitForSelector('.sheet h2:has-text("Stretch my calves and hips")');
  await page.click('.sheet [data-action=sheetClose]');
  await page.waitForSelector('.sheet-scrim', { state: 'detached' }).catch(() => {});
  await page.$eval('details.own-habit', (d) => (d.open = true));
  await page.fill('form[data-form=ownCreate] input[name=title]', 'Floss');
  await page.fill('form[data-form=ownCreate] input[name=cue]', 'When I brush my teeth at night');
  await page.click('form[data-form=ownCreate] button.primary');
  await page.waitForSelector('main li:has-text("Floss") .tag:has-text("yours")');
  if (!(await page.locator('main li:has-text("Floss"):has-text("When I brush my teeth at night")').count())) errors.push('a cue starting with "When" should read as written');
  await page.click('main li:has-text("Floss") button[data-action=ownDelete]');
  await page.click('.modal-wrap button >> nth=-1').catch(() => {});
  await page.waitForTimeout(300);
  if (await page.locator('main li:has-text("Floss")').count()) errors.push('deleting your own habit should remove it');
  // All 3 slots full: "Swap in" trades a current habit for the new one (no dead Add button)
  await page.$eval('details.own-habit', (d) => (d.open = true));
  await page.fill('form[data-form=ownCreate] input[name=title]', 'Drink water');
  await page.fill('form[data-form=ownCreate] input[name=cue]', 'pour my coffee');
  await page.click('form[data-form=ownCreate] button.primary');
  await page.waitForSelector('main li:has-text("Drink water") button[data-action=add]:not([disabled])').catch(() => errors.push('with all slots full, Add should still work (Swap in)'));
  const activeBefore = await page.evaluate(() => JSON.parse(localStorage.getItem('habitlab.v1')).habits.active.map((a) => a.id));
  await page.click('main li:has-text("Drink water") button[data-action=add]');
  await page.waitForSelector('.sheet button[data-action=swapHabit]');
  const outId = await page.getAttribute('.sheet button[data-action=swapHabit] >> nth=0', 'data-out');
  await page.click('.sheet button[data-action=swapHabit] >> nth=0');
  await page.waitForSelector('main .rows button[data-action=manage]:has-text("Drink water")').catch(() => errors.push('Swap in should make the new habit active'));
  const activeAfter = await page.evaluate(() => JSON.parse(localStorage.getItem('habitlab.v1')).habits.active.map((a) => a.id));
  if (activeAfter.length !== activeBefore.length || activeAfter.includes(outId)) errors.push('swap should replace the chosen habit: ' + activeAfter.join(','));
  // Undo the swap so the checks below see the habits they expect
  await page.click('.toast button:has-text("Undo")').catch(() => {});
  await page.waitForTimeout(300);
  await page.click('main li:has-text("Drink water") button[data-action=ownDelete]');
  await page.click('.modal-wrap button >> nth=-1').catch(() => {});
  await page.waitForTimeout(300);
  const own = await page.evaluate(() => JSON.parse(localStorage.getItem('habitlab.v1')).habits.own.map((h) => h.title));
  if (own.join('|') !== 'Stretch my calves and hips') errors.push('own habits saved: ' + own.join('|'));
  // The evening check-in: a habit that isn't ticked is asked about, three questions end the day, and the diary keeps it all.
  {
    const iso = await page.evaluate(() => {
      const d = new Date();
      const today = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      const st = JSON.parse(localStorage.getItem('habitlab.v1'));
      st.habits.log[today] = {}; // nothing ticked yet today
      delete (st.reflect || {})[today];
      st.diary = [];
      localStorage.setItem('habitlab.v1', JSON.stringify(st));
      return today;
    });
    await page.reload();
    const st = async () => page.evaluate(() => JSON.parse(localStorage.getItem('habitlab.v1')));
    await page.goto(base + '#/plan/today');
    await page.waitForSelector('.rit-three');
    const visible = await page.locator('.rit-habits li.rit-habit').count();
    if (visible < 2) errors.push('the evening check-in should ask about each habit that isn’t ticked: ' + visible);
    const [first, second] = await page.evaluate(() => [...document.querySelectorAll('.rit-habits button[data-action=ritHabitMiss]')].map((b) => b.dataset.id));
    // Not today → what got in the way → a word for tomorrow
    await page.click(`.rit-habits button[data-action=ritHabitMiss][data-id="${first}"]`);
    await page.waitForSelector('.rit-why');
    await page.click(`.rit-why button[data-action=ritHabitWhy][data-id="${first}"][data-why=time]`);
    await page.waitForSelector('.rit-why button[data-why=time][aria-pressed=true]');
    if (!/small version|still counts/.test(await page.textContent('.rit-tip'))) errors.push('“no time” should point to the small version: ' + (await page.textContent('.rit-tip')));
    if ((await st()).reflect?.[iso]?.missed?.[first] !== 'time') errors.push('what got in the way should be saved: ' + JSON.stringify((await st()).reflect?.[iso]));
    // Did it → ticked, and no longer asked about
    await page.click(`.rit-habits button[data-action=ritHabitDid][data-id="${second}"]`);
    await page.waitForFunction((n) => document.querySelectorAll('.rit-habits li.rit-habit').length === n - 1, visible);
    if (!(await st()).habits.log[iso]?.[second]) errors.push('“Did it” should tick the habit for today');
    // Three questions, saved as you go (the plan isn't finished)
    const labels = await page.evaluate(() => [...document.querySelectorAll('.rit-three .rit-q')].map((l) => l.querySelector('.rit-aim').textContent + ': ' + l.querySelector('textarea').dataset.ritAnswer));
    if (labels.join(' | ') !== 'Happiness: good | Keeping going: proud | Hope: hope') errors.push('three questions: happiness, keeping going, hope — got ' + labels.join(' | '));
    // The wording turns from day to day; whatever tonight asks is what the diary shows next to the answer
    const asked = await page.evaluate(() => [...document.querySelectorAll('.rit-three .rit-q')].map((l) => l.querySelector('.rit-ask').textContent.trim()));
    if (asked.length !== 3 || !asked.every((q) => q.endsWith('?'))) errors.push('each of the three should be a question: ' + asked.join(' | '));
    await page.fill('textarea[data-rit-answer=good]', 'A walk in the sun after lunch');
    await page.fill('textarea[data-rit-answer=proud]', 'I logged dinner <b>honestly</b>');
    await page.fill('textarea[data-rit-answer=hope]', 'Coffee with Sam');
    await page.click('.rit-face >> nth=3');
    await page.waitForSelector('.rit-face.on');
    const r = (await st()).reflect?.[iso] || {};
    if (r.good !== 'A walk in the sun after lunch' || r.proud !== 'I logged dinner <b>honestly</b>' || r.hope !== 'Coffee with Sam' || r.rate !== 4) errors.push('answers should be saved without finishing the plan: ' + JSON.stringify(r));
    if ((await page.inputValue('textarea[data-rit-answer=good]')) !== 'A walk in the sun after lunch') errors.push('answers should stay in their fields after a redraw');
    if (await st().then((x) => x.flags?.planned && x.planned?.[iso])) errors.push('answering the questions must not mark tomorrow as planned');
    // The diary: today's answers, the habit that didn't happen, and your own entries
    await page.goto(base + '#/you');
    await page.click('main a[href="#/diary"]');
    await page.waitForSelector('.diary-day');
    const dayTextNow = async () => (await page.textContent('.diary-day >> nth=0')).replace(/\s+/g, ' ');
    let text = await dayTextNow();
    for (const want of ['Today', ...asked, 'A walk in the sun after lunch', 'I logged dinner <b>honestly</b>', 'Coffee with Sam', 'Not today:', '(no time)']) if (!text.includes(want)) errors.push(`diary should show “${want}”: ${text}`);
    if (await page.locator('.diary-day b').count()) errors.push('what you write must be shown as text, not as markup');
    await page.click('header button[data-action=diaryWrite]');
    await page.waitForSelector('.sheet form[data-form=diarySave]');
    await page.fill('.sheet textarea[name=text]', 'Third week.\nThe evenings are still the hard part.');
    await page.click('.sheet form[data-form=diarySave] button.primary');
    await page.waitForSelector('.diary-entry');
    if (!(await page.textContent('.diary-entry p')).includes('Third week.\nThe evenings')) errors.push('a diary entry should keep its line breaks: ' + JSON.stringify(await page.textContent('.diary-entry p')));
    // Edit it, delete it, and undo that
    await page.click('.diary-entry button[data-action=diaryWrite]');
    await page.waitForSelector('.sheet form[data-form=diarySave] textarea');
    await page.fill('.sheet textarea[name=text]', 'Third week, and it is getting easier.');
    await page.click('.sheet form[data-form=diarySave] button.primary');
    await page.waitForFunction(() => document.querySelector('.diary-entry p')?.textContent === 'Third week, and it is getting easier.');
    if ((await st()).diary.length !== 1) errors.push('editing should change the entry, not add one');
    await page.click('.diary-entry button[data-action=diaryWrite]');
    await page.click('.sheet button[data-action=diaryDelete]');
    await page.waitForFunction(() => !document.querySelector('.diary-entry'));
    await page.click('.toast button:has-text("Undo")');
    await page.waitForSelector('.diary-entry');
    // Sharing a day never breaks the page (a share sheet on the phone; copied to paste elsewhere here)
    await page.click('.diary-day button[data-action=diaryShare] >> nth=0');
    await page.waitForTimeout(300);
    // ＋ → Diary writes from anywhere
    await page.goto(base + '#/today');
    await page.click('.bottomnav .tab-log');
    await page.click('.sheet .ql-tile[data-action=diaryWrite]');
    await page.waitForSelector('.sheet form[data-form=diarySave]');
    await page.fill('.sheet textarea[name=text]', 'Written from Today.');
    await page.click('.sheet form[data-form=diarySave] button.primary');
    await page.click('.toast button:has-text("Open")');
    await page.waitForSelector('.diary-entry');
    if ((await st()).diary.length !== 2) errors.push('an entry written from the + sheet should be saved: ' + (await st()).diary.length);
    if ((await page.evaluate(() => document.querySelector('.bottomnav a.active')?.getAttribute('href'))) !== '#/you') errors.push('Diary belongs to the You tab');
    // Leave today as the checks below expect it
    await page.evaluate((today) => {
      const s2 = JSON.parse(localStorage.getItem('habitlab.v1'));
      s2.habits.log[today] = {};
      delete s2.reflect[today];
      s2.diary = [];
      localStorage.setItem('habitlab.v1', JSON.stringify(s2));
    }, iso);
    await page.reload();
  }
  // A habit's time of day (Habits → the habit → Time of day): a set time, or any time. Today and the schedule follow.
  {
    await page.goto(base + '#/habits');
    await page.waitForSelector('main button[data-action=manage]');
    const id = await page.getAttribute('main button[data-action=manage] >> nth=0', 'data-id');
    const saved = async () => page.evaluate((hid) => JSON.parse(localStorage.getItem('habitlab.v1')).habits.active.find((a) => a.id === hid)?.time, id);
    const openWhen = async () => {
      await page.goto(base + '#/habits');
      await page.click(`main button[data-action=manage][data-id="${id}"]`);
      await page.waitForSelector('.sheet form[data-form=habitWhen]');
      await page.evaluate(() => document.querySelector('.sheet form[data-form=habitWhen]').scrollIntoView({ block: 'center' }));
    };
    const overOnToday = async () => {
      await page.goto(base + '#/today');
      await page.waitForSelector('.tg-day');
      return page.evaluate((hid) => document.querySelector(`.tg-day button.row-btn[data-id="${hid}"] .over`)?.textContent || '', id);
    };
    await openWhen();
    const labels = await page.evaluate(() => [...document.querySelectorAll('.sheet form[data-form=habitWhen] input[name=when]')].map((i) => i.closest('label').textContent.trim()));
    if (labels.join() !== 'At a set time,Any time') errors.push('a habit’s time: the choices should be a set time or any time: ' + labels.join());
    // A set time
    await page.click('.sheet form[data-form=habitWhen] label.chip:has(input[value=time])');
    await page.fill('.sheet form[data-form=habitWhen] input[name=time]', '06:40');
    await page.click('.sheet form[data-form=habitWhen] button');
    await page.waitForTimeout(300);
    if ((await saved()) !== '06:40') errors.push('habit time not saved: ' + (await saved()));
    await page.keyboard.press('Escape');
    if (!(await page.textContent(`main button[data-action=manage][data-id="${id}"] .sub`)).startsWith('06:40 · ')) errors.push('the Habits list should show the time you set');
    if (!(await overOnToday()).startsWith('06:40 ·')) errors.push('Today should show the habit at the time you set: ' + (await overOnToday()));
    const dayView = async () => {
      await page.goto(base + '#/calendar');
      await page.waitForSelector('.cal-views');
      await page.click('.cal-views button[data-v=day]');
      await page.waitForSelector('.cal-views button[data-v=day].on');
    };
    await dayView();
    await page.waitForSelector('.cg-ev.k-habitx');
    const inDay = await page.evaluate((hid) => document.querySelector(`.cg-ev.k-habitx[data-id="${hid}"] small`)?.textContent || '', id);
    if (inDay !== '06:40') errors.push('the Day view should show the habit at 06:40: ' + inDay);
    // A reminder for it leads to Today with that habit open
    await page.goto(base + `#/today/habit/${id}`);
    await page.waitForSelector('.sheet.open .level-list').catch(() => errors.push('a habit reminder should open that habit on Today'));
    await page.keyboard.press('Escape');
    // Any time
    await openWhen();
    if (!(await page.isChecked('.sheet form[data-form=habitWhen] input[value=time]')) || (await page.inputValue('.sheet form[data-form=habitWhen] input[name=time]')) !== '06:40') errors.push('the sheet should show the time you set');
    await page.click('.sheet form[data-form=habitWhen] label.chip:has(input[value=any])');
    if (await page.isVisible('.sheet form[data-form=habitWhen] input[name=time]')) errors.push('any time: no time field');
    await page.click('.sheet form[data-form=habitWhen] button');
    await page.waitForTimeout(300);
    if ((await saved()) !== 'any') errors.push('any time not saved: ' + (await saved()));
    await page.keyboard.press('Escape');
    if (!(await overOnToday()).startsWith('Any time')) errors.push('any time: Today should list the habit under “Any time today”: ' + (await overOnToday()));
    await dayView();
    await page.waitForSelector('.cal-chip.k-habitx');
    if (await page.locator(`.cg-ev.k-habitx[data-id="${id}"]`).count()) errors.push('any time: the Day view should not pin the habit to a time');
    // Back to how it was (placed by its cue), so the checks below see what they expect
    await page.evaluate((hid) => {
      const st = JSON.parse(localStorage.getItem('habitlab.v1'));
      for (const a of st.habits.active) if (a.id === hid) delete a.time;
      localStorage.setItem('habitlab.v1', JSON.stringify(st));
    }, id);
    await page.reload();
  }
  // How often you weigh in (About you → Weight check): Daily, Weekly or Monthly. Today asks for a weigh-in only on your days.
  {
    const wd = (new Date().getDay() + 6) % 7; // Monday = 0, as the app stores days
    const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
    const profile = async () => page.evaluate(() => JSON.parse(localStorage.getItem('habitlab.v1')).profile);
    // Put the daily-weigh habit back if the swap above took it out, and choose which day the weekly check-in is on
    const setState = async (checkinDay) => {
      await page.evaluate((day) => {
        const st = JSON.parse(localStorage.getItem('habitlab.v1'));
        if (!st.habits.active.some((x) => x.id === 'weigh_daily')) st.habits.active.unshift({ id: 'weigh_daily', cue: 'After I use the bathroom in the morning', started: st.profile.startDate, automaticity: null });
        st.reminders = { ...st.reminders, checkinDay: day };
        localStorage.setItem('habitlab.v1', JSON.stringify(st));
      }, checkinDay);
      await page.reload();
    };
    const pick = async (freq) => {
      await page.goto(base + '#/settings/profile');
      await page.waitForSelector('[data-weigh-freq]');
      await page.evaluate(() => document.querySelector('[data-weigh-freq]').scrollIntoView({ block: 'center' }));
      await page.click(`[data-weigh-freq] label.chip:has(input[value=${freq}])`);
      if (!(await page.isVisible(`[data-weigh-freq] p[data-for=${freq}]`))) errors.push(`${freq}: its explanation should show`);
      const text = await page.textContent(`[data-weigh-freq] p[data-for=${freq}]`);
      await page.click('form[data-form=profile] button.primary');
      await page.waitForTimeout(300);
      const p = await profile();
      if (p.weighFreq !== freq) errors.push(`${freq} not saved: ${p.weighFreq}`);
      return text;
    };
    const todayHas = async () => {
      await page.goto(base + '#/today');
      await page.waitForSelector('.tg-day');
      return page.evaluate(() => ({ weighRow: !!document.querySelector('.tg-day li.k-weigh'), weighHabit: !!document.querySelector('.tg-day button[data-id=weigh_daily]'), nextUp: document.querySelector('.next-card .t')?.textContent || '' }));
    };
    const sheetSays = async () => {
      await page.click('.bottomnav .tab-log');
      await page.click('.sheet .ql-tile[data-action=openWeigh]');
      await page.waitForSelector('.sheet form[data-form=sheetWeigh]');
      const text = await page.textContent('.sheet');
      await page.keyboard.press('Escape');
      return text;
    };
    await setState(wd);
    await page.goto(base + '#/settings/profile');
    await page.waitForSelector('[data-weigh-freq]');
    const labels = await page.evaluate(() => [...document.querySelectorAll('[data-weigh-freq] input[name=weighFreq]')].map((i) => i.closest('label').textContent.trim()));
    if (labels.join() !== 'Daily,Weekly,Monthly') errors.push('the choices should be Daily, Weekly, Monthly: ' + labels.join());
    if (!(await page.isChecked('[data-weigh-freq] input[value=daily]'))) errors.push('weigh-in frequency should start at Daily');
    let t = await todayHas();
    if (!t.weighHabit) errors.push('daily: the weigh-each-morning habit is on Today');

    // Weekly, and today is the check-in day: the weigh-in is on Today, as its own row (the daily habit is paused)
    let hint = await pick('weekly');
    if (!hint.includes(`Every ${DAYS[wd]}, the day of your weekly check-in`)) errors.push('weekly should name the check-in day: ' + hint);
    t = await todayHas();
    if (!t.weighRow || t.weighHabit) errors.push('weekly on the check-in day: Today should show the weigh-in row, not the daily habit: ' + JSON.stringify(t));
    if (!(await sheetSays()).includes(`You weigh in on ${DAYS[wd]}s.`)) errors.push('the weigh-in sheet should say how often you weigh in');
    // The check-in moves to another day: so does the weigh-in, and Today no longer asks
    await setState((wd + 3) % 7);
    t = await todayHas();
    if (t.weighRow || t.weighHabit || /Weigh in/.test(t.nextUp)) errors.push('weekly, not the check-in day: Today should not ask for a weigh-in: ' + JSON.stringify(t));
    if (!(await sheetSays()).includes(`You weigh in on ${DAYS[(wd + 3) % 7]}s.`)) errors.push('the weekly weigh-in should follow the check-in day');
    await page.goto(base + '#/progress');
    await page.waitForSelector('.w-hero');
    if (!/\dweigh-ins,last4weeks/.test((await page.textContent('.w-hero .w-tiles')).replace(/\s+/g, ''))) errors.push('Progress should count your weigh-ins, not days weighed out of 28: ' + (await page.textContent('.w-hero .w-tiles')));

    // Monthly: the first check-in day of the month, and no other
    await setState(wd);
    hint = await pick('monthly');
    if (!hint.includes(`On the first ${DAYS[wd]} of each month`)) errors.push('monthly should name its day: ' + hint);
    const firstOfMonth = new Date().getDate() <= 7;
    t = await todayHas();
    if (t.weighRow !== firstOfMonth || t.weighHabit) errors.push(`monthly on ${firstOfMonth ? 'the first' : 'a later'} check-in day of the month: ` + JSON.stringify(t));
    if (!(await sheetSays()).includes(`You weigh in on the first ${DAYS[wd]} of each month.`)) errors.push('the weigh-in sheet should say monthly');
    await page.goto(base + '#/progress');
    await page.waitForSelector('.w-hero');
    if (!/\dweigh-ins,last3months/.test((await page.textContent('.w-hero .w-tiles')).replace(/\s+/g, ''))) errors.push('Progress should count monthly weigh-ins over 3 months: ' + (await page.textContent('.w-hero .w-tiles')));

    // Weight check off: the how-often choice goes with it (and comes back)
    await page.goto(base + '#/settings/profile');
    await page.waitForSelector('[data-weigh-freq]');
    await page.evaluate(() => document.querySelector('[data-weigh-freq]').scrollIntoView({ block: 'center' }));
    await page.click('label.option:has(input[name=trackWeight])');
    if (await page.isVisible('[data-weigh-freq]')) errors.push('without the weight check there is nothing to choose');
    await page.click('label.option:has(input[name=trackWeight])');
    if (!(await page.isVisible('[data-weigh-freq]'))) errors.push('the how-often choice should come back with the weight check');
    // Back to Daily and a Sunday check-in, so the checks below see what they expect
    await pick('daily');
    await setState(6);
    t = await todayHas();
    if (!t.weighHabit) errors.push('back to daily: the weigh-each-morning habit returns');
  }
  await page.goto(base + '#/wrap');
  await page.waitForSelector('.wrap-story');
  for (let k = 0; k < 15 && (await page.locator('.w-tap.right').count()); k++) await page.keyboard.press('ArrowRight');
  // Mid-week the wrap is partial ("come back Sunday"); on the week's last day (Saturday) it's complete.
  const lastDayOfWeek = new Date().getDay() === 6;
  const wrapText = await page.textContent('.wrap-story');
  if (lastDayOfWeek ? /Come back Sunday/.test(wrapText) : !/Come back Sunday/.test(wrapText)) errors.push(`wrap on ${lastDayOfWeek ? 'the last day should be complete' : 'a mid-week day should say come back Sunday'}`);
  await page.keyboard.press('Escape');
  await browser.close();
  if (errors.length) {
    console.error(errors.join('\n'));
    process.exit(1);
  }
  console.log('flow ok');
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
