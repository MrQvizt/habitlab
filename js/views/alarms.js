// Settings → Alarms & wake-up: a clock-app style page. Changes apply immediately.
import { esc, icon } from '../ui/dom.js';
import { alarmsOf, mealSlots, planMealTimes, STYLES, fmtTime, nextWake, nextDate, onceDate, morningOn, slotName, MAX_WAKE_ALARMS, FREE_CHOICES } from '../engine/alarms.js';
import { daySchedule, toMin } from '../engine/schedule.js';
import { weekOrder, isoDate, addDays, parseDate, DAY_SHORT } from '../engine/util.js';
import { VALUES, MESSAGE_SETS, DEFAULT_SETS, MAX_VALUES, MAX_OWN, VALUE_LEN, valueInfo, morningMessages, messageForDay, addReason, removeReason } from '../data/affirmations.js';
import { REASONS, REASON_CATS } from '../data/reasons.js';

// Reason library state (kept across re-renders while you browse).
let reasonCat = 'health';
let reasonQuery = '';
let libOpen = false;
document.addEventListener('input', (ev) => {
  if (ev.target.dataset?.filter === 'reason') reasonQuery = ev.target.value;
});
document.addEventListener('toggle', (ev) => {
  if (ev.target.classList?.contains('reason-lib')) libOpen = ev.target.open;
}, true);
import * as alarmNative from '../alarm-native.js';
import { MELODIES, DEFAULT_SOUND, melodiesFor, soundLabel, nativeSound, previewMelody, stopPreview } from '../data/melodies.js';
import { openSheet, updateSheet } from '../ui/sheet.js';

const KIND_NAME = { wake: 'Wake-up', wind: 'Wind-down', bed: 'Bedtime', meals: 'Meal' };
const soundOf = (a, key) => a[key].sound || DEFAULT_SOUND[key];

function soundRow(a, key) {
  return `<button type="button" class="al-sound" data-action="alarmSoundOpen" data-key="${key}"><span class="al-sound-ico">♪</span><span class="grow"><span class="al-kicker">Sound</span><strong>${esc(soundLabel(soundOf(a, key)))}</strong></span>${icon('chevron')}</button>`;
}

/** The sound picker sheet for one alarm. */
function soundSheet(state, key) {
  const a = alarmsOf(state);
  const cur = soundOf(a, key);
  const native = alarmNative.available();
  const row = (value, name, hint, play) => `<li class="snd-row ${cur === value ? 'on' : ''}">
      <button type="button" class="snd-play" data-action="alarmSoundPlay" data-sound="${esc(value)}" aria-label="Play ${esc(name)}">▶</button>
      <button type="button" class="snd-pick grow" data-action="alarmSoundSet" data-key="${key}" data-sound="${esc(value)}" aria-pressed="${cur === value}"><strong>${esc(name)}</strong><small>${esc(hint)}</small></button>
      <span class="snd-check" aria-hidden="true">${cur === value ? icon('check') : ''}</span></li>`;
  return `<div class="sheet-head"><div><div class="over">${KIND_NAME[key]} ${a[key].style === 'gentle' ? 'chime' : 'alarm'}</div><h2>Choose a sound</h2></div><button class="icon-btn" data-action="sheetClose" aria-label="Close">${icon('x')}</button></div>
    <p class="muted" style="font-size:var(--text-sm);margin-top:-6px">Tap ▶ to listen. Melodic sounds were linked to feeling less groggy after waking than harsh beeps.</p>
    <ul class="snd-list">${melodiesFor(key).map(([id, m]) => row(id, m.name, m.hint)).join('')}
      ${native ? row('device', 'Phone’s alarm sound', 'The default alarm sound set on your phone') : ''}
      ${native && cur.startsWith('uri:') ? row(cur, soundLabel(cur), 'Picked from your phone') : ''}</ul>
    ${native ? `<button type="button" class="btn tonal" style="width:100%;margin-top:10px" data-action="alarmSoundPhone" data-key="${key}">Choose from phone…</button>` : '<p class="muted" style="font-size:var(--text-xs)">In the Android app you can also use your phone’s own sounds.</p>'}
    ${a[key].style === 'ring' ? '<p class="muted" style="font-size:var(--text-xs);margin:10px 0 0">The alarm starts quietly and grows to full volume over about a minute.</p>' : '<p class="muted" style="font-size:var(--text-xs);margin:10px 0 0">A chime plays the sound twice, at notification volume.</p>'}`;
}

