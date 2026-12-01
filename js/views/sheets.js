// Bottom-sheet flows shared by Today and Meals: a meal's detail + logging, weigh-in stepper,
// extra food and habit detail. Every reversible change offers Undo instead of asking first.
import { esc, icon, fmtNum, toKg, weightNum } from '../ui/dom.js';
import { openSheet, closeSheet, updateSheet } from '../ui/sheet.js';
import * as store from '../store.js';
import { logDate, validLogDate } from '../viewdate.js';
import { pickerHtml, startPick, pickResult, picked, foodActions } from './foodpick.js';
import { planActions } from './planmove.js';
import { totalOf } from '../data/fooddb.js';
import { mealsFor, setMealStatus, markChosen, dayIndex, computeIntake } from './shared.js';
import { byId, scaledNutrition, swapTo, swapOptions, ingredientText, SLOT_LABEL } from '../engine/meals.js';
import { habitById, streak, habitLevels, levelIndex, levelValue } from '../engine/habits.js';
import { round, weekStart, isoDate, addDays } from '../engine/util.js';
import { toHHMM } from '../engine/schedule.js';
import { HOW, howOf, howLabel, dayPlan } from '../engine/prep.js';
import { weighsDaily, weighDaysText } from '../engine/weigh.js';

const SLOT_ICON = { breakfast: 'today', lunch: 'meals', dinner: 'meals', snack: 'star', snack2: 'star', snack3: 'star' };
export const slotIcon = (slot) => SLOT_ICON[slot] || 'meals';

function units(state) {
  return state.profile.units === 'imperial' ? 'imperial' : 'metric';
}

