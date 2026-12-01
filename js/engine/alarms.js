// Alarm clock settings → the specs the native alarm scheduler uses (js/alarm-native.js).
// You can have several wake-up alarms, each with its own days, like a clock app; nothing else rings
// before the first one of the day (see "Quiet until you're up" below).
// Defaults follow sleep research:
// - A regular wake time helps: irregular sleep/wake timing is linked to a later body clock and worse
//   daytime functioning (Phillips 2017). The app says so, and leaves the choice to you.
// - A wind-down reminder 45 minutes before bed to put screens away: reading on a light-emitting
//   device before bed delayed sleep, suppressed melatonin and reduced next-morning alertness
//   compared with a printed book (Chang 2015).
// - Meals at regular times from your day schedule.
import { daySchedule, mealTimes, toHHMM, toMin } from './schedule.js';
import { slotSplit } from '../data/styles.js';
import { planDayFor, isoDate, addDays, weekdayOf } from './util.js';
import { DEFAULT_SOUND, nativeSound } from '../data/melodies.js';
import { mealTimesOn, mealNote } from './prep.js';

export const DEFAULT_ALARMS = {
  // list: your wake-up alarms, as in a clock app — [{id, time, days, on, date?, skip?}]. No days = rings once (on `date`).
  wake: { list: [], style: 'ring' },
  wind: { on: false, before: 45, style: 'gentle' },
  bed: { on: false, style: 'gentle' },
  meals: { on: false, style: 'gentle', snacks: false },
  // Quiet until you're up: meal chimes and reminders wait for that day's wake-up alarm.
  // free: on a day with no alarm, minutes after your usual wake time that they stay quiet.
  quiet: { on: true, free: 120 },
  snooze: 5,
};

export const MAX_WAKE_ALARMS = 12;
export const FREE_CHOICES = [0, 60, 120, 180, 240];
const ALL_DAYS = [0, 1, 2, 3, 4, 5, 6];

export const STYLES = {
  ring: { label: 'Alarm', hint: 'Rings with a gentle melody until you tap “I’m up”. Not answered? It snoozes itself every 5 min for up to an hour.' },
  gentle: { label: 'Chime', hint: 'One chime and a notification' },
};

const SLOT_LABEL = { breakfast: 'Breakfast', snack: 'Snack', lunch: 'Lunch', snack2: 'Afternoon snack', dinner: 'Dinner', snack3: 'Evening snack' };
export const slotName = (s) => SLOT_LABEL[s] || 'Meal';

// What a meal alarm says. The app doesn't cook, so it never claims the food is ready: it says what
// time it is, asks how you feel about eating now, and its button opens the log for that meal.
const MEAL_ALARM = {
  breakfast: ['Time for breakfast', 'Ready for breakfast? Sit down, take your time, then log what you had.'],
  snack: ['Time for a snack', 'Fancy your snack? Have it sitting down, then log it.'],
  lunch: ['Time for lunch', 'How do you feel about lunch right now? Sit down, eat slowly, then log what you had.'],
  snack2: ['Time for a snack', 'Peckish? A snack now keeps the evening calm. Log it when you’re done.'],
  dinner: ['Time for dinner', 'How does dinner sound right now? Sit down, eat slowly, then log what you had.'],
  snack3: ['Time for a snack', 'Fancy your evening snack? Have it sitting down, then log it.'],
};
/** {label, body} of a meal's alarm; `note` is what you planned for it ("You packed a lunchbox for this one."). */
export function mealAlarmText(slot, note = '') {
  const [label, body] = MEAL_ALARM[slot] || ['Time to eat', 'How do you feel about eating now? Sit down, eat slowly, then log what you had.'];
  return { label, body: note ? `${note} ${body.replace(/^[^?]+\? /, '')}` : body };
}
/** Where a meal alarm's "Log it" goes: Today, with that meal's log open. */
export const mealLogRoute = (slot) => `#/today/log/${slot}`;

const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;
const ISO = /^\d{4}-\d{2}-\d{2}$/;

/** The date a one-time alarm set now for `time` rings: today if that's still ahead, else tomorrow. */
export function onceDate(time, now = new Date()) {
  const today = isoDate(now);
  return toMin(time) > now.getHours() * 60 + now.getMinutes() ? today : addDays(today, 1);
}

