// Engine unit tests: node --test tests/
import test from 'node:test';
import assert from 'node:assert/strict';
import { mifflinStJeor, dailyTargets, proteinReferenceWeight, weightAtBmi, projectWeeks, milestones } from '../js/engine/calc.js';
import { trendSeries, weeklyRate, observedTdee, blendTdee } from '../js/engine/trend.js';
import { planWeek, dayTotals, allowed, recipeNutrition, shoppingList, swapMeal, byId } from '../js/engine/meals.js';
import { RECIPES } from '../js/data/recipes.js';
import { FOODS } from '../js/data/foods.js';
import { initialProgress, progressChain, weekSchedule, cardioTarget, availableSteps } from '../js/engine/workouts.js';
import { streak, isEstablished } from '../js/engine/habits.js';
import { screen } from '../js/engine/safety.js';
import { weeklyReview, applyRecs } from '../js/engine/adjust.js';
import { addDays } from '../js/engine/util.js';

const woman = { sex: 'female', age: 42, heightCm: 165, weightKg: 105, activity: 'sedentary', pace: 'steady', phase: 'lose' };
const man = { sex: 'male', age: 50, heightCm: 180, weightKg: 130, activity: 'light', pace: 'brisk', phase: 'lose' };

test('Mifflin–St Jeor matches the published formula', () => {
  assert.equal(mifflinStJeor({ sex: 'female', weightKg: 105, heightCm: 165, age: 42 }), 1050 + 1031.25 - 210 - 161);
  assert.equal(mifflinStJeor({ sex: 'male', weightKg: 100, heightCm: 180, age: 40 }), 1000 + 1125 - 200 + 5);
});

test('targets: 500 kcal default deficit, floors enforced, protein capped at BMI-30 weight', () => {
  const t = dailyTargets(woman);
  assert.ok(Math.abs(t.tdee - t.kcal - 500) <= 10, `deficit ${t.tdee - t.kcal}`);
  const ref = proteinReferenceWeight(105, 165);
  assert.ok(Math.abs(ref - weightAtBmi(30, 165)) < 0.01);
  assert.ok(t.proteinG >= ref * 1.2 - 5 && t.proteinG <= ref * 1.6 + 5);
  assert.ok(t.fiberG >= 25);
  const tiny = dailyTargets({ ...woman, weightKg: 60, heightCm: 150, age: 70 }, { kcalAdjust: -500 });
  assert.equal(tiny.kcal, 1200);
  assert.ok(tiny.hitFloor);
  assert.ok(dailyTargets({ ...man, weightKg: 70 }, { kcalAdjust: -900 }).kcal >= 1500);
});

test('targets: deficit is capped so planned loss ≤1% body weight and ≤1 kg/week', () => {
  const t = dailyTargets({ ...woman, weightKg: 62, heightCm: 160, pace: 'brisk' });
  assert.ok(t.expectedWeeklyLossKg <= 0.62 + 0.01);
});

test('maintenance and diet breaks remove the deficit', () => {
  const t = dailyTargets({ ...woman, phase: 'maintain' });
  assert.ok(Math.abs(t.kcal - t.tdee) <= 10);
  assert.ok(Math.abs(dailyTargets(woman, { dietBreak: true }).kcal - t.tdee) <= 10);
});

test('projection slows as weight falls and milestones are 5/7/10/15%', () => {
  const w = projectWeeks(woman, 85);
  assert.ok(w > 30 && w < 120, `weeks ${w}`);
  assert.deepEqual(milestones(100).map((m) => Math.round(m.weightKg)), [95, 93, 90, 85]);
});

test('trend smooths noise and weekly rate recovers the true slope', () => {
  const start = '2026-01-01';
  const entries = [];
  for (let i = 0; i < 28; i++) entries.push({ date: addDays(start, i), kg: 100 - (0.5 / 7) * i + (i % 3 === 0 ? 0.8 : i % 3 === 1 ? -0.6 : 0) });
  const s = trendSeries(entries);
  assert.equal(s.length, 28);
  const rate = weeklyRate(entries, addDays(start, 27), 21);
  assert.ok(Math.abs(rate + 0.5) < 0.12, `rate ${rate}`);
  assert.equal(weeklyRate(entries.slice(0, 3), addDays(start, 2)), null);
});

test('observed TDEE needs ≥14 days and ≥80% logged; blend moves 30% capped at ±150', () => {
  const start = '2026-01-01';
  const weights = [];
  const intake = {};
  for (let i = 0; i < 21; i++) {
    weights.push({ date: addDays(start, i), kg: 100 - (0.5 / 7) * i });
    intake[addDays(start, i)] = 1800;
  }
  const obs = observedTdee(intake, weights, addDays(start, 20));
  assert.ok(obs && obs.value > 2100 && obs.value < 2500, JSON.stringify(obs));
  const sparse = Object.fromEntries(Object.entries(intake).filter((_, i) => i % 2));
  assert.equal(observedTdee(sparse, weights, addDays(start, 20)), null);
  assert.equal(blendTdee(2000, 3000), 2150);
  assert.equal(blendTdee(2000, 2100), 2030);
});

test('every recipe uses known foods and has sane nutrition', () => {
  for (const r of RECIPES) {
    for (const [fid] of r.ingredients) assert.ok(FOODS[fid], `${r.id}: ${fid}`);
    const n = recipeNutrition(r);
    assert.ok(n.kcal > 60 && n.kcal < 900, `${r.id} kcal ${n.kcal}`);
    assert.ok(r.steps.length > 0);
  }
  const ids = RECIPES.map((r) => r.id);
  assert.equal(new Set(ids).size, ids.length);
});

for (const diet of ['omnivore', 'pescatarian', 'vegetarian', 'vegan']) {
  test(`week plan (${diet}) hits kcal within 5% and respects the diet`, () => {
    for (const p of [woman, man]) {
      const t = dailyTargets(p);
      const prefs = { diet, allergies: diet === 'vegan' ? [] : ['nuts'] };
      const week = planWeek(t, prefs, '2026-11-23');
      assert.equal(week.length, 7);
      for (const day of week) {
        const tot = dayTotals(day);
        assert.ok(Math.abs(tot.kcal - t.kcal) / t.kcal < 0.05, `${diet} ${tot.kcal} vs ${t.kcal}`);
        assert.ok(tot.p >= t.proteinMinG * 0.8, `${diet} protein ${tot.p} vs ${t.proteinMinG}`);
        assert.ok(tot.fib >= 20, `${diet} fibre ${tot.fib}`);
        for (const m of day) assert.ok(allowed(byId(m.recipeId), prefs), `${m.recipeId} not allowed for ${diet}`);
      }
    }
  });
}

test('plans are deterministic per week and swap changes only the slot', () => {
  const t = dailyTargets(woman);
  const a = planWeek(t, { diet: 'omnivore' }, '2026-11-23');
  const b = planWeek(t, { diet: 'omnivore' }, '2026-11-23');
  assert.deepEqual(a, b);
  const swapped = swapMeal(t, { diet: 'omnivore' }, a[0], 'dinner', 'x');
  const before = a[0].find((m) => m.slot === 'dinner').recipeId;
  assert.notEqual(swapped.find((m) => m.slot === 'dinner').recipeId, before);
  assert.equal(swapped.find((m) => m.slot === 'breakfast').recipeId, a[0].find((m) => m.slot === 'breakfast').recipeId);
});

test('allergies and dislikes exclude recipes; shopping list aggregates', () => {
  const prefs = { diet: 'omnivore', allergies: ['gluten', 'dairy', 'egg'], dislikes: ['tofu'] };
  const week = planWeek(dailyTargets(woman), prefs, '2026-11-23');
  for (const day of week) for (const m of day) {
    const r = byId(m.recipeId);
    assert.ok(!r.ingredients.some(([f]) => f === 'tofu'));
    assert.ok(!recipeNutrition(r).tags.some((x) => ['gluten', 'dairy', 'egg'].includes(x)));
  }
  const list = shoppingList(week);
  assert.ok(Object.keys(list).length >= 3);
});

test('exercise chains respect equipment and joints', () => {
  const p = { equipment: [], limitations: ['knee', 'shoulder'] };
  assert.ok(availableSteps('lunge', p).every((s) => !s.avoid.includes('knee') && s.equip === 'none'));
  assert.ok(!availableSteps('push', p).some((s) => s.id === 'pushup'));
  const prog = initialProgress(p);
  assert.equal(prog.squat.stepId, 'sit_to_stand');
});

test('double progression: reps → sets → next rung; hard and pain step back', () => {
  const p = { equipment: ['dumbbells'], limitations: [] };
  let s = initialProgress(p).squat;
  const seen = [];
  for (let i = 0; i < 8; i++) {
    s = progressChain(s, 'squat', 'easy', p, '2026-01-01');
    seen.push(`${s.stepId}:${s.sets}x${s.reps}`);
  }
  assert.ok(seen.some((x) => x.startsWith('box_squat')), seen.join(' '));
  const lvl = s.stepId;
  s = progressChain(s, 'squat', 'pain', p, '2026-01-02');
  assert.notEqual(s.stepId, lvl);
  assert.ok(s.painFlag);
  let r = initialProgress(p).push;
  r = progressChain(r, 'push', 'right', p, 'd');
  assert.equal(r.reps, 10);
  r = progressChain(r, 'push', 'right', p, 'd');
  assert.equal(r.reps, 11);
});

test('weekly schedule: strength on non-consecutive days, cardio ramps ≤20 min/week toward 200', () => {
  const p = { equipment: [], limitations: [], daysAvailable: [0, 1, 2, 3, 4], sessionMinutes: 30, baselineCardioMin: 30, cardioPrefs: ['walk'], phase: 'lose' };
  assert.equal(weekSchedule(p, initialProgress(p), 0).strengthDays.length, 1, 'week 1 eases in');
  const { strengthDays } = weekSchedule(p, initialProgress(p), 2);
  assert.equal(strengthDays.length, 3);
  for (let i = 1; i < strengthDays.length; i++) assert.ok(strengthDays[i] - strengthDays[i - 1] >= 2);
  // Never consecutive, including Sun→Mon wrap-around; fall back to fewer sessions instead.
  for (const days of [[5, 6], [0, 1, 2, 3], [0, 6], [1, 2]]) {
    const sd = weekSchedule({ ...p, daysAvailable: days }, initialProgress(p), 3).strengthDays;
    for (let i = 0; i < sd.length && sd.length > 1; i++) {
      const next = i + 1 < sd.length ? sd[i + 1] : sd[0] + 7;
      assert.ok(next - sd[i] >= 2, `${days} → ${sd}`);
    }
  }
  let prev = cardioTarget(30, 0, 'lose');
  for (let w = 1; w < 30; w++) {
    const c = cardioTarget(30, w, 'lose');
    assert.ok(c - prev <= 20 && c >= prev);
    prev = c;
  }
  assert.equal(prev, 200);
  assert.equal(cardioTarget(30, 60, 'maintain'), 250);
});

test('forgiving streak survives one missed day, not two', () => {
  const log = { '2026-01-10': { h: true }, '2026-01-09': { h: true }, '2026-01-07': { h: true }, '2026-01-06': { h: true }, '2026-01-03': { h: true } };
  assert.equal(streak(log, 'h', '2026-01-10'), 4);
  assert.ok(!isEstablished({ id: 'h', started: '2026-01-01' }, log, '2026-01-10'));
  assert.ok(isEstablished({ id: 'h', started: '2026-01-01', automaticity: 4.5 }, log, '2026-01-10'));
});

test('safety screen blocks pregnancy, under-18 and low BMI; warns on diabetes meds', () => {
  assert.ok(screen({ ...woman, medical: ['pregnant'] }).blocked);
  assert.ok(screen({ ...woman, age: 16 }).blocked);
  assert.ok(screen({ ...woman, weightKg: 48 }).blocked);
  const s = screen({ ...woman, medical: ['diabetes_meds'] });
  assert.ok(!s.blocked && s.flags.some((f) => f.level === 'warn'));
});

// ---------- Simulated user for the weekly review ----------
function simulate({ weeks, ratePerWeek, intake = null, start = '2026-01-05', kg = 105, noise = 0.4 }) {
  const weights = [];
  const intakeLog = {};
  for (let d = 0; d < weeks * 7; d++) {
    const date = addDays(start, d);
    const r = typeof ratePerWeek === 'function' ? ratePerWeek(d) : ratePerWeek;
    kg += r / 7;
    weights.push({ date, kg: kg + Math.sin(d * 1.7) * noise });
    if (intake) intakeLog[date] = intake;
  }
  const today = addDays(start, weeks * 7 - 1);
  const state = { profile: { ...woman, startDate: start, startWeightKg: 105, goalWeightKg: 80 }, weights, intake: intakeLog, checkins: [], kcalAdjust: 0, tdeeOffset: 0, steps: {} };
  return { state, today };
}

test('review: on-track user gets no calorie change', () => {
  const { state, today } = simulate({ weeks: 5, ratePerWeek: -0.5 });
  const { recs } = weeklyReview(state, { adherence: 4 }, today);
  assert.ok(recs.some((r) => r.id === 'on_track'), recs.map((r) => r.id).join());
  assert.ok(!recs.some((r) => r.type === 'kcal'));
});

test('review: >1%/week for 3 weeks → eat more', () => {
  const { state, today } = simulate({ weeks: 5, ratePerWeek: -1.4, noise: 0.2 });
  const { recs } = weeklyReview(state, { adherence: 4 }, today);
  const r = recs.find((x) => x.id === 'too_fast');
  assert.ok(r && r.delta > 0, recs.map((x) => x.id).join());
});

test('review: plateau with good adherence offers a choice; poor adherence never cuts', () => {
  const { state, today } = simulate({ weeks: 10, ratePerWeek: (d) => (d < 42 ? -0.6 : 0) });
  const good = weeklyReview(state, { adherence: 5 }, today).recs;
  assert.ok(good.filter((r) => r.group === 'plateau').length >= 3, good.map((r) => r.id).join());
  const poor = weeklyReview(state, { adherence: 2 }, today).recs;
  assert.ok(!poor.some((r) => r.type === 'kcal' && r.delta < 0));
  assert.ok(poor.some((r) => r.id === 'simplify'));
});

test('review: week-8 slow responder gets extra support', () => {
  const { state, today } = simulate({ weeks: 9, ratePerWeek: -0.15 });
  const { recs } = weeklyReview(state, { adherence: 3 }, today);
  assert.ok(recs.some((r) => r.id === 'slow_support'), recs.map((r) => r.id).join());
});

test('review: learned TDEE from intake logs, applied with cap', () => {
  // Logging 1700 kcal while losing 0.9 kg/week implies TDEE ≈ 2690, above the ≈2390 formula estimate.
  const { state, today } = simulate({ weeks: 4, ratePerWeek: -0.9, intake: 1700, noise: 0.1 });
  const { recs } = weeklyReview(state, { adherence: 4 }, today);
  const r = recs.find((x) => x.type === 'tdee');
  assert.ok(r, recs.map((x) => x.id).join());
  const { state: next } = applyRecs(state, [r], today);
  assert.ok(Math.abs(next.tdeeOffset) <= 150 + 60);
});

test('review: goal reached → maintenance; ED flags → habits-only', () => {
  const { state, today } = simulate({ weeks: 4, ratePerWeek: -0.5 });
  state.profile.goalWeightKg = 110;
  const { recs } = weeklyReview(state, { adherence: 4, edFlags: ['binge'] }, today);
  const m = recs.find((r) => r.id === 'maintain');
  const ed = recs.find((r) => r.id === 'ed');
  assert.ok(m && ed);
  const { state: next } = applyRecs(state, [m, ed], today);
  assert.equal(next.profile.phase, 'maintain');
  assert.ok(next.profile.habitsOnly);
  assert.equal(next.profile.weighing, false, 'habits only: weighing is hidden too');
  assert.ok(next.maintainKg > 90);
});

test('planner across body sizes: kcal within 4%, protein ≥ minimum, fibre near the ceiling (non-vegan)', async () => {
  const { fibreCeiling } = await import('../js/engine/meals.js');
  const people = [['female', 155, 80, 68, 'sedentary'], ['female', 170, 130, 55, 'light'], ['male', 175, 110, 40, 'sedentary'], ['male', 185, 150, 30, 'moderate']];
  for (const diet of ['omnivore', 'pescatarian', 'vegetarian', 'vegan']) {
    for (const [sex, heightCm, weightKg, age, activity] of people) {
      const t = dailyTargets({ sex, heightCm, weightKg, age, activity, pace: 'steady', phase: 'lose' });
      for (const wk of ['2026-11-23', '2026-11-30']) {
        for (const day of planWeek(t, { diet }, wk)) {
          const tot = dayTotals(day);
          assert.ok(Math.abs(tot.kcal - t.kcal) / t.kcal < 0.04, `${diet} ${weightKg}kg: ${Math.round(tot.kcal)} vs ${t.kcal}`);
          assert.ok(tot.p >= t.proteinMinG * 0.9, `${diet} ${weightKg}kg protein ${Math.round(tot.p)} < ${t.proteinMinG}`);
          if (diet !== 'vegan') assert.ok(tot.fib <= fibreCeiling(t.kcal) + 30, `${diet} ${weightKg}kg fibre ${Math.round(tot.fib)}`);
        }
      }
    }
  }
});

test('review: GLP-1 users are not offered a calorie cut on a plateau', () => {
  const { state, today } = simulate({ weeks: 10, ratePerWeek: (d) => (d < 42 ? -0.6 : 0) });
  state.profile.medical = ['glp1'];
  const recs = weeklyReview(state, { adherence: 5 }, today).recs;
  assert.ok(recs.some((r) => r.group === 'plateau'));
  assert.ok(!recs.some((r) => r.type === 'kcal' && r.delta < 0));
});

test('review: adjustments only once per 7 days; habits-only never shows calorie items', () => {
  const { state, today } = simulate({ weeks: 10, ratePerWeek: (d) => (d < 42 ? -0.6 : 0) });
  state.checkins = [{ date: addDays(today, -3), applied: [] }];
  const soon = weeklyReview(state, { adherence: 5 }, today).recs;
  assert.ok(soon.some((r) => r.id === 'too_soon'));
  assert.ok(!soon.some((r) => r.type === 'kcal' || r.group));
  state.checkins = [];
  const ho = weeklyReview(state, { adherence: 5 }, today, { habitsOnly: true }).recs;
  assert.ok(!ho.some((r) => ['kcal', 'tdee', 'reset', 'break'].includes(r.type) || r.group || /kcal|kg/.test(r.title)), ho.map((r) => r.id).join());
});

test('meal plan never dips below the calorie floor', () => {
  const t = dailyTargets({ ...woman, weightKg: 62, heightCm: 152, age: 70 });
  assert.equal(t.kcal, 1200);
  for (const diet of ['omnivore', 'vegan']) for (const day of planWeek(t, { diet }, '2026-11-23')) assert.ok(dayTotals(day).kcal >= 1200, `${diet} ${dayTotals(day).kcal}`);
});

test('reminders: specific, future-only, skip what is done, none when disabled', async () => {
  const { buildReminders } = await import('../js/engine/reminders.js');
  const { planWeek: pw } = await import('../js/engine/meals.js');
  const t = dailyTargets(woman);
  const now = new Date('2026-11-23T08:00:00');
  const wk = '2026-11-23';
  const state = { profile: { ...woman, startDate: wk }, plans: { [wk]: { days: pw(t, { diet: 'omnivore' }, wk) } }, mealLog: {}, weights: [], habits: { active: [], log: {} }, workouts: { log: {} }, steps: {}, checkins: [], reminders: { enabled: false } };
  assert.equal(buildReminders(state, now).length, 0);
  state.reminders = { enabled: true };
  const sched = () => [{ kind: 'strength', variant: 'A', minutes: 30 }];
  const list = buildReminders(state, now, { schedule: sched, days: 2 });
  assert.ok(list.every((n) => n.at > now));
  assert.ok(!list.some((n) => n.at.getDate() === 23 && n.at.getHours() === 7), 'morning already past');
  const lunch = list.find((n) => n.title.startsWith('Lunch') && n.at.getDate() === 23);
  assert.ok(lunch && /Planned: /.test(lunch.body));
  state.mealLog = { [wk]: { lunch: { status: 'ate' } } };
  state.workouts.log = { [wk]: [{ kind: 'strength', minutes: 30 }] };
  const after = buildReminders(state, now, { schedule: sched, days: 1 });
  assert.ok(!after.some((n) => n.title.startsWith('Lunch')), 'logged lunch skipped');
  assert.ok(!after.some((n) => n.title === 'Strength time'), 'done session skipped');
  assert.equal(new Set(list.map((n) => n.id)).size, list.length, 'ids unique');

  // The morning reminder asks for a weigh-in only when you weigh — which can be without calorie numbers
  const tomorrowMorning = (ctx) => buildReminders(state, now, { days: 2, ...ctx }).find((n) => n.at.getDate() === 24 && n.at.getHours() === 7);
  assert.match(tomorrowMorning({}).title, /weigh in/);
  assert.equal(tomorrowMorning({ habitsOnly: true }).title, 'Good morning', 'habits only: no weighing');
  assert.match(tomorrowMorning({ habitsOnly: true, weighing: true }).title, /weigh in/, 'weight, no calories');
  assert.match(tomorrowMorning({ habitsOnly: true, weighing: true }).body, /Step on the scale/);
});

