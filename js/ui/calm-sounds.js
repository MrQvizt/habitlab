// Sounds for the craving exercises: a calm voice for slow breathing and the sound of waves for the
// minute with eyes closed. Both are made on the device (the voice clips are embedded, the waves are
// synthesized from filtered noise), so they work offline, on the web and in the Android app.
import { audioContext } from './celebrate.js';
import { VOICE } from '../data/voice-clips.js';

const decoded = {};

function bytes(b64) {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out.buffer;
}

/** Decode the voice clips ahead of time so the first cue isn't late. */
export function preloadVoice() {
  try {
    const ac = audioContext();
    for (const k of Object.keys(VOICE)) {
      decoded[k] ||= ac.decodeAudioData(bytes(VOICE[k])).catch(() => null);
    }
  } catch (e) {
    /* audio unavailable */
  }
}

/** Say "Breathe in…" (which = 'in') or "Breathe out…" ('out'). */
export async function sayBreath(which) {
  try {
    preloadVoice();
    const buf = await decoded[which];
    if (!buf) return;
    const ac = audioContext();
    const src = ac.createBufferSource();
    const g = ac.createGain();
    g.gain.value = 0.9;
    src.buffer = buf;
    src.connect(g).connect(ac.destination);
    src.start();
  } catch (e) {
    /* audio unavailable */
  }
}

// A pentatonic scale, so every combo climbs and every note sounds good together.
const SCALE = [523.25, 587.33, 659.25, 783.99, 880, 1046.5, 1174.66, 1318.51];

/** A bright note for catching a word: higher with each step of the combo; golden adds a sparkle. */
export function pling(step = 1, gold = false) {
  try {
    const ac = audioContext();
    const now = ac.currentTime;
    const i = Math.max(0, Math.min(SCALE.length - 1, step - 1 + (gold ? 2 : 0)));
    const notes = gold ? [SCALE[i], SCALE[i] * 1.5, SCALE[i] * 2] : [SCALE[i]];
    notes.forEach((f, k) => {
      const t = now + k * 0.07;
      for (const [type, mult, vol] of [['sine', 1, 0.11], ['triangle', 2, 0.03]]) {
        const o = ac.createOscillator();
        const g = ac.createGain();
        o.type = type;
        o.frequency.value = f * mult;
        g.gain.setValueAtTime(0.0001, t);
        g.gain.exponentialRampToValueAtTime(vol, t + 0.01);
        g.gain.exponentialRampToValueAtTime(0.0001, t + 0.35);
        o.connect(g).connect(ac.destination);
        o.start(t);
        o.stop(t + 0.4);
      }
    });
  } catch (e) {
    /* audio unavailable */
  }
}

let waves = null;

/**
 * Gentle surf for `seconds`: deep noise through a low-pass filter that opens as each wave rolls in
 * and closes as it draws back, every 7–11 seconds, drifting left and right.
 */
export function startWaves(seconds = 70) {
  stopWaves(0);
  try {
    const ac = audioContext();
    const sr = ac.sampleRate;
    const buf = ac.createBuffer(2, sr * 8, sr);
    for (let ch = 0; ch < 2; ch++) {
      const d = buf.getChannelData(ch);
      let last = 0;
      for (let i = 0; i < d.length; i++) {
        last = (last + 0.02 * (Math.random() * 2 - 1)) / 1.02; // brown noise: soft, deep
        d[i] = last * 3.5;
      }
      // Cross-fade the loop point so it doesn't click.
      const f = Math.floor(sr * 0.25);
      for (let i = 0; i < f; i++) d[d.length - f + i] = d[d.length - f + i] * (1 - i / f) + d[i] * (i / f);
    }
    const src = ac.createBufferSource();
    src.buffer = buf;
    src.loop = true;
    const master = ac.createGain();
    master.gain.value = 0.0001;
    master.connect(ac.destination);
    // A low, steady rumble of the sea far off.
    const farF = ac.createBiquadFilter();
    farF.type = 'lowpass';
    farF.frequency.value = 380;
    const farG = ac.createGain();
    farG.gain.value = 0.18;
    src.connect(farF).connect(farG).connect(master);
    // The waves themselves.
    const waveF = ac.createBiquadFilter();
    waveF.type = 'lowpass';
    waveF.Q.value = 0.5;
    const waveG = ac.createGain();
    const pan = ac.createStereoPanner ? ac.createStereoPanner() : null;
    src.connect(waveF).connect(waveG);
    if (pan) waveG.connect(pan).connect(master);
    else waveG.connect(master);
    const now = ac.currentTime;
    let t = now;
    while (t < now + seconds) {
      const dur = 7 + Math.random() * 4;
      const rise = dur * (0.38 + Math.random() * 0.12);
      waveG.gain.setValueAtTime(0.08, t);
      waveG.gain.linearRampToValueAtTime(0.75 + Math.random() * 0.25, t + rise);
      waveG.gain.setTargetAtTime(0.08, t + rise, dur * 0.22);
      waveF.frequency.setValueAtTime(320, t);
      waveF.frequency.exponentialRampToValueAtTime(1100 + Math.random() * 700, t + rise);
      waveF.frequency.setTargetAtTime(320, t + rise, dur * 0.3);
      if (pan) pan.pan.setTargetAtTime((Math.random() - 0.5) * 0.7, t, dur * 0.3);
      t += dur;
    }
    master.gain.setTargetAtTime(0.8, now, 1.2); // fade in
    src.start();
    waves = { ac, src, master };
  } catch (e) {
    waves = null;
  }
}

/** Fade the waves out over about `fade` seconds. */
export function stopWaves(fade = 1.5) {
  if (!waves) return;
  const { ac, src, master } = waves;
  waves = null;
  try {
    const now = ac.currentTime;
    master.gain.cancelScheduledValues(now);
    master.gain.setValueAtTime(master.gain.value, now);
    master.gain.setTargetAtTime(0.0001, now, Math.max(0.01, fade / 4));
    src.stop(now + fade + 0.1);
  } catch (e) {
    /* already stopped */
  }
}
