// The page friends land on from your shared link (#/join/<id>): an invitation. It says who asked for
// their support and what there is to join, and leads to a supporter's account — joining, cheering and
// following all happen from there (js/views/support.js). Someone already logged in follows with one tap.
import { esc, icon, fmtDate } from '../ui/dom.js';
import { rpc } from '../share.js';
import { EVENT_KINDS } from './calendar.js';
import * as account from '../account.js';
import * as support from '../support.js';
import { enterSupporter } from './account.js';

let data = null; // { id, cal, error }

/** A first name typed here before an account was needed: still a good guess for the name to follow under. */
const myName = () => {
  try {
    return localStorage.getItem('habitlab.joinName') || '';
  } catch (e) {
    return '';
  }
};

/** A calendar file for one activity, so a supporter can add it to their own phone calendar. */
export function icsFor(e, host) {
  const d = e.date.replace(/-/g, '');
  const pad = (n) => String(n).padStart(2, '0');
  let when;
  if (e.time) {
    const [h, m] = e.time.split(':').map(Number);
    const start = new Date(`${e.date}T${pad(h)}:${pad(m)}:00`);
    const end = new Date(start.getTime() + (Number(e.dur) || 60) * 60000); // its own length; past midnight moves to the next day
    const stamp = (t) => `${t.getFullYear()}${pad(t.getMonth() + 1)}${pad(t.getDate())}T${pad(t.getHours())}${pad(t.getMinutes())}00`;
    when = `DTSTART:${stamp(start)}\r\nDTEND:${stamp(end)}`;
  } else {
    const next = new Date(e.date + 'T12:00');
    next.setDate(next.getDate() + 1);
    when = `DTSTART;VALUE=DATE:${d}\r\nDTEND;VALUE=DATE:${next.getFullYear()}${pad(next.getMonth() + 1)}${pad(next.getDate())}`;
  }
  const clean = (s) => String(s || '').replace(/[\\;,]/g, (c) => `\\${c}`).replace(/[\r\n]+/g, ' ');
  return ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Habit Lab//Join//EN', 'BEGIN:VEVENT', `UID:${clean(e.id)}@habitlab`, `DTSTAMP:${new Date().toISOString().replace(/[-:]/g, '').slice(0, 15)}Z`, when,
    `SUMMARY:${clean(e.title)}${host ? ` with ${clean(host)}` : ''}`, e.place ? `LOCATION:${clean(e.place)}` : '', e.notes ? `DESCRIPTION:${clean(e.notes)}` : '', 'END:VEVENT', 'END:VCALENDAR'].filter(Boolean).join('\r\n');
}

/** What there is to join: here to look at; joining happens once you support them. */
function eventCard(e) {
  const k = EVENT_KINDS[e.kind] || EVENT_KINDS.other;
  const going = Number(e.going) || 0;
  return `<li class="join-ev card">
    <div class="row nowrap" style="gap:12px;align-items:flex-start"><span class="cal-emoji big" aria-hidden="true">${k.emoji}</span>
      <div class="grow"><strong>${esc(e.title)}</strong>
        <div class="muted" style="font-size:var(--text-sm)">${esc(fmtDate(e.date, { weekday: 'long', day: 'numeric', month: 'long' }))}${e.time ? ` · ${esc(e.time)}` : ''}${e.place ? ` · ${esc(e.place)}` : ''}</div>
        ${e.notes ? `<div style="font-size:var(--text-sm);margin-top:4px">${esc(e.notes)}</div>` : ''}
        <div class="muted" style="font-size:var(--text-xs);margin-top:4px">${going ? `${going} joining` : 'Be the first to join'}</div></div></div>
  </li>`;
}

/** The way in: a supporter account — or one tap, when already logged in. */
function followBlock(state, id, host) {
  const h = esc(host);
  if (state.share?.id === id) return `<div class="notice info join-follow">${icon('info')}<div>This is your own link — send it to the people you’d like on your side.</div></div>`;
  const me = account.current();
  if (me && support.person(id)) return `<div class="join-follow"><div class="notice ok" style="margin:0">${icon('check')}<div class="grow">You’re supporting ${h}.</div><a class="btn small" href="#/support/${id}">Open</a></div></div>`;
  return `<div class="join-follow">
    <button class="btn primary large block" data-action="joinFollow">${me ? `Support ${h} with my account` : 'Create a supporter account'}</button>
    ${me ? '' : '<p class="muted" style="font-size:var(--text-sm);margin:10px 0 0;text-align:center">Already have one? <a href="#/account/supporter/login" data-action="joinFollowLogin">Log in</a></p>'}</div>`;
}

