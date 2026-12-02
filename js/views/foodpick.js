// Food picker: search ~4,000 foods (yours first), set how much, add sides, build a meal you had out
// (a salad or poke bowl, a plate with sides, sushi, a burrito, a burger…), create your own food and
// save a combination as one of your meals. Used by "Something else" on a planned meal and by
// "Add something you ate".
//
// How much: every picked food has a count in halves (½, 1, 1½, 2 …) of a household unit — 1 fruit,
// 1 slice, a plate — and, next to it, its weight in grams, which can be typed over. The two move
// together: 1½ kiwis shows 105 g; typing 90 g shows "≈ 1.3".
import { esc, icon, fmtNum } from '../ui/dom.js';
import { FOOD_CATS, FOOD_COUNT, searchFoods, totalOf, describe, foodById, foodOf, nutritionOf, gramsOf, ownFoods, newFoodId } from '../data/fooddb.js';
import { TEMPLATES, templateById, matchTemplates, stepsOf, buildFood } from '../data/builder.js';
import { updateSheet } from '../ui/sheet.js';

let items = [];
let rerender = null;
let query = '';
let mode = ''; // '' | 'build' | 'create'
let tplId = '';
let picks = {};
let manage = false;

/** Start a fresh pick; `redraw` re-renders the sheet that hosts the picker. */
export function startPick(redraw) {
  items = [];
  rerender = redraw;
  query = '';
  mode = '';
  picks = {};
  manage = false;
}

export const picked = () => items.slice();
const show1 = (x) => Math.round(x);

// ---------- How much ----------
/** The household unit an item is counted in; for an amount typed in grams, the one it was counted in before. */
const unitOf = (it, x) => (x?.units ? x.units[it.u === 'g' ? Number(it.b) || 0 : Number(it.u) || 0] || x.units[0] : null);
/** How many of that unit: 1.5 (fruit). From a typed weight it is worked out: 90 g of a 70 g kiwi is 1.3. */
function countOf(it, x = foodOf(it)) {
  const n = Number(it.n) || 0;
  if (it.u !== 'g') return n;
  const g = unitOf(it, x)?.[1];
  return g ? n / g : 0;
}
/** "1.5", or "≈ 1.3" when the weight isn't a round number of halves. */
function countText(c) {
  const half = Math.round(c * 2) / 2;
  return half > 0 && Math.abs(c - half) < 0.02 ? String(half) : `≈ ${Math.round(c * 10) / 10}`;
}
/** "about 70 g" / "250 ml" for a search hit — unless its portion already says the weight. */
const weightText = (x) => (!x.g || /\d\s?(g|ml)\b/.test(x.portion) ? '' : `${x.approx ? 'about ' : ''}${show1(x.g)} ${x.ml ? 'ml' : 'g'}`);

// ---------- Search ----------
const hitRow = (x, show) => `<li><button type="button" class="food-hit" data-action="foodAdd" data-id="${esc(x.id)}"><span class="grow"><strong>${esc(x.name)}</strong><small>${esc(x.portion)}${weightText(x) ? ` · ${weightText(x)}` : ''}${show ? ` · ${fmtNum(x.kcal)} kcal · ${show1(x.p)} g protein` : ''}${x.src === 'own' ? ' · yours' : ''}</small></span><span class="food-plus" aria-hidden="true">${icon('plus')}</span></button></li>`;
const tplRow = (t) => `<li><button type="button" class="food-hit food-build" data-action="foodMode" data-m="build" data-t="${t.id}"><span class="ql-emoji" aria-hidden="true">${t.emoji}</span><span class="grow"><strong>Build it: ${esc(t.name)}</strong><small>Pick the parts you had — we add it up</small></span>${icon('chevron')}</button></li>`;

