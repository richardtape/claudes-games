import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as V from '../js/versus.js';
import { playMatch, bestPlace, bestStrike } from '../js/vbot.js';

function toTrial(seed = 'vt') {
  const m = V.newMatch(seed);
  while (m.phase === 'select') V.strike(m, m.select.turn, m.select.candidates.findIndex((_, i) => !m.select.struck.some((x) => x.i === i)));
  return m;
}
function setHand(m, seat, ids, time = 3) {
  const P = m.trial.p[seat];
  P.hand = ids.map((id) => ({ uid: ++m.uid, id: id.replace('+', ''), up: id.endsWith('+') }));
  P.time = time;
}
function flatJury(m, t = 5, L = 0) {
  for (const j of m.trial.jurors) Object.assign(j, { t, L, likes: 'testimony', dislikes: null, trait: null, res: [0, 0] });
}

test('a match is deterministic and opens on jury selection with 16 candidates', () => {
  const a = V.newMatch('same');
  assert.deepEqual(a, V.newMatch('same'));
  assert.equal(a.phase, 'select');
  assert.equal(a.select.candidates.length, 16);
  assert.equal(a.select.notes[0].length, V.VS.notes);
  assert.equal(V.sideOf(a, 0), 'defence');
  assert.equal(a.select.turn, 0, 'the defence strikes first');
});

test('strikes alternate, refuse the wrong seat, and seat twelve jurors', () => {
  const m = V.newMatch('s');
  assert.equal(V.strike(m, 1, 0).ok, false);
  assert.ok(V.strike(m, 0, 3).ok);
  assert.equal(V.strike(m, 1, 3).ok, false, 'already struck');
  V.strike(m, 1, 0);
  V.strike(m, 0, 15);
  V.strike(m, 1, 7);
  assert.equal(m.phase, 'trial');
  assert.equal(m.trial.jurors.length, 12);
  assert.ok(!m.trial.jurors.some((j) => [0, 3, 7, 15].includes(j.from)));
  assert.equal(m.trial.p[0].hand.length, 5);
  assert.equal(m.trial.p[1].hand.length, 5);
});

test('placing is secret: the rival’s view shows only counts', () => {
  const m = toTrial();
  V.place(m, 0, 0, 0);
  const rival = V.viewFor(m, 1);
  assert.equal(rival.trial.p[0].hand.length, 0);
  assert.equal(rival.trial.p[0].plan.length, 0);
  assert.equal(rival.trial.p[0].planCount, 1);
  assert.equal(rival.trial.p[0].handCount, 4);
  assert.equal(rival.trial.p[1].hand.length, 5, 'your own hand stays');
  assert.equal(rival.rng, undefined);
  assert.equal(rival.trial.p[1].draw.length, 0, 'not even your own draw order');
  const mine = V.viewFor(m, 0);
  assert.equal(mine.trial.p[0].plan.length, 1);
});

test('views hide dislikes you do not know and the rival’s notes', () => {
  const m = V.newMatch('notes');
  const v = V.viewFor(m, 0);
  assert.equal(v.select.notes[1], null);
  v.select.candidates.forEach((c, i) => {
    if (!m.select.notes[0].includes(i)) assert.equal(c.dislikes, undefined);
    else assert.equal(c.dislikes, m.select.candidates[i].dislikes);
  });
  const json = JSON.stringify(V.viewFor(m, 1));
  for (const i of m.select.notes[0]) if (!m.select.notes[1].includes(i) && m.select.candidates[i].dislikes) assert.ok(!json.includes(`"dislikes":"${m.select.candidates[i].dislikes}","trait":${JSON.stringify(m.select.candidates[i].trait)},"t":${m.select.candidates[i].t},"L":${m.select.candidates[i].L},"look":${m.select.candidates[i].look}`));
});

