// A bot for The Verdict: greedy one-card lookahead on cloned runs, valued at the end of the
// day (the announced arguments applied with today's Rebuttal). `skill` 0–1 adds noise and
// the odd careless card, for the simulator and the demo. Pure, no DOM.
import * as D from './data.js';
import * as E from './engine.js';

const clone = (o) => JSON.parse(JSON.stringify(o));

function botRng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Jurors as they would stand once today's arguments land with the current Rebuttal. */
export function projectJurors(run) {
  const tr = run.trial;
  const js = tr.jurors.map((j) => ({ ...j }));
  if (tr.day < E.T.days) {
    for (const p of E.argumentPlan(run)) {
      const targets = p.targets || [];
      for (const j of targets) {
        const jr = js[j];
        let g = E.guiltFor(jr, p.landed);
        const ab = Math.min(jr.resolve, g);
        jr.resolve -= ab;
        g -= ab;
        jr.d = Math.max(0, jr.d - g);
      }
      if (!p.targets) {
        // random3: spread the expected guilt thinly over everyone
        for (const jr of js) jr.d = Math.max(0, jr.d - (p.landed * 3) / 12);
      }
    }
  }
  return js;
}

export function value(run) {
  const tr = run.trial;
  const need = tr.case.need;
  const js = projectJurors(run);
  const votes = js.filter((j) => j.d >= j.t).length;
  const open = js
    .filter((j) => j.d < j.t)
    .map((j) => ({ p: j.d / j.t, need: j.t - j.d, j }))
    .sort((a, b) => a.need - b.need);
  const short = Math.max(0, need - votes);
  let v = votes * 10 + (votes >= need ? 30 : 0);
  open.forEach((o, k) => {
    const w = k < short ? 1 : 0.35;
    v += w * o.p * 7;
  });
  for (const j of js) if (j.d > 0) v += Math.min(j.resolve, 4) * 0.25;
  // A day further from the verdict counts protection a little more.
  return v;
}

function heuristic(run, def) {
  const tr = run.trial;
  const daysLeft = E.T.days - tr.day;
  let h = 0;
  if (def.power) h += daysLeft * (def.power.key === 'rapport' || def.power.key === 'gallery' ? 3 : 2.2);
  if (def.draw) h += def.draw * 1.6;
  if (def.time) h += def.time * 3;
  if (def.twice) h += tr.hand.some((c) => E.cardDef(c).suit === 'rhetoric' && E.cardDef(c).doubt) ? 1.5 : -1;
  if (def.weaken) h += daysLeft * 0.8;
  if (def.junk) h += 0.8;
  if (def.hearsay) h -= 1;
  return h;
}

function targetsFor(def) {
  switch (def.area) {
    case 'one':
    case 'adj':
      return [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11];
    case 'row':
      return [0, 6];
    case 'col':
      return [0, 1, 2, 3, 4, 5];
    default:
      return [null];
  }
}

/** The best single play now, or null to end the day. */
export function bestMove(run, { skill = 1, rand = Math.random } = {}) {
  const tr = run.trial;
  const base = value(run);
  const noise = (1 - skill) * 6;
  let best = null;
  const options = [];
  for (let i = 0; i < tr.hand.length; i++) {
    const def = E.cardDef(tr.hand[i]);
    for (const target of targetsFor(def)) {
      if (!E.canPlay(run, i, target).ok) continue;
      const c = clone(run);
      const res = E.play(c, i, target);
      if (!res.ok) continue;
      const v = value(c) + heuristic(run, def) - E.cardCost(run, tr.hand[i]) * 0.15 + (rand() - 0.5) * noise;
      options.push({ i, target, v });
      if (!best || v > best.v) best = { i, target, v };
    }
  }
  if (!best) return null;
  // A careless player sometimes just plays something.
  if (skill < 1 && rand() < (1 - skill) * 0.2 && options.length) {
    const o = options[Math.floor(rand() * options.length)];
    return { i: o.i, target: o.target };
  }
  if (best.v <= base + 0.05) return null;
  return { i: best.i, target: best.target };
}

export function playDay(run, opts) {
  for (let guard = 0; guard < 30 && run.phase === 'trial'; guard++) {
    const m = bestMove(run, opts);
    if (!m) break;
    E.play(run, m.i, m.target);
  }
  return E.endDay(run);
}

