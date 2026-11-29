// HTML for the versus screens. Pure functions of a masked view (versus.viewFor) and the UI state.
import * as D from './data.js';
import * as V from './versus.js';
import { cardLines, cardFace } from './text.js';
import { characterSvg, defendantSvg, suitIcon } from './art.js';
import { esc, tally, reachGlyph, shieldIcon, JUROR_KEYS } from './view.js';

const icon = (suit) => `<span class="ic ic-${suit}" aria-hidden="true">${suitIcon(suit)}</span>`;
const SIDE = { defence: 'Defence', prosecution: 'Prosecution' };
export const sideClass = (side) => (side === 'defence' ? 'side-d' : 'side-p');
const portraitFor = (side) => (side === 'defence' ? 'counsel' : 'crane');

/** Card text in versus terms: doubt is a pull, and Objection and Cross-Examination work on the rival. */
export const vsLines = (def) =>
  cardLines(def).map((l) =>
    l
      .replace(/doubt/g, 'pull')
      .replace("Strike out today's argument.", "Strikes out your rival's costliest card today.")
      .replace(/Arguments are (\d+) weaker for the rest of the trial\./, '+$1 Rebuttal every later day.'),
  );

export function who(v, seat, vu) {
  if (vu.mode === 'pass') return `Player ${seat + 1}`;
  if (vu.mode === 'bot') return seat === v.you ? 'You' : 'The computer';
  return seat === v.you ? 'You' : 'Your rival';
}

/** A juror's face follows their lean: towards Not guilty they warm, towards Guilty they harden. */
export function vMood(jr) {
  const r = jr.L / jr.t;
  if (r >= 0.5) return 'swayed';
  if (r > -0.2) return 'thinking';
  if (r > -0.6) return 'stern';
  return 'guilty';
}
const artSpan = (cls, jr, mood = vMood(jr)) => `<span class="${cls}" data-art="${jr.look}:${mood}"></span>`;

/** Two-sided meter: red pips to the left of centre (Guilty), blue to the right (Not guilty). */
export function vMeter(jr, ghost = 0) {
  let left = '';
  let right = '';
  const ghostL = Math.max(-jr.t, Math.min(jr.t, jr.L + ghost));
  for (let k = jr.t; k >= 1; k--) {
    const on = jr.L <= -k;
    const g = !on && ghostL <= -k;
    left += `<i class="${on ? 'on' : ''} ${g ? 'ghost' : ''}"></i>`;
  }
  for (let k = 1; k <= jr.t; k++) {
    const on = jr.L >= k;
    const g = !on && ghostL >= k;
    right += `<i class="${on ? 'on' : ''} ${g ? 'ghost' : ''}"></i>`;
  }
  return `<span class="vmeter" style="--t:${jr.t}"><span class="vm-g">${left}</span><b class="vm-mid"></b><span class="vm-ng">${right}</span></span>`;
}

export function topbarVS(v, vu) {
  const tr = v?.trial;
  let mid = '<div class="tb-case"><b>The Verdict</b><span>versus</span></div>';
  if (v && (tr || (v.phase === 'select' && v.select))) {
    const c = tr ? tr.case : v.select;
    mid = `<div class="tb-case"><b>The People v. ${esc(c.defendant)}</b><span>${esc(c.charge)}</span></div>`;
  }
  const score =
    v && v.phase !== 'over'
      ? `<div class="tb-score" aria-label="Cases won">${[0, 1]
          .map((s) => `<span class="${sideClass(V.sideOf(v, s))}">${esc(who(v, s, vu))} <b>${v.wins[s]}</b></span>`)
          .join('<i>–</i>')}</div>`
      : '';
  const day = tr ? `<div class="tb-day"><span>Case ${v.caseNo + 1}, ${tr.day > V.VS.days ? 'extra day' : tr.day === V.VS.days ? 'closing' : `day ${tr.day}`}</span></div>` : v?.phase === 'select' ? `<div class="tb-day"><span>Case ${v.caseNo + 1}</span></div>` : '';
  return `<div class="tb-home"></div>${mid}${day}${score}
    <div class="tb-tools">
      <button class="tb-btn" data-action="help" aria-label="How to play">?</button>
      <button class="tb-btn" data-action="mute" aria-label="${vu.muted ? 'Sound off' : 'Sound on'}">♪</button>
    </div>`;
}

