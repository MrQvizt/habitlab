// How often you weigh in: daily, weekly or monthly.
// - Weekly is the day of your weekly check-in, so the scale and the look back at your week go together.
// - Monthly is the first of those days in each month.
// Daily weighing has the best evidence (Steinberg 2015), but a rhythm you keep beats one you don't.
// The app asks for a weigh-in only on your days, and reads the trend from whatever it gets
// (see trend.js: the smoothing follows the days between weigh-ins).
import { weekdayOf, addDays } from './util.js';

export const WEIGH_FREQS = ['daily', 'weekly', 'monthly'];
const DAY_NAMES = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

/** Your choice: 'daily', 'weekly' or 'monthly'. */
export function weighFreq(state) {
  const f = state.profile?.weighFreq;
  return WEIGH_FREQS.includes(f) ? f : 'daily';
}

/** The weekday of your weekly check-in (Monday = 0). */
export function checkinDay(state) {
  const d = Number(state.reminders?.checkinDay ?? 6);
  return Number.isInteger(d) && d >= 0 && d <= 6 ? d : 6;
}

export function weighsDaily(state) {
  return weighFreq(state) === 'daily';
}

/** Is this date one of your weigh-in days? */
export function weighsOn(state, date) {
  const f = weighFreq(state);
  if (f === 'daily') return true;
  if (weekdayOf(date) !== checkinDay(state)) return false;
  return f === 'weekly' || Number(date.slice(8, 10)) <= 7; // monthly: the first check-in day of the month
}

/** Your next weigh-in day, from `date` on (that date included). */
export function nextWeighDate(state, date) {
  for (let i = 0; i < 45; i++) if (weighsOn(state, addDays(date, i))) return addDays(date, i);
  return date;
}

/** "every day", "on Sundays", "on the first Sunday of each month": how often you weigh in, in words. */
export function weighText(state) {
  const f = weighFreq(state);
  const day = DAY_NAMES[checkinDay(state)];
  return f === 'daily' ? 'every day' : f === 'weekly' ? `on ${day}s` : `on the first ${day} of each month`;
}

/** What identifies your weigh-in days (for caches that depend on them). */
export function weighKey(state) {
  return `${weighFreq(state)}${checkinDay(state)}`;
}