function resultsHtml(q, show) {
  if (!q.trim()) return '';
  const tpls = matchTemplates(q).map(tplRow).join('');
  const hits = searchFoods(q);
  // No food by that name: offer to create it (a kind of meal to build may still match one of the words).
  if (!hits.length) return `${tpls}<li class="food-none"><span class="muted">Nothing called “${esc(q)}”.</span> <button type="button" class="btn small" data-action="foodMode" data-m="create">${icon('plus')}Create it</button></li>`;
  return tpls + hits.map((x) => hitRow(x, show)).join('');
}

// Live search and gram typing without re-rendering the sheet (keeps the keyboard open).
document.addEventListener('input', (ev) => {
  const t = ev.target;
  if (t.matches?.('[data-food-search]')) {
    query = t.value;
    const box = t.closest('.food-picker');
    const list = box?.querySelector('.food-results');
    if (list) list.innerHTML = resultsHtml(t.value, t.dataset.show === '1');
    const quick = box?.querySelector('.food-quick');
    if (quick) quick.hidden = !!t.value.trim();
  }
  if (t.matches?.('[data-food-grams]')) {
    // A weight typed over the count: the item is that many grams now, and the count follows ("≈ 1.3").
    const it = items[Number(t.dataset.i)];
    if (!it) return;
    if (it.u !== 'g') {
      it.b = Number(it.u) || 0;
      it.u = 'g';
    }
    it.n = Math.max(0, Math.min(5000, Math.round(Number(t.value) || 0)));
    const box = t.closest('.food-picker');
    const n = box?.querySelector(`[data-fi-n="${t.dataset.i}"]`);
    if (n) n.textContent = countText(countOf(it));
    const eq = box?.querySelector(`[data-fi-eq="${t.dataset.i}"]`);
    if (eq) eq.textContent = '=';
    paintTotals(box, t.dataset.show === '1');
  }
});

function paintTotals(box, show) {
  if (!box) return;
  items.forEach((it, i) => {
    const el = box.querySelector(`[data-fi-kcal="${i}"]`);
    if (el) el.textContent = itemMeta(it, show);
  });
  const t = totalOf(items);
  const tot = box.querySelector('.food-total');
  if (tot) tot.innerHTML = totalHtml(t);
  const kcal = box.closest('form')?.querySelector('input[name=kcal]');
  if (kcal) kcal.value = t.kcal;
}

const totalHtml = (t) => `<strong>${fmtNum(t.kcal)} kcal</strong> · ${t.p} g protein · ${t.fib} g fibre · ${t.c} g carbs · ${t.f} g fat`;
function itemMeta(it, show) {
  if (!show) return '';
  const v = nutritionOf(it);
  const fib = Math.round(v.fib * 10) / 10;
  return `${fmtNum(Math.round(v.kcal))} kcal · ${show1(v.p)} g protein${fib >= 0.5 ? ` · ${fib >= 10 ? Math.round(fib) : fib} g fibre` : ''}`;
}

