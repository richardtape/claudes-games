// Scripted play-through run by `npm run check` (scripts/check.mjs) at desktop and phone size.
// Drives the real UI with clicks and keys; window.__game only sets up state.
export default async function smoke(page, { log, shot, audit, phone }) {
  const fail = (m) => {
    throw new Error(m);
  };
  const g = (fn, arg) => page.evaluate(fn, arg);
  const idle = () => page.waitForFunction(() => !window.__game.ui.busy, null, { timeout: 15000 });
  const phase = () => g(() => window.__game.run?.phase);
  // Locators re-find the element, so a re-render between finding and clicking (a bot's move) is fine.
  const tap = async (sel) => {
    const el = page.locator(sel).first();
    if (phone) await el.tap({ timeout: 8000 });
    else await el.click({ timeout: 8000 });
  };
  const settle = () => page.waitForTimeout(450);

  // Phone: the jury, the hand and the end-of-day button must all fit on one screen.
  async function phoneFits(label, endSel = '[data-action=endday]') {
    if (!phone) return;
    const r = await g((endSel) => {
      const h = innerHeight;
      const q = (s) => document.querySelector(s)?.getBoundingClientRect();
      const jury = q('.jury');
      const hand = q('.hand');
      const end = q(endSel);
      const arg = q('.args') || q('.rival');
      return { h, jury: jury?.bottom ?? null, hand: hand?.bottom ?? null, end: end?.bottom ?? null, arg: arg?.bottom ?? null };
    }, endSel);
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

  await versusSmoke(page, { log, shot, audit, phone, g, tap, settle, fail, phoneFits });

  // Leave no test data behind.
  await g(() => {
    for (const k of Object.keys(localStorage)) if (k.startsWith('cg:the-verdict:')) localStorage.removeItem(k);
  });
}

// ── versus against the computer, and pass and play ──────────────────────────
async function versusSmoke(page, { log, shot, audit, phone, g, tap, settle, fail, phoneFits }) {
  const vphase = () => g(() => window.__game.vs.view()?.phase);
  const until = (fn, arg, ms = 10000) => page.waitForFunction(fn, arg, { timeout: ms });
  await g(() => {
    localStorage.removeItem('cg:the-verdict:vs-bot');
    localStorage.removeItem('cg:the-verdict:vs-pass');
    window.__game.skipAnimations(true);
  });
  await tap('[data-action=title]');
  await page.waitForSelector('.title-screen');
  await tap('[data-action=versus]');
  await page.waitForSelector('.vs-menu');
  await settle();
  await shot('vs-menu');
  await audit('vs-menu');
  await tap('[data-action=vs-bot]');
  await page.waitForSelector('.select');
  await settle();
  await shot('vs-select');
  await audit('vs-select');
  // Strike twice; the computer strikes in between.
  for (let k = 0; k < 2; k++) {
    await until(() => window.__game.vs.view().select.turn === 0 || window.__game.vs.view().phase !== 'select');
    if ((await vphase()) !== 'select') break;
    const i = await g(() => {
      const s = window.__game.vs.view().select;
      return s.candidates.findIndex((_, i) => !s.struck.some((x) => x.i === i));
    });
    await tap(`.cand[data-i="${i}"]`);
    await tap('[data-action=vs-strike]');
  }
  await until(() => window.__game.vs.view().phase === 'trial');
  await page.waitForSelector('.trial.vs');
  await settle();
  await shot('vs-trial');
  await audit('vs-trial');
  await phoneFits('vs-trial', '[data-action=vs-lock]');
  // Place a Point of Fact (any juror-targeted card) and lock in.
  const ti = await g(() => {
    const h = window.__game.vs.view().trial.p[0].hand;
    return h.findIndex((c) => c.id === 'fact' || c.id === 'witness' || c.id === 'plea');
  });
  if (ti >= 0) {
    await tap(`.trial.vs .card[data-i="${ti}"]`);
    await tap('.vj[data-j="2"]');
    const planned = await g(() => window.__game.vs.view().trial.p[0].plan.length);
    if (planned !== 1) fail('placing a card did not add it to the plan');
  }
  await tap('[data-action=vs-lock]');
  await until(() => window.__game.vs.VU.revealing);
  await page.waitForSelector('.reveal');
  await settle();
  await shot('vs-reveal');
  await audit('vs-reveal');
  await tap('[data-action=vs-next]');
  // Finish the case: tilt the jury to the defence and lock through the days (the computer locks too).
  await g(() => {
    for (const j of window.__game.vs.VU.table.m.trial.jurors) j.L = j.t;
  });
  for (let d = 0; d < 8 && (await vphase()) === 'trial'; d++) {
    await until(() => !window.__game.vs.VU.revealing && window.__game.vs.view().phase !== 'trial' || !window.__game.vs.view().trial.p[0].locked);
    if ((await vphase()) !== 'trial') break;
    await g(() => {
      for (const j of window.__game.vs.VU.table.m.trial.jurors) j.L = j.t;
    });
    await tap('[data-action=vs-lock]');
    await until(() => window.__game.vs.VU.revealing);
    await tap('[data-action=vs-next]');
  }
  await until(() => window.__game.vs.view().phase === 'verdict' && !window.__game.vs.VU.busy && window.__game.vs.VU.shown === 12);
  await settle();
  await shot('vs-verdict');
  await audit('vs-verdict');
  const won = await g(() => window.__game.vs.view().verdict.winner);
  if (won !== 0) fail(`the defence should have won the tilted case (winner ${won})`);
  await tap('[data-action=vs-continue]');
  await until(() => window.__game.vs.view().phase === 'market');
  await settle();
  await shot('vs-market');
  await audit('vs-market');
  // The computer won nothing, so it picks first; take our three picks, then keep the deck.
  for (let k = 0; k < 6 && (await g(() => window.__game.vs.view().market?.turn)) !== null; k++) {
    await until(() => [0, null].includes(window.__game.vs.view().market?.turn));
    if ((await g(() => window.__game.vs.view().market?.turn)) === 0) await tap('[data-action=vs-pick]:not([disabled])');
  }
  await until(() => window.__game.vs.view().market?.turn === null || window.__game.vs.view().phase !== 'market');
  if ((await vphase()) === 'market') await tap('[data-action=vs-dkeep]');
  await until(() => window.__game.vs.view().phase === 'select');
  const first = await g(() => {
    const s = window.__game.vs.view().select;
    return s.struck.length ? s.struck[0].by : s.turn;
  });
  if (first !== 1) fail('in case 2 the computer should defend and strike first');
  log('versus vs the computer: selection, secret plans, reveal, verdict, market, sides swap');

  // Pass and play: a curtain between the players' secret turns.
  await g(() => window.__game.vs.leave());
  await page.goto(page.url().split('#')[0]);
  await page.waitForSelector('.title-screen');
  await g(() => window.__game.skipAnimations(true));
  await tap('[data-action=versus]');
  await tap('[data-action=vs-pass]');
  await page.waitForSelector('.curtain');
  await settle();
  await shot('vs-curtain');
  await audit('vs-curtain');
  await tap('[data-action=vs-iam]');
  await page.waitForSelector('.select');
  await tap('.cand[data-i="0"]');
  await tap('[data-action=vs-strike]');
  await page.waitForSelector('.curtain');
  const seat = await g(() => window.__game.vs.VU.seat);
  if (seat !== 1) fail('after Player 1 struck, the curtain should call Player 2');
  await tap('[data-action=vs-iam]');
  await page.waitForSelector('.select');
  log('pass and play: curtains hand the device over between secret turns');
  await g(() => window.__game.vs.leave());
  await g(() => {
    localStorage.removeItem('cg:the-verdict:vs-bot');
    localStorage.removeItem('cg:the-verdict:vs-pass');
  });
}

// ── two browsers online (npm run check: two tabs over BroadcastChannel; verify-live: real relays) ──
export async function duo([host, guest], { url, log, shot, audit, live = false, code = null }) {
  const T = live ? 45000 : 10000;
  const room = code || `DUO${Math.random().toString(36).slice(2, 6).toUpperCase()}`;
  const at = (token, hash) => (live ? `${url}${hash}` : `${url}?net=local&token=${token}${hash}`);
  const vp = (p) => p.evaluate(() => window.__game.vs.view()?.phase);
  const wait = (p, fn, arg) => p.waitForFunction(fn, arg, { timeout: T });
  await host.goto(at('host-token', `#vs-host=${room}`));
  await host.waitForFunction(() => document.documentElement.dataset.ready === '1');
  await host.evaluate(() => window.__game.skipAnimations(true));
  await host.waitForSelector('.vs-lobby');
  await host.waitForTimeout(800);
  await shot('host-lobby', host);
  await audit('host-lobby', host);
  await guest.goto(at('guest-token', `#vs-join=${room}`));
  await guest.waitForFunction(() => document.documentElement.dataset.ready === '1');
  await guest.evaluate(() => window.__game.skipAnimations(true));
  await wait(guest, () => window.__game.vs.view()?.phase === 'select');
  await wait(host, () => window.__game.vs.view()?.phase === 'select');
  if ((await guest.evaluate(() => window.__game.vs.view().you)) !== 1) throw new Error('the guest should sit in seat 1');
  await shot('guest-select', guest);
  await audit('guest-select', guest);
  // Strikes alternate: host (defence) first.
  for (let k = 0; k < 4; k++) {
    const p = k % 2 === 0 ? host : guest;
    const me = k % 2;
    await wait(p, (m) => window.__game.vs.view()?.select?.turn === m || window.__game.vs.view()?.phase === 'trial', me);
    const i = await p.evaluate(() => {
      const s = window.__game.vs.view().select;
      return s.candidates.findIndex((_, i) => !s.struck.some((x) => x.i === i));
    });
    await p.click(`.cand[data-i="${i}"]`);
    await p.click('[data-action=vs-strike]');
  }
  await wait(host, () => window.__game.vs.view()?.phase === 'trial');
  await wait(guest, () => window.__game.vs.view()?.phase === 'trial');
  log('both strike in turn; twelve sworn in');
  // The host plans a card; the guest sees only that a card is down.
  await placeOne(host, 0, 0);
  await wait(guest, () => window.__game.vs.view().trial.p[0].planCount === 1);
  const leak = await guest.evaluate(() => {
    const v = window.__game.vs.view();
    return v.trial.p[0].hand.length + v.trial.p[0].plan.length;
  });
  if (leak) throw new Error('the guest can see the host’s hand or plan');
  await shot('guest-trial', guest);
  await audit('guest-trial', guest);
  await placeOne(guest, 1, 5);
  await guest.click('[data-action=vs-lock]');
  await wait(host, () => window.__game.vs.view().trial.p[1].locked);
  await host.click('[data-action=vs-lock]');
  await wait(guest, () => window.__game.vs.VU.revealing);
  await wait(host, () => window.__game.vs.VU.revealing);
  const seen = await guest.evaluate(() => window.__game.vs.view().reveal.plans[0].length);
  if (seen !== 1) throw new Error('after the reveal the guest should see the host’s card');
  await shot('guest-reveal', guest);
  log('secret plans, then a reveal both see');
  // A guest who reloads gets its seat back.
  await guest.reload();
  await guest.waitForFunction(() => document.documentElement.dataset.ready === '1');
  await wait(guest, () => window.__game.vs.view()?.phase === 'trial' && window.__game.vs.view().you === 1);
  log('the guest reloaded and got its seat back');
  for (const p of [host, guest]) await p.evaluate(() => window.__game.vs.leave());
}

/** Place one card: a juror-targeted one on juror j if the hand has one, else any card (played twice-click). */
async function placeOne(p, seat, j) {
  const { i, targeted } = await p.evaluate((seat) => {
    const h = window.__game.vs.view().trial.p[seat].hand;
    const t = h.findIndex((c) => ['fact', 'witness', 'plea'].includes(c.id));
    return t >= 0 ? { i: t, targeted: true } : { i: h.findIndex((c) => c.id !== 'reason' || true), targeted: false };
  }, seat);
  await p.click(`.trial.vs .card[data-i="${i}"]`);
  if (targeted) await p.click(`.vj[data-j="${j}"]`);
  else await p.click(`.trial.vs .card[data-i="${i}"]`);
}
