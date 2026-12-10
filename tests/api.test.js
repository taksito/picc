import { test } from 'node:test';
import assert from 'node:assert/strict';
import worker, { createWorker } from '../worker/index.js';
import { validateCatalog, getSource } from '../worker/sources.js';
const origin = 'https://taksito.github.io';
const call = (path, options = {}) => worker.fetch(new Request('https://picc.test' + path, { headers: { Origin: origin }, ...options }));
const json = async path => (await call(path)).json();

test('catalog → comic → chapters → pages → real original SVG', async () => {
  const catalog = await json('/v1/catalog?source=demo');
  assert.equal(catalog.meta.demo, true);
  assert.equal(catalog.data.length, 1);
  const id = catalog.data[0].id;
  const comic = await json(`/v1/comics/${id}`);
  assert.equal(comic.data.authorization.allowDisplay, true);
  const chapters = await json(`/v1/comics/${id}/chapters`);
  const pages = await json(`/v1/comics/${id}/chapters/${chapters.data[0].id}/pages`);
  assert.equal(pages.data.length, 3);
  for (const p of pages.data) {
    const r = await call(new URL(p.url).pathname);
    assert.equal(r.status, 200);
    assert.match(r.headers.get('Content-Type'), /image\/svg\+xml/);
    assert.match(await r.text(), /PICC 原創 API 示範/);
  }
});
test('search, explicit ranking provenance, and empty results', async () => {
  assert.deepEqual((await json('/v1/catalog?q=does-not-exist')).data, []);
  assert.equal((await json('/v1/catalog?q=星際')).data.length, 1);
  const rank = await json('/v1/rankings?period=total');
  assert.match(rank.meta.label, /非人氣排行/);
  assert.ok(rank.meta.asOf);
  assert.equal(rank.data[0].rank, 1);
});
test('CORS allows exact Pages origin, including error responses', async () => {
  for (const path of ['/v1/catalog', '/missing', '/v1/catalog?source=authorized']) {
    const r = await call(path);
    assert.equal(r.headers.get('Access-Control-Allow-Origin'), origin);
    assert.equal(r.headers.get('Vary'), 'Origin');
    assert.equal(r.headers.get('Cache-Control'), 'no-store');
  }
  const preflight = await call('/v1/catalog', { method: 'OPTIONS', headers: { Origin: origin, 'Access-Control-Request-Method': 'GET', 'Access-Control-Request-Headers': 'accept' } });
  assert.equal(preflight.status, 204);
  assert.equal(preflight.headers.get('Access-Control-Allow-Methods'), 'GET, OPTIONS');
  for (const badOrigin of ['https://taksito.github.io.evil.test', 'https://evil.test', 'null']) {
    const r = await call('/v1/catalog', { headers: { Origin: badOrigin } });
    assert.equal(r.status, 403);
    assert.equal(r.headers.get('Access-Control-Allow-Origin'), null);
  }
});
test('defined failure states never fall back to invented manga', async () => {
  for (const [path, status, code] of [
    ['/v1/catalog?source=authorized', 503, 'SOURCE_NOT_CONFIGURED'],
    ['/v1/catalog?source=manhuagui', 403, 'SOURCE_NOT_AUTHORIZED'],
    ['/v1/catalog?source=unknown', 404, 'SOURCE_NOT_FOUND'],
    ['/v1/rankings?period=day', 422, 'RANKING_UNAVAILABLE'],
    ['/v1/rankings?period=bad', 400, 'INVALID_PERIOD'],
    ['/v1/comics/missing', 404, 'COMIC_NOT_FOUND'],
    ['/v1/comics/star-adventure/chapters/missing/pages', 404, 'CHAPTER_NOT_FOUND'],
    ['/v1/catalog/extra', 404, 'NOT_FOUND'],
    ['/v1/comics', 404, 'NOT_FOUND'],
    ['/v1/demo/pages/4.svg', 404, 'NOT_FOUND'],
    ['/proxy?url=https://example.com', 404, 'NOT_FOUND']
  ]) {
    const r = await call(path), body = await r.json();
    assert.equal(r.status, status, path); assert.equal(body.error.code, code, path);
    assert.equal(body.data, undefined);
  }
  const post = await call('/v1/catalog', { method: 'POST' });
  assert.equal(post.status, 405); assert.equal(post.headers.get('Allow'), 'GET, OPTIONS');
  assert.equal((await call('/v1/catalog', { method: 'OPTIONS', headers: { Origin: origin, 'Access-Control-Request-Method': 'POST' } })).status, 405);
  assert.equal((await call('/v1/catalog', { method: 'OPTIONS', headers: { Origin: origin, 'Access-Control-Request-Headers': 'authorization' } })).status, 400);
});
const validCatalog = () => ({
  allowedImageOrigins: ['https://images.example.org'],
  comics: [{ id: 'owned', title: 'Authorized work', authorization: { holder: 'Test owner', basis: 'written permission', reference: 'Permission record 1', allowDisplay: true }, chapters: [{ id: 'one', title: 'One', pages: ['https://images.example.org/one.png'] }] }],
  rankings: { total: { label: 'Owner curated', asOf: '2026-01-01T00:00:00Z', ids: ['owned'] } }
});
test('authorized adapter enforces explicit permission and image allowlist', () => {
  assert.equal(validateCatalog(validCatalog()).comics.length, 1);
  for (const mutate of [
    c => delete c.comics[0].authorization,
    c => { c.comics[0].authorization.allowDisplay = false; },
    c => { c.comics[0].authorization.reference = ''; },
    c => { c.comics[0].authorization.holder = 42; },
    c => { delete c.comics[0].id; },
    c => { c.comics[0].authorization.expiresAt = '2020-01-01'; },
    c => { c.comics[0].authorization.expiresAt = 'garbage'; },
    c => { c.comics[0].chapters[0].pages = ['https://evil.test/image.png']; },
    c => { c.comics[0].chapters[0].pages = ['javascript:alert(1)']; },
    c => { c.comics[0].chapters[0].pages = ['https://user:password@images.example.org/image.png']; },
    c => { c.comics.push(structuredClone(c.comics[0])); },
    c => { c.rankings.total.ids = ['missing']; },
    c => { c.rankings.total.asOf = 'invalid'; }
  ]) {
    const c = validCatalog(); mutate(c); assert.throws(() => validateCatalog(c));
  }
});
test('configured authorized adapter serves real manifest content and clear empty-page states', async () => {
  // This fixture tests the contract only; example.org is never fetched or claimed as live content.
  const catalog = validCatalog();
  const api = createWorker(id => getSource(id, catalog));
  const get = path => api.fetch(new Request('https://picc.test' + path + '?source=authorized'));
  assert.equal((await (await get('/v1/catalog')).json()).data[0].title, 'Authorized work');
  assert.equal((await (await get('/v1/comics/owned/chapters')).json()).data[0].pageCount, 1);
  const pages = await (await get('/v1/comics/owned/chapters/one/pages')).json();
  assert.equal(pages.data[0].url, 'https://images.example.org/one.png');
  const rankings = await (await get('/v1/rankings')).json();
  assert.equal(rankings.meta.demo, false);
  assert.equal(rankings.meta.label, 'Owner curated');
  catalog.comics[0].chapters[0].pages = [];
  const empty = await get('/v1/comics/owned/chapters/one/pages');
  assert.equal(empty.status, 404);
  assert.equal((await empty.json()).error.code, 'PAGES_UNAVAILABLE');
});