// ── menu, lobby, curtain ────────────────────────────────────────────────────
export function menuHTML(vu) {
  return `<div class="vs-menu enter">
    <div class="t-card">
      <h1 class="t-logo"><span>The Verdict</span> Versus</h1>
      <p class="t-sub">Defence against Prosecution, one jury. Strike jurors, plan in secret, reveal together. Best of three cases; you switch sides each case.</p>
      <div class="t-actions">
        <button class="btn primary" data-action="vs-bot">Play the computer <kbd>Enter</kbd></button>
        <button class="btn" data-action="vs-pass">Pass and play on this device</button>
        <button class="btn" data-action="vs-host">Open an online room</button>
        <form class="join" data-form="vs-join">
          <label for="vs-code">Have a code?</label>
          <input id="vs-code" name="code" autocomplete="off" autocapitalize="characters" spellcheck="false" maxlength="8" placeholder="ABC123" value="${esc(vu.typed || '')}" />
          <button class="btn small" data-action="vs-join">Join</button>
        </form>
        <button class="btn quiet" data-action="vs-back">Back to the title</button>
      </div>
      <p class="fine">Online rooms are invite-only and connect your two browsers directly, so each of you can see the other's network address. Play with people you know.</p>
    </div>
  </div>`;
}

export function lobbyHTML(vu) {
  const link = vu.link || '';
  return `<div class="vs-lobby enter">
    <div class="t-card">
      <h1>Your room</h1>
      <p class="code" aria-label="Room code">${esc(vu.code)}</p>
      <p>Send your rival this link, or let them scan the code. You'll defend the first case.</p>
      <div class="invite"><input readonly value="${esc(link)}" aria-label="Invite link" /><button class="btn small" data-action="vs-copy">${vu.copied ? 'Copied' : 'Copy'}</button></div>
      <div class="qr" aria-hidden="true">${vu.qr || ''}</div>
      <p class="wait">${vu.netStatus === 'joined' || vu.netStatus === 'back' ? 'Your rival is here.' : 'Waiting for your rival…'}</p>
      <button class="btn quiet" data-action="vs-cancel">Close the room</button>
    </div>
  </div>`;
}

export function joiningHTML(vu) {
  const msg = vu.netStatus?.startsWith('nope')
    ? vu.netStatus === 'nope:version'
      ? 'That room is running a different version of the game. Both of you reload the page and try again.'
      : 'That room already has two counsel.'
    : vu.slow
      ? 'Still connecting. Some networks (offices, universities, some mobile carriers) block direct connections; try another network, or play on one device.'
      : vu.netStatus === 'hostLeft'
        ? 'The host has left the room. Waiting in case they come back…'
        : 'Connecting to the room…';
  return `<div class="vs-lobby enter"><div class="t-card"><h1>Room ${esc(vu.code)}</h1><p class="wait">${esc(msg)}</p><button class="btn quiet" data-action="vs-cancel">Leave</button></div></div>`;
}

export function curtainHTML(v, vu, seat, intro = '') {
  const side = V.sideOf(v, seat);
  return `<div class="curtain ${sideClass(side)} enter">
    <div class="t-card">
      ${intro}
      <span class="cur-face">${characterSvg(portraitFor(side), 'calm')}</span>
      <h1>Hand over to Player ${seat + 1}</h1>
      <p>${SIDE[side]} counsel. Player ${2 - seat}, look away.</p>
      <button class="btn primary" data-action="vs-iam">I'm Player ${seat + 1} <kbd>Enter</kbd></button>
    </div>
  </div>`;
}

