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
// - Keep or let go: your reasons and the craving's usual excuses ("just this once", "I deserve it")
//   drift down; you keep the reasons and bin the excuses. Spotting permission-giving thoughts is a
//   core step of CBT for weight loss (Beck), and physically throwing a written thought away made
//   people rely on it less (Briñol 2013). Only words appear, never food, so it can't feed the picture.
import { esc, icon } from '../ui/dom.js';
import * as store from '../store.js';
import { valueInfo, reasonLine } from '../data/affirmations.js';
import { chime, confetti, buzz } from '../ui/celebrate.js';
import { sayBreath, preloadVoice, startWaves, stopWaves } from '../ui/calm-sounds.js';

export const TOOLS = {
  puzzle: { emoji: '🧩', title: 'Tile puzzle', min: 3, why: 'A visual puzzle crowds out the picture in your head that keeps the craving going.' },
  sort: { emoji: '💛', title: 'Keep or let go', min: 2, why: 'Words drift down. Keep your reasons, throw the craving’s excuses in the bin.' },
  breathe: { emoji: '🌬️', title: 'Slow breathing', min: 1, why: 'A calm voice guides you: in for 4, out for 6. Slower breathing helps you pause before deciding.' },
  eyes: { emoji: '😌', title: 'One minute, eyes closed', min: 1, why: 'Close your eyes and listen to the waves. Let thoughts pass like clouds. A soft chime ends the minute.' },
  surf: { emoji: '🌊', title: 'Surf the urge', min: 2, why: 'Cravings rise, peak and fade like a wave. Watch it instead of obeying it.' },
  walk: { emoji: '🚶', title: 'Walk it off', min: 10, why: 'A brisk walk lowered urges during the walk and for a while after. Even 10 minutes helps.' },
  water: { emoji: '💧', title: 'A glass of water', min: 1, why: 'Thirst can feel like hunger. Drink a full glass slowly, then check in again.' },
};

const SURF = ['Notice where you feel the craving — mouth, stomach, chest, hands.', 'Rate it from 1 to 10. Just notice the number.', 'Breathe into that spot. You don’t have to do anything about it.', 'Watch it change. Is it stronger, weaker, moving?', 'It’s a wave: it builds, peaks and falls. You’re riding it.', 'Notice: you’ve been feeling it and nothing happened. You chose.'];

// Keep or let go: the craving's excuses (never a food) and, mixed in, reasons to keep.
export const EXCUSES = ['Just this once', 'I deserve it', 'Start again Monday', 'Today’s already ruined', 'One won’t hurt', 'Nobody will know', 'I can’t stand this feeling', 'I’ve earned it', 'Too tired to care', 'What’s the point', 'I’ll make up for it later', 'I always give in anyway'];
const GENERIC_REASONS = ['More energy', 'Sleep better', 'Feel strong', 'Move freely', 'Be proud of myself', 'Feel good in my body', 'A long, healthy life', 'Keep up with the people I love', 'Confidence', 'A calm mind', 'Breathe easier', 'Feel free'];

let tool = null; // running tool id
let phase = 'pick'; // pick | run | after | done
let timer = null;
let endsAt = 0;
let tiles = [];
let soundOn = true; // the speaker button on the breathing and eyes-closed screens
let game = null; // keep or let go: { reasons, queue, words, kept, binned, nextAt, last }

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

