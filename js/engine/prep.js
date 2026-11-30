// Plan tomorrow, the parts that belong to one day: the meal times for that day only, how you'll
// eat each meal (at home, meal-prepped, from a lunchbox, eating out), what you want to be mindful of
// when you eat out, and the small "get ready tonight" reminders that follow from those choices.
//
// Why: deciding when, where and how in advance (implementation intentions) made people markedly
// more likely to follow through (Gollwitzer & Sheeran 2006), and getting things ready the night
// before removes friction at the moment you'd otherwise have to decide — the packed bag by the door
// is the plan made visible. Pure functions: views and the alarm/reminder engines read from here.
import { addDays, isoDate, weekdayOf } from './util.js';
import { daySchedule, mealTimes, toMin } from './schedule.js';

const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;

/** How you'll eat a meal. `home` is the default and is not stored. */
export const HOW = {
  home: { emoji: '🏠', label: 'At home', hint: 'I’ll make it then' },
  prepped: { emoji: '🍱', label: 'Prepped', hint: 'Made ahead, ready to heat' },
  packed: { emoji: '🥡', label: 'Lunchbox', hint: 'Taking it with me' },
  out: { emoji: '🍽️', label: 'Eating out', hint: 'Restaurant, canteen, friends' },
};

const isSnack = (slot) => String(slot).startsWith('snack');

/** The choices offered for a meal: a snack is either at home or comes with you. */
export function howChoices(slot) {
  return isSnack(slot) ? ['home', 'packed'] : ['home', 'prepped', 'packed', 'out'];
}

/** Label of a choice for a meal ("Lunchbox" reads oddly for an afternoon snack). */
export function howLabel(how, slot) {
  if (how === 'packed' && isSnack(slot)) return 'Take along';
  return HOW[how]?.label || HOW.home.label;
}

/** Ideas offered under "What will you be mindful of?" — one tap fills the note. */
export const MINDFUL_IDEAS = [
  'Start with the veg or salad',
  'Stop when I’m comfortably full',
  'Choose a dish with protein and vegetables',
  'Water first, then decide on a drink',
  'Fork down between bites',
  'Ask for a box and take half home',
  'Choose grilled over fried',
  'Share a dessert, or skip it',
  'Pick my meal before I arrive',
  'Enjoy it, and log it honestly',
];

/** Your plan for one day, always the same shape: { how, mindful, prep }. (Meal times moved for a day live in state.mealTimes.) */
export function dayPlan(state, date) {
  const p = state?.dayPlans?.[date];
  return { how: { ...(p?.how || {}) }, mindful: { ...(p?.mindful || {}) }, prep: { ...(p?.prep || {}) } };
}

/** How a meal will be eaten on a date ('home' unless you said otherwise). */
export function howOf(state, date, slot) {
  const h = state?.dayPlans?.[date]?.how?.[slot];
  return HOW[h] && howChoices(slot).includes(h) ? h : 'home';
}

/**
 * The day you plan in the evening: tomorrow. After midnight, before you've slept, it is the day
 * that has just begun (someone planning at 00:30 means the morning a few hours away).
 */
export function planDate(profile = {}, now = new Date()) {
  const today = isoDate(now);
  const min = now.getHours() * 60 + now.getMinutes();
  const d = daySchedule(profile || {});
  const lateUntil = Math.max(4 * 60, d.bed > 1440 ? d.bed - 1440 + 60 : 0);
  return min < Math.min(d.wake, lateUntil) ? today : addDays(today, 1);
}

/**
 * Meal times (minutes) for the slots of one day: your usual times; a time you gave a slot on that
 * weekday ("lunch at 13:00 on Saturdays", prefs.mealTimesByDay); and a time you gave it for that one
 * date (state.mealTimes — set from a meal's sheet, the calendar, or when planning tomorrow).
 * `oneOff: false` leaves the one-date times out: the weekly pattern, as the repeating alarms need it.
 * A time before 04:00 belongs to the night for people who are up past midnight, like the rest of
 * the day schedule.
 */
