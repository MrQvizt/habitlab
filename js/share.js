// Sharing your calendar: the activities you open to friends are published to a small Supabase
// database (project "habitlab"); friends open your link, make a supporter account and tap "I'll
// join". Only what, when and where is shared, plus the names of the people who join.
// Server side: functions (hl_publish / hl_calendar / hl_signups …) over locked tables.
//
// Supporters: someone with a supporter account can follow your link. You choose what your
// supporters see besides that (streak, habits, movement, health rings, weight change): a default
// that every new supporter starts with, then each person's own switches. Your phone publishes a
// short summary of exactly the parts someone may see — a supporter, or whoever joins next through
// the default — and nothing else (js/engine/support.js).
import { esc, icon } from './ui/dom.js';
import * as store from './store.js';
import { addDays } from './engine/util.js';
import { expand } from './engine/recur.js';
import { progressSummary, cleanAccess, cleanReaction, SECTION_IDS } from './engine/support.js';
import { SUPABASE_URL, PUBLISHABLE_KEY, SHARE_BASE } from './config.js';

export { SUPABASE_URL, PUBLISHABLE_KEY, SHARE_BASE };

let signups = []; // [{event, name, at}] for your calendar
let cheers = []; // [{id, name, message, at, reaction, reach}] newest first
// Reactions on their way to the service: cheer id → { r: what you tapped, base: what the service last had, done: when it was saved }.
// What you tapped is shown at once and must not be flicked back by a list that was fetched before the save.
const reacting = new Map();
let reactQueue = Promise.resolve(); // saved one after another, so the last tap wins
/** A cheer's id, if it is one (what the service sends is not trusted). */
const cheerId = (c) => (Number.isSafeInteger(c?.id) && c.id > 0 ? c.id : 0);
let supporters = []; // [{id, name, access, at}] people with a supporter account who follow you, each with what they see
let defaultAccess = []; // what a new supporter starts with
let lastFetch = 0;

export async function rpc(fn, args) {
  const res = await fetch(`${SUPABASE_URL}/rest/v1/rpc/${fn}`, {
    method: 'POST',
    headers: { apikey: PUBLISHABLE_KEY, 'Content-Type': 'application/json' },
    body: JSON.stringify(args),
  });
  const text = await res.text();
  let body = null;
  try {
    body = text ? JSON.parse(text) : null;
  } catch (e) {
    body = null;
  }
  if (!res.ok) throw new Error(body?.message || 'The calendar service didn’t answer. Try again in a moment.');
  return body;
}

const randomHex = (n) => [...crypto.getRandomValues(new Uint8Array(n))].map((b) => b.toString(16).padStart(2, '0')).join('');
const uuid = () => (crypto.randomUUID ? crypto.randomUUID() : `${randomHex(4)}-${randomHex(2)}-4${randomHex(2).slice(1)}-a${randomHex(2).slice(1)}-${randomHex(6)}`);

/**
 * Your link. It goes to /j/<id>, which chat apps can read to draw a preview ("Alex has asked for your
 * support") and which sends a person on to the invitation, #/join/<id> (api/invite.js). Links from
 * before, ending in #/join/<id>, keep working.
 */
export const shareLink = (state) => (state.share?.id ? `${SHARE_BASE}j/${state.share.id}` : '');
export const signupsFor = (eventId) => signups.filter((s) => s.event === eventId);
export const cheersList = () => cheers;
export const supportersList = () => supporters;
export const defaultAccessList = () => defaultAccess;
/** Supporters you haven't looked at yet. */
export const newSupporters = (state) => supporters.filter((s) => s.id > (state.share?.supSeen || 0));
/** Cheers you haven't seen yet (newer than the last one you dismissed). */
export const newCheers = (state) => cheers.filter((c) => c.id > (state.share?.seen || 0));

/**
 * Your inbox: cheers and people joining your activities, newest first.
 * Each: { kind: 'cheer' | 'join' | 'supporter', at, name, text, unread }; a cheer also has its id, your
 * reaction to it ('' for none) and whether a reaction can reach the person who sent it.
 */