// ── jury selection ──────────────────────────────────────────────────────────
export function selectHTML(v, vu) {
  const s = v.select;
  const me = v.you;
  const mySide = V.sideOf(v, me);
  const myTurn = s.turn === me;
  const struck = new Map(s.struck.map((x) => [x.i, x.by]));
  const myStrikes = s.struck.filter((x) => x.by === me).length;
  const cards = s.candidates
    .map((c, i) => {
      const by = struck.get(i);
      const isStruck = by !== undefined;
      const sel = vu.sel === i;
      return `<button class="cand ${isStruck ? 'struck' : ''} ${sel ? 'sel' : ''} ${c.known ? 'noted' : ''}" data-action="vs-cand" data-i="${i}" ${isStruck ? 'disabled' : ''} aria-label="${esc(`${c.name}, ${c.occ}. Likes ${D.SUIT_NAMES[c.likes]}.${c.known ? (c.dislikes ? ` Dislikes ${D.SUIT_NAMES[c.dislikes]}.` : ' Dislikes nothing.') : ''}${c.trait ? ` ${D.TRAITS[c.trait].name}.` : ''} Leans ${c.L > 0 ? 'Not guilty' : c.L < 0 ? 'Guilty' : 'neither way'}.`)}">
        ${artSpan('face', c)}
        <span class="tastes" aria-hidden="true"><span class="like s-${c.likes}">${icon(c.likes)}</span>${c.known && c.dislikes ? `<span class="dislike s-${c.dislikes}">${icon(c.dislikes)}</span>` : ''}</span>
        ${c.known ? `<span class="note" aria-hidden="true" title="From your notes">${c.dislikes ? 'noted' : 'no dislikes'}</span>` : ''}
        ${c.trait ? `<span class="trait" aria-hidden="true"><span class="tf">${D.TRAITS[c.trait].name}</span><span class="tl">${D.TRAITS[c.trait].name[0]}</span></span>` : ''}
        <span class="jname">${esc(c.name)}</span>
        <span class="occ">${esc(c.occ)}</span>
        ${vMeter(c)}
        ${isStruck ? `<span class="strike-mark ${sideClass(V.sideOf(v, by))}">Struck</span>` : ''}
      </button>`;
    })
    .join('');
  const selC = vu.sel !== null ? s.candidates[vu.sel] : null;
  const action = myTurn
    ? selC
      ? `<button class="btn primary" data-action="vs-strike">Strike ${esc(selC.name)} <kbd>Enter</kbd></button>`
      : `<p>Your strike (${myStrikes + 1} of ${V.VS.strikes}). Pick a candidate you don't want on the jury.</p>`
    : `<p class="wait">${esc(who(v, s.turn, vu))} ${vu.mode === 'bot' ? 'is' : 'is'} striking…</p>`;
  return `<div class="select ${sideClass(mySide)}">
    <header class="sel-head">
      <span class="sel-face">${characterSvg(portraitFor(mySide), 'calm')}</span>
      <div>
        <h1>Jury selection</h1>
        <p>You are counsel for the <b class="${sideClass(mySide)}">${SIDE[mySide].toLowerCase()}</b>. Sixteen candidates; each side strikes ${V.VS.strikes} and the first twelve left are sworn in. Your notes (the pinned ones) tell you what some of them dislike; your rival has notes of their own.</p>
      </div>
    </header>
    <div class="cands">${cards}</div>
    <div class="sel-act">${action}</div>
  </div>`;
}

// ── the trial ───────────────────────────────────────────────────────────────
function vJurorHTML(v, j, vu, planned) {
  const jr = v.trial.jurors[j];
  const me = v.you;
  const dir = V.dirOf(v, me);
  const ghost = (planned[j] || 0) * dir;
  const myRes = jr.res[me];
  const theirRes = jr.res[V.other(me)];
  const lean = jr.L > 0 ? 'ng' : jr.L < 0 ? 'g' : 'und';
  const label = `${jr.name}, ${jr.occ}. Leans ${jr.L > 0 ? `Not guilty by ${jr.L}` : jr.L < 0 ? `Guilty by ${-jr.L}` : 'neither way'}, at most ${jr.t}. Likes ${D.SUIT_NAMES[jr.likes]}.${jr.dislikes ? ` Dislikes ${D.SUIT_NAMES[jr.dislikes]}.` : ''}${jr.trait ? ` ${D.TRAITS[jr.trait].name}.` : ''}`;
  return `<button class="juror vj lean-${lean} ${vu.inspect === j ? 'inspected' : ''}" data-action="vs-juror" data-j="${j}" aria-label="${esc(label)}">
    ${artSpan('face', jr)}
    <span class="jkey" aria-hidden="true">${JUROR_KEYS[j].toUpperCase()}</span>
    <span class="tastes" aria-hidden="true"><span class="like s-${jr.likes}">${icon(jr.likes)}</span>${jr.dislikes ? `<span class="dislike s-${jr.dislikes}">${icon(jr.dislikes)}</span>` : ''}</span>
    ${jr.trait ? `<span class="trait" aria-hidden="true"><span class="tf">${D.TRAITS[jr.trait].name}</span><span class="tl">${D.TRAITS[jr.trait].name[0]}</span></span>` : ''}
    ${myRes ? `<span class="resolve mine ${sideClass(V.sideOf(v, me))}" aria-hidden="true">${shieldIcon()}<b>${myRes}</b></span>` : ''}
    ${theirRes ? `<span class="resolve theirs ${sideClass(V.sideOf(v, V.other(me)))}" aria-hidden="true">${shieldIcon()}<b>${theirRes}</b></span>` : ''}
    <span class="jname">${esc(jr.name)}</span>
    ${vMeter(jr, ghost)}
    ${planned[j] ? `<span class="planned ${sideClass(V.sideOf(v, me))}" aria-hidden="true">${dir > 0 ? '+' : '−'}${planned[j]}</span>` : ''}
    <span class="preview" aria-hidden="true"></span>
  </button>`;
}

