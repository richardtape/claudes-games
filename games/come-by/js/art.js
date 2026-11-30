// Come By's drawings, all inline SVG: the Swaledale sheep, the two kennels of collies, boulders,
// rosettes and the dry-stone wall tile. Every sprite is drawn in a 100 × 100 box, facing right.
const INK = '#2b2622';

/** A Swaledale: off-white fleece, black face with a pale muzzle, a curl of horn. `.smit` takes the owner's mark. */
export function sheepSvg() {
  const puffs = [
    [34, 50, 15],
    [48, 41, 16],
    [63, 47, 15],
    [40, 62, 14],
    [56, 63, 15],
    [27, 60, 11],
  ];
  const outline = puffs.map(([x, y, r]) => `<circle cx="${x}" cy="${y}" r="${r + 3.2}"/>`).join('');
  const wool = puffs.map(([x, y, r]) => `<circle cx="${x}" cy="${y}" r="${r}"/>`).join('');
  return `<svg viewBox="7 12 88 88" aria-hidden="true" focusable="false">
    <ellipse class="shadow" cx="48" cy="84" rx="30" ry="6"/>
    <g class="body">
      <g fill="${INK}"><rect x="33" y="68" width="6.5" height="15" rx="2.5"/><rect x="43" y="70" width="6.5" height="14" rx="2.5"/><rect x="55" y="70" width="6.5" height="14" rx="2.5"/><rect x="63" y="68" width="6.5" height="15" rx="2.5"/></g>
      <g fill="${INK}">${outline}</g>
      <g fill="#f4efe1">${wool}</g>
      <path d="M33 44q6-7 14-6M52 56q5 3 10 1M30 58q4 4 9 3" fill="none" stroke="#d9d0b9" stroke-width="2.4" stroke-linecap="round"/>
      <path class="smit" d="M30 47q5-9 13-7q-2 8-8 12z"/>
      <g class="head">
        <path d="M68 37q-9-3-11 5q-1 7 6 7" fill="none" stroke="#b9ab8c" stroke-width="4.5" stroke-linecap="round"/>
        <ellipse cx="78" cy="48" rx="12.5" ry="10.5" fill="${INK}" transform="rotate(18 78 48)"/>
        <ellipse cx="85.5" cy="53" rx="5.6" ry="4.6" fill="#efe9da"/>
        <path d="M66 41l-7-5l3 9z" fill="${INK}"/>
        <circle cx="78.5" cy="45" r="1.9" fill="#f4efe1"/>
      </g>
    </g>
    <g class="puff" fill="#f4efe1" stroke="#2b2622" stroke-width="2"><circle cx="86" cy="27" r="5"/><circle cx="93" cy="17" r="3.6"/></g>
  </svg>`;
}

/** A border collie. Seat 0's kennel is black and white, seat 1's red (brown) and white; the collar and base take the seat's colour. */
export function dogSvg(seat = 0) {
  const coat = seat === 0 ? '#25211e' : '#8a4b22';
  const dark = seat === 0 ? '#100e0c' : '#5d2f12';
  return `<svg viewBox="0 0 100 100" aria-hidden="true" focusable="false">
    <ellipse class="base" cx="50" cy="83" rx="34" ry="9.5"/>
    <g class="body">
      <path d="M22 52q-12-8-9-22" fill="none" stroke="${coat}" stroke-width="8" stroke-linecap="round"/>
      <path d="M14 31q-1-5 1-8" fill="none" stroke="#f6f2e8" stroke-width="7" stroke-linecap="round"/>
      <g fill="${dark}"><rect x="27" y="62" width="8" height="22" rx="3.5"/><rect x="57" y="62" width="8" height="22" rx="3.5"/></g>
      <path d="M20 56q0-15 18-15h20q13 0 15 11q1 14-12 16H34q-14 0-14-12z" fill="${coat}"/>
      <path d="M58 68q9 0 13-8q2-6-1-11q-9 3-12 19z" fill="#f6f2e8"/>
      <g fill="#f6f2e8"><rect x="36" y="64" width="8" height="21" rx="3.5"/><rect x="65" y="63" width="8" height="22" rx="3.5"/></g>
      <path class="collar" d="M60 44q7-1 11 5" fill="none" stroke-width="6.5" stroke-linecap="round"/>
      <g class="head">
        <path d="M63 26l1-14l10 9z" fill="${coat}"/>
        <path d="M76 23l6-11l5 13z" fill="${dark}"/>
        <path d="M60 36q0-14 14-14q10 0 13 9l8 5q3 3-1 6l-10 4q-6 5-14 2q-10-3-10-12z" fill="${coat}"/>
        <path d="M78 23q4 6 5 12l11 3q2 3-1 5l-9 3q-6 0-8-5q-1-9 2-18z" fill="#f6f2e8"/>
        <circle cx="74.5" cy="32.5" r="2.6" fill="#f6f2e8"/><circle cx="75" cy="32.8" r="1.5" fill="${INK}"/>
        <ellipse cx="94" cy="38" rx="3.2" ry="2.7" fill="${INK}"/>
        <path d="M84 45q2 7 6 5q2-3-1-6z" fill="#d9586a"/>
      </g>
    </g>
  </svg>`;
}

