import { homeLink, markReady, recordBest, recordPlay, reducedMotion, store, onHidden } from '../../../shared/arcade.js';
import { dailySeed } from '../../../shared/rng.js';
import { floatText, shake } from '../../../shared/juice.js';
import * as D from './data.js';
import * as E from './engine.js';
import * as B from './bot.js';
import * as V from './view.js';
import { S, sfx } from './audio.js';
import { createVersus } from './vui.js';
import { helpVS } from './vview.js';

const SLUG = 'the-verdict';
const saved = store(SLUG);
const $ = (s, r = document) => r.querySelector(s);
const screenEl = $('#screen');
const topbar = $('#topbar');
const overlayRoot = $('#overlay-root');
const fxRoot = $('#fx-root');
const statusEl = $('#status');

let run = null;
const ui = {
  mode: 'solo', // solo | versus
  screen: 'title', // title | game (the run's phase decides) | end
  sel: null,
  hover: null,
  inspect: null,
  flash: null,
  dealt: null,
  busy: false,
  skip: false,
  skipAll: false,
  modal: null,
  speaking: false,
  rattled: false,
  struck: false,
  verdict: null,
  itemPick: null,
  coach: null,
  endInfo: null,
  muted: false,
};
const meta = Object.assign({ v: 1, careers: 0, wins: 0, best: 0, caseLaw: [], daily: null, coached: false }, saved.get('meta', {}));
const saveMeta = () => saved.set('meta', meta);
ui.muted = sfx.muted ?? saved.get('muted', false);

// ── timing ──────────────────────────────────────────────────────────────────
const fast = () => ui.skip || ui.skipAll || reducedMotion();
const wait = (ms) => new Promise((r) => (fast() ? r() : setTimeout(r, ms)));

// ── persistence ─────────────────────────────────────────────────────────────
const saveKey = () => (run?.daily ? 'daily' : 'run');
function save() {
  if (!run) return;
  if (run.phase === 'over' || run.phase === 'won') saved.remove(saveKey());
  else saved.set(saveKey(), run);
}
const todayKey = () => dailySeed();

// ── rendering ───────────────────────────────────────────────────────────────
function renderTopbar() {
  topbar.innerHTML = ui.mode === 'versus' ? vs.topbar() : V.topbarHTML(run, ui);
  homeLink({ parent: topbar.querySelector('.tb-home') });
}

function render() {
  renderTopbar();
  let html = '';
  if (ui.mode === 'versus') html = vs.html();
  else if (ui.screen === 'title' || !run) {
    const hasSave = !!E.restore(saved.get('run'));
    const d = meta.daily && meta.daily.date === todayKey() && meta.daily.done ? meta.daily : null;
    html = V.titleHTML(meta, { hasSave, dailyDone: !!d, dailyScore: d?.score });
  } else if (ui.screen === 'end') html = V.endHTML(run, meta, ui.endInfo || {});
  else if (run.phase === 'docket') html = V.docketHTML(run);
  else if (run.phase === 'trial') html = V.trialHTML(run, ui);
  else if (run.phase === 'verdict') html = V.verdictHTML(run, ui);
  else if (run.phase === 'reward') html = V.rewardHTML(run, ui);
  else if (run.phase === 'chambers') html = V.chambersHTML(run);
  const keep = new Map();
  for (const el of screenEl.querySelectorAll('[data-art]')) if (!keep.has(el.dataset.art)) keep.set(el.dataset.art, el.firstElementChild);
  screenEl.innerHTML = html;
  for (const el of screenEl.querySelectorAll('[data-art]')) {
    const k = el.dataset.art;
    const old = keep.get(k);
    if (old) {
      el.append(old);
      keep.delete(k);
    } else el.innerHTML = V.artFor(k);
  }
  screenEl.dataset.screen = ui.mode === 'versus' ? `vs-${vs.view()?.phase || vs.VU.screen}` : ui.screen === 'game' && run ? run.phase : ui.screen;
  ui.flash = null;
  ui.dealt = null;
  if (ui.mode === 'versus') vs.updatePreview();
  else if (run?.phase === 'trial') updatePreview();
  renderModal();
}

