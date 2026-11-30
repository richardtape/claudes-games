// Rules simulator: bot against bot.
//   node games/come-by/tools/sim.mjs [--games 200] [--a 3] [--b 3] [--noise 10] [--set flee=3] [--set 'gate=[2,3,4]']
//          [--random 2] [--agency] [--ladder] [--fields]
// --a / --b are search depths (0 = random play). Seats alternate who moves first, and each
// opening is played twice with the bots swapped, so a rate for "a" is not a rate for "first".
// --random N plays N random plies first (opening variety). --agency: random vs depth 1..4.
// --ladder: each depth against the one below.
// Reports: who wins (first mover, bot a), length in plies, dusk and shared days, final margins,
// lead changes, and the share of turns that penned a sheep.
import { newGame, toPos, genMoves, make, outcome, DEFAULT_RULES } from '../js/engine.js';
import { thinkPos, randomMove, botRng } from '../js/bot.js';
import { FIELDS, gameOn } from '../js/fields.js';

const args = process.argv.slice(2);
const opt = (k, d) => {
  const i = args.indexOf(`--${k}`);
  return i >= 0 ? args[i + 1] : d;
};
const rules = {};
for (let i = 0; i < args.length; i++) {
  if (args[i] !== '--set') continue;
  const [k, v] = args[i + 1].split('=');
  rules[k] = JSON.parse(v);
}
const N = +opt('games', 200);
const noise = +opt('noise', 10);
const randomPlies = +opt('random', 2);
const ci = (p, n) => (1.96 * Math.sqrt((p * (1 - p)) / n) * 100).toFixed(1);

export function playGame({ rules, depths, first, seed, noise = 10, randomPlies = 2, layout = null, field = null }) {
  const s = field ? gameOn(field, { rules, first }) : newGame({ rules, first, layout });
  const pos = toPos(s);
  const openRand = botRng(seed * 2654435761);
  const rands = [botRng(seed * 7 + 11), botRng(seed * 13 + 5)];
  let lead = 0;
  let leadChanges = 0;
  let pens = 0;
  let o = -1;
  const firstPen = [-1, -1];
  while ((o = outcome(pos)) < 0) {
    const seat = pos.turn;
    let mv;
    if (pos.ply < randomPlies) mv = randomMove(pos, openRand);
    else if (depths[seat] === 0) mv = randomMove(pos, rands[seat]);
    else mv = thinkPos(pos, { depth: depths[seat], noise, rand: rands[seat] }).move;
    const before = pos.score[0] + pos.score[1];
    make(pos, mv);
    if (pos.score[0] + pos.score[1] > before) {
      pens++;
      if (firstPen[0] < 0) firstPen[0] = pos.ply;
    }
    const l = Math.sign(pos.score[0] - pos.score[1]);
    if (l !== 0 && l !== lead) {
      if (lead !== 0) leadChanges++;
      lead = l;
    }
  }
  return { winner: o, plies: pos.ply, score: pos.score.slice(), dusk: pos.ply >= pos.cap, leadChanges, pens, firstPen: firstPen[0] };
}

function batch(label, depths, n = N, field = null) {
  const t0 = Date.now();
  let firstWins = 0;
  let aWins = 0;
  let shared = 0;
  let dusk = 0;
  let plies = 0;
  let close = 0;
  let leadChanges = 0;
  let pens = 0;
  let firstPen = 0;
  let shut = 0;
  const lens = [];
  for (let g = 0; g < n; g++) {
    // Pairs: the same opening seed with the bots swapped, and the first mover alternating by pair.
    const pair = g >> 1;
    const swap = g & 1;
    const first = pair & 1;
    const d = swap ? [depths[1], depths[0]] : depths;
    const r = playGame({ rules, depths: d, first, seed: 1000 + pair, noise, randomPlies, field });
    if (r.winner === 2) shared++;
    else {
      if (r.winner === first) firstWins++;
      if (r.winner === (swap ? 1 : 0)) aWins++;
    }
    if (r.dusk) dusk++;
    plies += r.plies;
    lens.push(r.plies);
    const margin = Math.abs(r.score[0] - r.score[1]);
    if (margin <= 1) close++;
    if (Math.min(r.score[0], r.score[1]) === 0) shut++;
    leadChanges += r.leadChanges;
    pens += r.pens;
    firstPen += r.firstPen;
  }
  lens.sort((a, b) => a - b);
  const decided = n - shared;
  const pf = firstWins / decided;
  const pa = aWins / decided;
  console.log(
    `${label.padEnd(18)} first ${(100 * pf).toFixed(1)}% ±${ci(pf, decided)}  a ${(100 * pa).toFixed(1)}% ±${ci(pa, decided)}  plies ${(plies / n).toFixed(1)} (p10 ${lens[Math.floor(n * 0.1)]}, p90 ${lens[Math.floor(n * 0.9)]})  dusk ${((100 * dusk) / n).toFixed(0)}%  shared ${((100 * shared) / n).toFixed(0)}%  close ${((100 * close) / n).toFixed(0)}%  shutout ${((100 * shut) / n).toFixed(0)}%  leadchg ${(leadChanges / n).toFixed(2)}  penning turns ${((100 * pens) / plies).toFixed(0)}%  first pen ply ${(firstPen / n).toFixed(1)}  ${((Date.now() - t0) / n).toFixed(0)} ms/game`,
  );
}

if (import.meta.url === `file://${process.argv[1]}`) {
  console.log(`rules ${JSON.stringify({ ...DEFAULT_RULES, ...rules })}  games ${N}  noise ${noise}`);
  if (args.includes('--fields')) {
    const a = +opt('a', 3);
    for (const id of Object.keys(FIELDS)) batch(id, [a, a], N, id);
  } else if (args.includes('--agency')) {
    for (const d of [1, 2, 3]) batch(`depth ${d} v random`, [d, 0], Math.min(N, 100));
  } else if (args.includes('--ladder')) {
    batch('depth 1 v random', [1, 0]);
    batch('depth 2 v 1', [2, 1]);
    batch('depth 3 v 2', [3, 2]);
    batch('depth 4 v 3', [4, 3]);
  } else {
    const a = +opt('a', 3);
    const b = +opt('b', 3);
    batch(`depth ${a} v ${b}`, [a, b]);
  }
}
