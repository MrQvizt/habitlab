// Plan tomorrow (evening, a couple of minutes), one step at a time:
//   1. Today    — how did today go? Five faces: noticing, not judging. A habit you haven't ticked is
//                 asked about (did it happen — and if not, what got in the way?), and three questions
//                 close the day: what went well, what you're proud of, what you look forward to.
//                 Your answers are kept in your diary (js/engine/diary.js, js/views/diary.js).
//   2. Habits   — are these the ones for tomorrow? Add one, or take one off.
//   3. Meals    — the menu, the times for tomorrow, and how you'll eat each meal (at home,
//                 meal-prepped, from a lunchbox, eating out — with what you want to be mindful of).
//   4. Move     — when and where; a rest day is simply a rest day.
//   5. What if  — anything different tomorrow (a late day, a party, travel …)? An if-then plan for it.
//   6. Alarm    — when you'll wake up tomorrow.
// Every choice that needs something done tonight becomes a reminder you can tick off ("pack your
// lunchbox", "lay out your workout clothes"), collected under "Before bed" on the last screen.
//
// Deciding "when, where, how" in advance — implementation intentions — made people markedly more
// likely to follow through (meta-analysis of 94 studies, d ≈ 0.65: Gollwitzer & Sheeran 2006), and
// preparing the night before takes the friction out of the moment itself.
// Opened by the wind-down alarm ("Plan tomorrow"), an evening reminder, the card on Today, the Log
// sheet or the moon in the calendar.
import { esc, icon, fmtDate } from '../ui/dom.js';
import * as store from '../store.js';
import { weekdayOf, daysBetween, parseDate, planDayFor } from '../engine/util.js';
import { itemKey } from '../engine/workouts.js';
import { byId } from '../engine/meals.js';
import { habitById, streak, suggestNext, ownHabits, MAX_ACTIVE, habitLevels } from '../engine/habits.js';
import { REFLECT_KEYS, ANSWER_MAX, MISS_REASONS, MISS_KEYS, missTip, cleanReflect, questionsFor } from '../engine/diary.js';
import { itemName, planEmoji, planKind } from './planmove.js';
import { eventsOn, EVENT_KINDS } from './calendar.js';
import { mealsFor, slotLabel } from './shared.js';
import { toHHMM, daySchedule } from '../engine/schedule.js';
import { confetti, buzz } from '../ui/celebrate.js';
import * as share from '../share.js';
import { HOW, howChoices, howLabel, howOf, dayPlan, planDate, prepTasks, planStreak, timeChanged, mealTimesOn, MINDFUL_IDEAS } from '../engine/prep.js';
import { wakePlanOn, wakeListFor, MAX_WAKE_ALARMS } from '../engine/alarms.js';
import * as alarmNative from '../alarm-native.js';
import { XP } from '../engine/game.js';
import { openSheet, closeSheet, updateSheet } from '../ui/sheet.js';
import { cueText, addHabit, removeHabit, swapHabitIn, swapSheet } from './habits.js';
import { toggleHabit } from './sheets.js';
import { SITUATIONS } from '../data/situations.js';

export { SITUATIONS };

const STEPS = {
  today: { emoji: '🙂', label: 'Today' },
  habits: { emoji: '✅', label: 'Habits' },
  meals: { emoji: '🍽️', label: 'Meals' },
  move: { emoji: '🏃', label: 'Move' },
  whatif: { emoji: '🤔', label: 'What if' },
  wake: { emoji: '⏰', label: 'Alarm' },
};
const FACES = [['😣', 'Hard'], ['😕', 'Meh'], ['😐', 'Okay'], ['🙂', 'Good'], ['😄', 'Great']];
const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;
const HABIT_ICON = { monitor: 'scale', food: 'meals', move: 'move', sleep: 'clock', env: 'today', mind: 'star' };

// What you're typing under "What will you be mindful of?" (saved when you leave the field).
const drafts = {};
// How today went and your if-then plans, in progress: kept while you move between the steps (and if
// you leave and come back), saved when you finish.
let draft = null;
function draftFor(state, date) {
  if (draft?.date === date) return draft;
  const saved = state.ritual?.[date];
  const r = state.reflect?.[store.today()];
  draft = { date, rate: r?.rate || 0, note: r?.note || '', answers: Object.fromEntries(REFLECT_KEYS.map((k) => [k, r?.[k] || ''])), asked: { ...(r?.asked || {}) }, missed: { ...(r?.missed || {}) }, situations: saved?.situations?.slice() || [], plans: Object.fromEntries((saved?.plans || []).map((p) => [p.sit, p.text])) };
  return draft;
}

/** Tonight's three questions: the wording of the day, or the one an answer was already given to. */
const tonight = () => questionsFor(store.today(), draft?.asked);
/** The draft as a day's reflection, noting which wording each answer belongs to. */
const reflectOf = (d) => ({ rate: d.rate, note: d.note, ...d.answers, asked: Object.fromEntries(questionsFor(store.today(), d.asked).map((x) => [x.key, x.id])), missed: d.missed });

/**
 * Tonight's reflection as it stands in the draft, saved for today straight away — so it is in your
 * diary even if you stop before the last step.
 */
function saveReflect(ctx, opts = { render: false }) {
  const today = store.today();
  const entry = cleanReflect(reflectOf(draft));
  ctx.update((st) => {
    const all = { ...(st.reflect || {}) };
    if (entry) all[today] = entry;
    else delete all[today];
    st.reflect = all;
    return st;
  }, { quiet: true, ...opts });
}
document.addEventListener('input', (ev) => {
  const d = ev.target.dataset || {};
  if (d.planMindful) drafts[d.planMindful] = ev.target.value;
  if (!draft) return;
  if (d.ritAnswer && REFLECT_KEYS.includes(d.ritAnswer)) draft.answers[d.ritAnswer] = ev.target.value.slice(0, ANSWER_MAX);
  if (d.ritOwn) {
    // Your own words win over a suggestion; emptied, the field leaves a picked suggestion alone.
    const text = ev.target.value.trim().slice(0, 140);
    const k = d.ritOwn;
    if (text) draft.plans[k] = text;
    else if (!SITUATIONS[k]?.plans.includes(draft.plans[k])) delete draft.plans[k];
  }
});
let resume = { date: '', step: '' }; // where you were, so coming back mid-plan carries on from there

/** The day being planned: tomorrow (or, after midnight and before you've slept, the day just begun). */
export function planningDate(state) {
  return planDate(state.profile || {});
}

export function isPlanned(state, date = planningDate(state)) {
  return state.flags?.planned === date;
}

/** The steps of the evening plan. Without calorie numbers the food is left out, as planning always has; without habit tracking, the habits. */
function stepsFor(state) {
  return ['today', 'habits', 'meals', 'move', 'whatif', 'wake'].filter((s) => (s !== 'habits' || store.habitTracking(state)) && (s !== 'meals' || !store.habitsOnly(state)));
}

