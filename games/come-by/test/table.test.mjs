import test from 'node:test';
import assert from 'node:assert/strict';
import { localTable, hostTable, guestTable } from '../js/table.js';
import { think, review, botRng } from '../js/bot.js';
import { legalMoves, toPos, genMoves } from '../js/engine.js';
import { gameOn, FIELDS, FIELD_IDS, RIVALS } from '../js/fields.js';
import { createMemoryPair } from '../../../shared/net.js';

const quick = (seed) => {
  const rand = botRng(seed);
  return async (state, opts) => {
    const r = think(state, { depth: opts.depth ?? 1, noise: opts.noise ?? 20, rand });
    return { dog: r.move >> 8, to: r.move & 255 };
  };
};
const tick = () => new Promise((r) => setTimeout(r, 0));
async function until(fn, ms = 4000) {
  const t0 = Date.now();
  while (!fn()) {
    if (Date.now() - t0 > ms) throw new Error('timed out');
    await tick();
  }
}

test('every field is the same from both ends, holds eleven sheep and three dogs a side', () => {
  for (const id of FIELD_IDS) {
    const s = gameOn(id);
    const { W, H } = s.rules;
    const m = (c) => W * H - 1 - c;
    assert.equal(s.sheep.length, 11, id);
    assert.equal(s.dogs.length, 6, id);
    const sheep = new Set(s.sheep);
    for (const c of s.sheep) assert.ok(sheep.has(m(c)), `${id}: sheep ${c}`);
    const walls = new Set(s.walls);
    for (const c of s.walls) assert.ok(walls.has(m(c)), `${id}: boulder ${c}`);
    assert.deepEqual(s.dogs.slice(0, 3).map(m).sort(), s.dogs.slice(3).sort(), id);
    assert.ok(legalMoves(s).length > 10, id);
    assert.ok(FIELDS[id].name && FIELDS[id].note);
  }
  for (const r of RIVALS) assert.ok(FIELDS[r.field], r.id);
});

test('two computers play a whole game at a local table, and a rematch swaps who leads off', async () => {
  const seen = [];
  const T = localTable({ humans: [false, false], bots: [{ depth: 2 }, { depth: 1 }], think: quick(5), pause: 0, onChange: (i) => seen.push(i) });
  await until(() => T.s.over);
  assert.equal(seen.at(-1).events.at(-1).type, 'over');
  assert.equal(T.wins[0] + T.wins[1], T.s.over.winner >= 0 ? 1 : 0);
  assert.equal(T.s.log.length, T.s.ply);
  const first = T.first;
  T.humans = [true, true];
  assert.equal(T.act(0, { type: 'rematch' }).ok, true);
  assert.equal(T.id, 1, 'one hand is not a rematch');
  assert.equal(T.act(1, { type: 'rematch' }).ok, true);
  assert.equal(T.id, 2);
  assert.equal(T.s.ply, 0);
  assert.equal(T.s.turn, 1 - first);
});

test('a move for a turn that has passed is dropped, and so is one out of turn', () => {
  const T = localTable({ humans: [true, true] });
  const mv = legalMoves(T.s)[0];
  assert.equal(T.act(1, { type: 'move', ...mv }).why, 'not your turn');
  assert.equal(T.act(0, { type: 'move', ...mv, ply: 0, id: 1 }).ok, true);
  const again = legalMoves(T.s)[0];
  assert.equal(T.act(1, { type: 'move', ...again, ply: 0, id: 1 }).why, 'stale');
  assert.equal(T.act(1, { type: 'move', ...again, ply: 1, id: 7 }).why, 'stale');
  assert.equal(T.act(1, { type: 'move', ...again, ply: 1, id: 1 }).ok, true);
});

test('giving up hands the game to the other seat', () => {
  const T = localTable({ humans: [true, true] });
  assert.equal(T.act(0, { type: 'resign' }).ok, true);
  assert.deepEqual(T.s.over, { winner: 1, why: 'resign' });
  assert.deepEqual(T.wins, [0, 1]);
  assert.equal(T.act(1, { type: 'move', ...{ dog: 3, to: 10 } }).ok, false);
});

test('a closed table never lets a thinking computer move', async () => {
  let asked = 0;
  const T = localTable({
    humans: [false, true],
    pause: 0,
    think: async (s) => {
      asked++;
      await tick();
      return legalMoves(s)[0];
    },
  });
  T.close();
  await tick();
  await tick();
  assert.equal(asked <= 1, true);
  assert.equal(T.s.ply, 0);
});

