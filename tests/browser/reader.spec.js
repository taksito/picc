import { test, expect } from '@playwright/test';
test.beforeEach(async ({ page }) => {
  // Exercise unset configuration independently of the deployed production default.
  // The rest of each test connects to the real local Wrangler Worker.
  await page.route('**/config.js', route => route.fulfill({
    contentType: 'application/javascript', body: "window.PICC_API_BASE = ''; window.PICC_DEMO_MODE = true;"
  }));
});
async function connect(page) {
  await page.goto('/');
  await page.locator('nav [data-tab=rank]').click();
  await page.locator('#apiBase').fill('http://127.0.0.1:8787');
  await page.locator('#apiSettings button').click();
  await expect(page.locator('#rankStatus')).toContainText('原創示範');
}
test('real Worker catalog, chapters, images, progress, favorites and local reader', async ({ page }) => {
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  await connect(page);
  await page.locator('#remoteRankRows button').first().click();
  await page.getByRole('button', { name: '第一章：出發（3 頁）' }).click();
  await expect(page.locator('#reader')).toBeVisible();
  await expect(page.locator('#count')).toHaveText('1 / 3');
  await expect.poll(() => page.locator('#page').evaluate(img => img.complete && img.naturalWidth)).toBe(480);
  await page.locator('#stage').click({ position: { x: 370, y: 300 } });
  await expect(page.locator('#count')).toHaveText('2 / 3');
  await page.locator('#stage').click({ position: { x: 195, y: 300 } });
  await page.locator('#exit').click();
  await page.getByRole('button', { name: '第一章：出發（3 頁）' }).click();
  await expect(page.locator('#count')).toHaveText('2 / 3');
  await page.locator('#stage').click({ position: { x: 195, y: 300 } });
  await page.locator('#exit').click();
  await page.getByRole('button', { name: '‹ 返回清單' }).click();
  await page.locator('#remoteRankRows button[aria-label]').click();
  await page.locator('nav [data-tab=fav]').click();
  await expect(page.locator('#rankFavoriteRows')).toContainText('星際冒險');
  await page.locator('nav [data-tab=all]').click();
  await page.locator('#list button').first().click();
  await expect.poll(() => page.locator('#page').evaluate(img => img.complete && img.naturalWidth > 0)).toBe(true);
  await expect(page.locator('#count')).toContainText('/ 12');
  expect(errors).toEqual([]);
});
test('configuration, unavailable sources, unsupported ranking, network and image failures', async ({ page }) => {
  await page.goto('/'); await page.locator('nav [data-tab=rank]').click();
  await expect(page.locator('#rankStatus')).toContainText('API_NOT_CONFIGURED');
  await connect(page);
  await page.locator('#apiSource').selectOption('authorized');
  await expect(page.locator('#rankStatus')).toContainText('SOURCE_NOT_CONFIGURED');
  await expect(page.locator('#remoteRankRows article')).toHaveCount(0);
  await page.route('**/v1/catalog?source=manhuagui', route => route.fulfill({ status: 403, contentType: 'application/json', headers: { 'Access-Control-Allow-Origin': 'http://127.0.0.1:4173' }, body: JSON.stringify({ error: { code: 'SOURCE_ACCESS_DENIED', message: '來源拒絕存取' } }) }));
  await page.locator('#apiSource').selectOption('manhuagui');
  await expect(page.locator('#rankStatus')).toContainText('SOURCE_ACCESS_DENIED');
  await page.locator('#apiSource').selectOption('demo');
  await page.locator('#listKind').selectOption('ranking');
  await expect(page.locator('#rankStatus')).toContainText('非人氣排行');
  await page.locator('#rankPeriod').selectOption('day');
  await expect(page.locator('#rankStatus')).toContainText('RANKING_UNAVAILABLE');
  await page.locator('#listKind').selectOption('catalog');
  await page.locator('#remoteRankRows button').first().click();
  await page.route('**/v1/demo/pages/*.svg', route => route.abort());
  await page.getByRole('button', { name: '第一章：出發（3 頁）' }).click();
  await expect(page.locator('#count')).toContainText('圖片載入失敗');
  await expect(page.locator('#menu')).toBeVisible();
  await page.unroute('**/v1/demo/pages/*.svg');
  await page.locator('#retryPage').click();
  await expect.poll(() => page.locator('#page').evaluate(img => img.complete && img.naturalWidth)).toBe(480);
  await page.locator('#exit').click();
  await page.getByRole('button', { name: '‹ 返回清單' }).click();
  await page.route('**/v1/catalog*', route => route.abort());
  await page.locator('#rankRefresh').click();
  await expect(page.locator('#rankStatus')).toContainText('API_UNREACHABLE');
  await expect(page.locator('#remoteRankRows article')).toHaveCount(0);
});

