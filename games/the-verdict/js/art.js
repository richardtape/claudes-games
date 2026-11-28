// The Verdict: courtroom-sketch portraits as SVG strings.
//
// Charcoal contours on toned paper with pastel fills laid a little off the lines and
// white chalk highlights. Everything is deterministic: a seed (or a fixed character id)
// plus a mood always draws the same picture, and the parts of a face that don't change
// with the mood (hair, clothes, jitter of the head contour) are seeded by part name, so
// a juror stays the same person from stern to swayed. No DOM, no filters, no ids:
// works in node and many copies can sit on one page.
//
// API
//   jurorLook(seed)            -> plain JSON look
//   jurorSvg(look, mood)       mood: stern | thinking | swayed | guilty
//   characterSvg(id, mood)     id: pell ortega grimsby dunmore crane ironside appeal counsel;
//                              mood: calm | argue | rattled
//   defendantSvg(seed, mood)   mood: worried | relieved | despair
//   suitIcon(suit)             evidence | testimony | rhetoric | procedure (24x24, currentColor)

const INK = '#29282d';
const CHALK = '#f3f1e8';

// ---------------------------------------------------------------- randomness

function mulberry32(a) {
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hash(s) {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

// ---------------------------------------------------------------- palette

const SKINS = ['#f0d0bb', '#e3b994', '#cf9f78', '#ad7b58', '#8a5a40', '#6c4434'];
const HAIRC = {
  black: '#38322f',
  dark: '#5c4130',
  auburn: '#a8573a',
  blond: '#dcbb67',
  grey: '#a3a19b',
  white: '#ebe8de',
};
const CLOTHES = {
  slate: '#6f85a4',
  moss: '#7d8b55',
  rust: '#b0623f',
  plum: '#7e5571',
  mustard: '#c9a24c',
  grey: '#8f8e8b',
  navy: '#45516f',
  brown: '#7b5b44',
  cream: '#e2d7bc',
  teal: '#5f8b84',
  charcoal: '#4c4b52',
  burgundy: '#87444b',
};
const SHIRTS = { white: '#ede8db', blue: '#bccbd9', pink: '#e4c4bd', cream: '#e7dcbf' };
const GOWNS = { black: '#3a393f', red: '#a7442e' };
const WIG = '#dcd8cb';
const LIPS = '#b86f69';
const BLUSH = '#d9847c';

function mix(a, b, t) {
  const pa = parseInt(a.slice(1), 16);
  const pb = parseInt(b.slice(1), 16);
  const ch = (p, s) => (p >> s) & 255;
  const c = (s) => Math.round(ch(pa, s) * (1 - t) + ch(pb, s) * t);
  return '#' + ((1 << 24) | (c(16) << 16) | (c(8) << 8) | c(0)).toString(16).slice(1);
}

// ---------------------------------------------------------------- path helpers

const n1 = (v) => {
  const r = Math.round(v * 10) / 10;
  if (r === 0) return '0';
  const t = String(r);
  return r > -1 && r < 1 ? t.replace('0.', '.') : t;
};
// "x y", with the space dropped before a negative y
const P = (p) => {
  const y = n1(p[1]);
  return n1(p[0]) + (y[0] === '-' ? '' : ' ') + y;
};

// Catmull-Rom through the points, as cubic Beziers.
function crD(pts, closed) {
  const n = pts.length;
  if (n === 2 && !closed) return 'M' + P(pts[0]) + 'L' + P(pts[1]);
  const g = (i) => (closed ? pts[(i + n) % n] : pts[Math.max(0, Math.min(n - 1, i))]);
  let d = 'M' + P(pts[0]);
  const m = closed ? n : n - 1;
  for (let i = 0; i < m; i++) {
    const p0 = g(i - 1), p1 = g(i), p2 = g(i + 1), p3 = g(i + 2);
    const c1 = [p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6];
    const c2 = [p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6];
    // uniform Catmull-Rom: each first control point mirrors the last one, so S can stand in for C
    d += i === 0 ? 'C' + P(c1) + ' ' + P(c2) + ' ' + P(p2) : 'S' + P(c2) + ' ' + P(p2);
  }
  return d + (closed ? 'Z' : '');
}

function sharpD(pts, closed) {
  return 'M' + pts.map(P).join('L') + (closed ? 'Z' : '');
}

function ell(cx, cy, rx, ry, n = 10, rot = 0) {
  const pts = [];
  for (let i = 0; i < n; i++) {
    const a = rot + (i / n) * Math.PI * 2;
    pts.push([cx + Math.cos(a) * rx, cy + Math.sin(a) * ry]);
  }
  return pts;
}

function capsule(base, tip, w) {
  const dx = tip[0] - base[0], dy = tip[1] - base[1];
  const l = Math.hypot(dx, dy) || 1;
  const ux = dx / l, uy = dy / l, nx = -uy * w / 2, ny = ux * w / 2;
  return [
    [base[0] - nx, base[1] - ny],
    [tip[0] - nx, tip[1] - ny],
    [tip[0] + ux * w * 0.45, tip[1] + uy * w * 0.45],
    [tip[0] + nx, tip[1] + ny],
    [base[0] + nx, base[1] + ny],
  ];
}

const mirror = (pts, cx = 50) => pts.map(([x, y]) => [2 * cx - x, y]);

// A sketching hand: every mark is jittered from a seed named after the part it draws.
class Pen {
  constructor(key) {
    this.key = key;
    this.o = [];
    this.wk = 1; // stroke-width factor (the head is drawn scaled up)
  }
  r(part) {
    return mulberry32(hash(this.key + '|' + part));
  }
  raw(s) {
    this.o.push(s);
  }
  // Pastel fill laid a little off the line.
  fill(pts, color, part, { off = 1.2, jit = 0.5, op = 0.86, sharp = false } = {}) {
    const r = this.r(part);
    const dx = (r() - 0.5) * 2 * off, dy = (r() - 0.5) * 2 * off;
    const q = pts.map(([x, y]) => [x + dx + (r() - 0.5) * 2 * jit, y + dy + (r() - 0.5) * 2 * jit]);
    const d = sharp ? sharpD(q, true) : crD(q, true);
    this.o.push(`<path d="${d}" fill="${color}" stroke="none"${op < 1 ? ` fill-opacity="${op}"` : ''}/>`);
  }
  // Solid fill exactly where it is asked for (pupils, open mouths).
  solid(pts, color, { sharp = false, op = 1 } = {}) {
    const d = sharp ? sharpD(pts, true) : crD(pts, true);
    this.o.push(`<path d="${d}" fill="${color}" stroke="none"${op < 1 ? ` fill-opacity="${op}"` : ''}/>`);
  }
  dot(x, y, rad, color = INK) {
    this.o.push(`<circle cx="${n1(x)}" cy="${n1(y)}" r="${n1(rad)}" fill="${color}" stroke="none"/>`);
  }
  // A charcoal line: a firm pass that overshoots, and usually a lighter second pass.
  line(pts, w, part, { jit = 0.45, passes = 2, over = 0.9, color = null, op = 1, sharp = false } = {}) {
    const r = this.r(part);
    const pass = (j, extra) => {
      const q = pts.map(([x, y]) => [x + (r() - 0.5) * 2 * j, y + (r() - 0.5) * 2 * j]);
      if (q.length > 1 && extra > 0) {
        const a = q[0], b = q[1], y = q[q.length - 1], z = q[q.length - 2];
        const la = Math.hypot(a[0] - b[0], a[1] - b[1]) || 1;
        const lz = Math.hypot(y[0] - z[0], y[1] - z[1]) || 1;
        const ea = extra * r(), ez = extra * r();
        q[0] = [a[0] + ((a[0] - b[0]) / la) * ea, a[1] + ((a[1] - b[1]) / la) * ea];
        q[q.length - 1] = [y[0] + ((y[0] - z[0]) / lz) * ez, y[1] + ((y[1] - z[1]) / lz) * ez];
      }
      return sharp ? sharpD(q, false) : crD(q, false);
    };
    const c = color ? ` stroke="${color}"` : '';
    w *= this.wk;
    this.o.push(`<path d="${pass(jit, over)}"${c} stroke-width="${n1(w)}"${op < 1 ? ` stroke-opacity="${op}"` : ''}/>`);
    if (passes > 1) {
      this.o.push(`<path d="${pass(jit * 2.2, over * 1.8)}"${c} stroke-width="${n1(w * 0.5)}" stroke-opacity="${n1(op * 0.55)}"/>`);
    }
  }
  // A closed contour drawn as an open stroke that runs past its start, plus a partial second pass.
  ring(pts, w, part, { jit = 0.45, op = 1, color = null, second = 0.55 } = {}) {
    const r = this.r(part + 'k');
    const n = pts.length;
    const k = Math.floor(r() * n);
    const rot = pts.slice(k).concat(pts.slice(0, k));
    this.line(rot.concat([rot[0], rot[1]]).slice(0, n + 1 + (r() < 0.5 ? 1 : 0)), w, part, { jit, passes: 1, over: 1.2, op, color });
    if (second > 0) {
      const m = Math.max(3, Math.round(n * second));
      const s = Math.floor(r() * n);
      const seg = [];
      for (let i = 0; i < m; i++) seg.push(pts[(s + i) % n]);
      this.line(seg, w * 0.5, part + '2', { jit: jit * 2.2, passes: 1, over: 1.5, op: op * 0.5, color });
    }
  }
  hatch(x, y, ang, len, count, gap, w, part, { op = 0.5, color = null } = {}) {
    const r = this.r(part);
    const dx = Math.cos(ang), dy = Math.sin(ang), nx = -dy, ny = dx;
    let d = '';
    for (let i = 0; i < count; i++) {
      const ox = x + nx * gap * i + (r() - 0.5) * 0.8, oy = y + ny * gap * i + (r() - 0.5) * 0.8;
      const l = len * (0.7 + r() * 0.45);
      d += 'M' + P([ox, oy]) + 'L' + P([ox + dx * l, oy + dy * l]);
    }
    const c = color ? ` stroke="${color}"` : '';
    this.o.push(`<path d="${d}"${c} stroke-width="${n1(w * this.wk)}" stroke-opacity="${op}"/>`);
  }
  svg() {
    return (
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 110" fill="none" stroke="' + INK +
      '" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + this.o.join('') + '</svg>'
    );
  }
}

// ---------------------------------------------------------------- geometry

const FACES = {
  round: [16.6, 18.6],
  oval: [15.2, 20],
  long: [14.2, 21.4],
  square: [16, 19.4],
  heart: [15.6, 19.6],
  jowl: [17.4, 19.6],
};

function geom(L) {
  const [rx, ry] = FACES[L.face] || FACES.oval;
  const cy = 45 + (L.headDy || 0);
  return { cx: 50, cy, rx, ry, shape: L.face, ey: cy - 0.8, ex: rx * 0.45 };
}

function headAt(G, th, grow = 0) {
  const c = Math.cos(th), s = Math.sin(th);
  let x = c * (G.rx + grow), y = s * (G.ry + grow);
  if (s > 0) {
    switch (G.shape) {
      case 'oval': x *= 1 - 0.2 * s * s; break;
      case 'long': x *= 1 - 0.24 * s * s; break;
      case 'round': x *= 1 - 0.1 * s * s; y *= 0.98; break;
      case 'heart': x *= 1 - 0.38 * Math.pow(s, 1.5); y *= 1.02; break;
      case 'square': x = Math.sign(c) * Math.pow(Math.abs(c), 0.6) * (G.rx + grow) * (1 - 0.16 * s); break;
      case 'jowl': x *= 1 + 0.08 * s - 0.32 * Math.pow(s, 5); break;
    }
  }
  return [G.cx + x, G.cy + y];
}

function arc(G, a, b, grow, n) {
  const pts = [];
  for (let i = 0; i <= n; i++) pts.push(headAt(G, a + ((b - a) * i) / n, grow));
  return pts;
}

const TAU = Math.PI * 2;

// The head is drawn in its own space and scaled up about HP so faces read at 54px.
const HS = 1.45;
const HP = [50, 54];
const HWK = 0.8; // stroke widths inside the head group, before the scale
const headY = (y) => HP[1] + (y - HP[1]) * HS;

// ---------------------------------------------------------------- moods

const MOODS = {
  stern: { brows: [2.2, 0, -0.1], eyes: 'heavy', mouth: 'down' },
  thinking: { brows: [-3.8, -2.6, -2.4], browR: [1.4, 0.5, -0.1], eyes: 'open', look: [-1.4, -1], mouth: 'purse', mdx: 3.2, tilt: -4 },
  swayed: { brows: [-2.6, -1.6, -1.9], eyes: 'wide', mouth: 'smile', blush: 1, tilt: 2.5 },
  guilty: { brows: [4, -1.8, 0.4], eyes: 'narrow', mouth: 'frown', folds: 1 },
  calm: { brows: [0, -0.2, -1.1], eyes: 'open', mouth: 'flat' },
  argue: { brows: [2.6, -1.8, 0.2], eyes: 'wide', look: [-1.1, 0], mouth: 'open', hand: 1, tilt: -3 },
  rattled: { brows: [-4, 0.8, -0.8], eyes: 'wide', small: 1, mouth: 'wobble', sweat: 1 },
  worried: { brows: [-3.4, 1.2, -0.4], eyes: 'open', look: [0.5, 0.9], mouth: 'down' },
  relieved: { brows: [-2.8, -1.6, -2], eyes: 'happy', mouth: 'grin', blush: 1, tilt: 3 },
  despair: { brows: [-4.6, 2.2, 0.1], eyes: 'down', mouth: 'grimace', tilt: 7, tear: 1 },
};

// ---------------------------------------------------------------- body

function bodyDims(L) {
  const sw = { thin: 34, avg: 38, heavy: 43 }[L.build] - (L.sex === 'f' ? 2 : 0);
  const nw = { thin: 6, avg: 6.8, heavy: 8.8 }[L.build] + (L.sex === 'm' ? 0.7 : 0);
  return { sw, nw };
}

function torso(pen, L, G) {
  const cx = 50;
  const { sw } = bodyDims(L);
  const nw = bodyDims(L).nw * HS;
  const skin = SKINS[L.skin];
  const col = L.collar;
  const shirt = SHIRTS[L.shirt] || SHIRTS.white;
  const jacket = !!(L.jacket || L.gown);
  const bodyC = L.gown ? GOWNS[L.gown] : (col === 'shirt' || col === 'tie') && !jacket ? shirt : CLOTHES[L.clothes];

  const bodyPts = [
    [cx - sw - 5, 114], [cx - sw - 1, 100], [cx - sw + 1.5, 91], [cx - sw + 8, 84.5], [cx - nw - 5, 80],
    [cx, 80.5], [cx + nw + 5, 80], [cx + sw - 8, 84.5], [cx + sw - 1.5, 91], [cx + sw + 1, 100], [cx + sw + 5, 114],
  ];
  pen.fill(bodyPts, bodyC, 'body', { off: 1.8 });
  // shadow side of the body
  pen.fill([[cx + 8, 112], [cx + 12, 92], [cx + sw - 4, 88], [cx + sw + 1, 100], [cx + sw + 4, 112]], mix(bodyC, INK, 0.3), 'bodysh', { op: 0.35, off: 1 });

  // neck
  const nb = { crew: 85, vneck: 92.5, shirt: 89, blouse: 83, cardigan: 85, polo: 86, turtle: 80, tie: 81, bands: 81, scarf: 81 }[col] || 82;
  const ny0 = headY(G.cy + G.ry * 0.45);
  pen.fill([[cx - nw, ny0], [cx + nw, ny0], [cx + nw + 0.5, 79], [cx + nw + 3, 80.6], [cx, nb], [cx - nw - 3, 80.6], [cx - nw - 0.5, 79]], skin, 'neck', { off: 0.8, sharp: true, op: 0.92 });
  pen.fill([[cx - nw + 1, ny0 + 1], [cx + nw, ny0 + 1], [cx + nw, ny0 + 9], [cx, ny0 + 11], [cx - nw + 2, ny0 + 7]], mix(skin, INK, 0.35), 'neckshade', { op: 0.45, off: 0.6 });
  pen.line([[cx - nw + 0.3, ny0 + 3], [cx - nw - 0.2, 71], [cx - nw - 1.2, 79.5]], 2.1, 'neckL');
  pen.line([[cx + nw - 0.3, ny0 + 3], [cx + nw + 0.2, 71], [cx + nw + 1.3, 79.5]], 2.3, 'neckR');
  pen.hatch(cx + nw - 1.2, ny0 + 4, 2.3, 4.5, 3, 1.6, 1, 'neckh', { op: 0.5 });
  if (L.age === 'old') pen.line([[cx - 2.5, ny0 + 6], [cx - 3, 76]], 1, 'tendon', { op: 0.5, passes: 1 });

  // shoulders
  const shL = [[cx - sw - 3, 112], [cx - sw - 0.5, 99], [cx - sw + 2, 90.5], [cx - sw + 9, 84.2], [cx - nw - 3.5, 80.2]];
  pen.line(shL, 2.4, 'shL');
  pen.line(mirror(shL), 2.6, 'shR');
  pen.line([[cx - sw + 8, 97], [cx - sw + 9.5, 112]], 1.3, 'armL', { passes: 1, op: 0.7 });
  pen.line([[cx + sw - 8, 97], [cx + sw - 9.5, 112]], 1.3, 'armR', { passes: 1, op: 0.7 });
  pen.hatch(cx + sw - 6, 92, 1.95, 7, 4, 1.7, 1, 'bodyh', { op: 0.45 });
  pen.line([[cx - sw + 4, 89], [cx - sw + 12, 85]], 2, 'chalkSh', { color: CHALK, passes: 1, op: 0.75 });

  // collar
  const lineW = 2.1;
  if (col === 'tie' || col === 'shirt') {
    if (jacket) pen.fill([[cx - nw - 3.5, 79.5], [cx + nw + 3.5, 79.5], [cx + 7, 95], [cx, col === 'tie' ? 113 : 103], [cx - 7, 95]], shirt, 'shirtV', { sharp: true, off: 0.7 });
    if (col === 'tie') {
      const tc = CLOTHES[L.tie] || CLOTHES.navy;
      pen.fill([[cx - 2.4, 81], [cx + 2.4, 81], [cx + 1.8, 85.2], [cx - 1.8, 85.2]], tc, 'knot', { sharp: true, off: 0.4, op: 1 });
      pen.fill([[cx - 1.8, 85], [cx + 1.8, 85], [cx + 3.8, 104], [cx, 109], [cx - 3.8, 104]], tc, 'tie', { sharp: true, off: 0.6, op: 0.95 });
      pen.line([[cx - 2.4, 81], [cx + 2.4, 81], [cx + 1.8, 85.2], [cx - 1.8, 85.2], [cx - 2.4, 81]], 1.4, 'knotl', { passes: 1, sharp: true });
      pen.line([[cx - 1.8, 85.4], [cx - 3.8, 104], [cx, 109.5]], 1.4, 'tiel', { passes: 1 });
      pen.line([[cx + 1.8, 85.4], [cx + 3.8, 104]], 1.4, 'tier', { passes: 1 });
      const wing = [[cx - nw - 1.2, 77.5], [cx - 0.6, 81.5], [cx - 3.8, 86.5], [cx - nw - 4.5, 84]];
      pen.fill(wing, shirt, 'wingL', { sharp: true, off: 0.4, op: 1 });
      pen.fill(mirror(wing), shirt, 'wingR', { sharp: true, off: 0.4, op: 1 });
      pen.line(wing.concat([wing[0]]), 1.6, 'wingLl', { sharp: true, passes: 1 });
      pen.line(mirror(wing).concat([mirror(wing)[0]]), 1.6, 'wingRl', { sharp: true, passes: 1 });
    } else {
      const wing = [[cx - nw - 1, 77.2], [cx - 2.4, 88.5], [cx - nw - 6.5, 86.5], [cx - nw - 5, 80.5]];
      pen.fill(wing, shirt, 'owingL', { sharp: true, off: 0.4, op: 1 });
      pen.fill(mirror(wing), shirt, 'owingR', { sharp: true, off: 0.4, op: 1 });
      pen.line(wing.concat([wing[0]]), 1.6, 'owingLl', { sharp: true, passes: 1 });
      pen.line(mirror(wing).concat([mirror(wing)[0]]), 1.6, 'owingRl', { sharp: true, passes: 1 });
      if (!jacket) {
        pen.line([[cx + 0.5, 89], [cx + 0.8, 113]], 1.2, 'placket', { passes: 1, op: 0.8 });
        pen.dot(cx + 2, 96, 0.9);
        pen.dot(cx + 2.2, 105, 0.9);
      }
    }
    pen.line([[cx - nw - 1, 78.6], [cx - 3, 85]], 1.6, 'chalkCol', { color: CHALK, passes: 1, op: 0.9 });
  } else if (col === 'crew') {
    pen.line([[cx - nw - 3.2, 79.8], [cx, 85.4], [cx + nw + 3.2, 79.8]], lineW, 'crew');
    pen.line([[cx - nw - 3.6, 81.6], [cx, 87.6], [cx + nw + 3.6, 81.6]], 1.1, 'crew2', { passes: 1, op: 0.6 });
  } else if (col === 'vneck') {
    pen.line([[cx - nw - 3.2, 79.8], [cx, 92.8], [cx + nw + 3.2, 79.8]], lineW, 'vneck', { sharp: true });
    pen.line([[cx - nw - 5, 81], [cx, 95.5], [cx + nw + 5, 81]], 1.1, 'vneck2', { sharp: true, passes: 1, op: 0.6 });
  } else if (col === 'turtle') {
    const ty = 69.5;
    const t = [[cx - nw - 0.8, ty], [cx + nw + 0.8, ty], [cx + nw + 3.4, 81.5], [cx, 83.5], [cx - nw - 3.4, 81.5]];
    pen.fill(t, bodyC, 'turtle', { sharp: true, off: 0.6, op: 0.95 });
    pen.line([[cx - nw - 0.8, ty + 0.2], [cx, ty + 1.6], [cx + nw + 0.8, ty + 0.2]], 1.8, 'turtleT');
    pen.line([[cx - nw - 1.2, ty + 4.5], [cx, ty + 6], [cx + nw + 1.2, ty + 4.5]], 1.1, 'turtleF', { passes: 1, op: 0.6 });
    pen.line([[cx - nw - 0.8, ty], [cx - nw - 3.4, 81.5]], 1.8, 'turtleL', { passes: 1 });
    pen.line([[cx + nw + 0.8, ty], [cx + nw + 3.4, 81.5]], 1.8, 'turtleR', { passes: 1 });
    pen.hatch(cx - nw + 2, ty + 7, -1.5, 4, 7, 2.6, 0.9, 'turtleRib', { op: 0.4 });
  } else if (col === 'blouse') {
    const flap = [[cx - nw - 2.2, 78.5], [cx - 0.4, 82.4], [cx - 2.6, 87.5], [cx - 8.5, 87], [cx - nw - 4, 82.4]];
    pen.fill(flap, shirt, 'flapL', { off: 0.4, op: 1 });
    pen.fill(mirror(flap), shirt, 'flapR', { off: 0.4, op: 1 });
    pen.ring(flap, 1.5, 'flapLl', { second: 0 });
    pen.ring(mirror(flap), 1.5, 'flapRl', { second: 0 });
  } else if (col === 'cardigan') {
    pen.fill([[cx - nw - 3, 79.6], [cx + nw + 3, 79.6], [cx + 7.5, 92], [cx, 102], [cx - 7.5, 92]], shirt, 'cardV', { sharp: true, off: 0.6 });
    pen.line([[cx - nw - 3, 79.8], [cx, 85.4], [cx + nw + 3, 79.8]], 1.6, 'cardIn');
    pen.line([[cx - nw - 4, 80], [cx - 6.5, 93], [cx, 103]], lineW, 'cardL');
    pen.line([[cx + nw + 4, 80], [cx + 6.5, 93], [cx, 103]], lineW, 'cardR');
    pen.line([[cx, 103], [cx + 0.4, 113]], 1.4, 'cardM', { passes: 1 });
    pen.dot(cx + 2, 106, 1.1);
    pen.dot(cx + 2.2, 111, 1.1);
  } else if (col === 'polo') {
    const flap = [[cx - nw - 1.5, 77.4], [cx - 1, 85.5], [cx - nw - 6, 86], [cx - nw - 4.6, 80.4]];
    pen.fill(flap, bodyC, 'pflapL', { sharp: true, off: 0.4, op: 1 });
    pen.fill(mirror(flap), bodyC, 'pflapR', { sharp: true, off: 0.4, op: 1 });
    pen.line(flap.concat([flap[0]]), 1.6, 'pflapLl', { sharp: true, passes: 1 });
    pen.line(mirror(flap).concat([mirror(flap)[0]]), 1.6, 'pflapRl', { sharp: true, passes: 1 });
    pen.line([[cx - 1, 86], [cx - 1, 96], [cx + 1.5, 96], [cx + 1.5, 86]], 1.2, 'placketP', { sharp: true, passes: 1, op: 0.8 });
    pen.dot(cx + 0.3, 89, 0.8);
    pen.dot(cx + 0.3, 93, 0.8);
  }

  // jacket lapels
  if (L.jacket && !L.gown && (col === 'tie' || col === 'shirt' || col === 'blouse' || col === 'crew' || col === 'turtle')) {
    const lap = [[cx - nw - 4.5, 80.5], [cx - 14, 89], [cx - 10.5, 91.5], [cx - 4.2, 106], [cx - 2.4, 113]];
    pen.line(lap, 1.9, 'lapL');
    pen.line(mirror(lap), 1.9, 'lapR');
    pen.line([[cx - nw - 4.5, 80.5], [cx - 8.2, 92.5], [cx - 4.2, 106]], 1.3, 'lapLi', { passes: 1, op: 0.75 });
    pen.line(mirror([[cx - nw - 4.5, 80.5], [cx - 8.2, 92.5], [cx - 4.2, 106]]), 1.3, 'lapRi', { passes: 1, op: 0.75 });
  }

  // court dress
  if (L.gown) {
    const g = GOWNS[L.gown];
    if (L.gown === 'red') {
      const trim = [[cx - nw - 2.5, 80.5], [cx - nw + 1.5, 81.5], [cx - 4.5, 113], [cx - 10, 113]];
      pen.fill(trim, CHALK, 'trimL', { sharp: true, off: 0.5, op: 0.95 });
      pen.fill(mirror(trim), CHALK, 'trimR', { sharp: true, off: 0.5, op: 0.95 });
      pen.line([[cx - nw - 2.5, 80.5], [cx - 10, 113]], 1.5, 'trimLl', { passes: 1 });
      pen.line([[cx + nw + 2.5, 80.5], [cx + 10, 113]], 1.5, 'trimRl', { passes: 1 });
      const r = pen.r('ermine');
      for (let i = 0; i < 7; i++) {
        const t = (i + 0.5) / 7;
        pen.dot(cx - nw - 0.5 - t * 4.5 + (r() - 0.5), 84 + t * 27, 0.75);
        pen.dot(cx + nw + 0.5 + t * 4.5 + (r() - 0.5), 86 + t * 25, 0.75);
      }
      pen.fill([[cx - nw + 1.5, 81.5], [cx + nw - 1.5, 81.5], [cx + 4.5, 113], [cx - 4.5, 113]], mix(g, INK, 0.25), 'redfront', { sharp: true, op: 0.6, off: 0.4 });
    } else {
      // gown front opening over a dark waistcoat
      pen.fill([[cx - nw - 3, 81], [cx + nw + 3, 81], [cx + 9, 113], [cx - 9, 113]], '#4d4c54', 'waist', { sharp: true, op: 0.9, off: 0.4 });
      pen.line([[cx - nw - 3.5, 81], [cx - 7, 96], [cx - 9.5, 113]], 1.8, 'gownL');
      pen.line([[cx + nw + 3.5, 81], [cx + 7, 96], [cx + 9.5, 113]], 1.8, 'gownR');
      pen.line([[cx - sw + 6, 88], [cx - sw + 7, 113]], 1.1, 'foldL', { passes: 1, op: 0.6 });
      pen.line([[cx + sw - 7, 89], [cx + sw - 6, 113]], 1.1, 'foldR', { passes: 1, op: 0.6 });
      pen.line([[cx - sw + 3, 90], [cx - sw + 12, 84.5]], 2.2, 'chalkG', { color: CHALK, passes: 1, op: 0.55 });
    }
    // wing collar and bands
    const wc = [[cx - nw - 1.2, 77.6], [cx + nw + 1.2, 77.6], [cx + nw + 2.8, 81.6], [cx, 83.2], [cx - nw - 2.8, 81.6]];
    pen.fill(wc, CHALK, 'wing', { sharp: true, off: 0.4, op: 0.95 });
    pen.line([[cx - nw - 2.8, 81.6], [cx, 83.2], [cx + nw + 2.8, 81.6]], 1.3, 'wingl', { passes: 1 });
    const band = [[cx - 2.9, 82.5], [cx - 0.3, 82.5], [cx - 0.3, 94], [cx - 3.4, 94]];
    pen.fill(band, CHALK, 'bandL', { sharp: true, off: 0.3, op: 1 });
    pen.fill(mirror(band), CHALK, 'bandR', { sharp: true, off: 0.3, op: 1 });
    pen.line([[cx - 2.9, 82.6], [cx - 3.4, 94], [cx - 0.3, 94]], 1.1, 'bandLl', { passes: 1, sharp: true });
    pen.line([[cx + 2.9, 82.6], [cx + 3.4, 94], [cx + 0.3, 94]], 1.1, 'bandRl', { passes: 1, sharp: true });
    pen.line([[cx, 83], [cx, 94]], 0.9, 'bandM', { passes: 1, op: 0.8 });
  }

  // scarf: draped round the neck, both ends hanging down the front
  if (L.scarf) {
    const [sa, sb] = L.scarf;
    const endL = [[cx - nw - 7, 80.5], [cx - nw + 1.5, 82.5], [cx - nw + 3.5, 98], [cx - nw + 3, 114], [cx - nw - 6, 114], [cx - nw - 7.5, 96]];
    const endR = [[cx + nw - 1, 83], [cx + nw + 7.5, 81], [cx + nw + 8.5, 96], [cx + nw + 7, 114], [cx + nw - 2, 114], [cx + nw - 2.5, 98]];
    for (const [pts, nm] of [[endL, 'scL'], [endR, 'scR']]) {
      pen.fill(pts, sa, nm, { sharp: true, off: 0.6, op: 0.95 });
      pen.line(pts.slice(1, 4), 1.8, nm + 'a', { passes: 1 });
      pen.line(pts.slice(4).concat([pts[0]]), 1.8, nm + 'b', { passes: 1 });
      for (let i = 0; i < 3; i++) {
        const y = 92 + i * 6.5;
        const xa = pts[5][0] + 0.6, xb = pts[2][0] - 0.4;
        pen.line([[xa, y], [xb, y - 1.2]], 1.6, nm + 's' + i, { color: sb, passes: 1 });
      }
    }
    const wrap = [[cx - nw - 5, 75.5], [cx, 79], [cx + nw + 5, 75.5], [cx + nw + 8, 82], [cx, 87.5], [cx - nw - 8, 82]];
    pen.fill(wrap, sa, 'scW', { off: 0.6, op: 0.97 });
    pen.ring(wrap, 2, 'scWl', { second: 0.4 });
    pen.line([[cx - nw - 5.5, 81], [cx, 84.5], [cx + nw + 6, 80.5]], 1.6, 'scWs', { color: sb, passes: 1 });
    pen.line([[cx - nw - 3, 77.6], [cx + 1, 80.6]], 1.6, 'scC', { color: CHALK, passes: 1, op: 0.85 });
  }

  // pearls
  if (L.pearls) {
    for (let i = 0; i <= 12; i++) {
      const t = i / 12;
      const x = cx - nw - 3.5 + t * (2 * nw + 7);
      const y = 81 + Math.sin(t * Math.PI) * 6.5;
      pen.raw(`<circle cx="${n1(x)}" cy="${n1(y)}" r="1.25" fill="${CHALK}" stroke-width="0.6"/>`);
    }
  }
}

// ---------------------------------------------------------------- hair

const HAIR = {
  crop: { v: 2.2, hy: -0.5, d: 0.2, part: 0, dip: 0.6 },
  side: { v: 3.2, hy: -0.5, d: 0.22, part: -6, dip: 2.4, sweep: 1 },
  quiff: { v: 3, hy: -0.55, d: 0.18, part: 2, dip: 1.2, tuft: 1 },
  buzz: { v: 1.1, hy: -0.55, d: 0.25, part: 0, dip: 0.3, op: 0.6 },
  bald: { none: 1, sides: 1 },
  balding: { none: 1, sides: 1, wisp: 1 },
  curly: { v: 4.2, hy: -0.48, d: 0.28, part: 0, dip: 0.8, bumps: 1.8, back: 'curly' },
  afro: { v: 4, hy: -0.55, d: 0.4, part: 0, dip: 0.5, bumps: 2, back: 'afro' },
  pixie: { v: 2.8, hy: -0.4, d: 0.3, part: 6, dip: -3, fringe: 1 },
  bob: { v: 3.4, hy: -0.43, d: 0.25, part: 0, dip: 0, fringe: 1, back: 'bob' },
  long: { v: 2.8, hy: -0.55, d: 0.15, part: 0, dip: 2.8, back: 'long' },
  wavy: { v: 3.8, hy: -0.52, d: 0.18, part: -4, dip: 2.4, back: 'wavy' },
  bun: { v: 1.9, hy: -0.56, d: 0.15, part: 0, dip: 1.6, bun: 1 },
  ponytail: { v: 2.1, hy: -0.56, d: 0.15, part: 3, dip: 1.6, back: 'pony' },
  perm: { v: 4.6, hy: -0.5, d: 0.3, part: 0, dip: 0.4, bumps: 1.5, back: 'perm' },
};

function bumpy(G, a, b, grow, n, amp) {
  const pts = [];
  for (let i = 0; i <= n * 2; i++) {
    pts.push(headAt(G, a + ((b - a) * i) / (n * 2), grow + (i % 2 ? amp : -amp * 0.2)));
  }
  return pts;
}

function backHair(pen, L, G) {
  const H = HAIR[L.hair];
  if (!H || !H.back) return;
  const c = HAIRC[L.hairColor];
  const { cx, cy, rx, ry } = G;
  const v = H.v;
  let pts;
  switch (H.back) {
    case 'long': {
      pts = arc(G, Math.PI - 0.1, TAU + 0.1, v + 0.4, 8).concat([
        [cx + rx + v + 2.5, cy + 20], [cx + rx + v + 3.2, 80], [cx + rx - 1, 83], [cx + nwOf(L) + 1, 72], [cx, cy + 14],
        [cx - nwOf(L) - 1, 72], [cx - rx + 1, 83], [cx - rx - v - 3.2, 80], [cx - rx - v - 2.5, cy + 20],
      ]);
      break;
    }
    case 'wavy': {
      pts = arc(G, Math.PI - 0.1, TAU + 0.1, v + 0.6, 8).concat([
        [cx + rx + v + 1, cy + 10], [cx + rx + v + 3.5, cy + 19], [cx + rx + v + 1.8, cy + 27], [cx + rx + v + 3, 78],
        [cx + rx - 2, 79], [cx + nwOf(L) + 1, 71], [cx, cy + 14], [cx - nwOf(L) - 1, 71], [cx - rx + 2, 79],
        [cx - rx - v - 3, 78], [cx - rx - v - 1.8, cy + 27], [cx - rx - v - 3.5, cy + 19], [cx - rx - v - 1, cy + 10],
      ]);
      break;
    }
    case 'bob': {
      pts = arc(G, Math.PI - 0.1, TAU + 0.1, v + 0.5, 8).concat([
        [cx + rx + v + 1.2, cy + 10], [cx + rx + v + 0.5, cy + 16], [cx + rx - 3, cy + 17.5], [cx + rx - 5, cy + 6],
        [cx - rx + 5, cy + 6], [cx - rx + 3, cy + 17.5], [cx - rx - v - 0.5, cy + 16], [cx - rx - v - 1.2, cy + 10],
      ]);
      break;
    }
    case 'curly':
    case 'perm': {
      pts = bumpy(G, Math.PI * 0.82, TAU + Math.PI * 0.18, v + 1, 7, H.bumps).concat([[cx, cy + 6]]);
      break;
    }
    case 'afro': {
      const g2 = { cx, cy: cy - 3, rx: rx + 8, ry: ry + 6, shape: 'round' };
      pts = bumpy(g2, Math.PI * 0.72, TAU + Math.PI * 0.28, 0, 9, 2.2).concat([[cx, cy + 6]]);
      break;
    }
    case 'pony': {
      pts = [[cx + rx - 3, cy - 12], [cx + rx + 4, cy - 6], [cx + rx + 6, cy + 6], [cx + rx + 5, cy + 22], [cx + rx + 1.5, cy + 30], [cx + rx, cy + 16], [cx + rx - 2, cy]];
      break;
    }
  }
  if (!pts) return;
  pen.fill(pts, c, 'bhair', { off: 1.4 });
  pen.fill(pts.map(([x, y]) => [x + (x > cx ? -1 : 1) * 1.2, y]), mix(c, INK, 0.3), 'bhairsh', { op: 0.3, off: 1 });
  pen.ring(pts, 2, 'bhairl', { second: 0.35 });
  // strands
  const r = pen.r('strands');
  if (H.back === 'long' || H.back === 'wavy' || H.back === 'pony') {
    for (let i = 0; i < 4; i++) {
      const s = H.back === 'pony' ? 1 : i % 2 ? 1 : -1;
      if (H.back === 'pony' && i > 1) break;
      const x0 = cx + s * (rx + 0.5 + r() * 2.5);
      const wave = H.back === 'wavy' ? 2 : 0.6;
      pen.line([[x0, cy - 2 + r() * 6], [x0 + s * (1 + wave), cy + 14], [x0 + s * (1 - wave), cy + 26], [x0 + s * 2.5, cy + 36 + r() * 6]], 1.1, 'st' + i, { passes: 1, op: 0.6 });
    }
  }
  if (H.back === 'pony') pen.fill(ell(cx + rx + 3, cy - 5, 2.4, 1.6, 8), INK, 'ponyband', { op: 0.8, off: 0.2 });
}

function nwOf(L) {
  return bodyDims(L).nw;
}

function capHair(pen, L, G) {
  const H = HAIR[L.hair];
  if (!H) return;
  const c = HAIRC[L.hairColor];
  const { cx, cy, rx, ry } = G;
  if (H.sides) {
    for (const s of [-1, 1]) {
      const x = cx + s * (rx - 0.2);
      const tuft = [[x - s * 1, cy - 10], [x + s * 2.4, cy - 7.5], [x + s * 2.6, cy - 1], [x + s * 1.2, cy + 4], [x - s * 1, cy + 1], [x - s * 1.6, cy - 6]];
      pen.fill(tuft, c, 'tuft' + s, { off: 0.6 });
      pen.line([[x + s * 0.4, cy - 10.5], [x + s * 2.6, cy - 6.5], [x + s * 2.4, cy - 0.5], [x + s * 1, cy + 4]], 1.6, 'tuftl' + s);
      pen.hatch(x + s * 0.6, cy - 8, 1.75, 6, 3, 0.9 * s, 0.9, 'tufth' + s, { op: 0.5 });
    }
    if (H.wisp) {
      pen.line([[cx - 7, cy - ry + 3], [cx - 1, cy - ry - 0.8], [cx + 6, cy - ry + 1.2]], 1, 'wisp1', { passes: 1, op: 0.75 });
      pen.line([[cx - 5, cy - ry + 4], [cx + 1, cy - ry + 0.8], [cx + 7, cy - ry + 3.5]], 1, 'wisp2', { passes: 1, op: 0.6 });
    }
    // the shine of a bald head
    pen.line([[cx - 8, cy - ry + 6], [cx - 3, cy - ry + 2.5], [cx + 2, cy - ry + 2]], 2.4, 'shine', { color: CHALK, passes: 1, op: 0.85 });
    return;
  }
  if (H.bun) {
    const bun = ell(cx + 0.5, cy - ry - H.v - 3.2, 6, 5, 10);
    pen.fill(bun, c, 'bun', { off: 0.8 });
    pen.ring(bun, 2, 'bunl');
    pen.line([[cx - 3, cy - ry - H.v - 4.5], [cx + 1, cy - ry - H.v - 6.5], [cx + 4, cy - ry - H.v - 3.5]], 1, 'bunc', { passes: 1, op: 0.6 });
  }
  const d = H.d;
  const outer = H.bumps ? bumpy(G, Math.PI - d, TAU + d, H.v, 7, H.bumps) : arc(G, Math.PI - d, TAU + d, H.v, 9);
  if (H.tuft) {
    // lift the front of the quiff
    const k = Math.floor(outer.length * 0.45);
    outer.splice(k, 0, [cx - 4, cy - ry - H.v - 4.5], [cx + 3, cy - ry - H.v - 3.5]);
  }
  // an older man's short hair sits further back
  const hy = cy + (H.hy - (L.age === 'old' && L.sex === 'm' ? 0.1 : 0)) * ry;
  const tR = headAt(G, TAU + d, -0.8), tL = headAt(G, Math.PI - d, -0.8);
  let line;
  if (H.fringe && H.dip === 0) {
    // straight fringe
    line = [tR, [cx + rx * 0.8, hy + 1.5], [cx + rx * 0.3, hy + 0.6], [cx - rx * 0.3, hy + 0.8], [cx - rx * 0.8, hy + 1.5], tL];
  } else if (H.fringe) {
    // swept fringe
    line = [tR, [cx + rx * 0.7, hy - 2], [cx + rx * 0.25, hy - 1.2], [cx - rx * 0.3, hy + 1.8], [cx - rx * 0.75, hy + 2.6], tL];
  } else if (L.sex !== 'f' && !H.back && !H.bun) {
    // a man's short cut: temples recede, the front comes forward
    const sw = H.sweep ? 1.4 : 0;
    line = [tR, [cx + rx * 0.74, hy - 2.4], [cx + rx * 0.3, hy + 0.6], [cx - rx * 0.25, hy + 0.9 + sw], [cx - rx * 0.72, hy - 1.8 + sw * 1.4], tL];
  } else {
    const p = H.part || 0;
    line = [tR, [cx + rx * 0.65, hy + 1.2 + (H.sweep ? -0.6 : 0)], [cx + p, hy - H.dip], [cx - rx * 0.6, hy + 1.6 + (H.sweep ? 1.8 : 0)], tL];
  }
  const pts = outer.concat(line);
  pen.fill(pts, c, 'cap', { off: 1, op: H.op || 1 });
  pen.fill([[cx + rx * 0.2, cy - ry - H.v + 1], [cx + rx + H.v - 1, cy - ry * 0.55], [cx + rx, cy - ry * 0.15], [cx + rx * 0.55, hy + 0.5]], mix(c, INK, 0.35), 'capsh', { op: 0.3, off: 0.6 });
  const light = L.hairColor === 'white' || L.hairColor === 'grey' || L.hairColor === 'blond';
  pen.line(outer, H.op ? 1.6 : light ? 1.8 : 2.2, 'capl');
  pen.line(line.slice(1, -1), 1.4, 'hairline', { passes: 1, op: 0.8 });
  // flow strokes: sweeping from the part, irregular
  const r = pen.r('flow');
  const p = H.part || 0;
  for (let i = 0; i < 4; i++) {
    const s = i % 2 ? 1 : -1;
    const x0 = cx + p + (r() - 0.5) * 5;
    const y0 = cy - ry - H.v * 0.2 + 1 + r() * 2.5;
    const x1 = cx + s * (rx * 0.35 + r() * rx * 0.55);
    const y1 = hy - 1.5 + r() * 4 - Math.abs(x1 - cx) * 0.05;
    pen.line([[x0, y0], [(x0 + x1) / 2 + s * 2, Math.min(y0, y1) - 0.5 + r() * 2], [x1, y1]], 1, 'fl' + i, { passes: 1, op: 0.75, color: mix(c, INK, 0.5) });
  }
  if (p && !H.bumps) pen.line([[cx + p, hy - H.dip + 0.5], [cx + p * 0.8, cy - ry - H.v * 0.4 + 2]], 1, 'part', { passes: 1, op: 0.6 });
  if (H.bumps) {
    for (let i = 0; i < 6; i++) {
      const a = Math.PI + 0.3 + (i / 5) * (Math.PI - 0.6);
      const [x, y] = headAt(G, a, H.v * 0.3);
      pen.line([[x - 1.5, y + 0.8], [x, y - 1], [x + 1.4, y + 0.6]], 1, 'curl' + i, { passes: 1, op: 0.55 });
    }
  }
  // chalk sheen on the light side
  pen.line([[cx - rx * 0.72, cy - ry * 0.72], [cx - rx * 0.4, cy - ry - H.v * 0.45]], 1.5, 'sheen', { color: CHALK, passes: 1, op: L.hairColor === 'black' || L.hairColor === 'dark' ? 0.4 : 0.55 });
}

// ---------------------------------------------------------------- wigs and hats

function barristerWig(pen, G, scale = 1) {
  const { cx, cy, rx, ry } = G;
  const cap = arc(G, Math.PI - 0.05, TAU + 0.05, 3, 9).concat([
    headAt(G, TAU + 0.05, -0.5), [cx + rx * 0.6, cy - ry * 0.52], [cx, cy - ry * 0.6], [cx - rx * 0.6, cy - ry * 0.52], headAt(G, Math.PI - 0.05, -0.5),
  ]);
  pen.fill(cap, WIG, 'wigcap', { off: 0.8, op: 0.95 });
  pen.line(arc(G, Math.PI - 0.05, TAU + 0.05, 3, 9), 2.1, 'wigcapl');
  pen.line([[cx - rx * 0.62, cy - ry * 0.5], [cx, cy - ry * 0.6], [cx + rx * 0.62, cy - ry * 0.5]], 1.4, 'wigfront', { passes: 1 });
  // rows of curl across the crown
  for (let k = 0; k < 3; k++) {
    const y = cy - ry * (0.72 + k * 0.17);
    const half = rx * (0.95 - k * 0.2);
    const pts = [];
    for (let i = 0; i <= 6; i++) pts.push([cx - half + (i / 6) * half * 2, y + (i % 2 ? -1 : 0.6)]);
    pen.line(pts, 1, 'wigrow' + k, { passes: 1, op: 0.6 });
  }
  // side rolls
  for (const s of [-1, 1]) {
    for (let k = 0; k < 3; k++) {
      const x = cx + s * (rx + 2.6), y = cy - 7.5 + k * 4.3;
      const roll = ell(x, y, 4.4 * scale, 2.3, 8);
      pen.fill(roll, WIG, 'roll' + s + k, { off: 0.3, op: 1 });
      pen.ring(roll, 1.3, 'rolll' + s + k, { second: 0 });
      pen.line([[x - s * 1.6, y + 0.6], [x - s * 0.2, y - 1], [x + s * 1.2, y + 0.4]], 1, 'rollc' + s + k, { passes: 1, op: 0.8 });
    }
  }
  pen.line([[cx - rx * 0.7, cy - ry * 0.85], [cx - rx * 0.3, cy - ry - 2]], 1.8, 'wigchalk', { color: CHALK, passes: 1, op: 0.9 });
}

function judgeWigBack(pen, G) {
  const { cx, cy, rx, ry } = G;
  const pts = bumpy({ cx, cy: cy - 2, rx: rx + 6, ry: ry + 5, shape: 'round' }, Math.PI * 0.95, TAU + Math.PI * 0.05, 0, 7, 1.6).concat([
    [cx + rx + 9, cy + 18], [cx + rx + 10, cy + 34], [cx + rx + 6, cy + 52], [cx + rx - 1, cy + 50], [cx + 11.5, 68], [cx + 10, cy + 8],
    [cx - 10, cy + 8], [cx - 11.5, 68], [cx - rx + 1, cy + 50], [cx - rx - 6, cy + 52], [cx - rx - 10, cy + 34], [cx - rx - 9, cy + 18],
  ]);
  pen.fill(pts, WIG, 'jwig', { off: 1, op: 0.95 });
  pen.ring(pts, 2, 'jwigl', { second: 0.3 });
  // tiers of curls down each side
  for (const s of [-1, 1]) {
    for (let k = 0; k < 9; k++) {
      const col = k % 2;
      const x = cx + s * (rx + 2.5 + col * 4), y = cy - 4 + Math.floor(k / 2) * 9 + col * 4;
      pen.line([[x - 2, y + 1], [x - 0.5, y - 1.6], [x + 1.8, y - 0.4], [x + 1, y + 1.6]], 1.1, 'jc' + s + k, { passes: 1, op: 0.75 });
    }
  }
}

function judgeWigCap(pen, G) {
  const { cx, cy, rx, ry } = G;
  const cap = bumpy(G, Math.PI - 0.1, TAU + 0.1, 3.6, 7, 1.3).concat([
    headAt(G, TAU + 0.1, -0.5), [cx + rx * 0.6, cy - ry * 0.55], [cx, cy - ry * 0.64], [cx - rx * 0.6, cy - ry * 0.55], headAt(G, Math.PI - 0.1, -0.5),
  ]);
  pen.fill(cap, WIG, 'jcap', { off: 0.6, op: 0.97 });
  pen.line(bumpy(G, Math.PI - 0.1, TAU + 0.1, 3.6, 7, 1.3), 1.9, 'jcapl');
  pen.line([[cx - rx * 0.62, cy - ry * 0.53], [cx, cy - ry * 0.64], [cx + rx * 0.62, cy - ry * 0.53]], 1.3, 'jcapf', { passes: 1 });
  for (let k = 0; k < 2; k++) {
    const y = cy - ry * (0.78 + k * 0.2);
    const half = rx * (0.85 - k * 0.25);
    const pts = [];
    for (let i = 0; i <= 6; i++) pts.push([cx - half + (i / 6) * half * 2, y + (i % 2 ? -1 : 0.6)]);
    pen.line(pts, 1, 'jrow' + k, { passes: 1, op: 0.6 });
  }
  pen.line([[cx - rx * 0.7, cy - ry * 0.85], [cx - rx * 0.3, cy - ry - 2.5]], 1.8, 'jchalk', { color: CHALK, passes: 1, op: 0.9 });
}

function hat(pen, L, G) {
  const { cx, cy, rx, ry } = G;
  const top = cy - ry;
  const by = cy - ry * 0.6;
  const hc = CLOTHES[L.hatColor] || CLOTHES.brown;
  if (L.hat === 'flatcap') {
    const crown = [[cx - rx - 2.2, by + 1.5], [cx - rx - 2.6, by - 5.5], [cx - rx + 2, top - 3.2], [cx + 4, top - 4.2], [cx + rx + 3.5, top - 0.5], [cx + rx + 3, by - 2.5], [cx + rx + 2, by + 1.5]];
    pen.fill(crown, hc, 'hatc', { off: 0.8, op: 0.95 });
    pen.ring(crown, 2.1, 'hatcl', { second: 0.3 });
    const peak = [[cx - rx + 0.5, by], [cx + rx + 1, by - 0.5], [cx + rx - 2, by + 3.4], [cx, by + 4.4], [cx - rx + 2.5, by + 3.2]];
    pen.fill(peak, mix(hc, INK, 0.25), 'hatp', { off: 0.5, op: 0.95 });
    pen.ring(peak, 1.8, 'hatpl', { second: 0 });
    pen.hatch(cx - rx + 2, top + 1, -0.4, 7, 6, 3.2, 0.9, 'tweed', { op: 0.45 });
    pen.line([[cx - rx + 1, by - 3], [cx - 4, top - 1.5]], 1.6, 'hatch', { color: CHALK, passes: 1, op: 0.6 });
  } else if (L.hat === 'beanie') {
    const dome = arc(G, Math.PI - 0.05, TAU + 0.05, 3.2, 9);
    pen.fill(dome.concat([[cx + rx + 2, by - 2], [cx - rx - 2, by - 2]]), hc, 'hatd', { off: 0.8, op: 0.95 });
    pen.line(dome, 2.1, 'hatdl');
    const band = [[cx - rx - 3, by - 5], [cx + rx + 3, by - 5], [cx + rx + 3.2, by + 1.6], [cx - rx - 3.2, by + 1.6]];
    pen.fill(band, mix(hc, INK, 0.15), 'hatb', { sharp: true, off: 0.4, op: 0.97 });
    pen.line(band.concat([band[0]]), 1.8, 'hatbl', { sharp: true, passes: 1 });
    const r = pen.r('ribs');
    let d = '';
    for (let i = 1; i < 12; i++) {
      const x = cx - rx - 3 + (i / 12) * (2 * rx + 6) + (r() - 0.5) * 0.5;
      d += 'M' + P([x, by - 4]) + 'L' + P([x, by + 0.8]);
    }
    pen.raw(`<path d="${d}" stroke-width="0.9" stroke-opacity="0.5"/>`);
    if (L.pompom) {
      const pp = ell(cx + 1, top - 5.5, 4.4, 3.6, 9);
      pen.fill(pp, CLOTHES.cream, 'pp', { off: 0.5, op: 1 });
      pen.ring(pp, 1.6, 'ppl', { second: 0 });
    }
  } else if (L.hat === 'trilby') {
    const crown = [[cx - rx + 1.5, by - 0.5], [cx - rx + 2.5, top - 5], [cx - 4, top - 7.5], [cx, top - 6], [cx + 4, top - 7.5], [cx + rx - 2.5, top - 5], [cx + rx - 1.5, by - 0.5]];
    pen.fill(crown, hc, 'hatc', { off: 0.7, op: 0.96 });
    pen.ring(crown, 2.1, 'hatcl', { second: 0.3 });
    pen.fill([[cx - rx + 1.6, by - 4.5], [cx + rx - 1.6, by - 4.5], [cx + rx - 1.5, by - 0.8], [cx - rx + 1.5, by - 0.8]], mix(hc, INK, 0.5), 'hatband', { sharp: true, off: 0.2, op: 0.95 });
    const brim = [[cx - rx - 7, by + 1], [cx - rx, by - 2], [cx + rx, by - 2], [cx + rx + 7, by + 1], [cx + rx, by + 2.8], [cx - rx, by + 2.8]];
    pen.fill(brim, hc, 'hatbr', { off: 0.5, op: 0.97 });
    pen.ring(brim, 1.9, 'hatbrl', { second: 0 });
    pen.line([[cx - rx + 3, by - 6], [cx - 5, top - 5]], 1.6, 'hatch', { color: CHALK, passes: 1, op: 0.6 });
  } else if (L.hat === 'cloche') {
    const bell = [[cx - rx - 3, by + 4], [cx - rx - 3, by - 4], [cx - rx + 1, top - 3], [cx, top - 4.6], [cx + rx - 1, top - 3], [cx + rx + 3, by - 4], [cx + rx + 3, by + 4], [cx, by + 1.2]];
    pen.fill(bell, hc, 'hatc', { off: 0.7, op: 0.96 });
    pen.ring(bell, 2.1, 'hatcl', { second: 0.3 });
    pen.line([[cx - rx - 2.5, by - 1], [cx, by - 2.6], [cx + rx + 2.5, by - 1]], 1.6, 'hatrib', { color: mix(hc, INK, 0.45) });
    const fl = ell(cx + rx - 2, by - 2.6, 2.6, 2.2, 7);
    pen.fill(fl, CLOTHES.cream, 'hatfl', { off: 0.2, op: 1 });
    pen.ring(fl, 1.2, 'hatfll', { second: 0 });
    pen.line([[cx - rx + 1, by - 5], [cx - 4, top - 2]], 1.6, 'hatch', { color: CHALK, passes: 1, op: 0.6 });
  }
}

// ---------------------------------------------------------------- face

function ears(pen, L, G) {
  const skin = SKINS[L.skin];
  for (const s of [-1, 1]) {
    const x = G.cx + s * (G.rx * 0.96), y = G.ey + 2.5;
    const ear = [[x - s * 1, y - 3.5], [x + s * 2.4, y - 4.4], [x + s * 3.4, y - 0.5], [x + s * 2.3, y + 4.8], [x - s * 0.5, y + 6.2]];
    pen.fill(ear, skin, 'ear' + s, { off: 0.5, op: 0.95 });
    pen.line(ear.slice(1), 1.6, 'earl' + s, { passes: 1 });
    pen.line([[x + s * 1.6, y - 1.6], [x + s * 0.6, y + 0.8], [x + s * 1.4, y + 2.6]], 1, 'eari' + s, { passes: 1, op: 0.65 });
    if (L.earrings) {
      const ly = y + 6.4;
      if (L.earrings === 'hoop') pen.ring(ell(x + s * 0.4, ly + 2.6, 2.2, 2.8, 8), 1.4, 'hoop' + s, { second: 0, color: '#b88a2a' });
      else if (L.earrings === 'drop') {
        pen.line([[x + s * 0.4, ly], [x + s * 0.4, ly + 2]], 0.9, 'drop' + s, { passes: 1 });
        pen.raw(`<circle cx="${n1(x + s * 0.4)}" cy="${n1(ly + 3.4)}" r="1.5" fill="${CHALK}" stroke-width="0.7"/>`);
      } else pen.raw(`<circle cx="${n1(x + s * 0.3)}" cy="${n1(ly + 0.4)}" r="1.1" fill="${CHALK}" stroke-width="0.6"/>`);
    }
  }
}

function headShape(pen, L, G) {
  const skin = SKINS[L.skin];
  const { cx, cy, rx, ry } = G;
  const ring = arc(G, 0, TAU, 0, 16).slice(0, 16);
  pen.fill(ring, skin, 'skin', { off: 1.3, op: 0.9 });
  // shadow side
  const shade = mix(skin, INK, 0.3);
  pen.fill([[cx + rx * 0.35, cy - ry * 0.7], [cx + rx * 0.95, cy - ry * 0.3], [cx + rx * 0.9, cy + ry * 0.4], [cx + rx * 0.45, cy + ry * 0.9], [cx + rx * 0.5, cy + ry * 0.3], [cx + rx * 0.62, cy - ry * 0.2]], shade, 'skinsh', { op: L.skin >= 4 ? 0.18 : 0.32, off: 0.8 });
  // contour: jaw and cheeks firmer than the crown
  pen.ring(ring, 1.9, 'head', { second: 0.6 });
  pen.hatch(cx + rx * 0.62, cy + 4.5, 1.8, 4.2, 3, 1.4, 0.9, 'cheekh', { op: 0.35 });
  pen.hatch(cx + rx * 0.3, cy + ry * 0.86, 0.6, 3, 2, 1.3, 0.8, 'chinh', { op: 0.3 });
  // chalk
  pen.line([[cx - 6.5, cy - ry * 0.5], [cx - 2, cy - ry * 0.6], [cx + 2.5, cy - ry * 0.56]], 2.1, 'chF', { color: CHALK, passes: 1, op: 0.85 });
  pen.line([[cx - rx * 0.74, G.ey + 4.5], [cx - rx * 0.6, G.ey + 8]], 1.8, 'chC', { color: CHALK, passes: 1, op: 0.75 });
  pen.line([[cx - 2.4, cy + ry * 0.86], [cx + 1.2, cy + ry * 0.9]], 1.6, 'chJ', { color: CHALK, passes: 1, op: 0.6 });
  if (L.rosy) {
    pen.fill(ell(cx - G.ex - 1, G.ey + 7, 3.4, 2, 8), BLUSH, 'rosyL', { op: 0.35, off: 0.4 });
    pen.fill(ell(cx + G.ex + 1, G.ey + 7, 3.4, 2, 8), BLUSH, 'rosyR', { op: 0.35, off: 0.4 });
  }
  // age
  const ey = G.ey;
  if (L.age === 'old') {
    pen.line([[cx - 6, cy - ry * 0.4], [cx, cy - ry * 0.45], [cx + 6, cy - ry * 0.4]], 1, 'fh1', { passes: 1, op: 0.5 });
    pen.line([[cx - 5, cy - ry * 0.3], [cx + 1, cy - ry * 0.34], [cx + 5, cy - ry * 0.29]], 1, 'fh2', { passes: 1, op: 0.45 });
    for (const s of [-1, 1]) {
      pen.line([[cx + s * (G.ex + 4.6), ey - 0.5], [cx + s * (G.ex + 6.4), ey - 1.4]], 0.9, 'cf1' + s, { passes: 1, op: 0.6 });
      pen.line([[cx + s * (G.ex + 4.6), ey + 1], [cx + s * (G.ex + 6.4), ey + 1.6]], 0.9, 'cf2' + s, { passes: 1, op: 0.6 });
      pen.line([[cx + s * (G.ex - 2.2), ey + 3.6], [cx + s * G.ex, ey + 4.4], [cx + s * (G.ex + 2.2), ey + 3.6]], 0.9, 'bag' + s, { passes: 1, op: 0.55 });
      pen.line([[cx + s * rx * 0.72, cy + 10], [cx + s * rx * 0.6, cy + 16]], 1, 'jowl' + s, { passes: 1, op: 0.5 });
    }
  }
}

function brow(pen, G, s, spec, L) {
  const [inDy, outDy, archK] = spec;
  const thick = L.brow || 1;
  const by = G.ey - 6.6;
  const a = [G.cx + s * 2.5, by + inDy];
  const b = [G.cx + s * (G.ex + 5.4), by + outDy + 0.8];
  const c = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2 + archK * 1.4 - 0.9];
  const top = [], bot = [];
  for (let i = 0; i <= 4; i++) {
    const t = i / 4;
    const x = (1 - t) * (1 - t) * a[0] + 2 * (1 - t) * t * c[0] + t * t * b[0];
    const y = (1 - t) * (1 - t) * a[1] + 2 * (1 - t) * t * c[1] + t * t * b[1];
    const dx = 2 * (1 - t) * (c[0] - a[0]) + 2 * t * (b[0] - c[0]);
    const dy = 2 * (1 - t) * (c[1] - a[1]) + 2 * t * (b[1] - c[1]);
    const l = Math.hypot(dx, dy) || 1;
    const w = thick * (3.1 - 1.7 * t) * 0.5;
    top.push([x + (dy / l) * w * s, y - (dx / l) * w * s]);
    bot.push([x - (dy / l) * w * s, y + (dx / l) * w * s]);
  }
  const shape = top.concat(bot.reverse());
  if (L.browColor) {
    pen.fill(shape, L.browColor, 'brow' + s, { off: 0.4, jit: 0.3, op: 1 });
    pen.ring(shape, 1.1, 'browl' + s, { second: 0 });
    const r = pen.r('bh' + s);
    for (let i = 0; i < 4; i++) {
      const t = (i + 0.5) / 4;
      const x = a[0] + (b[0] - a[0]) * t, y = a[1] + (b[1] - a[1]) * t - 1;
      pen.line([[x, y], [x + s * (1.5 + r() * 1.5), y - 2 - r() * 1.6]], 1, 'bhs' + s + i, { passes: 1, op: 0.75 });
    }
  } else {
    pen.solid(shape, INK);
    pen.line(top, 0.8, 'browe' + s, { passes: 1, op: 0.5, jit: 0.5 });
  }
}

function eyes(pen, G, E, L) {
  const kind = E.eyes;
  const [lx, ly] = E.look || [0, 0];
  for (const s of [-1, 1]) {
    const ex = G.cx + s * G.ex, ey = G.ey;
    if (kind === 'happy') {
      pen.line([[ex - 3.4, ey + 0.8], [ex, ey - 2.2], [ex + 3.4, ey + 0.8]], 2.5, 'eyeh' + s, { passes: 1 });
      continue;
    }
    if (kind === 'down') {
      pen.solid([[ex - 3.2, ey + 0.4], [ex, ey + 0.2], [ex + 3.2, ey + 0.4], [ex, ey + 2.2]], CHALK);
      pen.dot(ex + lx * 0.3, ey + 1.1, 1.5);
      pen.line([[ex - 3.8, ey + 0.6], [ex, ey - 0.4], [ex + 3.8, ey + 0.6]], 2.4, 'lidd' + s, { passes: 1 });
      pen.line([[ex - 3, ey - 2.6], [ex + 2.8, ey - 2.8]], 0.9, 'lidc' + s, { passes: 1, op: 0.5 });
      continue;
    }
    if (kind === 'narrow') {
      const tilt = s * 0.9; // inner end lower: a glare
      pen.solid([[ex - 3.3, ey + 0.2], [ex, ey - 1 + 0.2], [ex + 3.3, ey + 0.2], [ex, ey + 1]], CHALK);
      pen.raw(`<ellipse cx="${n1(ex + lx)}" cy="${n1(ey + 0.1)}" rx="1.6" ry="1.1" fill="${INK}" stroke="none"/>`);
      pen.line([[ex - 3.9, ey - 0.6 + tilt], [ex, ey - 1.5], [ex + 3.9, ey - 0.6 - tilt]], 2.7, 'lidn' + s, { passes: 1, jit: 0.25 });
      pen.line([[ex - 2.8, ey + 1.4], [ex + 2.8, ey + 1.4]], 1.3, 'lidb' + s, { passes: 1, op: 0.8 });
      continue;
    }
    const wide = kind === 'wide';
    const up = wide ? 2.9 : kind === 'heavy' ? 1.5 : 2.4;
    const dn = wide ? 2.3 : 1.8;
    pen.solid([[ex - 3.5, ey], [ex - 1.4, ey - up], [ex + 1.4, ey - up], [ex + 3.5, ey], [ex + 1.2, ey + dn], [ex - 1.2, ey + dn]], CHALK);
    const pr = E.small ? 1.35 : 1.9;
    pen.dot(ex + lx, ey + 0.1 + ly, pr);
    if (!E.small) pen.dot(ex + lx - 0.6, ey - 0.6 + ly, 0.45, CHALK);
    if (kind === 'heavy') {
      pen.line([[ex - 3.9, ey - 0.6], [ex, ey - 1.6], [ex + 3.9, ey - 0.8]], 2.7, 'lid' + s, { passes: 1, jit: 0.25 });
      pen.line([[ex - 3, ey - 3.6], [ex + 3, ey - 3.8]], 0.9, 'lidc' + s, { passes: 1, op: 0.5 });
    } else {
      pen.line([[ex - 3.9, ey + 0.3], [ex - 1.4, ey - up - 0.3], [ex + 1.6, ey - up - 0.3], [ex + 3.9, ey]], wide ? 2 : 2.2, 'lid' + s, { passes: 1, jit: 0.25 });
    }
    pen.line([[ex - 2.6, ey + dn + 0.3], [ex + 2.4, ey + dn + 0.2]], 0.9, 'lidb' + s, { passes: 1, op: 0.6 });
  }
}

function nose(pen, L, G) {
  const { cx } = G;
  const ey = G.ey;
  const t = L.nose || 'straight';
  const w = t === 'broad' ? 4.2 : 3;
  if (t === 'hook') pen.line([[cx + 0.8, ey + 0.5], [cx + 3.2, ey + 4.5], [cx + 3, ey + 9]], 1.7, 'ridge');
  else if (t !== 'button') pen.line([[cx + 1.2, ey + 1], [cx + 1.8, ey + 5], [cx + 2.5, ey + 8.2]], 1.5, 'ridge', { passes: 1, op: 0.8 });
  const tipY = t === 'button' ? ey + 8.6 : ey + 9.4;
  pen.line([[cx + w * 0.9, tipY - 1.2], [cx + w * 0.6, tipY + 0.6], [cx, tipY + 1.1], [cx - w * 0.75, tipY + 0.4]], 1.8, 'tip');
  pen.line([[cx - w - 0.2, tipY - 0.9], [cx - w + 0.6, tipY + 0.3]], 1.4, 'nostril', { passes: 1 });
  pen.hatch(cx + w * 0.7, tipY - 3, 1.9, 3.5, 3, 1.1, 0.9, 'noseh', { op: 0.45 });
  pen.line([[cx - 0.5, ey + 3.4], [cx - 0.2, tipY - 2.8]], 1.2, 'noseC', { color: CHALK, passes: 1, op: 0.55 });
}

function mouth(pen, L, G, E) {
  const { cx } = G;
  const mx = cx + (E.mdx || 0);
  const my = G.cy + G.ry * 0.66;
  const hw = (L.mouthW || 10) / 2;
  const k = E.mouth;
  if (L.lips && k !== 'open' && k !== 'grin' && k !== 'grimace') {
    pen.fill(ell(mx, my + 0.8, hw * 0.85, 1.9, 8), LIPS, 'lips', { op: 0.55, off: 0.4 });
  }
  if (L.facial === 'beard' || L.facial === 'goatee') {
    pen.fill(ell(mx, my + 0.5, hw + 0.5, 2.6, 8), SKINS[L.skin], 'lipskin', { op: 0.95, off: 0.2 });
  }
  if (L.skin >= 4 && k !== 'open' && k !== 'grin' && k !== 'grimace') {
    // a lighter lip so the mouth line reads on deep skin at thumbnail size
    pen.fill(ell(mx, my + 0.9, hw * 0.75, 1.8, 8), mix(SKINS[L.skin], '#e9b3a0', 0.45), 'lipdeep', { op: 0.85, off: 0.2 });
  }
  switch (k) {
    case 'flat':
      pen.line([[mx - hw, my], [mx, my + 0.3], [mx + hw, my - 0.1]], 2.6, 'mouth');
      break;
    case 'down':
      pen.line([[mx - hw * 0.85, my + 1.3], [mx - hw * 0.4, my - 0.1], [mx + hw * 0.4, my - 0.1], [mx + hw * 0.85, my + 1.4]], 2.7, 'mouth', { passes: 1, over: 0.4 });
      break;
    case 'frown':
      pen.line([[mx - hw * 0.82, my + 2.4], [mx - hw * 0.55, my + 0.1], [mx, my - 0.3], [mx + hw * 0.55, my + 0.1], [mx + hw * 0.82, my + 2.4]], 3, 'mouth', { jit: 0.2, passes: 1, over: 0.3 });
      pen.line([[mx - 1.6, my + 2.6], [mx + 1.6, my + 2.6]], 1, 'lipf', { passes: 1, op: 0.45 });
      break;
    case 'smile':
      pen.line([[mx - hw, my - 1.6], [mx - hw * 0.45, my + 1.2], [mx + hw * 0.45, my + 1.2], [mx + hw, my - 1.6]], 2.6, 'mouth');
      pen.line([[mx - hw - 0.8, my - 2.4], [mx - hw + 0.3, my - 1]], 1.3, 'dimL', { passes: 1 });
      pen.line([[mx + hw + 0.8, my - 2.4], [mx + hw - 0.3, my - 1]], 1.3, 'dimR', { passes: 1 });
      pen.line([[mx - 2, my + 3.2], [mx + 2, my + 3.2]], 1.3, 'lipC', { color: CHALK, passes: 1, op: 0.8 });
      break;
    case 'purse': {
      const pts = [[mx - 2.9, my + 0.9], [mx - 0.6, my - 0.4], [mx + 1.8, my - 0.6], [mx + 3, my + 0.6]];
      pen.line(pts, 2.8, 'mouth');
      pen.line([[mx + 4.5, my - 1.6], [mx + 5, my + 0.8]], 1.2, 'purseD', { passes: 1, op: 0.8 });
      pen.line([[mx - 1.4, my + 2.8], [mx + 1.4, my + 2.6]], 1, 'lip', { passes: 1, op: 0.5 });
      break;
    }
    case 'open': {
      pen.solid([[mx - hw * 0.8, my - 0.6], [mx, my - 1.6], [mx + hw * 0.8, my - 0.6], [mx + hw * 0.5, my + 3.6], [mx, my + 4.6], [mx - hw * 0.5, my + 3.6]], INK);
      pen.line([[mx - hw * 0.5, my - 0.3], [mx + hw * 0.5, my - 0.4]], 1.4, 'teeth', { color: CHALK, passes: 1, op: 0.95 });
      break;
    }
    case 'wobble': {
      const pts = [];
      for (let i = 0; i <= 6; i++) pts.push([mx - hw + (i / 6) * hw * 2, my + 0.6 + (i % 2 ? -1.1 : 0.7)]);
      pen.line(pts, 2.3, 'mouth', { jit: 0.2 });
      break;
    }
    case 'grin': {
      pen.solid([[mx - hw - 0.6, my - 1.8], [mx, my - 0.4], [mx + hw + 0.6, my - 1.8], [mx + hw * 0.55, my + 2.8], [mx, my + 4], [mx - hw * 0.55, my + 2.8]], INK);
      pen.line([[mx - hw * 0.7, my - 0.9], [mx, my + 0.2], [mx + hw * 0.7, my - 0.9]], 1.6, 'teeth', { color: CHALK, passes: 1, op: 0.95 });
      break;
    }
    case 'grimace': {
      pen.solid([[mx - hw, my + 2.8], [mx - hw * 0.4, my - 0.6], [mx + hw * 0.4, my - 0.6], [mx + hw, my + 2.8], [mx, my + 2]], INK);
      break;
    }
    case 'smirk': {
      pen.line([[mx - hw, my + 0.3], [mx, my + 0.6], [mx + hw * 0.7, my - 0.4], [mx + hw + 0.4, my - 1.8]], 2.5, 'mouth');
      pen.line([[mx + hw + 1, my - 2.6], [mx + hw + 0.4, my - 0.6]], 1.1, 'smirkD', { passes: 1, op: 0.8 });
      break;
    }
  }
  // the grim folds that make a Guilty face read at thumbnail size
  const strong = E.folds ? 0.8 : L.age === 'old' ? 0.5 : 0;
  if (strong) {
    for (const s of [-1, 1]) {
      pen.line([[cx + s * 4.8, G.ey + 8.2], [cx + s * 6.6, my - 2.8], [cx + s * 7.4, my - 0.6]], 0.6 + strong * 0.5, 'fold' + s, { passes: 1, op: 0.15 + strong * 0.5 });
    }
  }
}

function facialHair(pen, L, G) {
  const f = L.facial;
  if (!f) return;
  const c = HAIRC[L.hairColor];
  const { cx, cy, rx, ry } = G;
  const my = cy + ry * 0.66;
  if (f === 'beard') {
    const jaw = arc(G, 0.12, Math.PI - 0.12, 1.4, 8);
    const pts = jaw.concat([[cx - rx * 0.78, cy + 3], [cx - 6, my - 2.5], [cx, my - 3], [cx + 6, my - 2.5], [cx + rx * 0.78, cy + 3]]);
    pen.fill(pts, c, 'beard', { off: 0.6, op: 0.9 });
    pen.line(jaw, 2, 'beardl');
    pen.hatch(cx - rx * 0.5, cy + ry * 0.55, 1.6, 4, 7, -2.2, 0.8, 'beardh', { op: 0.45 });
  } else if (f === 'goatee') {
    const pts = [[cx - 4.5, my + 2], [cx + 4.5, my + 2], [cx + 4, cy + ry * 0.88], [cx, cy + ry + 1.4], [cx - 4, cy + ry * 0.88]];
    pen.fill(pts, c, 'goatee', { off: 0.4, op: 0.92 });
    pen.ring(pts, 1.4, 'goateel', { second: 0 });
  } else if (f === 'stubble') {
    const r = pen.r('stubble');
    let d = '';
    for (let i = 0; i < 46; i++) {
      const a = 0.25 + r() * (Math.PI - 0.5);
      const [x, y] = headAt(G, a, -1 - r() * 6);
      if (y < my - 3) continue;
      d += 'M' + P([x, y]) + 'l0.4 0.6';
    }
    pen.raw(`<path d="${d}" stroke-width="0.9" stroke-opacity="0.45"/>`);
  }
  if (f === 'moustache' || f === 'beard' || f === 'goatee') {
    const u = my - 1.1;
    const m = [[cx - 0.4, u - 3.4], [cx - 4.2, u - 3.6], [cx - 6.8, u - 0.6], [cx - 5.4, u], [cx - 1, u - 1.4], [cx + 1, u - 1.4], [cx + 5.4, u], [cx + 6.8, u - 0.6], [cx + 4.2, u - 3.6], [cx + 0.4, u - 3.4]];
    const mc = L.hairColor === 'white' || L.hairColor === 'blond' || L.hairColor === 'grey' ? mix(c, INK, 0.25) : c;
    pen.fill(m, mc, 'mous', { off: 0.3, op: 0.97 });
    pen.ring(m, 1.1, 'mousl', { second: 0 });
    pen.hatch(cx - 5, u - 3.2, 1.3, 2.2, 6, -1.8, 0.8, 'moush', { op: 0.5, color: mix(c, INK, 0.6) });
  }
}

function glasses(pen, L, G) {
  const st = L.glasses;
  if (!st) return;
  const { cx, ex } = G;
  const ly = G.ey + (st === 'half' ? 3.6 : 0.2);
  const fw = st === 'heavy' ? 2.8 : 2;
  for (const s of [-1, 1]) {
    const lx = cx + s * ex;
    let pts;
    if (st === 'round') pts = ell(lx, ly, 4.6, 4.3, 10);
    else if (st === 'half') pts = [[lx - 4.6, ly - 0.6], [lx + 4.6, ly - 0.6], [lx + 4, ly + 1.8], [lx, ly + 2.6], [lx - 4, ly + 1.8]];
    else if (st === 'cat') pts = [[lx - s * 4, ly - 2.6], [lx + s * 1, ly - 3], [lx + s * 5.6, ly - 4.4], [lx + s * 4.8, ly + 1.6], [lx, ly + 3.4], [lx - s * 4.2, ly + 2]];
    else pts = [[lx - 4.9, ly - 3.4], [lx + 4.9, ly - 3.4], [lx + 5, ly + 2.6], [lx + 3.8, ly + 3.5], [lx - 3.8, ly + 3.5], [lx - 5, ly + 2.6]];
    pen.fill(pts, CHALK, 'lens' + s, { off: 0.2, op: 0.16 });
    if (st === 'half' || st === 'rect' || st === 'heavy') pen.line(pts.concat([pts[0]]), fw, 'frame' + s, { passes: 1, sharp: true, jit: 0.25 });
    else pen.ring(pts, fw, 'frame' + s, { second: 0, jit: 0.3 });
    if (st !== 'half') pen.line([[lx - 2.4, ly - 1.4], [lx - 0.9, ly - 2.6]], 1.1, 'glint' + s, { color: CHALK, passes: 1, op: 0.9 });
    pen.line([[lx + s * 4.8, ly - 1.2], [cx + s * (G.rx - 0.4), ly - 1.8]], 1.5, 'temple' + s, { passes: 1 });
  }
  pen.line([[cx - ex + 4.6, ly - 0.8], [cx, ly - 2], [cx + ex - 4.6, ly - 0.8]], 1.8, 'bridge', { passes: 1 });
}

function sweat(pen, G) {
  const { cx, cy, rx, ry } = G;
  const drop = (x, y, k, part) => {
    const pts = [[x, y - 4 * k], [x + 1.9 * k, y - 0.4 * k], [x + 2.1 * k, y + 1.6 * k], [x, y + 3.2 * k], [x - 2.1 * k, y + 1.6 * k], [x - 1.9 * k, y - 0.4 * k]];
    pen.solid(pts, '#d6e2e8');
    pen.ring(pts, 1.3, part, { second: 0, jit: 0.2 });
    pen.line([[x - 0.8 * k, y + 0.4 * k], [x - 0.5 * k, y + 1.8 * k]], 1, part + 'c', { color: CHALK, passes: 1 });
  };
  drop(cx + rx - 1.5, cy - ry * 0.42, 1.25, 'sw1');
  drop(cx + rx + 4.5, cy - ry * 0.05, 0.85, 'sw2');
  pen.line([[cx - rx - 4.5, cy - 12], [cx - rx - 6, cy - 7]], 1.4, 'shk1', { passes: 1 });
  pen.line([[cx - rx - 7.5, cy - 11], [cx - rx - 9, cy - 5.5]], 1.2, 'shk2', { passes: 1, op: 0.8 });
}

function tear(pen, G) {
  const x = G.cx - G.ex - 0.5, y = G.ey + 5.5;
  const pts = [[x, y - 2], [x + 1.3, y + 0.6], [x, y + 2.2], [x - 1.3, y + 0.6]];
  pen.solid(pts, '#d6e2e8');
  pen.ring(pts, 1, 'tear', { second: 0, jit: 0.15 });
}

// ---------------------------------------------------------------- hands

function hand(pen, kind, x, y, ang, sc, L) {
  const skin = SKINS[L.skin];
  const sleeve = L.gown ? GOWNS[L.gown] : CLOTHES[L.clothes] || CLOTHES.grey;
  pen.raw(`<g transform="translate(${n1(x)} ${n1(y)}) rotate(${n1(ang)}) scale(${sc})">`);
  const sl = [[-5.5, 1], [5.5, 1], [7.5, 34], [-7.5, 34]];
  pen.fill(sl, sleeve, 'sleeve', { sharp: true, off: 0.6, op: 0.95 });
  pen.line([[-5.6, 1.5], [-7.4, 33]], 1.9, 'sleevel', { passes: 1 });
  pen.line([[5.6, 1.5], [7.4, 33]], 1.9, 'sleever', { passes: 1 });
  pen.fill([[-5.2, -0.4], [5.2, -0.4], [5.6, 2.6], [-5.6, 2.6]], CHALK, 'cuff', { sharp: true, off: 0.2, op: 0.95 });
  pen.line([[-5.6, 2.6], [5.6, 2.6]], 1.2, 'cuffl', { passes: 1 });
  if (kind === 'open') {
    const fingers = [[-3.6, -12, 8], [-1.2, -4, 9.6], [1.2, 4, 9.2], [3.6, 12, 7.4]];
    fingers.forEach(([fx, deg, len], i) => {
      const a = (deg * Math.PI) / 180;
      const base = [fx, -8.5], tip = [fx + Math.sin(a) * len, -8.5 - Math.cos(a) * len];
      const cap = capsule(base, tip, 2.7);
      pen.fill(cap, skin, 'f' + i, { off: 0.2, jit: 0.15, op: 1 });
      pen.line(cap.slice(1, 4).concat([cap[4]]), 1.3, 'fl' + i, { passes: 1, jit: 0.15 });
      pen.line([cap[0], cap[1]], 1.3, 'fll' + i, { passes: 1, jit: 0.15 });
    });
    const palm = [[-5, -0.4], [-5.6, -6], [-4.6, -9.6], [4.6, -9.6], [5.6, -6], [5, -0.4]];
    pen.fill(palm, skin, 'palm', { off: 0.2, jit: 0.15, op: 1 });
    const th = capsule([-4.2, -2.6], [-9.6, -8.4], 3);
    pen.fill(th, skin, 'thumb', { off: 0.2, jit: 0.15, op: 1 });
    pen.line(th.slice(1, 5), 1.4, 'thumbl', { passes: 1, jit: 0.15 });
    pen.line([[-5.2, -1], [-5.4, -5]], 1.5, 'palml', { passes: 1 });
    pen.line([[5.4, -9], [5.6, -5.5], [5, -0.6]], 1.6, 'palmr', { passes: 1 });
    pen.line([[-2.6, -6.4], [0.4, -4.2], [2.6, -6.6]], 0.9, 'crease', { passes: 1, op: 0.55 });
  } else {
    // index finger raised on the thumb side, the other three curled
    const fin = capsule([3.2, -8.5], [3.6, -21.5], 3.3);
    pen.fill(fin, skin, 'idx', { off: 0.2, jit: 0.15, op: 1 });
    pen.line(fin.slice(0, 4), 1.5, 'idxl', { passes: 1, jit: 0.15 });
    pen.line([fin[3], fin[4]], 1.4, 'idxr', { passes: 1, jit: 0.15 });
    const palm = [[-4.8, -0.4], [-5.4, -5], [-5, -8.6], [5, -8.6], [5.4, -5], [4.8, -0.4]];
    pen.fill(palm, skin, 'palm', { off: 0.2, jit: 0.15, op: 1 });
    pen.line([[-4.8, -0.6], [-5.4, -5], [-5.2, -8.4]], 1.6, 'palml', { passes: 1, jit: 0.2 });
    pen.line([[5.4, -8], [5.5, -4.6], [4.8, -0.6]], 1.6, 'palmr', { passes: 1, jit: 0.2 });
    [[-3.9, -9.3], [-1.4, -9.9], [1.1, -9.6]].forEach(([kx, ky], i) => {
      const k = ell(kx, ky, 1.45, 1.9, 8);
      pen.fill(k, skin, 'kn' + i, { off: 0.1, jit: 0.1, op: 1 });
      pen.line([[kx - 1.4, ky + 0.6], [kx - 1, ky - 1.4], [kx + 0.6, ky - 1.9], [kx + 1.4, ky - 0.4]], 1.3, 'knl' + i, { passes: 1, jit: 0.1 });
    });
    const th = capsule([5, -2.6], [-1.6, -6.4], 2.9);
    pen.fill(th, skin, 'thumb', { off: 0.2, jit: 0.15, op: 1 });
    pen.line(th.slice(1, 4), 1.3, 'thumbl', { passes: 1, jit: 0.15 });
    pen.line([th[4], th[0]], 1.2, 'thumbb', { passes: 1, op: 0.7 });
  }
  pen.line([[-3.6, -4], [-3.8, -8]], 1.3, 'handC', { color: CHALK, passes: 1, op: 0.7 });
  pen.raw('</g>');
}

// ---------------------------------------------------------------- a whole person

function person(pen, L, E) {
  const G = geom(L);
  const tilt = (L.tilt || 0) + (E.tilt || 0);
  const m = `matrix(${HS} 0 0 ${HS} ${n1(HP[0] - HP[0] * HS)} ${n1(HP[1] - HP[1] * HS)})`;
  const open = (t) => pen.raw(`<g transform="${t ? `rotate(${n1(t)} 50 74) ` : ''}${m}">`);
  torso(pen, L, G);
  if (L.wig === 'judge') {
    open(tilt * 0.4);
    pen.wk = HWK;
    judgeWigBack(pen, G);
    pen.wk = 1;
    pen.raw('</g>');
  }
  open(tilt);
  pen.wk = HWK;
  backHair(pen, L, G);
  ears(pen, L, G);
  headShape(pen, L, G);
  if (!L.wig) capHair(pen, L, G);
  facialHair(pen, L, G);
  if (L.wig === 'barrister') barristerWig(pen, G);
  if (L.wig === 'judge') judgeWigCap(pen, G);
  if (L.hat) hat(pen, L, G);
  nose(pen, L, G);
  const bl = E.brows, br = E.browR || E.brows;
  brow(pen, G, -1, bl, L);
  brow(pen, G, 1, br, L);
  eyes(pen, G, E, L);
  mouth(pen, L, G, E);
  if (E.blush) {
    pen.fill(ell(G.cx - G.ex - 1.5, G.ey + 7, 3.6, 2.1, 8), BLUSH, 'blushL', { op: 0.5, off: 0.3 });
    pen.fill(ell(G.cx + G.ex + 1.5, G.ey + 7, 3.6, 2.1, 8), BLUSH, 'blushR', { op: 0.5, off: 0.3 });
  }
  glasses(pen, L, G);
  if (E.sweat) sweat(pen, G);
  if (E.tear) tear(pen, G);
  pen.wk = 1;
  pen.raw('</g>');
  if (E.hand && L.gesture) {
    const g = L.gesture;
    if (g === 'up') hand(pen, 'point', 80, 102, 6, 1.5, L);
    else if (g === 'open') hand(pen, 'open', 19, 101, -16, 1.5, L);
    else if (g === 'point') hand(pen, 'point', 86, 102, -32, 1.5, L);
  }
}

function moodOf(name, fallback) {
  return MOODS[name] || MOODS[fallback];
}

// ---------------------------------------------------------------- jurors

function makeLook(r, seed, pool) {
  const pick = (arr) => arr[Math.floor(r() * arr.length)];
  const w = (obj) => {
    let t = 0;
    for (const k in obj) t += obj[k];
    let x = r() * t;
    for (const k in obj) {
      x -= obj[k];
      if (x <= 0) return k;
    }
    return Object.keys(obj)[0];
  };
  // Seeds pair up (2k, 2k+1) as one woman and one man, so any run of consecutive seeds is balanced.
  r();
  const s0 = Math.floor(Number(seed) || 0);
  const sex = ((s0 & 1) ^ ((hash('pair:' + (s0 >> 1)) >>> 11) & 1)) ? 'f' : 'm';
  const age = w({ young: 3, mid: 4, old: 3 });
  const skin = Math.floor(r() * SKINS.length);
  const face = pick(['round', 'oval', 'long', 'square', 'heart', sex === 'm' ? 'square' : 'oval']);
  const build = w({ thin: 3, avg: 5, heavy: 2.5 });
  const darkSkin = skin >= 3;
  const styles = {
    m: {
      young: { crop: 3, side: 2, quiff: 2, curly: 1.5, buzz: 1.5, afro: darkSkin ? 2 : 0.2 },
      mid: { crop: 3, side: 2.5, quiff: 1, balding: 2, buzz: 1, curly: 1 },
      old: { bald: 2.5, balding: 3, side: 2, crop: 1.5 },
    },
    f: {
      young: { long: 3, ponytail: 2, bob: 2, wavy: 2, pixie: 1.5, curly: 1.5, afro: darkSkin ? 2 : 0.2, bun: 1 },
      mid: { bob: 3, long: 2, wavy: 2, bun: 2, pixie: 1.5, curly: 1.5 },
      old: { perm: 3, bun: 2.5, bob: 2, pixie: 1.5 },
    },
  };
  const hair = w(styles[sex][age]);
  let hairColor;
  if (age === 'old') hairColor = w({ grey: 4.5, white: 4, dark: 1, black: darkSkin ? 1 : 0.2 });
  else if (darkSkin) hairColor = w({ black: 6, dark: 3, grey: age === 'mid' ? 1.5 : 0 });
  else hairColor = w({ black: 2, dark: 3.5, auburn: 1.5, blond: 2.5, grey: age === 'mid' ? 1.8 : 0 });
  let facial = null;
  if (sex === 'm') {
    const f = age === 'young' ? { none: 5.5, stubble: 2, beard: 1.5, moustache: 1 } : age === 'mid' ? { none: 4.5, beard: 2, moustache: 2, goatee: 1, stubble: 0.5 } : { none: 5, moustache: 2.5, beard: 2.5 };
    facial = w(f);
    if (facial === 'none') facial = null;
  }
  const gl = r() < { young: 0.2, mid: 0.35, old: 0.55 }[age];
  const glasses = gl ? (sex === 'f' ? pick(['round', 'rect', 'cat', 'half', 'heavy']) : pick(['round', 'rect', 'half', 'heavy'])) : null;
  const hatRoll = r();
  let hat = null;
  if (hatRoll < 0.11) hat = sex === 'm' ? pick(['flatcap', 'trilby', 'beanie']) : pick(['cloche', 'beanie']);
  const collarW = sex === 'm'
    ? { tie: 2.5, shirt: 2.5, crew: 2, polo: 1.2, turtle: 0.8, vneck: 1.2 }
    : { blouse: 2, crew: 2, vneck: 1.5, turtle: 1, shirt: 1.2, cardigan: 2 };
  const collar = w(collarW);
  const jacket = (collar === 'tie' && r() < 0.8) || (collar === 'shirt' && r() < 0.4) || (collar === 'blouse' && r() < 0.3);
  const look = {
    seed,
    sex,
    age,
    skin,
    face,
    build,
    hair,
    hairColor,
    facial,
    glasses,
    hat,
    hatColor: hat ? pick(['brown', 'grey', 'moss', 'rust', 'navy', 'mustard', 'plum']) : null,
    pompom: hat === 'beanie' && r() < 0.5,
    clothes: pick(Object.keys(CLOTHES)),
    shirt: pick(Object.keys(SHIRTS)),
    tie: pick(['navy', 'burgundy', 'moss', 'rust', 'plum', 'mustard']),
    collar,
    jacket,
    earrings: sex === 'f' && r() < 0.45 ? pick(['stud', 'hoop', 'drop']) : null,
    nose: pick(['straight', 'straight', 'button', 'hook', 'broad']),
    mouthW: Math.round((8.5 + r() * 3) * 10) / 10,
    brow: Math.round((0.9 + r() * 0.35 + (sex === 'm' ? 0.08 : 0)) * 100) / 100,
    lips: sex === 'f' && r() < 0.4,
    rosy: r() < 0.2,
    tilt: Math.round((r() - 0.5) * 50) / 10,
    headDy: Math.round((r() - 0.5) * 20) / 10,
  };
  if (pool === 'def' && (look.collar === 'polo' || look.collar === 'turtle')) look.collar = 'crew';
  return look;
}

export function jurorLook(seed) {
  return makeLook(mulberry32(hash('juror:' + seed)), seed);
}

const jurorCache = new Map();
export function jurorSvg(look, mood = 'stern') {
  const key = JSON.stringify(look) + '|' + mood;
  let s = jurorCache.get(key);
  if (s) return s;
  const pen = new Pen('j' + JSON.stringify(look));
  person(pen, look, moodOf(mood, 'stern'));
  s = pen.svg();
  if (jurorCache.size > 600) jurorCache.clear();
  jurorCache.set(key, s);
  return s;
}

const defCache = new Map();
export function defendantSvg(seed, mood = 'worried') {
  const key = seed + '|' + mood;
  let s = defCache.get(key);
  if (s) return s;
  const look = makeLook(mulberry32(hash('defendant:' + seed)), seed, 'def');
  look.hat = null;
  const pen = new Pen('d' + seed);
  person(pen, look, moodOf(mood, 'worried'));
  s = pen.svg();
  if (defCache.size > 200) defCache.clear();
  defCache.set(key, s);
  return s;
}

// ---------------------------------------------------------------- the named characters

const BASE = { build: 'avg', nose: 'straight', mouthW: 10, brow: 1.05, tilt: 0, headDy: 0, shirt: 'white' };

const CHARACTERS = {
  pell: {
    ...BASE, sex: 'm', age: 'mid', skin: 1, face: 'long', build: 'thin', hair: 'side', hairColor: 'grey',
    glasses: 'rect', clothes: 'grey', collar: 'tie', tie: 'navy', jacket: true, mouthW: 8, gesture: 'up', brow: 0.95,
  },
  ortega: {
    ...BASE, sex: 'f', age: 'mid', skin: 3, face: 'oval', hair: 'wavy', hairColor: 'black', earrings: 'hoop',
    clothes: 'navy', collar: 'crew', jacket: true, scarf: ['#c95b36', '#d9a83a'], lips: true, gesture: 'open', mouthW: 10.5,
  },
  grimsby: {
    ...BASE, sex: 'm', age: 'mid', skin: 0, face: 'jowl', build: 'heavy', hair: 'bald', hairColor: 'dark', rosy: true,
    clothes: 'navy', collar: 'tie', tie: 'burgundy', jacket: true, brow: 1.4, nose: 'broad', mouthW: 11, gesture: 'point',
  },
  dunmore: {
    ...BASE, sex: 'f', age: 'old', skin: 1, face: 'heart', build: 'thin', hair: 'bun', hairColor: 'white', pearls: true,
    clothes: 'plum', collar: 'blouse', shirt: 'cream', jacket: true, glasses: 'half', lips: true, mouthW: 9, gesture: 'point', nose: 'hook',
  },
  crane: {
    ...BASE, sex: 'f', age: 'mid', skin: 2, face: 'long', hair: 'crop', hairColor: 'dark', wig: 'barrister', gown: 'black',
    collar: 'bands', lips: true, nose: 'hook', headDy: -1.5, gesture: 'point', mouthW: 9.5, earrings: 'stud',
  },
  ironside: {
    ...BASE, sex: 'm', age: 'old', skin: 0, face: 'jowl', build: 'heavy', hair: 'bald', hairColor: 'white', wig: 'judge', gown: 'red',
    collar: 'bands', brow: 1.9, browColor: '#ebe8de', rosy: true, nose: 'broad', mouthW: 11, gesture: 'up',
  },
  counsel: {
    ...BASE, sex: 'x', age: 'young', skin: 3, face: 'oval', hair: 'crop', hairColor: 'dark', gown: 'black', collar: 'bands',
    gesture: 'open', mouthW: 9.5, brow: 1.1,
  },
};

const APPEAL = [
  { ...BASE, sex: 'm', age: 'old', skin: 1, face: 'square', hair: 'bald', hairColor: 'grey', wig: 'barrister', gown: 'black', collar: 'bands', brow: 1.25 },
  { ...BASE, sex: 'f', age: 'old', skin: 4, face: 'oval', hair: 'bob', hairColor: 'grey', wig: 'barrister', gown: 'black', collar: 'bands', glasses: 'round', lips: true },
  { ...BASE, sex: 'm', age: 'old', skin: 2, face: 'long', hair: 'bald', hairColor: 'white', wig: 'barrister', gown: 'black', collar: 'bands', glasses: 'half', brow: 1.15, gesture: 'up' },
];

// Per-character tweaks to the shared moods.
const CHAR_MOODS = {
  pell: { calm: { mouth: 'flat', eyes: 'open', brows: [0.6, 0, -0.6] } },
  ortega: { calm: { mouth: 'smile', brows: [-0.8, -0.8, -1.6], eyes: 'open' } },
  grimsby: { calm: { mouth: 'down', eyes: 'heavy', brows: [2, 0, -0.2] }, argue: { brows: [3.6, -1.6, 0.3], eyes: 'narrow' } },
  dunmore: { calm: { mouth: 'smirk', eyes: 'heavy', brows: [0.4, -0.8, -1] }, argue: { mouth: 'smirk', eyes: 'narrow' } },
  crane: { calm: { mouth: 'smirk', eyes: 'heavy', brows: [0.6, -0.4, -1], browR: [-2, -2.2, -1.8], tilt: -2 }, argue: { browR: [-2.4, -2.8, -1.6] } },
  ironside: { calm: { mouth: 'down', eyes: 'heavy', brows: [1.6, -0.6, 0] }, argue: { eyes: 'narrow', brows: [3.4, -2, 0.3] } },
  counsel: { calm: { mouth: 'smile', eyes: 'open', brows: [-0.8, -0.6, -1.4], look: [0, 0] } },
};

const charCache = new Map();
export function characterSvg(id, mood = 'calm') {
  const key = id + '|' + mood;
  let s = charCache.get(key);
  if (s) return s;
  const m = MOODS[mood] ? mood : 'calm';
  const pen = new Pen('c' + id);
  if (id === 'appeal') {
    // left, right, then the presiding judge in the middle, on top
    const pos = [
      [-10, 42, 0.62],
      [40, 42, 0.62],
      [15, 34, 0.7],
    ];
    for (const i of [0, 1, 2]) {
      const [tx, ty, sc] = pos[i];
      const L = APPEAL[i];
      const E = { ...MOODS[m] };
      if (m === 'argue' && i !== 2) Object.assign(E, { mouth: 'down', eyes: 'heavy', brows: [2, 0, -0.1], hand: 0, tilt: 0 });
      if (m === 'calm') Object.assign(E, { eyes: 'heavy', mouth: i === 2 ? 'flat' : 'down', brows: [1, 0, -0.4] });
      const sub = new Pen('appeal' + i);
      person(sub, L, E);
      pen.raw(`<g transform="translate(${tx} ${ty}) scale(${sc})">` + sub.o.join('') + '</g>');
    }
  } else {
    const L = CHARACTERS[id] || CHARACTERS.counsel;
    const E = { ...MOODS[m], ...((CHAR_MOODS[id] || {})[m] || {}) };
    person(pen, L, E);
  }
  s = pen.svg();
  charCache.set(key, s);
  return s;
}

// ---------------------------------------------------------------- suit icons

const ICONS = {
  evidence:
    '<path d="M4 2.5h9l3.5 3.5v6" fill="none" stroke-width="2"/><path d="M4 2.5v18h7" fill="none" stroke-width="2"/>' +
    '<path d="M7 8h5M7 11.5h3" stroke-width="1.6"/>' +
    '<circle cx="14.5" cy="14.5" r="4.6" fill="none" stroke-width="2.4"/><path d="M18 18l3.6 3.6" stroke-width="3.4"/>',
  testimony:
    '<path d="M7.5 12.5V5M10.8 11.5V3M14.1 11.5V3.6M17.3 12.5V6.2" stroke-width="2.7"/>' +
    '<path d="M6.2 11.4h12.6v4.6c0 3.4-2.5 6-6 6h-1.1c-2.2 0-3.6-1-4.7-2.8l-3.4-5.6c-.6-1 .2-2.2 1.3-1.9l1.3 1.1z" fill="currentColor" stroke="none"/>',
  rhetoric:
    '<g transform="translate(12 12) scale(1.3) translate(-12 -11)"><path d="M3.5 13.5c0-4.6 2.2-7.6 6-9l.9 1.7c-2 1-3 2.6-3.2 4.3 2 0 3.6 1.4 3.6 3.4s-1.6 3.6-3.7 3.6c-2.2 0-3.6-1.6-3.6-4z" fill="currentColor" stroke="none"/>' +
    '<path d="M13 13.5c0-4.6 2.2-7.6 6-9l.9 1.7c-2 1-3 2.6-3.2 4.3 2 0 3.6 1.4 3.6 3.4s-1.6 3.6-3.7 3.6c-2.2 0-3.6-1.6-3.6-4z" fill="currentColor" stroke="none"/></g>',
  procedure:
    '<g transform="translate(12 12) scale(1.12) translate(-12 -12)"><g transform="rotate(-40 12 11)"><rect x="5" y="4.5" width="13" height="6.4" rx="1.4" fill="currentColor" stroke="none"/>' +
    '<rect x="3.6" y="3.6" width="2.4" height="8.2" rx="0.8" fill="currentColor" stroke="none"/><rect x="17" y="3.6" width="2.4" height="8.2" rx="0.8" fill="currentColor" stroke="none"/>' +
    '<path d="M11.5 11v10" stroke-width="2.8"/></g><path d="M12.5 21.4h9" stroke-width="2.6"/></g>',
};

export function suitIcon(suit) {
  const body = ICONS[suit] || ICONS.evidence;
  return (
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
    body + '</svg>'
  );
}