export function inboxItems(state) {
  const titles = titlesFor(state);
  const seenAt = state.share?.inboxSeen ? Date.parse(state.share.inboxSeen) : null;
  const items = [
    ...cheers.map((c) => ({ kind: 'cheer', id: cheerId(c), at: c.at, name: c.name, text: c.message, reaction: cleanReaction(c.reaction), reach: c.reach === true && cheerId(c) > 0, unread: seenAt == null ? c.id > (state.share?.seen || 0) : Date.parse(c.at) > seenAt })),
    ...signups.map((x) => ({ kind: 'join', at: x.at, name: x.name, text: titles[x.event] || 'one of your activities', unread: seenAt != null && Date.parse(x.at) > seenAt })),
    ...supporters.map((x) => ({ kind: 'supporter', at: x.at, name: x.name, text: x.access.length ? 'Supports you' : 'Wants to support you — choose what they can see', unread: x.id > (state.share?.supSeen || 0), waiting: !x.access.length })),
  ];
  return items.sort((a, b) => String(b.at).localeCompare(String(a.at)));
}
export const unreadCount = (state) => inboxItems(state).filter((x) => x.unread).length;

/** Today: a small note when something new is in your inbox. */
export function cheerCardHtml(state) {
  const fresh = inboxItems(state).filter((x) => x.unread);
  if (!fresh.length) return '';
  const first = fresh[0];
  if (fresh.length === 1 && first.kind === 'supporter') {
    const waiting = first.waiting; // they see nothing yet: you haven't chosen a default
    return `<a class="card cheer-card inbox-note" href="#/supporters"><span class="cal-emoji" aria-hidden="true">🤝</span><span class="grow"><strong>${esc(first.name)} ${waiting ? 'wants to support you' : 'is supporting you now'}</strong><small class="muted">${waiting ? 'Choose what they can see' : 'They started with your default — tap to change it for them'}</small></span>${icon('chevron')}</a>`;
  }
  const line = fresh.length === 1 ? (first.kind === 'cheer' ? `${esc(first.name)} sent you a cheer` : `${esc(first.name)} is joining you`) : `${fresh.length} new messages from friends`;
  return `<a class="card cheer-card inbox-note" href="#/inbox"><span class="cal-emoji" aria-hidden="true">💌</span><span class="grow"><strong>${line}</strong><small class="muted">Open your inbox</small></span>${icon('chevron')}</a>`;
}

/** The events friends can see: open to friends, from yesterday on. */
export function publicEvents(state) {
  const from = addDays(store.today(), -1);
  // Repeating events are shared as their next 8 weeks of dates, each joinable on its own.
  return expand((state.events || []).filter((e) => e.public), from, addDays(from, 56)).slice(0, 200)
    .map((e) => ({ id: e.series ? `${e.series}_${e.date.replace(/-/g, '')}` : e.id, title: e.title, date: e.date, time: e.time, place: e.place, kind: e.kind, notes: e.notes, ...(e.dur ? { dur: e.dur } : {}) }));
}

/** Publish after a change (only once you've created a link). */
export async function sync(ctx) {
  const s = ctx.state.share;
  if (!s?.id) return;
  try {
    await rpc('hl_publish', { p_id: s.id, p_key: s.key, p_name: s.name || '', p_events: publicEvents(ctx.state) });
    watch(ctx.state); // keep notification titles up to date
  } catch (e) {
    ctx.toast('Couldn’t update your shared calendar — you may be offline. It updates next time.');
  }
}

/** Fetch who's joining (at most every 20 s). */
let loadedOnce = false;

/** "Walk with friends · Fri 27 Nov 07:30" for each shared event id (what notifications say). */
function titlesFor(state) {
  const out = {};
  for (const e of publicEvents(state)) out[e.id] = `${e.title} · ${new Date(e.date + 'T12:00').toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' })}${e.time ? ` ${e.time}` : ''}`;
  return out;
}

