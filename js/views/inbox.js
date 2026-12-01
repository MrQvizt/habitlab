// Inbox: cheers from friends, people joining your activities and new supporters, newest first.
// Opening it marks everything as read; new ones show a dot this visit so you can see what came in.
// Under a cheer: a row of reactions — a thumbs up, a heart, a rocket … One tap, not a reply; the
// supporter who sent the cheer sees it next to their message.
import { esc, icon } from '../ui/dom.js';
import * as share from '../share.js';
import { REACTIONS } from '../engine/support.js';

/** The reactions under a cheer (only where one can reach the person who sent it). */
const reactRow = (x) => `<div class="react-row" role="group" aria-label="React to ${esc(x.name)}’s cheer">${REACTIONS.map((r) => `<button type="button" class="react" data-action="inboxReact" data-id="${Number(x.id) || 0}" data-r="${r.id}" aria-pressed="${x.reaction === r.id}" aria-label="${esc(r.label)}" title="${esc(r.label)}"><span aria-hidden="true">${r.emoji}</span></button>`).join('')}</div>`;

let shownUnread = null; // what was unread while you've had the inbox open (kept until you leave)
let fresh = false;

const when = (iso) => {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const days = Math.floor((Date.now() - d.getTime()) / 864e5);
  if (days < 1 && new Date().toDateString() === d.toDateString()) return d.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });
  if (days < 6) return d.toLocaleDateString(undefined, { weekday: 'short' });
  return d.toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
};

export function resetInbox() {
  shownUnread = null;
}

export default {
  render(state) {
    const items = share.inboxItems(state);
    fresh = shownUnread == null;
    shownUnread ||= new Set();
    for (const x of items) if (x.unread) shownUnread.add(`${x.kind}|${x.at}|${x.name}`);
    const head = `<header class="page-head"><div><div class="eyebrow">From friends</div><h1>Inbox</h1></div></header>`;
    if (!state.share?.id) {
      return `${head}<div class="card empty-state">${icon('inbox')}<strong>Nothing here yet</strong>Send your link to the people you’d like on your side: their cheers, and who is joining your walks, land here.<a class="btn primary small" href="#/supporters" style="margin-top:10px">Your link</a></div>`;
    }
    if (!items.length) {
      return `${head}<div class="card empty-state">${icon('inbox')}<strong>No messages yet</strong>When a supporter sends a cheer or joins one of your activities, you’ll see it here.<a class="btn small" href="#/supporters" style="margin-top:10px">Your supporters</a></div>`;
    }
    const row = (x) => {
      const isNew = shownUnread.has(`${x.kind}|${x.at}|${x.name}`);
      return `<li class="inbox-item ${isNew ? 'new' : ''}"><span class="inbox-ico" aria-hidden="true">${x.kind === 'cheer' ? '💌' : x.kind === 'supporter' ? '🤝' : '🙌'}</span>
        <div class="grow"><div class="row between nowrap"><strong>${esc(x.name)}</strong><span class="muted inbox-when">${esc(when(x.at))}${isNew ? ' <span class="inbox-dot" aria-hidden="true"></span><span class="sr-only">new</span>' : ''}</span></div>
        <div class="inbox-text">${x.kind === 'cheer' ? esc(x.text) : x.kind === 'supporter' ? `${esc(x.text)} <a href="#/supporters">Supporters</a>` : `Joining you: ${esc(x.text)}`}</div></div>
        ${x.kind === 'cheer' && x.reach ? reactRow(x) : ''}</li>`;
    };
    const canReact = items.some((x) => x.kind === 'cheer' && x.reach);
    return `${head}<ul class="card tight inbox-list" aria-label="Messages">${items.map(row).join('')}</ul>
      ${canReact ? '<p class="muted" style="font-size:var(--text-xs)">Tap a reaction under a cheer and the person who sent it sees it next to their message. Tap it again to take it back.</p>' : ''}
      <p class="muted" style="font-size:var(--text-xs)">Cheers and joins come from <a href="#/supporters">your supporters</a>: the people who follow your link with a supporter account.</p>`;
  },
  after(root, ctx) {
    if (fresh) share.refresh(ctx, true); // once per visit: pick up anything just sent
    share.markInboxRead(ctx);
  },
  actions: {
    /** One reaction per cheer: tap another to change it, the same one to take it back. */
    inboxReact(el, ev, ctx) {
      const id = Number(el.dataset.id);
      if (id) share.react(ctx, id, el.getAttribute('aria-pressed') === 'true' ? '' : el.dataset.r);
    },
  },
};