/** The next date a repeating alarm rings (ignoring a skip), or null. */
export function nextDate(alarm, now = new Date()) {
  if (!alarm.days.length) return alarm.date || null;
  const today = isoDate(now);
  const nowMin = now.getHours() * 60 + now.getMinutes();
  for (let i = 0; i < 8; i++) {
    const date = addDays(today, i);
    if (alarm.days.includes(weekdayOf(date)) && (i > 0 || toMin(alarm.time) > nowMin)) return date;
  }
  return null;
}

/**
 * Your wake-up alarms, cleaned up. Older saves had a single alarm ({on, time, days}): it becomes the first one.
 * `live`: switched on and still to ring (a one-time alarm that has rung is over).
 */
function wakeList(a, profile, now) {
  const w = a.wake || {};
  const usual = toHHMM(daySchedule(profile || {}).wake);
  const raw = Array.isArray(w.list) ? w.list : w.on || w.time ? [{ id: 'w1', time: w.time, days: w.days?.length ? w.days : ALL_DAYS, on: !!w.on }] : [];
  const today = isoDate(now);
  const nowMin = now.getHours() * 60 + now.getMinutes();
  return raw.filter((x) => x && typeof x === 'object').slice(0, MAX_WAKE_ALARMS).map((x, i) => {
    const time = HHMM.test(x.time) ? x.time : usual;
    const days = Array.isArray(x.days) ? [...new Set(x.days.map(Number).filter((d) => d >= 0 && d <= 6))].sort() : ALL_DAYS;
    const once = !days.length;
    const date = once && ISO.test(x.date) ? x.date : null;
    const skip = !once && ISO.test(x.skip) && x.skip >= today ? x.skip : null;
    const live = !!x.on && (!once || (!!date && (date > today || (date === today && toMin(time) > nowMin))));
    return { id: typeof x.id === 'string' && x.id ? x.id : `w${i + 1}`, time, days, on: !!x.on, once, date, skip, live };
  });
}

export function alarmsOf(state, now = new Date()) {
  const a = state.alarms || {};
  const list = wakeList(a, state.profile, now);
  const { on: _on, time: _time, days: _days, list: _list, ...wakeRest } = a.wake || {};
  return {
    wake: { ...DEFAULT_ALARMS.wake, ...wakeRest, list, on: list.some((x) => x.live) },
    wind: { ...DEFAULT_ALARMS.wind, ...(a.wind || {}) },
    bed: { ...DEFAULT_ALARMS.bed, ...(a.bed || {}) },
    meals: { ...DEFAULT_ALARMS.meals, ...(a.meals || {}) },
    quiet: { ...DEFAULT_ALARMS.quiet, ...(a.quiet || {}) },
    snooze: a.snooze || DEFAULT_ALARMS.snooze,
  };
}

/** Does this wake-up alarm ring on that date? */
export function ringsOn(alarm, date) {
  if (!alarm.on) return false;
  if (alarm.once) return alarm.date === date;
  return alarm.days.includes(weekdayOf(date)) && alarm.skip !== date;
}

/** The first wake-up alarm that rings on a date (minutes), or null if none does. */
export function wakeAlarmOn(state, date, now = new Date()) {
  const times = alarmsOf(state, now).wake.list.filter((x) => ringsOn(x, date)).map((x) => toMin(x.time));
  return times.length ? Math.min(...times) : null;
}

// ---------- One morning's wake-up, set while planning the day before ----------

/** Your wake-up alarms as they are saved: [{id, time, days, on, date?, skip?}]. */
export function wakeDraft(state, now = new Date()) {
  return alarmsOf(state, now).wake.list.map((w) => ({ id: w.id, time: w.time, days: [...w.days], on: w.on, ...(w.date ? { date: w.date } : {}), ...(w.skip ? { skip: w.skip } : {}) }));
}

/**
 * The wake-up of one date: {time, usual, changed}. `time` (minutes) is when you'll be woken, null for
 * no alarm. `usual` is what your repeating alarms would do that weekday, null if none rings then.
 * `changed`: that date differs from the usual (a one-time alarm, or the usual one skipped).
 */
