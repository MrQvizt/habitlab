// Progress: the home for everything long-term. A hub (journey, body levels, rewards, weekly
// check-in), past Body Wraps, consistency, activity and check-in history; then, at the bottom,
// your weight: the trend card, every weigh-in and waist.
import { html, esc, icon, fmtWeight, fmtDelta, weightNum, toKg, fmtDate } from '../ui/dom.js';
import { trendChart, barChart } from '../ui/charts.js';
import * as store from '../store.js';
import { trendSeries, recentRate, rateSpanText } from '../engine/trend.js';
import { weighFreq } from '../engine/weigh.js';
import { milestones, bmi, bmiCategory } from '../engine/calc.js';
import { addDays, weekStart, round, cmToIn, inToCm } from '../engine/util.js';
import { journey, nextStops } from '../engine/journey.js';
import { weekBody } from '../engine/body.js';
import { checkinDue } from './shared.js';
import { ring } from './wrap.js';

/** The long-term hub at the top of Progress. */
function hub(state, date, hide, weigh) {
  const p = state.profile;
  const u = p.units === 'imperial' ? 'imperial' : 'metric';
  const g = store.game(state);
  const lv = g.stats.body.levels;
  const w = weekBody(state, weekStart(date), { asOf: date, weighing: weigh });
  const bodyLevel = w.organs.reduce((a, o) => a + (lv[o.id]?.level || 1), 0);
  const j = journey(state, { today: date, trendKg: store.trendWeight(state) });
  const n = nextStops(j);
  hide = hide || !weigh; // the journey's weight stops need the scale, and the calorie plan behind its timeline
  const next = hide ? n.time : n.weight || n.time;
  const due = checkinDue(state, date);
  const lastCheck = state.checkins.length ? state.checkins[state.checkins.length - 1].date : null;
  const tile = (href, kicker, title, sub, extra = '', cls = '') => `<a class="hub-tile ${cls}" href="${href}"><span class="hub-k">${kicker}</span><strong>${title}</strong><span class="hub-s">${sub}</span>${extra}</a>`;
  return `<div class="hub-grid">
    ${tile('#/journey', `${icon('flag')} Journey`, p.phase === 'maintain' ? 'Keeping it off' : !hide && j.goalKg ? `${j.pct.toFixed(0)}% of the way` : 'The road ahead', next ? `Next: ${esc(next.title)}` : 'All stops reached', !hide && j.goalKg && p.phase !== 'maintain' ? `<span class="bar" style="margin-top:8px"><span style="width:${Math.max(2, j.pct).toFixed(1)}%"></span></span>` : '')}
    ${tile('#/body', '❤️ Your body', `Body level ${bodyLevel}`, `${w.closed}/${w.organs.length} rings closed this week`, `<span class="hub-rings">${w.organs.map((o) => ring(o.pct, o.color, { size: 22, stroke: 3.5 })).join('')}</span>`)}
    ${tile('#/rewards', `${icon('star')} Rewards`, `Level ${g.level} · ${esc(g.title)}`, `${g.streak}-day streak · ${g.badges.length} badges`)}
    ${tile('#/checkin', `${icon('calendar')} Weekly check-in`, due ? 'Ready now' : lastCheck ? 'Done for this week' : 'Your first one is coming', due ? 'Two minutes · +50 XP' : `${lastCheck ? `Last ${fmtDate(lastCheck, { day: 'numeric', month: 'short' })} · next` : 'Opens'} ${fmtDate(addDays(lastCheck || p.startDate, 7), { weekday: 'short', day: 'numeric', month: 'short' })}`, '', due ? 'due' : '')}
  </div>`;
}