export function playTrial(run, opts) {
  while (run.phase === 'trial') playDay(run, opts);
  return run.verdict;
}

// ── between trials ──
const TIER = {
  physical: 8, analysis: 7, expert: 8, tearful: 7, confession: 8, reasonable: 7, closing: 8, opening: 8, gallery: 7,
  secondchair: 8, momentum: 5, seeds: 7, objection: 6, crossex: 6, coolhead: 7, burden: 7, crescendo: 6, timeline: 6,
  custody: 6, alibi: 6, diagram: 6, receipt: 6, ledger: 6, eyewitness: 5, reassure: 5, plea: 5, eye: 5, steady: 4,
  discovery: 5, sidebar: 4, midnight: 4, photo: 4, neighbour: 4, question: 3, surprise: 5, pause: 2,
};

function deckFit(run, c) {
  // Prefer juries that like what the deck plays, with lower thresholds.
  const suits = {};
  for (const inst of run.deck) {
    const def = E.cardDef(inst);
    if (def.doubt || def.finalDay) suits[def.suit] = (suits[def.suit] || 0) + 1;
  }
  const total = Object.values(suits).reduce((a, b) => a + b, 0) || 1;
  let s = 0;
  for (const j of c.jurors) {
    s -= j.t - j.d;
    s += ((suits[j.likes] || 0) / total) * 3;
    if (j.dislikes) s -= ((suits[j.dislikes] || 0) / total) * 1.5;
  }
  return s;
}

export function chooseCaseIndex(run) {
  if (run.docket.length === 1) return 0;
  return deckFit(run, run.docket[0]) >= deckFit(run, run.docket[1]) ? 0 : 1;
}

export function between(run, { skill = 1, rand = Math.random } = {}) {
  if (run.phase === 'reward') {
    const r = run.reward;
    let card = null;
    let bestT = 4.5 - skill; // skip weak cards when skilled
    r.cards.forEach((id, k) => {
      const t = (TIER[id] || 4) + (rand() - 0.5) * (1 - skill) * 4;
      if (t > bestT) {
        bestT = t;
        card = k;
      }
    });
    E.takeReward(run, card, r.items.length ? 0 : null);
  }
  if (run.phase === 'chambers') {
    if (run.rep <= 12) E.pressConference(run);
    if (run.shop.item && !run.shop.item.sold) E.buyItem(run);
    // Strike a starter.
    const weak = run.deck.findIndex((c) => !c.up && (c.id === 'fact' || c.id === 'reason'));
    if (weak >= 0 && run.fees >= E.removePrice(run) + 10) E.removeCard(run, weak);
    const offers = run.shop.cards.map((c, k) => ({ k, t: TIER[c.id] || 4, c })).sort((a, b) => b.t - a.t);
    for (const o of offers) if (o.t >= 6 && run.fees >= o.c.price) E.buyCard(run, o.k);
    // Upgrade the best unupgraded card.
    while (run.fees >= E.T.prices.upgrade) {
      const cand = run.deck
        .map((c, k) => ({ k, t: TIER[c.id] ?? (c.id === 'rebut' ? 5 : c.id === 'witness' ? 5 : 2), c }))
        .filter((x) => !x.c.up)
        .sort((a, b) => b.t - a.t)[0];
      if (!cand) break;
      E.upgradeCard(run, cand.k);
    }
    E.leaveChambers(run);
  }
  if (run.phase === 'docket') E.chooseCase(run, chooseCaseIndex(run));
}

/** Play a whole career. Returns the finished run. */
export function playRun(seed, opts = {}) {
  const rand = botRng(typeof seed === 'number' ? seed : [...String(seed)].reduce((a, c) => a * 31 + c.charCodeAt(0), 7));
  const o = { skill: 1, rand, ...opts };
  const run = E.newRun(seed);
  for (let guard = 0; guard < 200; guard++) {
    if (run.phase === 'trial') playTrial(run, o);
    else if (run.phase === 'verdict') {
      o.onVerdict?.(run);
      E.closeCase(run);
    } else if (run.phase === 'over' || run.phase === 'won') break;
    else between(run, o);
  }
  return run;
}
