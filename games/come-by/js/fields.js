// Come By's fields and the shepherds who work them. Every field is the same from both ends
// (turn it half round and it reads the same), holds eleven sheep and keeps a sheep on the centre
// cell, so no boulder ever sits there. Numbers from tools/sim.mjs --fields are in DESIGN.md.
import { parseField, newGame } from './engine.js';

export const FIELDS = {
  meadow: {
    name: 'Home Meadow',
    note: 'Open grass, wall to wall.',
    rows: ['. V . V . V .', '. . . . . . .', '. . . o . . .', '. . o . o . .', 'o o . o . o o', '. . o . o . .', '. . . o . . .', '. . . . . . .', '. A . A . A .'],
  },
  stones: {
    name: 'Twin Stones',
    note: 'Two boulders guard the flanks of the flock.',
    rows: ['. V . V . V .', '. . . . . . .', '. . o . o . .', '. o . . . o .', '. # o o o # .', '. o . . . o .', '. . o . o . .', '. . . . . . .', '. A . A . A .'],
  },
  gorse: {
    name: 'Gorse Corners',
    note: 'A thicket in each far corner turns a running sheep.',
    rows: ['. V . V . V .', '. . . . . . .', '. # . o . . .', '. . o . o . o', '. o . o . o .', 'o . o . o . .', '. . . o . # .', '. . . . . . .', '. A . A . A .'],
  },
  long: {
    name: 'Long Stones',
    note: 'Boulders in the middle lanes: go round, or use them as a backstop.',
    rows: ['. V . V . V .', '. . . . . . .', '. . # o . . .', 'o . o . o . .', '. o . o . o .', '. . o . o . o', '. . . o # . .', '. . . . . . .', '. A . A . A .'],
  },
  scar: {
    name: 'Kirk Scar',
    note: 'Outcrops on the side walls, and the flock strung in a line.',
    rows: ['. V . V . V .', '. . . . . . .', '. . o . o . .', '# . . o . . .', '. o o o o o .', '. . . o . . #', '. . o . o . .', '. . . . . . .', '. A . A . A .'],
  },
  show: {
    name: 'The Showfield',
    note: 'Two boulders in the middle lane, dogs in the corners, and everyone watching.',
    rows: ['V . . V . . V', '. . . . . . .', '. . o . o . .', '. o . # . o .', '. . o o o . .', '. o . # . o .', '. . o . o . .', '. . . . . . .', 'A . . A . . A'],
  },
};

export const FIELD_IDS = Object.keys(FIELDS);

/** A new game on a named field. */
export function gameOn(fieldId = 'meadow', { first = 0, rules = {} } = {}) {
  const F = FIELDS[fieldId] || FIELDS.meadow;
  const L = parseField(F.rows);
  return newGame({ rules: { ...rules, W: L.W, H: L.H, dogs: L.dogs.length / 2, sheep: L.sheep.length }, layout: L, first, field: FIELDS[fieldId] ? fieldId : 'meadow' });
}

/**
 * The ladder: six shepherds, each on a home field. `depth` is how many moves ahead they look,
 * `noise` how loosely they choose among good moves, `ms` a thinking budget for the deep ones.
 */
export const RIVALS = [
  { id: 'tom', name: 'Young Tom Raine', short: 'Tom', field: 'meadow', depth: 1, noise: 70, ms: 0, dogs: ['Gyp', 'Tip', 'Spot'], says: 'First season with his own dogs. Keen as mustard, and as likely to send a sheep your way as his own.' },
  { id: 'alderson', name: 'Mrs Alderson', short: 'Mrs Alderson', field: 'stones', depth: 2, noise: 32, ms: 0, dogs: ['Bess', 'Nell', 'Queen'], says: 'Runs the post office and forty Swaledales. She will take what you leave her.' },
  { id: 'jed', name: 'Jed Thwaite', short: 'Jed', field: 'gorse', depth: 2, noise: 8, ms: 0, dogs: ['Cap', 'Roy', 'Glen'], says: 'Says little, sees plenty. Sets one sheep running to free another.' },
  { id: 'nan', name: 'Nan Capstick', short: 'Nan', field: 'long', depth: 3, noise: 12, ms: 400, dogs: ['Tess', 'Meg', 'Fan'], says: 'Three times winner at Muker Show. Her dogs are always behind the right sheep.' },
  { id: 'sedgwick', name: 'Old Sedgwick', short: 'Sedgwick', field: 'scar', depth: 4, noise: 7, ms: 700, dogs: ['Ben', 'Mirk', 'Laddie'], says: 'Sixty years on the fell. He was doing this before your dogs’ grandmothers were whelped.' },
  { id: 'hester', name: 'Hester Dinsdale', short: 'Hester', field: 'show', depth: 5, noise: 4, ms: 1200, dogs: ['Wisp', 'Dot', 'Zac'], says: 'The Champion of the Dale. Nobody has taken the red rosette off her in nine years.' },
];

export const YOUR_DOGS = ['Moss', 'Fly', 'Jess'];
export const GUEST_DOGS = ['Rex', 'Peg', 'Sweep'];