/** The last few weeks' Body Wraps, so they can be opened again. */
function wrapsCard(state, date, weigh) {
  const start = state.profile.startDate;
  const weeks = [];
  for (let i = 1; i <= 4; i++) {
    const ws = addDays(weekStart(date), -7 * i);
    if (addDays(ws, 6) < start) break;
    weeks.push(ws);
  }
  if (!weeks.length) return '';
  return `<div class="section-head"><h2>Body Wraps</h2><a href="#/wrap/${weekStart(date)}">This week so far</a></div>
    <div class="card tight"><ul class="rows">${weeks.map((ws, i) => {
      const w = weekBody(state, ws, { weighing: weigh });
      const opened = state.wraps?.[ws];
      return `<li><a class="row nowrap wrap-row" href="#/wrap/${ws}"><span class="grow"><strong>Week of ${fmtDate(ws, { day: 'numeric', month: 'short' })}</strong><span class="sub">${w.earned.length} thank-you note${w.earned.length === 1 ? '' : 's'} · ${w.closed}/${w.organs.length} rings closed${opened || i > 0 ? '' : ' · <b style="color:var(--accent)">new · +30 XP</b>'}</span></span><span class="hub-rings">${w.organs.map((o) => ring(o.pct, o.color, { size: 20, stroke: 3.5 })).join('')}</span>${icon('chevron')}</a></li>`;
    }).join('')}</ul></div>`;
}

let range = '3m';
// The chart is folded away until you ask for it; once opened it stays open while you look around (changing the range redraws the card).
let chartOpen = false;
if (typeof document !== 'undefined') {
  document.addEventListener('toggle', (ev) => {
    if (ev.target.classList?.contains('w-chart')) chartOpen = ev.target.open;
  }, true);
}
const RANGES = [['1m', '1M', 30], ['3m', '3M', 91], ['6m', '6M', 182], ['all', 'All', 0]];

/** Where you are on the 5 → 7 → 10 → 15% road (from your starting weight). */
export function nextMilestone(state) {
  const p = state.profile;
  const trend = store.trendWeight(state);
  const ms = milestones(p.startWeightKg);
  return { ms, next: ms.find((m) => trend > m.weightKg) || null, done: ms.filter((m) => trend <= m.weightKg) };
}

/**
 * Change since you started, two ways: where your latest weigh-in puts you ("Now", or "Latest" when it
 * isn't today's), and where the smoothed trend does. One weigh-in moves the trend only a little, so
 * early on the two differ a lot — the first is the number you saw on the scale.
 */
function changeChips(state, date, { trend, conv, unit }) {
  const p = state.profile;
  const start = p.startWeightKg;
  const signed = (kg) => `${kg < 0 ? '−' : '+'}${conv(Math.abs(kg)).toFixed(1)} ${unit}`;
  const pctOf = (kg) => `${kg < 0 ? '−' : '+'}${Math.abs((kg / start) * 100).toFixed(1)}%`;
  const chips = [];
  const latest = state.weights[state.weights.length - 1];
  const now = latest ? latest.kg - start : 0;
  if (Math.abs(now) > 0.05) chips.push(`<span class="w-chip w-now ${now < 0 ? 'good' : ''}">${latest.date === date ? 'Now' : 'Latest'} ${signed(now)} · ${pctOf(now)}</span>`);
  const tr = trend - start;
  if (tr < -0.05) chips.push(`<span class="w-chip w-trend ${chips.length ? '' : 'good'}">Trend ${signed(tr)} · ${pctOf(tr)}</span>`);
  if (!chips.length) chips.push(`<span class="w-chip">Since ${fmtDate(p.startDate, { day: 'numeric', month: 'short' })}</span>`);
  return chips.join('');
}

