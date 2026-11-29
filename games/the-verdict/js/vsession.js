// Versus tables: one API for every way to play. The UI calls table.act(seat, action) and draws
// table.view(seat); the table decides who may do what.
//
//   localTable  the match lives here; bots fill any seat that isn't human (play the computer, pass
//               and play, and the host of an online match, whose seat 1 is driven over the network)
//   guestTable  the match lives on the host; actions go out, masked views come back
//
// Actions: { type: 'strike', i } | { type: 'place', i, target } | { type: 'lock' } | { type: 'pick', i }
// | { type: 'mstrike', k } | { type: 'continue' } | { type: 'rematch' }. Each carries `key`, the
// moment it was made for (keyOf); an action for a moment that has passed is dropped, so a lock that
// arrives after its day resolved can't lock the next day.
import * as V from './versus.js';
import * as VB from './vbot.js';
import { hostSession, guestSession, roomToken } from '../../../shared/duo.js';

export const PROTOCOL = 1;

export function keyOf(m) {
  if (!m) return '';
  return `${m.caseNo}:${m.phase}:${m.trial?.day ?? 0}:${m.phase === 'select' ? m.select.struck.length : ''}`;
}

/**
 * The match lives here. `humans[s]` false puts a bot in that seat. `onChange(info)` runs after every
 * change (info.reveal is set when a day was just revealed). `delay(fn, ms)` schedules bot moves
 * (tests pass a synchronous one).
 */
export function localTable({ m, humans = [true, false], botOpts = [{}, {}], onChange = () => {}, delay = (fn, ms) => setTimeout(fn, ms), seed = 1 }) {
  const rands = [VB.botRng(seed * 7 + 1), VB.botRng(seed * 13 + 2)];
  const T = {
    m,
    humans: humans.slice(),
    ready: [false, false],
    again: [false, false],
    view: (seat) => V.viewFor(T.m, seat),
    key: () => keyOf(T.m),
    act(seat, a) {
      if (closed) return { ok: false, why: 'closed' };
      const res = apply(seat, a);
      if (res.ok) {
        onChange({ seat, a, events: res.events || [], reveal: (res.events || []).some((e) => e.type === 'reveal') });
        schedule();
      }
      return res;
    },
    /** Hand a seat to a bot (a guest who left) or back to a person. */
    setHuman(seat, on) {
      T.humans[seat] = on;
      schedule();
    },
    poke: () => schedule(),
    /** Stop: a bot move still on its timer never lands, and nothing more can be played here. */
    close() {
      closed = true;
    },
  };
  let closed = false;
  function apply(seat, a) {
    const m = T.m;
    if (!a || (a.key !== undefined && a.key !== keyOf(m) && a.type !== 'rematch' && a.type !== 'continue')) return { ok: false, why: 'stale' };
    switch (a.type) {
      case 'strike':
        return V.strike(m, seat, a.i);
      case 'place':
        return V.place(m, seat, a.i, a.target ?? null);
      case 'lock':
        return V.lock(m, seat);
      case 'pick':
        return V.marketPick(m, seat, a.i);
      case 'mstrike':
        return V.marketStrike(m, seat, a.k ?? null);
      case 'continue': {
        if (m.phase !== 'verdict') return { ok: false, why: 'no verdict' };
        T.ready[seat] = true;
        if (T.ready.every((r, s) => r || !T.humans[s])) {
          T.ready = [false, false];
          return V.closeCase(m);
        }
        return { ok: true, events: [] };
      }
      case 'rematch': {
        if (m.phase !== 'over') return { ok: false, why: 'not over' };
        T.again[seat] = true;
        if (T.again.every((r, s) => r || !T.humans[s])) {
          T.again = [false, false];
          T.m = V.newMatch(`${m.seed}+`, { names: m.names });
          return { ok: true, events: [{ type: 'rematch' }] };
        }
        return { ok: true, events: [] };
      }
      default:
        return { ok: false, why: 'unknown action' };
    }
  }
  let pending = false;
  function schedule() {
    if (pending) return;
    const m = T.m;
    const todo = [0, 1].filter((s) => !T.humans[s] && botHasMove(m, s));
    if (!todo.length) return;
    pending = true;
    const s = todo[0];
    const ms = m.phase === 'trial' ? 700 : m.phase === 'verdict' ? 0 : 650;
    delay(() => {
      pending = false;
      if (closed) return;
      if (T.humans[s] || !botHasMove(T.m, s)) return schedule();
      botMove(s);
    }, ms);
  }
  function botHasMove(m, s) {
    if (m.phase === 'select') return m.select.turn === s;
    if (m.phase === 'trial') return !m.trial.p[s].locked;
    if (m.phase === 'market') return m.market.turn === s || (m.market.turn === null && !m.market.done[s]);
    if (m.phase === 'verdict') return !T.ready[s];
    return false;
  }
  function botMove(s) {
    const m = T.m;
    const o = { skill: 1, rand: rands[s], ...botOpts[s] };
    if (m.phase === 'select') return T.act(s, { type: 'strike', i: VB.bestStrike(m, s, o) });
    if (m.phase === 'trial') {
      // Place everything at once (nobody sees it until the reveal), then lock.
      for (let guard = 0; guard < 25; guard++) {
        const mv = VB.bestPlace(m, s, o);
        if (!mv) break;
        V.place(m, s, mv.i, mv.target);
      }
      return T.act(s, { type: 'lock' });
    }
    if (m.phase === 'market') {
      if (m.market.turn === s) return T.act(s, { type: 'pick', i: VB.marketChoice(m, s, o) });
      const k = m.decks[s].findIndex((c) => c.id === 'reason' || c.id === 'fact');
      return T.act(s, { type: 'mstrike', k: k >= 0 ? k : null });
    }
    if (m.phase === 'verdict') return T.act(s, { type: 'continue' });
  }
  schedule();
  return T;
}

