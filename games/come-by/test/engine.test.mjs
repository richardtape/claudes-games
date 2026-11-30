import test from 'node:test';
import assert from 'node:assert/strict';
import { newGame, fieldGame, parseField, legalMoves, play, preview, toPos, genMoves, make, unmake, outcome, mirror, DEFAULT_RULES } from '../js/engine.js';
import { botRng, randomMove } from '../js/bot.js';

const at = (x, y, W = 7) => y * W + x;
const small = (rows, opts = {}) => fieldGame(rows, { rules: { target: 2, ...opts.rules }, first: opts.first ?? 0 });

test('the standard opening is the same from both ends', () => {
  const s = newGame();
  const { W, H } = s.rules;
  const sheep = new Set(s.sheep);
  for (const c of s.sheep) assert.ok(sheep.has(mirror(c, W, H)), `sheep ${c} has no mirror`);
  assert.equal(s.sheep.length, DEFAULT_RULES.sheep);
  const south = s.dogs.slice(0, 3).map((c) => mirror(c, W, H)).sort();
  assert.deepEqual(south, s.dogs.slice(3).sort());
});

test('a dog runs in straight lines and stops short of anything in the way', () => {
  const s = small(['. . . . .', '. . . . .', '. . A . o', '. . . . .', 'V . # . .', '. . . . .'], { rules: { target: 1 } });
  const dests = legalMoves(s).map((m) => m.to).sort((a, b) => a - b);
  const W = 5;
  const want = [
    at(2, 1, W), at(2, 0, W), // north
    at(3, 1, W), at(4, 0, W), // north-east
    at(3, 2, W), // east, stopped by the sheep
    at(3, 3, W), at(4, 4, W), // south-east
    at(2, 3, W), // south, stopped by the boulder
    at(1, 3, W), // south-west, stopped by the rival's dog
    at(1, 2, W), at(0, 2, W), // west
    at(1, 1, W), at(0, 0, W), // north-west
  ].sort((a, b) => a - b);
  assert.deepEqual(dests, want);
});

test('sheep beside the dog bolt directly away, two cells, and stop short of what is in the way', () => {
  const s = small([
    '. . . . . . V',
    '. . . . # . .',
    '. . o . . . .',
    '. . . . o . .',
    '. . o . . o .',
    '. . . o . . .',
    '. . . . . . .',
    '. . . . . . .',
    '. . . . A . .',
  ]);
  const res = play(s, 0, at(4, 4));
  assert.ok(res.ok, res.why);
  const flee = Object.fromEntries(res.events.filter((e) => e.type === 'flee').map((e) => [e.from, e]));
  assert.equal(Object.keys(flee).length, 3);
  assert.equal(flee[at(5, 4)].to, at(6, 4), 'east: one cell, then the side wall');
  assert.equal(flee[at(3, 5)].to, at(1, 7), 'south-west: two cells');
  assert.equal(flee[at(4, 3)].to, at(4, 2), 'north: one cell, then the boulder');
  assert.equal(s.sheep.includes(at(2, 4)), true, 'two cells away: not scared');
  assert.equal(s.sheep.includes(at(2, 2)), true);
});

test('a sheep that runs out over a home wall is penned for that wall’s shepherd, whoever scared it', () => {
  const s = small(['. . . V .', '. o . . .', '. . . . .', '. . o . .', '. . . . A']);
  // Seat 0 runs to (2,2): the sheep at (1,1) is north-west of it and bolts out over the north wall.
  let res = play(s, 0, at(2, 2, 5));
  assert.ok(res.ok);
  const pens = res.events.filter((e) => e.type === 'flee' && e.pen >= 0);
  assert.equal(pens.length, 2, 'the north-west sheep and the south sheep both leave');
  assert.deepEqual(s.score, [1, 1]);
  assert.deepEqual(s.pennedBy.slice().sort(), [0, 1]);
  assert.deepEqual(s.sheep, [-1, -1]);
});

test('a winded sheep ignores the very next dog, then can be scared again', () => {
  const s = small(['. . . . V', '. . . . .', '. . . . .', '. . o . .', '. . . . .', '. . . . .', '. . A . .'], { rules: { target: 1 } });
  const W = 5;
  play(s, 0, at(2, 4, W)); // south of the sheep: it runs north two cells
  assert.equal(s.sheep[0], at(2, 1, W));
  assert.equal(preview(s, 1, at(3, 0, W)).flights.length, 0, 'winded: the rival cannot turn it straight back');
  play(s, 1, at(4, 1, W)); // elsewhere
  const again = preview(s, 0, at(2, 2, W));
  assert.equal(again.flights.length, 1, 'a turn later it runs again');
  assert.equal(again.flights[0].pen, 1, 'out over the north wall: the rival pens it');
});

