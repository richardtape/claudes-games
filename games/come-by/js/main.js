// Come By: the page. Screens, input, the event queue that plays each move in order, saves, and
// the debug hooks. Rules live in engine.js, the computer in bot.js, the ways to play in table.js.
import { homeLink, markReady, recordBest, recordPlay, store, onHidden, reducedMotion } from '../../../shared/arcade.js';
import { toast } from '../../../shared/juice.js';
import { joinRoom, roomCode, cleanCode } from '../../../shared/net.js';
import { legalMoves, preview, play as playMove } from './engine.js';
import { think } from './bot.js';
import { FIELDS, FIELD_IDS, RIVALS, YOUR_DOGS, GUEST_DOGS, gameOn } from './fields.js';
import { localTable, hostTable, guestTable, SAVE_VERSION } from './table.js';
import { ask, review } from './brain.js';
import { createBoard, miniField, cellName } from './board.js';
import { gatherTable, solve as solveGather, RUNS } from './gather.js';
import { dailySeed } from '../../../shared/rng.js';
import { rosetteSvg, sunSvg, ICONS, wallTile, dogSvg, sheepSvg } from './art.js';
import { S, sfx, music } from './audio.js';

const SLUG = 'come-by';
const saved = store(SLUG);
const params = new URLSearchParams(location.search);
const localNet = params.get('net') === 'local';
const $ = (sel, root = document) => root.querySelector(sel);
const clone = (o) => JSON.parse(JSON.stringify(o));
const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const NUM = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven'];
const num = (n) => NUM[n] ?? String(n);

const meta = { v: 1, beaten: {}, coached: false, token: null, music: true, gather: { last: '', streak: 0, day: '', pens: 0 }, ...(saved.get('meta') || {}) };
const saveMeta = () => saved.set('meta', meta);

const ui = {
  screen: 'title', // title | ladder | play | lobby | joining
  mode: null, // solo | local | host | guest
  table: null,
  room: null,
  rival: null,
  names: ['You', 'Rival'],
  dogNames: [],
  v: null, // the view on screen (the table may be a move ahead while that move plays)
  sel: -1,
  moves: [],
  pending: -1,
  hover: -1,
  busy: false,
  queue: Promise.resolve(),
  skip: false,
  result: null,
  review: null,
  done: 0, // the game id whose ending has been handled
  coach: null,
  net: { code: '', link: '', qr: '', status: '', slow: false, field: 'meadow' },
  noSave: false,
  duskTold: false,
};
let board = null;
let demo = null;

const skipping = () => ui.skip || document.hidden || reducedMotion();
document.documentElement.style.setProperty('--wall-tile', wallTile());

// ── who is who ─────────────────────────────────────────────────────────────
const mySeat = () => (ui.mode === 'guest' ? 1 : ui.mode === 'local' ? (ui.v?.s.turn ?? 0) : 0);
const tablePly = () => (ui.mode === 'guest' ? ui.table?.v?.s.ply : ui.table?.s.ply);
const tableId = () => (ui.mode === 'guest' ? ui.table?.v?.id : ui.table?.id);
function canAct() {
  const v = ui.v;
  if (ui.screen !== 'play' || ui.busy || !v || v.s.over || !ui.table) return false;
  if (tablePly() !== v.s.ply || tableId() !== v.id) return false;
  return v.s.turn === mySeat();
}
const sounds = {
  whistle: (seat) => S.whistle(seat),
  run: (d, ms) => S.run(d, ms),
  bark: () => S.bark(),
  baa: (k, d) => S.baa(k, d),
  hooves: (d) => S.hooves(d),
  thud: () => S.thud(),
  pen: (seat, k) => S.pen(ui.mode === 'local' ? seat === 0 : seat === mySeat(), k),
};

// ── screens ────────────────────────────────────────────────────────────────
function render() {
  document.body.dataset.screen = ui.screen;
  const root = $('#screen');
  stopDemo();
  if (ui.screen === 'title') {
    root.innerHTML = titleHtml();
    startDemo();
  } else if (ui.screen === 'ladder') root.innerHTML = ladderHtml();
  else if (ui.screen === 'lobby') root.innerHTML = lobbyHtml();
  else if (ui.screen === 'joining') root.innerHTML = joiningHtml();
  renderTools();
}

function renderTools() {
  $('#tools').innerHTML = `
    <button type="button" class="tool" data-action="help" aria-label="How to play">${ICONS.help}</button>
    <button type="button" class="tool${meta.music ? '' : ' off'}" data-action="music" aria-label="Music ${meta.music ? 'on' : 'off'}" aria-pressed="${meta.music}">${ICONS.music}</button>
    <button type="button" class="tool${sfx.muted ? ' off' : ''}" data-action="mute" aria-label="Sound ${sfx.muted ? 'off' : 'on'}" aria-pressed="${!sfx.muted}">${sfx.muted ? ICONS.mute : ICONS.sound}</button>`;
}

const rosettes = () => RIVALS.filter((r) => meta.beaten[r.id]).length;
const dayBefore = (date) => {
  const d = new Date(`${date}T12:00:00`);
  d.setDate(d.getDate() - 1);
  return dailySeed(d);
};
/** A run of solved days still counts today if the last one was today or yesterday. */
const streakAlive = () => meta.gather.last === dailySeed() || meta.gather.last === dayBefore(dailySeed());

function titleHtml() {
  const resume = saved.get('solo');
  const r = resume?.v === SAVE_VERSION ? RIVALS.find((x) => x.id === resume.rival) : null;
  const n = rosettes();
  return `<section class="title">
    <div class="title-card">
      <h1 class="wordmark" aria-label="Come By"><span>Come</span><span>By</span></h1>
      <p class="lede">Two shepherds, one flock. Stop a dog beside a sheep and it bolts the other way. Pen six before your rival does.</p>
      <div class="menu">
        ${r ? `<button type="button" class="btn primary" data-action="resume">Carry on against ${esc(r.short)} <span class="sub">${resume.t.s.score[0]} to ${resume.t.s.score[1]}</span></button>` : ''}
        <button type="button" class="btn${r ? '' : ' primary'}" data-action="solo">Play the computer</button>
        <button type="button" class="btn" data-action="gather">Today’s gather <span class="sub">${meta.gather.last === dailySeed() ? 'solved' : 'a puzzle in three runs'}</span></button>
        <button type="button" class="btn" data-action="local">Two players, one screen</button>
        <button type="button" class="btn" data-action="host">Play a friend online</button>
        <form class="join" id="join-form">
          <input id="join-code" name="code" inputmode="latin" autocomplete="off" autocapitalize="characters" maxlength="8" placeholder="Got a room code?" aria-label="Room code from your friend" />
          <button type="submit" class="btn small">Join</button>
        </form>
      </div>
      <p class="tally">${n ? `${n === RIVALS.length ? 'Champion of the Dale: all' : `Rosettes won: ${num(n)} of`} ${num(RIVALS.length)}` : 'Six shepherds are waiting, the easiest first.'}${meta.gather.streak > 1 && streakAlive() ? ` Gathers solved running: ${num(meta.gather.streak)}.` : ''}</p>
    </div>
    <div class="title-demo" aria-hidden="true"><div id="demo"></div></div>
  </section>`;
}