// ---------- What you picked ----------
function itemHtml(it, i, show) {
  const x = foodOf(it);
  if (!x) return '';
  const unit = unitOf(it, x);
  const cur = x.units ? x.units.indexOf(unit) : 0;
  // Which unit to count in — only when there is a choice (1 fruit / 1 cup, sliced …).
  const choices = x.units ? x.units.map(([label], u) => [label, u]).filter(([label]) => label !== '100 g') : [];
  const unitChips = choices.length > 1
    ? `<div class="fi-units" role="group" aria-label="Count ${esc(x.name)} in">${choices.map(([label, u]) => `<button type="button" class="fi-unit ${u === cur ? 'on' : ''}" data-action="foodUnit" data-i="${i}" data-u="${u}" aria-pressed="${u === cur}">${esc(label)}</button>`).join('')}</div>`
    : '';
  // "× 1 fruit" after the count; a bare "1" or "side" says nothing, so it is left out.
  const of = unit ? unit[0] : x.portion;
  const ofText = !of || /^(1|side)$/.test(of) ? '' : `<span class="fi-of">× ${esc(of)}</span>`;
  const stepper = `<span class="stepper mini"><button type="button" data-action="foodStep" data-i="${i}" data-d="-1" aria-label="Less ${esc(x.name)}">−</button><span data-fi-n="${i}">${countText(countOf(it, x))}</span><button type="button" data-action="foodStep" data-i="${i}" data-d="1" aria-label="More ${esc(x.name)}">+</button></span>`;
  // The same amount as a weight, to type over. "≈" while it is a typical weight; "=" once it's yours.
  const g = gramsOf(it, x);
  const wu = x.ml ? 'ml' : 'g';
  const grams = x.units
    ? `<label class="fi-grams"><span class="fi-eq" data-fi-eq="${i}" aria-hidden="true">${it.u === 'g' || !x.approx ? '=' : '≈'}</span><input type="number" inputmode="numeric" min="0" max="5000" step="1" value="${show1(g)}" data-food-grams data-i="${i}" data-show="${show ? 1 : 0}" aria-label="${wu === 'ml' ? 'Millilitres' : 'Grams'} of ${esc(x.name)}"><span class="unit">${wu}</span></label>`
    : '';
  return `<li class="food-item"><div class="fi-top"><strong class="grow">${esc(x.name)}</strong><button type="button" class="icon-btn small" data-action="foodRemove" data-i="${i}" aria-label="Remove ${esc(x.name)}">${icon('x')}</button></div>
    ${unitChips}
    <div class="fi-amt">${stepper}${ofText}${grams}</div>
    <small class="muted fi-meta" data-fi-kcal="${i}">${itemMeta(it, show)}</small></li>`;
}

// ---------- Quick picks: your meals, your foods, build it ----------
function quickHtml(state) {
  const meals = state?.foods?.meals || [];
  const own = ownFoods();
  const x = (kind, id, name) => (manage ? `<button type="button" class="chip-x" data-action="${kind}" data-id="${esc(id)}" aria-label="Delete ${esc(name)}">${icon('x')}</button>` : '');
  return `<div class="food-quick" ${query.trim() ? 'hidden' : ''}>
    ${meals.length ? `<div class="over">Your meals</div><div class="side-chips">${meals.map((m) => `<span class="chip-wrap"><button type="button" class="side-chip" data-action="mealUse" data-id="${esc(m.id)}">${esc(m.name)}</button>${x('mealDelete', m.id, m.name)}</span>`).join('')}</div>` : ''}
    ${own.length ? `<div class="over">Your foods</div><div class="side-chips">${own.slice(0, 24).map((f) => `<span class="chip-wrap"><button type="button" class="side-chip" data-action="foodAdd" data-id="${esc(f.id)}">${esc(f.name)}</button>${x('ownDelete', f.id, f.name)}</span>`).join('')}</div>` : ''}
    ${meals.length || own.length ? `<button type="button" class="link-btn" data-action="foodManage">${manage ? 'Done' : 'Edit'}</button>` : ''}
    <button type="button" class="food-hit food-build" data-action="foodMode" data-m="build" data-t=""><span class="ql-emoji" aria-hidden="true">🍽️</span><span class="grow"><strong>Eating out?</strong><small>A bowl, a plate with sides, a counter meal — pick the parts you had and we add it up</small></span>${icon('chevron')}</button>
  </div>`;
}

