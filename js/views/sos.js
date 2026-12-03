// Craving SOS (#/sos): first a reminder of why you're doing this (this morning's reasons), then
// a 1–4 minute exercise to ride the craving out, then "how is it now?". No food is ever named
// or shown, and eating anyway is met without blame.
//
// Evidence for the tools:
// - Visual tasks crowd out the mental images cravings run on (elaborated intrusion theory):
//   3 minutes of a visual puzzle game cut craving strength by about a fifth, in the lab and in
//   daily life (Skorka-Brown 2014, 2015); a hand-held visual-noise task reduced cravings and
//   craving-related eating (Kemps & Tiggemann 2013).
// - A 15-minute brisk walk reduced urges for chocolate during and after (Taylor & Oliver 2009).
// - Stepping back from craving thoughts ("defusion", urge surfing) reduced how much people ate,
//   though not always the craving itself (Jenkins & Tapper 2014); app-based mindfulness training
//   reduced craving-related eating (Mason 2018).
// - Slow breathing and a minute with eyes closed are gentle ways to pause before deciding. A calm
//   voice paces the breathing, so it works with eyes closed; the minute comes with the sound of waves.
// - Catch your reasons: only good things drift down (your reasons, what you're gaining, kind words);
//   you catch the ones that matter and a plant grows. Picturing the good future you're working
//   towards (episodic future thinking) made people less impulsive and eat less when food was freely available
//   (Daniel, Stanton & Epstein 2013). Nothing negative and no food is ever shown. To hold
//   attention (the visual task is what crowds out the craving) it plays like a game: points,
//   combos with rising notes, rare golden words, a pace that builds, and a best score to beat.
//   You can't lose: a word you miss just drifts away and comes round again.
import { esc, icon } from '../ui/dom.js';
import * as store from '../store.js';
import { valueInfo, reasonLine } from '../data/affirmations.js';
import { chime, confetti, buzz } from '../ui/celebrate.js';
import { DRIVERS, buildQuiz, followUp, result as quizResult } from '../data/craving-quiz.js';
import { sayBreath, preloadVoice, startWaves, stopWaves, pling } from '../ui/calm-sounds.js';

export const TOOLS = {
  quiz: { emoji: '🧭', title: 'Craving check-in', min: 1, why: 'A few quick questions to find what’s really behind the craving, and what will help most.' },
  puzzle: { emoji: '🧩', title: 'Tile puzzle', min: 3, why: 'A visual puzzle crowds out the picture in your head that keeps the craving going.' },
  sort: { emoji: '🌱', title: 'Catch your reasons', min: 2, why: 'A game: catch your reasons as they fall, build combos, chase golden words and grow your plant.' },
  breathe: { emoji: '🌬️', title: 'Slow breathing', min: 1, why: 'A calm voice guides you: in for 4, out for 6. Slower breathing helps you pause before deciding.' },
  eyes: { emoji: '😌', title: 'One minute, eyes closed', min: 1, why: 'Close your eyes and listen to the waves. Let thoughts pass like clouds. A soft chime ends the minute.' },
  surf: { emoji: '🌊', title: 'Surf the urge', min: 2, why: 'Cravings rise, peak and fade like a wave. Watch it instead of obeying it.' },
  walk: { emoji: '🚶', title: 'Walk it off', min: 10, why: 'A brisk walk lowered urges during the walk and for a while after. Even 10 minutes helps.' },
  water: { emoji: '💧', title: 'A glass of water', min: 1, why: 'Thirst can feel like hunger. Drink a full glass slowly, then check in again.' },
};

const SURF = ['Notice where you feel the craving — mouth, stomach, chest, hands.', 'Rate it from 1 to 10. Just notice the number.', 'Breathe into that spot. You don’t have to do anything about it.', 'Watch it change. Is it stronger, weaker, moving?', 'It’s a wave: it builds, peaks and falls. You’re riding it.', 'Notice: you’ve been feeling it and nothing happened. You chose.'];

// Catch your reasons: only good words. Common reasons top up your own; kind words are mixed in.
const GENERIC_REASONS = ['More energy', 'Sleep better', 'Feel strong', 'Move freely', 'Be proud of myself', 'Feel good in my body', 'A long, healthy life', 'Keep up with the people I love', 'Confidence', 'A calm mind', 'Breathe easier', 'Feel free'];
export const KIND_WORDS = ['I can do this', 'One choice at a time', 'I’m worth it', 'I’m getting stronger', 'This feeling will pass', 'I’m proud of me', 'Future me says thanks', 'Calm and in charge'];
// The plant grows with your points.
export const PLANT = [[0, '🌱'], [50, '🌿'], [200, '🪴'], [450, '🌳'], [800, '🌸'], [1200, '🌟']];
export const plantFor = (score) => PLANT.filter(([min]) => score >= min).at(-1)[1];
export const POINTS = { reason: 10, kind: 10, gold: 50 };
export const COMBO_MS = 3000; // catch the next word within this to keep the combo going
export const MAX_COMBO = 5;

