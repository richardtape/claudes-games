// Come By: the rules. Pure and DOM-free (node tests, the simulator, the bot and the page share it).
//
// A walled field, W wide and H deep. Cell c = y * W + x, with y = 0 at the north wall. Seat 0 pens
// to the south (sheep leaving over the south edge through the gate), seat 1 to the north.
// On your turn you run one dog in a straight line (8 directions, any distance, no jumping).
// Where it stops, every sheep in the 8 cells around it bolts directly away, up to `flee` cells,
// stopping short of anything in its way. A sheep that runs out through a gate is penned for the
// shepherd whose gate it is, whoever scared it. First to `target` wins; at dusk (`cap` plies) the
// fuller pen wins.
//
// The game state is plain JSON (a save is JSON.stringify). Search code works on a `pos`: the same
// position as typed arrays with make/unmake.

export const VERSION = 1;

// N, NE, E, SE, S, SW, W, NW (y grows southward).
export const DX = [0, 1, 1, 1, 0, -1, -1, -1];
export const DY = [-1, -1, 0, 1, 1, 1, 0, -1];
export const DIR_NAMES = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];

export const EMPTY = 0;
export const WALL = 1;
export const SHEEP = 16; // board value SHEEP + sheep index
export const DOG = 64; // board value DOG + dog index (seat 0's dogs first)

export const DEFAULT_RULES = {
  W: 7,
  H: 9,
  dogs: 3,
  sheep: 11,
  flee: 2, // how far a scared sheep runs
  diag: true, // sheep diagonally next to the dog bolt too
  range: 0, // a dog's longest run (0 = any distance)
  target: 6, // sheep to win
  cap: 80, // plies until dusk
  gate: null, // gate columns (null = the whole wall is open)
  winded: true, // a sheep that has just run can't be scared on the very next turn
  yard: 0, // rows by each gate that the rival's dogs may not enter
  bounce: true, // a sheep bolting diagonally into the outer wall glances off it
};

export const mirror = (c, W, H) => W * H - 1 - c;
export const xy = (c, W) => [c % W, (c / W) | 0];

/** The standard opening: dogs spread along each home wall, the flock in a lattice round the middle. */
export function standardLayout(rules) {
  const { W, H, dogs: D, sheep: n } = rules;
  const dogCols = [];
  for (let i = 0; i < D; i++) dogCols.push(Math.round(((i + 0.5) * W) / D - 0.5));
  const dogs = [...dogCols.map((x) => (H - 1) * W + x), ...dogCols.map((x) => W - 1 - x)];
  const cx = (W - 1) / 2;
  const cy = (H - 1) / 2;
  const parity = (Math.round(cx) + Math.round(cy)) & 1;
  const cells = [];
  for (let y = 1; y < H - 1; y++)
    for (let x = 0; x < W; x++) {
      if (((x + y) & 1) !== parity) continue;
      const c = y * W + x;
      if (c > mirror(c, W, H)) continue;
      cells.push({ c, d: (x - cx) ** 2 * 0.8 + (y - cy) ** 2 });
    }
  cells.sort((a, b) => a.d - b.d || a.c - b.c);
  const sheep = [];
  for (const { c } of cells) {
    if (sheep.length >= n) break;
    const m = mirror(c, W, H);
    if (m === c) {
      if (n % 2) sheep.push(c);
    } else if (sheep.length + 2 <= n) sheep.push(c, m);
  }
  return { dogs, sheep, walls: [] };
}

/** A new game. `layout` = { dogs, sheep, walls } (cells); `first` is the seat that moves first. */
export function newGame({ rules = {}, layout = null, first = 0, field = 'standard' } = {}) {
  const r = { ...DEFAULT_RULES, ...rules };
  const L = layout || standardLayout(r);
  return {
    v: VERSION,
    rules: r,
    field,
    walls: L.walls.slice(),
    sheep: L.sheep.slice(), // cell, or -1 once penned
    pennedBy: L.sheep.map(() => -1),
    dogs: L.dogs.slice(), // seat 0's dogs, then seat 1's
    score: [0, 0],
    turn: first,
    first,
    ply: 0,
    over: null, // { winner: 0 | 1 | -1 (shared), why: 'pens' | 'dusk' }
    winded: 0, // bitmask: sheep that ran on the last move
    log: [], // every move as [dog, to]
  };
}