test('the reveal nets both pulls; Rebuttal cuts the largest pulls first; Resolve absorbs', () => {
  const m = toTrial('r');
  flatJury(m, 10);
  setHand(m, 0, ['fact', 'fact', 'rebut']); // defence
  setHand(m, 1, ['fact', 'plea', 'neighbour']); // prosecution
  V.place(m, 0, 0, 2); // +3 on 2
  V.place(m, 0, 0, 3); // +3 on 3
  V.place(m, 0, 0); // rebut 4
  V.place(m, 1, 0, 2); // −3 on 2
  V.place(m, 1, 0, 6); // −2 on the back row (plea)
  V.place(m, 1, 0, 9); // neighbour: −1 on 8,9,10, resolve 1 there for the prosecution
  V.lock(m, 0);
  V.lock(m, 1);
  const r = m.reveal;
  assert.equal(r.rebutted[0], 4, 'all four points of rebuttal used');
  // Prosecution pulls before rebuttal: 2:3, 6..11:2 (+1 on 8,9,10). The largest (juror 2: 3) goes first.
  const L = m.trial.jurors.map((j) => j.L);
  assert.equal(L[3], 3, 'unopposed +3');
  assert.ok(L[2] >= 1, `juror 2 netted towards the defence after rebuttal (${L[2]})`);
  assert.equal(m.trial.jurors[9].res[1], 1, 'prosecution resolve stays on the juror');
  assert.equal(m.trial.day, 2);
});

test('Objection strikes the rival’s costliest card', () => {
  const m = toTrial('o');
  flatJury(m, 10);
  setHand(m, 0, ['objection']);
  setHand(m, 1, ['physical', 'photo']);
  V.place(m, 0, 0);
  V.place(m, 1, 0, 4); // physical, cost 2: struck
  V.place(m, 1, 0, 5); // photo, cost 0: lands
  V.lock(m, 0);
  V.lock(m, 1);
  assert.equal(m.trial.jurors[4].L, 0);
  assert.equal(m.trial.jurors[5].L, -2);
  assert.ok(m.reveal.plans[1].find((e) => e.id === 'physical').struck);
});

test('leans are capped at each juror’s limit', () => {
  const m = toTrial('cap');
  flatJury(m, 3);
  setHand(m, 0, ['physical']);
  setHand(m, 1, []);
  V.place(m, 0, 0, 0);
  V.lock(m, 0);
  V.lock(m, 1);
  assert.equal(m.trial.jurors[0].L, 3);
});

test('majority wins after day five; a tie hangs the jury for one more day, then goes to the Defence', () => {
  const m = toTrial('h');
  flatJury(m, 5);
  for (let d = 0; d < 4; d++) {
    V.lock(m, 0);
    V.lock(m, 1);
  }
  assert.equal(m.trial.day, 5);
  m.trial.jurors.forEach((j, k) => (j.L = k < 6 ? 1 : -1));
  V.lock(m, 0);
  V.lock(m, 1);
  assert.equal(m.phase, 'trial', 'tied: the jury is hung');
  assert.equal(m.trial.hung, true);
  assert.equal(m.trial.day, 6);
  V.lock(m, 0);
  V.lock(m, 1);
  assert.equal(m.phase, 'verdict');
  assert.equal(m.verdict.acquitted, true, 'a tie after the extra day goes to the defence');
  assert.equal(m.verdict.winner, V.seatOf(m, 'defence'));
  assert.equal(m.verdict.order.length, 12);
});

test('after a case: market picks alternate from the loser, each seat may strike, and sides swap', () => {
  const m = toTrial('mk');
  flatJury(m, 5, -2); // prosecution (seat 1) is winning
  for (let d = 0; d < 5; d++) {
    V.lock(m, 0);
    V.lock(m, 1);
  }
  assert.equal(m.verdict.winner, 1);
  V.closeCase(m);
  assert.equal(m.phase, 'market');
  assert.equal(m.market.turn, 0, 'the loser picks first');
  assert.equal(V.marketPick(m, 1, 0).ok, false);
  const deck0 = m.decks[0].length;
  for (let k = 0; k < 6; k++) V.marketPick(m, m.market.turn, m.market.cards.findIndex((c) => c.by === null));
  assert.equal(m.decks[0].length, deck0 + 3);
  assert.equal(m.decks[1].length, deck0 + 3);
  assert.ok(V.marketStrike(m, 0, 0).ok);
  assert.equal(m.phase, 'market', 'waits for the other seat');
  V.marketStrike(m, 1, null);
  assert.equal(m.phase, 'select');
  assert.equal(m.caseNo, 1);
  assert.equal(V.sideOf(m, 1), 'defence');
  assert.equal(m.select.turn, 1, 'the new defender strikes first');
});