/** Tell the phone to watch for joins and cheers in the background (Android app), or stop. */
export async function watch(state) {
  const p = window.Capacitor?.isNativePlatform?.() ? window.Capacitor.Plugins?.HabitAlarm : null;
  if (!p?.setFriendsWatch) return;
  const on = !!state.share?.id && state.reminders?.friendsOn !== false;
  try {
    await p.setFriendsWatch({ on, id: state.share?.id || null, key: state.share?.key || null, titles: on ? titlesFor(state) : {} });
  } catch (e) {
    /* older app build */
  }
}

/** Fetch who's joining and cheers (at most every 20 s); say so when something new arrives. */
const openInbox = (ctx) => (location.hash.startsWith('#/inbox') ? {} : { action: { label: 'Open', run: () => ctx.go('#/inbox') } });

export async function refresh(ctx, force = false) {
  const s = ctx.state.share;
  if (!s?.id || (!force && Date.now() - lastFetch < 20000)) return;
  lastFetch = Date.now();
  const started = lastFetch;
  try {
    const [list, got, set] = await Promise.all([rpc('hl_signups', { p_id: s.id, p_key: s.key }), rpc('hl_cheers', { p_id: s.id, p_key: s.key }).catch(() => cheers), rpc('hl_supporter_settings', { p_id: s.id, p_key: s.key }).then(cleanSettings).catch(() => null)]);
    // A reaction tapped while this list was on its way (or not saved yet) stands; older ones are settled.
    for (const [id, x] of reacting) if (x.done && x.done < started) reacting.delete(id);
    const ch = Array.isArray(got) ? got.map((c) => (reacting.has(c?.id) ? { ...c, reaction: reacting.get(c.id).r || null } : c)) : got;
    const sup = set?.supporters || null;
    const changed = (Array.isArray(list) && JSON.stringify(list) !== JSON.stringify(signups)) || (Array.isArray(ch) && JSON.stringify(ch) !== JSON.stringify(cheers)) || (sup && JSON.stringify(sup) !== JSON.stringify(supporters)) || (set && JSON.stringify(set.default) !== JSON.stringify(defaultAccess));
    if (sup) {
      const had = new Set(supporters.map((x) => x.id));
      const fresh = sup.filter((x) => !had.has(x.id) && x.id > (ctx.state.share?.supSeen || 0));
      const waiting = fresh.some((x) => !x.access.length); // someone sees nothing yet: you have no default
      if (supportersLoaded && fresh.length && !location.hash.startsWith('#/supporters')) ctx.toast(fresh.length === 1 ? `🤝 ${fresh[0].name} ${waiting ? 'wants to support you' : 'is supporting you now'}` : `🤝 ${fresh.length} people ${waiting ? 'want to support you' : 'are supporting you now'}`, { action: { label: waiting ? 'Choose' : 'See', run: () => ctx.go('#/supporters') } });
      supporters = sup;
      defaultAccess = set.default;
      supportersLoaded = true;
    }
    if (loadedOnce && Array.isArray(list)) {
      const had = new Set(signups.map((x) => `${x.event}|${x.name}`));
      const titles = titlesFor(ctx.state);
      const fresh = list.filter((x) => !had.has(`${x.event}|${x.name}`));
      if (fresh.length) ctx.toast(fresh.length === 1 ? `🙌 ${fresh[0].name} is joining you — ${titles[fresh[0].event] || 'your activity'}` : `🙌 ${fresh.length} friends just joined your activities`, openInbox(ctx));
    }
    if (loadedOnce && Array.isArray(ch) && ch.length && (!cheers.length || ch[0].id > cheers[0].id)) ctx.toast(`💌 ${ch[0].name} sent you a cheer: “${ch[0].message}”`, openInbox(ctx));
    if (Array.isArray(list)) signups = list;
    if (Array.isArray(ch)) cheers = ch;
    loadedOnce = true;
    // Seen in the app: the phone won't notify about these again.
    const p = window.Capacitor?.isNativePlatform?.() ? window.Capacitor.Plugins?.HabitAlarm : null;
    p?.friendsSeen?.({ signups, cheer: cheers[0]?.id || 0, supporter: supporters.reduce((m, x) => Math.max(m, x.id), 0) }).catch(() => {});
    if (changed) ctx.rerender();
    publishProgress(ctx); // a new day, or a supporter's access changed on another phone
  } catch (e) {
    /* offline: keep what we have */
  }
}

