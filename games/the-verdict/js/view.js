// HTML templates for every screen. Pure functions of (run, ui, meta).
import * as D from './data.js';
import * as E from './engine.js';
import { projectJurors } from './bot.js';
import { cardLines, cardFace, AREA_SHORT, argSentence } from './text.js';
import { jurorSvg, jurorLook, characterSvg, defendantSvg, suitIcon } from './art.js';

export const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
export const JUROR_KEYS = ['q', 'w', 'e', 'r', 't', 'y', 'a', 's', 'd', 'f', 'g', 'h'];

const looks = new Map();
export function lookFor(seed) {
  if (!looks.has(seed)) looks.set(seed, jurorLook(seed));
  return looks.get(seed);
}
export function moodOf(jr) {
  if (jr.d >= jr.t) return 'swayed';
  if (jr.d * 2 >= jr.t) return 'thinking';
  return 'stern';
}
// Juror faces are placeholders filled by main.js, which moves an unchanged portrait's SVG node
// from the last render instead of parsing 12 KB of markup again.
export const face = (jr, mood = moodOf(jr)) => `" data-art="${jr.look}:${mood}`;
export function artFor(key) {
  const [seed, mood] = key.split(':');
  return jurorSvg(lookFor(+seed), mood);
}
const icon = (suit) => `<span class="ic ic-${suit}" aria-hidden="true">${suitIcon(suit)}</span>`;
const suitWord = (s) => D.SUIT_NAMES[s];

// ── shared bits ─────────────────────────────────────────────────────────────
export function caseTitle(c) {
  return `The People v. ${esc(c.defendant)}`;
}

export function tally(n, need, cls = '') {
  // Chalk tally marks in gates of five, with a caret under the vote that tips the verdict.
  let out = '';
  for (let g = 0; g < 3; g++) {
    let marks = '';
    for (let k = g * 5; k < Math.min(12, g * 5 + 5); k++) {
      const slash = k % 5 === 4;
      marks += `<i class="${slash ? 'slash' : 'tick'} ${k < n ? 'on' : ''} ${k === need - 1 ? 'need' : ''}" style="--r:${((k * 37) % 7) - 3}deg"></i>`;
    }
    out += `<span class="tgate">${marks}</span>`;
  }
  return `<span class="tally ${cls}" aria-label="${n} of ${need} votes">${out}</span>`;
}

export function topbarHTML(run, ui) {
  const inTrial = run && run.phase === 'trial';
  const t = run?.trial;
  const mid = inTrial
    ? `<div class="tb-case"><b>${caseTitle(t.case)}</b><span>${esc(t.case.charge)}</span></div>
       <div class="tb-day" aria-label="Day ${t.day} of ${E.T.days}">${Array.from({ length: E.T.days }, (_, k) => `<i class="${k < t.day ? 'on' : ''} ${k === E.T.days - 1 ? 'last' : ''}"></i>`).join('')}<span>${t.day === E.T.days ? 'Closing' : `Day ${t.day}`}</span></div>`
    : `<div class="tb-case"><b>The Verdict</b>${run && ui.screen !== 'title' ? `<span>${esc(D.COURTS[E.courtOf(Math.min(E.caseIndex(run), 8))])}${run.daily ? ', today’s docket' : ''}</span>` : ''}</div>`;
  const stats =
    run && ui.screen !== 'title'
      ? `<div class="tb-stats">
          <span class="rep" title="Reputation: lose 1 for every Guilty vote">${repIcon()}<b>${run.rep}</b></span>
          <span class="fees" title="Fees, spent in Chambers"><i class="coin"></i><b>${run.fees}</b></span>
          <button class="tb-btn" data-action="deck" aria-label="Your deck (${run.deck.length} cards)">${deckIcon()}<b>${run.deck.length}</b></button>
        </div>`
      : '';
  return `<div class="tb-home"></div>${mid}${stats}
    <div class="tb-tools">
      <button class="tb-btn" data-action="help" aria-label="How to play">?</button>
      <button class="tb-btn" data-action="mute" aria-label="${ui.muted ? 'Sound off' : 'Sound on'}">${ui.muted ? muteIcon(true) : muteIcon(false)}</button>
    </div>`;
}

const repIcon = () =>
  `<svg viewBox="0 0 24 24" class="tb-ic" aria-hidden="true"><path d="M12 3v17M5 20h14M4 7h16M4 7l-2.6 6.2a3 3 0 0 0 5.2 0zM20 7l-2.6 6.2a3 3 0 0 0 5.2 0z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
const deckIcon = () =>
  `<svg viewBox="0 0 24 24" class="tb-ic" aria-hidden="true"><rect x="6" y="3" width="12" height="16" rx="1.5" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M4 6v14a1.5 1.5 0 0 0 1.5 1.5H15" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>`;
