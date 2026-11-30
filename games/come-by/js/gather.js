// Today's gather: a daily puzzle on Come By's rules. No rival moves: you get three runs, and the
// job is to pen as many sheep as can be penned. Sheep that leave over the north wall are strays.
// The rival's dogs lie where they are and only get in the way. The winded rule still holds from
// one run to the next, so the same sheep can't be driven twice running.
//
// A day's field is made from its date alone (seeded, integer maths only), so everyone gets the
// same one. Candidates are thrown until one is a real puzzle: at least three can be penned, going
// for the most sheep on every run falls short, and only a few first runs lead to the best.
import { newGame, toPos, genMoves, make, unmake, play } from './engine.js';
import { createRng } from '../../../shared/rng.js';

export const RUNS = 3;
const W = 7;
const H = 9;

/** The most sheep seat 0 can pen in `runs` runs from `s`, with one line that does it and every first run that can. */
export function solve(s, runs = RUNS) {
  const pos = toPos({ ...s, turn: 0 });
  const bufs = Array.from({ length: runs }, () => new Int32Array(256));
  const start = pos.score[0];
  let best = -1;
  let bestStrays = 99;
  let line = [];
  const firsts = new Map(); // first move -> best pens after it
  const cur = [];
  const strays0 = pos.score[1];
  function dfs(d) {
    const pens = pos.score[0] - start;
    const strays = pos.score[1] - strays0;
    if (d === runs || pos.left === 0) {
      if (pens > best || (pens === best && strays < bestStrays)) {
        best = pens;
        bestStrays = strays;
        line = cur.slice();
      }
      if (cur.length) firsts.set(cur[0], Math.max(firsts.get(cur[0]) ?? -1, pens));
      return;
    }
    pos.turn = 0;
    const n = genMoves(pos, bufs[d]);
    for (let k = 0; k < n; k++) {
      const mv = bufs[d][k];
      pos.turn = 0;
      const rec = make(pos, mv);
      cur.push(mv);
      dfs(d + 1);
      cur.pop();
      unmake(pos, rec);
    }
  }
  dfs(0);
  return {
    best,
    line: line.map((mv) => ({ dog: mv >> 8, to: mv & 255 })),
    firsts: [...firsts].filter(([, v]) => v === best).map(([mv]) => ({ dog: mv >> 8, to: mv & 255 })),
  };
}

/** What you get by taking the most sheep you can on every run (the first such move each time). */
export function greedy(s, runs = RUNS) {
  const pos = toPos({ ...s, turn: 0 });
  const buf = new Int32Array(256);
  const start = pos.score[0];
  for (let d = 0; d < runs; d++) {
    pos.turn = 0;
    const n = genMoves(pos, buf);
    let pick = -1;
    let most = -1;
    for (let k = 0; k < n; k++) {
      const before = pos.score[0];
      const rec = make(pos, buf[k]);
      const got = pos.score[0] - before;
      unmake(pos, rec);
      pos.turn = 0;
      if (got > most) {
        most = got;
        pick = buf[k];
      }
    }
    if (pick < 0) break;
    pos.turn = 0;
    make(pos, pick);
  }
  return pos.score[0] - start;
}

function candidate(rng) {
  const used = new Set();
  const take = (y0, y1) => {
    for (let guard = 0; guard < 200; guard++) {
      const c = rng.int(y0, y1) * W + rng.int(0, W - 1);
      if (!used.has(c)) {
        used.add(c);
        return c;
      }
    }
    return -1;
  };
  const walls = Array.from({ length: rng.int(2, 4) }, () => take(1, H - 2));
  const mine = [take(3, H - 1), take(3, H - 1), take(4, H - 1)];
  const theirs = [take(0, 3), take(0, 4), take(0, 4)];
  const sheep = Array.from({ length: rng.int(7, 9) }, () => take(2, H - 1));
  return { dogs: [...mine, ...theirs], sheep, walls };
}

/** The gather for a date string ("2026-11-29"): { s, best, date }. Always the same for the same date. */
export function dailyGather(date) {
  let fallback = null;
  for (let a = 0; a < 300; a++) {
    const rng = createRng(`gather:${date}:${a}`);
    const L = candidate(rng);
    const s = newGame({ rules: { W, H, dogs: 3, sheep: L.sheep.length, target: 99, cap: 999 }, layout: L, first: 0, field: 'gather' });
    const sol = solve(s);
    if (sol.best < 3) continue;
    s.slots = sol.best; // the fold is drawn with exactly the room the answer needs
    if (!fallback) fallback = { s, best: sol.best, date };
    if (sol.best > 5 || sol.firsts.length > 4 || greedy(s) >= sol.best) continue;
    return { s, best: sol.best, date };
  }
  return fallback;
}

/**
 * One run of the gather on its state `g` = { s, best, left } (left = runs to go). Returns the
 * engine's { ok, events }; when the runs are spent, s.over says whether the best was reached.
 */
export function gatherRun(g, dog, to) {
  if (g.left <= 0 || g.s.over) return { ok: false, why: 'over' };
  g.s.turn = 0;
  const res = play(g.s, dog, to);
  if (!res.ok) return res;
  g.s.turn = 0;
  g.left--;
  const noneLeft = g.s.sheep.every((c) => c < 0);
  if (g.left === 0 || noneLeft || g.s.score[0] >= g.best) {
    g.s.over = { winner: g.s.score[0] >= g.best ? 0 : 1, why: 'gather' };
    res.events.push({ type: 'over', ...g.s.over });
  }
  return res;
}

/**
 * The gather as a table (the same API as js/table.js, so the page plays it like any game):
 * act(0, { type: 'move', dog, to }) runs a dog, { type: 'rematch' } starts the day's field again.
 */
export function gatherTable({ date, onChange = () => {} }) {
  const day = dailyGather(date);
  const fresh = () => ({ s: JSON.parse(JSON.stringify(day.s)), best: day.best, left: RUNS });
  const T = {
    g: fresh(),
    id: 1,
    date,
    best: day.best,
    get s() {
      return T.g.s;
    },
    view: () => ({ s: T.g.s, id: T.id, wins: [0, 0], field: 'gather', names: ['You', 'Strays'], again: [false, false], gather: { left: T.g.left, best: T.best, date, tries: T.id } }),
    act(seat, a) {
      if (!a || seat !== 0) return { ok: false, why: 'not yours' };
      if (a.id !== undefined && a.id !== T.id) return { ok: false, why: 'stale' };
      let res;
      if (a.type === 'move') {
        if (a.ply !== undefined && a.ply !== T.g.s.ply) return { ok: false, why: 'stale' };
        res = gatherRun(T.g, a.dog, a.to);
      } else if (a.type === 'rematch') {
        T.g = fresh();
        T.id++;
        res = { ok: true, events: [{ type: 'rematch' }] };
      } else return { ok: false, why: 'unknown action' };
      if (res.ok) onChange({ seat, type: a.type, events: res.events, id: T.id, ply: T.g.s.ply });
      return res;
    },
    poke() {},
    close() {},
  };
  return T;
}
