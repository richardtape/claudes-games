// Asks the computer shepherd for a move. The search runs in a module worker; if a worker can't be
// started (an old browser, a test page) it runs here instead.
import { think, review as reviewHere } from './bot.js';

let worker = null;
let broken = false;
let seq = 0;
const waiting = new Map();

function ensure() {
  if (worker || broken) return worker;
  try {
    worker = new Worker(new URL('../bot-worker.js', import.meta.url), { type: 'module' });
    worker.onmessage = (e) => {
      const w = waiting.get(e.data.id);
      if (!w) return;
      waiting.delete(e.data.id);
      if (e.data.error) w.fallback();
      else w.resolve(e.data.result);
    };
    worker.onerror = () => {
      broken = true;
      worker = null;
      for (const w of waiting.values()) w.fallback();
      waiting.clear();
    };
  } catch {
    broken = true;
    worker = null;
  }
  return worker;
}

function post(msg, here) {
  return new Promise((resolve) => {
    const w = ensure();
    if (!w) return resolve(here());
    const id = ++seq;
    waiting.set(id, { resolve, fallback: () => resolve(here()) });
    w.postMessage({ ...msg, id });
  });
}

const toMove = (r) => ({ dog: r.move >> 8, to: r.move & 255, score: r.score, depth: r.depth, pass: r.move < 0 });

/** A move for the side to play: { dog, to, score, depth }. */
export function ask(state, opts = {}) {
  const o = { depth: opts.depth ?? 3, noise: opts.noise ?? 0, ms: opts.ms ?? 0 };
  return post({ kind: 'move', state, opts: o }, () => toMove(think(state, o)));
}

/** The move a seat most regrets in a finished game (see bot.js review). */
export function review(start, log, seat, opts = {}) {
  return post({ kind: 'review', start, log, seat, opts }, () => reviewHere(start, log, seat, opts));
}