export function wakePlanOn(state, date, now = new Date()) {
  const list = alarmsOf(state, now).wake.list;
  const regular = list.filter((w) => w.on && !w.once && w.days.includes(weekdayOf(date))).map((w) => toMin(w.time));
  const usual = regular.length ? Math.min(...regular) : null;
  const time = wakeAlarmOn(state, date, now);
  return { time, usual, changed: time !== usual };
}

/**
 * Your wake-up alarms with one date's wake-up set to `time` ('HH:MM'), to no alarm (null), or back
 * to what your repeating alarms do ('usual'). Only that date changes: a repeating alarm that would
 * ring then is skipped once, and a one-time alarm is added for the new time. One-time alarms that
 * planning added earlier and that have rung are cleared away, so the list doesn't fill up.
 * @returns the new list, or null when there is no room for another alarm
 */
export function wakeListFor(state, date, time, now = new Date()) {
  const live = Object.fromEntries(alarmsOf(state, now).wake.list.map((w) => [w.id, w.live]));
  const wd = weekdayOf(date);
  const list = wakeDraft(state, now).filter((w) => w.days.length || (w.date !== date && !(/^p\d+$/.test(w.id) && !live[w.id])));
  const rings = (w) => w.days.length > 0 && w.on && w.days.includes(wd);
  const same = HHMM.test(time || '') ? list.find((w) => rings(w) && w.time === time) : null;
  for (const w of list) {
    if (!rings(w)) continue;
    // Back to usual, or the time one of them already has: they ring. Otherwise they sit this date out.
    if (time === 'usual' || same) {
      if (w.skip === date) delete w.skip;
    } else w.skip = date;
  }
  if (HHMM.test(time || '') && !same) {
    if (list.length >= MAX_WAKE_ALARMS) return null;
    let n = 1;
    while (list.some((w) => w.id === `p${n}`)) n++;
    list.push({ id: `p${n}`, time, days: [], on: true, date });
  }
  return list;
}

const hm = (min) => {
  const t = toHHMM(min);
  return { hour: Number(t.slice(0, 2)), minute: Number(t.slice(3)) };
};

/** Wake, wind-down and bed times for this person: the next wake-up alarm if one is on, else your usual wake time. */
export function alarmTimes(state, now = new Date()) {
  const a = alarmsOf(state, now);
  const d = daySchedule(state.profile || {});
  const next = nextWake(state, now);
  return { wake: next ? next.time : d.wake, wind: d.bed - a.wind.before, bed: d.bed };
}

/** The next wake-up alarm to ring: {date, time (minutes), id} or null. */
export function nextWake(state, now = new Date()) {
  const today = isoDate(now);
  const nowMin = now.getHours() * 60 + now.getMinutes();
  const list = alarmsOf(state, now).wake.list;
  for (let i = 0; i < 15; i++) {
    const date = addDays(today, i);
    const hit = list.filter((x) => ringsOn(x, date) && (i > 0 || toMin(x.time) > nowMin)).sort((x, y) => toMin(x.time) - toMin(y.time))[0];
    if (hit) return { date, time: toMin(hit.time), id: hit.id };
  }
  return null;
}

/** All the meal slots in your plan (today's), in the order the plan uses — the same list Today shows. */
function planSlots(state) {
  const day = planDayFor(state, isoDate());
  if (day.length) return day.map((m) => m.slot);
  if (state.prefs?.meals) return Object.keys(slotSplit(state.prefs.meals, 0)); // your own meal structure
  const n = state.prefs?.mealsPerDay || 4; // no plan yet: the usual shape for that many meals
  return n >= 6 ? ['breakfast', 'snack', 'lunch', 'snack2', 'dinner', 'snack3'] : n >= 5 ? ['breakfast', 'snack', 'lunch', 'snack2', 'dinner'] : n >= 4 ? ['breakfast', 'lunch', 'snack', 'dinner'] : ['breakfast', 'lunch', 'dinner'];
}

/** The meal slots to remind about (main meals, plus snacks if chosen), from your meal plan. */
export function mealSlots(state, withSnacks) {
  return planSlots(state).filter((s) => withSnacks || !s.startsWith('snack'));
}

/** Meal times as Today shows them: spaced using every slot in the plan, snacks included. */
export function planMealTimes(state) {
  return mealTimes(state.profile || {}, planSlots(state));
}

