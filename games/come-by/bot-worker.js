// The computer shepherd thinks here, off the page's thread, so dogs keep running while it does.
import { think, review } from './js/bot.js';

self.onmessage = (e) => {
  const { id, kind, state, opts, log, start, seat } = e.data;
  try {
    if (kind === 'review') self.postMessage({ id, result: review(start, log, seat, opts) });
    else {
      const r = think(state, opts);
      self.postMessage({ id, result: { dog: r.move >> 8, to: r.move & 255, score: r.score, depth: r.depth, pass: r.move < 0 } });
    }
  } catch (err) {
    self.postMessage({ id, error: String(err?.message || err) });
  }
};
