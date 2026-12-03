// App state: one JSON object in localStorage. Everything stays on this device.
import { isoDate, weekStart, daysBetween, hashString, weekdayOf, dateInWeek, planDayFor, setWeekStart } from './engine/util.js';
import { dailyTargets, estimateTdee } from './engine/calc.js';
import { latestTrend } from './engine/trend.js';
import { WEIGH_FREQS, weighsOn, weighsDaily } from './engine/weigh.js';
import { validHabitTime } from './engine/dayplan.js';
import { cleanReflect, cleanDiary } from './engine/diary.js';
import { planWeek } from './engine/meals.js';
import { initialProgress, weekSchedule, applyMoves } from './engine/workouts.js';
import { screen } from './engine/safety.js';
import { summary as gameSummaryRaw } from './engine/game.js';
import { DEFAULT_REMINDERS } from './engine/reminders.js';
import { daySchedule, toHHMM } from './engine/schedule.js';
import { MAX_WAKE_ALARMS } from './engine/alarms.js';
import { HABITS, HABIT_CATEGORIES } from './data/habits.js';
import { setOwnHabits } from './engine/habits.js';
import { setOwnFoods } from './data/fooddb.js';
import { RECIPES } from './data/recipes.js';
import { FOODS, DIETS, ALLERGENS } from './data/foods.js';
import { CARDIO, CHAINS } from './data/exercises.js';
import { ACTIVITY_LEVELS, PACES } from './engine/calc.js';

const KEY = 'habitlab.v1';
export const VERSION = 1;

export function emptyState() {
  return {
    version: VERSION,
    profile: null,
    prefs: { weekStart: 0, diet: 'omnivore', allergies: [], dislikes: [], variety: 'medium', budget: 'normal', maxMinutesWeekday: 30, maxMinutesWeekend: 45, favorites: [], blockedRecipes: [], seed: 0, leftovers: true },
    weights: [],
    waist: [],
    intake: {},
    mealLog: {},
    extras: {},
    daily: {},
    plans: {},
    workouts: { progress: {}, log: {} },
    habits: { active: [], log: {}, retired: [], own: [] },
    foods: { own: [], meals: [] },
    checkins: [],
    wraps: {},
    wakes: {},
    dayPlans: {}, // what you planned the evening before, per day: how you'll eat each meal, prep reminders (js/engine/prep.js)
    planned: {}, // evenings you planned the next day: { evening: day planned }
    reflect: {}, // how each day went and what you answered in the evening: { date: {rate, good, proud, hope, missed} }
    diary: [], // your diary, in your own words: [{id, date, time?, text}]
    alarms: {},
    affirm: { values: [], own: [], why: '', sets: null, custom: [], favs: [] },
    kcalAdjust: 0,
    tdeeOffset: 0,
    flags: {},
    game: { badges: {}, sound: true, haptics: true, lastLevel: 1 },
    reminders: { ...DEFAULT_REMINDERS },
  };
}

let memory = null; // fallback when storage is unavailable
export function load() {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) return migrate(JSON.parse(raw));
  } catch (e) {
    /* storage blocked or corrupt */
  }
  return memory ? structuredClone(memory) : emptyState();
}

export function save(state) {
  state.savedAt = Date.now();
  memory = structuredClone(state);
  mirrorToNative(state);
  try {
    localStorage.setItem(KEY, JSON.stringify(state));
    return true;
  } catch (e) {
    return false;
  }
}

// ---------- Native mirror (Android app) ----------
// In the Android app, every save is also copied to the app's native preferences. WebView storage
// survives app updates, but this second copy protects against it ever being cleared, and native
// preferences are included in Android's automatic backup (so data can follow you to a new phone).
const NATIVE_KEY = 'habitlab.state';
function nativePrefs() {
  const cap = typeof window !== 'undefined' ? window.Capacitor : null;
  return cap?.isNativePlatform?.() ? cap.Plugins?.Preferences || null : null;
}
let mirrorTimer = null;
function mirrorToNative(state) {
  const prefs = nativePrefs();
  if (!prefs) return;
  clearTimeout(mirrorTimer);
  const json = JSON.stringify(state);
  mirrorTimer = setTimeout(() => prefs.set({ key: NATIVE_KEY, value: json }).catch(() => {}), 400);
}

/**
 * If the native copy is newer than what the WebView has (or the WebView is empty), return it.
 * Resolves null otherwise, or when not running in the Android app.
 */
export async function nativeRestoreCandidate(current) {
  const prefs = nativePrefs();
  if (!prefs) return null;
  try {
    const { value } = await prefs.get({ key: NATIVE_KEY });
    if (!value) {
      if (current?.profile) mirrorToNative(current); // first run of a version with the mirror: seed it
      return null;
    }
    const stored = migrate(JSON.parse(value));
    if (!stored.profile) return null;
    if (!current?.profile || (stored.savedAt || 0) > (current.savedAt || 0)) return stored;
  } catch (e) {
    /* unreadable copy: ignore */
  }
  return null;
}

export function clearAll() {
  memory = null;
  try {
    localStorage.removeItem(KEY);
  } catch (e) {
    /* ignore */
  }
}

export function migrate(s) {
  const base = emptyState();
  const out = { ...base, ...s, prefs: { ...base.prefs, ...(s.prefs || {}) } };
  out.workouts = { ...base.workouts, ...(s.workouts || {}) };
  out.habits = { ...base.habits, ...(s.habits || {}) };
  out.game = { ...base.game, ...(s.game || {}) };
  out.reminders = { ...base.reminders, ...(s.reminders || {}) };
  return sanitize(out);
}

