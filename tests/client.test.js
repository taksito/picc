import { test } from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';
const code = readFileSync(new URL('../api.js', import.meta.url), 'utf8');
function client(fetch) {
  const window = {};
  vm.runInNewContext(code, { window, URL, fetch, AbortController, setTimeout, clearTimeout });
  return window.piccApi;
}
test('client validates API configuration and reports transport/response failures', async () => {
  const api = client(() => { throw Error('network'); });
  assert.equal(api.normalizeBase('https://api.example.org/'), 'https://api.example.org');
  for (const base of ['', 'invalid', 'http://api.example.org', 'https://user:pass@api.example.org', 'https://api.example.org/path', 'https://api.example.org/?key=secret']) assert.throws(() => api.normalizeBase(base));
  await assert.rejects(api.request('https://api.example.org', '/v1/catalog', 'demo'), e => e.code === 'API_UNREACHABLE');
  const invalid = client(async () => new Response('<html>not an API</html>'));
  await assert.rejects(invalid.request('https://api.example.org', '/v1/catalog', 'demo'), e => e.code === 'INVALID_RESPONSE');
  const denied = client(async () => Response.json({ error: { code: 'SOURCE_NOT_AUTHORIZED', message: 'Denied' } }, { status: 403 }));
  await assert.rejects(denied.request('https://api.example.org', '/v1/catalog', 'demo'), e => e.code === 'SOURCE_NOT_AUTHORIZED');
  const timeout = client((url, { signal }) => new Promise((resolve, reject) => signal.addEventListener('abort', () => reject(signal.reason))));
  await assert.rejects(timeout.request('https://api.example.org', '/v1/catalog', 'demo', 5), e => e.code === 'API_TIMEOUT');
});
