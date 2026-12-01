// The (+) in the tab bar: everything you can log, one tap away, from any screen.
import { esc, icon } from '../ui/dom.js';
import * as store from '../store.js';
import { openSheet, closeSheet, updateSheet } from '../ui/sheet.js';
import { CARDIO } from '../data/exercises.js';
import { INTENSITY } from '../engine/workouts.js';
import { searchHobbies, hobbyByName, intensityFromMet } from '../data/hobbies.js';
import { habitById, habitLevels } from '../engine/habits.js';
import { addDays } from '../engine/util.js';
import { itemKey } from '../engine/workouts.js';
import { planEmoji, itemName } from './planmove.js';

/** Today's next planned session that isn't done yet (or null). */
function nextSession(state) {
  const date = store.today();
  const items = store.dayItems(state, date).filter((it) => it.kind !== 'rest');
  const logs = state.workouts.log[date] || [];
  return items.find((it) => !logs.some((x) => (it.kind === 'strength' ? x.kind === 'strength' && x.variant === it.variant : it.kind === 'activity' ? x.actId === it.id : x.kind === 'cardio'))) || null;
}

export function quickLogHtml(state) {
  const today = store.today();
  const next = nextSession(state);
  const tile = (emoji, label, attrs) => `<button class="ql-tile" ${attrs}><span class="ql-emoji" aria-hidden="true">${emoji}</span><span>${label}</span></button>`;
  return `<div class="sheet-head"><div><h2>Log</h2></div><button class="icon-btn" data-action="sheetClose" aria-label="Close">${icon('x')}</button></div>
    ${next ? `<button class="ql-next" data-action="openPlanItem" data-key="${itemKey(next)}" data-date="${today}"><span class="ql-emoji" aria-hidden="true">${planEmoji(next)}</span><span class="grow"><small>Planned today</small><strong>${itemName(next)}</strong></span>${icon('chevron')}</button>` : ''}
    <div class="ql-grid">
      ${tile('🍽️', 'Food', 'data-action="openExtra"')}
      ${store.weighing(state) ? tile('⚖️', 'Weight', 'data-action="openWeigh"') : ''}
      ${tile('🏃', 'Activity', 'data-action="quickActivity"')}
      ${store.habitTracking(state) ? tile('✅', 'Habits', 'data-action="quickHabits"') : ''}
      ${tile('🌊', 'Craving', 'data-action="quickGo" data-href="#/sos"')}
      ${tile('📅', 'Add to calendar', `data-action="calAdd" data-date="${today}"`)}
      ${tile('🌙', 'Plan tomorrow', 'data-action="quickGo" data-href="#/plan"')}
      ${tile('📔', 'Diary', 'data-action="diaryWrite"')}
    </div>`;
}

export function openQuickLog(ctx) {
  openSheet(quickLogHtml(ctx.state), { label: 'Log something' });
}

// ---------- Days you can fill in: today and the six before ----------
const dayLabel = (d, today) => (d === today ? 'Today' : d === addDays(today, -1) ? 'Yesterday' : new Date(d + 'T12:00').toLocaleDateString(undefined, { weekday: 'short' }));
function dayChips(action, cur, n = 7) {
  const today = store.today();
  return `<div class="ql-days" role="radiogroup" aria-label="Which day">${Array.from({ length: n }, (_, i) => addDays(today, -i)).map((d) => `<button type="button" role="radio" aria-checked="${d === cur}" class="${d === cur ? 'on' : ''}" data-action="${action}" data-d="${d}">${esc(dayLabel(d, today))}</button>`).join('')}</div>`;
}

// ---------- Activity: one way to log any movement ----------
let act = null;
function activityHtml(state) {
  const regular = state.profile.activities || [];
  const opts = [...Object.entries(CARDIO).map(([k, c]) => [`c:${k}`, c.label]), ...regular.map((a) => [`a:${a.id}`, a.name])];
  return `<div class="sheet-head"><div><div class="over">Log</div><h2>Activity</h2></div><button class="icon-btn" data-action="sheetClose" aria-label="Close">${icon('x')}</button></div>
    <form data-form="quickActivitySave">
      ${dayChips('quickActDay', act.date, 3)}
      <div class="over" style="margin-top:12px">What did you do?</div>
      <div class="side-chips">${opts.map(([v, l]) => `<button type="button" class="side-chip ${act.what === v ? 'on' : ''}" aria-pressed="${act.what === v}" data-action="quickActWhat" data-v="${esc(v)}">${esc(l)}</button>`).join('')}</div>
      <div class="suggest-wrap" style="margin-top:8px"><input type="text" name="other" maxlength="40" value="${esc(act.other)}" placeholder="Something else — tennis, gardening, yoga…" autocomplete="off" data-act-other aria-label="Something else"><div class="act-sug"></div></div>
      <div class="over" style="margin-top:14px">How long?</div>
      <div class="quick-chips">${[10, 20, 30, 45, 60, 90].map((m) => `<button type="button" data-action="sheetQuickMin" data-v="${m}">${m} min</button>`).join('')}</div>
      <div class="inline-inputs"><input type="number" name="minutes" inputmode="numeric" min="1" max="600" value="${act.minutes}" required aria-label="Minutes"><span class="unit">min</span></div>
      <fieldset class="field" style="border:0;padding:0;margin:12px 0 0"><legend style="font-weight:600;margin-bottom:6px">How hard did it feel?</legend>
        <div class="intensity-opts">${Object.entries(INTENSITY).map(([k, v]) => `<label class="int-opt"><input type="radio" name="intensity" value="${k}" ${k === act.intensity ? 'checked' : ''}><span><strong>${v.label}</strong><small>${esc(v.hint)}</small></span></label>`).join('')}</div></fieldset>
      <button class="btn primary large block" style="margin-top:14px">Log activity</button>
    </form>`;
}
document.addEventListener('input', (ev) => {
  if (!ev.target.matches?.('[data-act-other]') || !act) return;
  act.other = ev.target.value;
  if (act.other.trim()) act.what = '';
  const box = ev.target.parentElement.querySelector('.act-sug');
  box.innerHTML = searchHobbies(act.other, 5).map((h) => `<button type="button" class="side-chip" data-action="quickActSug" data-v="${esc(h.name)}">${esc(h.name)}</button>`).join('');
  document.querySelectorAll('.sheet [data-action=quickActWhat].on').forEach((b) => b.classList.remove('on'));
});

