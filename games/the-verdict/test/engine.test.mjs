import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as E from '../js/engine.js';
import * as D from '../js/data.js';
import { playRun, bestMove } from '../js/bot.js';

function trialRun(seed = 't') {
  const run = E.newRun(seed);
  E.chooseCase(run, 0);
  return run;
}
/** Put specific cards in hand (fresh instances) and give Time. */
function setHand(run, ids, time = 3) {
  const tr = run.trial;
  tr.hand = ids.map((id) => ({ uid: ++run.uid, id: id.replace('+', ''), up: id.endsWith('+') }));
  tr.time = time;
}
function plainJury(run, t = 5) {
  for (const j of run.trial.jurors) Object.assign(j, { t, d: 0, likes: 'testimony', dislikes: null, trait: null, resolve: 0 });
}

test('a new run is deterministic for a seed and starts on the docket', () => {
  const a = E.newRun('same');
  const b = E.newRun('same');
  assert.deepEqual(a, b);
  assert.equal(a.phase, 'docket');
  assert.equal(a.docket.length, 2);
  assert.equal(a.deck.length, 10);
  assert.equal(a.docket[0].jurors.length, 12);
});

test('choosing a case deals a hand of five with three Time and announces an argument', () => {
  const run = trialRun();
  const tr = run.trial;
  assert.equal(run.phase, 'trial');
  assert.equal(tr.day, 1);
  assert.equal(tr.hand.length, 5);
  assert.equal(tr.time, 3);
  assert.equal(tr.intents.length, 1);
  assert.equal(tr.hand.length + tr.draw.length, 10);
});

test('doubt is doubled by a liked suit, halved by a disliked one and capped at the threshold', () => {
  const run = trialRun();
  plainJury(run, 10);
  const js = run.trial.jurors;
  js[0].likes = 'evidence';
  js[1].dislikes = 'evidence';
  setHand(run, ['fact', 'fact', 'fact']);
  E.play(run, 0, 0);
  assert.equal(js[0].d, 6);
  E.play(run, 0, 1);
  assert.equal(js[1].d, 1);
  js[2].t = 2;
  E.play(run, 0, 2);
  assert.equal(js[2].d, 2, 'capped at the threshold');
  assert.ok(E.swayed(js[2]));
});

test('areas: adjacent stays in its row, column pairs front and back, row covers six', () => {
  const run = trialRun();
  plainJury(run, 20);
  const js = run.trial.jurors;
  setHand(run, ['eyewitness', 'alibi', 'plea'], 5);
  E.play(run, 0, 5); // seat 5 is the end of the front row: neighbours 4 only
  assert.deepEqual(js.map((j) => j.d), [0, 0, 0, 0, 4, 4, 0, 0, 0, 0, 0, 0]);
  E.play(run, 0, 7); // column: 7 and 1
  assert.equal(js[7].d, 4);
  assert.equal(js[1].d, 4);
  E.play(run, 0, 9); // back row (testimony-likers: rhetoric not liked)
  assert.deepEqual(js.slice(6).map((j) => j.d), [2, 6, 2, 2, 2, 2]);
});

test('Rebuttal is shared out across the day’s arguments in order and Resolve absorbs guilt', () => {
  const run = trialRun();
  plainJury(run, 10);
  const tr = run.trial;
  for (const j of tr.jurors) j.d = 6;
  tr.intents = [
    { name: 'a', area: 'front', s: 3 },
    { name: 'b', area: 'back', s: 3 },
  ];
  tr.rebuttal = 4;
  tr.jurors[6].resolve = 1;
  const plan = E.argumentPlan(run);
  assert.equal(plan[0].landed, 0);
  assert.equal(plan[1].landed, 2);
  E.endDay(run);
  assert.equal(tr.jurors[0].d, 6, 'front fully rebutted');
  assert.equal(tr.jurors[6].d, 5, 'resolve took 1 of 2');
  assert.equal(tr.jurors[7].d, 4);
});

test('nervous jurors take one extra guilt, only when guilt lands', () => {
  const jr = { trait: 'nervous' };
  assert.equal(E.guiltFor(jr, 2), 3);
  assert.equal(E.guiltFor(jr, 0), 0);
});

test('the bully targets the most doubtful juror as it stands when the argument lands', () => {
  const run = trialRun();
  plainJury(run, 10);
  const tr = run.trial;
  tr.intents = [{ name: 'x', area: 'top', s: 5 }];
  tr.jurors[3].d = 4;
  setHand(run, ['physical'], 3);
  E.play(run, 0, 8);
  assert.deepEqual(E.argumentPlan(run)[0].targets, [8]);
  E.endDay(run);
  assert.equal(tr.jurors[8].d, 3);
  assert.equal(tr.jurors[3].d, 4);
});

