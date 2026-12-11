(() => {
  const q = id => document.getElementById(id);
  const el = (tag, text) => { const e = document.createElement(tag); if (text) e.textContent = text; return e; };
  const button = (label, fn) => { const b = el('button', label); b.onclick = fn; return b; };
  const demoMode = window.PICC_DEMO_MODE === true;
  q('apiSource').replaceChildren(...(demoMode ? [new Option('原創示範', 'demo'), new Option('已授權作品庫', 'authorized'), new Option('漫畫櫃公開頁面', 'manhuagui')] : [new Option('漫畫櫃', 'manhuagui')]));
  if (!demoMode) { q('listKind').value = 'ranking'; q('rankPeriod').value = 'week'; }
  let entries = [], generation = 0, detailGeneration = 0, selected = null;
  let base = localStorage.getItem('picc-api-base') || window.PICC_API_BASE || '';
  q('apiBase').value = base;
  const source = () => q('apiSource').value;
  const api = path => window.piccApi.request(base, path, source());
  const errorText = e => `${e.message} [${e.code || 'UNKNOWN_ERROR'}]`;
  function favorites() { try { const v = JSON.parse(localStorage.getItem('picc-api-favorites') || '[]'); return Array.isArray(v) ? v : []; } catch { return []; } }
  const isFav = c => favorites().some(v => v.id === c.id && v.source === c.source);
  function toggleFav(c) {
    const items = favorites();
    localStorage.setItem('picc-api-favorites', JSON.stringify(isFav(c) ? items.filter(v => v.id !== c.id || v.source !== c.source) : [...items, c]));
    render();
  }
  function rows(box, data) {
    box.replaceChildren();
    for (const c of data) {
      const row = el('article'), d = el('div');
      d.append(button(c.title + (c.source === 'manhuagui' ? ' · 章節 ›' : ' ›'), () => detail(c)), el('p', c.source === 'demo' ? '原創示範作品' : c.source === 'manhuagui' ? (c.latest || '漫畫櫃') : '已授權作品'));
      const star = button(isFav(c) ? '♥' : '♡', () => toggleFav(c));
      star.setAttribute('aria-label', '收藏 ' + c.title);
      row.append(d, star); box.append(row);
    }
  }
  function render() {
    rows(q('remoteRankRows'), entries.filter(c => c.title.toLowerCase().includes(q('rankSearch').value.toLowerCase())));
    rows(q('rankFavoriteRows'), favorites());
    q('rankFavoriteEmpty').hidden = favorites().length > 0;
    q('rankSaved').textContent = '線上收藏 ' + favorites().length + ' 部';
  }
  async function refresh() {
    const g = ++generation;
    ++detailGeneration; selected = null; q('comicDetail').hidden = true;
    entries = []; render();
    q('rankStatus').textContent = '正在連線 API…';
    try {
      const path = q('listKind').value === 'catalog' ? '/v1/catalog' : '/v1/rankings?period=' + q('rankPeriod').value;
      const body = await api(path);
      if (g !== generation) return;
      if (!Array.isArray(body.data) || body.data.some(c => typeof c.title !== 'string' || !/^[\w-]{1,80}$/.test(c.id))) throw new window.piccApi.ApiFailure('INVALID_RESPONSE', 'API 作品資料格式錯誤。');
      entries = body.data.map(c => ({ ...c, source: source() }));
      q('rankStatus').textContent = (body.meta?.demo ? '原創示範，非商業漫畫。' : source() === 'manhuagui' ? '章節目前需至漫畫櫃原站閱讀。' : '已授權作品庫。') + (body.meta?.label || '作品目錄') + (body.meta?.fetchedAt ? '；讀取時間：' + new Date(body.meta.fetchedAt).toLocaleString() : body.meta?.asOf ? '；資料時間：' + body.meta.asOf : '') + (!entries.length ? '；沒有符合的作品。' : '');
      render();
    } catch (e) { if (g === generation) q('rankStatus').textContent = errorText(e); }
  }
  async function detail(c) {
    const g = ++detailGeneration;
    selected = c;
    const box = q('comicDetail'); box.replaceChildren(); box.hidden = false;
    box.append(button('‹ 返回清單', () => { ++detailGeneration; selected = null; box.hidden = true; }), el('h2', c.title));
    const status = el('p', '正在讀取作品與章節…'); status.setAttribute('role', 'status'); box.append(status);
    const isManga = c.source === 'manhuagui';
    if (isManga && /^\d{1,12}$/.test(c.id)) {
      const note = el('p', '漫畫櫃圖片目前無法在 PICC 內顯示。請點選下方章節，到漫畫櫃原站閱讀。');
      note.setAttribute('role', 'note'); box.append(note);
      const original = el('a', '開啟漫畫櫃原始作品頁'); original.href = `https://tw.manhuagui.com/comic/${c.id}/`; original.target = '_blank'; original.rel = 'noopener noreferrer'; original.style.color = '#a9caff'; box.append(original);
    }
    try {
      const request = path => window.piccApi.request(base, path, c.source);
      const [comic, chapters] = await Promise.all([request('/v1/comics/' + c.id), request('/v1/comics/' + c.id + '/chapters')]);
      if (g !== detailGeneration) return;
      if (!Array.isArray(chapters.data)) throw new window.piccApi.ApiFailure('INVALID_RESPONSE', '章節資料格式錯誤。');
      status.textContent = comic.data.description || '';
      const a = comic.data.authorization;
      if (!isManga) box.append(el('p', a ? `授權：${a.holder}／${a.basis}；紀錄：${a.reference}` : '授權紀錄未提供'));
      box.append(el('h3', isManga ? '章節（在漫畫櫃原站閱讀）' : '線上章節'));
      if (!chapters.data.length) box.append(el('p', '此作品尚無章節。'));
      for (const ch of chapters.data) {
        if (!/^[\w-]{1,80}$/.test(ch.id)) throw new window.piccApi.ApiFailure('INVALID_RESPONSE', '章節識別碼錯誤。');
        if (isManga) {
          if (!/^\d{1,12}$/.test(c.id) || !/^\d{1,12}$/.test(ch.id)) throw new window.piccApi.ApiFailure('INVALID_RESPONSE', '漫畫櫃章節識別碼錯誤。');
          const link = el('a', ch.title + ' · 到漫畫櫃閱讀');
          link.href = `https://tw.manhuagui.com/comic/${c.id}/${ch.id}.html`;
          link.target = '_blank'; link.rel = 'noopener noreferrer';
          link.className = 'chapter-source-link';
          link.style.cssText = 'display:block;padding:14px 12px;margin:10px 0;background:#292c34;color:#a9caff;border-radius:10px;line-height:1.5';
          box.append(link);
          continue;
        }
        const b = button(ch.title + (ch.pageCount ? '（' + ch.pageCount + ' 頁）' : '　閱讀'), async () => {
          b.disabled = true; status.textContent = '正在取得閱讀圖片…';
          try {
            const body = await request('/v1/comics/' + c.id + '/chapters/' + ch.id + '/pages');
            if (g !== detailGeneration) return;
            if (!Array.isArray(body.data) || !body.data.length) throw new window.piccApi.ApiFailure('PAGES_UNAVAILABLE', '此章節沒有可閱讀圖片。');
            const pages = body.data.map(page => {
              const u = new URL(page.url);
              if (u.username || u.password || (u.protocol !== 'https:' && !(u.origin === window.piccApi.normalizeBase(base) && ['localhost', '127.0.0.1'].includes(u.hostname)))) throw new window.piccApi.ApiFailure('INVALID_RESPONSE', '圖片網址不安全。');
              return u.href;
            });
            open({ id: `api:${c.source}:${c.id}:${ch.id}`, name: c.title + '／' + ch.title, pages, remote: true, sourceUrl: c.source === 'manhuagui' ? `https://tw.manhuagui.com/comic/${c.id}/${ch.id}.html` : null });
            status.textContent = '已開啟章節。圖片無法載入時可在閱讀選單重試。';
          } catch (e) { if (g === detailGeneration) status.textContent = errorText(e); }
          finally { b.disabled = false; }
        });
        const row = el('p'); row.append(b); box.append(row);
      }
      const local = books.filter(b => b.id !== 'demo' && (b.series === c.title || b.name === c.title));
      box.append(el('h3', '我的章節'));
      for (const b of local) box.append(button(b.name, () => open(b)));
      box.append(button('＋ 匯入此作品的本機章節', () => { window.piccImportSeries = c.title; q('import').click(); }));
    } catch (e) { if (g === detailGeneration) status.textContent = errorText(e); }
  }
  q('apiSettings').onsubmit = e => {
    e.preventDefault();
    try {
      const value = q('apiBase').value.trim();
      base = value ? window.piccApi.normalizeBase(value) : '';
      localStorage.setItem('picc-api-base', base); refresh();
    } catch (err) { ++generation; entries = []; render(); q('rankStatus').textContent = errorText(err); }
  };
  document.querySelectorAll('nav button').forEach(b => b.addEventListener('click', () => {
    ++generation; ++detailGeneration; selected = null; q('comicDetail').hidden = true;
    const rank = b.dataset.tab === 'rank';
    q('remoteRank').hidden = !rank; q('online').hidden = rank;
    q('list').hidden = rank; q('notice').hidden = rank; q('search').hidden = rank;
    q('rankFavorites').hidden = b.dataset.tab !== 'fav'; render(); if (rank) refresh();
  }));
  for (const id of ['apiSource', 'rankPeriod', 'listKind']) q(id).onchange = refresh;
  q('rankRefresh').onclick = refresh; q('rankSearch').oninput = render;
  window.addEventListener('picc:imported', () => { if (selected) detail(selected); });
  q('import').addEventListener('cancel', () => { window.piccImportSeries = null; });
  render();
  if (!demoMode) document.querySelector('nav [data-tab=rank]').click();
})();
