// Habits: compact active list (tap to manage in a sheet), 4-week history, and the habit library.
import { esc, icon, chips } from '../ui/dom.js';
import { habitGrid } from '../ui/charts.js';
import * as store from '../store.js';
import { HABITS, HABIT_CATEGORIES, AUTOMATICITY_ITEMS } from '../data/habits.js';
import { habitById, streak, completionRate, isEstablished, suggestNext, MAX_ACTIVE, ownHabits, setOwnHabits, newOwnId } from '../engine/habits.js';
import { daysBetween } from '../engine/util.js';
import { openSheet, closeSheet, updateSheet } from '../ui/sheet.js';
import { toggleHabit, habitLevelsHtml } from './sheets.js';
import { habitLevels, levelIndex } from '../engine/habits.js';
import { weighText } from '../engine/weigh.js';
import { habitTime, cueTime } from '../engine/dayplan.js';
import { toHHMM } from '../engine/schedule.js';
import { DEFAULT_REMINDERS } from '../engine/reminders.js';
import { mealsFor } from './shared.js';

let filter = 'all';
const CONNECTOR = /^(after|when|before|as soon|once|while|every|at|on|during|whenever)\b/i;
/** "After I pour my coffee" / "When I sit down to eat" — a cue reads as written; a bare one gets "After". */
export const cueText = (cue) => (CONNECTOR.test(String(cue || '').trim()) ? String(cue).trim() : `After ${String(cue || '').trim()}`);

/** What you typed, cleaned: { title, cue, tiny, cat }. */
function ownFrom(data) {
  const t = (v, n) => String(v || '').trim().slice(0, n);
  const cue = t(data.cue, 160);
  return { title: t(data.title, 80), cue: cue && !CONNECTOR.test(cue) ? `After I ${cue.replace(/^i\s+/i, '')}` : cue, tiny: t(data.tiny, 80) || 'Do a two-minute version', cat: HABIT_CATEGORIES[data.cat] ? data.cat : 'mind' };
}

/** A habit's time on today's clock: { time, label, own } or null for any time (see engine/dayplan.js). */
function whenOf(state, a) {
  const meals = Object.fromEntries(mealsFor(state, store.today()).map((m) => [m.slot, m.time]));
  return { at: habitTime(a, state.profile, meals), fromCue: cueTime(a.cue, state.profile, meals) };
}
const clock = (min) => toHHMM(((min % 1440) + 1440) % 1440);

/** Time of day for a habit: a set time (shown then on Today and in your schedule, with a reminder), or any time. */
function whenForm(state, a) {
  const { at, fromCue } = whenOf(state, a);
  const mode = at ? 'time' : 'any';
  const r = { ...DEFAULT_REMINDERS, ...(state.reminders || {}) };
  const reminded = r.enabled && r.habitsOn;
  return `<form data-form="habitWhen" data-id="${esc(a.id)}" class="habit-when" style="margin-top:16px">
      <span class="field-label" id="habit-when-label">Time of day</span>
      <div data-change="habitWhenPick" role="radiogroup" aria-labelledby="habit-when-label">${chips('when', [['time', 'At a set time'], ['any', 'Any time']], mode, { multi: false })}</div>
      <div data-for="time" ${mode === 'time' ? '' : 'hidden'} style="margin-top:10px">
        <input type="time" name="time" value="${at ? clock(at.time) : fromCue ? clock(fromCue.time) : ''}" aria-label="Time of day" style="width:auto;min-width:132px">
        <p class="muted" style="margin:8px 0 0;font-size:var(--text-sm)">${at && !at.own ? 'This time is read from your plan above. Set your own to pin it. ' : ''}Today and your schedule show the habit at this time${reminded ? ', and you get a reminder then unless it’s already ticked.' : '. To be reminded then, turn reminders on under <a href="#/settings/reminders">Reminders</a>.'}</p>
      </div>
      <p class="muted" data-for="any" ${mode === 'any' ? '' : 'hidden'} style="margin:8px 0 0;font-size:var(--text-sm)">No set time: it sits under “Any time today”, and there is no reminder for it.</p>
      <button class="btn tonal small" style="margin-top:10px">Save time</button>
    </form>`;
}