let tool = null; // running tool id
let phase = 'pick'; // pick | run | after | done
let timer = null;
let endsAt = 0;
let tiles = [];
let soundOn = true; // the speaker button on the breathing and eyes-closed screens
let quiz = null; // craving check-in: { steps, i, answers, chips, res, cause }
let game = null; // catch your reasons: { reasons, queue, words, kept, score, combo, lastCatch, spawned, startedAt, nextAt, last, best, newBest }

/** Your reasons as short words: today's picks, your saved reasons and your "why", then common ones. */
export function gameReasons(state) {
  const own = [];
  const add = (label) => {
    const l = String(label || '').trim().replace(/[.!]+$/, '');
    if (l && l.length <= 40 && !own.some((x) => x.toLowerCase() === l.toLowerCase())) own.push(l);
  };
  const r = state.reasons?.date === store.today() ? state.reasons : null;
  for (const v of r?.values || []) if (v !== 'me') add(valueInfo(v)?.label);
  if (r?.other) add(valueInfo(r.other)?.label);
  for (const v of state.affirm?.values || []) add(valueInfo(v)?.label);
  add(state.affirm?.why);
  for (const g of GENERIC_REASONS) if (own.length < 10) add(g);
  return own;
}

const shuffle = (a) => {
  const x = [...a];
  for (let i = x.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [x[i], x[j]] = [x[j], x[i]];
  }
  return x;
};

/** The next words to fall: your reasons, with a kind word after every two or three. */
function refill(g) {
  const kind = shuffle(KIND_WORDS);
  shuffle(g.reasons).forEach((text, i) => {
    g.queue.push({ text, kind: 'reason' });
    if (i % 2 === 1 && kind.length) g.queue.push({ text: kind.shift(), kind: 'kind' });
  });
}

/** End of a round: remember the best score. */
function finishGame(ctx) {
  if (tool !== 'sort' || !game || game.finished) return;
  game.finished = true;
  game.best = ctx.state.game?.sosBest || 0;
  game.newBest = game.score > game.best && game.score > 0;
  if (game.newBest) {
    const score = game.score;
    ctx.update((st) => {
      st.game = { ...(st.game || {}), sosBest: score };
      return st;
    }, { quiet: true, render: false });
  }
}

function stop() {
  if (timer) clearInterval(timer);
  timer = null;
  stopWaves();
}

const mmss = (ms) => {
  const s = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};

/** This morning's reasons, else your saved ones. */
function reasonsHtml(state) {
  const today = store.today();
  const r = state.reasons?.date === today ? state.reasons : null;
  const saved = (state.affirm?.values || []).filter((v) => valueInfo(v));
  if (r && (r.values.length || r.other)) {
    return `<p class="sos-kicker">This morning you said</p><p class="sos-why">${esc(reasonLine(r.values, r.other) || 'You are reason enough.')}</p>`;
  }
  if (saved.length) return `<p class="sos-kicker">Remember why you started</p><p class="sos-why">${esc(reasonLine(saved.slice(0, 4)))}</p>`;
  if (state.affirm?.why) return `<p class="sos-kicker">Remember why you started</p><p class="sos-why">“${esc(state.affirm.why)}”</p>`;
  return `<p class="sos-kicker">Remember</p><p class="sos-why">You started this for a reason. A craving is a feeling, not an order.</p>`;
}