/** The library of reasons: search, themes, tap to add or remove. */
function reasonLibrary(affirm) {
  const picked = new Set((affirm.values || []).map((v) => v.toLowerCase()));
  const q = reasonQuery.trim().toLowerCase();
  const tabs = Object.entries(REASON_CATS).map(([k, l]) => [k, l, REASONS.filter((r) => r[0] === k).length]);
  const mine = REASONS.filter((r) => picked.has(r[1].toLowerCase())).length;
  return `<details class="reason-lib" ${libOpen ? 'open' : ''}><summary id="reasons"><strong>Browse ${REASONS.length} reasons or add your own</strong>${mine ? ` <span class="muted">· ${mine} picked</span>` : ''}</summary>
      <form class="own-value" data-form="affirmAddValue" style="margin-top:8px"><input type="text" name="value" maxlength="${VALUE_LEN}" placeholder="Your own word — e.g. Freedom" aria-label="Add your own reason"><button class="btn small tonal">Add</button></form>
      <input type="search" class="reason-search" autocomplete="off" data-filter="reason" value="${esc(reasonQuery)}" placeholder="Search — e.g. kids, knees, Paris" aria-label="Search reasons">
      <div class="scroll-x" style="margin:8px 0 10px">${tabs.map(([k, l, n]) => `<button type="button" class="qchip ${reasonCat === k ? 'done' : ''}" style="padding-left:12px" data-action="reasonCat" data-value="${k}" aria-pressed="${reasonCat === k}">${esc(l)} <span class="muted">${n}</span></button>`).join('')}</div>
      <div class="reason-grid" data-filter-target="reason">${REASONS.map(([c, t]) => {
        const on = picked.has(t.toLowerCase());
        const text = t.toLowerCase();
        const hide = q ? !text.includes(q) : c !== reasonCat;
        return `<button type="button" class="reason-btn ${on ? 'on' : ''}" data-action="reasonToggle" data-value="${esc(t)}" aria-pressed="${on}" data-filter-text="${esc(text)} ${esc(REASON_CATS[c].toLowerCase())}"${c === reasonCat ? '' : ' data-out="1"'}${hide ? ' hidden' : ''}>${on ? '✓ ' : '+ '}${esc(t)}</button>`;
      }).join('')}</div>
      <p class="muted" style="font-size:var(--text-xs);margin:8px 0 0">Gathered from what people say in weight-loss research and interviews: health comes first for most, then how they feel, look and move, and the people they do it for.</p>
    </details>`;
}