function renderModal() {
  if (!ui.modal) {
    overlayRoot.innerHTML = '';
    return;
  }
  let body = '';
  if (ui.modal.kind === 'help') body = ui.mode === 'versus' ? helpVS() : V.helpHTML();
  else if (ui.modal.kind === 'deck') body = V.deckHTML(run, ui.modal);
  else if (ui.modal.kind === 'caselaw') body = V.caseLawHTML(meta);
  overlayRoot.innerHTML = `<div class="modal-back" data-action="close-modal"></div><div class="modal ${ui.modal.kind}" role="dialog" aria-modal="true">${body}</div>`;
  overlayRoot.querySelector('.modal .btn.primary, .modal button')?.focus({ preventScroll: true });
}

function announce(msg) {
  statusEl.textContent = msg;
}

// ── previews (in place, no re-render) ───────────────────────────────────────
function previewGains(i, target) {
  const c = structuredClone(run);
  const res = E.play(c, i, target);
  if (!res.ok) return null;
  const gains = {};
  for (const e of res.events) if (e.type === 'doubt' && e.n > 0) gains[e.j] = (gains[e.j] || 0) + e.n;
  const swayed = new Set(res.events.filter((e) => e.type === 'swayed').map((e) => e.j));
  return { gains, swayed, votes: E.votesOf(c.trial.jurors) };
}

function updatePreview() {
  const tr = run?.trial;
  if (!tr) return;
  const els = screenEl.querySelectorAll('.juror');
  let p = null;
  if (ui.sel !== null && tr.hand[ui.sel]) {
    const def = E.cardDef(tr.hand[ui.sel]);
    const random = def.area === 'random3';
    if (E.needsTarget(def)) {
      if (ui.hover !== null) p = previewGains(ui.sel, ui.hover);
    } else if (!random) p = previewGains(ui.sel, null);
    screenEl.querySelector('.trial')?.classList.toggle('targeting', E.needsTarget(def));
  }
  els.forEach((el, j) => {
    const pv = el.querySelector('.preview');
    const g = p?.gains[j];
    pv.textContent = g ? `+${g}` : '';
    el.classList.toggle('pv', !!g);
    el.classList.toggle('pv-sway', !!p?.swayed.has(j));
    el.classList.toggle('hovered', ui.hover === j && ui.sel !== null);
  });
}

// ── actions ─────────────────────────────────────────────────────────────────
function startRun(seed, daily = false) {
  run = E.newRun(seed, { daily });
  ui.screen = 'game';
  ui.sel = null;
  ui.inspect = null;
  ui.endInfo = null;
  recordPlay(SLUG);
  meta.careers++;
  if (daily) meta.daily = { date: todayKey(), done: false, score: 0 };
  saveMeta();
  save();
  render();
}

function newCareer() {
  const seed = `c-${Date.now().toString(36)}-${Math.floor(Math.random() * 1e6).toString(36)}`;
  saved.remove('run');
  startRun(seed, false);
}

function dailyCareer() {
  const existing = E.restore(saved.get('daily'));
  if (existing && existing.seed === `daily-${todayKey()}`) {
    run = existing;
    ui.screen = 'game';
    render();
    return;
  }
  startRun(`daily-${todayKey()}`, true);
}

function continueCareer() {
  const r = E.restore(saved.get('run'));
  if (!r) return newCareer();
  run = r;
  ui.screen = run.phase === 'over' || run.phase === 'won' ? 'end' : 'game';
  ui.verdict = run.phase === 'verdict' ? { shown: 12 } : null;
  render();
}

async function takeCase(i) {
  if (ui.busy) return;
  const res = E.chooseCase(run, i);
  if (!res.ok) return;
  S.gavel();
  ui.sel = null;
  ui.inspect = null;
  ui.rattled = false;
  ui.struck = false;
  ui.dealt = new Set(run.trial.hand.map((c) => c.uid));
  if (!meta.coached) ui.coach = coachLine();
  save();
  render();
}

function coachLine() {
  return 'Your first trial. Pick a card, then click a juror: the blue numbers show the doubt it would add. A full meter means they vote Not guilty. Seven acquits.';
}

function selectCard(i) {
  const tr = run.trial;
  if (!tr.hand[i]) return;
  ui.inspect = null;
  if (ui.sel === i) {
    const def = E.cardDef(tr.hand[i]);
    if (!E.needsTarget(def)) return playCard(i, null);
    ui.sel = null;
  } else {
    ui.sel = i;
    S.pick();
  }
  render();
}