/** The next words to fall: reasons and excuses taking turns, roughly, in a random order. */
function refill(g) {
  const rs = shuffle(g.reasons).map((text) => ({ text, kind: 'reason' }));
  const ex = shuffle(EXCUSES).map((text) => ({ text, kind: 'excuse' }));
  const out = [];
  while (rs.length || ex.length) {
    const first = Math.random() < 0.5 ? rs : ex;
    const other = first === rs ? ex : rs;
    if (first.length) out.push(first.shift());
    if (other.length) out.push(other.shift());
  }
  g.queue.push(...out);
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

// ---------- keep or let go ----------
function gameHtml() {
  return `<p class="muted sos-game-help">Tap the words worth keeping. Drag or flick the craving’s excuses into the bin.</p>
    <div class="sos-arena" data-arena role="group" aria-label="Falling words. Enter keeps a word, Delete bins it.">
      <p class="sos-hint" data-hint role="status" aria-live="polite"></p>
      <div class="sos-zone keep" data-zone="keep"><span aria-hidden="true">💛</span> Keep <b data-kept>${game?.kept.length || 0}</b></div>
      <div class="sos-zone bin" data-zone="bin"><span aria-hidden="true">🗑️</span> Bin <b data-binned>${game?.binned || 0}</b></div>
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
  const zone = (k) => arena.querySelector(`[data-zone=${k}]`);
  let hintTimer = null;
  const say = (text) => {
    hint.textContent = text;
    hint.classList.add('on');
    clearTimeout(hintTimer);
    hintTimer = setTimeout(() => hint.classList.remove('on'), 2600);
  };
  const place = (w) => (w.el.style.transform = `translate(${w.x}px, ${w.y}px)`);
  const draw = (w) => {
    const el = document.createElement('button');
    el.type = 'button';
    el.className = `sos-word ${w.kind}`;
    el.textContent = w.text;
    el.setAttribute('aria-label', `${w.text}. Enter to keep, Delete to bin.`);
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
      } else if (e.key === 'Delete' || e.key === 'Backspace') {
        e.preventDefault();
        bin(w);
      }
    });
    el.addEventListener('click', (e) => e.preventDefault());
  };
  const remove = (w) => {
    game.words = game.words.filter((x) => x !== w);
  };
  // Fly the word into a zone and drop it there.
  const flyTo = (w, k) => {
    remove(w);
    const z = zone(k).getBoundingClientRect();
    const a = arena.getBoundingClientRect();
    const tx = z.left - a.left + z.width / 2 - w.w / 2;
    const ty = z.top - a.top + z.height / 2 - w.el.offsetHeight / 2;
    w.el.classList.add(k === 'keep' ? 'kept' : 'binned');
    w.el.style.transform = `translate(${tx}px, ${ty}px) scale(.3) rotate(${k === 'bin' ? 200 : 0}deg)`;
    w.el.disabled = true;
    zone(k).classList.remove('pulse');
    void zone(k).offsetWidth;
    zone(k).classList.add('pulse');
    setTimeout(() => w.el.remove(), reduced() ? 0 : 520);
  };
  const keep = (w) => {
    if (w.kind === 'excuse') {
      // Gently: that one belongs in the bin.
      w.el.classList.remove('shake');
      void w.el.offsetWidth;
      w.el.classList.add('shake');
      say('That’s the craving talking. Flick it into the bin.');
      return;
    }
    if (!game.kept.includes(w.text)) game.kept.push(w.text);
    arena.querySelector('[data-kept]').textContent = game.kept.length;
    flyTo(w, 'keep');
    if (sound) chime('tick');
    if (haptic) buzz(10);
  };
  const bin = (w) => {
    game.binned++;
    arena.querySelector('[data-binned]').textContent = game.binned;
    flyTo(w, 'bin');
    if (w.kind === 'excuse' && game.binned === 1) say('Gone. A thought is just a thought.');
    if (haptic) buzz([8, 30, 8]);
  };
  const grab = (w, e) => {
    if (w.el.disabled) return;
    e.preventDefault();
    w.drag = { x0: e.clientX, y0: e.clientY, wx: w.x, wy: w.y, t0: performance.now(), lx: e.clientX, ly: e.clientY, lt: performance.now(), vx: 0, vy: 0 };
    w.el.classList.add('held');
    w.el.setPointerCapture?.(e.pointerId);
    const move = (ev) => {
      const d = w.drag;
      if (!d) return;
      const now = performance.now();
      const dt = Math.max(1, now - d.lt);
      d.vx = (ev.clientX - d.lx) / dt;
      d.vy = (ev.clientY - d.ly) / dt;
      d.lx = ev.clientX;
      d.ly = ev.clientY;
      d.lt = now;
      w.x = d.wx + ev.clientX - d.x0;
      w.y = d.wy + ev.clientY - d.y0;
      place(w);
    };
    const up = (ev) => {
      w.el.removeEventListener('pointermove', move);
      w.el.removeEventListener('pointerup', up);
      w.el.removeEventListener('pointercancel', up);
      const d = w.drag;
      w.drag = null;
      w.el.classList.remove('held');
      if (!d || ev.type === 'pointercancel') return;
      const moved = Math.hypot(ev.clientX - d.x0, ev.clientY - d.y0);
      if (moved < 10 && performance.now() - d.t0 < 600) return keep(w);
      const over = (k) => {
        const r = zone(k).getBoundingClientRect();
        return ev.clientX >= r.left - 20 && ev.clientX <= r.right + 20 && ev.clientY >= r.top - 30 && ev.clientY <= r.bottom + 20;
      };
      if (over('bin')) return bin(w);
      if (over('keep')) return keep(w);
      const speed = Math.hypot(d.vx, d.vy);
      if (speed > 0.6) return d.vx < -0.3 && w.kind === 'reason' ? keep(w) : bin(w); // a flick throws it away
    };
    w.el.addEventListener('pointermove', move);
    w.el.addEventListener('pointerup', up);
    w.el.addEventListener('pointercancel', up);
  };
  for (const w of game.words) draw(w);
  const frame = (now) => {
    if (!arena.isConnected || !game) return;
    const dt = Math.min(0.1, (now - (game.last || now)) / 1000);
    game.last = now;
    const h = arena.clientHeight;
    const speed = h / (reduced() ? 16 : 11); // px per second: a word takes ~11 s to fall
    if (now >= game.nextAt && game.words.length < 5) {
      if (!game.queue.length) refill(game);
      const w = { ...game.queue.shift(), y: -40 };
      game.words.push(w);
      draw(w);
      game.nextAt = now + 2200 + Math.random() * 900;
    }
    for (const w of [...game.words]) {
      if (w.drag) continue;
      w.y += speed * dt;
      place(w);
      // Untouched words drift past and fade: thoughts pass by themselves.
      if (w.y > h - 70) {
        remove(w);
        w.el.classList.add('gone');
        w.el.disabled = true;
        setTimeout(() => w.el.remove(), 600);
      }
    }
    requestAnimationFrame(frame);
  };
  game.last = 0;
  if (!game.nextAt) game.nextAt = performance.now() + 300;
  requestAnimationFrame(frame);
}

export default {
  render(state) {
    if (phase === 'run' && tool) return `<div class="sos-page">${runHtml()}</div>`;
    if (phase === 'after') {
      const kept = tool === 'sort' && game?.kept.length
        ? `<p class="sos-kicker" style="text-align:center">You kept</p><div class="sos-kept">${game.kept.map((k) => `<span class="sos-chip">💛 ${esc(k)}</span>`).join('')}</div>`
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
      phase = 'run';
      endsAt = Date.now() + TOOLS[tool].min * 60000;
      if (tool === 'puzzle') shuffleTiles();
      if (tool === 'sort') game = { reasons: gameReasons(ctx.state), queue: [], words: [], kept: [], binned: 0, nextAt: 0, last: 0 };
      // Started by a tap, so the browser lets sound play now.
      if (tool === 'breathe' && soundOn && ctx.state.game?.sound !== false) {
        preloadVoice();
        setTimeout(() => sayBreath('in'), 300);
      }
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
      phase = 'after';
      ctx.rerender();
    },
    sosResult(el, ev, ctx) {
      const d = new Date();
      const at = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
      const today = store.today();
      const result = el.dataset.v;
      ctx.update((st) => {
        st.cravings = { ...(st.cravings || {}), [today]: [...(st.cravings?.[today] || []), { at, tool, result }] };
        return st;
      }, { quiet: true, render: false });
      if (result !== 'still') confetti(result === 'gone' ? 1 : 0.5);
      phase = 'done';
      ctx.rerender();
    },
    sosAgain(el, ev, ctx) {
      phase = 'pick';
      tool = null;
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
}
