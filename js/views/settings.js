// Settings: profile, food, movement, units/theme, data export/import/reset.
import { goalHint } from './onboarding.js';
import * as account from '../account.js';
import { alarmsPage, alarmsAfter, alarmActions, alarmsSummary } from './alarms.js';
import { esc, icon, chips, fmtWeight, weightNum, toKg, heightFromFtIn, fmtHeight } from '../ui/dom.js';
import * as store from '../store.js';
import * as share from '../share.js';
import { ACTIVITY_LEVELS, PACES, weightAtBmi } from '../engine/calc.js';
import { DIETS, ALLERGENS, FOODS } from '../data/foods.js';
import { CARDIO } from '../data/exercises.js';
import { initialProgress, availableSteps } from '../engine/workouts.js';
import { round, cmToIn, weekOrder, dayChoices } from '../engine/util.js';
import * as notify from '../notify.js';
import { DEFAULT_REMINDERS } from '../engine/reminders.js';
import { dayFields, daySummary, readDay } from './day.js';
import { daySchedule, toHHMM, mealTimes, eatingWindow } from '../engine/schedule.js';
import { STYLES, FASTS, slotSplit } from '../data/styles.js';
import { SLOT_LABEL } from '../engine/meals.js';
import { weighFreq, weighDays, weighsDaily, weighDaysText, checkinDay } from '../engine/weigh.js';

let showBackup = false;
let reminderStatus = '';
let pasteMode = false;
const DISLIKES = Object.fromEntries(Object.entries(FOODS).map(([k, f]) => [k, f.name.replace(/,.*$/, '').replace(/ \(.*\)$/, '')]));

const DAY_NAMES = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

/** When your week resets. */
function weekCard(state) {
  const ws = state.prefs.weekStart || 0;
  const order = weekOrder(ws);
  return `<div class="card" id="week-start"><h2>Your week</h2>
    <label class="field"><span>My week starts on</span><select data-change="weekStartSet" aria-label="Week starts on">${DAY_NAMES.map((d, i) => `<option value="${i}" ${ws === i ? 'selected' : ''}>${d}</option>`).join('')}</select></label>
    <div class="week-strip" aria-hidden="true">${order.map((i, k) => `<span class="${k === 0 ? 'first' : k === 6 ? 'last' : ''}">${DAY_NAMES[i].slice(0, 3)}</span>`).join('')}</div>
    <p class="muted" style="font-size:var(--text-sm);margin-bottom:0">Your body rings, weekly activity target, Body Wrap, meal plan and shopping list all reset on ${DAY_NAMES[ws]}. Pick the day that feels like a fresh start — the day you shop, or the first day after the weekend. Last week’s Body Wrap opens on ${DAY_NAMES[ws]}, and the weekly check-in reminder sits on ${DAY_NAMES[(ws + 6) % 7]}, the last day of your week.</p></div>`;
}

function remindersHtml(state) {
  const r = { ...DEFAULT_REMINDERS, ...(state.reminders || {}) };
  const p = notify.platform();
  const where = p === 'native'
    ? 'They arrive even when the app is closed, and skip anything you’ve already done.'
    : p === 'web'
      ? 'In a browser they only appear while Habit Lab is open — the Android app sends them all day.'
      : 'This browser can’t show notifications. The Android app can.';
  const row = (onKey, timeKey, title, sub) => `<li class="lrow" style="cursor:default;min-height:68px">
      <label class="switch"><input type="checkbox" name="${onKey}" value="1" ${r[onKey] ? 'checked' : ''} aria-label="${esc(title)}"><span></span></label>
      <span class="body"><span class="title" style="display:block">${esc(title)}</span><span class="sub" style="display:block">${esc(sub)}</span></span>
      ${timeKey ? `<input type="time" name="${timeKey}" value="${esc(r[timeKey])}" aria-label="${esc(title)} time" style="width:auto;min-width:108px">` : ''}</li>`;
  return `<div class="card" style="padding:14px 16px"><label class="row nowrap" style="gap:14px;cursor:pointer"><span class="grow"><strong style="display:block">Reminders & encouragement</strong><span class="muted" style="font-size:var(--text-sm)">${esc(where)}</span></span><span class="switch"><input type="checkbox" name="enabled" value="1" ${r.enabled ? 'checked' : ''} aria-label="Turn on reminders"><span></span></span></label></div>
    <div class="card tight reminder-list"><ul class="rows">
      ${row('morningOn', 'morning', 'Morning', !store.weighing(state) ? 'Today’s plan' : weighsDaily(state) ? 'Weigh-in and today’s plan' : `Today’s plan, and your weigh-in ${weighDaysText(state)}`)}
      <li class="lrow" style="cursor:default;flex-wrap:wrap;row-gap:10px">
        <label class="switch"><input type="checkbox" name="meals" value="1" ${r.meals ? 'checked' : ''} aria-label="Meal logging"><span></span></label>
        <span class="body"><span class="title" style="display:block">Meal logging</span><span class="sub" style="display:block">45 min after each meal in <a href="#/settings/day">your day</a></span></span></li>
      ${row('moveOn', 'move', 'Movement', 'Only on days with a session or activity')}
      ${row('encourage', 'encourageAt', 'Encouragement', 'A short tip or pep talk')}
      ${row('eveningOn', 'evening', 'Evening wrap-up', 'Only if quests are left')}
      ${row('planOn', null, 'Plan tomorrow', 'An hour before bed — unless your wind-down alarm already opens it')}
      ${row('friendsOn', null, 'Friends joining & cheers', 'When someone joins your activity or sends a cheer (shared calendar, Android app)')}
      ${row('checkin', 'checkinAt', 'Weekly check-in', DAY_NAMES[Number(r.checkinDay)] + 's')}
    </ul></div>
    <label class="field"><span>Check-in day</span><select name="checkinDay">${DAY_NAMES.map((d, i) => `<option value="${i}" ${Number(r.checkinDay) === i ? 'selected' : ''}>${d}</option>`).join('')}</select>${store.weighing(state) && weighFreq(state) === 'checkin' ? '<span class="hint">Your weekly weigh-in is on this day too.</span>' : ''}</label>
    <div class="action-bar"><button type="button" class="btn ghost" data-action="testNotify">Send a test</button><button class="btn primary">Save</button></div>
    ${reminderStatus ? `<p class="muted" style="font-size:var(--text-sm)" role="status">${esc(reminderStatus)}</p>` : ''}`;
}

