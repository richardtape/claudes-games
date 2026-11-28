// Career simulator: plays whole runs with the bot at several skill levels.
//   node games/the-verdict/tools/sim.mjs [--runs 60] [--skills 1,0.6,0.3] [--set repStart=30] [--per-case]
// --set key=value overrides a TUNING number (dotted paths work: fee.perVote=3).
import { playRun } from '../js/bot.js';
import * as D from '../js/data.js';

const args = process.argv.slice(2);
const opt = (k, d) => {
  const i = args.indexOf(`--${k}`);
  return i >= 0 ? args[i + 1] : d;
};
const runs = +opt('runs', 60);
const skills = opt('skills', '1,0.6,0.3').split(',').map(Number);
for (let i = 0; i < args.length; i++) {
  if (args[i] !== '--set') continue;
  const [k, v] = args[i + 1].split('=');
  const path = k.split('.');
  let o = D.TUNING;
  while (path.length > 1) o = o[path.shift()];
  o[path[0]] = JSON.parse(v);
}

const pct = (x, n) => `${((100 * x) / n).toFixed(0)}%`;
for (const skill of skills) {
  const t0 = Date.now();
  let won = 0;
  const reached = Array(10).fill(0);
  const perCase = Array.from({ length: 9 }, () => ({ n: 0, acq: 0, ng: 0, margin: [] }));
  let scoreSum = 0;
  const deaths = Array(10).fill(0);
  let repAtEnd = 0;
  let objections = 0;
  for (let r = 0; r < runs; r++) {
    const run = playRun(1000 + r, {
      skill,
      onVerdict(run) {
        const v = run.verdict;
        const k = run.record.length;
        perCase[k].n++;
        perCase[k].ng += v.ng;
        if (v.acquitted) perCase[k].acq++;
      },
    });
    const n = run.record.length;
    reached[n]++;
    if (run.phase === 'won') won++;
    else deaths[n]++;
    scoreSum += run.score;
    repAtEnd += run.rep;
    objections += run.stats.objections;
  }
  const ms = Date.now() - t0;
  console.log(`\nskill ${skill}: careers finished ${pct(won, runs)}  mean score ${(scoreSum / runs).toFixed(1)}  mean rep left ${(repAtEnd / runs).toFixed(1)}  (${(ms / runs).toFixed(0)} ms/run)`);
  console.log('  disbarred after case: ' + deaths.slice(1, 9).map((d, i) => `${i + 1}:${d}`).join(' '));
  console.log('  case  acquitted  mean NG');
  perCase.forEach((c, i) => {
    if (c.n) console.log(`  ${String(i + 1).padStart(4)}  ${pct(c.acq, c.n).padStart(9)}  ${(c.ng / c.n).toFixed(1).padStart(7)}   (n=${c.n})`);
  });
}
