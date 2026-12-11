# PICC V1.6.1：修正章節開啟空白閱讀器

漫畫櫃章節現在以明確標示的「到漫畫櫃閱讀」連結，開啟對應原始章節的新分頁。作品頁會先說明 PICC 目前無法直接顯示漫畫櫃圖片；不再先呼叫圖片清單 API 並開啟已知無法載圖的閱讀器。這是章節連結與失敗流程修正，並未解決 PICC 內的漫畫櫃圖片讀取限制。

前端版本與離線介面快取已更新至 V1.6.1；設定、收藏及本機匯入資料保留。以瀏覽器測試驗證章節指向精確的原始網址、開啟新分頁、不請求圖片清單且不顯示空白閱讀器。原站頁面的可用性仍由來源網站決定。

以下為 V1.6 的部署與來源驗證紀錄：

---

# PICC V1.6：漫畫櫃公開頁面版本（圖片讀取未完成）

本版本已依使用者要求於 2026-12-10 部署至正式 Cloudflare Worker 與 GitHub Pages。排行、作品與章節可用；真實圖片直連仍有 HTTP 403，尚不能完成漫畫櫃圖片閱讀。

Worker：https://picc-api.taksito.workers.dev ，版本 ffa7b76f-9489-4243-aaee-3da9c316e6ac。
前端：https://taksito.github.io/picc/ 。手機直接開啟即可，不依賴 D:\\comic 或電腦保持開機。

2026-12-10 Cloudflare 遠端預覽實測：

- 真實週排行榜：50 部作品。
- 測試作品：170 個章節；測試章節：48 個來源圖片網址。
- 第一張圖片以不帶 Referer 的正常直接請求取得 HTTP 403，因此停止後續真實讀圖；沒有切換網域、偽造來源、修改來源簽章或重試繞過。
- 使用來源 Referer 代取及轉送圖片的操作遭自動安全審核拒絕，該實作已從此分支移除。

本版本的工作：

- Worker 解析固定漫畫櫃公開排行、目錄、作品、章節與公開頁面內的圖片資料。
- 以 JSON 及文字解包處理頁面資料，不執行來源 JavaScript，不產生或修改圖片簽章。
- 回傳來源原始圖片網址；Worker 不取得或轉送圖片，不設定 Referer，不帶登入 Cookie。
- 公開前端僅顯示漫畫櫃來源，保留作品及章節原始連結。來源拒絕、驗證、分級限制或格式變更時停止載入。
- 這不是官方 API，來源授權狀態未確認；保留原始連結不表示已取得授權。

驗證：11 項 Node 測試、2 項本機瀏覽器測試、Wrangler 建置均通過。這些測試通過不代表真實漫畫圖片已可閱讀。已依使用者後續明確要求部署；部署成功不表示真實圖片已可閱讀。

開發端點以 ?source=manhuagui 指定來源，沿用 /v1/catalog、/v1/rankings、/v1/comics/:id、/v1/comics/:id/chapters、/v1/comics/:id/chapters/:chapter/pages。目錄只涵蓋目前來源清單頁，並非完整站內搜尋。

以下為正式 main 版本的部署及操作紀錄，保留作為背景：

---

# PICC V1.5 漫畫閱讀器

前端：https://taksito.github.io/picc/ 。保留本機圖片、ZIP/CBZ、收藏、閱讀進度與離線介面，新增 Cloudflare Worker API 及線上章節閱讀。

## 目前可用的來源

- `demo`：本專案程式繪製的「星際冒險」三頁原創示範。目錄、章節、頁面圖片皆可實際測試。總排行只表示**示範展示順序，非人氣排行**；沒有日／週／月排行。
- `authorized`：部署時隨附的授權作品庫 `worker/catalog.json`。預設為空，回傳 `503 SOURCE_NOT_CONFIGURED`。必須先加入你持有顯示權的作品及授權紀錄。
- `manhuagui`：**未啟用**，回傳 `403 SOURCE_NOT_AUTHORIZED`。沒有採用第三方非官方抓取 API，也沒有抓取、解密、繞過登入、付費牆或防盜連。