function ladderHtml() {
  const open = RIVALS.findIndex((r) => !meta.beaten[r.id]);
  const upTo = open < 0 ? RIVALS.length - 1 : open;
  return `<section class="ladder">
    <header class="ladder-head">
      <h1>The shepherds of the dale</h1>
      <p>Beat each on their own field to take their rosette. They get sharper as you climb.</p>
    </header>
    <ol class="rivals">${RIVALS.map((r, k) => {
      const beaten = meta.beaten[r.id];
      const locked = k > upTo;
      const F = FIELDS[r.field];
      return `<li class="rival${beaten ? ' beaten' : ''}${locked ? ' locked' : ''}">
        <div class="rival-field">${miniField(gameOn(r.field))}</div>
        <div class="rival-text">
          <h2>${esc(r.name)}</h2>
          <p class="rival-where">${esc(F.name)}. ${esc(F.note)}</p>
          <p class="rival-says">${esc(r.says)}</p>
          ${beaten ? `<p class="rival-best">Beaten in ${num(beaten.turns)} turns</p>` : ''}
        </div>
        <div class="rival-go">
          ${beaten ? rosetteSvg('#c8402f', '1st') : ''}
          ${locked ? `<span class="lock">Beat ${esc(RIVALS[k - 1].short)} first</span>` : `<button type="button" class="btn${k === upTo && !beaten ? ' primary' : ''}" data-action="challenge" data-rival="${r.id}">${beaten ? 'Again' : 'Challenge'}</button>`}
        </div>
      </li>`;
    }).join('')}</ol>
    <button type="button" class="btn quiet" data-action="home">Back</button>
  </section>`;
}

const fieldChips = (cur) =>
  `<div class="chips" role="group" aria-label="Field">${FIELD_IDS.map((id) => `<button type="button" class="chip${id === cur ? ' on' : ''}" data-action="field" data-field="${id}" aria-pressed="${id === cur}">${esc(FIELDS[id].name)}</button>`).join('')}</div>`;

function lobbyHtml() {
  const n = ui.net;
  return `<section class="lobby panel">
    <h1>Invite a friend</h1>
    <p>Send them this link, or let them scan the square. The game begins when they arrive; you play red and lead off.</p>
    <div class="invite">
      <div class="qr">${n.qr || '<span class="qr-wait">…</span>'}</div>
      <div class="invite-text">
        <p class="code" aria-label="Room code ${n.code.split('').join(' ')}">${esc(n.code)}</p>
        <input class="link" readonly value="${esc(n.link)}" aria-label="Invite link" />
        <button type="button" class="btn" data-action="copy">Copy the link</button>
      </div>
    </div>
    <p class="lobby-label">Which field?</p>
    ${fieldChips(n.field)}
    <p class="wait" role="status">${n.status === 'error' ? 'Could not reach the online relays. Check your connection and try again, or play on one screen.' : 'Waiting for your friend…'}</p>
    <button type="button" class="btn quiet" data-action="home">Back</button>
  </section>`;
}

function joiningHtml() {
  const n = ui.net;
  const why = n.status === 'nope:full' ? 'That room already has two players.' : n.status === 'nope:version' ? 'Your friend’s page is a different version. Both of you reload, then try again.' : '';
  return `<section class="lobby panel">
    <h1>Room ${esc(n.code)}</h1>
    <p class="wait" role="status">${why || 'Looking for your friend’s field…'}</p>
    ${n.slow && !why ? '<p>Still looking. Check the code, and that your friend has the page open. Some work and school networks block this kind of connection.</p>' : ''}
    <button type="button" class="btn quiet" data-action="home">Back</button>
  </section>`;
}

function playHtml() {
  const r = ui.rival;
  const F = FIELDS[ui.v.field] || FIELDS.meadow;
  const who =
    ui.mode === 'solo'
      ? `<h1>${esc(r.name)}</h1><p class="where">${esc(F.name)}</p><p class="says">${esc(r.says)}</p>`
      : ui.mode === 'gather'
        ? `<h1>Today’s gather</h1><p class="where">${esc(new Date(`${ui.v.gather.date}T12:00:00`).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' }))}</p><p class="says">Three runs and no rival. Pen ${num(ui.v.gather.best)} to bring the day’s sheep home. Any that leave by the top wall are strays.</p>`
      : ui.mode === 'local'
        ? `<h1>Two shepherds</h1><p class="where" id="where">${esc(F.name)}</p><p class="says">Red pens at the bottom, blue at the top. Pass the screen, or sit either side of it.</p>`
        : `<h1>Room ${esc(ui.net.code)}</h1><p class="where" id="where">${esc(F.name)}</p><p class="says" id="net-line"></p>`;
  return `<section class="play mode-${ui.mode}">
    <aside class="side">
      <div class="who">${who}</div>
      <div class="day" id="day"><div class="day-track"><span class="day-sun">${sunSvg()}</span></div><span class="day-text" id="day-text"></span></div>
      <p class="series" id="series"></p>
      ${ui.mode === 'local' ? `<div class="field-pick" id="field-pick"><span>Field for this game</span>${fieldChips(ui.v.field)}</div>` : ''}
      <div class="side-btns">
        <button type="button" class="btn small quiet" data-action="${ui.mode === 'gather' ? 'again' : 'resign'}">${ui.mode === 'gather' ? 'Start again' : 'Give up'}</button>
        <button type="button" class="btn small quiet" data-action="leave">Leave</button>
      </div>
    </aside>
    <div class="board-col" id="board-col">
      <div id="pitch"></div>
      <div class="caption">
        <p id="status" role="status"></p>
        <button type="button" class="btn primary small" id="go" data-action="go" hidden></button>
      </div>
    </div>
    <div class="coach-col"><p class="coach" id="coach" hidden></p></div>
    <div id="result-root"></div>
  </section>`;
}

// ── the title's demo: two computers on the meadow ────────────────────────────
function startDemo() {
  const el = $('#demo');
  if (!el) return;
  const d = { s: gameOn(FIELD_IDS[Math.floor(Math.random() * 3)]), timer: 0, alive: true };
  d.board = createBoard(el, { small: true, skip: skipping, sounds: {} });
  d.board.mount(d.s, ['', ''], []);
  d.board.setSeat(-1);
  // Start under way: a title demo reads better mid-game.
  for (let k = 0; k < 6; k++) stepDemo(d, true);
  d.board.sync(d.s);
  const tick = async () => {
    if (!d.alive) return;
    if (!document.hidden) await stepDemo(d, false);
    if (d.alive) d.timer = setTimeout(tick, 1500);
  };
  d.timer = setTimeout(tick, 900);
  demo = d;
  fitDemo();
}
async function stepDemo(d, quiet) {
  if (d.s.over) {
    d.s = gameOn(d.s.field === 'meadow' ? 'stones' : 'meadow');
    d.board.mount(d.s, ['', ''], []);
    d.board.setSeat(-1);
    return;
  }
  const r = think(d.s, { depth: 2, noise: 18 });
  if (r.move < 0) return;
  const res = playMove(d.s, r.move >> 8, r.move & 255);
  if (!quiet && d.alive) await d.board.play(res.events, clone(d.s));
}
function stopDemo() {
  if (!demo) return;
  demo.alive = false;
  clearTimeout(demo.timer);
  demo = null;
}

