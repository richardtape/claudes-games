// Scripted play-through, run by `npm run check` in headless Chrome at desktop and phone size.
// It plays the first coached game against Tom with real clicks, taps and keys, wins a staged
// position with a real penning move, takes the next shepherd on, gives up, walks the ladder and
// the help, and plays two on one screen. `duo` puts a host and a guest in one room.
const T = 8000;

async function boot(page) {
  await page.waitForFunction(() => document.documentElement.dataset.ready === '1', null, { timeout: T });
  await page.evaluate(() => window.__game.skipAnimations(true));
}
const idle = (page) => page.evaluate(() => window.__game.idle());
const view = (page) => page.evaluate(() => window.__game.view);
const myTurn = (page, ply) => page.waitForFunction((p) => window.__game.view?.s.ply >= p && window.__game.canAct(), ply, { timeout: T });

/** Pick a dog and send it to a cell the way this device would: hover and click, or tap twice. */
async function send(page, ctx, dog, cell) {
  await page.click(`.dog[data-dog="${dog}"]`);
  await page.waitForSelector(`.mark[data-cell="${cell}"]`, { timeout: T });
  if (ctx.phone) {
    await page.tap(`.mark[data-cell="${cell}"]`);
    await page.waitForSelector('#go:not([hidden])', { timeout: T });
    await page.tap('#go');
  } else {
    await page.hover(`.mark[data-cell="${cell}"]`);
    await page.click(`.mark[data-cell="${cell}"]`);
  }
}