// ---------- Build it ----------
function builderHtml(show) {
  const tpl = templateById(tplId);
  // No template yet: the kinds of counter meals (shown only once you ask — no food cues up front).
  if (!tpl) {
    return `<div class="food-builder"><button type="button" class="btn ghost small" data-action="foodMode" data-m="">${icon('back')}Back</button>
      <h3 style="margin:4px 0 8px">What kind of meal?</h3>
      <div class="build-tiles">${TEMPLATES.map((t) => `<button type="button" class="ql-tile" data-action="foodMode" data-m="build" data-t="${t.id}"><span class="ql-emoji" aria-hidden="true">${t.emoji}</span><span>${esc(t.name)}</span></button>`).join('')}</div></div>`;
  }
  const f = buildFood(tpl, picks);
  return `<div class="food-builder">
    <div class="row between nowrap"><button type="button" class="btn ghost small" data-action="foodMode" data-m="">${icon('back')}Back</button><span class="ql-emoji" aria-hidden="true">${tpl.emoji}</span></div>
    <h3 style="margin:4px 0 2px">${esc(tpl.name)}</h3>
    <p class="muted" style="margin:0 0 8px;font-size:var(--text-sm)">Tap what you had. Tap again for extra${tpl.groups.some((g) => g.steps) ? ' (or more slices)' : ''}.</p>
    ${tpl.groups.map((g) => `<div class="bg"><div class="over">${esc(g.name)}</div><div class="side-chips">${g.parts.map((p) => {
      const q = Number(picks[`${g.id}.${p.id}`]) || 0;
      const tag = q === 1.5 ? ' · extra' : q > 1 ? ` × ${q}` : '';
      return `<button type="button" class="side-chip ${q ? 'on' : ''}" data-action="buildPick" data-k="${g.id}.${p.id}" aria-pressed="${!!q}">${esc(p.name)}${tag}${show && p.kcal ? ` <small>${fmtNum(Math.round(p.kcal * (q || 1)))}</small>` : ''}</button>`;
    }).join('')}</div></div>`).join('')}
    <div class="build-sum"><div class="grow"><strong>${esc(f.name)}</strong>${show ? `<small>${fmtNum(f.kcal)} kcal · ${f.p} g protein · ${f.fib} g fibre</small>` : ''}</div>
      <button type="button" class="btn primary" data-action="buildAdd" ${f.kcal || Object.keys(picks).length ? '' : 'disabled'}>Add</button></div>
  </div>`;
}

// ---------- Create a food ----------
function createHtml() {
  const v = (k) => esc(String(createDraft[k] ?? ''));
  const num = (k, label, unit, max = 5000) => `<label class="field"><span>${label}</span><div class="inline-inputs"><input type="number" inputmode="decimal" min="0" max="${max}" step="0.1" data-nf="${k}" value="${v(k)}"><span class="unit">${unit}</span></div></label>`;
  return `<div class="food-create">
    <div class="row between nowrap"><button type="button" class="btn ghost small" data-action="foodMode" data-m="">${icon('back')}Back</button></div>
    <h3 style="margin:4px 0 2px">Create a food</h3>
    <p class="muted" style="margin:0 0 8px;font-size:var(--text-sm)">Copy it from the packet or the restaurant’s website. It’s saved for next time.</p>
    <label class="field"><span>Name</span><input type="text" maxlength="60" data-nf="name" value="${v('name')}" placeholder="e.g. Chicken wrap from work"></label>
    <div class="grid two">
      <label class="field"><span>Portion</span><input type="text" maxlength="30" data-nf="portion" value="${v('portion') || '1 portion'}"></label>
      ${num('g', 'Weighs <span class="hint">optional</span>', 'g')}
      ${num('kcal', 'Calories', 'kcal')}
      ${num('p', 'Protein', 'g', 500)}
      ${num('fib', 'Fibre', 'g', 200)}
      ${num('c', 'Carbs <span class="hint">optional</span>', 'g', 1000)}
      ${num('f', 'Fat <span class="hint">optional</span>', 'g', 500)}
    </div>
    <button type="button" class="btn primary block" data-action="foodCreateSave">Save and add</button>
  </div>`;
}
let createDraft = {};