const muteIcon = (off) =>
  `<svg viewBox="0 0 24 24" class="tb-ic" aria-hidden="true"><path d="M4 9h4l5-4v14l-5-4H4z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/>${off ? '<path d="M16 9l5 6M21 9l-5 6" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>' : '<path d="M16 8.5a5 5 0 0 1 0 7M18.5 6a8.5 8.5 0 0 1 0 12" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>'}</svg>`;

// ── title ───────────────────────────────────────────────────────────────────
const TITLE_SEEDS = [11, 23, 37, 41, 58, 64, 72, 89, 95, 103, 117, 128];
export function titleHTML(meta, { hasSave, dailyDone, dailyScore }) {
  const lawN = meta.caseLaw.length;
  const faces = TITLE_SEEDS.map((s, k) => `<span class="t-face" style="--k:${k}">${jurorSvg(lookFor(s), k % 3 === 1 ? 'thinking' : 'stern')}</span>`).join('');
  return `<div class="title-screen enter">
    <div class="t-jury" aria-hidden="true"><div class="t-rail"></div>${faces}</div>
    <div class="t-card">
      <h1 class="t-logo"><span>The</span> Verdict</h1>
      <p class="t-sub">A courtroom deckbuilder. Twelve strangers, five days, one verdict.</p>
      <div class="t-actions">
        ${hasSave ? `<button class="btn primary" data-action="continue">Continue your career <kbd>Enter</kbd></button>` : ''}
        <button class="btn ${hasSave ? '' : 'primary'}" data-action="new">${hasSave ? 'Start a new career' : 'Begin your career'} ${hasSave ? '' : '<kbd>Enter</kbd>'}</button>
        <button class="btn" data-action="versus">Versus: two players</button>
        <button class="btn" data-action="daily" ${dailyDone ? 'disabled' : ''}>${dailyDone ? `Today’s docket: ${dailyScore} points` : 'Today’s docket'}</button>
        <button class="btn quiet" data-action="help">How to play</button>
      </div>
      <dl class="t-stats">
        <div><dt>Best career</dt><dd>${meta.best ? `${meta.best} points` : 'not yet'}</dd></div>
        <div><dt>Careers</dt><dd>${meta.careers}</dd></div>
        <div><dt>Case law</dt><dd><button class="linkish" data-action="caselaw">${lawN} of ${D.CHARGES.length + D.BOSS_CHARGES.length} charges beaten</button></dd></div>
      </dl>
    </div>
  </div>`;
}

// ── docket ──────────────────────────────────────────────────────────────────
function careerTrack(run) {
  const idx = E.caseIndex(run);
  let out = '';
  for (let k = 0; k < E.TOTAL_CASES; k++) {
    const rec = run.record[k];
    const cls = rec ? (rec.acquitted ? 'won' : 'lost') : k === idx ? 'now' : '';
    out += `<li class="${cls} ${E.isBossIndex(k) ? 'boss' : ''}" title="${rec ? `${esc(rec.charge)}: ${rec.acquitted ? 'Not guilty' : 'Guilty'} ${rec.ng}–${12 - rec.ng}` : `Case ${k + 1}`}"><span>${k + 1}</span></li>`;
    if (k % 3 === 2 && k < 8) out += '<li class="sep" aria-hidden="true"></li>';
  }
  return `<ol class="track" aria-label="Career: case ${idx + 1} of 9">${out}</ol>`;
}

function miniJury(c) {
  return `<div class="mini-jury" aria-label="The jury">${c.jurors
    .map(
      (j) =>
        `<span class="mj s-${j.likes} ${j.d ? 'lean' : ''}" title="${esc(j.name)}, ${esc(j.occ)}: likes ${suitWord(j.likes)}${j.dislikes ? `, dislikes ${suitWord(j.dislikes)}` : ''}${j.trait ? `. ${D.TRAITS[j.trait].name}` : ''}. Needs ${j.t}.">${icon(j.likes)}<b>${j.t}</b>${j.trait ? `<em>${D.TRAITS[j.trait].name[0]}</em>` : ''}</span>`,
    )
    .join('')}</div>`;
}

function juryMix(c) {
  const n = { evidence: 0, testimony: 0, rhetoric: 0 };
  for (const j of c.jurors) n[j.likes]++;
  return Object.entries(n)
    .map(([s, k]) => `<span class="mix s-${s}">${icon(s)}${k}</span>`)
    .join('');
}