// ---------- tile puzzle (3×3 sliding tiles) ----------
function shuffleTiles() {
  tiles = [1, 2, 3, 4, 5, 6, 7, 8, 0];
  let blank = 8;
  let prev = -1;
  for (let i = 0; i < 60; i++) {
    const r = Math.floor(blank / 3);
    const c = blank % 3;
    const opts = [[r - 1, c], [r + 1, c], [r, c - 1], [r, c + 1]].filter(([y, x]) => y >= 0 && y < 3 && x >= 0 && x < 3).map(([y, x]) => y * 3 + x).filter((p) => p !== prev);
    const pick = opts[Math.floor(Math.random() * opts.length)];
    [tiles[blank], tiles[pick]] = [tiles[pick], tiles[blank]];
    prev = blank;
    blank = pick;
  }
  if (tiles.join() === '1,2,3,4,5,6,7,8,0') shuffleTiles();
}
const solved = () => tiles.join() === '1,2,3,4,5,6,7,8,0';
const puzzleHtml = () => `<div class="sos-puzzle" role="group" aria-label="Tile puzzle: put the tiles in order 1 to 8">${tiles.map((t, i) => (t ? `<button class="sos-tile t${t}" data-action="sosTile" data-i="${i}" aria-label="Tile ${t}">${t}</button>` : '<span class="sos-tile blank" aria-hidden="true"></span>')).join('')}</div>
  <p class="muted" style="font-size:var(--text-sm);text-align:center">Tap a tile next to the gap to slide it. Put them in order 1–8.</p>`;

function runHtml() {
  const t = TOOLS[tool];
  const left = endsAt - Date.now();
  let body = '';
  if (tool === 'puzzle') body = puzzleHtml();
  else if (tool === 'breathe') body = '<div class="sos-breath" aria-hidden="true"><span></span></div><p class="sos-step" data-breath>Breathe in…</p>';
  else if (tool === 'eyes') body = '<div class="sos-eyes" aria-hidden="true">😌</div><p class="sos-step">Close your eyes and listen to the waves. Let thoughts come and go. You’ll hear a soft chime.</p>';
  else if (tool === 'surf') body = `<p class="sos-step big" data-prompt>${esc(SURF[0])}</p>`;
  else if (tool === 'sort') body = gameHtml();
  else if (tool === 'walk') body = '<div class="sos-eyes" aria-hidden="true">🚶</div><p class="sos-step">Head out the door, at a pace where you can talk but not sing. Come back and tap Done.</p>';
  else if (tool === 'water') body = '<div class="sos-eyes" aria-hidden="true">💧</div><p class="sos-step">Pour a full glass. Sip it slowly, sitting down. Notice how you feel after.</p>';
  const speaker = tool === 'breathe' || tool === 'eyes'
    ? `<button class="sos-sound" data-action="sosSound" aria-pressed="${soundOn}" aria-label="${soundOn ? 'Sound on. Tap to mute' : 'Sound off. Tap to turn on'}">${soundOn ? '🔊' : '🔇'}</button>`
    : '';
  return `<div class="sos-run${tool === 'sort' ? ' game' : ''}"><div class="over">${t.emoji} ${esc(t.title)}</div>${speaker}
    <div class="sos-timer" data-timer>${mmss(left)}</div>
    ${body}
    <button class="btn block" data-action="sosDone" style="margin-top:16px">${tool === 'water' || tool === 'walk' ? 'Done' : 'I’m done'}</button></div>`;
}

// ---------- catch your reasons ----------
function gameHtml() {
  const score = game?.score || 0;
  return `<p class="muted sos-game-help">Tap the words as they fall. Quick catches build a combo; golden words are worth 5×.</p>
    <div class="sos-hud" aria-hidden="true"><span class="sos-score">⭐ <b data-score>${score}</b></span><span class="sos-combo" data-combo></span></div>
    <div class="sos-arena" data-arena role="group" aria-label="Falling words. Press Enter on a word to catch it.">
      <p class="sos-hint" data-hint role="status" aria-live="polite"></p>
      <div class="sos-zone plant" data-zone="plant"><span data-plant aria-hidden="true">${plantFor(score)}</span></div>
    </div>`;
}

const reduced = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

