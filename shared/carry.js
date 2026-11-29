// Carrying saves from the arcade's old address to its new one (2026-11-28).
//
// Browsers keep localStorage per origin, so moving from richardtape.github.io/claudes-games/ to
// games.richardtape.com would have left every player's progress behind. The old address now
// serves only a redirect page (the repo's gh-pages branch; its source is docs/old-address.html).
// On a browser's first visit it gathers every `cg:` key and sends them in the URL fragment
// to /moved.html (which is never sent to any server), and moved.html writes them here.
//
// Rules: only `cg:<slug>:<key>` string values, only keys this origin doesn't already have (a
// save made here always wins), and the onward address must be a path on this site.

export const MAX_FRAGMENT = 1_500_000;

/** Base64url of the UTF-8 JSON of `payload` (what the old address's page builds). */
export function encodeSaves(payload) {
  const bytes = new TextEncoder().encode(JSON.stringify(payload));
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/** The payload from a `#saves=` fragment, or null if it isn't one. Never throws. */
export function decodeSaves(hash) {
  const m = /^#saves=([A-Za-z0-9_-]+)$/.exec(hash || '');
  if (!m || m[1].length > MAX_FRAGMENT) return null;
  try {
    const bin = atob(m[1].replace(/-/g, '+').replace(/_/g, '/'));
    const data = JSON.parse(new TextDecoder().decode(Uint8Array.from(bin, (c) => c.charCodeAt(0))));
    return data && data.v === 1 && typeof data.items === 'object' && data.items ? data : null;
  } catch {
    return null;
  }
}

/** A same-site path to go on to: `next` if it is one, else '/'. */
export function safeNext(next) {
  return typeof next === 'string' && /^\/(?![/\\])/.test(next) && !/[\\\s]/.test(next.split('#')[0]) ? next : '/';
}

/** Write the payload's saves into `storage` (localStorage-like). Returns how many were written. */
export function importSaves(storage, payload) {
  let written = 0;
  for (const [key, value] of Object.entries(payload?.items || {})) {
    if (!/^cg:[a-z0-9-]+:/.test(key) || typeof value !== 'string') continue;
    try {
      if (storage.getItem(key) !== null) continue;
      storage.setItem(key, value);
      written++;
    } catch {
      break; // storage blocked or full: keep what fitted
    }
  }
  return written;
}