export function docketHTML(run) {
  const idx = E.caseIndex(run);
  const court = E.courtOf(idx);
  const boss = D.BOSSES[court];
  const files = run.docket
    .map((c, i) => {
      const pros = D.PROSECUTORS[c.prosecutor];
      const b = c.boss ? D.BOSSES.find((x) => x.id === c.boss) : null;
      return `<article class="file ${b ? 'boss-file' : ''} enter" style="--k:${i}">
        <header>
          <span class="defendant">${defendantSvg(c.defSeed, 'worried')}</span>
          <div><h2>${caseTitle(c)}</h2><p class="charge">${esc(c.charge)}</p></div>
        </header>
        ${b ? `<div class="twist">${b.judge ? `<span class="twist-face">${characterSvg(b.judge, 'calm')}</span>` : ''}<p><b>${esc(b.name)}.</b> ${esc(b.text)}</p></div>` : ''}
        <div class="pros-line">
          <span class="pros-face">${characterSvg(c.prosecutor, 'calm')}</span>
          <div><b>${esc(pros.name)}</b> for the prosecution<br><span>${esc(pros.style)}</span></div>
        </div>
        <div class="jury-head"><span>The jury likes</span>${juryMix(c)}</div>
        ${miniJury(c)}
        <p class="fee">Fee <b>${c.fee}</b> if acquitted, plus <b>${D.TUNING.fee.perVote}</b> for every Not guilty vote. ${c.need} votes to acquit.</p>
        <button class="btn primary" data-action="take" data-i="${i}">Take this case <kbd>${i + 1}</kbd></button>
      </article>`;
    })
    .join('');
  return `<div class="docket">
    <div class="docket-head">
      ${careerTrack(run)}
      <h1>${run.docket.length > 1 ? 'Pick your next case' : 'The big case'}</h1>
      ${!E.isBossIndex(idx) ? `<p class="next-boss">At the end of the ${esc(D.COURTS[court])}: <b>${esc(boss.name)}</b>. ${esc(boss.short)}</p>` : ''}
    </div>
    <div class="files n${run.docket.length}">${files}</div>
  </div>`;
}

// ── trial ───────────────────────────────────────────────────────────────────
function meter(jr, flash, doomed) {
  let out = '';
  const gainFrom = flash?.gain ? jr.d - flash.gain : jr.d;
  for (let k = 0; k < jr.t; k++) {
    let cls = '';
    if (k < jr.d) cls = k >= gainFrom ? 'on new' : 'on';
    else if (flash?.lost && k < jr.d + flash.lost) cls = 'lost';
    if (doomed && k < jr.d && k >= jr.d - doomed) cls += ' doomed';
    out += `<i class="${cls}"></i>`;
  }
  return `<span class="meter" style="--t:${jr.t}">${out}</span>`;
}

export function jurorHTML(run, j, ui, threat) {
  const jr = run.trial.jurors[j];
  const sw = E.swayed(jr);
  const flash = ui.flash?.[j];
  const doomed = threat?.[j] || 0;
  const label = `${jr.name}, ${jr.occ}. Doubt ${jr.d} of ${jr.t}${sw ? ', swayed' : ''}. Likes ${suitWord(jr.likes)}${jr.dislikes ? `, dislikes ${suitWord(jr.dislikes)}` : ''}${jr.trait ? `. ${D.TRAITS[jr.trait].name}` : ''}${jr.resolve ? `. Resolve ${jr.resolve}` : ''}.`;
  return `<button class="juror ${sw ? 'swayed' : ''} ${flash?.swayed ? 'just-swayed' : ''} ${flash?.unswayed ? 'just-lost' : ''} ${ui.inspect === j ? 'inspected' : ''}" data-action="juror" data-j="${j}" aria-label="${esc(label)}">
    <span class="face${face(jr)}"></span>
    <span class="jkey" aria-hidden="true">${JUROR_KEYS[j].toUpperCase()}</span>
    <span class="tastes" aria-hidden="true"><span class="like s-${jr.likes}">${icon(jr.likes)}</span>${jr.dislikes ? `<span class="dislike s-${jr.dislikes}">${icon(jr.dislikes)}</span>` : ''}</span>
    ${jr.trait ? `<span class="trait t-${jr.trait}" aria-hidden="true"><span class="tf">${D.TRAITS[jr.trait].name}</span><span class="tl">${D.TRAITS[jr.trait].name[0]}</span></span>` : ''}
    ${jr.resolve ? `<span class="resolve" aria-hidden="true">${shieldIcon()}<b>${jr.resolve}</b></span>` : ''}
    <span class="jname">${esc(jr.name)}</span>
    ${meter(jr, flash, doomed)}
    <span class="jcount" aria-hidden="true">${jr.d}/${jr.t}</span>
    ${doomed ? `<span class="threat" aria-hidden="true">−${doomed}</span>` : ''}
    <span class="preview" aria-hidden="true"></span>
  </button>`;
}
export const shieldIcon = () =>
  `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2.5 4 5.5v6c0 5 3.4 8.6 8 10 4.6-1.4 8-5 8-10v-6z" fill="currentColor"/></svg>`;

/** Per-juror doubt the announced arguments will take away (with today's Rebuttal). */
export function threatMap(run) {
  const tr = run.trial;
  if (tr.day >= E.T.days || !tr.intents.length) return null;
  const after = projectJurors(run);
  const m = {};
  tr.jurors.forEach((jr, j) => {
    const lost = jr.d - after[j].d;
    if (lost > 0) m[j] = Math.round(lost);
  });
  return m;
}

