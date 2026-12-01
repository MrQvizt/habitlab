// Supporters (You → Supporters): the people who follow you with a supporter account, and what they
// may see. You set a default for everyone — new supporters start with it — and can adjust it for
// one person. Until you choose, a supporter sees only the activities you open to friends.
// Your link is the same one your shared calendar uses.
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

const sameSet = (a, b) => a.length === b.length && a.every((x) => b.includes(x));
/** "streak and level, habits" — the parts that are on, of the ones you can offer right now. */
const partsText = (state, access) => share.shareable(state).filter((id) => access.includes(id)).map((id) => names[id]).join(', ');
/** "Adam", "Adam and Bea", "Adam, Bea and 2 more". */
function nameList(list) {
  const n = list.map((s) => s.name);
  if (n.length <= 2) return n.join(' and ');
  return `${n.slice(0, 2).join(', ')} and ${n.length - 2} more`;
}

/** What one supporter sees, in a line. */
function seesText(state, s) {
  if (!s.own) return 'Sees your default';
  const on = partsText(state, s.access);
  return on ? `Sees your ${on}` : 'Sees only the activities you open to friends';
}

/** The four switches (weight only while "Weight check" is on). */
function switchesHtml(state, access) {
  const can = share.shareable(state);
  const row = ([id, label, hint]) => `<li class="lrow" style="cursor:default;min-height:64px"><label class="switch"><input type="checkbox" name="access" value="${id}" ${access.includes(id) ? 'checked' : ''} aria-label="${esc(label)}"><span></span></label>
      <span class="body"><span class="title" style="display:block">${esc(label)}</span><span class="sub" style="display:block">${esc(hint)}</span></span></li>`;
  return `<ul class="rows sup-access">${SECTIONS.filter(([id]) => can.includes(id)).map(row).join('')}</ul>
    ${can.includes('weight') ? '' : '<p class="muted" style="font-size:var(--text-xs)">Weight isn’t offered because “Weight check” is off for you.</p>'}`;
}
const NEVER = 'Never shared: what you eat, your weight itself, your diary, your health answers.';

/** Your default: what every supporter sees unless you adjusted it for them. */
function defaultSheetHtml(state) {
  const following = share.supportersList().filter((s) => !s.own);
  return `<div class="sheet-head"><div><div class="over">Your supporters</div><h2>What they see by default</h2></div><button class="icon-btn" data-action="sheetClose" aria-label="Close">${icon('x')}</button></div>
    <p class="muted" style="margin-top:0;font-size:var(--text-sm)">Anyone who follows your link with a supporter account sees this from the start, and so does everyone you haven’t adjusted${following.length ? ` — right now that’s <strong>${esc(nameList(following))}</strong>` : ''}. You can change it any time.</p>
    <form data-form="supporterDefaultSave">
      ${switchesHtml(state, share.defaultAccessList())}
      <p class="muted" style="font-size:var(--text-xs)">Supporters always see the activities you mark <strong>Open to friends</strong>, and can send you a cheer. ${NEVER}</p>
      <button class="btn primary block">Save</button>
    </form>`;
}

function sheetHtml(state, s) {
  const name = esc(s.name);
  return `<div class="sheet-head"><div><div class="over">Your supporter</div><h2>${name}</h2></div><button class="icon-btn" data-action="sheetClose" aria-label="Close">${icon('x')}</button></div>
    <p class="muted" style="margin-top:0;font-size:var(--text-sm)">${s.own ? `You’ve adjusted what ${name} sees. Your default no longer changes it.` : `${name} sees your default. Change a switch to adjust it just for ${name}.`}</p>
    <form data-form="supporterSave" data-id="${s.id}">
      ${switchesHtml(state, s.access)}
      <p class="muted" style="font-size:var(--text-xs)">${name} always sees the activities you mark <strong>Open to friends</strong>, and can send you a cheer. ${NEVER}</p>
      <button class="btn primary block">Save</button>
    </form>
    <div class="row" style="gap:8px;flex-wrap:wrap;margin-top:10px">${s.own ? `<button class="btn ghost small" data-action="supporterUseDefault" data-id="${s.id}">Use my default</button>` : ''}<button class="btn ghost danger small" data-action="supporterRemove" data-id="${s.id}">Remove ${name}</button></div>`;
}