// ---------- Supporters: who follows you, what each sees, and the summary your phone publishes ----------
let supportersLoaded = false; // the list has come from the service at least once since the app opened
const cleanSupporters = (list) => (Array.isArray(list) ? list.filter((x) => x && Number.isInteger(x.id) && typeof x.name === 'string').slice(0, 60).map((x) => ({ id: x.id, name: x.name.slice(0, 40), access: cleanAccess(x.access), at: typeof x.at === 'string' ? x.at : '' })) : null);
/** Your default and who supports you, as the service answers. */
const cleanSettings = (r) => (r && typeof r === 'object' && Array.isArray(r.supporters) ? { default: cleanAccess(r.default), supporters: cleanSupporters(r.supporters) } : null);

/** What you can offer a supporter right now (weight change only while "Weight check" is on). */
export const shareable = (state) => SECTION_IDS.filter((id) => id !== 'weight' || store.weighing(state));

/**
 * The summary for your supporters: only the parts someone may see — one of them, or (through your
 * default) whoever joins next, so a new supporter sees it the moment they join.
 */
export function summaryFor(state) {
  const wanted = shareable(state).filter((id) => defaultAccess.includes(id) || supporters.some((x) => x.access.includes(id)));
  if (!wanted.length || !state.profile) return {};
  const date = store.today();
  const plan = store.schedule(state, date);
  return progressSummary(state, wanted, {
    today: date,
    game: store.game(state),
    habits: store.visibleHabits(state),
    weighing: store.weighing(state),
    trendKg: store.trendWeight(state),
    cardioMin: plan.cardioMin,
    strengthPlanned: plan.schedule.reduce((n, d) => n + d.items.filter((i) => i.kind === 'strength').length, 0),
  });
}

const SENT_KEY = 'habitlab.progressSent'; // what was last published (per calendar), so it's only sent when it changes
const lastSent = () => {
  try {
    return localStorage.getItem(SENT_KEY) || '';
  } catch (e) {
    return '';
  }
};
let progressTimer = null;

/** Publish the summary if it differs from what your supporters have. */
export async function publishProgress(ctx) {
  clearTimeout(progressTimer);
  progressTimer = null;
  const s = ctx.state.share;
  if (!s?.id || !supportersLoaded) return;
  let summary;
  try {
    summary = summaryFor(ctx.state);
  } catch (e) {
    return; // nothing is sent rather than something half-made
  }
  const stamp = `${s.id}|${JSON.stringify(summary)}`;
  if (stamp === lastSent() || (!Object.keys(summary).length && !lastSent().startsWith(`${s.id}|`))) return; // nothing new; and nothing to take back
  try {
    await rpc('hl_publish_progress', { p_id: s.id, p_key: s.key, p_progress: summary });
    try {
      localStorage.setItem(SENT_KEY, stamp);
    } catch (e) {
      /* private mode: it is sent again next time, which is harmless */
    }
  } catch (e) {
    /* offline: sent with the next change */
  }
}

/** After every change: your supporters see it a few seconds later (only if someone may see something). */
export function queueProgress(ctx) {
  if (!ctx.state.share?.id || !(defaultAccess.length || supporters.some((x) => x.access.length))) return;
  clearTimeout(progressTimer);
  progressTimer = setTimeout(() => publishProgress(ctx), 5000);
}

/** What a new supporter starts with. The people already supporting you keep what they have. */
export async function setDefaultAccess(ctx, access) {
  const s = ctx.state.share;
  const next = cleanAccess(access);
  await rpc('hl_set_default_access', { p_id: s.id, p_key: s.key, p_access: next });
  defaultAccess = next;
  await publishProgress(ctx); // the default's parts are kept ready, so whoever joins next sees them at once
}