/** Runs the falling words until the arena leaves the page. Survives a re-render: words are redrawn. */
function runGame(ctx) {
  const arena = document.querySelector('[data-arena]');
  if (!arena || !game) return;
  const sound = ctx.state.game?.sound !== false;
  const haptic = ctx.state.game?.haptics !== false;
  const hint = arena.querySelector('[data-hint]');
  const plant = arena.querySelector('[data-zone=plant]');
  const comboEl = document.querySelector('[data-combo]');
  const total = TOOLS.sort.min * 60000;
  let hintTimer = null;
  const say = (text, big = false) => {
    hint.textContent = text;
    hint.classList.toggle('big', big);
    hint.classList.add('on');
    clearTimeout(hintTimer);
    hintTimer = setTimeout(() => hint.classList.remove('on'), big ? 2200 : 1800);
  };
  const showCombo = () => {
    comboEl.textContent = game.combo > 1 ? `×${game.combo} combo` : '';
    comboEl.classList.toggle('on', game.combo > 1);
    comboEl.classList.remove('pop');
    void comboEl.offsetWidth;
    if (game.combo > 1) comboEl.classList.add('pop');
  };
  const place = (w) => (w.el.style.transform = `translate(${w.x}px, ${w.y}px)${w.kind === 'gold' ? ` rotate(${Math.sin(w.y / 30) * 4}deg)` : ''}`);
  const remove = (w) => {
    game.words = game.words.filter((x) => x !== w);
  };
  // "+30" rising from the word, and a little burst of sparkles.
  const pop = (x, y, pts, gold) => {
    const f = document.createElement('span');
    f.className = `sos-pts${gold ? ' gold' : ''}`;
    f.textContent = `+${pts}`;
    f.style.left = `${x}px`;
    f.style.top = `${y}px`;
    arena.appendChild(f);
    setTimeout(() => f.remove(), 900);
    if (reduced()) return;
    const n = gold ? 10 : 6;
    for (let i = 0; i < n; i++) {
      const sp = document.createElement('span');
      sp.className = 'sos-spark';
      sp.textContent = gold ? (i % 2 ? '✨' : '⭐') : i % 2 ? '✨' : '💛';
      const a = (i / n) * Math.PI * 2 + Math.random() * 0.5;
      const d = 30 + Math.random() * (gold ? 50 : 30);
      sp.style.left = `${x}px`;
      sp.style.top = `${y}px`;
      sp.style.setProperty('--dx', `${Math.cos(a) * d}px`);
      sp.style.setProperty('--dy', `${Math.sin(a) * d}px`);
      arena.appendChild(sp);
      setTimeout(() => sp.remove(), 700);
    }
  };
  const keep = (w) => {
    if (w.el.disabled) return;
    remove(w);
    const now = performance.now();
    game.combo = now - game.lastCatch < COMBO_MS ? Math.min(MAX_COMBO, game.combo + 1) : 1;
    game.lastCatch = now;
    const pts = POINTS[w.kind] * game.combo;
    const before = plantFor(game.score);
    game.score += pts;
    if (w.kind !== 'kind' && !game.kept.includes(w.text)) game.kept.push(w.text);
    const grew = plantFor(game.score) !== before;
    document.querySelector('[data-score]').textContent = game.score;
    arena.querySelector('[data-plant]').textContent = plantFor(game.score);
    showCombo();
    const a = arena.getBoundingClientRect();
    const r = w.el.getBoundingClientRect();
    pop(r.left - a.left + r.width / 2, r.top - a.top, pts, w.kind === 'gold');
    // Fly into the plant.
    const z = plant.getBoundingClientRect();
    w.el.classList.add('kept');
    w.el.disabled = true;
    w.el.style.transform = `translate(${z.left - a.left + z.width / 2 - w.w / 2}px, ${z.top - a.top + z.height / 2 - w.el.offsetHeight / 2}px) scale(.3)`;
    plant.classList.remove('pulse', 'grow');
    void plant.offsetWidth;
    plant.classList.add(grew ? 'grow' : 'pulse');
    setTimeout(() => w.el.remove(), reduced() ? 0 : 520);
    if (grew) {
      say(`Your plant grew! ${plantFor(game.score)}`, true);
      confetti(0.5);
    } else if (w.kind === 'gold') say(`✨ Golden! Picture it — ${w.text}`);
    else if (game.combo >= 3) say(['Nice!', 'Great!', 'On fire! 🔥'][Math.min(2, game.combo - 3)]);
    else if (w.kind === 'reason') say(`✨ Picture it — ${w.text}`);
    else say(`✨ ${w.text}`);
    if (sound) (grew ? chime('level') : pling(game.combo, w.kind === 'gold'));
    if (haptic) buzz(grew ? [12, 40, 12, 40, 20] : w.kind === 'gold' ? [10, 30, 10] : 10);
  };
  const draw = (w) => {
    const el = document.createElement('button');
    el.type = 'button';
    el.className = `sos-word ${w.kind}`;
    el.textContent = w.kind === 'gold' ? `✨ ${w.text}` : w.text;
    el.setAttribute('aria-label', `${w.text}${w.kind === 'gold' ? ', golden' : ''}. Press Enter to catch it.`);
    arena.appendChild(el);
    w.el = el;
    if (w.w == null) {
      w.w = el.offsetWidth;
      w.x = Math.max(4, Math.random() * (arena.clientWidth - w.w - 8));
    }
    place(w);
    el.addEventListener('pointerdown', (e) => grab(w, e));
    el.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        keep(w);
      }
    });
    el.addEventListener('click', (e) => e.preventDefault());
  };
  const grab = (w, e) => {
    if (w.el.disabled) return;
    e.preventDefault();
    const d = { x0: e.clientX, y0: e.clientY, wx: w.x, wy: w.y, t0: performance.now() };
    w.drag = d;
    w.el.classList.add('held');
    w.el.setPointerCapture?.(e.pointerId);
    const move = (ev) => {
      if (!w.drag) return;
      w.x = d.wx + ev.clientX - d.x0;
      w.y = d.wy + ev.clientY - d.y0;
      place(w);
    };
    const up = (ev) => {
      w.el.removeEventListener('pointermove', move);
      w.el.removeEventListener('pointerup', up);
      w.el.removeEventListener('pointercancel', up);
      w.drag = null;
      w.el.classList.remove('held');
      if (ev.type === 'pointercancel') return;
      const moved = Math.hypot(ev.clientX - d.x0, ev.clientY - d.y0);
      const r = plant.getBoundingClientRect();
      const overPlant = ev.clientX >= r.left - 30 && ev.clientX <= r.right + 30 && ev.clientY >= r.top - 40 && ev.clientY <= r.bottom + 20;
      if ((moved < 10 && performance.now() - d.t0 < 600) || overPlant) keep(w);
      // Dropped anywhere else: it carries on drifting.
    };
    w.el.addEventListener('pointermove', move);
    w.el.addEventListener('pointerup', up);
    w.el.addEventListener('pointercancel', up);
  };
  for (const w of game.words) draw(w);
  showCombo();
  const frame = (now) => {
    if (!arena.isConnected || !game) return;
    const dt = Math.min(0.1, (now - (game.last || now)) / 1000);
    game.last = now;
    // The pace builds over the round: faster words, more of them, closer together.
    const p = Math.min(1, (Date.now() - game.startedAt) / total);
    const h = arena.clientHeight;
    const speed = (h / (reduced() ? 16 : 11)) * (1 + 1.1 * p);
    if (now >= game.nextAt && game.words.length < 4 + Math.round(p * 4)) {
      if (!game.queue.length) refill(game);
      const next = game.queue.shift();
      game.spawned++;
      // About one word in seven is golden: worth 5×, a little faster.
      const gold = next.kind === 'reason' && game.spawned > 2 && Math.random() < 0.16;
      const w = { ...next, kind: gold ? 'gold' : next.kind, y: -40 };
      game.words.push(w);
      draw(w);
      game.nextAt = now + (2000 - 1100 * p) * (0.8 + Math.random() * 0.4);
    }
    for (const w of [...game.words]) {
      if (w.drag) continue;
      w.y += speed * (w.kind === 'gold' ? 1.5 : 1) * dt;
      place(w);
      // A missed word drifts gently away and the combo starts again. No penalty.
      if (w.y > h - 70) {
        remove(w);
        w.el.classList.add('gone');
        w.el.disabled = true;
        setTimeout(() => w.el.remove(), 600);
        if (game.combo > 1) {
          game.combo = 1;
          showCombo();
        }
      }
    }
    requestAnimationFrame(frame);
  };
  game.last = 0;
  if (!game.nextAt) game.nextAt = performance.now() + 300;
  requestAnimationFrame(frame);
}

