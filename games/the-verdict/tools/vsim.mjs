// Versus simulator: bot against bot.
//   node games/the-verdict/tools/vsim.mjs [--matches 200] [--skills 1,1] [--set need=7] [--agency]
// Reports the Defence's case win rate (target ~50%), hung juries, margins, match length and
// seat 0's match win rate. --agency pits the bot against a random player and a do-nothing one.
// --set key=value overrides a VS number (JSON value), e.g. --set 't=[3,7]'.
import * as V from '../js/versus.js';
import { playMatch } from '../js/vbot.js';

const args = process.argv.slice(2);
const opt = (k, d) => {
  const i = args.indexOf(`--${k}`);
  return i >= 0 ? args[i + 1] : d;
};
for (let i = 0; i < args.length; i++) {
  if (args[i] !== '--set') continue;
  const [k, v] = args[i + 1].split('=');
  V.VS[k] = JSON.parse(v);
}
const N = +opt('matches', 200);
const skills = opt('skills', '1,1').split(',').map(Number);
const ci = (p, n) => (1.96 * Math.sqrt((p * (1 - p)) / n) * 100).toFixed(1);

function run(label, opts) {
  const t0 = Date.now();
  let cases = 0;
  let defWins = 0;
  let hung = 0;
  let margin = 0;
  let seat0 = 0;
  let len = 0;
  let unanimous = 0;
  const bySeat = [0, 0];
  for (let k = 0; k < N; k++) {
    const m = playMatch(5000 + k, opts);
    if (m.wins[0] > m.wins[1]) seat0++;
    len += m.record.length;
    for (const r of m.record) {
      cases++;
      if (r.acquitted) defWins++;
      if (r.hung) hung++;
      margin += Math.abs(r.ng - r.g);
      if (r.ng === 12 || r.g === 12) unanimous++;
      bySeat[r.winner]++;
    }
  }
  const p = defWins / cases;
  console.log(`\n${label}  (${((Date.now() - t0) / N).toFixed(0)} ms/match, ${cases} cases)`);
  console.log(`  Defence wins ${(100 * p).toFixed(1)}% ±${ci(p, cases)}   hung ${((100 * hung) / cases).toFixed(1)}%   mean margin ${(margin / cases).toFixed(1)}   12–0 ${((100 * unanimous) / cases).toFixed(1)}%`);
  console.log(`  seat 0 wins ${((100 * seat0) / N).toFixed(1)}% of matches; cases per match ${(len / N).toFixed(2)}; case wins by seat ${bySeat.join(' / ')}`);
}

if (args.includes('--agency')) {
  const random = (m, seat, o) => {
    for (let guard = 0; guard < 20; guard++) {
      const P = m.trial.p[seat];
      const opts = [];
      P.hand.forEach((c, i) => {
        for (let t = 0; t < 12; t++) if (V.canPlace(m, seat, i, t).ok) opts.push([i, t]);
      });
      if (!opts.length || o.rand() < 0.15) break;
      const [i, t] = opts[Math.floor(o.rand() * opts.length)];
      V.place(m, seat, i, t);
    }
    V.lock(m, seat);
  };
  const nothing = (m, seat) => V.lock(m, seat);
  run('bot (seat 0) vs random (seat 1)', [{ skill: 1 }, { play: random }]);
  run('bot (seat 0) vs nothing (seat 1)', [{ skill: 1 }, { play: nothing }]);
  run('skill 0.4 (seat 0) vs bot (seat 1)', [{ skill: 0.4 }, { skill: 1 }]);
} else run(`bots at skill ${skills.join(' / ')}`, [{ skill: skills[0] }, { skill: skills[1] }]);