function vCardHTML(v, inst, i, vu) {
  const def = V.cardDef(inst);
  const f = cardFace(def);
  const lines = vsLines(def);
  const name = V.cardName(v, v.you, inst);
  const ok = V.canPlace(v, v.you, i, V.needsTarget(def) ? 0 : null).ok;
  return `<button class="card s-${def.suit} ${inst.up ? 'up' : ''} ${def.junk ? 'junk' : ''} ${vu.sel === i ? 'sel' : ''} ${ok ? '' : 'dim'} ${vu.dealt?.has(inst.uid) ? 'dealt' : ''}" style="--k:${i}" data-action="vs-card" data-i="${i}" aria-label="${esc(`${name}. Costs ${def.cost}. ${lines.join(' ')}`)}">
    <span class="cost">${def.cost}</span>
    <span class="csuit">${icon(def.suit)}</span>
    <span class="cname">${esc(name)}</span>
    <span class="cbig"><b>${f.big}</b><small>${f.small === 'doubt' ? 'pull' : f.small}</small></span>
    ${def.area ? `<span class="creach">${reachGlyph(def.area)}</span>` : ''}
    <span class="ctext">${lines.map(esc).join(' ')}</span>
    <span class="ckey" aria-hidden="true">${i + 1}</span>
  </button>`;
}

export function plannedPulls(v) {
  const out = {};
  for (const e of v.trial.p[v.you].plan) for (const [j, n] of Object.entries(e.pulls)) out[j] = (out[j] || 0) + n;
  return out;
}