export default {
  render(state, params) {
    const id = params[0] || '';
    if (data?.id !== id) data = { id, cal: undefined };
    const cal = data.cal;
    const host = cal?.name || 'Your friend';
    if (!/^[0-9a-f-]{36}$/i.test(id)) return `<div class="join-page"><h1>Hmm, that link isn’t complete</h1><p>Ask for it again — it should end with a long code.</p></div>`;
    if (data.error) return `<div class="join-page"><div class="notice warn">${icon('alert')}<div>${esc(data.error)}</div></div><button class="btn" data-action="joinReload">Try again</button></div>`;
    if (cal === undefined) return '<div class="join-page"><p class="muted">Loading…</p></div>';
    if (cal === null) return `<div class="join-page"><h1>This calendar isn’t shared any more</h1><p class="muted">Ask your friend for a new link.</p></div>`;
    const h = esc(host);
    const events = Array.isArray(cal.events) ? cal.events : [];
    return `<div class="join-page">
      <div class="join-hero">
        <div class="join-wave" aria-hidden="true">👋</div>
        <h1>${h} has asked for your support</h1>
        <p class="join-intro">${h} is making some healthy changes — and it’s so much easier with someone in their corner. Join a walk or an activity, send a few kind words, and see how it’s going.</p>
        ${followBlock(state, id, host)}
        <ul class="join-promises" style="margin-top:16px">
          <li>${icon('check')} A free supporter account: your first name, an email and a password — then you’re connected to ${h}, nothing more to do</li>
          <li>${icon('check')} You see what ${h} chooses to show you</li>
          <li>${icon('check')} ${h} knows who is in their corner</li>
        </ul>
        <p class="muted" style="font-size:var(--text-sm);margin:14px 0 0">Not sure what to say or do? Read <a href="#/how-to-support">How to support</a> — what helps, and what to leave unsaid.</p>
      </div>
      <h2 class="join-h">What you can join</h2>
      ${events.length ? `<ul class="join-list">${events.map((e) => eventCard(e)).join('')}</ul>
        <p class="muted" style="font-size:var(--text-sm);margin-top:10px">Joining and sending a cheer happen in your supporter account.</p>` : `<p class="muted">Nothing planned right now. When ${h} opens a walk or an activity to friends, you’ll see it once you support them.</p>`}
      <p class="muted join-foot">Want a plan of your own? Habit Lab is free and private. <a href="#/start">Make your own</a></p>
    </div>`;
  },
  async after(root, ctx) {
    if (data.cal !== undefined || data.error || !/^[0-9a-f-]{36}$/i.test(data.id)) return;
    try {
      data.cal = await rpc('hl_calendar', { p_id: data.id });
    } catch (e) {
      data.error = 'Couldn’t load the invitation. Check your connection.';
    }
    ctx.rerender();
  },
  actions: {
    joinReload(el, ev, ctx) {
      data = null;
      ctx.rerender();
    },
    /** Support the person behind this link — now if logged in, otherwise once the account exists. */
    async joinFollow(el, ev, ctx) {
      const id = data?.id;
      if (!id) return;
      if (!account.current()) {
        support.setPending(id, data.cal?.name); // followed by itself as soon as the account exists
        return ctx.go('#/account/supporter');
      }
      const name = ctx.state.supporter?.name || account.current().name || ctx.state.share?.name || myName();
      if (!name) {
        support.setPending(id, data.cal?.name); // the people-you-support screen asks for a name, with this link filled in
        enterSupporter(ctx);
        return ctx.go('#/support');
      }
      el.disabled = true;
      try {
        const r = await support.follow(id, name);
        enterSupporter(ctx, name);
        ctx.toast(`You’re now supporting ${r.name}.`);
        ctx.go(`#/support/${id}`);
      } catch (e) {
        el.disabled = false;
        ctx.toast(e.message || 'Couldn’t follow — try again.');
      }
    },
    joinFollowLogin(el, ev, ctx) {
      if (data?.id) support.setPending(data.id, data.cal?.name);
      ctx.go('#/account/supporter/login');
    },
  },
};
