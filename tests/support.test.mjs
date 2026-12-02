// Supporters: the summary a person's phone publishes (only what was asked for, never the weight
// itself), how untrusted summaries are cleaned on arrival, links, and what the store keeps.
import test from 'node:test';
import assert from 'node:assert/strict';
import { SECTION_IDS, REACTIONS, reactionById, cleanReaction, progressSummary, cleanProgress, cleanPeople, cleanAccess, linkId, headline } from '../js/engine/support.js';
import { emptyState, migrate, game, weighing, visibleHabits, trendWeight, ensureProgress, schedule } from '../js/store.js';
import { addDays } from '../js/engine/util.js';
import { HABITS } from '../js/data/habits.js';

const TODAY = '2026-11-19'; // a Thursday

function person() {
  const s = emptyState();
  s.profile = { sex: 'female', age: 40, heightCm: 165, weightKg: 100, activity: 'sedentary', pace: 'steady', phase: 'lose', startDate: '2026-11-02', startWeightKg: 100, units: 'metric', medical: [], equipment: [], limitations: [], daysAvailable: [0, 2, 4] };
  s.weights = [{ date: '2026-11-02', kg: 100 }, { date: '2026-11-10', kg: 98.6 }, { date: '2026-11-18', kg: 97.4 }];
  const walk = HABITS.find((h) => h.id === 'walk_after_meal');
  s.habits.active = [{ id: walk.id, cue: walk.cue, started: '2026-11-02', automaticity: null }];
  // Done (in full) on three of the last seven days, a smaller version once.
  s.habits.log = { [addDays(TODAY, -6)]: { [walk.id]: true }, [addDays(TODAY, -3)]: { [walk.id]: 1 }, [addDays(TODAY, -1)]: { [walk.id]: true }, [TODAY]: { [walk.id]: true } };
  s.workouts.log = { [addDays(TODAY, -2)]: [{ kind: 'cardio', mode: 'walk', minutes: 30, intensity: 'moderate' }, { kind: 'strength', variant: 'A', minutes: 25 }], [addDays(TODAY, -10)]: [{ kind: 'cardio', mode: 'walk', minutes: 90, intensity: 'moderate' }] };
  return ensureProgress(migrate(s));
}

/** What the app passes in (js/share.js summaryFor). */
function derived(s, date = TODAY) {
  const plan = schedule(s, date);
  return { today: date, game: game(s, date), habits: visibleHabits(s), weighing: weighing(s), trendKg: trendWeight(s), cardioMin: plan.cardioMin, strengthPlanned: plan.schedule.reduce((n, d) => n + d.items.filter((i) => i.kind === 'strength').length, 0) };
}

test('the summary holds only the parts asked for', () => {
  const s = person();
  assert.deepEqual(progressSummary(s, [], derived(s)), {});
  assert.deepEqual(Object.keys(progressSummary(s, ['streak'], derived(s))), ['streak']);
  assert.deepEqual(Object.keys(progressSummary(s, ['move', 'habits'], derived(s))).sort(), ['habits', 'move']);
  assert.deepEqual(Object.keys(progressSummary(s, [...SECTION_IDS, 'diary', 'meals'], derived(s))).sort(), ['habits', 'move', 'rings', 'streak', 'weight']);
});

test('streak, habits and movement say what happened', () => {
  const s = person();
  const p = progressSummary(s, SECTION_IDS, derived(s));
  assert.equal(p.streak.since, '2026-11-02');
  assert.ok(p.streak.level >= 1 && p.streak.days >= 1 && typeof p.streak.title === 'string');
  assert.equal(p.habits.day, TODAY);
  assert.equal(p.habits.list.length, 1);
  assert.equal(p.habits.list[0].title, HABITS.find((h) => h.id === 'walk_after_meal').title);
  assert.deepEqual(p.habits.list[0].week, [2, 0, 0, 1, 0, 2, 2], 'the last seven days, oldest first: whole habit, a smaller version, or not done');
  assert.equal(p.move.minutes, 30, 'this week only (the long walk the week before is not counted)');
  assert.equal(p.move.strength, 1);
  assert.equal(p.move.sessions, 2);
  assert.ok(p.move.goal >= 30);
});

