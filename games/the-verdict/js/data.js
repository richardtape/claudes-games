// Content for The Verdict: cards, jurors, prosecutors, cases, briefcase items and tuning.
// Pure data, no DOM. The engine (engine.js) interprets the card effect fields.

export const TUNING = {
  timePerDay: 3,
  handSize: 5,
  days: 5, // the last day is the defence's closing: no argument follows it
  need: 7,
  repStart: 20,
  convictionPenalty: 3,
  likeMult: 2,
  dislikeMult: 0.5,
  // Juror thresholds per court [min, max]
  threshold: [
    [3, 6],
    [4, 8],
    [5, 9],
  ],
  // Prosecution strength multiplier per court and per case within a court
  courtStrength: [1, 1.35, 1.75],
  caseStep: 0.1,
  fee: { base: 14, perCourt: 6, perVote: 2 },
  prices: { common: 30, uncommon: 45, rare: 70, item: 65, remove: 35, removeStep: 15, upgrade: 30, press: 40 },
  pressRep: 4,
  hearsayCost: 1,
};

export const SUITS = ['evidence', 'testimony', 'rhetoric', 'procedure'];
export const SUIT_NAMES = { evidence: 'Evidence', testimony: 'Testimony', rhetoric: 'Rhetoric', procedure: 'Procedure' };

// Areas: one (a juror), adj (a juror and row neighbours), row (the juror's row), col (the juror
// and the one in front or behind), all, unswayed (every juror not yet swayed), random3 (three
// random jurors, no target), self (no juror).
export const AREA_TEXT = {
  one: 'a juror',
  adj: 'a juror and their neighbours',
  row: 'a row',
  col: 'a juror and the one in front or behind',
  all: 'every juror',
  unswayed: 'every juror not yet swayed',
  random3: '3 random jurors',
};
export const TARGETED = new Set(['one', 'adj', 'row', 'col']);