/** One of the "What you track" switches in About you: habits, weight, calories. */
function trackOption(name, on, title, sub, attrs = '') {
  return `<label class="option"><input type="checkbox" name="${name}" value="1" ${on ? 'checked' : ''} ${attrs}><div><strong>${title}</strong><small class="muted">${sub}</small></div></label>`;
}

/** How often you weigh in, under "Weight check": every day, on your check-in day, or on days you choose. */
function weighFreqHtml(state) {
  const freq = weighFreq(state);
  const day = DAY_NAMES[checkinDay(state)];
  const picked = freq === 'days' ? weighDays(state) : [checkinDay(state)];
  const choices = [['daily', 'Every day'], ['checkin', `Weekly, on ${day}`], ['days', 'Days I choose']];
  const hints = {
    daily: 'One day’s number swings 1–2 kg with water and salt. Weighing every day evens that out soonest, so the trend is at its steadiest.',
    checkin: `Once a week, on the day of your weekly check-in (move it under <a href="#/settings/reminders">Reminders</a>). You’re asked for a weigh-in only then. With one number a week, your trend and pace take a few weeks longer to show.`,
    days: 'You’re asked for a weigh-in only on the days you tick. Fewer weigh-ins mean your trend and pace take longer to show.',
  };
  const habit = state.habits?.active?.some((a) => a.id === 'weigh_daily');
  const extra = `${habit ? ' Your habit “Weigh yourself each morning” is paused meanwhile.' : ''} You can still weigh in on any day from the + button.`;
  return `<div class="weigh-freq" data-weigh-freq ${store.weighing(state) ? '' : 'hidden'}>
      <span class="field-label" id="weigh-freq-label">How often do you weigh in?</span>
      <div data-change="weighFreqPick" role="radiogroup" aria-labelledby="weigh-freq-label">${chips('weighFreq', choices, freq, { multi: false })}</div>
      <div data-for="days" ${freq === 'days' ? '' : 'hidden'} style="margin-top:10px"><span class="field-label">Which days?</span>${chips('weighDays', dayChoices(), picked.map(String))}</div>
      ${Object.entries(hints).map(([k, t]) => `<p class="muted" data-for="${k}" ${freq === k ? '' : 'hidden'} style="font-size:var(--text-xs);margin:10px 0 0">${t}${k === 'daily' ? '' : extra}</p>`).join('')}
    </div>`;
}

// Foods to avoid: search the long list as you type.
document.addEventListener('input', (ev) => {
  if (!ev.target.matches?.('[data-avoid-search]')) return;
  const q = ev.target.value.trim().toLowerCase();
  const box = ev.target.closest('.avoid');
  let shown = 0;
  for (const chip of box.querySelectorAll('.avoid-list label.chip')) {
    const hit = !q || chip.textContent.toLowerCase().includes(q) || chip.querySelector('input').checked;
    chip.hidden = !hit;
    if (hit) shown++;
  }
  box.querySelector('.avoid-none').hidden = shown > 0;
});

/** Read breakfast / snacks / fasting from the food form into the state. */
function readStructure(st, data) {
  st.prefs.meals = { breakfast: data.breakfast !== '0', snacks: Math.max(0, Math.min(3, Number(data.snacks) || 0)) };
  if (STYLES[data.style]) st.prefs.style = data.style; // picked on the same screen: keep it through the refresh
  if (DIETS[data.diet]) st.prefs.diet = data.diet;
  st.prefs.mealsPerDay = null;
  const h = Number(data.fast) || 0;
  const sc = { ...(st.profile.schedule || {}) };
  if ([12, 14, 16].includes(h)) sc.fast = { hours: h, start: /^\d{2}:\d{2}$/.test(data.fastStart || '') ? data.fastStart : sc.fast?.start || '12:00' };
  else delete sc.fast;
  st.profile.schedule = sc;
}

