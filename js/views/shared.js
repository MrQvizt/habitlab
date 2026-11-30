// Pieces shared by several views.
import { esc, icon } from '../ui/dom.js';
import { byId, scaledNutrition, SLOT_LABEL, ingredientText } from '../engine/meals.js';
import * as store from '../store.js';
import { mealTimesOn } from '../engine/prep.js';
import { fibreFromLabel } from '../data/fooddb.js';
import { daysBetween, weekdayOf, planDayFor } from '../engine/util.js';

export function dayIndex(date) {
  return weekdayOf(date);
}

/**
 * The day's meals in the order you eat them, each with `time` in minutes: your usual times, or the
 * times you gave that day when you planned it the evening before.
 */
export function mealsFor(state, date) {
  const day = planDayFor(state, date);
  // Times you moved: for every same weekday ("lunch at 13:00 on Saturdays"), then for just this date
  // (from a meal's sheet, the calendar, or planning tomorrow). One rule, shared with alarms and reminders.
  const t = mealTimesOn(state, date, day.map((m) => m.slot));
  const weekly = state.prefs?.mealTimesByDay?.[weekdayOf(date)] || {};
  const once = state.mealTimes?.[date] || {};
  return day.map((m) => ({ ...m, time: t[m.slot] ?? 0, ...(once[m.slot] ? { moved: 'day' } : weekly[m.slot] ? { moved: 'weekday' } : {}) })).sort((a, b) => a.time - b.time);
}

/** Calories logged so far today (meal ticks + extras). */
export function eatenSoFar(state, date) {
  const log = state.mealLog[date] || {};
  let kcal = 0;
  for (const m of mealsFor(state, date)) {
    const entry = log[m.slot];
    if (entry?.status === 'ate') kcal += scaledNutrition(byId(m.recipeId), m.scale).kcal;
    else if (entry?.status === 'other') kcal += Number(entry.kcal) || 0;
  }
  for (const x of state.extras[date] || []) kcal += Number(x.kcal) || 0;
  return Math.round(kcal);
}

/** True when every planned meal has a status (eaten / something else / skipped). */
export function dayComplete(state, date) {
  const log = state.mealLog[date] || {};
  const meals = mealsFor(state, date);
  return meals.length > 0 && meals.every((m) => log[m.slot]);
}

/**
 * Intake used for learning your energy needs: only fully logged days count, so a half-logged
 * day can't look like a very low-calorie day and drag the estimate down.
 */
export function computeIntake(state, date) {
  return dayComplete(state, date) ? eatenSoFar(state, date) : 0;
}

export function proteinEaten(state, date) {
  const log = state.mealLog[date] || {};
  let p = 0;
  for (const m of mealsFor(state, date)) {
    if (log[m.slot]?.status === 'ate') p += scaledNutrition(byId(m.recipeId), m.scale).p;
    else if (log[m.slot]?.status === 'other') p += Number(log[m.slot].p) || 0;
  }
  for (const x of state.extras[date] || []) p += Number(x.p) || 0;
  return p;
}

/**
 * Fibre eaten on a date: planned meals you ticked, meals you logged as something else, and extras.
 * Things logged before fibre was saved are read back from their food names.
 */
export function fibreEaten(state, date) {
  const log = state.mealLog?.[date] || {};
  const logged = (x) => (x.fib != null ? Number(x.fib) || 0 : fibreFromLabel(x.label));
  let g = 0;
  for (const m of mealsFor(state, date)) {
    if (log[m.slot]?.status === 'ate') g += scaledNutrition(byId(m.recipeId), m.scale).fib;
    else if (log[m.slot]?.status === 'other') g += logged(log[m.slot]);
  }
  for (const x of state.extras?.[date] || []) g += logged(x);
  return g;
}

export function recipeDetails(m, units = 'metric', open = false) {
  const r = byId(m.recipeId);
  return `<details class="recipe" ${open ? 'open' : ''}><summary>Recipe & ingredients</summary>
    <ul class="ingredients">${r.ingredients.map(([fid, g]) => `<li>${esc(ingredientText(fid, g * m.scale, units))}</li>`).join('')}</ul>
    <ol>${r.steps.map((s) => `<li>${esc(s)}</li>`).join('')}</ol>
    <small class="muted">Season freely with herbs, spices, garlic, lemon, vinegar, mustard and salt to taste.</small></details>`;
}


export function slotLabel(slot) {
  return SLOT_LABEL[slot] || slot;
}


export function safetyNotices(state, levels = ['block', 'warn']) {
  const s = store.safety(state);
  return s.flags
    .filter((f) => levels.includes(f.level))
    .map((f) => `<div class="notice ${f.level === 'block' ? 'block' : f.level === 'warn' ? 'warn' : 'info'}">${icon(f.level === 'info' ? 'info' : 'alert')}<div>${esc(f.text)}</div></div>`)
    .join('');
}

export function checkinDue(state, date) {
  const last = state.checkins.length ? state.checkins[state.checkins.length - 1].date : state.profile.startDate;
  return daysBetween(last, date) >= 7;
}

/** Update one meal's log status for a date (returns the mutated state). */
export function setMealStatus(st, date, slot, fn) {
  const day = { ...(st.mealLog[date] || {}) };
  const next = fn(day[slot]);
  if (next) day[slot] = next;
  else delete day[slot];
  st.mealLog[date] = day;
  st.intake[date] = computeIntake(st, date);
  if (Object.keys(day).length && st.habits.active.some((a) => a.id === 'log_meals') && !store.habitHidden(st, 'log_meals')) st.habits.log[date] = { ...(st.habits.log[date] || {}), log_meals: true };
  return st;
}

/** After a swap or pick, flag the changed slot (and keep earlier flags) so plan rebuilds keep it. */
export function markChosen(meals, previous, slot) {
  const prev = Object.fromEntries((previous || []).map((m) => [m.slot, m]));
  return meals.map((m) => ({ ...m, chosen: m.slot === slot || (prev[m.slot]?.chosen && prev[m.slot].recipeId === m.recipeId) || undefined }));
}