test('online: the guest sees every move the host makes, and its own moves reach the host', async () => {
  const { a, b, connect } = createMemoryPair();
  const hostSeen = [];
  const guestSeen = [];
  const H = hostTable({ room: a, onChange: (i) => hostSeen.push(i) });
  const G = await guestTable({ room: b, token: 'guest-token', code: 'ROOM', onView: (v, info) => guestSeen.push(info) });
  connect();
  await until(() => G.view());
  assert.equal(G.view().s.ply, 0);
  const mv = legalMoves(H.s)[3];
  H.act(0, { type: 'move', ...mv });
  await until(() => G.view().s.ply === 1);
  assert.equal(guestSeen.at(-1).events[0].type, 'run');
  const reply = legalMoves(G.view().s)[0];
  G.act(1, { type: 'move', ...reply });
  await until(() => H.s.ply === 2);
  await until(() => G.view().s.ply === 2);
  assert.deepEqual(G.view().s.dogs, H.s.dogs);
  // The guest can't move for the host.
  G.act(1, { type: 'move', ...legalMoves(H.s)[0] });
  await tick();
  await tick();
  assert.equal(H.s.ply, 2);
  // Give up, then both ask for another game.
  G.act(1, { type: 'resign' });
  await until(() => H.s.over);
  assert.equal(H.s.over.winner, 0);
  H.act(0, { type: 'rematch' });
  G.act(1, { type: 'rematch' });
  await until(() => H.id === 2);
  await until(() => G.view().id === 2);
  assert.equal(G.view().s.ply, 0);
  assert.notEqual(G.view().field, 'meadow', 'online rematches move to the next field');
  H.close();
  G.leave();
});

test('review finds the turn where a penned sheep was left standing', () => {
  // Seat 0 could pen at once (dog north of a home-row sheep) and plays something idle instead.
  const s = gameOn('meadow');
  s.sheep = [5 * 7 + 3, 8 * 7 + 3, 4 * 7 + 0, 4 * 7 + 6, 2 * 7 + 3, 3 * 7 + 2, 3 * 7 + 4, 4 * 7 + 1, 4 * 7 + 5, 5 * 7 + 2, 5 * 7 + 4];
  s.dogs = [8 * 7 + 0, 6 * 7 + 3, 8 * 7 + 6, 0 * 7 + 1, 0 * 7 + 3, 0 * 7 + 5];
  // dog 1 at (3,6): moving to (3,7) puts it north of the sheep at (3,8), which leaves over the south wall
  const start = JSON.parse(JSON.stringify(s));
  const log = [
    [0, 7 * 7 + 0], // idle shuffle instead
    [3, 1 * 7 + 1],
  ];
  const r = review(start, log, 0, { depth: 2 });
  assert.ok(r, 'a miss is found');
  assert.equal(r.ply, 0);
  assert.equal(r.pens >= 1, true);
  assert.equal(review(start, [[r.better.dog, r.better.to]], 0, { depth: 2 }), null, 'the better move itself is nothing to regret');
});

test('the champion finds a move inside her thinking budget', () => {
  const s = gameOn('show');
  const t0 = Date.now();
  const r = think(s, { depth: 7, ms: 400, noise: 2 });
  assert.ok(r.move >= 0);
  assert.ok(Date.now() - t0 < 1500, `took ${Date.now() - t0} ms`);
  const buf = new Int32Array(256);
  const n = genMoves(toPos(s), buf);
  assert.ok(Array.from(buf.subarray(0, n)).includes(r.move));
});

test('on the ladder a rematch keeps the same shepherd leading off', async () => {
  const T = localTable({ humans: [true, false], swap: false, think: quick(3), pause: 0 });
  T.act(0, { type: 'resign' });
  assert.equal(T.act(0, { type: 'rematch' }).ok, true);
  assert.equal(T.id, 2);
  assert.equal(T.s.turn, 0);
  T.close();
});

test('a shepherd whose dogs are all boxed in passes', () => {
  const T = localTable({ humans: [true, true] });
  // Seat 0's dogs walled into the bottom corners by boulders and sheep; seat 1 free.
  const W = 7;
  T.s.dogs = [8 * W + 0, 8 * W + 6, 8 * W + 3, 0 * W + 1, 0 * W + 3, 0 * W + 5];
  T.s.walls = [7 * W + 0, 7 * W + 1, 8 * W + 1, 7 * W + 6, 7 * W + 5, 8 * W + 5, 7 * W + 2, 7 * W + 3, 7 * W + 4, 8 * W + 2, 8 * W + 4];
  T.s.sheep = T.s.sheep.map((c, i) => 2 * W + (i % 7) + (i >= 7 ? W : 0));
  assert.equal(legalMoves(T.s).length, 0);
  const res = T.act(0, { type: 'move', dog: 0, to: T.s.dogs[0] });
  assert.equal(res.ok, true);
  assert.equal(T.s.turn, 1);
  assert.equal(T.s.ply, 1);
  assert.deepEqual(T.s.log.at(-1), [-1, -1]);
});
