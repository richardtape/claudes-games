// The Verdict: rules engine. Pure and DOM-free. The whole run is one plain JSON object
// (a save is JSON.stringify) whose RNG state is the number `run.rng`.
//
// Phases: docket → trial → verdict → reward → chambers → docket … → over | won
// Each action returns { ok, events } (or { ok: false, why }). Events describe what happened
// in order, for the UI to animate: doubt, guilt, swayed, unswayed, rebut, resolve, draw,
// argue, objection, hearsay, verdict, …
import { hashString } from '../../../shared/rng.js';
import * as D from './data.js';

export const SAVE_VERSION = 1;
export const T = D.TUNING;

// ── randomness (mulberry32 on run.rng) ──────────────────────────────────────
function rnd(run) {
  run.rng = (run.rng + 0x6d2b79f5) >>> 0;
  let t = run.rng;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
const int = (run, lo, hi) => lo + Math.floor(rnd(run) * (hi - lo + 1));
const pick = (run, arr) => arr[Math.floor(rnd(run) * arr.length)];
function shuffle(run, arr) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rnd(run) * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}
function weighted(run, items, w) {
  const total = items.reduce((s, it) => s + w(it), 0);
  let r = rnd(run) * total;
  for (const it of items) if ((r -= w(it)) < 0) return it;
  return items[items.length - 1];
}

// ── cards ───────────────────────────────────────────────────────────────────
export function cardDef(inst) {
  const base = D.CARDS[inst.id];
  if (!base) throw new Error(`unknown card ${inst.id}`);
  return inst.up ? { ...base, ...base.up, name: base.name + '+' } : base;
}
export function cardCost(run, inst) {
  const def = cardDef(inst);
  let c = def.cost;
  // Ironside taxes Procedure that already costs something: a free card stays free (Sidebar's +1 Time
  // would otherwise cost exactly what it gives).
  if (run.trial?.case.boss === 'ironside' && def.suit === 'procedure' && def.cost > 0) c += 1;
  if (inst.id === 'objection' && run.items.includes('gavel')) c -= 1;
  return Math.max(0, c);
}
export const needsTarget = (def) => D.TARGETED.has(def.area);

// ── juror geometry ──────────────────────────────────────────────────────────
// Seats 0–5 are the front row, 6–11 the back row; seat i sits in front of seat i + 6.
export const rowOf = (j) => (j < 6 ? 0 : 1);
export function neighbours(j) {
  const out = [];
  if (j % 6 > 0) out.push(j - 1);
  if (j % 6 < 5) out.push(j + 1);
  return out;
}
export const swayed = (jr) => jr.d >= jr.t;
export const votesOf = (jurors) => jurors.filter(swayed).length;

function cardArea(run, def, target) {
  const js = run.trial.jurors;
  switch (def.area) {
    case 'one':
      return [target];
    case 'adj':
      return [target, ...neighbours(target)];
    case 'row': {
      const r = rowOf(target) * 6;
      return [0, 1, 2, 3, 4, 5].map((i) => r + i);
    }
    case 'col':
      return [target, target < 6 ? target + 6 : target - 6];
    case 'all':
      return js.map((_, i) => i);
    case 'unswayed':
      return js.map((_, i) => i).filter((i) => !swayed(js[i]));
    case 'random3':
      return shuffle(
        run,
        js.map((_, i) => i),
      ).slice(0, 3);
    default:
      return [];
  }
}

/** The doubt a card would add to juror j (before the threshold cap). */
export function doubtFor(run, def, j, target) {
  const tr = run.trial;
  const jr = tr.jurors[j];
  let base = def.doubt || 0;
  if (def.finalDay && tr.day === T.days) base = def.finalDay;
  if (base <= 0 && !(def.center && j === target)) return 0;
  let n = base;
  if (def.perSuit) n += (tr.played[def.perSuit[0]] || 0) * def.perSuit[1];
  if (def.center && j === target) n += def.center;
  n += tr.rapport;
  if (run.items.includes('pen') && tr.cardsToday === 0) n += 2;
  if (def.suit === 'evidence' && run.items.includes('glasses')) n += 1;
  if (def.suit === 'testimony' && run.items.includes('hanky')) n += 1;
  if (def.suit === 'rhetoric' && run.items.includes('elocution')) n += 1;
  if (jr.likes === def.suit) n *= T.likeMult;
  else if (jr.dislikes === def.suit && !run.items.includes('notes')) n = Math.floor(n * T.dislikeMult);
  return n;
}