// ── starting games ─────────────────────────────────────────────────────────
function beginPlay({ mode, table, names, dogNames, rival = null }) {
  ui.mode = mode;
  ui.table = table;
  ui.names = names;
  ui.dogNames = dogNames;
  ui.rival = rival;
  ui.result = null;
  ui.review = null;
  ui.queue = Promise.resolve();
  ui.busy = false;
  ui.duskTold = false;
  ui.v = clone(table.view());
  ui.done = ui.v.s.over ? ui.v.id : 0;
  ui.screen = 'play';
  stopDemo();
  document.body.dataset.screen = 'play';
  $('#screen').innerHTML = playHtml();
  renderTools();
  board = createBoard($('#pitch'), { flip: mode === 'guest', sounds, skip: skipping });
  board.onDog = pickDog;
  board.onMark = onMark;
  board.onHover = onHover;
  board.mount(ui.v.s, ui.names, ui.dogNames);
  fit();
  refresh();
  if (meta.music) music.set(true);
  if (ui.v.s.over) showResult();
}

function startSolo(rivalId, resume = null) {
  const rival = RIVALS.find((r) => r.id === rivalId) || RIVALS[0];
  leaveTable();
  ui.coach = !meta.coached && rival.id === 'tom' ? { step: 0, moves: 0, pens: 0, lost: 0, winded: false } : null;
  const table = localTable({
    field: rival.field,
    names: ['You', rival.short],
    humans: [true, false],
    bots: [null, { depth: rival.depth, noise: rival.noise, ms: rival.ms }],
    think: (s, o) => ask(s, o),
    pause: 650,
    onChange,
    resume: resume?.t || null,
    swap: false, // on the ladder you always lead off
  });
  if (!resume) recordPlay(SLUG);
  beginPlay({ mode: 'solo', table, names: ['You', rival.short], dogNames: [...YOUR_DOGS, ...rival.dogs], rival });
  save();
}

function startLocal(field = 'meadow') {
  leaveTable();
  ui.coach = null;
  const table = localTable({ field, names: ['Red', 'Blue'], humans: [true, true], onChange, rotate: true });
  recordPlay(SLUG);
  beginPlay({ mode: 'local', table, names: ['Red', 'Blue'], dogNames: [...YOUR_DOGS, ...GUEST_DOGS] });
}

function startGather(date = dailySeed()) {
  leaveTable();
  ui.coach = null;
  const table = gatherTable({ date, onChange });
  recordPlay(SLUG);
  beginPlay({ mode: 'gather', table, names: ['You', 'Strays'], dogNames: [...YOUR_DOGS, 'A dog', 'A dog', 'A dog'] });
}

function browserToken() {
  if (localNet && params.get('token')) return params.get('token');
  if (!meta.token) {
    meta.token = Array.from(crypto.getRandomValues(new Uint8Array(12)), (b) => b.toString(16).padStart(2, '0')).join('');
    saveMeta();
  }
  return meta.token;
}

async function startHost(code = null) {
  leaveTable();
  ui.coach = null;
  const n = ui.net;
  n.code = cleanCode(code) || roomCode();
  n.status = '';
  n.qr = '';
  ui.mode = 'host';
  const u = new URL(location.href);
  u.hash = `join=${n.code}`;
  n.link = u.toString();
  history.replaceState(null, '', `${location.search}#host=${n.code}`);
  const resume = saved.get(`room:${n.code}`);
  ui.screen = 'lobby';
  render();
  makeQr();
  let room;
  try {
    room = await joinRoom({ slug: SLUG, code: n.code, transport: localNet ? 'local' : 'p2p' });
  } catch {
    n.status = 'error';
    if (ui.screen === 'lobby') render();
    return;
  }
  if (ui.mode !== 'host' || ui.net.code !== n.code) return room.leave();
  ui.room = room;
  ui.table = hostTable({
    room,
    field: n.field,
    names: ['Host', 'Guest'],
    resume: resume?.v === SAVE_VERSION ? resume : null,
    onChange,
    onStatus(st) {
      n.status = st;
      if ((st === 'joined' || st === 'back') && ui.screen === 'lobby') {
        recordPlay(SLUG);
        beginPlay({ mode: 'host', table: ui.table, names: ['You', 'Friend'], dogNames: [...YOUR_DOGS, ...GUEST_DOGS] });
        S.whistle(0);
      } else if (ui.screen === 'play') {
        if (st === 'joined' || st === 'back') toast('Your friend is back');
        if (st === 'left' || st === 'bye') toast('Your friend has left the field');
        refresh();
      }
    },
  });
  if (resume?.v === SAVE_VERSION && resume.s.ply > 0) beginPlay({ mode: 'host', table: ui.table, names: ['You', 'Friend'], dogNames: [...YOUR_DOGS, ...GUEST_DOGS] });
}

async function makeQr() {
  try {
    const { renderSVG } = await import('https://cdn.jsdelivr.net/npm/uqr@0.1.3/+esm');
    ui.net.qr = renderSVG(ui.net.link, { border: 1, whiteColor: '#f4f1e6', blackColor: '#2b2622' });
    if (ui.screen === 'lobby') render();
  } catch {
    /* no QR offline: the link and the code still work */
  }
}

async function startGuest(code) {
  const c = cleanCode(code);
  if (!c) return toast('Type the room code your friend sent.');
  leaveTable();
  ui.coach = null;
  const n = ui.net;
  n.code = c;
  n.status = '';
  n.slow = false;
  ui.mode = 'guest';
  ui.screen = 'joining';
  history.replaceState(null, '', `${location.search}#join=${c}`);
  render();
  setTimeout(() => {
    if (ui.mode === 'guest' && ui.screen === 'joining' && ui.net.code === c) {
      n.slow = true;
      render();
    }
  }, 20000);
  let room;
  try {
    room = await joinRoom({ slug: SLUG, code: c, transport: localNet ? 'local' : 'p2p' });
  } catch {
    n.slow = true;
    if (ui.screen === 'joining') render();
    return;
  }
  if (ui.mode !== 'guest' || ui.net.code !== c) return room.leave();
  ui.room = room;
  const table = await guestTable({
    room,
    token: browserToken(),
    code: c,
    onView(view, info) {
      if (ui.table !== table) return;
      if (ui.screen === 'joining') {
        recordPlay(SLUG);
        beginPlay({ mode: 'guest', table, names: ['Friend', 'You'], dogNames: [...GUEST_DOGS, ...YOUR_DOGS] });
        S.whistle(1);
        return;
      }
      const v = clone(view);
      enqueue(() => showChange(info.events || [], v));
    },
    onStatus(st) {
      if (ui.table !== table) return;
      n.status = st;
      if (ui.screen === 'joining') render();
      else if (st === 'hostLeft') toast('Your friend has left the field');
      refresh();
    },
  });
  ui.table = table;
}

function leaveTable() {
  try {
    if (ui.mode === 'guest') ui.table?.leave?.();
    else ui.table?.close?.();
  } catch {
    /* already gone */
  }
  if (ui.mode === 'host' && ui.room && !ui.table) ui.room.leave();
  ui.table = null;
  ui.room = null;
  ui.mode = null;
  ui.v = null;
  ui.result = null;
  board = null;
  music.set(false);
  clearSel();
}