export function cardHTML(run, inst, i, ui) {
  const def = E.cardDef(inst);
  const cost = E.cardCost(run, inst);
  const f = cardFace(def);
  const playable = E.canPlay(run, i, E.needsTarget(def) ? 0 : null).ok;
  const lines = cardLines(def);
  return `<button class="card s-${def.suit} ${inst.up ? 'up' : ''} ${def.junk ? 'junk' : ''} ${ui.sel === i ? 'sel' : ''} ${playable ? '' : 'dim'} ${ui.dealt?.has(inst.uid) ? 'dealt' : ''}" style="--k:${i};--n:${run.trial.hand.length}" data-action="card" data-i="${i}" aria-label="${esc(`${def.name}. Costs ${cost}. ${lines.join(' ')}`)}">
    <span class="cost ${cost !== def.cost ? 'changed' : ''}">${cost}</span>
    <span class="csuit">${icon(def.suit)}</span>
    <span class="cname">${esc(def.name)}</span>
    <span class="cbig"><b>${f.big}</b><small>${f.small}</small></span>
    ${def.area && D.TARGETED.has(def.area) ? `<span class="creach r-${def.area}">${reachGlyph(def.area)}</span>` : def.area ? `<span class="creach r-${def.area}">${reachGlyph(def.area)}</span>` : ''}
    <span class="ctext">${lines.map(esc).join(' ')}</span>
    <span class="ckey" aria-hidden="true">${i + 1}</span>
  </button>`;
}

/** A tiny 2×6 seat diagram showing a card's reach. */
export function reachGlyph(area) {
  const lit = {
    one: [2],
    adj: [1, 2, 3],
    row: [0, 1, 2, 3, 4, 5],
    col: [2, 8],
    all: [...Array(12).keys()],
    unswayed: [...Array(12).keys()],
    random3: [1, 4, 9],
  }[area] || [];
  let s = '';
  for (let k = 0; k < 12; k++) s += `<i class="${lit.includes(k) ? 'on' : ''}"></i>`;
  return `<span class="glyph" title="${esc(D.AREA_TEXT[area] || '')}">${s}</span>`;
}

function argHTML(p, k, ui, run) {
  const struck = ui.struck && k === 0;
  return `<div class="arg ${struck ? 'struck' : ''} ${ui.speaking ? 'speaking' : ''}">
    <div class="arg-top"><b class="arg-name">${esc(p.arg.name)}</b><span class="arg-s" aria-label="strength ${p.arg.s}">${p.arg.s}</span></div>
    <p class="arg-line">“${esc(p.arg.line)}”</p>
    <p class="arg-what">${esc(argSentence(p))}.</p>
    <p class="arg-land">${p.rebutted ? `Rebutted ${p.rebutted}. ` : ''}${p.landed > 0 ? `<b>${p.landed}</b> will land on ${p.targets ? (p.targets.length === 1 ? 'one juror' : `${p.targets.length} jurors`) : '3 random jurors'}.` : '<b>Nothing</b> will land.'}${p.s < p.arg.s ? ` <span class="weak">(${p.arg.s - p.s} weaker)</span>` : ''}</p>
  </div>`;
}

