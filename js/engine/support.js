// Supporters: what you can show the people who support you, and how it travels.
// Your phone builds a short summary — only the parts at least one supporter may see — and publishes
// it; a supporter's app reads it back. Both ends treat what arrives as untrusted and clean it.
//
// The summary is about showing up (streak, habits, movement, health rings). Weight is a change since
// the start, never the weight itself, and is left out whenever "Weight check" is off. A habit you
// keep to yourself (its "Share with supporters" switch) is left out of the habits.
import { addDays, round, weekStart } from './util.js';
import { creditedMinutes } from './workouts.js';
import { habitById, habitLevels, levelIndex, streak as habitStreak } from './habits.js';
import { ORGANS, weekBody } from './body.js';

/** What a supporter can be shown: [id, name, what it is]. A new supporter starts with none. */
export const SECTIONS = [
  ['streak', 'Streak and level', 'Your day streak, your level and how long you’ve been going'],
  ['habits', 'Habits', 'The habits you share and the days you did them — each habit has its own switch'],
  ['move', 'Movement', 'This week’s active minutes and strength sessions'],
  ['rings', 'Health rings', 'This week’s rings for your heart, muscles, gut and more — how full each one is'],
  ['weight', 'Weight change', 'How much has changed since you started — never your actual weight'],
];
export const SECTION_IDS = SECTIONS.map(([id]) => id);
export const cleanAccess = (a) => SECTION_IDS.filter((id) => Array.isArray(a) && a.includes(id));

/**
 * What you can answer a cheer with: one small sign, not a reply. The service checks against the same
 * list (hl.reactions() in supabase/supporters.sql) and stores the id, never the picture.
 */
export const REACTIONS = [
  { id: 'up', emoji: '👍', label: 'Thumbs up' },
  { id: 'heart', emoji: '❤️', label: 'Heart' },
  { id: 'rocket', emoji: '🚀', label: 'Rocket' },
  { id: 'star', emoji: '⭐', label: 'Star' },
  { id: 'strong', emoji: '💪', label: 'Strong' },
  { id: 'thanks', emoji: '🙏', label: 'Thank you' },
];
export const reactionById = (id) => REACTIONS.find((r) => r.id === id) || null;
export const cleanReaction = (v) => (reactionById(v) ? v : '');

const ISO = /^\d{4}-\d{2}-\d{2}$/;
const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i;
const int = (v, lo, hi) => (Number.isFinite(Number(v)) ? Math.min(hi, Math.max(lo, Math.round(Number(v)))) : lo);
const text = (v, n) => (typeof v === 'string' ? v.trim().slice(0, n) : '');
const when = (v) => (typeof v === 'string' && v.length <= 40 && !Number.isNaN(Date.parse(v)) ? v : '');

/** The calendar id in a link someone pasted ("https://…/#/join/<id>"), or in the id on its own. */
export function linkId(pasted) {
  const m = String(pasted || '').match(UUID);
  return m ? m[0].toLowerCase() : '';
}

/**
 * The summary for your supporters.
 * @param wanted the parts at least one supporter may see
 * @param d { today, game: {streak, level, title}, habits: your visible active habits, weighing, trendKg, cardioMin, strengthPlanned }
 *   Habits marked share: false (kept to yourself) are left out.
 */
export function progressSummary(state, wanted, d) {
  const p = state?.profile;
  const out = {};
  if (!p || p.demo) return out; // sample data isn't yours to show
  const want = new Set(cleanAccess(wanted));
  const today = d.today;
  if (want.has('streak') && d.game) out.streak = { days: d.game.streak, level: d.game.level, title: d.game.title, since: p.startDate };
  if (want.has('habits') && d.habits?.length) {
    const log = state.habits?.log || {};
    const list = d.habits.filter((a) => a.share !== false).slice(0, 3).map((a) => {
      const h = habitById(a.id);
      if (!h) return null;
      const full = habitLevels(a.id).length - 1;
      // The last seven days, oldest first: 0 not done, 1 a smaller version, 2 the whole habit.
      const week = [6, 5, 4, 3, 2, 1, 0].map((i) => {
        const li = levelIndex(a.id, log[addDays(today, -i)]?.[a.id]);
        return li < 0 ? 0 : li >= full ? 2 : 1;
      });
      return { title: h.title, week, streak: habitStreak(log, a.id, today) };
    }).filter(Boolean);
    if (list.length) out.habits = { day: today, list };
  }
  if (want.has('move')) {
    const wk = weekStart(today);
    let minutes = 0;
    let strength = 0;
    let sessions = 0;
    for (let i = 0; i < 7; i++) {
      for (const x of state.workouts?.log?.[addDays(wk, i)] || []) {
        minutes += creditedMinutes(x);
        sessions++;
        if (x.kind === 'strength') strength++;
      }
    }
    out.move = { minutes: Math.round(minutes), goal: Math.round(d.cardioMin || 0), sessions, strength, strengthGoal: d.strengthPlanned || 0 };
  }
  if (want.has('rings')) {
    // How full each ring is this week, nothing else. Counted without your weight, so a ring can't hint
    // at kilos lost (your own kidneys ring gets a boost at 5% lost; this one doesn't).
    const w = weekBody(state, weekStart(today), { asOf: today, weighing: false });
    out.rings = { week: w.ws, list: w.organs.map((o) => ({ id: o.id, pct: Math.round(Math.min(1, o.pct) * 100) })) };
  }
  if (want.has('weight') && d.weighing && p.startWeightKg && d.trendKg) out.weight = { change: round(d.trendKg - p.startWeightKg, 0.1), units: p.units === 'imperial' ? 'imperial' : 'metric' };
  return out;
}