function goHome() {
  leaveTable();
  history.replaceState(null, '', location.pathname + location.search);
  ui.screen = 'title';
  render();
}

// ── saving ─────────────────────────────────────────────────────────────────
function save() {
  if (ui.noSave || !ui.table) return;
  if (ui.mode === 'solo') {
    if (ui.table.s.over) saved.remove('solo');
    else saved.set('solo', { v: SAVE_VERSION, rival: ui.rival.id, t: ui.table.snapshot() });
  } else if (ui.mode === 'host') {
    saved.set(`room:${ui.net.code}`, ui.table.snapshot());
    const rooms = saved.keys().filter((k) => k.startsWith('room:') && k !== `room:${ui.net.code}`);
    for (const k of rooms.slice(0, Math.max(0, rooms.length - 2))) saved.remove(k);
  }
}

// ── every change to the table is played in order ─────────────────────────────
function enqueue(fn) {
  ui.queue = ui.queue.then(fn).catch((err) => console.error(err));
  return ui.queue;
}

function onChange(info) {
  const v = clone(ui.table.view());
  save();
  if (ui.screen !== 'play') return;
  enqueue(() => showChange(info.events, v));
}

async function showChange(events, v) {
  const b = board;
  if (!b || ui.screen !== 'play') return;
  ui.busy = true;
  clearSel();
  refresh();
  if (events.some((e) => e.type === 'rematch')) {
    ui.result = null;
    ui.review = null;
    ui.duskTold = false;
    ui.v = v;
    renderResult();
    b.mount(v.s, ui.names, ui.dogNames);
    const w = $('#where');
    if (w) w.textContent = (FIELDS[v.field] || FIELDS.meadow).name;
    if (ui.mode !== 'gather') toast(`${ui.names[v.s.turn] === 'You' ? 'You lead' : `${ui.names[v.s.turn]} leads`} off`);
  } else if (events.some((e) => e.type === 'run')) {
    await b.play(events, v.s);
  }
  if (board !== b) return;
  const before = ui.v;
  ui.v = v;
  if (!events.length) b.sync(v.s);
  ui.busy = false;
  afterChange(events, v, before);
  refresh();
}

function afterChange(events, v, before) {
  const s = v.s;
  if (ui.coach) {
    const mover = events.find((e) => e.type === 'run')?.seat;
    const pens = events.filter((e) => e.type === 'flee' && e.pen >= 0);
    if (mover === 0) ui.coach.moves++;
    ui.coach.pens += pens.filter((p) => p.pen === 0).length;
    ui.coach.lost += pens.filter((p) => p.pen === 1).length;
    if (s.winded && s.turn === 0) ui.coach.winded = true;
    if (ui.coach.moves >= 7 || s.over) {
      ui.coach = null;
      meta.coached = true;
      saveMeta();
    }
  }
  const left = Math.ceil((s.rules.cap - s.ply) / 2);
  if (!s.over && left === 8 && !ui.duskTold) {
    ui.duskTold = true;
    S.dusk();
    toast('The light is going: eight turns each until dusk');
  }
  if (events.some((e) => e.type === 'again') && s.over && ui.mode !== 'solo') renderResult();
  if (s.over && ui.done !== v.id) {
    ui.done = v.id;
    finish(v);
  }
  void before;
}

function finish(v) {
  const s = v.s;
  const me = ui.mode === 'guest' ? 1 : 0;
  const won = s.over.winner === me;
  const shared = s.over.winner < 0;
  const turns = Math.ceil(s.ply / 2);
  ui.result = { won, shared, turns, why: s.over.why, winner: s.over.winner, newRosette: false, id: v.id };
  if (ui.mode === 'gather') {
    const G = meta.gather;
    const date = v.gather.date;
    if (G.day !== date) {
      G.day = date;
      G.pens = 0;
    }
    G.pens = Math.max(G.pens, s.score[0]);
    if (won && G.last !== date) {
      G.streak = G.last === dayBefore(date) ? G.streak + 1 : 1;
      G.last = date;
      ui.result.newRosette = true;
    }
    saveMeta();
  }
  if (ui.mode === 'solo') {
    if (won) {
      const old = meta.beaten[ui.rival.id];
      ui.result.newRosette = !old;
      if (!old || turns < old.turns) meta.beaten[ui.rival.id] = { turns };
      saveMeta();
      const n = rosettes();
      recordBest(SLUG, n, n === RIVALS.length ? 'Champion of the Dale' : `${n} of ${RIVALS.length} rosettes`);
    }
    // The one that got away: where did you give up most?
    const start = gameOn(v.field, { first: v.s.first });
    const id = v.id;
    review(start, s.log, 0, { depth: 3 }).then((r) => {
      if (!r || ui.result?.id !== id || ui.screen !== 'play') return;
      ui.review = r;
      renderResult();
    });
  }
  if (!shared) board?.cheer(s.over.winner);
  if (ui.mode === 'local' || won) S.win();
  else if (shared) S.shared();
  else S.lose();
  setTimeout(() => showResult(), skipping() ? 0 : 650);
}

function showResult() {
  if (ui.screen !== 'play' || !ui.v?.s.over) return;
  if (!ui.result) {
    const s = ui.v.s;
    const me = ui.mode === 'guest' ? 1 : 0;
    ui.result = { won: s.over.winner === me, shared: s.over.winner < 0, turns: Math.ceil(s.ply / 2), why: s.over.why, winner: s.over.winner, newRosette: false, id: ui.v.id };
  }
  ui.result.shown = true;
  renderResult(true);
}

