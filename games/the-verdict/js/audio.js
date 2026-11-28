// The Verdict's sounds, all synthesised on shared/sfx.js.
import { createSfx, note } from '../../../shared/sfx.js';

export const sfx = createSfx('the-verdict');

let murmur = null;

export const S = {
  /** Picking up a card: a paper slide. */
  pick() {
    sfx.noise({ dur: 0.07, vol: 0.12, freq: 3200, type: 'highpass' });
  },
  /** Playing a card: paper on the table and a pencil scratch. */
  play() {
    sfx.noise({ dur: 0.12, vol: 0.2, freq: 1800, to: 900, type: 'bandpass', q: 1.5 });
    for (let i = 0; i < 3; i++) sfx.noise({ dur: 0.04, vol: 0.08, freq: 5000 + i * 700, type: 'bandpass', q: 6, delay: 0.05 + i * 0.045 });
  },
  /** Doubt landing on a juror: a soft wood block, higher as they near their threshold. */
  doubt(progress = 0, k = 0) {
    const f = note(Math.round(progress * 12) - 7, 523);
    sfx.tone({ freq: f, type: 'triangle', dur: 0.09, vol: 0.13, delay: k * 0.045 });
    sfx.noise({ dur: 0.025, vol: 0.06, freq: f * 2, type: 'bandpass', q: 8, delay: k * 0.045 });
  },
  /** A juror swayed: a little rising third. */
  swayed(k = 0) {
    sfx.arp([note(4, 523), note(7, 523), note(12, 523)], { step: 0.06, type: 'sine', dur: 0.22, vol: 0.1, delay: 0.12 + k * 0.08 });
  },
  /** Rebuttal: a firm thud on the desk. */
  rebut() {
    sfx.tone({ freq: 140, to: 70, type: 'sine', dur: 0.16, vol: 0.35 });
    sfx.noise({ dur: 0.08, vol: 0.18, freq: 500, type: 'lowpass' });
  },
  resolve() {
    sfx.tone({ freq: 392, type: 'sine', dur: 0.18, vol: 0.08 });
    sfx.tone({ freq: 587, type: 'sine', dur: 0.18, vol: 0.06, delay: 0.04 });
  },
  draw(k = 0) {
    sfx.noise({ dur: 0.05, vol: 0.07, freq: 2600 + k * 150, type: 'bandpass', q: 3, delay: k * 0.05 });
  },
  /** The prosecution's argument: a low brass stab. */
  argue(strength = 3) {
    const v = Math.min(0.16, 0.06 + strength * 0.012);
    sfx.tone({ freq: 98, type: 'sawtooth', dur: 0.45, vol: v, attack: 0.03 });
    sfx.tone({ freq: 147, type: 'sawtooth', dur: 0.4, vol: v * 0.7, attack: 0.03 });
    sfx.tone({ freq: 185, type: 'sawtooth', dur: 0.35, vol: v * 0.5, attack: 0.04 });
  },
  /** Guilt landing on a juror: a red-chalk slash. */
  guilt(k = 0) {
    sfx.noise({ dur: 0.09, vol: 0.14, freq: 1200, to: 400, type: 'bandpass', q: 2, delay: k * 0.04 });
  },
  unswayed(k = 0) {
    sfx.tone({ freq: note(-2, 330), to: note(-7, 330), type: 'triangle', dur: 0.25, vol: 0.09, delay: 0.1 + k * 0.06 });
  },
  /** The gavel: a sharp wooden crack with a body. */
  gavel(big = false) {
    sfx.noise({ dur: 0.06, vol: big ? 0.7 : 0.5, freq: 2200, type: 'bandpass', q: 1.2 });
    sfx.tone({ freq: big ? 180 : 220, to: 90, type: 'sine', dur: 0.22, vol: big ? 0.5 : 0.35 });
    sfx.tone({ freq: 880, to: 600, type: 'triangle', dur: 0.05, vol: 0.12 });
  },
  objection() {
    S.gavel(true);
    sfx.arp([392, 523, 659], { step: 0.05, type: 'square', dur: 0.1, vol: 0.05, delay: 0.12 });
  },
  bad() {
    sfx.tone({ freq: 160, to: 120, type: 'square', dur: 0.12, vol: 0.05 });
  },
  day() {
    sfx.tone({ freq: 659, type: 'sine', dur: 0.5, vol: 0.06 });
    sfx.tone({ freq: 988, type: 'sine', dur: 0.6, vol: 0.04, delay: 0.08 });
  },
  power() {
    sfx.arp([262, 330, 392, 523], { step: 0.05, type: 'triangle', dur: 0.18, vol: 0.08 });
  },
  coin() {
    sfx.arp([1318, 1760], { step: 0.06, type: 'square', dur: 0.08, vol: 0.04 });
  },
  /** A verdict vote: a piano-ish note, rising for Not guilty, low for Guilty. */
  vote(ng, k) {
    if (ng) {
      const f = note([0, 2, 4, 5, 7, 9, 11, 12, 14, 16, 17, 19][Math.min(k, 11)], 392);
      sfx.tone({ freq: f, type: 'triangle', dur: 0.6, vol: 0.14 });
      sfx.tone({ freq: f * 2, type: 'sine', dur: 0.4, vol: 0.04 });
    } else {
      sfx.tone({ freq: note(-12 - (k % 3), 330), type: 'triangle', dur: 0.6, vol: 0.13 });
      sfx.tone({ freq: note(-6 - (k % 3), 330), type: 'sine', dur: 0.4, vol: 0.05 });
    }
  },
  heartbeat() {
    sfx.tone({ freq: 60, to: 45, type: 'sine', dur: 0.14, vol: 0.4 });
    sfx.tone({ freq: 58, to: 42, type: 'sine', dur: 0.14, vol: 0.3, delay: 0.22 });
  },
  acquitted() {
    S.gavel(true);
    sfx.arp([392, 494, 587, 784, 988], { step: 0.09, type: 'triangle', dur: 0.5, vol: 0.12, delay: 0.25 });
  },
  convicted() {
    S.gavel(true);
    sfx.arp([294, 277, 233, 196], { step: 0.16, type: 'sawtooth', dur: 0.4, vol: 0.05, delay: 0.25 });
  },
  murmur(on) {
    if (on && !murmur) {
      murmur = sfx.hold({ kind: 'noise', freq: 420, type: 'bandpass', q: 0.8 });
      murmur?.set({ vol: 0.05 }, 0.6);
    } else if (!on && murmur) {
      murmur.set({ vol: 0 }, 0.4);
      const m = murmur;
      murmur = null;
      setTimeout(() => m.stop(), 500);
    }
  },
};