export function toPos(s) {
  const { W, H } = s.rules;
  const board = new Int16Array(W * H);
  for (const w of s.walls) board[w] = WALL;
  s.sheep.forEach((c, i) => {
    if (c >= 0) board[c] = SHEEP + i;
  });
  s.dogs.forEach((c, j) => {
    board[c] = DOG + j;
  });
  const gate = new Uint8Array(W);
  for (let x = 0; x < W; x++) gate[x] = !s.rules.gate || s.rules.gate.includes(x) ? 1 : 0;
  return {
    W,
    H,
    D: s.rules.dogs,
    flee: s.rules.flee,
    step: s.rules.diag ? 1 : 2,
    range: s.rules.range || 99,
    target: s.rules.target,
    cap: s.rules.cap,
    gate,
    board,
    sheep: Int16Array.from(s.sheep),
    dogs: Int16Array.from(s.dogs),
    score: s.score.slice(),
    left: s.sheep.filter((c) => c >= 0).length,
    windRule: s.rules.winded ? 1 : 0,
    winded: s.winded || 0, // bitmask of the sheep that ran on the last move
    yard: s.rules.yard || 0,
    bounce: s.rules.bounce ? 1 : 0,
    turn: s.turn,
    ply: s.ply,
  };
}

export const encode = (dog, to) => (dog << 8) | to;
export const moveDog = (mv) => mv >> 8;
export const moveTo = (mv) => mv & 255;

/** Every legal move for the side to move, encoded; returns how many were written to `out`. */
export function genMoves(pos, out) {
  const { W, H, D, board, dogs, range } = pos;
  let n = 0;
  const j0 = pos.turn * D;
  // Rows a dog of this seat may stand in (the rival's yard is out of bounds).
  const yLo = pos.turn === 0 ? pos.yard : 0; // seat 0 keeps out of the north yard
  const yHi = pos.turn === 1 ? H - 1 - pos.yard : H - 1; // seat 1 keeps out of the south yard
  for (let j = j0; j < j0 + D; j++) {
    const from = dogs[j];
    const fx = from % W;
    const fy = (from / W) | 0;
    for (let d = 0; d < 8; d++) {
      let x = fx + DX[d];
      let y = fy + DY[d];
      let k = 0;
      while (x >= 0 && x < W && y >= 0 && y < H && k < range) {
        const c = y * W + x;
        if (board[c] !== EMPTY) break;
        if (y >= yLo && y <= yHi) out[n++] = (j << 8) | c;
        x += DX[d];
        y += DY[d];
        k++;
      }
    }
  }
  return n;
}

/**
 * Play a move on a pos. Returns the record `unmake` needs: { j, from, f: [sheep, from, to, pen, dir, ...] }
 * (to = -1 and pen = the seat when the sheep was penned). mv < 0 passes.
 */
