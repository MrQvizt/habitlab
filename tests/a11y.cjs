// Accessibility: axe-core (WCAG 2.0/2.1/2.2 A and AA + best practices) on every screen, in light and
// dark mode, with demo data. Fails on any violation.
// Usage: node tests/a11y.cjs [baseUrl]   (needs: npm install --no-save axe-core@4.10.2)
const { chromium } = require('playwright');
const fs = require('fs');
const axeSource = fs.readFileSync(require.resolve('axe-core/axe.min.js'), 'utf8');
const { mockService, givePersonALink, becomeSupporter } = require('./support-fixtures.cjs');
const base = process.argv[2] || 'http://localhost:8765/';
const routes = ['today', 'meals', 'move', 'habits', 'diary', 'progress', 'journey', 'body', 'rewards', 'learn', 'shopping', 'checkin', 'settings', 'settings/profile', 'settings/day', 'settings/food', 'settings/movement', 'settings/alarms', 'settings/reminders', 'settings/appearance', 'settings/data', 'wake', 'wrap', 'calendar', 'plan', 'plan/habits', 'plan/meals', 'plan/move', 'plan/whatif', 'plan/wake', 'sos', 'account', 'inbox', 'you', 'today/' + new Date(Date.now() - 864e5).toISOString().slice(0, 10), 'supporters', 'support', 'account/supporter'];