2026-12-10 檢查漫畫櫃公開首頁與[關於我們／知識產權說明](https://www.manhuagui.com/contact.html)：站方表示圖片來自用戶分享、權利屬作者及發行商，並禁止下載。公開頁面可被檢索不代表 PICC 獲准重新顯示圖片；未找到可確認的 PICC 第三方使用授權或官方 API 合約。部分網址無法透過查詢工具存取，不能宣稱即時來源可用。既有硬編碼排行快照已移除。舊漫畫櫃線上書籤保留為外部連結。

**加入 Worker 並不會讓漫畫櫃商業漫畫自動可讀。**

## 安裝、測試與部署

需要 Node.js 22.12+（本次本機使用 26.13.0）。

```sh
npm ci
npm test
npm run check
npm run dev
```

`npm run check` 只建置，沒有部署。Worker 本機預設位址為 `http://localhost:8787`。

完整瀏覽器測試：

```sh
npm run test:browser
```

預設使用已安裝的 Microsoft Edge，測試會啟動真正的 Wrangler 本機 Worker 與 4173 靜態網站。其他系統可先 `npx playwright install chromium`，再設定環境變數 `PICC_TEST_CHANNEL=chromium`。GitHub Actions 已提供同樣檢查；CI 結果請看實際執行記錄。

正式部署需先有 Cloudflare 帳號及 Worker 寫入權限：

```sh
npx wrangler whoami
npx wrangler login --scopes account:read user:read workers_scripts:write
npm run deploy
```

亦可在自己的環境設定 Cloudflare API Token 與帳號 ID，請勿寫入程式或提交 Git。登入流程由帳號持有人完成。只使用實際部署輸出中的 HTTPS 網址，不推測 workers.dev 子網域。

部署後：

1. 正式網站已預設連接 `https://picc-api.taksito.workers.dev`。開啟 PICC →「排行」即可載入原創示範。若要更換部署，請填入 Worker **根網址**並按「儲存並連線」；覆寫設定只儲存在此裝置。
2. 或將實際網址填入 `config.js` 的 `window.PICC_API_BASE` 並提交，供所有裝置使用。
3. 選「原創示範」→ 作品目錄 → 星際冒險 → 第一章，確認圖片、翻頁與重新開啟進度正常。
4. 以正式 Pages 網站測試 CORS；可用 `curl -i -H "Origin: https://taksito.github.io" https://實際網址/v1/catalog?source=demo` 檢查允許來源標頭。

2026-12-10 已透過使用者授權的 Cloudflare 帳號正式部署至 `https://picc-api.taksito.workers.dev`，Worker 版本為 `0757e015-250e-48f1-9598-3eb39d059c32`。已實測正式 health、目錄、排行、章節、頁面清單及 SVG 圖片回應正常；允許 Pages Origin，拒絕其他網站 Origin。空授權作品庫回 503，漫畫櫃未授權回 403。`config.js` 已寫入正式 API，PWA 快取版本已更新。實體 iPhone 尚未驗證。已安裝的 PWA 可關閉重開以套用新版；API 與遠端圖片不提供離線內容快取。

## API v1

成功回應 `{ "data": ..., "meta": { "source": "demo", "demo": true } }`；失敗回應 `{ "error": { "code": "...", "message": "..." } }`。所有回應為 `Cache-Control: no-store`。沒有任意 URL 代理入口。

| GET 路徑 | 功能 |
| --- | --- |
| `/v1/health` | `{ok:true,version:1}` |
| `/v1/sources` | 來源清單與狀態 |
| `/v1/catalog?source=demo&q=星際` | 名稱搜尋／目錄，無結果回空陣列 |
| `/v1/rankings?source=demo&period=total` | 排行清單及 label、asOf、period；期間支援 day/week/month/total |
| `/v1/comics/star-adventure?source=demo` | 作品介紹、授權摘要 |
| `/v1/comics/star-adventure/chapters?source=demo` | 章節與頁數 |
| `/v1/comics/star-adventure/chapters/departure/pages?source=demo` | 有序 `{number,url}` 圖片清單 |
| `/v1/demo/pages/1.svg` | 原創示範圖片（1–3） |

`source` 未指定時為 `demo`。沒有授權排行資料回 `422 RANKING_UNAVAILABLE`，無效期間回 400；作品／章節／路徑不存在回 404；授權設定錯誤／過期回 503。未授權來源、空作品庫、逾時、無法連線、錯誤 JSON、空頁面與圖片載入失敗，均有明確提示。圖片失敗可在閱讀選單重試或退出，不會回填舊排行。

僅允許 GET／OPTIONS。CORS 明確允許 `https://taksito.github.io` 及本機測試 `http://localhost:4173`、`http://127.0.0.1:4173`；其他 Origin 回 403。正式前端來源必須是 origin（不含 `/picc`）。CORS 不是身分驗證，無 Origin 的公開讀取仍可用；此服務僅適合可公開顯示的授權內容，不能保護付費／私人圖片。

## 加入已授權作品

`worker/catalog.json` 是隨 Worker 部署的靜態來源介面，沒有從請求網址抓取網頁。你需要確認授權適用於 PICC 公開網頁、圖片主機、地域與期限；驗證器只檢查紀錄完整性，不能代替權利人授權。

以下僅為**格式範例，example.org 並非可讀漫畫來源**：

```json
{
  "source": "authorized",
  "name": "已授權作品庫",
  "allowedImageOrigins": ["https://images.example.org"],
  "comics": [{
    "id": "my-comic",
    "title": "我的授權漫畫",
    "description": "作品介紹",
    "authorization": {
      "holder": "實際權利人名稱",
      "basis": "自有著作／實際授權條款",
      "reference": "可公開的授權紀錄或條款網址",
      "allowDisplay": true,
      "expiresAt": "2027-12-31T23:59:59Z"
    },
    "chapters": [{
      "id": "chapter-1",
      "title": "第一章",
      "pages": ["https://images.example.org/my-comic/1.png"]
    }]
  }],
  "rankings": {}
}
```

- 每部作品都必須有 holder、basis、reference、allowDisplay:true；expiresAt 可省略，但填寫後會檢查期限。授權到期會停止供應來源。
- 僅允許管理者在 allowedImageOrigins 列出的 HTTPS 圖片；不接受含帳密的網址。圖片由瀏覽器直接載入，需圖片主機允許公開顯示。PICC 不代傳登入資訊、不偽造 Referer；若主機要求特殊憑證或阻擋外站顯示，請先取得合適授權及正式服務方式。
- `reference` 會顯示在前端，勿放私人合約、憑證或秘密網址。到期或撤銷後，應同步移除圖片主機上的公開存取；撤回 API 並不能撤回已知圖片網址。
- 要提供排行，請加入實際獲授權的 `rankings.day/week/month/total`，每個為 `{ "label": "實際排行依據", "asOf": "真實資料時間 ISO8601", "ids": ["my-comic"] }`。不填就回報排行不可用；不會虛構人氣數據。
- 更新後重新執行測試、建置及部署，再切換前端至「已授權作品庫」。

## 已執行的驗證

- Node API／前端連線測試：目錄到實際 SVG、搜尋、排行來源與時間、CORS 與預檢、錯誤碼、授權紀錄與圖片白名單、逾時及網路失敗。
- 瀏覽器整合測試：真實本機 Worker、手機尺寸畫面、章節／圖片／翻頁／閱讀進度、線上收藏、本機示範閱讀、無設定／無授權／空作品庫／缺排行／圖片失敗重試／API 斷線。
- 正式 GitHub Pages → Cloudflare Worker → 原創示範章節／圖片已用 Chrome 實際操作驗證；第一頁與第二頁均正常顯示、翻頁成功。正式 CORS 預檢回 204，跨網域白名單正常。
- Wrangler 部署建置檢查通過，正式 Worker 已部署。這些結果不代表外部商業漫畫已取得授權或可用。
