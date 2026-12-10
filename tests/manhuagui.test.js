import { test } from 'node:test';
import assert from 'node:assert/strict';
import LZString from 'lz-string';
import { parseListing, parseComic, parseReader, createManhuagui } from '../worker/manhuagui.js';
import { createWorker } from '../worker/index.js';
const listing = '<ul><li><a href="/comic/123/">測試作品</a><a href="/comic/123/456.html">第1話</a></li><li><a href="https://evil.test/comic/99/">外站</a></li></ul>';
const book = '<h1>測試作品</h1><div class="chapter-list"><a href="/comic/123/456.html">第1話</a><a href="/comic/999/888.html">其他作品</a></div>';
const data = () => ({ bid: 123, cid: 456, path: '/test/chapter/', files: ['01.jpg.webp', '02.jpg.webp'], status: 0, block_cc: '', sl: { e: 2000000000, m: 'source-signed-value' } });
const readerHTML = value => `<script>SMH.imgData(${JSON.stringify(value)}).preInit();</script>`;
test('source parsers keep exact source boundaries and real chapter IDs', () => {
  assert.equal(parseListing(listing).length, 1);
  assert.equal(parseListing(listing)[0].sourceUrl, 'https://tw.manhuagui.com/comic/123/');
  assert.deepEqual(parseComic(book, '123').chapters.map(c => c.id), ['456']);
  assert.throws(() => parseListing('<p>已被列為限制漫畫，不適合未成年觀眾</p>'), e => e.code === 'SOURCE_RESTRICTED');
  assert.throws(() => parseListing('<title>Just a moment</title><div class="cf-chl-test"></div>'), e => e.code === 'SOURCE_VERIFICATION_REQUIRED');
  assert.equal(parseListing('<div hidden>已被列為限制漫畫</div>' + listing).length, 1);
});
test('reader metadata is decoded as JSON, without executing source JavaScript', () => {
  const direct = parseReader(readerHTML(data()), '123', '456');
  assert.equal(direct.pages.length, 2);
  assert.equal(new URL(direct.pages[0]).searchParams.get('m'), 'source-signed-value');
  const compressed = LZString.compressToBase64('SMH|imgData|preInit|' + JSON.stringify(data()));
  const packed = `window.eval(function(p,a,c,k,e,d){return p;}('0.1(3).2();',62,4,'${compressed}'['splic']('|'),0,{}));`;
  assert.equal(parseReader(packed, '123', '456').pages.length, 2);
  assert.throws(() => parseReader(readerHTML(data()), '123', '999'));
  const invalid = data(); invalid.files = ['https://evil.test/a.jpg'];
  assert.throws(() => parseReader(readerHTML(invalid), '123', '456'));
  invalid.files = ['01.jpg']; invalid.path = '//evil.test/';
  assert.throws(() => parseReader(readerHTML(invalid), '123', '456'));
  invalid.path = '/test/'; invalid.block_cc = 'TW';
  assert.throws(() => parseReader(readerHTML(invalid), '123', '456'), e => e.code === 'SOURCE_RESTRICTED');
});
test('Worker returns original image URLs without fetching images or forging Referer', async () => {
  const requests = [];
  const adapter = createManhuagui(async (url, options) => {
    requests.push({ url, options });
    const body = url.includes('/rank/') ? listing : url.endsWith('.html') ? readerHTML(data()) : book;
    return new Response(body, { headers: { 'Content-Type': 'text/html; charset=utf-8' } });
  });
  const api = createWorker(undefined, adapter);
  const call = path => api.fetch(new Request('https://api.test' + path, { headers: { Origin: 'https://taksito.github.io' } }));
  const pages = await (await call('/v1/comics/123/chapters/456/pages?source=manhuagui')).json();
  assert.equal(pages.data.length, 2);
  assert.equal(new URL(pages.data[0].url).origin, 'https://us.hamreus.com');
  assert.equal(requests.some(r => r.url.includes('hamreus.com')), false);
  for (const request of requests) {
    assert.equal(request.options.headers.Referer, undefined);
    assert.equal(request.options.redirect, 'manual');
  }
  assert.equal((await call('/v1/manhuagui/comics/123/chapters/456/images/0')).status, 404);
  assert.equal((await call('/v1/comics/123/chapters/999/pages?source=manhuagui')).status, 404);
  assert.equal((await call('/v1/catalog?source=manhuagui&url=https://evil.test')).status, 502); // Fake upstream has no listing at /list/.
});
test('denials and redirects stop immediately without retries or alternate identities', async () => {
  for (const status of [401, 403, 302]) {
    let calls = 0;
    const adapter = createManhuagui(async () => { calls++; return new Response('Denied', { status }); });
    await assert.rejects(adapter.handle(new URL('https://api.test/v1/rankings?source=manhuagui'), new Headers()), e => e.code === 'SOURCE_ACCESS_DENIED');
    assert.equal(calls, 1);
  }
});