/** A summary as it arrives from the service: only known parts, every value the type and size expected. */
export function cleanProgress(raw) {
  const r = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
  const obj = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? v : null);
  const out = {};
  const s = obj(r.streak);
  if (s) out.streak = { days: int(s.days, 0, 5000), level: int(s.level, 1, 999), title: text(s.title, 30), since: ISO.test(s.since) ? s.since : '' };
  const h = obj(r.habits);
  if (h && Array.isArray(h.list)) {
    const list = h.list.filter((x) => obj(x) && text(x.title, 80)).slice(0, 3).map((x) => ({
      title: text(x.title, 80),
      week: [0, 1, 2, 3, 4, 5, 6].map((i) => int(Array.isArray(x.week) ? x.week[i] : 0, 0, 2)),
      streak: int(x.streak, 0, 5000),
    }));
    if (list.length) out.habits = { day: ISO.test(h.day) ? h.day : '', list };
  }
  const m = obj(r.move);
  if (m) out.move = { minutes: int(m.minutes, 0, 20000), goal: int(m.goal, 0, 2000), sessions: int(m.sessions, 0, 200), strength: int(m.strength, 0, 100), strengthGoal: int(m.strengthGoal, 0, 14) };
  const g = obj(r.rings);
  if (g && Array.isArray(g.list)) {
    const known = ORGANS.map((o) => o.id);
    const seen = new Set();
    const list = g.list.filter((x) => obj(x) && known.includes(x.id) && !seen.has(x.id) && seen.add(x.id)).map((x) => ({ id: x.id, pct: int(x.pct, 0, 100) }));
    if (list.length) out.rings = { week: ISO.test(g.week) ? g.week : '', list };
  }
  const w = obj(r.weight);
  if (w && Number.isFinite(Number(w.change))) out.weight = { change: Math.min(300, Math.max(-300, round(Number(w.change), 0.1))), units: w.units === 'imperial' ? 'imperial' : 'metric' };
  return out;
}

const KINDS = ['walk', 'workout', 'sport', 'outdoors', 'cooking', 'shopping', 'habit', 'work', 'appointment', 'social', 'family', 'errand', 'me', 'other'];

/** The people you support, as the service lists them, cleaned the same way. */
export function cleanPeople(raw) {
  return (Array.isArray(raw) ? raw : []).filter((p) => p && typeof p === 'object' && UUID.test(p.id || '')).slice(0, 30).map((p) => ({
    id: linkId(p.id),
    name: text(p.name, 40) || 'Your friend',
    me: text(p.me, 40),
    since: typeof p.since === 'string' && !Number.isNaN(Date.parse(p.since)) ? p.since : '',
    access: cleanAccess(p.access),
    progress: cleanProgress(p.progress),
    progressAt: typeof p.progress_at === 'string' && !Number.isNaN(Date.parse(p.progress_at)) ? p.progress_at : typeof p.progressAt === 'string' && !Number.isNaN(Date.parse(p.progressAt)) ? p.progressAt : '',
    // The last cheers you sent them, newest first, each with their reaction (if any).
    cheers: (Array.isArray(p.cheers) ? p.cheers : []).filter((c) => c && Number.isInteger(c.id) && c.id > 0 && text(c.message, 200) && when(c.at)).slice(0, 10).map((c) => {
      const reaction = cleanReaction(c.reaction);
      return { id: c.id, message: text(c.message, 200), at: c.at, reaction, reactedAt: reaction ? when(c.reacted_at) || when(c.reactedAt) : '' };
    }),
    events: (Array.isArray(p.events) ? p.events : []).filter((e) => e && typeof e.id === 'string' && /^[A-Za-z0-9_-]{1,60}$/.test(e.id) && ISO.test(e.date) && text(e.title, 60)).slice(0, 200).map((e) => ({
      id: e.id,
      title: text(e.title, 60),
      date: e.date,
      time: typeof e.time === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(e.time) ? e.time : '',
      place: text(e.place, 80),
      kind: KINDS.includes(e.kind) ? e.kind : 'other',
      notes: text(e.notes, 140),
      ...(Number.isInteger(e.dur) && e.dur >= 5 && e.dur <= 720 ? { dur: e.dur } : {}),
      going: int(e.going, 0, 1000),
      mine: e.mine === true,
    })),
  }));
}

/** One line about someone's week, for the list of people you support. */
export function headline(person) {
  const g = person.progress || {};
  const bits = [];
  if (g.streak?.days) bits.push(`${g.streak.days}-day streak`);
  if (g.move?.minutes) bits.push(`${g.move.minutes} active min this week`);
  if (!bits.length && g.habits?.list.length) {
    const done = g.habits.list.reduce((n, h) => n + h.week.filter(Boolean).length, 0);
    if (done) bits.push(`${done} habit ${done === 1 ? 'tick' : 'ticks'} this week`);
  }
  const open = person.events.length;
  if (open) bits.push(`${open} ${open === 1 ? 'activity' : 'activities'} to join`);
  return bits.join(' · ');
}