function clickJuror(j) {
  const tr = run.trial;
  if (ui.sel !== null && tr.hand[ui.sel]) {
    const def = E.cardDef(tr.hand[ui.sel]);
    if (E.needsTarget(def)) return playCard(ui.sel, j);
  }
  ui.sel = null;
  ui.inspect = ui.inspect === j ? null : j;
  render();
}

async function playCard(i, target) {
  if (ui.busy || run?.phase !== 'trial') return;
  const tr = run.trial;
  const chk = E.canPlay(run, i, target);
  if (!chk.ok) {
    S.bad();
    flashDetail(chk.why);
    return;
  }
  const beforeHand = new Set(tr.hand.map((c) => c.uid));
  const def = chk.def;
  const res = E.play(run, i, target);
  if (!meta.coached && ui.coach) {
    const pros = D.PROSECUTORS[tr.case.prosecutor].name;
    ui.coach =
      tr.intents.length && tr.day < E.T.days
        ? `Red badges show what ${pros}'s argument will take away tonight. Rebuttal lowers it. When you're done, end the day.`
        : null;
  }
  ui.sel = null;
  ui.hover = target;
  ui.flash = {};
  for (const e of res.events) {
    if (e.type === 'doubt' && e.n > 0) (ui.flash[e.j] ||= {}).gain = ((ui.flash[e.j] || {}).gain || 0) + e.n;
    if (e.type === 'swayed') (ui.flash[e.j] ||= {}).swayed = true;
  }
  ui.dealt = new Set(run.trial.hand.filter((c) => !beforeHand.has(c.uid)).map((c) => c.uid));
  S.play();
  save();
  render();
  playEffects(res.events, def);
  if (run.trial && E.votesOf(run.trial.jurors) >= run.trial.case.need && !meta.toldSeven) {
    meta.toldSeven = true;
    saveMeta();
  }
}

function jurorEl(j) {
  return screenEl.querySelectorAll('.juror')[j];
}

function playEffects(events, def) {
  let k = 0;
  let sw = 0;
  for (const e of events) {
    if (e.type === 'doubt' && e.n > 0) {
      const el = jurorEl(e.j);
      const jr = run.trial?.jurors[e.j];
      if (el && jr) floatText(el.querySelector('.meter') || el, `+${e.n}`, { className: 'fx-doubt' });
      S.doubt(jr ? jr.d / jr.t : 0, k++);
    } else if (e.type === 'swayed') {
      S.swayed(sw++);
    } else if (e.type === 'rebut') {
      const el = $('.shield');
      if (el) floatText(el, `+${e.n}`, { className: 'fx-rebut' });
      S.rebut();
    } else if (e.type === 'resolve') {
      if (k === 0) S.resolve();
    } else if (e.type === 'objection') {
      objectionMoment();
    } else if (e.type === 'power') {
      S.power();
    } else if (e.type === 'time') {
      S.coin();
    } else if (e.type === 'draw') {
      S.draw(k++);
    }
  }
  if (def?.junk) flashDetail('Struck from the record.');
}

async function objectionMoment() {
  S.objection();
  ui.rattled = true;
  const el = document.createElement('div');
  el.className = 'objection-slam';
  el.innerHTML = '<span>Objection!</span><small>Sustained.</small>';
  fxRoot.append(el);
  shake(screenEl, 2.5);
  setTimeout(() => el.remove(), reducedMotion() ? 900 : 1400);
  render();
  setTimeout(() => {
    ui.rattled = false;
    if (run?.phase === 'trial' && !ui.busy) render();
  }, 1600);
}

function flashDetail(msg) {
  const d = $('#detail');
  if (d) d.innerHTML = `<p class="nope">${V.esc(msg)}</p>`;
}

