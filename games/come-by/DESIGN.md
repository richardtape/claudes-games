# Come By

An original abstract strategy game for two: sheepdog trials on a walled Dales field. Type:
`abstract-strategy`. Game #11.

## The hook
Nobody owns the sheep. You run a dog, and every sheep beside where it stops bolts directly away,
so one run can scatter three sheep three ways: one toward your fold, one toward your rival's, one
off a wall. Every turn is a small puzzle (which run sends the most sheep the right way?) inside a
race to six. The rule teaches itself: sheep run from dogs.

The one moment made great: **the scatter and the pen**. A whistle, the dog's run, a bark and a
puff of dust, the sheep bolting at once with their own bleats, one out over the wall, the hurdle
clacks, a bell rings and the sheep pops into your fold wearing your smit mark.

## Rules (all set from `tools/sim.mjs`; numbers below)
- A 7 × 9 field, three dogs each, eleven sheep. Seat 0 pens over the south wall, seat 1 the north.
- On your turn run one dog in a straight line (8 directions, any distance, no jumping).
- Every sheep in the 8 squares round where it stops bolts directly away, two squares, stopping
  short of anything in its way.
- A sheep that runs out over a home wall is penned for that wall's shepherd, whoever scared it.
- A sheep bolting cornerwise into a side wall glances off and carries on; squarely, it stops.
- A sheep that has just run is winded: it ignores the very next dog.
- First to six wins. After 40 turns each it is dusk and the fuller fold wins (level: shared).

## Ways to play
- **The ladder:** six computer shepherds, each on a home field (boulders, different flocks), each
  looking further ahead. Beat one to take their rosette and unlock the next. First visit goes
  straight into a coached game against Young Tom.
- **Two players, one screen:** red at the bottom, blue at the top; fields rotate on a rematch.
- **Online with a friend:** `shared/duo.js` over Trystero. Host is seat 0; the guest sees the
  field from the north end, so everyone's own fold is at the bottom of their screen. Invite link
  `#join=CODE`, a QR code, a typed code. Rematch swaps who leads off and moves to the next field.
- **Today's gather:** a daily solo puzzle on the same rules. Three runs, no rival; pen as many as
  can be penned. The field is made from the date; a solver sets the target and rejects days that
  greed solves (`js/gather.js`).
- After a solo game, "the one that got away": the turn where you gave up most (`review` in
  `js/bot.js`), with a small diagram.

## Controls
Pointer: click or tap a dog, then a spot. A mouse sees the result on hover and a click sends the
dog; a finger sees it on the first tap and sends on the second (or "Send Moss"). Ringed spots are
beside a sheep; solid red or blue spots pen one. Keys: 1–3 pick a dog, arrows and Q E Z C step a
cursor along its lines, Enter sends, Esc lets go.

## Look and sound
The materials of a Dales fellside: close-cropped grass in two greens (so squares can be counted),
a dry-stone wall with lichen, straw-floored folds, a slate scoreboard, and the two smit marks
shepherds really use, raddle red and blue, as the only team colours (collar, base, fold rail, the
dab on a penned sheep). Swaledale sheep (black face, pale muzzle, a curl of horn); a black and
white kennel against a red and white one, so seats differ by coat as well as colour. One family,
Fraunces, soft and wonky for the wordmark and headings. The day runs from afternoon through a
golden hour to dusk as the turns pass.

Sound is all synthesised: a rising whistle for seat 0's command and a falling one for seat 1's,
paws, a bark, bleats (a buzzy note that wobbles, a pitch per sheep), the hurdle and a bell, and a
slow air in D on whistle and squeezebox (`js/audio.js`).

## Tuning notes (tools/sim.mjs, depth-3 bots unless said)
- First rules (7 sheep, first to 4, no winded rule, no glance): 74% of evenly matched games ran
  to the cap. Deeper search still won 80–90%, so skill mattered but defence won.
- The stall had two causes. Few sheep against six dogs (the endgame): 11 sheep with a target of 4
  cut dusk to 10–20%. And sheep stuck against the side walls, where no dog can get behind them:
  the glance rule took dusk to 0% and games to about 18 plies. Without the winded rule dusk came
  back to 19%. Narrow gates stalled again (3 of 7 columns: 47% dusk).
- Final: 11 sheep, first to 6: 28 plies, first mover 49.8% ±3.5 (800 games), 1.5 lead changes,
  a third of games decided by one sheep, no dusk.
- Skill ladder: depth 1 beats random 100%; each extra ply wins 65–75% against the one below.
- Fields (400 games each): first mover 50–59%, 27–36 plies, dusk 0–7%. The first Showfield (four
  boulders) ran to dusk 43% of the time and was replaced (two boulders: 0%).
- The ladder (`tools/ladder.mjs`, stand-ins lead off): a newcomer (1 ply, loose) beats Tom 77%
  and Mrs Alderson 27%; a thinker (2 plies) 100 / 80 / 33 / 17 / 10 / 3%; a sharp player
  (3 plies) 100 / 97 / 93 / 43 / 40 / 3% (Hester was then at depth 6; she is now 5).
- Today's gather: 30 days gave 24 with a best of three and 6 with four; 16 ms to make a day.

## Ideas for later
- A second gather a day with four runs; a gather archive.
- A sturdier relay for online play (planned for the arcade as a whole).
- Fields with a beck (sheep won't cross, dogs will).