// ── online: the host ────────────────────────────────────────────────────────
/**
 * Host an online match: seat 0 is played here, seat 1 by the guest. The guest gets a masked view
 * after every change; while no guest is connected, seat 1 waits (or a bot takes over when asked).
 */
export function hostTable({ room, m, onChange = () => {}, onStatus = () => {}, delay }) {
  let session = null;
  const T = localTable({
    m,
    humans: [true, true],
    delay,
    onChange(info) {
      session?.snap({ view: T.view(1), info: { reveal: info.reveal, a: info.a?.type, seat: info.seat } });
      onChange(info);
    },
  });
  session = hostSession({
    room,
    protocol: PROTOCOL,
    onAct(a) {
      if (a.type === 'sync') return session.snap({ view: T.view(1), info: {} });
      T.act(1, a);
    },
    onStatus(s) {
      if (s === 'joined' || s === 'back') session.snap({ view: T.view(1), info: {} });
      onStatus(s);
    },
  });
  T.session = session;
  const closeTable = T.close;
  T.close = () => {
    closeTable();
    session.close();
  };
  return T;
}

// ── online: the guest ───────────────────────────────────────────────────────
export async function guestTable({ room, token, code, onView = () => {}, onStatus = () => {} }) {
  const T = {
    v: null,
    view: () => T.v,
    key: () => keyOf(T.v),
    act(seat, a) {
      T.session.act(a.type, { ...a, key: a.key ?? keyOf(T.v) });
      return { ok: true, sent: true };
    },
    leave: () => T.session.leave(),
  };
  T.session = guestSession({
    room,
    protocol: PROTOCOL,
    token: await roomToken(token, code),
    onSnap(data) {
      if (!data?.view) return;
      T.v = data.view;
      onView(data.view, data.info || {});
    },
    onStatus(s) {
      if (s === 'welcome') T.session.act('sync', {});
      onStatus(s);
    },
  });
  return T;
}