async function endDay() {
  if (ui.busy || run?.phase !== 'trial') return;
  const tr = run.trial;
  ui.busy = true;
  ui.skip = false;
  ui.sel = null;
  ui.inspect = null;
  if (ui.coach) {
    meta.coached = true;
    saveMeta();
    ui.coach = null;
  }
  try {
    const finalDay = tr.day >= E.T.days;
    if (!finalDay && tr.intents.length) {
      // The prosecution speaks, on the board as it stands.
      ui.speaking = true;
      render();
      $('.args')?.classList.add('speaking');
      S.argue(tr.intents[0].s);
      await wait(900);
    }
    const beforeHand = new Set();
    const res = E.endDay(run);
    ui.speaking = false;
    save();
    if (run.phase === 'verdict') {
      await startVerdict();
      return;
    }
    // Show the guilt landing.
    ui.flash = {};
    let hits = 0;
    for (const e of res.events) {
      if (e.type === 'guilt' && e.n > 0) {
        (ui.flash[e.j] ||= {}).lost = ((ui.flash[e.j] || {}).lost || 0) + e.n;
        hits++;
      }
      if (e.type === 'unswayed') (ui.flash[e.j] ||= {}).unswayed = true;
      if (e.type === 'doubt' && e.n > 0) (ui.flash[e.j] ||= {}).gain = ((ui.flash[e.j] || {}).gain || 0) + e.n;
    }
    ui.dealt = new Set(run.trial.hand.map((c) => c.uid).filter((u) => !beforeHand.has(u)));
    render();
    let k = 0;
    for (const e of res.events) {
      if (e.type === 'guilt') {
        const el = jurorEl(e.j);
        if (e.n > 0) {
          if (el) floatText(el.querySelector('.meter') || el, `−${e.n}`, { className: 'fx-guilt' });
          S.guilt(k++);
        } else if (e.absorbed && el) floatText(el, 'held', { className: 'fx-held' });
      } else if (e.type === 'unswayed') S.unswayed(k);
      else if (e.type === 'doubt' && e.n > 0) {
        const el = jurorEl(e.j);
        if (el) floatText(el.querySelector('.meter') || el, `+${e.n}`, { className: 'fx-doubt' });
      } else if (e.type === 'hearsay') {
        // noted in the day banner
      }
    }
    if (hits >= 6) shake(screenEl, 1.4);
    const hearsay = res.events.filter((e) => e.type === 'hearsay').length;
    const drained = res.events.some((e) => e.type === 'drain');
    const last = run.trial.day === E.T.days;
    dayBanner(last ? 'Closing day' : `Day ${run.trial.day}`, [hearsay ? `${hearsay} Hearsay slipped into your deck` : '', drained ? 'Less Time today' : ''].filter(Boolean).join('. '));
    S.day();
    announce(`Day ${run.trial.day}. ${E.votesOf(run.trial.jurors)} jurors swayed.`);
  } finally {
    ui.busy = false;
    ui.skip = false;
  }
}

function dayBanner(title, sub) {
  if (reducedMotion() || ui.skipAll) return;
  const el = document.createElement('div');
  el.className = 'day-banner';
  el.innerHTML = `<b>${V.esc(title)}</b>${sub ? `<small>${V.esc(sub)}</small>` : ''}`;
  fxRoot.append(el);
  setTimeout(() => el.remove(), 1500);
}

// ── the verdict ─────────────────────────────────────────────────────────────
async function startVerdict() {
  ui.verdict = { shown: 0 };
  ui.busy = true;
  render();
  S.murmur(true);
  await wait(1100);
  const v = run.verdict;
  let ng = 0;
  let g = 0;
  for (let k = 0; k < 12; k++) {
    if (run.phase !== 'verdict' || !ui.verdict) break;
    const j = v.order[k];
    const vote = v.votes[j];
    // The heartbeat before the vote that could decide it.
    const couldDecide = (vote ? ng + 1 >= v.need : g + 1 > 12 - v.need) && ng < v.need && g <= 12 - v.need;
    if (couldDecide && !fast()) {
      S.heartbeat();
      await wait(900);
    }
    vote ? ng++ : g++;
    ui.verdict.shown = k + 1;
    render();
    S.vote(vote, vote ? ng - 1 : g - 1);
    const decidedNow = (vote && ng === v.need) || (!vote && g === 13 - v.need);
    if (decidedNow) {
      S.murmur(false);
      v.acquitted ? S.acquitted() : S.convicted();
      shake(screenEl, 2);
      await wait(1500);
    } else await wait(k < 3 ? 650 : 480);
  }
  S.murmur(false);
  ui.verdict.shown = 12;
  ui.busy = false;
  ui.skip = false;
  render();
  announce(run.verdict.acquitted ? `Not guilty, ${run.verdict.ng} to ${12 - run.verdict.ng}.` : `Guilty, ${run.verdict.ng} to ${12 - run.verdict.ng}.`);
}