// ---------- Validation of stored / imported data ----------
// A backup file is untrusted input: coerce every field to the type and range the app expects,
// and drop anything unknown, so nothing odd can reach the page.
const ISO = /^\d{4}-\d{2}-\d{2}$/;
const num = (v, lo, hi, dflt = null) => (Number.isFinite(Number(v)) && v !== '' && v !== null ? Math.min(hi, Math.max(lo, Number(v))) : dflt);
const oneOf = (v, allowed, dflt) => (allowed.includes(v) ? v : dflt);
const subset = (arr, allowed) => (Array.isArray(arr) ? [...new Set(arr.filter((x) => allowed.includes(x)))] : []);
const isoOr = (v, dflt) => (typeof v === 'string' && ISO.test(v) ? v : dflt);
const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;
/** { lunch: '13:00', … } — meal slots moved to another time. */
const slotTimes = (v) => Object.fromEntries(Object.entries(v && typeof v === 'object' ? v : {}).filter(([k, t]) => /^(breakfast|lunch|dinner|snack\d?)$/.test(k) && typeof t === 'string' && HHMM.test(t)));
const dateMap = (obj, fn) => Object.fromEntries(Object.entries(obj && typeof obj === 'object' ? obj : {}).filter(([k]) => ISO.test(k)).map(([k, v]) => [k, fn(v)]).filter(([, v]) => v != null));

