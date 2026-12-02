// Supporters: the two kinds of account. Alex has a plan and a link; Sam signs up from the welcome
// screen's second option ("Support someone"), follows the link, sees only what Alex switches on,
// joins a walk and sends a cheer. Alex sets a default — what a new supporter starts with — gives it
// to Sam, changes Sam's switches alone, shows health rings and keeps one habit private. Then: removing a
// supporter, logging in again on a new phone, the link page as an invitation that needs an account
// (starting on the default), and the confirmation email.
// The service (Supabase Auth + the hl_* functions) is a stand-in with the same rules as
// supabase/supporters.sql — no real accounts or data. With HL_PG set (tools/sql-tests.sh --browser)
// the functions are the real SQL in a scratch Postgres instead. Usage: node tests/support.cjs [baseUrl]
const { chromium } = require('playwright');
const { standIn, postgres } = require('./support-service.cjs');
const base = process.argv[2] || 'http://localhost:8771/';
const SHOTS = process.env.SHOTS || ''; // a folder: also save screenshots of the new screens there

(async () => {
  const browser = await chromium.launch();
  const errors = [];
  const SUPA = 'https://jwjabhcebwnzhfphsuwg.supabase.co';
  const ymd = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const tomorrow = ymd(new Date(Date.now() + 864e5));

  // ---------- the service: accounts here, the hl_* functions in tests/support-service.cjs ----------
  const svc = process.env.HL_PG ? postgres(process.env.HL_PG) : standIn();
  const db = { users: {}, confirmEmail: false };
  const calls = [];
  const problems = []; // calls the service refused (none are expected, except the ones a step asks for)
  let failOnce = ''; // the next call of this function gets no answer from the service (a step asks for it)
  const session = (u) => ({ access_token: `tok_${u.email}`, refresh_token: `ref_${u.email}`, expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 3600, user: { email: u.email, user_metadata: u.meta } });
  const userOf = (req) => db.users[(req.headers().authorization || '').replace(/^Bearer tok_/, '')] || null;
  const mock = async (ctx) => {
    await ctx.route(`${SUPA}/auth/v1/**`, async (route) => {
      const req = route.request();
      const url = req.url();
      const body = req.postDataJSON() || {};
      const json = (status, b) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(b) });
      if (url.includes('/signup')) {
        if (db.users[body.email]) return json(422, { error_code: 'user_already_exists', msg: 'User already registered' });
        db.users[body.email] = { email: body.email, password: body.password, meta: body.data || {} };
        svc.addUser(body.email);
        calls.push({ fn: 'signup', body });
        return json(200, db.confirmEmail ? { id: 'u1', email: body.email } : session(db.users[body.email]));
      }
      if (url.includes('grant_type=password')) return db.users[body.email]?.password === body.password ? json(200, session(db.users[body.email])) : json(400, { error_code: 'invalid_credentials', msg: 'Invalid login credentials' });
      if (url.includes('/logout')) return route.fulfill({ status: 204, body: '' });
      if (url.endsWith('/auth/v1/user')) {
        const u = userOf(req);
        if (!u) return json(401, { msg: 'no' });
        if (req.method() === 'PUT') {
          u.meta = { ...u.meta, ...(body.data || {}) };
          calls.push({ fn: 'user', body });
        }
        return json(200, { email: u.email, user_metadata: u.meta });
      }
      return json(404, { msg: 'not mocked' });
    });
    await ctx.route(`${SUPA}/rest/v1/rpc/*`, async (route) => {
      const req = route.request();
      const fn = req.url().split('/').pop();
      const body = req.postDataJSON() || {};
      const u = userOf(req);
      calls.push({ fn, body, user: u?.email || null });
      const out = (status, b) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(b) });
      if (failOnce === fn) {
        failOnce = '';
        return out(503, { message: 'upstream unavailable' });
      }
      const r = svc.rpc(fn, body, u?.email || null);
      if (r?.__status) problems.push(`${fn}: ${r.message}`);
      return r?.__status ? out(r.__status, { message: r.message }) : out(200, r);
    });
  };
  const open = async (label, { width = 390 } = {}) => {
    const ctx = await browser.newContext({ viewport: { width, height: 844 } });
    await mock(ctx);
    const page = await ctx.newPage();
    page.on('pageerror', (e) => errors.push(`${label} pageerror: ${e.message}`));
    page.on('console', (m) => m.type() === 'error' && !/Failed to load resource/.test(m.text()) && errors.push(`${label} console: ${m.text()}`));
    return { ctx, page };
  };
  const toast = (page) => page.textContent('.toast');
  const text = (page) => page.textContent('main');
  const expect = (cond, msg) => cond || errors.push(msg);
  let shotN = 0;
  const shot = async (page, name) => {
    if (!SHOTS) return;
    await page.waitForTimeout(350);
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.screenshot({ path: `${SHOTS}/${String(++shotN).padStart(2, '0')}-${name}.png`, fullPage: true });
  };
  /** The switches save as they are flipped: wait until the open sheet says so, then close it with Done. */
  const done = async (page) => {
    await page.waitForFunction(() => /^Saved\b/.test(document.querySelector('.sheet.open .sup-saved')?.textContent || ''));
    await page.click('.sheet.open [data-done]');
    await page.waitForFunction(() => !document.querySelector('.sheet.open'));
  };
  const noSideScroll = async (page, label) => expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), `${label}: the page scrolls sideways`);

  // ---------- Alex: has a plan, makes a link, opens a walk to friends ----------
  const { page: alex } = await open('alex');
  await alex.goto(base);
  await alex.evaluate(() => localStorage.clear());
  await alex.goto(base);
  await alex.click('text=Explore with demo data first');
  await alex.waitForSelector('.tg-hero');
  await alex.evaluate((date) => {
    const s = JSON.parse(localStorage.getItem('habitlab.v1'));
    s.profile.demo = false; // sample data is never shown to supporters: make it "real"
    s.events = [{ id: 'ev1', title: 'Walk with friends', date, time: '18:00', place: 'Lake loop', kind: 'walk', notes: '', public: true, dur: 60 }];
    localStorage.setItem('habitlab.v1', JSON.stringify(s));
  }, tomorrow);
  await alex.reload();
  await alex.addLocatorHandler(alex.locator('.modal-wrap'), async () => alex.click('.modal-wrap button >> nth=-1'));
  await alex.goto(base + '#/you');
  await alex.click('a[href="#/supporters"]');
  await alex.waitForSelector('form[data-form=shareCreate]');
  await shot(alex, 'person-supporters-empty');
  await alex.fill('form[data-form=shareCreate] input[name=name]', 'Alex');
  await alex.click('form[data-form=shareCreate] button');
  await alex.waitForSelector('.share-link input');
  const link = await alex.inputValue('.share-link input');
  const calId = link.split('/').pop();
  expect(/\/j\/[0-9a-f-]{36}$/.test(link), 'Alex should get a link, in the form chat apps can preview: ' + link);
  expect(/No supporters yet/.test(await text(alex)), 'with a link and nobody following, the page says so');
  expect(svc.peek(calId)?.events.length === 1, 'the walk opened to friends is published');

  // ---------- Sam: the welcome screen's other option → a supporter account ----------
  const { page: sam } = await open('sam');
  await sam.goto(base);
  await sam.waitForSelector('button[data-action=supportStart]');
  expect(await sam.locator('button[data-action=next]:has-text("Get started")').count(), 'the welcome screen keeps "Get started"');
  expect(/Support someone/.test(await sam.textContent('button[data-action=supportStart]')), 'and offers "Support someone"');
  expect(await sam.evaluate(() => {
    const a = document.querySelector('button[data-action=next]').getBoundingClientRect();
    const b = document.querySelector('button[data-action=supportStart]').getBoundingClientRect();
    return a.top >= 0 && b.bottom <= window.innerHeight && b.top >= a.bottom;
  }), 'both choices are on screen when the app opens, one under the other');
  await shot(sam, 'welcome-two-options');
  await noSideScroll(sam, 'welcome');
  await sam.click('button[data-action=supportStart]');
  await sam.waitForSelector('form[data-form=accountSubmit] input[name=name]');
  expect(/Create a supporter account/.test(await sam.textContent('h1')), 'the supporter sign-up says what it is: ' + (await sam.textContent('h1')));
  await shot(sam, 'supporter-signup');
  await sam.fill('input[name=name]', 'Sam');
  await sam.fill('input[name=email]', 'sam@example.com');
  await sam.fill('input[name=password]', 'longenough1');
  await sam.click('form[data-form=accountSubmit] button.primary');
  await sam.waitForFunction(() => location.hash.startsWith('#/support'));
  await sam.waitForSelector('form[data-form=supportAdd]');
  expect(db.users['sam@example.com']?.meta.role === 'supporter' && db.users['sam@example.com'].meta.name === 'Sam', 'the account is a supporter’s, with the name: ' + JSON.stringify(db.users['sam@example.com']?.meta));
  expect(!(await sam.locator('.bottomnav a').count()), 'a supporter has no plan navigation');
  expect(!(await sam.evaluate(() => JSON.parse(localStorage.getItem('habitlab.v1')).profile)), 'and no plan was made for them');
  expect(/Nobody yet/.test(await text(sam)), 'nobody followed yet');
  await shot(sam, 'supporter-home-empty');
  // A bad link, then the real one
  await sam.fill('form[data-form=supportAdd] input[name=link]', 'hello');
  await sam.click('form[data-form=supportAdd] button');
  await sam.waitForSelector('.toast.show >> text=doesn’t look like');
  await sam.fill('form[data-form=supportAdd] input[name=link]', link);
  await sam.click('form[data-form=supportAdd] button');
  await sam.waitForSelector('.sup-person h1 >> text=Alex');
  expect(/hasn’t chosen what to show you yet/.test(await text(sam)), 'a new supporter sees no progress: ' + (await text(sam)).slice(0, 300));
  expect(!(await sam.locator('.sup-progress').count()), 'no progress card before Alex chooses');
  expect(await sam.locator('.join-ev >> text=Walk with friends').count(), 'but sees the walk Alex opened to friends');
  await shot(sam, 'supporter-person-nothing-shared');
  // Join the walk, as Sam (no name to type), and send a cheer
  await sam.click('button[data-action=supportJoin]');
  await sam.waitForSelector('.join-ev >> text=You’re in!');
  expect(svc.peek(calId).signups.some((s) => s.name === 'Sam' && s.user === 'sam@example.com'), 'the join is Sam’s: ' + JSON.stringify(svc.peek(calId).signups));
  // Add to my calendar: an .ics file with the activity
  const [dl] = await Promise.all([sam.waitForEvent('download'), sam.click('button[data-action=supportIcs]')]);
  const ics = require('fs').readFileSync(await dl.path(), 'utf8');
  expect(/BEGIN:VEVENT/.test(ics) && /SUMMARY:Walk with friends with Alex/.test(ics) && /LOCATION:Lake loop/.test(ics) && new RegExp(`DTSTART:${tomorrow.replace(/-/g, '')}T180000`).test(ics), 'the calendar file has the activity: ' + ics);
  await sam.click('button[data-action=supportCheerQuick] >> nth=0');
  await sam.click('form[data-form=supportCheer] button:has-text("Send cheer")');
  await sam.waitForSelector('.join-cheer >> text=Sent!');
  expect(svc.peek(calId).cheers[0]?.name === 'Sam' && svc.peek(calId).cheers[0].message === 'So proud of you!', 'the cheer arrives under Sam’s name');
  // What Sam sent is listed under the cheer box; Alex hasn't reacted yet
  await sam.waitForSelector('.sup-sent >> text=So proud of you!');
  expect(/Your cheers to Alex/.test(await sam.textContent('.sup-sent')) && !(await sam.locator('.sup-react').count()), 'Sam’s cheer is listed, with no reaction yet: ' + (await sam.textContent('.sup-sent')));

  // ---------- Alex: sees Sam, and sets the default — what a new supporter starts with ----------
  await alex.goto(base + '#/today');
  await alex.waitForSelector('.inbox-note');
  await alex.goto(base + '#/you');
  await alex.waitForSelector('a[href="#/supporters"] >> text=waiting for you to choose');
  await alex.click('a[href="#/supporters"]');
  await alex.waitForSelector('button[data-action=supporterOpen]');
  expect(/Sam/.test(await alex.textContent('.sup-people >> nth=1')) && /Sees only the activities you open to friends/.test(await alex.textContent('.sup-people >> nth=1')), 'Sam is listed, seeing only open activities: ' + (await alex.textContent('.sup-people >> nth=1')));
  expect(/Only the activities you open to friends/.test(await alex.textContent('button[data-action=supporterDefaultOpen]')), 'the default shows nothing until chosen: ' + (await alex.textContent('button[data-action=supporterDefaultOpen]')));
  expect(!calls.some((c) => c.fn === 'hl_publish_progress'), 'nothing is published while nobody may see anything');
  await shot(alex, 'person-supporters-list');
  await alex.click('button[data-action=supporterDefaultOpen]');
  await alex.waitForSelector('.sheet.open form[data-form=supporterDefaultSave]');
  expect((await alex.locator('.sheet input[name=access]').count()) === 5 && !(await alex.locator('.sheet input[name=access]:checked').count()), 'five things to share, none on to start with');
  expect(!(await alex.locator('.sheet button:has-text("Save")').count()) && /saved as you switch/.test(await alex.textContent('.sheet')), 'no Save button to forget: a switch is saved when it is flipped');
  expect(/doesn’t change what the person already supporting you sees/.test(await alex.textContent('.sheet')), 'the default is for new supporters, and says so: ' + (await alex.textContent('.sheet')).slice(0, 320));
  await shot(alex, 'person-default');
  await alex.click('.sheet .switch:has(input[value=streak])');
  await alex.click('.sheet .switch:has(input[value=habits])');
  await done(alex);
  await alex.waitForSelector('button[data-action=supporterDefaultOpen] >> text=Your streak and level, habits');
  expect(svc.peek(calId).default.join() === 'habits,streak' && svc.peek(calId).supporters[0].access.join() === '', 'the default is kept; Sam, who was already there, is not changed by it: ' + JSON.stringify(svc.peek(calId)));
  // What the default shows is published at once — ready for whoever joins next, though nobody sees it yet
  const sent = calls.filter((c) => c.fn === 'hl_publish_progress').at(-1)?.body.p_progress;
  expect(sent && Object.keys(sent).sort().join() === 'habits,streak', 'only what was switched on leaves the phone: ' + JSON.stringify(sent && Object.keys(sent)));
  expect(sent?.streak?.days >= 0 && sent?.streak?.level >= 1 && Array.isArray(sent?.habits?.list) && sent.habits.list[0]?.week.length === 7, 'the summary has a streak, a level and the week of each habit: ' + JSON.stringify(sent));
  expect(!JSON.stringify(sent).match(/kcal|weightKg|kg"/), 'no weight or food in it');
  await sam.reload();
  await sam.waitForSelector('.sup-person h1 >> text=Alex');
  expect(/hasn’t chosen what to show you yet/.test(await text(sam)) && !(await sam.locator('.sup-progress').count()), 'Sam still sees nothing: a default is for people who join after it');
  // One tap gives Sam what the default shows
  await alex.click('button[data-action=supporterOpen]');
  await alex.waitForSelector('.sheet.open form[data-form=supporterSave]');
  expect(!(await alex.locator('.sheet input[name=access]:checked').count()) && (await alex.locator('.sheet [data-action=supporterUseDefault]').count()), 'Sam’s own switches are all off, with a way to set them to the default');
  await alex.click('.sheet [data-action=supporterUseDefault]');
  await alex.waitForFunction(() => document.querySelectorAll('.sheet.open input[name=access]:checked').length === 2); // the switches show it
  await done(alex);
  await alex.waitForSelector('.sup-people >> text=Sees your streak and level, habits');
  expect(svc.peek(calId).supporters[0].access.join() === 'habits,streak', 'Sam now has what the default shows: ' + JSON.stringify(svc.peek(calId).supporters));
  // The cheer and the join are in the inbox, with the new supporter
  await alex.goto(base + '#/inbox');
  await alex.waitForSelector('.inbox-list');
  const inbox = await alex.textContent('.inbox-list');
  expect(/So proud of you!/.test(inbox) && /Joining you: Walk with friends/.test(inbox) && /Supports you/.test(inbox), 'inbox: cheer, join and the supporter: ' + inbox);
  // Alex reacts to the cheer: one tap under it — a sign, not a reply
  const cheerRow = '.inbox-item:has-text("So proud of you!")';
  const stored = async (want) => {
    for (let i = 0; i < 60 && (svc.peek(calId).cheers[0].reaction ?? null) !== want; i++) await alex.waitForTimeout(50);
    return (svc.peek(calId).cheers[0].reaction ?? null) === want;
  };
  const pressed = () => alex.$$eval(`${cheerRow} .react[aria-pressed=true]`, (els) => els.map((e) => e.dataset.r).join());
  expect((await alex.$$eval(`${cheerRow} .react`, (els) => els.map((e) => e.textContent.trim()).join(' '))) === '👍 ❤️ 🚀 ⭐ 💪 🙏', 'six reactions under the cheer: ' + (await alex.textContent(`${cheerRow} .react-row`)));
  expect((await alex.locator('.inbox-item .react-row').count()) === 1 && !(await pressed()), 'only under the cheer (not the join or the new supporter), none chosen yet');
  expect((await alex.$$eval(`${cheerRow} .react`, (els) => els.every((e) => e.getAttribute('aria-label') && e.getBoundingClientRect().height >= 44 && e.getBoundingClientRect().width >= 40))), 'each reaction has a name for screen readers and is big enough to tap');
  expect(/person who sent it sees it next to their message/.test(await text(alex)), 'the inbox says who sees a reaction');
  await alex.click(`${cheerRow} .react[data-r=heart]`);
  await alex.waitForSelector(`${cheerRow} .react[data-r=heart][aria-pressed=true]`);
  expect(await stored('heart'), 'the heart is saved: ' + JSON.stringify(svc.peek(calId).cheers));
  expect(calls.filter((c) => c.fn === 'hl_react').at(-1).body.p_reaction === 'heart' && calls.filter((c) => c.fn === 'hl_react').at(-1).user === null, 'sent with the calendar key (no login needed), as a word from the list');
  await shot(alex, 'person-inbox-reaction');
  await noSideScroll(alex, 'inbox with reactions');
  // Another one replaces it; the same one again takes it back
  await alex.click(`${cheerRow} .react[data-r=rocket]`);
  await alex.waitForSelector(`${cheerRow} .react[data-r=rocket][aria-pressed=true]`);
  expect((await pressed()) === 'rocket' && (await stored('rocket')), 'one reaction per cheer: the rocket replaces the heart');
  await alex.click(`${cheerRow} .react[data-r=rocket]`);
  await alex.waitForFunction(() => !document.querySelector('.inbox-item .react[aria-pressed=true]'));
  expect(await stored(null), 'tapping it again takes the reaction back: ' + JSON.stringify(svc.peek(calId).cheers));
  // Quick taps: the last one wins, also in what is stored
  for (const r of ['up', 'star', 'strong']) await alex.click(`${cheerRow} .react[data-r=${r}]`);
  expect((await pressed()) === 'strong' && (await stored('strong')), 'after three quick taps the last one stands: ' + (await pressed()) + ' / ' + JSON.stringify(svc.peek(calId).cheers));
  // The service doesn't answer: the reaction goes back to what it was, and says so
  failOnce = 'hl_react';
  await alex.click(`${cheerRow} .react[data-r=thanks]`);
  await alex.waitForSelector('.toast.show:has-text("Couldn’t save your reaction")');
  expect((await pressed()) === 'strong' && (await stored('strong')), 'a reaction that couldn’t be saved isn’t shown as given: ' + (await pressed()));
  await alex.click(`${cheerRow} .react[data-r=heart]`);
  expect(await stored('heart'), 'and the next try works');
  // It survives leaving and coming back (it is read from the service, not kept on the page)
  await alex.reload();
  await alex.waitForSelector(`${cheerRow} .react[data-r=heart][aria-pressed=true]`);
  // Whatever the service sends is shown as text, and only a real id with a real reaction makes buttons
  const HOSTILE = '"><img src=x onerror="window.__x=1"><svg onload="window.__x=1">';
  const hostile = (route) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify([
    { id: '7" onclick="window.__x=1" x="', name: HOSTILE, message: HOSTILE, at: new Date().toISOString(), reaction: HOSTILE, reach: true },
    { id: 8, name: 'Maria', message: 'not reachable', at: new Date().toISOString(), reaction: 'heart', reach: 'yes' },
    { id: 9, name: 'Noor', message: 'odd reaction', at: new Date().toISOString(), reaction: 'javascript:alert(1)', reach: true },
  ]) });
  await alex.context().route(`${SUPA}/rest/v1/rpc/hl_cheers`, hostile);
  await alex.reload();
  await alex.waitForSelector('.inbox-item:has-text("odd reaction")');
  expect((await alex.locator('.react-row').count()) === 1 && (await alex.locator('.inbox-item:has-text("odd reaction") .react').count()) === 6 && !(await alex.locator('.react[aria-pressed=true]').count()), 'buttons only for a cheer with a real id that reaches its sender; an unknown reaction is none: ' + (await alex.locator('.react-row').count()));
  expect(!(await alex.locator('.inbox-list img, .inbox-list svg, .inbox-list [onclick], .inbox-list [onerror]').count()) && !(await alex.evaluate(() => window.__x)), 'hostile text in a cheer stays text');
  expect((await alex.textContent('.inbox-list')).includes('<img src=x'), 'and is shown as written');
  await alex.context().unroute(`${SUPA}/rest/v1/rpc/hl_cheers`, hostile);
  await alex.reload();
  await alex.waitForSelector(`${cheerRow} .react[data-r=heart][aria-pressed=true]`);

  // ---------- Sam: now sees the streak and the habits, nothing else ----------
  await sam.click('.sup-top .brand'); // back to the top of "People you support"
  await sam.reload();
  await sam.waitForSelector('.sup-progress');
  const seen = await sam.textContent('.sup-progress');
  expect(/Day streak/.test(seen) && /Level/.test(seen) && /Habits/.test(seen), 'Sam sees streak, level and habits: ' + seen);
  expect(!/Movement|Weight/.test(seen), 'and not movement or weight: ' + seen);
  expect((await sam.locator('.sup-week span').count()) % 7 === 0 && (await sam.locator('.sup-week').count()) >= 1, 'each habit shows its last seven days');
  expect(await sam.locator('.join-ev.sup-mine').count(), 'the walk is still marked as joined after a reload');
  // Alex's reaction is next to Sam's cheer, and Sam is told once
  expect(/❤️/.test(await sam.textContent('.sup-sent .sup-react')) && /Alex reacted/.test(await sam.textContent('.sup-sent')), 'Sam sees Alex’s heart next to the cheer: ' + (await sam.textContent('.sup-sent')));
  expect((await sam.getAttribute('.sup-sent .sup-react', 'aria-label')) === 'Heart', 'with a name for screen readers');
  await sam.waitForSelector('.toast.show:has-text("Alex reacted to your cheer")');
  await sam.reload();
  await sam.waitForSelector('.sup-sent .sup-react');
  await sam.waitForTimeout(600);
  expect(!/reacted to your cheer/.test((await sam.locator('.toast.show').count()) ? await toast(sam) : ''), 'told once, not on every visit');

  // ---------- How to support: the big button comes first, and opens the guide ----------
  expect(await sam.evaluate(() => {
    const cta = document.querySelector('.sup-page .guide-cta');
    const next = document.querySelector('.sup-page .sup-progress');
    return !!cta && cta.getBoundingClientRect().height >= 64 && cta.getBoundingClientRect().bottom <= next.getBoundingClientRect().top && cta.getBoundingClientRect().top < window.innerHeight / 2;
  }), 'the “How to support” button is big and comes first, above how it’s going');
  expect(/How to support/.test(await sam.textContent('.guide-cta strong')) && /help Alex keep going/.test(await sam.textContent('.guide-cta')), 'it says what it is, and who for: ' + (await sam.textContent('.guide-cta')));
  await sam.click('.guide-cta');
  await sam.waitForSelector('.guide h1:has-text("How to support")');
  const guideTitles = await sam.$$eval('.guide-sec h2', (h) => h.map((x) => x.textContent.trim()));
  expect(['Start by asking', 'The attitude that helps', 'What to say', 'What not to say', 'Messages you can send', 'Helping the mindset shift', 'What to do', 'What not to do', 'When it stalls', 'Look after yourself too', 'When to get more help', 'What this is based on'].join('|') === guideTitles.join('|'), 'the guide has its twelve parts, in order: ' + guideTitles.join(' | '));
  expect((await sam.locator('.guide-swaps li').count()) === 9 && (await sam.$$eval('.guide-swaps li', (l) => l.every((x) => x.querySelector('.gs-dont') && x.querySelector('.gs-why')?.textContent.trim() && x.querySelector('.gs-try')))), 'nine things not to say, each with why it hurts and what to try instead');
  expect(/What would actually help you right now\?/.test(await sam.textContent('.guide-quote')) && /You are stronger than you think/.test(await sam.textContent('#guide-say')), 'what to ask, and what to say');
  expect((await sam.$$eval('.guide-src a', (a) => a.length >= 12 && a.every((x) => x.target === '_blank' && /noopener/.test(x.rel) && /^https:\/\//.test(x.getAttribute('href'))))), 'the sources are linked, and open outside the app');
  expect(/general information/.test(await text(sam)) && /call emergency services/.test(await sam.textContent('#guide-help')), 'it says what it is not, and when to get more help');
  await noSideScroll(sam, 'the guide');
  await shot(sam, 'supporter-guide');
  // The contents list jumps to a part
  await sam.click('.guide-toc [data-id=messages]');
  await sam.waitForFunction(() => document.activeElement?.id === 'guide-messages');
  // A message from the guide goes into Alex's cheer box, to send as it is or change first
  expect((await sam.$$eval('.guide-send button', (b) => b.length === 7 && b.every((x) => x.textContent.trim() === 'Send to Alex'))), 'each message can be sent to Alex: ' + (await sam.$$eval('.guide-send button', (b) => b.map((x) => x.textContent.trim()).join(','))));
  expect(!(await sam.locator('.guide-send li:has-text("Saw this and thought of you") button').count()), 'the one that goes with a photo or a song has no button');
  await sam.click('.guide-send li:has-text("You don’t have to be perfect") button');
  await sam.waitForSelector('form[data-form=supportCheer] textarea');
  expect((await sam.inputValue('form[data-form=supportCheer] textarea')) === 'You don’t have to be perfect. You just have to keep going.' && (await sam.evaluate(() => document.activeElement?.name === 'message')), 'it is waiting in the cheer box, with the cursor there: ' + (await sam.inputValue('form[data-form=supportCheer] textarea')));
  expect(svc.peek(calId).cheers.length === 1, 'nothing is sent until Sam taps Send');
  await sam.click('form[data-form=supportCheer] button:has-text("Send cheer")');
  await sam.waitForSelector('.join-cheer >> text=Sent!');
  expect(svc.peek(calId).cheers[0].message === 'You don’t have to be perfect. You just have to keep going.' && svc.peek(calId).cheers.length === 2, 'and then it arrives as a cheer: ' + JSON.stringify(svc.peek(calId).cheers));
  await sam.click('[data-action=supportCheerAgain]');
  expect((await sam.inputValue('form[data-form=supportCheer] textarea')) === '', 'the box is empty again afterwards');
  await sam.reload();
  await sam.waitForSelector('.sup-progress');
  await shot(sam, 'supporter-person-progress');
  await noSideScroll(sam, 'person page');
  // Hostile text from the service is shown as text
  svc.poke(calId, { name: '<img src=x onerror=window.__x=1>', habitTitle: '<script>window.__x=1</script><b>bold</b>', streakTitle: '"><svg onload=window.__x=1>' });
  await sam.reload();
  await sam.waitForSelector('.sup-progress');
  expect(!(await sam.evaluate(() => window.__x)) && !(await sam.locator('.sup-page img, .sup-page b:has-text("bold")').count()), 'markup from the service is not run or rendered');
  await sam.click('.guide-cta');
  await sam.waitForSelector('.guide-send button');
  expect(!(await sam.evaluate(() => window.__x)) && !(await sam.locator('.guide img').count()) && (await sam.textContent('.guide-send button >> nth=0')).includes('<img src=x'), 'nor in the guide, where the name is on the buttons');
  svc.poke(calId, { name: 'Alex' });
  await sam.goto(base + '#/support');
  await sam.waitForSelector('.sup-progress');

  // ---------- Alex can read what supporters are told ----------
  await alex.goto(base + '#/supporters');
  await alex.waitForSelector('a.guide-row[href="#/how-to-support"]');
  await alex.click('a.guide-row');
  await alex.waitForSelector('.guide h1:has-text("How to support")');
  expect((await alex.locator('.bottomnav a').count()) > 0 && (await alex.$$eval('.guide-send button', (b) => b.every((x) => x.textContent.trim() === 'Copy'))), 'the guide opens inside Alex’s app, with nobody to send the messages to');
  await alex.click('[data-action=guideBack]');
  await alex.waitForFunction(() => location.hash === '#/supporters');

  // ---------- Alex changes Sam's switches alone: more, then some of it back ----------
  await alex.goto(base + '#/supporters');
  await alex.click('button[data-action=supporterOpen]');
  await alex.waitForSelector('.sheet.open form[data-form=supporterSave]');
  expect((await alex.locator('.sheet input[name=access]:checked').count()) === 2, 'Sam’s switches show what he sees');
  expect(!(await alex.locator('.sheet [data-action=supporterUseDefault]:visible').count()), 'nothing to set while Sam has exactly the default');
  await shot(alex, 'person-choose-access');
  await alex.click('.sheet .switch:has(input[value=move])');
  await alex.click('.sheet .switch:has(input[value=rings])');
  await alex.click('.sheet .switch:has(input[value=weight])');
  await done(alex);
  await alex.waitForSelector('.sup-people >> text=health rings, weight change');
  await alex.waitForTimeout(300);
  expect(svc.peek(calId).supporters[0].access?.join() === 'habits,move,rings,streak,weight' && svc.peek(calId).default.join() === 'habits,streak', 'Sam has a list of his own; the default is untouched: ' + JSON.stringify(svc.peek(calId)));
  const all = calls.filter((c) => c.fn === 'hl_publish_progress').at(-1)?.body.p_progress;
  expect(all && Object.keys(all).sort().join() === 'habits,move,rings,streak,weight', 'all five are published once switched on: ' + JSON.stringify(all && Object.keys(all)));
  expect(all?.rings?.list.length === 7 && all.rings.list.every((r) => Object.keys(r).sort().join() === 'id,pct' && r.pct >= 0 && r.pct <= 100), 'health rings are seven percentages and nothing else: ' + JSON.stringify(all?.rings));
  expect(all?.weight && Object.keys(all.weight).sort().join() === 'change,units' && Math.abs(all.weight.change) < 60, 'weight is a change, not the weight: ' + JSON.stringify(all?.weight));
  await sam.reload();
  await sam.waitForSelector('.sup-progress >> text=Movement');
  expect(/change since the start/.test(await sam.textContent('.sup-progress')), 'Sam now sees the weight change');
  expect((await sam.locator('.sup-ring').count()) === 7 && /Heart/.test(await sam.textContent('.sup-rings')) && /Gut/.test(await sam.textContent('.sup-rings')), 'and the seven health rings: ' + (await sam.textContent('.sup-progress')).slice(0, 400));
  await shot(sam, 'supporter-person-everything');
  await noSideScroll(sam, 'person page with rings');
  // One habit kept private: on the habit itself, "Share with supporters" off — it leaves the summary
  const habitsBefore = all.habits.list.map((h) => h.title);
  await alex.goto(base + '#/habits');
  await alex.click('button[data-action=manage] >> nth=1'); // (not the weigh-in habit: the next step logs a weigh-in and expects it to show)
  await alex.waitForSelector('.sheet.open input[data-change=habitShare]');
  expect(await alex.isChecked('.sheet input[data-change=habitShare]'), 'a habit is shared until you say otherwise');
  const kept = (await alex.textContent('.sheet h2')).trim();
  await shot(alex, 'person-habit-share');
  await alex.click('.sheet .habit-share .switch');
  await alex.waitForSelector('.toast.show >> text=Kept to yourself');
  await alex.keyboard.press('Escape');
  await alex.waitForTimeout(6000);
  const after = calls.filter((c) => c.fn === 'hl_publish_progress').at(-1)?.body.p_progress;
  expect(habitsBefore.includes(kept) && after?.habits?.list.length === habitsBefore.length - 1 && !after.habits.list.some((h) => h.title === kept), `“${kept}” is no longer published: ` + JSON.stringify(after?.habits?.list.map((h) => h.title)));
  await sam.reload();
  await sam.waitForSelector('.sup-progress');
  expect(!(await sam.textContent('.sup-progress')).includes(kept), 'and Sam no longer sees that habit');
  // Logging something reaches the supporter a few seconds later
  const before = calls.filter((c) => c.fn === 'hl_publish_progress').length;
  await alex.goto(base + '#/today');
  await alex.waitForSelector('.tg-hero');
  await alex.evaluate(() => document.querySelector('.bottomnav .tab-log').click());
  await alex.click('.sheet .ql-tile[data-action=openWeigh]');
  await alex.click('.sheet button[data-action=sheetStep][data-d^="-"]');
  await alex.click('.sheet button:has-text("Save weigh-in")');
  await alex.waitForTimeout(6200);
  expect(calls.filter((c) => c.fn === 'hl_publish_progress').length > before, 'a change is published to supporters in the background');
  // Take the weight back
  await alex.goto(base + '#/supporters');
  await alex.click('button[data-action=supporterOpen]');
  await alex.waitForSelector('.sheet.open form[data-form=supporterSave]');
  await alex.click('.sheet .switch:has(input[value=weight])');
  await done(alex);
  await alex.waitForFunction(() => !document.querySelector('.sheet.open'));
  await alex.waitForTimeout(300);
  expect(!('weight' in svc.peek(calId).progress), 'weight is no longer stored once nobody may see it: ' + JSON.stringify(Object.keys(svc.peek(calId).progress)));
  await sam.reload();
  await sam.waitForSelector('.sup-progress');
  expect(!/change since the start/.test(await sam.textContent('.sup-progress')), 'and Sam no longer sees it');
  // The default changes: it is for people who join from now on — Sam keeps what he has.
  // (Closed straight after the flip, without waiting: it is saved all the same.)
  await alex.click('button[data-action=supporterDefaultOpen]');
  await alex.waitForSelector('.sheet.open form[data-form=supporterDefaultSave]');
  await alex.click('.sheet .switch:has(input[value=habits])');
  await alex.keyboard.press('Escape');
  await alex.waitForSelector('button[data-action=supporterDefaultOpen] >> text=Your streak and level');
  expect(svc.peek(calId).default.join() === 'streak' && svc.peek(calId).supporters[0].sees.join() === 'habits,move,rings,streak', 'a new default leaves the people already there alone: ' + JSON.stringify(svc.peek(calId)));
  await sam.reload();
  await sam.waitForSelector('.sup-progress >> text=Movement');
  // "Set to my default" gives Sam what a new supporter would get now; the rest is no longer stored
  await alex.click('button[data-action=supporterOpen]');
  await alex.waitForSelector('.sheet.open [data-action=supporterUseDefault]');
  await alex.click('.sheet [data-action=supporterUseDefault]');
  await done(alex);
  expect(svc.peek(calId).supporters[0].access.join() === 'streak' && Object.keys(svc.peek(calId).progress).join() === 'streak', 'Sam has the default; only the streak is stored: ' + JSON.stringify(svc.peek(calId)));
  await sam.reload();
  await sam.waitForSelector('.sup-progress >> text=Day streak');
  expect(!/Movement|Habits|Health rings/.test(await sam.textContent('.sup-progress')), 'Sam sees the default only: ' + (await sam.textContent('.sup-progress')));

  // ---------- Sam changes their mind about the walk ----------
  await sam.click('button[data-action=supportLeave]');
  await sam.waitForSelector('button[data-action=supportJoin]');
  expect(!svc.peek(calId).signups.length, 'leaving removes the join');
  await sam.click('button[data-action=supportJoin]');
  await sam.waitForSelector('.join-ev.sup-mine');

  // ---------- Sam on a new phone: logging in opens the people they support ----------
  const { page: sam2 } = await open('sam2');
  await sam2.goto(base);
  await sam2.click('a[href="#/account"]');
  await sam2.fill('form[data-form=accountSubmit] input[name=email]', 'sam@example.com');
  await sam2.fill('form[data-form=accountSubmit] input[name=password]', 'longenough1');
  await sam2.click('form[data-form=accountSubmit] button.primary');
  await sam2.waitForSelector('.sup-person h1 >> text=Alex');
  expect(await sam2.locator('.join-ev.sup-mine').count(), 'the join made on the other phone shows here too');
  expect((await sam2.evaluate(() => JSON.parse(localStorage.getItem('habitlab.v1')).supporter?.name)) === 'Sam', 'the name comes with the account');
  // The account page is a supporter's: a name, log out, and a way to a plan of their own
  await sam2.click('.sup-top a[href="#/account"]');
  await sam2.waitForSelector('form[data-form=accountName]');
  expect(/Supporter account/.test(await sam2.textContent('h1')) && (await sam2.locator('a[href="#/start"]').count()), 'a supporter’s account page');
  await shot(sam2, 'supporter-account');
  await sam2.fill('form[data-form=accountName] input[name=name]', 'Sammy');
  await sam2.click('form[data-form=accountName] button:has-text("Save name")');
  await sam2.waitForSelector('.toast.show >> text=that’s the name');
  expect(svc.peek(calId).supporters[0].name === 'Sammy', 'a new name reaches the person: ' + JSON.stringify(svc.peek(calId).supporters));
  // Log out: back to the welcome screen, nothing kept
  await sam2.click('[data-action=accountLogout]');
  await sam2.click('.modal-wrap button >> nth=-1');
  await sam2.waitForSelector('button[data-action=supportStart]');
  expect(!(await sam2.evaluate(() => localStorage.getItem('habitlab.following') || localStorage.getItem('habitlab.account'))), 'logging out forgets the login and the people');

  // ---------- Alex removes Sam ----------
  await alex.goto(base + '#/supporters');
  await alex.click('button[data-action=supporterOpen]');
  await alex.waitForSelector('.sheet.open [data-action=supporterRemove]');
  await alex.click('.sheet [data-action=supporterRemove]');
  await alex.waitForSelector('main >> text=No supporters yet');
  expect(!svc.peek(calId).supporters.length && !svc.peek(calId).signups.length && Object.keys(svc.peek(calId).progress).join() === 'streak', 'removed: no supporter, no join of theirs; stored is only what the default shows a newcomer: ' + JSON.stringify(svc.peek(calId)));
  await sam.reload();
  await sam.waitForSelector('main >> text=Nobody yet');

  // ---------- The link as it is shared: a preview for chat apps, and on to the invitation for a person ----------
  const { page: bea } = await open('bea');
  const shared = await bea.request.get(base + 'j/' + calId);
  const preview = await shared.text();
  expect(shared.status() === 200 && /<meta property="og:title" content="[^"]*asked for your support">/.test(preview) && /<meta property="og:image" content="[^"]+invite\.jpg">/.test(preview) && /<meta property="og:description" content="[^"]{40,}">/.test(preview), 'the shared address has a title, a description and a picture for the preview: ' + preview.slice(0, 500));
  expect(!/<script/i.test(preview) && /content-security-policy/i.test(JSON.stringify(shared.headers())), 'and it is served under the site’s policy, with no script of its own');
  expect((await bea.request.get(base + 'icons/invite.jpg')).status() === 200, 'the preview picture is there');

  // ---------- From the link: make a supporter account and follow in one go ----------
  db.confirmEmail = true; // this time the service asks to confirm the email first
  await bea.goto(base + 'j/' + calId); // the address as it was sent
  await bea.waitForSelector('.join-follow');
  expect((await bea.evaluate(() => location.hash)) === '#/join/' + calId, 'opening the shared address lands on the invitation: ' + (await bea.evaluate(() => location.href)));
  expect(/Alex has asked for your support/.test(await text(bea)) && /Walk with friends/.test(await text(bea)), 'the link is an invitation that shows what there is to join');
  expect(!(await bea.locator('.join-ev button, form[data-form=joinSave], form[data-form=joinCheer]').count()), 'joining and cheering need a supporter account now');
  await shot(bea, 'link-page-follow');
  await bea.click('button[data-action=joinFollow]');
  await bea.waitForSelector('form[data-form=accountSubmit] input[name=name]');
  expect(/You’ll be connected to\s*Alex/.test(await text(bea)), 'the sign-up says it connects to Alex by itself: ' + (await text(bea)).slice(0, 300));
  await bea.fill('input[name=name]', 'Bea');
  await bea.fill('input[name=email]', 'bea@example.com');
  await bea.fill('input[name=password]', 'longenough1');
  await bea.click('form[data-form=accountSubmit] button.primary');
  await bea.waitForSelector('main >> text=Check your email');
  expect(/connected to\s*Alex/.test(await text(bea)), 'and so does the "check your email" screen');
  expect(db.users['bea@example.com']?.meta.follow === calId, 'the link they came from is kept with the account');
  // The confirmation email opens in another browser: logged in, the link is followed, and they land on Alex
  const { page: mail } = await open('mail');
  await mail.goto(base + '#access_token=tok_bea%40example.com&refresh_token=ref_x&expires_in=3600&token_type=bearer&type=signup');
  await mail.waitForSelector('.sup-person h1 >> text=Alex');
  expect(svc.peek(calId).supporters.some((s) => s.user === 'bea@example.com' && s.name === 'Bea'), 'Bea follows Alex: ' + JSON.stringify(svc.peek(calId).supporters));
  expect(!/access_token/.test(await mail.evaluate(() => location.href)), 'the login is removed from the address');
  await mail.waitForFunction(() => true);
  await mail.waitForTimeout(400);
  expect(db.users['bea@example.com'].meta.follow == null, 'and the link isn’t followed a second time later');
  // A new supporter starts with the default — and sees it at once, without Alex's phone doing anything
  const beaRow = svc.peek(calId).supporters.find((x) => x.user === 'bea@example.com');
  expect(beaRow.access?.join() === 'streak', 'Bea starts with the default: ' + JSON.stringify(beaRow));
  await mail.waitForSelector('.sup-progress >> text=Day streak');
  expect(!/Habits|Movement|Weight/.test(await mail.textContent('.sup-progress')), 'exactly the default, nothing more: ' + (await mail.textContent('.sup-progress')));
  await alex.goto(base + '#/today');
  await alex.goto(base + '#/supporters');
  await alex.waitForSelector('.sup-people >> text=Bea');
  expect(/Bea/.test(await alex.textContent('.sup-people >> nth=1')) && /Sees your streak and level/.test(await alex.textContent('.sup-people >> nth=1')), 'Alex sees Bea with what the default gave her: ' + (await alex.textContent('.sup-people >> nth=1')));

  // ---------- From the link, when no confirmation email is asked: connected the moment the account exists ----------
  db.confirmEmail = false;
  const { page: cy } = await open('cy');
  // Anyone can read the guide, account or not: from the invitation, or straight from its address
  await cy.goto(base + '#/join/' + calId);
  await cy.waitForSelector('.join-follow');
  await cy.click('.join-hero a[href="#/how-to-support"], a[href="#/how-to-support"]');
  await cy.waitForSelector('.guide h1:has-text("How to support")');
  expect((await cy.$$eval('.guide-send button', (b) => b.length === 7 && b.every((x) => x.textContent.trim() === 'Copy'))) && !calls.some((c) => c.user === null && c.fn === 'hl_following'), 'without an account the guide reads the same; its messages are copied instead of sent');
  await cy.goto(base + '#/join/' + calId);
  await cy.waitForSelector('.join-follow');
  await cy.click('button[data-action=joinFollow]');
  await cy.waitForSelector('form[data-form=accountSubmit] input[name=name]');
  await cy.fill('input[name=name]', 'Cy');
  await cy.fill('input[name=email]', 'cy@example.com');
  await cy.fill('input[name=password]', 'longenough1');
  await cy.click('form[data-form=accountSubmit] button.primary');
  await cy.waitForSelector('.sup-person h1 >> text=Alex'); // no link to paste: straight to Alex
  expect(svc.peek(calId).supporters.some((x) => x.user === 'cy@example.com' && x.name === 'Cy'), 'Cy is connected to Alex without pasting anything: ' + JSON.stringify(svc.peek(calId).supporters));
  expect(!(await cy.evaluate(() => localStorage.getItem('habitlab.follow') || localStorage.getItem('habitlab.followName'))), 'the waiting link is cleared once followed');
  expect(await cy.locator('.join-ev >> text=Walk with friends').count(), 'and Cy can join from there');

  // ---------- From the link, with an account they already have: logging in connects them ----------
  const { page: sam3 } = await open('sam3');
  await sam3.goto(base + '#/join/' + calId);
  await sam3.waitForSelector('.join-follow');
  await sam3.click('[data-action=joinFollowLogin]');
  await sam3.waitForSelector('form[data-form=accountSubmit]');
  expect(/You’ll be connected to\s*Alex/.test(await text(sam3)) && !(await sam3.locator('form[data-form=accountSubmit] input[name=name]').count()), 'the log-in says it connects to Alex: ' + (await text(sam3)).slice(0, 300));
  await sam3.fill('form[data-form=accountSubmit] input[name=email]', 'sam@example.com');
  await sam3.fill('form[data-form=accountSubmit] input[name=password]', 'longenough1');
  await sam3.click('form[data-form=accountSubmit] button.primary');
  await sam3.waitForSelector('.sup-person h1 >> text=Alex');
  expect(svc.peek(calId).supporters.some((x) => x.user === 'sam@example.com'), 'logging in from the link connects Sam again: ' + JSON.stringify(svc.peek(calId).supporters));

  // ---------- Someone with a plan can support a friend too ----------
  await alex.goto(base + '#/support');
  await alex.waitForSelector('a[href="#/account/supporter"]');
  expect(await alex.locator('.bottomnav a').count(), 'with a plan of your own the app navigation stays');
  await shot(alex, 'person-support-someone');

  // ---------- A supporter can start a plan of their own and keeps supporting ----------
  db.confirmEmail = false;
  await sam.click('a[href="#/start"]');
  await sam.waitForSelector('button[data-action=next]');
  expect(await sam.locator('a[href="#/support"] >> text=Back to the people you support').count(), 'the welcome screen leads back');
  expect(!(await sam.locator('button[data-action=supportStart]').count()), 'and doesn’t offer "Support someone" again');

  await browser.close();
  expect(!problems.length, 'the service refused: ' + problems.join(' | '));
  if (errors.length) {
    console.error(errors.join('\n'));
    process.exit(1);
  }
  console.log(`support ok${svc.kind === 'postgres' ? ' (against the real SQL)' : ''}`);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