test('weight is a change since the start — never the weight, and not at all without "Weight check"', () => {
  const s = person();
  const p = progressSummary(s, ['weight'], derived(s));
  assert.deepEqual(Object.keys(p.weight).sort(), ['change', 'units']);
  assert.ok(p.weight.change < 0 && p.weight.change > -5, `a loss of a few kg since the start: ${p.weight.change}`);
  const text = JSON.stringify(progressSummary(s, SECTION_IDS, derived(s)));
  for (const kg of ['100', '98.6', '97.4']) assert.ok(!text.includes(`:${kg}`), `the summary must not carry a weigh-in (${kg})`);
  assert.ok(!/kcal|heightCm|age|sex|medical|diary/.test(text), 'nor anything about food, body or health');
  // Weight check switched off (or a safety block): no weight, whatever a supporter was given.
  const off = { ...s, profile: { ...s.profile, weighing: false } };
  assert.equal(progressSummary(off, SECTION_IDS, derived(off)).weight, undefined);
  const young = { ...s, profile: { ...s.profile, age: 16 } }; // safety screening blocks weight for under-18s
  assert.equal(weighing(young), false);
  assert.equal(progressSummary(young, SECTION_IDS, derived(young)).weight, undefined);
});

test('a habit you keep to yourself is left out; the others stay', () => {
  const s = person();
  const water = HABITS.find((h) => h.id === 'water_meals');
  s.habits.active.push({ id: water.id, cue: water.cue, started: '2026-11-02', automaticity: null, share: false });
  s.habits.log[TODAY] = { ...s.habits.log[TODAY], [water.id]: true };
  const kept = migrate(structuredClone(s));
  assert.equal(kept.habits.active.find((a) => a.id === water.id).share, false, 'the store keeps the choice');
  assert.equal('share' in kept.habits.active[0], false, 'and adds nothing to a habit that is shared');
  const p = progressSummary(kept, ['habits'], derived(kept));
  assert.deepEqual(p.habits.list.map((h) => h.title), [HABITS.find((h) => h.id === 'walk_after_meal').title]);
  assert.ok(!JSON.stringify(p).includes(water.title), 'nothing about the private habit leaves the phone');
  // Every habit private: no habits part at all.
  const none = { ...kept, habits: { ...kept.habits, active: kept.habits.active.map((a) => ({ ...a, share: false })) } };
  assert.equal(progressSummary(none, ['habits'], derived(none)).habits, undefined);
});

test('health rings are seven percentages — without the boost that comes from weight lost', async () => {
  const { weekBody } = await import('../js/engine/body.js');
  const { weekStart } = await import('../js/engine/util.js');
  const s = person();
  // A lot lost and plenty of movement this week, so the person's own kidneys ring gets its 5%-lost boost.
  s.weights = [{ date: '2026-11-02', kg: 100 }];
  for (let i = 14; i >= 0; i--) s.weights.push({ date: addDays(TODAY, -i), kg: 85 }); // a steady 85: the trend is well past 5% lost
  for (let i = 0; i < 3; i++) s.workouts.log[addDays(TODAY, -i)] = [{ kind: 'cardio', mode: 'walk', minutes: 30, intensity: 'moderate' }];
  const p = progressSummary(s, ['rings'], derived(s));
  assert.deepEqual(Object.keys(p), ['rings']);
  assert.equal(p.rings.week, weekStart(TODAY));
  assert.deepEqual(p.rings.list.map((r) => r.id), ['heart', 'muscle', 'brain', 'knees', 'gut', 'sugar', 'kidneys']);
  for (const r of p.rings.list) assert.ok(Number.isInteger(r.pct) && r.pct >= 0 && r.pct <= 100 && Object.keys(r).length === 2, JSON.stringify(r));
  const own = weekBody(s, weekStart(TODAY), { asOf: TODAY, weighing: true }).organs.find((o) => o.id === 'kidneys').pct;
  const shown = p.rings.list.find((r) => r.id === 'kidneys').pct / 100;
  assert.ok(own - shown > 0.2, `the person's own ring counts weight lost (${own.toFixed(2)}), the one supporters see doesn't (${shown.toFixed(2)})`);
  assert.ok(!/kg|lost|fibre|min/.test(JSON.stringify(p)), 'no amounts, only how full each ring is');
});

