// Text fits: every screen and sheet at phone width with enlarged text (Android's font size setting at
// 130%) and at 320 px with normal text. Fails on text that is cut off, spills out of its box, pushes the
// page sideways or overlaps a neighbour. (Deliberate two- or three-line clamps are allowed.)
// Usage: node tests/textfit.cjs [baseUrl]
const { chromium } = require('playwright');
const base = process.argv[2] || 'http://localhost:8771/';
const { mockService, givePersonALink, becomeSupporter } = require('./support-fixtures.cjs');
const routes = ['today', 'calendar', 'meals', 'move', 'progress', 'you', 'habits', 'diary', 'journey', 'body', 'rewards', 'checkin', 'learn', 'settings', 'settings/profile', 'settings/day', 'settings/food', 'settings/movement', 'settings/alarms', 'settings/reminders', 'account', 'inbox', 'plan', 'sos', 'shopping', 'wrap', 'move/session/A', 'supporters', 'support', 'account/supporter'];
const shotDir = '';

const AUDIT = (scale) => {
  // Emulate Android's text zoom: every font size × scale (px line-heights too).
  if (scale !== 1) {
    // Read every size first, then write, so nested text isn't enlarged twice.
    const els = [...document.querySelectorAll('body *')].filter((el) => !el.dataset.fs);
    const sizes = els.map((el) => [getComputedStyle(el).fontSize, getComputedStyle(el).lineHeight]);
    els.forEach((el, i) => { el.dataset.fs = sizes[i][0]; el.style.fontSize = parseFloat(sizes[i][0]) * scale + 'px'; if (sizes[i][1].endsWith('px')) el.style.lineHeight = parseFloat(sizes[i][1]) * scale + 'px'; });
  }
  const out = [];
  const vis = (el) => { const r = el.getBoundingClientRect(); const cs = getComputedStyle(el); return r.width > 0 && r.height > 0 && cs.visibility !== 'hidden' && cs.display !== 'none' && !el.closest('[hidden],[inert]:not(.app),.sr-only'); };
  const name = (el) => `${el.tagName.toLowerCase()}${el.className && typeof el.className === 'string' ? '.' + el.className.trim().split(/\s+/).slice(0, 2).join('.') : ''} “${(el.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 40)}”`;
  const root = document.querySelector('.sheet.open') || document.querySelector('main');
  if (document.documentElement.scrollWidth > innerWidth + 1) out.push(`page scrolls sideways (${document.documentElement.scrollWidth}px)`);
  for (const el of root.querySelectorAll('*')) {
    if (!vis(el) || el.closest('svg') || el.matches('svg, input, select, textarea, option')) continue;
    const cs = getComputedStyle(el);
    const hasText = [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim());
    // 1. clipped text (overflow hidden/ellipsis) — the words are cut off
    if (hasText && (cs.overflowX !== 'visible' || cs.textOverflow === 'ellipsis') && el.scrollWidth > el.clientWidth + 2 && !el.matches('.fi-units, .cal-views, .cal-strip, .cal-layers, .week-strip, [data-scroll-x]')) out.push(`clipped: ${name(el)} (${el.scrollWidth}>${el.clientWidth})`);
    if (hasText && cs.overflowY !== 'visible' && el.scrollHeight > el.clientHeight + 3 && el.clientHeight > 0 && cs.overflowY !== 'auto' && cs.overflowY !== 'scroll') out.push(`cut vertically: ${name(el)}`);
    // 2. text spilling outside its parent box
    if (hasText) {
      const r = el.getBoundingClientRect();
      const p = el.parentElement;
      const pr = p.getBoundingClientRect();
      const pcs = getComputedStyle(p);
      if (pcs.overflowX === 'visible' && !el.matches('a.btn.ghost.small') && (r.right > pr.right + 2 || r.left < pr.left - 2) && !p.matches('.fi-units, .cal-views')) out.push(`spills out: ${name(el)} beyond ${name(p).slice(0, 30)}`);
      const scroller = el.closest('*') && [...(function* () { let a = el.parentElement; while (a) { yield a; a = a.parentElement; } })()].some((a) => ['auto', 'scroll'].includes(getComputedStyle(a).overflowX));
      if (r.right > innerWidth + 1 && !scroller) out.push(`off screen: ${name(el)}`);
    }
    // 3. overlapping siblings in a flex/grid row
    if (/flex|grid/.test(cs.display)) {
      const kids = [...el.children].filter(vis).filter((k) => getComputedStyle(k).position === 'static' || getComputedStyle(k).position === 'relative');
      for (let i = 0; i < kids.length; i++) for (let j = i + 1; j < kids.length; j++) {
        const a = kids[i].getBoundingClientRect(); const b = kids[j].getBoundingClientRect();
        const ox = Math.min(a.right, b.right) - Math.max(a.left, b.left); const oy = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
        if (ox > 3 && oy > 3) out.push(`overlap: ${name(kids[i]).slice(0, 50)} × ${name(kids[j]).slice(0, 50)}`);
      }
    }
  }
  return [...new Set(out)];
};