// ---------- Habits: tick them for today or a day you forgot ----------
let habitDay = null;
function habitsHtml(state) {
  const active = store.visibleHabits(state);
  const log = state.habits.log[habitDay] || {};
  return `<div class="sheet-head"><div><div class="over">Log</div><h2>Habits</h2></div><button class="icon-btn" data-action="sheetClose" aria-label="Close">${icon('x')}</button></div>
    <p class="muted" style="margin:0 0 8px;font-size:var(--text-sm)">Forgot to tick one? Pick the day and tick it now.</p>
    ${dayChips('quickHabitDay', habitDay)}
    ${active.length ? `<ul class="qh-list">${active.map((a) => {
      const h = habitById(a.id);
      const v = log[a.id];
      const full = v === true || (typeof v === 'number' && v >= habitLevels(a.id).length);
      return `<li><button class="qh-row ${v ? 'on' : ''}" aria-pressed="${!!v}" data-action="quickHabitToggle" data-id="${esc(a.id)}"><span class="check ${full ? 'on' : v ? 'partial' : ''}" aria-hidden="true">${v ? icon('check') : ''}</span><span class="grow"><strong>${esc(h?.title || a.id)}</strong><small>${esc(a.cue)}</small></span></button></li>`;
    }).join('')}</ul>` : `<p class="muted">No habits yet. <a href="#/habits">Pick one</a></p>`}`;
}

export const quickActions = {
  quickActivity(el, ev, ctx) {
    act = { date: store.today(), what: 'c:walk', other: '', minutes: 30, intensity: 'moderate' };
    openSheet(activityHtml(ctx.state), { label: 'Log activity' });
  },
  quickActDay(el, ev, ctx) {
    keepActForm();
    act.date = el.dataset.d;
    updateSheet(activityHtml(ctx.state));
  },
  quickActWhat(el, ev, ctx) {
    keepActForm();
    act.what = el.dataset.v;
    act.other = '';
    const a = el.dataset.v.startsWith('a:') ? (ctx.state.profile.activities || []).find((x) => `a:${x.id}` === el.dataset.v) : null;
    if (a?.intensity) act.intensity = a.intensity;
    if (a?.minutes) act.minutes = a.minutes;
    updateSheet(activityHtml(ctx.state));
  },
  quickActSug(el, ev, ctx) {
    keepActForm();
    act.other = el.dataset.v;
    act.what = '';
    const h = hobbyByName(el.dataset.v);
    if (h) act.intensity = intensityFromMet(h.met);
    updateSheet(activityHtml(ctx.state));
  },
  quickActivitySave(form, ev, ctx, data) {
    const minutes = Math.round(Number(data.minutes));
    if (!(minutes > 0 && minutes <= 600)) return ctx.toast('How many minutes?');
    const intensity = INTENSITY[data.intensity] ? data.intensity : 'moderate';
    const other = String(data.other || '').trim().slice(0, 40);
    let entry;
    if (other) entry = { kind: 'activity', name: other, intensity, minutes };
    else if (act.what.startsWith('a:')) {
      const a = (ctx.state.profile.activities || []).find((x) => `a:${x.id}` === act.what);
      entry = a ? { kind: 'activity', actId: a.id, name: a.name, intensity, minutes } : null;
    } else if (CARDIO[act.what.slice(2)]) entry = { kind: 'cardio', mode: act.what.slice(2), intensity, minutes };
    if (!entry) return ctx.toast('Pick what you did, or type it.');
    const date = act.date;
    closeSheet();
    ctx.update((st) => {
      st.workouts.log[date] = [...(st.workouts.log[date] || []), entry];
      return st;
    });
    ctx.toast(`${entry.name || CARDIO[entry.mode].label} logged — ${minutes} min${date === store.today() ? '' : `, ${dayLabel(date, store.today()).toLowerCase()}`}`);
  },
  quickHabits(el, ev, ctx) {
    habitDay = store.today();
    openSheet(habitsHtml(ctx.state), { label: 'Log habits' });
  },
  quickHabitDay(el, ev, ctx) {
    habitDay = el.dataset.d;
    updateSheet(habitsHtml(ctx.state));
  },
  quickHabitToggle(el, ev, ctx) {
    const id = el.dataset.id;
    const day = habitDay;
    const was = !!ctx.state.habits.log[day]?.[id];
    ctx.update((st) => {
      const d = { ...(st.habits.log[day] || {}) };
      if (was) delete d[id];
      else d[id] = true;
      st.habits.log = { ...st.habits.log, [day]: d };
      return st;
    }, { quiet: day !== store.today() });
    updateSheet(habitsHtml(ctx.state));
    if (!was && day !== store.today()) ctx.toast(`Ticked for ${dayLabel(day, store.today()).toLowerCase()} — your streak counts it`);
  },
};
function keepActForm() {
  const f = document.querySelector('.sheet form[data-form=quickActivitySave]');
  if (!f || !act) return;
  act.minutes = Number(f.minutes.value) || act.minutes;
  act.intensity = f.querySelector('input[name=intensity]:checked')?.value || act.intensity;
  act.other = f.other.value;
}
