// Words for cards and arguments, shared by the UI and the tests. Pure.
import * as D from './data.js';
import * as E from './engine.js';

const AREA = {
  one: 'a juror',
  adj: 'a juror and neighbours',
  row: 'a whole row',
  col: 'a juror and the one behind or in front',
  all: 'every juror',
  unswayed: 'every juror not yet swayed',
  random3: '3 random jurors',
};

/** Sentences describing what a card does. */
export function cardLines(def) {
  const out = [];
  if (def.junk) {
    out.push('Does nothing. Pay its Time to strike it out for this trial.');
    return out;
  }
  if (def.doubt || def.finalDay) out.push(`${def.doubt || 0} doubt to ${AREA[def.area]}.`);
  if (def.center) out.push(`+${def.center} to the one you pick.`);
  if (def.perSuit) out.push(`+${def.perSuit[1]} per ${D.SUIT_NAMES[def.perSuit[0]]} card played earlier today.`);
  if (def.finalDay) out.push(`${def.finalDay} instead on the closing day.`);
  if (def.likers) out.push(`${def.likers[1]} to every other ${D.SUIT_NAMES[def.likers[0]]} lover.`);
  if (def.resolve && def.area) out.push(def.doubt ? `They gain ${def.resolve} Resolve.` : `${def.resolve} Resolve to ${AREA[def.area]}.`);
  if (def.rebut) out.push(`Rebuttal ${def.rebut}.`);
  if (def.weaken) out.push(`Arguments are ${def.weaken} weaker for the rest of the trial.`);
  if (def.object) out.push("Strike out today's argument.");
  if (def.refund) out.push(`If it sways them, ${def.refund} Time back.`);
  if (def.twice) out.push('Your next Rhetoric card today hits twice.');
  if (def.time) out.push(`Gain ${def.time} Time.`);
  if (def.draw) out.push(`Draw ${def.draw}.`);
  if (def.power) out.push(D.POWER_TEXT[def.power.key](def.power.n) + ' All trial.');
  if (def.hearsay) out.push(`Adds ${def.hearsay} Hearsay to your discard.`);
  if (def.exhaust && !def.power) out.push('Once per trial.');
  return out;
}

/** The big number and its small label for a card face. */
export function cardFace(def) {
  if (def.junk) return { big: '×', small: 'junk' };
  if (def.doubt || def.finalDay) return { big: String((def.doubt || 0) + (def.center || 0)), small: 'doubt' };
  if (def.rebut) return { big: String(def.rebut), small: 'rebut' };
  if (def.object) return { big: '!', small: 'strike' };
  if (def.resolve) return { big: String(def.resolve), small: 'resolve' };
  if (def.power) return { big: '∞', small: 'trial' };
  if (def.draw) return { big: `+${def.draw}`, small: 'draw' };
  if (def.time) return { big: `+${def.time}`, small: 'time' };
  if (def.twice) return { big: '×2', small: 'next' };
  return { big: '', small: '' };
}

export const AREA_SHORT = { one: 'one', adj: 'trio', row: 'row', col: 'pair', all: 'all', unswayed: 'all', random3: '3 random' };

export const argAreaText = (area) => E.ARG_AREA_TEXT[area] || area;

export function argSentence(p) {
  const bits = [`${p.arg.s} guilt to ${argAreaText(p.arg.area)}`];
  if (p.arg.hearsay) bits.push(`slips ${p.arg.hearsay} Hearsay into your deck`);
  if (p.arg.drain) bits.push(`costs you ${p.arg.drain} Time tomorrow`);
  if (p.arg.build) bits.push(`the next argument is ${p.arg.build} stronger`);
  return bits.join('; ');
}

export function plural(n, one, many = one + 's') {
  return `${n} ${n === 1 ? one : many}`;
}