/** Your meals: breakfast or not, how many snacks, intermittent fasting, and a time for each. */
function mealsFieldset(state) {
  const pr = state.prefs;
  const meals = pr.meals || { breakfast: true, snacks: (pr.mealsPerDay || 4) - 3 };
  const p = state.profile;
  const slots = Object.keys(slotSplit(meals, store.targets(state).kcal));
  const times = mealTimes(p, slots);
  const auto = mealTimes({ ...p, schedule: { ...(p.schedule || {}), mealClock: {} } }, slots);
  const win = eatingWindow(p);
  const fast = p.schedule?.fast?.hours || 0;
  const order = slots.slice().sort((a, b) => times[a] - times[b]);
  const outside = win ? order.filter((s) => times[s] < win.start || times[s] > win.end) : [];
  return `<fieldset><legend>Your meals</legend>
      <div class="meal-struct">
        <div><span class="field-label">Breakfast</span><div class="segmented" role="radiogroup" aria-label="Breakfast">${[['1', 'Yes'], ['0', 'No']].map(([v, l]) => `<label><input type="radio" name="breakfast" value="${v}" data-change="foodStructure" ${(meals.breakfast !== false) === (v === '1') ? 'checked' : ''}><span>${l}</span></label>`).join('')}</div></div>
        <div><span class="field-label">Snacks</span><div class="segmented" role="radiogroup" aria-label="Snacks a day">${[0, 1, 2, 3].map((n) => `<label><input type="radio" name="snacks" value="${n}" data-change="foodStructure" ${Number(meals.snacks) === n ? 'checked' : ''}><span>${n}</span></label>`).join('')}</div></div>
      </div>
      <div style="margin-top:12px"><span class="field-label">Intermittent fasting</span>
        <div class="segmented" role="radiogroup" aria-label="Intermittent fasting">${Object.entries(FASTS).map(([h, l]) => `<label><input type="radio" name="fast" value="${h}" data-change="foodStructure" ${Number(fast) === Number(h) ? 'checked' : ''}><span>${l}</span></label>`).join('')}</div>
        ${fast ? `<label class="field" style="margin-top:8px"><span>Eating starts at <span class="hint">eating window ${toHHMM(win.start)}–${toHHMM(win.end % 1440)}</span></span><input type="time" name="fastStart" value="${esc(p.schedule.fast.start || '12:00')}" data-change="foodStructure"></label>` : '<p class="muted" style="font-size:var(--text-xs);margin:6px 0 0">Eating within a window (e.g. 16:8) works as well as other ways of eating less — choose it if it suits your day.</p>'}
      </div>
      <div class="meal-clock"><span class="field-label">Meal times</span>
        ${order.map((sl) => `<label class="mc-row"><span>${esc(SLOT_LABEL[sl] || sl)}${sl.startsWith('snack') && slots.filter((x) => x.startsWith('snack')).length > 1 ? ` ${slots.filter((x) => x.startsWith('snack')).indexOf(sl) + 1}` : ''}</span><input type="time" name="t_${sl}" value="${toHHMM(times[sl])}"${times[sl] !== auto[sl] ? ' class="own"' : ''}></label>`).join('')}
        ${outside.length ? `<p class="notice warn" style="margin:8px 0 0">${icon('alert')}<span>${outside.map((x) => SLOT_LABEL[x]).join(', ')} ${outside.length > 1 ? 'are' : 'is'} outside your eating window.</span></p>` : ''}
        <button type="button" class="btn ghost small" data-action="foodTimesReset" style="margin-top:6px">Suggested times</button>
      </div>
    </fieldset>`;
}