function addDoubt(run, j, n, ev, why) {
  const jr = run.trial.jurors[j];
  if (n <= 0) return false;
  const was = swayed(jr);
  const before = jr.d;
  jr.d = Math.min(jr.t, jr.d + n);
  const gained = jr.d - before;
  ev.push({ type: 'doubt', j, n: gained, raw: n, why });
  if (!was && swayed(jr)) {
    ev.push({ type: 'swayed', j });
    run.trial.swayedToday++;
    return true;
  }
  return false;
}

// ── run setup ───────────────────────────────────────────────────────────────
export function newRun(seed = 'run', opts = {}) {
  const run = {
    v: SAVE_VERSION,
    seed: String(seed),
    daily: !!opts.daily,
    rng: hashString(String(seed)),
    phase: 'docket',
    rep: T.repStart,
    fees: 0,
    score: 0,
    deck: D.STARTER_DECK.map((id) => ({ id, up: false })),
    items: [],
    record: [],
    usedCharges: [],
    removes: 0,
    docket: null,
    trial: null,
    verdict: null,
    reward: null,
    shop: null,
    stats: { ng: 0, acquittals: 0, played: 0, objections: 0, swayed: 0, unanimous: 0 },
    uid: 0,
  };
  makeDocket(run);
  return run;
}

export const caseIndex = (run) => run.record.length;
export const courtOf = (idx) => Math.floor(idx / 3);
export const isBossIndex = (idx) => idx % 3 === 2;
export const TOTAL_CASES = 9;
const SOLO_TRAITS = ['stubborn', 'talkative', 'nervous', 'sympathetic'];

function makeJury(run, court, boss) {
  const [lo, hi] = T.threshold[court];
  const used = new Set();
  const jurors = [];
  for (let i = 0; i < 12; i++) {
    const likes = pick(run, ['evidence', 'testimony', 'rhetoric']);
    let surname;
    do surname = pick(run, D.SURNAMES);
    while (used.has(surname));
    used.add(surname);
    const occ = pick(run, D.OCCUPATIONS[likes]);
    const others = ['evidence', 'testimony', 'rhetoric'].filter((s) => s !== likes);
    const dislikes = rnd(run) < 0.4 ? pick(run, others) : null;
    let t = int(run, lo, hi) + (boss === 'appeal' ? 1 : 0);
    const trait = rnd(run) < 0.3 ? pick(run, SOLO_TRAITS) : null;
    if (trait === 'stubborn') t += 2;
    const d = trait === 'sympathetic' ? Math.min(t - 1, 2) : 0;
    jurors.push({ name: surname, occ, likes, dislikes, trait, t, d, resolve: 0, look: int(run, 1, 2 ** 30) });
  }
  return jurors;
}

function makeCase(run, idx, prosecutor, boss) {
  const court = courtOf(idx);
  let charge;
  if (boss) charge = D.BOSS_CHARGES[court];
  else {
    const left = D.CHARGES.filter((c) => !run.usedCharges.includes(c));
    charge = pick(run, left.length ? left : D.CHARGES);
    run.usedCharges.push(charge);
  }
  const bossDef = boss ? D.BOSSES.find((b) => b.id === boss) : null;
  const strength = T.courtStrength[court] * (1 + T.caseStep * (idx % 3));
  return {
    idx,
    court,
    charge,
    defendant: pick(run, D.DEFENDANTS),
    defSeed: int(run, 1, 2 ** 30),
    prosecutor,
    boss: boss || null,
    judge: bossDef?.judge || null,
    need: bossDef?.need || T.need,
    strength,
    fee: T.fee.base + T.fee.perCourt * court,
    jurors: makeJury(run, court, boss),
  };
}

function makeDocket(run) {
  const idx = caseIndex(run);
  const court = courtOf(idx);
  if (isBossIndex(idx)) {
    const b = D.BOSSES[court];
    run.docket = [makeCase(run, idx, b.prosecutor, b.id)];
  } else {
    const pool = shuffle(run, ['pell', 'ortega', 'grimsby', 'dunmore']);
    run.docket = [makeCase(run, idx, pool[0], null), makeCase(run, idx, pool[1], null)];
  }
  run.phase = 'docket';
}