export function trialHTML(run, ui) {
  const tr = run.trial;
  const c = tr.case;
  const plan = E.argumentPlan(run);
  const threat = threatMap(run);
  const votes = E.votesOf(tr.jurors);
  const after = threat ? projectJurors(run).filter((j) => j.d >= j.t).length : votes;
  const prosId = c.prosecutor;
  const mood = ui.speaking ? 'argue' : ui.rattled ? 'rattled' : 'calm';
  const judge = c.judge ? `<span class="judge">${characterSvg(c.judge, 'calm')}</span>` : '';
  const args = plan.length
    ? plan.map((p, k) => argHTML(p, k, ui, run)).join('')
    : tr.day < E.T.days
      ? `<div class="arg rests"><b>Sustained.</b><p>The prosecution has nothing to argue tonight.</p></div>`
      : `<div class="arg rests"><b>The prosecution rests.</b><p>You have the last word. Then the jury votes.</p></div>`;
  const powers = Object.entries(tr.powers)
    .filter(([, n]) => n)
    .map(([k, n]) => `<span class="chip power" title="${esc(D.POWER_TEXT[k](n))}">${esc(D.CARDS[k === 'coolhead' ? 'coolhead' : k]?.name || k)}</span>`);
  if (tr.rapport) powers.unshift(`<span class="chip rapport" title="${esc(D.POWER_TEXT.rapport(tr.rapport))}">Rapport +${tr.rapport}</span>`);
  if (tr.twice) powers.push(`<span class="chip">Next Rhetoric ×2</span>`);
  if (tr.weaken) powers.push(`<span class="chip">Arguments −${tr.weaken}</span>`);
  if (tr.drain) powers.push(`<span class="chip bad">−${tr.drain} Time tomorrow</span>`);
  const items = run.items.map((id) => `<span class="chip item" title="${esc(D.ITEMS[id].text)}">${esc(D.ITEMS[id].name)}</span>`);
  const selDef = ui.sel !== null && tr.hand[ui.sel] ? E.cardDef(tr.hand[ui.sel]) : null;
  const detail = ui.inspect !== null ? inspectHTML(run, ui.inspect) : selDef ? selectedHTML(run, ui) : hintHTML(run, ui);
  return `<div class="trial ${selDef && E.needsTarget(selDef) ? 'targeting' : ''}">
    <aside class="side">
    <section class="bench" aria-label="The prosecution">
      <div class="pros">
        <span class="pros-face">${characterSvg(prosId, mood)}</span>
        ${judge}
        <div class="pros-name"><b>${esc(D.PROSECUTORS[prosId].name)}</b><span>${tr.day < E.T.days ? (plan.length > 1 ? 'will argue tonight:' : 'will argue at the end of the day:') : ''}</span></div>
      </div>
      <div class="args">${args}</div>
    </section>
    <section class="defence" aria-label="Your defence">
      <div class="shield ${tr.rebuttal ? 'up' : ''}" title="Rebuttal: lowers today's argument">${shieldIcon()}<b>${tr.rebuttal}</b><span>Rebuttal</span></div>
      <div class="chips">${[...powers, ...items].join('')}</div>
    </section>
    <div class="piles">
      <button class="pile" data-action="pile" data-pile="draw" aria-label="Draw pile: ${tr.draw.length} cards"><b>${tr.draw.length}</b><span>draw</span></button>
      <button class="pile" data-action="pile" data-pile="discard" aria-label="Discard pile: ${tr.discard.length} cards"><b>${tr.discard.length}</b><span>discard</span></button>
      ${tr.exhausted.length ? `<span class="spent">${tr.exhausted.length} used up</span>` : ''}
    </div>
    </aside>
    <section class="box" aria-label="The jury">
      <div class="box-head">
        <div class="votes"><span class="vlabel">Not guilty</span>${tally(votes, c.need)}<b class="vcount">${votes}<small>/${c.need}</small></b></div>
        ${threat && after !== votes ? `<div class="after">after tonight: <b>${after}</b></div>` : ''}
      </div>
      <div class="jury">${tr.jurors.map((_, j) => jurorHTML(run, j, ui, threat)).join('')}</div>
      <div class="rail" aria-hidden="true"></div>
    </section>
    <section class="desk" aria-label="Your hand">
      <div class="detail" id="detail">${detail}</div>
      <div class="hand-row">
        <div class="hand" style="--n:${tr.hand.length}">${tr.hand.map((inst, i) => cardHTML(run, inst, i, ui)).join('')}</div>
        <div class="controls">
          <div class="time" aria-label="${tr.time} Time left"><span>Time</span>${Array.from({ length: Math.max(tr.time, E.T.timePerDay) }, (_, k) => `<i class="${k < tr.time ? 'on' : ''}"></i>`).join('')}</div>
          <button class="btn end ${tr.time === 0 || !tr.hand.some((_, i) => E.canPlay(run, i, 0).ok) ? 'primary' : ''}" data-action="endday">${tr.day === E.T.days ? 'Rest your case' : 'End the day'} <kbd>Enter</kbd></button>
        </div>
      </div>
    </section>
  </div>`;
}

function hintHTML(run, ui) {
  const tr = run.trial;
  if (ui.coach) return `<p class="coach">${ui.coach}</p>`;
  if (tr.day === E.T.days) return `<p>Closing day. Nothing more comes from the prosecution: spend everything, then rest your case.</p>`;
  return `<p>Pick a card, then a juror. Tap a juror to read them.</p>`;
}

function selectedHTML(run, ui) {
  const tr = run.trial;
  const inst = tr.hand[ui.sel];
  const def = E.cardDef(inst);
  const chk = E.canPlay(run, ui.sel, E.needsTarget(def) ? 0 : null);
  const how = !chk.ok
    ? `<span class="nope">${esc(chk.why)}.</span>`
    : E.needsTarget(def)
      ? '<span class="how">Pick a juror.</span>'
      : `<button class="btn small primary" data-action="playsel">Play it <kbd>${ui.sel + 1}</kbd></button>`;
  return `<p><b class="s-${def.suit}">${esc(def.name)}</b> ${esc(cardLines(def).join(' '))} ${how}</p>`;
}

function inspectHTML(run, j) {
  const jr = run.trial.jurors[j];
  return `<p><b>${esc(jr.name)}</b>, ${esc(jr.occ)}. Likes <b class="s-${jr.likes}">${suitWord(jr.likes)}</b> (doubled)${jr.dislikes ? `, dislikes <b class="s-${jr.dislikes}">${suitWord(jr.dislikes)}</b> (halved)` : ''}. ${jr.trait ? `<b>${D.TRAITS[jr.trait].name}:</b> ${esc(D.TRAITS[jr.trait].text)} ` : ''}Doubt ${jr.d} of ${jr.t}${jr.resolve ? `, Resolve ${jr.resolve}` : ''}.</p>`;
}