/** Share this habit with supporters, or keep it to yourself (only once you have a link to share). */
function shareRow(state, a) {
  if (!state.share?.id) return '';
  return `<label class="row nowrap habit-share" style="gap:14px;margin-top:18px;cursor:pointer;align-items:flex-start"><span class="grow"><span class="field-label" style="display:block">Share with supporters</span><span class="muted" style="display:block;font-size:var(--text-sm);margin-top:2px">Supporters who see your habits see this one and the days you did it. Switch it off to keep this habit to yourself.</span></span><span class="switch"><input type="checkbox" data-change="habitShare" data-id="${esc(a.id)}" ${a.share !== false ? 'checked' : ''} aria-label="Share this habit with supporters"><span></span></span></label>`;
}

function manageSheet(state, id, mode = '') {
  const a = state.habits.active.find((x) => x.id === id);
  const h = habitById(id);
  if (!a || !h) return '';
  const date = store.today();
  const days = daysBetween(a.started, date) + 1;
  const st = streak(state.habits.log, id, date);
  const rate = completionRate(state.habits.log, id, date, 7, a.started);
  const established = isEstablished(a, state.habits.log, date);
  if (mode === 'rate') {
    return `<div class="sheet-head"><div><div class="over">How automatic is it?</div><h2>${esc(h.title)}</h2></div><button class="icon-btn" data-action="sheetClose" aria-label="Close">${icon('x')}</button></div>
      <form data-form="automaticity" data-id="${id}">
        <p class="muted" style="margin-top:0">This habit is something…</p>
        ${AUTOMATICITY_ITEMS.map((q, i) => `<fieldset style="margin-bottom:12px"><legend style="font-weight:600;color:var(--ink)">${esc(q)}</legend><div class="segmented" role="radiogroup">${[1, 2, 3, 4, 5].map((v) => `<label style="min-width:44px;justify-content:center;display:inline-flex;align-items:center;min-height:38px;cursor:pointer;border-radius:999px;font-weight:600"><input type="radio" name="q${i}" value="${v}" required style="position:absolute;opacity:0"><span>${v}</span></label>`).join('')}</div></fieldset>`).join('')}
        <p class="muted" style="font-size:var(--text-xs)">1 = strongly disagree · 5 = strongly agree</p>
        <button class="btn primary large block">Save</button>
      </form>`;
  }
  return `<div class="sheet-head"><div><div class="over">Habit · day ${days} of ~66</div><h2>${esc(h.title)}</h2></div><button class="icon-btn" data-action="sheetClose" aria-label="Close">${icon('x')}</button></div>
    <div class="hero-pills" style="margin-bottom:12px"><span class="pill-stat streak">${icon('flame')}${st}-day streak</span><span class="pill-stat">${Math.round(rate * 100)}% last 7 days</span>${a.automaticity != null ? `<span class="pill-stat">automatic ${a.automaticity.toFixed(1)}/5</span>` : ''}${established ? '<span class="pill-stat" style="background:var(--accent-soft);color:var(--accent)">sticking</span>' : ''}</div>
    <div class="section-title" style="margin-top:0">How did it go today?</div>
    ${habitLevelsHtml(state, id)}
    <div class="divider" style="margin:16px 0"></div>
    <div class="meter" role="progressbar" aria-valuemin="0" aria-valuemax="66" aria-valuenow="${Math.min(66, days)}" aria-label="Days toward 66"><span style="width:${Math.min(100, (days / 66) * 100).toFixed(1)}%"></span></div>
    <p class="muted" style="font-size:var(--text-sm)">Habits take about 66 days to feel automatic on average (anywhere from 3 weeks to 8 months).</p>
    <form data-form="cue" data-id="${id}" style="margin-top:14px">
      <label class="field"><span>Your plan: after I…</span><input type="text" name="cue" value="${esc(a.cue)}" maxlength="160"></label>
      <p class="muted" style="margin:-6px 0 10px;font-size:var(--text-sm)">…I will ${esc(h.title.toLowerCase())}. The more specific the moment, the better it works.</p>
      <button class="btn tonal small">Save plan</button>
    </form>
    ${whenForm(state, a)}
    ${shareRow(state, a)}
    ${h.own ? ownEditForm(h) : ''}
    <div class="card flat" style="margin:16px 0 0"><strong>Hard day?</strong> ${esc(h.tiny)}.<p class="muted" style="margin:6px 0 0;font-size:var(--text-sm)">${esc(h.why)} <a href="#/learn/${esc(h.ev)}">Why this works</a></p></div>
    <div class="actions-grid">
      <button class="btn" data-action="rate" data-id="${id}">How automatic is it?</button>
      ${established ? `<button class="btn primary" data-action="retire" data-id="${id}">Graduate it</button>` : `<button class="btn" data-action="remove" data-id="${id}">Stop tracking</button>`}
      ${established ? `<button class="btn ghost danger full" data-action="remove" data-id="${id}">Stop tracking</button>` : ''}
    </div>`;
}