/** Choose what one supporter sees. */
export async function setSupporterAccess(ctx, id, access) {
  const s = ctx.state.share;
  const next = cleanAccess(access);
  await rpc('hl_set_supporter', { p_id: s.id, p_key: s.key, p_supporter: id, p_access: next });
  supporters = supporters.map((x) => (x.id === id ? { ...x, access: next } : x));
  await publishProgress(ctx);
}

export async function removeSupporter(ctx, id) {
  const s = ctx.state.share;
  await rpc('hl_remove_supporter', { p_id: s.id, p_key: s.key, p_supporter: id });
  supporters = supporters.filter((x) => x.id !== id);
  await publishProgress(ctx);
}

/** You've seen who supports you: nobody in the list counts as new any more. */
export function markSupportersSeen(ctx) {
  const top = supporters.reduce((m, x) => Math.max(m, x.id), 0);
  if (!ctx.state.share || top <= (ctx.state.share.supSeen || 0)) return;
  ctx.update((st) => {
    if (st.share) st.share = { ...st.share, supSeen: top };
    return st;
  }, { quiet: true, render: false });
}

export function shareCardHtml(state, pubCount) {
  const s = state.share;
  if (!s?.id) {
    return `<div class="card share-card"><h2 style="margin-top:0;font-size:var(--text-lg)">${icon("star")} Make changes together</h2>
      <p class="muted" style="font-size:var(--text-sm);margin-top:-4px">Share a link with the people you’d like on your side. With a free supporter account they see the activities you mark <strong>Open to friends</strong>, can tap “I’ll join” and send you a cheer. Only what, when and where is shared — unless you choose to show more.</p>
      <form data-form="shareCreate" class="row nowrap" style="gap:8px"><input type="text" name="name" maxlength="40" required placeholder="Your first name" aria-label="Your first name" style="flex:1;min-width:0"><button class="btn primary small">Create my link</button></form></div>`;
  }
  const link = shareLink(state);
  const total = signups.length;
  return `<div class="card share-card"><div class="row between nowrap"><h2 style="margin:0;font-size:var(--text-lg)">${icon("star")} Your shared calendar</h2>${total ? `<span class="tag green">${total} joining</span>` : ''}</div>
    <p class="muted" style="font-size:var(--text-sm);margin:6px 0 8px">${pubCount ? `${pubCount} upcoming ${pubCount === 1 ? 'activity is' : 'activities are'} open to friends.` : 'Nothing open to friends yet — tap an activity and switch on “Open to friends”.'}</p>
    <div class="share-link"><input type="text" readonly value="${esc(link)}" aria-label="Your calendar link"><button class="btn small" data-action="shareCopy">Copy</button>${navigator.share ? '<button class="btn small primary" data-action="shareNative">Share</button>' : ''}</div>
    ${cheers.length || signups.length ? `<a class="inbox-link" href="#/inbox">💌 Cheers and joins are in your <strong>inbox</strong>${unreadCount(state) ? ` <span class="tag green">${unreadCount(state)} new</span>` : ''} →</a>` : ''}
    <button class="btn ghost small" data-action="shareStop" style="margin-top:8px">Stop sharing</button></div>`;
}

/**
 * React to a cheer with one of REACTIONS ('' takes it back). It shows at once; if it can't be saved
 * it goes back to what it was. The supporter who sent the cheer sees it next to their message.
 */
export function react(ctx, id, reaction) {
  const s = ctx.state.share;
  const c = cheers.find((x) => x.id === id);
  if (!s?.id || !c) return Promise.resolve();
  const r = cleanReaction(reaction);
  const waiting = reacting.get(id);
  const mine = { r, base: waiting && !waiting.done ? waiting.base : c.reaction || null, done: 0 }; // base: what to go back to
  const show = (v) => {
    cheers = cheers.map((x) => (x.id === id ? { ...x, reaction: v || null } : x));
    if (location.hash.startsWith('#/inbox')) ctx.rerender();
  };
  reacting.set(id, mine);
  show(r);
  reactQueue = reactQueue.then(async () => {
    if (reacting.get(id) !== mine) return; // tapped again since: only the last one is sent
    try {
      await rpc('hl_react', { p_id: s.id, p_key: s.key, p_cheer: id, p_reaction: r || null });
      mine.done = Date.now();
    } catch (e) {
      if (reacting.get(id) === mine) {
        reacting.delete(id);
        show(mine.base);
        ctx.toast('Couldn’t save your reaction — check your connection and try again.');
      } else if (!reacting.get(id).done) reacting.get(id).base = mine.base; // a newer tap is waiting: it goes back to the same place
    }
  });
  return reactQueue;
}

