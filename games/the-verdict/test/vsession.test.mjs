import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as V from '../js/versus.js';
import { localTable, hostTable, guestTable, keyOf } from '../js/vsession.js';
import { createMemoryHub } from '../../../shared/net.js';

const sync = (fn) => fn();
const tick = (ms = 20) => new Promise((r) => setTimeout(r, ms));
async function until(cond, ms = 2000) {
  const t0 = Date.now();
  while (!cond()) {
    if (Date.now() - t0 > ms) throw new Error('timed out');
    await tick(5);
  }
}

test('two bots at a local table play a whole match', () => {
  const T = localTable({ m: V.newMatch('lt'), humans: [false, false], delay: sync });
  assert.equal(T.m.phase, 'over');
  assert.ok(T.m.wins.includes(2));
});

test('a human against a bot: the bot answers each step, the human drives theirs', () => {
  const T = localTable({ m: V.newMatch('hb'), humans: [true, false], delay: sync });
  const m = () => T.m;
  while (m().phase === 'select') {
    assert.equal(m().select.turn, 0, 'the bot struck at once, so it is our turn again');
    T.act(0, { type: 'strike', i: m().select.candidates.findIndex((_, i) => !m().select.struck.some((x) => x.i === i)) });
  }
  assert.equal(m().phase, 'trial');
  assert.equal(m().trial.p[1].locked, true, 'the bot locked in straight away');
  T.act(0, { type: 'place', i: 0, target: 0 });
  T.act(0, { type: 'lock' });
  assert.equal(m().trial.day, 2);
  assert.ok(m().reveal);
});

test('an action stamped for a moment that has passed is dropped', () => {
  const T = localTable({ m: V.newMatch('st'), humans: [true, true], delay: sync });
  const k = keyOf(T.m);
  T.act(0, { type: 'strike', i: 0, key: k });
  assert.equal(T.act(1, { type: 'strike', i: 1, key: k }).ok, false, 'stale strike');
  assert.ok(T.act(1, { type: 'strike', i: 1, key: keyOf(T.m) }).ok);
});

test('online: the guest gets masked views, acts through the host, and a third browser is turned away', async () => {
  const hub = createMemoryHub(3);
  const [hr, gr, xr] = hub.rooms;
  const H = hostTable({ room: hr, m: V.newMatch('net'), delay: sync });
  let gv = null;
  let gStatus = '';
  const G = await guestTable({ room: gr, token: 'guest-token', code: 'ROOM1', onView: (v) => (gv = v), onStatus: (s) => (gStatus = s) });
  let xStatus = '';
  const X = await guestTable({ room: xr, token: 'other', code: 'ROOM1', onStatus: (s) => (xStatus = s) });
  hub.connect();
  await until(() => gv && gStatus === 'welcome');
  assert.equal(gv.you, 1);
  await until(() => xStatus.startsWith('nope'));
  // Through selection: host strikes, guest strikes.
  while (H.m.phase === 'select') {
    const turn = H.m.select.turn;
    const i = H.m.select.candidates.findIndex((_, k) => !H.m.select.struck.some((x) => x.i === k));
    if (turn === 0) H.act(0, { type: 'strike', i });
    else {
      await until(() => gv.phase === 'select' && gv.select.struck.length === H.m.select.struck.length);
      G.act(1, { type: 'strike', i });
      await until(() => H.m.select.struck.length % 2 === 0 || H.m.phase !== 'select');
    }
  }
  await until(() => gv.phase === 'trial');
  // The host plans; the guest never sees the host's hand or plan.
  H.act(0, { type: 'place', i: 0, target: 3 });
  await tick();
  const hostUids = H.m.trial.p[0].hand.map((c) => c.uid).concat(H.m.trial.p[0].plan.map((e) => e.uid));
  const json = JSON.stringify(gv);
  for (const u of hostUids) assert.ok(!json.includes(`"uid":${u},`), `host card ${u} leaked`);
  assert.equal(gv.trial.p[0].planCount, 1);
  assert.equal(gv.rng, undefined);
  // The guest plays and locks; the host locks; the day resolves for both.
  await until(() => gv.trial.p[0].planCount === 1);
  G.act(1, { type: 'place', i: 0, target: 4 });
  G.act(1, { type: 'lock' });
  await until(() => H.m.trial.p[1].locked);
  H.act(0, { type: 'lock' });
  await until(() => gv.trial.day === 2 && gv.reveal);
  assert.equal(gv.reveal.plans[0].length, 1, 'after the reveal the host’s card is public');
  // A lock stamped for day 1 that turns up late does nothing to day 2.
  G.session.act('lock', { type: 'lock', key: '0:trial:1:' });
  await tick(30);
  assert.equal(H.m.trial.p[1].locked, false);
  H.close();
  G.leave();
  X.leave();
});

test('online: a guest who reloads gets the seat back by its token', async () => {
  const hub = createMemoryHub(2);
  const H = hostTable({ room: hub.rooms[0], m: V.newMatch('reload'), delay: sync });
  let st = '';
  const G1 = await guestTable({ room: hub.rooms[1], token: 'tok', code: 'R2', onStatus: (s) => (st = s) });
  hub.connect();
  await until(() => st === 'welcome');
  G1.leave();
  await tick(30);
  const r3 = hub.add();
  let st2 = '';
  let v2 = null;
  const G2 = await guestTable({ room: r3, token: 'tok', code: 'R2', onStatus: (s) => (st2 = s), onView: (v) => (v2 = v) });
  hub.connect();
  await until(() => st2 === 'welcome' && v2);
  assert.equal(v2.you, 1);
  H.close();
  G2.leave();
});

test('a closed table makes no more moves: a bot move pending when the player leaves never lands', () => {
  // 2026-11-28: leaving versus with the bot's move still on its timer fired onChange after the UI had
  // dropped the table (vui.js: "Cannot read properties of null (reading 'm')", about one check run in three).
  const later = [];
  let changes = 0;
  const T = localTable({ m: V.newMatch('cl'), humans: [false, true], delay: (fn) => later.push(fn), onChange: () => changes++ });
  assert.equal(later.length, 1, 'the bot has a move waiting');
  T.close();
  later.splice(0).forEach((fn) => fn());
  assert.equal(changes, 0, 'nothing changed after close');
  assert.equal(T.act(1, { type: 'strike', i: 0 }).ok, false, 'and nobody can act on it');
});