function closeCase() {
  if (run.phase !== 'verdict' || ui.busy) return;
  const v = run.verdict;
  const charge = run.trial.case.charge;
  E.closeCase(run);
  ui.verdict = null;
  if (v.acquitted && !meta.caseLaw.includes(charge)) {
    meta.caseLaw.push(charge);
    run.newLaw = (run.newLaw || 0) + 1;
  }
  saveMeta();
  if (run.phase === 'over' || run.phase === 'won') finishCareer();
  else {
    ui.itemPick = null;
    save();
    render();
  }
}

function finishCareer() {
  const won = run.phase === 'won';
  if (won) meta.wins++;
  const newBest = run.score > (meta.best || 0);
  if (newBest) meta.best = run.score;
  if (run.daily) meta.daily = { date: todayKey(), done: true, score: run.score };
  saveMeta();
  recordBest(SLUG, run.score, `${run.score} pts`);
  ui.endInfo = { newBest, newLaw: run.newLaw || 0 };
  ui.screen = 'end';
  save();
  render();
}

// ── reward and chambers ─────────────────────────────────────────────────────
function takeReward(card) {
  const r = run.reward;
  if (r.items.length && ui.itemPick === null) {
    flashToast('Pick a souvenir for your briefcase first.');
    return;
  }
  const res = E.takeReward(run, card, r.items.length ? ui.itemPick : null);
  if (!res.ok) return;
  S.play();
  save();
  render();
}

function flashToast(msg) {
  const el = document.createElement('div');
  el.className = 'note-toast';
  el.textContent = msg;
  fxRoot.append(el);
  setTimeout(() => el.remove(), 2200);
}

function shopAction(fn, ...args) {
  const res = fn(run, ...args);
  if (!res.ok) {
    S.bad();
    flashToast(res.why);
    return false;
  }
  S.coin();
  save();
  render();
  return true;
}

// ── input ───────────────────────────────────────────────────────────────────
document.addEventListener('click', (ev) => {
  const t = ev.target.closest('[data-action]');
  if (ui.mode === 'versus' && !ui.modal) {
    if (vs.VU.busy) {
      vs.VU.skip = true;
      return;
    }
    if (t?.tagName === 'BUTTON' && t.form) ev.preventDefault();
    const a = t?.dataset.action;
    if (a && a.startsWith('vs-')) return vs.click(a, t.dataset.i !== undefined ? +t.dataset.i : null, t);
    if (!t) {
      if (vs.VU.sel !== null || vs.VU.inspect !== null) {
        if (!ev.target.closest('.card, .juror, .detail, .cand, .sel-act')) {
          vs.VU.sel = null;
          vs.VU.inspect = null;
          render();
        }
      }
      return;
    }
  }
  if (ui.busy && run?.phase === 'verdict') {
    ui.skip = true;
    return;
  }
  if (ui.busy) {
    ui.skip = true;
    return;
  }
  if (!t) {
    if (run?.phase === 'trial' && (ui.sel !== null || ui.inspect !== null) && !ev.target.closest('.card, .juror, .detail')) {
      ui.sel = null;
      ui.inspect = null;
      render();
    }
    return;
  }
  const a = t.dataset.action;
  const i = t.dataset.i !== undefined ? +t.dataset.i : null;
  act(a, i, t);
});

