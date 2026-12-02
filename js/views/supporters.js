// Supporters (You → Supporters): the people who follow you with a supporter account, and what they
// may see. You set a default — every new supporter starts with exactly that — and then change the
// switches for one person where you like. Changing the default later doesn't change anyone who is
// already there. A switch is saved the moment it is flipped: there is no Save button to forget.
// Your link is the same one your shared calendar uses.
import { esc, icon } from '../ui/dom.js';
import * as share from '../share.js';
import { SECTIONS } from '../engine/support.js';
import { openSheet, closeSheet } from '../ui/sheet.js';

let fresh = true; // first render of this visit: read the list again
let saving = Promise.resolve(); // switch changes are saved one after another
let pending = 0; // …and this many are still on their way

const initial = (name) => esc((String(name || '?').trim()[0] || '?').toUpperCase());
const since = (iso) => {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
};
const names = Object.fromEntries(SECTIONS.map(([id, label]) => [id, label.toLowerCase()]));

const sameSet = (a, b) => a.length === b.length && a.every((x) => b.includes(x));
/** "streak and level, habits" — the parts that are on, of the ones you can offer right now. */
const partsText = (state, access) => share.shareable(state).filter((id) => access.includes(id)).map((id) => names[id]).join(', ');
/** What one supporter sees, in a line. */
function seesText(state, s) {
  const on = partsText(state, s.access);
  return on ? `Sees your ${on}` : 'Sees only the activities you open to friends';
}
/** The default, limited to what you can offer right now. */
const defaultNow = (state) => share.shareable(state).filter((id) => share.defaultAccessList().includes(id));

/** The four switches (weight only while "Weight check" is on). */
function switchesHtml(state, access) {
  const can = share.shareable(state);
  const row = ([id, label, hint]) => `<li class="lrow" style="cursor:default;min-height:64px"><label class="switch"><input type="checkbox" name="access" value="${id}" data-change="supporterToggle" ${access.includes(id) ? 'checked' : ''} aria-label="${esc(label)}"><span></span></label>
      <span class="body"><span class="title" style="display:block">${esc(label)}</span><span class="sub" style="display:block">${esc(hint)}</span></span></li>`;
  return `<ul class="rows sup-access">${SECTIONS.filter(([id]) => can.includes(id)).map(row).join('')}</ul>
    ${can.includes('weight') ? '' : '<p class="muted" style="font-size:var(--text-xs)">Weight isn’t offered because “Weight check” is off for you.</p>'}`;
}
const NEVER = 'Never shared: what you eat, your weight itself, your diary, your health answers.';
/** Under the switches: what happened to the last change, and the way out. */
const SAVED_ROW = `<p class="sup-saved muted" role="status" aria-live="polite">Changes are saved as you switch.</p>
      <button type="button" class="btn primary block" data-action="sheetClose" data-done>Done</button>`;

/** Your default: what every new supporter starts with. */
function defaultSheetHtml(state) {
  const n = share.supportersList().length;
  return `<div class="sheet-head"><div><div class="over">New supporters</div><h2>What they start with</h2></div><button class="icon-btn" data-action="sheetClose" aria-label="Close">${icon('x')}</button></div>
    <p class="muted" style="margin-top:0;font-size:var(--text-sm)">Everyone who joins through your link starts with exactly this, and sees it straight away. After that you can switch things off — or on — for one person.${n ? ` It doesn’t change what the ${n === 1 ? 'person' : `${n} people`} already supporting you ${n === 1 ? 'sees' : 'see'}.` : ''}</p>
    <form data-form="supporterDefaultSave">
      ${switchesHtml(state, share.defaultAccessList())}
      <p class="muted" style="font-size:var(--text-xs)">Supporters always see the activities you mark <strong>Open to friends</strong>, and can send you a cheer. ${NEVER}</p>
      ${SAVED_ROW}
    </form>`;
}

