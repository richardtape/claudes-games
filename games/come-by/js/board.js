// The field: a persistent DOM board whose pieces move by CSS transforms, so runs and bolts animate
// from wherever things stand. It draws a state, plays the engine's events, and shows where a
// picked dog could run. It knows nothing about turns or tables.
//
//   const board = createBoard(el, { flip, names, sounds, skip });
//   board.mount(view.s, names);  board.sync(s);  await board.play(events, s);
//   board.showMoves(dog, moves);  board.showPreview(dog, to, flights);  board.clearMoves();
//   board.onDog = (dog) => ...;  board.onMark = (cell, pointerType) => ...;  board.onHover = (cell | -1) => ...;
import { sheepSvg, dogSvg, boulderSvg } from './art.js';

const FILES = 'abcdefgh';
export const cellName = (c, W, H) => `${FILES[c % W]}${H - ((c / W) | 0)}`;

export function createBoard(root, { flip = false, sounds = {}, skip = () => false, small = false } = {}) {
  let s = null;
  let W = 7;
  let H = 9;
  let names = ['You', 'Rival'];
  let dogNames = [];
  let me = 0; // the seat whose dogs are buttons here (-1: nobody's)
  const el = {};
  let sheepEls = [];
  let dogEls = [];
  let lastPointer = 'mouse';
  const B = {
    root,
    onDog: () => {},
    onMark: () => {},
    onHover: () => {},
    get flip() {
      return flip;
    },
    setFlip(f) {
      flip = f;
    },
    mount,
    sync,
    play,
    showMoves,
    showPreview,
    showTrail,
    setDanger,
    cheer(seat) {
      el.folds[seat]?.classList.add('cheer');
    },
    clearMoves,
    setSeat(seat) {
      me = seat;
      refreshDogs();
    },
    select(dog) {
      dogEls.forEach((d, j) => d.classList.toggle('picked', j === dog));
    },
    setTurn,
    setDay(k) {
      root.style.setProperty('--day', String(k));
    },
    cellRect(c) {
      const r = el.field.getBoundingClientRect();
      const [x, y] = v(c);
      const cw = r.width / W;
      return { x: r.left + (x + 0.5) * cw, y: r.top + (y + 0.5) * cw, w: cw };
    },
    foldEl: (seat) => el.folds[seat],
    dogEl: (j) => dogEls[j],
    sheepEl: (i) => sheepEls[i],
  };

  const nap = (ms) => (skip() ? Promise.resolve() : new Promise((r) => setTimeout(r, ms)));
  /** Board cell or [x, y] to what the viewer sees (the guest looks from the north end). */
  const vxy = (x, y) => (flip ? [W - 1 - x, H - 1 - y] : [x, y]);
  const v = (c) => vxy(c % W, (c / W) | 0);
  const place = (node, x, y) => {
    node.style.setProperty('--x', x);
    node.style.setProperty('--y', y);
    node.style.zIndex = String(10 + Math.round(y * 2));
  };

  function mount(state, nm = names, dn = dogNames) {
    s = state;
    names = nm;
    dogNames = dn;
    W = s.rules.W;
    H = s.rules.H;
    root.classList.add('pitch');
    root.classList.toggle('small', small);
    root.classList.toggle('gather', s.field === 'gather');
    root.style.setProperty('--W', W);
    root.style.setProperty('--H', H);
    const top = flip ? 0 : 1; // the seat whose fold is drawn at the top
    const fold = (seat, where) => `<div class="fold ${where} seat${seat}" data-seat="${seat}">
        <div class="tag"><span class="tag-name"></span><span class="tag-turn" aria-hidden="true"></span></div>
        <div class="slots">${Array.from({ length: s.slots || Math.min(s.rules.target, s.rules.sheep) }, () => '<span class="slot"></span>').join('')}</div>
      </div>`;
    root.innerHTML = `${fold(top, 'top')}
      <div class="field">
        <div class="grass"></div>
        <div class="things"></div>
        <svg class="arrows" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-hidden="true"></svg>
        <div class="marks"></div>
        <div class="pieces"></div>
      </div>
      ${fold(1 - top, 'bottom')}
      <div class="light gold"></div><div class="light dusk"></div>`;
    el.field = root.querySelector('.field');
    el.things = root.querySelector('.things');
    el.arrows = root.querySelector('.arrows');
    el.marks = root.querySelector('.marks');
    el.pieces = root.querySelector('.pieces');
    el.folds = [root.querySelector('.fold.seat0'), root.querySelector('.fold.seat1')];
    el.things.innerHTML = s.walls
      .map((c, k) => {
        const [x, y] = v(c);
        return `<div class="thing boulder" style="--x:${x};--y:${y};z-index:${10 + y * 2}">${boulderSvg(k)}</div>`;
      })
      .join('');
    sheepEls = s.sheep.map((c, i) => {
      const d = document.createElement('div');
      d.className = 'piece sheep';
      d.dataset.sheep = i;
      d.innerHTML = `<span class="spr">${sheepSvg()}</span>`;
      return d;
    });
    dogEls = s.dogs.map((c, j) => {
      const d = document.createElement('button');
      const seat = j < s.rules.dogs ? 0 : 1;
      d.type = 'button';
      d.className = `piece dog seat${seat}`;
      d.dataset.dog = j;
      d.innerHTML = `<span class="spr">${dogSvg(seat)}</span>${small ? '' : `<span class="dog-key" aria-hidden="true">${(j % s.rules.dogs) + 1}</span>`}`;
      return d;
    });
    el.pieces.append(...sheepEls, ...dogEls);
    sync(s);
  }

  function refreshDogs() {
    if (!s) return;
    dogEls.forEach((d, j) => {
      const seat = j < s.rules.dogs ? 0 : 1;
      const mine = seat === me;
      d.disabled = !mine;
      d.tabIndex = mine ? 0 : -1;
      d.classList.toggle('mine', mine);
      const nm = dogNames[j] || `Dog ${j + 1}`;
      d.setAttribute('aria-label', `${nm}, ${names[seat]}${names[seat] === 'You' ? 'r' : '’s'} dog, on ${cellName(s.dogs[j], W, H)}`);
    });
  }

  /** Snap everything to a state (no animation). */
  function sync(state) {
    s = state;
    root.classList.add('instant');
    s.dogs.forEach((c, j) => {
      const [x, y] = v(c);
      place(dogEls[j], x, y);
    });
    for (const f of el.folds) {
      f.querySelectorAll('.penned').forEach((n) => n.remove());
      f.classList.remove('cheer');
    }
    s.sheep.forEach((c, i) => {
      const node = sheepEls[i];
      if (c < 0) {
        node.remove();
        addToFold(s.pennedBy[i], false);
        return;
      }
      if (!node.isConnected) el.pieces.append(node);
      node.classList.remove('gone', 'bolting');
      const [x, y] = v(c);
      place(node, x, y);
      node.classList.toggle('winded', !!((s.winded >> i) & 1));
    });
    el.folds.forEach((f, seat) => {
      f.querySelector('.tag-name').textContent = names[seat];
      f.querySelector('.tag').classList.toggle('long', names[seat].length > 8);
      f.dataset.count = s.score[seat];
      f.setAttribute('aria-label', `${names[seat]}: ${s.score[seat]} of ${s.rules.target} penned`);
    });
    refreshDogs();
    setTurn(s.over ? -1 : s.turn);
    B.setDay(Math.min(1, s.ply / s.rules.cap));
    void root.offsetWidth;
    root.classList.remove('instant');
  }

  function setTurn(seat) {
    el.folds?.forEach((f, k) => f.classList.toggle('turn', k === seat));
  }

  function addToFold(seat, pop = true) {
    const f = el.folds[seat];
    const slot = [...f.querySelectorAll('.slot')].find((n) => !n.firstChild);
    if (!slot) return null;
    const p = document.createElement('span');
    p.className = `penned${pop ? ' pop' : ''}`;
    p.innerHTML = sheepSvg();
    slot.append(p);
    return p;
  }

  function puff(c, cls = 'dust') {
    if (skip()) return;
    const [x, y] = v(c);
    const d = document.createElement('div');
    d.className = `fx ${cls}`;
    d.style.setProperty('--x', x);
    d.style.setProperty('--y', y);
    d.innerHTML = '<i></i><i></i><i></i><i></i><i></i>';
    el.field.append(d);
    setTimeout(() => d.remove(), 700);
  }

  /** Play one move's events, then settle on `after` (the state once they have happened). */
  async function play(events, after) {
    clearMoves();
    const run = events.find((e) => e.type === 'run');
    const flees = events.filter((e) => e.type === 'flee');
    if (run) {
      const node = dogEls[run.dog];
      const [x0, y0] = v(run.from);
      const [x1, y1] = v(run.to);
      const dist = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0));
      const ms = 130 + 62 * dist;
      if (x1 !== x0) node.classList.toggle('left', x1 < x0);
      node.style.setProperty('--dur', `${ms}ms`);
      node.classList.add('running');
      sounds.whistle?.(run.seat);
      await nap(140);
      sounds.run?.(dist, ms);
      place(node, x1, y1);
      await nap(ms);
      node.classList.remove('running');
      if (flees.length) {
        sounds.bark?.();
        puff(run.to);
        node.classList.add('woof');
        setTimeout(() => node.classList.remove('woof'), 260);
        await nap(90);
      } else sounds.thud?.();
    }
    if (flees.length) {
      const STEP = 135;
      let longest = 0;
      let pens = 0;
      flees.forEach((f, k) => {
        const node = sheepEls[f.sheep];
        const path = f.path || [];
        node.classList.add('bolting');
        node.classList.remove('winded');
        node.style.setProperty('--dur', `${STEP}ms`);
        sounds.baa?.(f.sheep, k * 0.05);
        sounds.hooves?.(k * 0.05);
        longest = Math.max(longest, path.length - 1);
        for (let p = 1; p < path.length; p++) {
          setTimeout(
            () => {
              const [x, y] = vxy(path[p][0], path[p][1]);
              const [px] = vxy(path[p - 1][0], path[p - 1][1]);
              if (x !== px) node.classList.toggle('left', x < px);
              place(node, x, y);
            },
            skip() ? 0 : (p - 1) * STEP,
          );
        }
        if (f.pen >= 0) {
          const order = pens++;
          setTimeout(
            () => {
              node.classList.add('gone');
              sounds.pen?.(f.pen, order);
              const p = addToFold(f.pen);
              el.folds[f.pen].classList.add('scored');
              setTimeout(() => el.folds[f.pen].classList.remove('scored'), 900);
              B.onPen?.(f.pen, p);
            },
            skip() ? 0 : (path.length - 1) * STEP - 30,
          );
        }
      });
      await nap(longest * STEP + (pens ? 420 : 120));
      for (const f of flees) sheepEls[f.sheep].classList.remove('bolting');
    }
    sync(after);
    showTrail(events);
  }

  // ── where a picked dog could run ───────────────────────────────────────────
  /** moves: [{ to, flights, kind }] with kind '' | 'scare' | 'pen0' | 'pen1' | 'both'. */
  function showMoves(dog, moves) {
    B.select(dog);
    el.arrows.classList.remove('trail');
    el.arrows.innerHTML = '';
    el.marks.innerHTML = moves
      .map((m) => {
        const [x, y] = v(m.to);
        const what = m.kind === '' ? 'nothing runs' : m.kind === 'scare' ? `${m.flights.length} sheep run` : describePens(m);
        return `<button type="button" class="mark ${m.kind}" data-cell="${m.to}" style="--x:${x};--y:${y}" aria-label="Run to ${cellName(m.to, W, H)}: ${what}"><i></i></button>`;
      })
      .join('');
    root.classList.add('choosing');
  }
  function describePens(m) {
    const n = [0, 0];
    for (const f of m.flights) if (f.pen >= 0) n[f.pen]++;
    return [0, 1]
      .filter((k) => n[k])
      .map((k) => `${n[k]} into ${names[k] === 'You' ? 'your' : `${names[k]}’s`} fold`)
      .join(', ');
  }

  function arrowsHtml(from, to, flights) {
    const half = 0.5;
    const pt = (x, y) => {
      const [a, b] = vxy(x, y);
      return [a + half, b + half];
    };
    let out = '';
    if (from >= 0 && to >= 0) out += `<polyline class="dogline" points="${pt(from % W, (from / W) | 0).join(',')} ${pt(to % W, (to / W) | 0).join(',')}"/>`;
    for (const f of flights || []) {
      const pts = f.path.map(([x, y], k) => {
        // Stop a penned sheep's arrow just over the wall rather than a whole cell beyond it.
        if (f.pen >= 0 && k === f.path.length - 1) {
          const [px, py] = f.path[k - 1] || [x, y];
          return pt(px + (x - px) * 0.62, py + (y - py) * 0.62);
        }
        return pt(x, y);
      });
      // Start clear of the sheep's face: a third of the way along the first leg.
      if (pts.length > 1) pts[0] = [pts[0][0] + (pts[1][0] - pts[0][0]) * 0.36, pts[0][1] + (pts[1][1] - pts[0][1]) * 0.36];
      const cls = f.pen >= 0 ? `pen pen${f.pen}` : 'flee';
      const [ex, ey] = pts[pts.length - 1];
      const [qx, qy] = pts[pts.length - 2] || pts[0];
      const ang = (Math.atan2(ey - qy, ex - qx) * 180) / Math.PI;
      const line = pts.map((p) => p.join(',')).join(' ');
      out += `<g class="${cls}"><polyline class="under" points="${line}"/><polyline points="${line}"/>
        <path class="head" d="M.06 0l-.3 -.17v.34z" transform="translate(${ex} ${ey}) rotate(${ang})"/></g>`;
    }
    return out;
  }

  function showPreview(dog, to, flights) {
    el.arrows.classList.remove('trail');
    el.arrows.innerHTML = dog >= 0 && to >= 0 ? arrowsHtml(s.dogs[dog], to, flights) : '';
    el.marks.querySelectorAll('.mark').forEach((m) => m.classList.toggle('aim', Number(m.dataset.cell) === to));
  }

  /** Leave the last move drawn faintly (where the dog ran, where each sheep went) until the next pick. */
  function showTrail(events) {
    const run = events.find((e) => e.type === 'run');
    if (!run || !el.arrows) return;
    el.arrows.classList.add('trail');
    el.arrows.innerHTML = arrowsHtml(run.from, run.to, events.filter((e) => e.type === 'flee'));
  }

  /** Ring the sheep a seat's rival could pen with one run. */
  function setDanger(list, seat) {
    sheepEls.forEach((n, i) => {
      n.classList.toggle('danger', list.includes(i));
      n.classList.toggle('danger1', list.includes(i) && seat === 1);
    });
  }

  function clearMoves() {
    if (!el.marks) return;
    el.marks.innerHTML = '';
    if (!el.arrows.classList.contains('trail')) el.arrows.innerHTML = '';
    root.classList.remove('choosing');
    B.select(-1);
  }

  // ── input ─────────────────────────────────────────────────────────────────
  root.addEventListener('pointerdown', (e) => {
    lastPointer = e.pointerType || 'mouse';
  });
  root.addEventListener('click', (e) => {
    const dog = e.target.closest('.dog');
    if (dog && !dog.disabled) return B.onDog(Number(dog.dataset.dog));
    const mark = e.target.closest('.mark');
    // A click with no pointer behind it came from the keyboard (Enter on a focused spot).
    if (mark) return B.onMark(Number(mark.dataset.cell), e.detail === 0 ? 'key' : lastPointer);
    if (e.target.closest('.field')) B.onMark(-1, lastPointer);
  });
  root.addEventListener('pointermove', (e) => {
    if (e.pointerType !== 'mouse') return;
    const mark = e.target.closest?.('.mark');
    B.onHover(mark ? Number(mark.dataset.cell) : -1);
  });
  root.addEventListener('pointerleave', () => B.onHover(-1));
  root.addEventListener('focusin', (e) => {
    const mark = e.target.closest?.('.mark');
    if (mark) B.onHover(Number(mark.dataset.cell));
  });

  return B;
}