export function sanitize(s) {
  // Containers the rest of sanitise writes into must be objects, whatever a corrupt file holds.
  const base = emptyState();
  for (const k of ['habits', 'workouts', 'prefs', 'reminders']) if (!s[k] || typeof s[k] !== 'object' || Array.isArray(s[k])) s[k] = structuredClone(base[k]);
  const p = s.profile;
  // A profile that isn't an object (a damaged file) is no profile: the app starts onboarding, nothing crashes.
  if (p != null && (typeof p !== 'object' || Array.isArray(p))) s.profile = null;
  if (p && typeof p === 'object' && !Array.isArray(p)) {
    s.profile = {
      ...p,
      units: oneOf(p.units, ['metric', 'imperial'], 'metric'),
      sex: oneOf(p.sex, ['female', 'male'], 'female'),
      age: num(p.age, 12, 110, 40),
      heightCm: num(p.heightCm, 100, 250, 165),
      weightKg: num(p.weightKg, 30, 400, 100),
      startWeightKg: num(p.startWeightKg, 30, 400, num(p.weightKg, 30, 400, 100)),
      goalWeightKg: num(p.goalWeightKg, 30, 400, null),
      activity: oneOf(p.activity, Object.keys(ACTIVITY_LEVELS), 'sedentary'),
      pace: oneOf(p.pace, Object.keys(PACES), 'steady'),
      phase: oneOf(p.phase, ['lose', 'maintain'], 'lose'),
      startDate: isoOr(p.startDate, isoDate()),
      medical: subset(p.medical, ['pregnant', 'eating_disorder', 'diabetes_meds', 'heart', 'kidney', 'glp1']),
      edFlags: subset(p.edFlags, ['binge', 'compensate', 'worth']),
      limitations: subset(p.limitations, ['knee', 'back', 'shoulder', 'wrist']),
      experience: oneOf(p.experience, ['none', 'some', 'regular'], 'none'),
      equipment: subset(p.equipment, ['bands', 'dumbbells', 'gym']),
      daysAvailable: subset((p.daysAvailable || []).map(Number), [0, 1, 2, 3, 4, 5, 6]),
      sessionMinutes: num(p.sessionMinutes, 10, 90, 30),
      baselineCardioMin: num(p.baselineCardioMin, 0, 2000, 0),
      cardioPrefs: subset(p.cardioPrefs, Object.keys(CARDIO)).length ? subset(p.cardioPrefs, Object.keys(CARDIO)) : ['walk'],
      struggles: subset(p.struggles, ['evening', 'emotional', 'portions', 'drinks', 'time', 'sleep', 'motivation']),
      cardioBonus: num(p.cardioBonus, 0, 300, 0),
      activities: (Array.isArray(p.activities) ? p.activities : []).filter((a) => a && typeof a.name === 'string' && a.name.trim()).slice(0, 12).map((a, i) => ({
        id: typeof a.id === 'string' && /^[a-z0-9_-]{1,24}$/i.test(a.id) ? a.id : `act${i}`,
        name: a.name.trim().slice(0, 80),
        days: subset((a.days || []).map(Number), [0, 1, 2, 3, 4, 5, 6]),
        minutes: num(a.minutes, 5, 600, 30),
        intensity: oneOf(a.intensity, ['easy', 'moderate', 'vigorous'], 'moderate'),
        strength: !!a.strength,
      })),
      schedule: (() => {
        const sc = p.schedule && typeof p.schedule === 'object' ? p.schedule : {};
        const hm = (v) => typeof v === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(v);
        const out = Object.fromEntries(Object.entries(sc).filter(([k, v]) => ['wake', 'bed', 'firstMeal', 'lastMeal'].includes(k) && hm(v)));
        // Your own meal times and an intermittent-fasting window.
        const clock = Object.fromEntries(Object.entries(sc.mealClock && typeof sc.mealClock === 'object' ? sc.mealClock : {}).filter(([k, v]) => /^(breakfast|lunch|dinner|snack[23]?)$/.test(k) && hm(v)));
        if (Object.keys(clock).length) out.mealClock = clock;
        if (sc.fast && [12, 14, 16].includes(Number(sc.fast.hours))) out.fast = { hours: Number(sc.fast.hours), start: hm(sc.fast.start) ? sc.fast.start : '12:00' };
        return out;
      })(),
      // What you track, three switches in About you: habits, weight, calories.
      // `habitsOnly` is "Count calories" switched off (the name is from when one mode hid calories and weighing together).
      habitsOnly: !!p.habitsOnly,
      // "Weight check". Saves from before it had a switch of its own showed weighing exactly when they showed calories.
      weighing: typeof p.weighing === 'boolean' ? p.weighing : !p.habitsOnly,
      // How often you weigh in: daily, weekly (on your check-in day) or monthly (engine/weigh.js).
      // One build offered "check-in day" and "days I choose" instead: the first is weekly, the second
      // becomes daily when most days were chosen and weekly otherwise.
      weighFreq: p.weighFreq === 'checkin' ? 'weekly' : p.weighFreq === 'days' ? (Array.isArray(p.weighDays) && p.weighDays.length >= 4 ? 'daily' : 'weekly') : oneOf(p.weighFreq, WEIGH_FREQS, 'daily'),
      habitTracking: p.habitTracking !== false,
      demo: !!p.demo,
    };
  }
  if (s.profile) delete s.profile.weighDays; // (from the build with "days I choose")
  const recipeIds = RECIPES.map((r) => r.id);
  const pr = s.prefs;
  s.prefs = {
    ...pr,
    // App updates (Android): automatic unless switched off; the release whose "app update" card you put off.
    autoUpdate: pr.autoUpdate !== false,
    ...(Number.isSafeInteger(pr.apkLater) && pr.apkLater > 0 ? { apkLater: pr.apkLater } : { apkLater: undefined }),
    weekStart: num(pr.weekStart, 0, 6, 0),
    diet: oneOf(pr.diet, Object.keys(DIETS), 'omnivore'),
    allergies: subset(pr.allergies, Object.keys(ALLERGENS)),
    dislikes: subset(pr.dislikes, Object.keys(FOODS)),
    variety: oneOf(pr.variety, ['low', 'medium', 'high'], 'medium'),
    budget: oneOf(pr.budget, ['tight', 'normal', 'flexible'], 'normal'),
    mealsPerDay: num(pr.mealsPerDay, 3, 6, null),
    style: ['balanced', 'low_carb', 'lchf', 'high_protein', 'high_fibre', 'mediterranean'].includes(pr.style) ? pr.style : 'balanced',
    ...(pr.meals && typeof pr.meals === 'object' ? { meals: { breakfast: pr.meals.breakfast !== false, snacks: Math.round(num(pr.meals.snacks, 0, 3, 1)) } } : {}),
    mealTimesByDay: Object.fromEntries(Object.entries(pr.mealTimesByDay && typeof pr.mealTimesByDay === 'object' ? pr.mealTimesByDay : {}).filter(([k]) => /^[0-6]$/.test(k)).map(([k, v]) => [k, slotTimes(v)]).filter(([, v]) => Object.keys(v).length)),
    maxMinutesWeekday: num(pr.maxMinutesWeekday, 10, 120, 30),
    maxMinutesWeekend: num(pr.maxMinutesWeekend, 10, 120, 45),
    favorites: subset(pr.favorites, recipeIds),
    blockedRecipes: subset(pr.blockedRecipes, recipeIds),
    seed: num(pr.seed, 0, 1e6, 0),
  };
  s.checkins = (Array.isArray(s.checkins) ? s.checkins : []).filter((c) => c && typeof c === 'object' && ISO.test(c.date));
  s.weights = (Array.isArray(s.weights) ? s.weights : []).filter((w) => w && ISO.test(w.date) && num(w.kg, 30, 400) != null).map((w) => ({ date: w.date, kg: Number(w.kg) }));
  s.waist = (Array.isArray(s.waist) ? s.waist : []).filter((w) => w && ISO.test(w.date) && num(w.cm, 30, 300) != null).map((w) => ({ date: w.date, cm: Number(w.cm) }));
  s.intake = dateMap(s.intake, (v) => num(v, 0, 20000));
  delete s.steps; // steps aren't tracked: only movement you set out to do counts
  s.wraps = dateMap(s.wraps, (v) => (typeof v === 'string' && ISO.test(v) ? v : null));
  s.wakes = dateMap(s.wakes, (v) => (typeof v === 'string' && /^\d{2}:\d{2}$/.test(v) ? v : null));
  s.planned = dateMap(s.planned, (v) => (typeof v === 'string' && ISO.test(v) ? v : null));
  {
    // Evening plans, per day (kept for the last few weeks): how you'll eat each meal, what you'll be
    // mindful of when eating out, and the prep reminders you ticked.
    const SLOT = /^(breakfast|lunch|dinner|snack\d?)$/;
    const pick = (o, ok) => Object.fromEntries(Object.entries(o && typeof o === 'object' && !Array.isArray(o) ? o : {}).filter(([k, v]) => ok(k, v)).slice(0, 40));
    // (One build kept a day's moved meal times in here too; they belong with the other moved times.)
    for (const [d, v] of Object.entries(s.dayPlans && typeof s.dayPlans === 'object' ? s.dayPlans : {})) {
      if (ISO.test(d) && v?.times && typeof v.times === 'object') s.mealTimes = { ...(s.mealTimes && typeof s.mealTimes === 'object' ? s.mealTimes : {}), [d]: { ...v.times, ...(s.mealTimes?.[d] || {}) } };
    }
    const days = dateMap(s.dayPlans, (v) => (v && typeof v === 'object' && !Array.isArray(v) ? {
      how: pick(v.how, (k, h) => SLOT.test(k) && ['prepped', 'packed', 'out'].includes(h)),
      mindful: Object.fromEntries(Object.entries(pick(v.mindful, (k, t) => SLOT.test(k) && typeof t === 'string' && t.trim())).map(([k, t]) => [k, t.trim().slice(0, 120)])),
      prep: pick(v.prep, (k, on) => /^[A-Za-z0-9:_-]{1,80}$/.test(k) && on === true),
    } : null));
    s.dayPlans = Object.fromEntries(Object.entries(days).sort(([a], [b]) => (a < b ? -1 : 1)).slice(-21));
  }
  {
    const a = s.alarms && typeof s.alarms === 'object' ? s.alarms : {};
    const time = (v) => (typeof v === 'string' && /^\d{2}:\d{2}$/.test(v) ? v : null);
    const style = (v) => (v === 'ring' || v === 'gentle' ? v : undefined);
    // A melody id, the phone's alarm sound, or a sound picked on the phone ('uri:<content uri>|<title>').
    const sound = (v) => (typeof v === 'string' && (/^[a-z]{2,20}$/.test(v) || /^uri:content:\/\/[^\s]{1,300}(\|.{0,80})?$/.test(v)) ? { sound: v } : {});
    const dayList = (v) => [...new Set(v.map(Number).filter((d) => d >= 0 && d <= 6))].sort();
    const days = Array.isArray(a.wake?.days) ? dayList(a.wake.days) : undefined;
    // Wake-up alarms: a list, like a clock app. A save from before that (one alarm: on, time, days) becomes the first.
    const usual = time(s.profile?.schedule?.wake) || '07:00';
    const rawList = Array.isArray(a.wake?.list) ? a.wake.list : a.wake?.on || time(a.wake?.time) ? [{ id: 'w1', time: a.wake.time, days: days?.length ? days : [0, 1, 2, 3, 4, 5, 6], on: a.wake.on }] : [];
    const ids = new Set();
    const list = rawList.filter((x) => x && typeof x === 'object').slice(0, MAX_WAKE_ALARMS).map((x) => {
      let id = typeof x.id === 'string' && /^[a-z0-9]{1,10}$/.test(x.id) ? x.id : 'w1';
      for (let n = 2; ids.has(id); n++) id = `w${n}`;
      ids.add(id);
      const d = Array.isArray(x.days) ? dayList(x.days) : [0, 1, 2, 3, 4, 5, 6];
      return { id, time: time(x.time) || usual, days: d, on: !!x.on, ...(!d.length && ISO.test(x.date) ? { date: x.date } : {}), ...(d.length && ISO.test(x.skip) ? { skip: x.skip } : {}) };
    });
    const first = list[0];
    s.alarms = {
      // on / time / days mirror the first alarm, for app versions from before the list.
      wake: { on: list.length ? list.some((x) => x.on) : !!a.wake?.on, time: first ? first.time : time(a.wake?.time), ...(first ? { days: first.days } : days ? { days } : {}), list, ...(style(a.wake?.style) ? { style: a.wake.style } : {}), ...sound(a.wake?.sound) },
      wind: { on: !!a.wind?.on, before: num(a.wind?.before, 15, 120, 45), ...(style(a.wind?.style) ? { style: a.wind.style } : {}), ...sound(a.wind?.sound) },
      bed: { on: !!a.bed?.on, ...(style(a.bed?.style) ? { style: a.bed.style } : {}), ...sound(a.bed?.sound) },
      meals: { on: !!a.meals?.on, snacks: !!a.meals?.snacks, ...(style(a.meals?.style) ? { style: a.meals.style } : {}), ...sound(a.meals?.sound) },
      quiet: { on: a.quiet?.on !== false, free: num(a.quiet?.free, 0, 480, 120) },
      // Snooze now starts at 5 min; the old default (9) moves to 5 once, a chosen value stays.
      snooze: s.flags?.snooze5 ? num(a.snooze, 1, 30, 5) : a.snooze == null || Number(a.snooze) === 9 ? 5 : num(a.snooze, 1, 30, 5),
    };
    s.flags = { ...(s.flags && typeof s.flags === 'object' ? s.flags : {}), snooze5: true };
    const f = s.affirm && typeof s.affirm === 'object' ? s.affirm : {};
    const strs = (x, n, len) => (Array.isArray(x) ? x.filter((v) => typeof v === 'string' && v.trim()).map((v) => v.trim().slice(0, len)).slice(0, n) : []);
    s.affirm = { values: strs(f.values, 60, 40), own: strs(f.own, 200, 40), why: typeof f.why === 'string' ? f.why.trim().slice(0, 120) : '', sets: Array.isArray(f.sets) ? strs(f.sets, 10, 20) : null, custom: strs(f.custom, 20, 160), favs: strs(f.favs, 30, 200) };
  }
  // This morning's reasons (shown again when a craving hits) and cravings you rode out.
  const rs = s.reasons;
  if (rs && typeof rs === 'object' && ISO.test(rs.date)) s.reasons = { date: rs.date, values: (Array.isArray(rs.values) ? rs.values : []).filter((v) => typeof v === 'string' && v).map((v) => v.slice(0, 40)).slice(0, 20), other: typeof rs.other === 'string' ? rs.other.slice(0, 40) : '' };
  else delete s.reasons;
  s.cravings = dateMap(s.cravings, (v) => (Array.isArray(v) ? v.filter((c) => c && typeof c === 'object').slice(-30).map((c) => ({ at: typeof c.at === 'string' && /^\d{2}:\d{2}$/.test(c.at) ? c.at : '', tool: typeof c.tool === 'string' ? c.tool.slice(0, 20) : '', result: ['gone', 'weaker', 'still'].includes(c.result) ? c.result : 'weaker', ...(typeof c.cause === 'string' && /^[a-z]{2,12}$/.test(c.cause) ? { cause: c.cause } : {}) })) : null));
  // Your calendar events, and your shared-calendar link (id + secret key stay on this device).
  const KINDS = ['walk', 'workout', 'sport', 'outdoors', 'cooking', 'shopping', 'habit', 'work', 'appointment', 'social', 'family', 'errand', 'me', 'other'];
  s.events = (Array.isArray(s.events) ? s.events : []).filter((e) => e && typeof e.id === 'string' && /^[A-Za-z0-9_-]{1,40}$/.test(e.id) && ISO.test(e.date) && typeof e.title === 'string' && e.title.trim()).slice(-500).map((e) => ({
    id: e.id, ...(typeof e.planKey === 'string' && /^(strength|activity|cardio):[\w-]{1,60}$/.test(e.planKey) ? { planKey: e.planKey } : {}), title: e.title.trim().slice(0, 60), date: e.date, time: typeof e.time === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(e.time) ? e.time : '',
    place: typeof e.place === 'string' ? e.place.slice(0, 80) : '', kind: KINDS.includes(e.kind) ? e.kind : 'other', notes: typeof e.notes === 'string' ? e.notes.slice(0, 140) : '', public: e.public === true,
    ...(Number.isInteger(e.dur) && e.dur >= 5 && e.dur <= 720 ? { dur: e.dur } : {}),
    ...(e.repeat && typeof e.repeat === 'object' && ['daily', 'weekly', 'biweekly', 'monthly'].includes(e.repeat.freq) ? { repeat: { freq: e.repeat.freq, ...(Array.isArray(e.repeat.days) ? { days: [...new Set(e.repeat.days.filter((d) => Number.isInteger(d) && d >= 0 && d <= 6))].sort() } : {}), ...(ISO.test(e.repeat.until || '') ? { until: e.repeat.until } : {}) }, ...(Array.isArray(e.skip) ? { skip: e.skip.filter((d) => ISO.test(d)).slice(-200) } : {}) } : {}),
  }));
  const sh = s.share;
  if (sh && typeof sh === 'object' && /^[0-9a-f-]{36}$/i.test(sh.id || '') && /^[0-9a-f]{32,64}$/.test(sh.key || '')) s.share = { id: sh.id, key: sh.key, name: String(sh.name || '').slice(0, 40), ...(num(sh.seen, 1, 1e15, 0) ? { seen: num(sh.seen, 1, 1e15, 0) } : {}), ...(typeof sh.inboxSeen === 'string' && !Number.isNaN(Date.parse(sh.inboxSeen)) ? { inboxSeen: sh.inboxSeen } : {}), ...(num(sh.supSeen, 1, 1e15, 0) ? { supSeen: num(sh.supSeen, 1, 1e15, 0) } : {}) };
  else delete s.share;
  // A supporter's account on this phone: the name the people you support see. With no plan of your
  // own (no profile) the app opens on the people you support instead of on Today.
  const su = s.supporter;
  if (su && typeof su === 'object' && !Array.isArray(su)) s.supporter = { name: typeof su.name === 'string' ? su.name.trim().slice(0, 40) : '' };
  else delete s.supporter;
  // Plan tomorrow: how each day went, and the if-then plans made for the next one.
  s.reflect = dateMap(s.reflect, (v) => cleanReflect(v)); // also the three evening questions and habits you said you missed (js/engine/diary.js)
  s.diary = cleanDiary(s.diary); // your diary: [{id, date, time?, text}]
  const SITS = ['out', 'late', 'social', 'travel', 'stress', 'tired', 'none'];
  s.ritual = dateMap(s.ritual, (v) => {
    if (!v || typeof v !== 'object') return null;
    const plans = (Array.isArray(v.plans) ? v.plans : []).filter((p) => p && SITS.includes(p.sit) && typeof p.text === 'string' && p.text.trim()).slice(0, 7).map((p) => ({ sit: p.sit, text: p.text.trim().slice(0, 160) }));
    return { situations: (Array.isArray(v.situations) ? v.situations : []).filter((x) => SITS.includes(x)).slice(0, 7), plans, ...(Array.isArray(v.kept) ? { kept: v.kept.filter((i) => Number.isInteger(i) && i >= 0 && i < plans.length) } : {}) };
  });
  s.mealTimes = dateMap(s.mealTimes, (v) => { const t = slotTimes(v); return Object.keys(t).length ? t : null; });
  s.extras = dateMap(s.extras, (v) => (Array.isArray(v) ? v.map((x) => ({ label: String(x?.label ?? '').slice(0, 120), kcal: num(x?.kcal, 0, 10000, 0), ...(num(x?.p, 0, 500, 0) ? { p: num(x?.p, 0, 500, 0) } : {}), ...(num(x?.fib, 0, 200, 0) ? { fib: num(x?.fib, 0, 200, 0) } : {}), ...(typeof x?.at === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(x.at) ? { at: x.at } : {}) })) : null));
  s.flags = s.flags && typeof s.flags === 'object' ? Object.fromEntries(Object.entries(s.flags).filter(([, v]) => typeof v === 'boolean' || (typeof v === 'string' && ISO.test(v)))) : {};
  const g = s.game && typeof s.game === 'object' ? s.game : {};
  s.game = {
    badges: Object.fromEntries(Object.entries(g.badges || {}).filter(([k, v]) => /^[a-z0-9_]+$/.test(k) && ISO.test(v))),
    sound: g.sound !== false,
    haptics: g.haptics !== false,
    lastLevel: num(g.lastLevel, 1, 1000, 1),
    ...(num(g.sosBest, 0, 1e6, 0) ? { sosBest: num(g.sosBest, 0, 1e6, 0) } : {}), // best score in Catch your reasons
  };
  const rm = s.reminders && typeof s.reminders === 'object' ? s.reminders : {};
  const hhmm = (v, d) => (typeof v === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(v) ? v : d);
  s.reminders = Object.fromEntries(Object.entries(DEFAULT_REMINDERS).map(([k, d]) => [k, typeof d === 'boolean' ? (k in rm ? !!rm[k] : d) : typeof d === 'number' ? num(rm[k], 0, 6, d) : hhmm(rm[k], d)]));
  s.savedAt = num(s.savedAt, 0, 1e13, 0);
  s.kcalAdjust = num(s.kcalAdjust, -500, 500, 0);
  s.tdeeOffset = num(s.tdeeOffset, -1500, 1500, 0);
  s.calcWeightKg = num(s.calcWeightKg, 30, 400, null) ?? undefined;
  s.maintainKg = num(s.maintainKg, 30, 400, null) ?? undefined;
  // Habits you made yourself: what you'll do, the moment, and the smallest version.
  const txt = (v, n) => (typeof v === 'string' ? v.trim().slice(0, n) : '');
  s.habits.own = (Array.isArray(s.habits.own) ? s.habits.own : [])
    .filter((h) => h && typeof h.id === 'string' && /^own_[a-z0-9]{1,20}$/.test(h.id) && txt(h.title, 80))
    .slice(0, 30)
    .map((h) => ({ id: h.id, cat: HABIT_CATEGORIES[h.cat] ? h.cat : 'mind', title: txt(h.title, 80), tiny: txt(h.tiny, 80) || 'Do a two-minute version', cue: txt(h.cue, 160) }));
  setOwnHabits(s.habits.own);
  // Your own foods and saved meals.
  const nutr = (x, nameLen) => ({ name: txt(x?.name, nameLen), portion: txt(x?.portion, 30) || '1 portion', kcal: num(x?.kcal, 0, 5000, 0), p: num(x?.p, 0, 500, 0), c: num(x?.c, 0, 1000, 0), f: num(x?.f, 0, 500, 0), fib: num(x?.fib, 0, 200, 0) });
  const fd = s.foods && typeof s.foods === 'object' ? s.foods : {};
  const ownFood = (x) => ({ id: x.id, ...nutr(x, 60), ...(Number(x.g) > 0 ? { g: num(x.g, 1, 5000, 1) } : {}) });
  const pickedItem = (it) => {
    if (!it || typeof it !== 'object' || typeof it.id !== 'string' || it.id.length > 90) return null;
    const out = { id: it.id, n: num(it.n, 0, 5000, 1), u: it.u === 'g' ? 'g' : num(it.u, 0, 5, 0) };
    if (it.u === 'g' && num(it.b, 0, 5, 0)) out.b = num(it.b, 0, 5, 0); // the unit a typed weight is shown against (≈ 1.3 × 1 cup)
    if (it.food && typeof it.food === 'object') {
      const f = nutr(it.food, 110);
      if (!f.name) return null;
      out.food = { ...f, ...(typeof it.food.built === 'string' ? { built: txt(it.food.built, 20) } : {}) };
    }
    return out;
  };
  s.foods = {
    own: (Array.isArray(fd.own) ? fd.own : []).filter((x) => x && typeof x.id === 'string' && /^food_[a-z0-9]{1,24}$/.test(x.id) && txt(x.name, 60)).slice(0, 300).map(ownFood),
    meals: (Array.isArray(fd.meals) ? fd.meals : []).filter((m) => m && typeof m.id === 'string' && /^meal_[a-z0-9]{1,24}$/.test(m.id) && txt(m.name, 50) && Array.isArray(m.items))
      .slice(0, 100).map((m) => ({ id: m.id, name: txt(m.name, 50), items: m.items.slice(0, 30).map(pickedItem).filter(Boolean) })).filter((m) => m.items.length),
  };
  setOwnFoods(s.foods.own);
  const habitIds = HABITS.map((h) => h.id).concat(s.habits.own.map((h) => h.id));
  s.habits.active = (Array.isArray(s.habits.active) ? s.habits.active : [])
    .filter((a) => a && habitIds.includes(a.id))
    .slice(0, 3)
    .map((a) => ({ id: a.id, cue: String(a.cue ?? '').slice(0, 160), started: isoOr(a.started, isoDate()), automaticity: num(a.automaticity, 1, 5, null), ...(validHabitTime(a.time) ? { time: a.time } : {}), ...(a.share === false ? { share: false } : {}) })); // share: false = kept from supporters
  s.habits.retired = (Array.isArray(s.habits.retired) ? s.habits.retired : []).filter((r) => r && habitIds.includes(r.id)).map((r) => ({ id: r.id, date: isoOr(r.date, isoDate()) }));
  // Habit log values: true (full habit) or a 1-based small-win level.
  s.habits.log = dateMap(s.habits.log, (v) => (v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).filter(([k, x]) => habitIds.includes(k) && x).map(([k, x]) => [k, x === true ? true : Number.isInteger(x) && x >= 1 && x <= 3 ? x : true])) : null));
  s.mealLog = dateMap(s.mealLog, (v) => (v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).filter(([slot, e]) => /^(breakfast|lunch|dinner|snack\d?)$/.test(slot) && ['ate', 'skip', 'other'].includes(e?.status)).map(([slot, e]) => [slot, e.status === 'other' ? { status: 'other', kcal: num(e.kcal, 0, 10000, 0), ...(num(e.p, 0, 500, 0) ? { p: num(e.p, 0, 500, 0) } : {}), ...(num(e.fib, 0, 200, 0) ? { fib: num(e.fib, 0, 200, 0) } : {}), ...(typeof e.label === 'string' && e.label.trim() ? { label: e.label.trim().slice(0, 120) } : {}) } : { status: e.status }])) : null));
  const wl = s.workouts.log;
  s.workouts.log = dateMap(wl, (v) => (Array.isArray(v) ? v.filter((x) => x && ['strength', 'cardio', 'activity'].includes(x.kind)).map((x) => ({
    kind: x.kind,
    mode: x.kind === 'cardio' ? oneOf(x.mode, Object.keys(CARDIO), 'walk') : undefined,
    variant: x.kind === 'strength' ? oneOf(x.variant, ['A', 'B'], 'A') : undefined,
    warmup: x.kind === 'strength' && ['done', 'some', 'skipped'].includes(x.warmup) ? x.warmup : undefined,
    cooldown: x.kind === 'strength' && ['done', 'some', 'skipped'].includes(x.cooldown) ? x.cooldown : undefined,
    name: x.kind === 'activity' ? String(x.name ?? 'Activity').slice(0, 40) : undefined,
    actId: x.kind === 'activity' && typeof x.actId === 'string' ? x.actId.slice(0, 24) : undefined,
    evId: x.kind === 'activity' && typeof x.evId === 'string' && /^[A-Za-z0-9_-]{1,60}$/.test(x.evId) ? x.evId : undefined,
    intensity: x.kind === 'activity' ? oneOf(x.intensity, ['easy', 'moderate', 'vigorous'], 'moderate') : x.kind === 'cardio' && ['easy', 'moderate', 'vigorous'].includes(x.intensity) ? x.intensity : undefined,
    minutes: num(x.minutes, 0, 600, 0),
    sets: x.kind === 'strength' && num(x.sets, 0, 100, null) != null ? Math.round(num(x.sets, 0, 100, 0)) : undefined,
    ratings: x.ratings && typeof x.ratings === 'object' ? x.ratings : undefined,
  })) : null));
  // Your moves of planned sessions to other days, per week (kept for 8 weeks).
  const mv = s.workouts.moves && typeof s.workouts.moves === 'object' ? s.workouts.moves : {};
  s.workouts.moves = Object.fromEntries(Object.entries(mv).filter(([wk, list]) => ISO.test(wk) && Array.isArray(list)).sort().slice(-8).map(([wk, list]) => [wk, list.filter((m) => m && typeof m.key === 'string' && /^(strength|activity|cardio):[\w-]{1,60}$/.test(m.key) && Number.isInteger(m.from) && Number.isInteger(m.to) && m.from >= 0 && m.from < 7 && m.to >= 0 && m.to < 7).slice(0, 30).map((m) => ({ key: m.key, from: m.from, to: m.to }))]));
  const prog = s.workouts.progress && typeof s.workouts.progress === 'object' ? s.workouts.progress : {};
  s.workouts.progress = Object.fromEntries(Object.entries(prog).filter(([k, v]) => k in CHAINS && CHAINS[k].steps.some((st) => st.id === v?.stepId)).map(([k, v]) => [k, { ...v, sets: num(v.sets, 1, 5, 2), reps: num(v.reps, 1, 120, 10), rightStreak: num(v.rightStreak, 0, 10, 0), history: Array.isArray(v.history) ? v.history.filter((h) => h && typeof h === 'object').slice(-30) : [] }]));
  // Plans reference recipes by id; drop any plan containing an unknown recipe (it will be rebuilt).
  s.plans = Object.fromEntries(Object.entries(s.plans || {}).filter(([k, v]) => ISO.test(k) && Array.isArray(v?.days) && v.days.every((d) => Array.isArray(d) && d.every((m) => recipeIds.includes(m?.recipeId) && Number.isFinite(m.scale)))));
  s.prefs.weekStart = Math.round(s.prefs.weekStart);
  setWeekStart(s.prefs.weekStart);
  return s;
}

