// A versus bot for either side. It decides from its own masked view (viewFor), never the full
// state, so it plays fair: it can't see the rival's hand, plan or private notes. Greedy one-card
// lookahead on clones of that view; `skill` 0–1 adds noise and the odd careless card. Pure.
import * as D from './data.js';
import * as V from './versus.js';

const clone = (o) => JSON.parse(JSON.stringify(o));

export function botRng(seed) {
  let a = seed >>> 0 || 1;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const sat = (x) => (x >= 0 ? 1 - Math.exp(-x / 1.6) : -(1 - Math.exp(x / 1.6)));

/** Value of a view for `seat`, with its planned pulls applied (the rival's are unknown). */
export function value(v, seat) {
  const tr = v.trial;
  const dir = V.dirOf(v, seat);
  const P = tr.p[seat];
  const pull = Array(12).fill(0);
  let rebut = P.powers.coolhead || 0;
  for (const e of P.plan) {
    for (const [j, n] of Object.entries(e.pulls)) pull[j] += n;
    rebut += e.rebut;
  }
  const final = tr.day >= tr.days;
  let val = 0;
  let mine = 0;
  tr.jurors.forEach((jr, j) => {
    const L = Math.max(-jr.t, Math.min(jr.t, jr.L + pull[j] * dir));
    const x = L * dir;
    if (x > 0) mine++;
    val += final ? Math.sign(x) * 0.75 + sat(x) * 0.25 : sat(x);
    let res = jr.res[seat];
    for (const e of P.plan) res += e.resolve[j] || 0;
    if (x > -2) val += Math.min(res, 3) * 0.12;
  });
  if (final && mine >= V.VS.need) val += 3;
  // Rebuttal blocks the rival's likely pulls (about 8 a day), more valuable near the end.
  const rivalTime = tr.p[V.other(seat)].timeLeft ?? V.VS.time;
  val += Math.min(rebut, 3 + rivalTime * 2.2) * (final ? 0.16 : 0.11);
  const objections = P.plan.filter((e) => e.object).length;
  if (objections) val += Math.min(objections, 1) * 1.1;
  return val;
}

function heuristic(v, seat, def) {
  const tr = v.trial;
  const daysLeft = tr.days - tr.day;
  let h = 0;
  if (def.power) h += daysLeft * (def.power.key === 'rapport' || def.power.key === 'gallery' ? 0.9 : 0.6);
  if (def.weaken) h += daysLeft * 0.15;
  if (def.draw) h += def.draw * 0.45;
  if (def.time) h += def.time * 0.8;
  if (def.twice) h += tr.p[seat].hand.some((c) => V.cardDef(c).suit === 'rhetoric' && V.cardDef(c).doubt) ? 0.4 : -0.5;
  if (def.junk) h += 0.2;
  if (def.hearsay) h -= 0.3;
  return h;
}

const TARGETS = { one: [...Array(12).keys()], adj: [...Array(12).keys()], row: [0, 6], col: [0, 1, 2, 3, 4, 5] };

export function bestPlace(m, seat, { skill = 1, rand = Math.random } = {}) {
  const v = V.viewFor(m, seat);
  v.rng = 7;
  const P = v.trial.p[seat];
  const base = value(v, seat);
  const noise = (1 - skill) * 0.9;
  let best = null;
  const options = [];
  for (let i = 0; i < P.hand.length; i++) {
    const def = V.cardDef(P.hand[i]);
    for (const target of TARGETS[def.area] || [null]) {
      if (!V.canPlace(v, seat, i, target).ok) continue;
      const c = clone(v);
      if (!V.place(c, seat, i, target).ok) continue;
      const val = value(c, seat) + heuristic(v, seat, def) - def.cost * 0.02 + (rand() - 0.5) * noise;
      options.push({ i, target, val });
      if (!best || val > best.val) best = { i, target, val };
    }
  }
  if (!best) return null;
  if (skill < 1 && rand() < (1 - skill) * 0.2) {
    const o = options[Math.floor(rand() * options.length)];
    return { i: o.i, target: o.target };
  }
  return best.val > base + 0.01 ? { i: best.i, target: best.target } : null;
}

/** Place cards until nothing helps, then lock in. */
export function playDay(m, seat, opts) {
  for (let guard = 0; guard < 25 && m.phase === 'trial' && !m.trial.p[seat].locked; guard++) {
    const mv = bestPlace(m, seat, opts);
    if (!mv) break;
    V.place(m, seat, mv.i, mv.target);
  }
  if (m.phase === 'trial' && !m.trial.p[seat].locked) V.lock(m, seat);
}

function deckSuits(m, seat) {
  const n = { evidence: 0, testimony: 0, rhetoric: 0 };
  for (const c of m.decks[seat]) {
    const def = V.cardDef(c);
    if ((def.doubt || def.finalDay) && n[def.suit] !== undefined) n[def.suit] += def.area === 'all' || def.area === 'row' ? 2 : 1;
  }
  return n;
}

/** Which candidate to strike: the one worst for this seat. */
export function bestStrike(m, seat, { skill = 1, rand = Math.random } = {}) {
  const v = V.viewFor(m, seat);
  const s = v.select;
  const dir = V.dirOf(v, seat);
  const mine = deckSuits(m, seat);
  const theirs = deckSuits(m, V.other(seat));
  const tot = (o) => Object.values(o).reduce((a, b) => a + b, 0) || 1;
  let best = null;
  s.candidates.forEach((c, i) => {
    if (s.struck.some((x) => x.i === i)) return;
    let score = c.L * dir * 1.2; // how far they already lean my way
    score += (mine[c.likes] / tot(mine)) * 3 - (theirs[c.likes] / tot(theirs)) * 3;
    if (c.dislikes) score -= (mine[c.dislikes] / tot(mine)) * 2.5 - (theirs[c.dislikes] / tot(theirs)) * 2.5;
    if (c.trait === 'talkative') score += 0; // cuts both ways
    score += (rand() - 0.5) * (1 - skill) * 3;
    if (!best || score < best.score) best = { i, score };
  });
  return best.i;
}

export const TIER = {
  physical: 8, analysis: 7, expert: 8, tearful: 7, confession: 8, reasonable: 7, closing: 8, opening: 8, gallery: 7,
  secondchair: 7, momentum: 4, seeds: 6, objection: 7, crossex: 6, coolhead: 6, burden: 6, crescendo: 6, timeline: 6,
  custody: 6, alibi: 6, diagram: 7, receipt: 6, ledger: 7, eyewitness: 5, reassure: 5, plea: 5, eye: 5, steady: 4,
  discovery: 5, sidebar: 4, midnight: 4, photo: 4, neighbour: 4, question: 4, surprise: 5, pause: 2,
};

/** The market card this seat would take. */
export function marketChoice(m, seat, { skill = 1, rand = Math.random } = {}) {
  let best = null;
  m.market.cards.forEach((c, i) => {
    if (c.by !== null) return;
    const t = (TIER[c.id] || 4) + (rand() - 0.5) * (1 - skill) * 4;
    if (!best || t > best.t) best = { i, t };
  });
  return best?.i ?? null;
}

export function marketMove(m, seat, opts = {}) {
  const mk = m.market;
  if (mk.turn === seat) return V.marketPick(m, seat, marketChoice(m, seat, opts));
  if (!mk.done[seat] && mk.turn === null) {
    const k = m.decks[seat].findIndex((c) => c.id === 'reason' || c.id === 'fact');
    return V.marketStrike(m, seat, k >= 0 ? k : null);
  }
  return null;
}

/** Bot vs bot: a whole match. Each seat may have its own options. */
export function playMatch(seed, opts = [{}, {}]) {
  const m = V.newMatch(seed);
  const rands = [botRng(1 + (Number.isFinite(+seed) ? +seed : seed.length) * 2), botRng(2 + (Number.isFinite(+seed) ? +seed : seed.length) * 3)];
  const o = [0, 1].map((s) => ({ skill: 1, rand: rands[s], ...opts[s] }));
  for (let guard = 0; guard < 500 && m.phase !== 'over'; guard++) {
    if (m.phase === 'select') V.strike(m, m.select.turn, bestStrike(m, m.select.turn, o[m.select.turn]));
    else if (m.phase === 'trial') {
      for (const s of [0, 1]) if (m.phase === 'trial' && !m.trial.p[s].locked) (o[s].play || playDay)(m, s, o[s]);
    } else if (m.phase === 'verdict') {
      o[0].onVerdict?.(m);
      V.closeCase(m);
    } else if (m.phase === 'market') {
      const s = m.market.turn ?? (m.market.done[0] ? 1 : 0);
      marketMove(m, s, o[s]);
    }
  }
  return m;
}