// ── verdict ─────────────────────────────────────────────────────────────────
export function verdictHTML(run, ui) {
  const v = run.verdict;
  const tr = run.trial;
  const shown = ui.verdict?.shown || 0;
  const order = v.order.slice(0, shown);
  let ng = 0;
  let g = 0;
  for (const j of order) v.votes[j] ? ng++ : g++;
  const done = shown >= 12;
  const decided = ng >= v.need || g > 12 - v.need;
  return `<div class="verdict ${done ? 'done' : ''}">
    <h1 class="v-title">The verdict</h1>
    <p class="v-case">${caseTitle(tr.case)}, ${esc(tr.case.charge)}</p>
    <div class="v-jury">${tr.jurors
      .map((jr, j) => {
        const k = order.indexOf(j);
        const said = k >= 0;
        const vote = v.votes[j];
        return `<div class="v-juror ${said ? (vote ? 'ng stand' : 'g stand') : ''}">
          <span class="face${face(jr, said ? (vote ? 'swayed' : 'guilty') : moodOf(jr))}"></span>
          <span class="jname">${esc(jr.name)}</span>
          ${said ? `<span class="said">${vote ? 'Not guilty' : 'Guilty'}</span>` : ''}
        </div>`;
      })
      .join('')}</div>
    <div class="v-board">
      <div class="v-col ng"><span>Not guilty</span>${tally(ng, v.need, 'blue')}<b>${ng}</b></div>
      <span class="v-defendant">${defendantSvg(tr.case.defSeed, decided ? (v.acquitted ? 'relieved' : 'despair') : 'worried')}</span>
      <div class="v-col g"><span>Guilty</span>${tally(g, 13 - v.need, 'red')}<b>${g}</b></div>
    </div>
    ${decided ? `<div class="v-stamp ${v.acquitted ? 'ng' : 'g'}">${v.acquitted ? 'Not guilty' : 'Guilty'}</div>` : ''}
    ${done ? verdictSummary(run) : `<p class="v-skip">Click to hurry the foreperson along</p>`}
  </div>`;
}

function verdictSummary(run) {
  const v = run.verdict;
  const tr = run.trial;
  const close = v.closest ? `<p class="v-close">The one that got away: <b>${esc(v.closest.name)}</b> needed ${v.closest.short} more doubt.</p>` : `<p class="v-close">Unanimous. The gallery applauds.</p>`;
  const last = E.caseIndex(run) + 1 >= E.TOTAL_CASES;
  const out = run.rep - v.repLoss <= 0;
  return `<div class="v-sum enter">
    <p class="v-line">${v.acquitted ? `${esc(tr.case.defendant)} walks free, ${v.ng} to ${12 - v.ng}.` : `${esc(tr.case.defendant)} is convicted, ${v.ng} to ${12 - v.ng}.`}</p>
    <ul class="v-nums">
      <li class="rep">Reputation <b>−${v.repLoss}</b> <span>(${12 - v.ng} Guilty vote${12 - v.ng === 1 ? '' : 's'}${v.acquitted ? '' : `, ${D.TUNING.convictionPenalty} for the conviction`})</span></li>
      <li class="fee">Fees <b>+${v.fee}</b></li>
      <li class="pts">Points <b>+${v.points}</b></li>
    </ul>
    ${close}
    <button class="btn primary" data-action="close-case">${out ? 'Face the Bar Council' : last ? 'End your career' : 'Back to chambers'} <kbd>Enter</kbd></button>
  </div>`;
}

// ── reward and chambers ─────────────────────────────────────────────────────
export function bigCardHTML(id, up, { action, i, price = null, sold = false, afford = true, extra = '' } = {}) {
  const def = E.cardDef({ id, up });
  const f = cardFace(def);
  return `<button class="card big s-${def.suit} ${up ? 'up' : ''} ${sold ? 'sold' : ''} ${afford ? '' : 'dim'}" data-action="${action}" data-i="${i}" ${sold ? 'disabled' : ''} aria-label="${esc(`${def.name}. Costs ${def.cost}. ${cardLines(def).join(' ')}${price !== null ? ` Price ${price}.` : ''}`)}">
    <span class="cost">${def.cost}</span>
    <span class="csuit">${icon(def.suit)}</span>
    <span class="cname">${esc(def.name)}</span>
    <span class="cbig"><b>${f.big}</b><small>${f.small}</small></span>
    ${def.area ? `<span class="creach">${reachGlyph(def.area)}</span>` : ''}
    <span class="ctext">${cardLines(def).map(esc).join(' ')}</span>
    <span class="rarity r-${def.rarity}">${def.rarity}</span>
    ${price !== null ? `<span class="price">${sold ? 'Sold' : `<i class="coin"></i>${price}`}</span>` : ''}
    ${extra}
  </button>`;
}