/** The boss waiting at the end of the current court. */
export function upcomingBoss(run) {
  const idx = caseIndex(run);
  return D.BOSSES[courtOf(Math.min(idx, TOTAL_CASES - 1))];
}

// ── trials ──────────────────────────────────────────────────────────────────
export function chooseCase(run, i) {
  if (run.phase !== 'docket') return { ok: false, why: 'not choosing a case' };
  const c = run.docket[i];
  if (!c) return { ok: false, why: 'no such case' };
  run.docket = null;
  const ev = [];
  startTrial(run, c, ev);
  return { ok: true, events: ev };
}

function startTrial(run, c, ev) {
  const jurors = c.jurors.map((j) => ({ ...j }));
  if (run.items.includes('letters')) for (const j of jurors) j.d = Math.min(j.t, j.d + 1);
  const draw = shuffle(
    run,
    run.deck.map((inst) => ({ uid: ++run.uid, id: inst.id, up: inst.up })),
  );
  const pros = D.PROSECUTORS[c.prosecutor];
  run.trial = {
    case: { ...c, jurors: undefined },
    day: 0,
    time: 0,
    jurors,
    draw,
    hand: [],
    discard: [],
    exhausted: [],
    rebuttal: 0,
    weaken: 0,
    build: 0,
    rapport: 0,
    powers: {},
    intents: [],
    bag: [],
    lastArg: -1,
    played: {},
    cardsToday: 0,
    swayedToday: 0,
    twice: 0,
    drain: 0,
    argsLanded: 0,
    objections: 0,
    perArgs: pros.boss ? 2 : 1,
  };
  delete run.trial.case.jurors;
  run.phase = 'trial';
  startDay(run, ev);
}

function nextArgument(run) {
  const tr = run.trial;
  const pros = D.PROSECUTORS[tr.case.prosecutor];
  if (!tr.bag.length) {
    tr.bag = shuffle(
      run,
      pros.args.map((_, i) => i),
    );
    if (tr.bag[0] === tr.lastArg && tr.bag.length > 1) tr.bag.push(tr.bag.shift());
  }
  const i = tr.bag.shift();
  tr.lastArg = i;
  const a = pros.args[i];
  const s = Math.max(1, Math.round(a.s * tr.case.strength)) + tr.build;
  tr.build = 0;
  if (a.build) tr.build = a.build;
  return { name: a.name, line: a.line, area: a.area, s, hearsay: a.hearsay || 0, drain: a.drain || 0, build: a.build || 0 };
}

function startDay(run, ev) {
  const tr = run.trial;
  tr.day++;
  tr.time = T.timePerDay - tr.drain;
  tr.drain = 0;
  if (tr.day === 1 && run.items.includes('coffee')) tr.time++;
  if (tr.day === T.days && run.items.includes('watch')) tr.time++;
  tr.rebuttal = (tr.powers.coolhead || 0) + (run.items.includes('tie') ? 2 : 0);
  tr.played = {};
  tr.cardsToday = 0;
  tr.swayedToday = 0;
  tr.twice = 0;
  if (tr.powers.gallery) tr.rapport += tr.powers.gallery;
  if (tr.powers.secondchair) {
    const cand = tr.jurors
      .map((jr, j) => ({ j, need: jr.t - jr.d }))
      .filter((x) => x.need > 0)
      .sort((a, b) => a.need - b.need || a.j - b.j)[0];
    if (cand) addDoubt(run, cand.j, tr.powers.secondchair, ev, 'secondchair');
  }
  ev.push({ type: 'day', day: tr.day });
  let n = T.handSize;
  if (tr.day === 1 && run.items.includes('library')) n += 2;
  drawCards(run, n, ev);
  tr.intents = [];
  if (tr.day < T.days) for (let k = 0; k < tr.perArgs; k++) tr.intents.push(nextArgument(run));
}

function drawCards(run, n, ev) {
  const tr = run.trial;
  for (let k = 0; k < n; k++) {
    if (tr.hand.length >= 10) break;
    if (!tr.draw.length) {
      if (!tr.discard.length) break;
      tr.draw = shuffle(run, tr.discard);
      tr.discard = [];
      ev.push({ type: 'reshuffle' });
    }
    const c = tr.draw.pop();
    tr.hand.push(c);
    ev.push({ type: 'draw', uid: c.uid });
  }
}