// ---------- craving check-in ----------
function quizStepHtml() {
  const st = quiz.steps[quiz.i];
  const total = quiz.steps.length;
  const dots = `<div class="quiz-dots" aria-label="Question ${quiz.i + 1} of ${total}">${quiz.steps.map((_, j) => `<span class="${j < quiz.i ? 'done' : j === quiz.i ? 'now' : ''}"></span>`).join('')}</div>`;
  let body = '';
  if (st.kind === 'scale') {
    const d = DRIVERS[st.id];
    body = `<div class="quiz-scale" role="group" aria-label="${esc(st.text)} 1 to 10">${Array.from({ length: 10 }, (_, k) => `<button class="quiz-n" data-action="quizAnswer" data-v="${k + 1}" style="--q:${k / 9}">${k + 1}</button>`).join('')}</div>
      <div class="quiz-anchors"><span>1 · ${esc(d.low)}</span><span>${esc(d.high)} · 10</span></div>`;
  } else if (st.kind === 'choice' || st.kind === 'follow') {
    const opts = st.kind === 'choice' ? DRIVERS[st.id].choice : st.options;
    body = `<div class="quiz-opts">${opts.map(([label], k) => `<button class="btn large block" data-action="quizAnswer" data-o="${k}">${esc(label)}</button>`).join('')}</div>`;
  } else if (st.kind === 'chips') {
    body = `<div class="quiz-chips">${st.ids.map((id) => `<button class="quiz-chip${quiz.chips.has(id) ? ' on' : ''}" data-action="quizChip" data-id="${id}" aria-pressed="${quiz.chips.has(id)}"><span aria-hidden="true">${DRIVERS[id].emoji}</span> ${esc(DRIVERS[id].label)}</button>`).join('')}</div>
      <button class="btn primary large block" data-action="quizFinish" style="margin-top:14px">${quiz.chips.size ? 'See what’s behind it' : 'None of these. Show me'}</button>`;
  }
  return `<div class="quiz">${dots}
    <p class="sos-kicker">${st.kind === 'follow' ? 'One more on that' : `${DRIVERS[st.id]?.emoji || '🧭'} Craving check-in`}</p>
    <h1 class="quiz-q">${esc(st.text)}</h1>
    ${body}
    ${quiz.i > 0 ? '<button class="btn ghost block" data-action="quizBack" style="margin-top:10px">Back</button>' : ''}</div>`;
}