function itemHTML(id, { action, i = 0, price = null, sold = false, afford = true } = {}) {
  const it = D.ITEMS[id];
  return `<button class="item-card ${sold ? 'sold' : ''} ${afford ? '' : 'dim'}" data-action="${action}" data-i="${i}" ${sold ? 'disabled' : ''}>
    <b>${esc(it.name)}</b><span>${esc(it.text)}</span>
    ${price !== null ? `<span class="price">${sold ? 'Sold' : `<i class="coin"></i>${price}`}</span>` : ''}
  </button>`;
}

export function rewardHTML(run, ui) {
  const r = run.reward;
  const last = run.record[run.record.length - 1];
  return `<div class="reward">
    <h1>${last.acquitted ? 'Acquitted.' : 'Convicted.'} <span>What did you learn?</span></h1>
    ${
      r.items.length
        ? `<h2>The big case leaves you a souvenir. Pick one for your briefcase:</h2>
      <div class="items">${r.items.map((id, i) => itemHTML(id, { action: 'pick-item', i }).replace('class="item-card', `class="item-card ${ui.itemPick === i ? 'picked' : ''}`)).join('')}</div>`
        : ''
    }
    <h2>Add one card to your deck, or none:</h2>
    <div class="offer">${r.cards.map((id, i) => bigCardHTML(id, false, { action: 'reward', i })).join('')}</div>
    <button class="btn quiet" data-action="reward-skip">Skip the card</button>
  </div>`;
}

export function chambersHTML(run) {
  const s = run.shop;
  const P = D.TUNING.prices;
  return `<div class="chambers">
    <div class="ch-head"><h1>Chambers <span>Spend your fees before the next case.</span></h1><button class="btn primary" data-action="leave">To the docket <kbd>Enter</kbd></button></div>
    <div class="ch-grid">
      <section class="ch-cards"><h2>Hire a card</h2><div class="offer">${s.cards
        .map((c, i) => bigCardHTML(c.id, false, { action: 'buy', i, price: c.price, sold: c.sold, afford: run.fees >= c.price }))
        .join('')}</div></section>
      <section class="ch-side">
        ${s.item ? `<h2>For your briefcase</h2>${itemHTML(s.item.id, { action: 'buy-item', price: s.item.price, sold: s.item.sold, afford: run.fees >= s.item.price })}` : ''}
        <h2>Services</h2>
        <button class="svc" data-action="strike" ${s.removed || run.fees < E.removePrice(run) ? 'disabled' : ''}><b>Strike a card</b><span>Remove one card from your deck.${s.removed ? ' Done this visit.' : ''}</span><span class="price"><i class="coin"></i>${E.removePrice(run)}</span></button>
        <button class="svc" data-action="upgrade" ${run.fees < P.upgrade || run.deck.every((c) => c.up) ? 'disabled' : ''}><b>Rehearse a card</b><span>Upgrade one card for good.</span><span class="price"><i class="coin"></i>${P.upgrade}</span></button>
        <button class="svc" data-action="press" ${s.pressed || run.fees < P.press ? 'disabled' : ''}><b>Press conference</b><span>+${D.TUNING.pressRep} reputation.${s.pressed ? ' Done this visit.' : ''}</span><span class="price"><i class="coin"></i>${P.press}</span></button>
        ${run.items.length ? `<h2>Your briefcase</h2><div class="chips">${run.items.map((id) => `<span class="chip item" title="${esc(D.ITEMS[id].text)}">${esc(D.ITEMS[id].name)}</span>`).join('')}</div>` : ''}
      </section>
    </div>
  </div>`;
}

// ── career end ──────────────────────────────────────────────────────────────
export function endHTML(run, meta, { newBest, newLaw }) {
  const won = run.phase === 'won';
  const acq = run.stats.acquittals;
  const lines = run.record
    .map(
      (r, k) => `<li class="${r.acquitted ? 'ng' : 'g'}">
        <span class="e-face">${defendantSvg(r.defSeed, r.acquitted ? 'relieved' : 'despair')}</span>
        <span class="e-case"><b>The People v. ${esc(r.defendant)}</b><span>${esc(r.charge)}</span></span>
        <span class="e-tally">${tally(r.ng, r.need, r.acquitted ? 'blue' : 'red')}</span>
        <span class="e-v">${r.acquitted ? 'Not guilty' : 'Guilty'} <b>${r.ng}–${12 - r.ng}</b></span>
      </li>`,
    )
    .join('');
  return `<div class="career-end ${won ? 'won' : 'lost'}">
    <header>
      <span class="counsel">${characterSvg('counsel', won ? 'calm' : 'rattled')}</span>
      <div>
        <h1>${won ? 'A distinguished career' : 'Disbarred'}</h1>
        <p>${won ? `Nine cases, ${acq} acquittal${acq === 1 ? '' : 's'}, and your name on a brass plate.` : `The Bar Council has seen enough, after ${run.record.length} case${run.record.length === 1 ? '' : 's'}.`}</p>
      </div>
      <div class="e-score"><b>${run.score}</b><span>points${newBest ? ', a new best' : ''}</span></div>
    </header>
    <ol class="e-record">${lines}</ol>
    <p class="e-foot">${run.stats.ng} jurors swayed in all${run.stats.objections ? `, ${run.stats.objections} objection${run.stats.objections === 1 ? '' : 's'} sustained` : ''}${newLaw ? `. ${newLaw} new charge${newLaw === 1 ? '' : 's'} for your case law (${meta.caseLaw.length} now)` : ''}.</p>
    <div class="e-actions">
      <button class="btn primary" data-action="new">${run.daily ? 'Start a career' : 'Another career'} <kbd>Enter</kbd></button>
      <button class="btn" data-action="title">Title</button>
    </div>
  </div>`;
}