/** Can the card at hand index i be played on target (a juror index or null)? */
export function canPlay(run, i, target = null) {
  const tr = run.trial;
  if (run.phase !== 'trial' || !tr) return { ok: false, why: 'no trial' };
  const inst = tr.hand[i];
  if (!inst) return { ok: false, why: 'no such card' };
  const def = cardDef(inst);
  const cost = cardCost(run, inst);
  if (cost > tr.time) return { ok: false, why: 'Not enough Time' };
  if (def.object && !tr.intents.length) return { ok: false, why: 'Nothing to object to today' };
  if (needsTarget(def) && !(Number.isInteger(target) && target >= 0 && target < 12)) return { ok: false, why: 'Pick a juror' };
  return { ok: true, def, cost };
}

export function play(run, i, target = null) {
  const chk = canPlay(run, i, target);
  if (!chk.ok) return chk;
  const { def, cost } = chk;
  const tr = run.trial;
  const inst = tr.hand.splice(i, 1)[0];
  tr.time -= cost;
  const ev = [{ type: 'play', uid: inst.uid, id: inst.id, up: inst.up, target, cost }];
  run.stats.played++;

  // doubt
  const hitsDoubt = (def.doubt || def.finalDay || def.center) && def.area;
  let targetSwayed = false;
  if (hitsDoubt) {
    const area = cardArea(run, def, target);
    const reps = def.suit === 'rhetoric' && tr.twice ? 2 : 1;
    if (reps === 2) tr.twice--;
    for (let r = 0; r < reps; r++) {
      const amounts = area.map((j) => [j, doubtFor(run, def, j, target)]);
      for (const [j, n] of amounts) if (addDoubt(run, j, n, ev, 'card') && j === target) targetSwayed = true;
    }
  }
  if (def.likers) {
    const [suit, n] = def.likers;
    tr.jurors.forEach((jr, j) => {
      if (jr.likes === suit && j !== target) addDoubt(run, j, n, ev, 'card');
    });
  }
  if (def.resolve && def.area) {
    const area = def.area === 'random3' ? [] : cardArea(run, def, target);
    for (const j of area) {
      tr.jurors[j].resolve += def.resolve;
      ev.push({ type: 'resolve', j, n: def.resolve });
    }
  }
  if (def.rebut) {
    tr.rebuttal += def.rebut;
    ev.push({ type: 'rebut', n: def.rebut, total: tr.rebuttal });
  }
  if (def.weaken) {
    tr.weaken += def.weaken;
    ev.push({ type: 'weaken', n: def.weaken, total: tr.weaken });
  }
  if (def.object && tr.intents.length) {
    const struck = tr.intents.shift();
    tr.objections++;
    run.stats.objections++;
    ev.push({ type: 'objection', arg: struck });
  }
  if (def.time) {
    tr.time += def.time;
    ev.push({ type: 'time', n: def.time });
  }
  if (def.refund && targetSwayed) {
    tr.time += def.refund;
    ev.push({ type: 'time', n: def.refund, why: 'refund' });
  }
  if (def.twice) {
    tr.twice++;
    ev.push({ type: 'twice' });
  }
  if (def.power) {
    const { key, n } = def.power;
    if (key === 'rapport') tr.rapport += n;
    else tr.powers[key] = (tr.powers[key] || 0) + n;
    ev.push({ type: 'power', key, n });
  }
  if (def.hearsay) addHearsay(run, def.hearsay, 'discard', ev);
  if (def.draw) drawCards(run, def.draw, ev);
  // Momentum: a card per juror swayed by this play.
  const newlySwayed = ev.filter((e) => e.type === 'swayed').length;
  if (newlySwayed) run.stats.swayed += newlySwayed;
  if (newlySwayed && tr.powers.momentum) drawCards(run, newlySwayed * tr.powers.momentum, ev);

  tr.played[def.suit] = (tr.played[def.suit] || 0) + 1;
  tr.cardsToday++;
  if (def.exhaust || def.power) tr.exhausted.push(inst);
  else tr.discard.push(inst);
  return { ok: true, events: ev };
}