/** The picker block (inside a form). `show` = show calories. */
export function pickerHtml(show, state) {
  if (mode === 'build') return `<div class="food-picker">${builderHtml(show)}</div>`;
  if (mode === 'create') return `<div class="food-picker">${createHtml()}</div>`;
  const t = totalOf(items);
  return `<div class="food-picker">
      <label class="field" style="margin:0"><span class="sr-only">Search foods</span><input type="search" data-food-search data-show="${show ? 1 : 0}" value="${esc(query)}" placeholder="${items.length ? 'Add more — potatoes, salad, a sauce…' : `Search ${fmtNum(Math.floor(FOOD_COUNT / 100) * 100)}+ foods — chicken, kiwi, burrito…`}" autocomplete="off" enterkeyhint="search" aria-label="Search foods"></label>
      <ul class="food-results">${resultsHtml(query, show)}</ul>
      ${items.length ? `<div class="food-picked"><div class="over">Your meal · add each part with the search above</div><ul>${items.map((it, i) => itemHtml(it, i, show)).join('')}</ul>${show ? `<div class="food-total">${totalHtml(t)}</div>` : ''}
        <button type="button" class="link-btn" data-action="mealSave">${icon('star')}Add to my meals</button></div>` : quickHtml(state)}
      <p class="muted" style="font-size:var(--text-xs);margin:8px 0 0">Not there? <button type="button" class="link-btn" data-action="foodMode" data-m="create">Create a food</button> · Values are typical portions; most foods from USDA FoodData (public domain).</p>
    </div>`;
}

const readCreate = (root) => {
  for (const el of root.querySelectorAll('[data-nf]')) createDraft[el.dataset.nf] = el.value;
};