export function make(pos, mv) {
  const rec = { j: -1, from: -1, f: [], w: pos.winded, paths: pos.trace ? [] : null };
  const tired = pos.windRule ? pos.winded : 0;
  let ran = 0;
  if (mv >= 0) {
    const { W, H, board, dogs, sheep, flee, gate } = pos;
    const j = mv >> 8;
    const to = mv & 255;
    rec.j = j;
    rec.from = dogs[j];
    board[rec.from] = EMPTY;
    board[to] = DOG + j;
    dogs[j] = to;
    const tx = to % W;
    const ty = (to / W) | 0;
    for (let d = 0; d < 8; d += pos.step) {
      let dx = DX[d];
      let dy = DY[d];
      const x = tx + dx;
      const y = ty + dy;
      if (x < 0 || x >= W || y < 0 || y >= H) continue;
      const c = y * W + x;
      const v = board[c];
      if (v < SHEEP || v >= DOG) continue;
      if (tired & (1 << (v - SHEEP))) continue;
      let cx = x;
      let cy = y;
      let steps = 0;
      let pen = -1;
      const path = pos.trace ? [[x, y]] : null;
      while (steps < flee) {
        let nx = cx + dx;
        let ny = cy + dy;
        if (nx < 0 || nx >= W) {
          // A side wall: a sheep running at it squarely stops; one running diagonally glances off.
          if (dy === 0 || !pos.bounce) break;
          dx = -dx;
          nx = cx + dx;
        }
        if (ny < 0 || ny >= H) {
          if (gate[nx]) {
            pen = ny < 0 ? 1 : 0;
            if (path) path.push([nx, ny]);
            break;
          }
          // A closed stretch of the home wall: the same glance.
          if (dx === 0 || !pos.bounce) break;
          dy = -dy;
          ny = cy + dy;
        }
        if (board[ny * W + nx] !== EMPTY) break;
        cx = nx;
        cy = ny;
        steps++;
        if (path) path.push([nx, ny]);
      }
      const i = v - SHEEP;
      if (path && (pen >= 0 || steps > 0)) rec.paths.push(path);
      if (pen >= 0) {
        board[c] = EMPTY;
        sheep[i] = -1;
        pos.score[pen]++;
        pos.left--;
        rec.f.push(i, c, cy * W + cx, pen, d);
      } else if (steps > 0) {
        const n = cy * W + cx;
        board[c] = EMPTY;
        board[n] = v;
        sheep[i] = n;
        rec.f.push(i, c, n, -1, d);
        ran |= 1 << i;
      }
    }
  }
  pos.winded = ran;
  pos.turn ^= 1;
  pos.ply++;
  return rec;
}

export function unmake(pos, rec) {
  pos.turn ^= 1;
  pos.ply--;
  pos.winded = rec.w;
  if (rec.j < 0) return;
  const { board, dogs, sheep } = pos;
  const f = rec.f;
  for (let k = f.length - 5; k >= 0; k -= 5) {
    const i = f[k];
    const pen = f[k + 3];
    if (pen >= 0) {
      pos.score[pen]--;
      pos.left++;
    } else board[f[k + 2]] = EMPTY;
    board[f[k + 1]] = SHEEP + i;
    sheep[i] = f[k + 1];
  }
  board[dogs[rec.j]] = EMPTY;
  dogs[rec.j] = rec.from;
  board[rec.from] = DOG + rec.j;
}

/** -1 while the game goes on; else the winning seat, or 2 for a shared day. */
export function outcome(pos) {
  if (pos.score[0] >= pos.target) return 0;
  if (pos.score[1] >= pos.target) return 1;
  if (pos.left === 0 || pos.ply >= pos.cap) return pos.score[0] > pos.score[1] ? 0 : pos.score[1] > pos.score[0] ? 1 : 2;
  return -1;
}

const scratch = new Int32Array(256);

/** Legal moves as [{ dog, to }] (dog is an index into s.dogs). */
export function legalMoves(s) {
  if (s.over) return [];
  const pos = toPos(s);
  const n = genMoves(pos, scratch);
  const out = [];
  for (let k = 0; k < n; k++) out.push({ dog: scratch[k] >> 8, to: scratch[k] & 255 });
  return out;
}

function flightsOf(rec, W) {
  const out = [];
  for (let k = 0; k < rec.f.length; k += 5) {
    const from = rec.f[k + 1];
    const to = rec.f[k + 2];
    const steps = Math.max(Math.abs((to % W) - (from % W)), Math.abs(((to / W) | 0) - ((from / W) | 0)));
    // path: every [x, y] the sheep stands on, start included; a penned sheep's last point is outside the wall.
    out.push({ sheep: rec.f[k], from, to, pen: rec.f[k + 3], dir: rec.f[k + 4], steps, path: rec.paths ? rec.paths[k / 5] : null });
  }
  return out;
}