// ---------- Meal ----------
function mealSheetHtml(state, date, slot, mode = '') {
  const meal = mealsFor(state, date).find((m) => m.slot === slot);
  if (!meal) return '<p class="muted">This meal isn’t in the plan any more.</p>';
  const r = byId(meal.recipeId);
  const n = scaledNutrition(r, meal.scale);
  const show = !store.habitsOnly(state);
  const status = state.mealLog?.[date]?.[slot]?.status;
  const isToday = date === store.today();
  const u = units(state);
  const facts = [
    `${icon('clock', 'tiny')} ${meal.leftover ? 'leftovers' : `${r.minutes} min`}`,
    ...(show ? [`${fmtNum(n.kcal, 10)} kcal`, `${Math.round(n.p)} g protein`, `${Math.round(n.fib)} g fibre`] : []),
    ...(r.batch ? ['batch-friendly'] : []),
    ...(r.nocook ? ['no-cook'] : []),
  ];
  const fav = (state.prefs.favorites || []).includes(r.id);
  // What you planned the evening before: a lunchbox, a prepped meal, or eating out (with your intention).
  const how = howOf(state, date, slot);
  const mindful = dayPlan(state, date).mindful[slot] || '';
  const planNote = how === 'home' ? '' : `<div class="meal-plan-note"><span class="e" aria-hidden="true">${HOW[how].emoji}</span><div><strong>${how === 'out' ? 'Eating out' : how === 'packed' ? (slot.startsWith('snack') ? 'Packed to take along' : 'From your lunchbox') : 'Meal-prepped'}</strong>${how === 'out' ? (mindful ? `Your intention: “${esc(mindful)}”` : 'Choose something you’ll enjoy, and eat it slowly.') : how === 'packed' ? 'You planned to take this one with you.' : 'Made ahead — just heat and eat.'}</div></div>`;
  const statusLine = status === 'ate' ? 'Logged as eaten' : status === 'skip' ? 'Logged as skipped' : status === 'other' ? `Logged: ${state.mealLog[date][slot].label || 'something else'}${show ? ` (${fmtNum(state.mealLog[date][slot].kcal)} kcal)` : ''}` : '';
  const other = mode === 'other'
    ? `<form data-form="sheetMealOtherSave" data-date="${date}" data-slot="${slot}" class="card flat" style="margin:12px 0">
        <div class="over" style="margin-bottom:8px">What did you have instead?</div>
        ${pickerHtml(show, state)}
        <details class="food-manual" ${picked().length ? '' : ''}><summary>Not in the list? Type it</summary>
          <label class="field" style="margin:8px 0 0"><span>What was it?</span><input type="text" name="label" maxlength="60" placeholder="e.g. leftovers at work"></label>
        </details>
        ${show ? `<label class="field" style="margin:10px 0 0"><span>Calories ${picked().length ? '<span class="hint">from your picks — change it if you like</span>' : '<span class="hint">a guess is fine</span>'}</span>
          ${picked().length ? '' : `<div class="quick-chips">${[300, 500, 700, 900].map((k) => `<button type="button" data-action="sheetQuickKcal" data-v="${k}">${k}</button>`).join('')}</div>`}
          <div class="inline-inputs"><input type="number" name="kcal" inputmode="numeric" min="0" max="5000" value="${picked().length ? totalOf(picked()).kcal : 500}"><span class="unit">kcal</span></div></label>` : ''}
        <div class="row" style="margin-top:12px"><button class="btn primary">Save</button><button type="button" class="btn ghost" data-action="sheetMealBack" data-date="${date}" data-slot="${slot}">Cancel</button></div>
      </form>`
    : '';
  return `<div class="sheet-head"><div><div class="over">${esc(SLOT_LABEL[slot] || slot)}${isToday ? '' : ` · ${esc(new Date(date + 'T12:00').toLocaleDateString(undefined, { weekday: 'long' }))}`}</div><h2>${esc(r.name)}</h2></div>
      <button class="icon-btn" data-action="sheetClose" aria-label="Close">${icon('x')}</button></div>
    ${timeRow(state, date, slot, meal, mode === 'time')}
    <div class="facts">${facts.map((f) => `<span class="tag">${f}</span>`).join('')}</div>
    ${statusLine ? `<div class="notice ok" style="margin:14px 0 0">${icon('check')}<div class="grow">${esc(statusLine)}</div><button class="btn small ghost" data-action="sheetMealClear" data-date="${date}" data-slot="${slot}">Clear</button></div>` : ''}
    ${other ? '' : planNote}
    ${other || (date <= store.today() ? (how === 'out' ? `<div class="actions-grid">
      <button class="btn primary full" data-action="sheetMealOther" data-date="${date}" data-slot="${slot}">${icon('check')}Log what I had</button>
      <button class="btn" data-action="sheetMealAte" data-date="${date}" data-slot="${slot}">I ate the planned meal</button>
      <button class="btn" data-action="sheetMealSkip" data-date="${date}" data-slot="${slot}">Skipped it</button>
    </div>` : `<div class="actions-grid">
      <button class="btn primary full" data-action="sheetMealAte" data-date="${date}" data-slot="${slot}">${icon('check')}I ate this</button>
      <button class="btn" data-action="sheetMealOther" data-date="${date}" data-slot="${slot}">Something else</button>
      <button class="btn" data-action="sheetMealSkip" data-date="${date}" data-slot="${slot}">Skipped it</button>
    </div>`) : '<div style="height:12px"></div>')}
    <div class="row" style="gap:8px">
      <button class="btn tonal small" data-action="sheetMealSwap" data-date="${date}" data-slot="${slot}">${icon('swap')}Swap</button>
      <a class="btn tonal small" href="#/meals/recipes/${slot}/${dayIndex(date)}">Choose a recipe</a>
      <button class="btn small ${fav ? 'on' : ''}" data-action="sheetFav" data-id="${r.id}" data-date="${date}" data-slot="${slot}" aria-pressed="${fav}">${icon('star')}${fav ? 'Favourite' : 'Favourite'}</button>
    </div>
    <div class="section-title">Ingredients${meal.scale !== 1 ? ` <span class="muted" style="font-weight:500">· your portion</span>` : ''}</div>
    <ul class="ingredients">${r.ingredients.map(([fid, g]) => `<li>${esc(ingredientText(fid, g * meal.scale, u))}</li>`).join('')}</ul>
    <div class="section-title">Method</div>
    <ol class="steps">${r.steps.map((s) => `<li>${esc(s)}</li>`).join('')}</ol>
    <p class="muted" style="font-size:var(--text-sm);margin-top:12px">Season freely with herbs, spices, garlic, lemon, vinegar and mustard.</p>
    <button class="btn ghost small danger" data-action="sheetBlock" data-id="${r.id}" style="margin-top:4px">Don’t suggest this recipe again</button>`;
}

/** Meal rows (shared by Today and Meals). Ticking is possible for today and past days. */
export function mealRows(state, date) {
  return mealRowList(state, date).map((x) => x.html).join('');
}