test('Objection! strikes out the announced argument and cannot be played without one', () => {
  const run = trialRun();
  const tr = run.trial;
  setHand(run, ['objection'], 3);
  const r = E.play(run, 0);
  assert.ok(r.ok);
  assert.equal(tr.intents.length, 0);
  assert.ok(r.events.some((e) => e.type === 'objection'));
  setHand(run, ['objection'], 3);
  assert.equal(E.canPlay(run, 0).ok, false);
});

test('Judge Ironside makes Procedure cost one more; the gavel paperweight makes Objection cheaper', () => {
  const run = trialRun();
  run.trial.case.boss = 'ironside';
  assert.equal(E.cardCost(run, { id: 'rebut' }), 2);
  assert.equal(E.cardCost(run, { id: 'fact' }), 1);
  assert.equal(E.cardCost(run, { id: 'sidebar' }), 0, 'a free Procedure card stays free (it gives the Time back)');
  assert.equal(E.cardCost(run, { id: 'midnight' }), 0);
  run.items.push('gavel');
  assert.equal(E.cardCost(run, { id: 'objection' }), 2);
});

test('perSuit counts cards of that suit already played today', () => {
  const run = trialRun();
  plainJury(run, 30);
  setHand(run, ['fact', 'photo', 'timeline'], 3);
  E.play(run, 0, 0);
  E.play(run, 0, 0);
  E.play(run, 0, 1);
  assert.equal(run.trial.jurors[1].d, 2 + 2 * 2);
});

test('Pause for Effect makes the next Rhetoric hit twice', () => {
  const run = trialRun();
  plainJury(run, 30);
  setHand(run, ['pause', 'plea'], 3);
  E.play(run, 0);
  E.play(run, 0, 0);
  assert.equal(run.trial.jurors[0].d, 4);
});

test('powers last the trial: Second Chair, Cool Head and Rapport', () => {
  const run = trialRun();
  plainJury(run, 9);
  const tr = run.trial;
  tr.intents = [];
  tr.jurors[4].d = 7;
  setHand(run, ['secondchair', 'coolhead'], 3);
  E.play(run, 0);
  E.play(run, 0);
  E.endDay(run);
  assert.equal(tr.jurors[4].d, 9, 'second chair topped up the nearest');
  assert.equal(tr.rebuttal, 3);
  setHand(run, ['opening', 'fact'], 3);
  E.play(run, 0);
  E.play(run, 0, 0);
  assert.equal(tr.jurors[0].d, 4, 'rapport adds 1');
  tr.jurors[1].likes = 'evidence';
  setHand(run, ['fact'], 3);
  E.play(run, 0, 1);
  assert.equal(tr.jurors[1].d, 8, 'rapport is added before the like doubles');
});

test('talkative swayed jurors give each neighbour one doubt at day end', () => {
  const run = trialRun();
  plainJury(run, 5);
  const tr = run.trial;
  tr.intents = [];
  Object.assign(tr.jurors[2], { trait: 'talkative', d: 5 });
  E.endDay(run);
  assert.equal(tr.jurors[1].d, 1);
  assert.equal(tr.jurors[3].d, 1);
  assert.equal(tr.jurors[8].d, 0);
});

test('the closing day has no argument and ends in a verdict with a close reveal order', () => {
  const run = trialRun('v');
  const tr = run.trial;
  while (tr.day < E.T.days) E.endDay(run);
  assert.equal(tr.intents.length, 0);
  plainJury(run, 5);
  for (let j = 0; j < 8; j++) tr.jurors[j].d = 5;
  E.endDay(run);
  assert.equal(run.phase, 'verdict');
  const v = run.verdict;
  assert.equal(v.ng, 8);
  assert.ok(v.acquitted);
  assert.equal(v.repLoss, 4);
  assert.equal(v.order.length, 12);
  assert.deepEqual([...v.order].sort((a, b) => a - b), [...Array(12).keys()]);
  // alternating while both remain: the first 8 alternate NG/G
  const kinds = v.order.map((j) => v.votes[j]);
  for (let k = 1; k < 8; k++) assert.notEqual(kinds[k], kinds[k - 1]);
});

test('a conviction costs the guilty votes plus the penalty, and reputation can disbar', () => {
  const run = trialRun('c');
  const tr = run.trial;
  while (tr.day < E.T.days) E.endDay(run);
  plainJury(run, 5);
  run.rep = 5;
  E.endDay(run);
  assert.equal(run.verdict.acquitted, false);
  assert.equal(run.verdict.repLoss, 12 + D.TUNING.convictionPenalty);
  E.closeCase(run);
  assert.equal(run.phase, 'over');
});

