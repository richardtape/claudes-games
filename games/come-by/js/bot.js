// Come By's computer shepherd: iterative-deepening alpha-beta on the engine's pos.
//
//   const { move, score, depth, nodes } = think(state, { depth: 4, ms: 300, noise: 12, rand });
//
// `noise` blurs the choice among root moves (a shepherd who doesn't always find the best run);
// `ms` stops deepening once the budget is spent. Scores are from the mover's side, in points:
// a penned sheep is worth 1000.
import { toPos, genMoves, make, unmake, outcome, SHEEP, DOG, DX, DY } from './engine.js';

export const WIN = 100000;
const PEN = 1000;

export const WEIGHTS = {
  row: 14, // a sheep one row nearer your gate
  near: 26, // extra for a sheep within one scare of a gate
  behind: 3, // a dog with a sheep between it and its own gate
  centre: 1, // dogs off the side walls
};

/** Static value of a pos for seat 0 (south). */
export function evaluate(pos, w = WEIGHTS) {
  const { W, H, D, sheep, dogs, flee } = pos;
  let e = PEN * (pos.score[0] - pos.score[1]);
  const mid = (H - 1) / 2;
  for (let i = 0; i < sheep.length; i++) {
    const c = sheep[i];
    if (c < 0) continue;
    const y = (c / W) | 0;
    e += w.row * (y - mid);
    if (y >= H - flee) e += w.near;
    else if (y < flee) e -= w.near;
    for (let j = 0; j < D; j++) if (((dogs[j] / W) | 0) < y) e += w.behind;
    for (let j = D; j < 2 * D; j++) if (((dogs[j] / W) | 0) > y) e -= w.behind;
  }
  for (let j = 0; j < 2 * D; j++) {
    const x = dogs[j] % W;
    const edge = x === 0 || x === W - 1 ? 1 : 0;
    e += (j < D ? -1 : 1) * edge * w.centre * 4;
  }
  return e;
}

/** A small seeded generator for bots (mulberry32), so sims replay. */
export function botRng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const MAX_PLY = 24;
const bufs = Array.from({ length: MAX_PLY }, () => new Int32Array(256));
const ords = Array.from({ length: MAX_PLY }, () => new Int32Array(256));

/** Does a dog stopping on `to` scare anything? Cheap ordering hint: count of sheep around it. */
function around(pos, to) {
  const { W, H, board } = pos;
  const tx = to % W;
  const ty = (to / W) | 0;
  let n = 0;
  for (let d = 0; d < 8; d += pos.step) {
    const x = tx + DX[d];
    const y = ty + DY[d];
    if (x < 0 || x >= W || y < 0 || y >= H) continue;
    const v = board[y * W + x];
    if (v >= SHEEP && v < DOG) n++;
  }
  return n;
}

export function think(state, opts = {}) {
  const pos = toPos(state);
  return thinkPos(pos, opts);
}

export function thinkPos(pos, { depth = 4, ms = 0, noise = 0, rand = Math.random, weights = WEIGHTS, now = () => Date.now() } = {}) {
  const t0 = now();
  let nodes = 0;
  let stop = false;
  const killers = new Int32Array(MAX_PLY * 2).fill(-1);
  let pv = -1;

  function order(ply, n, first) {
    const buf = bufs[ply];
    const ord = ords[ply];
    for (let k = 0; k < n; k++) {
      const mv = buf[k];
      let s = around(pos, mv & 255) * 10;
      if (mv === first) s += 1000;
      else if (mv === killers[ply * 2] || mv === killers[ply * 2 + 1]) s += 5;
      ord[k] = s;
    }
    // insertion sort, best first
    for (let a = 1; a < n; a++) {
      const mv = buf[a];
      const s = ord[a];
      let b = a - 1;
      while (b >= 0 && ord[b] < s) {
        buf[b + 1] = buf[b];
        ord[b + 1] = ord[b];
        b--;
      }
      buf[b + 1] = mv;
      ord[b + 1] = s;
    }
  }

  function nega(d, ply, alpha, beta) {
    nodes++;
    const o = outcome(pos);
    if (o >= 0) {
      if (o === 2) return 0;
      return o === pos.turn ? WIN - ply : -(WIN - ply);
    }
    if (d <= 0) {
      const e = evaluate(pos, weights);
      return pos.turn === 0 ? e : -e;
    }
    if (ms && (nodes & 1023) === 0 && now() - t0 > ms) stop = true;
    if (stop) return 0;
    const buf = bufs[ply];
    const n = genMoves(pos, buf);
    if (n === 0) {
      const rec = make(pos, -1);
      const v = -nega(d - 1, ply + 1, -beta, -alpha);
      unmake(pos, rec);
      return v;
    }
    order(ply, n, -1);
    let best = -Infinity;
    for (let k = 0; k < n; k++) {
      const mv = buf[k];
      const rec = make(pos, mv);
      const v = -nega(d - 1, ply + 1, -beta, -alpha);
      unmake(pos, rec);
      if (stop) return 0;
      if (v > best) best = v;
      if (v > alpha) alpha = v;
      if (alpha >= beta) {
        if (killers[ply * 2] !== mv) {
          killers[ply * 2 + 1] = killers[ply * 2];
          killers[ply * 2] = mv;
        }
        break;
      }
    }
    return best;
  }

  const root = new Int32Array(256);
  const n = genMoves(pos, root);
  if (n === 0) return { move: -1, score: 0, depth: 0, nodes: 0, scored: [] };
  let result = null;
  for (let d = 1; d <= depth; d++) {
    bufs[0].set(root);
    order(0, n, pv);
    const list = Array.from(bufs[0].subarray(0, n));
    const scored = [];
    let best = -Infinity;
    for (const mv of list) {
      const rec = make(pos, mv);
      // Moves within `noise * 3` of the best get exact scores, so the noisy pick is fair.
      const floor = best === -Infinity ? -Infinity : best - noise * 3 - 1;
      const v = -nega(d - 1, 1, -Infinity, -floor);
      unmake(pos, rec);
      if (stop) break;
      scored.push({ mv, v });
      if (v > best) {
        best = v;
        pv = mv;
      }
    }
    if (stop) break;
    result = { scored, depth: d, best };
    if (best > WIN - 100) break; // a forced win is found: no need to look deeper
    if (ms && now() - t0 > ms * 0.5) break;
  }
  if (!result) {
    // Out of time before depth 1 finished (shouldn't happen): play anything legal.
    return { move: root[0], score: 0, depth: 0, nodes, scored: [] };
  }
  let pick = null;
  let pickV = -Infinity;
  for (const s of result.scored) {
    if (s.v < result.best - noise * 3 - 1) continue;
    const blurred = s.v + (noise ? (rand() + rand() + rand() - 1.5) * noise * 2 : 0);
    if (blurred > pickV) {
      pickV = blurred;
      pick = s;
    }
  }
  return { move: pick.mv, score: pick.v, best: result.best, depth: result.depth, nodes, scored: result.scored };
}