/** Your own values: saved even when not picked (older versions kept them only while picked). */
export function ownValues(affirm = {}) {
  const list = [...(affirm.own || []), ...(affirm.values || []).filter((v) => !VALUES[v])];
  const seen = new Set();
  return list.filter((v) => {
    const k = v.toLowerCase();
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}

const DAYS = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];
const DAY_NAMES = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

const sw = (path, on, label) => `<label class="switch"><input type="checkbox" data-change="alarmSet" data-path="${path}" ${on ? 'checked' : ''} aria-label="${esc(label)}"><span></span></label>`;
const styleSeg = (path, cur) => `<div class="segmented small">${Object.entries(STYLES).map(([k, s]) => `<button type="button" class="${cur === k ? 'on' : ''}" data-action="alarmStyle" data-path="${path}" data-value="${k}" title="${esc(s.hint)}">${s.label}</button>`).join('')}</div>`;

const ALL_DAYS = [0, 1, 2, 3, 4, 5, 6];

/** "Today", "Tomorrow" or "Tue 1 Dec". */
function dayWord(date, now = new Date()) {
  const today = isoDate(now);
  if (date === today) return 'Today';
  if (date === addDays(today, 1)) return 'Tomorrow';
  return parseDate(date).toLocaleDateString([], { weekday: 'short', day: 'numeric', month: 'short' });
}

/** The same inside a sentence: "today", "tomorrow", "Tue 1 Dec". */
const dayIn = (date) => dayWord(date).replace(/^To/, 'to');

/** "Weekdays", "Sat, Sun", "Once · tomorrow" … */
function repeatLabel(w) {
  if (w.once) return w.live ? `Once · ${dayIn(w.date)}` : 'Once';
  const k = w.days.join('');
  if (k === '0123456') return 'Every day';
  if (k === '01234') return 'Weekdays';
  if (k === '56') return 'Weekends';
  return weekOrder().filter((d) => w.days.includes(d)).map((d) => DAY_SHORT[d]).join(', ');
}

/** The wake-up alarms to show: yours, or one ready-made (off, at your usual wake time) to switch on. */
function wakeRows(state) {
  const list = alarmsOf(state).wake.list;
  if (list.length) return list;
  return [{ id: 'w1', time: fmtTime(daySchedule(state.profile).wake), days: ALL_DAYS, on: false, once: false, date: null, skip: null, live: false }];
}

export function alarmsSummary(state) {
  const a = alarmsOf(state);
  const live = a.wake.list.filter((w) => w.live);
  const next = nextWake(state);
  const on = [live.length > 1 ? `${live.length} wake-ups` : next && `wake ${fmtTime(next.time)}`, a.wind.on && 'wind-down', a.bed.on && 'bedtime', a.meals.on && 'meals'].filter(Boolean);
  return on.length ? on.join(' · ') : 'Off';
}

/** One wake-up alarm: time, on/off, days, skip the next one, delete. */
function wakeCard(w, canDelete) {
  const next = w.live && !w.once ? nextDate(w) : null;
  const acts = [
    w.skip ? `<span class="al-skipping">Skipping ${esc(dayWord(w.skip))}</span><button type="button" class="btn small ghost" data-action="wakeSkip" data-id="${esc(w.id)}" data-undo="1">Undo</button>` : next ? `<button type="button" class="btn small ghost" data-action="wakeSkip" data-id="${esc(w.id)}">Skip ${esc(dayIn(next))}</button>` : '',
    canDelete ? `<button type="button" class="icon-btn al-del" data-action="wakeDelete" data-id="${esc(w.id)}" aria-label="Delete the ${esc(w.time)} alarm">${icon('trash')}</button>` : '',
  ];
  return `<div class="card alarm-card al-wake ${w.live ? 'on' : ''}" data-wake="${esc(w.id)}">
      <div class="row between nowrap"><div class="grow"><input class="al-time" type="time" value="${esc(w.time)}" data-change="wakeTime" data-id="${esc(w.id)}" aria-label="Wake-up time"><div class="al-rep">${esc(repeatLabel(w))}</div></div>
        <label class="switch"><input type="checkbox" data-change="wakeOn" data-id="${esc(w.id)}" ${w.live ? 'checked' : ''} aria-label="${esc(`${w.time} wake-up alarm, ${repeatLabel(w)}`)}"><span></span></label></div>
      <div class="al-days" role="group" aria-label="Repeat on">${weekOrder().map((i) => `<button type="button" class="al-day ${w.days.includes(i) ? 'on' : ''}" data-action="wakeDay" data-id="${esc(w.id)}" data-day="${i}" aria-pressed="${w.days.includes(i)}" aria-label="${DAY_NAMES[i]}">${DAYS[i]}</button>`).join('')}</div>
      ${acts.some(Boolean) ? `<div class="al-acts">${acts[0]}<span class="grow"></span>${acts[1]}</div>` : ''}
    </div>`;
}

/** The coming mornings: when you're woken, and which chimes wait for that. */
function morningsList(state) {
  const now = new Date();
  const start = now.getHours() < 12 ? 0 : 1;
  const rows = [];
  for (let i = start; i < start + 7; i++) {
    const m = morningOn(state, addDays(isoDate(now), i), now);
    const notes = m.meals.filter((r) => r.time !== r.base).map((r) => (r.time == null ? `no ${slotName(r.slot).toLowerCase()} chime (${fmtTime(r.base)})` : `${slotName(r.slot).toLowerCase()} chime ${fmtTime(r.base)} → ${fmtTime(r.time)}`));
    rows.push(`<li class="${m.alarm == null ? 'free' : ''}"><span class="al-m-day">${esc(dayWord(m.date, now))}</span><span class="al-m-wake">${m.alarm != null ? `⏰ ${fmtTime(m.alarm)}` : 'No alarm'}</span><span class="al-m-note">${esc([m.alarm == null && m.until != null ? `quiet until ${fmtTime(m.until)}` : '', ...notes].filter(Boolean).join(' · '))}</span></li>`);
  }
  return `<ul class="al-mornings" aria-label="Your next mornings">${rows.join('')}</ul>`;
}

export function alarmsPage(state, params = []) {
  if (params[1] === 'reasons') libOpen = true;
  const a = alarmsOf(state);
  const d = daySchedule(state.profile);
  const t = { wind: d.bed - a.wind.before };
  const native = alarmNative.available();
  const affirm = state.affirm || {};
  const sets = affirm.sets || DEFAULT_SETS;
  const msgs = morningMessages(affirm);
  const tomorrow = new Date(Date.now() + 86400000);
  const slots = mealSlots(state, a.meals.snacks);
  const mt = planMealTimes(state);
  const card = (inner, cls = '') => `<div class="card alarm-card ${cls}">${inner}</div>`;
  const wakes = wakeRows(state);
  const testable = a.wake.list.find((w) => w.live);
  const next = nextWake(state);
  const usual = fmtTime(d.wake);
  return `
    ${native ? '<div id="alarm-status"></div>' : `<div class="notice info">${icon('info')}<div>Alarms ring in the <strong>Android app</strong>, even when it’s closed or the phone is on silent. In a browser you can set them up here, and they’ll start once you open the app on your phone.</div></div>`}
    <div class="section-head"><h2>Wake-up alarms</h2><span class="muted" style="font-size:var(--text-sm)">${next ? `Next: ${esc(dayIn(next.date))} ${fmtTime(next.time)}` : 'None set'}</span></div>
    ${wakes.map((w) => wakeCard(w, a.wake.list.length > 0)).join('')}
    ${wakes.length < MAX_WAKE_ALARMS ? `<button type="button" class="btn tonal al-add" data-action="wakeAdd">${icon('plus')} Add alarm</button>` : ''}
    <p class="al-note" style="margin:8px 0 12px">Each alarm has its own time and days — say 08:00 on weekdays, 09:00 on Saturday, 10:00 on Sunday. Tap a day to add or remove it; with no days picked the alarm rings once. Only alarms that are switched on wake you: your usual wake time (${usual}, in <a href="#/settings/day">Your day</a>) just plans your meals.</p>
    ${card(`<div class="row between"><div class="al-kicker">How they ring</div>${native && testable ? `<button class="btn small tonal" data-action="alarmTest" data-id="wake_${esc(testable.id)}">Test in 5 s</button>` : ''}</div>
      <div class="row between" style="margin-top:8px">${styleSeg('wake.style', a.wake.style)}</div>
      ${soundRow(a, 'wake')}
      <p class="al-note">A soft melody that grows louder over a minute, a sunrise screen that slowly brightens, and a kind message to start the day. A regular wake time helps your body clock, when your week allows it.</p>`)}
    ${a.wake.list.length ? card(`<div class="row between nowrap"><div class="grow"><div class="al-kicker">Quiet until you’re up</div><strong class="al-title">Nothing rings before your alarm</strong></div>${sw('quiet.on', a.quiet.on, 'Quiet until you’re up')}</div>
      <p class="al-note">Meal chimes and reminders wait for that morning’s wake-up alarm. Alarm at 10:00 and breakfast planned for 09:30? The breakfast chime moves to after you’re up.</p>
      ${a.quiet.on ? `<label class="row between nowrap" style="gap:8px;font-size:var(--text-sm);margin-top:10px"><span>On a day with no alarm, stay quiet until</span><select data-change="alarmFree" aria-label="On a day with no alarm, stay quiet until">${[...new Set([...FREE_CHOICES, a.quiet.free])].sort((x, y) => x - y).map((m) => `<option value="${m}" ${a.quiet.free === m ? 'selected' : ''}>${fmtTime(Math.min(d.wake + m, 1439))}${m === 0 ? ' (usual)' : ''}</option>`).join('')}</select></label>
      ${morningsList(state)}` : ''}`, a.quiet.on ? 'on' : '') : ''}
    ${card(`<div class="row between nowrap"><div class="grow"><div class="al-kicker">Wind down</div><div class="al-time small">${fmtTime(t.wind)}</div></div>${sw('wind.on', a.wind.on, 'Wind-down reminder')}</div>
      <div class="row between" style="margin-top:8px"><label class="row nowrap" style="gap:8px;font-size:var(--text-sm)"><select data-change="alarmBefore" aria-label="Minutes before bed">${[30, 45, 60, 90].map((m) => `<option value="${m}" ${a.wind.before === m ? 'selected' : ''}>${m} min</option>`).join('')}</select> before bed</label>${styleSeg('wind.style', a.wind.style)}</div>
      ${soundRow(a, 'wind')}
      <p class="al-note">Time to dim the lights and put screens away: bright screens before bed delay sleep and leave you groggier the next morning.</p>`, a.wind.on ? 'on' : '')}
    ${card(`<div class="row between nowrap"><div class="grow"><div class="al-kicker">Bedtime</div><div class="al-time small">${fmtTime(d.bed)}</div></div>${sw('bed.on', a.bed.on, 'Bedtime alarm')}</div>
      <div class="row between" style="margin-top:8px"><a href="#/settings/day" style="font-size:var(--text-sm)">Change your sleep window</a>${styleSeg('bed.style', a.bed.style)}</div>
      ${soundRow(a, 'bed')}
      <p class="al-note">About ${(d.sleepMinutes / 60).toFixed(1)} hours before your usual wake time. People who slept longer ate less the next day.</p>`, a.bed.on ? 'on' : '')}
    ${card(`<div class="row between nowrap"><div class="grow"><div class="al-kicker">Meals</div><div class="al-meals">${slots.filter((s) => mt[s] != null).map((s) => `<span>${fmtTime(mt[s])}</span>`).join('')}</div></div>${sw('meals.on', a.meals.on, 'Meal alarms')}</div>
      <div class="row between" style="margin-top:8px"><label class="row nowrap" style="gap:8px;font-size:var(--text-sm)"><input type="checkbox" data-change="alarmSet" data-path="meals.snacks" ${a.meals.snacks ? 'checked' : ''}> Snacks too</label>${styleSeg('meals.style', a.meals.style)}</div>
      ${soundRow(a, 'meals')}
      <p class="al-note">From your day schedule, so meals come at regular times.${a.quiet.on && a.wake.list.length ? ' On a morning when you’re up later, the first chime waits for you.' : ''}</p>`, a.meals.on ? 'on' : '')}
    <p class="muted" style="font-size:var(--text-sm)">Times come from <a href="#/settings/day">Your day</a>. Quiet nudges to log meals and keep your streak are in <a href="#/settings/reminders">Reminders</a>.</p>
    <div class="card"><label class="row between nowrap" style="font-size:var(--text-sm)"><span>Snooze length <span class="hint" style="display:block">Change it with − and + on the alarm screen too</span></span><select data-change="alarmSnooze">${[...new Set([1, 3, 5, 10, 15, 20, a.snooze])].sort((x, y) => x - y).map((m) => `<option value="${m}" ${a.snooze === m ? 'selected' : ''}>${m} minutes</option>`).join('')}</select></label></div>

    <div class="section-head"><h2>Morning messages</h2><a href="#/learn/morning_mind">Why it works</a></div>
    <div class="card morning-card">
      <div class="al-kicker">Tomorrow you’ll wake up to</div>
      <p class="morning-preview">“${esc(messageForDay(msgs, tomorrow))}”</p>
      <a class="btn small ghost" href="#/wake">See the good-morning screen</a>
    </div>
    <div class="card">
      <h3 style="margin-top:0">Your reasons</h3>
      <p class="muted" style="font-size:var(--text-sm);margin-top:-4px">Pick as many as you like, add your own, or browse ${REASONS.length} reasons people give. The ticked ones show on your morning screen. Reflecting on your own values is the form of self-affirmation shown in brain scans to engage reward and self-related areas — and to help people become more active.</p>
      <div class="chips">${Object.entries(VALUES).map(([k, v]) => `<label class="chip"><input type="checkbox" data-change="affirmValue" value="${k}" ${(affirm.values || []).includes(k) ? 'checked' : ''}><span>${esc(v.label)}</span></label>`).join('')}${ownValues(affirm).map((v) => `<span class="own-chip"><label class="chip own"><input type="checkbox" data-change="affirmValue" value="${esc(v)}" ${(affirm.values || []).includes(v) ? 'checked' : ''}><span>${esc(valueInfo(v).label)}</span></label><button type="button" class="own-x" data-action="affirmRemoveOwn" data-value="${esc(v)}" aria-label="Delete ${esc(valueInfo(v).label)}">${icon('x')}</button></span>`).join('')}</div>
      ${ownValues(affirm).length ? `<p class="muted" style="font-size:var(--text-xs);margin:6px 0 0">Your own reasons stay on the list — tick the ones to use, tap × to delete one. ${(affirm.values || []).length} picked.</p>` : ''}
      ${reasonLibrary(affirm)}
      <label class="field" style="margin-top:14px"><span>Your “why” <span class="hint">Finish the sentence: I’m doing this…</span></span><input type="text" maxlength="120" data-change="affirmWhy" value="${esc(affirm.why || '')}" placeholder="to have energy to play with my kids"></label>
    </div>
    <div class="card">
      <h3 style="margin-top:0">Kinds of messages</h3>
      <div class="options">${Object.entries(MESSAGE_SETS).map(([k, s]) => `<label class="option"><input type="checkbox" data-change="affirmSet" value="${k}" ${sets.includes(k) ? 'checked' : ''}><div><strong>${esc(s.label)}</strong><small class="muted">${esc(s.hint)}</small><small class="muted" style="font-style:italic">“${esc(s.lines[0].replace(/\{[^}]+\}/g, '…'))}”</small></div></label>`).join('')}</div>
      <label class="field" style="margin-top:14px"><span>Your own words <span class="hint">One per line — they come up more often. A note from your future self works well.</span></span><textarea rows="3" maxlength="1200" data-change="affirmCustom" placeholder="You’ve got this.">${esc((affirm.custom || []).join('\n'))}</textarea></label>
      ${(affirm.favs || []).length ? `<p class="muted" style="font-size:var(--text-sm)">♥ ${affirm.favs.length} saved favourite${affirm.favs.length === 1 ? '' : 's'} — shown more often. <button class="btn small ghost" data-action="affirmClearFavs">Clear</button></p>` : ''}
    </div>`;
}