/** Your weight, at the bottom of Progress: trend weight, change, one-tap weigh-in and milestones, with the chart folded away under them. */
function weightHero(state, date) {
  const p = state.profile;
  const u = p.units === 'imperial' ? 'imperial' : 'metric';
  const conv = (kg) => weightNum(kg, u);
  const unit = u === 'imperial' ? 'lb' : 'kg';
  const series = trendSeries(state.weights);
  const days = RANGES.find((r) => r[0] === range)?.[2] || 0;
  const shown = days ? series.filter((x) => x.date > addDays(date, -days)) : series;
  const trend = store.trendWeight(state);
  const pace = recentRate(state.weights, date); // the last 3 weeks, or 6 when you weigh too seldom for 3
  const rate = pace?.rate ?? null;
  const todays = state.weights.find((w) => w.date === date);
  const maintain = p.phase === 'maintain' && state.maintainKg;
  const { ms, next, done } = nextMilestone(state);
  // Projection to the next milestone at your current pace (only when you're heading there and it's within half a year).
  let projection = null;
  let eta = '';
  if (!maintain && next && rate != null && rate < -0.05) {
    const weeks = (trend - next.weightKg) / -rate;
    if (weeks <= 26) {
      const d = Math.max(7, Math.round(weeks * 7));
      const when = addDays(date, d);
      eta = new Date(when + 'T12:00').toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
      projection = { days: shown.length > 1 ? Math.min(d, Math.max(14, Math.round(shown.length * 0.6))) : d, toKg: next.weightKg, label: eta };
      if (projection.days < d) projection.toKg = trend + rate * (projection.days / 7);
    }
  }
  const target = maintain ? null : next ? { kg: next.weightKg, label: `−${next.pct}% · ${conv(next.weightKg).toFixed(1)}` } : null;
  const band = maintain ? { lo: state.maintainKg - 2, hi: state.maintainKg + 2 } : null;
  const narrow = typeof window !== 'undefined' && window.innerWidth < 600;
  // How often you've weighed in: days out of the last 28 weighing daily; a plain count over 4 weeks (weekly) or 3 months (monthly).
  const freq = weighFreq(state);
  const daily = freq === 'daily';
  const weighed = state.weights.filter((w) => w.date > addDays(date, freq === 'monthly' ? -91 : -28)).length;
  const rateText = rate == null ? '–' : Math.abs(rate) < 0.05 ? 'Steady' : `${rate < 0 ? '−' : '+'}${conv(Math.abs(rate)).toFixed(1)}`;
  return `<section class="card w-hero" aria-label="Weight">
    <div class="w-top"><div>
      <div class="eyebrow">Trend weight</div>
      <div class="w-big">${conv(trend).toFixed(1)}<small>${unit}</small></div>
      <div class="w-sub">${changeChips(state, date, { trend, conv, unit })}${maintain ? `<span class="w-chip">Keeping within ${conv(state.maintainKg - 2).toFixed(0)}–${conv(state.maintainKg + 2).toFixed(0)}</span>` : ''}</div>
    </div>
    <button class="w-weigh ${todays ? 'done' : ''}" data-action="openWeigh">${icon(todays ? 'check' : 'scale')}<span>${todays ? conv(todays.kg).toFixed(1) : 'Weigh in'}</span></button></div>
    <div class="w-tiles">
      <div class="w-tile"><b>${rateText}</b><span>${rate == null ? 'a week (need more weigh-ins)' : `${unit} a week, ${rateSpanText(pace.weeks)}`}</span></div>
      <div class="w-tile"><b>${next ? `${conv(Math.max(0, trend - next.weightKg)).toFixed(1)} ${unit}` : '🎉'}</b><span>${next ? `to −${next.pct}%${eta ? ` · ~${eta}` : ''}` : 'every milestone reached'}</span></div>
      <div class="w-tile"><b>${daily ? `${weighed}/28` : weighed}</b><span>${daily ? 'days weighed' : `weigh-ins, last ${freq === 'monthly' ? '3 months' : '4 weeks'}`}</span></div>
    </div>
    ${maintain ? '' : `<div class="ms-strip">${ms.map((m) => `<div class="ms ${done.includes(m) ? 'done' : m === next ? 'next' : ''}"><b>${done.includes(m) ? '✓ ' : ''}${m.pct}%</b><span>${conv(m.weightKg).toFixed(1)}</span></div>`).join('')}</div>
    <p class="ms-info">${esc((next || ms[ms.length - 1]).info)}</p>`}
    <details class="w-chart" ${chartOpen ? 'open' : ''}><summary>${icon('progress')}<span class="grow">Weight chart</span>${icon('chevron')}</summary>
      <div class="w-ranges" role="tablist" aria-label="Chart range">${RANGES.map(([k, l]) => `<button role="tab" class="${range === k ? 'on' : ''}" aria-selected="${range === k}" data-action="range" data-value="${k}">${l}</button>`).join('')}</div>
      ${trendChart(shown, { target, projection, band, conv, unitLabel: unit, width: narrow ? 360 : 640, height: narrow ? 210 : 240 })}
      <p class="muted" style="font-size:var(--text-xs);margin:6px 2px 0">Dots are ${daily ? 'daily' : 'your'} weigh-ins; the line is the smoothed trend — water and salt move a single day by 1–2 kg.</p>
    </details>
    <p class="muted" style="font-size:var(--text-xs);margin:8px 2px 0">BMI ${bmi(trend, p.heightCm).toFixed(1)} (${bmiCategory(bmi(trend, p.heightCm))}); waist and how you feel count too. <a href="#/journey">Your journey</a></p>
  </section>`;
}