// ---------- Derived values ----------

export function today() {
  return isoDate();
}

export function trendWeight(state) {
  return latestTrend(state.weights) ?? state.profile?.weightKg;
}

export function safety(state) {
  if (!state.profile) return { flags: [], blocked: false };
  return screen({ ...state.profile, weightKg: trendWeight(state) });
}

// ---------- What you track: habits, weight, calories — three switches in About you ----------

/**
 * "Count calories" is off: calorie numbers are hidden and portions stay at maintenance level (rule 25).
 * A safety block switches it off whatever you chose. (The name is from when one mode, "habits only",
 * hid calories and weighing together.)
 */
export function habitsOnly(state) {
  return !!state.profile?.habitsOnly || safety(state).blocked;
}

/**
 * "Weight check" is on: weigh-ins, the weight chart, milestones and everything else that reads the scale.
 * A safety block (rule 25) switches it off whatever you chose.
 */
export function weighing(state) {
  const p = state.profile;
  if (!p) return true;
  if (safety(state).blocked) return false;
  return typeof p.weighing === 'boolean' ? p.weighing : !p.habitsOnly;
}

/** A weigh-in is asked for on this date: "Weight check" is on, and it is one of your weigh-in days. */
export function weighDue(state, date = today()) {
  return weighing(state) && weighsOn(state, date);
}