function quizResultHtml() {
  const res = quiz.res;
  const bars = res.ranked.filter((r) => r.v > 0).slice(0, 5);
  const action = (a) => (a.tool
    ? `<button class="sos-tool" data-action="sosStart" data-tool="${a.tool}"><span class="sos-emoji" aria-hidden="true">${TOOLS[a.tool].emoji}</span><span class="grow"><strong>${esc(a.text)}</strong></span></button>`
    : a.href
      ? `<a class="sos-tool" href="${a.href}"><span class="sos-emoji" aria-hidden="true">➡️</span><span class="grow"><strong>${esc(a.text)}</strong></span></a>`
      : `<div class="sos-tool idea"><span class="sos-emoji" aria-hidden="true">💡</span><span class="grow"><strong>${esc(a.text)}</strong></span></div>`);
  return `<div class="quiz quiz-res">
    <div class="sos-wave" aria-hidden="true">${res.main ? DRIVERS[res.main].emoji : '🌊'}</div>
    <h1>${esc(res.headline)}</h1>
    ${bars.length ? `<div class="quiz-bars">${bars.map((b) => `<div class="quiz-bar${b.id === res.main ? ' top' : ''}"><span class="lbl">${DRIVERS[b.id].emoji} ${esc(DRIVERS[b.id].label)}</span><span class="track"><span style="width:${b.v * 10}%"></span></span><b>${b.v}</b></div>`).join('')}</div>` : ''}
    <div class="quiz-fact"><p class="sos-kicker">Did you know?</p><p>${esc(res.fact)}</p>${res.secondFact ? `<p><strong>${DRIVERS[res.second].emoji} ${esc(DRIVERS[res.second].label)} counts too:</strong> ${esc(res.secondFact)}</p>` : ''}</div>
    <p class="sos-kicker" style="margin-top:14px">Try one of these</p>
    <div class="sos-tools">${res.actions.map(action).join('')}</div>
    <button class="btn block" data-action="quizDone" style="margin-top:12px">Done. How’s the craving?</button>
    <p class="muted" style="font-size:var(--text-xs);margin-top:10px">Based on research on what sets off cravings: <a href="#/learn/cravings">the evidence</a></p></div>`;
}

function quizNext(ctx) {
  quiz.i++;
  if (quiz.i >= quiz.steps.length) {
    quiz.res = quizResult(quiz.answers);
    quiz.cause = quiz.res.main;
  }
  ctx.rerender();
  window.scrollTo?.(0, 0);
}