/** A limestone boulder with a cushion of moss. */
export function boulderSvg(k = 0) {
  const flip = k % 2 ? ' transform="translate(100 0) scale(-1 1)"' : '';
  return `<svg viewBox="0 0 100 100" aria-hidden="true" focusable="false"><g${flip}>
    <ellipse cx="50" cy="82" rx="42" ry="9" fill="rgba(30,40,20,.3)"/>
    <path d="M12 74q-6-24 12-38q10-18 32-14q22 2 30 22q10 16 0 32q-36 8-74-2z" fill="#bdb8a8" stroke="${INK}" stroke-width="3.5" stroke-linejoin="round"/>
    <path d="M24 36q10-18 32-14q22 2 30 22q-18-12-34-8q-16 2-28 0z" fill="#d9d5c6"/>
    <path d="M30 60q12 4 22-2M56 44l10 14M20 70q8 4 18 2" fill="none" stroke="#8f8a7a" stroke-width="3" stroke-linecap="round"/>
    <path d="M22 40q8-14 22-16q-4 10-12 14q-6 3-10 2z" fill="#8aa043"/>
    <path d="M64 70q10-2 18 2q-8 6-18 4z" fill="#8aa043"/>
  </g></svg>`;
}

/** A show rosette. `ribbon` is its colour, `text` what the centre says (one or two short words). */
export function rosetteSvg(ribbon = '#c8402f', text = '1st', dim = false) {
  const petals = [];
  for (let i = 0; i < 16; i++) petals.push(`<ellipse cx="50" cy="16" rx="8.5" ry="15" transform="rotate(${i * 22.5} 50 42)"/>`);
  return `<svg viewBox="0 0 100 120" aria-hidden="true" focusable="false" class="rosette${dim ? ' dim' : ''}">
    <path d="M36 58l-10 54l14-10l8 14l6-56z" fill="${ribbon}" stroke="${INK}" stroke-width="2.5" stroke-linejoin="round"/>
    <path d="M64 58l10 54l-14-10l-8 14l-6-56z" fill="${ribbon}" stroke="${INK}" stroke-width="2.5" stroke-linejoin="round"/>
    <g fill="${ribbon}" stroke="${INK}" stroke-width="2.5">${petals.join('')}</g>
    <circle cx="50" cy="42" r="21" fill="#f6f2e8" stroke="${INK}" stroke-width="2.5"/>
    <text x="50" y="49" text-anchor="middle" font-size="${text.length > 3 ? 13 : 18}" font-weight="800" fill="${INK}" font-family="Fraunces, Georgia, serif">${text}</text>
  </svg>`;
}

/** The low sun for the day dial. */
export function sunSvg() {
  return `<svg viewBox="0 0 40 40" aria-hidden="true" focusable="false"><circle cx="20" cy="20" r="9" fill="currentColor"/><g stroke="currentColor" stroke-width="3" stroke-linecap="round">${[0, 45, 90, 135, 180, 225, 270, 315].map((a) => `<path d="M20 4v4" transform="rotate(${a} 20 20)"/>`).join('')}</g></svg>`;
}

/** Small icons for the bar: sound, music, help, flag (give up). */
export const ICONS = {
  sound: `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9h4l5-4v14l-5-4H4z" fill="currentColor"/><path d="M16 8.5q3 3.5 0 7M18.5 6q5 6 0 12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>`,
  mute: `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9h4l5-4v14l-5-4H4z" fill="currentColor"/><path d="M16.5 9.5l5 5m0-5l-5 5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>`,
  music: `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 18V6l10-2v12" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><ellipse cx="6.5" cy="18" rx="3" ry="2.4" fill="currentColor"/><ellipse cx="16.5" cy="16" rx="3" ry="2.4" fill="currentColor"/></svg>`,
  help: `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8.5 9q0-4 3.5-4t3.5 3.5q0 2-2 3t-1.500 3" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/><circle cx="12" cy="18.500" r="1.5" fill="currentColor"/></svg>`,
  leave: `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M14 4h5v16h-5M4 12h10m-4-4l4 4l-4 4" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
};

/** One tile of dry-stone wall as a CSS background (two courses of uneven stones). */
export function wallTile() {
  const stones = [
    [1, 1, 22, 10, '#c9c4b4'],
    [25, 1, 14, 10, '#b3ae9e'],
    [41, 1, 26, 10, '#d3cebf'],
    [69, 1, 10, 10, '#a9a494'],
    [-9, 13, 18, 10, '#b9b4a4'],
    [11, 13, 25, 10, '#d0cbbb'],
    [38, 13, 12, 10, '#aea999'],
    [52, 13, 17, 10, '#c4bfaf'],
    [71, 13, 18, 10, '#b9b4a4'],
  ];
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="80" height="24" viewBox="0 0 80 24"><rect width="80" height="24" fill="#57534a"/>${stones
    .map(([x, y, w, h, f]) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="3" fill="${f}"/>`)
    .join('')}<path d="M6 4h8M46 5h12M16 17h10M56 16h7" stroke="#e6e2d6" stroke-width="1.5" stroke-linecap="round" opacity=".7"/><circle cx="31" cy="5" r="1.6" fill="#c7b648"/><circle cx="60" cy="19" r="1.3" fill="#c7b648"/></svg>`;
  return `url("data:image/svg+xml,${encodeURIComponent(svg)}")`;
}