/**
 * The situations offered under "Anything different tomorrow?". Eating out is planned with the meal
 * itself (the meals step asks what you want to be mindful of), so it is only offered here when
 * there is no meals step.
 */
function situationsFor(state) {
  return Object.keys(SITUATIONS).filter((k) => k !== 'out' || store.habitsOnly(state));
}

/**
 * What a day's plan is made of: its meals, its movement, and the reminders to get ready that
 * follow from them. Shared by the steps, the summary and Today.
 */
export function planParts(state, date) {
  const plan = dayPlan(state, date);
  const meals = store.habitsOnly(state) ? [] : mealsFor(state, date).map((m) => {
    const r = byId(m.recipeId);
    return { ...m, name: r.name, minutes: r.minutes, nocook: r.nocook, label: slotLabel(m.slot), how: howOf(state, date, m.slot) };
  });
  const evs = eventsOn(state, date);
  const sessions = store.dayItems(state, date).filter((i) => i.kind !== 'rest').map((it) => {
    const key = itemKey(it);
    const ev = evs.find((e) => e.planKey === key) || null;
    return { it, key, ev, kind: it.kind, mode: it.mode, name: itemName(it), time: ev?.time || '', place: ev?.place || '' };
  });
  const keys = new Set(sessions.map((s) => s.key));
  const own = evs.filter((e) => !e.planKey || !keys.has(e.planKey)); // linked ones show as the session itself
  const moves = [...sessions, ...own.filter((e) => EVENT_KINDS[e.kind]?.move).map((e) => ({ key: e.series || e.id, kind: 'event', evKind: e.kind, name: e.title, time: e.time, place: e.place }))];
  const tasks = prepTasks(plan, { meals, moves, equipment: state.profile?.equipment });
  return { plan, meals, sessions, own, tasks };
}

/** Things from last night's plan that must leave the house with you today: a lunchbox, a packed bag. */
export function takeAlong(state, date) {
  return planParts(state, date).tasks.filter((t) => t.take);
}

const savePlan = (ctx, date, fn, opts = { quiet: true }) => ctx.update((st) => {
  const p = dayPlan(st, date);
  fn(p, st);
  st.dayPlans = { ...(st.dayPlans || {}), [date]: p };
  return st;
}, opts);

const dayName = (date) => fmtDate(date, { weekday: 'long' });
const hm = (min) => `${Math.floor(min / 60)} h${min % 60 ? ` ${min % 60} min` : ''}`;

// ---------- pieces ----------

function header(state, date, step, steps) {
  const i = steps.indexOf(step);
  return `<header class="page-head"><div><div class="eyebrow">${esc(fmtDate(date, { weekday: 'long', day: 'numeric', month: 'long' }))}</div><h1>Plan tomorrow</h1></div></header>
    <nav class="pm-steps" aria-label="Steps of tonight’s plan" style="grid-template-columns:${steps.map((s) => (s === step ? 'auto' : 'minmax(0,1fr)')).join(' ')}">${steps.map((s, j) => {
      const done = j < i;
      return `<a class="pm-step ${s === step ? 'on' : done ? 'done' : ''}" href="#/plan/${s}" aria-label="Step ${j + 1}: ${STEPS[s].label}${done ? ' (done)' : ''}" ${s === step ? 'aria-current="step"' : ''}><span class="pm-step-ico" aria-hidden="true">${done ? '✓' : STEPS[s].emoji}</span><span class="pm-step-label">${STEPS[s].label}</span></a>`;
    }).join('')}</nav>`;
}

function lead(n, total, title, text) {
  return `<div class="pm-lead"><div class="pm-count">Step ${n} of ${total}</div><h2>${title}</h2><p>${text}</p></div>`;
}

function footer(step, steps, nextLabel = '') {
  const i = steps.indexOf(step);
  const prev = steps[i - 1];
  const next = steps[i + 1];
  return `<div class="action-bar pm-bar">${prev ? `<a class="btn ghost" href="#/plan/${prev}">${icon('back')}Back</a>` : '<a class="btn ghost" href="#/today">Not now</a>'}
    ${next ? `<a class="btn primary" href="#/plan/${next}">${esc(nextLabel)}${icon('chevron')}</a>` : `<button class="btn primary" data-action="planDone">${icon('check')}Tomorrow is planned</button>`}</div>`;
}

/** Reminders to get ready, each one a big tick target. */
function prepList(tasks) {
  return `<ul class="prep">${tasks.map((t) => `<li><button type="button" class="prep-item ${t.done ? 'done' : ''}" data-action="planPrep" data-id="${esc(t.id)}" aria-pressed="${t.done}">
      <span class="prep-check" aria-hidden="true">${icon('check')}</span>
      <span class="prep-body"><strong><span aria-hidden="true">${t.emoji}</span> ${esc(t.text)}</strong>${t.hint ? `<small>${esc(t.hint)}</small>` : ''}</span></button></li>`).join('')}</ul>`;
}

/** An active habit whose own cue is this very moment ("when I plan tomorrow’s meals"): tick it here. */
function cueHabit(state, ids, why) {
  const a = store.visibleHabits(state).find((x) => ids.includes(x.id));
  if (!a) return '';
  const done = !!state.habits.log[store.today()]?.[a.id];
  return `<div class="pm-cue ${done ? 'done' : ''}"><button class="check ${done ? 'on' : ''}" data-action="planHabitTick" data-id="${esc(a.id)}" aria-pressed="${done}" aria-label="${esc(habitById(a.id).title)}: done today">${icon('check')}</button>
    <div class="grow"><div class="pm-cue-over">Your habit · this is its moment</div><strong>${esc(habitById(a.id).title)}</strong><small>${esc(why)}</small></div></div>`;
}

// ---------- 1. Today ----------

/** A habit that isn't ticked today: did it happen? And if not, what got in the way — with a word for tomorrow. */
function missRow(a, why) {
  const h = habitById(a.id);
  if (!h) return '';
  const id = esc(a.id);
  const timed = HHMM.test(a.time || '');
  return `<li class="rit-habit">
      <div class="rit-habit-top"><strong>${esc(h.title)}</strong><small>${esc(cueText(a.cue))}</small></div>
      <div class="rit-habit-btns" role="group" aria-label="${esc(h.title)}: did it happen today?">
        <button class="btn small primary" data-action="ritHabitDid" data-id="${id}">${icon('check')}Did it</button>
        ${habitLevels(a.id).length > 1 ? `<button class="btn small tonal" data-action="openSmallWin" data-id="${id}">A smaller version</button>` : ''}
        <button class="btn small ${why ? 'tonal' : 'ghost'}" data-action="ritHabitMiss" data-id="${id}" aria-pressed="${!!why}">Not today</button>
      </div>
      ${why ? `<div class="rit-why"><div class="pm-ask">What got in the way? <span class="hint" style="display:inline">optional</span></div>
        <div class="quick-chips">${Object.entries(MISS_REASONS).map(([k, l]) => `<button type="button" aria-pressed="${why === k}" data-action="ritHabitWhy" data-id="${id}" data-why="${k}">${esc(l)}</button>`).join('')}</div>
        <p class="rit-tip">${esc(missTip(why, h, timed))}${why === 'forgot' && !timed ? ' <a href="#/habits">Open your habits</a>' : ''}</p></div>` : ''}
    </li>`;
}