test('sample data and habits that are switched off are not shown', () => {
  const s = person();
  const demo = { ...s, profile: { ...s.profile, demo: true } };
  assert.deepEqual(progressSummary(demo, SECTION_IDS, derived(demo)), {});
  const noHabits = { ...s, profile: { ...s.profile, habitTracking: false } };
  assert.equal(progressSummary(noHabits, SECTION_IDS, derived(noHabits)).habits, undefined);
  assert.deepEqual(progressSummary(emptyState(), SECTION_IDS, { today: TODAY }), {}, 'nobody yet: nothing');
});

test('a summary from the service is cleaned: known parts, expected types, bounded sizes', () => {
  const dirty = {
    streak: { days: '12', level: 1e9, title: '<b>'.repeat(40), since: 'yesterday', extra: 'x' },
    habits: { day: '2026-11-19', list: [{ title: 'A'.repeat(200), week: [2, 9, -1, 'x', 1], streak: -4 }, { title: '' }, 'nope', { title: 'b' }, { title: 'c' }, { title: 'd' }] },
    move: { minutes: 1e9, goal: 'lots', sessions: 3.6, strength: null },
    weight: { change: -9999, units: 'stone', kg: 97.4 },
    rings: { week: 'soon', list: [{ id: 'heart', pct: 250, minutes: 95 }, { id: 'heart', pct: 10 }, { id: 'liver', pct: 50 }, { id: 'gut', pct: '72' }, 'x'] },
    diary: { text: 'private' },
    meals: [1, 2, 3],
  };
  const p = cleanProgress(dirty);
  assert.deepEqual(Object.keys(p).sort(), ['habits', 'move', 'rings', 'streak', 'weight']);
  assert.deepEqual(p.rings, { week: '', list: [{ id: 'heart', pct: 100 }, { id: 'gut', pct: 72 }] }, 'known rings once each, as a percentage, nothing else');
  assert.deepEqual(p.streak, { days: 12, level: 999, title: '<b>'.repeat(40).slice(0, 30), since: '' });
  assert.equal(p.habits.list.length, 3, 'at most three habits, none without a title');
  assert.equal(p.habits.list[0].title.length, 80);
  assert.deepEqual(p.habits.list[0].week, [2, 2, 0, 0, 1, 0, 0]);
  assert.equal(p.habits.list[0].streak, 0);
  assert.deepEqual(p.move, { minutes: 20000, goal: 0, sessions: 4, strength: 0, strengthGoal: 0 });
  assert.deepEqual(p.weight, { change: -300, units: 'metric' });
  for (const junk of [null, 'x', 7, [], { streak: 'no', habits: { list: 'no' }, move: [], rings: { list: [{ id: 'nope' }] }, weight: { change: 'heavy' } }]) assert.deepEqual(cleanProgress(junk), {});
});

test('the people you support are cleaned the same way', () => {
  const id = '11111111-1111-4111-8111-111111111111';
  const people = cleanPeople([
    { id, name: '  Alex  ', me: 'Sam', since: '2026-11-01T10:00:00Z', access: ['streak', 'diary', 'weight'], progress: { streak: { days: 3, level: 2 }, secret: { a: 1 } }, progress_at: '2026-11-19T08:00:00Z',
      events: [{ id: 'ev1', title: 'Walk', date: '2026-11-20', time: '18:00', place: 'Lake', kind: 'walk', notes: '', dur: 60, going: 2, mine: true }, { id: 'bad id!', title: 'x', date: '2026-11-20' }, { id: 'ev2', title: 'No date' }, { id: 'ev3', title: 'Odd', date: '2026-11-21', time: '25:99', kind: 'hacking', going: -3, mine: 'yes' }] },
    { id: 'not-a-link', name: 'Nobody' },
    null,
  ]);
  assert.equal(people.length, 1);
  const p = people[0];
  assert.equal(p.name, 'Alex');
  assert.deepEqual(p.access, ['streak', 'weight']);
  assert.deepEqual(Object.keys(p.progress), ['streak']);
  assert.equal(p.progressAt, '2026-11-19T08:00:00Z');
  assert.deepEqual(p.events.map((e) => e.id), ['ev1', 'ev3']);
  assert.deepEqual(p.events[1], { id: 'ev3', title: 'Odd', date: '2026-11-21', time: '', place: '', kind: 'other', notes: '', going: 0, mine: false });
  assert.deepEqual(cleanPeople(cleanPeople([{ id, name: 'Alex', progress_at: '2026-11-19T08:00:00Z' }])), cleanPeople([{ id, name: 'Alex', progress_at: '2026-11-19T08:00:00Z' }]), 'the copy kept on the phone reads back the same');
  assert.deepEqual(cleanPeople('nope'), []);
  assert.equal(headline(p), '3-day streak · 2 activities to join');
  assert.equal(headline({ progress: {}, events: [] }), '');
});