export function trialVS(v, vu) {
  const tr = v.trial;
  const me = v.you;
  const them = V.other(me);
  const P = tr.p[me];
  const R = tr.p[them];
  const mySide = V.sideOf(v, me);
  const theirSide = V.sideOf(v, them);
  const planned = plannedPulls(v);
  const vt = V.votes(tr.jurors);
  const rebut = P.plan.reduce((a, e) => a + e.rebut, 0) + (P.powers.coolhead || 0);
  const selDef = vu.sel !== null && P.hand[vu.sel] ? V.cardDef(P.hand[vu.sel]) : null;
  const objections = P.plan.filter((e) => e.object).length;
  const powers = [];
  if (P.rapport) powers.push(`<span class="chip power">Rapport +${P.rapport}</span>`);
  for (const [k, n] of Object.entries(P.powers)) if (n && k !== 'coolhead') powers.push(`<span class="chip power" title="${esc(D.POWER_TEXT[k]?.(n) || '')}">${esc(D.CARDS[k]?.name || k)}</span>`);
  if (P.twice) powers.push('<span class="chip">Next Rhetoric ×2</span>');
  if (objections) powers.push(`<span class="chip ${sideClass(mySide)}">Objection ready</span>`);
  const rivalPowers = [];
  if (R.rapport) rivalPowers.push(`<span class="chip">Rapport +${R.rapport}</span>`);
  for (const [k, n] of Object.entries(R.powers)) if (n) rivalPowers.push(`<span class="chip" title="${esc(D.POWER_TEXT[k]?.(n) || '')}">${esc(D.CARDS[k]?.name || k)}</span>`);
  const detail = vu.inspect !== null ? inspectVS(v, vu.inspect) : selDef ? selectedVS(v, vu) : tr.hung && tr.day > V.VS.days ? '<p class="coach">The jury is hung, six all. One more day; if it is still tied, the Defence wins.</p>' : vu.coach ? `<p class="coach">${vu.coach}</p>` : `<p>Plan in secret: pick a card, then a juror. Nothing moves until you both lock in.</p>`;
  return `<div class="trial vs ${sideClass(mySide)} ${selDef && V.needsTarget(selDef) ? 'targeting' : ''} ${P.locked ? 'locked' : ''}">
    <aside class="side">
      <section class="rival ${sideClass(theirSide)}" aria-label="Your rival">
        <span class="pros-face">${characterSvg(portraitFor(theirSide), R.locked ? 'calm' : 'argue')}</span>
        <div class="pros-name"><b>${esc(who(v, them, vu))}</b><span>for the ${SIDE[theirSide].toLowerCase()}</span></div>
        <p class="rival-status">${R.locked ? '<b>Locked in.</b> ' : '<b>Planning…</b> '}${R.planCount ? `${R.planCount} card${R.planCount === 1 ? '' : 's'} down` : 'no cards down yet'}${R.locked ? '' : `, ${R.timeLeft} Time left`}.</p>
        <div class="chips">${rivalPowers.join('')}</div>
      </section>
      <section class="me ${sideClass(mySide)}" aria-label="You">
        <div class="me-head"><span class="me-face">${characterSvg(portraitFor(mySide), 'calm')}</span><div><b>${esc(who(v, me, vu))}</b><span>for the ${SIDE[mySide].toLowerCase()}</span></div></div>
        <div class="shield ${rebut ? 'up' : ''}" title="Rebuttal cuts your rival's biggest pulls today">${shieldIcon()}<b>${rebut}</b><span>Rebuttal</span></div>
        <div class="chips">${powers.join('')}</div>
      </section>
      <div class="piles">
        <span class="pile static"><b>${P.drawCount}</b><span>draw</span></span>
        <span class="pile static"><b>${P.discard.length}</b><span>discard</span></span>
      </div>
    </aside>
    <section class="box" aria-label="The jury">
      <div class="box-head">
        <div class="votes vs-votes"><span class="vlabel g">Guilty <b>${vt.g}</b></span>${tally(vt.g, 7, 'red')}<span class="vsep">·</span>${tally(vt.ng, 7, 'blue')}<span class="vlabel ng"><b>${vt.ng}</b> Not guilty</span></div>
      </div>
      <div class="jury">${tr.jurors.map((_, j) => vJurorHTML(v, j, vu, planned)).join('')}</div>
      <div class="rail" aria-hidden="true"></div>
    </section>
    <section class="desk" aria-label="Your hand">
      <div class="detail" id="detail">${detail}</div>
      <div class="hand-row">
        <div class="hand">${P.locked ? `<p class="locked-msg">Locked in. ${R.locked ? 'Revealing…' : `Waiting for ${esc(who(v, them, vu).toLowerCase())}…`}</p>` : P.hand.map((inst, i) => vCardHTML(v, inst, i, vu)).join('')}</div>
        <div class="controls">
          <div class="time" aria-label="${P.time} Time left"><span>Time</span>${Array.from({ length: Math.max(P.time, V.VS.time) }, (_, k) => `<i class="${k < P.time ? 'on' : ''}"></i>`).join('')}</div>
          <button class="btn end primary" data-action="vs-lock" ${P.locked ? 'disabled' : ''}>${P.locked ? 'Locked in' : 'Lock in'} <kbd>Enter</kbd></button>
        </div>
      </div>
    </section>
  </div>`;
}

function selectedVS(v, vu) {
  const P = v.trial.p[v.you];
  const inst = P.hand[vu.sel];
  const def = V.cardDef(inst);
  const chk = V.canPlace(v, v.you, vu.sel, V.needsTarget(def) ? 0 : null);
  const how = !chk.ok ? `<span class="nope">${esc(chk.why)}.</span>` : V.needsTarget(def) ? '<span class="how">Pick a juror.</span>' : `<button class="btn small primary" data-action="vs-playsel">Play it <kbd>${vu.sel + 1}</kbd></button>`;
  const text = vsLines(def).join(' ');
  return `<p><b class="s-${def.suit}">${esc(V.cardName(v, v.you, inst))}</b> ${esc(text)} ${how}</p>`;
}