// Card fields: suit, cost, rarity, area, and effects:
//   doubt (to each juror in the area), center (extra doubt to the targeted juror),
//   perSuit [suit, n] (+n doubt per card of that suit already played today),
//   finalDay (doubt instead on the closing day), likers [suit, n] (n doubt to every juror who
//   likes that suit), rebut, resolve (to each juror in the area), draw, time, object (strike
//   out the next argument), weaken (the prosecution loses n strength for the rest of the
//   trial), refund (Time back if the card sways its target), twice (the next Rhetoric today
//   hits twice), power {key, n}, exhaust, hearsay (adds n Hearsay to your discard).
// `up` holds the upgraded overrides.
export const CARDS = {
  // ── starters ──
  fact: { name: 'Point of Fact', suit: 'evidence', cost: 1, rarity: 'starter', area: 'one', doubt: 3, up: { doubt: 5 } },
  rebut: { name: 'Rebut', suit: 'procedure', cost: 1, rarity: 'starter', rebut: 4, up: { rebut: 6 } },
  witness: { name: 'Character Witness', suit: 'testimony', cost: 2, rarity: 'starter', area: 'adj', doubt: 3, up: { doubt: 4, resolve: 1 } },
  reason: { name: 'Appeal to Reason', suit: 'rhetoric', cost: 1, rarity: 'starter', area: 'all', doubt: 1, up: { cost: 0 } },

  // ── evidence ──
  physical: { name: 'Physical Evidence', suit: 'evidence', cost: 2, rarity: 'common', area: 'one', doubt: 8, up: { doubt: 11 } },
  timeline: { name: 'Timeline', suit: 'evidence', cost: 1, rarity: 'common', area: 'one', doubt: 2, perSuit: ['evidence', 2], up: { doubt: 3, perSuit: ['evidence', 3] } },
  photo: { name: 'Photograph', suit: 'evidence', cost: 0, rarity: 'common', area: 'one', doubt: 2, up: { doubt: 3 } },
  custody: { name: 'Chain of Custody', suit: 'evidence', cost: 1, rarity: 'common', area: 'one', doubt: 3, rebut: 3, up: { doubt: 4, rebut: 4 } },
  diagram: { name: 'Scene Diagram', suit: 'evidence', cost: 2, rarity: 'common', area: 'row', doubt: 3, up: { doubt: 4 } },
  alibi: { name: 'Alibi', suit: 'evidence', cost: 1, rarity: 'common', area: 'col', doubt: 4, up: { doubt: 6 } },
  analysis: { name: 'Forensic Analysis', suit: 'evidence', cost: 2, rarity: 'uncommon', area: 'one', doubt: 5, likers: ['evidence', 2], up: { doubt: 6, likers: ['evidence', 3] } },
  receipt: { name: 'The Receipt', suit: 'evidence', cost: 1, rarity: 'uncommon', area: 'one', doubt: 4, draw: 1, up: { doubt: 6 } },
  ledger: { name: 'The Ledger', suit: 'evidence', cost: 3, rarity: 'rare', area: 'row', doubt: 5, up: { doubt: 7 } },

  // ── testimony ──
  eyewitness: { name: 'Eyewitness', suit: 'testimony', cost: 1, rarity: 'common', area: 'adj', doubt: 2, up: { doubt: 3 } },
  neighbour: { name: 'The Neighbour', suit: 'testimony', cost: 0, rarity: 'common', area: 'adj', doubt: 1, resolve: 1, up: { doubt: 2 } },
  reassure: { name: 'Reassuring Witness', suit: 'testimony', cost: 1, rarity: 'common', area: 'adj', doubt: 1, resolve: 3, up: { doubt: 2, resolve: 4 } },
  expert: { name: 'Expert Witness', suit: 'testimony', cost: 2, rarity: 'uncommon', area: 'adj', doubt: 3, center: 3, up: { doubt: 4, center: 4 } },
  tearful: { name: 'Tearful Testimony', suit: 'testimony', cost: 2, rarity: 'uncommon', area: 'adj', doubt: 3, resolve: 2, up: { doubt: 4, resolve: 3 } },
  surprise: { name: 'Surprise Witness', suit: 'testimony', cost: 1, rarity: 'uncommon', area: 'random3', doubt: 3, draw: 1, exhaust: true, up: { doubt: 4 } },
  confession: { name: 'A Stranger Confesses', suit: 'testimony', cost: 2, rarity: 'rare', area: 'one', doubt: 12, exhaust: true, up: { doubt: 16 } },
  seeds: { name: 'Seeds of Doubt', suit: 'testimony', cost: 1, rarity: 'rare', power: { key: 'seeds', n: 1 }, up: { cost: 0 } },

  // ── rhetoric ──
  plea: { name: 'Impassioned Plea', suit: 'rhetoric', cost: 1, rarity: 'common', area: 'row', doubt: 2, up: { doubt: 3 } },
  question: { name: 'Rhetorical Question', suit: 'rhetoric', cost: 0, rarity: 'common', area: 'row', doubt: 1, up: { draw: 1 } },
  eye: { name: 'Look Them in the Eye', suit: 'rhetoric', cost: 1, rarity: 'common', area: 'one', doubt: 4, refund: 1, up: { doubt: 6 } },
  burden: { name: 'The Burden of Proof', suit: 'rhetoric', cost: 2, rarity: 'uncommon', area: 'unswayed', doubt: 2, up: { doubt: 3 } },
  crescendo: { name: 'Crescendo', suit: 'rhetoric', cost: 1, rarity: 'uncommon', area: 'all', doubt: 1, perSuit: ['rhetoric', 1], up: { cost: 0 } },
  pause: { name: 'Pause for Effect', suit: 'rhetoric', cost: 0, rarity: 'uncommon', twice: true, up: { draw: 1 } },
  opening: { name: 'Opening Statement', suit: 'rhetoric', cost: 1, rarity: 'uncommon', power: { key: 'rapport', n: 1 }, up: { cost: 0 } },
  closing: { name: 'Closing Statement', suit: 'rhetoric', cost: 2, rarity: 'rare', area: 'all', doubt: 1, finalDay: 4, up: { doubt: 2, finalDay: 5 } },
  reasonable: { name: 'Reasonable Doubt', suit: 'rhetoric', cost: 3, rarity: 'rare', area: 'all', doubt: 3, exhaust: true, up: { doubt: 4 } },

  // ── procedure ──
  crossex: { name: 'Cross-Examination', suit: 'procedure', cost: 1, rarity: 'common', rebut: 3, weaken: 1, up: { rebut: 4 } },
  discovery: { name: 'Discovery', suit: 'procedure', cost: 1, rarity: 'common', draw: 2, up: { cost: 0 } },
  sidebar: { name: 'Sidebar', suit: 'procedure', cost: 0, rarity: 'common', time: 1, exhaust: true, up: { draw: 1 } },
  steady: { name: 'Steady the Jury', suit: 'procedure', cost: 1, rarity: 'common', area: 'row', resolve: 2, up: { resolve: 3 } },
  objection: { name: 'Objection!', suit: 'procedure', cost: 2, rarity: 'uncommon', object: true, exhaust: true, up: { cost: 1 } },
  coolhead: { name: 'Cool Head', suit: 'procedure', cost: 1, rarity: 'uncommon', power: { key: 'coolhead', n: 3 }, up: { power: { key: 'coolhead', n: 4 } } },
  midnight: { name: 'Midnight Oil', suit: 'procedure', cost: 0, rarity: 'uncommon', time: 2, hearsay: 1, exhaust: true, up: { hearsay: 0 } },
  momentum: { name: 'Momentum', suit: 'procedure', cost: 1, rarity: 'rare', power: { key: 'momentum', n: 1 }, up: { cost: 0 } },
  secondchair: { name: 'Second Chair', suit: 'procedure', cost: 2, rarity: 'rare', power: { key: 'secondchair', n: 3 }, up: { power: { key: 'secondchair', n: 4 } } },
  gallery: { name: 'Play to the Gallery', suit: 'rhetoric', cost: 2, rarity: 'rare', power: { key: 'gallery', n: 1 }, up: { cost: 1 } },

  // ── junk, added by the prosecution for one trial ──
  hearsay: { name: 'Hearsay', suit: 'procedure', cost: 1, rarity: 'junk', exhaust: true, junk: true },
};