export default {
  render(state, params) {
    const p = state.profile;
    const pr = state.prefs;
    const u = p.units === 'imperial' ? 'imperial' : 'metric';
    const t = store.targets(state);
    const hide = store.habitsOnly(state);
    const hIn = Math.round(cmToIn(p.heightCm));
    let theme = 'auto';
    try {
      theme = localStorage.getItem('habitlab.theme') || 'auto';
    } catch (e) {
      /* ignore */
    }
    const section = params[0] || '';
    const SECTIONS = [
      ['profile', 'About you', 'Body, goal, pace, health', 'today'],
      ['food', 'Food', 'Diet, allergies, foods to avoid', 'meals'],
      ['movement', 'Movement', 'Equipment, joints, days', 'move'],
      ['day', 'Your day & week', (() => { const d = daySchedule(state.profile); return `Up ${toHHMM(d.wake)} · bed ${toHHMM(d.bed)} · week starts ${DAY_NAMES[state.prefs.weekStart || 0]}`; })(), 'clock'],
      ['alarms', 'Alarms & wake-up', alarmsSummary(state), 'clock'],
      ['reminders', 'Reminders', state.reminders?.enabled ? 'Nudges to log, move and keep your streak · on' : 'Nudges to log, move and keep your streak · off', 'calendar'],
      ['appearance', 'Appearance & feedback', 'Theme, sounds, vibration', 'star'],
      ['data', 'Your data', 'Backup, import, delete', 'info'],
    ];
    const head = (title, eyebrow = 'Settings') => `<header class="page-head"><div>${section ? `<a class="btn ghost small" href="#/settings" style="margin:0 0 6px -10px">${icon('back')}Settings</a>` : `<div class="eyebrow">${eyebrow}</div>`}<h1>${title}</h1></div></header>`;
    if (section === 'profile') return head('About you') + `
      ${hide ? '' : `<div class="card"><h2>Your numbers</h2><div class="stats">
        <div class="stat"><span class="v">${t.kcal.toLocaleString()}</span><span class="l">kcal/day target</span></div>
        <div class="stat"><span class="v">${t.tdee.toLocaleString()}</span><span class="l">estimated needs (${t.tdeeSource === 'learned' ? 'learned' : 'formula'})</span></div>
        <div class="stat"><span class="v">${t.proteinG} g</span><span class="l">protein (min ${t.proteinMinG} g)</span></div>
        <div class="stat"><span class="v">${t.fiberG} g</span><span class="l">fibre</span></div></div>
        <p class="muted" style="font-size:.86rem;margin-top:10px">Resting energy ${t.rmr} kcal × activity factor ${ACTIVITY_LEVELS[p.activity].factor}${state.tdeeOffset ? ` ${state.tdeeOffset > 0 ? '+' : '−'} ${Math.abs(state.tdeeOffset)} kcal learned from your data` : ''} − ${t.maintenance ? '0 (maintenance)' : `${PACES[p.pace]?.deficit ?? 500} kcal deficit`}${state.kcalAdjust ? ` ${state.kcalAdjust > 0 ? '+' : '−'} ${Math.abs(state.kcalAdjust)} from check-ins` : ''}${t.hitFloor ? `, held at the ${t.floor} kcal minimum` : ''}.</p></div>`}

      <form data-form="profile" class="card">
        <div class="grid two">
          <label class="field"><span>Units</span><select name="units"><option value="metric" ${u === 'metric' ? 'selected' : ''}>kg / cm</option><option value="imperial" ${u === 'imperial' ? 'selected' : ''}>lb / ft</option></select></label>
          <label class="field"><span>Age</span><input type="number" name="age" value="${esc(p.age)}" min="18" max="100" required></label>
          <div class="field"><span class="field-label">Height (${fmtHeight(p.heightCm, u)})</span>${u === 'imperial' ? `<div class="inline-inputs"><input type="number" name="heightFt" aria-label="Height, feet" value="${Math.floor(hIn / 12)}" min="3" max="8"><span class="unit">ft</span><input type="number" name="heightIn" aria-label="Height, inches" value="${hIn % 12}" min="0" max="11"><span class="unit">in</span></div>` : `<input type="number" name="heightCm" aria-label="Height in centimetres" value="${Math.round(p.heightCm)}" min="120" max="230">`}</div>
          <label class="field"><span>Goal weight</span><div class="inline-inputs"><input type="number" name="goal" step="0.1" value="${p.goalWeightKg ? round(weightNum(p.goalWeightKg, u), 0.1) : ''}"><span class="unit">${u === 'imperial' ? 'lb' : 'kg'}</span></div><span class="hint" style="display:block;margin-top:6px">${goalHint(p.heightCm, store.trendWeight(state), u)} <a href="#/journey">See your journey</a></span></label>
          <label class="field"><span>Activity (outside planned exercise)</span><select name="activity">${Object.entries(ACTIVITY_LEVELS).map(([k, a]) => `<option value="${k}" ${p.activity === k ? 'selected' : ''}>${a.label}</option>`).join('')}</select></label>
          ${hide ? '' : `<label class="field"><span>Pace</span><select name="pace">${Object.entries(PACES).map(([k, a]) => `<option value="${k}" ${p.pace === k ? 'selected' : ''}>${a.label} (−${a.deficit} kcal)</option>`).join('')}</select></label>`}
          <label class="field"><span>Phase</span><select name="phase"><option value="lose" ${p.phase !== 'maintain' ? 'selected' : ''}>Losing weight</option><option value="maintain" ${p.phase === 'maintain' ? 'selected' : ''}>Maintaining</option></select></label>
          <fieldset><legend>Sex (for the energy equation)</legend>${chips('sex', { female: 'Female', male: 'Male' }, p.sex, { multi: false })}</fieldset>
        </div>
        <fieldset><legend>Health</legend>${chips('medical', { pregnant: 'Pregnant / breastfeeding', eating_disorder: 'Eating disorder (current/past)', diabetes_meds: 'Insulin / sulfonylureas', heart: 'Heart condition', kidney: 'Kidney disease', glp1: 'Weight-loss medicine' }, p.medical || [])}</fieldset>
        <fieldset><legend>What you track <span class="hint">Switch on what helps you.</span></legend>
          <div class="options">
            ${trackOption('trackHabits', store.habitTracking(state), 'Habit tracking', 'Your habits on Today, in your evening plan and in your rings.')}
            ${store.safety(state).blocked
              ? `<div class="notice info" style="margin-bottom:0">${icon('info')}<div>Weight check and Count calories are off because of your age, your BMI or a health answer above.</div></div>`
              : `${trackOption('trackWeight', store.weighing(state), 'Weight check', 'Weigh-ins, your weight chart and milestones.', 'data-change="weighFreqShow"')}
            ${weighFreqHtml(state)}
            ${trackOption('trackCalories', !store.habitsOnly(state), 'Count calories', 'Calorie targets and counts on your meals.')}<input type="hidden" name="trackNumbers" value="1">`}
          </div>
        </fieldset>
        <div class="action-bar"><span></span><button class="btn primary">Save</button></div>
      </form>
`;
    if (section === 'day') return head('Your day & week') + `
      <form data-form="daySave" class="card">
        <p class="muted" style="font-size:var(--text-sm);margin-top:0">Your meal times, snacks and reminders follow this. Snacks go between meals, never after the kitchen closes.</p>
        ${dayFields(p)}
        <div data-live="day">${daySummary(p)}</div>
        <div class="action-bar"><span></span><button class="btn primary">Save</button></div>
      </form>
      ${weekCard(state)}`;
    if (section === 'food') return head('Food') + `
      <form data-form="food" class="card">
        <fieldset><legend>What you eat</legend>${chips('diet', Object.fromEntries(Object.entries(DIETS).map(([k, d]) => [k, d.label])), pr.diet, { multi: false })}</fieldset>
        <fieldset><legend>Eating style</legend>
          <p class="muted" style="font-size:var(--text-sm);margin:-2px 0 10px">They all work for weight loss when the calories are the same — pick the way of eating you enjoy and can keep up. Your plan’s recipes follow it.</p>
          <div class="style-opts">${Object.entries(STYLES).map(([k, st]) => `<label class="style-opt"><input type="radio" name="style" value="${k}" data-change="foodStructure" ${(pr.style || 'balanced') === k ? 'checked' : ''}><span class="so-emoji" aria-hidden="true">${st.emoji}</span><span><strong>${esc(st.label)}</strong><small>${esc(st.hint)}</small></span></label>`).join('')}</div></fieldset>
        ${mealsFieldset(state)}
        <fieldset><legend>Allergies</legend>${chips('allergies', ALLERGENS, pr.allergies)}</fieldset>
        <fieldset class="avoid"><legend>Foods to avoid <span class="hint">${(pr.dislikes || []).length} chosen</span></legend>
          <input type="search" class="avoid-search" data-avoid-search placeholder="Search foods — e.g. tofu, mushrooms" aria-label="Search foods to avoid" autocomplete="off">
          <div class="avoid-list">${chips('dislikes', Object.entries(DISLIKES).sort((a, b) => (pr.dislikes || []).includes(b[0]) - (pr.dislikes || []).includes(a[0]) || a[1].localeCompare(b[1])), pr.dislikes)}</div>
          <p class="muted avoid-none" hidden style="font-size:var(--text-sm)">No food by that name in the recipes.</p></fieldset>
        <div class="grid two" style="margin-top:12px">
          <label class="field"><span>Budget</span><select name="budget">${[['tight', 'Tight'], ['normal', 'Normal'], ['flexible', 'Flexible']].map(([v, l]) => `<option value="${v}" ${pr.budget === v ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
          <label class="field"><span>Weekend cooking time</span><select name="maxMinutesWeekend">${[30, 45, 60].map((v) => `<option value="${v}" ${Number(pr.maxMinutesWeekend) === v ? 'selected' : ''}>Up to ${v} min</option>`).join('')}</select></label>
        </div>
        <label class="option"><input type="checkbox" name="noCookLunch" value="1" ${pr.noCookLunch ? 'checked' : ''}><div>Make-ahead or no-cook lunches only</div></label>
        <label class="option" style="margin-top:8px"><input type="checkbox" name="leftovers" value="1" ${pr.leftovers !== false ? 'checked' : ''}><div>Use dinner leftovers for some lunches</div></label>
        <div class="action-bar"><span class="muted" style="font-size:var(--text-sm)">Rebuilds the rest of this week</span><button class="btn primary">Save</button></div>
      </form>
`;
    if (section === 'movement') return head('Movement') + `
      <form data-form="movement" class="card">
        <fieldset><legend>Equipment</legend>${chips('equipment', { bands: 'Resistance bands', dumbbells: 'Dumbbells', gym: 'Gym' }, p.equipment)}</fieldset>
        <fieldset><legend>Painful joints</legend>${chips('limitations', { knee: 'Knees', back: 'Lower back', shoulder: 'Shoulders', wrist: 'Wrists' }, p.limitations)}</fieldset>
        <fieldset><legend>Exercise days</legend>${chips('daysAvailable', dayChoices(), (p.daysAvailable || []).map(String))}</fieldset>
        <fieldset><legend>Cardio types</legend>${chips('cardioPrefs', Object.fromEntries(Object.entries(CARDIO).map(([k, c]) => [k, c.label])), p.cardioPrefs)}</fieldset>
        <div class="grid two">
          <label class="field"><span>Session length</span><select name="sessionMinutes">${[15, 20, 30, 45].map((m) => `<option value="${m}" ${Number(p.sessionMinutes) === m ? 'selected' : ''}>${m} min</option>`).join('')}</select></label>
        </div>
        <button type="button" class="btn ghost small danger" data-action="resetProgress">Reset exercise levels</button>
        <div class="action-bar"><span></span><button class="btn primary">Save</button></div>
      </form>
`;
    if (section === 'alarms') return head('Alarms & wake-up') + alarmsPage(state, params);
    if (section === 'reminders') return head('Reminders') + `
      <p class="muted" style="font-size:var(--text-sm);margin-top:-6px">Quiet notifications to log meals, move and keep your streak. Want something that rings, like a wake-up or bedtime alarm? <a href="#/settings/alarms">Alarms & wake-up</a></p>
      <form data-form="reminders" id="reminders">
        ${remindersHtml(state)}
      </form>
`;
    if (section === 'appearance') return head('Appearance & feedback') + `
      <div class="card"><h2 class="h3" style="margin-bottom:10px">Theme</h2><div class="segmented">${[['auto', 'Match device'], ['light', 'Light'], ['dark', 'Dark']].map(([k, l]) => `<button type="button" class="${theme === k ? 'on' : ''}" data-action="theme" data-value="${k}">${l}</button>`).join('')}</div></div>

      <div class="card"><h2 class="h3" style="margin-bottom:6px">Feedback</h2>
        <label class="option"><input type="checkbox" data-change="gamePref" data-key="sound" ${state.game.sound ? 'checked' : ''}><div><strong>Sounds</strong><small class="muted">A short chime when you earn XP.</small></div></label>
        <label class="option" style="margin-top:8px"><input type="checkbox" data-change="gamePref" data-key="haptics" ${state.game.haptics ? 'checked' : ''}><div><strong>Vibration</strong><small class="muted">A tiny buzz on supported phones.</small></div></label></div>`;
    if (section === 'data') return head('Your data') + `
      <div class="card" style="order:9"><h2 class="h3" style="margin-bottom:4px">Delete all data</h2><p class="muted" style="font-size:var(--text-sm)">Removes everything from ${notify.platform() === 'native' ? 'this phone' : 'this browser'}. Export a backup first if you might want it back.</p><button class="btn ghost danger small" data-action="reset">${icon('trash')}Delete all data…</button></div>`.replace('style="order:9"', '') + `
      <div class="card">
        <p class="muted">${account.current() ? 'Your progress is on this device and saved to your account. A backup file is an extra copy you keep yourself.' : `${notify.platform() === 'native' ? 'Everything is stored only on this phone' : 'Everything is stored only in this browser on this device'}. Nothing is uploaded unless you <a href="#/account">log in</a>. Export a backup to keep a copy.`}</p>
        <div class="row"><button class="btn" data-action="export">Export backup</button>
          <label class="btn">Import backup file<input type="file" accept="application/json,.json" data-change="importFile" hidden></label>
          <button class="btn" data-action="pasteMode">Paste a backup</button>
          </div>
        ${showBackup ? `<div style="margin-top:14px"><label class="field"><span>Your backup <span class="hint">If no file downloaded, copy this text and save it somewhere safe (a note or an email to yourself).</span></span><textarea id="backup-out" class="backup" readonly>${esc(store.exportJson(state))}</textarea></label><button class="btn small" data-action="copyBackup">Copy to clipboard</button></div>` : ''}
        ${pasteMode ? `<form data-form="pasteImport" style="margin-top:14px"><label class="field"><span>Paste backup text</span><textarea id="backup-in" name="text" class="backup" required></textarea></label><button class="btn primary small">Import</button></form>` : ''}
      </div>`;
    const me = account.current();
    return head('Settings', 'Habit Lab') + `
      <div class="card tight"><ul class="rows"><li><a class="lrow" href="#/account" style="text-decoration:none"><span class="slot-ico">${icon('check')}</span><span class="body"><span class="title" style="display:block">${me ? 'Account' : 'Save your progress'}</span><span class="sub" style="display:block">${me ? esc(`${me.email || 'Logged in'} · saved online`) : 'Create an account or log in — keep everything if you change phone'}</span></span><span class="trail">${icon('chevron')}</span></a></li></ul></div>
      <div class="card tight"><ul class="rows">${SECTIONS.map(([id, t, sub, ic]) => `<li><a class="lrow" href="#/settings/${id}" style="text-decoration:none"><span class="slot-ico">${icon(ic)}</span><span class="body"><span class="title" style="display:block">${t}</span><span class="sub" style="display:block">${esc(sub)}</span></span><span class="trail">${icon('chevron')}</span></a></li>`).join('')}</ul></div>
      <div class="card tight"><ul class="rows">
        <li><a class="lrow" href="#/learn" style="text-decoration:none"><span class="slot-ico">${icon('learn')}</span><span class="body"><span class="title" style="display:block">The evidence</span><span class="sub" style="display:block">The research behind every feature</span></span><span class="trail">${icon('chevron')}</span></a></li>
        <li><a class="lrow" href="#/rewards" style="text-decoration:none"><span class="slot-ico">${icon('star')}</span><span class="body"><span class="title" style="display:block">Rewards</span><span class="sub" style="display:block">Level, badges and XP</span></span><span class="trail">${icon('chevron')}</span></a></li>
      </ul></div>
      <p class="footer-note">Habit Lab${window.HABITLAB_VERSION ? ` ${esc(window.HABITLAB_VERSION)}` : ''} · general information based on published guidelines, not medical advice. <a href="#/learn">See the evidence</a>.</p>`;
  },
  after(root, ctx, params) {
    if (params[0] === 'alarms') alarmsAfter(root, ctx, params);
  },
  actions: {
    ...alarmActions,
    weekStartSet(el, ev, ctx) {
      const next = Number(el.value);
      const prev = ctx.state.prefs.weekStart || 0;
      if (next === prev) return;
      ctx.update((st) => {
        st.prefs = { ...st.prefs, weekStart: next };
        // The check-in reminder followed the old week's last day: move it to the new one.
        if (Number(st.reminders?.checkinDay ?? 6) === (prev + 6) % 7) st.reminders = { ...st.reminders, checkinDay: (next + 6) % 7 };
        return st;
      }, { quiet: true });
      ctx.toast(`Your week now starts on ${DAY_NAMES[next]}`);
    },
    /** "Weight check" switched on or off: the how-often choice shows with it. */
    weighFreqShow(el) {
      const box = el.closest('form')?.querySelector('[data-weigh-freq]');
      if (box) box.hidden = !el.checked;
    },
    /** Every day / check-in day / days I choose: show that choice's explanation (and the day chips). */
    weighFreqPick(el, ev) {
      for (const part of el.closest('[data-weigh-freq]').querySelectorAll('[data-for]')) part.hidden = part.dataset.for !== ev.target.value;
    },
    useGoalDraft(el) {
      const input = el.closest('form')?.querySelector('[name=goal]');
      if (input) input.value = el.dataset.value;
    },
    daySave(form, ev, ctx, data) {
      ctx.update((st) => {
        const before = daySchedule(st.profile);
        st.profile.schedule = { ...(st.profile.schedule || {}), ...readDay(data) };
        store.setWake(st, toHHMM(daySchedule(st.profile).wake), { before: before.wake }); // the morning reminder follows
        const d = daySchedule(st.profile);
        // Move untouched default reminder times along with the new rhythm.
        const r = { ...DEFAULT_REMINDERS, ...(st.reminders || {}) };
        if (r.evening === DEFAULT_REMINDERS.evening || r.evening === toHHMM(Math.min(before.last + 90, before.bed - 60))) r.evening = toHHMM(Math.min(d.last + 90, d.bed - 60));
        st.reminders = r;
        st.flags = { ...(st.flags || {}), dayAsked: true };
        return st;
      });
      ctx.toast('Your day is saved — meals and reminders now follow it.');
    },
    gamePref(el, ev, ctx) {
      ctx.update((st) => {
        st.game = { ...st.game, [el.dataset.key]: el.checked };
        return st;
      }, { quiet: true });
    },
    async reminders(form, ev, ctx, data) {
      const enabled = !!data.enabled;
      if (enabled && (await notify.permissionState()) !== 'granted') {
        const res = await notify.requestPermission();
        if (res !== 'granted') {
          reminderStatus = 'Notifications are blocked. Allow them for Habit Lab in your phone or browser settings.';
          ctx.update((st) => ({ ...st, reminders: { ...st.reminders, enabled: false } }), { quiet: true });
          return;
        }
      }
      ctx.update((st) => {
        const r = { ...st.reminders, enabled };
        for (const k of ['morning', 'breakfast', 'lunch', 'dinner', 'move', 'evening', 'encourageAt', 'checkinAt']) if (data[k]) r[k] = data[k];
        for (const k of ['meals', 'encourage', 'checkin', 'morningOn', 'moveOn', 'eveningOn', 'planOn', 'friendsOn']) r[k] = !!data[k];
        r.checkinDay = Number(data.checkinDay);
        st.reminders = r;
        return st;
      }, { quiet: true });
      share.watch(ctx.state); // friends notifications on/off
      const res = await ctx.syncReminders();
      reminderStatus = enabled ? `On — ${res?.scheduled ?? 0} reminders scheduled${res?.platform === 'web' ? ' for while this page is open' : ' for the next 7 days'}.` : 'Reminders are off.';
      ctx.rerender();
    },
    async testNotify(el, ev, ctx) {
      if ((await notify.permissionState()) !== 'granted' && (await notify.requestPermission()) !== 'granted') {
        reminderStatus = 'Notifications are blocked. Allow them in your phone or browser settings.';
        return ctx.rerender();
      }
      await notify.test();
      ctx.toast('A test notification will arrive in about 5 seconds.');
    },
    profile(form, ev, ctx, data) {
      ctx.update((st) => {
        const p = st.profile;
        const oldU = p.units;
        p.units = data.units;
        p.age = Number(data.age) || p.age;
        if (oldU === 'imperial' && data.heightFt) {
          const cm = heightFromFtIn(data.heightFt, data.heightIn);
          if (Math.round(cmToIn(cm)) !== Math.round(cmToIn(p.heightCm))) p.heightCm = cm; // only if actually changed
        }
        else if (oldU !== 'imperial' && data.heightCm) p.heightCm = Number(data.heightCm);
        if (data.goal) {
          const g = toKg(Number(data.goal), oldU === 'imperial' ? 'imperial' : 'metric');
          p.goalWeightKg = Math.max(g, Math.ceil(weightAtBmi(18.5, p.heightCm)));
        } else p.goalWeightKg = null;
        p.activity = data.activity;
        if (data.pace) p.pace = data.pace;
        if (data.phase !== p.phase) {
          p.phase = data.phase;
          if (data.phase === 'maintain') st.maintainKg = store.trendWeight(st);
          st.kcalAdjust = 0;
        }
        p.sex = data.sex || p.sex;
        p.medical = data.medical || [];
        // What you track. (The weight and calorie switches are not shown while a safety block decides them: your own choice is kept for later.)
        p.habitTracking = !!data.trackHabits;
        if (data.trackNumbers) {
          p.weighing = !!data.trackWeight;
          p.habitsOnly = !data.trackCalories;
          // How often you weigh in. "Days I choose" with every day ticked, or none, is simply every day.
          const days = (data.weighDays || []).map(Number).filter((d) => d >= 0 && d <= 6).sort();
          if (data.weighFreq === 'checkin') p.weighFreq = 'checkin';
          else if (data.weighFreq === 'days' && days.length > 0 && days.length < 7) Object.assign(p, { weighFreq: 'days', weighDays: days });
          else if (data.weighFreq) p.weighFreq = 'daily';
        }
        return st;
      });
      ctx.toast('Saved.');
    },
    food(form, ev, ctx, data) {
      ctx.update((st) => {
        readStructure(st, data);
        // Meal times: keep only the ones you changed from the suggested time.
        const slots = Object.keys(slotSplit(st.prefs.meals, store.targets(st).kcal));
        const auto = mealTimes({ ...st.profile, schedule: { ...(st.profile.schedule || {}), mealClock: {} } }, slots);
        const clock = {};
        for (const sl of slots) if (/^\d{2}:\d{2}$/.test(data[`t_${sl}`] || '') && data[`t_${sl}`] !== toHHMM(auto[sl])) clock[sl] = data[`t_${sl}`];
        st.profile.schedule = { ...(st.profile.schedule || {}), mealClock: clock };
        Object.assign(st.prefs, {
          style: STYLES[data.style] ? data.style : st.prefs.style,
          diet: data.diet || st.prefs.diet,
          allergies: data.allergies || [],
          dislikes: data.dislikes || [],
          budget: data.budget,
          maxMinutesWeekend: Number(data.maxMinutesWeekend),
          noCookLunch: !!data.noCookLunch,
          leftovers: !!data.leftovers,
        });
        return st;
      });
      ctx.toast('Saved — the rest of this week’s plan has been rebuilt.');
    },
    /** Breakfast, snacks and fasting change which meals there are: apply at once so the times below follow. */
    foodStructure(el, ev, ctx) {
      const data = Object.fromEntries(new FormData(el.closest('form')).entries());
      ctx.update((st) => {
        readStructure(st, data);
        return st;
      });
    },
    foodTimesReset(el, ev, ctx) {
      ctx.update((st) => {
        st.profile.schedule = { ...(st.profile.schedule || {}), mealClock: {} };
        return st;
      });
      ctx.toast('Back to the suggested times');
    },
    movement(form, ev, ctx, data) {
      ctx.update((st) => {
        const p = st.profile;
        Object.assign(p, {
          equipment: data.equipment || [],
          limitations: data.limitations || [],
          daysAvailable: (data.daysAvailable || []).map(Number),
          cardioPrefs: data.cardioPrefs?.length ? data.cardioPrefs : ['walk'],
          sessionMinutes: Number(data.sessionMinutes),
        });
        // Re-fit each chain: keep the level if still available, otherwise drop to the nearest available rung.
        const fresh = initialProgress(p);
        const prog = {};
        for (const [k, init] of Object.entries(fresh)) {
          const cur = st.workouts.progress[k];
          const ok = cur && availableSteps(k, p).some((s) => s.id === cur.stepId);
          prog[k] = ok ? cur : init;
        }
        st.workouts.progress = prog;
        return st;
      });
      ctx.toast('Saved. Exercises updated for your equipment and joints.');
    },
    async resetProgress(el, ev, ctx) {
      if (!(await ctx.confirm('Reset all exercise levels to the start?', { ok: 'Reset' }))) return;
      ctx.update((st) => {
        st.workouts.progress = initialProgress(st.profile);
        return st;
      });
    },
    async export(el, ev, ctx) {
      showBackup = true;
      ctx.rerender();
      const filename = `habit-lab-backup-${store.today()}.json`;
      const json = store.exportJson(ctx.state);
      // Hosts that provide a downloads capability (e.g. a published claude.ai page) ask the viewer to confirm.
      const downloads = window.claude?.use ? await window.claude.use('downloads').catch(() => null) : null;
      if (downloads) {
        try {
          await downloads.save({ filename, data: json });
          ctx.toast('Backup saved.');
        } catch (e) {
          if (e?.code !== 'declined') ctx.toast('A file couldn’t be saved here — copy the backup text below instead.');
        }
        return;
      }
      if (document.documentElement.classList.contains('framed')) return; // embedded: use the copy box
      const a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([json], { type: 'application/json' }));
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      setTimeout(() => {
        URL.revokeObjectURL(a.href);
        a.remove();
      }, 500);
    },
    importFile(el, ev, ctx) {
      const file = el.files?.[0];
      if (!file) return;
      file.text().then(async (text) => {
        try {
          const data = store.importJson(text);
          if (!(await ctx.confirm('Replace all current data with this backup?', { ok: 'Replace', danger: true }))) return;
          ctx.set(data, { quiet: true });
          ctx.toast('Backup imported.');
        } catch (e) {
          ctx.toast(e.message || 'Couldn’t read that file.');
        }
      });
    },
    async copyBackup(el, ev, ctx) {
      const ta = document.getElementById('backup-out');
      try {
        await navigator.clipboard.writeText(ta.value);
        ctx.toast('Copied.');
      } catch (e) {
        ta.focus();
        ta.select();
        ctx.toast('Text selected — press Ctrl/Cmd+C to copy.');
      }
    },
    pasteMode(el, ev, ctx) {
      pasteMode = !pasteMode;
      ctx.rerender();
    },
    async pasteImport(form, ev, ctx, data) {
      try {
        const st = store.importJson(data.text);
        if (!(await ctx.confirm('Replace all current data with this backup?', { ok: 'Replace', danger: true }))) return;
        pasteMode = false;
        ctx.set(st, { quiet: true });
        ctx.toast('Backup imported.');
      } catch (e) {
        ctx.toast(e instanceof SyntaxError ? 'That text isn’t a complete backup — copy the whole thing.' : e.message);
      }
    },
    async reset(el, ev, ctx) {
      if (!(await ctx.confirm('Delete all your Habit Lab data from this browser? This can’t be undone. Consider exporting a backup first.', { ok: 'Delete everything', danger: true }))) return;
      store.clearAll();
      ctx.set(store.emptyState(), { render: false });
      store.clearAll();
      ctx.go('#/start');
    },
  },
};
void fmtWeight;