test('a reaction is one of a short list — a sign, never words', () => {
  assert.deepEqual(REACTIONS.map((r) => r.id), ['up', 'heart', 'rocket', 'star', 'strong', 'thanks'], 'the same list, in the same order, as hl.reactions() in supabase/supporters.sql');
  assert.ok(REACTIONS.every((r) => r.emoji && r.label), 'each has a picture and a name for screen readers');
  assert.equal(new Set(REACTIONS.map((r) => r.emoji)).size, REACTIONS.length);
  assert.equal(reactionById('heart').emoji, '❤️');
  assert.equal(reactionById('poo'), null);
  assert.equal(cleanReaction('rocket'), 'rocket');
  for (const odd of ['', null, undefined, 'Nice one!', '<b>heart</b>', 'HEART', 7, {}]) assert.equal(cleanReaction(odd), '', `not a reaction: ${JSON.stringify(odd)}`);
});

test('the cheers you sent come back cleaned, each with its reaction', () => {
  const id = '0a1b2c3d-1111-4111-8111-abcdefabcdef';
  const [p] = cleanPeople([{ id, name: 'Alex', cheers: [
    { id: 9, message: '  So proud of you!  ', at: '2026-12-01T19:07:00+00:00', reaction: 'heart', reacted_at: '2026-12-01T19:30:00+00:00' },
    { id: 8, message: 'x'.repeat(500), at: '2026-12-01T18:00:00Z', reaction: '<img src=x onerror=alert(1)>', reacted_at: '2026-12-01T18:30:00Z' },
    { id: 7, message: 'No reaction yet', at: '2026-11-30T18:00:00Z', reaction: null, reacted_at: null },
    { id: 'six', message: 'bad id', at: '2026-11-30T18:00:00Z' }, { id: 5, message: '   ', at: '2026-11-30T18:00:00Z' }, { id: 4, message: 'no time', at: 'whenever' }, null, 'cheer',
  ] }]);
  assert.deepEqual(p.cheers.map((c) => c.id), [9, 8, 7], 'only cheers with an id, words and a time');
  assert.deepEqual(p.cheers[0], { id: 9, message: 'So proud of you!', at: '2026-12-01T19:07:00+00:00', reaction: 'heart', reactedAt: '2026-12-01T19:30:00+00:00' });
  assert.equal(p.cheers[1].message.length, 200);
  assert.deepEqual([p.cheers[1].reaction, p.cheers[1].reactedAt], ['', ''], 'anything that is not on the list is no reaction');
  assert.deepEqual([p.cheers[2].reaction, p.cheers[2].reactedAt], ['', '']);
  assert.deepEqual(cleanPeople([p])[0].cheers, p.cheers, 'the copy kept on the phone reads back the same');
  assert.equal(cleanPeople([{ id, name: 'Alex', cheers: Array.from({ length: 40 }, (_, i) => ({ id: i + 1, message: 'Go!', at: '2026-12-01T18:00:00Z' })) }])[0].cheers.length, 10, 'at most the last ten');
  assert.deepEqual(cleanPeople([{ id, name: 'Alex' }])[0].cheers, [], 'a service from before reactions sends none');
});