export const POWER_TEXT = {
  rapport: (n) => `Rapport +${n}: every card adds ${n} more doubt to each juror.`,
  coolhead: (n) => `Start each day with ${n} Rebuttal.`,
  momentum: () => 'Draw a card whenever a juror is swayed.',
  secondchair: (n) => `Each morning, ${n} doubt to whoever is closest to swayed.`,
  seeds: () => 'Each night, swayed jurors give each neighbour 1 doubt.',
  gallery: (n) => `Each morning, Rapport +${n}.`,
};

export const REWARD_POOL = Object.keys(CARDS).filter((id) => !['starter', 'junk'].includes(CARDS[id].rarity));
export const STARTER_DECK = ['fact', 'fact', 'fact', 'fact', 'rebut', 'rebut', 'rebut', 'rebut', 'witness', 'reason'];

// ── jurors ──
export const OCCUPATIONS = {
  evidence: ['accountant', 'engineer', 'chemist', 'surveyor', 'clockmaker', 'actuary', 'librarian', 'pharmacist', 'auditor', 'cartographer', 'statistician', 'mechanic'],
  testimony: ['nurse', 'teacher', 'vicar', 'midwife', 'social worker', 'barber', 'publican', 'nanny', 'postal worker', 'bus driver', 'gardener', 'shopkeeper'],
  rhetoric: ['actor', 'sales rep', 'poet', 'auctioneer', 'radio host', 'choir director', 'tour guide', 'novelist', 'journalist', 'copywriter', 'magician', 'florist'],
};
export const SURNAMES = [
  'Abbott', 'Achebe', 'Barlow', 'Bianchi', 'Castellano', 'Choudhury', 'Dalton', 'Delacroix', 'Eriksen', 'Fairweather', 'Fenwick', 'Garza',
  'Goldberg', 'Haddad', 'Hollis', 'Ibarra', 'Jansen', 'Kaur', 'Kowalski', 'Lindqvist', 'Mbeki', 'McAllister', 'Moreau', 'Nakamura',
  'Novak', 'Okafor', 'Oyelaran', 'Pemberton', 'Quigley', 'Ramsay', 'Rossi', 'Sato', 'Sorensen', 'Takahashi', 'Thistlewood', 'Underhill',
  'Varga', 'Whitlock', 'Wojcik', 'Yilmaz', 'Zielinski', 'Ashdown', 'Brennan', 'Cardenas', 'Dunleavy', 'Ferreira', 'Grantham', 'Holloway',
];
export const TRAITS = {
  stubborn: { name: 'Stubborn', text: 'Needs 2 more doubt.' },
  talkative: { name: 'Talkative', text: 'Once swayed, gives each neighbour 1 doubt at the end of each day.' },
  nervous: { name: 'Nervous', text: 'Takes 1 extra guilt from every argument.' },
  sympathetic: { name: 'Sympathetic', text: 'Starts leaning your way.' },
  suspicious: { name: 'Suspicious', text: 'Starts leaning towards Guilty.' },
};