test('the third case’s defender comes from a seeded coin toss, and two wins end the match', () => {
  const m = V.newMatch('three');
  m.caseNo = 1;
  m.phase = 'market';
  m.market = { cards: [], turn: null, first: 0, struck: [null, null], done: [true, false] };
  V.marketStrike(m, 1, null);
  assert.equal(m.caseNo, 2);
  assert.ok(m.coin === 0 || m.coin === 1);
  assert.equal(V.sideOf(m, m.coin), 'defence');
  const n = V.newMatch('two');
  n.wins = [1, 0];
  while (n.phase === 'select') V.strike(n, n.select.turn, n.select.candidates.findIndex((_, i) => !n.select.struck.some((x) => x.i === i)));
  for (const j of n.trial.jurors) j.L = 2;
  for (let d = 0; d < 5; d++) {
    V.lock(n, 0);
    V.lock(n, 1);
  }
  V.closeCase(n);
  assert.equal(n.phase, 'over');
});

test('random play keeps every card somewhere and every lean inside its cap', () => {
  for (let s = 0; s < 30; s++) {
    const m = V.newMatch('rnd' + s);
    let a = s + 3;
    const rand = () => ((a = (a * 16807) % 2147483647) / 2147483647);
    for (let guard = 0; guard < 3000 && m.phase !== 'over'; guard++) {
      if (m.phase === 'select') V.strike(m, m.select.turn, Math.floor(rand() * 16));
      else if (m.phase === 'trial') {
        const seat = rand() < 0.5 ? 0 : 1;
        const P = m.trial.p[seat];
        if (P.locked) continue;
        if (rand() < 0.25 || !P.hand.length) V.lock(m, seat);
        else V.place(m, seat, Math.floor(rand() * P.hand.length), Math.floor(rand() * 12));
        if (m.phase !== 'trial') continue;
        for (const seat2 of [0, 1]) {
          const Q = m.trial.p[seat2];
          const all = [...Q.hand, ...Q.draw, ...Q.discard, ...Q.exhausted].filter((c) => !c.temp);
          assert.equal(all.length, m.decks[seat2].length);
          assert.equal(new Set(all.map((c) => c.uid)).size, all.length);
        }
        for (const j of m.trial.jurors) assert.ok(Math.abs(j.L) <= j.t && j.res[0] >= 0 && j.res[1] >= 0);
      } else if (m.phase === 'verdict') V.closeCase(m);
      else if (m.phase === 'market') {
        const mk = m.market;
        if (mk.turn !== null) V.marketPick(m, mk.turn, Math.floor(rand() * 6));
        else V.marketStrike(m, mk.done[0] ? 1 : 0, rand() < 0.5 ? 0 : null);
      }
    }
    assert.equal(m.phase, 'over', `match ${s} finished`);
    assert.ok(m.wins.includes(2));
  }
});

test('bots play whole matches from their own views', () => {
  for (const s of [1, 2, 3]) {
    const m = playMatch(s);
    assert.equal(m.phase, 'over');
    assert.ok(m.record.length >= 2 && m.record.length <= 3);
  }
  const m = V.newMatch('b');
  assert.ok(Number.isInteger(bestStrike(m, 0)));
  while (m.phase === 'select') V.strike(m, m.select.turn, bestStrike(m, m.select.turn));
  const mv = bestPlace(m, 0);
  assert.ok(mv === null || Number.isInteger(mv.i));
});

test('a save round-trips', () => {
  const m = toTrial('save');
  const c = V.restore(V.serialize(m));
  V.place(m, 0, 0, 1);
  V.place(c, 0, 0, 1);
  assert.deepEqual(m, c);
  assert.equal(V.restore('{"v":99}'), null);
});