export default {
  render(state) {
    const date = store.today();
    const p = state.profile;
    const u = p.units === 'imperial' ? 'imperial' : 'metric';
    const hide = store.habitsOnly(state); // no calorie numbers
    const weigh = store.weighing(state); // weigh-ins, the chart, milestones
    const series = trendSeries(state.weights);
    const conv = (kg) => weightNum(kg, u);
    const narrow = typeof window !== 'undefined' && window.innerWidth < 600;

    // Activity minutes per week (last 8 weeks)
    const wk = weekStart(date);
    const weeks = Array.from({ length: 8 }, (_, i) => addDays(wk, -7 * (7 - i)));
    const mins = weeks.map((w) => {
      let m = 0;
      for (let d = 0; d < 7; d++) for (const x of state.workouts.log[addDays(w, d)] || []) m += x.minutes || 0;
      return { label: `${Number(w.slice(8))}/${Number(w.slice(5, 7))}`, value: m };
    });
    const loggedDays = Object.keys(state.mealLog).filter((d) => d > addDays(date, -28) && Object.keys(state.mealLog[d]).length).length;
    const weighDays = state.weights.filter((w) => w.date > addDays(date, -28)).length;

    return html`<header class="page-head"><div><div class="eyebrow">Since ${fmtDate(p.startDate, { day: 'numeric', month: 'short' })}</div><h1>Progress</h1></div></header>
      ${hub(state, date, hide, weigh)}
      ${wrapsCard(state, date, weigh)}
      <div class="grid two">
        <div class="card"><h2>Consistency (last 28 days)</h2>
          <div class="stats" style="grid-template-columns:1fr 1fr">
            ${weigh ? `<div class="stat"><span class="v">${weighDays}</span><span class="l">days weighed</span></div>` : ''}
            <div class="stat"><span class="v">${loggedDays}</span><span class="l">days with meals logged</span></div>
          </div>
          <p class="muted" style="font-size:.86rem;margin-top:8px">Logging often — even roughly — is one of the strongest predictors of success. These numbers matter more than the scale.</p></div>
        <div class="card"><h2>Active minutes per week</h2>${barChart(mins, { target: 150, unit: ' min', width: narrow ? 360 : 640, height: narrow ? 190 : 180 })}</div>
      </div>
      <div class="card"><div class="card-head"><h2>Check-in history</h2>${checkinDue(state, date) ? `<a class="btn small primary" href="#/checkin">Do this week’s</a>` : ''}</div>${state.checkins.length ? `<table class="simple"><tr><th>Date</th><th>Rate</th><th>Changes</th></tr>${state.checkins.slice().reverse().map((c) => `<tr><td>${fmtDate(c.date)}</td><td>${c.rate == null || !weigh ? '–' : fmtDelta(c.rate, u, 2) + '/wk'}</td><td style="font-size:.86rem">${esc(describe(c.applied, hide))}</td></tr>`).join('')}</table>` : '<p class="muted">Your weekly check-ins will appear here.</p>'}</div>
      ${weigh ? weightHero(state, date) : ''}
      ${!weigh ? '' : `<div class="grid two">
        <details class="card"><summary style="cursor:pointer"><strong>All weigh-ins</strong> <span class="muted">· ${state.weights.length}</span></summary>
          <button class="btn small tonal" data-action="openWeigh" data-pick-date="1" style="margin:10px 0">${icon('plus')}Add a past one</button>
          ${weighTable(series.filter((s) => s.kg != null).reverse(), u)}</details>
        <div class="card"><div class="card-head"><h2>Waist</h2><button class="btn small tonal" data-action="openWaist">${icon('plus')}Add</button></div><p class="muted" style="font-size:var(--text-sm);margin-top:-4px">Often drops even when the scale stalls.</p>
          ${(state.waist || []).length ? `<table class="simple">${(state.waist || []).slice(-5).reverse().map((w) => `<tr><td>${fmtDate(w.date)}</td><td class="right num">${u === 'imperial' ? `${round(cmToIn(w.cm), 0.5)} in` : `${w.cm} cm`}</td></tr>`).join('')}</table>` : '<p class="muted" style="font-size:var(--text-sm)">No measurements yet.</p>'}</div>
      </div>`}
      <a class="card learn-link" href="#/learn">${icon('learn')}<span class="grow"><strong>The evidence</strong><span class="sub">The research behind every feature, in plain language</span></span>${icon('chevron')}</a>`;
  },
  actions: {
    range(el, ev, ctx) {
      range = el.dataset.value;
      ctx.rerender();
    },
    addWeight(form, ev, ctx, data) {
      const u = ctx.state.profile.units === 'imperial' ? 'imperial' : 'metric';
      const kg = toKg(Number(data.w), u);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(data.date || '') || data.date > store.today()) return ctx.toast('Please pick a date (today or earlier).');
      if (!(kg > 30 && kg < 400)) return ctx.toast('Please check that number.');
      ctx.update((st) => {
        st.weights = st.weights.filter((w) => w.date !== data.date).concat({ date: data.date, kg: round(kg, 0.01) }).sort((a, b) => (a.date < b.date ? -1 : 1));
        return st;
      });
    },
    delWeight(el, ev, ctx) {
      if (ctx.state.weights.length <= 1) return ctx.toast('Keep at least one weigh-in.');
      ctx.undoable('Weigh-in deleted', (st) => {
        st.weights = st.weights.filter((w) => w.date !== el.dataset.date);
        return st;
      });
    },
    addWaist(form, ev, ctx, data) {
      const u = ctx.state.profile.units === 'imperial' ? 'imperial' : 'metric';
      const v = Number(data.v);
      if (!(v > 20)) return;
      const cm = u === 'imperial' ? round(inToCm(v), 0.5) : v;
      const date = store.today();
      ctx.update((st) => {
        st.waist = (st.waist || []).filter((w) => w.date !== date).concat({ date, cm });
        return st;
      });
    },
  },
};

