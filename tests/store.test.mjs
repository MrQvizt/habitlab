// Store tests: plan rebuild rules, calc-weight recalculation, export/import round trip.
import test from 'node:test';
import assert from 'node:assert/strict';
import { emptyState, ensurePlan, targets, calcWeight, exportJson, importJson, weekKey, migrate, habitsOnly, weighing, habitTracking, visibleHabits, habitHidden, game } from '../js/store.js';
import { addDays } from '../js/engine/util.js';

function baseState() {
  const s = emptyState();
  s.profile = { sex: 'female', age: 40, heightCm: 165, weightKg: 100, activity: 'sedentary', pace: 'steady', phase: 'lose', startDate: '2026-11-16', startWeightKg: 100, units: 'metric', medical: [], equipment: [], limitations: [], daysAvailable: [0, 2, 4] };
  s.weights = [{ date: '2026-11-16', kg: 100 }];
  return s;
}

test('plan is stable until targets or preferences change', () => {
  const date = '2026-11-19'; // Thursday
  let s = baseState();
  const a = ensurePlan(s, date);
  s = a.state;
  const b = ensurePlan(s, date);
  assert.equal(b.state, s, 'no rebuild without changes');
});

test('preference change keeps past days and rebuilds today onward', () => {
  const date = '2026-11-19';
  let s = ensurePlan(baseState(), date).state;
  const wk = weekKey(date);
  const before = structuredClone(s.plans[wk].days);
  s = { ...s, prefs: { ...s.prefs, diet: 'vegan' } };
  s = ensurePlan(s, date).state;
  const after = s.plans[wk].days;
  for (let d = 0; d < 3; d++) assert.deepEqual(after[d], before[d], `past day ${d} kept`);
  assert.notDeepEqual(after[4], before[4]);
});

test('targets recalculate only after a 2 kg trend change', () => {
  const s = baseState();
  s.calcWeightKg = 100;
  for (let i = 1; i <= 20; i++) s.weights.push({ date: addDays('2026-11-16', i), kg: 99.5 });
  assert.equal(calcWeight(s), 100);
  for (let i = 21; i <= 60; i++) s.weights.push({ date: addDays('2026-11-16', i), kg: 96 });
  assert.ok(calcWeight(s) < 98);
  assert.ok(targets(s).kcal < targets({ ...s, weights: [{ date: '2026-11-16', kg: 100 }] }).kcal);
});

test('habits-only mode removes the deficit', () => {
  const s = baseState();
  const normal = targets(s);
  s.profile.habitsOnly = true;
  const t = targets(s);
  assert.ok(t.kcal > normal.kcal);
  assert.ok(t.maintenance);
});

test('what you track: habits, weight and calories are three separate switches', () => {
  const today = '2026-11-20';
  const withHabits = (s) => {
    s.habits.active = [{ id: 'weigh_daily', cue: 'After the bathroom', started: '2026-11-16' }, { id: 'log_meals', cue: 'After dinner', started: '2026-11-16' }, { id: 'water_meals', cue: 'With meals', started: '2026-11-16' }];
    s.weights.push({ date: today, kg: 99 });
    return s;
  };
  const ids = (s) => visibleHabits(s).map((a) => a.id);
  const questIds = (s) => game(s, today).quests.map((q) => q.id);
  const set = (habits, weight, calories) => {
    const s = withHabits(baseState());
    Object.assign(s.profile, { habitTracking: habits, weighing: weight, habitsOnly: !calories });
    return s;
  };

  // Everything on
  let s = set(true, true, true);
  assert.deepEqual([habitTracking(s), weighing(s), habitsOnly(s)], [true, true, false]);
  assert.deepEqual(ids(s), ['weigh_daily', 'log_meals', 'water_meals']);
  assert.deepEqual(questIds(s), ['meals', 'habits', 'move', 'weigh']);

  // Weight check without counting calories: the scale is there, the calorie numbers are not
  s = set(true, true, false);
  assert.deepEqual([weighing(s), habitsOnly(s)], [true, true]);
  assert.ok(targets(s).maintenance, 'portions stay at maintenance level');
  assert.deepEqual(ids(s), ['weigh_daily', 'water_meals'], 'the weigh-daily habit stays; logging calories is paused');
  assert.ok(game(s, today).quests.some((q) => q.id === 'weigh' && q.done), 'the weigh-in quest is there, and done');
  assert.deepEqual(migrate(structuredClone(s)).profile.weighing, true, 'the choice survives a save');

  // Counting calories without the weight check
  s = set(true, false, true);
  assert.deepEqual([weighing(s), habitsOnly(s)], [false, false]);
  assert.ok(!targets(s).maintenance, 'the calorie plan is still there');
  assert.deepEqual(ids(s), ['log_meals', 'water_meals']);
  assert.ok(!questIds(s).includes('weigh'), 'no weigh-in quest');

  // Neither number: what "habits-only mode" was
  s = set(true, false, false);
  assert.deepEqual(ids(s), ['water_meals']);
  assert.ok(habitHidden(s, 'weigh_daily') && habitHidden(s, 'log_meals') && !habitHidden(s, 'water_meals'));

  // Habit tracking off: no habits to show, no habits quest; the numbers are untouched
  s = set(false, true, true);
  assert.equal(habitTracking(s), false);
  assert.deepEqual(ids(s), []);
  assert.ok(habitHidden(s, 'water_meals'));
  assert.deepEqual(questIds(s), ['meals', 'move', 'weigh']);
  assert.equal(s.habits.active.length, 3, 'the habits themselves are kept');
  assert.equal(migrate(structuredClone(s)).profile.habitTracking, false);

  // Saves from before the switches: habit tracking on, and weighing shown exactly when calories were
  s = withHabits(baseState());
  assert.deepEqual([habitTracking(s), weighing(s), habitsOnly(s)], [true, true, false]);
  let old = migrate(structuredClone(s)).profile;
  assert.deepEqual([old.habitTracking, old.weighing, old.habitsOnly], [true, true, false]);
  s.profile.habitsOnly = true; // the old "habits-only mode"
  assert.equal(weighing(s), false);
  old = migrate(structuredClone(s)).profile;
  assert.deepEqual([old.habitTracking, old.weighing, old.habitsOnly], [true, false, true]);

  // A safety block switches weight and calories off, whatever was chosen; habit tracking stays yours
  s = set(true, true, true);
  s.profile.medical = ['eating_disorder'];
  assert.deepEqual([habitTracking(s), weighing(s), habitsOnly(s)], [true, false, true]);
  assert.deepEqual(ids(s), ['water_meals']);
});