/** A legal move at random. */
export function randomMove(pos, rand = Math.random) {
  const buf = new Int32Array(256);
  const n = genMoves(pos, buf);
  return n ? buf[Math.floor(rand() * n)] : -1;
}

/**
 * "The one that got away": replay a finished game and find the turn where `seat` gave up most.
 * `start` is the opening state (before any move), `log` the moves as [dog, to]. Returns null when
 * nothing was worth a sheep, else { ply, state (JSON, before the move), played: { dog, to },
 * better: { dog, to }, loss, pens } where `pens` says the better move would have penned at once.
 */
export function review(start, log, seat, opts = {}) {
  try {
    return reviewGame(start, log, seat, opts);
  } catch {
    return null; // a log that doesn't replay (an old or hand-edited save) is nothing to regret
  }
}

function reviewGame(start, log, seat, { depth = 3 } = {}) {
  const s = JSON.parse(JSON.stringify(start));
  let worst = null;
  for (let k = 0; k < log.length; k++) {
    const [dog, to] = log[k];
    if (s.over) break;
    if (s.turn === seat && dog >= 0) {
      const pos = toPos(s);
      const best = thinkPos(pos, { depth, noise: 0 });
      const mv = (dog << 8) | to;
      if (best.move >= 0 && best.move !== mv) {
        const rec = make(pos, mv);
        const o = outcome(pos);
        let played;
        if (o >= 0) played = o === 2 ? 0 : o === seat ? WIN : -WIN;
        else played = -thinkPos(pos, { depth: Math.max(1, depth - 1), noise: 0 }).best;
        unmake(pos, rec);
        const loss = Math.min(best.best, 3 * PEN + 500) - Math.min(played, 3 * PEN + 500);
        if (loss >= PEN * 0.75 && (!worst || loss > worst.loss)) {
          const before = pos.score[seat];
          const r2 = make(pos, best.move);
          const pens = pos.score[seat] - before;
          unmake(pos, r2);
          worst = { ply: k, state: JSON.parse(JSON.stringify(s)), played: { dog, to }, better: { dog: best.move >> 8, to: best.move & 255 }, loss, pens };
        }
      }
    }
    const res = replay(s, dog, to);
    if (!res) break;
  }
  return worst;
}

function replay(s, dog, to) {
  // A light re-implementation of engine.play on the JSON state, through the pos.
  const pos = toPos(s);
  const mv = dog < 0 ? -1 : (dog << 8) | to;
  if (mv >= 0) {
    const n = genMoves(pos, bufs[0]);
    if (!Array.prototype.includes.call(bufs[0].subarray(0, n), mv)) return false; // the log has left the rails
  }
  const rec = make(pos, mv);
  for (let k = 0; k < rec.f.length; k += 5) {
    const pen = rec.f[k + 3];
    s.sheep[rec.f[k]] = pen >= 0 ? -1 : rec.f[k + 2];
    if (pen >= 0) s.pennedBy[rec.f[k]] = pen;
  }
  if (dog >= 0) s.dogs[dog] = to;
  s.score = pos.score.slice();
  s.winded = pos.winded;
  s.turn = pos.turn;
  s.ply = pos.ply;
  if (outcome(pos) >= 0) s.over = { winner: 0, why: 'x' };
  return true;
}
