// Diary: your journey in your own words. Write whenever you like (＋ → Diary, or here); what you answer
// to the three evening questions (Plan tomorrow, step 1) is kept here too, day by day, newest first.
// Putting a day into words helps people make sense of it (expressive writing: small but reliable
// benefits across many trials — see the Learn card "Three questions in the evening").
import { esc, icon, fmtDate } from '../ui/dom.js';
import * as store from '../store.js';
import * as account from '../account.js';
import { openSheet, closeSheet } from '../ui/sheet.js';
import { habitById } from '../engine/habits.js';
import { diaryDays, dayText, MISS_REASONS, DIARY_MAX_CHARS, DIARY_MAX_ENTRIES } from '../engine/diary.js';

const FACES = ['', '😣', '😕', '😐', '🙂', '😄'];
const FACE_WORD = ['', 'A hard day', 'A meh day', 'An okay day', 'A good day', 'A great day'];
const PAGE = 14; // days shown at first, and added by "Show earlier days"
let shown = PAGE;

const dayTitle = (date, today) => (date === today ? 'Today' : fmtDate(date, { weekday: 'long', day: 'numeric', month: 'long' }));
const nowHHMM = () => {
  const d = new Date();
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
};
const newId = () => `d${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`;

function writeSheet(state, id = '') {
  const e = id ? (state.diary || []).find((x) => x.id === id) : null;
  return `<div class="sheet-head"><div><div class="over">Diary${e ? ` · ${esc(dayTitle(e.date, store.today()))}` : ''}</div><h2>${e ? 'Edit your entry' : 'Write in your diary'}</h2></div><button class="icon-btn" data-action="sheetClose" aria-label="Close">${icon('x')}</button></div>
    <form data-form="diarySave" data-id="${esc(e?.id || '')}" class="diary-write">
      <label class="field"><span>${e ? 'Your entry' : 'How is it going? <span class="hint">A win, a wobble, a thought — your journey in your own words.</span>'}</span>
        <textarea name="text" rows="6" maxlength="${DIARY_MAX_CHARS}" required placeholder="e.g. Third week. The evenings are still the hard part, but today I went for a walk instead.">${esc(e?.text || '')}</textarea></label>
      <div class="row" style="gap:8px;margin-top:12px;flex-wrap:nowrap"><button class="btn primary large grow">Save</button>${e ? `<button type="button" class="btn ghost danger" data-action="diaryDelete" data-id="${esc(e.id)}">Delete</button>` : ''}</div>
      <p class="muted" style="font-size:var(--text-sm);margin:10px 0 0">Only you see this. It is kept with the rest of your data${account.current() ? ', on this device and in your account' : ' on this device'}.</p>
    </form>`;
}

function dayCard(state, d, today) {
  const why = (reason) => (MISS_REASONS[reason] ? ` (${MISS_REASONS[reason].replace(/^(?!I\b)./, (c) => c.toLowerCase())})` : '');
  const missed = d.missed.map((m) => `${habitById(m.id)?.title || 'A habit'}${why(m.reason)}`);
  const canShare = d.answers.length || d.entries.length || d.note;
  return `<article class="card diary-day" data-date="${d.date}">
      <div class="diary-day-head">${d.rate ? `<span class="diary-face" role="img" aria-label="${FACE_WORD[d.rate]}">${FACES[d.rate]}</span>` : ''}<h2>${esc(dayTitle(d.date, today))}</h2>
        ${canShare ? `<button class="btn small ghost" data-action="diaryShare" data-date="${d.date}" aria-label="Share ${esc(dayTitle(d.date, today))}">${icon('share')}Share</button>` : ''}</div>
      ${d.answers.length || d.note ? `<dl class="diary-qa">${d.answers.map((a) => `<dt>${esc(a.q)}</dt><dd>${esc(a.text)}</dd>`).join('')}${d.note ? `<dt>A note on the day</dt><dd>${esc(d.note)}</dd>` : ''}</dl>` : ''}
      ${missed.length ? `<p class="diary-missed">Not today: ${esc(missed.join(' · '))}</p>` : ''}
      ${d.entries.map((e) => `<div class="diary-entry"><div class="diary-entry-meta"><span>${e.time ? esc(e.time) : 'Diary'}</span><button class="btn small ghost" data-action="diaryWrite" data-id="${esc(e.id)}" aria-label="Edit entry${e.time ? ` from ${esc(e.time)}` : ''}">Edit</button></div><p>${esc(e.text)}</p></div>`).join('')}
    </article>`;
}

