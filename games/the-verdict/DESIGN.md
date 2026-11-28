# The Verdict

A courtroom deckbuilder. You are counsel for the defence, working through a career of nine
trials in three courts. In each trial you play cards to raise **reasonable doubt** in a jury
of twelve while the prosecution, which always announces its next argument, wears that doubt
away. At the end of the trial the jury stands and votes. Seven "Not guilty" votes win the case.

## The hook

The jury is the battlefield. Twelve faces in a two-row box, each with a doubt meter, a
threshold, a suit they like (doubled) and maybe one they dislike (halved). You read the room,
pick your targets and protect the jurors you have swayed. Then the verdict is read one juror at a
time while tally marks build up on the sketch pad.

## Rules

- **A trial**: five days. Each day you get 3 Time and a hand of 5. The prosecution announces
  its argument at the start of days 1–4 and it lands when you end the day. Day 5 is the
  closing: the prosecution rests, you have the last word, then the verdict.
- **Jurors**: doubt `d` from 0 up to threshold `t` (capped). A juror at `t` is *swayed*.
  At the verdict, swayed jurors vote Not guilty. Seven or more acquits.
- **Cards**: Evidence, Testimony and Rhetoric add doubt; Procedure defends, draws and
  plans. Each card names its reach: one juror, a juror and neighbours, a row, a column,
  everyone.
  - Evidence: heavy single-juror doubt, exact and reliable.
  - Testimony: spreads to neighbours in the row and often steadies them (Resolve).
  - Rhetoric: wide and thin, grows with Rapport and with other Rhetoric played that day.
  - Procedure: Rebuttal (lowers today's argument), Objection (strikes it out), draw, Time.
- **Rebuttal** lowers the strength of today's argument for every juror it hits, then
  clears. **Resolve** on a juror absorbs guilt and stays until used up.
- **Arguments** have a strength and a reach: everyone, a row, the most doubtful juror, jurors
  who like a suit, the swayed. Some slip Hearsay into your deck for the trial, or cost Time.
- **Juror traits**: Stubborn (+2 threshold), Talkative (when swayed, gives each neighbour +1
  doubt at day end), Nervous (+1 guilt from every argument), Sympathetic (starts leaning).
- **Reputation** is your health across the career. Every Guilty vote costs 1; a conviction
  costs 3 more. You start with 20; at 0 you are disbarred.
- **Between trials**: choose 1 of 3 cards; then Chambers (buy cards, a briefcase item, strike
  a card from your deck, upgrade a card, or a press conference for reputation); then pick the
  next case from the docket (two cases with visible juries, prosecutor and fee).
- **Bosses**, announced from the start of each court:
  1. Judge Ironside (County Court): "Sustained? Rarely." Procedure cards that cost Time cost 1 more; free ones stay free.
  2. Lavinia Crane KC (High Court): makes two arguments a day, both announced.
  3. The Court of Appeal: ten votes of twelve to acquit.
- **Score**: Not guilty votes across the career, plus 5 for each acquittal. Daily docket
  (same seed for everyone). Case law: a collection of every charge you've won.

## Controls

Click a card, then a juror (or click the card again for cards with no target). Drag works too.
Keys: 1–5 pick a card; Q W E R T Y and A S D F G H pick a juror in the front and back rows
(the jury box is laid out like your keyboard); Enter ends the day; Esc cancels. Phones: tap a
card (it lifts and shows its full text), tap a juror.

## Look

Courtroom sketch art: charcoal, conté and soft pastel on toned grey paper. Charcoal line
`#29282d`, paper `#c2c3b8` (shade `#a8aa9d`, light `#d4d5cb`), white chalk highlights
`#f3f1e8`. Colour carries meaning: ultramarine pastel `#3a5ba6` is doubt and Not guilty;
sanguine `#a7442e` is the prosecution's guilt; ochre `#c7962f` is Time and fees. Suits:
Evidence viridian `#3d7d74`, Testimony violet `#7a5a9a`, Rhetoric ochre, Procedure grey
`#6b6a70`. Type: Caveat Brush (the artist's quick captions, names, numbers, verdict) and
Alegreya Sans (rules text). Portraits are generated gestural sketches whose expression follows
their doubt (stern, thinking, swayed). The page is a sketch pad clipped to a board.

## Sound

Synthesised: paper and pencil scratches for cards, a soft wood-block note per juror that
gains doubt (rising pitch as they near their threshold), a low brass stab for arguments, a
thud for rebuttal, the gavel for objections and verdicts, a gallery murmur under the verdict
and a heartbeat before the seventh vote.

## The one memorable moment

**The verdict.** The pad clears to the jury box. The foreperson rises; one by one the jurors
stand and their vote is written over them in blue or red chalk while tally marks stack in
fives. The reveal order keeps it close. On the deciding vote: a gavel, the defendant's face
changes, and NOT GUILTY (or GUILTY) is scrawled across the page. Click to fast-forward.

## Balance (tools/sim.mjs, 100 careers per skill)

Reputation 20, press conference +4 for 40, court strength 1 / 1.35 / 1.75, thresholds 3–6 / 4–8 /
5–9: the full bot finishes 61% of careers and a careless one (skill 0.4) 32%. Crane is the wall
(58% / 40% acquitted), the Appeal the hardest case. With the starter deck in the first court,
doing nothing acquits 0%, random play 15%, the bot 98%.