export default async function smoke(page, ctx) {
  const { log, shot, audit, phone } = ctx;
  // The gather is made from the date: pin it so this smoke plays the same field every day.
  await page.clock.setFixedTime(new Date('2026-11-30T12:00:00'));
  await page.reload();
  await boot(page);
  await page.waitForSelector('#demo .piece');
  await shot('title');
  await audit('title');

  // First visit: "Play the computer" goes straight into the coached game against Tom.
  await page.click('[data-action=solo]');
  await page.waitForSelector('#pitch .piece.dog.mine');
  let st = await page.evaluate(() => window.__game.state);
  if (st.screen !== 'play' || st.rival !== 'tom') throw new Error(`expected the first game against Tom, got ${JSON.stringify(st)}`);
  if (!(await page.textContent('#coach')).includes('Tap one of your dogs')) throw new Error('the first tip did not show');
  await shot('first-turn');
  await audit('first-turn');

  // Pick a dog: its spots appear; a ringed one is beside a sheep.
  await page.click('.dog[data-dog="0"]');
  await page.waitForSelector('.mark.scare');
  const scare = Number(await page.getAttribute('.mark.scare', 'data-cell'));
  if (phone) {
    await page.tap(`.mark[data-cell="${scare}"]`);
    await page.waitForSelector('#go:not([hidden])');
    if (!(await page.textContent('#status')).includes('bolt')) throw new Error('the tapped spot was not described');
  } else {
    await page.hover(`.mark[data-cell="${scare}"]`);
    await page.waitForSelector('.arrows .flee');
  }
  await shot('choosing');
  await audit('choosing');
  if (phone) await page.tap('#go');
  else await page.click(`.mark[data-cell="${scare}"]`);
  await myTurn(page, 2);
  let v = await view(page);
  if (v.s.log.length !== 2) throw new Error('Tom did not answer the first move');
  log('a dog sent by hand; Tom answered');

  // A move by keyboard (desktop): 2 picks Fly, an arrow steps the cursor, Enter sends.
  if (!phone) {
    await page.keyboard.press('2');
    await page.waitForSelector('.dog.picked[data-dog="1"]');
    await page.keyboard.press('ArrowUp');
    await page.waitForSelector('.mark.aim');
    await page.keyboard.press('Enter');
    await myTurn(page, 4);
    log('a dog sent from the keyboard');
  }

  // A staged ending: five in the fold, a sheep on the home row, a dog one step from behind it.
  await page.evaluate(() =>
    window.__game.stage({
      sheep: [7 * 8 + 3, 7 * 4 + 1, 7 * 4 + 5, 7 * 3 + 2, -1, -1, -1, -1, -1, -1, -1],
      pennedBy: [-1, -1, -1, -1, 0, 0, 0, 0, 0, 1, 1],
      dogs: [7 * 6 + 3, 7 * 8 + 0, 7 * 8 + 6, 7 * 0 + 1, 7 * 0 + 3, 7 * 0 + 5],
      score: [5, 2],
      turn: 0,
      ply: 20,
    }),
  );
  await shot('one-to-win');
  await send(page, ctx, 0, 7 * 7 + 3);
  await page.waitForSelector('.result', { timeout: T });
  st = await page.evaluate(() => window.__game.state);
  if (!st.result?.won || !st.result.newRosette) throw new Error(`expected a win and a rosette: ${JSON.stringify(st.result)}`);
  const stats = await page.evaluate(() => JSON.parse(localStorage.getItem('cg:come-by:stats')));
  if (stats.best !== 1 || !/1 of 6/.test(stats.bestLabel)) throw new Error(`best not recorded: ${JSON.stringify(stats)}`);
  if (await page.evaluate(() => localStorage.getItem('cg:come-by:solo'))) throw new Error('a finished game was left in the save');
  await page.waitForTimeout(700);
  await shot('won');
  await audit('won');
  log('the sixth sheep penned: rosette 1 of 6');

  // On to the next shepherd, then give up: the result offers another go and the ladder.
  await page.click('.result [data-action=challenge]');
  await page.waitForFunction(() => window.__game.state.rival === 'alderson' && window.__game.canAct(), null, { timeout: T });
  if ((await view(page)).field !== 'stones') throw new Error('Mrs Alderson plays on Twin Stones');
  await shot('second-shepherd');
  await audit('second-shepherd');
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('cg:come-by:solo')));
  if (saved?.rival !== 'alderson') throw new Error('the game in progress was not saved');
  await page.click('[data-action=resign]');
  await page.waitForSelector('.modal');
  await shot('give-up');
  await audit('give-up');
  await page.click('[data-action=resign-yes]');
  await page.waitForSelector('.result');
  if ((await page.evaluate(() => window.__game.state.result.won)) !== false) throw new Error('giving up should lose');
  await shot('lost');
  await audit('lost');
  await page.click('.result [data-action=ladder]');
  await page.waitForSelector('.ladder');
  const cards = await page.evaluate(() => [...document.querySelectorAll('.rival')].map((r) => r.className));
  if (!cards[0].includes('beaten') || cards[1].includes('locked') || !cards[2].includes('locked')) throw new Error(`ladder states wrong: ${cards.join(' | ')}`);
  await shot('ladder');
  await audit('ladder');

  // Help.
  await page.click('[data-action=help]');
  await page.waitForSelector('.modal.help');
  await shot('help');
  await audit('help');
  await page.click('.modal [data-action=close]');

  // Two on one screen: red moves, then blue's dogs are the live ones.
  await page.click('.ladder [data-action=home]');
  await page.waitForSelector('.title');
  await page.click('[data-action=local]');
  await page.waitForSelector('#pitch .dog.mine');
  let mv = await page.evaluate(() => window.__game.best(1));
  await send(page, ctx, mv.dog, mv.to);
  await myTurn(page, 1);
  if ((await page.evaluate(() => window.__game.mySeat())) !== 1) throw new Error('after red, blue should be to play');
  if (!(await page.evaluate(() => document.querySelector('.dog.seat1').classList.contains('mine')))) throw new Error("blue's dogs are not live");
  mv = await page.evaluate(() => window.__game.best(1));
  await page.click(`.dog[data-dog="${mv.dog}"]`);
  await page.waitForSelector('.mark');
  await shot('two-players');
  await audit('two-players');
  await page.keyboard.press('Escape');
  await page.click(phone ? '[data-action=resign]' : '[data-action=leave]');
  await page.waitForSelector('.modal');
  if (phone) {
    await page.click('[data-action=resign-yes]');
    await page.waitForSelector('.result');
    await shot('two-players-over');
    await audit('two-players-over');
    await page.click('.result [data-action=home]');
  } else await page.click('[data-action=leave-yes]');
  await page.waitForSelector('.title');
  await idle(page);
  log('ladder, help and two players on one screen OK');

  // Today's gather: one run, start again, then the solver's line with real clicks.
  await page.click('[data-action=gather]');
  await page.waitForSelector('#pitch.gather .dog.mine');
  let g = (await view(page)).gather;
  if (g.date !== '2026-11-30' || g.left !== 3 || g.best < 3) throw new Error(`gather not as expected: ${JSON.stringify(g)}`);
  if ((await page.locator('.fold.bottom .slot').count()) !== g.best) throw new Error('the fold should have a slot for each sheep the answer pens');
  let line = await page.evaluate(() => window.__game.gatherLine());
  await send(page, ctx, line[0].dog, line[0].to);
  await page.waitForFunction(() => window.__game.view.gather.left === 2 && window.__game.canAct(), null, { timeout: T });
  await shot('gather');
  await audit('gather');
  await page.click('.side [data-action=again]');
  await page.waitForFunction(() => window.__game.view.id === 2 && window.__game.view.gather.left === 3 && window.__game.canAct(), null, { timeout: T });
  line = await page.evaluate(() => window.__game.gatherLine());
  for (const [k, m] of line.entries()) {
    if (await page.evaluate(() => !!window.__game.view.s.over)) break;
    await send(page, ctx, m.dog, m.to);
    await page.waitForFunction((n) => window.__game.view.s.ply >= n && !window.__game.state.busy, k + 1, { timeout: T });
  }
  await page.waitForSelector('.result');
  st = await page.evaluate(() => window.__game.state);
  if (!st.result.won) throw new Error('the solver’s line should solve the gather');
  const G = await page.evaluate(() => window.__game.meta.gather);
  if (G.last !== '2026-11-30' || G.streak !== 1) throw new Error(`gather not recorded: ${JSON.stringify(G)}`);
  await page.waitForTimeout(500);
  await shot('gathered');
  await audit('gathered');
  await page.click('.result [data-action=home]');
  await page.waitForSelector('.title');
  if (!(await page.textContent('[data-action=gather]')).includes('solved')) throw new Error('the title should say today’s gather is solved');
  log('today’s gather: start again, then solved with the three runs');
}

