// Ready-made supporter screens for the suites that crawl every screen (a11y, textfit): the service
// answers with one person followed (showing everything they can) and two supporters — one with
// what the default gives, one with less — so those
// screens open without walking through sign-up. Nothing real is called. See tests/support.cjs for
// the walkthrough itself.
const SUPA = 'https://jwjabhcebwnzhfphsuwg.supabase.co';
const ID = '11111111-1111-4111-8111-111111111111';
const ymd = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const now = () => new Date().toISOString();

const person = () => ({
  id: ID, name: 'Alexandra', me: 'Sam', since: new Date(Date.now() - 20 * 864e5).toISOString(), access: ['streak', 'habits', 'move', 'rings', 'weight'], progress_at: now(),
  progress: {
    streak: { days: 26, level: 7, title: 'Committed', since: ymd(new Date(Date.now() - 40 * 864e5)) },
    habits: { day: ymd(new Date()), list: [{ title: '10-minute walk after a meal', week: [2, 2, 0, 1, 2, 2, 0], streak: 12 }, { title: 'Close the kitchen after dinner', week: [2, 0, 2, 2, 2, 0, 2], streak: 3 }] },
    move: { minutes: 95, goal: 150, sessions: 3, strength: 1, strengthGoal: 2 },
    rings: { week: ymd(new Date()), list: [{ id: 'heart', pct: 63 }, { id: 'muscle', pct: 50 }, { id: 'brain', pct: 100 }, { id: 'knees', pct: 80 }, { id: 'gut', pct: 72 }, { id: 'sugar', pct: 100 }, { id: 'kidneys', pct: 43 }] },
    weight: { change: -3.4, units: 'metric' },
  },
  cheers: [
    { id: 12, message: 'Saw you kept your streak through the whole rainy week — so proud of you, keep going!', at: new Date(Date.now() - 3 * 3600e3).toISOString(), reaction: 'heart', reacted_at: new Date(Date.now() - 3600e3).toISOString() },
    { id: 9, message: 'You’ve got this 💪', at: new Date(Date.now() - 2 * 864e5).toISOString(), reaction: null, reacted_at: null },
  ],
  events: [
    { id: 'ev1', title: 'Walk with friends around the lake', date: ymd(new Date(Date.now() + 864e5)), time: '18:00', place: 'Lake loop, by the boat house', kind: 'walk', notes: 'Bring a rain jacket — we go whatever the weather', dur: 60, going: 3, mine: true },
    { id: 'ev2', title: 'Saturday market and cooking', date: ymd(new Date(Date.now() + 3 * 864e5)), time: '10:30', place: '', kind: 'cooking', notes: '', dur: 120, going: 0, mine: false },
  ],
});

/** Answer the calls the supporter screens make. */
async function mockService(context) {
  await context.route(`${SUPA}/auth/v1/**`, (route) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ email: 'sam@example.com', user_metadata: { role: 'supporter', name: 'Sam' } }) }));
  await context.route(`${SUPA}/rest/v1/rpc/*`, (route) => {
    const fn = route.request().url().split('/').pop();
    const answers = {
      hl_following: [person()],
      hl_calendar: { name: 'Alexandra', events: person().events.map(({ mine, ...e }) => e) }, // the invitation behind the link
      hl_supporter_settings: { default: ['streak', 'habits', 'move', 'rings'], supporters: [{ id: 3, name: 'Sam', access: ['streak', 'habits', 'move', 'rings'], own: false, at: now() }, { id: 4, name: 'Maria-Christina', access: ['streak', 'habits'], own: true, at: now() }] },
      hl_signups: [],
      // Cheers in the person's inbox: one reacted to, one not yet, one from before accounts (no reactions offered)
      hl_cheers: [
        { id: 12, name: 'Maria-Christina', message: 'Saw you kept your streak through the whole rainy week — so proud of you, keep going!', at: now(), reaction: 'heart', reach: true },
        { id: 9, name: 'Sam', message: 'You’ve got this 💪', at: new Date(Date.now() - 2 * 864e5).toISOString(), reaction: null, reach: true },
        { id: 3, name: 'Jo', message: 'One step at a time.', at: new Date(Date.now() - 9 * 864e5).toISOString(), reaction: null, reach: false },
      ],
    };
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(answers[fn] ?? null) });
  });
}

/** The person's side: this page's saved state gets a share link, so #/supporters lists who follows. */
async function givePersonALink(page) {
  await page.evaluate((id) => {
    const s = JSON.parse(localStorage.getItem('habitlab.v1'));
    s.share = { id, key: 'a'.repeat(48), name: 'Alex' };
    localStorage.setItem('habitlab.v1', JSON.stringify(s));
  }, ID);
}

/** A supporter's side: no plan on this page any more, logged in with a supporter's account. */
async function becomeSupporter(page) {
  await page.evaluate(() => {
    localStorage.clear();
    localStorage.setItem('habitlab.account', JSON.stringify({ access_token: 'tok', refresh_token: 'ref', expires_at: Math.floor(Date.now() / 1000) + 3600, email: 'sam@example.com', role: 'supporter', name: 'Sam' }));
  });
}

module.exports = { mockService, givePersonALink, becomeSupporter, PERSON_ID: ID };