// ── modals ──────────────────────────────────────────────────────────────────
export function helpHTML() {
  return `<h2>How to play</h2>
  <p>You defend a client before a jury of twelve. Play cards to raise <b class="s-doubt">doubt</b>. A juror whose meter is full is <b>swayed</b> and votes Not guilty. Seven votes acquit.</p>
  <ul>
    <li>Each day you have <b>3 Time</b> and a hand of five. Click a card, then a juror. Numbers on the jurors show what it would do.</li>
    <li>Jurors <b>like</b> a suit (doubled) and some <b>dislike</b> one (halved). The icons under each face say which. Tap a juror to read them.</li>
    <li>At the end of each day the prosecution's announced argument lands and takes doubt away. Red marks show who it will hit. <b>Rebuttal</b> lowers it; <b>Resolve</b> shields one juror; <b>Objection!</b> strikes it out.</li>
    <li>Day five is your closing: the prosecution rests, you have the last word, and the jury votes.</li>
    <li>Every Guilty vote costs a point of <b>reputation</b>, a conviction 3 more. At zero you're disbarred.</li>
    <li>Between cases, pick a card, then spend fees in Chambers. Nine cases in three courts; each court ends with a big case and a twist you can see coming.</li>
  </ul>
  <p class="keys"><kbd>1</kbd>–<kbd>9</kbd> pick a card. <kbd>Q</kbd> <kbd>W</kbd> <kbd>E</kbd> <kbd>R</kbd> <kbd>T</kbd> <kbd>Y</kbd> and <kbd>A</kbd> <kbd>S</kbd> <kbd>D</kbd> <kbd>F</kbd> <kbd>G</kbd> <kbd>H</kbd> pick a juror (the jury box is laid out like your keyboard). <kbd>Enter</kbd> ends the day. <kbd>Esc</kbd> cancels.</p>
  <button class="btn primary" data-action="close-modal">Back to court</button>`;
}

export function deckHTML(run, { mode = 'view', pile = null } = {}) {
  let cards;
  let title;
  if (pile && run.trial) {
    const list = pile === 'draw' ? [...run.trial.draw].sort((a, b) => a.id.localeCompare(b.id)) : run.trial.discard;
    cards = list.map((c) => ({ ...c }));
    title = pile === 'draw' ? `Draw pile (${cards.length}), in no particular order` : `Discard pile (${cards.length})`;
  } else {
    cards = run.deck.map((c, k) => ({ ...c, k }));
    title = mode === 'strike' ? 'Strike which card?' : mode === 'upgrade' ? 'Rehearse which card?' : `Your deck (${cards.length})`;
  }
  const grid = cards
    .map((c, n) => {
      if (mode === 'upgrade' && c.up) return '';
      const id = c.id;
      const up = mode === 'upgrade' ? true : c.up;
      return bigCardHTML(id, up, { action: mode === 'view' ? 'noop' : `deck-${mode}`, i: c.k ?? n });
    })
    .join('');
  return `<h2>${esc(title)}</h2>${mode === 'upgrade' ? '<p>Shown upgraded.</p>' : ''}<div class="deck-grid">${grid || '<p>Empty.</p>'}</div>
  <button class="btn ${mode === 'view' ? 'primary' : ''}" data-action="close-modal">${mode === 'view' ? 'Close' : 'Cancel'}</button>`;
}

export function caseLawHTML(meta) {
  const all = [...D.CHARGES, ...D.BOSS_CHARGES];
  return `<h2>Case law</h2><p>Every charge you've beaten, across all your careers.</p>
  <ul class="law">${all.map((c) => `<li class="${meta.caseLaw.includes(c) ? 'won' : ''}">${meta.caseLaw.includes(c) ? esc(c) : '…'}</li>`).join('')}</ul>
  <button class="btn primary" data-action="close-modal">Close</button>`;
}