export function mealTimesOn(state, date, slots, { oneOff = true } = {}) {
  const profile = state?.profile || {};
  const base = mealTimes(profile, slots);
  const weekly = state?.prefs?.mealTimesByDay?.[weekdayOf(date)];
  const once = oneOff ? state?.mealTimes?.[date] : null;
  if (!weekly && !once) return base;
  const late = daySchedule(profile).bed > 1440;
  const out = { ...base };
  for (const s of slots) {
    const hhmm = HHMM.test(once?.[s] || '') ? once[s] : HHMM.test(weekly?.[s] || '') ? weekly[s] : '';
    if (!hhmm) continue;
    const t = toMin(hhmm);
    out[s] = late && t < 240 ? t + 1440 : t;
  }
  return out;
}

/** Has this one date got a time of its own for the slot? */
export function timeChanged(state, date, slot) {
  return HHMM.test(state?.mealTimes?.[date]?.[slot] || '');
}

/**
 * One line about a meal for its alarm and reminders, from what you planned ('' for a meal at home).
 * "You packed a lunchbox for this one." / "You’re eating out. Your intention: stop when I’m full."
 */
export function mealNote(state, date, slot) {
  const how = howOf(state, date, slot);
  if (how === 'packed') return isSnack(slot) ? 'You packed this one — it’s in your bag.' : 'You packed a lunchbox for this one.';
  if (how === 'prepped') return 'It’s already made — just heat and eat.';
  if (how === 'out') {
    const note = String(state?.dayPlans?.[date]?.mindful?.[slot] || '').trim();
    return note ? `You’re eating out. Your intention: ${note.replace(/[.!\s]+$/, '')}.` : 'You’re eating out. Choose something you’ll enjoy, and eat it slowly.';
  }
  return '';
}

// ---------- Get ready tonight ----------

/** `take`: what the reminder turns into the next morning, for things that must leave the house with you. */
const task = (id, group, emoji, of, text, hint = '', take = '') => ({ id, group, emoji, of, text, hint, take });

function mealTasks(plan, meals) {
  const out = [];
  let bag = false;
  for (const m of meals) {
    const choice = plan.how[m.slot];
    const how = HOW[choice] && howChoices(m.slot).includes(choice) ? choice : 'home';
    const of = m.label || m.slot;
    if (how === 'prepped') {
      out.push(task(`meal:${m.slot}:ready`, 'meals', '🍱', of, m.leftover ? `${m.name}: leftovers boxed and in the fridge` : `${m.name} is made and in the fridge`,
        m.leftover ? 'One look in the fridge tonight saves a scramble tomorrow.' : `Not made yet? ${m.minutes ? `About ${m.minutes} min tonight` : 'Cooking it tonight'} and ${of.toLowerCase()} is already decided.`));
    } else if (how === 'packed') {
      out.push(task(`meal:${m.slot}:pack`, 'meals', '🥡', of, isSnack(m.slot) ? `Pack your snack: ${m.name}` : `Pack your lunchbox: ${m.name}`, isSnack(m.slot) ? 'In a tub or a bag, next to your keys.' : 'Lid on, in the fridge, cutlery with it.',
        isSnack(m.slot) ? `Your snack: ${m.name}` : `Your lunchbox: ${m.name}`));
      bag = true;
    } else if (how === 'out') {
      out.push(task(`meal:${m.slot}:menu`, 'meals', '🍽️', of, 'Look at the menu and choose before you’re hungry', 'Deciding ahead is easier than deciding at the table.'));
    }
  }
  if (bag) out.push(task('meal:bag', 'meals', '🎒', 'Take along', 'Put your bag next to the fridge', 'So the food goes in before you go out.'));
  return out;
}

/** Morning sessions are laid out by the bed; later ones where you'll see them when you get home. */
const isMorning = (time) => HHMM.test(time || '') && toMin(time) < 10 * 60;