function addHearsay(run, n, where, ev) {
  const tr = run.trial;
  for (let k = 0; k < n; k++) {
    const c = { uid: ++run.uid, id: 'hearsay', up: false, temp: true };
    if (where === 'draw') tr.draw.splice(int(run, 0, tr.draw.length), 0, c);
    else tr.discard.push(c);
    ev.push({ type: 'hearsay', uid: c.uid, where });
  }
}

// ── the prosecution's arguments ─────────────────────────────────────────────
function byDoubt(jurors) {
  return jurors
    .map((jr, j) => ({ j, d: jr.d, need: jr.t - jr.d }))
    .sort((a, b) => b.d - a.d || a.need - b.need || a.j - b.j);
}

/** Juror indices an argument reaches right now (random3 returns null: decided when it lands). */
export function argTargets(jurors, area) {
  if (area === 'all') return jurors.map((_, j) => j);
  if (area === 'front') return [0, 1, 2, 3, 4, 5];
  if (area === 'back') return [6, 7, 8, 9, 10, 11];
  if (area === 'top') return byDoubt(jurors).slice(0, 1).map((x) => x.j);
  if (area === 'top3') return byDoubt(jurors).slice(0, 3).map((x) => x.j);
  if (area === 'swayed') {
    const s = jurors.map((jr, j) => (swayed(jr) ? j : -1)).filter((j) => j >= 0);
    return s.length ? s : byDoubt(jurors).slice(0, 1).map((x) => x.j);
  }
  if (area.startsWith('likes:')) {
    const suit = area.slice(6);
    return jurors.map((jr, j) => (jr.likes === suit ? j : -1)).filter((j) => j >= 0);
  }
  if (area === 'random3') return null;
  return [];
}

export const ARG_AREA_TEXT = {
  all: 'every juror',
  front: 'the front row',
  back: 'the back row',
  top: 'the most doubtful juror',
  top3: 'the 3 most doubtful jurors',
  swayed: 'every swayed juror',
  random3: '3 random jurors',
  'likes:evidence': 'jurors who like Evidence',
  'likes:testimony': 'jurors who like Testimony',
  'likes:rhetoric': 'jurors who like Rhetoric',
};

/**
 * Today's arguments with the strength that will land after Rebuttal (shared out in order),
 * weakening and the umbrella, and the jurors each would hit now:
 * [{ arg, s, landed, targets: [j] | null }].
 */
export function argumentPlan(run) {
  const tr = run.trial;
  let pool = tr.rebuttal;
  return tr.intents.map((arg, k) => {
    let s = Math.max(0, arg.s - tr.weaken);
    if (k === 0 && tr.argsLanded === 0 && run.items.includes('umbrella')) s = Math.max(0, s - 3);
    const used = Math.min(pool, s);
    pool -= used;
    return { arg, s, landed: s - used, rebutted: used, targets: argTargets(tr.jurors, arg.area) };
  });
}

/** The guilt one argument would put on juror j (after Nervous; Resolve absorbs from this). */
export const guiltFor = (jr, landed) => (landed > 0 ? landed + (jr.trait === 'nervous' ? 1 : 0) : 0);

function landArguments(run, ev) {
  const tr = run.trial;
  const plan = argumentPlan(run);
  for (const p of plan) {
    const targets = p.targets ?? shuffle(
      run,
      tr.jurors.map((_, j) => j),
    ).slice(0, 3);
    ev.push({ type: 'argue', arg: p.arg, s: p.s, landed: p.landed, rebutted: p.rebutted, targets });
    for (const j of targets) {
      const jr = tr.jurors[j];
      let g = guiltFor(jr, p.landed);
      const absorbed = Math.min(jr.resolve, g);
      jr.resolve -= absorbed;
      g -= absorbed;
      const was = swayed(jr);
      const before = jr.d;
      jr.d = Math.max(0, jr.d - g);
      ev.push({ type: 'guilt', j, n: before - jr.d, absorbed });
      if (was && !swayed(jr)) ev.push({ type: 'unswayed', j });
    }
    if (p.arg.hearsay) addHearsay(run, p.arg.hearsay, 'draw', ev);
    if (p.arg.drain) {
      tr.drain += p.arg.drain;
      ev.push({ type: 'drain', n: p.arg.drain });
    }
    tr.argsLanded++;
  }
  tr.intents = [];
}