export async function alarmsAfter(root, ctx, params = []) {
  // Opened from the morning screen's link: jump to the library (once, after the router's scroll-to-top).
  if (params[1] === 'reasons') setTimeout(() => window.scrollY < 50 && root.querySelector('.reason-lib')?.scrollIntoView({ block: 'start' }), 0);
  const el = root.querySelector('#alarm-status');
  if (!el) return;
  const s = await alarmNative.status();
  if (!s) return;
  const issues = [];
  if (!s.notifications) issues.push(['notifications', 'Notifications are off for Habit Lab, so alarms can’t show.', 'Turn on']);
  if (!s.exact) issues.push(['exact', 'Exact alarms aren’t allowed, so alarms may be late.', 'Allow']);
  if (!s.fullScreen) issues.push(['fullScreen', 'Full-screen alarms aren’t allowed, so the wake screen won’t open over the lock screen.', 'Allow']);
  // Android only lets an alarm take over the screen while the phone is in use with "Display over other apps".
  if (s.overlay === false) issues.push(['overlay', 'While you’re using your phone, alarms ring as a notification. To have the wake screen take over the whole screen every time, allow “Display over other apps” for Habit Lab.', 'Allow']);
  el.innerHTML = `${issues.map(([k, text, btn]) => `<div class="notice warn">${icon('alert')}<div class="grow">${esc(text)}</div><button class="btn small" data-action="alarmPerm" data-which="${k}">${btn}</button></div>`).join('')}
    ${s.next ? `<div class="notice ok">${icon('clock')}<div class="grow">Next alarm: <strong>${esc(new Date(s.next).toLocaleString([], { weekday: 'short', hour: '2-digit', minute: '2-digit' }))}</strong></div></div>` : ''}
    ${s.count ? `<p class="muted" style="font-size:var(--text-xs);margin:-4px 0 10px">If alarms ever don’t ring, check that battery optimisation isn’t restricting Habit Lab. <button class="btn small ghost" data-action="alarmPerm" data-which="battery">Battery settings</button></p>` : ''}`;
}