/** "Habit tracking" is on: your habits on Today, in the evening plan, the Habits ring and the habits quest. */
export function habitTracking(state) {
  return state.profile?.habitTracking !== false;
}

/**
 * A habit that is paused for now: any habit without habit tracking, logging calories without calorie
 * numbers, weighing daily without weighing — or when you chose to weigh in less often than every day.
 */
export function habitHidden(state, id) {
  return !habitTracking(state) || (id === 'log_meals' && habitsOnly(state)) || (id === 'weigh_daily' && (!weighing(state) || !weighsDaily(state)));
}
/** Active habits to show (the paused ones left out; none at all without habit tracking). */
export function visibleHabits(state) {
  if (!habitTracking(state)) return [];
  const noKcal = habitsOnly(state);
  const noWeigh = !weighing(state) || !weighsDaily(state);
  return noKcal || noWeigh ? state.habits.active.filter((a) => !((a.id === 'log_meals' && noKcal) || (a.id === 'weigh_daily' && noWeigh))) : state.habits.active;
}

/**
 * Weight used for the calorie formula. Rule 7: recompute for every 2 kg change in trend,
 * so targets don't jitter with daily noise.
 */
export function calcWeight(state) {
  const t = trendWeight(state);
  const c = state.calcWeightKg ?? state.profile.weightKg;
  return Math.abs(t - c) >= 2 ? t : c;
}