test('reward, chambers and docket flow; fees pay for services', () => {
  const run = trialRun('flow');
  const tr = run.trial;
  while (tr.day < E.T.days) E.endDay(run);
  for (const j of tr.jurors) j.d = j.t;
  E.endDay(run);
  E.closeCase(run);
  assert.equal(run.phase, 'reward');
  assert.equal(run.reward.cards.length, 3);
  assert.equal(new Set(run.reward.cards).size, 3);
  E.takeReward(run, 0);
  assert.equal(run.deck.length, 11);
  assert.equal(run.phase, 'chambers');
  run.fees = 500;
  assert.ok(E.removeCard(run, 0).ok);
  assert.equal(E.removeCard(run, 0).ok, false, 'one strike per visit');
  assert.ok(E.upgradeCard(run, 0).ok);
  assert.ok(run.deck[0].up);
  assert.ok(E.pressConference(run).ok);
  assert.ok(E.buyCard(run, 0).ok);
  assert.equal(E.buyCard(run, 0).ok, false);
  E.leaveChambers(run);
  assert.equal(run.phase, 'docket');
  assert.equal(run.docket[0].idx, 1);
});

test('the third case of each court is the boss, alone on the docket', () => {
  const run = E.newRun('boss');
  run.record = [{}, {}];
  run.phase = 'chambers';
  run.shop = {};
  E.leaveChambers(run);
  assert.equal(run.docket.length, 1);
  assert.equal(run.docket[0].boss, 'ironside');
  run.record = [{}, {}, {}, {}, {}, {}, {}, {}];
  run.phase = 'chambers';
  E.leaveChambers(run);
  assert.equal(run.docket[0].boss, 'appeal');
  assert.equal(run.docket[0].need, 10);
});

test('Crane makes two arguments a day', () => {
  const run = E.newRun('crane');
  run.record = [{}, {}, {}, {}, {}];
  run.phase = 'chambers';
  run.shop = {};
  E.leaveChambers(run);
  E.chooseCase(run, 0);
  assert.equal(run.trial.intents.length, 2);
});

test('random play never breaks the rules: cards are conserved and doubt stays in range', () => {
  for (let s = 0; s < 40; s++) {
    const run = E.newRun('rand' + s);
    let a = s + 1;
    const rand = () => ((a = (a * 16807) % 2147483647) / 2147483647);
    for (let guard = 0; guard < 2000 && !['over', 'won'].includes(run.phase); guard++) {
      if (run.phase === 'docket') E.chooseCase(run, Math.floor(rand() * run.docket.length));
      else if (run.phase === 'trial') {
        const tr = run.trial;
        const i = Math.floor(rand() * (tr.hand.length + 1));
        if (i === tr.hand.length || rand() < 0.15) E.endDay(run);
        else E.play(run, i, Math.floor(rand() * 12));
        const temp = [...tr.hand, ...tr.draw, ...tr.discard, ...tr.exhausted];
        const real = temp.filter((c) => !c.temp);
        assert.equal(real.length, run.deck.length, 'every deck card is somewhere');
        assert.equal(new Set(temp.map((c) => c.uid)).size, temp.length, 'no card twice');
        for (const j of tr.jurors) assert.ok(j.d >= 0 && j.d <= j.t && j.resolve >= 0);
        assert.ok(tr.time >= 0);
      } else if (run.phase === 'verdict') E.closeCase(run);
      else if (run.phase === 'reward') E.takeReward(run, rand() < 0.5 ? 0 : null, run.reward.items.length ? 0 : null);
      else if (run.phase === 'chambers') {
        run.fees += 20;
        E.buyCard(run, 0);
        E.removeCard(run, Math.floor(rand() * run.deck.length));
        E.leaveChambers(run);
      }
    }
    assert.ok(['over', 'won'].includes(run.phase), `run ${s} finished (${run.phase})`);
  }
});

test('a save round-trips and resumes deterministically', () => {
  const run = trialRun('save');
  const copy = E.restore(E.serialize(run));
  E.play(run, 0, 0);
  E.play(copy, 0, 0);
  E.endDay(run);
  E.endDay(copy);
  assert.deepEqual(run, copy);
  assert.equal(E.restore('{"v":0}'), null);
  assert.equal(E.restore('garbage'), null);
});

test('the bot plays whole careers to the end', () => {
  for (const s of [1, 2, 3]) {
    const run = playRun(s);
    assert.ok(['over', 'won'].includes(run.phase));
    assert.ok(run.record.length >= 1);
  }
});

test('the bot ends the day rather than playing a card that helps nothing', () => {
  const run = trialRun();
  plainJury(run, 5);
  for (const j of run.trial.jurors) j.d = 5;
  run.trial.intents = [];
  setHand(run, ['fact'], 3);
  assert.equal(bestMove(run, { skill: 1 }), null);
});

test('every card in the data has a known suit, a cost and some effect', () => {
  for (const [id, c] of Object.entries(D.CARDS)) {
    assert.ok(D.SUITS.includes(c.suit), id);
    assert.ok(Number.isInteger(c.cost), id);
    const effect = c.doubt || c.rebut || c.draw || c.time || c.object || c.power || c.resolve || c.twice || c.junk || c.finalDay;
    assert.ok(effect, `${id} does something`);
  }
});
