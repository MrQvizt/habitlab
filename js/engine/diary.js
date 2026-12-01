// The evening reflection and your diary. Pure — the views draw it, the store saves it.
//
// Three questions close the day. Each takes a sentence, each is optional, and each is there for a reason
// (the sources are on the Learn card "Three questions in the evening"):
// - "What went well today?" — the "three good things" exercise: people who wrote down what went well each
//   evening were happier and less low for months afterwards.
// - "What did you do today that you're proud of?" — noticing what you managed builds the belief that you
//   can do it again (self-efficacy), which goes with sticking to a change.
// - "What are you looking forward to tomorrow?" — picturing a good near future lifts optimism and mood;
//   hope is having something ahead and a way to get there.
// These come from psychology trials, with modest effects. They are not a treatment for low mood.
//
// A habit you didn't tick is asked about too: did it happen, and if not, what got in the way — so that
// tomorrow's plan can answer it. Never as a reproach: one missed day doesn't undo a habit.

export const REFLECT_QUESTIONS = [
  { key: 'good', aim: 'Happiness', q: 'What went well today?', hint: 'One thing, however small — and what made it happen.', placeholder: 'e.g. A walk in the sun after lunch — I’d put my shoes by the door' },
  { key: 'proud', aim: 'Keeping going', q: 'What did you do today that you’re proud of?', hint: 'Showing up counts. So does starting again.', placeholder: 'e.g. I logged dinner even though it wasn’t the plan' },
  { key: 'hope', aim: 'Hope', q: 'What are you looking forward to tomorrow?', hint: 'Something to walk towards, big or small.', placeholder: 'e.g. Coffee with Sam, and trying the new soup' },
];
export const REFLECT_KEYS = REFLECT_QUESTIONS.map((x) => x.key);
export const ANSWER_MAX = 240;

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

/** One day's reflection, cleaned: {rate?, note?, good?, proud?, hope?, missed?} — or null when it holds nothing. */
export function cleanReflect(v, habitIds = null) {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return null;
  const out = {};
  const rate = Math.round(Number(v.rate)); // 1–5; anything higher is a 5, anything lower is "not rated"
  if (Number.isFinite(rate) && rate >= 1) out.rate = Math.min(5, rate);
  if (text(v.note, 80)) out.note = text(v.note, 80);
  for (const k of REFLECT_KEYS) if (text(v[k], ANSWER_MAX)) out[k] = text(v[k], ANSWER_MAX);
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
    const answers = REFLECT_QUESTIONS.filter((x) => r[x.key]).map((x) => ({ key: x.key, q: x.q, text: r[x.key] }));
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