export function targets(state, date = today()) {
  const p = state.profile;
  const dietBreak = (state.dietBreakUntil && date <= state.dietBreakUntil) || habitsOnly(state);
  const reset = state.resetUntil && date <= state.resetUntil ? state.resetAdjust || 0 : 0;
  return dailyTargets(p, { weightKg: calcWeight(state), kcalAdjust: (state.kcalAdjust || 0) + reset, tdeeOffset: state.tdeeOffset || 0, dietBreak });
}

/**
 * Your usual wake-up time ("Your day"): the meal plan and the morning reminder follow it (a reminder you
 * set yourself is left alone). Wake-up alarms are separate — each has its own time and days.
 */
export function setWake(st, hhmm, { before = null } = {}) {
  if (!/^\d{2}:\d{2}$/.test(hhmm) || !st.profile) return st;
  const old = before ?? daySchedule(st.profile).wake;
  st.profile.schedule = { ...(st.profile.schedule || {}), wake: hhmm };
  const r = { ...DEFAULT_REMINDERS, ...(st.reminders || {}) };
  if (r.morning === DEFAULT_REMINDERS.morning || r.morning === toHHMM(old + 15)) st.reminders = { ...r, morning: toHHMM(daySchedule(st.profile).wake + 15) };
  return st;
}