/** One `<li>` per planned meal, with its slot and time (Today interleaves them with habits). */
export function mealRowList(state, date) {
  const meals = mealsFor(state, date);
  const log = state.mealLog[date] || {};
  const show = !store.habitsOnly(state);
  const canLog = date <= store.today();
  const favs = new Set(state.prefs.favorites || []);
  return meals.map((m) => {
    const r = byId(m.recipeId);
    const n = scaledNutrition(r, m.scale);
    const st = log[m.slot]?.status;
    const how = howOf(state, date, m.slot); // planned the evening before: lunchbox, prepped, eating out
    const mindful = how === 'out' ? dayPlan(state, date).mindful[m.slot] : '';
    const planned = how === 'home' ? '' : how === 'out' ? `${HOW.out.emoji} Eating out${mindful ? ` · “${esc(mindful)}”` : ''}` : `${HOW[how].emoji} ${esc(howLabel(how, m.slot))}`;
    const sub = st === 'skip' ? 'Skipped' : st === 'other' ? `${esc(log[m.slot].label || 'Something else')}${show ? ` · ${fmtNum(log[m.slot].kcal)} kcal` : ''}` : how === 'out' ? planned : `${planned ? `${planned} · ` : ''}${m.leftover ? 'Leftovers' : `${r.minutes} min`}${show ? ` · ${Math.round(n.p)} g protein` : ''}${r.batch && !m.leftover ? ' · batch' : ''}`;
    const lead = canLog
      ? `<button class="check ${st === 'ate' || st === 'other' ? 'on' : st === 'skip' ? 'skip' : ''}" data-action="mealCheck" data-date="${date}" data-slot="${m.slot}" aria-pressed="${!!st}" aria-label="${st ? 'Clear log for' : 'Mark eaten:'} ${esc(r.name)}">${st === 'skip' ? icon('x') : icon('check')}</button>`
      : `<span class="slot-ico">${icon(slotIcon(m.slot))}</span>`;
    return `<li class="k-meal ${st ? 'is-done' : ''}"><div class="lrow ${st ? 'done' : ''}">${lead}
      <button class="body row-btn" data-action="openMeal" data-slot="${m.slot}" data-date="${date}"><div class="over"><span class="meal-time">${toHHMM(m.time)}</span> ${esc(SLOT_LABEL[m.slot] || m.slot)}${show ? ` · ${fmtNum(n.kcal, 10)} kcal` : ''}${favs.has(r.id) ? ' · ★' : ''}</div><div class="title"><span>${esc(r.name)}</span></div><div class="sub">${sub}</div></button>
      <span class="trail" aria-hidden="true">${icon('chevron')}</span></div></li>`;
  }).map((html, i) => ({ slot: meals[i].slot, time: meals[i].time, done: !!log[meals[i].slot], html }));
}

// ---------- Meal time (just this day, or every same weekday) ----------
const DAY_NAME = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
function timeRow(state, date, slot, meal, open) {
  const t = toHHMM(meal.time);
  const moved = meal.moved === 'day' ? 'moved for this day' : meal.moved === 'weekday' ? `every ${DAY_NAME[dayIndex(date)]}` : '';
  if (!open) return `<button class="meal-time-row" data-action="sheetMealTime" data-date="${date}" data-slot="${slot}">${icon('clock')}<strong>${t}</strong>${moved ? `<span class="muted">· ${moved}</span>` : ''}<span class="grow"></span><span class="link">Change time</span></button>`;
  const shift = (d) => `<button type="button" data-action="sheetTimeShift" data-d="${d}">${d > 0 ? '+' : '−'}${Math.abs(d)} min</button>`;
  return `<form class="meal-time-edit" data-form="sheetMealTimeSave" data-date="${date}" data-slot="${slot}">
    <div class="row" style="gap:10px;flex-wrap:wrap"><input type="time" name="time" value="${t}" aria-label="New time" required><div class="quick-chips" style="margin:0">${shift(-30)}${shift(-15)}${shift(15)}${shift(30)}</div></div>
    <div class="segmented" role="radiogroup" aria-label="For which days" style="margin:10px 0">
      <label><input type="radio" name="scope" value="day" checked><span>Just this ${DAY_NAME[dayIndex(date)]}</span></label>
      <label><input type="radio" name="scope" value="weekday"><span>Every ${DAY_NAME[dayIndex(date)]}</span></label></div>
    <div class="row" style="gap:8px"><button class="btn primary small">Save time</button>${meal.moved ? `<button type="button" class="btn ghost small" data-action="sheetMealTimeReset" data-date="${date}" data-slot="${slot}">Back to usual time</button>` : ''}<button type="button" class="btn ghost small" data-action="sheetMealBack" data-date="${date}" data-slot="${slot}">Cancel</button></div>
    <p class="muted" style="font-size:var(--text-xs);margin:8px 0 0">Your usual times follow your day in <a href="#/settings/day">Day &amp; week</a>.</p>
  </form>`;
}