/** Opening the inbox marks everything in it as read. */
export function markInboxRead(ctx) {
  if (!ctx.state.share || !unreadCount(ctx.state)) return;
  const top = cheers.reduce((m, c) => Math.max(m, c.id || 0), 0);
  const topSup = supporters.reduce((m, x) => Math.max(m, x.id), 0);
  ctx.update((st) => {
    if (st.share) st.share = { ...st.share, seen: Math.max(st.share.seen || 0, top), inboxSeen: new Date().toISOString(), ...(topSup ? { supSeen: Math.max(st.share.supSeen || 0, topSup) } : {}) };
    return st;
  }, { quiet: true, render: false });
}

/** The share card can sit in a sheet (Calendar → Share): redraw it there after a change. */
function refreshCard(state) {
  const el = document.querySelector('.sheet .share-card');
  if (!el) return;
  const pub = (state.events || []).filter((e) => e.public && (e.repeat || e.date >= store.today())).length;
  el.outerHTML = shareCardHtml(state, pub);
}

export const shareActions = {
  cheersSeen(el, ev, ctx) {
    const id = Number(el.dataset.id) || 0;
    ctx.update((st) => {
      if (st.share) st.share = { ...st.share, seen: Math.max(st.share.seen || 0, id) };
      return st;
    }, { quiet: true });
  },
  async shareCreate(form, ev, ctx, data) {
    const name = String(data.name || '').trim().slice(0, 40);
    if (!name) return;
    const share = { id: uuid(), key: randomHex(24), name };
    try {
      await rpc('hl_publish', { p_id: share.id, p_key: share.key, p_name: name, p_events: publicEvents(ctx.state) });
    } catch (e) {
      return ctx.toast('Couldn’t create your link — check your connection and try again.');
    }
    ctx.update((st) => {
      st.share = share;
      return st;
    }, { quiet: true });
    ctx.toast('Your link is ready — share it with friends.');
    refreshCard(ctx.state);
    watch(ctx.state);
  },
  async shareCopy(el, ev, ctx) {
    try {
      await navigator.clipboard.writeText(shareLink(ctx.state));
      ctx.toast('Link copied');
    } catch (e) {
      document.querySelector('.share-link input')?.select();
    }
  },
  async shareNative(el, ev, ctx) {
    try {
      await navigator.share({ title: 'Be in my corner', text: `I’m making some healthy changes — will you be in my corner? ${ctx.state.share?.name ? `— ${ctx.state.share.name}` : ''}`, url: shareLink(ctx.state) });
    } catch (e) {
      /* cancelled */
    }
  },
  async shareStop(el, ev, ctx) {
    if (!(await ctx.confirm(supporters.length ? 'Stop sharing? Your link stops working, the list of who’s joining is deleted, and your supporters stop seeing anything of yours.' : 'Stop sharing? Your link stops working and the list of who’s joining is deleted.', { ok: 'Stop sharing' }))) return;
    const s = ctx.state.share;
    try {
      await rpc('hl_unpublish', { p_id: s.id, p_key: s.key });
    } catch (e) {
      return ctx.toast('Couldn’t reach the calendar service — try again when you’re online.');
    }
    signups = [];
    cheers = [];
    supporters = [];
    defaultAccess = [];
    try {
      localStorage.removeItem(SENT_KEY);
    } catch (e) {
      /* private mode */
    }
    ctx.update((st) => {
      delete st.share;
      return st;
    }, { quiet: true });
    ctx.toast('Sharing stopped');
    refreshCard(ctx.state);
    watch(ctx.state);
  },
};