function renderResult(enter = false) {
  const root = $('#result-root');
  if (!root) return;
  const R = ui.result;
  if (!R?.shown) {
    root.innerHTML = '';
    return;
  }
  const v = ui.v;
  const s = v.s;
  const me = ui.mode === 'guest' ? 1 : 0;
  const mine = s.score[me];
  const theirs = s.score[1 - me];
  const theyName = ui.mode === 'solo' ? ui.names[1] : 'your friend';
  let head;
  let line;
  if (ui.mode === 'gather') {
    const g = v.gather;
    const used = RUNS - g.left;
    head = R.won ? 'All gathered!' : 'Not quite';
    line = R.won
      ? `${num(s.score[0])[0].toUpperCase()}${num(s.score[0]).slice(1)} penned in ${num(used)} run${used === 1 ? '' : 's'}${g.tries === 1 ? ', first go' : `, on go ${num(g.tries)}`}. A new gather comes tomorrow.`
      : `You penned ${num(s.score[0])}. ${num(g.best)[0].toUpperCase()}${num(g.best).slice(1)} can be had in three runs.`;
  } else if (ui.mode === 'local') {
    head = R.shared ? 'Honours even' : `${ui.names[R.winner]} takes it`;
    line = R.why === 'resign' ? `${ui.names[1 - R.winner]} gave up.` : `Red penned ${num(s.score[0])}, Blue ${num(s.score[1])}, in ${num(R.turns)} turns${R.why === 'dusk' ? ', and the light went' : ''}.`;
  } else {
    head = R.shared ? 'Honours even' : R.won ? 'That’ll do!' : 'Beaten to the fold';
    line =
      R.why === 'resign'
        ? R.won
          ? `${theyName} gave up.`
          : 'You called your dogs in.'
        : `You penned ${num(mine)}, ${theyName} ${num(theirs)}, in ${num(R.turns)} turns${R.why === 'dusk' ? '. Dusk stopped play' : ''}.`;
  }
  const k = ui.rival ? RIVALS.findIndex((r) => r.id === ui.rival.id) : -1;
  const next = ui.mode === 'solo' && R.won && k >= 0 && k < RIVALS.length - 1 ? RIVALS[k + 1] : null;
  const champion = ui.mode === 'solo' && R.won && k === RIVALS.length - 1;
  const ros = ui.mode === 'gather' ? (R.won ? rosetteSvg('#e0a72e', 'Day') : '') : ui.mode === 'solo' && R.won ? rosetteSvg('#c8402f', '1st') : ui.mode === 'local' && !R.shared ? rosetteSvg(R.winner === 0 ? '#c8402f' : '#2f66b3', '1st') : ui.mode !== 'solo' && R.won ? rosetteSvg('#c8402f', '1st') : '';
  const again = v.again || [false, false];
  const waiting = ui.mode !== 'solo' && ui.mode !== 'local' && again[me] && !again[1 - me];
  const asked = ui.mode !== 'solo' && ui.mode !== 'local' && again[1 - me] && !again[me];
  let got = '';
  if (ui.review && ui.mode === 'solo') {
    const r = ui.review;
    const dog = ui.dogNames[r.better.dog];
    const p = preview(r.state, r.better.dog, r.better.to);
    const turn = Math.floor(r.ply / 2) + 1;
    const W = r.state.rules.W;
    const H = r.state.rules.H;
    got = `<div class="gotaway">
      ${miniField(r.state, { arrow: { from: r.state.dogs[r.better.dog], to: r.better.to }, flights: p.flights || [] })}
      <p><strong>The one that got away.</strong> Turn ${turn}: ${esc(dog)} to ${cellName(r.better.to, W, H)} ${r.pens ? `would have penned ${num(r.pens)} at once` : 'was the stronger run'}. You sent ${esc(ui.dogNames[r.played.dog])} to ${cellName(r.played.to, W, H)}.</p>
    </div>`;
  }
  root.innerHTML = `<div class="result${enter ? ' enter' : ''}${R.won || ui.mode === 'local' ? ' won' : ''}" role="dialog" aria-label="Result">
    <div class="result-top">
      ${ros ? `<div class="result-rosette${R.newRosette ? ' new' : ''}">${ros}</div>` : ''}
      <div>
        <h2>${head}</h2>
        <p class="result-line">${line}</p>
        ${ui.mode === 'gather' && R.won && meta.gather.streak > 1 ? `<p class="result-note">${num(meta.gather.streak)[0].toUpperCase()}${num(meta.gather.streak).slice(1)} days running.</p>` : ''}
        ${R.newRosette && ui.mode === 'solo' ? `<p class="result-note">${champion ? 'The red rosette is yours: Champion of the Dale.' : `${esc(ui.rival.short)}’s rosette is yours: ${num(rosettes())} of ${num(RIVALS.length)}.`}</p>` : ''}
        ${asked ? '<p class="result-note">Your friend wants another game.</p>' : ''}
      </div>
    </div>
    ${got}
    <div class="result-btns">
      ${next ? `<button type="button" class="btn primary" data-action="challenge" data-rival="${next.id}">Next: ${esc(next.name)}</button>` : ''}
      ${ui.mode === 'gather' && R.won ? '' : `<button type="button" class="btn${next ? '' : ' primary'}" data-action="again" ${waiting ? 'disabled' : ''}>${waiting ? 'Waiting for your friend…' : ui.mode === 'solo' ? (R.won ? 'Play again' : 'Try again') : ui.mode === 'gather' ? 'Try again' : 'Another game'}</button>`}
      <button type="button" class="btn${ui.mode === 'gather' && R.won ? ' primary' : ' quiet'}" data-action="${ui.mode === 'solo' ? 'ladder' : 'home'}">${ui.mode === 'solo' ? 'The shepherds' : ui.mode === 'gather' ? 'Back' : 'Leave'}</button>
    </div>
  </div>`;
}

// ── status, the day dial and the side column ─────────────────────────────────
function refresh() {
  if (ui.screen !== 'play' || !ui.v || !board) return;
  const v = ui.v;
  const s = v.s;
  const act = canAct();
  if (act && !legalMoves(s).length) {
    // Every dog boxed in (rare): the turn passes by itself.
    toast('None of your dogs can move: the turn passes');
    ui.table.act(mySeat(), { type: 'move', dog: s.turn * s.rules.dogs, to: s.dogs[s.turn * s.rules.dogs], id: v.id, ply: s.ply });
    return;
  }
  board.setSeat(act ? mySeat() : -1);
  board.setTurn(s.over ? -1 : s.turn);
  board.setDanger(s.over || ui.mode === 'gather' ? [] : dangerFor(s, s.turn), s.turn);
  const status = $('#status');
  const go = $('#go');
  let text = '';
  if (s.over) text = '';
  else if (ui.pending >= 0 || ui.hover >= 0) {
    const to = ui.pending >= 0 ? ui.pending : ui.hover;
    const m = ui.moves.find((x) => x.to === to);
    if (m) text = describeMove(m);
  } else if (ui.sel >= 0) text = `${ui.dogNames[ui.sel]}: choose where to stop. Ringed spots are beside a sheep.`;
  else if (act) text = ui.mode === 'gather' ? `Run ${RUNS - v.gather.left + 1} of ${RUNS}: pick a dog.` : ui.mode === 'local' ? `${ui.names[s.turn]} to play: pick a dog.` : 'Your turn: pick a dog.';
  else if (ui.busy) text = '';
  else if (ui.mode === 'gather') text = '';
  else if (ui.mode === 'solo') text = `${ui.rival.short} is whistling…`;
  else if (ui.mode === 'host' && ui.table?.session?.away) text = 'Waiting for your friend to come back…';
  else text = 'Your friend is choosing…';
  if (status.textContent !== text) status.textContent = text;
  const showGo = ui.pending >= 0 && act;
  go.hidden = !showGo;
  if (showGo) go.textContent = `Send ${ui.dogNames[ui.sel]}`;
  // the day
  const left = Math.max(0, Math.ceil((s.rules.cap - s.ply) / 2));
  $('#day').style.setProperty('--t', String(ui.mode === 'gather' ? (RUNS - v.gather.left) / RUNS : Math.min(1, s.ply / s.rules.cap)));
  $('#day-text').textContent = ui.mode === 'gather' ? `Runs left: ${num(v.gather.left)}` : s.over ? '' : left <= 10 ? `Dusk in ${num(left)} turn${left === 1 ? '' : 's'}` : `Turn ${Math.floor(s.ply / 2) + 1}`;
  const series = $('#series');
  if (ui.mode === 'solo') series.textContent = '';
  else if (v.wins[0] + v.wins[1] > 0) series.textContent = `Games: ${ui.names[0]} ${v.wins[0]}, ${ui.names[1]} ${v.wins[1]}`;
  else series.textContent = '';
  const pick = $('#field-pick');
  if (pick) pick.hidden = s.ply > 0 || !!s.over;
  const netLine = $('#net-line');
  if (netLine) netLine.textContent = ui.mode === 'host' ? 'You play red, at the bottom, and led off the first game.' : 'You play blue. Your fold is at the bottom of your screen.';
  // the coach
  const coach = $('#coach');
  const tip = coachLine();
  coach.hidden = !tip;
  if (tip && coach.textContent !== tip) coach.textContent = tip;
  document.body.classList.toggle('coaching', !!tip);
  fit();
}