function inspectVS(v, j) {
  const jr = v.trial.jurors[j];
  return `<p><b>${esc(jr.name)}</b>, ${esc(jr.occ)}. Likes <b class="s-${jr.likes}">${D.SUIT_NAMES[jr.likes]}</b> (doubled)${jr.dislikes ? `, dislikes <b class="s-${jr.dislikes}">${D.SUIT_NAMES[jr.dislikes]}</b> (halved)` : jr.known?.[v.you] ? ', dislikes nothing' : ', other tastes unknown'}. ${jr.trait ? `<b>${D.TRAITS[jr.trait].name}.</b> ` : ''}Leans ${jr.L > 0 ? `Not guilty by ${jr.L}` : jr.L < 0 ? `Guilty by ${-jr.L}` : 'neither way'}, at most ${jr.t} either way.</p>`;
}

// ── the reveal ──────────────────────────────────────────────────────────────
export function revealHTML(v, vu) {
  const r = v.reveal;
  const tr = v.trial;
  const rows = [0, 1]
    .map((s) => {
      const side = V.sideOf(v, s);
      const list = r.plans[s].length
        ? r.plans[s]
            .map((e) => {
              const def = V.cardDef(e);
              const name = side === 'prosecution' ? V.PNAMES[e.id] || def.name : D.CARDS[e.id].name;
              const target = e.target !== null && e.target !== undefined ? ` on ${esc(tr.jurors[e.target].name)}` : '';
              return `<li class="rv-card s-${def.suit} ${e.struck ? 'struck' : ''}">${icon(def.suit)}<b>${esc(name)}${e.up ? '+' : ''}</b>${target}${e.struck ? ' <em>struck out</em>' : ''}</li>`;
            })
            .join('')
        : '<li class="rv-none">Played nothing.</li>';
      return `<div class="rv-side ${sideClass(side)}"><h2>${esc(who(v, s, vu))} <span>${SIDE[side]}</span></h2><ul>${list}</ul>${r.rebutted[s] ? `<p class="rv-reb">Rebutted ${r.rebutted[s]}.</p>` : ''}</div>`;
    })
    .join('');
  const moved = tr.jurors
    .map((jr, j) => {
      const d = r.after[j] - r.before[j];
      return `<div class="rv-j ${d > 0 ? 'up' : d < 0 ? 'down' : ''}" style="--k:${j}">
        ${artSpan('face', jr)}
        <span class="jname">${esc(jr.name)}</span>
        ${vMeter(jr)}
        ${d ? `<span class="rv-d">${d > 0 ? '+' : '−'}${Math.abs(d)}</span>` : ''}
      </div>`;
    })
    .join('');
  const vt = V.votes(tr.jurors);
  return `<div class="reveal enter">
    <h1>Day ${r.day}, revealed</h1>
    <div class="rv-sides">${rows}</div>
    <div class="rv-jury">${moved}</div>
    <p class="rv-score"><span class="side-p">Guilty ${vt.g}</span> · <span class="side-d">Not guilty ${vt.ng}</span>${vt.undecided ? ` · ${vt.undecided} undecided` : ''}</p>
    <button class="btn primary" data-action="vs-next">${v.phase === 'verdict' ? 'Hear the verdict' : tr.hung && tr.day > V.VS.days && r.day === V.VS.days ? 'The jury is hung: one more day' : 'Next day'} <kbd>Enter</kbd></button>
  </div>`;
}

