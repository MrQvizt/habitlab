// The evening reflection and your diary. Pure — the views draw it, the store saves it.
//
// Three questions close the day: one for happiness, one for keeping going, one for hope. Each takes a
// sentence and each is optional. The wording turns from day to day, so that it stays a question and
// doesn't become a form: next to the three the app started with are five adapted from exercises taught
// in Yale's course "The Science of Well-Being" (Laurie Santos) — gratitude, savouring, kindness and
// connection, using your strengths, and WOOP (wish, outcome, obstacle, plan). Adapted, not copied: the
// course's own exercises run for a week each, and the app has no connection with the course.
// What each rests on, and how modest the effects are, is on the Learn card "Three questions in the
// evening" and in RESEARCH.md §4.9. This is psychology, not a treatment for low mood.
//
// A habit you didn't tick is asked about too: did it happen, and if not, what got in the way — so that
// tomorrow's plan can answer it. Never as a reproach: one missed day doesn't undo a habit.
import { daysBetween } from './util.js';

// key: where the answer is saved. variants: the ways of asking; the first is the one used before the
// wording began to turn (and for answers saved without a note of which was asked).
export const REFLECT_QUESTIONS = [
  { key: 'good', aim: 'Happiness', variants: [
    { id: 'well', q: 'What went well today?', hint: 'One thing, however small — and what made it happen.', placeholder: 'e.g. A walk in the sun after lunch — I’d put my shoes by the door' },
    { id: 'grateful', q: 'What are you grateful for today?', hint: 'A person, a moment, or something you usually take for granted.', placeholder: 'e.g. My sister calling, and a warm kitchen' },
    { id: 'savor', q: 'Which moment today would you like to remember?', hint: 'Go back to it for a few seconds. What did you see, hear or taste?', placeholder: 'e.g. The first coffee on the balcony, before anyone was up' },
    { id: 'kind', q: 'Who made your day better, or whose day did you make better?', hint: 'A chat, a favour, a thank-you. Small counts.', placeholder: 'e.g. A chat with the neighbour; I carried a pram down the stairs' },
  ] },
  { key: 'proud', aim: 'Keeping going', variants: [
    { id: 'proud', q: 'What did you do today that you’re proud of?', hint: 'Showing up counts. So does starting again.', placeholder: 'e.g. I logged dinner even though it wasn’t the plan' },
    { id: 'strength', q: 'Which of your strengths did you use today?', hint: 'Patience, humour, curiosity, persistence … and where it helped.', placeholder: 'e.g. Persistence: I went for the walk although it rained' },
  ] },
  { key: 'hope', aim: 'Hope', variants: [
    { id: 'forward', q: 'What are you looking forward to tomorrow?', hint: 'Something to walk towards, big or small.', placeholder: 'e.g. Coffee with Sam, and trying the new soup' },
    { id: 'woop', q: 'What would make tomorrow a good day, and what could get in the way?', hint: 'Name the wish and the obstacle. The plan for it comes in the “What if” step.', placeholder: 'e.g. An evening without snacking; the hard part is the sofa after nine' },
  ] },
];
export const REFLECT_KEYS = REFLECT_QUESTIONS.map((x) => x.key);
export const ANSWER_MAX = 240;

/** One way of asking: {key, aim, id, q, hint, placeholder}. An unknown or missing id is the first wording. */
export function questionAsked(key, id) {
  const x = REFLECT_QUESTIONS.find((y) => y.key === key);
  if (!x) return null;
  return { key, aim: x.aim, ...(x.variants.find((v) => v.id === id) || x.variants[0]) };
}

/**
 * The three questions of one evening. The wording follows the date, so the same day always asks the
 * same thing: happiness turns every day through its four, keeping going alternates, hope changes
 * every second day — a different trio four evenings running.
 * `asked` ({key: id}): what that day was already asked and answered, which is then kept.
 */
export function questionsFor(date, asked = {}) {
  const n = daysBetween('2026-01-05', date);
  const at = (i, len) => ((Math.floor(i) % len) + len) % len;
  const turn = { good: n, proud: n, hope: n / 2 };
  return REFLECT_QUESTIONS.map((x) => questionAsked(x.key, asked?.[x.key] && x.variants.some((v) => v.id === asked[x.key]) ? asked[x.key] : x.variants[at(turn[x.key], x.variants.length)].id));
}

// Why a habit didn't happen today. 'skip': you said "not today" and left it at that.
export const MISS_REASONS = {
  forgot: 'I forgot',
  time: 'No time',
  tired: 'Too tired',
  mood: 'Didn’t feel like it',
  event: 'Something came up',
};
export const MISS_KEYS = ['skip', ...Object.keys(MISS_REASONS)];

/**
 * What to say back when a habit was missed: one kind, practical sentence for tomorrow.
 * @param reason one of MISS_KEYS
 * @param habit {title, tiny} from the habit library
 * @param timed the habit already has a time of day of its own (so a reminder can reach you)
 */