(async () => {
  const browser = await chromium.launch();
  const problems = [];
  let checks = 0;
  for (const scheme of ['light', 'dark']) {
    // bypassCSP lets the test inject axe under the production Content-Security-Policy
    const context = await browser.newContext({ viewport: { width: 390, height: 844 }, colorScheme: scheme, bypassCSP: true });
    const page = await context.newPage();
    const audit = async (label) => {
      await page.waitForTimeout(600);
      if (!(await page.evaluate(() => !!window.axe))) await page.addScriptTag({ content: axeSource });
      const v = await page.evaluate(async () => {
        const found = (await window.axe.run(document, { resultTypes: ['violations'], runOnly: ['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa', 'best-practice'] })).violations;
        // A target that only fails because the sticky bars cover part of it where the page happens to be
        // scrolled is not too small: bring it to the middle of the screen and measure it again. (Which row
        // lands under the bars changes with the day's plan, so the result used to depend on the weekday.)
        const out = [];
        for (const x of found) {
          if (x.id !== 'target-size') {
            out.push(x);
            continue;
          }
          const still = [];
          for (const n of x.nodes) {
            const el = n.target.length === 1 ? document.querySelector(n.target[0]) : null;
            if (!el) {
              still.push(n);
              continue;
            }
            const y = window.scrollY;
            el.scrollIntoView({ block: 'center', behavior: 'instant' });
            const again = (await window.axe.run(el, { resultTypes: ['violations'], runOnly: { type: 'rule', values: ['target-size'] } })).violations;
            window.scrollTo({ top: y, behavior: 'instant' });
            if (again.length) still.push(n);
          }
          if (still.length) out.push({ ...x, nodes: still });
        }
        return out;
      });
      checks++;
      for (const x of v) problems.push(`${scheme} ${label}: ${x.impact} ${x.id} — ${x.nodes.slice(0, 2).map((n) => n.target.join(' ')).join(', ')}`);
    };
    await page.goto(base);
    await page.evaluate(() => localStorage.clear());
    await page.goto(base);
    await audit('welcome');
    await page.click('text=Explore with demo data first');
    await page.waitForSelector('.tg-hero');
    await page.evaluate(() => document.querySelectorAll('.modal-wrap button').forEach((b) => b.click()));
    for (const r of routes) {
      await page.goto(base + '#/' + r);
      await audit(r);
    }
    // Progress again with the weight chart opened (it is folded away by default)
    await page.goto(base + '#/progress');
    await page.click('.w-hero .w-chart > summary');
    await page.waitForSelector('.w-chart[open] .trend-chart');
    await audit('progress, chart open');
    await page.click('.w-hero .w-chart > summary');
    // A sheet
    await page.goto(base + '#/today');
    await page.waitForSelector('.body-rings .br');
    await page.click('.body-rings .br >> nth=0');
    await page.waitForSelector('.sheet.open');
    await audit('body-part sheet');
    // The new sheets: Log, food picker with an item, build-it, create a food, swap, plan preview
    const sheet = async (name, open) => {
      await page.keyboard.press('Escape');
      await page.waitForTimeout(250);
      await open();
      await page.waitForSelector('.sheet.open');
      await page.waitForTimeout(250);
      await audit(name);
    };
    await sheet('log sheet', () => page.click('.bottomnav .tab-log'));
    await sheet('activity sheet', async () => { await page.click('.bottomnav .tab-log'); await page.click('.sheet .ql-tile[data-action=quickActivity]'); });
    await sheet('habits sheet', async () => { await page.click('.bottomnav .tab-log'); await page.click('.sheet .ql-tile[data-action=quickHabits]'); });
    await sheet('log sheet again', () => page.click('.bottomnav .tab-log'));
    await page.click('.sheet .ql-tile[data-action=openExtra]');
    await page.fill('.sheet [data-food-search]', 'kiwi green');
    await page.click('.sheet .food-hit >> nth=0');
    await audit('food picker');
    await page.click('.sheet [data-action=foodMode][data-m=build] >> nth=0').catch(() => {});
    await page.fill('.sheet [data-food-search]', 'burrito').catch(() => {});
    await page.click('.sheet .food-build').catch(() => {});
    await page.waitForSelector('.sheet .food-builder');
    await audit('build-it');
    await sheet('swap chooser', async () => {
      await page.goto(base + '#/today');
      await page.click('.tg-day button[data-action=openMeal] >> nth=0');
      await page.click('.sheet button:has-text("Swap")');
      await page.waitForSelector('.sheet .swap-opt');
    });
    await sheet('planned session', async () => {
      await page.goto(base + '#/move');
      await page.click('.session-open >> nth=0');
    });
    await page.keyboard.press('Escape');
    // The evening plan with choices made (reminders to tick, the eating-out note), then its summary
    await page.goto(base + '#/plan/today');
    await page.click('button[data-action=ritRate][data-v="4"]');
    await audit('plan/today rated');
    await page.goto(base + '#/plan/whatif');
    await page.click('button[data-action=ritSit][data-k=social]');
    await page.click('button[data-action=ritPlan][data-k=social] >> nth=0');
    await audit('plan/whatif with a plan');
    await page.goto(base + '#/plan/meals');
    await page.waitForSelector('.pm-meal');
    await page.click('[data-action=planHow][data-slot=lunch][data-how=packed]');
    await page.click('[data-action=planHow][data-slot=dinner][data-how=out]');
    await page.waitForSelector('.pm-mindful');
    await page.click('.prep-item >> nth=0');
    await audit('plan/meals with choices');
    await page.goto(base + '#/plan/habits');
    await page.click('[data-action=planHabitOpen]');
    await page.waitForSelector('.sheet.open');
    await audit('plan add-a-habit sheet');
    await page.click('.sheet.open [data-action=sheetClose]');
    await page.goto(base + '#/plan/wake');
    await page.click('[data-action=planDone]');
    await page.waitForSelector('.pm-done');
    await page.waitForFunction(() => !document.querySelector('canvas.confetti, .xp-float'), null, { timeout: 8000 }); // the celebration has passed
    await audit('plan/done');
    await page.goto(base + '#/today');
    await page.waitForSelector('.tg-hero');
    await audit('today after planning');
    // Supporters: who supports you and the sheet to choose what one sees; then a supporter's own screens
    await mockService(context);
    await givePersonALink(page);
    await page.goto(base + '#/supporters');
    await page.reload();
    await page.waitForSelector('[data-action=supporterOpen]');
    await audit('supporters with people');
    await page.click('[data-action=supporterOpen] >> nth=1');
    await page.waitForSelector('.sheet.open form[data-form=supporterSave]');
    await audit('supporter access sheet');
    await page.keyboard.press('Escape');
    await page.waitForTimeout(350);
    await page.click('[data-action=supporterDefaultOpen]');
    await page.waitForSelector('.sheet.open form[data-form=supporterDefaultSave]');
    await audit('supporters default sheet');
    await page.keyboard.press('Escape');
    // The inbox: cheers with the row of reactions under them
    await page.goto(base + '#/inbox');
    await page.waitForSelector('.react-row');
    await audit('inbox with reactions');
    // A habit's sheet, with its "Share with supporters" switch
    await page.goto(base + '#/habits');
    await page.click('button[data-action=manage] >> nth=0');
    await page.waitForSelector('.sheet.open input[data-change=habitShare]');
    await audit('habit sheet with share switch');
    await page.keyboard.press('Escape');
    await becomeSupporter(page);
    // The invitation behind a link, as someone without an account sees it
    await page.evaluate(() => localStorage.clear());
    await page.goto(base + '#/join/11111111-1111-4111-8111-111111111111');
    await page.reload();
    await page.waitForSelector('.join-ev');
    await audit('invitation (link page)');
    await becomeSupporter(page);
    await page.goto(base + '#/support');
    await page.reload();
    await page.waitForSelector('.sup-sent .sup-react');
    await audit('supporter: the person they support');
    await page.click('.guide-cta');
    await page.waitForSelector('.guide .guide-send button');
    await audit('supporter: how to support (the guide)');
    await page.goto(base + '#/account');
    await page.waitForSelector('form[data-form=accountName]');
    await audit('supporter: account');
    await context.close();
  }
  await browser.close();
  if (problems.length) {
    console.error(problems.join('\n'));
    process.exit(1);
  }
  console.log(`a11y ok (${checks} screen checks, 0 violations)`);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