export function weekKey(date = today()) {
  return weekStart(date);
}

/**
 * Which week of your plan a date is in (0 = the week you started). Counted in *your* weeks (the
 * week-start day you chose), so every day of a week gets the same plan on every screen.
 */
export function weeksSinceStart(state, date = today()) {
  const start = state.profile?.startDate || date;
  return Math.max(0, Math.floor(daysBetween(weekStart(start), weekStart(date)) / 7));
}

function planSignature(state, t) {
  const pr = state.prefs;
  return hashString(JSON.stringify([Math.round(t.kcal / 50), t.proteinG, pr.diet, pr.allergies, pr.dislikes, pr.variety, pr.budget, pr.maxMinutesWeekday, pr.maxMinutesWeekend, pr.mealsPerDay, pr.style, pr.meals, pr.seed, pr.favorites, pr.blockedRecipes, pr.noCookLunch, pr.leftovers]));
}

/** Get (or build) this week's meal plan. Rebuilds when targets or preferences change. */
export function ensurePlan(state, date = today()) {
  const wk = weekKey(date);
  const t = targets(state, date);
  const sig = planSignature(state, t);
  const existing = state.plans[wk];
  if (existing && existing.sig === sig) return { state, plan: existing };
  // Keep today's meals that were already eaten/logged or chosen by hand, so ticks and swaps survive.
  const overrides = {};
  const ti = weekdayOf(date);
  const prevToday = existing?.days[ti] || planDayFor(state, date);
  if (prevToday.length) {
    const log = state.mealLog?.[date] || {};
    const keep = {};
    for (const m of prevToday) if (log[m.slot] || m.chosen) keep[m.slot] = m.recipeId;
    if (Object.keys(keep).length) overrides[ti] = keep;
  }
  const days = planWeek(t, state.prefs, wk, { overrides });
  for (const m of days[ti] || []) if (overrides[ti]?.[m.slot]) m.chosen = prevToday.find((x) => x.slot === m.slot)?.chosen;
  // Keep days that are already in the past so history isn't rewritten — also from the plan of an
  // older week layout if the week start was changed.
  for (let d = 0; d < 7; d++) {
    const dd = dateInWeek(wk, d);
    if (dd >= date) continue;
    if (existing?.days[d]) days[d] = existing.days[d];
    else {
      const old = planDayFor(state, dd);
      if (old.length) days[d] = old;
    }
  }
  const plan = { sig, kcal: t.kcal, days, created: date };
  const plans = { ...state.plans, [wk]: plan };
  // Keep only the last 8 weeks of plans.
  const keys = Object.keys(plans).sort();
  while (keys.length > 8) delete plans[keys.shift()];
  return { state: { ...state, plans }, plan };
}