// ---------- Quiet until you're up ----------
// Your sleep window in "Your day" is an average. What says when a particular day starts is that day's
// wake-up alarm, so nothing else may ring before it: not a meal chime, not a reminder. A day with no
// alarm is a lie-in, and stays quiet for a while after your usual wake time.

/**
 * The quiet stretch of a morning: {from, until, alarm} in minutes of that date, or null when nothing is held.
 * `alarm` is that day's first wake-up alarm (null on a day without one). `wakeOf` can stand in for the
 * alarms (used to work out the weekly pattern without one-time alarms and skips).
 */
export function quietOn(state, date, now = new Date(), wakeOf = null) {
  const a = alarmsOf(state, now);
  if (!a.quiet.on || !a.wake.list.length) return null; // not using the alarm clock: nothing changes
  const d = daySchedule(state.profile || {});
  const alarm = wakeOf ? wakeOf(date) : wakeAlarmOn(state, date, now);
  const free = Math.max(0, Math.min(480, Number(a.quiet.free) || 0));
  const until = alarm ?? Math.min(d.wake + free, 1439);
  // Asleep from midnight, or from bedtime if that's after midnight.
  const from = d.bed > 1440 ? d.bed - 1440 : 0;
  return until > from ? { from, until, alarm } : null;
}

/** Would something at `min` on that morning ring while you're still asleep? */
export const isHeld = (q, min) => !!q && min >= q.from && min < q.until;

/**
 * The meal chimes of one day, after the quiet rule: [{slot, base, time, note?, logged?}] — `time` is null
 * when the chime is dropped. Of the meals that fall before you're up, the last one (a main meal if there
 * is one) moves to shortly after you get up, keeping your usual gap between waking and eating; the others
 * are dropped.
 * Meal times follow the weekday ("lunch at 13:00 on Saturdays"). A real day also uses what you gave
 * that one date — a time of its own (`base`) and a `note` about how you'll eat (lunchbox, eating out …) —
 * and what you did on it: a meal you have already logged (eaten, something else, or skipped) has no
 * chime left to ring (`logged`). The weekly pattern (`wakeOf`) leaves all of those out.
 */
export function mealChimesOn(state, date, now = new Date(), wakeOf = null) {
  const a = alarmsOf(state, now);
  const d = daySchedule(state.profile || {});
  const times = mealTimesOn(state, date, planSlots(state), { oneOff: !wakeOf });
  const rows = mealSlots(state, a.meals.snacks).filter((s) => times[s] != null).map((slot) => {
    const note = wakeOf ? '' : mealNote(state, date, slot);
    return { slot, base: ((times[slot] % 1440) + 1440) % 1440, time: 0, ...(note ? { note } : {}) };
  });
  for (const r of rows) r.time = r.base;
  const q = quietOn(state, date, now, wakeOf);
  const held = rows.filter((r) => isHeld(q, r.base));
  if (held.length) {
    const keep = [...held].reverse().find((r) => !r.slot.startsWith('snack')) || held[held.length - 1];
    const gap = Math.max(15, Math.min(60, d.first - d.wake));
    const moved = q.until + gap;
    const nextUp = Math.min(...rows.filter((r) => !held.includes(r)).map((r) => r.base), Infinity);
    for (const r of held) r.time = r === keep && moved < 1440 && moved <= nextUp - 30 ? moved : null;
  }
  // Already logged that day: nothing left to ask, so no chime.
  const log = wakeOf ? null : state.mealLog?.[date];
  if (log) for (const r of rows) if (log[r.slot]) Object.assign(r, { time: null, logged: true });
  return rows;
}

/** Today's meals that are already logged, as the routes their alarms open (the phone silences those). */
export function loggedMealRoutes(state, now = new Date()) {
  return Object.keys(state.mealLog?.[isoDate(now)] || {}).map(mealLogRoute);
}

/** One morning, for the preview on the alarms page: {date, alarm, until, meals: [{slot, base, time}]}. */
export function morningOn(state, date, now = new Date()) {
  const a = alarmsOf(state, now);
  const q = quietOn(state, date, now);
  return { date, alarm: wakeAlarmOn(state, date, now), until: q ? q.until : null, meals: a.meals.on ? mealChimesOn(state, date, now) : [] };
}