function act(a, i, t) {
  switch (a) {
    case 'new':
      return newCareer();
    case 'continue':
      return continueCareer();
    case 'daily':
      return dailyCareer();
    case 'title':
      ui.screen = 'title';
      run = null;
      return render();
    case 'versus':
      ui.mode = 'versus';
      vs.open();
      return render();
    case 'help':
      ui.modal = { kind: 'help' };
      return renderModal();
    case 'caselaw':
      ui.modal = { kind: 'caselaw' };
      return renderModal();
    case 'deck':
      ui.modal = { kind: 'deck', mode: 'view' };
      return renderModal();
    case 'pile':
      ui.modal = { kind: 'deck', mode: 'view', pile: t.dataset.pile };
      return renderModal();
    case 'close-modal':
      ui.modal = null;
      return renderModal();
    case 'mute':
      sfx.toggleMute();
      ui.muted = !ui.muted;
      return renderTopbar();
    case 'take':
      return takeCase(i);
    case 'card':
      return selectCard(i);
    case 'playsel':
      return ui.sel !== null && playCard(ui.sel, null);
    case 'juror':
      return clickJuror(+t.dataset.j);
    case 'endday':
      return endDay();
    case 'close-case':
      return closeCase();
    case 'pick-item':
      ui.itemPick = i;
      S.pick();
      return render();
    case 'reward':
      return takeReward(i);
    case 'reward-skip':
      return takeReward(null);
    case 'buy':
      return shopAction(E.buyCard, i);
    case 'buy-item':
      return shopAction(E.buyItem);
    case 'press':
      return shopAction(E.pressConference);
    case 'strike':
      ui.modal = { kind: 'deck', mode: 'strike' };
      return renderModal();
    case 'upgrade':
      ui.modal = { kind: 'deck', mode: 'upgrade' };
      return renderModal();
    case 'deck-strike':
      ui.modal = null;
      return shopAction(E.removeCard, i);
    case 'deck-upgrade':
      ui.modal = null;
      return shopAction(E.upgradeCard, i);
    case 'leave':
      E.leaveChambers(run);
      S.pick();
      save();
      return render();
    default:
  }
}

screenEl.addEventListener('pointerover', (ev) => {
  if (ui.mode === 'versus') {
    const vj = ev.target.closest('.vj');
    if (vj) vs.hover(+vj.dataset.j);
    return;
  }
  const el = ev.target.closest('.juror');
  if (!el || run?.phase !== 'trial') return;
  const j = +el.dataset.j;
  if (ui.hover !== j) {
    ui.hover = j;
    updatePreview();
  }
});
screenEl.addEventListener('pointerleave', () => {
  if (ui.mode === 'versus') return vs.hover(null);
  if (ui.hover !== null) {
    ui.hover = null;
    updatePreview();
  }
});

document.addEventListener('keydown', (ev) => {
  if (ev.metaKey || ev.ctrlKey || ev.altKey) return;
  const k = ev.key.toLowerCase();
  if (ui.modal) {
    if (k === 'escape' || (k === 'enter' && ui.modal.mode !== 'strike' && ui.modal.mode !== 'upgrade')) {
      ui.modal = null;
      renderModal();
      ev.preventDefault();
    }
    return;
  }
  if (ui.mode === 'versus') {
    vs.key(ev);
    return;
  }
  if (ui.busy) {
    if (k === 'enter' || k === ' ' || k === 'escape') {
      ui.skip = true;
      ev.preventDefault();
    }
    return;
  }
  if (ui.screen === 'title') {
    if (k === 'enter') {
      ev.preventDefault();
      saved.get('run') ? continueCareer() : newCareer();
    }
    return;
  }
  if (ui.screen === 'end') {
    if (k === 'enter') {
      ev.preventDefault();
      newCareer();
    }
    return;
  }
  if (!run) return;
  const phase = run.phase;
  if (phase === 'docket') {
    if (/^[1-9]$/.test(k) && run.docket[+k - 1]) takeCase(+k - 1);
    return;
  }
  if (phase === 'verdict' && k === 'enter') {
    ev.preventDefault();
    return closeCase();
  }
  if (phase === 'chambers' && k === 'enter') {
    ev.preventDefault();
    return act('leave');
  }
  if (phase !== 'trial') return;
  if (/^[1-9]$/.test(k)) {
    ev.preventDefault();
    return selectCard(+k - 1);
  }
  const j = V.JUROR_KEYS.indexOf(k);
  if (j >= 0) {
    ev.preventDefault();
    if (ui.sel !== null) {
      const def = E.cardDef(run.trial.hand[ui.sel]);
      if (E.needsTarget(def)) {
        if (ui.hover === j) return playCard(ui.sel, j);
        ui.hover = j; // first press previews, second plays
        updatePreview();
        return;
      }
    }
    return clickJuror(j);
  }
  if (k === ' ' && ui.sel !== null) {
    ev.preventDefault();
    const def = E.cardDef(run.trial.hand[ui.sel]);
    if (!E.needsTarget(def)) return playCard(ui.sel, null);
    if (ui.hover !== null) return playCard(ui.sel, ui.hover);
  }
  if (k === 'enter') {
    ev.preventDefault();
    if (ui.sel !== null && ui.hover !== null && E.needsTarget(E.cardDef(run.trial.hand[ui.sel]))) return playCard(ui.sel, ui.hover);
    return endDay();
  }
  if (k === 'escape') {
    ui.sel = null;
    ui.inspect = null;
    ui.hover = null;
    render();
  }
});