/** What a move would do, without playing it: { ok, flights: [{ sheep, from, to, pen, dir, steps }] }. */
export function preview(s, dog, to) {
  if (s.over) return { ok: false, why: 'over' };
  const pos = toPos(s);
  const n = genMoves(pos, scratch);
  const mv = encode(dog, to);
  let legal = false;
  for (let k = 0; k < n; k++) if (scratch[k] === mv) legal = true;
  if (!legal) return { ok: false, why: 'illegal' };
  pos.trace = true;
  const rec = make(pos, mv);
  return { ok: true, flights: flightsOf(rec, pos.W), score: pos.score.slice() };
}

/**
 * Play a move. Returns { ok, events }: 'run' { dog, from, to }, 'flee' { sheep, from, to, pen, dir,
 * steps } (pen = the seat whose pen it ran into, or -1), 'over' { winner, why }.
 */
export function play(s, dog, to) {
  if (s.over) return { ok: false, why: 'over' };
  const pos = toPos(s);
  const n = genMoves(pos, scratch);
  let mv = encode(dog, to);
  if (n === 0) mv = -1; // boxed in: the turn passes
  else {
    let legal = false;
    for (let k = 0; k < n; k++) if (scratch[k] === mv) legal = true;
    if (!legal) return { ok: false, why: 'illegal' };
  }
  const events = [];
  pos.trace = true;
  const rec = make(pos, mv);
  if (mv >= 0) {
    events.push({ type: 'run', dog, seat: dog < pos.D ? 0 : 1, from: rec.from, to });
    for (const f of flightsOf(rec, pos.W)) {
      events.push({ type: 'flee', ...f });
      if (f.pen >= 0) {
        s.sheep[f.sheep] = -1;
        s.pennedBy[f.sheep] = f.pen;
      } else s.sheep[f.sheep] = f.to;
    }
    s.dogs[dog] = to;
    s.log.push([dog, to]);
  } else s.log.push([-1, -1]);
  s.score = pos.score.slice();
  s.winded = pos.winded;
  s.turn = pos.turn;
  s.ply = pos.ply;
  const o = outcome(pos);
  if (o >= 0) {
    s.over = { winner: o === 2 ? -1 : o, why: s.score[0] >= pos.target || s.score[1] >= pos.target ? 'pens' : 'dusk' };
    events.push({ type: 'over', ...s.over });
  }
  return { ok: true, events };
}

/** Plies left before dusk. */
export const pliesLeft = (s) => Math.max(0, s.rules.cap - s.ply);

/**
 * A layout from a picture, north wall first: '.' grass, 'o' sheep, 'A' a seat 0 dog, 'V' a seat 1
 * dog, '#' a boulder. Returns { W, H, dogs, sheep, walls }.
 */
export function parseField(rows) {
  const grid = rows.map((r) => r.replace(/\s+/g, ''));
  const H = grid.length;
  const W = grid[0].length;
  const out = { W, H, dogs: [], sheep: [], walls: [] };
  const north = [];
  grid.forEach((row, y) => {
    if (row.length !== W) throw new Error(`row ${y} is ${row.length} wide, not ${W}`);
    [...row].forEach((ch, x) => {
      const c = y * W + x;
      if (ch === 'o') out.sheep.push(c);
      else if (ch === 'A') out.dogs.push(c);
      else if (ch === 'V') north.push(c);
      else if (ch === '#') out.walls.push(c);
      else if (ch !== '.') throw new Error(`unknown field character "${ch}"`);
    });
  });
  if (out.dogs.length !== north.length) throw new Error('each seat needs the same number of dogs');
  out.dogs.push(...north.reverse());
  return out;
}

/** A new game on a parsed field (its size, dog and sheep counts override the rules given). */
export function fieldGame(rows, { rules = {}, first = 0, field = 'custom' } = {}) {
  const L = parseField(rows);
  return newGame({ rules: { ...rules, W: L.W, H: L.H, dogs: L.dogs.length / 2, sheep: L.sheep.length }, layout: L, first, field });
}