function jurorsTalk(run, ev) {
  const tr = run.trial;
  const gifts = [];
  tr.jurors.forEach((jr, j) => {
    if (!swayed(jr)) return;
    const n = (jr.trait === 'talkative' ? 1 : 0) + (tr.powers.seeds || 0);
    if (n) for (const k of neighbours(j)) gifts.push([k, n, j]);
  });
  for (const [k, n, from] of gifts) addDoubt(run, k, n, ev, `talk:${from}`);
}

export function endDay(run) {
  if (run.phase !== 'trial') return { ok: false, why: 'no trial' };
  const tr = run.trial;
  const ev = [{ type: 'endday', day: tr.day }];
  // Hand to the discard pile.
  tr.discard.push(...tr.hand);
  tr.hand = [];
  if (tr.day >= T.days) {
    reachVerdict(run, ev);
    return { ok: true, events: ev };
  }
  landArguments(run, ev);
  jurorsTalk(run, ev);
  startDay(run, ev);
  return { ok: true, events: ev };
}

// ── the verdict ─────────────────────────────────────────────────────────────
function reachVerdict(run, ev) {
  const tr = run.trial;
  const c = tr.case;
  const votes = tr.jurors.map(swayed);
  const ng = votes.filter(Boolean).length;
  const acquitted = ng >= c.need;
  const repLoss = 12 - ng + (acquitted ? 0 : T.convictionPenalty);
  const fee = (acquitted ? c.fee : 0) + T.fee.perVote * ng + (run.items.includes('clippings') ? ng : 0);
  const closest = tr.jurors
    .map((jr, j) => ({ j, short: jr.t - jr.d }))
    .filter((x) => x.short > 0)
    .sort((a, b) => a.short - b.short || a.j - b.j)[0];
  run.verdict = {
    votes,
    ng,
    need: c.need,
    acquitted,
    repLoss,
    fee,
    points: ng + (acquitted ? 5 : 0),
    closest: closest ? { j: closest.j, short: closest.short, name: tr.jurors[closest.j].name } : null,
    order: revealOrder(run, votes),
  };
  run.phase = 'verdict';
  ev.push({ type: 'verdict', ...run.verdict });
}

/** An order to read the votes that keeps it close: alternate while both kinds remain. */
function revealOrder(run, votes) {
  const ng = shuffle(
    run,
    votes.map((v, j) => (v ? j : -1)).filter((j) => j >= 0),
  );
  const g = shuffle(
    run,
    votes.map((v, j) => (v ? -1 : j)).filter((j) => j >= 0),
  );
  const out = [];
  let turn = ng.length >= g.length ? 1 : 0;
  while (ng.length || g.length) {
    if ((turn && ng.length) || !g.length) out.push(ng.shift());
    else out.push(g.shift());
    turn ^= 1;
  }
  return out;
}

/** Apply the verdict: reputation, fee, record. Moves to reward, or ends the run. */
export function closeCase(run) {
  if (run.phase !== 'verdict') return { ok: false, why: 'no verdict' };
  const v = run.verdict;
  const c = run.trial.case;
  run.rep = Math.max(0, run.rep - v.repLoss);
  run.fees += v.fee;
  run.score += v.points;
  run.stats.ng += v.ng;
  if (v.acquitted) run.stats.acquittals++;
  if (v.ng === 12) run.stats.unanimous++;
  run.record.push({
    charge: c.charge,
    defendant: c.defendant,
    defSeed: c.defSeed,
    court: c.court,
    prosecutor: c.prosecutor,
    boss: c.boss,
    ng: v.ng,
    need: v.need,
    acquitted: v.acquitted,
  });
  const lastTrial = run.trial;
  run.trial = null;
  run.lastJury = lastTrial.jurors.map((j) => ({ name: j.name, look: j.look, d: j.d, t: j.t }));
  if (run.rep <= 0) {
    run.phase = 'over';
    return { ok: true, events: [{ type: 'disbarred' }] };
  }
  if (run.record.length >= TOTAL_CASES) {
    run.phase = 'won';
    return { ok: true, events: [{ type: 'career' }] };
  }
  makeReward(run, c);
  return { ok: true, events: [] };
}

const RARITY_W = { common: 60, uncommon: 30, rare: 10 };
function rollCards(run, n, rareBoost = 0) {
  const out = [];
  while (out.length < n) {
    const rarity = weighted(run, ['common', 'uncommon', 'rare'], (r) => RARITY_W[r] + (r === 'rare' ? rareBoost : 0));
    const pool = D.REWARD_POOL.filter((id) => D.CARDS[id].rarity === rarity && !out.includes(id));
    if (pool.length) out.push(pick(run, pool));
  }
  return out;
}