function todayStep(state, d, n, total) {
  const log = state.habits.log[store.today()] || {};
  const habits = store.visibleHabits(state);
  const open = habits.filter((a) => !log[a.id]);
  const habitCard = !habits.length ? ''
    : !open.length ? `<div class="notice ok rit-allhabits">${icon('check')}<div><strong>${habits.length === 1 ? 'Your habit is ticked today.' : `All ${habits.length} habits are ticked today.`}</strong></div></div>`
      : `<div class="card rit-card rit-habits"><h2>${open.length === 1 ? 'One habit isn’t ticked yet' : `${open.length} habits aren’t ticked yet`}</h2>
        <p class="muted">Did ${open.length === 1 ? 'it' : 'they'} happen today? Either answer is fine — it’s only so tomorrow can go better.</p>
        <ul class="rit-habit-list">${open.map((a) => missRow(a, d.missed[a.id])).join('')}</ul></div>`;
  return `${lead(n, total, 'How did today go?', 'No judging, just noticing. It helps you see what works for you.')}
    <div class="card rit-card">
      <div class="rit-faces" role="radiogroup" aria-label="How today went">${FACES.map(([e, l], i) => `<button role="radio" aria-checked="${d.rate === i + 1}" class="rit-face ${d.rate === i + 1 ? 'on' : ''}" data-action="ritRate" data-v="${i + 1}"><span aria-hidden="true">${e}</span><small>${l}</small></button>`).join('')}</div>
    </div>
    ${habitCard}
    <div class="card rit-card rit-three"><h2>Three questions to end the day</h2>
      <p class="muted">A sentence each is plenty, and every one is optional. Your answers are kept in your <a href="#/diary">diary</a>.</p>
      ${tonight().map((x) => `<label class="field rit-q"><span><em class="rit-aim">${esc(x.aim)}</em><span class="rit-ask">${esc(x.q)}</span> <span class="hint">${esc(x.hint)}</span></span><textarea rows="2" maxlength="${ANSWER_MAX}" data-rit-answer="${x.key}" data-change="ritAnswer" placeholder="${esc(x.placeholder)}" enterkeyhint="done">${esc(d.answers[x.key] || '')}</textarea></label>`).join('')}
      <p class="muted" style="margin:0;font-size:var(--text-sm)">Why these three? <a href="#/learn/reflect">The evidence</a></p>
    </div>`;
}

// ---------- 2. Habits ----------

function habitsStep(state, n, total) {
  const today = store.today();
  const active = store.visibleHabits(state);
  const full = state.habits.active.length >= MAX_ACTIVE;
  let best = null;
  const rows = active.map((a) => {
    const h = habitById(a.id);
    const st = streak(state.habits.log, a.id, today);
    if (st >= 2 && (!best || st > best.st)) best = { st, title: h?.title || '' };
    const days = daysBetween(a.started, today) + 1;
    return `<li class="pm-habit"><span class="pm-habit-ico" aria-hidden="true">${icon(HABIT_ICON[h?.cat] || 'star')}</span>
      <div class="grow"><strong>${esc(h?.title || a.id)}</strong><small>${esc(cueText(a.cue))}</small>
        <span class="pm-tags">${st >= 2 ? `<span class="tag warm">${icon('flame', 'tiny')}${st}-day streak</span>` : ''}<span class="tag">${days > 66 ? 'Habit formed ✓' : `Day ${days} of ~66`}</span></span></div>
      <button class="btn small ghost" data-action="planHabitRemove" data-id="${esc(a.id)}" aria-label="Remove ${esc(h?.title || 'habit')}">Remove</button></li>`;
  }).join('');
  const cheer = best ? `You’re on a ${best.st}-day streak with “${best.title}”. Tomorrow keeps it going.` : active.length ? 'Small and specific wins. Tomorrow you only need to show up for these.' : '';
  return `${lead(n, total, active.length ? 'Are these your habits for tomorrow?' : 'Pick a habit for tomorrow', active.length ? 'Keep them, add one, or take one off. Fewer habits done well beat many done sometimes.' : 'One small action, tied to something you already do every day.')}
    ${active.length ? `<div class="card pm-card"><ul class="pm-list">${rows}</ul>
      ${cheer ? `<p class="pm-cheer">${icon('flame', 'tiny')} ${esc(cheer)}</p>` : ''}</div>` : `<div class="card empty-state">${icon('habits')}<strong>No habits yet</strong>Add one below — it slots into your day at the moment you choose.</div>`}
    <button class="btn tonal block pm-add" data-action="planHabitOpen">${icon(full ? 'swap' : 'plus')}${full ? 'Swap in a different habit' : 'Add a habit'}</button>
    <p class="muted pm-note">Want to change the moment you do one? <a href="#/habits">Open your habits</a></p>`;
}

function addHabitSheet(state) {
  const activeIds = state.habits.active.map((a) => a.id);
  const gone = state.habits.retired.map((r) => r.id);
  const full = activeIds.length >= MAX_ACTIVE;
  const taken = new Set([...activeIds, ...gone]);
  const own = ownHabits().filter((h) => !taken.has(h.id)).slice(0, 3);
  const ideas = suggestNext([...taken], state.profile).filter((id) => !store.habitHidden(state, id)).slice(0, 4).map(habitById).filter(Boolean);
  const row = (h, tag) => `<li><div class="lrow"><span class="body"><span class="title" style="display:block">${esc(h.title)}</span><span class="sub" style="display:block">${tag ? `<span class="tag">${tag}</span> ` : ''}${esc(h.cue || h.tiny || '')}</span></span>
    <button class="btn small tonal" data-action="planHabitAdd" data-id="${esc(h.id)}" aria-label="${full ? 'Swap in' : 'Add'} ${esc(h.title)}">${icon(full ? 'swap' : 'plus')}${full ? 'Swap in' : 'Add'}</button></div></li>`;
  return `<div class="sheet-head"><div><div class="over">${full ? `All ${MAX_ACTIVE} slots are in use` : 'For tomorrow'}</div><h2>${full ? 'Swap in a habit' : 'Add a habit'}</h2></div><button class="icon-btn" data-action="sheetClose" aria-label="Close">${icon('x')}</button></div>
    <p class="muted" style="margin-top:0">${full ? 'Three at a time is what works best, so a new one takes the place of another. Its history is kept.' : 'Suggested for you. Start small — the tiny version counts too.'}</p>
    <ul class="rows">${own.map((h) => row(h, 'yours')).join('')}${ideas.map((h) => row(h, '')).join('')}</ul>
    <a class="btn block" href="#/habits" style="margin-top:12px">Browse all habits, or make your own</a>`;
}

