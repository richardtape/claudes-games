import test from 'node:test';
import assert from 'node:assert/strict';
import { dailyGather, solve, greedy, gatherRun, RUNS } from '../js/gather.js';
import { fieldGame } from '../js/engine.js';

test('the solver finds the most that can be penned, and its line really pens them', () => {
  const s = fieldGame(['. . . . V', '. . . . .', '. . . . .', '. . A . .', '. o . o .', '. . . . .', '. . o . .'], { rules: { target: 99, cap: 999 } });
  const sol = solve(s, 2);
  assert.ok(sol.best >= 1, `best ${sol.best}`);
  assert.ok(sol.firsts.length >= 1);
  const g = { s: JSON.parse(JSON.stringify(s)), best: sol.best, left: 2 };
  for (const m of sol.line) if (!g.s.over) assert.ok(gatherRun(g, m.dog, m.to).ok);
  assert.equal(g.s.score[0], sol.best);
  assert.equal(g.s.over.winner, 0);
});

test('a day’s gather is the same every time, solvable, and not solved by greed', () => {
  const dates = ['2026-11-29', '2026-11-30', '2026-12-01', '2026-12-25', '2027-01-01', '2027-02-14'];
  for (const d of dates) {
    const a = dailyGather(d);
    const b = dailyGather(d);
    assert.equal(JSON.stringify(a), JSON.stringify(b), d);
    assert.ok(a.best >= 3 && a.best <= 5, `${d}: best ${a.best}`);
    assert.ok(greedy(a.s) < a.best, `${d}: greed solves it`);
    const sol = solve(a.s);
    assert.equal(sol.best, a.best);
    const g = { s: JSON.parse(JSON.stringify(a.s)), best: a.best, left: RUNS };
    for (const m of sol.line) if (!g.s.over) assert.ok(gatherRun(g, m.dog, m.to).ok, d);
    assert.equal(g.s.over?.winner, 0, `${d}: the solver's line should solve it`);
    // every piece on its own cell
    const cells = [...a.s.sheep, ...a.s.dogs, ...a.s.walls];
    assert.equal(new Set(cells).size, cells.length, d);
  }
  assert.notEqual(JSON.stringify(dailyGather('2026-11-29').s.sheep), JSON.stringify(dailyGather('2026-11-30').s.sheep));
});

test('three runs and no more; falling short ends it unsolved', () => {
  const a = dailyGather('2026-11-29');
  const g = { s: JSON.parse(JSON.stringify(a.s)), best: 99, left: RUNS };
  const idle = () => {
    // any legal run for seat 0
    const sol = solve(g.s, 1);
    return sol.line[0];
  };
  for (let k = 0; k < RUNS; k++) {
    const m = idle();
    assert.ok(gatherRun(g, m.dog, m.to).ok);
    assert.equal(g.s.turn, 0, 'it is always your run');
  }
  assert.equal(g.left, 0);
  assert.equal(g.s.over.winner, 1);
  assert.equal(gatherRun(g, 0, 0).ok, false);
});