function makeReward(run, c) {
  const items = c.boss ? shuffle(run, D.ITEM_POOL.filter((id) => !run.items.includes(id))).slice(0, 2) : [];
  run.reward = { cards: rollCards(run, 3, c.boss ? 20 : 0), items };
  run.phase = 'reward';
}

/** Take a reward card (index or null to skip) and an item (index, required when offered). */
export function takeReward(run, card = null, item = null) {
  if (run.phase !== 'reward') return { ok: false, why: 'no reward' };
  const r = run.reward;
  if (r.items.length && !(item >= 0 && item < r.items.length)) return { ok: false, why: 'Pick an item' };
  if (card !== null && r.cards[card]) run.deck.push({ id: r.cards[card], up: false });
  if (r.items.length) run.items.push(r.items[item]);
  run.reward = null;
  openChambers(run);
  return { ok: true, events: [] };
}

// ── chambers (the shop) ─────────────────────────────────────────────────────
export const removePrice = (run) => T.prices.remove + T.prices.removeStep * run.removes;

function openChambers(run) {
  const cards = rollCards(run, 3).map((id) => ({ id, price: T.prices[D.CARDS[id].rarity], sold: false }));
  const left = D.ITEM_POOL.filter((id) => !run.items.includes(id));
  const item = left.length ? { id: pick(run, left), price: T.prices.item, sold: false } : null;
  run.shop = { cards, item, removed: false, pressed: false };
  run.phase = 'chambers';
}

function spend(run, price) {
  if (run.fees < price) return false;
  run.fees -= price;
  return true;
}

export function buyCard(run, i) {
  const s = run.shop?.cards[i];
  if (run.phase !== 'chambers' || !s || s.sold) return { ok: false, why: 'Not for sale' };
  if (!spend(run, s.price)) return { ok: false, why: 'Not enough in fees' };
  s.sold = true;
  run.deck.push({ id: s.id, up: false });
  return { ok: true, events: [] };
}

export function buyItem(run) {
  const s = run.shop?.item;
  if (run.phase !== 'chambers' || !s || s.sold) return { ok: false, why: 'Not for sale' };
  if (!spend(run, s.price)) return { ok: false, why: 'Not enough in fees' };
  s.sold = true;
  run.items.push(s.id);
  return { ok: true, events: [] };
}

export function removeCard(run, deckIdx) {
  if (run.phase !== 'chambers' || run.shop.removed) return { ok: false, why: 'One strike per visit' };
  if (!run.deck[deckIdx] || run.deck.length <= 5) return { ok: false, why: 'Keep at least 5 cards' };
  if (!spend(run, removePrice(run))) return { ok: false, why: 'Not enough in fees' };
  run.deck.splice(deckIdx, 1);
  run.removes++;
  run.shop.removed = true;
  return { ok: true, events: [] };
}

export function upgradeCard(run, deckIdx) {
  const inst = run.deck[deckIdx];
  if (run.phase !== 'chambers' || !inst || inst.up) return { ok: false, why: 'Already upgraded' };
  if (!spend(run, T.prices.upgrade)) return { ok: false, why: 'Not enough in fees' };
  inst.up = true;
  return { ok: true, events: [] };
}

export function pressConference(run) {
  if (run.phase !== 'chambers' || run.shop.pressed) return { ok: false, why: 'Once per visit' };
  if (!spend(run, T.prices.press)) return { ok: false, why: 'Not enough in fees' };
  run.rep += T.pressRep;
  run.shop.pressed = true;
  return { ok: true, events: [] };
}

export function leaveChambers(run) {
  if (run.phase !== 'chambers') return { ok: false, why: 'not in chambers' };
  run.shop = null;
  makeDocket(run);
  return { ok: true, events: [] };
}

// ── save/restore ────────────────────────────────────────────────────────────
export const serialize = (run) => JSON.stringify(run);
export function restore(json) {
  try {
    const run = typeof json === 'string' ? JSON.parse(json) : json;
    if (!run || run.v !== SAVE_VERSION) return null;
    return run;
  } catch {
    return null;
  }
}
