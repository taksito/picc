(function () {
  class ApiFailure extends Error {
    constructor(code, message) { super(message); this.code = code; }
  }
  function normalizeBase(value) {
    if (!value.trim()) throw new ApiFailure('API_NOT_CONFIGURED', '尚未設定後端 API，請填入已部署的 Worker 網址。');
    let u;
    try { u = new URL(value.trim()); } catch { throw new ApiFailure('INVALID_API_URL', 'API 網址格式錯誤。'); }
    const local = ['localhost', '127.0.0.1'].includes(u.hostname);
    if ((u.protocol !== 'https:' && !(local && u.protocol === 'http:')) || u.username || u.password || u.search || u.hash || u.pathname !== '/') {
      throw new ApiFailure('INVALID_API_URL', '請使用 HTTPS API 網站根網址；本機測試可使用 localhost。');
    }
    return u.origin;
  }
  async function request(base, path, source, timeout = 10000) {
    const origin = normalizeBase(base);
    const url = new URL(path, origin);
    if (url.origin !== origin) throw new ApiFailure('INVALID_API_URL', 'API 路徑錯誤。');
    url.searchParams.set('source', source);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeout);
    try {
      const response = await fetch(url, { signal: controller.signal, credentials: 'omit', headers: { Accept: 'application/json' } });
      let body;
      try { body = await response.json(); } catch { throw new ApiFailure('INVALID_RESPONSE', 'API 回應格式錯誤，請確認後端網址。'); }
      if (!response.ok) throw new ApiFailure(body.error?.code || 'API_ERROR', body.error?.message || `API 錯誤 HTTP ${response.status}`);
      if (!body || !Object.hasOwn(body, 'data')) throw new ApiFailure('INVALID_RESPONSE', 'API 回應缺少資料。');
      return body;
    } catch (e) {
      if (e instanceof ApiFailure) throw e;
      throw new ApiFailure(e.name === 'AbortError' ? 'API_TIMEOUT' : 'API_UNREACHABLE', e.name === 'AbortError' ? 'API 連線逾時，請重試。' : '無法連線 API，請確認網址、網路與跨網域設定。');
    } finally { clearTimeout(timer); }
  }
  window.piccApi = { request, normalizeBase, ApiFailure };
})();
