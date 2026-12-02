// "How to support": the guide a supporter reads — what to say, what to leave unsaid, how to help
// someone keep going (js/data/supportguide.js). Opened with the big button on a supporter's page;
// anyone with the address can read it, account or not. Opened from a person's page it knows who
// the messages are for, and "Send to Alex" puts one in the cheer box on that page.
import { esc, icon } from '../ui/dom.js';
import * as account from '../account.js';
import * as support from '../support.js';
import { GUIDE, GUIDE_TITLE, GUIDE_LEAD, SOURCES, SOURCES_NOTE } from '../data/supportguide.js';
import { setCheerDraft } from './support.js';

export const GUIDE_ROUTE = 'how-to-support';

/** Who the messages are for: the person whose page this was opened from, or the only person you support. */
function receiver(params) {
  const people = account.current() ? support.list() || [] : [];
  return people.find((p) => p.id === params[0]) || (!params[0] && people.length === 1 ? people[0] : null);
}

const lead = (b, t) => `${b ? `<strong>${esc(b)}</strong> ` : ''}${esc(t)}`;

function blockHtml(b, to) {
  if (b.p) return `<p>${esc(b.p)}</p>`;
  if (b.quote) return `<blockquote class="guide-quote">“${esc(b.quote)}”</blockquote>`;
  if (b.list) return `<ul class="guide-list">${b.list.map(([h, t]) => `<li>${lead(h, t)}</li>`).join('')}</ul>`;
  if (b.say != null) return `${b.say ? `<h3>${esc(b.say)}</h3>` : ''}<ul class="guide-say">${b.lines.map((l) => `<li>“${esc(l)}”</li>`).join('')}</ul>`;
  if (b.swaps) {
    return `<ul class="guide-swaps">${b.swaps.map(([dont, why, tryThis]) => `<li>
      <div class="gs-dont"><span class="gs-tag">Don’t say</span>${esc(dont)}</div>
      <p class="gs-why">${esc(why)}</p>
      <div class="gs-try"><span class="gs-tag">Try instead</span>${esc(tryThis)}</div></li>`).join('')}</ul>`;
  }
  if (b.send) {
    // One tap puts a message in the cheer box of the person it is for; with nobody to send it to, it is copied.
    const btn = (l) => (b.note ? '' : `<button type="button" class="btn small" data-action="guideCheer" data-m="${esc(l)}">${to ? `Send to ${esc(to.name)}` : 'Copy'}</button>`);
    return `<h3>${esc(b.send)}</h3><ul class="guide-send">${b.lines.map((l) => `<li><span class="grow">“${esc(l)}”${b.note ? ` <span class="muted">${esc(b.note)}</span>` : ''}</span>${btn(l)}</li>`).join('')}</ul>`;
  }
  return '';
}

export default {
  render(state, params = []) {
    const to = receiver(params);
    const home = account.current() || state.supporter ? '#/support' : '#/start';
    const top = state.profile ? '' : `<div class="topbar no-print sup-top"><a class="brand" href="${home}" aria-label="Habit Lab"><span class="logo">HL</span><span>Habit Lab</span></a></div>`;
    return `${top}<article class="sup-page guide">
      <button type="button" class="btn ghost small" data-action="guideBack" style="margin:0 0 6px;padding-left:2px">${icon('back')}Back</button>
      <header class="page-head"><div><div class="eyebrow">For supporters</div><h1>${esc(GUIDE_TITLE)}</h1></div></header>
      <p class="guide-lead">${esc(GUIDE_LEAD[0])}</p>
      <p class="muted">${esc(GUIDE_LEAD[1])}</p>
      <nav class="guide-toc" aria-label="In this guide">${GUIDE.map((s) => `<button type="button" class="qchip" data-action="guideJump" data-id="${s.id}">${esc(s.short)}</button>`).join('')}<button type="button" class="qchip" data-action="guideJump" data-id="sources">Sources</button></nav>
      ${GUIDE.map((s) => `<section class="card guide-sec" id="guide-${s.id}" tabindex="-1" aria-labelledby="guide-h-${s.id}"><h2 id="guide-h-${s.id}">${esc(s.title)}</h2>${s.blocks.map((b) => blockHtml(b, to)).join('')}</section>`).join('')}
      <section class="card flat guide-sec guide-src" id="guide-sources" tabindex="-1" aria-labelledby="guide-h-sources"><h2 id="guide-h-sources">What this is based on</h2>
        <p class="muted">${esc(SOURCES_NOTE)}</p>
        <ul class="guide-list">${SOURCES.map(([h, t, links]) => `<li>${lead(h, t)} <span class="guide-links">${links.map(([label, url]) => `<a href="${esc(url)}" target="_blank" rel="noopener noreferrer">${esc(label)}</a>`).join(' · ')}</span></li>`).join('')}</ul></section>
      <p class="footer-note">This guide is general information. It is not medical advice.</p>
    </article>`;
  },
  after(root, ctx) {
    // Who you support may not be loaded yet (the guide opened first): once it is, the buttons can say "Send to …".
    if (account.current() && !support.isFresh()) {
      support.load().then((changed) => changed && location.hash.startsWith(`#/${GUIDE_ROUTE}`) && ctx.rerender()).catch(() => {});
    }
  },
  actions: {
    guideJump(el) {
      const sec = document.getElementById(`guide-${el.dataset.id}`);
      if (!sec) return;
      sec.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' });
      sec.focus({ preventScroll: true });
    },
    guideBack(el, ev, ctx) {
      // Back to where you came from; opened straight from a link, there is nowhere to go back to.
      if (history.length > 1) history.back();
      else ctx.go(account.current() || ctx.state.supporter ? '#/support' : ctx.state.profile ? '#/supporters' : '#/start');
    },
    async guideCheer(el, ev, ctx, params = []) {
      const text = el.dataset.m || '';
      const to = receiver(location.hash.replace(/^#\/?/, '').split('/').slice(1));
      if (to) {
        setCheerDraft(to.id, text);
        return ctx.go(`#/support/${to.id}`);
      }
      try {
        await navigator.clipboard.writeText(text);
        ctx.toast('Copied — paste it into a message.');
      } catch (e) {
        ctx.toast('Couldn’t copy — press and hold the text to copy it.');
      }
    },
  },
};