async function run(scale, width) {
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width, height: 800 }, deviceScaleFactor: 1 });
  const p = await ctx.newPage();
  const errs = [];
  p.on('pageerror', (e) => errs.push(e.message));
  await p.goto(base); await p.evaluate(() => localStorage.clear()); await p.goto(base);
  await p.click('text=Explore with demo data first'); await p.waitForSelector('.tg-hero');
  await p.addLocatorHandler(p.locator('.modal-wrap'), async () => p.click('.modal-wrap button >> nth=-1'));
  await p.evaluate(() => { document.documentElement.style.scrollBehavior = 'auto'; });
  const report = {};
  // The top bar: the XP bar is there on narrow phones too (it used to vanish at 380 px and below), and nothing is pushed off the edge.
  const top = await p.evaluate(() => {
    const bar = document.querySelector('.xp-chip .mini');
    const last = [...document.querySelectorAll('.topbar .icon-btn')].pop();
    return { bar: bar ? Math.round(bar.getBoundingClientRect().width) : -1, right: Math.round(last.getBoundingClientRect().right), w: window.innerWidth };
  });
  if (top.bar < 24 || top.right > top.w) report['top bar'] = [top.bar < 24 ? `XP bar missing or too small (${top.bar}px wide)` : 'spills over the right edge'];
  const check = async (label) => {
    await p.waitForTimeout(450);
    const r = await p.evaluate(AUDIT, scale);
    if (r.length) report[label] = r;
    if (shotDir) await p.screenshot({ path: `${shotDir}/${label.replace(/\W+/g, '_')}.png`, fullPage: !(await p.locator('.sheet.open').count()) });
  };
  for (const r of routes) { await p.goto(base + '#/' + r); await p.waitForTimeout(r === 'today' ? 3000 : 300); await check(r); await p.reload(); }
  const sheet = async (label, fn) => { await p.goto(base + '#/today'); await p.waitForTimeout(300); try { await fn(); await check(label); } catch (e) { report[label] = ['could not open: ' + e.message.split('\n')[0]]; } await p.keyboard.press('Escape'); };
  await sheet('progress: weight chart open', async () => { await p.goto(base + '#/progress'); await p.click('.w-hero .w-chart > summary'); await p.waitForSelector('.w-chart[open] .trend-chart'); });
  await p.evaluate(() => document.querySelector('.w-chart[open] > summary')?.click()); // fold it again for the rest of the run
  await sheet('sheet: log', () => p.click('.bottomnav .tab-log'));
  await sheet('sheet: activity', async () => { await p.click('.bottomnav .tab-log'); await p.click('.sheet .ql-tile[data-action=quickActivity]'); });
  await sheet('sheet: habits', async () => { await p.click('.bottomnav .tab-log'); await p.click('.sheet .ql-tile[data-action=quickHabits]'); });
  await sheet('sheet: food picker', async () => { await p.click('.bottomnav .tab-log'); await p.click('.sheet .ql-tile[data-action=openExtra]'); await p.fill('.sheet [data-food-search]', 'chicken'); });
  await sheet('sheet: food picked', async () => { await p.click('.bottomnav .tab-log'); await p.click('.sheet .ql-tile[data-action=openExtra]'); await p.fill('.sheet [data-food-search]', 'kiwi green'); await p.click('.sheet .food-hit >> nth=0'); await p.fill('.sheet [data-food-search]', 'big mac'); await p.click('.sheet .food-hit >> nth=0'); });
  await sheet('sheet: builder', async () => { await p.click('.bottomnav .tab-log'); await p.click('.sheet .ql-tile[data-action=openExtra]'); await p.fill('.sheet [data-food-search]', 'burrito'); await p.click('.sheet .food-build'); for (const k of ['base.tortilla', 'protein.chicken', 'extras.guac', 'extras.guac']) await p.click(`.sheet [data-k="${k}"]`); });
  await sheet('sheet: create food', async () => { await p.click('.bottomnav .tab-log'); await p.click('.sheet .ql-tile[data-action=openExtra]'); await p.click('.sheet [data-action=foodMode][data-m=create]'); });
  await sheet('sheet: meal', () => p.click('.tg-day button[data-action=openMeal] >> nth=0'));
  await sheet('sheet: meal time', async () => { await p.click('.tg-day button[data-action=openMeal] >> nth=0'); await p.click('.sheet [data-action=sheetMealTime]'); });
  await sheet('sheet: swap', async () => { await p.click('.tg-day button[data-action=openMeal] >> nth=0'); await p.click('.sheet button:has-text("Swap")'); await p.waitForSelector('.sheet .swap-opt'); });
  await sheet('sheet: weigh', () => (async () => { await p.click('.bottomnav .tab-log'); await p.click('.sheet .ql-tile[data-action=openWeigh]'); })());
  await sheet('sheet: planned session', async () => { await p.goto(base + '#/move'); await p.click('.session-open >> nth=0'); });
  // Plan tomorrow, step by step, with choices made so the reminders, notes and if-then plans are on screen
  await sheet('plan: today', async () => { await p.goto(base + '#/plan/today'); await p.click('button[data-action=ritRate][data-v="4"]'); });
  await sheet('plan: habits', async () => { await p.goto(base + '#/plan/habits'); await p.waitForSelector('.pm-lead'); });
  await sheet('plan: add a habit', async () => { await p.goto(base + '#/plan/habits'); await p.click('[data-action=planHabitOpen]'); await p.waitForSelector('.sheet.open'); });
  await sheet('plan: meals', async () => {
    await p.goto(base + '#/plan/meals');
    await p.click('[data-action=planHow][data-slot=breakfast][data-how=prepped]');
    await p.click('[data-action=planHow][data-slot=lunch][data-how=packed]');
    await p.click('[data-action=planHow][data-slot=dinner][data-how=out]');
    await p.waitForSelector('.pm-mindful');
    await p.fill('#pm-time-lunch', '13:30');
    await p.locator('#pm-time-lunch').dispatchEvent('change');
    await p.waitForSelector('.pm-usual');
  });
  await sheet('plan: move', async () => { await p.goto(base + '#/plan/move'); await p.waitForSelector('.pm-lead'); });
  await sheet('plan: what if', async () => { await p.goto(base + '#/plan/whatif'); await p.click('[data-action=ritSit][data-k=social]'); await p.click('[data-action=ritSit][data-k=stress]'); await p.click('[data-action=ritPlan][data-k=social] >> nth=0'); });
  await sheet('plan: alarm', async () => { await p.goto(base + '#/plan/wake'); await p.fill('#pm-wake', '06:30'); await p.click('.pm-night-btn'); await p.waitForSelector('input.pm-night-time'); });
  await sheet('plan: done', async () => { await p.goto(base + '#/plan/wake'); await p.click('[data-action=planDone]'); await p.waitForSelector('.pm-done'); await p.waitForTimeout(3200); });
  await sheet('today after planning', async () => { await p.waitForSelector('.tg-hero'); });
  await sheet('sheet: meal eaten out', async () => {
    // the day itself: the plan made for tomorrow, moved onto today
    await p.evaluate(() => {
      const s = JSON.parse(localStorage.getItem('habitlab.v1'));
      const d = new Date();
      const today = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      const from = Object.keys(s.dayPlans).sort().pop();
      s.dayPlans[today] = s.dayPlans[from];
      s.dayPlans[today].mindful = { dinner: 'Start with a salad or soup and a glass of water, then stop when I’m comfortably full' };
      s.ritual = { ...(s.ritual || {}), [today]: s.ritual?.[from] };
      localStorage.setItem('habitlab.v1', JSON.stringify(s));
    });
    await p.reload();
    await p.waitForSelector('.tg-hero');
    await check('today with last night’s plan');
    await p.click('.tg-day button[data-action=openMeal][data-slot=dinner]');
    await p.waitForSelector('.sheet.open .meal-plan-note');
  });
  // Supporters: who supports you and what one sees; then a supporter's screens, with long names
  await mockService(ctx);
  await givePersonALink(p);
  await sheet('supporters with people', async () => { await p.goto(base + '#/supporters'); await p.reload(); await p.waitForSelector('[data-action=supporterOpen]'); });
  await sheet('sheet: what a supporter sees', async () => { await p.goto(base + '#/supporters'); await p.click('[data-action=supporterOpen] >> nth=1'); await p.waitForSelector('.sheet.open form[data-form=supporterSave]'); });
  await sheet('sheet: what supporters see by default', async () => { await p.goto(base + '#/supporters'); await p.click('[data-action=supporterDefaultOpen]'); await p.waitForSelector('.sheet.open form[data-form=supporterDefaultSave]'); });
  await p.goto(base + '#/inbox'); await p.waitForSelector('.react-row');
  await check('inbox: cheers with reactions');
  await sheet('sheet: a habit with its share switch', async () => { await p.goto(base + '#/habits'); await p.click('button[data-action=manage] >> nth=0'); await p.waitForSelector('.sheet.open input[data-change=habitShare]'); });
  await p.evaluate(() => localStorage.clear());
  await p.goto(base + '#/join/11111111-1111-4111-8111-111111111111'); await p.reload();
  await p.waitForSelector('.join-ev');
  await check('invitation (link page)');
  await becomeSupporter(p);
  await p.goto(base + '#/support'); await p.reload();
  await p.waitForSelector('.sup-sent .sup-react');
  await check('supporter: the person they support');
  await p.click('.guide-cta'); await p.waitForSelector('.guide .guide-send button');
  await check('supporter: how to support (the guide)');
  await p.goto(base + '#/account'); await p.waitForSelector('form[data-form=accountName]');
  await check('supporter: account');
  await b.close();
  const bad = [];
  for (const [k, v] of Object.entries(report)) for (const x of v) if (!x.startsWith('cut vertically')) bad.push(`${Math.round(scale * 100)}% text, ${width}px · ${k}: ${x}`);
  return [...bad, ...errs.map((e) => 'page error: ' + e)];
}

(async () => {
  const problems = [...(await run(1.3, 360)), ...(await run(1, 320))];
  if (problems.length) {
    console.error(problems.join('\n'));
    process.exit(1);
  }
  console.log('textfit ok (every screen and sheet: 130% text at 360 px, 320 px at normal size)');
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
