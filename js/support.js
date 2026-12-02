// A supporter's account: the people you support. Who you follow is kept with your account, so it is
// the same on every phone. What each person has chosen to show you is read from the service
// (hl_following) and kept on this phone only so the screen isn't empty while it loads; logging out
// forgets it. Server side: supabase/supporters.sql.
import * as account from './account.js';
import { cleanPeople, linkId } from './engine/support.js';

const KEY = 'habitlab.following'; // the last list, for a quick start
const PENDING = 'habitlab.follow'; // a link you opened before you had an account
const PENDING_NAME = 'habitlab.followName'; // whose link it is, to say so while the account is being made
const REACT_SEEN = 'habitlab.reactSeen'; // when the newest reaction you've been told about was given
const EVERY = 30000;

const readJson = (k) => {
  try {
    return JSON.parse(localStorage.getItem(k) || 'null');
  } catch (e) {
    return null;
  }
};
const keepLocal = (k, v) => {
  try {
    if (v == null) localStorage.removeItem(k);
    else localStorage.setItem(k, typeof v === 'string' ? v : JSON.stringify(v));
  } catch (e) {
    /* private mode */
  }
};

let people = null; // null until loaded (or read from the last list)
let fresh = false; // it has come from the service since the app opened
let loadedAt = 0;
let loading = null;

/** The people you support, or null while nothing is known yet. */
export function list() {
  if (people == null && account.current()) {
    const kept = readJson(KEY);
    if (Array.isArray(kept)) people = cleanPeople(kept);
  }
  return people;
}
export const isFresh = () => fresh;
export const person = (id) => (list() || []).find((p) => p.id === id) || null;

function remember(next) {
  people = next;
  keepLocal(KEY, next);
}

/** Read the list again (at most every 30 s unless forced). Resolves true when something changed. */
export function load(force = false) {
  if (!account.current()) return Promise.resolve(false);
  if (loading) return loading;
  if (!force && fresh && Date.now() - loadedAt < EVERY) return Promise.resolve(false);
  loading = (async () => {
    const before = JSON.stringify(people);
    const next = cleanPeople(await account.rpc('hl_following'));
    loadedAt = Date.now();
    const changed = !fresh || JSON.stringify(next) !== before;
    fresh = true;
    remember(next);
    return changed;
  })().finally(() => {
    loading = null;
  });
  return loading;
}

/** Start supporting the person whose link this is. Resolves { id, name }. */
export async function follow(link, name) {
  const id = linkId(link);
  if (!id) throw new Error('That doesn’t look like a Habit Lab link — it should end with a long code.');
  const r = await account.rpc('hl_follow', { p_id: id, p_name: String(name || '').trim().slice(0, 40) });
  await load(true).catch(() => {});
  return { id, name: typeof r?.name === 'string' && r.name ? r.name.slice(0, 40) : 'Your friend' };
}

export async function unfollow(id) {
  await account.rpc('hl_unfollow', { p_id: id });
  remember((people || []).filter((p) => p.id !== id));
}

function patchEvent(id, eventId, change) {
  remember((people || []).map((p) => (p.id === id ? { ...p, events: p.events.map((e) => (e.id === eventId ? { ...e, ...change(e) } : e)) } : p)));
}

export async function join(id, eventId) {
  const r = await account.rpc('hl_join_me', { p_id: id, p_event: eventId });
  patchEvent(id, eventId, (e) => ({ mine: true, going: Number(r?.going) || e.going + 1 }));
}

export async function leave(id, eventId) {
  const r = await account.rpc('hl_leave', { p_id: id, p_event: eventId });
  patchEvent(id, eventId, (e) => ({ mine: false, going: Number.isFinite(Number(r?.going)) ? Number(r.going) : Math.max(0, e.going - 1) }));
}

/** A cheer lands in their inbox, under the name they know you by; it then shows among your cheers to them. */
export async function cheer(id, message) {
  await account.rpc('hl_cheer_me', { p_id: id, p_message: String(message || '').trim().slice(0, 200) });
  await load(true).catch(() => {});
}

/**
 * Reactions to your cheers that you haven't been told about yet: [{ person, cheer }], newest first.
 * Asking marks them as told. The first time on a phone nothing is new — what is already there is
 * simply shown next to your cheers.
 */
export function takeNewReactions() {
  if (!fresh) return [];
  const all = (people || []).flatMap((p) => p.cheers.filter((c) => c.reaction && c.reactedAt).map((c) => ({ person: p, cheer: c, t: Date.parse(c.reactedAt) })));
  const newest = all.reduce((m, x) => Math.max(m, x.t), 0);
  let told = null;
  try {
    told = localStorage.getItem(REACT_SEEN);
  } catch (e) {
    return [];
  }
  const since = told == null ? null : Number(told) || 0;
  if (since == null || newest > since) keepLocal(REACT_SEEN, String(Math.max(newest, since || 0)));
  if (since == null) return [];
  return all.filter((x) => x.t > since).sort((a, b) => b.t - a.t).map(({ person, cheer }) => ({ person, cheer }));
}

/** A link opened before there was an account: remembered here, and with the account when it is created. */
export function setPending(id, name = '') {
  keepLocal(PENDING, linkId(id) || null);
  keepLocal(PENDING_NAME, linkId(id) && name ? String(name).slice(0, 40) : null);
}
/** Whose link is waiting (known only on the phone where it was opened). */
export function pendingName() {
  try {
    return linkId(localStorage.getItem(PENDING)) ? (localStorage.getItem(PENDING_NAME) || '').slice(0, 40) : '';
  } catch (e) {
    return '';
  }
}
export function pending() {
  let local = '';
  try {
    local = linkId(localStorage.getItem(PENDING));
  } catch (e) {
    /* private mode */
  }
  return local || account.current()?.follow || '';
}
export function clearPending() {
  keepLocal(PENDING, null);
  keepLocal(PENDING_NAME, null);
  if (account.current()?.follow) account.setAbout({ follow: null }).catch(() => {});
}

/** Logged out: nothing about the people you support stays on this phone. */
export function forget() {
  people = null;
  fresh = false;
  loadedAt = 0;
  keepLocal(KEY, null);
  keepLocal(PENDING, null);
  keepLocal(PENDING_NAME, null);
  keepLocal(REACT_SEEN, null);
}
// The login ran out on its own (not a tap on "Log out"): the list goes too. A link waiting for an account stays.
account.onChange(() => {
  if (account.current() || (people == null && !fresh)) return;
  people = null;
  fresh = false;
  loadedAt = 0;
  keepLocal(KEY, null);
});