onHidden(() => S.murmur(false));

// ── versus ──────────────────────────────────────────────────────────────────
const vs = createVersus({
  saved,
  meta,
  saveMeta,
  S,
  fxRoot,
  screenEl,
  rerender: () => render(),
  skipAll: () => ui.skipAll,
  onExit() {
    ui.mode = 'solo';
    ui.screen = 'title';
    run = null;
    render();
  },
});
document.addEventListener('submit', (ev) => ev.preventDefault());

// ── boot ────────────────────────────────────────────────────────────────────
if (location.hash.startsWith('#vs-')) {
  ui.mode = 'versus';
  vs.fromHash();
}
render();

// ── debug hooks (used by smoke.mjs and Chrome testing) ──────────────────────
function setHand(ids, time = 3) {
  const tr = run.trial;
  tr.discard.push(...tr.hand);
  tr.hand = ids.map((id) => ({ uid: ++run.uid, id: id.replace('+', ''), up: id.endsWith('+') }));
  tr.time = time;
  ui.sel = null;
  render();
}

markReady({
  vs,
  get state() {
    return ui.mode === 'versus' ? vs.view() : run;
  },
  get run() {
    return run;
  },
  ui,
  meta,
  E,
  newRun(seed = 'debug', daily = false) {
    saved.remove(daily ? 'daily' : 'run');
    startRun(seed, daily);
  },
  takeCase,
  selectCard,
  clickJuror,
  playCard,
  endDay,
  closeCase,
  setHand,
  skipAnimations(on = true) {
    ui.skipAll = on;
  },
  cash(n) {
    run.fees += n;
    render();
  },
  /** Bot plays the current day's cards through the real handlers. */
  async botDay(skill = 1) {
    for (let guard = 0; guard < 30 && run.phase === 'trial'; guard++) {
      const m = B.bestMove(run, { skill });
      if (!m) break;
      await playCard(m.i, m.target);
    }
  },
  /** Sway the first n jurors (state only), then play days out to the verdict through endDay. */
  async forceVerdict(n = 8) {
    const tr = run.trial;
    tr.intents = [];
    while (run.phase === 'trial') {
      tr.intents = [];
      if (tr.day === E.T.days) tr.jurors.forEach((jr, j) => (jr.d = j < n ? jr.t : 0));
      await endDay();
    }
  },
  jumpToCase(idx) {
    // Fast-forward the record (for testing later courts).
    while (run.record.length < idx) run.record.push({ charge: 'skipped', defendant: 'Nobody', defSeed: 1, court: 0, ng: 7, need: 7, acquitted: true });
    run.phase = 'chambers';
    run.shop = { cards: [], item: null };
    E.leaveChambers(run);
    render();
  },
  prepareThumbnail() {
    saved.remove('run');
    ui.skipAll = true;
    run = E.newRun('thumb-7');
    ui.screen = 'game';
    E.chooseCase(run, 0);
    const tr = run.trial;
    const plan = [[0, 'fact'], [3, 'witness'], [8, 'fact'], [10, 'reason']];
    tr.jurors.forEach((jr, j) => {
      jr.d = Math.min(jr.t, [5, 3, 1, 6, 6, 2, 0, 4, 7, 2, 1, 3][j]);
    });
    tr.jurors[4].resolve = 2;
    tr.rebuttal = 4;
    tr.hand = ['physical', 'expert', 'objection', 'plea', 'fact'].map((id) => ({ uid: ++run.uid, id, up: false }));
    tr.time = 3;
    void plan;
    ui.sel = 0;
    ui.hover = 2;
    ui.coach = null;
    render();
  },
});