/** Sheep that `seat`'s rival could pen with a single run from here (ignoring who is winded). */
function dangerFor(s, seat) {
  const t = clone(s);
  t.turn = 1 - seat;
  t.winded = 0;
  const out = new Set();
  for (const m of legalMoves(t)) for (const f of preview(t, m.dog, m.to).flights) if (f.pen === 1 - seat) out.add(f.sheep);
  return [...out];
}

function describeMove(m) {
  const dog = ui.dogNames[ui.sel];
  const where = cellName(m.to, ui.v.s.rules.W, ui.v.s.rules.H);
  if (!m.flights.length) return `${dog} to ${where}: nothing runs.`;
  const n = [0, 0];
  for (const f of m.flights) if (f.pen >= 0) n[f.pen]++;
  const parts = [`${num(m.flights.length)} sheep bolt${m.flights.length === 1 ? 's' : ''}`];
  for (const k of [0, 1]) if (n[k]) parts.push(`${num(n[k])} into ${ui.names[k] === 'You' ? 'your' : `${ui.names[k]}’s`} fold`);
  return `${dog} to ${where}: ${parts.join(', ')}.`;
}

function coachLine() {
  const c = ui.coach;
  if (!c || !ui.v || ui.v.s.over || ui.mode !== 'solo') return '';
  if (!canAct()) return c.moves === 1 && !ui.busy ? 'Tom’s turn. His fold is at the top: a sheep that runs out over that wall is his, whoever scared it.' : '';
  if (ui.sel >= 0) {
    if (c.moves === 0) return 'A dog runs in a straight line, as far as you like. Stop on a ringed spot and the sheep beside it bolt directly away, two squares.';
    return '';
  }
  if (c.moves === 0) return 'Tap one of your dogs: Moss, Fly or Jess, the black and white collies at the bottom.';
  if (c.moves === 1) return 'Get a dog above a sheep and it runs down, toward your fold at the bottom. Out over the bottom wall and it is penned. Six wins.';
  if (c.winded && c.moves <= 5) {
    c.winded = false;
    return 'A sheep that has just run lies down, winded. It won’t move for the very next dog, so Tom’s runs can’t be turned straight back.';
  }
  if (c.moves === 3) return 'A sheep bolting cornerwise into a side wall glances off it. Solid red spots pen a sheep for you; blue ones give Tom one.';
  return '';
}

// ── picking a dog and a place to run ─────────────────────────────────────────
function movesFor(j) {
  const s = ui.v.s;
  return legalMoves(s)
    .filter((m) => m.dog === j)
    .map((m) => {
      const p = preview(s, j, m.to);
      const n = [0, 0];
      for (const f of p.flights) if (f.pen >= 0) n[f.pen]++;
      const kind = n[0] && n[1] ? 'both' : n[0] ? 'pen0' : n[1] ? 'pen1' : p.flights.length ? 'scare' : '';
      return { to: m.to, flights: p.flights, kind };
    });
}

function clearSel() {
  ui.sel = -1;
  ui.moves = [];
  ui.pending = -1;
  ui.hover = -1;
  board?.clearMoves();
}

function pickDog(j) {
  if (!canAct()) return;
  const seat = j < ui.v.s.rules.dogs ? 0 : 1;
  if (seat !== mySeat()) return;
  if (ui.sel === j) {
    clearSel();
    return refresh();
  }
  clearSel();
  S.pick();
  ui.sel = j;
  ui.moves = movesFor(j);
  board.showMoves(j, ui.moves);
  if (ui.coach && ui.coach.step === 0) ui.coach.step = 1;
  refresh();
}

function aim(cell, pending) {
  const m = ui.moves.find((x) => x.to === cell);
  if (!m) return;
  if (pending) ui.pending = cell;
  else ui.hover = cell;
  board.showPreview(ui.sel, cell, m.flights);
  refresh();
}

function onHover(cell) {
  if (ui.sel < 0 || ui.pending >= 0) return;
  if (cell === ui.hover) return;
  if (cell < 0) {
    ui.hover = -1;
    board.showPreview(-1, -1, []);
    return refresh();
  }
  S.tick();
  aim(cell, false);
}

function onMark(cell, pointer) {
  if (ui.sel < 0) return;
  if (cell < 0) {
    if (ui.pending >= 0) {
      ui.pending = -1;
      board.showPreview(-1, -1, []);
    } else clearSel();
    return refresh();
  }
  // A mouse has already seen the preview on hover; a finger gets it on the first tap and sends on the second.
  if (pointer === 'mouse' || pointer === 'key' || ui.pending === cell) return commit(cell);
  S.tick();
  aim(cell, true);
}

function commit(cell) {
  if (!canAct() || ui.sel < 0) return;
  if (!ui.moves.some((m) => m.to === cell)) return S.nope();
  const dog = ui.sel;
  const seat = mySeat();
  const a = { type: 'move', dog, to: cell, id: ui.v.id, ply: ui.v.s.ply };
  clearSel();
  S.click();
  const res = ui.table.act(seat, a);
  if (!res.ok) S.nope();
  refresh();
}

// Keyboard: 1–3 pick a dog; arrows and Q E Z C step a cursor along its lines; Enter sends it.
const KEY_DIRS = { ArrowUp: 0, e: 1, ArrowRight: 2, c: 3, ArrowDown: 4, z: 5, ArrowLeft: 6, q: 7, w: 0, d: 2, x: 4, s: 4, a: 6 };
function onKey(e) {
  if (e.target.closest?.('input, textarea')) return;
  if ($('#modal-root .modal')) {
    if (e.key === 'Escape') closeModal();
    return;
  }
  if (ui.screen === 'title' && e.key === 'Enter' && !e.target.closest?.('button, a')) return doAction(saved.get('solo') ? 'resume' : 'solo');
  if (ui.screen !== 'play') return;
  if (e.key === 'Escape') {
    clearSel();
    return refresh();
  }
  if (!canAct()) return;
  if (/^[1-9]$/.test(e.key)) {
    const D = ui.v.s.rules.dogs;
    const k = Number(e.key) - 1;
    if (k < D) pickDog(mySeat() * D + k);
    return e.preventDefault();
  }
  if (ui.sel < 0) return;
  const key = e.key.length === 1 ? e.key.toLowerCase() : e.key;
  if (key in KEY_DIRS) {
    e.preventDefault();
    stepCursor(board.flip ? (KEY_DIRS[key] + 4) % 8 : KEY_DIRS[key]);
  } else if ((e.key === 'Enter' || e.key === ' ') && !e.target.closest?.('button')) {
    const to = ui.pending >= 0 ? ui.pending : ui.hover;
    if (to >= 0) {
      e.preventDefault();
      commit(to);
    }
  }
}