const setPath = (st, path, value) => {
  const [k, f] = path.split('.');
  st.alarms = { ...(st.alarms || {}) };
  st.alarms[k] = { ...(st.alarms[k] || {}), [f]: value };
};

/** Your wake-up alarms as they are saved: [{id, time, days, on, date?, skip?}]. */
const wakeDraft = (st) => alarmsOf(st).wake.list.map((w) => ({ id: w.id, time: w.time, days: [...w.days], on: w.on, ...(w.date ? { date: w.date } : {}), ...(w.skip ? { skip: w.skip } : {}) }));
const putWakes = (st, list) => {
  st.alarms = { ...(st.alarms || {}) };
  st.alarms.wake = { ...(st.alarms.wake || {}), list };
};
/** Change one wake-up alarm. The ready-made first alarm is saved the first time you touch it. */
const editWake = (st, id, fn) => {
  const list = wakeDraft(st);
  if (!list.length && id === 'w1') list.push({ id: 'w1', time: fmtTime(daySchedule(st.profile).wake), days: [...ALL_DAYS], on: false });
  const w = list.find((x) => x.id === id);
  if (!w) return;
  fn(w);
  if (w.skip === undefined) delete w.skip;
  putWakes(st, list);
};
/** "Alarm on — rings tomorrow 08:00". */
const wakeToast = (state, id) => {
  const w = alarmsOf(state).wake.list.find((x) => x.id === id);
  const date = w && (w.once ? w.date : nextDate(w));
  const when = date ? `rings ${dayIn(date)} ${w.time}` : 'on';
  return alarmNative.available() ? `Alarm ${when}` : `Saved — ${when} in the Android app`;
};