test('export/import round-trip and rejects foreign files', () => {
  const s = migrate(ensurePlan(baseState(), '2026-11-19').state); // normalised once
  const back = importJson(exportJson(s));
  assert.deepEqual(back.profile, s.profile);
  assert.deepEqual(back.plans, s.plans);
  assert.throws(() => importJson('{"hello":1}'));
});

test('import sanitises hostile or malformed backups', () => {
  const s = baseState();
  s.profile.age = '"><img src=x onerror=alert(1)>';
  s.profile.daysAvailable = ['0', 3, '<x>'];
  s.weights = [{ date: '', kg: 80 }, { date: '2026-11-01', kg: '<b>' }, { date: '2026-11-02', kg: 99 }];
  s.workouts.progress = { squat: { stepId: 'bw_squat', sets: '<img>', reps: 8 }, bogus: {} };
  s.habits.active = [{ id: 'weigh_daily', cue: 'x'.repeat(500) }, { id: 'nope' }];
  const out = importJson(JSON.stringify({ state: s }));
  assert.equal(out.profile.age, 40);
  assert.deepEqual(out.profile.daysAvailable, [0, 3]);
  assert.deepEqual(out.weights, [{ date: '2026-11-02', kg: 99 }]);
  assert.equal(out.workouts.progress.squat.sets, 2);
  assert.ok(!('bogus' in out.workouts.progress));
  assert.equal(out.habits.active.length, 1);
  assert.equal(out.habits.active[0].cue.length, 160);
});

test('rebuilding the plan keeps today’s logged and hand-picked meals', () => {
  const date = '2026-11-19';
  let s = ensurePlan(baseState(), date).state;
  const wk = weekKey(date);
  const today = s.plans[wk].days[3];
  const breakfast = today.find((m) => m.slot === 'breakfast').recipeId;
  const lunch = today.find((m) => m.slot === 'lunch');
  lunch.chosen = true;
  s.mealLog = { [date]: { breakfast: { status: 'ate' } } };
  s = { ...s, prefs: { ...s.prefs, variety: 'high', seed: 7 } };
  s = ensurePlan(s, date).state;
  const after = s.plans[wk].days[3];
  assert.equal(after.find((m) => m.slot === 'breakfast').recipeId, breakfast);
  assert.equal(after.find((m) => m.slot === 'lunch').recipeId, lunch.recipeId);
});

test('import rejects empty, invalid, oversized and wrong-shaped files with friendly errors', async () => {
  const { importJson, MAX_IMPORT_BYTES, exportJson, emptyState } = await import('../js/store.js');
  assert.throws(() => importJson(''), /empty/);
  assert.throws(() => importJson('not json {'), /valid JSON/);
  assert.throws(() => importJson('[1,2,3]'), /doesn’t look like/);
  assert.throws(() => importJson('null'), /doesn’t look like/);
  assert.throws(() => importJson('{"hello":1}'), /doesn’t look like/);
  assert.throws(() => importJson(' '.repeat(MAX_IMPORT_BYTES + 1) + '{}'), /too large/);
  // Prototype keys in a backup don't pollute objects
  const s = importJson(JSON.stringify({ state: { ...emptyState(), profile: null } }).replace('"profile"', '"__proto__":{"polluted":1},"profile"'));
  assert.equal(({}).polluted, undefined);
  assert.equal(s.profile, null);
  // A real export round-trips
  const back = importJson(exportJson(emptyState()));
  assert.equal(back.version, emptyState().version);
});

