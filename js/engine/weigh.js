// How often you weigh in: every day, once a week on your check-in day, or on weekdays you choose.
// Daily weighing has the best evidence (Steinberg 2015), but a rhythm you keep beats one you don't.
// The app asks for a weigh-in only on your days, and reads the trend from whatever it gets
// (see trend.js: the smoothing follows the days between weigh-ins).
import { weekdayOf, addDays } from './util.js';

export const WEIGH_FREQS = ['daily', 'checkin', 'days'];
const ALL_DAYS = [0, 1, 2, 3, 4, 5, 6];
const DAY_NAMES = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

/** Your choice: 'daily', 'checkin' (the day of your weekly check-in) or 'days' (weekdays you picked). */
export function weighFreq(state) {
  const f = state.profile?.weighFreq;
  return WEIGH_FREQS.includes(f) ? f : 'daily';
}

/** The weekday of your weekly check-in (Monday = 0). */
export function checkinDay(state) {
  const d = Number(state.reminders?.checkinDay ?? 6);
  return Number.isInteger(d) && d >= 0 && d <= 6 ? d : 6;
}

/** The weekdays you weigh in on (Monday = 0), sorted. Days you choose, with none chosen, is every day. */
export function weighDays(state) {
  const f = weighFreq(state);
  if (f === 'checkin') return [checkinDay(state)];
  if (f === 'days') {
    const picked = [...new Set((Array.isArray(state.profile?.weighDays) ? state.profile.weighDays : []).map(Number).filter((d) => Number.isInteger(d) && d >= 0 && d <= 6))].sort();
    if (picked.length) return picked;
  }
  return ALL_DAYS;
}

export function weighsDaily(state) {
  return weighDays(state).length === 7;
}

/** Is this date one of your weigh-in days? */
export function weighsOn(state, date) {
  return weighDays(state).includes(weekdayOf(date));
}

/** Your next weigh-in day, from `date` on (that date included). */
export function nextWeighDate(state, date) {
  for (let i = 0; i < 7; i++) if (weighsOn(state, addDays(date, i))) return addDays(date, i);
  return date;
}

/** "every day", "on Sundays", "on Mondays and Thursdays": how often you weigh in, in words. */
export function weighDaysText(state) {
  const days = weighDays(state);
  if (days.length === 7) return 'every day';
  const names = days.map((d) => `${DAY_NAMES[d]}s`);
  return `on ${names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}` : names[0]}`;
}