test('a sheep bolting diagonally into a side wall glances off it; one running at it squarely stops', () => {
  const s = small(['V . . . .', '. . . . .', '. . . . o', '. . . . .', '. . . . .', '. . . . .', 'A . . . .']);
  const W = 5;
  play(s, 0, at(3, 0 + 6, W)); // shuffle along the home row
  play(s, 1, at(1, 0, W));
  // Dog to (3,1): the sheep at (4,2) is south-east of it, runs at the wall and glances south-west.
  const res = play(s, 0, at(3, 1, W));
  assert.ok(res.ok, res.why);
  const f = res.events.find((e) => e.type === 'flee');
  assert.equal(f.to, at(2, 4, W));
  assert.equal(f.steps, 2);
});

test('a glance in the corner still carries a sheep out through the gate', () => {
  const s = small(['V . . . .', '. . . . .', '. . . . .', '. . . . .', '. . . A .', '. . . . .', '. . . . o']);
  const W = 5;
  const res = play(s, 0, at(3, 5, W));
  const f = res.events.find((e) => e.type === 'flee');
  assert.equal(f.pen, 0);
  assert.deepEqual(s.score, [1, 0]);
});

test('reaching the target ends the game; moves after that are refused', () => {
  const s = small(['V . . . .', '. . . . .', '. . . . .', '. . o . .', '. . . . .', 'A . o . .'], { rules: { target: 1 } });
  const W = 5;
  const res = play(s, 0, at(1, 4, W)); // north-west of the home-row sheep: it glances... no: it runs south-east, out
  assert.ok(res.ok);
  assert.deepEqual(s.over, { winner: 0, why: 'pens' });
  assert.equal(res.events.at(-1).type, 'over');
  assert.equal(play(s, 3, at(1, 0, W)).ok, false);
  assert.deepEqual(legalMoves(s), []);
});

test('an illegal move changes nothing', () => {
  const s = newGame();
  const before = JSON.stringify(s);
  assert.equal(play(s, 3, 10).ok, false, "not this seat's dog");
  assert.equal(play(s, 0, at(0, 0)).ok, false, 'not on a line');
  assert.equal(JSON.stringify(s), before);
});

test('dusk: when the plies run out the fuller pen wins, and level pens share the day', () => {
  const s = small(['V . . . .', '. . . . .', '. . o . .', '. . . . .', 'A . . . .'], { rules: { cap: 2, target: 3 } });
  const W = 5;
  play(s, 0, at(1, 4, W));
  const res = play(s, 1, at(1, 0, W));
  assert.deepEqual(s.over, { winner: -1, why: 'dusk' });
  assert.equal(res.events.at(-1).type, 'over');
});

test('random games: unmake restores the position exactly, and every piece is where the board says', () => {
  const buf = new Int32Array(256);
  for (let seed = 1; seed <= 60; seed++) {
    const rand = botRng(seed);
    const s = newGame({ first: seed & 1 });
    const pos = toPos(s);
    const snap = () => JSON.stringify([Array.from(pos.board), Array.from(pos.sheep), Array.from(pos.dogs), pos.score, pos.left, pos.turn, pos.ply, pos.winded]);
    let guard = 0;
    while (outcome(pos) < 0 && guard++ < 200) {
      // try every move and take it back
      const n = genMoves(pos, buf);
      const before = snap();
      for (let k = 0; k < n; k++) {
        const rec = make(pos, buf[k]);
        unmake(pos, rec);
      }
      assert.equal(snap(), before, `seed ${seed} ply ${pos.ply}: make/unmake changed the position`);
      make(pos, randomMove(pos, rand));
      // invariants
      assert.equal(pos.score[0] + pos.score[1] + pos.left, s.rules.sheep);
      const seen = new Set();
      pos.sheep.forEach((c, i) => {
        if (c < 0) return;
        assert.equal(pos.board[c], 16 + i);
        assert.ok(!seen.has(c));
        seen.add(c);
      });
      pos.dogs.forEach((c, j) => {
        assert.equal(pos.board[c], 64 + j);
        assert.ok(!seen.has(c));
        seen.add(c);
      });
      assert.equal(Array.from(pos.board).filter((v) => v !== 0).length, seen.size);
    }
  }
});

test('play() and the search position agree move for move', () => {
  for (let seed = 1; seed <= 20; seed++) {
    const rand = botRng(seed * 31);
    const s = newGame({ first: seed & 1 });
    const pos = toPos(s);
    while (!s.over) {
      const mv = randomMove(pos, rand);
      make(pos, mv);
      const res = play(s, mv >> 8, mv & 255);
      assert.ok(res.ok, res.why);
      const again = toPos(s);
      assert.deepEqual(Array.from(again.board), Array.from(pos.board));
      assert.deepEqual(again.score, pos.score);
      assert.equal(again.winded, pos.winded);
    }
    assert.ok(outcome(pos) >= 0);
  }
});

test('parseField reads a picture and refuses a lopsided one', () => {
  const L = parseField(['V . #', '. o .', '# . A']);
  assert.deepEqual(L, { W: 3, H: 3, dogs: [8, 0], sheep: [4], walls: [2, 6] });
  assert.throws(() => parseField(['V . .', '. . .', '. . .']));
});