const save = (ctx, fn) => ctx.update((st) => {
  fn(st);
  return st;
}, { quiet: true });

export const alarmActions = {
  alarmSoundOpen(el, ev, ctx) {
    openSheet(soundSheet(ctx.state, el.dataset.key), { label: 'Alarm sound', onClose: () => {
      stopPreview();
      alarmNative.stopPhonePreview();
    } });
  },
  alarmSoundPlay(el) {
    const sound = el.dataset.sound;
    stopPreview();
    alarmNative.stopPhonePreview();
    if (MELODIES[sound]) previewMelody(sound);
    else alarmNative.previewPhoneSound(nativeSound(sound));
  },
  alarmSoundSet(el, ev, ctx) {
    const { key, sound } = el.dataset;
    save(ctx, (st) => setPath(st, `${key}.sound`, sound));
    updateSheet(soundSheet(ctx.state, key));
    if (MELODIES[sound]) previewMelody(sound, { passes: 1 });
  },
  async alarmSoundPhone(el, ev, ctx) {
    const key = el.dataset.key;
    const cur = soundOf(alarmsOf(ctx.state), key);
    const r = await alarmNative.pickSound(cur.startsWith('uri:') ? cur.slice(4).split('|')[0] : null);
    if (!r) return;
    const title = String(r.title || 'Sound from phone').replace(/\|/g, ' ').slice(0, 80);
    save(ctx, (st) => setPath(st, `${key}.sound`, `uri:${r.uri}|${title}`));
    updateSheet(soundSheet(ctx.state, key));
    ctx.toast(`${KIND_NAME[key]} sound: ${title}`);
  },
  alarmSet(el, ev, ctx) {
    const path = el.dataset.path;
    const on = el.checked;
    save(ctx, (st) => setPath(st, path, on));
    if (on && path.endsWith('.on') && path !== 'quiet.on') ctx.toast(alarmNative.available() ? 'Alarm on' : 'Saved — it will ring in the Android app');
  },
  alarmFree(el, ev, ctx) {
    save(ctx, (st) => setPath(st, 'quiet.free', Number(el.value)));
  },
  wakeOn(el, ev, ctx) {
    const on = el.checked;
    const id = el.dataset.id;
    save(ctx, (st) => editWake(st, id, (w) => {
      w.on = on;
      delete w.skip; // switching it off or on again starts fresh
      if (on && !w.days.length) w.date = onceDate(w.time);
    }));
    if (on) ctx.toast(wakeToast(ctx.state, id));
  },
  wakeTime(el, ev, ctx) {
    if (!/^\d{2}:\d{2}$/.test(el.value)) return;
    const id = el.dataset.id;
    save(ctx, (st) => editWake(st, id, (w) => {
      w.time = el.value;
      w.on = true;
      delete w.skip;
      if (!w.days.length) w.date = onceDate(w.time);
    }));
    ctx.toast(wakeToast(ctx.state, id));
  },
  wakeDay(el, ev, ctx) {
    const day = Number(el.dataset.day);
    save(ctx, (st) => editWake(st, el.dataset.id, (w) => {
      const cur = new Set(w.days);
      if (cur.has(day)) cur.delete(day);
      else cur.add(day);
      w.days = [...cur].sort();
      delete w.skip;
      delete w.date;
      if (!w.days.length) w.date = onceDate(w.time); // no days: it rings once
    }));
  },
  wakeSkip(el, ev, ctx) {
    const id = el.dataset.id;
    const undo = !!el.dataset.undo;
    save(ctx, (st) => editWake(st, id, (w) => {
      if (undo) delete w.skip;
      else w.skip = nextDate(w) || undefined;
    }));
    const w = alarmsOf(ctx.state).wake.list.find((x) => x.id === id);
    if (!undo && w?.skip) ctx.toast(`No ${w.time} alarm ${dayIn(w.skip)} — back as usual after that`);
  },
  wakeAdd(el, ev, ctx) {
    let added = null;
    save(ctx, (st) => {
      const list = wakeDraft(st);
      if (list.length >= MAX_WAKE_ALARMS) return;
      // The days no repeating alarm covers yet (weekdays set → the new one gets the weekend); else it rings once.
      const taken = new Set(list.filter((w) => w.days.length).flatMap((w) => w.days));
      const days = list.length && taken.size < 7 ? ALL_DAYS.filter((x) => !taken.has(x)) : list.length ? [] : ALL_DAYS;
      const last = list[list.length - 1];
      const time = last ? fmtTime(Math.min(toMin(last.time) + 60, 23 * 60 + 59)) : fmtTime(daySchedule(st.profile).wake);
      let n = list.length + 1;
      while (list.some((w) => w.id === `w${n}`)) n++;
      added = { id: `w${n}`, time, days, on: true, ...(days.length ? {} : { date: onceDate(time) }) };
      putWakes(st, [...list, added]);
    });
    if (!added) return;
    ctx.toast(wakeToast(ctx.state, added.id));
    setTimeout(() => document.querySelector(`[data-wake="${added.id}"]`)?.scrollIntoView({ block: 'center', behavior: 'smooth' }), 0);
  },
  wakeDelete(el, ev, ctx) {
    const id = el.dataset.id;
    save(ctx, (st) => putWakes(st, wakeDraft(st).filter((w) => w.id !== id)));
    ctx.toast('Alarm deleted');
  },
  alarmStyle(el, ev, ctx) {
    save(ctx, (st) => setPath(st, el.dataset.path, el.dataset.value));
  },
  alarmBefore(el, ev, ctx) {
    save(ctx, (st) => setPath(st, 'wind.before', Number(el.value)));
  },
  alarmSnooze(el, ev, ctx) {
    save(ctx, (st) => {
      st.alarms = { ...(st.alarms || {}), snooze: Number(el.value) };
    });
  },
  async alarmTest(el, ev, ctx) {
    await alarmNative.sync(ctx.state);
    const ok = await alarmNative.test(el.dataset.id, 5);
    ctx.toast(ok ? 'Ringing in 5 seconds — lock your phone to see the wake screen' : 'Couldn’t start a test alarm');
  },
  alarmPerm(el) {
    alarmNative.openSettings(el.dataset.which);
  },
  affirmValue(el, ev, ctx) {
    const picked = [...document.querySelectorAll('[data-change=affirmValue]:checked')].map((x) => x.value);
    if (picked.length > MAX_VALUES) {
      el.checked = false;
      return ctx.toast(`That’s ${MAX_VALUES} — untick one to pick another`);
    }
    save(ctx, (st) => {
      // Keep own reasons on the list when they're unticked.
      st.affirm = { ...(st.affirm || {}), own: ownValues(st.affirm || {}), values: picked };
    });
  },
  affirmAddValue(form, ev, ctx, data) {
    const v = String(data.value || '').trim().replace(/\s+/g, ' ').slice(0, VALUE_LEN);
    if (!v) return;
    const affirm = ctx.state.affirm || {};
    if ((affirm.values || []).some((x) => x.toLowerCase() === v.toLowerCase())) return ctx.toast('Already on your list');
    if (ownValues(affirm).length >= MAX_OWN) return ctx.toast(`That’s ${MAX_OWN} of your own — delete one to add another`);
    save(ctx, (st) => {
      st.affirm = addReason({ ...(st.affirm || {}), own: ownValues(st.affirm || {}) }, v);
    });
    ctx.toast(`Added “${valueInfo(v).label}”`);
  },
  reasonToggle(el, ev, ctx) {
    const v = el.dataset.value;
    const on = (ctx.state.affirm?.values || []).some((x) => x.toLowerCase() === v.toLowerCase());
    libOpen = true;
    save(ctx, (st) => {
      const cur = { ...(st.affirm || {}), own: ownValues(st.affirm || {}) };
      st.affirm = on ? removeReason(cur, v) : addReason(cur, v);
    });
  },
  reasonCat(el, ev, ctx) {
    reasonCat = el.dataset.value;
    reasonQuery = '';
    libOpen = true;
    ctx.rerender();
  },
  affirmRemoveOwn(el, ev, ctx) {
    const v = el.dataset.value;
    save(ctx, (st) => {
      const cur = st.affirm || {};
      st.affirm = { ...cur, own: ownValues(cur).filter((x) => x !== v), values: (cur.values || []).filter((x) => x !== v) };
    });
    ctx.toast(`Deleted “${valueInfo(v).label}”`);
  },
  affirmWhy(el, ev, ctx) {
    save(ctx, (st) => {
      st.affirm = { ...(st.affirm || {}), why: el.value.trim().slice(0, 120) };
    });
  },
  affirmSet(el, ev, ctx) {
    const picked = [...document.querySelectorAll('[data-change=affirmSet]:checked')].map((x) => x.value);
    if (!picked.length) {
      el.checked = true;
      return ctx.toast('Keep at least one kind of message');
    }
    save(ctx, (st) => {
      st.affirm = { ...(st.affirm || {}), sets: picked };
    });
  },
  affirmCustom(el, ev, ctx) {
    const lines = el.value.split('\n').map((l) => l.trim()).filter(Boolean).slice(0, 20);
    save(ctx, (st) => {
      st.affirm = { ...(st.affirm || {}), custom: lines };
    });
  },
  affirmClearFavs(el, ev, ctx) {
    save(ctx, (st) => {
      st.affirm = { ...(st.affirm || {}), favs: [] };
    });
  },
};