function stepCursor(dir) {
  const s = ui.v.s;
  const W = s.rules.W;
  const from = s.dogs[ui.sel];
  const DXY = [
    [0, -1], [1, -1], [1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1],
  ];
  const along = (d) => {
    const out = [];
    let x = (from % W) + DXY[d][0];
    let y = ((from / W) | 0) + DXY[d][1];
    while (x >= 0 && x < W && y >= 0 && y < s.rules.H) {
      const c = y * W + x;
      if (!ui.moves.some((m) => m.to === c)) break;
      out.push(c);
      x += DXY[d][0];
      y += DXY[d][1];
    }
    return out;
  };
  const cur = ui.pending;
  const ray = along(dir);
  const back = along((dir + 4) % 8);
  let next = -1;
  if (ray.includes(cur)) next = ray[Math.min(ray.length - 1, ray.indexOf(cur) + 1)];
  else if (back.includes(cur)) next = back.indexOf(cur) > 0 ? back[back.indexOf(cur) - 1] : -1;
  else next = ray[0] ?? -1;
  if (next < 0) {
    ui.pending = -1;
    board.showPreview(-1, -1, []);
    return refresh();
  }
  S.tick();
  aim(next, true);
}

// ── buttons ────────────────────────────────────────────────────────────────
function doAction(action, el = null) {
  switch (action) {
    case 'solo':
      S.click();
      if (!meta.coached && !rosettes()) return startSolo('tom');
      ui.screen = 'ladder';
      return render();
    case 'resume': {
      const r = saved.get('solo');
      if (r?.v === SAVE_VERSION) return startSolo(r.rival, r);
      return doAction('solo');
    }
    case 'ladder':
      leaveTable();
      ui.screen = 'ladder';
      return render();
    case 'challenge':
      S.click();
      return startSolo(el.dataset.rival);
    case 'local':
      S.click();
      return startLocal();
    case 'gather':
      S.click();
      return startGather();
    case 'host':
      S.click();
      return startHost();
    case 'home':
      S.click();
      return goHome();
    case 'field': {
      if (ui.mode === 'local' && ui.table?.s.ply === 0 && board) {
        // Nobody has moved: lay the game out on another field.
        ui.table.field = el.dataset.field;
        ui.table.s = gameOn(el.dataset.field, { first: ui.table.first });
        ui.v = clone(ui.table.view());
        board.mount(ui.v.s, ui.names, ui.dogNames);
        $('#field-pick').innerHTML = `<span>Field for this game</span>${fieldChips(ui.v.field)}`;
        $('#where').textContent = FIELDS[ui.v.field].name;
        clearSel();
        return refresh();
      }
      if (ui.mode === 'local') return;
      ui.net.field = el.dataset.field;
      if (ui.table && ui.mode === 'host' && ui.table.s.ply === 0) {
        // Nobody has moved: swap the field under the lobby.
        ui.table.field = ui.net.field;
        ui.table.s = gameOn(ui.net.field, { first: ui.table.first });
      }
      return render();
    }
    case 'copy':
      navigator.clipboard?.writeText(ui.net.link).then(
        () => toast('Link copied'),
        () => toast('Select the link and copy it by hand'),
      );
      return;
    case 'go':
      if (ui.pending >= 0) commit(ui.pending);
      return;
    case 'again': {
      S.click();
      const res = ui.table?.act(ui.mode === 'guest' ? 1 : 0, { type: 'rematch', id: ui.v.id });
      if (ui.mode === 'local') ui.table?.act(1, { type: 'rematch', id: tableId() });
      if (ui.mode === 'solo' && res?.ok) recordPlay(SLUG);
      if (ui.mode === 'guest' && ui.v) {
        ui.v.again = [ui.v.again?.[0] || false, true];
        renderResult();
      }
      return;
    }
    case 'resign':
      if (!ui.v || ui.v.s.over) return;
      return openModal(`<h2>Call your dogs in?</h2><p>${ui.mode === 'local' ? `${ui.names[ui.v.s.turn]} gives this game up.` : 'You give this game up.'}</p>
        <div class="modal-btns"><button type="button" class="btn primary" data-action="resign-yes">Give up</button><button type="button" class="btn quiet" data-action="close">Keep playing</button></div>`);
    case 'resign-yes':
      closeModal();
      ui.table?.act(mySeat(), { type: 'resign', id: ui.v.id });
      return;
    case 'leave':
      if (ui.mode === 'solo' || ui.mode === 'gather' || !ui.v || ui.v.s.over) return ui.mode === 'solo' ? doAction('ladder') : goHome();
      return openModal(`<h2>Leave the field?</h2><p>${ui.mode === 'local' ? 'This game will be lost.' : 'Your friend will be left waiting.'}</p>
        <div class="modal-btns"><button type="button" class="btn primary" data-action="leave-yes">Leave</button><button type="button" class="btn quiet" data-action="close">Stay</button></div>`);
    case 'leave-yes':
      closeModal();
      return goHome();
    case 'help':
      return openModal(helpHtml(), 'help');
    case 'close':
      return closeModal();
    case 'mute':
      sfx.toggleMute();
      if (!sfx.muted) S.click();
      return renderTools();
    case 'music':
      meta.music = !meta.music;
      saveMeta();
      music.set(meta.music && ui.screen === 'play');
      return renderTools();
    default:
  }
}

function helpHtml() {
  return `<h2>How to play</h2>
    <ul class="rules">
      <li><span class="rule-art">${dogSvg(0)}</span><p><strong>Run one dog a turn.</strong> It goes in a straight line, any of eight ways, as far as you like, and stops where you say. It can’t jump anything.</p></li>
      <li><span class="rule-art">${sheepSvg()}</span><p><strong>Sheep bolt from where it stops.</strong> Every sheep in the eight squares round the dog runs directly away, two squares, stopping short of anything in its way.</p></li>
      <li><span class="rule-art fold-art"></span><p><strong>Out over a home wall is penned.</strong> The bottom wall is yours, the top your rival’s. It counts for whoever owns the wall, whoever scared the sheep. First to six wins.</p></li>
      <li><span class="rule-art wall-art"></span><p><strong>Side walls turn a sheep.</strong> One running cornerwise into a side wall glances off and carries on. One running straight at it just stops.</p></li>
      <li><span class="rule-art winded-art">${sheepSvg()}</span><p><strong>A winded sheep stays put.</strong> A sheep that has just run lies down and ignores the very next dog, so a run can’t be turned straight back.</p></li>
      <li><span class="rule-art sun-art">${sunSvg()}</span><p><strong>Dusk ends it.</strong> After forty turns each the light goes and the fuller fold wins.</p></li>
    </ul>
    <p class="keys">Keys: 1, 2, 3 pick a dog. Arrows and Q, E, Z, C step along its lines. Enter sends it, Esc lets go.</p>
    <div class="modal-btns"><button type="button" class="btn primary" data-action="close">Right</button></div>`;
}

