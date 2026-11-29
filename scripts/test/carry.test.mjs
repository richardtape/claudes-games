// Carrying saves from the old address (docs/old-address.html) to the new one (moved.html, shared/carry.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { decodeSaves, encodeSaves, importSaves, safeNext } from '../../shared/carry.js';

const memory = (entries = {}) => {
  const m = new Map(Object.entries(entries));
  return {
    get length() {
      return m.size;
    },
    key: (i) => [...m.keys()][i] ?? null,
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => m.set(k, String(v)),
    map: m,
  };
};

/** Run the old address's script as a browser would, at `href`; returns where it sent the browser. */
function visitOld(href, storage) {
  const html = readFileSync(new URL('../../docs/old-address.html', import.meta.url), 'utf8');
  const script = html.match(/<script>([\s\S]*?)<\/script>/)[1];
  const url = new URL(href);
  let went = null;
  const link = { href: '' };
  runInNewContext(script, {
    location: { hostname: url.hostname, pathname: url.pathname, search: url.search, hash: url.hash, replace: (to) => (went = to) },
    localStorage: storage,
    document: { getElementById: () => link },
    TextEncoder,
    btoa,
  });
  return went;
}

test('old paths go to the same path, query and fragment on the new host', () => {
  const s = memory();
  assert.equal(visitOld('https://richardtape.github.io/claudes-games/', s), 'https://games.richardtape.com/');
  assert.equal(visitOld('https://richardtape.github.io/claudes-games', s), 'https://games.richardtape.com/');
  assert.equal(
    visitOld('https://richardtape.github.io/claudes-games/games/dead-drop/?x=1#join=ABC234', s),
    'https://games.richardtape.com/games/dead-drop/?x=1#join=ABC234',
  );
});

test('saves travel once, intact (unicode included), and only cg: keys', () => {
  const s = memory({ 'cg:dead-drop:meta': '{"name":"Zoë ✓"}', 'cg:the-verdict:career': '[1,2]', 'other-site': 'x' });
  const to = visitOld('https://richardtape.github.io/claudes-games/games/the-verdict/#vs-join=QQ22', s);
  assert.match(to, /^https:\/\/games\.richardtape\.com\/moved\.html#saves=[A-Za-z0-9_-]+$/);
  const payload = decodeSaves(new URL(to).hash);
  assert.deepEqual(payload.items, { 'cg:dead-drop:meta': '{"name":"Zoë ✓"}', 'cg:the-verdict:career': '[1,2]' });
  assert.equal(payload.next, '/games/the-verdict/#vs-join=QQ22');
  // The second visit just redirects: a save deleted on the new site must not come back.
  assert.equal(visitOld('https://richardtape.github.io/claudes-games/', s), 'https://games.richardtape.com/');
});

test('the page does nothing anywhere but the old address', () => {
  assert.equal(visitOld('https://games.richardtape.com/docs/old-address.html', memory({ 'cg:a:b': '1' })), null);
});

test('the page and carry.js encode the same way', () => {
  const payload = { v: 1, next: '/', items: { 'cg:a:b': 'ünï' } };
  assert.deepEqual(decodeSaves(`#saves=${encodeSaves(payload)}`), payload);
});

test('import writes only cg: strings this origin lacks', () => {
  const here = memory({ 'cg:dead-drop:meta': 'newer' });
  const n = importSaves(here, {
    v: 1,
    items: { 'cg:dead-drop:meta': 'older', 'cg:sushi-raft:best': '12', 'evil': 'x', 'cg:x:y': 5, 'cg:BAD:k': 'x' },
  });
  assert.equal(n, 1);
  assert.equal(here.getItem('cg:dead-drop:meta'), 'newer');
  assert.equal(here.getItem('cg:sushi-raft:best'), '12');
  assert.equal(here.getItem('evil'), null);
  assert.equal(here.getItem('cg:x:y'), null);
});

test('decode refuses anything that is not a saves fragment', () => {
  for (const h of ['', '#', '#join=ABC', '#saves=', '#saves=!!', `#saves=${btoa('{"v":2,"items":{}}')}`, '#saves=bm90IGpzb24'])
    assert.equal(decodeSaves(h), null, h);
});

test('the onward address stays on this site', () => {
  assert.equal(safeNext('/games/dead-drop/#join=AB'), '/games/dead-drop/#join=AB');
  for (const bad of ['//evil.example/', '/\\evil.example', 'https://evil.example/', 'javascript:alert(1)', '', null, 5, '/a b'])
    assert.equal(safeNext(bad), '/', String(bad));
});