/**
 * Everything the native scheduler needs. Each alarm repeats on its days at hour:minute.
 * Days are Monday = 0 … Sunday = 6. Two optional fields bind an alarm to dates:
 * `only: 'YYYY-MM-DD'` (rings on that date and never again) and `skip: [dates]` (not on those dates).
 */
export function alarmSpecs(state, now = new Date()) {
  const a = alarmsOf(state, now);
  const d = daySchedule(state.profile || {});
  const out = [];
  const bed = toHHMM(d.bed);
  const snd = (key) => nativeSound(a[key].sound || DEFAULT_SOUND[key]);
  for (const w of a.wake.list) {
    if (!w.live) continue;
    out.push({ id: `wake_${w.id}`, kind: 'wake', label: 'Good morning', body: '', ...hm(toMin(w.time)), days: w.once ? ALL_DAYS : w.days, ...(w.once ? { only: w.date } : w.skip ? { skip: [w.skip] } : {}), style: a.wake.style, route: '#/wake', ...snd('wake') });
  }
  // `action` is the alarm's main button: it stops the alarm and opens `route` (no action: the button just says Done).
  if (a.wind.on) out.push({ id: 'wind', kind: 'wind', label: 'Time to wind down', body: `Plan tomorrow in two minutes, then dim the lights and put screens away. Bed at ${bed}.`, action: 'Plan tomorrow', ...hm(d.bed - a.wind.before), days: ALL_DAYS, style: a.wind.style, route: '#/plan', ...snd('wind') });
  if (a.bed.on) out.push({ id: 'bed', kind: 'bed', label: 'Bedtime', body: 'Lights out. A good night’s sleep makes tomorrow’s choices easier — people who slept longer ate less the next day.', ...hm(d.bed), days: ALL_DAYS, style: a.bed.style, route: '#/today', ...snd('bed') });
  if (a.meals.on) {
    const meal = (id, slot, time, extra, note = '') => ({ id, kind: 'meal', ...mealAlarmText(slot, note), action: 'Log it', ...hm(time), ...extra, style: a.meals.style, route: mealLogRoute(slot), ...snd('meals') });
    // The weekly pattern: for each weekday, the chimes after that weekday's repeating wake-up alarm.
    const repeating = a.wake.list.filter((w) => w.on && !w.once);
    const weekly = (date) => {
      const t = repeating.filter((w) => w.days.includes(weekdayOf(date))).map((w) => toMin(w.time));
      return t.length ? Math.min(...t) : null;
    };
    const today = isoDate(now);
    const key = (rows) => rows.map((r) => `${r.slot}@${r.time}${r.note ? `#${r.note}` : ''}`).join();
    const groups = new Map(); // "slot@time" → weekdays
    const odd = []; // dates in the coming week where a one-time alarm, a skip or that day's own plan changes the chimes
    for (let i = 0; i < 8; i++) {
      const date = addDays(today, i);
      const usual = mealChimesOn(state, date, now, weekly);
      if (i < 7) for (const r of usual) if (r.time != null) groups.set(`${r.slot}@${r.time}`, [...(groups.get(`${r.slot}@${r.time}`) || []), weekdayOf(date)]);
      const real = mealChimesOn(state, date, now);
      if (key(real) !== key(usual)) odd.push([date, real]);
    }
    const skip = odd.length ? { skip: odd.map(([date]) => date) } : {};
    const times = planMealTimes(state);
    for (const [k, days] of groups) {
      const [slot, time] = k.split('@');
      const base = Number(time) === ((times[slot] % 1440) + 1440) % 1440;
      out.push(meal(base ? `meal_${slot}` : `meal_${slot}_${toHHMM(Number(time)).replace(':', '')}`, slot, Number(time), { days: days.sort(), ...skip }));
    }
    for (const [date, rows] of odd) for (const r of rows) if (r.time != null) out.push(meal(`meal_${r.slot}@${date}`, r.slot, r.time, { days: ALL_DAYS, only: date }, r.note));
  }
  return out;
}

/** "07:00", for display. */
export function fmtTime(min) {
  return toHHMM(min);
}
