// The versus mode's controller: menu, lobby, pass-and-play curtains, and the match screens, all
// drawn from a masked view (versus.viewFor) and driven through a table (vsession.js).
import * as D from './data.js';
import * as V from './versus.js';
import * as VV from './vview.js';
import { localTable, hostTable, guestTable } from './vsession.js';
import { joinRoom, roomCode, cleanCode } from '../../../shared/net.js';
import { floatText, shake } from '../../../shared/juice.js';
import { reducedMotion } from '../../../shared/arcade.js';

const SLUG = 'the-verdict';

/**
 * env: { saved, meta, saveMeta, S (sounds), rerender(), fxRoot, screenEl, onExit() }
 */
export function createVersus(env) {
  const { saved, S } = env;
  const VU = {
    mode: null, // 'bot' | 'pass' | 'host' | 'guest'
    screen: 'menu', // menu | lobby | joining | game
    table: null,
    seat: 0,
    curtainOk: false, // pass: the right player has said "I'm Player N"
    sel: null,
    hover: null,
    inspect: null,
    strikeSel: null,
    seenReveal: null,
    revealing: false,
    verdictKey: null,
    shown: 12,
    busy: false,
    skip: false,
    continued: false,
    again: false,
    code: '',
    link: '',
    qr: '',
    copied: false,
    netStatus: '',
    slow: false,
    typed: '',
    room: null,
    dealt: null,
    coach: null,
    muted: false,
  };
  const params = new URLSearchParams(location.search);
  const localNet = params.get('net') === 'local';

  // ── helpers ───────────────────────────────────────────────────────────────
  const view = () => {
    if (!VU.table) return null;
    return VU.mode === 'guest' ? VU.table.view() : VU.table.view(VU.seat);
  };
  const fast = () => VU.skip || reducedMotion() || env.skipAll?.();
  const wait = (ms) => new Promise((r) => (fast() ? r() : setTimeout(r, ms)));
  function act(a) {
    if (!VU.table) return;
    const seat = VU.mode === 'guest' ? view()?.you : VU.seat;
    const res = VU.table.act(seat, { ...a, key: VU.mode === 'guest' ? undefined : VU.table.key() });
    if (res && res.ok === false && res.why !== 'stale') {
      S.bad();
      flash(res.why);
    }
    return res;
  }
  function flash(msg) {
    const d = document.getElementById('detail');
    if (d) d.innerHTML = `<p class="nope">${VV.esc ? VV.esc(msg) : msg}</p>`;
    else {
      const el = document.createElement('div');
      el.className = 'note-toast';
      el.textContent = msg;
      env.fxRoot.append(el);
      setTimeout(() => el.remove(), 2200);
    }
  }
  function actingSeat(m) {
    if (!m) return null;
    if (m.phase === 'select') return m.select.turn;
    if (m.phase === 'trial') return m.trial.p.findIndex((p) => !p.locked);
    if (m.phase === 'market') return m.market.turn ?? (m.market.done[0] ? 1 : 0);
    return null;
  }
  const saveKey = () => (VU.mode === 'bot' ? 'vs-bot' : VU.mode === 'pass' ? 'vs-pass' : VU.mode === 'host' ? `vs-room:${VU.code}` : null);
  function save() {
    const k = saveKey();
    if (!k || !VU.table?.m) return;
    if (VU.table.m.phase === 'over') saved.remove(k);
    else saved.set(k, VU.table.m);
  }

  // ── starting ──────────────────────────────────────────────────────────────
  function fresh() {
    Object.assign(VU, { sel: null, hover: null, inspect: null, strikeSel: null, seenReveal: null, verdictKey: null, shown: 12, continued: false, again: false, curtainOk: false, coach: env.meta.vsCoached ? null : 'Your cards pull jurors towards your side. Your rival is doing the same in secret: nothing moves until you both lock in.' });
  }
  function onTableChange(info = {}) {
    save();
    const m = VU.table.m;
    if (info.events?.some((e) => e.type === 'rematch')) {
      fresh();
      VU.seat = VU.mode === 'pass' ? actingSeat(m) ?? 0 : VU.seat;
    }
    if (m.phase !== 'verdict') VU.continued = false;
    if (m.phase !== 'over') VU.again = false;
    if (VU.mode === 'pass') {
      const s = actingSeat(m);
      if (s !== null && s !== -1 && s !== VU.seat && (m.phase === 'select' || m.phase === 'trial')) {
        VU.seat = s;
        VU.curtainOk = false;
      } else if (m.phase === 'market' && s !== null) VU.seat = s;
    }
    afterChange(info);
  }
  function startLocal(mode, resume = null) {
    VU.mode = mode;
    VU.screen = 'game';
    fresh();
    const m = resume || V.newMatch(`vs-${Date.now().toString(36)}`, { names: mode === 'pass' ? ['Player 1', 'Player 2'] : ['You', 'The computer'] });
    VU.seat = mode === 'pass' ? actingSeat(m) ?? 0 : 0;
    VU.curtainOk = mode !== 'pass';
    VU.table = localTable({ m, humans: mode === 'pass' ? [true, true] : [true, false], onChange: onTableChange, seed: Date.now() & 0xffff, delay: (fn, ms) => setTimeout(fn, env.skipAll?.() ? 0 : ms) });
    save();
    env.rerender();
  }
  async function startHost(code = null) {
    VU.mode = 'host';
    VU.code = cleanCode(code) || roomCode();
    VU.seat = 0;
    VU.curtainOk = true;
    fresh();
    history.replaceState(null, '', `${location.search}#vs-host=${VU.code}`);
    VU.link = inviteLink();
    VU.screen = 'lobby';
    env.rerender();
    makeQr();
    try {
      VU.room = await joinRoom({ slug: SLUG, code: VU.code, transport: localNet ? 'local' : 'p2p' });
    } catch {
      flash('Could not reach the online relays. Try again, or play on one device.');
      return;
    }
    const resume = V.restore(saved.get(`vs-room:${VU.code}`));
    const m = resume || V.newMatch(`room-${VU.code}-${Date.now().toString(36)}`, { names: ['Host', 'Guest'] });
    VU.table = hostTable({
      room: VU.room,
      m,
      onChange: onTableChange,
      onStatus(s) {
        VU.netStatus = s;
        if ((s === 'joined' || s === 'back') && VU.screen === 'lobby') {
          VU.screen = 'game';
          S.gavel();
        }
        env.rerender();
      },
    });
    if (resume) VU.screen = 'game';
    save();
    env.rerender();
  }
  async function startGuest(code) {
    VU.mode = 'guest';
    VU.code = cleanCode(code);
    if (!VU.code) return flash('Type the room code first.');
    fresh();
    VU.curtainOk = true;
    VU.screen = 'joining';
    VU.netStatus = '';
    VU.slow = false;
    history.replaceState(null, '', `${location.search}#vs-join=${VU.code}`);
    env.rerender();
    setTimeout(() => {
      if (VU.mode === 'guest' && VU.screen === 'joining') {
        VU.slow = true;
        env.rerender();
      }
    }, 20000);
    try {
      VU.room = await joinRoom({ slug: SLUG, code: VU.code, transport: localNet ? 'local' : 'p2p' });
    } catch {
      VU.slow = true;
      env.rerender();
      return;
    }
    VU.table = await guestTable({
      room: VU.room,
      token: browserToken(),
      code: VU.code,
      onView(v, info) {
        if (VU.screen === 'joining') {
          VU.screen = 'game';
          S.gavel();
        }
        if (v.phase !== 'verdict') VU.continued = false;
        if (v.phase !== 'over') VU.again = false;
        afterChange(info);
      },
      onStatus(s) {
        VU.netStatus = s;
        env.rerender();
      },
    });
  }
  function browserToken() {
    if (localNet && params.get('token')) return params.get('token');
    let t = env.meta.token;
    if (!t) {
      t = Array.from(crypto.getRandomValues(new Uint8Array(12)), (b) => b.toString(16).padStart(2, '0')).join('');
      env.meta.token = t;
      env.saveMeta();
    }
    return t;
  }
  function inviteLink() {
    const u = new URL(location.href);
    u.hash = `vs-join=${VU.code}`;
    return u.toString();
  }
  async function makeQr() {
    try {
      const { renderSVG } = await import('https://cdn.jsdelivr.net/npm/uqr@0.1.3/+esm');
      VU.qr = renderSVG(VU.link, { border: 1, whiteColor: '#e8e7df', blackColor: '#29282d' });
      if (VU.screen === 'lobby') env.rerender();
    } catch {
      /* no QR offline: the link still works */
    }
  }
  function leave() {
    try {
      if (VU.mode === 'guest') VU.table?.leave();
      else VU.table?.close(); // bot, pass and host tables: a bot move still on its timer must not land after this
    } catch {
      /* already gone */
    }
    S.murmur(false);
    VU.table = null;
    VU.room = null;
    VU.mode = null;
    VU.screen = 'menu';
    history.replaceState(null, '', location.pathname + location.search);
  }

  // ── reacting to changes: reveals and verdicts ─────────────────────────────
  async function afterChange(info = {}) {
    const v = view();
    if (!v) return env.rerender();
    // A day just revealed: show the reveal screen once (and its effects).
    if (v.reveal && revealKey(v) !== VU.seenReveal && !VU.revealing) {
      VU.revealing = true;
      VU.sel = null;
      VU.inspect = null;
      env.rerender();
      revealEffects(v);
      return;
    }
    if (v.phase === 'verdict' && VU.verdictKey !== v.caseNo && !VU.revealing) {
      VU.verdictKey = v.caseNo;
      return runVerdict();
    }
    if (info.a === 'place' && info.seat === v.you) S.play();
    env.rerender();
  }
  const revealKey = (v) => `${v.caseNo}:${v.reveal.day}:${v.record.length}`;
  function revealEffects(v) {
    S.gavel();
    const r = v.reveal;
    if (r.plans.some((p) => p.some((e) => e.struck))) objectionSlam();
    // The badges pop in one by one (CSS); the sounds follow the same order.
    let k = 0;
    r.after.forEach((L, j) => {
      const d = L - r.before[j];
      if (!d) return;
      setTimeout(() => (d > 0 ? S.doubt(0.5, 0) : S.guilt(0)), 250 + j * 70);
      k++;
    });
  }
  function objectionSlam() {
    S.objection();
    const el = document.createElement('div');
    el.className = 'objection-slam';
    el.innerHTML = '<span>Objection!</span><small>Sustained.</small>';
    env.fxRoot.append(el);
    shake(env.screenEl, 2.5);
    setTimeout(() => el.remove(), reducedMotion() ? 900 : 1400);
  }
  function nextFromReveal() {
    const v = view();
    if (!v?.reveal) return;
    VU.seenReveal = revealKey(v);
    VU.revealing = false;
    if (!env.meta.vsCoached) {
      env.meta.vsCoached = true;
      env.saveMeta();
      VU.coach = null;
    }
    if (v.phase === 'verdict') {
      VU.verdictKey = v.caseNo;
      return runVerdict();
    }
    if (v.trial?.hung && v.trial.day > V.VS.days && v.reveal.day === V.VS.days) dayBanner('The jury is hung', 'One more day');
    else dayBanner(v.trial?.day >= V.VS.days ? 'Closing day' : `Day ${v.trial?.day}`, '');
    VU.dealt = new Set(v.trial?.p[v.you]?.hand.map((c) => c.uid) || []);
    S.day();
    env.rerender();
  }
  function dayBanner(title, sub) {
    if (reducedMotion() || env.skipAll?.()) return;
    const el = document.createElement('div');
    el.className = 'day-banner';
    el.innerHTML = `<b>${title}</b>${sub ? `<small>${sub}</small>` : ''}`;
    env.fxRoot.append(el);
    setTimeout(() => el.remove(), 1500);
  }
  async function runVerdict() {
    const v = view();
    VU.busy = true;
    VU.skip = false;
    VU.shown = 0;
    VU.lastJury = v.trial.jurors.map((j) => ({ ...j }));
    env.rerender();
    S.murmur(true);
    await wait(900);
    const vd = v.verdict;
    let ng = 0;
    let g = 0;
    for (let k = 0; k < 12; k++) {
      if (!VU.table) break;
      const vote = vd.votes[vd.order[k]];
      vote > 0 ? ng++ : vote < 0 ? g++ : 0;
      VU.shown = k + 1;
      env.rerender();
      S.vote(vote > 0, vote > 0 ? ng - 1 : g - 1);
      await wait(k < 3 ? 600 : 420);
    }
    S.murmur(false);
    vd.acquitted ? S.acquitted() : S.convicted();
    shake(env.screenEl, 2);
    VU.shown = 12;
    VU.busy = false;
    VU.skip = false;
    env.rerender();
  }

  // ── what to draw ──────────────────────────────────────────────────────────
  function html() {
    if (VU.screen === 'menu') return VV.menuHTML(VU);
    if (VU.screen === 'lobby') return VV.lobbyHTML(VU);
    if (VU.screen === 'joining' || !view()) return VV.joiningHTML(VU);
    const v = view();
    const banner = netBanner();
    if (VU.revealing && v.reveal) return banner + VV.revealHTML(v, VU);
    if (v.phase === 'verdict') return banner + VV.verdictVS(v, VU, VU.lastJury || v.trial.jurors);
    if (v.phase === 'over') return banner + VV.overVS(v, VU);
    if (VU.mode === 'pass' && !VU.curtainOk && (v.phase === 'select' || v.phase === 'trial')) return VV.curtainHTML(v, VU, VU.seat);
    if (v.phase === 'select') return banner + VV.selectHTML(v, VU);
    if (v.phase === 'trial') return banner + VV.trialVS(v, VU);
    if (v.phase === 'market') return banner + VV.marketVS(v, VU);
    return '';
  }
  function netBanner() {
    if (VU.mode === 'host' && (VU.netStatus === 'left' || VU.netStatus === 'bye' || VU.netStatus === 'away') && VU.table?.humans[1])
      return `<div class="net-banner">Your rival has ${VU.netStatus === 'away' ? 'gone quiet' : 'left the room'}. They can rejoin with the same link. <button class="btn small" data-action="vs-botseat">Let the computer take their seat</button></div>`;
    if (VU.mode === 'guest' && VU.netStatus === 'hostLeft') return '<div class="net-banner">The host has left the room. Waiting in case they come back…</div>';
    return '';
  }
  function topbar() {
    return VV.topbarVS(VU.screen === 'game' ? view() : null, VU);
  }

  // ── previews ──────────────────────────────────────────────────────────────
  function updatePreview() {
    const v = view();
    if (!v?.trial || VU.revealing) return;
    const P = v.trial.p[v.you];
    const els = env.screenEl.querySelectorAll('.vj');
    let pulls = null;
    if (VU.sel !== null && P.hand[VU.sel] && !P.locked) {
      const def = V.cardDef(P.hand[VU.sel]);
      const t = V.needsTarget(def) ? VU.hover : null;
      if (!V.needsTarget(def) || t !== null) {
        if (def.area !== 'random3') {
          const c = JSON.parse(JSON.stringify(v));
          c.rng = 3;
          const res = V.place(c, v.you, VU.sel, t);
          if (res.ok) pulls = res.events[0].entry.pulls;
        }
      }
    }
    const sign = V.dirOf(v, v.you) > 0 ? '+' : '−';
    els.forEach((el, j) => {
      const pv = el.querySelector('.preview');
      const n = pulls?.[j];
      pv.textContent = n ? `${sign}${n}` : '';
      el.classList.toggle('pv', !!n);
      el.classList.toggle('hovered', VU.hover === j && VU.sel !== null);
    });
  }

  // ── input ─────────────────────────────────────────────────────────────────
  function click(a, i, el) {
    const v = view();
    if (VU.busy) {
      VU.skip = true;
      return true;
    }
    switch (a) {
      case 'vs-open':
        VU.screen = 'menu';
        VU.mode = null;
        return env.rerender();
      case 'vs-back':
        return env.onExit();
      case 'vs-bot': {
        const r = V.restore(saved.get('vs-bot'));
        return startLocal('bot', r && r.phase !== 'over' ? r : null);
      }
      case 'vs-pass': {
        const r = V.restore(saved.get('vs-pass'));
        return startLocal('pass', r && r.phase !== 'over' ? r : null);
      }
      case 'vs-host':
        return startHost();
      case 'vs-join': {
        const input = env.screenEl.querySelector('#vs-code');
        return startGuest(input?.value || '');
      }
      case 'vs-copy':
        navigator.clipboard?.writeText(VU.link).then(
          () => {
            VU.copied = true;
            env.rerender();
          },
          () => {},
        );
        return;
      case 'vs-cancel':
      case 'vs-leave':
        leave();
        return env.onExit();
      case 'vs-iam':
        VU.curtainOk = true;
        VU.sel = null;
        VU.inspect = null;
        VU.dealt = new Set(v?.trial?.p[v.you]?.hand.map((c) => c.uid) || []);
        S.pick();
        return env.rerender();
      case 'vs-cand':
        if (v.select.turn !== v.you) return flash('Wait for your turn to strike.');
        VU.sel = VU.sel === i ? null : i;
        S.pick();
        return env.rerender();
      case 'vs-strike':
        if (VU.sel === null) return;
        act({ type: 'strike', i: VU.sel });
        S.gavel();
        VU.sel = null;
        return env.rerender();
      case 'vs-card': {
        const P = v.trial.p[v.you];
        if (P.locked) return;
        VU.inspect = null;
        if (VU.sel === i) {
          const def = V.cardDef(P.hand[i]);
          if (!V.needsTarget(def)) return placeCard(i, null);
          VU.sel = null;
        } else {
          VU.sel = i;
          S.pick();
        }
        return env.rerender();
      }
      case 'vs-playsel':
        return VU.sel !== null && placeCard(VU.sel, null);
      case 'vs-juror': {
        const j = +el.dataset.j;
        const P = v.trial.p[v.you];
        if (VU.sel !== null && P.hand[VU.sel] && V.needsTarget(V.cardDef(P.hand[VU.sel]))) return placeCard(VU.sel, j);
        VU.sel = null;
        VU.inspect = VU.inspect === j ? null : j;
        return env.rerender();
      }
      case 'vs-lock':
        VU.sel = null;
        VU.inspect = null;
        S.rebut();
        act({ type: 'lock' });
        return env.rerender();
      case 'vs-next':
        return nextFromReveal();
      case 'vs-continue':
        VU.continued = true;
        if (VU.mode === 'pass') {
          VU.table.act(0, { type: 'continue' });
          VU.table.act(1, { type: 'continue' });
        } else act({ type: 'continue' });
        VU.continued = VU.mode !== 'pass' && view()?.phase === 'verdict';
        return env.rerender();
      case 'vs-pick':
        S.coin();
        act({ type: 'pick', i });
        return env.rerender();
      case 'vs-dstrike':
        VU.strikeSel = VU.strikeSel === i ? null : i;
        return env.rerender();
      case 'vs-dstrike-go':
        act({ type: 'mstrike', k: VU.strikeSel });
        VU.strikeSel = null;
        S.play();
        return env.rerender();
      case 'vs-dkeep':
        act({ type: 'mstrike', k: null });
        VU.strikeSel = null;
        return env.rerender();
      case 'vs-rematch':
        VU.again = true;
        if (VU.mode === 'pass') {
          VU.table.act(0, { type: 'rematch' });
          VU.table.act(1, { type: 'rematch' });
        } else act({ type: 'rematch' });
        VU.again = VU.mode !== 'pass' && view()?.phase === 'over';
        return env.rerender();
      case 'vs-botseat':
        VU.table?.setHuman(1, false);
        VU.netStatus = '';
        return env.rerender();
      default:
        return false;
    }
  }
  function placeCard(i, target) {
    const v = view();
    const chk = V.canPlace(v, v.you, i, target);
    if (!chk.ok) {
      S.bad();
      return flash(chk.why);
    }
    VU.sel = null;
    VU.hover = target;
    S.play();
    act({ type: 'place', i, target });
    env.rerender();
    // Floats for the planned pull (the guest's arrive with the next view).
    if (VU.mode !== 'guest') {
      const e = VU.table.m.trial?.p[v.you].plan.at(-1);
      if (e) {
        const els = env.screenEl.querySelectorAll('.vj');
        let k = 0;
        for (const [j, n] of Object.entries(e.pulls)) {
          if (els[j]) floatText(els[j].querySelector('.vmeter') || els[j], `${V.dirOf(v, v.you) > 0 ? '+' : '−'}${n}`, { className: V.dirOf(v, v.you) > 0 ? 'fx-doubt' : 'fx-guilt' });
          S.doubt(0.4, k++);
        }
      }
    }
  }
  function key(ev) {
    const k = ev.key.toLowerCase();
    if (VU.busy) {
      if (k === 'enter' || k === ' ' || k === 'escape') {
        VU.skip = true;
        ev.preventDefault();
      }
      return true;
    }
    if (ev.target?.tagName === 'INPUT') {
      if (k === 'enter' && ev.target.id === 'vs-code') {
        ev.preventDefault();
        startGuest(ev.target.value);
      }
      return true;
    }
    if (VU.screen === 'menu') {
      if (k === 'enter') {
        ev.preventDefault();
        click('vs-bot');
      } else if (k === 'escape') env.onExit();
      return true;
    }
    const v = view();
    if (!v || VU.screen !== 'game') return true;
    const enter = k === 'enter';
    if (VU.revealing) {
      if (enter) {
        ev.preventDefault();
        nextFromReveal();
      }
      return true;
    }
    if (VU.mode === 'pass' && !VU.curtainOk && (v.phase === 'select' || v.phase === 'trial')) {
      if (enter) {
        ev.preventDefault();
        click('vs-iam');
      }
      return true;
    }
    if (v.phase === 'select') {
      if (enter && VU.sel !== null) {
        ev.preventDefault();
        click('vs-strike');
      }
      return true;
    }
    if (v.phase === 'verdict') {
      if (enter && !VU.continued) {
        ev.preventDefault();
        click('vs-continue');
      }
      return true;
    }
    if (v.phase === 'over') {
      if (enter && !VU.again) {
        ev.preventDefault();
        click('vs-rematch');
      }
      return true;
    }
    if (v.phase === 'market') {
      if (enter && v.market.turn === null && !v.market.done[v.you]) {
        ev.preventDefault();
        click(VU.strikeSel !== null ? 'vs-dstrike-go' : 'vs-dkeep');
      }
      return true;
    }
    if (v.phase === 'trial') {
      const P = v.trial.p[v.you];
      if (/^[1-9]$/.test(k)) {
        ev.preventDefault();
        if (P.hand[+k - 1]) click('vs-card', +k - 1);
        return true;
      }
      const j = 'qwertyasdfgh'.indexOf(k);
      if (j >= 0 && k.length === 1) {
        ev.preventDefault();
        if (VU.sel !== null && P.hand[VU.sel] && V.needsTarget(V.cardDef(P.hand[VU.sel]))) {
          if (VU.hover === j) return placeCard(VU.sel, j), true;
          VU.hover = j;
          updatePreview();
          return true;
        }
        click('vs-juror', null, { dataset: { j } });
        return true;
      }
      if (k === ' ' && VU.sel !== null) {
        ev.preventDefault();
        const def = V.cardDef(P.hand[VU.sel]);
        if (!V.needsTarget(def)) placeCard(VU.sel, null);
        else if (VU.hover !== null) placeCard(VU.sel, VU.hover);
        return true;
      }
      if (enter) {
        ev.preventDefault();
        if (VU.sel !== null && VU.hover !== null && V.needsTarget(V.cardDef(P.hand[VU.sel]))) placeCard(VU.sel, VU.hover);
        else if (!P.locked) click('vs-lock');
        return true;
      }
      if (k === 'escape') {
        VU.sel = null;
        VU.inspect = null;
        VU.hover = null;
        env.rerender();
      }
    }
    return true;
  }
  function hover(j) {
    if (VU.hover !== j) {
      VU.hover = j;
      updatePreview();
    }
  }

  /** Resume from the URL (#vs-join=CODE or #vs-host=CODE). */
  function fromHash() {
    const h = location.hash.slice(1);
    const [k, code] = h.split('=');
    if (k === 'vs-join' && code) {
      startGuest(code);
      return true;
    }
    if (k === 'vs-host' && code) {
      startHost(code);
      return true;
    }
    return false;
  }

  return {
    VU,
    html,
    topbar,
    click,
    key,
    hover,
    updatePreview,
    fromHash,
    open() {
      VU.screen = 'menu';
      VU.mode = null;
    },
    leave,
    get active() {
      return VU.screen !== null;
    },
    view,
    startLocal,
    startHost,
    startGuest,
    debug: { actingSeat, nextFromReveal },
  };
}