// ---------- Swap chooser ----------
let swapShown = { key: '', ids: [], scope: 'day' };
function sameMealDays(state, date, slot, recipeId) {
  const wk = weekStart(date);
  const from = dayIndex(date);
  const out = [];
  for (let d = 0; d < 7; d++) {
    if (addDays(wk, d) < date && d !== from) continue;
    if (state.plans[wk]?.days[d]?.find((m) => m.slot === slot)?.recipeId === recipeId) out.push(d);
  }
  return out.length ? out : [from];
}
function swapSheetHtml(state, date, slot, more = false) {
  const wk = weekStart(date);
  const di = dayIndex(date);
  const day = state.plans[wk].days[di];
  const cur = day.find((m) => m.slot === slot);
  const t = store.targets(state, date);
  const key = `${date}|${slot}`;
  if (swapShown.key !== key) swapShown = { key, ids: [], scope: 'day' };
  if (more || !swapShown.ids.length) swapShown.ids = swapOptions(t, state.prefs, day, slot, 5, more ? swapShown.ids : []);
  const show = !store.habitsOnly(state);
  const same = sameMealDays(state, date, slot, cur?.recipeId);
  const option = (id) => {
    const r = byId(id);
    const m = swapTo(t, state.prefs, day, slot, id).find((x) => x.slot === slot);
    const n = scaledNutrition(r, m?.scale || 1);
    const fav = (state.prefs.favorites || []).includes(id);
    return `<li><button class="swap-opt" data-action="sheetSwapTo" data-date="${date}" data-slot="${slot}" data-recipe="${esc(id)}">
      <span class="grow"><strong>${fav ? '★ ' : ''}${esc(r.name)}</strong><small>${r.minutes} min${show ? ` · ${fmtNum(n.kcal, 10)} kcal · ${Math.round(n.p)} g protein · ${Math.round(n.fib)} g fibre` : ''}${r.batch ? ' · batch-friendly' : ''}${r.nocook ? ' · no-cook' : ''}</small></span>${icon('chevron')}</button></li>`;
  };
  return `<div class="sheet-head"><div><div class="over">Swap ${esc((SLOT_LABEL[slot] || slot).toLowerCase())}</div><h2>Instead of ${esc(byId(cur.recipeId).name)}</h2></div><button class="icon-btn" data-action="sheetClose" aria-label="Close">${icon('x')}</button></div>
    ${same.length > 1 ? `<div class="segmented" role="radiogroup" aria-label="Where to swap" style="margin-bottom:10px"><button role="radio" class="${swapShown.scope === 'day' ? 'on' : ''}" aria-checked="${swapShown.scope === 'day'}" data-action="sheetSwapScope" data-scope="day" data-date="${date}" data-slot="${slot}">Just this day</button><button role="radio" class="${swapShown.scope === 'week' ? 'on' : ''}" aria-checked="${swapShown.scope === 'week'}" data-action="sheetSwapScope" data-scope="week" data-date="${date}" data-slot="${slot}">All ${same.length} days it’s planned</button></div>` : ''}
    <ul class="swap-list">${swapShown.ids.map(option).join('') || '<li class="muted">No other meals fit your settings for this slot.</li>'}</ul>
    <div class="row" style="gap:8px;margin-top:10px;flex-wrap:wrap">
      <button class="btn tonal small" data-action="sheetSwapMore" data-date="${date}" data-slot="${slot}">${icon('swap')}Other ideas</button>
      <a class="btn tonal small" href="#/meals/recipes/${slot}/${di}">See all recipes</a>
      <button class="btn ghost small" data-action="sheetMealBack" data-date="${date}" data-slot="${slot}">Keep it</button>
    </div>
    <p class="muted" style="font-size:var(--text-xs);margin-top:10px">Portions adjust so the day still adds up.</p>`;
}

/** Open the swap chooser straight away (from the week plan). */
export function openSwap(ctx, date, slot) {
  swapShown = { key: '', ids: [], scope: 'day' };
  openSheet(swapSheetHtml(ctx.state, date, slot), { label: 'Swap a meal' });
}

export function openMeal(ctx, date, slot) {
  openSheet(mealSheetHtml(ctx.state, date, slot), { label: 'Meal details' });
}

/** A planned meal's log with the food picker open ("something else"): what you had when eating out. */
function openMealOther(ctx, date, slot) {
  startPick(() => updateSheet(mealSheetHtml(ctx.state, date, slot, 'other')));
  openSheet(mealSheetHtml(ctx.state, date, slot, 'other'), { label: 'Log a meal' });
}

/**
 * "Log it" on a meal alarm or reminder (#/today/log/lunch): that meal's log for today — or, if the
 * meal isn't in today's plan, the sheet for adding something you ate.
 */
export function openMealLog(ctx, slot) {
  const date = store.today();
  if (mealsFor(ctx.state, date).some((m) => m.slot === slot)) return openMeal(ctx, date, slot);
  sheetActions.openExtra(null, null, ctx);
}