export function ensureProgress(state) {
  if (state.workouts.progress && Object.keys(state.workouts.progress).length) return state;
  return { ...state, workouts: { ...state.workouts, progress: initialProgress(state.profile) } };
}

export function schedule(state, date = today()) {
  const base = weekSchedule(state.profile, state.workouts.progress, weeksSinceStart(state, date));
  const moves = state.workouts.moves?.[weekStart(date)];
  return moves?.length ? { ...base, schedule: applyMoves(base.schedule, moves) } : base;
}

/** What's planned to move on a date (strength, cardio, your activities; rest days included). One place for every screen. */
export function dayItems(state, date = today()) {
  return schedule(state, date).schedule[weekdayOf(date)].items;
}

export function exportJson(state) {
  return JSON.stringify({ app: 'habit-lab', exported: new Date().toISOString(), state }, null, 2);
}

export const MAX_IMPORT_BYTES = 10 * 1024 * 1024; // a two-year backup is ~200 KB
export function importJson(text) {
  if (typeof text !== 'string' || !text.trim()) throw new Error('This file is empty.');
  if (text.length > MAX_IMPORT_BYTES) throw new Error('This file is too large to be a Habit Lab backup.');
  let obj;
  try {
    obj = JSON.parse(text);
  } catch (e) {
    throw new Error('This file isn’t a Habit Lab backup (it isn’t valid JSON).');
  }
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) throw new Error('This file doesn’t look like a Habit Lab export.');
  const s = obj.state || obj;
  if (!s || typeof s !== 'object' || !('profile' in s)) throw new Error('This file doesn’t look like a Habit Lab export.');
  return migrate(s);
}

/** Rewards summary (XP, level, streak, quests, badges) for a date. */
// The rewards summary walks every logged day, and many screens ask for it during one render.
// State objects are never mutated in place (updates clone, then replace), so it is cached per
// state object and date: computed once per change instead of once per caller.
const gameCache = new WeakMap();
export function game(state, date = today()) {
  if (!state.profile) return null;
  const hit = gameCache.get(state);
  if (hit && hit.date === date) return hit.value;
  const value = gameSummaryRaw(state, date, { habitsOnly: habitsOnly(state), weighing: weighing(state), habits: habitTracking(state), trendKg: trendWeight(state) });
  gameCache.set(state, { date, value });
  return value;
}

export { estimateTdee };
