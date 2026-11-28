// Scripted play-through run by `npm run check` (scripts/check.mjs) at desktop and phone size.
// Drives the real UI with clicks and keys; window.__game only sets up state.
export default async function smoke(page, { log, shot, audit, phone }) {
  const fail = (m) => {
    throw new Error(m);
  };
  const g = (fn, arg) => page.evaluate(fn, arg);
  const idle = () => page.waitForFunction(() => !window.__game.ui.busy, null, { timeout: 15000 });
  const phase = () => g(() => window.__game.run?.phase);
  const tap = async (sel) => {
    const el = await page.$(sel);
    if (!el) fail(`missing ${sel}`);
    if (phone) await el.tap();
    else await el.click();
  };
  const settle = () => page.waitForTimeout(450);

  // Phone: the jury, the hand and the end-of-day button must all fit on one screen.
  async function phoneFits(label) {
    if (!phone) return;
    const r = await g(() => {
      const h = innerHeight;
      const q = (s) => document.querySelector(s)?.getBoundingClientRect();
      const jury = q('.jury');
      const hand = q('.hand');
      const end = q('[data-action=endday]');
      const arg = q('.args');
      return { h, jury: jury?.bottom ?? null, hand: hand?.bottom ?? null, end: end?.bottom ?? null, arg: arg?.bottom ?? null };
    });
    for (const k of ['jury', 'hand', 'end', 'arg']) {
      if (r[k] === null) fail(`${label}: no ${k} on the phone`);
      if (r[k] > r.h + 1) fail(`${label}: ${k} ends at ${Math.round(r[k])}px, below the ${r.h}px screen`);
    }
  }

  await page.waitForSelector('.title-screen');
  await settle();
  await shot('title');
  await audit('title');

  // Help modal from the title.
  await tap('.t-actions [data-action=help]');
  await page.waitForSelector('.modal.help');
  await shot('help');
  await audit('help');
  await page.keyboard.press('Escape');

  // A new career opens the docket.
  await g(() => window.__game.newRun('SMOKE-1'));
  await page.waitForSelector('.docket');
  await settle();
  await shot('docket');
  await audit('docket');
  await tap('[data-action=take][data-i="0"]');
  if ((await phase()) !== 'trial') fail('taking a case did not start the trial');
  await settle();
  await shot('trial');
  await audit('trial');
  await phoneFits('trial');

  // Play a card on a juror with the pointer: Point of Fact on seat 0.
  await g(() => window.__game.setHand(['fact', 'rebut', 'plea', 'reason', 'fact']));
  const before = await g(() => window.__game.run.trial.jurors[0].d);
  await tap('.card[data-i="0"]');
  if (!phone) await page.hover('.juror[data-j="0"]');
  await page.waitForTimeout(100);
  if (!phone) {
    const pv = await page.textContent('.juror[data-j="0"] .preview');
    if (!/^\+\d/.test(pv)) fail(`no doubt preview on hover (got "${pv}")`);
    await shot('targeting');
  }
  await tap('.juror[data-j="0"]');
  const after = await g(() => window.__game.run.trial.jurors[0].d);
  if (!(after > before)) fail(`Point of Fact added no doubt (${before} → ${after})`);

  // Keyboard: 1 picks the first card (now Rebut), 1 again plays it (no target).
  if (!phone) {
    await page.keyboard.press('1');
    await page.keyboard.press('1');
    const reb = await g(() => window.__game.run.trial.rebuttal);
    if (reb < 4) fail(`keyboard Rebut did not add Rebuttal (${reb})`);
    // Impassioned Plea by keys: 1 then A (back row) twice.
    await page.keyboard.press('1');
    await page.keyboard.press('a');
    await page.keyboard.press('a');
    const back = await g(() => window.__game.run.trial.jurors.slice(6).some((j) => j.d > 0));
    if (!back) fail('keyboard Plea on the back row did nothing');
  }
  log('cards play by pointer and keys');

  // End the day: the argument lands, day 2 deals a new hand.
  await tap('[data-action=endday]');
  await idle();
  const day = await g(() => window.__game.run.trial.day);
  if (day !== 2) fail(`expected day 2, got ${day}`);
  const hand = await g(() => window.__game.run.trial.hand.length);
  if (hand < 5) fail(`day 2 dealt ${hand} cards`);
  await settle();
  await shot('day2');

  // Objection! strikes out the argument.
  await g(() => window.__game.setHand(['objection', 'fact']));
  await tap('.card[data-i="0"]');
  await tap('.card[data-i="0"]');
  const left = await g(() => window.__game.run.trial.intents.length);
  if (left !== 0) fail('Objection! did not strike the argument');
  await page.waitForSelector('.objection-slam');
  await shot('objection');
  await page.waitForTimeout(1500);
  await audit('objection');

  // Inspect a juror (no card selected).
  await tap('.juror[data-j="3"]');
  const insp = await page.textContent('#detail');
  if (!/Likes/.test(insp)) fail('inspecting a juror showed nothing');

  // Through to the verdict with the animations skipped.
  await g(() => window.__game.skipAnimations(true));
  await g(() => window.__game.forceVerdict(9));
  await page.waitForFunction(() => window.__game.run.phase === 'verdict' && window.__game.ui.verdict?.shown === 12 && !window.__game.ui.busy, null, { timeout: 15000 });
  await settle();
  await shot('verdict');
  await audit('verdict');
  const ng = await g(() => window.__game.run.verdict.ng);
  if (ng !== 9) fail(`expected 9 Not guilty votes, got ${ng}`);
  await tap('[data-action=close-case]');
  if ((await phase()) !== 'reward') fail('closing the case did not offer a reward');
  await settle();
  await shot('reward');
  await audit('reward');
  await tap('[data-action=reward][data-i="0"]');
  if ((await phase()) !== 'chambers') fail('taking a reward did not open chambers');

  // Chambers: buy, strike a card through the deck picker, leave.
  await g(() => window.__game.cash(300));
  await settle();
  await shot('chambers');
  await audit('chambers');
  const deck0 = await g(() => window.__game.run.deck.length);
  await tap('[data-action=buy][data-i="0"]');
  await tap('[data-action=strike]');
  await page.waitForSelector('.modal.deck');
  await shot('strike');
  await audit('strike');
  await tap('.modal [data-action=deck-strike]');
  const deck1 = await g(() => window.__game.run.deck.length);
  if (deck1 !== deck0) fail(`buy one, strike one should keep ${deck0} cards, have ${deck1}`);
  await tap('[data-action=leave]');
  if ((await phase()) !== 'docket') fail('leaving chambers did not show the docket');

  // The boss case: Judge Ironside makes Procedure dearer.
  await g(() => window.__game.jumpToCase(2));
  await page.waitForSelector('.boss-file');
  await settle();
  await shot('boss-docket');
  await tap('[data-action=take][data-i="0"]');
  await g(() => window.__game.setHand(['rebut', 'fact']));
  const cost = await page.textContent('.card[data-i="0"] .cost');
  if (cost.trim() !== '2') fail(`Rebut should cost 2 under Ironside, shows ${cost}`);
  await shot('boss-trial');
  await audit('boss-trial');
  await phoneFits('boss-trial');

  // Lose on purpose: a conviction with no reputation left ends the career.
  await g(() => {
    window.__game.run.rep = 1;
  });
  await g(() => window.__game.forceVerdict(0));
  await page.waitForFunction(() => window.__game.ui.verdict?.shown === 12 && !window.__game.ui.busy, null, { timeout: 15000 });
  await tap('[data-action=close-case]');
  await page.waitForSelector('.career-end');
  await settle();
  await shot('career-end');
  await audit('career-end');
  if ((await phase()) !== 'over') fail('a career with no reputation did not end');

  // Deck view modal from the end screen's top bar.
  if (!phone) {
    await tap('[data-action=deck]');
    await page.waitForSelector('.modal.deck');
    await shot('deck');
    await page.keyboard.press('Escape');
  }
  log('full loop: docket, trial, objection, verdict, reward, chambers, boss, disbarred');

  // Leave no test data behind.
  await g(() => {
    for (const k of Object.keys(localStorage)) if (k.startsWith('cg:the-verdict:')) localStorage.removeItem(k);
  });
}
