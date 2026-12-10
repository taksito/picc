import { ApiError, getSource, demoPage } from './sources.js';
import { createManhuagui } from './manhuagui.js';
const allowedOrigins = new Set(['https://taksito.github.io', 'http://localhost:4173', 'http://127.0.0.1:4173']);
const headersFor = request => {
  const headers = new Headers({ 'Vary': 'Origin', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
  const origin = request.headers.get('Origin');
  if (allowedOrigins.has(origin)) headers.set('Access-Control-Allow-Origin', origin);
  return headers;
};
export function createWorker(resolveSource = getSource, manhuagui = createManhuagui()) { return {
  async fetch(request) {
    const headers = headersFor(request);
    const json = (value, status = 200) => { headers.set('Content-Type', 'application/json; charset=utf-8'); return new Response(JSON.stringify(value), { status, headers }); };
    try {
      const origin = request.headers.get('Origin');
      if (origin && !allowedOrigins.has(origin)) throw new ApiError(403, 'ORIGIN_NOT_ALLOWED', '此網站未獲准跨網域存取。');
      if (request.method === 'OPTIONS') {
        const method = request.headers.get('Access-Control-Request-Method');
        if (method && method !== 'GET') throw new ApiError(405, 'METHOD_NOT_ALLOWED', '僅提供 GET 讀取。');
        const requested = request.headers.get('Access-Control-Request-Headers');
        if (requested && requested.toLowerCase().split(',').some(h => h.trim() !== 'accept')) throw new ApiError(400, 'HEADERS_NOT_ALLOWED', '不支援此請求標頭。');
        headers.set('Access-Control-Allow-Methods', 'GET, OPTIONS');
        headers.set('Access-Control-Allow-Headers', 'Accept');
        return new Response(null, { status: 204, headers });
      }
      if (request.method !== 'GET') { headers.set('Allow', 'GET, OPTIONS'); throw new ApiError(405, 'METHOD_NOT_ALLOWED', '僅提供 GET 讀取。'); }
      const url = new URL(request.url);
      if (url.pathname === '/v1/health') return json({ ok: true, version: 1 });
      if (url.pathname === '/v1/sources') return json({ data: [
        { id: 'demo', name: '原創示範', status: 'available', demo: true },
        { id: 'authorized', name: '已授權作品庫', status: (() => { try { resolveSource('authorized'); return 'available'; } catch (e) { return e.code; } })() },
        { id: 'manhuagui', name: '漫畫櫃公開頁面（非官方 API）', status: 'public_page_adapter', licenseStatus: 'not_verified' }
      ] });
      if (url.searchParams.get('source') === 'manhuagui') return await manhuagui.handle(url, headers);
      const image = url.pathname.match(/^\/v1\/demo\/pages\/([1-3])\.svg$/);
      if (image) { headers.set('Content-Type', 'image/svg+xml; charset=utf-8'); return new Response(demoPage(Number(image[1])), { headers }); }
      const match = url.pathname.match(/^\/v1\/(catalog|rankings|comics)(?:\/([a-zA-Z0-9_-]{1,80})(?:\/(chapters)(?:\/([a-zA-Z0-9_-]{1,80})\/(pages))?)?)?$/);
      if (!match) throw new ApiError(404, 'NOT_FOUND', '找不到此 API 路徑。');
      const [, resource, comicId, chapters, chapterId] = match;
      if ((resource !== 'comics' && comicId) || (resource === 'comics' && !comicId)) throw new ApiError(404, 'NOT_FOUND', '找不到此 API 路徑。');
      const source = resolveSource(url.searchParams.get('source') || 'demo');
      const meta = { source: source.id, demo: source.demo };
      const summary = c => ({ id: c.id, title: c.title, description: c.description || '', authorization: c.authorization });
      let data;
      if (resource === 'catalog') {
        const q = (url.searchParams.get('q') || '').trim().toLowerCase();
        data = source.comics.filter(c => c.title.toLowerCase().includes(q)).map(summary);
      } else if (resource === 'rankings') {
        const period = url.searchParams.get('period') || 'total';
        if (!['day', 'week', 'month', 'total'].includes(period)) throw new ApiError(400, 'INVALID_PERIOD', '排行期間必須是 day、week、month 或 total。');
        const rank = source.rankings[period];
        if (!rank) throw new ApiError(422, 'RANKING_UNAVAILABLE', '此來源沒有該期間的授權排行資料。');
        meta.label = rank.label; meta.asOf = rank.asOf; meta.period = period;
        data = rank.ids.map((id, i) => ({ ...summary(source.comics.find(c => c.id === id)), rank: i + 1 }));
      } else {
        const c = source.comics.find(c => c.id === comicId);
        if (!c) throw new ApiError(404, 'COMIC_NOT_FOUND', '找不到此漫畫。');
        if (!chapters) data = summary(c);
        else if (!chapterId) data = c.chapters.map(ch => ({ id: ch.id, title: ch.title, pageCount: ch.pages.length }));
        else {
          const ch = c.chapters.find(ch => ch.id === chapterId);
          if (!ch) throw new ApiError(404, 'CHAPTER_NOT_FOUND', '找不到此章節。');
          if (!ch.pages.length) throw new ApiError(404, 'PAGES_UNAVAILABLE', '此章節尚未提供可閱讀圖片。');
          data = ch.pages.map((page, i) => ({ number: i + 1, url: new URL(page, url.origin).href }));
        }
      }
      return json({ data, meta });
    } catch (error) {
      if (error instanceof ApiError) return json({ error: { code: error.code, message: error.message } }, error.status);
      return json({ error: { code: 'INTERNAL_ERROR', message: 'API 暫時無法處理，請稍後重試。' } }, 500);
    }
  }
}; }
export default createWorker();
