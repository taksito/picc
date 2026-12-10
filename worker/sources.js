import catalog from './catalog.json' with { type: 'json' };

export class ApiError extends Error {
  constructor(status, code, message) { super(message); this.status = status; this.code = code; }
}
export const demoComic = {
  id: 'star-adventure', title: '星際冒險（原創 API 示範）',
  description: 'PICC 程式繪製的三頁測試短篇，用於驗證 API 與閱讀器；不是商業漫畫或即時排行。',
  authorization: { holder: 'PICC project', basis: 'project-original', reference: 'worker/sources.js', allowDisplay: true },
  chapters: [{ id: 'departure', title: '第一章：出發', pages: [1, 2, 3].map(n => `/v1/demo/pages/${n}.svg`) }]
};
const idPattern = /^[a-zA-Z0-9_-]{1,80}$/;
const validId = value => typeof value === 'string' && idPattern.test(value);
const nonempty = value => typeof value === 'string' && !!value.trim();
const fail = () => { throw new ApiError(503, 'SOURCE_MISCONFIGURED', '授權作品庫設定錯誤，請由管理者檢查。'); };
// A deployment-time allowlist, never a request-supplied URL or scraper.
export function validateCatalog(value) {
  if (!value || !Array.isArray(value.comics) || !Array.isArray(value.allowedImageOrigins) || !value.rankings || typeof value.rankings !== 'object') fail();
  const origins = new Set(value.allowedImageOrigins);
  for (const origin of origins) {
    try { const u = new URL(origin); if (u.protocol !== 'https:' || u.origin !== origin || u.username || u.password) fail(); } catch { fail(); }
  }
  const seen = new Set();
  for (const c of value.comics) {
    if (!c || !validId(c.id) || seen.has(c.id) || !nonempty(c.title) || !Array.isArray(c.chapters)) fail();
    seen.add(c.id);
    const a = c.authorization;
    if (!a || !nonempty(a.holder) || !nonempty(a.basis) || !nonempty(a.reference) || a.allowDisplay !== true) fail();
    if (a.expiresAt && (!Number.isFinite(Date.parse(a.expiresAt)) || Date.parse(a.expiresAt) <= Date.now())) {
      throw new ApiError(503, 'AUTHORIZATION_EXPIRED', '作品授權已到期或期限無效。');
    }
    const chapters = new Set();
    for (const ch of c.chapters) {
      if (!ch || !validId(ch.id) || chapters.has(ch.id) || !nonempty(ch.title) || !Array.isArray(ch.pages)) fail();
      chapters.add(ch.id);
      for (const page of ch.pages) {
        try { const u = new URL(page); if (u.protocol !== 'https:' || u.username || u.password || !origins.has(u.origin)) fail(); } catch { fail(); }
      }
    }
  }
  for (const [period, r] of Object.entries(value.rankings)) {
    if (!['day', 'week', 'month', 'total'].includes(period) || !r || typeof r.label !== 'string' || !r.label.trim() ||
        !Number.isFinite(Date.parse(r.asOf)) || Date.parse(r.asOf) > Date.now() || !Array.isArray(r.ids) ||
        r.ids.some(id => !seen.has(id)) || new Set(r.ids).size !== r.ids.length) fail();
  }
  return value;
}
export function getSource(id, authorizedCatalog = catalog) {
  if (id === 'demo') return { id, name: '原創示範（非商業漫畫）', demo: true, comics: [demoComic], rankings: {
    total: { label: '示範展示順序（非人氣排行）', asOf: '2026-12-10T00:00:00Z', ids: [demoComic.id] }
  }};
  if (id === 'authorized') {
    const c = validateCatalog(authorizedCatalog);
    if (!c.comics.length) throw new ApiError(503, 'SOURCE_NOT_CONFIGURED', '尚未加入已獲授權的漫畫，請先設定授權作品庫。');
    return { ...c, id, demo: false };
  }
  if (id === 'manhuagui') throw new ApiError(403, 'SOURCE_NOT_AUTHORIZED', '未取得漫畫櫃供 PICC 顯示圖片的授權，此來源未啟用。');
  throw new ApiError(404, 'SOURCE_NOT_FOUND', '找不到此漫畫來源。');
}
export function demoPage(n) {
  const lines = ['準備好，出發！', '發現新的星球。', '下一段冒險等著我們。'];
  return `<svg xmlns="http://www.w3.org/2000/svg" width="480" height="720" viewBox="0 0 480 720"><rect width="480" height="720" fill="#faf8ef"/><text x="24" y="45" font-size="22">PICC 原創 API 示範 — ${n}/3</text><rect x="20" y="70" width="440" height="560" fill="#17263e"/><circle cx="${120 + n * 40}" cy="260" r="90" fill="#b0d7e8"/><path d="M120 530 L240 350 L290 530 L240 490Z" fill="#eee"/><text x="35" y="680" font-size="23">${lines[n - 1]}</text></svg>`;
}