function sheetHtml(state, s) {
  const name = esc(s.name);
  const asDefault = sameSet(share.shareable(state).filter((id) => s.access.includes(id)), defaultNow(state));
  return `<div class="sheet-head"><div><div class="over">Your supporter</div><h2>${name}</h2></div><button class="icon-btn" data-action="sheetClose" aria-label="Close">${icon('x')}</button></div>
    <p class="muted" style="margin-top:0;font-size:var(--text-sm)">Choose what ${name} can see. Switch something off and it’s gone for ${name} — nobody else is affected.</p>
    <form data-form="supporterSave" data-id="${s.id}">
      ${switchesHtml(state, s.access)}
      <p class="muted" style="font-size:var(--text-xs)">${name} always sees the activities you mark <strong>Open to friends</strong>, and can send you a cheer. ${NEVER}</p>
      ${SAVED_ROW}
    </form>
    <div class="row" style="gap:8px;flex-wrap:wrap;margin-top:10px"><button class="btn ghost small" data-action="supporterUseDefault" data-id="${s.id}" ${asDefault ? 'hidden' : ''}>Set to my default</button><button class="btn ghost danger small" data-action="supporterRemove" data-id="${s.id}">Remove ${name}</button></div>`;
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
    const rows = list.map((s) => `<li><button class="you-row sup-row" data-action="supporterOpen" data-id="${s.id}"><span class="sup-avatar small" aria-hidden="true">${initial(s.name)}</span><span class="grow"><strong>${esc(s.name)}${s.access.length ? '' : ' <span class="tag warm">Choose</span>'}</strong><small>${esc(seesText(state, s))}${since(s.at) ? ` · since ${esc(since(s.at))}` : ''}</small></span>${icon('chevron')}</button></li>`).join('');
    const byDefault = partsText(state, share.defaultAccessList());
    const sees = !state.share?.id ? ''
      : `<h2 class="you-h">New supporters</h2>
        <ul class="you-list sup-people"><li><button class="you-row sup-row" data-action="supporterDefaultOpen"><span class="you-ico" aria-hidden="true">${icon('settings')}</span><span class="grow"><strong>What they start with</strong><small>${byDefault ? `Your ${esc(byDefault)}` : 'Only the activities you open to friends — tap to choose'}</small></span>${icon('chevron')}</button></li></ul>
        <p class="muted" style="font-size:var(--text-xs);margin:8px 6px 0">Your default: everyone who joins through your link starts with this. Then switch things off for one person below.</p>`;
    const people = !state.share?.id ? ''
      : list.length ? `<h2 class="you-h">Who supports you</h2><ul class="you-list sup-people">${rows}</ul>
          <p class="muted" style="font-size:var(--text-xs);margin:8px 6px 0">Tap someone to change what they see, or to remove them.</p>`
        : `<div class="card empty-state">${icon('user')}<strong>No supporters yet</strong>When someone joins through your link, they show up here, starting with your default.</div>`;
    return `${head}${linkCard(state)}${sees}${people}
      ${state.profile?.demo && state.share?.id ? '<div class="notice info">' + icon('info') + '<div>You’re exploring with demo data, which isn’t shown to supporters. Start your own plan and your real progress is.</div></div>' : ''}
      <a class="you-row sup-row guide-row card tight" href="#/how-to-support"><span class="you-ico" aria-hidden="true">💬</span><span class="grow"><strong>How to support</strong><small>The guide your supporters get: what to say, what to leave unsaid</small></span>${icon('chevron')}</a>
      <div class="card flat" style="font-size:var(--text-sm)"><strong>How it works</strong>
        <ul class="sup-how"><li>A supporter makes a free account with their email, then follows your link.</li><li>They start with your default, plus the activities you open to friends.</li><li>Switch things off (or on) for one person whenever you like. Changing the default later only matters for people who join after that.</li><li>Your phone only sends the parts someone may see. Take it back and it’s gone for them.</li></ul></div>`;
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
    /**
     * A switch was flipped, in the default's sheet or in one person's: save it now. Saves run one after
     * another with the switches as they were at each flip, so the last position is what is kept — also
     * when the sheet is closed straight away.
     */
    supporterToggle(el, ev, ctx) {
      const form = el.closest('form');
      const forDefault = form.dataset.form === 'supporterDefaultSave';
      const id = Number(form.dataset.id);
      const access = [...form.querySelectorAll('input[name=access]:checked')].map((i) => i.value);
      const status = form.querySelector('.sup-saved');
      const say = (text) => status?.isConnected && (status.textContent = text);
      pending++;
      say('Saving…');
      saving = saving.then(async () => {
        try {
          if (forDefault) await share.setDefaultAccess(ctx, access);
          else await share.setSupporterAccess(ctx, id, access);
          pending--;
          if (!pending) say(forDefault ? 'Saved — every new supporter starts with this.' : access.length ? 'Saved.' : 'Saved — only the activities you open to friends.');
          // "Set to my default" is there only while this person differs from it.
          const use = form.isConnected && !forDefault ? form.parentElement.querySelector('[data-action=supporterUseDefault]') : null;
          if (use && !pending) use.hidden = sameSet(access, defaultNow(ctx.state));
        } catch (e) {
          pending--;
          ctx.toast('Couldn’t save — check your connection and try again.');
          say('Not saved — you may be offline.');
          // The switches go back to what is actually kept.
          const kept = forDefault ? share.defaultAccessList() : share.supportersList().find((x) => x.id === id)?.access || [];
          if (form.isConnected && !pending) for (const i of form.querySelectorAll('input[name=access]')) i.checked = kept.includes(i.value);
        }
        ctx.rerender(); // the list behind the sheet
      });
    },
    /** Give one person exactly what a new supporter would start with now. */
    supporterUseDefault(el, ev, ctx) {
      const form = el.parentElement.parentElement.querySelector('form[data-form=supporterSave]');
      if (!form) return;
      const now = defaultNow(ctx.state);
      for (const i of form.querySelectorAll('input[name=access]')) i.checked = now.includes(i.value);
      form.querySelector('input[name=access]')?.dispatchEvent(new Event('change', { bubbles: true })); // saved like any flip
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