export function missTip(reason, habit = {}, timed = false) {
  const tiny = habit.tiny ? `“${habit.tiny}”` : 'the small version';
  switch (reason) {
    case 'forgot':
      return timed ? 'It happens. Tying it to something you already do every day makes it harder to forget — your plan (“After I …”) is the place for that.' : 'It happens. Give it a time of day and you’ll get a reminder then.';
    case 'time':
      return `Busy days are when the small version earns its keep: ${tiny} still counts tomorrow.`;
    case 'tired':
      return `On a low-energy day the small version is enough: ${tiny}.`;
    case 'mood':
      return `That’s normal — motivation comes and goes. ${tiny[0].toUpperCase()}${tiny.slice(1)} keeps the habit alive on days like this.`;
    case 'event':
      return 'Days like that happen. One missed day doesn’t undo a habit — pick it up tomorrow.';
    default:
      return 'No problem. One missed day doesn’t matter — just don’t miss twice.';
  }
}

const text = (v, max) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : '');
const ISO = /^\d{4}-\d{2}-\d{2}$/;
const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;

/**
 * One day's reflection, cleaned: {rate?, note?, good?, proud?, hope?, asked?, missed?} — or null when it
 * holds nothing. `asked` notes which wording each answer was given to ({good: 'savor'}).
 */
export function cleanReflect(v, habitIds = null) {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return null;
  const out = {};
  const rate = Math.round(Number(v.rate)); // 1–5; anything higher is a 5, anything lower is "not rated"
  if (Number.isFinite(rate) && rate >= 1) out.rate = Math.min(5, rate);
  if (text(v.note, 80)) out.note = text(v.note, 80);
  for (const k of REFLECT_KEYS) if (text(v[k], ANSWER_MAX)) out[k] = text(v[k], ANSWER_MAX);
  const asked = Object.fromEntries(REFLECT_QUESTIONS.filter((x) => out[x.key] && x.variants.some((q) => q.id === v.asked?.[x.key])).map((x) => [x.key, v.asked[x.key]]));
  if (Object.keys(asked).length) out.asked = asked;
  const missed = Object.fromEntries(Object.entries(v.missed && typeof v.missed === 'object' && !Array.isArray(v.missed) ? v.missed : {})
    .filter(([id, why]) => /^[a-z0-9_]{1,40}$/.test(id) && (!habitIds || habitIds.includes(id)) && MISS_KEYS.includes(why)).slice(0, 10));
  if (Object.keys(missed).length) out.missed = missed;
  return Object.keys(out).length ? out : null;
}

export const DIARY_MAX_CHARS = 2000;
export const DIARY_MAX_ENTRIES = 600;

/** Your diary entries, cleaned and in order (oldest first): [{id, date, time?, text}]. */
export function cleanDiary(list) {
  const seen = new Set();
  return (Array.isArray(list) ? list : [])
    .filter((e) => e && typeof e === 'object' && ISO.test(e.date) && text(e.text, DIARY_MAX_CHARS))
    .map((e, i) => {
      let id = typeof e.id === 'string' && /^[a-z0-9_]{1,24}$/i.test(e.id) ? e.id : `d${i}`;
      while (seen.has(id)) id += 'x';
      seen.add(id);
      return { id, date: e.date, ...(HHMM.test(e.time || '') ? { time: e.time } : {}), text: text(e.text, DIARY_MAX_CHARS) };
    })
    .sort((a, b) => (a.date === b.date ? (a.time || '').localeCompare(b.time || '') : a.date < b.date ? -1 : 1))
    .slice(-DIARY_MAX_ENTRIES);
}

/**
 * Your journey by day, newest first: what you wrote in the diary and what you answered in the evening.
 * A habit shows as missed only while it is still unticked on that day.
 * @returns [{date, rate, note, answers: [{key, q, text}], missed: [{id, reason}], entries: [{id, time, text}]}]
 */
export function diaryDays(state) {
  const days = new Map();
  const day = (date) => {
    if (!days.has(date)) days.set(date, { date, rate: 0, note: '', answers: [], missed: [], entries: [] });
    return days.get(date);
  };
  for (const [date, r] of Object.entries(state.reflect || {})) {
    if (!ISO.test(date) || !r) continue;
    const answers = REFLECT_QUESTIONS.filter((x) => r[x.key]).map((x) => ({ key: x.key, q: questionAsked(x.key, r.asked?.[x.key]).q, text: r[x.key] }));
    const done = state.habits?.log?.[date] || {};
    const missed = Object.entries(r.missed || {}).filter(([id]) => !done[id]).map(([id, reason]) => ({ id, reason }));
    if (!r.rate && !r.note && !answers.length && !missed.length) continue;
    Object.assign(day(date), { rate: r.rate || 0, note: r.note || '', answers, missed });
  }
  for (const e of state.diary || []) if (e && ISO.test(e.date) && e.text) day(e.date).entries.push({ id: e.id, time: e.time || '', text: e.text });
  return [...days.values()].sort((a, b) => (a.date < b.date ? 1 : -1));
}

/** One day as plain text, for sharing: the date, your answers and what you wrote. (Missed habits stay private.) */
export function dayText(d, dateLabel) {
  const parts = [dateLabel];
  for (const a of d.answers) parts.push(`${a.q}\n${a.text}`);
  if (d.note) parts.push(d.note);
  for (const e of d.entries) parts.push(e.text);
  return parts.join('\n\n');
}