test('rewards and body rings follow weighing, not calorie numbers', async () => {
  const { dayAwards, quests } = await import('../js/engine/game.js');
  const { weekBody } = await import('../js/engine/body.js');
  const { weekStart } = await import('../js/engine/util.js');
  const { state, today } = simulate({ weeks: 4, ratePerWeek: -0.5 });
  state.habits = { ...(state.habits || {}), active: [{ id: 'weigh_daily' }, { id: 'log_meals' }], log: { [today]: { weigh_daily: 1, log_meals: 1 } } };
  const kinds = (opts) => dayAwards(state, today, opts).map((a) => a.key);
  const questIds = (opts) => quests(state, today, opts).map((q) => q.id);

  // Habits only: weighing earns nothing and asks for nothing
  assert.ok(!kinds({ habitsOnly: true }).some((k) => k.startsWith('weigh:') || k.includes('weigh_daily') || k.includes('log_meals')));
  assert.ok(!questIds({ habitsOnly: true }).includes('weigh'));
  // Weight, no calories: weigh-ins and the weigh-daily habit count again; logging calories still doesn't
  const w = kinds({ habitsOnly: true, weighing: true });
  assert.ok(w.some((k) => k.startsWith('weigh:')) && w.some((k) => k.includes('weigh_daily')) && !w.some((k) => k.includes('log_meals')));
  assert.ok(questIds({ habitsOnly: true, weighing: true }).includes('weigh'));
  // Without habit tracking there is no habits quest (the other quests stay)
  assert.ok(questIds({}).includes('habits'));
  assert.deepEqual(questIds({ habits: false }), ['meals', 'move', 'weigh']);

  // The week's body summary counts the weight lost only when you weigh
  const ws = weekStart(today);
  assert.equal(weekBody(state, ws, { habitsOnly: true }).stats.lostKg, 0);
  assert.ok(weekBody(state, ws, { habitsOnly: true, weighing: true }).stats.lostKg > 0);
  assert.ok(weekBody(state, ws).stats.lostKg > 0);
});

test('schedule: never strength and app cardio on the same day; activities reduce planned work', async () => {
  const days = [0, 1, 2, 3, 4, 5, 6];
  const subsets = [];
  for (let mask = 1; mask < 128; mask++) subsets.push(days.filter((d) => mask & (1 << d)));
  for (const avail of subsets) for (const w of [0, 3]) {
    const p = { equipment: [], limitations: [], daysAvailable: avail, sessionMinutes: 30, baselineCardioMin: 90, cardioPrefs: ['walk', 'cycle'], phase: 'lose' };
    const { schedule } = weekSchedule(p, initialProgress(p), w);
    for (const d of schedule) {
      const kinds = d.items.map((i) => i.kind);
      assert.ok(!(kinds.includes('strength') && kinds.includes('cardio')), `${avail} week ${w}: ${d.name} has ${kinds}`);
    }
  }
  const base = { equipment: [], limitations: [], daysAvailable: [0, 2, 4, 5], sessionMinutes: 30, baselineCardioMin: 120, cardioPrefs: ['walk'], phase: 'lose' };
  const without = weekSchedule(base, initialProgress(base), 3);
  const acts = [{ id: 'w', name: 'Walk with friends', days: [5], minutes: 60, intensity: 'moderate' }, { id: 'c', name: 'Climbing', days: [2], minutes: 60, intensity: 'vigorous', strength: true }];
  const withActs = weekSchedule({ ...base, activities: acts }, initialProgress(base), 3);
  const sum = (s, k) => s.schedule.flatMap((d) => d.items).filter((i) => i.kind === k).reduce((a, i) => a + (k === 'strength' ? 1 : i.minutes), 0);
  assert.equal(withActs.activityMin, 180);
  assert.ok(sum(withActs, 'cardio') < sum(without, 'cardio'));
  assert.equal(sum(withActs, 'strength'), sum(without, 'strength') - 1);
  for (const d of withActs.schedule) if (d.items.some((i) => i.kind === 'activity')) assert.ok(!d.items.some((i) => i.kind === 'strength' || i.kind === 'cardio'), `${d.name} doubled up`);
});

test('rewards: a skipped meal earns less than eating and never unlocks First Bite', async () => {
  const { summary, XP } = await import('../js/engine/game.js');
  const { planWeek: pw } = await import('../js/engine/meals.js');
  const wk = '2026-11-23';
  const base = { profile: { ...woman, startDate: wk, startWeightKg: 105 }, plans: { [wk]: { days: pw(dailyTargets(woman), { diet: 'omnivore' }, wk) } }, weights: [], habits: { active: [], log: {}, retired: [] }, workouts: { log: {}, progress: {} }, steps: {}, checkins: [], game: { badges: {} } };
  const skipped = summary({ ...base, mealLog: { [wk]: { breakfast: { status: 'skip' } } }, game: { badges: { first_log: wk } } }, wk);
  assert.ok(!skipped.badges.includes('first_log'), 'skip must not keep First Bite');
  assert.equal(skipped.byDay[wk].awards.find((a) => a.kind === 'mealSkip').xp, XP.mealSkip);
  assert.ok(!skipped.byDay[wk].awards.some((a) => a.lucky));
  const ate = summary({ ...base, mealLog: { [wk]: { breakfast: { status: 'ate' } } } }, wk);
  assert.ok(ate.badges.includes('first_log'));
  assert.ok(XP.mealSkip < XP.meal);
});

test('small wins: every level earns XP and keeps the streak; full earns most', async () => {
  const { summary } = await import('../js/engine/game.js');
  const { habitLevels, levelIndex, levelValue } = await import('../js/engine/habits.js');
  const levels = habitLevels('water_meals');
  assert.equal(levels.length, 3);
  assert.ok(levels[0].xp < levels[1].xp && levels[1].xp < levels[2].xp);
  assert.equal(levelIndex('water_meals', true), 2);
  assert.equal(levelIndex('water_meals', levelValue('water_meals', 0)), 0);
  assert.equal(habitLevels('kitchen_closed').length, 2);
  const wk = '2026-11-23';
  const st = (val) => ({ profile: { ...woman, startDate: '2026-11-16', startWeightKg: 105 }, plans: {}, weights: [], mealLog: {}, workouts: { log: {}, progress: {} }, steps: {}, checkins: [], game: { badges: {} },
    habits: { active: [{ id: 'water_meals', cue: 'x', started: '2026-11-16' }], retired: [], log: Object.fromEntries(['2026-11-19', '2026-11-20', '2026-11-21', '2026-11-22', wk].map((d) => [d, { water_meals: val }])) } });
  const small = summary(st(1), wk);
  const full = summary(st(true), wk);
  const award = (g) => g.byDay[wk].awards.find((a) => a.kind === 'habitSmall' || a.kind === 'habit');
  assert.equal(award(small).kind, 'habitSmall');
  assert.equal(award(small).xp, 6);
  assert.equal(award(full).xp, 15);
  assert.ok(small.badges.includes('small_wins_5'), 'five small wins → Small Steps badge');
  assert.ok(small.quests.find((q) => q.id === 'habits').done, 'a small win completes the habit quest');
  const { streak } = await import('../js/engine/habits.js');
  assert.equal(streak(st(1).habits.log, 'water_meals', wk), 5);
});

test('day timeline: snacks sit between meals, last meal ≥2 h before bed, late bedtimes work', async () => {
  const { mealTimes, orderMeals, daySchedule, toHHMM } = await import('../js/engine/schedule.js');
  const p = { schedule: { wake: '06:30', bed: '22:30', firstMeal: '07:00', lastMeal: '19:30' } };
  const slots = ['breakfast', 'lunch', 'dinner', 'snack', 'snack2', 'snack3'];
  const order = orderMeals(p, slots.map((slot) => ({ slot }))).map((m) => m.slot);
  assert.deepEqual(order, ['breakfast', 'snack', 'lunch', 'snack2', 'snack3', 'dinner']);
  const four = orderMeals(p, ['breakfast', 'lunch', 'dinner', 'snack'].map((slot) => ({ slot }))).map((m) => m.slot);
  assert.deepEqual(four, ['breakfast', 'lunch', 'snack', 'dinner']);
  const t = mealTimes(p, slots);
  assert.equal(toHHMM(t.breakfast), '07:00');
  assert.equal(toHHMM(t.dinner), '19:30');
  // Asking for a last meal 1 h before bed is pulled back to 2 h.
  const late = daySchedule({ schedule: { wake: '08:00', bed: '23:00', lastMeal: '22:00' } });
  assert.equal(late.bed - late.last, 120);
  // Bedtime after midnight.
  const owl = daySchedule({ schedule: { wake: '09:00', bed: '01:00' } });
  assert.equal(toHHMM(owl.last), '22:00');
  assert.equal(owl.sleepMinutes, 480);
});

test('hobby catalogue: Compendium bands, unique names, estimates labelled, scheduling credit', async () => {
  const { HOBBIES, HOBBY_CATEGORIES, intensityFromMet, hobbyByName } = await import('../js/data/hobbies.js');
  assert.ok(HOBBIES.length >= 800, `only ${HOBBIES.length} activities`);
  const names = HOBBIES.map((h) => h.name.toLowerCase());
  assert.equal(new Set(names).size, names.length);
  for (const h of HOBBIES) {
    assert.ok(h.met >= 1.6 && h.met <= 25, h.name);
    assert.ok(h.est ? typeof h.note === 'string' : /^\d{5}$/.test(h.code), `${h.name}: needs a Compendium code or an estimate note`);
    assert.ok(h.minutes >= 10 && h.minutes <= 180, h.name);
    assert.ok(HOBBY_CATEGORIES[h.cat], `${h.name}: unknown category ${h.cat}`);
  }
  for (const cat of Object.keys(HOBBY_CATEGORIES)) assert.ok(HOBBIES.filter((h) => h.cat === cat).length >= 10, cat);
  const pop = HOBBIES.filter((h) => h.pop).length;
  assert.ok(pop >= 12 && pop <= 40, `${pop} popular`);
  assert.ok(HOBBIES.filter((h) => h.est).length <= 6, 'estimates should stay rare');
  assert.equal(intensityFromMet(hobbyByName('Gardening').met), 'moderate');
  assert.equal(intensityFromMet(hobbyByName('Scuba diving').met), 'vigorous');
  assert.equal(intensityFromMet(hobbyByName('Squash').met), 'vigorous');
  assert.equal(intensityFromMet(hobbyByName('Yoga').met), 'easy');
  // A weekly squash game (vigorous, 45 min) counts as 90 cardio minutes.
  const p = { equipment: [], limitations: [], daysAvailable: [0, 2, 4], sessionMinutes: 30, baselineCardioMin: 60, cardioPrefs: ['walk'], phase: 'lose',
    activities: [{ id: 's', name: 'Squash', days: [3], minutes: 45, intensity: intensityFromMet(hobbyByName('Squash').met) }] };
  assert.equal(weekSchedule(p, initialProgress(p), 2).activityMin, 90);
});

test('journey: healthy goal, multi-year timeline and stops along the way (182 cm, 185 kg)', async () => {
  const { suggestedGoalKg, healthyRange, journey, timeline, fmtDuration, nextStops, recentTimeStop } = await import('../js/engine/journey.js');
  assert.equal(suggestedGoalKg(182, 185), 82); // BMI 24.9 at 182 cm = 82.5 → rounded down to 82
  assert.deepEqual(healthyRange(182), { lo: 61.5, hi: 82 });
  assert.equal(suggestedGoalKg(182, 80), null); // already healthy
  const profile = { sex: 'male', age: 35, heightCm: 182, weightKg: 185, activity: 'sedentary', pace: 'steady', phase: 'lose', startWeightKg: 185, startDate: '2026-01-05', goalWeightKg: null };
  const tl = timeline(profile, 82);
  assert.ok(tl.reached && tl.weeks > 150 && tl.weeks < 300, `steady: ${tl.weeks} weeks`);
  assert.match(tl.text, /years/);
  const brisk = timeline({ ...profile, pace: 'brisk' }, 82);
  assert.ok(brisk.weeks < tl.weeks);
  assert.equal(fmtDuration(1), '1 week');
  assert.equal(fmtDuration(26), '6 months');
  assert.equal(fmtDuration(233), '4 years 6 months');

  const j = journey({ profile }, { today: '2026-01-05', trendKg: 185 });
  assert.equal(j.goalKg, 82); // falls back to the suggested goal
  const titles = j.stops.map((s) => s.title);
  for (const t of ['One week in', 'One month', 'Six months', 'One year', '5% lighter', '10% lighter', 'BMI under 40', 'BMI under 35', 'BMI under 30', 'Healthy weight — your goal']) assert.ok(titles.includes(t), t);
  assert.ok(titles.some((t) => /^Year \d/.test(t)), 'yearly stops on a multi-year road');
  const dates = j.stops.map((s) => s.date);
  assert.deepEqual(dates, [...dates].sort(), 'stops in date order');
  assert.equal(j.stops.filter((s) => s.next).length, 1);
  assert.equal(j.stops[0].title, 'One week in');
  assert.equal(j.stops.at(-1).kind, 'goal');
  assert.ok(j.stops.every((s) => s.text && s.text.length > 20));

  // Five months later, 15 kg down: early stops reached, dates re-projected from today.
  const later = journey({ profile }, { today: '2026-06-05', trendKg: 170 });
  assert.ok(later.stops.find((s) => s.title === '5% lighter').reached);
  assert.ok(later.stops.find((s) => s.title === 'One month').reached);
  assert.ok(!later.stops.find((s) => s.title === '10% lighter').reached);
  assert.equal(nextStops(later).weight.title, '10% lighter');
  assert.equal(nextStops(later).time.title, 'Six months');
  assert.equal(recentTimeStop(journey({ profile }, { today: '2026-01-13', trendKg: 183 }), '2026-01-13').title, 'One week in');
  assert.equal(recentTimeStop(later, '2026-06-05'), null);
});

test('body wrap: organ rings from logged behaviour, knee maths, XP and medals', async () => {
  const { weekBody, ORGANS, KNEE_FACTOR, bodyCollection, lastWeekStart } = await import('../js/engine/body.js');
  const { addDays, weekStart, isoDate } = await import('../js/engine/util.js');
  const { demoState } = await import('../js/demo.js');
  const { summary, dayAwards, XP } = await import('../js/engine/game.js');
  const { buildReminders } = await import('../js/engine/reminders.js');
  const s = demoState();
  const today = isoDate();
  const ws = lastWeekStart(s, today);
  assert.ok(ws);
  const w = weekBody(s, ws);
  assert.equal(w.organs.length, ORGANS.length);
  for (const o of w.organs) {
    assert.ok(o.pct >= 0 && Number.isFinite(o.pct), o.id);
    assert.ok(o.head && o.big && o.sub && o.fact && o.src, o.id);
  }
  assert.ok(w.earned.length >= 3, `demo week earns thanks: ${w.earned.map((o) => o.id)}`);
  // Knee maths: kg lost × 4 off each step (no step counting — the ring fills with days of movement)
  const st = w.stats;
  if (st.lostKg > 0) assert.ok(Math.abs(st.kneeKgPerStep - st.lostKg * KNEE_FACTOR) < 1e-9);
  assert.equal(st.steps, undefined);

  // A blank week: no thanks, nudge present, nothing NaN.
  const blank = { ...s, workouts: { ...s.workouts, log: {} }, steps: {}, mealLog: {}, habits: { ...s.habits, log: {} }, weights: [] };
  const b = weekBody(blank, ws);
  assert.equal(b.earned.length, 0);
  assert.ok(b.nudge);
  // Heart ring is exactly active minutes / 150
  const one = structuredClone(blank);
  one.workouts.log[ws] = [{ kind: 'cardio', minutes: 75 }];
  one.workouts.log[addDays(ws, 2)] = [{ kind: 'activity', name: 'Squash', intensity: 'vigorous', minutes: 45 }];
  const h = weekBody(one, ws).organs.find((o) => o.id === 'heart');
  assert.equal(h.pct, (75 + 90) / 150);
  assert.ok(h.closed && h.earned);
  assert.equal(weekBody(one, ws).stats.strength, 0); // squash is cardio, not strength
  one.workouts.log[addDays(ws, 4)] = [{ kind: 'activity', name: 'Climbing / bouldering', intensity: 'vigorous', minutes: 60 }];
  assert.equal(weekBody(one, ws).stats.strength, 1); // bouldering counts as strength-type from the catalogue

  // Habits-only: no weight numbers in the knees card
  const ho = weekBody(s, ws, { habitsOnly: true });
  assert.equal(ho.stats.lostKg, 0);

  // XP and badges: opening the wrap is worth XP once, on the day it was opened
  const opened = { ...s, wraps: { [ws]: today } };
  assert.ok(dayAwards(opened, today).some((a) => a.kind === 'wrap' && a.xp === XP.wrap));
  const g = summary(opened, today);
  assert.ok(g.badges.includes('wrap_1'));
  assert.ok(g.stats.body.weeks >= 9);
  assert.ok(Object.values(bodyCollection(s, today).counts).some((n) => n > 0));

  // Monday reminder when last week's wrap is waiting; none once opened
  const monday = weekStart(addDays(today, 7));
  const sR = { ...s, reminders: { ...s.reminders, enabled: true, checkin: true } };
  const rs = buildReminders(sR, new Date(addDays(monday, -1) + 'T12:00'));
  const wrapR = rs.find((r) => r.route === `#/wrap/${addDays(monday, -7)}`);
  assert.ok(wrapR, 'Monday wrap reminder');
  assert.match(wrapR.title, /Body Wrap/);
});