// ── verdict ─────────────────────────────────────────────────────────────────
export function verdictVS(v, vu, jury) {
  const vd = v.verdict;
  const shown = vu.shown ?? 12;
  const order = vd.order.slice(0, shown);
  let ng = 0;
  let g = 0;
  for (const j of order) vd.votes[j] > 0 ? ng++ : vd.votes[j] < 0 ? g++ : 0;
  const done = shown >= 12;
  const winnerSide = vd.acquitted ? 'defence' : 'prosecution';
  const youWon = vd.winner === v.you;
  const jurors = jury
    .map((jr, j) => {
      const k = order.indexOf(j);
      const said = k >= 0;
      const vote = vd.votes[j];
      const word = vote > 0 ? 'Not guilty' : vote < 0 ? 'Guilty' : 'Undecided';
      return `<div class="v-juror ${said ? (vote > 0 ? 'ng stand' : vote < 0 ? 'g stand' : 'und stand') : ''}">
        ${artSpan('face', jr, said ? (vote > 0 ? 'swayed' : vote < 0 ? 'guilty' : 'thinking') : vMood(jr))}
        <span class="jname">${esc(jr.name)}</span>
        ${said ? `<span class="said">${word}</span>` : ''}
      </div>`;
    })
    .join('');
  const waiting = vu.mode === 'host' || vu.mode === 'guest' ? vu.continued : false;
  const over = v.wins[vd.winner] + 1 >= V.VS.wins;
  return `<div class="verdict vs ${done ? 'done' : ''}">
    <h1 class="v-title">The verdict</h1>
    <div class="v-jury">${jurors}</div>
    <div class="v-board">
      <div class="v-col ng"><span>Not guilty</span>${tally(ng, 7, 'blue')}<b>${ng}</b></div>
      <span class="v-defendant">${defendantSvg(v.trial.case.defSeed, done ? (vd.acquitted ? 'relieved' : 'despair') : 'worried')}</span>
      <div class="v-col g"><span>Guilty</span>${tally(g, 7, 'red')}<b>${g}</b></div>
    </div>
    ${done ? `<div class="v-stamp ${vd.acquitted ? 'ng' : 'g'}">${vd.acquitted ? 'Not guilty' : 'Guilty'}</div>` : ''}
    ${
      done
        ? `<div class="v-sum enter">
      <p class="v-line">${vd.acquitted ? 'Not guilty' : 'Guilty'}, ${Math.max(vd.ng, vd.g)} to ${Math.min(vd.ng, vd.g)}${vd.undecided ? ` with ${vd.undecided} undecided` : ''}. ${vu.mode === 'pass' ? `Player ${vd.winner + 1} wins the case` : youWon ? 'You win the case' : `${esc(who(v, vd.winner, vu))} wins the case`}.</p>
      <p class="v-close">Cases: ${[0, 1].map((s) => `${esc(who(v, s, vu))} ${v.wins[s] + (s === vd.winner ? 1 : 0)}`).join(', ')}. First to ${V.VS.wins}.</p>
      ${vd.hung && vd.ng === vd.g ? '<p class="v-close">Still tied after the extra day: the benefit of the doubt goes to the Defence.</p>' : ''}
      <button class="btn primary" data-action="vs-continue" ${waiting ? 'disabled' : ''}>${waiting ? 'Waiting for your rival…' : over ? 'See the result' : 'On to the next case'} <kbd>Enter</kbd></button>
    </div>`
        : '<p class="v-skip">Click to hurry the foreperson along</p>'
    }
  </div>`;
}

// ── market ──────────────────────────────────────────────────────────────────
function mCardHTML(v, id, i, by, vu) {
  const def = V.cardDef({ id, up: false });
  const f = cardFace(def);
  const taken = by !== null;
  return `<button class="card big s-${def.suit} ${taken ? 'sold' : ''}" data-action="vs-pick" data-i="${i}" ${taken ? 'disabled' : ''} aria-label="${esc(`${def.name}. Costs ${def.cost}. ${cardLines(def).join(' ')}`)}">
    <span class="cost">${def.cost}</span><span class="csuit">${icon(def.suit)}</span>
    <span class="cname">${esc(def.name)}</span>
    <span class="cbig"><b>${f.big}</b><small>${f.small === 'doubt' ? 'pull' : f.small}</small></span>
    ${def.area ? `<span class="creach">${reachGlyph(def.area)}</span>` : ''}
    <span class="ctext">${vsLines(def).map(esc).join(' ')}</span>
    <span class="rarity r-${def.rarity}">${def.rarity}</span>
    ${taken ? `<span class="price">${esc(who(v, by, vu))}</span>` : ''}
  </button>`;
}

