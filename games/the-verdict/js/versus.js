// The Verdict: versus. Two counsel, one jury: Defence pulls jurors towards Not guilty, the
// Prosecution towards Guilty. Pure and DOM-free; the whole match is one JSON object whose RNG
// state is the number `m.rng`, so the host can save it and a test can replay it.
//
// Flow: select (strike candidates in turn) → trial (each day both place cards in secret, lock
// in, then everything is revealed and resolved together) → verdict → market (draft cards, strike
// one) → select … until a seat wins two cases → over.
//
// Seats are 0 and 1. Seat 0 defends case 1, seat 1 case 2, and a coin toss decides case 3. Each juror's lean `L`
// runs from −t (certain of guilt) to +t (certain of innocence); at the verdict a juror votes by
// the sign of L (0 is undecided). More votes win; an exact tie hangs the jury, which sits one more
// day, and if it is still tied the Defence wins (the benefit of the doubt).
import { hashString } from '../../../shared/rng.js';
import * as D from './data.js';

export const VS_VERSION = 1;
export const VS = {
  days: 5,
  hungDays: 1,
  need: 7,
  time: 3,
  hand: 5,
  candidates: 16,
  strikes: 2, // per side
  notes: 6, // candidates whose dislikes each side knows
  marketSize: 6,
  wins: 2,
  likeMult: 2,
  dislikeMult: 0.5,
  t: [3, 6],
  starter: ['fact', 'fact', 'fact', 'fact', 'rebut', 'rebut', 'rebut', 'witness', 'reason', 'plea'],
};

// Cards that make no sense with no prosecution arguments, or whose rule changes, are listed here.
const VS_OUT = new Set(['hearsay']);
export const VS_POOL = D.REWARD_POOL.filter((id) => !VS_OUT.has(id));

/** Prosecution names for the same cards (mechanics mirrored). */
export const PNAMES = {
  fact: 'Damning Fact',
  rebut: 'Rebut',
  witness: 'Victim’s Friend',
  reason: 'Appeal to Duty',
  physical: 'Physical Evidence',
  timeline: 'Timeline',
  photo: 'Photograph',
  custody: 'Chain of Custody',
  diagram: 'Scene Diagram',
  alibi: 'Broken Alibi',
  analysis: 'Forensic Analysis',
  receipt: 'The Receipt',
  ledger: 'The Ledger',
  eyewitness: 'Eyewitness',
  neighbour: 'The Neighbour',
  reassure: 'Steady Witness',
  expert: 'Expert Witness',
  tearful: 'Tearful Victim',
  surprise: 'Surprise Witness',
  confession: 'A Confession',
  seeds: 'Seeds of Suspicion',
  plea: 'Stern Warning',
  question: 'Rhetorical Question',
  eye: 'Look Them in the Eye',
  burden: 'Weight of Evidence',
  crescendo: 'Crescendo',
  pause: 'Pause for Effect',
  opening: 'Opening Statement',
  closing: 'Closing Statement',
  reasonable: 'Beyond Doubt',
  crossex: 'Cross-Examination',
  discovery: 'Discovery',
  sidebar: 'Sidebar',
  steady: 'Steady the Jury',
  objection: 'Objection!',
  coolhead: 'Cool Head',
  midnight: 'Midnight Oil',
  momentum: 'Momentum',
  secondchair: 'Second Chair',
  gallery: 'Play to the Gallery',
  hearsay: 'Hearsay',
};