test('alarms: specs from settings and day schedule; morning messages from values', async () => {
  const { alarmSpecs, alarmTimes, alarmsOf } = await import('../js/engine/alarms.js');
  const { morningMessages, messageForDay, MESSAGE_SETS } = await import('../js/data/affirmations.js');
  const { sanitize, emptyState } = await import('../js/store.js');
  const { dayAwards, XP } = await import('../js/engine/game.js');
  const base = { profile: { schedule: { wake: '06:30', bed: '22:30' } }, prefs: { mealsPerDay: 4 } };
  assert.deepEqual(alarmSpecs(base), []); // all off by default
  const s = { ...base, alarms: { wake: { on: true, time: '06:45', days: [0, 1, 2, 3, 4] }, wind: { on: true, before: 60 }, bed: { on: true }, meals: { on: true } } };
  const specs = alarmSpecs(s);
  const by = Object.fromEntries(specs.map((x) => [x.id, x]));
  by.wake = by.wake_w1; // a save from before several alarms: its one alarm is the first in the list
  assert.equal(by.wake.hour, 6);
  assert.equal(by.wake.minute, 45);
  assert.deepEqual(by.wake.days, [0, 1, 2, 3, 4]);
  assert.equal(by.wake.style, 'ring');
  assert.equal(by.wake.route, '#/wake');
  assert.equal(`${by.wind.hour}:${by.wind.minute}`, '21:30'); // 60 min before 22:30
  assert.equal(`${by.bed.hour}:${by.bed.minute}`, '22:30');
  assert.equal(by.wind.style, 'gentle');
  assert.ok(by.meal_breakfast && by.meal_lunch && by.meal_dinner && !by.meal_snack2);
  assert.ok(by.meal_breakfast.hour * 60 + by.meal_breakfast.minute < by.meal_dinner.hour * 60 + by.meal_dinner.minute);
  assert.match(by.wind.body, /22:30/);
  // Wake time falls back to the day schedule
  assert.equal(alarmTimes({ ...base, alarms: { wake: { on: true } } }).wake, 6 * 60 + 30);
  assert.equal(alarmsOf({}).snooze, 5);

  // Messages: values and why are woven in; no unreplaced placeholders; custom + favourites included
  const msgs = morningMessages({ values: ['family', 'energy'], why: 'To have energy to play with my kids.', custom: ['You’ve got this.'], favs: ['You deserve a healthy life.'] });
  assert.ok(msgs.length >= 20);
  assert.ok(msgs.every((m) => !/[{}]/.test(m)), 'no placeholders left');
  assert.ok(msgs.some((m) => /You care about the people you love/.test(m)));
  // Your own values: turned round to speak to you, mixed with presets, no placeholders left
  const { valueInfo } = await import('../js/data/affirmations.js');
  assert.deepEqual(valueInfo('My kids'), { label: 'My kids', phrase: 'your kids', custom: true, kind: 'value' });
  assert.equal(valueInfo('being there for my mum').phrase, 'being there for your mum');
  assert.equal(valueInfo('NYC marathon').phrase, 'NYC marathon');
  assert.equal(valueInfo('family').label, 'Family');
  assert.equal(valueInfo('  '), null);
  const own = morningMessages({ values: ['My kids', 'painting', 'family'], sets: ['values'] });
  assert.ok(own.some((m) => m.startsWith('You care about your kids.')));
  assert.ok(own.some((m) => /for painting\./.test(m)));
  assert.ok(own.some((m) => /the people you love/i.test(m)));
  assert.ok(own.every((m) => !/[{}]/.test(m)));
  assert.ok(msgs.some((m) => /to have energy to play with my kids/.test(m)));
  assert.ok(msgs.includes('You look beautiful today.'));
  assert.ok(msgs.filter((m) => m === 'You’ve got this.').length >= 3, 'own words come up more often');
  // Without a why, future lines that need it are skipped; without compliments, none appear
  const plain = morningMessages({ sets: ['future', 'worth'] });
  assert.ok(plain.every((m) => !/\{|undefined/.test(m)));
  assert.ok(!morningMessages({ sets: ['worth', 'compassion'] }).some((m) => MESSAGE_SETS.compliments.lines.includes(m)));
  // Same message all day, a different one tomorrow (matches the native epoch-day rotation)
  const d1 = new Date('2026-11-25T06:00:00Z');
  assert.equal(messageForDay(msgs, d1), msgs[Math.floor(d1.getTime() / 86400000) % msgs.length]);
  assert.notEqual(messageForDay(msgs, d1), messageForDay(msgs, new Date(d1.getTime() + 86400000)));

  // Store sanitising
  const dirty = { ...emptyState(), alarms: { wake: { on: 1, time: '7am', days: [9, 1, 1, 0] }, wind: { before: 999 }, snooze: 99 }, affirm: { values: ['a', 'b', 'c', 'd'], why: 5, custom: ['x', 3, ''] }, wakes: { '2026-11-25': '06:31', bad: '1' } };
  const clean = sanitize(dirty);
  assert.equal(clean.alarms.wake.on, true);
  assert.deepEqual(clean.alarms.wake.list, [{ id: 'w1', time: '07:00', days: [0, 1], on: true }]); // a bad time falls back to the usual wake time
  assert.deepEqual(clean.alarms.wake.days, [0, 1]);
  assert.deepEqual(clean.alarms.quiet, { on: true, free: 120 });
  assert.equal(clean.alarms.wind.before, 120);
  assert.equal(clean.alarms.snooze, 30);
  assert.equal(clean.affirm.values.length, 4); // no limit of 3 any more (cap 60)
  assert.equal(sanitize({ ...emptyState(), affirm: { values: Array.from({ length: 80 }, (_, i) => 'R' + i) } }).affirm.values.length, 60);
  assert.equal(clean.affirm.why, '');
  assert.deepEqual(clean.affirm.custom, ['x']);
  assert.deepEqual(Object.keys(clean.wakes), ['2026-11-25']);

  // Morning intention earns XP once that day
  const w = { ...emptyState(), profile: { startDate: '2026-11-01' }, wakes: { '2026-11-25': '06:31' } };
  assert.ok(dayAwards(w, '2026-11-25').some((a) => a.kind === 'wake' && a.xp === XP.wake));
});

test('body levels: consistency over weeks, capped weekly points, streak bonus', async () => {
  const { weekPoints, bodyLevelOf, bodyLevelStart, bodyLevelTitle, bodyCollection, ORGAN_GUIDE, ORGANS, weekBody } = await import('../js/engine/body.js');
  const { demoState } = await import('../js/demo.js');
  const { isoDate, weekStart } = await import('../js/engine/util.js');
  assert.deepEqual(weekPoints(2.5, 0), { base: 100, bonus: 0, total: 100 }); // capped: one huge week ≠ many steady ones
  assert.deepEqual(weekPoints(0.6, 3), { base: 60, bonus: 30, total: 90 });
  assert.equal(weekPoints(0.4, 9).bonus, 0); // below half-full: no streak bonus
  assert.equal(weekPoints(1, 12).bonus, 50); // bonus capped
  assert.equal(bodyLevelOf(0), 1);
  assert.equal(bodyLevelOf(99), 1);
  assert.equal(bodyLevelOf(100), 2);
  assert.equal(bodyLevelOf(1000), 5);
  assert.equal(bodyLevelStart(4), 600);
  assert.equal(bodyLevelTitle(5), 'Strong');
  assert.match(bodyLevelTitle(12), /Legendary/);
  const s = demoState();
  const today = isoDate();
  const c = bodyCollection(s, today);
  for (const o of ORGANS) {
    const lv = c.levels[o.id];
    assert.ok(lv.level >= 2, `${o.id} levelled up over 10 demo weeks`);
    assert.ok(lv.into >= 0 && lv.into < lv.need);
    assert.ok(lv.history.length >= 2 && lv.history.length <= 12);
    assert.equal(lv.history.at(-1).ws, weekStart(today)); // this week included, so the meter moves daily
    // Every body part explains what it needs, with rows that read this week's stats
    const g = ORGAN_GUIDE[o.id];
    assert.ok(g.needs && g.tips.length && g.actions.length);
    for (const [label, value, target] of g.rows(weekBody(s, weekStart(today), { asOf: today }).stats)) assert.ok(label && Number.isFinite(value) && target > 0, `${o.id} ${label}`);
  }
  // No activity → no points; the same steady weeks beat one big week
  const empty = { profile: { startDate: today } };
  assert.equal(bodyCollection(empty, today).levels.heart.points, 0);
});

test('week start: user-chosen reset day; plans, history, wraps and reminders follow it', async () => {
  const u = await import('../js/engine/util.js');
  const { demoState } = await import('../js/demo.js');
  const store = await import('../js/store.js');
  const { mealsFor } = await import('../js/views/shared.js');
  const { weekBody, lastWeekStart } = await import('../js/engine/body.js');
  const { buildReminders } = await import('../js/engine/reminders.js');
  try {
    // 2026-11-25 is a Wednesday
    assert.equal(u.weekStart('2026-11-25', 0), '2026-11-23'); // Monday start
    assert.equal(u.weekStart('2026-11-25', 6), '2026-11-22'); // Sunday start
    assert.equal(u.weekStart('2026-11-22', 6), '2026-11-22');
    assert.equal(u.weekStart('2026-11-25', 2), '2026-11-25'); // Wednesday start
    assert.equal(u.weekStart('2026-11-24', 2), '2026-11-18');
    assert.deepEqual(u.weekOrder(6), [6, 0, 1, 2, 3, 4, 5]);
    assert.equal(u.dateInWeek('2026-11-22', 6), '2026-11-22');
    assert.equal(u.dateInWeek('2026-11-22', 0), '2026-11-23');
    // Sanitising applies the setting; bad values fall back to Monday
    store.sanitize({ ...store.emptyState(), prefs: { ...store.emptyState().prefs, weekStart: 9 } });
    assert.equal(u.getWeekStart(), 6); // clamped to Sunday (0–6)
    store.sanitize({ ...store.emptyState(), prefs: { ...store.emptyState().prefs, weekStart: 'x' } });
    assert.equal(u.getWeekStart(), 0);

    // Switching mid-week keeps what you already ate and the past days of the plan
    u.setWeekStart(0);
    let s = demoState();
    const today = u.isoDate();
    const before = Object.fromEntries(Array.from({ length: 7 }, (_, i) => u.addDays(today, -i)).map((d) => [d, mealsFor(s, d).map((m) => m.recipeId).join()]));
    s.prefs.weekStart = 6;
    u.setWeekStart(6);
    s = store.ensurePlan(s, today).state;
    assert.ok(s.plans[u.weekStart(today)], 'plan exists under the new week key');
    for (let i = 1; i < 7; i++) {
      const d = u.addDays(today, -i);
      if (d < u.weekStart(today)) continue;
      assert.equal(mealsFor(s, d).map((m) => m.recipeId).join(), before[d], `past day ${d} unchanged`);
    }
    for (const slot of Object.keys(s.mealLog[today] || {})) assert.ok(mealsFor(s, today).some((m) => m.slot === slot), 'today’s logged meals kept');

    // Body week and the wrap follow the new boundary
    const ws = u.weekStart(today);
    assert.equal(u.weekdayOf(ws), 6);
    assert.equal(weekBody(s, ws, { asOf: today }).ws, ws);
    assert.equal(u.weekdayOf(lastWeekStart(s, today)), 6);
    // The "Body Wrap is ready" notification fires on the first day of the user's week
    const sR = { ...s, reminders: { ...s.reminders, enabled: true, checkin: true } };
    const wraps = buildReminders(sR, new Date(today + 'T00:05')).filter((r) => r.route.startsWith('#/wrap/'));
    assert.ok(wraps.length >= 1, 'a wrap reminder is scheduled');
    for (const r of wraps) assert.equal(r.at.getDay(), 0, 'wrap reminder on Sunday');
  } finally {
    u.setWeekStart(0);
  }
});

test('alarm sounds: melody specs are valid, reach the native spec, and survive sanitising', async () => {
  const { MELODIES, DEFAULT_SOUND, nativeSound, soundLabel, melodiesFor } = await import('../js/data/melodies.js');
  const { alarmSpecs } = await import('../js/engine/alarms.js');
  const { sanitize, emptyState } = await import('../js/store.js');
  assert.ok(Object.keys(MELODIES).length >= 6);
  for (const [id, m] of Object.entries(MELODIES)) {
    assert.ok(m.name && m.hint, id);
    assert.ok(m.beat > 0.03 && m.beat < 2 && m.decay >= 0 && m.attack > 0 && m.rest >= 0, id);
    assert.ok(m.partials.every(([mult, amp]) => mult > 0 && amp > 0), id);
    assert.ok(m.notes.some(([f]) => f > 0), id);
    for (const [f, beats, to] of m.notes) assert.ok(f >= 0 && f < 6000 && beats > 0 && (to == null || (to > 0 && to < 6000)), `${id} note`);
    const pattern = m.notes.reduce((t, [, b]) => t + b * m.beat, 0) + m.rest;
    assert.ok(pattern > 0.8 && pattern < 8, `${id} pattern length ${pattern.toFixed(2)} s`);
  }
  for (const k of Object.keys(DEFAULT_SOUND)) assert.ok(MELODIES[DEFAULT_SOUND[k]], k);
  assert.equal(melodiesFor('bed')[0][1].moods.includes('bed'), true); // night sounds listed first at night
  assert.deepEqual(nativeSound('device'), { sound: 'device' });
  assert.deepEqual(nativeSound('uri:content://media/internal/audio/media/12|Cesium'), { sound: 'uri', uri: 'content://media/internal/audio/media/12' });
  assert.equal(soundLabel('uri:content://media/internal/audio/media/12|Cesium'), 'Cesium');
  assert.equal(nativeSound('nope').melody.notes.length, MELODIES.sunrise.notes.length); // unknown → Sunrise
  // Each alarm carries its sound; defaults per kind
  const specs = alarmSpecs({ profile: { schedule: {} }, prefs: {}, alarms: { wake: { on: true, sound: 'birdsong' }, wind: { on: true }, meals: { on: true, sound: 'device' } } });
  const by = Object.fromEntries(specs.map((s) => [s.id, s]));
  assert.equal(by.wake_w1.sound, 'melody');
  assert.deepEqual(by.wake_w1.melody.notes, MELODIES.birdsong.notes);
  assert.deepEqual(by.wind.melody.notes, MELODIES.ocean.notes);
  assert.equal(by.meal_lunch.sound, 'device');
  // Sanitising keeps valid sounds and drops junk
  const clean = sanitize({ ...emptyState(), alarms: { wake: { sound: 'birdsong' }, wind: { sound: 'uri:content://media/x/1|My song' }, bed: { sound: 'javascript:alert(1)' }, meals: { sound: 42 } } });
  assert.equal(clean.alarms.wake.sound, 'birdsong');
  assert.equal(clean.alarms.wind.sound, 'uri:content://media/x/1|My song');
  assert.equal(clean.alarms.bed.sound, undefined);
  assert.equal(clean.alarms.meals.sound, undefined);
});

// ---------- Your day: habits placed by their cue ----------
import { cueTime, planDay, partOf } from '../js/engine/dayplan.js';
test('habit cues map to the right moment of the day', () => {
  const profile = { schedule: { wake: '06:30', bed: '22:30', firstMeal: '07:00', lastMeal: '19:00' } };
  const meals = { breakfast: 420, lunch: 750, dinner: 1140 };
  assert.equal(cueTime('After I finish lunch', profile, meals).time, 780);
  assert.equal(cueTime('After I finish washing up', profile, meals).label, 'After dinner');
  assert.equal(cueTime('When I plate up dinner', profile, meals).time, 1139);
  assert.equal(cueTime('When I check my phone at 6 pm', profile, meals).time, 18 * 60);
  assert.equal(cueTime('After I use the bathroom in the morning', profile, meals).time, 400);
  assert.equal(cueTime('After I brush my teeth at night', profile, meals).time, 22 * 60);
  assert.equal(cueTime('When I feel like a soda or juice', profile, meals), null);
  assert.equal(cueTime('', profile, meals), null);
  assert.equal(partOf(400), 'morning');
  assert.equal(partOf(780), 'afternoon');
  assert.equal(partOf(1200), 'evening');
});
test('planDay orders meals and habits by time; unplaced habits go to any time', () => {
  const profile = { schedule: { wake: '06:30', bed: '22:30', firstMeal: '07:00', lastMeal: '19:00' } };
  const p = planDay(profile, {
    meals: [{ slot: 'breakfast', time: 420 }, { slot: 'lunch', time: 750 }, { slot: 'dinner', time: 1140 }],
    habits: [{ id: 'kitchen_closed', cue: 'After I finish washing up' }, { id: 'walk_after_meal', cue: 'After I finish lunch' }, { id: 'water_meals', cue: 'When I feel like a soda' }],
    weigh: true,
  });
  assert.deepEqual(p.timed.map((x) => x.slot || x.id || x.kind), ['weigh', 'breakfast', 'lunch', 'walk_after_meal', 'dinner', 'kitchen_closed']);
  assert.deepEqual(p.anytime.map((x) => x.id), ['water_meals']);
});

test('snooze starts at 5 minutes; the old 9-minute default moves to 5 once, a chosen value is kept', async () => {
  const store = await import('../js/store.js');
  const { emptyState } = store;
  const fresh = store.sanitize({ ...emptyState(), alarms: {} });
  assert.equal(fresh.alarms.snooze, 5);
  const old = store.sanitize({ ...emptyState(), alarms: { snooze: 9 } });
  assert.equal(old.alarms.snooze, 5);
  assert.equal(old.flags.snooze5, true);
  assert.equal(store.sanitize({ ...emptyState(), alarms: { snooze: 15 } }).alarms.snooze, 15);
  // After the move, a deliberate 9 stays 9
  assert.equal(store.sanitize({ ...emptyState(), alarms: { snooze: 9 }, flags: { snooze5: true } }).alarms.snooze, 9);
});

test('lock-screen morning hand-off is validated', async () => {
  const { parseWake } = await import('../js/alarm-native.js');
  assert.deepEqual(parseWake('{"date":"2026-11-26","at":"06:52","value":"family","fav":true,"message":"Hi"}'), { date: '2026-11-26', at: '06:52', values: ['family'], added: [], other: '', fav: true, message: 'Hi' });
  assert.deepEqual(parseWake('{"date":"2026-11-26","at":"06:52","values":["family","me",5],"other":" my kids "}').values, ['family', 'me']);
  assert.equal(parseWake('{"date":"2026-11-26","at":"06:52","values":[],"other":" my kids "}').other, 'my kids');
  assert.equal(parseWake('{"date":"<b>","at":"06:52"}'), null);
  assert.equal(parseWake('{"date":"2026-11-26","at":"99:99"}'), null);
  assert.equal(parseWake('not json'), null);
  assert.equal(parseWake('{"date":"2026-11-26","at":"07:00","fav":"yes"}').fav, false);
});

test('morning reasons: several values, me, and your own words', async () => {
  const { reasonLine, valueInfo, morningMessages } = await import('../js/data/affirmations.js');
  assert.equal(reasonLine(['me']), 'Good. You are reason enough.');
  assert.equal(reasonLine([]), '');
  assert.equal(reasonLine(['family']), 'Your reasons today: the people you love. Every good choice counts.');
  assert.equal(reasonLine(['me', 'Freedom', 'Keep up with my kids'], 'my health check'), 'Your reasons today: you, freedom, keep up with your kids and your health check. Every good choice counts.');
  // Casing: common words lower-case, names and acronyms keep theirs; long reasons are not cut
  assert.equal(valueInfo('Freedom').phrase, 'freedom');
  assert.equal(valueInfo('Emma').phrase, 'Emma');
  assert.equal(valueInfo('NYC trip').phrase, 'NYC trip');
  assert.equal(valueInfo('Go to the playground with my kids').phrase, 'go to the playground with your kids');
  // One message per reason; action reasons are quoted, not forced into "You care about …"
  const msgs = morningMessages({ values: ['Freedom', 'Lower my blood pressure'] });
  assert.ok(msgs.some((m) => /freedom/.test(m)));
  assert.ok(msgs.some((m) => /lower your blood pressure/i.test(m) && !/care about lower/i.test(m)));
});

test('reason library: 600 distinct single words in every theme, read naturally', async () => {
  const { REASONS, REASON_CATS } = await import('../js/data/reasons.js');
  const { valueInfo } = await import('../js/data/affirmations.js');
  assert.ok(REASONS.length >= 600, String(REASONS.length));
  assert.equal(new Set(REASONS.map((r) => r[1].toLowerCase())).size, REASONS.length);
  for (const c of Object.keys(REASON_CATS)) assert.ok(REASONS.filter((r) => r[0] === c).length >= 30, c);
  assert.ok(REASONS.every((r) => !/\s/.test(r[1]) && REASON_CATS[r[0]]), 'single words only');
  assert.ok(!REASONS.some((r) => r[1].toLowerCase() === 'me'), '"Me" is its own chip');
  assert.equal(valueInfo('Knees').phrase, 'your knees');
  assert.equal(valueInfo('Kids').phrase, 'your kids');
  assert.equal(valueInfo('Hiking').phrase, 'hiking');
  assert.equal(valueInfo('Paris').phrase, 'Paris');
});

test('food database: search, sides, totals and labels', async () => {
  const { FOOD_DB, SIDES, searchFoods, totalOf, describe } = await import('../js/data/fooddb.js');
  assert.ok(FOOD_DB.length >= 150 && SIDES.length >= 30);
  assert.equal(new Set([...FOOD_DB, ...SIDES].map((x) => x.id)).size, FOOD_DB.length + SIDES.length, 'unique ids');
  assert.ok([...FOOD_DB, ...SIDES].every((x) => x.kcal >= 0 && x.kcal < 2500 && x.p >= 0 && x.p * 4 <= x.kcal + 20), 'plausible values');
  assert.ok(searchFoods('sausage').some((x) => /Sausage/.test(x.name)));
  assert.ok(searchFoods('curry chicken').some((x) => x.id === 'chicken_curry'), 'words in any order');
  assert.deepEqual(searchFoods(''), []);
  // Everyday foods, plurals and accents
  for (const [q, id] of [['kiwi', 'kiwi'], ['kiwis', 'kiwi'], ['kefir', 'kefir'], ['soured milk', 'filmjolk'], ['creme fraiche', 'sour_cream'], ['strawberries', 'strawberries'], ['broccoli', 'broccoli'], ['tuna', 'tuna_tin'], ['almonds', 'almonds']]) {
    assert.ok(searchFoods(q).some((x) => x.id === id), `${q} finds ${id}`);
  }
  const items = [{ id: 'sausages_2', n: 1 }, { id: 'side_salad', n: 1 }, { id: 'fries_small', n: 0.5 }];
  const t = totalOf(items);
  assert.equal(t.kcal, 360 + 25 + 115);
  assert.equal(describe(items), 'Sausages (2) + Side salad (no dressing) + 0.5× Fries (small)');
});

test('fibre: every food has a value, logs save it, and old logs are read from their names', async () => {
  const { FOOD_DB, SIDES, FIBRE_IDS, totalOf, fibreFromLabel, foodById } = await import('../js/data/fooddb.js');
  const all = [...FOOD_DB, ...SIDES];
  assert.deepEqual(all.filter((x) => !FIBRE_IDS.includes(x.id)).map((x) => x.id), [], 'every food has a fibre value');
  assert.ok(all.every((x) => x.fib >= 0 && x.fib <= x.c + 1), 'fibre is part of the carbs, never more');
  assert.equal(foodById('kiwi').fib, 2);
  assert.ok(foodById('lentils').fib >= 8 && foodById('raspberries').fib >= 6, 'fibre-rich foods carry their fibre');
  assert.equal(totalOf([{ id: 'kiwi', n: 2 }, { id: 'side_salad', n: 1 }]).fib, 6);
  assert.equal(fibreFromLabel('Kiwi'), 2);
  assert.equal(fibreFromLabel('2× Kiwi + Side salad (no dressing)'), 6);
  assert.equal(fibreFromLabel('Something I typed'), 0);
  // The week's gut ring counts a logged kiwi (an extra) as well as ticked meals
  const { weekBody } = await import('../js/engine/body.js');
  const { weekStart } = await import('../js/engine/util.js');
  const store = await import('../js/store.js');
  const d = '2026-03-04';
  const ws = weekStart(d);
  const base = store.sanitize({ profile: { startDate: ws } });
  const before = weekBody(base, ws).stats.fibre;
  const st = store.sanitize({ ...base, extras: { [d]: [{ label: 'Kiwi', kcal: 42, p: 1, fib: 2 }, { label: '2× Kiwi', kcal: 84 }] } });
  assert.equal(st.extras[d][0].fib, 2, 'fibre is kept when saved');
  assert.equal(weekBody(st, ws).stats.fibre - before, 2 + 4, 'saved fibre and fibre read back from the name both count');
});

test('own habits: saved, cleaned, looked up like library habits', async () => {
  const store = await import('../js/store.js');
  const { habitById, habitLevels } = await import('../js/engine/habits.js');
  const st = store.sanitize({ habits: {
    own: [{ id: 'own_abc1', title: '  Drink a glass of water ', cue: 'After I pour my coffee', tiny: '', cat: 'food' }, { id: 'bad id', title: 'x' }, { id: 'own_x2', title: '' }, { id: 'own_x3', title: 'Hum', cat: 'nope' }],
    active: [{ id: 'own_abc1', cue: 'After I pour my coffee', started: '2026-01-01' }, { id: 'own_gone', cue: 'x' }],
    log: { '2026-01-02': { own_abc1: true, own_gone: true } },
  } });
  assert.deepEqual(st.habits.own.map((h) => h.id), ['own_abc1', 'own_x3'], 'only valid own habits are kept');
  assert.equal(st.habits.own[0].title, 'Drink a glass of water');
  assert.equal(st.habits.own[0].tiny, 'Do a two-minute version', 'a smallest version is filled in');
  assert.equal(st.habits.own[1].cat, 'mind', 'unknown type falls back');
  assert.deepEqual(st.habits.active.map((a) => a.id), ['own_abc1'], 'active list keeps own habits, drops unknown ones');
  assert.deepEqual(Object.keys(st.habits.log['2026-01-02']), ['own_abc1']);
  assert.equal(habitById('own_abc1').title, 'Drink a glass of water');
  assert.ok(habitById('own_abc1').own);
  assert.deepEqual(habitLevels('own_abc1').map((l) => l.label), ['Do a two-minute version', 'Drink a glass of water']);
});

test('account sync: logging in merges this phone with the account, never losing progress', async () => {
  const { mergeStates } = await import('../js/sync.js');
  const store = await import('../js/store.js');
  const base = (over) => store.sanitize({ ...store.emptyState(), profile: { sex: 'male', age: 40, heightCm: 180, startWeightKg: 100, startDate: '2026-01-01' }, ...over });
  const phone = base({ savedAt: 200, weights: [{ date: '2026-01-02', kg: 99 }, { date: '2026-01-05', kg: 98.5 }], habits: { active: [], retired: [], own: [], log: { '2026-01-05': { log_meals: true } } }, events: [{ id: 'ev_a', title: 'Walk', date: '2026-01-06', time: '07:00', place: '', kind: 'walk', notes: '', public: false }] });
  const cloud = base({ savedAt: 100, weights: [{ date: '2026-01-02', kg: 99.4 }, { date: '2026-01-03', kg: 99.1 }], habits: { active: [], retired: [], own: [], log: { '2026-01-03': { weigh_daily: true }, '2026-01-05': { weigh_daily: true } } }, events: [{ id: 'ev_b', title: 'Swim', date: '2026-01-07', time: '', place: '', kind: 'sport', notes: '', public: false }] });
  // A brand-new account: this phone's progress goes up as it is
  assert.equal(mergeStates(phone, null), phone);
  assert.equal(mergeStates(phone, store.emptyState()), phone);
  // A new phone: the account's progress comes down
  assert.equal(mergeStates(store.emptyState(), cloud), cloud);
  // Demo data on the phone never goes into an account
  assert.equal(mergeStates(base({ profile: { ...phone.profile, demo: true } }), cloud), cloud);
  // Both have progress: every weigh-in, day and event from both; the newer copy wins a clash
  const m = store.migrate(mergeStates(phone, cloud));
  assert.deepEqual(m.weights.map((w) => `${w.date}:${w.kg}`), ['2026-01-02:99', '2026-01-03:99.1', '2026-01-05:98.5']);
  assert.deepEqual(Object.keys(m.habits.log).sort(), ['2026-01-03', '2026-01-05']);
  assert.deepEqual(m.habits.log['2026-01-05'], { log_meals: true }, 'a day both have: the newer copy’s day');
  assert.deepEqual(m.events.map((e) => e.id).sort(), ['ev_a', 'ev_b']);
  assert.equal(m.savedAt, 200);
  // Order doesn't matter for what's kept
  const m2 = store.migrate(mergeStates(cloud, phone));
  assert.deepEqual(m2.weights.map((w) => w.date), m.weights.map((w) => w.date));
});

test('plan week: every day of your week is in the same plan week, whatever day you started', async () => {
  const store = await import('../js/store.js');
  const { setWeekStart, addDays, weekStart } = await import('../js/engine/util.js');
  for (const ws of [0, 1, 6]) {
    setWeekStart(ws);
    const st = { profile: { startDate: '2026-03-05' } }; // a Thursday
    for (const probe of ['2026-03-05', '2026-03-12', '2026-04-02']) {
      const first = weekStart(probe);
      const weeks = [0, 1, 2, 3, 4, 5, 6].map((i) => store.weeksSinceStart(st, addDays(first, i)));
      assert.equal(new Set(weeks).size, 1, `week start ${ws}, week of ${probe}: ${weeks}`);
    }
    assert.equal(store.weeksSinceStart(st, '2026-03-05'), 0);
  }
  setWeekStart(0);
});

test('usual wake time: the morning reminder follows Your day; wake-up alarms keep their own times', async () => {
  const store = await import('../js/store.js');
  const { alarmTimes } = await import('../js/engine/alarms.js');
  const { toHHMM, daySchedule } = await import('../js/engine/schedule.js');
  const st = store.sanitize({ ...store.emptyState(), profile: { sex: 'female', age: 35, heightCm: 165, startWeightKg: 80, startDate: '2026-01-01', schedule: { wake: '07:00', bed: '23:00' } }, alarms: { wake: { on: true, time: '07:00' } } });
  store.setWake(st, '06:15');
  assert.equal(toHHMM(daySchedule(st.profile).wake), '06:15', 'Your day');
  assert.equal(st.alarms.wake.list[0].time, '07:00', 'the wake-up alarm is set on its own');
  assert.equal(toHHMM(alarmTimes(st).wake), '07:00');
  assert.equal(st.reminders.morning, '06:30', 'an untouched morning reminder follows');
  st.reminders.morning = '09:00';
  store.setWake(st, '06:45');
  assert.equal(st.reminders.morning, '09:00', 'a reminder you set yourself stays');
});

test('cardio done: how hard it felt counts, older entries count as planned', async () => {
  const { creditedMinutes } = await import('../js/engine/workouts.js');
  const store = await import('../js/store.js');
  assert.equal(creditedMinutes({ kind: 'cardio', mode: 'walk', minutes: 30 }), 30);
  assert.equal(creditedMinutes({ kind: 'cardio', mode: 'walk', minutes: 30, intensity: 'vigorous' }), 60);
  assert.equal(creditedMinutes({ kind: 'cardio', mode: 'walk', minutes: 30, intensity: 'easy' }), 15);
  const st = store.sanitize({ workouts: { log: { '2026-03-01': [{ kind: 'cardio', mode: 'walk', minutes: 30, intensity: 'vigorous' }, { kind: 'cardio', mode: 'walk', minutes: 20, intensity: 'silly' }] } } });
  assert.equal(st.workouts.log['2026-03-01'][0].intensity, 'vigorous');
  assert.equal(st.workouts.log['2026-03-01'][1].intensity, undefined);
});

test('activity search: everyday words find the right activities', async () => {
  const { HOBBIES, searchHobbies, hobbyByName } = await import('../js/data/hobbies.js');
  const { CARDIO } = await import('../js/data/exercises.js');
  assert.equal(CARDIO.cardio.label, 'Cardio', 'plain cardio can be logged and planned');
  assert.equal(new Set(HOBBIES.map((h) => h.name)).size, HOBBIES.length, 'unique names');
  assert.equal(searchHobbies('cardio')[0].name, 'Cardio', 'plain Cardio comes first');
  assert.equal(hobbyByName('cardio').name, 'Cardio');
  assert.ok(searchHobbies('cardio', 20).some((h) => h.name === 'Elliptical trainer'), 'cardio also finds machines');
  assert.deepEqual(searchHobbies('cardio hard').map((h) => h.name), ['Cardio (hard)']);
  assert.ok(searchHobbies('cross trainer').some((h) => h.name === 'Elliptical trainer'));
  assert.ok(searchHobbies('strength', 3).some((h) => h.name === 'Weights at the gym'));
  assert.equal(searchHobbies('walking')[0].name, 'Walking');
  assert.deepEqual(searchHobbies('x'), []);
});

test('re-planning: moves put a planned item on another day; emptied days rest', async () => {
  const { applyMoves, itemKey } = await import('../js/engine/workouts.js');
  const week = [0, 1, 2, 3, 4, 5, 6].map((d) => ({ day: d, items: d === 0 ? [{ kind: 'strength', variant: 'A' }] : d === 2 ? [{ kind: 'activity', id: 'pad', name: 'Padel' }] : [{ kind: 'rest' }] }));
  const out = applyMoves(week, [{ key: 'strength:A', from: 0, to: 1 }, { key: 'activity:pad', from: 2, to: 2 }]);
  assert.equal(out[0].items[0].kind, 'rest');
  assert.equal(itemKey(out[1].items[0]), 'strength:A');
  assert.equal(out[1].items[0].from, 0);
  assert.equal(itemKey(out[2].items[0]), 'activity:pad', 'a move to the same day changes nothing');
  assert.equal(applyMoves(week, [{ key: 'cardio:walk', from: 3, to: 4 }])[4].items[0].kind, 'rest', 'unknown item ignored');
  assert.equal(applyMoves(week, []), week);
});

test('evening planning: the wind-down alarm opens Plan tomorrow; else an evening reminder (until planned)', async () => {
  const { alarmSpecs } = await import('../js/engine/alarms.js');
  const { buildReminders } = await import('../js/engine/reminders.js');
  const base = { profile: { startDate: '2026-11-01', schedule: { wake: '07:00', bed: '23:00' } }, prefs: { mealsPerDay: 4 } };
  const wind = alarmSpecs({ ...base, alarms: { wind: { on: true } } }).find((a) => a.id === 'wind');
  assert.equal(wind.route, '#/plan');
  const now = new Date(2026, 10, 26, 12, 0);
  const plans = (st) => buildReminders({ ...st, reminders: { enabled: true } }, now, { days: 2 }).filter((r) => r.route === '#/plan');
  const off = plans(base);
  assert.equal(off.length, 2);
  assert.equal(off[0].at.getHours(), 22); // an hour before bed
  assert.equal(plans({ ...base, alarms: { wind: { on: true } } }).length, 0, 'the wind-down alarm does it instead');
  assert.equal(plans({ ...base, flags: { planned: '2026-11-27' } }).length, 1, 'tonight already planned');
});

test('food picker never pushes trigger foods, but every food stays searchable', async () => {
  const { SHOWN_SIDES, SIDES, searchFoods } = await import('../js/data/fooddb.js');
  const shown = SHOWN_SIDES.map((x) => x.name.toLowerCase()).join(' | ');
  for (const w of ['fries', 'onion rings', 'mozzarella', 'soft drink', 'beer', 'wine', 'dessert', 'ice cream', 'mayonnaise', 'béarnaise']) assert.ok(!shown.includes(w), `${w} shown by default`);
  for (const q of ['fries', 'beer', 'dessert', 'pizza', 'chocolate', 'crisps', 'wine', 'ice cream']) assert.ok(searchFoods(q).length, `${q} not searchable`);
  assert.ok(SIDES.length > SHOWN_SIDES.length);
});

test('repeating calendar events: daily, weekly days, every 2 weeks, monthly, until, skip', async () => {
  const { occursOn, expand, repeatLabel } = await import('../js/engine/recur.js');
  const base = { id: 'w', title: 'Walk', date: '2026-11-23', time: '07:30' }; // a Monday
  assert.ok(occursOn(base, '2026-11-23') && !occursOn(base, '2026-11-24'));
  const daily = { ...base, repeat: { freq: 'daily' } };
  assert.ok(occursOn(daily, '2027-01-05') && !occursOn(daily, '2026-11-22'));
  const weekly = { ...base, repeat: { freq: 'weekly', days: [0, 2] } }; // Mon + Wed
  assert.deepEqual(expand([weekly], '2026-11-23', '2026-12-06').map((e) => e.date), ['2026-11-23', '2026-11-25', '2026-11-30', '2026-12-02']);
  const bi = { ...base, repeat: { freq: 'biweekly' } };
  assert.deepEqual(expand([bi], '2026-11-23', '2026-12-21').map((e) => e.date), ['2026-11-23', '2026-12-07', '2026-12-21']);
  const monthly = { ...base, date: '2026-01-31', repeat: { freq: 'monthly' } };
  assert.ok(occursOn(monthly, '2026-02-28') && occursOn(monthly, '2026-03-31') && !occursOn(monthly, '2026-03-30'));
  const until = { ...daily, repeat: { freq: 'daily', until: '2026-11-25' } };
  assert.equal(expand([until], '2026-11-20', '2026-12-31').length, 3);
  const skipped = { ...daily, skip: ['2026-11-24'] };
  assert.deepEqual(expand([skipped], '2026-11-23', '2026-11-25').map((e) => e.date), ['2026-11-23', '2026-11-25']);
  assert.equal(expand([weekly], '2026-11-25', '2026-11-25')[0].series, 'w');
  assert.equal(repeatLabel(weekly.repeat), 'Every week on Mon, Wed');
});

test('wake-up alarms: several, each with its own days; one-time alarms and skipping the next one', async () => {
  const { alarmsOf, alarmSpecs, wakeAlarmOn, nextWake, nextDate, onceDate } = await import('../js/engine/alarms.js');
  const { sanitize, emptyState } = await import('../js/store.js');
  const now = new Date('2026-11-29T20:00'); // a Sunday evening
  const profile = { schedule: { wake: '08:00', bed: '23:00' } };
  const list = [
    { id: 'a', time: '08:00', days: [0, 1, 2, 3, 4], on: true },
    { id: 'b', time: '09:00', days: [5], on: true },
    { id: 'c', time: '10:00', days: [6], on: true },
    { id: 'd', time: '06:00', days: [0], on: false }, // switched off: never rings
  ];
  const st = { profile, prefs: { mealsPerDay: 3 }, alarms: { wake: { list } } };
  assert.equal(wakeAlarmOn(st, '2026-11-30', now), 8 * 60, 'Monday');
  assert.equal(wakeAlarmOn(st, '2026-12-05', now), 9 * 60, 'Saturday');
  assert.equal(wakeAlarmOn(st, '2026-12-06', now), 10 * 60, 'Sunday');
  assert.deepEqual(nextWake(st, now), { date: '2026-11-30', time: 480, id: 'a' });
  const specs = alarmSpecs(st, now);
  assert.deepEqual(specs.map((x) => [x.id, x.hour, x.days.join('')]), [['wake_a', 8, '01234'], ['wake_b', 9, '5'], ['wake_c', 10, '6']]);
  assert.ok(specs.every((x) => x.kind === 'wake' && x.route === '#/wake'));

  // Skip the next one: Monday is left out, Tuesday is next; a skip in the past is forgotten
  const skipped = { ...st, alarms: { wake: { list: [{ ...list[0], skip: nextDate(alarmsOf(st, now).wake.list[0], now) }] } } };
  assert.equal(wakeAlarmOn(skipped, '2026-11-30', now), null);
  assert.equal(nextWake(skipped, now).date, '2026-12-01');
  assert.deepEqual(alarmSpecs(skipped, now)[0].skip, ['2026-11-30']);
  assert.equal(alarmsOf(skipped, new Date('2026-12-01T12:00')).wake.list[0].skip, null);

  // One-time alarm (no days): rings on its date, then counts as off
  assert.equal(onceDate('07:30', now), '2026-11-30');
  assert.equal(onceDate('21:30', now), '2026-11-29');
  const once = { ...st, alarms: { wake: { list: [{ id: 'x', time: '07:30', days: [], date: '2026-11-30', on: true }] } } };
  const spec = alarmSpecs(once, now)[0];
  assert.equal(spec.only, '2026-11-30');
  assert.equal(spec.days.length, 7);
  assert.equal(alarmsOf(once, now).wake.on, true);
  assert.equal(alarmsOf(once, new Date('2026-11-30T07:31')).wake.on, false, 'after it has rung');
  assert.deepEqual(alarmSpecs(once, new Date('2026-11-30T07:31')), []);

  // Saved state: the list survives cleaning; junk is dropped; older app versions still see the first alarm
  const clean = sanitize({ ...emptyState(), profile: { ...emptyState().profile, schedule: { wake: '08:00', bed: '23:00' } }, alarms: { wake: { list: [...list, { id: '<b>', time: 'x', days: [9], date: '2026-11-30', on: 1 }, null], style: 'ring' }, quiet: { on: false, free: 9999 } } });
  assert.equal(clean.alarms.wake.list.length, 5);
  assert.deepEqual(clean.alarms.wake.list[0], list[0]);
  assert.match(clean.alarms.wake.list[4].id, /^[a-z0-9]+$/);
  assert.equal(clean.alarms.wake.list[4].time, '08:00');
  assert.equal(clean.alarms.wake.time, '08:00');
  assert.deepEqual(clean.alarms.wake.days, [0, 1, 2, 3, 4]);
  assert.deepEqual(clean.alarms.quiet, { on: false, free: 480 });
});

test('quiet until you’re up: meal chimes and reminders wait for that morning’s alarm', async () => {
  const { alarmSpecs, mealChimesOn, quietOn, morningOn } = await import('../js/engine/alarms.js');
  const { buildReminders } = await import('../js/engine/reminders.js');
  const now = new Date('2026-11-29T20:00'); // Sunday evening
  const profile = { schedule: { wake: '08:00', bed: '23:00' } }; // breakfast 08:30, lunch 13:15, dinner 20:00
  const prefs = { mealsPerDay: 3 };
  const weekdays = { id: 'a', time: '08:00', days: [0, 1, 2, 3, 4], on: true };
  const sat10 = { id: 'b', time: '10:00', days: [5], on: true };
  const st = { profile, prefs, alarms: { wake: { list: [weekdays, sat10] }, meals: { on: true } } };
  const hhmm = (x) => `${String(x.hour).padStart(2, '0')}:${String(x.minute).padStart(2, '0')}`;
  const by = Object.fromEntries(alarmSpecs(st, now).map((x) => [x.id, x]));
  // Weekdays as planned; Saturday's alarm is 10:00 so breakfast (08:30) rings at 10:30 instead;
  // Sunday has no alarm: quiet until two hours after the usual wake time, then breakfast
  assert.equal(hhmm(by.meal_breakfast), '08:30');
  assert.deepEqual(by.meal_breakfast.days, [0, 1, 2, 3, 4]);
  assert.equal(hhmm(by.meal_breakfast_1030), '10:30');
  assert.deepEqual(by.meal_breakfast_1030.days, [5, 6]);
  assert.deepEqual(by.meal_lunch.days, [0, 1, 2, 3, 4, 5, 6]);
  // Nothing at all rings before the first alarm of any day
  for (let i = 0; i < 7; i++) {
    const m = morningOn(st, `2026-1${i < 1 ? '1-30' : `2-0${i}`}`, now);
    for (const r of m.meals) assert.ok(r.time == null || r.time >= m.until, JSON.stringify(m));
  }

  // The lie-in length is yours to choose; 0 = your usual wake time
  const short = { ...st, alarms: { ...st.alarms, quiet: { on: true, free: 0 } } };
  assert.deepEqual(alarmSpecs(short, now).find((x) => x.id === 'meal_breakfast').days, [0, 1, 2, 3, 4, 6]);
  // Switched off: every chime at its planned time, every day
  const off = { ...st, alarms: { ...st.alarms, quiet: { on: false } } };
  assert.deepEqual(alarmSpecs(off, now).filter((x) => x.kind === 'meal').map((x) => [x.id, x.days.length]), [['meal_breakfast', 7], ['meal_lunch', 7], ['meal_dinner', 7]]);
  // Never used the alarm clock: nothing changes
  assert.equal(quietOn({ profile, prefs, alarms: { meals: { on: true } } }, '2026-11-30', now), null);
  assert.deepEqual(alarmSpecs({ profile, prefs, alarms: { meals: { on: true } } }, now).map((x) => x.days.length), [7, 7, 7]);

  // A very late alarm: lunch is the meal you get up to, breakfast is dropped; a meal too close to the next is dropped
  const late = { ...st, alarms: { ...st.alarms, wake: { list: [{ id: 'l', time: '13:30', days: [0], on: true }] } } };
  assert.deepEqual(mealChimesOn(late, '2026-11-30', now).map((r) => r.time), [null, 14 * 60, 20 * 60]);
  const tight = { ...st, alarms: { ...st.alarms, wake: { list: [{ id: 'l', time: '12:30', days: [0], on: true }] } } };
  assert.deepEqual(mealChimesOn(tight, '2026-11-30', now).map((r) => r.time), [null, 13 * 60 + 15, 20 * 60]);

  // One-off changes bind to their date: a one-time 11:00 alarm on Tuesday, weekday alarm skipped that day
  const odd = { ...st, alarms: { ...st.alarms, wake: { list: [{ ...weekdays, skip: '2026-12-01' }, sat10, { id: 'o', time: '11:00', days: [], date: '2026-12-01', on: true }] } } };
  const o = Object.fromEntries(alarmSpecs(odd, now).map((x) => [x.id, x]));
  assert.deepEqual(o.meal_breakfast.skip, ['2026-12-01']);
  assert.deepEqual(o.meal_breakfast.days, [0, 1, 2, 3, 4], 'the weekly pattern is untouched');
  assert.equal(o['meal_breakfast@2026-12-01'].only, '2026-12-01');
  assert.equal(hhmm(o['meal_breakfast@2026-12-01']), '11:30');
  assert.equal(o.wake_o.only, '2026-12-01');

  // Reminders: Saturday's morning nudge (08:15) and breakfast log nudge wait for the 10:00 alarm
  const sr = { ...st, reminders: { enabled: true, morning: '08:15' } };
  const rs = buildReminders(sr, now, { habitsOnly: true });
  const on = (date) => rs.filter((r) => r.at.getFullYear() === 2026 && `${r.at.getMonth() + 1}-${r.at.getDate()}` === date);
  const t = (r) => `${String(r.at.getHours()).padStart(2, '0')}:${String(r.at.getMinutes()).padStart(2, '0')}`;
  assert.equal(t(on('11-30')[0]), '08:15', 'Monday: after the 08:00 alarm, as set');
  assert.equal(t(on('12-5')[0]), '10:10', 'Saturday: ten minutes after the 10:00 alarm');
  assert.ok(on('12-5').every((r) => r.at.getHours() >= 10));
  assert.ok(on('12-6').every((r) => r.at.getHours() >= 10), 'Sunday lie-in');
});

test('plan tomorrow: the day you plan, its own meal times, and what there is to get ready', async () => {
  const { planDate, mealTimesOn, timeChanged, dayPlan, howOf, howChoices, mealNote, prepTasks, planStreak } = await import('../js/engine/prep.js');
  const { mealTimes } = await import('../js/engine/schedule.js');
  const profile = { schedule: { wake: '07:00', bed: '23:00' } };
  // In the evening you plan tomorrow; after midnight, still up, you plan the day that has just begun
  assert.equal(planDate(profile, new Date(2026, 10, 29, 21, 30)), '2026-11-30');
  assert.equal(planDate(profile, new Date(2026, 10, 30, 0, 40)), '2026-11-30');
  assert.equal(planDate(profile, new Date(2026, 10, 30, 7, 30)), '2026-12-01', 'once you’re up, it is tomorrow again');
  assert.equal(planDate({ schedule: { wake: '09:00', bed: '03:30' } }, new Date(2026, 10, 30, 4, 15)), '2026-11-30', 'a night owl is still planning at 04:15');
  assert.equal(planDate({ schedule: { wake: '03:00', bed: '19:00' } }, new Date(2026, 10, 30, 3, 30)), '2026-12-01', 'an early riser is already up');

  // Meal times: your usual ones, except where you chose a time for that one day
  const slots = ['breakfast', 'lunch', 'snack', 'dinner'];
  const usual = mealTimes(profile, slots);
  const st = { profile, mealTimes: { '2026-11-30': { lunch: '13:30', snack: 'nope' } }, dayPlans: { '2026-11-30': { how: { lunch: 'packed', dinner: 'out', snack: 'out', breakfast: 'bogus' }, mindful: { dinner: 'Stop when I’m comfortably full.' }, prep: { 'meal:lunch:pack': true } } } };
  const t = mealTimesOn(st, '2026-11-30', slots);
  assert.equal(t.lunch, 13 * 60 + 30);
  assert.equal(t.breakfast, usual.breakfast);
  assert.equal(t.snack, usual.snack, 'a time that isn’t a time is ignored');
  assert.deepEqual(mealTimesOn(st, '2026-12-01', slots), usual, 'only that day changes');
  assert.ok(timeChanged(st, '2026-11-30', 'lunch') && !timeChanged(st, '2026-11-30', 'dinner'));
  // A time for every Monday ("lunch at 13:00 on Mondays") is the usual one that day; the one date still wins
  const mondays = { ...st, prefs: { mealTimesByDay: { 0: { lunch: '13:00', dinner: '19:00' } } } };
  assert.equal(mealTimesOn(mondays, '2026-11-30', slots).lunch, 13 * 60 + 30);
  assert.equal(mealTimesOn(mondays, '2026-11-30', slots).dinner, 19 * 60);
  assert.equal(mealTimesOn(mondays, '2026-11-30', slots, { oneOff: false }).lunch, 13 * 60, 'the weekly pattern leaves the one date out');
  assert.equal(mealTimesOn(mondays, '2026-12-07', slots).lunch, 13 * 60, 'the Monday after');
  assert.equal(mealTimesOn(mondays, '2026-12-01', slots).lunch, usual.lunch, 'Tuesday is untouched');
  // After midnight belongs to the night, for people whose day runs past it
  const owl = { profile: { schedule: { wake: '10:00', bed: '02:00' } }, mealTimes: { '2026-11-30': { dinner: '00:30' } } };
  assert.equal(mealTimesOn(owl, '2026-11-30', slots).dinner, 1440 + 30);

  // How you'll eat: at home unless you said otherwise; a snack is at home or taken along
  assert.equal(howOf(st, '2026-11-30', 'lunch'), 'packed');
  assert.equal(howOf(st, '2026-11-30', 'breakfast'), 'home', 'an unknown choice is ignored');
  assert.equal(howOf(st, '2026-11-30', 'snack'), 'home', 'a snack can’t be “eating out”');
  assert.equal(howOf(st, '2026-12-01', 'lunch'), 'home');
  assert.deepEqual(howChoices('snack2'), ['home', 'packed']);
  assert.match(mealNote(st, '2026-11-30', 'dinner'), /eating out\. Your intention: Stop when I’m comfortably full\.$/);
  assert.match(mealNote(st, '2026-11-30', 'lunch'), /lunchbox/);
  assert.equal(mealNote(st, '2026-11-30', 'breakfast'), '');

  // The reminders follow from the choices: pack the lunchbox, bag by the fridge, look at the menu
  const meals = [{ slot: 'breakfast', label: 'Breakfast', name: 'Oats', minutes: 5 }, { slot: 'lunch', label: 'Lunch', name: 'Greek salad', minutes: 15 }, { slot: 'dinner', label: 'Dinner', name: 'Fajitas', minutes: 20 }];
  const moves = [{ key: 'strength:A', kind: 'strength', name: 'Strength session A', time: '07:15', place: '' }, { key: 'activity:act0', kind: 'activity', name: 'Squash', time: '18:00', place: 'the club' }];
  const tasks = prepTasks(dayPlan(st, '2026-11-30'), { meals, moves, equipment: ['dumbbells'] });
  const ids = tasks.map((x) => x.id);
  assert.deepEqual(ids, ['meal:lunch:pack', 'meal:dinner:menu', 'meal:bag', 'move:strength:A:clothes', 'move:strength:A:kit', 'move:activity:act0:bag']);
  assert.match(tasks[0].text, /Pack your lunchbox: Greek salad/);
  assert.match(tasks[2].text, /bag next to the fridge/);
  assert.ok(tasks[0].done && !tasks[1].done, 'what you ticked stays ticked');
  assert.match(tasks[3].hint, /bed/, 'a morning session: clothes by the bed');
  assert.match(tasks[4].text, /dumbbells/);
  assert.match(tasks[5].text, /Squash/);
  // What has to leave the house with you the next morning
  assert.deepEqual(tasks.filter((x) => x.take).map((x) => x.take), ['Your lunchbox: Greek salad', 'Your bag for Squash']);
  // A rest day at home: nothing to prepare
  assert.deepEqual(prepTasks(dayPlan({}, '2026-11-30'), { meals, moves: [] }), []);
  // An evening session is laid out where you'll see it when you get home; a gym session means a bag
  assert.match(prepTasks(dayPlan({}, 'x'), { moves: [{ key: 'strength:B', kind: 'strength', name: 'B', time: '18:00' }] })[0].hint, /get home/);
  assert.deepEqual(prepTasks(dayPlan({}, 'x'), { moves: [{ key: 'strength:B', kind: 'strength', name: 'B', time: '18:00', place: 'Gym' }] }).map((x) => x.id), ['move:strength:B:bag']);
  assert.match(prepTasks(dayPlan({}, 'x'), { moves: [{ key: 'cardio:swim', kind: 'cardio', mode: 'swim', name: 'Swim' }] })[0].text, /swim bag/);
  assert.match(prepTasks(dayPlan({}, 'x'), { moves: [{ key: 'cardio:walk', kind: 'cardio', mode: 'walk', name: 'Walk' }] })[0].text, /shoes by the door/);
  assert.match(prepTasks(dayPlan({}, 'x'), { moves: [{ key: 'ev_1', kind: 'event', evKind: 'outdoors', name: 'Hike' }] })[0].text, /Pack for Hike/);

  // Evenings in a row
  assert.equal(planStreak({ '2026-11-27': 'x', '2026-11-28': 'x', '2026-11-29': 'x' }, '2026-11-29'), 3);
  assert.equal(planStreak({ '2026-11-27': 'x', '2026-11-28': 'x' }, '2026-11-29'), 2, 'tonight not planned yet doesn’t break it');
  assert.equal(planStreak({ '2026-11-26': 'x' }, '2026-11-29'), 0);
  assert.equal(planStreak(null, '2026-11-29'), 0);
});

test('meal alarms: honest wording, “Log it” opens the meal’s log, and they follow the day you planned', async () => {
  const { alarmSpecs, mealAlarmText, mealLogRoute, mealChimesOn } = await import('../js/engine/alarms.js');
  const { buildReminders } = await import('../js/engine/reminders.js');
  const { planWeek } = await import('../js/engine/meals.js');
  const now = new Date('2026-11-29T20:30'); // Sunday evening
  const profile = { ...woman, startDate: '2026-11-01', schedule: { wake: '07:00', bed: '23:00' } }; // breakfast 07:30, lunch 12:45, dinner 20:00
  const prefs = { mealsPerDay: 3 };
  const base = { profile, prefs, alarms: { meals: { on: true, snacks: true }, wind: { on: true } } };
  const hhmm = (x) => `${String(x.hour).padStart(2, '0')}:${String(x.minute).padStart(2, '0')}`;
  const specs = alarmSpecs(base, now);
  const meals = specs.filter((x) => x.kind === 'meal');
  assert.equal(meals.length, 3);
  for (const m of meals) {
    // The app hasn't cooked anything: no alarm claims the meal is ready
    assert.doesNotMatch(`${m.label} ${m.body}`, /ready in|is ready/i);
    assert.equal(m.action, 'Log it');
    assert.match(m.route, /^#\/today\/log\/(breakfast|lunch|dinner)$/);
    assert.match(m.body, /log/i);
  }
  assert.equal(specs.find((x) => x.id === 'meal_lunch').label, 'Time for lunch');
  assert.match(specs.find((x) => x.id === 'meal_lunch').body, /How do you feel about lunch right now\?/);
  assert.equal(mealAlarmText('snack').label, 'Time for a snack');
  assert.equal(mealLogRoute('snack2'), '#/today/log/snack2');
  // Winding down leads to the plan; bedtime leads nowhere, so it has no action
  const wind = specs.find((x) => x.id === 'wind');
  assert.equal(wind.action, 'Plan tomorrow');
  assert.equal(wind.route, '#/plan');
  assert.match(wind.body, /Plan tomorrow/);
  assert.equal(alarmSpecs({ ...base, alarms: { bed: { on: true } } }, now).find((x) => x.id === 'bed').action, undefined);

  // Tomorrow planned with lunch at 13:30 from a lunchbox and dinner out: that day gets its own alarms
  const planned = { ...base, mealTimes: { '2026-11-30': { lunch: '13:30' } }, dayPlans: { '2026-11-30': { how: { lunch: 'packed', dinner: 'out' }, mindful: { dinner: 'Fork down between bites' } } } };
  const by = Object.fromEntries(alarmSpecs(planned, now).map((x) => [x.id, x]));
  assert.equal(hhmm(by.meal_lunch), '12:45', 'the weekly lunch alarm keeps its time');
  assert.deepEqual(by.meal_lunch.skip, ['2026-11-30'], '…and sits that one day out');
  assert.equal(by['meal_lunch@2026-11-30'].only, '2026-11-30');
  assert.equal(hhmm(by['meal_lunch@2026-11-30']), '13:30');
  assert.match(by['meal_lunch@2026-11-30'].body, /^You packed a lunchbox for this one\. Sit down/);
  assert.match(by['meal_dinner@2026-11-30'].body, /Your intention: Fork down between bites\./);
  assert.equal(hhmm(by['meal_breakfast@2026-11-30']), '07:30', 'the rest of that day rings as usual');
  assert.equal(by['meal_lunch@2026-11-30'].route, '#/today/log/lunch');
  assert.deepEqual(mealChimesOn(planned, '2026-12-01', now).map((r) => r.time), [7 * 60 + 30, 12 * 60 + 45, 20 * 60], 'the day after is untouched');
  // A meal moved on certain weekdays ("lunch at 14:00 on Saturdays") rings then on those days, every week
  const sat = Object.fromEntries(alarmSpecs({ ...base, prefs: { ...prefs, mealTimesByDay: { 5: { lunch: '14:00' } } } }, now).map((x) => [x.id, x]));
  assert.deepEqual(sat.meal_lunch.days, [0, 1, 2, 3, 4, 6]);
  assert.deepEqual(sat.meal_lunch_1400.days, [5]);
  assert.equal(hhmm(sat.meal_lunch_1400), '14:00');
  assert.equal(sat.meal_lunch.skip, undefined, 'a weekly change needs no dated alarms');
  // With a later alarm that morning, the quiet rule still holds for the planned times
  const lieIn = { ...planned, alarms: { ...planned.alarms, wake: { list: [{ id: 'x', time: '09:00', days: [], date: '2026-11-30', on: true }] } } };
  assert.deepEqual(mealChimesOn(lieIn, '2026-11-30', now).map((r) => r.time), [9 * 60 + 30, 13 * 60 + 30, 20 * 60]);

  // Reminders: the nudge to log follows the planned time and opens the log; the morning remembers the lunchbox
  const wk = '2026-11-30';
  const withPlan = { ...planned, plans: { [wk]: { days: planWeek(dailyTargets(profile), { ...prefs, diet: 'omnivore', allergies: [], dislikes: [], variety: 'medium', budget: 'normal', maxMinutesWeekday: 30, maxMinutesWeekend: 45, favorites: [], blockedRecipes: [], seed: 0 }, wk) } }, reminders: { enabled: true } };
  const rs = buildReminders(withPlan, now, { days: 3 });
  const on = (d, re) => rs.find((r) => r.at.getDate() === d && re.test(r.title));
  const at = (r) => `${String(r.at.getHours()).padStart(2, '0')}:${String(r.at.getMinutes()).padStart(2, '0')}`;
  assert.equal(at(on(30, /^Lunch/)), '14:15', '45 minutes after the planned 13:30');
  assert.equal(on(30, /^Lunch/).route, '#/today/log/lunch');
  assert.equal(at(on(1, /^Lunch/)), '13:30', 'the next day: 45 minutes after the usual 12:45');
  assert.match(on(30, /^Dinner/).body, /You planned to eat out/);
  assert.match(on(30, /^Good morning/).body, /packed food is in the fridge/);
  assert.doesNotMatch(on(1, /^Good morning/).body, /packed/);
});

test('tomorrow’s wake-up: one morning changes, your regular alarms stay as they are', async () => {
  const { wakeListFor, wakePlanOn, wakeAlarmOn, alarmSpecs } = await import('../js/engine/alarms.js');
  const { sanitize, emptyState } = await import('../js/store.js');
  const now = new Date('2026-11-29T21:00'); // Sunday evening; tomorrow is Monday 30 Nov
  const profile = { schedule: { wake: '07:00', bed: '23:00' } };
  const weekdays = { id: 'w1', time: '06:45', days: [0, 1, 2, 3, 4], on: true };
  const backup = { id: 'w2', time: '07:00', days: [0, 1, 2, 3, 4], on: true };
  const st = (list) => ({ profile, alarms: { wake: { list } } });
  const mon = '2026-11-30';
  assert.deepEqual(wakePlanOn(st([weekdays]), mon, now), { time: 6 * 60 + 45, usual: 6 * 60 + 45, changed: false });
  assert.deepEqual(wakePlanOn(st([]), mon, now), { time: null, usual: null, changed: false });

  // An earlier start tomorrow: the weekday alarm sits Monday out, a one-time alarm rings instead
  const early = wakeListFor(st([weekdays, backup]), mon, '05:30', now);
  assert.deepEqual(early.map((w) => [w.id, w.time, w.skip || w.date || '']), [['w1', '06:45', mon], ['w2', '07:00', mon], ['p1', '05:30', mon]]);
  assert.equal(wakeAlarmOn(st(early), mon, now), 5 * 60 + 30);
  assert.equal(wakeAlarmOn(st(early), '2026-12-01', now), 6 * 60 + 45, 'Tuesday is back to normal');
  assert.deepEqual(wakePlanOn(st(early), mon, now), { time: 5 * 60 + 30, usual: 6 * 60 + 45, changed: true });
  const spec = alarmSpecs(st(early), now).find((x) => x.id === 'wake_p1');
  assert.equal(spec.only, mon);
  assert.equal(`${spec.hour}:${spec.minute}`, '5:30');
  // Changing your mind replaces it rather than stacking alarms
  const again = wakeListFor(st(early), mon, '06:00', now);
  assert.deepEqual(again.filter((w) => !w.days.length).map((w) => [w.id, w.time]), [['p1', '06:00']]);
  // Choosing the time a regular alarm already has: no extra alarm, nothing skipped
  const same = wakeListFor(st(early), mon, '06:45', now);
  assert.deepEqual(same.map((w) => [w.id, w.skip || '']), [['w1', ''], ['w2', '']]);
  // No alarm tomorrow, then back to usual
  const none = wakeListFor(st([weekdays]), mon, null, now);
  assert.equal(wakeAlarmOn(st(none), mon, now), null);
  assert.deepEqual(wakePlanOn(st(none), mon, now), { time: null, usual: 6 * 60 + 45, changed: true });
  assert.equal(wakeAlarmOn(st(wakeListFor(st(none), mon, 'usual', now)), mon, now), 6 * 60 + 45);
  assert.deepEqual(wakeListFor(st(early), mon, 'usual', now).map((w) => w.id), ['w1', 'w2']);
  // A day with no regular alarm (Saturday): planning adds a one-time one
  const sat = wakeListFor(st([weekdays]), '2026-12-05', '09:00', now);
  assert.deepEqual(sat.map((w) => [w.id, w.skip || w.date || '']), [['w1', ''], ['p1', '2026-12-05']]);
  // One-time alarms from earlier evenings that have rung are cleared away; your own one-time alarms are kept
  const stale = st([weekdays, { id: 'p1', time: '05:30', days: [], on: true, date: '2026-11-27' }, { id: 'w3', time: '09:00', days: [], on: true, date: '2026-12-06' }]);
  assert.deepEqual(wakeListFor(stale, mon, '06:00', now).map((w) => w.id), ['w1', 'w3', 'p1']);
  // A full list: no room for another alarm
  const full = st(Array.from({ length: 12 }, (_, i) => ({ id: `w${i + 1}`, time: '06:00', days: [5], on: true })));
  assert.equal(wakeListFor(full, mon, '07:00', now), null);
  // The saved shape survives a round trip through storage
  const clean = sanitize({ ...emptyState(), profile: { ...woman, schedule: profile.schedule }, alarms: { wake: { list: early } } });
  assert.deepEqual(clean.alarms.wake.list.map((w) => [w.id, w.time, w.skip || w.date || '']), [['w1', '06:45', mon], ['w2', '07:00', mon], ['p1', '05:30', mon]]);
});

test('planning tomorrow earns XP once per evening; saved plans are checked like any other input', async () => {
  const { dayAwards, summary, XP, clearDayCache } = await import('../js/engine/game.js');
  const { sanitize, emptyState } = await import('../js/store.js');
  clearDayCache();
  const s = { ...emptyState(), profile: { ...woman, startDate: '2026-11-01' }, planned: { '2026-11-28': '2026-11-29', '2026-11-29': '2026-11-30' } };
  const a = dayAwards(s, '2026-11-29').filter((x) => x.kind === 'plan');
  assert.deepEqual(a.map((x) => [x.key, x.xp]), [['plan:2026-11-29', XP.plan]]);
  assert.equal(dayAwards(s, '2026-11-27').filter((x) => x.kind === 'plan').length, 0);
  assert.equal(summary(s, '2026-11-29').stats.plans, 2);
  const week = { ...s, planned: Object.fromEntries(Array.from({ length: 7 }, (_, i) => [addDays('2026-11-20', i), addDays('2026-11-21', i)])) };
  assert.ok(summary(week, '2026-11-29').badges.includes('plan_7'));
  clearDayCache();

  // A backup file is untrusted: only real slots, times, choices and ticks survive
  const dirty = sanitize({ ...emptyState(), profile: { ...woman }, planned: { '2026-11-29': '2026-11-30', nope: 'x', '2026-11-28': 5 }, dayPlans: {
    '2026-11-30': { times: { lunch: '13:30', dinner: '25:00', brunch: '11:00' }, how: { lunch: 'packed', dinner: 'takeaway', dessert: 'out' }, mindful: { dinner: `  ${'x'.repeat(300)}  `, lunch: 7 }, prep: { 'meal:lunch:pack': true, 'move:strength:A:clothes': 'yes', '<img src=x onerror=alert(1)>': true }, extra: 'dropped' },
    'not-a-date': { times: { lunch: '12:00' } },
    '2026-12-01': 'nonsense',
  } });
  assert.deepEqual(dirty.planned, { '2026-11-29': '2026-11-30' });
  assert.deepEqual(Object.keys(dirty.dayPlans), ['2026-11-30']);
  const p = dirty.dayPlans['2026-11-30'];
  // (One build kept a day's moved meal times inside its plan: they join the other moved times.)
  assert.equal(p.times, undefined);
  assert.deepEqual(dirty.mealTimes, { '2026-11-30': { lunch: '13:30' } });
  assert.deepEqual(p.how, { lunch: 'packed' });
  assert.equal(p.mindful.dinner.length, 120);
  assert.equal(p.mindful.lunch, undefined);
  assert.deepEqual(p.prep, { 'meal:lunch:pack': true });
  assert.equal(p.extra, undefined);
  // Only the last three weeks of evening plans are kept
  const many = sanitize({ ...emptyState(), dayPlans: Object.fromEntries(Array.from({ length: 40 }, (_, i) => [addDays('2026-10-01', i), { how: { lunch: 'out' } }])) });
  assert.equal(Object.keys(many.dayPlans).length, 21);
  assert.equal(Object.keys(many.dayPlans).at(-1), addDays('2026-10-01', 39));
});

test('food search: USDA foods with real portions, your own foods first, British words work', async () => {
  const { searchFoods, foodById, nutritionOf, gramsOf, totalOf, describe, setOwnFoods, FOOD_COUNT } = await import('../js/data/fooddb.js');
  assert.ok(FOOD_COUNT > 3500, `only ${FOOD_COUNT} foods`);
  const kiwi = searchFoods('kiwi').find((x) => x.src === 'usda' && /green, raw/.test(x.name));
  assert.ok(kiwi, 'USDA kiwi found');
  assert.equal(kiwi.per100.kcal, 61);
  assert.ok(kiwi.units.some(([l]) => l === '1 fruit'), 'kiwi has a 1-fruit portion');
  // 150 g of kiwi = 1.5 × per 100 g
  const it = { id: kiwi.id, n: 150, u: 'g' };
  assert.equal(gramsOf(it), 150);
  assert.equal(Math.round(nutritionOf(it).kcal), 92);
  assert.equal(describe([it]), 'Kiwi, green, raw (150 g)');
  // A chosen household unit: 2 × 1 fruit
  const fruitU = kiwi.units.findIndex(([l]) => l === '1 fruit');
  assert.equal(gramsOf({ id: kiwi.id, n: 2, u: fruitU }), 2 * kiwi.units[fruitU][1]);
  // Plain portions still multiply like before
  assert.equal(totalOf([{ id: 'sausages_2', n: 1 }, { id: 'side_salad', n: 1 }]).kcal, 385);
  // British words find US names
  for (const q of ['aubergine', 'courgette', 'prawn']) assert.ok(searchFoods(q).length, `${q} finds nothing`);
  // Your own foods come first and round-trip by id
  setOwnFoods([{ id: 'food_abc', name: 'Kiwi smoothie from work', portion: '1 cup', kcal: 180, p: 4, c: 35, f: 1, fib: 3 }]);
  assert.equal(searchFoods('kiwi')[0].id, 'food_abc');
  assert.equal(foodById('food_abc').kcal, 180);
  setOwnFoods([]);
  assert.equal(foodById('food_abc'), undefined);
});

test('build it: a burrito adds up its parts; extra counts 1.5×; searching "chipotle" offers the builder', async () => {
  const { templateById, buildFood, matchTemplates } = await import('../js/data/builder.js');
  const t = templateById('burrito');
  const f = buildFood(t, { 'base.tortilla': 1, 'protein.chicken': 1, 'rice.white_rice': 1, 'extras.guac': 1.5 });
  assert.equal(f.kcal, 320 + 180 + 210 + Math.round(230 * 1.5));
  assert.ok(f.name.startsWith('Burrito with chicken, white rice, extra guacamole'), f.name);
  assert.ok(f.fib > 9);
  assert.deepEqual(matchTemplates('chipotle').map((x) => x.id), ['burrito']);
  assert.deepEqual(matchTemplates('subway').map((x) => x.id), ['sub']);
  const pizza = buildFood(templateById('pizza'), { 'slices.margherita': 3 });
  assert.equal(pizza.kcal, 600);
});

test('eating out: bowls, plates, sushi, soup, wok, kebab and breakfast as well as the counter meals', async () => {
  const { TEMPLATES, templateById, buildFood, matchTemplates, stepsOf } = await import('../js/data/builder.js');
  assert.deepEqual(TEMPLATES.map((t) => t.id), ['salad', 'poke', 'sushi', 'plate', 'soup', 'wok', 'kebab', 'breakfast', 'burrito', 'sub', 'burger', 'pizza'], 'bowls and plates come first, the counter meals after');
  for (const t of TEMPLATES) {
    assert.ok(t.name && t.emoji && t.tags && t.groups.length >= 2, `${t.id} is complete`);
    for (const g of t.groups) {
      assert.equal(new Set(g.parts.map((p) => p.id)).size, g.parts.length, `${t.id}.${g.id}: part ids are unique`);
      for (const p of g.parts) assert.ok(p.name && [p.kcal, p.p, p.c, p.f, p.fib].every((v) => Number.isFinite(v) && v >= 0) && p.kcal <= 700, `${t.id}.${g.id}.${p.id} has sane numbers`);
    }
    assert.ok(t.groups.flatMap((g) => g.parts).filter((p) => p.fib >= 2).length >= 2, `${t.id} has parts with fibre to choose`);
  }
  const poke = buildFood(templateById('poke'), { 'base.half': 1, 'protein.salmon': 1, 'toppings.edamame': 1, 'toppings.avocado': 1, 'sauce.soy': 1 });
  assert.equal(poke.name, 'Poke bowl with half rice, half salad, salmon, edamame, half avocado, soy sauce');
  assert.deepEqual([poke.kcal, poke.p, poke.fib], [540, 30, 10]);
  const sushi = buildFood(templateById('sushi'), { 'pieces.nigiri_salmon': 4, 'pieces.maki_veg': 6, 'side.miso': 1 });
  assert.equal(sushi.name, 'Sushi with 4× salmon nigiri, 6× small vegetable maki, miso soup');
  assert.equal(sushi.kcal, 4 * 50 + 6 * 25 + 40);
  assert.ok(stepsOf(templateById('sushi').groups[0]).includes(12), 'up to a dozen pieces of one kind');
  const plate = buildFood(templateById('plate'), { 'main.salmon': 1, 'carbs.boiled_potatoes': 1, 'veg.half_plate': 1, 'drink.water': 1 });
  assert.ok(plate.name.startsWith('Plate with salmon fillet, boiled potatoes, salad or raw veg'), plate.name);
  assert.equal(plate.kcal, 290 + 170 + 40);
  assert.equal(buildFood(templateById('soup'), { 'soup.lentil_soup': 1, 'bread.wholegrain': 1 }).name, 'Lentil soup, wholegrain bread (slice)', 'a soup lunch is just its parts');
  assert.equal(buildFood(templateById('kebab'), { 'base.salad_plate': 1, 'protein.chicken': 1, 'meze.hummus': 1 }).name, 'Salad plate with chicken kebab, hummus');
  assert.equal(buildFood(templateById('wok'), { 'base.brown_rice': 1, 'protein.tofu': 1, 'veg.veg': 1.5 }).name, 'Wok with brown rice, tofu, extra stir-fried vegetables');
  assert.equal(buildFood(templateById('breakfast'), {}).name, 'Breakfast or brunch', 'nothing picked yet: the kind of meal');
  for (const [q, id] of [['sushi', 'sushi'], ['poke', 'poke'], ['thai', 'wok'], ['falafel', 'kebab'], ['restaurant', 'plate'], ['brunch', 'breakfast'], ['minestrone', 'soup']]) assert.ok(matchTemplates(q).some((t) => t.id === id), `"${q}" offers ${id}`);
});

test('amounts: every common food has a weight, so one and a half — or any number of grams — can be logged', async () => {
  const { FOOD_DB, SIDES, WEIGHT_IDS, foodById, nutritionOf, gramsOf, totalOf, describe, amountLabel } = await import('../js/data/fooddb.js');
  const all = [...FOOD_DB, ...SIDES];
  assert.deepEqual(all.filter((x) => !(x.g > 0 && x.units?.length === 2 && x.per100)).map((x) => x.id), [], 'every food can be set in grams');
  assert.deepEqual(WEIGHT_IDS.filter((id) => !foodById(id)), [], 'no weight for a food that is gone');
  for (const x of all) {
    assert.ok(Math.abs((x.per100.kcal * x.g) / 100 - x.kcal) < 0.01, `${x.id}: a portion's weight gives the portion's calories`);
    if (x.approx && !x.ml && x.kcal > 0) assert.ok(x.per100.kcal >= 12 && x.per100.kcal <= 900, `${x.id}: ${Math.round(x.per100.kcal)} kcal per 100 g is not a believable weight`);
  }
  const kiwi = foodById('kiwi');
  assert.deepEqual([kiwi.portion, kiwi.g, kiwi.approx], ['1 fruit', 70, true]);
  // One and a half kiwis, and the same as a weight
  const oneAndHalf = { id: 'kiwi', n: 1.5, u: 0 };
  assert.equal(gramsOf(oneAndHalf), 105);
  assert.equal(Math.round(nutritionOf(oneAndHalf).kcal), 63);
  assert.equal(describe([oneAndHalf]), '1.5× Kiwi');
  assert.equal(amountLabel(oneAndHalf), '1.5 × 1 fruit');
  const typed = { id: 'kiwi', n: 90, u: 'g', b: 0 };
  assert.equal(Math.round(nutritionOf(typed).kcal), 54);
  assert.equal(describe([typed]), 'Kiwi (90 g)');
  // A plate of food can be weighed too; what a portion states stays exact
  assert.equal(Math.round(nutritionOf({ id: 'spaghetti_bolognese', n: 300, u: 'g' }).kcal), Math.round((650 * 300) / 450));
  assert.ok(!foodById('salmon_fillet').approx && foodById('salmon_fillet').g === 140);
  // Drinks are in millilitres
  assert.ok(foodById('latte').ml && foodById('milk_glass').ml && foodById('soda_side').ml && !foodById('kiwi').ml);
  assert.equal(totalOf([{ id: 'sausages_2', n: 1 }, { id: 'side_salad', n: 1 }]).kcal, 385, 'whole portions add up as before');
});

test('psyllium husk and other fibre add-ins can be logged, and their fibre counts', async () => {
  const { searchFoods, foodById, nutritionOf, totalOf, FIBRE_IDS } = await import('../js/data/fooddb.js');
  for (const q of ['psyllium', 'psyllium husk', 'fiberhusk', 'husk', 'metamucil', 'fibre supplement', 'fiber supplement']) assert.equal(searchFoods(q)[0]?.id, 'psyllium_husk', `"${q}" finds psyllium husk first`);
  const husk = foodById('psyllium_husk');
  assert.deepEqual([husk.portion, husk.g, husk.fib, husk.kcal], ['5 g', 5, 4.3, 10]);
  assert.ok(Math.abs(nutritionOf({ id: 'psyllium_husk', n: 10, u: 'g' }).fib - 8.6) < 0.01, '10 g of husk is 8.6 g of fibre');
  assert.equal(totalOf([{ id: 'psyllium_husk', n: 2, u: 0 }]).fib, 9);
  for (const id of ['chia_seeds', 'flaxseed_ground', 'oat_bran', 'wheat_bran']) assert.ok(foodById(id)?.fib > 1.5 && FIBRE_IDS.includes(id), `${id} has its fibre`);
  assert.ok(searchFoods('linseed').some((x) => x.id === 'flaxseed_ground') && searchFoods('chia').some((x) => x.id === 'chia_seeds'));
});

test('own foods, saved meals and moved meal times survive saving and loading (and junk is dropped)', async () => {
  const { sanitize, emptyState } = await import('../js/store.js');
  const s = sanitize({
    ...emptyState(),
    foods: {
      own: [{ id: 'food_x1', name: 'Wrap', portion: '1 wrap', kcal: 450, p: 25, fib: 4, g: 0 }, { id: 'bad id', name: 'x', kcal: 1 }, { id: 'food_x2', name: '', kcal: 5 }],
      meals: [{ id: 'meal_m1', name: 'Lunch box', items: [{ id: 'food_x1', n: 1, u: 0 }, { id: 'b1', n: 1, food: { name: 'Burrito with chicken', kcal: 900, p: 50, built: 'burrito' } }, { id: 7 }] }, { id: 'meal_m2', name: 'Empty', items: [] }],
    },
    mealTimes: { '2026-11-28': { lunch: '13:00', dinner: '25:00', nope: '10:00' }, bad: { lunch: '12:00' } },
    prefs: { ...emptyState().prefs, mealTimesByDay: { 5: { lunch: '13:30' }, 9: { lunch: '12:00' } } },
  });
  assert.deepEqual(s.foods.own.map((x) => x.id), ['food_x1']);
  assert.equal(s.foods.own[0].g, undefined, 'a zero weight is no weight');
  assert.equal(s.foods.meals.length, 1);
  assert.equal(s.foods.meals[0].items.length, 2);
  assert.equal(s.foods.meals[0].items[1].food.kcal, 900);
  assert.deepEqual(s.mealTimes, { '2026-11-28': { lunch: '13:00' } });
  assert.deepEqual(s.prefs.mealTimesByDay, { 5: { lunch: '13:30' } });
});

test('meal times: a moved meal sits at its new time (this date beats every-weekday), in eating order', async () => {
  const { mealsFor } = await import('../js/views/shared.js');
  const { orderMeals } = await import('../js/engine/schedule.js');
  const profile = { schedule: { wake: '07:00', bed: '23:00' } };
  const day = [{ slot: 'breakfast', recipeId: 'x', scale: 1 }, { slot: 'lunch', recipeId: 'y', scale: 1 }, { slot: 'snack', recipeId: 'z', scale: 1 }, { slot: 'dinner', recipeId: 'w', scale: 1 }];
  const base = orderMeals(profile, day);
  const date = '2026-11-28'; // a Saturday (weekday index 5)
  const { weekStart, weekdayOf } = await import('../js/engine/util.js');
  const days = [];
  days[weekdayOf(date)] = day;
  const state = { profile, prefs: { mealTimesByDay: { [weekdayOf(date)]: { lunch: '13:30' } } }, mealTimes: { [date]: { snack: '11:00' } }, plans: { [weekStart(date)]: { days } } };
  const got = mealsFor(state, date);
  const lunch = got.find((m) => m.slot === 'lunch');
  const snack = got.find((m) => m.slot === 'snack');
  assert.equal(lunch.time, 13 * 60 + 30);
  assert.equal(lunch.moved, 'weekday');
  assert.equal(snack.time, 11 * 60);
  assert.equal(snack.moved, 'day');
  assert.deepEqual(got.map((m) => m.slot), ['breakfast', 'snack', 'lunch', 'dinner']);
  // Nothing moved: the usual times, untouched
  assert.deepEqual(mealsFor({ ...state, prefs: {}, mealTimes: {} }, date).map((m) => m.time), base.map((m) => m.time));
  assert.ok(base.find((m) => m.slot === 'lunch').time !== 13 * 60 + 30);
});

test('meal reminders follow a meal you moved on certain weekdays', async () => {
  const { alarmSpecs } = await import('../js/engine/alarms.js');
  const s = { profile: { schedule: { wake: '06:30', bed: '22:30' } }, prefs: { mealsPerDay: 4, mealTimesByDay: { 5: { lunch: '13:15' }, 6: { lunch: '13:15' } } }, alarms: { meals: { on: true } } };
  const lunch = alarmSpecs(s).filter((x) => x.id.startsWith('meal_lunch'));
  assert.equal(lunch.length, 2);
  const weekend = lunch.find((x) => x.id === 'meal_lunch_1315');
  assert.deepEqual(weekend.days, [5, 6]);
  assert.equal(`${weekend.hour}:${weekend.minute}`, '13:15');
  assert.deepEqual(lunch.find((x) => x.id === 'meal_lunch').days, [0, 1, 2, 3, 4]);
});

test('plan tomorrow: ratings and if-then plans are kept; junk and unknown situations are dropped', async () => {
  const { sanitize, emptyState } = await import('../js/store.js');
  const { SITUATIONS } = await import('../js/data/situations.js');
  for (const x of Object.values(SITUATIONS)) {
    assert.equal(x.plans.length, 3);
    for (const t of x.plans) assert.match(t, /I’ll/, `plans say what to do: ${t}`);
  }
  const s = sanitize({
    ...emptyState(),
    reflect: { '2026-11-28': { rate: 4, note: ' prepped lunch ' }, '2026-11-27': { rate: 9 }, bad: { rate: 3 } },
    ritual: { '2026-11-29': { situations: ['out', 'aliens'], plans: [{ sit: 'out', text: 'If I eat out, I’ll pick fish' }, { sit: 'x', text: 'no' }, { sit: 'tired', text: '  ' }], kept: [0, 5] } },
  });
  assert.deepEqual(s.reflect, { '2026-11-28': { rate: 4, note: 'prepped lunch' }, '2026-11-27': { rate: 5 } });
  assert.deepEqual(s.ritual['2026-11-29'], { situations: ['out'], plans: [{ sit: 'out', text: 'If I eat out, I’ll pick fish' }], kept: [0] });
});

test('a habit you moved in your schedule sits at that time every day; others follow their cue', async () => {
  const { planDay } = await import('../js/engine/dayplan.js');
  const profile = { schedule: { wake: '07:00', bed: '23:00' } };
  const meals = [{ slot: 'lunch', time: 12 * 60 + 30 }];
  const { timed } = planDay(profile, { meals, habits: [{ id: 'walk_after_meal', cue: 'After I finish lunch', time: '18:15' }, { id: 'veg_half', cue: 'After I finish lunch' }] });
  const moved = timed.find((t) => t.id === 'walk_after_meal');
  const cue = timed.find((t) => t.id === 'veg_half');
  assert.equal(moved.time, 18 * 60 + 15);
  assert.equal(cue.time, 13 * 60);
  const { sanitize, emptyState } = await import('../js/store.js');
  const s = sanitize({ ...emptyState(), habits: { ...emptyState().habits, active: [{ id: 'walk_after_meal', cue: 'x', time: '18:15' }, { id: 'veg_half', cue: 'y', time: '99:00' }] } });
  assert.equal(s.habits.active[0].time, '18:15');
  assert.equal(s.habits.active[1].time, undefined);
  // Everyday event types survive saving
  const e = sanitize({ ...emptyState(), events: [{ id: 'ev_a', title: 'Dentist', date: '2026-11-30', time: '09:00', kind: 'appointment' }, { id: 'ev_b', title: 'Work', date: '2026-11-30', kind: 'work' }] });
  assert.deepEqual(e.events.map((x) => x.kind), ['appointment', 'work']);
});

test('eating styles: a low-carb week is low carb, LCHF lower still; balanced is unchanged', async () => {
  const { planWeek, recipeNutrition, byId } = await import('../js/engine/meals.js');
  const t = dailyTargets(woman);
  const carbShare = (prefs) => {
    const days = planWeek(t, { diet: 'omnivore', variety: 'medium', ...prefs }, '2026-11-30');
    let c = 0;
    let k = 0;
    for (const d of days) for (const m of d) { const n = recipeNutrition(byId(m.recipeId)); c += n.c * 4 * m.scale; k += n.kcal * m.scale; }
    return c / k;
  };
  const balanced = carbShare({});
  const low = carbShare({ style: 'low_carb' });
  const lchf = carbShare({ style: 'lchf' });
  assert.ok(balanced > 0.3, `balanced carbs ${balanced}`);
  assert.ok(low < 0.26, `low carb week carbs ${low}`);
  assert.ok(lchf < 0.2 && lchf <= low + 0.01, `lchf week carbs ${lchf}`);
  // Vegetarian + low carb still finds meals
  const veg = planWeek(t, { diet: 'vegetarian', style: 'low_carb' }, '2026-11-30');
  assert.ok(veg.every((d) => d.length >= 3));
});

test('your meals: no breakfast, 0–3 snacks, fasting window and your own times', async () => {
  const { slotSplit } = await import('../js/data/styles.js');
  const { mealTimes } = await import('../js/engine/schedule.js');
  const sum = (o) => Object.values(o).reduce((a, b) => a + b, 0);
  for (const meals of [{ breakfast: true, snacks: 0 }, { breakfast: false, snacks: 3 }, { breakfast: true, snacks: 2 }]) assert.ok(Math.abs(sum(slotSplit(meals, 2000)) - 1) < 1e-9);
  assert.deepEqual(Object.keys(slotSplit({ breakfast: false, snacks: 1 }, 2000)), ['lunch', 'dinner', 'snack']);
  const profile = { schedule: { wake: '07:00', bed: '23:00' } };
  // No breakfast: lunch opens the day around noon
  const t1 = mealTimes(profile, ['lunch', 'dinner', 'snack']);
  assert.ok(t1.lunch >= 12 * 60 && t1.snack > t1.lunch && t1.snack < t1.dinner);
  // 16:8 from 12:00: everything between 12:00 and 20:00
  const t2 = mealTimes({ schedule: { ...profile.schedule, fast: { hours: 16, start: '12:00' } } }, ['lunch', 'snack', 'snack2', 'dinner']);
  assert.equal(t2.lunch, 12 * 60);
  assert.equal(t2.dinner, 19 * 60 + 30);
  assert.ok(Object.values(t2).every((m) => m >= 12 * 60 && m <= 20 * 60));
  // Your own time wins
  assert.equal(mealTimes({ schedule: { ...profile.schedule, mealClock: { lunch: '13:15' } } }, ['breakfast', 'lunch', 'dinner']).lunch, 13 * 60 + 15);
  // Saved and loaded safely
  const { sanitize, emptyState } = await import('../js/store.js');
  const s = sanitize({ ...emptyState(), profile: { ...woman, schedule: { wake: '07:00', fast: { hours: 16, start: '11:30' }, mealClock: { lunch: '13:00', bad: '10:00', dinner: '99:00' } } }, prefs: { ...emptyState().prefs, style: 'lchf', meals: { breakfast: false, snacks: 9 } } });
  assert.deepEqual(s.profile.schedule.fast, { hours: 16, start: '11:30' });
  assert.deepEqual(s.profile.schedule.mealClock, { lunch: '13:00' });
  assert.equal(s.prefs.style, 'lchf');
  assert.deepEqual(s.prefs.meals, { breakfast: false, snacks: 3 });
  assert.equal(sanitize({ ...emptyState(), prefs: { ...emptyState().prefs, style: 'cabbage soup' } }).prefs.style, 'balanced');
});

test('meal alarms: a meal you have already logged doesn’t ring, and nothing else changes', async () => {
  const { alarmSpecs, mealChimesOn, loggedMealRoutes, morningOn } = await import('../js/engine/alarms.js');
  const { buildReminders, doneReminderIds, reminderId } = await import('../js/engine/reminders.js');
  const { planWeek } = await import('../js/engine/meals.js');
  const today = '2026-12-01'; // a Tuesday
  const now = new Date(`${today}T10:00`);
  const profile = { ...woman, startDate: '2026-11-01', schedule: { wake: '07:00', bed: '23:00' } }; // breakfast 07:30, lunch 12:45, snack 16:30, dinner 20:00
  const base = { profile, prefs: { mealsPerDay: 4 }, alarms: { meals: { on: true, snacks: true } } };
  const byId = (st, at = now) => Object.fromEntries(alarmSpecs(st, at).map((x) => [x.id, x]));
  const ringsToday = (st, at = now) => alarmSpecs(st, at).filter((x) => x.kind === 'meal' && (x.only ? x.only === today : !(x.skip || []).includes(today))).map((x) => x.route.split('/').pop()).sort();

  // Nothing logged: the four weekly alarms, every day
  assert.deepEqual(ringsToday(base), ['breakfast', 'dinner', 'lunch', 'snack']);
  assert.deepEqual(loggedMealRoutes(base, now), []);

  // Lunch and the snack logged before their time (eaten, or something else): no alarm for them today
  const logged = { ...base, mealLog: { [today]: { lunch: { status: 'ate' }, snack: { status: 'other', label: 'An apple', kcal: 80 } } } };
  assert.deepEqual(ringsToday(logged), ['breakfast', 'dinner']);
  assert.deepEqual(mealChimesOn(logged, today, now).map((r) => [r.slot, r.time, !!r.logged]), [['breakfast', 7 * 60 + 30, false], ['lunch', null, true], ['snack', null, true], ['dinner', 20 * 60, false]]);
  assert.deepEqual(loggedMealRoutes(logged, now).sort(), ['#/today/log/lunch', '#/today/log/snack']);
  // … and only today: tomorrow every alarm rings again, at its usual time
  const l = byId(logged);
  assert.deepEqual(l.meal_lunch.skip, [today]);
  assert.deepEqual(l.meal_lunch.days, [0, 1, 2, 3, 4, 5, 6]);
  assert.equal(l[`meal_lunch@${today}`], undefined);
  assert.equal(l[`meal_snack@${today}`], undefined);
  assert.equal(l[`meal_dinner@${today}`].only, today);
  assert.deepEqual([l[`meal_dinner@${today}`].hour, l[`meal_dinner@${today}`].minute], [20, 0]);
  assert.deepEqual(mealChimesOn(logged, '2026-12-02', now).map((r) => r.time), [7 * 60 + 30, 12 * 60 + 45, 16 * 60 + 30, 20 * 60]);

  // A skipped meal is logged too: you have dealt with it
  assert.deepEqual(ringsToday({ ...base, mealLog: { [today]: { dinner: { status: 'skip' } } } }), ['breakfast', 'lunch', 'snack']);
  // Yesterday's log says nothing about today
  assert.deepEqual(ringsToday({ ...base, mealLog: { '2026-11-30': { lunch: { status: 'ate' } } } }), ['breakfast', 'dinner', 'lunch', 'snack']);
  // Clearing the log (Undo) brings the alarm back
  assert.deepEqual(ringsToday({ ...logged, mealLog: { [today]: {} } }), ['breakfast', 'dinner', 'lunch', 'snack']);
  // Everything logged: no meal alarm at all today, and the weekly ones stay for tomorrow
  const all = { ...base, mealLog: { [today]: { breakfast: { status: 'ate' }, lunch: { status: 'ate' }, snack: { status: 'ate' }, dinner: { status: 'ate' } } } };
  assert.deepEqual(ringsToday(all), []);
  assert.equal(alarmSpecs(all, now).filter((x) => x.kind === 'meal').length, 4);

  // With "quiet until you're up": a breakfast that would move to after a late alarm doesn't, once it is logged
  const lateWake = { ...base, alarms: { ...base.alarms, wake: { list: [{ id: 'w1', time: '09:00', days: [0, 1, 2, 3, 4, 5, 6], on: true }] } } };
  assert.equal(mealChimesOn(lateWake, today, new Date(`${today}T06:00`)).find((r) => r.slot === 'breakfast').time, 9 * 60 + 30);
  const lateLogged = { ...lateWake, mealLog: { [today]: { breakfast: { status: 'ate' } } } };
  assert.equal(mealChimesOn(lateLogged, today, new Date(`${today}T06:00`)).find((r) => r.slot === 'breakfast').time, null);
  // The preview of your mornings says why there is no chime
  assert.equal(morningOn(lateLogged, today, new Date(`${today}T06:00`)).meals.find((r) => r.slot === 'breakfast').logged, true);

  // The "log it" reminder 45 minutes after a meal is skipped the same way, and one that already arrived can be cleared
  const wk = '2026-11-30';
  const t = dailyTargets(woman);
  const withPlan = { ...logged, plans: { [wk]: { days: planWeek(t, { diet: 'omnivore', mealsPerDay: 4 }, wk) } }, weights: [], habits: { active: [], log: {} }, workouts: { log: {} }, checkins: [], reminders: { enabled: true } };
  const titles = buildReminders(withPlan, now, { days: 1 }).map((r) => r.title);
  assert.ok(!titles.some((x) => x.startsWith('Lunch')), titles.join());
  assert.ok(titles.some((x) => x.startsWith('Dinner')), titles.join());
  assert.deepEqual(doneReminderIds(withPlan, now), [reminderId(today, 'lunch')]);
  assert.deepEqual(doneReminderIds(base, now), []);
});

test('weigh-in days: daily, weekly on your check-in day, or monthly on the first one of the month', async () => {
  const { WEIGH_FREQS, weighFreq, weighsOn, weighsDaily, weighText, nextWeighDate, weighKey } = await import('../js/engine/weigh.js');
  const st = (profile = {}, reminders = {}) => ({ profile, reminders });
  assert.deepEqual(WEIGH_FREQS, ['daily', 'weekly', 'monthly']);
  // Not chosen (every save from before the option): every day
  assert.equal(weighFreq(st()), 'daily');
  assert.ok(weighsDaily(st()) && weighsOn(st(), '2026-12-02'));
  assert.equal(weighText(st()), 'every day');
  // Weekly: the day of your weekly check-in — Sunday unless you moved it, and it follows when you do
  const weekly = st({ weighFreq: 'weekly' });
  assert.ok(!weighsDaily(weekly));
  assert.ok(weighsOn(weekly, '2026-12-06') && weighsOn(weekly, '2026-12-13') && !weighsOn(weekly, '2026-12-05') && !weighsOn(weekly, '2026-12-07'));
  assert.equal(weighText(weekly), 'on Sundays');
  assert.equal(nextWeighDate(weekly, '2026-12-01'), '2026-12-06');
  assert.equal(nextWeighDate(weekly, '2026-12-06'), '2026-12-06');
  const fridays = st({ weighFreq: 'weekly' }, { checkinDay: 4 });
  assert.ok(weighsOn(fridays, '2026-12-04') && !weighsOn(fridays, '2026-12-06'));
  assert.equal(weighText(fridays), 'on Fridays');
  // Monthly: the first check-in day of each month, and no other
  const monthly = st({ weighFreq: 'monthly' });
  assert.ok(weighsOn(monthly, '2026-12-06') && weighsOn(monthly, '2027-01-03') && weighsOn(monthly, '2027-02-07'));
  assert.ok(!weighsOn(monthly, '2026-12-13') && !weighsOn(monthly, '2026-12-27') && !weighsOn(monthly, '2026-12-01') && !weighsOn(monthly, '2027-02-14'));
  assert.equal(weighText(monthly), 'on the first Sunday of each month');
  assert.equal(nextWeighDate(monthly, '2026-12-07'), '2027-01-03');
  assert.equal(weighText(st({ weighFreq: 'monthly' }, { checkinDay: 0 })), 'on the first Monday of each month');
  assert.ok(weighsOn(st({ weighFreq: 'monthly' }, { checkinDay: 0 }), '2026-12-07'));
  // Exactly one weigh-in day in every month of a year
  for (let m = 1; m <= 12; m++) {
    let n = 0;
    for (let d = 1; d <= 31; d++) {
      const date = `2027-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
      if (new Date(date + 'T12:00').getMonth() === m - 1 && weighsOn(monthly, date)) n++;
    }
    assert.equal(n, 1, `month ${m}`);
  }
  // Anything else falls back to every day; the days are part of what caches depend on
  assert.equal(weighFreq(st({ weighFreq: 'sometimes' })), 'daily');
  assert.notEqual(weighKey(weekly), weighKey(fridays));
  assert.notEqual(weighKey(weekly), weighKey(monthly));
});

test('weighing weekly or monthly: the weigh-in is asked for on that day only — quests, perfect days, the morning reminder', async () => {
  const { quests, dayAwards, summary, clearDayCache } = await import('../js/engine/game.js');
  const { buildReminders } = await import('../js/engine/reminders.js');
  const { planWeek } = await import('../js/engine/meals.js');
  const wk = '2026-11-30'; // Monday; Sunday is 2026-12-06, the first Sunday of December
  const t = dailyTargets(woman);
  const mk = (profile = {}) => ({ profile: { ...woman, startDate: wk, startWeightKg: 105, ...profile }, plans: { [wk]: { days: planWeek(t, { diet: 'omnivore' }, wk) } }, mealLog: {}, weights: [{ date: wk, kg: 105 }], habits: { active: [{ id: 'weigh_daily' }, { id: 'water_meals' }], log: {} }, workouts: { log: {} }, checkins: [], reminders: { enabled: true } });
  const ids = (s, d) => quests(s, d).map((q) => q.id);
  const daily = mk();
  const weekly = mk({ weighFreq: 'weekly' });
  const monthly = mk({ weighFreq: 'monthly' });
  assert.deepEqual(ids(daily, '2026-12-02'), ['meals', 'habits', 'move', 'weigh']);
  // Weekly: Wednesday asks for no weigh-in, Sunday does
  assert.deepEqual(ids(weekly, '2026-12-02'), ['meals', 'habits', 'move']);
  assert.deepEqual(ids(weekly, '2026-12-06'), ['meals', 'habits', 'move', 'weigh']);
  assert.deepEqual(ids(weekly, '2026-12-13'), ['meals', 'habits', 'move', 'weigh']);
  // Monthly: the first Sunday asks, the second doesn't
  assert.deepEqual(ids(monthly, '2026-12-06'), ['meals', 'habits', 'move', 'weigh']);
  assert.deepEqual(ids(monthly, '2026-12-13'), ['meals', 'habits', 'move']);
  // The "weigh yourself each morning" habit is paused with it: one habit left to do, not two
  assert.equal(quests(daily, '2026-12-02').find((q) => q.id === 'habits').total, 2);
  assert.equal(quests(weekly, '2026-12-02').find((q) => q.id === 'habits').total, 1);
  assert.equal(quests(monthly, '2026-12-06').find((q) => q.id === 'habits').total, 1);
  // Weight check off wins over any day
  assert.ok(!quests(weekly, '2026-12-06', { weighing: false }).some((q) => q.id === 'weigh'));

  // A perfect day without stepping on the scale, when it isn't your day
  const full = (s, d) => {
    s.mealLog[d] = Object.fromEntries(s.plans[wk].days[2].map((m) => [m.slot, { status: 'ate' }]));
    s.habits.log[d] = { water_meals: true };
    s.workouts.log[d] = [{ kind: 'cardio', minutes: 30, mode: 'walk' }];
    return s;
  };
  const wed = '2026-12-02';
  assert.ok(!dayAwards(full(mk(), wed), wed).some((a) => a.kind === 'perfect'), 'daily: the weigh-in (and its habit) are still missing');
  assert.ok(dayAwards(full(mk({ weighFreq: 'weekly' }), wed), wed).some((a) => a.kind === 'perfect'));
  assert.ok(dayAwards(full(mk({ weighFreq: 'monthly' }), wed), wed).some((a) => a.kind === 'perfect'));
  // A weigh-in on another day still earns its XP: nothing stops you weighing more often
  const extra = full(mk({ weighFreq: 'weekly' }), wed);
  extra.weights.push({ date: wed, kg: 104.6 });
  assert.ok(dayAwards(extra, wed).some((a) => a.kind === 'weigh'));
  // The summary notices the change of frequency (no stale cached day)
  clearDayCache();
  const s1 = full(mk(), wed);
  const before = summary(s1, wed).stats.perfectDays;
  s1.profile = { ...s1.profile, weighFreq: 'weekly' };
  assert.equal(summary(s1, wed).stats.perfectDays, before + 1);

  // The morning reminder: "weigh in" on your day, a plain good morning on the others
  const now = new Date('2026-12-01T22:00');
  const morning = (s, date) => buildReminders(s, now, { days: 7 }).find((n) => n.route === '#/today' && n.title.startsWith('Good morning') && n.at.getDate() === Number(date.slice(8)));
  assert.equal(morning(daily, '2026-12-02').title, 'Good morning — weigh in');
  assert.equal(morning(weekly, '2026-12-02').title, 'Good morning');
  assert.doesNotMatch(morning(weekly, '2026-12-02').body, /scale/);
  assert.equal(morning(weekly, '2026-12-06').title, 'Good morning — it’s weigh-in day');
  assert.match(morning(weekly, '2026-12-06').body, /Step on the scale/);
  assert.equal(morning(monthly, '2026-12-06').title, 'Good morning — it’s weigh-in day');
  const later = new Date('2026-12-08T22:00'); // the week after: no weigh-in morning for monthly, one for weekly
  const titles = (s) => buildReminders(s, later, { days: 7 }).filter((n) => n.title.startsWith('Good morning')).map((n) => n.title);
  assert.ok(titles(monthly).length >= 6 && titles(monthly).every((x) => x === 'Good morning'), titles(monthly).join());
  assert.equal(titles(weekly).filter((x) => /weigh-in day/.test(x)).length, 1);
});

test('trend: follows the days between weigh-ins — the same for daily, no months of lag for weekly or monthly', async () => {
  const { latestTrend, recentRate, rateFit, rateSpanText } = await import('../js/engine/trend.js');
  const start = '2026-01-05';
  const line = (i) => 100 - (0.5 / 7) * i; // losing 0.5 kg a week, no noise
  const dailyW = Array.from({ length: 141 }, (_, i) => ({ date: addDays(start, i), kg: line(i) }));
  const weeklyW = dailyW.filter((_, i) => i % 7 === 0);
  const monthlyW = dailyW.filter((_, i) => i % 28 === 0);
  // Daily weigh-ins: exactly the classic 10% step
  let tr = dailyW[0].kg;
  for (const w of dailyW.slice(1)) tr += 0.1 * (w.kg - tr);
  assert.ok(Math.abs(latestTrend(dailyW) - tr) < 1e-9);
  // Weekly weigh-ins: the trend stays within half a kilo of the scale (a per-weigh-in 10% would trail by ~4 kg)
  assert.ok(Math.abs(latestTrend(weeklyW) - weeklyW[weeklyW.length - 1].kg) < 0.55, `lag ${latestTrend(weeklyW) - weeklyW[weeklyW.length - 1].kg}`);
  // Monthly weigh-ins: the trend is, near enough, the latest weigh-in
  assert.ok(Math.abs(latestTrend(monthlyW) - monthlyW[monthlyW.length - 1].kg) < 0.15, `lag ${latestTrend(monthlyW) - monthlyW[monthlyW.length - 1].kg}`);
  // A day missed here and there barely moves it
  const gappy = dailyW.filter((_, i) => i % 5 !== 3);
  assert.ok(Math.abs(latestTrend(gappy) - latestTrend(dailyW)) < 0.1);
  // One weigh-in after a long break is believed: the old trend doesn't hang on
  assert.ok(Math.abs(latestTrend([...dailyW.slice(0, 20), { date: addDays(start, 80), kg: 93 }]) - 93) < 0.05);

  // Rate: 3 weeks hold enough daily weigh-ins; weekly ones need 6 weeks; monthly ones 13
  const end = addDays(start, 140);
  assert.deepEqual(Object.keys(recentRate(dailyW, end)), ['rate', 'weeks']);
  assert.equal(recentRate(dailyW, end).weeks, 3);
  const rw = recentRate(weeklyW, end);
  assert.equal(rw.weeks, 6);
  assert.ok(Math.abs(rw.rate + 0.5) < 1e-6);
  assert.equal(rateFit(weeklyW, end, 21), null, 'three weekly weigh-ins are too few for a 3-week rate');
  const rm = recentRate(monthlyW, end);
  assert.equal(rm.weeks, 13);
  assert.ok(Math.abs(rm.rate + 0.5) < 1e-6);
  assert.equal(rateFit(monthlyW, end, 42, 4, 21), null, 'two monthly weigh-ins are too few for a 6-week rate');
  // Three weekly weigh-ins: not yet; the fourth (three weeks from the first) is enough
  assert.equal(recentRate(weeklyW.slice(0, 3), addDays(start, 14)), null);
  assert.ok(recentRate(weeklyW.slice(0, 4), addDays(start, 21)));
  // Two monthly weigh-ins: not yet; the third (two months from the first) is enough — also when months are 5 weeks apart
  assert.equal(recentRate(monthlyW.slice(0, 2), addDays(start, 28)), null);
  assert.ok(recentRate(monthlyW.slice(0, 3), addDays(start, 56)));
  const fiveWeeks = [0, 35, 70].map((i) => ({ date: addDays(start, i), kg: line(i) }));
  assert.ok(Math.abs(recentRate(fiveWeeks, addDays(start, 70)).rate + 0.5) < 1e-6);
  assert.deepEqual([3, 6, 13].map(rateSpanText), ['last 3 weeks', 'last 6 weeks', 'last 3 months']);
});

test('review, weighing weekly or monthly: the rate, the plateau check and the learned energy needs still work', () => {
  const every = (days, freq) => (sim) => {
    const { state, today } = sim;
    const last = state.weights.length - 1;
    state.profile = { ...state.profile, weighFreq: freq };
    state.weights = state.weights.filter((_, i) => (last - i) % days === 0); // the last one today
    return { state, today };
  };
  const weeklyOf = every(7, 'weekly');
  const monthlyOf = every(28, 'monthly');
  // Weekly, on track: the rate is there (from six weeks), no calorie change, and no "keep weighing in"
  let { state, today } = weeklyOf(simulate({ weeks: 8, ratePerWeek: -0.5, noise: 0.2 }));
  let res = weeklyReview(state, { adherence: 4 }, today);
  assert.ok(Math.abs(res.rate + 0.5) < 0.15, `rate ${res.rate}`);
  assert.ok(res.recs.some((r) => r.id === 'on_track') && !res.recs.some((r) => r.id === 'data' || r.type === 'kcal'), res.recs.map((r) => r.id).join());
  // A real plateau is still caught, and says over how many weeks
  ({ state, today } = weeklyOf(simulate({ weeks: 8, ratePerWeek: 0, noise: 0.2 })));
  res = weeklyReview(state, { adherence: 5 }, today);
  const p = res.recs.find((r) => r.id === 'plateau_info');
  assert.ok(p, res.recs.map((r) => r.id).join());
  assert.match(p.title, /for [456] weeks$/);
  // Losing too fast is still caught
  ({ state, today } = weeklyOf(simulate({ weeks: 8, ratePerWeek: -1.5, noise: 0.2 })));
  res = weeklyReview(state, { adherence: 4 }, today);
  assert.ok(res.recs.find((r) => r.id === 'too_fast')?.delta > 0, res.recs.map((r) => r.id).join());
  // The first weeks: too few weigh-ins yet, and the note says what weekly weighing needs
  ({ state, today } = weeklyOf(simulate({ weeks: 2, ratePerWeek: -0.5 })));
  res = weeklyReview(state, { adherence: 4 }, today);
  assert.match(res.recs.find((r) => r.id === 'data').body, /once a week.*four weigh-ins/);
  // Energy needs are learned from six weeks of logs and weekly weigh-ins
  ({ state, today } = weeklyOf(simulate({ weeks: 8, ratePerWeek: -0.5, intake: 1700, noise: 0 })));
  res = weeklyReview(state, { adherence: 4 }, today);
  assert.ok(res.observed && Math.abs(res.observed.value - 2250) < 120, JSON.stringify(res.observed));

  // Monthly, on track: the rate comes from the last three months
  ({ state, today } = monthlyOf(simulate({ weeks: 16, ratePerWeek: -0.5, noise: 0.2 })));
  res = weeklyReview(state, { adherence: 4 }, today);
  assert.ok(Math.abs(res.rate + 0.5) < 0.1, `rate ${res.rate}`);
  assert.ok(res.recs.some((r) => r.id === 'on_track') && !res.recs.some((r) => r.id === 'data' || r.type === 'kcal'), res.recs.map((r) => r.id).join());
  // A plateau over the months is caught, and so is losing too fast
  ({ state, today } = monthlyOf(simulate({ weeks: 16, ratePerWeek: 0, noise: 0.2 })));
  res = weeklyReview(state, { adherence: 5 }, today);
  assert.match(res.recs.find((r) => r.id === 'plateau_info')?.title || res.recs.map((r) => r.id).join(), /for (8|9|10|11|12|13) weeks$/);
  ({ state, today } = monthlyOf(simulate({ weeks: 16, ratePerWeek: -1.5, noise: 0.2 })));
  res = weeklyReview(state, { adherence: 4 }, today);
  assert.ok(res.recs.find((r) => r.id === 'too_fast')?.delta > 0, res.recs.map((r) => r.id).join());
  // The first two months: not enough yet, and the note says what monthly weighing needs
  ({ state, today } = monthlyOf(simulate({ weeks: 6, ratePerWeek: -0.5 })));
  res = weeklyReview(state, { adherence: 4 }, today);
  assert.match(res.recs.find((r) => r.id === 'data').body, /once a month.*three weigh-ins/);
  // Energy needs from three months of logs and monthly weigh-ins
  ({ state, today } = monthlyOf(simulate({ weeks: 16, ratePerWeek: -0.5, intake: 1700, noise: 0 })));
  res = weeklyReview(state, { adherence: 4 }, today);
  assert.ok(res.observed && Math.abs(res.observed.value - 2250) < 120, JSON.stringify(res.observed));

  // Daily weighers are judged exactly as before: three weeks
  ({ state, today } = simulate({ weeks: 6, ratePerWeek: 0, noise: 0.2 }));
  assert.match(weeklyReview(state, { adherence: 5 }, today).recs.find((r) => r.id === 'plateau_info').title, /for 3 weeks$/);
});

test('habit times: a time of day you set, or any time — the timeline and the reminder follow', async () => {
  const { planDay, habitTime, cueTime, validHabitTime } = await import('../js/engine/dayplan.js');
  const { buildReminders, doneReminderIds, habitReminderId, habitRoute, reminderId } = await import('../js/engine/reminders.js');
  const { planWeek } = await import('../js/engine/meals.js');
  const profile = { ...woman, startDate: '2026-11-30', schedule: { wake: '07:00', bed: '23:00' } };
  const meals = { breakfast: 7 * 60 + 30, lunch: 12 * 60 + 45, dinner: 20 * 60 };

  // What may be saved
  assert.ok(validHabitTime('06:40') && validHabitTime('23:59') && validHabitTime('any'));
  assert.ok(!validHabitTime('24:00') && !validHabitTime('7:5') && !validHabitTime('') && !validHabitTime(null) && !validHabitTime('whenever'));

  // No choice made: the time comes from the cue, with that day's meal times ("After I finish lunch" → after lunch)
  const walk = { id: 'walk_after_meal', cue: 'After I finish lunch' };
  assert.deepEqual(habitTime(walk, profile, meals), cueTime(walk.cue, profile, meals));
  assert.equal(habitTime(walk, profile, meals).time, 12 * 60 + 45 + 30);
  assert.equal(habitTime(walk, profile, { ...meals, lunch: 14 * 60 }).time, 14 * 60 + 30, 'lunch moved that day: the habit moves with it');
  assert.equal(habitTime({ id: 'water_meals', cue: 'When I feel like a soda or juice' }, profile, meals), null, 'a cue with no time in it: any time');
  // A time you set wins over the cue, to the minute
  assert.deepEqual(habitTime({ ...walk, time: '06:40' }, profile, meals), { time: 6 * 60 + 40, label: '06:40', own: true });
  // "Any time" is a choice too: the cue no longer places it
  assert.equal(habitTime({ ...walk, time: 'any' }, profile, meals), null);

  // The timeline (Today and the Day view of your schedule use this)
  const mealList = Object.entries(meals).map(([slot, time]) => ({ slot, time }));
  const at = (habits) => {
    const plan = planDay(profile, { meals: mealList, habits });
    return { timed: plan.timed.filter((x) => x.kind === 'habit').map((x) => [x.id, x.time, x.label]), any: plan.anytime.map((x) => x.id) };
  };
  assert.deepEqual(at([walk]), { timed: [['walk_after_meal', 12 * 60 + 45 + 30, 'After lunch']], any: [] });
  assert.deepEqual(at([{ ...walk, time: '06:40' }]), { timed: [['walk_after_meal', 6 * 60 + 40, '06:40']], any: [] });
  assert.deepEqual(at([{ ...walk, time: 'any' }]), { timed: [], any: ['walk_after_meal'] });
  // It sits in order with the rest of the day: 06:40 comes before breakfast
  const order = planDay(profile, { meals: mealList, habits: [{ ...walk, time: '06:40' }] }).timed.map((x) => x.kind);
  assert.deepEqual(order, ['habit', 'meal', 'meal', 'meal']);

  // Reminders
  const wk = '2026-11-30';
  const today = '2026-12-01';
  const now = new Date(`${today}T05:00`);
  const t = dailyTargets(woman);
  const mk = (active, extra = {}) => ({ profile, plans: { [wk]: { days: planWeek(t, { diet: 'omnivore' }, wk) } }, mealLog: {}, weights: [], habits: { active, log: {} }, workouts: { log: {} }, checkins: [], reminders: { enabled: true }, ...extra });
  const habits = (s, ctx = {}) => buildReminders(s, now, { days: 2, ...ctx }).filter((n) => n.title.startsWith('Habit: '));
  const hhmm = (n) => `${String(n.at.getDate()).padStart(2, '0')} ${String(n.at.getHours()).padStart(2, '0')}:${String(n.at.getMinutes()).padStart(2, '0')}`;

  // A time you set: a reminder at that minute today and tomorrow, that says what and leads to the habit
  let s = mk([{ ...walk, time: '06:40' }]);
  let rs = habits(s);
  assert.deepEqual(rs.map(hhmm), ['01 06:40', '02 06:40']);
  assert.equal(rs[0].title, 'Habit: 10-minute walk after a meal');
  assert.match(rs[0].body, /^After I finish lunch\. Hard day\? Walk for 2 minutes after one meal — it still counts\.$/);
  assert.equal(rs[0].route, '#/today/habit/walk_after_meal');
  assert.equal(habitRoute('walk_after_meal'), rs[0].route);
  assert.equal(rs[0].id, habitReminderId(today, 0));
  // The time from the cue, when you haven't set one
  assert.deepEqual(habits(mk([walk])).map(hhmm), ['01 13:15', '02 13:15']);
  // Any time: no reminder
  assert.deepEqual(habits(mk([{ ...walk, time: 'any' }])), []);
  assert.deepEqual(habits(mk([{ id: 'water_meals', cue: 'When I feel like a soda or juice' }])), []);
  // Already ticked today (a small win counts): today's is skipped, tomorrow's stays — and one that arrived can be cleared
  s = mk([{ id: 'water_meals', cue: 'x', time: '09:00' }, { ...walk, time: '06:40' }]);
  s.habits.log = { [today]: { walk_after_meal: 1 } };
  assert.deepEqual(habits(s).map((n) => [n.title, hhmm(n)]), [['Habit: Drink water instead of sugary drinks', '01 09:00'], ['Habit: 10-minute walk after a meal', '02 06:40'], ['Habit: Drink water instead of sugary drinks', '02 09:00']]);
  assert.deepEqual(doneReminderIds(s, now), [habitReminderId(today, 1)]);
  // Already past today: only tomorrow's
  assert.deepEqual(buildReminders(mk([{ ...walk, time: '04:00' }]), now, { days: 2 }).filter((n) => n.title.startsWith('Habit: ')).map(hhmm), ['02 04:00']);
  // The Habits switch in Reminders, and reminders as a whole
  assert.deepEqual(habits(mk([{ ...walk, time: '06:40' }], { reminders: { enabled: true, habitsOn: false } })), []);
  assert.deepEqual(habits(mk([{ ...walk, time: '06:40' }], { reminders: { enabled: false } })), []);
  // Habit tracking off, and habits paused by what you track: no reminder
  assert.deepEqual(habits(mk([{ ...walk, time: '06:40' }]), { habits: false }), []);
  const paused = [{ id: 'weigh_daily', cue: 'After the bathroom', time: '07:05' }, { id: 'log_meals', cue: 'After dinner', time: '20:30' }];
  assert.equal(habits(mk(paused)).length, 4);
  assert.deepEqual(habits(mk(paused), { habitsOnly: true }).map((n) => n.title), [], 'no calories, no weighing');
  assert.deepEqual(habits(mk(paused), { habitsOnly: true, weighing: true }).map((n) => n.title), ['Habit: Weigh yourself each morning', 'Habit: Weigh yourself each morning']);
  s = mk(paused);
  s.profile = { ...profile, weighFreq: 'weekly' };
  assert.ok(habits(s).every((n) => n.title === 'Habit: Tick off meals in the app'), 'weighing weekly: the daily-weigh habit is paused');
  // Quiet until you're up: a habit set before the wake-up alarm waits for it
  s = mk([{ ...walk, time: '06:40' }], { alarms: { wake: { list: [{ id: 'w1', time: '08:00', days: [0, 1, 2, 3, 4, 5, 6], on: true }] } } });
  assert.deepEqual(habits(s).map(hhmm), ['01 08:10', '02 08:10']);
  // Three habits, a week ahead: every reminder has its own id, apart from the meal and morning ones
  s = mk([{ ...walk, time: '06:40' }, { id: 'water_meals', cue: 'x', time: '09:00' }, { id: 'kitchen_closed', cue: 'After I finish washing up' }]);
  const all = buildReminders(s, now, { days: 7 });
  assert.equal(all.filter((n) => n.title.startsWith('Habit: ')).length, 21);
  assert.equal(new Set(all.map((n) => n.id)).size, all.length, 'ids unique');
  assert.ok(all.every((n) => n.id >= 100000), 'in the range the app clears and reschedules');
  assert.notEqual(habitReminderId(today, 0), reminderId(today, 'morning'));
});

test('evening reflection and diary: three questions, missed habits, and your own entries, kept safely', async () => {
  const { REFLECT_QUESTIONS, MISS_REASONS, MISS_KEYS, missTip, cleanReflect, cleanDiary, diaryDays, dayText, ANSWER_MAX, DIARY_MAX_CHARS, DIARY_MAX_ENTRIES, questionsFor, questionAsked } = await import('../js/engine/diary.js');
  // Three questions, one each for happiness, keeping going and hope — and every wording has what a field needs
  assert.deepEqual(REFLECT_QUESTIONS.map((x) => x.key), ['good', 'proud', 'hope']);
  assert.deepEqual(REFLECT_QUESTIONS.map((x) => x.aim), ['Happiness', 'Keeping going', 'Hope']);
  const ids = [];
  for (const x of REFLECT_QUESTIONS) for (const v of x.variants) {
    assert.ok(/^[a-z]+$/.test(v.id) && v.q.endsWith('?') && v.hint && v.placeholder.startsWith('e.g. '), `${x.key}/${v.id}`);
    assert.ok(v.q.length <= 70, `short enough to read at a glance: ${v.q}`);
    ids.push(v.id);
  }
  assert.equal(new Set(ids).size, ids.length, 'every wording has its own id');
  // The first wording of each is the one the app began with (and what an answer saved without a note belongs to)
  assert.deepEqual(REFLECT_QUESTIONS.map((x) => x.variants[0].q), ['What went well today?', 'What did you do today that you’re proud of?', 'What are you looking forward to tomorrow?']);
  // The course's exercises are all there: gratitude, savouring, kindness and connection, strengths, and WOOP's wish and obstacle
  assert.deepEqual(REFLECT_QUESTIONS.map((x) => x.variants.map((v) => v.id)), [['well', 'grateful', 'savor', 'kind'], ['proud', 'strength'], ['forward', 'woop']]);
  assert.match(questionAsked('hope', 'woop').q, /good day.*get in the way/);

  // One evening: always three, one per aim, and the same day always asks the same thing
  for (let i = 0; i < 40; i++) {
    const date = addDays('2026-11-20', i);
    const qs = questionsFor(date);
    assert.deepEqual(qs.map((x) => [x.key, x.aim]), [['good', 'Happiness'], ['proud', 'Keeping going'], ['hope', 'Hope']]);
    assert.deepEqual(questionsFor(date), qs);
  }
  // The wording turns: four evenings running are four different trios, every wording comes up, and then it repeats
  const trio = (date) => questionsFor(date).map((x) => x.id).join();
  const four = [0, 1, 2, 3].map((i) => trio(addDays('2026-12-01', i)));
  assert.equal(new Set(four).size, 4, four.join(' / '));
  assert.deepEqual([...new Set(four.join().split(','))].sort(), [...ids].sort());
  assert.equal(trio('2026-12-05'), trio('2026-12-01'));
  assert.notEqual(questionsFor('2026-12-01')[0].id, questionsFor('2026-12-02')[0].id, 'the happiness question changes every day');
  // Dates long ago or far ahead are no trouble
  assert.equal(questionsFor('2019-03-09').length, 3);
  assert.equal(questionsFor('2031-07-01').length, 3);
  // What a day was already asked and answered stays, whatever the turn says now; nonsense is ignored
  assert.deepEqual(questionsFor('2026-12-03', { good: 'kind', hope: 'woop' }).map((x) => x.id), ['kind', 'proud', 'woop']);
  assert.deepEqual(questionsFor('2026-12-03', { good: 'nope', proud: 7 }).map((x) => x.id), questionsFor('2026-12-03').map((x) => x.id));
  assert.equal(questionAsked('good', 'nope').id, 'well');
  assert.equal(questionAsked('good').id, 'well');
  assert.equal(questionAsked('nothing', 'well'), null);
  // …and is saved with the answer, so the diary can show the question that was really asked
  assert.deepEqual(cleanReflect({ good: 'The first coffee', asked: { good: 'savor', proud: 'strength', hope: 'bad' } }), { good: 'The first coffee', asked: { good: 'savor' } }, 'only for answers that exist, only known wordings');
  assert.deepEqual(diaryDays({ reflect: { '2026-12-01': { good: 'The first coffee', hope: 'No snacking', asked: { good: 'savor', hope: 'woop' } } } })[0].answers.map((x) => x.q), ['Which moment today would you like to remember?', 'What would make tomorrow a good day, and what could get in the way?']);

  // A day's reflection: any part on its own is worth keeping; rubbish is dropped
  assert.deepEqual(cleanReflect({ rate: 4 }), { rate: 4 });
  assert.deepEqual(cleanReflect({ good: '  A walk  ' }), { good: 'A walk' }, 'answers without a rating are kept');
  assert.deepEqual(cleanReflect({ rate: 9, note: ' prepped lunch ' }), { rate: 5, note: 'prepped lunch' });
  assert.deepEqual(cleanReflect({ rate: 0, proud: 'x'.repeat(500) }), { proud: 'x'.repeat(ANSWER_MAX) });
  assert.deepEqual(cleanReflect({ missed: { walk_after_meal: 'forgot', own_abc1: 'skip', 'bad id!': 'time', water_meals: 'because' } }), { missed: { walk_after_meal: 'forgot', own_abc1: 'skip' } });
  assert.deepEqual(cleanReflect({ missed: { walk_after_meal: 'forgot', gone: 'time' } }, ['walk_after_meal']), { missed: { walk_after_meal: 'forgot' } });
  for (const junk of [null, undefined, 'x', 7, [], {}, { rate: 'high' }, { good: '   ' }, { missed: [] }, { missed: { a: 1 } }]) assert.equal(cleanReflect(junk), null);

  // What got in the way → one kind, practical sentence; never a telling-off
  assert.deepEqual(MISS_KEYS, ['skip', ...Object.keys(MISS_REASONS)]);
  const walk = { title: '10-minute walk after a meal', tiny: 'Walk for 2 minutes after one meal' };
  for (const k of MISS_KEYS) {
    const tip = missTip(k, walk);
    assert.ok(tip.length > 20 && tip.length < 200, `${k}: ${tip}`);
    assert.doesNotMatch(tip, /should have|failed|lazy|excuse|must\b/i, tip);
  }
  assert.match(missTip('forgot', walk, false), /time of day.*reminder/);
  assert.doesNotMatch(missTip('forgot', walk, true), /reminder/, 'it already has a time: a reminder isn’t the answer');
  assert.match(missTip('time', walk), /Walk for 2 minutes after one meal/);
  assert.match(missTip('tired', walk), /Walk for 2 minutes after one meal/);
  assert.match(missTip('mood', walk), /^That’s normal/);
  assert.match(missTip('nonsense', walk), /don’t miss twice/);
  assert.ok(missTip('time', {}).includes('the small version'));

  // Diary entries: cleaned, in order, ids unique, capped
  const entries = cleanDiary([
    { id: 'b', date: '2026-12-01', time: '21:10', text: ' Evening ' },
    { id: 'a', date: '2026-12-01', time: '08:00', text: 'Morning' },
    { date: '2026-11-30', text: 'Yesterday' },
    { id: 'b', date: '2026-12-02', text: 'Same id again' },
    { date: 'someday', text: 'no date' }, { date: '2026-12-01', text: '   ' }, null, 'x',
    { id: 'long', date: '2026-12-03', time: '99:99', text: 'y'.repeat(5000) },
  ]);
  assert.deepEqual(entries.map((e) => [e.date, e.time || '', e.text.slice(0, 13)]), [['2026-11-30', '', 'Yesterday'], ['2026-12-01', '08:00', 'Morning'], ['2026-12-01', '21:10', 'Evening'], ['2026-12-02', '', 'Same id again'], ['2026-12-03', '', 'yyyyyyyyyyyyy']]);
  assert.equal(new Set(entries.map((e) => e.id)).size, entries.length, 'ids unique');
  assert.equal(entries[4].text.length, DIARY_MAX_CHARS);
  assert.deepEqual(cleanDiary('nope'), []);
  const many = cleanDiary(Array.from({ length: DIARY_MAX_ENTRIES + 50 }, (_, i) => ({ date: addDays('2024-01-01', i), text: `day ${i}` })));
  assert.equal(many.length, DIARY_MAX_ENTRIES);
  assert.equal(many[many.length - 1].text, `day ${DIARY_MAX_ENTRIES + 49}`, 'the newest are the ones kept');

  // Your journey by day, newest first: evening answers and diary entries side by side
  const state = {
    reflect: {
      '2026-12-01': { rate: 4, good: 'A walk in the sun', hope: 'Coffee with Sam', missed: { walk_after_meal: 'forgot', water_meals: 'time' } },
      '2026-11-29': { rate: 2 },
      '2026-11-28': {},
    },
    habits: { log: { '2026-12-01': { water_meals: true } } },
    diary: entries,
  };
  const days = diaryDays(state);
  assert.deepEqual(days.map((d) => d.date), ['2026-12-03', '2026-12-02', '2026-12-01', '2026-11-30', '2026-11-29']);
  const d1 = days.find((d) => d.date === '2026-12-01');
  assert.equal(d1.rate, 4);
  assert.deepEqual(d1.answers.map((a) => [a.key, a.q, a.text]), [['good', 'What went well today?', 'A walk in the sun'], ['hope', 'What are you looking forward to tomorrow?', 'Coffee with Sam']]);
  assert.deepEqual(d1.missed, [{ id: 'walk_after_meal', reason: 'forgot' }], 'a habit ticked after all is no longer listed as missed');
  assert.deepEqual(d1.entries.map((e) => e.text), ['Morning', 'Evening']);
  assert.deepEqual(days.find((d) => d.date === '2026-11-29'), { date: '2026-11-29', rate: 2, note: '', answers: [], missed: [], entries: [] });
  assert.deepEqual(diaryDays({}), []);

  // Sharing a day: your words, not the habits you missed
  const shared = dayText(d1, 'Tuesday 1 December');
  assert.equal(shared, 'Tuesday 1 December\n\nWhat went well today?\nA walk in the sun\n\nWhat are you looking forward to tomorrow?\nCoffee with Sam\n\nMorning\n\nEvening');
  assert.doesNotMatch(shared, /forgot|walk after a meal/i);

  // Saved and loaded through the store
  const { migrate, emptyState } = await import('../js/store.js');
  const s = migrate({ ...emptyState(), reflect: { '2026-12-01': { good: ' fine ', missed: { walk_after_meal: 'tired' } }, nope: { rate: 3 } }, diary: [{ date: '2026-12-01', text: 'Hello' }, { date: 'x', text: 'y' }] });
  assert.deepEqual(s.reflect, { '2026-12-01': { good: 'fine', missed: { walk_after_meal: 'tired' } } });
  assert.deepEqual(s.diary.map((e) => [e.date, e.text]), [['2026-12-01', 'Hello']]);
  assert.deepEqual(migrate({ ...emptyState(), diary: undefined }).diary, [], 'a save from before the diary');
});