// ── two browsers in one room ─────────────────────────────────────────────────
export async function duo([host, guest], { url, log, shot, audit, live = false, code = null }) {
  const W = live ? 45000 : 10000;
  const room = code || `DUO${Math.random().toString(36).slice(2, 6).toUpperCase()}`;
  const at = (token, hash) => (live ? `${url}${hash}` : `${url}?net=local&token=${token}${hash}`);
  const wait = (p, fn, arg) => p.waitForFunction(fn, arg, { timeout: W });
  await host.goto(at('host-token', `#host=${room}`));
  await boot(host);
  await host.waitForSelector('.lobby');
  await host.waitForTimeout(600);
  await shot('host-lobby', host);
  await audit('host-lobby', host);
  await guest.goto(at('guest-token', `#join=${room}`));
  await boot(guest);
  await wait(guest, () => window.__game.state.screen === 'play');
  await wait(host, () => window.__game.state.screen === 'play');
  if ((await guest.evaluate(() => window.__game.mySeat())) !== 1) throw new Error('the guest should sit in seat 1');
  // The guest looks from the north end: its own fold (seat 1) is drawn at the bottom.
  if (!(await guest.evaluate(() => !!document.querySelector('.fold.bottom.seat1')))) throw new Error("the guest's fold should be at the bottom of its screen");
  if (await guest.evaluate(() => window.__game.canAct())) throw new Error('the host leads off, not the guest');
  log('host and guest are on the field');

  // The host sends a dog; the guest sees it and answers.
  let mv = await host.evaluate(() => window.__game.best(1));
  await host.click(`.dog[data-dog="${mv.dog}"]`);
  await host.click(`.mark[data-cell="${mv.to}"]`);
  await wait(guest, () => window.__game.view.s.ply === 1 && window.__game.canAct());
  await shot('guest-turn', guest);
  await audit('guest-turn', guest);
  mv = await guest.evaluate(() => window.__game.best(1));
  await guest.click(`.dog[data-dog="${mv.dog}"]`);
  await guest.waitForSelector(`.mark[data-cell="${mv.to}"]`);
  await guest.click(`.mark[data-cell="${mv.to}"]`);
  await wait(host, () => window.__game.view.s.ply === 2 && window.__game.canAct());
  await wait(guest, () => window.__game.view.s.ply === 2);
  const [a, b] = [await host.evaluate(() => JSON.stringify(window.__game.view.s)), await guest.evaluate(() => JSON.stringify(window.__game.view.s))];
  if (a !== b) throw new Error('host and guest disagree about the field');
  log('a move each way; both see the same field');

  // The guest gives up; both ask for another game; it starts on the next field with the guest leading.
  await guest.click('[data-action=resign]');
  await guest.click('[data-action=resign-yes]');
  await host.waitForSelector('.result');
  await guest.waitForSelector('.result');
  if (!(await host.evaluate(() => window.__game.state.result.won))) throw new Error('the host should have won');
  if (await guest.evaluate(() => window.__game.state.result.won)) throw new Error('the guest should have lost');
  await shot('host-won', host);
  await host.click('.result [data-action=again]');
  await wait(guest, () => window.__game.view.again?.[0] === true);
  await shot('guest-asked', guest);
  await audit('guest-asked', guest);
  await guest.click('.result [data-action=again]');
  await wait(host, () => window.__game.view.id === 2 && window.__game.view.s.ply === 0);
  await wait(guest, () => window.__game.view.id === 2 && window.__game.canAct());
  if ((await host.evaluate(() => window.__game.view.field)) !== 'stones') throw new Error('the second game should move to Twin Stones');
  if (await host.evaluate(() => !!document.querySelector('.result'))) throw new Error('the result card stayed up over the new game');
  await shot('second-game', host);
  log('give up, rematch on the next field, the guest leads off');
}