export const foodActions = {
  foodAdd(el) {
    const id = el.dataset.id;
    const x = foodById(id);
    if (!x) return;
    const cur = items.find((i) => i.id === id && !i.food && i.u !== 'g' && !Number(i.u));
    if (cur && x.side) items = items.filter((i) => i !== cur); // a side chip toggles
    else if (cur) cur.n += 1;
    else items.push({ id, n: 1, u: 0 });
    query = '';
    rerender?.();
    // Ready for the next part of the meal: chicken, then potatoes, then salad…
    setTimeout(() => document.querySelector('.sheet [data-food-search]')?.focus({ preventScroll: true }), 30);
  },
  foodRemove(el) {
    items.splice(Number(el.dataset.i), 1);
    rerender?.();
  },
  foodStep(el) {
    const it = items[Number(el.dataset.i)];
    if (!it) return;
    const d = Number(el.dataset.d);
    // In halves: ½, 1, 1½, 2 … From a typed weight (≈ 1.3) it goes to the next half up or down.
    const c = countOf(it);
    const next = d > 0 ? Math.floor(c * 2 + 1e-6) / 2 + 0.5 : Math.ceil(c * 2 - 1e-6) / 2 - 0.5;
    if (it.u === 'g') {
      it.u = Number(it.b) || 0;
      delete it.b;
    }
    it.n = Math.min(50, next);
    if (it.n <= 0) items.splice(Number(el.dataset.i), 1);
    rerender?.();
  },
  foodUnit(el) {
    const it = items[Number(el.dataset.i)];
    if (!it) return;
    // Counting in another unit starts again at one of it (1 fruit → 1 cup, sliced).
    it.u = Number(el.dataset.u) || 0;
    it.n = 1;
    delete it.b;
    rerender?.();
  },
  foodMode(el) {
    if (mode === 'create') readCreate(document.querySelector('.sheet .food-create') || document);
    mode = el.dataset.m || '';
    if (mode === 'build') {
      tplId = el.dataset.t;
      picks = {};
    }
    if (mode === 'create') createDraft = { name: query.trim() ? query.trim()[0].toUpperCase() + query.trim().slice(1) : '', portion: '1 portion' };
    rerender?.();
    document.querySelector('.sheet')?.scrollTo({ top: 0 });
  },
  foodManage() {
    manage = !manage;
    rerender?.();
  },
  buildPick(el) {
    const tpl = templateById(tplId);
    const [gid] = el.dataset.k.split('.');
    const g = tpl?.groups.find((x) => x.id === gid);
    if (!g) return;
    const steps = stepsOf(g);
    const cur = Number(picks[el.dataset.k]) || 0;
    const next = steps[(steps.indexOf(cur) + 1) % steps.length] ?? 0;
    if (g.one) for (const p of g.parts) delete picks[`${g.id}.${p.id}`];
    if (next) picks[el.dataset.k] = g.one ? 1 : next;
    else delete picks[el.dataset.k];
    rerender?.();
  },
  buildAdd() {
    const tpl = templateById(tplId);
    if (!tpl) return;
    items.push({ id: `b${Date.now().toString(36)}`, n: 1, food: buildFood(tpl, picks) });
    mode = '';
    query = '';
    rerender?.();
  },
  foodCreateSave(el, ev, ctx) {
    readCreate(el.closest('.food-create'));
    const d = createDraft;
    const name = String(d.name || '').trim().slice(0, 60);
    const kcal = Math.round(Number(d.kcal));
    if (!name) return ctx.toast('Give it a name.');
    if (!(kcal >= 0 && kcal <= 5000) || d.kcal === '') return ctx.toast('Add the calories (a guess is fine).');
    const n = (k, max) => Math.max(0, Math.min(max, Math.round((Number(d[k]) || 0) * 10) / 10));
    const food = { id: newFoodId(), name, portion: String(d.portion || '1 portion').trim().slice(0, 30) || '1 portion', kcal, p: n('p', 500), c: n('c', 1000), f: n('f', 500), fib: n('fib', 200), ...(n('g', 5000) ? { g: n('g', 5000) } : {}) };
    ctx.update((st) => {
      st.foods = { own: [food, ...(st.foods?.own || [])].slice(0, 300), meals: st.foods?.meals || [] };
      return st;
    }, { quiet: true });
    items.push({ id: food.id, n: 1, u: 0 });
    mode = '';
    query = '';
    createDraft = {};
    ctx.toast(`${name} saved to your foods`);
    rerender?.();
  },
  async mealSave(el, ev, ctx) {
    if (!items.length) return;
    const name = await ctx.ask('Name this meal', { type: 'text', value: describe(items).slice(0, 40), ok: 'Save' });
    if (!name || !String(name).trim()) return;
    const meal = { id: newFoodId('meal'), name: String(name).trim().slice(0, 50), items: structuredClone(items) };
    ctx.update((st) => {
      st.foods = { own: st.foods?.own || [], meals: [meal, ...(st.foods?.meals || [])].slice(0, 100) };
      return st;
    }, { quiet: true });
    ctx.toast(`Saved — find “${meal.name}” under Your meals`);
    rerender?.();
  },
  mealUse(el, ev, ctx) {
    const meal = (ctx.state.foods?.meals || []).find((m) => m.id === el.dataset.id);
    if (!meal) return;
    items.push(...structuredClone(meal.items).filter((it) => foodOf(it)));
    rerender?.();
  },
  async mealDelete(el, ev, ctx) {
    const meal = (ctx.state.foods?.meals || []).find((m) => m.id === el.dataset.id);
    if (!meal || !(await ctx.confirm(`Delete your meal “${meal.name}”?`, { ok: 'Delete', danger: true }))) return;
    ctx.update((st) => {
      st.foods.meals = st.foods.meals.filter((m) => m.id !== meal.id);
      return st;
    }, { quiet: true });
    rerender?.();
  },
  async ownDelete(el, ev, ctx) {
    const f = ownFoods().find((x) => x.id === el.dataset.id);
    if (!f || !(await ctx.confirm(`Delete “${f.name}” from your foods? Past logs keep it.`, { ok: 'Delete', danger: true }))) return;
    ctx.update((st) => {
      st.foods.own = st.foods.own.filter((x) => x.id !== f.id);
      return st;
    }, { quiet: true });
    rerender?.();
  },
};

/** What to save: {kcal, p, fib, label} from the picks, or from the typed fallback. */
export function pickResult(data) {
  if (items.length) {
    const t = totalOf(items);
    const typed = Number(data.kcal);
    return { kcal: Number.isFinite(typed) && data.kcal !== '' && typed !== t.kcal ? Math.max(0, typed) : t.kcal, p: t.p, fib: t.fib, label: describe(items).slice(0, 120) };
  }
  return { kcal: Math.max(0, Number(data.kcal) || 0), p: 0, fib: 0, label: String(data.label || '').trim().slice(0, 120) };
}

export { FOOD_CATS, updateSheet };