// ---------- Weigh-in ----------
function dateChips(name = 'date') {
  const t = store.today();
  const opts = [[t, 'Today'], [addDays(t, -1), 'Yesterday'], [addDays(t, -2), new Date(addDays(t, -2) + 'T12:00').toLocaleDateString(undefined, { weekday: 'long' })]];
  const cur = logDate();
  if (!opts.some(([v]) => v === cur)) opts.push([cur, new Date(cur + 'T12:00').toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' })]);
  return `<div class="segmented" role="radiogroup" aria-label="Date" style="margin:4px 0 6px">${opts.map(([v, l]) => `<label><input type="radio" name="${name}" value="${v}" ${v === cur ? 'checked' : ''}><span>${esc(l)}</span></label>`).join('')}</div>`;
}

function weighSheetHtml(state, withDate = false) {
  const u = units(state);
  const date = logDate();
  const todays = state.weights.find((w) => w.date === date);
  const last = todays?.kg ?? state.weights[state.weights.length - 1]?.kg ?? state.profile.weightKg;
  const v = round(weightNum(last, u), 0.1).toFixed(1);
  const step = u === 'imperial' ? 0.2 : 0.1;
  return `<div class="sheet-head"><div><div class="over">Weigh-in</div><h2>${todays ? 'Update today’s weight' : 'Today’s weight'}</h2></div><button class="icon-btn" data-action="sheetClose" aria-label="Close">${icon('x')}</button></div>
    <p class="muted" style="margin:0">${weighsDaily(state) ? 'Same time each morning, after the bathroom. Daily numbers bounce with water — the trend is what counts.' : 'Same time of the morning each time, after the bathroom. A single number bounces with water — the trend is what counts.'}</p>
    <p class="muted" style="margin:6px 0 0;font-size:var(--text-sm)">You weigh in ${esc(weighDaysText(state))}. <a href="#/settings/profile">Change how often</a></p>
    <form data-form="sheetWeigh">
      ${withDate ? dateChips() : ''}
      <div class="stepper">
        <button type="button" data-action="sheetStep" data-d="${-step}" aria-label="Decrease">−</button>
        <div class="val"><input name="w" type="number" inputmode="decimal" step="${step}" value="${v}" aria-label="Weight in ${u === 'imperial' ? 'pounds' : 'kilograms'}"><span class="unit">${u === 'imperial' ? 'lb' : 'kg'}</span></div>
        <button type="button" data-action="sheetStep" data-d="${step}" aria-label="Increase">+</button>
      </div>
      <button class="btn primary large block" style="margin-top:14px">Save weigh-in</button>
    </form>`;
}

// ---------- Extra food ----------
const nowHHMM = () => {
  const d = new Date();
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
};

function extraSheetHtml(state) {
  const show = !store.habitsOnly(state);
  const n = picked().length;
  return `<div class="sheet-head"><div><div class="over">Not on the plan</div><h2>Add something you ate</h2></div><button class="icon-btn" data-action="sheetClose" aria-label="Close">${icon('x')}</button></div>
    <form data-form="sheetExtra">
      ${pickerHtml(show, state)}
      <details class="food-manual" ${n ? '' : ''}><summary>Not in the list? Type it</summary>
        <label class="field" style="margin:8px 0 0"><span>What was it?</span><input type="text" name="label" maxlength="60" placeholder="e.g. leftovers, a snack at work"></label>
      </details>
      ${show ? `<label class="field" style="margin-top:10px"><span>Calories ${n ? '<span class="hint">from your picks — change it if you like</span>' : '<span class="hint">roughly</span>'}</span>${n ? '' : `<div class="quick-chips">${[50, 100, 150, 250, 400].map((k) => `<button type="button" data-action="sheetQuickKcal" data-v="${k}">${k}</button>`).join('')}</div>`}<div class="inline-inputs"><input type="number" name="kcal" inputmode="numeric" min="0" max="5000" placeholder="kcal" value="${n ? totalOf(picked()).kcal : ''}"><span class="unit">kcal</span></div></label>` : ''}
      <label class="field" style="margin-top:10px"><span>When did you have it?</span><input type="time" name="at" value="${logDate() === store.today() ? nowHHMM() : ''}" aria-label="Time eaten"></label>
      <button class="btn primary large block">Add</button>
      <p class="muted" style="font-size:var(--text-sm);margin-top:10px">Logging honestly is what matters — it earns the same as eating to plan.</p>
    </form>`;
}

// ---------- Habit ----------
/** "How did it go?" — every level counts; the last is the full habit. */
export function habitLevelsHtml(state, id) {
  const date = logDate();
  const cur = levelIndex(id, state.habits.log[date]?.[id]);
  const levels = habitLevels(id);
  return `<div class="level-list" role="radiogroup" aria-label="How did it go?">${levels.map((l, i) => `<button type="button" class="level-opt ${cur === i ? 'on' : ''} ${l.full ? 'full' : ''}" role="radio" aria-checked="${cur === i}" data-action="sheetHabitLevel" data-id="${id}" data-level="${i}">
      <span class="lv-dots" aria-hidden="true">${levels.map((_, j) => `<i class="${j <= i ? 'on' : ''}"></i>`).join('')}</span>
      <span class="lv-label">${esc(l.label)}<small>${l.full ? 'The full habit' : i === 0 ? 'Small win — it still counts' : 'Getting there'}</small></span>
      <span class="lv-xp">+${l.xp} XP</span></button>`).join('')}</div>
    ${cur >= 0 ? `<button class="btn ghost small" data-action="sheetHabitLevel" data-id="${id}" data-level="-1">Not done today</button>` : ''}`;
}

function habitSheetHtml(state, id) {
  const a = state.habits.active.find((x) => x.id === id);
  const h = habitById(id);
  if (!a || !h) return '';
  const date = logDate();
  const st = streak(state.habits.log, id, date);
  return `<div class="sheet-head"><div><div class="over">Habit · ${st}-day streak</div><h2>${esc(h.title)}</h2></div><button class="icon-btn" data-action="sheetClose" aria-label="Close">${icon('x')}</button></div>
    <p class="muted" style="margin:-4px 0 12px">${esc(a.cue)} → ${esc(h.title.toLowerCase())}</p>
    <div class="section-title" style="margin-top:0">How did it go today?</div>
    ${habitLevelsHtml(state, id)}
    <p class="muted" style="font-size:var(--text-sm);margin-top:14px">${esc(h.why)} <a href="#/learn/${esc(h.ev)}">Why this works</a></p>
    <a class="btn ghost small" href="#/habits">Edit plan & history</a>`;
}

/** Actions to spread into a view's `actions`. */
export const sheetActions = {
  ...foodActions,
  ...planActions,
  mealCheck(el, ev, ctx) {
    const date = el.dataset.date || logDate();
    const slot = el.dataset.slot;
    const cur = ctx.state.mealLog[date]?.[slot];
    if (cur) ctx.undoable('Log cleared', (st) => setMealStatus(st, date, slot, () => null));
    // Eating out: you didn't have the planned recipe, so the tick asks what you had instead.
    else if (howOf(ctx.state, date, slot) === 'out') openMealOther(ctx, date, slot);
    else ctx.undoable('Meal logged', (st) => setMealStatus(st, date, slot, () => ({ status: 'ate' })));
  },
  sheetFav(el, ev, ctx) {
    const id = el.dataset.id;
    const on = (ctx.state.prefs.favorites || []).includes(id);
    ctx.update((st) => {
      const f = new Set(st.prefs.favorites || []);
      on ? f.delete(id) : f.add(id);
      st.prefs.favorites = [...f];
      return keepCurrentPlan(st);
    });
    updateSheet(mealSheetHtml(ctx.state, el.dataset.date, el.dataset.slot));
    ctx.toast(on ? 'Removed from favourites' : 'Favourite saved — it’ll come up more often');
  },
  sheetBlock(el, ev, ctx) {
    const id = el.dataset.id;
    closeSheet();
    ctx.undoable('Won’t be suggested again', (st) => {
      st.prefs.blockedRecipes = [...new Set([...(st.prefs.blockedRecipes || []), id])];
      st.prefs.favorites = (st.prefs.favorites || []).filter((x) => x !== id);
      return st;
    });
  },
  sheetClose() {
    closeSheet();
  },
  openMeal(el, ev, ctx) {
    openMeal(ctx, el.dataset.date || logDate(), el.dataset.slot);
  },
  sheetMealAte(el, ev, ctx) {
    const { date, slot } = el.dataset;
    closeSheet();
    ctx.undoable('Meal logged', (st) => setMealStatus(st, date, slot, () => ({ status: 'ate' })));
  },
  sheetMealSkip(el, ev, ctx) {
    const { date, slot } = el.dataset;
    closeSheet();
    ctx.undoable('Marked as skipped', (st) => setMealStatus(st, date, slot, () => ({ status: 'skip' })));
  },
  sheetMealClear(el, ev, ctx) {
    const { date, slot } = el.dataset;
    closeSheet();
    ctx.undoable('Log cleared', (st) => setMealStatus(st, date, slot, () => null));
  },
  sheetMealOther(el, ev, ctx) {
    const { date, slot } = el.dataset;
    startPick(() => updateSheet(mealSheetHtml(ctx.state, date, slot, 'other')));
    updateSheet(mealSheetHtml(ctx.state, date, slot, 'other'));
    setTimeout(() => document.querySelector('.sheet [data-food-search]')?.focus(), 30);
  },
  sheetMealBack(el, ev, ctx) {
    updateSheet(mealSheetHtml(ctx.state, el.dataset.date, el.dataset.slot));
  },
  sheetQuickKcal(el) {
    const input = el.closest('form').querySelector('input[name=kcal]');
    if (input) input.value = el.dataset.v;
  },
  sheetMealOtherSave(form, ev, ctx, data) {
    const { date, slot } = form.dataset;
    closeSheet();
    const r = pickResult({ ...data, kcal: data.kcal ?? '' });
    ctx.undoable('Logged', (st) => setMealStatus(st, date, slot, () => ({ status: 'other', kcal: r.kcal, p: r.p, ...(r.fib ? { fib: r.fib } : {}), ...(r.label ? { label: r.label } : {}) })));
  },
  sheetMealTime(el, ev, ctx) {
    updateSheet(mealSheetHtml(ctx.state, el.dataset.date, el.dataset.slot, 'time'));
  },
  sheetTimeShift(el) {
    const input = el.closest('form').querySelector('input[name=time]');
    const [h, m] = input.value.split(':').map(Number);
    const t = Math.max(0, Math.min(23 * 60 + 45, h * 60 + m + Number(el.dataset.d)));
    input.value = toHHMM(t);
  },
  sheetMealTimeSave(form, ev, ctx, data) {
    const { date, slot } = form.dataset;
    if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(data.time || '')) return;
    const wd = dayIndex(date);
    ctx.update((st) => {
      if (data.scope === 'weekday') {
        st.prefs.mealTimesByDay = { ...(st.prefs.mealTimesByDay || {}), [wd]: { ...(st.prefs.mealTimesByDay?.[wd] || {}), [slot]: data.time } };
        if (st.mealTimes?.[date]?.[slot]) delete st.mealTimes[date][slot];
      } else st.mealTimes = { ...(st.mealTimes || {}), [date]: { ...(st.mealTimes?.[date] || {}), [slot]: data.time } };
      return st;
    });
    updateSheet(mealSheetHtml(ctx.state, date, slot));
    ctx.toast(`${SLOT_LABEL[slot] || 'Meal'} at ${data.time}${data.scope === 'weekday' ? ` every ${DAY_NAME[wd]}` : ''}`);
  },
  sheetMealTimeReset(el, ev, ctx) {
    const { date, slot } = el.dataset;
    const wd = dayIndex(date);
    ctx.update((st) => {
      if (st.mealTimes?.[date]) delete st.mealTimes[date][slot];
      if (st.prefs.mealTimesByDay?.[wd]) delete st.prefs.mealTimesByDay[wd][slot];
      return st;
    });
    updateSheet(mealSheetHtml(ctx.state, date, slot));
  },
  /** Swap: a few meals that fit this slot, side by side — you choose (and where it applies). */
  sheetMealSwap(el, ev, ctx) {
    const { date, slot } = el.dataset;
    swapShown = { key: `${date}|${slot}`, ids: [], scope: 'day' };
    updateSheet(swapSheetHtml(ctx.state, date, slot));
  },
  sheetSwapMore(el, ev, ctx) {
    updateSheet(swapSheetHtml(ctx.state, el.dataset.date, el.dataset.slot, true));
  },
  sheetSwapScope(el, ev, ctx) {
    swapShown.scope = el.dataset.scope;
    updateSheet(swapSheetHtml(ctx.state, el.dataset.date, el.dataset.slot));
  },
  sheetSwapTo(el, ev, ctx) {
    const { date, slot, recipe } = el.dataset;
    const s = ctx.state;
    const wk = weekStart(date);
    const di = dayIndex(date);
    const current = s.plans[wk].days[di].find((m) => m.slot === slot)?.recipeId;
    // "Everywhere this week": every day from this one on that has the same meal in this slot.
    const days = swapShown.scope === 'week' ? sameMealDays(s, date, slot, current) : [di];
    const prev = structuredClone(s);
    ctx.update((st) => {
      for (const d of days) {
        const dayDate = addDays(wk, d);
        st.plans[wk].days[d] = markChosen(swapTo(store.targets(st, dayDate), st.prefs, st.plans[wk].days[d], slot, recipe), st.plans[wk].days[d], slot);
      }
      return st;
    });
    updateSheet(mealSheetHtml(ctx.state, date, slot));
    ctx.toast(`Swapped for ${byId(recipe).name}${days.length > 1 ? ` on ${days.length} days` : ''}`, { action: { label: 'Undo', run: () => (ctx.set(prev, { quiet: true }), closeSheet()) } });
  },
  /** A habit in your schedule: tick it today, fill in a past day, or just see it ahead. */
  calHabit(el, ev, ctx) {
    const d = el.dataset.date;
    const today = store.today();
    if (d === today) return sheetActions.openHabit(el, ev, ctx);
    if (d < today && d >= addDays(today, -7)) return ctx.go(`#/today/${d}`);
    ctx.toast(d > today ? 'You’ll tick this off on the day. Drag it to change its time.' : 'That day is too long ago to change.');
  },
  calWeigh(el, ev, ctx) {
    if (el.dataset.date > store.today()) return ctx.toast('Weigh in on the morning itself.');
    sheetActions.openWeigh({ dataset: { pickDate: el.dataset.date === store.today() ? '' : '1' } }, ev, ctx);
  },  openWeigh(el, ev, ctx) {
    openSheet(weighSheetHtml(ctx.state, el.dataset.pickDate === '1'), { label: 'Weigh-in' });
  },
  openWaist(el, ev, ctx) {
    const u = units(ctx.state);
    const last = (ctx.state.waist || []).slice(-1)[0]?.cm ?? 100;
    const v = u === 'imperial' ? round(last / 2.54, 0.5) : round(last, 0.5);
    openSheet(`<div class="sheet-head"><div><div class="over">Waist</div><h2>Waist measurement</h2></div><button class="icon-btn" data-action="sheetClose" aria-label="Close">${icon('x')}</button></div>
      <p class="muted" style="margin:0">Around your middle, level with your belly button, breathing out.</p>
      <form data-form="sheetWaist"><div class="stepper"><button type="button" data-action="sheetStep" data-d="-0.5" aria-label="Decrease">−</button>
        <div class="val"><input name="v" type="number" inputmode="decimal" step="0.5" value="${v.toFixed(1)}" aria-label="Waist"><span class="unit">${u === 'imperial' ? 'in' : 'cm'}</span></div>
        <button type="button" data-action="sheetStep" data-d="0.5" aria-label="Increase">+</button></div>
        <button class="btn primary large block" style="margin-top:14px">Save</button></form>`, { label: 'Waist' });
  },
  sheetWaist(form, ev, ctx, data) {
    const u = units(ctx.state);
    const v = Number(data.v);
    if (!(v > 20)) return;
    const cm = u === 'imperial' ? round(v * 2.54, 0.5) : v;
    const date = logDate();
    closeSheet();
    ctx.undoable('Waist saved', (st) => {
      st.waist = (st.waist || []).filter((w) => w.date !== date).concat({ date, cm });
      return st;
    });
  },
  sheetStep(el) {
    const input = el.closest('form').querySelector('input[type=number]');
    const d = Number(el.dataset.d);
    const dec = String(d).includes('.') ? 1 : 0;
    input.value = Math.max(0, Number(input.value || 0) + d).toFixed(dec);
    try {
      navigator.vibrate?.(5);
    } catch (e) {
      /* ignore */
    }
  },
  sheetWeigh(form, ev, ctx, data) {
    const u = units(ctx.state);
    const kg = toKg(Number(data.w), u);
    if (!(kg > 30 && kg < 400)) return ctx.toast('That number looks off — please check it.');
    const date = validLogDate(data.date) ? data.date : logDate();
    const prevTrend = store.trendWeight(ctx.state);
    closeSheet();
    ctx.undoable(Math.abs(kg - prevTrend) > 8 ? 'Saved — that’s a big jump; double-check the units.' : 'Weigh-in saved', (st) => {
      st.weights = st.weights.filter((w) => w.date !== date).concat({ date, kg: round(kg, 0.01) }).sort((a, b) => (a.date < b.date ? -1 : 1));
      if (st.habits.active.some((a) => a.id === 'weigh_daily') && !store.habitHidden(st, 'weigh_daily')) st.habits.log[date] = { ...(st.habits.log[date] || {}), weigh_daily: true };
      return st;
    });
  },
  openExtra(el, ev, ctx) {
    startPick(() => updateSheet(extraSheetHtml(ctx.state)));
    openSheet(extraSheetHtml(ctx.state), { label: 'Add food' });
  },
  sheetExtra(form, ev, ctx, data) {
    const r = pickResult(data);
    if (!r.label && !r.kcal) return;
    const date = logDate();
    closeSheet();
    ctx.undoable('Added', (st) => {
      const at = /^([01]\d|2[0-3]):[0-5]\d$/.test(data.at || '') ? data.at : undefined;
      st.extras[date] = [...(st.extras[date] || []), { label: r.label || 'Extra', kcal: r.kcal, p: r.p, ...(r.fib ? { fib: r.fib } : {}), ...(at ? { at } : {}) }];
      st.intake[date] = computeIntake(st, date);
      return st;
    });
  },
  openHabit(el, ev, ctx) {
    openSheet(habitSheetHtml(ctx.state, el.dataset.id), { label: 'Habit' });
  },
  sheetHabitToggle(el, ev, ctx) {
    closeSheet();
    toggleHabit(ctx, el.dataset.id);
  },
  sheetHabitLevel(el, ev, ctx) {
    const id = el.dataset.id;
    const i = Number(el.dataset.level);
    closeSheet();
    setHabitLevel(ctx, id, i);
  },
  openSmallWin(el, ev, ctx) {
    const id = el.dataset.id;
    const h = habitById(id);
    openSheet(`<div class="sheet-head"><div><div class="over">Small wins count</div><h2>${esc(h.title)}</h2></div><button class="icon-btn" data-action="sheetClose" aria-label="Close">${icon('x')}</button></div>
      <p class="muted" style="margin:-4px 0 12px">Didn’t do all of it? Log what you did — it keeps your streak going.</p>
      ${habitLevelsHtml(ctx.state, id)}`, { label: 'Log a small win' });
  },
};

/** Re-sign the current plan after a change that shouldn't rebuild it (like starring a recipe). */
function keepCurrentPlan(st) {
  const wk = weekStart(store.today());
  const old = st.plans[wk];
  const { plan } = store.ensurePlan(st);
  if (old) st.plans[wk] = { ...plan, days: old.days };
  return st;
}

/** Check button: not done → full habit; small win → upgrade to full; full → clear (with Undo). */
export function toggleHabit(ctx, id) {
  const date = logDate();
  const cur = ctx.state.habits.log[date]?.[id];
  const full = habitLevels(id).length - 1;
  if (cur && levelIndex(id, cur) === full) setHabitLevel(ctx, id, -1);
  else setHabitLevel(ctx, id, full);
}

/** Log a habit at a level index (−1 clears). */
export function setHabitLevel(ctx, id, index) {
  const date = logDate();
  const levels = habitLevels(id);
  const apply = (st) => {
    const day = { ...(st.habits.log[date] || {}) };
    if (index < 0) delete day[id];
    else day[id] = levelValue(id, index);
    st.habits.log[date] = day;
    return st;
  };
  if (index < 0) return ctx.undoable('Marked as not done', apply);
  ctx.update(apply);
  if (!levels[index].full) ctx.toast(`Small win! ${levels[index].label}. Every step counts.`);
}

export { isoDate };