function moveTasks(moves, equipment) {
  const out = [];
  const eq = new Set(equipment || []);
  for (const m of moves) {
    const id = (code) => `move:${m.key}:${code}`;
    const of = m.name;
    const seen = isMorning(m.time) ? 'Next to your bed, so they’re the first thing you see.' : 'Somewhere you’ll see them the moment you get home.';
    const gym = /\b(gym|studio|club|pool|centre|center|hall|court)\b/i.test(m.place || '');
    if (m.kind === 'strength') {
      if (gym || eq.has('gym')) out.push(task(id('bag'), 'move', '🎒', of, 'Pack your gym bag: kit, shoes, water', 'By the door, or already in the car.', 'Your gym bag'));
      else {
        out.push(task(id('clothes'), 'move', '👕', of, 'Lay out your workout clothes', seen));
        out.push(task(id('kit'), 'move', '🧘', of, eq.has('dumbbells') ? 'Put your dumbbells and a mat where you’ll train' : eq.has('bands') ? 'Put your bands and a mat where you’ll train' : 'Clear a space for your session', 'Two square metres is plenty.'));
      }
    } else if (m.kind === 'cardio') {
      if (m.mode === 'swim') out.push(task(id('bag'), 'move', '🩱', of, 'Pack your swim bag: swimsuit, towel, goggles', 'By the door, so it leaves with you.', 'Your swim bag'));
      else if (m.mode === 'cycle') out.push(task(id('kit'), 'move', '🚲', of, 'Check your bike: tyres, helmet, lights', 'Helmet by the door.'));
      else if (m.mode === 'seated' || m.mode === 'dance') out.push(task(id('kit'), 'move', '🎵', of, 'Line up your video or playlist', 'Ready to press play — no searching tomorrow.'));
      else if (m.mode === 'elliptical' || gym) out.push(task(id('bag'), 'move', '🎒', of, 'Pack your gym bag: kit, shoes, water', 'By the door, or already in the car.', 'Your gym bag'));
      else out.push(task(id('clothes'), 'move', '👟', of, 'Put your walking shoes by the door', 'Glance at the forecast: a jacket ready if it looks wet.'));
    } else if (m.kind === 'activity' || m.evKind === 'sport') {
      out.push(task(id('bag'), 'move', '🎒', of, `Pack your bag for ${m.name}`, 'Kit, shoes, water — then put it by the door.', `Your bag for ${m.name}`));
    } else if (m.evKind === 'outdoors') {
      out.push(task(id('bag'), 'move', '🥾', of, `Pack for ${m.name}: boots, water, a warm layer`, 'By the door, so it leaves with you.', `Your things for ${m.name}`));
    } else if (m.evKind === 'workout') {
      out.push(gym ? task(id('bag'), 'move', '🎒', of, 'Pack your gym bag: kit, shoes, water', 'By the door, or already in the car.', 'Your gym bag') : task(id('clothes'), 'move', '👕', of, 'Lay out your workout clothes', seen));
    } else if (m.evKind === 'walk') {
      out.push(task(id('clothes'), 'move', '👟', of, 'Put your walking shoes by the door', 'Glance at the forecast: a jacket ready if it looks wet.'));
    }
  }
  return out;
}

/**
 * The reminders to get ready, from what you planned.
 * @param plan  dayPlan(state, date)
 * @param meals [{slot, label, name, minutes, leftover}]
 * @param moves [{key, kind: 'strength'|'cardio'|'activity'|'event', mode?, evKind?, name, time?, place?}]
 * @returns [{id, group: 'meals'|'move', emoji, of, text, hint, take, done}]
 */
export function prepTasks(plan, { meals = [], moves = [], equipment = [] } = {}) {
  return [...mealTasks(plan, meals), ...moveTasks(moves, equipment)].map((t) => ({ ...t, done: !!plan.prep[t.id] }));
}

/** Evenings in a row you planned the next day. Tonight not planned yet doesn't break the run. */
export function planStreak(planned, today) {
  const map = planned && typeof planned === 'object' ? planned : {};
  let d = map[today] ? today : addDays(today, -1);
  let n = 0;
  while (map[d] && n < 2000) {
    n++;
    d = addDays(d, -1);
  }
  return n;
}