/** A small still picture of a position (ladder cards, the one that got away). `arrow` = { from, to }. */
export function miniField(s, { arrow = null, flip = false, flights = [] } = {}) {
  const { W, H } = s.rules;
  const p = (c) => {
    const x = c % W;
    const y = (c / W) | 0;
    return flip ? [W - 1 - x + 0.5, H - 1 - y + 0.5] : [x + 0.5, y + 0.5];
  };
  const q = (x, y) => (flip ? [W - 1 - x + 0.5, H - 1 - y + 0.5] : [x + 0.5, y + 0.5]);
  let out = `<svg class="mini" viewBox="-0.25 -0.25 ${W + 0.5} ${H + 0.5}" aria-hidden="true" focusable="false"><rect x="-0.25" y="-0.25" width="${W + 0.5}" height="${H + 0.5}" rx=".3" class="mini-wall"/><rect width="${W}" height="${H}" class="mini-grass"/>`;
  for (let y = 0; y < H; y++) for (let x = (y + 1) % 2; x < W; x += 2) out += `<rect x="${x}" y="${y}" width="1" height="1" class="mini-alt"/>`;
  for (const c of s.walls) {
    const [x, y] = p(c);
    out += `<rect x="${x - 0.36}" y="${y - 0.3}" width=".72" height=".6" rx=".22" class="mini-rock"/>`;
  }
  s.sheep.forEach((c) => {
    if (c < 0) return;
    const [x, y] = p(c);
    out += `<circle cx="${x}" cy="${y}" r=".3" class="mini-sheep"/>`;
  });
  s.dogs.forEach((c, j) => {
    const [x, y] = p(c);
    out += `<circle cx="${x}" cy="${y}" r=".34" class="mini-dog seat${j < s.rules.dogs ? 0 : 1}"/>`;
  });
  for (const f of flights) {
    const pts = f.path.map(([x, y]) => q(x, y).join(',')).join(' ');
    out += `<polyline points="${pts}" class="mini-flee${f.pen >= 0 ? ` pen${f.pen}` : ''}"/>`;
  }
  if (arrow) {
    const [x0, y0] = p(arrow.from);
    const [x1, y1] = p(arrow.to);
    out += `<line x1="${x0}" y1="${y0}" x2="${x1}" y2="${y1}" class="mini-arrow"/><circle cx="${x1}" cy="${y1}" r=".2" class="mini-arrow-end"/>`;
  }
  return `${out}</svg>`;
}