// ── the prosecution ──
// Argument fields: s (strength per juror before scaling), area, and extras: hearsay (cards added
// to your draw pile for this trial), drain (−Time tomorrow), build (+strength to their next).
// Areas: all, front, back, top (the most doubtful juror), top3, swayed, likes:<suit>, random3.
export const PROSECUTORS = {
  pell: {
    name: 'Mr Pell',
    style: 'Methodical. Leans on forensics and experts.',
    args: [
      { name: 'Forensic report', s: 4, area: 'likes:evidence', line: 'The laboratory findings are unambiguous.' },
      { name: 'Expert opinion', s: 3, area: 'top3', line: 'Thirty years in the field, members of the jury.' },
      { name: 'Exhibit B', s: 2, area: 'front', line: 'Kindly look at Exhibit B.' },
      { name: 'Exhibit C', s: 2, area: 'back', line: 'And now, Exhibit C.' },
      { name: 'The timeline', s: 2, area: 'all', line: 'Let us walk through the evening, minute by minute.' },
      { name: 'Building the case', s: 1, area: 'all', build: 2, line: 'All of this will become clear.' },
    ],
  },
  ortega: {
    name: 'Ms Ortega',
    style: 'A showman. Sweeping appeals to the whole box.',
    args: [
      { name: 'Emotional appeal', s: 2, area: 'all', line: 'Think of the victims. Think of them.' },
      { name: 'Grand gesture', s: 3, area: 'front', line: 'Look at me when I say this!' },
      { name: 'To the back row', s: 3, area: 'back', line: 'You at the back: do you believe this story?' },
      { name: 'Common sense', s: 4, area: 'likes:rhetoric', line: 'You are sensible people. Use that sense.' },
      { name: 'Crowd pleaser', s: 2, area: 'all', drain: 1, line: 'The gallery gasps.' },
      { name: 'Stirring speech', s: 2, area: 'all', build: 1, line: 'Justice. Must. Be. Done.' },
    ],
  },
  grimsby: {
    name: 'Mr Grimsby',
    style: 'A bully. Goes after anyone wavering.',
    args: [
      { name: 'Badger the holdout', s: 7, area: 'top', line: 'You there. Yes, you. Still unsure?' },
      { name: 'Browbeat', s: 4, area: 'top3', line: 'Nobody sensible could doubt it.' },
      { name: 'Pressure', s: 3, area: 'swayed', line: 'Some of you have been led astray.' },
      { name: 'Bluster', s: 2, area: 'all', line: 'Preposterous! Utterly preposterous!' },
      { name: 'Table thump', s: 3, area: 'front', line: 'The. Facts. Are. Clear.' },
    ],
  },
  dunmore: {
    name: 'Mrs Dunmore',
    style: 'Sly. Rumours, delays and quiet poison.',
    args: [
      { name: 'Whispers', s: 2, area: 'random3', hearsay: 2, line: 'One hears things, about the defendant.' },
      { name: 'Endless questions', s: 2, area: 'all', drain: 1, line: 'Just a few more questions, Your Honour.' },
      { name: 'Character attack', s: 4, area: 'likes:testimony', line: 'Can we really trust a word your witnesses say?' },
      { name: 'Insinuation', s: 3, area: 'top3', hearsay: 1, line: 'I merely ask the question.' },
      { name: 'A long recess', s: 1, area: 'all', build: 2, line: 'Shall we resume after lunch?' },
    ],
  },
  crane: {
    name: 'Lavinia Crane KC',
    style: 'The finest prosecutor in the land. Makes two arguments every day.',
    boss: true,
    args: [
      { name: 'Devastating logic', s: 3, area: 'top3', line: 'It follows, inevitably.' },
      { name: 'The killer fact', s: 6, area: 'top', line: 'One fact. One. And it settles everything.' },
      { name: 'Withering look', s: 2, area: 'swayed', line: 'Some of you cannot seriously be persuaded.' },
      { name: 'Masterful summary', s: 2, area: 'all', line: 'Let me put it simply.' },
      { name: 'Front-row charm', s: 3, area: 'front', line: 'You understand me, I think.' },
      { name: 'Back-row charm', s: 3, area: 'back', line: 'And you, at the back.' },
      { name: 'Expert after expert', s: 4, area: 'likes:evidence', line: 'Every expert agrees.' },
      { name: 'A sob story', s: 4, area: 'likes:testimony', line: 'Their family will never recover.' },
    ],
  },
};