export function marketVS(v, vu) {
  const mk = v.market;
  const me = v.you;
  const picking = mk.turn !== null;
  const myTurn = mk.turn === me;
  const deck = v.decks[me]
    .map((c, k) => {
      const def = V.cardDef(c);
      return `<button class="mini-card s-${def.suit} ${vu.strikeSel === k ? 'sel' : ''}" data-action="vs-dstrike" data-i="${k}" ${mk.done[me] || picking ? 'disabled' : ''}>${icon(def.suit)}<b>${esc(def.name)}${c.up ? '+' : ''}</b></button>`;
    })
    .join('');
  const last = v.record[v.record.length - 1];
  return `<div class="market">
    <h1>Between cases <span>${esc(who(v, last.winner, vu))} won case ${v.record.length}. ${v.wins.join('–')} in cases.</span></h1>
    <h2>${picking ? (myTurn ? `${vu.mode === 'pass' ? `Player ${me + 1}, your` : 'Your'} pick: take a card for your deck` : `${esc(who(v, mk.turn, vu))} is picking…`) : 'The draft is done.'}</h2>
    <div class="offer">${mk.cards.map((c, i) => mCardHTML(v, c.id, i, c.by, vu)).join('')}</div>
    <h2>${mk.done[me] ? (mk.done[V.other(me)] ? 'Next case…' : `Waiting for ${esc(who(v, V.other(me), vu).toLowerCase())}…`) : picking ? 'Then strike one card from your deck, if you like' : 'Strike one card from your deck, if you like'}</h2>
    <div class="mini-deck">${deck}</div>
    ${!picking && !mk.done[me] ? `<div class="e-actions">${vu.strikeSel !== null && vu.strikeSel !== undefined ? `<button class="btn primary" data-action="vs-dstrike-go">Strike it</button>` : ''}<button class="btn ${vu.strikeSel === null || vu.strikeSel === undefined ? 'primary' : ''}" data-action="vs-dkeep">Keep my deck <kbd>Enter</kbd></button></div>` : ''}
  </div>`;
}

// ── match over ──────────────────────────────────────────────────────────────
export function overVS(v, vu) {
  const winner = v.wins[0] > v.wins[1] ? 0 : 1;
  const youWon = winner === v.you;
  const title = vu.mode === 'pass' ? `Player ${winner + 1} wins the match` : youWon ? 'You win the match' : `${who(v, winner, vu)} wins the match`;
  const lines = v.record
    .map(
      (r, k) => `<li class="${r.acquitted ? 'ng' : 'g'}">
        <span class="e-face">${defendantSvg(r.defSeed, r.acquitted ? 'relieved' : 'despair')}</span>
        <span class="e-case"><b>Case ${k + 1}: The People v. ${esc(r.defendant)}</b><span>${esc(r.charge)}. ${esc(who(v, r.defSeat, vu))} defended.</span></span>
        <span class="e-v">${r.acquitted ? 'Not guilty' : 'Guilty'} <b>${r.ng}–${r.g}</b></span>
      </li>`,
    )
    .join('');
  const again = vu.again;
  return `<div class="career-end ${youWon || vu.mode === 'pass' ? 'won' : 'lost'}">
    <header>
      <span class="counsel">${characterSvg(youWon || vu.mode === 'pass' ? 'counsel' : 'crane', youWon ? 'calm' : 'argue')}</span>
      <div><h1>${esc(title)}</h1><p>${v.wins[winner]} cases to ${v.wins[1 - winner]}.</p></div>
    </header>
    <ol class="e-record">${lines}</ol>
    <div class="e-actions">
      <button class="btn primary" data-action="vs-rematch" ${again ? 'disabled' : ''}>${again ? 'Waiting for your rival…' : 'Rematch'} <kbd>Enter</kbd></button>
      <button class="btn" data-action="vs-leave">Title</button>
    </div>
  </div>`;
}

export function helpVS() {
  return `<h2>Versus</h2>
  <p>One of you defends, the other prosecutes, and you swap sides each case. Best of three.</p>
  <ul>
    <li><b>Jury selection.</b> Sixteen candidates; each side strikes two, the Defence first. Pinned candidates are in your notes: you know what they dislike. Your rival has different notes.</li>
    <li><b>The trial.</b> Five days. Each day you both get 3 Time and five cards and play them in secret onto jurors. Nothing moves until you both lock in; then both plans are revealed and every juror moves by the difference.</li>
    <li>Each juror leans from Guilty (red, left) to Not guilty (blue, right), up to their limit. Likes double your pull, dislikes halve it.</li>
    <li><b>Rebuttal</b> cuts your rival's biggest pulls that day. <b>Resolve</b> on a juror absorbs your rival's pull there and stays. <b>Objection!</b> strikes out your rival's costliest card that day: play it when you expect something big.</li>
    <li><b>The verdict.</b> After day five each juror votes the way they lean. More votes win. A tie hangs the jury: one more day, and if it is still tied, the Defence wins.</li>
    <li><b>Between cases</b> you take turns drafting six cards (the loser of the case picks first), then each may strike one card from their deck.</li>
  </ul>
  <button class="btn primary" data-action="close-modal">Back to court</button>`;
}