// ---------- 3. Meals ----------

function mealsStep(state, date, n, total) {
  const { plan, meals, tasks } = planParts(state, date);
  if (!meals.length) return `${lead(n, total, 'Tomorrow’s meals', 'Your meal plan for tomorrow isn’t ready yet.')}<div class="card empty-state">${icon('meals')}<strong>No meals planned</strong><a href="#/meals">Open your meal plan</a></div>`;
  const usual = mealTimesOn(state, date, meals.map((m) => m.slot), { oneOff: false }); // what that weekday usually looks like
  const d = daySchedule(state.profile);
  const bagTask = tasks.find((t) => t.id === 'meal:bag');
  const lastPacked = [...meals].reverse().find((m) => m.how === 'packed')?.slot;
  const rows = meals.map((m) => {
    const out = m.how === 'out';
    const choices = howChoices(m.slot);
    const mine = tasks.filter((t) => t.id.startsWith(`meal:${m.slot}:`)).concat(bagTask && m.slot === lastPacked ? [bagTask] : []);
    const note = drafts[m.slot] ?? plan.mindful[m.slot] ?? '';
    const name = `${m.label.toLowerCase()} at ${toHHMM(m.time)}`;
    return `<li class="pm-meal">
      <div class="pm-meal-top">
        <div class="grow"><div class="pm-slot">${esc(m.label)}</div>
          <strong class="pm-name">${out ? 'Eating out' : esc(m.name)}</strong>
          <small>${out ? `instead of ${esc(m.name)}` : `${m.leftover ? 'Leftovers' : `${m.minutes} min`}${m.nocook && !m.leftover ? ' · no-cook' : ''}`}</small></div>
        <button class="btn small ghost" data-action="openMeal" data-slot="${m.slot}" data-date="${date}" aria-label="Change ${esc(name)}: ${esc(m.name)}">Change</button>
      </div>
      <div class="pm-when"><label for="pm-time-${m.slot}">Time tomorrow</label>
        <input id="pm-time-${m.slot}" class="pm-time" type="time" value="${toHHMM(m.time)}" data-change="planMealTime" data-slot="${m.slot}">
        ${timeChanged(state, date, m.slot) ? `<button type="button" class="pm-usual" data-action="planMealTimeReset" data-slot="${m.slot}" aria-label="Back to the usual time for ${esc(m.label.toLowerCase())}, ${toHHMM(usual[m.slot])}">usually ${toHHMM(usual[m.slot])} · <u>reset</u></button>` : ''}</div>
      <div class="pm-how ${choices.length === 2 ? 'two' : ''}" role="radiogroup" aria-label="How will you eat ${esc(name)}?">${choices.map((k) => `<button type="button" class="pm-how-opt ${m.how === k ? 'on' : ''}" role="radio" aria-checked="${m.how === k}" data-action="planHow" data-slot="${m.slot}" data-how="${k}" title="${esc(HOW[k].hint)}"><span class="e" aria-hidden="true">${HOW[k].emoji}</span>${esc(howLabel(k, m.slot))}</button>`).join('')}</div>
      ${out ? `<div class="pm-mindful"><label for="pm-mind-${m.slot}">What will you be mindful of?</label>
        <input id="pm-mind-${m.slot}" type="text" maxlength="120" value="${esc(note)}" placeholder="e.g. Stop when I’m comfortably full" data-plan-mindful="${m.slot}" data-change="planMindful" data-slot="${m.slot}" enterkeyhint="done" autocomplete="off">
        <div class="quick-chips pm-ideas">${MINDFUL_IDEAS.filter((t) => t !== note).slice(0, 5).map((t) => `<button type="button" data-action="planMindfulIdea" data-slot="${m.slot}" data-text="${esc(t)}">${esc(t)}</button>`).join('')}</div>
        <small>One sentence is enough. It’s waiting for you at ${esc(m.label.toLowerCase())} tomorrow.</small></div>` : ''}
      ${mine.length ? `<div class="pm-ask">${m.how === 'out' ? 'Worth doing tonight' : 'Get it ready tonight'}</div>${prepList(mine)}` : ''}
    </li>`;
  }).join('');
  const last = meals[meals.length - 1];
  const late = last.time > d.bed - 120;
  return `${lead(n, total, 'Happy with tomorrow’s meals?', 'Check the times fit your day, and tell me how you’ll eat each one — I’ll remind you what to get ready.')}
    <div class="card pm-card"><ul class="pm-list">${rows}</ul></div>
    ${late ? `<div class="notice info">${icon('info')}<div>${esc(last.label)} at ${toHHMM(last.time)} is less than two hours before your usual bedtime (${toHHMM(d.bed)}). A little earlier is kinder to sleep — but it’s your day.</div></div>` : ''}
    ${cueHabit(state, ['planned_treat'], 'Decide on one treat for tomorrow now, and enjoy it sitting down.')}
    <p class="muted pm-note">Times change for tomorrow only. Your usual times are in <a href="#/settings/day">Your day</a>.</p>`;
}

// ---------- 4. Move ----------

function sessionSub(it) {
  if (it.kind === 'strength') return `${it.exercises?.length || 0} exercises · about ${it.minutes} min`;
  if (it.kind === 'activity') return `${it.minutes} min · your activity`;
  return `${it.minutes} min · at a pace where you can talk`;
}

