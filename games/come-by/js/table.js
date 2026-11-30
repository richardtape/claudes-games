// Tables: one API for every way to play. The page calls table.act(seat, action) and draws
// table.view(); the table decides who may do what.
//
//   localTable  the game lives here; a computer shepherd fills any seat that isn't a person
//               (play the computer, two on one screen, and the host of an online game)
//   hostTable   a localTable whose seat 1 is driven over the network (shared/duo.js)
//   guestTable  the game lives on the host; actions go out, views and events come back
//
// Actions: { type: 'move', dog, to } | { type: 'resign' } | { type: 'rematch' }. Each carries the
// game id and ply it was made for; one that arrives late (the turn or game has moved on) is dropped.
// Come By hides nothing, so a view is the whole state.
import { play } from './engine.js';
import { gameOn, FIELD_IDS } from './fields.js';
import { hostSession, guestSession, roomToken } from '../../../shared/duo.js';

export const PROTOCOL = 1;
export const SAVE_VERSION = 1;

/**
 * `humans[s]` false puts a computer in that seat, which plays with `bots[s]` (depth, noise, ms)
 * through `think(state, opts) -> Promise<{ dog, to }>`. `onChange(info)` runs after every change:
 * { seat, type, events, id, ply }. `pause` is how long a computer waits before it starts to think.
 * A rematch swaps who leads off unless `swap` is false, and moves to the next field when `rotate`.
 */
export function localTable({ field = 'meadow', first = 0, humans = [true, false], names = ['You', 'Rival'], bots = [null, null], think = null, onChange = () => {}, pause = 700, resume = null, rotate = false, swap = true }) {
  let closed = false;
  let thinking = 0;
  const T = {
    s: resume?.s || gameOn(field, { first }),
    id: resume?.id || 1, // which game of the sitting this is
    wins: resume?.wins?.slice() || [0, 0],
    field: resume?.field || field,
    first: resume?.first ?? first,
    humans: humans.slice(),
    names: names.slice(),
    bots,
    again: [false, false],
    view: () => ({ s: T.s, id: T.id, wins: T.wins, field: T.field, names: T.names, again: T.again, humans: T.humans }),
    /** What a save needs to bring this table back. */
    snapshot: () => ({ v: SAVE_VERSION, s: T.s, id: T.id, wins: T.wins, field: T.field, first: T.first, names: T.names }),
    act(seat, a) {
      if (closed) return { ok: false, why: 'closed' };
      const res = apply(seat, a);
      if (res.ok) {
        onChange({ seat, type: a.type, events: res.events, id: T.id, ply: T.s.ply });
        schedule();
      }
      return res;
    },
    setHuman(seat, on) {
      T.humans[seat] = on;
      schedule();
    },
    poke: () => schedule(),
    /** Stop: a computer move still being thought about never lands. */
    close() {
      closed = true;
    },
  };
  function apply(seat, a) {
    const s = T.s;
    if (!a) return { ok: false, why: 'nothing' };
    if (a.id !== undefined && a.id !== T.id) return { ok: false, why: 'stale' };
    switch (a.type) {
      case 'move': {
        if (a.ply !== undefined && a.ply !== s.ply) return { ok: false, why: 'stale' };
        if (s.over) return { ok: false, why: 'over' };
        if (s.turn !== seat) return { ok: false, why: 'not your turn' };
        const res = play(s, a.dog, a.to);
        if (res.ok && s.over && s.over.winner >= 0) T.wins[s.over.winner]++;
        return res;
      }
      case 'resign': {
        if (s.over) return { ok: false, why: 'over' };
        s.over = { winner: 1 - seat, why: 'resign' };
        T.wins[1 - seat]++;
        return { ok: true, events: [{ type: 'over', ...s.over }] };
      }
      case 'rematch': {
        if (!s.over) return { ok: false, why: 'not over' };
        T.again[seat] = true;
        if (!T.again.every((r, k) => r || !T.humans[k])) return { ok: true, events: [{ type: 'again', seat }] };
        T.again = [false, false];
        if (swap) T.first = 1 - T.first; // take turns to lead off
        if (a.field && FIELD_IDS.includes(a.field)) T.field = a.field;
        else if (rotate) T.field = FIELD_IDS[(FIELD_IDS.indexOf(T.field) + 1) % FIELD_IDS.length];
        T.s = gameOn(T.field, { first: T.first });
        T.id++;
        return { ok: true, events: [{ type: 'rematch' }] };
      }
      default:
        return { ok: false, why: 'unknown action' };
    }
  }
  function schedule() {
    if (closed || !think) return;
    const s = T.s;
    if (s.over || T.humans[s.turn]) return;
    const seat = s.turn;
    const mine = ++thinking;
    const id = T.id;
    const ply = s.ply;
    const still = () => !closed && mine === thinking && T.id === id && T.s.ply === ply && !T.humans[seat];
    const go = async () => {
      if (!still()) return;
      const mv = await think(JSON.parse(JSON.stringify(T.s)), T.bots[seat] || {});
      if (!still() || !mv) return;
      T.act(seat, { type: 'move', dog: mv.dog, to: mv.to, id, ply });
    };
    if (pause > 0) setTimeout(go, pause);
    else go();
  }
  schedule();
  return T;
}

// ── online: the host ────────────────────────────────────────────────────────
/** Host an online game: seat 0 plays here, seat 1 is the guest. The guest hears every change. */
export function hostTable({ room, field = 'meadow', names = ['Host', 'Guest'], onChange = () => {}, onStatus = () => {}, resume = null }) {
  let session = null;
  const T = localTable({
    field,
    names,
    humans: [true, true],
    resume,
    rotate: true,
    onChange(info) {
      session?.snap({ view: T.view(), events: info.events, type: info.type, seat: info.seat });
      onChange(info);
    },
  });
  session = hostSession({
    room,
    protocol: PROTOCOL,
    onAct(a) {
      if (a.type === 'sync') return session.snap({ view: T.view(), events: [] });
      T.act(1, a);
    },
    onStatus(st) {
      if (st === 'joined' || st === 'back') session.snap({ view: T.view(), events: [] });
      onStatus(st);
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
    act(seat, a) {
      if (!T.v) return { ok: false, why: 'no view yet' };
      T.session.act(a.type, { ...a, id: T.v.id, ply: T.v.s.ply });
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
      onView(data.view, { events: data.events || [], type: data.type, seat: data.seat });
    },
    onStatus(st) {
      if (st === 'welcome') T.session.act('sync', {});
      onStatus(st);
    },
  });
  return T;
}
