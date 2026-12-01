// Supporters (You → Supporters): the people who follow you with a supporter account, and what each
// of them may see. You choose person by person; a new supporter sees only the activities you open
// to friends until you decide. Your link is the same one your shared calendar uses.
import { esc, icon } from '../ui/dom.js';
import * as share from '../share.js';
import { SECTIONS } from '../engine/support.js';
import { openSheet, closeSheet } from '../ui/sheet.js';

let fresh = true; // first render of this visit: read the list again

const initial = (name) => esc((String(name || '?').trim()[0] || '?').toUpperCase());
const since = (iso) => {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
};
const names = Object.fromEntries(SECTIONS.map(([id, label]) => [id, label.toLowerCase()]));

/** "Sees your streak and level, habits" — or what a new supporter starts with. */
function seesText(state, s) {
  const on = share.shareable(state).filter((id) => s.access.includes(id));
  return on.length ? `Sees your ${on.map((id) => names[id]).join(', ')}` : 'Sees only the activities you open to friends';
}

function sheetHtml(state, s) {
  const can = share.shareable(state);
  const name = esc(s.name);
  const row = ([id, label, hint]) => `<li class="lrow" style="cursor:default;min-height:64px"><label class="switch"><input type="checkbox" name="access" value="${id}" ${s.access.includes(id) ? 'checked' : ''} aria-label="${esc(label)}"><span></span></label>
      <span class="body"><span class="title" style="display:block">${esc(label)}</span><span class="sub" style="display:block">${esc(hint)}</span></span></li>`;
  return `<div class="sheet-head"><div><div class="over">Your supporter</div><h2>${name}</h2></div><button class="icon-btn" data-action="sheetClose" aria-label="Close">${icon('x')}</button></div>
    <p class="muted" style="margin-top:0;font-size:var(--text-sm)">Choose what ${name} can see. Nothing here is shown until you switch it on, and you can change it any time.</p>
    <form data-form="supporterSave" data-id="${s.id}">
      <ul class="rows sup-access">${SECTIONS.filter(([id]) => can.includes(id)).map(row).join('')}</ul>
      ${can.includes('weight') ? '' : '<p class="muted" style="font-size:var(--text-xs)">Weight isn’t offered because “Weight check” is off for you.</p>'}
      <p class="muted" style="font-size:var(--text-xs)">${name} always sees the activities you mark <strong>Open to friends</strong>, and can send you a cheer. Never shared: what you eat, your weight itself, your diary, your health answers.</p>
      <button class="btn primary block">Save</button>
    </form>
    <button class="btn ghost danger small" data-action="supporterRemove" data-id="${s.id}" style="margin-top:10px">Remove ${name}</button>`;
}

function linkCard(state) {
  if (!state.share?.id) {
    return `<div class="card share-card"><h2 style="margin-top:0;font-size:var(--text-lg)">Let someone be in your corner</h2>
      <p class="muted" style="font-size:var(--text-sm);margin-top:-4px">Create a link and send it to the people you’d like on your side. They can join the activities you open to friends and send you a cheer — and with a supporter account, follow how it’s going. You choose what each of them sees.</p>
      <form data-form="shareCreate" class="row nowrap" style="gap:8px"><input type="text" name="name" maxlength="40" required placeholder="Your first name" aria-label="Your first name" style="flex:1;min-width:0"><button class="btn primary small">Create my link</button></form></div>`;
  }
  return `<div class="card share-card"><h2 style="margin:0 0 6px;font-size:var(--text-lg)">Your link</h2>
    <p class="muted" style="font-size:var(--text-sm);margin:0 0 8px">Send it to the people you’d like on your side. Anyone with it can join an activity you’ve opened to friends or send a cheer; with a supporter account they can follow you, and you choose what they see.</p>
    <div class="share-link"><input type="text" readonly value="${esc(share.shareLink(state))}" aria-label="Your link"><button class="btn small" data-action="shareCopy">Copy</button>${navigator.share ? '<button class="btn small primary" data-action="shareNative">Share</button>' : ''}</div></div>`;
}

export function resetSupporters() {
  fresh = true;
}

export default {
  render(state) {
    const list = share.supportersList();
    const head = `<a class="btn ghost small" href="#/you" style="margin:0 0 6px -10px">${icon('back')}You</a>
      <header class="page-head"><div><div class="eyebrow">In your corner</div><h1>Supporters</h1></div></header>`;
    const rows = list.map((s) => `<li><button class="you-row sup-row" data-action="supporterOpen" data-id="${s.id}"><span class="sup-avatar small" aria-hidden="true">${initial(s.name)}</span><span class="grow"><strong>${esc(s.name)}${s.access.length ? '' : ' <span class="tag warm">Choose</span>'}</strong><small>${esc(seesText(state, s))}${since(s.at) ? ` · since ${esc(since(s.at))}` : ''}</small></span>${icon('chevron')}</button></li>`).join('');
    const people = !state.share?.id ? ''
      : list.length ? `<h2 class="you-h">Who supports you</h2><ul class="you-list sup-people">${rows}</ul>
          <p class="muted" style="font-size:var(--text-xs);margin:8px 6px 0">Tap someone to choose what they see, or to remove them.</p>`
        : `<div class="card empty-state">${icon('user')}<strong>No supporters yet</strong>When someone follows your link with a supporter account, they show up here and you choose what they see.</div>`;
    return `${head}${linkCard(state)}${people}
      ${state.profile?.demo && state.share?.id ? '<div class="notice info">' + icon('info') + '<div>You’re exploring with demo data, which isn’t shown to supporters. Start your own plan and your real progress is.</div></div>' : ''}
      <div class="card flat" style="font-size:var(--text-sm)"><strong>How it works</strong>
        <ul class="sup-how"><li>A supporter makes a free account with their email, then follows your link.</li><li>They see nothing but the activities you open to friends — until you choose more for them.</li><li>Your phone only sends the parts someone may see. Take it back and it’s gone for them.</li></ul></div>`;
  },
  after(root, ctx) {
    if (fresh) {
      fresh = false;
      share.refresh(ctx, true); // who has followed since you last looked
    }
    share.markSupportersSeen(ctx);
  },
  actions: {
    ...share.shareActions,
    supporterOpen(el, ev, ctx) {
      const s = share.supportersList().find((x) => x.id === Number(el.dataset.id));
      if (s) openSheet(sheetHtml(ctx.state, s), { label: `What ${s.name} can see` });
    },
    async supporterSave(form, ev, ctx) {
      const id = Number(form.dataset.id);
      const access = [...form.querySelectorAll('input[name=access]:checked')].map((i) => i.value);
      const s = share.supportersList().find((x) => x.id === id);
      try {
        await share.setSupporterAccess(ctx, id, access);
      } catch (e) {
        return ctx.toast('Couldn’t save — check your connection and try again.');
      }
      closeSheet();
      ctx.toast(access.length ? `Saved — ${s?.name || 'they'} can see what you chose.` : `Saved — ${s?.name || 'they'} only see the activities you open to friends.`);
      ctx.rerender();
    },
    async supporterRemove(el, ev, ctx) {
      const id = Number(el.dataset.id);
      const s = share.supportersList().find((x) => x.id === id);
      if (!s || !(await ctx.confirm(`Remove ${s.name}? They stop seeing anything of yours, and their joins on your activities are removed.`, { ok: 'Remove', danger: true }))) return;
      try {
        await share.removeSupporter(ctx, id);
      } catch (e) {
        return ctx.toast('Couldn’t remove them — check your connection and try again.');
      }
      closeSheet();
      ctx.toast(`${s.name} is removed.`);
      ctx.rerender();
    },
  },
};