/** Shared with the ＋ sheet and the You page: writing, editing, deleting and sharing work from any screen. */
export const diaryActions = {
  diaryWrite(el, ev, ctx) {
    openSheet(writeSheet(ctx.state, el?.dataset?.id || ''), { label: 'Diary entry' });
    setTimeout(() => document.querySelector('.sheet textarea[name=text]')?.focus(), 60);
  },
  diarySave(form, ev, ctx, data) {
    const text = String(data.text || '').trim().slice(0, DIARY_MAX_CHARS);
    if (!text) return;
    const id = form.dataset.id;
    closeSheet();
    ctx.update((st) => {
      const list = Array.isArray(st.diary) ? st.diary : [];
      st.diary = id && list.some((e) => e.id === id) ? list.map((e) => (e.id === id ? { ...e, text } : e)) : [...list, { id: newId(), date: store.today(), time: nowHHMM(), text }].slice(-DIARY_MAX_ENTRIES);
      return st;
    }, { quiet: true });
    const onDiary = /^#\/diary\b/.test(location.hash);
    ctx.toast(id ? 'Entry saved' : 'Saved to your diary', onDiary ? {} : { action: { label: 'Open', run: () => ctx.go('#/diary') } });
  },
  diaryDelete(el, ev, ctx) {
    const id = el.dataset.id;
    closeSheet();
    ctx.undoable('Entry deleted', (st) => {
      st.diary = (st.diary || []).filter((e) => e.id !== id);
      return st;
    });
  },
  /** Share one day in your own words: your phone's share sheet where there is one, otherwise copied to paste anywhere. */
  async diaryShare(el, ev, ctx) {
    const d = diaryDays(ctx.state).find((x) => x.date === el.dataset.date);
    if (!d) return;
    const text = dayText(d, fmtDate(d.date, { weekday: 'long', day: 'numeric', month: 'long' }));
    try {
      if (navigator.share) return void (await navigator.share({ text }));
      await navigator.clipboard.writeText(text);
      ctx.toast('Copied. Paste it wherever you want to share it.');
    } catch (e) {
      if (e?.name !== 'AbortError') ctx.toast('Couldn’t share from here.');
    }
  },
};

export default {
  render(state) {
    const today = store.today();
    const days = diaryDays(state);
    const r = state.reflect?.[today] || {};
    const answered = !!(r.good || r.proud || r.hope);
    return `<header class="page-head"><div><div class="eyebrow">Your journey in your own words</div><h1>Diary</h1></div><button class="btn small primary" data-action="diaryWrite">${icon('plus')}Write</button></header>
      ${answered ? '' : `<a class="notice ok" href="#/plan/today" style="text-decoration:none;align-items:center">${icon('moon')}<div class="grow"><strong>Three questions to end the day</strong> · what went well, what you’re proud of, what you’re looking forward to</div>${icon('chevron')}</a>`}
      ${days.length ? days.slice(0, shown).map((d) => dayCard(state, d, today)).join('') : `<div class="card empty-state">${icon('learn')}<strong>Nothing written yet</strong>Write a few lines whenever you like. Your answers to the evening questions land here too.</div>`}
      ${days.length > shown ? `<button class="btn block" data-action="diaryMore">Show earlier days</button>` : ''}
      <p class="footer-note">Putting a day into words helps to make sense of it. <a href="#/learn/reflect">The evidence</a></p>`;
  },
  actions: {
    diaryMore(el, ev, ctx) {
      shown += PAGE;
      ctx.rerender();
    },
  },
};

/** Opening the diary from elsewhere starts at the newest days again. */
export function resetDiary() {
  shown = PAGE;
}