test('the guide for supporters is complete: every part has words, messages fit in a cheer, sources are linked', async () => {
  const { GUIDE, GUIDE_TITLE, GUIDE_LEAD, SOURCES, SOURCES_NOTE, SENDABLE } = await import('../js/data/supportguide.js');
  assert.equal(GUIDE_TITLE, 'How to support');
  assert.ok(GUIDE_LEAD.length === 2 && GUIDE_LEAD.every((p) => p.length > 60));
  assert.deepEqual(GUIDE.map((s) => s.id), ['ask', 'attitude', 'say', 'dont-say', 'messages', 'mindset', 'do', 'dont', 'stalls', 'you', 'help']);
  for (const s of GUIDE) {
    assert.ok(s.title && s.short && s.short.length <= 16 && s.blocks.length, `${s.id} has a title, a short name and something to read`);
    for (const b of s.blocks) {
      const kinds = ['p', 'quote', 'list', 'say', 'swaps', 'send'].filter((k) => b[k] != null);
      assert.equal(kinds.length, 1, `${s.id}: a block is one thing (${Object.keys(b)})`);
      if (b.p) assert.ok(b.p.length > 20);
      if (b.list) assert.ok(b.list.length && b.list.every(([, t]) => t && t.length > 15), `${s.id}: every point has words`);
      if (b.say != null || b.send) assert.ok(b.lines.length && b.lines.every((l) => l.length > 5 && !/^[“"]/.test(l)), `${s.id}: things to say, without their own quotation marks (the page adds them)`);
      if (b.swaps) assert.ok(b.swaps.length === 9 && b.swaps.every((r) => r.length === 3 && r.every((x) => x.length > 10) && /^“/.test(r[0])), 'nine things not to say: what, why, and what instead');
    }
  }
  // What to say and what not to say are both there, with the two the owner asked for by name
  const said = GUIDE.find((s) => s.id === 'say').blocks.flatMap((b) => b.lines);
  assert.ok(said.some((l) => /You are stronger than you think/.test(l)) && said.some((l) => /You did something for yourself today/.test(l)));
  assert.equal(SENDABLE.length, 7);
  assert.ok(SENDABLE.every((m) => m.length <= 200), 'every message fits in a cheer');
  assert.ok(!SENDABLE.some((m) => /kg|kilo|lost|weigh/i.test(m)), 'no message to send is about the number');
  // Sources: a claim, what was found, and links that open
  assert.ok(SOURCES_NOTE.length > 40 && SOURCES.length >= 8);
  for (const [claim, found, links] of SOURCES) {
    assert.ok(claim.endsWith('.') && typeof found === 'string' && links.length, claim);
    for (const [label, url] of links) assert.ok(label && /^https:\/\/[a-z0-9.-]+\//.test(url), `${claim} → ${url}`);
  }
  const urls = SOURCES.flatMap((s) => s[2].map((l) => l[1]));
  assert.equal(new Set(urls).size, urls.length, 'no source is listed twice');
});

test('a pasted link gives the calendar id', () => {
  const id = '0a1b2c3d-1111-4111-8111-abcdefabcdef';
  assert.equal(linkId(`https://habitlab-eight.vercel.app/#/join/${id}`), id);
  assert.equal(linkId(`  Here it is: https://habitlab-eight.vercel.app/#/join/${id.toUpperCase()} — see you!`), id);
  assert.equal(linkId(id), id);
  assert.equal(linkId('https://habitlab-eight.vercel.app/'), '');
  assert.equal(linkId(''), '');
  assert.equal(linkId(null), '');
  assert.deepEqual(cleanAccess(['weight', 'streak', 'x', 'streak', 'rings']), ['streak', 'rings', 'weight']);
  assert.deepEqual(cleanAccess('streak'), []);
});

test('the store keeps a supporter’s name and what you have seen, and nothing odd', () => {
  const s = migrate({ ...emptyState(), supporter: { name: `  ${'S'.repeat(60)}  `, role: 'admin' }, share: { id: '11111111-1111-4111-8111-111111111111', key: 'a'.repeat(48), name: 'Alex', supSeen: 12, extra: true } });
  assert.deepEqual(s.supporter, { name: 'S'.repeat(40) });
  assert.equal(s.share.supSeen, 12);
  assert.equal(s.share.extra, undefined);
  assert.equal(migrate({ ...emptyState(), supporter: 'yes' }).supporter, undefined);
  assert.equal(migrate({ ...emptyState(), supporter: ['Sam'] }).supporter, undefined);
  assert.equal(migrate(emptyState()).supporter, undefined, 'most people are not supporters');
});
