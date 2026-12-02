// Supporting someone: the people you follow, what each has chosen to show you, their open
// activities to join, and a cheer to send. A supporter's account opens here instead of on Today;
// someone with a plan of their own reaches it from You.
import { esc, icon, fmtDate, fmtDelta, progressBar } from '../ui/dom.js';
import * as account from '../account.js';
import * as support from '../support.js';
import { headline, linkId, reactionById } from '../engine/support.js';
import { addDays, weekdayOf, DAY_SHORT } from '../engine/util.js';
import { organById } from '../engine/body.js';
import { EVENT_KINDS } from './calendar.js';
import { icsFor } from './join.js';
import { ring } from './wrap.js';
import * as update from '../update.js';

let error = ''; // the list couldn't be refreshed
let busy = false;
let tried = ''; // a waiting link is followed once per visit
const cheered = new Set(); // people you sent a cheer this visit
let draft = null; // { id, text, focus }: a message picked in "How to support", waiting in that person's cheer box

/** Put a message in the cheer box of someone you support (from the guide's "Send to …"); it is sent when you tap Send. */
export function setCheerDraft(id, text) {
  draft = { id, text: String(text || '').slice(0, 200), focus: true };
  cheered.delete(id);
}

/** The way in to the guide: the first thing on a supporter's page. `p`: the person it is opened for, if one. */
function guideButton(p) {
  return `<a class="guide-cta" href="#/how-to-support${p ? `/${p.id}` : ''}"><span class="guide-cta-ico" aria-hidden="true">💬</span><span class="grow"><strong>How to support</strong><small>What to say, what to leave unsaid, and how to help ${p ? esc(p.name) : 'someone'} keep going</small></span>${icon('chevron')}</a>`;
}

const ago = (iso) => {
  const ms = Date.parse(iso);
  if (!ms) return '';
  const s = Math.max(0, Math.round((Date.now() - ms) / 1000));
  if (s < 90) return 'just now';
  if (s < 3600) return `${Math.round(s / 60)} min ago`;
  if (s < 86400) return `${Math.round(s / 3600)} h ago`;
  if (s < 86400 * 7) return `${Math.round(s / 86400)} ${Math.round(s / 86400) === 1 ? 'day' : 'days'} ago`;
  return new Date(ms).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
};
const initial = (name) => esc((String(name || '?').trim()[0] || '?').toUpperCase());
/** The name the people you support see. */
const myName = (state, p = null) => p?.me || state.supporter?.name || account.current()?.name || state.share?.name || '';

/** Without a plan of your own there is no app navigation: a slim bar with your account instead. */
function topBar(state) {
  if (state.profile) return '';
  return `<div class="topbar no-print sup-top"><a class="brand" href="#/support" aria-label="Habit Lab, the people you support"><span class="logo">HL</span><span>Habit Lab</span></a><a class="icon-btn" href="#/account" aria-label="Your account">${icon('user')}</a></div>`;
}

function intro(state) {
  return `${topBar(state)}<div class="sup-page"><header class="page-head"><div><div class="eyebrow">Support someone</div><h1>Be in their corner</h1></div></header>
    <div class="card"><p style="margin-top:0">Changing habits is easier with someone on your side. With a supporter account you can:</p>
      <ul class="join-promises" style="margin:0 0 14px">
        <li>${icon('check')} See how it’s going — the parts they choose to show you</li>
        <li>${icon('check')} Join their walks and activities</li>
        <li>${icon('check')} Send a cheer when it counts</li>
      </ul>
      <div class="row" style="gap:8px;flex-wrap:wrap"><a class="btn primary" href="#/account/supporter">Create a supporter account</a><a class="btn ghost" href="#/account/supporter/login">Log in</a></div></div>
    ${guideButton()}
    ${state.profile ? '' : '<p class="muted" style="font-size:var(--text-sm)">Here for a plan of your own instead? <a href="#/start">Start one</a></p>'}</div>`;
}