export const BOSSES = [
  {
    id: 'ironside',
    name: 'Judge Ironside presides',
    short: 'Procedure cards cost 1 more (free ones stay free).',
    text: '"Sustained? Rarely." Judge Ironside overrules nearly everything: Procedure cards cost 1 more Time, though free ones stay free.',
    prosecutor: 'grimsby',
    judge: 'ironside',
  },
  {
    id: 'crane',
    name: 'Lavinia Crane KC prosecutes',
    short: 'Two arguments every day.',
    text: 'The finest prosecutor in the land makes two arguments every day, both announced.',
    prosecutor: 'crane',
    judge: null,
  },
  {
    id: 'appeal',
    name: 'The Court of Appeal',
    short: 'Ten votes of twelve to acquit.',
    text: 'Three appeal judges, a hard jury and a higher bar: ten of the twelve must vote Not guilty.',
    prosecutor: 'pell',
    judge: 'appeal',
    need: 10,
  },
];

export const COURTS = ['County Court', 'High Court', 'Court of Appeal'];

export const CHARGES = [
  'the theft of a prize marrow',
  "forging the vicar's jam recipe",
  'smuggling parrots in a tuba case',
  'the great bandstand fire',
  'counterfeit opera tickets',
  "the disappearance of the mayor's chain",
  "releasing the zoo's penguins",
  'racing pigeon fraud',
  'the stolen lighthouse lens',
  'sabotage at the village bake-off',
  'a forged Vermeer',
  "the Duchess's missing tiara",
  'the runaway steamroller',
  "impersonating a ship's captain",
  'the hot-air balloon heist',
  'tampering with the town clock',
  'selling the pier, twice',
  'blackmail by carrier pigeon',
  "the kidnapping of Lady Pemberton's poodle",
  'embezzling the church roof fund',
  'cheese-rolling sabotage',
  'pickpocketing at the masked ball',
  'a forged lottery ticket',
  'the haunted manor swindle',
  'counterfeiting tram tokens',
  "stealing Grandma Kettle's ginger beer recipe",
  'the missing museum mummy',
  'a rigged flower show',
];
export const BOSS_CHARGES = ['the Mayor and the missing millions', 'the Bank of Lowmarsh robbery', 'the crime of the century'];
export const DEFENDANTS = [
  'Finch', 'Marlowe', 'Pike', 'Quill', 'Hartley', 'Okonkwo', 'Bellweather', 'Sandoval', 'Crumb', 'Lovelace', 'Ashby', 'Mendez',
  'Tumble', 'Fogg', 'Wren', 'Delgado', 'Pryce', 'Nightingale', 'Osei', 'Dimitriou', 'Larkspur', 'Featherstone', 'Kemp', 'Varley',
];

// ── briefcase items (relics) ──
export const ITEMS = {
  pen: { name: 'Fountain Pen', text: 'The first card you play each day adds 2 more doubt to each juror it reaches.' },
  watch: { name: 'Pocket Watch', text: '+1 Time on the closing day.' },
  coffee: { name: 'Flask of Coffee', text: '+1 Time on the first day.' },
  library: { name: 'Library Card', text: 'Draw 2 extra cards on the first day.' },
  glasses: { name: 'Reading Glasses', text: 'Evidence adds 1 more doubt to each juror it reaches.' },
  hanky: { name: 'Handkerchief', text: 'Testimony adds 1 more doubt to each juror it reaches.' },
  elocution: { name: 'Elocution Lessons', text: 'Rhetoric adds 1 more doubt to each juror it reaches.' },
  notes: { name: "Jury Consultant's Notes", text: "Jurors no longer halve the suit they dislike." },
  gavel: { name: 'Gavel Paperweight', text: 'Objection! costs 1 less.' },
  umbrella: { name: 'Lucky Umbrella', text: "The prosecution's first argument each trial is 3 weaker." },
  letters: { name: 'Character References', text: 'Every juror starts each trial with 1 doubt.' },
  clippings: { name: 'Press Clippings', text: '+1 fee for every Not guilty vote.' },
  tie: { name: 'Lucky Tie', text: 'Start each day with 2 Rebuttal.' },
};
export const ITEM_POOL = Object.keys(ITEMS);