let modalReturn = null;
function openModal(html, cls = '') {
  modalReturn = document.activeElement;
  $('#modal-root').innerHTML = `<div class="modal-back" data-action="close"></div><div class="modal ${cls}" role="dialog" aria-modal="true">${html}</div>`;
  $('#modal-root .btn')?.focus();
}
function closeModal() {
  $('#modal-root').innerHTML = '';
  modalReturn?.focus?.();
  modalReturn = null;
}

document.addEventListener('click', (e) => {
  const el = e.target.closest('[data-action]');
  if (el && !el.disabled) doAction(el.dataset.action, el);
});
document.addEventListener('submit', (e) => {
  if (e.target.id !== 'join-form') return;
  e.preventDefault();
  startGuest($('#join-code').value);
});
document.addEventListener('keydown', onKey);

// ── sizing ─────────────────────────────────────────────────────────────────
function fit() {
  if (ui.screen !== 'play' || !board || !ui.v) return;
  const col = $('#board-col');
  const cap = $('.caption');
  const { W, H } = ui.v.s.rules;
  const wall = 12;
  const availW = col.clientWidth - wall * 2;
  const availH = col.clientHeight - cap.offsetHeight - wall * 2 - 8;
  const cell = Math.max(28, Math.floor(Math.min(availW / W, availH / (H + 1.84), 78)));
  board.root.style.setProperty('--cell', `${cell}px`);
}
function fitDemo() {
  const el = $('#demo');
  if (!el || !demo) return;
  const box = el.parentElement;
  const cell = Math.max(16, Math.floor(Math.min((box.clientWidth - 20) / 7, (box.clientHeight - 20) / 10.84, 64)));
  el.style.setProperty('--cell', `${cell}px`);
}
window.addEventListener('resize', () => {
  fit();
  fitDemo();
});

onHidden(() => music.hidden());
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) music.shown();
  if (ui.mode === 'guest') ui.table?.session?.hidden(document.hidden);
});
window.addEventListener('focus', () => music.shown());

// ── boot ───────────────────────────────────────────────────────────────────
homeLink({ parent: $('#home') });
const hash = new URLSearchParams(location.hash.slice(1));
if (hash.get('join')) startGuest(hash.get('join'));
else if (hash.get('host')) startHost(hash.get('host'));
else render();

// ── debug hooks (npm run check, Chrome testing) ──────────────────────────────
markReady({
  get state() {
    return { screen: ui.screen, mode: ui.mode, busy: ui.busy, sel: ui.sel, pending: ui.pending, result: ui.result, review: ui.review, rival: ui.rival?.id, coach: ui.coach, net: ui.net };
  },
  get view() {
    return ui.v;
  },
  get table() {
    return ui.table;
  },
  meta,
  sfx,
  canAct,
  mySeat,
  skipAnimations(on = true) {
    ui.skip = on;
  },
  /** Resolves when every queued move has been played out on screen. */
  async idle() {
    let q;
    do {
      q = ui.queue;
      await q;
    } while (q !== ui.queue);
    return true;
  },
  startSolo,
  startLocal,
  startGather,
  goHome,
  /** The gather's answer: the runs that pen the most. */
  gatherLine: () => solveGather(ui.v.s, ui.v.gather.left).line,
  /** Play a move through the same path as a click on a dog and a spot. */
  move(dog, to) {
    pickDog(dog);
    if (ui.sel !== dog) return false;
    onMark(to, 'mouse');
    return true;
  },
  /** The move the computer would make for the side to play: { dog, to }. */
  best(depth = 2) {
    const r = think(ui.v.s, { depth, noise: 0 });
    return { dog: r.move >> 8, to: r.move & 255 };
  },
  /** The field as text, for playing by hand from a terminal: A B C your dogs, X Y Z the rival's, o sheep, z winded, # boulder. */
  ascii() {
    const s = ui.v.s;
    const { W, H, dogs: D } = s.rules;
    const g = Array.from({ length: H }, () => Array(W).fill('.'));
    for (const c of s.walls) g[(c / W) | 0][c % W] = '#';
    s.sheep.forEach((c, i) => {
      if (c >= 0) g[(c / W) | 0][c % W] = (s.winded >> i) & 1 ? 'z' : 'o';
    });
    s.dogs.forEach((c, j) => {
      g[(c / W) | 0][c % W] = (j < D ? 'ABC' : 'XYZ')[j % D];
    });
    return `   ${'abcdefgh'.slice(0, W).split('').join(' ')}\n${g.map((r, y) => `${H - y}  ${r.join(' ')}`).join('\n')}\nscore ${s.score.join('-')}  ply ${s.ply}  ${s.over ? 'over' : `seat ${s.turn} to play`}`;
  },
  /** Where a cell is on screen (centre), for real pointer events. */
  cellPoint: (c) => board.cellRect(c),
  /** Put a position on the table: { sheep, dogs, score, turn, winded } (cells; -1 for a penned sheep). */
  stage({ sheep, dogs, score, turn, pennedBy, ply } = {}) {
    const t = ui.table;
    if (!t?.s) return false;
    if (sheep) t.s.sheep = sheep.slice();
    if (dogs) t.s.dogs = dogs.slice();
    if (score) t.s.score = score.slice();
    if (pennedBy) t.s.pennedBy = pennedBy.slice();
    else if (sheep) {
      let a = t.s.score[0];
      t.s.pennedBy = t.s.sheep.map((c) => (c >= 0 ? -1 : a-- > 0 ? 0 : 1));
    }
    if (turn !== undefined) t.s.turn = turn;
    if (ply !== undefined) t.s.ply = ply;
    t.s.winded = 0;
    t.s.over = null;
    ui.v = clone(t.view());
    board.mount(ui.v.s, ui.names, ui.dogNames);
    clearSel();
    refresh();
    t.poke();
    return true;
  },
  /** Show a review on the result card (a real one comes from the worker after a solo game). */
  setReview(r) {
    ui.review = r;
    renderResult();
  },
  /** A good-looking mid-game moment for the thumbnail: a dog picked, a pen on offer. */
  async prepareThumbnail() {
    ui.noSave = true;
    ui.skip = true;
    const keep = meta.coached;
    meta.coached = true;
    leaveTable();
    const rival = RIVALS[2];
    const table = localTable({ field: rival.field, names: ['You', rival.short], humans: [true, true], onChange: () => {} });
    beginPlay({ mode: 'solo', table, names: ['You', rival.short], dogNames: [...YOUR_DOGS, ...rival.dogs], rival });
    meta.coached = keep;
    music.set(false);
    const s = table.s;
    s.sheep = [38, -1, 44, 25, 23, 9, 40, -1, 52, -1, 33];
    s.pennedBy = [-1, 0, -1, -1, -1, -1, -1, 0, -1, 1, -1];
    s.dogs = [29, 24, 55, 16, 4, 46];
    s.score = [2, 1];
    s.ply = 12;
    s.turn = 0;
    s.winded = 1 << 5;
    ui.v = clone(table.view());
    board.mount(ui.v.s, ui.names, ui.dogNames);
    fit();
    refresh();
    pickDog(0);
    const m = ui.moves.find((x) => x.kind === 'pen0') || ui.moves.find((x) => x.kind === 'scare') || ui.moves[0];
    if (m) aim(m.to, true);
    return true;
  },
});