function weighTable(rows, u) {
  const row = (s) => `<tr><td>${fmtDate(s.date)}</td><td class="right num">${fmtWeight(s.kg, u)}</td><td class="right muted num">${fmtWeight(s.trend, u)}</td><td class="right" style="width:44px"><button class="icon-btn" data-action="delWeight" data-date="${s.date}" aria-label="Delete weigh-in on ${fmtDate(s.date)}">${icon('trash')}</button></td></tr>`;
  if (!rows.length) return '<p class="muted">No weigh-ins yet.</p>';
  return `<table class="simple"><tr><th>Date</th><th class="right">Weight</th><th class="right">Trend</th><th><span class="sr-only">Delete</span></th></tr>${rows.slice(0, 5).map(row).join('')}</table>
    ${rows.length > 5 ? `<details><summary class="btn small ghost" style="list-style:none;margin-top:6px">Show all ${rows.length}</summary><table class="simple">${rows.slice(5).map(row).join('')}</table></details>` : ''}`;
}

function describe(applied = [], hide) {
  if (!applied.length) return 'No changes';
  return applied
    .map((a) => {
      if (a.type === 'kcal') return hide ? 'Plan adjusted' : `${a.delta > 0 ? '+' : ''}${a.delta} kcal/day`;
      if (a.type === 'tdee') return 'Energy estimate learned';
      if (a.type === 'steps') return 'Step goal +500';
      if (a.type === 'cardio') return `+${a.delta} activity min/week`;
      if (a.type === 'phase') return 'Switched to maintenance';
      if (a.type === 'break') return `${a.weeks}-week maintenance phase`;
      if (a.type === 'prefs') return 'Meal plan settings';
      if (a.type === 'flag') return 'Extra support';
      if (a.type === 'safety') return 'Habits-only mode';
      if (a.type === 'habit-suggest') return 'Habit suggested';
      return a.type;
    })
    .join(', ');
}
