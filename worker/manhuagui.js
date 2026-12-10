import { parseDocument } from 'htmlparser2';
import LZString from 'lz-string';
import { ApiError } from './sources.js';

const ORIGIN = 'https://tw.manhuagui.com';
const IMAGE_ORIGIN = 'https://us.hamreus.com'; // Source reader's image server, also used by Quiet Comic.
const periods = { day: '', week: 'week.html', month: 'month.html', total: 'total.html' };
const all = (node, predicate) => {
  const result = [];
  function visit(n) { if (predicate(n)) result.push(n); for (const child of n.children || []) visit(child); }
  visit(node); return result;
};
const text = node => {
  if (!node || ['script', 'style', 'noscript', 'template'].includes(node.name) || node.attribs?.hidden !== undefined || node.attribs?.['aria-hidden'] === 'true' || /display\s*:\s*none|visibility\s*:\s*hidden/i.test(node.attribs?.style || '')) return '';
  return node.type === 'text' ? node.data : (node.children || []).map(text).join('');
};
const hasClass = (n, value) => (n.attribs?.class || '').split(/\s+/).includes(value);
function checkPage(html) {
  if (/cf-chl-|challenge-platform|<title>\s*Just a moment|<title>[^<]*captcha/i.test(html)) throw new ApiError(403, 'SOURCE_VERIFICATION_REQUIRED', '來源要求驗證，請開啟原站；PICC 已停止載入。');
  const doc = parseDocument(html);
  if (/已被列[為为]限制漫[畫画]|不[適适]合未成年[觀观][眾众]|(?:法定)?年[齡龄]已超[過过]\s*18\s*[歲岁]/.test(text(doc))) throw new ApiError(403, 'SOURCE_RESTRICTED', '來源顯示分級限制，請至原站閱讀。');
  return doc;
}
const comicURL = value => {
  try { const u = new URL(value, ORIGIN); return u.origin === ORIGIN && !u.username && !u.password && /^\/comic\/\d+\/(?:\d+\.html)?$/.test(u.pathname) ? u : null; } catch { return null; }
};
export function parseListing(html) {
  const doc = checkPage(html), found = new Map();
  for (const a of all(doc, n => n.name === 'a' && n.attribs?.href)) {
    const u = comicURL(a.attribs.href);
    if (!u || !/^\/comic\/\d+\/$/.test(u.pathname)) continue;
    const title = text(a).trim() || a.attribs.title || all(a, n => n.name === 'img')[0]?.attribs?.alt;
    const id = u.pathname.split('/')[2];
    if (!title || found.has(id)) continue;
    let row = a; while (row.parent && !['li', 'tr'].includes(row.name)) row = row.parent;
    found.set(id, { id, title, sourceUrl: u.href, latest: text(row).match(/第[^\s]{1,25}[話卷回]/)?.[0] || '' });
  }
  if (!found.size) throw new ApiError(502, 'SOURCE_FORMAT_CHANGED', '尚未辨識到來源作品清單，請開啟原站或稍後重試。');
  return [...found.values()];
}
export function parseComic(html, id) {
  const doc = checkPage(html), root = `${ORIGIN}/comic/${id}/`, chapters = new Map();
  const directory = all(doc, n => hasClass(n, 'chapter-list'));
  const anchors = (directory.length ? directory : [doc]).flatMap(d => all(d, n => n.name === 'a' && n.attribs?.href));
  for (const a of anchors) {
    const u = comicURL(a.attribs.href);
    if (!u || !u.href.startsWith(root) || !/\/\d+\.html$/.test(u.pathname)) continue;
    const title = (a.attribs.title || text(a)).replace(/\d+p$/, '').trim();
    if (!title || /開始閱讀|最新章節/.test(title)) continue;
    const chapterId = u.pathname.match(/\/(\d+)\.html$/)[1];
    chapters.set(chapterId, { id: chapterId, title, sourceUrl: u.href });
  }
  const title = text(all(doc, n => n.name === 'h1')[0]).trim();
  if (!title || !chapters.size) throw new ApiError(502, 'SOURCE_FORMAT_CHANGED', '尚未取得作品章節，請開啟原站確認。');
  const description = text(all(doc, n => ['intro-all', 'intro-cut', 'book-intro'].some(c => hasClass(n, c)))[0]).trim();
  return { id, title, description, sourceUrl: root, chapters: [...chapters.values()] };
}
const unquote = value => value.replace(/\\(x[\da-fA-F]{2}|u[\da-fA-F]{4}|[\\'"nrt])/g, (_, escape) => {
  if (escape[0] === 'x' || escape[0] === 'u') return String.fromCharCode(parseInt(escape.slice(1), 16));
  return ({ n: '\n', r: '\r', t: '\t' })[escape] || escape;
});
// Decode the source's text packing only. Never evaluate downloaded JavaScript.
export function parseReader(html, comicId, chapterId) {
  checkPage(html);
  const match = html.match(/}\s*\(\s*'((?:\\.|[^'\\])*)'\s*,\s*(\d+)\s*,\s*(\d+)\s*,\s*'((?:\\.|[^'\\])*)'/);
  let decoded;
  if (match) {
    const radix = Number(match[2]), count = Number(match[3]);
    if (radix < 2 || radix > 62 || count > 20000 || match[4].length > 20000 || match[1].length > 200000) throw new ApiError(502, 'SOURCE_FORMAT_CHANGED', '來源閱讀資料格式已變更。');
    const raw = unquote(match[4]);
    const expanded = raw.includes('|') ? raw : LZString.decompressFromBase64(raw);
    if (!expanded || expanded.length > 1000000) throw new ApiError(502, 'SOURCE_FORMAT_CHANGED', '來源閱讀資料超過格式限制。');
    const dictionary = expanded.split('|');
    if (!dictionary || dictionary.length > 20000) throw new ApiError(502, 'SOURCE_FORMAT_CHANGED', '無法辨識來源閱讀資料。');
    const alphabet = '0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ';
    decoded = unquote(match[1]).replace(/\b[0-9a-zA-Z]+\b/g, token => {
      let value = 0;
      for (const char of token) { const digit = alphabet.indexOf(char); if (digit >= radix) return token; value = value * radix + digit; if (value > count) return token; }
      return value < count && dictionary[value] ? dictionary[value] : token;
    });
  } else decoded = html;
  const object = decoded.match(/\.imgData\((\{[\s\S]*?\})\)\./);
  let data;
  try { data = JSON.parse(object?.[1]); } catch { throw new ApiError(502, 'SOURCE_FORMAT_CHANGED', '來源尚未提供可辨識的圖片資料。'); }
  if (String(data.bid) !== comicId || String(data.cid) !== chapterId || !Array.isArray(data.files) || !data.files.length || data.files.length > 2000 || typeof data.path !== 'string' || !data.path.startsWith('/') || data.path.includes('..') || data.path.includes('\\') || data.path.startsWith('//')) throw new ApiError(502, 'SOURCE_FORMAT_CHANGED', '來源圖片資料與章節不符。');
  if (data.block_cc || Number(data.status) !== 0) throw new ApiError(403, 'SOURCE_RESTRICTED', '來源標示此章節不可讀，請至原站確認。');
  const pages = data.files.map(file => {
    if (typeof file !== 'string' || !/^[^/\\?#]+\.(jpg|jpeg|png|webp|gif|avif)$/i.test(file) || file.includes('..')) throw new ApiError(502, 'SOURCE_FORMAT_CHANGED', '來源圖片檔名不正確。');
    const u = new URL(data.path + file, IMAGE_ORIGIN);
    if (u.origin !== IMAGE_ORIGIN) throw new ApiError(502, 'SOURCE_FORMAT_CHANGED', '來源圖片主機不正確。');
    if (!data.sl || !/^\d+$/.test(String(data.sl.e)) || !/^[\w-]{1,200}$/.test(data.sl.m)) throw new ApiError(502, 'SOURCE_FORMAT_CHANGED', '來源圖片參數尚未提供。');
    u.searchParams.set('e', data.sl.e); u.searchParams.set('m', data.sl.m);
    return u.href;
  });
  return { pages, expiresAt: Number(data.sl.e) * 1000 };
}
async function readBounded(response, limit) {
  const reader = response.body?.getReader(); if (!reader) return new Uint8Array();
  let size = 0; const chunks = [];
  while (true) { const { done, value } = await reader.read(); if (done) break; size += value.length; if (size > limit) { await reader.cancel(); throw new ApiError(502, 'SOURCE_TOO_LARGE', '來源回應超過大小限制。'); } chunks.push(value); }
  const bytes = new Uint8Array(size); let offset = 0; for (const c of chunks) { bytes.set(c, offset); offset += c.length; } return bytes;
}
export function createManhuagui(fetcher = fetch) {
  const cache = new Map(), pending = new Map();
  async function request(url) {
    let response;
    try { response = await fetcher(url, { redirect: 'manual', headers: { Accept: 'text/html' }, signal: AbortSignal.timeout(12000) }); }
    catch { throw new ApiError(502, 'SOURCE_UNREACHABLE', '無法連接漫畫櫃，請稍後重試。'); }
    if ([401, 403].includes(response.status) || (response.status >= 300 && response.status < 400)) { await response.body?.cancel(); throw new ApiError(403, 'SOURCE_ACCESS_DENIED', '來源拒絕存取或要求轉址，PICC 已停止載入；請開啟原站。'); }
    if (response.status === 404) throw new ApiError(404, 'SOURCE_NOT_FOUND', '來源找不到此作品、章節或圖片。');
    if (!response.ok) throw new ApiError(502, 'SOURCE_ERROR', `來源暫時無法回應（HTTP ${response.status}）。`);
    const type = response.headers.get('content-type')?.split(';')[0];
    if (type !== 'text/html') throw new ApiError(502, 'SOURCE_FORMAT_CHANGED', '來源沒有回傳作品頁面。');
    return { bytes: await readBounded(response, 2 * 1024 * 1024), type };
  }
  async function cached(key, loader) {
    const old = cache.get(key); if (old?.until > Date.now()) return old.data;
    if (pending.has(key)) return pending.get(key);
    const task = (async () => { const data = await loader(); if (cache.size >= 100) cache.delete(cache.keys().next().value); cache.set(key, { data, until: Math.min(Date.now() + 120000, data.expiresAt ? data.expiresAt - 30000 : Infinity) }); return data; })();
    pending.set(key, task); try { return await task; } finally { pending.delete(key); }
  }
  const html = async url => new TextDecoder().decode((await request(url)).bytes);
  const comic = id => cached('book:' + id, async () => parseComic(await html(`${ORIGIN}/comic/${id}/`), id));
  const reader = (id, chapter) => cached('chapter:' + id + ':' + chapter, async () => {
    const book = await comic(id);
    if (!book.chapters.some(ch => ch.id === chapter)) throw new ApiError(404, 'CHAPTER_NOT_FOUND', '此章節不屬於選擇的作品。');
    return parseReader(await html(`${ORIGIN}/comic/${id}/${chapter}.html`), id, chapter);
  });
  return {
    async handle(url, headers) {
      let data; const meta = { source: 'manhuagui', demo: false, sourceUrl: ORIGIN, unofficial: true, fetchedAt: new Date().toISOString() };
      if (['/v1/catalog', '/v1/rankings'].includes(url.pathname)) {
        const period = url.searchParams.get('period') || 'week';
        if (!Object.hasOwn(periods, period)) throw new ApiError(400, 'INVALID_PERIOD', '排行期間不正確。');
        const catalog = url.pathname === '/v1/catalog';
        const path = catalog ? '/list/' : '/rank/' + periods[period];
        const entries = await cached(path, async () => parseListing(await html(ORIGIN + path)));
        const query = (url.searchParams.get('q') || '').toLowerCase();
        data = entries.filter(c => c.title.toLowerCase().includes(query)).map((c, i) => catalog ? c : { ...c, rank: i + 1 });
        meta.sourceUrl = ORIGIN + path; meta.label = catalog ? '漫畫櫃目錄（目前來源頁面）' : '漫畫櫃來源排行'; meta.partial = catalog;
      } else {
        const match = url.pathname.match(/^\/v1\/comics\/(\d{1,12})(?:\/(chapters)(?:\/(\d{1,12})\/pages)?)?$/);
        if (!match) throw new ApiError(404, 'NOT_FOUND', '找不到此漫畫 API 路徑。');
        const [, id, chapters, chapter] = match, book = await comic(id);
        meta.sourceUrl = book.sourceUrl;
        if (!chapters) { const { chapters: _, ...summary } = book; data = summary; }
        else if (!chapter) data = book.chapters;
        else { const reading = await reader(id, chapter); data = reading.pages.map((page, i) => ({ number: i + 1, url: page })); }
      }
      headers.set('Content-Type', 'application/json; charset=utf-8');
      return new Response(JSON.stringify({ data, meta }), { headers });
    }
  };
}