function moveStep(state, date, n, total) {
  const di = weekdayOf(date);
  const { sessions, own, tasks } = planParts(state, date);
  const rows = sessions.map((s) => {
    const mine = tasks.filter((t) => t.id.startsWith(`move:${s.key}:`));
    return `<li class="pm-move">
      <div class="pm-move-top"><span class="cal-emoji" aria-hidden="true">${planEmoji(s.it)}</span>
        <div class="grow"><strong>${esc(s.name)}</strong><small>${esc(sessionSub(s.it))}</small></div>
        <button class="btn small ghost" data-action="openMoveItem" data-key="${esc(s.key)}" data-from="${di}" data-date="${date}" aria-label="Move ${esc(s.name)} to another day">Another day</button></div>
      <form class="plan-when" data-form="planSetWhen" data-key="${esc(s.key)}" data-title="${esc(s.name)}" data-kind="${planKind(s.it)}" data-ev="${esc(s.ev?.id || '')}">
        <input type="time" name="time" value="${esc(s.time)}" aria-label="Time for ${esc(s.name)}" required>
        <input type="text" name="place" value="${esc(s.place)}" maxlength="80" placeholder="Where?" aria-label="Where for ${esc(s.name)}">
        <button class="btn small ${s.ev ? '' : 'primary'}">${s.ev ? 'Update' : 'Set'}</button>
      </form>
      ${s.ev ? `<small class="plan-set">✓ ${esc(s.ev.time)}${s.ev.place ? ` · ${esc(s.ev.place)}` : ''}</small>` : '<small class="pm-hint">Give it a time and a place: that’s what makes it happen.</small>'}
      ${mine.length ? `<div class="pm-ask">Have you got it ready?</div>${prepList(mine)}` : ''}
    </li>`;
  }).join('');
  const ownRows = own.map((e) => {
    const mine = tasks.filter((t) => t.id.startsWith(`move:${e.series || e.id}:`));
    return `<li class="pm-move"><div class="pm-move-top"><span class="cal-emoji" aria-hidden="true">${(EVENT_KINDS[e.kind] || EVENT_KINDS.other).emoji}</span>
      <div class="grow"><strong>${esc(e.title)}</strong><small>${e.time ? esc(e.time) : 'Any time'}${e.place ? ` · ${esc(e.place)}` : ''}${e.public ? ' · open to friends' : ''}</small></div>
      <button class="btn small ghost" data-action="calEdit" data-id="${esc(e.series || e.id)}" data-date="${e.date}" aria-label="Edit ${esc(e.title)}">Edit</button></div>
      ${mine.length ? `<div class="pm-ask">Have you got it ready?</div>${prepList(mine)}` : ''}</li>`;
  }).join('');
  const moving = sessions.length > 0 || own.some((e) => EVENT_KINDS[e.kind]?.move);
  const add = `<div class="quick-chips pm-quick"><button type="button" data-action="calAdd" data-date="${date}" data-kind="walk">🚶 Add a walk</button><button type="button" data-action="calAdd" data-date="${date}" data-kind="cooking">🍲 Batch cooking</button><button type="button" data-action="calAdd" data-date="${date}" data-kind="other">＋ Something else</button></div>`;
  if (!moving) {
    return `${lead(n, total, 'Tomorrow is a rest day', 'Nothing to prepare. Recovery is when your body gets stronger.')}
      <div class="card pm-rest"><div class="pm-rest-emoji" aria-hidden="true">😌</div><strong>Rest day on the plan</strong>
        <p>That’s it for this step. A relaxed walk still counts if you fancy one.</p>${add}</div>
      ${ownRows ? `<div class="card pm-card"><ul class="pm-list">${ownRows}</ul></div>` : ''}`;
  }
  return `${lead(n, total, 'When and where will you move?', 'Say when and where, then get it ready tonight. What’s prepared tends to happen.')}
    <div class="card pm-card"><ul class="pm-list">${rows}${ownRows}</ul>${add}</div>
    ${cueHabit(state, ['clothes_ready'], 'Laying your things out tonight is the habit. Tick it when it’s done.')}`;
}

// ---------- 5. What if ----------

function whatIfStep(state, d, n, total) {
  const keys = situationsFor(state);
  const picked = d.situations.filter((k) => keys.includes(k));
  const sits = picked.length ? picked : ['none'];
  return `${lead(n, total, 'Anything different tomorrow?', 'Plans go wrong in the moments we didn’t see coming. Pick what applies, and decide now what you’ll do.')}
    <div class="card rit-card">
      <div class="rit-sits">${keys.map((k) => `<button class="rit-sit ${picked.includes(k) ? 'on' : ''}" aria-pressed="${picked.includes(k)}" data-action="ritSit" data-k="${k}"><span aria-hidden="true">${SITUATIONS[k].emoji}</span>${esc(SITUATIONS[k].label)}</button>`).join('')}</div>
    </div>
    <div class="card rit-card"><h2>Your if-then plan</h2>
      <p class="muted">Decide now, so tomorrow you don’t have to. Pick one for each, or write your own.</p>
      ${sits.map((k) => {
        const x = SITUATIONS[k];
        const cur = d.plans[k] || '';
        const own = cur && !x.plans.includes(cur);
        return `<div class="rit-group"><div class="over">${x.emoji} ${esc(x.label)}</div>
          ${x.plans.map((t) => `<button class="rit-plan ${cur === t ? 'on' : ''}" aria-pressed="${cur === t}" data-action="ritPlan" data-k="${k}" data-t="${esc(t)}">${esc(t)}</button>`).join('')}
          <input type="text" class="rit-own ${own ? 'on' : ''}" maxlength="140" data-rit-own="${k}" value="${own ? esc(cur) : ''}" placeholder="Or in your words: If …, I’ll …" aria-label="Your own plan for ${esc(x.label)}">
        </div>`;
      }).join('')}
    </div>`;
}

/** The if-then plans as they will be saved: one per situation picked (or the "nothing special" one). */
function ritualPlans(state, d) {
  const picked = d.situations.filter((k) => situationsFor(state).includes(k));
  return (picked.length ? picked : ['none']).map((k) => ({ sit: k, text: d.plans[k] })).filter((p) => p.text);
}

// ---------- 6. Alarm ----------

/** Sleep you'd get before an alarm at `wakeMin` on `date`: from your usual bedtime, or from now if that has passed. */
function sleepBefore(profile, date, wakeMin, now = new Date()) {
  const d = daySchedule(profile);
  const alarm = parseDate(date);
  alarm.setHours(0, wakeMin, 0, 0);
  const bed = parseDate(date);
  bed.setHours(0, d.bed % 1440, 0, 0);
  if (bed >= alarm) bed.setDate(bed.getDate() - 1);
  const past = now > bed;
  return { minutes: Math.max(0, Math.round((alarm - (past ? now : bed)) / 60000)), bed: toHHMM(d.bed), past };
}

