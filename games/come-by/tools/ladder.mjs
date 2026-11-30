// How hard is each shepherd? Stand-ins for people play seat 0 (leading off, as on the ladder)
// against every rival on that rival's field.
//   node games/come-by/tools/ladder.mjs [--games 40] [--ms 150]
// Stand-ins: a newcomer (looks 1 ahead, loose), a thinker (2 ahead), a sharp player (3 ahead,
// tight). --ms caps the deep rivals' thinking time per move so the run stays short; their real
// budgets are in js/fields.js.
import { toPos, make, outcome } from '../js/engine.js';
import { thinkPos, botRng } from '../js/bot.js';
import { RIVALS, gameOn } from '../js/fields.js';

const args = process.argv.slice(2);
const opt = (k, d) => (args.indexOf(`--${k}`) >= 0 ? args[args.indexOf(`--${k}`) + 1] : d);
const N = +opt('games', 40);
const MS = +opt('ms', 150);
const PEOPLE = [
  { name: 'newcomer', depth: 1, noise: 35 },
  { name: 'thinker', depth: 2, noise: 16 },
  { name: 'sharp', depth: 3, noise: 8 },
];
console.log(`${N} games each, seat 0 = the stand-in; win% for the stand-in (mean plies)`);
console.log(''.padEnd(18) + PEOPLE.map((p) => p.name.padEnd(18)).join(''));
for (const r of RIVALS) {
  let line = r.name.padEnd(18);
  for (const p of PEOPLE) {
    let wins = 0;
    let plies = 0;
    for (let g = 0; g < N; g++) {
      const pos = toPos(gameOn(r.field, { first: 0 }));
      const rands = [botRng(g * 7 + 3), botRng(g * 13 + 9)];
      let o;
      while ((o = outcome(pos)) < 0) {
        const mv = pos.turn === 0 ? thinkPos(pos, { depth: p.depth, noise: p.noise, rand: rands[0] }).move : thinkPos(pos, { depth: r.depth, noise: r.noise, ms: r.ms ? Math.min(r.ms, MS) : 0, rand: rands[1] }).move;
        make(pos, mv);
      }
      if (o === 0) wins++;
      plies += pos.ply;
    }
    line += `${((100 * wins) / N).toFixed(0)}% (${(plies / N).toFixed(0)})`.padEnd(18);
  }
  console.log(line);
}