function addCard(state, { first = false } = {}) {
  const needName = !myName(state);
  const form = `<form data-form="supportAdd">
      ${needName ? `<label class="field"><span>Your first name <span class="hint">What they’ll see when you join or cheer</span></span><input type="text" name="name" maxlength="40" required autocomplete="given-name"></label>` : ''}
      <label class="field"><span>Their Habit Lab link</span><input type="text" name="link" required autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="Paste the link here" value="${esc(support.pending() ? `#/join/${support.pending()}` : '')}"></label>
      <button class="btn primary block" ${busy ? 'disabled' : ''}>${busy ? 'One moment…' : 'Add'}</button>
    </form>`;
  const how = 'Ask them for their link: in their Habit Lab app it’s under <strong>You → Supporters</strong>.';
  if (first) return `<div class="card sup-add"><h2 style="margin-top:0">Who are you supporting?</h2><p class="muted" style="margin-top:-4px">${how}</p>${form}</div>`;
  return `<details class="card sup-add"><summary><strong>Support someone else</strong></summary><p class="muted" style="margin:10px 0">${how}</p>${form}</details>`;
}

// ---------- one person ----------

function streakBlock(g) {
  const s = g.streak;
  if (!s) return '';
  const days = s.since ? Math.max(1, Math.round((Date.now() - new Date(`${s.since}T12:00`).getTime()) / 864e5) + 1) : 0;
  return `<div class="sup-stats">
      <div><b>${s.days}</b><span>Day streak</span></div>
      <div><b>${s.level}</b><span>${s.title ? `Level · ${esc(s.title)}` : 'Level'}</span></div>
      ${days ? `<div><b>${days}</b><span>Days in</span></div>` : ''}
    </div>`;
}

function habitsBlock(g) {
  const h = g.habits;
  if (!h) return '';
  const letters = [0, 1, 2, 3, 4, 5, 6].map((i) => (h.day ? DAY_SHORT[weekdayOf(addDays(h.day, i - 6))][0] : ''));
  const row = (x) => {
    const done = x.week.filter(Boolean).length;
    return `<li><div class="row between nowrap" style="gap:8px"><strong>${esc(x.title)}</strong>${x.streak > 1 ? `<span class="tag green">${icon('flame')}${x.streak}-day streak</span>` : ''}</div>
      <div class="sup-week" role="img" aria-label="Done on ${done} of the last 7 days">${x.week.map((v, i) => `<span class="${v === 2 ? 'full' : v === 1 ? 'small' : ''}"><i></i><em>${letters[i]}</em></span>`).join('')}</div></li>`;
  };
  return `<h3 class="sup-h">Habits <span class="muted">the last 7 days</span></h3><ul class="sup-habits">${h.list.map(row).join('')}</ul>`;
}

function moveBlock(g) {
  const m = g.move;
  if (!m) return '';
  return `<h3 class="sup-h">Movement <span class="muted">this week</span></h3>
    ${m.goal ? `<div class="macro"><span>Active</span>${progressBar(m.minutes, m.goal, { label: 'Active minutes this week' })}<span>${m.minutes}/${m.goal} min</span></div>` : `<p style="margin:4px 0"><strong>${m.minutes}</strong> active minutes</p>`}
    ${m.strengthGoal ? `<div class="macro"><span>Strength</span>${progressBar(m.strength, m.strengthGoal, { label: 'Strength sessions this week' })}<span>${m.strength}/${m.strengthGoal}</span></div>` : ''}
    ${!m.minutes && !m.sessions ? '<p class="muted" style="font-size:var(--text-sm);margin:4px 0 0">Nothing logged yet this week — a good moment to suggest a walk together.</p>' : ''}`;
}

/** Their health rings this week: one per body part, as full as what they logged makes it. */
function ringsBlock(g) {
  const r = g.rings;
  if (!r) return '';
  const closed = r.list.filter((x) => x.pct >= 100).length;
  const one = (x) => {
    const o = organById(x.id);
    return o ? `<li class="sup-ring" aria-label="${esc(o.name)}: ${x.pct}%">${ring(x.pct / 100, o.color, { size: 48, stroke: 6, label: o.emoji })}<small>${esc(o.name)}</small><b>${x.pct}%</b></li>` : '';
  };
  return `<h3 class="sup-h">Health rings <span class="muted">this week${closed ? ` · ${closed} closed` : ''}</span></h3>
    <ul class="sup-rings">${r.list.map(one).join('')}</ul>
    <p class="muted" style="font-size:var(--text-xs);margin:8px 0 0">Each ring fills with what was logged this week: movement, strength, fibre and small habits.</p>`;
}

function weightBlock(g) {
  const w = g.weight;
  if (!w) return '';
  return `<h3 class="sup-h">Weight <span class="muted">change since the start</span></h3>
    <p class="sup-weight"><strong>${Math.abs(w.change) < 0.05 ? 'No change yet' : esc(fmtDelta(w.change, w.units))}</strong><span class="muted"> · the trend, which smooths out daily ups and downs</span></p>`;
}

function progressCard(p) {
  const g = p.progress;
  const name = esc(p.name);
  if (!Object.keys(g).length) {
    return `<div class="card sup-wait"><span class="cal-emoji big" aria-hidden="true">🌱</span><div><strong>${p.access.length ? 'Nothing to show yet' : `${name} hasn’t chosen what to show you yet`}</strong>
      <p class="muted" style="margin:4px 0 0;font-size:var(--text-sm)">${p.access.length ? `It appears here the next time ${name} opens the app.` : `${name} decides what you see — a streak, habits, movement, health rings. You can already join activities and send a cheer.`}</p></div></div>`;
  }
  return `<div class="card sup-progress"><div class="card-head"><h2>How it’s going</h2>${p.progressAt ? `<span class="muted" style="font-size:var(--text-xs)">Updated ${esc(ago(p.progressAt))}</span>` : ''}</div>
    ${streakBlock(g)}${habitsBlock(g)}${moveBlock(g)}${ringsBlock(g)}${weightBlock(g)}
    <p class="muted sup-note">You see what ${name} has chosen to show you.</p></div>`;
}

function cheerCard(p) {
  const name = esc(p.name);
  if (cheered.has(p.id)) return `<div class="card join-cheer"><div class="notice ok" style="margin:0">${icon('check')}<div class="grow">Sent! ${name} will see your cheer in the app.</div><button class="btn small ghost" data-action="supportCheerAgain" data-id="${p.id}">Another</button></div></div>`;
  return `<div class="card join-cheer"><h2>💌 Send ${name} a cheer</h2>
    <p class="muted" style="font-size:var(--text-sm);margin-top:-4px">Cheer the effort — showing up, the walk, the habit — rather than a number on the scale. That’s what keeps people going.</p>
    <form data-form="supportCheer" data-id="${p.id}">
      <textarea name="message" maxlength="200" rows="2" required placeholder="e.g. Saw you kept your streak — so proud of you!" aria-label="Your message to ${name}">${draft?.id === p.id ? esc(draft.text) : ''}</textarea>
      <div class="quick-chips" style="margin-top:6px">${['So proud of you!', 'You’ve got this 💪', 'One step at a time — I’m with you.'].map((t) => `<button type="button" data-action="supportCheerQuick" data-v="${esc(t)}">${esc(t)}</button>`).join('')}</div>
      <button class="btn block" style="margin-top:10px">Send cheer</button>
    </form>
    <p class="muted sup-note">Not sure what to write? <a href="#/how-to-support/${p.id}">How to support</a> has messages for a good day, a rough day and a milestone.</p></div>`;
}

/** The cheers you sent them, newest first — each with their reaction, once they've given one. */
function sentCard(p) {
  if (!p.cheers.length) return '';
  const name = esc(p.name);
  return `<div class="card sup-sent"><h2>Your cheers to ${name}</h2>
    <ul class="sup-sent-list">${p.cheers.slice(0, 5).map((c) => {
      const r = reactionById(c.reaction);
      return `<li class="${r ? 'reacted' : ''}"><div class="grow"><div class="sup-sent-text">“${esc(c.message)}”</div><small class="muted">${esc(ago(c.at))}${r ? ` · ${name} reacted` : ''}</small></div>${r ? `<span class="sup-react" role="img" aria-label="${esc(r.label)}">${r.emoji}</span>` : ''}</li>`;
    }).join('')}</ul>
    <p class="muted sup-note">${name} can answer a cheer with a reaction — it shows up here.</p></div>`;
}

function eventCard(p, e) {
  const k = EVENT_KINDS[e.kind] || EVENT_KINDS.other;
  const others = e.going - (e.mine ? 1 : 0);
  return `<li class="join-ev card ${e.mine ? 'sup-mine' : ''}">
    <div class="row nowrap" style="gap:12px;align-items:flex-start"><span class="cal-emoji big" aria-hidden="true">${k.emoji}</span>
      <div class="grow"><strong>${esc(e.title)}</strong>
        <div class="muted" style="font-size:var(--text-sm)">${esc(fmtDate(e.date, { weekday: 'long', day: 'numeric', month: 'long' }))}${e.time ? ` · ${esc(e.time)}` : ''}${e.place ? ` · ${esc(e.place)}` : ''}</div>
        ${e.notes ? `<div style="font-size:var(--text-sm);margin-top:4px">${esc(e.notes)}</div>` : ''}
        <div class="muted" style="font-size:var(--text-xs);margin-top:4px">${e.mine ? (others > 0 ? `You and ${others} more joining` : 'You’re joining') : e.going ? `${e.going} joining` : 'Be the first to join'}</div></div></div>
    ${e.mine ? `<div class="notice ok" style="margin:10px 0 0">${icon('check')}<div class="grow">You’re in! ${esc(p.name)} can see you’re coming.</div></div>
        <div class="row" style="gap:8px;margin-top:8px;flex-wrap:wrap"><button class="btn grow" data-action="supportIcs" data-id="${p.id}" data-event="${esc(e.id)}">${icon('calendar')} Add to my calendar</button><button class="btn ghost" data-action="supportLeave" data-id="${p.id}" data-event="${esc(e.id)}">Can’t make it</button></div>`
      : `<button class="btn primary block" data-action="supportJoin" data-id="${p.id}" data-event="${esc(e.id)}" style="margin-top:10px">I’ll join</button>`}
  </li>`;
}

function personHtml(state, p, { back = false } = {}) {
  const name = esc(p.name);
  return `${back ? `<a class="btn ghost small" href="#/support" style="margin:0 0 6px -10px">${icon('back')}People you support</a>` : ''}
    <header class="sup-person"><span class="sup-avatar" aria-hidden="true">${initial(p.name)}</span><div><div class="eyebrow">You’re supporting</div><h1>${name}</h1></div></header>
    ${guideButton(p)}
    ${progressCard(p)}
    <h2 class="join-h">Join ${name}</h2>
    ${p.events.length ? `<ul class="join-list">${p.events.map((e) => eventCard(p, e)).join('')}</ul>` : `<p class="muted">Nothing to join right now. When ${name} opens a walk or an activity to friends, it shows up here.</p>`}
    ${cheerCard(p)}
    ${sentCard(p)}
    <details class="sup-more"><summary>About supporting ${name}</summary>
      <p class="muted" style="font-size:var(--text-sm)">${name} sees you as <strong>${esc(myName(state, p) || 'a supporter')}</strong>${p.since ? `, supporting since ${esc(new Date(p.since).toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' }))}` : ''}.</p>
      <button class="btn ghost danger small" data-action="supportStop" data-id="${p.id}">Stop supporting ${name}</button></details>`;
}

function listHtml(people) {
  return `<ul class="you-list sup-people">${people.map((p) => `<li><a class="you-row" href="#/support/${p.id}"><span class="sup-avatar small" aria-hidden="true">${initial(p.name)}</span><span class="grow"><strong>${esc(p.name)}</strong><small>${esc(headline(p) || 'Open to cheer them on')}</small></span>${icon('chevron')}</a></li>`).join('')}</ul>`;
}

export function resetSupport() {
  error = '';
  tried = '';
  draft = null;
  cheered.clear();
}

export default {
  render(state, params = []) {
    const me = account.current();
    if (!me) return intro(state);
    const people = support.list();
    const own = !!state.profile;
    const hi = myName(state);
    const head = `<header class="page-head"><div>${own ? `<a class="btn ghost small" href="#/you" style="margin:0 0 6px -10px">${icon('back')}You</a>` : `<div class="eyebrow">${hi ? `Hi ${esc(hi)}` : 'Supporter'}</div>`}<h1>People you support</h1></div></header>`;
    const warn = error ? `<div class="notice warn" role="status">${icon('alert')}<div class="grow">Couldn’t refresh — ${esc(error)}</div><button class="btn small" data-action="supportRefresh">Try again</button></div>` : '';
    let body;
    if (people == null) body = error ? head : `${head}<p class="muted">Loading…</p>`;
    else if (!people.length) {
      body = `${head}${guideButton()}<div class="card empty-state">${icon('user')}<strong>Nobody yet</strong>Add the person you’re supporting with their link, and you’ll see how they’re doing here.</div>${addCard(state, { first: true })}`;
    } else {
      const one = params[0] ? people.find((p) => p.id === params[0]) : people.length === 1 ? people[0] : null;
      if (params[0] && !one) body = `${head}<div class="notice info">${icon('info')}<div>You’re not supporting this person any more.</div></div>${listHtml(people)}`;
      else if (one) body = `${own && !params[0] ? `<a class="btn ghost small" href="#/you" style="margin:0 0 6px -10px">${icon('back')}You</a>` : ''}${personHtml(state, one, { back: !!params[0] && people.length > 1 })}${params[0] ? '' : addCard(state)}`;
      else body = `${head}${guideButton()}${listHtml(people)}${addCard(state)}`;
    }
    return `${topBar(state)}<div class="sup-page">${update.bannerHtml(state)}${warn}${body}
      ${own ? '' : '<p class="muted sup-foot">Want a plan of your own too? <a href="#/start">Start one</a> — you keep supporting the same people.</p>'}</div>`;
  },
  async after(root, ctx) {
    const me = account.current();
    if (!me) return;
    // A message picked in the guide: bring its cheer box into view, ready to send or change.
    if (draft?.focus) {
      const box = root.querySelector(`form[data-form=supportCheer][data-id="${draft.id}"] textarea`);
      if (box) {
        draft.focus = false;
        box.scrollIntoView({ block: 'center' });
        box.focus({ preventScroll: true });
      }
    }
    // A link opened before the account existed (or kept with the account at sign-up): follow it now.
    const waiting = support.pending();
    const name = myName(ctx.state);
    if (waiting && name && tried !== waiting && waiting !== ctx.state.share?.id) {
      tried = waiting;
      try {
        const r = await support.follow(waiting, name);
        ctx.toast(`You’re now supporting ${r.name}.`);
      } catch (e) {
        ctx.toast(e.message);
      }
      support.clearPending();
      error = '';
      if (location.hash.startsWith('#/support')) ctx.rerender();
      return;
    }
    try {
      const changed = await support.load();
      const had = error;
      error = '';
      // A reaction to one of your cheers since you last looked: say so once.
      const news = support.takeNewReactions();
      if (news.length) ctx.toast(news.length === 1 ? `${reactionById(news[0].cheer.reaction)?.emoji || ''} ${news[0].person.name} reacted to your cheer`.trim() : `${news.length} new reactions to your cheers`);
      if ((changed || had) && location.hash.startsWith('#/support')) ctx.rerender();
    } catch (e) {
      if (error !== e.message) {
        error = e.message;
        if (location.hash.startsWith('#/support')) ctx.rerender();
      }
    }
  },
  actions: {
    async supportAdd(form, ev, ctx, data) {
      if (busy) return;
      const name = String(data.name || '').trim().slice(0, 40) || myName(ctx.state);
      if (!name) return ctx.toast('Add your first name, so they know who you are.');
      const id = linkId(data.link);
      if (!id) return ctx.toast('That doesn’t look like a Habit Lab link — it should end with a long code.');
      if (id === ctx.state.share?.id) return ctx.toast('That’s your own link — send it to the people who support you.');
      busy = true;
      ctx.rerender();
      try {
        if (!ctx.state.supporter?.name) {
          ctx.update((st) => {
            st.supporter = { name };
            return st;
          }, { quiet: true, render: false });
          if (!account.current()?.name) account.setAbout({ name }).catch(() => {});
        }
        const r = await support.follow(id, name);
        support.clearPending();
        busy = false;
        ctx.toast(`You’re now supporting ${r.name}.`);
        ctx.go(`#/support/${id}`);
      } catch (e) {
        busy = false;
        ctx.toast(e.message);
        ctx.rerender();
      }
    },
    async supportJoin(el, ev, ctx) {
      el.disabled = true;
      try {
        await support.join(el.dataset.id, el.dataset.event);
        ctx.toast('You’re in!');
      } catch (e) {
        ctx.toast(e.message || 'Couldn’t join — try again.');
      }
      ctx.rerender();
    },
    async supportLeave(el, ev, ctx) {
      el.disabled = true;
      try {
        await support.leave(el.dataset.id, el.dataset.event);
        ctx.toast('OK — you’re no longer joining.');
      } catch (e) {
        ctx.toast(e.message || 'Couldn’t change that — try again.');
      }
      ctx.rerender();
    },
    supportIcs(el) {
      const p = support.person(el.dataset.id);
      const e = p?.events.find((x) => x.id === el.dataset.event);
      if (!e) return;
      const url = URL.createObjectURL(new Blob([icsFor(e, p.name)], { type: 'text/calendar' }));
      const a = document.createElement('a');
      a.href = url;
      a.download = `${e.title.replace(/[^\w-]+/g, '-').toLowerCase() || 'activity'}.ics`;
      document.body.append(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 2000);
    },
    supportCheerQuick(el) {
      const t = el.closest('form').querySelector('textarea');
      if (t) t.value = el.dataset.v;
    },
    async supportCheer(form, ev, ctx, data) {
      const p = support.person(form.dataset.id);
      const message = String(data.message || '').trim().slice(0, 200);
      if (!p || !message) return;
      try {
        await support.cheer(p.id, message);
        if (draft?.id === p.id) draft = null;
        cheered.add(p.id);
        ctx.rerender();
      } catch (e) {
        ctx.toast(e.message || 'Couldn’t send — try again.');
      }
    },
    supportCheerAgain(el, ev, ctx) {
      cheered.delete(el.dataset.id);
      ctx.rerender();
    },
    async supportStop(el, ev, ctx) {
      const p = support.person(el.dataset.id);
      if (!p || !(await ctx.confirm(`Stop supporting ${p.name}? You’ll no longer see how it’s going, and your joins on their activities are removed.`, { ok: 'Stop supporting', danger: true }))) return;
      try {
        await support.unfollow(p.id);
        ctx.toast(`You’re no longer supporting ${p.name}.`);
        ctx.go('#/support');
      } catch (e) {
        ctx.toast(e.message);
      }
    },
    async supportRefresh(el, ev, ctx) {
      error = '';
      try {
        await support.load(true);
      } catch (e) {
        error = e.message;
      }
      ctx.rerender();
    },
  },
};