function wakeStep(state, date, n, total) {
  const w = wakePlanOn(state, date);
  const d = daySchedule(state.profile);
  const has = w.time != null;
  const day = dayName(date);
  const sub = has
    ? (w.changed ? `Just for tomorrow${w.usual != null ? ` · your usual ${esc(day)} alarm is ${toHHMM(w.usual)}` : ''}` : `Your usual ${esc(day)} alarm`)
    : (w.usual != null ? `Your ${toHHMM(w.usual)} alarm is skipped tomorrow` : `No alarm is set for ${esc(day)}`);
  const s = has ? sleepBefore(state.profile, date, w.time) : null;
  const sleep = !s ? 'No alarm: sleep until you wake. Meal chimes stay quiet until you’re up.'
    : s.minutes >= 7 * 60 ? `${s.past ? 'Lights out now' : `In bed by ${s.bed}`} and that’s ${hm(s.minutes)} of sleep. A rested you makes tomorrow’s choices easier.`
      : `${s.past ? 'Lights out now' : `Bed at ${s.bed}`} gives you ${hm(s.minutes)} of sleep. Could tonight start a little earlier? Even 30 minutes helps tomorrow.`;
  return `${lead(n, total, 'When will you wake up?', 'Last step. Set tomorrow’s alarm, then put the phone down.')}
    <section class="pm-night" aria-label="Your alarm for tomorrow">
      <div class="pm-stars" aria-hidden="true"></div>
      <div class="pm-night-kicker">Wake-up · ${esc(day)}</div>
      ${has ? `<input class="pm-night-time" type="time" value="${toHHMM(w.time)}" data-change="planWakeTime" aria-label="Wake-up time tomorrow">
        <p class="pm-night-sub">${sub}</p>
        <p class="pm-night-hint">Tap the time to change it. Only tomorrow changes.</p>`
        : `<div class="pm-night-off">No alarm</div><p class="pm-night-sub">${sub}</p>
        <form class="pm-night-form" data-form="planWakeSet"><label for="pm-wake">Wake me at</label><input id="pm-wake" type="time" name="time" value="${toHHMM(w.usual ?? d.wake)}" required><button class="pm-night-btn">Set alarm</button></form>`}
      <div class="pm-night-chips">${has ? '<button type="button" data-action="planWakeOff">No alarm tomorrow</button>' : ''}${w.changed && w.usual != null ? `<button type="button" data-action="planWakeUsual">Back to my usual ${toHHMM(w.usual)}</button>` : ''}</div>
    </section>
    <div id="pm-alarm-status"></div>
    <p class="pm-sleep"><span aria-hidden="true">🌙</span> ${esc(sleep)}</p>
    ${alarmNative.available() ? '' : `<div class="notice info">${icon('info')}<div>Alarms ring in the <strong>Android app</strong>. Set here in a browser, it starts ringing once you open the app on your phone.</div></div>`}
    <p class="muted pm-note">Your regular alarms stay as they are. <a href="#/settings/alarms">All alarms</a></p>`;
}

// ---------- Done: tonight's checklist and tomorrow at a glance ----------

function glance(state, date) {
  const { plan, meals, sessions, own } = planParts(state, date);
  const d = daySchedule(state.profile);
  const w = wakePlanOn(state, date);
  const timed = [];
  const any = [];
  const mins = (t) => (HHMM.test(t || '') ? Number(t.slice(0, 2)) * 60 + Number(t.slice(3)) : null);
  const row = (time, emoji, title, sub = '') => (time != null ? timed : any).push({ time, emoji, title, sub });
  for (const m of meals) row(m.time, m.how === 'home' ? '🍴' : HOW[m.how].emoji, `${m.label}: ${m.how === 'out' ? 'eating out' : m.name}`, m.how === 'out' ? (plan.mindful[m.slot] ? `“${plan.mindful[m.slot]}”` : '') : m.how === 'home' ? '' : howLabel(m.how, m.slot));
  for (const s of sessions) row(mins(s.time), planEmoji(s.it), s.name, s.place);
  for (const e of own) row(mins(e.time), (EVENT_KINDS[e.kind] || EVENT_KINDS.other).emoji, e.title, e.place);
  // A habit you gave a time of day sits at that time; the others are listed under "Any time" with their cue.
  for (const a of store.visibleHabits(state)) row(mins(a.time), '✅', habitById(a.id)?.title || a.id, cueText(a.cue));
  timed.sort((a, b) => a.time - b.time);
  const li = (r) => `<li><span class="pm-g-time">${r.time != null ? toHHMM(r.time) : ''}</span><span class="pm-g-emoji" aria-hidden="true">${r.emoji}</span><span class="grow"><strong>${esc(r.title)}</strong>${r.sub ? `<small>${esc(r.sub)}</small>` : ''}</span></li>`;
  // The day starts with your alarm — or, without one, whenever you wake.
  const start = li(w.time != null ? { time: w.time, emoji: '⏰', title: 'Wake up' } : { time: null, emoji: '☀️', title: 'No alarm — wake when you’re rested' });
  return `<ul class="pm-glance">${start}${timed.map(li).join('')}${any.length ? `<li class="pm-g-part" aria-hidden="true">Any time</li>${any.map(li).join('')}` : ''}
    <li><span class="pm-g-time">${toHHMM(d.bed)}</span><span class="pm-g-emoji" aria-hidden="true">🌙</span><span class="grow"><strong>Lights out</strong></span></li></ul>`;
}

function doneStep(state, date) {
  const { tasks } = planParts(state, date);
  const left = tasks.filter((t) => !t.done).length;
  const run = planStreak(state.planned, store.today());
  const day = dayName(date);
  const plans = state.ritual?.[date]?.plans || [];
  return `<section class="pm-night pm-done" aria-label="Tomorrow is planned">
      <div class="pm-stars" aria-hidden="true"></div>
      <div class="pm-moon" aria-hidden="true">🌙</div>
      <h1>Tomorrow is planned</h1>
      <p class="pm-night-sub">${tasks.length ? (left ? `${esc(day)} is ready for you. ${left === 1 ? 'One thing' : `${left} things`} to do before bed.` : `${esc(day)} is ready, and so are you. Sleep well.`) : `${esc(day)} is ready for you. Sleep well.`}</p>
      <div class="pm-night-pills">${run >= 2 ? `<span>🔥 ${run} evenings in a row</span>` : ''}<span>+${XP.plan} XP</span></div>
    </section>
    ${tasks.length ? `<div class="section-head"><h2>Before bed</h2><span class="meta">${tasks.length - left} of ${tasks.length} done</span></div>
      <div class="card pm-card">${left ? '' : `<div class="notice ok" style="margin-bottom:10px">${icon('check')}<div><strong>All set.</strong> Future you says thanks.</div></div>`}${prepList(tasks)}</div>` : ''}
    ${plans.length ? `<div class="section-head"><h2>Your if-then plans</h2><a href="#/plan/whatif">Change</a></div>
      <div class="card pm-card"><ul class="rit-list">${plans.map((p) => `<li>${esc(p.text)}</li>`).join('')}</ul><p class="muted pm-note" style="margin:0 0 12px">You’ll see them on Today tomorrow, to tick off when you use one.</p></div>` : ''}
    <div class="section-head"><h2>${esc(day)} at a glance</h2><a href="#/plan/today">Change something</a></div>
    <div class="card pm-card">${glance(state, date)}</div>
    <a class="btn primary large block" href="#/today">Back to today</a>
    <p class="muted pm-note" style="text-align:center">Why planning works: <a href="#/learn/plan_ahead">the evidence</a></p>`;
}