test('how often you weigh in: saved safely, and the daily-weigh habit pauses when it isn’t every day', async () => {
  const { weighDue } = await import('../js/store.js');
  const sunday = '2026-12-06'; // the first Sunday of the month
  const nextSunday = '2026-12-13';
  const wednesday = '2026-12-02';
  const mk = (profile = {}, reminders = {}) => {
    const s = baseState();
    s.habits.active = [{ id: 'weigh_daily', cue: 'After the bathroom', started: '2026-11-16' }, { id: 'water_meals', cue: 'With meals', started: '2026-11-16' }];
    Object.assign(s.profile, profile);
    Object.assign(s.reminders, reminders);
    return s;
  };
  // A save from before the option: every day, as it always was
  let s = migrate(structuredClone(mk()));
  assert.equal(s.profile.weighFreq, 'daily');
  assert.ok(weighDue(s, wednesday) && weighDue(s, sunday));
  assert.deepEqual(visibleHabits(s).map((a) => a.id), ['weigh_daily', 'water_meals']);

  // Weekly: on the check-in day
  s = migrate(structuredClone(mk({ weighFreq: 'weekly' })));
  assert.equal(s.profile.weighFreq, 'weekly', 'the choice survives a save');
  assert.ok(!weighDue(s, wednesday) && weighDue(s, sunday) && weighDue(s, nextSunday));
  assert.deepEqual(visibleHabits(s).map((a) => a.id), ['water_meals'], '“weigh yourself each morning” is paused');
  assert.ok(habitHidden(s, 'weigh_daily') && !habitHidden(s, 'water_meals'));
  assert.equal(s.habits.active.length, 2, 'the habit itself is kept for when you go back to daily');
  assert.deepEqual(game(s, wednesday).quests.map((q) => q.id), ['meals', 'habits', 'move']);
  assert.deepEqual(game(s, sunday).quests.map((q) => q.id), ['meals', 'habits', 'move', 'weigh']);
  // The check-in day moved to Friday: the weigh-in moves with it
  s = mk({ weighFreq: 'weekly' }, { checkinDay: 4 });
  assert.ok(weighDue(s, '2026-12-04') && !weighDue(s, sunday));

  // Monthly: the first check-in day of the month only
  s = migrate(structuredClone(mk({ weighFreq: 'monthly' })));
  assert.equal(s.profile.weighFreq, 'monthly');
  assert.ok(weighDue(s, sunday) && !weighDue(s, nextSunday) && !weighDue(s, wednesday));
  assert.ok(habitHidden(s, 'weigh_daily'));
  assert.deepEqual(game(s, nextSunday).quests.map((q) => q.id), ['meals', 'habits', 'move']);

  // The one build with "check-in day" and "days I choose": weekly, or daily when most days were chosen
  s = migrate(structuredClone(mk({ weighFreq: 'checkin' })));
  assert.equal(s.profile.weighFreq, 'weekly');
  s = migrate(structuredClone(mk({ weighFreq: 'days', weighDays: [1, 5] })));
  assert.equal(s.profile.weighFreq, 'weekly');
  assert.equal('weighDays' in s.profile, false);
  s = migrate(structuredClone(mk({ weighFreq: 'days', weighDays: [0, 1, 2, 3, 4] })));
  assert.equal(s.profile.weighFreq, 'daily');
  // Rubbish in a backup falls back to every day
  s = migrate(structuredClone(mk({ weighFreq: 'never', weighDays: 'all' })));
  assert.equal(s.profile.weighFreq, 'daily');

  // Weight check off (or a safety block): no weigh-in is due on any day, whatever the frequency
  s = mk({ weighFreq: 'weekly', weighing: false });
  assert.ok(!weighDue(s, sunday));
  s = mk({ weighFreq: 'monthly', medical: ['eating_disorder'] });
  assert.ok(!weighDue(s, sunday));
});

test('a habit’s time of day is saved: a time, or any time; anything else is dropped', () => {
  const s = baseState();
  s.habits.active = [
    { id: 'walk_after_meal', cue: 'After I finish lunch', started: '2026-11-16', time: '06:40' },
    { id: 'water_meals', cue: 'With meals', started: '2026-11-16', time: 'any' },
    { id: 'kitchen_closed', cue: 'After I finish washing up', started: '2026-11-16', time: '25:99' },
  ];
  const out = migrate(structuredClone(s)).habits.active;
  assert.deepEqual(out.map((a) => a.time), ['06:40', 'any', undefined]);
  assert.equal('time' in out[2], false);
});