function linkCard(state) {
  if (!state.share?.id) {
    return `<div class="card share-card"><h2 style="margin-top:0;font-size:var(--text-lg)">Let someone be in your corner</h2>
      <p class="muted" style="font-size:var(--text-sm);margin-top:-4px">Create a link and send it to the people you’d like on your side. They make a free supporter account, then join the activities you open to friends, send you a cheer and follow how it’s going. You choose what they see.</p>
      <form data-form="shareCreate" class="row nowrap" style="gap:8px"><input type="text" name="name" maxlength="40" required placeholder="Your first name" aria-label="Your first name" style="flex:1;min-width:0"><button class="btn primary small">Create my link</button></form></div>`;
  }
  return `<div class="card share-card"><h2 style="margin:0 0 6px;font-size:var(--text-lg)">Your link</h2>
    <p class="muted" style="font-size:var(--text-sm);margin:0 0 8px">Send it to the people you’d like on your side. They make a free supporter account to follow you — then they can join the activities you open to friends and send you a cheer, and you choose what else they see.</p>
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
    const rows = list.map((s) => `<li><button class="you-row sup-row" data-action="supporterOpen" data-id="${s.id}"><span class="sup-avatar small" aria-hidden="true">${initial(s.name)}</span><span class="grow"><strong>${esc(s.name)}${s.own ? ' <span class="tag">Adjusted</span>' : ''}</strong><small>${esc(seesText(state, s))}${since(s.at) ? ` · since ${esc(since(s.at))}` : ''}</small></span>${icon('chevron')}</button></li>`).join('');
    const byDefault = partsText(state, share.defaultAccessList());
    const waiting = !byDefault && list.some((s) => !s.own); // someone is on a default that shows nothing yet
    const sees = !state.share?.id ? ''
      : `<h2 class="you-h">What supporters see</h2>
        <ul class="you-list sup-people"><li><button class="you-row sup-row" data-action="supporterDefaultOpen"><span class="you-ico" aria-hidden="true">${icon('settings')}</span><span class="grow"><strong>By default${waiting ? ' <span class="tag warm">Choose</span>' : ''}</strong><small>${byDefault ? `Your ${esc(byDefault)}` : 'Only the activities you open to friends — tap to choose'}</small></span>${icon('chevron')}</button></li></ul>
        <p class="muted" style="font-size:var(--text-xs);margin:8px 6px 0">Anyone who follows your link sees this from the start. You can adjust it for one person below.</p>`;
    const people = !state.share?.id ? ''
      : list.length ? `<h2 class="you-h">Who supports you</h2><ul class="you-list sup-people">${rows}</ul>
          <p class="muted" style="font-size:var(--text-xs);margin:8px 6px 0">Tap someone to adjust what they see, or to remove them.</p>`
        : `<div class="card empty-state">${icon('user')}<strong>No supporters yet</strong>When someone follows your link with a supporter account, they show up here and see what you show by default.</div>`;
    return `${head}${linkCard(state)}${sees}${people}
      ${state.profile?.demo && state.share?.id ? '<div class="notice info">' + icon('info') + '<div>You’re exploring with demo data, which isn’t shown to supporters. Start your own plan and your real progress is.</div></div>' : ''}
      <div class="card flat" style="font-size:var(--text-sm)"><strong>How it works</strong>
        <ul class="sup-how"><li>A supporter makes a free account with their email, then follows your link.</li><li>They see the activities you open to friends, plus what you show by default — nothing more until you choose.</li><li>Adjust it for one person whenever you like; “Use my default” puts them back.</li><li>Your phone only sends the parts someone may see. Take it back and it’s gone for them.</li></ul></div>`;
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
    supporterDefaultOpen(el, ev, ctx) {
      openSheet(defaultSheetHtml(ctx.state), { label: 'What your supporters see by default' });
    },
    async supporterDefaultSave(form, ev, ctx) {
      const access = [...form.querySelectorAll('input[name=access]:checked')].map((i) => i.value);
      const following = share.supportersList().filter((x) => !x.own);
      try {
        await share.setDefaultAccess(ctx, access);
      } catch (e) {
        return ctx.toast('Couldn’t save — check your connection and try again.');
      }
      closeSheet();
      ctx.toast(following.length ? `Saved — ${nameList(following)} ${following.length === 1 ? 'sees' : 'see'} it now, and so will new supporters.` : 'Saved — new supporters will see this.');
      ctx.rerender();
    },
    async supporterSave(form, ev, ctx) {
      const id = Number(form.dataset.id);
      const access = [...form.querySelectorAll('input[name=access]:checked')].map((i) => i.value);
      const s = share.supportersList().find((x) => x.id === id);
      // The same as your default (and not adjusted before): they simply stay on the default.
      const asDefault = !s?.own && sameSet(access, share.shareable(ctx.state).filter((x) => share.defaultAccessList().includes(x)));
      try {
        await share.setSupporterAccess(ctx, id, asDefault ? null : access);
      } catch (e) {
        return ctx.toast('Couldn’t save — check your connection and try again.');
      }
      closeSheet();
      ctx.toast(asDefault ? `${s?.name || 'They'} sees your default.` : access.length ? `Saved — adjusted for ${s?.name || 'them'}.` : `Saved — ${s?.name || 'they'} only sees the activities you open to friends.`);
      ctx.rerender();
    },
    async supporterUseDefault(el, ev, ctx) {
      const id = Number(el.dataset.id);
      const s = share.supportersList().find((x) => x.id === id);
      try {
        await share.setSupporterAccess(ctx, id, null);
      } catch (e) {
        return ctx.toast('Couldn’t save — check your connection and try again.');
      }
      closeSheet();
      ctx.toast(`${s?.name || 'They'} sees your default again.`);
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