function setWake(ctx, date, time) {
  const list = wakeListFor(ctx.state, date, time);
  if (!list) return ctx.toast(`You already have ${MAX_WAKE_ALARMS} alarms. Delete one in Alarms first.`);
  ctx.update((st) => {
    st.alarms = { ...(st.alarms || {}) };
    st.alarms.wake = { ...(st.alarms.wake || {}), list };
    return st;
  }, { quiet: true });
  const w = wakePlanOn(ctx.state, date);
  if (w.time == null) return ctx.toast('No alarm tomorrow — sleep well');
  ctx.toast(alarmNative.available() ? `Alarm set: ${dayName(date)} ${toHHMM(w.time)}` : `Saved — ${dayName(date)} ${toHHMM(w.time)}, in the Android app`);
}

export default {
  render(state, params = []) {
    const date = planningDate(state);
    const steps = stepsFor(state);
    const planned = isPlanned(state, date);
    // #/plan opens the summary with tonight's checklist once tonight is planned; before that, the step
    // you had reached this evening, or the first one.
    const step = steps.includes(params[0]) ? params[0] : planned ? 'done' : resume.date === date && steps.includes(resume.step) ? resume.step : steps[0];
    resume = { date, step: step === 'done' ? '' : step };
    if (step === 'done') return `<div class="pm" data-date="${date}">${doneStep(state, date)}</div>`;
    const n = steps.indexOf(step) + 1;
    const d = draftFor(state, date);
    const body = step === 'today' ? todayStep(state, d, n, steps.length) : step === 'habits' ? habitsStep(state, n, steps.length) : step === 'meals' ? mealsStep(state, date, n, steps.length)
      : step === 'move' ? moveStep(state, date, n, steps.length) : step === 'whatif' ? whatIfStep(state, d, n, steps.length) : wakeStep(state, date, n, steps.length);
    const next = steps[n];
    const nextLabel = step === 'habits' && store.visibleHabits(state).length ? 'Yes, these' : next ? `Next: ${STEPS[next].label.toLowerCase()}` : '';
    return `<div class="pm" data-date="${date}">${header(state, date, step, steps)}${body}${footer(step, steps, nextLabel)}</div>`;
  },
  async after(root) {
    // An alarm set here must be able to ring: say so if the phone won't let it.
    const el = root.querySelector('#pm-alarm-status'); // only on the alarm step
    if (!el) return;
    const s = await alarmNative.status();
    if (!s || !el.isConnected || (s.notifications && s.exact)) return;
    el.innerHTML = `<div class="notice warn">${icon('alert')}<div class="grow">${s.notifications ? 'Exact alarms aren’t allowed, so the alarm may be late.' : 'Notifications are off for Habit Lab, so the alarm can’t ring.'}</div><a class="btn small" href="#/settings/alarms">Fix</a></div>`;
  },
  actions: {
    // --- today, and what if ---
    ritRate(el, ev, ctx) {
      const v = Number(el.dataset.v);
      draft.rate = draft.rate === v ? 0 : v;
      saveReflect(ctx, { render: true });
    },
    /** One of the three evening questions, saved when you leave the field. */
    ritAnswer(el, ev, ctx) {
      const k = el.dataset.ritAnswer;
      if (!REFLECT_KEYS.includes(k)) return;
      draft.answers[k] = el.value.trim().slice(0, ANSWER_MAX);
      draft.asked[k] = tonight().find((x) => x.key === k).id; // the wording this answer belongs to
      saveReflect(ctx); // no redraw: you may be on your way to the next field or the Next button
    },
    /** A habit that wasn't ticked: it did happen. */
    ritHabitDid(el, ev, ctx) {
      delete draft.missed[el.dataset.id];
      saveReflect(ctx);
      toggleHabit(ctx, el.dataset.id);
    },
    /** …or it didn't, today ("Not today" again takes that back). */
    ritHabitMiss(el, ev, ctx) {
      const id = el.dataset.id;
      if (draft.missed[id]) delete draft.missed[id];
      else draft.missed[id] = 'skip';
      saveReflect(ctx, { render: true });
    },
    /** What got in the way (tap the same one again to leave it open). */
    ritHabitWhy(el, ev, ctx) {
      const { id, why } = el.dataset;
      if (!MISS_KEYS.includes(why)) return;
      draft.missed[id] = draft.missed[id] === why ? 'skip' : why;
      saveReflect(ctx, { render: true });
    },
    ritSit(el, ev, ctx) {
      const k = el.dataset.k;
      const has = draft.situations.includes(k);
      if (k === 'none') draft.situations = has ? [] : ['none'];
      else draft.situations = has ? draft.situations.filter((x) => x !== k) : [...draft.situations.filter((x) => x !== 'none'), k];
      ctx.rerender();
    },
    ritPlan(el, ev, ctx) {
      const k = el.dataset.k;
      if (draft.plans[k] === el.dataset.t) delete draft.plans[k];
      else draft.plans[k] = el.dataset.t;
      ctx.rerender();
    },
    // --- habits ---
    planHabitOpen(el, ev, ctx) {
      openSheet(addHabitSheet(ctx.state), { label: 'Add a habit' });
    },
    planHabitAdd(el, ev, ctx) {
      const id = el.dataset.id;
      // All slots in use: the same sheet asks which habit makes room.
      if (ctx.state.habits.active.length >= MAX_ACTIVE) return updateSheet(swapSheet(ctx.state, id));
      closeSheet();
      addHabit(ctx, id);
    },
    planHabitRemove(el, ev, ctx) {
      removeHabit(ctx, el.dataset.id);
    },
    swapHabit(el, ev, ctx) {
      swapHabitIn(ctx, el.dataset.id, el.dataset.out, !!el.dataset.grad);
    },
    planHabitTick(el, ev, ctx) {
      toggleHabit(ctx, el.dataset.id);
    },
    // --- meals ---
    planMealTime(el, ev, ctx) {
      const slot = el.dataset.slot;
      if (!HHMM.test(el.value)) return;
      const date = planningDate(ctx.state);
      // The usual time for that weekday; choosing it again clears the one-day change.
      const usual = toHHMM(mealTimesOn(ctx.state, date, planDayFor(ctx.state, date).map((m) => m.slot), { oneOff: false })[slot] ?? 0);
      ctx.update((st) => {
        const day = { ...(st.mealTimes?.[date] || {}) };
        if (el.value === usual) delete day[slot];
        else day[slot] = el.value;
        st.mealTimes = { ...(st.mealTimes || {}), [date]: day };
        return st;
      }, { quiet: true });
      ctx.toast(`${slotLabel(slot)} at ${el.value} tomorrow`);
    },
    planMealTimeReset(el, ev, ctx) {
      const date = planningDate(ctx.state);
      ctx.update((st) => {
        const day = { ...(st.mealTimes?.[date] || {}) };
        delete day[el.dataset.slot];
        st.mealTimes = { ...(st.mealTimes || {}), [date]: day };
        return st;
      }, { quiet: true });
    },
    planHow(el, ev, ctx) {
      const { slot, how } = el.dataset;
      if (!howChoices(slot).includes(how)) return;
      if (ctx.state.game?.haptics !== false) buzz(8);
      savePlan(ctx, planningDate(ctx.state), (p) => {
        if (how === 'home') delete p.how[slot];
        else p.how[slot] = how;
      });
      if (how === 'out') setTimeout(() => document.getElementById(`pm-mind-${slot}`)?.scrollIntoView({ block: 'center', behavior: 'smooth' }), 60);
    },
    planMindful(el, ev, ctx) {
      const slot = el.dataset.slot;
      const text = el.value.trim().slice(0, 120);
      delete drafts[slot];
      // No redraw: you may be on your way to the next field or the Next button.
      savePlan(ctx, planningDate(ctx.state), (p) => {
        if (text) p.mindful[slot] = text;
        else delete p.mindful[slot];
      }, { quiet: true, render: false });
    },
    planMindfulIdea(el, ev, ctx) {
      const { slot, text } = el.dataset;
      delete drafts[slot];
      savePlan(ctx, planningDate(ctx.state), (p) => {
        p.mindful[slot] = text;
      });
      ctx.toast('Saved — it’ll be there at the table');
    },
    // --- get ready tonight ---
    planPrep(el, ev, ctx) {
      const id = el.dataset.id;
      const date = planningDate(ctx.state);
      const on = !dayPlan(ctx.state, date).prep[id];
      if (ctx.state.game?.haptics !== false) buzz(on ? 12 : 6);
      savePlan(ctx, date, (p) => {
        if (on) p.prep[id] = true;
        else delete p.prep[id];
      });
      const tasks = planParts(ctx.state, date).tasks;
      if (on && tasks.length && tasks.every((t) => t.done) && isPlanned(ctx.state, date)) {
        confetti(0.5);
        ctx.toast('Everything’s ready. Sleep well 🌙');
      }
    },
    // --- movement ---
    planSetWhen(form, ev, ctx, data) {
      const time = /^\d{2}:\d{2}$/.test(data.time || '') ? data.time : '';
      if (!time) return ctx.toast('Pick a time');
      const date = planningDate(ctx.state);
      const id = form.dataset.ev || `ev_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
      const place = String(data.place || '').trim().slice(0, 80);
      const e = { id, planKey: form.dataset.key, title: form.dataset.title, date, time, place, kind: form.dataset.kind, notes: '', public: false };
      ctx.update((st) => {
        const prev = (st.events || []).find((x) => x.id === id);
        if (prev?.repeat) {
          // A repeating event: change just tomorrow's — skip it in the series and add a one-off copy.
          const one = { ...prev, id: `ev_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`, date, time, place };
          delete one.repeat;
          delete one.skip;
          st.events = [...st.events.map((x) => (x.id === id ? { ...x, skip: [...(x.skip || []), date].slice(-200) } : x)), one];
        } else st.events = [...(st.events || []).filter((x) => x.id !== id), prev ? { ...prev, time, place } : e]; // keep its notes, length, sharing
        return st;
      }, { quiet: true });
      ctx.toast(`${form.dataset.title}: ${time}${e.place ? ` at ${e.place}` : ''}`);
      share.sync(ctx);
    },
    // --- alarm ---
    planWakeTime(el, ev, ctx) {
      if (HHMM.test(el.value)) setWake(ctx, planningDate(ctx.state), el.value);
    },
    planWakeSet(form, ev, ctx, data) {
      if (!HHMM.test(data.time || '')) return ctx.toast('Pick a time');
      setWake(ctx, planningDate(ctx.state), data.time);
    },
    planWakeOff(el, ev, ctx) {
      setWake(ctx, planningDate(ctx.state), null);
    },
    planWakeUsual(el, ev, ctx) {
      setWake(ctx, planningDate(ctx.state), 'usual');
    },
    // --- done ---
    planDone(el, ev, ctx) {
      const date = planningDate(ctx.state);
      const first = ctx.state.planned?.[store.today()] == null;
      const d = draftFor(ctx.state, date);
      const plans = ritualPlans(ctx.state, d);
      ctx.update((st) => {
        st.flags = { ...(st.flags || {}), planned: date };
        st.planned = { ...(st.planned || {}), [store.today()]: date };
        // How today went, and the if-then plans for tomorrow (ticked off on Today when you use one).
        const kept = st.ritual?.[date]?.kept;
        st.ritual = { ...(st.ritual || {}), [date]: { situations: d.situations.slice(), plans, ...(kept && JSON.stringify(st.ritual[date].plans) === JSON.stringify(plans) ? { kept } : {}) } };
        // (What you answered about today is saved as you go — see saveReflect — and kept as it is here.)
        const r = cleanReflect(reflectOf(d));
        if (r) st.reflect = { ...(st.reflect || {}), [store.today()]: r };
        // Ticks for reminders that no longer apply (you changed your mind about a meal) are dropped.
        const p = dayPlan(st, date);
        const live = new Set(planParts(st, date).tasks.map((t) => t.id));
        p.prep = Object.fromEntries(Object.entries(p.prep).filter(([id]) => live.has(id)));
        st.dayPlans = { ...(st.dayPlans || {}), [date]: p };
        return st;
      }, { render: false });
      confetti(first ? 0.8 : 0.4);
      ctx.go('#/plan/done');
    },
  },
};

/** On the day: the if-then plans you made last night, to tick off when you used one. */
export function ritualCard(state, date) {
  const r = state.ritual?.[date];
  if (!r?.plans?.length) return '';
  const kept = new Set(r.kept || []);
  return `<section class="card rit-today" aria-label="Your plan for today"><div class="over">🌙 Your plan for today</div>
    <ul>${r.plans.map((p, i) => `<li><button class="rit-keep ${kept.has(i) ? 'on' : ''}" aria-pressed="${kept.has(i)}" data-action="ritKept" data-i="${i}" data-date="${date}"><span class="check ${kept.has(i) ? 'on' : ''}" aria-hidden="true">${kept.has(i) ? icon('check') : ''}</span><span class="grow">${esc(p.text)}</span></button></li>`).join('')}</ul></section>`;
}

export const ritualActions = {
  ritKept(el, ev, ctx) {
    const i = Number(el.dataset.i);
    const date = el.dataset.date;
    ctx.update((st) => {
      const r = st.ritual?.[date];
      if (!r) return st;
      const k = new Set(r.kept || []);
      k.has(i) ? k.delete(i) : k.add(i);
      r.kept = [...k].sort();
      return st;
    }, { quiet: true });
    if (!el.classList.contains('on')) ctx.toast('Plan kept — that’s how habits are built');
  },
};
