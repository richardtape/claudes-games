// Come By's sounds, all synthesised on shared/sfx.js: a shepherd's whistle, paws, barks, bleats,
// the gate and a sheep bell, and a slow air on whistle and squeezebox for company.
import { createSfx, note } from '../../../shared/sfx.js';
import { createSequencer } from '../../../shared/seq.js';

export const sfx = createSfx('come-by');

const D = 587.33; // D5

export const S = {
  /** Picking a dog: a short "here" on the whistle. */
  pick() {
    sfx.tone({ freq: 1900, to: 2300, type: 'sine', dur: 0.07, vol: 0.09 });
  },
  /** Looking at a spot. */
  tick() {
    sfx.tone({ freq: 1250, type: 'sine', dur: 0.03, vol: 0.04 });
  },
  /** The command: come-bye (a rising pair) for seat 0, away (a falling pair) for seat 1. */
  whistle(seat = 0) {
    const [a, b] = seat === 0 ? [1700, 2500] : [2600, 1800];
    sfx.tone({ freq: a, to: a * 1.08, type: 'sine', dur: 0.09, vol: 0.12 });
    sfx.tone({ freq: b * 0.9, to: b, type: 'sine', dur: 0.16, vol: 0.13, delay: 0.1 });
    sfx.noise({ dur: 0.22, vol: 0.02, freq: 5000, type: 'highpass' });
  },
  /** Paws on turf: more of them for a longer run. */
  run(dist = 2, ms = 300) {
    const n = Math.min(8, 2 + dist * 2);
    for (let k = 0; k < n; k++) sfx.noise({ dur: 0.035, vol: 0.09, freq: 260 + (k % 2) * 90, type: 'lowpass', delay: (k * ms) / n / 1000 });
  },
  bark() {
    sfx.noise({ dur: 0.06, vol: 0.2, freq: 1000, q: 2.5, type: 'bandpass' });
    sfx.tone({ freq: 300, to: 170, type: 'square', dur: 0.07, vol: 0.07 });
  },
  /** A bleat: a buzzy note that wobbles. Each sheep has its own pitch. */
  baa(k = 0, delay = 0) {
    const f = [392, 440, 349, 466, 370, 415, 330, 494][k % 8];
    for (let g = 0; g < 9; g++) sfx.tone({ freq: f * (g % 2 ? 1.035 : 0.975), type: 'sawtooth', dur: 0.055, vol: g < 2 ? 0.03 : 0.045, delay: delay + g * 0.034, attack: 0.008 });
    sfx.noise({ dur: 0.3, vol: 0.02, freq: 1400, q: 3, type: 'bandpass', delay });
  },
  hooves(delay = 0) {
    for (let k = 0; k < 4; k++) sfx.noise({ dur: 0.025, vol: 0.06, freq: 600, type: 'lowpass', delay: delay + k * 0.05 });
  },
  /** A sheep through a gate: the hurdle clacks to and a bell rings; higher for yours. */
  pen(mine = true, k = 0) {
    const d = 0.1 + k * 0.12;
    sfx.noise({ dur: 0.05, vol: 0.3, freq: 1700, q: 1.4, type: 'bandpass', delay: d });
    sfx.tone({ freq: 260, to: 180, type: 'triangle', dur: 0.09, vol: 0.2, delay: d });
    const f = mine ? note(5, D) : note(-2, D);
    sfx.tone({ freq: f, type: 'sine', dur: 0.7, vol: 0.1, delay: d + 0.05 });
    sfx.tone({ freq: f * 2.76, type: 'sine', dur: 0.35, vol: 0.04, delay: d + 0.05 });
  },
  thud() {
    sfx.noise({ dur: 0.08, vol: 0.16, freq: 300, type: 'lowpass' });
  },
  nope() {
    sfx.tone({ freq: 170, to: 130, type: 'square', dur: 0.1, vol: 0.04 });
  },
  click() {
    sfx.noise({ dur: 0.03, vol: 0.1, freq: 2400, type: 'highpass' });
  },
  /** "That'll do": the long falling whistle, then a turn of the tune. */
  win() {
    sfx.tone({ freq: 2400, to: 1500, type: 'sine', dur: 0.5, vol: 0.12 });
    [0, 4, 7, 12, 7, 12, 16].forEach((n, i) => sfx.tone({ freq: note(n, D / 2), type: 'triangle', dur: 0.22, vol: 0.11, delay: 0.55 + i * 0.11 }));
  },
  lose() {
    [7, 3, 0, -5].forEach((n, i) => sfx.tone({ freq: note(n, D / 2), type: 'triangle', dur: 0.3, vol: 0.09, delay: i * 0.17 }));
  },
  shared() {
    [0, 7, 0].forEach((n, i) => sfx.tone({ freq: note(n, D / 2), type: 'triangle', dur: 0.3, vol: 0.09, delay: i * 0.17 }));
  },
  dusk() {
    sfx.tone({ freq: note(-12, D), type: 'sine', dur: 1.2, vol: 0.08, attack: 0.2 });
    sfx.tone({ freq: note(-5, D), type: 'sine', dur: 1.2, vol: 0.05, attack: 0.3 });
  },
};

// ── the tune: a slow air in D, 3/4, on a tin whistle over a squeezebox drone ────────────────
// One entry per bar: [whistle notes as semitones above D5, one per beat (null = hold)].
const AIR = [
  [0, 4, 7], [9, 7, 4], [2, 4, 0], [-3, null, null],
  [0, 4, 7], [9, 12, 9], [7, 4, 2], [0, null, null],
  [12, 11, 9], [7, 4, 7], [9, 7, 4], [2, null, null],
  [0, 4, 7], [9, 7, 4], [2, 0, -1], [0, null, null],
];
const DRONE = [0, 0, -5, -5, 0, 0, -5, 0, 5, 0, -5, -5, 0, 0, -5, 0]; // chord root per bar, relative to D3

let wanted = false;
const seq = createSequencer(sfx, {
  bpm: 84,
  steps: AIR.length * 12,
  onStep(step, at) {
    const bar = Math.floor(step / 12);
    const beat = Math.floor((step % 12) / 4);
    if (step % 4 !== 0) return;
    const n = AIR[bar][beat];
    if (n !== null) {
      const f = note(n, D);
      sfx.tone({ freq: f, type: 'sine', dur: 0.62, vol: 0.05, attack: 0.03, at });
      sfx.tone({ freq: f * 2, type: 'sine', dur: 0.3, vol: 0.008, attack: 0.02, at });
    }
    if (beat === 0) {
      const root = note(DRONE[bar], D / 4);
      sfx.tone({ freq: root, type: 'triangle', dur: 2.1, vol: 0.05, attack: 0.25, at });
      sfx.tone({ freq: root * 1.5, type: 'triangle', dur: 2.1, vol: 0.03, attack: 0.3, at });
    }
  },
});

export const music = {
  get on() {
    return wanted;
  },
  /** Ask for the tune (it only plays while the page is showing). */
  set(on) {
    wanted = on;
    if (on && !document.hidden) seq.start();
    else seq.stop();
  },
  hidden() {
    seq.stop();
  },
  shown() {
    if (wanted) seq.start();
  },
};