// ── randomness ──────────────────────────────────────────────────────────────
function rnd(m) {
  m.rng = (m.rng + 0x6d2b79f5) >>> 0;
  let t = m.rng;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
const int = (m, lo, hi) => lo + Math.floor(rnd(m) * (hi - lo + 1));
const pick = (m, arr) => arr[Math.floor(rnd(m) * arr.length)];
function shuffle(m, arr) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rnd(m) * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

// ── basics ──────────────────────────────────────────────────────────────────
/** Seat 0 defends case 1, seat 1 case 2; a seeded coin toss (m.coin) picks the defender of case 3. */
export const defenderOf = (m) => (m.caseNo === 2 && m.coin !== undefined ? m.coin : m.caseNo % 2);
export const sideOf = (m, seat) => (defenderOf(m) === seat ? 'defence' : 'prosecution');
export const seatOf = (m, side) => (sideOf(m, 0) === side ? 0 : 1);
/** +1 pulls towards Not guilty (Defence), −1 towards Guilty. */
export const dirOf = (m, seat) => (sideOf(m, seat) === 'defence' ? 1 : -1);
export const other = (seat) => 1 - seat;
export const rowOf = (j) => (j < 6 ? 0 : 1);
export function neighbours(j) {
  const out = [];
  if (j % 6 > 0) out.push(j - 1);
  if (j % 6 < 5) out.push(j + 1);
  return out;
}
export function cardDef(inst) {
  const base = D.CARDS[inst.id];
  return inst.up ? { ...base, ...base.up, name: base.name + '+' } : base;
}
export const cardName = (m, seat, inst) => {
  const def = cardDef(inst);
  const n = sideOf(m, seat) === 'prosecution' ? PNAMES[inst.id] || def.name : D.CARDS[inst.id].name;
  return inst.up ? n + '+' : n;
};
export const needsTarget = (def) => D.TARGETED.has(def.area);
export function votes(jurors) {
  let ng = 0;
  let g = 0;
  for (const j of jurors) {
    if (j.L > 0) ng++;
    else if (j.L < 0) g++;
  }
  return { ng, g, undecided: 12 - ng - g };
}

// ── match setup ─────────────────────────────────────────────────────────────
export function newMatch(seed = 'vs', { names = ['Counsel A', 'Counsel B'] } = {}) {
  const m = {
    v: VS_VERSION,
    seed: String(seed),
    rng: hashString(`vs:${seed}`),
    names: names.slice(0, 2),
    phase: 'select',
    caseNo: 0,
    wins: [0, 0],
    decks: [0, 1].map(() => VS.starter.map((id) => ({ id, up: false }))),
    record: [],
    usedCharges: [],
    select: null,
    trial: null,
    verdict: null,
    market: null,
    reveal: null,
    seq: 0,
    uid: 0,
  };
  startSelection(m);
  return m;
}

function makeCandidate(m, used) {
  const likes = pick(m, ['evidence', 'testimony', 'rhetoric']);
  let name;
  do name = pick(m, D.SURNAMES);
  while (used.has(name));
  used.add(name);
  const others = ['evidence', 'testimony', 'rhetoric'].filter((s) => s !== likes);
  const dislikes = rnd(m) < 0.45 ? pick(m, others) : null;
  let t = int(m, VS.t[0], VS.t[1]);
  const trait = rnd(m) < 0.3 ? pick(m, ['stubborn', 'talkative', 'sympathetic', 'suspicious']) : null;
  if (trait === 'stubborn') t += 2;
  let L = int(m, -1, 1);
  if (trait === 'sympathetic') L = 2;
  if (trait === 'suspicious') L = -2;
  return { name, occ: pick(m, D.OCCUPATIONS[likes]), likes, dislikes, trait, t, L, look: int(m, 1, 2 ** 30) };
}

function startSelection(m) {
  const used = new Set();
  const candidates = Array.from({ length: VS.candidates }, () => makeCandidate(m, used));
  const idx = candidates.map((_, i) => i);
  const notes = [0, 1].map(() => shuffle(m, idx.slice()).slice(0, VS.notes).sort((a, b) => a - b));
  const left = D.CHARGES.filter((c) => !m.usedCharges.includes(c));
  const charge = pick(m, left.length ? left : D.CHARGES);
  m.usedCharges.push(charge);
  m.select = {
    candidates,
    notes,
    struck: [], // [{ i, by }]
    turn: seatOf(m, 'defence'),
    charge,
    defendant: pick(m, D.DEFENDANTS),
    defSeed: int(m, 1, 2 ** 30),
  };
  m.phase = 'select';
}

/** Strike candidate i (the seat whose turn it is). */
export function strike(m, seat, i) {
  const s = m.select;
  if (m.phase !== 'select') return { ok: false, why: 'not selecting' };
  if (seat !== s.turn) return { ok: false, why: 'Not your turn' };
  if (!s.candidates[i] || s.struck.some((x) => x.i === i)) return { ok: false, why: 'Pick someone still in the pool' };
  s.struck.push({ i, by: seat });
  m.seq++;
  const ev = [{ type: 'strike', i, by: seat }];
  if (s.struck.length >= VS.strikes * 2) startTrial(m, ev);
  else s.turn = other(seat);
  return { ok: true, events: ev };
}

function startTrial(m, ev) {
  const s = m.select;
  const struck = new Set(s.struck.map((x) => x.i));
  const jurors = s.candidates
    .map((c, i) => ({ ...c, from: i }))
    .filter((c) => !struck.has(c.from))
    .slice(0, 12)
    .map((c) => ({ ...c, res: [0, 0], known: [s.notes[0].includes(c.from), s.notes[1].includes(c.from)] }));
  const p = [0, 1].map((seat) => ({
    draw: shuffle(
      m,
      m.decks[seat].map((c) => ({ uid: ++m.uid, id: c.id, up: c.up })),
    ),
    hand: [],
    discard: [],
    exhausted: [],
    time: 0,
    bonusTime: 0,
    bonusDraw: 0,
    rapport: 0,
    powers: {},
    played: {},
    cardsToday: 0,
    twice: 0,
    plan: [],
    locked: false,
  }));
  m.trial = { case: { charge: s.charge, defendant: s.defendant, defSeed: s.defSeed, no: m.caseNo }, day: 0, days: VS.days, hung: false, jurors, p };
  m.reveal = null;
  m.phase = 'trial';
  startDay(m, ev);
}

function drawCards(m, seat, n) {
  const P = m.trial.p[seat];
  let got = 0;
  for (let k = 0; k < n; k++) {
    if (P.hand.length >= 10) break;
    if (!P.draw.length) {
      if (!P.discard.length) break;
      P.draw = shuffle(m, P.discard);
      P.discard = [];
    }
    P.hand.push(P.draw.pop());
    got++;
  }
  return got;
}

function startDay(m, ev) {
  const tr = m.trial;
  tr.day++;
  for (const seat of [0, 1]) {
    const P = tr.p[seat];
    P.time = VS.time + P.bonusTime;
    P.bonusTime = 0;
    P.played = {};
    P.cardsToday = 0;
    P.twice = 0;
    P.plan = [];
    P.locked = false;
    if (P.powers.gallery) P.rapport += P.powers.gallery;
    drawCards(m, seat, VS.hand + P.bonusDraw);
    P.bonusDraw = 0;
  }
  // Second Chair: each morning, a push on the juror nearest to coming over to your side.
  for (const seat of [0, 1]) {
    const n = tr.p[seat].powers.secondchair;
    if (!n) continue;
    const dir = dirOf(m, seat);
    const cand = tr.jurors
      .map((jr, j) => ({ j, x: jr.L * dir }))
      .filter((c) => c.x <= 0)
      .sort((a, b) => b.x - a.x || a.j - b.j)[0];
    if (cand) moveJuror(m, cand.j, n * dir);
  }
  ev.push({ type: 'day', day: tr.day });
}

function moveJuror(m, j, delta) {
  const jr = m.trial.jurors[j];
  jr.L = Math.max(-jr.t, Math.min(jr.t, jr.L + delta));
}

// ── placing cards (in secret) ───────────────────────────────────────────────
export function canPlace(m, seat, i, target = null) {
  if (m.phase !== 'trial') return { ok: false, why: 'no trial' };
  const P = m.trial.p[seat];
  if (P.locked) return { ok: false, why: 'You have locked in' };
  const inst = P.hand[i];
  if (!inst) return { ok: false, why: 'no such card' };
  const def = cardDef(inst);
  if (def.cost > P.time) return { ok: false, why: 'Not enough Time' };
  if (needsTarget(def) && !(Number.isInteger(target) && target >= 0 && target < 12)) return { ok: false, why: 'Pick a juror' };
  return { ok: true, def };
}

function areaOf(m, seat, def, target) {
  const js = m.trial.jurors;
  const dir = dirOf(m, seat);
  switch (def.area) {
    case 'one':
      return [target];
    case 'adj':
      return [target, ...neighbours(target)];
    case 'row': {
      const r = rowOf(target) * 6;
      return [0, 1, 2, 3, 4, 5].map((k) => r + k);
    }
    case 'col':
      return [target, target < 6 ? target + 6 : target - 6];
    case 'all':
      return js.map((_, j) => j);
    case 'unswayed':
      return js.map((_, j) => j).filter((j) => js[j].L * dir < js[j].t);
    case 'random3':
      return shuffle(
        m,
        js.map((_, j) => j),
      ).slice(0, 3);
    default:
      return [];
  }
}

/** How far a seat's card would pull juror j (a magnitude, before rebuttal and resolve). */
export function pullFor(m, seat, def, j, target, { assumeNoDislike = false } = {}) {
  const tr = m.trial;
  const P = tr.p[seat];
  const jr = tr.jurors[j];
  let base = def.doubt || 0;
  if (def.finalDay && tr.day >= VS.days) base = def.finalDay;
  if (base <= 0 && !(def.center && j === target)) return 0;
  let n = base;
  if (def.perSuit) n += (P.played[def.perSuit[0]] || 0) * def.perSuit[1];
  if (def.center && j === target) n += def.center;
  n += P.rapport;
  if (jr.likes === def.suit) n *= VS.likeMult;
  else if (jr.dislikes === def.suit && !assumeNoDislike) n = Math.floor(n * VS.dislikeMult);
  return n;
}

export function place(m, seat, i, target = null) {
  const chk = canPlace(m, seat, i, target);
  if (!chk.ok) return chk;
  const { def } = chk;
  const tr = m.trial;
  const P = tr.p[seat];
  const inst = P.hand.splice(i, 1)[0];
  P.time -= def.cost;
  const entry = { uid: inst.uid, id: inst.id, up: inst.up, cost: def.cost, target, pulls: {}, resolve: {}, rebut: def.rebut || 0, object: !!def.object, power: def.power || null, weaken: def.weaken || 0 };
  const hits = (def.doubt || def.finalDay || def.center) && def.area;
  if (hits) {
    const area = areaOf(m, seat, def, target);
    const reps = def.suit === 'rhetoric' && P.twice ? 2 : 1;
    if (reps === 2) P.twice--;
    for (let r = 0; r < reps; r++)
      for (const j of area) {
        const n = pullFor(m, seat, def, j, target);
        if (n > 0) entry.pulls[j] = (entry.pulls[j] || 0) + n;
        if (tr.jurors[j].dislikes === def.suit) tr.jurors[j].known[seat] = true;
      }
  }
  if (def.likers) {
    const [suit, n] = def.likers;
    tr.jurors.forEach((jr, j) => {
      if (jr.likes === suit && j !== target) entry.pulls[j] = (entry.pulls[j] || 0) + n;
    });
  }
  if (def.resolve && def.area && def.area !== 'random3') for (const j of areaOf(m, seat, def, target)) entry.resolve[j] = def.resolve;
  if (def.time) P.time += def.time;
  if (def.twice) P.twice++;
  if (def.power?.key === 'rapport') P.rapport += def.power.n;
  if (def.draw) drawCards(m, seat, def.draw);
  if (def.hearsay) for (let k = 0; k < def.hearsay; k++) P.discard.push({ uid: ++m.uid, id: 'hearsay', up: false, temp: true });
  P.played[def.suit] = (P.played[def.suit] || 0) + 1;
  P.cardsToday++;
  P.plan.push(entry);
  if (def.exhaust || def.power) P.exhausted.push(inst);
  else P.discard.push(inst);
  m.seq++;
  return { ok: true, events: [{ type: 'place', seat, entry }] };
}

/** Lock in the day's plan. When both seats are locked, the day resolves. */
export function lock(m, seat) {
  if (m.phase !== 'trial') return { ok: false, why: 'no trial' };
  const P = m.trial.p[seat];
  if (P.locked) return { ok: false, why: 'Already locked in' };
  P.locked = true;
  m.seq++;
  const ev = [{ type: 'lock', seat }];
  if (m.trial.p.every((x) => x.locked)) resolveDay(m, ev);
  return { ok: true, events: ev };
}

// ── the reveal ──────────────────────────────────────────────────────────────
function resolveDay(m, ev) {
  const tr = m.trial;
  const plans = [0, 1].map((s) => tr.p[s].plan.map((e) => ({ ...e, struck: false })));
  // Objections strike the other side's costliest card (not an Objection), all at once.
  const objections = [0, 1].map((s) => plans[s].filter((e) => e.object).length);
  for (const s of [0, 1]) {
    let k = objections[s];
    const theirs = plans[other(s)]
      .filter((e) => !e.object)
      .sort((a, b) => b.cost - a.cost || Object.keys(b.pulls).length - Object.keys(a.pulls).length);
    for (const e of theirs) {
      if (k <= 0) break;
      e.struck = true;
      e.struckBy = s;
      k--;
    }
  }
  // A halved pull, once revealed, tells both sides what that juror dislikes.
  for (const s of [0, 1])
    for (const e of plans[s]) {
      if (e.struck) continue;
      const suit = D.CARDS[e.id].suit;
      for (const j of Object.keys(e.pulls)) if (tr.jurors[j].dislikes === suit) tr.jurors[j].known = [true, true];
    }
  // Powers and resolve from cards that survived.
  for (const s of [0, 1]) {
    const P = tr.p[s];
    for (const e of plans[s]) {
      if (e.struck) continue;
      if (e.power && e.power.key !== 'rapport') P.powers[e.power.key] = (P.powers[e.power.key] || 0) + e.power.n;
      if (e.weaken) P.powers.coolhead = (P.powers.coolhead || 0) + e.weaken;
      for (const [j, n] of Object.entries(e.resolve)) tr.jurors[j].res[s] += n;
    }
  }
  // Pulls per juror per seat, after Rebuttal (the defender's pool cuts the largest pulls first).
  const pulls = [0, 1].map((s) => {
    const arr = Array(12).fill(0);
    for (const e of plans[s]) if (!e.struck) for (const [j, n] of Object.entries(e.pulls)) arr[j] += n;
    return arr;
  });
  const rebuttal = [0, 1].map((s) => plans[s].filter((e) => !e.struck).reduce((a, e) => a + e.rebut, 0) + (tr.p[s].powers.coolhead || 0));
  const rebutted = [0, 0];
  for (const s of [0, 1]) {
    let pool = rebuttal[s];
    const theirs = pulls[other(s)];
    while (pool > 0) {
      let best = -1;
      for (let j = 0; j < 12; j++) if (theirs[j] > 0 && (best < 0 || theirs[j] > theirs[best])) best = j;
      if (best < 0) break;
      theirs[best]--;
      pool--;
      rebutted[s]++;
    }
  }
  // Resolve on a juror absorbs the other side's pull there.
  const absorbed = [Array(12).fill(0), Array(12).fill(0)];
  for (const s of [0, 1]) {
    const theirs = pulls[other(s)];
    tr.jurors.forEach((jr, j) => {
      const a = Math.min(jr.res[s], theirs[j]);
      jr.res[s] -= a;
      theirs[j] -= a;
      absorbed[s][j] = a;
    });
  }
  // Move every juror by the net pull.
  const before = tr.jurors.map((jr) => jr.L);
  const capBefore = tr.jurors.map((jr) => Math.abs(jr.L) >= jr.t);
  tr.jurors.forEach((jr, j) => {
    const net = pulls[0][j] * dirOf(m, 0) + pulls[1][j] * dirOf(m, 1);
    moveJuror(m, j, net);
  });
  // Talkative jurors (and Seeds) at a side's cap bring their neighbours a step along.
  const talk = [];
  tr.jurors.forEach((jr, j) => {
    if (Math.abs(jr.L) < jr.t) return;
    const dir = Math.sign(jr.L);
    const s = dir === dirOf(m, 0) ? 0 : 1;
    const n = (jr.trait === 'talkative' ? 1 : 0) + (tr.p[s].powers.seeds || 0);
    if (n) for (const k of neighbours(j)) talk.push([k, n * dir]);
  });
  for (const [k, d] of talk) moveJuror(m, k, d);
  // Momentum: a card tomorrow for each juror newly at your cap.
  tr.jurors.forEach((jr, j) => {
    if (capBefore[j] || Math.abs(jr.L) < jr.t) return;
    const s = Math.sign(jr.L) === dirOf(m, 0) ? 0 : 1;
    if (tr.p[s].powers.momentum) tr.p[s].bonusDraw += tr.p[s].powers.momentum;
  });
  m.reveal = {
    day: tr.day,
    plans,
    pulls,
    rebuttal,
    rebutted,
    absorbed,
    before,
    after: tr.jurors.map((jr) => jr.L),
  };
  ev.push({ type: 'reveal', reveal: m.reveal });
  // Hands to the discard pile.
  for (const s of [0, 1]) {
    const P = tr.p[s];
    P.discard.push(...P.hand);
    P.hand = [];
  }
  const v = votes(tr.jurors);
  if (tr.day >= tr.days) {
    if (v.ng !== v.g || tr.hung) return reachVerdict(m, ev);
    tr.hung = true;
    tr.days += VS.hungDays;
    ev.push({ type: 'hung', ng: v.ng, g: v.g });
  }
  startDay(m, ev);
}

function reachVerdict(m, ev) {
  const tr = m.trial;
  const v = votes(tr.jurors);
  const defSeat = seatOf(m, 'defence');
  const acquitted = v.ng >= v.g; // a tie goes to the Defence
  const winner = acquitted ? defSeat : other(defSeat);
  const voteList = tr.jurors.map((jr) => (jr.L > 0 ? 1 : jr.L < 0 ? -1 : 0));
  // Reveal order: alternate Not guilty and Guilty while both remain, undecided last.
  const ng = voteList.map((x, j) => (x > 0 ? j : -1)).filter((j) => j >= 0);
  const g = voteList.map((x, j) => (x < 0 ? j : -1)).filter((j) => j >= 0);
  shuffle(m, ng);
  shuffle(m, g);
  const und = voteList.map((x, j) => (x === 0 ? j : -1)).filter((j) => j >= 0);
  const order = [];
  let turn = ng.length >= g.length ? 1 : 0;
  while (ng.length || g.length) {
    if ((turn && ng.length) || !g.length) order.push(ng.shift());
    else order.push(g.shift());
    turn ^= 1;
  }
  order.push(...und);
  m.verdict = { votes: voteList, ng: v.ng, g: v.g, undecided: v.undecided, acquitted, winner, defSeat, hung: tr.hung, order };
  m.phase = 'verdict';
  ev.push({ type: 'verdict', ...m.verdict });
}

/** Score the verdict and move on to the market, or end the match. */
export function closeCase(m) {
  if (m.phase !== 'verdict') return { ok: false, why: 'no verdict' };
  const v = m.verdict;
  const tr = m.trial;
  m.wins[v.winner]++;
  m.record.push({ charge: tr.case.charge, defendant: tr.case.defendant, defSeed: tr.case.defSeed, defSeat: v.defSeat, ng: v.ng, g: v.g, acquitted: v.acquitted, winner: v.winner, hung: v.hung });
  m.lastJury = tr.jurors.map((jr) => ({ name: jr.name, look: jr.look, L: jr.L, t: jr.t }));
  m.trial = null;
  m.reveal = null;
  m.seq++;
  if (m.wins[v.winner] >= VS.wins) {
    m.phase = 'over';
    return { ok: true, events: [{ type: 'over', winner: v.winner }] };
  }
  openMarket(m, other(v.winner));
  return { ok: true, events: [] };
}

// ── the market between cases ────────────────────────────────────────────────
const RARITY_W = { common: 55, uncommon: 32, rare: 13 };
function openMarket(m, first) {
  const cards = [];
  while (cards.length < VS.marketSize) {
    const total = Object.values(RARITY_W).reduce((a, b) => a + b, 0);
    let r = rnd(m) * total;
    let rarity = 'common';
    for (const [k, w] of Object.entries(RARITY_W)) if ((r -= w) < 0) {
      rarity = k;
      break;
    }
    const pool = VS_POOL.filter((id) => D.CARDS[id].rarity === rarity && !cards.includes(id));
    if (pool.length) cards.push(pick(m, pool));
  }
  m.market = { cards: cards.map((id) => ({ id, by: null })), turn: first, first, struck: [null, null], done: [false, false] };
  m.phase = 'market';
}

export function marketPick(m, seat, i) {
  const mk = m.market;
  if (m.phase !== 'market') return { ok: false, why: 'no market' };
  if (mk.turn !== seat) return { ok: false, why: 'Not your pick' };
  const c = mk.cards[i];
  if (!c || c.by !== null) return { ok: false, why: 'Already taken' };
  c.by = seat;
  m.decks[seat].push({ id: c.id, up: false });
  const left = mk.cards.filter((x) => x.by === null).length;
  mk.turn = left ? other(seat) : null;
  m.seq++;
  maybeNextCase(m);
  return { ok: true, events: [{ type: 'pick', seat, id: c.id }] };
}

/** Strike one card from your deck (deckIdx) or pass (null). Once per market, either seat any time. */
export function marketStrike(m, seat, deckIdx = null) {
  const mk = m.market;
  if (m.phase !== 'market') return { ok: false, why: 'no market' };
  if (mk.done[seat]) return { ok: false, why: 'Already done' };
  if (deckIdx !== null) {
    if (!m.decks[seat][deckIdx] || m.decks[seat].length <= 6) return { ok: false, why: 'Keep at least 6 cards' };
    mk.struck[seat] = m.decks[seat].splice(deckIdx, 1)[0].id;
  }
  mk.done[seat] = true;
  m.seq++;
  maybeNextCase(m);
  return { ok: true, events: [] };
}

function maybeNextCase(m) {
  const mk = m.market;
  if (mk.turn !== null || !mk.done[0] || !mk.done[1]) return;
  m.market = null;
  m.caseNo++;
  if (m.caseNo === 2) m.coin = rnd(m) < 0.5 ? 0 : 1;
  startSelection(m);
}

// ── views: what one seat may see ────────────────────────────────────────────
/**
 * A masked copy for `seat`: the rival's hand, deck order, plan and private notes are hidden; dislikes
 * show only where this seat knows them. `seat` null gives a spectator (nothing private).
 */
export function viewFor(m, seat) {
  const v = JSON.parse(JSON.stringify(m));
  delete v.rng;
  v.you = seat;
  if (v.select) {
    const s = v.select;
    s.candidates.forEach((c, i) => {
      const knows = seat !== null && s.notes[seat].includes(i);
      c.known = knows;
      if (!knows) c.dislikes = undefined;
    });
    s.notes = [seat === 0 ? s.notes[0] : null, seat === 1 ? s.notes[1] : null];
  }
  if (v.trial) {
    const tr = v.trial;
    tr.jurors.forEach((jr) => {
      const knows = seat !== null && jr.known[seat];
      jr.known = [seat === 0 && knows, seat === 1 && knows];
      if (!knows) jr.dislikes = undefined;
    });
    tr.p.forEach((P, s) => {
      P.drawCount = P.draw.length;
      P.draw = [];
      if (s !== seat) {
        P.handCount = P.hand.length;
        P.hand = [];
        P.planCount = P.plan.length;
        P.plan = [];
        P.timeLeft = P.time;
        P.discardCount = P.discard.length;
        P.discard = [];
      }
    });
    // Resolve on a juror is public once revealed; the rival's unrevealed plans are already gone.
  }
  return v;
}

// ── save/restore ────────────────────────────────────────────────────────────
export const serialize = (m) => JSON.stringify(m);
export function restore(json) {
  try {
    const m = typeof json === 'string' ? JSON.parse(json) : json;
    return m && m.v === VS_VERSION && m.decks ? m : null;
  } catch {
    return null;
  }
}