/** Fields for making or editing your own habit. */
function ownFields(h = {}) {
  return `<label class="field"><span>I will…</span><input type="text" name="title" maxlength="80" required value="${esc(h.title || '')}" placeholder="e.g. Drink a glass of water"></label>
    <label class="field"><span>When? <span class="hint">a moment you already have every day</span></span><input type="text" name="cue" maxlength="160" required value="${esc(h.cue || '')}" placeholder="e.g. After I pour my morning coffee"></label>
    <label class="field"><span>On a hard day, at least… <span class="hint">optional</span></span><input type="text" name="tiny" maxlength="80" value="${esc(h.tiny || '')}" placeholder="e.g. A few sips"></label>
    <label class="field"><span>Type</span><select name="cat">${Object.entries(HABIT_CATEGORIES).map(([k, l]) => `<option value="${k}" ${(h.cat || 'mind') === k ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select></label>`;
}

function ownEditForm(h) {
  return `<details class="card flat" style="margin:16px 0 0"><summary style="cursor:pointer"><strong>Edit your habit</strong></summary>
    <form data-form="ownSave" data-id="${esc(h.id)}" style="margin-top:10px">${ownFields(h)}<button class="btn tonal small">Save changes</button></form></details>`;
}

function ownCard(full) {
  return `<details class="card own-habit" ${ownHabits().length ? '' : 'open'}><summary class="row nowrap" style="cursor:pointer;list-style:none"><span class="slot-ico">${icon('plus')}</span><span class="grow"><strong>Make your own habit</strong><span style="display:block;font-size:var(--text-sm);color:var(--ink-3)">Something small, tied to a moment in your day</span></span>${icon('chevron')}</summary>
    <form data-form="ownCreate" style="margin-top:12px">${ownFields()}
      <button class="btn primary">${full ? 'Save to my habits' : 'Create and start'}</button>
      ${full ? '<p class="muted" style="font-size:var(--text-xs);margin:8px 0 0">All 3 slots are in use, so it’s saved under “Yours” — start it when a slot is free.</p>' : ''}
    </form></details>`;
}

/** All 3 slots in use: choose one to swap out for the new habit (its history is kept). */
export function swapSheet(state, id) {
  const h = habitById(id);
  const date = store.today();
  return `<div class="sheet-head"><div><div class="over">All ${MAX_ACTIVE} slots are in use</div><h2>Swap in “${esc(h?.title || '')}”</h2></div><button class="icon-btn" data-action="sheetClose" aria-label="Close">${icon('x')}</button></div>
    <p class="muted" style="margin-top:0">Pick the habit to set aside. Its history stays, and you can start it again any time from the library. Three at a time is what works best — more spreads you thin.</p>
    <ul class="rows">${state.habits.active.map((a) => {
      const x = habitById(a.id);
      const est = isEstablished(a, state.habits.log, date);
      const days = daysBetween(a.started, date) + 1;
      return `<li><div class="lrow"><span class="body"><span class="title" style="display:block">${esc(x?.title || a.id)}</span><span class="sub" style="display:block">Day ${days}${est ? ' · sticking — ready to graduate' : ''}</span></span><button class="btn small ${est ? 'primary' : ''}" data-action="swapHabit" data-id="${esc(id)}" data-out="${esc(a.id)}" ${est ? 'data-grad="1"' : ''}>${est ? 'Graduate & swap' : 'Swap out'}</button></div></li>`;
    }).join('')}</ul>`;
}

// Adding, removing and swapping an active habit: shared with Plan tomorrow, where the evening starts
// with "are these the habits you want to do tomorrow?".

/** Start a habit (or, with all slots in use, ask which one to swap out). */
export function addHabit(ctx, id) {
  if (ctx.state.habits.active.length >= MAX_ACTIVE) return openSheet(swapSheet(ctx.state, id), { label: 'Swap a habit' });
  ctx.undoable(`Added: ${habitById(id).title}`, (st) => {
    if (st.habits.active.length >= MAX_ACTIVE || st.habits.active.some((a) => a.id === id)) return st;
    st.habits.active.push({ id, cue: habitById(id).cue || 'After I…', started: store.today(), automaticity: null });
    return st;
  });
}

/** Stop tracking a habit (its history is kept, and Undo brings it back). */
export function removeHabit(ctx, id) {
  closeSheet();
  ctx.undoable('Stopped tracking — history kept', (st) => {
    st.habits.active = st.habits.active.filter((a) => a.id !== id);
    return st;
  });
}

/** Swap `out` for `id`; `graduate` moves the old one to your graduated habits. */
export function swapHabitIn(ctx, id, out, graduate = false) {
  const title = habitById(id)?.title;
  closeSheet();
  ctx.undoable(`Swapped in: ${title}`, (st) => {
    st.habits.active = st.habits.active.filter((a) => a.id !== out);
    if (graduate) st.habits.retired = [...st.habits.retired.filter((r) => r.id !== out), { id: out, date: store.today() }];
    if (!st.habits.active.some((a) => a.id === id)) st.habits.active.push({ id, cue: habitById(id).cue || 'After I…', started: store.today(), automaticity: null });
    return st;
  });
}

export default {
  render(state) {
    // Habit tracking switched off in About you: nothing is lost, the habits wait here.
    if (!store.habitTracking(state)) {
      return `<header class="page-head"><div><h1>Habits</h1></div></header>
        <div class="card empty-state">${icon('habits')}<strong>Habit tracking is off</strong>Your habits and their history are kept.<div style="margin-top:14px"><a class="btn small" href="#/settings/profile">Switch it on in About you</a></div></div>`;
    }
    const date = store.today();
    const active = store.visibleHabits(state);
    const activeIds = state.habits.active.map((a) => a.id);
    const allEstablished = active.every((a) => isEstablished(a, state.habits.log, date));
    const full = state.habits.active.length >= MAX_ACTIVE;
    // Habits that wait for a setting (About you → What you track): said out loud, since they still hold a slot.
    const paused = store.habitTracking(state) ? state.habits.active.filter((a) => store.habitHidden(state, a.id)) : [];
    const pausedWhy = (id) => (id === 'weigh_daily' ? (store.weighing(state) ? `you weigh in ${weighText(state)}` : 'the weight check is off') : 'calorie counting is off');
    const suggested = suggestNext(activeIds.concat(state.habits.retired.map((r) => r.id)), state.profile).slice(0, 3);
    const retiredIds = state.habits.retired.map((r) => r.id);
    const own = ownHabits();
    if (filter === 'own' && !own.length) filter = 'all';
    const library = [...own, ...HABITS].filter((h) => (filter === 'all' || (filter === 'own' ? h.own : h.cat === filter)) && !activeIds.includes(h.id) && !retiredIds.includes(h.id) && !store.habitHidden(state, h.id));
    const names = Object.fromEntries([...HABITS, ...own].map((h) => [h.id, h.title]));
    const log = state.habits.log[date] || {};
    const rows = active.map((a) => {
      const h = habitById(a.id);
      const on = !!log[a.id];
      const days = daysBetween(a.started, date) + 1;
      const st = streak(state.habits.log, a.id, date);
      const idx = levelIndex(a.id, log[a.id]);
      const fullDone = idx === habitLevels(a.id).length - 1;
      const partial = idx >= 0 && !fullDone;
      return `<li><div class="lrow ${fullDone ? 'done' : ''}">
        <button class="check ${fullDone ? 'on' : partial ? 'partial' : ''}" data-action="toggle" data-id="${a.id}" aria-pressed="${fullDone}" aria-label="${esc(h.title)} done today">${icon('check')}</button>
        <button class="body row-btn" data-action="manage" data-id="${a.id}"><div class="title"><span>${esc(h.title)}</span></div><div class="sub">${partial ? `<span style="color:var(--accent);font-weight:650">Small win · ${esc(habitLevels(a.id)[idx].label)}</span>` : `${whenOf(state, a).at?.own ? `${esc(a.time)} · ` : ''}${esc(cueText(a.cue))}`}</div>
          ${days > 66 ? `<span class="sub" style="display:block;color:var(--accent);font-weight:650;margin-top:4px">Habit formed ✓ · ${st}-day streak</span>` : `<span class="meter" style="display:block;height:5px;margin:8px 0 2px"><span style="width:${Math.min(100, (days / 66) * 100).toFixed(1)}%"></span></span><span class="sub" style="display:block;font-size:var(--text-xs)">Day ${days} of ~66 · ${st}-day streak</span>`}</button></div></li>`;
    }).join('');
    const libRows = library.map((h) => `<li><div class="lrow"><span class="body"><span class="title" style="display:block">${esc(h.title)}${h.own ? ' <span class="tag" style="vertical-align:2px">yours</span>' : suggested.includes(h.id) ? ' <span class="tag" style="background:var(--accent-soft);color:var(--accent);vertical-align:2px">suggested</span>' : ''}</span><span class="sub" style="display:block">${h.own ? esc(h.cue || 'Pick a moment when you add it') : `${esc(h.cue)} · <a href="#/learn/${esc(h.ev)}">evidence</a>`}</span></span>
      ${h.own ? `<button class="icon-btn" data-action="ownDelete" data-id="${esc(h.id)}" aria-label="Delete ${esc(h.title)}">${icon('trash')}</button>` : ''}<button class="btn small tonal" data-action="add" data-id="${h.id}" aria-label="${full ? `Swap in ${esc(h.title)}` : `Add ${esc(h.title)}`}">${icon(full ? 'swap' : 'plus')}${full ? 'Swap in' : 'Add'}</button></div></li>`).join('');
    const libraryBlock = () => `<div class="scroll-x" style="margin-bottom:10px">${[['all', 'All'], ...(own.length ? [['own', 'Yours']] : []), ...Object.entries(HABIT_CATEGORIES)].map(([k, l]) => `<button type="button" class="qchip ${filter === k ? 'done' : ''}" style="padding-left:12px" data-action="filter" data-value="${k}" aria-pressed="${filter === k}">${esc(l)}</button>`).join('')}</div>
      <div class="card tight" style="${full ? 'box-shadow:none;margin:0' : ''}"><ul class="rows">${libRows || '<li class="empty-state">Nothing else in this category.</li>'}</ul></div>`;
    return `<header class="page-head"><div><div class="eyebrow">${state.habits.active.length} of ${MAX_ACTIVE} active</div><h1>Habits</h1></div>${state.habits.active.length ? '<button class="btn small tonal" data-action="quickHabits">Forgot one?</button>' : ''}</header>
      <p class="muted" style="margin:-8px 0 14px">Small actions tied to something you already do. One missed day doesn’t matter — just don’t miss twice.</p>
      ${active.length ? `<div class="card tight"><ul class="rows">${rows}</ul></div>` : `<div class="card empty-state">${icon('habits')}<strong>No active habits</strong>Pick one small habit from the library below.</div>`}
      ${paused.length ? `<p class="muted habits-paused" style="font-size:var(--text-sm);margin:10px 2px 0">Paused: ${paused.map((a) => `“${esc(names[a.id] || habitById(a.id)?.title || a.id)}”, because ${esc(pausedWhy(a.id))}`).join('; ')}. ${paused.length > 1 ? 'They keep their places' : 'It keeps its place'} and history. <a href="#/settings/profile">Change</a></p>` : ''}
      ${active.length ? `<div class="section-head"><h2>Last 4 weeks</h2></div><div class="card">${habitGrid(active.map((a) => a.id), state.habits.log, date, 28, names)}</div>` : ''}
      ${full ? `${ownCard(true)}<details class="card" style="margin-top:12px" ${filter === 'own' ? 'open' : ''}><summary class="row nowrap" style="cursor:pointer;list-style:none"><span class="slot-ico">${icon('plus')}</span><span class="grow"><strong>Browse habits (${library.length})</strong><span style="display:block;font-size:var(--text-sm);color:var(--ink-3)">All 3 slots are in use — tap “Swap in” to trade one</span></span>${icon('chevron')}</summary><div style="margin-top:12px">${libraryBlock()}</div></details>`
        : `<div class="section-head"><h2>Add a habit</h2><span class="meta">${active.length && !allEstablished ? 'Add one when the current ones feel easy' : 'Start with one or two'}</span></div>${ownCard(false)}${libraryBlock()}`}
      ${state.habits.retired.length ? `<div class="section-head"><h2>Graduated</h2><span class="meta">part of your routine now</span></div><div class="card tight"><ul class="rows">${state.habits.retired.map((r) => `<li><div class="lrow"><span class="check on" aria-hidden="true">${icon('check')}</span><span class="body"><span class="title" style="display:block">${esc(names[r.id])}</span><span class="sub" style="display:block">Automatic since ${esc(r.date)}</span></span></div></li>`).join('')}</ul></div>` : ''}`;
  },
  actions: {
    toggle(el, ev, ctx) {
      toggleHabit(ctx, el.dataset.id);
    },
    ownCreate(form, ev, ctx, data) {
      const h = ownFrom(data);
      if (!h.title) return;
      const id = newOwnId();
      const start = ctx.state.habits.active.length < MAX_ACTIVE;
      ctx.update((st) => {
        st.habits.own = [...(st.habits.own || []), { id, ...h }].slice(-30);
        setOwnHabits(st.habits.own);
        if (start) st.habits.active.push({ id, cue: h.cue || 'After I…', started: store.today(), automaticity: null });
        return st;
      });
      if (!start) filter = 'own'; // show it under "Yours"
      ctx.toast(start ? `Started: ${h.title}` : `Saved: ${h.title}`);
      ctx.rerender();
    },
    ownSave(form, ev, ctx, data) {
      const id = form.dataset.id;
      const h = ownFrom(data);
      if (!h.title) return;
      ctx.update((st) => {
        st.habits.own = (st.habits.own || []).map((x) => (x.id === id ? { id, ...h } : x));
        setOwnHabits(st.habits.own);
        const a = st.habits.active.find((x) => x.id === id);
        if (a && h.cue) a.cue = h.cue;
        return st;
      });
      updateSheet(manageSheet(ctx.state, id));
      ctx.toast('Saved');
    },
    async ownDelete(el, ev, ctx) {
      const id = el.dataset.id;
      if (!(await ctx.confirm(`Delete “${habitById(id)?.title || 'this habit'}”?`, { ok: 'Delete' }))) return;
      ctx.update((st) => {
        st.habits.own = (st.habits.own || []).filter((x) => x.id !== id);
        st.habits.active = st.habits.active.filter((a) => a.id !== id);
        st.habits.retired = st.habits.retired.filter((r) => r.id !== id);
        setOwnHabits(st.habits.own);
        return st;
      });
    },
    manage(el, ev, ctx) {
      openSheet(manageSheet(ctx.state, el.dataset.id), { label: 'Manage habit' });
    },
    cue(form, ev, ctx, data) {
      const id = form.dataset.id;
      ctx.update((st) => {
        const a = st.habits.active.find((x) => x.id === id);
        if (a) a.cue = data.cue.trim() || habitById(id).cue;
        return st;
      });
      updateSheet(manageSheet(ctx.state, id));
      ctx.toast('Plan saved');
    },
    /** At a set time / Any time: show the time field or the note about any time. */
    habitWhenPick(el, ev) {
      for (const part of el.closest('form').querySelectorAll('[data-for]')) part.hidden = part.dataset.for !== ev.target.value;
    },
    /** A habit's time of day: 'HH:MM', or any time of the day. Today, your schedule and its reminder follow. */
    habitWhen(form, ev, ctx, data) {
      const id = form.dataset.id;
      const time = data.when === 'any' ? 'any' : data.time;
      if (time !== 'any' && !/^([01]\d|2[0-3]):[0-5]\d$/.test(time || '')) return ctx.toast('Pick a time first.');
      ctx.update((st) => {
        st.habits.active = st.habits.active.map((a) => (a.id === id ? { ...a, time } : a));
        return st;
      }, { quiet: true });
      updateSheet(manageSheet(ctx.state, id));
      ctx.toast(time === 'any' ? 'Any time of the day' : `Every day at ${time}`);
    },
    /** Share this habit with supporters, or keep it to yourself (js/engine/support.js leaves it out of the summary). */
    habitShare(el, ev, ctx) {
      const id = el.dataset.id;
      const on = el.checked;
      ctx.update((st) => {
        st.habits.active = st.habits.active.map((a) => {
          if (a.id !== id) return a;
          const next = { ...a };
          if (on) delete next.share;
          else next.share = false;
          return next;
        });
        return st;
      }, { quiet: true, render: false });
      ctx.toast(on ? 'Shared with supporters who see your habits.' : 'Kept to yourself — supporters don’t see this habit.');
    },
    rate(el, ev, ctx) {
      updateSheet(manageSheet(ctx.state, el.dataset.id, 'rate'));
    },
    automaticity(form, ev, ctx, data) {
      const id = form.dataset.id;
      const vals = [0, 1, 2, 3].map((i) => Number(data[`q${i}`]));
      const avg = vals.reduce((a, b) => a + b, 0) / vals.length;
      ctx.update((st) => {
        const a = st.habits.active.find((x) => x.id === id);
        if (a) a.automaticity = avg;
        return st;
      });
      updateSheet(manageSheet(ctx.state, id));
      ctx.toast(avg >= 4 ? 'It’s sticking — you could add another habit.' : 'Keep repeating it in the same moment; it gets easier.');
    },
    retire(el, ev, ctx) {
      const id = el.dataset.id;
      closeSheet();
      ctx.undoable('Graduated! Pick your next habit.', (st) => {
        st.habits.active = st.habits.active.filter((a) => a.id !== id);
        st.habits.retired = [...st.habits.retired, { id, date: store.today() }];
        return st;
      });
    },
    remove(el, ev, ctx) {
      removeHabit(ctx, el.dataset.id);
    },
    add(el, ev, ctx) {
      addHabit(ctx, el.dataset.id);
    },
    swapHabit(el, ev, ctx) {
      swapHabitIn(ctx, el.dataset.id, el.dataset.out, !!el.dataset.grad);
    },
    filter(el, ev, ctx) {
      filter = el.dataset.value;
      ctx.rerender();
    },
  },
};