export default {
  render(state) {
    if (phase === 'quiz' && quiz) return `<div class="sos-page">${quiz.res ? quizResultHtml() : quizStepHtml()}</div>`;
    if (phase === 'run' && tool) return `<div class="sos-page">${runHtml()}</div>`;
    if (phase === 'after') {
      const kept = tool === 'sort' && game
        ? `<div class="sos-wave" aria-hidden="true">${plantFor(game.score)}</div>
          <p class="sos-final"><strong>⭐ ${game.score}</strong> ${game.newBest ? '<span class="sos-best">New best!</span>' : game.best ? `<span class="muted">Best: ${game.best}</span>` : ''}</p>
          ${game.kept.length ? `<p class="sos-kicker" style="text-align:center">You caught</p><div class="sos-kept">${game.kept.map((k) => `<span class="sos-chip">${esc(k)}</span>`).join('')}</div>` : ''}`
        : '';
      return `<div class="sos-page"><h1>How is the craving now?</h1>${kept}
        <div class="sos-after">
          <button class="btn primary large block" data-action="sosResult" data-v="gone">Gone 🎉</button>
          <button class="btn large block" data-action="sosResult" data-v="weaker">Weaker</button>
          <button class="btn ghost large block" data-action="sosResult" data-v="still">Still there</button>
        </div></div>`;
    }
    if (phase === 'done') {
      const today = store.today();
      const week = Object.entries(state.cravings || {}).filter(([d]) => d > new Date(Date.now() - 7 * 864e5).toISOString().slice(0, 10)).flatMap(([, l]) => l).filter((c) => c.result !== 'still').length;
      const last = (state.cravings?.[today] || []).at(-1);
      return `<div class="sos-page"><div class="sos-wave" aria-hidden="true">🌊</div>
        ${last?.result === 'still'
          ? `<h1>That’s OK</h1><p class="sos-why">Some waves are bigger. Try another tool — or if you do eat something, log it without guilt. One moment doesn’t undo anything.</p><button class="btn primary block" data-action="sosAgain">Try another tool</button>`
          : `<h1>You rode it out</h1><p class="sos-why">${week > 1 ? `That’s ${week} cravings you’ve ridden out this week. ` : ''}Every time you do, the next one gets a little easier.</p>`}
        <a class="btn block" href="#/today" style="margin-top:10px">Back to today</a></div>`;
    }
    return `<div class="sos-page">
      <div class="sos-hero"><div class="sos-wave" aria-hidden="true">🌊</div><h1>Craving? Let’s ride it out.</h1>${reasonsHtml(state)}
        <p class="muted" style="font-size:var(--text-sm)">Cravings rise, peak and pass. Pick something for a few minutes, then see how you feel.</p></div>
      <div class="sos-tools">${Object.entries(TOOLS).map(([id, t]) => `<button class="sos-tool" data-action="sosStart" data-tool="${id}"><span class="sos-emoji" aria-hidden="true">${t.emoji}</span><span class="grow"><strong>${esc(t.title)}</strong><small>${t.min} min · ${esc(t.why)}</small></span></button>`).join('')}</div>
      <p class="muted" style="font-size:var(--text-xs);margin-top:12px">Why these work: <a href="#/learn/cravings">the evidence</a></p>
    </div>`;
  },
  after(root, ctx) {
    stop();
    if (phase !== 'run' || !tool) return;
    let i = 0;
    let breathIn = true;
    let breathAt = Date.now();
    if (tool === 'sort') runGame(ctx);
    if (tool === 'eyes' && soundOn && ctx.state.game?.sound !== false) startWaves(Math.max(5, (endsAt - Date.now()) / 1000) + 5);
    timer = setInterval(() => {
      const el = document.querySelector('[data-timer]');
      if (!el) return stop(); // left the screen
      const left = endsAt - Date.now();
      el.textContent = mmss(left);
      if (tool === 'surf') {
        const step = Math.min(SURF.length - 1, Math.floor((TOOLS[tool].min * 60000 - left) / 20000));
        if (step !== i) {
          i = step;
          const p = document.querySelector('[data-prompt]');
          if (p) p.textContent = SURF[i];
        }
      }
      if (tool === 'breathe') {
        const dur = breathIn ? 4000 : 6000;
        if (Date.now() - breathAt >= dur) {
          breathIn = !breathIn;
          breathAt = Date.now();
          const p = document.querySelector('[data-breath]');
          if (p) p.textContent = breathIn ? 'Breathe in…' : 'And out, slowly…';
          document.querySelector('.sos-breath')?.classList.toggle('out', !breathIn);
          if (left > 1500 && soundOn && ctx.state.game?.sound !== false) sayBreath(breathIn ? 'in' : 'out');
        }
      }
      if (left <= 0 && tool !== 'walk' && tool !== 'water') {
        stop();
        finishGame(ctx);
        if (ctx.state.game?.sound !== false) chime('quest');
        if (ctx.state.game?.haptics !== false) buzz([10, 40, 10]);
        phase = 'after';
        ctx.rerender();
      }
    }, 250);
  },
  actions: {
    sosStart(el, ev, ctx) {
      tool = el.dataset.tool;
      if (tool === 'quiz') {
        phase = 'quiz';
        quiz = { steps: buildQuiz(ctx.state), i: 0, answers: {}, chips: new Set(), res: null, cause: null };
        ctx.rerender();
        return;
      }
      phase = 'run';
      endsAt = Date.now() + TOOLS[tool].min * 60000;
      if (tool === 'puzzle') shuffleTiles();
      if (tool === 'sort') game = { reasons: gameReasons(ctx.state), queue: [], words: [], kept: [], score: 0, combo: 0, lastCatch: 0, spawned: 0, startedAt: Date.now(), nextAt: 0, last: 0 };
      // Started by a tap, so the browser lets sound play now.
      if (tool === 'breathe' && soundOn && ctx.state.game?.sound !== false) {
        preloadVoice();
        setTimeout(() => sayBreath('in'), 300);
      }
      ctx.rerender();
    },
    quizAnswer(el, ev, ctx) {
      const st = quiz?.steps[quiz.i];
      if (!st) return;
      if (st.kind === 'scale') {
        const v = Number(el.dataset.v);
        quiz.answers[st.id] = { value: v };
        // A high answer can lead to one more question about it.
        const f = followUp(st.id, v);
        if (f && quiz.steps[quiz.i + 1]?.kind !== 'follow') quiz.steps.splice(quiz.i + 1, 0, f);
      } else if (st.kind === 'choice') {
        quiz.answers[st.id] = { value: DRIVERS[st.id].choice[Number(el.dataset.o)][1] };
      } else if (st.kind === 'follow') {
        quiz.answers[st.id] = { ...(quiz.answers[st.id] || {}), follow: Number(el.dataset.o) };
      }
      if (ctx.state.game?.haptics !== false) buzz(8);
      quizNext(ctx);
    },
    quizChip(el, ev, ctx) {
      const id = el.dataset.id;
      if (quiz.chips.has(id)) quiz.chips.delete(id);
      else quiz.chips.add(id);
      ctx.rerender();
    },
    quizFinish(el, ev, ctx) {
      for (const id of quiz.chips) quiz.answers[id] = { chip: true };
      quizNext(ctx);
    },
    quizBack(el, ev, ctx) {
      if (!quiz || quiz.i === 0) return;
      // Going back past a follow-up drops it; it's asked again if the answer is still high.
      if (quiz.steps[quiz.i]?.kind === 'follow') quiz.steps.splice(quiz.i, 1);
      quiz.i--;
      if (quiz.steps[quiz.i]?.kind === 'follow') {
        quiz.steps.splice(quiz.i, 1);
        quiz.i--;
      }
      ctx.rerender();
    },
    quizDone(el, ev, ctx) {
      tool = 'quiz';
      phase = 'after';
      ctx.rerender();
    },
    sosTile(el, ev, ctx) {
      const i = Number(el.dataset.i);
      const b = tiles.indexOf(0);
      const near = (Math.abs(i - b) === 3) || (Math.abs(i - b) === 1 && Math.floor(i / 3) === Math.floor(b / 3));
      if (!near) return;
      [tiles[i], tiles[b]] = [tiles[b], tiles[i]];
      if (solved()) {
        confetti(0.6);
        stop();
        phase = 'after';
      }
      ctx.rerender();
    },
    sosSound(el, ev, ctx) {
      soundOn = !soundOn;
      el.setAttribute('aria-pressed', String(soundOn));
      el.setAttribute('aria-label', soundOn ? 'Sound on. Tap to mute' : 'Sound off. Tap to turn on');
      el.textContent = soundOn ? '🔊' : '🔇';
      if (tool === 'eyes') {
        if (soundOn && ctx.state.game?.sound !== false) startWaves(Math.max(5, (endsAt - Date.now()) / 1000) + 5);
        else stopWaves(0.6);
      }
    },
    sosDone(el, ev, ctx) {
      stop();
      finishGame(ctx);
      phase = 'after';
      ctx.rerender();
    },
    sosResult(el, ev, ctx) {
      const d = new Date();
      const at = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
      const today = store.today();
      const result = el.dataset.v;
      ctx.update((st) => {
        st.cravings = { ...(st.cravings || {}), [today]: [...(st.cravings?.[today] || []), { at, tool, result, ...(quiz?.cause ? { cause: quiz.cause } : {}) }] };
        return st;
      }, { quiet: true, render: false });
      if (result !== 'still') confetti(result === 'gone' ? 1 : 0.5);
      phase = 'done';
      ctx.rerender();
    },
    sosAgain(el, ev, ctx) {
      phase = 'pick';
      tool = null;
      quiz = null;
      game = null;
      ctx.rerender();
    },
  },
};

/** Entering the screen from elsewhere starts fresh. */
export function resetSos() {
  stop();
  phase = 'pick';
  tool = null;
  game = null;
  quiz = null;
}
